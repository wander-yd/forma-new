// The Upcoming page of the Tasks tab (docs/design/todoist-style.md §4, TD5): which section each task stands in, the empty
// days, and that a day says what the Daywheel says of it. Run with `npm test`.
import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { DATE_KEY, periodAt } from '../when';
import { SPRINTS_KEY } from '../sprint/model';
import { TASK_KEY } from '../board/model';
import { addDays } from '../core/days';
import { dayTasks } from '../planner/levels';
import { tasksIn } from './read';
import { type TaskHours, type TaskRow, hoursOf, todayPage } from './today';
import { type UpcomingSection, FILLED_DAYS, timeOfSection, upcomingPage } from './upcoming';

const TODAY = '2026-12-24'; // a Thursday, in week 2026-W52 (21 – 27 Dec)
interface Extra { when?: object; status?: string; p?: number; sprint?: string; kids?: RawTopic[] }
const node = (title: string, x: Extra = {}): RawTopic => {
  const task = { ...(x.status ? { status: x.status } : {}), ...(x.sprint ? { sprint: x.sprint } : {}) };
  return {
    id: title, title,
    ...(x.when ? { [DATE_KEY]: x.when } : {}),
    ...(Object.keys(task).length ? { [TASK_KEY]: task } : {}),
    ...(x.p ? { markers: [{ markerId: `priority-${x.p}` }] } : {}),
    ...(x.kids ? { children: { attached: x.kids } } : {}),
  } as RawTopic;
};
const sheet = (kids: RawTopic[], sprints: object[] = []): RawSheet =>
  ({ id: 's', title: 's', rootTopic: { id: 'root', title: 'Life', children: { attached: kids } }, ...(sprints.length ? { [SPRINTS_KEY]: sprints } : {}) }) as unknown as RawSheet;
const day = (d: string): object => ({ start: d });
const none = (): TaskHours => new Map();
const page = (files: Record<string, RawSheet>, hoursOn: (day: string) => TaskHours = none, ticked: string[] = [], also?: string, today = TODAY): UpcomingSection[] =>
  upcomingPage(Object.entries(files).map(([path, s]) => ({ path, tasks: tasksIn(s) })), today, hoursOn, new Set(ticked), also);
const say = (r: TaskRow): string => r.task.title + (r.time ? ` [${r.time.text}${r.time.late ? ' !' : ''}]` : '') + (r.pinned ? ' pin' : '') + (r.status === 'done' ? ' done' : '');
/** The sections that have rows. */
const said = (list: UpcomingSection[]): [string, string[]][] => list.filter((s) => s.rows.length > 0).map((s) => [s.key, s.rows.map(say)]);

const life = sheet([
  node('Late', { when: day('2026-12-22') }),
  node('Last week', { when: { in: '2026-W51' } }),
  node('Today', { when: day(TODAY) }),
  node('Important today', { when: day(TODAY), p: 1 }),
  node('Running', { when: { start: '2026-12-22', end: '2026-12-26' } }),
  node('Trip', { when: { start: '2026-12-29', end: '2027-01-02' } }),
  node('This week', { when: { in: '2026-W52' } }),
  node('Next week', { when: { in: '2026-W53' } }),
  node('This month', { when: { in: '2026-12' } }),
  node('This quarter', { when: { in: '2026-Q4' } }),
  node('This year', { when: { in: '2026' } }),
  node('February', { when: { in: '2027-02' } }),
  node('Next year', { when: { in: '2027' } }),
  node('Q1', { when: { in: '2027-Q1' } }),
  node('Far', { when: day('2027-03-10') }),
  node('Done', { when: day('2026-12-25'), status: 'done' }),
  node('No time'),
]);

// Every task from today on, once, in the order of the calendar: a larger period before the smaller ones that begin with it.
assert.deepEqual(said(page({ 'Life.forma': life })), [
  ['2026', ['This year']],
  ['2026-Q4', ['This quarter']],
  ['2026-12', ['This month']],
  ['2026-W52', ['This week']],
  ['2026-12-24', ['Important today', 'Today', 'Running [to 26 Dec]']],
  ['2026-W53', ['Next week']],
  ['2026-12-29', ['Trip [to 2 Jan]']],
  ['2027', ['Next year']],
  ['2027-Q1', ['Q1']],
  ['2027-02', ['February']],
  ['2027-03-10', ['Far']],
]);
// Two weeks of days are drawn, empty or not; after them only the days with something, and one that was asked for.
{
  const keys = page({}).map((s) => s.key);
  assert.deepEqual(keys, Array.from({ length: FILLED_DAYS }, (_, i) => addDays(TODAY, i)), 'no files: two weeks of empty days');
  assert.ok(page({ 'Life.forma': life }, none, [], '2027-02-03').some((s) => s.key === '2027-02-03' && s.rows.length === 0), 'a day asked for is drawn');
  assert.ok(!page({ 'Life.forma': life }, none, [], '2026-12-01').some((s) => s.key === '2026-12-01'), 'a day gone by is not');
}
// The hours of a day come first and are said; each day has its own.
{
  const hours = (d: string): TaskHours => (d === '2026-12-29' ? hoursOf([{ hour: 10, node: { file: 'Life.forma', id: 'Trip' } }], 0) : new Map());
  assert.deepEqual(said(page({ 'Life.forma': life }, hours)).find(([k]) => k === '2026-12-29'), ['2026-12-29', ['Trip [10 – 11]']]);
}
// A ticked one stays.
assert.deepEqual(said(page({ 'Life.forma': life }, none, ['Life.forma\nDone'])).find(([k]) => k === '2026-12-25'), ['2026-12-25', ['Done done']]);

