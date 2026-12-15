// Daywheel copy-as-text (src/planner/export.ts). Made-up sample days only. Run with `npm test`.

import assert from 'node:assert/strict';
import { checkpointText, hour12 } from './export';
import { faceQuarterStarts } from './clock';
import { Day, emptyDay, joinDays } from './model';

assert.deepEqual([0, 3, 6, 9, 12, 15, 18, 21, 24, 27].map(hour12), ['12am', '3am', '6am', '9am', '12pm', '3pm', '6pm', '9pm', '12am', '3am']);
assert.deepEqual(faceQuarterStarts('night'), [18, 21, 24, 27]);
assert.deepEqual(faceQuarterStarts('24h'), [0, 3, 6, 9, 12, 15, 18, 21]);

const day: Day = {
  date: '2030-01-02',
  note: 'Paint the fence',
  hours: [{ hour: 7, category: 'work', label: 'not exported' }],
  quarters: [],
  checkpoints: [ // out of order on purpose; an empty one and a next-day one are skipped on 24h
    { start_hour: 18, deliverable: 'Wash brushes', done: false },
    { start_hour: 6, deliverable: ' Buy paint ', done: true },
    { start_hour: 12, deliverable: '   ', done: true },
    { start_hour: 9, deliverable: 'First coat', done: false },
    { start_hour: 27, deliverable: 'tomorrow', done: false },
  ],
};

assert.equal(checkpointText(day, faceQuarterStarts('24h'), ' Second coat '), [
  'Deliverable Checkpoint. (Check if things are delivered by the checkpoint)',
  '',
  'Rule: Maximum 1 big, 1 medium, 1 small task a day',
  '',
  'Today Direction: Paint the fence',
  '',
  'Checkpoints:',
  '[ ✅ ] 9am Buy paint',
  '[  ] 12pm First coat',
  '[  ] 9pm Wash brushes',
  '',
  'Next day: Second coat',
].join('\n'));

// no next day text: the Next day line and its blank line are left out
assert.ok(checkpointText(day, faceQuarterStarts('24h'), '').endsWith('[  ] 9pm Wash brushes'));
assert.ok(checkpointText(day, faceQuarterStarts('24h')).endsWith('[  ] 9pm Wash brushes'));
// the last Quarter (21–24) ends at 12am
assert.ok(checkpointText({ ...day, checkpoints: [{ start_hour: 21, deliverable: 'Sleep', done: true }] }, [21]).endsWith('[ ✅ ] 12am Sleep'));

// a Night face (18:00–06:00): the two Quarters after midnight come from the next day's file
{
  const tonight: Day = { ...emptyDay('2030-01-02'), checkpoints: [
    { start_hour: 18, deliverable: 'Cook', done: true },
    { start_hour: 21, deliverable: 'Read', done: false },
  ] };
  const tomorrow: Day = { ...emptyDay('2030-01-03'), note: 'Rest', checkpoints: [
    { start_hour: 0, deliverable: 'Sleep', done: false },
    { start_hour: 3, deliverable: 'Dream', done: true },
    { start_hour: 9, deliverable: 'not on the night face', done: false },
  ] };
  assert.ok(checkpointText(joinDays(tonight, tomorrow), faceQuarterStarts('night'), tomorrow.note).endsWith([
    'Checkpoints:',
    '[ ✅ ] 9pm Cook',
    '[  ] 12am Read',
    '[  ] 3am Sleep',
    '[ ✅ ] 6am Dream',
    '',
    'Next day: Rest',
  ].join('\n')));
}

console.log('ok export');
