// Picking a branch by typing (Move to…, and later quick capture): the list of branches with their whole path,
// the order they show in for what was typed, the recently used ones, and the move itself. Plain functions,
// no Obsidian, so a test can check them; the view shows them in a search box.

import { plainTitle } from './note/words';
import { RawTopic, attached, detachedOf, findTopic } from './xmind';
import { isNoteBox } from './note';
import { moveTopics, parentOf } from './edit';
import { topLevel } from './selection';
import { hasFileKey } from './filekey';
import { isPage } from './page';
import { hubOf } from './centre';
import { isViewFrame } from './viewkey';
import { isFreeFrame } from './framekey';

export interface BranchItem {
  id: string;
  /** The topic's first line ("(untitled)" when empty). */
  title: string;
  /** Every title from the top down to this one: "Life › Health › Mental health". */
  path: string;
  /** The vault path of the file the branch lives in, when that is not the map the list was made for (a file behind a door, LV4e). */
  file?: string;
  /** A main branch (or what stands on a page by itself), or a Node with Nodes under it: what Todoist would call a project. */
  holds?: true;
}

/** How many recently used branches are kept. */
export const RECENT_MAX = 8;

const firstLine = (t: RawTopic): string => plainTitle(t.title ?? '').split('\n')[0].trim() || '(untitled)';

/**
 * Every topic of the map and of the floating maps, in map order, with its path. Floating notes, view boxes and free frames are not branches.
 * [exclude]: topics being moved; they and everything under them are left out (nothing goes inside itself).
 */
export function branchList(root: RawTopic, exclude: string[]): BranchItem[] {
  const out: BranchItem[] = [];
  const skip = new Set(exclude);
  const hub = hubOf(root);
  const walk = (t: RawTopic, above: string, main: boolean): void => {
    if (skip.has(t.id)) return;
    const title = firstLine(t);
    const path = above ? `${above} › ${title}` : title;
    out.push({ id: t.id, title, path, ...(main || attached(t).length > 0 ? { holds: true as const } : {}) });
    for (const c of attached(t)) walk(c, path, t === hub);
  };
  // A page's title is the file's name, not a branch: what stands on the page is listed, with no title in front of its path.
  if (isPage(root)) { for (const c of attached(root)) walk(c, '', true); } else walk(root, '', true);
  for (const f of detachedOf(root)) if (!isNoteBox(f, true) && !isViewFrame(f) && !isFreeFrame(f)) walk(f, '', true);
  return out;
}

/**
 * The branches to show for [query]: every word must be in the path (case ignored). Titles that start with the
 * query come first, then titles that contain it, then path-only matches; within each, recently used first
 * ([recent], newest first), then map order. No query: the recent ones, then the whole map.
 */
export function rankBranches(items: BranchItem[], query: string, recent: string[]): BranchItem[] {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const rec = (id: string): number => { const i = recent.indexOf(id); return i < 0 ? recent.length : i; };
  const scored = items
    .map((item, order) => {
      const path = item.path.toLowerCase(), title = item.title.toLowerCase();
      if (!words.every((w) => path.includes(w))) return null;
      const kind = words.length === 0 ? 0 : title.startsWith(q) ? 0 : words.every((w) => title.includes(w)) ? 1 : 2;
      return { item, kind, rec: rec(item.id), order };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  scored.sort((a, b) => a.kind - b.kind || a.rec - b.rec || a.order - b.order);
  return scored.map((x) => x.item);
}

/** [recent] with [id] put first, no repeats, at most RECENT_MAX. */
export function rememberRecent(recent: string[], id: string): string[] {
  return [id, ...recent.filter((x) => x !== id)].slice(0, RECENT_MAX);
}

/**
 * Moves the selected topics [ids] to the end of branch [targetId] (only the top ones of the selection: their
 * children come along). A folded target, and any folded branch above it, unfolds so they stay in sight. Returns the last moved id, or null when
 * nothing could move (the central topic, an empty selection, or a target inside what moves).
 */
export function moveToBranch(root: RawTopic, ids: string[], targetId: string): string | null {
  const target = findTopic(root, targetId);
  // A free picture stays on the space (F1): attached to a branch it would stop being a picture.
  const tops = topLevel(root, ids).filter((x) => { const t = findTopic(root, x); return !t || !hasFileKey(t); });
  if (!target || tops.length === 0 || tops.includes(root.id) || tops.includes(targetId)) return null;
  const moved = moveTopics(root, tops, targetId, attached(target).length);
  if (moved === null) return null;
  unfoldTo(root, targetId);
  return moved;
}

/** Unfolds topic [id] and every branch above it, so what is put under it is drawn. */
export function unfoldTo(root: RawTopic, id: string): void {
  for (let at: string | null = id; at !== null;) {
    const t = findTopic(root, at);
    if (t) delete t.branch;
    at = parentOf(root, at)?.parent.id ?? null;
  }
}
