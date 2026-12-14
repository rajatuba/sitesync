/**
 * Conflicts (TRD §6): what happens when the server refuses an update or delete because the
 * record changed or is gone, and how the user's decision is applied. An op the server refused
 * got a definite answer, so whenever it is sent again it takes a new idempotency key.
 */
import { withWrite, type Table } from '@/db/events';
import type { Db } from '@/db/types';
import { diffFields, threeWayMerge } from '@/domain/diff';
import {
  inspectionFieldsSchema,
  pickFields,
  type InspectionFields,
  type ServerRecord,
} from '@/domain/inspection';
import { getInspection, setSyncMeta, updateFields, upsertFromServer } from '@/data/inspectionsRepo';
import {
  complete,
  enqueue,
  enqueuePhotoDelete,
  markConflict,
  opsForInspection,
  requeue,
  type OutboxOp,
} from '@/data/outbox';
import { deletePhotoRow, listPhotos, updatePhoto } from '@/data/photosRepo';

import { ConflictError, type GoneError } from './errors';
import { PURGE_TABLES, deleteFilesBestEffort, purgeInspection } from './purge';

/**
 * - edit: both sides changed the same field.
 * - deleted_remotely: the user edited a record the server deleted.
 * - delete_vs_edit: the user deleted a record the server changed.
 */
export type ConflictKind = 'edit' | 'deleted_remotely' | 'delete_vs_edit';

export interface ConflictRow {
  inspectionId: string;
  kind: ConflictKind;
  /** The server's record when the conflict was detected; null when it was deleted there. */
  server: ServerRecord | null;
  /** Epoch ms. */
  detectedAt: number;
}

export type Resolution =
  /** Every field, not only the conflicting ones. */
  | { kind: 'apply'; values: InspectionFields }
  | { kind: 'restore' }
  | { kind: 'discard' }
  | { kind: 'delete_anyway' }
  | { kind: 'keep_server' };

const RESOLVES: Record<Resolution['kind'], ConflictKind> = {
  apply: 'edit',
  restore: 'deleted_remotely',
  discard: 'deleted_remotely',
  delete_anyway: 'delete_vs_edit',
  keep_server: 'delete_vs_edit',
};

export interface ResolveDeps {
  /** Generates idempotency keys. */
  newKey: () => string;
  /** Paths are relative to the documents directory. */
  deleteFiles: (relPaths: string[]) => Promise<void>;
  /** Called once after commit, unless there was nothing to resolve. */
  onWrite: () => void;
  /** Epoch ms. */
  now?: () => number;
}

interface ConflictDbRow {
  inspection_id: string;
  kind: ConflictKind;
  server_json: string | null;
  detected_at: number;
}

/** The single place that maps a conflicts row to a ConflictRow. */
function rowToConflict(r: ConflictDbRow): ConflictRow {
  return {
    inspectionId: r.inspection_id,
    kind: r.kind,
    server: r.server_json === null ? null : (JSON.parse(r.server_json) as ServerRecord),
    detectedAt: r.detected_at,
  };
}

export async function getConflict(db: Db, inspectionId: string): Promise<ConflictRow | null> {
  const row = await db.getFirst<ConflictDbRow>('SELECT * FROM conflicts WHERE inspection_id = ?', [inspectionId]);
  return row ? rowToConflict(row) : null;
}

/** Oldest first. Includes records the user deleted (delete_vs_edit), which the list screen hides. */
export async function listConflicts(db: Db): Promise<ConflictRow[]> {
  const rows = await db.getAll<ConflictDbRow>('SELECT * FROM conflicts ORDER BY detected_at, inspection_id');
  return rows.map(rowToConflict);
}

/**
 * Handles a refused update or delete. 'auto_merged' means sync carries on by itself;
 * 'needs_user' means the op is parked until resolveConflict. Writes PURGE_TABLES; the caller
 * emits them.
 */
