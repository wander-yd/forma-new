// This device's highlights on their way to its file (docs/design/read-highlights.md §4, step H1). What is marked is the
// person's own work, so it is kept on the device at once, until it is in the file; the disk is obsidian/booktab.ts.
// BookMarks is what the reader has: the highlights of one book, from the files of all devices, and what can be done to them.

import { type Mark, type MarkColour, type MarkPlace, type ShownMark, type Writer, atSamePlace, booksIn, changed, isOwnMarks, newMark, ownMarksName, parseMark, shownMarks, takeIn, withMarks } from './marks';
import { type MarkFinder, type Passage, compareSpots } from './markplace';
import { Away, type OwnFile, TELL_AWAY, fileKey, turnKey } from './ownprogress';

export interface MarkedBook { md5: string; title: string; author: string }

/** What the files say of a book now. */
export interface MarksRead {
  marks: Mark[];
  /** Those of this device in the file it writes; null when that could not be read now, or its folder is not there. */
  own: Mark[] | null;
  /** That file, by its whole path; null when it is not known. */
  file: string | null;
}

/** The book is not at that path any more: what waits goes with it when it is opened where it is now. */
export class Moved extends Error { constructor() { super('the book was moved'); } }

export interface OwnMarksHost {
  /** What this device keeps. */
  kept: { get(key: string): string | null; set(key: string, value: string): void };
  /** The id in the name of this device's file; null when it can have none. */
  id(): string | null;
  device: string | null;
  /** [early] hears what the vault has, while another folder is still asked. */
  read(path: string, md5: string, early: (marks: Mark[]) => void): Promise<MarksRead>;
  /** The file for the book at [path] (in the vault); a folder is made when there is none. Throws [Away] when there is one that is not there now, and [Moved]. */
  file(path: string, md5: string): Promise<OwnFile>;
  /** Whether the vault has no book at [path] any more. */
  gone(path: string): Promise<boolean>;
  now(): number;
  later(run: () => void, ms: number): () => void;
  /** They could not be written. [kept]: they are kept on the device; told once, after several times. Not kept: told at once. */
  failed(why: string, kept: boolean): void;
  /** The file was damaged, and what was in it is not known: it was put away under another name. */
  damaged(): void;
}

const WAITING_KEY = 'forma-marks-waiting';
/** What was in each file that was found damaged or gone, by its path, until it is in the file again. */
const RESCUE_KEY = 'forma-marks-rescue';
/** Written so long after a change (ms), so that several at once are one write. */
const QUIET = 1000;
/** Tried again after this long, and longer each time (ms). */
const AGAIN = 30_000, AGAIN_MOST = 5 * 60_000;
/** So often it fails before the person is told. */
const TELL = 3;
/** Nobody waits longer than this for a disk that does not answer when Forma closes (ms). */
const LAST = 3000;

/** The changes to the highlights of a book that are not in the file yet. */
interface Waiting { path: string; book: MarkedBook; marks: Map<string, Mark> }

export class OwnMarks {
  /** By book and path. What could not be written before Forma closed is in it from the start. */
  private readonly waiting: Map<string, Waiting>;
  private readonly timers = new Map<string, () => void>();
  private readonly fails = new Map<string, number>();
  /** Those of books that were moved. */
  private readonly moved = new Set<string>();
  private readonly writing = new Map<string, Promise<void>>();
  /** The last write to each file: two never overlap. */
  private readonly files = new Map<string, Promise<void>>();
  /** Each file as it was last read or written here, for when it is found damaged or gone. */
  private readonly good = new Map<string, string>();
  /** Every version made or changed here since Forma started, by book and path: another tab of the book has not read it yet. */
  private readonly here = new Map<string, Map<string, Mark>>();
  /** Whether the device keeps what waits; [why]: what stood in the way of the last write. */
  private keeps = true;
  /** This device's highlights as its file last had them, by file and book: some help when that is found damaged or gone. (Never for another file: its folder may be shared with others.) */
  private readonly seen = new Map<string, { file: string; book: MarkedBook; marks: Mark[] }>();
  private why: string | null = null;
  private told = false;
  private toldLost = false;
  private toldDamaged = false;
  private closed = false;

  constructor(private readonly host: OwnMarksHost) { this.waiting = this.stored(); }

