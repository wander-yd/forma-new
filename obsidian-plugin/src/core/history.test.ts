// Forma Core undo / redo (src/core/history.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { History, MAX_STEPS } from './history';

const h = new History<number>();
assert.equal(h.canUndo, false);
assert.equal(h.canRedo, false);
assert.equal(h.undo(), null);
assert.equal(h.redo(), null);

h.record(1); h.record(2);
assert.equal(h.undo(), 2);
assert.ok(h.canRedo);
assert.equal(h.undo(), 1);
assert.equal(h.undo(), null);
assert.equal(h.redo(), 1);
assert.equal(h.redo(), 2);
assert.equal(h.redo(), null);

// a new edit drops the redo steps
h.undo();
assert.ok(h.canRedo);
h.record(3);
assert.equal(h.canRedo, false);
assert.equal(h.undo(), 3);
assert.equal(h.undo(), 1);

// how many steps there are to take back or do again
const counted = new History<number>();
counted.record(1); counted.record(2);
assert.equal(counted.undoCount, 2);
assert.equal(counted.redoCount, 0);
counted.undo();
assert.equal(counted.undoCount, 1);
assert.equal(counted.redoCount, 1);

// empty steps are skipped
const e = new History<string>({ isEmpty: (s) => s === '' });
assert.equal(e.record(''), false);
assert.equal(e.canUndo, false);
assert.equal(e.record('a'), true);
assert.ok(e.canUndo);

// capped: the oldest goes first
const c = new History<number>();
for (let i = 0; i < MAX_STEPS + 5; i++) c.record(i);
let n = 0, last = -1, s: number | null;
while ((s = c.undo()) !== null) { n++; last = s; }
assert.equal(n, MAX_STEPS);
assert.equal(last, 5);
assert.equal(new History<number>({ limit: 2 }).record(1), true);

// the lists as they are now, for a module that keeps its steps small
{
  const d = new History<number>();
  d.record(1); d.record(2); d.record(3); d.undo();
  assert.deepEqual(d.stacks, { undo: [1, 2], redo: [3] });
}

// clear
c.clear();
assert.equal(c.canUndo || c.canRedo, false);

console.log('core history ok');
