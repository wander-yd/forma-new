// A page that goes (a reload, a closed tab) while a write is running loses that write. The map is kept on this device
// first (Drafts) and merged in when the file is opened again, never over a newer file. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { ViewHost, type ViewEffects } from '../viewhost';
import { findTopic, type XmindDoc } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { MapStores } from './registry';
import { MemoryDrafts } from './drafts';
import { MemoryVersions, newSaveId, savesOf, setSaves } from './saves';

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  times = new Map<string, number>();
  at = 0;
  /** While set, a write waits for it and then never ends in the file (the page goes first). */
  stuck = false;
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) {
    if (this.stuck) return new Promise<void>(() => {}); // never finishes: the file keeps the old bytes
    this.data.set(p, b);
    this.times.set(p, this.at);
  }
  async modified(p: string) { return this.times.get(p) ?? null; }
}

function mapBytes(): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] } };
  setSaves(doc, [newSaveId()]); // a file saved by Forma carries its save chain
  return writeMap(doc, 'forma');
}

function view(): ViewHost {
  const effects: ViewEffects = { cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: (text) => ({ w: 40, h: 20, lines: [text] }), notice: () => {} };
  return new ViewHost(effects);
}

const titleOf = (doc: XmindDoc, id: string): string | undefined => findTopic(doc.sheets[0].rootTopic, id)?.title;
const fileTitle = (files: MemFiles, id: string): string | undefined => titleOf(readMap(files.data.get('Life.forma')!), id);
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

/** A page: stores over [files], with [drafts] and the versions this device keeps. */
async function page(files: MemFiles, drafts: MemoryDrafts, versions = new MemoryVersions()) {
  const told: string[] = [];
  const stores = new MapStores(files, (_p, m) => told.push(m), { versions, drafts, now: () => new Date(2026, 11, 17, 12, 0) });
  const store = await stores.open('Life.forma');
  const v = view();
  v.attach(store);
  return { stores, store, v, told };
}

async function run(): Promise<void> {
  // The write is still running when the page goes: the edit is kept, and is in the map after the next open.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const drafts = new MemoryDrafts();
    const versions = new MemoryVersions();
    const first = await page(files, drafts, versions);
    first.v.setTitle('a', 'edited');
    files.stuck = true; // the page goes before this write ends
    first.v.setTitle('b', 'also');
    first.stores.flush(); // pagehide
    await tick();
    assert.equal(fileTitle(files, 'a'), 'A', 'the file has not got the edit (the write never ended)');
    assert.ok(drafts.kept.has('Life.forma'), 'the map was kept on the device');
    files.stuck = false;
    const second = await page(files, drafts, versions); // the page is opened again
    await second.store.idle();
    assert.equal(titleOf(second.store.doc, 'a'), 'edited', 'the first edit is back in the map');
    assert.equal(titleOf(second.store.doc, 'b'), 'also', 'and the last one');
    assert.equal(fileTitle(files, 'a'), 'edited', 'and written to the file');
    assert.equal(fileTitle(files, 'b'), 'also');
    assert.equal(drafts.kept.size, 0, 'the kept map is forgotten once it is in the file');
    assert.ok(second.told.some((m) => /last edit was not saved/.test(m)), 'the person is told');
  }

  // Nothing is kept when the saves have finished (and a kept map goes when the page stays and they finish).
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const drafts = new MemoryDrafts();
    const p = await page(files, drafts);
    p.v.setTitle('a', 'one');
    await p.store.idle();
    p.stores.flush();
    assert.equal(drafts.kept.size, 0, 'a saved map needs no draft');
    p.v.setTitle('a', 'two');
    p.stores.flush(); // hidden with a save waiting
    assert.equal(drafts.kept.size, 1, 'a waiting save is kept');
    await p.store.idle();
    await tick();
    assert.equal(drafts.kept.size, 0, 'and forgotten when the page stayed and the save finished');
    assert.equal(fileTitle(files, 'a'), 'two');
  }

  // Moved while the save waits: the kept map is forgotten under its new name too.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const drafts = new MemoryDrafts();
    const p = await page(files, drafts);
    p.v.setTitle('a', 'two');
    p.stores.flush(); // hidden with a save waiting
    files.data.set('Year.forma', files.data.get('Life.forma')!);
    files.data.delete('Life.forma');
    p.stores.rename('Life.forma', 'Year.forma');
    assert.deepEqual([...drafts.kept.keys()], ['Year.forma']);
    await p.store.idle();
    await tick();
    assert.equal(drafts.kept.size, 0);
  }

  // A newer file from another device is never written over by an older draft: the two are merged.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const drafts = new MemoryDrafts();
    const versions = new MemoryVersions();
    const first = await page(files, drafts, versions);
    files.stuck = true;
    first.v.setTitle('a', 'from here');
    first.stores.flush();
    await tick();
    files.stuck = false;
    // Meanwhile the other device changed another Node in the file (Syncthing replaced it).
    const other = readMap(files.data.get('Life.forma')!);
    findTopic(other.sheets[0].rootTopic, 'b')!.title = 'from phone';
    setSaves(other, [newSaveId(), ...savesOf(other)]);
    files.data.set('Life.forma', writeMap(other, 'forma'));
    files.times.set('Life.forma', 1);
    const second = await page(files, drafts, versions);
    await second.store.idle();
    assert.equal(titleOf(second.store.doc, 'a'), 'from here', 'the edit made here is back');
    assert.equal(titleOf(second.store.doc, 'b'), 'from phone', 'the other device\'s change is kept');
    assert.equal(fileTitle(files, 'b'), 'from phone');
    assert.equal(drafts.kept.size, 0);
  }

  // The write of edit 1 finished; edit 2 waits and its write is cut off by the page going: edit 2 comes back (the map's chain
  // starts with the id of the write that did finish, which must not make the draft look saved).
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const drafts = new MemoryDrafts();
    const versions = new MemoryVersions();
    const first = await page(files, drafts, versions);
    first.v.setTitle('a', 'one');
    await first.store.idle();
    assert.equal(fileTitle(files, 'a'), 'one');
    files.stuck = true;
    first.v.setTitle('a', 'two');
    first.stores.flush();
    await tick();
    assert.equal(fileTitle(files, 'a'), 'one', 'the file has edit 1 only');
    files.stuck = false;
    const second = await page(files, drafts, versions);
    await second.store.idle();
    assert.equal(titleOf(second.store.doc, 'a'), 'two', 'edit 2 is back');
    assert.equal(fileTitle(files, 'a'), 'two');
    assert.equal(drafts.kept.size, 0);
  }

  // The write ended after all (just as the page went): nothing is changed and nobody is told.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const drafts = new MemoryDrafts();
    const versions = new MemoryVersions();
    const first = await page(files, drafts, versions);
    first.v.setTitle('a', 'done');
    first.stores.flush(); // kept while the write waits for the frame...
    const kept = drafts.kept.get('Life.forma');
    assert.ok(kept, 'the map was kept');
    await first.store.idle(); // ...and the write ends
    await tick();
    drafts.kept.set('Life.forma', kept!); // as if the page had gone before the saves ended
    const second = await page(files, drafts, versions);
    await second.store.idle();
    assert.equal(titleOf(second.store.doc, 'a'), 'done');
    assert.ok(!second.told.some((m) => /not saved/.test(m)), 'nobody is told about an edit that was saved');
    assert.equal(drafts.kept.size, 0);
  }

  console.log('ok - a map kept when the page goes with a save not finished');
}

export const draftsDone = run();
draftsDone.catch((e) => { console.error(e); process.exit(1); });
