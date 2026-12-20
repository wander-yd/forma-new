// Note text read as Markdown and written back (src/note/markdown.ts). Run with `npm test` (imported by xmind.test.ts).
//
// The promise: a note nobody edited is written back byte for byte, and an edit rewrites only the lines it touched,
// keeping each list's own markers (a., •, 1)) and indents.

import assert from 'node:assert/strict';
import { NOTE_SAMPLES, RICH_SAMPLES } from '../note.samples';
import { Block, Mark, MdDoc, Run, inlineText, numberItems, plainText, readInline, readMarkdown, writeInline, writeMarkdown } from './markdown';

const ALL = [...NOTE_SAMPLES, ...RICH_SAMPLES];

/** The blocks without their source, to compare what two texts mean. */
function meaning(doc: MdDoc): unknown {
  return JSON.parse(JSON.stringify(doc.blocks, (k, v) => (k === 'src' ? undefined : v)));
}

function byType<T extends Block['type']>(doc: MdDoc, type: T): Extract<Block, { type: T }>[] {
  return doc.blocks.filter((b): b is Extract<Block, { type: T }> => b.type === type);
}

// 1. A note nobody edited comes back byte for byte.
for (const s of ALL) {
  assert.equal(writeMarkdown(readMarkdown(s.text)), s.text, `unchanged: ${s.name}`);
}

// 2. Written fresh (every line rebuilt), a note still means the same when read again.
for (const s of ALL) {
  const doc = readMarkdown(s.text);
  const fresh = writeMarkdown(doc, { fresh: true });
  assert.deepEqual(meaning(readMarkdown(fresh)), meaning(doc), `fresh round trip: ${s.name}\n${fresh}`);
}

// 3. Editing one line rewrites only that line.
{
  const doc = readMarkdown('Shopping\n1. Milk\n2. Eggs\n\nRemember the bags');
  const last = doc.blocks[doc.blocks.length - 1] as Extract<Block, { type: 'paragraph' }>;
  last.content = [{ text: 'Bring ' }, { text: 'bags', marks: ['bold'] }];
  assert.equal(writeMarkdown(doc), 'Shopping\n1. Milk\n2. Eggs\n\nBring **bags**');
}
{
  const text = '1. Health\n\ta. Environment\n\tb. Physical health\n\t\ti. Diet\n\t\tii. Workout\n\tc. Mental health\n2. Study';
  const doc = readMarkdown(text);
  const diet = byType(doc, 'item').find((b) => inlineText(b.content) === 'Diet')!;
  diet.content = [{ text: 'Food' }];
  assert.equal(writeMarkdown(doc), text.replace('i. Diet', 'i. Food'), 'tabs and "i." kept');
}
{
  const text = 'Steps\n1) one\n2) two\n• dot\n• dash';
  const doc = readMarkdown(text);
  for (const b of byType(doc, 'item')) b.content = [{ text: inlineText(b.content).toUpperCase() }];
  assert.equal(writeMarkdown(doc), 'Steps\n1) ONE\n2) TWO\n• DOT\n• DASH', 'each list keeps its own marker');
}

// 4. A new numbered item renumbers the items after it; their text is kept.
{
  const doc = readMarkdown('1. Apples\n2. Pears\n3. Plums');
  doc.blocks.splice(1, 0, { type: 'item', style: 'num', depth: 0, content: [{ text: 'Kiwis' }] });
  assert.equal(writeMarkdown(doc), '1. Apples\n2. Kiwis\n3. Pears\n4. Plums');
}
{
  const doc = readMarkdown('Shopping\n- milk\n- eggs');
  doc.blocks.push({ type: 'item', style: 'bullet', depth: 0, content: [{ text: 'bread' }] });
  assert.equal(writeMarkdown(doc), 'Shopping\n- milk\n- eggs\n- bread', 'a new bullet copies the one above');
}
{
  const doc = readMarkdown('Plan\n\t1. a\n\t\ta. b');
  doc.blocks.push({ type: 'item', style: 'alpha', depth: 2, content: [{ text: 'c' }] });
  assert.equal(writeMarkdown(doc), 'Plan\n\t1. a\n\t\ta. b\n\t\tb. c', 'a new item takes the indent of its level');
}

