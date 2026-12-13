export type SqlParam = string | number | null;

export interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface Db {
  run(sql: string, params?: SqlParam[]): Promise<RunResult>;
  getAll<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  getFirst<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
  /** Runs fn atomically. A nested call on the provided tx runs fn(tx) inline. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}
