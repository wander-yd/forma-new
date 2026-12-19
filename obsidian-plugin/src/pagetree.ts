// The page list (docs/design/page-tree.md, PT1): which Forma files are listed for a folder, how they nest (a page can be
// a subpage of another page of the same folder), in what order, what is folded, and what to write when the person moves
// one. Only calculates: no page, no Obsidian, no files. The files come in as PageFile (what the index read of each), and
// every action gives back the files to write ({ path, mark }), never writes.
//
// The place of a page is kept in the page itself: `formaTree: { parent?: <root id of the upper page>, rank }` on the
// root topic. The rank is a short string that sorts by character code; a page goes between two others by taking a string
// between theirs, so moving a page writes that page only (rankBetween).

import type { RawTopic } from './xmind';
import { isConflictCopy } from './store/saves';
import { COPY_FOLDER, inFolder } from './search/folder';

/** The field on the root topic that holds a page's upper page and place. */
export const TREE_KEY = 'formaTree';

/** What the field holds: the root id of the upper page (none: top level) and the place among the pages of that level. */
export interface TreeMark { parent?: string; rank: string }

/** A rank this module can put another between: lower-case letters and digits, not ending in "0". */
const valid = (r: string): boolean => r !== '' && /^[0-9a-z]+$/.test(r) && !r.endsWith('0');

/** The tree mark of [root], or null when it has none (no field, or one that is not an object). A rank that cannot be put between others (a hand-edited or foreign one) is no rank (''). */
export function treeOf(root: RawTopic | null | undefined): TreeMark | null {
  const t = root?.[TREE_KEY];
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const { parent, rank } = t as { parent?: unknown; rank?: unknown };
  const out: TreeMark = { rank: typeof rank === 'string' && valid(rank) ? rank : '' };
  if (typeof parent === 'string' && parent !== '') out.parent = parent;
  return out;
}

/** Same upper page and same rank (a missing mark is the same as an empty one). */
export function sameMark(a: TreeMark | null, b: TreeMark | null): boolean {
  return (a?.parent ?? '') === (b?.parent ?? '') && (a?.rank ?? '') === (b?.rank ?? '');
}

/** What a page is: a page, a mind map (no page mark), or an .xmind (listed, never placed). */
export type PageKind = 'page' | 'map' | 'xmind';

/** What the index reads of a Forma file for the list: the central Node's id, when the page was made, its tree mark. */
export interface PageInfo { id: string; kind: 'page' | 'map'; created: string; tree: TreeMark | null }

/** [info] of the root topic of a file (a page has the formaPage mark, see page.ts). */
export function pageInfoOf(root: RawTopic): PageInfo {
  const mark = root.formaPage;
  const page = !!mark && typeof mark === 'object' && !Array.isArray(mark);
  const c = page ? (mark as { created?: unknown }).created : undefined;
  return { id: typeof root.id === 'string' ? root.id : '', kind: page ? 'page' : 'map', created: typeof c === 'string' ? c : '', tree: treeOf(root) };
}

/** A Forma file as the list sees it. An .xmind has no tree mark and can be neither upper nor lower page. */
export interface PageFile { path: string; id: string; kind: PageKind; created: string; tree: TreeMark | null }

/** The file as the list sees it from what the index read ([info] null: it cannot be read, it is listed with its name only). */
export function pageFileOf(path: string, info: PageInfo | null): PageFile {
  if (/\.xmind$/i.test(path)) return { path, id: '', kind: 'xmind', created: '', tree: null };
  return info ? { path, id: info.id, kind: info.kind, created: info.created, tree: info.tree } : { path, id: '', kind: 'map', created: '', tree: null };
}

