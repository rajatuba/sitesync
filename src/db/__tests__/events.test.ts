import { createTestDb } from '../../../test/testDb';
import { dbEvents, withWrite, type Table } from '../events';
import { LOCAL_MIGRATIONS } from '../localSchema';
import { migrate } from '../migrate';
import type { Db } from '../types';

let db: Db;
let received: (Set<Table> | '*')[];
let unsubscribe: () => void;

beforeEach(async () => {
  db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
  received = [];
  unsubscribe = dbEvents.subscribe((t) => received.push(t));
});

afterEach(() => unsubscribe());

const kvCount = async () =>
  (await db.getFirst<{ n: number }>('SELECT COUNT(*) AS n FROM kv'))!.n;

test('withWrite emits tables only after commit, and not on rollback', async () => {
  const result = await withWrite(db, ['kv', 'outbox'], async (tx) => {
    await tx.run('INSERT INTO kv (key, value) VALUES (?, ?)', ['a', '1']);
    expect(received).toEqual([]); // nothing emitted while the transaction is open
    return 'done';
  });
  expect(result).toBe('done');
  expect(received).toEqual([new Set(['kv', 'outbox'])]);
  expect(await kvCount()).toBe(1);

  received = [];
  const boom = new Error('boom');
  await expect(
    withWrite(db, ['kv'], async (tx) => {
      await tx.run('INSERT INTO kv (key, value) VALUES (?, ?)', ['b', '2']);
      throw boom;
    }),
  ).rejects.toBe(boom);
  expect(received).toEqual([]);
  expect(await kvCount()).toBe(1); // the insert was rolled back
});

test("emit('*') notifies listeners with '*'", () => {
  dbEvents.emit('*');
  expect(received).toEqual(['*']);
});

test('emit passes the tables as a set', () => {
  dbEvents.emit(['photos', 'inspections', 'photos']);
  expect(received).toEqual([new Set(['photos', 'inspections'])]);
});

test('unsubscribe stops notifications', () => {
  unsubscribe();
  dbEvents.emit(['kv']);
  expect(received).toEqual([]);
});

test('a throwing listener does not stop other listeners or fail a committed withWrite', async () => {
  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  const boom = new Error('listener failed');
  const unsubscribeThrower = dbEvents.subscribe(() => {
    throw boom;
  });
  const later: (Set<Table> | '*')[] = [];
  const unsubscribeLater = dbEvents.subscribe((t) => later.push(t));
  try {
    const result = await withWrite(db, ['kv'], async (tx) => {
      await tx.run('INSERT INTO kv (key, value) VALUES (?, ?)', ['c', '3']);
      return 42;
    });
    expect(result).toBe(42);
    expect(received).toEqual([new Set(['kv'])]);
    expect(later).toEqual([new Set(['kv'])]);
    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), boom);
  } finally {
    unsubscribeThrower();
    unsubscribeLater();
    errorSpy.mockRestore();
  }
});
