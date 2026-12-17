// The order of the page after a draw that keeps its elements (src/space/arrange.ts): exactly what is wanted, and
// nothing that was in place is moved. Run with `npm test`.

import assert from 'node:assert/strict';
import { arrange, staying } from './arrange';

class El {
  parent: Page | null = null;
  constructor(readonly name: string) {}
  remove(): void { this.parent?.take(this); }
}
class Page {
  children: El[] = [];
  moves: string[] = [];
  take(c: El): void { this.children.splice(this.children.indexOf(c), 1); c.parent = null; }
  insertBefore(c: El, before: El | null): void {
    c.parent?.take(c);
    const at = before ? this.children.indexOf(before) : this.children.length;
    assert.ok(at >= 0, 'insertBefore: the one to go before is on the page');
    this.children.splice(at, 0, c);
    c.parent = this;
    this.moves.push(c.name);
  }
}
const names = (p: Page): string => p.children.map((c) => c.name).join('');
const page = (els: El[]): Page => { const p = new Page(); for (const e of els) p.insertBefore(e, null); p.moves = []; return p; };

// The longest rising run stays.
assert.deepEqual([...staying([])], []);
assert.deepEqual([...staying([0, 1, 2])].sort(), [0, 1, 2]);
assert.deepEqual([...staying([-1, -1])], [], 'what is not on the page never stays');
assert.deepEqual([...staying([3, 0, 1, 2])].sort(), [1, 2, 3], 'one element went to the front: the other three stay');
assert.deepEqual([...staying([1, 2, 3, 0])].sort(), [0, 1, 2], 'one element went to the back');
assert.deepEqual([...staying([0, -1, 1, -1, 2])].sort(), [0, 2, 4], 'new ones between kept ones');
assert.equal(staying([4, 3, 2, 1, 0]).size, 1, 'reversed: one stays');
assert.equal(staying([2, 0, 3, 1, 4, 5]).size, 4);

{
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((n) => new El(n));
  // Nothing changed: nothing is touched.
  let p = page([a, b, c, d]);
  assert.equal(arrange(p, [a, b, c, d]), 0);
  assert.deepEqual(p.moves, []);
  // An empty page is filled in order.
  p = page([]);
  arrange(p, [a, b, c]);
  assert.equal(names(p), 'abc');
  // What is not wanted goes (also what something else put there); what is new goes where it belongs; the rest is not moved.
  const other = new El('x');
  p = page([a, b, other, c, d]);
  assert.equal(arrange(p, [a, e, c, d]), 1);
  assert.equal(names(p), 'aecd');
  assert.deepEqual(p.moves, ['e'], 'only the new element was put in');
  assert.equal(other.parent, null);
  assert.equal(b.parent, null);
  // One element moved to the end: only it moves.
  p = page([a, b, c, d]);
  arrange(p, [b, c, d, a]);
  assert.equal(names(p), 'bcda');
  assert.deepEqual(p.moves, ['a']);
  // One moved to the front, with a new one beside it.
  p = page([a, b, c, d]);
  arrange(p, [d, e, a, b, c]);
  assert.equal(names(p), 'deabc');
  assert.deepEqual(p.moves.sort(), ['d', 'e']);
  // Emptied.
  arrange(p, []);
  assert.equal(names(p), '');
}

// Any order comes out right, and never more moves than elements that are new or out of the longest run in order.
{
  let seed = 7;
  const rnd = (): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pool = Array.from({ length: 30 }, (_, i) => new El(String.fromCharCode(65 + i)));
  const p = page([]);
  for (let step = 0; step < 500; step++) {
    const want = pool.filter(() => rnd() < 0.6).sort(() => rnd() - 0.5);
    if (rnd() < 0.7) want.sort((x, y) => pool.indexOf(x) - pool.indexOf(y)); // mostly the usual order
    if (rnd() < 0.3 && want.length > 2) want.push(want.splice(Math.floor(rnd() * want.length), 1)[0]); // one moved to the end
    const had = new Set(p.children);
    const positions = want.map((el) => p.children.filter((c) => want.includes(c)).indexOf(el));
    const expected = want.length - staying(positions).size;
    p.moves = [];
    assert.equal(arrange(p, want), expected, `step ${step}: as few moves as can be`);
    assert.deepEqual(p.children, want, `step ${step}: the page is what was wanted`);
    assert.ok(want.filter((el) => !had.has(el)).every((el) => p.moves.includes(el.name)));
  }
}

console.log('space arrange ok');
