// Add view (docs/design/add-view.md, V3): what a box beside a branch is in the file, what it says when it has no board, where
// a new one goes, and that no number of the map changes with it. Run with `npm test`.
import assert from 'node:assert/strict';
import type { Box } from '../layout';
import { expandDoc, foldDoc } from '../store/fold';
import { makeDoc, takeDoc } from '../store/makedoc';
import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { deleteTopics } from '../edit';
import { cut, duplicate, paste } from '../paste';
import { entriesIn } from '../search/entries';
import { placesIn } from '../note/linkindex';
import { turnBack, turnIntoPage } from '../centre';
import { bringIn } from '../doormove';
import { DOOR_KEY } from '../doorkey';
import { SPRINTS_KEY } from '../sprint/model';
import { floatKind } from '../floating';
import { frameScale, openGantts, setFrameScale } from '../gantt/open';
import { addDaywheelBox } from '../planner/box';
import { openFrames } from './frame';
import { belowPage } from '../placement';
import { isViewBox } from '../viewbox';
import { NO_FILTER, candidates, sprintColumns, sprintTally } from '../sprint/cards';
import { canDropIntoBoard, canDropOnCard, dropNodesIntoBoard, dropNodesOnCard } from './objectcards';
import { objectBoard } from './projection';
import { badgeMap, progressOf, rolledStatus, statusOf } from './model';
import {
  addView, besideBranch, canAddView, placeView, problemWords, setViewDaywheelLook, setViewDaywheelSize, setViewDisplay, settleViews, sourceName, viewBoxes, viewDaywheel, viewDisplay, viewFrames, viewProblem, viewScale, viewSource,
} from './branchview';

const task = (id: string, status: string, kids: RawTopic[] = []): RawTopic =>
  ({ id, title: id, formaTask: { status }, ...(kids.length ? { children: { attached: kids } } : {}) });
const make = (): RawSheet => ({ id: 's', title: 'Map', rootTopic: { id: 'root', title: 'Root', children: {
  attached: [
    { id: 'thesis', title: '**Thesis**\nsecond line', children: { attached: [
      { id: 'write', title: 'Write', children: { attached: [task('draft', 'wip'), task('edit', 'backlog', [task('spell', 'done'), task('refs', 'backlog')])] } },
      { id: 'read', title: 'Read', children: { attached: [task('paper', 'done')] } },
      task('email', 'backlog'),
    ] } },
    { id: 'home', title: 'Home', children: { attached: [task('clean', 'backlog')] } },
    { id: 'ref', title: 'Ref', formaTask: { kind: 'reference' }, children: { attached: [{ id: 'inref', title: 'In ref' }] } },
  ],
  detached: [{ id: 'note', title: '', position: { x: 0, y: 900 }, formaNote: true, notes: { plain: { content: 'words' } } } as RawTopic],
} } }) as RawSheet;
const at = { x: 10.04, y: 20 };

{ // The field, and only what differs from a new board's defaults.
  const sheet = make(), root = sheet.rootTopic;
  assert.deepEqual(['root', 'thesis', 'draft', 'note', 'ref', 'inref', 'nothing'].map((id) => canAddView(root, id)), [true, true, true, false, false, false, false]);
  assert.equal(addView(sheet, 'note', 'kanban', at), null);
  assert.equal(detachedOf(root).length, 1, 'nothing written');
  const t = addView(sheet, 'thesis', 'kanban', at, 'box')!;
  assert.deepEqual(t, { id: 'box', title: 'Thesis · Kanban view', position: { x: 10, y: 20 }, formaView: { of: 'thesis', as: 'kanban', display: { grouping: 'all', style: 'top' } } });
  assert.deepEqual(viewBoxes(root), [t]);
  assert.equal(canAddView(root, 'box'), false, 'a box has no view of its own');
  assert.deepEqual([isViewBox(t), floatKind(t)], [true, 'view']);
  placeView(t, { x: -3.26, y: 7 });
  assert.deepEqual(t.position, { x: -3.3, y: 7 });

  // Its Display is its own; what a newer Forma keeps in the field stays.
  Object.assign(t.formaView as object, { later: 1 });
  assert.equal(setViewDisplay(t, { compact: true, width: 700 }), true);
  assert.equal(setViewDisplay(t, { compact: true }), false, 'the same again changes nothing');
  assert.deepEqual(t.formaView, { of: 'thesis', as: 'kanban', later: 1, width: 700, display: { grouping: 'all', style: 'top', compact: true } });
  assert.deepEqual([viewDisplay(t).open, viewDisplay(t).width, viewDisplay(t).compact], [true, 700, true]);
  assert.equal(findTopic(root, 'thesis')!.formaKanban, undefined, 'the branch is not touched');
  assert.equal(setViewDisplay(t, { compact: false, width: null, grouping: 'auto', style: 'left' }), true);
  assert.deepEqual(t.formaView, { of: 'thesis', as: 'kanban', later: 1 });
}

