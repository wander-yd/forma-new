// Kanban PR 5a: the review items from 0.4.8 (docs/design/kanban-display-options.md). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { TASK_KEY, canBeBoard } from './model';
import { lanes, laneSummary, objectBoard, moveTargets } from './projection';

const leaf = (id: string, task?: Record<string, unknown>): RawTopic => ({ id, title: id, ...(task ? { [TASK_KEY]: task } : {}) });
const parent = (id: string, kids: RawTopic[], task?: Record<string, unknown>): RawTopic =>
  ({ id, title: id, children: { attached: kids }, ...(task ? { [TASK_KEY]: task } : {}) });

// ------------------------------------------------ a Reference Node is never a board (review item 3)

{
  const inside = leaf('inside');
  const ref = parent('ref', [inside], { kind: 'reference' });
  const deep = parent('deep', [leaf('x')]);
  const root = parent('root', [parent('project', [ref, leaf('task')]), parent('area', [parent('held', [deep], { kind: 'reference' })])]);
  const find = (id: string): RawTopic => {
    const walk = (t: RawTopic): RawTopic | null => t.id === id ? t : (t.children?.attached ?? []).map(walk).find(Boolean) ?? null;
    return walk(root)!;
  };
  assert.equal(canBeBoard(root, find('project')), true, 'an ordinary Node can be a board');
  assert.equal(canBeBoard(root, find('task')), true, 'so can a leaf');
  assert.equal(canBeBoard(root, find('ref')), false, 'a Reference Node cannot');
  assert.equal(canBeBoard(root, find('inside')), false, 'nor what is under a Reference Node');
  assert.equal(canBeBoard(root, find('deep')), false, 'at any depth');
  assert.equal(canBeBoard(root, null), false, 'nothing is not a board');
  console.log('ok - a Reference Node, and anything under it, cannot be a board');
}

// ------------------------------------------------ the file Board's lane numbers match its cards (review item 5d)

{
  // Review has an inner parent set to Done by hand, but the two leaves under it are shown as Backlog cards.
  const root = parent('root', [
    parent('review', [parent('inner', [leaf('a'), leaf('b')], { manual: 'done' })]),
    parent('empty', []),
    parent('mixed', [leaf('c', { status: 'done' }), leaf('d', { status: 'wip' }), leaf('e')]),
    parent('finished', [leaf('f', { status: 'done' })]),
    parent('byhand', [leaf('g'), leaf('h')], { manual: 'wip' }),
  ]);
  const byId = Object.fromEntries(lanes(root).map(l => [l.area.id, laneSummary(l)]));
  assert.deepEqual(byId.review, { status: 'backlog', done: 0, total: 2 }, 'the inner manual parent is not counted: its two cards are Backlog');
  assert.deepEqual(byId.empty, { status: 'backlog', done: 0, total: 0 }, 'a lane with no cards is Backlog with no tasks');
  assert.deepEqual(byId.mixed, { status: 'wip', done: 1, total: 3 }, 'some done and some not is WIP');
  assert.deepEqual(byId.finished, { status: 'done', done: 1, total: 1 }, 'all cards Done is Done');
  assert.deepEqual(byId.byhand, { status: 'wip', done: 0, total: 2 }, "the lane's own manual status still counts");
  // A lane that lost its tasks keeps a stale manual value; it has no Manual mark to reset it, so it is not counted.
  const stale = lanes(parent('root', [parent('gone', [], { manual: 'done' })]))[0];
  assert.deepEqual(laneSummary(stale), { status: 'backlog', done: 0, total: 0 }, 'a manual status on a lane with no tasks is ignored');
  console.log('ok - a file Board lane reports what its cards show');
}

// ------------------------------------------------ "Move to" lists only real lanes (review item 5b)

{
  const root = parent('root', [parent('one', [leaf('a')]), parent('held', [leaf('b')], { kind: 'reference' }), leaf('plain')]);
  assert.deepEqual(moveTargets(root).map(t => t.id), ['one', 'plain'], 'a Reference area is not a place to move a card to');
  assert.deepEqual(moveTargets(root), lanes(root).map(l => l.area), 'the list is exactly the lanes the Board draws');
  console.log('ok - Move to lists the lanes the Board draws');
}

// ------------------------------------------------ the in-place board knows only Auto and None (decision 5)

{
  const root = parent('root', [parent('project', [parent('review', [leaf('a')]), leaf('contact')])]);
  assert.equal(objectBoard(root, 'project', 'auto')!.lanes.length, 1);
  assert.equal(objectBoard(root, 'project', 'none')!.lanes.length, 0);
  assert.deepEqual(objectBoard(root, 'project'), objectBoard(root, 'project', 'auto'), 'Auto is the default');
  console.log('ok - Auto and None are the two lane modes');
}
