// The levels above the day (docs/design/planner-levels.md §4, step B2): which card stands in which column of a year, a
// quarter, a month and a week, what it says of its time, and the tasks of a day. Run with `npm test`.
import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, attached } from '../xmind';
import { DATE_KEY, childrenOf, spanOf } from '../when';
import { SPRINTS_KEY } from '../sprint/model';
import { TASK_KEY } from '../board/model';
import { noteText, setNoteText, turnIntoNote } from '../note';
import { levelFor, withLevel } from './levelkeep';
import { type LevelCard, besideLabel, besides, branchIds, dayTasks, leftOver, levelPage, rangeLabel, timeIn, untimedCards } from './levels';
import { NO_FILTER } from '../sprint/cards';

const TODAY = '2027-08-09';
type Extra = { when?: object; done?: boolean; p?: number; sprint?: string; ref?: boolean; kids?: RawTopic[] };
const node = (title: string, x: Extra = {}): RawTopic => ({
  id: title, title,
  ...(x.when ? { [DATE_KEY]: x.when } : {}),
  ...(x.done || x.sprint || x.ref ? { [TASK_KEY]: { ...(x.done ? { status: 'done' } : {}), ...(x.sprint ? { sprint: x.sprint } : {}), ...(x.ref ? { kind: 'reference' } : {}) } } : {}),
  ...(x.p ? { markers: [{ markerId: `priority-${x.p}` }] } : {}),
  ...(x.kids ? { children: { attached: x.kids } } : {}),
});
const sheet = (kids: RawTopic[], sprints: object[] = []): RawSheet =>
  ({ id: 's', title: 's', rootTopic: { id: 'root', title: 'Master', children: { attached: kids } }, ...(sprints.length ? { [SPRINTS_KEY]: sprints } : {}) }) as unknown as RawSheet;
/** "Title [time] flags" of each card. */
const say = (c: LevelCard): string => c.card.title + (c.time ? ` [${c.time.text}${c.time.late ? ' !' : ''}]` : '') + (c.shadow ? ' ~' : '') + (c.pinned ? ' pin' : '') + (c.card.status === 'done' ? ' done' : '');
const page = (s: RawSheet, key: string, today = TODAY): Record<string, string[]> =>
  Object.fromEntries(levelPage(s, key, today).filter((c) => c.cards.length).map((c) => [c.name, c.cards.map(say)]));

// The example of the design (levels.png), page by page.
const map = sheet([
  node('Academic', { kids: [
    node('Thesis', { kids: [
      node('Thesis chapter 2', { when: { in: '2027-Q3' }, p: 1, kids: [node('Read'), node('Write', { done: true })] }),
      node('Interviews', { when: { start: '2027-08-09', end: '2027-08-20' } }),
      node('Ethics form', { when: { start: '2027-08-09' } }),
    ] }),
    node('Literature review', { when: { in: '2027-08' } }),
    node('Submit thesis', { when: { in: '2027-Q4' } }),
  ] }),
  node('Admin', { kids: [node('Tax form', { when: { in: '2027-07' }, done: true }), node('Renew passport', { when: { in: '2027-W32' } }), node('Old rules', { when: { in: '2027-08' }, ref: true })] }),
  node('Health', { kids: [node('Learn to swim', { when: { in: '2027' } }), node('Gym', { when: { start: '2027-08-13' } }), node('No time')] }),
]);
assert.deepEqual(page(map, '2027'), {
  'Any time in 2027': ['Learn to swim'],
  Q3: ['Thesis chapter 2', 'Literature review [August]', 'Interviews [9 – 20 Aug]', 'Renew passport [Aug W2]', 'Ethics form [Mon 9 Aug]', 'Gym [Fri 13 Aug]', 'Tax form [July] done'],
  Q4: ['Submit thesis'],
}, 'the year: each Node once, in its quarter, done ones last');
assert.deepEqual(page(map, '2027-Q3'), {
  'Any time in Q3': ['Thesis chapter 2'],
  July: ['Tax form done'],
  August: ['Literature review', 'Interviews [9 – 20 Aug]', 'Renew passport [W2]', 'Ethics form [Mon 9]', 'Gym [Fri 13]'],
}, 'the quarter: a time says only what the column does not');
assert.deepEqual(page(map, '2027-08'), {
  'Any time in August': ['Literature review'],
  W2: ['Interviews [to 20 Aug]', 'Renew passport', 'Ethics form [Mon 9]', 'Gym [Fri 13]'],
  W3: ['Interviews [to 20 Aug] ~'],
}, 'the month: days over two weeks stand in the first, a shadow in the next');
assert.deepEqual(page(map, '2027-W32'), {
  'Any day in W2': ['Renew passport'],
  Mon: ['Interviews [to 20 Aug]', 'Ethics form'],
  Tue: ['Interviews [to 20 Aug] ~'], Wed: ['Interviews [to 20 Aug] ~'], Thu: ['Interviews [to 20 Aug] ~'],
  Fri: ['Interviews [to 20 Aug] ~', 'Gym'],
  Sat: ['Interviews [to 20 Aug] ~'], Sun: ['Interviews [to 20 Aug] ~'],
}, 'the week');
assert.deepEqual(page(map, '2027-W33').Mon, ['Interviews [to 20 Aug]'], 'the week after: it stands in the first column, no shadow');
assert.deepEqual(page(map, '2028'), {}, 'another year is empty');

