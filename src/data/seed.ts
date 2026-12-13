import {
  CATEGORIES,
  PRIORITIES,
  type Category,
  type Inspection,
  type InspectionStatus,
} from '@/domain/inspection';

// Seed content is sample data and is deliberately not translated (PRD L5).

export const SEED_COUNT = 250;
export const SEED_VALUE = 42;

const DAY_MS = 24 * 60 * 60 * 1000;
const SCHEDULE_PAST_DAYS = 60;
const SCHEDULE_FUTURE_DAYS = 30;
const CREATED_WITHIN_DAYS = 90;

const CATEGORY_LABELS: Record<Category, string> = {
  electrical: 'Electrical',
  fire_safety: 'Fire safety',
  structural: 'Structural',
  plumbing: 'Plumbing',
  hvac: 'HVAC',
};

const SITE_PREFIXES = [
  'Harbor', 'Riverside', 'Oakwood', 'Summit', 'Granite', 'Lakeview', 'Pinecrest',
  'Northgate', 'Westfield', 'Cedar', 'Bayfront', 'Highland', 'Maple', 'Ironworks',
] as const;
const SITE_SUFFIXES = [
  'Tower', 'Plaza', 'Medical Center', 'Warehouse', 'Elementary School', 'Apartments',
  'Office Park', 'Mall', 'Parking Garage', 'Community Center', 'Logistics Hub', 'Hotel',
] as const;

const STREET_NAMES = [
  'Main', 'Oak', 'Pine', 'Elm', 'Washington', 'Lake', 'Hill', 'Park', 'Sunset',
  'Lincoln', 'Jackson', 'Cherry', 'Willow', 'Mill', 'Spring', 'Ridge',
] as const;
const STREET_TYPES = ['St', 'Ave', 'Blvd', 'Rd', 'Dr', 'Ln', 'Way'] as const;
const CITIES = ['Springfield', 'Fairview', 'Riverton', 'Greenville', 'Madison', 'Clinton'] as const;

const INSPECTORS = [
  'Sam Lee', 'Maria Garcia', 'James Carter', 'Priya Patel', 'Daniel Kim', 'Olivia Brown',
  'Ahmed Hassan', 'Emily Chen', 'Lucas Silva', 'Grace Okafor', 'Tom Nguyen', 'Rachel Cohen',
] as const;

const NOTES_GENERAL = [
  'Site contact confirmed access for the morning.',
  'Bring ladder and moisture meter.',
  'Previous inspection flagged minor issues; verify fixes.',
  'Coordinate with facility manager before entering mechanical rooms.',
  'Access via loading dock on the north side.',
  'Tenant requested a copy of the report.',
] as const;
const NOTES_FAILED: Record<Category, readonly string[]> = {
  electrical: [
    'Breaker panel missing labels and two knockouts open.',
    'GFCI outlets in the kitchen did not trip under test.',
  ],
  fire_safety: [
    'Emergency lighting failed the 30-second test on level 2.',
    'Sprinkler head obstructed by storage in room 104.',
  ],
  structural: [
    'Cracks observed in the east stairwell landing; engineer review needed.',
    'Spalling concrete on parking level P1 columns.',
  ],
  plumbing: [
    'Corrosion found on main supply line; replacement required.',
    'Backflow preventer failed the annual test.',
  ],
  hvac: [
    'Condensate drain blocked; water damage on ceiling tiles.',
    'Rooftop unit 3 short-cycling; refrigerant check required.',
  ],
};
const NOTES_PASSED = [
  'All items within tolerance. No follow-up needed.',
  'Minor housekeeping notes shared with site lead.',
  'Checklist completed; report filed with the site office.',
  'Follow-up items from the last visit have been resolved.',
] as const;
const NOTES_IN_PROGRESS = [
  'Halfway through; resuming after lunch.',
  'Waiting on keys for the roof hatch.',
  'Photos of the plant room still to be taken.',
] as const;

type Rng = () => number;

/** mulberry32: small, fast, seedable PRNG returning floats in [0, 1). */
function mulberry32(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function intBetween(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Deterministic UUID v4-shaped id built from PRNG output (not cryptographically random). */
function seededUuid(rng: Rng): string {
  let hex = '';
  for (let i = 0; i < 4; i++) {
    hex += Math.floor(rng() * 4294967296).toString(16).padStart(8, '0');
  }
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    '4' + hex.slice(13, 16),
    variant + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join('-');
}

/** Local calendar day `offsetDays` from `now`, at local midnight. */
function localDay(now: Date, offsetDays: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
}

function toIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function statusFor(rng: Rng, offsetDays: number): InspectionStatus {
  if (offsetDays > 0) return 'scheduled';
  const r = rng();
  if (r < 0.1) return 'scheduled'; // overdue
  if (r < 0.3) return 'in_progress';
  if (r < 0.75) return 'passed';
  return 'failed';
}

function notesFor(rng: Rng, status: InspectionStatus, category: Category): string {
  const chance = status === 'failed' ? 0.9 : 0.4;
  if (rng() >= chance) return '';
  switch (status) {
    case 'failed':
      return pick(rng, NOTES_FAILED[category]);
    case 'passed':
      return pick(rng, NOTES_PASSED);
    case 'in_progress':
      return pick(rng, NOTES_IN_PROGRESS);
    default:
      return pick(rng, NOTES_GENERAL);
  }
}

/**
 * Deterministic sample inspections: the same (count, seed, now) always yields
 * deep-equal output in a given time zone, so the local DB and the mock server can be
 * seeded identically. Across zones only `scheduledFor` (a local calendar date) differs.
 */
export function generateSeedInspections(count: number, seed: number, now: Date): Inspection[] {
  const rng = mulberry32(seed);
  const nowMs = now.getTime();
  const earliestCreatedMs = nowMs - CREATED_WITHIN_DAYS * DAY_MS;
  const out: Inspection[] = [];

  for (let i = 0; i < count; i++) {
    const id = seededUuid(rng);
    const category = pick(rng, CATEGORIES);
    const siteName = `${pick(rng, SITE_PREFIXES)} ${pick(rng, SITE_SUFFIXES)}`;
    const address = `${intBetween(rng, 1, 9999)} ${pick(rng, STREET_NAMES)} ${pick(rng, STREET_TYPES)}, ${pick(rng, CITIES)}`;
    const inspector = pick(rng, INSPECTORS);
    const priority = pick(rng, PRIORITIES);
    const offsetDays = intBetween(rng, -SCHEDULE_PAST_DAYS, SCHEDULE_FUTURE_DAYS);
    const scheduledDay = localDay(now, offsetDays);
    const status = statusFor(rng, offsetDays);
    const notes = notesFor(rng, status, category);

    // Timestamps use only epoch-ms arithmetic so they don't depend on the time zone.
    // The 2-day margin keeps createdAt on an earlier local date than scheduledFor in
    // every zone, even across a DST change; createdAt is never after now.
    const createdUpperMs = Math.min(nowMs, nowMs + (offsetDays - 2) * DAY_MS);
    const createdMs = earliestCreatedMs + Math.floor(rng() * (createdUpperMs - earliestCreatedMs));
    const updatedMs = rng() < 0.4 ? createdMs : createdMs + Math.floor(rng() * (nowMs - createdMs));

    out.push({
      id,
      title: `${CATEGORY_LABELS[category]} inspection — ${siteName}`,
      siteName,
      address,
      inspector,
      category,
      status,
      priority,
      scheduledFor: toIsoDate(scheduledDay),
      notes,
      createdAt: new Date(createdMs).toISOString(),
      updatedAt: new Date(updatedMs).toISOString(),
    });
  }
  return out;
}
