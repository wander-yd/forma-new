// Reference, manual status and Progress (Kanban PR 4): the rules in docs/design/kanban-per-object.md.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawTopic, findTopic } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { objectBoard, lanes } from './projection';
import { moveObjectCard } from './objectcards';
import { referenceItem } from '../viewmenu';
import {
  TASK_KEY, badgeMap, isReference, manualOf, progressOf, rolledStatus, setManual, setReference, statusOf, underReference,
} from './model';

const leaf = (id: string, task?: Record<string, unknown>): RawTopic => ({ id, title: id, ...(task ? { [TASK_KEY]: task } : {}) });
const parent = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, children: { attached: kids } });

// ------------------------------------------------ Reference keeps the task's data

{
  const t = leaf('a', { status: 'wip', rank: 'V1' });
  assert.equal(setReference(t, true), true);
  assert.equal(isReference(t), true);
  assert.deepEqual(t[TASK_KEY], { status: 'wip', rank: 'V1', kind: 'reference' }, 'Reference keeps status and rank');
  assert.equal(setReference(t, true), false, 'turning Reference on twice changes nothing');
  assert.equal(setReference(t, false), true);
  assert.equal(isReference(t), false);
  assert.deepEqual(t[TASK_KEY], { status: 'wip', rank: 'V1' }, 'turning it back restores the task with its status');
}
{
  const t = leaf('b');
  setReference(t, true);
  setReference(t, false);
  assert.equal(TASK_KEY in t, false, 'an untouched topic leaves no trace after Reference is turned on and off');
}

// ------------------------------------------------ manual status

{
  const p = parent('p', leaf('x', { status: 'done' }), leaf('y'));
  assert.equal(rolledStatus(p), 'wip', 'Auto: one Done and one Backlog is WIP');
  assert.equal(setManual(p, 'backlog'), true);
  assert.equal(manualOf(p), 'backlog');
  assert.equal(rolledStatus(p), 'backlog', 'a manual status wins over Auto');
  assert.equal(setManual(p, 'backlog'), false, 'the same manual status again changes nothing');
  assert.equal(setManual(p, null), true, 'Back to Auto removes it');
  assert.equal(manualOf(p), null);
  assert.equal(rolledStatus(p), 'wip');
  assert.equal(TASK_KEY in p, false, 'and leaves no field behind');
}
{
  const l = leaf('l', { status: 'wip', manual: 'done' });
  assert.equal(rolledStatus(l), 'wip', 'a manual status on a Node with no child tasks is not read');
}
{
  const p = parent('p', leaf('x'));
  p[TASK_KEY] = { status: 'done' };
  assert.equal(rolledStatus(p), 'backlog', "a parent's own status is ignored, as before");
}
{
  const inner = parent('inner', leaf('i1', { status: 'done' }), leaf('i2'));
  setManual(inner, 'done');
  assert.equal(rolledStatus(parent('outer', inner, leaf('o2'))), 'wip', 'a manual child shows Done: one Done and one Backlog');
  assert.equal(rolledStatus(parent('outer2', inner, leaf('o4', { status: 'done' }))), 'done', 'all children Done');
}

// ------------------------------------------------ Reference children are left out

{
  const p = parent('p', leaf('x', { status: 'done' }), leaf('r', { kind: 'reference' }));
  assert.equal(rolledStatus(p), 'done', 'a Reference child does not count');
  assert.equal(rolledStatus(parent('q', leaf('r2', { kind: 'reference' }))), 'backlog', 'only Reference children: Backlog, no cards');
}
{
  const ref = setRef(parent('ref', leaf('c', { status: 'done' })));
  assert.equal(rolledStatus(parent('p', ref, leaf('z'))), 'backlog', 'the whole Reference branch is left out, so only z counts');
}

// ------------------------------------------------ Progress

{
  const p = parent('p', leaf('x', { status: 'done' }), leaf('y'), leaf('r', { kind: 'reference' }));
  assert.deepEqual(progressOf(p), { done: 1, total: 2 }, 'Done direct tasks over direct tasks, Reference left out');
  assert.equal(progressOf(leaf('l')), null, 'no Progress on a task with no children');
  assert.equal(progressOf(parent('e', leaf('r2', { kind: 'reference' }))), null, 'no Progress when there are no tasks');
  const inner = parent('i', leaf('a', { status: 'done' }), leaf('b'));
  assert.deepEqual(progressOf(parent('g', inner)), { done: 0, total: 1 }, 'a WIP child is not Done');
  setManual(inner, 'done');
  assert.deepEqual(progressOf(parent('g', inner)), { done: 1, total: 1 }, 'a manual Done child counts as Done');
}

