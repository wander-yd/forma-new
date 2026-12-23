// What a layout kept for a board or a Sprint box (docs/design/speed-review.md, Q4): used again only for the same keys.
import assert from 'node:assert/strict';
import { type Built, BuiltCache } from './builtcache';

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
console.log('built cache ok');
