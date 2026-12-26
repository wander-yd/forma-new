// What the card of a book on the space says and shows (docs/design/read-books.md §3, step E3): how far it is read, by this
// device or another, and its cover. Reads each book once and keeps only what a card needs; writes nothing. No page and no
// Obsidian: the files, the progress and the picture's address are given to it (obsidian/booktab.ts).

import type { Size } from '../attach/imagesize';
import { type BookChapter, openBook } from './epub';
import { type OwnPlace, ago, ownPlace, startOf } from './follow';
import { md5 as md5Of } from './md5';
import { percentAt } from './percent';
import type { BookPicture } from './picture';
import { type Progress, placeOf } from './progressfile';
import { BookError, bookTooBig } from './zip';

export interface ShelfSource {
  phone: boolean;
  /** The vault file at [path], null when it is not there. [stamp] changes when its content does. */
  file(path: string): { stamp: string; size: number } | null;
  read(path: string): Promise<Uint8Array>;
  /** What the progress files say about the book, the newest first. */
  readings(path: string, md5: string, early: (some: Progress[]) => void): Promise<Progress[]>;
  /** Where this device was in the book. */
  own(md5: string): OwnPlace | null;
  /** An address the page can show [picture] from, and giving it back. */
  url(picture: BookPicture): string;
  revoke(url: string): void;
  now(): number;
}

export interface BookLook {
  /** "45% · Chapter four · yesterday"; '' when nobody has read it. */
  words: string;
  /** The same without the chapter, for on the cover. */
  badge: string;
  cover: { url: string; size: Size } | null;
}

/** Why a book has no cover to show: the words to say it with. */
export type CoverAnswer = { size: Size } | { trouble: string };

const NO_COVER = 'this book has no cover.';

/** The newest reading of a book: this device's [own] place or one of [others] (newest first). Null when there is none. */
export function lastRead(chapters: BookChapter[], own: OwnPlace | null, others: Progress[]): { percent: number | null; chapter: number; at: number } | null {
  const mine = own && ownPlace(chapters, own), newest = others[0];
  if (newest && (!own || newest.at > own.at)) {
    const place = placeOf(chapters, newest), start = startOf(chapters);
    // (As where the book opens, follow.ts: the Reading app saves the first page with the time of now when a book is first
    // opened there, so a place at the very start does not count over one read here.)
    if (!(mine && place.chapter === start.chapter && place.at < 0.01)) return { percent: newest.percent, chapter: place.chapter, at: newest.at };
  }
  return mine && { percent: percentAt(chapters, mine), chapter: mine.chapter, at: own!.at };
}

interface Entry {
  stamp: string;
  /** Null until it has been read, and for a book that cannot be shown ([trouble] says why). */
  book: { md5: string; chapters: BookChapter[]; cover: { url: string; size: Size } | null } | null;
  trouble: string | null;
  others: Progress[];
  /** The progress files are to be looked at again. */
  stale: boolean;
  /** The book itself has been read. */
  opened: Promise<void>;
  /** The reading that is running or waiting, of the book or of the progress files. */
  busy: Promise<void> | null;
}

export class BookShelf {
  private readonly entries = new Map<string, Entry>();
  private readonly watchers = new Set<(paths: string[]) => void>();
  /** One book is read at a time: several large ones at once are a lot for a phone. */
  private queue: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(private readonly source: ShelfSource) {}

  /** [changed] hears the books whose cards may say or show something new. Returns how to stop. */
  watch(changed: (paths: string[]) => void): () => void {
    this.watchers.add(changed);
    return () => { this.watchers.delete(changed); };
  }

  private told(paths: string[]): void {
    for (const f of this.watchers) f(paths);
  }

  /** What is known of the book at [path] now; what is not is read, and the watchers hear when it has been. */
  look(path: string): BookLook | null {
    const e = this.entry(path);
    if (!e?.book) return null;
    const { md5, chapters, cover } = e.book, last = lastRead(chapters, this.source.own(md5), e.others);
    if (!last) return { words: '', badge: '', cover };
    const percent = last.percent === null ? '' : `${last.percent}%`, when = last.at === 0 ? '' : ago(last.at, this.source.now());
    return {
      words: [percent, chapters[last.chapter]?.name ?? '', when].filter(Boolean).join(' · '),
      badge: [percent, when].filter(Boolean).join(' · '),
      cover,
    };
  }

