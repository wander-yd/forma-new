// How a step of a Pitch is laid out (src/space/pitchlayout.ts) and coloured (branchcolours.ts, coloursAmong).
// What the real page makes of it, against a full draw: smoke/pitch.mjs. Run with `npm test`.
import assert from 'node:assert/strict';
import { branchColours, coloursAmong } from './branchcolours';
import { PitchLayout } from './pitchlayout';
import type { RenderSurface } from './rendersurface';
import { type RawSheet, type RawTopic, attached, detachedOf } from '../xmind';

const N = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length > 0 ? { children: { attached: kids } } : {}) });
const board: RawTopic = { ...N('board', N('lane', N('card'))), formaKanban: { open: true } };
const root: RawTopic = {
  id: 'root', title: 'root',
  children: {
    attached: [N('a', N('a1', N('a11')), N('a2')), { ...N('b', N('b1'), N('b2'), N('b3')), boundaries: [{ id: 'k', range: '(0,1)', title: 'Two' }], summaries: [{ id: 's', range: '(2,2)', topicId: 'sum' }], children: { attached: [N('b1'), N('b2'), N('b3')], summary: [N('sum', N('under'))] } }, N('c', board), N('d')],
    detached: [
      { ...N('free', N('f1', N('f11')), N('f2')), position: { x: 900, y: 900 } },
      { id: 'frame', title: 'Frame', position: { x: -900, y: 900 }, formaFrame: { width: 400, height: 300 } },
      { ...N('in'), position: { x: -800, y: 1000 } },
    ],
  },
};

let measured: string[] = [], asked = 0, right: number | null = null;
const sheet = { id: 's', rootTopic: root } as RawSheet & { relationships?: unknown };
const s = {
  host: { doc: { sheets: [sheet] } },
  measuring: {
    titles: () => (text: string) => ({ w: 10 * text.length + 20, h: 30 }), note: () => ({ w: 100, h: 60, lines: [] }), tags: undefined,
    boundaryName: (text: string) => 8 * text.length, together: <T>(f: () => T): T => f(), fileGone: () => false,
  },
  notes: { prewarm: () => {} },
  objects: { panels: () => { asked++; return { right, measure: (t: RawTopic) => { if (t.id !== 'board') return undefined; measured.push(t.id); return { w: 700, h: 300 }; } }; } },
} as unknown as Pick<RenderSurface, 'host' | 'measuring' | 'notes' | 'objects'>;

/** [t] as a step has it: only [ids] of what is under it, the last ones folded. */
const only = (t: RawTopic, ids: string[], shut: Record<string, Partial<RawTopic>> = {}): RawTopic => {
  const part = (all: RawTopic[]): RawTopic[] => all.filter((k) => ids.includes(k.id)).map((k) => only(k, ids, shut));
  return { ...t, ...shut[t.id], children: { ...t.children, attached: part(attached(t)), detached: part(detachedOf(t)) } };
};

{
  const plan = new PitchLayout(s, root, root), whole = plan.lay(root);
  const size = (id: string, laid = whole): string => { const b = laid.boxes.find((x) => x.id === id)!; return `${b.w} ${b.h}`; };
  assert.equal(size('board'), '700 300', 'a board is as large as it is on the map');
  const shut = plan.lay(only(root, ['c', 'board'], { board: { formaKanban: { open: false }, branch: 'folded' } }));
  assert.notEqual(size('board', shut), '700 300', 'on the branch above it, it is only its Node');
  plan.lay(only(root, ['c', 'board', 'lane', 'card']));
  assert.deepEqual([asked, measured.length], [1, 1], 'what a board measures is asked for once for all the steps');

  // What is round the shown things, and how large it is all together.
  const names = (ids: string[]): string[] => plan.frames(whole, new Set(ids)).frames.map((f) => f.key).sort();
  assert.equal(names(['b', 'b1']).length, 0, 'a boundary with only one of its two Nodes is not drawn');
  assert.equal(names(['b', 'b1', 'b2']).length, 1, 'with both it is');
  assert.deepEqual(names(['frame', 'in']), ['frame'], 'a frame that is shown');
  assert.deepEqual(names(['in']), [], 'and one that is not');
  const at = (id: string): { x: number; y: number; w: number; h: number } => whole.boxes.find((b) => b.id === id)!;
  assert.deepEqual(plan.extent(whole, new Set(['a2'])), { x: at('a2').x, y: at('a2').y, w: at('a2').w, h: at('a2').h });
  const two = plan.extent(whole, new Set(['b1', 'b2']))!;
  assert.ok(two.x < at('b1').x && two.h > at('b1').h + at('b2').h, 'the boundary round them counts');
  assert.equal(plan.extent(whole, new Set(['nothing'])), null);
  assert.deepEqual([PitchLayout.area(whole, 'frame')!.w, PitchLayout.area(whole, 'frame')!.h], [400, 300], 'a frame has the size it was given');
  const tree = PitchLayout.area(whole, 'free')!;
  assert.ok(tree.w > at('free').w, 'a tree with everything under it');
}

