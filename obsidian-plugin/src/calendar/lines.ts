// One line of an iCal file into what it says, by ical.js (docs/design/google-calendar.md, C3). It is asked for nothing else:
// how it counts repeats and time zones is wrong here and there, and can go on for ever (repeat.ts, zones.ts).
import ICAL from 'ical.js';
import { DAY, wallOf } from './wall';

/** A time as the file says it: what the wall shows (wall.ts) and in which zone; '' is no zone, the time wherever you are. */
export interface Moment {
  at: number; zone: string;
  /** a whole day */
  day?: true;
  /** An extra date can say itself how long it is (in milliseconds) or when it ends (on the wall, in its zone). */
  length?: number; end?: number;
}

/** The text of the first of [lines], as it is meant (without the marks before a comma). */
export const words = (lines: string[] | undefined): string => (lines ? String(ICAL.Property.fromString(lines[0]).getFirstValue() ?? '').trim() : '');

/** The times on [lines] (EXDATE can have several). Throws when one is none. */
export function moments(lines: string[] | undefined): Moment[] {
  return (lines ?? []).flatMap((written) => {
    // A day without VALUE=DATE is not right, and is written.
    const line = written.replace(/^([\w-]+)((?:;(?!VALUE=)[^:;]*)*:)(?=\d{8}(?:,\d{8})*\s*$)/i, '$1;VALUE=DATE$2');
    const property = ICAL.Property.fromString(line);
    const zone = property.getFirstParameter('tzid') ?? '';
    const moment = (t: unknown): Moment => {
      if (!(t instanceof ICAL.Time)) throw new Error(`no time: ${line}`);
      const day = t.toString().slice(0, 10), at = wallOf(day);
      // (ical.js makes 2 March of 30 February; the text says what was meant.)
      if (!Number.isFinite(at) || !line.includes(day.replace(/-/g, ''))) throw new Error(`no day: ${line}`);
      if (t.isDate) return { at, zone: '', day: true };
      return { at: at + ((t.hour * 60 + t.minute) * 60 + t.second) * 1000, zone: t.zone === ICAL.Timezone.utcTimezone ? 'UTC' : zone };
    };
    return (property.getValues() as unknown[]).map((value) => {
      if (!(value instanceof ICAL.Period)) return moment(value);
      const start = moment(value.start), end = value.end as ICAL.Time | null, duration = value.duration as ICAL.Duration | null;
      return end ? { ...start, end: moment(end).at } : { ...start, length: Math.max(0, (duration?.toSeconds() ?? 0) * 1000) };
    });
  });
}

/** A DURATION: its weeks and days are days on the wall, the rest is time that goes by (RFC 5545 §3.3.6). */
export function duration(lines: string[] | undefined): { days: number; time: number } | null {
  const d = lines && (ICAL.Property.fromString(lines[0]).getFirstValue() as unknown);
  if (!(d instanceof ICAL.Duration) || d.isNegative) return null;
  const all = d.toSeconds() * 1000, days = (d.weeks * 7 + d.days) * DAY;
  return { days, time: all - days };
}

/** An RRULE line: the rule without its end, and its end. */
export function ruleLine(line: string): { rule: string; count?: number; until?: Moment } {
  const parts = line.slice(line.indexOf(':') + 1).split(';').map((p) => p.trim()).filter(Boolean);
  const value = (name: RegExp): string | undefined => parts.find((p) => name.test(p))?.split('=')[1];
  const until = value(/^UNTIL=/i), count = value(/^COUNT=/i);
  const out: { rule: string; count?: number; until?: Moment } = { rule: parts.filter((p) => !/^(?:UNTIL|COUNT)=/i.test(p)).join(';') };
  if (count !== undefined) {
    out.count = Number(count);
    if (!Number.isInteger(out.count) || out.count < 1) throw new Error(`bad COUNT: ${line}`);
  }
  if (until) [out.until] = moments([`DTSTART:${until}`]);
  return out;
}
