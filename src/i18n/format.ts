import type { TranslationKey, t } from './index';

type Translate = typeof t;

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

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * '2 min ago', rounded down. A time in the future, which happens when the device's clock is set
 * back, counts as just now.
 */
export function formatRelative(thenMs: number, nowMs: number, t: Translate): string {
  const elapsed = nowMs - thenMs;
  if (elapsed < MINUTE_MS) return t('time.justNow');
  if (elapsed < HOUR_MS) return t('time.minutesAgo', { count: Math.floor(elapsed / MINUTE_MS) });
  if (elapsed < DAY_MS) return t('time.hoursAgo', { count: Math.floor(elapsed / HOUR_MS) });
  return t('time.daysAgo', { count: Math.floor(elapsed / DAY_MS) });
}

/**
 * A stored sync error in the user's words. It is either a string key, from the shared validation
 * rules, or an English message.
 */
export function formatSyncError(error: string, t: Translate): string {
  if (error.startsWith('Network error')) return t('errors.network');
  const text = t(error as TranslationKey);
  // A key without a string comes back as it is, and would mean nothing to the user.
  return /^\w+(\.\w+)+$/.test(text) ? t('errors.rejected') : text;
}