{ // Its name follows the branch; when that is gone it says so, with the name it had.
  const sheet = make(), root = sheet.rootTopic;
  const t = addView(sheet, 'thesis', 'kanban', at, 'box')!;
  findTopic(root, 'thesis')!.title = 'PhD';
  settleViews(root);
  assert.deepEqual([t.title, sourceName(root, t), viewProblem(root, t)], ['PhD · Kanban view', 'PhD', null]);
  const thesis = findTopic(root, 'thesis')!;
  deleteTopics(root, ['thesis']);
  settleViews(root);
  assert.equal(viewProblem(root, t), 'gone');
  assert.equal(problemWords(root, t, 'gone'), 'PhD was deleted');
  // Cut and pasted, or undone: the id is the same and the board is back.
  findTopic(root, 'home')!.children!.attached!.push(thesis);
  assert.equal(viewProblem(root, t), null);
  thesis.formaTask = { kind: 'reference' };
  assert.equal(problemWords(root, t, viewProblem(root, t)!), 'PhD is Reference: no tasks here');
  (t.formaView as Record<string, unknown>).of = 'note';
  assert.equal(problemWords(root, t, viewProblem(root, t)!), 'No tasks here');
  (t.formaView as Record<string, unknown>).file = 'Other.forma';
  assert.equal(problemWords(root, t, viewProblem(root, t)!), 'This view is in another Forma space');
  t.formaView = { of: 'thesis', as: 'timeline' };
  assert.equal(problemWords(root, t, viewProblem(root, t)!), 'Update Forma to see this view');
  t.formaView = { as: 'kanban' };
  assert.equal(viewProblem(root, t), 'gone', 'a damaged field is still a box');
}

{ // The branch shows an .md, or is in one: the box has its board while the file's words are here, and says so while they are not.
  for (const of of ['thesis', 'write']) {
    const sheet = make(), root = sheet.rootTopic;
    const t = addView(sheet, of, 'kanban', at, 'box')!, file = 'thesis';
    const made = makeDoc(sheet, file, 'Notes/Plan.md', 'Life.forma', 'Life.forma', { resolve: () => null, textFor: (p) => p }, () => 1)!;
    takeDoc(sheet, made.sheet, file);
    assert.equal(viewProblem(root, t), null, of);
    const title = t.title;
    foldDoc(sheet, findTopic(root, file)!);
    settleViews(root);
    assert.deepEqual([viewProblem(root, t), problemWords(root, t, 'away'), t.title], ['away', 'Plan.md is not here now', title], of);
    expandDoc(sheet, findTopic(root, file)!, made.text, 2);
    assert.equal(viewProblem(root, t), null, `${of}: the file is back`);
  }
}

{ // A box that got a Node under it in a Forma that does not know it is drawn as that Node: nothing is hidden.
  const sheet = make(), root = sheet.rootTopic;
  const t = addView(sheet, 'thesis', 'kanban', at, 'box')!;
  t.children = { attached: [{ id: 'lostnode', title: 'Typed in 0.5.20' }] };
  assert.deepEqual(viewBoxes(root), []);
  assert.ok(entriesIn(root).some((e) => e.id === 'lostnode'), 'and search finds what is in it');
}

