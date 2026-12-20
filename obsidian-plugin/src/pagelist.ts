// What the page list on the right of a space shows and keeps (docs/design/page-tree.md, PT2). Only calculates: no page, no
// Obsidian. The drawing is mapview/pagelist.ts; the tree, the rows and the fold are pagetree.ts.
//
// Kept on this device, never in a file (two devices keep their own): whether the list is open, how wide it is, what is
// folded. A folder is listed only where it holds a Forma file (the vault's empty folders have nothing to show).

import {
  type Fold, type PageFile, type Row, type TreeMark, type TreeWrite, NO_FOLD, insertAfter, isListed, listRows, makeSubpage, moveDown, moveUp,
  moveTo, nameOf, pageWithSubpages, promote, removePage, revealed, treeOfFolder, visibleRows,
} from './pagetree';
import { cleanName } from './store/filename';
import { conflictOriginal } from './store/saves';
import { uniqueName } from './attach/names';
import { COPY_FOLDER, inFolder } from './search/folder';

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

// ---------------------------------------------------------------- dragging a page (PT4)

/** Where a dragged page would land: the line the blue bar is drawn at, and what writing the drop writes. */
export interface DropSpot {
  /** The bar is drawn between line [gap] - 1 and line [gap] of the lines on screen (0: above the first). */
  gap: number;
  /** The level of the bar (the page's level once it is there). */
  depth: number;
  /** The upper page it would land under (null: at the top of its folder), and the page of that level it would land before (null: last). */
  parent: string | null;
  before: string | null;
  /** The files to write; [] when the page lands where it is. */
  writes: TreeWrite[];
}

/**
 * Where the page [dragged] lands when it is dropped in the gap [gap] between two lines of [rows] (what is on screen: 0 is above the
 * first line, rows.length below the last), asking for the level [wanted] (the page's own level when the pointer goes straight
 * up and down, one more or less for each step to the right or left). The level is kept to what fits there: the level of the
 * line below the gap up to one deeper than the line above it. The gap over the dragged page or its own subpages is the place
 * it has (it is never put under itself or its own subpage). null when no page of this folder can land there: an .xmind
 * (it has no place), a gap among the lines of another folder or below an .xmind, a page that cannot have subpages yet.
 */
export function dropSpot(rows: readonly Row[], files: readonly PageFile[], dragged: string, gap: number, wanted: number): DropSpot | null {
  const s = rows.findIndex((r) => r.kind !== 'folder' && r.path === dragged);
  if (s < 0 || rows[s].kind === 'xmind') return null;
  let e = s + 1; // the page and its subpages (the lines below it that are deeper)
  while (e < rows.length && rows[e].depth > rows[s].depth) e++;
  const dir = dirOf(dragged);
  const there = (r: Row | undefined): r is Row => !!r && r.kind !== 'folder' && dirOf(r.path) === dir;
  const block = rows.filter(there);
  const base = block.reduce((m, r) => Math.min(m, r.depth), Infinity);
  const rest = [...rows.slice(0, s), ...rows.slice(e)];
  const g = Math.max(0, Math.min(rows.length, Math.round(gap)));
  const at = g <= s ? g : g >= e ? g - (e - s) : s;
  const above = rest[at - 1];
  const below = rest[at];
  const aboveOk = there(above) && above.kind !== 'xmind';
  const belowOk = there(below) && below.kind !== 'xmind';
  if (!aboveOk && !belowOk) return null;
  const least = belowOk ? below.depth : base;
  const most = aboveOk ? above.depth + 1 : base;
  const depth = Math.max(least, Math.min(most, Math.round(wanted)));
  let parent: string | null = null;
  if (depth > base) { // the line above or the page of it that is one level up from [depth]
    let up: Row | undefined = above;
    while (up && up.depth > depth - 1) up = rest.find((r) => r.key === up!.parentKey);
    if (!up) return null;
    parent = up.path;
  }
  const before = belowOk && below.depth === depth ? below.path : null;
  const writes = moveTo(treeOfFolder([...files], dir), dragged, parent, before);
  if (!writes) return null;
  return { gap: at <= s ? at : at + (e - s), depth, parent, before, writes };
}

/** What dropping the page [dragged] at [spot] writes with [files] as they are now (the spot's upper page and the page it lands before are looked up again); null when they are gone. */
export function dropWrites(files: readonly PageFile[], dragged: string, spot: Pick<DropSpot, 'parent' | 'before'>): TreeWrite[] | null {
  return moveTo(treeOfFolder([...files], dirOf(dragged)), dragged, spot.parent, spot.before);
}

// ---------------------------------------------------------------- cut, copy, paste, Move or Copy (PT5)

/** What the list's Cut or Copy holds: the page (by its path and its central Node's id, so a rename since is followed). */
export interface PageClip { mode: 'cut' | 'copy'; path: string; id: string }

/** Where a paste lands: right after the page [after] (its level, its folder), or last at the top of the folder [dir]. */
export type PasteSpot = { after: string } | { dir: string };

/** A file that goes from [from] to [to] (moved, or copied). */
export interface FileMove { from: string; to: string }

