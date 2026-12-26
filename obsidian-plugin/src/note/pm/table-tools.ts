// Desktop table commands. The schema is flat: a pipe table has one header row,
// one alignment per column, and no merged cells or nested tables.
import { Command, EditorState, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { closeHistory } from 'prosemirror-history';
import {
  CellSelection, addColumnAfter, addColumnBefore, addRowAfter, addRowBefore,
  deleteColumn, deleteRow, deleteTable, isInTable,
} from 'prosemirror-tables';
import { Fill } from '../fill';
import { formulaSource } from '../syntax/formula';
import { readNumber } from '../tablenumber';
import { clampHeight, clampWidth } from '../tablesize';
import { sortableRows, sortOrder } from '../tablesort';
import { formulaCells } from './convert';
import { nodes, schema } from './schema';
import { applySizes, hasSizes, scaleWidths, sizesOf } from './sizes';
import { fitWidth } from './sizing';

export const insertTable: Command = (state, dispatch) => {
  const { empty, $from } = state.selection;
  if (!empty || $from.depth > 1 || $from.parent.type.spec.code) return false;
  if (!dispatch) return true;
  const row = (header: boolean) => nodes.table_row.create(null, Array.from({ length: 3 },
    () => (header ? nodes.table_header : nodes.table_cell).create()));
  const table = nodes.table.create(null, [row(true), row(false), row(false)]);
  // Let ProseMirror split a text line or replace an empty paragraph.
  const tr = state.tr.replaceSelectionWith(table, false);
  let start = -1;
  tr.doc.forEach((block, pos) => { if (block === table) start = pos; });
  if (start < 0) return false;
  dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, start + 3))));
  return true;
};

export function inCell(state: EditorState): boolean {
  const { $from, $to } = state.selection;
  return $from.sameParent($to) && isInTable(state) && $from.depth === 3;
}

// Keep row zero as the sole header even when inserting above or deleting it.
// Carry the column alignments into new cells before Markdown is written.
function edit(command: Command): Command {
  return (state, dispatch) => {
    if (!inCell(state)) return false;
    const { $from } = state.selection;
    const pos = $from.before(1);
    const old = $from.node(1);
    if (command === deleteRow && old.childCount === 1) return false;
    if (command === deleteColumn && old.firstChild!.childCount === 1) return false;
    if (!dispatch) return true;
    return command(state, tr => {
      if (command === addColumnBefore || command === addColumnAfter) {
        // In a header-only table the library treats an edge column as a
        // header column and inserts a data cell. Markdown always has a header row.
        tr.doc.nodeAt(pos)!.firstChild!.forEach((cell, offset) => {
          if (cell.type !== nodes.table_header) tr.setNodeMarkup(pos + 2 + offset, nodes.table_header, cell.attrs);
        });
      } else if (command === addRowBefore || command === addRowAfter || command === deleteRow) {
        const table = tr.doc.nodeAt(pos)!;
        const widths = sizesOf(old).widths;
        table.forEach((row, offset, r) => {
          const type = r === 0 ? nodes.table_header : nodes.table_cell;
          row.forEach((cell, colOffset, c) => {
            const align = old.firstChild!.child(c).attrs.align;
            // The widths stay with the columns whichever row is the header (they are read from the header row).
            const colwidth = widths[c] ? [widths[c]] : null;
            if (cell.type !== type || cell.attrs.align !== align || cell.attrs.colwidth?.[0] !== colwidth?.[0]) {
              tr.setNodeMarkup(pos + 2 + offset + colOffset, type, { ...cell.attrs, align, colwidth });
            }
          });
        });
      }
      dispatch(closeHistory(tr));
    });
  };
}

/** Scales the table's columns to the note's width, as they are drawn now (menu: Fit to note width). */
const fitToNoteWidth: Command = (state, dispatch, view) => {
  const at = caretCell(state);
  if (!at) return false;
  if (!view) return true; // asked with no view to measure with
  const table = (view.nodeDOM(at.tablePos) as HTMLElement | null)?.querySelector('table');
  if (!table) return false;
  const drawn = Array.from(table.rows[0].cells, (c) => c.offsetWidth);
  // The editor's own content width: what is left inside its padding.
  const css = view.dom.ownerDocument.defaultView?.getComputedStyle(view.dom);
  const inner = view.dom.clientWidth - (css ? parseFloat(css.paddingLeft) + parseFloat(css.paddingRight) || 0 : 0);
  // Already as wide as the note (within a pixel of rounding): nothing to do.
  if (Math.abs(drawn.reduce((a, b) => a + b, 0) - inner) <= 1) return false;
  return fitTableWidth(drawn, inner)(state, dispatch);
};

