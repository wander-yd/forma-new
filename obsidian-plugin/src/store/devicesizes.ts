// Box sizes kept on this device (docs/design/grey-boards.md, G1). A note box is measured by the page (build its HTML, ask how
// big it is: a reflow), and a first open measured all of them again. The sizes are kept here, per file, on this device only
// (the browser's IndexedDB, never in the `.forma` file, so saving, syncing and the file format do not know about it), and
// used again when the same note is drawn the same way. This file only calculates and keeps; storage is src/obsidian/devicesizes.ts.
//
// Rules that keep it safe:
// - a kept size is used only when its key (a hash of everything the size comes from) and the device's look (the fingerprint:
//   pixel ratio, phone or desktop, and how big a sample note comes out) are the same as when it was measured;
// - the owner of the sizes checks one against the page when it is really built; a size that is wrong replaces the kept one,
//   and a second wrong size in a file drops the device's record of that file;
// - only numbers and hashes are kept, never the words of a note;
// - the record is read in the background and never waited for, and written when the page is idle;
// - when storage fails, nothing is kept and everything is measured as before.

import { asGhost, type Ghost } from '../space/ghost';

export type Size = { w: number; h: number };
/** A kept size, with the grey outline of a board or Sprint box when one was kept with it (G3). */
export type KeptSize = Size & { ghost?: Ghost };

/** One file's record: the sizes of the boxes of its last open, for one look of the device. */
export interface SizeRecord {
  /** The record's format number: another number is not read. */
  v: 1;
  path: string;
  /** The device's look when the sizes were measured. */
  fp: string;
  /** When it was written (ms since 1970). */
  at: number;
  /** Hash of a box's key -> [width, height]. */
  notes: Record<string, [number, number]>;
  /** Hash of a board's or Sprint box's key -> its grey outline (G3); only numbers and colours. Older records have none. */
  shapes?: Record<string, Ghost>;
}

/** How many files keep a record, and how many boxes one file keeps. */
export const MAX_FILES = 50;
export const MAX_BOXES = 2000;
/** How many files a window holds in memory (the newest asked for). */
const KEPT_FILES = 200;
/** How long the page is idle before new sizes are written (ms). */
export const WRITE_AFTER = 2000;
/** Wrong kept sizes in one file before the device's record of it is dropped. */
export const WRONG_LIMIT = 2;
/** The most a kept size may differ from a measured one (px) and still be the same size. */
export const TOLERANCE = 0.5;

/** A short plain string made from [key]: the same key gives the same string; the words of the key are not in it (cyrb53). */
export function hashKey(key: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function sameSize(a: Size, b: Size): boolean {
  return Math.abs(a.w - b.w) <= TOLERANCE && Math.abs(a.h - b.h) <= TOLERANCE;
}

const isSize = (x: unknown): x is [number, number] =>
  Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);

/** What was read from storage as a record of [path], or null when it is not one (anything wrong is no record). */
export function parseRecord(x: unknown, path: string): SizeRecord | null {
  if (typeof x !== 'object' || x === null) return null;
  const r = x as Record<string, unknown>;
  if (r.v !== 1 || r.path !== path || typeof r.fp !== 'string' || typeof r.at !== 'number' || typeof r.notes !== 'object' || r.notes === null) return null;
  const notes: Record<string, [number, number]> = {};
  let n = 0;
  for (const [k, s] of Object.entries(r.notes as Record<string, unknown>)) {
    if (!isSize(s)) return null;
    if (n++ >= MAX_BOXES) break;
    notes[k] = [s[0], s[1]];
  }
  const out: SizeRecord = { v: 1, path, fp: r.fp, at: r.at, notes };
  // An outline that is not one is left out: its box is built when it is drawn, as before G3.
  if (typeof r.shapes === 'object' && r.shapes !== null) {
    out.shapes = {};
    for (const [k, g] of Object.entries(r.shapes as Record<string, unknown>)) {
      const ghost = k in notes ? asGhost(g) : null;
      if (ghost) out.shapes[k] = ghost;
    }
  }
  return out;
}

