// Which buttons of a bar that is too narrow go behind its "⋯" button (design top-toolbar.md, point 4). Run with `npm test`.

import assert from 'node:assert/strict';
import { overflow } from './overflow';

const items = (...w: number[]): { id: string; w: number }[] => w.map((x, i) => ({ id: String.fromCharCode(97 + i), w: x }));
const order = ['e', 'd', 'c'];

// Everything fits: nothing goes, and no "⋯" button is needed.
assert.deepEqual(overflow(items(10, 10, 10, 10, 10), 50, 20, order), []);
assert.deepEqual(overflow(items(10, 10, 10, 10, 10), 500, 20, order), []);

// One short: the first in the drop order goes, and the "⋯" button takes its room.
// 5 x 10 = 50 > 40. Drop e: 40 + 20 (⋯) = 60 > 40, drop d: 30 + 20 = 50 > 40, drop c: 20 + 20 = 40 fits.
assert.deepEqual(overflow(items(10, 10, 10, 10, 10), 40, 20, order), ['e', 'd', 'c']);
// A little more room: two go.
assert.deepEqual(overflow(items(10, 10, 10, 10, 10), 50 - 1, 5, order), ['e']);

// Nothing in the drop order is ever hidden, even when it does not fit: the rest of the bar keeps its place.
assert.deepEqual(overflow(items(10, 10, 10, 10, 10), 5, 20, order), ['e', 'd', 'c']);
assert.deepEqual(overflow(items(10, 10), 0, 20, order), []);

// The order is the order given, not the order on the bar.
assert.deepEqual(overflow(items(10, 10, 10, 10, 10), 40, 20, ['a', 'e', 'b', 'c', 'd']), ['a', 'e', 'b']);

console.log('ok - overflow');
