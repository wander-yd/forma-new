// What Recentre goes to: the central Node and the Nodes right under it (its first branches), as one rectangle in map
// units. Floating notes, boards and pictures far off are left out, so the view lands on the middle of the map and not
// on the middle of everything. Only calculates.

import type { Box } from '../layout';
import type { Pan, Rect } from './viewport';

/** The bounds of the central Node and its first branches, or null when there is no central Node drawn. */
export function centreRect(boxes: readonly Box[]): Rect | null {
  const root = boxes.find((b) => b.depth === 0 && !b.parentId && !b.floating);
  if (!root) return null;
  const near = boxes.filter((b) => b === root || (b.parentId === root.id && !b.floating));
  const x0 = Math.min(...near.map((b) => b.x)), y0 = Math.min(...near.map((b) => b.y));
  const x1 = Math.max(...near.map((b) => b.x + b.w)), y1 = Math.max(...near.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The title of a page (layout.ts Box.page), or null for a mind map. */
export function pageTitleOf(boxes: readonly Box[]): Box | null {
  return boxes.find((b) => b.page && !b.parentId) ?? null;
}

/** Narrower than this (px), a view is a phone's: the page sits closer to the edges. */
const NARROW = 600;

/**
 * Where a page opens and where Back to top goes (docs/design/page-space.md): its title near the top left of a view of
 * [view] px, at 100% (a phone too), as OneNote shows a page; [inset] px lower when a bar floats over the top of the view
 * (the format bar, the branch tabs).
 */
export function topPan(title: Pick<Box, 'x' | 'y'>, view: { w: number; h: number }, inset = 0): Pan {
  const narrow = view.w < NARROW;
  return { tx: (narrow ? 16 : 48) - title.x, ty: inset + (narrow ? 16 : 32) - title.y, scale: 1 };
}

/**
 * What an arrow key picks on a page with nothing selected (docs/design/page-space.md): the thing nearest the top left,
 * among what stands on the page by itself (floating Nodes, note boxes, boards, pictures; not the title, not a Node's
 * branches); by its top, then its left. Null when the page has nothing on it.
 */
export function firstOnPage(boxes: readonly Box[]): string | null {
  let best: Box | null = null;
  for (const b of boxes) {
    if (b.parentId || b.page || !b.floating) continue;
    if (!best || b.y < best.y - 0.5 || (Math.abs(b.y - best.y) <= 0.5 && b.x < best.x)) best = b;
  }
  return best?.id ?? null;
}
