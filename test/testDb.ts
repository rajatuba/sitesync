import Database from 'better-sqlite3';

import type { Db, SqlParam } from '../src/db/types';

/** In-memory better-sqlite3 implementation of Db for Node tests. */
export function createTestDb(): Db {
  const raw = new Database(':memory:');
  raw.pragma('foreign_keys = ON');

  // Promise mutex: transactions run one at a time so they can't interleave.
  let tail: Promise<unknown> = Promise.resolve();

  const base: Omit<Db, 'transaction'> = {
    async run(sql, params: SqlParam[] = []) {
      const r = raw.prepare(sql).run(...params);
      return { changes: r.changes, lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getAll<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async getFirst<T>(sql: string, params: SqlParam[] = []) {
      return (raw.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async exec(sql) {
      raw.exec(sql);
    },
  };

  const tx: Db = { ...base, transaction: (fn) => fn(tx) }; // nested: inline

  return {
    ...base,
    transaction<T>(fn: (t: Db) => Promise<T>): Promise<T> {
      const result = tail.then(async () => {
        raw.exec('BEGIN');
        try {
          const value = await fn(tx);
          raw.exec('COMMIT');
          return value;
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      });
      tail = result.catch(() => undefined);
      return result;
    },
  };
}