// 5. Numbers: what each numbered item shows.
{
  const nums = (t: string): (number | null)[] => numberItems(readMarkdown(t).blocks).filter((n) => n !== null);
  assert.deepEqual(nums('1. a\n\t1. x\n\t2. y\n2. b'), [1, 1, 2, 2]);
  assert.deepEqual(nums('3. c\n4. d'), [3, 4], 'a list may start at any number');
  assert.deepEqual(nums('To do\n1. Call Sam\n\n2. Book flights\n\n3. Pay rent'), [1, 2, 3], 'blank lines keep counting');
  assert.deepEqual(nums('1. a\nbreak\n1. b'), [1, 1], 'a line at the margin starts a new list');
  assert.deepEqual(nums('1. a\n1. b\n1. c'), [1, 2, 3], 'lazy numbering shows 1 2 3');
}

// 6. Structure: depth by indent, styles, checkboxes, empty items, continuation lines.
{
  const doc = readMarkdown('1. Health\n\ta. Environment\n\t\ti. Diet\n\t\tii. Workout\n2. Study');
  assert.deepEqual(byType(doc, 'item').map((b) => [b.depth, b.style]), [[0, 'num'], [1, 'alpha'], [2, 'roman'], [2, 'roman'], [0, 'num']]);
}
{
  const doc = readMarkdown('Letters\na. one\nb. two\nh. eight\ni. nine');
  assert.deepEqual(byType(doc, 'item').map((b) => b.style), ['alpha', 'alpha', 'alpha', 'alpha'], '"i." after "h." is a letter');
}
{
  const doc = readMarkdown('Steps\n1. Open the file\n   (it is in Documents)\n2. Save it');
  assert.deepEqual(doc.blocks.map((b) => [b.type, 'depth' in b ? b.depth : -1]), [['paragraph', 0], ['item', 0], ['paragraph', 1], ['item', 0]]);
}
{
  const doc = readMarkdown('# Plan\n## Today\n- [ ] call Sam\n- [x] pay rent');
  assert.deepEqual(byType(doc, 'heading').map((b) => b.level), [1, 2]);
  assert.deepEqual(byType(doc, 'item').map((b) => b.checked), [false, true]);
}
{
  const doc = readMarkdown('1. first\n2.');
  const items = byType(doc, 'item');
  assert.equal(items.length, 2, 'a bare "2." under a list is an empty item');
  assert.deepEqual(items[1].content, []);
}
{
  const doc = readMarkdown('# Learn C#\n## Done ##');
  assert.deepEqual(byType(doc, 'heading').map((b) => inlineText(b.content)), ['Learn C#', 'Done'], 'closing #s only after a space');
  const h = byType(doc, 'heading')[0];
  h.content = [{ text: 'Use #' }];
  assert.equal(writeMarkdown(doc), '# Use \\#\n## Done ##', 'a heading ending in " #" is escaped');
}
{
  const doc = readMarkdown('#tag is not a heading\n2026. A year, not a list?');
  assert.equal(doc.blocks[0].type, 'paragraph');
}
{
  const doc = readMarkdown('Code\n```js\n- not a list\n```\nafter');
  assert.deepEqual(doc.blocks.map((b) => b.type), ['paragraph', 'code', 'paragraph']);
  const code = byType(doc, 'code')[0];
  assert.equal(code.lang, 'js');
  assert.equal(code.text, '- not a list');
}

