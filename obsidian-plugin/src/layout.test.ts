// Layout of floating topics (src/layout.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { RawTopic } from './xmind';
import { type Box, layoutTree, preserveFloatingPositions, detached, NOTE_MARK, PAGE, PAGE_DEPTH } from './layout';

const measure = (t: string): { w: number; h: number } => ({ w: 20 + t.length * 8, h: 30 });
const root: RawTopic = {
  id: 'root', title: 'Root',
  children: {
    attached: [{ id: 'a', title: 'A' }],
    detached: [
      { id: 'f', title: 'Free', position: { x: 300, y: -200 }, children: { attached: [{ id: 'f1', title: 'F1' }] } },
      { id: 'g', title: 'NoPos' },
    ],
  },
};
const boxes = layoutTree(root, measure);
const by = new Map(boxes.map((b) => [b.id, b]));
const centre = (id: string): { x: number; y: number } => {
  const b = by.get(id)!;
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
};
const r = centre('root');

// position = the floating topic's centre, measured from the root's centre
assert.deepEqual({ x: centre('f').x - r.x, y: centre('f').y - r.y }, { x: 300, y: -200 });
assert.equal(by.get('f')!.floating, true);
assert.equal(by.get('f')!.parentId, null, 'no line to the root');
// its child grows to its right and keeps the parent link
assert.equal(by.get('f1')!.parentId, 'f');
assert.ok(by.get('f1')!.x > by.get('f')!.x + by.get('f')!.w);
// no position: stacked below the map
assert.deepEqual({ x: centre('g').x - r.x, y: centre('g').y - r.y }, { x: 0, y: 260 }); // second floating topic
// the main tree is unchanged by floating topics
assert.equal(by.get('a')!.parentId, 'root');
console.log('ok - floating topics laid out at their positions');

// customWidth reaches the measurer, capped at 3000.
{
  const seen: (number | undefined)[] = [];
  const m = (t: string, _d: number, cw?: number): { w: number; h: number } => {
    seen.push(cw);
    return { w: cw ?? 50, h: 30 };
  };
  const r: RawTopic = {
    id: 'r', title: 'R',
    children: { attached: [{ id: 'x', title: 'X', customWidth: 180 }, { id: 'y', title: 'Y', customWidth: 99999 }, { id: 'z', title: 'Z', customWidth: 'bad' }] },
  };
  const bs = layoutTree(r, m);
  assert.deepEqual(seen, [undefined, 180, 3000, undefined]);
  assert.equal(bs.find((b) => b.id === 'x')!.w, 180);
  assert.equal(bs.find((b) => b.id === 'x')!.customWidth, 180);
  assert.deepEqual(bs[0].lines, ['R'], 'lines default to the title');
}
console.log('ok - customWidth in layout');

