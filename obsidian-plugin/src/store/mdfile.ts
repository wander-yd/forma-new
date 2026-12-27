// The .md files that open maps show (docs/design/embedded-markdown.md §7.3, EM2): one MdFile per path for the whole
// plugin, shared by every map that shows it, as MapStores has one store per map file. It reads the file, writes it only
// over what it read, reads back what it wrote (Obsidian can drop a write without a word just after typing in a tab),
// and merges by line when the file was changed elsewhere meanwhile. A conflict copy that Syncthing left beside it is merged
// in too (store/mdcopy.ts). The only place a shown .md is written (src/boundaries.test.ts). What the text looks like in the map is store/mapdocs.ts. No page, no Obsidian, no timers:
// how to wait is handed in.

import { type Files, inTurn } from '../core/files';
import type { Side } from './merge';
import { seenOf } from './fold';
import { mergeLines } from './linemerge';
import { nameOf } from './mapcopy';
import { type SeenText, mergeCopy } from './mdcopy';
import { MERGED, type Versions, conflictOriginal, conflictPath, mdVersion, movedPath, syncOriginal } from './saves';
import { copyNote, copyWaits } from './savewords';

/** A map that shows the file. */
export interface MdUser {
  /** The file's text is another one now (or it is gone, or back): changed outside, or by another map. */
  mdChanged(md: MdFile): void;
  /** The file was renamed or moved: [from] is [to] now (the same object, unless a file at the new place was known already). */
  mdMoved(from: MdFile, to: MdFile, path: string): void;
}

export interface MdOptions {
  now?: () => Date;
  /** Waits (ms) before a write that did not land is tried again. Left out: at once, and not again after the last of RETRY. */
  wait?: (ms: number) => Promise<void>;
  /** The texts this device has seen of the files: where a conflict copy and the file may have started from. Left out: none is known. */
  versions?: Versions;
  /** Something the person must know about the file at path. */
  tell?: (path: string, message: string) => void;
  /** Does an open map show the file at [path] (so it is no copy to be merged and taken away)? */
  shown?: (path: string) => boolean;
}

/** What a map wants the file to hold. */
export interface MdWrite {
  text: string;
  /** The file's text it was made from; null when that is not known. */
  base: string | null;
  /** When it was changed (ms): against the file's time, it says which side changed last. */
  at: number;
}

export type MdResult =
  /** The file holds the text (merged with what was changed elsewhere: MdFile.text says how). [copies]: where a side that lost a line is kept. */
  | { ok: true; copies: string[] }
  /** 'missing': there is no such file (it is never made again here). 'failed': it could not be written, or the write did not land. */
  | { ok: false; why: 'missing' | 'failed'; copies: string[]; /** It is tried again in a moment. */ soon?: boolean };

/**
 * How long to wait before each new try of a write that did not land: Obsidian's own save of a tab comes about 2 s after
 * the last letter. Nobody waits for them: the maps are told that it is time, and write again (till then the .forma has the text).
 */
export const RETRY = [300, 1000, 2000];
/** How often a file that changes under the write is merged again before giving up. */
const ROUNDS = 5;

/** After the last of them the same text is tried once in REST ms (a file can stay locked for long). */
const REST = 60_000;
/** How long (ms) the file is waited for that a conflict copy belongs to. */
const SOON = 120_000;
/**
 * It is tried too when something was done to the file, but only so often before REST counts for that as well: when
 * another program puts the old text back each time, our own tries are what tells us to try again.
 */
const TOUCHES = 3;

const BOM = '\uFEFF';
const bare = (s: string): string => (s.startsWith(BOM) ? s.slice(1) : s);
/** The same text (the mark some editors put at the start of a file is left out: not every way of reading gives it). */
const same = (a: string, b: string): boolean => a === b || bare(a) === bare(b);

/** A text that did not go in: how often it was tried, and when last (ms). */
interface Refused { text: string; times: number; at: number }

