// What the line of a free Excel or CSV file says about how it shows (docs/design/tables-and-excel.md §4, step E2), written
// as a PDF's page is (pdfline.ts): no size, or a size shaped like a card, is the card; any other size shows the sheet in a
// frame that big. "#Sheet2" in the link is the sheet a device that never changed it starts at. Plain functions.

import { isSheetName } from '../sheet/model';
import { baseName } from './embed';
import type { Size } from './imagesize';
import { cardShaped } from './pdfline';
import { MAX_PICTURE_WIDTH } from './resize';
import type { Embed } from '../note/syntax/embed';

/** The frame is never smaller than this: a column and a row or two, and the sheets' names. */
export const MIN_SHEET_WIDTH = 160, MIN_SHEET_HEIGHT = 66;

export const isSheet = (target: string): boolean => isSheetName(baseName(target));

/** Does the line [e] show its file's sheet (not the card)? */
export function showsSheet(e: Embed): boolean {
  return isSheet(e.target) && e.width !== undefined && e.height !== undefined && !cardShaped(e.width, e.height);
}

/** The sheet the line of [target] starts at: its "#name", else null. */
export function startSheet(target: string): string | null {
  const i = target.indexOf('#');
  return i < 0 ? null : target.slice(i + 1) || null;
}

/** [r] as a sheet's frame is written: a corner let go at a card's shape must not turn the sheet into its card. */
export const sheetRect = <R extends Size>(r: R): R => ({ ...r, ...sheetSize(r.w, r.h) });

/** [w] by [h] within what a frame can be drawn at, and never a card's shape, which would be read as one. */
export function sheetSize(w: number, h: number): Size {
  const wide = Math.min(MAX_PICTURE_WIDTH, Math.max(MIN_SHEET_WIDTH, Math.round(w)));
  const high = Math.min(MAX_PICTURE_WIDTH, Math.max(MIN_SHEET_HEIGHT, Math.round(h)));
  return { w: wide, h: cardShaped(wide, high) ? high + 2 : high };
}
