// What formula cells come to (design tables-and-excel.md section 3, step C1). Run with `npm test`.

import assert from 'node:assert/strict';
import { calcTable } from './calc';
import { readMarkdown, writeMarkdown } from './markdown';
import { noteTree } from './html';
import { plainText } from './markdown';
import { parseFormula } from './syntax/formula';
import { readMarks, writeMarks } from './syntax/marks';
import { mergeLines } from '../store/linemerge';

/** One column: a header, [values], and a formula cell under them. What the formula comes to. */
const under = (formula: string, values: string[]): string => {
  const words = [['H'], ...values.map((v) => [v]), ['']];
  const formulas = words.map((_, i) => [i === words.length - 1 ? formula : null]);
  return calcTable(words, formulas)[words.length - 1][0]!.text;
};
const sum = (...v: string[]): string => under('sum above', v);

// The five words over the cells above; the answer is written like them.
assert.equal(sum('RM 12.50', 'RM 8'), 'RM 20.50');
assert.equal(sum('1,000', '234.5'), '1,234.5');
assert.equal(sum('600', '700'), '1300', 'no commas where none were written');
assert.equal(sum('12%', '8%'), '20%');
assert.equal(sum('30元', '8 元'), '38元');
assert.equal(sum('-RM 8', 'RM 3'), '-RM 5');
assert.equal(sum('RM -8', 'RM 3'), 'RM -5');
assert.equal(sum('RM 5', '3'), 'RM 8', 'a number with no unit goes with the others');
assert.equal(sum('0.1', '0.2'), '0.3');
assert.equal(sum('￥1', '¥2'), '￥3');
assert.equal(sum(), '0');
assert.equal(under('avg above', ['RM 12.50', 'RM 8']), 'RM 10.25');
assert.equal(under('avg above', ['1', '2']), '1.5');
assert.equal(under('avg above', ['1', '1', '2']), '1.33', 'at most two decimals');
assert.equal(under('avg above', ['-1', '-2', '-2']), '-1.67');
assert.equal(under('avg above', ['RM 10.00', 'RM 10.00']), 'RM 10.00');
assert.equal(under('avg above', []), '#?');
assert.equal(under('count above', ['RM 1', '$2', 'tea', '']), '2');
assert.equal(under('min above', ['5', '-2', '9']), '-2');
assert.equal(under('max above', ['RM 5.50', 'RM 9']), 'RM 9.00');

// Never quietly wrong: two units, percent among numbers, numbers too long to add exactly.
assert.equal(sum('RM 1', '$2'), '#?');
assert.equal(sum('S$1', '$2'), '#?');
assert.equal(sum('50%', '3'), '#?');
assert.equal(sum('9007199254740993', '1'), '#?');

// Words and dates are skipped, and counted as skipped; empty cells are not.
{
  const words = [['A'], ['3'], ['2026-12-24'], ['tea'], [''], ['4'], ['']];
  const out = calcTable(words, words.map((_, i) => [i === 6 ? 'sum above' : null]));
  assert.deepEqual(out[6][0], { text: '7', counted: 2, skipped: 2 });
}

// The cells to the left; a total is not added again; the grand total of row totals is right.
{
  const words = [
    ['Item', 'May', 'June', 'Sum'],
    ['tea', '1', '2', ''],
    ['rice', '3', '4', ''],
    ['Total', '', '', ''],
    ['Again', '', '', ''],
  ];
  const left = 'sum left', up = 'sum above';
  const formulas = [[null, null, null, null], [null, null, null, left], [null, null, null, left], [null, up, up, up], [null, up, up, left]];
  const out = calcTable(words, formulas).map((r) => r.map((c) => c?.text ?? null));
  assert.deepEqual(out[1], [null, null, null, '3']);
  assert.deepEqual(out[2], [null, null, null, '7']);
  assert.deepEqual(out[3], [null, '4', '6', '10'], 'the column of row totals adds up');
  assert.deepEqual(out[4], [null, '4', '6', '10'], 'the total over it is not added again');
  // A "#?" that goes into another answer makes that "#?" too, not a smaller number.
  const c = calcTable([['A', 'B', 'S'], ['RM 1', '$1', ''], ['', '', '']], [[null, null, null], [null, null, 'sum left'], [null, null, 'sum above']]);
  assert.deepEqual([c[1][2]!.text, c[2][2]!.text], ['#?', '#?']);
}

