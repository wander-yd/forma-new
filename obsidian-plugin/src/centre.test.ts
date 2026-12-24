// Turning a mind map into a page and back (src/centre.ts, docs/design/page-space.md PG4b). Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from './xmind';
import { isPage, pageOf } from './page';
import { type Box, drawnPlace, layoutTree, PAGE } from './layout';
import { CENTRE_KEY, UNDER_TITLE, canTurnBack, canTurnIntoPage, centreOf, hubOf, turnBack, turnIntoPage } from './centre';
import { areasOf, tabAreas } from './areas';
import { capture, inboxOf, uncapture } from './capture';
import { isBalanced } from './sides';
import { sprintColumns, sprintRows } from './sprint/cards';
import { sprintReads } from './sprint/reads';
import { SPRINTS_KEY } from './sprint/model';

const measure = (t: string): { w: number; h: number } => ({ w: 20 + t.length * 8, h: 30 });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const NOW = new Date('2026-12-19T09:00:00Z');

/** A Life-like map: a central Node with notes and a right-number, four main branches, and floating things on both sides. */
const life = (): RawTopic => ({
  id: 'root', class: 'topic', title: 'Life', structureClass: 'org.xmind.ui.map.unbalanced', labels: ['x'],
  extensions: [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '3' }] }],
  children: {
    attached: [
      { id: 'health', title: 'Health', formaColour: 2, children: { attached: [{ id: 'run', title: 'Run', formaTask: { sprint: 'now' } }] } },
      { id: 'work', title: 'Work', children: { attached: [{ id: 'tax', title: 'Tax', formaTask: { sprint: 'now', status: 'wip' } }] } },
      { id: 'money', title: 'Money' },
      { id: 'home', title: 'Home' },
    ],
    detached: [
      { id: 'right', title: 'Right', position: { x: 400.5, y: -100 }, children: { attached: [{ id: 'r1', title: 'R1' }] } },
      { id: 'left', title: 'Left', position: { x: -400, y: 50.5 }, children: { attached: [{ id: 'l1', title: 'L1' }] } },
      { id: 'loose', title: 'Loose' },
    ],
  },
});
const sheetOf = (root: RawTopic): RawSheet => ({ id: 's', [SPRINTS_KEY]: [{ id: 'now', name: 'Now', start: '2026-12-14', end: '2026-12-27' }], rootTopic: root } as RawSheet);

// ---- a mind map becomes a page: the root is the page, the central Node stands on it with its branches on both sides
{
  const root = life();
  const boxes = layoutTree(root, measure);
  assert.equal(canTurnIntoPage(root), true);
  assert.equal(canTurnBack(root), false, 'a mind map cannot be turned back');
  const id = turnIntoPage(root, boxes, NOW)!;
  assert.ok(id && id !== 'root', 'the central Node has a new id');
  assert.equal(root.id, 'root', 'the page keeps the old root id (sync recognises the same map)');
  assert.equal(isPage(root), true);
  assert.deepEqual(pageOf(root), { created: NOW.toISOString() });
  assert.equal(root.title, '', 'the title is empty: the file name shows in grey and the file is not renamed');
  assert.equal(attached(root).length, 0, 'the page has no branches of its own');
  const c = centreOf(root)!;
  assert.equal(c.id, id);
  assert.equal(c.title, 'Life');
  assert.equal(c[CENTRE_KEY], 1);
  assert.equal(isBalanced(c), true, 'it keeps both sides');
  assert.deepEqual(c.labels, ['x'], 'everything the root had went with it');
  assert.equal(c.structureClass, 'org.xmind.ui.map.unbalanced');
  assert.deepEqual(attached(c).map((t) => t.id), ['health', 'work', 'money', 'home'], 'its main branches, in order');
  assert.equal(attached(c)[0].formaColour, 2, 'a branch keeps its colour');
  assert.equal(c.formaPage, undefined);
  assert.deepEqual(detachedOf(root).map((t) => t.id).sort(), [id, 'left', 'loose', 'right'].sort());
  assert.equal(detachedOf(c).length, 0);
  assert.equal(hubOf(root), c);
  console.log('ok - a mind map turns into a page');
}

