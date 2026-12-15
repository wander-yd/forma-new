// The phone's list of an in-place board (Kanban on a phone, P6, docs/design/phone-notes.md section 7): the cards by
// status, WIP first and Done folded, lanes as sections that fold, the one small tag on a card. No view in any of it.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawTopic } from '../xmind';
import { objectBoard } from './projection';
import { DIRECT } from './objectcards';
import { setPriority } from './priority';
import { DIRECT_SECTION, boardTag, phoneSections } from './phonelist';

const T = (id: string, title: string, extra: Partial<RawTopic> = {}, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const board = (kids: RawTopic[]): RawTopic => T('board', 'Forma board', {}, kids);
const none = { folded: new Set<string>(), doneOpen: new Set<string>() };

assert.equal(DIRECT_SECTION, DIRECT, 'the list names the direct row as the board does');

// ---- a flat board: one section with no title; WIP, Backlog, Done; a status with no card has no group; Done is folded
{
  const b = board([
    T('a', 'Cell colour', { formaTask: { status: 'done' } }),
    T('b', 'Paste HTML'),
    T('c', 'Card UI', { formaTask: { status: 'wip' } }),
    T('d', 'Links', { formaTask: { status: 'done' } }),
  ]);
  const sections = phoneSections(objectBoard(b, 'board', 'auto')!, none);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].title, '', 'a board with no lanes has no section heading');
  assert.deepEqual(sections[0].groups.map((g) => g.status), ['wip', 'backlog', 'done'], 'WIP first, then Backlog, then Done');
  assert.deepEqual(sections[0].groups.map((g) => g.shown), [true, true, false], 'Done is folded');
  assert.deepEqual(sections[0].groups.map((g) => g.cards.map((c) => c.topic.id)), [['c'], ['b'], ['a', 'd']]);
  assert.deepEqual([sections[0].done, sections[0].total], [2, 4], 'how many are done');
  const open = phoneSections(objectBoard(b, 'board', 'auto')!, { folded: new Set(), doneOpen: new Set([DIRECT_SECTION]) });
  assert.deepEqual(open[0].groups.map((g) => g.shown), [true, true, true], 'opened, Done shows its cards');
  const only = phoneSections(objectBoard(board([T('x', 'One')]), 'board', 'auto')!, none);
  assert.deepEqual(only[0].groups.map((g) => g.status), ['backlog'], 'a status with no card has no group');
  assert.deepEqual(phoneSections(objectBoard(board([]), 'board', 'auto')!, none), [], 'no cards, no section');
}

// ---- lanes: a section each, in map order, then Direct tasks; a folded lane keeps its count but shows no card
{
  const b = board([
    T('notes', 'Notes', {}, [T('n1', 'Paste HTML'), T('n2', 'Cell colour', { formaTask: { status: 'done' } }), T('n3', 'Pictures'), T('n4', 'Links', { formaTask: { status: 'wip' } })]),
    T('kanban', 'Kanban', {}, [T('k1', 'Card UI')]),
    T('loose', 'Loose card'),
  ]);
  const data = objectBoard(b, 'board', 'auto')!;
  const sections = phoneSections(data, none);
  assert.deepEqual(sections.map((s) => s.title), ['Notes', 'Kanban', 'Direct tasks'], 'lanes in map order, then Direct tasks');
  assert.deepEqual(sections.map((s) => s.id), ['notes', 'kanban', DIRECT_SECTION]);
  assert.deepEqual(sections.map((s) => [s.done, s.total]), [[1, 4], [0, 1], [0, 1]], 'the count is done over all, per lane');
  const folded = phoneSections(data, { folded: new Set(['notes']), doneOpen: new Set() });
  assert.deepEqual([folded[0].folded, folded[0].groups, folded[0].done, folded[0].total], [true, [], 1, 4], 'a folded lane has no cards drawn and keeps its count');
  assert.equal(folded[1].folded, false);
  // Done is folded per section, so opening one lane's Done leaves the others alone.
  const one = phoneSections(data, { folded: new Set(), doneOpen: new Set(['notes']) });
  assert.deepEqual(one[0].groups.map((g) => g.shown), [true, true, true]);
  assert.deepEqual(one[1].groups.map((g) => g.shown), [true]);
}

// ---- a lane with no title is still a lane: it has a heading and folds
{
  const b = board([T('e', '', {}, [T('e1', 'One')]), T('f', 'Next', {}, [T('f1', 'Two')])]);
  const sections = phoneSections(objectBoard(b, 'board', 'auto')!, { folded: new Set(['e']), doneOpen: new Set() });
  assert.deepEqual(sections.map((s) => s.title), ['Untitled', 'Next']);
  assert.deepEqual([sections[0].folded, sections[0].groups.length], [true, 0], 'it folds');
}

// ---- a card with tasks of its own: its status is rolled up from them
{
  const b = board([T('p', 'Parent', {}, [T('s1', 'one', { formaTask: { status: 'done' } }), T('s2', 'two')]), T('q', 'Other')]);
  const sections = phoneSections(objectBoard(b, 'board', 'none')!, none);
  const parent = sections[0].groups.flatMap((g) => g.cards).find((c) => c.topic.id === 'p')!;
  assert.equal(parent.topic.id, 'p');
  assert.equal(sections[0].groups.find((g) => g.cards.includes(parent))!.status, 'wip', 'a parent with one task done is WIP');
}

// ---- the tag: priority when shown, else how many of its tasks are done, else the Node it sits under
{
  const p = T('p', 'Parent', {}, [T('s1', 'one', { formaTask: { status: 'done' } }), T('s2', 'two')]);
  const q = T('q', 'Urgent');
  setPriority(q, 1);
  assert.equal(boardTag(q, [], undefined), 'P1', 'priority first');
  assert.equal(boardTag(p, [], undefined), '1/2', 'else the progress of its tasks');
  assert.equal(boardTag(q, ['priority'], undefined), null, 'a field the board hides is not the tag');
  assert.equal(boardTag(p, ['progress'], undefined), null);
  assert.equal(boardTag(T('x', 'Plain'), [], undefined), null, 'a plain card has none');
  assert.equal(boardTag(T('x', 'Plain'), [], 'Parent'), '↳ Parent', 'a subtask card shows the Node it sits under');
}
console.log('board/phonelist.test.ts: ok');
