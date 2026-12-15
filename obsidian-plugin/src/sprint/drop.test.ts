// Dragging Nodes onto a Sprint box (docs/design/sprint-module.md, M4): a map Node, a board card or a card of another
// box let go on a column of a box is pinned to that box's Sprint and takes the column's status; it does not move. No
// view in here. Run with `npm test`.

import assert from 'node:assert/strict';
import { ViewHost } from '../viewhost';
import { type RawSheet, type XmindDoc, findTopic } from '../xmind';
import { manualOf, rolledStatus, statusOf, taskOf } from '../board/model';
import { setSprint, sprintOf } from './model';
import { pinnedCards } from './cards';
import { canDropOnSprint, dropOnSprint } from './drop';

const sheet = (): RawSheet => ({
  id: 's',
  formaSprints: [
    { id: 'old', name: 'Sprint 1', start: '2026-11-30', end: '2026-12-06', ended: '2026-12-07' },
    { id: 'now', name: 'Sprint 2', start: '2026-12-14', end: '2026-12-20' },
    { id: 'next', name: 'Sprint 3', start: '2026-12-21', end: '2026-12-27' },
  ],
  rootTopic: {
    id: 'root', title: 'Central',
    children: {
      attached: [
        { id: 'a', title: 'A', children: { attached: [
          { id: 'a1', title: 'A1', formaTask: { sprint: 'now' }, children: { attached: [{ id: 'a1x', title: 'A1x' }] } },
          { id: 'a2', title: 'A2', formaTask: { status: 'done', done: '2026-12-01' } },
          { id: 'a3', title: 'A3', formaTask: { sprint: 'next', carried: 1 } },
        ] } },
        { id: 'b', title: 'B', children: { attached: [{ id: 'b1', title: 'B1' }, { id: 'b2', title: 'B2', formaTask: { status: 'wip' } }] } },
        { id: 'ref', title: 'Notes', formaTask: { kind: 'reference' }, children: { attached: [{ id: 'r1', title: 'R1' }] } },
      ],
      detached: [
        { id: 'f', title: 'Floating', position: { x: 400, y: 0 } },
        { id: 'box', title: 'Sprint 2', position: { x: 600, y: 0 }, formaSprintBox: { sprint: 'now' } },
      ],
    },
  },
});

const day = '2026-12-15';
const at = (s: RawSheet, id: string) => findTopic(s.rootTopic, id)!;

// ---- which Nodes a box takes
{
  const s = sheet();
  assert.equal(canDropOnSprint(s, ['a2'], 'now'), true, 'a Node of the map');
  assert.equal(canDropOnSprint(s, ['b', 'f'], 'now'), true, 'a Node with tasks, a floating Node: any level');
  assert.equal(canDropOnSprint(s, ['a3'], 'now'), true, 'a card of the other open Sprint: it changes Sprint');
  assert.equal(canDropOnSprint(s, ['a1'], 'now'), true, 'a card already in it: only its column can change');
  assert.equal(canDropOnSprint(s, ['a2'], 'next'), true, 'the Sprint made ahead takes cards too');
  assert.equal(canDropOnSprint(s, [], 'now'), false, 'nothing dragged');
  assert.equal(canDropOnSprint(s, ['a2'], 'old'), false, 'an ended Sprint is a record: it takes nothing');
  assert.equal(canDropOnSprint(s, ['a2'], 'gone'), false, 'a Sprint this file does not have');
  assert.equal(canDropOnSprint(s, ['root'], 'now'), false, 'not the central Node');
  assert.equal(canDropOnSprint(s, ['ref'], 'now'), false, 'not Reference material');
  assert.equal(canDropOnSprint(s, ['r1'], 'now'), false, 'nor anything under it');
  assert.equal(canDropOnSprint(s, ['box'], 'now'), false, 'not a Sprint box');
  assert.equal(canDropOnSprint(s, ['a1x'], 'now'), false, 'not a Node under a card of this Sprint: that card holds it');
  assert.equal(canDropOnSprint(s, ['a1x'], 'next'), true, 'into another Sprint it can go');
  assert.equal(canDropOnSprint(s, ['a2', 'ref'], 'now'), false, 'one Node that cannot go stops the whole drop, as on a board');
  assert.equal(canDropOnSprint(s, ['a2', 'nowhere'], 'now'), false, 'nor a Node that is not there');
  assert.equal(canDropOnSprint(s, ['b', 'b2'], 'now'), false, 'nor a Node together with one under it: it would be pinned inside its own card');
}

