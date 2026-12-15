// Where the map goes when a link is followed, and the way back (src/mapview/linkjump.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { BackStack, centreOn } from './linkjump';

const view = { w: 1000, h: 600 };

// The target's middle goes to the middle of the view.
{
  const r = centreOn({ x: 100, y: 50, w: 200, h: 100 }, view, 1);
  assert.deepEqual(r, { tx: 500 - 200, ty: 300 - 100, scale: 1 });
}
// Zoomed out further than 100%: back to 100% so the note can be read; zoomed in already: left as it is.
assert.equal(centreOn({ x: 0, y: 0, w: 100, h: 50 }, view, 0.4).scale, 1);
assert.equal(centreOn({ x: 0, y: 0, w: 100, h: 50 }, view, 0.99).scale, 1);
assert.equal(centreOn({ x: 0, y: 0, w: 100, h: 50 }, view, 2).scale, 2);
{
  const r = centreOn({ x: 100, y: 50, w: 200, h: 100 }, view, 2);
  assert.deepEqual(r, { tx: 500 - 200 * 2, ty: 300 - 100 * 2, scale: 2 }, 'the centre is placed at the zoom it ends with');
}
// A target taller than the view starts at the top (24 px margin), so its first line is what you see.
{
  const r = centreOn({ x: 0, y: 1000, w: 100, h: 2000 }, view, 1);
  assert.equal(r.ty, 24 - 1000);
  assert.equal(r.tx, 500 - 50);
}
// Wider than the view: starts at the left.
assert.equal(centreOn({ x: 400, y: 0, w: 3000, h: 50 }, view, 1).tx, 24 - 400);

// The way back: last in, first out, and it does not grow without end.
{
  const s = new BackStack<number>(3);
  assert.equal(s.size, 0);
  assert.equal(s.pop(), undefined);
  s.push(1); s.push(2); s.push(3); s.push(4);
  assert.equal(s.size, 3, 'the oldest is dropped');
  assert.equal(s.pop(), 4);
  assert.equal(s.pop(), 3);
  assert.equal(s.pop(), 2);
  assert.equal(s.pop(), undefined);
  s.push(9);
  s.clear();
  assert.equal(s.size, 0);
}
