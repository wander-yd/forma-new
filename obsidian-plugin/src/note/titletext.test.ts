// A note turned into a map keeps its formatting (note editor PR 6, docs/design/note-editor.md): the text of every
// line goes back unchanged (Back to note), and a Node's title is drawn with its bold, italic, highlight, links and
// check box, without the symbols. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached } from '../xmind';
import { noteText, textToNote } from './index';
import { turnIntoMap, turnIntoNote } from '../paste';
import { checkOf, resizeTitlePictures, titlePictureCount, titlePieces, titlePictureEmbed, titleRuns, setTitlePicture } from './titletext';

// ---------------------------------------------------------------- note -> map -> note is the same text

/** The note turned into a map: its sheet, the Nodes it became and their ids. */
function toMap(text: string): { sheet: RawSheet; nodes: RawTopic[]; ids: string[] } {
  const note = textToNote(text);
  note.position = { x: 0, y: 0 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  const sheet = { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
  const ids = turnIntoMap(sheet, note.id);
  return { sheet, nodes: (root.children!.detached as RawTopic[]).slice(), ids };
}

/** The note turned into a map (changed there by [edit]), then back: the text of the note box that comes out. */
function roundTrip(text: string, edit?: (nodes: RawTopic[]) => void): string {
  const { sheet, nodes, ids } = toMap(text);
  edit?.(nodes);
  turnIntoNote(sheet, ids);
  return noteText((sheet.rootTopic.children!.detached as RawTopic[])[0]);
}

const SAMPLES: Record<string, string> = {
  inline: '# Plan\n- **Buy** milk\n- *later* eggs\n- ==hot== ~~old~~ <u>u</u> `code`\n- [link](http://x.com) and [[Note|alias]]',
  checks: '# Todo\n- [ ] open task\n- [x] done task\n- plain',
  headings: '## Two\ntext\n# One\n- x\n### Three\n- y',
  table: '# Trip\n- Dates\n| <!--w:120-->a | b |\n|---|---|\n| <!--bg:yellow-->1 | 2 |\n- After',
  pictures: '# P\n- Photo\n![[a.png]]\n- next',
  code: '# C\n- run\n```ts\n# not heading\n- not item\n```\n- after',
  links: '# L\n- see [[#^abc123|the plan]]\n- [[Other note]]',
  nested: '1. **Bold item**\n   - *sub* item\n   - [ ] todo\n   - [x] done\n2. second',
  escaped: '# E\n- 1 \\* 2 \\* 3\n- a_b_c',
  chinese: '# 计划\n- **买**牛奶\n- [ ] 做饭',
  mixed: '# Doc\nintro paragraph with **bold**.\n\n- a\n\n| h1 | h2 |\n|----|----|\n| 1 | 2 |\n\nmore text',
};
for (const [name, text] of Object.entries(SAMPLES)) {
  assert.equal(roundTrip(text), text, `${name}: the note comes back as it was`);
}

// An edit in the map keeps its formatting marks and the line's marker.
{
  const text = '# Plan\n- [x] **Buy** milk\n- eggs';
  const back = roundTrip(text, (nodes) => {
    const kids = attached(nodes[0]);
    kids[0].title = '**Buy** oat milk';
    kids[1].title = 'eggs and *bacon*';
  });
  assert.equal(back, '# Plan\n- [x] **Buy** oat milk\n- eggs and *bacon*', 'a title edited in the map is written back with its marker and check box');
}

// ---------------------------------------------------------------- what a Node title draws

// Nothing to draw: plain text stays on the old path.
for (const plain of ['Hello', '', 'a < b', 'x_y_z', '2 * 3', '| a | b |']) assert.equal(titleRuns(plain), null, `"${plain}" is drawn as it is`);

assert.deepEqual(titleRuns('**Buy** milk'), [{ text: 'Buy', marks: ['bold'] }, { text: ' milk' }]);
assert.deepEqual(titleRuns('*a* ==b== ~~c~~ <u>d</u> `e`')!.map((r) => r.marks?.[0] ?? '-'), ['italic', '-', 'highlight', '-', 'strike', '-', 'underline', '-', 'code']);
assert.deepEqual(titleRuns('see [the plan](http://x.com)'), [{ text: 'see ' }, { text: 'the plan', href: 'http://x.com' }], 'a link shows its words');
assert.deepEqual(titleRuns('[[#^id1|the plan]] and [[Other]]')!.map((r) => r.text), ['the plan', ' and ', 'Other'], 'a link to a note shows its words');
assert.deepEqual(titleRuns('1 \\* 2'), [{ text: '1 * 2' }], 'an escaped sign shows without its backslash');
assert.deepEqual(titleRuns('**bold *both* b**')!.map((r) => r.marks), [['bold'], ['bold', 'italic'], ['bold']]);

// The check box comes from the line the Node was read from.
{
  const [open, done, none] = toMap(SAMPLES.checks).nodes.flatMap((n) => attached(n));
  assert.deepEqual([checkOf(open), checkOf(done), checkOf(none)], ['open', 'done', undefined]);
  assert.equal(checkOf({ id: 'x', title: '[ ] typed in the map' }), undefined, 'a Node made in the map has none');
}

// ---------------------------------------------------------------- pictures in a title

{
  assert.equal(titlePieces('plain words'), null, 'no picture: drawn as before');
  assert.equal(titlePieces('see ![[note.md]]'), null, 'a note embed stays text');
  assert.equal(titlePieces('| a | ![[p.png]] |'), null, 'a row of a table is no inline text');
  assert.deepEqual(titlePieces('node![[Pasted image 1.png|300x90]]'), [
    { text: 'node' }, { picture: { target: 'Pasted image 1.png', width: 300, height: 90 } },
  ], 'words, then the picture, in order');
  assert.deepEqual(titlePieces('![[a.png]]'), [{ picture: { target: 'a.png' } }], 'only a picture');
  assert.deepEqual(titlePieces('x ![[a.png|40]] y ![[b.jpg]]'), [
    { text: 'x ' }, { picture: { target: 'a.png', width: 40 } }, { text: ' y ' }, { picture: { target: 'b.jpg' } },
  ]);
  assert.deepEqual(titlePieces('a ![[n.md]] b ![[p.png]]'), [{ text: 'a ![[n.md]] b ' }, { picture: { target: 'p.png' } }], 'a note embed between stays in the words');
}

// A line with words and a picture becomes a Node whose title keeps the picture (it is drawn as one: titlehtml.ts).
{
  const { nodes } = toMap('# Plan\n- see ![[a.png|40x20]] here\n- plain');
  const all: string[] = [];
  const walk = (t: RawTopic): void => { all.push(t.title ?? ''); attached(t).forEach(walk); };
  nodes.forEach(walk);
  assert.ok(all.includes('see ![[a.png|40x20]] here'), `the title keeps its picture (${JSON.stringify(all)})`);
  assert.ok(titlePieces('see ![[a.png|40x20]] here')!.some((p) => 'picture' in p));
}

// A picture in a title is written at a new size (resizing it on the map): only its size changes.
{
  assert.equal(titlePictureCount('a ![[a.png]] b ![[n.md]] ![[b.jpg|40]]\n| ![[c.png]] |\n![[d.png|9x9]]'), 3, 'counted in the order the layout draws them: notes and table rows are no pictures');
  const sz = (...a: [number, number, number][]): Map<number, { w: number; h: number }> => new Map(a.map(([n, w, h]) => [n, { w, h }]));
  assert.equal(resizeTitlePictures('node![[a.png|300x90]]', sz([0, 150, 45])), 'node![[a.png|150x45]]', 'the size in the line changes');
  assert.equal(resizeTitlePictures('![[a.png]]', sz([0, 200, 100])), '![[a.png|200x100]]', 'a line with no size gets one');
  assert.equal(resizeTitlePictures('![[a.png|40]]', sz([0, 80, 60])), '![[a.png|80x60]]', 'a width alone becomes both');
  assert.equal(resizeTitlePictures('x ![[a.png|alias|40x20]] y', sz([0, 80, 40])), 'x ![[a.png|alias|80x40]] y', 'an alias stays');
  assert.equal(resizeTitlePictures('a ![[a.png|10x10]] b ![[n.md]] ![[b.jpg|40x40]]\nlast ![[c.png|5x5]]', sz([1, 80, 80], [2, 7, 7])),
    'a ![[a.png|10x10]] b ![[n.md]] ![[b.jpg|80x80]]\nlast ![[c.png|7x7]]', 'only the numbered pictures change, across lines, with the words and notes as they were');
  assert.equal(resizeTitlePictures('| ![[a.png]] |', sz([0, 9, 9])), '| ![[a.png]] |', 'a table row is left alone');
  const same = 'x ![[a.png|10x10]]';
  assert.equal(resizeTitlePictures(same, new Map()), same, 'no sizes: the same title');
  assert.deepEqual(titlePieces(resizeTitlePictures('x ![[a.png|10x10]]', sz([0, 30, 20]))), [{ text: 'x ' }, { picture: { target: 'a.png', width: 30, height: 20 } }], 'it reads back as the new size');
}

// A picture in a title is cut, or taken out, from its buttons (picture tools P5).
{
  const title = 'a ![[a.png|10x10]] b ![[n.md]]\n![[b.png|40x20]]\nlast';
  assert.equal(titlePictureEmbed(title, 0)!.target, 'a.png');
  assert.equal(titlePictureEmbed(title, 1)!.target, 'b.png', 'a note link is no picture and is not counted');
  assert.equal(titlePictureEmbed(title, 2), null);
  const cut = setTitlePicture(title, 1, { ...titlePictureEmbed(title, 1)!, crop: { l: 0.5, t: 0, r: 0, b: 0 } });
  assert.equal(cut, 'a ![[a.png|10x10]] b ![[n.md]]\n![[b.png|40x20]]<!--crop:0.5,0,0,0-->\nlast', 'only that picture\'s line says it');
  assert.deepEqual(titlePictureEmbed(cut, 1)!.crop, { l: 0.5, t: 0, r: 0, b: 0 }, 'and it reads back');
  assert.equal(setTitlePicture(cut, 1, { ...titlePictureEmbed(cut, 1)!, crop: undefined }), title, 'the whole picture again: as it was');
  assert.equal(setTitlePicture(title, 0, null), 'a b ![[n.md]]\n![[b.png|40x20]]\nlast', 'taken out, one space is left');
  assert.equal(setTitlePicture(title, 1, null), 'a ![[a.png|10x10]] b ![[n.md]]\nlast', 'a line it was alone on goes');
  assert.equal(setTitlePicture('![[a.png]]', 0, null), '');
  assert.equal(setTitlePicture('words ![[a.png]]', 0, null), 'words', 'no space is left at the end');
  assert.equal(setTitlePicture('![[a.png]] words', 0, null), 'words', '…or at the start');
  assert.equal(setTitlePicture(title, 5, null), title, 'no such picture: nothing changes');
}
