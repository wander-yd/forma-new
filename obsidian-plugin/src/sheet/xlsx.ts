// Reads an .xlsx or .xlsm file (a zip of XML) into what is shown of it: docs/design/tables-and-excel.md §10. Made by
// somebody else, so nothing in it is believed: it is unpacked within limits (books/zip.ts), read without a tree
// (xml.ts), and no more of a sheet is kept than model.ts says. Formulas are not worked out: the result Excel saved is
// shown. Macros, charts, pictures, colours and comments are not looked at.

import { daysBetween, isDay } from '../core/days';
import { Zip } from '../books/zip';
import { MAX_COLS, MAX_ROWS, SheetError } from './model';
import type { CellKind, SheetCell, SheetFile, SheetMerge, SheetTable } from './model';
import { builtInFormat, formatNumber, formatText } from './numfmt';
import { attrsOf, decode, scanXml } from './xml';

/** A sheet's merged cells looked at, and the cells they say they cover (refused ones too), at most: no real sheet comes near. */
const MERGES_MOST = 60_000, COVERED_MOST = 2_000_000;
/** The words of one sheet, in characters, at most. A real sheet has a few million; a made-up file can repeat one text half a million times. */
const WORDS_MOST = 30_000_000;

function textOf(zip: Zip, path: string): string | null {
  const name = zip.find(path), bytes = name === null ? null : zip.read(name);
  if (!bytes) return null;
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(wide).decode(bytes);
}

/** Words as a file stores them, with the characters XML cannot hold written as _x000D_. */
const unescaped = (s: string): string => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))).replace(/\r\n?/g, '\n');

/** A part's path, from the folder of the part that names it. */
function resolve(folder: string, target: string): string {
  const out: string[] = target.startsWith('/') ? [] : folder.split('/').filter(Boolean);
  for (const step of target.split('/')) {
    if (step === '..') out.pop();
    else if (step && step !== '.') out.push(step);
  }
  return out.join('/');
}

interface Rel { type: string; path: string }

function relsOf(zip: Zip, part: string): Map<string, Rel> {
  const slash = part.lastIndexOf('/'), folder = part.slice(0, slash + 1);
  const out = new Map<string, Rel>();
  scanXml(textOf(zip, `${folder}_rels/${part.slice(slash + 1)}.rels`) ?? '', {
    open(tag, rest) {
      if (tag !== 'Relationship') return;
      const a = attrsOf(rest);
      out.set(a.get('Id') ?? '', { type: a.get('Type') ?? '', path: resolve(folder, a.get('Target') ?? '') });
    },
  });
  return out;
}

/** The format of each cell style, by the number a cell names it with. */
function stylesOf(xml: string): string[] {
  const own = new Map<number, string>(), ids: number[] = [];
  let cellXfs = false;
  scanXml(xml, {
    open(tag, rest, shut) {
      if (tag === 'numFmt') {
        const a = attrsOf(rest);
        // (the styles for conditions have formats of their own, without a place in the table: the first one stays)
        const id = Number(a.get('numFmtId'));
        if (!own.has(id)) own.set(id, a.get('formatCode') ?? 'General');
      } else if (tag === 'cellXfs') cellXfs = !shut;
      else if (tag === 'xf' && cellXfs) ids.push(Number(attrsOf(rest).get('numFmtId') ?? 0));
    },
    close(tag) { if (tag === 'cellXfs') cellXfs = false; },
  });
  return ids.map((id) => own.get(id) ?? builtInFormat(id));
}

/** The shared words numbered in [wanted]. Words with their reading above them (Japanese, Chinese) come without it. */
function sharedStrings(xml: string, wanted: Set<number>): Map<number, string> {
  const out = new Map<number, string>();
  let last = -1;
  for (const i of wanted) if (i > last) last = i;
  let at = -1, words = '', inT = false, reading = false;
  scanXml(xml, {
    open(tag, _rest, shut) {
      if (tag === 'si') {
        at++;
        words = '';
        if (shut && wanted.has(at)) out.set(at, '');
      } else if (tag === 't') inT = !shut && !reading;
      else if (tag === 'rPh') reading = !shut;
    },
    close(tag) {
      if (tag === 't') inT = false;
      else if (tag === 'rPh') reading = false;
      else if (tag === 'si') {
        if (wanted.has(at)) out.set(at, unescaped(words));
        // Nothing after the last one that is wanted need be read.
        if (at >= last) return xml.length;
      }
      return undefined;
    },
    text(part, plain) { if (inT) words += plain ? part : decode(part); },
  });
  return out;
}