const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const baseOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The name a page shows: the file's name without its folder and extension ("Plans/Trip.forma" is "Trip"). */
export function nameOf(path: string): string {
  const name = baseOf(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** Is [path] a file the list shows? Forma files, not a conflict copy, not in the folder of search copies. */
export function isListed(path: string): boolean {
  return /\.(?:forma|xmind)$/i.test(path) && !isConflictCopy(path) && !inFolder(COPY_FOLDER, path);
}

// ---------------------------------------------------------------- ranks

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;
const digit = (i: number): string => DIGITS[i];
const value = (c: string | undefined): number => (c === undefined ? 0 : DIGITS.indexOf(c));

/** A string that sorts after [a] ('' for none) and before [b] (null for none): both end in no "0". */
function middle(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + middle(a.slice(n), b.slice(n));
  }
  const da = a === '' ? 0 : value(a[0]);
  const db = b === null ? BASE : value(b[0]);
  if (db - da > 1) return digit(Math.round((da + db) / 2));
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return digit(da) + middle(a.slice(1), null);
}

/**
 * A rank that sorts after [before] and before [after] ('' / '' or null for no neighbour): moving a page between two
 * others takes this and changes no other page. Throws when [before] is not below [after] (or a rank is not one).
 */
export function rankBetween(before: string | null, after: string | null): string {
  const a = before ?? '';
  const b = after === '' ? null : after;
  if ((a !== '' && !valid(a)) || (b !== null && !valid(b))) throw new Error(`not a rank: ${a !== '' && !valid(a) ? a : b}`);
  if (b !== null && !(a < b)) throw new Error(`no rank between ${a} and ${b}`);
  return middle(a, b);
}

/** [count] ranks in order between [before] and [after], spread so no one grows long. */
export function ranksBetween(count: number, before: string | null, after: string | null): string[] {
  const out: string[] = new Array(count);
  const fill = (lo: number, hi: number, from: string | null, to: string | null): void => {
    if (lo > hi) return;
    const mid = (lo + hi) >> 1;
    out[mid] = rankBetween(from, to);
    fill(lo, mid - 1, from, out[mid]);
    fill(mid + 1, hi, out[mid], to);
  };
  fill(0, count - 1, before, after);
  return out;
}

// ---------------------------------------------------------------- the tree of one folder

/** A listed file with its place in its folder's tree. */
export interface PageNode { file: PageFile; parent: PageNode | null; kids: PageNode[] }

/** The pages of one folder: [roots] in order, each with its [kids]. */
export interface FolderTree { dir: string; roots: PageNode[]; nodes: Map<string, PageNode> }

const byCreated = (a: string, b: string): number => (a === b ? 0 : a === '' ? 1 : b === '' ? -1 : a < b ? -1 : 1);
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The order of two pages of one level: the ranked ones by rank, then those never placed by when they were made, then by name. */
function order(a: PageFile, b: PageFile): number {
  const ra = a.tree?.rank ?? '';
  const rb = b.tree?.rank ?? '';
  if (ra !== '' && rb !== '') return cmp(ra, rb) || byCreated(a.created, b.created) || cmp(a.path, b.path);
  if (ra !== '' || rb !== '') return ra !== '' ? -1 : 1;
  return byCreated(a.created, b.created) || cmp(nameOf(a.path).toLowerCase(), nameOf(b.path).toLowerCase()) || cmp(a.path, b.path);
}

/**
 * The tree of the files of [dir] (files of other folders are left out). A page whose upper page is not in the folder
 * (gone, in another folder, not synced yet) is at the top, its field untouched. Two upper pages that name each other:
 * the page with the smallest id (then path) of the circle is at the top. Several files with the id of the upper page
 * (a copy): the first in order is it. An .xmind has no place: it is at the top, after the pages.
 */
export function treeOfFolder(files: PageFile[], dir: string): FolderTree {
  const mine = files.filter((f) => dirOf(f.path) === dir && isListed(f.path));
  const nodes = new Map<string, PageNode>();
  for (const f of mine) nodes.set(f.path, { file: f, parent: null, kids: [] });
  const sorted = [...mine].sort(order);
  const byId = new Map<string, PageNode>();
  for (const f of sorted) if (f.kind !== 'xmind' && f.id !== '' && !byId.has(f.id)) byId.set(f.id, nodes.get(f.path)!);
  const up = new Map<PageNode, PageNode>();
  for (const f of sorted) {
    const parentId = f.kind === 'xmind' ? undefined : f.tree?.parent;
    const upper = parentId === undefined ? undefined : byId.get(parentId);
    if (upper && upper.file.path !== f.path) up.set(nodes.get(f.path)!, upper);
  }
  // Break each circle (a node has one upper page: the circles do not touch) at the smallest id.
  const seen = new Set<PageNode>();
  for (const start of up.keys()) {
    if (seen.has(start)) continue;
    const walk: PageNode[] = [];
    let at: PageNode | undefined = start;
    while (at && !seen.has(at) && !walk.includes(at)) { walk.push(at); at = up.get(at); }
    if (at && walk.includes(at)) {
      const circle = walk.slice(walk.indexOf(at));
      const cut = circle.reduce((m, n) => (cmp(n.file.id, m.file.id) || cmp(n.file.path, m.file.path)) < 0 ? n : m);
      up.delete(cut);
    }
    for (const n of walk) seen.add(n);
  }
  const roots: PageNode[] = [];
  const xmind: PageNode[] = [];
  for (const f of sorted) {
    const n = nodes.get(f.path)!;
    const upper = up.get(n);
    if (upper) { n.parent = upper; upper.kids.push(n); } else if (f.kind === 'xmind') xmind.push(n); else roots.push(n);
  }
  return { dir, roots: [...roots, ...xmind], nodes };
}

// ---------------------------------------------------------------- the list

/** One line of the list. [key]: what the fold state is kept by (a page's central Node id, a folder's path). */
export interface Row {
  kind: PageKind | 'folder';
  key: string;
  path: string;
  name: string;
  /** How deep it is in the list (0: a page at the top of the listed folder). */
  depth: number;
  /** The key of the line above it that holds it (a page's upper page or its folder), null at the top. */
  parentKey: string | null;
  /** It holds lines below (subpages, or a folder's pages and folders). */
  hasKids: boolean;
}

/** A page is kept by its central Node's id (it survives a rename); by its path when the id is none or shared (a copy). */
const pageKey = (f: PageFile, shared: Set<string>): string => (f.id !== '' && !shared.has(f.id) ? `p:${f.id}` : `p:${f.path}`);
const folderKey = (path: string): string => `f:${path}`;

/**
 * The lines of the list for the folder [dir], all of them (what is folded away comes out with visibleRows): its pages in
 * order with their subpages below, then its subfolders by name, each with what is in it. [folders]: every folder of the
 * vault, by path (the search copies, a hidden folder and a folder that is not in [dir] are left out).
 */
export function listRows(files: PageFile[], folders: string[], dir: string): Row[] {
  const out: Row[] = [];
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const f of files) if (f.id !== '' && isListed(f.path)) { if (seen.has(f.id)) shared.add(f.id); seen.add(f.id); }
  const below = (d: string): string[] => folders
    .filter((p) => dirOf(p) === d && !inFolder(COPY_FOLDER, p) && !baseOf(p).startsWith('.'))
    .sort((a, b) => cmp(baseOf(a).toLowerCase(), baseOf(b).toLowerCase()) || cmp(a, b));
  const emit = (d: string, depth: number, parentKey: string | null): void => {
    const tree = treeOfFolder(files, d);
    const visit = (n: PageNode, level: number, up: string | null): void => {
      const key = pageKey(n.file, shared);
      out.push({ kind: n.file.kind, key, path: n.file.path, name: nameOf(n.file.path), depth: level, parentKey: up, hasKids: n.kids.length > 0 });
      for (const k of n.kids) visit(k, level + 1, key);
    };
    for (const r of tree.roots) visit(r, depth, parentKey);
    for (const f of below(d)) {
      const key = folderKey(f);
      const at = out.length;
      out.push({ kind: 'folder', key, path: f, name: baseOf(f), depth, parentKey, hasKids: false });
      emit(f, depth + 1, key);
      out[at].hasKids = out.length > at + 1;
    }
  };
  emit(dir, 0, null);
  return out;
}

