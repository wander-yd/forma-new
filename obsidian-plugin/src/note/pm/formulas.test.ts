// Formula cells while a note is edited (design tables-and-excel.md section 3, steps C1 and C2). Run with `npm test`.

import assert from 'node:assert/strict';
import { Command, EditorState, TextSelection, Transaction } from 'prosemirror-state';
import { closeHistory, history, redo, undo } from 'prosemirror-history';
import type { DecorationSet } from 'prosemirror-view';
import { CellSelection, tableEditing } from 'prosemirror-tables';
import { docFromText, textFromSlice, textOf } from './convert';
import { calcNote, settled, tableFormulas } from './formulas';
import { tableActions } from './table-tools';
import { schema } from './schema';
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
/** What cell [i] holds: its words, or the formula as typed. */
const cellWords = (e: Ed, i: number): string => e.state.doc.nodeAt(cellPos(e, i))!.textContent;
/** What cell [i] shows while the caret is elsewhere: a formula's answer, else its words. */
const cellText = (e: Ed, i: number): string => {
  const c = e.state.doc.nodeAt(cellPos(e, i))!;
  return c.attrs.formula === null ? c.textContent : (c.attrs.shown as string);
};
const formulaAt = (e: Ed, i: number): unknown => e.state.doc.nodeAt(cellPos(e, i))!.attrs.formula;
const out = (e: Ed): string => textOf(settled(e.state).doc, e.md);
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
  const end = cellPos(e0, 7) + 1 + e0.state.doc.nodeAt(cellPos(e0, 7))!.content.size;
  const tr = e0.state.tr.insertText('8', end, end);
  const e = apply(e0, tr.setSelection(TextSelection.create(tr.doc, end + 1)).setMeta('composition', 1));
  assert.equal(formulaAt(e, 7), 'sum above');
  assert.equal(out(e), note('Item | Cost', 'tea | 3', 'rice | 4', 'Total | =sum8'));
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

// ---- step C2: typing a formula

/** Puts the caret in cell [i] and types [words] there, a character at a time, over what it has. */
const typeIn = (e: Ed, i: number, words: string): Ed => {
  let n = caretIn(e, i);
  const from = cellPos(n, i) + 1;
  n = apply(n, n.state.tr.setSelection(TextSelection.create(n.state.doc, from, from + n.state.doc.nodeAt(from - 1)!.content.size)));
  for (const ch of words) n = apply(n, n.state.tr.insertText(ch));
  return n;
};
const blank = note('Item | Cost', 'tea | 3', 'rice | 4', 'Total | ');

// "=sum" is words until the caret leaves; then it is the formula, and one undo gives the words back as words.
{
  let e = typeIn(ed(blank), 7, '=sum');
  assert.equal(formulaAt(e, 7), null);
  assert.equal(cellWords(e, 7), '=sum');
  assert.equal(calcNote(e.state), '2 counted');
  // Saved while still in the cell: it counts as left.
  assert.equal(out(e), note('Item | Cost', 'tea | 3', 'rice | 4', `Total | ${total('7')}`));
  e = caretIn(e, 2);
  assert.equal(formulaAt(e, 7), 'sum above');
  assert.equal(cellText(e, 7), '7');
  assert.equal(cellWords(e, 7), '=sum');
  const back = run(e, undo);
  assert.equal(formulaAt(back, 7), null);
  assert.equal(cellWords(back, 7), '=sum');
  assert.equal(out(back), note('Item | Cost', 'tea | 3', 'rice | 4', 'Total | =sum'));
  // Going through it again does not make it a formula.
  assert.equal(formulaAt(caretIn(caretIn(back, 7), 2), 7), null);
}

// What is typed next is a step of its own: undoing it keeps the formula.
{
  let e = caretIn(typeIn(ed(blank), 7, '=sum'), 3);
  e = apply(e, e.state.tr.insertText('0', cellPos(e, 3) + 2));
  assert.equal(cellText(e, 7), '34');
  const back = run(e, undo);
  assert.equal(formulaAt(back, 7), 'sum above');
  assert.equal(cellText(back, 7), '7');
}

// The other words, "left", plain arithmetic, capitals and spaces.
{
  const t = note('N | V | W', 'a | 2 | 6', 'b |  | ');
  const made = (words: string): [unknown, string] => {
    const e = caretIn(typeIn(ed(t), 8, words), 0);
    return [formulaAt(e, 8), cellText(e, 8)];
  };
  assert.deepEqual(made('=sum'), ['sum above', '6']);
  assert.deepEqual(made('= AVG '), ['avg above', '6']);
  assert.deepEqual(made('=count'), ['count above', '1']);
  assert.deepEqual(made('=min above'), ['min above', '6']);
  assert.deepEqual(made('=max left'), ['max left', '#?']); // nothing to its left is a number
  assert.deepEqual(made('=12*3+5'), ['12*3+5', '41']);
  assert.deepEqual(made('=(80-20)*6%'), ['(80-20)*6%', '3.6']);
  assert.deepEqual(made('=5--3'), ['5- -3', '8']); // never "--" in the marker
  assert.deepEqual(made('=1/0'), ['1/0', '#?']);
  assert.deepEqual(made('=apples'), [null, '=apples']);
  assert.deepEqual(made('sum'), [null, 'sum']);
}

