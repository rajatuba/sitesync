import type { Db } from './types';

export type Table = 'inspections' | 'photos' | 'outbox' | 'conflicts' | 'kv';

type Listener = (tables: Set<Table> | '*') => void;

const listeners = new Set<Listener>();

/** Tiny change emitter keyed by table name. '*' means "everything may have changed". */
export const dbEvents = {
  emit(tables: Table[] | '*'): void {
    const payload = tables === '*' ? '*' : new Set(tables);
    if (payload !== '*' && payload.size === 0) return;
    // Copy so a listener that unsubscribes during emit doesn't disturb iteration.
    for (const listener of [...listeners]) listener(payload);
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Runs fn in a transaction, then emits `tables` once it has committed. Emits nothing on failure. */
export async function withWrite<T>(db: Db, tables: Table[], fn: (tx: Db) => Promise<T>): Promise<T> {
  const result = await db.transaction(fn);
  dbEvents.emit(tables);
  return result;
}
