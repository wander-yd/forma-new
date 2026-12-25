// How a line between two things runs (docs/design/connectors.md section 3, C2). Run with `npm test`.
import assert from 'node:assert/strict';
import type { End } from './connectorends';
import { Field, LINE, type Way, areaOf, pointOn, wayOf, wordsArea } from './connectorpath';
import type { Area } from './treeframes';

const box = (x: number, y: number, w = 100, h = 40): Area => ({ x, y, w, h });
const end = (id: string, ...areas: Area[]): End => ({ id, areas, inside: false });
const go = (a: End, b: End, others: Area[] = [], wide = 0, lane = 0, edge: { x: number; y: number } | null = null): Way =>
  wayOf({ from: a, to: b, lane }, wide, new Field([...a.areas, ...b.areas, ...others], edge));
/** The side of [r] that point [p] is by. */
const side = (r: Area, p: { x: number; y: number }): string => (p.x < r.x ? 'left' : p.x > r.x + r.w ? 'right' : p.y < r.y ? 'top' : p.y > r.y + r.h ? 'bottom' : 'in');
const sides = (a: Area, b: Area, w: Way): string => `${side(a, w.a)} ${side(b, w.b)}`;
const crosses = (w: Way, r: Area): boolean => Array.from({ length: 101 }, (_, i) => pointOn(w, i / 100)).some((p) => side(r, p) === 'in');

// The near sides, whichever way the other is; the ends stand a little off.
{
  const a = box(0, 0);
  for (const [b, want] of [[box(300, 10), 'right left'], [box(-300, 10), 'left right'], [box(5, 300), 'bottom top'], [box(5, -300), 'top bottom']] as const) {
    assert.equal(sides(a, b, go(end('a', a), end('b', b))), want);
    assert.equal(sides(b, a, go(end('b', b), end('a', a))), want.split(' ').reverse().join(' '), 'the other way round it is the same line');
  }
  const w = go(end('a', a), end('b', box(300, 10)));
  assert.deepEqual([w.a, w.b], [{ x: 100 + LINE.gap, y: 20 }, { x: 300 - LINE.gap, y: 30 }]);
}

// Two Nodes one above the other with hardly room between them: a bow beside them, not an arrow squeezed in between.
{
  const a = box(0, 0, 60, 30), b = box(0, 35, 60, 30), w = go(end('a', a), end('b', b));
  assert.equal(sides(a, b, w), 'right right');
  assert.ok(pointOn(w, 0.5).x >= 60 + LINE.gap + 15, `far enough out to see it: ${pointOn(w, 0.5).x}`);
  const far = box(0, 90, 60, 30);
  assert.equal(sides(a, far, go(end('a', a), end('b', far))), 'bottom top', 'with room there it goes straight down');
}

// Something in between: another side, clear of it, when that is not much longer.
{
  const a = box(0, 0), b = box(300, 0), wall = box(140, -10, 100, 60);
  assert.ok(crosses(go(end('a', a), end('b', b)), wall), 'the straight way goes over it');
  assert.ok(!crosses(go(end('a', a), end('b', b), [wall]), wall));
  // The nearest side of two that a Boundary has.
  const two = end('f', box(-400, 0), box(300, 0));
  assert.ok(go(end('a', a), two).b.x > 100);
  assert.ok(go(end('a', box(-200, 200)), two).b.x < 100);
}

// A side with a line of the tree on it is used only when the others are a good deal longer, and past what is on it.
{
  const a = box(0, 0), b = box(300, 100);
  const busy = { ...end('a', a), sides: { right: { cost: 60 } } };
  assert.equal(side(a, go(busy, end('b', b)).a), 'bottom');
  assert.equal(side(a, go(busy, end('b', box(900, 0))).a), 'right');
  assert.equal(go({ ...end('a', a), sides: { right: { gap: 24 } } }, end('b', box(400, 0))).a.x, 124);
}

// On a page nothing goes past its left and top edge, though it is the short way.
{
  const a = box(0, 0), b = box(0, 200), wall = box(-5, 80, 400, 60);
  const free = go(end('a', a), end('b', b), [wall]), page = go(end('a', a), end('b', b), [wall], 0, 0, { x: -12, y: -12 });
  assert.ok(areaOf(free, 0).x < -30, 'round it on the left');
  assert.ok(Array.from({ length: 21 }, (_, i) => pointOn(page, i / 20)).every((p) => p.x >= -12 && p.y >= -12));
}

// One round the other (a Node to the Boundary it is in): from the inside to its line, the nearest that leaves something to see.
{
  const f = box(0, 0, 400, 200), a = box(20, 70);
  const w = go(end('a', a), end('f', f));
  assert.deepEqual([w.a.y, w.b.x], [70 - LINE.gap, 70], 'up: the left is too close');
  assert.equal(w.b.y, 0);
  const back = go(end('f', f), end('a', a));
  assert.deepEqual([back.a, back.b], [w.b, w.a]);
  const close = go(end('a', box(9, 4, 382, 192)), end('f', f));
  assert.equal(Math.hypot(close.b.x - close.a.x, close.b.y - close.a.y), 9, 'close round it on every side: the most there is');
}

// Beside each other: clear of each other in the middle, also between small Nodes.
{
  const a = end('a', box(0, 0, 60, 20)), b = end('b', box(300, 0, 60, 20));
  const [p, q] = [-0.5, 0.5].map((lane) => pointOn(go(a, b, [], 0, lane), 0.5));
  assert.ok(Math.abs(p.y - q.y) >= LINE.word, `${p.y} and ${q.y}`);
}

// The words: in the middle; clear of what the line goes over when there is a place for them.
{
  const a = end('a', box(0, 0)), b = end('b', box(600, 0));
  const plain = go(a, b, [], 60);
  assert.deepEqual(plain.words, pointOn(plain, 0.5));
  const post = box(320, -400, 50, 800), w = go(a, b, [post], 60), t = wordsArea(w.words, 60);
  assert.ok(t.x + t.w <= post.x || t.x >= post.x + post.w, 'beside what is in the middle');
  const near = go(a, end('b', box(140, 0)), [], 120), n = wordsArea(near.words, 120);
  assert.ok(n.y + n.h <= 0 || n.y >= 40, 'no room between the two: above or below the line');
  // Everything of it is in its rectangle.
  for (const x of [plain, w, near]) {
    const r = areaOf(x, 120), s = wordsArea(x.words, 120);
    assert.ok(s.x >= r.x && s.x + s.w <= r.x + r.w && s.y >= r.y && s.y + s.h <= r.y + r.h);
    for (let i = 0; i <= 20; i++) { const p = pointOn(x, i / 20); assert.ok(p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h); }
  }
}

// Where things are, by place: the same as asking each of them.
{
  let n = 7;
  const rnd = (): number => (n = (n * 16807) % 2147483647) / 2147483647;
  const things = Array.from({ length: 80 }, () => box(rnd() * 3000 - 1500, rnd() * 3000 - 1500, rnd() * 500, rnd() * 300)), field = new Field(things);
  for (let i = 0; i < 500; i++) {
    const x = rnd() * 3400 - 1700, y = rnd() * 3400 - 1700, r = box(x, y, rnd() * 200, 18);
    assert.equal(field.at(x, y) > 0, things.some((t) => x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h));
    assert.equal(field.free(r), !things.some((t) => r.x < t.x + t.w && t.x < r.x + r.w && r.y < t.y + t.h && t.y < r.y + r.h));
  }
}
