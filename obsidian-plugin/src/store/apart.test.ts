// A newer file that does not go on from what this device last saved (docs/design/file-sync.md FS17): whoever wrote it had
// not seen that save, so the two are merged. And the files that only look like that. Then two devices with Syncthing
// between them, at random: no change goes away. Run with `npm test`; N=<rounds> for more.
import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newForma, readMap, writeMap } from '../forma';
import { ViewHost, type ViewEffects } from '../viewhost';
import { type RawTopic, type XmindDoc, attached, findTopic } from '../xmind';
import { MapStores } from './registry';
import type { MapStore } from './mapstore';
import { CHAIN, MemoryVersions, setSaves, wentApart } from './saves';

const LIFE = 'Life.forma', COPY = 'Life.sync-conflict-20261226-131300-ABCDEFG.forma';

class Disk implements Files {
  data = new Map<string, { bytes: Uint8Array; at: number }>();
  writes: string[] = [];
  trashed: string[] = [];
  at = 0;
  /** So many writes fail: another program has the file. */
  locked = 0;
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const f = this.data.get(p); if (!f) throw new Error(`${p} not found`); return f.bytes; }
  async writeBytes(p: string, b: Uint8Array) { if (this.locked > 0) { this.locked--; throw new Error('EBUSY'); } this.writes.push(p); this.put(p, b); }
  async modified(p: string) { return this.data.get(p)?.at ?? null; }
  async list() { return [...this.data.keys()]; }
  async trash(p: string) { this.trashed.push(p); this.data.delete(p); }
  put(p: string, bytes: Uint8Array): void { this.data.set(p, { bytes, at: this.at }); }
  doc(p = LIFE): XmindDoc { return readMap(this.data.get(p)!.bytes); }
}

const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
function mapOf(saves: string[], ...kids: RawTopic[]): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].id = 'sheet';
  doc.sheets[0].rootTopic = node('root', ...kids);
  setSaves(doc, saves);
  return writeMap(doc, 'forma');
}
const effects: ViewEffects = {
  cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false,
  plainNote: (text) => ({ w: 40, h: 20, lines: [text] }), notice: () => {},
};
const ids = (doc: XmindDoc): string => attached(doc.sheets[0].rootTopic).map((t) => t.id).join(' ');

interface Open { disk: Disk; stores: MapStores; store: MapStore; host: ViewHost; told: string[]; add(id: string, under?: string): void; remove(id: string): void; heard(...paths: string[]): Promise<void> }
async function open(disk: Disk, name = 'here'): Promise<Open> {
  const told: string[] = [];
  let n = 0;
  const stores = new MapStores(disk, (_p, m) => told.push(m), { now: () => new Date(1_800_000_000_000 + disk.at), versions: new MemoryVersions(), newId: () => `${name}${++n}` });
  const store = await stores.open(LIFE), host = new ViewHost(effects);
  host.attach(store);
  return {
    disk, stores, store, host, told,
    add: (id, under = 'root') => { host.change(() => { ((findTopic(host.doc!.sheets[0].rootTopic, under)!.children ??= {}).attached ??= []).push(node(id)); return id; }); },
    remove: (id) => { host.change(() => { const c = host.doc!.sheets[0].rootTopic.children!; c.attached = c.attached!.filter((t) => t.id !== id); return 'root'; }); },
    heard: async (...paths) => { for (const p of paths) stores.changedOutside(p); await stores.settled(); await stores.settled(); },
  };
}
/** The map open here, with "mine" added and saved (save "here1", on "v0"). */
async function saved(saves = ['v0']): Promise<Open> {
  const disk = new Disk();
  disk.put(LIFE, mapOf(saves, node('a'), node('b')));
  const o = await open(disk);
  o.add('mine');
  await o.store.idle();
  disk.writes.length = 0;
  return o;
}

