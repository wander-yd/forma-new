// What Recentre goes to: the central Node and the Nodes right under it (its first branches), as one rectangle in map
// units. Floating notes, boards and pictures far off are left out, so the view lands on the middle of the map and not
// on the middle of everything. Only calculates.

import type { Box } from '../layout';
import { holdPx, pagePad, type PagePad } from './pagepad';
import { fitPan, type Edge, type Pan, type Rect, type Size } from './viewport';

/** The bounds of the central Node and its first branches, or null when there is no central Node drawn. */
export function centreRect(boxes: readonly Box[]): Rect | null {
  const root = boxes.find((b) => b.depth === 0 && !b.parentId && !b.floating);
  if (!root) return null;
  const near = boxes.filter((b) => b === root || (b.parentId === root.id && !b.floating));
  const x0 = Math.min(...near.map((b) => b.x)), y0 = Math.min(...near.map((b) => b.y));
  const x1 = Math.max(...near.map((b) => b.x + b.w)), y1 = Math.max(...near.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Zoomed out further than this, a Node's words (13-14 px at 100%) cannot be read on a phone. */
export const READABLE = 0.75;

/**
 * Where a mind map with no kept position opens on a phone (owner, 2026-12-25): the whole map while its words can still be
 * read, else what Recentre shows, never under READABLE. Null: nothing to change (a desktop's width, the whole map can
 * be read, no central Node or no branches on it, no room), and the map is fitted as before. A central Node and first branches too big for the
 * view even at READABLE have the central Node in the middle on that axis.
 */
export function phoneStart(boxes: readonly Box[], content: Rect, view: Size): Pan | null {
  if (view.w >= NARROW) return null;
  const whole = fitPan(content, view);
  if (!whole || whole.scale >= READABLE) return null;
  const near = centreRect(boxes), root = boxes.find((b) => b.depth === 0 && !b.parentId && !b.floating);
  // (A central Node with no branches would be all there is to see: what else is on the map is shown by fitting it.)
  if (!near || !root || !boxes.some((b) => b.parentId === root.id && !b.floating)) return null;
  const fit = fitPan(near, view);
  if (!fit || fit.scale >= READABLE) return fit;
  const scale = READABLE;
  const mid = (size: number, from: number, len: number, rootFrom: number, rootLen: number): number =>
    size / 2 - (len * scale <= size ? from + len / 2 : rootFrom + rootLen / 2) * scale;
  return { scale, tx: mid(view.w, near.x, near.w, root.x, root.w), ty: mid(view.h, near.y, near.h, root.y, root.h) };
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
  const m = pageMargins(view, inset);
  return { tx: m.left - title.x, ty: m.top - title.y, scale: 1 };
}

/** How far (px) a page's top left corner sits from the left and top of the view when the view is at the top (see topPan). */
function pageMargins(view: { w: number; h: number }, inset: number): { left: number; top: number } {
  const narrow = view.w < NARROW;
  return { left: narrow ? 16 : 48, top: inset + (narrow ? 16 : 32) };
}

/**
 * The hard edge of a page (OneNote's): the view may not go further up or left than the top-left corner of everything on
 * the page, with the margin Back to top leaves. The corner is the leftmost and the topmost of ALL the boxes, not the
 * title's: a file made before the edge may hold things left of or above the title, and they stay reachable. The far
 * corner is the rightmost and the bottommost of all of them: the view may go one screen past it (viewport.ts Edge), and
 * it moves out as something is put near it. How much of that screen stays empty is the setting in pagepad.ts (hold). Null for a mind map (no page title), where the view is free.
 * [more]: what is drawn beside the boxes (the free frames).
 */
export function pageEdge(boxes: readonly Box[], view: { w: number; h: number }, inset = 0, pad: PagePad = pagePad(), more: readonly Rect[] = []): Edge | null {
  if (!pageTitleOf(boxes)) return null;
  let x = Infinity, y = Infinity, fx = -Infinity, fy = -Infinity;
  for (const b of more.length > 0 ? [...boxes, ...more] : boxes) {
    if (b.x < x) x = b.x;
    if (b.y < y) y = b.y;
    if (b.x + b.w > fx) fx = b.x + b.w;
    if (b.y + b.h > fy) fy = b.y + b.h;
  }
  return { x, y, ...pageMargins(view, inset), far: { x: fx, y: fy }, hold: { x: holdPx(pad, view.w), y: holdPx(pad, view.h) } };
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
