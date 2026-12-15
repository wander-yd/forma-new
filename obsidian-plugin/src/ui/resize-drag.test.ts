// The shared resize drag (src/ui/resize-drag.ts). Run with `npm test`. No browser: a fake window takes the events.

import assert from 'node:assert/strict';
import { dragResize, resizeGesture } from './resize-drag';

// ---- the gesture alone
{
  const log: string[] = [];
  const g = resizeGesture({ x: 100, y: 50 }, {
    zoom: 2, threshold: 3,
    move: d => log.push(`move ${d.dx},${d.dy}`),
    end: r => log.push(`end ${r.commit} ${r.moved}`),
  });
  g.move(101, 51);
  assert.deepEqual(log, [], 'under the threshold nothing moves (a tap cancels)');
  g.move(110, 50);
  g.move(100, 50);
  assert.deepEqual(log, ['move 5,0', 'move 0,0'], 'the sizes are in own px (screen px / zoom) from the press; once moved, coming back still reports');
  assert.equal(g.moved, true);
  g.end(true);
  g.end(false);
  g.move(120, 50);
  assert.deepEqual(log.slice(2), ['end true true'], 'ends once and ignores what follows');
  assert.equal(g.active, false);
}
{
  const log: string[] = [];
  const g = resizeGesture({ x: 0, y: 0 }, { move: () => log.push('move'), end: r => log.push(`end ${r.commit} ${r.moved}`) });
  g.move(1, 2);
  g.end(true);
  assert.deepEqual(log, ['end true false'], 'a click: let go without moving past the threshold');
}
{
  const log: number[] = [];
  const g = resizeGesture({ x: 0, y: 0 }, { threshold: 2, along: (dx) => dx, move: d => log.push(d.dx), end: () => {} });
  g.move(1, 30);
  assert.deepEqual(log, [], 'along: a column border only counts the way it goes');
  g.move(5, 30);
  assert.deepEqual(log, [5]);
}

// ---- on a document
type Handler = (e: any) => void;
function fakeDoc() {
  const handlers = new Map<string, Set<Handler>>();
  const win = {
    addEventListener: (t: string, h: Handler) => { (handlers.get(t) ?? handlers.set(t, new Set()).get(t)!).add(h); },
    removeEventListener: (t: string, h: Handler) => { handlers.get(t)?.delete(h); },
  };
  const fire = (t: string, e: Record<string, unknown> = {}): { stopped: boolean; prevented: boolean } => {
    const seen = { stopped: false, prevented: false };
    const ev = { type: t, buttons: 1, stopPropagation: () => { seen.stopped = true; }, preventDefault: () => { seen.prevented = true; }, ...e };
    for (const h of Array.from(handlers.get(t) ?? [])) h(ev);
    return seen;
  };
  const count = () => Array.from(handlers.values()).reduce((n, s) => n + s.size, 0);
  return { doc: { defaultView: win } as unknown as Document, fire, count };
}
function run(opts: { buttonGuard?: boolean; events?: 'mouse' | 'pointer' } = {}) {
  const f = fakeDoc();
  const log: string[] = [];
  const cancel = dragResize(f.doc, { clientX: 10, clientY: 10 }, {
    zoom: 1, ...opts,
    move: d => log.push(`move ${d.dx},${d.dy}`),
    end: r => log.push(`end ${r.commit} ${r.moved}`),
  });
  return { ...f, log, cancel };
}
{
  const t = run();
  t.fire('pointermove', { clientX: 30, clientY: 10 });
  t.fire('pointerup');
  assert.deepEqual(t.log, ['move 20,0', 'end true true'], 'a drag and a drop commits');
  assert.equal(t.count(), 0, 'nothing is left listening');
  t.fire('pointermove', { clientX: 50, clientY: 10 });
  assert.equal(t.log.length, 2, 'moves after the end are ignored');
}
{
  const t = run();
  t.fire('pointermove', { clientX: 30, clientY: 10 });
  const esc = t.fire('keydown', { key: 'Escape' });
  assert.deepEqual(t.log, ['move 20,0', 'end false true'], 'Escape cancels');
  assert.ok(esc.stopped && esc.prevented, 'a drag that went on owns Escape');
  assert.equal(t.count(), 0);
}
{
  const t = run();
  const esc = t.fire('keydown', { key: 'Escape' });
  assert.deepEqual(t.log, ['end false false'], 'Escape before any move ends the press');
  assert.ok(!esc.stopped && !esc.prevented, 'a press that did not move leaves Escape to others');
}
{
  const t = run({ events: 'mouse', buttonGuard: true });
  t.fire('pointermove', { clientX: 30, clientY: 10 });
  assert.deepEqual(t.log, [], 'a mouse drag does not listen for pointer events');
  t.fire('mousemove', { clientX: 30, clientY: 10 });
  const up = t.fire('mouseup');
  assert.deepEqual(t.log, ['move 20,0', 'end true true'], 'mouse events drive it');
  assert.ok(up.prevented, 'the release of a drag is not a click');
  assert.equal(t.count(), 0);
}
{
  const t = run();
  const other = t.fire('keydown', { key: 'a' });
  assert.deepEqual(t.log, [], 'other keys do nothing');
  assert.ok(!other.stopped);
  t.fire('pointercancel');
  assert.deepEqual(t.log, ['end false false'], 'a cancelled pointer ends it, nothing moved');
}
{
  const t = run();
  t.fire('pointermove', { clientX: 40, clientY: 10 });
  t.fire('blur');
  t.cancel();
  assert.deepEqual(t.log, ['move 30,0', 'end false true'], 'a lost window cancels; cancelling again does nothing');
}
{
  const t = run({ buttonGuard: true });
  t.fire('pointermove', { clientX: 30, clientY: 10 });
  t.fire('pointermove', { clientX: 50, clientY: 10, buttons: 0 });
  assert.deepEqual(t.log, ['move 20,0', 'end false true'], 'a mouse let go outside the window cancels');
}
{
  const t = run();
  t.fire('pointermove', { clientX: 30, clientY: 10, buttons: 0 });
  assert.deepEqual(t.log, ['move 20,0'], 'without the guard a move with no button is still a move (captured pointers, touch)');
  t.cancel();
}