export async function handleConflict(
  tx: Db,
  op: OutboxOp,
  err: ConflictError | GoneError,
  newKey: () => string,
  now: number,
): Promise<'auto_merged' | 'needs_user'> {
  const server = err instanceof ConflictError ? err.serverRecord : null;
  if (op.opType === 'delete') return park(tx, op, 'delete_vs_edit', server, now);

  // The record is being deleted, so the edit no longer matters. server_version stays, so the
  // delete hits the remote change itself and the user is asked about the delete.
  const ops = await opsForInspection(tx, op.inspectionId);
  if (ops.some((o) => o.opType === 'delete')) {
    await complete(tx, op.id);
    return 'auto_merged';
  }
  if (!server) return park(tx, op, 'deleted_remotely', null, now);

  // Read now, not when the op was claimed: the user may have edited during the request.
  const row = await getInspection(tx, op.inspectionId, { includeDeleted: true });
  if (!row?.base) throw new Error(`Inspection ${op.inspectionId} has no base to merge with`);
  const { merged, conflicts } = threeWayMerge(row.base, pickFields(row), pickFields(server));
  if (conflicts.length > 0) return park(tx, op, 'edit', server, now);

  // In the undo window the merge waits for an undo: taking the server's version now would let
  // the delete remove a remote change the user never saw. The op is paused until then.
  if (row.deletedAt === null) {
    await updateFields(tx, row.id, merged, new Date(now).toISOString());
    await rebase(tx, server);
  }
  await requeue(tx, op.id, { newKey: newKey() });
  return 'auto_merged';
}

async function park(
  tx: Db,
  op: OutboxOp,
  kind: ConflictKind,
  server: ServerRecord | null,
  now: number,
): Promise<'needs_user'> {
  await markConflict(tx, op.id);
  await tx.run(
    `INSERT INTO conflicts (inspection_id, kind, server_json, detected_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (inspection_id) DO UPDATE SET
       kind = excluded.kind, server_json = excluded.server_json, detected_at = excluded.detected_at`,
    [op.inspectionId, kind, server && JSON.stringify(server), now],
  );
  return 'needs_user';
}

/** From here on, local changes count as made on top of this server record. */
async function rebase(tx: Db, server: ServerRecord): Promise<void> {
  await setSyncMeta(tx, server.id, { serverVersion: server.version, base: pickFields(server) });
}

/**
 * Applies the user's decision in one transaction. Does nothing if the conflict is already
 * resolved (a double tap). Throws if the resolution doesn't fit the conflict's kind, or
 * ZodError if the values to apply are invalid. db is the root database, not a transaction handle.
 */
export async function resolveConflict(
  db: Db,
  inspectionId: string,
  r: Resolution,
  deps: ResolveDeps,
): Promise<void> {
  // Stays empty, so withWrite emits nothing, unless there is a conflict to resolve.
  const tables: Table[] = [];
  const filePaths = await withWrite(db, tables, async (tx) => {
    const conflict = await getConflict(tx, inspectionId);
    if (!conflict) return null;
    tables.push(...PURGE_TABLES);
    return applyResolution(tx, conflict, r, deps.newKey, (deps.now ?? Date.now)());
  });
  if (filePaths === null) return;

  // The write has committed, so nothing below may fail the call.
  try {
    deps.onWrite();
  } catch (e) {
    console.error('onWrite threw', e);
  }
  await deleteFilesBestEffort(deps.deleteFiles, filePaths);
}

/** Returns the orphaned file paths. */
async function applyResolution(
  tx: Db,
  conflict: ConflictRow,
  r: Resolution,
  newKey: () => string,
  now: number,
): Promise<string[]> {
  const { inspectionId: id, kind } = conflict;
  if (RESOLVES[r.kind] !== kind) throw new Error(`Cannot resolve a ${kind} conflict with ${r.kind}`);
  const ops = await opsForInspection(tx, id);
  const op = ops.find((o) => o.state === 'conflict');
  if (!op) throw new Error(`Inspection ${id} has a conflict but no conflicted op`);
  await deleteConflict(tx, id);

  switch (r.kind) {
    case 'apply': {
      const server = requireServer(conflict);
      const values = inspectionFieldsSchema.parse(r.values);
      await updateFields(tx, id, values, new Date(now).toISOString());
      await rebase(tx, server);
      // The values are the whole record, so the edits queued behind need no op of their own.
      for (const o of ops) if (o.entityId === id && o.id !== op.id) await complete(tx, o.id);
      if (Object.keys(diffFields(pickFields(server), values)).length === 0) await complete(tx, op.id);
      else await requeue(tx, op.id, { newKey: newKey() });
      return [];
    }
    case 'restore':
      await requeue(tx, op.id, { newKey: newKey(), opType: 'create' });
      return restartPhotos(tx, id, ops, newKey, now);
    case 'discard':
      return purgeInspection(tx, id);
    case 'delete_anyway':
      await rebase(tx, requireServer(conflict));
      await requeue(tx, op.id, { newKey: newKey() });
      return [];
    case 'keep_server':
      await complete(tx, op.id);
      // Also clears deleted_at, so the record is visible again.
      await upsertFromServer(tx, requireServer(conflict));
      await resumePhotos(tx, id, newKey, now);
      return [];
  }
}

