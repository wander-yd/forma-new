// Moves and renames files and folders, and what leads to them follows (docs/design/standalone-app.md §13, A3b): the app's
// file list, its page list and a page that is renamed with its title all come here. One go after the other.
//
// A go is written down on this device before its first file moves, and so is a page's new name before its file has it. That is
// forgotten when the last link is written: after a crash, or the power cut, the next start does the rest (resume). A group that cannot be moved (moves/plan.ts) is put back
// and told; the others go. The last go can be taken back (undo): the files go back, and of the texts only the links that
// were changed, so what was typed since stays.
// No page, no timers: the files, the open maps and what is asked of the person are handed in.

import { readMap } from '../forma';
import { isConflictCopy } from '../store/saves';
import { COPY_FOLDER, inFolder } from '../search/folder';
import type { RawSheet } from '../xmind';
import { type Changed, type LinkFormat, Paths, type Relink, type Said, type Signs, concerned, linkWords, lookedAt, onlySeen, relinkSheets, relinkText, sheetWords, signsOf } from './links';
import { type Found, type Group, type Move, type Refused, dirOf, movedBy, nameOf, reversed } from './plan';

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
  /** The open maps in which something can be taken back, or done again. */
  undoable(): string[];
  /** [change] is made in the steps of the open map at [path] when they are taken back; its text is right as it is. */
  followSteps(path: string, change: (sheets: RawSheet[]) => boolean): void;
  followMap(path: string, moves: readonly Move[], change: (sheets: RawSheet[]) => boolean): Promise<boolean>;
  followNote(path: string, change: (text: string) => string): Promise<boolean>;
  /** Obsidian's settings for this folder; [updates] null: it has none (no vault). */
  rules(): Promise<{ format: LinkFormat; updates: boolean | null }>;
  /** 'links': with the links; 'files': the files only; null: nothing. */
  ask(q: Ask): Promise<'links' | 'files' | null>;
  /** Where a go is written down on this device. set() throws when it cannot be kept. */
  journal: { get(): string | null; set(text: string | null): void };
  wait(ms: number): Promise<void>;
  /** The links that followed behind (a page's new name; a go whose links had to wait) are done, or could not be. */
  followed(done: Links): void;
  /** They have to wait still, and why. */
  waits(why: string): void;
}

/** What goes where, worked out from what is there at that moment (it can be asked again, when a page got another name meanwhile). */
export type Plan = (items: readonly FoundFile[]) => Promise<readonly Group[]> | readonly Group[];

/** What came of a go. */
export interface Links {
  /** Files whose links were changed. */
  links: number;
  /** Files whose links could not be changed. */
  failed: string[];
  /** How many files have links that were left as they are, because the person, or Obsidian's setting, said so. */
  unchanged: number;
}

export interface Done extends Links {
  moved: Move[];
  /** What stayed, and why. */
  left: Refused[];
  /** The files moved, but the links have to wait (why): they follow before the next go, or at the next start. */
  later?: string;
}

interface Go {
  groups: Group[];
  links: boolean;
  format: LinkFormat;
  /** Taking back: what the go before changed in the links, by file (where it is after this one). */
  back?: [string, Changed][];
}

/**
 * What is written down on the device. [names]: files that Forma itself gives another name, whose links are still to follow.
 * [written]: files whose links were just being changed, by their path before the go, where that could not be seen in them.
 */
interface Journal { v: 1; go?: Go; names: Move[]; written?: [string, Signs][] }

/** More files than this are told before their links are changed. */
export const MANY = 20;
/** A note that Obsidian has open too can be written over by it just after: it is looked at again after these times (ms). */
export const AGAIN = [2500, 6000];
/** A file that could not be read is tried once more after this (ms). */
export const UNREAD = 400;
/** So many files are read at once. */
const ABREAST = 8;

const extOf = (path: string): string => { const n = nameOf(path); return n.lastIndexOf('.') > 0 ? n.slice(n.lastIndexOf('.') + 1).toLowerCase() : ''; };
const hidden = (path: string): boolean => path.split('/').some((p) => p.startsWith('.'));
const isMap = (path: string): boolean => extOf(path) === 'forma';
/** The notes and spaces whose links follow. (The search copies are written anew; a conflict copy is what another device has.) */
const hasLinks = (path: string): boolean => (extOf(path) === 'md' || isMap(path)) && !hidden(path) && !inFolder(COPY_FOLDER, path) && !isConflictCopy(path);

const NOTHING: Done = { moved: [], left: [], links: 0, failed: [], unchanged: 0 };

