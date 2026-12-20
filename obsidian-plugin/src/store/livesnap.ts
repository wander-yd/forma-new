// The snapshot of a map as it is now (docs/design/undo-save-shared.md, I7b): take() walks the live map beside the last
// snapshot (src/store/snapshot.ts) and gives back that same snapshot when nothing changed, so "did this edit change
// anything?" is "is it the same object?", and an undo step is a pointer to the snapshot from before the edit.
//
// The fuse: share() is new, and a snapshot that is not what the map is would put a wrong map back on undo, which the next
// save then writes. So a snapshot is compared with the map the old way (both as JSON text): every time for a small map,
// one time in twenty for a big one. The first difference found moves this file to the old way for good (the whole map
// as text for every comparison, parsed for every snapshot, an undo step kept as text: slower, and what Forma did
// before), says so once, and counts.
// No page, no Obsidian: a calculation file.

import type { RawSheet } from '../xmind';
import { type Frozen, Hints, share, thaw } from './snapshot';

/** A snapshot of a map's sheets: frozen all the way down. */
export type Sheets = Frozen<RawSheet[]>;

/**
 * The map of an undo step: a snapshot, or the map's text for a step made after the fuse went (snapshots share nothing
 * then, and a hundred whole copies of a big map as objects would take several times the room the text does).
 */
export type Kept = Sheets | string;

/** A snapshot for code that only reads it and is typed for the live map (frozen: a write throws). */
export const reading = (s: Sheets): RawSheet[] => s as unknown as RawSheet[];

/** A map whose text is at most this long is checked every time (about 0.1 ms each on a desktop). */
export const FUSE_SMALL = 50_000;
/** A bigger map is checked one time in this many. */
export const FUSE_EVERY = 20;

/** The fuse of every map in this page. */
export const fuse = {
  /** 'usual': as above. 'always': every time whatever the size (the unit tests and the smoke page). 'off': never (a count of the big JSON calls of an edit). */
  mode: 'usual' as 'usual' | 'always' | 'off',
  /** How many times a snapshot was found different from its map, in any file (the tests fail on it). */
  trips: 0,
};

/** What the person is told, once per file, when the fuse goes. */
export const FUSE_NOTICE = 'undo is back on the older, slower way for this file. Nothing is lost. Please send the speed report (Debug: copy speed report).';

/** The two functions a LiveSnapshot is made of (the tests hand in ones that go wrong, to see the fuse go). */
export interface SnapshotTools {
  share: typeof share;
  thaw: typeof thaw;
  /** How often this one map's fuse compares, whatever fuse.mode says (a test that runs beside others). */
  mode?: typeof fuse.mode;
}

export class LiveSnapshot {
  private hints = new Hints();
  /** The last snapshot taken (or put back by undo): what the next walk compares the map with. */
  private last: Sheets | null = null;
  /** The old way only: the text of [last], null when not known. */
  private text: string | null = null;
  /** The length of the map's text when it was last checked; -1 before the first check. */
  private chars = -1;
  /**
   * Snapshots taken, and steps thawed, since each was last checked. Counted apart: an undo does one of each in turn, so
   * counted together a run of undos could check the same kind every time and never the other. The first thaw is checked.
   */
  private since = { take: 0, thaw: FUSE_EVERY - 1 };
  /** The snapshot being taken is compared whatever its turn (verify). */
  private forced = false;
  private spent = 0;
  /** Why this map went to the old way; null while the fuse holds. */
  tripped: string | null = null;

  /** [onTrip]: the fuse went (once per map). */
  constructor(private readonly onTrip?: (why: string) => void, private readonly tools: SnapshotTools = { share, thaw }) {}

  /** The map [live] as it is now; the very snapshot given last time when nothing changed since. */
  take(live: RawSheet[]): Sheets {
    const started = performance.now();
    try {
      return this.tripped === null ? this.walk(live) : this.plain(live, JSON.stringify(live));
    } finally {
      this.spent += performance.now() - started;
    }
  }

  /**
   * The file is being hidden or closed: if snapshots were taken since the map was last compared with one (a big map,
   * where that is one time in FUSE_EVERY), the map is compared now. A save is handed the snapshot (I7c), so this is what
   * says the file is not left with a snapshot that was not the map; when it was, the fuse goes (and the map is saved again).
   */
  verify(live: RawSheet[]): void {
    if (this.tripped !== null || this.mode === 'off' || this.since.take === 0) return;
    this.forced = true;
    try { this.take(live); } finally { this.forced = false; }
  }

