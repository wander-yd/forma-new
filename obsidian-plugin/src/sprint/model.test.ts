// Sprints, part S1 (docs/design/sprint-view.md): the list a file keeps, the pin on a Node, and the rules around
// them. No view in any of it. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, XmindDoc, findTopic, readXmind, writeXmind } from '../xmind';
import { setReference, settleTasks, setStatus, taskOf } from '../board/model';
import { Sprint, addSprint, canPin, nextSprintName, currentSprint, nextSprint, openSprints, pinMap, setSprint, sprintOf, sprintsOf, weekOf } from './model';

const sheet = (extra: Partial<RawSheet> = {}): RawSheet => ({
  id: 's', rootTopic: {
    id: 'root', title: 'Central',
    children: { attached: [
      { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }, { id: 'a2', title: 'A2' }] } },
      { id: 'ref', title: 'Notes', formaTask: { kind: 'reference' }, children: { attached: [{ id: 'r1', title: 'R1' }] } },
    ], detached: [{ id: 'float', title: 'Floating' }] },
  },
  ...extra,
});
const topic = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;

// ---- the week a new Sprint starts with: Monday to Sunday (decided 2026-12-09, 2026-12-14)
assert.deepEqual(weekOf('2026-12-14'), { start: '2026-12-14', end: '2026-12-20' }, 'a Monday starts its own week');
assert.deepEqual(weekOf('2026-12-17'), { start: '2026-12-14', end: '2026-12-20' }, 'midweek');
assert.deepEqual(weekOf('2026-12-20'), { start: '2026-12-14', end: '2026-12-20' }, 'a Sunday ends its week');
assert.deepEqual(weekOf('2026-12-31'), { start: '2026-12-28', end: '2027-01-03' }, 'a week can cross the new year');

// ---- creating Sprints
{
  const s = sheet();
  assert.deepEqual(sprintsOf(s), [], 'a file with no Sprints has none');
  assert.ok(!('formaSprints' in s), 'and has no field for them');
  const r = addSprint(s, {}, '2026-12-16', 'one');
  assert.ok('sprint' in r);
  assert.deepEqual(r.sprint, { id: 'one', name: 'Sprint 1', start: '2026-12-14', end: '2026-12-20' }, 'defaults: numbered name, this Mon to Sun, no goal');
  assert.deepEqual(sprintsOf(s), [r.sprint]);
  assert.equal(currentSprint(s)?.id, 'one');
  assert.equal(nextSprint(s), null);
  // A second one is the next Sprint; a third is refused (one runs, one is made ahead).
  const r2 = addSprint(s, { name: ' Launch ', start: '2026-12-21', end: '2026-12-27', goal: ' Ship it ' }, '2026-12-16', 'two');
  assert.ok('sprint' in r2);
  assert.deepEqual(r2.sprint, { id: 'two', name: 'Launch', start: '2026-12-21', end: '2026-12-27', goal: 'Ship it' });
  assert.equal(currentSprint(s)?.id, 'one');
  assert.equal(nextSprint(s)?.id, 'two');
  assert.deepEqual(addSprint(s, {}, '2026-12-16', 'three'), { error: 'full' });
  assert.equal(sprintsOf(s).length, 2, 'a refused Sprint leaves no trace');
  // An empty goal is no goal; a start alone makes a week from it.
  const t = sheet();
  const r3 = addSprint(t, { start: '2026-12-30', goal: '  ' }, '2026-12-16', 'x');
  assert.ok('sprint' in r3);
  assert.deepEqual(r3.sprint, { id: 'x', name: 'Sprint 1', start: '2026-12-30', end: '2027-01-05' });
}
{
  // Bad dates are refused, and nothing is written.
  const s = sheet();
  assert.deepEqual(addSprint(s, { start: '2026-12-20', end: '2026-12-14' }, '2026-12-16'), { error: 'dates' }, 'the end before the start');
  assert.deepEqual(addSprint(s, { start: 'tomorrow' }, '2026-12-16'), { error: 'dates' });
  assert.deepEqual(addSprint(s, { start: '2026-02-31', end: '2026-03-02' }, '2026-12-16'), { error: 'dates' }, 'a day that is not on the calendar');
  assert.ok(!('formaSprints' in s));
  assert.ok('sprint' in addSprint(s, { start: '2026-12-14', end: '2026-12-14' }, '2026-12-16'), 'a one-day Sprint is fine');
}
{
  // Names stay different from each other; an id is made when none is given.
  const s = sheet();
  const a = addSprint(s, {}, '2026-12-16');
  const b = addSprint(s, { start: '2026-12-21' }, '2026-12-16');
  assert.ok('sprint' in a && 'sprint' in b);
  assert.notEqual(a.sprint.id, b.sprint.id);
  assert.ok(a.sprint.id.length >= 8, 'ids are long enough to stay unique across files later');
  assert.deepEqual(sprintsOf(s).map((x) => x.name), ['Sprint 1', 'Sprint 2']);
}

