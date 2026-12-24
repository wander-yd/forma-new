// The save takes the map's snapshot (docs/design/undo-save-shared.md, I7c; section 8, the third layer). An edit hands the
// saver the frozen snapshot of the map instead of the map's text; the text is made after the frame, with the compressing.
// What is written is, byte for byte, what the old way wrote (the text made in the edit): old-path test, with real savers.
// Here: nothing of the whole map is made into text before the frame; each save still writes the map of its own edit,
// whatever was changed since; and if a snapshot was ever not the map (the fuse), the map is written again the old way,
// at the latest when the file is hidden or closed. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { ViewHost, type ViewEffects } from '../viewhost';
import { findTopic, type RawSheet, type RawTopic } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { MapStores } from './registry';
import { FileSaver } from './filesaver';
import { MapStore } from './mapstore';
import type { FrameGate } from './saver';
import { FUSE_EVERY, FUSE_SMALL, type SnapshotTools, fuse } from './livesnap';
import { share, thaw } from './snapshot';

class ManualFrame implements FrameGate {
  private waiting: Array<() => void> = [];
  next(): Promise<void> { return new Promise((resolve) => this.waiting.push(resolve)); }
  release(): void { for (const w of this.waiting.splice(0)) w(); }
  draw(): void { this.release(); }
}

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  log: Uint8Array[] = [];
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.log.push(b); this.data.set(p, b); }
  async modified() { return null; }
}

const text = (v: unknown): string => JSON.stringify(v);
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

/** A map of [nodes] branches with one child each; [words] long enough makes its text count as big for the fuse. */
function mapBytes(nodes: number, words = 'A'): Uint8Array {
  const doc = readMap(newForma());
  const kids: RawTopic[] = Array.from({ length: nodes }, (_, i) => ({ id: `n${i}`, title: `${words} ${i}`, children: { attached: [{ id: `n${i}k`, title: 'child' }] } }));
  doc.sheets[0].rootTopic = { id: ROOT, title: 'Life', children: { attached: kids } };
  return writeMap(doc, 'forma');
}
/** The central Node of this file's maps: by it the counting below tells them from the maps of tests running beside it. */
const ROOT = 'savesnap-root';
const BIG = 'a longer title that makes the text of the map long enough to count as big';

function view(): ViewHost {
  const effects: ViewEffects = { cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: (t) => ({ w: 40, h: 20, lines: [t] }), notice: () => {} };
  return new ViewHost(effects);
}

/** [mode]: this map's own fuse mode (the run's is "always"; other tests run beside this one, so it is not changed). */
async function opened(bytes: Uint8Array, frame: FrameGate, mode: typeof fuse.mode) {
  const files = new MemFiles();
  files.data.set('Life.forma', bytes);
  const told: string[] = [];
  let id = 0;
  const stores = new MapStores(files, (_p, m) => told.push(m), { frame, now: () => new Date(2026, 11, 17, 12, 0), newId: () => `save${++id}` });
  const store = await stores.open('Life.forma');
  toolsOf(store).mode = mode;
  const A = view();
  A.attach(store);
  return { files, stores, store, A, told };
}

/** The functions (and the fuse mode) the store's snapshots are made with: a test may swap one for a wrong one. */
const toolsOf = (store: MapStore): SnapshotTools => (store as unknown as { live: { tools: SnapshotTools } }).live.tools;
const isMap = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && (v[0] as RawSheet | null)?.rootTopic?.id === ROOT;
/** Starts counting the times a whole map of this file (a list of sheets) is made into text; the function given back stops and says how many. */
function counting(): () => number {
  const real = JSON.stringify;
  let n = 0;
  JSON.stringify = ((...a: Parameters<typeof JSON.stringify>) => { if (isMap(a[0])) n++; return real(...a); }) as typeof JSON.stringify;
  return () => { JSON.stringify = real; return n; };
}
function wholeMaps(f: () => void): number {
  const stop = counting();
  try { f(); } finally { stop(); }
  return stop();
}

/** Runs [f], in which the fuse must go exactly once (on purpose: it is not left for the run's own check, test-setup.ts). */
function tripping(f: () => void): void {
  const before = fuse.trips;
  f();
  assert.equal(fuse.trips - before, 1, 'the fuse went, once');
  fuse.trips = before;
}

const sheetsOf = (bytes: Uint8Array): RawSheet[] => readMap(bytes).sheets;
const titleIn = (bytes: Uint8Array, id: string): string | undefined => findTopic(sheetsOf(bytes)[0].rootTopic, id)?.title;

