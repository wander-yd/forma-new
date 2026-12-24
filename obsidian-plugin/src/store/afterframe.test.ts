// Saving after the frame (docs/design/speed-review.md, Q2): an edit only takes a snapshot of the map; the compressing and
// the write wait until the screen has been drawn. Nothing may be lost or reordered by that wait: every save is written, one
// after another, with the map as it was at its own edit; closing, hiding or quitting writes what waits at once; a newer file
// from elsewhere is still never written over. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { ViewHost, type ViewEffects } from '../viewhost';
import { findTopic, type XmindDoc } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { MapStores } from './registry';
import { MemoryVersions, savesOf } from './saves';
import { sameBytes } from './mapcopy';
import type { FrameGate } from './saver';

/** A frame that comes when the test says so. */
class ManualFrame implements FrameGate {
  private waiting: Array<() => void> = [];
  asked = 0;
  next(): Promise<void> {
    this.asked++;
    return new Promise((resolve) => this.waiting.push(resolve));
  }
  release(): void { for (const w of this.waiting.splice(0)) w(); }
  /** The frame is drawn: what waited goes on. */
  draw(): void { this.release(); }
}

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  /** Every write, in order (the path and the bytes). */
  log: Array<{ path: string; bytes: Uint8Array }> = [];
  /** While set, a write waits for it (a slow disk). */
  hold: Promise<void> | null = null;
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { if (this.hold) await this.hold; this.log.push({ path: p, bytes: b }); this.data.set(p, b); this.times.set(p, this.at); }
  times = new Map<string, number>();
  at = 0;
  async modified(p: string) { return this.times.get(p) ?? null; }
}

function mapBytes(): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] } };
  return writeMap(doc, 'forma');
}

function view(): ViewHost {
  const effects: ViewEffects = {
    cancelReveal: () => {},
    render: () => {},
    edit: () => {},
    insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: [text] }),
    notice: () => {},
  };
  return new ViewHost(effects);
}

const titleOf = (doc: XmindDoc, id: string): string | undefined => findTopic(doc.sheets[0].rootTopic, id)?.title;
const written = (bytes: Uint8Array, id: string): string | undefined => titleOf(readMap(bytes), id);
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

async function opened(frame: ManualFrame, versions = new MemoryVersions()) {
  const files = new MemFiles();
  files.data.set('Life.forma', mapBytes());
  const told: string[] = [];
  const stores = new MapStores(files, (_p, m) => told.push(m), { frame, versions, now: () => new Date(2026, 11, 16, 12, 0) });
  const store = await stores.open('Life.forma');
  const A = view();
  A.attach(store);
  return { files, stores, store, A, told, versions };
}

