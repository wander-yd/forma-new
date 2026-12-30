// The app on a disk in memory, with what sync brings back (moves/cameback.ts), for its tests (no test itself).

import { readMap, writeMap } from '../forma';
import { MapStores } from '../store/registry';
import { rootTitle } from '../store/rootname';
import { MemoryVersions, savesOf, setSaves } from '../store/saves';
import { type RawTopic, detachedOf } from '../xmind';
import { type Both, CameBack, QUIET_MS } from './cameback';
import { type Disk, filesOf, map, nodes } from './disk.samples';
import { Mover } from './mover';
import { planMove } from './plan';

/** The app on this computer, with time that passes when the test says so. */
export class App {
  readonly stores: MapStores;
  readonly mover: Mover;
  readonly back: CameBack;
  readonly told: string[] = [];
  readonly both: Both[] = [];
  readonly open = new Set<string>();
  readonly trashed: string[] = [];
  /** Every file that was read, in order. */
  readonly reads: string[] = [];
  /** Files that another program has at the moment. */
  readonly locked = new Set<string>();
  /** What the watcher of the folder last knew. */
  private waits: { at: number; go: () => void }[] = [];
  constructor(readonly disk: Disk, readonly kept: { text: string | null } = { text: null }, readonly versions = new MemoryVersions()) {
    const files = { ...filesOf(disk), trash: async (p: string) => { this.trashed.push(p); disk.map.delete(p); } };
    this.stores = new MapStores(files, (_p, m) => this.told.push(m), { rootTitle, now: () => new Date(disk.clock), versions: this.versions });
    this.mover = new Mover({
      all: async () => ({ items: disk.items(), more: false }),
      read: files.read, readBytes: files.readBytes, exists: files.exists,
      rename: async (a, b) => { disk.rename(a, b); },
      hold: files.exclusive,
      openAt: (p) => this.stores.openAt(p),
      settled: () => this.stores.settled(),
      moved: (m) => { this.stores.rename(m.from, m.to); this.back.moved(m); },
      undoable: () => this.stores.undoable(),
      followSteps: (path, change) => this.stores.followSteps(path, change),
      followMap: (p, m, c) => this.stores.follow(p, m, c),
      followNote: (p, c) => this.stores.followNote(p, c),
      rules: async () => ({ format: 'shortest', updates: null }),
      ask: async () => 'links',
      journal: { get: () => disk.kept, set: (t) => { disk.kept = t; } },
      wait: async () => {},
      followed: () => {}, waits: () => {},
    });
    this.back = new CameBack({
      all: async () => ({ items: disk.items(), more: false }),
      readBytes: async (p) => { this.reads.push(p); if (this.locked.has(p)) throw new Error(`${p}: another program has it`); return files.readBytes(p); },
      open: (p) => this.open.has(p),
      merge: (from, into, change) => this.stores.takeMoved(from, into, change),
      format: async () => 'shortest',
      turn: (job) => this.mover.turn(job),
      stay: (b) => { this.both.push(...b); },
      kept: { get: () => kept.text, set: (t) => { kept.text = t; } },
      wait: (ms) => new Promise((go) => { this.waits.push({ at: disk.clock + ms, go }); }),
      now: () => disk.clock,
    });
  }
  async move(picked: string[], into: string): Promise<void> {
    await this.mover.move((items) => planMove(picked, into, items, []).groups);
    this.disk.clock += 1000;
  }
  /** Something is changed in the space at [path] here, and saved. */
  async edit(path: string, change: (nodes: RawTopic[]) => void): Promise<void> {
    const store = await this.stores.open(path);
    store.edit((doc) => { change(detachedOf(doc.sheets[0].rootTopic)); return true; });
    await store.idle();
    this.stores.release(store);
  }
  /** The app sees what is in the folder, and [ms] go by. */
  async pass(ms = QUIET_MS + 20_000): Promise<void> {
    this.back.look(this.disk.items());
    const end = this.disk.clock + ms;
    for (;;) {
      for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
      const next = this.waits.filter((w) => w.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      this.waits = this.waits.filter((w) => w !== next);
      this.disk.clock = Math.max(this.disk.clock, next.at);
      next.go();
    }
    this.disk.clock = Math.max(this.disk.clock, end);
  }
}

/** Another device has [bytes], changes it and saves it: what Syncthing brings here. */
export function changed(bytes: Uint8Array, id: string, change: (nodes: RawTopic[]) => void): Uint8Array {
  const doc = readMap(bytes);
  change(detachedOf(doc.sheets[0].rootTopic));
  setSaves(doc, [id, ...savesOf(doc)]);
  return writeMap(doc, 'forma');
}
export const saved = (id: string, nodes: RawTopic[]): Uint8Array => changed(map(id, nodes), `first-${id}`, () => {});
export const titles = (disk: Disk, path: string): string[] => nodes(disk, path).map((n) => n.title ?? '');
