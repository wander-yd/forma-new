// Which days a rule (RRULE, RFC 5545 §3.3.10) names, on the wall, in no zone (docs/design/google-calendar.md, C3).
//
// Counted here and not by ical.js, which reads the rule: it never comes back from "every day that is 30 February", and an
// invitation can come from anyone; it makes 1 May of 31 April, starts some yearly rules in the wrong year, and leaves parts
// of a rule out without a word. Here a rule is one thing: periods (a day, a week, a month, a year; every so many), the days of
// each that pass every part, at the times it says, of which BYSETPOS picks some. The days
// ical.test.ts asks for are what python-dateutil says.
import ICAL from 'ical.js';
import { weekday } from '../core/days';
import { DAY, dayOfWall, startOfDay, wallOf } from './wall';

/** So many times in one day; a rule with more is not read. */
const TIMES = 24;
/** So many days are looked at for one question (a hundred years), and so many times given (more than a year of the most). */
const LOOKS = 36_600, GIVEN = 10_000;

const NAMES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
/** 0 for a Monday, of a day counted from 1970-01-01 (a Thursday). */
const weekdayOf = (day: number): number => (((day + 3) % 7) + 7) % 7;

interface Rule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  /** The first day of a week, 0 for Monday. */
  wkst: number;
  months: number[]; monthDays: number[]; yearDays: number[]; weeks: number[];
  /** [nth]: the nth of the month or year, from its end when below 0; 0: every one. */
  days: { nth: number; day: number }[];
  picks: number[];
  /** Of a day, in milliseconds from midnight, in order. */
  times: number[];
}

/** Reads a rule, with what it leaves to its event written out ("every year": on this day of this month). Throws when it is
 *  none, or one no calendar has: by the hour or shorter. */
function ruleOf(text: string, start: number): Rule {
  const read = ICAL.Recur.fromString(text);
  const numbers = (part: string): number[] => (read.getComponent(part) as unknown[]).map(Number);
  const { freq } = read as unknown as { freq: Rule['freq'] };
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) throw new Error(`no rule for a calendar: ${text}`);
  const days = (read.getComponent('BYDAY') as string[]).map((d) => ({ nth: Number(d.slice(0, -2) || 0), day: NAMES.indexOf(d.slice(-2)) }));
  const second = Math.floor((start - startOfDay(start)) / 1000);
  const or = (list: number[], one: number): number[] => (list.length ? list : [one]);
  const hours = or(numbers('BYHOUR'), Math.floor(second / 3600)), minutes = or(numbers('BYMINUTE'), Math.floor(second / 60) % 60), seconds = or(numbers('BYSECOND'), second % 60);
  if (hours.length * minutes.length * seconds.length > TIMES) throw new Error(`too many a day: ${text}`);
  const rule: Rule = {
    freq, interval: read.interval, wkst: (read.wkst + 5) % 7, // (ical.js: Sunday is 1)
    months: numbers('BYMONTH'), monthDays: numbers('BYMONTHDAY'), yearDays: numbers('BYYEARDAY'), weeks: numbers('BYWEEKNO'), days, picks: numbers('BYSETPOS'),
    times: hours.flatMap((h) => minutes.flatMap((m) => seconds.map((s) => ((h * 60 + m) * 60 + s) * 1000))).sort((a, b) => a - b),
  };
  const [, month, day] = dayOfWall(start).split('-').map(Number), own = { nth: 0, day: weekday(dayOfWall(start)) };
  if (rule.weeks.length && !days.length) rule.days = [own];
  if (!rule.weeks.length && !rule.yearDays.length && !rule.monthDays.length && !days.length) {
    if (freq === 'WEEKLY') rule.days = [own];
    if (freq === 'MONTHLY' || freq === 'YEARLY') rule.monthDays = [day];
    if (freq === 'YEARLY' && !rule.months.length) rule.months = [month];
  }
  return rule;
}

/** A month: its number (1 to 12), its first day and length, and those of its year. Days are counted from 1970-01-01. */
interface Month { month: number; first: number; length: number; yearFirst: number; yearLength: number }
/** The first day of a month, months counted from January of the year 0. */
const firstOf = (months: number): number => wallOf(`${String(Math.floor(months / 12)).padStart(4, '0')}-${String(months % 12 + 1).padStart(2, '0')}-01`) / DAY;
function monthAt(months: number): Month {
  const first = firstOf(months), year = Math.floor(months / 12) * 12, yearFirst = firstOf(year);
  return { month: months % 12 + 1, first, length: firstOf(months + 1) - first, yearFirst, yearLength: firstOf(year + 12) - yearFirst };
}
/** The number of the month [day] is in, counted from January of the year 0. */
function monthsOf(day: number): number { const [y, m] = dayOfWall(day * DAY).split('-').map(Number); return y * 12 + m - 1; }

/** Is [n] in the list, where -1 is the last of [length]? */
const has = (list: number[], n: number, length: number): boolean => list.includes(n) || list.includes(n - length - 1);

