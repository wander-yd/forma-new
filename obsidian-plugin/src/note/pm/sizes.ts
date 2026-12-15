// A table's column widths and row heights in the editor's document (design 2026-12-14). A width is the `colwidth` of
// every cell in its column (what prosemirror-tables itself keeps, so its column tools carry it); a row's minimum
// height is the row's `height`. The Markdown holds them as markers, from the header cells and the rows (convert.ts).

import { Node } from 'prosemirror-model';
import { Transaction } from 'prosemirror-state';
import { clampHeight, clampWidth } from '../tablesize';

export interface Sizes {
  /** Per column, px or null (automatic). */
  widths: (number | null)[];
  /** Per row, a minimum in px or null (automatic). */
  heights: (number | null)[];
}

/** A table's sizes: widths from its header row, heights from its rows. */
export function sizesOf(table: Node): Sizes {
  const widths: (number | null)[] = [];
  const heights: (number | null)[] = [];
  table.forEach((row, _, ri) => {
    heights.push((row.attrs.height as number | null) ?? null);
    if (ri === 0) row.forEach((cell) => { widths.push((cell.attrs.colwidth as number[] | null)?.[0] ?? null); });
  });
  return { widths, heights };
}

const RESIZE = 'fn-resize';

/**
 * Says that [tr] only resizes something (a table's column or row, a picture) and does not move the caret. The note
 * map grows with the document, but it must not pan the view to the caret for it: a long note with the caret off
 * screen would jump back each time a drag paused (review 2026-12-14 B1).
 */
export function markResize(tr: Transaction): Transaction { return tr.setMeta(RESIZE, true); }

/** Was [tr] marked by markResize? */
export const isResize = (tr: Transaction): boolean => tr.getMeta(RESIZE) === true;

/** Sets the sizes of the table at [tablePos] (only what differs; the document keeps its shape). */
export function applySizes(tr: Transaction, tablePos: number, sizes: Sizes): Transaction {
  markResize(tr);
  const table = tr.doc.nodeAt(tablePos);
  if (!table) return tr;
  table.forEach((row, rowOffset, ri) => {
    const rowPos = tablePos + 1 + rowOffset;
    const height = sizes.heights[ri] ?? null;
    if (((row.attrs.height as number | null) ?? null) !== height) tr.setNodeMarkup(rowPos, null, { ...row.attrs, height });
    row.forEach((cell, cellOffset, ci) => {
      const width = sizes.widths[ci] ?? null;
      if (((cell.attrs.colwidth as number[] | null)?.[0] ?? null) !== width) {
        tr.setNodeMarkup(rowPos + 1 + cellOffset, null, { ...cell.attrs, colwidth: width === null ? null : [width] });
      }
    });
  });
  return tr;
}

export const hasSizes = (s: Sizes): boolean => s.widths.some((w) => w !== null) || s.heights.some((h) => h !== null);

/** The narrowest a column and the lowest a row may get when a whole table is scaled. */
export const SCALE_MIN_W = 30, SCALE_MIN_H = 16;

/** [widths] scaled to add up to [total] px, keeping their proportions; the rounding goes to the widest column. */
export function scaleWidths(widths: readonly number[], total: number): number[] {
  const sum = widths.reduce((a, b) => a + b, 0);
  if (sum <= 0) return widths.slice();
  const out = widths.map((w) => clampWidth(Math.max(SCALE_MIN_W, Math.round((w * total) / sum))));
  const diff = Math.round(total) - out.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    const k = out.indexOf(Math.max(...out));
    if (out[k] + diff >= SCALE_MIN_W) out[k] = clampWidth(out[k] + diff);
  }
  return out;
}

/** [heights] times [factor], each at least SCALE_MIN_H. */
export const scaleHeights = (heights: readonly number[], factor: number): number[] =>
  heights.map((h) => clampHeight(Math.max(SCALE_MIN_H, Math.round(h * factor))));
