// The Today page of the Tasks tab (docs/design/todoist-style.md §4, TD4): which tasks of which files are on it, in what
// order, and that it never disagrees with the Daywheel's day. Run with `npm test`.
import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { DATE_KEY, periodAt } from '../when';
import { SPRINTS_KEY } from '../sprint/model';
import { TASK_KEY } from '../board/model';
import { DOOR_KEY } from '../doorkey';
import { addDays } from '../core/days';
import { dayTasks, leftOver } from '../planner/levels';
import { turnIntoNote } from '../note';
import { joinDoors } from '../joined';
import { tasksIn } from './read';
import { type TaskHours, type TaskRow, type TodayPage, hoursOf, taskKey, todayPage } from './today';

const TODAY = '2026-12-24'; // a Thursday, in week 2026-W52 (21 – 27 Dec)
const WEEK = periodAt('week', TODAY);
interface Extra { when?: object; status?: string; manual?: string; p?: number; sprint?: string; ref?: boolean; tags?: string[]; door?: object; kids?: RawTopic[]; id?: string }
const node = (title: string, x: Extra = {}): RawTopic => {
  const task = { ...(x.status ? { status: x.status } : {}), ...(x.manual ? { manual: x.manual } : {}), ...(x.sprint ? { sprint: x.sprint } : {}), ...(x.ref ? { kind: 'reference' } : {}) };
  return {
    id: x.id ?? title, title,
    ...(x.when ? { [DATE_KEY]: x.when } : {}),
    ...(Object.keys(task).length ? { [TASK_KEY]: task } : {}),
    ...(x.p ? { markers: [{ markerId: `priority-${x.p}` }] } : {}),
    ...(x.tags ? { labels: x.tags } : {}),
    ...(x.door ? { [DOOR_KEY]: x.door } : {}),
    ...(x.kids ? { children: { attached: x.kids } } : {}),
  } as RawTopic;
};
const sheet = (kids: RawTopic[], sprints: object[] = [], root = 'root'): RawSheet =>
  ({ id: 's', title: 's', rootTopic: { id: root, title: 'Life', children: { attached: kids } }, ...(sprints.length ? { [SPRINTS_KEY]: sprints } : {}) }) as unknown as RawSheet;
const day = (d: string): object => ({ start: d });
const page = (files: Record<string, RawSheet>, hours: TaskHours = new Map(), ticked: string[] = [], today = TODAY): TodayPage =>
  todayPage(Object.entries(files).map(([path, s]) => ({ path, tasks: tasksIn(s) })), today, hours, new Set(ticked));
const say = (r: TaskRow): string => r.task.title + (r.time ? ` [${r.time.text}${r.time.late ? ' !' : ''}]` : '') + (r.pinned ? ' pin' : '') + (r.status === 'done' ? ' done' : '');
const said = (p: TodayPage): Record<string, string[]> => ({ overdue: p.overdue.map(say), today: p.today.map(say), week: p.week.map(say) });

const life = sheet([
  node('Admin', { kids: [
    node('Tax form', { when: day('2026-12-22'), p: 1 }),
    node('Renew passport', { when: { in: '2026-W51' }, tags: ['waiting'] }),
    node('Paid', { when: day('2026-12-22'), status: 'done' }),
    node('Any time', { when: { in: WEEK } }),
    node('December thing', { when: { in: '2026-12' } }),
    node('Old rules', { when: day('2026-12-24'), ref: true }),
  ] }),
  node('Trip', { when: { start: '2026-12-23', end: '2026-12-28' }, kids: [node('Pack', { when: day('2026-12-24'), p: 2 }), node('After it', { when: day('2027-01-02') })] }),
  node('Gym', { when: day(TODAY) }),
  node('No time'),
], [{ id: 'sp', name: 'W4', start: '2026-12-21', end: '2026-12-27' }, { id: 'next', name: 'W1', start: '2026-12-28', end: '2027-01-03' }, { id: 'old', name: 'W3', start: '2026-12-14', end: '2026-12-27', ended: '2026-12-20' }]);
const work = sheet([
  node('Thesis', { kids: [node('Methods', { kids: [node('Meet Dr J', { when: day(TODAY), p: 1 }), node('Write', { when: day(TODAY), status: 'wip' })] })] }),
  node('Reviews', { sprint: 'sp', kids: [node('Review 1', { sprint: 'sp' }), node('Review 2', { status: 'done' })] }),
  node('Some December day', { sprint: 'sp', when: { in: '2026-12' }, p: 1 }),
  node('Next month', { sprint: 'sp', when: { in: '2027-01' } }),
  node('Next Sprint', { sprint: 'next' }),
  node('Finished', { sprint: 'sp', status: 'done' }),
], [], 'work');

