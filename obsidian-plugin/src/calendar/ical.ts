// A calendar's iCal text into plain data (docs/design/google-calendar.md, C3): what stands in it, not yet on which days
// (events.ts). Each line that is needed goes to ical.js by itself, so one bad event does not lose the others, and what is
// not needed (who comes, reminders) is never kept. Only calculates.
import ICAL from 'ical.js';
import { ruleWorks } from './repeat';
import { DAY, isKnownZone, startOfDay, wallFrom, Zones } from './zones';

/** A time as the file says it: what the wall shows (zones.ts) and in which zone; '' is no zone, the time wherever you are. */
export interface Moment { at: number; zone: string; /** a whole day */ day?: true }

/** An event as the file has it: one, or the first of those that repeat. */
export interface Entry {
  uid: string; title: string; place: string;
  /** As written, and Google writes HTML in it: only ever show it as text. */
  notes: string;
  start: Moment;
  /** How long, in milliseconds; whole days for a whole-day event. */
  length: number;
  /** An RRULE without its UNTIL. */
  rule?: string;
  /** The last moment (or day) of the rule. */
  until?: Moment;
  /** Extra ones. */
  also?: Moment[];
  /** Those of the repeats that are taken out, or changed (then the changed one is an entry of its own). */
  not?: Moment[];
}

export interface CalendarData {
  name: string;
  entries: Entry[];
  /** The rules of the zones the device does not know, as the file has them. */
  zones: Record<string, string>;
  /** How many events could not be read. */
  unread: number;
}

const WANTED = /^(?:UID|SUMMARY|LOCATION|DESCRIPTION|DTSTART|DTEND|DURATION|RRULE|RDATE|EXDATE|RECURRENCE-ID|STATUS)(?=[;:])/i;
/** How many events are read between two pieces. */
const PIECE = 100;

type Lines = Map<string, string[]>;

/** The events of the file, line by line without what is inside them, and its zones; null when it is no whole calendar. */
function split(text: string): { name: string; events: Lines[]; zones: Map<string, string> } | null {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').trim().split(/\r?\n/);
  if (!/^BEGIN:VCALENDAR\s*$/i.test(lines[0]) || !/^END:VCALENDAR\s*$/i.test(lines[lines.length - 1])) return null;
  const events: Lines[] = [], zones = new Map<string, string>(), inside: string[] = [];
  let name = '', event: Lines = new Map(), zone: string[] = [];
  for (const line of lines) {
    const mark = /^(BEGIN|END):([\w-]+)\s*$/i.exec(line);
    if (mark) {
      const what = mark[2].toUpperCase();
      if (mark[1].toUpperCase() === 'BEGIN') {
        inside.push(what);
        if (what === 'VEVENT') event = new Map();
        if (what === 'VTIMEZONE') zone = [];
        if (inside[1] === 'VTIMEZONE') zone.push(line);
        continue;
      }
      if (inside[1] === 'VTIMEZONE') zone.push(line);
      inside.pop();
      if (what === 'VEVENT') events.push(event);
      if (what === 'VTIMEZONE') {
        const id = zone.find((l) => /^TZID[;:]/i.test(l));
        if (id) zones.set(id.slice(id.indexOf(':') + 1).trim(), zone.join('\r\n'));
      }
    } else if (inside[1] === 'VTIMEZONE') zone.push(line);
    else if (inside.length === 2 && inside[1] === 'VEVENT') {
      const key = WANTED.exec(line)?.[0].toUpperCase();
      if (key) event.set(key, [...(event.get(key) ?? []), line]);
    } else if (inside.length === 1 && /^X-WR-CALNAME[;:]/i.test(line)) {
      try { name = words([line]); } catch { /* then it has none */ }
    }
  }
  return { name, events, zones };
}

/** The times on a line (EXDATE can have several). Throws when one is none. */
function moments(line: string): Moment[] {
  const property = ICAL.Property.fromString(line);
  const zone = property.getFirstParameter('tzid') ?? '';
  return (property.getValues() as unknown[]).map((value) => {
    const t = value instanceof ICAL.Period ? value.start : value;
    if (!(t instanceof ICAL.Time)) throw new Error(`no time: ${line}`);
    const at = wallFrom(t);
    // (ical.js makes 2 March of 30 February; the text says what was meant.)
    if (!Number.isFinite(at) || !line.includes(t.toString().slice(0, 10).replace(/-/g, ''))) throw new Error(`no day: ${line}`);
    if (t.isDate) return { at, zone: '', day: true };
    return { at, zone: t.zone === ICAL.Timezone.utcTimezone ? 'UTC' : zone };
  });
}
const allMoments = (lines: string[] | undefined): Moment[] => (lines ?? []).flatMap(moments);
const words = (lines: string[] | undefined): string => (lines ? String(ICAL.Property.fromString(lines[0]).getFirstValue() ?? '').trim() : '');

