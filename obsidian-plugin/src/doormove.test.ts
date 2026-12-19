// A branch to its own Forma file and back (src/doormove.ts, mapview/doors.ts; design docs/design/map-levels.md, LV3).
// Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawSheet, RawTopic, XmindDoc } from './xmind';
import { attached, detachedOf, findTopic } from './xmind';
import { DOOR_KEY, doorOf } from './door';
import { addBranches, branchesOf, bringIn, canMoveOut, fileWith, isEmptyFile, sharedIds, takeBranches, takeByIds } from './doormove';
import { newForma, readMap, writeMap } from './forma';
import { FormaIndex } from './note/linkindex';
import { MapStores } from './store/registry';
import type { Files } from './core/files';
import { Doors, DoorsDeps } from './mapview/doors';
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
        { id: 'kb', title: 'Board', formaKanban: {}, children: { attached: [{ id: 'lane', title: 'Lane', children: { attached: [{ id: 'card', title: 'Card' }] } }] } },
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
  findTopic(root, 'pub')![DOOR_KEY] = { file: 'Pub.forma', id: 'x' };
  assert.equal(canMoveOut(root, 'pub'), false, 'a door already');
  assert.equal(canMoveOut(root, 'nope'), false);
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

void (async () => {
  const { map, files, trashed } = memoryVault();
  const start = academic();
  delete start.relationships; // (their order after a round trip is checked above)
  map.set('Areas/Academic.forma', { bytes: writeMap({ sheets: [start], entries: {} }, 'forma'), mtime: 1 });
  map.set('Areas/RA.forma', { bytes: new Uint8Array([1]), mtime: 1 }); // the name is taken: the new file is "RA 1"
  const stores = new MapStores(files, () => {});
  const index = new FormaIndex({ files: () => [...map].map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })), read: async (p) => map.get(p)!.bytes });
  const doc: XmindDoc = readMap(map.get('Areas/Academic.forma')!.bytes);
  const here = 'Areas/Academic.forma';
  // This map's undo: the sheets before each change (an undo puts them back, a redo the ones after).
  const undo: string[] = [], redo: string[] = [];
  const log: string[] = [];
  let picker: { items: BranchItem[]; onPick: (i: BranchItem) => void } | null = null;
  const deps: DoorsDeps = {
    doc: () => doc, path: () => here, index: () => index, exists: (p) => map.has(p),
    open: () => {}, render: () => {}, drawnDoors: () => [],
    change: (edit) => { const before = text(doc.sheets); const r = edit(); if (r === null || text(doc.sheets) === before) return false; undo.push(before); redo.length = 0; return true; },
    notice: (m) => log.push(m), pick: (items, onPick) => { picker = { items, onPick }; },
    files, stores, saves: () => ({ failures: 0, idle: async () => {} }),
  };
  const doors = new Doors(deps);
  doors.loaded(here);
  const step = async (back: boolean): Promise<void> => {
    const from = back ? undo : redo, to = back ? redo : undo;
    to.push(text(doc.sheets));
    doc.sheets = JSON.parse(from.pop()!) as RawSheet[];
    doors.check();
    await doors.idle();
  };
  const root = (): RawTopic => doc.sheets[0].rootTopic;
  const original = text(doc.sheets);

  // Move to its own file: written first, then the branches leave this map and the Node is a door.
  await doors.moveOut('ra');
  const ra = (): RawTopic => findTopic(root(), 'ra')!;
  const door = doorOf(ra());
  assert.equal(door?.file, 'Areas/RA 1.forma', 'beside this file, named after the Node');
  const out = sheetOf(map.get('Areas/RA 1.forma')?.bytes)!;
  assert.equal(out.rootTopic.title, 'RA');
  assert.equal(out.rootTopic.id, door!.id, 'the door leads to the new central Node');
  assert.deepEqual(kids(out.rootTopic), ['j', 'y']);
  assert.deepEqual(kids(ra()), [], 'nothing left here');
  assert.equal(findTopic(root(), 'j'), null, 'not in two files');
  assert.ok(log.some((l) => l.includes('1 Sprint card went too')), `the notice names the Sprint card (${log.join(' | ')})`);
  // Links to a moved Node find it in the new file (8b: by its id).
  await index.readAll();
  assert.equal((await index.find('j1', here))?.path, 'Areas/RA 1.forma');

  // Undo: the branches are back here, and the file made for them goes to the trash.
  await step(true);
  assert.equal(text(doc.sheets), original, 'undo: the map as it was');
  assert.equal(map.has('Areas/RA 1.forma'), false);
  assert.deepEqual(trashed, ['Areas/RA 1.forma']);
  // Redo: out again, and the file is there again with the same central Node.
  await step(false);
  assert.equal(doorOf(ra())?.file, 'Areas/RA 1.forma');
  assert.equal(text(sheetOf(map.get('Areas/RA 1.forma')?.bytes)), text(out), 'the same file again');

  // Changed in the other file, then undone here: the newer branch comes here (nothing lost), the file goes.
  const store = await stores.open('Areas/RA 1.forma');
  store.edit((d) => { findTopic(d.sheets[0].rootTopic, 'y')!.title = 'Dr Y (new)'; return true; });
  await store.idle();
  stores.release(store);
  await step(true);
  assert.equal(findTopic(root(), 'y')?.title, 'Dr Y (new)', 'what was changed there comes here');
  assert.equal(map.has('Areas/RA 1.forma'), false);
  assert.equal(findTopic(root(), 'j1')?.title, 'Paper');

  // Bring back: out again, then back; the file goes to the trash and the map is as it was (here: the newer title).
  const now = text(doc.sheets);
  await doors.moveOut('ra');
  const made = doorOf(ra())!.file;
  await doors.bringBack('ra');
  assert.equal(text(doc.sheets), now, 'out and back: the same map');
  assert.equal(map.has(made), false, 'the file went to the trash');
  // Undo of the bring-back: the door again, and its file as it was; redo: back again.
  await step(true);
  assert.equal(doorOf(ra())?.file, made);
  assert.deepEqual(kids(sheetOf(map.get(made)?.bytes)?.rootTopic), ['j', 'y']);
  await step(false);
  assert.equal(map.has(made), false);
  assert.equal(text(doc.sheets), now);

  // Undo past a bring-back: back to the door (its file again), then past the move (the branches here, the file gone).
  const beforeOut = text(doc.sheets);
  await doors.moveOut('ra');
  const f3 = doorOf(ra())!.file;
  await doors.bringBack('ra');
  await step(true);
  assert.ok(map.has(f3), 'undo of the bring-back: the file again');
  await step(true);
  assert.equal(text(doc.sheets), beforeOut, 'undo of the move: as before');
  assert.equal(map.has(f3), false, 'and the file is gone (not two copies)');
  // Redo the move after another file took its name: made again beside it, the door leads there.
  map.set(f3, { bytes: writeMap(readMap(newForma()), 'forma'), mtime: 200 });
  await step(false);
  const f4 = doorOf(ra())!.file;
  assert.notEqual(f4, f3, 'beside the other file');
  assert.deepEqual(kids(sheetOf(map.get(f4)?.bytes)?.rootTopic), ['j', 'y']);
  assert.deepEqual(kids(sheetOf(map.get(f3)?.bytes)?.rootTopic), [], 'the other file is untouched');
  map.delete(f3);
  await doors.bringBack('ra');
  assert.equal(doorOf(ra()), null);

  // Moved, the file grew there, brought back, then the bring-back undone: the file as it was, at its place, once.
  await doors.moveOut('ra');
  const f5 = doorOf(ra())!.file;
  const grow = await stores.open(f5);
  grow.edit((d) => { d.sheets[0].rootTopic.children!.detached = [{ id: 'idea', title: 'Idea', position: { x: 1, y: 2 } }]; return true; });
  await grow.idle();
  stores.release(grow);
  const grown = text(sheetOf(map.get(f5)!.bytes));
  await doors.bringBack('ra');
  assert.equal(map.has(f5), false);
  const fileList = (): string[] => [...map.keys()].sort();
  const before5 = fileList();
  await step(true);
  assert.equal(doorOf(ra())?.file, f5, 'the door leads to its file again');
  assert.equal(text(sheetOf(map.get(f5)?.bytes)), grown, 'as it was, the floating Node too');
  assert.deepEqual(fileList(), [...before5, f5].sort(), 'one file came back, no second copy');
  await step(false);
  assert.equal(map.has(f5), false);
  assert.ok(findTopic(root(), 'idea'), 'the floating Node is here');

  // Brought back, undone, then Remove door by hand: no redo of the bring-back, the file stays.
  await doors.moveOut('ra');
  const f6 = doorOf(ra())!.file;
  await doors.bringBack('ra');
  await step(true);
  assert.ok(map.has(f6));
  doors.remove('ra');
  await doors.idle();
  assert.ok(map.has(f6), 'a removed door does not send its file to the trash');
  // Put back as it was for what follows: a door again (undo of the remove), then brought back.
  await step(true);
  await doors.bringBack('ra');
  assert.equal(doorOf(ra()), null);

  // A door from another file too: bringing back is refused (that door would lead nowhere).
  await doors.moveOut('ra');
  const path2 = doorOf(ra())!.file;
  const other = readMap(newForma());
  other.sheets[0].rootTopic.children = { attached: [{ id: 'w', title: 'RA', [DOOR_KEY]: { file: path2, id: doorOf(ra())!.id } }] };
  map.set('Work.forma', { bytes: writeMap(other, 'forma'), mtime: 99 });
  await doors.bringBack('ra');
  assert.ok(doorOf(ra()), 'still a door');
  assert.ok(map.has(path2), 'the file stays');
  assert.ok(log[log.length - 1].includes('Work has a door to'), log[log.length - 1]);
  map.delete('Work.forma');
  await doors.bringBack('ra');
  assert.equal(doorOf(ra()), null);

  // A door made to a file that exists (the owner's RA case): the Node's own branches go to the end of that file first.
  const ex = readMap(newForma());
  ex.sheets[0].rootTopic.id = 'exRoot';
  ex.sheets[0].rootTopic.title = 'Publications';
  ex.sheets[0].rootTopic.children = { attached: [{ id: 'old', title: 'Old paper' }] };
  map.set('Pubs.forma', { bytes: writeMap(ex, 'forma'), mtime: 100 });
  await doors.make('pub');
  const p = picker as unknown as { items: BranchItem[]; onPick: (i: BranchItem) => void };
  p.onPick(p.items.find((i) => i.id === 'Pubs.forma')!);
  await doors.idle();
  assert.deepEqual(doorOf(findTopic(root(), 'pub')), { file: 'Pubs.forma', id: 'exRoot', seen: 'Publications' });
  assert.deepEqual(kids(findTopic(root(), 'pub')), [], 'its branches left this map');
  assert.deepEqual(kids(sheetOf(map.get('Pubs.forma')?.bytes)?.rootTopic), ['old', 'p1'], 'they are at the end of that file');
  // Undo: back here, and out of that file again (the file stays: it was there before).
  await step(true);
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['p1']);
  assert.deepEqual(kids(sheetOf(map.get('Pubs.forma')?.bytes)?.rootTopic), ['old']);
  assert.ok(map.has('Pubs.forma'));
  await step(false);
  assert.deepEqual(kids(sheetOf(map.get('Pubs.forma')?.bytes)?.rootTopic), ['old', 'p1'], 'redo: there again');
  // That file's own undo was cleared: an undo there cannot take the branches away again.
  const pubs = await stores.open('Pubs.forma');
  assert.equal(pubs.history.canUndo, false, 'no undo step in the other file');
  stores.release(pubs);

  // Undo, then that file is gone before the redo: the branches stay here (never in neither file).
  await step(true);
  map.delete('Pubs.forma');
  await step(false);
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['p1'], 'redo could not reach the file: the branches stay here');
  assert.equal(doorOf(findTopic(root(), 'pub')), null);

  // Moved, then the new file renamed (the door follows it): an undo takes the branches out of the file where it is now.
  await doors.moveOut('pub');
  const was = doorOf(findTopic(root(), 'pub'))!.file;
  map.set('Moved/Pub.forma', map.get(was)!);
  map.delete(was);
  findTopic(root(), 'pub')![DOOR_KEY] = { ...doorOf(findTopic(root(), 'pub'))!, file: 'Moved/Pub.forma' };
  doors.check();
  await step(true);
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['p1']);
  assert.equal(map.has('Moved/Pub.forma'), false, 'the renamed file gave them up (and, empty, went to the trash)');

  // Bring back is refused while the file is open in a tab (that tab would go on saving it).
  await doors.moveOut('pub');
  const open = doorOf(findTopic(root(), 'pub'))!.file;
  const shown = await stores.open(open);
  const view = { settle: () => {}, changed: () => {}, typing: false };
  shown.attach(view);
  await doors.bringBack('pub');
  assert.ok(doorOf(findTopic(root(), 'pub')), 'still a door');
  assert.ok(log[log.length - 1].includes('is open in a tab'), log[log.length - 1]);
  stores.release(shown, view);
  await doors.bringBack('pub');
  assert.equal(doorOf(findTopic(root(), 'pub')), null);
  assert.equal(map.has(open), false);

  // Remove door by hand (here in another tab of this map: no remove() in this tab): the file keeps the branches.
  await doors.moveOut('pub');
  const kept = doorOf(findTopic(root(), 'pub'))!.file;
  delete findTopic(root(), 'pub')![DOOR_KEY];
  doors.check();
  await doors.idle();
  assert.deepEqual(kids(sheetOf(map.get(kept)?.bytes)?.rootTopic), ['p1'], 'a removed door is no undo: the file keeps them');
  // Two doors in this map to one file: bringing one back is refused (the other would lead nowhere).
  const twinRoot = sheetOf(map.get(kept)!.bytes)!.rootTopic.id;
  findTopic(root(), 'pub')![DOOR_KEY] = { file: kept, id: twinRoot };
  findTopic(root(), 'y')![DOOR_KEY] = { file: kept, id: twinRoot };
  await doors.bringBack('pub');
  assert.ok(doorOf(findTopic(root(), 'pub')), 'still a door');
  assert.ok(log[log.length - 1].includes('another door in this map'), log[log.length - 1]);
  assert.ok(map.has(kept));

  // A door made to a file that has Nodes of its own, brought back, undone, then undone past the door: only what came
  // from here leaves that file; the file and its own Node stay; redo puts them there again.
  const ex2 = readMap(newForma());
  ex2.sheets[0].rootTopic.id = 'ex2Root';
  ex2.sheets[0].rootTopic.title = 'Ex2';
  ex2.sheets[0].rootTopic.children = { attached: [{ id: 'own', title: 'Its own' }] };
  map.set('Ex2.forma', { bytes: writeMap(ex2, 'forma'), mtime: 300 });
  picker = null;
  await doors.make('ra');
  const p2 = picker as unknown as { items: BranchItem[]; onPick: (i: BranchItem) => void };
  p2.onPick(p2.items.find((i) => i.id === 'Ex2.forma')!);
  await doors.idle();
  const raKids = kids(sheetOf(map.get('Ex2.forma')?.bytes)?.rootTopic);
  assert.equal(raKids[0], 'own');
  await doors.bringBack('ra');
  assert.equal(map.has('Ex2.forma'), false);
  await step(true);
  assert.deepEqual(kids(sheetOf(map.get('Ex2.forma')?.bytes)?.rootTopic), raKids, 'undo of the bring-back: the file again');
  await step(true);
  assert.deepEqual(kids(sheetOf(map.get('Ex2.forma')?.bytes)?.rootTopic), ['own'], 'undo of the door: the file keeps its own Node');
  assert.deepEqual(kids(ra()), raKids.slice(1));
  await step(false);
  assert.deepEqual(kids(sheetOf(map.get('Ex2.forma')?.bytes)?.rootTopic), raKids, 'redo: there again');
  console.log('ok - moving to a file and back, with undo and redo');
})().catch((e) => { console.error(e); process.exitCode = 1; });

