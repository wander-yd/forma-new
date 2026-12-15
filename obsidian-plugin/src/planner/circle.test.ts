// Day Planner Circle geometry (src/planner/circle.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { roundedPiecePath, quarterDot, dotBase, C, SIZE, QBTN_SIZE, angleOf, polar, hitTest, renderCircle, rings, quarterEndingAt, quarterButton, quarterButtons, lineOf, connected } from './circle';
import { colourOf, shown, PALETTE, SHORT_PALETTE, GOOGLE_COLOURS, nearestGoogle, CATEGORY_COLOR, NONE_COLOUR } from './colours';
import { HALF_COLOUR } from './icons';
import { wrap, fitText } from './svg';
import { ClockMode } from './clock';
import { emptyDay, setRange, setCheckpoint, setQuarter, setLabel, parseTemplate } from './model';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);
const at = (r: number, p: number) => polar(r, angleOf(p));

// 12-hour face: 0 at the top, 3 at the right (clockwise)
let [x, y] = at(100, 0); near(x, C); near(y, C - 100);
[x, y] = at(100, 3); near(x, C + 100); near(y, C);

// line at position p ends the Quarter that starts 3 hours earlier, on that ring's half
assert.equal(quarterEndingAt(3, 'am'), 0);
assert.equal(quarterEndingAt(0, 'am'), 9);
assert.equal(quarterEndingAt(3, 'pm'), 12);
assert.equal(quarterEndingAt(0, 'pm'), 21);
assert.equal(quarterEndingAt(3, 'sun'), 12);
assert.equal(quarterEndingAt(9, 'sun'), 6);

// every hour slot, in every layout, hits its own hour
const modes: ClockMode[] = ['am', 'pm', 'sun', 'night', '24h', '24h-sun'];
for (const mode of modes) {
  rings(mode).forEach((g, ring) => {
    const mid = (g.r0 + g.r1) / 2;
    for (let p = 0; p < 12; p++) assert.deepEqual(hitTest(...at(mid, p + 0.5), mode), { kind: 'hour', hour: g.hours[p], ring }, `${mode} ${p}`);
  });
}
// sun: 6am at the bottom-left of the seam, noon at the top
assert.equal(hitTest(...at(125, 6.5), 'sun')!.kind === 'hour' && (hitTest(...at(125, 6.5), 'sun') as { hour: number }).hour, 6);
assert.equal((hitTest(...at(125, 0.5), 'sun') as { hour: number }).hour, 12);
assert.ok(connected('sun', 6, 17) && connected('night', 23, 25) && connected('night', 18, 29) && !connected('night', 17, 18) && !connected('24h', 11, 12));
// lines are not tappable any more: on a line inside a ring you get the hour
assert.equal(hitTest(...at(185, 3 + 0.01), '24h')!.kind, 'hour');
// centre and outside: nothing
assert.deepEqual(hitTest(C, C, '24h'), { kind: 'centre' });
assert.deepEqual(hitTest(C + 48, C, 'sun'), { kind: 'centre' });
assert.equal(hitTest(0, 0, 'am'), null);

// Quarter Checkpoint buttons sit at the end of the line where their Quarter ends: Q1 → 3, Q2 → 6, Q3 → 9, Q4 → 0
assert.deepEqual([0, 1, 2, 3].map(lineOf), [3, 6, 9, 0]);
for (let q = 0; q < 4; q++) {
  const [bx, by] = quarterButton(q);
  assert.deepEqual(hitTest(...quarterButton(q, '24h'), '24h'), { kind: 'quarter', start: q * 3 + 12 }, 'two rings: line end = outer ring (PM)');
  assert.deepEqual(hitTest(bx + 15, by, 'pm'), { kind: 'quarter', start: q * 3 + 12 });
  assert.deepEqual(hitTest(bx, by, 'am'), { kind: 'quarter', start: q * 3 });
  assert.deepEqual(hitTest(bx, by, 'sun'), { kind: 'quarter', start: [12, 15, 6, 9][q] });
  assert.ok(Math.hypot(bx - C, by - C) > 160, 'on the outer corner of a piece');
  assert.ok(bx - QBTN_SIZE > 0 && bx + QBTN_SIZE < SIZE && by - QBTN_SIZE > 0 && by + QBTN_SIZE < SIZE, 'inside the view box');
}
{ const [bx, by] = quarterButton(0); near(by, C); assert.ok(bx > C, 'Q1 button on the 3 line'); }
{ const [bx, by] = quarterButton(3); near(bx, C); assert.ok(by < C, 'Q4 button on the 0 line'); }

