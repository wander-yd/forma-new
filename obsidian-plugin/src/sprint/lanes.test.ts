// Lanes in a Sprint box (SL1, docs/design/sprint-lanes.md): a card drawn as a row of the box, its tasks the cards of the
// row. The data, the rows, the counts, the menu, one undo step each, and End Sprint taking a lane to the next box. No view
// in any of it. Run with `npm test`.

import assert from 'node:assert/strict';
import { ViewHost } from '../viewhost';
import { type RawSheet, type RawTopic, type XmindDoc, findTopic } from '../xmind';
import { TASK_KEY, setTaskStatus } from '../board/model';
import { setSprint, sprintOf } from './model';
import { CARDS_ROW, canBeLane, pinnedCards, sprintBoxRows, sprintColumns, sprintLayout, sprintTally } from './cards';
import { SPRINT_BOX_KEY, addSprintBox, boxInfo, boxOfSprint, setBoxFoldedRows, setBoxLaneCards, setBoxStyle } from './box';
import { endSprint } from './end';
import { sprintCardMenu } from './menu';
import { phoneGroups } from './phonelist';

const T = (id: string, title: string, extra: Partial<RawTopic> = {}, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const topic = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const ids = (cards: { topic: RawTopic }[]): string[] => cards.map((c) => c.topic.id);

// Sprint "now" holds: Move (a card with Book van = Done, Pack = WIP, Deposit = Backlog), Plan (a card, no tasks) in Home,
// Read (a card) in Study, and a floating Node. Move has a task with a task of its own (Boxes under Pack).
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
          ]),
          T('study', 'Study', {}, [T('read', 'Read paper')]),
        ],
        detached: [T('float', 'Loose idea', { position: { x: 0, y: 300 } })],
      },
    },
  };
  for (const id of ['move', 'plan', 'read', 'float']) setSprint(topic(s, id), 'now');
  return s;
};

// ---- no lane: the layout is the plain cards, and the old calls read as before
{
  const s = make();
  const l = sprintLayout(s, 'now', []);
  assert.deepEqual(l.lanes, []);
  assert.deepEqual(ids(l.plain).sort(), ['float', 'move', 'plan', 'read']);
  assert.deepEqual(sprintBoxRows(s, 'now', [], false), [], 'no lane and no rows by area: the plain columns');
  assert.deepEqual(sprintTally(s, 'now'), { done: 0, total: 4 });
  assert.deepEqual([sprintColumns(s, 'now').backlog.length, sprintColumns(s, 'now').wip.length], [3, 1], 'Move house shows WIP: its Pack is');
}

// ---- a lane: the card is a row, its tasks are the cards of the row by their own status
{
  const s = make();
  const l = sprintLayout(s, 'now', ['move']);
  assert.deepEqual(ids(l.plain).sort(), ['float', 'plan', 'read'], 'the lane is no plain card');
  assert.equal(l.lanes.length, 1);
  assert.equal(l.lanes[0].card.topic.id, 'move');
  assert.deepEqual(ids(l.lanes[0].columns.done), ['van']);
  assert.deepEqual(ids(l.lanes[0].columns.wip), ['pack']);
  assert.deepEqual(ids(l.lanes[0].columns.backlog), ['deposit']);
  const pack = l.lanes[0].columns.wip[0];
  assert.equal(pack.lane, 'Move house', 'a task knows its lane (the phone says so under it)');
  assert.deepEqual(pack.subs.map((x) => x.id), ['boxes'], 'a task keeps its own tasks as its list');
  assert.equal(pack.path, 'Home › Move house');
  assert.equal(pack.areaId, 'home');
  // The tree is not touched, and the pin stays on the lane.
  assert.equal(sprintOf(topic(s, 'pack')), null);
  assert.equal(sprintOf(topic(s, 'move')), 'now');
  // A lane is no card: its tasks count (a lane with none counts nothing).
  assert.deepEqual(sprintTally(s, 'now', ['move']), { done: 1, total: 6 });
  const flat = sprintColumns(s, 'now', ['move']);
  assert.deepEqual(ids(flat.done), ['van']);
  assert.ok(!ids([...flat.backlog, ...flat.wip, ...flat.done]).includes('move'));
  // Without the lane list nothing changed: the card is a card with its tasks inside.
  assert.deepEqual(sprintTally(s, 'now'), { done: 0, total: 4 });
}

