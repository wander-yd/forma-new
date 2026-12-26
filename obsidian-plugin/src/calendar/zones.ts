// Time on the wall in a time zone, and the moment it is (docs/design/google-calendar.md, C3). ical.js is not asked: it
// takes a zone whose rules are not in the file for the device's own, and Google's files have only the rules of today. The
// browser knows the zones by name; the file's own rules are for the names it does not know ("Eastern Standard Time").
//
// Two kinds of number, both in milliseconds: a moment (as Date has it), and a wall time, counted as if the wall were in
// UTC, so that adding a day to it is adding a day.
import ICAL from 'ical.js';
import { addDays, daysBetween } from '../core/days';

export const DAY = 86_400_000;
const MINUTE = 60_000;
const EPOCH = '1970-01-01';
/** The wall time at the start of a day. */
export const wallOf = (day: string): number => daysBetween(EPOCH, day) * DAY;
/** The start of the day a wall time is in. */
export const startOfDay = (wall: number): number => Math.floor(wall / DAY) * DAY;
export const dayOfWall = (wall: number): string => addDays(EPOCH, Math.floor(wall / DAY));

/** A wall time for ical.js, in no zone: it counts repeats on the wall and never sees a zone. */
export function wallTime(wall: number): ICAL.Time {
  const [year, month, day] = dayOfWall(wall).split('-').map(Number);
  const s = Math.floor((wall - startOfDay(wall)) / 1000);
  return new ICAL.Time({ year, month, day, hour: Math.floor(s / 3600), minute: Math.floor(s / 60) % 60, second: s % 60, isDate: false }, ICAL.Timezone.localTimezone);
}
/** The wall time ical.js says; NaN when it is no real one. */
export const wallFrom = (t: ICAL.Time): number => wallOf(t.toString().slice(0, 10)) + (t.isDate ? 0 : (t.hour * 60 + t.minute) * MINUTE + t.second * 1000);

/** A zone the browser knows. */
class KnownZone {
  private readonly format: Intl.DateTimeFormat;
  /** How far ahead of UTC the zone is at the start of a UTC day. */
  private readonly offsets = new Map<number, number>();

  /** Throws when the browser does not know [name]; the device's own zone when there is none. */
  constructor(name?: string) {
    this.format = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  private ask(moment: number): number {
    const p: Record<string, string> = {};
    for (const { type, value } of this.format.formatToParts(moment)) p[type] = value;
    return wallOf(`${p.year.padStart(4, '0')}-${p.month}-${p.day}`) + (+p.hour * 60 + +p.minute) * MINUTE + +p.second * 1000 - Math.floor(moment / 1000) * 1000;
  }

  private atStart(day: number): number {
    let o = this.offsets.get(day);
    if (o === undefined) this.offsets.set(day, o = this.ask(day * DAY));
    return o;
  }

  /** Asking the browser is slow, so a day that starts and ends the same is asked once. */
  private offset(moment: number): number {
    const day = Math.floor(moment / DAY), o = this.atStart(day);
    return o === this.atStart(day + 1) ? o : this.ask(moment);
  }

  toWall(moment: number): number { return moment + this.offset(moment); }

  /** An hour that comes twice is the first; one that is skipped is as long after the change as it says (RFC 5545 §3.3.5). */
  toMoment(wall: number): number {
    const before = this.offset(wall - DAY), after = this.offset(wall + DAY);
    if (before !== after && this.offset(wall - before) !== before && this.offset(wall - after) === after) return wall - after;
    return wall - before;
  }
}

const known = new Map<string, KnownZone | null>();
/** Only full names ("Asia/Singapore") and UTC: "CST" or "BST" the browser would take for one of the places that say so. */
function knownZone(name: string): KnownZone | null {
  let zone = known.get(name);
  if (zone === undefined) {
    try { zone = /\/|^(?:UTC|GMT)$/.test(name) ? new KnownZone(name) : null; } catch { zone = null; }
    known.set(name, zone);
  }
  return zone;
}
export const isKnownZone = (name: string): boolean => !!knownZone(name);

/** A zone from its rules in the file (a VTIMEZONE), or null when they cannot be used. */
function fileZone(name: string, rules: string): ((wall: number) => number) | null {
  // Zones change once a year. Another kind of rule is not a zone's, and could keep ical.js counting for ever.
  if (/^RRULE\b(?!.*FREQ=YEARLY)/im.test(rules)) return null;
  try {
    const zone = new ICAL.Timezone({ component: ICAL.Component.fromString(rules), tzid: name });
    const toMoment = (wall: number): number => { const t = wallTime(wall); t.zone = zone; return t.toUnixTime() * 1000; };
    toMoment(0);
    return zone.changes.length ? toMoment : null;
  } catch { return null; }
}

/** The zones of one calendar as seen on a device: [device] is a zone's name, this device's own when left out. */
export class Zones {
  private readonly own: KnownZone;
  private readonly fromFile = new Map<string, ((wall: number) => number) | null>();

  constructor(private readonly rules: Readonly<Record<string, string>>, device?: string) {
    this.own = (device && knownZone(device)) || new KnownZone();
  }

  private file(name: string): ((wall: number) => number) | null {
    let zone = this.fromFile.get(name);
    if (zone === undefined) this.fromFile.set(name, zone = Object.prototype.hasOwnProperty.call(this.rules, name) ? fileZone(name, this.rules[name]) : null);
    return zone;
  }

  /** Is [name] a zone nobody can say the time of? (No name is no zone: the time wherever you are.) */
  unknown(name: string): boolean { return !!name && !knownZone(name) && !this.file(name); }

  /** The moment it is [wall] in the zone [name]; on this device when the zone is none or unknown. */
  toMoment(wall: number, name: string): number {
    const zone = name ? knownZone(name) : this.own;
    return zone ? zone.toMoment(wall) : (this.file(name) ?? ((w: number) => this.own.toMoment(w)))(wall);
  }

  /** What the wall says on this device at a moment. */
  toWall(moment: number): number { return this.own.toWall(moment); }
}