// render
const tpl = parseTemplate(['sleep', 'sleep', 'routine', 'work', 'personal', 'work', 'relax', null]);
let d = setRange(emptyDay('2026-12-04'), 9, 10, 'relax');
d = setQuarter(d, 12, null); // PM Q1 grey today
d = { ...d, checkpoints: [...d.checkpoints, { start_hour: 0, deliverable: 'x', done: true }] }; // AM Q1 done (its hours not ticked: the render counts only the Quarter's hatch)
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const single = renderCircle(d, { mode: 'am', now: 9.5, template: tpl });
const dual = renderCircle(d, { mode: '24h', now: 13.5, template: tpl });
const slot = (svg: string, h: number) => svg.match(new RegExp(`data-hour="${h}"[^>]*`))![0];
assert.equal(count(single, /class="pl-hour"/g), 12);
assert.equal(count(dual, /class="pl-hour"/g), 24);
assert.equal(count(dual, /class="pl-checkpoint"/g), 0);
// a done deliverable puts a blue rim on its button (half of it on 2 rings)
assert.equal(count(single, /class="pl-done"/g), 1);
assert.equal(count(renderCircle(d, { mode: 'pm', template: tpl }), /class="pl-done"/g), 0);
assert.equal(count(dual, /class="pl-done"/g), 1);
assert.equal(count(single, /class="pl-qbtn"/g), 4);
assert.equal(count(dual, /class="pl-qbtn"/g), 8);
// 24h: the outer ring's hour outside the outer dot, the inner ring's beside its own dot (no combined "03/15")
assert.ok(dual.includes('>15</text>') && /class="pl-inner-label"[^>]*>03</.test(dual) && !dual.includes('03/15'));
assert.equal(count(dual, /class="pl-inner-label"/g), 4);
assert.ok(single.includes('>03<') && !single.includes('pl-inner-label'));
// solid colours only: own hour, template, explicit grey, no tint and no opacity games
assert.ok(slot(single, 9).includes(`fill="${colourOf("relax")}"`));
assert.ok(slot(single, 1).includes(`fill="${colourOf("sleep")}"`));
assert.ok(slot(dual, 13).includes(`fill="#07061a"`), "an empty hour is hollow: background inside a thin rim");
assert.ok(slot(dual, 16).includes(`fill="${colourOf("work")}"`));
assert.equal(count(dual, /data-hour="\d+"[^>]*fill-opacity/g), 0);
assert.notEqual(CATEGORY_COLOR.routine, NONE_COLOUR);
// two rings: two dots per line, inner on the gap between the rings, outer at the line end
{
  const dots = quarterButtons(rings('24h'));
  assert.equal(dots.length, 8);
  for (const b of dots) {
    assert.deepEqual(hitTest(b.x, b.y, '24h'), { kind: 'quarter', start: b.q * 3 + (b.ring === 0 ? 12 : 0) });
    assert.deepEqual(hitTest(b.x, b.y, '24h-sun'), { kind: 'quarter', start: [[24, 27, 18, 21], [12, 15, 6, 9]][b.ring][b.q] });
  }
  const inner = dots.find((b) => b.ring === 1 && b.q === 0)!;
  near(Math.hypot(inner.x - C, inner.y - C), 141.6); // on the inner ring's longer corner
  assert.equal(quarterButtons(rings('am')).length, 4);
}
// one disc per button group
const btn = (svg: string) => svg.slice(svg.indexOf('data-quarter="0"'), svg.indexOf('</g>', svg.indexOf('data-quarter="0"')));
assert.equal(count(btn(single), /<circle(?! class="pl-done")/g), 1);
assert.ok(single.includes('class="pl-now"') && dual.includes('class="pl-now"'));
assert.ok(!renderCircle(d, { mode: 'pm', now: 9.5, template: tpl }).includes('pl-now'), 'hand only on the ring holding now');
assert.ok(renderCircle(d, { mode: '24h', sel: [13, 15], template: tpl }).includes('class="pl-sel"'));
assert.ok(!renderCircle(d, { mode: 'am', sel: [0, 11], template: tpl }).includes('NaN'));

