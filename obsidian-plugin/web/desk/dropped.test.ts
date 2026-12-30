// What a drop from another program brings (web/desk/dropped.ts), with stand-ins for the browser's entries. Run with `npm test`.
import assert from 'node:assert/strict';
import { type DropEntry, readDropped } from './dropped';

const file = (name: string, size = 1): DropEntry => ({ name, isDirectory: false, file: (done) => done({ name, size } as File) });
const dir = (name: string, all: DropEntry[]): DropEntry => ({
  name, isDirectory: true,
  createReader: () => { let at = 0; return { readEntries: (done) => { done(all.slice(at, at + 100)); at += 100; } }; },
});
const paths = async (e: DropEntry[]): Promise<string[]> => (await readDropped(e)).all.map((d) => d.path + (d.dir ? '/' : ''));

void (async () => {
  assert.deepEqual(await paths([file('a.md'), dir('Photos', [file('b.jpg'), dir('2026', [file('c.jpg')])]), dir('Empty', [])]), ['a.md', 'Photos/', 'Photos/b.jpg', 'Photos/2026/', 'Photos/2026/c.jpg', 'Empty/']);
  assert.equal((await paths([dir('Many', Array.from({ length: 250 }, (_, i) => file(`${i}`)))])).length, 251, 'all of them, not the first hundred');
  assert.deepEqual(await paths([file('a.md'), file('A.md'), dir('a.md', [file('x')])]), ['a.md', 'A 1.md', 'a 2.md/', 'a 2.md/x'], 'two of one name');
  await assert.rejects(readDropped([file('film.mkv', 400 * 1024 * 1024), file('film 2.mkv', 200 * 1024 * 1024)]), /larger than 500 MB/);
  await assert.rejects(readDropped([dir('Many', Array.from({ length: 5001 }, (_, i) => file(`${i}`)))]), /more than 5000 files/);
  assert.deepEqual(await paths([dir('Work', [file('a.md'), file('.env'), dir('.git', Array.from({ length: 6000 }, (_, i) => file(`${i}`, 1e6)))]), dir('.obsidian', [file('x')])]), ['Work/', 'Work/a.md', '.obsidian/'], 'what is not brought in is not counted');
  // One that cannot be read keeps back no other.
  const gone: DropEntry = { name: 'gone', isDirectory: false, file: (_, no) => no(new Error('it went')) };
  const shut: DropEntry = { name: 'shut', isDirectory: true, createReader: () => ({ readEntries: (_, no) => no(new Error('no right to')) }) };
  const some = await readDropped([gone, dir('d', [shut, file('b')]), file('a')]);
  assert.deepEqual(some.all.map((d) => d.path), ['d', 'd/shut', 'd/b', 'a']);
  assert.deepEqual(some.left.map((l) => l.path), ['gone', 'd/shut']);
  console.log('desk/dropped: ok');
})().catch((e) => { console.error(e); process.exit(1); });
