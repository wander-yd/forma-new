// Obsidian's side of the books (books/reader.ts and books/shelf.ts, docs/design/read-books.md): the tab beside the space, a
// phone's hand-over to another app, the bytes of a book, and where the files of the devices are. The book is never written, nor
// another device's file: only this computer's own two, its progress (books/ownprogress.ts) and its highlights
// (books/ownmarks.ts).

import type { App, TFile } from 'obsidian';
import type { Files } from '../core/files';
import type { FileOut, IconFn } from '../core/platform';
import { type Book, openBook } from '../books/epub';
import { type BookSpot, spotPart } from '../books/spot';
import { quoteNote } from '../bookquote';
import { md5 as md5Of } from '../books/md5';
import { PLACE_KEY, parseOwn } from '../books/follow';
import { BookShelf } from '../books/shelf';
import { type Mark, ownMarksName, readMarks } from '../books/marks';
import { type MarksRead, OwnMarks } from '../books/ownmarks';
import { Away, OwnProgress, computerName, deviceId, isOwnFile, readingOf } from '../books/ownprogress';
import { type Progress, type ReadingFolder, findReading, readProgress } from '../books/progressfile';
import { BookReader } from '../books/reader';
import { BookError, bookTooBig, bookTroubleText } from '../books/zip';
import type { KeyValue } from '../space/viewmemory';
import { plainDialogs } from '../ui/dialogs';
import { diskReading, ownMarksFile, ownProgressFile, vaultReading } from './books';
import { type NodeSide, obsidianFileOut, pageNodeSide } from './fileout';
import { WORD_VIEW } from './wordtypes';

export const BOOK_VIEW = 'forma-book-view';
export const isBook = (path: string): boolean => /\.epub$/i.test(path);

/** What a book tab needs of the plugin (main.ts). */
export interface BookSetup {
  /** What this device keeps: the place in each book, the text size. */
  kept: KeyValue;
  /** The folder the phone syncs books with, as set on this device; '' when none is. */
  folder(): string;
  /** Whether that was changed a moment ago, and may still be being typed. */
  folderNew?(): boolean;
  notice(message: string): void;
  own: OwnBookProgress;
}

/** Shows the file at [path] in a tab of [type] beside what is shown now: the tab it has already, else with the other books and Word files, else a new split. A book opens at [spot]. */
export async function openBeside(app: App, path: string, type: string, spot?: BookSpot): Promise<void> {
  const open = [BOOK_VIEW, WORD_VIEW].flatMap((t) => app.workspace.getLeavesOfType(t));
  const same = open.find((l) => (l.getViewState().state as { file?: unknown } | undefined)?.file === path);
  // (Said to the tab as Obsidian says it for a link clicked in a note: BookView.setEphemeralState.)
  const at = spot && { subpath: spotPart(spot) };
  if (same) {
    // (A tab not looked at since the app started has no reader yet.)
    await (same as { loadIfDeferred?(): Promise<void> }).loadIfDeferred?.();
    app.workspace.setActiveLeaf(same, { focus: true });
    if (at) same.setEphemeralState(at);
    return;
  }
  if (open[0]) app.workspace.setActiveLeaf(open[0]);
  const leaf = open[0] ? app.workspace.getLeaf('tab') : app.workspace.getLeaf('split', 'vertical');
  await leaf.setViewState({ type, state: { file: path }, active: true }, at);
}

/**
 * A phone does not read books here: the file at [path] goes to another app (the Reading app). Whether Android lets Obsidian
 * do that is not proven (design §9), so: the app's own "open with another app" first, the share sheet when that is not
 * there or fails, and words when neither can.
 */
export async function handBook(app: App, out: FileOut, path: string, notice: (message: string) => void, failed = 'Forma: this phone did not take the book. Open it in the Reading app from there.'): Promise<void> {
  const open = (app as unknown as { openWithDefaultApp?(path: string): unknown }).openWithDefaultApp;
  if (open) {
    try { await open.call(app, path); return; } catch { /* the share sheet next */ }
  }
  const sent = out.caps.share ? await out.share(path) : 'unsupported';
  if (sent !== 'shared' && sent !== 'cancelled') notice(failed);
}

