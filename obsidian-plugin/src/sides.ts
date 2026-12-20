// Branches on both sides of a floating Node (docs/design/page-space.md §5c, PG4a; owner 2026-12-19). A Node standing on
// the space by itself has a side it grows on (its home side: right, or left when a drop said so or, on a mind map, when
// it is left of the central Node). Two ways to have branches on its other side too:
//  - by hand (always on): a child dragged to the other side stays there. The child keeps `formaAway: 1` (it is on the
//    side away from its parent's home side) only while it is there, so a file nobody changed this way is written as
//    before; kept relative to the home side, so a Node whose home side flips (moved across the central Node) mirrors
//    as a whole, with the split it had;
//  - balanced (`formaBalanced: 1` on the floating Node, a menu item): the children are split on both sides by
//    themselves, as on the central Node (XMind). A child's own side is kept in the file but not read while balanced, so
//    turning it off puts every child back where it was put.
// Only the children right under a floating Node have a side; deeper Nodes grow the way their parent does. Only calculates.

import { RawTopic, detachedOf } from './xmind';
import { isPage } from './page';
import { positionOf } from './floating';

/** A structure that keeps every branch on the right (XMind's logic.right and tree.right). */
export const RIGHT_ONLY = /logic\.right|tree\.right/;

/** The field on a child of a floating Node: it was put on the side away from its parent's home side. */
export const SIDE_KEY = 'formaAway';
/** The field on a floating Node: its children are split on both sides by themselves. */
export const BALANCE_KEY = 'formaBalanced';

export type Side = 1 | -1;

/** Is floating Node [t] balanced (1, or true from a hand-edited file)? */
export function isBalanced(t: RawTopic | null | undefined): boolean {
  const v = t?.[BALANCE_KEY];
  return v === 1 || v === true;
}

/** Was child [t] put on the side away from its parent's home side? */
export function isAway(t: RawTopic): boolean {
  const v = t[SIDE_KEY];
  return v === 1 || v === true;
}

/**
 * The home side of floating Node [f] of [root]: where its branch grows when nothing else is said. A drop's side
 * (`growSide`) first; on a mind map, left of the central Node grows left (XMind); a page has no centre: right.
 * [at]: where it stands (its position; a Node with none is placed under the map, at x 0).
 */
export function homeSide(root: RawTopic, f: RawTopic, at = positionOf(f)): Side {
  if (f.growSide === 'left') return -1;
  if (f.growSide === 'right') return 1;
  return !isPage(root) && (at?.x ?? 0) < 0 ? -1 : 1;
}

/** The side child [c] of a floating Node with home side [home] is drawn on, by hand (balanced Nodes split by themselves). */
export function sideOfChild(c: RawTopic, home: Side): Side {
  return isAway(c) ? (-home as Side) : home;
}

/** Is [parent] a Node standing on the space by itself (a floating Node of [root])? */
export function isFloatingTop(root: RawTopic, parent: RawTopic): boolean {
  return detachedOf(root).includes(parent);
}

/** Keeps on child [c] that it is on [side] of a parent whose home side is [home] (nothing kept when they are the same). */
export function putOnSide(c: RawTopic, side: Side, home: Side): void {
  if (side === home) delete c[SIDE_KEY];
  else c[SIDE_KEY] = 1;
}

/** Turns balancing of floating Node [t] on or off. True when that changed anything. */
export function setBalanced(t: RawTopic, on: boolean): boolean {
  if (isBalanced(t) === on) return false;
  if (on) t[BALANCE_KEY] = 1;
  else delete t[BALANCE_KEY];
  return true;
}

/** The provider of XMind's saved right-number (how many of a Node's branches go right, set by hand). */
export const UNBALANCED = 'org.xmind.ui.map.unbalanced';

/** Xmind's saved "right-number" (a map whose sides were set by hand), or null. */
export function savedRightNumber(root: RawTopic): number | null {
  const exts = root.extensions;
  if (!Array.isArray(exts)) return null;
  for (const e of exts as { provider?: unknown; content?: unknown }[]) {
    if (e?.provider !== UNBALANCED || !Array.isArray(e.content)) continue;
    const c = (e.content as { name?: unknown; content?: unknown }[])[0];
    if (c && typeof c.content === 'string') {
      const n = parseInt(c.content, 10);
      if (!isNaN(n)) return n;
    }
  }
  return null;
}