// A Sprint's cards with no day stand in the first week it runs in, once; one planned for a month that holds that week too.
{
  const work = sheet([
    node('Now', { sprint: 'sp' }),
    node('Soon', { sprint: 'next' }),
    node('Some December day', { sprint: 'sp', when: { in: '2026-12' } }),
    node('A day of it', { sprint: 'sp', when: day('2026-12-26') }),
    node('Next month', { sprint: 'sp', when: { in: '2027-02' } }),
  ], [{ id: 'sp', name: 'W4', start: '2026-12-21', end: '2027-01-03' }, { id: 'next', name: 'W2', start: '2027-01-04', end: '2027-01-17' }]);
  assert.deepEqual(said(page({ 'Work.forma': work })), [
    ['2026-W52', ['Some December day [December] pin', 'Now pin']],
    ['2026-12-26', ['A day of it pin']],
    ['2027-W01', ['Soon pin']],
    ['2027-02', ['Next month pin']],
  ]);
}

// A copy of a file has the same ids: a card goes by the Sprint of its own file.
{
  const at = (start: string, end: string): RawSheet => sheet([node('Card', { sprint: 'sp' })], [{ id: 'sp', name: 'S', start, end }]);
  const both = page({ 'Work.forma': at('2027-01-04', '2027-01-17'), 'Z/Work.forma': at('2026-12-21', '2026-12-27') });
  assert.deepEqual(both.filter((s) => s.rows.length > 0).map((s) => [s.key, s.rows.map((r) => r.file)]), [['2026-W52', ['Z/Work.forma']], ['2027-W01', ['Work.forma']]]);
}

// A day of this page is the day of the Daywheel: what stands on it there stands on it here (days that go on: on their first).
{
  let seed = 7;
  const rnd = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 300; round++) {
    let n = 0;
    const make = (deep: number): RawTopic => {
      const start = addDays(TODAY, rnd(16) - 6);
      const when = [undefined, day(start), { start, end: addDays(start, rnd(6) + 1) }, { in: periodAt('week', start) }, { in: periodAt('month', start) }][rnd(5)];
      return node(`n${n++}`, { when, status: rnd(5) === 0 ? 'done' : undefined, sprint: rnd(6) === 0 ? 'sp' : undefined, kids: deep > 0 && rnd(3) === 0 ? [make(deep - 1), make(deep - 1)] : [] });
    };
    const s = sheet(Array.from({ length: rnd(5) + 2 }, () => make(2)), [{ id: 'sp', name: 'W4', start: '2026-12-21', end: '2026-12-27' }]);
    const mine = page({ 'a.forma': s });
    for (let i = 0; i < 10; i++) {
      const d = addDays(TODAY, i);
      const wheel = dayTasks(s, d, TODAY).own.filter((c) => c.card.status !== 'done').map((c) => c.card.topic);
      const starting = wheel.filter((t) => { const w = t[DATE_KEY] as { start: string }; return d === TODAY || w.start === d; }).map((t) => t.id);
      const here = mine.find((x) => x.key === d)!.rows.map((r) => r.task.id);
      // (A Sprint's card for a day of this Sprint stands in its week, as "any day this week" has it: never twice.)
      const inWeek = mine.filter((x) => x.level === 'week').flatMap((x) => x.rows.map((r) => r.task.id));
      assert.deepEqual([...here].sort(), starting.filter((id) => !inWeek.includes(id)).sort(), `round ${round}, ${d}`);
    }
    // Today's "today" is the first day here.
    assert.deepEqual(mine.find((x) => x.key === TODAY)!.rows.map((r) => r.task.id), todayPage([{ path: 'a.forma', tasks: tasksIn(s) }], TODAY, new Map(), new Set()).today.map((r) => r.task.id), `round ${round}: today`);
    const all = mine.flatMap((x) => x.rows.map((r) => r.key));
    assert.equal(new Set(all).size, all.length, `round ${round}: each task once`);
  }
}

assert.deepEqual([timeOfSection('2026-12-26'), timeOfSection('2026-W53'), timeOfSection('2027-02')], [{ start: '2026-12-26', end: '2026-12-26' }, { in: '2026-W53' }, { in: '2027-02' }]);

console.log('tasks upcoming ok');