/** What the cards of books on the spaces say and show: one for the whole plugin. */
export function bookShelf(app: App, files: Pick<Files, 'readBytes'>, setup: Pick<BookSetup, 'kept' | 'folder'> & { own: Pick<OwnBookProgress, 'id'> }, phone: boolean, node: NodeSide = pageNodeSide()): BookShelf {
  const at = (path: string): TFile | null => {
    const f = app.vault.getAbstractFileByPath(path);
    return f && 'stat' in f ? f as TFile : null;
  };
  return new BookShelf({
    phone,
    file: (path) => { const f = at(path); return f && { stamp: `${f.stat.mtime}:${f.stat.size}`, size: f.stat.size }; },
    read: (path) => files.readBytes(path),
    readings: (path, md5, early) => bookReadings(app, node, path, setup.folder(), md5, Date.now(), setup.own.id(), early),
    own: (md5) => parseOwn(setup.kept.get(PLACE_KEY + md5), Date.now()),
    url: (p) => URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: p.type })),
    revoke: (url) => URL.revokeObjectURL(url),
    now: () => Date.now(),
  });
}

/** The folder a person typed: without the quotes "Copy as path" puts round it, and without a slash at its end. */
export const cleanFolder = (typed: string): string => typed.trim().replace(/^"(.*)"$/, '$1').trim().replace(/(.)[\\/]+$/, '$1');

/** A `.reading` folder, and how its files are read; [disk]: its paths are whole ones, not the vault's. */
interface ReadingPlace { files: ReadingFolder; folder: string; disk: boolean }

/** Where the Books folder [set] can be: a whole path of this computer, or written for the vault ("/Books" can be either). */
function setPlaces(app: Pick<App, 'vault'>, node: NodeSide, set: string): ReadingPlace[] {
  const disk = /^(?:[a-z]:|\\\\|\/.)/i.test(set) ? diskReading(node) : null;
  return [...(disk ? [{ files: disk, folder: set, disk: true }] : []), { files: vaultReading(app.vault.adapter), folder: set.replace(/\\/g, '/').replace(/^\/+/, ''), disk: false }];
}

/** The `.reading` folder in the vault for the book at [path]: in its folder or one above it. */
async function bookPlace(app: Pick<App, 'vault'>, path: string): Promise<ReadingPlace | null> {
  const files = vaultReading(app.vault.adapter), folder = await findReading(files, path.slice(0, Math.max(0, path.lastIndexOf('/'))));
  return folder === null ? null : { files, folder, disk: false };
}

/** Every `.reading` folder in the vault for the book at [path], the nearest first: a nearer one can have turned up later. */
async function bookPlaces(app: Pick<App, 'vault'>, path: string): Promise<ReadingPlace[]> {
  const out: ReadingPlace[] = [];
  for (let at: string | null = path; at !== null;) {
    const p = await bookPlace(app, at);
    if (p) out.push(p);
    // (From what the folder is in, one up.)
    at = p && !atTop(p) ? p.folder.slice(0, p.folder.lastIndexOf('/')) : null;
  }
  return out;
}

/** The Books folder itself, and the `.reading` folder in it or above it. */
interface Books { books: ReadingPlace; reading: ReadingPlace | null }
/** The questions a drive has not answered yet: many cards ask at once, and each would hold up what else is read and saved. */
const asking = new WeakMap<NodeSide, Map<string, Promise<Books | null>>>();

/** Where the Books folder [set] is now; null when it is not there (a drive that is away). */
function booksPlace(app: Pick<App, 'vault'>, node: NodeSide, set: string): Promise<Books | null> {
  const open = asking.get(node) ?? new Map<string, Promise<Books | null>>(), look = async (): Promise<Books | null> => {
    const top = wholePath(app, { folder: '', disk: false })?.replace(/\/+$/, ''), inVault = (folder: string): boolean => top !== undefined && `${folder}/`.startsWith(`${top}/`);
    let books: ReadingPlace | null = null;
    for (const p of setPlaces(app, node, set)) {
      // (What is above a folder that is not there is another one's.)
      if (p.folder !== '' && !await p.files.exists(p.folder).catch(() => false)) continue;
      // (Outside the vault, with nothing in it: the folder that a drive is shown in once it is there. On Windows a drive has a letter.)
      if (p.disk && p.folder.startsWith('/') && !inVault(p.folder) && (await p.files.names(p.folder).catch(() => [])).length === 0) continue;
      const folder = await findReading(p.files, p.folder);
      if (folder !== null) return { books: p, reading: { ...p, folder } };
      books ??= p;
    }
    return books && { books, reading: null };
  };
  asking.set(node, open);
  let asked = open.get(set);
  if (!asked) { asked = look().finally(() => { open.delete(set); }); open.set(set, asked); }
  return asked;
}

