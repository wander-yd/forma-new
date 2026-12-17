// The grey outline of a board or Sprint box zoomed far out (src/space/ghost.ts, G3 of docs/design/grey-boards.md): how a
// shape read from the page is kept (relative, rounded, clipped, small), read back from storage, and placed on the map.
// Reading it from a real page is smoke/grey-boards.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { GHOST_MAX, GhostMaker, asGhost, neutral, placeGhost, type Ghost } from './ghost';

// ---------------------------------------------------------------- making one
{
  const m = new GhostMaker(300, 200);
  m.fill({ x: 10.26, y: 20.74, w: 80, h: 60 });
  m.card({ x: 14, y: 24, w: 72, h: 30 });
  m.bar({ x: 20, y: 30, w: 50, h: 8 });
  m.edge({ x: 0, y: 40, w: 300, h: 1 }, null);
  m.edge({ x: 14, y: 24, w: 4, h: 30 }, 'rgb(224, 90, 71)');
  m.dot(30, 12, 9, 'rgb(228, 162, 75)');
  m.dot(60, 12, 9, 'rgb(228, 162, 75)');
  const g = m.done()!;
  assert.deepEqual(g.fills, [10.5, 20.5, 80, 60], 'positions and sizes are kept to half a pixel');
  assert.deepEqual(g.cards, [14, 24, 72, 30]);
  assert.deepEqual(g.bars, [20, 30, 50, 8]);
  assert.deepEqual(g.edges, [0, 40, 300, 1, -1, 14, 24, 4, 30, 0], 'a line in the theme\'s line colour is -1, a coloured one names its colour');
  assert.deepEqual(g.dots, [30, 12, 9, 1, 60, 12, 9, 1], 'the same colour is named once');
  assert.deepEqual(g.colours, ['rgb(224, 90, 71)', 'rgb(228, 162, 75)']);
}
{
  // Clipped to the box; what is left of nothing is not kept.
  const m = new GhostMaker(100, 50);
  m.card({ x: 90, y: 40, w: 30, h: 30 });
  m.bar({ x: -20, y: 10, w: 30, h: 8 });
  m.fill({ x: 200, y: 10, w: 30, h: 8 });
  m.bar({ x: 10, y: 10, w: 0, h: 8 });
  m.dot(150, 10, 9, 'rgb(1, 2, 3)');
  const g = m.done()!;
  assert.deepEqual(g.cards, [90, 40, 10, 10], 'a card past the edge is cut at the edge');
  assert.deepEqual(g.bars, [0, 10, 10, 8], 'a bar starting before the box is cut too');
  assert.deepEqual([g.fills, g.dots, g.colours], [[], [], []], 'outside the box or empty: nothing');
}
{
  // Too much to keep (a huge board): no ghost, so the box is drawn as itself.
  const m = new GhostMaker(10000, 10000);
  for (let i = 0; i < GHOST_MAX / 4 + 1; i++) m.bar({ x: 1, y: i, w: 5, h: 1 });
  assert.equal(m.done(), null);
}

// ---------------------------------------------------------------- the theme's grey or a colour of its own
{
  assert.equal(neutral('rgb(146, 155, 169)'), true, 'the backlog grey-blue is grey');
  assert.equal(neutral('rgba(0, 0, 0, 0.1)'), true);
  assert.equal(neutral('rgb(224, 224, 224)'), true);
  assert.equal(neutral('rgb(224, 90, 71)'), false, 'a branch colour is a colour');
  assert.equal(neutral('rgb(74, 168, 135)'), false, 'the Done green is a colour');
  assert.equal(neutral('rgba(0, 0, 0, 0)'), true, 'transparent');
  assert.equal(neutral('transparent'), true);
  assert.equal(neutral('color(srgb 0.9 0.3 0.2)'), false, 'a colour written another way is kept as it is');
}

// ---------------------------------------------------------------- read back from storage
{
  const good: Ghost = { fills: [0, 0, 10, 10], cards: [], edges: [0, 0, 5, 1, -1], dots: [1, 1, 9, 0], bars: [], colours: ['#e4a24b'] };
  assert.deepEqual(asGhost(JSON.parse(JSON.stringify(good))), good, 'a ghost survives storage');
  for (const [what, bad] of [
    ['not an object', 3], ['null', null], ['a list missing', { ...good, bars: undefined }],
    ['a list not of whole groups', { ...good, fills: [0, 0, 10] }], ['an edge without its colour', { ...good, edges: [0, 0, 5, 1] }],
    ['a word in a list', { ...good, cards: [0, 0, 'x', 1] }], ['not a number', { ...good, fills: [0, 0, NaN, 1] }],
    ['a colour that is not named', { ...good, dots: [1, 1, 9, 3] }], ['a colour that is not text', { ...good, colours: [3] }],
    ['too big', { ...good, bars: new Array(GHOST_MAX + 4).fill(1) }],
  ] as [string, unknown][]) assert.equal(asGhost(bad), null, `${what}: no ghost`);
}

// ---------------------------------------------------------------- placed on the map
{
  const g: Ghost = { fills: [1, 2, 3, 4], cards: [5, 6, 7, 8], edges: [0, 10, 20, 1, -1, 0, 0, 3, 9, 0], dots: [10, 10, 8, 0], bars: [2, 2, 6, 2], colours: ['#e05a47'] };
  const p = placeGhost(g, { x: 100, y: 200 });
  assert.deepEqual(p.fills, [{ x: 101, y: 202, w: 3, h: 4 }]);
  assert.deepEqual(p.cards, [{ x: 105, y: 206, w: 7, h: 8 }]);
  assert.deepEqual(p.bars, [{ x: 102, y: 202, w: 6, h: 2 }]);
  assert.deepEqual(p.edges, [{ rect: { x: 100, y: 210, w: 20, h: 1 }, colour: null }, { rect: { x: 100, y: 200, w: 3, h: 9 }, colour: '#e05a47' }]);
  assert.deepEqual(p.dots, [{ x: 110, y: 210, r: 4, colour: '#e05a47' }]);
}
