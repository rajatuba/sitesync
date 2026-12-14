/**
 * The outbox (TRD §4): one row per pending server mutation. Payloads are built at send
 * time, so an op only records *what* to sync, never the data.
 *
 * Mutators take the caller's transaction handle (`tx`), never open their own, and each
 * one recomputes the affected inspection's stored `sync_status`/`last_error` and its photos'
 * `upload_status` in that same transaction, so the caller's `withWrite` must emit OUTBOX_TABLES.
 *
 * An op is **never sent** when `state = 'queued' AND attempts = 0 AND last_error IS NULL`
 * (`isNeverSent`). Only never-sent ops absorb later edits, and only they may be dropped without
 * telling the server. Any other op may have reached it: a retry reuses the idempotency key, so
 * the server may replay a cached answer, and an edit folded into the op would be lost silently.
 *
 * An op keeps its key while its outcome is unknown: automatic retries, crash recovery and
 * Retry. If an earlier attempt did succeed, the server replays that success and the client
 * learns the record's real version, instead of conflicting with the user's own edit. The key
 * changes only after a definite answer from the server (`markFailed`, `requeue`).
 */
import { MAX_ATTEMPTS, backoffDelay } from '@/domain/backoff';
import { deriveSyncStatus, type OpState } from '@/domain/syncStatus';
import type { Table } from '@/db/events';
import type { Db, SqlParam } from '@/db/types';

import { setSyncMeta } from './inspectionsRepo';

/** What the mutators here write, for the caller's withWrite. */
export const OUTBOX_TABLES: Table[] = ['outbox', 'inspections', 'photos'];

export type OpType = 'create' | 'update' | 'delete' | 'photo_upload' | 'photo_delete';

export interface OutboxOp {
  id: number;
  opType: OpType;
  /** The inspection id for create/update/delete; the photo id for photo ops. */
  entityId: string;
  /** The inspection itself, or the photo's parent. */
  inspectionId: string;
  idempotencyKey: string;
  state: OpState;
  attempts: number;
  /** Epoch ms; the op is not sent before this. */
  nextAttemptAt: number;
  lastError: string | null;
  /** Epoch ms. */
  createdAt: number;
}

interface OutboxRow {
  id: number;
  op_type: OpType;
  entity_id: string;
  inspection_id: string;
  idempotency_key: string;
  state: OpState;
  attempts: number;
  next_attempt_at: number;
  last_error: string | null;
  created_at: number;
}

/** The single place that maps an outbox row to an OutboxOp. */
function rowToOp(r: OutboxRow): OutboxOp {
  return {
    id: r.id,
    opType: r.op_type,
    entityId: r.entity_id,
    inspectionId: r.inspection_id,
    idempotencyKey: r.idempotency_key,
    state: r.state,
    attempts: r.attempts,
    nextAttemptAt: r.next_attempt_at,
    lastError: r.last_error,
    createdAt: r.created_at,
  };
}

/**
 * The single definition of "never sent" (see the top of this file). Every failed send records
 * an error and Retry keeps it; crash recovery raises attempts to at least 1.
 */
export const isNeverSent = (op: OutboxOp) =>
  op.state === 'queued' && op.attempts === 0 && op.lastError === null;
const neverSent = (r: OutboxRow) => isNeverSent(rowToOp(r));

export const isPhotoOp = (op: Pick<OutboxOp, 'opType'>) =>
  op.opType === 'photo_upload' || op.opType === 'photo_delete';

async function entityOps(tx: Db, entityId: string): Promise<OutboxRow[]> {
  return tx.getAll<OutboxRow>('SELECT * FROM outbox WHERE entity_id = ? ORDER BY id', [entityId]);
}

async function getRow(tx: Db, id: number): Promise<OutboxRow | null> {
  return tx.getFirst<OutboxRow>('SELECT * FROM outbox WHERE id = ?', [id]);
}

/**
 * Appends an op, never sent unless attempts is given. next_attempt_at = 0 means "due now"
 * whatever the clock says.
 */
async function append(
  tx: Db,
  opType: OpType,
  entityId: string,
  inspectionId: string,
  now: number,
  newKey: () => string,
  attempts = 0,
): Promise<void> {
  await tx.run(
    `INSERT INTO outbox (op_type, entity_id, inspection_id, idempotency_key, state, attempts, next_attempt_at, last_error, created_at)
     VALUES (?, ?, ?, ?, 'queued', ?, 0, NULL, ?)`,
    [opType, entityId, inspectionId, newKey(), attempts, now],
  );
}