/** The table the caret is in as the view draws it, and its columns' widths now. Null when it cannot be measured. */
function measured(state: EditorState, view: EditorView): { at: { tablePos: number }; table: HTMLTableElement; drawn: number[] } | null {
  const at = caretCell(state);
  const table = at ? (view.nodeDOM(at.tablePos) as HTMLElement | null)?.querySelector('table') : null;
  return at && table ? { at, table, drawn: Array.from(table.rows[0].cells, (c) => c.offsetWidth) } : null;
}

/**
 * Every column the same width, the table as wide as it is drawn now (menu: Distribute columns evenly). The widths differ by
 * a pixel at most. It says no when they already are those widths.
 */
export function distributeColumns(drawn: readonly number[]): Command {
  return fitTableWidth(drawn.map(() => 1), drawn.reduce((a, b) => a + b, 0));
}

const distributeEvenly: Command = (state, dispatch, view) => {
  if (!caretCell(state)) return false;
  if (!view) return true; // asked with no view to measure with
  const m = measured(state, view);
  return !!m && distributeColumns(m.drawn)(state, dispatch);
};

/** Sets every column to [widths] px. It says no when they already are. One undo step. */
export function setColumnWidths(widths: readonly number[]): Command {
  return (state, dispatch) => {
    const at = caretCell(state);
    if (!at) return false;
    const sizes = sizesOf(state.doc.nodeAt(at.tablePos)!);
    const next = widths.map(clampWidth);
    if (next.length === sizes.widths.length && next.every((w, i) => sizes.widths[i] === w)) return false;
    if (dispatch) dispatch(closeHistory(applySizes(state.tr, at.tablePos, { ...sizes, widths: next })));
    return true;
  };
}

/** Each column as wide as its longest line (menu: Fit to content), like a double-click on every column border. */
const fitToContent: Command = (state, dispatch, view) => {
  if (!caretCell(state)) return false;
  if (!view) return true;
  const m = measured(state, view);
  return !!m && setColumnWidths(m.drawn.map((_, c) => fitWidth(view, m.table, c)))(state, dispatch);
};

/**
 * Sorts the rows under the header by the caret's column (design tables-and-excel.md section 2). A row moves whole, with
 * its colours and height; the caret goes with its row. It says no when nothing would move. One undo step.
 */
function sortRows(descending: boolean): Command {
  return (state, dispatch) => {
    const at = caretCell(state);
    if (!at) return false;
    const table = state.doc.nodeAt(at.tablePos)!;
    const rows = Array.from({ length: table.childCount - 1 }, (_, i) => table.child(i + 1));
    const calc = formulaCells(table);
    const words = rows.map((r, i) => Array.from({ length: r.childCount }, (_, c) => {
      const cell = r.child(c);
      const answer = calc[i + 1][c].answer; // a formula's cell sorts by what it comes to
      if (answer !== null) return answer;
      return cell.textBetween(0, cell.content.size, '', '\n'); // a line break stays one, so two numbers are not glued
    }));
    // A total is a formula over the cells above, or a hand-typed one; its cell is asked about by its formula.
    const totals = words.map((row, r) => row.map((w, c) => {
      const formula = rows[r].child(c).attrs.formula as string | null;
      return formula === null ? w : `=${formula}`;
    }));
    const data = rows.slice(0, sortableRows(totals));
    const order = sortOrder(data.map((_, i) => words[i][at.col] ?? ''), descending);
    if (order.every((from, to) => from === to)) return false;
    if (!dispatch) return true;
    const start = at.tablePos + 1 + table.child(0).nodeSize;
    const end = start + data.reduce((sum, r) => sum + r.nodeSize, 0);
    const tr = state.tr.replaceWith(start, end, order.map((i) => data[i]));
    // Where the caret's row is now (the header and the total rows stay where they are).
    const { $anchor, $head } = state.selection;
    const moved = (pos: number): number => {
      if (pos < start || pos >= end) return pos;
      let oldStart = start, i = 0;
      while (pos >= oldStart + data[i].nodeSize) oldStart += data[i++].nodeSize;
      const before = order.slice(0, order.indexOf(i)).reduce((sum, k) => sum + data[k].nodeSize, 0);
      return start + before + (pos - oldStart);
    };
    dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, moved($anchor.pos), moved($head.pos)))));
    return true;
  };
}

