import assert from 'node:assert/strict';
import { moveTopic } from '../edit';
import { colourIndexes } from '../core/colours';
import { type RawSheet, type RawTopic, attached, findTopic } from '../xmind';
import { noteText } from '../note';
import { objectBoard } from './projection';
import { displayOf, setDisplay } from './display';
import { addObjectCard, addSubtask, canDropAsLanes, canDropIntoBoard, canDropOnCard, dropOnCard, dragOutCard, dragOutLane, dropAsLanes, dropIntoBoard, dropNodesIntoBoard, dropNodesOnCard, moveObjectCard, nestCard, reorderLane, subtaskToCard } from './objectcards';
import { isNoteAt, textToNote } from '../note/model';
import { branchLines } from '../note/write';
import { turnIntoNote } from '../note/convert';
import type { Columns } from './projection';
const branchText = (t: RawTopic): string => branchLines([t]).text;
const STATUS_IDS = (c: Columns): string[] => [...c.backlog, ...c.wip, ...c.done].map(x => x.topic.id);
import { TASK_KEY, isLane, isLeafTask, isReference, laneFlagOf, manualOf, rolledStatus, setManual, statusOf, taskOf } from './model';

const make = (): RawTopic => ({ id: 'root', children: { attached: [
  { id: 'project', title: 'Research Project', children: { attached: [
    { id: 'review', title: 'Literature Review', children: { attached: [
      { id: 'search', title: 'Search papers', children: { attached: [
        { id: 'scopus', formaTask: { status: 'done' } }, { id: 'psyc' },
      ] } },
      { id: 'read', title: 'Read papers' },
      { id: 'criteria', title: 'Define criteria', formaTask: { status: 'done', done: '2026-12-01' } },
    ] } },
    { id: 'write', title: 'Writing', children: { attached: [{ id: 'draft', title: 'Draft' }] } },
    { id: 'contact', title: 'Contact Dr J' },
    { id: 'ethics', title: 'Ethics form' },
  ] } },
  { id: 'other', title: 'Other' },
] } });
const row = (root: RawTopic, id: string, scope = 'project') => {
  const board = objectBoard(root, scope)!;
  const columns = id === 'direct' ? board.direct : board.lanes.find(l => l.area.id === id)!.columns;
  return { backlog: columns.backlog.map(c => c.topic.id), wip: columns.wip.map(c => c.topic.id), done: columns.done.map(c => c.topic.id) };
};

{
  // Status and order inside one row never move the topic in the tree.
  const root = make();
  const before = JSON.stringify(root);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'missing', 'review', 'done', null), null);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'read', 'missing', 'done', null), null);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'read', 'review', 'backlog', null), null, 'same slot');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'review', 'direct', 'done', null), null, 'a lane is not a card');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'review', 'done', null), null, 'a subtask is not a card');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'other', 'direct', 'done', null), null, 'outside the board');
  assert.equal(moveObjectCard(root, 'missing', 'auto', 'read', 'review', 'done', null), null);
  assert.equal(JSON.stringify(root), before, 'rejected moves write nothing');

  const review = findTopic(root, 'review')!;
  const order = attached(review).map(t => t.id);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'read', 'review', 'done', 'criteria'), 'read');
  assert.deepEqual(row(root, 'review'), { backlog: [], wip: ['search'], done: ['read', 'criteria'] });
  assert.deepEqual(attached(review).map(t => t.id), order, 'the map order is untouched');
  assert.ok(taskOf(findTopic(root, 'read')!).done, 'Done records its day');
  assert.equal(taskOf(findTopic(root, 'criteria')!).done, '2026-12-01');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'read', 'review', 'wip', null), 'read');
  assert.deepEqual(row(root, 'review'), { backlog: [], wip: ['search', 'read'], done: ['criteria'] });
  assert.equal(taskOf(findTopic(root, 'read')!).done, undefined);

  // Direct tasks belong to the scope itself.
  assert.equal(moveObjectCard(root, 'project', 'auto', 'ethics', 'direct', 'backlog', 'contact'), 'ethics');
  assert.deepEqual(row(root, 'direct').backlog, ['ethics', 'contact']);
  assert.deepEqual(attached(findTopic(root, 'project')!).map(t => t.id), ['review', 'write', 'contact', 'ethics']);
}

{
  // A parent card moved to another column sets its status by hand (Kanban PR 4); its tasks keep theirs.
  const root = make();
  assert.equal(moveObjectCard(root, 'project', 'auto', 'search', 'review', 'done', null), 'search');
  assert.equal(manualOf(findTopic(root, 'search')!), 'done', 'the column it was dropped in is its manual status');
  assert.ok(row(root, 'review').done.includes('search'));
  assert.equal(statusOf(findTopic(root, 'scopus')!), 'done');
  assert.equal(TASK_KEY in findTopic(root, 'psyc')!, false, 'a task under it is not touched');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'search', 'write', 'done', null), 'search');
  assert.deepEqual(row(root, 'write').backlog, ['draft']);
  assert.deepEqual(row(root, 'write').done, ['search']);
  assert.deepEqual(attached(findTopic(root, 'search')!).map(t => t.id), ['scopus', 'psyc'], 'the whole branch moves');
  assert.equal(setManual(findTopic(root, 'search')!, null), true, 'Back to Auto');
  assert.equal(rolledStatus(findTopic(root, 'search')!), 'wip', 'Auto reads its tasks again');
}

{
  // A parent card placed under the scope would turn into a lane and leave the row it was dropped on.
  const root = make();
  const before = JSON.stringify(root);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'search', 'direct', 'wip', null), null);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'search', 'direct', 'done', null), null);
  assert.equal(JSON.stringify(root), before, 'a parent card stays out of Direct tasks while lanes are shown');
}

{
  // The last task leaving a lane turns the lane into a direct task. The dropped card still lands where it was put.
  const root = make();
  assert.equal(moveObjectCard(root, 'project', 'auto', 'draft', 'direct', 'backlog', 'ethics'), 'draft');
  assert.deepEqual(row(root, 'direct').backlog, ['write', 'contact', 'draft', 'ethics']);
  // A card placed by hand keeps its neighbours when a new direct task appears above them.
  const again = make();
  attached(findTopic(again, 'project')!).push({ id: 'last', title: 'Last' });
  assert.equal(moveObjectCard(again, 'project', 'auto', 'last', 'direct', 'backlog', 'ethics'), 'last');
  assert.equal(moveObjectCard(again, 'project', 'auto', 'draft', 'direct', 'backlog', null), 'draft');
  assert.deepEqual(row(again, 'direct').backlog, ['write', 'contact', 'last', 'ethics', 'draft']);
}

{
  // Across rows the topic moves on the map and takes the column status.
  const root = make();
  assert.equal(moveObjectCard(root, 'project', 'auto', 'read', 'write', 'wip', null), 'read');
  assert.deepEqual(attached(findTopic(root, 'write')!).map(t => t.id), ['draft', 'read']);
  assert.deepEqual(row(root, 'write'), { backlog: ['draft'], wip: ['read'], done: [] });
  assert.deepEqual(row(root, 'review'), { backlog: [], wip: ['search'], done: ['criteria'] });
  assert.equal(moveObjectCard(root, 'project', 'auto', 'read', 'direct', 'backlog', 'ethics'), 'read');
  assert.deepEqual(attached(findTopic(root, 'project')!).map(t => t.id), ['review', 'write', 'contact', 'ethics', 'read']);
  assert.deepEqual(row(root, 'direct').backlog, ['contact', 'read', 'ethics']);
  assert.equal(statusOf(findTopic(root, 'read')!), 'backlog');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'contact', 'review', 'done', 'criteria'), 'contact');
  assert.deepEqual(row(root, 'review').done, ['contact', 'criteria']);
  assert.deepEqual(row(root, 'direct').backlog, ['read', 'ethics'], 'the cards left behind keep their order');

  // Emptying a lane leaves a plain task: the tree decides, nothing is invented.
  assert.equal(moveObjectCard(root, 'project', 'auto', 'draft', 'review', 'backlog', null), 'draft');
  assert.deepEqual(objectBoard(root, 'project')!.lanes.map(l => l.area.id), ['review']);
  assert.ok(row(root, 'direct').backlog.includes('write'));
}