// ---- which Sprint is current: the open ones, by start date
{
  const s = sheet({ formaSprints: [
    { id: 'old', name: 'Old', start: '2026-12-01', end: '2026-12-07', ended: '2026-12-08' },
    { id: 'later', name: 'Later', start: '2026-12-21', end: '2026-12-27' },
    { id: 'now', name: 'Now', start: '2026-12-14', end: '2026-12-20' },
  ] });
  assert.deepEqual(openSprints(s).map((x) => x.id), ['now', 'later'], 'an ended Sprint is not open; the rest go by start date');
  assert.equal(currentSprint(s)?.id, 'now');
  assert.equal(nextSprint(s)?.id, 'later');
}

// ---- damaged data never breaks a file
{
  const s = sheet({ formaSprints: [null, 'x', { id: 7 }, { id: 'ok', name: 'Ok', start: '2026-12-14', end: '2026-12-20' }, { id: 'bad', name: 'Bad', start: 'soon', end: 'later' }] });
  assert.deepEqual(sprintsOf(s).map((x) => x.id), ['ok'], 'only whole Sprints are read');
  assert.deepEqual(sprintsOf(sheet({ formaSprints: 'junk' })), []);
}

// ---- the list is saved with the file, and a Forma that does not know it keeps it
{
  const s = sheet();
  addSprint(s, { goal: 'Plan' }, '2026-12-16', 'one');
  setSprint(topic(s, 'a1'), 'one');
  const doc: XmindDoc = { sheets: [s], entries: {} };
  const back = readXmind(writeXmind(doc));
  assert.deepEqual(sprintsOf(back.sheets[0]), sprintsOf(s));
  assert.equal(sprintOf(topic(back.sheets[0], 'a1')), 'one');
}

// ---- the pin on a Node: one value, formaTask.sprint
{
  const s = sheet();
  const a1 = topic(s, 'a1');
  assert.equal(sprintOf(a1), null);
  assert.equal(setSprint(a1, 'one'), true);
  assert.deepEqual(a1.formaTask, { sprint: 'one' });
  assert.equal(setSprint(a1, 'one'), false, 'the same pin again changes nothing');
  assert.equal(setSprint(a1, 'two'), true, 'a pin to another Sprint replaces it: a card is in one Sprint');
  assert.equal(sprintOf(a1), 'two');
  assert.equal(setSprint(a1, null), true);
  assert.ok(!('formaTask' in a1), 'taking the pin off leaves no trace');
  assert.equal(setSprint(a1, null), false);
  // The other task fields stay.
  const b = { id: 'b', formaTask: { status: 'wip', rank: 'm' } } as RawTopic;
  setSprint(b, 'one');
  assert.deepEqual(b.formaTask, { status: 'wip', rank: 'm', sprint: 'one' });
  setSprint(b, null);
  assert.deepEqual(b.formaTask, { status: 'wip', rank: 'm' });
  // A damaged pin reads as none.
  assert.equal(sprintOf({ id: 'c', formaTask: { sprint: 5 } } as unknown as RawTopic), null);
  assert.equal(sprintOf({ id: 'c', formaTask: 'junk' } as unknown as RawTopic), null);
}

// ---- what can be pinned: any Node, at any level (decided 2026-12-14). Not the centre, not Reference.
{
  const s = sheet();
  const root = s.rootTopic;
  assert.equal(canPin(root, topic(s, 'a')), true, 'a branch');
  assert.equal(canPin(root, topic(s, 'a1')), true, 'a task under it');
  assert.equal(canPin(root, topic(s, 'float')), true, 'a floating Node');
  assert.equal(canPin(root, root), false, 'the central Node is no task');
  assert.equal(canPin(root, topic(s, 'ref')), false, 'Reference material');
  assert.equal(canPin(root, topic(s, 'r1')), false, 'and what is under it');
  assert.equal(canPin(root, null), false);
}

