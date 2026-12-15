// Drag / pan / tap gestures (src/drag.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { DragGesture, edgeScroll, resizeEdgeAt, resizedWidth, wheelAction } from './drag';

{
  const g = new DragGesture('a', { x: 0, y: 0 }, true);
  assert.equal(g.move({ x: 5, y: 0 }), 'pending', 'touch: small jitter keeps waiting');
  assert.equal(g.hold(), true, 'touch: holding lifts the topic');
  assert.equal(g.move({ x: 100, y: 0 }), 'drag');
}
{
  const g = new DragGesture('a', { x: 0, y: 0 }, true);
  assert.equal(g.move({ x: 20, y: 0 }), 'pan', 'touch: moving before the hold pans');
  assert.equal(g.hold(), false);
}
assert.equal(new DragGesture(null, { x: 0, y: 0 }, true).hold(), false, 'touch: empty space never lifts');
assert.equal(new DragGesture('a', { x: 0, y: 0 }, false).move({ x: 6, y: 0 }), 'drag', 'mouse: press and move drags');
assert.equal(new DragGesture('a', { x: 0, y: 0 }, false).move({ x: 3, y: 0 }), 'pending', 'mouse: tiny move is still a click');
assert.equal(new DragGesture(null, { x: 0, y: 0 }, false).move({ x: 6, y: 0 }), 'pan', 'mouse: empty space pans');
assert.equal(new DragGesture('a', { x: 0, y: 0 }, false).hold(), false, 'mouse: no long press');
// Box selection (Xmind: a lift on empty canvas): touch long-press 300 ms, mouse left-drag; right-drag pans.
{
  const touch = () => new DragGesture(null, { x: 0, y: 0 }, true, true);
  const g = touch();
  assert.equal(g.move({ x: 5, y: 0 }), 'pending', 'touch on empty space: a small move still waits');
  assert.equal(g.hold(), true, 'touch: holding on empty space lifts a box');
  assert.equal(g.mode, 'box');
  assert.equal(g.move({ x: 100, y: 80 }), 'box', 'and moving keeps drawing it');
  const pan = touch();
  assert.equal(pan.move({ x: 20, y: 0 }), 'pan', 'touch: moving before 300 ms pans');
  assert.equal(pan.hold(), false, 'a pan is not turned into a box later');
  assert.equal(new DragGesture(null, { x: 0, y: 0 }, true, false).hold(), false, 'touch: not on empty space (a note body) there is no box');
  assert.equal(new DragGesture('a', { x: 0, y: 0 }, true, false).hold(), true, 'touch on a topic still lifts it');
  assert.equal(new DragGesture('a', { x: 0, y: 0 }, true, false).mode, 'pending');
  const m = new DragGesture(null, { x: 0, y: 0 }, false, true);
  assert.equal(m.move({ x: 3, y: 0 }), 'pending', 'mouse: a click is not a box');
  assert.equal(m.move({ x: 6, y: 0 }), 'box', 'mouse: left-drag on empty space draws a box');
  assert.equal(new DragGesture(null, { x: 0, y: 0 }, false, true, true).move({ x: 20, y: 0 }), 'pan', 'mouse: right-drag pans');
  assert.equal(new DragGesture('a', { x: 0, y: 0 }, false, false, true).move({ x: 20, y: 0 }), 'pan', 'mouse: right-drag on a topic pans too');
  assert.equal(new DragGesture(null, { x: 0, y: 0 }, false, true).hold(), false, 'mouse: no long press');
}
console.log('ok - drag gestures');