/** [text], or an error when the file is not in UTF-8: written again, the letters that could not be read would be lost. */
const readable = (text: string): string => { if (text.includes('\uFFFD')) throw new Error('not in UTF-8'); return text; };

/** Several names one after the other are one move, from the first to the last. */
function composed(names: readonly Move[]): Move[] {
  const out: Move[] = [];
  for (const m of names) {
    const before = out.find((x) => x.to === m.from);
    if (before) before.to = m.to; else out.push({ ...m });
  }
  return out.filter((m) => m.from !== m.to);
}

export class Mover {
  private tail: Promise<unknown> = Promise.resolve();
  /** What the files say that were read before, while they stay as they were. */
  private readonly said = new Map<string, { mtime: number; size: number; said: Said }>();
  /** Spaces that are broken, as they were when that was said: said once, not after every move. */
  private readonly broken = new Map<string, string>();
  /** The last go, to be taken back. */
  private last: { moves: Move[]; changed: Map<string, Changed> } | null = null;
  /** The notes just written are looked at again; the next go does not wait for that but does it at once. */
  private again: (() => Promise<void>) | null = null;
  /** Everything that was moved since the start, one after the other: what was asked for is still found (follower). */
  private readonly log: Move[] = [];
  /** The go that is written down. */
  private going: Go | null = null;
  /** A go whose files moved and whose links could not follow yet. */
  private unfinished: { go: Go; moved: Move[] } | null = null;
  /** Renames made by Forma itself, whose links are still to follow; and those that are just being made. */
  private waiting: Move[] = [];
  private coming: Move[] = [];
  /** Files of the go that is written down, whose changed links would be taken for ones that are still to change (links.ts, signsOf). */
  private written = new Map<string, Signs>();

