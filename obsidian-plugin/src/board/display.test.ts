// Kanban PR 5b: what the file remembers about a board (docs/design/kanban-display-options.md). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { TASK_KEY, isLane, laneFlagOf, setLane } from './model';
import { objectBoard } from './projection';
import { KANBAN_KEY, displayOf, setDisplay, fieldShown, splitDone, noteMarkShown, clampBoardWidth, clampBoardHeight, openBoard, closeBoard } from './display';

const leaf = (id: string, task?: Record<string, unknown>): RawTopic => ({ id, title: id, ...(task ? { [TASK_KEY]: task } : {}) });
const parent = (id: string, kids: RawTopic[], task?: Record<string, unknown>): RawTopic =>
  ({ id, title: id, children: { attached: kids }, ...(task ? { [TASK_KEY]: task } : {}) });

// ------------------------------------------------ formaKanban: defaults are not written

{
  const t = leaf('board');
  assert.deepEqual(displayOf(t), { open: false, grouping: 'auto', style: 'left', hideReference: false, folded: [], hidden: [], compact: false, showDone: false, doneOpen: [], width: null, height: null, subtasks: 'inside', split: false });
  assert.equal(setDisplay(t, {}), false, 'nothing to write');
  assert.equal(KANBAN_KEY in t, false);
  assert.equal(setDisplay(t, { open: true }), true);
  assert.deepEqual(t[KANBAN_KEY], { open: true }, 'only what differs from the default');
  setDisplay(t, { style: 'top', grouping: 'none', hideReference: true, folded: ['a', 'b'] });
  assert.deepEqual(t[KANBAN_KEY], { open: true, grouping: 'none', style: 'top', hideReference: true, folded: ['a', 'b'] });
  assert.deepEqual(displayOf(t), { open: true, grouping: 'none', style: 'top', hideReference: true, folded: ['a', 'b'], hidden: [], compact: false, showDone: false, doneOpen: [], width: null, height: null, subtasks: 'inside', split: false });
  setDisplay(t, { style: 'left', grouping: 'auto', hideReference: false, folded: [] });
  assert.deepEqual(t[KANBAN_KEY], { open: true }, 'back to the default leaves no trace');
  assert.equal(setDisplay(t, { open: true }), false, 'the same value changes nothing');
  setDisplay(t, { open: false });
  assert.equal(KANBAN_KEY in t, false, 'the field is gone when all is default');
  console.log('ok - formaKanban writes only what differs from the default');
}

// ------------------------------------------------ damaged values read as the defaults

{
  for (const bad of [null, 'x', 7, [], { open: 'yes', grouping: 4, style: 'diagonal', folded: 'a' }, { folded: [1, 'a', null] }]) {
    const t: RawTopic = { id: 't', title: 't', [KANBAN_KEY]: bad };
    const d = displayOf(t);
    assert.equal(d.open, false);
    assert.equal(d.grouping, 'auto');
    assert.equal(d.style, 'left');
    assert.deepEqual(d.folded, bad && typeof bad === 'object' && !Array.isArray(bad) && Array.isArray((bad as { folded?: unknown }).folded) ? ['a'] : []);
  }
  console.log('ok - a damaged formaKanban reads as the defaults');
}

// ------------------------------------------------ a field a newer Forma wrote stays

{
  const t: RawTopic = { id: 't', title: 't', [KANBAN_KEY]: { open: true, future: { a: 1 } } };
  setDisplay(t, { open: false });
  assert.deepEqual(t[KANBAN_KEY], { future: { a: 1 } }, 'unknown fields are kept');
  console.log('ok - formaKanban keeps fields this build does not know');
}

// ------------------------------------------------ the field follows a copy of the Node

{
  const t = parent('board', [leaf('a')]);
  setDisplay(t, { open: true, style: 'top' });
  const copy = JSON.parse(JSON.stringify(t)) as RawTopic;
  assert.deepEqual(displayOf(copy), displayOf(t));
  console.log('ok - the display choices travel with a copy of the Node');
}

// ------------------------------------------------ formaTask.lane: Make lane / Show as card

{
  const card = leaf('card');
  const lane = parent('lane', [leaf('x')]);
  assert.equal(isLane(card), false);
  assert.equal(isLane(lane), true);
  assert.equal(setLane(card, true), true);
  assert.equal(isLane(card), true, 'a card with no subtasks can be a lane');
  assert.equal(laneFlagOf(card), true);
  assert.equal(setLane(card, true), false, 'no change');
  assert.equal(setLane(card, false), true);
  assert.equal(TASK_KEY in card, false, 'the field is written only when it differs from the rule');
  assert.equal(setLane(lane, false), true);
  assert.equal(isLane(lane), false, 'a lane can show as a card');
  assert.deepEqual(lane[TASK_KEY], { lane: false });
  assert.equal(setLane(lane, true), true);
  assert.equal(TASK_KEY in lane, false);
  const odd = leaf('odd', { lane: 'yes' });
  assert.equal(laneFlagOf(odd), null, 'a damaged flag is ignored');
  console.log('ok - Make lane and Show as card write the flag only when it differs from the rule');
}

