// Sprint boxes (docs/design/sprint-module.md, M1): the box Node, one per Sprint, placed by its top-left corner, never a
// task, and each edit one undo step. No view in here. Run with `npm test`.

import assert from 'node:assert/strict';
import { ViewHost } from '../viewhost';
import { type RawSheet, type RawTopic, type XmindDoc, detachedOf, findTopic } from '../xmind';
import { layoutTree, type BranchPanels } from '../layout';
import { canBeBoard, setTaskStatus } from '../board/model';
import { priorityMenu, statusMenu } from '../viewmenu';
import { canMarkReference, takesStatus } from '../takes';
import { topicMenu } from '../mapview/menus';
import { NO_FILTER, candidates, sprintColumns } from './cards';
import { canPin, setSprint, sprintOf, sprintsOf } from './model';
import { FOLDED_WIDTH, SPRINT_BOX_KEY, addSprintBox, boxInfo, boxOfSprint, isSprintBox, boxDisplay, setBoxDisplay, setBoxLanes, setBoxOpen, setBoxSize, sprintBoxes, sprintsWithoutBox } from './box';

/** What boxInfo says of the Display choices when none is written. */
const NO_DISPLAY = { hidden: [], compact: false, showDone: false, doneOpen: [], foldedCards: [], laneCards: [], style: 'left', foldedRows: [] };
/** A box made by the view starts with the Top bar. */
const NEW = { ...NO_DISPLAY, style: 'top' };

