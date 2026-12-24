// Where boundaries are drawn and what making, pulling, renaming and dropping does to the file (boundary-summary.md, B2).
import assert from 'node:assert/strict';
import { type RawTopic, attached, findTopic } from './xmind';
import { type Box, V_GAP, layoutTree } from './layout';
import { FRAME, type TreeFrame, type FramesLaid, frameHit, frameSpecs, framesAt, framesIn, handlesOf, pulledTo } from './treeframes';
import { addBoundaries, boundTo, boundariesOf, canBound, dropInBoundaries, nameBoundary, removeBoundary } from './spans';
import { moveTopics } from './edit';

type Json = Record<string, unknown>;
const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
const right = (t: RawTopic): RawTopic => ({ ...t, structureClass: 'org.xmind.ui.logic.right' });
const measure = (text: string, depth: number): { w: number; h: number } => ({ w: 20 + text.length * 7, h: text.startsWith('tall') ? 150 : depth === 0 ? 40 : 20 });
const widthOf = (s: string): number => s.length * 7;
let n = 0;
const fresh = (): string => `f${++n}`;
const lay = (root: RawTopic, shown = root, naming: { key: string; text: string } | null = null): { boxes: Box[]; laid: FramesLaid } => {
  const specs = frameSpecs(root, widthOf, naming);
  const boxes = layoutTree(shown, measure, undefined, undefined, undefined, specs);
  return { boxes, laid: framesIn(specs, boxes) };
};
const read = (root: RawTopic): string[] => boundariesOf(root).map((b) => b.ids.join(''));

// ---- made: one per stretch of neighbours, one Node alone is round itself, the central Node takes none
{
  const root = node('r', node('a', node('x'), node('y')), node('b'), node('c'), node('d'));
  root.children!.detached = [node('z', node('q'))];
  assert.equal(canBound(root, ['r', 'a']), false, 'the central Node with everything');
  assert.equal(canBound(root, ['z']), false, 'a floating Node: a free frame does that (B4)');
  assert.equal(canBound(root, ['q']), true);
  const keys = addBoundaries(root, ['b', 'a', 'd', 'x'], fresh);
  assert.deepEqual(read(root), ['ab', 'd'], 'neighbours together, x is inside a already');
  assert.equal(keys.length, 2);
  assert.deepEqual(addBoundaries(root, ['a', 'b'], fresh), [keys[0]], 'the same one again: the one that is there');
  assert.deepEqual(read(root), ['ab', 'd']);
  assert.equal((root.boundaries as Json[])[0].range, '(0,1)', 'as XMind writes it');
  addBoundaries(root, ['x', 'c'], fresh);
  assert.deepEqual(read(root), ['ab', 'd', 'c', 'x'], 'in different branches: one each');
  const hid = node('r', node('a'), node('b'), node('c'));
  addBoundaries(hid, ['a', 'c'], fresh, (id) => id === 'b');
  assert.deepEqual(read(hid), ['abc'], 'only a hidden Node between them');

  assert.equal(nameBoundary(root, keys[0], 'This month'), true);
  assert.equal(nameBoundary(root, keys[0], 'This month'), false);
  assert.equal((root.boundaries as Json[])[0].title, 'This month');
  assert.equal(nameBoundary(root, keys[0], ''), true);
  assert.equal('title' in (root.boundaries as Json[])[0], false);
  assert.equal(removeBoundary(root, keys[0]), true);
  assert.equal(removeBoundary(root, keys[0]), false);
  assert.deepEqual(read(root), ['d', 'c', 'x']);
  assert.deepEqual(attached(root).map((t) => t.id), ['a', 'b', 'c', 'd'], 'the Nodes stay');
}

