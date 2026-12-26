// Formula cells while a note is edited (design tables-and-excel.md section 3).
//
// A formula's cell holds the formula as typed ("=sum"), with the formula in its attribute. While the caret is in it
// that is what shows; anywhere else the answer is drawn over it (a decoration: the document is not changed by looking).
// Words typed in a cell become its formula when the caret leaves it, as an undo step of its own: one Ctrl+Z gives the
// typed words back as plain words. A cell whose words no longer say its formula is no formula any more.

import { EditorState, Plugin, PluginKey, TextSelection, Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { closeHistory, isHistoryTransaction } from 'prosemirror-history';
import { DOMSerializer, Fragment, Node } from 'prosemirror-model';
import { runsText } from '../calc';
import { isSourceOf, parseFormula, typedFormula } from '../syntax/formula';
import { formulaCells, runsOf } from './convert';
import { nodes, schema } from './schema';

const isCell = (n: Node | null | undefined): boolean => n?.type === nodes.table_cell || n?.type === nodes.table_header;

/** The cell the caret (or a selection of its words) is in: where it starts, or null. */
export function cellAt(state: EditorState): number | null {
  const s = state.selection;
  return s instanceof TextSelection && s.$from.sameParent(s.$to) && isCell(s.$from.parent) ? s.$from.before() : null;
}

interface Typing {
  /** The caret's cell. */
  cell: number | null;
  /** Its words were changed since the caret came into it. */
  typed: boolean;
}

const key = new PluginKey<Typing>('formulas');

/** Did [tr] change words inside the cell at [pos]? (A whole cell or table put there is not typing.) */
function typedIn(tr: Transaction, pos: number, cell: Node): boolean {
  let hit = false;
  tr.mapping.maps.forEach((map, i) => {
    const rest = tr.mapping.slice(i + 1);
    map.forEach((_a, _b, from, to) => {
      if (rest.map(from, -1) >= pos + 1 && rest.map(to, 1) <= pos + cell.nodeSize - 1) hit = true;
    });
  });
  return hit;
}

const wordsOf = (cell: Node): string => runsText(runsOf(cell));

/** Makes the words typed in the cell at [pos] its formula, when they are one. True when that changed anything. */
function commit(tr: Transaction, pos: number): boolean {
  const cell = tr.doc.nodeAt(pos);
  if (!cell || !isCell(cell)) return false;
  const formula = typedFormula(wordsOf(cell));
  const now = cell.attrs.formula as string | null;
  if (formula === null || (now !== null && isSourceOf(wordsOf(cell), now))) return false;
  tr.setNodeMarkup(pos, null, { ...cell.attrs, formula, shown: null });
  return true;
}

/**
 * Takes the formula off every cell whose words no longer say it (but not [leave]: the cell an input method is composing
 * in), and keeps every formula's answer up to date.
 */
function refresh(tr: Transaction, leave: number | null): void {
  const tables: number[] = [];
  tr.doc.forEach((block, pos) => { if (block.type === nodes.table) tables.push(pos); });
  for (const tablePos of tables) {
    let any = false;
    tr.doc.nodeAt(tablePos)!.descendants((n) => { any ||= n.attrs.formula != null; return n.type === nodes.table_row; });
    if (!any) continue;
    // Only attributes change below, so every position stays where it is.
    for (const c of formulaCells(tr.doc.nodeAt(tablePos)!).flat()) {
      const pos = tablePos + c.offset;
      const cell = tr.doc.nodeAt(pos)!;
      if (cell.attrs.formula === null || (c.formula === null && pos === leave)) continue;
      if (c.formula === null) tr.setNodeMarkup(pos, null, { ...cell.attrs, formula: null, shown: null });
      else if (cell.attrs.shown !== c.answer) tr.setNodeMarkup(pos, null, { ...cell.attrs, shown: c.answer });
    }
  }
}

/**
 * The document as it is to be saved: what is typed in the caret's cell counts as if the caret had left it. Only
 * attributes change, so positions are those of [state].
 */
export function settled(state: EditorState): Transaction {
  const tr = state.tr;
  const typing = key.getState(state);
  if (typing?.typed && typing.cell !== null) commit(tr, typing.cell);
  return tr;
}

/** "3 counted, 1 skipped" for the formula of the caret's cell (also one still being typed), or null. */
export function calcNote(state: EditorState): string | null {
  const pos = cellAt(state);
  if (pos === null) return null;
  const doc = settled(state).doc;
  const $cell = doc.resolve(pos);
  const tablePos = $cell.before(1);
  const found = formulaCells($cell.node(1)).flat().find((c) => tablePos + c.offset === pos);
  const formula = found?.formula ? parseFormula(found.formula) : null;
  if (!found || !formula || !('fn' in formula)) return null;
  return `${found.counted} counted${found.skipped ? `, ${found.skipped} skipped` : ''}`;
}

/** Each formula's cell the caret is not in: its formula hidden, its answer drawn there, dressed like the formula. */
function answers(state: EditorState): DecorationSet {
  const open = cellAt(state);
  const out: Decoration[] = [];
  state.doc.forEach((block, tablePos) => {
    if (block.type !== nodes.table) return;
    block.descendants((cell, offset) => {
      if (!isCell(cell)) return cell.type === nodes.table_row;
      const pos = tablePos + 1 + offset;
      const shown = cell.attrs.shown as string | null;
      if (cell.attrs.formula === null || shown === null || pos === open || !cell.content.size) return false;
      const marks = cell.firstChild!.marks;
      out.push(Decoration.inline(pos + 1, pos + cell.nodeSize - 1, { class: 'fn-src' }));
      out.push(Decoration.widget(pos + 1, (view) => {
        const span = view.dom.ownerDocument.createElement('span');
        span.className = 'fn-answer';
        span.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(Fragment.from(schema.text(shown, marks)), { document: view.dom.ownerDocument }));
        return span;
      }, { key: `answer ${shown} ${JSON.stringify(marks.map((m) => m.toJSON()))}`, side: -1, ignoreSelection: true }));
      return false;
    });
  });
  return DecorationSet.create(state.doc, out);
}