const resetSizesCommand: Command = (state, dispatch) => resetSizes(state, dispatch);

/**
 * Σ: the empty cell the caret is in gets "=sum", over the numbers above; with none above and some to the left, over
 * those (as Word's Formula box picks). It says no in the header row and where there are words. One undo step.
 */
export const insertSum: Command = (state, dispatch) => {
  const at = caretCell(state);
  const sel = state.selection;
  // One cell, not a block of them (a phone may hold the one it tapped as a block of one).
  if (!at || at.row === 0 || (sel instanceof CellSelection && sel.$anchorCell.pos !== sel.$headCell.pos)) return false;
  const { $from } = state.selection;
  const cell = $from.parent, pos = $from.before();
  if (cell.attrs.formula !== null || cell.textContent.trim() !== '' || cell.childCount > (cell.textContent ? 1 : 0)) return false;
  if (!dispatch) return true;
  const rows = formulaCells($from.node(1)).map((r) => r.map((c) => (c.answer ?? c.runs.map((run) => run.text).join('')).trim()));
  const number = (words: string | undefined): boolean => !!words && readNumber(words) !== null;
  const above = rows.slice(1, at.row).some((r) => number(r[at.col]));
  const formula = above || !rows[at.row].slice(0, at.col).some(number) ? 'sum above' : 'sum left';
  const source = schema.text(formulaSource(formula));
  const tr = state.tr.replaceWith(pos + 1, pos + cell.nodeSize - 1, source);
  tr.setNodeMarkup(pos, null, { ...cell.attrs, formula, shown: null });
  dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, pos + 1 + source.nodeSize))));
  return true;
};

/** One table tool as the lists and the bar show it: its words, picture, place in the list and what it does. */
export interface TableAction {
  /** The words (also what a test or a screen reader finds it by). */
  label: string;
  /** A picture of `note/tableicons.ts`. */
  glyph: string;
  /** Rows and columns, the sum, sorting, size and delete sit together, in this order, with a line between groups. */
  group: 'insert' | 'sum' | 'sort' | 'size' | 'delete';
  command: Command;
  /** Takes something away (drawn red). */
  danger?: boolean;
}

/** Every table tool, in the order of the lists: the one place the right-click list, the Table list and the top bar read. */
export const TABLE_ACTIONS: readonly TableAction[] = [
  { label: 'Insert row above', glyph: 'row-above', group: 'insert', command: edit(addRowBefore) },
  { label: 'Insert row below', glyph: 'row-below', group: 'insert', command: edit(addRowAfter) },
  { label: 'Insert column left', glyph: 'column-left', group: 'insert', command: edit(addColumnBefore) },
  { label: 'Insert column right', glyph: 'column-right', group: 'insert', command: edit(addColumnAfter) },
  { label: 'Σ Sum', glyph: 'sum', group: 'sum', command: insertSum },
  { label: 'Sort A→Z', glyph: 'sort-az', group: 'sort', command: sortRows(false) },
  { label: 'Sort Z→A', glyph: 'sort-za', group: 'sort', command: sortRows(true) },
  { label: 'Fit to note width', glyph: 'widen', group: 'size', command: fitToNoteWidth },
  { label: 'Distribute columns evenly', glyph: 'even', group: 'size', command: distributeEvenly },
  { label: 'Fit to content', glyph: 'fit', group: 'size', command: fitToContent },
  { label: 'Reset widths and heights', glyph: 'reset', group: 'size', command: resetSizesCommand },
  { label: 'Delete row', glyph: 'trash', group: 'delete', command: edit(deleteRow), danger: true },
  { label: 'Delete column', glyph: 'trash', group: 'delete', command: edit(deleteColumn), danger: true },
  { label: 'Delete table', glyph: 'trash', group: 'delete', command: edit(deleteTable), danger: true },
];

