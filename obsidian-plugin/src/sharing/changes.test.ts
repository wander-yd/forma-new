// How many changes friends have not seen. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeCopy } from '../share/copy';
import type { RawSheet, RawTopic } from '../xmind';
import { changesOf, countOf, isPrint, printOf } from './changes';

const node = (id: string, title: string, ...under: RawTopic[]): RawTopic => ({ id, title, ...(under.length > 0 ? { children: { attached: under } } : {}) });
const print = (root: RawTopic, over: Partial<RawSheet> = {}) => printOf(makeCopy({
  sheet: { id: 's', title: '', rootTopic: root, ...over } as RawSheet, file: 'a.forma', look: (link) => ({ path: link, size: 10, natural: { w: 100, h: 50 } }),
}).copy);
const trip = () => node('r', 'Japan trip', node('a', 'Tokyo', node('a1', 'Ueno park')), node('b', 'Kyoto'));
const none = { added: 0, changed: 0, removed: 0, other: false };

void test('the same space has no changes', () => {
  assert.deepEqual(changesOf(print(trip()), print(trip())), none);
  assert.equal(countOf(none), 0);
});

void test('a new, a changed and a deleted Node, each counted once', () => {
  const now = node('r', 'Japan trip', node('a', 'Tokyo!', node('a2', 'Asakusa')), node('b', 'Kyoto'));
  assert.deepEqual(changesOf(print(trip()), print(now)), { added: 1, changed: 1, removed: 1, other: false });
});

void test('a Node moved under another one is one change; another order is one too', () => {
  assert.deepEqual(changesOf(print(trip()), print(node('r', 'Japan trip', node('a', 'Tokyo'), node('b', 'Kyoto', node('a1', 'Ueno park'))))), { ...none, changed: 1 });
  const turned = changesOf(print(trip()), print(node('r', 'Japan trip', node('b', 'Kyoto'), node('a', 'Tokyo', node('a1', 'Ueno park')))));
  assert.deepEqual([turned, countOf(turned)], [{ ...none, other: true }, 1]);
});

void test('folding a branch is no change', () => {
  const folded = trip();
  folded.children!.attached![0].branch = 'folded';
  assert.deepEqual(changesOf(print(trip()), print(folded)), none);
});

void test('a picture put before others changes one Node, not all with a picture', () => {
  const was = node('r', 'Trip', node('a', 'one'), node('p', '![[b.png]]'), node('q', 'text ![[c.jpg]]'));
  const now = node('r', 'Trip', node('a', '![[a.png]]'), node('p', '![[b.png]]'), node('q', 'text ![[c.jpg]]'));
  assert.deepEqual(changesOf(print(was), print(now)), { ...none, changed: 1 });
});

void test('another picture of the same size is a change of its Node, where this device sent the last version', () => {
  const root = node('r', 'Trip', node('a', 'Tokyo'), node('p', '![[b.png]]')), copy = makeCopy({ sheet: { id: 's', title: '', rootTopic: root } as RawSheet, file: 'a.forma', look: (link) => ({ path: link, size: 10, natural: { w: 100, h: 50 } }) }).copy;
  const of = (which: string) => printOf(copy, { pictures: new Map([['1.png', which]]), absent: [] });
  assert.deepEqual(changesOf(of('one'), of('other')), { ...none, changed: 1 });
  assert.deepEqual(changesOf(of('one'), of('one')), none);
  assert.deepEqual(changesOf(printOf(copy), of('one')), none, 'read back from the server: not known, so not said');
});

void test('what never leaves the device changes nothing', () => {
  const now = trip();
  (now as Record<string, unknown>).formaKeep = { secret: true };
  now.children!.attached![1].title = 'Kyoto';
  assert.deepEqual(changesOf(print(trip()), print(now)), none);
});

void test('the print has no words in it, and is told from other things', () => {
  const p = print(trip());
  assert.ok(!/Tokyo|Ueno|Japan/.test(JSON.stringify(p)) && isPrint(JSON.parse(JSON.stringify(p))));
  for (const no of [null, 5, {}, { all: 'x' }]) assert.ok(!isPrint(no));
});
