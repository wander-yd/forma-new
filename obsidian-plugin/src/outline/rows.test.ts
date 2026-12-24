// The rows of the Forma outline (src/outline/rows.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { BRANCH_COLOURS } from '../core/colours';
import { setNoteText } from '../note/model';
import { KANBAN_KEY } from '../board/display';
import { SPRINT_BOX_KEY } from '../sprintboxkey';
import { FILE_KEY } from '../filekey';
import { FLOATING_ID } from '../floating';
import { DEFAULT_OPEN_DEPTH, ancestorsOf, outlineRows, parseFolds, pruneFolds, rowIndex, scrollFor, setOpen, showRow, serializeFolds, windowOf } from './rows';

const t = (id: string, kids: RawTopic[] = [], over: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}), ...over });
const build = (): RawTopic => {
  const root = t('root', [
    t('work', [t('a', [t('a1', [t('a1x')]), t('a2')]), t('b'), t('c', [t('c1')])]),
    t('home', [t('h1'), t('h2')]),
    t('lone'),
  ]);
  const note = t('note', [], { position: { x: 0, y: 300 } });
  setNoteText(note, '# Packing list\nsocks');
  root.children!.detached = [note, t('fl', [t('fl1')], { position: { x: 0, y: 600 } })];
  return root;
};
const ids = (rows: { id: string }[]): string[] => rows.map((r) => r.id);

// Default: the central Node and the main branches are open, so rows show down to level 2; deeper ones are folded.
assert.equal(DEFAULT_OPEN_DEPTH, 2);
{
  const rows = outlineRows(build(), {}, '');
  assert.deepEqual(ids(rows), [FLOATING_ID, 'note', 'fl', 'fl1', 'root', 'work', 'a', 'b', 'c', 'home', 'h1', 'h2', 'lone'], 'down to level 2; the floating ones as the first group');
  const by = (id: string) => rows.find((r) => r.id === id)!;
  assert.deepEqual([by('root').depth, by('work').depth, by('a').depth, by(FLOATING_ID).depth, by('note').depth], [0, 1, 2, 0, 1]);
  assert.deepEqual([by(FLOATING_ID).hasChildren, by(FLOATING_ID).open], [true, true], 'the group is open to start with and can be closed');
  assert.deepEqual([by('a').hasChildren, by('a').open, by('b').hasChildren, by('work').open], [true, false, false, true]);
  assert.deepEqual([by('note').kind, by(FLOATING_ID).kind, by('work').kind], ['note', 'group', 'node']);
  assert.equal(by('note').label, 'Packing list', 'a note box is named by its first line with words');
  assert.equal(by('fl').hasChildren, true);
  assert.equal(by('fl').open, true, 'a floating Node is at level 1, like a main branch: open');
}

// What is in a free frame is listed under the frame's row (B5), and a search or a jump opens that row on the way.
{
  const root = build(), frame = t('box', [], { position: { x: 0, y: 200 }, formaFrame: { width: 600, height: 600, color: 2 } });
  (root.children!.detached as RawTopic[]).unshift(frame);
  const homes = new Map([['note', 'box'], ['fl', 'box']]);
  const rows = outlineRows(root, {}, '', '', homes), by = (id: string) => rows.find((r) => r.id === id)!;
  assert.deepEqual(ids(rows).slice(0, 5), [FLOATING_ID, 'box', 'note', 'fl', 'root'], 'the frame, then what is in it, one level deeper');
  assert.deepEqual([by('box').depth, by('note').depth, by('box').hasChildren, by('box').branch], [1, 2, true, 2]);
  assert.deepEqual(ids(outlineRows(root, { box: false }, '', '', homes)).slice(0, 3), [FLOATING_ID, 'box', 'root'], 'its row closes like any other');
  assert.deepEqual(ancestorsOf(root, 'fl1', homes), ['box', 'fl']);
  assert.deepEqual(ids(outlineRows(root, showRow(root, { box: false }, 'note', homes), '', '', homes)).includes('note'), true);
  assert.deepEqual(ids(outlineRows(root, {}, 'packing', '', homes)), [FLOATING_ID, 'box', 'note'], 'a filter keeps the frame above what it found');
}

// A map with no floating things has no group row.
{ const r = build(); r.children!.detached = []; assert.ok(!ids(outlineRows(r, {}, '')).includes(FLOATING_ID)); }

