// Day Planner Square view (src/planner/square.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { SQ_SIZE, bandDot, cells, renderSquare, squareButtons, squareConnected, squareHitTest } from './square';
import { CLOCK_MODES } from './clock';
import { emptyDay, parseTemplate, setCheckpoint, setLabel, setRange } from './model';

const C = SQ_SIZE / 2;
const mid = (c: { x: number; y: number; w: number; h: number }): [number, number] => [c.x + c.w / 2, c.y + c.h / 2];
const cellOf = (mode: Parameters<typeof cells>[0], hour: number) => cells(mode).find((c) => c.hour === hour)!;

// every cell hits its own hour, in every mode; 12 cells per ring
for (const mode of CLOCK_MODES) {
  const cs = cells(mode);
  assert.equal(cs.length, mode.startsWith('24h') ? 24 : 12, mode);
  for (const c of cs) assert.deepEqual(squareHitTest(...mid(c), mode), { kind: 'hour', hour: c.hour, ring: c.ring }, `${mode} ${c.hour}`);
}

// clock order: 12–3 top-right, 3–6 bottom-right, 6–9 bottom-left, 9–12 top-left; rows top to bottom
{
  const at = (h: number) => mid(cellOf('pm', h));
  const [x12, y12] = at(12), [x15, y15] = at(15), [x18, y18] = at(18), [x21, y21] = at(21);
  assert.ok(x12 > C && y12 < C, '12 top-right');
  assert.ok(x15 > C && y15 > C, '15 bottom-right');
  assert.ok(x18 < C && y18 > C, '18 bottom-left');
  assert.ok(x21 < C && y21 < C, '21 top-left');
  assert.ok(at(12)[1] < at(13)[1] && at(13)[1] < at(14)[1], 'top to bottom');
  // sun: 6–9 bottom-left, noon top-right
  assert.ok(mid(cellOf('sun', 6))[0] < C && mid(cellOf('sun', 6))[1] > C);
  assert.ok(mid(cellOf('sun', 12))[0] > C && mid(cellOf('sun', 12))[1] < C);
}

// 24h: the outer ring's column is away from the middle
{
  const pm = mid(cellOf('24h', 13)), am = mid(cellOf('24h', 1)); // top-right quarter
  assert.ok(pm[0] > am[0], 'right quarters: outer (PM) on the right');
  const pm2 = mid(cellOf('24h', 19)), am2 = mid(cellOf('24h', 7)); // bottom-left quarter
  assert.ok(pm2[0] < am2[0], 'left quarters: outer (PM) on the left');
}

// Quarter buttons: outside the grid, one per column; they hit their Quarter
for (const mode of CLOCK_MODES) {
  const bs = squareButtons(mode);
  assert.equal(bs.length, mode.startsWith('24h') ? 8 : 4);
  for (const b of bs) {
    const hit = squareHitTest(b.x, b.y, mode);
    assert.equal(hit?.kind, 'quarter', mode);
    assert.ok(b.y < 64 || b.y > SQ_SIZE - 64, 'outside the grid');
  }
}
assert.deepEqual(squareHitTest(squareButtons('sun')[0].x, squareButtons('sun')[0].y, 'sun'), { kind: 'quarter', start: 12 });

// middle button; drags stay on one ring
assert.deepEqual(squareHitTest(C, C, 'am'), { kind: 'centre' });
assert.ok(squareConnected('night', 23, 25) && !squareConnected('24h', 11, 12) && squareConnected('24h', 13, 15));