{ // No number of the map changes with a box beside it, also one of the central Node.
  const sheet = make(), root = sheet.rootTopic;
  const numbers = ({ rootTopic: root }: RawSheet): unknown => ({
    search: entriesIn(root), rolled: ['root', 'thesis', 'write', 'home'].map((id) => [rolledStatus(findTopic(root, id)!), progressOf(findTopic(root, id)!)]),
    board: objectBoard(root, 'root', 'all'), badges: [...badgeMap(root)],
    pinned: sprintTally(sheet, 'sp'), add: candidates(sheet, 'sp', NO_FILTER).map((c) => c.topic.id),
  });
  (findTopic(root, 'draft')!.formaTask as Record<string, unknown>).sprint = 'sp';
  const before = JSON.parse(JSON.stringify(numbers(sheet)));
  addView(sheet, 'root', 'kanban', at);
  addView(sheet, 'thesis', 'kanban', at);
  const after = JSON.parse(JSON.stringify(numbers(sheet)));
  delete before.board.scope; delete after.board.scope; // (the central Node itself holds the boxes)
  assert.deepEqual(after, before);
}

{ // Copying the branch makes new Nodes: the box stays with the first one. Cut and pasted, it is the same Node.
  const sheet = make(), root = sheet.rootTopic;
  const t = addView(sheet, 'thesis', 'kanban', at, 'box')!;
  const [copy] = duplicate(sheet, ['thesis']);
  assert.notEqual(copy, 'thesis');
  assert.equal((t.formaView as { of: string }).of, 'thesis');
  const clip = cut(sheet, ['thesis']);
  assert.equal(viewProblem(root, t), 'gone');
  paste(sheet, ['home'], clip);
  assert.equal(viewProblem(root, t), null);
}

{ // Beside the branch, touching nothing.
  const box = (id: string, x: number, y: number, w: number, h: number, parentId: string | null, side: 1 | -1 = 1, depth = 1): Box =>
    ({ id, x, y, w, h, parentId, side, depth, title: id, lines: [id] }) as unknown as Box;
  const map = [box('root', 0, 0, 100, 40, null, 1, 0), box('a', 200, -50, 80, 30, 'root'), box('a1', 320, -90, 80, 30, 'a', 1, 2), box('a2', 320, 10, 80, 30, 'a', 1, 2),
    box('l', -300, 0, 80, 30, 'root', -1), box('l1', -420, 0, 80, 30, 'l', -1, 2)];
  const size = { w: 800, h: 200 };
  assert.deepEqual(besideBranch(map, 'a', size), { x: 440, y: -90 }, 'right of the branch, level with its top');
  assert.deepEqual(besideBranch(map, 'l', size), { x: -1260, y: 0 }, 'left of a branch that grows left');
  assert.deepEqual(besideBranch(map, 'l', { w: 360, h: 200 }), { x: -420 - 40 - 774, y: 0 }, 'made on a phone: room for the board a desktop draws');
  assert.deepEqual(besideBranch(map, 'l', size, true), { x: 440, y: 0 }, 'a page has no room on the left; past what is on the right');
  assert.deepEqual(besideBranch([...map, box('note', 500, 60, 100, 50, null)], 'a', size), { x: 640, y: -90 }, 'outward past a note in the way');
  assert.deepEqual(besideBranch(map, 'root', size), { x: 440, y: -90 }, 'the central Node: beside the whole map');
}

