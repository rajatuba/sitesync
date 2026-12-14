// Device implementation of the app's `Db` interface, backed by expo-sqlite.
// The rest of the app only sees `Db`; tests use the better-sqlite3 version in test/testDb.ts.
import * as SQLite from 'expo-sqlite';

import type { Db, SqlParam } from './types';

/** Query methods shared by the database handle and the transaction handle. */
type Queryable = Pick<
  SQLite.SQLiteDatabase,
  'runAsync' | 'getAllAsync' | 'getFirstAsync' | 'execAsync'
>;

/** Wraps an expo-sqlite handle in the `Db` shape; `transaction` is supplied by the caller. */
function adapt(q: Queryable, transaction: Db['transaction']): Db {
  return {
    async run(sql, params: SqlParam[] = []) {
      const r = await q.runAsync(sql, params);
      // Return only the fields `Db` promises.
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    getAll: <T>(sql: string, params: SqlParam[] = []) => q.getAllAsync<T>(sql, params),
    async getFirst<T>(sql: string, params: SqlParam[] = []) {
      // expo-sqlite may return undefined for "no row"; `Db` promises null.
      return (await q.getFirstAsync<T>(sql, params)) ?? null;
    },
    exec: (sql) => q.execAsync(sql),
    transaction,
  };
}

/**
 * Opens (or creates) the named database file and returns it as a `Db`. Open each file once:
 * the transaction queue belongs to the returned `Db`.
 */
export async function openExpoDb(name: string): Promise<Db> {
  const raw = await SQLite.openDatabaseAsync(name);
  // WAL: readers don't block the writer. Note: these pragmas apply to this connection only;
  // exclusive transactions run on their own connection (see below).
  await raw.execAsync('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

  // Db for use inside a transaction. Calling tx.transaction() again does not open a
  // second transaction; it just runs the function in the current one.
  const makeTx = (txn: Queryable): Db => {
    const tx: Db = adapt(txn, (fn) => fn(tx));
    return tx;
  };

  const runExclusive = async <T>(fn: (tx: Db) => Promise<T>): Promise<T> => {
    // Exclusive transaction: runs on a dedicated connection, so other queries can't
    // interleave with it. Commits if fn resolves, rolls back if it throws.
    // withExclusiveTransactionAsync resolves to void, so fn's result is passed out via a closure.
    let result!: T;
    await raw.withExclusiveTransactionAsync(async (txn) => {
      result = await fn(makeTx(txn));
    });
    return result;
  };

  // Each exclusive transaction opens its own connection, and SQLite allows one writer at a
  // time, so overlapping ones would fail with "database is locked". This queue runs them one
  // by one. It only covers `transaction`, so every write must go through it. Inside fn use tx:
  // calling the root db's `transaction` there would wait for itself forever.
  let tail: Promise<unknown> = Promise.resolve();
  return adapt(raw, <T>(fn: (tx: Db) => Promise<T>): Promise<T> => {
    const result = tail.then(() => runExclusive(fn));
    // A failed transaction rejects for its caller but must not block the ones behind it.
    tail = result.catch(() => undefined);
    return result;
  });
}
