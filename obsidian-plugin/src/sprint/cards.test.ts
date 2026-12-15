// The Sprint tab's data (S2): the cards of a Sprint, the cards that can be added, and the filter that finds them.
// No view in any of it. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, findTopic } from '../xmind';
import { textToNote } from '../note';
import { setPriority } from '../board/priority';
import { setSprint } from './model';
import { type CandidateFilter, NO_FILTER, areaChoices, candidates, rangeText, sprintColumns, sprintRows, sprintTally, subRows, toggledPriority, usableFilter } from './cards';
import { DEFAULT_DISPLAY } from '../board/display';

const T = (id: string, title: string, extra: Partial<RawTopic> = {}, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });

const note = textToNote('Shopping\n- eggs');
note.id = 'note';
note.position = { x: 0, y: 300 };

const make = (): RawSheet => ({
  id: 's',
  formaSprints: [
    { id: 'now', name: 'Sprint 3', start: '2026-12-14', end: '2026-12-20', goal: 'Gym started' },
    { id: 'next', name: 'Sprint 4', start: '2026-12-21', end: '2026-12-27' },
    { id: 'old', name: 'Sprint 2', start: '2026-12-07', end: '2026-12-13', ended: '2026-12-14' },
  ],
  rootTopic: {
    id: 'root', title: 'Central',
    children: {
      attached: [
        T('health', 'Health', {}, [T('gym', 'Gym plan', {}, [T('trial', 'Book trial class'), T('shoes', 'Buy running shoes')])]),
        T('research', 'Research Project', {}, [
          T('lit', 'Literature Review', {}, [T('search', 'Search papers'), T('read', 'Read papers', { formaTask: { status: 'done' } }), T('crit', 'Define criteria')]),
          T('email', 'Email Dr J'),
        ]),
        T('admin', 'Admin', {}, [T('rent', 'Pay rent', { formaTask: { status: 'done' } }), T('tax', 'Tax form', { formaTask: { status: 'wip' } })]),
        T('refs', 'Notes', { formaTask: { kind: 'reference' } }, [T('r1', 'A paper')]),
      ],
      detached: [note],
    },
  },
});
const topic = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const ids = (cards: { topic: RawTopic }[]): string[] => cards.map((c) => c.topic.id);
const ANY: CandidateFilter = { priorities: [], area: null, notDone: false };

// ---- rows by area: one row per main branch that has cards (map order), floating Nodes in a last row
{
  const s = make();
  setSprint(topic(s, 'trial'), 'now');
  setSprint(topic(s, 'tax'), 'now');
  setSprint(topic(s, 'read'), 'now');
  setSprint(topic(s, 'note'), 'now');
  const rows = sprintRows(s, 'now');
  assert.deepEqual(rows.map((r) => [r.areaId, r.title]), [['health', 'Health'], ['research', 'Research Project'], ['admin', 'Admin'], [null, 'Other']]);
  assert.deepEqual(ids(rows[0].columns.backlog), ['trial']);
  assert.deepEqual(ids(rows[1].columns.done), ['read']);
  assert.deepEqual(ids(rows[2].columns.wip), ['tax']);
  assert.deepEqual(ids(rows[3].columns.backlog), ['note'], 'a floating Node goes in the last row');
  // The rows hold exactly the cards of the columns.
  const flat = rows.flatMap((r) => [...r.columns.backlog, ...r.columns.wip, ...r.columns.done]);
  const cols = sprintColumns(s, 'now');
  assert.deepEqual(ids(flat).sort(), ids([...cols.backlog, ...cols.wip, ...cols.done]).sort());
  assert.deepEqual(sprintRows(s, 'next'), [], 'no cards, no rows');
  assert.deepEqual(sprintRows(s, 'old'), [], 'an ended Sprint is a record, not rows');
  delete note.formaTask; // the floating note is shared by every make()
  const only = make();
  setSprint(topic(only, 'tax'), 'now');
  assert.deepEqual(sprintRows(only, 'now').map((r) => r.title), ['Admin'], 'no Other row without floating cards');
}

// ---- the dates in the header
assert.equal(rangeText({ start: '2026-12-14', end: '2026-12-20' }), 'Mon 14 – Sun 20 Dec');
assert.equal(rangeText({ start: '2026-12-28', end: '2027-01-03' }), 'Mon 28 Dec 2026 – Sun 3 Jan 2027', 'across a year');
assert.equal(rangeText({ start: '2026-12-28', end: '2026-12-31' }), 'Mon 28 – Thu 31 Dec');
assert.equal(rangeText({ start: '2026-12-30', end: '2027-01-05' }), 'Wed 30 Dec 2026 – Tue 5 Jan 2027');

