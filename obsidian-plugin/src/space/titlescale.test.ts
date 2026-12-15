// Scaling the pictures written in Node titles (space/titlescale.ts): one ratio for all of them, and the width a Node needs
// for them. Run with `npm test`.

import assert from 'node:assert/strict';
import { scaleTitlePictures, titleWidthFor } from './titlescale';

const pic = (key: string, x: number, y: number, w: number, h: number) => ({ key, x, y, w, h });
const sizes = (m: Map<string, { w: number; h: number }>): Record<string, number[]> => Object.fromEntries([...m].map(([k, v]) => [k, [v.w, v.h]]));

// One picture: the bottom-right corner 100 wider keeps its shape.
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100)], 'se', 100, 0)), { a: [300, 150] });
// The top-left corner pulled outwards grows it, pushed inwards shrinks it.
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100)], 'nw', -50, 0)), { a: [250, 125] });
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100)], 'nw', 100, 0)), { a: [100, 50] });
// Whichever way the pointer went further sets the size.
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100)], 'se', 10, 100)), { a: [400, 200] });
// The phone's round handle only goes sideways.
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100)], 'e', 50, 999)), { a: [250, 125] });
// Never narrower than 24, never wider than 3000.
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100)], 'se', -500, 0)), { a: [24, 12] });
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100)], 'se', 99999, 0)), { a: [3000, 1500] });
// Several: one ratio, each keeps its shape; the box around them sets it (200 wide and 100 tall, 20% more).
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100), pic('b', 0, 120, 100, 80)], 'se', 40, 0)), { a: [240, 120], b: [120, 96] });
// The narrowest holds all the others at the same ratio.
assert.deepEqual(sizes(scaleTitlePictures([pic('a', 0, 0, 200, 100), pic('b', 0, 120, 30, 30)], 'se', -400, 0)), { a: [160, 80], b: [24, 24] });
// A Node grows to let its pictures be as wide as they are made, and never narrows.
assert.equal(titleWidthFor(300, 8, undefined, 300), null, 'a picture as wide as the default text fits');
assert.equal(titleWidthFor(420, 8, undefined, 300), 436, 'wider: the width is the picture plus the paddings');
assert.equal(titleWidthFor(200, 8, 500, 300), null, 'room in a custom width');
assert.equal(titleWidthFor(500, 8, 500, 300), 516, 'a custom width that is too narrow grows');
assert.equal(titleWidthFor(484, 8, 500, 300), null, 'exactly the room it has');
// Nothing to scale.
assert.equal(scaleTitlePictures([], 'se', 5, 5).size, 0);
console.log('title picture scale ok');