  constructor(private readonly host: MoverHost) {}

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      await this.again?.();
      if (this.unfinished) this.host.followed(await this.follow(this.unfinished.go, this.unfinished.moved));
      return job();
    });
    this.tail = run.catch(() => {});
    return run;
  }

  /** Resolves when everything asked for so far is done (but for the second look at the notes). */
  idle(): Promise<unknown> { return this.tail; }

  /** Is there a go that can be taken back? */
  get canUndo(): boolean { return this.last !== null; }

  /** Where a path of this moment is later on, whatever is moved until then. */
  follower(): (path: string) => string {
    const from = this.log.length;
    return (path) => this.log.slice(from).reduce((p, m) => movedBy(p, [m]), path);
  }

  /** Writes down what is under way. Throws when the device has no room. */
  private note(): void {
    const names = [...this.waiting, ...this.coming];
    this.host.journal.set(this.going || names.length > 0 ? JSON.stringify({ v: 1, ...(this.going ? { go: this.going } : {}), names, ...(this.written.size > 0 ? { written: [...this.written] } : {}) } satisfies Journal) : null);
  }

  /** The same for a page's new name, which is not kept back when there is no room. */
  private noteNames(): void { try { this.note(); } catch { /* not kept: only a crash just now would leave its links behind */ } }

  /** Another thing done with files (a delete, a copy), in turn with the goes, once what was typed is saved and every page's file has its name. */
  turn<T>(job: () => Promise<T>): Promise<T> {
    return this.queue(async () => {
      await this.host.settled();
      await this.laggards();
      return job();
    });
  }

  /** The last go is not taken back any more: something else was done since. */
  forget(): void { this.last = null; }

  /** [work] in turn with whoever writes what is at [path], or an open file in that folder. */
  async hold(path: string, work: () => Promise<void>): Promise<void> {
    const held = [...new Set([path, ...this.host.openAt(path)])];
    await held.reduceRight<() => Promise<void>>((inner, p) => () => this.host.hold(p, inner), work)();
  }

  /** Moves what [plan] says; null: the person said no. What cannot be moved is told in the answer. */
  move(plan: Plan): Promise<Done | null> {
    return this.queue(async () => {
      let answer: 'links' | 'files' | null | undefined;
      for (;;) {
        // (What was typed is saved first: a page's title may give its file another name.)
        await this.host.settled();
        await this.laggards();
        const mark = this.log.length;
        const { items, more } = await this.host.all();
        if (more) throw new Error('There are too many files here to see which links lead to these');
        const groups = await plan(items);
        if (groups.length === 0) return NOTHING;
        const { format, updates } = await this.host.rules();
        if (answer === undefined) {
          const moves = groups.flat(), r = this.relink(items, moves, format);
          const links = (await this.touched(items, r)).filter((t) => t.what === 'links').length;
          const others = await this.named(items, moves, r);
          answer = others.length > 0 || links > MANY || (links > 0 && updates === false) ? await this.host.ask({ links, others, off: updates === false }) : 'links';
          if (answer === null) return null;
          await this.host.settled();
        }
        if (this.log.length === mark) return this.go({ groups: groups.map((g) => [...g]), links: answer === 'links', format });
      }
    });
  }

  /**
   * A file that Forma itself gives another name (a page whose title changed, a page moved in the page list), at once:
   * whoever renames it may be a save that is waited for otherwise. Its links follow behind that. It is not taken back here.
   */
  async renamed(from: string, to: string): Promise<void> {
    const m: Move = { from, to, dir: false };
    await this.host.hold(from, async () => {
      this.coming.push(m);
      this.noteNames();
      try {
        await this.host.rename(from, to);
      } catch (e) {
        this.coming = this.coming.filter((x) => x !== m);
        this.noteNames();
        throw e;
      }
      this.coming = this.coming.filter((x) => x !== m);
      this.waiting.push(m);
      this.log.push({ ...m });
      this.host.moved({ ...m });
    });
    this.last = null; // (it may be about the same file)
    void this.queue(() => this.laggards()).catch((e) => this.host.waits((e as Error).message));
  }

  /** The links to the files that Forma gave another name follow; null when there is none. */
  private async names(): Promise<Links | null> {
    if (this.waiting.length === 0) return null;
    const { format, updates } = await this.host.rules();
    // (Obsidian's setting is off, and nobody is asked for a title that was typed: the links stay, and that is said.)
    return this.follow({ groups: [], links: updates !== false, format }, []);
  }

  private async laggards(): Promise<void> {
    const done = await this.names();
    if (done) this.host.followed(done);
  }

  /** Takes the last go back, as far as nothing was done to its files since; null when there is none. */
  undo(): Promise<Done | null> {
    return this.queue(async () => {
      await this.host.settled();
      const { last } = this;
      this.last = null;
      if (!last) return null;
      const { format } = await this.host.rules();
      const back = reversed(last.moves);
      const done = await this.go({ groups: back.map((m) => [m]), links: true, format, back: [...last.changed].map(([path, c]) => [movedBy(path, back), c]) });
      this.last = null; // (it is not done again)
      return done;
    });
  }

  /** The rest of what was cut off, as the app starts; null when there was nothing. */
  resume(): Promise<Done | null> {
    return this.queue(async () => {
      let j: Journal;
      try {
        const v = JSON.parse(this.host.journal.get() ?? 'null') as Journal | null;
        if (v?.v !== 1 || !Array.isArray(v.names) || (v.go && !Array.isArray(v.go.groups)) || (v.written && !Array.isArray(v.written))) return null;
        j = v;
      } catch {
        return null;
      }
      this.waiting = j.names;
      this.written = new Map(j.written);
      let done: Done | null;
      if (j.go) { done = await this.go(j.go, true); if (done.later === undefined) await this.laggards(); }
      else {
        await this.wereDone();
        const moved = composed(this.waiting), links = await this.names();
        done = links && { moved, left: [], ...links };
      }
      this.last = null;
      return done;
    });
  }

  /** Of the names that were written down, only those that the files got before all was cut off. */
  private async wereDone(): Promise<void> {
    const kept: Move[] = [];
    for (const m of [...this.waiting].reverse()) if (kept.some((k) => k.from === m.to) || (await this.host.exists(m.to))) kept.unshift(m);
    this.waiting = kept;
    if (!this.going) this.noteNames();
  }

  // ------------------------------------------------------------ one go

  private relink(items: readonly Found[], moves: readonly Move[], format: LinkFormat): Relink {
    const files = items.filter((i) => !i.dir && !hidden(i.path) && !inFolder(COPY_FOLDER, i.path)).map((i) => i.path);
    return { before: new Paths(files), after: new Paths(files.map((f) => movedBy(f, moves))), moves, format };
  }

  private async go(go: Go, again = false): Promise<Done> {
    await this.again?.(); // (begun in this very job)
    this.going = go;
    try {
      this.note();
    } catch {
      this.going = null;
      throw new Error('This device has no room to note down what is moved, so nothing was moved');
    }
    const moved: Move[] = [], left: Refused[] = [];
    for (const group of go.groups) {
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
    if (again) await this.wereDone();
    // (What stayed is not tried again at the next start, when the links have to wait until then.)
    if (left.length > 0) { this.going = go = { ...go, groups: [moved] }; this.noteNames(); }
    this.last = moved.length > 0 ? { moves: [...moved], changed: new Map() } : null;
    try {
      return { moved, left, ...(await this.follow(go, moved)) };
    } catch (e) {
      this.unfinished = { go, moved };
      return { ...NOTHING, moved, left, later: (e as Error).message };
    }
  }

  /** One file or folder, and whoever knows it by its path. [again]: a go that was cut off, of which it may be done already. */
  private async one(m: Move, again = false): Promise<void> {
    const { host } = this;
    const over = (): void => {
      for (const w of this.waiting) w.to = movedBy(w.to, [m]);
      this.log.push({ ...m });
      host.moved({ ...m });
    };
    // (Then it may also have got another name since.)
    if (again && !(await host.exists(m.from)) && (this.waiting.some((w) => w.from === m.to) || (await host.exists(m.to)))) { over(); return; }
    // No save of an open map or note comes between the disk's rename and theirs: it would make the old file again.
    await this.hold(m.from, async () => { await host.rename(m.from, m.to); over(); });
  }

  /** The links follow [moved], which are done, and the names that Forma gave files itself until now; then the go is over. */
  private async follow(go: Go, moved: readonly Move[]): Promise<Links> {
    const { host } = this;
    await this.again?.();
    const failed: string[] = [], notes: { path: string; change: (text: string) => string }[] = [];
    const changed = new Map<string, Changed>();
    let links = 0, unchanged = 0, names: Move[] = [], mark = this.log.length;
    if (moved.length > 0 || this.waiting.length > 0) {
      // (What is read of the folder has to be from one moment, with the names of that moment.)
      let now: readonly FoundFile[];
      do { mark = this.log.length; now = (await host.all()).items; } while (mark !== this.log.length);
      names = [...this.waiting];
      const here = this.follower();
      // A name given after the move is one from where the file was before it, so it comes first: the first that fits counts
      // (also when that is the very name it had).
      const theirs = moved.map(({ from, to, dir }): Move => ({ from: to, to: from, dir }));
      const moves = [...composed(names).map((m) => ({ ...m, from: movedBy(m.from, theirs) })), ...moved];
      const back = moves.map(({ from, to, dir }): Move => ({ from: to, to: from, dir }));
      const items = now.map((i) => ({ ...i, path: movedBy(i.path, back) }));
      const r = this.relink(items, moves, go.format), was = new Map(go.back ?? []);
      const at = (path: string): string => here(movedBy(path, moves));
      const unread: FoundFile[] = [], touched = await this.touched(items, r, { was, at, unread });
      if (unread.length > 0) {
        const still: FoundFile[] = [];
        await host.wait(UNREAD);
        touched.push(...(await this.touched(unread, r, { was, at, unread: still, last: true })));
        failed.push(...still.map((i) => at(i.path)));
      }
      if (!go.links) unchanged = touched.filter((t) => t.what === 'links').length;
      const rules = go.links ? r : { ...r, before: new Paths([]) }; // (without the links: only where the shown notes are)
      // The links of one file. (Of a map that is only in a step that can be taken back: nothing is changed now.)
      const one = async (old: string, what: 'links' | 'docs' | null): Promise<void> => {
        const path = at(old), mine: Changed = [], back = was.get(path);
        /** One text of the file (its words, or a map's sheets), by rules that know what was written in it before. */
        const follow = <T>(relink: (by: Relink, changed: Changed) => T, changed: Changed): T => {
          const had = new Set<string>();
          relink(onlySeen(had), []);
          const signs = this.written.get(old), out = relink(lookedAt(rules, signs, had), changed);
          const made = signs ? null : signsOf(changed, had, old, path, rules, back);
          if (made) { this.written.set(old, made); this.noteNames(); } // (before the file has them)
          return out;
        };
        const inSheets = (sheets: RawSheet[], by: Relink, changed: Changed): boolean => relinkSheets(sheets, old, path, by, changed, back);
        if (what === null) { host.followSteps(path, (sheets) => inSheets(sheets, rules, [])); return; }
        let first = true; // (later: a step of the map from before the go, that is taken back)
        const ok = await (isMap(path)
          ? host.followMap(path, moves, (sheets) => { const now = first; first = false; return now ? follow((by, c) => inSheets(sheets, by, c), mine) : inSheets(sheets, rules, []); })
          : host.followNote(path, (text) => readable(text) && follow((by, c) => relinkText(text, old, path, by, c, back), mine))).catch(() => false);
        if (!ok) { failed.push(path); return; }
        if (what === 'links' && go.links) links++;
        if (mine.length > 0) changed.set(path, mine);
        const signs = this.written.get(old);
        if (isMap(path)) return;
        notes.push({ path, change: (text) => {
          const words = new Set<string>();
          relinkText(text, old, path, onlySeen(words));
          return relinkText(text, old, path, lookedAt(rules, signs, words), [], back);
        } });
      };
      const todo = touched.filter((t) => go.links || t.what === 'docs' || isMap(t.path));
      await this.each(todo, ({ path, what }) => one(path, what));
      const open = new Set(host.undoable());
      await this.each(items.filter((i) => isMap(i.path) && open.has(at(i.path)) && !todo.some((t) => t.path === i.path)), (i) => one(i.path, null));
    }
    this.going = this.unfinished = null;
    this.written.clear();
    // (The links of a go were left because the person said so: a page's new name is another matter, and has its own turn.)
    if (go.links || moved.length === 0) this.waiting = this.waiting.filter((m) => !names.includes(m));
    this.last = moved.length > 0 && names.length === 0 && mark === this.log.length ? { moves: [...moved], changed } : null;
    this.note();
    if (notes.length > 0) void this.lookAgain(notes);
    return { links, failed: failed.sort(), unchanged };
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

  /**
   * The notes and spaces whose text has to change for [r], by the path before the moves. [now]: they are done: where a file
   * is now, what the go before changed in it (was), and the files that cannot be read (they are put there; [last]: they are named then).
   */
  private async touched(items: readonly FoundFile[], r: Relink, now?: { at: (path: string) => string; was: ReadonlyMap<string, Changed>; unread: FoundFile[]; last?: boolean }): Promise<{ path: string; what: 'links' | 'docs' }[]> {
    const out: { path: string; what: 'links' | 'docs' }[] = [];
    const files = items.filter((i) => !i.dir && hasLinks(i.path));
    await this.each(files, async (i) => {
      const said = await this.saidBy(now?.at(i.path) ?? i.path, i);
      if (said === 'broken') {
        const stamp = `${i.mtime} ${i.size}`;
        if (now && this.broken.get(i.path) === stamp) return;
        if (now?.last) this.broken.set(i.path, stamp);
      }
      if (typeof said === 'string') { now?.unread.push(i); return; }
      const what = concerned(said, i.path, r) ?? (now?.was.has(movedBy(i.path, r.moves)) ? 'links' : null);
      if (what) out.push({ path: i.path, what });
    });
    return out.sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  /** What leads out of the file at [path]; 'locked' when it cannot be read, 'broken' when there is no sense in it. */
  private async saidBy(path: string, stamp: { mtime: number; size: number }): Promise<Said | 'locked' | 'broken'> {
    const kept = this.said.get(path);
    if (kept && kept.mtime === stamp.mtime && kept.size === stamp.size) return kept.said;
    if (stamp.size === 0) return { words: [], docs: [] };
    let what: string | Uint8Array;
    try { what = await (isMap(path) ? this.host.readBytes(path) : this.host.read(path)); } catch { return 'locked'; }
    let said: Said;
    try {
      const docs = new Set<string>(), words = typeof what === 'string' ? linkWords(what) : sheetWords(readMap(what).sheets, docs);
      said = { words: [...words], docs: [...docs] };
    } catch {
      return 'broken';
    }
    this.said.set(path, { mtime: stamp.mtime, size: stamp.size, said });
    return said;
  }

  /** What of Obsidian's names the files that move by their path, or links to them so that it leads nowhere then. */
  private async named(items: readonly FoundFile[], moves: readonly Move[], r: Relink): Promise<string[]> {
    const out: string[] = [];
    const theirs = items.filter((i) => !i.dir && (i.path === '.obsidian/bookmarks.json' || (['canvas', 'base'].includes(extOf(i.path)) && !hidden(i.path))));
    // (In quotes: a file as it is called, a folder also as the start of a path, a note also without its ending, as Bases can say it.)
    const says = (text: string, path: string, ends: string): boolean => text.split(path).some((after, n, all) => n > 0 && /["']$/.test(all[n - 1]) && new RegExp(`^(?:${ends})`).test(after));
    await this.each(theirs, async (i) => {
      const text = await this.host.read(i.path).catch(() => '');
      const byName = moves.some((m) => says(text, m.from, m.dir ? '\\\\?["\'/]' : '\\\\?["\'#]') || (!m.dir && dirOf(m.from) !== '' && m.from.endsWith('.md') && says(text, m.from.slice(0, -3), '\\\\?["\'#]')));
      if (byName || concerned({ words: [...linkWords(text)], docs: [] }, i.path, r) !== null) out.push(i.path);
    });
    return out.sort();
  }

  private async each<T>(list: readonly T[], work: (x: T) => Promise<void>): Promise<void> {
    let n = 0;
    await Promise.all(Array.from({ length: Math.min(ABREAST, list.length) }, async () => { while (n < list.length) await work(list[n++]); }));
  }
}
