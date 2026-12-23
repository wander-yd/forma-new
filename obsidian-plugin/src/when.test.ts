// A Node's time (docs/design/planner-levels.md §3 and §10, step A1): the periods, how the time is kept on the topic, the
// days of a branch, where a time stands on a page, and the words. Run with `npm test`.
import assert from 'node:assert/strict';
import { clone } from './core/ids';
import { addDays, daysBetween, weekday } from './core/days';
import { type RawSheet, type RawTopic, type XmindDoc, attached, findTopic } from './xmind';
import { copyTopics, materialize } from './paste';
import { turnIntoMap, turnIntoNote } from './note';
import { mergeMaps } from './store/merge';
import { expandDoc, foldSheets } from './store/fold';
import { DATE_KEY, LEVELS, type When, branchDays, childrenOf, columnOf, isOver, levelOf, nextTo, parentOf, periodAt, periodLabel, setWhen, spanOf, whenLabel, whenOf } from './when';

// ------------------------------------------------------------------ periods

for (const [key, level] of [['2027', 'year'], ['2027-Q3', 'quarter'], ['2027-08', 'month'], ['2027-W32', 'week'], ['2026-W53', 'week'], ['2027-08-09', 'day']] as const) assert.equal(levelOf(key), level);
for (const bad of ['2027-W53', '2027-W00', '2027-Q5', '2027-Q0', '2027-13', '2027-00', '2027-W3', '27', '0027', '2027-02-30', '2027-Q3 ', '', null, undefined, 2027]) assert.equal(levelOf(bad), null, String(bad));

// The examples the owner confirmed (planner-levels.md, rule 1).
assert.deepEqual(spanOf('2027-08'), { start: '2027-08-02', end: '2027-08-29' });
assert.deepEqual(spanOf('2027'), { start: '2027-01-04', end: '2028-01-02' });
assert.deepEqual(spanOf('2027-W32'), { start: '2027-08-09', end: '2027-08-15' });
const path = (day: string): string => LEVELS.map((l) => periodLabel(periodAt(l, day))).join(' › ');
assert.equal(path('2027-08-09'), '2027 › Q3 › August › W2 › Mon 9');
assert.equal(path('2027-08-01'), '2027 › Q3 › July › W5 › Sun 1');
assert.equal(path('2027-08-30'), '2027 › Q3 › September › W1 › Mon 30');
assert.equal(path('2027-01-01'), '2026 › Q4 › December › W5 › Fri 1');
assert.deepEqual(childrenOf('2027'), ['2027-Q1', '2027-Q2', '2027-Q3', '2027-Q4']);
assert.deepEqual(childrenOf('2027-Q3'), ['2027-07', '2027-08', '2027-09']);
assert.deepEqual(childrenOf('2027-08'), ['2027-W31', '2027-W32', '2027-W33', '2027-W34']);
assert.equal(childrenOf('2027-W32').length, 7);
assert.deepEqual(childrenOf('2027-08-09'), []);
assert.equal(parentOf('2027'), null);
assert.equal(nextTo('2027-Q4', 1), '2028-Q1');
assert.equal(nextTo('2027-01', -1), '2026-12');
assert.equal(nextTo('2026-W53', 1), '2027-W01');
assert.equal(nextTo('2027-03-01', -1), '2027-02-28');
assert.throws(() => spanOf('soon'), RangeError);
for (const key of ['9999', '9999-Q4', '9999-12', '9999-W52']) assert.ok(childrenOf(key).length > 0 && spanOf(key).end <= '9999-12-31', 'the last year that can be written ends');