export class MdFile {
  /** The text as last read or written here; null: there is no such file; undefined: not read yet. */
  text: string | null | undefined = undefined;
  /** When the file was last changed, as far as known (ms). */
  at = 0;
  readonly users = new Set<MdUser>();
  /** For each map whose last write did not go in: it has words for the file. (Each its own: two maps would start each other's count again.) */
  private readonly refused = new Map<MdUser | null, Refused>();
  /** How often in a row the file was there and could not be read, and whether it is to be read again after a while. */
  private unread = 0;
  private looking = false;
  private tail: Promise<unknown> = Promise.resolve();
  /** The last texts kept in copies (the fingerprint of each), and where: a clash that is met again (the file cannot be written) makes no second copy. */
  private readonly copied = new Map<string, string>();
  /** The conflict copies merged in here (the fingerprint of each text, fold.ts seenOf): no map need wait for that text any more. */
  readonly met: string[] = [];
  /** The conflict copies beside the file were looked for, and none waits to be merged in. */
  private searched = false;
  /** Only a link in it is changed: no map shows it, so the copies beside it are left for the person. */
  quiet = false;
  /** The names the file had while a map showed it. */
  readonly names: string[] = [];
  /** How often in a row one could not be merged in. */
  private stuck = 0;
  /** It is tried again after a while (once, however many copies there are and whatever is done to the file meanwhile). */
  private waiting = false;
  /** The copies of which it was said that they cannot be merged in, since the file cannot be written. */
  private readonly saidOf = new Set<string>();
  /** Since when a copy is there that is newer than the file (ms). */
  private readonly since = new Map<string, number>();
  /** The last text kept as a version of the file, and the work of keeping them. */
  private last: string | null = null;
  private keeping: Promise<unknown> = Promise.resolve();

  constructor(private readonly files: Files, public path: string, private readonly options: MdOptions = {}) {}

  /**
   * Looks at the file: the maps that show it are told when its text is another one than before. [touched]: something was
   * done to it, so a map that could not write into it is told too (it tries again, see resting).
   */
  read(touched = false): Promise<void> {
    return this.queue(async () => {
      const before = this.text;
      if ((await this.look()) === undefined) this.lookAgain();
      else this.unread = 0;
      if (typeof this.text === 'string' && !this.searched && !this.quiet) await this.search();
      if (this.text !== before || (touched && [...this.refused.values()].some((r) => !this.resting(r)))) this.tell(null);
    });
  }

  /** Makes the file hold [w], merged with what was changed there since. [by]: the map that writes (it is not told). */
  write(w: MdWrite, by: MdUser | null = null): Promise<MdResult> {
    return this.queue(async () => {
      const last = this.refused.get(by), tried = last?.text === w.text ? last : null;
      if (tried && this.resting(tried)) return { ok: false, why: 'failed', copies: [] };
      const before = this.text;
      const r = await this.merged(w);
      if (this.text !== before) this.tell(by);
      if (r.ok || r.why === 'missing') { this.refused.delete(by); return r; }
      const times = (tried?.times ?? 0) + 1;
      const refused = { text: w.text, times, at: this.time() };
      this.refused.set(by, refused);
      this.later(refused, by);
      return { ...r, soon: times <= RETRY.length };
    });
  }

  /** Looks for the conflict copies that came while no map showed the file, or that could not be merged in: each is, next. */
  private async search(): Promise<void> {
    this.searched = true;
    // (A copy that came before the file was renamed here still has the old name.)
    for (const path of new Set([this.path, ...this.names])) {
      if (path !== this.path && (await this.files.exists(path).catch(() => true))) continue; // another file has that name now
      const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      const beside = (await this.files.list?.(dir).catch(() => [])) ?? [];
      for (const p of beside.filter((x) => syncOriginal(x) === path).sort()) void this.takeIn(p);
    }
  }

