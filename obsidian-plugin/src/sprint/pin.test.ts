// Pinning from the open file: the commands, their undo, and the menu entries. Run with `npm test`.

import assert from 'node:assert/strict';
import { ViewHost, type MenuEntry } from '../viewhost';
import { findTopic, type XmindDoc } from '../xmind';
import { topicMenu, cardMenu } from '../mapview/menus';
import { layoutTree } from '../layout';
import { sprintCardMenu, sprintItems } from './menu';
import { Sprint, currentSprint, sprintOf, sprintsOf } from './model';

const doc = (): XmindDoc => ({ entries: {}, sheets: [{ id: 's', rootTopic: {
  id: 'root', title: 'Central',
  children: { attached: [
    { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }, { id: 'a2', title: 'A2' }] } },
    { id: 'ref', title: 'Notes', formaTask: { kind: 'reference' } },
  ] },
} }] });

const make = () => {
  const calls: string[] = [];
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => calls.push('render'), save: () => calls.push('save'),
    edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: (m) => calls.push('notice ' + m),
  });
  const d = doc();
  host.open(d);
  const pin = (id: string) => sprintOf(findTopic(d.sheets[0].rootTopic, id)!);
  return { host, d, calls, pin };
};

// ---- creating a Sprint is one undo step, and can pin the selection in the same step
{
  const { host, d, calls, pin } = make();
  host.send({ do: 'select', ids: ['a1', 'ref', 'root'] });
  calls.length = 0;
  const r = host.createSprint({ name: 'First', start: '2026-12-14', end: '2026-12-20', goal: 'Go' }, ['a1', 'ref', 'root'], '2026-12-14');
  assert.ok('sprint' in r);
  const id = r.sprint.id;
  assert.equal(currentSprint(d.sheets[0])?.name, 'First');
  assert.equal(pin('a1'), id, 'the selected Node is pinned');
  assert.equal(pin('ref'), null, 'Reference is not');
  assert.equal(pin('root'), null, 'neither is the central Node');
  assert.ok(calls.includes('save') && calls.includes('render'));
  assert.deepEqual(host.selectedIds, ['a1', 'ref', 'root'], 'the selection stays');
  host.undo();
  assert.deepEqual(sprintsOf(d.sheets[0]), [], 'one undo takes back the Sprint and the pin');
  assert.equal(pin('a1'), null);
  assert.ok(!('formaSprints' in d.sheets[0]));
  host.redo();
  assert.equal(pin('a1'), id);
  // A refused Sprint changes nothing and is no undo step.
  const full = make();
  full.host.createSprint({}, [], '2026-12-14');
  full.host.createSprint({ start: '2026-12-21' }, [], '2026-12-14');
  const again = full.host.createSprint({ start: '2026-12-28' }, [], '2026-12-14');
  assert.deepEqual(again, { error: 'full' });
  assert.equal(sprintsOf(full.d.sheets[0]).length, 2);
}

// ---- the Nodes pinned are the ones named when the window opened, not the selection at Create
{
  const { host, pin } = make();
  host.send({ do: 'select', ids: ['a2'] });
  const r = host.createSprint({ start: '2026-12-14' }, ['a1'], '2026-12-14');
  assert.ok('sprint' in r);
  assert.equal(pin('a1'), r.sprint.id);
  assert.equal(pin('a2'), null);
  assert.deepEqual(host.selectedIds, ['a2'], 'the selection is left as it is');
}

// ---- pin and unpin the selection
{
  const { host, d, pin } = make();
  const s = host.createSprint({ start: '2026-12-14' }, [], '2026-12-14');
  const n = host.createSprint({ start: '2026-12-21' }, [], '2026-12-14');
  assert.ok('sprint' in s && 'sprint' in n);
  host.send({ do: 'select', ids: ['a', 'a1', 'ref'] });
  host.send({ do: 'sprint-pin', sprint: s.sprint.id });
  assert.deepEqual([pin('a'), pin('a1'), pin('ref')], [s.sprint.id, s.sprint.id, null], 'every Node that can be pinned is; a Node and its subtask can both be');
  host.send({ do: 'select', ids: ['a1'] });
  host.send({ do: 'sprint-pin', sprint: n.sprint.id });
  assert.equal(pin('a1'), n.sprint.id, 'to the next Sprint: it moves, a card is in one Sprint');
  assert.equal(pin('a'), s.sprint.id);
  host.undo();
  assert.equal(pin('a1'), s.sprint.id, 'one undo');
  host.send({ do: 'select', ids: ['a', 'a1'] });
  host.send({ do: 'sprint-pin', sprint: null });
  assert.deepEqual([pin('a'), pin('a1')], [null, null]);
  assert.ok(!('formaTask' in findTopic(d.sheets[0].rootTopic, 'a')!), 'no trace left');
  // A Sprint this file does not have is not a place to pin to, and neither is an ended one.
  host.send({ do: 'select', ids: ['a1'] });
  let before = JSON.stringify(d.sheets);
  host.send({ do: 'sprint-pin', sprint: 'nowhere' });
  assert.equal(JSON.stringify(d.sheets), before);
  d.sheets[0].formaSprints = [...sprintsOf(d.sheets[0]), { id: 'old', name: 'Old', start: '2026-12-01', end: '2026-12-07', ended: '2026-12-08' }];
  before = JSON.stringify(d.sheets);
  host.send({ do: 'sprint-pin', sprint: 'old' });
  assert.equal(JSON.stringify(d.sheets), before);
  assert.equal(pin('a1'), null);
}