// ---- a map that keeps every branch on the right stays that way (no balanced split)
{
  const root = life();
  root.structureClass = 'org.xmind.ui.logic.right';
  turnIntoPage(root, layoutTree(root, measure), NOW);
  const c = centreOf(root)!;
  assert.equal(isBalanced(c), false, 'not balanced');
  const sides = layoutTree(root, measure).filter((b) => b.parentId === c.id).map((b) => b.side);
  assert.deepEqual(sides, [1, 1, 1, 1], 'all on the right');
  const back = clone(root);
  turnBack(back);
  assert.equal(back.structureClass, 'org.xmind.ui.logic.right', 'turned back, the structure is as it was');
  console.log('ok - a right-only map stays right-only');
}

// ---- it looks the same: every box is where it was, all moved by one amount, the top-left corner under the title
{
  const root = life();
  const before = layoutTree(root, measure);
  const was = new Map(before.map((b) => [b.id, b]));
  turnIntoPage(root, before, NOW);
  const after = layoutTree(root, measure);
  const now = new Map(after.map((b) => [b.id, b]));
  const title = after.find((b) => b.page)!;
  assert.deepEqual([title.x, title.y], [0, 0], 'the title is at the origin');
  const left = Math.min(...before.map((b) => b.x)), top = Math.min(...before.map((b) => b.y));
  const dx = -left, dy = UNDER_TITLE - top;
  assert.ok(UNDER_TITLE >= PAGE.below, 'there is room for the title');
  for (const b of before) {
    if (b.id === 'root') continue;
    const m = now.get(b.id)!;
    assert.ok(m, `${b.id} is drawn`);
    assert.deepEqual([m.x - dx, m.y - dy, m.side, m.w, m.h], [b.x, b.y, b.side, b.w, b.h], `${b.id} stands where it stood (moved with the rest)`);
  }
  const c = was.get('root')!, cn = now.get(centreOf(root)!.id)!;
  assert.deepEqual([cn.x - dx, cn.y - dy, cn.w, cn.h], [c.x, c.y, c.w, c.h], 'the central Node too');
  const boxesNow = after.filter((b) => !b.page);
  assert.equal(Math.min(...boxesNow.map((b) => b.x)), 0, 'the left edge is at the left of the page');
  assert.equal(Math.min(...boxesNow.map((b) => b.y)), UNDER_TITLE, 'the top edge is under the title');
  assert.ok(boxesNow.every((b: Box) => b.y >= title.y + title.h), 'nothing is on the title');
  // The Node left of the centre still grows left, the one right of it right.
  assert.ok(now.get('l1')!.x < now.get('left')!.x, 'a Node that grew left grows left');
  assert.ok(now.get('r1')!.x > now.get('right')!.x);
  console.log('ok - the map looks as it did, under the title');
}

// ---- a floating Node with no position (an old file) keeps its place
{
  const root = life();
  const boxes = layoutTree(root, measure);
  const loose = boxes.find((b) => b.id === 'loose')!;
  turnIntoPage(root, boxes, NOW);
  const dy = UNDER_TITLE - Math.min(...boxes.map((b) => b.y));
  assert.ok(findTopic(root, 'loose')!.position, 'it was given the place it was drawn at');
  const again = layoutTree(root, measure).find((b) => b.id === 'loose')!;
  assert.equal(again.y - dy, loose.y);
  console.log('ok - a floating Node without a position keeps its place');
}

// ---- there and back: the file is what it was (positions apart: they are the same again)
{
  const root = life();
  const orig = clone(root);
  turnIntoPage(root, layoutTree(root, measure), NOW);
  assert.equal(canTurnBack(root), true);
  assert.equal(turnBack(root), 'root');
  assert.equal(isPage(root), false);
  // the Node with no position got one; everything else is as it was
  const expect = clone(orig);
  const loose = findTopic(root, 'loose')!;
  assert.ok(loose.position);
  delete loose.position;
  assert.deepEqual(root, expect, 'the same map back');
  console.log('ok - there and back leaves the map as it was');
}