  /**
   * Syncthing left the text of another device at [copy], beside the file (two devices had written it): what it has is
   * merged into the file, and it goes to the trash. Where both changed the same line, or words of either one are not in the
   * merged text, that is said, and that whole text is kept under a name of Forma's own, which no device merges again.
   * Nothing is taken away before it is kept.
   */
  takeIn(copy: string): Promise<void> {
    return this.queue(async () => {
      if (this.users.size === 0 || this.quiet || this.options.shown?.(copy)) return;
      const before = this.text;
      const done = await this.mergeIn(copy);
      if (this.text !== before || done) this.tell(null);
      if (done) { this.stuck = 0; return; }
      // The file is not there for a moment (Syncthing renames it before the other one comes), or it is locked: later.
      this.searched = false;
      const { wait } = this.options;
      if (this.waiting || !wait) return;
      this.waiting = true;
      void wait(RETRY[this.stuck++] ?? REST).then(() => { this.waiting = false; if (!this.searched && this.users.size > 0) void this.read(); });
    });
  }

  /** Whether the copy needs nothing more. */
  private async mergeIn(copy: string): Promise<boolean> {
    let theirs: string;
    try {
      theirs = bare(await this.files.read(copy));
    } catch {
      return !(await this.files.exists(copy).catch(() => true)); // gone: another device merged it, or the person took it away
    }
    // One that was merged in and could not be taken away is not merged again: a line deleted since would come back. (Its name has the second and the device; the folder may be another by now.)
    const { versions } = this.options, id = `${MERGED}${nameOf(copy)}:${seenOf(theirs)}`;
    if (versions && (await versions.get(id).catch(() => null))) { await this.away(copy); return true; }
    if (await this.early(copy)) return false;
    for (let round = 0; round < ROUNDS; round++) {
      const disk = await this.look();
      if (typeof disk !== 'string') return false;
      const r = mergeCopy(await this.kept(), bare(disk), theirs);
      const kept: { mine?: string; theirs?: string } = {};
      try {
        if (r.lost.file.length > 0) kept.mine = await this.copyAt(disk);
        if (r.clash || r.lost.copy.length > 0) kept.theirs = await this.copyAt(theirs);
      } catch {
        return false; // no copy, no write: both texts stay where they are
      }
      if (!same(r.text, disk)) {
        const put = await this.put(r.text, disk);
        if (put === 'failed') {
          if (this.stuck >= RETRY.length && !this.saidOf.has(copy)) { this.saidOf.add(copy); this.options.tell?.(this.path, copyWaits(nameOf(copy), nameOf(this.path))); }
          return false;
        }
        if (put === 'changed') continue; // merged with what is there now
        this.text = r.text;
        this.at = (await this.files.modified?.(this.path).catch(() => null)) ?? this.at;
        this.keep(false);
      }
      this.met.push(seenOf(theirs));
      const gone = await this.away(copy);
      if (!gone) await versions?.put(id, copy, new Uint8Array(0)).catch(() => {});
      this.options.tell?.(this.path, copyNote(nameOf(copy), nameOf(this.path), r, kept, gone));
      return true;
    }
    return false;
  }

  /**
   * Has [copy] come to a device that did not write the file, before the file itself has? Syncthing makes the older text the copy, so a file
   * that is older than its copy is still to be replaced. It is waited for, but not for ever: not every device keeps the times of files.
   */
  private async early(copy: string): Promise<boolean> {
    const { files, options } = this;
    if (!options.wait || !files.modified) return false;
    const [at, its] = await Promise.all([files.modified(this.path), files.modified(copy)]).catch(() => [null, null]);
    if (at === null || its === null || at >= its) return false;
    const since = this.since.get(copy) ?? this.time();
    this.since.set(copy, since);
    return this.time() - since < SOON;
  }

  /** Moves [copy] to the trash: whether it is gone (not every way of deleting says when it did not work). */
  private async away(copy: string): Promise<boolean> {
    await this.files.trash?.(copy).catch(() => {});
    return !(await this.files.exists(copy).catch(() => true));
  }

