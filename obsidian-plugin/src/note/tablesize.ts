// How a table's column widths are drawn (design 2026-12-14). One rule for the canvas (html.ts), the editor (pm/schema.ts
// and pm/sizing.ts) and a copy to other apps, so a table is the same width wherever it shows.
//
// The table is exactly as wide as its columns added up, in a fixed layout, so no text pushes a column wider. A column
// with no width (a note edited by hand) counts DEFAULT_COL. No width at all: nothing is added, and the table is as it
// always was.

import { HEIGHT_MAX, HEIGHT_MIN, WIDTH_MAX, WIDTH_MIN } from './syntax/marks';

/** What a column with no width of its own counts as, when others have one. */
export const DEFAULT_COL = 100;

export interface TableLayout {
  /** Each column's width in px, or null for the browser's own choice. */
  cols: (number | null)[];
  /** The table's inline style (its width). */
  style: string;
}

/** The layout for [widths], or null when no column has a width (a table with no size). */
export function tableLayout(widths: readonly (number | null | undefined)[] | undefined): TableLayout | null {
  if (!widths || widths.every((w) => w == null)) return null;
  const cols = widths.map((w) => w ?? null);
  const total = cols.reduce<number>((sum, w) => sum + (w ?? DEFAULT_COL), 0);
  return { cols, style: `width:${total}px` };
}

/** The width of the widest sized table inside [root] (a built note), or 0: a note's box has to hold it. */
export function sizedTablesWidth(root: Element): number {
  let w = 0;
  for (const t of Array.from(root.querySelectorAll<HTMLElement>('table.fn-sized'))) w = Math.max(w, t.offsetWidth);
  return w;
}

/**
 * The width a note's pictures that have a size in their line need, from the note's left edge to the right edge of the
 * furthest one, or 0: a note's box has to hold them. [zoom]: how much [root] is scaled on screen (the editor).
 */
export function sizedPicturesWidth(root: Element, zoom = 1): number {
  const left = root.getBoundingClientRect().left;
  let w = 0;
  for (const p of Array.from(root.querySelectorAll<HTMLElement>('.fn-pic.fn-sized'))) w = Math.max(w, (p.getBoundingClientRect().right - left) / zoom + (parseFloat((p.ownerDocument.defaultView ?? window).getComputedStyle(p).marginRight) || 0)); // the gap after it is part of the line
  return Math.ceil(w);
}

// The limits are part of the Markdown grammar (syntax/marks.ts), which reads and writes only numbers inside them.
export { WIDTH_MAX };

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(n)));
export const clampWidth = (n: number): number => clamp(n, WIDTH_MIN, WIDTH_MAX);
export const clampHeight = (n: number): number => clamp(n, HEIGHT_MIN, HEIGHT_MAX);
