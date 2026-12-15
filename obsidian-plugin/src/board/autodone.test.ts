// A Node whose child tasks are all Done shows Done by itself, level by level, and stays that way only while they are.
// Marking a whole branch Done at once must not freeze its parents: they follow their children afterwards.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type XmindDoc, findTopic } from '../xmind';
import { ViewHost } from '../viewhost';
import { badgeMap, manualOf, rolledStatus, setStatusFollowingTasks, setTaskStatus, statusOf } from './model';

const sheet = (): RawSheet => ({
  id: 's',
  rootTopic: {
    id: 'root', title: 'Central',
    children: { attached: [
      { id: 'p', title: 'P', children: { attached: [
        { id: 'q', title: 'Q', children: { attached: [{ id: 'q1', title: 'Q1' }, { id: 'q2', title: 'Q2' }] } },
        { id: 'r', title: 'R' },
        { id: 'ref', title: 'Ref', formaTask: { kind: 'reference' } },
      ] } },
    ] },
  },
});
const at = (s: RawSheet, id: string) => findTopic(s.rootTopic, id)!;

// ---- the display rule: all direct children Done = Done, upwards, and back when one is undone
{
  const s = sheet();
  const day = '2026-12-15';
  setTaskStatus(at(s, 'q1'), 'done', day);
  assert.equal(rolledStatus(at(s, 'q')), 'wip', 'one of two');
  setTaskStatus(at(s, 'q2'), 'done', day);
  assert.equal(rolledStatus(at(s, 'q')), 'done', 'all direct children Done');
  assert.equal(rolledStatus(at(s, 'p')), 'wip', 'the next level up waits for its other child');
  setTaskStatus(at(s, 'r'), 'done', day);
  assert.equal(rolledStatus(at(s, 'p')), 'done', 'and then follows, the Reference child not counted');
  assert.equal(badgeMap(s.rootTopic).get('p'), 'done');
  assert.equal(at(s, 'p').formaTask, undefined, 'derived: nothing written on the parent');
  setStatusBack(s);
  assert.equal(rolledStatus(at(s, 'p')), 'wip', 'undoing one child takes the parents back');
  assert.equal(rolledStatus(at(s, 'q')), 'wip');
}
function setStatusBack(s: RawSheet): void { setTaskStatus(at(s, 'q2'), 'backlog', '2026-12-15'); }

// ---- a status set by hand that differs from the children still wins
{
  const s = sheet();
  setStatusFollowingTasks(at(s, 'q'), 'done', '2026-12-15');
  assert.equal(manualOf(at(s, 'q')), 'done', 'nothing is Done below it, so Done is a real choice');
  setTaskStatus(at(s, 'q1'), 'done', '2026-12-15');
  setTaskStatus(at(s, 'q2'), 'done', '2026-12-15');
  setStatusFollowingTasks(at(s, 'q'), 'wip', '2026-12-15');
  assert.equal(rolledStatus(at(s, 'q')), 'wip', 'a manual WIP is not overwritten by the children being Done');
}

// ---- asking for what the children already say is not an override: the Node stays Auto
{
  const s = sheet();
  setTaskStatus(at(s, 'q1'), 'done', '2026-12-15');
  setTaskStatus(at(s, 'q2'), 'done', '2026-12-15');
  setStatusFollowingTasks(at(s, 'q'), 'done', '2026-12-15');
  assert.equal(manualOf(at(s, 'q')), null, 'Done on a Node that already shows Done stays Auto');
  assert.equal(at(s, 'q').formaTask, undefined);
  setTaskStatus(at(s, 'q2'), 'backlog', '2026-12-15');
  assert.equal(rolledStatus(at(s, 'q')), 'wip');
}

// ---- Backlog or WIP chosen on a Node whose children say the same is a real choice and stays
{
  const s = sheet();
  setStatusFollowingTasks(at(s, 'q'), 'backlog', '2026-12-15');
  assert.equal(manualOf(at(s, 'q')), 'backlog');
  setTaskStatus(at(s, 'q1'), 'wip', '2026-12-15');
  assert.equal(rolledStatus(at(s, 'q')), 'backlog', 'pinned');
}

// ---- Done on a whole selection (a branch and what is under it), in any order, leaves the parents Auto
{
  const calls: string[] = [];
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => calls.push('render'), save: () => calls.push('save'), edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  const d: XmindDoc = { entries: {}, sheets: [sheet()] };
  host.open(d);
  const s = d.sheets[0];
  host.send({ do: 'select', ids: ['p', 'q', 'q1', 'q2', 'r'] });
  host.send({ do: 'status', status: 'done' });
  for (const id of ['q1', 'q2', 'r']) assert.equal(statusOf(at(s, id)), 'done', id);
  for (const id of ['p', 'q']) {
    assert.equal(manualOf(at(s, id)), null, `${id} follows its children`);
    assert.equal(rolledStatus(at(s, id)), 'done', id);
  }
  // Later one child goes back: the parents above no longer claim Done.
  host.send({ do: 'select', ids: ['q2'] });
  host.send({ do: 'status', status: 'wip' });
  assert.equal(rolledStatus(at(s, 'q')), 'wip');
  assert.equal(rolledStatus(at(s, 'p')), 'wip');
  host.undo();
  assert.equal(rolledStatus(at(d.sheets[0], 'p')), 'done', 'one undo');
}

console.log('autodone ok');
