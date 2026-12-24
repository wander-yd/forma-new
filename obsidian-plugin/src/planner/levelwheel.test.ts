// The wheel of the time levels (src/planner/levelwheel.ts): its pieces, what they count, where a drop on them goes. Run with `npm test`.
import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { DATE_KEY, childrenOf } from '../when';
import { levelPage } from './levels';
import { renderLevelWheel, wheelCells } from './levelwheel';

const TODAY = '2027-08-09';
const node = (id: string, when: object): RawTopic => ({ id, title: id, [DATE_KEY]: when });
const sheet = { id: 's', title: 's', rootTopic: { id: 'root', title: 'Master', children: { attached: [
  node('year', { in: '2027' }), node('quarter', { in: '2027-Q3' }), node('month', { in: '2027-08' }), node('week', { in: '2027-W32' }),
  node('day', { start: '2027-08-09' }), node('long', { start: '2027-08-23', end: '2027-10-08' }), node('late', { in: '2027-12' }),
] } } } as unknown as RawSheet;
const cells = (page: string) => wheelCells(levelPage(sheet, page, TODAY), TODAY);
const counts = (page: string) => Object.fromEntries(cells(page).filter((c) => c.count).map((c) => [c.name, c.count]));

// As many pieces as the level below has; a year has its months.
assert.deepEqual(cells('2027').map((c) => c.name), ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
for (const [page, n] of [['2027-Q3', 3], ['2027-08', 4], ['2027-07', 5], ['2027-W32', 7]] as const) {
  assert.deepEqual(cells(page).map((c) => c.key), childrenOf(page));
  assert.equal(cells(page).length, n, page);
}
assert.deepEqual(wheelCells([], TODAY), [], 'a map that cannot be read');

// A year's months count what says a month (not "some time in Q3"), a long one in each of its months.
assert.deepEqual(counts('2027'), { Aug: 4, Sep: 1, Oct: 1, Dec: 1 });
assert.deepEqual(counts('2027-Q3'), { August: 4, September: 1 });
assert.deepEqual(counts('2027-08'), { W2: 2, W4: 1 });
assert.deepEqual(counts('2027-W32'), { Mon: 1 });
assert.deepEqual(['2027', '2027-Q3', '2027-08', '2027-W32', '2028'].map((p) => cells(p).filter((c) => c.current).map((c) => c.name)), [['Aug'], ['August'], ['W2'], ['Mon'], []]);

// The drawing: every place says its period, for a click and for a drop; the middle takes a drop only.
const draw = (page: string): string => renderLevelWheel(page, levelPage(sheet, page, TODAY), TODAY);
const all = (svg: string, key: string): string[] => [...svg.matchAll(new RegExp(`data-${key}="([^"]+)"`, 'g'))].map((m) => m[1]);
const year = draw('2027');
assert.deepEqual(all(year, 'go').sort(), [...childrenOf('2027'), ...childrenOf('2027').flatMap(childrenOf)].sort());
assert.deepEqual(all(year, 'col').sort(), [...all(year, 'go'), '2027'].sort());
assert.deepEqual(all(draw('2027-W32'), 'go'), childrenOf('2027-W32'));
assert.ok(year.includes('<title>August · 2 – 29 Aug · 4 cards</title>') && year.includes('<title>Q3 Jul – Sep · ') && year.includes('<title>December · ') && year.includes(' · 1 card</title>'));
assert.equal(new Set([...year.matchAll(/class="fpw-piece"[^>]* fill="([^"]+)"/g)].map((m) => m[1])).size, 4, 'a colour for each quarter');
assert.equal([...year.matchAll(/class="fpw-piece"[^>]* opacity=/g)].length, 8, 'the months with nothing are pale');
// The hand: only on the page that has today.
assert.ok(year.includes('fpw-now') && !draw('2028').includes('fpw-now'));
for (const page of ['2027', '2027-Q3', '2027-07', '2027-W32']) assert.ok(!/NaN|undefined/.test(draw(page)), page);

console.log('level wheel ok');
