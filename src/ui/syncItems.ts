/** What the Sync Center lists: every outbox op, with what is needed to describe it. */
import { isPhotoOp, listActiveOps, type OpType, type OutboxOp } from '@/data/outbox';
import type { Db } from '@/db/types';
import type { SyncStatus } from '@/domain/inspection';
import type { OpState } from '@/domain/syncStatus';
import { listConflicts, type ConflictKind } from '@/sync/conflicts';

export type SyncGroup = Exclude<SyncStatus, 'synced'>;

/** Worst first. */
export const SYNC_GROUPS: readonly SyncGroup[] = ['conflict', 'failed', 'pending', 'syncing'];

const GROUP_OF: Record<OpState, SyncGroup> = {
  conflict: 'conflict',
  failed: 'failed',
  queued: 'pending',
  in_flight: 'syncing',
};

/** Only plain values, so two items can be compared field by field. */
export interface SyncItem {
  opId: number;
  group: SyncGroup;
  opType: OpType;
  inspectionId: string;
  title: string;
  /** The user deleted the inspection, so it has no detail screen. */
  isHidden: boolean;
  /** Position among the inspection's photos, from 1. Null for other ops and for a removed photo. */
  photoNumber: number | null;
  photoCount: number;
  /** Null unless the op is in conflict. */
  conflictKind: ConflictKind | null;
  /** The op can't be sent before the user deals with this state of an op ahead of it. */
  blockedBy: 'conflict' | 'failed' | null;
  attempts: number;
  lastError: string | null;
}

/** Every op in the outbox, oldest first. */
export async function listSyncItems(db: Db): Promise<SyncItem[]> {
  const ops = await listActiveOps(db);
  if (ops.length === 0) return [];
  // Soft-deleted inspections included: no other screen shows what is wrong with those.
  const inspections = await db.getAll<{ id: string; title: string; deleted_at: string | null }>(
    'SELECT id, title, deleted_at FROM inspections WHERE id IN (SELECT inspection_id FROM outbox)',
  );
  const photos = await db.getAll<{ id: string; inspection_id: string }>(
    `SELECT id, inspection_id FROM photos
     WHERE deleted_at IS NULL AND inspection_id IN (SELECT inspection_id FROM outbox)
     ORDER BY created_at, id`,
  );
  const conflictKinds = new Map((await listConflicts(db)).map((c) => [c.inspectionId, c.kind]));

  const inspectionById = new Map(inspections.map((i) => [i.id, i]));
  const photoIds = new Map<string, string[]>();
  for (const p of photos) photoIds.set(p.inspection_id, [...(photoIds.get(p.inspection_id) ?? []), p.id]);
  const firstOpOf = new Map<string, OutboxOp>();
  for (const op of ops) if (!firstOpOf.has(op.entityId)) firstOpOf.set(op.entityId, op);

  return ops.flatMap((op) => {
    const inspection = inspectionById.get(op.inspectionId);
    // Purged since the ops were read. That write makes the caller read everything again.
    if (!inspection) return [];
    const siblings = photoIds.get(op.inspectionId) ?? [];
    const index = siblings.indexOf(op.entityId);
    return {
      opId: op.id,
      group: GROUP_OF[op.state],
      opType: op.opType,
      inspectionId: op.inspectionId,
      title: inspection.title,
      isHidden: inspection.deleted_at !== null,
      photoNumber: index < 0 ? null : index + 1,
      photoCount: siblings.length,
      conflictKind: op.state === 'conflict' ? (conflictKinds.get(op.inspectionId) ?? null) : null,
      blockedBy: op.state === 'queued' ? blockerOf(op, firstOpOf) : null,
      attempts: op.attempts,
      lastError: op.lastError,
    };
  });
}

/** The ordering rules of nextEligible: after earlier ops of its own, and photos after the create. */
function blockerOf(op: OutboxOp, firstOpOf: Map<string, OutboxOp>): SyncItem['blockedBy'] {
  const parentOp = isPhotoOp(op) ? firstOpOf.get(op.inspectionId) : undefined;
  const ahead = [firstOpOf.get(op.entityId), parentOp?.opType === 'create' ? parentOp : undefined];
  for (const state of ['conflict', 'failed'] as const) {
    if (ahead.some((o) => o?.state === state)) return state;
  }
  return null;
}