async function cases(): Promise<void> {
  assert.deepEqual([
    wentApart(['h1', 'v0'], ['p1', 'v0']), wentApart(['h1', 'v0'], ['p1', 'h1', 'v0']), wentApart(['h1', 'v0'], ['h1', 'v0']),
    wentApart(['h1', 'v0'], ['v0']), wentApart(['h1'], ['p1']), wentApart([], ['p1']), wentApart(['h1'], []),
  ], [true, false, false, false, 'unknown', 'unknown', 'unknown']);

  // The phone changed the file without having seen our save, and the sync kept its file and left no copy (Obsidian Sync),
  // or another program wrote it in the same moment: both changes are in the map and in the file, and what the phone deleted is gone.
  for (const start of [['v0'], []]) {
    const o = await saved(start);
    o.disk.put(LIFE, mapOf(['phone1', ...start], node('a'), node('phone')));
    await o.heard(LIFE);
    assert.equal(ids(o.disk.doc()).split(' ').sort().join(' '), 'a mine phone', `FS17: both are in the file (${start.length ? 'a shared save' : 'a file that had no save ids yet'})`);
    assert.equal(ids(o.host.doc!), ids(o.disk.doc()), 'and shown');
    assert.deepEqual(o.disk.writes, [LIFE], 'nothing clashed: no copy');
    assert.equal(o.told.length, 1);
    assert.match(o.told[0], /merged/);
  }
  // The other program merged the two as well, so its file has everything: it is shown and not written again.
  {
    const o = await saved();
    o.disk.put(LIFE, mapOf(['app2', 'app1', 'v0'], node('a'), node('b'), node('mine'), node('app')));
    await o.heard(LIFE);
    assert.equal(ids(o.host.doc!), 'a b mine app');
    assert.deepEqual(o.disk.writes, []);
  }
  // Only read in, as before: it goes on from our save (and "mine" was deleted there); an older version was put back; there
  // were more saves since than a file lists; another map took its place; an .xmind-like file says nothing of saves.
  for (const [what, saves, shows] of [
    ['it goes on from our save', ['phone1', 'here1', 'v0'], 'a'],
    ['an older version, put back', ['v0'], 'a b'],
    ['more saves than a file lists', Array.from({ length: CHAIN }, (_, i) => `p${i}`), 'a'],
    ['another map', ['x1'], 'x'],
    ['no save ids', [], 'a'],
  ] as const) {
    const o = await saved();
    o.disk.put(LIFE, mapOf([...saves], ...shows.split(' ').map((id) => node(id))));
    await o.heard(LIFE);
    assert.equal(ids(o.host.doc!), shows, `${what}: just shown`);
    assert.deepEqual(o.disk.writes, [], `${what}: nothing is written`);
  }
  // Syncthing keeps the phone's file and makes ours a conflict copy, which may be heard of first: merged once, and the copy
  // goes to the trash. A copy that is not our save as it was stays.
  for (const [first, odd] of [[LIFE, false], [COPY, false], [COPY, true]] as const) {
    const o = await saved(), ours = o.disk.data.get(LIFE)!.bytes;
    const phone = mapOf(['phone1', 'v0'], node('a'), node('b'), node('phone'));
    o.disk.put(COPY, odd ? mapOf(['here1', 'v0'], node('a'), node('odd')) : ours);
    if (first === LIFE) o.disk.put(LIFE, phone); else o.disk.data.delete(LIFE);
    await o.heard(first);
    o.disk.put(LIFE, phone);
    await o.heard(first === LIFE ? COPY : LIFE);
    assert.equal(ids(o.disk.doc()).split(' ').sort().join(' '), 'a b mine phone', `both are in (${first} heard first)`);
    assert.deepEqual(o.disk.trashed, odd ? [] : [COPY]);
    if (!odd) assert.ok(o.told.some((m) => m.includes(COPY) && /trash/.test(m)));
  }
  // A write that fails since another program has the file: said, and the edit goes in at the next look, or into a newer file.
  for (const newer of [false, true]) {
    const o = await saved();
    o.disk.locked = 1;
    o.add('late');
    await o.store.idle();
    assert.ok(!ids(o.disk.doc()).includes('late') && /save failed/.test(o.told[0]));
    if (newer) o.disk.put(LIFE, mapOf(['phone1', 'here1', 'v0'], node('a'), node('b'), node('mine'), node('phone')));
    await o.heard(LIFE);
    assert.equal(ids(o.disk.doc()).split(' ').sort().join(' '), newer ? 'a b late mine phone' : 'a b late mine');
  }
  console.log('ok - a file that went its own way (FS17)');
}

/**
 * Two devices with Syncthing: a file goes to the other one after a while; one that both wrote is a conflict, the later
 * stays, and the other is renamed to a conflict copy (on the device that has it), which goes to both.
 */
