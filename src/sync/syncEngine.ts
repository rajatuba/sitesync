/**
 * Decides when to sync and runs one pass at a time (TRD §5): commit expired deletes, push the
 * outbox, pull. push.ts, photoPush.ts and pull.ts do the work; the rules that prevent
 * duplicates and lost edits live there and in data/outbox.ts.
 */
import { withWrite } from '@/db/events';
import type { Db } from '@/db/types';
import { backoffDelay } from '@/domain/backoff';
import type { Commands } from '@/data/commands';
import { kvGet, kvSet } from '@/data/kv';
import {
  OUTBOX_TABLES,
  clearBackoff,
  earliestNextAttempt,
  nextEligible,
  recoverInFlight,
} from '@/data/outbox';
import type { NetworkSimulator } from '@/network/simulator';

import { NetworkError } from './errors';
import { pull } from './pull';
import { pushNext } from './push';
import type { ServerApi } from './serverApi';

const UNDO_WINDOW_MS = 5000;
const DEBOUNCE_MS = 300;
/**
 * No backoff is longer, but a clock set back makes one look longer, and setTimeout fires at once
 * for delays over about 24 days.
 */
const MAX_TIMER_MS = 60_000;
/** kv key: epoch ms of the last complete sync. */
export const LAST_SYNC_KEY = 'last_sync_at';

export type SyncReason =
  | 'start'
  | 'write'
  | 'foreground'
  | 'interval'
  | 'manual'
  | 'mode_change'
  | 'reconnect';

/** The user sees or expects these to sync at once, so ops waiting out a backoff go now too. */
const SKIPS_BACKOFF: readonly SyncReason[] = ['manual', 'mode_change', 'reconnect'];

