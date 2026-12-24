// What the open file needs of the vault, behind the platform (src/vault/): links to other files, the pictures of notes
// and where an attachment goes. The vault here is a stand-in made of the platform's own interfaces. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Links, Vault, VaultEvent, VaultFile } from '../core/platform';
import { newForma, readMap, writeMap } from '../forma';
import { setNames } from '../store/filename';
import { LinkFiles, newVaultIndex } from './linkfiles';
import { VaultPictures } from './pictures';
import { attachHost, saverFor } from './attachhost';

const bytes = new Map<string, Uint8Array>([
  ['Plans/Japan.forma', newForma()],
  ['Pics/cat.png', new Uint8Array([1, 2, 3])],
  ['Notes/Day 1.md', new TextEncoder().encode('x')],
  ['Broken.forma', new Uint8Array([9, 9])],
]);
const fileOf = (path: string): VaultFile => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return { path, name, basename: name.slice(0, dot), extension: name.slice(dot + 1), mtime: 1, size: bytes.get(path)!.length };
};
const listeners = new Set<(e: VaultEvent, f?: { name: string }) => void>();
const vault: Vault = {
  list: (ext) => [...bytes.keys()].map(fileOf).filter((f) => !ext || ext.includes(f.extension)),
  get: (p) => (bytes.has(p) ? fileOf(p) : null),
  url: (p) => (bytes.has(p) ? `mem://${p}` : null),
  attachmentPath: async (name, from) => `Attachments/${name}<${from}`,
  watch: (on) => { listeners.add(on); return () => { listeners.delete(on); }; },
};
const found = (link: string): string | null => [...bytes.keys()].find((p) => p === link || p.endsWith(`/${link}`) || p.replace(/\.[^.]+$/, '').endsWith(`/${link}`)) ?? null;
const links: Links = {
  open: () => {}, follow: () => {},
  resolve: (text) => found(text),
  textFor: (path) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, ''),
  placeLinks: () => [],
  tags: () => ['#Idea', '#idea', '#2024'],
};
let reads = 0;
const files = {
  exists: async () => true, read: async () => '', write: async () => {}, mkdir: async () => {},
  readBytes: async (p: string) => { reads++; const b = bytes.get(p); if (!b) throw new Error('gone'); return b; },
  writeBytes: async (p: string, b: Uint8Array) => { bytes.set(p, b); },
};
const platform = { files, vault, links };