// ---- a pin stays when the Node gets children, and when it loses them
{
  const before = sheet();
  setSprint(topic(before, 'a1'), 'one');
  const after: RawSheet = JSON.parse(JSON.stringify(before));
  (topic(after, 'a1').children ??= {}).attached = [{ id: 'sub', title: 'Sub' }];
  settleTasks(before.rootTopic, after.rootTopic, '2026-12-14');
  assert.equal(sprintOf(topic(after, 'a1')), 'one', 'a Node that grows subtasks keeps its pin');
  // And back: the subtasks go, the Node takes the status it showed, the pin is still there.
  const gone: RawSheet = JSON.parse(JSON.stringify(after));
  delete topic(gone, 'a1').children;
  settleTasks(after.rootTopic, gone.rootTopic, '2026-12-14');
  assert.equal(sprintOf(topic(gone, 'a1')), 'one');
}
{
  // Setting a status keeps the pin (and the pin keeps the status).
  const t = { id: 't' } as RawTopic;
  setSprint(t, 'one');
  setStatus(t, 'done', '2026-12-14');
  assert.deepEqual(t.formaTask, { sprint: 'one', status: 'done', done: '2026-12-14' });
  setStatus(t, 'backlog', '2026-12-14');
  assert.deepEqual(t.formaTask, { sprint: 'one' });
}

// ---- Reference is no task: marking a pinned Node as Reference takes its pin off
{
  const t = { id: 't', formaTask: { sprint: 'one', status: 'wip' } } as RawTopic;
  assert.equal(setReference(t, true), true);
  assert.deepEqual(taskOf(t), { kind: 'reference', status: 'wip' }, 'the pin goes, the rest stays');
  assert.equal(setReference(t, false), true);
  assert.equal(sprintOf(t), null, 'making it a task again does not bring the pin back');
}

// ---- the pins that show: a Node pinned to an open Sprint of this file
{
  const s = sheet();
  addSprint(s, {}, '2026-12-16', 'one');
  s.formaSprints = [...sprintsOf(s), { id: 'done', name: 'Done', start: '2026-12-01', end: '2026-12-07', ended: '2026-12-08' } satisfies Sprint];
  setSprint(topic(s, 'a'), 'one');
  setSprint(topic(s, 'a1'), 'one');
  setSprint(topic(s, 'a2'), 'done');
  setSprint(topic(s, 'float'), 'elsewhere');
  const pins = pinMap(s);
  assert.deepEqual([...pins].sort(), [['a', 'one'], ['a1', 'one']], 'ended Sprints and Sprints this file does not have show no pin');
}
// ---- the name offered is the name given, damaged entries and taken names included
{
  const s = sheet({ formaSprints: [{ id: 'bad', name: 'Bad', start: 'soon', end: 'later' }, { id: 'one', name: 'Sprint 2', start: '2026-12-14', end: '2026-12-20', ended: '2026-12-21' }] });
  assert.equal(nextSprintName(s), 'Sprint 3', 'the damaged entry is not counted, the taken name is skipped');
  const r = addSprint(s, {}, '2026-12-22', 'x');
  assert.ok('sprint' in r);
  assert.equal(r.sprint.name, nextSprintName(sheet({ formaSprints: [{ id: 'one', name: 'Sprint 2', start: '2026-12-14', end: '2026-12-20', ended: '2026-12-21' }] })));
}

// ---- a pin under Reference material shows nothing (and comes back if the branch is a task again)
{
  const s = sheet();
  addSprint(s, {}, '2026-12-16', 'one');
  setSprint(topic(s, 'a1'), 'one');
  assert.deepEqual([...pinMap(s).keys()], ['a1']);
  setReference(topic(s, 'a'), true);
  assert.deepEqual([...pinMap(s).keys()], [], 'its subtask is under Reference now: no pin shows');
  setReference(topic(s, 'a'), false);
  assert.deepEqual([...pinMap(s).keys()], ['a1'], 'a task again: the pin shows again');
}
console.log('sprint model ok');
