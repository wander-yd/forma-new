import assert from 'node:assert/strict';
import { type RawTopic, attached, findTopic } from '../xmind';
import { noteOf, noteText } from '../note';
import { lanes, moveCard, addCard, writeCard } from './cards';
import { rolledStatus, statusOf, taskOf } from './model';

const root: RawTopic = { id: 'root', children: {
  detached: [{ id: 'floating', title: 'Not a card' }],
  attached: [
    { id: 'work', title: 'Work', children: { attached: [
      { id: 'p', title: 'Paper', branch: 'folded', children: { attached: [
        { id: 'a', title: 'Read', markers: [{ markerId: 'priority-2' }], formaTask: { week: '2026-W50', extra: true } },
        { id: 'b', title: 'Write' },
      ] } },
      { id: 'hide', formaTask: { hidden: true } },
      { id: 'c', title: 'Review' },
    ] } },
    { id: 'home', title: 'Home' },
  ],
} };
const ids = () => lanes(root)[0].columns.backlog.map(c => c.topic.id);
const original = JSON.stringify(root);
assert.deepEqual(ids(), ['a', 'b', 'c']);
assert.deepEqual(lanes(root).map(l => l.area.id), ['work', 'home']);
assert.equal(lanes(root)[0].columns.backlog[0].path, 'Paper');
assert.equal(lanes(root)[1].columns.backlog.length, 0);
assert.equal(JSON.stringify(root), original, 'opening a board writes nothing');
assert.equal(moveCard(root, 'work', 'home', 'done', null), null);
assert.equal(moveCard(root, 'b', 'work', 'backlog', 'c'), null, 'same slot');
assert.equal(moveCard(root, 'b', 'missing', 'done', null), null);
assert.equal(JSON.stringify(root), original);
const a = findTopic(root, 'a')!;
const paper = findTopic(root, 'p')!;
const b = findTopic(root, 'b')!;
const c = findTopic(root, 'c')!;
assert.equal(moveCard(root, 'c', 'work', 'backlog', 'b'), 'c');
assert.deepEqual(ids(), ['a', 'c', 'b']);
assert.deepEqual(attached(paper), [a, b]);
assert.equal(b.formaTask, undefined);
assert.equal(taskOf(a).rank, undefined);
assert.equal(moveCard(root, 'a', 'work', 'done', null), 'a');
assert.deepEqual(attached(paper), [a, b]);
assert.equal(rolledStatus(paper), 'wip');
assert.ok(taskOf(a).done);
assert.equal(moveCard(root, 'a', 'home', 'wip', null), 'a');
assert.equal(taskOf(a).done, undefined);
assert.equal(taskOf(a).extra, true);
assert.deepEqual(a.markers, [{ markerId: 'priority-2' }]);
assert.equal(attached(findTopic(root, 'home')!)[0], a);
assert.equal(rolledStatus(paper), 'backlog');
assert.equal(addCard(root, 'home', 'backlog', '   '), null);
const id = addCard(root, 'home', 'done', 'Send\n- letter')!;
const added = findTopic(root, id)!;
assert.equal(statusOf(added), 'done');
assert.equal(noteText(added), 'Send\n- letter');
assert.equal(writeCard(root, id, 'Post\n\n1. first\n2. second'), id);
assert.equal(noteText(added), 'Post\n\n1. first\n2. second');
assert.equal(added.formaNote, undefined, 'editing an attached topic never turns it into a floating note');
{ // The note of a card that shows an .md is written as that file has it; one that was not touched stays as it is.
  const t: RawTopic = { id: 'w', title: 'W', notes: { plain: { content: 'old' } } }, top: RawTopic = { id: 'top', title: '', children: { attached: [t] } };
  const shown = { note: 'OLD\nmore', back: (note: string) => `<${note}>` };
  t.title = 'A\nB';
  writeCard(top, 'w', 'A2\nB\nOLD\nmore', shown);
  assert.deepEqual([t.title, noteOf(t)], ['A2\nB', 'old']);
  writeCard(top, 'w', 'A2\nB\nnew', shown);
  assert.deepEqual([t.title, noteOf(t)], ['A2\nB', '<new>']);
}
assert.equal(writeCard(root, id, ''), null, 'empty edits do not erase existing cards');
assert.equal(added.title, 'Post');
// Duplicates may inherit their original rank. An insertion between them must still work.
b.formaTask = { rank: 'V' };
c.formaTask = { rank: 'V' };
const d = addCard(root, 'work', 'backlog', 'Check')!;
assert.equal(moveCard(root, d, 'work', 'backlog', 'c'), d);
assert.deepEqual(ids(), ['b', d, 'c']);

// Renaming a card must preserve XMind's original rich copy, even with no plain fallback.
for (const notes of [
  { plain: { content: 'body' }, realHTML: { content: '<b>body</b>' } },
  { realHTML: { content: '<i>only HTML</i>' } },
  { plain: { content: 'a\r\nb' }, realHTML: { content: '<b>a</b><br>b' } },
]) {
  const original = structuredClone(notes);
  const leaf: RawTopic = { id: 'leaf', title: 'Old', notes };
  const tree: RawTopic = { id: 'root', children: { attached: [leaf] } };
  const text = noteText(leaf).replace('Old', 'New');
  writeCard(tree, 'leaf', text);
  assert.equal(leaf.title, 'New');
  assert.deepEqual(leaf.notes, original, 'renaming preserves untouched rich notes');
}

