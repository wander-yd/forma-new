import assert from 'node:assert/strict';
import { type RawTopic, attached, findTopic } from '../xmind';
import { objectBoard } from './projection';
import { DIRECT, type BoardScope, changeLevel, takeStatus, wouldBeLane } from './level';
import { manualOf, statusOf } from './model';

// One tree, three levels: the board's Node, a lane (Review, Writing), cards, subtasks (Scopus, PsycINFO).
const make = (): RawTopic => ({ id: 'root', children: { attached: [
  { id: 'project', title: 'Project', children: { attached: [
    { id: 'review', title: 'Review', children: { attached: [
      { id: 'search', title: 'Search', children: { attached: [{ id: 'scopus', formaTask: { status: 'done' } }, { id: 'psyc' }] } },
      { id: 'read', title: 'Read' },
    ] } },
    { id: 'write', title: 'Writing', children: { attached: [{ id: 'draft', title: 'Draft' }] } },
    { id: 'contact', title: 'Contact' },
  ] } },
  { id: 'other', title: 'Other' },
] } });
const scope: BoardScope = { id: 'project', grouping: 'auto', subtasks: 'inside' };
const ids = (t: RawTopic | null) => attached(t!).map(c => c.id);
const column = (root: RawTopic, row: string, status: 'backlog' | 'wip' | 'done'): string[] => {
  const board = objectBoard(root, 'project')!;
  const columns = row === DIRECT ? board.direct : board.lanes.find(l => l.area.id === row)!.columns;
  return columns[status].map(c => c.topic.id);
};

{
  // A cell: the Node goes under the row's Node, takes the column's status and the slot it is let go on.
  const root = make();
  assert.equal(changeLevel(root, scope, 'psyc', { to: 'cell', row: 'write', status: 'done', before: null }), 'psyc');
  assert.deepEqual(ids(findTopic(root, 'write')), ['draft', 'psyc']);
  assert.equal(statusOf(findTopic(root, 'psyc')!), 'done');
  assert.deepEqual(column(root, 'write', 'done'), ['psyc']);
  // A map Node comes in the same way, and a Node dropped after another goes right after it.
  assert.equal(changeLevel(root, scope, 'other', { to: 'cell', row: 'review', status: 'wip', before: null }), 'other');
  assert.equal(changeLevel(root, scope, 'contact', { to: 'cell', row: 'review', status: 'wip', before: null, after: 'other' }), 'contact');
  assert.deepEqual(column(root, 'review', 'wip'), ['other', 'contact']);
  // A Node with tasks of its own gets the column as its manual status.
  assert.equal(changeLevel(root, scope, 'search', { to: 'cell', row: 'write', status: 'wip', before: null }), 'search');
  assert.equal(manualOf(findTopic(root, 'search')!), 'wip');
  console.log('ok - a Node put in a cell goes under its row with the column status and slot');
}

{
  // Refused, writing nothing: a lane into Direct tasks while lanes are shown, the board's Node or one above it, a slot
  // before itself, an unknown row.
  const root = make();
  const before = JSON.stringify(root);
  assert.equal(changeLevel(root, scope, 'review', { to: 'cell', row: DIRECT, status: 'backlog', before: null }), null);
  assert.equal(changeLevel(root, scope, 'project', { to: 'cell', row: 'review', status: 'backlog', before: null }), null);
  assert.equal(changeLevel(root, scope, 'root', { to: 'cell', row: 'review', status: 'backlog', before: null }), null);
  assert.equal(changeLevel(root, scope, 'psyc', { to: 'cell', row: 'review', status: 'backlog', before: 'psyc' }), null);
  assert.equal(changeLevel(root, scope, 'psyc', { to: 'cell', row: 'nowhere', status: 'backlog', before: null }), null);
  assert.equal(changeLevel(root, scope, 'missing', { to: 'cell', row: 'review', status: 'backlog', before: null }), null);
  assert.equal(JSON.stringify(root), before);
  assert.equal(wouldBeLane(findTopic(root, 'review')!, DIRECT, 'auto'), true);
  assert.equal(wouldBeLane(findTopic(root, 'review')!, DIRECT, 'none'), false);
  assert.equal(wouldBeLane(findTopic(root, 'review')!, 'write', 'auto'), false);
  console.log('ok - changeLevel refuses what a board cannot hold and writes nothing');
}

{
  // A card: the Node becomes its last subtask.
  const root = make();
  assert.equal(changeLevel(root, scope, 'read', { to: 'card', onto: 'search' }), 'read');
  assert.deepEqual(ids(findTopic(root, 'search')), ['scopus', 'psyc', 'read']);
  assert.equal(changeLevel(root, scope, 'search', { to: 'card', onto: 'read' }), null, 'not onto one under it');
  assert.equal(changeLevel(root, scope, 'contact', { to: 'card', onto: 'project' }), null, 'not onto the board Node');
  console.log('ok - a Node put on a card is its last subtask');
}

{
  // The map: a Node under the board floats, or hangs under a map Node; nothing of the board or the tree above it moves.
  const root = make();
  assert.equal(changeLevel(root, scope, 'write', { to: 'map', pos: { x: 40, y: 60 }, under: null }), 'write');
  assert.deepEqual((root.children!.detached as RawTopic[]).map(c => c.id), ['write'], 'it floats');
  assert.deepEqual(findTopic(root, 'write')!.position, { x: 40, y: 60 });
  assert.deepEqual(ids(findTopic(root, 'write')), ['draft'], 'its own tasks come along');
  assert.equal(changeLevel(root, scope, 'psyc', { to: 'map', pos: { x: 0, y: 0 }, under: 'other' }), 'psyc');
  assert.deepEqual(ids(findTopic(root, 'other')), ['psyc']);
  assert.equal(changeLevel(root, scope, 'read', { to: 'map', pos: { x: 0, y: 0 }, under: 'review' }), null, 'not under a Node of the same board');
  assert.equal(changeLevel(root, scope, 'other', { to: 'map', pos: { x: 0, y: 0 }, under: null }), null, 'a Node off the board stays');
  assert.equal(changeLevel(root, scope, 'project', { to: 'map', pos: { x: 0, y: 0 }, under: null }), null, 'the board Node itself stays');
  console.log('ok - a Node put on the map floats or hangs under a Node');
}

{
  const t: RawTopic = { id: 'a' };
  takeStatus(t, 'wip');
  assert.equal(statusOf(t), 'wip', 'a card with no tasks takes the column');
  console.log('ok - a card takes the status of its column');
}
