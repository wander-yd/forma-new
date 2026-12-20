// Drop targets (src/drop.ts), Xmind's regions. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawTopic } from './xmind';
import { layoutTree, Box, H_GAP } from './layout';
import { dropTarget, subtreeIds } from './drop';

const measure = (t: string): { w: number; h: number } => ({ w: 20 + t.length * 8, h: 40 });
const root: RawTopic = {
  id: 'root', title: 'Root',
  children: {
    attached: [
      { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }, { id: 'a2', title: 'A2' }] } },
      { id: 'b', title: 'B' },
    ],
    detached: [{ id: 'f', title: 'Free', position: { x: 400, y: 300 } }],
  },
};
const boxes = layoutTree(root, measure);
const box = (id: string): Box => boxes.find((b) => b.id === id)!;
const mid = (id: string): [number, number] => [box(id).x + box(id).w / 2, box(id).y + box(id).h / 2];
const rightOf = (id: string): [number, number] => [box(id).x + box(id).w + H_GAP / 2, box(id).y + box(id).h / 2];
const into = (d: ReturnType<typeof dropTarget>): unknown => (d?.kind === 'into' ? [d.parentId, d.slot] : d?.kind ?? null);

assert.deepEqual([...subtreeIds(boxes, 'a')].sort(), ['a', 'a1', 'a2']);

// To the right of a childless topic: its first child.
assert.deepEqual(into(dropTarget(root, boxes, 'b', ...rightOf('a1'))), ['a1', 0], 'right of a1');
assert.deepEqual(into(dropTarget(root, boxes, 'a', ...rightOf('b'))), ['b', 0], 'right of b');
// ...and it reaches 30 above and below.
assert.deepEqual(into(dropTarget(root, boxes, 'b', rightOf('a1')[0], box('a1').y - 25)), ['a1', 0]);

// On a sibling: reorder, above or below its middle.
assert.deepEqual(into(dropTarget(root, boxes, 'b', mid('a2')[0], box('a2').y + 5)), ['a', 1], 'top half of a2: before it');
assert.deepEqual(into(dropTarget(root, boxes, 'b', mid('a2')[0], box('a2').y + 35)), ['a', 2], 'bottom half: after it');
assert.deepEqual(into(dropTarget(root, boxes, 'b', mid('a1')[0], box('a1').y - 20)), ['a', 0], 'above the first child');
// On a's own box (a has children): a slot among root's children.
assert.deepEqual(into(dropTarget(root, boxes, 'b', mid('a')[0], box('a').y + 5)), ['root', 0], 'top half of a: before it');
assert.deepEqual(into(dropTarget(root, boxes, 'b', mid('a')[0], box('a').y + 35)), ['root', 1], 'bottom half: after it');

// Dragged topics are never targets, and slots skip them.
assert.notDeepEqual(into(dropTarget(root, boxes, 'a', ...rightOf('a1'))), ['a1', 0], 'not into its own child');
assert.deepEqual(into(dropTarget(root, boxes, ['a1', 'b'], mid('a2')[0], box('a2').y + 35)), ['a', 1], 'a has one other child (a2)');
assert.equal(dropTarget(root, boxes, ['b', 'root'], ...mid('a')), null, 'the root never moves');
assert.equal(dropTarget(root, boxes, 'root', 0, 0), null);

// A floating topic takes children to its right.
assert.deepEqual(into(dropTarget(root, boxes, 'b', ...rightOf('f'))), ['f', 0]);

// Empty space: floating.
assert.deepEqual(dropTarget(root, boxes, 'b', -500, -500), { kind: 'float' });

// The indicator sits where the child would go, with a line from the parent.
{
  const d = dropTarget(root, boxes, 'b', ...rightOf('a1'));
  assert.ok(d?.kind === 'into');
  if (d?.kind === 'into') {
    const a1 = box('a1');
    assert.equal(d.marker.x, a1.x + a1.w + H_GAP);
    assert.deepEqual([d.line.x1, d.line.y1], [a1.x + a1.w, a1.y + a1.h / 2]);
    assert.equal(d.line.y2, d.marker.y + d.marker.h / 2);
  }
}
console.log('ok - drop targets');

