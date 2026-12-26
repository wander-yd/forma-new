// A calendar's iCal text into plain data (docs/design/google-calendar.md, C3): what stands in it, not yet on which days
// (events.ts). Each line that is needed goes to ical.js by itself, so one bad event does not lose the others, and what is
// not needed (who comes, reminders) is never kept. Only calculates.
import { type Moment, duration, moments, ruleLine, words } from './lines';
import { lastOf, repeats } from './repeat';
import { DAY, startOfDay, wallOf } from './wall';
import { isKnownZone, zoneName, Zones } from './zones';

/** An event as the file has it: one, or the first of those that repeat. */
export interface Entry {
  uid: string; title: string; place: string;
  /** As written, and Google writes HTML in it: only ever show it as text. */
  notes: string;
  start: Moment;
  /** How long, in milliseconds; whole days for a whole-day event. */
  length: number;
  /** An RRULE without its COUNT and UNTIL. */
  rule?: string;
  /** The last moment (or day) of the rule. */
  until?: Moment;
  /** Extra ones. */
  also?: Moment[];
  /** Those of the repeats that are taken out, or changed (then the changed one is an entry of its own). */
  not?: Moment[];
  /** The one of the repeats that this takes the place of. */
  of?: Moment;
  /** The zone of its end when nobody can say what that is. */
  lostEnd?: string;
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
/** How many events are read between two pieces: few, because one that somebody made to be slow can take 30 ms. */
const PIECE = 25;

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
        const id = zoneName(zone);
        if (id) zones.set(id, zone.join('\r\n'));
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

/** Longer than this is a mistake, or meant to be one: a hundred years, and a year for what repeats. */
const LONGEST = 36_525 * DAY, LONGEST_REPEATED = 366 * DAY;
/** The years that can be counted with (core/days.ts has four digits). */
const FIRST = wallOf('1000-01-01'), LAST = wallOf('8000-01-01');

/** How long it is, and the zone of its end when nobody knows it. */
function lengthOf(event: Lines, start: Moment, zones: Zones): { length: number; lostEnd?: string } {
  const [end] = moments(event.get('DTEND')?.slice(0, 1)), lasts = duration(event.get('DURATION'));
  if (start.day) return { length: Math.max(DAY, end ? startOfDay(end.at) - start.at : lasts ? lasts.days + startOfDay(lasts.time) : 0) };
  const from = zones.toMoment(start.at, start.zone);
  if (end) {
    const length = Math.max(0, start.zone || end.zone ? zones.toMoment(end.at, end.zone) - from : end.at - start.at);
    return zones.unknown(end.zone) ? { length, lostEnd: end.zone } : { length };
  }
  return { length: lasts ? zones.toMoment(start.at + lasts.days, start.zone) - from + lasts.time : 0 };
}

/** One event. Throws when it cannot be read. */
function entryOf(event: Lines, zones: Zones, nr: number): Entry {
  const [start] = moments(event.get('DTSTART')?.slice(0, 1));
  if (!start) throw new Error('no start');
  const entry: Entry = {
    uid: words(event.get('UID')) || `no uid ${nr}`,
    title: words(event.get('SUMMARY')), place: words(event.get('LOCATION')), notes: words(event.get('DESCRIPTION')),
    start, ...lengthOf(event, start, zones),
  };
  // What says no zone is in that of the event: some programs write the end of a rule so, and what is taken out.
  const here = (m: Moment): Moment => (m.zone || m.day || !start.zone ? m : { ...m, zone: start.zone });
  const [of] = moments(event.get('RECURRENCE-ID')?.slice(0, 1)), line = event.get('RRULE')?.[0];
  if (of) entry.of = here(of);
  else {
    if (line) {
      const { rule, count, until } = ruleLine(line);
      repeats(rule, start.at, start.at, start.at); // (throws when it is no rule)
      entry.rule = rule;
      const last = count ? lastOf(rule, start.at, count) : null;
      if (until) entry.until = here(until);
      if (last !== null) entry.until = { at: last, zone: start.zone, ...(start.day ? { day: true as const } : {}) };
    }
    const also = moments(event.get('RDATE')).map(here), not = moments(event.get('EXDATE')).map(here);
    if (also.length) entry.also = also;
    if (not.length) entry.not = not;
  }
  const longest = Math.max(entry.length, ...(entry.also ?? []).map((m) => m.length ?? 0));
  if (start.at < FIRST || start.at + longest > LAST || longest > (entry.rule || entry.also ? LONGEST_REPEATED : LONGEST)) throw new Error('out of time');
  return entry;
}

/** Reads a calendar and stops after every few events, for a caller that lets the screen have a turn. See [readCalendar]. */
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
      const entry = entryOf(file.events[i], zones, i), cancelled = /^CANCELLED$/i.test(words(file.events[i].get('STATUS')));
      if (entry.of) changed.set(entry.uid, [...(changed.get(entry.uid) ?? []), entry.of]);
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
