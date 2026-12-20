// The web version's timings (web/timing.ts): the numbers Andrew reads off the phone. Run with `npm test`.

import assert from 'node:assert/strict';
import { Timings, median, type TimingStore } from './timing';

const memoryStore = (): TimingStore & { raw: string | null } => {
  const s = { raw: null as string | null, get: () => s.raw, set: (v: string) => { s.raw = v; } };
  return s;
};

assert.equal(median([]), null);
assert.equal(median([5]), 5);
assert.equal(median([9, 1, 5]), 5);
assert.equal(median([4, 1, 3, 2]), 2.5, 'two in the middle: their mean');

const store = memoryStore();
const t = new Timings(store, 3);
t.add('load', 1800, 'script ready at 400 ms');
t.add('load', 1200);
t.add('load', 2400);
t.add('open', 300);
assert.deepEqual(t.runs('load').map((r) => r.ms), [1800, 1200, 2400]);
t.add('load', 1500);
assert.deepEqual(t.runs('load').map((r) => r.ms), [1200, 2400, 1500], 'only the last few of each kind are kept');
assert.equal(t.median('load'), 1500);
assert.equal(t.median('resume'), null);
assert.deepEqual(t.runs('open').map((r) => r.ms), [300], 'a kind does not push out another');

// it survives a reload (the store is the device's), and a broken store is an empty list, not an error
const again = new Timings(store, 3);
assert.deepEqual(again.runs('load').map((r) => r.ms), [1200, 2400, 1500]);
store.raw = '{not json';
assert.deepEqual(new Timings(store, 3).runs('load'), []);
store.raw = '[{"kind":"load","ms":"fast","at":1}]';
assert.deepEqual(new Timings(store, 3).runs('load'), [], 'a line that is not a number of milliseconds is dropped');

// the text that is copied and sent back
const text = t.text('0.4.72', 'Android Chrome 133, 412x915, touch', new Date('2026-12-16T10:00:00Z'));
assert.match(text, /^Forma web 0\.4\.72/);
assert.match(text, /Android Chrome 133, 412x915, touch/);
assert.match(text, /load .*1200.*2400.*1500.*median 1500 ms/);
assert.match(text, /open .*300.*median 300 ms/);
assert.match(text, /resume: none yet/);
assert.match(text, /script ready at 400 ms|1500/);

let heard = 0;
const stopHearing = t.onChange(() => { heard++; });
t.add('resume', 400);
assert.equal(heard, 1, 'a run added is told');
stopHearing();
t.add('resume', 500);
assert.equal(heard, 1);
t.clear();
assert.deepEqual(t.runs('load'), []);
assert.equal(store.raw, '[]');
console.log('web timing ok');
