// Folder change notices (web/observer.ts): used where the browser has FileSystemObserver (Chrome on a computer), not on Android.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { watchFolder } from './observer';

(async () => {
  assert.equal(watchFolder({} as never, () => {}, undefined), null, 'no FileSystemObserver: nothing is watched');

  let made: ((records: unknown[]) => void) | null = null;
  const watched: unknown[] = [], stopped: number[] = [];
  class Fake {
    constructor(cb: (records: unknown[]) => void) { made = cb; }
    async observe(h: unknown) { watched.push(h); }
    disconnect() { stopped.push(1); }
  }
  const dir = { name: 'd' } as never;
  let told = 0;
  const stop = watchFolder(dir, () => { told++; }, Fake as never, 10)!;
  assert.ok(stop);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(watched, [dir]);
  made!([{ type: 'modified' }]);
  made!([{ type: 'appeared' }]);
  made!([{ type: 'modified' }]);
  assert.equal(told, 0, 'told after a short quiet, not at once');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(told, 1, 'a burst of changes is one notice');
  stop();
  assert.deepEqual(stopped, [1]);
  made!([{ type: 'modified' }]);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(told, 1, 'nothing after it was stopped');

  // a browser that has the class but cannot watch this folder (an unsupported handle) is not an error
  class Refuses { constructor(_cb: unknown) {} async observe() { throw new Error('not supported'); } disconnect() {} }
  assert.doesNotThrow(() => watchFolder(dir, () => {}, Refuses as never, 10));
  await new Promise((r) => setTimeout(r, 10));
  console.log('web observer ok');
})().catch((e) => { console.error(e); process.exit(1); });