/** "B3": [row 2, column 1]; null when it is no cell. */
function cellAt(ref: string): [number, number] | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(ref);
  if (!m) return null;
  let col = 0;
  for (const c of m[1].toUpperCase()) col = col * 26 + c.charCodeAt(0) - 64;
  return Number(m[2]) > 0 ? [Number(m[2]) - 1, col - 1] : null;
}

/** An ISO date as Excel's number for it ("2026-12-24T10:30:00"), in the 1900 or 1904 way of counting. */
function serialOf(iso: string, date1904: boolean): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})?(?:T?(\d{2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?)?/.exec(iso);
  if (!m || (!m[1] && !m[2]) || (m[1] && !isDay(m[1]))) return null;
  const days = m[1] ? daysBetween(date1904 ? '1904-01-01' : '1899-12-30', m[1]) : 0;
  return days + (Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0)) / 86_400;
}

/** A cell as the file has it, before it is made into words. */
interface Raw { t: string; style: number; v?: string; f?: string; inline?: string }

/** A cell that is kept: its words, or the number of the shared words still to be looked up. */
type Kept = SheetCell | { shared: number; style: number };

function shown(raw: Raw, format: string, date1904: boolean): Kept | null {
  const text = (words: string, kind: CellKind = 'text'): SheetCell | null => words === '' ? null : { text: words, kind };
  const { t, v } = raw;
  const words = (s: string): SheetCell | null => text(format === 'General' ? s : formatText(s, format));
  if (t === 'inlineStr') return words(unescaped(raw.inline ?? ''));
  // No result was saved (some programs write none): the formula says more than an empty cell.
  if (v === undefined) return raw.f === undefined ? null : text(`=${raw.f || '…'}`);
  if (t === 's') return /^\d+$/.test(v) ? { shared: Number(v), style: raw.style } : null;
  if (t === 'str') return words(unescaped(v));
  if (t === 'b') return text(v.trim() === '1' || v.trim() === 'true' ? 'TRUE' : 'FALSE', 'bool');
  if (t === 'e') return text(v.trim(), 'error');
  if (v.trim() === '') return null;
  const n = t === 'd' ? serialOf(v.trim(), date1904) : Number(v);
  if (n === null || !Number.isFinite(n)) return text(v);
  const r = formatNumber(n, t === 'd' && format === 'General' ? 'yyyy-mm-dd' : format, date1904);
  return text(r.text, r.date ? 'date' : 'number');
}

interface Book { zip: Zip; formats: string[]; date1904: boolean; shared: string | null }

