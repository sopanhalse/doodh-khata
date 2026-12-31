import type { DateKey, MonthKey } from './types';

const DAY_MS = 86_400_000;
const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Local calendar date. toISOString would give the UTC date, which is yesterday in India before 05:30. */
export function toKey(d: Date): DateKey {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Keys are calendar dates without a zone. UTC is used only for arithmetic, so clock changes cannot matter.
function utcMs(k: DateKey): number {
  return Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
}

export function addDays(k: DateKey, n: number): DateKey {
  const d = new Date(utcMs(k) + n * DAY_MS);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Number of days from a to b, counting both. 0 or less when b is before a. */
export function daysInclusive(a: DateKey, b: DateKey): number {
  return Math.round((utcMs(b) - utcMs(a)) / DAY_MS) + 1;
}

export function monthOf(k: DateKey): MonthKey {
  return k.slice(0, 7);
}

export function addMonths(m: MonthKey, n: number): MonthKey {
  const index = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  const year = Math.floor(index / 12);
  return `${pad(year, 4)}-${pad(index - year * 12 + 1)}`;
}

export function firstDay(m: MonthKey): DateKey {
  return `${m}-01`;
}

export function daysInMonth(m: MonthKey): number {
  return new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
}

export function lastDay(m: MonthKey): DateKey {
  return `${m}-${pad(daysInMonth(m))}`;
}

/** 0 = Sunday. */
export function weekday(k: DateKey): number {
  return new Date(utcMs(k)).getUTCDay();
}