{
  // Manually placed cards keep their neighbours when an earlier card leaves the row.
  const root = make();
  const project = findTopic(root, 'project')!;
  attached(project).push({ id: 'last', title: 'Last' });
  assert.equal(moveObjectCard(root, 'project', 'auto', 'last', 'direct', 'backlog', 'ethics'), 'last');
  assert.deepEqual(row(root, 'direct').backlog, ['contact', 'last', 'ethics']);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'contact', 'review', 'backlog', null), 'contact');
  assert.deepEqual(row(root, 'direct').backlog, ['last', 'ethics']);
  assert.equal(taskOf(findTopic(root, 'ethics')!).rank, undefined, 'untouched cards carry no rank');
}

{
  // Ungrouped boards show every child as a direct card.
  const root = make();
  assert.equal(moveObjectCard(root, 'project', 'none', 'ethics', 'direct', 'wip', null), 'ethics');
  assert.deepEqual(objectBoard(root, 'project', 'none')!.direct.wip.map(c => c.topic.id), ['review', 'ethics']);
  assert.equal(moveObjectCard(root, 'project', 'none', 'read', 'direct', 'wip', null), null, 'not a card without lanes');
  assert.equal(moveObjectCard(root, 'project', 'none', 'ethics', 'review', 'wip', null), null, 'no such row without lanes');
}

{
  // Add subtask: a new last child of the card, in Backlog; empty text writes nothing.
  const root = make();
  const before = JSON.stringify(root);
  assert.equal(addSubtask(root, 'read', ' \n'), null);
  assert.equal(addSubtask(root, 'missing', 'x'), null);
  assert.equal(JSON.stringify(root), before);
  const id = addSubtask(root, 'read', 'Skim abstracts\nfirst')!;
  const sub = findTopic(root, id)!;
  assert.equal(attached(findTopic(root, 'read')!).slice(-1)[0], sub, 'the subtask is the last child of the card');
  assert.equal(sub.title, 'Skim abstracts');
  assert.equal(statusOf(sub), 'backlog');
  const again = addSubtask(root, 'read', 'Second')!;
  assert.deepEqual(attached(findTopic(root, 'read')!).map(t => t.id), [id, again], 'the next one goes after it');
}

{
  const root = make();
  const before = JSON.stringify(root);
  assert.equal(addObjectCard(root, 'project', 'auto', 'review', 'wip', '  \n '), null);
  assert.equal(addObjectCard(root, 'project', 'auto', 'missing', 'wip', 'x'), null);
  assert.equal(addObjectCard(root, 'missing', 'auto', 'direct', 'wip', 'x'), null);
  assert.equal(JSON.stringify(root), before);
  const id = addObjectCard(root, 'project', 'auto', 'review', 'done', 'Summarise\n- themes')!;
  const added = findTopic(root, id)!;
  assert.equal(attached(findTopic(root, 'review')!).slice(-1)[0], added, 'a lane card is a child of the lane');
  assert.equal(statusOf(added), 'done');
  assert.equal(noteText(added), 'Summarise\n- themes');
  assert.deepEqual(row(root, 'review').done, ['criteria', id]);
  const direct = addObjectCard(root, 'project', 'auto', 'direct', 'backlog', 'Book room')!;
  assert.equal(attached(findTopic(root, 'project')!).slice(-1)[0].id, direct, 'a direct task is a child of the scope');
  assert.equal(taskOf(findTopic(root, direct)!).status, undefined, 'Backlog stores no status');
  assert.deepEqual(row(root, 'direct').backlog, ['contact', 'ethics', direct]);
  // A leaf scope starts empty and takes its first task.
  const first = addObjectCard(root, 'contact', 'auto', 'direct', 'wip', 'Email')!;
  assert.deepEqual(objectBoard(root, 'contact')!.direct.wip.map(c => c.topic.id), [first]);
}

console.log('ok - object board cards');

{
  // Dragging a lane title reorders the lane Nodes themselves.
  const order = (root: RawTopic) => attached(findTopic(root, 'project')!).map(t => t.id);
  const root = make();
  assert.deepEqual(order(root), ['review', 'write', 'contact', 'ethics']);
  assert.equal(reorderLane(root, 'project', 'write', 'review', false), 'write');
  assert.deepEqual(order(root), ['write', 'review', 'contact', 'ethics'], 'a lane moves before another');
  assert.equal(reorderLane(root, 'project', 'write', 'review', false), null, 'already there');
  assert.equal(reorderLane(root, 'project', 'write', 'write', true), null, 'onto itself');
  assert.equal(reorderLane(root, 'project', 'write', 'other', false), null, 'a Node outside the board is no target');
  assert.equal(reorderLane(root, 'project', 'write', 'contact', true), 'write');
  assert.deepEqual(order(root), ['review', 'contact', 'write', 'ethics'], 'after a target');
  assert.equal(JSON.stringify(findTopic(root, 'write')).includes('"position"'), false);
  console.log('ok - dragging a lane title reorders the lane Nodes');
}

{
  // Subtasks as cards (Kanban 5c). Search papers = Scopus (Done) + PsycINFO; in the Literature Review lane.
  const col = (root: RawTopic) => objectBoard(root, 'project', 'auto', 'cards')!.lanes.find(l => l.area.id === 'review')!.columns;
  const ids = (list: { topic: RawTopic }[]) => list.map(c => c.topic.id);
  const root = make();
  assert.deepEqual([ids(col(root).backlog), ids(col(root).wip), ids(col(root).done)], [['psyc', 'read'], ['search'], ['scopus', 'criteria']]);
  const before = JSON.stringify(attached(findTopic(root, 'search')!).map(t => t.id));
  // Another column sets the subtask's own status; its parent rolls up by itself.
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'review', 'done', null, 'cards'), 'psyc');
  assert.equal(statusOf(findTopic(root, 'psyc')!), 'done');
  assert.ok(taskOf(findTopic(root, 'psyc')!).done, 'Done records its day');
  assert.equal(rolledStatus(findTopic(root, 'search')!), 'done', 'all its tasks are Done: the parent is Done');
  assert.equal(manualOf(findTopic(root, 'search')!), null, 'the parent stays Auto');
  assert.ok(ids(col(root).done).includes('search') && ids(col(root).done).includes('psyc'));
  assert.equal(JSON.stringify(attached(findTopic(root, 'search')!).map(t => t.id)), before, 'the tree is not touched');
  // Order inside a cell is a rank only: no Node moves.
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'review', 'done', 'scopus', 'cards'), 'psyc');
  const done = ids(col(root).done);
  assert.ok(done.indexOf('psyc') < done.indexOf('scopus'));
  assert.equal(JSON.stringify(attached(findTopic(root, 'search')!).map(t => t.id)), before, 'order is a rank, the map order stays');
  assert.deepEqual(attached(findTopic(root, 'review')!).map(t => t.id), ['search', 'read', 'criteria']);
  // Back to Backlog from another column: the parent is WIP again.
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'review', 'backlog', null, 'cards'), 'psyc');
  assert.equal(rolledStatus(findTopic(root, 'search')!), 'wip');
}

