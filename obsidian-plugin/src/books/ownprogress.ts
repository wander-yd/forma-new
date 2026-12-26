// Forma's own progress file (docs/design/read-books.md §5, step E4): `.reading/progress-forma-<id>.json`, by which Reading
// Log, the phone, the Kindle and Forma on another computer know how far a book was read here. This device writes that one
// file and no other. What goes in it and when is worked out here; the disk is obsidian/books.ts.

import type { OwnPlace } from './follow';
import { CLOCK_SLACK, ownPlace } from './follow';
import { type Chapter, percentAt, readTo } from './percent';

/** How far a book is read on this device, as its progress file says it. */
export interface OwnReading {
  md5: string;
  title: string;
  author: string | null;
  /** 0 to 100, rounded, and the same from 0 to 1. */
  percent: number;
  fraction: number;
  /** When a page was last turned here (ms since 1970). */
  at: number;
  finished: boolean;
  href: string;
  spine: number;
  progression: number;
}

const LONGEST = 300;
/** Half a character (a name cut in the middle of one) would make the whole file unreadable for some. */
export const whole = (s: string): string => new TextDecoder().decode(new TextEncoder().encode(s));

/** What the file says of [own], a place in the book [md5]. [name]: what to call a book without a title. */
export function readingOf(book: { title: string; author: string; chapters: Chapter[] }, md5: string, own: OwnPlace, name: string): OwnReading {
  const place = ownPlace(book.chapters, own);
  // (A book of pictures has no words to count: then its files are. One with a page of words is counted by that page, as
  // Reading Log counts it: the two must say the same. The phone and the Kindle count its pictures too, and go by the place.)
  const fraction = readTo(book.chapters, place) ?? Math.min(1, (place.chapter + place.at) / Math.max(1, book.chapters.length));
  return {
    md5, title: whole((book.title || name).slice(0, LONGEST)), author: whole(book.author.slice(0, LONGEST)) || null,
    percent: percentAt(book.chapters, place) ?? Math.round(fraction * 100), fraction, at: own.at, finished: own.finished === true,
    href: whole(own.href), spine: own.spine, progression: own.progression,
  };
}

type Entry = Record<string, unknown>;
const timeOf = (e: Entry | null): number => (typeof e?.lastRead === 'string' ? Date.parse(e.lastRead) : NaN);
const isFor = (e: Entry | null, md5: string): boolean => typeof e?.md5 === 'string' && e.md5.trim().toLowerCase() === md5;

/** What to do with the file: write [text] ([aside]: first put away what is there, which nobody can read), or nothing. */
export type Change = { text: string; aside: boolean } | null;

/** The file [now] (null: there is none) with [r] in it, which was told at [said] and is written at [clock]. The other books, and what a later Forma may have added, stay as they are. */
export function withReading(now: string | null, r: OwnReading, device: string | null, clock: number, said = clock): Change {
  let data: Entry | null = null, aside = false;
  if (now !== null) {
    try { data = JSON.parse(now) as Entry | null; } catch { /* damaged */ }
    if (data?.format !== 'reading-app-progress') { data = null; aside = true; }
    else if (data.version !== 1 || !Array.isArray(data.books)) return null; // a later Forma's: it knows better
  }
  const books = (data?.books ?? []) as (Entry | null)[];
  const mine = books.filter((b) => isFor(b, r.md5)), there = Math.max(...mine.map(timeOf).filter(Number.isFinite), -Infinity);
  // (A time to come is from when the clock was ahead: when it was is not known. It is no later reading, and none is written.)
  if (r.at > clock + CLOCK_SLACK || (there > r.at && there <= said)) return null;
  const entry: Entry = {
    ...mine[0], md5: r.md5, title: r.title, author: r.author, percent: r.percent, fraction: r.fraction, lastRead: new Date(r.at).toISOString(),
    finished: r.finished, href: r.href, spine: r.spine, progression: r.progression,
  };
  const rest = books.filter((b) => !isFor(b, r.md5)); // (with their times, also odd ones: it may be the clock of now that is wrong)
  const { device: _was, books: _books, ...more } = data ?? { format: 'reading-app-progress', version: 1 };
  const text = `${JSON.stringify({ ...more, ...(device === null ? {} : { device }), books: [entry, ...rest] }, null, 1)}\n`;
  // (The order of the books says nothing.)
  const same = mine.length === 1 && (data?.device ?? null) === device && JSON.stringify(entry) === JSON.stringify(mine[0]);
  return same ? null : { text, aside };
}

