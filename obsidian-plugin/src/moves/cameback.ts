// A file that Forma moved is at its old place again (docs/design/standalone-app.md §13 Syncthing, A3e): another device had
// not heard of the move yet and changed it there, so Syncthing brings it back beside the one that was moved. A space whose
// two files went apart is made one again at the new place. Where that is not certain both stay, and that is said: nothing
// but a file whose words are all in the other is ever taken away, and that one goes to the trash.
//
// What was moved in the last days is kept on this device. A file that comes to such a place is looked at only when nothing
// has come for a while: another device that moves it back sends the new file first, and a minute later that the other went.
// No page, no Obsidian, no timers.

import { readMap } from '../forma';
import { savesOf, syncOriginal } from '../store/saves';
import type { XmindDoc } from '../xmind';
import { type LinkFormat, Paths, relinkSheets } from './links';
import type { FoundFile } from './mover';
import { type Move, coming, dirOf, movedBy, nameOf, reversed } from './plan';

export interface CameBackHost {
  /** All files and folders, hidden ones too. [more]: there are more than that. */
  all(): Promise<{ items: FoundFile[]; more: boolean }>;
  readBytes(path: string): Promise<Uint8Array>;
  /** Somebody has the file at [path] open here. */
  open(path: string): boolean;
  /** The space at [from] is merged into the one at [into] and goes to the trash (MapStores.takeMoved, which says what came of it). [change]: its links, as they are to be there. */
  merge(from: string, into: string, change: (doc: XmindDoc) => void): Promise<'taken' | 'later' | 'cannot'>;
  format(): Promise<LinkFormat>;
  /** Runs [job] when no file is being moved (Mover.turn). */
  turn(job: () => Promise<void>): Promise<void>;
  /** Files that stay at both places. */
  stay(both: readonly Both[]): void;
  /** Where the moves are kept on this device. */
  kept: { get(): string | null; set(text: string): void };
  wait(ms: number): Promise<void>;
  now(): number;
}

/** The file [old] is at its old place again, and the one that was moved is at [now]. [same]: they are the same; null: too large to say. */
export interface Both { old: string; now: string; same: boolean | null }

/** A move, or a file that belongs where it is (put there on purpose, or told about already). */
type Kept = { at: number } & (Move | { own: string });
/** Where a file is that was moved away at [at], and the moves from that on. */
interface Gone { to: string; at: number; moves: Move[] }

/** How long a move is remembered. */
export const DAYS_KEPT = 30;
/** So many moves are remembered, the newest. */
export const MOVES_KEPT = 1000;
/** Nothing has come or changed for so long: another device has sent all it has (Syncthing sends that a file went up to a minute after the rest). */
export const QUIET_MS = 120_000;

/** Files larger than this are not read to see whether they are the same. */
const READ_MAX = 50_000_000;
/** A file that was just put somewhere may not be in what was read of the folder. */
const SEEN_MS = 60_000;
/** How long the words about a merge stay alone. */
const SAID_MS = 8000;

const DAY = 24 * 3600_000;
const isMap = (path: string): boolean => /\.forma$/i.test(path);
const isNote = (path: string): boolean => /\.md$/i.test(path);
const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Where [path] is after [moves], one after the other. */
const followed = (path: string, moves: readonly Move[]): string => moves.reduce((p, m) => movedBy(p, [m]), path);

/** Is [b] a version of the note [a], and not only another note of that name? A third of the lines of the shorter one are in the other. */
export function alike(a: string, b: string): boolean {
  const lines = (t: string): Set<string> => new Set(t.split('\n').map((l) => l.trim()).filter((l) => l !== '' && l !== '---'));
  const [few, many] = [lines(a), lines(b)].sort((x, y) => x.size - y.size);
  return few.size > 0 && [...few].filter((l) => many.has(l)).length * 3 >= few.size;
}

/**
 * What becomes of the space [old] at the place it was moved from, beside [now] at the new one; [after]: [now] was saved
 * since it was moved. 'merge': each has what the other has not, or only the old one went on. 'both': they are the same, one
 * is only an older version (a copy put there on purpose looks just so), it went on from what was saved at the new place (it
 * was moved back), or nothing says how they belong together. null: another space.
 */
export function judged(old: XmindDoc, now: XmindDoc, after: boolean): 'merge' | 'both' | null {
  const id = (d: XmindDoc): string | undefined => d.sheets[0]?.rootTopic?.id;
  if (id(old) === undefined || id(old) !== id(now)) return null;
  const a = savesOf(old), b = savesOf(now);
  if (a.length === 0 || b.length === 0 || b.includes(a[0]) || !a.some((s) => b.includes(s))) return 'both';
  return after && a.includes(b[0]) ? 'both' : 'merge';
}

