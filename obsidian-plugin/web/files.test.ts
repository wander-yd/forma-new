// The web version's files (web/files.ts) over a folder kept in memory. Run with `npm test`.

import assert from 'node:assert/strict';
import { BrowserFiles, WriteCheckError } from './files';
import { FakeDir } from './fakefolder';

(async () => {
  const dir = new FakeDir();
  dir.put('Plan.forma', 'abc', 111);
  dir.put('notes/Trip.forma', 'trip', 222);
  dir.put('.obsidian/app.json', '{"attachmentFolderPath":"files"}');
  dir.put('.stversions/old.forma', 'x');
  const written: { path: string; size: number; mtime: number }[] = [];
  const files = new BrowserFiles(dir, (path, bytes, mtime) => written.push({ path, size: bytes.byteLength, mtime }));

  // reading
  assert.equal(await files.read('Plan.forma'), 'abc');
  assert.deepEqual([...await files.readBytes('notes/Trip.forma')], [...new TextEncoder().encode('trip')]);
  assert.equal(await files.read('.obsidian/app.json'), '{"attachmentFolderPath":"files"}', 'a hidden file can still be read by its path');
  await assert.rejects(files.readBytes('nope.forma'));
  await assert.rejects(files.readBytes('nope/x.forma'));

  // a read that races a write (the File the browser handed out went stale) is tried again; a real failure is not hidden
  dir.at('Plan.forma')!.failReads = 2;
  assert.equal(await files.read('Plan.forma'), 'abc', 'a stale File is looked up again');
  dir.at('Plan.forma')!.failReads = 99;
  await assert.rejects(files.readBytes('Plan.forma'), /changed/);
  dir.at('Plan.forma')!.failReads = 0;

  // exists / modified / stat: files and folders; a missing path is false / null
  assert.equal(await files.exists('Plan.forma'), true);
  assert.equal(await files.exists('notes'), true);
  assert.equal(await files.exists('notes/Trip.forma'), true);
  assert.equal(await files.exists('missing'), false);
  assert.equal(await files.exists(''), false);
  assert.equal(await files.modified('Plan.forma'), 111);
  assert.equal(await files.modified('missing.forma'), null);
  assert.deepEqual(await files.stat('notes/Trip.forma'), { mtime: 222, size: 4 });

  // listing: files of one folder by path, hidden names left out; folders first in entries()
  assert.deepEqual(await files.list(''), ['Plan.forma']);
  assert.deepEqual(await files.list('notes'), ['notes/Trip.forma']);
  assert.deepEqual(await files.list('missing'), []);
  assert.deepEqual((await files.entries('')).map((e) => `${e.kind}:${e.path}`), ['directory:notes', 'file:Plan.forma']);

  // the whole folder, for the app's file list (web/desk/): every file and folder; names with a dot only when asked for
  const walked = async (hidden: boolean): Promise<string[]> => (await files.walk(hidden)).items.map((i) => `${i.dir ? 'd' : 'f'} ${i.path}`).sort();
  assert.deepEqual(await walked(false), ['d notes', 'f Plan.forma', 'f notes/Trip.forma']);
  assert.ok((await walked(true)).includes('f .stversions/old.forma'));

  // a folder of many files: only the names asked for are looked at (each look is a slow step on a phone, blind spot 5)
  const big = new FakeDir();
  big.put('A.forma', 'a', 11);
  for (let i = 0; i < 50; i++) big.put(`pic${i}.png`, 'x', 12);
  const bigFiles = new BrowserFiles(big);
  const some = await bigFiles.entries('', (n) => n.endsWith('.forma'));
  assert.equal(some.length, 51, 'every name is listed');
  assert.deepEqual(some.filter((e) => e.looked).map((e) => e.name), ['A.forma']);
  assert.equal(some.find((e) => e.name === 'A.forma')!.mtime, 11);
  assert.equal(big.at('pic3.png')!.looks, 0, 'a file nobody asked about is not looked at');
  assert.equal((await bigFiles.entries('')).every((e) => e.looked), true, 'by default every file is looked at');
  const names = await bigFiles.names('');
  assert.equal(names.length, 51);
  assert.equal(big.at('pic4.png')!.looks, 1, 'only by the default listing just above');

  // writing makes the folders, replaces a file, tells the vault with the file's own time
  await files.writeBytes('a/b/new.forma', new Uint8Array([1, 2, 3]));
  assert.deepEqual([...await files.readBytes('a/b/new.forma')], [1, 2, 3]);
  assert.equal(written.length, 1);
  assert.deepEqual([written[0].path, written[0].size], ['a/b/new.forma', 3]);
  assert.equal(written[0].mtime, await files.modified('a/b/new.forma'));
  await files.write('Plan.forma', 'longer text');
  assert.equal(await files.read('Plan.forma'), 'longer text');
  await files.mkdir('x/y');
  assert.equal(await files.exists('x/y'), true);

  // a write that is not all there when read back is an error, and is not told to the vault (blind spot 2)
  dir.truncate = 2;
  await assert.rejects(files.writeBytes('Plan.forma', new Uint8Array([9, 9, 9, 9])), WriteCheckError);
  dir.truncate = null;
  assert.equal(written.length, 2, 'only the good writes were told to the vault');

  // trash deletes (the web has none); a missing file is not an error
  await files.trash('notes/Trip.forma');
  assert.equal(await files.exists('notes/Trip.forma'), false);
  await files.trash('notes/Trip.forma');
  await files.trash('gone/dir/file.forma');

  console.log('web files ok');
})().catch((e) => { console.error(e); process.exit(1); });
