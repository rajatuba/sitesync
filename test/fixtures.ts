import type { Inspection, InspectionFields } from '@/domain/inspection';

export function makeFields(overrides: Partial<InspectionFields> = {}): InspectionFields {
  return {
    title: 'Roof inspection',
    siteName: 'Harbor Tower',
    address: '1 Main St',
    inspector: 'Sam Lee',
    category: 'structural',
    status: 'scheduled',
    priority: 'medium',
    scheduledFor: '2026-01-15',
    notes: '',
    ...overrides,
  };
}

export function makeInspection(overrides: Partial<Inspection> = {}): Inspection {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...makeFields(),
    ...overrides,
  };
}
