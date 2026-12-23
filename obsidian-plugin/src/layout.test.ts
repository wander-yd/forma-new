// Layout of floating topics (src/layout.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { RawTopic } from './xmind';
import { type Box, layoutTree, preserveFloatingPositions, detached, NOTE_MARK, PAGE, PAGE_DEPTH, withNumbers } from './layout';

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

// Branches on both sides of a floating Node (docs/design/page-space.md §5c, PG4a).
{
  const kid = (id: string, n = 0, extra: Partial<RawTopic> = {}): RawTopic => ({ id, title: id.toUpperCase(), ...extra, ...(n ? { children: { attached: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, title: `${id} ${i}` })) } } : {}) });
  const space = (f: RawTopic, page = true): RawTopic => ({ id: 'root', title: page ? '' : 'Root', ...(page ? { formaPage: { created: '' } } : {}), children: { detached: [f] } });
  const node = (kids: RawTopic[], extra: Partial<RawTopic> = {}): RawTopic => ({ id: 'f', title: 'Trip', position: { x: 500, y: 300 }, ...extra, children: { attached: kids } });
  const at = (out: Box[]): Map<string, Box> => new Map(out.map((b) => [b.id, b]));
  const mid = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

  // By hand: a child put on the left is drawn left with all under it; the rest stay where they were, as if it were not there.
  const kids = (): RawTopic[] => [kid('a', 2), kid('b', 3, { formaAway: 1 }), kid('c', 1), kid('d', 0, { formaAway: 1 })];
  const out = layoutTree(space(node(kids())), measure);
  const m = at(out);
  const f = m.get('f')!;
  assert.deepEqual(mid(f), { x: 500, y: 300 }, 'the Node stays at its place');
  assert.equal(f.side, 1, 'its home side is still right');
  for (const id of ['b', 'b0', 'b1', 'b2', 'd']) assert.ok(m.get(id)!.side === -1 && m.get(id)!.x + m.get(id)!.w <= f.x, `${id} is on the left`);
  for (const id of ['a', 'a0', 'c', 'c0']) assert.ok(m.get(id)!.side === 1 && m.get(id)!.x >= f.x + f.w, `${id} is on the right`);
  assert.ok(m.get('b')!.y < m.get('d')!.y, 'on the left too the children read top to bottom in their order');
  assert.deepEqual(out.filter((b) => b.parentId === 'f').map((b) => b.id), ['a', 'b', 'c', 'd'], 'the boxes come in the order of the children');
  const rightOnly = at(layoutTree(space(node([kid('a', 2), kid('c', 1)])), measure));
  const rel = (mm: Map<string, Box>, id: string): unknown => { const b = mm.get(id)!, top = mid(mm.get('f')!); return [b.x - top.x, b.y - top.y, b.w, b.h]; };
  for (const id of ['a', 'a0', 'a1', 'c', 'c0']) assert.deepEqual(rel(m, id), rel(rightOnly, id), `${id}: the right side is laid out as if the left ones were not there`);
  // Nothing put on the other side: exactly as before (the same boxes as with no such field at all).
  const plain = [kid('a', 2), kid('c', 1)];
  assert.deepEqual(layoutTree(space(node(plain)), measure), layoutTree(space(node([kid('a', 2), kid('c', 1, { formaAway: 0 })])), measure), 'a field that is not set changes nothing');
  // A Node growing left (a mind map, left of the central Node): a child kept on the right goes right.
  const leftHome = at(layoutTree(space(node([kid('a'), kid('b', 0, { formaAway: 1 })], { position: { x: -500, y: 0 } }), false), measure));
  assert.equal(leftHome.get('f')!.side, -1);
  assert.ok(leftHome.get('a')!.side === -1 && leftHome.get('b')!.side === 1, 'home left, the kept one right');

  // Balanced: split as the central Node splits its main branches (XMind), whatever sides were kept; the Node stays put.
  const five = (): RawTopic[] => [kid('a', 3), kid('b', 1, { formaAway: 1 }), kid('c', 5), kid('d', 2), kid('e', 2)];
  const bal = at(layoutTree(space(node(five(), { formaBalanced: 1 })), measure));
  const asMap = layoutTree({ id: 'r', title: 'Trip', children: { attached: five() } }, measure);
  const r = asMap[0];
  for (const b of asMap.slice(1)) {
    const mine = bal.get(b.id)!;
    assert.deepEqual([mine.x - bal.get('f')!.x, mine.y - bal.get('f')!.y, mine.side], [b.x - r.x, b.y - r.y, b.side], `${b.id}: placed as around a central Node`);
  }
  assert.deepEqual(mid(bal.get('f')!), { x: 500, y: 300 }, 'the Node stays at its place');
  assert.equal(bal.get('f')!.balanced, true);
  assert.equal(bal.get('a0')!.depth, 3, 'levels are the floating Node\'s own (its children at 2)');
  // Turning it off puts each child back where it was put: the layout is the by-hand one again.
  assert.deepEqual(layoutTree(space(node(five(), { formaBalanced: 0 })), measure), layoutTree(space(node(five())), measure));
  // A folded Node, a board or a note box: nothing on either side, as before.
  const folded = layoutTree(space(node(kids(), { branch: 'folded' })), measure);
  assert.deepEqual(folded.map((b) => b.id), ['root', 'f']);
  assert.equal(folded[1].hiddenChildren, 10);
  console.log('ok - a floating Node has branches on both sides');
}

