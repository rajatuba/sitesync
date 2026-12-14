/**
 * Scheduled dates are calendar days stored as 'YYYY-MM-DD'. Date pickers work with a moment, so
 * noon in the device's time zone stands for the day: it exists on every day, also when clocks change.
 */
export function fromIsoDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

/** The calendar day of a moment in the device's time zone. */
export function toIsoDate(date: Date): string {
  const pad = (n: number, length: number) => String(n).padStart(length, '0');
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}