// activities: short text on one ring, a dot on two rings
{
  const withLabel = setLabel(d, 14, 14, 'Planner meeting');
  const one = renderCircle(withLabel, { mode: 'pm', template: tpl });
  assert.ok(one.includes('>Plann…</text>'));
  assert.ok(renderCircle(withLabel, { mode: '24h', template: tpl }).includes('<circle class="pl-act"'));
  assert.ok(renderCircle(setLabel(d, 14, 14, '<b>'), { mode: 'pm', template: tpl }).includes('&#60;b&#62;'), 'escaped');
}

// sun / night render: 12 slots, the hand on now, a selection across noon, line labels from the mode
{
  const sun = renderCircle(d, { mode: 'sun', now: 9.5, sel: [11, 13], template: tpl });
  assert.equal(count(sun, /class="pl-hour"/g), 12);
  assert.ok(sun.includes('class="pl-now"') && sun.includes('class="pl-sel"') && !sun.includes('NaN'));
  assert.ok(sun.includes('>06<') && sun.includes('>12<') && sun.includes(`<circle r="12" fill="${HALF_COLOUR.sun}"/>`) && !sun.includes('>06–18<') && !sun.includes('⇄'));
  assert.ok(!renderCircle(d, { mode: 'night', now: 9.5, template: tpl }).includes('pl-now'));
  const night = renderCircle(d, { mode: 'night', sel: [23, 25], template: tpl });
  assert.ok(night.includes('data-hour="25"') && !night.includes('data-hour="1"') && night.includes('>01<') && !night.includes('>25<'), 'tomorrow 01 drawn as 01');
  assert.ok(night.includes('class="pl-sel"') && !night.includes('NaN'));
}

assert.ok(dual.includes('>AM<') && dual.includes('>PM<') && !dual.includes('>24h<') && !dual.includes('⇄'), 'two rings: centre shows AM inside PM');
assert.ok(renderCircle(d, { mode: '24h-sun', template: tpl }).includes('pl-moon-cut'), '24h sun: sun+moon icon');
// numbers can be hidden; activities and line labels stay
{
  const withLabel = setLabel(d, 14, 14, 'Gym');
  const shown = renderCircle(withLabel, { mode: 'pm', template: tpl });
  const hidden = renderCircle(withLabel, { mode: 'pm', template: tpl, numbers: false });
  assert.equal(count(shown, /class="pl-num"/g), 12);
  assert.equal(count(hidden, /class="pl-num"/g), 0);
  assert.ok(hidden.includes('>Gym</text>') && hidden.includes('>15<'), 'activity and line label kept');
}
// activities can be hidden
{
  const withLabel = setLabel(d, 14, 14, 'Gym');
  assert.ok(!renderCircle(withLabel, { mode: 'pm', template: tpl, activities: false }).includes('class="pl-act"'));
  assert.ok(!renderCircle(withLabel, { mode: '24h', template: tpl, activities: false }).includes('class="pl-act"'));
  assert.ok(renderCircle(withLabel, { mode: 'pm', template: tpl }).includes('class="pl-act"'));
}
// Quarter view: a tap anywhere on a piece is its Quarter; pieces show their hours' colours, no Q buttons
{
  const [qx, qy] = at(125, 7.5); // sun face, position 7.5 = 07:30 → Sun Q1 (06)
  assert.deepEqual(hitTest(qx, qy, 'sun', true), { kind: 'quarter', start: 6 });
  assert.deepEqual(hitTest(qx, qy, 'sun'), { kind: 'hour', hour: 7, ring: 0 }, 'hours view unchanged');
  const [bx, by] = polar(225, angleOf(3)); // beyond the ring, still on the Q1 dot in the hours view
  assert.equal(hitTest(bx, by, 'am')?.kind, 'quarter');
  assert.notDeepEqual(hitTest(bx, by, 'am', true)?.kind, 'quarter', 'no Q buttons in Quarter view');
  const d = setCheckpoint(setRange(emptyDay('x'), 1, 1, 'relax'), 0, { deliverable: 'meds', done: true });
  const svg = renderCircle(d, { mode: 'am', template: parseTemplate([]), quarters: true });
  assert.equal((svg.match(/class="pl-quarter"/g) ?? []).length, 4);
  assert.equal((svg.match(/class="pl-qpart"/g) ?? []).length, 3, 'a Quarter with a painted hour is drawn as its 3 hours');
  assert.equal((renderCircle(d, { mode: 'am', template: parseTemplate([]) }).match(/class="pl-qpart"/g) ?? []).length, 1, 'its dot too, cut like the ring');
  assert.ok(svg.includes('meds') && !svg.includes('pl-qbtn') && !svg.includes('class="pl-hour"'));
  assert.equal((renderCircle(d, { mode: '24h', template: parseTemplate([]), quarters: true }).match(/class="pl-quarter"/g) ?? []).length, 8);
}

