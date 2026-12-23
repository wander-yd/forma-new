// Round trips for the small syntax inside a note's text (src/note/syntax/): links [[...]], pictures and files
// ![[...]], the cell markers <!--bg/w/h--> and the escaped bar \| in a table. Every form is read, written back
// fresh, and must give the same text, inside a table cell, right under a table and on a line of its own.
// Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { embedsIn, parseEmbedLine } from './embed';
import { linkAt, retarget, wholeLink, writeLink } from './link';
import { readMarks, writeMarks } from './marks';
import { rowCells } from './table';
import { Block, Run, inlineText, readMarkdown, writeMarkdown } from '../markdown';
import { relinkId } from '../linkindex';
import { stripOwnFile } from '../wikilink';

const ID = '01KCTESTID0000000000000000';

/** Read, then written back with every line rebuilt: the same text. */
function roundTrip(text: string, label = text): Block[] {
  const doc = readMarkdown(text);
  assert.equal(writeMarkdown(doc, { fresh: true }), text, `fresh write of: ${label}`);
  assert.equal(writeMarkdown(readMarkdown(text)), text, `unedited write of: ${label}`);
  return doc.blocks;
}

const tableOf = (blocks: Block[]): Extract<Block, { type: 'table' }> => {
  const t = blocks.find((b) => b.type === 'table');
  assert.ok(t && t.type === 'table', 'a table');
  return t;
};
const wikiRun = (runs: Run[]): Run | undefined => runs.find((r) => r.href?.startsWith('wiki:'));

// ---------------------------------------------------------------- links, on a line of their own and in text

for (const [line, target, shown] of [
  ['[[Daily note]]', 'Daily note', 'Daily note'],
  ['[[Daily note|today]]', 'Daily note', 'today'],
  [`[[#^${ID}|Trip plan]]`, `#^${ID}`, 'Trip plan'],
  [`[[Plans/Trip.forma#^${ID}|Trip]]`, `Plans/Trip.forma#^${ID}`, 'Trip'],
  ['[[Daily note#Plans|plans]]', 'Daily note#Plans', 'plans'],
] as const) {
  for (const text of [line, `See ${line} first`, `# ${line}`, `- ${line}`, `1. ${line} and **more**`]) {
    const blocks = roundTrip(text);
    const b = blocks[0] as { content: Run[] };
    const r = wikiRun(b.content);
    assert.deepEqual(r && { href: r.href, text: r.text }, { href: `wiki:${target}`, text: shown }, text);
  }
}
// An empty target is not a link; an open one is text.
assert.equal(wikiRun((readMarkdown('[[]]').blocks[0] as { content: Run[] }).content), undefined);
assert.equal(wikiRun((readMarkdown('[[open').blocks[0] as { content: Run[] }).content), undefined);

// ---------------------------------------------------------------- pictures and files, on a line of their own

for (const [line, want] of [
  ['![[pic.png]]', { target: 'pic.png' }],
  ['![[pic.png|300]]', { target: 'pic.png', width: 300 }],
  ['![[pic.png|300x200]]', { target: 'pic.png', width: 300, height: 200 }],
  ['![[clip.mp4|my clip|640x360]]', { target: 'clip.mp4', alias: 'my clip', width: 640, height: 360 }],
  ['![[Files/ticket.pdf#page=2]]', { target: 'Files/ticket.pdf#page=2' }],
  ['![[song.wav|my song]]', { target: 'song.wav', alias: 'my song' }],
] as const) {
  for (const [text, at] of [[line, 0], [`Trip\n${line}`, 1], [`- item\n\t${line}`, 1]] as const) {
    const blocks = roundTrip(text);
    const { type, depth, src, ...embed } = blocks[at] as Extract<Block, { type: 'embed' }>;
    assert.equal(type, 'embed', text);
    assert.deepEqual(embed, want, text);
  }
  // In a line with other words it is words.
  assert.equal(readMarkdown(`after ${line}`).blocks[0].type, 'paragraph');
}

// ---------------------------------------------------------------- pictures and files among the words, both ways to write them

