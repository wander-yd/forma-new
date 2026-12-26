// The numbers of Try drawing (src/inkspeed.ts).
import assert from 'node:assert/strict';
import { InkSpeed, speedLine, speedReport } from './inkspeed';

const speed = new InkSpeed();
assert.equal(speed.last(), null);
assert.equal(speedLine(null), 'Draw something. Nothing here is kept.');
speed.paint(0, [0], 1)(2); // (no stroke yet: nothing happens)

speed.begin(true);
speed.paint(110, [100, 110], 113)(120);
speed.paint(120, [115, 120], 122)(150);
speed.paint(140, [140], 143)(152);
assert.deepEqual(speed.last(), { delay: 12, worst: 30, painted: 3, perSecond: 100, gap: 20 });
assert.equal(speedLine(speed.last()), 'Delay 12 ms (worst 30 ms) · 100 points/s · longest gap 20 ms');
speed.begin(true); // a dot says nothing: the line keeps the stroke before
speed.paint(200, [200], 201)(210);
assert.equal(speed.last()!.delay, 12);

speed.begin(true); // one that turned into a zoom is not counted
speed.paint(300, [200, 250, 300], 390)(400);
speed.drop();

speed.begin(false);
speed.paint(320, [300, 310, 320], 325)(360);
assert.equal(speed.sum(true)!.strokes, 1);
assert.equal(speed.sum(false)!.speed.delay, 40);

const text = speedReport(speed, { pen: true, penButtons: [2], palms: 3, cancelled: 1, help: { held: true, guess: true, quick: false, system: false }, screen: '411 x 917, 2.6 pixels each', browser: 'Some browser' });
assert.match(text, /^Fast on: 1 strokes, delay 12 ms, worst 30 ms, painted after 3 ms, 100 points\/s, longest gap 20 ms$/m);
assert.match(text, /^Fast off: 1 strokes, delay 40 ms/m);
assert.match(text, /^Pen: yes, its buttons: 2\. Palms ignored: 3\. Taken away by the system: 1\.$/m);
assert.match(text, /quick canvas no/);

console.log('ink speed ok');