// The left side: mirrored regions; the root's left half counts bottom-up.
{
  const kids = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id.toUpperCase(), children: { attached: [{ id: id + '1', title: 'x' }] } }));
  const r: RawTopic = { id: 'r', title: 'Root', children: { attached: kids } };
  const bs = layoutTree(r, measure);
  const bx = (id: string): Box => bs.find((b) => b.id === id)!;
  assert.equal(bx('d').side, -1);
  const leftOf = (id: string): [number, number] => [bx(id).x - H_GAP / 2, bx(id).y + bx(id).h / 2];
  // left of d1 (childless, left side): its first child; indicator on its left
  const d = dropTarget(r, bs, 'a', ...leftOf('d1'));
  assert.deepEqual(into(d), ['d1', 0]);
  assert.ok(d?.kind === 'into' && d.marker.x + d.marker.w < bx('d1').x);
  // right of d1 is not its region
  assert.notDeepEqual(into(dropTarget(r, bs, 'a', bx('d1').x + bx('d1').w + H_GAP / 2, bx('d1').y + 20)), ['d1', 0]);
  // root's left half: d (last) is on top, c below it. Dragging b:
  // others are a, c, d. Top half of d -> above d -> after d (slot 3).
  const mx = (id: string): number => bx(id).x + bx(id).w / 2;
  assert.deepEqual(into(dropTarget(r, bs, 'b', mx('d'), bx('d').y + 5)), ['r', 3]);
  // bottom half of c -> below c -> before c (slot 1)
  assert.deepEqual(into(dropTarget(r, bs, 'b', mx('c'), bx('c').y + 35)), ['r', 1]);
}
console.log('ok - left-side drop regions');

// A floating topic with no children, left of the root (a note turned into a map): its child grows
// left, but a drop on its right side must attach too, as it does on a note box.
{
  const r: RawTopic = {
    id: 'root', title: 'Root',
    children: { detached: [
      { id: 'L', title: 'Left', position: { x: -400, y: 300 } },
      { id: 'R', title: 'Right', position: { x: 400, y: 300 } },
    ] },
  };
  const bs = layoutTree(r, measure);
  const b = (id: string): Box => bs.find((x) => x.id === id)!;
  const cy = (id: string): number => b(id).y + b(id).h / 2;
  for (const id of ['L', 'R']) {
    assert.deepEqual(into(dropTarget(r, bs, 'zz', b(id).x + b(id).w + H_GAP / 2, cy(id))), [id, 0], `${id}: drop on its right attaches`);
    assert.deepEqual(into(dropTarget(r, bs, 'zz', b(id).x - H_GAP / 2, cy(id))), [id, 0], `${id}: drop on its left attaches`);
    assert.equal(into(dropTarget(r, bs, 'zz', b(id).x + b(id).w / 2, cy(id) + 200)), 'float', `${id}: far away still floats`);
  }
}

// A folded floating topic already has a side (its hidden children): no drop zone on the other one.
{
  const r: RawTopic = {
    id: 'root', title: 'Root',
    children: { detached: [{ id: 'F', title: 'Folded', position: { x: -400, y: 300 }, branch: 'folded', children: { attached: [{ id: 'k', title: 'K' }] } } as RawTopic] },
  };
  const bs = layoutTree(r, measure);
  const f = bs.find((x) => x.id === 'F')!;
  assert.equal(f.hiddenChildren > 0, true, 'folded');
  assert.equal(into(dropTarget(r, bs, 'zz', f.x + f.w + H_GAP / 2, f.y + f.h / 2)), 'float', 'folded: far side floats');
}

// A childless floating topic takes the side you drop on: the marker and the saved side follow it.
{
  const r: RawTopic = {
    id: 'root', title: 'Root',
    children: { detached: [
      { id: 'L', title: 'Left', position: { x: -400, y: 300 } },
      { id: 'R', title: 'Right', position: { x: 400, y: 300 } },
    ] },
  };
  const bs = layoutTree(r, measure);
  const b = (id: string): Box => bs.find((x) => x.id === id)!;
  const cy = (id: string): number => b(id).y + b(id).h / 2;
  for (const id of ['L', 'R']) {
    const onRight = dropTarget(r, bs, 'zz', b(id).x + b(id).w + H_GAP / 2, cy(id));
    const onLeft = dropTarget(r, bs, 'zz', b(id).x - H_GAP / 2, cy(id));
    assert.ok(onRight?.kind === 'into' && onLeft?.kind === 'into');
    if (onRight?.kind === 'into' && onLeft?.kind === 'into') {
      assert.equal(onRight.side, 1, `${id}: dropped right grows right`);
      assert.equal(onLeft.side, -1, `${id}: dropped left grows left`);
      assert.ok(onRight.marker.x >= b(id).x + b(id).w, `${id}: marker right of it`);
      assert.ok(onLeft.marker.x + onLeft.marker.w <= b(id).x, `${id}: marker left of it`);
    }
  }
}
console.log('ok - drop side on a childless floating topic');

