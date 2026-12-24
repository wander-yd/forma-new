// Where a summary is drawn (docs/design/boundary-summary.md §4, B3): its bracket beside what it is about, its Node past
// that, in the middle, with room for both. What the file says is in src/summary.test.ts.
import assert from 'node:assert/strict';
import { type RawTopic, attached, findTopic } from './xmind';
import { type Box, V_GAP, layoutTree } from './layout';
import { FRAME, type FramesLaid, SUM, frameHit, frameSpecs, framesAt, framesIn, handlesOf, pulledTo } from './treeframes';
import { addBoundaries, addSummaries, nameBoundary, roundsOf } from './spans';

const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
const right = (t: RawTopic): RawTopic => ({ ...t, structureClass: 'org.xmind.ui.logic.right' });
const measure = (text: string, depth: number): { w: number; h: number } => ({ w: 20 + text.length * 7, h: text.startsWith('tall') ? 150 : depth === 0 ? 40 : 20 });
const widthOf = (s: string): number => s.length * 7;
let n = 0;
const fresh = (): string => `f${++n}`;
const lay = (root: RawTopic, shown = root): { boxes: Box[]; laid: FramesLaid; at: (id: string) => Box } => {
  const specs = frameSpecs(root, widthOf);
  const boxes = layoutTree(shown, measure, undefined, undefined, undefined, specs);
  return { boxes, laid: framesIn(specs, boxes), at: (id) => boxes.find((b) => b.id === id)! };
};
/** A summary about [ids], its Node renamed [id]. */
function sum(root: RawTopic, ids: string[], id: string, title = id): void {
  const [made] = addSummaries(root, ids, title, fresh);
  const b = roundsOf(root).find((x) => x.topic?.id === made)!;
  b.entry.topicId = b.topic!.id = id;
}

// ---- one beside two Nodes: past the longest thing under them, in the middle of their height; nothing else moves
{
  const root = right(node('r', node('a', node('x'), node('longer')), node('b'), node('c')));
  const bare = lay(root).boxes;
  sum(root, ['a', 'b'], 's');
  findTopic(root, 's')!.children = { attached: [node('s1')] };
  const { boxes, laid, at } = lay(root);
  assert.deepEqual(boxes.filter((b) => b.id[0] !== 's').map((b) => [b.id, b.x, b.y]), bare.map((b) => [b.id, b.x, b.y]));
  const s = at('s'), end = at('longer').x + at('longer').w;
  assert.deepEqual([s.x, s.y + s.h / 2], [end + SUM.gap + SUM.w + SUM.stem, (at('x').y + at('b').y + at('b').h) / 2]);
  assert.deepEqual([s.depth, s.parentId, s.sum, at('s1').depth, at('s1').parentId], [1, null, { key: laid.frames[0].key, of: 'r', ids: ['a', 'b'] }, 2, 's']);
  assert.deepEqual(laid.frames[0].pieces[0].bracket, { x: end + SUM.gap, to: s.x, y: s.y + s.h / 2 });
  // Folded above it: gone. One of its Nodes hidden: still there, beside the other.
  assert.equal(lay(root, { ...root, branch: 'folded' }).boxes.length, 1);
  const some = lay(root, { ...root, children: { ...root.children, attached: attached(root).slice(1) } });
  assert.deepEqual([some.laid.frames[0].pieces[0].ids, some.at('s').y], [['b'], some.at('b').y]);
  assert.equal(lay(root, { ...root, children: { ...root.children, attached: attached(root).slice(2) } }).at('s'), undefined, 'none of them in sight');
  assert.equal(frameSpecs(root, widthOf, null, 'a').size, 0, 'the Node looked at alone');
}

// ---- one that is taller makes room above and below
{
  const root = right(node('r', node('a'), node('b'), node('c')));
  sum(root, ['b'], 's', 'tall');
  const { at } = lay(root);
  assert.ok(at('s').y >= at('a').y + at('a').h + V_GAP - 1e-6);
  assert.ok(at('c').y >= at('s').y + at('s').h + V_GAP - 1e-6);
  assert.equal(at('b').y + at('b').h / 2, at('s').y + at('s').h / 2);
}

