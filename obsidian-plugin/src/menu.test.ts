// Selection toolbar placement (src/menu.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { placeMenu } from './menu';

const topic = { x: 100, y: 300, w: 80, h: 30 };
// centred above, 12 px gap
assert.deepEqual(placeMenu(topic, 200, 40, 400, 800, 56), { left: 40, top: 248 });
// near the top of the safe area: below, 12 px gap
assert.deepEqual(placeMenu({ ...topic, y: 80 }, 200, 40, 400, 800, 56), { left: 40, top: 122 });
// kept 16 px from the sides
assert.equal(placeMenu({ ...topic, x: -50 }, 200, 40, 400, 800, 56).left, 16);
assert.equal(placeMenu({ ...topic, x: 380 }, 200, 40, 400, 800, 56).left, 184);
// menu wider than the view: pinned at the left margin
assert.equal(placeMenu(topic, 500, 40, 400, 800, 56).left, 16);
// a topic filling the view: anchored at the tap point
assert.deepEqual(placeMenu({ x: 0, y: 0, w: 400, h: 800 }, 200, 40, 400, 800, 56, 0, { x: 200, y: 400 }), { left: 100, top: 348 });
// ...but only when there is no room above and below
assert.deepEqual(placeMenu(topic, 200, 40, 400, 800, 56, 0, { x: 0, y: 0 }), { left: 40, top: 248 });
console.log('ok - menu placement');