function readSheet(book: Book, path: string): SheetTable {
  const xml = textOf(book.zip, path);
  if (xml === null) throw new SheetError('damaged');
  const rows: (Kept | undefined)[][] = [];
  let chars = 0;
  const count = (text: string): void => { if ((chars += text.length) > WORDS_MOST) throw new SheetError('toobig'); };
  const hiddenRows = new Set<number>(), seenRows = new Set<number>(), hiddenCols = new Set<number>();
  const widths = new Map<number, number>();
  const merges: [number, number, number, number][] = [];
  const wanted = new Set<number>();
  let defaultWidth = 64, zeroHeight = false, cut = false, whole = false, mergesSeen = 0;
  let row = -1, col = -1, cell: Raw | null = null, into: 'v' | 'f' | 't' | null = null, reading = false;
  const px = (chars: string | undefined): number | null => {
    const n = Number(chars);
    return chars !== undefined && Number.isFinite(n) && n >= 0 ? Math.round(n * 7) : null;
  };
  const sheetDataEnd = /<\/(?:[\w-]+:)?sheetData\s*>/g;

  /**
   * The cell that ends here is kept. Past the last row that is kept, one with something in it says that there is more,
   * and the rest of the rows need not be read: the place to go on from.
   */
  const endCell = (at: number): number | void => {
    const raw = cell;
    cell = null;
    into = null;
    if (!raw || (raw.v === undefined && raw.f === undefined && raw.inline === undefined)) return;
    const kept = shown(raw, book.formats[raw.style] ?? 'General', book.date1904);
    if (!kept) return;
    if (row >= MAX_ROWS || col >= MAX_COLS) {
      cut = true;
      if (row < MAX_ROWS) return;
      sheetDataEnd.lastIndex = at;
      return sheetDataEnd.exec(xml)?.index;
    }
    if (row < 0 || col < 0) return;
    if ('shared' in kept) wanted.add(kept.shared);
    else count(kept.text);
    (rows[row] ??= [])[col] = kept;
  };

  scanXml(xml, {
    open(tag, rest, shut) {
      if (tag === 'c') {
        const a = attrsOf(rest), ref = cellAt(a.get('r') ?? '');
        if (ref) [row, col] = ref; else col++;
        cell = { t: a.get('t') ?? 'n', style: Number(a.get('s') ?? 0) };
        if (shut) cell = null;
      } else if (cell) {
        if (tag === 'v') { cell.v = ''; into = shut ? null : 'v'; }
        else if (tag === 'f') { cell.f = ''; into = shut ? null : 'f'; }
        else if (tag === 'is') cell.inline = '';
        else if (tag === 't') into = shut || reading ? null : 't';
        else if (tag === 'rPh') reading = !shut;
      } else if (tag === 'row') {
        const a = attrsOf(rest), r = Number(a.get('r'));
        row = Number.isInteger(r) && r > 0 ? r - 1 : row + 1;
        col = -1;
        if (row < MAX_ROWS) {
          seenRows.add(row);
          if (a.get('hidden') === '1' || a.get('hidden') === 'true') hiddenRows.add(row);
        }
      } else if (tag === 'col') {
        const a = attrsOf(rest), from = Number(a.get('min')) - 1, to = Math.min(Number(a.get('max')), MAX_COLS);
        const width = px(a.get('width')), hidden = a.get('hidden') === '1' || a.get('hidden') === 'true' || width === 0;
        for (let c = Math.max(from, 0); c < to; c++) {
          if (hidden) hiddenCols.add(c);
          else if (width !== null) widths.set(c, width);
        }
      } else if (tag === 'sheetFormatPr') {
        const a = attrsOf(rest);
        const base = Number(a.get('baseColWidth'));
        defaultWidth = px(a.get('defaultColWidth')) ?? (base > 0 ? Math.ceil((base * 7 + 5) / 8) * 8 : defaultWidth);
        zeroHeight = a.get('zeroHeight') === '1' || a.get('zeroHeight') === 'true';
      } else if (tag === 'mergeCell' && mergesSeen++ < MERGES_MOST) {
        const [a, b] = (attrsOf(rest).get('ref') ?? '').split(':');
        const from = cellAt(a ?? ''), to = cellAt(b ?? '');
        if (from && to && from[0] < MAX_ROWS && from[1] < MAX_COLS && to[0] >= from[0] && to[1] >= from[1]) {
          merges.push([from[0], from[1], Math.min(to[0], MAX_ROWS - 1), Math.min(to[1], MAX_COLS - 1)]);
        }
      }
    },
    close(tag, at) {
      if (tag === 'c') return endCell(at);
      if (tag === 'v' || tag === 'f' || tag === 't') into = null;
      else if (tag === 'rPh') reading = false;
      else if (tag === 'worksheet') whole = true;
    },
    text(part, plain) {
      if (!cell || !into) return;
      const words = plain ? part : decode(part);
      if (into === 'v') cell.v += words;
      else if (into === 'f') cell.f += words;
      else cell.inline = (cell.inline ?? '') + words;
    },
  });
  // A sheet that breaks off would show as a shorter one, and nobody would know.
  if (!whole) throw new SheetError('damaged');

  if (wanted.size) {
    const words = book.shared === null ? null : sharedStrings(book.shared, wanted);
    for (const r of rows) {
      if (!r) continue;
      for (let c = 0; c < r.length; c++) {
        const k = r[c];
        if (!k || !('shared' in k)) continue;
        const found = words?.get(k.shared);
        if (found === undefined) throw new SheetError('damaged');
        const format = book.formats[k.style] ?? 'General';
        const text = format === 'General' ? found : formatText(found, format);
        count(text);
        r[c] = text === '' ? undefined : { text, kind: 'text' };
      }
    }
  }
  return table(rows as (SheetCell | undefined)[][], merges, {
    hiddenRow: (r) => hiddenRows.has(r) || (zeroHeight && !seenRows.has(r)),
    hiddenCol: (c) => hiddenCols.has(c),
    width: (c) => widths.get(c) ?? defaultWidth,
    cut,
  });
}

interface Look { hiddenRow(r: number): boolean; hiddenCol(c: number): boolean; width(c: number): number; cut: boolean }

