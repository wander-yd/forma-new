// How a step of a Pitch is laid out (src/space/pitchlayout.ts) and coloured (branchcolours.ts, coloursAmong).
// What the real page makes of it, against a full draw: smoke/pitch.mjs. Run with `npm test`.
import assert from 'node:assert/strict';
import { branchColours, coloursAmong } from './branchcolours';
import { PitchLayout } from './pitchlayout';
import type { RenderSurface } from './rendersurface';
import { type RawTopic, attached, detachedOf } from '../xmind';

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

let measured: string[] = [], asked = 0;
const s = {
  measuring: {
    titles: () => (text: string) => ({ w: 10 * text.length + 20, h: 30 }), note: () => ({ w: 100, h: 60, lines: [] }), tags: undefined,
    boundaryName: (text: string) => 8 * text.length, together: <T>(f: () => T): T => f(), fileGone: () => false,
  },
  notes: { prewarm: () => {} },
  objects: { panels: () => { asked++; return { right: null, measure: (t: RawTopic) => { if (t.id !== 'board') return undefined; measured.push(t.id); return { w: 700, h: 300 }; } }; } },
} as unknown as Pick<RenderSurface, 'measuring' | 'notes' | 'objects'>;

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
  // Every Node of a step has the colour it has on the map, also where the step has only one of the branches.
  const boxes = new PitchLayout(s, root, root).lay(root).boxes, byId = new Map(boxes.map((b) => [b.id, b]));
  const map = branchColours({ root, boxes, laidOut: boxes, byId } as unknown as Parameters<typeof branchColours>[0]), step = coloursAmong(root);
  let n = 0;
  for (const b of boxes) { if (b.id === 'root' || b.id === 'frame') continue; n++; assert.equal(step(b.id), map(b), `the colour of ${b.id}`); }
  assert.ok(n > 12 && new Set(boxes.map((b) => step(b.id))).size >= 4);
}
console.log('space/pitchlayout.test.ts: ok');
