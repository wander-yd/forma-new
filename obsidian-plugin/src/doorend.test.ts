// End Sprint across files (src/doorwrite.ts endSprint, LV4d, docs/design/master-behind-doors.md §4.3): the Sprint's record
// and the Sprint made for the next one are the master map's; each card that is not done goes where the window said, in the
// file it lives in. The files behind doors are written first and the master map last; touching another file is no undo
// step anywhere; one file that cannot be written leaves every file as it was. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from './core/files';
import { newForma, readMap, writeMap } from './forma';
import { type RawTopic, type XmindDoc, attached, findTopic } from './xmind';
import { MapStores } from './store/registry';
import type { MapStore } from './store/mapstore';
import { ViewHost } from './viewhost';
import { joinDoors } from './joined';
import { DoorWrites } from './doorwrite';
import { addSprint } from './sprint/model';
import { taskOf } from './board/model';
import { sprintOf, sprintsOf } from './sprint/model';
import { recordOf } from './sprint/end';

const DAY = '2026-12-19';

function bytes(root: RawTopic, sprint = false): Uint8Array {
  const doc: XmindDoc = readMap(newForma());
  doc.sheets[0].rootTopic = root;
  if (sprint) addSprint(doc.sheets[0], { name: 'Week' }, DAY, 'sp1');
  return writeMap(doc, 'forma');
}

function vault() {
  const map = new Map<string, Uint8Array>();
  const files: Files = {
    exists: async (p) => map.has(p),
    read: async () => '',
    write: async () => {},
    mkdir: async () => {},
    readBytes: async (p) => { const b = map.get(p); if (!b) throw new Error(`no ${p}`); return b; },
    writeBytes: async (p, b) => { map.set(p, b); },
  };
  return { map, files };
}

const masterRoot = (): RawTopic => ({ id: 'mRoot', title: 'Master', children: { attached: [
  { id: 'a', title: 'A', formaTask: { sprint: 'sp1' } },
  { id: 'd', title: 'RA', formaDoor: { file: 'RA.forma', id: 'raRoot' } },
  { id: 'd2', title: 'RB', formaDoor: { file: 'RB.forma', id: 'rbRoot' } },
] } } as RawTopic);
const rbRoot = (): RawTopic => ({ id: 'rbRoot', title: 'RB', children: { attached: [{ id: 'rb1', title: 'RB one', formaTask: { sprint: 'sp1' } }] } } as RawTopic);
const raRoot = (): RawTopic => ({ id: 'raRoot', title: 'RA', children: {
  attached: [
    { id: 'drj', title: 'Dr J', formaTask: { sprint: 'sp1', status: 'wip' }, children: { attached: [{ id: 's', title: 'Sub', formaTask: { status: 'backlog' } }] } },
    { id: 'dry', title: 'Dr Y', formaTask: { sprint: 'sp1', status: 'done' } },
    { id: 'drz', title: 'Dr Z' },
  ],
  detached: [{ id: 'fl', title: 'Floating', position: { x: 0, y: 300 }, formaTask: { sprint: 'sp1' }, children: { attached: [{ id: 'f2', title: 'Under floating' }] } }],
} } as RawTopic);

interface World {
  v: ReturnType<typeof vault>;
  stores: MapStores;
  host: ViewHost;
  master: MapStore;
  writes: DoorWrites;
  told: string[];
  undos: (() => void)[];
  wrote: string[];
  join(): ReturnType<typeof joinDoors>;
  ra(): RawTopic;
  rb(): RawTopic;
}

async function world(): Promise<World> {
  const v = vault();
  v.map.set('Master.forma', bytes(masterRoot(), true));
  v.map.set('RA.forma', bytes(raRoot()));
  v.map.set('RB.forma', bytes(rbRoot()));
  const stores = new MapStores(v.files, () => {});
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: () => ({ w: 1, h: 1, lines: [] }), notice: () => {} });
  const master = await stores.open('Master.forma');
  host.attach(master);
  const told: string[] = [], undos: (() => void)[] = [], wrote: string[] = [];
  const writes = new DoorWrites({
    stores, host, day: () => DAY,
    notice: (m) => told.push(m),
    undoNotice: (m, undo) => { told.push(m); undos.push(undo); },
    wrote: (p) => wrote.push(p),
    restartUndo: () => master.restartUndo(),
  });
  // The joined read as the Sprint box makes it: the master map as it is, the file behind the door as saved.
  const join = () => joinDoors({ path: 'Master.forma', sheet: host.doc!.sheets[0] }, (d) => (v.map.has(d.file) ? { path: d.file, sheet: readMap(v.map.get(d.file)!).sheets[0] } : null));
  const ra = () => readMap(v.map.get('RA.forma')!).sheets[0].rootTopic;
  const rb = () => readMap(v.map.get('RB.forma')!).sheets[0].rootTopic;
  return { v, stores, host, master, writes, told, undos, wrote, join, ra, rb };
}

