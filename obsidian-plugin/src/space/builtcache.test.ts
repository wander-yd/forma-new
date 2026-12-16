// What a layout kept for a board or a Sprint box (docs/design/speed-review.md, Q4): used again only for the same keys.
import assert from 'node:assert/strict';
import { type Built, BuiltCache, pictureTail } from './builtcache';

const entry = (...keys: string[]): Built => ({ keys, size: { w: 10, h: 20 } });
const cache = new BuiltCache<Built>();

assert.equal(cache.hit('a', ['x']), undefined, 'nothing is kept at first');
const a = entry('x', 'y');
cache.put('a', a);
assert.equal(cache.hit('a', ['x', 'y']), a, 'the same keys use it again');
assert.equal(cache.hit('a', ['x', 'z']), undefined, 'a key that differs builds it again');
assert.equal(cache.hit('a', ['x']), undefined, 'so does a different number of keys');
assert.equal(cache.hit('b', ['x', 'y']), undefined, 'another id has nothing');
assert.equal(cache.hit('a', ['x', 'y'], () => false), undefined, 'a check that says no builds it again');
assert.equal(cache.hit('a', ['x', 'y'], (e) => e === a), a, 'a check that says yes uses it');
assert.deepEqual(cache.counts, { hits: 2, builds: 1 }, 'hits and builds are counted');

cache.put('b', entry('k'));
cache.drop('a');
assert.equal(cache.hit('a', ['x', 'y']), undefined, 'a dropped entry is gone');
assert.ok(cache.hit('b', ['k']), 'the others stay');
cache.put('c', entry('k'));
cache.keepOnly(new Set(['c']));
assert.equal(cache.size, 1, 'only the ids named stay');
cache.clear();
assert.equal(cache.size, 0, 'clear forgets everything');

// Picture cards: the tail changes when a file loads or goes, and is empty when there are none.
const files = new Map<string, { w: number; h: number } | null>([['a.png', null]]);
const pics = { url: (t: string) => (files.has(t) ? `blob:${t}` : null), natural: (t: string) => files.get(t) ?? null };
assert.equal(pictureTail([], pics), '', 'no picture cards: nothing to compare');
assert.equal(pictureTail(['a.png'], undefined), '', 'no pictures service: nothing to compare');
const before = pictureTail(['a.png', 'b.png'], pics);
files.set('a.png', { w: 40, h: 30 });
const loaded = pictureTail(['a.png', 'b.png'], pics);
assert.notEqual(loaded, before, 'a picture that loaded changes it');
files.set('b.png', null);
assert.notEqual(pictureTail(['a.png', 'b.png'], pics), loaded, 'a file that appeared in the vault changes it');
console.log('built cache ok');
