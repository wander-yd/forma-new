// Where the small bar beside selected words goes (design highlight-colours.md, H2). Only numbers: the bar's own
// drawing is note/select-bar.ts.

import { keepIn, sideFor } from '../ui/popup';

export interface SelectionBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The words are on one line (the bar is centred over them) or on several (the bar starts where the words start). */
  oneLine: boolean;
}

export interface Rect { left: number; right: number; top: number; bottom: number }

const MARGIN = 4;
const GAP = 6;

/**
 * The bar's top left in the pane (the pane's own coordinates, not the screen's): over the words, under them when there
 * is no room above, and always inside the pane.
 */
export function barPosition(sel: SelectionBox, bar: { w: number; h: number }, host: { w: number; h: number }, avoid?: Rect | null): { left: number; top: number; below: boolean } {
  const inside = (y: number): number => Math.round(keepIn(y, bar.h, host.h, MARGIN));
  const x = sel.oneLine ? (sel.left + sel.right) / 2 - bar.w / 2 : sel.left;
  const left = Math.round(keepIn(x, bar.w, host.w, MARGIN));
  const over = inside(sel.top - GAP - bar.h);
  // Under the words when there is no room above, or when above would sit on [avoid] (a button over the note's corner).
  const hits = !!avoid && left < avoid.right && left + bar.w > avoid.left && over < avoid.bottom && over + bar.h > avoid.top;
  const below = hits || sideFor('above', bar.h + GAP + MARGIN, { above: sel.top, below: host.h - sel.bottom }, 'always') === 'below';
  return { left, top: below ? inside(sel.bottom + GAP) : over, below };
}
