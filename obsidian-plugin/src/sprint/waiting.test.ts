// The line on a Sprint box (docs/design/priority-as-time.md, PP2): the P1 Nodes not in the Sprint that runs, the P2 ones
// for the next. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, findTopic } from '../xmind';
import { SPRINTS_KEY } from './model';
import { NO_FILTER, candidates, waitingFor } from './cards';

const p = (n: number) => [{ markerId: `priority-${n}` }];
const sheet = (): RawSheet => ({
  id: 's',
  [SPRINTS_KEY]: [
    { id: 's1', name: 'Sprint 1', start: '2026-12-21', end: '2026-12-27' },
    { id: 's2', name: 'Sprint 2', start: '2026-12-28', end: '2027-01-03' },
  ],
  rootTopic: {
    id: 'root', title: 'Central', markers: p(1),
    children: {
      attached: [
        { id: 'a', title: 'Thesis', children: { attached: [
          { id: 'ethics', title: 'Ethics form', markers: p(1) },
          { id: 'read', title: 'Read papers', markers: p(2) },
          { id: 'done', title: 'Old', markers: p(1), formaTask: { status: 'done' } },
          { id: 'in', title: 'Draft', markers: p(1), formaTask: { sprint: 's1' }, children: { attached: [{ id: 'under', title: 'Under a card', markers: p(1) }] } },
          { id: 'ahead', title: 'Planned later', markers: p(1), formaTask: { sprint: 's2' } },
          { id: 'ref', title: 'Notes', formaTask: { kind: 'reference' }, children: { attached: [{ id: 'inref', title: 'In reference', markers: p(1) }] } },
        ] } },
        { id: 'move', title: 'Move house\nsecond line', markers: p(1), children: { attached: [{ id: 'keys', title: 'Keys', markers: p(1) }] } },
      ],
      detached: [
        { id: 'pass', title: 'Renew passport', markers: p(1) },
        { id: 'box', title: 'Sprint 1', formaSprintBox: { sprint: 's1' } },
      ],
    },
  },
} as unknown as RawSheet);

const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const ids = (s: RawSheet, sprint = 's1'): string[] => waitingFor(s, sprint)?.nodes.map((n) => n.id) ?? [];

// ---- the Sprint that runs names the P1 Nodes not in it: outermost only, in map order, with the first line of each
{
  const s = sheet();
  const line = waitingFor(s, 's1')!;
  assert.equal(line.priority, 1);
  assert.deepEqual(line.nodes, [{ id: 'ethics', title: 'Ethics form' }, { id: 'move', title: 'Move house' }, { id: 'pass', title: 'Renew passport' }]);
  // Every Node named is one Add cards offers: one rule.
  const offered = candidates(s, 's1', NO_FILTER).map((c) => c.topic.id);
  for (const n of line.nodes) assert.ok(offered.includes(n.id), n.id);
}

// ---- the next Sprint names the P2 ones
assert.equal(waitingFor(sheet(), 's2')!.priority, 2);
assert.deepEqual(ids(sheet(), 's2'), ['read']);

// ---- a time wholly outside the Sprint wins over the priority; one that touches it does not
{
  const s = sheet();
  at(s, 'ethics').formaDate = { start: '2027-02-01' };
  at(s, 'pass').formaDate = { start: '2026-12-27', end: '2027-01-04' };
  assert.deepEqual(ids(s), ['move', 'pass']);
}

// ---- a Node above that is Done or has another time does not hold the ones under it
{
  const s = sheet();
  at(s, 'move').formaDate = { start: '2027-02-01' };
  assert.deepEqual(ids(s), ['ethics', 'keys', 'pass']);
}

// ---- no line: a note box has no priority of its own to wait with, an unknown or ended Sprint, a third open one, none waiting
{
  const s = sheet();
  at(s, 'pass')['formaNote'] = true;
  assert.deepEqual(ids(s), ['ethics', 'move']);
  assert.equal(waitingFor(s, 'nope'), null);
  (s as unknown as Record<string, { ended?: string }[]>)[SPRINTS_KEY][0].ended = '2026-12-27';
  assert.equal(waitingFor(s, 's1'), null, 'an ended Sprint has no line');
  assert.equal(waitingFor(s, 's2')!.priority, 1, 'the next one runs now');
  const none = sheet();
  delete at(none, 'read').markers;
  assert.equal(waitingFor(none, 's2'), null);
  const third = sheet();
  (third as unknown as Record<string, unknown[]>)[SPRINTS_KEY].push({ id: 's3', name: 'Sprint 3', start: '2027-01-04', end: '2027-01-10' });
  assert.equal(waitingFor(third, 's3'), null);
}

console.log('sprint/waiting.test ok');
