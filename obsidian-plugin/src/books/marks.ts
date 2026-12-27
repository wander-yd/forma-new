// Highlights in books, as devices tell each other of them (docs/design/read-highlights.md §4): `.reading/marks-<device>.json`
// beside the books. Each device writes a file of its own, with the highlights that were made or changed on it; what counts
// is worked out here from all of them. The rules are shared with the Reading app: a change to them is a change there too.
// Only calculates; the disk is obsidian/booktab.ts, when a file is written is ownmarks.ts, where words are is markplace.ts.

import { type Change, whole } from './ownprogress';
import { type ReadingFolder, num, str } from './progressfile';

export const COLOURS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange'] as const;
export type MarkColour = (typeof COLOURS)[number];

/** What a highlight's words are known by, on every device. Any of the first three can be missing. */
export interface MarkPlace {
  /** The chapter by its path in the zip and by its number in the reading order, and how far in its words these begin (0 to 1). */
  href: string | null;
  spine: number | null;
  progression: number | null;
  /** The words, a line a paragraph, and some 64 letters before and after them. */
  text: string;
  before: string;
  after: string;
}

/** One version of a highlight, as one file has it. */
export interface Mark extends MarkPlace {
  id: string;
  /** ms since 1970. Making and deleting are changes too. */
  changed: number;
  made: number;
  deleted: boolean;
  colour: MarkColour;
  /** What the person wrote; '' when nothing. */
  note: string;
  /** The name of its chapter, and of the device it was made on, for people. */
  chapter: string | null;
  device: string | null;
  /** The name of the file it is from. */
  file: string;
  /** As the file has it, also what this Forma does not know. */
  raw: Json;
}
type Json = Record<string, unknown>;

const FORMAT = 'reading-app-marks';
/** (Syncthing's conflict copy of a file counts too: a version that is not the latest does no harm, and one that is only there is not lost.) */
const NAME = /^marks-.*\.json$/i;
/** A file is the highlights of all books on one device: thousands of them fit. */
const MAX_SIZE = 20 * 1024 * 1024;
const ID = /^[\w-]{8,64}$/;
/** No time is later (ms): one that is counts as this. What is written over such a one is a little later still (`after`), and stays so. */
const LAST_TIME = Date.parse('9000-01-01T00:00:00Z'), LITTLE = 365 * 24 * 3600_000;

export const ownMarksName = (id: string): string => `marks-forma-${id}.json`;
/** Whether [name] is this device's file, or a copy Syncthing made of it. */
export const isOwnMarks = (name: string, id: string): boolean => name.toLowerCase().startsWith(`marks-forma-${id}`.toLowerCase());

const timeOf = (v: unknown): number | null => {
  const t = Date.parse(str(v));
  return Number.isFinite(t) ? (t > LAST_TIME + LITTLE ? LAST_TIME : t) : null;
};
/** Words as they are written: not trimmed, as they stand beside others. */
const words = (v: unknown): string => (typeof v === 'string' ? v : '');

/** One entry of the file called [file], of the device [device]. Null when it is not a highlight, or lacks what it must have. */
export function parseMark(raw: unknown, file: string, device: string | null): Mark | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const m = raw as Json, id = words(m.id), changed = timeOf(m.changed), deleted = m.deleted === true, text = words(m.text);
  if (!ID.test(id) || changed === null || (!deleted && text.trim() === '')) return null;
  const spine = num(m.spine, 0, 1e6);
  return {
    id, changed, made: timeOf(m.made) ?? changed, deleted, text, before: words(m.before), after: words(m.after),
    href: str(m.href) || null, spine: spine !== null && spine >= 1 && Number.isInteger(spine) ? spine : null, progression: num(m.progression, 0, 1),
    colour: COLOURS.find((c) => c === m.colour) ?? 'yellow', note: words(m.note).trim() === '' ? '' : words(m.note), chapter: str(m.chapter) || null,
    device: 'device' in m ? str(m.device) || null : device, file, raw: m,
  };
}

type Books = { md5: string; marks: unknown[]; raw: Json }[];
/** The file [text] taken apart; 'damaged' when it is none of ours or not whole, 'later' when a later version wrote it. */
function open(text: string): { data: Json; books: Books } | 'damaged' | 'later' {
  let data: Json | null;
  try { data = JSON.parse(text) as Json | null; } catch { return 'damaged'; }
  if (data?.format !== FORMAT) return 'damaged';
  if (data.version !== 1 || !Array.isArray(data.books)) return 'later';
  const books: Books = [];
  for (const b of data.books as (Json | null)[]) if (b && Array.isArray(b.marks)) books.push({ md5: str(b.md5).toLowerCase(), marks: b.marks, raw: b });
  return { data, books };
}

/** What the file called [file] says of the book [md5]; null when it cannot be read (half a file, or a later version). An entry with something missing is left out. */
export function parseMarks(text: string, file: string, md5: string): Mark[] | null {
  const f = open(text);
  if (typeof f === 'string') return null;
  const device = str(f.data.device) || null;
  return f.books.filter((b) => b.md5 === md5).flatMap((b) => b.marks.map((m) => parseMark(m, file, device)).filter((m) => m !== null));
}

