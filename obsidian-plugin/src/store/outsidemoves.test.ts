// A map renamed or moved by another program while Forma runs (docs/design/standalone-app.md §6, A3): the vault says that
// one file went and another came, in either order. The open map goes on at the new place, with what was being typed when
// it went, and the old file is never made again. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newForma, newFormaPage, readMap, writeMap } from '../forma';
import { type XmindDoc, findTopic } from '../xmind';
import { namesOf, setNames } from './filename';
import type { FileSaver } from './filesaver';
import { MOVE_WINDOW_MS, OutsideMoves } from './outsidemoves';
import { MapStores } from './registry';
import { rootTitle } from './rootname';
import { savesOf, setSaves } from './saves';

/** A vault in memory whose files another program can move, with time that passes when the test says so. */
class World {
  data = new Map<string, Uint8Array>();
  told: string[] = [];
  moved: string[] = [];
  gone: string[] = [];
  reads: string[] = [];
  time = 1000;
  private waits: { at: number; go: () => void }[] = [];
  readonly files: Files = {
    exists: async (p) => this.data.has(p),
    read: async () => { throw new Error('no text'); },
    write: async () => { throw new Error('no text'); },
    mkdir: async () => {},
    readBytes: async (p) => { this.reads.push(p); const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; },
    writeBytes: async (p, b) => { this.data.set(p, b); },
    list: async (folder) => [...this.data.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder),
    trash: async (p) => { this.data.delete(p); },
    rename: async (from, to) => { this.data.set(to, this.data.get(from)!); this.data.delete(from); },
  };
  readonly stores = new MapStores(this.files, (_p, m) => this.told.push(m), { rootTitle });
  /** Central Nodes known of maps that are not open (the index of the vault's Forma files). */
  readonly known = new Map<string, string>();
  readonly moves = new OutsideMoves({
    knownId: (p) => this.stores.rootIdOf(p) ?? this.known.get(p) ?? null,
    readId: async (p) => readMap(await this.files.readBytes(p)).sheets[0].rootTopic.id,
    withId: (id) => [...this.data].filter(([p, b]) => p.endsWith('.forma') && b.length > 10 && readMap(b).sheets[0].rootTopic.id === id).map(([p]) => p),
    exists: (p) => this.data.has(p),
    moved: (from, to) => { this.moved.push(`${from} > ${to}`); this.stores.movedOutside(from, to); },
    back: (p) => this.stores.notMoved(p),
    gone: (p) => { this.gone.push(p); this.stores.notMoved(p); },
    wait: (ms) => new Promise((go) => { this.waits.push({ at: this.time + ms, go }); }),
    now: () => this.time,
  });

  /** The vault's events, as main.ts hands them on. */
  went(p: string): void { this.stores.deleted(p, this.moves.deleted(p)); }
  came(p: string): void { this.stores.changedOutside(p); this.moves.created(p); }

  async pass(ms: number): Promise<void> {
    const end = this.time + ms;
    for (;;) {
      for (let i = 0; i < 30; i++) await Promise.resolve();
      await new Promise((r) => setImmediate(r));
      const next = this.waits.filter((w) => w.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      this.waits = this.waits.filter((w) => w !== next);
      this.time = Math.max(this.time, next.at);
      next.go();
    }
    this.time = end;
  }
}

function map(id: string, title: string, name?: string): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id, title, children: { attached: [{ id: 'a', title: 'A' }] } };
  setSaves(doc, [`v-${id}`]);
  if (name) setNames(doc, [name]);
  return writeMap(doc, 'forma');
}
const titleA = (title: string) => (doc: XmindDoc): boolean => { findTopic(doc.sheets[0].rootTopic, 'a')!.title = title; return true; };
const aOf = (b: Uint8Array): string | undefined => findTopic(readMap(b).sheets[0].rootTopic, 'a')?.title;