// ---- the Sprint tab's edits: add many Nodes at once, and set a status from a drag
{
  const { host, d, pin } = make();
  const s = host.createSprint({ start: '2026-12-14' }, [], '2026-12-14');
  assert.ok('sprint' in s);
  host.send({ do: 'select', ids: ['a2'] });
  assert.equal(host.pinNodes(['a1', 'a2', 'ref', 'root', 'nowhere'], s.sprint.id), true);
  assert.deepEqual([pin('a1'), pin('a2'), pin('ref'), pin('root')], [s.sprint.id, s.sprint.id, null, null], 'Add all: the ones that can be pinned');
  assert.deepEqual(host.selectedIds, ['a2'], 'the selection is left as it is');
  assert.equal(host.pinNodes(['a1', 'a2'], s.sprint.id), false, 'nothing new: no change and no undo step');
  host.undo();
  assert.deepEqual([pin('a1'), pin('a2')], [null, null], 'one undo takes back all of them');
  assert.equal(host.pinNodes(['a1'], 'nowhere'), false, 'a Sprint this file does not have');
  host.redo();
  // A status from a drag: a task takes it, a Node with subtasks gets it by hand; undo takes it back.
  assert.equal(host.setStatusOf(['a1'], 'wip'), true);
  assert.deepEqual(findTopic(d.sheets[0].rootTopic, 'a1')!.formaTask, { sprint: s.sprint.id, status: 'wip' });
  assert.equal(host.setStatusOf(['a1'], 'wip'), false, 'already there');
  assert.equal(host.setStatusOf(['a'], 'done'), true);
  assert.equal((findTopic(d.sheets[0].rootTopic, 'a')!.formaTask as { manual?: string }).manual, 'done');
  assert.equal(host.setStatusOf(['ref', 'root'], 'done'), false, 'Reference and the central Node take no status');
  assert.deepEqual(host.selectedIds, ['a2'], 'the selection stays');
  host.undo();
  assert.equal(findTopic(d.sheets[0].rootTopic, 'a')!.formaTask, undefined);
}

// ---- the Sprint card menus
{
  const root = doc().sheets[0].rootTopic;
  const titles = (e: MenuEntry[]) => e.filter((x): x is Exclude<MenuEntry, '-'> => x !== '-').map((x) => x.title);
  assert.deepEqual(titles(sprintCardMenu(root, ['a1'])), ['Status', 'Priority', 'When', 'Tags…', 'Remove from Sprint', 'Open in map'], 'a card');
  assert.deepEqual(titles(sprintCardMenu(root, ['a1', 'a2'])), ['Status', 'Priority', 'When', 'Tags…', 'Remove from Sprint'], 'several: no Open in map');
  assert.deepEqual(titles(sprintCardMenu(root, ['a1'], { add: true })), ['Status', 'Priority', 'When', 'Tags…', 'Add subtask', 'Remove from Sprint', 'Open in map'], 'a card that can have subtasks');
  assert.deepEqual(titles(sprintCardMenu(root, ['a1', 'a2'], { add: true })), ['Status', 'Priority', 'When', 'Tags…', 'Remove from Sprint'], 'Add subtask is for one card');
  assert.deepEqual(titles(sprintCardMenu(root, ['a1'], { add: true, subtask: true })), ['Status', 'Priority', 'When', 'Tags…', 'Add subtask', 'Open in map'], 'a subtask: its card holds it, no pin to remove, and it takes tags');
  const add = sprintCardMenu(root, ['a1'], { add: true }).find((e) => e !== '-' && 'cmd' in e && e.title === 'Add subtask') as { cmd: unknown };
  assert.deepEqual(add.cmd, { do: 'add-child' }, 'the same command as Tab');
  const remove = sprintCardMenu(root, ['a1']).find((e) => e !== '-' && 'cmd' in e && e.title === 'Remove from Sprint') as { cmd: unknown };
  assert.deepEqual(remove.cmd, { do: 'sprint-pin', sprint: null });
  const open = sprintCardMenu(root, ['a1']).find((e) => e !== '-' && 'cmd' in e && e.title === 'Open in map') as { cmd: unknown };
  assert.deepEqual(open.cmd, { do: 'board-open', id: 'a1' });
}

