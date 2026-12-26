// Formula cells while a note is edited (design tables-and-excel.md section 3, step C1). Run with `npm test`.

import assert from 'node:assert/strict';
import { Command, EditorState, TextSelection, Transaction } from 'prosemirror-state';
import { history, undo } from 'prosemirror-history';
import { CellSelection, tableEditing } from 'prosemirror-tables';
import { docFromText, textFromSlice, textOf } from './convert';
import { tableFormulas } from './formulas';
import { tableActions } from './table-tools';
import { shareInline, shareText } from '../share';

const note = (...rows: string[]): string => [`| ${rows[0]} |`, `|${' --- |'.repeat(rows[0].split('|').length)}`, ...rows.slice(1).map((r) => `| ${r} |`)].join('\n');
const total = (n: string): string => `<!--f:sum above-->${n}`;
const start = note('Item | Cost', 'tea | 3', 'rice | 4', `Total | ${total('7')}`);

function ed(text: string): { state: EditorState; md: ReturnType<typeof docFromText>['md'] } {
  const { doc, md } = docFromText(text);
  return { state: EditorState.create({ doc, plugins: [history(), tableFormulas(), tableEditing()] }), md };
}
type Ed = ReturnType<typeof ed>;
/** Where cell [i] starts (header cells first, row by row). */
const cellPos = (e: Ed, i: number): number => {
  const cells: number[] = [];
  e.state.doc.descendants((n, pos) => { if (n.type.name === 'table_cell' || n.type.name === 'table_header') cells.push(pos); });
  return cells[i];
};
const cellText = (e: Ed, i: number): string => e.state.doc.nodeAt(cellPos(e, i))!.textContent;
const formulaAt = (e: Ed, i: number): unknown => e.state.doc.nodeAt(cellPos(e, i))!.attrs.formula;
const out = (e: Ed): string => textOf(e.state.doc, e.md);
const apply = (e: Ed, tr: Transaction): Ed => ({ ...e, state: e.state.apply(tr) });
/** Types [s] over everything in cell [i]. */
const type = (e: Ed, i: number, s: string): Ed => {
  const from = cellPos(e, i) + 1, to = from + e.state.doc.nodeAt(cellPos(e, i))!.content.size;
  return apply(e, s === '' ? e.state.tr.delete(from, to) : e.state.tr.insertText(s, from, to));
};
const run = (e: Ed, cmd: Command): Ed => {
  let state = e.state;
  assert.ok(cmd(state, (tr) => { state = state.apply(tr); }), 'the command ran');
  return { ...e, state };
};
const caretIn = (e: Ed, i: number): Ed => apply(e, e.state.tr.setSelection(TextSelection.create(e.state.doc, cellPos(e, i) + 1)));

// Unedited, the note keeps its bytes (also a stale total); the editor shows the answer.
{
  const stale = start.replace(total('7'), total('99'));
  const e = ed(stale);
  assert.equal(out(e), stale);
  assert.equal(cellText(e, 7), '7');
}

// A number changed: the total follows as it is typed, and one undo takes both back.
{
  const e = type(ed(start), 3, '13');
  assert.equal(cellText(e, 7), '17');
  assert.equal(out(e), note('Item | Cost', 'tea | 13', 'rice | 4', `Total | ${total('17')}`));
  const back = run(e, undo);
  assert.equal(out(back), start);
  assert.equal(cellText(back, 7), '7');
}

// Rows put in and taken out.
{
  const e = run(caretIn(ed(start), 5), tableActions['Insert row below']);
  assert.equal(cellText(e, 9), '7', 'the total moved down with its formula');
  assert.equal(cellText(type(e, 7, '2'), 9), '9');
  const gone = run(caretIn(ed(start), 3), tableActions['Delete row']);
  assert.equal(cellText(gone, 5), '4');
}

// Typed into the total: the words are the writer's, no formula any more. Emptied: the same.
{
  const e = type(ed(start), 7, '100');
  assert.equal(formulaAt(e, 7), null);
  assert.equal(out(e), note('Item | Cost', 'tea | 3', 'rice | 4', 'Total | 100'));
  assert.equal(formulaAt(run(e, undo), 7), 'sum above', 'undo brings the formula back');
  assert.equal(out(type(ed(start), 7, '')), note('Item | Cost', 'tea | 3', 'rice | 4', 'Total | '));
}

// While an input method composes in the total, it is left alone, but written as what was typed.
{
  const e0 = caretIn(ed(start), 7);
  const from = cellPos(e0, 7) + 1;
  const tr = e0.state.tr.insertText('8', from, from + 1);
  const e = apply(e0, tr.setSelection(TextSelection.create(tr.doc, from + 1)).setMeta('composition', 1));
  assert.equal(formulaAt(e, 7), 'sum above');
  assert.equal(out(e), note('Item | Cost', 'tea | 3', 'rice | 4', 'Total | 8'));
}

// Sorting keeps a formula's total at the bottom, whatever its row is called; "sum left" rows move with their formula.
{
  const t = note('Item | Cost', 'tea | 3', 'rice | 1', `all | ${total('4')}`);
  const e = run(caretIn(ed(t), 3), tableActions['Sort A→Z']);
  assert.equal(out(e), note('Item | Cost', 'rice | 1', 'tea | 3', `all | ${total('4')}`));
  const l = note('N | V | S', 'b | 2 | <!--f:sum left-->2', 'a | 1 | <!--f:sum left-->1');
  assert.equal(out(run(caretIn(ed(l), 3), tableActions['Sort A→Z'])), note('N | V | S', 'a | 1 | <!--f:sum left-->1', 'b | 2 | <!--f:sum left-->2'));
}

// Copying: the whole note keeps its formulas; selected cells are copied as the values they show.
{
  const e = ed(start);
  const all = textFromSlice(e.state.doc.slice(0, e.state.doc.content.size));
  assert.equal(all, start);
  assert.ok(shareText(all).includes('Total\t7'));
  const cells = new CellSelection(e.state.doc.resolve(cellPos(e, 6)), e.state.doc.resolve(cellPos(e, 7)));
  const part = textFromSlice(cells.content());
  assert.ok(!part.includes('<!--'), part);
  assert.ok(shareText(part).includes('7'), 'the number seen, not one added up again');
  assert.equal(shareInline(textFromSlice(new CellSelection(e.state.doc.resolve(cellPos(e, 7))).content())), '7');
  // A drag over every cell is the whole table: it keeps its formulas. A selection starting inside it does not.
  const every = new CellSelection(e.state.doc.resolve(cellPos(e, 0)), e.state.doc.resolve(cellPos(e, 7)));
  assert.equal(textFromSlice(every.content()), start);
  const tail = e.state.doc.slice(cellPos(e, 4) + 1, cellPos(e, 7) + 2);
  assert.ok(!textFromSlice(tail).includes('<!--'), textFromSlice(tail));
}

console.log('table formulas: ok');