export function tableFormulas(): Plugin<Typing> {
  return new Plugin<Typing>({
    key,
    state: {
      init: (_, state) => ({ cell: cellAt(state), typed: false }),
      apply(tr, before, old, state) {
        const cell = cellAt(state);
        if (cell === null) return { cell, typed: false };
        const now = state.doc.nodeAt(cell)!;
        // The same cell: where the change moved it to, or moved whole (its row was sorted).
        const same = before.cell !== null && (tr.mapping.map(before.cell) === cell || old.doc.nodeAt(before.cell) === now);
        // Undo and redo type nothing of their own, but what was typed in this cell before them is still to be taken.
        if (isHistoryTransaction(tr)) return { cell, typed: same && before.typed };
        return { cell, typed: (same && before.typed) || (tr.docChanged && typedIn(tr, cell, now)) };
      },
    },
    appendTransaction(trs, old, state) {
      if (!trs.some((t) => t.docChanged || t.selectionSet)) return null;
      const before = key.getState(old)!, now = key.getState(state)!;
      const edited = trs.some((t) => t.docChanged);
      const tr = state.tr;
      let committed = false;
      // The caret left a cell that was typed in.
      if (before.typed && before.cell !== null && !trs.some(isHistoryTransaction)) {
        const pos = trs.reduce((p, t) => t.mapping.map(p), before.cell);
        const moved = now.cell !== null && state.doc.nodeAt(now.cell) === old.doc.nodeAt(before.cell);
        if (pos !== now.cell && !moved) committed = commit(tr, pos);
      }
      // While an input method is composing (Chinese, a phone's keyboard), the cell being typed in is left alone:
      // drawing it again would cut the word off.
      const composing = trs.some((t) => t.getMeta('composition') !== undefined);
      if (edited || committed) refresh(tr, composing ? now.cell : null);
      // The caret came into a formula's cell from outside: it goes to the end of the formula.
      if (!edited && now.cell !== null && now.cell !== before.cell && state.selection.empty) {
        const cell = state.doc.nodeAt(now.cell)!;
        if (cell.attrs.formula !== null) tr.setSelection(TextSelection.create(tr.doc, now.cell + cell.nodeSize - 1));
      }
      if (committed) closeHistory(tr);
      return tr.docChanged || tr.selectionSet ? tr : null;
    },
    props: { decorations: answers },
  });
}
