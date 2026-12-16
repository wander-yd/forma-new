// Older undo steps are packed (compressed) when the app is idle (docs/design/speed-review.md, Q3). Undo and redo must give
// exactly what they gave before: step by step, over many steps, with packing running in between. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic } from './xmind';
import { History } from './edit';

/** A map of [n] Nodes, changed a little by [version]. */
function sheets(version: number, n = 60): RawSheet[] {
  const kids: RawTopic[] = Array.from({ length: n }, (_, i) => ({ id: `t${i}`, title: `Node ${i} 计划 v${i === version % n ? version : 0}` }));
  return [{ id: 's', rootTopic: { id: 'root', title: `Root ${version}`, children: { attached: kids } } } as unknown as RawSheet];
}

/** An idle slot the test runs by hand. */
function manualIdle() {
  const queue: (() => void)[] = [];
  return { idle: (f: () => void) => { queue.push(f); }, run: () => { const q = queue.splice(0); for (const f of q) f(); }, get waiting() { return queue.length; } };
}

// Packing only changes how a step is kept: undo and redo walk the same states as an unpacked history, whenever the packing runs.
{
  const slot = manualIdle();
  const packed = new History({ idle: slot.idle, keep: 3 });
  const plain = new History({ idle: () => {}, keep: 3 }); // never gets its idle call, so never packs
  let cur = sheets(0), curPlain = sheets(0);
  const STEPS = 130; // more than the limit of 100: the oldest drop off as before
  for (let v = 1; v <= STEPS; v++) {
    packed.record(cur, `sel${v}`); plain.record(curPlain, `sel${v}`);
    cur = sheets(v); curPlain = sheets(v);
    if (v % 7 === 0) slot.run(); // the app is idle now and then
  }
  slot.run(); slot.run(); slot.run();
  assert.ok(packed.size().packed > 0, 'older steps are packed');
  assert.ok(packed.size().packed <= packed.undoCount - 3, 'the newest 3 are not packed');
  assert.equal(plain.size().packed, 0);
  assert.ok(packed.size().bytes < plain.size().bytes / 3, `packed steps take less room (${packed.size().bytes} against ${plain.size().bytes})`);

  // Back through every step, with idle time in the middle of it.
  let n = 0;
  for (;;) {
    const a = packed.undo(cur, `now${n}`), b = plain.undo(curPlain, `now${n}`);
    assert.deepEqual(a, b, `undo ${n} is the same`);
    if (!a || !b) break;
    cur = a.sheets; curPlain = b.sheets; n++;
    if (n % 11 === 0) slot.run();
  }
  assert.equal(n, History.LIMIT, 'as many steps as before');
  assert.equal(packed.canUndo, false);
  // And forward again.
  let m = 0;
  for (;;) {
    const a = packed.redo(cur, `then${m}`), b = plain.redo(curPlain, `then${m}`);
    assert.deepEqual(a, b, `redo ${m} is the same`);
    if (!a || !b) break;
    cur = a.sheets; curPlain = b.sheets; m++;
    if (m % 13 === 0) slot.run();
  }
  assert.equal(m, History.LIMIT);
  assert.deepEqual(cur, curPlain);
  assert.deepEqual(cur, sheets(STEPS));
}

// An undone-then-redone step is a plain one again, and a new change after undo drops the redo steps as before.
{
  const slot = manualIdle();
  const h = new History({ idle: slot.idle, keep: 2 });
  let cur = sheets(0);
  for (let v = 1; v <= 20; v++) { h.record(cur, null); cur = sheets(v); }
  slot.run(); slot.run(); slot.run();
  const before = h.size().packed;
  assert.ok(before > 0);
  for (let i = 0; i < 15; i++) cur = h.undo(cur, null)!.sheets;
  assert.deepEqual(cur, sheets(5));
  slot.run(); slot.run(); slot.run();
  assert.ok(h.size().packed >= 10, 'the redo steps are packed too');
  h.record(cur, null);
  assert.equal(h.canRedo, false);
  assert.equal(h.size().packed + h.size().plain, h.undoCount);
}

// One slot of idle time does a little: a long list does not block it for long, and the work goes on in the next slot.
{
  const slot = manualIdle();
  const h = new History({ idle: slot.idle, keep: 1, budgetMs: 0 }); // no time to spend: one step each slot
  let cur = sheets(0);
  for (let v = 1; v <= 10; v++) { h.record(cur, null); cur = sheets(v); }
  assert.equal(h.size().packed, 0, 'nothing is packed while edits are made');
  slot.run();
  assert.equal(h.size().packed, 1, 'one step in one slot');
  assert.equal(slot.waiting, 1, 'the rest is asked for again');
  for (let i = 0; i < 20; i++) slot.run();
  assert.equal(h.size().packed, 9);
  assert.equal(slot.waiting, 0, 'then it stops asking');
}

// The map of a step is never touched: the sheets handed in are not kept, packing takes its own text.
{
  const slot = manualIdle();
  const h = new History({ idle: slot.idle, keep: 0 });
  const s = sheets(1);
  h.record(s, null);
  s[0].rootTopic.title = 'changed after';
  slot.run();
  const r = h.undo(sheets(2), null)!;
  assert.equal(r.sheets[0].rootTopic.title, 'Root 1');
  h.clear();
  assert.deepEqual(h.size(), { packed: 0, plain: 0, bytes: 0 });
}
console.log('ok - packed undo steps');
