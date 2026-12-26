// The save-id chain and the versions each device keeps (docs/design/file-sync.md §7, N5b). Every save of a .forma
// file writes a new random id into its forma.json in front of the ids before it ("saves", newest first, the last 100),
// and the device keeps the bytes of versions it wrote or read, by id (the newest few, and older ones thinned out by
// time, so a version both devices share is still there after many edits on one of them). When two versions must be merged,
// the newest id both chains share that this device still has is the version they both started from (the base).
// No page, no Obsidian, no timers (FS14).

import { strFromU8, strToU8 } from 'fflate';
import type { XmindDoc } from '../xmind';

/** How many ids a file carries (16 characters each). */
export const CHAIN = 100;
/** The newest versions of one map a device always keeps. */
export const KEEP_RECENT = 10;
/** Versions older than this go. */
export const KEEP_DAYS = 30;
/** All versions on the device together stay under this (the oldest go first). */
export const KEEP_BYTES = 50 * 1024 * 1024;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** What the device knows of a version it keeps. */
export interface VersionInfo {
  id: string;
  path: string;
  /** When it was kept (ms). */
  at: number;
  size: number;
  /** Read from the file, written elsewhere (the newest such one of a map is always kept: the other device has it). */
  outside: boolean;
}

/** The id of a note that a conflict copy was merged in starts so: the copy could not be taken away, so it is kept for good (it holds nothing). */
export const MERGED = 'merged:';

/** The id of a text of the .md at [path] ([seen]: its fingerprint). */
export const mdVersion = (path: string, seen: string): string => `md:${path}:${seen}`;
/** The id a version has once the file at [from] is at [to]: that of an .md names it, so that another file of the old name has its own. */
export const movedId = (id: string, from: string, to: string): string => (id.startsWith(`md:${from}:`) ? `md:${to}:${id.slice(from.length + 4)}` : id);

/**
 * The versions to drop after one of the map at [path] was kept: of that map, all but the newest KEEP_RECENT, the newest
 * from outside, the newest of each hour of the last two days and the newest of each day; of every map, those older than
 * KEEP_DAYS; then the oldest while all together are over KEEP_BYTES (never the newest of [path]).
 */
export function versionsToDrop(all: VersionInfo[], path: string, now: number): Set<string> {
  const drop = new Set<string>();
  const mine = all.filter((v) => v.path === path).sort((a, b) => b.at - a.at);
  // Never dropped for size: each map's newest version and newest one from outside (its likely merge bases).
  const guarded = new Set<string>();
  for (const p of new Set(all.map((v) => v.path))) {
    const of = all.filter((v) => v.path === p).sort((a, b) => b.at - a.at);
    if (of[0]) guarded.add(of[0].id);
    const out = of.find((v) => v.outside);
    if (out) guarded.add(out.id);
  }
  const keep = new Set(mine.slice(0, KEEP_RECENT).map((v) => v.id));
  const fromOutside = mine.find((v) => v.outside);
  if (fromOutside) keep.add(fromOutside.id);
  const buckets = new Set<string>();
  for (const v of mine) {
    const bucket = now - v.at < 2 * DAY ? `h${Math.floor(v.at / HOUR)}` : `d${Math.floor(v.at / DAY)}`;
    if (!buckets.has(bucket)) { buckets.add(bucket); keep.add(v.id); }
  }
  for (const v of mine) if (!keep.has(v.id) && !v.id.startsWith(MERGED)) drop.add(v.id);
  for (const v of all) if (now - v.at > KEEP_DAYS * DAY && !v.id.startsWith(MERGED)) drop.add(v.id);
  let total = all.filter((v) => !drop.has(v.id)).reduce((n, v) => n + v.size, 0);
  for (const v of all.filter((x) => !drop.has(x.id) && !guarded.has(x.id)).sort((a, b) => a.at - b.at)) {
    if (total <= KEEP_BYTES) break;
    drop.add(v.id);
    total -= v.size;
  }
  return drop;
}