// ---- Marking Reference takes a pin off, in the same undo step
{
  const { host, pin } = make();
  const s = host.createSprint({ start: '2026-12-14' }, [], '2026-12-14');
  assert.ok('sprint' in s);
  host.send({ do: 'select', ids: ['a1'] });
  host.send({ do: 'sprint-pin', sprint: s.sprint.id });
  host.send({ do: 'reference', on: true });
  assert.equal(pin('a1'), null);
  host.undo();
  assert.equal(pin('a1'), s.sprint.id, 'one undo brings the pin back with the Node');
}

// ---- the menu entries
{
  const root = doc().sheets[0].rootTopic;
  const sp = (id: string, name: string, start: string): Sprint => ({ id, name, start, end: start });
  const titles = (e: MenuEntry[]) => e.map((x) => (x === '-' ? '-' : x.title));
  const cmds = (e: MenuEntry[]) => e.map((x) => (x === '-' || 'sub' in x ? null : x.cmd));
  // Not a master map: nothing.
  assert.deepEqual(sprintItems(root, ['a1'], null), []);
  // Nothing to pin: the central Node, Reference.
  assert.deepEqual(sprintItems(root, ['root'], [sp('one', 'One', '2026-12-14')]), []);
  assert.deepEqual(sprintItems(root, ['ref'], [sp('one', 'One', '2026-12-14')]), []);
  // No Sprint yet: make one (and pin the Node to it).
  assert.deepEqual(titles(sprintItems(root, ['a1'], [])), ['New Sprint…']);
  assert.deepEqual(cmds(sprintItems(root, ['a1'], [])), [{ do: 'sprint-new', pin: true }]);
  // One Sprint: Add to Sprint. Pinned: Remove from Sprint.
  const one = sp('one', 'One', '2026-12-14');
  assert.deepEqual(titles(sprintItems(root, ['a1'], [one])), ['Add to Sprint']);
  assert.deepEqual(cmds(sprintItems(root, ['a1'], [one])), [{ do: 'sprint-pin', sprint: 'one' }]);
  const a1 = findTopic(root, 'a1')!;
  a1.formaTask = { sprint: 'one' };
  assert.deepEqual(titles(sprintItems(root, ['a1'], [one])), ['Remove from Sprint']);
  assert.deepEqual(cmds(sprintItems(root, ['a1'], [one])), [{ do: 'sprint-pin', sprint: null }]);
  // Some of the selection pinned and some not: Add to Sprint (it makes them all the same).
  assert.deepEqual(titles(sprintItems(root, ['a1', 'a2'], [one])), ['Add to Sprint']);
  // With a next Sprint, a second entry; each says what it does for this selection.
  const two = sp('two', 'Two', '2026-12-21');
  assert.deepEqual(titles(sprintItems(root, ['a1'], [one, two])), ['Remove from Sprint', 'Add to next Sprint']);
  assert.deepEqual(cmds(sprintItems(root, ['a1'], [one, two])), [{ do: 'sprint-pin', sprint: null }, { do: 'sprint-pin', sprint: 'two' }]);
  a1.formaTask = { sprint: 'two' };
  assert.deepEqual(titles(sprintItems(root, ['a1'], [one, two])), ['Add to Sprint', 'Remove from next Sprint']);
  delete a1.formaTask;
}

// ---- in the right-click menus: a topic and a card, only on the master map
{
  const root = doc().sheets[0].rootTopic;
  const boxes = layoutTree(root, () => ({ w: 40, h: 20, lines: [] }));
  const box = boxes.find((b) => b.id === 'a1')!;
  const titles = (e: MenuEntry[]) => e.filter((x): x is Exclude<MenuEntry, '-'> => x !== '-').map((x) => x.title);
  const one: Sprint = { id: 'one', name: 'One', start: '2026-12-14', end: '2026-12-20' };
  assert.ok(!titles(topicMenu(root, boxes, ['a1'], box)).includes('Add to Sprint'), 'not on a file that is not the master map');
  assert.ok(titles(topicMenu(root, boxes, ['a1'], box, [one])).includes('Add to Sprint'));
  assert.ok(titles(cardMenu(root, ['a1'], [one])).includes('Add to Sprint'));
  assert.ok(!titles(cardMenu(root, ['a1'])).includes('Add to Sprint'));
  const rootBox = boxes.find((b) => b.id === 'root')!;
  assert.ok(!titles(topicMenu(root, boxes, ['root'], rootBox, [one])).includes('Add to Sprint'), 'not on the central Node');
}
console.log('sprint pin ok');
