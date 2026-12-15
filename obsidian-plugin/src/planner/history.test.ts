// Day Planner undo / redo (src/planner/history.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { History, MAX_STEPS } from './history';
import { emptyDay, setRange, hourAt } from './model';

const fri = emptyDay('2026-12-04'), sat = emptyDay('2026-12-05');
const h = new History();
assert.equal(h.canUndo, false);
assert.equal(h.travel('undo', [fri, sat]), null);

// paint 9 on Fri, then 10: undo twice, redo once
const f1 = setRange(fri, 9, 9, 'work'), f2 = setRange(f1, 10, 10, 'relax');
h.record({ before: [fri, sat], after: [f1, sat] });
h.record({ before: [f1, sat], after: [f2, sat] });
let cur = h.travel('undo', [f2, sat])!;
assert.equal(hourAt(cur[0], 10), undefined);
assert.equal(hourAt(cur[0], 9)?.category, 'work');
cur = h.travel('undo', cur)!;
assert.deepEqual(cur[0], fri);
assert.equal(h.canUndo, false);
cur = h.travel('redo', cur)!;
assert.deepEqual(cur[0], f1);
assert.ok(h.canRedo);

// a new edit drops the redo steps
h.record({ before: [f1, sat], after: [setRange(f1, 11, 11, 'sleep'), sat] });
assert.equal(h.canRedo, false);

// a step only puts back the day it changed: Sat edited later elsewhere is kept
{
  const h2 = new History();
  const s1 = setRange(sat, 1, 1, 'sleep');
  h2.record({ before: [fri, sat], after: [setRange(fri, 23, 23, 'sleep'), s1] }); // drag across midnight
  const satLater = setRange(s1, 8, 8, 'work'); // edited from Saturday's own view
  const back = h2.travel('undo', [setRange(fri, 23, 23, 'sleep'), satLater])!;
  assert.deepEqual(back[0], fri);
  assert.deepEqual(back[1], sat, 'the step changed Sat, so Sat goes back to before it');
  const h3 = new History();
  h3.record({ before: [fri, sat], after: [f1, sat] }); // Fri only
  assert.deepEqual(h3.travel('undo', [f1, satLater])![1], satLater, 'Sat untouched');
}

// no-op edits are not steps; history is capped
const h4 = new History();
h4.record({ before: [fri, sat], after: [fri, sat] });
assert.equal(h4.canUndo, false);
for (let i = 0; i < MAX_STEPS + 5; i++) h4.record({ before: [fri, sat], after: [setRange(fri, i % 24, i % 24, 'work'), sat] });
let n = 0; let c: ReturnType<History['travel']> = [fri, sat];
while ((c = h4.travel('undo', c!))) n++;
assert.equal(n, MAX_STEPS);

console.log('planner history ok');