// ---- a task of the lane planned for another Sprint is a card of that Sprint's box, not of this row
{
  const s = make();
  setSprint(topic(s, 'deposit'), 'next');
  const l = sprintLayout(s, 'now', ['move']);
  assert.deepEqual(ids([...l.lanes[0].columns.backlog, ...l.lanes[0].columns.wip, ...l.lanes[0].columns.done]).sort(), ['pack', 'van']);
  assert.deepEqual(sprintTally(s, 'now', ['move']), { done: 1, total: 5 });
  // Pinned to this Sprint too: it stays in the row (the lane's card holds it).
  setSprint(topic(s, 'deposit'), 'now');
  assert.deepEqual(ids(sprintLayout(s, 'now', ['move']).lanes[0].columns.backlog), ['deposit']);
}

// ---- a lane with no tasks is a row, counts nothing, and a stale or unfit id is left out
{
  const s = make();
  const l = sprintLayout(s, 'now', ['plan', 'gone', 'van', 'plan']);
  assert.deepEqual(l.lanes.map((x) => x.card.topic.id), ['plan'], 'a deleted Node, a task (it is under a card) and a repeat make no lane');
  assert.deepEqual(sprintTally(s, 'now', ['plan']), { done: 0, total: 3 });
  assert.ok(canBeLane(s, 'now', 'move'));
  assert.ok(!canBeLane(s, 'now', 'van'), 'a task is not a card of the Sprint');
  assert.ok(!canBeLane(s, 'next', 'move'), 'a card of another Sprint');
  // A card taken off the Sprint is not a lane any more, whatever the box still lists.
  setSprint(topic(s, 'plan'), null);
  assert.deepEqual(sprintLayout(s, 'now', ['plan']).lanes, []);
}

// ---- the rows of a box: lanes after the cards (a row "Cards"), or after their area's row with Rows by area
{
  const s = make();
  const plain = sprintBoxRows(s, 'now', ['move', 'plan'], false);
  assert.deepEqual(plain.map((r) => [r.key, r.title]), [[CARDS_ROW, 'Cards'], ['lane:move', 'Move house'], ['lane:plan', 'Plan garden']]);
  assert.deepEqual(ids(plain[0].columns.backlog).sort(), ['float', 'read']);
  assert.equal(plain[1].lane?.topic.id, 'move');
  assert.equal(plain[1].lane?.progress?.total, 3, 'the row name shows how far its tasks are');
  // The list says the order of the rows.
  assert.deepEqual(sprintBoxRows(s, 'now', ['plan', 'move'], false).map((r) => r.key), [CARDS_ROW, 'lane:plan', 'lane:move']);
  // Only lanes: no row of plain cards.
  assert.deepEqual(sprintBoxRows(s, 'now', ['move', 'plan', 'read', 'float'], false).map((r) => r.key), ['lane:move', 'lane:plan', 'lane:read', 'lane:float']);
  // Rows by area: a lane sits after the row of its main branch (Home has only lanes: its row exists for them), floating last.
  const byArea = sprintBoxRows(s, 'now', ['move', 'plan', 'float'], true);
  assert.deepEqual(byArea.map((r) => r.key), ['lane:move', 'lane:plan', 'study', 'lane:float'], 'Home has no plain card left, so no row of its own; its lanes keep its place; a floating lane comes last');
  const mixed = sprintBoxRows(s, 'now', ['move'], true);
  assert.deepEqual(mixed.map((r) => r.key), ['home', 'lane:move', 'study', '~floating']);
  // With Rows by area on and no lane, the rows are the areas'.
  assert.deepEqual(sprintBoxRows(s, 'now', [], true).map((r) => r.key), ['home', 'study', '~floating']);
  // An ended or unknown Sprint has no rows.
  assert.deepEqual(sprintBoxRows(s, 'nope', ['move'], false), []);
}

