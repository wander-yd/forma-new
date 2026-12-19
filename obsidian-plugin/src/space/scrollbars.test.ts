// The thumbs of a page's scroll bars (src/space/scrollbars.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { MIN_THUMB, scrollThumbs } from './scrollbars';

const near = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} is not ${b}`);
// A page whose things lie from (0, 0) to (3000, 2000); the edge is at the corner, margin 48 / 32 px.
const content = { x: 0, y: 0, w: 3000, h: 2000 };
const edge = { x: 0, y: 0, left: 48, top: 32 };
const track = { h: 900, v: 500 };
const visibleAt = (x: number, y: number, scale = 1) => ({ x, y, w: 1000 / scale, h: 600 / scale });

{
  // At the top of the page (Back to top: the corner is 48 / 32 px in): the thumbs sit at the start of their tracks.
  const b = scrollThumbs(content, edge, visibleAt(-48, -32), 1, track);
  assert.ok(b.h && b.v, 'both bars on a page bigger than the view');
  near(b.h!.pos, 0, 'at the left');
  near(b.v!.pos, 0, 'at the top');
  // The size is what the view shows of the page: 1000 of (3000 + 96 margins) along, 600 of (2000 + 64).
  near(b.h!.len, 900 * 1000 / (3000 + 96), 'width');
  near(b.v!.len, 500 * 600 / (2000 + 64), 'height');
}
{
  // Down and right: the thumbs reach the ends of their tracks at the end of the page, and stay there beyond it.
  const end = scrollThumbs(content, edge, visibleAt(3048 - 1000, 2032 - 600), 1, track);
  near(end.h!.pos + end.h!.len, 900, 'the right end of the page: the thumb is at the end of its track');
  near(end.v!.pos + end.v!.len, 500, 'the bottom end');
  const far = scrollThumbs(content, edge, visibleAt(5000, 4000), 1, track);
  near(far.h!.pos + far.h!.len, 900, 'far past the page: still on the track');
  near(far.v!.pos + far.v!.len, 500, 'and down');
  assert.ok(far.h!.len >= MIN_THUMB && far.h!.len < end.h!.len, 'the page has grown to hold the view: the thumb is shorter');
}
{
  // The middle of the page: between the two ends.
  const mid = scrollThumbs(content, edge, visibleAt(1000, 700), 1, track);
  assert.ok(mid.h!.pos > 0 && mid.h!.pos + mid.h!.len < 900 && mid.v!.pos > 0 && mid.v!.pos + mid.v!.len < 500, 'the middle');
}
{
  // A page the view shows whole has no bar on that axis.
  const small = scrollThumbs({ x: 0, y: 0, w: 300, h: 4000 }, edge, visibleAt(-48, -32), 1, track);
  assert.equal(small.h, null, 'a narrow page: no bar along');
  assert.ok(small.v, 'a long page: a bar down');
  assert.deepEqual(scrollThumbs({ x: 0, y: 0, w: 10, h: 10 }, edge, visibleAt(-48, -32), 1, track), { h: null, v: null }, 'a small page: none');
}
{
  // A very long page: the thumb stops getting shorter at the shortest.
  const huge = scrollThumbs({ x: 0, y: 0, w: 3e6, h: 3e6 }, edge, visibleAt(0, 0), 1, track);
  assert.equal(huge.h!.len, MIN_THUMB);
  assert.equal(huge.v!.len, MIN_THUMB);
}
{
  // k: moving the thumb by d px moves the content by d * k px the other way, and the thumb then sits where it was dragged.
  const from = visibleAt(400, 300);
  const t = scrollThumbs(content, edge, from, 1, track);
  const d = 120;
  const to = visibleAt(from.x + d * t.h!.k, from.y); // the content goes left by d * k = the view's left goes right by it
  const u = scrollThumbs(content, edge, to, 1, track);
  near(u.h!.pos - t.h!.pos, d, 'dragging the thumb d px lands it d px on');
  // The same at 200%: the view shows half as much of the page, the thumb is shorter, and the rule holds.
  const z = scrollThumbs(content, edge, visibleAt(400, 300, 2), 2, track);
  assert.ok(z.h!.len < t.h!.len, 'zoomed in: a shorter thumb');
  const z2 = scrollThumbs(content, edge, visibleAt(400 + d * z.h!.k / 2, 300, 2), 2, track);
  near(z2.h!.pos - z.h!.pos, d, 'the rule at 200%');
}
{
  // Nothing sensible: no zoom, no track, no bars (and no NaN).
  assert.deepEqual(scrollThumbs(content, edge, visibleAt(0, 0), 0, track), { h: null, v: null });
  assert.deepEqual(scrollThumbs(content, edge, visibleAt(0, 0), 1, { h: 0, v: 10 }), { h: null, v: null });
}
console.log('space scrollbars ok');