  /** What the device keeps now. */
  private stored(): Map<string, Waiting> {
    const out = new Map<string, Waiting>();
    try {
      const all = JSON.parse(this.host.kept.get(WAITING_KEY) ?? '[]') as { path: string; book: MarkedBook; marks: unknown[] }[];
      for (const w of all) {
        const marks = w.marks.map((m) => parseMark(m, this.by.file, this.host.device)).filter((m) => m !== null);
        if (typeof w.path === 'string' && typeof w.book.md5 === 'string' && marks.length > 0) out.set(`${w.book.md5} ${w.path}`, { path: w.path, book: { md5: w.book.md5, title: String(w.book.title), author: String(w.book.author) }, marks: new Map(marks.map((m) => [m.id, m])) });
      }
    } catch { /* not ours */ }
    return out;
  }

  /** How this device writes. */
  get by(): Writer { return { file: ownMarksName(this.host.id() ?? ''), device: this.host.device }; }
  now(): number { return this.host.now(); }
  /** Whether the file called [name] is this device's, or a copy Syncthing made of it. */
  mine(name: string): boolean { const id = this.host.id(); return id !== null && isOwnMarks(name, id); }
  /** What was made or changed here in the book [md5] at [path], in any tab. (Not in a second copy of it: that one's folder may be shared with others.) */
  latest(path: string, md5: string): Iterable<Mark> { return this.here.get(`${md5} ${path}`)?.values() ?? []; }

  /** Forma has started: what waited since the last time is written. */
  start(): void { for (const key of this.waiting.keys()) this.arm(key, QUIET); }

  /** What is known of [book] now: the files, and what still waits to be written. */
  async read(path: string, book: MarkedBook, early: (marks: Mark[]) => void = () => {}): Promise<MarksRead> {
    for (const [k, w] of [...this.waiting]) if (w.book.md5 === book.md5 && w.path !== path && await this.host.gone(w.path)) this.moved.add(k);
    const waits = (): Mark[] => [...this.waiting].filter(([k, w]) => w.book.md5 === book.md5 && (w.path === path || this.moved.has(k))).flatMap(([, w]) => [...w.marks.values()]);
    // (Also before: what is written while the files are read could be missed in both.)
    const before = waits();
    early(before);
    const read = await this.host.read(path, book.md5, early), file = read.file === null ? null : fileKey(read.file);
    if (file !== null && read.own && read.own.length > 0) this.seen.set(`${file} ${book.md5}`, { file, book, marks: read.own });
    return { ...read, marks: [...read.marks, ...before, ...waits()] };
  }

  /** [marks] of the book at [path] were made or changed here. */
  save(path: string, book: MarkedBook, marks: Mark[]): void {
    if (marks.length === 0) return;
    const key = `${book.md5} ${path}`, w = this.waiting.get(key) ?? { path, book, marks: new Map<string, Mark>() };
    takeIn(w.marks, marks);
    for (const k of [...this.moved]) {
      const was = this.waiting.get(k);
      if (was && (k === key || was.book.md5 !== book.md5 || this.writing.has(k))) continue;
      if (was) takeIn(w.marks, was.marks.values());
      this.waiting.delete(k);
      this.moved.delete(k);
      this.fails.delete(k);
    }
    this.moved.delete(key);
    this.waiting.set(key, w);
    const here = this.here.get(key) ?? new Map<string, Mark>();
    takeIn(here, marks);
    this.here.set(key, here);
    this.keep();
    if (!this.fails.has(key) && !this.closed) this.arm(key, QUIET);
  }

  /** The tab or the window is left: what waits is written now. What could not be written waits for its time. */
  flush(): void { for (const key of [...this.waiting.keys()]) if (!(this.fails.has(key) && this.timers.has(key))) void this.send(key); }

  /** Resolves when all is written, or could not be. */
  settled(): Promise<void> {
    const all = Promise.all([...this.waiting.keys()].map(async (key) => {
      await this.writing.get(key);
      await this.send(key);
      // (Changed again while that was written.)
      if (!this.fails.has(key)) await this.send(key);
    })).then(() => {});
    return Promise.race([all, new Promise<void>((done) => { this.host.later(done, LAST); })]);
  }

  /** The plugin is turned off. What cannot be written now is kept on the device for the next time. */
  close(): Promise<void> {
    this.closed = this.told = true;
    for (const stop of this.timers.values()) stop();
    this.timers.clear();
    return this.settled();
  }

