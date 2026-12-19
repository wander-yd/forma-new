// The joined read of the master map (src/joined.ts; design docs/design/master-behind-doors.md, LV4a): the master sheet
// with each door's file hung under the door, and which file each Node lives in. It is read only and never saved.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, XmindDoc, attached, findTopic, writeXmind } from './xmind';
import { DoorRef } from './door';
import { DoorFile, firstLevel, isJoined, joinDoors } from './joined';
import { snapshotMap, writeMap } from './forma';
import { share } from './store/snapshot';
import { SPRINTS_KEY } from './sprint/model';
import { candidates, NO_FILTER, pinnedCards, sprintBoxRows, sprintColumns, sprintTally } from './sprint/cards';
import { sprintReads } from './sprint/reads';
import { PAGE_KEY } from './page';
import { CENTRE_KEY } from './centre';

const door = (id: string, title: string, file: string, fileId: string, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, formaDoor: { file, id: fileId }, ...(kids.length ? { children: { attached: kids } } : {}) });

/** Master.forma: Academic › RA (a door to RA.forma) and Teaching; a floating Node. Sprint s1 lives here. */
const master = (): RawSheet => ({
  id: 'sheetM',
  [SPRINTS_KEY]: [{ id: 's1', name: 'Sprint 1', start: '2026-12-14', end: '2026-12-20' }],
  rootTopic: {
    id: 'mRoot', title: 'Master',
    children: {
      attached: [
        { id: 'academic', title: 'Academic', children: { attached: [
          door('raDoor', 'RA', 'Areas/RA.forma', 'raRoot', [{ id: 'own', title: 'Kept on the door' }]),
          { id: 'paper', title: 'Paper', formaTask: { sprint: 's1' } },
        ] } },
        { id: 'teaching', title: 'Teaching' },
      ],
      detached: [{ id: 'mFloat', title: 'Loose', position: { x: 0, y: 400 } }],
    },
  },
} as RawSheet);

/** RA.forma: Dr J (pinned to s1, with a task), Dr Y, and a floating Node. */
const ra = (): RawSheet => ({
  id: 'sheetRA',
  rootTopic: {
    id: 'raRoot', title: 'RA',
    children: {
      attached: [
        { id: 'drJ', title: 'Dr J', formaTask: { sprint: 's1', status: 'wip' }, children: { attached: [{ id: 'drJ1', title: 'Email Dr J', formaTask: { status: 'wip' } }] } },
        { id: 'drY', title: 'Dr Y' },
      ],
      detached: [{ id: 'raFloat', title: 'RA idea', position: { x: 0, y: 300 } }],
    },
  },
} as RawSheet);

const files = (map: Record<string, RawSheet | null>): ((d: DoorRef) => DoorFile | null | undefined) =>
  (d) => (d.file in map ? (map[d.file] === null ? null : { path: d.file, sheet: map[d.file]! }) : undefined);

const ids = (t: RawTopic | null): string[] => attached(t!).map((k) => k.id);
const text = (s: RawSheet): string => JSON.stringify(s);

// The door's own children stay first, then the file's first level: its branches, then what floats on it.
{
  const m = master(), r = ra();
  const before = [text(m), text(r)];
  const j = joinDoors({ path: 'Master.forma', sheet: m }, files({ 'Areas/RA.forma': r }));
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'raDoor')), ['own', 'drJ', 'drY', 'raFloat']);
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'drJ')), ['drJ1'], 'deeper levels come along');
  assert.deepEqual(j.sheet[SPRINTS_KEY], m[SPRINTS_KEY], 'the Sprint list is the master map\'s');
  assert.deepEqual([text(m), text(r)], before, 'the files read are not changed');
  assert.notEqual(findTopic(j.sheet.rootTopic, 'drJ'), findTopic(r.rootTopic, 'drJ'), 'a copy, never the file\'s own Node');
  // Which file each Node lives in.
  for (const id of ['mRoot', 'academic', 'raDoor', 'own', 'paper', 'teaching', 'mFloat']) assert.equal(j.home.get(id), 'Master.forma', id);
  for (const id of ['drJ', 'drJ1', 'drY', 'raFloat']) assert.equal(j.home.get(id), 'Areas/RA.forma', id);
  assert.equal(j.home.has('raRoot'), false, 'the file\'s central Node is the door: it is not in the joined sheet');
  assert.deepEqual(j.files, ['Master.forma', 'Areas/RA.forma']);
  assert.deepEqual(j.doors, [{ door: 'raDoor', file: 'Areas/RA.forma', path: 'Areas/RA.forma', state: 'joined' }]);
  assert.deepEqual(j.dupes, []);
}
console.log('ok - a door\'s file hangs under the door; each Node knows its file');

