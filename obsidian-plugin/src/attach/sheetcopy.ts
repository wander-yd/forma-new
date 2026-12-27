// Copy as table (docs/design/tables-and-excel.md §4, step E3): a sheet's shown cells as a table of note text, which a
// paste into a note box reads back as a table. At most COPY_ROWS by COPY_COLS; the words go as they are shown. Plain
// functions: the clipboard is the screen's.

import { type Block, type Run, writeMarkdown } from '../note/markdown';
import type { SheetTable } from '../sheet/model';

export const COPY_ROWS = 200, COPY_COLS = 30;

/** [written]: the table as note text; [rows], [cols]: how many went; [more…]: there were more of them than go. */
export interface SheetCopy { written: string; rows: number; cols: number; moreRows: boolean; moreCols: boolean }

/** The table of [table], without the empty rows and columns around its words. Null when it has no words. */
export function sheetCopy(table: SheetTable): SheetCopy | null {
  let top = Infinity, bottom = -1, left = Infinity, right = -1;
  table.rows.forEach((row, r) => row.cells.forEach((cell, c) => {
    if (!cell || cell.text.trim() === '') return;
    top = Math.min(top, r);
    bottom = Math.max(bottom, r);
    left = Math.min(left, c);
    right = Math.max(right, c);
  }));
  if (bottom < 0) return null;
  const rows = Math.min(bottom - top + 1, COPY_ROWS), cols = Math.min(right - left + 1, COPY_COLS);
  const cells: Run[][][] = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c): Run[] => {
    const text = table.rows[top + r].cells[left + c]?.text.replace(/\r\n?/g, '\n').trim() ?? '';
    return text ? [{ text }] : [];
  }));
  const block: Block = { type: 'table', align: Array.from({ length: cols }, () => null), rows: cells };
  return {
    written: writeMarkdown({ blocks: [block] }, { fresh: true }),
    rows, cols,
    moreRows: bottom - top + 1 > rows,
    moreCols: right - left + 1 > cols,
  };
}

/** What is said after [copy] went on the clipboard. */
export function sheetCopyWords({ moreRows, moreCols }: SheetCopy): string {
  const some = [moreRows ? `${COPY_ROWS} rows` : '', moreCols ? `${COPY_COLS} columns` : ''].filter(Boolean).join(' and ');
  return `Forma: copied${some ? ` the first ${some}` : ''}. Paste it into a note box.`;
}