/** At the top of the vault: it may be Forma's own, made for a highlight before the Books folder was set, and must not stand for the one the phone writes in. */
const atTop = (p: ReadingPlace): boolean => !p.disk && !p.folder.includes('/');

/** [work], or null when it is not done [ms] from now (a network drive that does not answer). */
async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer = 0;
  const late = new Promise<null>((done) => { timer = window.setTimeout(() => { done(null); }, ms); });
  try { return await Promise.race([work, late]); } finally { window.clearTimeout(timer); }
}

/** [p] as one path, however it is written. */
const pathOf = (app: Pick<App, 'vault'>, p: ReadingPlace): string => (wholePath(app, p) ?? p.folder).replace(/\\/g, '/').toLowerCase();

/** [p] as a path of this computer; null when the vault has none. */
const wholePath = (app: Pick<App, 'vault'>, p: Pick<ReadingPlace, 'folder' | 'disk'>): string | null =>
  (p.disk ? p.folder : (app.vault.adapter as { getFullPath?(p: string): string }).getFullPath?.(p.folder) ?? null);

/** So long is waited for a Books folder that does not answer (ms): for what others have read, and for highlights or a write. */
const SLOW = 30_000, PATIENT = 10_000;

/**
 * What the progress files of other devices say about the book at [path] (its [md5]), the newest first: those in the folder of
 * the book or above it, and where that is none or the one at the top of the vault, those of the Books folder [books] too.
 * [own]: the id of this device's file, which is passed over. [early]: hears what is known while the Books folder is still
 * asked. Throws [Away] when that does not answer.
 */
export async function bookReadings(app: Pick<App, 'vault'>, node: NodeSide, path: string, books: string, md5: string, now: number, own: string | null = null, early?: (some: Progress[]) => void): Promise<Progress[]> {
  const read = async (p: ReadingPlace): Promise<Progress[]> => (await readProgress(p.files, p.folder, now)).get(md5) ?? [];
  const theirs = (all: Progress[]): Progress[] => all.filter((p) => own === null || !isOwnFile(p.file, own)).sort((a, b) => b.at - a.at);
  const set = cleanFolder(books), near = await bookPlace(app, path);
  if (near && (set === '' || !atTop(near))) return theirs(await read(near));
  // (Both at once.)
  const other = set === '' ? Promise.resolve([]) : booksPlace(app, node, set).then((at) => (at?.reading && !(near && pathOf(app, at.reading) === pathOf(app, near)) ? read(at.reading) : []));
  const first = near ? await read(near) : [];
  if (near) early?.(theirs(first));
  const second = await within(other, SLOW);
  if (second === null) throw new Away();
  return theirs([...first, ...second]);
}

/** The `.reading` folders that highlights were written in for a Books folder, the last first: another may be set since. */
const WROTE_KEY = 'forma-marks-folders', WROTE_MOST = 4;
type Wrote = Pick<ReadingPlace, 'folder' | 'disk'>;
function wroteIn(kept: KeyValue): Wrote[] {
  try { return (JSON.parse(kept.get(WROTE_KEY) ?? '[]') as Wrote[]).filter((w) => typeof w.folder === 'string' && typeof w.disk === 'boolean'); } catch { return []; }
}
function wrote(kept: KeyValue, { folder, disk }: Wrote): void {
  const had = wroteIn(kept);
  if (had[0]?.folder === folder && had[0].disk === disk) return;
  // (Only a help: not when the device can keep nothing more.)
  try { kept.set(WROTE_KEY, JSON.stringify([{ folder, disk }, ...had.filter((w) => w.folder !== folder || w.disk !== disk)].slice(0, WROTE_MOST))); } catch { /* full */ }
}