/** Of the files that have a record, the ones to drop so that at most [max] stay: those written longest ago. */
export function filesToDrop(files: readonly { path: string; at: number }[], max = MAX_FILES): string[] {
  if (files.length <= max) return [];
  return [...files].sort((a, b) => a.at - b.at).slice(0, files.length - max).map((f) => f.path);
}

/** Where records are kept (src/obsidian/devicesizes.ts): any of these may fail, which is the same as nothing kept. */
export interface SizeBacking {
  read(path: string): Promise<SizeRecord | null>;
  write(record: SizeRecord): Promise<void>;
  remove(path: string): Promise<void>;
}

/** What a screen asks of a file's kept sizes (the note renderer). [fp] is the device's look; [key] what the size comes from. */
export interface KeptSizes {
  get(fp: string, key: string): KeptSize | undefined;
  /** [ghost]: the grey outline of a board or Sprint box measured with it (G3). */
  put(fp: string, key: string, size: Size, ghost?: Ghost | null): void;
  /** The kept size of [key] was wrong: [right] is what the page measured, [ghost] its outline. */
  wrong(fp: string, key: string, right: Size, ghost?: Ghost | null): void;
  /** The kept size of [key] was built and found right: [ghost] is its outline, kept beside it (a record from before G3 has none). */
  shaped(fp: string, key: string, ghost: Ghost): void;
  /** A screen opened the file: wrong sizes are counted again from none. */
  opened(): void;
}

export interface SizeStats {
  /** Kept sizes used without measuring, sizes measured, kept sizes found wrong. */
  used: number;
  measured: number;
  wrong: number;
  /** The record was dropped this session (it was wrong too often). */
  dropped: boolean;
}

export interface Clock {
  now(): number;
  /** Runs [f] after [ms]; returns how to cancel it. */
  later(f: () => void, ms: number): () => void;
}

/** One file's sizes: shared by every tab and window that shows the file. */
export class FileSizes implements KeptSizes {
  /** What storage had for the file, once it has been read. */
  private stored: SizeRecord | null = null;
  /** The sizes in use, for the look [fp], and the outlines kept with some of them. */
  private entries = new Map<string, [number, number]>();
  private shapes = new Map<string, Ghost>();
  private fp: string | null = null;
  /** The hashes asked for or measured this session: only these are written again. */
  private readonly used = new Set<string>();
  private fresh = 0;
  private dirty = false;
  private dropped = false;
  private n = { used: 0, measured: 0, wrong: 0 };
  /** Wrong sizes found since the file was last opened. */
  private streak = 0;
  private cancel: (() => void) | null = null;

  constructor(readonly path: string, private readonly backing: SizeBacking, private readonly clock: Clock) {
    // Read in the background: nothing waits for it, and a failed read is no record.
    void backing.read(path).then((r) => this.arrived(r), () => {});
  }

  private arrived(r: SizeRecord | null): void {
    if (!r || this.dropped) return;
    this.stored = r;
    // Sizes measured in the meantime stay; the kept ones fill in what is missing.
    if (this.fp === r.fp) {
      for (const [k, s] of Object.entries(r.notes)) {
        if (this.entries.has(k)) continue;
        this.entries.set(k, s);
        const g = r.shapes?.[k];
        if (g) this.shapes.set(k, g);
      }
    }
  }

  /** Makes [fp] the look the entries are for. */
  private look(fp: string): void {
    if (this.fp === fp) return;
    this.fp = fp;
    const mine = this.stored?.fp === fp;
    this.entries = new Map(mine ? Object.entries(this.stored!.notes) : []);
    this.shapes = new Map(mine ? Object.entries(this.stored!.shapes ?? {}) : []);
    this.used.clear();
  }

  get(fp: string, key: string): KeptSize | undefined {
    if (this.dropped) return undefined;
    this.look(fp);
    const h = hashKey(key);
    const s = this.entries.get(h);
    if (!s) return undefined;
    this.used.add(h);
    this.n.used++;
    const ghost = this.shapes.get(h);
    return ghost ? { w: s[0], h: s[1], ghost } : { w: s[0], h: s[1] };
  }