for (const [line, want] of [
  ['![[a.png|300x200]]', [['wiki', { target: 'a.png', width: 300, height: 200 }]]],
  ['see ![[a.png]] and ![[b.pdf|Ticket]], [[c.png]]', [['wiki', { target: 'a.png' }], ['wiki', { target: 'b.pdf', alias: 'Ticket' }]]],
  ['![](a.png)', [['markdown', { target: 'a.png' }]]],
  ['at the ![harbour](Pics/a.png "Oslo") we ate', [['markdown', { target: 'Pics/a.png', alias: 'harbour' }]]],
  ['![harbour|300x200](a.png)![120](b.png)', [['markdown', { target: 'a.png', alias: 'harbour', width: 300, height: 200 }], ['markdown', { target: 'b.png', width: 120 }]]],
  ['![x](my%20pic.png) ![y](<my other pic.png>)', [['markdown', { target: 'my pic.png', alias: 'x' }], ['markdown', { target: 'my other pic.png', alias: 'y' }]]],
  ['![](Pics/a%2C%20b.png)', [['markdown', { target: 'Pics/a, b.png' }]]],
  ['![](shot(1).png) ![](50%.png)', [['markdown', { target: 'shot(1).png' }], ['markdown', { target: '50%.png' }]]],
  ['![web](https://x.org/a.png) ![d](data:image/png;base64,AA) ![h](//x.org/a.png)', []],
  ['![open](a.png and ![[open and [a link](a.png) !', []],
] as [string, [string, object][]][]) {
  const found = embedsIn(line);
  assert.deepEqual(found.map((e) => [e.form, e.embed]), want, line);
  for (const e of found) assert.ok(line.slice(e.start, e.end).startsWith('![') && /[\])]$/.test(line.slice(e.start, e.end)), line);
}

// ---------------------------------------------------------------- inside a table cell

const TABLE_CELLS: [string, (cell: Run[]) => void][] = [
  // A link in a cell keeps its bar escaped (Obsidian reads [[a\|b]] in a table as a link).
  [`[[#^${ID}\\|Trip plan]]`, (c) => assert.deepEqual(c, [{ text: 'Trip plan', href: `wiki:#^${ID}` }])],
  [`see [[Daily note\\|today]] now`, (c) => assert.equal(wikiRun(c)?.text, 'today')],
  ['[[Daily note]]', (c) => assert.deepEqual(c, [{ text: 'Daily note', href: 'wiki:Daily note' }])],
  // A picture line in a cell is only words (cells hold one line of text); its bar is escaped like any other.
  ['![[pic.png\\|300x200]]', (c) => assert.equal(inlineText(c), '![[pic.png|300x200]]')],
  // A bar that is a word.
  ['x \\| y', (c) => assert.equal(inlineText(c), 'x | y')],
  ['**a \\| b**', (c) => assert.deepEqual(c, [{ text: 'a | b', marks: ['bold'] }])],
];
for (const [cell, check] of TABLE_CELLS) {
  for (const [row, col] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) {
    const cells = [['A', 'B'], ['c', 'd']];
    cells[row][col] = cell;
    const text = `| ${cells[0].join(' | ')} |\n| --- | --- |\n| ${cells[1].join(' | ')} |`;
    const t = tableOf(roundTrip(text));
    assert.equal(t.rows.length, 2, text);
    assert.ok(t.rows.every((r) => r.length === 2), `two cells in every row: ${text}`);
    check(t.rows[row][col]);
  }
}

