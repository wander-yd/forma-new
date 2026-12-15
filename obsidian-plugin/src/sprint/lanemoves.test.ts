// Dragging lanes in a Sprint box (SL2, docs/design/sprint-lanes.md): a card or subtask let go in the lane column becomes
// a lane (only the box changes, the owner's choice A); lanes change order; a lane let go in a cell is a card again (the
// map stays) or, in another lane's cell, a task of that lane (the map moves); a lane resting on a card becomes its
// subtask (the map moves, its pin goes). A main branch is never nested into a lane, nor as a lane. No view. Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, attached, findTopic } from '../xmind';
import { TASK_KEY, manualOf, statusOf } from '../board/model';
import { setSprint, sprintOf } from './model';
import { addSprintBox, boxInfo, placeBoxLane, setBoxFoldedRows, setBoxLaneCards } from './box';
import { canNestInSprint } from './subtasks';
import { canMakeLane, canMoveIntoLane, canNestInBox, laneToCard, makeLane, moveIntoLane, nestInBox } from './lanemoves';

const T = (id: string, title: string, extra: Partial<RawTopic> = {}, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const kids = (s: RawSheet, id: string): string[] => attached(at(s, id)).map((t) => t.id);
const lanes = (s: RawSheet): string[] => boxInfo(at(s, 'box'))!.laneCards;

// Sprint "now": Move (tasks Book van = Done, Pack with Get boxes, Get deposit back) and Plan under Home, Read under
// Study, Errands (a main branch pinned itself, task Bank), a floating Node. Sprint "next" holds Later.
const make = (): RawSheet => {
  const s: RawSheet = {
    id: 's',
    formaSprints: [
      { id: 'now', name: 'Sprint 3', start: '2026-12-14', end: '2026-12-20' },
      { id: 'next', name: 'Sprint 4', start: '2026-12-21', end: '2026-12-27' },
    ],
    rootTopic: {
      id: 'root', title: 'Central',
      children: {
        attached: [
          T('home', 'Home', {}, [
            T('move', 'Move house', {}, [
              T('van', 'Book van', { [TASK_KEY]: { status: 'done' } }),
              T('pack', 'Pack', {}, [T('boxes', 'Get boxes', { [TASK_KEY]: { status: 'wip' } })]),
              T('deposit', 'Get deposit back'),
            ]),
            T('plan', 'Plan garden'),
            T('later', 'Later'),
          ]),
          T('study', 'Study', {}, [T('read', 'Read paper')]),
          T('errands', 'Errands', {}, [T('bank', 'Bank')]),
        ],
        detached: [T('float', 'Loose idea', { position: { x: 0, y: 300 } })],
      },
    },
  };
  for (const id of ['move', 'plan', 'read', 'errands', 'float']) setSprint(at(s, id), 'now');
  setSprint(at(s, 'later'), 'next');
  addSprintBox(s, 'now', { x: 0, y: 600 }, 'box');
  return s;
};
const tree = (s: RawSheet): string => JSON.stringify(s.rootTopic.children!.attached);

// ---- the box's list: a lane put before another, moved, or last
{
  const s = make();
  const b = at(s, 'box');
  assert.equal(placeBoxLane(b, 'move', null), true);
  assert.equal(placeBoxLane(b, 'plan', 'move'), true);
  assert.deepEqual(lanes(s), ['plan', 'move'], 'before the lane named');
  assert.equal(placeBoxLane(b, 'plan', null), true);
  assert.deepEqual(lanes(s), ['move', 'plan'], 'a lane already there moves: last');
  assert.equal(placeBoxLane(b, 'plan', null), false, 'where it is: no change');
  assert.equal(placeBoxLane(b, 'plan', 'plan'), false, 'before itself: where it is');
  assert.equal(placeBoxLane(b, 'read', 'gone'), true);
  assert.deepEqual(lanes(s), ['move', 'plan', 'read'], 'before a lane that is not in the list: last');
  assert.equal(placeBoxLane(b, 'float', 'plan', new Set(['read'])), true);
  assert.deepEqual(lanes(s), ['move', 'float', 'plan'], 'ids of Nodes that are gone are dropped as it writes');
}

// ---- which can become a lane by a drag: a card, a subtask (it leaves its card first), a lane (it changes place)
{
  const s = make();
  setBoxLaneCards(at(s, 'box'), ['move'], true);
  assert.equal(canMakeLane(s, 'box', 'plan'), true, 'a card');
  assert.equal(canMakeLane(s, 'box', 'move'), true, 'a lane: it changes place');
  assert.equal(canMakeLane(s, 'box', 'van'), true, 'a task of a lane: it leaves the lane first');
  assert.equal(canMakeLane(s, 'box', 'boxes'), true, 'a task of a task');
  assert.equal(canMakeLane(s, 'box', 'bank'), true, 'a subtask of a card');
  assert.equal(canMakeLane(s, 'box', 'errands'), true, 'a main branch pinned itself: drawing it as a row moves nothing');
  assert.equal(canMakeLane(s, 'box', 'later'), false, 'a card of another Sprint');
  assert.equal(canMakeLane(s, 'box', 'study'), false, 'a Node of no card');
  assert.equal(canMakeLane(s, 'box', 'nowhere'), false, 'a Node that is not there');
  assert.equal(canMakeLane(s, 'nobox', 'plan'), false, 'no such box');
}

// ---- a card let go in the lane column: a lane where it was let go; only the box changes
{
  const s = make();
  const before = tree(s);
  assert.equal(makeLane(s, 'box', 'plan', null), 'plan');
  assert.equal(makeLane(s, 'box', 'read', 'plan'), 'read');
  assert.deepEqual(lanes(s), ['read', 'plan'], 'in the order they were let go in');
  assert.equal(tree(s), before, 'the map, the pins and the statuses stay');
  assert.equal(makeLane(s, 'box', 'read', null), 'read', 'a lane let go after the last');
  assert.deepEqual(lanes(s), ['plan', 'read']);
  assert.equal(makeLane(s, 'box', 'read', null), null, 'let go where it is: nothing changes');
  assert.equal(makeLane(s, 'box', 'later', null), null, 'refused: nothing written');
  assert.deepEqual(lanes(s), ['plan', 'read']);
}

// ---- a subtask let go in the lane column: it leaves its card (S-3: beside it, pinned, its own status), then a lane
{
  const s = make();
  assert.equal(makeLane(s, 'box', 'pack', null), 'pack');
  assert.deepEqual(kids(s, 'home'), ['move', 'pack', 'plan', 'later'], 'right after its card, under the same Node');
  assert.equal(sprintOf(at(s, 'pack')), 'now', 'pinned to the Sprint');
  assert.equal(manualOf(at(s, 'pack')), null, 'its status is still the one its tasks give it: none set by hand');
  assert.deepEqual(lanes(s), ['pack']);
  const t = make();
  assert.equal(makeLane(t, 'box', 'van', null), 'van');
  assert.equal(statusOf(at(t, 'van')), 'done', 'a task keeps its own status');
}

// ---- a lane let go in a cell of the plain cards: a card again, with the column's status; the map stays
{
  const s = make();
  setBoxLaneCards(at(s, 'box'), ['plan', 'move'], true);
  setBoxFoldedRows(at(s, 'box'), ['lane:plan']);
  const before = tree(s);
  assert.equal(laneToCard(s, 'box', 'plan', 'wip'), 'plan');
  assert.deepEqual(lanes(s), ['move']);
  assert.deepEqual(boxInfo(at(s, 'box'))!.foldedRows, [], 'its folded row is forgotten');
  assert.equal(statusOf(at(s, 'plan')), 'wip', 'a card with no tasks takes the column');
  assert.equal(laneToCard(s, 'box', 'move', 'done'), 'move');
  assert.equal(manualOf(at(s, 'move')), 'done', 'a card with tasks in another column: set by hand (as on a board)');
  assert.deepEqual(lanes(s), []);
  assert.equal(JSON.stringify(attached(s.rootTopic).map((x) => x.id)), JSON.stringify(JSON.parse(before).map((x: RawTopic) => x.id)), 'nothing moved');
  assert.deepEqual(kids(s, 'home'), ['move', 'plan', 'later']);
  assert.equal(laneToCard(s, 'box', 'read', 'done'), null, 'a card that is no lane: nothing');
  assert.equal(statusOf(at(s, 'read')), 'backlog');
}

// ---- into another lane's cell: under that lane's Node in the map, its pin gone, the column's status
{
  const s = make();
  setBoxLaneCards(at(s, 'box'), ['move', 'plan'], true);
  assert.equal(canMoveIntoLane(s, 'box', 'read', 'move'), true, 'a card into a lane');
  assert.equal(canMoveIntoLane(s, 'box', 'plan', 'move'), true, 'a lane into another lane');
  assert.equal(canMoveIntoLane(s, 'box', 'van', 'plan'), true, 'a task of one lane into another');
  assert.equal(canMoveIntoLane(s, 'box', 'boxes', 'plan'), true, 'a subtask of a lane\'s task');
  assert.equal(canMoveIntoLane(s, 'box', 'van', 'move'), false, 'into its own lane: that is a column change');
  assert.equal(canMoveIntoLane(s, 'box', 'move', 'move'), false, 'not into itself');
  assert.equal(canMoveIntoLane(s, 'box', 'read', 'float'), false, 'not into a card that is no lane');
  assert.equal(canMoveIntoLane(s, 'box', 'errands', 'move'), false, 'a main branch is never nested by a drag in the box');
  assert.equal(canMoveIntoLane(s, 'box', 'later', 'move'), false, 'not a card of another Sprint');
  assert.equal(moveIntoLane(s, 'box', 'read', 'move', 'wip'), 'read');
  assert.deepEqual(kids(s, 'move'), ['van', 'pack', 'deposit', 'read'], 'its last task in the map');
  assert.deepEqual(kids(s, 'study'), [], 'gone from where it was');
  assert.equal(sprintOf(at(s, 'read')), null, 'no pin of its own: the lane holds it');
  assert.equal(statusOf(at(s, 'read')), 'wip', 'the column it was let go in');
  assert.equal(moveIntoLane(s, 'box', 'plan', 'move', 'backlog'), 'plan');
  assert.deepEqual(lanes(s), ['move'], 'a lane let go in another lane is a lane no more');
  assert.equal(moveIntoLane(s, 'box', 'errands', 'move', 'backlog'), null, 'refused: nothing written');
}

// ---- a lane resting on a card: its last subtask, in the map too; its pin and its place in the list go
{
  const s = make();
  setBoxLaneCards(at(s, 'box'), ['move', 'plan'], true);
  setBoxFoldedRows(at(s, 'box'), ['lane:move']);
  assert.equal(nestInBox(s, 'box', 'move', 'read'), 'move');
  assert.deepEqual(kids(s, 'read'), ['move'], 'under the card it rested on, with its tasks');
  assert.deepEqual(kids(s, 'move'), ['van', 'pack', 'deposit']);
  assert.equal(sprintOf(at(s, 'move')), null, 'the card above holds it in the Sprint');
  assert.deepEqual(lanes(s), ['plan'], 'no lane any more');
  assert.deepEqual(boxInfo(at(s, 'box'))!.foldedRows, []);
  assert.equal(nestInBox(s, 'box', 'plan', 'van'), 'plan', 'onto a task of a card');
  assert.deepEqual(lanes(s), []);
  // A card that is no lane nests as before (S-3), and the list is left alone.
  const t = make();
  setBoxLaneCards(at(t, 'box'), ['move'], true);
  assert.equal(nestInBox(t, 'box', 'read', 'plan'), 'read');
  assert.deepEqual(lanes(t), ['move']);
}

// ---- a main branch drawn as a lane stays where it is: resting on a card does not nest it (design: one drop would move a
// whole area). As a plain card it nests as S-3 shipped it.
{
  const s = make();
  setBoxLaneCards(at(s, 'box'), ['errands'], true);
  assert.equal(canNestInBox(s, 'box', 'errands', 'plan'), false, 'a main branch lane onto a card');
  assert.equal(nestInBox(s, 'box', 'errands', 'plan'), null, 'refused: nothing written');
  assert.deepEqual(lanes(s), ['errands']);
  assert.equal(canNestInBox(s, 'box', 'bank', 'plan'), true, 'its tasks still go');
  assert.equal(canNestInBox(s, 'box', 'read', 'van'), canNestInSprint(s, 'read', 'van', 'now'), 'a card: the S-3 rule');
  const t = make();
  assert.equal(canNestInBox(t, 'box', 'errands', 'plan'), true, 'a main branch as a plain card: as S-3 shipped it');
  assert.equal(nestInBox(t, 'box', 'errands', 'plan'), 'errands');
}
