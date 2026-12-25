// The search box keeps what it made of a map until the map changes (Q7). Run with `npm test`.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { RawTopic } from '../xmind';
import { EntriesCache } from './cache';
import { entriesIn, type SearchEntry } from './entries';
import { search, type SearchFilter } from './match';

const topic = (id: string, title: string, kids: RawTopic[] = []): RawTopic => ({ id, title, children: kids.length ? { attached: kids } : undefined });
const tree = (): RawTopic => topic('root', 'Trip', [topic('a', 'Day 1 – Airport pickup', [topic('a1', 'Rental car'), topic('a2', 'İstanbul map')]), topic('b', '预订酒店'), topic('c', 'Day-2_museum, tickets')]);

{
  const cache = new EntriesCache(), sheet = (rootTopic: RawTopic) => ({ id: 's', rootTopic });
  const root = tree();
  const first = cache.get(1, sheet(root));
  assert.equal(cache.get(1, sheet(root)), first, 'the same map and count: the same entries, not made again');
  const second = cache.get(2, sheet(root));
  assert.notEqual(second, first, 'a new count: made again');
  assert.equal(cache.get(2, sheet(root)), second);
  const other = tree();
  assert.notEqual(cache.get(2, sheet(other)), second, 'another document with the same count: made again');
}

// What is found is what the first version of search() found (no kept words): the same hits in the same order for a set of queries and filters.
{
  const entries = entriesIn(tree());
  const queries = ['', 'day', 'DAY 1', 'air', 'port', 'car', 'rental car', 'istanbul', 'İSTANBUL', '酒店', '预订', 'museum', 'tickets', 'day-2', 'trip', 'trip day', 'zzz', 'a', '  day   air '];
  const filters: SearchFilter[] = [{}, { statuses: ['done'] }, { priorities: [0] }, { notTags: ['x'] }];
  for (const q of queries) for (const f of filters) {
    const a = JSON.stringify(search(entries, q, 50, f));
    const b = JSON.stringify(search(entries, q, 50, f)); // the second time reads the kept words
    assert.equal(b, a, `"${q}": a second search gives the same hits`);
    assert.equal(JSON.stringify(search(structuredClone(entries), q, 50, f)), a, `"${q}": and so does a fresh copy of the entries`);
  }
  const ids = (q: string): string[] => search(entries, q).map((h) => h.id);
  assert.deepEqual(ids('day'), ['a', 'c', 'a1', 'a2'].filter((x) => ids('day').includes(x)));
  assert.deepEqual(ids('day-2'), ['c'], 'a title with - and _ and , keeps its words');
  assert.deepEqual(ids('tickets'), ['c'], 'a word after a comma starts a word');
  assert.equal(search(entries, 'tickets')[0].rank, 1);
  assert.equal(search(entries, 'museum')[0].rank, 1, 'a word after an underscore starts a word');
  assert.equal(search(entries, 'rental car')[0].rank, 1, 'every word counts: the worst fit');
}
console.log('ok - search cache (Q7)');

// A set of 600 generated entries and 40 queries with and without filters: the hits, in order, are the same as the
// ones search() gave before the words were kept (the digest was made with that version).
{
  const words = ['alpha', 'Beta', 'gamma', 'delta-x', 'epsilon_y', 'zeta,omega', '酒店', '预订', '会议', 'İzmir', 'Straße', 'plan', 'review', 'Q3', 'report'];
  let seed = 7;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const pick = (n: number): string => Array.from({ length: n }, () => words[rnd(words.length)]).join(rnd(3) === 0 ? '' : ' ');
  const entries: SearchEntry[] = Array.from({ length: 600 }, (_, i) => ({
    id: `e${i}`, kind: i % 9 === 0 ? 'note' : 'node', title: pick(1 + rnd(4)), trail: pick(rnd(3)), text: rnd(3) === 0 ? `${pick(5)}\n${pick(6)}` : '',
    tags: rnd(4) === 0 ? [words[rnd(4)].toLowerCase(), 'Home'] : [], priority: (rnd(4)) as 0 | 1 | 2 | 3, status: i % 9 === 0 ? null : (['backlog', 'wip', 'done', null] as const)[rnd(4)],
  }));
  const queries = ['alpha', 'ALPHA beta', 'del', 'x', 'epsilon_y', 'zeta', 'omega', '酒店', '预订 会议', 'izmir', 'İZMIR', 'strasse', 'straße', 'plan review', 'q3', 'report q3 plan', 'a', 'e', ' ', 'nothing', 'gamma delta', 'beta gamma alpha', '会', 'home', 'alpha-', 'review plan', 'Z', 'zeta,omega plan', 'plan2', 'delta-x'];
  const filters: SearchFilter[] = [{}, { tags: ['home'] }, { notTags: ['home'] }, { priorities: [1, 2] }, { notPriorities: [0] }, { statuses: ['wip', 'done'] }, { notStatuses: ['backlog'] }, { tags: ['alpha'], priorities: [3] }];
  const out: unknown[] = [];
  for (const q of queries) for (const f of filters) out.push(search(entries, q, 50, f));
  for (const f of filters) out.push(search(entries, '', 20, f));
  const digest = createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 16);
  assert.equal(digest, 'be7313ac56093f45', 'the same hits as before the words were kept');
}