// ------------------------------------------------ badges: Ref marks, no badges under Reference

{
  const ref = setRef(parent('ref', leaf('c', { status: 'done' })));
  const p = parent('p', leaf('x', { status: 'done' }), leaf('y', { status: 'wip' }));
  setManual(p, 'done');
  const root: RawTopic = { id: 'root', children: { attached: [p, ref] } };
  const badges = badgeMap(root);
  assert.equal(badges.get('p'), 'done', 'a manual status shows as the badge');
  assert.equal(badges.get('ref'), 'ref', 'a Reference Node gets the Ref mark');
  assert.equal(badges.has('c'), false, 'nothing under a Reference Node gets a badge');
  assert.equal(badges.get('y'), 'wip');
}

// ------------------------------------------------ board: Reference is not a card, not a lane

const boardRoot = (): RawTopic => ({ id: 'root', children: { attached: [
  { id: 'project', title: 'Project', children: { attached: [
    leaf('task', { status: 'wip' }),
    leaf('refleaf', { kind: 'reference' }),
    setRef(parent('refbranch', leaf('under', { status: 'done' }))),
    parent('lane', leaf('ll', { status: 'done' }), leaf('rl', { kind: 'reference' })),
  ] } },
  setRef(parent('refarea', leaf('deep'))),
  parent('area', leaf('aa')),
] } });

{
  const root = boardRoot();
  const board = objectBoard(root, 'project')!;
  assert.deepEqual(board.direct.wip.map(c => c.topic.id), ['task']);
  assert.equal(board.direct.done.length + board.direct.backlog.length, 0, 'no Reference card in any column');
  assert.deepEqual(board.lanes.map(l => l.area.id), ['lane'], 'a Reference Node never makes a lane');
  assert.deepEqual(board.lanes[0].columns.done.map(c => c.topic.id), ['ll']);
  assert.deepEqual(lanes(root).map(l => l.area.id), ['project', 'area'], 'the file Board has no lane for a Reference area');
}

// ------------------------------------------------ dragging a parent card sets a manual status

{
  // Scope > lane > card with tasks. The card is a parent, so dropping it in another column sets its status by hand.
  const root: RawTopic = { id: 'root', children: { attached: [
    { id: 'project', title: 'Project', children: { attached: [
      parent('lane', parent('card', leaf('a', { status: 'done' }), leaf('b'))),
    ] } },
  ] } };
  assert.equal(moveObjectCard(root, 'project', 'auto', 'card', 'lane', 'done', null), 'card');
  assert.equal(manualOf(findTopic(root, 'card')!), 'done', 'dropping a parent in another column sets its manual status');
  assert.equal(statusOf(findTopic(root, 'a')!), 'done', 'its tasks keep their own statuses');
  assert.equal(TASK_KEY in findTopic(root, 'b')!, false, 'and no task is touched');
  assert.equal(rolledStatus(findTopic(root, 'card')!), 'done');
}

// ------------------------------------------------ files: save, reopen, and older versions

{
  // A map with Reference, a manual status and Progress fields saves and reads back exactly (format version 1).
  const doc = readMap(newForma());
  const root = doc.sheets[0].rootTopic;
  const ref = setRef(leaf('ref', { status: 'wip', rank: 'Vz' }));
  const lane = parent('lane', leaf('a', { status: 'done' }), leaf('b'), ref);
  setManual(lane, 'wip');
  root.children = { attached: [lane] };
  const before = JSON.stringify(doc.sheets);
  const back = readMap(writeMap(doc, 'forma'));
  assert.equal(JSON.stringify(back.sheets), before, 'kind, manual and kept statuses read back exactly as written');
  const reread = findTopic(back.sheets[0].rootTopic, 'lane')!;
  assert.equal(manualOf(reread), 'wip');
  assert.equal(rolledStatus(reread), 'wip');
  assert.equal(isReference(findTopic(back.sheets[0].rootTopic, 'ref')!), true);
}
{
  // A field a newer or older Forma adds stays in formaTask when this build saves it.
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic.children = { attached: [leaf('x', { status: 'done', futureField: 'keep me', kind: 'reference' })] };
  const back = readMap(writeMap(doc, 'forma'));
  assert.deepEqual(findTopic(back.sheets[0].rootTopic, 'x')![TASK_KEY], { status: 'done', futureField: 'keep me', kind: 'reference' });
}

