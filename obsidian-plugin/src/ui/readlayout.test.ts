// Where a page lies full screen and what turns it (ui/readlayout.ts, docs/design/read-pdf.md R3). Run with `npm test`.
import assert from 'node:assert/strict';
import { MAX_ZOOM, WheelTurn, atBottom, atTop, clampView, pageSize, startView, swipeTurn, swipeWay, zoomAt } from './readlayout';

const paper = { w: 800, h: 1131 };
const desk = { w: 1200, h: 700 }, phone = { w: 411, h: 800 };

const big = pageSize(desk, paper, false);
assert.deepEqual([big.w, Math.round(big.h)], [900, 1272], 'a desktop: 900 wide at most, scrolled');
assert.equal(pageSize(phone, paper, true).w, 395, 'a phone: as wide as the screen');
assert.equal(pageSize({ w: 500, h: 700 }, paper, false).w, 468, 'a narrow pane');

// A page taller than the area starts at its top, or at its end, and cannot be dragged past either.
const top = startView(desk, big, 16), end = startView(desk, big, 16, true);
assert.deepEqual([top.x, top.y], [150, 16]);
assert.equal(end.y, 700 - 16 - big.h);
assert.deepEqual([atTop(desk, big, top, 16), atBottom(desk, big, top, 16)], [true, false]);
assert.deepEqual([atTop(desk, big, end, 16), atBottom(desk, big, end, 16)], [false, true]);
assert.equal(clampView(desk, big, { zoom: 1, x: 900, y: 500 }, 16).y, 16);
assert.equal(clampView(desk, big, { zoom: 1, x: 900, y: 500 }, 16).x, 150, 'narrower than the area: in its middle');

// One that fits sits in the middle and is at both ends.
const small = pageSize(phone, paper, true), mid = startView(phone, small, 8);
assert.equal(mid.y, (800 - small.h) / 2);
assert.deepEqual([atTop(phone, small, mid, 8), atBottom(phone, small, mid, 8)], [true, true]);

// Zooming keeps the point under the fingers, and stops at 1 and at the most.
const zoomed = zoomAt(phone, small, mid, 2, 205.5, 400, 8);
assert.equal(zoomed.zoom, 2);
assert.ok(Math.abs((205.5 - zoomed.x) / 2 - (205.5 - mid.x)) < 1e-6 && Math.abs((400 - zoomed.y) / 2 - (400 - mid.y)) < 1e-6);
assert.equal(zoomAt(phone, small, mid, 99, 0, 0, 8).zoom, MAX_ZOOM);
assert.deepEqual(zoomAt(phone, small, zoomed, 0.2, 10, 10, 8), mid);

// A swipe: the way is picked after 10 px; sideways 60 px turns.
assert.equal(swipeWay(5, 5), null);
assert.equal(swipeWay(-20, 8), 'x');
assert.equal(swipeWay(4, 30), 'y');
assert.deepEqual([swipeTurn(-80), swipeTurn(80), swipeTurn(-40)], [1, -1, 0], 'to the left is the next page');

// The wheel turns a page only with a roll that starts at its end, and once per roll.
const w = new WheelTurn();
assert.equal(w.roll(100, 0, true, false), 0, 'not at the bottom yet');
assert.equal(w.roll(100, 100, false, true), 0, 'the same roll got there: it does not turn');
assert.equal(w.roll(100, 1000, false, true), 1, 'the next one does');
assert.equal(w.spent, true);
assert.equal(w.roll(100, 1100, true, true), 0, 'and only once, however long it coasts');
assert.equal(w.roll(100, 1300, true, true), 0);
assert.equal(w.roll(100, 2000, true, true), 1, 'a new roll on a page that fits');
assert.equal(w.roll(-100, 3000, true, true), -1, 'back');
assert.equal(w.roll(-100, 4000, false, true), 0, 'up in the middle of a page scrolls');
// A trackpad's small steps add up; a change of way starts again.
const t = new WheelTurn();
assert.equal(t.roll(15, 0, true, true), 0);
assert.equal(t.roll(-15, 16, true, true), 0);
assert.equal(t.roll(-15, 32, true, true), 0);
assert.equal(t.roll(-15, 48, true, true), -1);
assert.equal(new WheelTurn().roll(0, 0, true, true), 0);
console.log('readlayout: ok');
