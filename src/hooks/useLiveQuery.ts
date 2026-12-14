import { useEffect, useEffectEvent, useState } from 'react';

import { dbEvents, type Table } from '@/db/events';
import type { Db } from '@/db/types';
import { getServices } from '@/services';

const sameDeps = (a: unknown[], b: unknown[]) =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

/**
 * Runs fn and runs it again whenever one of its tables changes, everything may have changed
 * ('*'), or deps change. List in deps every value fn uses that can change.
 *
 * - data is undefined until the first result. After that it always holds the last good result,
 *   also while a new query runs and after one fails (the error is logged).
 * - loading is true until the first result and again after deps change. Until it is false, data
 *   still belongs to the previous deps. Re-runs caused by table changes don't set it.
 */
export function useLiveQuery<T>(
  fn: (db: Db) => Promise<T>,
  deps: unknown[],
  tables: Table[],
): { data: T | undefined; loading: boolean } {
  const [result, setResult] = useState<{ data: T | undefined; loading: boolean }>({
    data: undefined,
    loading: true,
  });

  // Keeps one array until a value in it changes, so the effect restarts only then.
  const [currentDeps, setCurrentDeps] = useState(deps);
  if (!sameDeps(currentDeps, deps)) {
    setCurrentDeps(deps);
    setResult((r) => ({ ...r, loading: true }));
  }

  const query = useEffectEvent(() => fn(getServices().db));
  const isAffected = useEffectEvent((changed: Set<Table> | '*') =>
    changed === '*' || tables.some((t) => changed.has(t)),
  );

  useEffect(() => {
    // False after unmount or a deps change, so a late result can't replace a newer one.
    let active = true;
    let running = false;
    let runAgain = false;

    async function run(): Promise<void> {
      // A sync emits many events; however many arrive during a run, one more run covers them.
      if (running) {
        runAgain = true;
        return;
      }
      running = true;
      do {
        runAgain = false;
        try {
          const data = await query();
          if (active) setResult({ data, loading: false });
        } catch (e) {
          console.error('Live query failed', e);
          if (active) setResult((r) => ({ ...r, loading: false }));
        }
      } while (active && runAgain);
      running = false;
    }

    const unsubscribe = dbEvents.subscribe((changed) => {
      if (isAffected(changed)) void run();
    });
    void run();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [currentDeps]);

  return result;
}