// Every marker, with a link after it, in the cell it is meant for.
{
  const text = `| <!--bg:yellow--><!--w:120-->[[#^${ID}\\|Plan]] | <!--w:80-->B |\n| --- | --- |\n| <!--bg:blue--><!--h:48-->c | <!--bg:red-->[[Daily note]] |`;
  const t = tableOf(roundTrip(text));
  assert.deepEqual(t.fill, [['yellow', null], ['blue', 'red']]);
  assert.deepEqual(t.widths, [120, 80]);
  assert.deepEqual(t.heights, [null, 48]);
  assert.deepEqual(t.rows[0][0], [{ text: 'Plan', href: `wiki:#^${ID}` }]);
  assert.deepEqual(t.rows[1][1], [{ text: 'Daily note', href: 'wiki:Daily note' }]);
}
// Markers in any order read the same and are written colour, width, height.
{
  const t = tableOf(readMarkdown('| <!--h:40--><!--w:90--><!--bg:green-->A | B |\n| --- | --- |\n| c | d |').blocks);
  assert.deepEqual([t.fill?.[0][0], t.widths?.[0], t.heights?.[0]], ['green', 90, 40]);
  assert.equal(writeMarkdown({ blocks: [t] }, { fresh: true }), '| <!--bg:green--><!--w:90--><!--h:40-->A | B |\n| --- | --- |\n| c | d |');
}
// Words that begin like a marker are escaped, so they stay words, in every cell.
for (const words of ['<!--bg:red-->x', '<!--w:120-->x', '<!--h:48-->x']) {
  for (const [row, col] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) {
    const rows: Run[][][] = [[[{ text: 'A' }], [{ text: 'B' }]], [[{ text: 'c' }], [{ text: 'd' }]]];
    rows[row][col] = [{ text: words }];
    const written = writeMarkdown({ blocks: [{ type: 'table', align: [null, null], rows }] }, { fresh: true });
    const back = tableOf(readMarkdown(written).blocks);
    assert.deepEqual(back.rows[row][col], [{ text: words }], `${words} at ${row},${col}: ${written}`);
    assert.equal(back.fill ?? back.widths ?? back.heights, undefined, written);
  }
}

// ---------------------------------------------------------------- right under a table

// A line right under a table has its bars escaped, so it is not read as one more row; it reads back as it was.
for (const [line, check] of [
  [`[[#^${ID}|Trip plan]]`, (b: Block) => assert.equal(b.type === 'paragraph' && wikiRun(b.content)?.text, 'Trip plan')],
  ['![[pic.png|300x200]]', (b: Block) => assert.deepEqual(b.type === 'embed' && [b.target, b.width, b.height], ['pic.png', 300, 200])],
  ['![[clip.mp4|my clip|640x360]]', (b: Block) => assert.deepEqual(b.type === 'embed' && [b.target, b.alias], ['clip.mp4', 'my clip'])],
  ['a | b', (b: Block) => assert.equal(b.type === 'paragraph' && inlineText(b.content), 'a | b')],
] as const) {
  const table: Block = { type: 'table', align: [null], rows: [[[{ text: 'A' }]], [[{ text: 'b' }]]] };
  const first = readMarkdown(line).blocks[0];
  delete first.src;
  const written = writeMarkdown({ blocks: [table, first] }, { fresh: true });
  assert.ok(written.startsWith('| A |\n| --- |\n| b |\n'), written);
  const back = readMarkdown(written).blocks;
  assert.equal(back.length, 2, `the line is not a row: ${written}`);
  check(back[1]);
  assert.equal(writeMarkdown(readMarkdown(written), { fresh: true }), written, `fresh again: ${written}`);
}

// ---------------------------------------------------------------- A3: a raw link in a table (not escaped)

// Typed on a phone (plain text box), the bar of a link in a cell is not escaped: the link stays in one cell.
{
  const t = tableOf(readMarkdown(`| [[#^${ID}|Plan]] | B |\n| --- | --- |\n| c | [[Daily note|today]] |`).blocks);
  assert.deepEqual(t.rows[0], [[{ text: 'Plan', href: `wiki:#^${ID}` }], [{ text: 'B' }]], 'a link in the header row');
  assert.deepEqual(t.rows[1], [[{ text: 'c' }], [{ text: 'today', href: 'wiki:Daily note' }]], 'a link in a row');
  // Written back, the bar is escaped.
  assert.equal(writeMarkdown({ blocks: [t] }, { fresh: true }), `| [[#^${ID}\\|Plan]] | B |\n| --- | --- |\n| c | [[Daily note\\|today]] |`);
}
// A bar that is not in a link still splits cells, and a [[ that never closes is words.
{
  const t = tableOf(readMarkdown('| [[a | b |\n| --- | --- |\n| c | d |').blocks);
  assert.deepEqual(t.rows[0].map(inlineText), ['[[a', 'b']);
}

