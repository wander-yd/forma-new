// Ending a Sprint (S3): the plan the window shows, what each choice does to the cards, the carried count, the record a
// past Sprint keeps and the text it copies. No view in any of it. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, findTopic } from '../xmind';
import { textToNote, turnIntoMap, turnIntoNote } from '../note';
import { setStatus, taskOf } from '../board/model';
import { priorityOf, setPriority } from '../board/priority';
import { currentSprint, nextSprint, openSprints, pinMap, setSprint, sprintOf, sprintsOf } from './model';
import { pinnedCards, sprintColumns } from './cards';
import { FOLDED_WIDTH, addSprintBox, boxOfSprint } from './box';
import { type EndInput, endPlan, endSprint, followingDates, followingName, recordOf, recordText } from './end';

const T = (id: string, title: string, extra: Partial<RawTopic> = {}, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });

// Sprint 3 (now) holds: Plan (done), Rent (done), Shoes (backlog), Search (WIP with two subtasks, one pinned too), Tax (WIP).
const make = (withNext = true): RawSheet => {
  const s: RawSheet = {
    id: 's',
    formaSprints: [
      { id: 'now', name: 'Sprint 3', start: '2026-12-14', end: '2026-12-20', goal: 'Gym started' },
      ...(withNext ? [{ id: 'next', name: 'Sprint 4', start: '2026-12-21', end: '2026-12-27' }] : []),
    ],
    rootTopic: {
      id: 'root', title: 'Central',
      children: { attached: [
        T('health', 'Health', {}, [
          T('plan', 'Plan 3 workouts', { formaTask: { status: 'done' } }),
          T('shoes', 'Buy running shoes'),
        ]),
        T('research', 'Research', {}, [
          T('search', 'Search papers', {}, [T('s1', 'Find sources', { formaTask: { status: 'done' } }), T('s2', 'Read abstracts')]),
        ]),
        T('admin', 'Admin', {}, [T('rent', 'Pay rent', { formaTask: { status: 'done' } }), T('tax', 'Tax form', { formaTask: { status: 'wip' } })]),
      ] },
    },
  };
  for (const id of ['plan', 'shoes', 'search', 's1', 'rent', 'tax']) setSprint(findTopic(s.rootTopic, id)!, 'now');
  setPriority(findTopic(s.rootTopic, 'tax')!, 1);
  return s;
};
const topic = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const titles = (cards: { title: string }[]): string[] => cards.map((c) => c.title);
const input = (extra: Partial<EndInput> = {}): EndInput => ({ choices: {}, startNext: false, ...extra });

// ---- the plan the window shows
{
  const s = make();
  const p = endPlan(s, 'now', '2026-12-20')!;
  assert.equal(p.sprint.id, 'now');
  assert.deepEqual(titles(p.done).sort(), ['Pay rent', 'Plan 3 workouts']);
  // The pinned subtask is covered by its Node's card: three cards not done.
  assert.deepEqual(titles(p.notDone), ['Tax form', 'Buy running shoes', 'Search papers'], 'P1 first, then map order');
  assert.equal(p.next?.id, 'next', 'the next Sprint is there already');
  assert.equal(endPlan(s, 'next', '2026-12-20'), null, 'only the Sprint that is running can be ended');
  assert.equal(endPlan(s, 'nope', '2026-12-20'), null);
  const q = make(false);
  const p2 = endPlan(q, 'now', '2026-12-20')!;
  assert.equal(p2.next, null);
  assert.deepEqual(p2.following, { name: 'Sprint 4', start: '2026-12-21', end: '2026-12-27' }, 'the Sprint it would start: the week after, same length');
}

// ---- its name
{
  const s = make();
  assert.equal(followingName(s, { name: 'Sprint 3' }), 'Sprint 5', 'Sprint 4 is taken (the one made ahead): count on from the number');
  assert.equal(followingName(make(false), { name: 'Sprint 3' }), 'Sprint 4');
  assert.equal(followingName(make(false), { name: 'Launch' }), 'Sprint 2', 'no number to count on: Sprint N');
  assert.equal(followingName(make(false), { name: 'Week 9 ' }), 'Week 10');
}

