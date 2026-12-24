// Which boards a map shows and where each is drawn (board/frame.ts, Add view V2). Run with `npm test`.
import assert from 'node:assert/strict';
import { colourIndexes } from '../core/colours';
import { type RawTopic, attached, findTopic } from '../xmind';
import { DEFAULT_DISPLAY, displayOf, setDisplay } from './display';
import { DrawnCards, frameDisplay, isInPlace, openFrames, setFrameDisplay } from './frame';
import { dragOutLane, reorderLane } from './objectcards';

const make = (): RawTopic => ({ id: 'root', title: 'Root', children: {
  attached: [
    { id: 'thesis', title: 'Thesis', children: { attached: [
      { id: 'write', title: 'Write', children: { attached: [{ id: 'draft', title: 'Draft' }] } },
      { id: 'read', title: 'Read', children: { attached: [{ id: 'paper', title: 'Paper' }] } },
    ] } },
    { id: 'plan', title: 'Plan', formaKanban: { open: true } },
    { id: 'ref', title: 'Ref', formaTask: { kind: 'reference' }, formaKanban: { open: true }, children: { attached: [{ id: 'inref', title: 'In ref' }] } },
  ],
  detached: [],
} });
/** The map with a box beside each branch named (box id: branch id). */
const withViews = (of: Record<string, string>, root = make()): RawTopic => {
  root.children!.detached = Object.entries(of).map(([id, source]) => ({ id, title: 'View', formaView: { of: source, as: 'kanban' } }));
  return root;
};
const frames = (root: RawTopic, hidden: string[] = []): [string, string][] => [...openFrames(root, new Set(hidden))];

{
  assert.deepEqual(frames(make()), [['plan', 'plan']], 'a board in place is its own source; Reference material is no board');
  assert.deepEqual(frames(make(), ['plan']), [], 'one that navigation closed is left out');
  const root = withViews({ box: 'thesis', box2: 'thesis' });
  const open = openFrames(root, new Set(['box']));
  assert.deepEqual([...open], [['plan', 'plan'], ['box', 'thesis'], ['box2', 'thesis']], 'one branch in two boxes, and in place nowhere; navigation closes no box');
  assert.deepEqual([isInPlace(open, 'plan'), isInPlace(open, 'box'), isInPlace(open, 'thesis')], [true, false, false]);
  setDisplay(findTopic(root, 'thesis')!, { open: true });
  assert.equal(frames(root).length, 4, 'in place and beside at once');
  assert.deepEqual(frames(withViews({ box: 'gone', box2: 'inref' })).map(([f]) => f), ['plan'], 'no board for a branch that is gone, or is Reference material');
  assert.deepEqual(frames(withViews({ box: 'root' }))[1], ['box', 'root'], 'the central Node has a board beside it too');
  // Each frame has its own Display.
  const box = findTopic(root, 'box')!;
  assert.equal(setFrameDisplay(box, { compact: true }), true);
  assert.deepEqual([frameDisplay(box).compact, frameDisplay(findTopic(root, 'box2')!).compact, frameDisplay(findTopic(root, 'thesis')!).compact], [true, false, false]);
}
{
  // One card in several boards.
  const open = new Map([['box', 'thesis'], ['box2', 'thesis'], ['thesis', 'thesis']]);
  const cards = new DrawnCards();
  assert.deepEqual([cards.has('draft'), cards.pick('draft', 'box', open), cards.inPlace('draft', open)], [false, null, null]);
  cards.add('draft', 'box');
  cards.add('draft', 'box2');
  assert.equal(cards.pick('draft', null, open), 'box', 'the first that draws it');
  assert.equal(cards.pick('draft', 'box2', open), 'box2', 'the one it was pressed in');
  assert.equal(cards.inPlace('draft', open), null, 'the map draws it too, so no board stands for it');
  cards.add('draft', 'thesis');
  assert.equal(cards.pick('draft', null, open), 'thesis', 'else the board in place');
  assert.equal(cards.pick('draft', 'plan', open), 'thesis', 'a board that does not draw it is not asked');
  assert.equal(cards.inPlace('draft', open), 'thesis');
  cards.forget('thesis');
  cards.forget('box');
  assert.deepEqual([cards.inFrame('draft', 'box'), cards.inFrame('draft', 'box2'), cards.has('draft')], [false, true, true]);
  cards.forget('box2');
  assert.equal(cards.has('draft'), false);
}
{
  // A board that keeps its Display on another Node than the one it shows: that Display counts, not the shown Node's.
  const root = make();
  setDisplay(findTopic(root, 'thesis')!, { grouping: 'none' });
  assert.equal(dragOutLane(root, 'thesis', 'read', { x: 1, y: 2 }), null, 'with the Node\'s own choice it has no lanes');
  const look = { ...DEFAULT_DISPLAY, grouping: 'all' as const, compact: true };
  assert.equal(reorderLane(root, 'thesis', 'read', 'write', false, look), 'read');
  assert.deepEqual(attached(findTopic(root, 'thesis')!).map((t) => t.id), ['read', 'write']);
  assert.deepEqual(colourIndexes(attached(findTopic(root, 'thesis')!)), [1, 0], 'its lanes keep the colours they showed');
  assert.equal(dragOutLane(root, 'thesis', 'read', { x: 1, y: 2 }, null, look), 'read');
  assert.equal(displayOf(findTopic(root, 'read')!).compact, true, 'a lane taken out keeps the look of the board it left');
  assert.equal(displayOf(findTopic(root, 'thesis')!).grouping, 'none', 'the shown Node keeps its own choices');
}
console.log('Board frame tests passed');