// ---------------------------------------------------------------- A5: a marker in a cell it is not meant for

// A width marker belongs in the header row and a height marker in the first column. Moved elsewhere by hand (rows
// or columns moved in the plain text), it is not shown as words; it has no effect there and is not written back.
{
  const t = tableOf(readMarkdown('| A | B |\n| --- | --- |\n| <!--w:120-->c | <!--h:48-->d |').blocks);
  assert.deepEqual(t.rows[1].map(inlineText), ['c', 'd']);
  assert.equal(t.widths ?? t.heights, undefined);
  assert.equal(writeMarkdown({ blocks: [t] }, { fresh: true }), '| A | B |\n| --- | --- |\n| c | d |');
}
// The same marker twice: the first counts, the second is not shown.
{
  const t = tableOf(readMarkdown('| <!--bg:red--><!--bg:blue-->A | B |\n| --- | --- |\n| c | d |').blocks);
  assert.deepEqual(t.rows[0].map(inlineText), ['A', 'B']);
  assert.equal(t.fill?.[0][0], 'red');
}
// A marker with a value out of range or not in the palette is words, as before.
{
  const t = tableOf(readMarkdown('| <!--bg:teal-->A | <!--w:5-->B |\n| --- | --- |\n| c | d |').blocks);
  assert.deepEqual(t.rows[0].map(inlineText), ['<!--bg:teal-->A', '<!--w:5-->B']);
}

// ---------------------------------------------------------------- finding a link again, in a table cell too

// A link in a table cell (its bar escaped) is found again like any other when its note moved to another file.
assert.equal(relinkId(`| [[Old.forma#^${ID}\\|x]] | [[#^${ID}]] |`, ID, 'New.forma'), `| [[New.forma#^${ID}\\|x]] | [[New.forma#^${ID}]] |`);
assert.equal(stripOwnFile(`| [[Plans/Trip.forma#^${ID}\\|x]] |`, 'Plans/Trip.forma'), `| [[#^${ID}\\|x]] |`);

// ---------------------------------------------------------------- the pieces themselves

