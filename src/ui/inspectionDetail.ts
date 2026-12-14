/** What the detail screen shows besides the fields: how far the inspection is from the server. */
import { getInspection, type LocalInspection } from '@/data/inspectionsRepo';
import { opsForInspection } from '@/data/outbox';
import type { Db } from '@/db/types';
import { getConflict, type ConflictKind } from '@/sync/conflicts';

export interface InspectionDetail {
  inspection: LocalInspection;
  /** Attempts of the op that failed or is waiting to try again. 0 if nothing has failed. */
  attempts: number;
  /** Set when the inspection needs review. */
  conflictKind: ConflictKind | null;
}

/** Null if the inspection doesn't exist or is deleted. */
export async function loadInspectionDetail(db: Db, id: string): Promise<InspectionDetail | null> {
  const inspection = await getInspection(db, id);
  if (!inspection) return null;
  const ops = await opsForInspection(db, id);
  const failed = ops.find((op) => op.state === 'failed');
  const retrying = ops.filter((op) => op.state === 'queued' && op.lastError !== null);
  const attempts = failed?.attempts ?? Math.max(0, ...retrying.map((op) => op.attempts));
  const conflictKind = inspection.syncStatus === 'conflict' ? ((await getConflict(db, id))?.kind ?? null) : null;
  return { inspection, attempts, conflictKind };
}