export class CameBack {
  private log: Kept[];
  /** Every place something was moved from. */
  private left = new Set<string>();
  /** Files at such a place that are not looked at yet: as they were seen last, and since when. */
  private readonly waiting = new Map<string, { stamp: string; since: number }>();
  /** Files at such a place that are just there: the one that was moved is not at its new place any more. */
  private readonly alone = new Set<string>();
  private armed = false;
  private closed = false;

  constructor(private readonly host: CameBackHost) {
    let v: unknown = null;
    try { v = JSON.parse(host.kept.get() ?? '[]'); } catch { /* not readable: nothing is known */ }
    this.log = (Array.isArray(v) ? v as Kept[] : []).filter((k) => typeof k?.at === 'number' && ('own' in k ? typeof k.own === 'string' : typeof k.from === 'string' && typeof k.to === 'string'));
    this.thin();
  }

  private thin(): void {
    const since = this.host.now() - DAYS_KEPT * DAY;
    this.log = this.log.filter((k) => k.at >= since).slice(-MOVES_KEPT);
    this.left = new Set(this.log.flatMap((k) => ('own' in k ? [] : [k.from])));
  }

  private keep(k: Move | { own: string }): void {
    this.log.push({ ...k, at: this.host.now() });
    this.thin();
    this.store();
  }

  private store(): void {
    try { this.host.kept.set(JSON.stringify(this.log)); } catch { /* no room: known until the app closes */ }
  }

  /** [m] is done. [again]: it is the rest of a go that was cut off. */
  moved({ from, to, dir }: Move, again = false): void {
    // (After a crash a move is told again that was known already, and may have been followed by others.)
    if (again && this.log.some((k) => !('own' in k) && k.from === from && k.to === to)) return;
    this.alone.clear();
    this.keep({ from, to, dir });
  }

  /** Another folder is open now. */
  close(): void { this.closed = true; }

  /** The file or folder at [path] was put there on purpose. */
  own(path: string): void { if (this.mayBe(path) || [...this.left].some((p) => p.startsWith(`${path}/`))) this.keep({ own: path }); }

  /** Another program moved [from] to [to]: a file that was moved here before is followed there. */
  movedOn(from: string, to: string): void {
    if (this.log.some((k) => !('own' in k) && (k.to === from || from.startsWith(`${k.to}/`)))) this.moved({ from, to, dir: false });
  }

  /** Cheap, for every file there is: was something moved away from here, or from a folder it is in? */
  private mayBe(path: string): boolean {
    if (this.left.size === 0) return false;
    if (this.left.has(syncOriginal(path) ?? path)) return true;
    for (let d = dirOf(path); d !== ''; d = dirOf(d)) if (this.left.has(d)) return true;
    return false;
  }

  /**
   * Where the files are now that were moved away from the place of [file], and the moves since; the last one first (there can
   * have been one file after the other of that name). None when what is there belongs there. A conflict copy belongs to the
   * file whose name it has.
   */
  private gone(file: string): Gone[] {
    const path = syncOriginal(file) ?? file, out: Gone[] = [];
    const inIt = (dir: string): boolean => path === dir || path.startsWith(`${dir}/`);
    for (let i = this.log.length - 1; i >= 0; i--) {
      const k = this.log[i];
      if ('own' in k) { if (out.length === 0 && (inIt(k.own) || k.own === file)) break; continue; }
      if (k.from === path || (k.dir && path.startsWith(`${k.from}/`))) {
        const moves = this.log.slice(i).filter((m): m is Kept & Move => !('own' in m));
        out.push({ to: followed(path, moves), at: k.at, moves });
      } else if (out.length === 0 && inIt(k.to)) break; // (what is there was moved there since)
    }
    return out;
  }

  /** The folder was read: [items] are in it now. */
  look(items: readonly FoundFile[]): void {
    if (this.left.size === 0) return;
    this.tidy(items);
    const there = new Set<string>();
    for (const i of items) {
      if (i.dir || !this.mayBe(i.path) || i.path.split('/').some((p) => p.startsWith('.')) || coming(i.path) || this.alone.has(i.path) || this.gone(i.path).length === 0) continue;
      there.add(i.path);
      const stamp = `${i.mtime} ${i.size}`;
      if (this.waiting.get(i.path)?.stamp !== stamp) this.waiting.set(i.path, { stamp, since: this.host.now() });
    }
    for (const path of [...this.waiting.keys()]) if (!there.has(path)) this.waiting.delete(path);
    this.arm();
  }

  /** What is known of a file at an old place goes with it: the next one there is another. */
  private tidy(items: readonly FoundFile[]): void {
    if (this.alone.size === 0 && !this.log.some((k) => 'own' in k)) return;
    const all = new Set(items.map((i) => i.path)), old = this.host.now() - SEEN_MS;
    for (const p of [...this.alone]) if (!all.has(p)) this.alone.delete(p);
    const kept = this.log.filter((k) => !('own' in k) || all.has(k.own) || k.at > old);
    if (kept.length === this.log.length) return;
    this.log = kept;
    this.store();
  }