/** The ids of the saves [doc] comes from, newest first ([] for an .xmind or a file from before N5b). */
export function savesOf(doc: XmindDoc): string[] {
  const raw = doc.entries['forma.json'];
  if (!raw) return [];
  try {
    const saves = (JSON.parse(strFromU8(raw)) as { saves?: unknown }).saves;
    return Array.isArray(saves) ? saves.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Sets the chain of [doc] (only a .forma has one: an .xmind is left alone). Every other field of forma.json stays. */
export function setSaves(doc: XmindDoc, saves: string[]): void {
  const raw = doc.entries['forma.json'];
  if (!raw) return;
  let info: Record<string, unknown>;
  try {
    info = JSON.parse(strFromU8(raw)) as Record<string, unknown>;
  } catch {
    return; // a damaged forma.json is not this code's to fix (readMap refuses such a file anyway)
  }
  info.saves = [...new Set(saves)].slice(0, CHAIN);
  doc.entries['forma.json'] = strToU8(JSON.stringify(info));
}

/**
 * Did the file on disk, with the chain [theirs], go its own way from the version with the chain [ours], which this device
 * last read or wrote there? Then what is only in [ours] would be gone if the file were just read in: some program or sync
 * put the file over it without having seen it.
 * Not so: it goes on from ours; or it is an older version of ours, put back on purpose. 'unknown': no save is in both.
 */
export function wentApart(ours: string[], theirs: string[]): boolean | 'unknown' {
  if (ours.length === 0 || theirs.length === 0) return 'unknown';
  if (theirs.includes(ours[0]) || ours.includes(theirs[0])) return false;
  return theirs.some((id) => ours.includes(id)) || 'unknown';
}

/** Both chains in one, newest first from each in turn, so either device still finds an id it has after a merge. */
export function joinChains(a: string[], b: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) for (const x of [a[i], b[i]]) if (x !== undefined && !out.includes(x)) out.push(x);
  return out.slice(0, CHAIN);
}

/** A new save id: random enough that two devices never pick the same one. */
export function newSaveId(): string {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}

/** The versions this device keeps (Obsidian: IndexedDB, outside the vault so Syncthing does not copy it). */
export interface Versions {
  get(id: string): Promise<Uint8Array | null>;
  /**
   * Keeps [bytes] as version [id] of the map at [path]; [outside]: read from the file, not written here. A version
   * already kept stays as it is (reading back our own write does not make it the other device's).
   */
  put(id: string, path: string, bytes: Uint8Array, outside?: boolean): Promise<void>;
  /** Version [id] was seen again: it is the newest one now. Whether there is one. */
  again(id: string): Promise<boolean>;
  /** The map at [from] (or a folder holding it) is at [to] now: its versions are counted (and thinned out) with it there. */
  move?(from: string, to: string): Promise<void>;
  /** The versions kept of the file at [path], oldest first; [outside] as it was put. */
  of(path: string): Promise<{ bytes: Uint8Array; outside: boolean }[]>;
}

/** Where a version kept for the map at [path] is after a move from [from] to [to] (a file, or a folder holding it); null when it did not move. */
export function movedPath(path: string, from: string, to: string): string | null {
  if (path === from) return to;
  return path.startsWith(`${from}/`) ? to + path.slice(from.length) : null;
}

/** Versions kept in memory only (tests, and the fallback when the device store cannot be opened). */
export class MemoryVersions implements Versions {
  private readonly kept = new Map<string, VersionInfo & { bytes: Uint8Array }>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  async get(id: string): Promise<Uint8Array | null> { return this.kept.get(id)?.bytes ?? null; }

  private last = 0;

  async put(id: string, path: string, bytes: Uint8Array, outside = false): Promise<void> {
    if (this.kept.has(id)) return; // a version never changes: kept once, with where it first came from
    this.last = Math.max(this.now(), this.last + 1); // two in the same millisecond still have an order
    this.kept.set(id, { id, path, at: this.last, size: bytes.length, outside, bytes });
    for (const x of versionsToDrop([...this.kept.values()], path, this.now())) this.kept.delete(x);
  }

  async again(id: string): Promise<boolean> {
    const v = this.kept.get(id);
    if (v) v.at = this.last = Math.max(this.now(), this.last + 1);
    return !!v;
  }

  async move(from: string, to: string): Promise<void> {
    for (const v of [...this.kept.values()]) {
      const moved = movedPath(v.path, from, to);
      if (moved === null) continue;
      this.kept.delete(v.id);
      v.id = movedId(v.id, v.path, moved);
      v.path = moved;
      this.kept.set(v.id, v);
    }
  }

  async of(path: string): Promise<{ bytes: Uint8Array; outside: boolean }[]> { return [...this.kept.values()].filter((v) => v.path === path).sort((a, b) => a.at - b.at); }

  /** The path a version is kept under (for tests). */
  pathOf(id: string): string | undefined { return this.kept.get(id)?.path; }

  get size(): number { return this.kept.size; }
}

/** Is [path] a conflict copy (Syncthing's, or Forma's own)? It opens read-only (FS16). */
export function isConflictCopy(path: string): boolean {
  return syncOriginal(path) !== null || FORMA_COPY.test(path);
}

const two = (n: number): string => String(n).padStart(2, '0');

/**
 * Where Forma puts its own conflict copy of the file at [path] (FS9, N5): beside it, "Life (conflict 2026-12-15 1312).forma";
 * [n] > 1 for a second copy made in the same minute.
 */
export function conflictPath(path: string, at: Date, n = 1): string {
  const dot = path.lastIndexOf('.');
  const stamp = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}${two(at.getMinutes())}`;
  return `${path.slice(0, dot)} (conflict ${stamp})${n > 1 ? ` ${n}` : ''}${path.slice(dot)}`;
}

const SYNC_COPY = /^(.*)\.sync-conflict-\d{8}-\d{6}-[A-Za-z0-9]+(\.[^./]+)$/;
const FORMA_COPY = / \(conflict \d{4}-\d{2}-\d{2} \d{4}\)( \d+)?\.[^./]+$/;

/**
 * The map a conflict copy belongs to: a Syncthing one ("Life.sync-conflict-….forma") or one Forma made when a merge
 * clashed ("Life (conflict 2026-12-19 1031).forma"); null for a file that is no conflict copy.
 */
export function conflictOriginal(path: string): string | null {
  const s = syncOriginal(path);
  if (s !== null) return s;
  const m = FORMA_COPY.exec(path);
  return m ? path.slice(0, m.index) + path.slice(path.lastIndexOf('.')) : null;
}

/** The map a Syncthing conflict copy belongs to ("Life.sync-conflict-20261215-131200-ABC1234.forma" -> "Life.forma"). */
export function syncOriginal(path: string): string | null {
  const m = SYNC_COPY.exec(path);
  return m ? m[1] + m[2] : null;
}
