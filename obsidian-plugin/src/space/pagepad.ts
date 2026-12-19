// How much empty space a page keeps past its last thing (right and bottom): the setting "Extra space past the last item",
// kept on this device (not in the .forma file). Only calculates: main.ts keeps the choice, space/centre.ts makes the Edge.

export type PagePad = 'small' | 'medium' | 'large';

/** Medium until the setting picks another. */
export const DEFAULT_PAD: PagePad = 'medium';

/** About one Node's width (px): Medium never leaves less than this past the last thing. */
export const NODE_WIDTH = 240;

/** A stored value, checked: anything but the three words is the default. */
export function parsePad(v: unknown): PagePad {
  return v === 'small' || v === 'medium' || v === 'large' ? v : DEFAULT_PAD;
}

/**
 * How many px of a view of [len] px the page may stay in view at its far end, so that the empty space past the last thing is
 * the view's [len] less this. Small: 1/8 of the view empty; Medium: 1/4, and one Node width at least; Large: the whole view.
 */
export function holdPx(pad: PagePad, len: number): number {
  if (!(len > 0)) return 0;
  const empty = pad === 'small' ? len / 8 : pad === 'medium' ? Math.max(len / 4, NODE_WIDTH) : len;
  return Math.max(0, len - Math.min(len, empty));
}

let current: PagePad = DEFAULT_PAD;
/** The choice now (read at every move of the view). */
export function pagePad(): PagePad { return current; }
export function setPagePad(p: PagePad): void { current = p; }