// ---- back: the other things on the page move round the centre again; the title is not kept; old branches are not lost
{
  const root = life();
  turnIntoPage(root, layoutTree(root, measure), NOW);
  const c = centreOf(root)!;
  c.position = { x: 1000, y: 700 };
  findTopic(root, 'right')!.position = { x: 1400.5, y: 600 };
  root.title = 'Plan';
  root.children!.attached = [{ id: 'old', title: 'Old branch' }];
  turnBack(root);
  assert.equal(root.title, 'Life', 'the central Node\'s title is the root\'s again');
  assert.deepEqual(findTopic(root, 'right')!.position, { x: 400.5, y: -100 }, 'a floating Node is placed from the central Node');
  assert.deepEqual(attached(root).map((t) => t.id), ['health', 'work', 'money', 'home', 'old'], 'a branch an old Forma put on the title is added after the others');
  console.log('ok - turning back: places, title and old branches');
}

// ---- turned back from a page whose central Node's tree was moved down: the rest keeps the place it is SEEN to have from it
{
  const root = life();
  turnIntoPage(root, layoutTree(root, measure), NOW);
  const c = centreOf(root)!;
  c.position = { x: 500, y: -300 }; // high up: its tree is drawn lower (layout.ts keepOnPage)
  const before = new Map(layoutTree(root, measure).map((b) => [b.id, b]));
  const mid = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const seen = mid(before.get(c.id)!);
  assert.ok(seen.y > 0, 'the tree was moved');
  const note = detachedOf(root).find((t) => t !== c)!.id;
  const was = { x: mid(before.get(note)!).x - seen.x, y: mid(before.get(note)!).y - seen.y };
  turnBack(root, (t) => drawnPlace(layoutTree(root, measure), t));
  const after = new Map(layoutTree(root, measure).map((b) => [b.id, b]));
  const now = { x: mid(after.get(note)!).x - mid(after.get('root')!).x, y: mid(after.get(note)!).y - mid(after.get('root')!).y };
  assert.ok(Math.abs(now.x - was.x) < 1 && Math.abs(now.y - was.y) < 1, `${JSON.stringify(now)} was ${JSON.stringify(was)}`);
  console.log('ok - turning back keeps what is seen around the central Node');
}

// ---- only when it makes sense
{
  const root = life();
  assert.equal(turnBack(root), null, 'a mind map: nothing to turn back');
  turnIntoPage(root, layoutTree(root, measure), NOW);
  assert.equal(turnIntoPage(root, [], NOW), null, 'a page is not turned into a page');
  assert.equal(canTurnIntoPage(root), false);
  // A copy of the central Node makes two: which one is the centre? Neither, so no way back (the tabs still read both).
  const c = centreOf(root)!;
  root.children!.detached = [...detachedOf(root), { ...clone(c), id: 'copy' }];
  assert.equal(centreOf(root), null);
  assert.equal(canTurnBack(root), false);
  assert.equal(turnBack(root), null);
  // A page that was never a map has none.
  assert.equal(centreOf({ id: 'p', title: '', formaPage: { created: '' }, children: { detached: [{ id: 'n', title: 'N' }] } }), null);
  assert.equal(hubOf({ id: 'p', title: '', formaPage: { created: '' } }), null, 'a plain page has no main branches');
  console.log('ok - turning needs the right kind of space');
}

// ---- the main branches are still the areas: tabs, Inbox, Sprint rows
{
  const root = life();
  turnIntoPage(root, layoutTree(root, measure), NOW);
  const ids = areasOf(root).map((t) => t.id);
  const at = ids.indexOf('health');
  assert.deepEqual(ids.slice(at, at + 4), ['health', 'work', 'money', 'home'], 'the central Node\'s main branches are areas, in their order, where the Node stands among the others');
  assert.ok(!ids.includes(centreOf(root)!.id));
  assert.ok(ids.includes('loose') && ids.includes('right') && ids.includes('left'), 'so are the other Nodes on the page');
  assert.ok(tabAreas(root).some((t) => t.id === 'health'), 'a main branch with branches has its tab');
  console.log('ok - main branches are the areas of the page');
}