  /** The texts this device has seen of the file, oldest first. */
  private async kept(): Promise<SeenText[]> {
    await this.keeping;
    const all = (await this.options.versions?.of(this.path).catch(() => [])) ?? [];
    return all.map(({ bytes, outside }) => ({ text: new TextDecoder().decode(bytes), outside })); // (which takes the mark at the start away)
  }

  /** The text of now is kept as a version of the file on this device; [outside]: it was read there (one written here before stays as it was kept). */
  private keep(outside: boolean): void {
    const { path, text, options: { versions } } = this;
    if (!versions || typeof text !== 'string' || text === this.last) return;
    this.last = text;
    const id = mdVersion(path, seenOf(bare(text)));
    this.keeping = this.keeping.then(async () => { if (!(await versions.again(id))) await versions.put(id, path, new TextEncoder().encode(text), outside); }).catch(() => {}); // (one that is not kept only makes a merge cruder)
  }

  /** Another program has the file for a moment: it is read after a while, since nothing else says when it can be. */
  private lookAgain(): void {
    const { wait } = this.options;
    if (this.looking || !wait) return; // (others may ask for it meanwhile, many times: those are no tries)
    this.looking = true;
    void wait(RETRY[this.unread++] ?? REST).then(() => {
      this.looking = false;
      if (this.unread > 0 && this.users.size > 0) void this.read();
    });
  }

  /** The maps are told to write again after a while, unless something else was written meanwhile. */
  private later(r: Refused, by: MdUser | null): void {
    const { wait } = this.options;
    const ms = RETRY[r.times - 1];
    if (wait) void wait(ms ?? REST).then(() => { if (this.refused.get(by) === r && (!by || this.users.has(by))) void this.read(true); });
    else if (ms !== undefined) void this.read(true);
  }

  /** Keeps [text] in a copy beside the file; the copy's path, or null when a copy made before has it. */
  keepCopy(text: string): Promise<string | null> { return this.queue(() => this.copy(text)); } // (two maps never take the same name)

  private async copy(text: string): Promise<string | null> {
    const before = this.copied.get(seenOf(text));
    return before !== undefined && (await this.files.exists(before)) ? null : this.newCopy(text);
  }

  /** The same, and where it is, also when it was made before, by another session too (the file could not be written then). */
  private async copyAt(text: string): Promise<string> {
    if (!this.copied.has(seenOf(text))) {
      const dir = this.path.includes('/') ? this.path.slice(0, this.path.lastIndexOf('/')) : '';
      for (const p of (await this.files.list?.(dir).catch(() => [])) ?? []) {
        if (conflictOriginal(p) !== this.path || syncOriginal(p) !== null) continue;
        const its = await this.files.read(p).catch(() => null);
        if (its !== null && same(its, text)) { this.copied.set(seenOf(text), p); return p; }
      }
    }
    return (await this.copy(text)) ?? this.copied.get(seenOf(text))!;
  }

  private async newCopy(text: string): Promise<string> {
    const at = this.options.now?.() ?? new Date();
    for (let n = 1; ; n++) {
      const p = conflictPath(this.path, at, n);
      if (!(await inTurn(this.files, p, async () => {
        if (await this.files.exists(p)) return false;
        await this.files.writeBytes(p, new TextEncoder().encode(text));
        return true;
      }))) continue;
      this.copied.set(seenOf(text), p);
      if (this.copied.size > 500) this.copied.delete(this.copied.keys().next().value!);
      return p;
    }
  }

  /** The file is gone (the vault says so). */
  gone(): void {
    void this.queue(async () => {
      if (this.text === null) return;
      this.text = null;
      this.tell(null);
    });
  }

  /** Resolves once everything asked for so far is done. */
  idle(): Promise<unknown> { return this.tail; }

  /** Jobs not finished. */
  pending = 0;
  private queue<T>(job: () => Promise<T>): Promise<T> {
    this.pending++;
    const run = this.tail.then(job).finally(() => { this.pending--; });
    this.tail = run.catch(() => {});
    return run;
  }

  private time(): number { return (this.options.now?.() ?? new Date()).getTime(); }