// What is on it: late first, then today, then any day of the week; done, Reference and other days are not.
assert.deepEqual(said(page({ 'Life.forma': life, 'Areas/Work.forma': work })), {
  overdue: ['Renew passport [Dec W3 !]', 'Tax form [Tue 22 Dec !]'],
  today: ['Meet Dr J', 'Pack', 'Trip [to 28 Dec]', 'Gym', 'Write'],
  week: ['Some December day [December] pin', 'Any time [Dec W4]', 'Reviews pin'],
});
// Two files know the Sprint of one of them; a pin to a Sprint no file has says nothing.
assert.deepEqual(said(page({ 'Areas/Work.forma': work })).week, [], 'the Sprint is in the file that is not there');

// The hours of the Daywheel come first, in their order, and are said.
{
  const h = (hour: number, id: string, file = 'Life.forma'): { hour: number; node: { file: string; id: string } } => ({ hour, node: { file, id } });
  const hours = hoursOf([h(15, 'Gym'), h(16, 'Gym'), h(9, 'Write', 'Areas/Work.forma'), h(3, 'Pack'), { hour: 8 }, h(26, 'Trip')], 6);
  assert.deepEqual([...hours.values()].map((x) => [x.id, x.hours]), [['Write', [9]], ['Gym', [15, 16]], ['Trip', [26]]], '03:00 is of the day before, 26 is 02:00 of the night');
  assert.deepEqual(said(page({ 'Life.forma': life, 'Areas/Work.forma': work }, hours)).today, ['Write [09 – 10]', 'Gym [15 – 17]', 'Trip [02 – 03]', 'Meet Dr J', 'Pack']);
  // A copy of a file has the same ids: the hour is of the file it names; when that is gone, of the one that has the Node.
  const copy = page({ 'Life.forma': life, 'Copy.forma': life }, hoursOf([h(9, 'Gym')], 0)).today;
  assert.deepEqual(copy.map((r) => `${r.file} ${say(r)}`).filter((x) => x.includes('Gym')), ['Life.forma Gym [09 – 10]', 'Copy.forma Gym']);
  assert.equal(new Set(copy.map((r) => r.key)).size, copy.length, 'every row has a key of its own');
  assert.deepEqual(page({ 'Life.forma': life, 'Copy.forma': life }, hoursOf([h(9, 'Gym'), h(14, 'Gym', 'Copy.forma')], 0)).today.slice(0, 2).map((r) => `${r.file} ${say(r)}`), ['Life.forma Gym [09 – 10]', 'Copy.forma Gym [14 – 15]'], 'each has its own hour');
  assert.equal(say(page({ 'Moved.forma': life }, hoursOf([h(9, 'Gym')], 0)).today[0]), 'Gym [09 – 10]');
}

// One ticked here stays, in its place, until the page is left.
{
  const done = sheet([node('A', { when: day(TODAY), p: 1, status: 'done' }), node('B', { when: day(TODAY), p: 2 }), node('C', { when: day('2026-12-01'), status: 'done' })]);
  assert.deepEqual(said(page({ 'L.forma': done })), { overdue: [], today: ['B'], week: [] });
  assert.deepEqual(said(page({ 'L.forma': done }, new Map(), [taskKey('L.forma', 'A'), taskKey('L.forma', 'C')])), { overdue: ['C [Tue 1 Dec !] done'], today: ['A done', 'B'], week: [] });
}

// What a row says and takes.
{
  const p = page({ 'Life.forma': life, 'Areas/Work.forma': work });
  const row = (title: string): TaskRow => [...p.overdue, ...p.today, ...p.week].find((r) => r.task.title === title)!;
  assert.deepEqual([row('Meet Dr J').where, row('Trip').where], ['Work › Thesis › Methods', 'Life']);
  assert.deepEqual([row('Tax form').task.area, row('Trip').task.area, row('Pack').task.area], [0, 1, 1], 'the colour is that of the main branch');
  assert.deepEqual([row('Meet Dr J').task.ticks, row('Reviews').task.ticks, row('Reviews').progress], [true, false, { done: 1, total: 2 }], 'a Node with tasks has a count, no tick');
  assert.deepEqual(row('Renew passport').task.tags, ['waiting']);
  assert.deepEqual(row('Gym').task.takes, { status: true, when: true, priority: true, tags: true });
}

// A time outside that of the Node above is said in red, as on a card.
assert.deepEqual(said(page({ 'L.forma': sheet([node('Up', { when: { in: '2027' }, kids: [node('Down', { when: day(TODAY) })] })]) })).today, ['Down [Thu 24 Dec !]']);