/** This device's file for a book, on the disk. */
export interface OwnFile {
  /** Which file it is: two writes of one never overlap. */
  path: string;
  /** Null when there is none yet; throws when it cannot be read now. */
  read(): Promise<string | null>;
  /** All of [text] or nothing: nobody ever sees half a file. */
  write(text: string): Promise<void>;
  /** Gives the file another name, under which nobody reads it. */
  putAside(): Promise<void>;
}

/** The folder that is kept in step with other devices is not there now: tried again. A drive may be away, so the person is told only after TELL_AWAY tries. */
export class Away extends Error { /** [tell]: false when nothing is wrong, only not there yet. */ constructor(readonly tell = true) { super('the Books folder is not there now, or is empty'); } }
/** (Some 45 minutes: then it can also be a setting that is wrong.) */
export const TELL_AWAY = 12;

/** For whose turn it is to write: two paths that may be one file (a Mac does not tell capitals either) wait for each other. */
export const turnKey = (path: string): string => path.replace(/\\/g, '/').toLowerCase();
/** One file or folder, however its path is written: Windows does not tell capitals from small letters, others can. */
export const fileKey = (path: string): string => (/^(?:[a-z]:|\\\\|\/\/)/i.test(path) ? path.replace(/\\/g, '/').toLowerCase() : path);

export interface OwnProgressHost {
  /** The file for the book at [path] (in the vault); null when no folder is kept in step with other devices: then nothing is written. Throws [Away] when there is one that is not there now. */
  file(path: string): Promise<OwnFile | null>;
  /** What this computer is called, for people. */
  device: string | null;
  now(): number;
  later(run: () => void, ms: number): () => void;
  /** It could not be written, several times over. Told once. */
  failed(why: string): void;
}

/** So long after the last page turned it is written (ms): not at each page. */
const QUIET = 5000;
/** Tried again after this long, and longer each time (ms). */
const AGAIN = 30_000, AGAIN_MOST = 5 * 60_000;
/** So often it fails before the person is told. */
const TELL = 3;
/** Nobody waits longer than this for a disk that does not answer when Forma closes (ms). */
const LAST = 3000;

/** [said]: what the clock said when it was told; [turn]: later ones have a higher number. */
interface Waiting { path: string; reading: OwnReading; said: number; turn: number }

/** Writes the readings of this device: one after the other for a book, and for a file. A folder that does not answer holds up no other. */
export class OwnProgress {
  /** What is still to be written, by book and where it lies (a copy may lie in a folder that no other device sees): the last page turned, until it is in the file. */
  private readonly waiting = new Map<string, Waiting>();
  /** When each is written, and how often in a row it could not be. A book in a folder that is locked holds up no other. */
  private readonly timers = new Map<string, () => void>();
  private readonly fails = new Map<string, number>();
  private readonly books = new Map<string, Promise<void>>();
  private readonly files = new Map<string, Promise<void>>();
  /** The books whose turn to be written is still to come, and what is being written of the others. */
  private readonly queued = new Set<string>();
  private readonly writing = new Map<string, unknown>();
  private turns = 0;
  /** The last one written of each book in each file: a copy of the book may have been read on while another one waited. */
  private readonly wrote = new Map<string, number>();
  private told = false;
  private closed = false;

  constructor(private readonly host: OwnProgressHost) {}

  /** The book at [path] is read as far as [reading]: written once no page is turned for a while. */
  save(path: string, reading: OwnReading): void {
    if (this.closed) return;
    const key = `${reading.md5} ${path}`, at = this.waiting.get(key)?.reading.at ?? -Infinity;
    if (at > reading.at && at <= this.host.now()) return; // (one of a time to come: the clock was set right since)
    this.waiting.set(key, { path, reading, said: this.host.now(), turn: ++this.turns });
    if (!this.fails.has(key)) this.arm(key, QUIET);
  }

  /** The tab or the window is left: what waits is written now. What could not be written waits for its time, but for the [last] time. */
  flush(last = false): void {
    for (const key of [...this.waiting.keys()]) if (last || !(this.fails.has(key) && this.timers.has(key))) this.send(key);
  }

