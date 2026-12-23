import assert from 'node:assert/strict';
import { type RawTopic, attached } from '../xmind';
import { cardsWithSubtasks, objectBoard, lanes } from './projection';

const search: RawTopic = { id: 'search', formaTask: { status: 'done' }, children: { attached: [
  { id: 'scopus', formaTask: { status: 'done' } }, { id: 'psyc' },
] } };
const review: RawTopic = { id: 'review', branch: 'folded', children: { attached: [search, { id: 'read' }] } };
const project: RawTopic = { id: 'project', children: { attached: [review, { id: 'contact' }] } };
const file: RawTopic = { id: 'root', children: { attached: [project, { id: 'other' }], detached: [
  { id: 'floating', children: { attached: [
    { id: 'later', formaTask: { rank: 'z' } }, { id: 'earlier' }, { id: 'hidden', formaTask: { hidden: true } },
  ] } },
] } };
const snapshot = structuredClone(file);
const before = lanes(file);
const mixed = objectBoard(file, 'project')!;
assert.equal(mixed.scope, project);
assert.deepEqual(mixed.direct.backlog.map(c => c.topic.id), ['contact']);
assert.deepEqual(mixed.lanes.map(l => l.area.id), ['review']);
const columns = mixed.lanes[0].columns;
assert.deepEqual(columns.backlog.map(c => c.topic.id), ['read']);
assert.deepEqual(columns.wip.map(c => c.topic.id), ['search']);
assert.equal(columns.wip[0].topic, search);
assert.deepEqual(attached(columns.wip[0].topic).map(t => t.id), ['scopus', 'psyc']);
assert.deepEqual(columns.done, []);

const nested = objectBoard(file, 'review')!;
assert.deepEqual(nested.direct.backlog.map(c => c.topic.id), ['read']);
assert.deepEqual(nested.lanes.map(l => l.area.id), ['search']);
assert.deepEqual(nested.lanes[0].columns.done.map(c => c.topic.id), ['scopus']);
const flat = objectBoard(file, 'search')!;
assert.deepEqual(flat.lanes, []);
assert.deepEqual(flat.direct.backlog.map(c => c.topic.id), ['psyc']);
assert.deepEqual(flat.direct.done.map(c => c.topic.id), ['scopus']);
const floating = objectBoard(file, 'floating')!;
assert.deepEqual(floating.lanes, []);
assert.deepEqual(floating.direct.backlog.map(c => c.topic.id), ['earlier', 'later']);
const leaf = objectBoard(file, 'contact')!;
assert.deepEqual(leaf.lanes, []);
assert.deepEqual(leaf.direct, { backlog: [], wip: [], done: [] });
assert.equal(objectBoard(file, 'missing'), null);
assert.deepEqual(file, snapshot);
assert.deepEqual(lanes(file), before);
assert.equal(objectBoard(snapshot, 'project')!.scope, attached(snapshot)[0], 'resolve again after undo');
console.log('ok - object board scope, grouping and read-only projection');

const ungrouped = objectBoard(file, 'project', 'none')!;
assert.deepEqual(ungrouped.lanes, []);
assert.deepEqual(ungrouped.direct.wip.map(c => c.topic.id), ['review']);
assert.deepEqual(ungrouped.direct.backlog.map(c => c.topic.id), ['contact']);
assert.deepEqual(objectBoard(file, 'project', 'auto'), mixed);
assert.deepEqual(objectBoard(file, 'search', 'auto'), flat, 'direct tasks are never empty lanes');

