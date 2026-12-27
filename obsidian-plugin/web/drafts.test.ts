// The kept map goes to localStorage at once (a page being reloaded gives no time for IndexedDB) and comes back the same.
// No IndexedDB here: the class falls back to memory. Run with `npm test`.

import assert from 'node:assert/strict';
import { DeviceDrafts, LOCAL_LIMIT, fromBase64, toBase64 } from './drafts';

class FakeStorage {
  items = new Map<string, string>();
  getItem(k: string): string | null { return this.items.get(k) ?? null; }
  setItem(k: string, v: string): void { this.items.set(k, v); }
  removeItem(k: string): void { this.items.delete(k); }
  get length(): number { return this.items.size; }
  key(n: number): string | null { return [...this.items.keys()][n] ?? null; }
}

async function run(): Promise<void> {
  const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) % 256);
  assert.deepEqual([...fromBase64(toBase64(bytes))], [...bytes], 'bytes survive base64');

  const storage = new FakeStorage();
  const a = new DeviceDrafts('f1', storage);
  a.put('Home.forma', { bytes, at: 5 });
  assert.equal(storage.items.size, 1, 'localStorage has the draft the moment put() returns');
  // A new page (a new object, the same storage) finds it.
  const b = new DeviceDrafts('f1', storage);
  const got = await b.get('Home.forma');
  assert.equal(got?.at, 5);
  assert.deepEqual([...got!.bytes], [...bytes]);
  assert.equal(await new DeviceDrafts('f2', storage).get('Home.forma'), null, 'another folder has its own');
  await b.clear('Home.forma');
  assert.equal(storage.items.size, 0, 'cleared');
  assert.equal(await b.get('Home.forma'), null);

  // The file, or its folder, is moved before it is opened again.
  for (const p of ['a/One.forma', 'a/b/Two.forma', 'ab/Three.forma']) a.put(p, { bytes, at: 7 });
  a.moved('a', 'c');
  a.moved('c/One.forma', 'c/Won.forma');
  assert.deepEqual(await Promise.all(['a/One.forma', 'c/One.forma'].map((p) => a.get(p))), [null, null]);
  for (const p of ['c/Won.forma', 'c/b/Two.forma', 'ab/Three.forma']) {
    assert.equal((await a.get(p))?.at, 7, p);
    assert.equal((await new DeviceDrafts('f1', storage).get(p))?.at, 7, `${p}, by the next start`);
    await a.clear(p);
  }
  assert.equal(storage.items.size, 0);

  // No room for a longer name: it is still found now, and nothing is lost of it or of the others.
  for (const p of ['a/One.forma', 'a/Two.forma']) a.put(p, { bytes, at: 8 });
  const set = storage.setItem.bind(storage);
  storage.setItem = (k, v) => { if (k.endsWith('long/One.forma')) throw new Error('quota'); set(k, v); };
  a.moved('a', 'long');
  storage.setItem = set;
  assert.deepEqual([(await a.get('long/One.forma'))?.at, (await a.get('long/Two.forma'))?.at, (await new DeviceDrafts('f1', storage).get('a/One.forma'))?.at], [8, 8, 8]);
  for (const p of ['long/One.forma', 'long/Two.forma', 'a/One.forma']) await a.clear(p);

  // Too big for localStorage: not written there (and an older one is dropped).
  const big = new Uint8Array(Math.ceil(LOCAL_LIMIT / 4 * 3) + 10);
  a.put('Big.forma', { bytes: big, at: 1 });
  assert.equal(storage.items.size, 0, 'a draft over the limit stays out of localStorage');
  a.put('Home.forma', { bytes, at: 1 });
  a.put('Home.forma', { bytes: big, at: 2 });
  assert.equal(storage.items.size, 1, 'an older small draft is not thrown away when a bigger one cannot be kept');

  // Full storage does not throw.
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {}, length: 0, key: () => null };
  new DeviceDrafts('f3', full).put('x.forma', { bytes, at: 1 });
  console.log('ok - web drafts');
}

export const webDraftsDone = run();
webDraftsDone.catch((e) => { console.error(e); process.exit(1); });
