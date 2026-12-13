import * as SQLite from 'expo-sqlite';

import type { Db, SqlParam } from './types';

/** Common query surface of SQLiteDatabase and the Transaction passed to withExclusiveTransactionAsync. */
type Queryable = Pick<
  SQLite.SQLiteDatabase,
  'runAsync' | 'getAllAsync' | 'getFirstAsync' | 'execAsync'
>;

function adapt(q: Queryable, transaction: Db['transaction']): Db {
  return {
    async run(sql, params: SqlParam[] = []) {
      const r = await q.runAsync(sql, params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    getAll: <T>(sql: string, params: SqlParam[] = []) => q.getAllAsync<T>(sql, params),
    async getFirst<T>(sql: string, params: SqlParam[] = []) {
      return (await q.getFirstAsync<T>(sql, params)) ?? null;
    },
    exec: (sql) => q.execAsync(sql),
    transaction,
  };
}

export async function openExpoDb(name: string): Promise<Db> {
  const raw = await SQLite.openDatabaseAsync(name);
  await raw.execAsync('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

  const makeTx = (txn: Queryable): Db => {
    const tx: Db = adapt(txn, (fn) => fn(tx)); // nested: run inline
    return tx;
  };

  return adapt(raw, async <T>(fn: (tx: Db) => Promise<T>): Promise<T> => {
    // withExclusiveTransactionAsync resolves void, so carry the result out via closure.
    let result!: T;
    await raw.withExclusiveTransactionAsync(async (txn) => {
      result = await fn(makeTx(txn));
    });
    return result;
  });
}
