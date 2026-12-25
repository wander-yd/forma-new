// The files a door's move touches (store/doorfiles.ts, X2): a new map file is never written over one that is there and
// leaves nothing half written; the trash says so when it cannot; a change made in another file clears that file's undo.
// Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newForma, readMap, writeMap } from '../forma';
import { DoorFiles, editOther, sameMap } from './doorfiles';
import { MapStores } from './registry';

const mapBytes = (title: string): Uint8Array => {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic.title = title;
  doc.sheets[0].rootTopic.children = { attached: [{ id: 'a', title: 'A' }] };
  return writeMap(doc, 'forma');
};

/** A vault in memory; [garble]: writeBytes leaves what is no map there (a write that stopped half way). */
function vault(garble = false) {
  const map = new Map<string, Uint8Array>();
  const trashed: string[] = [];
  const files: Files = {
    exists: async (p) => map.has(p),
    read: async () => '',
    write: async () => {},
    mkdir: async () => {},
    readBytes: async (p) => { const b = map.get(p); if (!b) throw new Error(`no ${p}`); return b; },
    writeBytes: async (p, b) => { map.set(p, garble ? new Uint8Array([1, 2, 3]) : b); },
    trash: async (p) => { map.delete(p); trashed.push(p); },
  };
  return { map, trashed, files };
}

const told: string[] = [];
const filesOf = (v: ReturnType<typeof vault>, known: string[] = [], over: Partial<Files> = {}): DoorFiles => new DoorFiles({
  files: { ...v.files, ...over },
  stores: new MapStores(v.files, () => {}),
  exists: (p) => v.map.has(p),
  known: () => known,
  notice: (m) => told.push(m),
});

void (async () => {
  // A new file is written and read back.
  {
    const v = vault();
    const bytes = mapBytes('RA');
    await filesOf(v).create('RA.forma', bytes);
    assert.ok(sameMap(v.map.get('RA.forma')!, bytes), 'the file is there');
  }
  // A file at the path already (or a name that differs only in case) is never written over.
  {
    const v = vault();
    v.map.set('RA.forma', mapBytes('mine'));
    const before = v.map.get('RA.forma');
    await assert.rejects(filesOf(v).create('RA.forma', mapBytes('new')), /there already/);
    assert.equal(v.map.get('RA.forma'), before, 'untouched');
    const known = filesOf(vault(), ['Areas/ra.forma']);
    assert.ok(known.taken('Areas/RA.forma'), 'a name known to the plugin that differs in case is taken');
    assert.ok(!known.taken('Areas/RB.forma'));
    await assert.rejects(known.create('Areas/RA.forma', mapBytes('new')), /there already/);
  }
  // A write that leaves no map behind is removed again (its Nodes would be in two files).
  {
    const v = vault(true);
    await assert.rejects(filesOf(v).create('RA.forma', mapBytes('RA')), /could not write RA/);
    assert.deepEqual(v.trashed, ['RA.forma'], 'the half written file went to the trash');
    assert.equal(v.map.size, 0);
  }
  // The trash: a vault that cannot trash says so, and the file stays.
  {
    const v = vault();
    v.map.set('RA.forma', mapBytes('RA'));
    told.length = 0;
    await filesOf(v, [], { trash: undefined }).discard('RA.forma');
    assert.ok(v.map.has('RA.forma'));
    assert.match(told[0], /RA is not needed any more/);
    await filesOf(v).discard('RA.forma');
    assert.ok(!v.map.has('RA.forma'));
  }
  // Putting Nodes into another file, reading them, taking them out again: through its store, which saves the file.
  {
    const v = vault();
    v.map.set('Other.forma', mapBytes('Other'));
    const f = filesOf(v);
    const b = { topics: [{ id: 'n1', title: 'N1' }], relationships: [] };
    assert.equal(await f.putInto('Other.forma', b), 'added');
    assert.ok(readMap(v.map.get('Other.forma')!).sheets[0].rootTopic.children!.attached!.some((t) => t.id === 'n1'), 'written');
    assert.equal(await f.putInto('Other.forma', b), 'there', 'twice is once');
    assert.ok(await f.sameThere('Other.forma', b));
    // A frame from XMind gets the ids of its Nodes in the other file: still the same branch.
    // So is one whose Nodes an older Forma deleted.
    const framed = { topics: [{ id: 'n2', title: 'P', boundaries: [{ id: 'f', range: '(0,0)', title: 'F' }, { id: 'g', range: '(4,4)', title: 'G', formaIds: ['zz'] }], children: { attached: [{ id: 'n3', title: 'x' }] } }], relationships: [] };
    assert.equal(await f.putInto('Other.forma', structuredClone(framed)), 'added');
    assert.ok(await f.sameThere('Other.forma', framed));
    assert.ok(!(await f.sameThere('Other.forma', { topics: [{ id: 'n1', title: 'changed' }], relationships: [] })));
    assert.deepEqual((await f.readFrom('Other.forma', ['n1']))?.topics.map((t) => t.id), ['n1']);
    assert.ok(await f.takeFrom('Other.forma', ['n1']));
    assert.ok(!readMap(v.map.get('Other.forma')!).sheets[0].rootTopic.children!.attached!.some((t) => t.id === 'n1'), 'taken out again');
    assert.equal(await f.putInto('Missing.forma', b), 'failed');
    assert.equal(await f.takeFrom('Missing.forma', ['n1']), false);
  }
  // A change made in another file is no undo step there: its undo starts again.
  {
    const v = vault();
    v.map.set('Other.forma', mapBytes('Other'));
    const stores = new MapStores(v.files, () => {});
    const store = await stores.open('Other.forma');
    assert.ok(store.edit((doc) => { doc.sheets[0].rootTopic.title = 'typed'; return true; }));
    assert.ok(store.history.canUndo, 'a typed change can be undone');
    assert.ok(editOther(store, (doc) => { doc.sheets[0].rootTopic.title = 'moved'; return true; }));
    assert.ok(!store.history.canUndo, 'the move cleared the undo');
    assert.ok(!editOther(store, () => false), 'nothing changed: said so');
    stores.release(store);
  }
  console.log('door files ok');
})();