/**
 * The highlights of the book [md5] at [path]. They are the person's own work, so every folder is looked in where this computer
 * may have written some: those of the book, at every level, the Books folder's, and that of one that was set before.
 * [file]: this computer's. [early] hears what the vault has.
 */
async function bookMarks(app: Pick<App, 'vault'>, node: NodeSide, path: string, books: string, before: Wrote[], md5: string, file: string | null, early: (marks: Mark[]) => void): Promise<MarksRead> {
  const read = async (p: ReadingPlace): Promise<{ at: ReadingPlace } & Awaited<ReturnType<typeof readMarks>>> => ({ at: p, ...await readMarks(p.files, p.folder, md5) });
  const set = cleanFolder(books), near = await bookPlaces(app, path), disk = diskReading(node), vault = vaultReading(app.vault.adapter);
  // (To find the folder and to read what is in it: each has its time.)
  const other = set === '' ? null : within(booksPlace(app, node, set), PATIENT).then((at) => (at?.reading ? within(read(at.reading), SLOW) : null));
  const old = before.flatMap((w) => (w.disk ? (disk ? [{ ...w, files: disk }] : []) : [{ ...w, files: vault }])).map((p) => within(read(p), PATIENT));
  const all = await Promise.all(near.map(read));
  early(all.flatMap((r) => r.marks));
  const [second, ...olds] = await Promise.all([other, ...old]);
  // (Where it writes now: see `place`.)
  const ours = near.length > 0 && (set === '' || !atTop(near[0])) ? all[0] : second, folder = ours && wholePath(app, ours.at);
  return {
    marks: [...all, second, ...olds].flatMap((r) => r?.marks ?? []),
    // (Only the very file: a copy that Syncthing made of it can be all that has a highlight, and people delete those.)
    own: file === null || !ours || ours.unread.includes(file) ? null : ours.marks.filter((m) => m.file === file),
    file: file === null || !folder ? null : `${folder}/${file}`,
  };
}

/** What this computer writes for the other devices: [id] is in the names of its files (null when there can be none here). */
export interface OwnBookProgress { id(): string | null; progress: OwnProgress; marks: OwnMarks }

