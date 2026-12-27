// The web version's vault and links (web/vault.ts) over a folder kept in memory. Run with `npm test`.

import assert from 'node:assert/strict';
import { BrowserFiles } from './files';
import { FakeDir } from './fakefolder';
import { WebVault, attachmentFolder, cleanPath, touches, webLinks } from './vault';
import type { VaultEvent } from '../src/core/platform';

// URL.createObjectURL is a browser's: a stand-in that numbers the addresses
let blobCount = 0;
(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => `blob:test/${++blobCount}`;
(URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {};
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // paths
  assert.equal(cleanPath('a//b/./c'), 'a/b/c');
  assert.equal(cleanPath('a/../b'), 'b');
  assert.equal(cleanPath('../x'), null, 'a path cannot climb out of the folder');
  assert.equal(attachmentFolder('/', 'a/Plan.forma'), '', 'the top of the vault');
  assert.equal(attachmentFolder('./', 'a/Plan.forma'), 'a', 'next to the map');
  assert.equal(attachmentFolder('./pics', 'a/Plan.forma'), 'a/pics', 'a folder under the map\'s');
  assert.equal(attachmentFolder('Attachments', 'a/Plan.forma'), 'Attachments');
  assert.equal(attachmentFolder(undefined, 'a/Plan.forma'), '');

  const dir = new FakeDir();
  dir.put('Home.forma', 'home');
  dir.put('notes/Trip.forma', 'trip');
  dir.put('notes/Other.md', '# other');
  dir.put('notes/pic.png', new Uint8Array([1, 2, 3, 4]));
  dir.put('deep/er/Target.forma', 'target');
  dir.put('.obsidian/app.json', '{"attachmentFolderPath":"./media"}');
  let vault!: WebVault;
  const files = new BrowserFiles(dir, (p, b, m) => vault.written(p, b, m));
  vault = new WebVault(files);
  const events: string[] = [];
  vault.watch((e: VaultEvent, f) => events.push(`${e}:${f?.name}`));
  const paths: string[] = [];
  vault.onChange((e, p) => paths.push(`${e}:${p}`));

  // nothing is known until looked at; a file that is asked for is looked for in the background and announced
  assert.equal(vault.get('Home.forma'), null);
  await tick();
  assert.equal(vault.get('Home.forma')?.basename, 'Home');
  assert.deepEqual(events, ['create:Home.forma']);
  assert.deepEqual(paths, ['create:Home.forma']);

  // a picture "is there" once its address is ready (so the screen draws it again when it comes). A folder is looked at for its
  // maps only: a picture is not read until the screen asks for it (a folder of hundreds of pictures would be hundreds of reads)
  const pic = dir.at('notes/pic.png')!;
  await vault.refresh('notes');
  assert.equal(pic.looks, 0, 'listing a folder does not look at its pictures');
  assert.equal(vault.get('notes/pic.png'), null, 'not there until it is asked for');
  await tick();
  assert.equal(vault.get('notes/pic.png')?.extension, 'png', 'asked for: it is there a moment later');
  assert.match(vault.url('notes/pic.png') ?? '', /^blob:/);
  assert.equal(vault.url('Home.forma'), null, 'a map has no address');
  assert.deepEqual(vault.list(['forma']).map((f) => f.path).sort(), ['Home.forma', 'notes/Trip.forma']);
  assert.ok(vault.list().some((f) => f.path === 'notes/Other.md'));

  // a change in the folder is noticed once; a file that went is forgotten
  events.length = 0;
  await vault.refresh('notes');
  assert.deepEqual(events, [], 'nothing changed, nothing told');
  dir.put('notes/Trip.forma', 'trip changed', 9999);
  dir.put('notes/Late.forma', 'late');
  await vault.refresh('notes');
  assert.deepEqual(events.sort(), ['create:Late.forma', 'modify:Trip.forma']);
  (dir.children.get('notes') as FakeDir).children.delete('Late.forma');
  events.length = 0;
  await vault.refresh('notes');
  assert.deepEqual(events, ['delete:Late.forma']);
  assert.equal(vault.list().some((f) => f.path === 'notes/Late.forma'), false);

  // which of the folders it has files of a change touches: a file's own, a folder's that was renamed or went, all of them
  assert.deepEqual(vault.touched(['notes/x.png', 'other/y.md']), ['notes']);
  assert.deepEqual(vault.touched(['notes']).sort(), ['', 'notes'], 'the folder itself, and the one it is in');
  assert.deepEqual(vault.touched('all').sort(), ['', 'notes']);
  assert.equal(touches('Pics', 'Pics/2024/May'), true);
  assert.equal(touches('Pics', 'Pics2'), false);

  // a picture the screen asked for before it was there is told when it comes
  assert.equal(vault.get('notes/coming.png'), null);
  await tick();
  dir.put('notes/coming.png', new Uint8Array([1]));
  events.length = 0;
  await vault.refresh('notes');
  assert.deepEqual(events, ['create:coming.png']);

  // a write by the map (or a new attachment) is in the list at once, with its address
  await files.writeBytes('notes/new.png', new Uint8Array([5, 6]));
  assert.equal(vault.get('notes/new.png')?.size, 2);
  assert.match(vault.url('notes/new.png') ?? '', /^blob:/);

  // new attachments: Obsidian's setting (read only), a free name
  assert.equal(await vault.attachmentPath('shot.png', 'notes/Trip.forma'), 'notes/media/shot.png');
  await files.writeBytes('notes/media/shot.png', new Uint8Array([1]));
  assert.equal(await vault.attachmentPath('shot.png', 'notes/Trip.forma'), 'notes/media/shot 1.png');
  assert.equal(dir.at('.obsidian/app.json') !== null, true);
  const bare = new FakeDir();
  const bareVault = new WebVault(new BrowserFiles(bare));
  assert.equal(await bareVault.attachmentPath('a.png', 'x/Plan.forma'), 'x/a.png', 'no setting file: next to the map');

  // finding a link: the path as written, next to the map, then by name anywhere in the folder (not in hidden folders)
  assert.equal(await vault.find('Trip', 'Home.forma'), 'notes/Trip.forma', 'a name not at the top and not beside the map: a file already seen with that name');
  assert.equal(await vault.find('Trip', 'notes/Other.md'), 'notes/Trip.forma', 'next to the map, with the extension added');
  assert.equal(await vault.find('deep/er/Target', 'Home.forma'), 'deep/er/Target.forma', 'a path');
  assert.equal(await vault.find('Target#^abc', 'Home.forma'), 'deep/er/Target.forma', 'by name, a place in the file left out');
  assert.equal(await vault.find('Nothing', 'Home.forma'), null);
  assert.equal(await vault.find('app.json', 'Home.forma'), null, 'hidden folders are not searched');

  // links: following opens a map, tells about a note, tells when nothing is found
  const opened: string[] = [], said: string[] = [];
  const links = webLinks(vault, (p, a) => opened.push(`${p}${a ? '#' + a : ''}`), (m) => said.push(m));
  links.follow('Target#^n1', 'Home.forma');
  links.follow('Other', 'notes/Trip.forma');
  links.follow('Nothing', 'Home.forma');
  links.open({ path: 'Home.forma', anchor: 'z' });
  await tick(80);
  assert.deepEqual(opened.sort(), ['Home.forma#z', 'deep/er/Target.forma#n1']);
  assert.ok(said.some((m) => m.includes('Other.md') && m.includes('Obsidian')), said.join('|'));
  assert.ok(said.some((m) => m.startsWith('Not found: Nothing')));
  assert.equal(links.resolve('Home', 'x'), 'Home.forma');
  assert.equal(links.resolve('Nope', 'x'), null);
  assert.equal(links.textFor('notes/Other.md', 'x'), 'Other');
  assert.equal(links.textFor('Home.forma', 'x'), 'Home.forma');
  assert.deepEqual(links.placeLinks(), []);

  // the app's window: what its file list found can be linked to, and a followed link to another file goes outside
  events.length = 0;
  vault.known([{ path: 'far/away/Plan.forma', mtime: 1, size: 1 }, { path: 'far/away/photo.png', mtime: 1, size: 1 }]);
  assert.ok(vault.list().some((f) => f.path === 'far/away/Plan.forma'));
  assert.equal(vault.list().some((f) => f.path === 'far/away/photo.png'), false, 'spaces and notes only');
  assert.deepEqual(events, ['index:undefined']);
  const outside: string[] = [], tabs: string[] = [];
  const app = webLinks(vault, (p, _a, newTab) => tabs.push(`${p} ${newTab}`), () => {}, (p) => outside.push(p));
  app.open({ path: 'notes/Other.md' });
  app.open({ path: 'Home.forma' }, true);
  assert.deepEqual([outside, tabs], [['notes/Other.md'], ['Home.forma true']]);

  // renamed by the app itself: known at its new place at once, with its picture's address; nothing "went"
  events.length = paths.length = 0;
  const address = vault.url('notes/pic.png');
  vault.moved('notes', 'far/notes');
  assert.equal(vault.get('far/notes/pic.png')?.path, 'far/notes/pic.png');
  assert.equal(vault.url('far/notes/pic.png'), address);
  assert.equal(vault.list().some((f) => f.path.startsWith('notes/')), false);
  assert.equal(links.resolve('Trip', 'x'), 'far/notes/Trip.forma', 'links find it there');
  assert.ok(events.length > 0 && events.every((e: string) => e.startsWith('rename:')), events.join());
  assert.deepEqual(paths, [], 'the stores are not told of a file that went');
  vault.dropped('far/notes/Trip.forma');
  assert.deepEqual(paths, ['delete:far/notes/Trip.forma']);

  console.log('web vault ok');
})().catch((e) => { console.error(e); process.exit(1); });
