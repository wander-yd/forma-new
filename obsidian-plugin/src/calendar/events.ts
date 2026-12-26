// Which events there are on some days, as they are seen on this device (docs/design/google-calendar.md, C3): the repeats
// counted, those taken out or moved, and the clock of here. Only calculates: from what was read (ical.ts), never the web.
import { type CalendarData, type Entry, longestOf } from './ical';
import type { Moment } from './lines';
import { repeats } from './repeat';
import { DAY, dayOfWall, startOfDay, wallOf } from './wall';
import { type Zones, zonesOf } from './zones';

export interface CalendarEvent {
  /** The same for the same event, also in another calendar: its uid and when it is, or was before it was moved. */
  key: string;
  uid: string; title: string; place: string;
  /** As written, and Google writes HTML in it: only ever show it as text. */
  notes: string;
  /** Its first and last day (YYYY-MM-DD); one that ends at midnight ends on the day before. */
  first: string; last: string;
  /** Not for a whole-day event. [from] on the first day and [to] on the last, in minutes from midnight (1440: its end). */
  time?: { from: number; to: number; start: number; end: number };
  /** The name of its time zone (or its end's) when nobody can say what that is: the time is then as written. */
  unknownZone?: string;
}

/** No zone is further than this from another. */
const FAR = 1.5 * DAY;

/** The starts of [e] between two wall times, some too many; those taken out are out. */
function startsOf(e: Entry, lo: number, hi: number, zones: Zones): Moment[] {
  const near = (m: Moment): boolean => m.at >= lo - FAR && m.at <= hi + FAR;
  // The first one is always one of them, also when the rule does not name its day (RFC 5545 §3.8.5.3).
  const all = [e.start, ...(e.also ?? [])].filter(near);
  if (e.rule) {
    const { until } = e, last = until && zones.toMoment(until.at, until.zone);
    for (const at of repeats(e.rule, e.start.at, lo - FAR, hi + FAR)) {
      if (until && (until.day || e.start.day ? startOfDay(at) > startOfDay(until.at) : zones.toMoment(at, e.start.zone) > last!)) break;
      all.push(e.start.day ? { at: startOfDay(at), zone: '', day: true } : { at, zone: e.start.zone });
    }
  }
  return e.not ? without(e, all, zones) : all;
}

/** Without those taken out. One is named by its moment, in whichever zone, or by its day. */
function without(e: Entry, all: Moment[], zones: Zones): Moment[] {
  const days = new Set<number>(), moments = new Set<number>();
  for (const m of e.not ?? []) if (m.day || e.start.day) days.add(startOfDay(m.at)); else moments.add(zones.toMoment(m.at, m.zone));
  return all.filter((m) => !days.has(startOfDay(m.at)) && !moments.has(zones.toMoment(m.at, m.zone)));
}

function seen(e: Entry, start: Moment, zones: Zones): CalendarEvent {
  const { uid, title, place, notes } = e, was = e.of ?? start;
  const key = `${uid} ${was.day ? dayOfWall(was.at) : zones.toMoment(was.at, was.zone)}`;
  if (e.start.day) return { key, uid, title, place, notes, first: dayOfWall(start.at), last: dayOfWall(start.at + e.length - DAY) };
  const from = zones.toMoment(start.at, start.zone);
  const to = start.length !== undefined ? from + start.length : (e.days ? zones.toMoment(start.at + e.days, start.zone) : from) + e.length;
  const a = zones.toWall(from), b = zones.toWall(to);
  const midnight = to > from && b === startOfDay(b) && b > a;
  const minutes = (wall: number): number => Math.floor((wall - startOfDay(wall)) / 60_000);
  const event: CalendarEvent = {
    key, uid, title, place, notes,
    first: dayOfWall(a), last: dayOfWall(midnight ? b - 1 : Math.max(a, b)),
    // (Where the clocks go back, 01:45 to 01:15 is half an hour: drawn as long as it is.)
    time: { from: minutes(a), to: midnight ? 1440 : b < a ? Math.min(1440, minutes(a) + Math.floor((to - from) / 60_000)) : minutes(b), start: from, end: to },
  };
  const lost = zones.unknown(start.zone) ? start.zone : e.lostEnd;
  if (lost) event.unknownZone = lost;
  return event;
}

/** By day, whole days first, then by the clock. */
export const byTime = (a: CalendarEvent, b: CalendarEvent): number =>
  a.first !== b.first ? (a.first < b.first ? -1 : 1)
    : !a.time !== !b.time ? (a.time ? 1 : -1)
      : a.time && b.time && a.time.start !== b.time.start ? a.time.start - b.time.start
        : a.title < b.title ? -1 : a.title > b.title ? 1 : 0;

/** The events that touch the days [from] to [to], in order: by day, whole days first, then by the clock. [device]: the
 *  zone to see them in, this device's own when left out. */
export function eventsOn(data: CalendarData, from: string, to: string, device?: string): CalendarEvent[] {
  const zones = zonesOf(data.zones, device);
  const lo = wallOf(from), hi = wallOf(to) + DAY;
  const found = new Map<string, CalendarEvent>();
  for (const e of data.entries) for (const start of startsOf(e, lo - longestOf(e), hi, zones)) {
    const event = seen(e, start, zones);
    if (event.last >= from && event.first <= to && !found.has(event.key)) found.set(event.key, event);
  }
  return [...found.values()].sort(byTime);
}
