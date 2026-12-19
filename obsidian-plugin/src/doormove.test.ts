// A branch to its own Forma file and back (src/doormove.ts, mapview/doors.ts; design docs/design/map-levels.md, LV3).
// Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawSheet, RawTopic, XmindDoc } from './xmind';
import { attached, detachedOf, findTopic } from './xmind';
import { DOOR_KEY, doorOf } from './door';
import { addBranches, branchesOf, bringIn, canMoveOut, fileWith, isEmptyFile, sharedIds, takeBranches, takeByIds } from './doormove';
import { KANBAN_KEY } from './board/display';
import { newForma, readMap, writeMap } from './forma';
import { FormaIndex } from './note/linkindex';
import { MapStores } from './store/registry';
import type { Files } from './core/files';
import { Doors, DoorsDeps } from './mapview/doors';
import { DoorFiles } from './store/doorfiles';
import type { BranchItem } from './branchpick';

const academic = (): RawSheet => ({
  id: 'sheet', title: 'Sheet',
  rootTopic: {
    id: 'root', title: 'Academic',
    children: {
      attached: [
        {
          id: 'ra', title: 'RA', notes: { plain: { content: 'my RA note' } }, formaTask: { status: 'wip' },
          children: { attached: [
            { id: 'j', title: 'Dr J', formaTask: { sprint: 's1' }, children: { attached: [{ id: 'j1', title: 'Paper' }] } },
            { id: 'y', title: 'Dr Y' },
          ] },
        },
        { id: 'pub', title: 'Publication', children: { attached: [{ id: 'p1', title: 'Paper 1' }] } },
        { id: 'kb', title: 'Board', formaKanban: { open: true }, children: { attached: [{ id: 'lane', title: 'Lane', children: { attached: [{ id: 'card', title: 'Card' }] } }] } },
      ],
      detached: [{ id: 'note', title: 'A note', position: { x: 0, y: 300 }, notes: { plain: { content: 'A note' } }, formaNote: true }],
    },
  },
  relationships: [{ id: 'r1', end1Id: 'j', end2Id: 'y' }, { id: 'r2', end1Id: 'j', end2Id: 'p1' }],
  formaSprints: [{ id: 's1', name: 'Week 51', start: '2026-12-14', end: '2026-12-20' }],
});
const text = (v: unknown): string => JSON.stringify(v);

// Which Nodes can go to a file of their own.
{
  const root = academic().rootTopic;
  assert.equal(canMoveOut(root, 'ra'), true, 'a Node with branches');
  assert.equal(canMoveOut(root, 'root'), false, 'not the central Node');
  assert.equal(canMoveOut(root, 'y'), false, 'nothing to move');
  assert.equal(canMoveOut(root, 'kb'), false, 'a board keeps its lanes');
  assert.equal(canMoveOut(root, 'lane'), false, 'a lane stays with its board');
  // A board that was closed (Back to note, Turn into Mind Map) keeps its settings but is no board now.
  findTopic(root, 'kb')![KANBAN_KEY] = { grouping: 'all' };
  assert.equal(canMoveOut(root, 'kb'), true, 'a closed board with leftover settings is a plain Node');
  assert.equal(canMoveOut(root, 'lane'), true, 'and so is a Node under it');
  findTopic(root, 'kb')![KANBAN_KEY] = { open: true };
  findTopic(root, 'pub')![DOOR_KEY] = { file: 'Pub.forma', id: 'x' };
  assert.equal(canMoveOut(root, 'pub'), false, 'a door already');
  assert.equal(canMoveOut(root, 'nope'), false);
}
{
  // XMind summaries and boundaries span children by position: such a Node does not move.
  const sheet = academic();
  findTopic(sheet.rootTopic, 'ra')!.summaries = [{ id: 's', range: '(0,1)', topicId: 'sum' }];
  assert.equal(canMoveOut(sheet.rootTopic, 'ra'), false, 'not with a summary');
  const b = academic();
  findTopic(b.rootTopic, 'ra')!.boundaries = [{ id: 'b', range: 'master' }];
  assert.equal(canMoveOut(b.rootTopic, 'ra'), false, 'not with a boundary');
}
console.log('ok - which Nodes can move to their own file');

