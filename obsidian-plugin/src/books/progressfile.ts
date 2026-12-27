// The files in which devices say how far a book is read (docs/design/read-books.md §5): `.reading/progress-<device>.json` in
// the folder of the books, written by the Reading app on a phone and carried over by Syncthing. This only reads them:
// it is given nothing it could write with. Forma's own file is written by ownprogress.ts.

import { type Chapter, type Place, placeAt, readTo } from './percent';

/** How far one device has read one book. */
export interface Progress {
  /** Of the whole file, in small letters: how a book is known. */
  md5: string;
  title: string;
  author: string | null;
  /** 0 to 100. */
  percent: number;
  /** The same not rounded, from 0 to 1, where the device writes it. */
  fraction: number | null;
  /** When a page was last turned there (ms since 1970), never later than now. */
  at: number;
  finished: boolean;
  /** The chapter by its path in the zip, by its number in the reading order (from 1), and how far in it (0 to 1). A book made from a MOBI has none of the three. */
  href: string | null;
  spine: number | null;
  progression: number | null;
  /** The file this is from ("progress-phone.json"), and what the device calls itself. */
  file: string;
  device: string | null;
}

/** What is needed of the folder with the books. */
export interface ReadingFolder {
  exists(path: string): Promise<boolean>;
  /** The files directly in [folder], by name. */
  names(folder: string): Promise<string[]>;
  /** Bytes. */
  size(path: string): Promise<number>;
  read(path: string): Promise<string>;
}

const FOLDER = '.reading';
/** A file that is still being written has another name. Syncthing's conflict copy of a file is no device of its own. */
const NAME = /^progress-(?!.*\.sync-conflict-).*\.json$/i;
const MAX_SIZE = 5 * 1024 * 1024;

export const num = (v: unknown, least: number, most: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(least, v)) : null);
export const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** What the file called [file] with the words [text] says; [now] in ms. Null when it cannot be read (half a file, or a newer format): nothing is guessed. A book with something missing is left out. */
export function parseProgress(text: string, file: string, now: number): Progress[] | null {
  let data: Record<string, unknown> | null;
  try { data = JSON.parse(text) as Record<string, unknown> | null; } catch { return null; }
  if (data?.format !== 'reading-app-progress' || data.version !== 1 || !Array.isArray(data.books)) return null;
  const device = str(data.device) || null;
  const out: Progress[] = [];
  for (const b of data.books as (Record<string, unknown> | null)[]) {
    const md5 = str(b?.md5).toLowerCase(), percent = num(b?.percent, 0, 100), at = Date.parse(str(b?.lastRead));
    if (!b || !/^[0-9a-f]{32}$/.test(md5) || percent === null || !Number.isFinite(at)) continue;
    const spine = num(b.spine, 0, 1e6);
    out.push({
      md5, title: str(b.title), author: str(b.author) || null, percent, fraction: num(b.fraction, 0, 1), at: Math.min(at, now), finished: b.finished === true,
      href: str(b.href) || null, spine: spine !== null && spine >= 1 && Number.isInteger(spine) ? spine : null, progression: num(b.progression, 0, 1), file, device,
    });
  }
  return out;
}

/** The `.reading` folder for books in [folder]: in it, or in a folder above it. Null when there is none (none is made). [folder] is as [files] has its paths: from the top of the vault ('' for the top itself), or whole ("C:\\Books", "/home/me/books"). */
export async function findReading(files: ReadingFolder, folder: string): Promise<string | null> {
  const windows = /^(?:[a-z]:|\\\\)/i.test(folder);
  const path = (windows ? folder.replace(/\\/g, '/') : folder).replace(/\/+$/, ''), parts = path.split('/');
  // How many parts are the top of a whole path: //server/share, C: or nothing before the first slash. Above that there is nothing of it.
  const top = path.startsWith('//') ? 4 : windows || folder.startsWith('/') ? 1 : 0;
  for (let n = folder === '' ? 0 : parts.length; n >= top; n--) {
    const own = [...parts.slice(0, n), FOLDER].join('/');
    if (await there(files, own)) return own;
  }
  return null;
}
const there = (files: ReadingFolder, path: string): Promise<boolean> => files.exists(path).catch(() => false);

/** Everything the files in [folder] (a `.reading` folder) say, by book, the newest reading first. A file that cannot be read is passed over: it is looked at again the next time. */
export async function readProgress(files: ReadingFolder, folder: string, now: number): Promise<Map<string, Progress[]>> {
  const out = new Map<string, Progress[]>();
  const names = (await files.names(folder).catch(() => [])).filter((n) => NAME.test(n)).sort();
  for (const name of names) {
    const path = `${folder}/${name}`;
    let found: Progress[] | null = null;
    try { if (await files.size(path) <= MAX_SIZE) found = parseProgress(await files.read(path), name, now); } catch { /* gone, or being written */ }
    // (One reading of each book for each device: its newest.)
    const own = new Map<string, Progress>();
    for (const p of found ?? []) if (p.at > (own.get(p.md5)?.at ?? -Infinity)) own.set(p.md5, p);
    for (const p of own.values()) { const list = out.get(p.md5); if (list) list.push(p); else out.set(p.md5, [p]); }
  }
  for (const list of out.values()) list.sort((a, b) => b.at - a.at);
  return out;
}

/** The chapter [p] names by its path, else by its number; -1 when it is not in this book. */
export function chapterOf(chapters: Chapter[], p: Pick<Progress, 'href' | 'spine'>): number {
  const numbered = p.spine === null ? -1 : chapters.findIndex((c) => c.spine === p.spine);
  const named = p.href === null ? -1 : chapterAt(chapters, p.href);
  // (A file can be in the order more than once: then its number says which.)
  return named < 0 || chapters[numbered]?.path === chapters[named].path ? numbered : named;
}

/** The place in the book [p] means: by its chapter, else by how much is read. */
export function placeOf(chapters: Chapter[], p: Progress): Place {
  const chapter = chapterOf(chapters, p);
  if (chapter >= 0 && p.progression !== null) return { chapter, at: p.progression };
  // How far in the chapter is not said: how much of the book is read says it, if that is in this chapter.
  const share = p.fraction ?? p.percent / 100, byShare = placeAt(chapters, share);
  if (chapter < 0 || byShare.chapter === chapter) return byShare;
  // (At its end the share can be that of the next chapter, being rounded. Of a chapter so short that its start fits too, nothing is skipped.)
  const off = p.fraction === null ? 0.005 : 1e-6, from = readTo(chapters, { chapter, at: 0 }), to = readTo(chapters, { chapter, at: 1 });
  return { chapter, at: from !== null && to !== null && share > to - off && share <= to + off && share > from + off ? 1 : 0 };
}

/** The chapter [href] names, or -1. (It has no #… part, so a # is one in the name; only where there is no such name it is taken for one.) */
export function chapterAt(chapters: Chapter[], href: string): number {
  const whole = chapters.findIndex((c) => c.path === href);
  if (whole >= 0) return whole;
  const path = href.split('#')[0].replace(/^\/+/, '');
  let plain = path;
  try { plain = decodeURIComponent(path); } catch { /* as it is written */ }
  for (const same of [(c: Chapter) => c.path === path, (c: Chapter) => c.path === plain, (c: Chapter) => c.path.toLowerCase() === plain.toLowerCase()]) {
    const i = chapters.findIndex(same);
    if (i >= 0) return i;
  }
  return -1;
}
