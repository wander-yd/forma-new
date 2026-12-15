// Moving subtasks on the cards of a Sprint box (S-3): a subtask let go in a column leaves its card and goes beside it as
// a card of its own; a card or subtask let go on another one, after resting there, becomes its subtask. Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, attached, detachedOf, findTopic } from '../xmind';
import { manualOf, statusOf } from '../board/model';
import { sprintOf } from './model';
import { pinnedCards, sprintColumns } from './cards';
import { BESIDE_FLOATING, canNestInSprint, canTakeOutSubtask, cardIdOf, nestInSprint, takeOutSubtask } from './subtasks';

const sheet = (): RawSheet => ({
  id: 's',
  formaSprints: [
    { id: 'old', name: 'Sprint 1', start: '2026-11-30', end: '2026-12-06', ended: '2026-12-07' },
    { id: 'now', name: 'Sprint 2', start: '2026-12-14', end: '2026-12-20' },
  ],
  rootTopic: {
    id: 'root', title: 'Central',
    children: {
      attached: [
        { id: 'a', title: 'Research', children: { attached: [
          { id: 'lit', title: 'Lit Review', formaTask: { sprint: 'now' }, children: { attached: [
            { id: 'search', title: 'Search', children: { attached: [{ id: 'db', title: 'Databases', formaTask: { status: 'done', done: '2026-12-14' } }] } },
            { id: 'read', title: 'Read', formaTask: { status: 'wip' } },
            { id: 'hid', title: 'Hidden', formaTask: { hidden: true } },
          ] } },
          { id: 'write', title: 'Write', formaTask: { sprint: 'now', status: 'wip' } },
          { id: 'pic', title: '![[cat.png]]', formaFile: {}, formaTask: { sprint: 'now' } },
          { id: 'plain', title: 'Not in a Sprint', children: { attached: [{ id: 'p1', title: 'P1' }] } },
          { id: 'board', title: 'Board', formaTask: { sprint: 'now' }, formaKanban: { open: true }, children: { attached: [{ id: 'bc', title: 'Card' }] } },
          { id: 'ref', title: 'Notes', formaTask: { kind: 'reference', sprint: 'now' }, children: { attached: [{ id: 'r1', title: 'R1' }] } },
        ] } },
        { id: 'top', title: 'Main', formaTask: { sprint: 'now' }, children: { attached: [{ id: 'top1', title: 'Top 1' }] } },
        { id: 'endedcard', title: 'Ended', formaTask: { sprint: 'old' }, children: { attached: [{ id: 'e1', title: 'E1' }] } },
      ],
      detached: [
        { id: 'f', title: 'Floating', position: { x: 400, y: 100 }, formaTask: { sprint: 'now' }, children: { attached: [{ id: 'f1', title: 'F1' }] } },
      ],
    },
  },
});

const at = (s: RawSheet, id: string) => findTopic(s.rootTopic, id)!;
const kids = (s: RawSheet, id: string) => attached(at(s, id)).map((t) => t.id);
const cardIds = (s: RawSheet) => pinnedCards(s, 'now').map((c) => c.topic.id).sort();

// ---- the card that shows a Node (from the file, so a task that is not drawn has one too)
{
  const s = sheet();
  assert.equal(cardIdOf(s, 'lit', 'now'), 'lit', 'a card is its own card');
  assert.equal(cardIdOf(s, 'search', 'now'), 'lit', 'a task');
  assert.equal(cardIdOf(s, 'db', 'now'), 'lit', 'a task of a task');
  assert.equal(cardIdOf(s, 'hid', 'now'), null, 'a hidden task is not drawn');
  assert.equal(cardIdOf(s, 'p1', 'now'), null, 'not in the Sprint');
  assert.equal(cardIdOf(s, 'search', 'old'), null, 'an ended Sprint has no cards');
}

// ---- which subtasks can leave their card for a column
{
  const s = sheet();
  assert.equal(canTakeOutSubtask(s, 'search', 'now'), true, 'a subtask of a card');
  assert.equal(canTakeOutSubtask(s, 'db', 'now'), true, 'a subtask of a subtask');
  assert.equal(canTakeOutSubtask(s, 'lit', 'now'), false, 'a card is no subtask: it moves between columns as a card');
  assert.equal(canTakeOutSubtask(s, 'p1', 'now'), false, 'a Node in no card of this Sprint');
  assert.equal(canTakeOutSubtask(s, 'hid', 'now'), false, 'a hidden task the card does not list');
  assert.equal(canTakeOutSubtask(s, 'r1', 'now'), false, 'nor what is under Reference material');
  assert.equal(canTakeOutSubtask(s, 'e1', 'old'), false, 'an ended Sprint is a record: nothing moves in it');
  assert.equal(canTakeOutSubtask(s, 'search', 'gone'), false, 'a Sprint this file does not have');
  assert.equal(canTakeOutSubtask(s, 'nowhere', 'now'), false, 'a Node that is not there');
}

