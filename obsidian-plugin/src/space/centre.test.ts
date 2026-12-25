// Recentre's target (src/space/centre.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { Box } from '../layout';
import { READABLE, centreRect, firstOnPage, pageEdge, pageTitleOf, phoneStart, topPan } from './centre';
import { fitPan } from './viewport';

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

// A page (docs/design/page-space.md): the view goes to the title at the top left, at 100%, with a margin.
{
  const title = box('page', 0, 0, 320, 70, { depth: -1, parentId: null, page: { created: '', textH: 36 } });
  const far = box('n', 900, 900, 80, 30, { parentId: null, floating: true });
  assert.equal(pageTitleOf([far, title]), title, 'the page title is found');
  assert.equal(pageTitleOf([root]), null, 'a mind map has none');
  assert.equal(centreRect([title, far]), null, 'a page has no centre');
  assert.deepEqual(topPan(title, { w: 1200, h: 800 }), { tx: 48, ty: 32, scale: 1 }, 'desktop: the title near the top left, at 100%');
  assert.deepEqual(topPan(title, { w: 400, h: 800 }), { tx: 16, ty: 16, scale: 1 }, 'phone: a smaller margin');
  assert.deepEqual(topPan(title, { w: 1200, h: 800 }, 40), { tx: 48, ty: 72, scale: 1 }, 'below a bar over the top of the view');
  assert.deepEqual(topPan({ ...title, x: -50, y: 20 }, { w: 1200, h: 800 }), { tx: 98, ty: 12, scale: 1 }, 'wherever the title is');
  // An arrow with nothing selected: the thing nearest the top left (by its top, then its left), never the title.
  const n1 = box('n1', 300, 120, 80, 30, { parentId: null, floating: true });
  const n2 = box('n2', 50, 120, 80, 30, { parentId: null, floating: true });
  const n3 = box('n3', 0, 400, 80, 30, { parentId: null, floating: true });
  const kid = box('k', 0, 0, 80, 30, { depth: 2, parentId: 'n1' });
  assert.equal(firstOnPage([title, n3, n1, kid, n2]), 'n2', 'the topmost, then the leftmost');
  assert.equal(firstOnPage([title]), null, 'an empty page: nothing');
  // The edge of a page: its top-left corner (the leftmost and topmost of everything on it) and the margin Back to top leaves.
  const stray = box('stray', -300, -90, 80, 30, { parentId: null, floating: true });
  assert.deepEqual(pageEdge([title, far, stray], { w: 1200, h: 800 }), { x: -300, y: -90, left: 48, top: 32, far: { x: 980, y: 930 }, hold: { x: 900, y: 560 } }, 'old files: a thing left of and above the title moves the edge out to it');
  assert.deepEqual(pageEdge([title, far], { w: 400, h: 800 }, 40), { x: 0, y: 0, left: 16, top: 56, far: { x: 980, y: 930 }, hold: { x: 160, y: 560 } }, 'phone margin; below the bar floating over the top');
  assert.equal(pageEdge([root, far], { w: 1200, h: 800 }), null, 'a mind map has no edge');
  assert.equal(pageEdge([], { w: 1200, h: 800 }), null, 'nothing drawn: none');
  // The far corner is the rightmost and the bottommost of everything: a Node put further out moves it.
  const out = box('out', 2000, 1500, 100, 50, { parentId: null, floating: true });
  assert.deepEqual(pageEdge([title, far, out], { w: 1200, h: 800 })!.far, { x: 2100, y: 1550 }, 'the page grows with what is put near its end');
  // The extra space past the last item (the setting): Medium by default; Large keeps a whole view; Small an eighth.
  assert.deepEqual(pageEdge([title, far], { w: 1200, h: 800 }, 0, 'large')!.hold, { x: 0, y: 0 }, 'Large: today');
  assert.deepEqual(pageEdge([title, far], { w: 1200, h: 800 }, 0, 'small')!.hold, { x: 1050, y: 700 }, 'Small');
  // Back to top is on the edge: no jump is stopped short of it.
  const e = pageEdge([title, far], { w: 1200, h: 800 }, 40)!;
  const top = topPan(title, { w: 1200, h: 800 }, 40);
  assert.equal(top.tx, e.left - e.x * top.scale, 'Back to top sits on the edge, left');
  assert.equal(top.ty, e.top - e.y * top.scale, 'and top');
  console.log('page top ok');
}

// A phone's first view of a map (owner, 2026-12-25): its words can be read.
{
  const phone = { w: 411, h: 800 };
  const all = (list: Box[]) => {
    const x = Math.min(...list.map((b) => b.x)), y = Math.min(...list.map((b) => b.y));
    return { x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y };
  };
  const near = [root, box('a', 130, -100, 80, 30), box('b', -110, 60, 80, 30)];
  const big = [...near, box('deep', 1500, 900, 80, 30, { depth: 2, parentId: 'a' })];
  assert.equal(phoneStart(near, all(near), phone), null, 'a small map is fitted whole, as before');
  assert.deepEqual(phoneStart(big, all(big), phone), fitPan(centreRect(big), phone), 'a big map shows what Recentre shows');
  assert.equal(phoneStart(big, all(big), { w: 1200, h: 800 }), null, 'a desktop is fitted as before');
  const wide = [root, box('a', 600, 0, 80, 30), box('b', -500, 0, 80, 30)];
  const at = phoneStart(wide, all(wide), phone)!;
  assert.equal(at.scale, READABLE, 'never smaller than can be read');
  assert.equal(at.tx + 50 * at.scale, 411 / 2, 'the central Node in the middle across, when the first branches do not fit');
  assert.equal(at.ty + 20 * at.scale, 400, 'and in the middle down');
  assert.equal(phoneStart([big[3]], all(big), phone), null, 'no central Node: fitted');
  assert.equal(phoneStart([root, box('note', 2000, 900, 80, 30, { parentId: null, floating: true })], all(big), phone), null, 'no branches: fitted, or the file would look empty');
}