(async () => {
  // Links to other files.
  {
    const own = 'Trips/Trip.forma';
    const lf = new LinkFiles(platform, () => own, () => ({ id: 'root', title: 'Trip', children: { attached: [{ id: 'a', title: 'Day 1' }] } }));
    assert.equal(lf.resolve({ file: 'Japan', id: 'x' } as never)?.path, 'Plans/Japan.forma', 'a name means the file the platform says');
    assert.equal(lf.resolve({ file: '', id: 'x' } as never), null, 'no file name: this file');
    assert.equal(lf.resolve({ file: 'nothing', id: 'x' } as never), null);
    assert.deepEqual(lf.vaultTags(), ['#Idea', '#idea', '#2024'], 'the vault\'s tags come from the platform');
    assert.equal(lf.isForma({ extension: 'FORMA' }), true);
    assert.equal(lf.isForma({ extension: 'md' }), false);
    assert.deepEqual(lf.here().map((p) => p.id), ['root', 'a']);
    assert.equal(await lf.has('Plans/Japan.forma', 'nope'), false, 'a Forma file is read through the platform files');
    assert.ok(reads > 0);
    // Which maps link to a note, asked before it goes to the trash: this one as it is now, and the others.
    const map = readMap(newForma());
    map.sheets[0].rootTopic.title = 'see [[Day 1]]';
    bytes.set('Trips/Other.forma', writeMap(map, 'forma'));
    assert.deepEqual(await lf.naming('Notes/Day 1.md'), { here: false, spaces: ['Trips/Other.forma'] });
    const linking = new LinkFiles(platform, () => own, () => ({ id: 'root', title: 'x', notes: { plain: { content: '[a](../Notes/Day%201.md)' } } }));
    assert.deepEqual(await linking.naming('Notes/Day 1.md'), { here: true, spaces: ['Trips/Other.forma'] });
    assert.deepEqual(await linking.naming('Pics/cat.png'), { here: false, spaces: [] });
    bytes.delete('Trips/Other.forma');
    assert.equal(await lf.has('Plans/Missing.forma', 'a'), null, 'a file that is not there');
    assert.equal(await lf.has('Broken.forma', 'a'), null, 'a file that cannot be read');
    assert.equal(await lf.titleOf({ file: '', id: 'a' } as never), 'Day 1', 'this file: its own places');
    assert.equal(await lf.titleOf({ file: 'nothing', id: 'a' } as never), null);
    // The search: this file's places, then the notes of the vault by their link text.
    const hits = await lf.search('day');
    assert.ok(hits.some((h) => h.kind === 'here' && h.label === 'Day 1'));
    assert.ok(hits.some((h) => h.kind === 'note' && h.target === 'Day 1'), 'a note of the vault: the text the platform gives');
    assert.deepEqual(await lf.search(''), (await lf.search('')).filter((h) => h.kind === 'here'), 'nothing typed: this file only');
  }

  // FN16: a link that names a file which is not there any more is resolved through the names the Forma files remember
  // (the map was renamed): hover titles and "Who links here" work without rewriting the file that links.
  {
    const named = (rootId: string, names: string[], kids: { id: string; title: string }[]): Uint8Array => {
      const doc = readMap(newForma());
      doc.sheets[0].rootTopic = { id: rootId, title: 'T', children: { attached: kids } };
      setNames(doc, names);
      return writeMap(doc, 'forma');
    };
    bytes.set('Trips/Trip.forma', named('r1', ['Trip.forma', 'Life.forma'], [{ id: 'day', title: 'Day 1' }]));
    bytes.set('Work/Plan.forma', named('r2', ['Plan.forma', 'Untitled.forma'], [{ id: 'p', title: 'Plan' }]));
    bytes.set('Home/House.forma', named('r3', ['House.forma', 'Untitled.forma'], [{ id: 'h', title: 'House' }]));
    const own = 'Notes/Other.forma';
    bytes.set(own, newForma());
    const lf = new LinkFiles(platform, () => own, () => null);
    await lf.ready('Life.forma#^day');
    assert.equal(lf.resolvePath('Life.forma', own), 'Trips/Trip.forma', 'FN16: the file that was called Life.forma');
    assert.equal(lf.resolve({ file: 'Life.forma', id: 'day' } as never)?.path, 'Trips/Trip.forma');
    assert.equal(await lf.titleOf({ file: 'Life.forma', id: 'day' } as never), 'Day 1 (Trip.forma)', 'FN16: hover shows the title');
    assert.equal(lf.label('Life.forma#^day'), 'Trip.forma › Day 1');
    assert.equal(lf.resolvePath('Untitled.forma', own), null, 'two maps were once Untitled: no guess');
    assert.equal(lf.resolvePath('Work/Untitled.forma', own), 'Work/Plan.forma', 'the folder in the link tells them apart');
    assert.equal((await lf.locate('h', own, 'Untitled.forma'))?.path, 'Home/House.forma', 'a click finds the place by its id');
    assert.equal(lf.resolvePath('Nothing.forma', own), null);
    assert.equal(lf.named('Life'), 'Trips/Trip.forma', 'a name with no ending means the Forma file too');
    assert.equal(lf.named('Life.forma'), 'Trips/Trip.forma');
    assert.equal(lf.named('Nothing'), null);
    bytes.set('A/Both.forma', newForma()); bytes.set('B/Both.md', new Uint8Array());
    assert.equal(lf.named('Both'), 'B/Both.md', 'a note of that name comes first, also where the app would take the Forma file (web)');
    assert.equal(lf.named('Both.forma'), 'A/Both.forma');
    bytes.delete('A/Both.forma'); bytes.delete('B/Both.md');
    // "Who links here": the open file is Trip; another file links to Life.forma#^day.
    const sources = await new LinkFiles(platform, () => 'Trips/Trip.forma', () => null).backlinkSources();
    assert.equal(sources.resolve('Life.forma', own), 'Trips/Trip.forma', 'FN16: backlinks see the old name as the open file');
    for (const p of ['Trips/Trip.forma', 'Work/Plan.forma', 'Home/House.forma', own]) bytes.delete(p);
  }

  // Two tabs with one index (the app's): what one read, the other has.
  {
    const own = 'Notes/Other.forma';
    bytes.set(own, newForma());
    bytes.set('Trips/Trip.forma', newForma());
    const index = newVaultIndex(platform.files, platform.vault);
    const tabA = new LinkFiles(platform, () => own, () => null, undefined, index);
    const tabB = new LinkFiles(platform, () => own, () => null, undefined, index);
    await tabA.backlinkSources();
    const before = reads;
    await tabB.backlinkSources();
    await tabB.search('trip');
    await tabB.searchEntries();
    assert.equal(reads - before, 3, 'only the search entries are new (each Forma file but the open one is read once more); the links are known');
    const again = reads;
    await tabA.searchEntries(); await tabA.backlinkSources(); await tabB.searchEntries();
    assert.equal(reads, again, 'nothing is read twice for an unchanged file');
    for (const p of [own, 'Trips/Trip.forma']) bytes.delete(p);
  }

  // Pictures.
  {
    const own = 'Trips/Trip.forma';
    const pics = new VaultPictures(platform, () => own);
    assert.equal(pics.url('cat.png'), 'mem://Pics/cat.png');
    assert.deepEqual(pics.info('cat.png'), { size: 3 });
    assert.equal(pics.path('cat.png#page=2'), 'Pics/cat.png', 'what comes after # is not part of the file');
    assert.equal(pics.url('dog.png'), null);
    assert.deepEqual([...pics.missing], ['dog.png'], 'a picture with no file is remembered, so the view looks again');
    assert.equal(pics.info('dog.png'), null);
    // A file saved a moment ago: the platform's index may not know it yet, the vault does.
    bytes.set('Attachments/dog.png', new Uint8Array(5));
    const before = links.resolve;
    links.resolve = (t, f) => (t === 'dog.png' ? null : before(t, f));
    assert.equal(pics.url('dog.png'), null, 'not known by name yet');
    pics.remember('Attachments/dog.png');
    assert.equal(pics.url('dog.png'), 'mem://Attachments/dog.png', 'known by the path it was saved at');
    assert.equal(pics.missing.has('dog.png'), false);
    links.resolve = before;
    // Sizes learned from loaded pictures.
    assert.equal(pics.natural('cat.png'), null);
    assert.equal(pics.learn('cat.png', { w: 4, h: 2 }), true);
    assert.equal(pics.learn('cat.png', { w: 4, h: 2 }), false, 'the same size is no news');
    assert.deepEqual(pics.natural('cat.png'), { w: 4, h: 2 });
    // The texts of another file (a card behind a door): a link means what it means there, and has its own size.
    const other = 'Work/Work.forma';
    bytes.set('Work/cat.png', new Uint8Array(7));
    links.resolve = (t, f) => (t === 'cat.png' && f.startsWith('Work/') ? 'Work/cat.png' : before(t, f));
    const there = pics.of(other);
    assert.equal(there.url('cat.png'), 'mem://Work/cat.png');
    assert.equal(pics.url('cat.png'), 'mem://Pics/cat.png', 'the open file as before');
    assert.equal(there.natural('cat.png'), null, 'not the size of the other file of that name');
    assert.ok(pics.of(other) === there && pics.of(null) === pics && pics.of(own) === pics && there.of(own) !== there);
    assert.equal(there.url('later.png'), null);
    assert.equal(pics.missing.size, 1, 'what it misses makes the view look again too');
    pics.remember('Attachments/later.png');
    bytes.set('Attachments/later.png', new Uint8Array(1));
    assert.equal(there.url('later.png'), 'mem://Attachments/later.png', 'a file just saved is known to all');
    assert.equal(pics.missing.size, 0);
    links.resolve = before;
    for (const p of ['Work/cat.png', 'Attachments/later.png']) bytes.delete(p);
  }

  // Where an attachment goes, and which file a link means.
  {
    const host = attachHost(platform);
    assert.equal(await host.available('a.png', 'Trips/Trip.forma'), 'Attachments/a.png<Trips/Trip.forma');
    assert.equal(host.find('cat.png#page=1', 'Trips/Trip.forma'), 'Pics/cat.png', 'without what follows #');
    assert.equal(host.find('nope.png', 'Trips/Trip.forma'), null);
    // Saved for the file its line goes in, whichever is open; its picture shows at once.
    const pics = new VaultPictures(platform, () => 'Trips/Trip.forma');
    const saved = await saverFor(platform, pics)('new.png', new Uint8Array(4), 'Work/Work.forma');
    assert.equal(saved.path, 'Attachments/new.png<Work/Work.forma');
    assert.equal(pics.url(saved.path), `mem://${saved.path}`);
    bytes.delete(saved.path);
  }

  // Watching the vault: stopping takes the listener away.
  {
    const seen: string[] = [];
    const stop = vault.watch((e) => seen.push(e));
    assert.equal(listeners.size, 1);
    stop();
    assert.equal(listeners.size, 0);
  }
  console.log('vault ok');
})().catch((e) => { console.error(e); process.exit(1); });