/** All that the file [text], called [file], has, by book. */
export function booksIn(text: string, file: string): { book: { md5: string; title: string; author: string }; marks: Mark[] }[] {
  const f = open(text);
  if (typeof f === 'string') return [];
  const device = str(f.data.device) || null;
  return f.books.map((b) => ({ book: { md5: b.md5, title: str(b.raw.title), author: str(b.raw.author) }, marks: b.marks.map((m) => parseMark(m, file, device)).filter((m) => m !== null) }));
}

/** Everything the files in [folder] (a `.reading` folder) say of the book [md5]. [unread]: the files that could not be read now. */
export async function readMarks(files: ReadingFolder, folder: string, md5: string): Promise<{ marks: Mark[]; names: string[]; unread: string[] }> {
  const names = (await files.names(folder).catch(() => [])).filter((n) => NAME.test(n)).sort(), marks: Mark[] = [], unread: string[] = [];
  for (const name of names) {
    const path = `${folder}/${name}`;
    let found: Mark[] | null = null;
    try { if (await files.size(path) <= MAX_SIZE) found = parseMarks(await files.read(path), name, md5); } catch { /* gone, or being written */ }
    if (found === null) { unread.push(name); continue; }
    for (const m of found) marks.push(m);
  }
  return { marks, names, unread };
}

// ------------------------------------------------------------- which version counts

/** Whether [a] counts over [b], another version of the same highlight or another at the same place. Never by which was read first: that is not the same on every device. */
const over = (a: Mark, b: Mark): boolean => (a.changed !== b.changed ? a.changed > b.changed : a.file !== b.file ? a.file > b.file : a.id > b.id);

/** Adds [marks] to [all], which has of each highlight the version that counts. Whether anything is new. */
export function takeIn(all: Map<string, Mark>, marks: Iterable<Mark>): boolean {
  let news = false;
  for (const m of marks) {
    const had = all.get(m.id);
    if (!had || over(m, had)) { all.set(m.id, m); news = true; }
  }
  return news;
}

/** A highlight as it shows: one, however many devices marked the same words. */
export interface ShownMark<P> {
  /** Where it is in this copy of the book; null when its words are not found. */
  place: P | null;
  colour: MarkColour;
  note: string;
  /** What stands for it: the version changed last. */
  mark: Mark;
  /** All that are at this place: a change is written for each. */
  marks: Mark[];
  /** When it was made first, and on which device. */
  made: number;
  device: string | null;
}

/** Highlights by where they are. [find]: a place, with a key that is the same for the same first and last letter. */
function byPlace<P>(all: Iterable<Mark>, find: (m: Mark) => { key: string; place: P } | null): Map<string, { place: P | null; live: Mark[]; gone: Mark[] }> {
  const out = new Map<string, { place: P | null; live: Mark[]; gone: Mark[] }>();
  for (const m of all) {
    const found = m.text === '' ? null : find(m);
    // (Not found: those with the same words all round are at the same place. A deletion without words is at none.)
    const key = found?.key ?? (m.text === '' ? `id ${m.id}` : JSON.stringify([m.href ?? m.spine, letters(m.text), letters(m.before), letters(m.after)]));
    const at = out.get(key) ?? { place: found?.place ?? null, live: [], gone: [] };
    (m.deleted ? at.gone : at.live).push(m);
    out.set(key, at);
  }
  return out;
}

/** What two programs differ in when they write the words of one book: blanks, what is not seen, and the & that KOReader drops. */
export const BLANK = /[\s\p{Cc}\u00ad\u200b-\u200d\u2060\ufeff\ufffd&]/u;
const BLANKS = new RegExp(BLANK.source, 'gu');
export const letters = (s: string): string => s.replace(BLANKS, '');

/** The highlights to show, of [all] (the version that counts of each). */
export function shownMarks<P>(all: Iterable<Mark>, find: (m: Mark) => { key: string; place: P } | null): ShownMark<P>[] {
  const out: ShownMark<P>[] = [];
  for (const { place, live, gone } of byPlace(all, find).values()) {
    // Marked by another device too, which did not know that it was deleted, and nothing was changed or written since: it stays deleted.
    const deleted = Math.max(...gone.map((m) => m.changed), -Infinity);
    const marks = live.filter((m) => m.changed > deleted || m.note !== '').sort((a, b) => (over(a, b) ? -1 : 1));
    if (marks.length === 0) continue;
    const first = marks.reduce((a, b) => (b.made < a.made || (b.made === a.made && b.id < a.id) ? b : a));
    out.push({ place, colour: marks[0].colour, note: marks.find((m) => m.note !== '')?.note ?? '', mark: marks[0], marks, made: first.made, device: first.device });
  }
  return out;
}

// ------------------------------------------------------------- changing one

/** The time to write for a change at [now]: later than every version it is over, also when this device's clock is behind. */
const after = (now: number, marks: Iterable<Mark>): number => {
  let t = Math.min(now, LAST_TIME);
  for (const m of marks) t = Math.max(t, m.changed + 1);
  return t;
};