// ------------------------------------------------ the board follows the flag

{
  const root = parent('board', [parent('a', [leaf('a1')]), leaf('b'), parent('c', [leaf('c1')], { lane: false }), leaf('d', { lane: true })]);
  const ids = (list: { topic: RawTopic }[]) => list.map(c => c.topic.id);
  const b = objectBoard(root, 'board', 'auto')!;
  assert.deepEqual(b.lanes.map(l => l.area.id), ['a', 'd'], 'lane flag true adds a lane, false makes a card');
  assert.deepEqual(ids(b.direct.backlog), ['b', 'c']);
  const none = objectBoard(root, 'board', 'none')!;
  assert.equal(none.lanes.length, 0, 'Lanes None beats the flag');
  assert.equal(ids(none.direct.backlog).length, 4);
  console.log('ok - a board draws a Node as a lane or a card by its own flag');
}

// ------------------------------------------------ card display: which fields, compact, done subtasks (card UI PR)

{
  const t = leaf('board');
  setDisplay(t, { hidden: ['note', 'progress'], compact: true, showDone: true, doneOpen: ['x'] });
  assert.deepEqual(t[KANBAN_KEY], { hidden: ['note', 'progress'], compact: true, showDone: true, doneOpen: ['x'] });
  assert.deepEqual(displayOf(t).hidden, ['note', 'progress']);
  assert.equal(displayOf(t).compact, true);
  setDisplay(t, { hidden: [], compact: false, showDone: false, doneOpen: [] });
  assert.equal(KANBAN_KEY in t, false, 'the defaults leave no trace');
  for (const bad of [{ hidden: 'note' }, { hidden: [1, null] }, { compact: 'yes' }, { showDone: 1 }, { doneOpen: 'a' }, { doneOpen: [2] }]) {
    const d = displayOf({ id: 't', title: 't', [KANBAN_KEY]: bad });
    assert.deepEqual(d.hidden, [], 'damaged hidden reads as none');
    assert.equal(d.compact, false);
    assert.equal(d.showDone, false);
    assert.deepEqual(d.doneOpen, []);
  }
  const copy = JSON.parse(JSON.stringify({ id: 't', title: 't', [KANBAN_KEY]: { hidden: ['note'], doneOpen: ['k'] } })) as RawTopic;
  assert.deepEqual(displayOf(copy).hidden, ['note'], 'travels with a copy');
  console.log('ok - card display choices are saved in formaKanban, only when they differ');
}

{
  const d = (change: Partial<ReturnType<typeof displayOf>>) => ({ ...displayOf(leaf('x')), ...change });
  for (const f of ['subtasks', 'note', 'priority', 'progress'] as const) assert.equal(fieldShown(d({}), f), true, f + ' shows by default');
  assert.equal(fieldShown(d({ hidden: ['note'] }), 'note'), false);
  assert.equal(fieldShown(d({ hidden: ['note'] }), 'priority'), true);
  assert.equal(fieldShown(d({ hidden: ['mystery'] }), 'priority'), true, 'a field this build does not know is ignored');
  const compact = d({ compact: true });
  assert.equal(fieldShown(compact, 'subtasks'), false, 'compact leaves out the subtask list');
  assert.equal(fieldShown(compact, 'note'), false, 'compact leaves out the note preview');
  assert.equal(fieldShown(compact, 'progress'), true, 'compact keeps the progress');
  assert.equal(fieldShown(compact, 'priority'), true, 'compact keeps the priority');
  console.log('ok - fieldShown follows the chosen fields and compact mode');
}

// NP1b: a card shows the page icon of its note only when its note text is not on the card.
{
  const d = (change: Partial<ReturnType<typeof displayOf>>) => ({ ...displayOf(leaf('x')), ...change });
  assert.equal(noteMarkShown(d({}), 0), false, 'the note text shows on the card: no icon');
  assert.equal(noteMarkShown(d({ compact: true }), 0), true, 'compact hides the note text: icon');
  assert.equal(noteMarkShown(d({ hidden: ['note'] }), 0), true, 'Note switched off: icon');
  assert.equal(noteMarkShown(d({ hidden: ['priority'] }), 0), false, 'another field off changes nothing');
  assert.equal(noteMarkShown(d({}), 1), true, 'a subtask never shows its note text: icon');
  console.log('ok - the note icon of a card shows only when its note text is hidden');
}

