// Reading the files in which devices say how far a book is read (books/progressfile.ts, obsidian/books.ts,
// docs/design/read-books.md §5). Nothing is ever written. Run with `npm test`.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ReadingFolder, chapterAt, findReading, parseProgress, placeOf, readProgress } from './progressfile';
import type { Chapter } from './percent';
import { diskReading, vaultReading } from '../obsidian/books';

const A = 'a'.repeat(32), B = 'b'.repeat(32), NOW = Date.parse('2026-12-26T12:00:00Z');
const file = (books: unknown[], more: object = {}): string => JSON.stringify({ format: 'reading-app-progress', version: 1, ...more, books });
const book = { md5: A, title: '書', author: null, percent: 45, lastRead: '2026-12-25T10:00:00.000Z', finished: false, href: 'OPS/c3.xhtml', progression: 0.42 };

void (async () => {
  // ---------------------------------------------------------------- one file
  assert.deepEqual(parseProgress(file([{ ...book, md5: A.toUpperCase(), spine: 3, fraction: 0.4512 }], { device: 'Pixel' }), 'progress-p.json', NOW), [{
    md5: A, title: '書', author: null, percent: 45, fraction: 0.4512, at: Date.parse(book.lastRead), finished: false, href: 'OPS/c3.xhtml', spine: 3, progression: 0.42, file: 'progress-p.json', device: 'Pixel',
  }]);
  const one = (more: object): NonNullable<ReturnType<typeof parseProgress>>[number] | undefined => parseProgress(file([{ ...book, ...more }]), 'f', NOW)?.[0];
  assert.deepEqual([one({})?.fraction, one({})?.spine, one({})?.device], [null, null, null], 'what may be left out');
  assert.deepEqual([one({ percent: 140 })?.percent, one({ fraction: -1 })?.fraction, one({ progression: 2 })?.progression, one({ spine: 0 })?.spine, one({ spine: 1.5 })?.spine, one({ href: 5 })?.href], [100, 0, 1, null, null, null]);
  assert.equal(one({ lastRead: '2030-01-01T00:00:00Z' })?.at, NOW, 'a time to come is now');
  assert.deepEqual([one({ md5: 'x' }), one({ percent: '45' }), one({ lastRead: 'yesterday' }), one({ lastRead: undefined })], [undefined, undefined, undefined, undefined], 'a book with something wrong is left out');
  assert.equal(parseProgress(file([null, 7, 'x', [], book]), 'f', NOW)?.length, 1, 'and the others stay');
  for (const bad of ['', '{"format":"reading-app-pro', 'null', '[]', '7', file([book], { version: 2 }), file([book], { format: 'other' }), '{"format":"reading-app-progress","version":1}']) assert.equal(parseProgress(bad, 'f', NOW), null, bad);

  // ---------------------------------------------------------------- the folder
  const disk = new Map<string, string>(), asked: string[] = [];
  const files: ReadingFolder = {
    exists: async (p) => { asked.push(p); return [...disk.keys()].some((k) => k.startsWith(`${p}/`)); },
    names: async (f) => [...disk.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1)),
    size: async (p) => disk.get(p)!.length,
    read: async (p) => { if (p.includes('locked')) throw new Error('in use'); return disk.get(p)!; },
  };
  disk.set('Books/.reading/progress-phone.json', file([book, { ...book, md5: B }]));
  disk.set('Books/.reading/progress-kindle.json', file([{ ...book, percent: 50, lastRead: '2026-12-25T11:00:00.000Z' }]));
  disk.set('Books/.reading/progress-half.json', '{"format":');
  disk.set('Books/.reading/progress-locked.json', file([{ ...book, percent: 99, lastRead: '2026-12-26T11:00:00.000Z' }]));
  disk.set('Books/.reading/progress-huge.json', file([{ ...book, percent: 98, lastRead: '2026-12-26T11:00:00.000Z', title: 'x'.repeat(6_000_000) }]));
  disk.set('Books/.reading/.syncthing.progress-new.json.tmp', file([{ ...book, percent: 97 }]));
  disk.set('Books/.reading/progress-phone.sync-conflict-20261226-100500-ABCDEFG.json', file([{ ...book, percent: 95, lastRead: '2026-12-26T11:00:00.000Z' }]));
  disk.set('Books/.reading/forma-new.tmp', file([{ ...book, percent: 96 }]));
  const all = await readProgress(files, 'Books/.reading', NOW);
  assert.deepEqual([...all].map(([k, v]) => [k[0], v.map((p) => [p.percent, p.file])]), [['a', [[50, 'progress-kindle.json'], [45, 'progress-phone.json']]], ['b', [[45, 'progress-phone.json']]]], 'the newest first; what cannot be read is passed over');
  assert.equal((await readProgress(files, 'nowhere/.reading', NOW)).size, 0);
  { // A file that names one book again and again: only its newest counts, and it does not take forever
    const again = file(Array.from({ length: 50_000 }, (_, i) => ({ md5: A, percent: i % 100, lastRead: new Date(NOW - 1000 * ((i * 7919) % 50_000)).toISOString() }))), t = Date.now();
    const got = await readProgress({ ...files, names: async () => ['progress-a.json'], size: async () => 1, read: async () => again }, 'x', NOW);
    assert.deepEqual(got.get(A)?.map((p) => p.at), [NOW]);
    assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`);
  }

  assert.equal(await findReading(files, 'Books/Novels/Old'), 'Books/.reading', 'above the book');
  assert.equal(await findReading(files, 'Books'), 'Books/.reading');
  assert.equal(await findReading(files, 'Notes'), null);
  disk.set('.reading/progress-x.json', file([]));
  assert.deepEqual([await findReading(files, ''), await findReading(files, 'Notes/a')], ['.reading', '.reading'], 'at the top of the vault');
  disk.set('C:/Books/.reading/progress-x.json', file([]));
  assert.equal(await findReading(files, 'C:\\Books\\Novels\\'), 'C:/Books/.reading');
  asked.length = 0;
  assert.deepEqual([await findReading(files, '/home/me'), await findReading(files, 'D:\\')], [null, null]);
  assert.deepEqual(asked, ['/home/me/.reading', '/home/.reading', '/.reading', 'D:/.reading'], 'never beside the program itself');
  asked.length = 0;
  assert.equal(await findReading(files, '\\\\nas\\media\\Books\\Old'), null);
  assert.deepEqual(asked, ['//nas/media/Books/Old/.reading', '//nas/media/Books/.reading', '//nas/media/.reading'], 'nor outside a shared folder');
  assert.equal(await findReading({ ...files, exists: async () => { throw new Error('no'); } }, 'Books'), null);

  // ---------------------------------------------------------------- the place in the book
  const chapters: Chapter[] = [1, 2, 4].map((spine) => ({ path: `OPS/c${spine} x.xhtml`, spine, linear: true, chars: 100, heading: '' }));
  const place = (more: object): unknown => { const p = placeOf(chapters, { ...one({ href: undefined, progression: undefined })!, ...more }); return [p.chapter, Math.round(p.at * 100) / 100]; };
  assert.deepEqual(place({ href: 'OPS/c2 x.xhtml', progression: 0.4 }), [1, 0.4]);
  assert.deepEqual(place({ href: 'OPS/c2 x.xhtml', spine: 4, progression: 0.4 }), [1, 0.4], 'the path wins');
  assert.deepEqual(place({ href: 'gone', spine: 4, progression: 0.4 }), [2, 0.4], 'then the number, files that are missing counted');
  assert.deepEqual([place({ fraction: 0.5 }), place({ percent: 50 }), place({ spine: 3, progression: 0, percent: 100 })], [[1, 0.5], [1, 0.5], [2, 1]], 'then how much is read');
  const twice = ['a', 'b', 'a', 'C# 1'].map((path, i): Chapter => ({ path, spine: i + 1, linear: true, chars: 100, heading: '' }));
  const at = (more: object): number => placeOf(twice, { ...one({})!, ...more }).chapter;
  assert.deepEqual([at({ href: 'a', spine: 3 }), at({ href: 'a', spine: 2 }), at({ href: 'a' }), at({ href: 'C# 1' })], [2, 0, 0, 3], 'a file that is in the order twice, and one with # in its name');
  assert.deepEqual([place({ href: 'OPS/c2 x.xhtml', fraction: 0.6 }), place({ spine: 2, fraction: 0.6 }), place({ href: 'OPS/c2 x.xhtml', fraction: 0.9 })], [[1, 0.8], [1, 0.8], [1, 0]], 'a chapter without how far in it: by how much is read, if that is in it');
  assert.deepEqual([place({ href: 'OPS/c2 x.xhtml', percent: 67 }), place({ href: 'OPS/c2 x.xhtml', fraction: 2 / 3 }), place({ href: 'OPS/c2 x.xhtml', percent: 68 })], [[1, 1], [1, 1], [1, 0]], 'at its end, where the number is rounded up');
  const short = Array.from({ length: 1000 }, (_, i): Chapter => ({ path: `${i}`, spine: i + 1, linear: true, chars: 10, heading: '' }));
  assert.deepEqual(placeOf(short, { ...one({ href: '10', progression: undefined })!, percent: 1 }).chapter, 10);
  assert.equal(placeOf(short, { ...one({ href: '9', progression: undefined })!, percent: 1 }).at, 0, 'shorter than what rounding leaves out: nothing is skipped');
  assert.deepEqual(['/OPS/c2%20x.xhtml#a', 'ops/C2 X.xhtml', 'c2 x.xhtml', '%'].map((h) => chapterAt(chapters, h)), [1, 1, -1, -1]);

  // ---------------------------------------------------------------- the vault and the disk, and that nothing is written
  const top = fs.mkdtempSync(join(tmpdir(), 'forma-books-'));
  try {
    fs.mkdirSync(join(top, 'Books', '.reading'), { recursive: true });
    fs.writeFileSync(join(top, 'Books', '.reading', 'progress-phone.json'), file([book]));
    const used: string[] = [];
    const only = new Proxy(fs.promises, { get: (t, k: string) => { used.push(k); return Reflect.get(t, k) as unknown; } });
    const outside = diskReading({ req: (n: string) => (n === 'fs' ? { promises: only } : null), os: 'linux' })!;
    const found = await findReading(outside, join(top, 'Books', 'Novels'));
    assert.equal(found, `${top}/Books/.reading`);
    assert.equal((await readProgress(outside, found!, NOW)).get(A)?.[0].percent, 45);
    assert.deepEqual([...new Set(used)].sort(), ['access', 'readFile', 'readdir', 'stat'], 'only reads');
    assert.deepEqual(fs.readdirSync(join(top, 'Books', '.reading')), ['progress-phone.json']);
  } finally { fs.rmSync(top, { recursive: true }); }
  assert.equal(diskReading({ req: null, os: null }), null, 'a phone has none');
  assert.equal(diskReading({ req: () => { throw new Error('no'); }, os: null }), null);

  const text = file([book]);
  const vault = vaultReading({
    exists: async (p: string) => p === 'Books/.reading',
    list: async (p: string) => ({ files: p === 'Books/.reading' ? [`${p}/progress-phone.json`] : [], folders: [] }),
    stat: async () => ({ type: 'file' as const, ctime: 0, mtime: 0, size: text.length }),
    read: async () => text,
  });
  assert.equal((await readProgress(vault, (await findReading(vault, 'Books/Novels'))!, NOW)).get(A)?.[0].href, 'OPS/c3.xhtml');
  console.log('books: progress files ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
