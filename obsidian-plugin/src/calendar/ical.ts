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
  /** So many days on the wall before [length] begins, in milliseconds (DURATION:P1D: until the same time tomorrow). */
  days?: number;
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

const WANTED = /^(?:UID|SUMMARY|LOCATION|DESCRIPTION|DTSTART|DTEND|DURATION|RRULE|EXRULE|RDATE|EXDATE|RECURRENCE-ID|STATUS|SEQUENCE)(?=[;:])/i;
/** How many events are read between two pieces at most, and for how long (in milliseconds). */
const PIECE = 25, TURN = 10;

type Lines = Map<string, string[]>;
function add<T>(to: Map<string, T[]>, key: string, one: T): void {
  const list = to.get(key);
  if (list) list.push(one); else to.set(key, [one]);
}

/** The events of the file, line by line without what is inside them, and its zones; null when it is no whole calendar. */
function split(text: string): { name: string; events: Lines[]; zones: Map<string, string>; broken: number } | null {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').trim().split(/\r?\n/);
  if (!/^BEGIN:VCALENDAR\s*$/i.test(lines[0]) || !/^END:VCALENDAR\s*$/i.test(lines[lines.length - 1])) return null;
  const events: Lines[] = [], zones = new Map<string, string>(), inside: string[] = [];
  let broken = 0, name = '', event: Lines = new Map(), zone: string[] = [];
  for (const line of lines) {
    const mark = /^(BEGIN|END):([\w-]+)\s*$/i.exec(line);
    if (mark) {
      const what = mark[2].toUpperCase();
      if (mark[1].toUpperCase() === 'BEGIN') {
        // (An event cannot be in an event: the one before has no end.)
        if (what === 'VEVENT' && inside.includes('VEVENT')) { broken++; inside.length = inside.indexOf('VEVENT'); }
        inside.push(what);
        if (what === 'VEVENT') event = new Map();
        if (what === 'VTIMEZONE') zone = [];
        if (inside[1] === 'VTIMEZONE') zone.push(line);
        continue;
      }
      if (inside[1] === 'VTIMEZONE') zone.push(line);
      // What was left open inside it is closed too; an end of nothing is nothing.
      const open = inside.lastIndexOf(what);
      if (open < 0) continue;
      inside.length = open;
      if (what === 'VEVENT') events.push(event);
      if (what === 'VTIMEZONE') {
        const id = zoneName(zone);
        if (id) zones.set(id, zone.join('\r\n'));
      }
    } else if (inside[1] === 'VTIMEZONE') zone.push(line);
    else if (inside.length === 2 && inside[1] === 'VEVENT') {
      const key = WANTED.exec(line)?.[0].toUpperCase();
      if (key) add(event, key, line);
    } else if (inside.length === 1 && /^X-WR-CALNAME[;:]/i.test(line)) {
      try { name = words([line.replace(/^[^:;]*/, 'SUMMARY')]); } catch { /* then it has none */ }
    }
  }
  return { name, events, zones, broken };
}

/** Longer than this is a mistake, or meant to be one: a hundred years, and a year for what repeats. */
const LONGEST = 36_525 * DAY, LONGEST_REPEATED = 366 * DAY;
/** The years that can be counted with (core/days.ts has four digits). */
const FIRST = wallOf('1000-01-01'), LAST = wallOf('8000-01-01');

/** How long it is, and the zone of its end when nobody knows it. */
function lengthOf(event: Lines, start: Moment, zones: Zones): Pick<Entry, 'length' | 'days' | 'lostEnd'> {
  const [end] = moments(event.get('DTEND')?.slice(0, 1)).map((m) => inZone(m, start.zone)), lasts = duration(event.get('DURATION'));
  if (start.day) return { length: Math.max(DAY, end ? startOfDay(end.at) - start.at : lasts ? lasts.days + startOfDay(lasts.time) : 0) };
  if (end) {
    const length = Math.max(0, start.zone || end.zone ? zones.toMoment(end.at, end.zone) - zones.toMoment(start.at, start.zone) : end.at - start.at);
    return zones.unknown(end.zone) ? { length, lostEnd: end.zone } : { length };
  }
  return { length: lasts?.time ?? 0, ...(lasts?.days ? { days: lasts.days } : {}) };
}

/** What says no zone is in that of the event: some programs write the end of a rule so, and what is taken out. */
const inZone = (m: Moment, zone: string): Moment => (m.zone || m.day || !zone ? m : { ...m, zone });

/** How long the longest of its repeats is. */
export const longestOf = (e: Entry): number => (e.also ?? []).reduce((most, m) => Math.max(most, m.length ?? 0), e.length + (e.days ?? 0));

/** So much text the days taken out and added may be: about 15,000 of them. */
const DATES = 300_000;

