// A Node that stops being a parent (its child tasks are deleted, moved away or marked Reference) keeps the status
// it showed, and a manual status never comes back later. Run with `npm test`.

import assert from 'node:assert/strict';
import { ViewHost } from '../viewhost';
import { type RawTopic, type XmindDoc, findTopic } from '../xmind';
import { addChild } from '../edit';
import { TASK_KEY, manualOf, rolledStatus, settleTasks } from './model';

const leaf = (id: string, task?: Record<string, unknown>): RawTopic => ({ id, title: id, ...(task ? { [TASK_KEY]: task } : {}) });
const parent = (id: string, task: Record<string, unknown> | null, ...kids: RawTopic[]): RawTopic =>
  ({ id, title: id, ...(task ? { [TASK_KEY]: task } : {}), children: { attached: kids } });

const open = (...topics: RawTopic[]) => {
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => true,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 'sheet', rootTopic: { id: 'root', children: { attached: topics } } }] };
  host.open(doc);
  const root = (): RawTopic => host.doc!.sheets[0].rootTopic;
  return { host, root, topic: (id: string) => findTopic(root(), id)! };
};

// ------------------------------------------------ a manual status does not come back

{
  const { host, root, topic } = open(parent('p', { manual: 'done' }, leaf('x')));
  assert.equal(rolledStatus(topic('p')), 'done');
  host.send({ do: 'select', ids: ['x'] });
  host.send({ do: 'delete' });
  assert.equal(rolledStatus(topic('p')), 'done', 'the Node keeps the status it showed when its last task is deleted');
  const own = topic('p')[TASK_KEY] as Record<string, unknown>;
  assert.deepEqual(Object.keys(own).sort(), ['done', 'status'], 'as its own status, with no manual status left');
  assert.equal(own.status, 'done');
  assert.match(String(own.done), /^\d{4}-\d\d-\d\d$/);
  host.change(() => addChild(root(), 'p'));
  assert.equal(manualOf(topic('p')), null);
  assert.equal(rolledStatus(topic('p')), 'backlog', 'a task added later is read by Auto: the old manual status is gone');
  host.send({ do: 'undo' });
  host.send({ do: 'undo' });
  assert.deepEqual(topic('p')[TASK_KEY], { manual: 'done' }, 'one undo step brings back the task and the manual status together');
  assert.ok(findTopic(root(), 'x'));
  assert.equal(host.canUndo, false);
}
{
  // A file saved by 0.4.8 can already hold a manual status on a Node with no child tasks.
  const { host, root, topic } = open(leaf('p', { manual: 'done', status: 'wip' }));
  host.change(() => addChild(root(), 'p'));
  assert.equal(manualOf(topic('p')), null, 'it is dropped when the Node gets its first task');
  assert.equal(rolledStatus(topic('p')), 'backlog');
}

// ------------------------------------------------ an old status of its own does not come back

{
  // p was Done, then got a task: it shows Backlog. Marking that task Reference must not turn p Done again.
  const { host, topic } = open(parent('p', { status: 'done', done: '2026-01-01' }, leaf('x')));
  assert.equal(rolledStatus(topic('p')), 'backlog');
  host.send({ do: 'select', ids: ['x'] });
  host.send({ do: 'reference', on: true });
  assert.equal(rolledStatus(topic('p')), 'backlog', 'it keeps the status it showed');
  assert.equal(TASK_KEY in topic('p'), false, 'and the old Done is gone');
  host.send({ do: 'undo' });
  assert.deepEqual(topic('p')[TASK_KEY], { status: 'done', done: '2026-01-01' }, 'undo restores the file as it was');
}
{
  const { host, topic } = open(parent('p', null, leaf('x', { status: 'done' }), leaf('y', { status: 'wip' })));
  host.send({ do: 'select', ids: ['x', 'y'] });
  host.send({ do: 'delete' });
  assert.equal(rolledStatus(topic('p')), 'wip', 'Auto showed WIP, so the Node is WIP after its tasks are deleted');
}

// ------------------------------------------------ the rule alone

{
  const before = parent('root', null, parent('stay', { manual: 'wip' }, leaf('k')), leaf('plain', { status: 'done', done: '2026-02-02', rank: 'V3' }));
  const after = structuredClone(before);
  settleTasks(before, after, '2026-12-14');
  assert.deepEqual(after, before, 'nothing changes when no Node gains or loses its tasks');
}

{
  // Done takes the day its tasks were finished, not an older day left on the Node and not today.
  const before = parent('root', null, parent('p', { status: 'done', done: '2026-01-01' },
    leaf('x', { status: 'done', done: '2026-12-03' }), leaf('y', { status: 'done', done: '2026-12-05' })));
  const after = structuredClone(before);
  after.children!.attached![0].children = { attached: [] };
  settleTasks(before, after, '2026-12-14');
  assert.deepEqual(after.children!.attached![0][TASK_KEY], { status: 'done', done: '2026-12-05' });
}
{
  // What takes no status is left alone: the central topic, Reference material, what is under it, a note box.
  const kids = (): RawTopic[] => [leaf('k', { status: 'done' })];
  const before: RawTopic = { id: 'root', children: { attached: [
    parent('ref', { kind: 'reference', manual: 'wip' }, parent('under', null, ...kids())),
    parent('note', { manual: 'wip' }, ...kids()),
    parent('last', null, ...kids()),
  ] } };
  const after = structuredClone(before);
  const [ref, note] = after.children!.attached!;
  ref.children!.attached![0].children = { attached: [] };
  note.children = { attached: [] };
  after.children!.attached!.pop();
  const expected = structuredClone(after);
  settleTasks(before, after, '2026-12-14', (id) => id === 'note');
  assert.deepEqual(after, expected, 'no status is written on Reference material or a note box');
  after.children!.attached = [];
  settleTasks(before, after, '2026-12-14');
  assert.equal(TASK_KEY in after, false, 'nor on the central topic when its last Node is deleted');
}

console.log('ok - a Node that loses its tasks keeps the status it showed');