{
  // A step has no more of a folded frame than its bar: how many things are in it is told by the whole map.
  const shut = JSON.parse(JSON.stringify(root)) as RawTopic, frame = detachedOf(shut).find((t) => t.id === 'frame')!;
  frame.formaFrame = { width: 400, height: 300, folded: ['in'] };
  const plan = new PitchLayout(s, shut, shut), count = (view: RawTopic, ids: string[]): number | undefined => plan.frames(plan.lay(view), new Set(ids)).frames.find((f) => f.key === 'frame')!.folded;
  assert.deepEqual([count(shut, ['frame']), count(only(shut, ['frame']), ['frame'])], [1, 1]);
}

{
  // Hide Done: a main branch that stays keeps its side (HideResult.right), in the first step too.
  right = 2;
  const tree = only(root, ['b', 'c', 'd']), sides = (p: PitchLayout): string => p.all.boxes.filter((b) => b.depth === 1 && !b.floating && !b.sum).map((b) => `${b.id} ${b.side}`).join(', ');
  const less = new PitchLayout(s, root, tree, { right: (n) => (n === null ? null : n - 1), grey: new Set(['b']) });
  assert.equal(sides(new PitchLayout(s, root, root)), 'a 1, b 1, c -1, d -1');
  assert.equal(sides(less), 'b 1, c -1, d -1');
  // What the tab shows grey is grey in every step.
  const grey = (view: RawTopic): string[] => less.lay(view).boxes.filter((b) => b.dim).map((b) => b.id);
  assert.deepEqual([grey(tree), grey(only(tree, ['b', 'b1'])), grey(only(tree, ['c']))], [['b'], ['b'], []]);
  right = null;
}

{
  // A line between two things of the step is part of what has to be in sight, a bend pulled far out too; a line to
  // something else is not there, and a box shown in parts is measured alone.
  const plan = new PitchLayout(s, root, root), ids = new Set(['a', 'a1', 'a2']), bare = plan.extent(plan.all, ids)!;
  sheet.relationships = [{ id: 'r', end1Id: 'a1', end2Id: 'a2', title: 'far', formaLine: { bend: { x: 0, y: -900 } } }, { id: 'q', end1Id: 'a1', end2Id: 'd', formaLine: { bend: { x: 0, y: 5000 } } }];
  const bent = plan.extent(plan.all, ids)!;
  assert.ok(bent.y < bare.y - 300 && bent.h < 2000, `the bend counts (${JSON.stringify([bare, bent])})`);
  assert.deepEqual(plan.extent(plan.all, ids, false), bare);
  delete sheet.relationships;
}

{
  // Every Node of a step has the colour it has on the map, also where the step has only one of the branches.
  const boxes = new PitchLayout(s, root, root).lay(root).boxes, byId = new Map(boxes.map((b) => [b.id, b]));
  const map = branchColours({ root, boxes, laidOut: boxes, byId } as unknown as Parameters<typeof branchColours>[0]), step = coloursAmong(root);
  let n = 0;
  for (const b of boxes) { if (b.id === 'root' || b.id === 'frame') continue; n++; assert.equal(step(b.id), map(b), `the colour of ${b.id}`); }
  assert.ok(n > 12 && new Set(boxes.map((b) => step(b.id))).size >= 4);
  // Hide Done took the first branch away: counted without it; with one branch looked at alone, with it.
  const less = only(root, ['b', 'b1', 'c', 'free', 'f1']);
  assert.deepEqual(['b', 'c', 'b1'].map(coloursAmong(less)), ['a', 'b', 'a'].map(step));
  assert.deepEqual(['b', 'c', 'b1', 'free', 'f1'].map(coloursAmong(less, root)), ['b', 'c', 'b1', 'free', 'f1'].map(step));
}
console.log('space/pitchlayout.test.ts: ok');
