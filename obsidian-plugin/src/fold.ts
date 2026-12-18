// Xmind's fold / unfold button (the XMind research notes (not published), "Fold / unfold
// button"): a small circle 12 beyond the topic's outer edge, on its line.
// Folded topics always show it (radius 8, with the hidden count); a topic
// with children shows the small fold circle (radius 4.5) only while
// selected. Neither is shown or tappable at zoom <= 0.5. The root has none.

import { Box } from './layout';

export const FOLD_DISTANCE = 12;
export const FOLD_R = 6;
export const FOLD_DRAWN_R = 4.5; // 6 * 0.75
export const UNFOLD_R = 8;
export const MIN_ZOOM = 0.5;

export interface FoldButton { id: string; cx: number; cy: number; r: number; folded: boolean; edgeX: number }

/** The button for [b], if it has one now. */
export function foldButton(b: Box, selected: boolean, zoom: number): FoldButton | null {
  if (zoom <= MIN_ZOOM || b.depth <= 0) return null; // the central Node and a page's title do not fold
  if (!b.folded && !(selected && b.foldable)) return null;
  const edgeX = b.side > 0 ? b.x + b.w : b.x;
  return {
    id: b.id,
    cx: edgeX + b.side * FOLD_DISTANCE,
    cy: b.y + b.h / 2,
    r: b.folded ? UNFOLD_R : FOLD_DRAWN_R,
    folded: b.folded,
    edgeX,
  };
}

/** Xmind writes more than 99 hidden topics as "···". */
export function foldCount(n: number): string {
  return n > 99 ? '···' : String(n);
}

/**
 * The topic whose fold button is at world point (x, y): the button grown
 * by 1.5 x its radius, joined with the strip back to the topic's edge.
 */
export function hitFoldButton(boxes: readonly Box[], selectedIds: string[], zoom: number, x: number, y: number): string | null {
  for (const b of boxes) {
    const f = foldButton(b, selectedIds.includes(b.id), zoom);
    if (!f) continue;
    const reach = (f.folded ? UNFOLD_R : FOLD_R) * 1.5;
    const x0 = Math.min(f.edgeX, f.cx - reach), x1 = Math.max(f.edgeX, f.cx + reach);
    if (x >= x0 && x <= x1 && y >= f.cy - reach && y <= f.cy + reach) return b.id;
  }
  return null;
}