// A door has no tick; its status is that of its file's tasks, unless it was given one by hand.
{
  const door = (x: Extra): RawSheet => sheet([node('RA', { when: day('2026-12-01'), door: { file: 'RA.forma', id: 'ra' }, ...x })]);
  const ra = (status: string): RawSheet => sheet([node('One', { status: 'done' }), node('Two', { status })], [], 'ra');
  const of = (a: RawSheet, b: RawSheet): string[] => said(page({ 'L.forma': a, 'RA.forma': b })).overdue;
  assert.deepEqual(of(door({}), ra('done')), [], 'all of its file is done: so is the door');
  assert.deepEqual(of(door({}), ra('wip')), ['RA [Tue 1 Dec !]']);
  assert.deepEqual(of(door({ status: 'done', manual: 'done' }), ra('wip')), [], 'done by hand');
  assert.deepEqual(of(door({}), sheet([node('One', { status: 'done' })], [], 'another')), ['RA [Tue 1 Dec !]'], 'another file is there now');
  const row = page({ 'L.forma': door({}), 'RA.forma': ra('wip') }).overdue[0];
  assert.deepEqual([row.task.ticks, row.progress], [false, { done: 1, total: 2 }], 'it counts the tasks of its file');
  // Its file was moved: found by its central Node. Of two such files, the one with its name; none when that says nothing.
  assert.deepEqual(said(page({ 'L.forma': door({}), 'Areas/RA.forma': ra('done') })).overdue, []);
  assert.deepEqual(said(page({ 'L.forma': door({}), 'Areas/RA.forma': ra('done'), 'Areas/RA 1.forma': ra('wip') })).overdue, []);
  assert.deepEqual(said(page({ 'L.forma': door({}), 'A.forma': ra('done'), 'B.forma': ra('done') })).overdue, ['RA [Tue 1 Dec !]']);
  // A Node above a door, and a file whose only task is a door.
  const above = sheet([node('Thesis', { when: day('2026-12-01'), kids: [node('RA', { door: { file: 'Mid.forma', id: 'mid' } })] })]);
  const mid = sheet([node('On', { door: { file: 'RA.forma', id: 'ra' } })], [], 'mid');
  assert.deepEqual(said(page({ 'L.forma': above, 'Mid.forma': mid, 'RA.forma': ra('done') })).overdue, [], 'done through two doors');
  assert.deepEqual(page({ 'L.forma': above, 'Mid.forma': mid, 'RA.forma': ra('backlog') }).overdue.map((r) => [say(r), r.status, r.progress]), [['Thesis [Tue 1 Dec !]', 'wip', { done: 0, total: 1 }]]);
  // Files with doors to each other end.
  const loop = (to: string, x: Extra = {}): RawSheet => sheet([node(`to ${to}`, { when: day('2026-12-01'), door: { file: `${to}.forma`, id: to }, ...x })], [], to === 'a' ? 'b' : 'a');
  assert.deepEqual(said(page({ 'a.forma': loop('b'), 'b.forma': loop('a') })).overdue, ['to b [Tue 1 Dec !]', 'to a [Tue 1 Dec !]']);
}

// Folded into a note: seen on its day, in its week and in its Sprint, not when it is late; it opens the note and nothing of it is changed.
{
  const s = sheet([node('Paper', { kids: [node('Read it', { when: day(TODAY) }), node('Late one', { when: day('2026-12-01') }), node('Pinned', { sprint: 'sp' })] })], [{ id: 'sp', name: 'W4', start: '2026-12-21', end: '2026-12-27' }]);
  const root = s.rootTopic, paper = root.children!.attached![0];
  turnIntoNote(s, [paper.id]);
  const p = page({ 'L.forma': s });
  assert.deepEqual(said(p), { overdue: [], today: ['Read it'], week: ['Pinned pin'] });
  const t = p.today[0].task;
  assert.deepEqual([t.note !== undefined, t.ticks, t.takes.when, t.path], [true, false, false, 'Paper']);
}

