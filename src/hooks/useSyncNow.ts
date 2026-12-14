import { useRef, useState, useSyncExternalStore } from 'react';

import type { TranslationKey } from '@/i18n';
import { effectiveMode, useNetworkStore } from '@/network/networkStore';
import type { NetworkMode } from '@/network/simulator';
import { getServices } from '@/services';

/**
 * Longer than the pause requestSync makes before it starts (300 ms), so once this is over the
 * requested pass is running or done. It also keeps the button from flashing on a quick sync.
 */
const MIN_BUSY_MS = 600;

type MessageKey = Extract<TranslationKey, `sync.now.${string}`>;

interface Outcome {
  message: MessageKey;
  /** What was true when the sync ended. Once either changes, the message is out of date. */
  mode: NetworkMode;
  lastSyncAt: number | null;
}

// A primitive, because getState returns a new object every time and would never compare equal.
const getLastSyncAt = () => getServices().engine.getState().lastSyncAt;
const subscribe = (listener: () => void) => getServices().engine.subscribe(listener);

/** "Sync now" as the user sees it: running from the tap until the engine rests, then what came of it. */
export function useSyncNow() {
  const lastSyncAt = useSyncExternalStore(subscribe, getLastSyncAt);
  const mode = useNetworkStore(effectiveMode);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const running = useRef(false);

  async function syncNow(): Promise<void> {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setOutcome(null);
    const before = getLastSyncAt();
    // Not syncOnce: only a requested manual sync also sends what is waiting out a backoff.
    getServices().engine.requestSync('manual');
    await new Promise((resolve) => setTimeout(resolve, MIN_BUSY_MS));
    await engineIdle();

    const after = getLastSyncAt();
    const network = useNetworkStore.getState();
    const endMode = effectiveMode(network);
    let message: MessageKey = `sync.now.${endMode}`;
    if (after !== before) message = 'sync.now.done';
    else if (!network.deviceOnline) message = 'sync.now.deviceOffline';
    setOutcome({ message, mode: endMode, lastSyncAt: after });
    setBusy(false);
    running.current = false;
  }

  const isCurrent = outcome?.mode === mode && outcome.lastSyncAt === lastSyncAt;
  return { lastSyncAt, busy, message: isCurrent ? outcome.message : null, syncNow };
}

function engineIdle(): Promise<void> {
  const { engine } = getServices();
  return new Promise((resolve) => {
    if (!engine.getState().running) {
      resolve();
      return;
    }
    const unsubscribe = engine.subscribe(() => {
      if (engine.getState().running) return;
      unsubscribe();
      resolve();
    });
  });
}
