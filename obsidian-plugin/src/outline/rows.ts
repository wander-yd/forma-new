// The rows of the Forma outline (docs/design/outline-view.md, O2): the Nodes of a space as one flat list, in the order they
// are read (a summary right after the last Node it is about), each with its level, its main-branch colour and whether it is open. The outline folds on its own: its folds are
// kept per device (never in the `.forma` file, and the map's own folds are not read here). Only calculates.

import { RawTopic, attached, detachedOf } from '../xmind';
import { colourIndexes } from '../core/colours';
import { isNoteBox } from '../note/model';
import { linkTitle } from '../note/linkcopy';
import { plainTitle } from '../note/words';
import { tagsOf } from '../tags';
import { FLOATING_ID, FLOATING_LABEL, FloatKind, floatKind, floatingInOrder } from '../floating';
import { isFreeFrame } from '../framekey';
import { storedColour } from '../core/colours';
import { isPage } from '../page';
import { parseEmbedLine } from '../note/syntax/embed';
import { inReading } from '../spans';

export { floatKind, floatingInOrder };

/** Nodes shallower than this are open until the user closes them: the central Node (0) and the main branches (1), so rows show down to level 2. */
export const DEFAULT_OPEN_DEPTH = 2;
/** The id the group row of the floating objects had before it was the look's own (X5): a fold kept under it is read as the group's. */
const OLD_FLOATING_ID = '\u0000floating';
/** What the user changed from the default, per Node: true = open, false = closed. */
export type Folds = Record<string, boolean>;

export interface OutlineRow {
  id: string;
  /** The words of the Node (its first line), a note box's first line with words; '' when it has none. */
  label: string;
  /** 0 for the central Node and the floating group; each step under a Node adds one. */
  depth: number;
  /** What it is: a Node, a note box, an in-place board, a Sprint box, a free frame, a free picture or file (the last five only among the floating objects), the Floating group's head, or a page's title. */
  kind: FloatKind | 'group' | 'page';
  hasChildren: boolean;
  /** Its children are listed below it (a filter lists only the matches). */
  open: boolean;
  /** Index of the main branch it is on, as the map colours it; for a floating object the colour it keeps itself (the Nodes under it have it too); -1 for the central Node and anything with none. */
  branch: number;
  /** [start, end) of the filter's match in the label (none: not a match, or no filter). */
  marks: [number, number][];
}

/** What names a Node in the list: the first line of its words, else its tags ("#a #b"), else nothing. A note box: its first line with words. */
export function labelOf(t: RawTopic, floating: boolean): string {
  if (isNoteBox(t, floating)) return linkTitle(t);
  const words = plainTitle(t.title ?? '').split('\n')[0].trim();
  if (words !== '') return words;
  if (floating && isFreeFrame(t)) return 'Boundary';
  const tags = tagsOf(t);
  return tags.map((x) => `#${x}`).join(' ');
}

/** A free picture or file is named by its file: the name without the folder or the #page part. */
export function fileLabel(t: RawTopic): string {
  const target = parseEmbedLine(t.title ?? '')?.target ?? '';
  const name = target.split('#')[0].split('/').pop() ?? '';
  return name.trim();
}

const isOpen = (folds: Folds, id: string, depth: number): boolean => folds[id] ?? depth < DEFAULT_OPEN_DEPTH;

/**
 * The rows to show for the space [root], with the outline's own [folds]. With a [filter] (any case, spaces at the ends
 * ignored) the rows are the Nodes whose label has it and the Nodes above them, all open; folds are not read then. On a
 * page (src/page.ts) the first row is its title ([pageName]: the file's name, shown while the title is empty) and the
 * things on it follow one level under, top to bottom: there is no central Node and no Floating group.
 */
export function outlineRows(root: RawTopic, folds: Folds, filter: string, pageName = ''): OutlineRow[] {
  const q = filter.trim();
  // Found in the label as written (a letter that changes length in lower case cannot shift the marks).
  const find = q === '' ? null : new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const rows: OutlineRow[] = [];
  const colours = colourIndexes(attached(root));
  const indexOf = new Map(attached(root).map((b, i) => [b.id, colours[i]]));

  /** Adds [t] and what is under it; with a filter, only if it or something under it matches. Returns whether it added anything. */
  const visit = (t: RawTopic, depth: number, floating: boolean, branch: number, top = false): boolean => {
    const kind = top ? floatKind(t) : isNoteBox(t, floating) ? 'note' : 'node';
    const label = kind === 'picture' ? fileLabel(t) : labelOf(t, floating);
    const kids = inReading(t);
    const hit = find ? find.exec(label) : null;
    const at = hit ? hit.index : -1;
    const mine = rows.length;
    rows.push({ id: t.id, label, depth, kind, hasChildren: kids.length > 0, open: false, branch, marks: hit ? [[hit.index, hit.index + hit[0].length]] : [] });
    let last = -1; // (a summary of main branches has the colour of the one it stands after)
    const below = depth === 0 && !floating ? (k: RawTopic) => (last = indexOf.get(k.id) ?? last) : () => branch;
    let any = false;
    if (q === '' ? isOpen(folds, t.id, depth) : true) for (const k of kids) any = visit(k, depth + 1, false, below(k)) || any;
    if (q === '' ? false : at < 0 && !any) { rows.length = mine; return false; }
    rows[mine].open = q === '' ? kids.length > 0 && isOpen(folds, t.id, depth) : any;
    return true;
  };
  const loose = floatingInOrder(root);
  if (isPage(root)) {
    const label = labelOf(root, false) || pageName;
    const hit = find ? find.exec(label) : null;
    const head = rows.length;
    rows.push({ id: root.id, label, depth: 0, kind: 'page', hasChildren: false, open: false, branch: -1, marks: hit ? [[hit.index, hit.index + hit[0].length]] : [] });
    let any = false;
    for (const t of loose) any = visit(t, 1, true, storedColour(t) ?? -1, true) || any;
    if (q !== '' && !hit && !any) rows.length = head;
    return rows;
  }
  // The floating objects come first, under a group head that opens and closes (its fold is in the folds like any other).
  if (loose.length > 0) {
    const head = rows.length;
    const open = q === '' ? isOpen(folds, FLOATING_ID, 0) : true;
    rows.push({ id: FLOATING_ID, label: FLOATING_LABEL, depth: 0, kind: 'group', hasChildren: true, open, branch: -1, marks: [] });
    let any = false;
    if (open || q !== '') for (const t of loose) any = visit(t, 1, true, storedColour(t) ?? -1, true) || any;
    if (q !== '' && !any) rows.length = head;
  }
  visit(root, 0, false, -1);
  return rows;
}