// Out and back: the branches (with their ids, tasks and the relationship inside them) go to the new file; the Node
// stays with its own id, note and task; bringing them back gives the same map, byte for byte.
{
  const sheet = academic();
  const before = text(sheet);
  const parts = branchesOf(sheet, 'ra')!;
  assert.deepEqual(parts.topics.map((t) => t.id), ['j', 'y']);
  assert.deepEqual(parts.relationships.map((r) => r.id), ['r1'], 'only the relationship with both ends inside');
  const file = fileWith(readMap(newForma()), 'RA', parts);
  const fr = file.sheets[0].rootTopic;
  assert.equal(fr.title, 'RA');
  assert.notEqual(fr.id, 'ra', 'the new central Node has an id of its own (the door keeps the Node\'s)');
  assert.deepEqual(attached(fr).map((t) => t.id), ['j', 'y'], 'the moved Nodes keep their ids (links find them there)');
  assert.deepEqual((findTopic(fr, 'j') as RawTopic).formaTask, { sprint: 's1' }, 'a Sprint card keeps its pin');
  assert.deepEqual(file.sheets[0].relationships, [{ id: 'r1', end1Id: 'j', end2Id: 'y' }]);
  // The file reads back as written.
  const bytes = writeMap(file, 'forma');
  assert.equal(text(readMap(bytes).sheets), text(file.sheets));

  const taken = takeBranches(sheet, 'ra')!;
  assert.equal(text(taken), text(parts));
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  assert.deepEqual(attached(ra), []);
  assert.equal((ra.notes as { plain: { content: string } }).plain.content, 'my RA note', 'the Node keeps its note');
  assert.deepEqual(ra.formaTask, { status: 'wip' }, 'and its task');
  assert.deepEqual((sheet.relationships as unknown[]).map((r) => (r as { id: string }).id), ['r2'], 'a relationship to outside stays');
  ra[DOOR_KEY] = { file: 'RA.forma', id: fr.id, seen: 'RA' };
  assert.equal(findTopic(sheet.rootTopic, 'j'), null, 'not in two places');

  assert.equal(bringIn(sheet, 'ra', readMap(bytes).sheets[0]), true);
  assert.equal(doorOf(ra), null, 'a plain Node again');
  // The relationship that went comes back at the end of the list: here that is where it was not, so compare it apart.
  const rels = sheet.relationships as { id: string }[];
  assert.deepEqual(rels.map((r) => r.id), ['r2', 'r1']);
  sheet.relationships = [rels[1], rels[0]];
  assert.equal(text(sheet), before, 'out and back: the same map');
  assert.equal(bringIn(sheet, 'ra', readMap(bytes).sheets[0]), false, 'only a door can be brought back');
}
{
  // Without relationships the round trip is byte for byte as it is.
  const sheet = academic();
  delete sheet.relationships;
  const before = writeMap({ sheets: [sheet], entries: {} }, 'forma');
  const file = fileWith(readMap(newForma()), 'RA', branchesOf(sheet, 'ra')!);
  takeBranches(sheet, 'ra');
  findTopic(sheet.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: file.sheets[0].rootTopic.id };
  bringIn(sheet, 'ra', readMap(writeMap(file, 'forma')).sheets[0]);
  assert.deepEqual([...writeMap({ sheets: [sheet], entries: {} }, 'forma')], [...before], 'the same bytes');
}
console.log('ok - out and back gives the same map');

