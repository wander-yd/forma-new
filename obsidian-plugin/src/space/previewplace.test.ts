import assert from 'node:assert/strict';
import { PREVIEW, openDelay, placePreview } from './previewplace';

const area = { w: 1000, h: 700 };
const node = { x: 300, y: 200, w: 120, h: 30 };
const win = { w: 300, h: 200 };

// The window goes on the side the children grow to, top edges level.
assert.deepEqual(placePreview(node, 1, win, area), { x: 300 + 120 + PREVIEW.gap, y: 200 });
assert.deepEqual(placePreview({ ...node, x: 500 }, -1, win, area), { x: 500 - PREVIEW.gap - 300, y: 200 });

// No room on that side: it flips.
assert.deepEqual(placePreview({ ...node, x: 700 }, 1, win, area), { x: 700 - PREVIEW.gap - 300, y: 200 });
assert.deepEqual(placePreview({ ...node, x: 100 }, -1, win, area), { x: 100 + 120 + PREVIEW.gap, y: 200 });

// Near the bottom its top is lifted so the whole window shows.
assert.equal(placePreview({ ...node, y: 650 }, 1, win, area).y, 700 - PREVIEW.margin - 200);
// Never above the top.
assert.equal(placePreview({ ...node, y: -50 }, 1, win, area).y, PREVIEW.margin);

// A narrow view with no room on either side: under the Node, or over it when the bottom is full.
const narrow = { w: 380, h: 700 };
assert.deepEqual(placePreview({ x: 40, y: 200, w: 300, h: 30 }, 1, win, narrow), { x: 40, y: 200 + 30 + PREVIEW.gap });
assert.deepEqual(placePreview({ x: 40, y: 560, w: 300, h: 30 }, 1, win, narrow), { x: 40, y: 560 - PREVIEW.gap - 200 });
// ... and kept inside the view sideways.
assert.equal(placePreview({ x: 300, y: 200, w: 70, h: 30 }, 1, win, narrow).x, 380 - PREVIEW.margin - 300);

assert.ok(openDelay('icon') < openDelay('node'), 'the icon opens the window sooner than the Node does');
assert.equal(openDelay('node'), 500);
assert.equal(openDelay('icon'), 200);
console.log('previewplace ok');