/**
 * Records a create, update or photo_upload intent (TRD §4 coalescing).
 * - update: nothing is added while a never-sent create or update for the record is waiting,
 *   since that op will send the latest fields. Otherwise (no ops, or only ops that may have
 *   been sent, including ones reset by Retry) an update is appended behind them.
 * - create / photo_upload: appended, unless a never-sent op of the same type for the entity
 *   is already waiting (a repeated call is a no-op rather than a duplicate).
 * `mayHaveBeenSent` is for an op that takes over from a dropped one whose requests may have
 * reached the server: the new op doesn't count as never sent either.
 */
export async function enqueue(
  tx: Db,
  i: {
    opType: 'create' | 'update' | 'photo_upload';
    entityId: string;
    inspectionId: string;
    mayHaveBeenSent?: boolean;
  },
  now: number,
  newKey: () => string,
): Promise<void> {
  const ops = await entityOps(tx, i.entityId);
  const absorbs = (r: OutboxRow) =>
    neverSent(r) && (r.op_type === i.opType || (i.opType === 'update' && r.op_type === 'create'));
  if (!ops.some(absorbs)) {
    await append(tx, i.opType, i.entityId, i.inspectionId, now, newKey, i.mayHaveBeenSent ? 1 : 0);
  }
  await recomputeSyncStatus(tx, i.inspectionId);
}

/**
 * Commits an inspection delete into the outbox (TRD §4 delete rows). Touches only the
 * outbox and the stored sync status; the caller deletes rows and files.
 * - Always removes every photo op of the inspection (the server drops its photos with it).
 * - A never-sent create exists: every op of the inspection is removed, nothing goes to the
 *   server, and `purgedLocally` is true (the caller hard-deletes the row and photo files).
 * - Otherwise never-sent updates are removed (the delete supersedes them) and a delete is
 *   appended. Ops that may have been sent stay ahead of it: their retry tells the client the
 *   record's real version, without which the delete could hit a false version conflict.
 * Idempotent: if a delete op already exists, nothing more is appended.
 */
export async function enqueueDelete(
  tx: Db,
  inspectionId: string,
  now: number,
  newKey: () => string,
): Promise<{ purgedLocally: boolean }> {
  await tx.run(
    "DELETE FROM outbox WHERE inspection_id = ? AND op_type IN ('photo_upload', 'photo_delete')",
    [inspectionId],
  );
  const ops = await entityOps(tx, inspectionId);
  let purgedLocally = false;
  if (ops.some((r) => r.op_type === 'create' && neverSent(r))) {
    await tx.run('DELETE FROM outbox WHERE inspection_id = ?', [inspectionId]);
    purgedLocally = true;
  } else if (!ops.some((r) => r.op_type === 'delete')) {
    for (const r of ops) {
      if (r.op_type === 'update' && neverSent(r)) await tx.run('DELETE FROM outbox WHERE id = ?', [r.id]);
    }
    await append(tx, 'delete', inspectionId, inspectionId, now, newKey);
  }
  await recomputeSyncStatus(tx, inspectionId);
  return { purgedLocally };
}

/**
 * Records a photo delete (TRD §4). Touches only the outbox and the stored sync status.
 * - The photo's only op is a never-sent photo_upload: it is removed, nothing goes to the
 *   server, and `purgedLocally` is true (the caller deletes the photo row and files).
 * - Otherwise every upload that is not in flight (waiting to retry, reset by Retry, or
 *   failed) is removed, and a photo_delete is appended. The photo may be partly or fully on
 *   the server, so it must be told; its deletePhoto accepts unknown and partial ids. Keeping
 *   the upload would block the delete or re-send a photo the user removed.
 * - An in_flight upload stays, with the photo_delete queued behind it.
 * Idempotent: if a photo_delete already exists, nothing more is appended.
 */
export async function enqueuePhotoDelete(
  tx: Db,
  photoId: string,
  inspectionId: string,
  now: number,
  newKey: () => string,
): Promise<{ purgedLocally: boolean }> {
  const ops = await entityOps(tx, photoId);
  let purgedLocally = false;
  if (ops.length > 0 && ops.every((r) => r.op_type === 'photo_upload' && neverSent(r))) {
    await tx.run('DELETE FROM outbox WHERE entity_id = ?', [photoId]);
    purgedLocally = true;
  } else {
    await tx.run(
      "DELETE FROM outbox WHERE entity_id = ? AND op_type = 'photo_upload' AND state <> 'in_flight'",
      [photoId],
    );
    if (!ops.some((r) => r.op_type === 'photo_delete')) {
      await append(tx, 'photo_delete', photoId, inspectionId, now, newKey);
    }
  }
  await recomputeSyncStatus(tx, inspectionId);
  return { purgedLocally };
}

