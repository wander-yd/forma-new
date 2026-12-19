// The thumbs of a page's scroll bars (src/space/scrollbars.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { MIN_THUMB, scrollThumbs } from './scrollbars';
import type { Edge } from './viewport';

const near = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} is not ${b}`);
// A page whose things lie from (0, 0) to (3000, 2000); the edge is at the corner, margin 48 / 32 px. The view may go until its
// left / top edge reaches the far end (one screen of nothing past the last thing): the same limit the viewport keeps.
const edge: Edge = { x: 0, y: 0, left: 48, top: 32, far: { x: 3000, y: 2000 } };
const track = { h: 900, v: 500 };
const visibleAt = (x: number, y: number, scale = 1) => ({ x, y, w: 1000 / scale, h: 600 / scale });

{
  // At the top of the page (Back to top: the corner is 48 / 32 px in): the thumbs sit at the start of their tracks.
  const b = scrollThumbs(edge, visibleAt(-48, -32), 1, track);
  assert.ok(b.h && b.v, 'both bars');
  near(b.h!.pos, 0, 'at the left');
  near(b.v!.pos, 0, 'at the top');
  // The size is what the view shows of everything it can reach: 1000 of (48 + 3000 + 1000) along, 600 of (32 + 2000 + 600).
  near(b.h!.len, 900 * 1000 / (48 + 3000 + 1000), 'width');
  near(b.v!.len, 500 * 600 / (32 + 2000 + 600), 'height');
}
{
  // The end: the view's left / top edge at the far end of the page is the end of the track, and the thumb stays on the track.
  const end = scrollThumbs(edge, visibleAt(3000, 2000), 1, track);
  near(end.h!.pos + end.h!.len, 900, 'the right end of the page: the thumb is at the end of its track');
  near(end.v!.pos + end.v!.len, 500, 'the bottom end');
  const past = scrollThumbs(edge, visibleAt(5000, 4000), 1, track);
  near(past.h!.pos + past.h!.len, 900, 'a view that is past it (before the next move holds it): still on the track');
  near(past.v!.pos + past.v!.len, 500, 'and down');
}
{
  // A page with something put further out: the end moves and the thumb is shorter (more to scroll over).
  const t = scrollThumbs(edge, visibleAt(400, 300), 1, track);
  const grown = scrollThumbs({ ...edge, far: { x: 6000, y: 4000 } }, visibleAt(400, 300), 1, track);
  assert.ok(grown.h!.len < t.h!.len && grown.v!.len < t.v!.len, 'the page grew: shorter thumbs');
  assert.ok(grown.h!.pos < t.h!.pos, 'and the same view is nearer the start');
}
{
  const mid = scrollThumbs(edge, visibleAt(1000, 700), 1, track);
  assert.ok(mid.h!.pos > 0 && mid.h!.pos + mid.h!.len < 900 && mid.v!.pos > 0 && mid.v!.pos + mid.v!.len < 500, 'the middle');
}
{
  // A small page has bars too (there is a screen of nothing to go over), and a very long one a thumb of the shortest size.
  const small = scrollThumbs({ ...edge, far: { x: 10, y: 10 } }, visibleAt(-48, -32), 1, track);
  assert.ok(small.h && small.v, 'a small page: bars');
  const huge = scrollThumbs({ ...edge, far: { x: 3e6, y: 3e6 } }, visibleAt(0, 0), 1, track);
  assert.equal(huge.h!.len, MIN_THUMB);
  assert.equal(huge.v!.len, MIN_THUMB);
}
{
  // k: moving the thumb by d px moves the content by d * k px the other way, and the thumb then sits where it was dragged.
  const from = visibleAt(400, 300);
  const t = scrollThumbs(edge, from, 1, track);
  const d = 120;
  const to = visibleAt(from.x + d * t.h!.k, from.y); // the content goes left by d * k = the view's left goes right by it
  const u = scrollThumbs(edge, to, 1, track);
  near(u.h!.pos - t.h!.pos, d, 'dragging the thumb d px lands it d px on');
  const to2 = visibleAt(from.x, from.y + d * t.v!.k);
  near(scrollThumbs(edge, to2, 1, track).v!.pos - t.v!.pos, d, 'and down');
  // The same at 200%: the view shows half as much of the page, the thumb is shorter, and the rule holds.
  const z = scrollThumbs(edge, visibleAt(400, 300, 2), 2, track);
  assert.ok(z.h!.len < t.h!.len, 'zoomed in: a shorter thumb');
  const z2 = scrollThumbs(edge, visibleAt(400 + d * z.h!.k / 2, 300, 2), 2, track);
  near(z2.h!.pos - z.h!.pos, d, 'the rule at 200%');
}
{
  // Dragging the thumb to the end of its track reaches the far end the viewport holds the view at, and no further.
  const t = scrollThumbs(edge, visibleAt(-48, -32), 1, track);
  const toEnd = (track.h - t.h!.len) * t.h!.k; // px the content goes left for the whole travel
  near(-48 + toEnd, 3000, 'the whole track is the way from the edge to the far end');
}
{
  // With the setting's extra space (hold) the track ends where the viewport holds the view: sooner by the held px.
  const held: Edge = { ...edge, hold: { x: 900, y: 600 } };
  const t = scrollThumbs(held, visibleAt(-48, -32), 1, track);
  const toEnd = (track.h - t.h!.len) * t.h!.k;
  near(-48 + toEnd, 3000 - 900, 'the end of the track is the held end');
  const tiny = scrollThumbs({ ...held, far: { x: 500, y: 400 } }, visibleAt(-48, -32), 1, track);
  assert.equal(tiny.h, null, 'a page smaller than the held space: no bar, no NaN');
  assert.equal(tiny.v, null);
  const t2 = scrollThumbs(held, visibleAt(3000 - 900, 0), 1, track);
  near(t2.h!.pos, track.h - t2.h!.len, 'a view at the held end: the thumb is at the end of the track');
}
{
  // Nothing sensible: no zoom, no track, no far end (an older edge): no bars (and no NaN).
  assert.deepEqual(scrollThumbs(edge, visibleAt(0, 0), 0, track), { h: null, v: null });
  assert.deepEqual(scrollThumbs(edge, visibleAt(0, 0), 1, { h: 0, v: 10 }), { h: null, v: null });
  const { far: _far, ...noFar } = edge;
  assert.deepEqual(scrollThumbs(noFar, visibleAt(0, 0), 1, track), { h: null, v: null });
}
console.log('space scrollbars ok');
