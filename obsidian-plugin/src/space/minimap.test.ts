import assert from 'node:assert/strict';
import { MINIMAP, contentBounds, dotRects, fitMini, frameOf, miniRect, miniToWorld, panDelta, showMinimap } from './minimap';

const box = (x: number, y: number, w = 100, h = 20) => ({ x, y, w, h });
const view = { x: 0, y: 0, w: 1000, h: 800 };

// The bounds of what is drawn: every box, nothing when there are none.
assert.equal(contentBounds([]), null);
assert.deepEqual(contentBounds([box(0, 0), box(300, -50, 100, 100)]), { x: 0, y: -50, w: 400, h: 100 });

// It is shown only when there is something to find: more than one box, and not all of them in the view already.
assert.equal(showMinimap(null, view, 0), false, 'an empty space has none');
assert.equal(showMinimap({ x: 10, y: 10, w: 100, h: 100 }, view, 1), false, 'one box is nothing to find');
assert.equal(showMinimap({ x: 10, y: 10, w: 500, h: 500 }, view, 40), false, 'all in view: nothing to navigate');
assert.equal(showMinimap({ x: 10, y: 10, w: 1500, h: 500 }, view, 40), true, 'part of it is off screen');
assert.equal(showMinimap({ x: -300, y: 10, w: 200, h: 500 }, view, 40), true, 'all of it off screen');

// The frame is the content and the view together, so the view box is always inside it.
assert.deepEqual(frameOf({ x: 0, y: 0, w: 4000, h: 3000 }, view), { x: 0, y: 0, w: 4000, h: 3000 });
assert.deepEqual(frameOf({ x: 100, y: 100, w: 200, h: 200 }, { x: -50, y: 0, w: 500, h: 800 }), { x: -50, y: 0, w: 500, h: 800 });

// Fitting the frame into the minimap: scaled to the more crowded axis, centred on the other, nothing outside the pad.
const frame = { x: 0, y: 0, w: 4000, h: 1000 };
const m = fitMini(frame, MINIMAP);
const whole = miniRect(m, frame);
assert.ok(whole.x >= MINIMAP.pad - 1e-9 && whole.x + whole.w <= MINIMAP.w - MINIMAP.pad + 1e-9, 'inside across');
assert.ok(whole.y >= MINIMAP.pad - 1e-9 && whole.y + whole.h <= MINIMAP.h - MINIMAP.pad + 1e-9, 'inside down');
assert.ok(Math.abs(whole.w - (MINIMAP.w - 2 * MINIMAP.pad)) < 1e-9, 'the wide axis fills the width');
assert.ok(Math.abs(whole.y + whole.h / 2 - MINIMAP.h / 2) < 1e-9, 'the short axis is centred');
// Round trip: a point goes to the minimap and back.
const back = miniToWorld(m, { x: whole.x + whole.w / 4, y: MINIMAP.h / 2 });
assert.ok(Math.abs(back.x - 1000) < 1e-6 && Math.abs(back.y - 500) < 1e-6, JSON.stringify(back));
// A frame with no size does not divide by zero.
assert.ok(Number.isFinite(fitMini({ x: 5, y: 5, w: 0, h: 0 }, MINIMAP).scale));

// Dots: a rectangle per box, never thinner than a pixel and a half, so a small box still shows.
const dots = dotRects([box(0, 0, 100, 20), box(3900, 980, 100, 20)], m);
assert.equal(dots.length, 2);
for (const d of dots) assert.ok(d.w >= 1.5 && d.h >= 1.5);
assert.ok(dots[0].x < dots[1].x && dots[0].y < dots[1].y, 'in the same order as the map');

// Dragging: grabbed where it is, the view moves with the pointer, in screen px (the content moves the other way).
const at = { x: 1000, y: 200, w: 500, h: 400 }; // visible, world units, at 50 % zoom
const vr = miniRect(m, at);
const grab = { x: 10, y: 5 };
const same = panDelta(m, at, 0.5, { x: vr.x + grab.x, y: vr.y + grab.y }, grab);
assert.ok(Math.abs(same.dx) < 1e-6 && Math.abs(same.dy) < 1e-6, 'pointer where it grabbed: no move');
const right = panDelta(m, at, 0.5, { x: vr.x + grab.x + 10, y: vr.y + grab.y }, grab);
assert.ok(right.dx < 0 && Math.abs(right.dy) < 1e-6, 'the view goes right, so the content goes left');
assert.ok(Math.abs(right.dx + (10 / m.scale) * 0.5) < 1e-6, `10 minimap px = ${10 / m.scale} units = ${(10 / m.scale) * 0.5} screen px: ${right.dx}`);
// A pointer let go far outside cannot lose the map: the view's middle stops at the edge of the minimap.
const far = panDelta(m, at, 0.5, { x: 5000, y: 5000 }, grab);
const after = { x: at.x - far.dx / 0.5, y: at.y - far.dy / 0.5, w: at.w, h: at.h };
const mid = miniRect(m, after);
assert.ok(mid.x + mid.w / 2 <= MINIMAP.w + 1e-6 && mid.y + mid.h / 2 <= MINIMAP.h + 1e-6, 'the middle of the view box stays inside the minimap');

// PG3 (docs/design/page-space.md section 3, row 13): a page's title is a line, not a box: as thin as a dot, at the foot of the title.
{
  const title = { x: 0, y: 0, w: 320, h: 70, page: { created: '', textH: 36 } };
  const mm = { scale: 0.1, ox: 0, oy: 0 };
  const [t, n] = dotRects([title, { x: 0, y: 200, w: 100, h: 40 }], mm);
  assert.ok(t.h <= 1.5 + 1e-9 && t.w >= 32 - 1e-9, `the title is a line (${t.w} x ${t.h})`);
  assert.ok(Math.abs(t.y + t.h / 2 - 7) < 1e-6, `at the foot of the title (${t.y + t.h / 2})`);
  assert.deepEqual([n.w, n.h], [10, 4], 'other boxes are as before');
  console.log('ok - page title in the minimap');
}
