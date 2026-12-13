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
    for (const listener of [...listeners]) {
      // Isolate listeners: one failure must not starve the others or fail a committed write.
      try {
        listener(payload);
      } catch (e) {
        console.error('dbEvents listener threw', e);
      }
    }
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/**
 * Runs fn in a transaction, then emits `tables` once it has committed. Emits nothing on failure.
 * Call it with the root db, never a transaction handle: on a tx, db.transaction runs fn inline,
 * so the emit would fire before the outer transaction commits.
 */
export async function withWrite<T>(db: Db, tables: Table[], fn: (tx: Db) => Promise<T>): Promise<T> {
  const result = await db.transaction(fn);
  dbEvents.emit(tables);
  return result;
}