// The Floating group: at the top, collapsible with a fold of its own, its objects in map order, each kind with its own row kind.
{
  const float = (id: string, x: number | null, y: number | null, over: Partial<RawTopic> = {}): RawTopic => t(id, [], { ...(x === null || y === null ? {} : { position: { x, y } }), ...over });
  const root = t('root', [t('work', [t('w1')])]);
  const board = float('board', 40, 100, { [KANBAN_KEY]: { open: true } });
  const sprint = float('sprint', 400, 100, { title: 'Sprint 7', [SPRINT_BOX_KEY]: { sprint: 's7' } });
  const pic = float('pic', 0, 100, { title: '![[Attachments/holiday photo.png|300x200]]', [FILE_KEY]: { name: 'x' } });
  const lower = float('lower', 10, 500, { title: 'Lower node' });
  const unplaced = float('unplaced', null, null, { title: 'No position' });
  const top = float('top', 700, 20, { title: 'Top right' });
  const same = float('same', 20, 100, { title: 'Same height, between' });
  const note = float('anote', 900, 300);
  setNoteText(note, 'A floating note');
  root.children!.detached = [lower, unplaced, sprint, board, top, pic, same, note];
  const rows = outlineRows(root, {}, '');
  assert.deepEqual(ids(rows).slice(0, 10), [FLOATING_ID, 'top', 'pic', 'same', 'board', 'sprint', 'anote', 'lower', 'unplaced', 'root'], 'top to bottom, then left to right; one with no position last; then the central Node');
  const by = (id: string) => rows.find((r) => r.id === id)!;
  assert.deepEqual(['top', 'pic', 'board', 'sprint', 'anote'].map((id) => by(id).kind), ['node', 'picture', 'board', 'sprint', 'note'], 'each kind of object has its own row kind');
  assert.equal(by('pic').label, 'holiday photo.png', 'a picture shows its file name, not the folder');
  assert.equal(by('sprint').label, 'Sprint 7');
  assert.equal(by('board').label, 'board');
  // The group closed: its objects are not listed (and a filter ignores the fold).
  assert.deepEqual(ids(outlineRows(root, { [FLOATING_ID]: false }, '')), [FLOATING_ID, 'root', 'work', 'w1'], 'a closed group lists none of them');
  assert.deepEqual([outlineRows(root, { [FLOATING_ID]: false }, '')[0].open, outlineRows(root, { [FLOATING_ID]: false }, '')[0].hasChildren], [false, true]);
  assert.deepEqual(ids(outlineRows(root, { [FLOATING_ID]: false }, 'lower')), [FLOATING_ID, 'lower'], 'a filter shows its matches in a closed group');
  // The group's own fold is kept like any other, and a floating Node chosen on the map opens the group.
  assert.deepEqual(pruneFolds(root, { [FLOATING_ID]: false, gone: true }), { [FLOATING_ID]: false }, 'the group\'s fold is not pruned while there are floating objects');
  const plain = t('root', [t('work')]);
  assert.deepEqual(pruneFolds(plain, { [FLOATING_ID]: false }), {}, 'with no floating objects it is');
  assert.deepEqual(showRow(root, { [FLOATING_ID]: false }, 'lower'), {}, 'the group opens (open is its default, so the override goes)');
  assert.deepEqual(showRow(root, { [FLOATING_ID]: false }, 'w1'), { [FLOATING_ID]: false }, 'a Node on a branch leaves it');
  assert.deepEqual(setOpen({}, FLOATING_ID, 0, false), { [FLOATING_ID]: false });
}

// A floating object's own saved colour (formaColour) is its dot; the Nodes under it have the same; none saved: no colour.
{
  const root = t('root', [t('work')]);
  root.children!.detached = [t('c', [t('c1')], { formaColour: 4, position: { x: 0, y: 0 } }), t('n', [], { position: { x: 0, y: 50 } }), t('bad', [], { formaColour: -3, position: { x: 0, y: 60 } })];
  const rows = outlineRows(root, {}, '');
  assert.deepEqual(['c', 'c1', 'n', 'bad'].map((id) => rows.find((r) => r.id === id)!.branch), [4, 4, -1, -1]);
}

// Folds are the outline's own: an override opens or closes one Node; the file's own folds (branch: "folded") are not read.
{
  const root = build();
  root.children!.attached![0].branch = 'folded';
  assert.ok(ids(outlineRows(root, {}, '')).includes('a'), 'the file\'s own fold does not hide anything in the outline');
  assert.deepEqual(ids(outlineRows(build(), { a: true }, '')).slice(5, 10), ['work', 'a', 'a1', 'a2', 'b'], 'opened: its children show');
  assert.ok(!ids(outlineRows(build(), { work: false }, '')).includes('a'), 'closed: its children go');
  assert.ok(ids(outlineRows(build(), { work: false }, '')).includes('home'));
}