// ---- its ends
{
  const root = node('r', node('a'), node('b'), node('c'), node('d'));
  const [key] = addBoundaries(root, ['b'], fresh);
  assert.equal(boundTo(root, key, 'to', 'c'), true);
  assert.deepEqual(read(root), ['bc']);
  assert.equal(boundTo(root, key, 'from', 'd'), true);
  assert.deepEqual(read(root), ['c'], 'never past its other end');
  assert.equal(boundTo(root, key, 'from', 'c'), false);
  assert.equal(boundTo(root, key, 'to', 'elsewhere'), false);
  // XMind's own form of one Node: kept on the Node itself, moved to its parent once it is round two.
  const own = node('r', node('a'), { ...node('b'), boundaries: [{ id: 'm', range: 'master', title: 'T' }] }, node('c'));
  assert.deepEqual(read(own), ['b']);
  assert.equal(boundTo(own, 'm', 'from', 'a'), true);
  assert.deepEqual(read(own), ['ab']);
  assert.equal(attached(own)[1].boundaries, undefined);
  assert.equal((own.boundaries as Json[])[0].title, 'T');
}

// ---- let go inside or outside
{
  const make = (): { root: RawTopic; key: string } => {
    const root = node('r', node('a'), node('b'), node('c'), node('d'));
    return { root, key: addBoundaries(root, ['a', 'b'], fresh)[0] };
  };
  const drop = (id: string, slot: number, inFrame: boolean): string[] => {
    const { root, key } = make();
    moveTopics(root, [id], 'r', slot);
    dropInBoundaries(root, root, new Set([id]), new Set(inFrame ? [key] : []));
    return [attached(root).map((t) => t.id).join(''), ...read(root)];
  };
  assert.deepEqual(drop('d', 2, true), ['abdc', 'abd'], 'after the last one, inside');
  assert.deepEqual(drop('d', 2, false), ['abdc', 'ab'], 'the same place in the order, outside');
  assert.deepEqual(drop('d', 0, true), ['dabc', 'dab']);
  assert.deepEqual(drop('d', 0, false), ['dabc', 'ab']);
  assert.deepEqual(drop('d', 1, true), ['adbc', 'adb'], 'between two of them');
  assert.deepEqual(drop('b', 1, false), ['abcd', 'a'], 'let go outside where it stood: out');
  assert.deepEqual(drop('b', 1, true), ['abcd', 'ab']);
  assert.deepEqual(drop('a', 1, true), ['bacd', 'ba'], 'only the order');
}

// ---- drawn: round its Nodes and everything under them, with room for its name
const area = (f: TreeFrame, i = 0): number[] => [f.pieces[i].x, f.pieces[i].y, f.pieces[i].x + f.pieces[i].w, f.pieces[i].y + f.pieces[i].h];
{
  const root = right(node('r', node('a', node('x'), node('longer')), node('b'), node('c')));
  const bare = lay(root).boxes;
  const [key] = addBoundaries(root, ['a', 'b'], fresh);
  const { boxes, laid } = lay(root);
  const at = (id: string): Box => boxes.find((b) => b.id === id)!;
  assert.deepEqual(area(laid.frames[0]), [at('a').x - FRAME.padX, at('x').y - FRAME.pad, at('longer').x + at('longer').w + FRAME.padX, at('b').y + 20 + FRAME.pad]);
  assert.equal(at('c').y - (at('b').y + 20), V_GAP + FRAME.pad, 'the Node after it makes room');
  assert.deepEqual(boxes.map((b) => [b.id, b.x]), bare.map((b) => [b.id, b.x]));
  nameBoundary(root, key, 'This month');
  const named = lay(root);
  assert.equal(named.laid.frames[0].pieces[0].h, laid.frames[0].pieces[0].h + FRAME.name, 'a line for the name');
  assert.equal(lay(root, root, { key, text: '' }).laid.frames[0].pieces[0].h, named.laid.frames[0].pieces[0].h, 'the line is there while it is typed');
  nameBoundary(root, key, 'n'.repeat(200));
  const long = lay(root).laid.frames[0];
  assert.ok(long.words.endsWith('n…') && long.nameW <= FRAME.nameMax && long.nameW > FRAME.nameMax - 7, 'a very long name is cut short');
  assert.equal(long.pieces[0].w, long.nameW + 2 * FRAME.nameX, 'and makes the boundary wider');
  // Folded above it, or only some of its Nodes in sight.
  assert.equal(lay(root, { ...root, branch: 'folded' }).laid.frames.length, 0);
  const some = lay(root, { ...root, children: { attached: [attached(root)[1], attached(root)[2]] } }).laid.frames[0];
  assert.deepEqual(some.pieces[0].ids, ['b']);
  assert.equal(frameSpecs(root, widthOf, null, 'a').size, 0, 'the Node looked at alone');
}
// On both sides of the central Node: a piece each, the name on the right; and no branch changes sides for it.
{
  const root = node('r', ...'abcdef'.split('').map((id) => node(id)));
  const before = lay(root).boxes;
  const [key] = addBoundaries(root, ['c', 'd'], fresh);
  nameBoundary(root, key, 'N');
  const { boxes, laid } = lay(root);
  assert.deepEqual(boxes.map((b) => [b.id, b.side]), before.map((b) => [b.id, b.side]));
  assert.deepEqual(laid.frames[0].pieces.map((p) => [p.side, p.ids.join(''), p.named]), [[1, 'c', true], [-1, 'd', false]]);
  const handles = handlesOf(laid.frames[0], boxes);
  assert.deepEqual(handles.map((h) => [h.end, h.piece.side, h.top]), [['from', 1, true], ['to', -1, true]], 'the left side goes on upwards');
  assert.equal(pulledTo(laid.frames[0], handles[1], -999, boxes, laid.reach).id, 'f');
}