{
  // Subtasks as cards (Kanban 5c): every task under a row is a card in the column of its own status.
  const tree: RawTopic = { id: 'scope', title: 'Scope', children: { attached: [
    { id: 'lane', title: 'Literature Review', children: { attached: [
      { id: 'search', title: 'Search papers', children: { attached: [
        { id: 'scopus', title: 'Scopus', formaTask: { status: 'done' } },
        { id: 'psyc', title: 'PsycINFO', children: { attached: [
          { id: 'deep', title: 'Query', formaTask: { status: 'wip' } },
          { id: 'ref', title: 'Notes', formaTask: { kind: 'reference' }, children: { attached: [{ id: 'under-ref' }] } },
        ] } },
        { id: 'gone', title: 'Gone', formaTask: { hidden: true }, children: { attached: [{ id: 'gone-kid' }] } },
      ] } },
      { id: 'read', title: 'Read papers' },
    ] } },
    { id: 'loose', title: 'Loose', children: { attached: [{ id: 'loose-kid', title: 'Kid' }] }, formaTask: { lane: false } },
  ] } };
  const ids = (list: { topic: RawTopic }[]) => list.map(c => c.topic.id);
  const inside = objectBoard(tree, 'scope', 'auto')!;
  assert.deepEqual(ids(inside.lanes[0].columns.backlog), ['read'], 'Inside: only the direct tasks are cards');
  assert.deepEqual(objectBoard(tree, 'scope', 'auto', 'inside'), inside, 'Inside is the default');

  const cards = objectBoard(tree, 'scope', 'auto', 'cards')!;
  const lane = cards.lanes[0].columns;
  // The parent stays a card with its rolled status; the order is the tree order, so a subtask sits after its parent.
  assert.deepEqual(ids(lane.backlog), ['read'], 'PsycINFO has a WIP task: it is WIP, not Backlog');
  assert.deepEqual(ids(lane.wip), ['search', 'psyc', 'deep']);
  assert.deepEqual(ids(lane.done), ['scopus']);
  assert.deepEqual(lane.wip.map(c => c.parent), [undefined, 'Search papers', 'PsycINFO'], 'a subtask knows its parent');
  assert.deepEqual(lane.wip.map(c => c.path), ['', 'Search papers', 'Search papers › PsycINFO']);
  // A Reference Node and what is under it, and a hidden card and what is under it, are no cards.
  const all = [...lane.backlog, ...lane.wip, ...lane.done].map(c => c.topic.id);
  for (const gone of ['ref', 'under-ref', 'gone', 'gone-kid']) assert.equal(all.includes(gone), false, gone);
  // An untitled Node on the way keeps its place in the path.
  const odd: RawTopic = { id: 'o', title: 'Odd', children: { attached: [{ id: 'o1', children: { attached: [{ id: 'o2', title: 'Deep' }] } }] } };
  const oddCards = objectBoard({ id: 'r', children: { attached: [odd] } }, 'r', 'none', 'cards')!.direct.backlog;
  assert.deepEqual(oddCards.map(c => [c.topic.id, c.parent, c.path]), [['o', undefined, ''], ['o1', 'Odd', 'Odd'], ['o2', 'Untitled', 'Odd › Untitled']]);
  // A card shown as a card (Show as card) brings its subtasks into the Direct tasks.
  assert.deepEqual(ids(cards.direct.backlog), ['loose', 'loose-kid']);
  assert.deepEqual(ids(inside.direct.backlog), ['loose']);
  // Lanes None: every task of the scope is in the one row.
  const none = objectBoard(tree, 'scope', 'none', 'cards')!;
  assert.deepEqual(ids(none.direct.wip), ['lane', 'search', 'psyc', 'deep']);
  console.log('ok - Subtasks as cards: every level is a card, Reference and hidden are not');
}

// ---- the cards "Collapse all" folds: those that list subtasks, in lanes and Direct tasks alike
{
  const t: RawTopic = { id: 'p', children: { attached: [
    { id: 'lane', children: { attached: [{ id: 'has', children: { attached: [{ id: 'x' }] } }, { id: 'leaf' },
      { id: 'onlyhidden', children: { attached: [{ id: 'h', formaTask: { hidden: true } }, { id: 'r', formaTask: { kind: 'reference' } }] } }] } },
    { id: 'direct' },
  ] } };
  assert.deepEqual(cardsWithSubtasks(objectBoard(t, 'p')!), ['has']);
  assert.deepEqual(cardsWithSubtasks(objectBoard(t, 'p', 'none')!), ['lane'], 'Lanes None: the lane Node is a card with subtasks');
}
