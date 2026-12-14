import { performance } from 'perf_hooks';

import {
  PRIORITIES,
  pickFields,
  type Inspection,
  type ServerRecord,
} from '@/domain/inspection';
import { LOCAL_MIGRATIONS } from '@/db/localSchema';
import { migrate } from '@/db/migrate';
import type { Db } from '@/db/types';

import { makeFields, makeInspection } from '../../../test/fixtures';
import { createTestDb } from '../../../test/testDb';
import {
  countBySyncStatus,
  getInspection,
  hardDeleteInspection,
  insertInspection,
  listInspections,
  setDeletedAt,
  setSyncMeta,
  updateFields,
  upsertFromServer,
  type ListQuery,
  type LocalInspection,
  type SortKey,
} from '../inspectionsRepo';
import { insertPhoto, listPhotos, type LocalPhoto } from '../photosRepo';
import { SEED_COUNT, SEED_VALUE, generateSeedInspections } from '../seed';

const NOW = new Date(Date.UTC(2026, 11, 14, 10, 30, 0));
const seed = generateSeedInspections(SEED_COUNT, SEED_VALUE, NOW);

function toLocal(i: Inspection, overrides: Partial<LocalInspection> = {}): LocalInspection {
  return {
    ...i,
    serverVersion: 1,
    base: pickFields(i),
    syncStatus: 'synced',
    lastError: null,
    deletedAt: null,
    ...overrides,
  };
}