// 7. Tables (GFM pipes): header, alignment, rows, formatting in cells.
{
  const doc = readMarkdown(RICH_SAMPLES[0].text);
  const [table] = byType(doc, 'table');
  assert.ok(table, 'the ChatGPT table is a table');
  assert.deepEqual(table.align, [null, 'right', 'right', null]);
  assert.equal(table.rows.length, 8, 'header + 7 rows');
  assert.deepEqual(table.rows[0].map(inlineText), ['Dates', 'Nights', 'Arrive before CNY', 'Fare we found']);
  assert.deepEqual(table.rows[1][3], [{ text: 'RM601', marks: ['bold'] }, { text: ' AirAsia, 5:30 pm return' }]);
  // Edit a cell: the table is rewritten, and reads back the same.
  table.rows[1][1] = [{ text: '9' }];
  const out = writeMarkdown(doc);
  assert.ok(out.startsWith('Fares\n| Dates | Nights | Arrive before CNY | Fare we found |\n| --- | ---: | ---: | --- |\n| Feb 3–9 | 9 |'), out);
  assert.deepEqual(meaning(readMarkdown(out)), meaning(doc));
}
{
  const doc = readMarkdown('| a | b |\n| :-: | :-- |\n| x \\| y | one<br>two |');
  const [table] = byType(doc, 'table');
  assert.deepEqual(table.align, ['center', 'left']);
  assert.equal(inlineText(table.rows[1][0]), 'x | y');
  assert.equal(inlineText(table.rows[1][1]), 'one\ntwo', '<br> is a line break in a cell');
}
{
  const doc = readMarkdown('a | b\nnot a delimiter row');
  assert.equal(byType(doc, 'table').length, 0, 'pipes alone do not make a table');
}

// 8. Inline formatting.
{
  const runs = readInline('**bold** and *italic* and ==hi== and ~~gone~~ and <u>under</u> and `c *d*` and [a link](https://example.com)');
  const at = (text: string): Run | undefined => runs.find((r) => r.text === text);
  assert.deepEqual(at('bold')?.marks, ['bold']);
  assert.deepEqual(at('italic')?.marks, ['italic']);
  assert.deepEqual(at('hi')?.marks, ['highlight']);
  assert.deepEqual(at('gone')?.marks, ['strike']);
  assert.deepEqual(at('under')?.marks, ['underline']);
  assert.deepEqual(at('c *d*')?.marks, ['code']);
  assert.equal(at('a link')?.href, 'https://example.com');
  assert.deepEqual(readInline('***both***'), [{ text: 'both', marks: ['bold', 'italic'] }]);
  assert.deepEqual(readInline('__bold__ _it_'), [{ text: 'bold', marks: ['bold'] }, { text: ' ' }, { text: 'it', marks: ['italic'] }]);
}
{
  // Text that only looks like formatting stays as typed.
  for (const t of ['5 * 3 * 2 = 30', 'snake_case_name', '**not closed', 'a == b', '~single~', 'price: 3*4']) {
    assert.deepEqual(readInline(t), [{ text: t }], t);
  }
  assert.deepEqual(readInline('\\*not italic\\*'), [{ text: '*not italic*' }]);
}
{
  // Written back: as plain as it can be, escaped only where needed.
  assert.equal(writeInline([{ text: '5 * 3 * 2' }]), '5 * 3 * 2');
  assert.equal(writeInline([{ text: 'snake_case' }]), 'snake_case');
  assert.equal(writeInline([{ text: '*not italic*' }]), '\\*not italic\\*');
  assert.equal(writeInline([{ text: 'a ' }, { text: 'b', marks: ['bold', 'italic'] }]), 'a ***b***');
  assert.equal(writeInline([{ text: 'x ', marks: ['bold'] }, { text: 'y' }]), '**x** y', 'spaces go outside the markers');
  assert.equal(writeInline([{ text: 'go', href: 'https://a.b/c' }]), '[go](https://a.b/c)');
  for (const runs of [
    [{ text: 'a', marks: ['bold'] }, { text: 'b', marks: ['bold', 'italic'] }, { text: 'c', marks: ['italic'] }],
    [{ text: 'f(x)', marks: ['bold'] }, { text: 'y' }],
    [{ text: 'tick`s', marks: ['code'] }],
    [{ text: '==' }, { text: 'x', marks: ['highlight'] }],
  ] as Run[][]) {
    assert.deepEqual(readInline(writeInline(runs)), runs, writeInline(runs));
  }
}
{
  assert.equal(writeInline(readInline('*a **b** c*')), '*a **b** c*', 'nested marks stay nested');
  // Many random runs (with the characters that mean something in Markdown): written and read again, every
  // character that is not a space keeps its formatting and link.
  let seed = 7;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const chars = ['a', 'b', ' ', '*', '_', '=', '~', '`', '[', ']', '(', ')', '<', '>', '\\', '|', '#', '1', '.', '!'];
  const marks: Mark[] = ['bold', 'italic', 'strike', 'highlight', 'underline', 'code'];
  const perChar = (runs: Run[]): string[] => runs.flatMap((r) => [...r.text].map((ch) => (/\s/.test(ch) ? ch : `${ch}${(r.marks ?? []).join()}${r.href ?? ''}`)));
  for (let n = 0; n < 1500; n++) {
    const runs: Run[] = [];
    for (let k = 1 + rand(4); k > 0; k--) {
      let text = '';
      for (let c = 1 + rand(5); c > 0; c--) text += chars[rand(chars.length)];
      const ms = marks.filter(() => rand(4) === 0);
      runs.push({ text, ...(ms.length ? { marks: ms } : {}), ...(rand(6) === 0 ? { href: 'https://x.y/' + rand(3) } : {}) });
    }
    const out = writeInline(runs);
    assert.deepEqual(perChar(readInline(out)), perChar(runs), `${JSON.stringify(runs)} -> ${out}`);
  }
}
{
  // A paragraph that starts like a list or heading is escaped, so it stays a paragraph.
  for (const t of ['1. not a list', '# not a heading', '- not a bullet', 'a) not a letter', '```not a fence']) {
    const doc: MdDoc = { blocks: [{ type: 'paragraph', depth: 0, content: [{ text: t }] }] };
    const out = writeMarkdown(doc);
    assert.deepEqual(meaning(readMarkdown(out)), meaning(doc), `${t} -> ${out}`);
  }
}

