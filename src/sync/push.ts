/**
 * Sends one outbox op to the server (TRD §5). Each op takes two short transactions with the
 * request between them, never inside one:
 *   1. claim: pick the op, mark it in_flight and read the record it describes. Edits committed
 *      after this point get an op of their own, so they can't be missed.
 *   2. settle: store the server's answer and remove the op, or record the failure.
 * If the app dies in between, the op is still in_flight, recovery re-queues it with the same
 * idempotency key, and the server replays its first answer.
 *
 * Photo ops are claimed and retried here too; photoPush.ts sends them.
 */
import { withWrite } from '@/db/events';
import type { Db } from '@/db/types';
import { diffFields } from '@/domain/diff';
import { pickFields, type ServerRecord } from '@/domain/inspection';
import { getInspection, setSyncMeta, type LocalInspection } from '@/data/inspectionsRepo';
import {
  OUTBOX_TABLES,
  complete,
  enqueue,
  isInFlight,
  isNeverSent,
  isPhotoOp,
  markFailed,
  markInFlight,
  markRetry,
  nextEligible,
  opsForInspection,
  type OutboxOp,
} from '@/data/outbox';

import { handleConflict } from './conflicts';
import { ConflictError, GoneError, NetworkError, ValidationError } from './errors';
import { claimPhotoOp, dropUploadIfRemoved, sendPhotoOp, type PhotoClaim } from './photoPush';
import { PURGE_TABLES, deleteFilesBestEffort, purgeInspection } from './purge';
import type { ServerApi } from './serverApi';

export interface PushDeps {
  /** The root database, not a transaction handle (see withWrite). */
  db: Db;
  api: ServerApi;
  now: () => number;
  random: () => number;
  newId: () => string;
  deleteFiles: (relPaths: string[]) => Promise<void>;
  /** Checked between the chunks of a photo. */
  isStopped: () => boolean;
}

/**
 * - idle: nothing is eligible now.
 * - pushed: the server accepted the op.
 * - settled: the op was dealt with some other way (nothing to send, rejected or conflict), or
 *   a photo upload gave way to something else.
 * - network_error / error: the op will be retried after a backoff; stop the pass.
 */
export type PushOutcome = 'idle' | 'pushed' | 'settled' | 'network_error' | 'error';

interface Claim {
  op: OutboxOp;
  /** The record as it was when the op went in_flight: the request is built from this alone. */
  row: LocalInspection;
}

/** Rejects only if the local database fails; any op left in_flight then needs recovery. */
export async function pushNext(d: PushDeps): Promise<PushOutcome> {
  const claim = await claimNext(d);
  if (claim === 'idle' || claim === 'settled') return claim;
  try {
    return 'photo' in claim ? await sendPhotoOp(d, claim) : await sendAndSettle(d, claim);
  } catch (e) {
    const isNetworkError = e instanceof NetworkError;
    // Includes a failed local write after the server answered: the same key gets that answer again.
    if (!isNetworkError) console.error(`Sync op ${claim.op.opType} failed unexpectedly`, e);
    await withWrite(d.db, OUTBOX_TABLES, async (tx) => {
      if (!(await isInFlight(tx, claim.op.id))) return; // Dropped during the request.
      await markRetry(tx, claim.op, e instanceof Error ? e.message : String(e), d.now(), d.random());
      if (claim.op.opType === 'photo_upload') await dropUploadIfRemoved(tx, claim.op, d);
    });
    return isNetworkError ? 'network_error' : 'error';
  }
}

async function claimNext(d: PushDeps): Promise<Claim | PhotoClaim | 'idle' | 'settled'> {
  // Peek first, so an idle pass opens no transaction and emits no change event.
  if (!(await nextEligible(d.db, d.now()))) return 'idle';
  return withWrite(d.db, OUTBOX_TABLES, async (tx) => {
    // Pick again inside the transaction: a command may have changed the queue since.
    const op = await nextEligible(tx, d.now());
    if (!op) return 'settled';
    // Soft-deleted rows included: an update can be waiting ahead of the record's delete.
    const row = await getInspection(tx, op.inspectionId, { includeDeleted: true });
    if (!row) {
      console.error(`Dropping ${op.opType} op: inspection ${op.inspectionId} has no local row`);
      await complete(tx, op.id);
      return 'settled';
    }
    if (isPhotoOp(op)) return (await claimPhotoOp(tx, op, d)) ?? 'settled';
    // Only a never-sent op may skip the call. One that may have reached the server has to be
    // sent again, since its replayed answer is the only way to learn what the server holds.
    const nothingToSend =
      op.opType === 'update' &&
      isNeverSent(op) &&
      row.base !== null &&
      Object.keys(diffFields(row.base, row)).length === 0;
    if (nothingToSend) {
      await complete(tx, op.id);
      return 'settled';
    }
    await markInFlight(tx, op.id);
    return { op: { ...op, state: 'in_flight' }, row };
  });
}