// The colour of a row is its main branch (the index among the branches, as the map colours them); the central Node and floating ones have none.
{
  const rows = outlineRows(build(), { a: true }, '');
  const by = (id: string) => rows.find((r) => r.id === id)!;
  assert.deepEqual(['root', 'work', 'a1', 'home', 'h2', 'lone', 'note', FLOATING_ID].map((id) => by(id).branch), [-1, 0, 0, 1, 1, 2, -1, -1]);
  const pinned = build();
  pinned.children!.attached![1].formaColour = 4;
  assert.equal(outlineRows(pinned, {}, '').find((r) => r.id === 'home')!.branch, 4, 'a branch that keeps a colour shows it');
  assert.equal(BRANCH_COLOURS.length >= 5, true);
}

// A Node with no words is named by its tags, else left empty (the panel shows "…").
{
  const root = t('root', [t('x', [], { title: '' }), t('y', [], { title: '', labels: ['urgent'] }), t('z', [], { title: 'first\nsecond' })]);
  const by = (id: string) => outlineRows(root, {}, '').find((r) => r.id === id)!;
  assert.equal(by('x').label, '');
  assert.equal(by('z').label, 'first', 'only the first line of a title');
  assert.equal(by('y').label, '#urgent');
}

// Filter: the Nodes whose words have the text (any case) and the Nodes above them; folds do not matter; the match is marked.
{
  const rows = outlineRows(build(), {}, 'A1');
  assert.deepEqual(ids(rows), ['root', 'work', 'a', 'a1', 'a1x'], 'the matches (a1 and a1x) and what is above them');
  assert.deepEqual(rows.find((r) => r.id === 'a1')!.marks, [[0, 2]]);
  assert.deepEqual(rows.find((r) => r.id === 'a')!.marks, [], 'a Node above a match is not marked');
  assert.deepEqual(ids(outlineRows(build(), { work: false }, 'a2')), ['root', 'work', 'a', 'a2'], 'a closed Node still shows its match');
  assert.deepEqual(ids(outlineRows(build(), {}, 'zzz')), []);
  assert.deepEqual(ids(outlineRows(build(), {}, '  ')), ids(outlineRows(build(), {}, '')), 'spaces only is no filter');
  assert.deepEqual(ids(outlineRows(build(), {}, 'fl1')), [FLOATING_ID, 'fl', 'fl1'], 'a floating match shows with its group');
  assert.equal(outlineRows(build(), {}, 'packing').find((r) => r.id === 'note')!.marks[0][0], 0, 'a note box is found by its line');
}

// A letter that changes length in lower case does not shift the mark.
{
  const root = t('root', [t('i', [], { title: 'İstanbul trip' }), t('d', [], { title: 'a.b (c)' })]);
  assert.deepEqual(outlineRows(root, {}, 'trip').find((r) => r.id === 'i')!.marks, [[9, 13]]);
  assert.deepEqual(outlineRows(root, {}, '.b (').find((r) => r.id === 'd')!.marks, [[1, 5]], 'the text is not a pattern');
}

// Where a Node is in the rows, and the Nodes that have to be open to see it.
assert.deepEqual(ancestorsOf(build(), 'a1x'), ['root', 'work', 'a', 'a1']);
assert.deepEqual(ancestorsOf(build(), 'fl1'), ['fl']);
assert.deepEqual(ancestorsOf(build(), 'note'), []);
assert.deepEqual(ancestorsOf(build(), 'nope'), []);
{
  const root = build();
  assert.equal(rowIndex(outlineRows(root, {}, ''), 'a1x'), -1, 'folded away');
  const folds = showRow(root, {}, 'a1x');
  assert.equal(rowIndex(outlineRows(root, folds, ''), 'a1x') > 0, true, 'opening what is above shows it');
  assert.deepEqual(showRow(root, {}, 'b'), {}, 'already in sight: nothing changes');
  assert.deepEqual(showRow(root, { work: false }, 'b'), {}, 'a closed parent is opened again (its own override goes: open is the default)');
}

// The overrides are kept small: one that equals the default is dropped; those of Nodes that are gone are pruned.
{
  const root = build();
  assert.deepEqual(setOpen({}, 'a', 2, true), { a: true });
  assert.deepEqual(setOpen({ a: true }, 'a', 2, false), {}, 'closed is the default at level 2');
  assert.deepEqual(setOpen({}, 'work', 1, true), {}, 'open is the default at level 1');
  assert.deepEqual(setOpen({}, 'work', 1, false), { work: false });
  assert.deepEqual(pruneFolds(root, { a: true, gone: true, work: false }), { a: true, work: false });
  const text = serializeFolds({ a: true, work: false });
  assert.deepEqual(parseFolds(text), { a: true, work: false });
  assert.deepEqual(parseFolds(null), {});
  assert.deepEqual(parseFolds('not json'), {});
  assert.deepEqual(parseFolds('[1,2]'), {});
  assert.deepEqual(parseFolds('{"a":true,"b":3,"c":"x"}'), { a: true }, 'anything that is not true or false is dropped');
}