// The joined sheet is frozen and is never saved: any save path that turns it into text throws.
{
  const j = joinDoors({ path: 'Master.forma', sheet: master() }, files({ 'Areas/RA.forma': ra() }));
  assert.ok(isJoined(j.sheet));
  assert.ok(!isJoined(master()), 'a sheet of a file is not');
  const drJ = findTopic(j.sheet.rootTopic, 'drJ')!;
  assert.throws(() => { drJ.title = 'changed'; }, TypeError, 'a Node of it cannot be changed');
  assert.throws(() => { attached(findTopic(j.sheet.rootTopic, 'academic')!).push({ id: 'x' }); }, TypeError, 'nor its lists');
  assert.throws(() => { j.sheet[SPRINTS_KEY] = []; }, TypeError, 'nor the sheet');
  assert.throws(() => JSON.stringify(j.sheet), /never saved/);
  assert.throws(() => JSON.stringify(j.sheet.rootTopic), /never saved/);
  const doc: XmindDoc = { sheets: [j.sheet], entries: {} };
  assert.throws(() => writeXmind(doc), /never saved/, 'writing a .xmind');
  assert.throws(() => writeMap(doc, 'forma'), /never saved/, 'writing a .forma');
  assert.throws(() => snapshotMap(doc, 'forma'), /never saved/, 'the snapshot a save makes');
  assert.throws(() => share(null, [j.sheet]), /never saved/, 'the shared snapshot an undo step and a save point at (I7)');
}
console.log('ok - the joined sheet is frozen and never saved');

// Doors inside the door's file are followed too, as far down as they go.
{
  const r = ra();
  r.rootTopic.children!.attached!.push(door('subDoor', 'Sub', 'Sub.forma', 'subRoot'));
  const sub: RawSheet = { id: 'sheetSub', rootTopic: { id: 'subRoot', title: 'Sub', children: { attached: [{ id: 'deep', title: 'Deep', formaTask: { sprint: 's1' } }] } } };
  const j = joinDoors({ path: 'Master.forma', sheet: master() }, files({ 'Areas/RA.forma': r, 'Sub.forma': sub }));
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'subDoor')), ['deep']);
  assert.equal(j.home.get('subDoor'), 'Areas/RA.forma', 'the door lives in RA');
  assert.equal(j.home.get('deep'), 'Sub.forma');
  assert.deepEqual(j.files, ['Master.forma', 'Areas/RA.forma', 'Sub.forma']);
  const card = pinnedCards(j.sheet, 's1').find((c) => c.topic.id === 'deep')!;
  assert.equal(card.path, 'Academic › RA › Sub', 'the path starts at the master map');
}
console.log('ok - doors behind doors');

// A loop (A to B, B back to A) and a door back to the master map are not followed; neither is a second door to the same file.
{
  const r = ra();
  r.rootTopic.children!.attached!.push(door('backDoor', 'Master', 'Master.forma', 'mRoot'), door('raAgain', 'RA', 'Areas/RA.forma', 'raRoot'));
  const m = master();
  m.rootTopic.children!.attached![1].children = { attached: [door('raDoor2', 'RA too', 'Areas/RA.forma', 'raRoot')] };
  const j = joinDoors({ path: 'Master.forma', sheet: m }, files({ 'Areas/RA.forma': r, 'Master.forma': master() }));
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'backDoor')), [], 'a door back to the master map hangs nothing');
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'raAgain')), [], 'a door to a file on the way hangs nothing');
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'raDoor2')), [], 'the second door to RA hangs nothing: RA is under the first');
  assert.deepEqual(j.doors.map((d) => [d.door, d.state]), [['raDoor', 'joined'], ['backDoor', 'again'], ['raAgain', 'again'], ['raDoor2', 'again']]);
  assert.equal(pinnedCards(j.sheet, 's1').filter((c) => c.topic.id === 'drJ').length, 1, 'Dr J is one card');
}
{
  // A door back to the master map spelled with other capitals is the same file (a vault's names do not differ by case).
  const r = ra();
  r.rootTopic.children!.attached!.push(door('caseDoor', 'Master', 'master.FORMA', 'mRoot'));
  const j = joinDoors({ path: 'Master.forma', sheet: master() }, files({ 'Areas/RA.forma': r, 'master.FORMA': master() }));
  assert.deepEqual(j.doors.map((d) => [d.door, d.state]), [['raDoor', 'joined'], ['caseDoor', 'again']]);
  assert.deepEqual(j.files, ['Master.forma', 'Areas/RA.forma']);
}
console.log('ok - loops and a second door to one file');