// A title with several lines stays the title: editing must not move its later lines into the note.
{
  const make = (): [RawTopic, RawTopic] => {
    const leaf: RawTopic = { id: 'leaf', title: 'Line one\nLine two', notes: { plain: { content: 'Body' } } };
    return [{ id: 'root', children: { attached: [leaf] } }, leaf];
  };
  let [tree, leaf] = make();
  assert.equal(noteText(leaf), 'Line one\nLine two\nBody');
  writeCard(tree, 'leaf', 'Line one\nLine two\nBody changed');
  assert.equal(leaf.title, 'Line one\nLine two', 'editing the note keeps both title lines');
  assert.equal(noteOf(leaf), 'Body changed');
  [tree, leaf] = make();
  writeCard(tree, 'leaf', 'Line 1\nLine two\nBody');
  assert.equal(leaf.title, 'Line 1\nLine two', 'editing the title keeps its second line in the title');
  assert.equal(noteOf(leaf), 'Body');
  [tree, leaf] = make();
  writeCard(tree, 'leaf', 'Line one\nLine two\nExtra\nBody');
  assert.equal(leaf.title, 'Line one\nLine two', 'a line typed above the note is the note: the title does not grow');
  assert.equal(noteOf(leaf), 'Extra\nBody');
  [tree, leaf] = make();
  writeCard(tree, 'leaf', 'Line one\nBody 2');
  assert.equal(leaf.title, 'Line one', 'a title line removed and the note changed: the note text is not dropped');
  assert.equal(noteOf(leaf), 'Body 2');
  const echo: RawTopic = { id: 'echo', title: 'A\nB', notes: { plain: { content: 'B' } } };
  writeCard({ id: 'root', children: { attached: [echo] } }, 'echo', 'A\nB');
  assert.equal(echo.title, 'A\nB', 'a note that repeats the last title line can be deleted');
  assert.equal(noteOf(echo), '');
  [tree, leaf] = make();
  writeCard(tree, 'leaf', 'New one\nNew two\nNew body');
  assert.equal(leaf.title, 'New one\nNew two', 'everything rewritten: the title keeps its number of lines');
  assert.equal(noteOf(leaf), 'New body');
  const bare: RawTopic = { id: 'bare', title: 'One\nTwo' };
  writeCard({ id: 'root', children: { attached: [bare] } }, 'bare', 'One\nTwo\nA note');
  assert.equal(bare.title, 'One\nTwo');
  assert.equal(noteOf(bare), 'A note', 'a line typed below a title of several lines is the note');
  assert.equal('formaNote' in bare, false, 'and the card does not become a note box');
}

// Removing an unrelated earlier leaf must not undo a manual drop in the source lane.
const ordered: RawTopic = { id: 'root', children: { attached: [
  { id: 'src', children: { attached: ['a','b','c','d'].map(id => ({ id })) } },
  { id: 'dst' },
] } };
const order = () => lanes(ordered)[0].columns.backlog.map(c => c.topic.id);
moveCard(ordered, 'd', 'src', 'backlog', 'b');
assert.deepEqual(order(), ['a', 'd', 'b', 'c']);
moveCard(ordered, 'a', 'dst', 'done', null);
assert.deepEqual(order(), ['d', 'b', 'c'], 'moving a different card out keeps the manual order');
console.log('ok - board projection, movement, rank and card text');

// A file board always uses the first level as areas, including empty ones.
// Hidden and manually ranked leaves still occupy slots in the fallback ordering.
{
  const tree: RawTopic = { id: 'file', children: { attached: [
    { id: 'empty', formaTask: { status: 'done' } },
    { id: 'area', children: { attached: [
      { id: 'group', title: 'Project', branch: 'folded', children: { attached: [
        { id: 'nested', title: 'Stage', children: { attached: [
          { id: 'hidden', formaTask: { hidden: true } },
          { id: 'last', formaTask: { rank: 'z' } },
          { id: 'default', formaTask: { rank: 'bad0' } },
        ] } },
      ] } },
      { id: 'first', formaTask: { rank: 'A' } },
      { id: 'busy', formaTask: { status: 'wip' } },
      { id: 'finished', formaTask: { status: 'done' } },
    ], detached: [{ id: 'outside' }] } },
  ] } };
  const snapshot = structuredClone(tree);
  const [empty, area] = lanes(tree);
  assert.deepEqual(empty.columns, { backlog: [], wip: [], done: [] });
  assert.deepEqual(area.columns.backlog.map(c => [c.topic.id, c.path, c.rank]), [
    ['first', '', 'A'], ['default', 'Project › Stage', 'V00000003V'], ['last', 'Project › Stage', 'z'],
  ]);
  assert.deepEqual(area.columns.wip.map(c => c.topic.id), ['busy']);
  assert.deepEqual(area.columns.done.map(c => c.topic.id), ['finished']);
  assert.deepEqual(tree, snapshot);
}
// A Node made from a note (Turn into one node) keeps all its lines in the title, also after its card is edited: a line
// added there must not become a note (it would be drawn as plain symbols again, with the note icon).
{
  const made = { id: 'made', title: '# Shopping\n- milk', formaNote: false };
  const tree: RawTopic = { id: 'root', children: { attached: [{ id: 'area', children: { attached: [made] } }] } };
  writeCard(tree, 'made', '# Shopping\n- milk\n- eggs\n');
  const t = findTopic(tree, 'made')!;
  assert.deepEqual([t.title, noteOf(t)], ['# Shopping\n- milk\n- eggs', '']);
}