  /** What waits is kept on the device. [key], [written]: these are in the file now. */
  private keep(key = '', written: Mark[] = []): void {
    let all = this.waiting;
    if (this.closed) {
      // (Forma was updated, and the new one keeps its own there already: only what this one did changes.)
      all = this.stored();
      const there = all.get(key);
      for (const m of written) if ((there?.marks.get(m.id)?.changed ?? Infinity) <= m.changed) there!.marks.delete(m.id);
      for (const [k, w] of this.waiting) {
        const had = all.get(k) ?? { ...w, marks: new Map<string, Mark>() };
        takeIn(had.marks, w.marks.values());
        all.set(k, had);
      }
    }
    try {
      this.host.kept.set(WAITING_KEY, JSON.stringify([...all.values()].filter((w) => w.marks.size > 0).map((w) => ({ path: w.path, book: w.book, marks: [...w.marks.values()].map((m) => m.raw) }))));
      this.keeps = true;
      this.toldLost = false;
    } catch { this.keeps = false; }
    this.tellLost();
  }

  /** They are neither in the file nor kept on the device: that is said at once, also when the folder is only away. */
  private tellLost(): void {
    if (this.keeps || this.toldLost || this.why === null || this.waiting.size === 0) return;
    this.toldLost = true;
    this.host.failed(this.why, false);
  }

  private arm(key: string, ms: number): void {
    this.timers.get(key)?.();
    this.timers.delete(key);
    if (!this.closed) this.timers.set(key, this.host.later(() => { this.timers.delete(key); void this.send(key); }, ms));
  }

  private send(key: string): Promise<void> {
    const busy = this.writing.get(key), w = this.waiting.get(key);
    if (busy || !w) return busy ?? Promise.resolve();
    this.timers.get(key)?.();
    this.timers.delete(key);
    const marks = [...w.marks.values()];
    const done = this.write(w, marks).then(() => {
      this.fails.delete(key);
      if (this.fails.size === 0) this.why = null;
      for (const m of marks) if (w.marks.get(m.id) === m) w.marks.delete(m.id);
      if (w.marks.size === 0) this.waiting.delete(key);
      this.keep(key, marks);
      this.writing.delete(key);
      if (w.marks.size > 0) this.arm(key, QUIET);
    }, (e: unknown) => {
      if (e instanceof Moved) {
        this.moved.add(key);
        this.fails.delete(key);
        this.writing.delete(key);
        this.why = e.message;
        this.tellLost();
        return;
      }
      // Another program has the file open, or the disk is away.
      const fails = (this.fails.get(key) ?? 0) + 1;
      this.fails.set(key, fails);
      this.writing.delete(key);
      this.arm(key, Math.min(AGAIN_MOST, AGAIN * 2 ** (fails - 1)));
      this.why = e instanceof Error ? e.message : String(e);
      this.tellLost();
      if (fails >= (e instanceof Away ? TELL_AWAY : TELL) && this.keeps && !this.told) { this.told = true; this.host.failed(this.why, true); }
    });
    this.writing.set(key, done);
    return done;
  }

  private rescued(): Map<string, string> {
    try { return new Map((JSON.parse(this.host.kept.get(RESCUE_KEY) ?? '[]') as [string, string][]).filter(([key, text]) => typeof key === 'string' && typeof text === 'string')); } catch { return new Map(); }
  }
  private forget(key: string): void {
    const all = this.rescued();
    if (!all.delete(key)) return;
    try { this.host.kept.set(RESCUE_KEY, JSON.stringify([...all])); } catch { /* it is only old */ }
  }

  private async write(w: Waiting, marks: Mark[]): Promise<void> {
    const file = await this.host.file(w.path, w.book.md5), key = fileKey(file.path), turn = turnKey(file.path);
    const mine = (this.files.get(turn) ?? Promise.resolve()).then(async () => {
      const now = await file.read(), rescue = this.rescued(), good = this.good.get(key) ?? rescue.get(key) ?? null;
      let change = withMarks(now, w.book, marks, this.host.device);
      // (Gone or damaged since it was last seen here: what was in it then is not lost.)
      let safe = true;
      // (The file is whole, but not as it was last seen here: it may be an older one that was put back. What it lacks is put in.)
      if (now !== null && !change?.aside && good !== null && good !== now) for (const b of booksIn(good, this.by.file)) change = withMarks(change?.text ?? now, b.book, b.marks, this.host.device) ?? change;
      if (good !== null && (now === null || change?.aside)) {
        change = { text: withMarks(good, w.book, marks, this.host.device)?.text ?? good, aside: now !== null };
        try { this.host.kept.set(RESCUE_KEY, JSON.stringify([...rescue.set(key, good)])); } catch { safe = false; }
      }
      // (Not written here yet, only read: what shows is put in the new one.)
      if (good === null && change && (now === null || change.aside)) for (const s of this.seen.values()) if (s.file === key) change.text = withMarks(change.text, s.book, s.marks, this.host.device)?.text ?? change.text;
      if (change?.aside) { await file.putAside(); if (good === null) this.host.damaged(); }
      try { if (change) await file.write(change.text); } catch (e) {
        // (Forma may close before it can be written.)
        if (!safe && !this.toldDamaged) { this.toldDamaged = true; this.host.damaged(); }
        throw e;
      }
      this.forget(key);
      const text = change?.text ?? now;
      if (text !== null) this.good.set(key, text);
    });
    this.files.set(turn, mine.catch(() => {}));
    await mine;
  }
}

