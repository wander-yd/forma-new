// Cards moved to another time (docs/design/planner-levels.md §3, rules 5 and 6, step B3): what a drop on a column makes of a
// time, what was not done in time, and the Nodes that can still be given one. Run with `npm test`.
import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { type When, DATE_KEY, LEVELS, childrenOf, columnOf, levelOf, periodAt, whenOf } from '../when';
import { addDays, daysBetween, weekday } from '../core/days';
import { SPRINTS_KEY } from '../sprint/model';
import { TASK_KEY } from '../board/model';
import { NO_FILTER } from '../sprint/cards';
import { timesOn } from '../cardedits';
import { leftOver, untimedCards } from './levels';
import { broughtTo, movedTo, movesTo } from './moves';

const TODAY = '2027-08-09';
const days = (start: string, end = start): When => ({ start, end });

// ------------------------------------------------------------------ one time, one column
assert.deepEqual(movedTo(null, '2027-Q4', false), { in: '2027-Q4' }, 'no time: the time of the column');
assert.deepEqual(movedTo({ in: '2027-W32' }, '2027-09', false), { in: '2027-09' }, 'some time in a week, to a month');
assert.deepEqual(movedTo(days('2027-08-09'), '2027-09', false), { in: '2027-09' }, 'one day, to a month');
assert.deepEqual(movedTo({ in: '2027-08' }, '2027-08-11', false), days('2027-08-11'), 'to a day: that day');
assert.deepEqual(movedTo(days('2027-08-09'), '2027-W32', true), { in: '2027-W32' }, 'a day, to any day of the week');
const talk = days('2027-08-10', '2027-08-20'); // Tuesday, 11 days
assert.deepEqual(movedTo(talk, '2027-08-12', false), days('2027-08-12', '2027-08-22'), 'days with an end, to a day: they start there, as long as they were');
assert.deepEqual(movedTo(talk, '2027-W34', false), days('2027-08-24', '2027-09-03'), 'to a week: the same day of the week');
assert.deepEqual(movedTo(talk, '2027-09', false), days('2027-09-07', '2027-09-17'), 'to a month: its second week again');
assert.equal(movedTo(talk, '2027-08', true), null, 'to any time in a month: refused, the deadline would be lost');
assert.deepEqual(movedTo(days('2027-07-27', '2027-07-30'), '2027-08', false), days('2027-08-24', '2027-08-27'), 'from a fifth week to a month of four: its last');
// Any days to any column: as long as before, on the same day of the week, and they stand in that column.
for (let i = 0; i < 400; i++) {
  const start = addDays('2026-01-01', (i * 37) % 900), end = addDays(start, 1 + ((i * 13) % 60));
  const page = periodAt(LEVELS[i % 4], addDays('2026-06-01', (i * 53) % 700)), columns = childrenOf(page), to = columns[i % columns.length];
  const now = movedTo(days(start, end), to, false) as { start: string; end: string };
  assert.equal(daysBetween(now.start, now.end), daysBetween(start, end), `${start} to ${to}: as long`);
  if (levelOf(to) !== 'day') assert.equal(weekday(now.start), weekday(start), `${start} to ${to}: the same day of the week`);
  assert.equal(columnOf(now, page), to, `${start} to ${to}: it stands there`);
}

assert.deepEqual(broughtTo({ in: '2027-07' }, '2027-08', TODAY), { in: '2027-08' });
assert.deepEqual(broughtTo(days('2027-08-02'), TODAY, TODAY), days(TODAY), 'to a day: today');
assert.deepEqual(broughtTo(days('2027-07-01', '2027-07-05'), '2027-08', TODAY), days(TODAY, '2027-08-13'), 'days with an end start today, as long');

// ------------------------------------------------------------------ several cards at once
type Extra = { when?: object; done?: boolean; p?: number; sprint?: string; ref?: boolean; note?: boolean; kids?: RawTopic[] };
const node = (id: string, x: Extra = {}): RawTopic => ({
  id, title: id,
  ...(x.when ? { [DATE_KEY]: x.when } : {}),
  ...(x.done || x.sprint || x.ref ? { [TASK_KEY]: { ...(x.done ? { status: 'done' } : {}), ...(x.sprint ? { sprint: x.sprint } : {}), ...(x.ref ? { kind: 'reference' } : {}) } } : {}),
  ...(x.p ? { markers: [{ markerId: `priority-${x.p}` }] } : {}),
  ...(x.kids ? { children: { attached: x.kids } } : {}),
});
const sheet = (kids: RawTopic[], sprints: object[] = []): RawSheet =>
  ({ id: 's', title: 's', rootTopic: { id: 'root', title: 'Master', children: { attached: kids } }, ...(sprints.length ? { [SPRINTS_KEY]: sprints } : {}) }) as unknown as RawSheet;