// 10. Many random notes, written fresh and read again, mean the same.
{
  let seed = 3;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const chars = ['a', 'b', ' ', '*', '_', '=', '~', '`', '[', ']', '<', '\\', '|', '#', '1', '.', ')', '-', ':', '•'];
  const text = (): string => {
    let t = '';
    for (let c = 1 + rand(8); c > 0; c--) t += chars[rand(chars.length)];
    return t.trim() || 'x';
  };
  const runs = (): Run[] => [{ text: text() }, ...(rand(2) ? [{ text: text(), marks: ['bold'] as Mark[] }] : [])];
  const maybe = (): Run[] => (rand(8) === 0 ? [] : runs()); // items and headings may be empty
  const tidy = (r: Run[]): Run[] => readInline(writeInline(r)); // the edges of a run are trimmed when read
  for (let n = 0; n < 600; n++) {
    const blocks: Block[] = [];
    let depth = 0;
    for (let k = 1 + rand(8); k > 0; k--) {
      const kind = rand(7);
      const canNest = blocks.length > 0 && ['item', 'paragraph'].includes(blocks[blocks.length - 1].type);
      depth = canNest ? Math.min(depth + 1, rand(3)) : 0;
      const styles = ['bullet', 'bullet2', 'bullet3', 'num', 'alpha', 'roman'] as const;
      if (kind === 0) blocks.push({ type: 'heading', level: 1 + rand(3), content: maybe() });
      else if (kind === 1) blocks.push({ type: 'item', style: styles[rand(3)], depth, content: maybe() });
      else if (kind === 2) blocks.push({ type: 'item', style: styles[3 + rand(3)], depth, content: maybe() });
      else if (kind === 3) blocks.push({ type: 'item', style: 'bullet', depth, checked: rand(2) === 0, content: maybe() });
      else if (kind === 4) blocks.push({ type: 'table', align: ['left', null], rows: [[runs(), runs()], [runs(), [{ text: 'a\nb' }]]] });
      else if (kind === 5) blocks.push({ type: 'blank' });
      else blocks.push({ type: 'paragraph', depth: depth && blocks.length ? depth : 0, content: runs() });
      if (blocks[blocks.length - 1].type !== 'item' && blocks[blocks.length - 1].type !== 'paragraph') depth = 0;
    }
    for (const b of blocks) {
      if ('content' in b) b.content = tidy(b.content);
      if (b.type === 'table') b.rows = b.rows.map((r) => r.map(tidy));
    }
    const doc: MdDoc = { blocks };
    const out = writeMarkdown(doc);
    assert.deepEqual(meaning(readMarkdown(out)), meaning(doc), `random note ${n}:\n${out}`);
  }
}