// The same id in two files (left by a sync merge, or a copied file): shown once, the first reached, and told.
{
  const m = master();
  // The master map kept an old copy of Dr J under the door (what X3 is about): the door's own children come first.
  const raDoor = m.rootTopic.children!.attached![0].children!.attached![0];
  raDoor.children!.attached!.push({ id: 'drJ', title: 'Dr J (old)', children: { attached: [{ id: 'oldKid', title: 'Old' }] } });
  const j = joinDoors({ path: 'Master.forma', sheet: m }, files({ 'Areas/RA.forma': ra() }));
  const all: string[] = [];
  const walk = (t: RawTopic): void => { all.push(t.id); attached(t).forEach(walk); };
  walk(j.sheet.rootTopic);
  assert.equal(all.filter((id) => id === 'drJ').length, 1, 'one Dr J');
  assert.ok(all.includes('oldKid'), 'with what is under the one shown');
  assert.equal(j.home.get('drJ'), 'Master.forma', 'the first reached');
  assert.deepEqual(j.dupes, [{ id: 'drJ', first: 'Master.forma', also: 'Areas/RA.forma' }]);
  // What only the second copy has is not lost: it moves up to the nearest Node shown, and still lives in its own file.
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'raDoor')), ['own', 'drJ', 'drJ1', 'drY', 'raFloat']);
  assert.equal(j.home.get('drJ1'), 'Areas/RA.forma');
  // An id a note box keeps for a card never drops a Node with that id.
  const r = ra();
  const m2 = master();
  (m2.rootTopic.children!.detached as RawTopic[]).push({ id: 'note', title: '', notes: { plain: { content: 'x' } }, formaKeep: { v: 1, lines: [{ n: 0, h: 'x', id: 'drY', title: 'Dr Y' }] } });
  const k = joinDoors({ path: 'Master.forma', sheet: m2 }, files({ 'Areas/RA.forma': r }));
  assert.deepEqual(k.dupes, []);
  assert.equal(k.home.get('drY'), 'Areas/RA.forma', 'the Node wins over a kept card');
  // A door met again (its id met first in another file) still leads to its file; what it hangs moves up with the rest.
  const m3 = master();
  const r3 = ra();
  r3.rootTopic.children!.attached!.push({ id: 'teaching', title: 'Teaching (copy)' });
  m3.rootTopic.children!.attached![1].formaDoor = { file: 'Sub.forma', id: 'subRoot' };
  const sub: RawSheet = { id: 'sheetSub', rootTopic: { id: 'subRoot', title: 'Sub', children: { attached: [{ id: 'deep', title: 'Deep' }] } } };
  const q = joinDoors({ path: 'Master.forma', sheet: m3 }, files({ 'Areas/RA.forma': r3, 'Sub.forma': sub }));
  assert.deepEqual(q.dupes, [{ id: 'teaching', first: 'Areas/RA.forma', also: 'Master.forma' }]);
  assert.deepEqual(q.doors.map((d) => [d.door, d.state]), [['raDoor', 'joined'], ['teaching', 'joined']]);
  assert.ok(ids(q.sheet.rootTopic).includes('deep'), 'Sub\'s Node stands where the left-out door stood');
  assert.equal(q.home.get('deep'), 'Sub.forma');
  // A Sprint box met again does not start following doors inside it.
  const m4 = master();
  const r4 = ra();
  r4.rootTopic.children!.attached!.push({ id: 'box', title: 'Copy of box' });
  (m4.rootTopic.children!.detached as RawTopic[]).push({ id: 'box', title: 'Sprint 1', formaSprintBox: { sprint: 's1' }, children: { attached: [door('boxDoor', 'Sub', 'Sub.forma', 'subRoot')] } });
  const b = joinDoors({ path: 'Master.forma', sheet: m4 }, files({ 'Areas/RA.forma': r4, 'Sub.forma': sub }));
  assert.deepEqual(b.doors.map((d) => d.door), ['raDoor'], 'the door in the box is not followed');
}
console.log('ok - one id in two files is shown once');