/** The ISO week of a day, worked out another way: the Thursday's place in its year. */
const isoWeek = (day: string): string => {
  const thu = addDays(day, 3 - weekday(day));
  return `${thu.slice(0, 4)}-W${String(Math.floor(daysBetween(`${thu.slice(0, 4)}-01-01`, thu) / 7) + 1).padStart(2, '0')}`;
};
// Every day of 2020 to 2040 is in one period of each level, and each of those is in the one above.
for (let day = '2020-01-01'; day <= '2040-12-31'; day = addDays(day, 1)) {
  assert.equal(periodAt('week', day), isoWeek(day), day);
  let below = day;
  for (const level of [...LEVELS].reverse()) {
    const key = periodAt(level, day), { start, end } = spanOf(key);
    assert.equal(levelOf(key), level, key);
    assert.ok(start <= day && day <= end, `${day} in ${key}`);
    if (level !== 'day') assert.equal(parentOf(below), key, `${below} is under ${key}`);
    below = key;
  }
}
// The periods below one fill it with no gap and no day twice; the next one starts the day after.
for (const level of LEVELS) {
  for (let key = periodAt(level, '2020-01-01'); key < '2041'; key = nextTo(key, 1)) {
    const { start, end } = spanOf(key), kids = childrenOf(key);
    let day = start;
    for (const k of kids) { assert.equal(spanOf(k).start, day, `${k} in ${key}`); assert.equal(parentOf(k), key); day = addDays(spanOf(k).end, 1); }
    if (kids.length) assert.equal(day, addDays(end, 1), key);
    if (level === 'month') assert.ok(kids.length === 4 || kids.length === 5, `${key} has ${kids.length} weeks`);
    const next = nextTo(key, 1);
    assert.equal(spanOf(next).start, addDays(end, 1), key);
    assert.equal(nextTo(next, -1), key);
  }
}

// ------------------------------------------------------------------ on the topic

const T = (id: string, date?: unknown, kids: RawTopic[] = []): RawTopic => ({ id, title: id, ...(date === undefined ? {} : { [DATE_KEY]: date }), ...(kids.length ? { children: { attached: kids } } : {}) });
const read = (date: unknown): When | null => whenOf(T('a', date));

assert.equal(whenOf(T('a')), null);
assert.deepEqual(read({ in: '2027-Q3' }), { in: '2027-Q3' });
assert.deepEqual(read({ start: '2027-08-09' }), { start: '2027-08-09', end: '2027-08-09' });
assert.deepEqual(read({ start: '2027-08-09', end: '2027-08-20' }), { start: '2027-08-09', end: '2027-08-20' });
assert.deepEqual(read({ start: '2027-08-09T14:00', end: '2027-08-20T15:30' }), { start: '2027-08-09', end: '2027-08-20' }, 'a time of day is for later');
assert.deepEqual(read({ start: '2027-08-09', in: '2027-Q3' }), { start: '2027-08-09', end: '2027-08-09' }, 'the start counts');
// Damaged by hand: read as well as it can be.
assert.deepEqual(read({ start: '2027-08-09', end: '2027-08-01' }), { start: '2027-08-09', end: '2027-08-09' });
assert.deepEqual(read({ start: '2027-08-09', end: 7 }), { start: '2027-08-09', end: '2027-08-09' });
assert.deepEqual(read({ start: 'soon', in: '2027-W32' }), { in: '2027-W32' });
for (const bad of [null, 7, 'soon', [], {}, { in: '2027-W53' }, { in: '2027-08-09' }, { in: 3 }, { start: '2027-02-30' }, { end: '2027-08-20' }]) assert.equal(read(bad), null, JSON.stringify(bad));