// ---- the cards of a Sprint
{
  const s = make();
  assert.deepEqual(sprintColumns(s, 'now'), { backlog: [], wip: [], done: [] }, 'nothing pinned: no cards');
  for (const id of ['trial', 'shoes', 'read', 'tax', 'rent']) setSprint(topic(s, id), 'now');
  setPriority(topic(s, 'shoes'), 3);
  setPriority(topic(s, 'trial'), 1);
  const c = sprintColumns(s, 'now');
  assert.deepEqual([ids(c.backlog), ids(c.wip), ids(c.done)], [['trial', 'shoes'], ['tax'], ['read', 'rent']], 'the status of each Node decides its column');
  assert.deepEqual(sprintTally(s, 'now'), { done: 2, total: 5 });
  const trial = c.backlog[0];
  assert.deepEqual([trial.title, trial.path, trial.priority, trial.area, trial.progress], ['Book trial class', 'Health › Gym plan', 1, 0, null]);
  assert.equal(c.done[0].path, 'Research Project › Literature Review');
  assert.equal(c.done[0].area, 1);
  // Another Sprint, and a Sprint that is not there, have none of these.
  assert.deepEqual(sprintColumns(s, 'next'), { backlog: [], wip: [], done: [] });
  assert.deepEqual(sprintColumns(s, 'nowhere'), { backlog: [], wip: [], done: [] });
}
{
  // Order inside a column: priority first (P1, P2, P3, none), then the order of the map.
  const s = make();
  for (const id of ['trial', 'shoes', 'search', 'crit', 'email']) setSprint(topic(s, id), 'now');
  setPriority(topic(s, 'email'), 2);
  setPriority(topic(s, 'crit'), 1);
  assert.deepEqual(ids(sprintColumns(s, 'now').backlog), ['crit', 'email', 'trial', 'shoes', 'search']);
}
{
  // A Node and its subtasks both pinned: one card, the outer one, and the subtasks are not counted twice.
  const s = make();
  for (const id of ['lit', 'search', 'read', 'email']) setSprint(topic(s, id), 'now');
  const c = sprintColumns(s, 'now');
  assert.deepEqual([ids(c.backlog), ids(c.wip), ids(c.done)], [['email'], ['lit'], []], 'the Node shows its roll-up: one task is Done of three');
  assert.deepEqual(c.wip[0].progress, { done: 1, total: 3 });
  assert.deepEqual(sprintTally(s, 'now'), { done: 0, total: 2 });
  // A subtask pinned to the other Sprint is its own card there.
  setSprint(topic(s, 'crit'), 'next');
  assert.deepEqual(ids(sprintColumns(s, 'next').backlog), ['crit']);
  // And a parent pinned to this Sprint does not hide a subtask pinned to the next one from the next.
  assert.deepEqual(sprintTally(s, 'next'), { done: 0, total: 1 });
}
{
  // A Node that gets subtasks later keeps its pin and shows as a card with Progress.
  const s = make();
  setSprint(topic(s, 'email'), 'now');
  (topic(s, 'email').children = { attached: [T('e1', 'Draft'), T('e2', 'Send')] });
  assert.deepEqual(sprintColumns(s, 'now').backlog[0].progress, { done: 0, total: 2 });
}
{
  // Reference material and the central Node take no card, even with a pin left on them; a note box can be a card.
  const s = make();
  setSprint(topic(s, 'refs'), 'now');
  setSprint(topic(s, 'r1'), 'now');
  setSprint(s.rootTopic, 'now');
  setSprint(topic(s, 'note'), 'now');
  const c = sprintColumns(s, 'now');
  assert.deepEqual(ids(c.backlog), ['note']);
  assert.equal(c.backlog[0].title, 'Shopping');
  assert.equal(c.backlog[0].path, '');
  assert.equal(c.backlog[0].area, -1, 'a floating note has no area');
}
{
  // The pins of an ended Sprint are its record, not cards of the open one; an unknown Sprint has no cards either.
  const s = make();
  setSprint(topic(s, 'rent'), 'old');
  assert.deepEqual(ids(sprintColumns(s, 'now').done), []);
}