// ---- the dates of the Sprint that follows
assert.deepEqual(followingDates({ start: '2026-12-14', end: '2026-12-20' }, '2026-12-20'), { start: '2026-12-21', end: '2026-12-27' });
assert.deepEqual(followingDates({ start: '2026-12-14', end: '2026-12-20' }, '2026-12-17'), { start: '2026-12-21', end: '2026-12-27' }, 'ended early: still starts the day after its end');
assert.deepEqual(followingDates({ start: '2026-12-14', end: '2026-12-16' }, '2026-12-16'), { start: '2026-12-17', end: '2026-12-19' }, 'any length');
assert.deepEqual(followingDates({ start: '2026-12-01', end: '2026-12-07' }, '2026-12-20'), { start: '2026-12-20', end: '2026-12-26' }, 'ended long after its end: starts today');
assert.deepEqual(followingDates({ start: '2026-12-28', end: '2027-01-03' }, '2027-01-03'), { start: '2027-01-04', end: '2027-01-10' }, 'across the new year');

// ---- the default: every unfinished card goes to the next Sprint, and is carried once
{
  const s = make();
  const r = endSprint(s, 'now', input({ note: ' Paper took longer ' }), '2026-12-20');
  assert.ok('ended' in r);
  assert.equal(r.ended.ended, '2026-12-20');
  assert.equal(r.ended.note, 'Paper took longer');
  assert.equal(r.next?.id, 'next');
  assert.equal(currentSprint(s)?.id, 'next', 'the next Sprint runs now');
  assert.deepEqual(['shoes', 'search', 'tax'].map((id) => sprintOf(topic(s, id))), ['next', 'next', 'next']);
  assert.deepEqual(['shoes', 'search', 'tax'].map((id) => taskOf(topic(s, id)).carried), [1, 1, 1], 'carried once');
  assert.equal(sprintOf(topic(s, 's1')), null, 'a pinned subtask goes with its card: the card holds it');
  assert.deepEqual(['plan', 'rent'].map((id) => sprintOf(topic(s, id))), ['now', 'now'], 'done cards stay in the record');
  assert.equal(taskOf(topic(s, 'plan')).carried, undefined, 'and are not carried');
  assert.deepEqual(titles(sprintColumns(s, 'next').backlog), ['Buy running shoes'], 'they are cards of the next Sprint');
  assert.deepEqual(sprintColumns(s, 'now'), { backlog: [], wip: [], done: [] }, 'an ended Sprint is no board any more');
  assert.equal(pinMap(s).get('plan'), undefined, 'and its pins are not drawn');
  assert.equal(pinMap(s).get('shoes'), 'next');
}

// ---- each card its own choice: next, Backlog, keep
{
  const s = make();
  topic(s, 'tax').formaTask = { status: 'wip', carried: 2, sprint: 'now' } as never;
  const r = endSprint(s, 'now', input({ choices: { shoes: 'backlog', search: 'keep', tax: 'next' } }), '2026-12-20');
  assert.ok('ended' in r);
  assert.equal(sprintOf(topic(s, 'shoes')), null, 'Backlog takes the pin off');
  assert.equal(taskOf(topic(s, 'shoes')).carried, undefined, 'and does not count as carried');
  assert.equal(sprintOf(topic(s, 'search')), 'now', 'keep leaves it in the old Sprint as a record');
  assert.equal(sprintOf(topic(s, 's1')), 'now', 'with its pinned subtask');
  assert.equal(taskOf(topic(s, 'tax')).carried, 3, 'carried 2 times already: now 3');
  assert.equal(sprintOf(topic(s, 'tax')), 'next');
  assert.deepEqual(r.ended.moved, [{ title: 'Tax form', to: 'next' }, { title: 'Buy running shoes', to: 'backlog' }], 'the Sprint remembers what it let go of');
}

