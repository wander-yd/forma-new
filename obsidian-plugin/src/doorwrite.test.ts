// Changes from the master map's Sprint box to cards that live behind doors (src/doorwrite.ts, LV4c): each goes to the
// file the Node lives in, as one undo step there; the master map's file is left byte for byte as it was; a move between
// files is refused; Undo on the notice takes it back only while the Node is as it was left; the first Ctrl+Z on the master
// map after it only shows the notice again (owner chose A, 2026-12-19). Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from './core/files';
import { newForma, readMap, writeMap } from './forma';
import { type RawSheet, type RawTopic, type XmindDoc, attached, findTopic } from './xmind';
import { MapStores } from './store/registry';
import type { MapStore } from './store/mapstore';
import { ViewHost } from './viewhost';
import { joinDoors } from './joined';
import { DoorWrites } from './doorwrite';
import { pinOn, priorityOn, statusOn } from './cardedits';
import { addSprint } from './sprint/model';
import { deleteTopics } from './edit';
import { addSubtask } from './board/objectcards';
import { nestInSprint, takeOutSubtask } from './sprint/subtasks';
import { rolledStatus, taskOf } from './board/model';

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
] } } as RawTopic);
const raRoot = (): RawTopic => ({ id: 'raRoot', title: 'RA', children: {
  attached: [
    { id: 'drj', title: 'Dr J', formaTask: { sprint: 'sp1', status: 'wip' }, children: { attached: [{ id: 's', title: 'Sub', formaTask: { status: 'backlog' } }] } },
    { id: 'dry', title: 'Dr Y', formaTask: { sprint: 'sp1' } },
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
}

async function world(): Promise<World> {
  const v = vault();
  v.map.set('Master.forma', bytes(masterRoot(), true));
  v.map.set('RA.forma', bytes(raRoot()));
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
  return { v, stores, host, master, writes, told, undos, wrote, join, ra };
}

const node = (root: RawTopic, id: string): RawTopic => findTopic(root, id)!;
const kids = (root: RawTopic, id: string): string[] => attached(node(root, id)).map((t) => t.id);
const settle = (w: World): Promise<void> => w.writes.idle().then(() => w.master.idle());

void (async () => {
  // A tick on a card behind a door: Done in RA, the master map's file not touched by a byte, one undo step in RA.
  {
    const w = await world();
    const masterBytes = w.v.map.get('Master.forma');
    const drj0 = node(w.ra(), 'drj');
    const tab = await w.stores.open('RA.forma'); // as a tab that shows RA holds it
    const ok = await w.writes.write(w.join(), (sheet) => statusOn(sheet.rootTopic, ['drj'], 'done', DAY), '"Dr J" → Done');
    await settle(w);
    assert.equal(ok, true);
    assert.equal(rolledStatus(node(w.ra(), 'drj')), 'done', 'RA has Dr J Done');
    assert.equal(w.v.map.get('Master.forma'), masterBytes, 'the master map file is the same, byte for byte');
    assert.equal(w.host.canUndo, false, 'no undo step on the master map');
    assert.equal(tab.history.canUndo, true, 'one undo step in RA (Ctrl+Z there takes it back)');
    w.stores.release(tab);
    assert.deepEqual(w.told, ['Forma: "Dr J" → Done (in RA)'], 'the notice says where, with Undo');
    assert.deepEqual(w.wrote, ['RA.forma'], 'the joined read takes RA as written');
    // Ctrl+Z on the master map: the first one only shows the notice again; the next one is the master map's own.
    assert.equal(w.writes.undoKey(), true);
    assert.deepEqual(w.told.slice(1), ['Forma: "Dr J" → Done (in RA)']);
    assert.equal(rolledStatus(node(w.ra(), 'drj')), 'done', 'Ctrl+Z does not reach into RA');
    assert.equal(w.writes.undoKey(), false, 'the next Ctrl+Z is the master map\'s');
    // Undo on the notice takes it back in RA.
    w.undos[0]();
    await settle(w);
    assert.deepEqual(node(w.ra(), 'drj'), drj0, 'Undo on the notice: Dr J is as it was');
    assert.equal(w.v.map.get('Master.forma'), masterBytes, 'the master map file still the same');
    assert.equal(w.writes.undoKey(), false, 'nothing left for Ctrl+Z to show');
  }

  // A change in the master map after it: Ctrl+Z is the master map's own at once.
  {
    const w = await world();
    await w.writes.write(w.join(), (sheet) => statusOn(sheet.rootTopic, ['drj'], 'done', DAY), '"Dr J" → Done');
    await settle(w);
    w.host.setStatusOf(['a'], 'wip');
    assert.equal(w.writes.undoKey(), false);
  }

  // The first change of a file from XMind gives its frames ids. That is no part of the change: Undo works though the framed Nodes
  // changed since. Nor is it that a frame whose Nodes an older Forma deleted says so.
  for (const formaIds of [undefined, ['zz']]) {
    const w = await world();
    const root = raRoot();
    Object.assign(node(root, 'dry'), { children: { attached: [{ id: 'y1', title: 'Y1' }] }, boundaries: [{ id: 'f', range: '(0,0)', title: 'F', ...(formaIds ? { formaIds } : {}) }] });
    w.v.map.set('RA.forma', bytes(root));
    const tab = await w.stores.open('RA.forma');
    await w.writes.write(w.join(), (sheet) => statusOn(sheet.rootTopic, ['drj'], 'done', DAY), '"Dr J" → Done');
    await settle(w);
    tab.edit((doc) => { node(doc.sheets[0].rootTopic, 'dry').title = 'Dr Y 2'; return true; });
    await tab.idle();
    w.undos[0]();
    await settle(w);
    assert.notEqual(rolledStatus(node(w.ra(), 'drj')), 'done', w.told.join(' | '));
    assert.equal(node(w.ra(), 'dry').title, 'Dr Y 2');
    w.stores.release(tab);
  }

  // Undo on the notice after Dr J was changed in RA since: nothing is undone, and it says so.
  {
    const w = await world();
    await w.writes.write(w.join(), (sheet) => statusOn(sheet.rootTopic, ['drj'], 'done', DAY), '"Dr J" → Done');
    await settle(w);
    const ra = await w.stores.open('RA.forma');
    ra.edit((doc) => { node(doc.sheets[0].rootTopic, 'drj').title = 'Dr J, PhD'; return true; });
    await ra.idle();
    w.stores.release(ra);
    w.undos[0]();
    await settle(w);
    assert.equal(rolledStatus(node(w.ra(), 'drj')), 'done', 'still Done');
    assert.equal(node(w.ra(), 'drj').title, 'Dr J, PhD', 'and the new title stays');
    assert.ok(w.told.some((m) => m.includes('RA changed since') && m.includes('nothing was undone')), w.told.join(' | '));
  }

  // A Node of the master map made a subtask of a card in RA: refused whole, both files the same.
  {
    const w = await world();
    const m0 = w.v.map.get('Master.forma'), r0 = w.v.map.get('RA.forma');
    const ok = await w.writes.write(w.join(), (sheet) => nestInSprint(sheet, 'a', 'drj', 'sp1'), 'moved');
    await settle(w);
    assert.equal(ok, false);
    assert.equal(w.v.map.get('Master.forma'), m0);
    assert.equal(w.v.map.get('RA.forma'), r0);
    assert.ok(w.told.some((m) => m.includes('"A"') && m.includes('Move to its own file')), w.told.join(' | '));
    assert.equal(w.host.canUndo, false);
  }

  // Within RA: Dr J made a subtask of Dr Y (both hung under the door), then a subtask taken out beside its card.
  {
    const w = await world();
    const m0 = w.v.map.get('Master.forma');
    assert.equal(await w.writes.write(w.join(), (sheet) => nestInSprint(sheet, 'drj', 'dry', 'sp1'), 'moved'), true);
    await settle(w);
    assert.deepEqual(kids(w.ra(), 'raRoot'), ['dry', 'drz'], 'Dr J left the first level of RA');
    assert.deepEqual(kids(w.ra(), 'dry'), ['drj'], 'it is under Dr Y in RA');
    assert.equal(w.v.map.get('Master.forma'), m0, 'the master map is the same');
  }
  {
    const w = await world();
    assert.equal(await w.writes.write(w.join(), (sheet) => takeOutSubtask(sheet, 's', 'sp1', 'wip'), 'moved'), true);
    await settle(w);
    assert.deepEqual(kids(w.ra(), 'raRoot'), ['drj', 's', 'dry', 'drz'], 'the subtask is beside its card in RA');
    assert.deepEqual(kids(w.ra(), 'drj'), []);
    assert.equal(taskOf(node(w.ra(), 's')).sprint, 'sp1', 'a card of the Sprint now');
  }

  // A new subtask on a card in RA is made in RA; a Node of RA pinned from the master map's Add cards.
  {
    const w = await world();
    await w.writes.write(w.join(), (sheet) => addSubtask(sheet.rootTopic, 'dry', 'Read paper'), 'added');
    await settle(w);
    assert.deepEqual(attached(node(w.ra(), 'dry')).map((t) => t.title), ['Read paper']);
    await w.writes.write(w.join(), (sheet) => pinOn(sheet as RawSheet, ['drz'], 'sp1'), 'pinned');
    await settle(w);
    assert.equal(taskOf(node(w.ra(), 'drz')).sprint, 'sp1', 'pinned to the master map\'s Sprint, in RA');
  }

  // A floating Node of RA is hung under the door too: a subtask made a card goes beside it, in RA's floating list.
  {
    const w = await world();
    assert.equal(await w.writes.write(w.join(), (sheet) => nestInSprint(sheet, 's', 'fl', 'sp1'), 'moved'), true);
    await settle(w);
    assert.deepEqual(kids(w.ra(), 'fl'), ['f2', 's']);
    // Taken out beside it: it would float with no place on RA's space; refused, said where to do it.
    const r0 = w.v.map.get('RA.forma');
    assert.equal(await w.writes.write(w.join(), (sheet) => takeOutSubtask(sheet, 'f2', 'sp1', 'wip'), 'moved'), false);
    assert.equal(w.v.map.get('RA.forma'), r0);
    assert.ok(w.told.some((m) => m.includes('"Under floating" cannot be put there from here; change it in RA')), w.told.join(' | '));
  }

  // RA changed since the joined read was made: a tree change is not written over it.
  {
    const w = await world();
    const j = w.join();
    const ra = await w.stores.open('RA.forma');
    ra.edit((doc) => { node(doc.sheets[0].rootTopic, 'dry').children = { attached: [{ id: 'new', title: 'New' }] }; return true; });
    await ra.idle();
    w.stores.release(ra);
    const r0 = w.v.map.get('RA.forma');
    assert.equal(await w.writes.write(j, (sheet) => nestInSprint(sheet, 'drj', 'dry', 'sp1'), 'moved'), false);
    await settle(w);
    assert.equal(w.v.map.get('RA.forma'), r0, 'RA as it was');
    assert.ok(w.told.some((m) => m.includes('RA changed since it was read')), w.told.join(' | '));
  }

  // Cards in both files: each file gets its own step (the master map's is its own undo).
  {
    const w = await world();
    await w.writes.write(w.join(), (sheet) => statusOn(sheet.rootTopic, ['a', 'drj'], 'done', DAY), 'Done');
    await settle(w);
    assert.equal(taskOf(node(w.host.doc!.sheets[0].rootTopic, 'a')).status, 'done');
    assert.equal(rolledStatus(node(w.ra(), 'drj')), 'done');
    assert.equal(w.host.canUndo, true, 'the master map\'s part is its own undo step');
  }

  // Cards in both files while RA changed since the read: neither file is written (not the master map's part alone).
  {
    const w = await world();
    const j = w.join();
    const ra = await w.stores.open('RA.forma');
    ra.edit((doc) => { node(doc.sheets[0].rootTopic, 'dry').children = { attached: [{ id: 'new', title: 'New' }] }; return true; });
    await ra.idle();
    w.stores.release(ra);
    const m0 = w.v.map.get('Master.forma'), r0 = w.v.map.get('RA.forma');
    assert.equal(await w.writes.write(j, (sheet) => { statusOn(sheet.rootTopic, ['a'], 'done', DAY); nestInSprint(sheet, 'drj', 'dry', 'sp1'); }, 'moved'), false);
    await settle(w);
    assert.equal(w.v.map.get('Master.forma'), m0, 'the master map as it was');
    assert.equal(w.v.map.get('RA.forma'), r0, 'RA as it was');
    assert.equal(w.host.canUndo, false, 'no undo step in the master map');
  }

  // A card deleted behind a door takes the line it had with it (connectors.ts); Undo on the notice brings both back, and
  // so does a save that fails.
  for (const how of ['undo', 'failed'] as const) {
    const w = await world();
    const lines = [{ id: 'l1', end1Id: 'dry', end2Id: 'drj', title: 'asks' }, { id: 'l2', end1Id: 'drj', end2Id: 'drz' }];
    const doc = readMap(w.v.map.get('RA.forma')!);
    doc.sheets[0].relationships = lines;
    w.v.map.set('RA.forma', writeMap(doc, 'forma'));
    const now = async (): Promise<unknown> => {
      const ra = await w.stores.open('RA.forma');
      try { return JSON.parse(JSON.stringify(ra.doc.sheets[0].relationships)); } finally { w.stores.release(ra); }
    };
    const tab = await w.stores.open('RA.forma');
    const write = w.v.files.writeBytes;
    if (how === 'failed') w.v.files.writeBytes = async () => { throw new Error('disk full'); };
    await w.writes.write(w.join(), (sheet) => deleteTopics(sheet.rootTopic, ['dry']), 'deleted');
    await settle(w);
    w.v.files.writeBytes = write;
    if (how === 'undo') {
      assert.deepEqual(await now(), [lines[1]]);
      w.undos[0]();
      await settle(w);
    }
    assert.ok(findTopic(tab.doc.sheets[0].rootTopic, 'dry'), how);
    assert.deepEqual(await now(), [lines[1], lines[0]], how);
    w.stores.release(tab);
  }

  // A read-only copy is not written.
  {
    const w = await world();
    const ro = joinDoors({ path: 'Master.forma', sheet: w.host.doc!.sheets[0] }, () => ({ path: 'RA (conflict 2026-12-19 1030).forma', sheet: readMap(w.v.map.get('RA.forma')!).sheets[0] }));
    w.v.map.set('RA (conflict 2026-12-19 1030).forma', w.v.map.get('RA.forma')!);
    assert.equal(await w.writes.write(ro, (sheet) => statusOn(sheet.rootTopic, ['drj'], 'done', DAY), 'Done'), false);
    assert.ok(w.told.some((m) => m.includes('read-only copy')), w.told.join(' | '));
  }

  // The Tasks tab: a change in the files as they are, no joined read. One undo step in each, one notice, one Undo for all.
  {
    const w = await world();
    const writes = new DoorWrites({ stores: w.stores, host: null, day: () => DAY, notice: (m) => w.told.push(m), undoNotice: (m, undo) => { w.told.push(m); w.undos.push(undo); }, wrote: (p) => w.wrote.push(p), restartUndo: () => {} });
    const m0 = readMap(w.v.map.get('Master.forma')!).sheets[0].rootTopic, r0 = w.ra();
    w.v.map.set('RA (conflict 2026-12-19 1030).forma', w.v.map.get('RA.forma')!);
    const ids: Record<string, string[]> = { 'Master.forma': ['a'], 'RA.forma': ['drj', 'dry'], 'RA (conflict 2026-12-19 1030).forma': ['drj'], 'Gone.forma': ['x'] };
    let n = 0;
    const p1 = (sheet: RawSheet, path: string): boolean => { const any = priorityOn(sheet.rootTopic, ids[path], 1); if (any) n += ids[path].length; return any; };
    assert.deepEqual(await writes.each(Object.keys(ids), p1, () => `${n} Nodes → P1`), ['Master.forma', 'RA.forma']);
    assert.deepEqual(w.told, ['Forma: 3 Nodes → P1 (in Master, RA). Not changed: RA (conflict 2026-12-19 1030) is a read-only copy; Gone cannot be opened.'], 'one notice, and the files that were not written are named');
    assert.deepEqual(w.wrote, ['Master.forma', 'RA.forma']);
    assert.notDeepEqual(w.ra(), r0);
    assert.equal(w.master.history.canUndo, true, 'an undo step of the file, for a tab that shows it');
    w.undos[0]();
    await writes.idle(); await w.master.idle();
    assert.deepEqual([readMap(w.v.map.get('Master.forma')!).sheets[0].rootTopic, w.ra()], [m0, r0], 'Undo takes it back in both');

    // What changed since the list was read is told, and nothing is written.
    w.told.length = w.wrote.length = 0;
    const bytesNow = w.v.map.get('RA.forma');
    assert.deepEqual(await writes.each(['RA.forma'], (sheet) => statusOn(sheet.rootTopic, ['gone'], 'done', DAY), () => 'Done'), []);
    assert.deepEqual([w.told, w.wrote, w.v.map.get('RA.forma') === bytesNow], [['Forma: RA changed since it was read; nothing was changed. Try again.'], [], true]);

    // Nothing to change is no news.
    w.told.length = 0;
    assert.deepEqual([await writes.each(['RA.forma'], () => 'same', () => 'P1'), w.told, w.v.map.get('RA.forma') === bytesNow], [[], [], true]);

    // A save that fails: taken back there, told, and the other file keeps its change.
    w.told.length = 0;
    const write = w.v.files.writeBytes;
    w.v.files.writeBytes = async (p, b) => { if (p === 'RA.forma') throw new Error('disk full'); return write(p, b); };
    assert.deepEqual(await writes.each(['RA.forma', 'Master.forma'], (sheet, p) => priorityOn(sheet.rootTopic, ids[p], 2), () => 'P2'), ['Master.forma']);
    w.v.files.writeBytes = write;
    await writes.idle();
    assert.ok(w.told.includes('Forma: could not save RA; nothing was changed there.') && w.told.includes('Forma: P2 (in Master)'), w.told.join(' | '));
    assert.deepEqual(w.ra(), r0);
  }

  // The list read the disk; a tab that has the file open has not taken that version yet: looked at once more, and written.
  {
    const w = await world(), tab = await w.stores.open('RA.forma');
    const newer = raRoot();
    newer.children!.attached!.push({ id: 'new', title: 'New' } as RawTopic);
    w.v.map.set('RA.forma', bytes(newer));
    assert.deepEqual(await w.writes.each(['RA.forma'], (sheet) => statusOn(sheet.rootTopic, ['new'], 'done', DAY), () => 'Done'), ['RA.forma'], w.told.join(' | '));
    assert.equal(taskOf(node(w.ra(), 'new')).status, 'done');
    w.stores.release(tab);
  }
  console.log('doorwrite: ok');
})().catch((e: unknown) => { console.error(e); process.exit(1); });