// The Daywheel's day says the same of any one file: the same Nodes on the day, any day of the week, and left over.
{
  let seed = 7;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  let seen = 0;
  for (let round = 0; round < 150; round++) {
    const today = addDays('2026-12-01', rnd(60));
    let n = 0;
    const when = (): object | undefined => {
      const d = addDays(today, rnd(30) - 15);
      switch (rnd(6)) {
        case 0: return { start: d };
        case 1: return { start: d, end: addDays(d, rnd(12)) };
        case 2: return { in: periodAt('week', d) };
        case 3: return { in: periodAt(rnd(2) ? 'month' : 'quarter', d) };
        case 4: return { start: today };
        default: return undefined;
      }
    };
    const tree = (deep: number): RawTopic => node(`n${n++}`, {
      when: when(), status: ['backlog', 'wip', 'done'][rnd(3)], p: rnd(4), sprint: rnd(3) ? undefined : ['s1', 's2', 's3'][rnd(3)], ref: rnd(12) === 0,
      kids: deep > 0 ? Array.from({ length: rnd(4) }, () => tree(deep - 1)) : [],
    });
    const s = sheet(Array.from({ length: 4 }, () => tree(2)), [
      { id: 's1', name: '1', start: addDays(today, -rnd(9)), end: addDays(today, rnd(6)) },
      { id: 's2', name: '2', start: addDays(today, rnd(9)), end: addDays(today, 12) },
      { id: 's3', name: '3', start: addDays(today, -5), end: today, ended: today },
    ]);
    const mine = page({ 'L.forma': s }, new Map(), [], today), theirs = dayTasks(s, today, today), left = leftOver(s, today, today);
    const ids = (list: readonly TaskRow[]): string[] => list.map((r) => r.task.id).sort();
    const cards = (list: readonly { card: { topic: RawTopic } }[]): string[] => list.map((c) => c.card.topic.id).sort();
    assert.deepEqual(ids(mine.today), cards(theirs.own.filter((c) => c.card.status !== 'done')), `round ${round}: on the day`);
    assert.deepEqual(ids(mine.week), cards(theirs.week), `round ${round}: any day of the week`);
    assert.deepEqual(mine.overdue.map((r) => r.task.id), (left?.cards ?? []).map((c) => c.card.topic.id), `round ${round}: left over, in the same order`);
    const flags = (list: readonly TaskRow[]): string[] => list.map((r) => `${r.task.id} ${r.task.ticks} ${r.pinned}`).sort();
    assert.deepEqual(flags([...mine.today, ...mine.week]), [...theirs.own.filter((c) => c.card.status !== 'done'), ...theirs.week].map((c) => `${c.card.topic.id} ${c.ticks} ${c.pinned}`).sort(), `round ${round}: ticks and pins`);
    seen += mine.today.length + mine.week.length + mine.overdue.length;
  }
  assert.ok(seen > 500, `the rounds held tasks (${seen})`);

  // And with files behind doors, one behind another (what the Daywheel reads is the joined sheet of the master map).
  let behind = 0;
  for (let round = 0; round < 150; round++) {
    let n = 0;
    const tree = (deep: number, doors: string[]): RawTopic => {
      const to = rnd(3) === 0 ? doors.pop() : undefined, hand = rnd(8) === 0 ? ['wip', 'done'][rnd(2)] : undefined;
      return node(`n${n++}`, {
        when: rnd(2) ? { start: addDays(TODAY, rnd(12) - 9) } : undefined, status: hand ?? ['wip', 'done', 'done', 'done'][rnd(4)], manual: hand, ref: rnd(12) === 0,
        door: to ? { file: `${to}.forma`, id: to } : undefined, kids: deep > 0 && rnd(3) ? Array.from({ length: rnd(3) + 1 }, () => tree(deep - 1, doors)) : [],
      });
    };
    const make = (id: string, doors: string[]): RawSheet => sheet(Array.from({ length: rnd(3) + 1 }, () => tree(2, doors)), [], id);
    const files: Record<string, RawSheet> = { 'm.forma': make('m', ['x', 'y']), 'x.forma': make('x', ['z']), 'y.forma': make('y', []), 'z.forma': make('z', []) };
    const joined = joinDoors({ path: 'm.forma', sheet: files['m.forma'] }, (d) => ({ path: d.file, sheet: files[d.file] }));
    const reached = Object.fromEntries(joined.files.map((f) => [f, files[f]]));
    const mine = page(reached), left = leftOver(joined.sheet, TODAY, TODAY), own = dayTasks(joined.sheet, TODAY, TODAY).own.filter((c) => c.card.status !== 'done');
    const show = (id: string, status: string, p: { done: number; total: number } | null): string => `${id} ${status} ${p?.done}/${p?.total}`;
    const rows = (list: readonly TaskRow[]): string[] => list.map((r) => show(r.task.id, r.status, r.progress)).sort();
    const cards = (list: readonly { card: { topic: RawTopic; status: string; progress: { done: number; total: number } | null } }[]): string[] => list.map(({ card: c }) => show(c.topic.id, c.status, c.progress)).sort();
    assert.deepEqual(rows(mine.today), cards(own), `doors, round ${round}: on the day`);
    assert.deepEqual(rows(mine.overdue), cards(left?.cards ?? []), `doors, round ${round}: left over`);
    behind += joined.files.length - 1;
  }
  assert.ok(behind > 100, `the rounds had files behind doors (${behind})`);
}

console.log('tasks today ok');
