// Shared small helpers (src/core/ids.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { clone, randomId } from './ids';

assert.match(randomId(26), /^[a-z0-9]{26}$/);
assert.match(randomId(16), /^[a-z0-9]{16}$/);
assert.notEqual(randomId(16), randomId(16));

const a = { x: [1, { y: 2 }] };
const b = clone(a);
assert.deepEqual(b, a);
b.x.push(3);
assert.equal(a.x.length, 2);

console.log('ok - shared id and clone helpers');
