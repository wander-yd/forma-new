// Which days a rule (RRULE) names, on the wall, in no zone (docs/design/google-calendar.md, C3). ical.js counts them, but not
// from the event itself: it does not check the first one it gives (a Monday of a rule "in December" is given in August), it
// starts a yearly rule in the wrong year when its month is already past, and it makes 1 May of 31 April. So it starts at the
// beginning of a day, week, month or year some steps before, with what the rule leaves to the event written out, and what it
// gives is looked at. That also spares counting the years in between.
//
// Always between two wall times: an invitation can come from anyone, and there are rules that ical.js alone would count for
// ever ("every day that is 30 February").
import ICAL from 'ical.js';
import { weekday } from '../core/days';
import { DAY, dayOfWall, startOfDay, wallFrom, wallOf, wallTime } from './zones';

/** At most so many looks for one rule (every day for 27 years), and so many given: more than any calendar a person has. */
const LOOKS = 10_000, GIVEN = 2_000;

/** ical.js looks for the next one with no end; this one stops at the rule's UNTIL, which is always set here, and after
 *  [LOOKS]. (increment_month is also called while the base class is being made, when nothing of this one is there yet.
 *  ical.js is pinned to one version, because these are its own parts.) */
class BoundIterator extends ICAL.RecurIterator {
  private looks = 0;
  private past(): boolean { return !!this.rule.until && this.last.compare(this.rule.until) > 0; }
  override check_contracting_rules(): boolean {
    if (++this.looks > LOOKS) throw new Error('too many');
    return this.past() || super.check_contracting_rules();
  }
  override increment_month(): void {
    super.increment_month();
    if (this.past()) throw new Error('past the end');
  }
}

/** Year, month (1 to 12) and day of the month of a wall time. */
const dateOf = (wall: number): number[] => dayOfWall(wall).split('-').map(Number);
/** The first of a month, counted in months since the year 0. */
const firstOf = (months: number): number => wallOf(`${String(Math.floor(months / 12)).padStart(4, '0')}-${String(months % 12 + 1).padStart(2, '0')}-01`);

/** Writes out what a rule leaves to its event ("every year": on this day of this month), and takes out what ical.js cannot
 *  do. Gives back the check that a day is one the rule names (ical.js also runs over the end of a month). */
function writeOut(rule: ICAL.Recur, start: number): (wall: number) => boolean {
  const numbers = (part: string): number[] => rule.getComponent(part) as number[];
  const has = (...parts: string[]): boolean => parts.some((p) => numbers(p).length > 0);
  const [year, month, day] = dateOf(start), name = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'][weekday(dayOfWall(start))];
  const weeks = numbers('BYWEEKNO');
  let years = 1;
  if (weeks.length) delete (rule.parts as Record<string, unknown>).BYWEEKNO;
  if (!has('BYDAY') && (rule.freq === 'WEEKLY' || weeks.length)) rule.setComponent('BYDAY', [name]);
  if (rule.freq === 'MONTHLY' && !has('BYDAY', 'BYMONTHDAY')) rule.setComponent('BYMONTHDAY', [day]);
  if (rule.freq === 'YEARLY' && !has('BYYEARDAY', 'BYDAY')) {
    if (has('BYMONTHDAY') && !has('BYMONTH')) { // that day of every month: said by the month
      years = rule.interval;
      rule.freq = 'MONTHLY';
      rule.interval = 1;
    } else {
      if (!has('BYMONTH')) rule.setComponent('BYMONTH', [month]);
      if (!has('BYMONTHDAY')) rule.setComponent('BYMONTHDAY', [day]);
    }
  }
  const inMonths = numbers('BYMONTH'), onDays = numbers('BYMONTHDAY');
  return (wall) => {
    const [y, m, d] = dateOf(wall);
    return (!inMonths.length || inMonths.includes(m)) && (!onDays.length || onDays.includes(d) || onDays.includes(d - ICAL.Time.daysInMonth(m, y) - 1))
      && (y - year) % years === 0 && (!weeks.length || weeks.includes(wallTime(wall).weekNumber(rule.wkst)));
  };
}

/** Where ical.js starts: a step of the rule before [lo] or the event, whichever is later, at the start of a week, month or
 *  year. What it gives there without checking is then too early to be taken. */
function before(rule: ICAL.Recur, start: number, lo: number): number {
  const clock = start - startOfDay(start), n = rule.interval;
  // A rule with COUNT is counted from its first one.
  const until = rule.count ? start : Math.max(start, lo);
  if (rule.freq === 'MONTHLY' || rule.freq === 'YEARLY') {
    const step = rule.freq === 'YEARLY' ? 12 * n : n;
    const months = (wall: number): number => { const [y, m] = dateOf(wall); return rule.freq === 'YEARLY' ? y * 12 : y * 12 + m - 1; };
    const first = months(start);
    return firstOf(Math.max(0, first + (Math.floor((months(until) - first) / step) - 1) * step)) + clock;
  }
  // (by the hour or shorter: n whole days are also a whole number of steps)
  const step = (rule.freq === 'WEEKLY' ? 7 * n : n) * DAY;
  // (ical.js: Sunday is 1; core/days.ts: Monday is 0)
  const first = rule.freq === 'WEEKLY' ? start - (weekday(dayOfWall(start)) - (rule.wkst + 5) % 7 + 7) % 7 * DAY : start;
  return first + (Math.floor((until - first) / step) - 1) * step;
}

/** The wall times from [lo] to [hi] at which an event of [start] is there by the rule [text] (which has no UNTIL), itself
 *  first: it counts also when the rule does not name its day (RFC 5545 §3.8.5.3). Throws when the rule is no rule. */
export function repeats(text: string, start: number, lo: number, hi: number): number[] {
  const rule = ICAL.Recur.fromString(text);
  if (!rule.freq) throw new Error('no FREQ');
  const out = start >= lo && start <= hi ? [start] : [];
  if (start > hi) return out;
  const named = writeOut(rule, start);
  const from = before(rule, start, lo), count = rule.count ?? Infinity;
  rule.count = null as unknown as number;
  rule.until = wallTime(hi);
  try {
    const it = new BoundIterator({ rule, dtstart: wallTime(from) });
    for (let nr = 1; out.length < GIVEN && nr < count;) {
      const next = it.next();
      if (!next) break;
      const at = wallFrom(next);
      if (at > hi) break;
      if (at <= start || !named(at)) continue;
      nr++;
      if (at >= lo) out.push(at);
    }
  } catch { /* no more of them before [hi], none ever, or too many: what was found stands */ }
  return out;
}

/** Can the rule be read at all? */
export function ruleWorks(text: string, start: number): boolean {
  try { repeats(text, start, start, start); return true; } catch { return false; }
}