// Columns: names, days, and where today is.
const heads = (key: string, today = TODAY): string[] => levelPage(map, key, today).map((c) => `${c.name}|${c.sub}${c.current ? '*' : ''}`);
assert.deepEqual(heads('2027'), ['Any time in 2027|', 'Q1|Jan – Mar', 'Q2|Apr – Jun', 'Q3|Jul – Sep*', 'Q4|Oct – Dec']);
assert.deepEqual(heads('2027-Q3'), ['Any time in Q3|', 'July|5 weeks', 'August|4 weeks*', 'September|5 weeks']);
assert.deepEqual(heads('2027-08'), ['Any time in August|', 'W1|2 – 8', 'W2|9 – 15*', 'W3|16 – 22', 'W4|23 – 29']);
assert.equal(heads('2027-07')[1], 'W1|28 Jun – 4 Jul', 'a week in two months says both');
assert.deepEqual(heads('2027-W32').slice(0, 3), ['Any day in W2|', 'Mon|9*', 'Tue|10']);
assert.ok(!heads('2027-07').some((h) => h.endsWith('*')), 'today is in no column of another month');

// What a card holds: its tick, its progress, where it lives.
const card = (key: string, title: string): LevelCard => levelPage(map, key, TODAY).flatMap((c) => c.cards).find((c) => c.card.title === title)!;
assert.deepEqual([card('2027-Q3', 'Thesis chapter 2').ticks, card('2027-Q3', 'Thesis chapter 2').card.progress], [false, { done: 1, total: 2 }], 'a Node with tasks has no tick but a count');
assert.deepEqual([card('2027-Q3', 'Ethics form').ticks, card('2027-Q3', 'Ethics form').card.path], [true, 'Academic › Thesis']);
assert.equal(card('2027-W32', 'Interviews').ticks, true);

// Words of a time in a column.
assert.equal(timeIn({ in: '2027-Q3' }, '2027-Q3', '2027'), null);
assert.equal(timeIn({ start: '2027-08-30', end: '2027-08-30' }, '2027-09', '2027-Q3'), 'Mon 30 Aug', 'a day of the month before, in the first week of September');
assert.equal(timeIn({ start: '2027-08-10', end: '2027-08-12' }, '2027-W32', '2027-08'), '10 – 12 Aug', 'days inside a week say both ends');
assert.equal(timeIn({ start: '2027-08-11', end: '2027-08-13' }, '2027-08-11', '2027-W32'), 'to 13 Aug');
assert.equal(timeIn({ in: '2028-08' }, '2028-Q3', '2028'), 'August', 'the year of the page is not said again');
assert.equal(timeIn({ start: '2027-12-30', end: '2028-01-05' }, '2027-Q4', '2027'), '30 Dec 2027 – 5 Jan 2028');

// A time outside that of the Node above is red, and always said.
const late = sheet([node('Trip', { when: { in: '2027-07' }, kids: [node('Book flights', { when: { in: '2027-08' } })] })]);
assert.deepEqual(page(late, '2027-08'), { 'Any time in August': ['Book flights [August !]'] });

