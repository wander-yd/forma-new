// Moves and renames files and folders, and what leads to them follows (docs/design/standalone-app.md §13, A3b): the app's
// file list, its page list and a page that is renamed with its title all come here. One go after the other.
//
// A go is written down on this device before its first file moves, and forgotten when the last link is written: after a
// crash, or the power cut, the next start does the rest (resume). A group that cannot be moved (moves/plan.ts) is put back
// and told; the others go. The last go can be taken back (undo): the files go back, and of the texts only the links that
// were changed, so what was typed since stays.
// No page, no timers: the files, the open maps and what is asked of the person are handed in.

import { readMap } from '../forma';
import { isConflictCopy } from '../store/saves';
import { COPY_FOLDER, inFolder } from '../search/folder';
import type { RawSheet } from '../xmind';
import { type Changed, type LinkFormat, Paths, type Relink, type Said, concerned, linkWords, relinkSheets, relinkText, sheetWords } from './links';
import { type Found, type Group, type Move, type Refused, movedBy, nameOf, reversed } from './plan';

export interface FoundFile extends Found { mtime: number; size: number }

/** What the person is asked before files move: how many files have links to be changed, and how many others name them by their path. */
export interface Ask {
  /** Files (notes and spaces) whose links would be changed. */
  links: number;
  /** Bookmarks, canvases and bases of Obsidian that name a file that moves: they are not changed. */
  others: string[];
  /** Obsidian's setting "Automatically update internal links" is off. */
  off: boolean;
}

export interface MoverHost {
  /** All files and folders, hidden ones too. [more]: there are more than that. */
  all(): Promise<{ items: FoundFile[]; more: boolean }>;
  read(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  exists(path: string): Promise<boolean>;
  /** On the disk, never over anything. */
  rename(from: string, to: string): Promise<void>;
  /** Runs [work] in turn with whoever writes the files at [paths]. */
  hold<T>(path: string, work: () => Promise<T>): Promise<T>;
  /** The open maps and shown notes at a path or in a folder (MapStores.openAt). */
  openAt(path: string): string[];
  /** Every save under way is done. */
  settled(): Promise<void>;
  /** [m] is done: whoever knows files by their path is told. */
  moved(m: Move): void;
  followMap(path: string, moves: readonly Move[], change: (sheets: RawSheet[]) => boolean): Promise<boolean>;
  followNote(path: string, change: (text: string) => string): Promise<boolean>;
  /** Obsidian's settings for this folder; [updates] null: it has none (no vault). */
  rules(): Promise<{ format: LinkFormat; updates: boolean | null }>;
  /** 'links': with the links; 'files': the files only; null: nothing. */
  ask(q: Ask): Promise<'links' | 'files' | null>;
  /** Where a go is written down on this device. set() throws when it cannot be kept. */
  journal: { get(): string | null; set(text: string | null): void };
  wait(ms: number): Promise<void>;
  /** The links that follow a rename of Forma's own (renamed) are done, or could not be. */
  followed(done: Pick<Done, 'links' | 'failed' | 'unchanged'>): void;
}

/** What came of a go. */
export interface Done {
  moved: Move[];
  /** What stayed, and why. */
  left: Refused[];
  /** Files whose links were changed. */
  links: number;
  /** Files whose links could not be changed. */
  failed: string[];
  /** How many files have links that were left as they are, because the person, or Obsidian's setting, said so. */
  unchanged: number;
}

interface Journal {
  v: 1;
  groups: Group[];
  links: boolean;
  format: LinkFormat;
  /** Taking back: what the go before changed in the links, by file (where it is after this one). */
  back?: [string, Changed][];
}

/** More files than this are told before their links are changed. */
export const MANY = 20;
/** A note that Obsidian has open too can be written over by it just after: it is looked at again after these times (ms). */
export const AGAIN = [2500, 6000];
/** So many files are read at once. */
const ABREAST = 8;

const extOf = (path: string): string => { const n = nameOf(path); return n.lastIndexOf('.') > 0 ? n.slice(n.lastIndexOf('.') + 1).toLowerCase() : ''; };
const hidden = (path: string): boolean => path.split('/').some((p) => p.startsWith('.'));
const isMap = (path: string): boolean => extOf(path) === 'forma';
/** The notes and spaces whose links follow. (The search copies are written anew; a conflict copy is what another device has.) */
const hasLinks = (path: string): boolean => (extOf(path) === 'md' || isMap(path)) && !hidden(path) && !inFolder(COPY_FOLDER, path) && !isConflictCopy(path);

export class Mover {
  private tail: Promise<unknown> = Promise.resolve();
  /** What the files say that were read before, while they stay as they were. */
  private readonly said = new Map<string, { mtime: number; size: number; said: Said }>();
  /** The last go, to be taken back. */
  private last: { moves: Move[]; changed: Map<string, Changed> } | null = null;
  /** The notes just written are looked at again; the next go does not wait for that but does it at once. */
  private again: (() => Promise<void>) | null = null;
  /** Renames made by Forma itself, whose links are still to follow. */
  private waiting: Move[] = [];