{
  // A subtask card moves to another row (Kanban 5c-2): the whole branch goes under that row's Node.
  const root = make();
  const col = (id: string) => objectBoard(root, 'project', 'auto', 'cards')!.lanes.find(l => l.area.id === id)!.columns;
  const ids = (list: { topic: RawTopic }[]) => list.map(c => c.topic.id);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'write', 'wip', null, 'cards'), 'psyc');
  assert.deepEqual(attached(findTopic(root, 'write')!).map(t => t.id), ['draft', 'psyc'], 'it is a child of the row Node now');
  assert.deepEqual(attached(findTopic(root, 'search')!).map(t => t.id), ['scopus'], 'and left its parent');
  assert.deepEqual(ids(col('write').wip), ['psyc'], 'it takes the column it was dropped on');
  assert.equal(statusOf(findTopic(root, 'psyc')!), 'wip');
  assert.equal(rolledStatus(findTopic(root, 'search')!), 'done', 'its old parent rolls up from what is left');
  // Placed by the drop: before a card of that cell.
  assert.equal(moveObjectCard(root, 'project', 'auto', 'scopus', 'write', 'wip', 'psyc', 'cards'), 'scopus');
  assert.deepEqual(ids(col('write').wip), ['scopus', 'psyc']);
  assert.deepEqual(attached(findTopic(root, 'search')!).map(t => t.id), [], 'a parent that lost all its tasks has none left');
  // Into the Direct tasks: a task without tasks of its own goes under the board's Node.
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'direct', 'backlog', 'ethics', 'cards'), 'psyc');
  assert.deepEqual(attached(findTopic(root, 'project')!).map(t => t.id), ['review', 'write', 'contact', 'ethics', 'psyc']);
  assert.deepEqual(objectBoard(root, 'project', 'auto', 'cards')!.direct.backlog.map(c => c.topic.id), ['contact', 'psyc', 'ethics']);
}

{
  // A subtask with tasks of its own moves with them, and stays out of Direct tasks (it would become a lane there).
  const root = make();
  findTopic(root, 'psyc')!.children = { attached: [{ id: 'deep', title: 'Query' }, { id: 'deeper', title: 'Filter' }] };
  const before = JSON.stringify(root);
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'direct', 'backlog', null, 'cards'), null);
  assert.equal(JSON.stringify(root), before, 'a refused move writes nothing');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'psyc', 'write', 'done', null, 'cards'), 'psyc');
  assert.deepEqual(attached(findTopic(root, 'psyc')!).map(t => t.id), ['deep', 'deeper'], 'its own tasks go along');
  assert.deepEqual(attached(findTopic(root, 'write')!).map(t => t.id), ['draft', 'psyc']);
  assert.equal(manualOf(findTopic(root, 'psyc')!), 'done', 'the column it was dropped on is its manual status');
  // Inside, a subtask is still no card at all.
  assert.equal(moveObjectCard(make(), 'project', 'auto', 'psyc', 'write', 'done', null), null);
  // Added cards go to the row's own Node, whatever the mode.
  const id = addObjectCard(root, 'project', 'auto', 'review', 'wip', 'New one', 'cards')!;
  assert.equal(attached(findTopic(root, 'review')!).slice(-1)[0].id, id);
}

{
  // A subtask two levels down: Lanes None has one row, so only column and order change; Auto moves it.
  const root = make();
  const deep: RawTopic = { id: 'deep', title: 'Query' };
  findTopic(root, 'psyc')!.children = { attached: [deep] };
  const direct = () => objectBoard(root, 'project', 'none', 'cards')!.direct;
  assert.ok(direct().backlog.some(c => c.topic.id === 'deep'), 'a card at the third level');
  assert.equal(moveObjectCard(root, 'project', 'none', 'deep', 'direct', 'wip', null, 'cards'), 'deep');
  assert.ok(direct().wip.some(c => c.topic.id === 'deep'));
  assert.equal(rolledStatus(findTopic(root, 'psyc')!), 'wip', 'its parent rolls up');
  assert.equal(moveObjectCard(root, 'project', 'auto', 'deep', 'write', 'wip', null, 'cards'), 'deep', 'a third level subtask changes row too');
  assert.deepEqual(attached(findTopic(root, 'psyc')!).map(t => t.id), []);
  assert.deepEqual(attached(findTopic(root, 'write')!).map(t => t.id), ['draft', 'deep']);
}

{
  // Drag a card out of the board onto the map: it becomes a plain floating Node where it was let go, with the same
  // id, status, note and its own tasks (owner's answer 2026-12-14).
  const root = make();
  findTopic(root, 'criteria')!.notes = { plain: { content: 'PRISMA' } };
  findTopic(root, 'criteria')!.children = { attached: [{ id: 'crit2', title: 'Exclusions' }] };
  const task = JSON.stringify(findTopic(root, 'criteria')!.formaTask);
  assert.equal(dragOutCard(root, 'project', 'criteria', { x: 410.4, y: -95.6 }), 'criteria');
  const t = findTopic(root, 'criteria')!;
  assert.ok((root.children!.detached as RawTopic[]).includes(t), 'a floating Node of the map');
  assert.deepEqual(t.position, { x: 410, y: -96 }, 'centred where it was let go');
  assert.equal(JSON.stringify(t.formaTask), task, 'its status stays');
  assert.equal(noteText(t), 'Define criteria\nPRISMA', 'and its note');
  assert.deepEqual(attached(t).map(c => c.id), ['crit2'], 'and its own tasks go along');
  assert.deepEqual(attached(findTopic(root, 'review')!).map(c => c.id), ['search', 'read'], 'the lane keeps the rest');
  assert.equal(objectBoard(root, 'project')!.lanes.some(l => STATUS_IDS(l.columns).includes('criteria')), false, 'no card any more');
  // Only a card of that board: not the board's own Node, nothing outside it, nothing unknown.
  const before = JSON.stringify(root);
  assert.equal(dragOutCard(root, 'project', 'project', { x: 0, y: 0 }), null);
  assert.equal(dragOutCard(root, 'project', 'other', { x: 0, y: 0 }), null);
  assert.equal(dragOutCard(root, 'project', 'nothing', { x: 0, y: 0 }), null);
  assert.equal(dragOutCard(root, 'nothing', 'read', { x: 0, y: 0 }), null);
  assert.equal(JSON.stringify(root), before, 'a refused drag writes nothing');
  // Let go on a Node of the map: it becomes that Node's last child, like a map drag. Not a Node of the same board.
  assert.equal(dragOutCard(root, 'project', 'read', { x: 0, y: 0 }, 'other'), 'read');
  assert.deepEqual(attached(findTopic(root, 'other')!).map(c => c.id), ['read']);
  assert.equal(findTopic(root, 'read')!.position, undefined, 'a child has no position of its own');
  const kept = JSON.stringify(root);
  assert.equal(dragOutCard(root, 'project', 'contact', { x: 0, y: 0 }, 'write'), null, 'into its own board is drag-in');
  assert.equal(dragOutCard(root, 'project', 'contact', { x: 0, y: 0 }, 'nothing'), null);
  assert.equal(JSON.stringify(root), kept);
  console.log('ok - a card dragged out of the board is a floating Node');
}

