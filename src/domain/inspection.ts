import { z } from 'zod';

export const CATEGORIES = ['electrical', 'fire_safety', 'structural', 'plumbing', 'hvac'] as const;
export const STATUSES = ['scheduled', 'in_progress', 'passed', 'failed'] as const;
export const PRIORITIES = ['low', 'medium', 'high'] as const;
export const SYNC_STATUSES = ['synced', 'pending', 'syncing', 'failed', 'conflict'] as const;

export type Category = (typeof CATEGORIES)[number];
export type InspectionStatus = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export interface InspectionFields {
  title: string;
  siteName: string;
  address: string;
  inspector: string;
  category: Category;
  status: InspectionStatus;
  priority: Priority;
  /** ISO date 'YYYY-MM-DD' */
  scheduledFor: string;
  notes: string;
}

export interface Inspection extends InspectionFields {
  id: string;
  createdAt: string;
  updatedAt: string;
}

/** An inspection as the server stores and returns it (TRD 8). */
export interface ServerRecord extends Inspection {
  version: number;
  deleted: boolean;
  photoIds: string[];
}

export const EDITABLE_FIELDS: readonly (keyof InspectionFields)[] = [
  'title',
  'siteName',
  'address',
  'inspector',
  'category',
  'status',
  'priority',
  'scheduledFor',
  'notes',
];

const TOO_LONG = 'form.errors.tooLong';
export const NOTES_MAX = 4000;

export const inspectionFieldsSchema: z.ZodType<InspectionFields> = z.object({
  title: z.string().trim().min(1, 'form.errors.titleRequired').max(120, TOO_LONG),
  siteName: z.string().trim().min(1, 'form.errors.siteRequired').max(120, TOO_LONG),
  address: z.string().trim().max(200, TOO_LONG),
  inspector: z.string().trim().max(80, TOO_LONG),
  category: z.enum(CATEGORIES),
  status: z.enum(STATUSES),
  priority: z.enum(PRIORITIES),
  scheduledFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(NOTES_MAX, TOO_LONG),
});

export function pickFields(x: InspectionFields & object): InspectionFields {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE_FIELDS) out[k] = x[k];
  return out as unknown as InspectionFields;
}
