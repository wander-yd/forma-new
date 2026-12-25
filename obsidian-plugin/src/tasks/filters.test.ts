// The saved filters of the Tasks tab (docs/design/todoist-style.md §4, TD6): their file, what is kept across devices, and
// what No time and a filter list. Run with `npm test`.
import assert from 'node:assert/strict';
import type { TextFiles } from '../core/files';
import type { RawSheet, RawTopic } from '../xmind';
import { DATE_KEY } from '../when';
import { TASK_KEY } from '../board/model';
import { SPRINTS_KEY } from '../sprint/model';
import type { Chip } from '../search/chips';
import { chipText, filterOf, valuesOf } from '../search/chips';
import { search } from '../search/match';
import { entriesIn } from '../search/entries';
import { timeFits } from '../search/time';
import { tasksIn } from './read';
import { type TaskRow, todayPage } from './today';
import { upcomingPage } from './upcoming';
import { filterSections, noTimeRows } from './filtered';
import { FILTERS_PATH, FilterStore, changed, filtersOf, parseFilters, serializeFilters } from './filters';

const TODAY = '2026-12-24'; // a Thursday, in the week 21 – 27 Dec

// ------------------------------------------------------------------ the Time filter

const day = (d: string) => ({ start: d, end: d });
assert.deepEqual([
  timeFits(day('2026-12-23'), 'overdue', TODAY, 'backlog'), timeFits(day('2026-12-23'), 'overdue', TODAY, 'done'), timeFits(day(TODAY), 'overdue', TODAY, 'backlog'),
  timeFits(day(TODAY), 'today', TODAY, null), timeFits({ start: '2026-12-20', end: '2026-12-30' }, 'today', TODAY, null), timeFits({ in: '2026-W52' }, 'today', TODAY, null),
  timeFits({ in: '2026-W52' }, 'week', TODAY, null), timeFits(day('2026-12-27'), 'week', TODAY, null), timeFits(day('2026-12-28'), 'week', TODAY, null),
  timeFits({ in: '2026-12' }, 'week', TODAY, null), timeFits(null, 'none', TODAY, null), timeFits(day(TODAY), 'none', TODAY, null), timeFits(null, 'week', TODAY, null),
], [true, false, false, true, true, false, true, true, false, false, true, false, false]);

// ------------------------------------------------------------------ the files

interface Extra { when?: object; status?: string; p?: number; tags?: string[]; ref?: boolean; sprint?: string; kids?: RawTopic[] }
const node = (title: string, x: Extra = {}): RawTopic => {
  const task = { ...(x.status ? { status: x.status } : {}), ...(x.ref ? { kind: 'reference' } : {}), ...(x.sprint ? { sprint: x.sprint } : {}) };
  return {
    id: title, title,
    ...(x.when ? { [DATE_KEY]: x.when } : {}),
    ...(Object.keys(task).length ? { [TASK_KEY]: task } : {}),
    ...(x.p ? { markers: [{ markerId: `priority-${x.p}` }] } : {}),
    ...(x.tags ? { labels: x.tags } : {}),
    ...(x.kids ? { children: { attached: x.kids } } : {}),
  } as RawTopic;
};
const sheet = (kids: RawTopic[]): RawSheet => ({ id: 's', title: 's', rootTopic: { id: 'root', title: 'Life', children: { attached: kids } }, [SPRINTS_KEY]: [] }) as unknown as RawSheet;

const life = sheet([
  node('Home', { kids: [
    node('Plain'),
    node('Refund', { tags: ['Waiting'] }),
    node('Desk quote', { tags: ['waiting'], p: 2 }),
    node('Lamp', { tags: ['waiting'], when: { in: '2026-W52' } }),
    node('Ethics', { tags: ['waiting'], when: { start: '2026-12-25' } }),
    node('Old form', { tags: ['waiting'], when: { start: '2026-12-22' } }),
    node('Today call', { tags: ['waiting'], when: { start: TODAY } }),
    node('Spring', { tags: ['waiting'], when: { in: '2027-04' } }),
    node('Sent', { tags: ['waiting'], status: 'done' }),
    node('Writing', { status: 'wip' }),
    node('Urgent', { p: 1 }),
    node('Urgent done', { p: 1, status: 'done' }),
    node('A book', { tags: ['waiting'], ref: true }),
  ] }),
]);
const files = [{ path: 'Life.forma', tasks: tasksIn(life) }];
const titles = (rows: readonly TaskRow[]) => rows.map((r) => r.task.title);

