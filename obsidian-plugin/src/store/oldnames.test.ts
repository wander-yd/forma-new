// An old file name brought back by Syncthing (docs/design/file-name-follows-root.md, FN11, FN2 step): the map renamed on
// one device while the other changed it under the old name. The old-name file is merged into the renamed one, like a
// Syncthing conflict copy (FS12, FS13); a copy made on purpose, another map that once had the name, or a file open here
// are left alone. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { findTopic, type XmindDoc } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { namesOf, olderName, raceWinner, setNames } from './filename';
import { rootTitle } from './rootname';
import { MapStores } from './registry';
import type { FileSaver } from './filesaver';
import type { MapStore } from './mapstore';
import { MemoryVersions, savesOf, setSaves } from './saves';

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  times = new Map<string, number>();
  writes: string[] = [];
  trashed: string[] = [];
  renames: string[] = [];
  at = 0;
  async exists(p: string) { return [...this.data.keys()].some((k) => k.toLowerCase() === p.toLowerCase()); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.writes.push(p); this.put(p, b); }
  async modified(p: string) { return this.times.get(p) ?? null; }
  async list(folder: string) { return [...this.data.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder); }
  async trash(p: string) { this.trashed.push(p); this.data.delete(p); }
  async rename(from: string, to: string) {
    const b = this.data.get(from);
    if (!b) throw new Error(`${from} not found`);
    if (await this.exists(to)) throw new Error('Destination file already exists!');
    this.renames.push(`${from} > ${to}`);
    this.data.delete(from);
    this.put(to, b);
  }
  put(p: string, b: Uint8Array): void { this.data.set(p, b); this.times.set(p, this.at); }
  /** Another device saved [bytes] (edited by [edit], with a save id of its own) as [into]. */
  saveOn(device: string, bytes: Uint8Array, edit: (doc: XmindDoc) => void, into: string): void {
    const doc = readMap(bytes);
    edit(doc);
    setSaves(doc, [device, ...savesOf(doc)]);
    this.put(into, writeMap(doc, 'forma'));
  }
}

/** The map "Life", saved once by Forma as Life.forma (save id "v0"). */
function lifeBytes(rootId = 'root', name = 'Life.forma'): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: rootId, title: 'Life', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] } };
  setSaves(doc, ['v0']);
  setNames(doc, [name]);
  return writeMap(doc, 'forma');
}

const titleOf = (doc: XmindDoc, id: string): string | undefined => findTopic(doc.sheets[0].rootTopic, id)?.title;
const fileDoc = (files: MemFiles, p: string): XmindDoc => readMap(files.data.get(p)!);
const setTitle = (id: string, title: string) => (doc: XmindDoc): void => { findTopic(doc.sheets[0].rootTopic, id)!.title = title; };
const retitle = (id: string, title: string) => (doc: XmindDoc): boolean => { setTitle(id, title)(doc); return true; };

interface Opened { files: MemFiles; stores: MapStores; store: MapStore; told: string[]; versions: MemoryVersions }

/** Life.forma opened here (after [setup]), and nothing else. */
async function opened(path = 'Life.forma', setup?: (files: MemFiles) => void, files = new MemFiles()): Promise<Opened> {
  if (!files.data.has('Life.forma') && !setup) files.put('Life.forma', lifeBytes());
  setup?.(files);
  const told: string[] = [];
  let n = 0;
  const versions = new MemoryVersions();
  const stores = new MapStores(files, (_p, m) => told.push(m), {
    now: () => new Date(2026, 11, 15, 13, 12),
    versions,
    newId: () => `here${++n}`,
    rootTitle,
    follow: () => true,
  });
  const store = await stores.open(path);
  await settle(store);
  return { files, stores, store, told, versions };
}

/** Every step queued (and the steps they queued) has run. */
async function settle(store: MapStore): Promise<void> {
  for (let i = 0; i < 4; i++) await store.idle();
}

/** Life.forma opened here, its central Node renamed to Trip (so the file is Trip.forma now). [old]: Life.forma as it was. */
async function renamed(): Promise<Opened & { old: Uint8Array }> {
  const files = new MemFiles();
  const old = lifeBytes();
  files.put('Life.forma', old);
  const o = await opened('Life.forma', undefined, files);
  o.store.edit(retitle('root', 'Trip'));
  await settle(o.store);
  assert.deepEqual(files.renames, ['Life.forma > Trip.forma']);
  return { ...o, old };
}