// F3: a picture child takes no children: nothing is dropped beside it, only into the Node it hangs from.
{
  const tree: RawTopic = { id: 'r', title: 'R', children: { attached: [{ id: 'n', title: 'N', children: { attached: [{ id: 'pic', title: '![[a.png|100x50]]', formaFile: {} }] } }, { id: 'z', title: 'Z' }] } };
  const lay = layoutTree(tree, () => ({ w: 60, h: 20, lines: ['x'] }), () => ({ w: 60, h: 20, lines: ['x'] }),
    { right: null, measure: (t) => (t.id === 'pic' ? { w: 100, h: 50, anchor: { w: 0, h: 0 }, leaf: true } : undefined) });
  const pb = lay.find((b) => b.id === 'pic')!;
  assert.equal(pb.leaf, true);
  // Just right of the picture would be its first child, but a picture takes none.
  const d = dropTarget(tree, lay, 'z', pb.x + pb.w + H_GAP / 2, pb.y + pb.h / 2);
  assert.ok(!(d?.kind === 'into' && d.parentId === 'pic'), 'nothing goes into a picture child');
}
console.log('ok - a picture child takes no children');

// A page (docs/design/page-space.md): its title takes nothing; let go over it, a Node floats there.
{
  const page: RawTopic = {
    id: 'page', title: 'Design', formaPage: { created: '' },
    children: { detached: [{ id: 'n', title: 'N', position: { x: 300, y: 300 } }, { id: 'm', title: 'M', position: { x: 300, y: 500 } }] },
  };
  const pb = layoutTree(page, measure);
  const title = pb.find((b) => b.id === 'page')!;
  for (const [x, y] of [[title.x + title.w / 2, title.y + title.h / 2], [title.x + title.w + H_GAP / 2, title.y + title.h / 2], [title.x - H_GAP / 2, title.y + 20]]) {
    assert.deepEqual(dropTarget(page, pb, 'n', x, y), { kind: 'float' }, `over or beside the title (${x}, ${y}): floats`);
  }
  assert.equal(dropTarget(page, pb, 'page', 500, 500), null, 'the title is not dragged');
  const m = pb.find((b) => b.id === 'm')!;
  assert.deepEqual(into(dropTarget(page, pb, 'n', m.x + m.w + H_GAP / 2, m.y + m.h / 2)), ['m', 0], 'a Node on the page still takes children');
  console.log('ok - a page title takes no drop');
}

