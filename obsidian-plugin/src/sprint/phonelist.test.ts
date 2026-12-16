// The phone's list of a Sprint (Sprint module M5, docs/design/phone-notes.md section 7): the cards by status, WIP first
// and Done folded, the one small tag on each card, and what a tick does. No view in any of it. Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, findTopic } from '../xmind';
import { setPriority } from '../board/priority';
import { setSprint } from './model';
import { sprintColumns } from './cards';
import { PHONE_WIDTH, groupTitle, phoneGroups, phonePan, phoneTag, tickedStatus } from './phonelist';

const T = (id: string, title: string, extra: Partial<RawTopic> = {}, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const make = (): RawSheet => ({
  id: 's',
  formaSprints: [{ id: 'now', name: 'Sprint 3', start: '2026-12-14', end: '2026-12-20' }],
  rootTopic: {
    id: 'root', title: 'Central',
    children: {
      attached: [
        T('health', 'Health', {}, [T('gym', 'Gym plan'), T('shoes', 'Buy shoes', { formaTask: { status: 'wip' } })]),
        T('admin', 'Admin', {}, [T('rent', 'Pay rent', { formaTask: { status: 'done' } }), T('tax', 'Tax form', { formaTask: { status: 'done' } })]),
      ],
    },
  },
});
const topic = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const pinAll = (s: RawSheet): void => { for (const id of ['gym', 'shoes', 'rent', 'tax']) setSprint(topic(s, id), 'now'); };

// ---- groups: WIP, Backlog, Done; a group with no card is left out; Done is folded until opened
{
  const s = make();
  pinAll(s);
  const cols = sprintColumns(s, 'now');
  const folded = phoneGroups(cols, false);
  assert.deepEqual(folded.map((g) => g.status), ['wip', 'backlog', 'done'], 'WIP first, then Backlog, then Done');
  assert.deepEqual(folded.map((g) => g.cards.length), [1, 1, 2]);
  assert.deepEqual(folded.map((g) => g.shown), [true, true, false], 'Done is folded');
  assert.equal(phoneGroups(cols, true)[2].shown, true, 'opened, Done shows its cards');
  assert.deepEqual(phoneGroups({ backlog: [], wip: [], done: cols.done }, false).map((g) => g.status), ['done'], 'a status with no card has no group');
  assert.deepEqual(phoneGroups({ backlog: [], wip: [], done: [] }, false), [], 'no cards, no groups');
}

// ---- group titles: the count always shows; Done says what a tap does
{
  const g = phoneGroups(sprintColumns((() => { const s = make(); pinAll(s); return s; })(), 'now'), false);
  assert.deepEqual(g.map(groupTitle), ['WIP · 1', 'Backlog · 1', 'Done · 2 ▸']);
  assert.equal(groupTitle({ ...g[2], shown: true }), 'Done · 2 ▾');
}

// ---- the tag: priority first, else carried, else the branch the card lives in, else none
{
  const s = make();
  pinAll(s);
  setPriority(topic(s, 'gym'), 2);
  topic(s, 'shoes').formaTask = { status: 'wip', sprint: 'now', carried: 2 };
  const cards = Object.fromEntries(Object.values(sprintColumns(s, 'now')).flat().map((c) => [c.topic.id, c]));
  assert.equal(phoneTag(cards.gym), 'P2', 'a priority wins');
  assert.equal(phoneTag(cards.gym, false), cards.gym.path.split(' › ')[0], 'Priority off in Display: no P2, the branch instead');
  assert.equal(phoneTag(cards.shoes), 'carried 2×', 'without one, how often it was carried');
  assert.equal(phoneTag(cards.rent), 'Admin', 'without either, its branch');
  assert.equal(phoneTag({ ...cards.rent, path: '' }), '', 'a floating Node has none');
}

// ---- a tick: not Done goes to Done, Done goes back to Backlog
{
  assert.equal(tickedStatus('backlog'), 'done');
  assert.equal(tickedStatus('wip'), 'done');
  assert.equal(tickedStatus('done'), 'backlog');
}

// ---- going to a box: its width fills the view, its corner is near the top left
{
  const pan = phonePan({ x: 500, y: -200, w: PHONE_WIDTH }, 411);
  assert.ok(Math.abs(pan.scale - 395 / 360) < 1e-9, 'the scale makes the box as wide as the view, less a margin');
  assert.ok(Math.abs(500 * pan.scale + pan.tx - 8) < 1e-9 && Math.abs(-200 * pan.scale + pan.ty - 56) < 1e-9, 'the corner is 8 px from the left and 56 px from the top');
}

console.log('ok - sprint phone list');
