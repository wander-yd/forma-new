// The fingers down on a full screen picture or PDF page (ui/fingers.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { Fingers } from './fingers';

const f = new Fingers();
assert.equal(f.press(1, 100, 100), false);
assert.deepEqual(f.move(1, 110, 90), { dx: 10, dy: -10 });
assert.equal(f.move(2, 0, 0), null, 'one that is not down');
assert.equal(f.press(2, 210, 90), true, 'the second starts a pinch');
assert.deepEqual(f.move(2, 310, 90), { dx: 100, dy: 0, two: { ratio: 2, x: 210, y: 90, dx: 50, dy: 0 } });
assert.equal(f.lift(2), false, 'one is still down');
assert.equal(f.pinched, true, 'and what it does is not a swipe');
assert.deepEqual(f.move(1, 120, 90), { dx: 10, dy: 0 });
assert.equal(f.lift(9), false);
assert.equal(f.lift(1), true);
assert.equal(f.pinched, false);
assert.equal(f.count, 0);
console.log('fingers: ok');