function requireServer(conflict: ConflictRow): ServerRecord {
  if (!conflict.server) throw new Error(`The ${conflict.kind} conflict of ${conflict.inspectionId} has no server record`);
  return conflict.server;
}

async function deleteConflict(tx: Db, inspectionId: string): Promise<void> {
  await tx.run('DELETE FROM conflicts WHERE inspection_id = ?', [inspectionId]);
}

/**
 * The server dropped its photos with the record, so every photo has to be uploaded again from
 * the start, and the ones the user removed are already gone there. Returns their file paths.
 */
async function restartPhotos(
  tx: Db,
  inspectionId: string,
  ops: OutboxOp[],
  newKey: () => string,
  now: number,
): Promise<string[]> {
  for (const o of ops) if (o.entityId !== inspectionId) await complete(tx, o.id);
  const orphaned: string[] = [];
  for (const photo of await listPhotos(tx, inspectionId, { includeDeleted: true })) {
    if (photo.deletedAt !== null) {
      await deletePhotoRow(tx, photo.id);
      orphaned.push(photo.localPath, photo.thumbPath);
      continue;
    }
    await updatePhoto(tx, photo.id, { uploadedBytes: 0, remoteUrl: null });
    await enqueue(tx, { opType: 'photo_upload', entityId: photo.id, inspectionId }, now, newKey);
  }
  return orphaned;
}

/** Queues again the photo ops that committing the delete had dropped. */
async function resumePhotos(tx: Db, inspectionId: string, newKey: () => string, now: number): Promise<void> {
  for (const photo of await listPhotos(tx, inspectionId, { includeDeleted: true })) {
    if (photo.deletedAt !== null) {
      await enqueuePhotoDelete(tx, photo.id, inspectionId, now, newKey);
    } else if (photo.uploadStatus !== 'uploaded') {
      // uploaded_bytes stays: the server still has what it received, so the upload resumes. Even
      // the whole photo may be there, if only the answer was lost, so removing it needs a delete.
      await enqueue(
        tx,
        { opType: 'photo_upload', entityId: photo.id, inspectionId, mayHaveBeenSent: true },
        now,
        newKey,
      );
    }
  }
}

/**
 * Clears the way for committing the delete of a record in conflict: the parked op would block
 * it forever. Returns the orphaned files if the record was purged, because the server has
 * already deleted it, or null if the delete still has to be queued. Writes PURGE_TABLES.
 */
export async function settleConflictForDelete(tx: Db, inspectionId: string): Promise<string[] | null> {
  const conflict = await getConflict(tx, inspectionId);
  if (conflict?.kind === 'deleted_remotely') return purgeInspection(tx, inspectionId);
  if (conflict?.kind !== 'edit') return null;

  const row = await getInspection(tx, inspectionId, { includeDeleted: true });
  // The user had seen the remote change and deleted the record anyway. If it arrived only
  // during the undo window, the old version stays, so the delete conflicts and they are asked.
  if (row?.deletedAt && conflict.detectedAt < Date.parse(row.deletedAt)) {
    await rebase(tx, requireServer(conflict));
  }
  for (const o of await opsForInspection(tx, inspectionId)) {
    if (o.state === 'conflict') await complete(tx, o.id);
  }
  await deleteConflict(tx, inspectionId);
  return null;
}