// Edge scrolling (Xmind: band max(20, 5 %), 12 % of depth per frame).
{
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
  // 1000×600 view: bands are 50 px wide and 30 px tall.
  assert.deepEqual(edgeScroll({ x: 500, y: 300 }, 1000, 600), { dx: 0, dy: 0 }, 'middle: no scroll');
  const l = edgeScroll({ x: 10, y: 300 }, 1000, 600);
  assert.ok(near(l.dx, 40 * 0.12) && l.dy === 0, 'left edge pans the map right');
  const r = edgeScroll({ x: 1000, y: 300 }, 1000, 600);
  assert.ok(near(r.dx, -50 * 0.12), 'right edge: full speed');
  assert.ok(near(edgeScroll({ x: 5000, y: 300 }, 1000, 600).dx, -50 * 0.12), 'outside the view is capped');
  const t = edgeScroll({ x: 500, y: 0 }, 1000, 600);
  assert.ok(near(t.dy, 30 * 0.12), 'top edge pans the map down');
  // Small view: the band is at least 20 px.
  assert.ok(near(edgeScroll({ x: 0, y: 50 }, 100, 100).dx, 20 * 0.12));
  // A 100 px nav bar at the bottom moves the bottom band up.
  assert.ok(edgeScroll({ x: 500, y: 480 }, 1000, 600, 100).dy < 0, 'just above the nav bar scrolls');
  assert.equal(edgeScroll({ x: 500, y: 480 }, 1000, 600).dy, 0);
}
console.log('ok - edge scroll');

// Resize handles (Xmind: borders of the selected topic, 3 px outside).
{
  const b = { x: 100, y: 50, w: 80, h: 30 };
  assert.equal(resizeEdgeAt(b, { x: 183, y: 60 }, 1, 5), 'right');
  assert.equal(resizeEdgeAt(b, { x: 96, y: 60 }, 1, 5), 'left');
  assert.equal(resizeEdgeAt(b, { x: 140, y: 60 }, 1, 5), null, 'middle is not a handle');
  assert.equal(resizeEdgeAt(b, { x: 183, y: 120 }, 1, 5), null, 'beyond the ends');
  assert.equal(resizeEdgeAt(b, { x: 195, y: 60 }, 1, 5), null, 'too far for a mouse');
  assert.equal(resizeEdgeAt(b, { x: 195, y: 60 }, 1, 18), 'right', 'a finger gets 18');
  assert.equal(resizeEdgeAt(b, { x: 186, y: 60 }, 0.5, 1), 'right', 'zoomed out: line moves to 3 / zoom');
  assert.equal(resizedWidth(80, 'right', 183, 213, 20), 110);
  assert.equal(resizedWidth(80, 'left', 97, 87, 20), 90, 'left border mirrored');
  assert.equal(resizedWidth(80, 'right', 183, 0, 20), 20, 'not below the minimum');
}
console.log('ok - resize handles');

// Wheel / trackpad (Xmind's g51).
{
  const ev = (deltaX: number, deltaY: number, mods: { ctrl?: boolean; meta?: boolean; shift?: boolean } = {}) =>
    ({ deltaX, deltaY, ctrlKey: !!mods.ctrl, metaKey: !!mods.meta, shiftKey: !!mods.shift });
  assert.deepEqual(wheelAction(ev(30, -12)), { kind: 'pan', dx: -30, dy: 12 }, 'two-finger trackpad pans both ways');
  assert.deepEqual(wheelAction(ev(0, 100)), { kind: 'pan', dx: -0, dy: -100 }, 'a mouse wheel scrolls');
  assert.deepEqual(wheelAction(ev(0, 100, { shift: true })), { kind: 'pan', dx: -100, dy: -0 }, 'shift scrolls sideways');
  assert.deepEqual(wheelAction(ev(5, 100, { shift: true })), { kind: 'pan', dx: -5, dy: -100 }, 'shift leaves a real sideways delta alone');
  assert.deepEqual(wheelAction(ev(0, -10, { ctrl: true })), { kind: 'zoom', factor: 1.1 }, 'pinch out zooms in');
  assert.deepEqual(wheelAction(ev(0, 200, { meta: true })), { kind: 'zoom', factor: 0.5 }, 'capped at 0.5');
  assert.equal(wheelAction(ev(0, 0)), null);
}
console.log('ok - wheel');
