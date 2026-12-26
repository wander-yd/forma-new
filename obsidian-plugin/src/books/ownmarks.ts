// This device's highlights on their way to its file (docs/design/read-highlights.md §4, step H1). What is marked is the
// person's own work, so it is kept on the device at once, until it is in the file; the disk is obsidian/booktab.ts.
// BookMarks is what the reader has: the highlights of one book, from the files of all devices, and what can be done to them.

import { type Mark, type MarkColour, type MarkPlace, type ShownMark, type Writer, atSamePlace, changed, newMark, ownMarksName, parseMark, shownMarks, takeIn, withMarks } from './marks';
import { type MarkFinder, type Passage, compareSpots } from './markplace';
import { Away, type OwnFile } from './ownprogress';

export interface MarkedBook { md5: string; title: string; author: string }

/** What the files say of a book now. */
export interface MarksRead {
  marks: Mark[];
  /** Those of this device in the file it writes; null when that could not be read now, or its folder is not there. */
  own: Mark[] | null;
}

export interface OwnMarksHost {
  /** What this device keeps. */
  kept: { get(key: string): string | null; set(key: string, value: string): void };
  /** The id in the name of this device's file; null when it can have none. */
  id(): string | null;
  device: string | null;
  read(path: string, md5: string): Promise<MarksRead>;
  /** The file for the book at [path] (in the vault); a folder is made when there is none. Throws [Away] when there is one that is not there now. */
  file(path: string): Promise<OwnFile>;
  now(): number;
  later(run: () => void, ms: number): () => void;
  /** They could not be written, several times over. Told once. [kept]: they are kept on the device. */
  failed(why: string, kept: boolean): void;
  /** The file was damaged, and what was in it is not known: it was put away under another name. */
  damaged(): void;
}

const WAITING_KEY = 'forma-marks-waiting';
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
  private readonly waiting = new Map<string, Waiting>();
  private readonly timers = new Map<string, () => void>();
  private readonly fails = new Map<string, number>();
  private readonly writing = new Map<string, Promise<void>>();
  /** The last write to each file: two never overlap. */
  private readonly files = new Map<string, Promise<void>>();
  /** Each file as it was last read or written here, for when it is found damaged or gone. */
  private readonly good = new Map<string, string>();
  private keeps = true;
  private told = false;
  private closed = false;

  constructor(private readonly host: OwnMarksHost) {
    // What could not be written before Forma closed.
    try {
      const all = JSON.parse(host.kept.get(WAITING_KEY) ?? '[]') as { path: string; book: MarkedBook; marks: unknown[] }[];
      for (const w of all) {
        const marks = w.marks.map((m) => parseMark(m, this.by.file, host.device)).filter((m) => m !== null);
        if (typeof w.path === 'string' && typeof w.book.md5 === 'string' && marks.length > 0) this.waiting.set(`${w.book.md5} ${w.path}`, { path: w.path, book: { md5: w.book.md5, title: String(w.book.title), author: String(w.book.author) }, marks: new Map(marks.map((m) => [m.id, m])) });
      }
    } catch { /* not ours */ }
  }

  /** How this device writes. */
  get by(): Writer { return { file: ownMarksName(this.host.id() ?? ''), device: this.host.device }; }
  now(): number { return this.host.now(); }

  /** Forma has started: what waited since the last time is written. */
  start(): void { for (const key of this.waiting.keys()) this.arm(key, QUIET); }

  /** What is known of [book] now: the files, and what still waits to be written. */
  async read(path: string, book: MarkedBook): Promise<MarksRead> {
    const waits = (): Mark[] => [...this.waiting.values()].filter((w) => w.book.md5 === book.md5).flatMap((w) => [...w.marks.values()]);
    // (Also before: what is written while the files are read could be missed in both.)
    const before = waits(), read = await this.host.read(path, book.md5);
    return { ...read, marks: [...read.marks, ...before, ...waits()] };
  }

  /** [marks] of the book at [path] were made or changed here. */
  save(path: string, book: MarkedBook, marks: Mark[]): void {
    if (marks.length === 0) return;
    const key = `${book.md5} ${path}`, w = this.waiting.get(key) ?? { path, book, marks: new Map<string, Mark>() };
    takeIn(w.marks, marks);
    this.waiting.set(key, w);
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

  private keep(): void {
    try {
      this.host.kept.set(WAITING_KEY, JSON.stringify([...this.waiting.values()].map((w) => ({ path: w.path, book: w.book, marks: [...w.marks.values()].map((m) => m.raw) }))));
      this.keeps = true;
    } catch { this.keeps = false; }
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
      for (const m of marks) if (w.marks.get(m.id) === m) w.marks.delete(m.id);
      if (w.marks.size === 0) this.waiting.delete(key);
      this.keep();
      this.writing.delete(key);
      if (w.marks.size > 0) this.arm(key, QUIET);
    }, (e: unknown) => {
      // Another program has the file open, or the disk is away.
      const fails = (this.fails.get(key) ?? 0) + 1;
      this.fails.set(key, fails);
      this.writing.delete(key);
      this.arm(key, Math.min(AGAIN_MOST, AGAIN * 2 ** (fails - 1)));
      if (fails >= TELL && !this.told && !(e instanceof Away)) { this.told = true; this.host.failed(e instanceof Error ? e.message : String(e), this.keeps); }
    });
    this.writing.set(key, done);
    return done;
  }

  private async write(w: Waiting, marks: Mark[]): Promise<void> {
    const file = await this.host.file(w.path), key = file.path.replace(/\\/g, '/').toLowerCase();
    const mine = (this.files.get(key) ?? Promise.resolve()).then(async () => {
      const now = await file.read(), good = this.good.get(key) ?? null;
      let change = withMarks(now, w.book, marks, this.host.device);
      // (Gone or damaged since it was last seen here: what was in it then is not lost.)
      if (good !== null && (now === null || change?.aside)) change = { text: withMarks(good, w.book, marks, this.host.device)?.text ?? good, aside: now !== null };
      if (change?.aside) { await file.putAside(); if (good === null) this.host.damaged(); }
      if (change) await file.write(change.text);
      const text = change?.text ?? now;
      if (text !== null) this.good.set(key, text);
    });
    this.files.set(key, mine.catch(() => {}));
    await mine;
  }
}