interface CandidateRow extends OutboxRow {
  parent_version: number | null;
  parent_deleted_at: string | null;
  parent_has_delete: number;
  parent_has_create: number;
}

/**
 * The next op to send, or null (TRD §4 eligibility). Inspection ops before photo ops, then
 * lowest id first, among queued ops that are due (`next_attempt_at <= now`), where:
 * - the op is the earliest op of its entity in any state, so per-record order holds and a
 *   failed or conflicted op blocks only later ops of its own entity;
 * - photo ops also need the parent on the server (`server_version IS NOT NULL`) and no
 *   create op for the parent (in any state or position, so a restore-as-create also
 *   holds photos back). They never wait for the parent's updates, nor updates for photos;
 * - nothing of an inspection in its undo window (`deleted_at` set, no delete op yet) is
 *   sent, neither its own ops nor its photos' ops.
 */
export async function nextEligible(db: Db, now: number): Promise<OutboxOp | null> {
  const candidates = await db.getAll<CandidateRow>(
    `SELECT o.*, i.server_version AS parent_version, i.deleted_at AS parent_deleted_at,
       EXISTS (SELECT 1 FROM outbox d WHERE d.entity_id = o.inspection_id AND d.op_type = 'delete') AS parent_has_delete,
       EXISTS (SELECT 1 FROM outbox c WHERE c.entity_id = o.inspection_id AND c.op_type = 'create') AS parent_has_create
     FROM outbox o LEFT JOIN inspections i ON i.id = o.inspection_id
     WHERE o.state = 'queued' AND o.next_attempt_at <= ?
     ORDER BY o.op_type IN ('photo_upload', 'photo_delete'), o.id`,
    [now],
  );
  if (candidates.length === 0) return null;

  const firsts = await db.getAll<{ entity_id: string; first_id: number }>(
    'SELECT entity_id, MIN(id) AS first_id FROM outbox GROUP BY entity_id',
  );
  const firstIdOf = new Map(firsts.map((f) => [f.entity_id, f.first_id]));

  for (const c of candidates) {
    if (firstIdOf.get(c.entity_id) !== c.id) continue;
    if (c.parent_deleted_at !== null && !c.parent_has_delete) continue;
    const op = rowToOp(c);
    if (isPhotoOp(op) && (c.parent_version === null || c.parent_has_create)) continue;
    return op;
  }
  return null;
}

async function inspectionOf(tx: Db, id: number): Promise<string | null> {
  const r = await tx.getFirst<{ inspection_id: string }>('SELECT inspection_id FROM outbox WHERE id = ?', [id]);
  return r?.inspection_id ?? null;
}

/**
 * Runs `sql` (whose last parameter is the op id) and recomputes the op's inspection.
 * Does nothing if the op no longer exists.
 */
async function transition(tx: Db, id: number, sql: string, params: SqlParam[] = []): Promise<void> {
  const inspectionId = await inspectionOf(tx, id);
  if (inspectionId === null) return;
  await tx.run(sql, [...params, id]);
  await recomputeSyncStatus(tx, inspectionId);
}

/** queued → in_flight. Ops in any other state are left alone. */
export async function markInFlight(tx: Db, id: number): Promise<void> {
  await transition(tx, id, "UPDATE outbox SET state = 'in_flight' WHERE id = ? AND state = 'queued'");
}

/** False once the op is gone (dropped by a delete, a purge or a restore) or no longer being sent. */
export async function isInFlight(db: Db, id: number): Promise<boolean> {
  return (await getRow(db, id))?.state === 'in_flight';
}

/**
 * The server acknowledged part of an in_flight op, so earlier failures no longer count: the
 * next one is attempt 1 again. Stays safe against "never sent" because every way out of
 * in_flight raises attempts to at least 1 or records an error.
 */
export async function resetAttempts(tx: Db, id: number): Promise<void> {
  await tx.run("UPDATE outbox SET attempts = 0 WHERE id = ? AND state = 'in_flight'", [id]);
}

/**
 * in_flight → queued and due now, to let something else go first. Not a failure, so attempts
 * only rises to 1: part of the op may have been sent, so it must not count as never sent.
 */
export async function giveWay(tx: Db, id: number): Promise<void> {
  await transition(
    tx,
    id,
    `UPDATE outbox SET state = 'queued', attempts = MAX(attempts, 1), next_attempt_at = 0
     WHERE id = ? AND state = 'in_flight'`,
  );
}