async function devices(rounds: number, below: (n: number) => number): Promise<{ words: number; lost: string[]; back: string[]; left: number; apart: number }> {
  const out = { words: 0, lost: [] as string[], back: [] as string[], left: 0, apart: 0 };
  for (let round = 1; round <= rounds; round++) {
    let clock = 1000, copies = 0;
    const start = mapOf(['v0'], node('A', node('a1'), node('a2')), node('B', node('b1'), node('b2')));
    const all = [new Disk(), new Disk()];
    for (const d of all) { d.at = clock; d.put(LIFE, start); }
    const o = [await open(all[0], 'pc'), await open(all[1], 'phone')];
    /** What each device last had in common with the other, by path. */
    const known = [new Map([[LIFE, start]]), new Map([[LIFE, start]])];
    const sync = async (): Promise<void> => {
      for (const path of new Set([...all[0].data.keys(), ...all[1].data.keys(), ...known[0].keys()])) {
        const [x, y] = all.map((d) => d.data.get(path)), was = known[0].get(path);
        const cx = x?.bytes !== was, cy = y?.bytes !== was;
        if (!cx && !cy) continue;
        if (x && y && cx && cy && x.bytes !== y.bytes) {
          out.apart++;
          const loser = x.at < y.at ? 0 : 1, copy = `Life.sync-conflict-20261226-${String(100000 + ++copies)}-ABCDEFG.forma`;
          const old = all[loser].data.get(path)!, win = all[1 - loser].data.get(path)!;
          all[loser].data.set(copy, old);
          all[loser].data.set(path, win);
          for (const k of known) k.set(path, win.bytes);
          for (const p of below(2) ? [copy, path] : [path, copy]) { o[loser].stores.changedOutside(p); if (below(2)) await o[loser].stores.settled(); }
          continue;
        }
        const from = cx && x ? 0 : cy && y ? 1 : cx ? 0 : 1, its = all[from].data.get(path);
        if (its) all[1 - from].data.set(path, its); else all[1 - from].data.delete(path);
        for (const k of known) if (its) k.set(path, its.bytes); else k.delete(path);
        if (its) o[1 - from].stores.changedOutside(path); else o[1 - from].stores.deleted(path);
        if (below(2)) await o[1 - from].stores.settled();
      }
    };
    const words: string[] = [], deleted: string[] = [];
    for (let i = 0; i < 8; i++) {
      clock += 1000;
      for (const d of all) d.at = clock + below(500);
      const n = below(2), w = `w${round}x${i}q`;
      if (below(5) === 0 && deleted.length < 2) {
        const id = ['a1', 'b1'][n];
        if (!deleted.includes(id) && findTopic(o[n].host.doc!.sheets[0].rootTopic, id)) {
          o[n].host.change(() => { const c = findTopic(o[n].host.doc!.sheets[0].rootTopic, 'AB'[n])!.children!; c.attached = c.attached!.filter((t) => t.id !== id); return 'root'; });
          deleted.push(id);
        }
      } else { words.push(w); o[n].add(w, 'AB'[n]); }
      if (below(3)) await o[n].stores.settled();
      if (below(3) === 0) await sync();
    }
    for (let i = 0; i < 8; i++) { clock += 1000; for (const d of all) d.at = clock; for (const x of o) await x.stores.settled(); await sync(); }
    for (const x of o) await x.stores.settled();
    out.words += words.length;
    for (const x of o) for (const text of [JSON.stringify(x.disk.doc().sheets), JSON.stringify(x.host.doc!.sheets)]) {
      out.lost.push(...words.filter((w) => !text.includes(`"${w}"`)));
      out.back.push(...deleted.filter((id) => text.includes(`"${id}"`)).map((id) => `${id} in ${round}`));
    }
    out.left += [...all[0].data.keys()].length - 1;
  }
  return out;
}

async function run(): Promise<void> {
  await cases();
  let seed = 7;
  const below = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const r = await devices(Number(process.env.N ?? 60), below);
  if (process.env.N) console.log(r);
  assert.ok(r.apart > 20, 'the devices did write the same file at the same time');
  assert.deepEqual([r.lost, r.back, r.left], [[], [], 0], 'with Syncthing: nothing lost, nothing deleted comes back, no copy left lying about');
  console.log('ok - two devices with Syncthing');
}

export const apartDone = run();
apartDone.catch((e) => { console.error(e); process.exit(1); });
