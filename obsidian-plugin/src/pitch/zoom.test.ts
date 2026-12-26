import assert from 'node:assert/strict';
import { NO_ZOOM, kept, pinched, settled } from './zoom';

// Spread to twice the size around the middle of a 400 by 800 screen: the middle stays where it is.
const twice = pinched(NO_ZOOM, 2, 200, 400, 0, 0);
assert.deepEqual(twice, { k: 2, x: -200, y: -400 });
// The two fingers move together: what is zoomed goes with them.
assert.deepEqual(pinched(twice, 2, 230, 390, 30, -10), { k: 2, x: -170, y: -410 });
// Never smaller than the step, never larger than four times, and no edge of the screen comes into it.
assert.equal(pinched(NO_ZOOM, 0.3, 200, 400, 0, 0).k, 1);
assert.equal(pinched(NO_ZOOM, 9, 200, 400, 0, 0).k, 4);
assert.deepEqual(kept({ k: 2, x: 50, y: -900 }, 400, 800), { k: 2, x: 0, y: -800 });
assert.deepEqual(kept({ k: 1, x: 50, y: 20 }, 400, 800), NO_ZOOM);
// Barely zoomed when the fingers lift is not zoomed.
assert.deepEqual(settled({ k: 1.05, x: -4, y: -2 }), NO_ZOOM);
assert.deepEqual(settled(twice), twice);