// What cannot be read is told, not dropped quietly: a lost file, and one not read yet (a phone reads them after the first draw).
{
  const m = master();
  m.rootTopic.children!.attached![1].children = { attached: [door('gone', 'Gone', 'Gone.forma', 'goneRoot')] };
  const j = joinDoors({ path: 'Master.forma', sheet: m }, files({ 'Gone.forma': null }));
  assert.deepEqual(j.doors.map((d) => [d.door, d.state]), [['raDoor', 'unread'], ['gone', 'lost']]);
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'raDoor')), ['own'], 'a door not read keeps its own children only');
  assert.deepEqual(j.files, ['Master.forma']);
  // Another map now at the door's path (its central Node is not the door's): lost, nothing of it hung.
  const k = joinDoors({ path: 'Master.forma', sheet: master() }, files({ 'Areas/RA.forma': { id: 'other', rootTopic: { id: 'otherRoot', title: 'Other', children: { attached: [{ id: 'o1', title: 'Not RA' }] } } } }));
  assert.deepEqual(k.doors.map((d) => d.state), ['lost']);
  assert.equal(k.home.has('o1'), false);
}
console.log('ok - a lost file and one not read yet');

// Doors under Reference material, in a Sprint box or on a picture are not followed (Sprint does not read those places).
{
  const m = master();
  m.rootTopic.children!.attached![1].children = { attached: [
    { id: 'ref', title: 'Reading', formaTask: { kind: 'reference' }, children: { attached: [door('refDoor', 'RA', 'Areas/RA.forma', 'raRoot')] } },
  ] };
  m.rootTopic.children!.attached![0].children!.attached!.shift(); // no door in Academic now
  (m.rootTopic.children!.detached as RawTopic[]).push(
    { id: 'box', title: 'Sprint 1', formaSprintBox: { sprint: 's1' }, children: { attached: [door('boxDoor', 'RA', 'Areas/RA.forma', 'raRoot')] } },
    { id: 'pic', title: '', formaFile: { path: 'a.png' }, children: { attached: [door('picDoor', 'RA', 'Areas/RA.forma', 'raRoot')] } },
  );
  const j = joinDoors({ path: 'Master.forma', sheet: m }, files({ 'Areas/RA.forma': ra() }));
  assert.deepEqual(j.doors, [], 'no door followed');
  assert.deepEqual(j.files, ['Master.forma']);
  assert.equal(j.home.get('refDoor'), 'Master.forma', 'what is there still lives in the master map');
}
console.log('ok - doors under Reference, in a Sprint box, on a picture');

// A page-style file behind a door: its first level is what stands on the page; a central Node kept on it gives its branches.
{
  const page: RawSheet = { id: 'sheetP', rootTopic: { id: 'pRoot', title: 'Page', [PAGE_KEY]: { created: '2026-12-18T00:00:00.000Z' }, children: {
    attached: [{ id: 'pt', title: 'On the title (an old Forma)' }],
    detached: [
      { id: 'pc', title: 'Old centre', [CENTRE_KEY]: 1, position: { x: 0, y: 200 }, children: { attached: [{ id: 'pb1', title: 'Branch 1' }, { id: 'pb2', title: 'Branch 2' }] } },
      { id: 'p1', title: 'On the page', position: { x: 0, y: 0 } },
    ],
  } } };
  assert.deepEqual(firstLevel(page.rootTopic).map((t) => t.id), ['pt', 'p1', 'pb1', 'pb2'], 'top to bottom, as the page shows them');
  assert.deepEqual(firstLevel(ra().rootTopic).map((t) => t.id), ['drJ', 'drY', 'raFloat'], 'a mind map: branches, then what floats');
  const r = ra();
  (r.rootTopic.children!.detached as RawTopic[]).push({ id: 'raHigh', title: 'Higher up', position: { x: 0, y: -50 } });
  assert.deepEqual(firstLevel(r.rootTopic).map((t) => t.id), ['drJ', 'drY', 'raHigh', 'raFloat'], 'what floats, top to bottom');
  const m = master();
  Object.assign(m.rootTopic.children!.attached![0].children!.attached![0].formaDoor as DoorRef, { file: 'Page.forma', id: 'pRoot' });
  const j = joinDoors({ path: 'Master.forma', sheet: m }, files({ 'Page.forma': page }));
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'raDoor')), ['own', 'pt', 'p1', 'pb1', 'pb2']);
  assert.equal(j.home.has('pc'), false, 'the page\'s old central Node gives its place to its branches');
}
console.log('ok - a page behind a door');