/** The number of the week [day] is in and how many weeks that year has. Week 1 is the first with four days in the year. */
function weekOf(day: number, wkst: number, m: Month): [number, number] {
  const weekStart = (d: number): number => d - (weekdayOf(d) - wkst + 7) % 7;
  const one = (first: number): number => weekStart(first + 3); // the week that has 4 January
  const next = m.yearFirst + m.yearLength;
  let from = one(m.yearFirst), to = one(next);
  if (day < from) { to = from; from = one(firstOf(monthsOf(m.yearFirst - 1) - 11)); }
  else if (day >= to) { from = to; to = one(firstOf(monthsOf(next) + 12)); }
  return [Math.floor((day - from) / 7) + 1, (to - from) / 7];
}

function passes(rule: Rule, day: number, m: Month): boolean {
  if (rule.months.length && !rule.months.includes(m.month)) return false;
  if (rule.monthDays.length && !has(rule.monthDays, day - m.first + 1, m.length)) return false;
  if (rule.yearDays.length && !has(rule.yearDays, day - m.yearFirst + 1, m.yearLength)) return false;
  if (rule.weeks.length && !has(rule.weeks, ...weekOf(day, rule.wkst, m))) return false;
  if (!rule.days.length) return true;
  const inYear = rule.freq === 'YEARLY' && !rule.months.length;
  const first = inYear ? m.yearFirst : m.first, length = inYear ? m.yearLength : m.length;
  return rule.days.some((d) => {
    if (d.day !== weekdayOf(day)) return false;
    if (!d.nth || rule.freq === 'DAILY' || rule.freq === 'WEEKLY') return true;
    return d.nth > 0 ? Math.floor((day - first) / 7) + 1 === d.nth : Math.floor((first + length - 1 - day) / 7) + 1 === -d.nth;
  });
}

/** The times after [start] that the rule names, in order, from the period that has [lo] until [hi]. */
function* named(rule: Rule, start: number, lo: number, hi: number): Generator<number> {
  const own = Math.floor(start / DAY), n = rule.interval, byMonth = rule.freq === 'MONTHLY' || rule.freq === 'YEARLY';
  // Where the periods are counted from, and how long one is: in months, or in days.
  const size = rule.freq === 'YEARLY' ? 12 : rule.freq === 'WEEKLY' ? 7 : 1;
  const zero = rule.freq === 'YEARLY' ? Math.floor(monthsOf(own) / 12) * 12 : byMonth ? monthsOf(own) : rule.freq === 'WEEKLY' ? own - (weekdayOf(own) - rule.wkst + 7) % 7 : own;
  const target = Math.floor(Math.max(start, lo) / DAY), last = Math.floor(hi / DAY);
  const skip = Math.floor(((byMonth ? monthsOf(target) : target) - zero) / (size * n));
  let looks = 0, month = monthAt(monthsOf(target));
  for (let period = zero + skip * size * n; looks < LOOKS; period += size * n) {
    if (period > (byMonth ? monthsOf(last) : last)) return;
    const days: number[] = [];
    const look = (day: number): void => { looks++; if (passes(rule, day, month)) days.push(day); };
    for (let i = 0; i < size; i++) {
      if (byMonth) {
        looks++;
        if (rule.months.length && !rule.months.includes((period + i) % 12 + 1)) continue;
        month = monthAt(period + i);
        for (let d = 0; d < month.length; d++) look(month.first + d);
      } else {
        const day = period + i;
        if (day < month.first || day >= month.first + month.length) month = monthAt(monthsOf(day));
        look(day);
      }
    }
    let found = days.flatMap((d) => rule.times.map((t) => d * DAY + t));
    if (rule.picks.length) found = found.filter((_, i) => has(rule.picks, i + 1, found.length));
    for (const at of found) {
      if (at > hi) return;
      if (at > start) yield at;
    }
  }
}

/** The wall times from [lo] to [hi] at which an event of [start] is there by the rule [text] (without COUNT and UNTIL), itself
 *  first: it counts also when the rule does not name its day (RFC 5545 §3.8.5.3). Throws when the rule cannot be read. */
export function repeats(text: string, start: number, lo: number, hi: number): number[] {
  const rule = ruleOf(text, start);
  const out = start >= lo && start <= hi ? [start] : [];
  if (start > hi) return out;
  for (const at of named(rule, start, lo, hi)) {
    if (out.length >= GIVEN) break;
    if (at >= lo) out.push(at);
  }
  return out;
}

/** The last of [count] times, the event itself being the first; null when that is further off than anybody plans. Asked
 *  once, when the calendar is read: from then on the rule has an end, and nobody counts from the beginning again. */
export function lastOf(text: string, start: number, count: number): number | null {
  let nr = 1, last = start;
  if (count <= 1) return start;
  if (count > LOOKS) return null;
  for (const at of named(ruleOf(text, start), start, start, FAR)) { last = at; if (++nr >= count) return last; }
  return null;
}
/** The last year that can be counted to: core/days.ts has no year of five digits. */
const FAR = wallOf('9000-01-01');
