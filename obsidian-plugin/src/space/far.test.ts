// The simpler look zoomed far out (src/space/far.ts, V4c): when words become bars, which Nodes the canvas paints, the
// bars' shapes and what one paint draws. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Box } from '../layout';
import { BAR_IN, BAR_OUT, anyBars, barsOf, curveOf, farItems, farScene, kindOf, lookFor, onCanvas, sameLook } from './far';
import { font } from './font';
import { FOLD_DISTANCE } from '../fold';
import type { Ghost } from './ghost';

const box = (over: Partial<Box> & { id: string }): Box => ({
  title: over.id, depth: 2, x: 0, y: 0, w: 100, h: 25, parentId: null, folded: false, hiddenChildren: 0, foldable: false,
  lines: [over.id], side: 1, ...over,
});

// ---------------------------------------------------------------- when words become bars
{
  // 4.5 px: an ordinary Node (13 px) below about 35 %, a main branch (16 px) below about 28 %, the central Node (22 px) below about 20 %.
  assert.deepEqual(lookFor(1, null), [false, false, false], 'at 100 % every word is read');
  assert.deepEqual(lookFor(0.5, null), [false, false, false], 'at 50 % too (owner chose A, not bars from 50 %)');
  assert.deepEqual(lookFor(0.34, null), [false, false, true], 'at 34 % ordinary Nodes are bars');
  assert.deepEqual(lookFor(0.27, null), [false, true, true], 'at 27 % the main branches too');
  assert.deepEqual(lookFor(0.19, null), [true, true, true], 'at 19 % the central Node too');
  for (const k of [0, 1, 2] as const) {
    const edge = BAR_IN / font(k).size;
    assert.equal(lookFor(edge * 1.001, null)[k], false, `kind ${k}: just above ${BAR_IN} px the words are read`);
    assert.equal(lookFor(edge * 0.999, null)[k], true, `kind ${k}: just below ${BAR_IN} px they are bars`);
  }
  // Coming back: bars stay until the words would be BAR_OUT px, so a zoom near the edge does not flip back and forth.
  const far = lookFor(0.3, null);
  const between = (BAR_IN + BAR_OUT) / 2 / font(2).size;
  assert.equal(lookFor(between, far)[2], true, 'zooming in, bars stay until the words are clearly readable');
  assert.equal(lookFor(between, lookFor(1, null))[2], false, 'zooming out, words stay until they are clearly too small');
  assert.equal(lookFor(BAR_OUT / font(2).size * 1.01, far)[2], false, 'past BAR_OUT the words come back');
  assert.ok(sameLook(lookFor(0.3, null), lookFor(0.31, null)) && !sameLook(lookFor(0.3, null), lookFor(1, null)) && sameLook(null, null) && !sameLook(null, far));
  assert.ok(anyBars(far) && !anyBars(lookFor(1, null)) && !anyBars(null));
  assert.deepEqual([kindOf(0), kindOf(1), kindOf(2), kindOf(7)], [0, 1, 2, 2]);
}

// ---------------------------------------------------------------- which boxes the canvas paints
{
  const far = lookFor(0.1, null), mid = lookFor(0.3, null);
  const none = (): boolean => false;
  assert.equal(onCanvas(box({ id: 'a' }), far, new Set(), none), true, 'a plain Node, its words too small: painted');
  assert.equal(onCanvas(box({ id: 'a', dim: true }), far, new Set(), none), false, 'greyed by Hide Done: SVG, so it stays greyed far out');
  assert.equal(onCanvas(box({ id: 'a' }), null, new Set(), none), false, 'no look (the view has no size): everything is SVG');
  assert.equal(onCanvas(box({ id: 'a' }), lookFor(1, null), new Set(), none), false, 'words readable: SVG, as before');
  assert.equal(onCanvas(box({ id: 'm', depth: 1 }), mid, new Set(), none), false, 'a main branch whose words are still readable stays SVG');
  assert.equal(onCanvas(box({ id: 'a' }), far, new Set(['a']), none), false, 'in use (selected, typed in, dragged): SVG, fully drawn');
  for (const [what, over] of [
    ['a panel (board, Sprint box)', { panel: true }], ['a picture Node', { leaf: true }], ['a note box', { noteLines: ['x'], noteText: 'x' }],
    ['a table title', { tableTitle: true }], ['a title with a picture or a file', { rich: { w: 1, h: 1, files: true } }],
  ] as [string, Partial<Box>][]) assert.equal(onCanvas(box({ id: 'a', ...over }), far, new Set(), none), false, `${what} keeps its own drawing`);
  assert.equal(onCanvas(box({ id: 'a', rich: { w: 1, h: 1 } }), far, new Set(), none), true, 'a title with only formatted words: painted');
  assert.equal(onCanvas(box({ id: 'a' }), far, new Set(), () => true), false, 'what a space object draws keeps its own drawing');
}