// A note box behind a door floats on the joined sheet as it floats in its file: still a note box, so it is no Node to add
// to a Sprint and no subtask of the door, and the cards it keeps for a Sprint still count.
{
  const r = ra();
  (r.rootTopic.children!.detached as RawTopic[]).push({
    id: 'raNote', title: '', notes: { plain: { content: 'A note in RA\nCall Dr Y' } }, position: { x: 0, y: 500 },
    formaKeep: { v: 1, lines: [{ n: 1, h: 'x', id: 'folded', title: 'Call Dr Y', task: { sprint: 's1' } }] },
  });
  const j = joinDoors({ path: 'Master.forma', sheet: master() }, files({ 'Areas/RA.forma': r }));
  assert.ok(j.notes.has('raNote'));
  assert.ok(!j.notes.has('raFloat'), 'a floating Node is no note box');
  assert.deepEqual(ids(findTopic(j.sheet.rootTopic, 'raDoor')), ['own', 'drJ', 'drY', 'raFloat'], 'not hung under the door');
  assert.deepEqual((j.sheet.rootTopic.children!.detached as RawTopic[]).map((t) => t.id), ['mFloat', 'raNote'], 'it floats after the master map\'s own');
  assert.equal(j.home.get('raNote'), 'Areas/RA.forma');
  assert.ok(!candidates(j.sheet, 's1', NO_FILTER).some((c) => c.topic.id === 'raNote'), 'not offered in Add cards');
  assert.ok(pinnedCards(j.sheet, 's1').some((c) => c.topic.id === 'folded' && c.folded), 'the card it keeps for the Sprint counts');
  assert.equal(j.home.get('folded'), 'Areas/RA.forma', 'and lives in the note\'s file');
  // The door's own children still come first: a note box with the id of one of them is the one left out.
  const m = master();
  m.rootTopic.children!.attached![0].children!.attached![0].children!.attached!.push({ id: 'raNote', title: 'Mine' });
  const k = joinDoors({ path: 'Master.forma', sheet: m }, files({ 'Areas/RA.forma': r }));
  assert.equal(k.home.get('raNote'), 'Master.forma');
  assert.deepEqual(k.dupes, [{ id: 'raNote', first: 'Master.forma', also: 'Areas/RA.forma' }]);
  assert.ok(!k.notes.has('raNote'));
}
console.log('ok - note boxes behind a door stay note boxes');

// The Sprint calculations take the joined sheet as it is: a card behind a door is a card, with its path and area from the
// master map; what a box reads (I5) changes when the file behind the door changes.
{
  const r = ra();
  const j = joinDoors({ path: 'Master.forma', sheet: master() }, files({ 'Areas/RA.forma': r }));
  const cards = pinnedCards(j.sheet, 's1');
  assert.deepEqual(cards.map((c) => c.topic.id).sort(), ['drJ', 'paper']);
  const drJ = cards.find((c) => c.topic.id === 'drJ')!;
  assert.equal(drJ.path, 'Academic › RA');
  assert.equal(drJ.areaId, 'academic');
  assert.equal(drJ.status, 'wip');
  assert.deepEqual(drJ.subs.map((s) => s.id), ['drJ1']);
  assert.deepEqual(sprintColumns(j.sheet, 's1').wip.map((c) => c.topic.id), ['drJ']);
  assert.deepEqual(sprintTally(j.sheet, 's1'), { done: 0, total: 2 });
  assert.ok(sprintBoxRows(j.sheet, 's1', [], true).length > 0);
  assert.ok(candidates(j.sheet, 's1', NO_FILTER).some((c) => c.topic.id === 'drY'), 'Add cards lists Nodes behind the door');
  const before = sprintReads(j.sheet, ['s1']).get('s1');
  r.rootTopic.children!.attached![0].title = 'Dr J, PhD';
  const after = sprintReads(joinDoors({ path: 'Master.forma', sheet: master() }, files({ 'Areas/RA.forma': r })).sheet, ['s1']).get('s1');
  assert.notEqual(after, before, 'a change behind the door is a change the box reads');
}
console.log('ok - the Sprint calculations read through doors');

console.log('joined read ok');