// 11. Code review findings (PR 40): each failed before its fix.
const again = (blocks: Block[]): unknown => meaning(readMarkdown(writeMarkdown({ blocks })));
{
  // An empty to-do item keeps its box; an empty item that starts a list stays an item.
  for (const blocks of [
    [{ type: 'item', style: 'bullet', depth: 0, checked: false, content: [] }],
    [{ type: 'paragraph', depth: 0, content: [{ text: 'T' }] }, { type: 'item', style: 'bullet', depth: 0, content: [] }],
    [{ type: 'heading', level: 1, content: [{ text: 'H' }] }, { type: 'item', style: 'num', depth: 0, content: [] }],
    [{ type: 'heading', level: 2, content: [] }],
  ] as Block[][]) assert.deepEqual(again(blocks), meaning({ blocks }), JSON.stringify(blocks));
  assert.deepEqual(byType(readMarkdown('Todo\n- [ ]'), 'item')[0].checked, false, 'a box with nothing after it');
}
{
  // Nothing under a table turns into a row: not code with a pipe, not a line that moved up under it.
  const table: Block = { type: 'table', align: [null, null], rows: [[[{ text: 'a' }], [{ text: 'b' }]]] };
  for (const next of [
    { type: 'code', lang: '', text: 'a | b' },
    { type: 'item', style: 'bullet', depth: 0, content: [{ text: 'a|b', marks: ['code'] }] },
  ] as Block[]) {
    const out = writeMarkdown({ blocks: [table, next] });
    assert.deepEqual(meaning(readMarkdown(out)), meaning({ blocks: [table, next] }), out);
  }
  // A sized picture right under a table (the blank line between them deleted) still reads back as the picture.
  for (const pic of ['![[pic.png|300x200]]', '![[pic.png|300]]', '![[pic.png|alias|300x200]]']) {
    const withPic = readMarkdown(`| a | b |\n|---|---|\n| 1 | 2 |\n\n${pic}`);
    withPic.blocks.splice(1, 1);
    const again = readMarkdown(writeMarkdown(withPic));
    assert.deepEqual(again.blocks.map((b) => b.type), ['table', 'embed'], pic);
    assert.deepEqual(meaning(again), meaning(withPic), pic);
    assert.equal(writeMarkdown(readMarkdown(writeMarkdown(withPic))), writeMarkdown(withPic), `${pic} is stable`);
  }
  const doc = readMarkdown('| a | b |\n|---|---|\n| 1 | 2 |\n\nx | y');
  doc.blocks.splice(1, 1); // delete the blank line
  assert.deepEqual(readMarkdown(writeMarkdown(doc)).blocks.map((b) => b.type), ['table', 'paragraph']);
}
{
  // Lazy (1. 1. 1.) and skipped numbers are kept when another line is edited.
  for (const text of ['Title\n1. a\n1. b\n1. c', 'Title\n1. a\n3. b']) {
    const doc = readMarkdown(text);
    (doc.blocks[0] as Extract<Block, { type: 'paragraph' }>).content = [{ text: 'New' }];
    assert.equal(writeMarkdown(doc), text.replace('Title', 'New'), text);
  }
}
{
  // Word's second and third bullet levels survive a new item; letters go past z.
  const blocks: Block[] = [
    { type: 'item', style: 'bullet', depth: 0, content: [{ text: 'a' }] },
    { type: 'item', style: 'bullet2', depth: 1, content: [{ text: 'b' }] },
    { type: 'item', style: 'bullet3', depth: 2, content: [{ text: 'c' }] },
  ];
  assert.deepEqual(again(blocks), meaning({ blocks }));
  const letters: Block[] = Array.from({ length: 28 }, (_, i) => ({ type: 'item', style: 'alpha', depth: 0, content: [{ text: `x${i}` }] }) as Block);
  const out = writeMarkdown({ blocks: letters });
  assert.ok(out.endsWith('aa. x26\nab. x27'), out);
  assert.deepEqual(meaning(readMarkdown(out)), meaning({ blocks: letters }));
  assert.equal(readMarkdown('No. 5 is mine').blocks[0].type, 'paragraph', '"No." alone is not a letter list');
}
{
  // Link addresses with backslashes, brackets and > come back whole.
  for (const href of ['C:\\dir\\f', 'https://a.b/x>y(', 'https://a.b/(x)', 'a b']) {
    const runs: Run[] = [{ text: 'go', href }];
    assert.deepEqual(readInline(writeInline(runs)), runs, `${href} -> ${writeInline(runs)}`);
  }
}