// One grammar for [[...]]: the bar may be escaped, the target has no backslash, an empty target is no link.
assert.deepEqual(linkAt('x [[a|b]] y', 2), { target: 'a', text: 'b', end: 9 });
assert.deepEqual(linkAt('[[a\\|b\\|c]]', 0), { target: 'a', text: 'b|c', end: 11 });
assert.deepEqual(linkAt('[[a]]', 0), { target: 'a', end: 5 });
assert.equal(linkAt('[[ ]]', 0), null);
assert.equal(linkAt('[a]]', 0), null);
assert.equal(linkAt('[[a\nb]]', 0), null);
assert.deepEqual(wholeLink(' [[a|b]] '), { target: 'a', text: 'b', end: 7 });
assert.equal(wholeLink('[[a]] b'), null);
assert.equal(writeLink('a', 'a'), '[[a]]');
assert.equal(writeLink('a', ''), '[[a]]');
assert.equal(writeLink('a', 'x [y]\nz'), '[[a|x  y z]]');
// Only the target changes; the bar as written, the words and anything that is not a link stay.
assert.equal(retarget('[[a|x]] [[b\\|y]] ![[a|300]] [[a', (t) => (t === 'a' ? 'A' : null)), '[[A|x]] [[b\\|y]] ![[A|300]] [[a');
assert.equal(retarget('no links', () => 'x'), 'no links');
// A picture line with escaped bars (right under a table) reads the same as without.
assert.deepEqual(parseEmbedLine('![[clip.mp4\\|my clip\\|640x360]]'), { target: 'clip.mp4', alias: 'my clip', width: 640, height: 360 });
// A backslash in a path (typed by hand on Windows) stays in the target, as before.
assert.deepEqual(parseEmbedLine('![[Attachments\\cat.png|300]]'), { target: 'Attachments\\cat.png', width: 300 });
// A whole line or value has no length limit; inside a line of text a link is looked for up to 600 characters.
{
  const alias = 'a'.repeat(620);
  assert.deepEqual(parseEmbedLine(`![[pic.png|${alias}|300x200]]`), { target: 'pic.png', alias, width: 300, height: 200 });
  assert.equal(wholeLink(`[[Note|${alias}]]`)?.text, alias);
}
// ![[a\|300]] reads like ![[a|300]] anywhere, not only under a table (one rule for the bar).
{
  const [b] = readMarkdown('![[a.png\\|300]]').blocks;
  assert.deepEqual(b.type === 'embed' && [b.target, b.width], ['a.png', 300]);
}
// Cells split at bars, not at a bar inside a tight link (escaped or not) or an escaped one.
assert.deepEqual(rowCells('| a | [[x|y]] | ![[p.png|30]] | b \\| c |'), [' a ', ' [[x|y]] ', ' ![[p.png|30]] ', ' b \\| c ']);
assert.deepEqual(rowCells('| \\[[x | y]] |'), [' \\[[x ', ' y]] ']);
// Only a tight link keeps its bar: spaces around the target or the bar, two bars, or code split as before.
assert.deepEqual(rowCells('| [[a | b]] |'), [' [[a ', ' b]] ']);
assert.deepEqual(rowCells('| [[a |b]] |'), [' [[a ', 'b]] ']);
assert.deepEqual(rowCells('| [[a| b]] |'), [' [[a', ' b]] ']);
assert.deepEqual(rowCells('| [[a|b|c]] |'), [' [[a', 'b', 'c]] ']);
assert.deepEqual(rowCells('| `[[x` | y]] |'), [' `[[x` ', ' y]] ']);
assert.deepEqual(rowCells('| [[a\\|b]] | c |'), [' [[a\\|b]] ', ' c ']);
// A loose [[a | b]] in a header is two cells, as before, so the table stays a table.
{
  const t = tableOf(readMarkdown('| [[a | b]] |\n| --- | --- |\n| c | d |').blocks);
  assert.deepEqual(t.rows[0].map(inlineText), ['[[a', 'b]]']);
}
// Markers: one reading. The run of valid markers is the lead; the cell takes what it can have.
assert.deepEqual(readMarks(' <!--bg:red--><!--w:120--><!--h:48-->x', 0, 0), { marks: { fill: 'red', w: 120, h: 48 }, lead: '<!--bg:red--><!--w:120--><!--h:48-->', rest: 'x' });
assert.deepEqual(readMarks('<!--w:120--><!--h:48-->x', 1, 1).marks, { fill: null, w: null, h: null });
assert.deepEqual(readMarks('<!--bg:teal--><!--w:120-->x', 0, 0), { marks: { fill: null, w: null, h: null }, lead: '', rest: '<!--bg:teal--><!--w:120-->x' });
assert.equal(writeMarks('blue', 90, 30), '<!--bg:blue--><!--w:90--><!--h:30-->');
assert.equal(writeMarks(null, null, null), '');

// ---------------------------------------------------------------- one place for the syntax

// Only src/note/syntax/ has patterns for [[...]] and the <!--...--> cell markers (architecture R3): a second copy
// with other rules is how a picture under a table broke (review A1).
{
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) { if (p !== join('src', 'note', 'syntax')) walk(p); } else if (f.endsWith('.ts') && !f.endsWith('.test.ts')) files.push(p);
    }
  };
  walk('src');
  assert.ok(files.includes(join('src', 'note', 'markdown.ts')), 'src missing (run from obsidian-plugin/)');
  // A regex for "[[" is written \[\[ (or \\[\\[ in a string for new RegExp); one for a marker starts with <!--.
  const PATTERN = /\\{1,2}\[\\{1,2}\[|\/\^?<!--|RegExp\([^)]*<!--/;
  const found = files.filter((f) => PATTERN.test(readFileSync(f, 'utf8')));
  assert.deepEqual(found, [], 'a [[ or <!-- pattern outside src/note/syntax/');
}

console.log('note syntax ok');