{ // A Node of the branch dragged from the map into its box moves there; a board in place still refuses its own.
  const into = (ids: string[], row: string, status: 'backlog' | 'wip' | 'done', before: string | null = null): [string | null, RawTopic] => {
    const sheet = make();
    return [dropNodesIntoBoard(sheet, 'thesis', 'all', ids, row, status, before, 'inside', true), sheet.rootTopic];
  };
  assert.equal(canDropIntoBoard(make().rootTopic, 'thesis', 'all', ['draft'], 'read'), false, 'a board in place: a card drag, not this');
  let [id, root] = into(['draft'], 'write', 'done');
  assert.deepEqual([id, statusOf(findTopic(root, 'draft')!)], ['draft', 'done'], 'a card: another column');
  [id, root] = into(['draft'], 'read', 'backlog');
  assert.deepEqual([attached(findTopic(root, 'read')!).map((t) => t.id), statusOf(findTopic(root, 'draft')!)], [['paper', 'draft'], 'backlog'], 'another row');
  [id] = into(['draft'], 'write', 'wip', 'edit');
  assert.equal(id, null, 'where it is already: no undo step');
  [id, root] = into(['spell'], 'write', 'done');
  assert.deepEqual([id, attached(findTopic(root, 'write')!).map((t) => t.id)], ['spell', ['draft', 'edit', 'spell']], 'a subtask leaves its card');
  [id, root] = into(['read'], 'write', 'wip');
  assert.deepEqual([id, findTopic(findTopic(root, 'write')!, 'paper') !== null], ['read', true], 'a lane into another lane, with what is under it');
  for (const [ids, row] of [[['thesis'], 'write'], [['write'], 'write'], [['root'], 'write'], [['edit'], 'direct']] as [string[], string][]) {
    assert.equal(into(ids, row, 'wip')[0], null, `${ids} into ${row}`);
  }
  [id, root] = into(['clean', 'draft'], 'write', 'done');
  assert.deepEqual([id, attached(findTopic(root, 'write')!).map((t) => t.id).sort()], ['draft', ['clean', 'draft', 'edit']], 'with a Node from elsewhere');

  const sheet = make();
  assert.equal(canDropOnCard(sheet.rootTopic, 'thesis', 'all', ['draft'], 'edit'), false);
  assert.equal(canDropOnCard(sheet.rootTopic, 'thesis', 'all', ['spell'], 'edit', false, true), false, 'its subtask already');
  assert.equal(dropNodesOnCard(sheet, 'thesis', 'all', ['draft'], 'edit', true), 'draft');
  assert.deepEqual(attached(findTopic(sheet.rootTopic, 'edit')!).map((t) => t.id), ['spell', 'refs', 'draft']);
}
{ // A view field on a Node that is not floating on the central Node (moved into a branch by an older Forma), or that has Nodes of its own: a plain Node everywhere.
  const sheet = make(), root = sheet.rootTopic;
  const box = addView(sheet, 'thesis', 'kanban', at, 'box')!;
  assert.deepEqual([floatKind(box), isViewBox(box)], ['view', true]);
  assert.equal(entriesIn(root).some((e) => e.id === 'box') || placesIn(root).some((e) => e.id === 'box'), false, 'a box is not listed');
  box.children = { attached: [{ id: 'ann', title: 'Call Ann', formaTask: { sprint: 'now' } }] };
  assert.deepEqual([floatKind(box), isViewBox(box)], ['node', false], 'with Nodes under it: a Node');
  const sprint = { ...sheet, [SPRINTS_KEY]: [{ id: 'now', name: 'Now', start: '2026-12-14', end: '2026-12-27' }] } as RawSheet;
  assert.deepEqual(sprintColumns(sprint, 'now').backlog.map((c) => c.topic.id), ['ann'], 'and what is under it is in the Sprint');
  const moved = make(), inside = addView(moved, 'thesis', 'kanban', at, 'box')!;
  moved.rootTopic.children!.detached = detachedOf(moved.rootTopic).filter((t) => t !== inside);
  inside.title = 'Budget';
  attached(findTopic(moved.rootTopic, 'home')!).push(inside);
  assert.ok(entriesIn(moved.rootTopic).some((e) => e.id === 'box') && placesIn(moved.rootTopic).some((e) => e.id === 'box'), 'in a branch: found by search and links');
}