{
  // Drag a Node from the map back into a board (owner's answer 2026-12-14): it goes where it is let go (row, column,
  // slot) and its status follows the column. Several dragged Nodes go together, in order.
  const root = make();
  // (A floating Node with a note and nothing under it is a note box: those come in a later step.)
  const free: RawTopic = { id: 'free', title: 'Loose idea', position: { x: 900, y: 40 } };
  root.children!.detached = [free];
  const done = () => row(root, 'review').done;
  assert.equal(dropIntoBoard(root, 'project', 'auto', ['free'], 'review', 'done', 'criteria'), 'free');
  assert.equal(findTopic(root, 'free')!.position, undefined, 'no floating place any more');
  assert.ok(attached(findTopic(root, 'review')!).some(t => t.id === 'free'), 'under the row\'s Node');
  assert.deepEqual(done(), ['free', 'criteria'], 'in the slot it was let go on');
  assert.equal(statusOf(findTopic(root, 'free')!), 'done', 'its status is the column\'s');
  // A Node with tasks of its own takes the column as its manual status; its tasks come along.
  findTopic(root, 'other')!.children = { attached: [{ id: 'o1', title: 'One' }, { id: 'o2', title: 'Two' }] };
  findTopic(root, 'other')!.notes = { plain: { content: 'why' } };
  assert.equal(dropIntoBoard(root, 'project', 'none', ['other'], 'direct', 'wip', null), 'other');
  assert.equal(manualOf(findTopic(root, 'other')!), 'wip');
  assert.deepEqual(attached(findTopic(root, 'other')!).map(t => t.id), ['o1', 'o2']);
  assert.equal(noteText(findTopic(root, 'other')!), 'Other\nwhy', 'with its note');
  // Several at once, in their order, at the end of the cell.
  const two = make();
  two.children!.detached = [{ id: 'x', title: 'X', position: { x: 0, y: 0 } }, { id: 'y', title: 'Y', position: { x: 0, y: 50 } }];
  assert.equal(dropIntoBoard(two, 'project', 'auto', ['x', 'y'], 'review', 'backlog', null), 'y');
  assert.deepEqual(row(two, 'review').backlog.slice(-2), ['x', 'y']);
  // Refused, writing nothing: the board's own Node, a Node above it, a card already on it, a note box, an unknown row.
  const three = make();
  three.children!.detached = [{ id: 'note', title: 'A note', formaNote: true, position: { x: 0, y: 0 }, notes: { plain: { content: 'x' } } }];
  const before = JSON.stringify(three);
  for (const [ids, rowId] of [[['project'], 'direct'], [['root'], 'direct'], [['read'], 'write'], [['note'], 'review'], [['other'], 'nowhere'], [['other', 'project'], 'review']] as const) {
    assert.equal(dropIntoBoard(three, 'project', 'auto', [...ids], rowId, 'backlog', null), null, JSON.stringify(ids));
  }
  assert.equal(JSON.stringify(three), before, 'a refused drop writes nothing');
  // Nor reference material or a hidden Node (no board draws them), nor a Node that is a board or holds one.
  findTopic(three, 'other')!.formaTask = { kind: 'reference' };
  assert.equal(canDropIntoBoard(three, 'project', 'auto', ['other'], 'review'), false, 'reference material');
  findTopic(three, 'other')!.formaTask = { hidden: true };
  assert.equal(canDropIntoBoard(three, 'project', 'auto', ['other'], 'review'), false, 'hidden');
  findTopic(three, 'other')!.formaTask = undefined;
  findTopic(three, 'other')!.children = { attached: [{ id: 'inner', title: 'Inner', formaKanban: { open: true } }] };
  assert.equal(canDropIntoBoard(three, 'project', 'auto', ['other'], 'review'), false, 'holds an open board');
  findTopic(three, 'other')!.children = undefined;
  assert.equal(canDropIntoBoard(three, 'project', 'auto', ['other'], 'review'), true);
  // A floating Node that grew to the left forgets it in the board, as a map drop does.
  (three.children!.detached as RawTopic[]).push({ id: 'left', title: 'Left', position: { x: -500, y: 0 }, growSide: 'left' } as RawTopic);
  assert.equal(dropIntoBoard(three, 'project', 'auto', ['left'], 'review', 'backlog', null), 'left');
  assert.equal(findTopic(three, 'left')!.growSide, undefined);
  assert.equal(canDropIntoBoard(three, 'project', 'auto', ['note'], 'review'), false);
  console.log('ok - a Node dragged into a board lands where it is let go');
}