// 9. Plain text (for "Text only" and search): markers go, list numbers stay.
assert.equal(plainText(readMarkdown('# Plan\n1. **Call** Sam\n\t- ==today==\n| a | b |\n| - | - |\n| 1 | 2 |')),
  'Plan\n1. Call Sam\n\t- today\na\tb\n1\t2');

// 10. An embed line (![[file|300x200]]) is a block of its own; an unedited one is written back as it was.
{
  const doc = readMarkdown('Trip\n![[a b.png|300x200]]\ntext ![[c.png]] here\n![[d.pdf#page=2]]');
  const embeds = byType(doc, 'embed');
  assert.equal(embeds.length, 2, 'only a line that is just the embed');
  assert.deepEqual(embeds.map((e) => [e.target, e.width, e.height]), [['a b.png', 300, 200], ['d.pdf#page=2', undefined, undefined]]);
  assert.equal(doc.blocks[2].type, 'paragraph', 'an embed inside a sentence stays text for now');
  assert.equal(writeMarkdown(doc), 'Trip\n![[a b.png|300x200]]\ntext ![[c.png]] here\n![[d.pdf#page=2]]');

  // Resizing rewrites that one line; the rest is kept.
  embeds[0].width = 150;
  embeds[0].height = 100;
  assert.equal(writeMarkdown(doc), 'Trip\n![[a b.png|150x100]]\ntext ![[c.png]] here\n![[d.pdf#page=2]]');

  // A new embed at the end, and one under a list item (its indent is its list's).
  const more = readMarkdown('- one\n- two');
  more.blocks.push({ type: 'embed', depth: 0, target: 'x.png', width: 80 });
  assert.equal(writeMarkdown(more), '- one\n- two\n![[x.png|80]]');
  const under = readMarkdown('- one\n\t- two');
  under.blocks.push({ type: 'embed', depth: 1, target: 'y.png' });
  assert.equal(writeMarkdown(under), '- one\n\t- two\n\t![[y.png]]');
}
{
  // An embed ends a numbered list at the margin like any other line, and has no list number.
  const nums = numberItems(readMarkdown('1. a\n![[x.png]]\n1. b').blocks);
  assert.deepEqual(nums.filter((n) => n !== null), [1, 1]);
  // Its own indent: under an item it does not end that list.
  assert.deepEqual(numberItems(readMarkdown('1. a\n\t![[x.png]]\n2. b').blocks).filter((n) => n !== null), [1, 2]);
  // Plain text (copy as text) shows the file name.
  assert.equal(plainText(readMarkdown('Trip\n![[Files/a b.png|300]]')), 'Trip\na b.png');
  assert.equal(plainText(readMarkdown('![[cat.png|my cat]]')), 'my cat');
}