/** The op succeeded: it is removed. */
export async function complete(tx: Db, id: number): Promise<void> {
  await transition(tx, id, 'DELETE FROM outbox WHERE id = ?');
}

/**
 * A send failed with a retryable error. attempts becomes attempts+1; at MAX_ATTEMPTS the
 * op becomes `failed`, otherwise it is queued again after
 * `backoffDelay(attempts, random)` where `attempts` is the count *before* this increment
 * (the first failure waits backoffDelay(0, random), about 0.5–1 s). The error is stored on
 * the op and, through recomputeSyncStatus, on the inspection. The attempt count is read
 * from the row, not from `op`, and a vanished op is ignored.
 */
export async function markRetry(
  tx: Db,
  op: OutboxOp,
  error: string,
  now: number,
  random: number,
): Promise<void> {
  const row = await getRow(tx, op.id);
  if (row === null) return;
  const attempts = row.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    await tx.run("UPDATE outbox SET state = 'failed', attempts = ?, last_error = ? WHERE id = ?", [
      attempts,
      error,
      op.id,
    ]);
  } else {
    await tx.run(
      "UPDATE outbox SET state = 'queued', attempts = ?, next_attempt_at = ?, last_error = ? WHERE id = ?",
      [attempts, now + backoffDelay(row.attempts, random), error, op.id],
    );
  }
  await recomputeSyncStatus(tx, row.inspection_id);
}

/**
 * A permanent failure (e.g. validation). attempts is left as is. The server gave a definite
 * answer and may have cached it under the op's key, so the key is rotated at once; otherwise
 * Retry would only get the same error back.
 */
export async function markFailed(tx: Db, id: number, error: string): Promise<void> {
  const row = await getRow(tx, id);
  if (row === null) return;
  await tx.run("UPDATE outbox SET state = 'failed', last_error = ?, idempotency_key = ? WHERE id = ?", [
    error,
    rotateKey(row.idempotency_key),
    id,
  ]);
  await recomputeSyncStatus(tx, row.inspection_id);
}

/** Derives a new key from the old one, so no key generator is needed: "k" → "k#r1" → "k#r2". */
function rotateKey(key: string): string {
  const m = /^(.*)#r(\d+)$/.exec(key);
  return m ? `${m[1]}#r${Number(m[2]) + 1}` : `${key}#r1`;
}

/** The server reported a conflict; details live in the conflicts table, so the error is cleared. */
export async function markConflict(tx: Db, id: number): Promise<void> {
  await transition(tx, id, "UPDATE outbox SET state = 'conflict', last_error = NULL WHERE id = ?");
}

/**
 * Puts an op back in the queue as a new request: never sent, due now, with the
 * given new idempotency key and optionally a new type (e.g. restore turns an update into
 * a create). Used by auto-merge and conflict resolution.
 */
export async function requeue(
  tx: Db,
  id: number,
  opts: { newKey: string; opType?: OpType },
): Promise<void> {
  await transition(
    tx,
    id,
    `UPDATE outbox SET state = 'queued', attempts = 0, next_attempt_at = 0, last_error = NULL,
       idempotency_key = ?, op_type = COALESCE(?, op_type) WHERE id = ?`,
    [opts.newKey, opts.opType ?? null],
  );
}

/**
 * Crash recovery (TRD §5): in_flight ops go back to `queued`, keeping their key and
 * next_attempt_at. attempts is kept but raised to at least 1: the interrupted send may
 * have reached the server, so the op must not count as never sent, or a later edit would be
 * folded into a request the server may answer from its idempotency cache (TRD §4).
 * Runs in its own transaction (inline if `db` is already one). Returns how many ops moved.
 */
export async function recoverInFlight(db: Db): Promise<number> {
  return db.transaction(async (tx) => {
    const affected = await tx.getAll<{ inspection_id: string }>(
      "SELECT DISTINCT inspection_id FROM outbox WHERE state = 'in_flight'",
    );
    const { changes } = await tx.run(
      "UPDATE outbox SET state = 'queued', attempts = MAX(attempts, 1) WHERE state = 'in_flight'",
    );
    for (const a of affected) await recomputeSyncStatus(tx, a.inspection_id);
    return changes;
  });
}

/**
 * Retry / Retry all (TRD §5): failed ops (of one inspection, or all) go back to `queued`
 * with attempts 0, due now. The key is kept, so if an attempt did reach the server it replays
 * its answer. last_error is kept too, so the op doesn't count as never sent; it is replaced
 * by the next failure or removed with the op.
 */
