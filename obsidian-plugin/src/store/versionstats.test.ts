// How many versions this device keeps, for the speed report (docs/design/speed-review.md, P5). Run with `npm test`.
import assert from 'node:assert/strict';
import { MemoryVersions, versionStats, versionsLine } from './saves';

const info = (id: string, path: string, size: number) => ({ id, path, at: 1, size, outside: false });
assert.deepEqual(versionStats([]), { count: 0, maps: 0, bytes: 0 });
assert.deepEqual(versionStats([info('a', 'A.forma', 10), info('b', 'A.forma', 20), info('c', 'B.forma', 5)]), { count: 3, maps: 2, bytes: 35 });

// a device store that cannot say (nothing kept yet this session) shows a question mark, not a wrong zero
assert.equal(versionsLine(null), 'versions kept on this device: ? (not counted yet this session)');
assert.equal(versionsLine({ count: 3, maps: 2, bytes: 35 }), 'versions kept on this device: 3 in 2 maps, 0.0 MB');
assert.equal(versionsLine({ count: 2500, maps: 40, bytes: 5 * 1048576 }), 'versions kept on this device: 2500 in 40 maps, 5.0 MB');

// the memory store counts what it keeps after thinning
const statsDone = (async () => {
  const v = new MemoryVersions(() => 1000);
  assert.deepEqual(v.stats(), { count: 0, maps: 0, bytes: 0 });
  await v.put('x1', 'A.forma', new Uint8Array(4));
  await v.put('x2', 'B.forma', new Uint8Array(6));
  await v.put('x1', 'A.forma', new Uint8Array(4)); // already kept: not counted twice
  assert.deepEqual(v.stats(), { count: 2, maps: 2, bytes: 10 });
  console.log('ok - version statistics for the speed report');
})();
statsDone.catch((e) => { console.error(e); process.exit(1); });
