// A time taken with Tab in a title or a card (src/whentake.ts, todoist-style.md TD3).
import assert from 'node:assert/strict';
import { type TakenTime, offerAt, over, takeBackTime, takeTime, writeTime } from './whentake';
import { whenOf } from './when';
import type { RawTopic } from './xmind';

const TODAY = '2026-12-24'; // a Thursday
const CLOCK = { now: 10, start: 0 };

/** The offer with the caret at the line's end: [label, the line with the words taken]. */
const at = (line: string, caret = line.length, clock: typeof CLOCK | undefined = CLOCK) => {
  const o = offerAt(line, caret, TODAY, clock);
  return o ? [o.label, o.cut ? line.slice(0, o.cut.from) + line.slice(o.cut.to) : line] : null;
};

// The words just typed, and only those, are offered.
assert.deepEqual(at('Renew passport fri'), ['Fri 25 Dec', 'Renew passport']);
assert.deepEqual(at('开会明天'), ['Fri 25 Dec', '开会']);
assert.deepEqual(at('开会 明天下午3点'), ['Fri 25 Dec, 15:00', '开会']);
assert.deepEqual(at('call Ann 3pm'), ['Thu 24 Dec, 15:00', 'call Ann']);
assert.deepEqual(at('明天开会', 2), ['Fri 25 Dec', '开会'], 'typed in front of words that are there');
assert.equal(at('开会明天吧'), null, 'typed on: words');
assert.equal(at('Renew passport fri '), null, 'a space typed after it: words');
assert.equal(at('明天'), null, 'a Node with no name is no task');
assert.equal(at('买两点心'), null);
assert.equal(at('倒垃圾 每周五'), null, 'there is no repeating');
// A deadline sets the day and keeps its words.
assert.deepEqual(at('Report by Friday'), ['Fri 25 Dec', 'Report by Friday']);
// No Daywheel: an hour is nowhere to go, so such words are not offered.
assert.equal(offerAt('开会 明天下午3点', 9, TODAY), null);
assert.equal(offerAt('call Ann 3pm', 12, TODAY), null);
assert.equal(offerAt('开会 明天', 5, TODAY)?.label, 'Fri 25 Dec');

// Written on the Node, and taken back.
const taken: TakenTime = { when: { start: '2026-12-25', end: '2026-12-25' }, hour: { hour: 15, minute: 0 }, words: '明天下午3点', label: '' };
const node: RawTopic = { id: 'a', title: '开会' };
const w = writeTime(node, taken, true)!;
assert.deepEqual([w.id, w.title, w.before, whenOf(node)], ['a', '开会', null, { start: '2026-12-25', end: '2026-12-25' }]);
assert.equal(takeBackTime(node, w), true);
assert.deepEqual([node.title, whenOf(node)], ['开会 明天下午3点', null], 'the words are back, the time is gone');

// Changed since: nothing is taken back.
node.title = '开会';
const again = writeTime(node, taken, true)!;
node.title = '开会 (moved)';
assert.equal(takeBackTime(node, again), false);
assert.ok(whenOf(node));

// A Node that can take no time gets its words back; the lines under the title stay.
const ref: RawTopic = { id: 'x', title: 'Read\nsecond' };
assert.equal(writeTime(ref, taken, false), null);
assert.deepEqual([ref.title, whenOf(ref)], ['Read 明天下午3点\nsecond', null]);

// A second time taken in the same text: an hour alone is on the day taken before, a day alone keeps the hour, and every
// word taken out is kept for the Undo.
const second = (line: string, earlier: TakenTime) => {
  const o = over(offerAt(line, line.length, TODAY, CLOCK)!, earlier);
  const t = takeTime(o, line, earlier);
  return [t.label, t.words];
};
const friday: TakenTime = { when: { start: '2026-12-25', end: '2026-12-25' }, hour: null, label: 'Fri 25 Dec', words: 'fri' };
assert.deepEqual(second('Submit 3pm', friday), ['Fri 25 Dec, 15:00', 'fri 3pm']);
assert.deepEqual(second('Submit today 3pm', friday), ['Thu 24 Dec, 15:00', 'fri today 3pm'], 'a day named again is the newer one');
assert.deepEqual(second('Submit tomorrow', { ...friday, hour: { hour: 15, minute: 0 }, words: 'fri 3pm' }), ['Fri 25 Dec, 15:00', 'fri 3pm tomorrow']);