function lengthOf(event: Lines, start: Moment, zones: Zones): number {
  const [end] = allMoments(event.get('DTEND')?.slice(0, 1));
  const duration = event.get('DURATION') ? ICAL.Property.fromString(event.get('DURATION')![0]).getFirstValue() as unknown : null;
  if (start.day) {
    const days = end ? startOfDay(end.at) - start.at : duration instanceof ICAL.Duration ? startOfDay(duration.toSeconds() * 1000) : 0;
    return Math.max(days, DAY);
  }
  if (end) return Math.max(0, start.zone || end.zone ? zones.toMoment(end.at, end.zone) - zones.toMoment(start.at, start.zone) : end.at - start.at);
  return duration instanceof ICAL.Duration ? Math.max(0, duration.toSeconds() * 1000) : 0;
}

/** One event; [of]: the one of the repeats of its uid that it takes the place of. Throws when it cannot be read. */
function entryOf(event: Lines, zones: Zones, nr: number): { entry: Entry; of?: Moment; cancelled: boolean } {
  const [start] = allMoments(event.get('DTSTART')?.slice(0, 1));
  if (!start) throw new Error('no start');
  const entry: Entry = {
    uid: words(event.get('UID')) || `no uid ${nr}`,
    title: words(event.get('SUMMARY')), place: words(event.get('LOCATION')), notes: words(event.get('DESCRIPTION')),
    start, length: lengthOf(event, start, zones),
  };
  const cancelled = /^CANCELLED$/i.test(words(event.get('STATUS')));
  const [of] = allMoments(event.get('RECURRENCE-ID')?.slice(0, 1));
  if (of) return { entry, of, cancelled };
  const line = event.get('RRULE')?.[0];
  if (line) {
    // UNTIL is a moment, and the rule is counted on the wall: it is taken out and looked at by itself (events.ts).
    const until = /[:;]UNTIL=([\dTZ]+)/i.exec(line)?.[1];
    entry.rule = line.slice(line.indexOf(':') + 1).split(';').filter((p) => p.trim() && !/^UNTIL=/i.test(p)).join(';').trim();
    if (until) [entry.until] = moments(`DTSTART${until.length > 8 ? '' : ';VALUE=DATE'}:${until}`);
    if (!ruleWorks(entry.rule, start.at)) throw new Error('bad rule');
  }
  const also = allMoments(event.get('RDATE')), not = allMoments(event.get('EXDATE'));
  if (also.length) entry.also = also;
  if (not.length) entry.not = not;
  return { entry, cancelled };
}

/** Reads a calendar and stops after every hundred events, for a caller that lets the screen have a turn. See [readCalendar]. */
export function* readInPieces(text: string): Generator<undefined, CalendarData | null, undefined> {
  const file = split(text);
  if (!file) return null;
  const data: CalendarData = { name: file.name, entries: [], zones: {}, unread: 0 };
  for (const [name, rules] of file.zones) if (!isKnownZone(name)) data.zones[name] = rules;
  const zones = new Zones(data.zones);
  const changed = new Map<string, Moment[]>(), whole: Entry[] = [];
  for (let i = 0; i < file.events.length; i++) {
    if (i % PIECE === 0) yield undefined;
    try {
      const { entry, of, cancelled } = entryOf(file.events[i], zones, i);
      if (of) changed.set(entry.uid, [...(changed.get(entry.uid) ?? []), of]);
      else if (!cancelled) whole.push(entry);
      if (!cancelled) data.entries.push(entry);
    } catch { data.unread++; }
  }
  for (const entry of whole) {
    const not = changed.get(entry.uid);
    if (not) entry.not = [...(entry.not ?? []), ...not];
  }
  return data;
}

/** What stands in a calendar's iCal text; null when it is not one, or not all of one (a sign-in page, half a download). */
export function readCalendar(text: string): CalendarData | null {
  const steps = readInPieces(text);
  for (;;) { const step = steps.next(); if (step.done) return step.value; }
}
