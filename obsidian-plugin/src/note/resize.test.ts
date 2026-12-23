// Column width and row height in note tables (design 2026-12-14): a width is a marker at the start of the column's
// HEADER cell, `<!--w:120-->`; a row's minimum height is a marker at the start of the row's FIRST cell, `<!--h:48-->`.
// Both travel with the text, like the cell colour. Markdown and canvas display; the editor side is pm/resize.test.ts.
// Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { Block, MdDoc, inlineText, plainText, readMarkdown, writeMarkdown } from './markdown';
import { noteTree } from './html';
import { htmlOf } from './htree';

type Table = Extract<Block, { type: 'table' }>;
const tableOf = (text: string): Table => readMarkdown(text).blocks.find((b): b is Table => b.type === 'table')!;
const meaning = (doc: MdDoc): unknown => JSON.parse(JSON.stringify(doc.blocks, (k, v) => (k === 'src' ? undefined : v)));

const SIZED = '| <!--w:120-->A | <!--w:200-->B |\n| --- | --- |\n| <!--h:48-->C | D |';

// 1. Reading: the markers are the table's widths and heights, and are not part of the words.
{
  const t = tableOf(SIZED);
  assert.deepEqual(t.widths, [120, 200]);
  assert.deepEqual(t.heights, [null, 48]);
  assert.equal(inlineText(t.rows[0][0]), 'A', 'the width marker is not text');
  assert.equal(inlineText(t.rows[1][0]), 'C', 'the height marker is not text');
  assert.equal(plainText(readMarkdown(SIZED)), 'A\tB\nC\tD', 'plain text has no marker');
  // An old table has neither (so an old note means exactly what it meant).
  const old = tableOf('| A | B |\n|---|---|\n| C | D |');
  assert.equal('widths' in old, false);
  assert.equal('heights' in old, false);
}

// 2. Nobody edited: byte for byte. Written fresh: the same text.
{
  assert.equal(writeMarkdown(readMarkdown(SIZED)), SIZED);
  assert.equal(writeMarkdown(readMarkdown(SIZED), { fresh: true }), SIZED);
}

// 3. Setting a width or a height is an edit and is written; clearing all of them writes no marker.
{
  const doc = readMarkdown('| A | B |\n|---|---|\n| C | D |');
  const t = doc.blocks[0] as Table;
  t.widths = [null, 90];
  assert.equal(writeMarkdown(doc), '| A | <!--w:90-->B |\n| --- | --- |\n| C | D |');
  t.heights = [null, 30];
  assert.equal(writeMarkdown(doc), '| A | <!--w:90-->B |\n| --- | --- |\n| <!--h:30-->C | D |');
  t.widths = [null, null];
  t.heights = [null, null];
  assert.equal(writeMarkdown(doc), '| A | B |\n| --- | --- |\n| C | D |');
}

// 4. Width, height and colour together, in any order when read, and in one order when written.
{
  const read = tableOf('| <!--h:40--><!--w:100--><!--bg:red-->A | B |\n| --- | --- |\n| x | y |');
  assert.deepEqual(read.widths, [100, null]);
  assert.deepEqual(read.heights, [40, null]);
  assert.deepEqual(read.fill, [['red', null], [null, null]]);
  const out = writeMarkdown(readMarkdown('| <!--h:40--><!--w:100--><!--bg:red-->A | B |\n| --- | --- |\n| x | y |'), { fresh: true });
  assert.equal(out, '| <!--bg:red--><!--w:100--><!--h:40-->A | B |\n| --- | --- |\n| x | y |');
  assert.deepEqual(meaning(readMarkdown(out)), meaning(readMarkdown('| <!--h:40--><!--w:100--><!--bg:red-->A | B |\n| --- | --- |\n| x | y |')));
}