// ---- quick capture: the Inbox is a main branch of the central Node
{
  const root = life();
  turnIntoPage(root, layoutTree(root, measure), NOW);
  const c = centreOf(root)!;
  const had = detachedOf(root).length;
  const got = capture(root, 'Buy milk', null)!;
  assert.equal(detachedOf(root).length, had, 'no Node is made on the page');
  const inbox = attached(c).find((t) => t.title === 'Inbox')!;
  assert.ok(inbox, 'the Inbox is a main branch of the central Node');
  assert.equal(got.branchId, inbox.id);
  assert.equal(inboxOf(root), inbox.id, 'the same one the next time');
  assert.equal(uncapture(root, got), true);
  assert.ok(!attached(c).some((t) => t.title === 'Inbox'), 'taking the capture back takes the Inbox it made');
  // a page without a central Node is as it was: the Inbox stands on the page
  const plain: RawTopic = { id: 'p', title: '', formaPage: { created: '' }, children: { detached: [{ id: 'n', title: 'N', position: { x: 0, y: 100 } }] } };
  capture(plain, 'x', null);
  assert.ok(detachedOf(plain).some((t) => t.title === 'Inbox'));
  console.log('ok - quick capture goes to the main branches');
}

// ---- Sprint: the rows are the main branches, as before turning
{
  const as = (root: RawTopic): RawSheet => sheetOf(root);
  const map = life();
  const rowsBefore = sprintRows(as(map), 'now').map((r) => [r.title, r.columns.backlog.concat(r.columns.wip, r.columns.done).map((c) => c.topic.id)]);
  const colsBefore = sprintColumns(as(map), 'now').wip.map((c) => c.topic.id);
  const page = life();
  turnIntoPage(page, layoutTree(page, measure), NOW);
  const rowsAfter = sprintRows(as(page), 'now').map((r) => [r.title, r.columns.backlog.concat(r.columns.wip, r.columns.done).map((c) => c.topic.id)]);
  assert.deepEqual(rowsAfter, rowsBefore, 'the same rows with the same cards');
  assert.deepEqual(sprintColumns(as(page), 'now').wip.map((c) => c.topic.id), colsBefore);
  // a box redraws when a branch under the central Node changes, and not for what is no card
  const text = (r: RawTopic): string => sprintReads(as(r), ['now']).get('now')!;
  const base = text(page);
  const edited = clone(page);
  findTopic(edited, 'health')!.title = 'Health 2';
  assert.notEqual(text(edited), base, 'a main branch is retitled: its row says so');
  const quiet = clone(page);
  findTopic(quiet, 'home')!.title = 'Home 2';
  assert.equal(text(quiet), base, 'a branch with no card is retitled: nothing to redraw');
  console.log('ok - Sprint rows follow the main branches');
}

// ---- a tree in a free frame grows on the side it grew on, left of the central Node too
{
  const root: RawTopic = { id: 'p', title: '', formaPage: { created: '' }, children: { detached: [
    { id: 'c', title: 'Life', position: { x: 900, y: 300 }, [CENTRE_KEY]: 1 } as RawTopic,
    { id: 't', title: 'T', position: { x: 200, y: 300 }, children: { attached: [{ id: 't1', title: 'T1' }] } },
    { id: 'u', title: 'U', position: { x: 200, y: 700 }, children: { attached: [{ id: 'u1', title: 'U1' }] } },
    { id: 'f', title: 'F', position: { x: 100, y: 250 }, formaFrame: { width: 300, height: 100 } } as RawTopic,
  ] } };
  turnBack(root);
  const boxes = layoutTree(root, measure), x = (id: string): number => boxes.find((b) => b.id === id)!.x;
  assert.ok(x('t1') > x('t'), 'in the frame: still to the right');
  assert.ok(x('u1') < x('u'), 'outside one: as ever');
  console.log('ok - a tree in a frame keeps its side');
}