const sheet = (): RawSheet => ({
  id: 's',
  formaSprints: [
    { id: 'old', name: 'Sprint 1', start: '2026-11-30', end: '2026-12-06', ended: '2026-12-07' },
    { id: 'older', name: 'Sprint 0', start: '2026-11-23', end: '2026-11-29', ended: '2026-11-30' },
    { id: 'now', name: 'Sprint 2', start: '2026-12-14', end: '2026-12-20' },
    { id: 'next', name: 'Sprint 3', start: '2026-12-21', end: '2026-12-27' },
  ],
  rootTopic: {
    id: 'root', title: 'Central',
    children: { attached: [{ id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1', formaTask: { sprint: 'now' } }, { id: 'a2', title: 'A2' }] } }] },
  },
});

// ---- a box is a floating Node of the central Node, at its top-left corner, one per Sprint
{
  const s = sheet();
  assert.deepEqual(sprintsWithoutBox(s).map((x) => x.id), ['now', 'next', 'old', 'older'], 'open ones first (current, next), then ended ones, latest first');
  const box = addSprintBox(s, 'now', { x: 300.04, y: -120 }, 'box1');
  assert.ok(box);
  assert.equal(box.title, 'Sprint 2', 'the Node carries the Sprint name: an older Forma, XMind or a phone show a Node with that name');
  assert.deepEqual(box.position, { x: 300, y: -120 });
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top' });
  assert.deepEqual(detachedOf(s.rootTopic).map((t) => t.id), ['box1']);
  assert.equal(addSprintBox(s, 'now', { x: 0, y: 0 }), null, 'a Sprint has one box');
  assert.equal(addSprintBox(s, 'nowhere', { x: 0, y: 0 }), null, 'a Sprint this file does not have has none');
  assert.equal(detachedOf(s.rootTopic).length, 1);
  assert.equal(boxOfSprint(s, 'now')?.id, 'box1');
  assert.equal(boxOfSprint(s, 'next'), null);
  assert.deepEqual(sprintsWithoutBox(s).map((x) => x.id), ['next', 'old', 'older']);
  // A second box of the same Sprint (a hand edit) is drawn as a plain Node; one naming no Sprint here is no box drawn.
  detachedOf(s.rootTopic).push({ id: 'box2', title: 'Copy', [SPRINT_BOX_KEY]: { sprint: 'now' } }, { id: 'box3', title: 'Gone', [SPRINT_BOX_KEY]: { sprint: 'gone' } });
  assert.deepEqual(sprintBoxes(s).map((b) => b.topic.id), ['box1']);
  assert.ok(isSprintBox(findTopic(s.rootTopic, 'box2')) && isSprintBox(findTopic(s.rootTopic, 'box3')), 'but they are still no tasks');
}

// ---- its size, set by the corner, is kept in the box field; damaged values read as automatic
{
  const s = sheet();
  const box = addSprintBox(s, 'now', { x: 0, y: 0 }, 'b')!;
  assert.deepEqual(boxInfo(box), { sprint: 'now', width: null, height: null, lanes: false, open: false, ...NEW });
  assert.equal(setBoxSize(box, 801.4, 333), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top', width: 801, height: 333 });
  assert.equal(setBoxSize(box, 801, 333), false, 'the same size is no change');
  assert.equal(setBoxSize(box, 10, null), true);
  assert.deepEqual(boxInfo(box), { sprint: 'now', width: 480, height: null, lanes: false, open: false, ...NEW }, 'never narrower than three columns');
  assert.equal(setBoxSize(box, null, null), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top' }, 'automatic again: nothing left behind');
  box[SPRINT_BOX_KEY] = { sprint: 'now', width: 'wide', height: -4, other: 1 };
  assert.deepEqual(boxInfo(box), { sprint: 'now', width: null, height: null, lanes: false, open: false, ...NO_DISPLAY });
  assert.equal(setBoxSize(box, 600, null), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', other: 1, width: 600 }, 'fields this build does not know are kept');
}

// ---- a box is no task: not pinned, no status, priority or Reference, never a board, not a card to add
{
  const s = sheet();
  const root = s.rootTopic;
  const box = addSprintBox(s, 'now', { x: 0, y: 0 }, 'b')!;
  assert.equal(canPin(root, box), false);
  assert.equal(takesStatus(root, box), false);
  assert.equal(canMarkReference(root, box), false);
  assert.equal(canBeBoard(root, box), false);
  assert.equal(statusMenu(root, ['b']), null);
  assert.equal(priorityMenu(root, ['b']), null);
  assert.ok(!candidates(s, 'now', { ...NO_FILTER, notDone: false }).some((c) => c.topic.id === 'b'), 'not a card that can be added');
  assert.ok(!candidates(s, 'next', { ...NO_FILTER, notDone: false }).some((c) => c.topic.id === 'b'));
  // Even pinned by a hand edit, it is no card of the Sprint.
  setSprint(box, 'now');
  assert.ok(!Object.values(sprintColumns(s, 'now')).flat().some((c) => c.topic.id === 'b'));
  assert.deepEqual(Object.values(sprintColumns(s, 'now')).flat().map((c) => c.topic.id), ['a1']);
}

// ---- the box's own menu: no Node items, End Sprint for the one that runs, Delete
{
  const s = sheet();
  addSprintBox(s, 'now', { x: 0, y: 0 }, 'b');
  addSprintBox(s, 'next', { x: 600, y: 0 }, 'n');
  const boxes = layoutTree(s.rootTopic, () => ({ w: 60, h: 20 }));
  const titles = (id: string) => topicMenu(s.rootTopic, boxes, [id], boxes.find((b) => b.id === id)!, sprintsOf(s).filter((x) => !x.ended), true)
    .filter((e) => e !== '-').map((e) => (e as { title: string }).title);
  assert.deepEqual(titles('b'), ['End Sprint…', 'Delete']);
  assert.deepEqual(titles('n'), ['Delete'], 'the Sprint made ahead cannot end yet');
}

// ---- layout: a panel with a 0×0 anchor sits with its top-left corner on its position, whatever its size
{
  const s = sheet();
  addSprintBox(s, 'now', { x: -500, y: 100 }, 'b');
  const measure = () => ({ w: 60, h: 20 });
  let size = { w: 700, h: 300 };
  const panels: BranchPanels = { right: null, measure: (t: RawTopic) => (t.id === 'b' ? { ...size, anchor: { w: 0, h: 0 } } : undefined) };
  let b = layoutTree(s.rootTopic, measure, undefined, panels).find((x) => x.id === 'b')!;
  assert.deepEqual([b.x, b.y, b.w, b.h, b.panel, b.floating], [-500, 100, 700, 300, true, true], 'left of the root too: no mirroring');
  size = { w: 900, h: 420 };
  b = layoutTree(s.rootTopic, measure, undefined, panels).find((x) => x.id === 'b')!;
  assert.deepEqual([b.x, b.y], [-500, 100], 'growing keeps the corner');
}

// ---- the edits through the host: each one undo step, saved; deleting a box leaves the Sprint and its pins
{
  const calls: string[] = [];
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => calls.push('render'), save: () => calls.push('save'), edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  const d: XmindDoc = { entries: {}, sheets: [{ id: 's', rootTopic: { id: 'root', title: 'C', children: { attached: [{ id: 'a', title: 'A' }] } } }] };
  host.open(d);
  host.send({ do: 'select', ids: ['a'] });
  // New Sprint with its box, from the menu with the Node selected: one step makes the Sprint, the pin and the box.
  const r = host.createSprint({ start: '2026-12-14' }, ['a'], '2026-12-14', { x: 400, y: -50 });
  assert.ok('sprint' in r);
  const sheet0 = () => d.sheets[0];
  const box = boxOfSprint(sheet0(), r.sprint.id)!;
  assert.ok(box);
  assert.deepEqual(box.position, { x: 400, y: -50 });
  assert.equal(sprintOf(findTopic(sheet0().rootTopic, 'a')!), r.sprint.id);
  host.undo();
  assert.equal(sprintsOf(sheet0()).length, 0);
  assert.equal(detachedOf(sheet0().rootTopic).length, 0, 'one undo takes back the box too');
  host.redo();
  const boxId = boxOfSprint(sheet0(), r.sprint.id)!.id;
  // Delete removes only the box.
  host.send({ do: 'select', ids: [boxId] });
  host.send({ do: 'delete' });
  assert.equal(boxOfSprint(sheet0(), r.sprint.id), null);
  assert.equal(sprintsOf(sheet0()).length, 1, 'the Sprint stays');
  assert.equal(sprintOf(findTopic(sheet0().rootTopic, 'a')!), r.sprint.id, 'and so do its pins');
  // Show Sprint puts it back, selected; the same Sprint gets no second box.
  const again = host.addSprintBox(r.sprint.id, { x: 10, y: 20 });
  assert.ok(again);
  assert.deepEqual(host.selectedIds, [again]);
  assert.equal(host.addSprintBox(r.sprint.id, { x: 0, y: 0 }), null);
  host.undo();
  assert.equal(boxOfSprint(sheet0(), r.sprint.id), null, 'one undo');
  host.redo();
  // The corner: one step, the selection stays.
  host.send({ do: 'select', ids: ['a'] });
  calls.length = 0;
  assert.equal(host.setSprintBoxSize(again!, 700, null), true);
  assert.deepEqual(boxInfo(findTopic(sheet0().rootTopic, again!)!), { sprint: r.sprint.id, width: 700, height: null, lanes: false, open: false, ...NEW });
  assert.ok(calls.includes('save'));
  assert.deepEqual(host.selectedIds, ['a']);
  assert.equal(host.setSprintBoxSize(again!, 700, null), false);
  host.undo();
  assert.deepEqual(boxInfo(findTopic(sheet0().rootTopic, again!)!), { sprint: r.sprint.id, width: null, height: null, lanes: false, open: false, ...NEW });
  // Rows by area: a field of the box, one undo step, the selection stays, the size kept.
  assert.equal(boxInfo(findTopic(sheet0().rootTopic, again!)!)!.lanes, false);
  host.send({ do: 'select', ids: ['a'] });
  host.setSprintBoxSize(again!, 700, null);
  assert.equal(host.setSprintBoxLanes(again!, true), true);
  assert.deepEqual(boxInfo(findTopic(sheet0().rootTopic, again!)!), { sprint: r.sprint.id, width: 700, height: null, lanes: true, open: false, ...NEW });
  assert.deepEqual(host.selectedIds, ['a']);
  assert.equal(host.setSprintBoxLanes(again!, true), false, 'no change, no step');
  host.setSprintBoxSize(again!, null, null);
  assert.equal(setBoxLanes(findTopic(sheet0().rootTopic, again!)!, true), false, 'already on: no change whatever the key order');
  assert.equal(boxInfo(findTopic(sheet0().rootTopic, again!)!)!.lanes, true, 'the size set again keeps the rows');
  host.undo();
  host.undo();
  assert.equal(boxInfo(findTopic(sheet0().rootTopic, again!)!)!.lanes, false, 'one undo');
  assert.deepEqual(findTopic(sheet0().rootTopic, again!)![SPRINT_BOX_KEY], { sprint: r.sprint.id, style: 'top', width: 700 }, 'off is no field');
  host.redo();
  assert.equal(setBoxLanes(findTopic(sheet0().rootTopic, again!)!, false), true);
  assert.equal(boxInfo(findTopic(sheet0().rootTopic, again!)!)!.lanes, false);
  host.undo();
  host.undo();
  // A status set on a selection holding the box leaves the box alone.
  host.send({ do: 'select', ids: ['a', again!] });
  host.send({ do: 'status', status: 'wip' });
  assert.equal(findTopic(sheet0().rootTopic, again!)!.formaTask, undefined);
  host.send({ do: 'priority', priority: 1 });
  assert.equal(findTopic(sheet0().rootTopic, again!)!.formaTask, undefined);
  assert.equal(setTaskStatus(findTopic(sheet0().rootTopic, 'a')!, 'wip', '2026-12-14'), false, 'the Node took it');
}
{
  // M3: an ended Sprint's box is a record card, shut until opened; whether it is open is a field of the box.
  const s = sheet();
  const box = addSprintBox(s, 'old', { x: 0, y: 0 }, 'ended')!;
  assert.equal(boxInfo(box)!.open, false, 'shut at first');
  assert.equal(setBoxOpen(box, true), true);
  assert.equal(boxInfo(box)!.open, true);
  assert.equal(setBoxOpen(box, true), false, 'no change');
  assert.equal(setBoxLanes(box, true), true);
  assert.equal(setBoxSize(box, 800, null), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'old', style: 'top', open: true, lanes: true, width: 800 }, 'the size and rows keep it open');
  assert.equal(setBoxOpen(box, false), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'old', style: 'top', lanes: true, width: 800 }, 'shut is no field');
  assert.ok(FOLDED_WIDTH >= 300 && FOLDED_WIDTH < 480, 'a record card is narrower than a Sprint box');
  // Through the host: one undo step, the selection stays.
  const doc: XmindDoc = { entries: {}, sheets: [sheet()] };
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  host.open(doc);
  const id = host.addSprintBox('old', { x: 5, y: 6 })!;
  host.send({ do: 'select', ids: ['a'] });
  assert.equal(host.setSprintBoxOpen(id, true), true);
  assert.equal(boxInfo(findTopic(doc.sheets[0].rootTopic, id)!)!.open, true);
  assert.deepEqual(host.selectedIds, ['a']);
  assert.equal(host.setSprintBoxOpen(id, true), false, 'no change, no step');
  host.undo();
  assert.equal(boxInfo(findTopic(doc.sheets[0].rootTopic, id)!)!.open, false, 'one undo');
}

// ---- Display choices of a box: what its cards show, the same choices as a board's (hidden fields, compact, Done subtasks)
{
  const s = sheet();
  const box = addSprintBox(s, 'now', { x: 0, y: 0 }, 'box1')!;
  assert.deepEqual(boxInfo(box), { sprint: 'now', width: null, height: null, lanes: false, open: false, ...NEW }, 'the defaults: everything shown, done subtasks folded');
  assert.equal(setBoxDisplay(box, {}), false, 'no choice, no change');
  assert.equal(setBoxDisplay(box, { hidden: [], compact: false }), false, 'the defaults again: nothing is written');
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top' }, 'a box on the defaults has no display fields (older Forma files stay as they are)');
  assert.equal(setBoxDisplay(box, { hidden: ['priority'], compact: true, doneOpen: ['a1'] }), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top', hidden: ['priority'], compact: true, doneOpen: ['a1'] });
  const shown = boxDisplay(boxInfo(box)!);
  assert.deepEqual([shown.hidden, shown.compact, shown.showDone, shown.doneOpen], [['priority'], true, false, ['a1']]);
  // It keeps what else the box says, and what a newer Forma wrote.
  setBoxSize(box, 600, 300);
  (box[SPRINT_BOX_KEY] as Record<string, unknown>).future = 1;
  assert.equal(setBoxDisplay(box, { showDone: true }), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top', hidden: ['priority'], compact: true, doneOpen: ['a1'], showDone: true, width: 600, height: 300, future: 1 });
  // Back to the defaults removes the fields again.
  assert.equal(setBoxDisplay(box, { hidden: [], compact: false, showDone: false, doneOpen: [] }), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top', width: 600, height: 300, future: 1 });
  // Damaged data reads as the defaults; rows by area and size are not touched by it.
  box[SPRINT_BOX_KEY] = { sprint: 'now', hidden: 'priority', compact: 'yes', doneOpen: [3, 'x'], lanes: true };
  const bad = boxDisplay(boxInfo(box)!);
  assert.deepEqual([bad.hidden, bad.compact, bad.doneOpen], [[], false, ['x']]);
  assert.equal(boxInfo(box)!.lanes, true);
  // A Node that is no box has no display to set.
  assert.equal(setBoxDisplay(findTopic(s.rootTopic, 'a')!, { compact: true }), false);
}
// ---- The fold of a card's subtasks (the ▸/▾ at its top right): the ids of the folded cards, in the file; none is the default.
{
  const s = sheet();
  const box = addSprintBox(s, 'now', { x: 0, y: 0 }, 'box1')!;
  assert.equal(boxInfo(box)!.foldedCards.length, 0, 'open by default: no field');
  assert.equal(setBoxDisplay(box, { foldedCards: ['a'] }), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top', foldedCards: ['a'] });
  assert.deepEqual(boxDisplay(boxInfo(box)!).folded, [], 'a board\'s lane folds are not the cards\' folds');
  assert.equal(setBoxDisplay(box, { foldedCards: ['a'] }), false, 'the same again changes nothing');
  assert.equal(setBoxDisplay(box, { compact: true }), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top', compact: true, foldedCards: ['a'] }, 'other choices keep it');
  assert.equal(setBoxDisplay(box, { foldedCards: [] }), true);
  assert.deepEqual(box[SPRINT_BOX_KEY], { sprint: 'now', style: 'top', compact: true }, 'open again: the field is gone');
  box[SPRINT_BOX_KEY] = { sprint: 'now', foldedCards: 'a' };
  assert.deepEqual(boxInfo(box)!.foldedCards, [], 'damaged data reads as open');
}
{
  // One undo step, the selection stays (ViewHost).
  const doc: XmindDoc = { entries: {}, sheets: [sheet()] };
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  host.open(doc);
  const id = host.addSprintBox('old', { x: 5, y: 6 })!;
  host.send({ do: 'select', ids: ['a'] });
  assert.equal(host.setSprintBoxDisplay(id, { compact: true }), true);
  assert.equal(boxDisplay(boxInfo(findTopic(doc.sheets[0].rootTopic, id)!)!).compact, true);
  assert.deepEqual(host.selectedIds, ['a']);
  assert.equal(host.setSprintBoxDisplay(id, { compact: true }), false, 'no change, no step');
  host.undo();
  assert.equal(boxDisplay(boxInfo(findTopic(doc.sheets[0].rootTopic, id)!)!).compact, false, 'one undo');
}
console.log('sprint box ok');