// ---- with a boundary: round the same Nodes the bracket is outside it, round more the boundary holds the summary's Node
{
  const root = right(node('r', node('a'), node('b'), node('c')));
  const [same] = addBoundaries(root, ['a', 'b'], fresh);
  sum(root, ['a', 'b'], 's');
  const one = lay(root), frame = one.laid.frames.find((f) => f.key === same)!.pieces[0];
  assert.equal(one.laid.frames.find((f) => f.sum)!.pieces[0].bracket!.x, frame.x + frame.w + SUM.gap);
  const [all] = addBoundaries(root, ['a', 'b', 'c'], fresh);
  const two = lay(root), round = two.laid.frames.find((f) => f.key === all)!.pieces[0], s = two.at('s');
  assert.equal(round.x + round.w, s.x + s.w + FRAME.padX);
}

// ---- on the left it is mirrored; about Nodes on both sides, its Node is on the right and the left has a bracket
{
  const root = node('r', ...'abcdef'.split('').map((id) => node(id)));
  const sides = new Map(lay(root).boxes.map((b) => [b.id, b.side]));
  assert.deepEqual([sides.get('c'), sides.get('d')], [1, -1]);
  sum(root, ['e', 'f'], 's');
  const { at, laid } = lay(root);
  assert.equal(at('s').side, -1);
  assert.equal(at('s').x + at('s').w, Math.min(at('e').x, at('f').x) - SUM.gap - SUM.w - SUM.stem);
  assert.deepEqual(handlesOf(laid.frames[0], lay(root).boxes).map((h) => [h.end, h.top]), [['from', false], ['to', true]]);
  sum(root, ['c', 'd'], 't');
  const both = lay(root), pieces = both.laid.frames.find((f) => f.sum!.id === 't')!.pieces;
  assert.deepEqual([both.at('t').side, pieces.map((p) => [p.side, p.ids.join(), p.bracket!.to !== null])], [1, [[1, 'c', true], [-1, 'd', false]]]);
  // On both sides of a floating Node too.
  const free = node('z', node('p'), node('q'));
  Object.assign(free, { position: { x: 500, y: 0 } });
  const top: RawTopic = { ...node('r'), children: { detached: [free] } };
  sum(top, ['p', 'q'], 's');
  assert.equal(lay(top).at('s').x, lay(top).at('p').x + 27 + SUM.gap + SUM.w + SUM.stem);
}

// ---- touched and pulled: the bracket only, and its ends once it is selected
{
  const root = right(node('r', node('a'), node('b'), node('c'), node('d')));
  sum(root, ['b', 'c'], 's');
  const { boxes, laid, at } = lay(root), f = laid.frames[0], p = f.pieces[0], x = p.bracket!.x;
  const hit = (px: number, py: number, sel = false, by = 5, least = 0): string => {
    const h = frameHit(laid.frames, boxes, { x: px, y: py }, sel ? f.key : null, by, least);
    return h ? `${h.part}${h.handle ? ` ${h.handle.end}` : ''}` : 'none';
  };
  assert.equal(hit(x + 6, p.y + 20), 'edge');
  assert.equal(hit(at('b').x + 5, p.y - 1), 'none', 'above its Nodes nothing is drawn');
  assert.equal(hit(x + 6, p.y), 'edge', 'no end to pull before it is selected');
  assert.equal(hit(x + 6, p.y, true), 'handle from');
  assert.equal(hit(x + 6, p.y + p.h + 15, true, 14, 44), 'handle to', 'a finger');
  assert.deepEqual([...framesAt(laid.frames, 'r', { x: at('c').x + 5, y: at('c').y + 5 })], [f.key]);
  const [from, to] = handlesOf(f, boxes);
  assert.equal(pulledTo(f, to, 999, boxes, laid.reach).id, 'd');
  assert.equal(pulledTo(f, from, -999, boxes, laid.reach).id, 'a');
}

