import { createTestDb } from '../../../test/testDb';
import { LOCAL_MIGRATIONS } from '../localSchema';
import { migrate } from '../migrate';

const userVersion = async (db: ReturnType<typeof createTestDb>) =>
  (await db.getFirst<{ user_version: number }>('PRAGMA user_version'))!.user_version;

test('creates all local tables and sets user_version', async () => {
  const db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
  const names = (
    await db.getAll<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")
  ).map((r) => r.name);
  expect(names).toEqual(
    expect.arrayContaining(['inspections', 'photos', 'outbox', 'conflicts', 'kv']),
  );
  expect(await userVersion(db)).toBe(LOCAL_MIGRATIONS.length);
});

test('is idempotent', async () => {
  const db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
  await expect(migrate(db, LOCAL_MIGRATIONS)).resolves.toBeUndefined();
  expect(await userVersion(db)).toBe(LOCAL_MIGRATIONS.length);
});

test('runs only steps after the current user_version', async () => {
  const db = createTestDb();
  await migrate(db, ['CREATE TABLE a (x)']);
  await migrate(db, ['CREATE TABLE a (x)', 'CREATE TABLE b (y)']);
  expect(await userVersion(db)).toBe(2);
});

test('a failing step rolls back and keeps user_version', async () => {
  const db = createTestDb();
  await expect(
    migrate(db, ['CREATE TABLE a (x)', 'CREATE TABLE b (y); SELECT nope FROM missing']),
  ).rejects.toThrow();
  expect(await userVersion(db)).toBe(1);
  const b = await db.getFirst("SELECT name FROM sqlite_master WHERE name='b'");
  expect(b).toBeNull();
});

test('transaction rolls back on throw', async () => {
  const db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
  await expect(
    db.transaction(async (tx) => {
      await tx.run('INSERT INTO kv (key, value) VALUES (?, ?)', ['k', 'v']);
      throw new Error('boom');
    }),
  ).rejects.toThrow('boom');
  expect(await db.getFirst('SELECT * FROM kv WHERE key = ?', ['k'])).toBeNull();
});

test('transaction commits and nested transaction runs inline', async () => {
  const db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
  await db.transaction(async (tx) => {
    await tx.transaction(async (inner) => {
      expect(inner).toBe(tx);
      await inner.run('INSERT INTO kv (key, value) VALUES (?, ?)', ['k', 'v']);
    });
  });
  expect(await db.getFirst<{ value: string }>('SELECT value FROM kv WHERE key = ?', ['k'])).toEqual({
    value: 'v',
  });
});

test('concurrent transactions do not interleave', async () => {
  const db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
  const failing = db.transaction(async (tx) => {
    await tx.run('INSERT INTO kv (key, value) VALUES (?, ?)', ['a', '1']);
    await new Promise((r) => setTimeout(r, 10));
    throw new Error('boom');
  });
  const ok = db.transaction(async (tx) => {
    await tx.run('INSERT INTO kv (key, value) VALUES (?, ?)', ['b', '2']);
  });
  await expect(failing).rejects.toThrow('boom');
  await ok;
  const keys = (await db.getAll<{ key: string }>('SELECT key FROM kv')).map((r) => r.key);
  expect(keys).toEqual(['b']);
});