{ // A view of the central Node follows it through Turn into page, back, and Bring back into this map.
  const sheet = make(), root = sheet.rootTopic, box = addView(sheet, 'root', 'kanban', at, 'box')!;
  const centre = turnIntoPage(root, [{ x: 0, y: 0 }], new Date('2026-12-24T09:00:00Z'))!;
  assert.deepEqual([viewSource(box), viewProblem(root, box)], [centre, null], 'a page: the central Node standing on it');
  turnBack(root);
  assert.deepEqual([viewSource(box), viewProblem(root, box)], ['root', null], 'and back');
  const here: RawSheet = { id: 'h', title: '', rootTopic: { id: 'hub', title: 'Hub', children: { attached: [{ id: 'door', title: 'Thesis', [DOOR_KEY]: { file: 'T.forma', id: 'root' } }] } } } as RawSheet;
  assert.equal(bringIn(here, 'door', sheet), true);
  const came = findTopic(here.rootTopic, 'box')!;
  assert.deepEqual([viewSource(came), viewProblem(here.rootTopic, came)], ['door', null], 'brought back: the Node that was the door');
}
{ // A Gantt beside its branch (V4): its own scale, its own frame, and the branch untouched.
  const sheet = make(), root = sheet.rootTopic;
  assert.deepEqual(['root', 'thesis', 'draft', 'note', 'ref'].map((id) => canAddView(root, id, 'gantt')), [true, true, false, false, false], 'where there is something to list');
  assert.equal(addView(sheet, 'draft', 'gantt', at), null);
  const t = addView(sheet, 'thesis', 'gantt', at, 'box')!;
  assert.deepEqual(t, { id: 'box', title: 'Thesis · Gantt view', position: { x: 10, y: 20 }, formaView: { of: 'thesis', as: 'gantt' } });
  assert.deepEqual([viewFrames(root, 'gantt'), viewFrames(root, 'kanban'), viewProblem(root, t)], [[['box', 'thesis']], [], null]);
  assert.deepEqual([...openGantts(root, new Set())], [['box', 'thesis']]);
  assert.equal(openFrames(root, new Set()).size, 0, 'and it is no board');

  assert.equal(frameScale(t), 'months');
  assert.equal(setFrameScale(t, 'months'), false, 'the same again changes nothing');
  assert.equal(setFrameScale(t, 'weeks'), true);
  assert.deepEqual([t.formaView, viewScale(t), findTopic(root, 'thesis')!.formaGantt], [{ of: 'thesis', as: 'gantt', display: { scale: 'weeks' } }, 'weeks', undefined]);
  setFrameScale(t, 'months');
  assert.deepEqual(t.formaView, { of: 'thesis', as: 'gantt' }, 'the default is not written');
  Object.assign(t.formaView as object, { display: { later: 1 } });
  setFrameScale(t, 'quarters');
  assert.deepEqual((t.formaView as Record<string, unknown>).display, { later: 1, scale: 'quarters' }, 'what a newer Forma keeps stays');

  findTopic(root, 'thesis')!.title = 'PhD';
  settleViews(root);
  assert.equal(t.title, 'PhD · Gantt view');
  // A Gantt in place and one beside it are two frames of one Node, and the board beside it a third look.
  findTopic(root, 'thesis')!.formaGantt = { open: true };
  addView(sheet, 'thesis', 'kanban', at, 'board');
  assert.deepEqual([...openGantts(root, new Set())], [['box', 'thesis'], ['thesis', 'thesis']]);
  assert.deepEqual([...openGantts(root, new Set(['thesis']))], [['box', 'thesis']], 'navigation closes the one in place only');
  assert.deepEqual([...openFrames(root, new Set())], [['board', 'thesis']]);
  deleteTopics(root, ['thesis']);
  settleViews(root);
  assert.deepEqual([openGantts(root, new Set()).size, problemWords(root, t, viewProblem(root, t)!)], [0, 'PhD was deleted']);
}