  private arm(): void {
    if (this.armed || this.closed || this.waiting.size === 0) return;
    this.armed = true;
    const last = Math.max(...[...this.waiting.values()].map((w) => w.since));
    void this.host.wait(Math.max(10_000, last + QUIET_MS - this.host.now()))
      .then(() => { this.armed = false; return this.host.turn(() => this.settle()); })
      .catch(() => {}) // (not readable just now: once more)
      .then(() => this.arm());
  }

  /** Looks at the files that came, when nothing more has come. */
  private async settle(): Promise<void> {
    if (this.closed) return;
    const { items, more } = await this.host.all();
    if (more) { this.waiting.clear(); return; }
    this.look(items);
    const files = new Map(items.filter((i) => !i.dir).map((i) => [i.path, i]));
    if ([...this.waiting.values()].some((w) => this.host.now() - w.since < QUIET_MS)) return;
    const both: Both[] = [];
    let merged = false;
    // (A file before its conflict copies: what they belong to is known then.)
    for (const path of [...this.waiting.keys()].sort((a, b) => Number(syncOriginal(a) !== null) - Number(syncOriginal(b) !== null))) {
      const from = this.gone(path);
      const being = (dir: string): boolean => items.some((i) => !i.dir && dirOf(i.path) === dir && coming(i.path));
      let what: 'taken' | 'later' | Both | null = null, any = false;
      if (from.length > 0 && (being(dirOf(path)) || from.some((w) => being(dirOf(w.to))) || this.host.open(path))) what = 'later';
      for (const where of from) {
        const now = files.get(where.to);
        if (what || !now || now.path === path) continue;
        any = true;
        // (One that cannot be read just now does not hold up the others.)
        what = await this.compared(files.get(path)!, now, where, files).catch(() => 'later' as const);
      }
      // (The folder may have been read once more meanwhile, without it.)
      if (what === 'later') { const w = this.waiting.get(path); if (w) w.since = this.host.now(); continue; }
      this.waiting.delete(path);
      if (what === 'taken') merged = true;
      else if (what) both.push(what);
      if (any && what !== 'taken') this.keep({ own: path });
      // The one at the new place went: another device put it back here, or deleted it there.
      else if (!any && from.length > 0) this.alone.add(path);
    }
    // (What the merge said is read first.)
    if (both.length > 0) { if (merged) void this.host.wait(SAID_MS).then(() => this.host.stay(both)); else this.host.stay(both); }
  }

  /** null: the two have nothing to do with each other. */
  private async compared({ path, size }: FoundFile, now: FoundFile, { to, at, moves }: Gone, files: ReadonlyMap<string, FoundFile>): Promise<'taken' | 'later' | Both | null> {
    const both = (same: boolean | null): Both => ({ old: path, now: to, same });
    if (!isMap(path) && !isNote(path) && (size !== now.size || size > READ_MAX)) return both(size === now.size ? null : false);
    const a = await this.host.readBytes(path), b = await this.host.readBytes(to);
    if (sameBytes(a, b)) return both(true);
    if (!isMap(path)) {
      const words = (x: Uint8Array): string => new TextDecoder().decode(x);
      return !isNote(path) || alike(words(a), words(b)) ? both(false) : null;
    }
    let old: XmindDoc, other: XmindDoc;
    try { old = readMap(a); other = readMap(b); } catch { return both(false); }
    const what = judged(old, other, now.mtime > at);
    if (what !== 'merge') return what && both(false);
    const format = await this.host.format(), back = reversed(moves);
    const there = [...files.keys()].filter((p) => p !== path), before = there.map((p) => followed(p, back));
    const r = {
      before: new Paths(before), after: new Paths(there), format,
      moves: there.flatMap((p, i): Move[] => (before[i] === p ? [] : [{ from: before[i], to: p, dir: false }])),
    };
    const done = await this.host.merge(path, to, (doc) => { relinkSheets(doc.sheets, path, to, r); });
    return done === 'cannot' ? both(false) : done;
  }
}

/** What is said of files that stay at both places. */
export function bothWords(both: readonly Both[]): string {
  const at = (p: string): string => (dirOf(p) === '' ? 'the top folder' : `"${dirOf(p)}"`);
  const after = 'Forma leaves both. If another device just moved it back, one of them goes by itself.';
  if (both.length === 1) {
    const [{ old, now, same }] = both;
    return `${nameOf(old)} is in ${at(old)} again, where it was before it was moved to ${dirOf(now) === dirOf(old) ? nameOf(now) : at(now)}. ${same === null ? '' : same ? 'The two are the same. ' : 'The two are not the same. '}${after}`;
  }
  const names = both.slice(0, 5).map((b) => b.old).join(', ');
  return `${both.length} files are again where they were before they were moved: ${names}${both.length > 5 ? ', …' : ''}. ${after.replace('it back', 'them back').replace('one of them goes', 'one of each goes')}`;
}
