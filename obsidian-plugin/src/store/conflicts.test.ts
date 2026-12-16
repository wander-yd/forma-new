// Merging with the right base, and Syncthing's conflict copies (docs/design/file-sync.md §7, N5b, FS12, FS13, FS16).
// Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { ViewHost, type ViewEffects } from '../viewhost';
import { findTopic, type RawTopic, type XmindDoc } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { speed } from '../core/speedlog';
import { MapStores } from './registry';
import type { MapStore } from './mapstore';
import { CHAIN, KEEP_BYTES, MemoryVersions, versionsToDrop, isConflictCopy, joinChains, savesOf, setSaves, syncOriginal } from './saves';

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  times = new Map<string, number>();
  writes: string[] = [];
  trashed: string[] = [];
  /** The time a file written now gets (ms). */
  at = 0;
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.writes.push(p); this.put(p, b); }
  async modified(p: string) { return this.times.get(p) ?? null; }
  async list(folder: string) { return [...this.data.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder); }
  async trash(p: string) { this.trashed.push(p); this.data.delete(p); }
  put(p: string, b: Uint8Array): void { this.data.set(p, b); this.times.set(p, this.at); }
  /** Another device saved the file (with Forma N5b: a save id of its own in front of the chain). */
  saveOn(device: string, p: string, edit: (doc: XmindDoc) => void, into = p): void {
    const doc = readMap(this.data.get(p)!);
    edit(doc);
    setSaves(doc, [device, ...savesOf(doc)]);
    this.put(into, writeMap(doc, 'forma'));
  }
}

/** A map file saved once by Forma (save id "v0"). */
function mapBytes(): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] } };
  setSaves(doc, ['v0']);
  return writeMap(doc, 'forma');
}

function view(): ViewHost {
  const effects: ViewEffects = {
    cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: [text] }), notice: () => {},
  };
  return new ViewHost(effects);
}

const titleOf = (doc: XmindDoc, id: string): string | undefined => findTopic(doc.sheets[0].rootTopic, id)?.title;
const fileDoc = (files: MemFiles, p: string): XmindDoc => readMap(files.data.get(p)!);
const setTitle = (id: string, title: string) => (doc: XmindDoc): void => { findTopic(doc.sheets[0].rootTopic, id)!.title = title; };
const kids = (doc: XmindDoc): RawTopic[] => doc.sheets[0].rootTopic.children!.attached!;

async function opened(path = 'Life.forma', setup?: (files: MemFiles) => void): Promise<{ files: MemFiles; stores: MapStores; store: MapStore; A: ViewHost; told: string[] }> {
  const files = new MemFiles();
  files.put('Life.forma', mapBytes());
  setup?.(files);
  const told: string[] = [];
  let n = 0;
  const stores = new MapStores(files, (_p, m) => told.push(m), {
    now: () => new Date(2026, 11, 15, 13, 12),
    versions: new MemoryVersions(),
    newId: () => `here${++n}`,
  });
  const store = await stores.open(path);
  await store.idle();
  const A = view();
  A.attach(store);
  return { files, stores, store, A, told };
}

