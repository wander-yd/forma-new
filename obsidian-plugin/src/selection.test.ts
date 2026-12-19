// Multi-selection (src/selection.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { RawTopic } from './xmind';
import { toggle, addRange, extend, topLevel, overlaps, spanned, boxHits, boxMode, boxSelection, entersMultiSelect, selectAll } from './selection';

const root = (): RawTopic => ({
  id: 'root',
  children: {
    attached: [
      { id: 'a', children: { attached: [{ id: 'a1' }, { id: 'a2' }] } },
      { id: 'b' }, { id: 'c' }, { id: 'd' },
    ],
    detached: [{ id: 'f' }],
  },
});

assert.deepEqual(toggle(['a'], 'b'), ['a', 'b'], 'ctrl adds');
assert.deepEqual(toggle(['a', 'b'], 'a'), ['b'], 'ctrl removes');
assert.deepEqual(toggle(['a'], 'a'), ['a'], 'never the last one');
assert.deepEqual(toggle(['a'], 'a', true), [], 'multi-select mode: the last one can go too (the bar stays)');
assert.deepEqual(toggle(['a', 'b'], 'a', true), ['b']);
assert.deepEqual(toggle([], 'a', true), ['a']);

assert.deepEqual(addRange(root(), ['b'], 'd'), ['b', 'c', 'd'], 'shift: siblings in between');
assert.deepEqual(addRange(root(), ['d'], 'a'), ['d', 'a', 'b', 'c'], 'works upwards too');
assert.deepEqual(addRange(root(), ['a1'], 'c'), ['a1', 'c'], 'no selected sibling: just add');
assert.deepEqual(addRange(root(), ['b'], 'f'), ['b', 'f'], 'floating: just add');

assert.deepEqual(extend(root(), ['b'], 'down'), ['b', 'c'], 'shift+down adds the next');
assert.deepEqual(extend(root(), ['b', 'c'], 'up'), ['b'], 'and up shrinks back');
assert.deepEqual(extend(root(), ['d'], 'down'), ['d'], 'nothing further');

assert.deepEqual(topLevel(root(), ['a1', 'a', 'root', 'b', 'gone']), ['a', 'b'], 'drops root, missing and nested');
assert.deepEqual(topLevel(root(), ['f', 'c', 'a2']), ['a2', 'c', 'f'], 'map order');
console.log('ok - selection');

// Select submenu (Xmind's k1 commands)
{
  const { layoutTree } = require('./layout') as typeof import('./layout');
  const { selectSubtopics, selectSiblings, selectSameLevel, selectFloating } = require('./selection') as typeof import('./selection');
  const m = (t: string) => ({ w: 20 + t.length * 8, h: 30 });
  const r: RawTopic = { id: 'r', title: 'R', children: {
    attached: [
      { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'x', children: { attached: [{ id: 'a11', title: 'y' }] } }, { id: 'a2', title: 'x' }] } },
      { id: 'b', title: 'B', branch: 'folded', children: { attached: [{ id: 'b1', title: 'x' }] } },
      { id: 'c', title: 'C', children: { attached: [{ id: 'c1', title: 'x' }] } },
    ],
    detached: [{ id: 'f', title: 'F', position: { x: 0, y: 300 }, children: { attached: [{ id: 'f1', title: 'x' }] } }],
  } };
  const bs = layoutTree(r, m);
  const s = (xs: string[]) => [...xs].sort();
  assert.deepEqual(s(selectSubtopics(bs, ['a'])), ['a1', 'a11', 'a2'], 'all depths, not itself');
  assert.deepEqual(selectSubtopics(bs, ['b']), [], 'folded: none visible');
  assert.deepEqual(s(selectSiblings(bs, ['a1'])), ['a1', 'a2']);
  assert.deepEqual(s(selectSiblings(bs, ['f', 'r'])), ['f', 'r'], 'floating and root stay');
  assert.deepEqual(s(selectSameLevel(bs, ['a1'])), ['a1', 'a2', 'c1', 'f1'], 'whole map, visible only');
  assert.deepEqual(selectFloating(bs), ['f']);
}
console.log('ok - select submenu');

