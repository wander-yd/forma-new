// Sorting a table by the caret's column (design tables-and-excel.md section 2, step T1). Run with `npm test`.

import assert from 'node:assert/strict';
import { Command, EditorState, TextSelection } from 'prosemirror-state';
import { history, undo } from 'prosemirror-history';
import { tableEditing } from 'prosemirror-tables';
import { docFromText, textOf } from './convert';
import { tableActions } from './table-tools';

const AZ = 'Sort A→Z', ZA = 'Sort Z→A';

function ed(text: string, cell: number): { state: EditorState; md: ReturnType<typeof docFromText>['md'] } {
  const { doc, md } = docFromText(text);
  const cells: number[] = [];
  doc.descendants((n, pos) => { if (n.type.name === 'table_cell' || n.type.name === 'table_header') cells.push(pos); });
  return { state: EditorState.create({ doc, selection: TextSelection.create(doc, cells[cell] + 1), plugins: [history(), tableEditing()] }), md };
}
type Ed = ReturnType<typeof ed>;
const press = (e: Ed, cmd: Command): Ed => {
  let state = e.state;
  assert.ok(cmd(state, (tr) => { state = state.apply(tr); }), 'the command ran');
  return { ...e, state };
};
const text = (e: Ed): string => textOf(e.state.doc, e.md);
const table = (...rows: string[]): string => [`| ${rows[0]} |`, `|${' --- |'.repeat(rows[0].split('|').length)}`, ...rows.slice(1).map((r) => `| ${r} |`)].join('\n');
/** The first column of the data rows after a sort by column [col] (of [cols]). */
const sorted = (label: string, values: string[]): string[] => {
  const e = press(ed(table('A', ...values), 1), tableActions[label]);
  const out: string[] = [];
  e.state.doc.firstChild!.forEach((row, _, i) => { if (i > 0) out.push(row.firstChild!.textContent); });
  return out;
};

// Numbers by size, with a unit, commas, a minus and a percent.
assert.deepEqual(sorted(AZ, ['RM 10', 'RM 9', 'RM 1,234.50', '-RM 8', 'RM -9']), ['RM -9', '-RM 8', 'RM 9', 'RM 10', 'RM 1,234.50']);
assert.deepEqual(sorted(ZA, ['9', '10', '2']), ['10', '9', '2']);
assert.deepEqual(sorted(AZ, ['50%', '12 元', '¥100', 'S$3']), ['50%', 'S$3', '12 元', '¥100']);
// Dates by day, not by their digits.
assert.deepEqual(sorted(AZ, ['2026-12-24', '2026-2-3', '2025/12/31']), ['2025/12/31', '2026-2-3', '2026-12-24']);
// Words; a number inside them counts as a number. Numbers come before dates before words.
assert.deepEqual(sorted(AZ, ['pear', 'Item 10', 'apple', 'Item 9']), ['apple', 'Item 9', 'Item 10', 'pear']);
assert.deepEqual(sorted(AZ, ['b', '2026-01-01', '5']), ['5', '2026-01-01', 'b']);
assert.deepEqual(sorted(ZA, ['5', '2026-01-01', 'b']), ['b', '2026-01-01', '5']);
// Empty cells are last both ways.
assert.deepEqual(sorted(AZ, ['', 'b', 'a']), ['a', 'b', '']);
assert.deepEqual(sorted(ZA, ['', 'a', 'b']), ['b', 'a', '']);

// The column the caret is in, the header stays, a row goes together, equal rows keep their order (both ways).
{
  const t = table('Item | Price', 'tea | 3', 'rice | 1', 'egg | 3');
  assert.equal(text(press(ed(t, 3), tableActions[AZ])), table('Item | Price', 'rice | 1', 'tea | 3', 'egg | 3'));
  assert.equal(text(press(ed(t, 3), tableActions[ZA])), table('Item | Price', 'tea | 3', 'egg | 3', 'rice | 1'));
  assert.equal(text(press(ed(t, 2), tableActions[AZ])), table('Item | Price', 'egg | 3', 'rice | 1', 'tea | 3'));
}

// Colours and row heights go with the row, column widths stay; one undo takes it all back; the caret follows its row.
{
  const t = '| <!--w:120-->N | V |\n| --- | --- |\n| <!--h:50-->b | <!--bg:green-->2 |\n| a | 1 |';
  const e = ed(t, 2);
  const s = press(e, tableActions[AZ]);
  assert.equal(text(s), '| <!--w:120-->N | V |\n| --- | --- |\n| a | 1 |\n| <!--h:50-->b | <!--bg:green-->2 |');
  assert.equal(s.state.selection.$from.parent.textContent, 'b', 'the caret is still in the row it was in');
  assert.equal(text(press(s, undo)), t);
}

// The total rows at the bottom stay there.
assert.deepEqual(sorted(AZ, ['b', 'a', '=sum']), ['a', 'b', '=sum']);
assert.deepEqual(sorted(AZ, ['b', 'a', '合计']), ['a', 'b', '合计']);
assert.deepEqual(sorted(ZA, ['a', 'b', '**Total**', '']), ['b', 'a', 'Total', ''], 'and what is under a total');
{
  const t = table('Item | Cost', 'tea | 3', 'rice | 1', ' | =sum');
  assert.equal(text(press(ed(t, 3), tableActions[AZ])), table('Item | Cost', 'rice | 1', 'tea | 3', ' | =sum'));
  // "=sum left" is a total of its own row, so that row is sorted like the others.
  const left = table('N | V | S', 'b | 2 | =sum left', 'a | 1 | =sum left');
  assert.equal(text(press(ed(left, 3), tableActions[AZ])), table('N | V | S', 'a | 1 | =sum left', 'b | 2 | =sum left'));
}

// A line break in a cell is not glued together ("10<br>20" is words, not 1020), and Traditional labels are totals too.
assert.equal(tableActions[AZ](ed(table('A', '2000', '10<br>20'), 1).state, undefined), false, 'the number stays above the two lines');
for (const label of ['合計', '總計', '總和', '共計', '小計']) assert.deepEqual(sorted(ZA, ['a', 'b', label]), ['b', 'a', label]);

// Greyed out when nothing would move, and outside a table.
assert.equal(tableActions[AZ](ed(table('A', 'a', 'b'), 1).state, undefined), false, 'already in order');
assert.equal(tableActions[AZ](ed(table('A', 'a'), 1).state, undefined), false, 'one row');
assert.equal(tableActions[AZ](ed(table('A'), 0).state, undefined), false, 'only a header');
assert.equal(tableActions[AZ](EditorState.create({ doc: docFromText('words').doc }), undefined), false, 'not in a table');
assert.equal(tableActions[ZA](ed(table('A', 'a', 'b'), 0).state, undefined), true, 'the caret in the header sorts its column');

console.log('table sort ok');
