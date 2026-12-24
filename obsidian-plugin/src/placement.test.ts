// placeClear (src/placement.ts): new floating topics keep clear of what is on the canvas. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic } from './xmind';
import { type Box, layoutTree } from './layout';
import { belowPage, placeClear, putUnder } from './placement';

const measure = (t: string): { w: number; h: number } => ({ w: 20 + t.length * 8, h: 30 });
const measureNote = (t: string): { w: number; h: number; lines: string[] } => ({ w: 100, h: 20 * t.split('\n').length, lines: t.split('\n') });
const note = (id: string, x: number, y: number, text: string): RawTopic => ({ id, title: text, position: { x, y }, formaNote: true } as RawTopic);
const sheetOf = (...floats: RawTopic[]): RawSheet => ({
  id: 's', title: 'Sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }], detached: floats } },
} as RawSheet);
const layoutOf = (s: RawSheet) => () => layoutTree(s.rootTopic, measure, measureNote);
const overlap = (s: RawSheet, a: string, b: string): boolean => {
  const boxes = layoutOf(s)();
  const [p, q] = [a, b].map((id) => boxes.find((x) => x.id === id)!);
  return p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
};
const posY = (s: RawSheet, id: string): number => ((s.rootTopic.children!.detached as RawTopic[]).find((t) => t.id === id)!.position as { y: number }).y;

// A free spot stays where it is.
let s = sheetOf(note('n1', 400, 0, 'one'));
placeClear(s, [['n1']], layoutOf(s));
assert.equal(posY(s, 'n1'), 0);

// On top of another note: moved down until clear.
s = sheetOf(note('n1', 400, 0, 'one\ntwo'), note('n2', 400, 5, 'new'));
assert.ok(overlap(s, 'n1', 'n2'));
placeClear(s, [['n2']], layoutOf(s));
assert.ok(!overlap(s, 'n1', 'n2'), 'clear of the other note');
assert.equal(posY(s, 'n1'), 0, 'the one already there does not move');

// On top of the central map.
s = sheetOf(note('n1', 0, 0, 'one'));
assert.ok(overlap(s, 'root', 'n1'));
placeClear(s, [['n1']], layoutOf(s));
assert.ok(!overlap(s, 'root', 'n1'));

// A group moves together, and later groups keep clear of earlier ones.
s = sheetOf(note('n1', 400, 0, 'one'), note('n2', 400, 40, 'two'), note('n3', 400, 5, 'three'));
placeClear(s, [['n2', 'n3'], ['n1']], layoutOf(s));
assert.equal(posY(s, 'n3') - posY(s, 'n2'), 5 - 40, 'the group keeps its shape');
for (const [a, b] of [['n1', 'n2'], ['n1', 'n3']]) assert.ok(!overlap(s, a, b), `${a} ${b}`);

// A floating map with children is moved as a whole; attached topics never move.
s = sheetOf(note('n1', 400, 0, 'one'), { id: 'm', title: 'Map', position: { x: 400, y: 0 }, children: { attached: [{ id: 'm1', title: 'Kid' }] } });
placeClear(s, [['m']], layoutOf(s));
assert.ok(!overlap(s, 'n1', 'm') && !overlap(s, 'n1', 'm1'));
placeClear(s, [['a']], layoutOf(s)); // not floating: ignored
// The parts of one note turned into maps keep their order: the first part is placed first, and the second, still
// where the split left it, must not push it past itself (a note with two headings gave one map in view and the other
// far below it, the later heading on top).
const kids = (n: number): RawTopic[] => Array.from({ length: n }, (_, i) => ({ id: `k${n}${i}`, title: `kid ${i}` }));
s = sheetOf(
  note('old', 400, 0, 'one\ntwo\nthree'), // already there, under the note's spot
  { id: 'p1', title: 'First', position: { x: 400, y: 0 }, children: { attached: kids(4) } },
  { id: 'p2', title: 'Second', position: { x: 400, y: 160 }, children: { attached: [{ id: 'p2a', title: 'x', children: { attached: kids(2).map((k) => ({ ...k, id: `z${k.id}` })) } }, ...kids(2).map((k) => ({ ...k, id: `y${k.id}` }))] } },
);
placeClear(s, [['p1'], ['p2']], layoutOf(s));
assert.ok(posY(s, 'p1') < posY(s, 'p2'), `the first part stays above the second (${posY(s, 'p1')} / ${posY(s, 'p2')})`);
for (const [a, b] of [['old', 'p1'], ['old', 'p2'], ['p1', 'p2'], ['k40', 'p2'], ['p1', 'p2a']]) assert.ok(!overlap(s, a, b), `${a} ${b} clear`);