// Branches on both sides of a floating Node (PG4a): a Node with children takes a drop on its other side too.
{
  const space = (extra: Partial<RawTopic> = {}): RawTopic => ({ id: 'page', title: 'P', formaPage: { created: '' }, children: { detached: [
    { id: 'f', title: 'Trip', position: { x: 600, y: 400 }, ...extra, children: { attached: [
      { id: 'r1', title: 'R1' }, { id: 'l1', title: 'L1', formaAway: 1 }, { id: 'r2', title: 'R2' }, { id: 'l2', title: 'L2', formaAway: 1 },
    ] } },
    { id: 'free', title: 'Free', position: { x: 100, y: 900 } },
  ] } });
  const p = space();
  const out = layoutTree(p, measure);
  const b = (id: string): Box => out.find((x) => x.id === id)!;
  const f = b('f');
  const leftX = f.x - H_GAP / 2;
  const below = (id: string): number => b(id).y + b(id).h + 10;
  const above = (id: string): number => b(id).y - 10;
  const d = (x: number, y: number): unknown => { const t = dropTarget(p, out, 'free', x, y); return t?.kind === 'into' ? [t.parentId, t.slot, t.side] : t?.kind; };
  // Slots count among all the children, in their order: on the left, before L1 is slot 1, after L2 is slot 4.
  assert.deepEqual(d(leftX, above('l1')), ['f', 1, -1], 'left side, above L1: before it');
  assert.deepEqual(d(leftX, below('l2')), ['f', 4, -1], 'left side, below L2: after it');
  assert.deepEqual(d(f.x + f.w + H_GAP / 2, below('r2')), ['f', 3, 1], 'right side, below R2: after it (before L2)');
  // A Node with every child on its home side takes a drop on the other side: it starts that side.
  const one: RawTopic = { id: 'page', title: 'P', formaPage: { created: '' }, children: { detached: [
    { id: 'f', title: 'Trip', position: { x: 600, y: 400 }, children: { attached: [{ id: 'r1', title: 'R1' }] } },
    { id: 'free', title: 'Free', position: { x: 100, y: 900 } },
  ] } };
  const o = layoutTree(one, measure);
  const of = o.find((x) => x.id === 'f')!;
  const t = dropTarget(one, o, 'free', of.x - H_GAP / 2, of.y + of.h / 2);
  assert.ok(t?.kind === 'into' && t.parentId === 'f' && t.side === -1 && t.slot === 1, `left of a Node growing right: a first child on the left (${JSON.stringify(t)})`);
  // Balanced: as on the central Node (the right side first, the left side bottom-up).
  const bal = space({ formaBalanced: 1 });
  const bo = layoutTree(bal, measure);
  const kidsLeft = bo.filter((x) => x.parentId === 'f' && x.side === -1).sort((a, c) => a.y - c.y);
  const top = kidsLeft[0];
  const bt = dropTarget(bal, bo, 'free', top.x + top.w / 2, top.y - 10);
  assert.ok(bt?.kind === 'into' && bt.parentId === 'f' && bt.side === -1 && bt.slot === 4, `balanced, above the top left one: the last child (${JSON.stringify(bt)})`);
  console.log('ok - a floating Node takes drops on both sides');
}

// Hide Done (docs/design/top-bar-display.md, HD1): the layout leaves hidden Nodes out, but the file still has them. A slot
// is among the children the file has, so a drop between or after the shown ones lands there in the file too.
{
  const file: RawTopic = {
    id: 'root', title: 'Root',
    children: { attached: [{ id: 'p', title: 'P', children: { attached: [
      { id: 'x', title: 'X' }, { id: 'done1', title: 'Done 1' }, { id: 'y', title: 'Y' }, { id: 'done2', title: 'Done 2' },
    ] } }, { id: 'm', title: 'Moved' }] },
  };
  // What a tab with Hide Done on lays out: P shows X and Y only.
  const shown: RawTopic = { id: 'root', title: 'Root', children: { attached: [{ id: 'p', title: 'P', children: { attached: [{ id: 'x', title: 'X' }, { id: 'y', title: 'Y' }] } }, { id: 'm', title: 'Moved' }] } };
  const laid = layoutTree(shown, measure);
  const at = (id: string): Box => laid.find((b) => b.id === id)!;
  const x = at('x').x + at('x').w / 2;
  assert.deepEqual(into(dropTarget(file, laid, 'm', x, at('x').y + 5)), ['p', 0], 'above X: first');
  assert.deepEqual(into(dropTarget(file, laid, 'm', x, at('y').y + 5)), ['p', 2], 'between X and Y: before Y in the file (after Done 1)');
  assert.deepEqual(into(dropTarget(file, laid, 'm', x, at('y').y + 35)), ['p', 3], 'below Y: right after Y in the file, not before it');
  // A dragged sibling is no slot: the others count.
  assert.deepEqual(into(dropTarget(file, laid, 'x', x, at('y').y + 25)), ['p', 2], 'X dragged below Y: after Y among the others');
  // Nothing left out: the slot is the layout's own, as before (the layout and the file agree).
  const all = layoutTree(file, measure);
  const atAll = (id: string): Box => all.find((b) => b.id === id)!;
  assert.deepEqual(into(dropTarget(file, all, 'm', x, atAll('y').y + 5)), ['p', 2], 'nothing hidden: before Y');
  assert.deepEqual(into(dropTarget(file, all, 'm', x, atAll('done2').y + 35)), ['p', 4], 'nothing hidden: after the last');
}