  /** [user] does not show the file any more. */
  forget(user: MdUser): void { this.refused.delete(user); }

  private resting(r: Refused): boolean {
    return r.times > RETRY.length + TOUCHES && this.time() - r.at < REST - 1000;
  }

  private tell(but: MdUser | null): void {
    for (const u of [...this.users]) if (u !== but) u.mdChanged(this);
  }

  /**
   * The text on disk now, or null when there is none. A file that is there and cannot be read (another program has it for
   * a moment) is left as it was known: undefined.
   */
  private async look(): Promise<string | null | undefined> {
    try {
      const now = await this.files.read(this.path);
      // (The same words with or without the mark in front are no change.)
      this.text = typeof this.text === 'string' && same(this.text, now) ? this.text : now;
    } catch {
      if (await this.files.exists(this.path).catch(() => true)) return undefined;
      this.text = null;
      this.searched = false; // (a copy may be what is left of it for a moment)
    }
    this.keep(true);
    if (this.text !== null) this.at = (await this.files.modified?.(this.path).catch(() => null)) ?? 0;
    return this.text;
  }

  private async merged(w: MdWrite): Promise<MdResult> {
    const copies: string[] = [];
    let { text: mine, base } = w;
    let disk = await this.look();
    for (let round = 0; round < ROUNDS; round++) {
      if (disk === null) return { ok: false, why: 'missing', copies };
      if (disk === undefined) return { ok: false, why: 'failed', copies };
      const later: Side = w.at >= this.at ? 'mine' : 'theirs';
      const r = mergeLines(base, mine, disk, later);
      // Kept before anything is written over it.
      let copy: string | null = null;
      try {
        if (r.lost) copy = await this.copy(r.lost === 'mine' ? mine : disk);
      } catch {
        return { ok: false, why: 'failed', copies }; // no copy, no write: both texts stay where they are
      }
      if (copy !== null) copies.push(copy);
      if (same(r.text, disk)) return { ok: true, copies };
      const now = await this.put(r.text, disk);
      if (now === 'landed') {
        this.text = r.text;
        this.keep(false);
        this.at = (await this.files.modified?.(this.path).catch(() => null)) ?? this.at;
        return { ok: true, copies };
      }
      if (now === 'failed') return { ok: false, why: 'failed', copies };
      // Changed under the write: what was to be written, made from what was read, is merged with what is there now.
      base = disk;
      mine = r.text;
      disk = await this.look();
    }
    return { ok: false, why: 'failed', copies };
  }

  /**
   * Writes [text] over [disk] and reads it back. 'changed': the file holds neither (someone else wrote it); nothing of
   * that was written over. In one turn, so that no other program on this computer writes in between.
   */
  private put(text: string, disk: string): Promise<'landed' | 'changed' | 'failed'> { return inTurn(this.files, this.path, () => this.putNow(text, disk)); }

  private async putNow(text: string, disk: string): Promise<'landed' | 'changed' | 'failed'> {
    let other = false;
    try {
      await this.process((now) => {
        other = !same(now, disk) && !same(now, text);
        if (other || same(now, text)) return now;
        return now.startsWith(BOM) && !text.startsWith(BOM) ? BOM + text : text;
      });
    } catch {
      // looked at below: gone, locked by another program for a moment, or written after all
    }
    if (other) return 'changed';
    let back: string;
    try {
      back = await this.files.read(this.path);
    } catch {
      return 'changed'; // gone: the next look says so
    }
    if (same(back, text)) return 'landed';
    return same(back, disk) ? 'failed' : 'changed';
  }

  private async process(change: (now: string) => string): Promise<void> {
    if (this.files.process) { await this.files.process(this.path, change); return; }
    const now = await this.files.read(this.path);
    const next = change(now);
    if (next !== now) await this.files.write(this.path, next);
  }
}

/** Every .md that an open map shows, by path. */
export class MdFiles {
  private readonly byPath = new Map<string, MdFile>();
  private readonly options: MdOptions;
  /** Where files went that were renamed while a map showed them: an undo step may still have the old name. */
  private readonly went = new Map<string, string>();