  /** Why the book at [path] cannot show a cover, as far as is known; null when it can or is still being read. */
  noCover(path: string): string | null {
    const e = this.entries.get(path);
    return e?.trouble ?? (e?.book && !e.book.cover ? NO_COVER : null);
  }

  /** Reads the book at [path] if need be and says how large its cover is (Show cover). */
  async cover(path: string): Promise<CoverAnswer> {
    await this.entry(path)?.opened;
    const e = this.entries.get(path);
    if (e?.book?.cover) return { size: e.book.cover.size };
    return { trouble: this.noCover(path) ?? 'this book could not be opened.' };
  }

  /** Another device may have read on: the progress files are looked at again, for the books asked about. */
  refresh(): void {
    if (this.entries.size === 0) return;
    for (const [path, e] of this.entries) { e.stale = true; this.entry(path); }
    this.told([...this.entries.keys()]); // ("yesterday" may be another word by now)
  }

  /** This device turned a page of the book [md5]. */
  turned(md5: string): void {
    const paths = [...this.entries].filter(([, e]) => e.book?.md5 === md5).map(([path]) => path);
    if (paths.length > 0) this.told(paths);
  }

  close(): void {
    this.closed = true;
    for (const e of this.entries.values()) this.drop(e);
    this.entries.clear();
    this.watchers.clear();
  }

  private drop(e: Entry): void {
    if (e.book?.cover) this.source.revoke(e.book.cover.url);
  }

  /** The entry of [path], reading what it lacks; null when the vault has no such file. */
  private entry(path: string): Entry | null {
    const file = this.source.file(path);
    let e = this.entries.get(path);
    if (!file || this.closed) {
      // (Deleted or renamed: its cover is given back.)
      if (e) { this.drop(e); this.entries.delete(path); }
      return null;
    }
    if (e && e.stamp !== file.stamp) { this.drop(e); e = undefined; }
    if (!e) {
      e = { stamp: file.stamp, book: null, trouble: null, others: [], stale: true, opened: Promise.resolve(), busy: null };
      this.entries.set(path, e);
    }
    if (e.stale && !e.busy) {
      const mine = e, first = !mine.book && !mine.trouble;
      if (first) mine.opened = this.queue = this.queue.then(() => this.read(path, mine, file.size));
      const run = first ? mine.opened.then(() => this.reread(path, mine)) : this.reread(path, mine);
      mine.busy = run.finally(() => {
        mine.busy = null;
        // (Asked to look again while this one ran.)
        if (mine.stale && this.current(path, mine)) this.entry(path);
      });
    }
    return e;
  }

  /** The entry is still the one of its path: the file has not changed, and the shelf is open. */
  private current(path: string, e: Entry): boolean {
    return this.entries.get(path) === e;
  }

  private async read(path: string, e: Entry, size: number): Promise<void> {
    if (!this.current(path, e)) return;
    try {
      if (bookTooBig(size, this.source.phone)) throw new BookError('toobig');
      const bytes = await this.source.read(path);
      const book = openBook(bytes, this.source.phone), md5 = md5Of(bytes);
      const picture = book.cover === null ? null : book.picture(book.cover);
      if (!this.current(path, e)) return;
      e.book = { md5, chapters: book.chapters, cover: picture && { url: this.source.url(picture), size: picture.size } };
    } catch (err) {
      e.trouble = err instanceof BookError ? err.message.replace(/^Forma: /, '') : 'this book could not be opened.';
    }
    if (this.current(path, e)) this.told([path]);
  }

  private async reread(path: string, e: Entry): Promise<void> {
    e.stale = false;
    if (!e.book) return;
    const take = (others: Progress[]): void => {
      if (!this.current(path, e) || JSON.stringify(others) === JSON.stringify(e.others)) return;
      e.others = others;
      this.told([path]);
    };
    // (A folder on a slow drive can come after the others, or not at all. What is known of it stays: of each file the newest.)
    let some: Progress[] = [];
    const known = (): Progress[] => [...some, ...e.others].sort((a, b) => b.at - a.at).filter((p, i, all) => all.findIndex((q) => q.file === p.file) === i);
    take(await this.source.readings(path, e.book.md5, (s) => { some = s; if (e.others.length === 0) take(s); }).catch(known));
  }
}
