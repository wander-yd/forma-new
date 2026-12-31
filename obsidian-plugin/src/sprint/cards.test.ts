// The Sprint tab's data (S2): the cards of a Sprint, the cards that can be added, and the filter that finds them.
// No view in any of it. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, findTopic } from '../xmind';
import { textToNote } from '../note';
import { setPriority } from '../board/priority';
import { setSprint } from './model';
import { type CandidateFilter, NO_FILTER, areaChoices, candidateGroups, candidates, rangeText, foldAll, sprintColumns, sprintRows, sprintTally, subRows, SUB_ROW_LIMIT, toggledPriority, usableFilter } from './cards';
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

// ---- Add cards in groups by priority (docs/design/priority-as-time.md, PP1)
{
  const s = make();
  setPriority(topic(s, 'trial'), 1);
  setPriority(topic(s, 'email'), 2);
  setPriority(topic(s, 'shoes'), 3);
  setPriority(topic(s, 'crit'), 1);
  const found = () => candidates(s, 'now', NO_FILTER);
  const shape = (id: string) => candidateGroups(s, id, found()).map((g) => [g.priority, g.name, ids(g.cards), g.add]);
  assert.deepEqual(shape('now'), [
    [1, 'Sprint 3', ['trial', 'crit'], ['trial', 'crit']],
    [2, 'Sprint 4', ['email'], ['email']],
    [0, 'No priority', ['search', 'tax'], ['search', 'tax']],
    [3, 'Someday', ['shoes'], ['shoes']],
  ], 'P1 this Sprint, P2 the next, none, then Someday');
  assert.deepEqual(candidateGroups(s, 'next', found()).map((g) => [g.priority, g.name]), [[2, 'Sprint 4'], [1, 'Sprint 3'], [0, 'No priority'], [3, 'Someday']], "the box's own group comes first");
  assert.deepEqual(candidateGroups(s, 'now', found().filter((c) => c.priority === 2)).map((g) => g.priority), [2], 'a group with no card is left out');
  assert.deepEqual(candidateGroups(s, 'old', found()), [], 'an ended Sprint takes none');
  // A third open Sprint (two files or two devices each made the next one) still lists what it finds: neither P1 nor P2 is its own.
  const three = make();
  three.formaSprints = [...(three.formaSprints as object[]), { id: 'third', name: 'Sprint 5', start: '2026-12-28', end: '2027-01-03' }];
  setPriority(topic(three, 'email'), 2);
  setPriority(topic(three, 'trial'), 1);
  assert.deepEqual(candidateGroups(three, 'third', candidates(three, 'third', NO_FILTER)).map((g) => g.priority), [1, 2, 0]);
  // With no next Sprint yet, P2 says so.
  const alone = make();
  alone.formaSprints = (alone.formaSprints as { id: string }[]).filter((x) => x.id !== 'next');
  setPriority(topic(alone, 'email'), 2);
  assert.equal(candidateGroups(alone, 'now', candidates(alone, 'now', NO_FILTER))[0].name, 'Next Sprint');
  // A When with no day in the Sprint: last in its group and not taken by the group's Add. One that overlaps counts.
  topic(s, 'trial').formaDate = { in: '2027-02' };
  topic(s, 'crit').formaDate = { start: '2026-12-20', end: '2026-12-22' };
  const p1 = candidateGroups(s, 'now', found())[0];
  assert.deepEqual([ids(p1.cards), p1.add, [...p1.outside]], [['crit', 'trial'], ['crit'], ['trial']], 'the time wins over the priority');
  topic(s, 'crit').formaDate = { in: '2026-12' };
  assert.deepEqual(candidateGroups(s, 'now', found())[0].add, ['crit'], 'a month that holds the Sprint is not outside it');
  delete note.formaTask;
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
  // A subtask carries its tags (tags T2 follow-up): the first spelling of each, none when it has none.
  topic(s, 'read').labels = ['Waiting', 'urgent'];
  const tagged = sprintColumns(s, 'now');
  const litTagged = [...tagged.backlog, ...tagged.wip, ...tagged.done].find((c) => c.topic.id === 'lit')!;
  assert.deepEqual(litTagged.subs.map((x) => [x.id, x.tags]), [['search', []], ['read', ['Waiting', 'urgent']]], 'a subtask lists its tags');
  // A subtask with tasks of its own keeps them, and its status is rolled up from them.
  topic(s, 'search').children = { attached: [T('s1', 'Scholar', { formaTask: { status: 'done' } }), T('s2', 'Arxiv', { formaTask: { status: 'done' } })] };
  const again = sprintColumns(s, 'now');
  const card = [...again.backlog, ...again.wip, ...again.done].find((c) => c.topic.id === 'lit')!;
  const search = card.subs[0];
  assert.equal(search.leaf, false);
  assert.equal(search.status, 'done', 'rolled up from its two done tasks');
  assert.deepEqual(search.subs.map((x) => x.id), ['s1', 's2']);
  // What is drawn under the card: only its own tasks (a task with tasks of its own is closed), the done ones folded into one "N done" line per list.
  topic(s, 's2').formaTask = { status: 'wip' };
  const cols = sprintColumns(s, 'now');
  const lit2 = [...cols.backlog, ...cols.wip, ...cols.done].find((c) => c.topic.id === 'lit')!;
  const rows2 = (over: Partial<typeof DEFAULT_DISPLAY> = {}, expanded = new Map<string, boolean>()) =>
    subRows(lit2.subs, 'lit', { ...DEFAULT_DISPLAY, ...over }, expanded)
      .map((r) => r.kind === 'sub' ? `${'  '.repeat(r.depth)}${r.sub.id}${r.arrow ? (r.open ? ' v' : ' >') : ''}` : r.kind === 'folded' ? `folded ${r.count}` : r.kind === 'more' ? `+${r.count}` : r.kind === 'less' ? 'less' : `${'  '.repeat(r.depth)}${r.unfolded ? 'v' : '>'} ${r.count} done`);
  assert.deepEqual(rows2(), ['search >', '> 1 done'], 'default: the first level only; a task with tasks is closed; done ones fold, per list');
  assert.equal(lit2.subs[0].status, 'wip', 'search has a task in progress now');
  assert.deepEqual(rows2({}, new Map([['search', true]])), ['search v', '  s2', '  > 1 done', '> 1 done'], 'a task opened by hand shows its list');
  assert.deepEqual(rows2({ doneOpen: ['lit'] }), ['search >', 'v 1 done', 'read'], 'the card\'s done line open');
  assert.deepEqual(rows2({ showDone: true }), ['search >', 'read'], 'Show done: nothing folds');
  assert.deepEqual(rows2({ showDone: true }, new Map([['search', true]])), ['search v', '  s1', '  s2', 'read'], 'Show done and opened: nothing folds');
  assert.deepEqual(rows2({}, new Map([['search', false]])), ['search >', '> 1 done'], 'closed by hand is the default');
  // A card folded by hand (its id in foldedCards): one "N subtasks" line, whatever is done; only the card itself folds that way.
  assert.deepEqual(subRows(lit2.subs, 'lit', DEFAULT_DISPLAY, new Map(), ['lit']), [{ kind: 'folded', parent: 'lit', count: 2 }], 'the list is one line: 2 subtasks');
  assert.deepEqual(subRows(lit2.subs, 'lit', DEFAULT_DISPLAY, new Map(), ['search']).length, 2, 'a subtask id in the list folds nothing');
  assert.deepEqual(subRows([], 'lit', DEFAULT_DISPLAY, new Map(), ['lit']), [], 'no subtasks, no line');
  // A long list is cut after SUB_ROW_LIMIT lines with one "+N" line; a "+1" would save nothing, so one line over is shown whole.
  const many = (n: number): typeof lit2.subs => Array.from({ length: n }, (_, i) => ({ id: 'm' + i, title: 'M' + i, status: 'backlog' as const, leaf: true, tags: [], note: false, subs: [] }));
  const shape = (n: number, all: string[] = [], expanded = new Map<string, boolean>(), subs = many(n)) =>
    subRows(subs, 'big', DEFAULT_DISPLAY, expanded, [], new Set(all)).map((r) => r.kind === 'more' ? `+${r.count}` : r.kind === 'sub' ? r.sub.id : r.kind);
  assert.equal(shape(SUB_ROW_LIMIT).length, SUB_ROW_LIMIT, 'a list of exactly the limit is whole');
  assert.equal(shape(SUB_ROW_LIMIT + 1).length, SUB_ROW_LIMIT + 1, 'one line over is whole, not a "+1"');
  assert.equal(SUB_ROW_LIMIT, 5, 'a card stays short: five lines');
  assert.deepEqual(shape(SUB_ROW_LIMIT + 5), ['m0', 'm1', 'm2', 'm3', 'm4', '+5'], 'five over: the first five and "+5"');
  assert.deepEqual(shape(SUB_ROW_LIMIT + 5, ['big']).slice(-2), ['m9', 'less'], 'shown whole once the card is in allShown, with a line that cuts it again');
  assert.equal(shape(SUB_ROW_LIMIT + 5, ['big']).length, SUB_ROW_LIMIT + 6, 'every task and "Show less"');
  assert.equal(shape(SUB_ROW_LIMIT + 1, ['big']).length, SUB_ROW_LIMIT + 1, 'a list that is never cut has no "Show less"');
  assert.equal(shape(SUB_ROW_LIMIT + 5, ['other']).length, SUB_ROW_LIMIT + 1, 'another card in allShown changes nothing');
  // The lines of an opened task count too (the done line as one).
  const deep = many(4); deep[0] = { ...deep[0], leaf: false, subs: many(6).map((x) => ({ ...x, id: 'd' + x.id })) };
  assert.equal(shape(0, [], new Map(), deep).length, 4, 'closed: four lines, no "+N"');
  assert.deepEqual(shape(0, [], new Map([['m0', true]]), deep).slice(-2), ['dm3', '+5'], 'opened: 10 lines, cut at five');
  assert.deepEqual(subRows(many(20), 'big', DEFAULT_DISPLAY, new Map(), ['big'], new Set()), [{ kind: 'folded', parent: 'big', count: 20 }], 'folded by hand wins over the "+N"');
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

// ---- a page (docs/design/page-space.md section 3, rows 15-16): no main branches, so an area is a Node standing on the page
{
  const page = (): RawSheet => {
    const s = make();
    const r = s.rootTopic;
    r.formaPage = { created: '' };
    r.title = 'Trip';
    const lone = T('lone', 'Lone task', {}, []);
    r.children = {
      detached: [
        { ...T('admin', 'Admin', {}, [T('rent', 'Pay rent', { formaTask: { status: 'done' } }), T('tax', 'Tax form', { formaTask: { status: 'wip' } })]), position: { x: 0, y: 500 } },
        { ...T('health', 'Health', {}, [T('gym', 'Gym plan', {}, [T('trial', 'Book trial class')])]), position: { x: 0, y: 100 } },
        { ...note, position: { x: 400, y: 300 } },
        { ...lone, position: { x: 400, y: 900 } },
        { ...T('refs', 'Notes', { formaTask: { kind: 'reference' } }, [T('r1', 'A paper')]), position: { x: 0, y: 1200 } },
      ],
    };
    return s;
  };
  delete note.formaTask;
  const s = page();
  setSprint(topic(s, 'trial'), 'now');
  setSprint(topic(s, 'tax'), 'now');
  setSprint(topic(s, 'note'), 'now');
  setSprint(topic(s, 'lone'), 'now');
  const rows = sprintRows(s, 'now');
  assert.deepEqual(rows.map((r) => [r.areaId, r.title]), [['health', 'Health'], ['admin', 'Admin'], ['lone', 'Lone task'], [null, 'Other']], 'a row for each Node on the page that has cards, top first; a note box is in Other');
  assert.deepEqual(rows.map((r) => r.area), [0, 1, 2, -1], 'and the colour place is the Node\'s place among them');
  assert.deepEqual(ids(rows[0].columns.backlog), ['trial'], 'a task under a top-level Node is in its row');
  assert.deepEqual(ids(rows[2].columns.backlog), ['lone'], 'a top-level Node that is itself a card is its own area');
  assert.deepEqual(areaChoices(s), [
    { id: 'health', title: 'Health' }, { id: 'admin', title: 'Admin' }, { id: 'lone', title: 'Lone task' },
  ], 'the area picker: the Nodes on the page, no note box, no Reference');
  assert.ok(ids(candidates(s, 'next', { ...ANY, area: 'admin' })).includes('rent'), 'the filter by area finds what is under a top-level Node');
  assert.ok(!ids(candidates(s, 'next', { ...ANY, area: 'health' })).includes('rent'));
  // A mind map is as before (the first test above reads the same make()).
  assert.deepEqual(areaChoices(make()).map((a) => a.id), ['health', 'research', 'admin']);
  console.log('ok - Sprint areas on a page');
}

// ---- Collapse all / Expand all of a box
{
  const card = (id: string, subs: number, folded = false) => ({ topic: { id }, subs: Array(subs).fill({}), folded }) as unknown as Parameters<typeof foldAll>[0][number];
  const cards = [card('a', 2), card('b', 1), card('leaf', 0), card('note', 1, true)];
  assert.deepEqual(foldAll(cards, []), { collapse: true, next: ['a', 'b'] }, 'every card with tasks folds; a card in a note has no Node');
  assert.deepEqual(foldAll(cards, ['a']), { collapse: true, next: ['a', 'b'] }, 'one still open: the press folds the rest');
  assert.deepEqual(foldAll(cards, ['a', 'b', 'gone']), { collapse: false, next: ['gone'] }, 'all folded: the press opens them');
  assert.equal(foldAll([card('leaf', 0)], []), null, 'no card lists tasks: no button');
}