// On a page a floating Node's branches never pass the page's top or left, or cover its title: the whole tree moves
// down and right in the drawing (the stored place is left alone).
{
  const many = (n: number): RawTopic[] => Array.from({ length: n }, (_, i) => ({ id: `k${i}`, title: `K${i}` }));
  const space = (f: RawTopic, page = true): RawTopic => ({ id: 'root', title: 'Design', ...(page ? { formaPage: { created: '' } } : {}), children: { detached: [f] } });
  const node = (x: number, y: number, n = 30, extra: Partial<RawTopic> = {}): RawTopic => ({ id: 'f', title: 'Trip', position: { x, y }, ...extra, ...(n ? { children: { attached: many(n) } } : {}) });
  const draw = (f: RawTopic, page = true): { title: Box; tree: Box[] } => { const out = layoutTree(space(f, page), measure); return { title: out[0], tree: out.slice(1) }; };
  const top = (tree: Box[]): number => Math.min(...tree.map((b) => b.y));
  const left = (tree: Box[]): number => Math.min(...tree.map((b) => b.x));
  const shape = (tree: Box[]): number[][] => tree.map((b) => [b.x - tree[0].x, b.y - tree[0].y].map((v) => Math.round(v * 1000) / 1000));

  // Under the title: the tree stops at the title's foot, in the same shape.
  const under = node(100, 120);
  const a = draw(under);
  assert.equal(top(a.tree), a.title.h, 'the highest box sits right under the title');
  assert.deepEqual(shape(a.tree), shape(draw(node(100, 2000)).tree), 'the whole tree moved, nothing inside it');
  assert.deepEqual(under.position, { x: 100, y: 120 }, 'the stored place is not changed');
  // A drop saves the place as drawn (moved by the drag): saved there, the tree is drawn there, not moved again.
  const drawn = { x: a.tree[0].x + a.tree[0].w / 2, y: a.tree[0].y + a.tree[0].h / 2 };
  assert.deepEqual(draw(node(drawn.x, drawn.y)).tree, a.tree);
  // Right of the title there is nothing to cover: the page's top is the limit.
  const b = draw(node(900, 120));
  assert.equal(top(b.tree), 0);
  assert.equal(b.tree[0].x + b.tree[0].w / 2, 900, 'sideways it stays');
  // Left: a tree growing left stops at the page's left edge.
  const c = draw(node(40, 2000, 3, { growSide: 'left' }));
  assert.equal(left(c.tree), 0);
  assert.ok(c.tree[1].x + c.tree[1].w <= c.tree[0].x, 'still on the left of its Node');
  // Folded, its Node is still a tree: it is not left above the title either.
  const f = draw(node(40, -100, 5, { branch: 'folded' }));
  assert.equal(top(f.tree), f.title.h);
  // Room enough, a Node with nothing under it (it is where it was put), and a mind map: as before.
  const mid = (t: Box): number[] => [t.x + t.w / 2, t.y + t.h / 2];
  assert.deepEqual(mid(draw(node(500, 900)).tree[0]), [500, 900]);
  assert.deepEqual(mid(draw(node(40, -100, 0)).tree[0]), [40, -100]);
  const map = layoutTree(space(node(100, 120), false), measure);
  assert.ok(top(map.slice(1)) < 0, 'a mind map has no page edge');
  console.log('ok - a page keeps a floating Node\'s branches under the title and inside the page');
}