{
  const kids = [leaf('a'), leaf('b', { status: 'done' }), leaf('c'), leaf('d', { status: 'done' })];
  const done = (t: RawTopic) => (t[TASK_KEY] as { status?: string } | undefined)?.status === 'done';
  const base = displayOf(leaf('x'));
  let s = splitDone(base, 'p', kids, done);
  assert.deepEqual(s.shown.map(t => t.id), ['a', 'c'], 'done subtasks fold by default');
  assert.deepEqual(s.done.map(t => t.id), ['b', 'd']);
  assert.equal(s.unfolded, false);
  s = splitDone({ ...base, doneOpen: ['p'] }, 'p', kids, done);
  assert.deepEqual(s.shown.map(t => t.id), ['a', 'c']);
  assert.equal(s.unfolded, true, 'unfolded for this parent only');
  assert.equal(splitDone({ ...base, doneOpen: ['p'] }, 'q', kids, done).unfolded, false);
  s = splitDone({ ...base, showDone: true }, 'p', kids, done);
  assert.deepEqual(s.shown.map(t => t.id), ['a', 'b', 'c', 'd'], 'Show done keeps them in place');
  assert.deepEqual(s.done, [], 'and there is no "N done" line');
  s = splitDone(base, 'p', [leaf('e', { status: 'done' })], done);
  assert.deepEqual(s.shown, [], 'all done: only the line is left');
  assert.equal(s.done.length, 1);
  console.log('ok - done subtasks fold into one line, per parent, unless Show done is on');
}

// ------------------------------------------------ board size: width and height, from the corner handle

{
  const t = leaf('board');
  assert.equal(displayOf(t).width, null);
  assert.equal(setDisplay(t, { width: 900, height: 700 }), true);
  assert.deepEqual(t[KANBAN_KEY], { width: 900, height: 700 });
  assert.deepEqual([displayOf(t).width, displayOf(t).height], [900, 700]);
  setDisplay(t, { width: null, height: null });
  assert.equal(KANBAN_KEY in t, false, 'automatic size leaves no trace');
  for (const bad of [{ width: 'wide' }, { width: -5 }, { width: 0 }, { width: NaN }, { height: null }, { height: [1] }, { width: true }, { height: 5 }]) {
    const d = displayOf({ id: 't', title: 't', [KANBAN_KEY]: bad });
    assert.deepEqual([d.width, d.height], [null, null], 'a damaged size reads as automatic');
  }
  assert.equal(displayOf({ id: 't', title: 't', [KANBAN_KEY]: { width: 100000 } }).width, clampBoardWidth(100000), 'a size out of range is pulled in');
  assert.equal(clampBoardWidth(10), 420, 'a board is never narrower than its three columns need');
  assert.equal(clampBoardWidth(1000.4), 1000);
  assert.equal(clampBoardHeight(99999) <= 4000, true);
  console.log('ok - the board size is saved in formaKanban, only when set');
}

// ------------------------------------------------ Lanes All: every Node directly under the board is a lane

{
  // The example from the owner's question: A has tasks, B none, C has one task that has a task of its own.
  const root = parent('project', [parent('A', [leaf('a1'), leaf('a2')]), leaf('B'), parent('C', [parent('c1', [leaf('c1x')])])]);
  const ids = (list: { topic: RawTopic }[]) => list.map(c => c.topic.id);
  const auto = objectBoard(root, 'project', 'auto')!;
  assert.deepEqual(auto.lanes.map(l => l.area.id), ['A', 'C'], 'Auto: Nodes with tasks are lanes');
  assert.deepEqual(ids(auto.direct.backlog), ['B'], 'Auto: a Node with none is a card');
  const all = objectBoard(root, 'project', 'all')!;
  assert.deepEqual(all.lanes.map(l => l.area.id), ['A', 'B', 'C'], 'All: every direct child is a lane');
  assert.deepEqual(ids(all.lanes[1].columns.backlog), [], 'a childless Node is an empty lane');
  assert.deepEqual([ids(all.direct.backlog), ids(all.direct.wip), ids(all.direct.done)], [[], [], []], 'and there is no Direct tasks row');
  assert.deepEqual(ids(all.lanes[2].columns.backlog), ['c1'], 'deeper Nodes are cards in the lane, with their tasks inside');
  const flagged = parent('project', [leaf('B'), leaf('D', { lane: false }), parent('E', [leaf('e1')], { lane: false })]);
  const b = objectBoard(flagged, 'project', 'all')!;
  assert.deepEqual(b.lanes.map(l => l.area.id), ['B'], 'Show as card still wins under All');
  assert.deepEqual(ids(b.direct.backlog).sort(), ['D', 'E']);
  assert.equal(objectBoard(root, 'project', 'none')!.lanes.length, 0, 'None still draws no lane');
  console.log('ok - Lanes All makes every direct child a lane');
}