// ---------------------------------------------------------------- what is folded (kept on the device, not in the files)

/** What is folded: pages whose subpages are hidden ([closed], by key), folders that are open ([open]; folders start folded). */
export interface Fold { closed: string[]; open: string[] }

export const NO_FOLD: Fold = { closed: [], open: [] };

/** Is the line [row] unfolded (what is below it shows)? A line with nothing below it is not. */
export function isOpen(fold: Fold, row: Pick<Row, 'kind' | 'key' | 'hasKids'>): boolean {
  if (!row.hasKids) return false;
  return row.kind === 'folder' ? fold.open.includes(row.key) : !fold.closed.includes(row.key);
}

/** The lines that show: those below a folded line are left out. */
export function visibleRows(rows: Row[], fold: Fold): Row[] {
  const out: Row[] = [];
  let hidden: number | null = null; // the depth of the folded line whose lines are being skipped
  for (const r of rows) {
    if (hidden !== null) {
      if (r.depth > hidden) continue;
      hidden = null;
    }
    out.push(r);
    if (r.hasKids && !isOpen(fold, r)) hidden = r.depth;
  }
  return out;
}

const without = (list: string[], key: string): string[] => list.filter((k) => k !== key);
const with1 = (list: string[], key: string): string[] => (list.includes(key) ? list : [...list, key]);