// Links to a note: [[#^id|text]] (design 2026-12-14, docs/design/internal-links.md). The target travels in the run's href as wiki:...
{
  const ID = 'k3x9a7p2m5q8w1e4r6t0y2u3i4';
  assert.deepEqual(readInline(`see [[#^${ID}|Trip plan]] now`), [{ text: 'see ' }, { text: 'Trip plan', href: `wiki:#^${ID}` }, { text: ' now' }]);
  assert.deepEqual(readInline(`[[Trip.forma#^${ID}|Day 1]]`), [{ text: 'Day 1', href: `wiki:Trip.forma#^${ID}` }]);
  // No text after the bar: the target is what shows. A note of the vault is a link too.
  assert.deepEqual(readInline('[[Daily note]]'), [{ text: 'Daily note', href: 'wiki:Daily note' }]);
  assert.deepEqual(readInline('[[Daily note#Plans|plans]]'), [{ text: 'plans', href: 'wiki:Daily note#Plans' }]);
  // Not a link: an attachment, an unclosed pair, brackets inside, a line break inside, an empty one.
  assert.deepEqual(readInline('see ![[pic.png]] here'), [{ text: 'see ![[pic.png]] here' }]);
  assert.deepEqual(readInline('[[open'), [{ text: '[[open' }]);
  assert.deepEqual(readInline('[[a]b]]'), [{ text: '[[a]b]]' }]);
  assert.deepEqual(readInline('[[]]'), [{ text: '[[]]' }]);
  assert.deepEqual(readInline('[[ ]]'), [{ text: '[[ ]]' }]);
  // An ordinary link is still one, and a link may sit inside bold.
  assert.deepEqual(readInline('[a](https://x.y)'), [{ text: 'a', href: 'https://x.y' }]);
  assert.deepEqual(readInline(`**a [[#^${ID}|b]] c**`), [{ text: 'a ', marks: ['bold'] }, { text: 'b', marks: ['bold'], href: `wiki:#^${ID}` }, { text: ' c', marks: ['bold'] }]);
  // In a table cell the bar is written \| (the cell's own separator); it reads the same.
  assert.deepEqual(readInline(`[[#^${ID}\\|Trip]]`), [{ text: 'Trip', href: `wiki:#^${ID}` }]);

  // Written back the way it came, in text and in a table cell.
  for (const src of [`see [[#^${ID}|Trip plan]] now`, `[[Trip.forma#^${ID}|Day 1]]`, '[[Daily note]]', '[[Daily note#Plans|plans]]', `[[#^${ID}|a|b]]`, `[[#^${ID}|*a*]]`]) {
    assert.equal(writeInline(readInline(src)), src, `round trip: ${src}`);
  }
  assert.equal(writeInline([{ text: 'Trip', href: `wiki:#^${ID}` }], { cell: true }), `[[#^${ID}\\|Trip]]`);
  assert.deepEqual(readInline(writeInline([{ text: 'Trip', href: `wiki:#^${ID}` }], { cell: true })), [{ text: 'Trip', href: `wiki:#^${ID}` }]);
  // The text is plain: a mark on a link's text is not kept (the bar-and-brackets form has no room for it); the rest is.
  assert.equal(writeInline([{ text: 'x ', marks: ['bold'] }, { text: 'Trip', marks: ['bold'], href: `wiki:#^${ID}` }]), `**x** [[#^${ID}|Trip]]`);
  assert.equal(writeInline([{ text: 'a\nb', href: `wiki:#^${ID}` }]), `[[#^${ID}|a b]]`, 'a line break in a link text becomes a space');
  assert.equal(writeInline([{ text: 'a]]b', href: `wiki:#^${ID}` }]), `[[#^${ID}|a b]]`, 'brackets cannot be in the text');

  // A whole note with links comes back byte for byte, and an edit elsewhere leaves them be.
  const text = `Plan\n- see [[#^${ID}|Trip]]\n- see [[Daily note]]\n\n| a | b |\n| - | - |\n| [[#^${ID}\\|Trip]] | 2 |`;
  assert.equal(writeMarkdown(readMarkdown(text)), text, 'unchanged');
  const doc = readMarkdown(text);
  (doc.blocks[0] as Extract<Block, { type: 'paragraph' }>).content = [{ text: 'Plan B' }];
  assert.equal(writeMarkdown(doc), text.replace('Plan\n', 'Plan B\n'));
  assert.equal(plainText(readMarkdown(`see [[#^${ID}|Trip]]`)), 'see Trip');
}