// ---- no Sprint made ahead
{
  const s = make(false);
  const r = endSprint(s, 'now', input({ startNext: true }), '2026-12-20', 'fresh');
  assert.ok('ended' in r);
  assert.deepEqual(r.next, { id: 'fresh', name: 'Sprint 4', start: '2026-12-21', end: '2026-12-27' }, 'Start Sprint 4: the same length, the day after');
  assert.equal(sprintOf(topic(s, 'tax')), 'fresh', 'the cards go to it');
  assert.equal(openSprints(s).length, 1);
}
{
  // Not starting one: "next Sprint" has nowhere to go, so those cards go back to Backlog (the window says so).
  const s = make(false);
  const r = endSprint(s, 'now', input(), '2026-12-20');
  assert.ok('ended' in r);
  assert.equal(r.next, null);
  assert.equal(openSprints(s).length, 0, 'no Sprint is running');
  assert.deepEqual(['shoes', 'search', 'tax'].map((id) => sprintOf(topic(s, id))), [null, null, null]);
  assert.deepEqual(r.ended.moved?.map((m) => m.to), ['backlog', 'backlog', 'backlog']);
  assert.equal(taskOf(topic(s, 'tax')).carried, undefined, 'not carried: it went to no Sprint');
}
{
  // A next Sprint that is there already is used, and startNext makes no third.
  const s = make();
  const r = endSprint(s, 'now', input({ startNext: true }), '2026-12-20');
  assert.ok('ended' in r);
  assert.equal(r.next?.id, 'next');
  assert.equal(sprintsOf(s).length, 2);
}

// ---- refused
{
  const s = make();
  const before = JSON.stringify(s);
  assert.deepEqual(endSprint(s, 'next', input(), '2026-12-20'), { error: 'notcurrent' }, 'the one made ahead cannot be ended');
  assert.deepEqual(endSprint(s, 'nope', input(), '2026-12-20'), { error: 'notcurrent' });
  assert.equal(JSON.stringify(s), before, 'nothing changed');
  endSprint(s, 'now', input(), '2026-12-20');
  assert.deepEqual(endSprint(s, 'now', input(), '2026-12-21'), { error: 'notcurrent' }, 'an ended Sprint is not ended twice');
  assert.equal(taskOf(topic(s, 'tax')).carried, 1, 'so nothing is carried twice');
}
{
  // An empty note is no note, and a Sprint that let nothing go has no list of what moved.
  const s = make();
  const r = endSprint(s, 'now', input({ note: '   ', choices: { shoes: 'keep', search: 'keep', tax: 'keep' } }), '2026-12-20');
  assert.ok('ended' in r);
  assert.ok(!('note' in r.ended));
  assert.ok(!('moved' in r.ended));
}