const node = (root: RawTopic, id: string): RawTopic => findTopic(root, id)!;
const settle = (w: World): Promise<void> => w.writes.idle().then(() => w.master.idle());

const INPUT = { choices: {}, startNext: true };

async function ended(w: World, input = INPUT): Promise<boolean> {
  const r = w.writes.endSprint(w.join(), 'sp1', input, DAY);
  assert.ok('run' in r, JSON.stringify(r));
  const ok = await r.run;
  await settle(w);
  return ok;
}

void (async () => {
  // Cards in the master map and in two files behind doors: not done go to the new Sprint in their own file, done ones stay.
  {
    const w = await world();
    const ra = await w.stores.open('RA.forma'); // a tab that shows RA
    assert.equal(await ended(w), true);
    const sheet = w.host.doc!.sheets[0];
    const sprints = sprintsOf(sheet);
    assert.equal(sprints.length, 2, 'the Sprint made for the next one is in the master map');
    const next = sprints.find((s) => s.id !== 'sp1')!;
    const rec = recordOf(sheet, 'sp1')!;
    assert.deepEqual(rec.done, ['Dr Y'], 'the record counts the done card behind the door');
    assert.deepEqual(rec.moved.map((m) => m.title).sort(), ['Dr J', 'Floating', 'RB one', 'A'].sort(), 'and the cards moved, from every file');
    assert.equal(sprintOf(node(w.ra(), 'drj')), next.id, 'Dr J is in the next Sprint, in RA');
    assert.equal(taskOf(node(w.ra(), 'drj')).carried, 1);
    assert.equal(sprintOf(node(w.ra(), 'fl')), next.id, 'a floating card of RA too');
    assert.equal(sprintOf(node(w.ra(), 'dry')), 'sp1', 'the done card stays in the ended Sprint');
    assert.equal(sprintOf(node(w.rb(), 'rb1')), next.id, 'and the card in RB');
    assert.equal(sprintOf(node(sheet.rootTopic, 'a')), next.id, 'and the one in the master map');
    assert.equal(w.host.canUndo, false, 'no undo step in the master map');
    assert.equal(ra.history.canUndo, false, 'none in RA either');
    assert.ok(w.told.some((m) => m.includes('Ctrl+Z cannot take this back')), w.told.join(' | '));
    assert.equal(w.writes.undoKey(), false, 'nothing for Ctrl+Z to show');
    w.stores.release(ra);
  }

  // The card choices of the window apply to cards behind doors: Backlog and kept.
  {
    const w = await world();
    assert.equal(await ended(w, { choices: { drj: 'backlog', fl: 'keep' }, startNext: false }), true);
    assert.equal(sprintOf(node(w.ra(), 'drj')), null, 'Dr J went back to the Backlog');
    assert.equal(sprintOf(node(w.ra(), 'fl')), 'sp1', 'Floating stays as a record');
    assert.deepEqual(recordOf(w.host.doc!.sheets[0], 'sp1')!.kept.map((k) => k.split(' (')[0]), ['Floating']);
  }

  // Only the master map's own cards (nothing to write behind the doors): one undo step of the master map, as before.
  {
    const w = await world();
    await w.stores.open('RA.forma').then((s) => { s.edit((d) => { for (const id of ['drj', 'fl']) delete (node(d.sheets[0].rootTopic, id) as RawTopic).formaTask; return true; }); return s.idle().then(() => w.stores.release(s)); });
    const m0 = w.v.map.get('RB.forma');
    // RB has a card too, so take it away as well.
    await w.stores.open('RB.forma').then((s) => { s.edit((d) => { delete (node(d.sheets[0].rootTopic, 'rb1') as RawTopic).formaTask; return true; }); return s.idle().then(() => w.stores.release(s)); });
    assert.notEqual(w.v.map.get('RB.forma'), m0);
    const ok = await ended(w);
    assert.equal(ok, true);
    assert.equal(w.host.canUndo, true, 'one undo step in the master map');
    assert.ok(!w.told.some((m) => m.includes('Ctrl+Z')), 'no notice about undo');
    assert.deepEqual(recordOf(w.host.doc!.sheets[0], 'sp1')!.done, ['Dr Y'], 'the record still has the done card behind the door');
    assert.equal(sprintOf(node(w.ra(), 'dry')), 'sp1');
  }

  // A file changed since it was read (Dr J is gone from RA): nothing is written anywhere.
  {
    const w = await world();
    const j = w.join();
    const ra = await w.stores.open('RA.forma');
    ra.edit((d) => { const root = d.sheets[0].rootTopic; root.children!.attached = attached(root).filter((t) => t.id !== 'drj'); return true; });
    await ra.idle();
    w.stores.release(ra);
    const m0 = w.v.map.get('Master.forma'), r0 = w.v.map.get('RA.forma'), b0 = w.v.map.get('RB.forma');
    const r = w.writes.endSprint(j, 'sp1', INPUT, DAY);
    assert.ok('run' in r);
    assert.equal(await r.run, false);
    await settle(w);
    assert.equal(w.v.map.get('Master.forma'), m0, 'the master map as it was');
    assert.equal(w.v.map.get('RA.forma'), r0, 'RA as it was');
    assert.equal(w.v.map.get('RB.forma'), b0, 'RB as it was');
    assert.equal(sprintsOf(w.host.doc!.sheets[0]).length, 1, 'no Sprint made');
    assert.ok(w.told.some((m) => m.includes('changed since')), w.told.join(' | '));
  }

  // One file cannot be saved: the files written before it are put back, and the master map is not written.
  {
    const w = await world();
    const j = w.join();
    const write = w.v.files.writeBytes!;
    w.v.files.writeBytes = async (p, b) => { if (p === 'RB.forma') throw new Error('disk full'); return write(p, b); };
    const before = (): string => JSON.stringify([node(w.ra(), 'drj'), node(w.ra(), 'fl'), node(w.rb(), 'rb1')]);
    const was = before();
    const r = w.writes.endSprint(j, 'sp1', INPUT, DAY);
    assert.ok('run' in r);
    assert.equal(await r.run, false);
    await settle(w);
    assert.equal(before(), was, 'the cards in both files are as they were');
    assert.equal(sprintsOf(w.host.doc!.sheets[0]).length, 1, 'the master map has no new Sprint');
    assert.equal(recordOf(w.host.doc!.sheets[0], 'sp1'), null, 'and the Sprint is not ended');
    assert.ok(w.told.some((m) => m.includes('RB.forma') || m.includes('RB')), w.told.join(' | '));
  }

  // A ticked P2 Node behind a door (PP3): pinned and marked P1 in its own file; one not ticked stays as it is.
  {
    const w = await world();
    const root = raRoot();
    node(root, 'drz').markers = [{ markerId: 'priority-2' }];
    node(root, 'f2').markers = [{ markerId: 'priority-2' }];
    w.v.map.set('RA.forma', bytes(root));
    const rb = rbRoot();
    rb.children!.attached!.push({ id: 'rb2', title: 'RB two', markers: [{ markerId: 'priority-2' }] } as RawTopic);
    w.v.map.set('RB.forma', bytes(rb));
    assert.equal(await ended(w, { ...INPUT, bring: ['drz'] } as typeof INPUT), true);
    const fresh = sprintsOf(w.host.doc!.sheets[0])[1].id;
    assert.equal(sprintOf(node(w.ra(), 'drz')), fresh, 'ticked: in the new Sprint');
    assert.deepEqual(node(w.ra(), 'drz').markers, [{ markerId: 'priority-1' }], 'and P1, saved in RA');
    assert.equal(sprintOf(node(w.rb(), 'rb2')), null, 'not ticked: no pin');
    assert.deepEqual(node(w.rb(), 'rb2').markers, [{ markerId: 'priority-2' }], 'and still P2');
    assert.equal(sprintOf(node(w.ra(), 'f2')), null, 'under a card of the Sprint: that card holds it');
  }

  // Not the Sprint that runs: refused, nothing changed.
  {
    const w = await world();
    const r = w.writes.endSprint(w.join(), 'nope', INPUT, DAY);
    assert.deepEqual(r, { error: 'notcurrent' });
  }
  console.log('doorend: ok');
})();