// The Sprint of the week (owner choice 2): its cards come by themselves, with the pin, until they have a day.
const sprint = { id: 'sp', name: 'Sprint 1', start: '2027-08-09', end: '2027-08-15' };
const week = sheet([node('Work', { kids: [
  node('No day', { sprint: 'sp', kids: [node('Part', { sprint: 'sp' })] }),
  node('On Tuesday', { sprint: 'sp', when: { start: '2027-08-10' } }),
  node('This month', { sprint: 'sp', when: { in: '2027-08' } }),
  node('This week', { sprint: 'sp', when: { in: '2027-W32' } }),
  node('Next month', { sprint: 'sp', when: { in: '2027-09' } }),
  node('Last week', { sprint: 'sp', when: { start: '2027-08-04' } }),
  node('Finished', { sprint: 'sp', done: true }),
  node('Not in it', {}),
] })], [sprint]);
assert.deepEqual(page(week, '2027-W32'), {
  'Any day in W2': ['This month [August] pin', 'This week pin', 'No day pin', 'Finished pin done'],
  Tue: ['On Tuesday pin'],
}, 'a Sprint card with no day is in Any day; one planned for another time is not of this week');
assert.deepEqual(page(week, '2027-W33'), {}, 'the week after has none of them');
assert.deepEqual(page(week, '2027-08'), {
  'Any time in August': ['This month pin'], W1: ['Last week [Wed 4] pin'], W2: ['This week pin', 'On Tuesday [Tue 10] pin'],
}, 'only the week shows a Sprint by itself: the month has the ones with a time');
assert.deepEqual(page(sheet([node('A', { sprint: 'sp' })], [{ ...sprint, ended: '2027-08-12' }]), '2027-W32'), {}, 'an ended Sprint is a record: it shows none');

// A day: what is on it, and what may be done on any day of its week.
const day = (s: RawSheet, d: string): [string[], string[]] => { const t = dayTasks(s, d, TODAY); return [t.own.map(say), t.week.map(say)]; };
assert.deepEqual(day(map, '2027-08-09'), [['Interviews [to 20 Aug]', 'Ethics form'], ['Renew passport']]);
assert.deepEqual(day(map, '2027-08-20'), [['Interviews [to 20 Aug]'], []], 'the last day still has it');
assert.deepEqual(day(map, '2027-08-21'), [[], []]);
assert.deepEqual(day(week, '2027-08-10'), [['On Tuesday pin'], ['This month [August] pin', 'This week pin', 'No day pin']], 'done ones are not offered for any day');
assert.deepEqual(day(week, '2027-08-11'), [[], ['This month [August] pin', 'This week pin', 'No day pin']], 'one planned for Tuesday is not offered on Wednesday');

// A Node folded into a note box keeps its time in the note's record: it still shows, as a card without a Node.
const folded = sheet([]);
folded.rootTopic.children = { attached: [], detached: [{ ...node('Plan', { kids: [node('Pack', { when: { start: '2027-08-12' } }), node('Tickets', { sprint: 'sp' })] }), position: { x: 0, y: 0 } } as RawTopic] };
folded[SPRINTS_KEY] = [sprint];
turnIntoNote(folded, 'Plan');
const folds = levelPage(folded, '2027-W32', TODAY).flatMap((c) => c.cards.map((x) => `${c.name}: ${say(x)}${x.ticks ? ' tick' : ''}${x.card.folded ? ' folded' : ''}`));
assert.deepEqual(folds, ['Any day in W2: Tickets pin folded', 'Thu: Pack folded']);
// The note's text is typed in afterwards: a line that is gone is no card, a line written anew has its new words.
const plan = (folded.rootTopic.children!.detached as RawTopic[])[0], names = (): string[] => levelPage(folded, '2027-W32', TODAY).flatMap((c) => c.cards.map((x) => x.card.title));
const words = noteText(plan);
setNoteText(plan, words.replace('Pack', 'Pack bags'));
assert.deepEqual(names(), ['Tickets', 'Pack bags']);
setNoteText(plan, words.split('\n').filter((l) => !l.includes('Pack')).join('\n'));
assert.deepEqual(names(), ['Tickets'], 'a line that was deleted');
setNoteText(plan, words);
assert.deepEqual(names(), ['Tickets', 'Pack'], 'typed again');
// The same for a Node of the tree with levels under it, and with a new line above them.
const deep = sheet([node('Move', { kids: [node('Before', { kids: [node('Boxes', { when: { start: '2027-08-10' } }), node('Van', { when: { start: '2027-08-11' } })] }), node('After')] })]);
turnIntoNote(deep, 'Move');
const move = attached(deep.rootTopic)[0], left = (): string[] => levelPage(deep, '2027-W32', TODAY).flatMap((c) => c.cards.map((x) => x.card.title));
assert.deepEqual(left(), ['Boxes', 'Van']);
const said = noteText(move).split('\n');
setNoteText(move, [said[0], said[1].replace('Before', 'Ask Sam'), ...said.slice(1).filter((l) => !l.includes('Boxes'))].join('\n'));
assert.deepEqual(left(), ['Van']);