/** [row] folded if it was unfolded and the other way round (a line with nothing below it stays as it is). */
export function toggled(fold: Fold, row: Pick<Row, 'kind' | 'key' | 'hasKids'>): Fold {
  if (!row.hasKids) return fold;
  const wasOpen = isOpen(fold, row);
  return row.kind === 'folder'
    ? { closed: fold.closed, open: wasOpen ? without(fold.open, row.key) : with1(fold.open, row.key) }
    : { closed: wasOpen ? with1(fold.closed, row.key) : without(fold.closed, row.key), open: fold.open };
}

/** Everything unfolded that holds the page or folder at [path] (it shows, whatever was folded). */
export function revealed(rows: Row[], fold: Fold, path: string): Fold {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  let at = rows.find((r) => r.path === path)?.parentKey ?? null;
  let next = fold;
  while (at !== null) {
    const r = byKey.get(at);
    if (!r) break;
    next = r.kind === 'folder' ? { ...next, open: with1(next.open, r.key) } : { ...next, closed: without(next.closed, r.key) };
    at = r.parentKey;
  }
  return next;
}

/** Every page with subpages folded, and every folder folded (Collapse Subpages on the whole list). */
export function allFolded(rows: Row[]): Fold {
  return { closed: rows.filter((r) => r.kind !== 'folder' && r.hasKids).map((r) => r.key), open: [] };
}

/** Every page with subpages unfolded (folders stay as they are). */
export function pagesUnfolded(fold: Fold): Fold {
  return { closed: [], open: fold.open };
}

// ---------------------------------------------------------------- moving pages: what to write

/** A file to write: its tree mark is [mark] (null: no mark). */
export interface TreeWrite { path: string; mark: TreeMark | null }

/** The wanted order of one folder: the page paths at the top, and the page paths below each page. */
interface Shape { dir: string; top: string[]; kids: Map<string, string[]> }

function shapeOf(tree: FolderTree): Shape {
  const kids = new Map<string, string[]>();
  for (const [path, n] of tree.nodes) if (n.kids.length > 0) kids.set(path, n.kids.map((k) => k.file.path));
  return { dir: tree.dir, top: tree.roots.filter((r) => r.file.kind !== 'xmind').map((r) => r.file.path), kids };
}

const groupOf = (s: Shape, parent: string | null): string[] => (parent === null ? s.top : s.kids.get(parent) ?? []);
const setGroup = (s: Shape, parent: string | null, list: string[]): void => { if (parent === null) s.top = list; else if (list.length === 0) s.kids.delete(parent); else s.kids.set(parent, list); };
function parentOfPath(s: Shape, path: string): string | null {
  if (s.top.includes(path)) return null;
  for (const [p, list] of s.kids) if (list.includes(path)) return p;
  return null;
}
/** [path] and the pages below it (as they are in [s]). */
function subtree(s: Shape, path: string): string[] {
  return [path, ...(s.kids.get(path) ?? []).flatMap((k) => subtree(s, k))];
}

