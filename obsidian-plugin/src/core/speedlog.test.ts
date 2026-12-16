// The speed log (src/core/speedlog.ts): what it keeps, and the text of the report. Run with `npm test`.
import assert from 'node:assert/strict';
import { SpeedLog, versionsLine } from './speedlog';

let clock = 1000;
const log = new SpeedLog({ now: () => clock, wall: () => Date.UTC(2026, 11, 16, 12, 0, 0, 500), keep: 5 });

// add() keeps the last [keep] entries, oldest dropped first
for (let i = 1; i <= 7; i++) log.add('edit', i * 10, `n${i}`);
assert.deepEqual(log.entries().map((e) => e.note), ['n3', 'n4', 'n5', 'n6', 'n7']);

// time() adds how long [f] took (by the clock), returns its result, and still adds when [f] throws
const r = log.time('draw', () => { clock += 12; return 'x'; }, 'open');
assert.equal(r, 'x');
assert.deepEqual(log.entries()[log.entries().length - 1], { at: Date.UTC(2026, 11, 16, 12, 0, 0, 500), kind: 'draw', ms: 12, note: 'open' });
assert.throws(() => log.time('draw', () => { clock += 3; throw new Error('boom'); }), /boom/);
assert.equal(log.entries()[log.entries().length - 1].ms, 3);

// summary: count, median, max per kind (all of them since the start, not only the last [keep])
const s = new SpeedLog({ now: () => 0, wall: () => 0, keep: 2 });
for (const ms of [5, 1, 9, 3]) s.add('write', ms);
s.add('edit', 40);
assert.deepEqual(s.summary(), [
  { kind: 'edit', count: 1, median: 40, max: 40 },
  { kind: 'write', count: 4, median: 4, max: 9 },
]);

// the report: the head lines, the summary table, then the last entries oldest first, with the time of day and the note
const rep = s.report(['Forma speed report', 'Nodes 3']);
const lines = rep.split('\n');
assert.equal(lines[0], 'Forma speed report');
assert.equal(lines[1], 'Nodes 3');
assert.ok(lines.includes('kind | count | median ms | max ms'));
assert.ok(lines.includes('write | 4 | 4.0 | 9.0'));
assert.ok(lines.includes('edit | 1 | 40.0 | 40.0'));
assert.ok(lines.includes('00:00:00.000 | write | 3.0'));
assert.ok(lines.includes('00:00:00.000 | edit | 40.0'));
assert.equal(new SpeedLog().report(['head']).includes('nothing measured yet'), true);

// a note shows after the time
log.add('compress', 20.25, '47 KB');
assert.ok(log.report([]).includes('12:00:00.500 | compress | 20.3 | 47 KB'));

// the versions line: how many versions of how many maps this device keeps (P5), "?" when the store cannot say
assert.equal(versionsLine({ versions: 120, maps: 4, bytes: 3.5 * 1048576 }), 'versions kept on this device: 120 of 4 maps, 3.5 MB');
assert.equal(versionsLine({ versions: 1, maps: 1, bytes: 2048 }), 'versions kept on this device: 1 of 1 map, 0.0 MB');
assert.equal(versionsLine(null), 'versions kept on this device: ?');
console.log('speedlog tests passed');