// Old words that start with "=" stay words, also when the caret only passes through.
{
  const t = note('Item | Cost', 'tea | 3', 'Total | =sum');
  const e = caretIn(caretIn(ed(t), 5), 0);
  assert.equal(formulaAt(e, 5), null);
  assert.equal(out(e), t);
}

// The caret into a formula's cell: it goes to the end of the formula. Editing it changes the formula on leaving.
{
  let e = caretIn(ed(start), 7);
  assert.equal(e.state.selection.from, cellPos(e, 7) + 5, 'after "=sum"');
  assert.equal(calcNote(e.state), '2 counted');
  assert.equal(formulaAt(caretIn(e, 0), 7), 'sum above', 'looked at only: unchanged');
  for (let i = 0; i < 3; i++) e = apply(e, e.state.tr.delete(e.state.selection.from - 1, e.state.selection.from));
  assert.equal(formulaAt(e, 7), null, 'no formula while it says something else');
  for (const ch of 'avg') e = apply(e, e.state.tr.insertText(ch));
  e = caretIn(e, 0);
  assert.equal(formulaAt(e, 7), 'avg above');
  assert.equal(cellText(e, 7), '3.5');
  const back = run(e, undo);
  assert.equal(formulaAt(back, 7), null);
  assert.equal(cellWords(back, 7), '=avg');
}

// Cells with words are counted as skipped.
{
  const t = note('Item | Cost', 'tea | 3', 'rice | ask Ann', `Total | ${total('3')}`);
  assert.equal(calcNote(caretIn(ed(t), 7).state), '1 counted, 1 skipped');
  assert.equal(calcNote(caretIn(ed(t), 3).state), null);
}

// Σ: "=sum" in an empty cell, over the numbers above, else those to the left; one undo step.
{
  const e = run(caretIn(ed(blank), 7), tableActions['Σ Sum']);
  assert.equal(formulaAt(e, 7), 'sum above');
  assert.equal(cellWords(e, 7), '=sum');
  assert.equal(cellText(e, 7), '7');
  assert.equal(out(e), note('Item | Cost', 'tea | 3', 'rice | 4', `Total | ${total('7')}`));
  assert.equal(out(run(e, undo)), blank);
  const row = note('N | A | B | All', 'x | 2 | 5 | ');
  const l = run(caretIn(ed(row), 7), tableActions['Σ Sum']);
  assert.equal(formulaAt(l, 7), 'sum left');
  assert.equal(cellWords(l, 7), '=sum left');
  assert.equal(cellText(l, 7), '7');
  // Not over words or a number, not in the header row, not twice.
  for (const [at, i] of [[ed(blank), 6], [ed(blank), 3], [ed(note('A | ', 'b | 1')), 1], [ed(start), 7]] as const) {
    assert.equal(tableActions['Σ Sum'](caretIn(at, i).state), false);
  }
}

// Sorting by a column of formulas goes by what they come to.
{
  const t = note('N | V | S', 'b | 20 | <!--f:sum left-->20', 'a | 3 | <!--f:sum left-->3');
  const e = run(caretIn(ed(t), 5), tableActions['Sort A→Z']);
  assert.equal(out(e), note('N | V | S', 'a | 3 | <!--f:sum left-->3', 'b | 20 | <!--f:sum left-->20'));
}

// Undo or redo while the formula is still being typed: leaving the cell still takes it.
{
  let e = typeIn(ed(blank), 7, '=sum');
  e = apply(e, closeHistory(e.state.tr));
  for (const ch of ' left') e = apply(e, e.state.tr.insertText(ch));
  e = run(e, undo);
  assert.equal(cellWords(e, 7), '=sum');
  assert.equal(formulaAt(caretIn(e, 0), 7), 'sum above');
  const again = run(run(typeIn(ed(blank), 7, '=sum'), undo), redo);
  assert.equal(cellWords(again, 7), '=sum');
  assert.equal(formulaAt(caretIn(again, 0), 7), 'sum above');
}

// An answer is drawn again when only the colour of its highlight changes.
{
  const e = caretIn(ed(start), 0);
  const drawn = (state: EditorState): string[] => {
    const plugin = state.plugins.find((p) => p.props.decorations)!;
    const set = plugin.props.decorations!.call(plugin, state) as DecorationSet;
    return set.find().map((d) => (d.spec as { key?: string }).key ?? '').filter(Boolean);
  };
  const paint = (hl: string): EditorState => {
    const from = cellPos(e, 7) + 1;
    return e.state.apply(e.state.tr.addMark(from, from + 4, schema.marks.highlight.create({ hl })));
  };
  assert.equal(drawn(paint('green')).length, 1);
  assert.notDeepEqual(drawn(paint('green')), drawn(paint('yellow')));
}

// With several cells selected Σ is not offered (it types in one cell).
{
  const e = ed(note('A | B', ' | '));
  const cells = new CellSelection(e.state.doc.resolve(cellPos(e, 2)), e.state.doc.resolve(cellPos(e, 3)));
  assert.equal(tableActions['Σ Sum'](e.state.apply(e.state.tr.setSelection(cells))), false);
  const one = new CellSelection(e.state.doc.resolve(cellPos(e, 2)));
  assert.equal(tableActions['Σ Sum'](e.state.apply(e.state.tr.setSelection(one))), true);
}

console.log('table formulas: ok');