export function ownBookProgress(app: Pick<App, 'vault'>, setup: Pick<BookSetup, 'kept' | 'folder' | 'folderNew' | 'notice'>, node: NodeSide = pageNodeSide()): OwnBookProgress {
  let computer = '';
  try { computer = computerName((node.req?.('os') as { hostname?(): string } | undefined)?.hostname?.() ?? ''); } catch { /* it has no name */ }
  /** The folder in the vault that was found for a book since Forma started, by the setting it was found with. */
  const found = new Map<string, ReadingPlace>();
  const id = (): string | null => (node.req ? deviceId(setup.kept, computer, () => crypto.randomUUID()) : null);
  const wait = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });
  const later = (run: () => void, ms: number): (() => void) => { const t = window.setTimeout(run, ms); return () => { window.clearTimeout(t); }; };
  /**
   * The folder to write in for the book at [path]: the one in its folder or above it, else the Books folder's when one is set,
   * else the one at the top of the vault. Where there is none it is null, or with [make] the one to make. Throws [Away] when
   * the Books folder is not there now, or without [make] when there was one before: what is to be written waits for it.
   */
  const place = async (path: string, make: boolean): Promise<ReadingPlace | null> => {
    const own = await bookPlace(app, path), set = cleanFolder(setup.folder()), key = JSON.stringify([set, path]);
    const known = (p: ReadingPlace): ReadingPlace => { if (!p.disk) found.set(key, p); return p; };
    if (own && !atTop(own)) return known(own);
    // (A path that is being typed is that of another folder, and one that was cleared is about to be.)
    if (setup.folderNew?.()) throw new Away();
    if (own && set === '') return known(own);
    const at = set === '' ? null : await within(booksPlace(app, node, set), PATIENT);
    if (at?.reading) {
      if (make) wrote(setup.kept, at.reading);
      return known(at.reading);
    }
    if (set !== '' && !at) throw new Away();
    if (own && !make) return own;
    const was = found.get(key), above = was?.folder.replace(/\/?[^/]*$/, '');
    if (was && !make) throw new Away();
    // (It was deleted, and is made again; unless what it was in has another name now.)
    if (was && (above === '' || await was.files.exists(above!).catch(() => false))) return was;
    if (!at) return make ? { files: vaultReading(app.vault.adapter), folder: '.reading', disk: false } : null;
    if (!make) throw new Away();
    const made = { ...at.books, folder: at.books.folder === '' ? '.reading' : `${at.books.folder}/.reading` };
    wrote(setup.kept, made);
    return made;
  };
  return {
    id,
    progress: new OwnProgress({
      device: computer || null,
      async file(path) {
        const own = id(), at = own === null ? null : await place(path, false), whole = at && wholePath(app, at);
        return own !== null && whole ? ownProgressFile(node, whole, own, wait) : null;
      },
      now: () => Date.now(),
      later,
      failed: (why) => { setup.notice(`Forma: your place in the book could not be written for your other devices. It is kept on this computer. (${why})`); },
    }),
    marks: new OwnMarks({
      kept: setup.kept,
      id,
      device: computer || null,
      async read(path, md5, early) {
        const own = id();
        return bookMarks(app, node, path, setup.folder(), wroteIn(setup.kept), md5, own === null ? null : ownMarksName(own), early);
      },
      async file(path) {
        const own = id();
        if (own === null) throw new Error('this device keeps nothing for Forma');
        const at = await place(path, true), whole = at && wholePath(app, at), file = whole && ownMarksFile(node, whole, own, wait);
        if (!file) throw new Error('the vault is not a folder of this computer');
        return file;
      },
      now: () => Date.now(),
      later,
      failed: (why, kept) => { setup.notice(`Forma: your highlights could not be written for your other devices. ${kept ? 'They are kept on this computer.' : 'They are lost when Forma closes.'} (${why})`); },
      damaged: () => { setup.notice('Forma: the file with the highlights of this computer was damaged. It is kept in the .reading folder, and a new one was begun.'); },
    }),
  };
}

/** Puts the book of [file] into [root]. Null when it cannot be shown: then [root] says why. */
export async function showBook(root: HTMLElement, app: App, files: Files, file: TFile, setup: BookSetup, icon: IconFn, gone: () => boolean): Promise<BookReader | null> {
  const say = (words: string): null => {
    const p = root.ownerDocument.createElement('p');
    p.textContent = words;
    p.style.padding = '24px';
    root.append(p);
    return null;
  };
  let book: Book, md5: string;
  try {
    if (bookTooBig(file.stat.size, false)) return say(bookTroubleText('toobig'));
    const bytes = new Uint8Array(await app.vault.readBinary(file));
    if (gone()) return null;
    book = openBook(bytes, false);
    md5 = md5Of(bytes);
  } catch (e) {
    if (gone()) return null;
    return say(e instanceof BookError ? e.message : 'Forma: this book could not be opened.');
  }
  const node = pageNodeSide(), win = (): Window => root.ownerDocument.defaultView!;
  const reader = new BookReader(root, book, md5, {
    kept: setup.kept,
    readings: (early) => bookReadings(app, node, file.path, setup.folder(), md5, Date.now(), setup.own.id(), early),
    progress: (own) => { setup.own.progress.save(file.path, readingOf(book, md5, own, file.basename)); },
    icon,
    quote: (q) => quoteNote(q, app.metadataCache.fileToLinktext?.(file, '', false) ?? file.path),
    web: (url) => {
      void plainDialogs(root.ownerDocument).confirm(`Open this address in the browser?\n${url}`, 'Open').then((yes) => { if (yes) win().open(url, '_blank'); });
    },
    elsewhere: () => { void obsidianFileOut(app, files, false, node).openDefault(file.path).then((ok) => { if (!ok) setup.notice('Forma: could not open the file.'); }); },
    now: () => Date.now(),
  });
  await reader.start();
  return reader;
}