// Edge cases: a name taken while the file is written, this map renamed, a file that has the Nodes already, a file that
// cannot be made again on undo.
void (async () => {
  const { map, files } = memoryVault();
  const start = academic();
  delete start.relationships;
  let here = 'Areas/Academic.forma';
  map.set(here, { bytes: writeMap({ sheets: [start], entries: {} }, 'forma'), mtime: 1 });
  const broken = new Set<string>();
  const write = files.writeBytes;
  files.writeBytes = async (p, b) => { if (broken.has(p)) throw new Error('disk full'); await write(p, b); };
  // Paths that say "free" once though a file is there (made by someone else right after the name was picked).
  const racy = new Set<string>();
  const stores = new MapStores(files, () => {});
  const index = new FormaIndex({ files: () => [...map].filter(([p]) => !racy.has(p)).map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })), read: async (p) => map.get(p)!.bytes });
  const doc: XmindDoc = readMap(map.get(here)!.bytes);
  let shown: XmindDoc = doc; // what the tab shows
  let readOnly = false; // a Syncthing conflict copy
  const undo: string[] = [], redo: string[] = [];
  const log: string[] = [];
  let picker: { items: BranchItem[]; onPick: (i: BranchItem) => void } | null = null;
  const deps: DoorsDeps = {
    doc: () => shown, path: () => here, index: () => index,
    exists: (p) => { if (racy.delete(p)) return false; return map.has(p); },
    open: () => {}, render: () => {}, drawnDoors: () => [],
    change: (edit) => { const before = text(doc.sheets); const r = edit(); if (r === null || text(doc.sheets) === before) return false; undo.push(before); redo.length = 0; return true; },
    notice: (m) => log.push(m), pick: (items, onPick) => { picker = { items, onPick }; },
    files, stores, saves: () => ({ failures: 0, readOnly, idle: async () => {} }),
  };
  const doors = new Doors(deps);
  doors.loaded(here);
  const step = async (back: boolean, tab = doors): Promise<void> => {
    const from = back ? undo : redo, to = back ? redo : undo;
    to.push(text(doc.sheets));
    doc.sheets = JSON.parse(from.pop()!) as RawSheet[];
    tab.check();
    await tab.idle();
  };
  const root = (): RawTopic => doc.sheets[0].rootTopic;
  const pick = async (id: string, file: string): Promise<void> => {
    picker = null;
    await doors.make(id);
    const p = picker as unknown as { items: BranchItem[]; onPick: (i: BranchItem) => void };
    p.onPick(p.items.find((i) => i.id === file)!);
    await doors.idle();
  };

  // A file made at the picked name before it is written: it is not written over nor trashed, and nothing moves.
  const theirs = new Uint8Array([7, 7]);
  map.set('Areas/RA.forma', { bytes: theirs, mtime: 2 });
  racy.add('Areas/RA.forma');
  await doors.moveOut('ra');
  assert.equal(map.get('Areas/RA.forma')?.bytes, theirs, 'the other file is untouched');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y'], 'nothing left this map');
  assert.equal(doorOf(findTopic(root(), 'ra')), null);
  assert.ok(log[log.length - 1].includes('nothing was moved'), log[log.length - 1]);
  map.delete('Areas/RA.forma');

  // A name taken by a file that differs only in case is taken (Windows and macOS disks ignore case).
  map.set('Areas/ra.forma', { bytes: theirs, mtime: 3 });
  await doors.moveOut('ra');
  assert.equal(doorOf(findTopic(root(), 'ra'))?.file, 'Areas/RA 1.forma');
  await step(true);
  assert.equal(map.get('Areas/ra.forma')?.bytes, theirs);
  map.delete('Areas/ra.forma');
  // Nothing moves out of a read-only copy (what it gives up would stay in it on disk).
  readOnly = true;
  const files0 = [...map.keys()].join();
  await doors.moveOut('ra');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  assert.equal([...map.keys()].join(), files0, 'no file written');
  assert.ok(log[log.length - 1].includes('read-only copy'), log[log.length - 1]);
  readOnly = false;
  // A write that makes the file and then fails leaves nothing behind.
  files.writeBytes = async (p, b) => { if (broken.has(p)) { await write(p, b.slice(0, 3)); throw new Error('short write'); } await write(p, b); };
  broken.add('Areas/RA.forma');
  await doors.moveOut('ra');
  assert.equal(map.has('Areas/RA.forma'), false, 'the half-written file went to the trash');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  broken.clear();
  // A door to a read-only conflict copy takes no branches into it (it would never save them).
  const copy = 'Areas/Old.sync-conflict-20261215-131300-ABCDEFG.forma';
  const old = readMap(newForma());
  old.sheets[0].rootTopic.id = 'oldRoot';
  map.set(copy, { bytes: writeMap(old, 'forma'), mtime: 60 });
  const copyBytes = map.get(copy)!.bytes;
  await pick('ra', copy);
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y'], 'the branches stay here');
  assert.equal(doorOf(findTopic(root(), 'ra')), null);
  assert.equal(map.get(copy)!.bytes, copyBytes);
  assert.ok(log[log.length - 1].includes('read-only copy'), log[log.length - 1]);
  map.delete(copy);

  // This map's file renamed after a move (its name follows the central Node): an undo still takes the file back.
  await doors.moveOut('ra');
  const made = doorOf(findTopic(root(), 'ra'))!.file;
  map.set('Areas/Academic 2.forma', map.get(here)!);
  map.delete(here);
  here = 'Areas/Academic 2.forma';
  doors.loaded(here);
  await step(true);
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  assert.equal(map.has(made), false, 'the file made for them went to the trash');

  // A door to a file that has these Nodes already: other versions there, refused; the same there, the copies here go.
  const holding = (path: string, title: string): void => {
    const f = readMap(newForma());
    f.sheets[0].rootTopic.id = `${title}Root`;
    f.sheets[0].rootTopic.title = title;
    f.sheets[0].rootTopic.children = { attached: [{ id: 'p1', title }] };
    map.set(path, { bytes: writeMap(f, 'forma'), mtime: 50 });
  };
  holding('Diff.forma', 'Paper 1 (theirs)');
  const before = map.get('Diff.forma')!.bytes;
  await pick('pub', 'Diff.forma');
  assert.equal(doorOf(findTopic(root(), 'pub')), null, 'no door');
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['p1']);
  assert.equal(map.get('Diff.forma')!.bytes, before, 'that file is untouched');
  assert.ok(log[log.length - 1].includes('other versions'), log[log.length - 1]);
  holding('Same.forma', 'Paper 1');
  await pick('pub', 'Same.forma');
  assert.equal(doorOf(findTopic(root(), 'pub'))?.file, 'Same.forma', 'a door');
  assert.deepEqual(kids(findTopic(root(), 'pub')), [], 'the copies here went');
  assert.deepEqual(kids(sheetOf(map.get('Same.forma')?.bytes)?.rootTopic), ['p1'], 'once in that file');
  // Its undo puts the copies here again and leaves that file as it was (it had them before).
  await step(true);
  assert.deepEqual(kids(findTopic(root(), 'pub')), ['p1']);
  assert.deepEqual(kids(sheetOf(map.get('Same.forma')?.bytes)?.rootTopic), ['p1'], 'that file keeps what it had');
  await step(false);
  assert.deepEqual(kids(sheetOf(map.get('Same.forma')?.bytes)?.rootTopic), ['p1']);

  // A bring-back undone when its file cannot be written again: what it held stays here and the Node is no door.
  await doors.moveOut('ra');
  const back = doorOf(findTopic(root(), 'ra'))!.file;
  await doors.bringBack('ra');
  assert.equal(map.has(back), false);
  broken.add(back);
  await step(true);
  assert.equal(doorOf(findTopic(root(), 'ra')), null, 'no door to a file that is not there');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y'], 'never in neither');
  assert.equal(map.has(back), false);
  assert.ok(log.some((l) => l.includes('its Nodes stay here')), log.join(' | '));

  broken.clear();
  // Moved, a Node deleted in the new file, brought back, and the bring-back undone: the file comes back as it was before
  // the bring-back, and the older move does not put the deleted Node in again (nor anything here twice).
  await doors.moveOut('ra');
  const edited = doorOf(findTopic(root(), 'ra'))!.file;
  const other = await stores.open(edited);
  other.edit((d) => takeByIds(d.sheets[0], ['y']).topics.length > 0);
  await other.idle();
  stores.release(other);
  await doors.bringBack('ra');
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j']);
  await step(true);
  assert.ok(doorOf(findTopic(root(), 'ra')), 'a door again');
  assert.deepEqual(kids(findTopic(root(), 'ra')), []);
  assert.deepEqual(kids(sheetOf(map.get(edited)?.bytes)?.rootTopic), ['j'], 'the file as it was: Dr Y stays deleted');
  // Undo of the move too: the map as before it (Dr Y with it), the file gone.
  await step(true);
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  assert.equal(map.has(edited), false);

  // Moved in tab A, undone in tab B of the same map (tab A closed meanwhile): the file follows all the same.
  const tabB = new Doors(deps);
  tabB.loaded(here);
  await doors.moveOut('ra');
  const fromA = doorOf(findTopic(root(), 'ra'))!.file;
  await step(true, tabB);
  assert.deepEqual(kids(findTopic(root(), 'ra')), ['j', 'y']);
  assert.equal(map.has(fromA), false, 'the file made in tab A went to the trash');
  // Redo in tab B, which opens another file at once; the file cannot be made again: the branches come back under the
  // Node in the map's file (never in neither).
  broken.add(fromA);
  undo.push(text(doc.sheets));
  doc.sheets = JSON.parse(redo.pop()!) as RawSheet[];
  map.set(here, { bytes: writeMap(doc, 'forma'), mtime: 400 }); // saved as the redo left it
  tabB.check();
  shown = readMap(newForma());
  await tabB.idle();
  const saved = sheetOf(map.get(here)?.bytes)!;
  assert.deepEqual(kids(findTopic(saved.rootTopic, 'ra')), ['j', 'y'], 'the branches are in the map file');
  assert.equal(doorOf(findTopic(saved.rootTopic, 'ra')), null);
  assert.equal(map.has(fromA), false);
  console.log('ok - edge cases of moving to a file');
})().catch((e) => { console.error(e); process.exitCode = 1; });
