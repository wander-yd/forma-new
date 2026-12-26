// Obsidian's side of the books (books/reader.ts and books/shelf.ts, docs/design/read-books.md): the tab beside the space, a
// phone's hand-over to another app, the bytes of a book, and where the progress files are. The book is never written, nor
// another device's progress file: only this computer's own (books/ownprogress.ts), into a `.reading` folder that is there.

import type { App, TFile } from 'obsidian';
import type { Files } from '../core/files';
import type { FileOut, IconFn } from '../core/platform';
import { type Book, openBook } from '../books/epub';
import { type BookSpot, spotPart } from '../books/spot';
import { quoteNote } from '../bookquote';
import { md5 as md5Of } from '../books/md5';
import { PLACE_KEY, parseOwn } from '../books/follow';
import { BookShelf } from '../books/shelf';
import { Away, OwnProgress, computerName, deviceId, isOwnFile, readingOf } from '../books/ownprogress';
import { type Progress, type ReadingFolder, findReading, readProgress } from '../books/progressfile';
import { BookReader } from '../books/reader';
import { BookError, bookTooBig, bookTroubleText } from '../books/zip';
import type { KeyValue } from '../space/viewmemory';
import { plainDialogs } from '../ui/dialogs';
import { diskReading, ownFile, vaultReading } from './books';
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
    readings: (path, md5) => bookReadings(app, node, path, setup.folder(), md5, Date.now(), setup.own.id()),
    own: (md5) => parseOwn(setup.kept.get(PLACE_KEY + md5), Date.now()),
    url: (p) => URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: p.type })),
    revoke: (url) => URL.revokeObjectURL(url),
    now: () => Date.now(),
  });
}

/** The folder a person typed: without the quotes "Copy as path" puts round it, and without a slash at its end. */
export const cleanFolder = (typed: string): string => typed.trim().replace(/^"(.*)"$/, '$1').trim().replace(/(.)[\\/]+$/, '$1');

/** The `.reading` folder for the book at [path], and how its files are read; [disk]: its paths are whole ones, not the vault's. Null when there is none. */
async function readingFolder(app: Pick<App, 'vault'>, node: NodeSide, path: string, books: string): Promise<{ files: ReadingFolder; folder: string; disk: boolean } | null> {
  const vault = vaultReading(app.vault.adapter);
  let files = vault;
  // The folder of the book, or one above it; else the Books folder.
  let folder = await findReading(vault, path.slice(0, Math.max(0, path.lastIndexOf('/'))));
  const set = cleanFolder(books);
  if (folder === null && set !== '') {
    const disk = /^(?:[a-z]:|\\\\|\/)/i.test(set) ? diskReading(node) : null;
    if (disk) { files = disk; folder = await findReading(disk, set); }
    // (Not on the disk, or written for the vault: "/Books" can be either.)
    if (folder === null) { files = vault; folder = await findReading(vault, set.replace(/\\/g, '/').replace(/^\/+/, '')); }
  }
  return folder === null ? null : { files, folder, disk: files !== vault };
}

/** What the progress files of other devices say about the book at [path] (its [md5]), the newest first. [books]: the Books folder setting; [own]: the id of this device's file, which is passed over. */
export async function bookReadings(app: Pick<App, 'vault'>, node: NodeSide, path: string, books: string, md5: string, now: number, own: string | null = null): Promise<Progress[]> {
  const at = await readingFolder(app, node, path, books);
  const all = at === null ? [] : (await readProgress(at.files, at.folder, now)).get(md5) ?? [];
  return own === null ? all : all.filter((p) => !isOwnFile(p.file, own));
}

/** This computer's own progress file: [id] is in its name (null when there can be none here). */
export interface OwnBookProgress { id(): string | null; progress: OwnProgress }

export function ownBookProgress(app: Pick<App, 'vault'>, setup: Pick<BookSetup, 'kept' | 'folder' | 'notice'>, node: NodeSide = pageNodeSide()): OwnBookProgress {
  let computer = '';
  try { computer = computerName((node.req?.('os') as { hostname?(): string } | undefined)?.hostname?.() ?? ''); } catch { /* it has no name */ }
  /** The books a folder was found for since Forma started: one that is gone comes back. */
  const found = new Set<string>();
  const id = (): string | null => (node.req ? deviceId(setup.kept, computer, () => crypto.randomUUID()) : null);
  return {
    id,
    progress: new OwnProgress({
      device: computer || null,
      async file(path) {
        const own = id(), at = own === null ? null : await readingFolder(app, node, path, setup.folder());
        if (own === null) return null;
        if (at === null) {
          if (found.has(path) || cleanFolder(setup.folder()) !== '') throw new Away();
          return null;
        }
        found.add(path);
        const whole = at.disk ? at.folder : (app.vault.adapter as { getFullPath?(p: string): string }).getFullPath?.(at.folder);
        return whole ? ownFile(node, whole, own, (ms) => new Promise((r) => { window.setTimeout(r, ms); })) : null;
      },
      now: () => Date.now(),
      later: (run, ms) => { const t = window.setTimeout(run, ms); return () => { window.clearTimeout(t); }; },
      failed: (why) => { setup.notice(`Forma: your place in the book could not be written for your other devices. It is kept on this computer. (${why})`); },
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
    readings: () => bookReadings(app, node, file.path, setup.folder(), md5, Date.now(), setup.own.id()),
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
