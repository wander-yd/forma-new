// Calendar days as text, YYYY-MM-DD: the one place that counts them (Sprint dates, the Daywheel's day files, the day a
// task was done, a Node's time in src/when.ts). A day is a day on the wall, not a moment: except for [dayOf], which reads
// the clock, nothing here knows a time zone, so midnight and summer time cannot move a day.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const LENGTH = 86_400_000;
/** The first and last day that can be counted: [addDays] stops there, so a hand-edited year 9999 breaks nothing. */
const FIRST = '0100-01-01', LAST = '9999-12-31';

export const MONTHS: readonly string[] = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "Aug": a month (1 to 12) in three letters. */
export const monthShort = (m: number): string => MONTHS[m - 1].slice(0, 3);
/** By [weekday]: Monday first. */
export const WEEKDAYS: readonly string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The day of [d] in local time (a person's day, not UTC's): today when left out. */
export function dayOf(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Midnight UTC of day [s] as a number, only to count with; NaN when it is not a real day (30 February, a word, nothing). */
function count(s: unknown): number {
  const m = typeof s === 'string' ? DAY.exec(s) : null;
  if (!m) return NaN;
  const n = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return text(n) === s ? n : NaN;
}
const text = (n: number): string => new Date(n).toISOString().slice(0, 10);

/** Is [s] a real day written as YYYY-MM-DD? */
export const isDay = (s: unknown): s is string => !Number.isNaN(count(s));

/** The day [n] days after [day] (before it when negative). */
export function addDays(day: string, n: number): string {
  const from = count(day);
  if (Number.isNaN(from)) throw new RangeError(`bad date ${day}`);
  return text(Math.min(Math.max(from + n * LENGTH, count(FIRST)), count(LAST)));
}

/** How many days [to] is after [from]: 0 for the same day. */
export const daysBetween = (from: string, to: string): number => (count(to) - count(from)) / LENGTH;

/** 0 for a Monday to 6 for a Sunday; NaN for what is no day. */
export const weekday = (day: string): number => (new Date(count(day)).getUTCDay() + 6) % 7;

/** The Monday of the week [day] is in. */
export const mondayOf = (day: string): string => addDays(day, -weekday(day));
