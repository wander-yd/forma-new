// Where the small bar beside selected words goes (design highlight-colours.md, H2). Only numbers: the bar's own
// drawing is note/select-bar.ts.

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
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  const x = sel.oneLine ? (sel.left + sel.right) / 2 - bar.w / 2 : sel.left;
  const left = Math.round(clamp(x, MARGIN, host.w - bar.w - MARGIN));
  const over = Math.round(clamp(sel.top - GAP - bar.h, MARGIN, host.h - bar.h - MARGIN));
  // Under the words when there is no room above, or when above would sit on [avoid] (the Table button over the note's corner).
  const hits = !!avoid && left < avoid.right && left + bar.w > avoid.left && over < avoid.bottom && over + bar.h > avoid.top;
  const below = sel.top - GAP - bar.h < MARGIN || hits;
  return { left, top: below ? Math.round(clamp(sel.bottom + GAP, MARGIN, host.h - bar.h - MARGIN)) : over, below };
}
