// The one size rule of a drawn picture (src/attach/size.ts). Run with `npm test`. (free.test.ts has the sizes on the space.)

import assert from 'node:assert/strict';
import { fitWidth, hasSize, pictureSize } from './size';

const big = { w: 1200, h: 600 };
assert.ok(hasSize({ width: 3, height: 2 }) && !hasSize({ width: 3 }) && !hasSize({}));

// What the line stores wins, wherever the picture is.
for (const place of ['text', 'space'] as const) {
  assert.deepEqual(pictureSize({ width: 300, height: 90 }, big, place), { w: 300, h: 90 }, place);
  assert.deepEqual(pictureSize({ width: 300 }, big, place), { w: 300, h: 150 }, `${place}: a width alone keeps the file's shape`);
}
// Nothing stored: in a text the file's own size, on the space at most 300 wide.
assert.deepEqual(pictureSize({}, big, 'text'), big);
assert.deepEqual(pictureSize({}, big, 'space'), { w: 300, h: 150 });
// Not loaded either: a guess, with the width that is stored.
assert.deepEqual(pictureSize({}, null, 'text'), { w: 200, h: 150 });
assert.deepEqual(pictureSize({}, null, 'space'), { w: 300, h: 200 });
assert.deepEqual(pictureSize({ width: 100 }, null, 'text'), { w: 100, h: 75 });
assert.deepEqual(pictureSize({ width: 100 }, { w: 5000, h: 1 }, 'text'), { w: 100, h: 1 }, 'never flatter than a pixel');

assert.deepEqual(fitWidth({ w: 600, h: 300 }, 200), { w: 200, h: 100 });
assert.deepEqual(fitWidth({ w: 100, h: 300 }, 200), { w: 100, h: 300 }, 'narrow enough: as it is');
console.log('attach/size ok');