// ---------------------------------------------------------------- the bars
{
  const width = (_d: number, line: string): number => line.length * 7;
  const f = font(2);
  const b = box({ id: 'a', x: 10, y: 20, w: 200, h: 60, lines: ['hello', '', 'a very long line indeed that is cut'] });
  const bars = barsOf(b, width);
  assert.equal(bars.length, 2, 'one bar per line with words (an empty line has none)');
  assert.deepEqual(bars[0], { x: 10 + f.padX, y: 20 + f.padY + f.size * 0.25, w: 35, h: f.size * 0.7 }, 'as long as the words, in the middle of the line');
  assert.equal(bars[1].y, 20 + f.padY + f.size * 1.3 * 2 + f.size * 0.25, 'the third line is two lines down');
  assert.equal(bars[1].w, 200 - 2 * f.padX, 'never past the box');
  assert.ok(bars[0].y + bars[0].h < bars[0].y + f.size * 1.3, 'two lines show as two bars with a gap');
  // Formatted: its lines are not wrapped (the browser does that), so a line longer than the words' width has a bar for each row.
  const rich = box({ id: 's', lines: ['x'.repeat(25), 'ab'], rich: { w: 100, h: 3 * f.size * 1.3 } });
  assert.deepEqual(barsOf(rich, width).map((r) => [Math.round((r.y - f.padY - f.size * 0.25) / (f.size * 1.3)), r.w]), [[0, 100], [1, 75], [2, 14]]);
  assert.equal(barsOf(box({ id: 's', lines: ['x'.repeat(60)], rich: { w: 100, h: 2 * f.size * 1.3 } }), width).length, 2, 'never more rows than it has');
  const root = font(0);
  assert.equal(barsOf(box({ id: 'r', depth: 0, w: 300, lines: ['Central'] }), width)[0].h, root.size * 0.7, 'the central Node by its own size');
}

