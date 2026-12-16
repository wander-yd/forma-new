// Recentre's target (src/space/centre.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { Box } from '../layout';
import { centreRect } from './centre';

const box = (id: string, x: number, y: number, w: number, h: number, over: Partial<Box> = {}): Box =>
  ({ id, title: id, depth: 1, x, y, w, h, parentId: 'root', folded: false, hiddenChildren: 0, foldable: false, lines: [id], side: 1, ...over });

const root = box('root', 0, 0, 100, 40, { depth: 0, parentId: null });
const boxes = [
  root,
  box('a', 200, -100, 80, 30),
  box('b', -180, 60, 80, 30),
  box('a1', 400, -100, 80, 30, { depth: 2, parentId: 'a' }),
  box('far', 5000, 5000, 80, 30, { parentId: null, floating: true }),
];
assert.deepEqual(centreRect(boxes), { x: -180, y: -100, w: 460, h: 190 }, 'the central Node and its first branches; not their children, not a floating note');
assert.deepEqual(centreRect([root]), { x: 0, y: 0, w: 100, h: 40 }, 'a central Node alone');
assert.equal(centreRect([]), null, 'nothing drawn');
assert.equal(centreRect([box('far', 5, 5, 10, 10, { parentId: null, floating: true })]), null, 'no central Node');
console.log('centre ok');