// Bringing back a file that grew there: floating things float here, its Sprints come once, a note on its central
// Node goes to a Node with none; what both have is found first.
{
  const sheet = academic();
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  takeBranches(sheet, 'ra');
  delete ra.notes;
  ra[DOOR_KEY] = { file: 'RA.forma', id: 'raRoot' };
  const file: RawSheet = {
    id: 's2', rootTopic: {
      id: 'raRoot', title: 'RA', notes: { plain: { content: 'from the file' } },
      children: { attached: [{ id: 'j', title: 'Dr J' }, { id: 'z', title: 'Dr Z' }], detached: [{ id: 'idea', title: 'Idea', position: { x: 5, y: 6 } }] },
    },
    formaSprints: [{ id: 's1', name: 'Week 51', start: '2026-12-14', end: '2026-12-20' }, { id: 's2', name: 'Week 52', start: '2026-12-21', end: '2026-12-27' }],
  };
  assert.deepEqual(sharedIds(sheet, file), []);
  assert.equal(bringIn(sheet, 'ra', file), true);
  assert.deepEqual(attached(ra).map((t) => t.id), ['j', 'z']);
  assert.deepEqual(detachedOf(sheet.rootTopic).map((t) => [t.id, t.position]), [['note', { x: 0, y: 300 }], ['idea', { x: 5, y: 6 }]]);
  assert.deepEqual((sheet.formaSprints as { id: string }[]).map((s) => s.id), ['s1', 's2'], 'a Sprint this map has is not added twice');
  assert.equal((ra.notes as { plain: { content: string } }).plain.content, 'from the file');
  const again = academic();
  assert.deepEqual(sharedIds(again, { id: 'x', rootTopic: { id: 'r', children: { attached: [{ id: 'y', title: 'Dr Y' }] } } }), ['y'], 'Nodes it has already');
}
{
  // A relationship to the file's central Node does not come (that Node does not come, its id would point at nothing).
  const here = academic();
  delete here.relationships;
  const parts = takeBranches(here, 'ra')!;
  const file = fileWith(readMap(newForma()), 'RA', parts);
  const fileRoot = file.sheets[0].rootTopic.id;
  file.sheets[0].relationships = [{ id: 'in', end1Id: 'j', end2Id: 'y' }, { id: 'toRoot', end1Id: fileRoot, end2Id: 'j' }];
  findTopic(here.rootTopic, 'ra')!.formaDoor = { file: 'RA.forma', id: fileRoot };
  bringIn(here, 'ra', file.sheets[0]);
  assert.deepEqual((here.relationships as { id: string }[]).map((r) => r.id), ['in']);
}
console.log('ok - bringing back what grew in the file');

// A door made to a file that exists: the Node's branches go to the end of that file; an undo takes them out by id.
{
  const target: RawSheet = { id: 't', rootTopic: { id: 'raRoot', title: 'RA', children: { attached: [{ id: 'old', title: 'Dr Old' }] } } };
  const sheet = academic();
  addBranches(target, branchesOf(sheet, 'ra')!);
  assert.deepEqual(attached(target.rootTopic).map((t) => t.id), ['old', 'j', 'y']);
  assert.deepEqual((target.relationships as { id: string }[]).map((r) => r.id), ['r1']);
  // Moved deeper there meanwhile: still found by its id.
  const y = attached(target.rootTopic).pop()!;
  attached(target.rootTopic)[0].children = { attached: [y] };
  const back = takeByIds(target, ['j', 'y', 'gone']);
  assert.deepEqual(back.topics.map((t) => t.id), ['j', 'y'], 'in the order asked, wherever they are; one gone is left out');
  assert.deepEqual(back.relationships.map((r) => r.id), ['r1']);
  assert.deepEqual(target.relationships, []);
  assert.deepEqual(attached(target.rootTopic).map((t) => [t.id, attached(t).length]), [['old', 0]]);
  assert.equal(isEmptyFile(target), false);
  takeByIds(target, ['old']);
  assert.equal(isEmptyFile(target), true);
}
console.log('ok - into a file that exists, and out again');

// ------------------------------------------------------------ the whole thing with files

/** An in-memory vault: the files, as both the index and the stores read them. */
function memoryVault(): { map: Map<string, { bytes: Uint8Array; mtime: number }>; files: Files; trashed: string[] } {
  const map = new Map<string, { bytes: Uint8Array; mtime: number }>();
  let clock = 1;
  const trashed: string[] = [];
  const files: Files = {
    exists: async (p) => map.has(p),
    read: async () => '',
    write: async () => {},
    mkdir: async () => {},
    readBytes: async (p) => { const f = map.get(p); if (!f) throw new Error(`no ${p}`); return f.bytes; },
    writeBytes: async (p, b) => { map.set(p, { bytes: b, mtime: ++clock }); },
    modified: async (p) => map.get(p)?.mtime ?? null,
    list: async () => [...map.keys()],
    trash: async (p) => { map.delete(p); trashed.push(p); },
  };
  return { map, files, trashed };
}

