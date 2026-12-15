// Fold / unfold button (src/fold.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { RawTopic } from './xmind';
import { layoutTree } from './layout';
import { foldButton, foldCount, hitFoldButton } from './fold';

const measure = (t: string): { w: number; h: number } => ({ w: 20 + t.length * 8, h: 30 });
const kids = (p: string, n: number): RawTopic[] => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, title: 'x' }));
const root: RawTopic = { id: 'r', title: 'Root', children: { attached: [
  { id: 'a', title: 'A', branch: 'folded', children: { attached: [{ id: 'a1', title: 'A1', children: { attached: kids('a1', 2) } }, { id: 'a2', title: 'A2' }] } },
  { id: 'b', title: 'B', children: { attached: kids('b', 2) } },
  { id: 'c', title: 'C' },
  { id: 'd', title: 'D', branch: 'folded', children: { attached: kids('d', 1) } },
] } };
const boxes = layoutTree(root, measure);
const box = (id: string) => boxes.find((b) => b.id === id)!;

assert.equal(box('a').hiddenChildren, 4, 'all hidden descendants');
assert.equal(foldCount(4), '4');
assert.equal(foldCount(100), '···');

// folded: always shown, radius 8, 12 beyond the edge, on the centre line
const fa = foldButton(box('a'), false, 1)!;
assert.deepEqual([fa.cx, fa.cy, fa.r], [box('a').x + box('a').w + 12, box('a').y + 15, 8]);
// left side: mirrored
assert.equal(box('d').side, -1);
assert.equal(foldButton(box('d'), false, 1)!.cx, box('d').x - 12);
// unfolded with children: only while selected, small
assert.equal(foldButton(box('b'), false, 1), null);
assert.equal(foldButton(box('b'), true, 1)!.r, 4.5);
// no children, the root, or zoomed out: none
assert.equal(foldButton(box('c'), true, 1), null);
assert.equal(foldButton(box('r'), true, 1), null);
assert.equal(foldButton(box('a'), false, 0.5), null);

// hit: on the button, or the strip back to the edge; not the topic itself
assert.equal(hitFoldButton(boxes, [], 1, fa.cx + 10, fa.cy + 10), 'a');
assert.equal(hitFoldButton(boxes, [], 1, box('a').x + box('a').w + 2, fa.cy), 'a');
assert.equal(hitFoldButton(boxes, [], 1, box('a').x + 5, fa.cy), null);
assert.equal(hitFoldButton(boxes, [], 0.4, fa.cx, fa.cy), null);
const fb = foldButton(box('b'), true, 1)!;
assert.equal(hitFoldButton(boxes, [], 1, fb.cx, fb.cy), null, 'unselected: no fold button');
assert.equal(hitFoldButton(boxes, ['b'], 1, fb.cx, fb.cy), 'b');
console.log('ok - fold button');
