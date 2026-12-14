/**
 * Every string the user sees or hears, grouped by area (TRD §10.1).
 *
 * {{name}} is replaced by the parameter of that name. A string that depends on a number has two
 * entries, `key_one` and `key_other`; callers use `key` and pass `count`.
 */
export const en = {
  common: {
    appName: 'SiteSync',
    retry: 'Retry',
    delete: 'Delete',
    undo: 'Undo',
    startFailed: 'SiteSync could not start.',
    comingSoon: 'This screen is not available yet.',
  },
  list: {
    searchPlaceholder: 'Search inspections',
    searchLabel: 'Search by title, site, address or inspector',
    clearSearch: 'Clear search',
    add: 'New inspection',
    rowLabel:
      '{{title}}, {{site}}. Status: {{status}}. Priority: {{priority}}. Scheduled for {{date}}. Sync: {{sync}}.',
    noMatchesTitle: 'No inspections match',
    noMatchesHint: 'Try another search, or clear the search and filters to see every inspection.',
    clearFilters: 'Clear filters',
    emptyTitle: 'No inspections yet',
    emptyHint: 'Tap + to add the first one.',
    deleted: 'Inspection deleted',
    deleteFailed: 'The inspection could not be deleted. Try again.',
    undoFailed: 'The inspection could not be restored.',
    undoTooLate: 'Too late to undo. The inspection is deleted.',
  },
  filters: {
    title: 'Filters',
    open: 'Filters',
    openWithCount_one: 'Filters, {{count}} active',
    openWithCount_other: 'Filters, {{count}} active',
    clearAll: 'Clear all',
    status: 'Inspection status',
    priority: 'Priority',
    syncState: 'Sync state',
    sortBy: 'Sort by',
    sort: {
      updated_desc: 'Last updated',
      scheduled_asc: 'Scheduled date',
      priority_desc: 'Priority',
    },
    /** A choice as screen readers say it, e.g. "Sync state: Failed". */
    choiceLabel: '{{group}}: {{choice}}',
    show: 'Show inspections',
    showCount_one: 'Show {{count}} inspection',
    showCount_other: 'Show {{count}} inspections',
    showNone: 'No inspections match',
  },
  form: {
    newTitle: 'New inspection',
  },
  detail: {
    title: 'Inspection',
  },
  sync: {
    title: 'Sync Center',
    status: {
      synced: 'Synced',
      pending: 'Waiting to sync',
      syncing: 'Syncing',
      failed: 'Failed',
      conflict: 'Needs review',
      retrying: 'Waiting to sync · retrying',
    },
    waiting_one: '{{count}} inspection waiting to sync',
    waiting_other: '{{count}} inspections waiting to sync',
    failed_one: '{{count}} inspection failed to sync',
    failed_other: '{{count}} inspections failed to sync',
    needReview_one: '{{count}} inspection needs review',
    needReview_other: '{{count}} inspections need review',
  },
  network: {
    title: 'Network',
    mode: {
      online: 'Online',
      offline: 'Offline',
      flaky: 'Flaky',
    },
    pill: '{{mode}} · {{count}}',
    pillLabel: 'Network: {{mode}}',
    pillHint: 'Opens the network settings',
    offlineBanner: 'Offline — changes are saved on this device',
  },
  enums: {
    category: {
      electrical: 'Electrical',
      fire_safety: 'Fire Safety',
      structural: 'Structural',
      plumbing: 'Plumbing',
      hvac: 'HVAC',
    },
    status: {
      scheduled: 'Scheduled',
      in_progress: 'In progress',
      passed: 'Passed',
      failed: 'Failed',
    },
    priority: {
      low: 'Low',
      medium: 'Medium',
      high: 'High',
    },
  },
} as const;
