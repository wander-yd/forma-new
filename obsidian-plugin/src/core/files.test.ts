// Forma Core storage (src/core/files.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { SaveQueue } from './files';

(async () => {
  const errors: string[] = [];
  const done: number[] = [];
  const q = new SaveQueue((e) => errors.push(e.message));
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // in order, one at a time, even when an earlier save is slower
  let running = 0, most = 0;
  const job = (n: number, ms: number) => async () => { running++; most = Math.max(most, running); await wait(ms); done.push(n); running--; };
  q.add(job(1, 20)); q.add(job(2, 1)); q.add(job(3, 5));
  await q.idle();
  assert.deepEqual(done, [1, 2, 3]);
  assert.equal(most, 1);

  // a failure is reported once and the next save still runs
  q.add(async () => { throw new Error('disk full'); });
  q.add(job(4, 1));
  q.add(async () => { throw 'odd'; }); // eslint-disable-line no-throw-literal
  await q.idle();
  assert.deepEqual(errors, ['disk full', 'odd']);
  assert.deepEqual(done, [1, 2, 3, 4]);

  console.log('core files ok');
})().catch((e) => { console.error(e); process.exit(1); });
