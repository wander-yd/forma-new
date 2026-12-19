// What the page list on the right of a space shows and keeps (docs/design/page-tree.md, PT2). Only calculates: no page, no
// Obsidian. The drawing is mapview/pagelist.ts; the tree, the rows and the fold are pagetree.ts.
//
// Kept on this device, never in a file (two devices keep their own): whether the list is open, how wide it is, what is
// folded. A folder is listed only where it holds a Forma file (the vault's empty folders have nothing to show).

import {
  type Fold, type PageFile, type Row, type TreeMark, type TreeWrite, NO_FOLD, insertAfter, isListed, listRows, makeSubpage, moveDown, moveUp,
  nameOf, promote, removePage, revealed, treeOfFolder, visibleRows,
} from './pagetree';
import { cleanName } from './store/filename';

/** The folder of [path] ('' for the top of the vault). */
const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** Every folder that holds a listed Forma file, and every folder above one ("a/b/X.forma" gives "a" and "a/b"). */
export function foldersOf(files: readonly PageFile[]): string[] {
  const out = new Set<string>();
  for (const file of files) {
    if (!isListed(file.path)) continue;
    for (let d = dirOf(file.path); d !== '' && !out.has(d); d = dirOf(d)) out.add(d);
  }
  return [...out];
}

/** The folder above [dir] ('' is the top of the vault), null for the top of the vault itself. */
export function parentDir(dir: string): string | null {
  return dir === '' ? null : dirOf(dir);
}

/** What the head of the list calls the folder [dir]: its name; the top of the vault has none. */
export function dirName(dir: string): string {
  return dir === '' ? 'Pages' : dir.slice(dir.lastIndexOf('/') + 1);
}

/** The lines that show for the folder [dir], and the fold with what holds the page [open] unfolded (a page, a folder, or none). */
export function shownRows(files: readonly PageFile[], dir: string, fold: Fold, open: string | null): { rows: Row[]; fold: Fold } {
  const all = listRows([...files], foldersOf(files), dir);
  const next = open === null ? fold : revealed(all, fold, open);
  return { rows: visibleRows(all, next), fold: next };
}

// ---------------------------------------------------------------- what is kept on this device

/** How wide the list may be (px), and how wide it starts. */
export const LIST_WIDTH = { min: 160, max: 420, start: 240 };
/** A window narrower than this starts with the list closed (it would cover the page); wider ones start open. */
export const NARROW = 700;
/** The most folds kept of each kind (the newest stay). */
export const KEPT_MAX = 500;
/** The key the list is kept under (the page's own storage, see ScreenShell.memory). */
export const KEPT_KEY = 'forma-page-list';

/** The width, kept between the least and the most, and no more than 40 % of a narrow window ([room] px) unless that is under the least. */
export function clampWidth(width: number, room: number): number {
  const most = Math.max(LIST_WIDTH.min, Math.min(LIST_WIDTH.max, Math.floor(room * 0.4)));
  return Math.round(Math.min(most, Math.max(LIST_WIDTH.min, width)));
}

/** Does a space [width] px wide start with the list open? */
export function startsOpen(width: number): boolean {
  return width >= NARROW;
}

/** What is kept: [open] and [width] when the person chose them (undefined: not chosen yet), what is folded. */
export interface Kept { open?: boolean; width?: number; fold: Fold }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-KEPT_MAX) : []);