// render
{
  const tpl = parseTemplate(['sleep', 'sleep', 'routine', 'work', 'personal', 'work', 'relax', null]);
  let d = setRange(emptyDay('2026-12-05'), 14, 14, 'relax');
  d = setLabel(d, 14, 14, 'Planner meeting');
  d = { ...d, checkpoints: [...d.checkpoints, { start_hour: 12, deliverable: 'x', done: true }] };
  const svg = renderSquare(d, { mode: 'pm', template: tpl, now: 14.5, sel: [15, 16] });
  const count = (re: RegExp) => (svg.match(re) ?? []).length;
  assert.equal(count(/class="pl-hour"/g), 12);
  assert.equal(count(/class="pl-qbtn"/g), 4);
  assert.equal(count(/class="pl-sel"/g), 2);
  assert.equal(count(/class="pl-done"/g), 1, 'done Quarter');
  assert.ok(svg.includes('class="pl-now"') && svg.includes('Planner meeting') && !svg.includes('NaN'));
  assert.ok(svg.includes('class="pl-num"'));
  assert.ok(!renderSquare(d, { mode: 'pm', template: tpl, numbers: false }).includes('class="pl-num"'));
  assert.ok(!renderSquare(d, { mode: 'pm', template: tpl, activities: false }).includes('class="pl-act"'));
  const dual = renderSquare(d, { mode: '24h', template: tpl });
  assert.ok(dual.includes('class="pl-act"') && dual.includes('…'), '24h: activity shortened');
  assert.ok(!dual.includes('⇄'));
}

// Quarter view: any cell of a block is its Quarter; blocks show their hours' colours, no Q buttons
{
  assert.deepEqual(squareHitTest(...mid(cellOf('sun', 7)), 'sun', true), { kind: 'quarter', start: 6 });
  assert.deepEqual(squareHitTest(...mid(cellOf('sun', 7)), 'sun'), { kind: 'hour', hour: 7, ring: 0 });
  const d = setRange(emptyDay('x'), 1, 2, 'relax');
  const svg = renderSquare(d, { mode: 'am', template: parseTemplate([]), quarters: true });
  assert.equal((svg.match(/class="pl-quarter"/g) ?? []).length, 4);
  assert.equal((svg.match(/class="pl-qpart"/g) ?? []).length, 3);
  assert.ok(!svg.includes('pl-qbtn') && !svg.includes('class="pl-hour"'));
  assert.equal((renderSquare(d, { mode: '24h-sun', template: parseTemplate([]), quarters: true }).match(/class="pl-quarter"/g) ?? []).length, 8);
}

// Quarter view text on the square: no labels = the deliverable over up to 3 lines
{
  const d = setCheckpoint(emptyDay('x'), 0, { deliverable: 'medicine oat showered walk podcast movie and more', done: false });
  const r = (numbers: boolean) => renderSquare(d, { mode: 'am', template: parseTemplate([]), quarters: true, numbers });
  const acts = (svg: string) => (svg.match(/class="pl-act"/g) ?? []).length;
  assert.ok(r(true).includes('>Q1<') && acts(r(true)) >= 1 && acts(r(true)) <= 2, 'label + up to 2 lines');
  assert.ok(!r(false).includes('>Q1<') && acts(r(false)) >= 2 && acts(r(false)) <= 3, 'no label: up to 3 lines');
  const short = renderSquare(setCheckpoint(emptyDay('x'), 0, { deliverable: 'test', done: false }), { mode: 'am', template: parseTemplate([]), quarters: true, numbers: false });
  assert.ok(short.includes('font-size="30" fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none">test<'), 'short text is big');
}

// Quarter dot in mixed colours: three bands top to bottom in time order (not the ring's pie), none when all match
{
  const d = bandDot(100, 50, 21, ['#111111', '#222222', '#333333']);
  const ys = [...d.matchAll(/<rect x="[^"]+" y="([^"]+)"[^>]*fill="(#\w+)"/g)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(ys.map((x) => x[1]), ['#111111', '#222222', '#333333']);
  assert.ok(ys[0][0] < ys[1][0] && ys[1][0] < ys[2][0]);
  assert.ok(!d.includes('<path'));
  assert.equal(bandDot(100, 50, 21, ['#111111', '#111111', '#111111']), '');
}

console.log('planner square ok');