function setRef(t: RawTopic): RawTopic {
  setReference(t, true);
  return t;
}

console.log('ok: Reference, manual status and Progress');

// ------------------------------------------------ review fixes (Kanban PR 4)

{
  // A Node whose only children are Reference has no child tasks: it is a card with its own status.
  const t = leaf('x', { status: 'wip' });
  t.children = { attached: [leaf('r', { kind: 'reference' })] };
  assert.equal(rolledStatus(t), 'wip', 'Reference children do not make a parent: its own status shows');
  assert.equal(progressOf(t), null, 'and it has no Progress');
  const board = objectBoard({ id: 'root', children: { attached: [
    { id: 'project', children: { attached: [t] } },
  ] } } as RawTopic, 'project')!;
  assert.deepEqual(board.direct.wip.map(c => c.topic.id), ['x'], 'it is a card in its status column, not a lane');
  assert.equal(board.lanes.length, 0);
}
{
  // underReference is about the ancestors only: the Reference Node itself can still be turned back into a task.
  const ref = setRef(parent('ref', leaf('c')));
  const root: RawTopic = { id: 'root', children: { attached: [ref] } };
  assert.equal(underReference(root, 'ref'), false, 'the Reference Node is not under itself');
  assert.equal(underReference(root, 'c'), true, 'what is under it is');
}
{
  // The Reference item turns a Reference Node back into a task, and is not offered under a Reference branch.
  const ref = setRef(leaf('ref', { status: 'wip' }));
  const under = setRef(parent('branch', leaf('deep')));
  const root: RawTopic = { id: 'root', children: { attached: [ref, under] } };
  const on = referenceItem(root, ['ref']);
  assert.ok(on && on !== '-' && 'cmd' in on);
  assert.equal(on.checked, true, 'ticked on a Reference Node');
  assert.deepEqual(on.cmd, { do: 'reference', on: false }, 'picking it turns the Reference off');
  const deep = referenceItem(root, ['deep']);
  assert.ok(deep && deep !== '-' && 'cmd' in deep, 'a Node under a Reference branch can still be marked');
  assert.equal(deep.checked, false);
  assert.deepEqual(deep.cmd, { do: 'reference', on: true });
}
{
  // Multi-select with Reference Nodes inside (Andrew, 2026-12-15): some are Reference already, some are not, and some of
  // them end up under the Node that is marked. The Ref mark of one marked on purpose stays, and its menu item stays.
  const kid = setRef(leaf('kid'));
  const mid = setRef(parent('mid', kid));
  const top = parent('top', mid, leaf('plain'));
  const other = leaf('other');
  const root: RawTopic = { id: 'root', children: { attached: [top, other] } };
  const ids = ['top', 'mid', 'kid', 'plain', 'other'];
  const mixed = referenceItem(root, ids);
  assert.ok(mixed && mixed !== '-' && 'cmd' in mixed);
  assert.equal(mixed.checked, false, 'a mix is not ticked');
  assert.deepEqual(mixed.cmd, { do: 'reference', on: true }, 'picking it makes all of them Reference');
  for (const id of ids) setReference(findTopic(root, id)!, true);
  for (const id of ids) assert.equal(isReference(findTopic(root, id)!), true, `${id} is Reference`);
  const badges = badgeMap(root);
  assert.equal(badges.get('top'), 'ref');
  assert.equal(badges.get('mid'), 'ref', 'a Node marked on purpose keeps its Ref mark under another Reference Node');
  assert.equal(badges.get('kid'), 'ref');
  assert.equal(badges.get('other'), 'ref');
  const again = referenceItem(root, ids);
  assert.ok(again && again !== '-' && 'cmd' in again, 'the item is offered again on the same selection');
  assert.equal(again.checked, true);
  const inner = referenceItem(root, ['mid', 'kid']);
  assert.ok(inner && inner !== '-' && 'cmd' in inner, 'and on a selection that holds only Nodes under a Reference Node');
  assert.equal(inner.checked, true);
}
{
  // Nothing marked on purpose under a Reference Node: still no badge there.
  const ref = setRef(parent('ref', leaf('c', { status: 'done' })));
  const root: RawTopic = { id: 'root', children: { attached: [ref] } };
  assert.equal(badgeMap(root).has('c'), false);
}