/** Where row [id] is in [rows], or -1. */
export function rowIndex(rows: OutlineRow[], id: string): number {
  return rows.findIndex((r) => r.id === id);
}

/** Where Node [id] is in the outline: the Nodes above it to open to see it, and its level; null when it is not in the space. */
function locate(root: RawTopic, id: string): { above: string[]; depth: number; floating: boolean } | null {
  const walk = (t: RawTopic, path: string[]): string[] | null => {
    if (t.id === id) return path;
    for (const k of inReading(t)) { const r = walk(k, [...path, t.id]); if (r) return r; }
    return null;
  };
  const main = walk(root, []);
  if (main) return { above: main, depth: main.length, floating: false };
  for (const f of detachedOf(root)) {
    const r = walk(f, []);
    if (r) return { above: r, depth: r.length + 1, floating: true };
  }
  return null;
}

/** The Nodes above [id] that have to be open to see it (none for a Node at the top, or one that is not there). */
export function ancestorsOf(root: RawTopic, id: string): string[] {
  return locate(root, id)?.above ?? [];
}

/** [folds] with [id] opened or closed ([depth]: its level; one that equals the default leaves no override). A new object. */
export function setOpen(folds: Folds, id: string, depth: number, open: boolean): Folds {
  const next = { ...folds };
  if (open === depth < DEFAULT_OPEN_DEPTH) delete next[id]; else next[id] = open;
  return next;
}

/** [folds] changed so that Node [id] has a row: every Node above it is open. The same object when it was in sight already. */
export function showRow(root: RawTopic, folds: Folds, id: string): Folds {
  const at = locate(root, id);
  let next = folds;
  // A floating object is under the Floating group: it has to be open too.
  if (at?.floating && !isPage(root) && !isOpen(next, FLOATING_ID, 0)) next = setOpen(next, FLOATING_ID, 0, true);
  at?.above.forEach((a, i) => {
    const depth = at.depth - at.above.length + i; // the central Node's tree starts at 0, a floating Node's at 1
    if (!isOpen(next, a, depth)) next = setOpen(next, a, depth, true);
  });
  return next;
}

/** [folds] without the Nodes that are gone. */
export function pruneFolds(root: RawTopic, folds: Folds): Folds {
  const here = new Set<string>();
  const walk = (t: RawTopic): void => { here.add(t.id); for (const k of inReading(t)) walk(k); };
  walk(root);
  for (const f of detachedOf(root)) walk(f);
  if (detachedOf(root).length > 0 && !isPage(root)) here.add(FLOATING_ID);
  return Object.fromEntries(Object.entries(folds).filter(([id]) => here.has(id)));
}

export const serializeFolds = (folds: Folds): string => JSON.stringify(folds);

/** Folds read back from what was kept; anything damaged is no fold. */
export function parseFolds(text: string | null): Folds {
  if (!text) return {};
  try {
    const v: unknown = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const folds = Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean')) as Folds;
    if (OLD_FLOATING_ID in folds) {
      if (!(FLOATING_ID in folds)) folds[FLOATING_ID] = folds[OLD_FLOATING_ID];
      delete folds[OLD_FLOATING_ID];
    }
    return folds;
  } catch { return {}; }
}

/** The rows [first, last) a list of [total] rows needs drawn: those in the [height] px from [top], and [extra] more each side. */
export function windowOf(top: number, height: number, rowHeight: number, total: number, extra: number): { first: number; last: number } {
  const first = Math.min(total, Math.max(0, Math.floor(top / rowHeight) - extra));
  const last = Math.min(total, Math.max(first, Math.ceil((top + height) / rowHeight) + extra));
  return { first, last };
}

/** The scroll position that brings row [index] into a list showing [height] px from [top], moving as little as possible; [top] when it is in sight. */
export function scrollFor(top: number, height: number, rowHeight: number, index: number): number {
  const y = index * rowHeight;
  if (y < top) return y;
  if (y + rowHeight > top + height) return Math.max(0, y + rowHeight - height);
  return top;
}