/** The indexes of a longest run of [ranks] that goes up (those that can keep their rank). */
function longestUp(ranks: string[]): number[] {
  const best: number[][] = [];
  let top: number[] = [];
  ranks.forEach((r, i) => {
    let from: number[] = [];
    for (let j = 0; j < i; j++) if (ranks[j] !== '' && r !== '' && ranks[j] < r && best[j].length > from.length) from = best[j];
    best[i] = r === '' ? [] : [...from, i];
    if (best[i].length > top.length) top = best[i];
  });
  return top;
}

/**
 * The files to write for the wanted [shape], given [tree] (how it is now): for every group, the pages that keep their
 * rank (the longest run that is already in order) are left alone, the others get a rank between their neighbours, and
 * a page whose upper page changed gets the new one. A page whose place is not changed is not written.
 */
function writesFor(tree: FolderTree, shape: Shape, extra: Map<string, PageFile> = new Map()): TreeWrite[] {
  const writes: TreeWrite[] = [];
  const file = (path: string): PageFile => tree.nodes.get(path)?.file ?? extra.get(path)!;
  const groups: [string | null, string[]][] = [[null, shape.top], ...[...shape.kids]];
  for (const [parent, list] of groups) {
    const parentId = parent === null ? undefined : file(parent).id;
    const now = (path: string): TreeMark | null => file(path).tree;
    const here = (path: string): boolean => (tree.nodes.get(path)?.parent?.file.path ?? null) === parent && tree.nodes.has(path);
    const ranks = list.map((p) => (here(p) ? now(p)?.rank ?? '' : ''));
    const keep = new Set(longestUp(ranks));
    for (let i = 0; i < list.length; i++) {
      if (keep.has(i)) continue;
      let lo = i - 1; while (lo >= 0 && !keep.has(lo)) lo--;
      let hi = i; while (hi < list.length && !keep.has(hi)) hi++;
      const run = ranksBetween(hi - lo - 1, lo >= 0 ? ranks[lo] : null, hi < list.length ? ranks[hi] : null);
      for (let j = lo + 1; j < hi; j++) ranks[j] = run[j - lo - 1];
      i = hi;
    }
    list.forEach((p, i) => {
      const old = now(p);
      if (here(p) && ranks[i] === (old?.rank ?? '')) return; // same upper page, same rank: left alone
      const next: TreeMark = { ...(parentId !== undefined && parentId !== '' ? { parent: parentId } : {}), rank: ranks[i] };
      if (!sameMark(old, next)) writes.push({ path: p, mark: next });
    });
  }
  return writes;
}

/** Can [path] be given a place (a page or a mind map in this tree; an .xmind cannot)? */
const placeable = (tree: FolderTree, path: string): boolean => {
  const n = tree.nodes.get(path);
  return !!n && n.file.kind !== 'xmind';
};
/** Can [path] have subpages (it has an id to name it by)? */
const canHold = (tree: FolderTree, path: string): boolean => placeable(tree, path) && tree.nodes.get(path)!.file.id !== '';

/**
 * Puts [path] (with its subpages) under the page [parent] (null: at the top), before the page [before] of that level
 * (null: last). The files to write; [] when nothing changes; null when it cannot be done (an .xmind, a page under
 * itself or its own subpage, a page that is not in the folder).
 */
export function moveTo(tree: FolderTree, path: string, parent: string | null, before: string | null): TreeWrite[] | null {
  if (!placeable(tree, path) || (parent !== null && !canHold(tree, parent))) return null;
  if (before === path) return [];
  const s = shapeOf(tree);
  if (parent !== null && subtree(s, path).includes(parent)) return null;
  const from = parentOfPath(s, path);
  setGroup(s, from, groupOf(s, from).filter((p) => p !== path));
  const into = groupOf(s, parent).filter((p) => p !== path);
  const at = before === null ? into.length : into.indexOf(before);
  if (at < 0) return null;
  into.splice(at, 0, path);
  setGroup(s, parent, into);
  return writesFor(tree, s);
}

/** The upper page and the page below [path] on its level: where it is now. */
function placeOf(tree: FolderTree, path: string): { parent: string | null; list: PageNode[]; index: number } | null {
  const n = tree.nodes.get(path);
  if (!n || n.file.kind === 'xmind') return null;
  const list = (n.parent ? n.parent.kids : tree.roots.filter((r) => r.file.kind !== 'xmind'));
  return { parent: n.parent?.file.path ?? null, list, index: list.indexOf(n) };
}