/**
 * What a paste does. 'place': the page stays in its folder, only places are written (as Move Up or a drag). 'move' and
 * 'copy': the page and its subpages go to the folder [dir] ([files]: the page first, then its subpages in list order);
 * the page lands with the place [top]; [others]: pages of that folder whose places are written first (pages never
 * placed, around the spot: usually none); [along]: the conflict copies of the moved pages, which go with them.
 */
export type PastePlan =
  | { kind: 'place'; path: string; writes: TreeWrite[] }
  | { kind: 'move' | 'copy'; dir: string; files: FileMove[]; top: TreeMark; others: TreeWrite[]; along: FileMove[] };

/** Why a paste cannot be done: the page is gone, it is an .xmind, it would go under itself, the spot is gone. */
export type PasteRefusal = 'gone' | 'xmind' | 'itself' | 'spot';

const join = (dir: string, name: string): string => (dir === '' ? name : `${dir}/${name}`);
const baseOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The page [clip] names among [files]: the one at its path with its id, else the one with its id (renamed or moved since), else the one at its path. */
export function clipFile(files: readonly PageFile[], clip: Pick<PageClip, 'path' | 'id'>): PageFile | null {
  const listed = files.filter((f) => isListed(f.path));
  const at = listed.find((f) => f.path === clip.path);
  if (at && (clip.id === '' || at.id === clip.id)) return at;
  const byId = clip.id === '' ? [] : listed.filter((f) => f.id === clip.id);
  if (byId.length === 1) return byId[0];
  return at ?? null;
}

/**
 * What pasting the page [clip] at [spot] does, with [files] as they are now. [taken]: is a file at that path, or one whose
 * name differs only in case (the disk). Cut into its own folder: its place only (the files stay). Cut into another folder:
 * the page and its subpages move there (a name taken there gets " 1"), their places among themselves kept (their upper
 * page goes with them), nothing in the old folder written. Copy: new files beside the spot, with the same rule for names.
 */
export function pastePlan(files: readonly PageFile[], clip: PageClip, spot: PasteSpot, taken: (path: string) => boolean): PastePlan | PasteRefusal {
  const all = [...files];
  const src = clipFile(all, clip);
  if (!src) return 'gone';
  if (src.kind === 'xmind') return 'xmind';
  const from = dirOf(src.path);
  let after: string | null = null;
  let dir: string;
  if ('after' in spot) {
    const a = all.find((f) => f.path === spot.after && isListed(f.path));
    if (!a || a.kind === 'xmind') return 'spot';
    after = a.path;
    dir = dirOf(a.path);
  } else {
    dir = spot.dir;
  }
  if (clip.mode === 'cut' && dir === from) {
    if (after === src.path) return { kind: 'place', path: src.path, writes: [] };
    const tree = treeOfFolder(all, dir);
    let parent: string | null = null;
    let before: string | null = null;
    if (after !== null) {
      const n = tree.nodes.get(after)!;
      parent = n.parent?.file.path ?? null;
      const level = n.parent ? n.parent.kids : tree.roots.filter((r) => r.file.kind !== 'xmind');
      before = level.slice(level.indexOf(n) + 1).find((k) => k.file.path !== src.path)?.file.path ?? null;
    }
    const writes = moveTo(tree, src.path, parent, before);
    return writes ? { kind: 'place', path: src.path, writes } : 'itself';
  }
  const going = pageWithSubpages(treeOfFolder(all, from), src.path);
  const chosen = new Set<string>();
  const free = (path: string): boolean => !taken(path) && !chosen.has(path.toLowerCase()) && !all.some((f) => f.path.toLowerCase() === path.toLowerCase());
  const moves: FileMove[] = going.map((p) => {
    const to = join(dir, uniqueName(baseOf(p), (n) => !free(join(dir, n))));
    chosen.add(to.toLowerCase());
    return { from: p, to };
  });
  const head: PageFile = { ...src, path: moves[0].to, tree: null };
  const writes = insertAfter(treeOfFolder(all, dir), head, after);
  const own = writes?.find((w) => w.path === head.path);
  if (!writes || !own?.mark) return 'spot';
  const along: FileMove[] = [];
  if (clip.mode === 'cut') {
    for (const m of moves) {
      for (const c of all) {
        if (dirOf(c.path) !== from || conflictOriginal(c.path) !== m.from) continue;
        const stem = nameOf(m.from);
        const name = baseOf(c.path);
        const to = join(dir, nameOf(m.to) + name.slice(stem.length));
        if (!name.startsWith(stem) || !free(to)) continue; // (left behind: it stays a file of its own)
        chosen.add(to.toLowerCase());
        along.push({ from: c.path, to });
      }
    }
  }
  return { kind: clip.mode === 'cut' ? 'move' : 'copy', dir, files: moves, top: own.mark, others: writes.filter((w) => w !== own), along };
}

/** The folders a page can be moved or copied to (the Move or Copy box): the top of the vault first, then every folder by path; not the search copies, not a hidden folder. */
export function moveFolders(folders: readonly string[]): string[] {
  const shown = folders.filter((d) => d !== '' && !inFolder(COPY_FOLDER, d) && !d.split('/').some((part) => part.startsWith('.')));
  return ['', ...[...new Set(shown)].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || (a < b ? -1 : a > b ? 1 : 0))];
}

/** How the Move or Copy box names the folder [dir]. */
export function folderLabel(dir: string): string {
  return dir === '' ? 'Vault (top)' : dir;
}