  /** Resolves when all is written, or could not be. */
  settled(): Promise<void> {
    this.flush(true);
    // (What was being written already and could not be is tried once more, without waiting for the other books.)
    const all = Promise.all([...this.books].map(async ([key, writing]) => {
      await writing;
      if (this.waiting.has(key)) this.send(key);
      await this.books.get(key);
    })).then(() => {});
    return Promise.race([all, new Promise<void>((done) => { this.host.later(done, LAST); })]);
  }

  /** The plugin is turned off: what waits is written now or never, as the next one that starts writes the same file. */
  close(): Promise<void> {
    this.closed = this.told = true;
    return this.settled();
  }

  private disarm(key: string): void {
    this.timers.get(key)?.();
    this.timers.delete(key);
  }

  private arm(key: string, ms: number): void {
    this.disarm(key);
    if (!this.closed) this.timers.set(key, this.host.later(() => { this.timers.delete(key); this.send(key); }, ms));
  }

  private send(key: string): void {
    // (Several things say at once that the tab is left: that is one write.)
    if (this.queued.has(key) || (this.writing.has(key) && this.writing.get(key) === this.waiting.get(key))) return;
    this.disarm(key);
    this.queued.add(key);
    this.books.set(key, (this.books.get(key) ?? Promise.resolve()).then(async () => {
      const w = this.waiting.get(key);
      this.queued.delete(key);
      if (!w) return;
      this.writing.set(key, w);
      try {
        await this.write(w).finally(() => { this.writing.delete(key); });
        this.fails.delete(key);
        if (this.waiting.get(key) === w) { this.waiting.delete(key); this.disarm(key); }
        // (Turned on while it was written after a failure: then nothing was set for it.)
        else if (!this.timers.has(key)) this.arm(key, QUIET);
      } catch (e) {
        // Another program has the file open, or the disk is away. The place is kept on this device all the same.
        const fails = (this.fails.get(key) ?? 0) + 1;
        this.fails.set(key, fails);
        this.arm(key, Math.min(AGAIN_MOST, AGAIN * 2 ** (fails - 1)));
        if (fails >= (e instanceof Away ? TELL_AWAY : TELL) && !this.told && !(e instanceof Away && !e.tell)) { this.told = true; this.host.failed(e instanceof Error ? e.message : String(e)); }
      }
    }));
  }

  private async write(w: Waiting): Promise<void> {
    const file = await this.host.file(w.path);
    if (!file) return;
    const key = turnKey(file.path);
    const mine = (this.files.get(key) ?? Promise.resolve()).then(async () => {
      const book = `${w.reading.md5} ${key}`;
      if ((this.wrote.get(book) ?? 0) > w.turn) return;
      const change = withReading(await file.read(), w.reading, this.host.device, this.host.now(), w.said);
      if (change?.aside) await file.putAside();
      if (change) { await file.write(change.text); this.wrote.set(book, w.turn); }
    });
    this.files.set(key, mine.catch(() => {}));
    await mine;
  }
}

const ID_KEY = 'forma-reading-id';

/** What a computer calls itself, without the network it is in now (a Mac: "MacBook.local" here, "macbook.lan" there). */
export const computerName = (host: string): string => host.split('.')[0];

/**
 * The id in the name of this device's file: made here once and kept on the device only, or two computers would write the
 * same file. It goes with the name of the computer, as what an app keeps can be copied to another one with everything else.
 * Null when it cannot be kept: a new file each time would be left behind.
 */
export function deviceId(kept: { get(key: string): string | null; set(key: string, value: string): void }, computer: string, make: () => string): string | null {
  const name = computer.toLowerCase();
  const ids = (): Record<string, unknown> => {
    try { const v = JSON.parse(kept.get(ID_KEY) ?? '') as unknown; return v !== null && typeof v === 'object' ? { ...v } : {}; } catch { return {}; }
  };
  const idOf = (all: Record<string, unknown>): string | null => {
    const id = Object.prototype.hasOwnProperty.call(all, name) ? all[name] : null;
    return typeof id === 'string' && /^[\w-]{8,64}$/.test(id) ? id : null;
  };
  const known = ids(), had = idOf(known);
  if (had !== null) return had;
  try { kept.set(ID_KEY, JSON.stringify({ ...known, [name]: make() })); } catch { return null; }
  return idOf(ids());
}

export const ownFileName = (id: string): string => `progress-forma-${id}.json`;
/** Whether [name] is this device's file, or a copy Syncthing made of it. */
export const isOwnFile = (name: string, id: string): boolean => name.toLowerCase().startsWith(`progress-forma-${id}`.toLowerCase());