// Shift+arrow on the left side is mirrored like the plain arrows
{
  const r: RawTopic = { id: 'r', title: 'R', children: { attached: [
    { id: 'a', title: 'A' }, { id: 'b', title: 'B' },
    { id: 'c', title: 'C', children: { attached: [{ id: 'c1', title: 'x' }] } }, { id: 'd', title: 'D' },
  ] } };
  const side = (id: string): 1 | -1 => (['c', 'd', 'c1'].includes(id) ? -1 : 1);
  assert.deepEqual(extend(r, ['c'], 'left', side), ['c', 'c1'], 'left = into the child');
  assert.deepEqual(extend(r, ['d'], 'down', side), ['d', 'c'], 'left half reads bottom-up');
}
console.log('ok - extend on the left side');

// Box (marquee) selection (the XMind research notes (not published), "Box (marquee) selection")
{
  const r = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
  // Touching is enough, but the overlap needs a positive area (Xmind's R4).
  assert.equal(overlaps(r(0, 0, 10, 10), r(5, 5, 10, 10)), true, 'overlap');
  assert.equal(overlaps(r(0, 0, 10, 10), r(9, 9, 10, 10)), true, 'a corner is enough');
  assert.equal(overlaps(r(0, 0, 10, 10), r(10, 0, 10, 10)), false, 'edges that only touch do not count');
  assert.equal(overlaps(r(0, 0, 10, 10), r(20, 20, 5, 5)), false, 'apart');
  assert.equal(overlaps(r(0, 0, 100, 100), r(40, 40, 5, 5)), true, 'one inside the other');
  assert.equal(overlaps(r(5, 5, 0, 0), r(0, 0, 10, 10)), false, 'an empty box hits nothing');
  // The box is spanned by the start and the current point, in any direction.
  assert.deepEqual(spanned({ x: 50, y: 40 }, { x: 10, y: 90 }), r(10, 40, 40, 50), 'dragged up-left to down');
  assert.deepEqual(spanned({ x: 1, y: 2 }, { x: 4, y: 8 }), r(1, 2, 3, 6));

  const boxes = [
    { id: 'root', ...r(0, 0, 100, 40) },
    { id: 'a', ...r(150, 0, 60, 30) },
    { id: 'b', ...r(150, 50, 60, 30) },
    { id: 'n', ...r(0, 200, 80, 60) },
  ];
  assert.deepEqual(boxHits(boxes, r(90, 10, 70, 60)), ['root', 'a', 'b'], 'touching topics, in map order (the central topic too)');
  assert.deepEqual(boxHits(boxes, r(0, 190, 5, 20)), ['n'], 'a note counts like a topic');
  assert.deepEqual(boxHits(boxes, r(300, 300, 10, 10)), [], 'nothing under it');

  // How the box combines with the selection as it was when the box began.
  assert.equal(boxMode({}, false), 'replace', 'plain: replaces');
  assert.equal(boxMode({ ctrl: true }, false), 'add', 'Ctrl adds');
  assert.equal(boxMode({ meta: true }, false), 'add', 'Cmd adds');
  assert.equal(boxMode({ shift: true }, false), 'add', 'Shift adds');
  assert.equal(boxMode({}, true), 'toggle', 'multi-select mode toggles');
  assert.equal(boxMode({ ctrl: true }, true), 'toggle', 'multi-select mode wins');
  assert.deepEqual(boxSelection(['x'], ['a', 'b'], 'replace'), ['a', 'b'], 'replace');
  assert.deepEqual(boxSelection(['x'], [], 'replace'), [], 'an empty box selects nothing');
  assert.deepEqual(boxSelection(['x', 'a'], ['a', 'b'], 'add'), ['x', 'a', 'b'], 'add keeps the old, no duplicates');
  assert.deepEqual(boxSelection(['x', 'a'], ['a', 'b'], 'toggle'), ['x', 'b'], 'toggle: selected ones drop out, the others come in');
  assert.deepEqual(boxSelection(['x'], [], 'toggle'), ['x']);
  // The bar: more than one selected turns the mode on; it never turns itself off.
  assert.equal(entersMultiSelect(2, false), true);
  assert.equal(entersMultiSelect(1, false), false);
  assert.equal(entersMultiSelect(0, false), false);
  assert.equal(entersMultiSelect(5, true), false, 'already on');
}
console.log('ok - box selection');

// Select all: on a page the page itself (its root) is not one of the things on it (X6, review F4).
const drawn = (id: string, depth: number): never => ({ id, depth }) as never;
const all = [drawn('root', 0), drawn('a', 1), drawn('b', 1)];
assert.deepEqual(selectAll(all, 'root', true), ['a', 'b'], 'a page: not the page itself');
assert.deepEqual(selectAll(all, 'root', false), ['root', 'a', 'b'], 'a mind map: the central Node counts');