async function run(): Promise<void> {
  // The edit returns first: nothing is compressed or written until the frame is drawn, and then it is written.
  {
    const frame = new ManualFrame();
    const { files, store, A } = await opened(frame);
    A.setTitle('a', 'edited');
    await tick();
    assert.equal(files.log.length, 0, 'nothing is written before the frame is drawn');
    assert.equal(store.saver.pending, 1, 'the save is still waiting (the store is kept until it is written)');
    frame.draw();
    await store.idle();
    assert.equal(files.log.length, 1, 'written after the frame');
    assert.equal(written(files.log[0].bytes, 'a'), 'edited');
  }

  // Quick edits: each write holds the map as it was at its own edit, and they are written in the order they were made.
  {
    const frame = new ManualFrame();
    const { files, store, A } = await opened(frame);
    A.setTitle('a', 'one');
    A.setTitle('a', 'two');
    A.setTitle('b', 'three');
    A.setTitle('a', 'four');
    frame.draw();
    await tick();
    frame.draw();
    await tick();
    frame.draw();
    await tick();
    frame.draw();
    await store.idle();
    assert.deepEqual(files.log.map((w) => written(w.bytes, 'a')), ['one', 'two', 'two', 'four'], 'each save has the map of its own edit, in order');
    assert.deepEqual(files.log.map((w) => written(w.bytes, 'b')), ['B', 'B', 'three', 'three']);
    const ids = files.log.map((w) => savesOf(readMap(w.bytes))[0]);
    assert.equal(new Set(ids).size, 4, 'each save has its own id');
    assert.deepEqual(files.log.map((w) => savesOf(readMap(w.bytes)).length), [1, 2, 3, 4], 'and the chain grows one id at a time');
  }

  // The version a device keeps for a save id is the bytes of that save (a merge starts from it), even when a later edit
  // was stamped before an earlier save was written.
  {
    const frame = new ManualFrame();
    const versions = new MemoryVersions();
    const { files, store, A } = await opened(frame, versions);
    let open!: () => void;
    files.hold = new Promise((r) => { open = r; });
    A.setTitle('a', 'first');
    frame.draw();
    await tick(); // the first save waits on the slow disk
    A.setTitle('a', 'second');
    frame.draw();
    open();
    files.hold = null;
    await store.idle();
    assert.equal(files.log.length, 2);
    for (const w of files.log) {
      const id = savesOf(readMap(w.bytes))[0];
      const kept = await versions.get(id);
      assert.ok(kept, 'the version is kept');
      assert.equal(written(kept, 'a'), written(w.bytes, 'a'), 'the version kept under a save id is that save');
    }
  }

  // Closing: the last tab letting go writes what waits at once, without waiting for a frame.
  {
    const frame = new ManualFrame();
    const { files, stores, store, A } = await opened(frame);
    A.setTitle('a', 'closing');
    stores.release(store, A);
    await tick();
    assert.equal(files.log.length, 1, 'closing writes at once');
    assert.equal(written(files.log[0].bytes, 'a'), 'closing');
    assert.equal(stores.size, 0, 'and the store goes once it is written');
  }

  // Hiding, losing focus, quitting: flush() writes what waits at once (a view stays open).
  {
    const frame = new ManualFrame();
    const { files, stores, store, A } = await opened(frame);
    A.setTitle('a', 'hidden');
    A.setTitle('b', 'hidden too');
    stores.flush();
    await store.idle();
    assert.deepEqual(files.log.map((w) => written(w.bytes, 'b')), ['B', 'hidden too'], 'flush writes every save waiting, in order');
    A.setTitle('a', 'later');
    await tick();
    assert.equal(files.log.length, 2, 'an edit after the flush waits for its frame again');
    frame.draw();
    await store.idle();
    assert.equal(written(files.log[2].bytes, 'a'), 'later');
  }

  // Quitting: settled() writes everything waiting, in every open file, and resolves when it is written.
  {
    const frame = new ManualFrame();
    const { files, stores, A } = await opened(frame);
    A.setTitle('a', 'last words');
    assert.equal(files.log.length, 0);
    await stores.settled();
    assert.equal(files.log.length, 1, 'what Obsidian waits for on quit is written when it ends');
    assert.equal(written(files.log[0].bytes, 'a'), 'last words');
  }

  // Whoever waits for the saves (quick capture) does not wait for a frame.
  {
    const frame = new ManualFrame();
    const { files, store, A } = await opened(frame);
    A.setTitle('a', 'waited for');
    await store.idle();
    assert.equal(written(files.log[0].bytes, 'a'), 'waited for');
  }

  // FS5 still holds: a newer file from elsewhere that arrives while the save waits for its frame is not written over;
  // the two are merged and both edits are in the file.
  {
    const frame = new ManualFrame();
    const { files, store, A, told } = await opened(frame);
    A.setTitle('a', 'mine');
    const other = readMap(files.data.get('Life.forma')!);
    findTopic(other.sheets[0].rootTopic, 'b')!.title = 'theirs';
    files.at = 5;
    files.data.set('Life.forma', writeMap(other, 'forma'));
    files.times.set('Life.forma', 5);
    store.check();
    frame.draw();
    await tick();
    frame.draw();
    await store.idle();
    const last = files.log[files.log.length - 1].bytes;
    assert.equal(written(last, 'a'), 'mine', 'the edit made here is in the file');
    assert.equal(written(last, 'b'), 'theirs', 'and so is the other device\'s');
    assert.ok(told.some((m) => /merged/.test(m)), 'and the merge is said');
  }

  // The same-bytes check.
  {
    const a = new Uint8Array([1, 2, 3, 4]);
    assert.ok(sameBytes(a, new Uint8Array([1, 2, 3, 4])));
    assert.ok(!sameBytes(a, new Uint8Array([1, 2, 3, 5])), 'last byte differs');
    assert.ok(!sameBytes(a, new Uint8Array([0, 2, 3, 4])), 'first byte differs');
    assert.ok(!sameBytes(a, new Uint8Array([1, 2, 3])), 'length differs');
    assert.ok(sameBytes(new Uint8Array(0), new Uint8Array(0)));
  }
  console.log('ok - saving after the frame (Q2)');
}

export const afterFrameDone = run();
afterFrameDone.catch((e) => { console.error(e); process.exit(1); });
