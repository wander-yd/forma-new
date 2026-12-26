// What a sheet of an Excel or CSV file looks like once read (docs/design/tables-and-excel.md §10): only what is shown,
// which is words, merged cells and column widths. Nothing here can be written back: Forma never writes an Excel file.

/** How a cell's words are to be set: numbers and dates stand on the right, TRUE and errors in the middle. */
export type CellKind = 'text' | 'number' | 'date' | 'bool' | 'error';

/** One cell, as Excel shows it. [text] may have line ends. */
export interface SheetCell { text: string; kind: CellKind }

/** A column that is shown: [at] is its place in the file (0 = A), [width] in pixels, absent when the file does not say. */
export interface SheetCol { at: number; width?: number }

/** A row that is shown: [at] is its place in the file (0 = row 1); [cells] go with the columns, one each. */
export interface SheetRow { at: number; cells: (SheetCell | null)[] }

/** A merged cell, counted in the shown rows and columns: its words are in the cell at [row], [col]; the others are empty. */
export interface SheetMerge { row: number; col: number; rows: number; cols: number }

export interface SheetTable {
  cols: SheetCol[];
  rows: SheetRow[];
  merges: SheetMerge[];
  /** There is more than what is here: rows after [MAX_ROWS] or columns after [MAX_COLS]. */
  cut: boolean;
}

/** A workbook (a CSV file is one with one sheet). Hidden sheets are not in it. */
export interface SheetFile {
  /** The sheets' names, in their order. */
  names: string[];
  /** The one that was in front when the file was saved. */
  active: number;
  /** The sheet [i], read when it is first asked for. Throws SheetError. */
  read(i: number): SheetTable;
}

/** The most of one sheet that is read, counted from A1. */
export const MAX_ROWS = 5_000, MAX_COLS = 100;

/** The files that can be shown as sheets. An old .xls is one too: it says what to do with it. */
export const isSheetName = (name: string): boolean => /\.(?:xlsx|xlsm|xls|csv)$/i.test(name);

/** Why a file cannot be shown. */
export type SheetTrouble = 'damaged' | 'locked' | 'oldxls' | 'toobig' | 'notsheet';

const WORDS: Record<SheetTrouble, string> = {
  damaged: 'This file is damaged.',
  locked: 'This file has a password.',
  oldxls: 'This is an old .xls file. Save it as .xlsx in Excel to see it here.',
  toobig: 'This file is too big to show here.',
  notsheet: 'This kind of file cannot be shown here.',
};
/** The sentence that says so. */
export const sheetTroubleText = (t: SheetTrouble): string => WORDS[t];

export class SheetError extends Error {
  constructor(readonly why: SheetTrouble) { super(sheetTroubleText(why)); }
}

const MB = 1024 * 1024;
const FILE_MOST = { phone: 5 * MB, desktop: 20 * MB };
/** Is the file itself too big? (Ask before it is read at all.) What it unpacks to has its own limit, books/zip.ts. */
export const sheetTooBig = (bytes: number, phone: boolean): boolean => bytes > FILE_MOST[phone ? 'phone' : 'desktop'];