  put(fp: string, key: string, size: Size, ghost?: Ghost | null): void {
    this.n.measured++;
    if (this.dropped) return;
    this.look(fp);
    const h = hashKey(key);
    this.entries.set(h, [size.w, size.h]);
    if (ghost) this.shapes.set(h, ghost);
    else this.shapes.delete(h);
    this.used.add(h);
    this.fresh++;
    this.dirty = true;
    this.schedule();
  }

  shaped(fp: string, key: string, ghost: Ghost): void {
    if (this.dropped) return;
    this.look(fp);
    const h = hashKey(key);
    if (!this.entries.has(h)) return;
    this.shapes.set(h, ghost);
    this.used.add(h);
    this.dirty = true;
    this.schedule();
  }

  wrong(fp: string, key: string, right: Size, ghost?: Ghost | null): void {
    this.n.wrong++;
    this.streak++;
    if (this.dropped) return;
    this.put(fp, key, right, ghost);
    this.n.measured--; // counted as wrong, not as one more measured
    if (this.streak >= WRONG_LIMIT) {
      // This device's sizes of the file cannot be trusted: nothing kept is used or written again this session.
      this.dropped = true;
      this.entries.clear();
      this.shapes.clear();
      this.used.clear();
      this.stored = null;
      this.cancel?.();
      this.cancel = null;
      void this.backing.remove(this.path).catch(() => {});
    }
  }

  opened(): void { this.streak = 0; }

  stats(): SizeStats { return { ...this.n, dropped: this.dropped }; }

  /** New sizes are written once the page has been idle for [WRITE_AFTER]. */
  private schedule(): void {
    this.cancel?.();
    this.cancel = this.clock.later(() => { this.cancel = null; this.write(); }, WRITE_AFTER);
  }

  /** Writes the sizes this session used and measured now (a record with only what the last open needed). */
  write(): void {
    if (!this.dirty || this.dropped || this.fp === null) return;
    this.dirty = false;
    const notes: Record<string, [number, number]> = {};
    const shapes: Record<string, Ghost> = {};
    let n = 0;
    for (const h of this.used) {
      const s = this.entries.get(h);
      if (!s || n++ >= MAX_BOXES) continue;
      notes[h] = s;
      const g = this.shapes.get(h);
      if (g) shapes[h] = g;
    }
    const record: SizeRecord = { v: 1, path: this.path, fp: this.fp, at: this.clock.now(), notes, ...(Object.keys(shapes).length ? { shapes } : {}) };
    this.stored = record;
    void this.backing.write(record).catch(() => {});
  }
}

/** The kept sizes of every file this window has opened (one [FileSizes] per file). */
export class DeviceSizes {
  private readonly files = new Map<string, FileSizes>();
  /** [clock]: the time and a timer (src/obsidian/devicesizes.ts has the page's). */
  constructor(private readonly backing: SizeBacking, private readonly clock: Clock) {}

  /** [path]'s sizes: the same object for every screen that shows the file. */
  file(path: string): FileSizes {
    let f = this.files.get(path);
    if (f) this.files.delete(path); // asked for again: it becomes the newest
    else f = new FileSizes(path, this.backing, this.clock);
    this.files.set(path, f);
    // Past the limit the file asked for longest ago goes, after its new sizes are written (its record on the device stays, up to MAX_FILES there).
    if (this.files.size > KEPT_FILES) {
      const old = this.files.keys().next().value as string;
      this.files.get(old)!.write();
      this.files.delete(old);
    }
    return f;
  }

  /** The numbers of every file, added up (the speed report). */
  stats(): SizeStats {
    const t: SizeStats = { used: 0, measured: 0, wrong: 0, dropped: false };
    for (const f of this.files.values()) {
      const s = f.stats();
      t.used += s.used; t.measured += s.measured; t.wrong += s.wrong; t.dropped ||= s.dropped;
    }
    return t;
  }

  /** Writes the new sizes of every file now (the window is closing). */
  flush(): void {
    for (const f of this.files.values()) f.write();
  }
}
