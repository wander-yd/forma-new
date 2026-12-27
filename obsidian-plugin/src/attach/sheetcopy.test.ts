// Copy as table (docs/design/tables-and-excel.md §12): what of a sheet goes, and that a note reads it back as it showed.
import assert from 'node:assert/strict';
import { type Run, readMarkdown } from '../note/markdown';
import type { SheetTable } from '../sheet/model';
import { sheetCopy, sheetCopyWords } from './sheetcopy';

const table = (rows: (string | null)[][]): SheetTable => ({
  cols: rows[0].map((_, at) => ({ at })), rows: rows.map((r, at) => ({ at, cells: r.map((text) => (text === null ? null : { text, kind: 'text' as const })) })), merges: [], cut: false,
});
const read = (written: string): string[][] => {
  const [b] = readMarkdown(written).blocks;
  assert.equal(b.type, 'table', written);
  return (b as { rows: Run[][][] }).rows.map((r) => r.map((c) => c.map((x) => x.text).join('')));
};

// The words stay words: what would mean something in a note is written so that it does not.
{
  const words = [
    ['项目', 'a | b', '**not bold**', '# not a tag'],
    ['=sum', '=12*3', '<!--bg:red-->x', '[[not a link]]'],
    ['two\nlines', '- not a list', '![[not.png]]', '\\'],
    ['<br>', 'RM 1,200.00', '50%', '`code'],
    ['---', ':--:', 'a_b_c', 'https://example.com'],
  ];
  const got = sheetCopy(table(words))!;
  assert.deepEqual(read(got.written), words);
  const [b] = readMarkdown(got.written).blocks as { formulas?: unknown; fill?: unknown }[];
  assert.deepEqual([b.formulas, b.fill], [undefined, undefined], 'no cell becomes a formula or takes a colour');
  assert.equal(sheetCopyWords(got), 'Forma: copied. Paste it into a note box.');
}

// The empty rows and columns around the words stay behind; the empty ones among them go.
{
  const got = sheetCopy(table([[null, null, null, null], [null, 'a', null, ''], [null, '', null, '  '], [null, null, 'b', null], [null, null, null, null]]))!;
  assert.deepEqual(read(got.written), [['a', ''], ['', ''], ['', 'b']]);
  assert.equal(sheetCopy(table([[null, '  ']])), null, 'no words, no table');
  assert.equal(sheetCopy({ cols: [], rows: [], merges: [], cut: false }), null);
  assert.deepEqual(read(sheetCopy(table([['alone']]))!.written), [['alone']]);
}

// At most 200 rows by 30 columns, and it says so.
{
  const many = (rows: number, cols: number) => table(Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${r}:${c}`)));
  const both = sheetCopy(many(201, 31))!;
  assert.deepEqual([both.rows, both.cols], [200, 30]);
  const back = read(both.written);
  assert.deepEqual([back.length, back[0].length, back[199][29]], [200, 30, '199:29']);
  assert.equal(sheetCopyWords(both), 'Forma: copied the first 200 rows and 30 columns. Paste it into a note box.');
  assert.equal(sheetCopyWords(sheetCopy(many(300, 2))!), 'Forma: copied the first 200 rows. Paste it into a note box.');
  assert.equal(sheetCopyWords(sheetCopy(many(2, 40))!), 'Forma: copied the first 30 columns. Paste it into a note box.');
  assert.equal(sheetCopyWords(sheetCopy(many(200, 30))!), 'Forma: copied. Paste it into a note box.');
}