/** The highlights of the book that is open. [path]: where it is now, as a file can be moved while it is read. */
export class BookMarks {
  private readonly all = new Map<string, Mark>();
  /** Where the book has been while it is open: another tab may have changed something before it was moved. */
  private readonly paths = new Set<string>();

  constructor(private readonly own: OwnMarks, private readonly path: () => string, private readonly book: MarkedBook, private readonly finder: MarkFinder, private readonly makeId: () => string) { this.paths.add(path()); }

  /** Looks at the files again. What was known stays, also when a file is gone or cannot be read now. Whether anything is new. [early]: something new is known, and a slow folder is still asked. */
  async refresh(early?: () => void): Promise<boolean> {
    let news = false;
    const read = await this.own.read(this.path(), this.book, (marks) => { if (takeIn(this.all, marks)) { news = true; early?.(); } });
    news = takeIn(this.all, read.marks) || news;
    if (read.own) {
      // Made on this device, and not in the file it writes now (another folder is set, the file is gone, or only Syncthing's copy of it has it): put in it.
      const has = new Map<string, Mark>();
      takeIn(has, read.own);
      this.own.save(this.path(), this.book, [...this.all.values()].filter((m) => this.own.mine(m.file) && (has.get(m.id)?.changed ?? -Infinity) < m.changed));
    }
    return news;
  }

  /** The highlights to show, in the order of the book; those that are not found last. */
  list(): ShownMark<Passage>[] {
    const by = (a: ShownMark<Passage>, b: ShownMark<Passage>): number => {
      if (!a.place || !b.place) return a.place ? -1 : b.place ? 1 : a.made - b.made;
      return a.place.chapter - b.place.chapter || compareSpots(a.place.from, b.place.from) || compareSpots(a.place.to, b.place.to);
    };
    return shownMarks(this.all.values(), this.finder.place).sort(by);
  }

  /** Marks [place] (MarkFinder.name). Where these words are marked already, that highlight changes: it is returned as it was. Else the id of the new one. */
  add(place: MarkPlace, look: { colour: MarkColour; note: string; chapter: string | null }): ShownMark<Passage> | string {
    this.sync();
    const there = atSamePlace(this.all.values(), place, this.finder.place), shown = shownMarks(there, this.finder.place)[0];
    if (shown) { this.change(shown, look.note === '' ? { colour: look.colour } : { colour: look.colour, note: look.note }); return shown; }
    const mark = newMark(this.makeId(), place, look, this.own.now(), there, this.own.by);
    this.put([mark]);
    return mark.id;
  }

  /** Changes or deletes [shown], as it is now: it can have changed since it was listed. */
  change(shown: ShownMark<Passage>, to: { colour?: MarkColour; note?: string; deleted?: boolean }): void {
    this.sync();
    const ids = new Set(shown.marks.map((m) => m.id));
    // (Deleted on another device since: what the person does to it now counts.)
    this.over(shownMarks(this.all.values(), this.finder.place).find((s) => s.marks.some((m) => ids.has(m.id))) ?? shown, to);
  }

  /** Puts back what [was] was like when it was listed, also over what another device wrote since (Ctrl+Z after deleting it; a colour is put back with [change]). */
  putBack(was: ShownMark<Passage>): void {
    this.sync();
    this.over(was, {});
  }

  private over(shown: ShownMark<Passage>, to: Parameters<typeof changed>[1]): void {
    const now = shown.marks.map((m) => this.all.get(m.id)).filter((m) => m !== undefined);
    this.put(changed(shown, to, this.own.now(), [...now, ...atSamePlace(this.all.values(), shown.mark, this.finder.place)], this.own.by));
  }

  /** What another tab of the book did is known here before anything is done on top of it. */
  private sync(): void { for (const path of this.paths.add(this.path())) takeIn(this.all, this.own.latest(path, this.book.md5)); }

  private put(marks: Mark[]): void {
    takeIn(this.all, marks);
    this.own.save(this.path(), this.book, marks);
  }
}