  constructor(private readonly host: MoverHost) {}

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => { await this.again?.(); return job(); });
    this.tail = run.catch(() => {});
    return run;
  }

  /** Resolves when everything asked for so far is done (but for the second look at the notes). */
  idle(): Promise<unknown> { return this.tail; }

  /** Is there a go that can be taken back? */
  get canUndo(): boolean { return this.last !== null; }

  /** Moves [groups]; null: the person said no. What cannot be moved is told in the answer. */
  move(groups: readonly Group[]): Promise<Done | null> {
    return this.queue(async () => {
      if (groups.length === 0) return { moved: [], left: [], links: 0, failed: [], unchanged: 0 };
      const { items, more } = await this.host.all();
      if (more) throw new Error('There are too many files here to see which links lead to these');
      const { format, updates } = await this.host.rules();
      const moves = groups.flat(), r = this.relink(items, moves, format);
      await this.host.settled();
      const links = (await this.touched(items, r)).filter((t) => t.what === 'links').length;
      const others = await this.named(items, moves);
      let answer: 'links' | 'files' | null = 'links';
      if (others.length > 0 || links > MANY || (links > 0 && updates === false)) answer = await this.host.ask({ links, others, off: updates === false });
      return answer === null ? null : this.go({ v: 1, groups: groups.map((g) => [...g]), links: answer === 'links', format });
    });
  }

  /**
   * A file that Forma itself just gave another name (a page whose title changed, a page moved in the page list), at once:
   * whoever renamed it may be a save that is waited for otherwise. Its links follow behind that. It is not taken back here.
   */
  async renamed(from: string, to: string): Promise<void> {
    await this.host.hold(from, async () => {
      await this.host.rename(from, to);
      this.host.moved({ from, to, dir: false });
    });
    this.last = null; // (it may be about the same file)
    this.waiting.push({ from, to, dir: false });
    if (this.waiting.length === 1) void this.queue(async () => {
      await this.host.settled();
      // (Several names one after the other are one move, from the first to the last.)
      const moves: Move[] = [];
      for (const m of this.waiting.splice(0)) {
        const before = moves.find((x) => x.to === m.from);
        if (before) before.to = m.to; else moves.push({ ...m });
      }
      const { format, updates } = await this.host.rules(), real = moves.filter((m) => m.from !== m.to);
      // (Obsidian's setting is off, and nobody is asked for a title that was typed: the links stay, and that is said.)
      const done = await this.follow({ v: 1, groups: [real], links: updates !== false, format }, real);
      this.last = null;
      this.host.followed(done);
    }).catch(() => {});
  }

  /** Takes the last go back, as far as nothing was done to its files since; null when there is none. */
  undo(): Promise<Done | null> {
    return this.queue(async () => {
      const last = this.last;
      this.last = null;
      if (!last) return null;
      const { format } = await this.host.rules();
      await this.host.settled();
      const back = reversed(last.moves);
      const done = await this.go({ v: 1, groups: back.map((m) => [m]), links: true, format, back: [...last.changed].map(([path, c]) => [movedBy(path, back), c]) });
      this.last = null; // (it is not done again)
      return done;
    });
  }

  /** The rest of a go that was cut off, as the app starts; null when there was none. */
  resume(): Promise<Done | null> {
    return this.queue(async () => {
      let j: Journal;
      try {
        const v = JSON.parse(this.host.journal.get() ?? 'null') as Journal | null;
        if (v?.v !== 1 || !Array.isArray(v.groups)) return null;
        j = v;
      } catch {
        return null;
      }
      const done = await this.go(j, true);
      this.last = null;
      return done;
    });
  }

  // ------------------------------------------------------------ one go

  private relink(items: readonly Found[], moves: readonly Move[], format: LinkFormat): Relink {
    const files = items.filter((i) => !i.dir && !hidden(i.path) && !inFolder(COPY_FOLDER, i.path)).map((i) => i.path);
    return { before: new Paths(files), after: new Paths(files.map((f) => movedBy(f, moves))), moves, format };
  }

  private async go(j: Journal, again = false): Promise<Done> {
    try {
      this.host.journal.set(JSON.stringify(j));
    } catch {
      throw new Error('This device has no room to note down what is moved, so nothing was moved');
    }
    const moved: Move[] = [], left: Refused[] = [];
    for (const group of j.groups) {
      const done: Move[] = [];
      try {
        for (const m of group) { await this.one(m, again); done.push(m); }
        moved.push(...done);
      } catch (e) {
        left.push({ path: group[done.length].from, why: (e as Error).message });
        for (const m of reversed(done)) {
          // (One that cannot go back stays where it is now: its links follow it there.)
          try { await this.one(m); } catch { moved.push({ from: m.to, to: m.from, dir: m.dir }); }
        }
      }
    }
    return { moved, left, ...(await this.follow(j, moved)) };
  }

  /** One file or folder, and whoever knows it by its path. [again]: a go that was cut off, of which it may be done already. */
  private async one(m: Move, again = false): Promise<void> {
    const { host } = this;
    if (again && !(await host.exists(m.from)) && (await host.exists(m.to))) { host.moved(m); return; }
    // No save of an open map or note comes between the disk's rename and theirs: it would make the old file again.
    const held = [...new Set([m.from, ...host.openAt(m.from)])];
    const work = async (): Promise<void> => { await host.rename(m.from, m.to); host.moved(m); };
    await held.reduceRight<() => Promise<void>>((inner, path) => () => host.hold(path, inner), work)();
  }

  /** The links follow [moves], which are done; then the go is over. */
  private async follow(j: Journal, moves: readonly Move[]): Promise<Omit<Done, 'moved' | 'left'>> {
    const { host } = this;
    const failed: string[] = [], notes: { path: string; change: (text: string) => string }[] = [];
    const changed = new Map<string, Changed>();
    let links = 0, unchanged = 0;
    if (moves.length > 0) {
      const now = (await host.all()).items, back = reversed(moves);
      const items = now.map((i) => ({ ...i, path: movedBy(i.path, back) }));
      const r = this.relink(items, moves, j.format), was = new Map(j.back ?? []);
      const touched = await this.touched(items, r, was, moves);
      if (!j.links) unchanged = touched.filter((t) => t.what === 'links').length;
      await this.each(touched.filter((t) => j.links || t.what === 'docs' || isMap(t.path)), async ({ path: old, what }) => {
        const path = movedBy(old, moves), mine: Changed = [];
        const rules = j.links ? r : { ...r, before: new Paths([]) }; // (without the links: only where the shown notes are)
        const ok = await (isMap(path)
          ? host.followMap(path, moves, (sheets) => relinkSheets(sheets, old, path, rules, mine, was.get(path)))
          : host.followNote(path, (text) => relinkText(text, old, path, rules, mine, was.get(path)))).catch(() => false);
        if (!ok) { failed.push(path); return; }
        if (what === 'links' && j.links) links++;
        if (mine.length > 0) changed.set(path, mine);
        if (!isMap(path)) notes.push({ path, change: (text) => relinkText(text, old, path, rules, [], was.get(path)) });
      });
    }
    host.journal.set(null);
    this.last = moves.length > 0 ? { moves: [...moves], changed } : null;
    if (notes.length > 0) void this.lookAgain(notes);
    return { links, failed, unchanged };
  }

  /**
   * Obsidian's editor takes no turns (docs/design/file-sync.md §12): what it had not saved yet when the note was written
   * here may go over it. The links are then changed again in what the note has by now. A new go does this at once.
   */
  private async lookAgain(notes: { path: string; change: (text: string) => string }[]): Promise<void> {
    let running: Promise<unknown> = Promise.resolve();
    const look = (): Promise<unknown> => (running = running.then(() => this.each(notes, async (n) => { await this.host.followNote(n.path, n.change).catch(() => false); })));
    let over = false;
    const early = async (): Promise<void> => { over = true; this.again = null; await look(); };
    this.again = early;
    let waited = 0;
    for (const at of AGAIN) {
      await this.host.wait(at - waited);
      waited = at;
      if (over) return;
      await look();
    }
    if (this.again === early) this.again = null;
  }

  // ------------------------------------------------------------ which files

  /** The notes and spaces whose text has to change for [r], by the path before the moves; [moves]: they are done, the files are read where they are now. */
  private async touched(items: readonly FoundFile[], r: Relink, back?: ReadonlyMap<string, Changed>, moves: readonly Move[] = []): Promise<{ path: string; what: 'links' | 'docs' }[]> {
    const out: { path: string; what: 'links' | 'docs' }[] = [];
    const files = items.filter((i) => !i.dir && hasLinks(i.path));
    await this.each(files, async (i) => {
      const at = movedBy(i.path, moves), what = concerned(await this.saidBy(at, i), i.path, r) ?? (back?.has(movedBy(i.path, r.moves)) ? 'links' : null);
      if (what) out.push({ path: i.path, what });
    });
    return out.sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  private async saidBy(path: string, stamp: { mtime: number; size: number }): Promise<Said> {
    const kept = this.said.get(path);
    if (kept && kept.mtime === stamp.mtime && kept.size === stamp.size) return kept.said;
    let said: Said;
    try {
      const docs = new Set<string>();
      const words = isMap(path) ? sheetWords(readMap(await this.host.readBytes(path)).sheets, docs) : linkWords(await this.host.read(path));
      said = { words: [...words], docs: [...docs] };
    } catch {
      return { words: [], docs: [] }; // (it cannot be read, so nothing in it can be changed either)
    }
    this.said.set(path, { mtime: stamp.mtime, size: stamp.size, said });
    return said;
  }

  /** What of Obsidian's names the files that move by their path. */
  private async named(items: readonly FoundFile[], moves: readonly Move[]): Promise<string[]> {
    const out: string[] = [];
    const theirs = items.filter((i) => !i.dir && (i.path === '.obsidian/bookmarks.json' || (['canvas', 'base'].includes(extOf(i.path)) && !hidden(i.path))));
    await this.each(theirs, async (i) => {
      const text = await this.host.read(i.path).catch(() => '');
      if (moves.some((m) => text.includes(`"${m.from}"`) || (m.dir && text.includes(`"${m.from}/`)))) out.push(i.path);
    });
    return out.sort();
  }

  private async each<T>(list: readonly T[], work: (x: T) => Promise<void>): Promise<void> {
    let n = 0;
    await Promise.all(Array.from({ length: Math.min(ABREAST, list.length) }, async () => { while (n < list.length) await work(list[n++]); }));
  }
}