// ---- the cards that can be added
{
  const s = make();
  setPriority(topic(s, 'trial'), 1);
  setPriority(topic(s, 'email'), 1);
  setPriority(topic(s, 'lit'), 1);
  setPriority(topic(s, 'shoes'), 3);
  setPriority(topic(s, 'tax'), 2);
  // Tasks (Nodes with no subtasks) and Nodes with a priority; no note box, no Reference, no central Node, nothing under Reference.
  assert.deepEqual(ids(candidates(s, 'now', ANY)), ['trial', 'lit', 'email', 'tax', 'shoes', 'search', 'read', 'crit', 'rent'],
    'priority first (P1, P2, P3, none), then the order of the map');
  assert.deepEqual(ids(candidates(s, 'now', { ...ANY, notDone: true })), ['trial', 'lit', 'email', 'tax', 'shoes', 'search', 'crit'], 'Not done leaves out Done');
  assert.deepEqual(ids(candidates(s, 'now', { ...ANY, priorities: [1] })), ['trial', 'lit', 'email']);
  assert.deepEqual(ids(candidates(s, 'now', { ...ANY, priorities: [1, 3] })), ['trial', 'lit', 'email', 'shoes'], 'two priorities: either one');
  assert.deepEqual(ids(candidates(s, 'now', { ...ANY, area: 'health' })), ['trial', 'shoes'], 'one area');
  assert.deepEqual(ids(candidates(s, 'now', { priorities: [1], area: 'research', notDone: true })), ['lit', 'email'], 'all of them together');
  // What is in a Sprint is not offered again: not the Node, not what is under it; and not what waits in the other Sprint.
  setSprint(topic(s, 'lit'), 'now');
  setSprint(topic(s, 'trial'), 'next');
  assert.deepEqual(ids(candidates(s, 'now', { ...ANY, notDone: true })), ['email', 'tax', 'shoes'], 'under a pinned Node: covered; pinned to the next Sprint: not offered');
  assert.deepEqual(ids(candidates(s, 'next', { ...ANY, notDone: true })), ['email', 'tax', 'shoes', 'search', 'crit'], 'offered to the next one: its subtasks, since their Node is in the current');
  // Pinned to an ended Sprint: the Node is free again.
  setSprint(topic(s, 'rent'), 'old');
  assert.ok(ids(candidates(s, 'now', ANY)).includes('rent'));
}
{
  assert.deepEqual(areaChoices(make()), [
    { id: 'health', title: 'Health' }, { id: 'research', title: 'Research Project' }, { id: 'admin', title: 'Admin' },
  ], 'the areas are the main branches; Reference is none');
  // A Node under a floating Node has no area, so only "all areas" finds it.
  const s = make();
  (s.rootTopic.children!.detached as RawTopic[]).push(T('fl', 'Loose', { position: { x: 0, y: 900 } }));
  assert.ok(ids(candidates(s, 'now', ANY)).includes('fl'));
  assert.ok(!ids(candidates(s, 'now', { ...ANY, area: 'health' })).includes('fl'));
}
{
  // The filter bar: a priority chip turns one priority on or off; an area that is gone means all areas.
  const f = toggledPriority(NO_FILTER, 1);
  assert.deepEqual(f.priorities, [1], 'P1 on');
  assert.deepEqual(toggledPriority(toggledPriority(f, 3), 1).priorities, [3], 'P3 on, P1 off again');
  assert.deepEqual(NO_FILTER.priorities, [], 'the shared start is not changed');
  const s = make();
  assert.equal(usableFilter(s, { ...NO_FILTER, area: 'health' }).area, 'health', 'an area that is still a main branch stays');
  assert.equal(usableFilter(s, { ...NO_FILTER, area: 'refs' }).area, null, 'Reference is no area to pick');
  assert.equal(usableFilter(s, { ...NO_FILTER, area: 'gone' }).area, null, 'a deleted branch: all areas');
  assert.equal(usableFilter(s, { ...NO_FILTER, area: 'gone', notDone: false }).notDone, false, 'the rest is kept');
}