// ---- a drop pins the Nodes and gives them the column's status; nothing moves
{
  const s = sheet();
  const before = JSON.stringify(s.rootTopic.children!.attached!.map((t) => t.id));
  assert.equal(dropOnSprint(s, ['a2', 'b'], 'now', 'wip', day), true);
  assert.deepEqual([sprintOf(at(s, 'a2')), sprintOf(at(s, 'b'))], ['now', 'now'], 'pinned to the box\'s Sprint');
  assert.equal(statusOf(at(s, 'a2')), 'wip', 'a task takes the column\'s status as its own');
  assert.equal(manualOf(at(s, 'b')), 'wip', 'a Node with tasks takes it by hand');
  assert.equal(statusOf(at(s, 'b2')), 'wip', 'its tasks keep theirs');
  assert.equal(JSON.stringify(s.rootTopic.children!.attached!.map((t) => t.id)), before, 'no Node moves');
  assert.deepEqual(at(s, 'f').position, { x: 400, y: 0 });
}
{
  const s = sheet();
  assert.equal(dropOnSprint(s, ['a3'], 'now', 'backlog', day), true, 'a card of the next Sprint dropped on this one');
  assert.equal(sprintOf(at(s, 'a3')), 'now', 'changes Sprint: a Node is in one Sprint');
  assert.equal(taskOf(at(s, 'a3')).carried, 1, 'and keeps what it carried');
}
{
  const s = sheet();
  assert.equal(dropOnSprint(s, ['a2'], 'now', 'done', day), true, 'pinned, status already Done');
  assert.equal(taskOf(at(s, 'a2')).done, '2026-12-01', 'the day it was done stays');
  assert.equal(dropOnSprint(s, ['a2'], 'now', 'done', day), false, 'nothing new: no change');
  assert.equal(dropOnSprint(s, ['a1'], 'now', 'done', day), true, 'a card dropped on another column of its own box');
  assert.equal(rolledStatus(at(s, 'a1')), 'done');
}
{
  const s = sheet();
  const was = JSON.stringify(s);
  assert.equal(dropOnSprint(s, ['a2', 'ref'], 'now', 'wip', day), false, 'refused');
  assert.equal(dropOnSprint(s, ['a2'], 'old', 'wip', day), false, 'refused');
  assert.equal(JSON.stringify(s), was, 'a refused drop changes nothing');
}

// ---- a Node with cards of this Sprint under it goes too: its card holds them (as when it is pinned from its menu)
{
  const s = sheet();
  setSprint(at(s, 'b2'), 'now');
  assert.equal(canDropOnSprint(s, ['b'], 'now'), true);
  assert.equal(dropOnSprint(s, ['b'], 'now', 'backlog', day), true);
  assert.deepEqual(pinnedCards(s, 'now').map((c) => c.topic.id), ['a1', 'b'], 'B\'s card holds B2');
  assert.equal(statusOf(at(s, 'b2')), 'wip', 'B2 keeps its own status');
}

// ---- from the view: one undo step, the selection kept
{
  const calls: string[] = [];
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => calls.push('render'), save: () => calls.push('save'),
    edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: (m) => calls.push('notice ' + m),
  });
  const d: XmindDoc = { entries: {}, sheets: [sheet()] };
  host.open(d);
  host.send({ do: 'select', ids: ['b1'] });
  calls.length = 0;
  assert.equal(host.dropOnSprint(['a2', 'b'], 'now', 'wip'), true);
  assert.deepEqual([sprintOf(at(d.sheets[0], 'a2')), sprintOf(at(d.sheets[0], 'b'))], ['now', 'now']);
  assert.ok(calls.includes('save'), 'saved');
  assert.deepEqual(host.selectedIds, ['b1'], 'the selection stays');
  host.send({ do: 'undo' });
  assert.deepEqual([sprintOf(at(d.sheets[0], 'a2')), sprintOf(at(d.sheets[0], 'b'))], [null, null], 'one undo takes the whole drop back');
  assert.equal(statusOf(at(d.sheets[0], 'a2')), 'done', 'with the status');
  assert.equal(host.dropOnSprint(['ref'], 'now', 'wip'), false, 'a refused drop is no undo step');
}

console.log('sprint drop tests passed');
