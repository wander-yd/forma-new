// The "✓ N" mark and the corner hint of Hide Done and the Display filters (docs/design/top-bar-display.md section 5, HD2).
// A Node with Nodes hidden right under it carries a small "✓ N" at the lower corner of its outer end (like Fold's number);
// a click on it shows what is hidden there. A hint at the bottom left of the space says how many are hidden in all; a click
// on it turns the options off. This works out where the mark is, what a point hits, and the words. Only calculates;
// space/render.ts draws the mark and mapview/hiddenhint.ts the hint.

import type { Box } from '../layout';
import { type LookOptions, lookOn } from './hide';
import { filtering } from '../search/match';

/** One rectangle of the world. */
export interface MarkRect { x: number; y: number; w: number; h: number }

/** The mark's size (world px): its height, the room around its words, the width of a character, how far it hangs below the box. */
const MARK = { h: 14, pad: 5, char: 6.5, below: 9 };
/** Zoomed out further than this the mark is not drawn (it would not be readable; the fold count goes the same way). */
export const MARK_MIN_SCALE = 0.4;
/** A finger needs this much (screen px) to hit the mark (CLAUDE.md rule 13). */
export const MARK_TOUCH = 44;

/** The words of the mark of a Node with [n] Nodes hidden under it. */
export function hiddenText(n: number): string {
  return `✓ ${n > 99 ? '99+' : n}`;
}

/** Is the mark of [b] drawn at zoom [scale]? */
export function hiddenShown(b: Pick<Box, 'hiddenHere'>, scale: number): boolean {
  return (b.hiddenHere ?? 0) > 0 && scale >= MARK_MIN_SCALE;
}

/** Where the mark of [b] is: under the box, at its outer end (away from the line to its parent, so the lines stay clear). */
export function hiddenRect(b: Pick<Box, 'x' | 'y' | 'w' | 'h' | 'side'>, n: number): MarkRect {
  const w = Math.round(MARK.pad * 2 + hiddenText(n).length * MARK.char);
  return { x: b.side < 0 ? b.x : b.x + b.w - w, y: b.y + b.h + MARK.below - MARK.h, w, h: MARK.h };
}

const inside = (r: MarkRect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/**
 * The Node whose mark is at world point (x, y), or null. The mark itself counts, except where it lies over another Node's
 * box (it hangs a little over its own box, and the Node under the point wins over a neighbour). With a finger ([touch]) the
 * mark has the room [MARK_TOUCH] screen px asks for around it, but only where no box is.
 */
export function hiddenMarkAt(boxes: readonly Box[], x: number, y: number, scale: number, touch = false): string | null {
  const marked = boxes.filter((b) => hiddenShown(b, scale));
  if (marked.length === 0) return null;
  const under = boxes.filter((b) => inside(b, x, y));
  for (const b of marked) if (inside(hiddenRect(b, b.hiddenHere!), x, y) && under.every((u) => u.id === b.id)) return b.id;
  if (!touch || under.length > 0) return null;
  const need = MARK_TOUCH / scale;
  for (const b of marked) {
    const r = hiddenRect(b, b.hiddenHere!);
    const grow = { x: r.x - Math.max(0, (need - r.w) / 2), y: r.y - Math.max(0, (need - r.h) / 2), w: Math.max(r.w, need), h: Math.max(r.h, need) };
    if (inside(grow, x, y)) return b.id;
  }
  return null;
}

/** The corner hint's words for [n] Nodes hidden: "6 Done hidden" when only Hide Done is on, else "6 hidden"; '' when none. */
export function hintText(o: LookOptions, n: number): string {
  if (n <= 0 || !lookOn(o)) return '';
  return o.hideDone && !filtering(o.filter) ? `${n} Done hidden` : `${n} hidden`;
}
