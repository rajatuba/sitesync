import { getInspection } from '@/data/inspectionsRepo';
import { listPhotos } from '@/data/photosRepo';
import type { Db } from '@/db/types';
import { threeWayMerge } from '@/domain/diff';
import { EDITABLE_FIELDS, pickFields, type InspectionFields } from '@/domain/inspection';
import { getConflict } from '@/sync/conflicts';

/** A conflict with everything the user needs to see to decide. */
export type ConflictReview = {
  title: string;
  siteName: string;
  /** What the server last acknowledged: the starting point of both sides' changes. */
  base: InspectionFields;
  local: InspectionFields;
  photoCount: number;
} & (
  | { kind: 'edit'; server: InspectionFields }
  | { kind: 'delete_vs_edit'; server: InspectionFields }
  | { kind: 'deleted_remotely'; server: null }
);

export type ReviewOf<K extends ConflictReview['kind']> = Extract<ConflictReview, { kind: K }>;

export type Side = 'local' | 'remote';

/** The side picked per field changed on both. Fields without an entry keep the user's value. */
export type Choices = Partial<Record<keyof InspectionFields, Side>>;

/** Null if there is no conflict (any more). Includes records the user deleted. */
export async function loadConflictReview(db: Db, id: string): Promise<ConflictReview | null> {
  const conflict = await getConflict(db, id);
  if (!conflict) return null;
  const row = await getInspection(db, id, { includeDeleted: true });
  if (!row) return null;
  if (!row.base) throw new Error(`Inspection ${id} is in conflict but was never acknowledged by the server`);

  const shared = {
    title: row.title,
    siteName: row.siteName,
    base: pickFields(row.base),
    local: pickFields(row),
    photoCount: (await listPhotos(db, id)).length,
  };
  if (conflict.kind === 'deleted_remotely') return { ...shared, kind: conflict.kind, server: null };
  if (!conflict.server) throw new Error(`The ${conflict.kind} conflict of ${id} has no server record`);
  return { ...shared, kind: conflict.kind, server: pickFields(conflict.server) };
}

/** True if both would show the user the same thing, so a decision made on one is valid for the other. */
export function isSameReview(a: ConflictReview, b: ConflictReview): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The fields whose value differs. */
export function changedFields(before: InspectionFields, after: InspectionFields): (keyof InspectionFields)[] {
  return EDITABLE_FIELDS.filter((field) => before[field] !== after[field]);
}

/**
 * Every field as it will be saved: the merge of both sides, which keeps the user's value where both
 * changed a field, with the server's value where that was picked instead.
 */
export function chosenValues({ base, local, server }: ReviewOf<'edit'>, choices: Choices): InspectionFields {
  const { merged, conflicts } = threeWayMerge(base, local, server);
  const picked = conflicts.filter(({ field }) => choices[field] === 'remote');
  return { ...merged, ...Object.fromEntries(picked.map(({ field }) => [field, server[field]])) };
}
