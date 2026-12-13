import { execFileSync } from 'child_process';
import path from 'path';
import {
  CATEGORIES,
  PRIORITIES,
  STATUSES,
  inspectionFieldsSchema,
  pickFields,
  type Category,
  type Inspection,
} from '@/domain/inspection';
import { SEED_COUNT, SEED_VALUE, generateSeedInspections } from '../seed';

const NOW = new Date(2026, 11, 14, 10, 30, 0);
const DAY_MS = 24 * 60 * 60 * 1000;

function localDate(base: Date, offsetDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const records = generateSeedInspections(SEED_COUNT, SEED_VALUE, NOW);

test('exports the agreed constants', () => {
  expect(SEED_COUNT).toBe(250);
  expect(SEED_VALUE).toBe(42);
});

test('same (count, seed, now) produces deep-equal output', () => {
  expect(generateSeedInspections(SEED_COUNT, SEED_VALUE, new Date(NOW.getTime()))).toEqual(records);
});

test('a different seed produces different records', () => {
  const other = generateSeedInspections(SEED_COUNT, SEED_VALUE + 1, NOW);
  expect(other.map((r) => r.id)).not.toEqual(records.map((r) => r.id));
});

test('returns count records with unique UUID-v4-shaped ids', () => {
  expect(records).toHaveLength(250);
  expect(new Set(records.map((r) => r.id)).size).toBe(250);
  for (const r of records) {
    expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});

test('every record passes inspectionFieldsSchema unchanged', () => {
  for (const r of records) {
    const parsed = inspectionFieldsSchema.safeParse(pickFields(r));
    expect(parsed.success).toBe(true);
    // Already trimmed and normalized, so parsing must not alter anything.
    expect(parsed.success && parsed.data).toEqual(pickFields(r));
  }
});

test('all statuses, priorities and categories appear', () => {
  expect(new Set(records.map((r) => r.status))).toEqual(new Set(STATUSES));
  expect(new Set(records.map((r) => r.priority))).toEqual(new Set(PRIORITIES));
  expect(new Set(records.map((r) => r.category))).toEqual(new Set(CATEGORIES));
});

test('scheduledFor falls within now -60/+30 days (local time)', () => {
  const min = localDate(NOW, -60);
  const max = localDate(NOW, 30);
  for (const r of records) {
    expect(r.scheduledFor >= min && r.scheduledFor <= max).toBe(true);
  }
  // Varied: both past and future dates appear.
  const today = localDate(NOW, 0);
  expect(records.some((r) => r.scheduledFor < today)).toBe(true);
  expect(records.some((r) => r.scheduledFor > today)).toBe(true);
});

test('at least 30% of records have non-empty notes', () => {
  const withNotes = records.filter((r) => r.notes.length > 0).length;
  expect(withNotes / records.length).toBeGreaterThanOrEqual(0.3);
});

test('createdAt/updatedAt are ISO UTC, ordered, and within the past 90 days', () => {
  const earliest = NOW.getTime() - 90 * DAY_MS;
  for (const r of records) {
    expect(r.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(r.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const created = Date.parse(r.createdAt);
    const updated = Date.parse(r.updatedAt);
    expect(created).toBeGreaterThanOrEqual(earliest);
    expect(updated).toBeGreaterThanOrEqual(created);
    expect(updated).toBeLessThanOrEqual(NOW.getTime());
  }
});

const CATEGORY_LABELS: Record<Category, string> = {
  electrical: 'Electrical',
  fire_safety: 'Fire safety',
  structural: 'Structural',
  plumbing: 'Plumbing',
  hvac: 'HVAC',
};

test('titles are "<Category label> inspection — <Site>" with the label matching the category', () => {
  for (const r of records) {
    expect(r.title).toBe(`${CATEGORY_LABELS[r.category]} inspection — ${r.siteName}`);
  }
});

test('createdAt falls before the scheduled day (local midnight)', () => {
  for (const r of records) {
    const [y, m, d] = r.scheduledFor.split('-').map(Number);
    expect(Date.parse(r.createdAt)).toBeLessThan(new Date(y, m - 1, d).getTime());
  }
});

test('uses about a dozen inspector names', () => {
  const inspectors = new Set(records.map((r) => r.inspector));
  expect(inspectors.size).toBeGreaterThanOrEqual(10);
  expect(inspectors.size).toBeLessThanOrEqual(14);
});

describe('across time zones', () => {
  // 05:00 UTC: Dec 13 in Los Angeles, Dec 14 in UTC, Dec 14 19:00 in Kiritimati (UTC+14).
  // The Los Angeles −60/+30 day window crosses the Nov 1 DST transition.
  const NOW_MS = Date.UTC(2026, 11, 14, 5);
  const ZONES = ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati'];
  const SCRIPT = path.resolve(__dirname, '../../../test/seedInTz.cjs');

  const generateIn = (tz: string): Inspection[] =>
    JSON.parse(
      execFileSync(process.execPath, [SCRIPT, String(NOW_MS), String(SEED_COUNT), String(SEED_VALUE)], {
        env: { ...process.env, TZ: tz },
        encoding: 'utf8',
      }),
    );
  const byZone = new Map(ZONES.map((tz) => [tz, generateIn(tz)]));
  const withoutSchedule = (rs: Inspection[]) => rs.map(({ scheduledFor: _omit, ...rest }) => rest);

  test('every field except scheduledFor is identical in every zone', () => {
    const reference = withoutSchedule(byZone.get('UTC')!);
    for (const tz of ZONES) {
      expect(withoutSchedule(byZone.get(tz)!)).toEqual(reference);
    }
  });

  test('scheduledFor stays in the local −60/+30 window and after the local createdAt date', () => {
    for (const tz of ZONES) {
      const localDateOf = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(ms);
      const min = localDateOf(NOW_MS - 60 * DAY_MS);
      const max = localDateOf(NOW_MS + 30 * DAY_MS);
      for (const r of byZone.get(tz)!) {
        expect(r.scheduledFor >= min && r.scheduledFor <= max).toBe(true);
        expect(localDateOf(Date.parse(r.createdAt)) < r.scheduledFor).toBe(true);
      }
    }
  });
});
