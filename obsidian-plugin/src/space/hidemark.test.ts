// The "✓ N" mark and the corner hint's words (src/space/hidemark.ts, docs/design/top-bar-display.md section 5, HD2). Run with `npm test`.

import assert from 'node:assert/strict';
import type { Box } from '../layout';
import { MARK_TOUCH, hiddenMarkAt, hintText, hiddenRect, hiddenShown, hiddenText } from './hidemark';
import { NO_LOOK } from './hide';

const box = (id: string, x: number, y: number, side: 1 | -1, hiddenHere?: number): Box => ({ id, x, y, w: 100, h: 30, side, ...(hiddenHere ? { hiddenHere } : {}) } as unknown as Box);

// The words: a count, "99+" past two digits.
assert.equal(hiddenText(3), '✓ 3');
assert.equal(hiddenText(99), '✓ 99');
assert.equal(hiddenText(100), '✓ 99+');

// Shown for a Node with something hidden under it, and not when zoomed far out.
assert.equal(hiddenShown({ hiddenHere: 2 }, 1), true);
assert.equal(hiddenShown({}, 1), false);
assert.equal(hiddenShown({ hiddenHere: 0 }, 1), false);
assert.equal(hiddenShown({ hiddenHere: 2 }, 0.3), false);

// Under the box at its outer end: the right end of a Node on the right, the left end of one on the left; wider for more digits.
{
  const right = hiddenRect(box('r', 200, 100, 1), 5), left = hiddenRect(box('l', 200, 100, -1), 5);
  assert.equal(right.x + right.w, 300, 'its right edge is the box\'s outer edge');
  assert.equal(left.x, 200, 'its left edge is the box\'s outer edge');
  assert.ok(right.y > 100 + 30 - right.h && right.y < 130 + 10, 'it hangs below the box, within the gap between siblings (10)');
  assert.ok(hiddenRect(box('r', 200, 100, 1), 50).w > right.w, 'two digits are wider');
}

// A point on the mark hits it; one on the box beside it does not; a finger's room around it counts only where no box is.
{
  const a = box('a', 200, 100, 1, 3), b = box('b', 200, 150, 1);
  const r = hiddenRect(a, 3);
  assert.equal(hiddenMarkAt([a, b], r.x + 2, r.y + 2, 1), 'a', 'on the mark');
  assert.equal(hiddenMarkAt([a, b], 210, 110, 1), null, 'on the Node itself: the Node');
  assert.equal(hiddenMarkAt([a, b], r.x + r.w / 2, r.y + r.h / 2, 0.3), null, 'zoomed far out there is no mark');
  // To the left of the mark and below it, outside every box: a finger's room (44 screen px around its middle).
  const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  assert.equal(hiddenMarkAt([a], mid.x - MARK_TOUCH / 2 + 1, mid.y, 1), null, 'a mouse has no room around it');
  assert.equal(hiddenMarkAt([a], mid.x - MARK_TOUCH / 2 + 1, mid.y, 1, true), 'a', 'a finger has room to the left');
  assert.equal(hiddenMarkAt([a], mid.x - MARK_TOUCH, mid.y, 1, true), null, 'but not past 44 px');
  assert.equal(hiddenMarkAt([a], mid.x, mid.y + MARK_TOUCH / 2 - 1, 1, true), 'a', 'room below');
  // Zoomed out the room grows in the world (a finger is the same size on the screen).
  assert.equal(hiddenMarkAt([a], mid.x - MARK_TOUCH, mid.y, 0.5, true), 'a', 'at half size 44 px is 88 world px');
  // A box wins in the room: B sits where the room would reach.
  assert.equal(hiddenMarkAt([a, b], 250, 160, 1), null, 'inside B: B');
  // The mark hangs over its own box a little: there it counts; over a neighbour's box the neighbour wins.
  {
    const lower = box('lower', 200, 100 + 30 + 4, 1); // 4 px under A: the mark (9 px below A) reaches into it
    const m = r;
    const into = { x: m.x + m.w - 2, y: lower.y + 2 };
    assert.ok(into.y < m.y + m.h, 'the mark reaches into the box below');
    assert.equal(hiddenMarkAt([a, lower], into.x, into.y, 1), null, 'inside the neighbour: the neighbour');
    assert.equal(hiddenMarkAt([a, lower], m.x + 1, 100 + 30 - 2, 1), 'a', 'over A\'s own bottom edge: the mark');
  }
  // Two marks: the nearer one by its own rectangle.
  const c = box('c', 200, 300, 1, 2);
  const rc = hiddenRect(c, 2);
  assert.equal(hiddenMarkAt([a, c], rc.x + 1, rc.y + 1, 1), 'c');
}

// The hint: Hide Done alone says "Done"; with a filter it says only how many; nothing hidden, nothing said.
assert.equal(hintText({ hideDone: true, filter: {} }, 6), '6 Done hidden');
assert.equal(hintText({ hideDone: true, filter: { tags: ['x'] } }, 6), '6 hidden');
assert.equal(hintText({ hideDone: false, filter: { tags: ['x'] } }, 2), '2 hidden');
assert.equal(hintText({ hideDone: true, filter: {} }, 0), '');
assert.equal(hintText(NO_LOOK, 4), '');