// ---- touched and pulled
{
  const root = right(node('r', node('a'), node('b'), node('c'), node('d')));
  const [outer] = addBoundaries(root, ['a', 'b', 'c'], fresh);
  const [inner] = addBoundaries(root, ['b'], fresh);
  nameBoundary(root, outer, 'Outer');
  const { boxes, laid } = lay(root);
  const { frames, reach } = laid;
  assert.deepEqual(frames.map((f) => f.key), [outer, inner], 'the outer one is drawn first');
  const [o, i] = frames.map((f) => f.pieces[0]);
  assert.ok(i.x > o.x - 20 && i.y > o.y && i.y + i.h < o.y + o.h);
  const hit = (x: number, y: number, sel: string | null = null, by = 5, least = 0): string => {
    const h = frameHit(frames, boxes, { x, y }, sel, by, least);
    return h ? `${h.frame.key === outer ? 'outer' : 'inner'} ${h.part}${h.handle ? ` ${h.handle.end}` : ''}` : 'none';
  };
  assert.equal(hit(o.x + 15, o.y + 10), 'outer name');
  assert.equal(hit(o.x + o.w, o.y + o.h - 40), 'outer edge');
  assert.equal(hit(i.x + i.w / 2, i.y + 1), 'inner edge');
  assert.equal(hit(i.x + i.w / 2, i.y + i.h / 2), 'none', 'the middle is the map\'s');
  assert.equal(hit(o.x + o.w, o.y), 'outer edge', 'no handle before it is selected');
  assert.equal(hit(o.x + o.w, o.y, outer), 'outer handle from');
  assert.equal(hit(o.x + o.w + 15, o.y + o.h + 10, outer, 14, 44), 'outer handle to', 'a finger');
  assert.equal(hit(i.x + 10, i.y - 12, null, 14, 44), 'inner name', 'one without a name can be touched too');
  assert.deepEqual([...framesAt(frames, 'r', { x: i.x + 5, y: i.y + 5 })], [outer, inner]);
  assert.deepEqual([...framesAt(frames, 'b', { x: i.x + 5, y: i.y + 5 })], []);
  const f = frames[1], [from, to] = handlesOf(f, boxes);
  const mid = (id: string): number => { const b = boxes.find((x) => x.id === id)!; return b.y + b.h / 2; };
  assert.equal(pulledTo(f, to, mid('c') - 1, boxes, reach).id, 'b');
  assert.equal(pulledTo(f, to, mid('c') + 1, boxes, reach).id, 'c');
  assert.equal(pulledTo(f, to, 999, boxes, reach).id, 'd');
  assert.equal(pulledTo(f, from, mid('a') - 1, boxes, reach).id, 'a');
  assert.equal(pulledTo(f, from, 999, boxes, reach).id, 'b', 'the last one stays');
}

