// Topic priority (src/board/priority.ts): stored as XMind's own marker (priority-1..3 in `markers`), so a
// .xmind file keeps working both ways. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawTopic } from '../xmind';
import { priorityMap, priorityOf, setPriority } from './priority';

const t = (id: string, markers?: unknown): RawTopic => ({ id, title: id, ...(markers ? { markers } : {}) });

assert.equal(priorityOf(t('a')), 0, 'no marker: no priority');
assert.equal(priorityOf(t('a', [{ markerId: 'priority-2' }])), 2);
assert.equal(priorityOf(t('a', [{ markerId: 'flag-red' }, { markerId: 'priority-1' }])), 1, 'other markers are ignored');
assert.equal(priorityOf(t('a', [{ markerId: 'priority-9' }])), 0, 'an unknown priority number is none');
assert.equal(priorityOf(t('a', 'junk')), 0, 'damaged markers never break the map');

// Setting keeps the other markers and replaces an old priority in place.
const x = t('x', [{ markerId: 'flag-red' }, { markerId: 'priority-1' }]);
assert.equal(setPriority(x, 3), true);
assert.deepEqual(x.markers, [{ markerId: 'flag-red' }, { markerId: 'priority-3' }]);
assert.equal(setPriority(x, 3), false, 'same priority: nothing changed');
assert.equal(setPriority(x, 0), true);
assert.deepEqual(x.markers, [{ markerId: 'flag-red' }]);
// XMind's own priority-4 to 9 are not ours: setting one of ours keeps them.
const w = t('w', [{ markerId: 'priority-5' }, { markerId: 'flag-red' }]);
assert.equal(setPriority(w, 2), true);
assert.deepEqual(w.markers, [{ markerId: 'priority-5' }, { markerId: 'flag-red' }, { markerId: 'priority-2' }]);
// Removing the last marker leaves no `markers` field at all.
const y = t('y', [{ markerId: 'priority-2' }]);
setPriority(y, 0);
assert.ok(!('markers' in y), 'an untouched topic leaves no trace');
const z = t('z');
setPriority(z, 1);
assert.deepEqual(z.markers, [{ markerId: 'priority-1' }]);

// The map draws every topic that has one, floating branches too, not the central topic.
const root: RawTopic = {
  id: 'r', markers: [{ markerId: 'priority-1' }],
  children: { attached: [{ ...t('a', [{ markerId: 'priority-2' }]), children: { attached: [t('a1', [{ markerId: 'priority-3' }]), t('a2')] } }], detached: [t('f', [{ markerId: 'priority-1' }])] },
};
assert.deepEqual([...priorityMap(root)], [['a', 2], ['a1', 3], ['f', 1]]);
console.log('ok - topic priority');