/** What was kept in [text] (null, or anything that is not understood, keeps nothing). */
export function readKept(text: string | null): Kept {
  let v: unknown;
  try { v = text === null ? null : JSON.parse(text); } catch { v = null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { fold: NO_FOLD };
  const { open, width, fold } = v as { open?: unknown; width?: unknown; fold?: { closed?: unknown; open?: unknown } };
  const out: Kept = { fold: { closed: strings(fold?.closed), open: strings(fold?.open) } };
  if (typeof open === 'boolean') out.open = open;
  if (typeof width === 'number' && Number.isFinite(width)) out.width = Math.round(Math.min(LIST_WIDTH.max, Math.max(LIST_WIDTH.min, width)));
  return out;
}

/** [kept] as the text that is stored. */
export function keptText(kept: Kept): string {
  return JSON.stringify({ ...kept, fold: { closed: kept.fold.closed.slice(-KEPT_MAX), open: kept.fold.open.slice(-KEPT_MAX) } });
}

// ---------------------------------------------------------------- what the menu and keys write (PT3)

/** What each action of the list's menu would write for the page [path] (null: it cannot be done there, so it is greyed). */
export interface PlaceActions {
  /** Move Up, Move Down: swap with the page above / below on its level. */
  up: TreeWrite[] | null;
  down: TreeWrite[] | null;
  /** Make Subpage: the last subpage of the page above it on its level. */
  sub: TreeWrite[] | null;
  /** Promote Subpage: one level up, staying where it is in the list. */
  promote: TreeWrite[] | null;
}

/** What Move Up, Move Down, Make Subpage and Promote Subpage would write for [path], among the pages of its folder. */
export function placeActions(files: readonly PageFile[], path: string): PlaceActions {
  const tree = treeOfFolder([...files], dirOf(path));
  const some = (w: TreeWrite[] | null): TreeWrite[] | null => (w && w.length > 0 ? w : null);
  return { up: some(moveUp(tree, path)), down: some(moveDown(tree, path)), sub: some(makeSubpage(tree, path)), promote: some(promote(tree, path)) };
}

/** What deleting the page [path] writes: its subpages take its place, one level up (page-tree.md §6, deviation c). */
export function deleteWrites(files: readonly PageFile[], path: string): TreeWrite[] {
  return removePage(treeOfFolder([...files], dirOf(path)), path) ?? [];
}

/** A free path for a new page in [dir]: "Untitled.forma", then "Untitled 1.forma", … ([taken] compares as the disk does). */
export function freePagePath(dir: string, taken: (path: string) => boolean): string {
  const base = dir === '' ? '' : `${dir}/`;
  for (let i = 0; ; i++) {
    const path = `${base}Untitled${i === 0 ? '' : ` ${i}`}.forma`;
    if (!taken(path)) return path;
  }
}

/**
 * A new page [path] in its folder, right after the page [after] on its level (null: last at the top): its own place,
 * and what the other pages must write first (usually nothing). null when it cannot go there.
 */
export function newPagePlace(files: readonly PageFile[], path: string, after: string | null): { mark: TreeMark; others: TreeWrite[] } | null {
  const tree = treeOfFolder([...files], dirOf(path));
  const file: PageFile = { path, id: '', kind: 'page', created: '', tree: null };
  const writes = insertAfter(tree, file, after !== null && dirOf(after) === dirOf(path) ? after : null);
  const own = writes?.find((w) => w.path === path);
  if (!writes || !own?.mark) return null;
  return { mark: own.mark, others: writes.filter((w) => w.path !== path) };
}

/**
 * Where page [path] goes when the person types [typed] as its name: the same folder and extension. 'same' when nothing
 * changes; 'empty' when the name gives none (only symbols a file name cannot hold, a name the system keeps for itself);
 * 'taken' when another file has it ([taken] compares as the disk does: a change of case alone is not taken).
 */
export function renameTarget(path: string, typed: string, taken: (path: string) => boolean): { to: string } | 'same' | 'empty' | 'taken' {
  const name = cleanName(typed, true);
  if (name === '') return 'empty';
  if (name === nameOf(path)) return 'same';
  const ext = path.slice(path.lastIndexOf('.'));
  const dir = dirOf(path);
  const to = `${dir === '' ? '' : `${dir}/`}${name}${ext}`;
  if (to.toLowerCase() !== path.toLowerCase() && taken(to)) return 'taken';
  return { to };
}

/** [files] with the marks of [writes] put on them (what the list shows while the files are written). */
export function withWrites(files: readonly PageFile[], writes: readonly TreeWrite[]): PageFile[] {
  const by = new Map(writes.map((w) => [w.path, w.mark]));
  return files.map((f) => (by.has(f.path) ? { ...f, tree: by.get(f.path) ?? null } : f));
}