// A plain Node is no task, nor is Reference material; a tag, a priority or a status makes one.
assert.ok(!files[0].tasks.tasks.some((t) => ['Plain', 'Home', 'A book'].includes(t.title)));
assert.ok(['Refund', 'Writing', 'Urgent'].every((x) => files[0].tasks.tasks.some((t) => t.title === x)));
// The tasks with no time are on neither Today nor Upcoming.
{
  const p = todayPage(files, TODAY, new Map(), new Set());
  assert.ok(![...p.overdue, ...p.today, ...p.week].some((r) => ['Refund', 'Writing', 'Urgent'].includes(r.task.title)));
  assert.ok(!upcomingPage(files, TODAY, () => new Map(), new Set()).some((s) => s.rows.some((r) => ['Refund', 'Writing', 'Urgent'].includes(r.task.title))));
}

// No time: a priority or WIP only, by priority; a done one only when ticked here.
assert.deepEqual(titles(noTimeRows(files, new Map())), ['Urgent', 'Desk quote', 'Writing']);
assert.deepEqual(titles(noTimeRows(files, new Map([['Life.forma\nUrgent done', 'backlog']]))), ['Urgent', 'Urgent done', 'Desk quote', 'Writing']);

// A filter: the chips of the search box, in sections by time, done ones at the end.
const waiting: Chip = { kind: 'tag', name: 'waiting', not: false };
const notDone: Chip = { kind: 'status', value: 'done', not: true };
const said = (chips: Chip[], ticked = new Map<string, 'backlog'>()) => filterSections(files, TODAY, new Map(), ticked, chips).map((s) => [s.name, ...titles(s.rows)]);
assert.deepEqual(said([waiting]), [['Overdue', 'Old form'], ['Today', 'Today call'], ['This week', 'Lamp', 'Ethics'], ['Later', 'Spring'], ['No time', 'Desk quote', 'Refund'], ['Done', 'Sent']]);
assert.deepEqual(said([waiting, notDone]).map((s) => s[0]), ['Overdue', 'Today', 'This week', 'Later', 'No time']);
// A row ticked here stays where it was in a list that leaves done ones out.
assert.deepEqual(said([waiting, notDone], new Map([['Life.forma\nSent', 'backlog']])).slice(-1)[0], ['No time', 'Desk quote', 'Refund', 'Sent']);
assert.deepEqual(said([{ kind: 'time', value: 'week', not: false }, waiting]), [['Overdue', 'Old form'], ['Today', 'Today call'], ['This week', 'Lamp', 'Ethics']]);
assert.deepEqual(said([{ kind: 'time', value: 'overdue', not: false }, { kind: 'time', value: 'none', not: false }, waiting]).map((s) => s[0]), ['Overdue', 'No time', 'Done']);
assert.deepEqual(said([{ kind: 'time', value: 'none', not: true }, waiting, notDone]).map((s) => s[0]), ['Overdue', 'Today', 'This week', 'Later']);
assert.deepEqual(said([]), [], 'no chips, nothing');

// A note box of a Sprint is no task: neither No time nor a filter lists it.
{
  const s = sheet([node('Card', { p: 1, sprint: 'sp' })]);
  s.rootTopic.children!.detached = [{ id: 'box', title: '', formaNote: true, notes: { plain: { content: 'Box' } }, formaTask: { sprint: 'sp' }, markers: [{ markerId: 'priority-1' }] } as unknown as RawTopic];
  Object.assign(s, { [SPRINTS_KEY]: [{ id: 'sp', name: 'W4', start: '2026-12-21', end: '2026-12-27' }] });
  const has = [{ path: 'S.forma', tasks: tasksIn(s) }];
  assert.equal(has[0].tasks.tasks.length, 2, 'Today lists both');
  assert.deepEqual(titles(noTimeRows(has, new Map())), ['Card']);
  assert.deepEqual(filterSections(has, TODAY, new Map(), new Map(), [{ kind: 'priority', value: 1, not: false }]).flatMap((x) => titles(x.rows)), ['Card']);
}