// A balanced floating Node reads the saved right-number a central Node had (PG4b: a map turned into a page splits as before).
{
  const kidsOf = (extensions?: unknown): RawTopic => ({ id: 'p', title: '', formaPage: { created: '' }, children: { detached: [
    { id: 'f', title: 'F', formaBalanced: 1, position: { x: 0, y: 0 }, ...(extensions ? { extensions } : {}), children: { attached: ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id })) } },
  ] } });
  const rightOf = (root: RawTopic): string[] => layoutTree(root, measure).filter((b) => b.parentId === 'f' && b.side === 1).map((b) => b.id);
  const three = [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '3' }] }];
  assert.deepEqual(rightOf(kidsOf(three)), ['a', 'b', 'c'], 'three on the right, as the map had them');
  assert.notDeepEqual(rightOf(kidsOf()), ['a', 'b', 'c'], 'with none saved the heights decide');
  console.log('ok - a balanced floating Node reads the saved right-number');
}

// Both sides, review findings: a page title's own branches stay at level 1; a Node moved across the central Node mirrors
// with its split; a right-only structure from XMind does not stop Balance.
{
  const page: RawTopic = { id: 'page', title: 'P', formaPage: { created: '' }, children: { attached: [{ id: 'k', title: 'K', children: { attached: [{ id: 'k1', title: 'K1' }] } }] } };
  const out = layoutTree(page, measure);
  assert.deepEqual(out.filter((b) => b.id !== 'page').map((b) => [b.id, b.depth]), [['k', 1], ['k1', 2]]);
  const map = (x: number): Map<string, Box> => new Map(layoutTree({ id: 'r', title: 'R', children: { detached: [
    { id: 'f', title: 'F', position: { x, y: 0 }, children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B', formaAway: 1 }] } },
  ] } }, measure).map((b) => [b.id, b]));
  const right = map(300), left = map(-300);
  assert.deepEqual([right.get('a')!.side, right.get('b')!.side], [1, -1]);
  assert.deepEqual([left.get('a')!.side, left.get('b')!.side], [-1, 1], 'moved left of the central Node: the whole Node mirrors, still one on each side');
  const xm = new Map(layoutTree({ id: 'p', title: '', formaPage: { created: '' }, children: { detached: [
    { id: 'f', title: 'F', structureClass: 'org.xmind.ui.logic.right', formaBalanced: 1, position: { x: 0, y: 0 }, children: { attached: ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id })) } },
  ] } }, measure).map((b) => [b.id, b]));
  assert.ok(['a', 'b', 'c', 'd'].some((id) => xm.get(id)!.side === -1), 'balanced splits even with a right-only structure on it');
  console.log('ok - both sides: review findings');
}
// A turned Node that is a door, with a set width and a picture wider than it: its box holds the picture.
{
  const wide = (): { w: number; h: number; rich: { w: number; h: number; asNote: true } } => ({ w: 516, h: 300, rich: { w: 500, h: 290, asNote: true } });
  const door = { id: 'd', title: '- a list\n![[shot.png|500x250]]', formaNote: false, customWidth: 320, formaDoor: { file: 'RA.forma', id: 'x', seen: '' } } as RawTopic;
  const box = layoutTree({ id: 'r', title: 'Root', children: { attached: [door] } }, (t) => (t === 'Root' ? { w: 60, h: 30 } : wide())).find((b) => b.id === 'd')!;
  assert.ok(box.doorMark && box.w > 516, `the box holds the picture and the door's mark (${box.w})`);
}
// The same with a list's number before it: the number's room does not take the growth away.
{
  const made = { id: 'm', title: '- a list\n![[shot.png|500x250]]', formaNote: false, customWidth: 320 } as RawTopic;
  const measure = withNumbers((t) => (t === 'Root' ? { w: 60, h: 30 } : { w: 516, h: 300, rich: { w: 500, h: 290, asNote: true } }), new Map([['m', '1.']]), () => 15);
  const box = layoutTree({ id: 'r', title: 'Root', children: { attached: [made] } }, measure).find((b) => b.id === 'm')!;
  assert.equal(box.w, 531, 'the number and the picture both fit');
}
