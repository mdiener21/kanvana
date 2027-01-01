// Numbers and dates in the browser's locale. An unknown value never reads as zero.
import { addDays } from '../queries.ts';

export const UNKNOWN = 'Unknown';
export const NONE = '–';

const numberFormat = new Intl.NumberFormat();
const wholeEuros = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const exactEuros = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' });
const percentFormat = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
// Stored days have no time zone, so they are formatted in the one they are parsed in.
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export const formatNumber = (value: number | null): string => (value === null ? UNKNOWN : numberFormat.format(value));
export const formatPercent = (share: number): string => percentFormat.format(share);

export function formatMoney(value: number | null): string {
  if (value === null) return UNKNOWN;
  return (Number.isInteger(value) ? wholeEuros : exactEuros).format(value);
}

export function formatDay(day: string | null): string {
  return day ? dayFormat.format(Date.parse(`${day}T00:00:00Z`)) : NONE;
}

// Adds up what is known and says how many values are missing.
export function formatSum(values: readonly (number | null)[]): string {
  if (values.length === 0) return NONE;
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? UNKNOWN : formatMoney(Math.round(known.reduce((sum, value) => sum + value, 0)));
}

export function missingNote(values: readonly (number | null)[]): string | null {
  const missing = values.filter((value) => value === null).length;
  return missing === 0 || missing === values.length ? null : `${missing} without a value`;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export function formatDue(due: string | null, today: string): string {
  if (!due) return 'No date';
  if (due === today) return 'Due today';
  if (due === addDays(today, 1)) return 'Due tomorrow';
  const days = daysBetween(today, due);
  if (days < 0) return `${formatDay(due)}, ${-days} ${days === -1 ? 'day' : 'days'} overdue`;
  return days <= 7 ? `${formatDay(due)}, in ${days} days` : formatDay(due);
}

export const countOf = (count: number, one: string, many = `${one}s`): string => `${formatNumber(count)} ${count === 1 ? one : many}`;