/** The same tools by their words. */
export const tableActions: Record<string, Command> = Object.fromEntries(TABLE_ACTIONS.map((a) => [a.label, a.command]));

/**
 * Colours the cell the caret is in, or every selected cell (a drag across cells), or takes the colour off (null).
 * It says no when nothing would change. One undo step.
 */
export function setFill(fill: Fill | null): Command {
  return (state, dispatch) => {
    const cells: { attrs: Record<string, unknown>; pos: number }[] = [];
    const sel = state.selection;
    if (sel instanceof CellSelection) sel.forEachCell((node, pos) => cells.push({ attrs: node.attrs, pos }));
    else if (inCell(state)) cells.push({ attrs: sel.$from.parent.attrs, pos: sel.$from.before() });
    const todo = cells.filter((c) => ((c.attrs.fill as Fill | null) ?? null) !== fill);
    if (todo.length === 0) return false;
    if (dispatch) {
      const tr = state.tr;
      for (const c of todo) tr.setNodeMarkup(c.pos, null, { ...c.attrs, fill });
      dispatch(closeHistory(tr));
    }
    return true;
  };
}

/** The table the caret is in: its position and the caret's column and row. */
function caretCell(state: EditorState): { tablePos: number; col: number; row: number } | null {
  if (!inCell(state)) return null;
  const { $from } = state.selection;
  return { tablePos: $from.before(1), row: $from.index(1), col: $from.index(2) };
}

/**
 * Sets the width of the caret's column to [width] px (null: automatic again). It says no when nothing would change.
 * Only that column is set (a drag sets all of them, sizing.ts). One undo step.
 */
export function setColumnWidth(width: number | null): Command {
  return (state, dispatch) => {
    const at = caretCell(state);
    if (!at) return false;
    const sizes = sizesOf(state.doc.nodeAt(at.tablePos)!);
    const next = width === null ? null : clampWidth(width);
    if ((sizes.widths[at.col] ?? null) === next) return false;
    if (dispatch) {
      sizes.widths[at.col] = next;
      dispatch(closeHistory(applySizes(state.tr, at.tablePos, sizes)));
    }
    return true;
  };
}

/** Sets the minimum height of the caret's row to [height] px (null: automatic again). One undo step. */
export function setRowHeight(height: number | null): Command {
  return (state, dispatch) => {
    const at = caretCell(state);
    if (!at) return false;
    const sizes = sizesOf(state.doc.nodeAt(at.tablePos)!);
    const next = height === null ? null : clampHeight(height);
    if ((sizes.heights[at.row] ?? null) === next) return false;
    if (dispatch) {
      sizes.heights[at.row] = next;
      dispatch(closeHistory(applySizes(state.tr, at.tablePos, sizes)));
    }
    return true;
  };
}

/** Takes every width and height off the table the caret is in. One undo step; says no when there were none. */
export const resetSizes: Command = (state, dispatch) => {
  const at = caretCell(state);
  if (!at) return false;
  const sizes = sizesOf(state.doc.nodeAt(at.tablePos)!);
  if (!hasSizes(sizes)) return false;
  if (dispatch) dispatch(closeHistory(applySizes(state.tr, at.tablePos, { widths: sizes.widths.map(() => null), heights: sizes.heights.map(() => null) })));
  return true;
};

/**
 * Sets every column so the table is [target] px wide, keeping the proportions of [drawn] (the widths as they are drawn
 * now). It says no when they already are those widths. One undo step.
 */
export function fitTableWidth(drawn: readonly number[], target: number): Command {
  return (state, dispatch) => {
    const at = caretCell(state);
    if (!at) return false;
    const sizes = sizesOf(state.doc.nodeAt(at.tablePos)!);
    const widths = scaleWidths(drawn, target);
    if (widths.length === sizes.widths.length && widths.every((w, i) => sizes.widths[i] === w)) return false;
    if (dispatch) dispatch(closeHistory(applySizes(state.tr, at.tablePos, { ...sizes, widths })));
    return true;
  };
}