/** The highlights of the book that is open. */
export class BookMarks {
  private readonly all = new Map<string, Mark>();

  constructor(private readonly own: OwnMarks, private readonly path: string, private readonly book: MarkedBook, private readonly finder: MarkFinder, private readonly makeId: () => string) {}

  /** Looks at the files again. What was known stays, also when a file is gone or cannot be read now. Whether anything is new. */
  async refresh(): Promise<boolean> {
    const read = await this.own.read(this.path, this.book), news = takeIn(this.all, read.marks);
    if (read.own) {
      // Made on this device, and not in the file it writes now (another folder is set, or the file is gone): put in it.
      const has = new Map<string, Mark>();
      takeIn(has, read.own);
      const file = this.own.by.file;
      this.own.save(this.path, this.book, [...this.all.values()].filter((m) => m.file === file && (has.get(m.id)?.changed ?? -Infinity) < m.changed));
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

  /** Marks [place] (MarkFinder.name). Where these words are marked already, that highlight changes. */
  add(place: MarkPlace, look: { colour: MarkColour; note: string; chapter: string | null }): void {
    const there = atSamePlace(this.all.values(), place, this.finder.place), shown = shownMarks(there, this.finder.place)[0];
    if (shown) { this.change(shown, look.note === '' ? { colour: look.colour } : { colour: look.colour, note: look.note }); return; }
    this.put([newMark(this.makeId(), place, look, this.own.now(), there, this.own.by)]);
  }

  /** Changes or deletes [shown]. With an earlier one, and what it was like: puts that back. */
  change(shown: ShownMark<Passage>, to: { colour?: MarkColour; note?: string; deleted?: boolean }): void {
    const now = shown.marks.map((m) => this.all.get(m.id)).filter((m) => m !== undefined);
    this.put(changed(shown.marks, to, this.own.now(), [...now, ...atSamePlace(this.all.values(), shown.mark, this.finder.place)], this.own.by));
  }

  private put(marks: Mark[]): void {
    takeIn(this.all, marks);
    this.own.save(this.path, this.book, marks);
  }
}
