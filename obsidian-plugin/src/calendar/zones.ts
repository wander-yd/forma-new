// Time on the wall in a time zone, and the moment it is (docs/design/google-calendar.md, C3). The browser knows the zones by
// name; a file's own rules (a VTIMEZONE) are for the names it does not know ("Eastern Standard Time"). ical.js is not asked:
// it takes a zone whose rules are not in the file for the device's own, and Google's files have only the rules of today.
import { type Moment, moments, ruleLine, words } from './lines';
import { lastOf, repeats } from './repeat';
import { DAY, wallOf } from './wall';

const MINUTE = 60_000;
/** Nobody knows the clocks of other years, and the browser's text for them is another. */
const FIRST = wallOf('1000-01-01'), LAST = wallOf('9000-01-01');

abstract class Zone {
  /** How far ahead of UTC the zone is at the start of a UTC day. */
  private readonly offsets = new Map<number, number>();

  /** How far ahead of UTC at a moment. */
  protected abstract ask(moment: number): number;

  private atStart(day: number): number {
    let o = this.offsets.get(day);
    if (o === undefined) this.offsets.set(day, o = this.ask(day * DAY));
    return o;
  }

  /** Asking is slow, so a day that starts and ends the same is asked once. */
  private offset(moment: number): number {
    const m = Math.min(Math.max(moment, FIRST), LAST), day = Math.floor(m / DAY), o = this.atStart(day);
    return o === this.atStart(day + 1) ? o : this.ask(m);
  }

  toWall(moment: number): number { return moment + this.offset(moment); }

  /** An hour that comes twice is the first; one that is skipped is as long after the change as it says (RFC 5545 §3.3.5). */
  toMoment(wall: number): number {
    const before = this.offset(wall - DAY), after = this.offset(wall + DAY);
    if (before !== after && this.offset(wall - before) !== before && this.offset(wall - after) === after) return wall - after;
    return wall - before;
  }
}

/** A zone the browser knows. */
class KnownZone extends Zone {
  private readonly format: Intl.DateTimeFormat;

  /** Throws when the browser does not know [name]; the device's own zone when there is none. */
  constructor(name?: string) {
    super();
    this.format = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  protected ask(moment: number): number {
    const p: Record<string, string> = {};
    for (const { type, value } of this.format.formatToParts(moment)) p[type] = value;
    return wallOf(`${p.year.padStart(4, '0')}-${p.month}-${p.day}`) + (+p.hour * 60 + +p.minute) * MINUTE + +p.second * 1000 - Math.floor(moment / 1000) * 1000;
  }
}

/** One change of the clocks and how it comes back: from which offset to which, first at [start] on the old clock. */
interface Change { from: number; to: number; start: number; rule?: string; /** the last one, on the old clock */ until: number; also: number[] }

/** So long a zone's text may be, and so many changes in it that come back: a real one with all its history has less. */
const SIZE = 100_000, RULES = 40;

/** A zone from its rules in the file. Throws when they cannot be used. */
class FileZone extends Zone {
  private readonly changes: Change[];

  constructor(rules: string) {
    super();
    if (rules.length > SIZE) throw new Error('no zone');
    const all = rules.split(/\r?\n/), parts: string[][] = [];
    for (const line of all) if (/^BEGIN:(?:STANDARD|DAYLIGHT)\s*$/i.test(line)) parts.push([]); else parts[parts.length - 1]?.push(line);
    this.changes = parts.map((lines) => {
      const of = (name: string): string[] => lines.filter((l) => new RegExp(`^${name}[;:]`, 'i').test(l));
      const from = offsetOf(of('TZOFFSETFROM')[0]), to = offsetOf(of('TZOFFSETTO')[0]);
      const wall = (m: Moment): number => (m.zone === 'UTC' ? m.at + from : m.at);
      // (Some write the year 1, which core/days.ts does not count.)
      const [start] = moments(of('DTSTART').map((l) => l.replace(/:0\d{3}(?=\d{4}T)/, ':1600'))).map(wall), line = of('RRULE')[0], also = moments(of('RDATE')).map(wall);
      if (start === undefined) throw new Error('no start');
      if (!line) return { from, to, start, until: Infinity, also };
      const { rule, count, until } = ruleLine(line);
      // Once a year, or it is no zone's.
      if (!/^(?!.*FREQ=.*FREQ=)(?:.*;)?FREQ=YEARLY(?:;|$)/i.test(rule)) throw new Error('no rule of a zone');
      repeats(rule, start, start, start); // (throws when it is no rule)
      const last = count ? lastOf(rule, start, count) ?? Infinity : until ? wall(until) + (until.day ? DAY - 1 : 0) : Infinity;
      return { from, to, start, rule, until: last, also };
    });
    if (!this.changes.length || this.changes.filter((c) => c.rule).length > RULES) throw new Error('no zone');
  }

