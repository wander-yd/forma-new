// What a tab says: the file's name and, after it, the main branch the tab is looking at ("Todo · Work"), or a name the
// user gave the tab by hand. The two tabs of one file can then be told apart. The name lives in the tab's own state
// (never in the .forma file), so saving and syncing do not know about it. Only calculates.

import type { Box } from '../layout';
import { FLOATING_ID, FLOATING_LABEL } from '../floating';
import type { Rect } from './viewport';

/** The key the user's name for a tab is kept under in the tab's state (Obsidian saves that with the layout). */
export const TAB_NAME_KEY = 'formaTabName';

/** The longest a name given by hand is. */
export const TAB_NAME_MAX = 60;
/** The longest a branch's name is in the title: a tab is narrow. */
export const BRANCH_LABEL_MAX = 24;

const overlap = (b: Box, r: Rect): number => {
  const w = Math.min(b.x + b.w, r.x + r.w) - Math.max(b.x, r.x);
  const h = Math.min(b.y + b.h, r.y + r.h) - Math.max(b.y, r.y);
  return w > 0 && h > 0 ? w * h : 0;
};

/** How far the point (x, y) is from box [b] (0 when it is inside). */
const distance = (b: Box, x: number, y: number): number => Math.hypot(Math.max(b.x - x, 0, x - (b.x + b.w)), Math.max(b.y - y, 0, y - (b.y + b.h)));

/**
 * The main branch (a Node right under the central Node) that [view] (map units) is looking at: of the branches that
 * have a Node on screen, the one whose Node is nearest the middle of the view (the children count with their branch).
 * The middle is where the eye is, and a branch with wider Nodes does not win just for taking more room. Equal
 * distances go to the branch with more of its Nodes on screen, then to the first. Null when the view shows no Node of
 * any branch (only the central Node, empty space, a floating note).
 */
export function branchInView(boxes: readonly Box[], view: Rect): Box | null {
  const root = boxes.find((b) => b.depth === 0 && !b.parentId && !b.floating);
  if (!root) return null;
  const byId = new Map(boxes.map((b) => [b.id, b]));
  // (A summary counts with the first Node it is about.)
  const above = (b: Box): Box | undefined => (b.sum ? b.sum.ids.map((id) => byId.get(id)).find((x) => x !== undefined) : b.parentId ? byId.get(b.parentId) : undefined);
  const mainOf = (b: Box): Box | null => {
    for (let at: Box | undefined = b, hops = 0; at && hops < 1000; at = above(at), hops++) {
      if (at.parentId === root.id && !at.floating) return at;
    }
    return null;
  };
  const cx = view.x + view.w / 2, cy = view.y + view.h / 2;
  const seen = new Map<Box, { near: number; area: number }>();
  for (const b of boxes) {
    if (b === root || b.floating) continue;
    const a = overlap(b, view);
    const main = a > 0 ? mainOf(b) : null;
    if (!main) continue;
    const s = seen.get(main) ?? { near: Infinity, area: 0 };
    s.near = Math.min(s.near, distance(b, cx, cy));
    s.area += a;
    seen.set(main, s);
  }
  let best: Box | null = null;
  for (const b of boxes) {
    const s = seen.get(b);
    if (!s) continue;
    const t = best && seen.get(best)!;
    if (!t || s.near < t.near - 1e-9 || (Math.abs(s.near - t.near) <= 1e-9 && s.area > t.area)) best = b;
  }
  return best;
}

/** The word after the file's name in the tab's title: "Floating" while all the floating objects are shown (no main branch is drawn then), else the branch in view. */
export function tabBranch(focusId: string | null, inView: string | null): string | null {
  return focusId === FLOATING_ID ? FLOATING_LABEL : inView;
}

/** A Node's title as a few words for a tab: its first line, single spaces, cut at 24 characters with "…". */
export function branchLabel(title: string): string {
  const line = (title.split('\n')[0] ?? '').replace(/\s+/g, ' ').trim();
  const chars = [...line];
  return chars.length > BRANCH_LABEL_MAX ? chars.slice(0, BRANCH_LABEL_MAX - 1).join('') + '…' : line;
}

/** The name the tab shows: the user's own name when there is one, else "file · branch", else the file; "Forma" with no file. */
export function tabTitle(file: string | null, custom: string, branch: string | null): string {
  if (custom) return custom;
  if (!file) return 'Forma';
  return branch ? `${file} · ${branch}` : file;
}

/** A name typed by the user, tidied: one line, single spaces, at most 60 characters. Empty means automatic. */
export function cleanTabName(typed: unknown): string {
  if (typeof typed !== 'string') return '';
  return [...typed.replace(/\s+/g, ' ').trim()].slice(0, TAB_NAME_MAX).join('').trim();
}

/** The user's name for the tab in the state Obsidian restores (anything may be there); empty when none. */
export function readTabName(state: unknown): string {
  if (!state || typeof state !== 'object') return '';
  return cleanTabName((state as Record<string, unknown>)[TAB_NAME_KEY]);
}
