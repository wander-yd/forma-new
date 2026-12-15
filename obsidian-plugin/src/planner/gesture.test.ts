// Day Planner Circle gestures (src/planner/gesture.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { CircleGesture } from './gesture';
import { connected } from './circle';

const g = new CircleGesture();
const hour = (h: number, ring = 0) => ({ kind: 'hour' as const, hour: h, ring });

// tap one hour
g.down(hour(9), 0, 0);
assert.deepEqual(g.up(), { kind: 'hours', from: 9, to: 9 });

// drag 16 → 14 (backwards, across a Quarter boundary); passing over a gap keeps the last hour
g.down(hour(16), 0, 0);
assert.deepEqual(g.move(hour(15), 30, 0), [15, 16]);
assert.deepEqual(g.move(null, 40, 0), [15, 16]);
assert.deepEqual(g.move(hour(14), 50, 0), [14, 16]);
assert.deepEqual(g.up(), { kind: 'hours', from: 14, to: 16 });

// a drag stays in its ring: crossing into the other half keeps the last hour
g.down(hour(10), 0, 0);
g.move(hour(11), 30, 0);
assert.deepEqual(g.move(hour(13), 60, 0), [10, 11]);
assert.deepEqual(g.up(), { kind: 'hours', from: 10, to: 11 });

// tap a Quarter button; dragging off it is not a tap
g.down({ kind: 'quarter', start: 6 }, 0, 0);
assert.deepEqual(g.up(), { kind: 'quarter', start: 6 });
g.down({ kind: 'quarter', start: 6 }, 0, 0);
g.move(null, 30, 0);
assert.equal(g.up(), null);

// nothing under the press; up without down; cancel
g.down(null, 0, 0);
assert.equal(g.up(), null);
assert.equal(g.up(), null);
g.down(hour(5), 0, 0);
g.cancel();
assert.equal(g.active, false);
assert.equal(g.up(), null);

// sun: a drag may cross noon; night: across midnight too (tomorrow = 24–29); 24h: not into the other ring
const sun = new CircleGesture(); sun.connected = (a, b) => connected('sun', a, b);
sun.down(hour(11), 0, 0);
assert.deepEqual(sun.move(hour(13), 30, 0), [11, 13]);
const night = new CircleGesture(); night.connected = (a, b) => connected('night', a, b);
night.down(hour(23), 0, 0);
assert.deepEqual(night.move(hour(25), 30, 0), [23, 25]);
const dual = new CircleGesture(); dual.connected = (a, b) => connected('24h', a, b);
dual.down(hour(3, 1), 0, 0);
assert.deepEqual(dual.move(hour(15, 0), 30, 0), [3, 3]);

console.log('planner gesture ok');