/** The shown rows and columns, from A1 to the last with something in it, and the merged cells counted in those. */
function table(cells: (SheetCell | undefined)[][], merges: [number, number, number, number][], look: Look): SheetTable {
  let lastRow = -1, lastCol = -1;
  cells.forEach((r, i) => r.forEach((_, c) => {
    if (!r[c]) return;
    if (i > lastRow) lastRow = i;
    if (c > lastCol) lastCol = c;
  }));
  for (const [, , r2, c2] of merges) { if (r2 > lastRow) lastRow = r2; if (c2 > lastCol) lastCol = c2; }
  const rowAt: number[] = [], colAt: number[] = [];
  for (let r = 0; r <= lastRow; r++) if (!look.hiddenRow(r)) rowAt.push(r);
  for (let c = 0; c <= lastCol; c++) if (!look.hiddenCol(c)) colAt.push(c);
  const rows = rowAt.map((at) => ({ at, cells: colAt.map((c) => cells[at]?.[c] ?? null) }));

  // Where each row and column of the file is among the shown ones (of a hidden one: the next shown).
  const places = (shownAt: number[], last: number): number[] => {
    const out: number[] = [];
    for (let i = 0, n = 0; i <= last + 1; i++) { out.push(n); if (shownAt[n] === i) n++; }
    return out;
  };
  const rowPlace = places(rowAt, lastRow), colPlace = places(colAt, lastCol);
  const out: SheetMerge[] = [];
  const covered = new Set<number>();
  let claimed = 0;
  for (const [r1, c1, r2, c2] of merges) {
    const row = rowPlace[r1], col = colPlace[c1], h = rowPlace[r2 + 1] - row, w = colPlace[c2 + 1] - col;
    if (h < 1 || w < 1 || claimed + h * w > COVERED_MOST) continue;
    claimed += h * w;
    // Two merged cells that overlap are a damaged file: the first one counts.
    let free = true;
    for (let r = row; r < row + h && free; r++) for (let c = col; c < col + w && free; c++) free = !covered.has(r * MAX_COLS + c);
    if (!free) continue;
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) covered.add(r * MAX_COLS + c);
    // The words are those of its first cell, also when that one is in a hidden row or column.
    const words = cells[r1]?.[c1] ?? null;
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) rows[r].cells[c] = null;
    rows[row].cells[col] = words;
    // (with hidden rows or columns there may be one cell left to show)
    if (h > 1 || w > 1) out.push({ row, col, rows: h, cols: w });
  }
  return { cols: colAt.map((at) => ({ at, width: look.width(at) })), rows, merges: out, cut: look.cut };
}

/** The workbook in [zip]. Throws SheetError (and BookError from the unpacking: open.ts puts that into a sheet's words). */
export function openXlsx(zip: Zip): SheetFile {
  let main = 'xl/workbook.xml';
  for (const rel of relsOf(zip, '').values()) if (rel.type.endsWith('/officeDocument')) main = rel.path;
  if (main.endsWith('.bin')) throw new SheetError('notsheet'); // .xlsb
  const xml = textOf(zip, main);
  if (xml === null) throw new SheetError(zip.find('xl/workbook.bin') ? 'notsheet' : 'damaged');
  const rels = relsOf(zip, main);

  const found: { name: string; path: string }[] = [];
  let date1904 = false, tab = 0, activeTab = 0, active = 0, workbook = false;
  scanXml(xml, {
    open(tag, rest) {
      if (tag === 'workbook') workbook = true;
      else if (tag === 'workbookPr') { const v = attrsOf(rest).get('date1904'); date1904 = v === '1' || v === 'true'; }
      else if (tag === 'workbookView') activeTab = Number(attrsOf(rest).get('activeTab') ?? 0);
      else if (tag === 'sheet') {
        const a = attrsOf(rest), id = [...a].find(([k]) => k === 'id' || k.endsWith(':id'))?.[1] ?? '';
        const rel = rels.get(id), state = a.get('state'), at = tab++;
        // Charts on a sheet of their own have no cells; hidden sheets stay hidden.
        if (!rel?.type.endsWith('/worksheet') || state === 'hidden' || state === 'veryHidden') return;
        if (at === activeTab) active = found.length;
        found.push({ name: a.get('name') ?? '', path: rel.path });
      }
    },
  });
  // A Word file and a slide show are zips too.
  if (!workbook) throw new SheetError('notsheet');
  if (!found.length) throw new SheetError('notsheet');

  const partOf = (type: string, or: string): string => [...rels.values()].find((r) => r.type.endsWith(type))?.path ?? resolve(main.slice(0, main.lastIndexOf('/')), or);
  const book: Book = {
    zip, date1904,
    formats: stylesOf(textOf(zip, partOf('/styles', 'styles.xml')) ?? ''),
    shared: textOf(zip, partOf('/sharedStrings', 'sharedStrings.xml')),
  };
  const read: SheetTable[] = [];
  return {
    names: found.map((s) => s.name),
    active,
    read(i) {
      const sheet = found[i];
      if (!sheet) throw new RangeError(`no sheet ${i}`);
      return read[i] ??= readSheet(book, sheet.path);
    },
  };
}