/** One event; [of]: the one of the repeats of its uid that it takes the place of. Throws when it cannot be read. */
function entryOf(event: Lines, zones: Zones, of?: Moment): Entry {
  const [start] = moments(event.get('DTSTART')?.slice(0, 1));
  if (!start) throw new Error('no start');
  const title = words(event.get('SUMMARY')), place = words(event.get('LOCATION'));
  const entry: Entry = {
    uid: words(event.get('UID')) || `no uid: ${title}, ${place}`, // (and when: CalendarEvent.key)
    title, place, notes: words(event.get('DESCRIPTION')), start, ...lengthOf(event, start, zones),
  };
  const here = (m: Moment): Moment => inZone(m, start.zone);
  const rules = event.get('RRULE') ?? [], line = rules[0];
  if (of) entry.of = of;
  else {
    // Old forms that nobody should write: half of what it says would be wrong days.
    if (rules.length > 1 || event.has('EXRULE')) throw new Error('more than one rule');
    if (line) {
      const { rule, count, until } = ruleLine(line);
      repeats(rule, start.at, start.at, start.at); // (throws when it is no rule)
      entry.rule = rule;
      const last = count ? lastOf(rule, start.at, count) : null;
      if (until) entry.until = here(until);
      if (last !== null) entry.until = { at: last, zone: start.zone, ...(start.day ? { day: true as const } : {}) };
    }
    if ([...(event.get('RDATE') ?? []), ...(event.get('EXDATE') ?? [])].reduce((n, l) => n + l.length, 0) > DATES) throw new Error('too many days');
    const also = moments(event.get('RDATE')).map((m) => {
      // (A day for an event with a time: at its time.)
      const { end, ...one }: Moment = m.day && !start.day ? { at: m.at + start.at - startOfDay(start.at), zone: start.zone } : here(m);
      return end === undefined ? one : { ...one, length: Math.max(0, zones.toMoment(end, one.zone) - zones.toMoment(one.at, one.zone)) };
    });
    const not = moments(event.get('EXDATE')).map(here);
    if (also.length) entry.also = also;
    if (not.length) entry.not = not;
  }
  const longest = longestOf(entry);
  if (start.at < FIRST || start.at + longest > LAST || longest > (entry.rule || entry.also ? LONGEST_REPEATED : LONGEST)) throw new Error('out of time');
  return entry;
}

/** Reads a calendar and stops after every few events, for a caller that lets the screen have a turn. See [readCalendar]. */
export function* readInPieces(text: string): Generator<undefined, CalendarData | null, undefined> {
  const file = split(text);
  if (!file) return null;
  const data: CalendarData = { name: file.name, entries: [], zones: {}, unread: file.broken };
  for (const [name, rules] of file.zones) if (!isKnownZone(name)) data.zones[name] = rules;
  const zones = new Zones(data.zones);
  const changed = new Map<string, Moment[]>(), whole = new Map<string, Entry[]>();
  const version = new Map<Entry, number>(), gone = new Set<Entry>();
  let turn = Date.now(), read = 0;
  for (let i = 0; i < file.events.length; i++) {
    if (i === 0 || ++read >= PIECE || Date.now() - turn >= TURN) { yield undefined; turn = Date.now(); read = 0; }
    const event = file.events[i];
    try {
      const [of] = moments(event.get('RECURRENCE-ID')?.slice(0, 1));
      // Noted first: when the change cannot be read, the old time is still not right.
      if (of) add(changed, words(event.get('UID')), of);
      const entry = entryOf(event, zones, of);
      // (Without a uid nobody can say that two are the same.)
      if (event.has('UID')) version.set(entry, Math.max(0, Number(words(event.get('SEQUENCE'))) || 0));
      if (/^CANCELLED$/i.test(words(event.get('STATUS')))) gone.add(entry);
      if (!of) add(whole, entry.uid, entry);
      data.entries.push(entry);
    } catch { data.unread++; }
  }
  // Which one is changed is said in the zone of those that repeat, when no zone is said.
  for (const [uid, moved] of changed) for (const entry of whole.get(uid) ?? []) entry.not = [...(entry.not ?? []), ...moved.map((m) => inZone(m, entry.start.zone))];
  for (const entry of data.entries) if (entry.of) entry.of = inZone(entry.of, (whole.get(entry.uid)?.[0] ?? entry).start.zone);
  // An event can be there in more than one version (SEQUENCE): the newest counts, also when that one is cancelled.
  const newest = new Map<string, number>();
  const which = (e: Entry): string => `${e.uid} ${e.of ? (e.of.day ? e.of.at : zones.toMoment(e.of.at, e.of.zone)) : ''}`;
  for (const [entry, nr] of version) newest.set(which(entry), Math.max(nr, newest.get(which(entry)) ?? 0));
  data.entries = data.entries.filter((e) => !gone.has(e) && (!version.has(e) || version.get(e) === newest.get(which(e))));
  return data;
}

/** What stands in a calendar's iCal text; null when it is not one, or not all of one (a sign-in page, half a download). */
export function readCalendar(text: string): CalendarData | null {
  const steps = readInPieces(text);
  for (;;) { const step = steps.next(); if (step.done) return step.value; }
}