// ---------------------------------------------------------------- one paint
{
  const r = box({ id: 'r', depth: 0, x: -50, y: -15, w: 100, h: 30 });
  const m = box({ id: 'm', depth: 1, x: 100, y: -12, w: 80, h: 24, parentId: 'r' });
  const a = box({ id: 'a', x: 250, y: -40, w: 60, h: 20, parentId: 'm', tags: { chips: [{ name: 'home', text: 'home', x: 6, w: 30 }, { name: null, text: '+2', x: 40, w: 14 }], y: 18, h: 16 } });
  const far = box({ id: 'far', x: 9000, y: 9000, w: 60, h: 20, floating: true });
  const sel = box({ id: 'sel', x: 250, y: 40, w: 60, h: 20, parentId: 'm' });
  const boxes = [r, m, a, far, sel];
  const colour = (b: Box): string => (b.id === 'r' ? '#000' : '#f00');
  const items = farItems(boxes, new Set(['r', 'm', 'a', 'far']), colour, (_d, l) => l.length * 5, FOLD_DISTANCE);
  assert.deepEqual(items.map((x) => x.rect.x), [-50, 100, 250, 9000], 'one item per painted box, in the order of the layout');
  const scene = farScene(items, { x: -100, y: -100, w: 500, h: 300 });
  assert.deepEqual(scene.roots, [{ x: -50, y: -15, w: 100, h: 30 }], 'the central Node is a dark box');
  assert.deepEqual(scene.branches, [{ colour: '#f00', rect: { x: 100, y: -12, w: 80, h: 24 } }], 'a main branch is a box in its colour');
  assert.equal(scene.rootBars.length, 1, 'the central Node\'s words are light bars');
  assert.equal(scene.bars.length, 2, 'the main branch\'s and the Node\'s words are grey bars; the Node off screen has none');
  const thin = scene.strokes.get('#f00|1.5')!, thick = scene.strokes.get('#f00|2.5')!;
  assert.deepEqual(thick.curves, [curveOf(m, r, FOLD_DISTANCE)], 'the main branch\'s line is thick');
  assert.deepEqual(thin.curves, [curveOf(a, m, FOLD_DISTANCE)], 'the Node\'s line; not the selected Node\'s (it is SVG)');
  assert.deepEqual(thin.segs, [{ x: 250, y: -20, w: 60, h: 0 }], 'a Node below the main branches stands on its underline');
  assert.deepEqual(scene.tags.map((t) => t.rect), [{ x: 256, y: -22, w: 30, h: 16 }, { x: 290, y: -22, w: 14, h: 16 }], 'tag chips are pills without words');
  assert.deepEqual(farItems(boxes, new Set(), colour, () => 0, FOLD_DISTANCE), [], 'nothing on the canvas: no items');
  // The line drawn on the canvas is the one render.ts draws: from the parent's edge, along to the folding point, then a curve.
  const c = curveOf(a, m, FOLD_DISTANCE);
  assert.deepEqual([c.x1, c.y1, c.fx, c.x2, c.y2], [180, 0, 180 + FOLD_DISTANCE, 250, -30]);
  const left = curveOf({ ...a, x: -300, side: -1 }, r, FOLD_DISTANCE);
  assert.deepEqual([left.x1, left.fx, left.x2], [-50, -50, -240], 'from the central Node no folding point; on the left from its left edge');
}
// ---------------------------------------------------------------- boards and Sprint boxes (G3, docs/design/grey-boards.md)
{
  // A panel goes grey with the ordinary Nodes (its cards' words are 13 px like theirs), when its grey outline is known.
  const panel = box({ id: 'p', depth: 1, panel: true });
  const none = (): boolean => false, known = (): boolean => true;
  const mid = lookFor(0.3, null);
  assert.deepEqual([mid[1], mid[2]], [false, true], '(at 30 % a main branch keeps its words, the rest are bars)');
  assert.equal(onCanvas(panel, mid, new Set(), known, known), true, 'a board whose cards cannot be read is painted grey, even as a main branch');
  assert.equal(onCanvas(panel, mid, new Set(), known, none), false, 'with no grey outline known it is drawn as itself');
  assert.equal(onCanvas(panel, lookFor(0.5, null), new Set(), known, known), false, 'cards readable: the board itself');
  assert.equal(onCanvas(panel, mid, new Set(['p']), known, known), false, 'in use (selected, a card selected, typed in, dragged): the board itself');
  assert.equal(onCanvas(box({ id: 'n', noteLines: ['x'], noteText: 'x' }), mid, new Set(), known, known), false, 'a note box is not a panel: never grey');

  const ghost: Ghost = { fills: [10, 40, 80, 60], cards: [14, 44, 72, 20], edges: [0, 30, 300, 1, -1], dots: [20, 35, 9, 0], bars: [16, 50, 40, 6], colours: ['#e4a24b'] };
  const r = box({ id: 'r', depth: 0, x: -50, y: -15, w: 100, h: 30 });
  const p = { ...panel, x: 100, y: -100, w: 300, h: 200, parentId: 'r' };
  const items = farItems([r, p], new Set(['p']), () => '#f00', () => 0, FOLD_DISTANCE, (b) => (b.id === 'p' ? ghost : null));
  assert.ok(items[0].line, 'its line from the parent is painted with it');
  const scene = farScene(items, { x: -100, y: -200, w: 600, h: 400 });
  assert.deepEqual(scene.branches, [], 'a board at depth 1 is not a main branch box');
  assert.equal(scene.panels.length, 1);
  const g = scene.panels[0];
  assert.deepEqual([g.colour, g.rect], ['#f00', { x: 100, y: -100, w: 300, h: 200 }], 'its frame in its branch colour, the box\'s size');
  assert.deepEqual(g.ghost.cards, [{ x: 114, y: -56, w: 72, h: 20 }], 'every card in its place');
  assert.deepEqual(g.ghost.dots, [{ x: 120, y: -65, r: 4.5, colour: '#e4a24b' }], 'the coloured dots');
  assert.deepEqual(scene.bars, [{ x: 116, y: -50, w: 40, h: 6 }], 'its words are grey bars with the others');
  assert.equal(farScene(items, { x: 1000, y: 1000, w: 10, h: 10 }).panels.length, 0, 'off screen: not painted');
}
console.log('space far ok');