async function run(): Promise<void> {
  // Moved to another folder, in either order of the vault's two events: the open map saves at the new place.
  for (const order of ['went first', 'came first']) {
    const w = new World();
    w.data.set('Plan.forma', map('m', 'Plan', 'Plan.forma'));
    const store = await w.stores.open('Plan.forma');
    w.data.set('Work/Plan.forma', w.data.get('Plan.forma')!);
    w.data.delete('Plan.forma');
    if (order === 'went first') { w.went('Plan.forma'); w.came('Work/Plan.forma'); } else { w.came('Work/Plan.forma'); w.went('Plan.forma'); }
    await w.pass(1000);
    assert.deepEqual(w.moved, ['Plan.forma > Work/Plan.forma'], order);
    store.edit(titleA('later'));
    await store.idle();
    assert.equal(aOf(w.data.get('Work/Plan.forma')!), 'later', order);
    assert.ok(!w.data.has('Plan.forma'), `${order}: the old file is not made again`);
    assert.equal(w.stores.rootIdOf('Work/Plan.forma'), 'm');
    w.stores.release(store);
    await w.pass(MOVE_WINDOW_MS * 2);
    assert.equal(w.stores.size, 0, `${order}: nothing is held on to`);
    assert.deepEqual(w.told, [], order);
    assert.deepEqual(w.gone, []);
  }

  // What was being typed when the file went: Obsidian closes the tab, which hands the words in, and then nobody has the
  // map open. They are in the file at its new place, and nothing was told of a loss.
  {
    const w = new World();
    w.data.set('Plan.forma', map('m', 'Plan', 'Plan.forma'));
    const store = await w.stores.open('Plan.forma');
    const bytes = w.data.get('Plan.forma')!;
    w.data.delete('Plan.forma');
    w.went('Plan.forma');
    store.edit(titleA('typed last'));
    w.stores.release(store);
    await w.pass(2000);
    assert.ok(!w.data.has('Plan.forma'));
    w.data.set('Work/Plan.forma', bytes);
    w.came('Work/Plan.forma');
    await w.pass(1000);
    await w.stores.settled();
    assert.equal(aOf(w.data.get('Work/Plan.forma')!), 'typed last');
    assert.deepEqual(w.told, []);
    assert.equal(w.stores.size, 0);
  }

  // Deleted, not moved: such an edit is lost, which is said once it is known.
  {
    const w = new World();
    w.data.set('Plan.forma', map('m', 'Plan', 'Plan.forma'));
    const store = await w.stores.open('Plan.forma');
    w.data.delete('Plan.forma');
    w.went('Plan.forma');
    store.edit(titleA('typed last'));
    w.stores.release(store);
    await w.pass(MOVE_WINDOW_MS - 1);
    assert.deepEqual(w.told, []);
    await w.pass(10);
    assert.deepEqual(w.gone, ['Plan.forma']);
    assert.deepEqual(w.told, ['Plan.forma was deleted, so this change is not saved']);
    assert.ok(!w.data.has('Plan.forma'));
  }

  // Replaced at its own place (how Syncthing writes): no move, and the map goes on as before.
  {
    const w = new World();
    w.data.set('Plan.forma', map('m', 'Plan', 'Plan.forma'));
    const store = await w.stores.open('Plan.forma');
    const bytes = w.data.get('Plan.forma')!;
    w.data.delete('Plan.forma');
    w.went('Plan.forma');
    await w.pass(100);
    w.data.set('Plan.forma', bytes);
    w.came('Plan.forma');
    await w.pass(100);
    store.edit(titleA('goes on'));
    await store.idle();
    assert.equal(aOf(w.data.get('Plan.forma')!), 'goes on');
    w.stores.release(store);
    await w.pass(MOVE_WINDOW_MS * 2);
    assert.deepEqual([w.moved, w.gone, w.told], [[], [], []]);
    assert.equal(w.stores.size, 0);
  }

  // The same, with something typed when it went and its tab closed: it is in the file, and nothing is told.
  {
    const w = new World();
    w.data.set('Plan.forma', map('m', 'Plan', 'Plan.forma'));
    const store = await w.stores.open('Plan.forma');
    const bytes = w.data.get('Plan.forma')!;
    w.data.delete('Plan.forma');
    w.went('Plan.forma');
    store.edit(titleA('typed last'));
    w.stores.release(store);
    await w.pass(100);
    w.data.set('Plan.forma', bytes);
    w.came('Plan.forma');
    await w.pass(100);
    await w.stores.settled();
    assert.equal(aOf(w.data.get('Plan.forma')!), 'typed last');
    assert.deepEqual(w.told, []);
    await w.pass(MOVE_WINDOW_MS * 2);
    assert.equal(w.stores.size, 0);
  }

  // A map and a copy of it moved together, their files arriving one at a time: each is taken for itself, by its name.
  {
    const w = new World();
    const a = map('m', 'A'), copy = map('m', 'A copy');
    for (const p of ['L/A.forma', 'L/A copy.forma']) w.known.set(p, 'm');
    w.went('L/A.forma');
    w.went('L/A copy.forma');
    w.data.set('X/A copy.forma', copy);
    w.came('X/A copy.forma');
    await w.pass(200);
    w.data.set('X/A.forma', a);
    w.came('X/A.forma');
    await w.pass(200);
    assert.deepEqual(w.moved, ['L/A copy.forma > X/A copy.forma', 'L/A.forma > X/A.forma']);
  }

  // A copy that stays where it was: a file of another name is not taken for the one that went.
  {
    const w = new World();
    w.data.set('A copy.forma', map('m', 'A copy'));
    w.known.set('A.forma', 'm');
    w.went('A.forma');
    w.data.set('B.forma', map('m', 'B'));
    w.came('B.forma');
    await w.pass(200);
    assert.deepEqual(w.moved, []);
  }

  // It went while it was being opened: that open fails, and the next one at its new place reads the file.
  {
    const w = new World();
    const bytes = map('m', 'Plan', 'Plan.forma');
    w.known.set('Plan.forma', 'm');
    const opening = w.stores.open('Plan.forma').then(() => 'read', () => 'failed');
    w.went('Plan.forma');
    w.data.set('W/Plan.forma', bytes);
    w.came('W/Plan.forma');
    assert.equal(await opening, 'failed');
    await w.pass(200);
    assert.deepEqual(w.moved, ['Plan.forma > W/Plan.forma']);
    const store = await w.stores.open('W/Plan.forma');
    assert.equal(store.doc.sheets[0].rootTopic.title, 'Plan');
    w.stores.release(store);
  }

  // Another map, a conflict copy, and two copies of the map: none is taken for the file that went.
  for (const others of [{ 'Other.forma': map('x', 'Other') }, { 'Plan.sync-conflict-20261227-101112-ABCDEFG.forma': map('m', 'Plan') }, { 'B.forma': map('m', 'B'), 'C.forma': map('m', 'C') }]) {
    const w = new World();
    w.data.set('Plan.forma', map('m', 'Plan', 'Plan.forma'));
    const store = await w.stores.open('Plan.forma');
    w.data.delete('Plan.forma');
    w.went('Plan.forma');
    for (const [p, b] of Object.entries(others)) { w.data.set(p, b); w.came(p); }
    await w.pass(MOVE_WINDOW_MS + 1);
    assert.deepEqual(w.moved, []);
    assert.deepEqual(w.gone, ['Plan.forma']);
    w.stores.release(store);
  }

  // Not open here, but known (the master map): followed too. A map nobody knows anything of is not waited for, and with
  // none gone a new file is not even read.
  {
    const w = new World();
    w.data.set('New.forma', map('n', 'New'));
    w.came('New.forma');
    await w.pass(100);
    assert.deepEqual(w.reads, []);
    w.known.set('Master.forma', 'master');
    w.data.set('Life/Master.forma', map('master', 'Master'));
    w.came('Life/Master.forma');
    assert.equal(w.moves.deleted('Unknown.forma'), false);
    assert.equal(w.moves.deleted('Note.md'), false);
    w.went('Master.forma');
    await w.pass(100);
    assert.deepEqual(w.moved, ['Master.forma > Life/Master.forma']);
  }

  // A file another program is still writing: it is read again a little later.
  {
    const w = new World();
    w.known.set('Plan.forma', 'm');
    w.went('Plan.forma');
    w.data.set('B/Plan.forma', new Uint8Array([1, 2, 3]));
    w.came('B/Plan.forma');
    await w.pass(200);
    assert.deepEqual(w.moved, []);
    w.data.set('B/Plan.forma', map('m', 'Plan'));
    await w.pass(200);
    assert.deepEqual(w.moved, ['Plan.forma > B/Plan.forma']);
  }

  // A page renamed in Explorer takes the name as its title, as one renamed in Obsidian does; renamed by Forma's app, which
  // wrote title and name itself, it is left alone.
  for (const byApp of [false, true]) {
    const w = new World();
    const page = (title: string, name: string, saves: string[]): Uint8Array => {
      const doc = readMap(newFormaPage(new Date('2026-12-27T08:00:00Z')));
      doc.sheets[0].rootTopic.id = 'page';
      doc.sheets[0].rootTopic.title = title;
      setSaves(doc, saves);
      setNames(doc, [name]);
      return writeMap(doc, 'forma');
    };
    w.data.set('Old.forma', page('Old', 'Old.forma', ['v1']));
    const store = await w.stores.open('Old.forma');
    w.data.set('New.forma', byApp ? page('New', 'New.forma', ['v2', 'v1']) : w.data.get('Old.forma')!);
    const there = w.data.get('New.forma')!;
    w.data.delete('Old.forma');
    w.went('Old.forma');
    w.came('New.forma');
    await w.pass(500);
    await store.idle();
    assert.equal(store.doc.sheets[0].rootTopic.title, 'New', `by the app: ${byApp}`);
    assert.equal(rootTitle(readMap(w.data.get('New.forma')!)), 'New');
    assert.equal(namesOf(readMap(w.data.get('New.forma')!))[0], 'New.forma');
    if (byApp) assert.equal(w.data.get('New.forma'), there, 'nothing is written');
    else assert.notDeepEqual(savesOf(readMap(w.data.get('New.forma')!)), ['v1']);
    assert.equal((store.saver as FileSaver).path, 'New.forma');
    w.stores.release(store);
  }
}

void run().then(() => console.log('outside moves ok'), (e) => { console.error(e); process.exit(1); });