// ---- a selected free frame with a finger, zoomed out: its short name is not under the corner's handle, and a small one keeps an edge
{
  const make = (at: { x: number; y: number; w: number; h: number }): TreeFrame => ({ key: 'f', parent: null, ids: [], words: 'Trip', line: true, nameW: 28, free: true, pieces: [{ ...at, side: 1, ids: [], named: true }] });
  const hit = (f: TreeFrame, x: number, y: number): string => { const h = frameHit([f], [], { x, y }, 'f', 28, 88); return h ? `${h.part}${h.handle?.corner ? ` ${h.handle.corner}` : ''}` : 'none'; };
  const f = make({ x: 0, y: 0, w: 400, h: 300 });
  assert.equal(hit(f, 24, 12), 'name');
  assert.equal(hit(f, 12, 20), 'fold'); // (the arrow is before the name, B5)
  assert.equal(hit(f, 34, 20), 'name');
  assert.deepEqual([hit(f, 0, 0), hit(f, -12, -12), hit(f, 4, -2), hit(f, 380, 285)], ['handle nw', 'handle nw', 'handle nw', 'handle se']);
  assert.equal(hit(make({ x: 0, y: 0, w: 120, h: 60 }), 60, 60), 'edge');
}

// ---- random maps: nothing overlaps, every boundary holds its own Nodes and no other
let seed = 7;
const rnd = (k: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
for (let run = 0; run < 400; run++) {
  let c = 0;
  const grow = (depth: number): RawTopic => node(`n${c++}`, ...(depth > 2 ? [] : Array.from({ length: rnd(depth === 0 ? 7 : 4) }, () => grow(depth + 1))));
  const root = run % 2 ? grow(0) : right(grow(0));
  const all: RawTopic[] = [];
  const walk = (t: RawTopic): void => { all.push(t); attached(t).forEach(walk); };
  walk(root);
  for (const t of all) if (rnd(6) === 0) t.title = `tall ${t.id}`; // (a table: its few children are centred on it)
  const sides = new Map(lay(root).boxes.map((b) => [b.id, b.side]));
  for (let k = rnd(5); k >= 0; k--) {
    const t = all[rnd(all.length)], kids = attached(t);
    if (kids.length === 0) continue;
    const from = rnd(kids.length), to = from + rnd(kids.length - from);
    const keys = addBoundaries(root, kids.slice(from, to + 1).map((x) => x.id), fresh);
    if (rnd(2)) nameBoundary(root, keys[0], 'name');
  }
  const { boxes, laid } = lay(root);
  for (const b of boxes) assert.equal(b.side, sides.get(b.id), `run ${run}: ${b.id} changed sides`);
  for (const b of boxes) for (const o of boxes) if (b !== o) assert.ok(b.x + b.w <= o.x || o.x + o.w <= b.x || b.y + b.h <= o.y + 1e-6 || o.y + o.h <= b.y + 1e-6, `run ${run}: ${b.id} on ${o.id}`);
  for (const f of laid.frames) {
    const under = (id: string): boolean => f.ids.some((top) => { const t = findTopic(root, top)!; return findTopic(t, id) !== null; });
    for (const b of boxes) {
      const over = f.pieces.some((p) => b.x < p.x + p.w && p.x < b.x + b.w && b.y < p.y + p.h - 1e-6 && p.y + 1e-6 < b.y + b.h);
      assert.equal(over, under(b.id), `run ${run}: ${f.ids.join()} and ${b.id}`);
    }
  }
}