{ // No number of the map changes with a Gantt beside it, and the central Node's one is moved with a page.
  const sheet = make(), root = sheet.rootTopic;
  const before = entriesIn(root);
  const t = addView(sheet, 'root', 'gantt', at, 'box')!;
  assert.deepEqual(entriesIn(root), before);
  const centre = turnIntoPage(root, [{ x: 0, y: 0 }], new Date('2026-12-24T09:00:00Z'))!;
  assert.deepEqual([viewSource(t), viewProblem(root, t), canAddView(root, root.id, 'gantt')], [centre, null, false], 'a page\'s title has no Gantt');
}
{ // A tall Gantt beside a branch of a page that is not open: a new Node goes under all of it.
  const sheet = make(), root = sheet.rootTopic;
  findTopic(root, 'home')!.children!.attached = Array.from({ length: 40 }, (_, i) => task(`t${i}`, 'backlog'));
  turnIntoPage(root, [{ x: 0, y: 0 }], new Date('2026-12-24T09:00:00Z'));
  addView(sheet, 'home', 'gantt', { x: 0, y: 3000 }, 'box');
  assert.ok(belowPage(root).y > 3000 + 41 * 44, `under its rows (${belowPage(root).y})`);
}
{ // Add view > Daywheel (V5): the field, its size and its look, and what a newer Forma keeps there stays.
  const sheet = make(), root = sheet.rootTopic;
  assert.deepEqual(['root', 'thesis', 'email', 'note', 'ref'].map((id) => canAddView(root, id, 'daywheel')), [true, true, true, false, false]);
  const t = addView(sheet, 'thesis', 'daywheel', at, 'box')!;
  assert.deepEqual(t, { id: 'box', title: 'Thesis · Daywheel view', position: { x: 10, y: 20 }, formaView: { of: 'thesis', as: 'daywheel' } });
  assert.deepEqual([viewProblem(root, t), viewFrames(root, 'daywheel'), viewFrames(root, 'kanban'), isViewBox(t), floatKind(t)], [null, [['box', 'thesis']], [], true, 'view']);
  assert.deepEqual([...openFrames(root, new Set()), ...openGantts(root, new Set())], [], 'no board and no Gantt are drawn in it');
  assert.deepEqual(viewDaywheel(t), { width: 720, height: 440, look: 'columns' });

  Object.assign(t.formaView as object, { later: 1 });
  assert.equal(setViewDaywheelLook(t, 'columns'), false);
  assert.equal(setViewDaywheelLook(t, 'wheel'), true);
  assert.equal(setViewDaywheelSize(t, { width: 900.4, height: 10 }), true);
  assert.equal(setViewDaywheelSize(t, { width: 900, height: 10 }), false, 'the same again changes nothing');
  assert.deepEqual(t.formaView, { of: 'thesis', as: 'daywheel', later: 1, display: { look: 'wheel' }, width: 900, height: 320 });
  assert.deepEqual(viewDaywheel(t), { width: 900, height: 320, look: 'wheel' });
  assert.deepEqual([setViewDaywheelSize(t, null), setViewDaywheelLook(t, 'columns')], [true, true]);
  assert.deepEqual(t.formaView, { of: 'thesis', as: 'daywheel', later: 1 }, 'the defaults are not written');
}

{ // A Daywheel box, beside a branch or by itself, on a page that is not open: a new Node goes under all of it.
  const sheet = make(), root = sheet.rootTopic;
  turnIntoPage(root, [{ x: 0, y: 0 }], new Date('2026-12-24T09:00:00Z'));
  const t = addView(sheet, 'home', 'daywheel', { x: 0, y: 3000 }, 'box')!;
  assert.ok(belowPage(root).y > 3440, `under the view (${belowPage(root).y})`);
  setViewDaywheelSize(t, { width: 720, height: 900 });
  assert.ok(belowPage(root).y > 3900, `under a tall one (${belowPage(root).y})`);
  addDaywheelBox(sheet, { x: 0, y: 5000 }, 'own');
  assert.ok(belowPage(root).y > 5440, `under a Daywheel box too (${belowPage(root).y})`);
}

console.log('Add view tests passed');