// Packed view: when clearing would push the group below the bottom of what is in view, it stays where it was
// (overlapping), instead of drifting out of sight.
const bottomOf = (s: RawSheet, id: string): number => { const b = layoutOf(s)().find((x) => x.id === id)!; return b.y + b.h; };
s = sheetOf(note('n1', 400, 0, 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight'), note('n2', 400, 5, 'new'));
placeClear(s, [['n2']], layoutOf(s), undefined, { maxBottom: 100 });
assert.equal(posY(s, 'n2'), 5, 'no room in view: stays on the paste spot');
assert.ok(overlap(s, 'n1', 'n2'), 'and overlaps');
// Room in view: still moved clear.
s = sheetOf(note('n1', 400, 0, 'one'), note('n2', 400, 5, 'new'));
placeClear(s, [['n2']], layoutOf(s), undefined, { maxBottom: 400 });
assert.ok(!overlap(s, 'n1', 'n2'));
assert.ok(bottomOf(s, 'n2') <= 400);
// A group goes back as a whole, and a later group is judged on its own.
s = sheetOf(note('n1', 400, 0, 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight'), note('n2', 400, 5, 'a'), note('n3', 400, 30, 'b'), note('n4', 900, 0, 'free'));
placeClear(s, [['n2', 'n3'], ['n4']], layoutOf(s), undefined, { maxBottom: 100 });
assert.equal(posY(s, 'n2'), 5); assert.equal(posY(s, 'n3'), 30);
assert.equal(posY(s, 'n4'), 0);
// A paste that already starts below the view is not pushed further down.
s = sheetOf(note('n1', 400, 500, 'one'), note('n2', 400, 505, 'new'));
placeClear(s, [['n2']], layoutOf(s), undefined, { maxBottom: 100 });
assert.equal(posY(s, 'n2'), 505);
console.log('placement ok');

// Trees put one under the other from a point: each as large as it is with its branches (src/placement.ts putUnder).
{
  const sh = { id: 's', rootTopic: { id: 'r', title: 'R', children: { detached: [{ id: 'a', title: 'a', position: { x: 0, y: 0 } }, { id: 'b', title: 'b', position: { x: 0, y: 0 } }] } } } as unknown as RawSheet;
  const box = (id: string, x: number, y: number, h: number, parentId: string | null = null): Box => ({ id, x, y, w: 40, h, parentId, floating: parentId === null, depth: 0, lines: [], side: 1 }) as unknown as Box;
  putUnder(sh, ['a', 'b'], [box('a', -20, -10, 20), box('a1', 60, -100, 200, 'a'), box('b', -20, -10, 20)], { x: 500, y: 300 });
  assert.deepEqual((sh.rootTopic.children!.detached as RawTopic[]).map((t) => t.position), [{ x: 520, y: 400 }, { x: 520, y: 534 }]);
}
console.log('ok - put under');

// A frame with what is in it, and another frame in the way: not over an empty one (it would be in it), and a copy not into a
// large one; a paste may be in a large one; without a frame a group minds none.
{
  const frame = (id: string, x: number, y: number, w: number, h: number): RawTopic => ({ id, title: '', position: { x, y }, formaFrame: { width: w, height: h } } as unknown as RawTopic);
  const map = (): RawSheet => sheetOf(frame('small', 1000, 1000, 60, 40), frame('large', 3000, 0, 2000, 900), frame('f1', 950, 950, 200, 200), note('n1', 1100, 1100, 'x'), frame('f2', 3100, 100, 200, 200), note('n2', 3200, 200, 'x'));
  let m = map();
  placeClear(m, [['f1', 'n1']], layoutOf(m));
  assert.ok(posY(m, 'f1') >= 1040 && posY(m, 'n1') - posY(m, 'f1') === 150, 'under the small one, as it was');
  m = map();
  placeClear(m, [['f2', 'n2']], layoutOf(m));
  assert.equal(posY(m, 'f2'), 100);
  placeClear(m, [['f2', 'n2']], layoutOf(m), undefined, { apart: ['large'] });
  assert.ok(posY(m, 'f2') >= 900);
  m = map();
  placeClear(m, [['n2']], layoutOf(m), undefined, { apart: ['large'] });
  assert.equal(posY(m, 'n2'), 200);
}
// On a page a frame is put inside its edge and under its title with all that is in it: its trees are drawn there (layout.ts keepOnPage).
{
  const m = { id: 's', rootTopic: { id: 'r', title: '', formaPage: { created: '' }, children: { detached: [note('n', -600, -100, 'x'), { id: 'f', title: '', position: { x: -700, y: -200 }, formaFrame: { width: 300, height: 200 } }] } } } as unknown as RawSheet;
  const title = { id: 'r', x: 0, y: 0, w: 400, h: 90, parentId: null, page: { created: '', textH: 40 } } as unknown as Box;
  placeClear(m, [['n', 'f']], () => [title, ...layoutOf(m)().filter((b) => b.id === 'n')]);
  const [n, f] = (m.rootTopic.children!.detached as RawTopic[]).map((t) => t.position as { x: number; y: number });
  assert.ok(f.x === 0 && f.y >= 90 && n.x - f.x === 100 && n.y - f.y === 100, JSON.stringify([n, f]));
}
// A page that is not open: a new Node under a frame at its left edge is all on the page.
{
  const root = { id: 'r', title: '', formaPage: { created: '' }, children: { detached: [{ id: 'f', title: '', position: { x: 0, y: 100 }, formaFrame: { width: 300, height: 200 } }] } } as unknown as RawTopic;
  assert.deepEqual(belowPage(root), { x: 40, y: 350 });
}
console.log('ok - frames and frames');