const sheetOf = (bytes: Uint8Array | undefined): RawSheet | null => (bytes ? readMap(bytes).sheets[0] : null);
const kids = (t: RawTopic | null | undefined): string[] => attached(t ?? { id: '' }).map((k) => k.id);

/** A map open in a tab, with its own undo (as ViewHost and MapStore keep it), and the Doors of that tab. */
function harness(vault: ReturnType<typeof memoryVault>, here: string) {
  const { map, files } = vault;
  const stores = new MapStores(files, () => {});
  // Paths that say "free" once though a file is there (made by someone else right after the name was picked).
  // ([n] more looks, by the file list or by exists, do not see it.)
  const racy = new Map<string, number>();
  const unseen = (p: string): boolean => { const n = racy.get(p) ?? 0; if (n <= 0) return false; racy.set(p, n - 1); return true; };
  const index = new FormaIndex({ files: () => [...map].filter(([p]) => !unseen(p)).map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })), read: async (p) => map.get(p)!.bytes });
  const doc: XmindDoc = readMap(map.get(here)!.bytes);
  const undo: string[] = [];
  const log: string[] = [];
  const state = { readOnly: false, restarts: 0, failNextSave: false, failures: 0, picker: null as { items: BranchItem[]; onPick: (i: BranchItem) => void } | null };
  const deps: DoorsDeps = {
    doc: () => doc, path: () => here, index: () => index,
    exists: (p) => !unseen(p) && map.has(p),
    open: () => {}, render: () => {}, drawnDoors: () => [],
    derive: (edit) => edit() !== null,
    change: (edit) => { const before = text(doc.sheets); const r = edit(); if (r === null || text(doc.sheets) === before) return false; undo.push(before); return true; },
    notice: (m) => log.push(m), pick: (items, onPick) => { state.picker = { items, onPick }; },
    files: new DoorFiles({ files, stores, exists: (p) => !unseen(p) && map.has(p), known: () => index.knownFiles().map((f) => f.path), notice: (m) => log.push(m) }),
    stores,
    saves: () => ({ get failures() { return state.failures; }, readOnly: state.readOnly, idle: async () => { if (state.failNextSave) { state.failNextSave = false; state.failures++; } } }),
    restartUndo: () => { undo.length = 0; state.restarts++; },
  };
  const doors = new Doors(deps);
  doors.loaded(here);
  const root = (): RawTopic => doc.sheets[0].rootTopic;
  const pick = async (id: string, file: string): Promise<void> => {
    state.picker = null;
    await doors.make(id);
    const p = state.picker as unknown as { items: BranchItem[]; onPick: (i: BranchItem) => void };
    p.onPick(p.items.find((i) => i.id === file)!);
    await doors.idle();
  };
  return { doc, doors, stores, index, undo, log, state, racy, root, pick, last: (): string => log[log.length - 1] };
}

const withFile = (id: string, title: string, kidsOf: RawTopic[]): Uint8Array => {
  const f = readMap(newForma());
  f.sheets[0].rootTopic.id = id;
  f.sheets[0].rootTopic.title = title;
  f.sheets[0].rootTopic.children = { attached: kidsOf };
  return writeMap(f, 'forma');
};

