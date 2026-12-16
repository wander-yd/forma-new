// Smallest and largest of a long list (src/core/extent.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { minOf, maxOf } from './extent';

// Same answers as Math.min / Math.max on short lists, including the empty one.
assert.equal(minOf([3, -1, 2]), -1);
assert.equal(maxOf([3, -1, 2]), 3);
assert.equal(minOf([]), Infinity);
assert.equal(maxOf([]), -Infinity);
assert.equal(minOf([], 5), 5);
assert.equal(maxOf([], 5), 5);
assert.equal(minOf([2, 3], 1), 1);
assert.equal(maxOf([2, 3], 9), 9);

// 100,000 and more: the spread form Math.min(...list) runs out of stack from about 125,000.
const big = Array.from({ length: 100_000 }, (_, i) => (i * 7919) % 100_003);
assert.equal(minOf(big), Math.min(...big));
assert.equal(maxOf(big), Math.max(...big));
const bigger = Array.from({ length: 300_000 }, (_, i) => i - 1000);
assert.equal(minOf(bigger), -1000);
assert.equal(maxOf(bigger), 298_999);

console.log('ok - smallest and largest of long lists');