  constructor(private readonly files: Files, options: MdOptions = {}) { this.options = { ...options, shown: (p) => this.byPath.has(p) }; }

  /** The file at [path], for [user]; every call is matched by one close (asking again gives the same one). */
  open(path: string, user: MdUser): MdFile {
    let md = this.byPath.get(path);
    if (!md) this.byPath.set(path, (md = new MdFile(this.files, path, this.options)));
    md.quiet = false;
    md.users.add(user);
    return md;
  }

  close(md: MdFile, user: MdUser): void {
    md.users.delete(user);
    md.forget(user);
    const drop = (): void => { if (md.users.size === 0 && this.byPath.get(md.path) === md) this.byPath.delete(md.path); };
    // (While something is done to the file it is held: a map that opens it now goes behind that in the same queue.)
    const rest = (): void => { if (md.pending === 0) drop(); else void md.idle().then(rest); };
    rest();
  }

  /** Where the file once at [path] is now, when it was renamed while a map showed it; [path] itself otherwise. */
  now(path: string): string {
    const seen = new Set<string>();
    for (let p = path; ; ) {
      const next = this.went.get(p);
      if (next === undefined || seen.has(p) || this.byPath.has(p)) return p;
      seen.add(p);
      p = next;
    }
  }

  /** The vault says the file at [path] changed or was made. Whether a map shows it, or the file it is a conflict copy of. */
  changed(path: string): boolean {
    this.went.delete(path); // a file is there (again): that name means this one
    const md = this.byPath.get(path);
    if (md) void md.read(true);
    const original = md ? null : syncOriginal(path), of = original === null ? undefined : this.byPath.get(this.now(original));
    if (of) void of.takeIn(path);
    return !!md || !!of;
  }

  /** The file (or a folder holding it) was deleted. */
  deleted(path: string): void {
    for (const md of [...this.byPath.values()]) if (movedPath(md.path, path, path) !== null) md.gone();
  }

  /** The file (or a folder holding it) moved: the maps that show it follow. */
  renamed(from: string, to: string): void {
    for (const md of [...this.byPath.values()]) {
      const path = movedPath(md.path, from, to);
      if (path === null || path === md.path) continue;
      const old = md.path;
      this.byPath.delete(old);
      this.went.set(old, path);
      this.went.delete(path);
      void this.options.versions?.move?.(old, path).catch(() => {});
      const there = this.byPath.get(path);
      (there ?? md).names.push(old);
      if (!there) { md.path = path; this.byPath.set(path, md); }
      for (const u of [...md.users]) u.mdMoved(md, there ?? md, old);
    }
    void this.byPath.get(to)?.read(); // a map waited for a file of this name, or it took the place of the one there
  }

  /** The files held now that are at [path], or in the folder [path]. */
  at(path: string): string[] { return [...this.byPath.keys()].filter((p) => movedPath(p, path, path) !== null); }

  /**
   * [change] made in the text of the file at [path], whoever shows it: false when it could not be. Only what [change] does
   * is written over what the file has at that moment.
   */
  async change(path: string, change: (text: string) => string, now: () => number): Promise<boolean> {
    const user: MdUser = { mdChanged: () => {}, mdMoved: () => {} };
    const shown = this.byPath.has(path), md = this.open(path, user);
    md.quiet = !shown;
    try {
      await md.read();
      const { text } = md;
      if (typeof text !== 'string') return false;
      const next = change(text);
      return next === text || (await md.write({ text: next, base: text, at: now() }, user)).ok;
    } finally {
      this.close(md, user);
    }
  }

  /** Resolves once everything asked for so far is done. */
  async idle(): Promise<void> { await Promise.all([...this.byPath.values()].map((m) => m.idle())); }

  /** Is something asked for not finished? */
  get busy(): boolean { return [...this.byPath.values()].some((m) => m.pending > 0); }

  /** How many files are held now (for tests). */
  get size(): number { return this.byPath.size; }
}