{
  const t = T('a');
  assert.equal(setWhen(t, null), false);
  assert.equal(setWhen(t, { in: '2027-Q3' }), true);
  assert.deepEqual(t[DATE_KEY], { in: '2027-Q3' });
  assert.equal(setWhen(t, { in: '2027-Q3' }), false, 'the same again is no change');
  assert.equal(setWhen(t, { in: '2027-08-09' }), true);
  assert.deepEqual(t[DATE_KEY], { start: '2027-08-09' }, 'a day is written as a day, and the period is gone');
  assert.equal(setWhen(t, { start: '2027-08-09', end: '2027-08-20' }), true);
  assert.deepEqual(t[DATE_KEY], { start: '2027-08-09', end: '2027-08-20' });
  const before = clone(t);
  for (const bad of [{ in: 'soon' }, { in: '2027-W53' }, { start: '2027-08-20', end: '2027-08-09' }, { start: '2027-08-09', end: '' }, { start: '2027-02-30', end: '2027-03-01' }]) assert.equal(setWhen(t, bad), false);
  assert.deepEqual(t, before, 'nothing written for no time');
  assert.equal(setWhen(t, null), true);
  assert.deepEqual(t, T('a'), 'no trace');
}
{
  // What a newer Forma writes: its other fields stay while the time changes, and the file is not touched for the same time.
  const t = T('a', { start: '2027-08-09T14:00', every: 'week' });
  assert.equal(setWhen(t, { start: '2027-08-09', end: '2027-08-09' }), false);
  assert.deepEqual(t[DATE_KEY], { start: '2027-08-09T14:00', every: 'week' });
  assert.equal(setWhen(t, { in: '2027-W33' }), true);
  assert.deepEqual(t[DATE_KEY], { every: 'week', in: '2027-W33' });
  const odd = T('a', { after: 'b' });
  assert.equal(setWhen(odd, null), false, 'what it cannot read it does not take away');
  assert.deepEqual(odd[DATE_KEY], { after: 'b' });
}

// The time stays with its Node through everything that moves a Node about.
const DATED = { start: '2027-08-09', end: '2027-08-20' };
const dates = (t: RawTopic, out: Record<string, unknown> = {}): Record<string, unknown> => { if (t[DATE_KEY]) out[t.title!] = t[DATE_KEY]; for (const l of Object.values(t.children ?? {})) (l as RawTopic[]).forEach((k) => dates(k, out)); return out; };
const sheet = (): RawSheet => ({
  id: 's',
  rootTopic: { id: 'root', title: 'Root', children: { detached: [{ ...T('Thesis', { in: '2027-Q3' }, [T('Draft', DATED), T('Print')]), position: { x: 0, y: 0 } }] } },
});
{
  const s = sheet(), all = dates(s.rootTopic);
  assert.deepEqual(all, { Thesis: { in: '2027-Q3' }, Draft: DATED });
  const [note] = turnIntoNote(s, 'Thesis');
  assert.deepEqual(whenOf(findTopic(s.rootTopic, note)!), { in: '2027-Q3' }, 'a note box has a time too');
  turnIntoMap(s, note, true);
  assert.deepEqual(dates(s.rootTopic), all, 'Back to note and back');
  const [copy] = materialize(copyTopics(s, ['Thesis']), s).topics;
  assert.deepEqual(dates(copy), all, 'copied');
}
{
  // A branch shown from an .md: the file holds the words, the .forma the times.
  const s = sheet(), t = findTopic(s.rootTopic, 'Thesis')!;
  delete t.children;
  t.formaDoc = { file: 'Thesis.md', view: 'branch' };
  expandDoc(s, t, '- Draft\n- Print\n', 1);
  const draft = attached(t).find((k) => k.title === 'Draft')!;
  setWhen(draft, { in: '2027-W32' });
  const [{ text }] = foldSheets([s]);
  assert.ok(!text.includes('2027'), 'no time in the .md');
  expandDoc(s, findTopic(s.rootTopic, 'Thesis')!, text, 2);
  assert.deepEqual(dates(s.rootTopic), { Thesis: { in: '2027-Q3' }, Draft: { in: '2027-W32' } });
}
{
  // Two devices give one Node another time: one of the two, never a mix of both.
  const doc = (when: When): XmindDoc => { const s = sheet(); setWhen(findTopic(s.rootTopic, 'Draft')!, when); return { sheets: [s], entries: {} }; };
  const base = doc({ start: '2027-08-09', end: '2027-08-20' }), mine = doc({ in: '2027-09' }), theirs = doc({ start: '2027-08-16', end: '2027-08-27' });
  const m = mergeMaps(base, mine, theirs, 'mine');
  assert.deepEqual(findTopic(m.doc.sheets[0].rootTopic, 'Draft')![DATE_KEY], { in: '2027-09' });
  assert.deepEqual(m.clashes.map((c) => [c.id, c.what]), [['Draft', DATE_KEY]]);
}

