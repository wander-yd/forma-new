// Day Planner clock modes (src/planner/clock.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { clockMode, faceQuarterStart, halfAt, planNow, positionOf, ringHours, quarterName } from './clock';

const range = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i);
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

// am / pm / 24h (outer pm, inner am)
assert.deepEqual(ringHours('am'), [range(0, 12)]);
assert.deepEqual(ringHours('pm'), [range(12, 12)]);
assert.deepEqual(ringHours('24h'), [range(12, 12), range(0, 12)]);

// sun: noon at the top, 6am and 6pm meet at the bottom
const [sun] = ringHours('sun');
assert.equal(sun[0], 12);
assert.equal(sun[5], 17);
assert.equal(sun[6], 6);
assert.equal(sun[11], 11);
assert.deepEqual(sorted(sun), range(6, 12));

// night: midnight at the top; after midnight is tomorrow (24–29)
const [night] = ringHours('night');
assert.equal(night[0], 24);
assert.equal(night[6], 18);
assert.equal(night[11], 23);
assert.deepEqual(sorted(night), range(18, 12));

// face Quarters always land on real Quarters
const qs = (m: Parameters<typeof faceQuarterStart>[0], ring = 0) => [0, 1, 2, 3].map((q) => faceQuarterStart(m, ring, q));
assert.deepEqual(qs('sun'), [12, 15, 6, 9]);
assert.deepEqual(qs('night'), [24, 27, 18, 21]);
assert.deepEqual(qs('24h', 1), [0, 3, 6, 9]);

// positions
assert.deepEqual(positionOf('sun', 7), { ring: 0, p: 7 });
assert.equal(positionOf('sun', 20), null);
assert.deepEqual(positionOf('24h', 3), { ring: 1, p: 3 });

// 24h with the Sun/Night split: outer night, inner sun; Quarters stay real
assert.deepEqual(ringHours('24h-sun')[0], ringHours('night')[0], 'outer = night');
assert.deepEqual(ringHours('24h-sun')[1], ringHours('sun')[0], 'inner = sun');
assert.deepEqual(qs('24h-sun', 0), [24, 27, 18, 21]);

// the three choices → a face
assert.equal(clockMode(false, 'ampm', 0), 'am');
assert.equal(clockMode(false, 'ampm', 1), 'pm');
assert.equal(clockMode(false, 'sunnight', 0), 'sun');
assert.equal(clockMode(false, 'sunnight', 1), 'night');
assert.equal(clockMode(true, 'ampm', 1), '24h');
assert.equal(clockMode(true, 'sunnight', 0), '24h-sun');
assert.deepEqual([5, 6, 11, 12, 17, 18].map((h) => halfAt('ampm', h)), [0, 0, 0, 1, 1, 1]);
assert.deepEqual([5, 6, 11, 12, 17, 18].map((h) => halfAt('sunnight', h)), [1, 0, 0, 0, 0, 1]);
// Sun/Night day starts at 6am: 1:30 on Sat is Fri's night, hour 25.5; AM/PM keeps midnight
{
  const sat0130 = new Date(2026, 11, 5, 1, 30);
  const n = planNow('sunnight', sat0130);
  assert.equal(n.day.getDate(), 4);
  assert.equal(n.hour, 25.5);
  assert.equal(planNow('ampm', sat0130).day.getDate(), 5);
  assert.equal(planNow('sunnight', new Date(2026, 11, 5, 6, 0)).day.getDate(), 5);
  assert.equal(planNow('sunnight', new Date(2027, 0, 1, 2, 0)).day.getFullYear(), 2026, 'across new year');
}
// Quarters are named by time: Sun Q1 = 06, Night Q1 = 18 (tonight's 00 is Night Q3)
assert.deepEqual(quarterName('sun', 6), { half: 'Sun', q: 1 });
assert.deepEqual(quarterName('sun', 15), { half: 'Sun', q: 4 });
assert.deepEqual(quarterName('night', 18), { half: 'Moon', q: 1 });
assert.deepEqual(quarterName('night', 24), { half: 'Moon', q: 3 });
assert.deepEqual(quarterName('24h-sun', 3), { half: 'Moon', q: 4 });
assert.deepEqual(quarterName('pm', 12), { half: 'PM', q: 1 });
assert.deepEqual(quarterName('24h', 9), { half: 'AM', q: 4 });

console.log('planner clock ok');