// ---- the record of a past Sprint
{
  const s = make();
  endSprint(s, 'now', input({ note: 'Paper took longer.', choices: { shoes: 'backlog', search: 'keep' } }), '2026-12-20');
  const rec = recordOf(s, 'now')!;
  assert.deepEqual([...rec.done].sort(), ['Pay rent', 'Plan 3 workouts']);
  assert.deepEqual(rec.kept, ['Search papers (WIP · 1/2)']);
  assert.deepEqual(rec.moved, [{ title: 'Tax form', to: 'next' }, { title: 'Buy running shoes', to: 'backlog' }]);
  assert.equal(rec.total, 5, 'done, kept and moved: every card it had');
  assert.equal(recordOf(s, 'next'), null, 'a Sprint that is open has no record yet');
  assert.equal(recordOf(s, 'nope'), null);
  const text = recordText(s, 'now')!;
  assert.equal(text, [
    'Sprint 3 · Mon 14 – Sun 20 Dec',
    'Goal: Gym started',
    'Done 2 of 5',
    '✓ Plan 3 workouts',
    '✓ Pay rent',
    'Not done, kept here',
    '- Search papers (WIP · 1/2)',
    'Moved to the next Sprint',
    '- Tax form',
    'Back to Backlog',
    '- Buy running shoes',
    'Note: Paper took longer.',
  ].join('\n'), 'the copy is plain text');
  assert.equal(recordText(s, 'next'), null);
}
{
  // The record survives a second Sprint: Sprint 4's cards are its own, Sprint 3's stay what they were.
  const s = make();
  endSprint(s, 'now', input(), '2026-12-20');
  endSprint(s, 'next', input({ choices: { tax: 'backlog' } }), '2026-12-27');
  assert.deepEqual([...recordOf(s, 'now')!.done].sort(), ['Pay rent', 'Plan 3 workouts']);
  assert.equal(taskOf(topic(s, 'shoes')).carried, 1, 'carried once to Sprint 4; then ended with nowhere to go: not carried again');
  assert.equal(nextSprint(s), null);
}
{
  // The record is a snapshot: later edits to the Nodes do not rewrite it.
  const s = make();
  endSprint(s, 'now', input({ choices: { search: 'keep' } }), '2026-12-20');
  const before = recordText(s, 'now');
  setSprint(topic(s, 'plan'), 'next');
  topic(s, 'rent').formaTask = { status: 'wip', sprint: 'now' } as never;
  topic(s, 'search').title = 'Renamed';
  assert.equal(recordText(s, 'now'), before, 'a Done card re-pinned or reopened, or a renamed Node, leaves the record as it was');
  assert.equal(recordOf(s, 'now')!.done.length, 2);
}
{
  // M3: ending a Sprint that has a box puts the box of the new Sprint right of it, at the same height, in the same step.
  const s = make(false);
  addSprintBox(s, 'now', { x: 120, y: -40 }, 'box-now');
  const r = endSprint(s, 'now', input({ startNext: true }), '2026-12-20', 'fresh');
  assert.ok('ended' in r && r.next);
  const placed = boxOfSprint(s, r.next!.id);
  assert.ok(placed, 'the new Sprint has a box');
  assert.deepEqual(placed!.position, { x: 120 + FOLDED_WIDTH + 40, y: -40 }, 'beside the folded record card: its stored corner, a gap on');
  assert.equal(boxOfSprint(s, 'now')?.id, 'box-now', 'the old box stays where it was');
}
{
  // A Sprint made ahead that has a box already keeps it; one with no box beside an old box with none gets none.
  const a = make();
  addSprintBox(a, 'now', { x: 0, y: 0 }, 'old-box');
  addSprintBox(a, 'next', { x: 900, y: 300 }, 'next-box');
  endSprint(a, 'now', input(), '2026-12-20');
  assert.deepEqual(boxOfSprint(a, 'next')!.position, { x: 900, y: 300 }, 'a box that is there stays where it is');
  const b = make();
  endSprint(b, 'now', input(), '2026-12-20');
  assert.equal(boxOfSprint(b, 'next'), null, 'no box for the ended Sprint: none is made for the next');
  const c = make(false);
  addSprintBox(c, 'now', { x: 0, y: 0 }, 'old-box');
  endSprint(c, 'now', input(), '2026-12-20');
  assert.equal(sprintsOf(c).length, 1, 'no next Sprint: no box to place');
  assert.equal(boxOfSprint(c, 'now')?.id, 'old-box');
}
// A Node pinned to a Sprint that was folded into a note ("Back to note") is still a card of that Sprint (V1, A7).
{
  const folded = (): { sheet: RawSheet; id: string } => {
    const note = textToNote('Tasks:\n- Email\n- Call');
    const sheet = {
      id: 's', title: 'S',
      formaSprints: [{ id: 'now', name: 'Sprint 3', start: '2026-12-14', end: '2026-12-20' }, { id: 'next', name: 'Sprint 4', start: '2026-12-21', end: '2026-12-27' }],
      rootTopic: { id: 'root', title: 'Central', children: { attached: [], detached: [{ ...note, position: { x: 0, y: 0 } }] } },
    } as unknown as RawSheet;
    const id = note.id;
    assert.ok(turnIntoMap(sheet, id).length > 0);
    const find = (t: RawTopic, title: string): RawTopic | undefined =>
      t.title === title ? t : Object.values(t.children ?? {}).flat().map((c) => find(c as RawTopic, title)).find(Boolean);
    const email = find(sheet.rootTopic, 'Email')!;
    setSprint(email, 'now');
    setStatus(email, 'wip', '2026-12-15');
    turnIntoNote(sheet, [id]);
    return { sheet, id };
  };
  const { sheet, id } = folded();
  const cards = pinnedCards(sheet, 'now');
  assert.deepEqual(cards.map((c) => c.title), ['Email'], 'the folded card is still in the Sprint');
  assert.equal(cards[0].status, 'wip', 'with the status it had');
  assert.deepEqual(sprintColumns(sheet, 'now').wip.map((c) => c.title), ['Email'], 'in its column');
  assert.equal(endPlan(sheet, 'now', '2026-12-20')!.notDone.length, 1, 'End Sprint sees it');
  endSprint(sheet, 'now', { choices: {}, startNext: false }, '2026-12-20');
  assert.deepEqual(pinnedCards(sheet, 'next').map((c) => c.title), ['Email'], 'carried to the next Sprint');
  assert.equal(pinnedCards(sheet, 'next')[0].carried, 1);
  assert.equal(pinnedCards(sheet, 'now').length, 0);
  // Open as a map again: it points at the next Sprint now, with its count.
  turnIntoMap(sheet, id);
  const back = pinnedCards(sheet, 'next');
  assert.equal(back.length, 1);
  assert.equal(back[0].folded, undefined, 'a Node of the tree again');
  assert.equal(taskOf(back[0].topic).carried, 1);
}