  /** [snap] as an undo step or a save keeps it: the snapshot itself, or its text once the fuse went. */
  keep(snap: Sheets): Kept {
    if (this.tripped === null) return snap;
    return snap === this.last && this.text !== null ? this.text : JSON.stringify(snap);
  }

  /** A map that can be changed again, made from the step [snap] (what undo puts back). The caller makes it the live map and calls put(snap). */
  thaw(snap: Kept): RawSheet[] {
    const started = performance.now();
    try {
      if (typeof snap === 'string') return JSON.parse(snap) as RawSheet[];
      if (this.tripped !== null) return JSON.parse(JSON.stringify(snap)) as RawSheet[];
      const live = this.tools.thaw(snap) as RawSheet[];
      if (!this.due('thaw')) return live;
      const text = JSON.stringify(snap);
      this.checked('thaw', text);
      if (JSON.stringify(live) === text) return live;
      this.trip('the map put back by undo was not the step');
      return JSON.parse(text) as RawSheet[];
    } finally {
      this.spent += performance.now() - started;
    }
  }

  /**
   * The live map is now a copy of the step [snap] (undo, redo): the next take() gives that snapshot back while nothing
   * changes (a step kept as text: a snapshot made from the map then).
   */
  put(snap: Kept): void {
    this.last = typeof snap === 'string' ? null : snap;
    this.text = null;
  }

  /** The ms spent taking and thawing snapshots since this was last asked (the speed report's "snapshot" line). */
  walked(): number {
    const ms = this.spent;
    this.spent = 0;
    return ms;
  }

  private walk(live: RawSheet[]): Sheets {
    const snap = this.tools.share<RawSheet[]>(this.last, live, this.hints);
    if (this.due('take')) {
      const text = JSON.stringify(live);
      this.checked('take', text);
      if (JSON.stringify(snap) !== text) {
        this.trip(snap === this.last ? 'a change of the map was not seen' : 'a snapshot was not what the map is');
        return this.plain(live, text); // (the snapshot before may still be what the map is: then it is given back, as before)
      }
    }
    return (this.last = snap);
  }

  /** The old way: the same snapshot while the map's text is the same, a parsed copy of the text when it is not. */
  private plain(live: RawSheet[], text: string): Sheets {
    if (this.last !== null && this.text === null) this.text = JSON.stringify(this.last); // (the fuse just went, or undo put a step back)
    if (this.last !== null && this.text === text) return this.last;
    this.text = text;
    return (this.last = JSON.parse(text) as Sheets);
  }

  private get mode(): typeof fuse.mode { return this.tools.mode ?? fuse.mode; }

  /** Is this snapshot (or this thawed step) one to check? */
  private due(kind: 'take' | 'thaw'): boolean {
    if (this.mode === 'off') return false;
    if (this.mode === 'always' || this.forced || this.chars < 0 || this.chars <= FUSE_SMALL) return true;
    return ++this.since[kind] >= FUSE_EVERY;
  }

  private checked(kind: 'take' | 'thaw', text: string): void {
    this.chars = text.length;
    this.since[kind] = 0;
  }

  private trip(why: string): void {
    this.tripped = why;
    this.hints = new Hints();
    fuse.trips++;
    this.onTrip?.(why);
  }
}

/**
 * About how many bytes the undo steps [steps] take beyond the map as it is now ([now]): every object and list that is
 * not part of [now] (8 bytes a field or item and a small head), and the words that are in no object of [now] (2 bytes a
 * character). Steps share what did not change, so a hundred steps of a big map are a small part of one map. A step
 * kept as text (after the fuse went) counts its whole text. For the speed report: an estimate, not a measurement.
 */
export function roomOfSteps(steps: readonly Kept[], now: Sheets | null): number {
  const seen = new Set<object>();
  const words = new Set<string>();
  let bytes = 0;
  const walk = (v: unknown, count: boolean): void => {
    if (typeof v === 'string') {
      if (v.length > 8 && !words.has(v)) { words.add(v); if (count) bytes += 2 * v.length; }
      return;
    }
    if (typeof v !== 'object' || v === null || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      if (count) bytes += 16 + 8 * v.length;
      for (const x of v) walk(x, count);
      return;
    }
    const keys = Object.keys(v);
    if (count) bytes += 24 + 8 * keys.length;
    for (const k of keys) walk((v as Record<string, unknown>)[k], count);
  };
  if (now) walk(now, false);
  for (const s of steps) walk(s, true);
  return bytes;
}
