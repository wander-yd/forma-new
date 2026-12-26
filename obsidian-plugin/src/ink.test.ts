// A stroke's shape and the eraser (src/ink.ts).
import assert from 'node:assert/strict';
import { inkEnd, inkPath, inkPiece, inkTouched } from './ink';

const L = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
assert.equal(inkPath([]), '');
assert.equal(inkPath([{ x: 3, y: 4 }]), 'M3 4L3 4', 'one point: a dot');
assert.equal(inkPath(L.slice(0, 2)), 'M0 0L5 0L10 0');
assert.equal(inkPath(L), 'M0 0L5 0Q10 0 10 5L10 10', 'a curve through the middles, straight at both ends');

// The pieces painted one by one join up, and end where the end begins: the same shape as the whole path.
{
  const many = Array.from({ length: 12 }, (_, i) => ({ x: i * 7, y: (i * i) % 11 }));
  let at = many[0];
  for (let i = 1; i < many.length; i++) {
    const p = inkPiece(many, i);
    assert.deepEqual(p.from, at, `piece ${i} begins where the one before ended`);
    at = p.to;
  }
  assert.deepEqual(inkEnd(many), { from: at, to: many[11] });
}

const at = (x: number, y: number): { x: number; y: number } => ({ x, y });
assert.ok(inkTouched(L, at(5, 3), at(5, 3), 4), 'a press beside the line');
assert.ok(!inkTouched(L, at(5, 6), at(5, 6), 4), 'too far from it');
assert.ok(inkTouched(L, at(5, -50), at(5, 50), 1), 'a quick swipe across it, with no point near');
assert.ok(!inkTouched(L, at(-20, -50), at(-20, 50), 4), 'a swipe past it');
assert.ok(inkTouched([at(1, 1)], at(0, -9), at(0, 9), 2), 'a dot');
assert.ok(inkTouched(L, at(5, -2), at(6, -2), 3), 'along it');

console.log('ink ok');