void (async () => {
  const vault = memoryVault();
  const { map, trashed } = vault;
  const start = academic();
  delete start.relationships; // (their order after a round trip is checked above)
  const here = 'Areas/Academic.forma';
  map.set(here, { bytes: writeMap({ sheets: [start], entries: {} }, 'forma'), mtime: 1 });
  map.set('Areas/RA.forma', { bytes: new Uint8Array([1]), mtime: 1 }); // the name is taken: the new file is "RA 1"
  const h = harness(vault, here);
  const { doc, doors, stores, index, undo, root } = h;
  const ra = (): RawTopic => findTopic(root(), 'ra')!;
  const original = text(doc.sheets);

  // An edit before the move is an undo step until the move.
  undo.push('an earlier edit');

  // Move to its own file: written first, then the branches leave this map and the Node is a door. No undo step: the
  // map's undo starts again, and the notice names Bring back.
  await doors.moveOut('ra');
  const door = doorOf(ra());
  assert.equal(door?.file, 'Areas/RA 1.forma', 'beside this file, named after the Node');
  const out = sheetOf(map.get('Areas/RA 1.forma')?.bytes)!;
  assert.equal(out.rootTopic.title, 'RA');
  assert.equal(out.rootTopic.id, door!.id, 'the door leads to the new central Node');
  assert.deepEqual(kids(out.rootTopic), ['j', 'y']);
  assert.deepEqual(kids(ra()), [], 'nothing left here');
  assert.equal(findTopic(root(), 'j'), null, 'not in two files');
  assert.deepEqual(undo, [], 'no undo step: the undo starts again here');
  assert.equal(h.state.restarts, 1);
  assert.ok(h.last().includes('1 Sprint card went too'), h.last());
  assert.ok(h.last().includes('Bring back into this map undoes it'), h.last());
  // Links to a moved Node find it in the new file (8b: by its id).
  await index.readAll();
  assert.equal((await index.find('j1', here))?.path, 'Areas/RA 1.forma');

  // Bring back: the map as it was, the file in the trash, the undo starts again.
  await doors.bringBack('ra');
  assert.equal(text(doc.sheets), original, 'out and back: the same map');
  assert.equal(map.has('Areas/RA 1.forma'), false);
  assert.deepEqual(trashed, ['Areas/RA 1.forma']);
  assert.deepEqual(undo, []);
  assert.equal(h.state.restarts, 2);

  // Changed in the other file, then brought back: the newer branch comes here.
  await doors.moveOut('ra');
  const made = doorOf(ra())!.file;
  const store = await stores.open(made);
  store.edit((d) => { findTopic(d.sheets[0].rootTopic, 'y')!.title = 'Dr Y (new)'; return true; });
  await store.idle();
  stores.release(store);
  await doors.bringBack('ra');
  assert.equal(findTopic(root(), 'y')?.title, 'Dr Y (new)', 'what was changed there comes here');
  assert.equal(map.has(made), false);

  // A door made to a file that has Nodes of its own: the Node's branches go to its end (that file's undo is cleared);
  // Bring back brings the whole file under the Node.
  map.set('Pubs.forma', { bytes: withFile('exRoot', 'Publications', [{ id: 'old', title: 'Old paper' }]), mtime: 100 });
  await h.pick('pub', 'Pubs.forma');
  assert.deepEqual(doorOf(findTopic(root(), 'pub')), { file: 'Pubs.forma', id: 'exRoot', seen: 'Publications' });
  assert.deepEqual(kids(findTopic(root(), 'pub')), [], 'its branches left this map');
  assert.deepEqual(kids(sheetOf(map.get('Pubs.forma')?.bytes)?.rootTopic), ['old', 'p1'], 'they are at the end of that file');
  assert.deepEqual(undo, [], 'no undo step');
  assert.ok(!h.last().includes('Bring back'), `Bring back would bring the whole file: not offered (${h.last()})`);
  const pubs = await stores.open('Pubs.forma');
  assert.equal(pubs.history.canUndo, false, 'no undo step in the other file');
  stores.release(pubs);

  // Moved, then the new file renamed: Bring back finds it by its central Node.
  await doors.bringBack('pub');
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['old', 'p1']);
  assert.equal(map.has('Pubs.forma'), false);
  await doors.moveOut('pub');
  const was = doorOf(findTopic(root(), 'pub'))!.file;
  map.set('Moved/Pub.forma', map.get(was)!);
  map.delete(was);
  await doors.bringBack('pub');
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['old', 'p1']);
  assert.equal(map.has('Moved/Pub.forma'), false, 'the renamed file went to the trash');

  // Bring back is refused while the file is open in a tab (that tab would go on saving it).
  await doors.moveOut('pub');
  const open = doorOf(findTopic(root(), 'pub'))!.file;
  const shown = await stores.open(open);
  const view = { settle: () => {}, changed: () => {}, typing: false };
  shown.attach(view);
  await doors.bringBack('pub');
  assert.ok(doorOf(findTopic(root(), 'pub')), 'still a door');
  assert.ok(h.last().includes('is open in a tab'), h.last());
  stores.release(shown, view);

  // Remove door: the file keeps the branches. Two doors in this map to one file: bringing one back is refused.
  doors.remove('pub');
  assert.deepEqual(kids(sheetOf(map.get(open)?.bytes)?.rootTopic), ['old', 'p1'], 'the file keeps them');
  const twinRoot = sheetOf(map.get(open)!.bytes)!.rootTopic.id;
  findTopic(root(), 'pub')![DOOR_KEY] = { file: open, id: twinRoot };
  findTopic(root(), 'y')![DOOR_KEY] = { file: open, id: twinRoot };
  await doors.bringBack('pub');
  assert.ok(doorOf(findTopic(root(), 'pub')), 'still a door');
  assert.ok(h.last().includes('another door in this map'), h.last());
  assert.ok(map.has(open));
  console.log('ok - moving to a file and back');
})().catch((e) => { console.error(e); process.exitCode = 1; });