// ---- subtasks on a card (the Node's child tasks, as a tree, Reference and hidden ones left out)
{
  const s = make();
  setSprint(topic(s, 'lit'), 'now');
  setSprint(topic(s, 'email'), 'now');
  topic(s, 'crit').formaTask = { hidden: true };
  topic(s, 'lit').children!.attached!.push({ id: 'refkid', title: 'Background', formaTask: { kind: 'reference' } });
  const first = sprintColumns(s, 'now');
  const lit = [...first.backlog, ...first.wip, ...first.done].find((c) => c.topic.id === 'lit')!;
  assert.deepEqual(lit.subs.map((x) => [x.id, x.title, x.status, x.leaf]), [['search', 'Search papers', 'backlog', true], ['read', 'Read papers', 'done', true]],
    'the tasks under the card in map order: no Reference, no hidden one');
  assert.deepEqual(sprintColumns(s, 'now').backlog.find((c) => c.topic.id === 'email')!.subs, [], 'a card with no tasks has no subtasks');
  // A subtask with tasks of its own keeps them, and its status is rolled up from them.
  topic(s, 'search').children = { attached: [T('s1', 'Scholar', { formaTask: { status: 'done' } }), T('s2', 'Arxiv', { formaTask: { status: 'done' } })] };
  const again = sprintColumns(s, 'now');
  const card = [...again.backlog, ...again.wip, ...again.done].find((c) => c.topic.id === 'lit')!;
  const search = card.subs[0];
  assert.equal(search.leaf, false);
  assert.equal(search.status, 'done', 'rolled up from its two done tasks');
  assert.deepEqual(search.subs.map((x) => x.id), ['s1', 's2']);
  // What is drawn under the card: open by default, the done ones folded into one "N done" line per list.
  topic(s, 's2').formaTask = { status: 'wip' };
  const cols = sprintColumns(s, 'now');
  const lit2 = [...cols.backlog, ...cols.wip, ...cols.done].find((c) => c.topic.id === 'lit')!;
  const rows2 = (over: Partial<typeof DEFAULT_DISPLAY> = {}, expanded = new Map<string, boolean>()) =>
    subRows(lit2.subs, 'lit', { ...DEFAULT_DISPLAY, ...over }, expanded)
      .map((r) => r.kind === 'sub' ? `${'  '.repeat(r.depth)}${r.sub.id}${r.arrow ? (r.open ? ' v' : ' >') : ''}` : r.kind === 'folded' ? `folded ${r.count}` : `${'  '.repeat(r.depth)}${r.unfolded ? 'v' : '>'} ${r.count} done`);
  assert.deepEqual(rows2(), ['search v', '  s2', '  > 1 done', '> 1 done'], 'default open; done ones fold, per list');
  assert.equal(lit2.subs[0].status, 'wip', 'search has a task in progress now');
  assert.deepEqual(rows2({ doneOpen: ['lit'] }), ['search v', '  s2', '  > 1 done', 'v 1 done', 'read'], 'the card\'s done line open');
  assert.deepEqual(rows2({ showDone: true }), ['search v', '  s1', '  s2', 'read'], 'Show done: nothing folds');
  assert.deepEqual(rows2({}, new Map([['search', false]])), ['search >', '> 1 done'], 'a subtask folded by hand hides its list');
  // A card folded by hand (its id in display.folded): one "N subtasks" line, whatever is done; only the card itself folds that way.
  assert.deepEqual(subRows(lit2.subs, 'lit', { ...DEFAULT_DISPLAY, folded: ['lit'] }, new Map()), [{ kind: 'folded', parent: 'lit', count: 2 }], 'the list is one line: 2 subtasks');
  assert.deepEqual(subRows(lit2.subs, 'lit', { ...DEFAULT_DISPLAY, folded: ['search'] }, new Map()).length, 4, 'a subtask id in the list folds nothing');
  assert.deepEqual(subRows([], 'lit', { ...DEFAULT_DISPLAY, folded: ['lit'] }, new Map()), [], 'no subtasks, no line');
  // A task whose only tasks are hidden still has its tick (nothing to open); a note box under it is no task.
  topic(s, 'read').children = { attached: [T('hid', 'Hidden one', { formaTask: { hidden: true } })] };
  const cols2 = sprintColumns(s, 'now');
  const lit3 = [...cols2.backlog, ...cols2.wip, ...cols2.done].find((c) => c.topic.id === 'lit')!;
  const read = lit3.subs.find((x) => x.id === 'read')!;
  assert.deepEqual([read.leaf, read.subs.length], [true, 0], 'listed none: it takes the tick');
  // A card that can be added shows no list: candidates carry no subtasks.
  assert.ok(candidates(s, 'next', ANY).every((c) => c.subs.length === 0), 'candidates draw no subtasks');
}
console.log('sprint cards ok');
