// The Calendar look of a month (docs/design/google-calendar.md, C1): its weeks and days, which cell, bar or group each
// task stands in, and how many a full cell leaves to "+ N more". Run with `npm test`.
import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { DATE_KEY, whenOf } from '../when';
import { TASK_KEY } from '../board/model';
import { type CalendarPage, calendarPage, weeksOf } from './calendar';
import { movesTo } from './moves';

const TODAY = '2027-08-11';
const node = (title: string, when?: object, done = false): RawTopic => ({
  id: title, title, ...(when ? { [DATE_KEY]: when } : {}), ...(done ? { [TASK_KEY]: { status: 'done' } } : {}),
});
const sheet = (kids: RawTopic[]): RawSheet =>
  ({ id: 's', title: 's', rootTopic: { id: 'root', title: 'Master', children: { attached: kids } } }) as unknown as RawSheet;
const on = (start: string, end?: string): object => ({ start: `2027-${start}`, ...(end ? { end: `2027-${end}` } : {}) });

// The weeks: every one with a day of the calendar month, 4 to 6 of them.
assert.deepEqual(weeksOf('2027-08'), ['2027-07-26', '2027-08-02', '2027-08-09', '2027-08-16', '2027-08-23', '2027-08-30']);
assert.deepEqual(weeksOf('2027-02'), ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'], 'a February of four whole weeks');
assert.equal(weeksOf('2027-12').length, 5, 'a December: the last week runs into January');
assert.equal(weeksOf('2027-01')[0], '2026-12-28', 'a January that begins in the year before');

const map = sheet([
  node('Literature', { in: '2027-08' }),
  node('Gym plan', { in: '2027-W32' }),
  node('Late July', { in: '2027-W30' }),
  node('Mid July', { in: '2027-W29' }),
  node('Some July', { in: '2027-07' }),
  node('Before', on('07-28')),
  node('Swim', on('08-07'), true),
  node('Interviews', on('08-09', '08-13')),
  node('Lamp', on('08-14')),
  node('Trip', on('08-19', '08-24')),
  node('Rent', on('08-31')),
  node('Next month', on('09-01')),
  node('Too early', on('07-25')),
  node('Too late', on('09-06')),
]);
const page = calendarPage(map, '2027-08', TODAY);
const groups = (p: CalendarPage): string[] => p.groups.map((g) => `${g.name}: ${g.cards.map((c) => c.card.title).join(', ')}`);
/** Each day with something: its cards, and "+N" for what is left out. */
const cells = (p: CalendarPage): Record<string, string> => Object.fromEntries(p.weeks.flatMap((w) => w.days)
  .filter((d) => d.cards.length || d.more).map((d) => [d.day.slice(5), [...d.cards.map((c) => c.card.title), ...(d.more ? [`+${d.more}`] : [])].join(', ')]));
const bars = (p: CalendarPage): string[] => p.weeks.flatMap((w) => w.bars.map((b) => `${w.name} ${b.card.card.title} ${b.from}-${b.to} line ${b.line}${b.before ? ' <' : ''}${b.after ? ' >' : ''}`));

assert.deepEqual(groups(page), ['Any time in August: Literature', 'Any day in Jul W5: Late July', 'Any day in W2: Gym plan'], 'what has no day: the month\'s, then each week\'s; a week not shown is left out');
assert.deepEqual(page.weeks.map((w) => `${w.name}${w.out ? ' out' : ''}`), ['Jul W5 out', 'W1', 'W2', 'W3', 'W4', 'Sep W1 out'], 'a week of another month says which');
assert.deepEqual(cells(page), { '07-28': 'Before', '08-07': 'Swim', '08-14': 'Lamp', '08-31': 'Rent', '09-01': 'Next month' }, 'the days of the other months that are shown have their tasks too');
assert.deepEqual(bars(page), ['W2 Interviews 0-4 line 0', 'W3 Trip 3-6 line 0 >', 'W4 Trip 0-1 line 0 <'], 'days that go on are a bar, cut where the week ends');
const day = (p: CalendarPage, d: string) => p.weeks.flatMap((w) => w.days).find((x) => x.day === `2027-${d}`)!;
assert.deepEqual(['07-31', '08-01', '08-11', '09-01'].map((d) => { const x = day(page, d); return `${x.name}${x.out ? ' out' : ''}${x.current ? ' today' : ''}`; }),
  ['31 out', '1 Aug', '11 today', '1 Sep out']);
assert.equal(day(page, '08-10').lines, 1, 'a day under a bar keeps a line for it');

// A full cell: three lines in all, the last says how many more.
const busy = sheet([
  ...[1, 2, 3, 4].map((i) => node(`t${i}`, on('08-11'))),
  node('a', on('08-09', '08-13')), node('b', on('08-10', '08-12')), node('c', on('08-11', '08-12')),
  node('one', on('08-13')), node('two', on('08-13')),
  ...[1, 2, 3].map((i) => node(`s${i}`, on('08-25'))),
]);
const full = calendarPage(busy, '2027-08', TODAY);
assert.deepEqual(bars(full), ['W2 a 0-4 line 0', 'W2 b 1-3 line 1'], 'bars have two lines; a third is not drawn');
assert.deepEqual(cells(full), { '08-11': '+5', '08-12': '+1', '08-13': 'one, two', '08-25': 's1, s2, s3' }, '"+ N more" counts the bars left out too');
assert.equal(day(full, '08-09').more, 0);

// A third bar over two that end early is drawn on the days where a line is free again.
const later = calendarPage(sheet([node('a', on('08-09', '08-10')), node('b', on('08-09', '08-10')), node('c', on('08-10', '08-13'))]), '2027-08', TODAY);
assert.deepEqual(bars(later), ['W2 a 0-1 line 0', 'W2 b 0-1 line 1', 'W2 c 2-4 line 0 <'], 'it starts on its first day with a free line');
assert.deepEqual([day(later, '08-10').more, day(later, '08-11').more], [1, 0], 'only the day with no line left counts it');

// Bars that are done give way to those that are not, even when they started earlier.
const done = calendarPage(sheet([node('d1', on('08-09', '08-13'), true), node('d2', on('08-09', '08-13'), true), node('open', on('08-10', '08-12'))]), '2027-08', TODAY);
assert.deepEqual(bars(done).filter((b) => b.includes('open')), ['W2 open 1-3 line 0'], 'the task still to do is drawn');

// One branch only (Add view > Daywheel).
assert.deepEqual(groups(calendarPage(map, '2027-08', TODAY, new Set(['Lamp']))), ['Any time in August: ']);

// A small calendar lists every task of a day, those that go on over it first; its dots are the tasks of that day alone.
const titles = (cards: CalendarPage['weeks'][number]['days'][number]['all']): string => cards.map((c) => c.card.title).join(', ');
assert.deepEqual([titles(day(full, '08-11').all), titles(day(full, '08-11').own)], ['a, b, c, t1, t2, t3, t4', 't1, t2, t3, t4'], 'none left out, however full the cell');
assert.deepEqual([titles(day(page, '08-10').all), titles(day(page, '08-10').own)], ['Interviews', '']);

// Dragging. A bar moves by as far as the day it was taken hold of is carried, and stays as long.
const root = map.rootTopic;
const to = (id: string, column: string, any: boolean, grabbed?: string): unknown =>
  movesTo(root, [id], column, any, () => undefined, grabbed ? { id, day: `2027-${grabbed}` } : null)?.get(id) ?? null;
assert.deepEqual(to('Interviews', '2027-08-12', false, '08-11'), { start: '2027-08-10', end: '2027-08-14' }, 'from its third day, one day on');
assert.equal(to('Interviews', '2027-08-11', false, '08-11'), null, 'let go where it was taken: nothing changes');
assert.deepEqual(to('Interviews', '2027-08-30', false), { start: '2027-08-30', end: '2027-09-03' }, 'from elsewhere (a Node of the map) it starts on the day');
assert.equal(to('Interviews', '2027-W32', true, '08-11'), null, 'some time in a week would lose its deadline');
// A day of a week that is the next month's (the design's own example).
assert.deepEqual(to('Lamp', '2027-08-30', false, '08-14'), { start: '2027-08-30', end: '2027-08-30' });
assert.deepEqual(to('Lamp', '2027-W35', true), { in: '2027-W35' });
assert.ok(whenOf(root.children!.attached![0]), '(the map is not written to)');