// Plain arithmetic.
const sums: [string, string][] = [['12*3+5', '41'], ['(80-20)*6%', '3.6'], ['1,200*3', '3,600'], ['10/3', '3.3333'], ['0.1+0.2', '0.3'], ['5- -3', '8'], ['-(2)', '-2'], ['1/0', '#?'], ['99999999999*99999999999', '#?']];
for (const [f, want] of sums) assert.equal(under(f, []), want, f);
for (const bad of ['', 'sum', 'sum below', 'median above', '1+', '(1', '1)', '2**3', 'a1+1', 'alert(1)', '1,2', '1 2', '9'.repeat(201)]) assert.equal(parseFormula(bad), null, bad);

// Words someone typed where the answer was are theirs: nothing is written over them.
assert.equal(calcTable([['A'], ['1'], ['about 5']], [[null], [null], ['sum above']])[2][0], null);

// The marker: read after the other marks, written last; anything that is no formula stays as words.
{
  const lead = writeMarks('green', null, 40, 'sum above');
  assert.equal(lead, '<!--bg:green--><!--h:40--><!--f:sum above-->');
  assert.deepEqual(readMarks(`${lead}5`, 2, 0), { marks: { fill: 'green', w: null, h: 40, f: 'sum above' }, lead, rest: '5' });
  for (const f of ['12*3+5', '(80-20)*6%', '5- -3', '2*3*4', '5--3']) assert.equal(readMarks(`<!--f:${f}-->x`).marks.f, f, f);
  assert.equal(readMarks('<!--f:median above-->1').lead, '');
  // Every sum the calculator reads is read from a note too, a thousands comma included.
  for (const [f, want] of sums) {
    const table = readMarkdown(`| A |\n| --- |\n| <!--f:${f}-->0 |`).blocks[0];
    assert.ok(table.type === 'table');
    assert.equal(table.rows[1][0][0].text, want, f);
  }
  assert.equal(readMarks('<!--f:sum above--><!--f:1+1-->2').marks.f, 'sum above');
}

// In a note: the cell says what the numbers come to now, the file keeps its bytes until the table is edited.
const note = (total: string, tea = '3'): string => `| Item | Cost |\n| --- | --- |\n| tea | ${tea} |\n| rice | 4 |\n| Total | <!--f:sum above-->${total} |`;
{
  const stale = note('**5**');
  const doc = readMarkdown(stale);
  const table = doc.blocks[0];
  assert.ok(table.type === 'table');
  assert.deepEqual(table.rows[3][1], [{ text: '7', marks: ['bold'] }], 'bold stays');
  assert.deepEqual(table.formulas?.[3], [null, 'sum above']);
  assert.equal(writeMarkdown(doc), stale, 'byte for byte');
  assert.equal(writeMarkdown(doc, { fresh: true }), note('**7**'));
  assert.ok(JSON.stringify(noteTree(stale)).includes('"7"'), 'drawn with the answer');
  assert.ok(plainText(doc).includes('Total\t7'));
  // The same beside the older marks, one of them on a formula's own cell.
  const marked = '| <!--w:120-->A |\n| --- |\n| <!--bg:yellow-->2 |\n| <!--bg:green--><!--h:30--><!--f:sum above-->2 |';
  const m = readMarkdown(marked);
  assert.equal(writeMarkdown(m, { fresh: true }), marked);
  // Words typed over the answer: they stay, and the table no longer has a formula there.
  const typed = readMarkdown(note('ask Ann'));
  const t = typed.blocks[0];
  assert.ok(t.type === 'table' && t.formulas === undefined);
  assert.deepEqual(t.rows[3][1], [{ text: 'ask Ann' }]);
}

// Two devices, the file shown from an .md: each changed another row. Whatever the merge keeps of the total line, the
// total drawn is the one of the merged numbers.
{
  const merged = mergeLines(note('7'), note('9', '5'), note('7').replace('| rice | 4 |', '| rice | 10 |'), 'theirs');
  const table = readMarkdown(merged.text).blocks[0];
  assert.ok(table.type === 'table');
  assert.deepEqual(table.rows[3][1], [{ text: '15' }]);
  // When both devices rewrote the total line, the merge counts it as changed twice (a conflict copy, nothing lost);
  // the total shown is still the one of the merged numbers.
  const both = mergeLines(note('7'), note('9', '5'), note('13').replace('| rice | 4 |', '| rice | 10 |'), 'theirs');
  assert.equal(both.lost, 'mine');
  const again = readMarkdown(both.text).blocks[0];
  assert.ok(again.type === 'table');
  assert.deepEqual(again.rows[3][1], [{ text: '15' }]);
}

console.log('calc: ok');
