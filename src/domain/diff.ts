import { EDITABLE_FIELDS, type InspectionFields } from './inspection';

export interface FieldConflict {
  field: keyof InspectionFields;
  base: unknown;
  local: unknown;
  remote: unknown;
}

export function diffFields(base: InspectionFields, next: InspectionFields): Partial<InspectionFields> {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE_FIELDS) if (base[k] !== next[k]) out[k] = next[k];
  return out as Partial<InspectionFields>;
}

/** Local-only and remote-only changes are applied; fields changed differently on both sides conflict (merged keeps local). */
export function threeWayMerge(
  base: InspectionFields,
  local: InspectionFields,
  remote: InspectionFields,
): { merged: InspectionFields; conflicts: FieldConflict[]; autoFromRemote: (keyof InspectionFields)[] } {
  const merged: Record<string, unknown> = { ...local };
  const conflicts: FieldConflict[] = [];
  const autoFromRemote: (keyof InspectionFields)[] = [];
  for (const k of EDITABLE_FIELDS) {
    const localChanged = local[k] !== base[k];
    const remoteChanged = remote[k] !== base[k];
    if (remoteChanged && !localChanged) {
      merged[k] = remote[k];
      autoFromRemote.push(k);
    } else if (localChanged && remoteChanged && local[k] !== remote[k]) {
      conflicts.push({ field: k, base: base[k], local: local[k], remote: remote[k] });
    }
  }
  return { merged: merged as unknown as InspectionFields, conflicts, autoFromRemote };
}