// Edge cases: a name taken while the file is written or differing only in case, a read-only copy on either side, a
// half-written file, a file that has the Nodes already.
void (async () => {
  const vault = memoryVault();
  const { map, files } = vault;
  const start = academic();
  delete start.relationships;
  const here = 'Areas/Academic.forma';
  map.set(here, { bytes: writeMap({ sheets: [start], entries: {} }, 'forma'), mtime: 1 });
  const broken = new Set<string>();
  const write = files.writeBytes;
  const h = harness(vault, here);
  const { doors, root } = h;

  // A file made at the picked name before it is written: it is not written over nor trashed, and nothing moves.
  const theirs = new Uint8Array([7, 7]);
  map.set('Areas/RA.forma', { bytes: theirs, mtime: 2 });
  h.racy.set('Areas/RA.forma', 2); // the name is picked (exists, then the file list), then the file is there
  await doors.moveOut('ra');
  assert.equal(map.get('Areas/RA.forma')?.bytes, theirs, 'the other file is untouched');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y'], 'nothing left this map');
  assert.equal(doorOf(findTopic(root(), 'ra')), null);
  assert.ok(h.last().includes('nothing was moved'), h.last());
  map.delete('Areas/RA.forma');

  // A name taken by a file that differs only in case is taken (Windows and macOS disks ignore case).
  map.set('Areas/ra.forma', { bytes: theirs, mtime: 3 });
  await doors.moveOut('ra');
  assert.equal(doorOf(findTopic(root(), 'ra'))?.file, 'Areas/RA 1.forma');
  await doors.bringBack('ra');
  assert.equal(map.get('Areas/ra.forma')?.bytes, theirs);
  map.delete('Areas/ra.forma');

  // Nothing moves out of a read-only copy (what it gives up would stay in it on disk).
  h.state.readOnly = true;
  const files0 = [...map.keys()].join();
  await doors.moveOut('ra');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  assert.equal([...map.keys()].join(), files0, 'no file written');
  assert.ok(h.last().includes('read-only copy'), h.last());
  h.state.readOnly = false;

  // A write that makes the file and then fails leaves nothing behind.
  files.writeBytes = async (p, b) => { if (broken.has(p)) { await write(p, b.slice(0, 3)); throw new Error('short write'); } await write(p, b); };
  broken.add('Areas/RA.forma');
  await doors.moveOut('ra');
  assert.equal(map.has('Areas/RA.forma'), false, 'the half-written file went to the trash');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  broken.clear();

  // A door to a read-only conflict copy takes no branches into it (it would never save them).
  const copy = 'Areas/Old.sync-conflict-20261215-131300-ABCDEFG.forma';
  map.set(copy, { bytes: withFile('oldRoot', 'Old', []), mtime: 60 });
  const copyBytes = map.get(copy)!.bytes;
  await h.pick('ra', copy);
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y'], 'the branches stay here');
  assert.equal(doorOf(findTopic(root(), 'ra')), null);
  assert.equal(map.get(copy)!.bytes, copyBytes);
  assert.ok(h.last().includes('read-only copy'), h.last());
  map.delete(copy);

  // A door to a file that has these Nodes already: other versions there, refused; the same there, the copies here go.
  map.set('Diff.forma', { bytes: withFile('diffRoot', 'Diff', [{ id: 'p1', title: 'Paper 1 (theirs)' }]), mtime: 50 });
  const before = map.get('Diff.forma')!.bytes;
  await h.pick('pub', 'Diff.forma');
  assert.equal(doorOf(findTopic(root(), 'pub')), null, 'no door');
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['p1']);
  assert.equal(map.get('Diff.forma')!.bytes, before, 'that file is untouched');
  assert.ok(h.last().includes('other versions'), h.last());
  map.set('Same.forma', { bytes: withFile('sameRoot', 'Same', [{ id: 'p1', title: 'Paper 1' }]), mtime: 50 });
  await h.pick('pub', 'Same.forma');
  assert.equal(doorOf(findTopic(root(), 'pub'))?.file, 'Same.forma', 'a door');
  assert.deepEqual(kids(findTopic(root(), 'pub')), [], 'the copies here went');
  assert.deepEqual(kids(sheetOf(map.get('Same.forma')?.bytes)?.rootTopic), ['p1'], 'once in that file');
  assert.deepEqual(h.undo, [], 'no undo step');

  // A file that comes at the name while it is written (the write throws) is not trashed: only a half-written one is.
  const synced = withFile('syncedRoot', 'Synced', []);
  files.writeBytes = async (p, b) => { if (p === 'Areas/RA.forma') { map.set(p, { bytes: synced, mtime: 70 }); throw new Error('File already exists'); } await write(p, b); };
  await doors.moveOut('ra');
  assert.equal(map.get('Areas/RA.forma')?.bytes, synced, 'the other file stays');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  files.writeBytes = write;
  map.delete('Areas/RA.forma');

  // This map not saved after a move: the message says its file still has the branches.
  h.state.failNextSave = true;
  await doors.moveOut('ra');
  assert.ok(h.last().includes('could not be saved'), h.last());
  await doors.bringBack('ra');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);

  // Bring back refuses a read-only copy and a file with more than one sheet (nothing goes to the trash).
  const copy2 = 'Areas/Y.sync-conflict-20261215-131300-ABCDEFG.forma';
  map.set(copy2, { bytes: withFile('yRoot', 'Y', [{ id: 'y1', title: 'Y1' }]), mtime: 80 });
  await h.pick('y', copy2);
  assert.equal(doorOf(findTopic(root(), 'y'))?.file, copy2, 'a childless Node is a door to it');
  await doors.bringBack('y');
  assert.ok(h.last().includes('read-only copy'), h.last());
  assert.ok(map.has(copy2));
  doors.remove('y');
  const two = readMap(withFile('twoRoot', 'Two', [{ id: 't1', title: 'T1' }]));
  two.sheets.push({ ...two.sheets[0], id: 'sheet2', rootTopic: { id: 'other', title: 'Other' } });
  map.set('Two.forma', { bytes: writeMap(two, 'forma'), mtime: 90 });
  await h.pick('y', 'Two.forma');
  await doors.bringBack('y');
  assert.ok(h.last().includes('more than one sheet'), h.last());
  assert.ok(map.has('Two.forma'));
  assert.deepEqual(kids(findTopic(root(), 'y')), []);
  doors.remove('y');

  // Bring back refuses a file that has a door to this map (this map would have a door to itself).
  map.set('Up.forma', { bytes: withFile('upRoot', 'Up', [{ id: 'u1', title: 'Up again', formaDoor: { file: here, id: root().id } }]), mtime: 95 });
  await h.pick('y', 'Up.forma');
  await doors.bringBack('y');
  assert.ok(h.last().includes('has a door to this map'), h.last());
  assert.ok(map.has('Up.forma'));
  assert.equal(findTopic(root(), 'u1'), null);
  doors.remove('y');

  // This map not saved after making a door that took branches: the message says so.
  map.set('Pubs2.forma', { bytes: withFile('pubs2Root', 'Pubs2', []), mtime: 96 });
  h.state.failNextSave = true;
  await h.pick('ra', 'Pubs2.forma');
  assert.ok(h.last().includes('could not be saved'), h.last());
  console.log('ok - edge cases of moving to a file');
})().catch((e) => { console.error(e); process.exitCode = 1; });