/** Throws whatever it couldn't settle; the caller turns that into a retry. */
async function sendAndSettle(d: PushDeps, claim: Claim): Promise<PushOutcome> {
  const { op, row } = claim;
  try {
    switch (op.opType) {
      case 'create': {
        const { id, createdAt, updatedAt } = row;
        const inspection = { ...pickFields(row), id, createdAt, updatedAt };
        await acknowledge(d, op, await d.api.createInspection({ idempotencyKey: op.idempotencyKey, inspection }));
        return 'pushed';
      }
      case 'update': {
        const { base, serverVersion } = requireAcknowledged(row);
        const rec = await d.api.updateInspection({
          idempotencyKey: op.idempotencyKey,
          id: row.id,
          baseVersion: serverVersion,
          patch: diffFields(base, row),
        });
        await acknowledge(d, op, rec);
        return 'pushed';
      }
      case 'delete': {
        const { serverVersion } = requireAcknowledged(row);
        await d.api
          .deleteInspection({ idempotencyKey: op.idempotencyKey, id: row.id, baseVersion: serverVersion })
          .catch((e: unknown) => {
            if (!(e instanceof GoneError)) throw e; // Already gone is what we wanted.
          });
        await purge(d, row.id);
        return 'pushed';
      }
      case 'photo_upload':
      case 'photo_delete':
        throw new Error(`${op.opType} is sent by photoPush`);
    }
  } catch (e) {
    if (e instanceof ValidationError) {
      await settleRejected(d, op, e.message);
      return 'settled';
    }
    // The server never answers a create this way, so there it counts as unexpected.
    if ((e instanceof ConflictError || e instanceof GoneError) && op.opType !== 'create') {
      await withWrite(d.db, PURGE_TABLES, (tx) =>
        handleConflict(tx, op, e, d.newId, d.now()),
      );
      return 'settled';
    }
    throw e;
  }
}

/** Updates and deletes always wait behind the create, so its ack has set both. */
function requireAcknowledged(row: LocalInspection) {
  const { base, serverVersion } = row;
  if (base === null || serverVersion === null) {
    throw new Error(`Inspection ${row.id} has never been acknowledged by the server`);
  }
  return { base, serverVersion };
}

/**
 * Moves the base to what the server now holds. Local fields stay as they are: an edit made
 * during the request then shows up as a difference, which its own op sends next.
 *
 * That op normally exists already. After a restore it may not: if someone else restored the
 * record first, the server answers with their fields, and without an update the next pull would
 * overwrite the local ones. A queued delete makes the difference irrelevant.
 */
async function acknowledge(d: PushDeps, op: OutboxOp, rec: ServerRecord): Promise<void> {
  await withWrite(d.db, OUTBOX_TABLES, async (tx) => {
    await setSyncMeta(tx, op.inspectionId, { serverVersion: rec.version, base: pickFields(rec) });
    await complete(tx, op.id);

    const id = op.inspectionId;
    const row = await getInspection(tx, id, { includeDeleted: true });
    if (!row || Object.keys(diffFields(pickFields(rec), row)).length === 0) return;
    if ((await opsForInspection(tx, id)).some((o) => o.opType === 'delete')) return;
    await enqueue(tx, { opType: 'update', entityId: id, inspectionId: id }, d.now(), d.newId);
  });
}

/**
 * The server refused the data for good. Normally the op fails and the user fixes the record.
 * With a delete queued behind it the record is hidden and nobody could fix it, so the op must
 * not block the delete: a refused update is dropped, and a refused create means the server has
 * no record to delete.
 */
async function settleRejected(d: PushDeps, op: OutboxOp, message: string): Promise<void> {
  const filePaths = await withWrite(d.db, PURGE_TABLES, async (tx) => {
    const ops = await opsForInspection(tx, op.inspectionId);
    const deleteBehind = ops.some((o) => o.opType === 'delete' && o.id > op.id);
    if (deleteBehind && op.opType === 'create') return purgeInspection(tx, op.inspectionId);
    if (deleteBehind && op.opType === 'update') await complete(tx, op.id);
    else await markFailed(tx, op.id, message);
    return [];
  });
  await deleteFilesBestEffort(d.deleteFiles, filePaths);
}

async function purge(d: PushDeps, inspectionId: string): Promise<void> {
  const filePaths = await withWrite(d.db, PURGE_TABLES, (tx) => purgeInspection(tx, inspectionId));
  await deleteFilesBestEffort(d.deleteFiles, filePaths);
}
