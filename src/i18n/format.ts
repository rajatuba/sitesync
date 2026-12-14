const DATE: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };

// Building a formatter is slow, so each is built once.
const localDate = new Intl.DateTimeFormat('en-US', DATE);
const utcDate = new Intl.DateTimeFormat('en-US', { ...DATE, timeZone: 'UTC' });

/**
 * 'Dec 14, 2026'. A date-only value ('2026-12-14') is a calendar day, not a moment, so it is the
 * same day in every time zone. A full timestamp is shown as the day it was in the device's zone.
 */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  // JavaScript reads a date-only value as midnight UTC, so it has to be written out in UTC too.
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  return (isDateOnly ? utcDate : localDate).format(date);
}