async function run(): Promise<void> {
  // The pure rule: which of two files with the same central Node is an old name of the other.
  {
    assert.equal(olderName(['Trip.forma', 'Life.forma'], 'Trip.forma', 'Life.forma', ['Life.forma']), 'old', 'Life is an old name of Trip');
    assert.equal(olderName(['Trip.forma', 'Life.forma'], 'Trip.forma', 'Life.forma', []), 'old', 'a file from before names were kept');
    assert.equal(olderName(['Life.forma', 'Untitled.forma'], 'Trip.forma', 'Life.forma', ['Life.forma']), null, 'Trip is not settled under its name (a copy, or renamed and not saved yet)');
    assert.equal(olderName(['Trip.forma', 'Life.forma'], 'Trip.forma', 'Trip 1.forma', ['Trip.forma', 'Life.forma']), null, 'a copy of Trip is no old name of Trip');
    assert.equal(olderName(['Trip.forma', 'Life.forma'], 'Trip.forma', 'Journey.forma', ['Journey.forma', 'Life.forma']), 'race', 'both renamed from Life');
    assert.equal(olderName(['Trip.forma', 'Life.forma'], 'Trip.forma', 'Life.forma', ['Life.forma', 'Trip.forma']), 'race', 'each lists the other: renamed back on one side');
    assert.equal(olderName(['Trip.forma', 'Life.forma'], 'Trip.forma', 'Work.forma', ['Work.forma']), null, 'nothing shared');
    assert.equal(olderName(['Trip.forma'], 'Trip.forma', 'Journey.forma', ['Journey.forma']), null, 'neither was renamed');
    assert.equal(raceWinner({ path: 'Trip.forma', at: 5 }, { path: 'Journey.forma', at: 9 }), 'Journey.forma', 'saved later wins the name');
    assert.equal(raceWinner({ path: 'Trip.forma', at: 9 }, { path: 'Journey.forma', at: 9 }), raceWinner({ path: 'Journey.forma', at: 9 }, { path: 'Trip.forma', at: 9 }), 'a tie: both devices pick the same');
  }

  // FN11: the name the file had is written right after Forma renames it (not on some later save), so the other device
  // can tell the renamed file from a copy made on purpose.
  {
    const { files } = await renamed();
    assert.deepEqual(namesOf(fileDoc(files, 'Trip.forma')), ['Trip.forma', 'Life.forma'], 'FN11: settled under the new name at once');
  }

  // FN11: the phone changed the map under its old name before the rename reached it; Syncthing brings Life.forma back.
  // It is merged into Trip.forma (both sides' changes), and goes to the trash.
  {
    const { files, stores, store, told, old } = await renamed();
    store.edit(retitle('b', 'B typed here'));
    await settle(store);
    files.at = 100;
    files.saveOn('phone1', old, setTitle('a', 'A from the phone'), 'Life.forma');
    stores.changedOutside('Life.forma');
    await settle(store);
    const doc = fileDoc(files, 'Trip.forma');
    assert.deepEqual([titleOf(doc, 'root'), titleOf(doc, 'a'), titleOf(doc, 'b')], ['Trip', 'A from the phone', 'B typed here'], 'FN11: both changes are in');
    assert.equal(titleOf(store.doc, 'a'), 'A from the phone', 'and shown');
    assert.deepEqual(files.trashed, ['Life.forma'], 'a clean merge moves the old-name file to the trash');
    assert.ok(told.some((m) => m.includes('Life.forma') && m.includes('Trip.forma') && /trash/.test(m)), told.join(' | '));
    assert.deepEqual(files.renames, ['Life.forma > Trip.forma'], 'the merged-in title is not one changed here: no rename');
  }

  // FN11: the renamed map was closed when the old name came back: it is merged when the map is opened.
  {
    const first = await renamed();
    first.stores.release(first.store);
    await settle(first.store);
    first.files.at = 100;
    first.files.saveOn('phone1', first.old, setTitle('a', 'A from the phone'), 'Life.forma');
    assert.equal(first.stores.size, 0, 'closed');
    const files = first.files;
    const store = await first.stores.open('Trip.forma'); // the same device: it still keeps the versions it saw
    await settle(store);
    assert.equal(titleOf(store.doc, 'a'), 'A from the phone');
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A from the phone');
    assert.deepEqual(files.trashed, ['Life.forma']);
  }

  // FN11: Syncthing's conflict copy of the old name counts the same.
  {
    const { files, stores, store, old } = await renamed();
    const copy = 'Life.sync-conflict-20261215-131300-ABCDEFG.forma';
    files.saveOn('phone1', old, setTitle('a', 'A from the phone'), copy);
    stores.changedOutside(copy);
    await settle(store);
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A from the phone');
    assert.deepEqual(files.trashed, [copy]);
  }

  // FN11 with FS13: both changed the same Node. The later one is kept in Trip.forma; the old-name file stays with the
  // other side, and is not merged again on the next open (its save id is in Trip's chain).
  {
    const { files, stores, store, told, old } = await renamed();
    files.at = 50;
    store.edit(retitle('a', 'A typed here'));
    await settle(store);
    files.at = new Date(2026, 11, 15, 14, 0).getTime(); // after the edit here (13:12)
    files.saveOn('phone1', old, setTitle('a', 'A from the phone'), 'Life.forma');
    stores.changedOutside('Life.forma');
    await settle(store);
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A from the phone', 'the later one');
    const copy = 'Trip (conflict 2026-12-15 1312).forma';
    assert.equal(titleOf(fileDoc(files, copy), 'a'), 'A typed here', 'the side that lost is kept in a copy');
    assert.deepEqual(files.trashed, ['Life.forma'], 'Life.forma is all in Trip.forma now: no third file is left');
    assert.ok(told.some((m) => m.includes('Life.forma') && m.includes('A from the phone')), told.join(' | '));
    stores.release(store);
    await settle(store);
    const before = files.writes.length;
    const again = await opened('Trip.forma', () => {}, files);
    assert.equal(files.writes.length, before, 'Forma\'s own copy is not merged on the next open');
    void again;
  }

  // FN11 with FS13, the other way: the edit here is the later one. Trip keeps it, and Life.forma (the side that lost)
  // stays as it is; it is not merged again on the next open (its save id is in Trip's chain).
  {
    const { files, stores, store, old } = await renamed();
    files.at = 1;
    files.saveOn('phone1', old, setTitle('a', 'A from the phone'), 'Life.forma');
    store.edit(retitle('a', 'A typed here'));
    await settle(store);
    stores.changedOutside('Life.forma');
    await settle(store);
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A typed here');
    assert.ok(files.data.has('Life.forma'), 'the side that lost stays');
    assert.deepEqual(files.trashed, []);
    stores.release(store);
    await settle(store);
    const before = files.writes.length;
    await opened('Trip.forma', () => {}, files);
    assert.equal(files.writes.length, before, 'not merged again');
    assert.deepEqual(files.trashed, []);
  }

  // A copy made on purpose (Obsidian's Make a copy): same central Node, its own name in no list. Left alone both ways,
  // and once saved it starts its own list of names (it does not inherit the original's, which would make it look like
  // the original renamed).
  {
    const { files, stores, store } = await renamed();
    files.put('Trip 1.forma', files.data.get('Trip.forma')!);
    stores.changedOutside('Trip 1.forma');
    await settle(store);
    assert.deepEqual(files.trashed, [], 'the copy is not merged into the original');
    const copy = await stores.open('Trip 1.forma');
    await settle(copy);
    copy.edit(retitle('a', 'A in the copy'));
    await settle(copy);
    assert.deepEqual(namesOf(fileDoc(files, 'Trip 1.forma')), ['Trip 1.forma'], 'a copy starts its own names');
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A', 'the original is untouched');
    store.edit(retitle('b', 'B in the original'));
    await settle(store);
    stores.changedOutside('Trip 1.forma');
    stores.changedOutside('Trip.forma');
    await settle(store);
    await settle(copy);
    assert.deepEqual(files.trashed, []);
    assert.equal(titleOf(fileDoc(files, 'Trip 1.forma'), 'b'), 'B', 'nothing crossed over');
  }

  // A file renamed by hand while closed (names[0] is the old name, and that file is gone): its names go on.
  {
    const files = new MemFiles();
    files.put('Master.forma', lifeBytes());
    const { store } = await opened('Master.forma', () => {}, files);
    store.edit(retitle('a', 'A2'));
    await settle(store);
    assert.deepEqual(namesOf(fileDoc(files, 'Master.forma')), ['Master.forma', 'Life.forma'], 'renamed, not a copy: the old name is kept');
  }

  // Another map that once had the name (a different central Node) is left alone.
  {
    const { files, stores, store } = await renamed();
    files.at = 100;
    files.put('Life.forma', lifeBytes('another root'));
    stores.changedOutside('Life.forma');
    await settle(store);
    assert.deepEqual(files.trashed, []);
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A');
  }

  // The old-name file is open here (someone is looking at it, maybe typing): not merged or trashed under them.
  {
    const { files, stores, store, old } = await renamed();
    files.at = 100;
    files.saveOn('phone1', old, setTitle('a', 'A from the phone'), 'Life.forma');
    const life = await stores.open('Life.forma');
    await settle(life);
    stores.changedOutside('Life.forma');
    await settle(store);
    assert.deepEqual(files.trashed, []);
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A');
    // Closed again: the next look at it (an event) merges it.
    stores.release(life);
    await settle(life);
    stores.changedOutside('Life.forma');
    await settle(store);
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A from the phone');
    assert.deepEqual(files.trashed, ['Life.forma']);
  }

  // Both devices renamed (here Trip, there Journey): the one saved later wins the name. Journey saved earlier: it is
  // merged into Trip here. Journey saved later: Trip is open here, so nothing is done under it (the other device, where
  // Journey wins, merges Trip in; the result reaches here through Syncthing).
  {
    const { files, stores, store, old } = await renamed();
    files.at = 1;
    files.saveOn('phone1', old, (d) => { setTitle('root', 'Journey')(d); setTitle('a', 'A on the phone')(d); setNames(d, ['Journey.forma', 'Life.forma']); }, 'Journey.forma');
    files.times.set('Trip.forma', 50);
    stores.changedOutside('Journey.forma');
    await settle(store);
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'a'), 'A on the phone', 'earlier Journey merged into Trip');
    assert.equal(titleOf(fileDoc(files, 'Trip.forma'), 'root'), 'Trip', 'the name stays the one saved later');
    assert.deepEqual(files.trashed, [], 'both changed the central Node, so Journey stays as it is (FS13): nothing is lost');
  }
  {
    const { files, stores, store, old } = await renamed();
    files.at = 1000;
    files.saveOn('phone1', old, (d) => { setTitle('root', 'Journey')(d); setNames(d, ['Journey.forma', 'Life.forma']); }, 'Journey.forma');
    files.times.set('Trip.forma', 50);
    stores.changedOutside('Journey.forma');
    await settle(store);
    assert.deepEqual(files.trashed, [], 'the later Journey wins the name: Trip, open here, is not touched');
    assert.ok(files.data.has('Trip.forma') && files.data.has('Journey.forma'));
  }

  // Renamed by hand while open: the new name is written at once. Moved to another folder: the name did not change,
  // nothing is written.
  {
    const files = new MemFiles();
    files.put('Life.forma', lifeBytes());
    const { stores, store, versions } = await opened('Life.forma', () => {}, files);
    files.writes.length = 0;
    files.data.set('Master.forma', files.data.get('Life.forma')!);
    files.data.delete('Life.forma');
    stores.rename('Life.forma', 'Master.forma');
    await settle(store);
    assert.deepEqual(files.writes, ['Master.forma']);
    assert.deepEqual(namesOf(fileDoc(files, 'Master.forma')), ['Master.forma', 'Life.forma']);
    // Version pruning follows the file to its new path.
    assert.equal(versions.pathOf('v0'), 'Master.forma', 'versions are kept under the new path');
    files.writes.length = 0;
    files.data.set('Maps/Master.forma', files.data.get('Master.forma')!);
    files.data.delete('Master.forma');
    stores.rename('Master.forma', 'Maps/Master.forma');
    await settle(store);
    assert.deepEqual(files.writes, [], 'a folder move keeps the name: nothing to write');
    assert.equal(versions.pathOf('v0'), 'Maps/Master.forma');
    assert.equal((store.saver as FileSaver).path, 'Maps/Master.forma');
  }

  console.log('ok - old file names coming back (FN11)');
}

export const oldNamesDone = run();
oldNamesDone.catch((e) => { console.error(e); process.exit(1); });