async function run(): Promise<void> {
  // The chain: every save puts a new id in front, the ids before it stay, only the last CHAIN are kept.
  {
    const { files, store, A } = await opened();
    A.setTitle('a', 'one');
    A.setTitle('a', 'two');
    await store.idle();
    assert.deepEqual(savesOf(fileDoc(files, 'Life.forma')), ['here2', 'here1', 'v0']);
    const doc = readMap(files.data.get('Life.forma')!);
    setSaves(doc, Array.from({ length: CHAIN + 30 }, (_, i) => `x${i}`));
    assert.equal(savesOf(doc).length, CHAIN);
    assert.deepEqual(joinChains(['m1', 'v0'], ['t1', 't2', 'v0']), ['m1', 't1', 'v0', 't2'], 'both chains, newest first');
  }

  // The speed report (P5): a put tells how long it waited before it ran, and the store can say how many versions it keeps
  {
    const v = new MemoryVersions(() => 5);
    const waits: number[] = [];
    await v.put('a', 'One.forma', new Uint8Array(10), false, (ms) => waits.push(ms));
    await v.put('b', 'One.forma', new Uint8Array(20), false, (ms) => waits.push(ms));
    await v.put('c', 'Two.forma', new Uint8Array(30), false);
    assert.deepEqual(waits, [0, 0], 'memory has no queue: it ran at once');
    assert.deepEqual(await v.stats(), { versions: 3, maps: 2, bytes: 60 });
    const { store, A } = await opened();
    A.setTitle('a', 'x');
    await store.idle();
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(speed.summary().some((s) => s.kind === 'versions wait'), 'a kept version notes its wait');
    assert.ok(speed.summary().some((s) => s.kind === 'versions put (wall)'), 'the whole put is named by what it is: wall time');
    assert.ok((await store.versionStats())!.versions >= 1);
  }

  // The base is the newest version both sides have (by save id), not the last one read from the file: a Node added
  // here, then deleted on the phone (which had it) while something else was changed here, stays deleted.
  {
    const { files, store, A } = await opened();
    const x = 'x';
    A.change(() => { kids(A.doc!).push({ id: x, title: 'X' }); return x; });
    await store.idle();
    files.saveOn('phone1', 'Life.forma', (d) => { d.sheets[0].rootTopic.children!.attached = kids(d).filter((t) => t.id !== x); });
    A.setTitle('a', 'A typed here');
    await store.idle();
    const doc = fileDoc(files, 'Life.forma');
    assert.equal(titleOf(doc, x), undefined, 'the phone deleted X after it had it: X stays deleted');
    assert.equal(titleOf(doc, 'a'), 'A typed here', 'the edit here is in');
    assert.deepEqual(files.writes.filter((p) => p !== 'Life.forma'), [], 'nothing clashed: no copy');
    const chain = savesOf(doc);
    assert.ok(chain.includes('phone1') && chain.includes('here1'), 'the merged file carries both chains');
  }

  // No shared version known (both sides have save ids, none in common): nothing is taken as deleted, the later map
  // plus what only the other has, and the other is kept in a copy.
  {
    const { files, store, A } = await opened();
    const other = readMap(mapBytes());
    other.sheets[0].id = readMap(files.data.get('Life.forma')!).sheets[0].id;
    kids(other).push({ id: 'p', title: 'P from the phone' });
    other.sheets[0].rootTopic.children!.attached = kids(other).filter((t) => t.id !== 'b');
    setSaves(other, ['stranger']);
    files.at = new Date(2026, 11, 15, 14, 0).getTime();
    files.put('Life.forma', writeMap(other, 'forma'));
    A.setTitle('a', 'A typed here');
    await store.idle();
    const doc = fileDoc(files, 'Life.forma');
    assert.equal(titleOf(doc, 'p'), 'P from the phone');
    assert.equal(titleOf(doc, 'b'), 'B', 'not taken as deleted');
    assert.ok(files.data.has('Life (conflict 2026-12-15 1312).forma'), 'the other side is kept in a copy');
  }

  // FS12/FS13: Syncthing kept the phone's version as the file and renamed ours into a conflict copy. The map shows the
  // file (the phone's) first; when the copy arrives it is merged in (both sides' changes), and goes to the trash.
  {
    const { files, stores, store, A, told } = await opened();
    A.setTitle('a', 'A typed here');
    await store.idle();
    const ours = files.data.get('Life.forma')!;
    files.saveOn('phone1', 'Life.forma', setTitle('b', 'B from the phone'));
    // The phone saved from the version before ours (Syncthing then chose its file): put "v0" back under the phone's id.
    const phone = fileDoc(files, 'Life.forma');
    findTopic(phone.sheets[0].rootTopic, 'a')!.title = 'A';
    setSaves(phone, ['phone1', 'v0']);
    files.put('Life.forma', writeMap(phone, 'forma'));
    const copy = 'Life.sync-conflict-20261215-131300-ABCDEFG.forma';
    files.put(copy, ours);
    stores.changedOutside('Life.forma');
    stores.changedOutside(copy);
    await store.idle();
    await store.idle();
    const doc = fileDoc(files, 'Life.forma');
    assert.deepEqual([titleOf(doc, 'a'), titleOf(doc, 'b')], ['A typed here', 'B from the phone'], 'FS12: both changes are in');
    assert.equal(titleOf(A.doc!, 'a'), 'A typed here', 'and shown');
    assert.deepEqual(files.trashed, [copy], 'FS13: a clean merge moves the copy to the trash');
    assert.ok(told.some((m) => m.includes(copy) && /trash/.test(m)));
  }

  // FS13: the copy and the file changed the same Node: the later one wins, and Syncthing's copy stays (here it lost,
  // so it holds the other side).
  {
    const { files, stores, store, told } = await opened();
    const copy = 'Life.sync-conflict-20261215-131300-ABCDEFG.forma';
    files.at = 100;
    files.saveOn('phone1', 'Life.forma', setTitle('a', 'A on the phone'));
    files.at = 50;
    files.saveOn('pc1', 'Life.forma', setTitle('a', 'A on the laptop'), copy);
    // The copy came from v0 too, not from the phone's version.
    const c = fileDoc(files, copy);
    setSaves(c, ['pc1', 'v0']);
    files.put(copy, writeMap(c, 'forma'));
    files.times.set(copy, 50);
    stores.changedOutside('Life.forma');
    stores.changedOutside(copy);
    await store.idle();
    await store.idle();
    assert.equal(titleOf(fileDoc(files, 'Life.forma'), 'a'), 'A on the phone', 'the later one is kept');
    assert.ok(files.data.has(copy), 'FS13: the copy with the other side stays');
    assert.deepEqual(files.trashed, []);
    assert.ok(told.some((m) => m.includes(copy) && m.includes('A on the phone')), 'the message names the Node and the copy');
    // The map closed and opened again: nothing more is merged (Forma's copy is not Syncthing's).
    const again = new MapStores(files, (_p, m) => told.push(m));
    const before = files.writes.length;
    const s2 = await again.open('Life.forma');
    await s2.idle();
    await s2.idle();
    assert.equal(files.writes.length, before, 'FS13: a copy kept after a clash is not merged again on the next open');
  }

  // FS13: the copy changed the Node later than the file: the copy's version is kept in the map, Syncthing's copy stays,
  // and the map's own version goes into a copy of Forma's (the side that lost is always kept).
  {
    const { files, stores, store } = await opened();
    const copy = 'Life.sync-conflict-20261215-131300-ABCDEFG.forma';
    files.at = 50;
    files.saveOn('phone1', 'Life.forma', setTitle('a', 'A on the phone'));
    files.at = 100;
    files.saveOn('pc1', 'Life.forma', setTitle('a', 'A on the laptop'), copy);
    const c = fileDoc(files, copy);
    findTopic(c.sheets[0].rootTopic, 'a')!.title = 'A on the laptop';
    setSaves(c, ['pc1', 'v0']);
    files.put(copy, writeMap(c, 'forma'));
    stores.changedOutside('Life.forma');
    stores.changedOutside(copy);
    await store.idle();
    await store.idle();
    assert.equal(titleOf(fileDoc(files, 'Life.forma'), 'a'), 'A on the laptop');
    assert.equal(titleOf(fileDoc(files, 'Life (conflict 2026-12-15 1312).forma'), 'a'), 'A on the phone');
    assert.ok(files.data.has(copy));
  }

  // FS12: a conflict copy left while the map was closed is merged in when the map is opened.
  {
    const copy = 'Life.sync-conflict-20261215-131300-ABCDEFG.forma';
    const { files, store } = await opened('Life.forma', (f) => f.saveOn('pc1', 'Life.forma', setTitle('b', 'B on the laptop'), copy));
    await store.idle();
    await store.idle();
    assert.equal(titleOf(store.doc, 'b'), 'B on the laptop');
    assert.equal(titleOf(fileDoc(files, 'Life.forma'), 'b'), 'B on the laptop');
    assert.deepEqual(files.trashed, [copy]);
  }

  // FS16: a conflict copy opens read-only: shown, never saved, and the first change says so.
  {
    const copy = 'Life.sync-conflict-20261215-131300-ABCDEFG.forma';
    const { files, store, A, told } = await opened(copy, (f) => f.put(copy, mapBytes()));
    assert.equal(store.readOnly, true);
    files.writes.length = 0;
    A.setTitle('a', 'typed in the copy');
    A.setTitle('a', 'again');
    await store.idle();
    assert.deepEqual(files.writes, [], 'FS16: nothing is written');
    assert.equal(told.filter((m) => /conflict copy/.test(m)).length, 1, 'said once');
    assert.equal(isConflictCopy('Life (conflict 2026-12-15 1312).forma'), true, "Forma's own copies too");
    assert.equal(isConflictCopy('Life (conflict 2026-12-15 1312) 2.forma'), true);
    assert.equal(isConflictCopy('Life.forma'), false);
    assert.equal(syncOriginal('Maps/Life.sync-conflict-20261215-131300-ABCDEFG.forma'), 'Maps/Life.forma');
    assert.equal(syncOriginal('Maps/Life.forma'), null);
  }

  // The versions a device keeps: the newest few of each map; older ones thinned out (one an hour for two days, then one
  // a day), so a version both devices share is still there after many edits here; nothing older than 30 days.
  {
    let now = Date.UTC(2026, 11, 1);
    const v = new MemoryVersions(() => now);
    await v.put('phone', 'Life.forma', new Uint8Array([1]), true);
    for (let i = 0; i < 40; i++) { now += 60_000; await v.put(`id${i}`, 'Life.forma', new Uint8Array([i])); }
    await v.put('other', 'Work.forma', new Uint8Array([9]));
    assert.deepEqual(await v.get('id39'), new Uint8Array([39]), 'the newest stay');
    assert.equal(await v.get('id20'), null, 'many from the same hour: only the newest few');
    assert.deepEqual(await v.get('phone'), new Uint8Array([1]), 'the last version from the other device stays');
    now += 3 * 24 * 60 * 60 * 1000;
    for (let i = 0; i < 20; i++) { now += 60_000; await v.put(`late${i}`, 'Life.forma', new Uint8Array([i])); }
    assert.ok(await v.get('id39'), 'an older day keeps its newest version');
    // Twelve in the same millisecond: still the newest stay.
    const same = new MemoryVersions(() => 5);
    for (let i = 0; i < 12; i++) await same.put(`s${i}`, 'Life.forma', new Uint8Array([i]));
    assert.ok((await same.get('s11')) && (await same.get('s10')), 'the newest of a millisecond stay');
    // A version kept once stays as it was: reading back our own write does not make it the other device's.
    await v.put('late19', 'Life.forma', new Uint8Array([19]), true);
    for (let i = 0; i < 20; i++) { now += 60_000; await v.put(`next${i}`, 'Life.forma', new Uint8Array([i])); }
    assert.deepEqual(await v.get('phone'), new Uint8Array([1]), 'the other device\'s version is still the one kept');
    now += 40 * 24 * 60 * 60 * 1000;
    await v.put('much later', 'Life.forma', new Uint8Array([0]));
    assert.equal(await v.get('id39'), null, 'nothing older than 30 days');
  }
  // Over the size budget: the oldest go first, but never a map's newest version or its newest from outside.
  {
    const big = KEEP_BYTES / 3;
    const all = [
      { id: 'work', path: 'Work.forma', at: 1, size: 10, outside: true },
      { id: 'old', path: 'Life.forma', at: 2, size: big, outside: false },
      { id: 'new1', path: 'Life.forma', at: 3, size: big, outside: false },
      { id: 'new2', path: 'Life.forma', at: 4, size: big, outside: false },
    ];
    const drop = versionsToDrop(all, 'Life.forma', 5);
    assert.deepEqual([...drop], ['old'], 'the oldest of the big map goes, not the other map\'s only version');
  }
  console.log('ok - merging and conflict copies (§7, FS12, FS13, FS16)');
}

export const conflictsDone = run();
conflictsDone.catch((e) => { console.error(e); process.exit(1); });