// Quarter view text: # = Q labels, Aa = deliverables; without labels the deliverable wraps into the room
{
  const d = setCheckpoint(emptyDay('x'), 0, { deliverable: 'medicine oat showered', done: false });
  const t = parseTemplate([]);
  const r = (numbers: boolean, activities: boolean, mode: ClockMode = 'am') => renderCircle(d, { mode, template: t, quarters: true, numbers, activities });
  const acts = (svg: string) => (svg.match(/class="pl-act"/g) ?? []).length;
  assert.ok(r(true, true).includes('>Q1<') && acts(r(true, true)) === 1 && r(true, true).includes('medicine'), 'both: label + one line');
  assert.ok(!r(false, true).includes('>Q1<') && acts(r(false, true)) === 2, 'no label: 2 lines');
  assert.ok(r(true, false).includes('>Q1<') && !r(true, false).includes('medicine'), 'labels only');
  assert.ok(!r(false, false).includes('>Q') && !r(false, false).includes('medicine'), 'colour only');
  assert.ok(acts(r(false, true, '24h')) === 1 && !r(false, true, '24h').includes('<circle class="pl-act"'), '24h without labels: short text, not a dot');
  assert.deepEqual(wrap('abc', 5, 2), ['abc']);
}

// dynamic text size: short = big, long = wraps smaller, capped
assert.equal(fitText('test', 110, 2, 26, 13, 70).size, 26);
{ const long = fitText('medicine, walking 30 minutes, update features', 110, 2, 26, 13, 70); assert.ok(long.size < 20 && long.lines.length === 2); }
assert.ok(fitText('a very long deliverable that never fits anywhere at all', 80, 1, 16, 11).lines[0].endsWith('…'));

// ticked hours are hatched in the Hours view
assert.equal((renderCircle(setRange(emptyDay('x'), 3, 3, 'work'), { mode: 'am', template: parseTemplate([]) }).match(/class="pl-done"/g) ?? []).length, 0);
{ const dd = { ...emptyDay('x'), hours: [{ hour: 3, category: null, label: '', done: true }] }; assert.equal((renderCircle(dd, { mode: 'am', template: parseTemplate([]) }).match(/class="pl-done"/g) ?? []).length, 1); }

console.log('planner circle ok');

// colours: Google Calendar's 11 event colours; old saved colours move to the nearest; "nothing set" grey is not Graphite
{

  assert.equal(PALETTE.length, 11);
  assert.equal(new Set(GOOGLE_COLOURS.map((g) => g.id)).size, 11);
  assert.ok(SHORT_PALETTE.every((c) => PALETTE.includes(c)) && SHORT_PALETTE.length === 5);
  assert.equal(nearestGoogle('#2f9e6e'), '#33b679'); // old Work green → Sage
  assert.equal(nearestGoogle('#5b6fb5'), '#3f51b5'); // old Sleep blue → Blueberry
  assert.ok(!PALETTE.includes(NONE_COLOUR));
}
assert.equal(shown('#616161'), '#555556'); // Graphite drawn toned down
// the dot is cut like the ring: three parts, clipped to the dot
{
  const dot = quarterDot(100, 100, 10, ['#111111', '#222222', '#333333'], 0);
  assert.equal((dot.match(/<path /g) ?? []).length, 3);
  assert.ok(dot.includes('clip-path') && dot.includes('#111111') && dot.includes('#333333'));
}

// the disc under the dot: the hours' shared colour when they match, else the Quarter's
assert.equal(dotBase(['#111111', '#111111', '#111111'], '#555556'), '#111111');
assert.equal(dotBase(['#111111', '#222222', '#111111'], '#555556'), '#555556');
assert.equal(dotBase([], '#555556'), '#555556');

// an empty piece's dashed edge: the piece grown 7px on every side (the round stroke's edge)
{
  const d = roundedPiecePath(100, 200, 0, 1);
  const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const [mx, my] = [nums[0], nums[1]];
  assert.ok(Math.abs(Math.hypot(mx - C, my - C) - 207) < 0.1, 'starts on the outer arc, 7px out');
  assert.equal((d.match(/A7 7 /g) ?? []).length, 4, 'four round corners of radius 7');
  assert.ok(d.includes('A207 207') && d.includes('A93 93'), 'outer arc 7px out, inner arc 7px in');
  assert.ok(!d.includes('NaN'));
}
