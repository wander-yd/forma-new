// What of a sheet (sheet/model.ts) shows in a frame on the space (docs/design/tables-and-excel.md §4): from its top left,
// as many columns and rows as the frame has room for, and as many sheet names as fit under it. The words keep their size,
// so a bigger frame shows more. Plain functions: the drawing is space/objects/sheetspots.ts.

import type { CellKind, SheetTable } from '../sheet/model';
import type { Size } from './imagesize';
import { sheetSize } from './sheetline';

/** The height of a row, in map px. */
export const SHEET_ROW = 22;
/** The height of the row of sheet names: a finger's on a phone. */
export const tabsHeight = (phone: boolean): number => (phone ? 44 : 26);
/** The width of a column when the file gives some widths and not this one, and the narrowest one drawn. */
const COL = 64, COL_LEAST = 8;
/** A column of a file without any widths (a CSV file) takes its words' width, within these. */
const FIT_LEAST = 40, FIT_MOST = 240, FIT_ROWS = 100;
/** A CJK character, a full-width one, or a picture-like sign takes two of a Latin one's place. */
const WIDE = /[ᄀ-ᅟ⺀-〿぀-ヿ㄀-ㆯ㇀-㿿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|[\u{1f300}-\u{1faff}]|[\u{20000}-\u{3fffd}]/u;

/** About how wide [text] is, in Latin letters (its longest line). */
export function textUnits(text: string): number {
  let most = 0, n = 0;
  for (const c of text) {
    if (c === '\n') n = 0;
    else most = Math.max(most, (n += WIDE.test(c) ? 2 : 1));
  }
  return most;
}

/** The width of each shown column. */
export function colWidths(table: SheetTable): number[] {
  if (table.cols.some((c) => c.width !== undefined)) return table.cols.map((c) => Math.max(COL_LEAST, Math.round(c.width ?? COL)));
  const units = table.cols.map(() => 0);
  for (const row of table.rows.slice(0, FIT_ROWS)) row.cells.forEach((cell, i) => { if (cell) units[i] = Math.max(units[i], textUnits(cell.text)); });
  return units.map((n) => Math.min(FIT_MOST, Math.max(FIT_LEAST, n * 7 + 12)));
}

export interface GridCell { text: string; kind: CellKind; colSpan: number; rowSpan: number }
/** [cols]: the widths of the columns drawn. [rows]: the cells of each row drawn; one under a merged cell is left out. */
export interface SheetGrid { cols: number[]; rows: GridCell[][] }

/** The part of [table] a room of [room] px shows (the last column and row may be cut by its edge). */
export function sheetGrid(table: SheetTable, widths: readonly number[], room: Size): SheetGrid {
  const cols: number[] = [];
  for (let wide = 0; cols.length < widths.length && wide < room.w; wide += cols[cols.length - 1]) cols.push(widths[cols.length]);
  const count = Math.min(table.rows.length, Math.max(0, Math.ceil(room.h / SHEET_ROW)));
  const spans = new Map<string, { rows: number; cols: number }>(), covered = new Set<string>();
  for (const m of table.merges) {
    if (m.row >= count || m.col >= cols.length) continue;
    const rows = Math.min(m.rows, count - m.row), wide = Math.min(m.cols, cols.length - m.col);
    spans.set(`${m.row},${m.col}`, { rows, cols: wide });
    for (let r = m.row; r < m.row + rows; r++) {
      for (let c = m.col; c < m.col + wide; c++) if (r !== m.row || c !== m.col) covered.add(`${r},${c}`);
    }
  }
  const rows = table.rows.slice(0, count).map((row, r) => cols.flatMap((_, c): GridCell[] => {
    if (covered.has(`${r},${c}`)) return [];
    const cell = row.cells[c], span = spans.get(`${r},${c}`);
    return [{ text: cell?.text ?? '', kind: cell?.kind ?? 'text', colSpan: span?.cols ?? 1, rowSpan: span?.rows ?? 1 }];
  }));
  return { cols, rows };
}

/** The frame Show sheet makes: the whole sheet, and its names when there are several, when that is small; else its top left. */
export function sheetBox(table: SheetTable, names: readonly string[], phone: boolean): Size {
  const tabbed = names.length > 1;
  const tabs = tabbed ? names.reduce((n, name) => n + tabWidth(name, phone), 2) : 0;
  const wide = Math.max(tabs, colWidths(table).reduce((n, w) => n + w, 2));
  const high = Math.max(1, table.rows.length) * SHEET_ROW + 2 + (tabbed ? tabsHeight(phone) : 0);
  return sheetSize(Math.min(wide, phone ? 340 : 480), Math.min(high, 320));
}

/** A sheet's name under the table is this wide. */
export const tabWidth = (name: string, phone: boolean): number => Math.min(140, Math.max(phone ? 44 : 32, textUnits(name) * 7 + 18));
/** The button that lists all the sheets, when their names do not all fit. */
export const moreWidth = (phone: boolean): number => (phone ? 44 : 32);

/** The names that fit in [room] px, [from] up to (not with) [to], the [current] one among them; [more]: not all of them. */
export function tabsShown(names: readonly string[], current: number, room: number, phone: boolean): { from: number; to: number; more: boolean } {
  const widths = names.map((n) => tabWidth(n, phone));
  if (widths.reduce((n, w) => n + w, 0) <= room) return { from: 0, to: names.length, more: false };
  const left = room - moreWidth(phone);
  let from = 0, to = 0, used = 0;
  // From the first name; when the current one is not reached, names at the front make way for it.
  while (to < names.length && (to <= current || used + widths[to] <= left)) {
    used += widths[to++];
    while (used > left && from < current) used -= widths[from++];
  }
  return { from, to: Math.max(to, current + 1), more: true };
}

/** The letters Excel names the column at [at] (0 = A) by: A … Z, AA … */
export function colName(at: number): string {
  let name = '';
  for (let n = at + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Where each column of [widths] starts, and after them where the last one ends. */
export function colStarts(widths: readonly number[]): number[] {
  const starts = [0];
  for (const w of widths) starts.push(starts[starts.length - 1] + w);
  return starts;
}

/** The columns or rows (by their [starts], colStarts) that are in [size] px from [from]: [first, after the last). */
export function inSight(starts: readonly number[], from: number, size: number): { from: number; to: number } {
  const count = starts.length - 1;
  // The last one that starts at or before [at].
  const at = (x: number): number => {
    let lo = 0, hi = count;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= x) lo = mid; else hi = mid - 1;
    }
    return lo;
  };
  const first = Math.min(at(Math.max(0, from)), Math.max(0, count - 1));
  return { from: first, to: Math.min(count, at(Math.max(0, from + size)) + 1) };
}
