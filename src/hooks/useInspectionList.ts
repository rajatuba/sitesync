import { useEffect, useMemo, useState } from 'react';

import { listInspections, type InspectionListItem, type ListQuery } from '@/data/inspectionsRepo';
import { useFiltersStore } from '@/ui/filtersStore';

import { useLiveQuery } from './useLiveQuery';

const SEARCH_DEBOUNCE_MS = 150;

export interface InspectionList {
  items: InspectionListItem[];
  /** The query these items are the answer to. The same object until the query changes. */
  query: ListQuery;
}

/**
 * The inspections matching the current search, filters and sort, kept up to date. Undefined until
 * the first result; after that the previous result stays until the next one is ready, so compare
 * against `query`, not the filters store, to know what the items are.
 */
export function useInspectionList(): InspectionList | undefined {
  const { search: typed, statuses, priorities, syncStatuses, sort } = useFiltersStore((s) => s.query);
  const search = useDebouncedSearch(typed);
  const query = useMemo(
    () => ({ search, statuses, priorities, syncStatuses, sort }),
    [search, statuses, priorities, syncStatuses, sort],
  );
  const { data } = useLiveQuery(
    async (db) => ({ query, items: await listInspections(db, query) }),
    [query],
    ['inspections', 'photos'],
  );
  return data;
}

/** Follows the typed text once the user pauses. Clearing takes effect at once. */
function useDebouncedSearch(typed: string): string {
  const [search, setSearch] = useState(typed);
  if (typed === '' && search !== '') setSearch('');

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  return search;
}