// ---- the box's fields: lane list, style, folded rows
{
  const s = make();
  const box = addSprintBox(s, 'now', { x: 0, y: 0 }, 'box')!;
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top' }, 'a new box starts with the Top bar, as a new board does');
  assert.deepEqual([boxInfo(box)!.style, boxInfo(box)!.laneCards, boxInfo(box)!.foldedRows], ['top', [], []]);
  assert.equal(setBoxLaneCards(box, ['move', 'plan'], true), true);
  assert.deepEqual(boxInfo(box)!.laneCards, ['move', 'plan']);
  assert.equal(setBoxLaneCards(box, ['move'], true), false, 'already a lane: no change');
  assert.equal(setBoxLaneCards(box, ['read'], true, new Set(['plan'])), true);
  assert.deepEqual(boxInfo(box)!.laneCards, ['move', 'read'], 'a Node that is gone is dropped as it writes; a new lane goes last');
  assert.equal(setBoxLaneCards(box, ['move', 'read'], false), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top' }, 'no lane is no field');
  assert.equal(setBoxLaneCards(box, ['move'], false), false);
  assert.equal(setBoxStyle(box, 'left'), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now' }, 'Left column is no field');
  assert.equal(setBoxStyle(box, 'left'), false);
  assert.equal(boxInfo(box)!.style, 'left', 'a box saved before reads as the left column');
  assert.equal(setBoxStyle(box, 'top'), true);
  assert.equal(setBoxFoldedRows(box, ['lane:move']), true);
  assert.equal(setBoxFoldedRows(box, ['lane:move']), false);
  assert.deepEqual(boxInfo(box)!.foldedRows, ['lane:move']);
  assert.equal(setBoxLaneCards(box, ['move'], true), true);
  assert.equal(setBoxFoldedRows(box, ['lane:move', '~cards']), true);
  assert.equal(setBoxLaneCards(box, ['move'], false), true);
  assert.deepEqual(boxInfo(box)!.foldedRows, ['~cards'], 'shown as a card again: the row is not remembered as folded');
  assert.equal(setBoxFoldedRows(box, []), true);
  assert.equal('foldedRows' in (box[SPRINT_BOX_KEY] as object), false);
  // A field a newer Forma wrote stays.
  (box[SPRINT_BOX_KEY] as Record<string, unknown>).future = 7;
  setBoxLaneCards(box, ['move'], true);
  assert.equal((box[SPRINT_BOX_KEY] as Record<string, unknown>).future, 7);
  // Damaged values read as none.
  (box[SPRINT_BOX_KEY] as Record<string, unknown>).laneCards = 'x';
  (box[SPRINT_BOX_KEY] as Record<string, unknown>).style = 3;
  assert.deepEqual([boxInfo(box)!.laneCards, boxInfo(box)!.style], [[], 'left']);
}

// ---- the menu: Show as lane on cards, Show as card on lanes
{
  const s = make();
  const titles = (m: ReturnType<typeof sprintCardMenu>): string[] => m.map((e) => (typeof e === 'string' ? e : e.title));
  const on = sprintCardMenu(s.rootTopic, ['move'], { lane: { box: 'b', ids: ['move'], on: true } });
  assert.ok(titles(on).includes('Show as lane'));
  const entry = on.find((e) => typeof e !== 'string' && e.title === 'Show as lane') as { cmd: unknown };
  assert.deepEqual(entry.cmd, { do: 'sprint-lane', box: 'b', ids: ['move'], on: true });
  const off = sprintCardMenu(s.rootTopic, ['move'], { lane: { box: 'b', ids: ['move'], on: false } });
  assert.ok(titles(off).includes('Show as card') && !titles(off).includes('Show as lane'));
  assert.ok(!titles(sprintCardMenu(s.rootTopic, ['van'], { subtask: true })).some((t) => /lane|card$/.test(t) && t.startsWith('Show')), 'no entry without the option');
}

// ---- the view's step: one undo, the selection stays, a Node gone is dropped, the map and the pins do not move
{
  const d: XmindDoc = { entries: {}, sheets: [make()] };
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  host.open(d);
  const sheet0 = (): RawSheet => d.sheets[0];
  const B = host.addSprintBox('now', { x: 0, y: 0 })!;
  assert.ok(B);
  const boxInfoNow = () => boxInfo(findTopic(sheet0().rootTopic, B)!)!;
  host.send({ do: 'select', ids: ['read'] });
  const before = JSON.stringify(sheet0().rootTopic.children!.attached);
  assert.equal(host.setSprintBoxLaneCards(B, ['move', 'plan'], true), true);
  assert.deepEqual(boxInfoNow().laneCards, ['move', 'plan']);
  assert.deepEqual(host.selectedIds, ['read']);
  assert.equal(JSON.stringify(sheet0().rootTopic.children!.attached), before, 'the map did not move');
  assert.equal(host.setSprintBoxLaneCards(B, ['move'], true), false, 'no change, no step');
  host.undo();
  assert.deepEqual(boxInfoNow().laneCards, [], 'one undo');
  host.redo();
  assert.equal(host.setSprintBoxLaneCards(B, ['move'], false), true);
  assert.deepEqual(boxInfoNow().laneCards, ['plan']);
  assert.equal(host.setSprintBoxStyle(B, 'left'), true);
  assert.equal(boxInfoNow().style, 'left');
  host.undo();
  assert.equal(boxInfoNow().style, 'top');
  assert.equal(host.setSprintBoxFoldedRows(B, ['lane:plan']), true);
  assert.deepEqual(boxInfoNow().foldedRows, ['lane:plan']);
  host.undo();
  // The command from the menu does the same for the cards it names.
  host.send({ do: 'sprint-lane', box: B, ids: ['read'], on: true });
  assert.deepEqual(boxInfoNow().laneCards, ['plan', 'read']);
  // A task listed on a card, or a Node that is no card of this Sprint, is never written as a lane.
  host.send({ do: 'sprint-lane', box: B, ids: ['van', 'nowhere'], on: true });
  assert.deepEqual(boxInfoNow().laneCards, ['plan', 'read']);
  // Deleting a lane Node, then another change: the dead id leaves the list as it is written.
  host.send({ do: 'select', ids: ['plan'] });
  host.send({ do: 'delete' });
  host.setSprintBoxLaneCards(B, ['move'], true);
  assert.deepEqual(boxInfoNow().laneCards, ['read', 'move']);
}

// ---- the phone list: a lane's tasks are cards by status, each knows its lane (the lane is no row)
{
  const s = make();
  const groups = phoneGroups(sprintColumns(s, 'now', ['move']), true);
  const wip = groups.find((g) => g.status === 'wip')!;
  assert.deepEqual(wip.cards.map((c) => [c.topic.id, c.lane]), [['pack', 'Move house']]);
  assert.ok(!groups.flatMap((g) => g.cards).some((c) => c.topic.id === 'move'));
}

// ---- End Sprint: a lane goes to the next Sprint as one, and is still a lane in the next box
{
  const s = make();
  const old = addSprintBox(s, 'now', { x: 0, y: 0 }, 'old')!;
  setBoxLaneCards(old, ['move', 'read'], true);
  setTaskStatus(topic(s, 'read'), 'done', '2026-12-20');
  const r = endSprint(s, 'now', { choices: {}, startNext: false }, '2026-12-20');
  assert.ok('ended' in r);
  const fresh = boxOfSprint(s, 'next')!;
  assert.ok(fresh, 'the next Sprint got its box beside the ended one');
  assert.equal(sprintOf(topic(s, 'move')), 'next', 'the lane moved as one card');
  assert.deepEqual(boxInfo(fresh)!.laneCards, ['move'], 'a lane that moved is a lane in the next box; the done one stayed behind');
  assert.deepEqual(boxInfo(old)!.laneCards, ['move', 'read'], 'the ended box keeps what it showed');
  assert.deepEqual(sprintLayout(s, 'next', boxInfo(fresh)!.laneCards).lanes.map((l) => l.card.topic.id), ['move']);
  assert.deepEqual(ids(pinnedCards(s, 'next')).sort(), ['float', 'move', 'plan'], 'every card that was not done moved');
}
{
  // A lane sent back to Backlog is not carried; a next box that already existed takes it too, after its own lanes.
  const s = make();
  const old = addSprintBox(s, 'now', { x: 0, y: 0 }, 'old')!;
  const ahead = addSprintBox(s, 'next', { x: 900, y: 0 }, 'ahead')!;
  setBoxLaneCards(old, ['move', 'plan'], true);
  setBoxLaneCards(ahead, ['other'], true);
  endSprint(s, 'now', { choices: { plan: 'backlog' }, startNext: false }, '2026-12-20');
  assert.deepEqual(boxInfo(ahead)!.laneCards, ['other', 'move']);
}