export interface SyncEngineDeps {
  /** The root database, not a transaction handle (see withWrite). */
  db: Db;
  api: ServerApi;
  net: NetworkSimulator;
  commands: Pick<Commands, 'commitExpiredDeletes'>;
  /** Epoch ms. */
  now: () => number;
  random: () => number;
  /** Generates idempotency keys. */
  newId: () => string;
  /** Paths are relative to the documents directory. */
  deleteFiles: (relPaths: string[]) => Promise<void>;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface SyncResult {
  /** Ops the server accepted. */
  pushed: number;
  /** The server couldn't be reached, or stopped being reachable part-way. */
  networkError: boolean;
  /** Server records applied locally. */
  pulled: number;
}

export interface SyncEngineState {
  running: boolean;
  /** Epoch ms of the last pass that pushed and pulled without a network error. */
  lastSyncAt: number | null;
}

export function createSyncEngine(d: SyncEngineDeps) {
  const setTimer = d.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = d.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));

  const listeners = new Set<() => void>();
  let lastSyncAt: number | null = null;
  /** The running sync, passes it repeats included. */
  let current: Promise<SyncResult> | null = null;
  let rerun = false;
  let stopped = false;
  let starting: Promise<void> = Promise.resolve();
  /** Bumped by start and stop, so a start that is still waiting notices a later stop. */
  let lifecycle = 0;
  let skipBackoff = false;
  /** A pass died on a database error and may have left an op in_flight. */
  let needsRecovery = false;
  let failedPasses = 0;
  let debounceTimer: unknown = null;
  let retryTimer: unknown = null;

  function notify(): void {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (e) {
        console.error('Sync listener threw', e);
      }
    }
  }

  function cancelDebounce(): void {
    if (debounceTimer !== null) clearTimer(debounceTimer);
    debounceTimer = null;
  }

  function cancelRetry(): void {
    if (retryTimer !== null) clearTimer(retryTimer);
    retryTimer = null;
  }

  function scheduleRetry(delay: number): void {
    cancelRetry();
    // While unreachable, the reconnect trigger restarts sync.
    if (stopped || !d.net.isReachable()) return;
    retryTimer = setTimer(
      () => {
        retryTimer = null;
        syncInBackground();
      },
      Math.min(Math.max(delay, 1), MAX_TIMER_MS),
    );
  }

  async function scheduleNextAttempt(): Promise<void> {
    const now = d.now();
    const next = await earliestNextAttempt(d.db, now);
    if (next !== null) scheduleRetry(next - now);
    // The pass stopped early, and the op that stopped it has no next attempt (it just failed).
    else if (await nextEligible(d.db, now)) scheduleRetry(backoffDelay(0, d.random()));
  }

  async function recover(): Promise<void> {
    await withWrite(d.db, OUTBOX_TABLES, recoverInFlight);
    needsRecovery = false;
  }

  async function pass(): Promise<SyncResult> {
    const result: SyncResult = { pushed: 0, networkError: false, pulled: 0 };
    if (needsRecovery) await recover();
    await d.commands.commitExpiredDeletes(d.now() - UNDO_WINDOW_MS);
    if (!d.net.isReachable()) return { ...result, networkError: true };
    if (skipBackoff) {
      skipBackoff = false;
      await withWrite(d.db, ['outbox'], clearBackoff);
    }

    const deps = { ...d, isStopped: () => stopped };
    while (!stopped) {
      const outcome = await pushNext(deps);
      if (outcome === 'idle') break;
      if (outcome === 'pushed') result.pushed++;
      if (outcome === 'network_error') return { ...result, networkError: true };
      if (outcome === 'error') return result;
    }
    if (stopped) return result;

    try {
      result.pulled = await pull(deps);
    } catch (e) {
      if (e instanceof NetworkError) return { ...result, networkError: true };
      throw e;
    }
    if (stopped) return result;

    const at = d.now();
    await withWrite(d.db, ['kv'], (tx) => kvSet(tx, LAST_SYNC_KEY, String(at)));
    lastSyncAt = at;
    return result;
  }

  async function run(): Promise<SyncResult> {
    const total: SyncResult = { pushed: 0, networkError: false, pulled: 0 };
    let failure: { error: unknown } | null = null;
    do {
      rerun = false;
      if (failure) console.error('Sync pass failed, running again', failure.error);
      failure = null;
      cancelRetry();
      try {
        const result = await pass();
        total.pushed += result.pushed;
        total.pulled += result.pulled;
        total.networkError = result.networkError;
        await scheduleNextAttempt();
        failedPasses = 0;
      } catch (error) {
        failure = { error };
        needsRecovery = true;
        scheduleRetry(backoffDelay(failedPasses++, d.random()));
      }
    } while (rerun && !stopped);
    // Cleared in the same tick as the check above, so no request can fall in between and be lost.
    current = null;
    notify();
    if (failure) throw failure.error;
    return total;
  }

  /**
   * Syncs now. Called during a run, it asks for one more pass, so whatever the caller just
   * wrote is included, and shares that run's promise (which settles after the extra pass).
   * Pushed and pulled add up over the passes; networkError is the last one's.
   *
   * A failed op is recorded on the op and doesn't reject. Rejects only when the pass itself
   * breaks (e.g. a local database error). Does nothing after stop().
   */
  function syncOnce(): Promise<SyncResult> {
    if (stopped) return Promise.resolve({ pushed: 0, networkError: false, pulled: 0 });
    if (current) {
      rerun = true;
      return current;
    }
    const started = run();
    current = started;
    notify();
    return started;
  }

  function syncInBackground(): void {
    syncOnce().catch((e) => console.error('Background sync failed', e));
  }

  /** Waits for the running sync, whatever its result. */
  async function settled(): Promise<void> {
    while (current) await current.catch(() => undefined);
  }

  /** Syncs after a short pause, so a burst of triggers makes one pass. */
  function requestSync(reason: SyncReason): void {
    if (stopped) return;
    if (SKIPS_BACKOFF.includes(reason)) skipBackoff = true;
    cancelDebounce();
    debounceTimer = setTimer(() => {
      debounceTimer = null;
      syncInBackground();
    }, DEBOUNCE_MS);
  }

  async function begin(): Promise<void> {
    const mine = ++lifecycle;
    // Recovery must not touch an op whose request is still running.
    await settled();
    if (mine !== lifecycle) return;
    stopped = false;
    await recover();
    const saved = await kvGet(d.db, LAST_SYNC_KEY);
    if (mine !== lifecycle) return;
    lastSyncAt = saved === null ? null : Number(saved);
    notify();
    requestSync('start');
  }

  return {
    /** Re-queues ops a crash left in_flight, then requests a sync. */
    start(): Promise<void> {
      starting = begin();
      return starting;
    },

    /**
     * Cancels the timers and starts no further op. Resolves once the request in progress, if
     * any, has finished and been stored, so the caller can then safely delete the data. A photo
     * upload stops after the current chunk and resumes there after start.
     */
    async stop(): Promise<void> {
      lifecycle++;
      stopped = true;
      skipBackoff = false;
      cancelDebounce();
      cancelRetry();
      await starting.catch(() => undefined);
      await settled();
    },

    requestSync,
    syncOnce,

    getState(): SyncEngineState {
      return { running: current !== null, lastSyncAt };
    },

    /** Called when running or lastSyncAt changes. Returns the unsubscribe function. */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