  /** The last time the clocks changed so, before a moment, or -Infinity. */
  private last(c: Change, moment: number): number {
    const wall = moment + c.from, hi = Math.min(wall, c.until);
    // (Two years and some: a yearly rule has at least one in it.)
    let last = -Infinity;
    const see = (at: number): void => { if (at <= wall && at > last) last = at; };
    see(c.start);
    c.also.forEach(see);
    if (c.rule) repeats(c.rule, c.start, hi - 800 * DAY, hi).forEach(see);
    return last - c.from;
  }

  protected ask(moment: number): number {
    let found: Change | null = null, at = -Infinity;
    for (const c of this.changes) { const l = this.last(c, moment); if (l > at) { at = l; found = c; } }
    // Before the first change of all: what that one changed from.
    return found ? found.to : this.changes.reduce((a, b) => (b.start < a.start ? b : a)).from;
  }
}
/** "TZOFFSETTO:-0500" in milliseconds. */
function offsetOf(line: string | undefined): number {
  const m = /:([+-])(\d\d)(\d\d)(\d\d)?\s*$/.exec(line ?? '');
  if (!m || +m[2] > 24) throw new Error('no offset');
  return (m[1] === '-' ? -1 : 1) * ((+m[2] * 60 + +m[3]) * MINUTE + +(m[4] ?? 0) * 1000);
}
/** The name of the zone whose rules these lines are. */
export const zoneName = (rules: string[]): string => { try { return words(rules.filter((l) => /^TZID[;:]/i.test(l)).slice(0, 1)); } catch { return ''; } };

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

/** The zones of one calendar as seen on a device: [device] is a zone's name, this device's own when left out. */
export class Zones {
  private readonly own: Zone;
  private readonly fromFile = new Map<string, Zone | null>();

  constructor(private readonly rules: Readonly<Record<string, string>>, device?: string) {
    this.own = (device && knownZone(device)) || new KnownZone();
  }

  private file(name: string): Zone | null {
    let zone = this.fromFile.get(name);
    if (zone === undefined) {
      try { zone = Object.prototype.hasOwnProperty.call(this.rules, name) ? new FileZone(this.rules[name]) : null; } catch { zone = null; }
      this.fromFile.set(name, zone);
    }
    return zone;
  }

  /** Is [name] a zone nobody can say the time of? (No name is no zone: the time wherever you are.) */
  unknown(name: string): boolean { return !!name && !knownZone(name) && !this.file(name); }

  /** The moment it is [wall] in the zone [name]; on this device when the zone is none or unknown. */
  toMoment(wall: number, name: string): number { return ((name && (knownZone(name) ?? this.file(name))) || this.own).toMoment(wall); }

  /** What the wall says on this device at a moment. */
  toWall(moment: number): number { return this.own.toWall(moment); }
}

const kept = new WeakMap<Readonly<Record<string, string>>, Map<string, Zones>>();
/** The zones of a calendar with these rules, seen from [device]: the same ones each time, for they remember what they found. */
export function zonesOf(rules: Readonly<Record<string, string>>, device?: string): Zones {
  let all = kept.get(rules);
  if (!all) kept.set(rules, all = new Map());
  // (This device's own zone is asked each time: it can be carried to another.)
  const name = device ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  let zones = all.get(name);
  if (!zones) all.set(name, zones = new Zones(rules, name));
  return zones;
}