/** Everything known of the words [m] is on: its other versions and deletions too. */
export function atSamePlace<P>(all: Iterable<Mark>, m: MarkPlace, find: (m: Mark) => { key: string; place: P } | null): Mark[] {
  const probe = { ...m, id: '', changed: 0, made: 0, deleted: false, colour: 'yellow', note: '', chapter: null, device: null, file: '', raw: {} } as Mark;
  for (const g of byPlace([...all, probe], find).values()) if (g.live.includes(probe)) return [...g.live, ...g.gone].filter((x) => x !== probe);
  return [];
}

/** How this device writes: what its file is called, what it calls itself. */
export interface Writer { file: string; device: string | null }

const entry = (raw: Json, by: Writer): Mark => parseMark(raw, by.file, by.device)!;
const iso = (ms: number): string => new Date(ms).toISOString();

/** A new highlight, made [now]. [there]: what is known of the same words. */
export function newMark(id: string, place: MarkPlace, look: { colour: MarkColour; note: string; chapter: string | null }, now: number, there: Iterable<Mark>, by: Writer): Mark {
  const t = iso(after(now, there));
  return entry({
    id, href: place.href === null ? null : whole(place.href), spine: place.spine, progression: place.progression, text: whole(place.text), before: whole(place.before), after: whole(place.after),
    chapter: look.chapter === null ? null : whole(look.chapter), colour: look.colour, note: whole(look.note) || null, made: iso(Math.min(now, LAST_TIME)), changed: t,
  }, by);
}

/**
 * What to write when [shown] changes; [there]: everything known of the same words. Each of its marks gets the colour and the
 * note that show, so that it stays as it is seen whichever of them counts. Also puts back what was deleted.
 */
export function changed(shown: Pick<ShownMark<unknown>, 'marks' | 'colour' | 'note'>, to: { colour?: MarkColour; note?: string; deleted?: boolean }, now: number, there: Iterable<Mark>, by: Writer): Mark[] {
  const { marks } = shown, t = iso(after(now, [...marks, ...there]));
  // (A colour that is not known here stays what it is.)
  const colour = to.colour ?? marks.find((m) => m.colour === shown.colour)?.raw.colour ?? shown.colour, note = whole(to.note ?? shown.note) || null;
  return marks.map((m) => {
    // (Where and when it was made is told also when its own file is gone, or did not say.)
    const raw: Json = { ...m.raw, ...(m.file === by.file || 'device' in m.raw ? {} : { device: m.device }), ...(timeOf(m.raw.made) === null ? { made: iso(m.made) } : {}), changed: t };
    if (!to.deleted) return entry({ ...raw, colour, note }, by);
    // (Its words stay, by which another device knows what was deleted. What the person wrote does not.)
    for (const gone of ['note', 'colour', 'chapter']) delete raw[gone];
    return entry({ ...raw, deleted: true }, by);
  });
}

// ------------------------------------------------------------- this device's file

/** Its file cannot take a highlight: a later Forma wrote it. */
export class LaterFormat extends Error { constructor() { super('a newer Forma wrote the file'); } }

/** The file [now] (null: there is none) with [marks] of a book in it, each where it is later than what is there. The other books, and what a later Forma may have added, stay as they are. */
export function withMarks(now: string | null, book: { md5: string; title: string; author: string }, marks: Iterable<Mark>, device: string | null): Change {
  const f = now === null ? null : open(now);
  if (f === 'later') throw new LaterFormat();
  const had = f === null || f === 'damaged' ? { data: { format: FORMAT, version: 1 } as Json, books: [] as Books } : f;
  const mine = had.books.filter((b) => b.md5 === book.md5), list = mine.flatMap((b) => b.marks), where = new Map<string, number>();
  list.forEach((m, i) => { const id = words((m as Json | null)?.id); if (id !== '') where.set(id, i); });
  let news = false;
  for (const m of marks) {
    const i = where.get(m.id), there = i === undefined ? null : parseMark(list[i], m.file, null);
    if (there && there.changed >= m.changed) continue;
    news = true;
    if (i === undefined) { where.set(m.id, list.length); list.push(m.raw); } else list[i] = m.raw;
  }
  if (!news) return null;
  const one: Json = { ...mine[0]?.raw, md5: book.md5, title: whole(book.title), author: whole(book.author) || null, marks: list };
  const { device: _was, books: _books, ...more } = had.data;
  const all = Array.isArray(_books) ? _books as unknown[] : [], rest = new Set<unknown>(mine.map((b) => b.raw));
  // (A book keeps its place in the file, so that little of it changes for Syncthing.)
  const books = mine.length === 0 ? [...all, one] : all.flatMap((b) => (b === mine[0].raw ? [one] : rest.has(b) ? [] : [b]));
  return { text: `${JSON.stringify({ ...more, ...(device === null ? {} : { device }), books }, null, 1)}\n`, aside: f === 'damaged' };
}