function makePhoto(overrides: Partial<LocalPhoto> = {}): LocalPhoto {
  const id = overrides.id ?? 'photo-1';
  return {
    id,
    inspectionId: seed[0].id,
    localPath: `photos/${seed[0].id}/${id}.jpg`,
    thumbPath: `photos/${seed[0].id}/${id}_thumb.jpg`,
    width: 1600,
    height: 1200,
    bytes: 250_000,
    uploadedBytes: 0,
    remoteUrl: null,
    uploadStatus: 'pending',
    createdAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

const ALL: ListQuery = {
  search: '',
  statuses: [],
  priorities: [],
  syncStatuses: [],
  sort: 'updated_desc',
};

let db: Db;

beforeEach(async () => {
  db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
  await db.transaction(async (tx) => {
    for (const rec of seed) await insertInspection(tx, toLocal(rec));
  });
});

const ids = (items: { id: string }[]) => items.map((i) => i.id).sort();

describe('listInspections', () => {
  test('returns every live row for an empty query', async () => {
    expect(await listInspections(db, ALL)).toHaveLength(SEED_COUNT);
    expect(await listInspections(db, { ...ALL, search: '   ' })).toHaveLength(SEED_COUNT);
  });

  test('search matches title, site, address, inspector case-insensitively', async () => {
    const rows = [
      makeInspection({ id: 'm-title', ...makeFields({ title: 'Check ZephyrQuartz pump' }) }),
      makeInspection({ id: 'm-site', ...makeFields({ siteName: 'zephyrquartz Plaza' }) }),
      makeInspection({ id: 'm-address', ...makeFields({ address: '9 ZEPHYRQUARTZ Way' }) }),
      makeInspection({ id: 'm-inspector', ...makeFields({ inspector: 'Ana Zephyrquartz' }) }),
      makeInspection({ id: 'm-notes', ...makeFields({ notes: 'zephyrquartz in notes only' }) }),
    ];
    await db.transaction(async (tx) => {
      for (const r of rows) await insertInspection(tx, toLocal(r));
    });

    const found = await listInspections(db, { ...ALL, search: '  zEPHYRquartz ' });
    expect(ids(found)).toEqual(['m-address', 'm-inspector', 'm-site', 'm-title']);
  });

  test('search escapes % and _', async () => {
    const rows = [
      makeInspection({ id: 'pct', ...makeFields({ title: 'Valve 100% open' }) }),
      makeInspection({ id: 'no-pct', ...makeFields({ title: 'Valve 1000 open' }) }),
      makeInspection({ id: 'under', ...makeFields({ title: 'Tank Q_7 check' }) }),
      makeInspection({ id: 'no-under', ...makeFields({ title: 'Tank QX7 check' }) }),
      makeInspection({ id: 'slash', ...makeFields({ title: 'Panel K\\9 check' }) }),
      makeInspection({ id: 'no-slash', ...makeFields({ title: 'Panel K9 check' }) }),
    ];
    await db.transaction(async (tx) => {
      for (const r of rows) await insertInspection(tx, toLocal(r));
    });

    expect(ids(await listInspections(db, { ...ALL, search: '100%' }))).toEqual(['pct']);
    expect(ids(await listInspections(db, { ...ALL, search: 'Q_7' }))).toEqual(['under']);
    expect(ids(await listInspections(db, { ...ALL, search: 'K\\9' }))).toEqual(['slash']);
  });

  test('filters combine with AND across groups, OR within a group', async () => {
    const q: ListQuery = { ...ALL, statuses: ['passed', 'failed'], priorities: ['high'] };
    const expected = seed
      .filter((r) => (r.status === 'passed' || r.status === 'failed') && r.priority === 'high')
      .map((r) => r.id)
      .sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(ids(await listInspections(db, q))).toEqual(expected);

    // Sync status group: mark a few rows, then combine with a priority filter.
    const pending = seed.slice(0, 10);
    const conflicted = seed.slice(10, 20);
    await db.transaction(async (tx) => {
      for (const r of pending) await setSyncMeta(tx, r.id, { syncStatus: 'pending' });
      for (const r of conflicted) await setSyncMeta(tx, r.id, { syncStatus: 'conflict' });
    });
    const syncQ: ListQuery = { ...ALL, syncStatuses: ['pending', 'conflict'], priorities: ['high', 'low'] };
    const syncExpected = [...pending, ...conflicted]
      .filter((r) => r.priority === 'high' || r.priority === 'low')
      .map((r) => r.id)
      .sort();
    expect(syncExpected.length).toBeGreaterThan(0);
    expect(ids(await listInspections(db, syncQ))).toEqual(syncExpected);

    // Search ANDs with the filters too.
    const target = pending.find((r) => r.priority === 'high' || r.priority === 'low')!;
    expect(ids(await listInspections(db, { ...syncQ, search: target.address }))).toContain(target.id);
    expect(
      (await listInspections(db, { ...syncQ, search: target.address })).every(
        (r) => r.syncStatus !== 'synced',
      ),
    ).toBe(true);
  });

  test('excludes soft-deleted rows', async () => {
    await db.transaction((tx) => setDeletedAt(tx, seed[0].id, '2026-12-14T10:00:00.000Z'));
    const list = await listInspections(db, ALL);
    expect(list).toHaveLength(SEED_COUNT - 1);
    expect(list.map((r) => r.id)).not.toContain(seed[0].id);

    await db.transaction((tx) => setDeletedAt(tx, seed[0].id, null));
    expect(await listInspections(db, ALL)).toHaveLength(SEED_COUNT);
  });

  test('sorts priority_desc as high > medium > low, then updated_desc', async () => {
    const rank = (p: string) => PRIORITIES.indexOf(p as (typeof PRIORITIES)[number]);
    const list = await listInspections(db, { ...ALL, sort: 'priority_desc' });
    expect(list).toHaveLength(SEED_COUNT);
    expect(list[0].priority).toBe('high');
    expect(list[list.length - 1].priority).toBe('low');
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      expect(rank(a.priority)).toBeGreaterThanOrEqual(rank(b.priority));
      if (a.priority === b.priority) expect(a.updatedAt >= b.updatedAt).toBe(true);
    }
  });

  test('sorts updated_desc and scheduled_asc', async () => {
    const byUpdated = await listInspections(db, ALL);
    for (let i = 1; i < byUpdated.length; i++) {
      expect(byUpdated[i - 1].updatedAt >= byUpdated[i].updatedAt).toBe(true);
    }
    const bySchedule = await listInspections(db, { ...ALL, sort: 'scheduled_asc' });
    for (let i = 1; i < bySchedule.length; i++) {
      expect(bySchedule[i - 1].scheduledFor <= bySchedule[i].scheduledFor).toBe(true);
    }
  });

  test('list item carries first photo thumb and photoCount', async () => {
    const insp = seed[0];
    await db.transaction(async (tx) => {
      await insertPhoto(tx, makePhoto({ id: 'p-late', createdAt: '2026-12-03T00:00:00.000Z' }));
      await insertPhoto(tx, makePhoto({ id: 'p-first', createdAt: '2026-12-02T00:00:00.000Z' }));
      // Older but deleted: neither the thumb nor counted.
      await insertPhoto(
        tx,
        makePhoto({
          id: 'p-deleted',
          createdAt: '2026-12-01T00:00:00.000Z',
          deletedAt: '2026-12-04T00:00:00.000Z',
        }),
      );
    });

    const list = await listInspections(db, ALL);
    const item = list.find((r) => r.id === insp.id)!;
    expect(item).toEqual({
      id: insp.id,
      title: insp.title,
      siteName: insp.siteName,
      status: insp.status,
      priority: insp.priority,
      category: insp.category,
      scheduledFor: insp.scheduledFor,
      updatedAt: insp.updatedAt,
      syncStatus: 'synced',
      retrying: false,
      thumbPath: `photos/${insp.id}/p-first_thumb.jpg`,
      photoCount: 2,
    });

    const other = list.find((r) => r.id === seed[1].id)!;
    expect(other.thumbPath).toBeNull();
    expect(other.photoCount).toBe(0);
  });

  test('falls back to updated_desc for an unknown sort key', async () => {
    const list = await listInspections(db, { ...ALL, sort: 'bogus' as SortKey });
    expect(list.map((r) => r.id)).toEqual((await listInspections(db, ALL)).map((r) => r.id));
    const viaPrototype = await listInspections(db, { ...ALL, sort: 'toString' as SortKey });
    expect(viaPrototype).toHaveLength(SEED_COUNT);
  });

  test('list query on 250 rows resolves under 50 ms', async () => {
    // 0-3 photos per row, some soft-deleted, so the thumbnail and count subqueries do real work.
    let photos = 0;
    await db.transaction(async (tx) => {
      for (const [i, rec] of seed.entries()) {
        for (let n = 0; n < i % 4; n++) {
          const id = `${rec.id}-p${n}`;
          await insertPhoto(
            tx,
            makePhoto({
              id,
              inspectionId: rec.id,
              localPath: `photos/${rec.id}/${id}.jpg`,
              thumbPath: `photos/${rec.id}/${id}_thumb.jpg`,
              createdAt: `2026-12-0${n + 1}T00:00:00.000Z`,
              deletedAt: n === 0 && i % 8 === 3 ? '2026-12-05T00:00:00.000Z' : null,
            }),
          );
          photos++;
        }
      }
    });
    expect(photos).toBeGreaterThan(300);

    await listInspections(db, ALL); // warm-up
    const start = performance.now();
    const list = await listInspections(db, ALL);
    const elapsed = performance.now() - start;
    expect(list).toHaveLength(SEED_COUNT);
    expect(list.some((r) => r.photoCount === 3)).toBe(true);
    expect(list.some((r) => r.photoCount === 2 && r.thumbPath?.endsWith('-p1_thumb.jpg'))).toBe(true);
    expect(elapsed).toBeLessThan(50);
  });
});

describe('inspection rows', () => {
  test('insertInspection and getInspection round-trip every field', async () => {
    const local = toLocal(makeInspection({ id: 'rt-1', notes: 'hello' }), {
      serverVersion: 3,
      syncStatus: 'failed',
      lastError: 'network',
    });
    const neverSynced = toLocal(makeInspection({ id: 'rt-2' }), {
      serverVersion: null,
      base: null,
      syncStatus: 'pending',
    });
    await db.transaction(async (tx) => {
      await insertInspection(tx, local);
      await insertInspection(tx, neverSynced);
    });
    expect(await getInspection(db, 'rt-1')).toEqual(local);
    expect(await getInspection(db, 'rt-2')).toEqual(neverSynced);
    expect(await getInspection(db, 'missing')).toBeNull();
  });

  test('getInspection hides soft-deleted rows unless includeDeleted', async () => {
    const at = '2026-12-14T10:00:00.000Z';
    await db.transaction((tx) => setDeletedAt(tx, seed[0].id, at));
    expect(await getInspection(db, seed[0].id)).toBeNull();
    expect(await getInspection(db, seed[0].id, { includeDeleted: true })).toEqual(
      toLocal(seed[0], { deletedAt: at }),
    );
  });

  test('updateFields changes only the given fields and updatedAt', async () => {
    const before = (await getInspection(db, seed[0].id))!;
    await db.transaction((tx) =>
      updateFields(tx, seed[0].id, { title: 'New title', notes: 'New notes' }, '2026-12-14T11:00:00.000Z'),
    );
    expect(await getInspection(db, seed[0].id)).toEqual({
      ...before,
      title: 'New title',
      notes: 'New notes',
      updatedAt: '2026-12-14T11:00:00.000Z',
    });
  });

  test('setSyncMeta writes only the given keys', async () => {
    const before = (await getInspection(db, seed[0].id))!;
    await db.transaction((tx) => setSyncMeta(tx, seed[0].id, { syncStatus: 'failed', lastError: 'boom' }));
    expect(await getInspection(db, seed[0].id)).toEqual({
      ...before,
      syncStatus: 'failed',
      lastError: 'boom',
    });

    const newBase = makeFields({ title: 'Server title' });
    await db.transaction((tx) =>
      setSyncMeta(tx, seed[0].id, { serverVersion: 7, base: newBase, lastError: null }),
    );
    expect(await getInspection(db, seed[0].id)).toEqual({
      ...before,
      serverVersion: 7,
      base: newBase,
      syncStatus: 'failed',
      lastError: null,
    });

    await db.transaction((tx) => setSyncMeta(tx, seed[0].id, { base: null, serverVersion: null }));
    const cleared = (await getInspection(db, seed[0].id))!;
    expect(cleared.base).toBeNull();
    expect(cleared.serverVersion).toBeNull();
  });

  test('upsertFromServer inserts a new record as synced', async () => {
    const rec: ServerRecord = {
      ...makeInspection({ id: 'srv-1', title: 'From server' }),
      version: 4,
      deleted: false,
      photoIds: [],
    };
    await db.transaction((tx) => upsertFromServer(tx, rec));
    expect(await getInspection(db, 'srv-1')).toEqual({
      ...makeInspection({ id: 'srv-1', title: 'From server' }),
      serverVersion: 4,
      base: pickFields(rec),
      syncStatus: 'synced',
      lastError: null,
      deletedAt: null,
    });
  });

  test('upsertFromServer overwrites an existing row and leaves photos alone', async () => {
    const id = seed[0].id;
    await db.transaction(async (tx) => {
      await setSyncMeta(tx, id, { syncStatus: 'failed', lastError: 'boom' });
      await setDeletedAt(tx, id, '2026-12-14T10:00:00.000Z');
      await insertPhoto(tx, makePhoto({ id: 'keep-me' }));
    });
    const edited: Inspection = {
      ...seed[0],
      title: 'Edited remotely',
      status: 'passed',
      updatedAt: '2026-12-14T12:00:00.000Z',
    };
    const rec: ServerRecord = { ...edited, version: 2, deleted: false, photoIds: ['keep-me'] };
    await db.transaction((tx) => upsertFromServer(tx, rec));

    expect(await getInspection(db, id)).toEqual({
      ...edited,
      serverVersion: 2,
      base: pickFields(rec),
      syncStatus: 'synced',
      lastError: null,
      deletedAt: null,
    });
    expect((await listPhotos(db, id)).map((p) => p.id)).toEqual(['keep-me']);
  });

  test('hardDeleteInspection removes the row and its photos and returns their files', async () => {
    const id = seed[0].id;
    await db.transaction(async (tx) => {
      await insertPhoto(tx, makePhoto({ id: 'a' }));
      await insertPhoto(tx, makePhoto({ id: 'b', deletedAt: '2026-12-02T00:00:00.000Z' }));
      await insertPhoto(tx, makePhoto({ id: 'other', inspectionId: seed[1].id }));
    });

    const { filePaths } = await db.transaction((tx) => hardDeleteInspection(tx, id));

    expect([...filePaths].sort()).toEqual(
      [
        `photos/${id}/a.jpg`,
        `photos/${id}/a_thumb.jpg`,
        `photos/${id}/b.jpg`,
        `photos/${id}/b_thumb.jpg`,
      ].sort(),
    );
    expect(await getInspection(db, id, { includeDeleted: true })).toBeNull();
    const left = await db.getAll<{ id: string }>('SELECT id FROM photos ORDER BY id');
    expect(left.map((r) => r.id)).toEqual(['other']);
  });

  test('countBySyncStatus returns a count for every status', async () => {
    await db.transaction(async (tx) => {
      await setSyncMeta(tx, seed[0].id, { syncStatus: 'pending' });
      await setSyncMeta(tx, seed[1].id, { syncStatus: 'pending' });
      await setSyncMeta(tx, seed[2].id, { syncStatus: 'conflict' });
      // A tombstone still waiting to sync its delete is counted.
      await setDeletedAt(tx, seed[1].id, '2026-12-14T10:00:00.000Z');
    });
    expect(await countBySyncStatus(db)).toEqual({
      synced: SEED_COUNT - 3,
      pending: 2,
      syncing: 0,
      failed: 0,
      conflict: 1,
    });
  });
});