// The search box answers the same for the Time filter.
{
  const entries = entriesIn(life.rootTopic);
  const found = (chips: Chip[]) => search(entries, '', 50, { ...filterOf(chips), today: TODAY }).map((h) => h.title);
  assert.deepEqual(found([{ kind: 'time', value: 'overdue', not: false }]), ['Old form']);
  assert.deepEqual(found([{ kind: 'time', value: 'week', not: false }]), ['Lamp', 'Ethics', 'Old form', 'Today call']);
  assert.ok(found([{ kind: 'time', value: 'none', not: false }]).includes('Plain') && !found([{ kind: 'time', value: 'none', not: false }]).includes('A book'), 'what takes no time has no "No time"');
  assert.deepEqual(valuesOf('time', [], [], true).map(chipText), ['-Overdue', '-Today', '-This week', '-No time']);
}

// ------------------------------------------------------------------ the file of the filters

assert.deepEqual(filtersOf(parseFilters(null)!).map((f) => [f.id, f.name, f.chips.map(chipText)]), [['p1', 'P1 not done', ['!1', '-Done']]], 'a new list has one');
for (const bad of ['', '{', '[]', '{"version":2,"filters":[]}', '{"version":1}']) assert.equal(parseFilters(bad), null, bad);
assert.deepEqual(filtersOf(parseFilters('{"version":1,"filters":[]}')!), [], 'all deleted stays deleted');
// What this Forma does not know is kept; a change to one leaves the others.
{
  const raw = parseFilters(JSON.stringify({ version: 1, filters: [{ id: 'a', name: 'A', icon: 'x', chips: [{ kind: 'place', value: 'home' }, waiting] }, { id: 'b', name: 'B', chips: [] }] }))!;
  assert.deepEqual(filtersOf(raw)[0].chips, [waiting]);
  const moved = changed(raw, { do: 'move', id: 'a', by: 1 });
  assert.deepEqual(moved.map((f) => f.id), ['b', 'a']);
  assert.deepEqual(moved[1], raw[0]);
  assert.deepEqual(changed(raw, { do: 'move', id: 'a', by: -1 }), raw);
  const edited = changed(raw, { do: 'put', id: 'a', name: 'New', chips: [notDone] })[0];
  assert.deepEqual([edited.icon, edited.chips], ['x', [notDone, { kind: 'place', value: 'home' }]], 'a chip of a newer Forma stays');
  assert.deepEqual(changed(changed(raw, { do: 'remove', id: 'a' }), { do: 'restore', filter: raw[0], at: 0 }), raw);
  assert.deepEqual(parseFilters(serializeFilters(raw)), raw);
}

const memory = (start: Record<string, string> = {}): TextFiles & { all: Map<string, string> } => {
  const all = new Map(Object.entries(start));
  return {
    all,
    exists: async (p) => p === 'planner' || all.has(p),
    read: async (p) => all.get(p)!,
    write: async (p, data) => { all.set(p, data); },
    mkdir: async () => {},
  };
};

export const done = (async () => {
  const disk = memory(), store = new FilterStore(disk);
  let told = 0;
  store.watch(() => { told++; });
  await store.read();
  await store.read();
  assert.deepEqual([store.list.map((f) => f.name), told, disk.all.size], [['P1 not done'], 1, 0], 'reading writes nothing, and is told once');
  await store.change({ do: 'put', id: 'mine', name: 'Waiting', chips: [waiting] });
  // Another device added one, and synced: it is kept when this one writes.
  const synced = changed(parseFilters(disk.all.get(FILTERS_PATH)!)!, { do: 'put', id: 'theirs', name: 'Theirs', chips: [notDone] });
  disk.all.set(FILTERS_PATH, serializeFilters(synced));
  const was = await store.change({ do: 'remove', id: 'mine' });
  assert.deepEqual([store.list.map((f) => f.name), was?.at, was?.filter.name], [['P1 not done', 'Theirs'], 1, 'Waiting']);
  await store.change({ do: 'restore', filter: was!.filter, at: was!.at });
  assert.deepEqual(store.list.map((f) => f.name), ['P1 not done', 'Waiting', 'Theirs']);
  // A file that cannot be read is never written.
  disk.all.set(FILTERS_PATH, '{ broken');
  await assert.rejects(store.change({ do: 'remove', id: 'p1' }));
  await assert.rejects(store.read());
  assert.deepEqual([disk.all.get(FILTERS_PATH), store.list.length], ['{ broken', 3]);
})();