console.log('note markdown ok');

// [[Name]](https://url) is one link to the address, text Name; a bare address is a link and is written back bare.
{
  assert.deepEqual(readInline('[[Learning in Public]](https://swyx.io/learn-in-public)（公开学习）'),
    [{ text: 'Learning in Public', href: 'https://swyx.io/learn-in-public' }, { text: '（公开学习）' }]);
  assert.deepEqual(readInline('[[Name|shown]](https://a.b/c)'), [{ text: 'shown', href: 'https://a.b/c' }]);
  assert.deepEqual(readInline('[[Daily note]] (not an address)'), [{ text: 'Daily note', href: 'wiki:Daily note' }, { text: ' (not an address)' }]);
  assert.deepEqual(readInline('see https://a.b/c_d_e, ok'), [{ text: 'see ' }, { text: 'https://a.b/c_d_e', href: 'https://a.b/c_d_e' }, { text: ', ok' }]);
  assert.deepEqual(readInline('(https://a.b/x)'), [{ text: '(' }, { text: 'https://a.b/x', href: 'https://a.b/x' }, { text: ')' }]);
  for (const t of ['see https://a.b/c_d_e, ok', '3. x', '[[Name]](https://a.b/c)', 'a [t](https://a.b) b']) {
    const again = readInline(writeInline(readInline(t)));
    assert.deepEqual(again, readInline(t), 'round trip ' + t);
  }
}
{
  assert.deepEqual(readInline('https://a.b/x'), [{ text: 'https://a.b/x', href: 'https://a.b/x' }]);
  assert.deepEqual(readInline('https://a.b/?q=_'), [{ text: 'https://a.b/?q=_', href: 'https://a.b/?q=_' }]);
}

// A line an earlier version saved with the words of [[Name]](url) as plain text around a link reads as one link again.
{
  const want = [{ text: 'Learning in Public', href: 'https://swyx.io/learn-in-public' }, { text: '（公开学习）' }];
  assert.deepEqual(readInline('\\[\\[Learning in Public\\]\\]([https://swyx.io/learn-in-public](https://swyx.io/learn-in-public))（公开学习）'), want);
  assert.deepEqual(readInline('[[Learning in Public]]([https://swyx.io/learn-in-public](https://swyx.io/learn-in-public))（公开学习）'), want);
  assert.deepEqual(readInline('\\[\\[Learning in Public\\]\\](https://swyx.io/learn-in-public)（公开学习）'), want);
  assert.deepEqual(readInline('\\[\\[a\\]\\] (not a link)'), [{ text: '[[a]] (not a link)' }]);
}
{
  const plain = readInline('[[Docs]]([read more](https://example.com))');
  assert.equal(plain[0].href, 'wiki:Docs', 'other words in the link: not an old paste, the words stay');
  assert.ok(!readInline('[[ ]](https://u)').some((r) => r.href !== undefined && r.text.trim() === ''), 'no invisible link');
}