/** Swaps [path] with the page above it on its level (its subpages go with it); null when it is the first. */
export function moveUp(tree: FolderTree, path: string): TreeWrite[] | null {
  const at = placeOf(tree, path);
  if (!at || at.index <= 0) return null;
  return moveTo(tree, path, at.parent, at.list[at.index - 1].file.path);
}

/** Swaps [path] with the page below it on its level; null when it is the last. */
export function moveDown(tree: FolderTree, path: string): TreeWrite[] | null {
  const at = placeOf(tree, path);
  if (!at || at.index < 0 || at.index >= at.list.length - 1) return null;
  const level = at.list.map((n) => n.file.path).filter((p) => p !== path);
  return moveTo(tree, path, at.parent, level[at.index + 1] ?? null); // level[at.index] is the page that was below it
}

/** Makes [path] the last subpage of the page above it on its level (OneNote's Make Subpage); null when none is above. */
export function makeSubpage(tree: FolderTree, path: string): TreeWrite[] | null {
  const at = placeOf(tree, path);
  if (!at || at.index <= 0) return null;
  const upper = at.list[at.index - 1].file.path;
  return canHold(tree, upper) ? moveTo(tree, path, upper, null) : null;
}

/**
 * Promote Subpage: [path] goes up one level and stays where it is in the list, so it comes right after its upper page's
 * subpages, and the pages below it on its old level become its subpages (after its own). null when it is at the top.
 */
export function promote(tree: FolderTree, path: string): TreeWrite[] | null {
  const n = tree.nodes.get(path);
  const at = placeOf(tree, path);
  if (!n || !at || at.parent === null || !canHold(tree, path)) return null;
  const s = shapeOf(tree);
  const upper = at.parent;
  const later = at.list.slice(at.index + 1).map((k) => k.file.path);
  setGroup(s, upper, at.list.slice(0, at.index).map((k) => k.file.path));
  const grand = parentOfPath(s, upper);
  const level = groupOf(s, grand);
  level.splice(level.indexOf(upper) + 1, 0, path);
  setGroup(s, grand, level);
  setGroup(s, path, [...(s.kids.get(path) ?? []), ...later]);
  return writesFor(tree, s);
}

/**
 * The file [file] (new: its path, its id, its mark filled by the caller) comes right after the page [after] on its
 * level (null: last at the top). The files to write, the new one included (its mark is the one to make it with).
 */
export function insertAfter(tree: FolderTree, file: PageFile, after: string | null): TreeWrite[] | null {
  if (file.kind === 'xmind' || dirOf(file.path) !== tree.dir || tree.nodes.has(file.path)) return null;
  const s = shapeOf(tree);
  let parent: string | null = null;
  if (after !== null) {
    if (!placeable(tree, after)) return null;
    parent = parentOfPath(s, after);
  }
  const level = groupOf(s, parent).slice();
  level.splice(after === null ? level.length : level.indexOf(after) + 1, 0, file.path);
  setGroup(s, parent, level);
  return writesFor(tree, s, new Map([[file.path, file]]));
}

/** [path] goes (deleted, or moved to another folder): its subpages take its place, one level up, in its order. */
export function removePage(tree: FolderTree, path: string): TreeWrite[] | null {
  const at = placeOf(tree, path);
  if (!at) return null;
  const s = shapeOf(tree);
  const kids = s.kids.get(path) ?? [];
  const level = groupOf(s, at.parent).slice();
  level.splice(at.index, 1, ...kids);
  s.kids.delete(path);
  setGroup(s, at.parent, level);
  // The page itself is no longer there: it is not written; its subpages are, with their upper page now the one above.
  return writesFor(tree, s);
}

/** [path] and the pages below it, in list order (what Move or Copy and Cut take along). */
export function pageWithSubpages(tree: FolderTree, path: string): string[] {
  const n = tree.nodes.get(path);
  const out: string[] = [];
  const visit = (x: PageNode): void => { out.push(x.file.path); x.kids.forEach(visit); };
  if (n) visit(n);
  return out;
}
