// Cell fill colour in note tables (design 2026-12-14): the colour is a marker at the start of the cell's text,
// `<!--bg:yellow-->`, so it travels with the text. Markdown and canvas display; the editor side is in pm/fill.test.ts.
// Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { FILLS, fillCss, fillFromDom, fillSolid } from './fill';
import { Block, MdDoc, inlineText, plainText, readMarkdown, writeMarkdown } from './markdown';
import { noteTree } from './html';
import { htmlOf } from './htree';

const tableOf = (text: string): Extract<Block, { type: 'table' }> => readMarkdown(text).blocks.find((b): b is Extract<Block, { type: 'table' }> => b.type === 'table')!;
const meaning = (doc: MdDoc): unknown => JSON.parse(JSON.stringify(doc.blocks, (k, v) => (k === 'src' ? undefined : v)));

const COLOURED = '| <!--bg:yellow-->A | B |\n| --- | --- |\n| C | <!--bg:blue--> |';

// 1. The palette: eight soft colours, each with a solid pastel (for other apps) and a rule for the canvas.
{
  assert.deepEqual([...FILLS], ['yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'green', 'gray']);
  for (const f of FILLS) assert.match(fillSolid(f), /^#[0-9a-f]{6}$/, `solid colour for ${f}`);
  const css = fillCss();
  for (const f of FILLS) assert.match(css, new RegExp(`\\[data-fill="${f}"\\]`), `a rule for ${f}`);
}

// 2. Reading: the marker becomes the cell's fill and is not part of its words.
{
  const t = tableOf(COLOURED);
  assert.deepEqual(t.fill, [['yellow', null], [null, 'blue']]);
  assert.equal(inlineText(t.rows[0][0]), 'A', 'the marker is not text');
  assert.equal(inlineText(t.rows[1][1]), '', 'a coloured empty cell is empty');
  assert.equal(plainText(readMarkdown(COLOURED)), 'A\tB\nC\t', 'plain text has no marker');
  // A table with no colour has no fill at all (so an old note means exactly what it meant).
  assert.equal('fill' in tableOf('| A |\n|---|\n| B |'), false);
}

// 3. Nobody edited: byte for byte. Written fresh: the same text.
{
  assert.equal(writeMarkdown(readMarkdown(COLOURED)), COLOURED);
  assert.equal(writeMarkdown(readMarkdown(COLOURED), { fresh: true }), COLOURED);
  assert.deepEqual(meaning(readMarkdown(writeMarkdown(readMarkdown(COLOURED), { fresh: true }))), meaning(readMarkdown(COLOURED)));
}

// 4. A fill is part of what a block means: changing it counts as an edit and is written.
{
  const doc = readMarkdown('| A | B |\n|---|---|\n| C | D |');
  const t = doc.blocks[0] as Extract<Block, { type: 'table' }>;
  t.fill = [[null, 'green'], [null, null]];
  assert.equal(writeMarkdown(doc), '| A | <!--bg:green-->B |\n| --- | --- |\n| C | D |');
  t.fill = [[null, null], [null, null]];
  // All cleared: no marker is written (and no fill is kept after reading it back).
  assert.equal(writeMarkdown(doc), '| A | B |\n| --- | --- |\n| C | D |');
}

// 5. Text that only looks like a marker stays text: typed in a cell it is escaped, an unknown colour is left alone.
{
  const doc = readMarkdown('| A |\n|---|\n| x |');
  const t = doc.blocks[0] as Extract<Block, { type: 'table' }>;
  t.rows[1][0] = [{ text: '<!--bg:red-->' }];
  const out = writeMarkdown(doc);
  const back = tableOf(out);
  assert.equal('fill' in back, false, 'typed marker text is not a colour');
  assert.equal(inlineText(back.rows[1][0]), '<!--bg:red-->', 'and it is still the words typed');
  const unknown = '| <!--bg:magenta-->A |\n| --- |\n| B |';
  assert.equal(inlineText(tableOf(unknown).rows[0][0]), '<!--bg:magenta-->A', 'an unknown colour is text');
  assert.equal(writeMarkdown(readMarkdown(unknown)), unknown);
}

// 6. A marker goes before bold, links, a leading tab (a list item in the cell) and a line break.
{
  const t = '| <!--bg:red-->**bold** x | <!--bg:pink-->a<br>b |\n| --- | --- |\n| <!--bg:gray-->\t- item | [l](https://x.y) |';
  const read = tableOf(t);
  assert.deepEqual(read.fill, [['red', 'pink'], ['gray', null]]);
  assert.equal(writeMarkdown(readMarkdown(t)), t);
  assert.deepEqual(meaning(readMarkdown(writeMarkdown(readMarkdown(t), { fresh: true }))), meaning(readMarkdown(t)));
}

// 7. Random tables with random fills: written fresh and read again, they mean the same.
{
  let seed = 7;
  const rand = (n: number): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  for (let n = 0; n < 300; n++) {
    const cols = 1 + rand(3), rows = 1 + rand(3);
    const some = rand(2) === 0;
    const fill = Array.from({ length: rows }, () => Array.from({ length: cols }, () => (rand(3) === 0 ? FILLS[rand(FILLS.length)] : null)));
    const anyFill = some && fill.some((r) => r.some((c) => c !== null));
    const block: Block = {
      type: 'table', align: Array(cols).fill(null),
      rows: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => [{ text: `c${r}${c}` }])),
      ...(anyFill ? { fill } : {}),
    };
    const out = writeMarkdown({ blocks: [block] });
    assert.deepEqual(meaning(readMarkdown(out)), meaning({ blocks: [block] }), `random table ${n}\n${out}`);
  }
}

// 8. The canvas: a filled cell carries data-fill (th and td), and no marker text shows.
{
  const h = htmlOf(noteTree(COLOURED));
  assert.match(h, /<th data-fill="yellow">A<\/th>/);
  assert.match(h, /<th>B<\/th>/);
  assert.match(h, /<td>C<\/td>/);
  assert.match(h, /<td data-fill="blue"><\/td>/);
  assert.doesNotMatch(h, /<!--|bg:/, 'no marker shows');
  // Alignment and fill together.
  assert.match(htmlOf(noteTree('| <!--bg:green-->A |\n|---:|\n| x |')), /<th style="text-align:right" data-fill="green">A<\/th>/);
}

// 9. Pasted HTML: only a palette name is a colour (anything else would be written as a marker nobody reads back).
{
  assert.equal(fillFromDom('blue'), 'blue');
  assert.equal(fillFromDom('foo'), null);
  assert.equal(fillFromDom('<!--bg:red-->'), null);
  assert.equal(fillFromDom(null), null);
}