export async function retryFailed(tx: Db, inspectionId?: string): Promise<void> {
  const [where, params]: [string, SqlParam[]] =
    inspectionId === undefined
      ? ["state = 'failed'", []]
      : ["state = 'failed' AND inspection_id = ?", [inspectionId]];
  const affected = await tx.getAll<{ inspection_id: string }>(
    `SELECT DISTINCT inspection_id FROM outbox WHERE ${where}`,
    params,
  );
  await tx.run(`UPDATE outbox SET state = 'queued', attempts = 0, next_attempt_at = 0 WHERE ${where}`, params);
  for (const a of affected) await recomputeSyncStatus(tx, a.inspection_id);
}

/**
 * Makes every queued op due now (TRD §5 "Skipping the backoff"), for triggers where the user
 * expects sync to work at once: Sync now, a network mode change, a reconnect. attempts stay, so
 * an op still fails after MAX_ATTEMPTS. Blocked or paused ops stay blocked (see nextEligible).
 * Touches only the outbox: states don't change, so neither does any sync_status.
 */
export async function clearBackoff(tx: Db): Promise<void> {
  await tx.run("UPDATE outbox SET next_attempt_at = 0 WHERE state = 'queued' AND next_attempt_at > 0");
}

/** Every op of an inspection (its own and its photos'), in enqueue order. */
export async function opsForInspection(db: Db, inspectionId: string): Promise<OutboxOp[]> {
  const rows = await db.getAll<OutboxRow>('SELECT * FROM outbox WHERE inspection_id = ? ORDER BY id', [
    inspectionId,
  ]);
  return rows.map(rowToOp);
}

/** Every op in the outbox (finished ops are deleted, so all are active), in enqueue order. */
export async function listActiveOps(db: Db): Promise<OutboxOp[]> {
  const rows = await db.getAll<OutboxRow>('SELECT * FROM outbox ORDER BY id');
  return rows.map(rowToOp);
}

/**
 * The earliest `next_attempt_at` among queued ops, or null if none, for scheduling the
 * backoff timer. Pass `after` (normally now) to consider only times later than it: a
 * queued op that is already due but blocked (behind another op, its parent, or the undo
 * window) would otherwise make the engine reschedule immediately, in a loop.
 */
export async function earliestNextAttempt(db: Db, after?: number): Promise<number | null> {
  const row =
    after === undefined
      ? await db.getFirst<{ t: number | null }>(
          "SELECT MIN(next_attempt_at) AS t FROM outbox WHERE state = 'queued'",
        )
      : await db.getFirst<{ t: number | null }>(
          "SELECT MIN(next_attempt_at) AS t FROM outbox WHERE state = 'queued' AND next_attempt_at > ?",
          [after],
        );
  return row?.t ?? null;
}

/**
 * Stores the inspection's sync_status and last_error, derived from all its ops (its own
 * and its photos'). Status precedence: conflict > failed > syncing > pending > synced
 * (deriveSyncStatus). last_error: the newest error of a failed op, else the newest error
 * of any op, else null. A missing inspection row is left alone (the UPDATE matches nothing).
 *
 * Also derives the upload_status of each of its photos from the photo's upload op. Without one,
 * the photo is 'uploaded' if the server gave it a URL and 'pending' otherwise (e.g. a delete
 * dropped its op), so remote_url must be written before the op is completed.
 */
export async function recomputeSyncStatus(tx: Db, inspectionId: string): Promise<void> {
  const ops = await tx.getAll<{ state: OpState; last_error: string | null }>(
    'SELECT state, last_error FROM outbox WHERE inspection_id = ? ORDER BY id DESC',
    [inspectionId],
  );
  const lastError =
    ops.find((o) => o.state === 'failed' && o.last_error !== null)?.last_error ??
    ops.find((o) => o.last_error !== null)?.last_error ??
    null;
  await setSyncMeta(tx, inspectionId, { syncStatus: deriveSyncStatus(ops), lastError });
  await tx.run(
    `UPDATE photos SET upload_status =
       CASE (SELECT o.state FROM outbox o WHERE o.entity_id = photos.id AND o.op_type = 'photo_upload')
         WHEN 'queued' THEN 'pending'
         WHEN 'in_flight' THEN 'uploading'
         WHEN 'failed' THEN 'failed'
         ELSE CASE WHEN remote_url IS NULL THEN 'pending' ELSE 'uploaded' END
       END
     WHERE inspection_id = ?`,
    [inspectionId],
  );
}
