// A table cell can start with markers, hidden comments that say how the cell looks: its colour `<!--bg:yellow-->`,
// its column's width `<!--w:120-->` (header cells) and its row's minimum height `<!--h:48-->` (first cells). They
// are part of the note's text, so rows, columns, undo, copy and Turn into map carry them along. Plain strings only.

import { Fill, isFill } from '../fill';

const MARKER = /^<!--(bg|w|h):([a-z0-9]+)-->/;
/** Limits of a column width and a row height, in px (the Markdown reads and writes only numbers inside them). */
export const WIDTH_MIN = 20, WIDTH_MAX = 3000, HEIGHT_MIN = 10, HEIGHT_MAX = 2000;

const W_RANGE = [WIDTH_MIN, WIDTH_MAX], H_RANGE = [HEIGHT_MIN, HEIGHT_MAX];
const sizeIn = (v: string, [min, max]: number[]): number | null => (/^\d{1,5}$/.test(v) && +v >= min && +v <= max ? +v : null);

export interface CellMarks { fill: Fill | null; w: number | null; h: number | null }

/**
 * A cell's leading markers, read the one way: they run while each is a marker with a valid value (a colour from the
 * palette, a size in range); the first one that is not, and what follows, is the cell's words. Of those markers the
 * cell at ([row], [col]) takes the first of each kind that it can have: a width only in the header row, a height only
 * in the first column. The others (a second colour, a width moved down a row) have no effect and are not shown.
 * [lead]: the markers as written; [rest]: the words after them (spaces before the markers dropped).
 */
export function readMarks(cell: string, row = -1, col = -1): { marks: CellMarks; lead: string; rest: string } {
  const marks: CellMarks = { fill: null, w: null, h: null };
  let rest = cell.replace(/^ +/, '');
  let lead = '';
  for (;;) {
    const m = MARKER.exec(rest);
    if (!m) break;
    const [all, kind, v] = m;
    if (kind === 'bg') {
      if (!isFill(v)) break;
      if (marks.fill === null) marks.fill = v;
    } else {
      const n = sizeIn(v, kind === 'w' ? W_RANGE : H_RANGE);
      if (n === null) break;
      if (kind === 'w' && row === 0 && marks.w === null) marks.w = n;
      if (kind === 'h' && col === 0 && marks.h === null) marks.h = n;
    }
    lead += all;
    rest = rest.slice(all.length);
  }
  return { marks, lead, rest };
}

/** The markers to write at the start of a cell; the order is always colour, width, height. */
export const writeMarks = (fill: Fill | null, w: number | null, h: number | null): string =>
  (fill ? `<!--bg:${fill}-->` : '') + (w !== null ? `<!--w:${w}-->` : '') + (h !== null ? `<!--h:${h}-->` : '');

/** A cell's words that begin like a marker are escaped, so they are read back as words. */
export const escapeMarkWords = (s: string): string => (readMarks(s).lead !== '' ? `\\${s}` : s);
