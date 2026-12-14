import { create } from 'zustand';

import type { ListQuery, SortKey } from '@/data/inspectionsRepo';
import type { InspectionStatus, Priority, SyncStatus } from '@/domain/inspection';

interface FiltersState {
  /** What the inspection list shows. Each array is replaced only when that group changes. */
  query: ListQuery;
  setSearch(search: string): void;
  toggleStatus(status: InspectionStatus): void;
  togglePriority(priority: Priority): void;
  toggleSyncStatus(status: SyncStatus): void;
  setSort(sort: SortKey): void;
  /** Removes every filter. The search and the sort order stay. */
  clearFilters(): void;
  /** Removes every filter and the search. The sort order stays: it hides nothing. */
  clear(): void;
  /** How many filter values are selected. The search isn't one of them. */
  activeCount(): number;
}

const toggle = <T>(values: T[], value: T): T[] =>
  values.includes(value) ? values.filter((v) => v !== value) : [...values, value];

const NO_FILTERS = { statuses: [], priorities: [], syncStatuses: [] } satisfies Partial<ListQuery>;

export const countFilters = (q: ListQuery): number =>
  q.statuses.length + q.priorities.length + q.syncStatuses.length;

/** True when the query leaves inspections out, by search or by filter. */
export const isNarrowed = (q: ListQuery): boolean => q.search.trim() !== '' || countFilters(q) > 0;

export const useFiltersStore = create<FiltersState>()((set, get) => {
  const update = (change: (q: ListQuery) => Partial<ListQuery>) =>
    set(({ query }) => ({ query: { ...query, ...change(query) } }));

  return {
    query: { search: '', ...NO_FILTERS, sort: 'updated_desc' },
    setSearch: (search) => update(() => ({ search })),
    toggleStatus: (status) => update((q) => ({ statuses: toggle(q.statuses, status) })),
    togglePriority: (priority) => update((q) => ({ priorities: toggle(q.priorities, priority) })),
    toggleSyncStatus: (status) => update((q) => ({ syncStatuses: toggle(q.syncStatuses, status) })),
    setSort: (sort) => update(() => ({ sort })),
    clearFilters: () => update(() => NO_FILTERS),
    clear: () => update(() => ({ search: '', ...NO_FILTERS })),
    activeCount: () => countFilters(get().query),
  };
});
