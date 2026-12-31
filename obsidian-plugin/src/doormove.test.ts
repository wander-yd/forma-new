// A branch to its own Forma file and back (src/doormove.ts, mapview/doors.ts; design docs/design/map-levels.md, LV3).
// Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawSheet, RawTopic, XmindDoc } from './xmind';
import { attached, detachedOf, findTopic } from './xmind';
import { clone } from './core/ids';
import { DOOR_KEY, canBeDoor, doorOf } from './door';
import { boundariesOf } from './spans';
import { contentsOf, encloses, freeFrames, holds, isFreeFrame, layFrames, savedArea } from './frame';
import { guessArea } from './placement';
import { MOVED_KEY, addBranches, branchesOf, bringIn, canMoveOut, fileWith, floatsOf, isEmptyFile, moveRefusal, sharedIds, takeBranches, takeByIds } from './doormove';
import type { Sizes } from './doormove';
import { KANBAN_KEY } from './board/display';
import { newForma, newFormaPage, readMap, writeMap } from './forma';
import { isPage } from './page';
import { positionOf } from './floating';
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
  {
    const r = clone(root);
    findTopic(r, 'ra')!.formaDoc = { file: 'RA.md', view: 'branch' };
    assert.equal(canMoveOut(r, 'ra'), false, 'not one that shows an .md: its branches are the words of that file');
    assert.equal(canBeDoor(r, 'ra'), false, 'nor is it made a door');
  }
  assert.equal(canMoveOut(root, 'root'), false, 'not the central Node');
  assert.equal(canMoveOut(root, 'y'), true, 'a Node with no branches can have a file of its own too (owner: "how to make door own file")');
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
  // A leaf: nothing is taken out, the Node is left as it was, and the new page has its title and nothing on it.
  const sheet = academic();
  const before = JSON.stringify(sheet);
  const taken = takeBranches(sheet, 'y')!;
  assert.deepEqual(taken.topics, []);
  assert.equal(JSON.stringify(sheet), before, 'the Node does not change');
  const file = fileWith(readMap(newFormaPage()), 'Dr Y', taken);
  assert.equal(file.sheets[0].rootTopic.title, 'Dr Y');
  assert.equal(isEmptyFile(file.sheets[0]), true);
}
{
  // Boundaries and summaries over the branches no longer hide the move (boundary-summary.md, B6). A Boundary goes
  // along; a Summary has no place on a page, and two Boundaries that cross have none either: both say why.
  const sheet = academic();
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  ra.summaries = [{ id: 's', range: '(0,1)', topicId: 'sum' }];
  ra.children!.summary = [{ id: 'sum', title: 'Both doctors' }];
  assert.equal(canMoveOut(sheet.rootTopic, 'ra'), true, 'offered with a summary');
  assert.match(moveRefusal(sheet.rootTopic, 'ra')!, /Summary/);
  const b = academic();
  findTopic(b.rootTopic, 'ra')!.boundaries = [{ id: 'b', range: 'master' }, { id: 'b2', range: '(0,1)' }];
  assert.equal(canMoveOut(b.rootTopic, 'ra'), true, 'offered with a boundary');
  assert.equal(moveRefusal(b.rootTopic, 'ra'), null);
  const c = academic();
  const cr = findTopic(c.rootTopic, 'ra')!;
  cr.children!.attached!.push({ id: 'z', title: 'Dr Z' });
  cr.boundaries = [{ id: 'b1', range: '(0,1)' }, { id: 'b2', range: '(1,2)' }];
  assert.match(moveRefusal(c.rootTopic, 'ra')!, /cross/);
  cr.boundaries = [{ id: 'b1', range: '(0,1)' }, { id: 'b2', range: '(0,1)' }];
  assert.match(moveRefusal(c.rootTopic, 'ra')!, /same/, 'two round the same ones would come back as one');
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
{
  // Both have a note (with pictures in them): the file goes to the trash, so its note must not be dropped with it.
  const sheet = academic();
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  const file = fileWith(readMap(newForma()), 'RA', takeBranches(sheet, 'ra')!);
  file.sheets[0].rootTopic.notes = { plain: { content: 'from the file\n![[scan.png]]\n![[talk.mp4]]' } };
  ra[DOOR_KEY] = { file: 'RA.forma', id: file.sheets[0].rootTopic.id };
  assert.equal(bringIn(sheet, 'ra', file.sheets[0]), true);
  assert.equal((ra.notes as { plain: { content: string } }).plain.content, 'my RA note\n\nfrom the file\n![[scan.png]]\n![[talk.mp4]]');
}
{
  // The same note on both sides is not written twice.
  const sheet = academic();
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  const file = fileWith(readMap(newForma()), 'RA', takeBranches(sheet, 'ra')!);
  file.sheets[0].rootTopic.notes = { plain: { content: 'my RA note' } };
  ra[DOOR_KEY] = { file: 'RA.forma', id: file.sheets[0].rootTopic.id };
  bringIn(sheet, 'ra', file.sheets[0]);
  assert.equal((ra.notes as { plain: { content: string } }).plain.content, 'my RA note');
}
{
  // The same note but for line ends and space at the end is the same note; a rich-only note of the Node's is not lost.
  const bring = (own: unknown, theirs: string): unknown => {
    const sheet = academic();
    const ra = findTopic(sheet.rootTopic, 'ra')!;
    const file = fileWith(readMap(newForma()), 'RA', takeBranches(sheet, 'ra')!);
    ra.notes = own as RawTopic['notes'];
    file.sheets[0].rootTopic.notes = { plain: { content: theirs } };
    ra[DOOR_KEY] = { file: 'RA.forma', id: file.sheets[0].rootTopic.id };
    bringIn(sheet, 'ra', file.sheets[0]);
    return ra.notes;
  };
  assert.deepEqual(bring({ plain: { content: 'a\nb' } }, 'a\r\nb\n'), { plain: { content: 'a\nb' } });
  assert.deepEqual(bring({ realHTML: { content: '<p>mine</p>' } }, 'x'), { realHTML: { content: '<p>mine</p>' }, plain: { content: 'x' } });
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

// "Move to its own file" makes a PAGE: the Node's title is the page's title and each branch stands on the page, one under
// the other, with its own branches growing right; ids, tasks and relationships go along. Bring back puts them under the
// Node again, in the order the page shows them, whatever they look like there.
{
  const sheet = academic();
  const before = text(sheet);
  const parts = branchesOf(sheet, 'ra')!;
  const file = fileWith(readMap(newFormaPage(new Date('2026-12-19T10:00:00Z'))), 'RA', parts);
  const page = file.sheets[0];
  assert.equal(isPage(page.rootTopic), true);
  assert.equal(page.rootTopic.title, 'RA', 'the title of the page');
  assert.deepEqual(attached(page.rootTopic), [], 'nothing hangs from the page title');
  const stand = detachedOf(page.rootTopic);
  assert.deepEqual(stand.map((t) => t.id), ['j', 'y'], 'the moved Nodes keep their ids');
  assert.deepEqual(stand.map((t) => t[MOVED_KEY]), [1, 1], 'marked as branches');
  const [pj, py] = stand.map((t) => positionOf(t)!);
  assert.ok(pj && py, 'each has a place');
  assert.ok(pj.x > 0 && py.x > 0 && pj.y > 100, 'under the title, inside the left edge');
  assert.ok(py.y > pj.y + 44 * 2, 'one under the other, Dr J (a branch of two rows) leaves room: ' + JSON.stringify([pj, py]));
  assert.deepEqual(attached(findTopic(page.rootTopic, 'j')!).map((t) => t.id), ['j1'], 'its own branches stay under it');
  assert.deepEqual(page.relationships, [{ id: 'r1', end1Id: 'j', end2Id: 'y' }]);
  assert.deepEqual(findTopic(page.rootTopic, 'j')!.formaTask, { sprint: 's1' });
  // What the file holds as bytes reads back the same.
  const bytes = writeMap(file, 'forma');
  assert.equal(text(readMap(bytes).sheets), text(file.sheets));
  assert.deepEqual(floatsOf(readMap(bytes).sheets[0]), [], 'nothing floats: everything is a branch');

  // Back: the same map, every mark and place gone.
  takeBranches(sheet, 'ra');
  findTopic(sheet.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: page.rootTopic.id };
  assert.equal(bringIn(sheet, 'ra', readMap(bytes).sheets[0]), true);
  const rels = sheet.relationships as { id: string }[];
  sheet.relationships = [rels[1], rels[0]];
  assert.equal(text(sheet), before, 'out and back through a page: the same map');
}
{
  // A leaf with a note is a note box on a page (a floating Node with a note and no branch is one); its mark brings it back as a branch.
  const sheet = academic();
  delete sheet.relationships;
  findTopic(sheet.rootTopic, 'y')!.notes = { plain: { content: 'about Dr Y' } };
  const before = text(sheet);
  const file = fileWith(readMap(newFormaPage()), 'RA', branchesOf(sheet, 'ra')!);
  takeBranches(sheet, 'ra');
  findTopic(sheet.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: file.sheets[0].rootTopic.id };
  bringIn(sheet, 'ra', readMap(writeMap(file, 'forma')).sheets[0]);
  assert.deepEqual(attached(findTopic(sheet.rootTopic, 'ra')!).map((t) => t.id), ['j', 'y'], 'Dr Y with a note is a branch again');
  assert.equal(text(sheet), before, 'the same map');
}
{
  // Made on the page since: Nodes become branches in the order the page shows them (top to bottom); a note, a board and a picture float here, not as branches.
  const sheet = academic();
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  const file = fileWith(readMap(newFormaPage()), 'RA', takeBranches(sheet, 'ra')!);
  ra[DOOR_KEY] = { file: 'RA.forma', id: file.sheets[0].rootTopic.id };
  const root = file.sheets[0].rootTopic;
  root.children!.detached = [
    ...detachedOf(root),
    { id: 'low', title: 'Added last, lowest', position: { x: 60, y: 2000 } },
    { id: 'top', title: 'Added last, highest', position: { x: 60, y: 20 } },
    { id: 'memo', title: 'Memo', formaNote: true, position: { x: 400, y: 100 }, notes: { plain: { content: 'memo' } } },
  ];
  assert.deepEqual(floatsOf(file.sheets[0]), ['memo'], 'only the note floats');
  bringIn(sheet, 'ra', file.sheets[0]);
  assert.deepEqual(attached(ra).map((t) => t.id), ['top', 'j', 'y', 'low'], 'top to bottom, as the page shows them');
  assert.ok(attached(ra).every((t) => t.position === undefined && t[MOVED_KEY] === undefined), 'no page place or mark is kept');
  assert.deepEqual(detachedOf(sheet.rootTopic).map((t) => t.id), ['note', 'memo'], 'the note floats here');
}
{
  // A door made to a page that exists: the branches stand on it under what is there (not as branches of its title); Bring back finds them.
  const target: RawSheet = { id: 't', rootTopic: { id: 'pageRoot', title: 'RA', formaPage: { created: '2026-12-19T10:00:00.000Z' }, children: { detached: [{ id: 'old', title: 'Old', position: { x: 50, y: 160 } }] } } };
  const sheet = academic();
  addBranches(target, branchesOf(sheet, 'ra')!);
  assert.deepEqual(attached(target.rootTopic), []);
  assert.deepEqual(detachedOf(target.rootTopic).map((t) => t.id), ['old', 'j', 'y']);
  const [, pj] = detachedOf(target.rootTopic).map((t) => positionOf(t)!);
  assert.ok(pj.y > 160 + 20, 'under what was on the page: ' + pj.y);
  assert.ok(detachedOf(target.rootTopic).slice(1).every((t) => t[MOVED_KEY] === 1));
  const farLeft = Math.min(...detachedOf(target.rootTopic).slice(1).map((t) => positionOf(t)!.x - 40));
  assert.ok(farLeft >= 0, 'inside the left edge');
  const back = takeByIds(target, ['j', 'y']);
  assert.ok(back.topics.every((t) => t[MOVED_KEY] === undefined), 'taken out again: no mark');
}
{
  // Existing content far right: the new column lines up with its left edge, not the page's. A kept central Node (Turn into page) floats, it is not a branch.
  const target: RawSheet = { id: 't', rootTopic: { id: 'pageRoot', title: 'RA', formaPage: { created: '' }, children: { detached: [{ id: 'old', title: 'Old', position: { x: 340, y: 160 } }] } } };
  addBranches(target, branchesOf(academic(), 'ra')!);
  const [, j, y] = detachedOf(target.rootTopic).map((t) => positionOf(t)!);
  assert.ok(j.x > 200 && y.x > 200, 'in line with what is there: ' + JSON.stringify([j, y]));
  const file = readMap(newFormaPage()).sheets[0];
  file.rootTopic.children = { detached: [{ id: 'hub', title: 'Hub', formaCentre: 1, position: { x: 100, y: 200 } }] };
  assert.deepEqual(floatsOf(file), ['hub']);
}
console.log('ok - a branch moved to its own file is a page, and comes back');


// Boundaries over the branches that move (B6): each is a free Boundary round those trees on the new page, with its
// name, and a Boundary round the same branches again once they are brought back.
{
  const framed = (): RawSheet => {
    const sheet = academic();
    delete sheet.relationships;
    const ra = findTopic(sheet.rootTopic, 'ra')!;
    ra.children!.attached!.push({ id: 'z', title: 'Dr Z' }, { id: 'w', title: 'Dr W' });
    ra.boundaries = [
      { id: 'own', range: 'master', title: 'Round RA itself' },
      { id: 'out', range: '(0,2)', title: 'Doctors', formaIds: ['j', 'y', 'z'] },
      { id: 'in', range: '(1,1)', title: 'Just Y', formaIds: ['y'] },
    ];
    return sheet;
  };
  const sheet = framed();
  const parts = branchesOf(sheet, 'ra')!;
  const file = fileWith(readMap(newFormaPage()), 'RA', parts);
  const root = file.sheets[0].rootTopic;
  const frames = freeFrames(root);
  assert.deepEqual(frames.map((f) => f.title).sort(), ['Doctors', 'Just Y'], 'a free Boundary for each, with its name');
  // What is in each, as the map reads it from where things are.
  const things = detachedOf(root).filter((t) => !isFreeFrame(t)).map((t) => { const at = guessArea(root, t)!; return { id: t.id, own: at, at }; });
  const now = layFrames(frames.map((f) => ({ id: f.id, at: savedArea(f) })), things, null);
  const inside = (name: string): string[] => [...contentsOf(now, [frames.find((f) => f.title === name)!.id])].filter((id) => !frames.some((f) => f.id === id)).sort();
  assert.deepEqual(inside('Doctors'), ['j', 'y', 'z'], 'the outer one holds its three trees and no other');
  assert.deepEqual(inside('Just Y'), ['y']);
  assert.ok(frames.every((f) => savedArea(f).x >= 0 && savedArea(f).y >= 100), 'inside the page, under its title: ' + JSON.stringify(frames.map((f) => savedArea(f))));
  assert.deepEqual([...now.changed], [], 'saved as large as they are drawn');

  takeBranches(sheet, 'ra');
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  assert.deepEqual(ra.boundaries, [{ id: 'own', range: 'master', title: 'Round RA itself' }], 'the one round the Node itself stays with it');
  ra[DOOR_KEY] = { file: 'RA.forma', id: root.id };
  assert.equal(bringIn(sheet, 'ra', readMap(writeMap(file, 'forma')).sheets[0]), true);
  assert.deepEqual(detachedOf(sheet.rootTopic).map((t) => t.id), ['note'], 'no free Boundary is left floating');
  const back = boundariesOf(sheet.rootTopic).map((b) => [b.entry.title, b.ids.join(' ')]).sort();
  assert.deepEqual(back, [['Doctors', 'j y z'], ['Just Y', 'y'], ['Round RA itself', 'ra']]);
}
{
  // The sizes the screen lays out count, not guessed ones: a tree far larger than it would be guessed is in its Boundary.
  const sheet = academic();
  delete sheet.relationships;
  findTopic(sheet.rootTopic, 'ra')!.boundaries = [{ id: 'out', range: '(0,0)', title: 'J', formaIds: ['j'] }];
  const sizes: Sizes = (root) => new Map(detachedOf(root).filter((t) => !isFreeFrame(t)).map((t) => {
    const p = positionOf(t)!, at = t.id === 'j' ? { x: p.x - 50, y: p.y - 400, w: 900, h: 800 } : { x: p.x - 40, y: p.y - 18, w: 80, h: 36 };
    return [t.id, { own: at, at }];
  }));
  const file = fileWith(readMap(newFormaPage()), 'RA', branchesOf(sheet, 'ra')!, sizes);
  const root = file.sheets[0].rootTopic;
  const [j, y] = ['j', 'y'].map((id) => sizes(root).get(id)!.at);
  const f = savedArea(freeFrames(root)[0]);
  assert.ok(encloses(f, j), 'round the whole of the large tree: ' + JSON.stringify([f, j]));
  assert.ok(y.y >= j.y + j.h && !holds(f, y), 'the next tree is under it and outside');
  takeBranches(sheet, 'ra');
  findTopic(sheet.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: root.id };
  bringIn(sheet, 'ra', readMap(writeMap(file, 'forma')).sheets[0], sizes);
  assert.deepEqual(boundariesOf(sheet.rootTopic).map((b) => [b.entry.title, b.ids]), [['J', ['j']]]);
}
{
  // What the screen cannot measure for another file (a picture, a board, a Gantt in the tree) is guessed on the way back.
  const sheet = academic();
  takeBranches(sheet, 'ra');
  findTopic(sheet.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: 'raRoot' };
  const file = { id: 's2', rootTopic: { id: 'raRoot', title: '', formaPage: { created: '' }, children: { detached: [
    { id: 'F', title: 'F', position: { x: 0, y: 130 }, formaFrame: { width: 400, height: 320 } },
    { id: 'shot', title: 'shot', position: { x: 60, y: 280 }, children: { attached: [{ id: 'p', title: '![[pic.png|300x250]]', formaFile: {} }] } },
  ] } } } as unknown as RawSheet;
  // (As a screen measures it without the other file's pictures: a line of text, far above where the frame is.)
  const sizes: Sizes = () => new Map([['shot', { own: { x: 0, y: -900, w: 80, h: 36 }, at: { x: 0, y: -900, w: 80, h: 36 } }]]);
  bringIn(sheet, 'ra', file, sizes);
  assert.deepEqual(boundariesOf(sheet.rootTopic).map((b) => b.ids), [['shot']]);
}
console.log('ok - boundaries over moved branches go to the page and come back');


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
/** What a file made by Move to its own file holds: Nodes standing on its page. */
const stood = (t: RawTopic | null | undefined): string[] => detachedOf(t ?? { id: '' }).map((k) => k.id);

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
    saves: () => ({ get failures() { return state.failures; }, readOnly: state.readOnly, asFile: (sheets) => sheets, idle: async () => { if (state.failNextSave) { state.failNextSave = false; state.failures++; } } }),
    restartUndo: () => { undo.length = 0; state.restarts++; }, named: () => null, typedIn: () => null, revealTyping: () => {},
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
  return { deps, doc, doors, stores, index, undo, log, state, racy, root, pick, last: (): string => log[log.length - 1] };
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
  // The new file is a page (owner, 2026-12-19): the Node's title is the page title, its branches stand on the page.
  assert.equal(isPage(out.rootTopic), true, 'a page, not a mind map');
  assert.deepEqual(kids(out.rootTopic), [], 'no branch of the page title');
  assert.deepEqual(detachedOf(out.rootTopic).map((t) => t.id), ['j', 'y'], 'the branches are its content');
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

  // A note put on the page meanwhile floats here again, and not on top of what floats here (placed by the screen's layout).
  await doors.moveOut('ra');
  const pageFile = doorOf(ra())!.file;
  const withNote = await stores.open(pageFile);
  withNote.edit((d) => {
    const r = d.sheets[0].rootTopic;
    r.children!.detached = [...detachedOf(r), { id: 'memo', title: 'Memo', formaNote: true, position: { x: 0, y: 300 }, notes: { plain: { content: 'memo' } } }];
    return true;
  });
  await withNote.idle();
  stores.release(withNote);
  const drawn: string[] = [];
  h.deps.layout = (r) => { drawn.push('layout'); return detachedOf(r).map((t) => ({ id: t.id, x: (t.position as { x: number }).x - 50, y: (t.position as { y: number }).y - 20, w: 100, h: 40, parentId: null })) as never; };
  await doors.bringBack('ra');
  assert.deepEqual(kids(ra()), ['j', 'y'], 'the Nodes of the page are branches again');
  const memo = findTopic(root(), 'memo')!;
  assert.ok(detachedOf(root()).includes(memo), 'the note floats here');
  assert.ok(drawn.length > 0, 'placed with the screen\'s layout');
  assert.ok((memo.position as { y: number }).y >= 300 + 40, `not on top of the note that is here: ${JSON.stringify(memo.position)}`);
  detachedOf(root()).splice(detachedOf(root()).indexOf(memo), 1);
  delete h.deps.layout;
  assert.equal(text(doc.sheets), original, 'then as it was');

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
  assert.deepEqual(stood(sheetOf(map.get(open)?.bytes)?.rootTopic), ['old', 'p1'], 'the file keeps them');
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
{
  // A free frame on the file's page: its trees are branches here, with a boundary of that name round them; it floats here
  // itself only when a note is in it too, or when nothing was.
  const sheet = academic();
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  takeBranches(sheet, 'ra');
  ra[DOOR_KEY] = { file: 'RA.forma', id: 'raRoot' };
  const tree = (id: string, x: number, y: number): RawTopic => ({ id, title: id, position: { x, y }, children: { attached: [{ id: `${id}1`, title: 'x' }] } });
  const frame = (id: string, x: number, y: number, h: number): RawTopic => ({ id, title: id, position: { x, y }, formaFrame: { width: 300, height: h } });
  const file = { id: 's2', rootTopic: { id: 'raRoot', title: '', formaPage: { created: '' }, children: { detached: [
    tree('a', 100, 100), tree('b', 100, 200), tree('c', 100, 400), tree('d', 900, 500), { id: 'n', title: 'note', formaNote: true, position: { x: 100, y: 450 } },
    frame('Phase 1', 50, 50, 200), frame('Phase 2', 50, 350, 200), frame('Empty', 2000, 50, 200),
  ] } } } as unknown as RawSheet;
  assert.equal(bringIn(sheet, 'ra', file), true);
  assert.deepEqual(attached(ra).map((t) => t.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(boundariesOf(sheet.rootTopic).map((b) => [b.entry.title, b.ids]), [['Phase 1', ['a', 'b']], ['Phase 2', ['c']]]);
  assert.deepEqual(detachedOf(sheet.rootTopic).map((t) => t.id).filter((id) => id !== 'note'), ['n', 'Phase 2', 'Empty']);
}
{
  // Who is in it goes by how far a tree reaches, as on the map: a Node with a long branch out of the frame is not in it.
  const sheet = academic();
  takeBranches(sheet, 'ra');
  findTopic(sheet.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: 'raRoot' };
  const chain = (n: number): RawTopic[] => (n === 0 ? [] : [{ id: `l${n}`, title: 'a long branch that goes on', children: { attached: chain(n - 1) } }]);
  const file = { id: 's2', rootTopic: { id: 'raRoot', title: '', formaPage: { created: '' }, children: { detached: [
    { id: 'long', title: 'long', position: { x: 200, y: 100 }, children: { attached: chain(5) } }, { id: 'short', title: 'short', position: { x: 200, y: 200 } },
    { id: 'F', title: 'F', position: { x: 50, y: 50 }, formaFrame: { width: 300, height: 200 } },
  ] } } } as unknown as RawSheet;
  bringIn(sheet, 'ra', file);
  assert.deepEqual(boundariesOf(sheet.rootTopic).map((b) => b.ids), [['short']]);
}
{
  // A picture (placed by its corner) in it with a tree: the frame floats here. Two round the same trees: both names stay.
  const back = (...detached: unknown[]): RawTopic => {
    const sheet = academic();
    takeBranches(sheet, 'ra');
    findTopic(sheet.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: 'raRoot' };
    bringIn(sheet, 'ra', { id: 's2', rootTopic: { id: 'raRoot', title: '', formaPage: { created: '' }, children: { detached } } } as unknown as RawSheet);
    return sheet.rootTopic;
  };
  const frame = (title: string, x: number, y: number, width: number, height: number): unknown => ({ id: `F${width}`, title, position: { x, y }, formaFrame: { width, height } });
  const tree = (id: string, x: number, y: number): unknown => ({ id, title: id, position: { x, y } });
  assert.deepEqual(boundariesOf(back(frame('Small', 80, 80, 110, 80), { id: 'fold', title: 'fold', branch: 'folded', position: { x: 130, y: 120 }, children: { attached: [{ id: 'k1', title: 'a long name under it' }, { id: 'k2', title: 'and another' }] } })).map((b) => b.ids), [['fold']]);
  const a = back(frame('Trip', 84, 170, 340, 320), { id: 'pic', title: '![[pic.png|300x169]]', formaFile: {}, position: { x: 100, y: 200 } }, tree('Train', 150, 430));
  assert.deepEqual(detachedOf(a).map((t) => t.id).filter((id) => id !== 'note'), ['F340', 'pic']);
  const names = (inner: string, outer = 'Trip'): unknown => boundariesOf(back(frame(inner, 80, 80, 200, 200), frame(outer, 50, 50, 400, 400), tree('Train', 180, 120), tree('Bus', 180, 200))).map((b) => [b.entry.title, b.ids]);
  assert.deepEqual([names(''), names('Day 1'), names('Trip'), names('Day 1', '')], [[['Trip', ['Train', 'Bus']]], [['Trip / Day 1', ['Train', 'Bus']]], [['Trip', ['Train', 'Bus']]], [['Day 1', ['Train', 'Bus']]]]);
}
{
  // A mind map with a frame: what floats on it is placed clear of what is here, as one group; a tree left of the centre keeps the side it grows on, on a page too.
  const map = (...more: unknown[]): RawSheet => ({ id: 's2', rootTopic: { id: 'raRoot', title: 'RA', children: { attached: [{ id: 'x1', title: 'x' }], detached: [
    { id: 'west', title: 'west', position: { x: -400, y: 0 }, children: { attached: [{ id: 'w1', title: 'x' }] } }, { id: 'lone', title: 'lone', position: { x: -400, y: 50 } }, ...more,
  ] } } } as unknown as RawSheet);
  const F = { id: 'F', title: 'F', position: { x: -700, y: -50 }, formaFrame: { width: 400, height: 200 } };
  assert.deepEqual([floatsOf(map()), floatsOf(map(F))], [[], ['west', 'lone', 'F']]);
  const page = { id: 's', rootTopic: { id: 'r', title: '', formaPage: { created: '' }, children: { detached: [{ id: 'ra', title: 'RA', position: { x: 50, y: 100 }, [DOOR_KEY]: { file: 'RA.forma', id: 'raRoot' } }] } } } as unknown as RawSheet;
  assert.equal(bringIn(page, 'ra', map(F)), true);
  assert.deepEqual(['west', 'lone'].map((id) => findTopic(page.rootTopic, id)!.growSide), ['left', undefined]);
  const home = academic();
  takeBranches(home, 'ra');
  findTopic(home.rootTopic, 'ra')![DOOR_KEY] = { file: 'RA.forma', id: 'raRoot' };
  bringIn(home, 'ra', map(F));
  assert.equal(findTopic(home.rootTopic, 'west')!.growSide, undefined, 'the same side here: nothing is saved');
}
console.log('ok - bringing back a page with frames');

// The move itself (B6): a Summary over the branches is told and nothing moves; a Boundary goes along. A door made to a
// file that exists still leaves framed branches under the Node.
void (async () => {
  const vault = memoryVault();
  const sheet = academic();
  delete sheet.relationships;
  const ra = findTopic(sheet.rootTopic, 'ra')!;
  ra.summaries = [{ id: 's', range: '(0,1)', topicId: 'sum' }];
  ra.children!.summary = [{ id: 'sum', title: 'Both doctors' }];
  findTopic(sheet.rootTopic, 'pub')!.boundaries = [{ id: 'b', range: '(0,0)', title: 'Papers', formaIds: ['p1'] }];
  sheet.rootTopic.children!.attached!.push({ id: 'own', title: 'Own', boundaries: [{ id: 'm', range: 'master' }], children: { attached: [{ id: 'o1', title: 'o' }] } });
  vault.map.set('More.forma', { bytes: withFile('more', 'More', []), mtime: 1 });
  vault.map.set('Academic.forma', { bytes: writeMap({ sheets: [sheet], entries: {} }, 'forma'), mtime: 1 });
  vault.map.set('Other.forma', { bytes: withFile('other', 'Other', []), mtime: 1 });
  const h = harness(vault, 'Academic.forma');
  const at = (id: string): RawTopic => findTopic(h.root(), id)!;
  const before = text(h.doc.sheets);
  await h.doors.moveOut('ra');
  assert.equal(h.last(), 'Forma: not moved: a Summary is about these branches, and a page has no place for it. Drag the Summary away or delete it first');
  assert.equal(text(h.doc.sheets), before, 'nothing moved');
  assert.equal(vault.map.has('RA.forma'), false, 'and no file was made');
  await h.pick('pub', 'Other.forma');
  assert.equal(doorOf(at('pub'))?.file, 'Other.forma');
  assert.deepEqual(kids(at('pub')), ['p1'], 'framed branches stay under the door');
  assert.equal(boundariesOf(h.root()).length, 2);
  await h.pick('own', 'More.forma');
  assert.deepEqual(kids(at('own')), [], 'a frame round the Node itself stays on it: its branches go to the file');
  h.doors.remove('pub');
  await h.doors.moveOut('pub');
  const file = sheetOf(vault.map.get(`${doorOf(at('pub'))!.file}`)?.bytes)!;
  assert.deepEqual(freeFrames(file.rootTopic).map((f) => f.title), ['Papers']);
  assert.equal(at('pub').boundaries, undefined);
  console.log('ok - moving a branch with a Summary or a Boundary');
})();