// Two sides, Xmind's split (rightCount = viewer-kit LS).
{
  const { rightCount } = require('./layout') as typeof import('./layout');
  assert.equal(rightCount([]), 0);
  assert.equal(rightCount([40]), 1);
  assert.equal(rightCount([40, 40]), 2, 'two short branches: both right');
  assert.equal(rightCount([40, 40, 40, 40]), 2);
  assert.equal(rightCount([40, 40, 40, 40, 40]), 3, 'odd: the extra one goes right');
  assert.equal(rightCount([900, 40, 40, 40]), 1, 'one tall branch balances three short ones');
  assert.equal(rightCount([40, 40, 40, 40], 3), 3, 'saved right-number wins');
  assert.equal(rightCount([40, 40], 0), 0);

  const kids = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: id.toUpperCase(), children: { attached: [{ id: id + '1', title: 'x' }] } }));
  const bs = layoutTree({ id: 'r', title: 'Root', children: { attached: kids } }, measure);
  const b = (id: string) => bs.find((x) => x.id === id)!;
  const rootB = b('r');
  for (const id of ['a', 'b', 'c']) {
    assert.equal(b(id).side, 1);
    assert.ok(b(id).x > rootB.x + rootB.w, `${id} right of the root`);
    assert.ok(b(id + '1').x > b(id).x + b(id).w, `${id}1 grows right`);
  }
  for (const id of ['d', 'e']) {
    assert.equal(b(id).side, -1);
    assert.ok(b(id).x + b(id).w < rootB.x, `${id} left of the root`);
    assert.ok(b(id + '1').x + b(id + '1').w < b(id).x, `${id}1 grows left`);
  }
  assert.ok(b('a').y < b('b').y && b('b').y < b('c').y, 'right side reads down');
  assert.ok(b('e').y < b('d').y, 'left side reads up (clockwise)');
  // no overlaps
  for (const p of bs) for (const q of bs) if (p !== q) {
    assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.id} overlaps ${q.id}`);
  }
  // logic.right: all on the right
  const lr = layoutTree({ id: 'r', title: 'Root', structureClass: 'org.xmind.ui.logic.right', children: { attached: kids } }, measure);
  assert.ok(lr.every((x) => x.side === 1));
  // a floating topic left of the root grows left
  const fl = layoutTree({ id: 'r', title: 'R', children: { detached: [{ id: 'f', title: 'F', position: { x: -300, y: 0 }, children: { attached: [{ id: 'f1', title: 'G' }] } }] } }, measure);
  const f = fl.find((x) => x.id === 'f')!, f1 = fl.find((x) => x.id === 'f1')!;
  assert.ok(f1.x + f1.w < f.x);
}
console.log('ok - two-sided layout');

// A floating topic's saved growSide beats its position.
{
  const mk = (growSide?: string): RawTopic => ({ id: 'r', title: 'R', children: { detached: [{ id: 'f', title: 'F', position: { x: 300, y: 0 }, ...(growSide ? { growSide } : {}), children: { attached: [{ id: 'f1', title: 'G' }] } }] } });
  const get = (r: RawTopic): { f: { x: number; w: number }; f1: { x: number; w: number } } => {
    const bs = layoutTree(r, measure);
    return { f: bs.find((x) => x.id === 'f')!, f1: bs.find((x) => x.id === 'f1')! };
  };
  let g = get(mk());
  assert.ok(g.f1.x > g.f.x + g.f.w, 'right of the root: grows right');
  g = get(mk('left'));
  assert.ok(g.f1.x + g.f1.w < g.f.x, 'saved left: grows left');
}
console.log('ok - saved grow side');

// A mutation can combine reordering, text changes, explicit moves and new objects.
// Only the resized note needs measuring. No-op edits must not round other saved centres.
{
  const prev: RawTopic = { id: 'root', children: { detached: [
    { id: 'removed' },
    { id: 'note', formaNote: true, title: 'a' },
    { id: 'moved', position: { x: 10, y: 20 } },
    { id: 'same', formaNote: true, title: 'a', position: { x: 10.225, y: -12.5 } },
  ] } };
  const next: RawTopic = { id: 'root', children: { detached: [
    { id: 'moved', position: { x: 80, y: 90 } },
    { id: 'same', formaNote: true, title: 'a', position: { x: 10.225, y: -12.5 } },
    { id: 'note', formaNote: true, title: 'abc' },
    { id: 'new', position: { x: 0, y: 5 } },
  ] } };
  const snapshot = JSON.stringify(prev);
  const measured: string[] = [];
  preserveFloatingPositions(prev, next, (t) => {
    measured.push(t);
    return { w: t.length * 20, h: t.length * 10, lines: [t] };
  });
  assert.equal(JSON.stringify(prev), snapshot, 'undo snapshot stays intact');
  assert.deepEqual(measured, ['a', 'abc']);
  assert.deepEqual(detached(next).map((t) => t.position), [
    { x: 80, y: 90 }, { x: 10.225, y: -12.5 }, { x: 20, y: 270 }, { x: 0, y: 5 },
  ]);
}
console.log('ok - existing note corners and legacy positions');

{
  const tree: RawTopic = { id: 'r', children: { attached: [
    { id: 'first', children: { attached: [{ id: 'child' }] } },
    { id: 'second' }, { id: 'third' }, { id: 'last' },
  ], detached: [{ id: 'pin', position: { x: -800, y: 410 } }] } };
  const original = structuredClone(tree);
  let calls = 0;
  const plain = layoutTree(tree, text => { calls++; return measure(text); });
  assert.equal(calls, 7, 'one measurement per visible topic on an ordinary map');
  const right = plain.filter(b => b.parentId === 'r' && b.side === 1).length;
  const sizes = new Map([['first', { w: 660, h: 880 }], ['child', { w: 440, h: 180 }]]);
  const options = { right, measure: (t: RawTopic) => sizes.get(t.id) };
  const draw = () => layoutTree(tree, measure, undefined, options);
  const projected = draw();
  const first = projected.find(b => b.id === 'first')!;
  assert.equal(first.w, 660);
  assert.equal(first.parentId, 'r');
  assert.equal(first.foldable, false);
  assert.ok(!projected.some(b => b.id === 'child'));
  for (const b of projected) {
    const old = plain.find(p => p.id === b.id)!;
    assert.equal(b.side, old.side);
    if (b.id === 'pin') assert.deepEqual(b, old);
    if (b !== first) assert.ok(b.x + b.w <= first.x || first.x + first.w <= b.x ||
      b.y + b.h <= first.y || first.y + first.h <= b.y, 'board has room beside ' + b.id);
  }
  sizes.delete('first');
  assert.equal(draw().find(b => b.id === 'child')!.w, 440);
  sizes.set('r', { w: 600, h: 300 });
  assert.deepEqual(draw().map(b => b.id), ['r', 'pin']);
  assert.deepEqual(tree, original);
  assert.deepEqual(layoutTree(tree, measure), plain);
}

{
  // An independent object in the space newly occupied by a panel stays fixed.
  const pinned: RawTopic = { id: 'free', position: { x: 215, y: 0 } };
  const map: RawTopic = { id: 'r', children: { attached: [{ id: 'a' }], detached: [pinned] } };
  const normal = layoutTree(map, measure);
  const [r, panel, ref] = layoutTree(map, measure, undefined, {
    right: 1, measure: t => t.id === 'a' ? { w: 600, h: 220 } : undefined,
  });
  assert.deepEqual(ref, normal[2]);
  assert.deepEqual(r, normal[0]);
  assert.ok(panel.y + panel.h <= ref.y || panel.y >= ref.y + ref.h, 'floating neighbour stays unobscured');
}

{
  // A tall Node (a table) whose children are short must not climb over the Node before it: the parent is centred on
  // its children, so its top used to rise above where its branch starts.
  const heights: Record<string, number> = { table: 200 };
  const m = (_t: string, _d: number, _cw?: number, id?: string): { w: number; h: number } => ({ w: 60, h: heights[id ?? ''] ?? 30 });
  const apart = (a: { y: number; h: number }, b: { y: number; h: number }): boolean => a.y + a.h <= b.y || b.y + b.h <= a.y;
  for (const where of ['middle', 'first', 'nested'] as const) {
    const table: RawTopic = { id: 'table', children: { attached: [{ id: 'kid' }] } };
    const sibs = where === 'first' ? [table, { id: 'after' }] : [{ id: 'before' }, table, { id: 'after' }];
    const attachedKids = where === 'nested' ? [{ id: 'g', children: { attached: [{ id: 'above' }, table] } }] : sibs;
    const map: RawTopic = { id: 'r', structureClass: 'org.xmind.ui.logic.right', children: { attached: attachedKids } };
    const bs = layoutTree(map, m);
    const flat = bs.filter((b) => b.id !== 'r' && b.id !== 'g');
    for (const a of flat) for (const b of flat) {
      if (a.id < b.id && a.x === b.x) assert.ok(apart(a, b), `${where}: ${a.id} and ${b.id} overlap`);
    }
    const t = bs.find((b) => b.id === 'table')!, k = bs.find((b) => b.id === 'kid')!;
    assert.ok(Math.abs(t.y + t.h / 2 - (k.y + k.h / 2)) < 1e-6, `${where}: the table stays centred on its child`);
  }
}
console.log('ok - a tall parent with short children does not overlap its siblings');

{
  // Tags (design 2026-12-15, T2): a Node with tags is taller by the chip row and as wide as it; the row says where it sits
  // inside the box. A note box grows too but keeps its top-left corner (the anchor stays the plain text's size).
  const m = (_t: string, _d: number, cw?: number): { w: number; h: number } => ({ w: cw ?? 60, h: 30 });
  const tagBlock: import('./layout').MeasureTags = (names, kind, size, cw) => {
    if (names.length === 0) return null;
    const w = cw ?? Math.max(size.w, 100);
    return { w, h: size.h + 19, row: { chips: names.map((n, i) => ({ name: n, text: n, x: 6 + i * 40, w: 36 })), y: size.h - 4 + 3, h: 16 } };
  };
  const map: RawTopic = { id: 'r', children: { attached: [{ id: 'a', title: 'A', labels: ['Waiting', 'urgent'] }, { id: 'b', title: 'B' }] } };
  const bs = layoutTree(map, m, undefined, undefined, tagBlock);
  const a = bs.find((b) => b.id === 'a')!, b = bs.find((x) => x.id === 'b')!;
  assert.equal(a.h, 49);
  assert.equal(a.w, 100);
  assert.deepEqual(a.tags!.chips.map((c) => c.name), ['Waiting', 'urgent']);
  assert.equal(b.h, 30);
  assert.equal(b.tags, undefined);
  assert.ok(a.y + a.h <= b.y || b.y + b.h <= a.y, 'siblings stay apart');
  // Nothing changes without a tag measurer, or without tags.
  assert.deepEqual(layoutTree(map, m).find((x) => x.id === 'a')!.h, 30);

  // A note box: taller, same top-left corner as without the tags.
  const note: RawTopic = { id: 'n', title: 'Note', notes: { plain: { content: 'Note\nmore' } }, position: { x: 200, y: 100 }, labels: ['x'], formaNote: true };
  const root: RawTopic = { id: 'r', children: { detached: [note] } };
  const measureNote = (): { w: number; h: number; lines: string[] } => ({ w: 120, h: 40, lines: ['Note'] });
  const plain = layoutTree(root, m, measureNote).find((x) => x.id === 'n')!;
  const tagged = layoutTree(root, m, measureNote, undefined, tagBlock).find((x) => x.id === 'n')!;
  if (plain.noteLines) {
    assert.equal(tagged.x, plain.x);
    assert.equal(tagged.y, plain.y, 'the corner does not move');
    assert.equal(tagged.h, plain.h + 19);
    assert.ok(tagged.tags);
  }
}
console.log('ok - tag chips make a Node taller');

// The page icon of a Node with a note (design note-preview.md): the Node is NOTE_MARK.reserve wider, whether it has a
// set width (its words wrap earlier, the width holds) or not; a note box and a Node with no note get nothing.
{
  const seen: (number | undefined)[] = [];
  const m = (t: string, _d: number, cw?: number): { w: number; h: number } => { seen.push(cw); return { w: cw ?? 20 + t.length * 8, h: 30 }; };
  const withNote = (id: string, title: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id, title, notes: { plain: { content: 'more words' } }, ...extra });
  const map: RawTopic = {
    id: 'r', title: 'Root',
    children: {
      attached: [withNote('a', 'Has note'), { id: 'b', title: 'Has note' }, withNote('c', 'Fixed', { customWidth: 180 })],
      detached: [withNote('f', 'Floating', { position: { x: 400, y: 0 }, formaSrc: 'x' }), withNote('n', 'A note', { position: { x: 0, y: 300 }, formaNote: true })],
    },
  };
  const bs = layoutTree(map, m, () => ({ w: 100, h: 40, lines: ['A note'] }));
  const get = (id: string) => bs.find((b) => b.id === id)!;
  assert.equal(get('a').noteMark, true);
  assert.equal(get('a').w, get('b').w + NOTE_MARK.reserve, 'wider by the icon');
  assert.equal(get('b').noteMark, undefined, 'a Node with no note has no icon');
  assert.equal(get('c').w, 180, 'a set width holds');
  assert.equal(get('c').noteMark, true);
  assert.ok(seen.includes(180 - NOTE_MARK.reserve), 'its words wrap that much earlier');
  assert.equal(get('f').noteMark, true, 'a floating Node made from a note\'s lines has one');
  assert.equal(get('n').noteMark, undefined, 'a note box shows its text, it needs no icon');
  assert.equal(layoutTree(map, m).find((b) => b.id === 'r')!.noteMark, undefined);

  // A set width holds even when the measuring is wider than the shorter line it was given (a long word, a least width).
  const wide = (_t: string, _d: number, cw?: number): { w: number; h: number } => ({ w: Math.max(cw ?? 0, 60), h: 30 });
  const narrow: RawTopic = { id: 'r', title: 'R', children: { attached: [withNote('c', 'Fixed', { customWidth: 40 })] } };
  assert.equal(layoutTree(narrow, wide).find((b) => b.id === 'c')!.w, 40, 'a set width holds');
  // A note of only blank space is no note: no icon.
  const blank: RawTopic = { id: 'r', title: 'R', children: { attached: [{ id: 'q', title: 'Q', notes: { plain: { content: '  \n ' } } }] } };
  assert.equal(layoutTree(blank, m).find((b) => b.id === 'q')!.noteMark, undefined, 'blank space is no note');

  // The root, and a branch below a Node with an icon starts that much further right (its box is wider).
  const kid = (b: typeof bs): number => b.find((x) => x.id === 'k')!.x;
  const deep = (note: boolean): RawTopic => ({ id: 'r', title: 'R', children: { attached: [{ id: 'p', title: 'P', ...(note ? { notes: { plain: { content: 'n' } } } : {}), children: { attached: [{ id: 'k', title: 'K' }] } }] } });
  assert.equal(kid(layoutTree(deep(true), m)) - kid(layoutTree(deep(false), m)), NOTE_MARK.reserve);
  const rootNote = layoutTree({ ...deep(false), notes: { plain: { content: 'n' } } }, m)[0];
  assert.equal(rootNote.noteMark, true);
  assert.equal(rootNote.x, -rootNote.w / 2, 'the root stays centred');
}
console.log('ok - a Node with a note is wider by its icon');

// A branch of 300,000 Nodes: its height is found by a loop (Math.min(...list) fails from about 125,000).
{
  const kids: RawTopic[] = Array.from({ length: 300_000 }, (_, i) => ({ id: `k${i}`, title: 'x' }));
  const big: RawTopic = { id: 'root', title: 'Root', children: { attached: [{ id: 'one', title: 'One', children: { attached: kids } }] } };
  const boxes = layoutTree(big, () => ({ w: 20, h: 10 }));
  assert.equal(boxes.length, 300_002);
}
console.log('ok - a branch of 300,000 Nodes is laid out');

// A page (docs/design/page-space.md, PG1): the root is the title at the top left, the origin is its top-left corner,
// and nothing grows left of it unless a drop said so.
{
  const page: RawTopic = {
    id: 'page', title: 'Design', formaPage: { created: '2026-12-18T21:15:00.000Z' },
    children: {
      detached: [
        { id: 'l', title: 'Left', position: { x: -300, y: 200 }, children: { attached: [{ id: 'l1', title: 'L1' }] } },
        { id: 'g', title: 'Grown left', position: { x: 400, y: 200 }, growSide: 'left', children: { attached: [{ id: 'g1', title: 'G1' }] } },
      ],
    },
  };
  const out = layoutTree(page, measure);
  const at = new Map(out.map((b) => [b.id, b]));
  const title = at.get('page')!;
  assert.equal(title.depth, PAGE_DEPTH, 'the title is measured and drawn as the page title, not as a central Node');
  assert.deepEqual({ x: title.x, y: title.y }, { x: 0, y: 0 }, 'its top-left corner is the origin');
  assert.deepEqual(title.page, { created: '2026-12-18T21:15:00.000Z', textH: 30 }, 'it carries the date and where the words end');
  assert.equal(title.w, PAGE.minW, 'a short title still has the long line under it');
  assert.equal(title.h, 30 + PAGE.below, 'the date line is part of it');
  assert.ok(at.get('l1')!.x > at.get('l')!.x, 'a Node left of the title still grows right (no centre to grow away from)');
  assert.ok(at.get('g1')!.x < at.get('g')!.x, 'a drop that saved a side still wins');
  // A long title is as wide as its words.
  const long = layoutTree({ ...page, title: 'x'.repeat(60), children: {} }, measure)[0];
  assert.equal(long.w, 20 + 60 * 8);
  // Branches on the title (only an older Forma makes them): kept and shown, all on the right, level with the title.
  const withKids = layoutTree({ ...page, children: { attached: [{ id: 'k1', title: 'K1' }, { id: 'k2', title: 'K2' }, { id: 'k3', title: 'K3' }] } }, measure);
  const kids = withKids.filter((b) => b.parentId === 'page');
  assert.equal(kids.length, 3);
  assert.ok(kids.every((k) => k.side === 1 && k.x >= PAGE.minW), 'every branch grows right of the title');
  const mid = (kids[0].y + kids[2].y + kids[2].h) / 2, titleMid = withKids[0].y + withKids[0].h / 2;
  assert.ok(Math.abs(mid - titleMid) < 1, 'centred on the title');
  // A mind map is laid out as before: the central Node centred on the origin, no page.
  const plain = layoutTree({ id: 'r', title: 'Root' }, measure)[0];
  assert.equal(plain.depth, 0);
  assert.equal(plain.page, undefined);
  assert.deepEqual({ x: plain.x, y: plain.y }, { x: -plain.w / 2, y: -plain.h / 2 });
  console.log('ok - a page lays its title out at the top left');
}

// A mind-map centre on a page (docs/design/page-space.md §5b, PG4a): a Node standing on the page with `formaCentre: 1` is
// laid out exactly as the central Node of a mind map, only moved so that its middle is at its position.
{
  const tall = (id: string, n: number): RawTopic => ({ id, title: id.toUpperCase(), children: { attached: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, title: `${id} ${i}` })) } });
  const map = (extra: Partial<RawTopic> = {}): RawTopic => ({
    id: 'life', title: 'Life', structureClass: 'org.xmind.ui.map.unbalanced', ...extra,
    children: { attached: [tall('a', 3), tall('b', 1), { ...tall('c', 5), formaColour: 4 }, tall('d', 2), { ...tall('e', 2), branch: 'folded' }] },
  });
  // The same map as a page holds it after "Turn into page": the central Node's words, fields and branches on a Node with the mark.
  const onPage = (m: RawTopic, at: { x: number; y: number }, others: RawTopic[] = []): RawTopic => ({
    id: 'page', title: 'Life', formaPage: { created: '' },
    children: { detached: [{ ...m, id: 'hub', formaCentre: 1, position: at }, ...others] },
  });
  const pick = (b: Box): unknown => ({ id: b.id, depth: b.depth, x: b.x, y: b.y, w: b.w, h: b.h, side: b.side, folded: b.folded, hiddenChildren: b.hiddenChildren, foldable: b.foldable, lines: b.lines });
  for (const [label, m] of [
    ['balanced', map()],
    ['all on the right (logic.right)', map({ structureClass: 'org.xmind.logic.right' })],
    ['a saved right-number', map({ extensions: [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '1' }] }] })],
  ] as const) {
    const plain = layoutTree(m, measure);
    const at = { x: 812.5, y: 433 };
    const out = layoutTree(onPage(m, at, [{ id: 'free', title: 'Free', position: { x: 0, y: 900 } }]), measure);
    const mine = new Map(out.map((b) => [b.id, b]));
    const want = plain.map((b) => pick({ ...b, id: b.id === 'life' ? 'hub' : b.id, x: b.x + at.x, y: b.y + at.y }));
    const got = plain.map((b) => pick(mine.get(b.id === 'life' ? 'hub' : b.id)!));
    assert.deepEqual(got, want, `${label}: the same layout as the mind map, moved to its position`);
    const hub = mine.get('hub')!;
    assert.deepEqual([hub.depth, hub.floating, hub.centre, hub.parentId], [0, true, true, null], `${label}: drawn as a central Node, standing on the page by itself`);
    assert.ok(plain.filter((b) => b.parentId === 'life').every((b) => mine.get(b.id)!.parentId === 'hub'), `${label}: its branches hang from it`);
    assert.ok(!mine.get('free')!.centre && mine.get('free')!.depth === 1, `${label}: another Node on the page is laid out as before`);
  }
  const both = layoutTree(onPage(map(), { x: 600, y: 400 }), measure);
  assert.ok(both.some((b) => b.parentId === 'hub' && b.side === -1) && both.some((b) => b.parentId === 'hub' && b.side === 1), 'its branches go on both sides');
  // The mark counts only on a page: on a mind map the same Node floats as before (no change to an old file's drawing).
  const mindMap: RawTopic = { id: 'r', title: 'R', children: { detached: [{ id: 'x', title: 'X', formaCentre: 1, position: { x: 300, y: 0 }, children: { attached: [{ id: 'x1', title: 'X1' }] } }] } };
  const asBefore: RawTopic = JSON.parse(JSON.stringify(mindMap));
  delete (asBefore.children!.detached as RawTopic[])[0].formaCentre;
  assert.deepEqual(layoutTree(mindMap, measure), layoutTree(asBefore, measure), 'on a mind map the mark changes nothing');
  // A centre with no position (a damaged file) sits where any floating Node without one does.
  const lost = layoutTree({ id: 'page', title: '', formaPage: { created: '' }, children: { detached: [{ id: 'hub', title: 'Hub', formaCentre: 1 }] } }, measure);
  const h = lost.find((b) => b.id === 'hub')!;
  assert.deepEqual({ x: h.x + h.w / 2, y: h.y + h.h / 2 }, { x: 0, y: 200 });
  console.log('ok - a mind-map centre on a page is laid out as a central Node');
}