const some = sheet([node('A', { kids: [node('form', { when: { start: '2027-08-09' } }), node('talk', { when: { start: '2027-08-10', end: '2027-08-20' } }), node('new'), node('old', { ref: true })] })]).rootTopic;
const nowhere = (): undefined => undefined;
assert.deepEqual(movesTo(some, ['form', 'talk', 'new'], '2027-W33', false, nowhere), new Map<string, When>([['form', { in: '2027-W33' }], ['talk', days('2027-08-17', '2027-08-27')], ['new', { in: '2027-W33' }]]), 'each by its own rule');
assert.equal(movesTo(some, ['form', 'talk'], '2027-08', true, nowhere), null, 'one that cannot go stops them all');
assert.equal(movesTo(some, ['form', 'old'], '2027-W33', false, nowhere), null, 'and so does Reference, which takes no time');
assert.equal(movesTo(some, ['root'], '2027-W33', false, nowhere), null, 'and the central Node');
assert.equal(movesTo(some, ['gone'], '2027-W33', false, nowhere), null, 'and one that is not there any more');
assert.equal(movesTo(some, ['form'], '2027-W32', false, () => '2027-W32'), null, 'let go in its own column: nothing changes, its day stays');
assert.deepEqual(movesTo(some, ['form', 'new'], '2027-W32', false, (id) => (id === 'form' ? '2027-W32' : undefined)), new Map([['new', { in: '2027-W32' }]]), 'with others, the one that is there stays as it is');
assert.equal(movesTo(some, ['form'], '2027-08-09', false, nowhere), null, 'the day it has');
assert.equal(timesOn(some, movesTo(some, ['form', 'talk'], '2027-W33', false, nowhere)!), true);
const at = (id: string): When | null => whenOf(some.children!.attached![0].children!.attached!.find((t) => t.id === id)!);
assert.deepEqual([at('form'), at('talk')], [{ in: '2027-W33' }, days('2027-08-17', '2027-08-27')], 'written, each its own');

// A month on a year's wheel is a part of the column of its quarter (B3w): a card with a day in it keeps the day.
{
  const s = sheet([node('A', { kids: [
    node('monday', { when: { start: '2027-08-09' } }), node('w2', { when: { in: '2027-W32' } }), node('q3', { when: { in: '2027-Q3' } }),
    node('july', { when: { start: '2027-07-20' } }), node('from june', { when: { start: '2027-06-21', end: '2027-07-09' } }),
  ] })]).rootTopic;
  const column = (id: string): string => (id === 'from june' ? '2027-Q2' : '2027-Q3');
  const to = (id: string, key: string): When | undefined => movesTo(s, [id], key, false, column)?.get(id);
  assert.deepEqual([to('monday', '2027-08'), to('w2', '2027-08')], [undefined, undefined], 'in its own month: nothing changes');
  assert.deepEqual([to('q3', '2027-08'), to('july', '2027-08')], [{ in: '2027-08' }, { in: '2027-08' }], 'some time in the quarter, or in another month of it: that month now');
  assert.deepEqual(to('monday', '2027-Q3'), undefined, 'its own quarter');
  assert.deepEqual(to('from june', '2027-07'), days('2027-07-19', '2027-08-06'), 'days that began before: they move, as long as they were');
}

// ------------------------------------------------------------------ not done in time
const late = sheet([node('A', { kids: [
  node('q2', { when: { in: '2027-Q2' } }), node('q2 done', { when: { in: '2027-Q2' }, done: true }),
  node('july', { when: { in: '2027-07' } }), node('w31', { when: { in: '2027-W31' } }), node('friday', { when: { start: '2027-08-06' } }),
  node('long', { when: { start: '2027-08-02', end: '2027-08-20' } }), node('august', { when: { in: '2027-08' } }), node('ref', { when: { in: '2027-Q1' }, ref: true }),
] })]);
const left = (key: string, s = late): string | null => { const l = leftOver(s, key, TODAY); return l && `${l.from}: ${l.cards.map((c) => `${c.card.title} [${c.time!.text}]`).join(', ')}`; };
assert.equal(left('2027'), null, 'the year holds them all');
assert.equal(left('2027-Q3'), 'Q2 2027: q2 [Q2 2027]', 'the quarter: what was planned in the one before');
assert.equal(left('2027-08'), 'before August: q2 [Q2 2027], july [July]', 'the month: from more than one time before; the week and the Friday are seen on the page');
assert.equal(left('2027-W32'), 'before Aug W2: q2 [Q2 2027], july [July], w31 [Aug W1], friday [Fri 6 Aug]', 'the week');
assert.equal(left(TODAY), 'before today: q2 [Q2 2027], july [July], w31 [Aug W1], friday [Fri 6 Aug]', 'the day');
assert.deepEqual([left('2027-07'), left('2027-W33'), left('2027-08-10')], [null, null, null], 'only the page of now asks');
assert.equal(left(TODAY, sheet([node('x', { when: { start: '2027-08-06' } })])), 'Fri 6 Aug: x [Fri 6 Aug]');
assert.equal(left('2027-W32', sheet([node('x', { when: { start: '2027-08-06' } }), node('y', { when: { in: '2027-W31' } })])), 'Aug W1: y [Aug W1], x [Fri 6 Aug]', 'both of last week');
assert.ok(leftOver(late, '2027-W32', TODAY)!.cards.every((c) => c.ticks), 'they take a tick');

// ------------------------------------------------------------------ Add cards
const open = [{ id: 'sp', name: 'Sprint 1', start: '2027-08-09', end: '2027-08-15' }];
const plenty = sheet([
  node('A', { kids: [node('plain'), node('urgent', { p: 1, kids: [node('step')] }), node('timed', { when: { in: '2027' }, kids: [node('under timed')] }), node('finished', { done: true }), node('pinned', { sprint: 'sp' }), node('reading', { ref: true })] }),
  node('B', { kids: [node('other')] }),
], open);
const add = (filter = NO_FILTER, here: string[] = []): string[] => untimedCards(plenty, filter, new Set(here)).map((c) => c.card.title + (c.pinned ? ' pin' : ''));
assert.deepEqual(add(), ['urgent', 'plain', 'step', 'pinned pin', 'other'], 'tasks with no time, the priority first; one under a Node with a time goes with it');
assert.deepEqual(add(NO_FILTER, ['pinned']), ['urgent', 'plain', 'step', 'other'], 'not what stands on the page already');
assert.deepEqual(add({ ...NO_FILTER, area: 'B' }), ['other'], 'by branch');
assert.deepEqual(add({ ...NO_FILTER, priorities: [1] }), ['urgent'], 'by priority');
console.log('ok - planner moves');