async function run(): Promise<void> {
  // An edit, an undo and a redo make no text of the whole map before the frame; the save makes it once, after.
  {
    const frame = new ManualFrame();
    const { files, store, A } = await opened(mapBytes(30), frame, 'off');
    assert.equal(wholeMaps(() => A.setTitle('n3', 'edited')), 0, 'an edit: no text of the whole map before the frame');
    const atEdit = text(store.doc.sheets);
    assert.equal(wholeMaps(() => A.send({ do: 'undo' })), 0, 'an undo: none');
    assert.equal(wholeMaps(() => A.send({ do: 'redo' })), 0, 'a redo: none');
    assert.equal(wholeMaps(() => { assert.equal(A.change(() => null), false); }), 0, 'an edit that changes nothing: none');
    await tick();
    assert.equal(files.log.length, 0, 'nothing written before the frame');
    const stop = counting();
    for (let i = 0; i < 3; i++) { frame.draw(); await tick(); }
    await store.idle();
    assert.equal(stop(), 3, 'after the frame: once for each of the three saves');
    assert.equal(files.log.length, 3);
    assert.equal(text(sheetsOf(files.log[0])), atEdit, 'the first save wrote the map of its own edit');
    assert.equal(titleIn(files.log[1], 'n3'), 'A 3', 'the undo\'s save its own');
    assert.equal(titleIn(files.log[2], 'n3'), 'edited');
  }
  console.log('ok - no text of the whole map before the frame');

  // Each save writes the map of its own edit, whatever happened to the very objects it was made of since: a Node made in
  // one edit and changed, moved and deleted in the next ones, before any frame.
  {
    const frame = new ManualFrame();
    const { files, store, A } = await opened(mapBytes(6), frame, 'always');
    const texts: string[] = [];
    const edit = (f: (root: RawTopic) => void): void => { assert.equal(A.change(() => { f(store.doc.sheets[0].rootTopic); return ROOT; }), true); texts.push(text(store.doc.sheets)); };
    edit((root) => { root.children!.attached!.push({ id: 'new', title: 'made', children: { attached: [{ id: 'newk', title: 'its child' }] } }); });
    edit((root) => { findTopic(root, 'new')!.title = 'changed in place'; findTopic(root, 'newk')!.labels = ['x']; });
    edit((root) => { const list = root.children!.attached!; const t = list.pop()!; findTopic(root, 'n1')!.children!.attached!.unshift(t); });
    edit((root) => { findTopic(root, 'n1')!.children!.attached!.shift(); });
    A.send({ do: 'undo' });
    texts.push(text(store.doc.sheets));
    A.setTitle('new', 'after the undo');
    texts.push(text(store.doc.sheets));
    await tick();
    assert.equal(files.log.length, 0);
    for (let i = 0; i < texts.length; i++) { frame.draw(); await tick(); }
    await store.idle();
    assert.deepEqual(files.log.map((b) => text(sheetsOf(b))), texts, 'every save is the map as it was at its own edit, in order');
    // Closing, hiding or quitting writes what waits at once, the same way.
    A.setTitle('n2', 'waiting');
    A.setTitle('n2', 'waiting still');
    store.flush();
    await store.idle();
    assert.deepEqual(files.log.slice(-2).map((b) => titleIn(b, 'n2')), ['waiting', 'waiting still']);
    assert.equal(store.fuseWent, null);
  }
  console.log('ok - each save writes the map of its own edit');

  // Once the fuse went the file is on the old way: the saver is handed the map's text, made in the edit as before I7.
  {
    let shares = 0;
    const tools: SnapshotTools = { thaw, mode: 'always', share: ((old, live, hints) => (++shares < 3 ? share(old, live, hints) : (old ?? share(old, live, hints)))) as typeof share };
    const got: unknown[] = [];
    const doc = { sheets: sheetsOf(mapBytes(6)), entries: {} };
    const store = new MapStore(doc, { save: (_d, sheets) => { got.push(sheets); }, idle: () => Promise.resolve(), pending: 0, failures: 0 }, undefined, tools);
    assert.equal(store.edit((d) => { d.sheets[0].rootTopic.title = 'one'; return true; }), true);
    assert.equal(typeof got[0], 'object', 'while the fuse holds: the snapshot');
    assert.ok(Object.isFrozen(got[0]));
    assert.equal(text(got[0]), text(doc.sheets));
    tripping(() => assert.equal(store.edit((d) => { d.sheets[0].rootTopic.title = 'two'; return true; }), true, 'the change share() missed is still seen'));
    assert.deepEqual(got.slice(1), [undefined, text(doc.sheets)], 'the fuse went: the map written again the old way, then the edit\'s save as text');
    assert.equal(store.edit((d) => { d.sheets[0].rootTopic.title = 'three'; return true; }), true);
    assert.equal(got[got.length - 1], text(doc.sheets), 'and text from then on');
  }
  console.log('ok - after the fuse went the save is handed text');

  // A snapshot that was not the map may have been written: when the fuse goes, the map as it is now is written again,
  // the old way, even if nothing more is changed. Here share() stops seeing changes on a big map, where the fuse only
  // compares one snapshot in FUSE_EVERY: an edit goes unseen, then the fuse goes at a later snapshot.
  {
    let blind = false;
    const tools: SnapshotTools = { thaw, mode: 'usual', share: ((old, live, hints) => (blind && old ? old : share(old, live, hints))) as typeof share };
    const files = new MemFiles();
    const bytes = mapBytes(1200, BIG);
    files.data.set('Life.forma', bytes);
    const saver = new FileSaver(files, 'Life.forma', { tell: () => {}, newId: () => 'id' });
    const doc = readMap(bytes);
    assert.ok(text(doc.sheets).length > FUSE_SMALL);
    const told: string[] = [];
    const store = new MapStore(doc, saver, (why) => told.push(why), tools);
    saver.read(bytes, doc);
    saver.store = store;
    assert.equal(store.edit((d) => { d.sheets[0].rootTopic.title = 'seen'; return true; }), true); // (the first snapshot of a big map is compared)
    await store.idle();
    assert.equal(titleIn(files.log[files.log.length - 1], ROOT), 'seen');
    blind = true;
    assert.equal(store.edit((d) => { d.sheets[0].rootTopic.children!.attached![5].title = 'not seen'; return true; }), false, 'share() missed it, and no snapshot was compared: the edit is taken for none');
    await store.idle();
    const before = files.log.length;
    tripping(() => { for (let i = 0; i < FUSE_EVERY && store.fuseWent === null; i++) store.snapshot(); }); // (what later edits and clicks do)
    assert.equal(told.length, 1, 'the fuse went');
    await store.idle();
    assert.equal(files.log.length, before + 1, 'and the map was written again');
    assert.equal(titleIn(files.log[files.log.length - 1], 'n5'), 'not seen', 'with the change that had not been seen');
    assert.equal(text(sheetsOf(files.log[files.log.length - 1])), text(doc.sheets));
  }
  console.log('ok - when the fuse goes the map is written again');

  // The file is hidden or closed before the fuse's turn came: the snapshot is compared then, so the file is not left
  // without a change (flush: the app goes to the background or quits, a window closes; release: the last tab of the file).
  for (const how of ['flush', 'release'] as const) {
    const { files, stores, store, A } = await opened(mapBytes(1200, BIG), { next: () => Promise.resolve(), release: () => {} }, 'usual');
    A.setTitle('n1', 'seen');
    await store.idle();
    if (how === 'flush') {
      assert.equal(wholeMaps(() => stores.flush()), 2, 'snapshots were taken and not compared since: compared now (the map and the snapshot as text)');
      assert.equal(wholeMaps(() => stores.flush()), 0, 'and not again while no snapshot was taken');
      assert.equal(store.fuseWent, null);
    }
    const writes = files.log.length;
    // From here share() sees no change (as a share() gone wrong would): the edit is taken for none and nothing is saved.
    const tools = toolsOf(store);
    const real = tools.share;
    tools.share = ((old, live, hints) => old ?? real(old, live, hints)) as typeof share;
    assert.equal(A.change(() => { store.doc.sheets[0].rootTopic.children!.attached![7].title = 'not seen'; return 'n7'; }), false);
    await store.idle();
    assert.equal(files.log.length, writes);
    assert.equal(store.fuseWent, null, 'not the fuse\'s turn yet');
    tripping(() => { if (how === 'flush') stores.flush(); else stores.release(store, A); });
    await store.idle();
    await tick();
    assert.equal(files.log.length, writes + 1, `${how}: the map was written again`);
    assert.equal(titleIn(files.log[files.log.length - 1], 'n7'), 'not seen', `${how}: the file has the change`);
    assert.equal(stores.size, how === 'release' ? 0 : 1, `${how}: the store goes once that is written`);
    if (how === 'flush') assert.equal(wholeMaps(() => stores.flush()), 0, 'on the old way there is nothing left to compare');
  }
  console.log('ok - a file hidden or closed is compared first');
}

export const saveSnapDone = run();
saveSnapDone.catch((e) => { console.error(e); process.exit(1); });