{
  // A Note Box dropped into a board cell (owner's answer 2026-12-14): its text is read as a tree into ONE card, by the
  // rule Turn into Kanban uses (6b); the parts under its first line are subtasks. Same id; status from the column.
  const root = make();
  const text = 'Trip\n- Book flight\n- Pack';
  const note = textToNote(text);
  note.position = { x: 500, y: 500 };
  root.children!.detached = [note];
  const sheet = { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet;
  assert.equal(canDropIntoBoard(root, 'project', 'none', [note.id], 'direct', 'inside', true), true, 'a note box can come in');
  assert.equal(canDropIntoBoard(root, 'project', 'none', [note.id], 'direct'), false, 'only when notes are asked for');
  assert.equal(dropNodesIntoBoard(sheet, 'project', 'none', [note.id], 'direct', 'wip', null), note.id);
  const card = findTopic(sheet.rootTopic, note.id)!;
  assert.equal(card.title, 'Trip', 'one card, titled by the first line');
  assert.deepEqual(attached(card).map(t => t.title), ['Book flight', 'Pack'], 'the lines under it are its subtasks');
  assert.equal(isNoteAt(sheet.rootTopic, note.id), false, 'no note box any more');
  assert.equal(card.position, undefined);
  assert.equal(manualOf(card), 'wip', 'it takes the column');
  assert.ok(objectBoard(sheet.rootTopic, 'project', 'none')!.direct.wip.some(c => c.topic.id === note.id));
  assert.equal(branchText(card), text, 'Back to note would give the same text');
  // One line is one card. Several parts go under one made title, as in Turn into Kanban.
  const one = textToNote('Call Sam');
  const two = textToNote('## A\n- x\n\n## B\n- y');
  (sheet.rootTopic.children!.detached as RawTopic[]).push(one, two);
  assert.equal(dropNodesIntoBoard(sheet, 'project', 'none', [one.id, two.id], 'direct', 'backlog', null), two.id);
  assert.equal(findTopic(sheet.rootTopic, one.id)!.title, 'Call Sam');
  assert.equal(attached(findTopic(sheet.rootTopic, one.id)!).length, 0);
  assert.deepEqual(attached(findTopic(sheet.rootTopic, two.id)!).map(t => t.title), ['A', 'B']);
  // While lanes are shown, a note with lines under its title would be a new lane in Direct tasks: refused, untouched.
  const three = make();
  const lane = textToNote('Plan\n- a');
  const solo = textToNote('Just this');
  three.children!.detached = [lane, solo];
  const s3 = { id: 's', title: 'S', rootTopic: three } as unknown as RawSheet;
  const before = JSON.stringify(three);
  assert.equal(canDropIntoBoard(three, 'project', 'auto', [lane.id], 'direct', 'inside', true), false);
  assert.equal(dropNodesIntoBoard(s3, 'project', 'auto', [lane.id, solo.id], 'direct', 'backlog', null), null);
  assert.equal(JSON.stringify(s3.rootTopic), before, 'nothing written');
  assert.equal(canDropIntoBoard(three, 'project', 'auto', [solo.id], 'direct', 'inside', true), true);
  // The check judges the card as the drop makes it, with what Back to note kept: a note that was reference material
  // is refused, so the cell never lights up for a drop that would then do nothing.
  const four = make();
  four.children!.detached = [{ id: 'src', title: 'Sources', position: { x: 0, y: 0 }, formaTask: { kind: 'reference' },
    children: { attached: [{ id: 'paper', title: 'Paper' }] } }];
  const s4 = { id: 's', title: 'S', rootTopic: four } as unknown as RawSheet;
  turnIntoNote(s4, 'src');
  assert.equal(isNoteAt(four, 'src'), true, 'folded into a note box');
  assert.equal(canDropIntoBoard(four, 'project', 'auto', ['src'], 'review', 'inside', true), false, 'kept as reference');
  assert.equal(dropNodesIntoBoard(s4, 'project', 'auto', ['src'], 'review', 'backlog', null), null);
  // Whatever a note's text is, the check and the drop agree.
  for (const t of ['Idea\nsome more words', 'Idea', '- a\n- b', '# H\ntext\n- a']) {
    const five = make();
    const n = textToNote(t);
    five.children!.detached = [n];
    const s5 = { id: 's', title: 'S', rootTopic: five } as unknown as RawSheet;
    const can = canDropIntoBoard(five, 'project', 'auto', [n.id], 'review', 'inside', true);
    const root5 = s5.rootTopic;
    assert.equal(dropNodesIntoBoard(s5, 'project', 'auto', [n.id], 'review', 'backlog', null) !== null, can, t);
    assert.equal(s5.rootTopic, root5, 'the sheet keeps its root object: ' + t);
  }
  console.log('ok - a Note Box dropped into a board is one card');
}

{
  // A subtask dragged out of its card (Subtasks Inside, B1): let go in a cell it is a card of that row, under the row's
  // Node, in the slot it was let go on, with the column's status. It leaves its parent; its own tasks come along.
  const root = make();
  findTopic(root, 'psyc')!.children = { attached: [{ id: 'apa', title: 'APA' }, { id: 'mesh', title: 'MeSH', formaTask: { status: 'done' } }] };
  assert.equal(subtaskToCard(root, 'project', 'auto', 'psyc', 'review', 'done', 'criteria'), 'psyc');
  assert.deepEqual(attached(findTopic(root, 'search')!).map(t => t.id), ['scopus'], 'it leaves its parent card');
  assert.deepEqual(attached(findTopic(root, 'review')!).map(t => t.id), ['search', 'read', 'criteria', 'psyc'], 'it is under the row Node');
  assert.deepEqual(row(root, 'review').done, ['search', 'psyc', 'criteria'], 'in the slot it was let go on');
  assert.equal(manualOf(findTopic(root, 'psyc')!), 'done', 'a subtask with tasks of its own takes the column by hand');
  assert.deepEqual(attached(findTopic(root, 'psyc')!).map(t => t.id), ['apa', 'mesh'], 'its own tasks come along');
  // A leaf subtask takes the column as its status, in another row too, and at the end with no slot.
  assert.equal(subtaskToCard(root, 'project', 'auto', 'apa', 'write', 'wip', null), 'apa');
  assert.equal(statusOf(findTopic(root, 'apa')!), 'wip');
  assert.deepEqual(row(root, 'write').wip, ['apa']);
  assert.deepEqual(attached(findTopic(root, 'write')!).map(t => t.id), ['draft', 'apa']);
  // Direct tasks take a leaf; a subtask with tasks would be a lane there while lanes are shown.
  assert.equal(subtaskToCard(root, 'project', 'auto', 'mesh', 'direct', 'backlog', 'contact'), 'mesh');
  assert.deepEqual(row(root, 'direct').backlog.slice(0, 2), ['mesh', 'contact']);
  const lanes = make();
  findTopic(lanes, 'psyc')!.children = { attached: [{ id: 'apa', title: 'APA' }] };
  const before = JSON.stringify(lanes);
  assert.equal(subtaskToCard(lanes, 'project', 'auto', 'psyc', 'direct', 'backlog', null), null, 'it would be a lane');
  // Refused, writing nothing: a card of a row (a card drag moves it), a lane, the board's Node, a Node off the board,
  // reference material and a hidden subtask (no board draws them), an unknown row, a slot before itself.
  for (const [id, rowId] of [['read', 'write'], ['review', 'write'], ['project', 'review'], ['other', 'review'], ['missing', 'review'], ['psyc', 'nowhere']] as const) {
    assert.equal(subtaskToCard(lanes, 'project', 'auto', id, rowId, 'backlog', null), null, id + ' to ' + rowId);
  }
  assert.equal(subtaskToCard(lanes, 'project', 'auto', 'psyc', 'review', 'backlog', 'psyc'), null, 'before itself');
  findTopic(lanes, 'search')!.formaTask = { kind: 'reference' };
  assert.equal(subtaskToCard(lanes, 'project', 'auto', 'psyc', 'review', 'backlog', null), null, 'under reference material');
  findTopic(lanes, 'search')!.formaTask = undefined;
  findTopic(lanes, 'psyc')!.formaTask = { hidden: true };
  assert.equal(subtaskToCard(lanes, 'project', 'auto', 'psyc', 'review', 'backlog', null), null, 'hidden');
  findTopic(lanes, 'psyc')!.formaTask = undefined;
  assert.equal(JSON.stringify(lanes), before, 'a refused drop writes nothing');
  // Subtasks: Cards draws a subtask as a card of its row: that is a card drag (moveObjectCard), not this.
  assert.equal(subtaskToCard(lanes, 'project', 'auto', 'psyc', 'write', 'backlog', null, 'cards'), null, 'a subtask card');
  console.log('ok - a subtask dragged out of its card is a card of the row');
}

{
  // A card or subtask let go on another card, after resting there (B2): it is that card's last subtask, with its own
  // status and tasks. Only between cards and subtasks of the same board.
  const root = make();
  assert.equal(nestCard(root, 'project', 'read', 'criteria'), 'read');
  assert.deepEqual(attached(findTopic(root, 'criteria')!).map(t => t.id), ['read'], 'under the card it was let go on');
  assert.deepEqual(attached(findTopic(root, 'review')!).map(t => t.id), ['search', 'criteria'], 'it left its row');
  assert.equal(statusOf(findTopic(root, 'read')!), 'backlog', 'with its own status');
  assert.equal(rolledStatus(findTopic(root, 'criteria')!), 'backlog', 'the card shows what its tasks show');
  // A subtask onto a card of another row, with its tasks.
  findTopic(root, 'psyc')!.children = { attached: [{ id: 'apa', title: 'APA' }] };
  assert.equal(nestCard(root, 'project', 'psyc', 'draft'), 'psyc');
  assert.deepEqual(attached(findTopic(root, 'draft')!).map(t => t.id), ['psyc']);
  assert.deepEqual(attached(findTopic(root, 'psyc')!).map(t => t.id), ['apa']);
  // A subtask onto another subtask.
  assert.equal(nestCard(root, 'project', 'contact', 'apa'), 'contact');
  assert.deepEqual(attached(findTopic(root, 'apa')!).map(t => t.id), ['contact']);
  // Refused, writing nothing: itself, a card under it, the card it is under already, the board's Node, a lane, a
  // Node off the board, reference material, a hidden card, a picture, a card that is a board.
  const two = make();
  findTopic(two, 'ethics')!.formaTask = { kind: 'reference' };
  findTopic(two, 'contact')!.formaTask = { hidden: true };
  findTopic(two, 'write')!.children!.attached!.push(
    { id: 'pic', title: '', formaFile: { kind: 'picture' } } as unknown as RawTopic,
    { id: 'inner', title: 'Inner', formaKanban: { open: true } } as unknown as RawTopic,
  );
  const before = JSON.stringify(two);
  for (const [id, onto] of [['read', 'read'], ['search', 'psyc'], ['psyc', 'search'], ['read', 'project'], ['project', 'read'],
    ['read', 'review'], ['read', 'other'], ['other', 'read'], ['read', 'ethics'], ['read', 'contact'], ['read', 'pic'],
    ['read', 'inner'], ['missing', 'read'], ['read', 'missing']] as const) {
    assert.equal(nestCard(two, 'project', id, onto), null, id + ' onto ' + onto);
  }
  assert.equal(nestCard(two, 'project', 'draft', 'review'), null, 'a lane is a row, not a card');
  assert.equal(nestCard(two, 'project', 'draft', 'review', 'all'), null, 'Lanes All too');
  findTopic(two, 'search')!.formaKanban = { open: true };
  assert.equal(nestCard(two, 'project', 'read', 'psyc'), null, 'a card of a board inside this one');
  delete findTopic(two, 'search')!.formaKanban;
  assert.equal(JSON.stringify(two), before, 'a refused drop writes nothing');
  // A card of Direct tasks would turn into a lane with a task: refused while lanes are shown, unless shown as a card by hand.
  const three = make();
  assert.equal(nestCard(three, 'project', 'read', 'contact'), null, 'a Direct card would become a lane');
  findTopic(three, 'contact')!.formaTask = { lane: false };
  assert.equal(nestCard(three, 'project', 'read', 'contact'), 'read', 'shown as a card by hand, it stays a card');
  // Lanes None: a Node under the board's Node is a card and takes subtasks.
  assert.equal(nestCard(two, 'project', 'draft', 'review', 'none'), 'draft');
  assert.equal(nestCard(two, 'project', 'read', 'ethics', 'none'), null, 'still not onto reference material');
  assert.equal(nestCard(two, 'project', 'criteria', 'draft', 'none'), 'criteria');
  console.log('ok - a card let go on another card is its subtask');
}

{
  // A Note Box let go on a card (K2): its text is read as one tree (the same reader as a drop into a cell, 6b), and that
  // card is the last subtask of the card; the parts under its first line are its own subtasks. Same id, no board status
  // of its own (the column of the card decides), and a refused drop writes nothing.
  const root = make();
  const text = 'Trip\n- Book flight\n- Pack';
  const note = textToNote(text);
  note.position = { x: 500, y: 500 };
  root.children!.detached = [note];
  const sheet = { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet;
  assert.equal(canDropOnCard(root, 'project', 'auto', [note.id], 'read'), false, 'only when notes are asked for');
  assert.equal(canDropOnCard(root, 'project', 'auto', [note.id], 'read', true), true, 'a note box can be let go on a card');
  assert.equal(canDropOnCard(root, 'project', 'auto', [note.id], 'project', true), false, 'not on the board\'s own Node');
  assert.equal(dropNodesOnCard(sheet, 'project', 'auto', [note.id], 'read'), note.id);
  const card = findTopic(sheet.rootTopic, note.id)!;
  assert.equal(card.title, 'Trip', 'titled by its first line');
  assert.deepEqual(attached(card).map(t => t.title), ['Book flight', 'Pack'], 'the lines under it are its subtasks');
  assert.equal(isNoteAt(sheet.rootTopic, note.id), false, 'no note box any more');
  assert.equal(card.position, undefined, 'no floating place');
  assert.deepEqual(attached(findTopic(sheet.rootTopic, 'read')!).map(t => t.id), [note.id], 'the last subtask of the card');
  assert.equal(branchText(card), text, 'Back to note would give the same text');
  // A Node and a Note Box together, in order, after what the card has.
  const mixed = make();
  const n2 = textToNote('Call Sam');
  n2.position = { x: 0, y: 0 };
  mixed.children!.detached = [n2, { id: 'x', title: 'X', position: { x: 0, y: 50 } } as RawTopic];
  findTopic(mixed, 'criteria')!.children = { attached: [{ id: 'c1', title: 'Had' }] };
  const mixedSheet = { id: 's', title: 'S', rootTopic: mixed } as unknown as RawSheet;
  assert.equal(dropNodesOnCard(mixedSheet, 'project', 'auto', [n2.id, 'x'], 'criteria'), 'x');
  assert.deepEqual(attached(findTopic(mixed, 'criteria')!).map(t => t.id), ['c1', n2.id, 'x']);
  // Refused, nothing written (the note stays a note box): no text to read, a card that takes no subtasks.
  const no = make();
  const empty = textToNote('');
  empty.position = { x: 0, y: 0 };
  const full = textToNote('Plan\n- a');
  full.position = { x: 0, y: 90 };
  no.children!.detached = [empty, full];
  findTopic(no, 'ethics')!.formaTask = { kind: 'reference' };
  const noSheet = { id: 's', title: 'S', rootTopic: no } as unknown as RawSheet;
  const before = JSON.stringify(noSheet);
  assert.equal(dropNodesOnCard(noSheet, 'project', 'auto', [empty.id], 'read'), null, 'an empty note');
  assert.equal(dropNodesOnCard(noSheet, 'project', 'auto', [full.id], 'ethics'), null, 'onto reference material');
  assert.equal(dropNodesOnCard(noSheet, 'project', 'auto', [full.id], 'project'), null, 'onto the board\'s Node');
  assert.equal(dropNodesOnCard(noSheet, 'project', 'auto', [full.id, empty.id], 'read'), null, 'one that cannot go stops all');
  assert.equal(JSON.stringify(noSheet), before, 'a refused drop writes nothing');
  assert.equal(isNoteAt(no, full.id), true);
  console.log('ok - a Note Box let go on a card is its subtask');
}

{
  // Map Nodes rested on a card and let go (K1, owner's answers 2026-12-15): each, with its whole branch, is the card's
  // last subtask, in order. One marked Reference stays Reference (the card's Reference line shows it); it is moved, not
  // linked. As for a cell, a floating Node forgets its place and side, and a board that comes in stops being one.
  const root = make();
  root.children!.detached = [
    { id: 'free', title: 'Loose', position: { x: 900, y: 40 }, growSide: 'left', children: { attached: [
      { id: 'f1', title: 'One', formaTask: { status: 'done', done: '2026-12-02' } },
      { id: 'f2', title: 'Two', children: { attached: [{ id: 'f21', title: 'Deep' }] } },
    ] } },
    { id: 'x', title: 'X', position: { x: 0, y: 0 } }, { id: 'y', title: 'Y', position: { x: 0, y: 50 } },
  ] as RawTopic[];
  assert.equal(canDropOnCard(root, 'project', 'auto', ['free'], 'read'), true);
  assert.equal(dropOnCard(root, 'project', 'auto', ['free'], 'read'), 'free');
  const read = findTopic(root, 'read')!;
  const free = findTopic(root, 'free')!;
  assert.deepEqual(attached(read).map(t => t.id), ['free'], 'under the card it was let go on');
  assert.equal(free.position, undefined, 'no floating place any more');
  assert.equal(free.growSide, undefined, 'nor its side');
  assert.deepEqual(attached(free).map(t => t.id), ['f1', 'f2'], 'with its whole branch');
  assert.deepEqual(attached(findTopic(root, 'f2')!).map(t => t.id), ['f21'], 'every level of it');
  assert.equal(statusOf(findTopic(root, 'f1')!), 'done', 'each Node keeps its own status');
  assert.equal(taskOf(findTopic(root, 'f1')!).done, '2026-12-02');
  assert.equal(rolledStatus(read), 'wip', 'the card shows what its tasks show');
  assert.ok(row(root, 'review').backlog.concat(row(root, 'review').wip).includes('read'), 'the card stays a card of its row');
  // Several at once, in their order, after the subtasks the card has.
  findTopic(root, 'criteria')!.children = { attached: [{ id: 'c1', title: 'Had' }] };
  assert.equal(dropOnCard(root, 'project', 'auto', ['x', 'y'], 'criteria'), 'y');
  assert.deepEqual(attached(findTopic(root, 'criteria')!).map(t => t.id), ['c1', 'x', 'y']);
  // Onto a subtask too: it is a card's task the board draws.
  const deep = make();
  deep.children!.detached = [{ id: 'z', title: 'Z', position: { x: 0, y: 0 } }] as RawTopic[];
  assert.equal(dropOnCard(deep, 'project', 'auto', ['z'], 'psyc'), 'z');
  assert.deepEqual(attached(findTopic(deep, 'psyc')!).map(t => t.id), ['z']);

  // Reference material: never a card of a cell, but onto a card it goes, and stays Reference (not counted).
  const ref = make();
  ref.children!.detached = [{ id: 'notes', title: 'Notes', formaTask: { kind: 'reference' }, position: { x: 0, y: 0 },
    children: { attached: [{ id: 'n1', title: 'Paper' }] } }] as RawTopic[];
  findTopic(ref, 'read')!.formaTask = { status: 'done', done: '2026-12-03' };
  assert.equal(canDropIntoBoard(ref, 'project', 'auto', ['notes'], 'review'), false, 'not a card of a cell');
  assert.equal(canDropOnCard(ref, 'project', 'auto', ['notes'], 'read'), true);
  assert.equal(dropOnCard(ref, 'project', 'auto', ['notes'], 'read'), 'notes');
  assert.ok(isReference(findTopic(ref, 'notes')!), 'still Reference');
  assert.deepEqual(attached(findTopic(ref, 'read')!).map(t => t.id), ['notes']);
  assert.ok(isLeafTask(findTopic(ref, 'read')!), 'Reference is no task: the card has none');
  assert.equal(statusOf(findTopic(ref, 'read')!), 'done', 'and keeps its column');

  // A board that comes in stops being one; a "show as lane" mark goes (a card is no lane).
  const boards = make();
  boards.children!.detached = [
    { id: 'b', title: 'Board', formaKanban: { open: true }, position: { x: 0, y: 0 }, children: { attached: [{ id: 'b1', title: 'B1' }] } },
    { id: 'l', title: 'Lane', formaTask: { lane: true }, position: { x: 0, y: 90 } },
  ] as RawTopic[];
  assert.equal(dropOnCard(boards, 'project', 'auto', ['b', 'l'], 'read'), 'l');
  assert.equal(displayOf(findTopic(boards, 'b')!).open, false, 'no board inside a card');
  assert.equal(laneFlagOf(findTopic(boards, 'l')!), null, 'no lane mark');

  // Refused, writing nothing. The dropped Nodes: the central Node, the board's Node or one above it, a card already on
  // the board, a note box (a later step), a hidden Node, one holding an open board, an unknown id. The card: the board's
  // Node, a lane, a Node off the board, reference material, a picture, a board of its own, a Direct card while lanes are
  // shown (it would become a lane), an unknown id.
  const no = make();
  no.children!.detached = [
    { id: 'note', title: 'A note', formaNote: true, position: { x: 0, y: 0 }, notes: { plain: { content: 'x' } } },
    { id: 'hid', title: 'Hidden', formaTask: { hidden: true }, position: { x: 0, y: 40 } },
    { id: 'holds', title: 'Holds', position: { x: 0, y: 80 }, children: { attached: [{ id: 'ib', title: 'Inner', formaKanban: { open: true } }] } },
  ] as RawTopic[];
  findTopic(no, 'ethics')!.formaTask = { kind: 'reference' };
  findTopic(no, 'write')!.children!.attached!.push(
    { id: 'pic', title: '', formaFile: { kind: 'picture' } } as unknown as RawTopic,
    { id: 'inner', title: 'Inner', formaKanban: { open: true } } as unknown as RawTopic,
  );
  const before = JSON.stringify(no);
  for (const [ids, card] of [[['root'], 'read'], [['project'], 'read'], [['ethics'], 'read'], [['draft'], 'read'],
    [['note'], 'read'], [['hid'], 'read'], [['holds'], 'read'], [['missing'], 'read'], [['other', 'project'], 'read'],
    [['other'], 'project'], [['other'], 'review'], [['other'], 'other'], [['other'], 'ethics'], [['other'], 'pic'],
    [['other'], 'inner'], [['other'], 'contact'], [['other'], 'missing'], [[], 'read']] as const) {
    assert.equal(canDropOnCard(no, 'project', 'auto', [...ids], card), false, JSON.stringify(ids) + ' onto ' + card);
    assert.equal(dropOnCard(no, 'project', 'auto', [...ids], card), null, JSON.stringify(ids) + ' onto ' + card);
  }
  assert.equal(canDropOnCard(no, 'project', 'all', ['other'], 'review'), false, 'Lanes All: a lane is still a row');
  assert.equal(JSON.stringify(no), before, 'a refused drop writes nothing');
  // Lanes None: every Node under the board's Node is a card, so a Direct card takes subtasks.
  assert.equal(dropOnCard(no, 'project', 'none', ['other'], 'contact'), 'other');
  console.log('ok - map Nodes let go on a card are its subtasks');
}

{
  // A lane dragged out of its board (owner's answer 2026-12-15): the lane Node, with its cards and subtasks, becomes a
  // board of its own, floating where it is let go, or a board under the map Node it is let go on. Its cards stay the
  // cards of its rows, so it has no lanes (a card with subtasks would be one), and it keeps the look of the board it left.
  const root = make();
  setDisplay(findTopic(root, 'project')!, { open: true, style: 'top', compact: true, subtasks: 'cards' });
  const before = JSON.stringify(root);
  assert.equal(dragOutLane(root, 'project', 'search', { x: 1, y: 2 }), null, 'a card is no lane');
  assert.equal(dragOutLane(root, 'project', 'contact', { x: 1, y: 2 }), null, 'a card of Direct tasks is no lane');
  assert.equal(dragOutLane(root, 'project', 'project', { x: 1, y: 2 }), null, 'not the board itself');
  assert.equal(dragOutLane(root, 'project', 'review', { x: 1, y: 2 }, 'search'), null, 'not under a Node of its own board');
  assert.equal(dragOutLane(root, 'project', 'missing', { x: 1, y: 2 }), null);
  assert.equal(JSON.stringify(root), before, 'a refused drag writes nothing');
  assert.equal(dragOutLane(root, 'project', 'review', { x: 300, y: 40 }), 'review');
  assert.deepEqual(attached(findTopic(root, 'project')!).map(t => t.id), ['write', 'contact', 'ethics'], 'the lane leaves the board');
  assert.deepEqual((root.children!.detached as RawTopic[]).map(t => t.id), ['review'], 'it floats');
  assert.deepEqual(findTopic(root, 'review')!.position, { x: 300, y: 40 });
  assert.deepEqual(attached(findTopic(root, 'review')!).map(t => t.id), ['search', 'read', 'criteria'], 'its cards come along');
  assert.deepEqual(attached(findTopic(root, 'search')!).map(t => t.id), ['scopus', 'psyc'], 'and their subtasks');
  const d = displayOf(findTopic(root, 'review')!);
  assert.deepEqual([d.open, d.grouping, d.style, d.compact, d.subtasks], [true, 'none', 'top', true, 'cards'], 'a board with no lanes, in the old look');
  assert.equal(displayOf(findTopic(root, 'project')!).grouping, 'auto', 'the old board is as it was');
  // Its cards are the cards of its one row now.
  const out = objectBoard(root, 'review', 'none')!;
  assert.deepEqual(out.direct.backlog.concat(out.direct.wip, out.direct.done).map(c => c.topic.id).sort(), ['criteria', 'read', 'search']);
  // Let go on a map Node: the board hangs under it.
  const next = make();
  assert.equal(dragOutLane(next, 'project', 'write', { x: 0, y: 0 }, 'other'), 'write');
  assert.deepEqual(attached(findTopic(next, 'other')!).map(t => t.id), ['write']);
  assert.equal(displayOf(findTopic(next, 'write')!).open, true);
  console.log('ok - a lane dragged out of its board is a board of its own');
}

{
  // A board dragged back into a board (owner's answers 2026-12-15). Let go in a cell it is ONE card there: its cards are
  // that card's subtasks, its status follows the column, and it is a board no more (its own display choices go).
  const root = make();
  assert.equal(dragOutLane(root, 'project', 'review', { x: 300, y: 40 }), 'review');
  setDisplay(findTopic(root, 'review')!, { compact: true, width: 900 });
  assert.equal(canDropIntoBoard(root, 'project', 'auto', ['review'], 'write'), true, 'an open board may come in');
  assert.equal(canDropIntoBoard(root, 'project', 'auto', ['review'], 'direct'), false, 'not into Direct tasks: it would be a lane');
  assert.equal(dropIntoBoard(root, 'project', 'auto', ['review'], 'write', 'done', null), 'review');
  assert.deepEqual(attached(findTopic(root, 'write')!).map(t => t.id), ['draft', 'review'], 'it is a card of the row');
  assert.equal(findTopic(root, 'review')!.formaKanban, undefined, 'and a board no more');
  assert.equal(findTopic(root, 'review')!.position, undefined, 'with no place of its own');
  assert.deepEqual(attached(findTopic(root, 'review')!).map(t => t.id), ['search', 'read', 'criteria'], 'its cards are its subtasks');
  assert.equal(manualOf(findTopic(root, 'review')!), 'done', 'it takes the column by hand');
  // A board that holds another board under it stays on the map (a board inside a board is not drawn).
  const nested = make();
  dragOutLane(nested, 'project', 'review', { x: 300, y: 40 });
  setDisplay(findTopic(nested, 'search')!, { open: true });
  assert.equal(canDropIntoBoard(nested, 'project', 'auto', ['review'], 'write'), false, 'a board holding a board');
  console.log('ok - a board let go in a cell is one card of it');
}

{
  // Let go on the lane column it is a new lane there, before the lane it is let go on (null: after the last).
  const root = make();
  dragOutLane(root, 'project', 'review', { x: 300, y: 40 });
  setDisplay(findTopic(root, 'review')!, { style: 'top' });
  const before = JSON.stringify(root);
  assert.equal(canDropAsLanes(root, 'project', 'auto', ['review'], 'nowhere'), false, 'before no lane of the board');
  assert.equal(canDropAsLanes(root, 'project', 'auto', ['write'], null), false, 'a lane of the board already (that is a lane drag)');
  assert.equal(canDropAsLanes(root, 'project', 'auto', ['project'], null), false, 'not the board itself');
  assert.equal(canDropAsLanes(root, 'project', 'none', ['review'], null), false, 'a board with no lanes has none to take');
  assert.equal(dropAsLanes(root, 'project', 'auto', ['root'], null), null, 'not the central Node');
  assert.equal(JSON.stringify(root), before, 'a refused drop writes nothing');
  assert.equal(dropAsLanes(root, 'project', 'auto', ['review'], 'write'), 'review');
  assert.deepEqual(attached(findTopic(root, 'project')!).map(t => t.id), ['review', 'write', 'contact', 'ethics'], 'before Writing');
  assert.equal(findTopic(root, 'review')!.formaKanban, undefined, 'a board no more');
  assert.deepEqual(objectBoard(root, 'project')!.lanes.map(l => l.area.id), ['review', 'write'], 'a lane of the board');
  assert.deepEqual(attached(findTopic(root, 'review')!).map(t => t.id), ['search', 'read', 'criteria'], 'with its cards');
  // A Node with no tasks becomes a lane too (it is marked one), after the last lane.
  assert.equal(dropAsLanes(root, 'project', 'auto', ['other'], null), 'other');
  assert.equal(attached(findTopic(root, 'project')!).slice(-1)[0].id, 'other');
  assert.equal(isLane(findTopic(root, 'other')!), true, 'shown as a lane');
  assert.deepEqual(objectBoard(root, 'project')!.lanes.map(l => l.area.id), ['review', 'write', 'other']);
  // Not a picture: it would be an empty lane.
  const pic = findTopic(root, 'ethics')!;
  const away = make();
  (findTopic(away, 'other')!.children = { attached: [{ ...pic, id: 'pic', formaFile: { path: 'a.png' } } as RawTopic] });
  assert.equal(canDropAsLanes(away, 'project', 'auto', ['pic'], null), false, 'a picture is no lane');
  // Dragged out and back into a cell, a Node marked a lane is a plain card again.
  assert.equal(dragOutLane(root, 'project', 'other', { x: 0, y: 0 }), 'other');
  assert.equal(dropIntoBoard(root, 'project', 'auto', ['other'], 'write', 'backlog', null), 'other');
  assert.equal(taskOf(findTopic(root, 'other')!).lane, undefined, 'the lane mark goes');
  console.log('ok - a board let go on the lane column is a new lane');
}

{
  // A lane dragged out keeps its colour, the lanes left keep theirs, and dragging it back gives the same colour.
  const root = make();
  const colours = (): number[] => colourIndexes(objectBoard(root, 'project')!.lanes.map(l => l.area));
  assert.deepEqual(colours(), [0, 1], 'an old file shows the colours it always had');
  assert.equal(dragOutCard(root, 'project', 'review', { x: 400, y: 0 }), 'review');
  assert.deepEqual(colours(), [1], 'the lane left keeps its colour');
  assert.deepEqual(colourIndexes(root.children!.detached as RawTopic[]), [0], 'the lane that went out keeps its colour');
  assert.ok(moveTopic(root, 'review', 'project', 0));
  assert.deepEqual(colours(), [0, 1], 'and it has it again when it goes back');
  dragOutCard(root, 'project', 'review', { x: 400, y: 0 });
  attached(findTopic(root, 'project')!).push({ id: 'new', title: 'New', children: { attached: [{ id: 'n1', title: 'x' }] } });
  assert.deepEqual(colours(), [1, 0], 'a new lane takes the colour the lane that left had');
}

{
  // Reordering lanes does not recolour them: the colour belongs to the lane.
  const root = make();
  assert.equal(reorderLane(root, 'project', 'write', 'review', false), 'write');
  const lanes = objectBoard(root, 'project')!.lanes.map(l => l.area);
  assert.deepEqual(lanes.map(l => l.id), ['write', 'review']);
  assert.deepEqual(colourIndexes(lanes), [1, 0]);
}
