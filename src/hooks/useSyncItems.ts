import { useEffect, useState } from 'react';

import { listSyncItems, type SyncItem } from '@/ui/syncItems';

import { useLiveQuery } from './useLiveQuery';

/**
 * Between two ops the engine is briefly sending nothing. Waiting this long after a change skips
 * that moment, so the Syncing group doesn't blink. Shorter than any simulated request (80 ms).
 */
const SETTLE_MS = 50;

/** Every waiting, running, failed and conflicted op, kept up to date. Undefined until first read. */
export function useSyncItems(): SyncItem[] | undefined {
  const { data } = useLiveQuery(listSyncItems, [], ['outbox', 'inspections', 'photos', 'conflicts']);
  const [settled, setSettled] = useState<SyncItem[]>();

  useEffect(() => {
    const timer = setTimeout(() => setSettled(data), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [data]);

  return settled ?? data;
}