// ------------------------------------------------------------------ a branch, a page

assert.equal(branchDays(T('p', undefined, [T('a'), T('b')])), null);
assert.deepEqual(branchDays(T('p', undefined, [T('a', { start: '2027-08-09' }), T('b', undefined, [T('c', { in: '2027-W35' })])])), { start: '2027-08-09', end: '2027-09-05' }, 'from the first start to the last end, at any depth');
assert.deepEqual(branchDays(T('p', { in: '2027-08' }, [T('a', { start: '2027-10-01' })])), spanOf('2027-08'), 'its own time wins');
assert.deepEqual(branchDays(T('p', undefined, [T('a', { start: '2027-08-09' }, [T('c', { start: '2027-12-01' })])])), { start: '2027-08-09', end: '2027-08-09' }, 'a Node with a time stands for what is under it');

assert.ok(!isOver({ start: '2027-08-09', end: '2027-08-20' }, '2027-08-20'), 'the deadline is not over');
assert.ok(isOver({ start: '2027-08-09', end: '2027-08-20' }, '2027-08-21'));
assert.ok(!isOver({ in: '2027-08' }, '2027-08-29') && isOver({ in: '2027-08' }, '2027-08-30'));

const at = (when: When, page: string): string | null => columnOf(when, page);
assert.equal(at({ in: '2027-Q3' }, '2027-Q3'), '2027-Q3', 'any time in Q3');
assert.equal(at({ in: '2027-Q3' }, '2027'), '2027-Q3');
assert.equal(at({ in: '2027-W32' }, '2027'), '2027-Q3');
assert.equal(at({ in: '2027-W32' }, '2027-Q3'), '2027-08');
assert.equal(at({ in: '2027-W32' }, '2027-08'), '2027-W32');
assert.equal(at({ in: '2027-W32' }, '2027-W32'), '2027-W32');
assert.equal(at({ in: '2027' }, '2027-Q3'), null, 'larger than the page');
assert.equal(at({ in: '2027-Q4' }, '2027-Q3'), null);
assert.equal(at({ start: '2027-08-09', end: '2027-08-20' }, '2027-W32'), '2027-08-09');
assert.equal(at({ start: '2027-08-09', end: '2027-08-20' }, '2027-W33'), '2027-08-16', 'started before: the first column');
assert.equal(at({ start: '2027-08-09', end: '2027-08-20' }, '2027-W34'), null);
assert.equal(at({ start: '2027-08-20', end: '2027-10-20' }, '2027-Q3'), '2027-08', 'over several columns: where it starts');
assert.equal(at({ start: '2027-08-09', end: '2027-08-09' }, '2027-08-09'), '2027-08-09');

// ------------------------------------------------------------------ words

const today = '2027-03-01';
for (const [when, words, later] of [
  [{ in: '2027' }, '2027', '2027'],
  [{ in: '2027-Q3' }, 'Q3 2027', 'Q3 2027'],
  [{ in: '2027-08' }, 'August', 'August 2027'],
  [{ in: '2027-W32' }, 'Aug W2', 'Aug W2 2027'],
  [{ start: '2027-08-09', end: '2027-08-09' }, 'Mon 9 Aug', 'Mon 9 Aug 2027'],
  [{ start: '2027-08-09', end: '2027-08-20' }, '9 – 20 Aug', '9 – 20 Aug 2027'],
  [{ start: '2027-08-28', end: '2027-09-03' }, '28 Aug – 3 Sep', '28 Aug – 3 Sep 2027'],
  [{ start: '2026-12-28', end: '2027-01-03' }, '28 Dec 2026 – 3 Jan 2027', '28 Dec 2026 – 3 Jan 2027'],
] as [When, string, string][]) {
  assert.equal(whenLabel(when, today), words);
  assert.equal(whenLabel(when, '2028-03-01'), later);
}
assert.equal(whenLabel({ in: '2026-W53' }, '2027-01-01'), 'Dec W5', '1 January 2027 is still in the last week of 2026');