// The path's list, and the days beside it.
assert.deepEqual(besides('2027-08'), ['2027-07', '2027-08', '2027-09']);
assert.deepEqual(besides('2027'), ['2025', '2026', '2027', '2028', '2029', '2030']);
assert.deepEqual(['2027-Q3', '2027-08', '2027-W32', '2027-08-09'].map(besideLabel), ['Q3 Jul – Sep', 'August', 'W2  9 – 15 Aug', 'Mon 9']);
assert.deepEqual(['2027', '2027-Q3', '2027-W32', '2027-08-09'].map(rangeLabel), ['4 Jan 2027 – 2 Jan 2028', '28 Jun – 3 Oct', '9 – 15 Aug', '']);

// Every day of a year, at every level: a card with that day is on the page once, in the column that holds the day.
for (let y = 2026; y <= 2027; y++) for (const q of childrenOf(String(y))) for (const m of childrenOf(q)) for (const w of childrenOf(m)) for (const d of childrenOf(w)) {
  const one = sheet([node('X', { when: { start: d } })]);
  for (const key of [String(y), q, m, w]) {
    const at = levelPage(one, key, d).filter((c) => c.cards.length);
    assert.equal(at.length, 1, `${d} on ${key}`);
    const span = spanOf(at[0].key);
    assert.ok(!at[0].any && at[0].current && at[0].cards.length === 1 && span.start <= d && d <= span.end, `${d} on ${key}`);
  }
}

// The level a box was left on, on this device: the ones used last, and a store with anything else in it is no harm.
let kept: string | null = null;
assert.equal(levelFor(kept, 'a'), 'day', 'a new box shows the day');
assert.equal(levelFor(kept, 'a', 'month'), 'month', 'a view of a branch shows the month');
kept = withLevel(withLevel(kept, 'a', 'week'), 'b', 'year');
kept = withLevel(kept, 'a', 'month');
assert.deepEqual([levelFor(kept, 'a'), levelFor(kept, 'b')], ['month', 'year']);
for (let i = 0; i < 40; i++) kept = withLevel(kept, `x${i}`, 'week');
assert.deepEqual([levelFor(kept, 'x39'), levelFor(kept, 'a'), (JSON.parse(kept!) as unknown[]).length], ['week', 'day', 30]);
for (const bad of ['', '{}', '[1,["a"],["a","soon"]]', 'null']) assert.equal(levelFor(bad, 'a'), 'day', bad);

console.log('ok - planner levels');

{ // Add view > Daywheel (docs/design/add-view.md, V5): only the Nodes of one branch, on every page.
  const titles = (cards: readonly LevelCard[]): string[] => cards.map((c) => c.card.title);
  const root = map.rootTopic;
  const thesis = branchIds(root, 'Thesis')!;
  assert.deepEqual([...thesis], ['Thesis', 'Thesis chapter 2', 'Read', 'Write', 'Interviews', 'Ethics form']);
  assert.equal(branchIds(root, 'root'), null, 'the branch of the central Node is the whole map');
  const all = (only: ReadonlySet<string>, key: string): string[] => levelPage(map, key, TODAY, only).flatMap((c) => titles(c.cards)).sort();
  assert.deepEqual(all(thesis, '2027'), ['Ethics form', 'Interviews', 'Thesis chapter 2']);
  assert.deepEqual(all(branchIds(root, 'Admin')!, '2027'), ['Renew passport', 'Tax form']);
  assert.deepEqual(titles(dayTasks(map, TODAY, TODAY, thesis).own), ['Interviews', 'Ethics form']);
  assert.deepEqual(titles(dayTasks(map, TODAY, TODAY, thesis).week), []);

  // A Sprint's cards, and what was not done, are the branch's too.
  const inSprint = sheet([
    node('A', { kids: [node('mine', { sprint: 'sp' }), node('late', { when: { in: '2027-07' } })] }),
    node('B', { kids: [node('other', { sprint: 'sp' }), node('old', { when: { in: '2027-07' } })] }),
  ], [{ id: 'sp', name: 'S', start: '2027-08-09', end: '2027-08-22' }]);
  const a = branchIds(inSprint.rootTopic, 'A')!;
  assert.deepEqual(levelPage(inSprint, '2027-W32', TODAY, a).flatMap((c) => titles(c.cards)), ['mine']);
  assert.deepEqual(titles(leftOver(inSprint, '2027-08', TODAY, a)!.cards), ['late']);

  // Add cards lists the branch's Nodes with no time. A time on a Node above the branch holds none of them back.
  const under = sheet([node('Top', { when: { in: '2027' }, kids: [node('Part', { kids: [node('loose')] })] }), node('Else')]);
  const part = branchIds(under.rootTopic, 'Part')!;
  assert.deepEqual(titles(untimedCards(under, NO_FILTER, new Set(), part)), ['loose']);
  assert.deepEqual(titles(untimedCards(under, NO_FILTER, new Set())), ['Else']);
}
