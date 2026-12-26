// What a press on a flowchart's drawing is on (docs/design/flowchart.md, M4). Reading the drawing itself needs a page: smoke/flowchart.mjs.
import assert from 'node:assert/strict';
import { type Drawn, drawnAt, sizeOf, wordsAt } from './drawn';

const along = (x: number, from: number, to: number) => Array.from({ length: (to - from) / 5 + 1 }, (_, i) => ({ x, y: from + i * 5 }));
const drawn: Drawn = {
  w: 200, h: 300,
  steps: new Map([['A', { x: 60, y: 10, w: 80, h: 40 }], ['B', { x: 60, y: 200, w: 80, h: 40 }]]),
  lines: new Map([
    ['AB', { d: '', points: along(90, 50, 200), words: { x: 75, y: 115, w: 30, h: 16 } }],
    ['BA', { d: '', points: along(100, 50, 200), words: null }],
  ]),
};
assert.deepEqual(drawnAt(drawn, { x: 100, y: 30 }), { step: 'A' });
assert.deepEqual(drawnAt(drawn, { x: 90, y: 49 }), { step: 'A' }, 'a step comes before the line that ends at it');
assert.deepEqual(drawnAt(drawn, { x: 101, y: 120 }), { line: 'AB' }, 'words come before a line that runs behind them');
assert.deepEqual(drawnAt(drawn, { x: 93, y: 80 }), { line: 'AB' }, 'the nearest of two lines');
assert.deepEqual(drawnAt(drawn, { x: 97, y: 80 }), { line: 'BA' });
assert.equal(drawnAt(drawn, { x: 120, y: 80 }), null, 'beside them all');
assert.deepEqual(wordsAt(drawn.lines.get('AB')!), { x: 75, y: 115, w: 30, h: 16 });
assert.deepEqual(wordsAt(drawn.lines.get('BA')!), { x: 100, y: 125, w: 0, h: 0 }, 'a line with no words: its middle');
const svg = (viewBox: string | null): Element => ({ getAttribute: () => viewBox }) as unknown as Element;
assert.deepEqual(sizeOf(svg('0 0 140 372')), { w: 140, h: 372 });
for (const odd of [null, '', '5 0 140 372', '0 0 0 10']) assert.equal(sizeOf(svg(odd)), null, `not as expected: ${odd}`);
console.log('flow/drawn: what a press is on ok');