// ---- the P2 Nodes under the cards (PP3, docs/design/priority-as-time.md): which are listed, and only a ticked one moves
{
  const p2s = (withNext = true): RawSheet => {
    const s = make(withNext);
    const kids = s.rootTopic.children!.attached!;
    kids.push(
      T('later', 'Later', {}, [
        T('papers', 'Read 5 papers', {}, [T('one', 'Paper one')]),
        T('gym', 'Gym plan', { formaTask: { status: 'wip' } }),
        T('old', 'Already done', { formaTask: { status: 'done' } }),
        T('feb', 'In February', { formaDate: { in: '2027-02' } }),
        T('ref', 'Manual', { formaTask: { kind: 'reference' } }),
        T('planned', 'In Sprint 4 already'),
        T('free', 'No priority'),
      ]),
    );
    for (const id of ['papers', 'one', 'gym', 'old', 'feb', 'ref', 'planned', 'shoes', 's2']) setPriority(topic(s, id), 2);
    if (withNext) setSprint(topic(s, 'planned'), 'next');
    return s;
  };

  // Outermost only; not done, not Reference, not of another time, not pinned, not held by a card of an open Sprint.
  assert.deepEqual(titles(endPlan(p2s(), 'now', '2026-12-20')!.p2), ['Read 5 papers', 'Gym plan']);
  // With no Sprint made ahead, for the one "Start" would make: "planned" is just a P2 Node there.
  assert.deepEqual(titles(endPlan(p2s(false), 'now', '2026-12-20')!.p2), ['Read 5 papers', 'Gym plan', 'In Sprint 4 already']);

  // Nothing ticked: none moves and no priority changes.
  const a = p2s();
  endSprint(a, 'now', input(), '2026-12-20');
  assert.deepEqual([sprintOf(topic(a, 'papers')), priorityOf(topic(a, 'papers')), sprintOf(topic(a, 'gym')), priorityOf(topic(a, 'gym'))], [null, 2, null, 2]);

  // Ticked: into the next Sprint as P1, the same status, not counted as carried and no part of the ended Sprint's record.
  const b = p2s();
  endSprint(b, 'now', input({ bring: ['gym', 'free', 'nope'] }), '2026-12-20');
  assert.deepEqual([sprintOf(topic(b, 'gym')), priorityOf(topic(b, 'gym')), taskOf(topic(b, 'gym')).status, taskOf(topic(b, 'gym')).carried], ['next', 1, 'wip', undefined]);
  assert.deepEqual([sprintOf(topic(b, 'papers')), priorityOf(topic(b, 'papers'))], [null, 2], 'not ticked');
  assert.equal(sprintOf(topic(b, 'free')), null, 'an id the window did not list moves nothing');
  assert.equal(recordOf(b, 'now')!.moved.some((x) => x.title === 'Gym plan'), false);

  // A Sprint started now takes the ticked ones too.
  const c = p2s(false);
  endSprint(c, 'now', input({ startNext: true, bring: ['papers'] }), '2026-12-20', 'fresh');
  assert.deepEqual([sprintOf(topic(c, 'papers')), priorityOf(topic(c, 'papers'))], ['fresh', 1]);

  // Ticked above a card that went on too: one card, the outer one, holds it (as when a Node is added above a card).
  const e = p2s();
  setPriority(topic(e, 'search'), 0);
  setPriority(topic(e, 'research'), 2);
  endSprint(e, 'now', input({ bring: ['research'] }), '2026-12-20');
  assert.deepEqual(titles(pinnedCards(e, 'next')).filter((t) => t === 'Research' || t === 'Search papers'), ['Research']);

  // No next Sprint and none started: nowhere to go, so nothing changes.
  const d = p2s(false);
  endSprint(d, 'now', input({ bring: ['papers'] }), '2026-12-20');
  assert.deepEqual([sprintOf(topic(d, 'papers')), priorityOf(topic(d, 'papers'))], [null, 2]);
}

console.log('sprint end ok');