// ---- out of its card: beside it, pinned, with the column's status
{
  const s = sheet();
  assert.equal(takeOutSubtask(s, 'read', 'now', 'done'), 'read');
  assert.deepEqual(kids(s, 'a'), ['lit', 'read', 'write', 'pic', 'plain', 'board', 'ref'], 'right after its card, under the same Node');
  assert.deepEqual(kids(s, 'lit'), ['search', 'hid'], 'no longer under its card');
  assert.equal(sprintOf(at(s, 'read')), 'now', 'pinned to the Sprint: a card of its own');
  assert.equal(statusOf(at(s, 'read')), 'done', 'with the status of the column it was let go in');
  assert.ok(cardIds(s).includes('read'), 'the box shows it as a card');
  assert.ok(sprintColumns(s, 'now').done.some((c) => c.topic.id === 'read'), 'in the Done column');
}
{
  const s = sheet();
  assert.equal(takeOutSubtask(s, 'search', 'now', 'wip'), 'search', 'a subtask with subtasks of its own');
  assert.deepEqual(kids(s, 'search'), ['db'], 'takes what it holds with it');
  assert.equal(manualOf(at(s, 'search')), 'wip', 'its tasks give it Done: WIP is set by hand, as on the board');
  assert.equal(statusOf(at(s, 'db')), 'done', 'its own subtasks keep their status');
}
{
  const s = sheet();
  assert.equal(takeOutSubtask(s, 'db', 'now', 'backlog'), 'db', 'from two levels down');
  assert.deepEqual(kids(s, 'a'), ['lit', 'db', 'write', 'pic', 'plain', 'board', 'ref'], 'beside the card, not beside its own parent');
  assert.equal(statusOf(at(s, 'db')), 'backlog');
}
{
  const s = sheet();
  assert.equal(takeOutSubtask(s, 'top1', 'now', 'backlog'), 'top1', 'the card is a main branch');
  assert.deepEqual(attached(s.rootTopic).map((t) => t.id), ['a', 'top', 'top1', 'endedcard'], 'it becomes the main branch after it');
}
{
  const s = sheet();
  assert.equal(takeOutSubtask(s, 'f1', 'now', 'backlog'), 'f1', 'the card floats');
  assert.deepEqual(detachedOf(s.rootTopic).map((t) => t.id), ['f', 'f1'], 'it floats too');
  assert.deepEqual(at(s, 'f1').position, { x: 400, y: 100 + BESIDE_FLOATING }, 'a little below its card');
}
{
  const s = sheet();
  const before = JSON.stringify(s);
  assert.equal(takeOutSubtask(s, 'lit', 'now', 'done'), null, 'a card is refused');
  assert.equal(takeOutSubtask(s, 'e1', 'old', 'done'), null, 'so is a record');
  assert.equal(JSON.stringify(s), before, 'and nothing is written');
}

// ---- which card or subtask another one can go into
{
  const s = sheet();
  assert.equal(canNestInSprint(s, 'write', 'lit', 'now'), true, 'a card onto a card');
  assert.equal(canNestInSprint(s, 'write', 'search', 'now'), true, 'a card onto a subtask of another card');
  assert.equal(canNestInSprint(s, 'read', 'search', 'now'), true, 'a subtask onto a subtask beside it');
  assert.equal(canNestInSprint(s, 'read', 'write', 'now'), true, 'a subtask onto another card');
  assert.equal(canNestInSprint(s, 'db', 'lit', 'now'), true, 'a subtask two levels down onto its own card: one level up');
  assert.equal(canNestInSprint(s, 'lit', 'lit', 'now'), false, 'not onto itself');
  assert.equal(canNestInSprint(s, 'lit', 'search', 'now'), false, 'not onto one under it');
  assert.equal(canNestInSprint(s, 'read', 'lit', 'now'), false, 'not onto the Node it is under already');
  assert.equal(canNestInSprint(s, 'read', 'board', 'now'), false, 'not onto a Node drawn as a board: it lists no subtasks');
  assert.equal(canNestInSprint(s, 'read', 'plain', 'now'), false, 'not onto a Node of no card of this Sprint');
  assert.equal(canNestInSprint(s, 'p1', 'lit', 'now'), false, 'not from outside the box');
  assert.equal(canNestInSprint(s, 'read', 'ref', 'now'), false, 'not onto Reference material');
  assert.equal(canNestInSprint(s, 'read', 'pic', 'now'), false, 'not onto a picture: a picture or file Node is no card (sprint/cards.ts leaves it out)');
  assert.equal(canNestInSprint(s, 'hid', 'write', 'now'), false, 'not a task the box does not draw');
  assert.equal(canNestInSprint(s, 'e1', 'endedcard', 'old'), false, 'not in an ended Sprint');
}

// ---- onto another: its last subtask, the pin gone
{
  const s = sheet();
  assert.equal(nestInSprint(s, 'write', 'lit', 'now'), 'write');
  assert.deepEqual(kids(s, 'lit'), ['search', 'read', 'hid', 'write'], 'its last subtask');
  assert.equal(sprintOf(at(s, 'write')), null, 'no pin of its own: the card above holds it');
  assert.equal(statusOf(at(s, 'write')), 'wip', 'it keeps its status');
  assert.ok(!cardIds(s).includes('write'), 'no card of its own any more');
}
{
  const s = sheet();
  assert.equal(nestInSprint(s, 'read', 'search', 'now'), 'read');
  assert.deepEqual(kids(s, 'search'), ['db', 'read'], 'a subtask under a subtask');
}
{
  const s = sheet();
  const before = JSON.stringify(s);
  assert.equal(nestInSprint(s, 'lit', 'search', 'now'), null, 'refused');
  assert.equal(JSON.stringify(s), before, 'nothing is written');
}