// Many Nodes: rows are cheap (a few thousand in a blink).
{
  const big = t('root', Array.from({ length: 50 }, (_, i) => t(`m${i}`, Array.from({ length: 60 }, (_, j) => t(`m${i}-${j}`, [t(`m${i}-${j}-x`)])))));
  const start = Date.now();
  const rows = outlineRows(big, {}, '');
  assert.equal(rows.length, 1 + 50 + 50 * 60);
  assert.equal(outlineRows(big, {}, '-17-').length > 0, true);
  assert.ok(Date.now() - start < 1500, `6000 Nodes took ${Date.now() - start} ms`);
}

// The rows a long list needs drawn, and keeping a row in sight.
assert.deepEqual(windowOf(0, 100, 20, 1000, 3), { first: 0, last: 8 });
assert.deepEqual(windowOf(2000, 100, 20, 1000, 3), { first: 97, last: 108 });
assert.deepEqual(windowOf(0, 100, 20, 4, 3), { first: 0, last: 4 }, 'never past the last row');
assert.deepEqual(windowOf(99999, 100, 20, 4, 3), { first: 4, last: 4 }, 'scrolled past the end: nothing');
assert.deepEqual(windowOf(0, 100, 20, 0, 3), { first: 0, last: 0 });
assert.equal(scrollFor(200, 100, 20, 11), 200, 'in sight: no move');
assert.equal(scrollFor(200, 100, 20, 4), 80, 'above: its top at the top');
assert.equal(scrollFor(200, 100, 20, 30), 520, 'below: its bottom at the bottom');
assert.equal(scrollFor(0, 100, 20, 2), 0);

// PG3 (docs/design/page-space.md section 3, row 12): on a page the outline starts with the page's title, and what is on the
// page comes straight under it, top to bottom, with no Floating group and no central Node.
{
  const page = t('page', [], { title: 'Trip', formaPage: { created: '' } });
  const note = t('note', [], { position: { x: 400, y: 50 } });
  setNoteText(note, '# Packing list\nsocks');
  page.children = {
    detached: [
      t('plan', [t('p1', [t('p1x')]), t('p2')], { position: { x: 0, y: 300 } }),
      note,
      t('days', [t('d1')], { position: { x: 0, y: 100 } }),
    ],
  };
  const rows = outlineRows(page, {}, '');
  assert.deepEqual(ids(rows), ['page', 'note', 'days', 'd1', 'plan', 'p1', 'p2'], 'the title, then the things on the page top to bottom; no Floating group');
  const by = (id: string) => rows.find((r) => r.id === id)!;
  assert.deepEqual([by('page').kind, by('page').depth, by('page').label, by('page').hasChildren], ['page', 0, 'Trip', false], 'the title is a heading with nothing under it');
  assert.deepEqual([by('days').depth, by('d1').depth, by('note').kind, by('note').label], [1, 2, 'note', 'Packing list'], 'things on the page are one level under the title');
  assert.equal(by('p1').open, false, 'deeper ones are folded as before');
  assert.equal(rows.some((r) => r.kind === 'group'), false);
  // An empty title shows the file's name (what the page draws in grey).
  const blank = t('page', [], { title: '', formaPage: { created: '' }, children: page.children });
  assert.equal(outlineRows(blank, {}, '', 'Untitled 3')[0].label, 'Untitled 3');
  assert.equal(outlineRows(blank, {}, '')[0].label, '');
  // A filter keeps the title only when something under it matches (or it matches itself).
  assert.deepEqual(ids(outlineRows(page, {}, 'p1x')), ['page', 'plan', 'p1', 'p1x']);
  assert.deepEqual(ids(outlineRows(page, {}, 'trip')), ['page'], 'the title matches');
  assert.deepEqual(ids(outlineRows(page, {}, 'nothing')), []);
  // A row of the page is opened by showRow without the Floating group, and pruneFolds does not keep a group fold.
  const shown = showRow(page, {}, 'p1x');
  assert.deepEqual(shown, { p1: true }, 'what is above p1x opens; there is no Floating group to open');
  assert.deepEqual(pruneFolds(page, { [FLOATING_ID]: false, p1: true }), { p1: true }, 'a fold of the old Floating group is dropped');
  // A mind map still has its group and its central Node.
  assert.equal(outlineRows(build(), {}, '')[0].id, FLOATING_ID);
  console.log('ok - outline of a page');
}

// One id for the floating objects together (X5): the outline's group row is the look the tabs and the path go to.
{
  assert.equal(outlineRows(build(), {}, '')[0].id, '/floating', 'the group row is the look at all floating objects (tab state keeps this id)');
  assert.deepEqual(parseFolds(JSON.stringify({ '\u0000floating': false, a: true })), { [FLOATING_ID]: false, a: true }, 'a group fold kept under the old id stays closed');
  console.log('ok - one floating id');
}