{
  assert.equal(displayOf({ id: 't', title: 't', [KANBAN_KEY]: { grouping: 'all' } }).grouping, 'all');
  assert.equal(displayOf({ id: 't', title: 't', [KANBAN_KEY]: { open: true } }).grouping, 'auto', 'a board saved before All reads as Auto');
  const t = leaf('board');
  setDisplay(t, { open: true, grouping: 'all' });
  assert.deepEqual(t[KANBAN_KEY], { open: true, grouping: 'all' }, 'All is written, since Auto is the unwritten default');
  setDisplay(t, { grouping: 'auto' });
  assert.deepEqual(t[KANBAN_KEY], { open: true }, 'Auto leaves nothing');
  console.log('ok - Lanes All is saved; a board without the field stays Auto');
}

{
  const lane = (all: boolean) => ({ plain: leaf('plain'), withTasks: parent('withTasks', [leaf('x')]), all });
  const { plain, withTasks } = lane(true);
  assert.equal(isLane(plain, true), true, 'under All a childless Node is a lane');
  assert.equal(isLane(plain), false, 'under Auto it is a card');
  assert.equal(isLane(withTasks, true), true);
  assert.equal(setLane(plain, true, true), false, 'Make lane changes nothing under All: it is the rule');
  assert.equal(TASK_KEY in plain, false);
  assert.equal(setLane(plain, false, true), true, 'Show as card writes the flag under All');
  assert.deepEqual(plain[TASK_KEY], { lane: false });
  assert.equal(setLane(plain, true, true), true);
  assert.equal(TASK_KEY in plain, false, 'and Make lane clears it again');
  console.log('ok - Make lane and Show as card follow the Lanes rule');
}

// ------------------------------------------------ opening and closing keeps a board's Lanes

{
  // A new board starts as All, and stays All when it is closed and opened again.
  const fresh = leaf('fresh');
  assert.equal(openBoard(fresh), true);
  assert.deepEqual(fresh[KANBAN_KEY], { open: true, grouping: 'all', style: 'top' });
  closeBoard(fresh);
  assert.deepEqual(fresh[KANBAN_KEY], { grouping: 'all', style: 'top' });
  openBoard(fresh);
  assert.equal(displayOf(fresh).grouping, 'all', 'closed and opened again, it is still All');

  // A board saved before Lanes All is Auto: closing and opening it again must not turn it into All.
  const old = leaf('old');
  setDisplay(old, { open: true });
  assert.deepEqual(old[KANBAN_KEY], { open: true });
  assert.equal(displayOf(old).style, 'left', 'a saved board keeps the Left column it was drawn with');
  closeBoard(old);
  openBoard(old);
  assert.deepEqual([displayOf(old).open, displayOf(old).grouping], [true, 'auto'], 'a saved Auto board stays Auto after a close and reopen');
  assert.equal(displayOf(old).style, 'left', 'and stays Left column, not a new board with Top bar');
  // So does a new board that was switched to Auto.
  const picked = leaf('picked');
  openBoard(picked);
  setDisplay(picked, { grouping: 'auto' });
  closeBoard(picked);
  openBoard(picked);
  assert.equal(displayOf(picked).grouping, 'auto', 'Auto picked on a new board stays through a close and reopen');
  // Open and close leave nothing else behind.
  const plain = leaf('plain');
  setDisplay(plain, { open: true, grouping: 'none' });
  closeBoard(plain);
  assert.deepEqual(plain[KANBAN_KEY], { grouping: 'none' });
  console.log('ok - closing and reopening a board keeps its Lanes');
}

// ------------------------------------------------ Subtasks: Inside / Cards (Kanban 5c)

{
  const t = leaf('board');
  assert.equal(displayOf(t).subtasks, 'inside', 'Inside is the default');
  setDisplay(t, { open: true, subtasks: 'cards' });
  assert.deepEqual(t[KANBAN_KEY], { open: true, subtasks: 'cards' }, 'only Cards is written');
  assert.equal(displayOf(t).subtasks, 'cards');
  setDisplay(t, { subtasks: 'inside' });
  assert.deepEqual(t[KANBAN_KEY], { open: true }, 'back to Inside leaves no trace');
  for (const bad of ['everything', 3, null, ['cards']]) {
    assert.equal(displayOf({ id: 'x', title: 'x', [KANBAN_KEY]: { subtasks: bad } }).subtasks, 'inside', 'a damaged value reads as Inside');
  }
  console.log('ok - formaKanban.subtasks is written only for Cards');
}