// 5. A marker only counts in its own place. Anywhere else it has no effect and is not shown (review A5, R3: one
// reading of markers); with a silly number it is text.
{
  const text = '| A | B |\n| --- | --- |\n| <!--w:100-->C | <!--h:50-->D |';
  const t = tableOf(text);
  assert.equal('widths' in t, false, 'a width in a data row does nothing');
  assert.equal('heights' in t, false, 'a height in the second column does nothing');
  assert.equal(inlineText(t.rows[1][0]), 'C');
  assert.equal(inlineText(t.rows[1][1]), 'D');
  assert.equal(writeMarkdown(readMarkdown(text)), text, 'unedited, the text stays as it was');
  for (const bad of ['<!--w:5-->', '<!--w:99999-->', '<!--w:-3-->', '<!--w:1e3-->', '<!--w:12.5-->', '<!--w:abc-->']) {
    const one = tableOf(`| ${bad}A |\n| --- |\n| x |`);
    assert.equal('widths' in one, false, `${bad} is not a width`);
    assert.equal(inlineText(one.rows[0][0]), `${bad}A`);
  }
  // Two of a kind: the first counts, the second is not shown.
  const twice = tableOf('| <!--w:100--><!--w:200-->A |\n| --- |\n| x |');
  assert.deepEqual(twice.widths, [100]);
  assert.equal(inlineText(twice.rows[0][0]), 'A');
}

// 6. Words that look like a marker, typed in the right place, are escaped so they are not read as one.
{
  const doc = readMarkdown('| A |\n|---|\n| x |');
  const t = doc.blocks[0] as Table;
  t.rows[0][0] = [{ text: '<!--w:100-->' }];
  t.rows[1][0] = [{ text: '<!--h:30-->' }];
  const back = tableOf(writeMarkdown(doc));
  assert.equal('widths' in back, false);
  assert.equal('heights' in back, false);
  assert.equal(inlineText(back.rows[0][0]), '<!--w:100-->');
  assert.equal(inlineText(back.rows[1][0]), '<!--h:30-->');
}

// 7. A marker goes before bold, links, a leading tab (a list item in the cell) and a line break.
{
  const t = '| <!--w:150-->**bold** x | <!--w:80-->a<br>b |\n| --- | --- |\n| <!--h:60-->\t- item | [l](https://x.y) |';
  const read = tableOf(t);
  assert.deepEqual(read.widths, [150, 80]);
  assert.deepEqual(read.heights, [null, 60]);
  assert.equal(writeMarkdown(readMarkdown(t)), t);
  assert.deepEqual(meaning(readMarkdown(writeMarkdown(readMarkdown(t), { fresh: true }))), meaning(readMarkdown(t)));
}

// 8. Random tables with random sizes: written fresh and read again, they mean the same.
{
  let seed = 11;
  const rand = (n: number): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  for (let n = 0; n < 300; n++) {
    const cols = 1 + rand(3), rows = 1 + rand(3);
    const widths = Array.from({ length: cols }, () => (rand(2) === 0 ? 20 + rand(900) : null));
    const heights = Array.from({ length: rows }, () => (rand(2) === 0 ? 10 + rand(400) : null));
    const block: Block = {
      type: 'table', align: Array(cols).fill(null),
      rows: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => [{ text: `c${r}${c}` }])),
      ...(widths.some((w) => w !== null) ? { widths } : {}),
      ...(heights.some((h) => h !== null) ? { heights } : {}),
    };
    const out = writeMarkdown({ blocks: [block] });
    assert.deepEqual(meaning(readMarkdown(out)), meaning({ blocks: [block] }), `random table ${n}\n${out}`);
  }
}

// 9. The canvas: widths become a column group and a fixed layout, heights a row minimum, and no marker text shows.
{
  const h = htmlOf(noteTree(SIZED));
  assert.match(h, /<colgroup><col style="width:120px"><col style="width:200px"><\/colgroup>/);
  assert.match(h, /<table class="fn-table fn-sized" style="width:320px">/, 'every column set: the table is exactly as wide');
  assert.match(h, /<div class="fn-tw fn-sized">/, 'a sized table is not held to the 600 px cap');
  assert.match(h, /<tr style="height:48px"><td>C<\/td>/);
  assert.match(h, /<th>A<\/th><th>B<\/th>/);
  assert.doesNotMatch(h, /<!--|w:120|h:48/, 'no marker shows');
  // Only some columns set: the others count 100 px, and the table is that wide.
  const some = htmlOf(noteTree('| <!--w:300-->A | B | C |\n|---|---|---|\n| x | y | z |'));
  assert.match(some, /<col style="width:300px"><col><col>/);
  assert.match(some, /<table class="fn-table fn-sized" style="width:500px">/);
  // A table with no size is drawn as it always was.
  const plain = htmlOf(noteTree('| A |\n|---|\n| x |'));
  assert.doesNotMatch(plain, /colgroup|fn-sized|style="height/);
}