// ---- random maps with boundaries and summaries: nothing is on anything else, and no branch changes sides
let seed = 11;
const rnd = (k: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
let seen = 0;
for (let run = 0; run < 600; run++) {
  let c = 0;
  const grow = (depth: number): RawTopic => node(`n${c++}`, ...(depth > 2 ? [] : Array.from({ length: rnd(depth === 0 ? 7 : 4) }, () => grow(depth + 1))));
  const top = grow(0), root = run % 3 === 0 ? top : run % 3 === 1 ? right(top) : { ...node('r'), children: { detached: [{ ...top, position: { x: 9000, y: 0 }, ...(rnd(2) ? { growSide: 'left' } : {}) }] } };
  const all: RawTopic[] = [];
  const walk = (t: RawTopic): void => { all.push(t); attached(t).forEach(walk); };
  walk(top);
  for (const t of all) if (rnd(6) === 0) t.title = `tall ${t.id}`;
  const sides = new Map(lay(root).boxes.map((b) => [b.id, b.side]));
  for (let k = rnd(7); k >= 0; k--) {
    const t = all[rnd(all.length)], kids = attached(t);
    if (kids.length === 0) continue;
    const from = rnd(kids.length), ids = kids.slice(from, from + 1 + rnd(kids.length - from)).map((x) => x.id);
    if (rnd(3) === 0) { const [key] = addBoundaries(root, ids, fresh); if (rnd(2)) nameBoundary(root, key, 'name'); }
    else for (const id of addSummaries(root, ids, rnd(4) ? 'sum' : 'tall sum', fresh)) if (rnd(3) === 0) findTopic(root, id)!.children = { attached: [node(`m${c++}`, node(`m${c++}`)), node(`m${c++}`)] };
  }
  const { boxes, laid, at } = lay(root);
  for (const b of boxes) if (sides.has(b.id)) assert.equal(b.side, sides.get(b.id), `run ${run}: ${b.id} changed sides`);
  for (const b of boxes) for (const o of boxes) if (b !== o) assert.ok(b.x + b.w <= o.x || o.x + o.w <= b.x || b.y + b.h <= o.y + 1e-6 || o.y + o.h <= b.y + 1e-6, `run ${run}: ${b.id} on ${o.id}`);
  for (const f of laid.frames) {
    const parent = findTopic(root, f.parent ?? '')!;
    // What is in it: its Nodes, and the Nodes of the summaries about some of them (all of a boundary's too when the summary is about fewer).
    const tops = [...f.ids, ...roundsOf(root).filter((b) => b.topic && b.t === parent && b.ids.length < f.ids.length && b.ids.every((id) => f.ids.includes(id))).map((b) => b.topic!.id)];
    const under = (id: string): boolean => tops.some((x) => findTopic(findTopic(root, x)!, id) !== null);
    for (const p of f.pieces) {
      const on = (b: Box): boolean => b.x < p.x + p.w && p.x < b.x + b.w && b.y < p.y + p.h - 1e-6 && p.y + 1e-6 < b.y + b.h;
      if (!f.sum) { for (const b of boxes) if (b.side === p.side) assert.equal(on(b), under(b.id) && p.ids.some((id) => at(id).side === b.side), `run ${run}: ${f.ids.join()} and ${b.id}`); continue; }
      seen++;
      const { x, to, y } = p.bracket!, s = to === null ? null : at(f.sum.id);
      for (const b of boxes) assert.ok(b.x + b.w <= Math.min(x, x + p.side * SUM.w) || b.x >= Math.max(x, x + p.side * SUM.w) || b.y >= p.y + p.h - 1e-6 || b.y + b.h <= p.y + 1e-6, `run ${run}: ${b.id} on the bracket of ${f.ids.join()}`);
      if (s) assert.ok(Math.abs(s.y + s.h / 2 - y) < 1e-6 && (s.x - x) * p.side > 0, `run ${run}: ${s.id} is in the middle, past its bracket`);
      else assert.ok(p.side < 0 && at(f.sum.id)?.side === 1);
    }
  }
}
assert.ok(seen > 500, `${seen} summaries drawn`);
console.log('ok - summaries: laid out, with their brackets');
