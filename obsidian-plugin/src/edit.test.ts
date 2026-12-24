// Editing rules (src/edit.ts). Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from './xmind';
import { addChild, addSibling, deleteTopic, navigate, toggleFold, History, newId, moveTopic, floatTopic, setWidth, resetWidth, moveTopics, floatTopics, deleteTopics } from './edit';
import { colourIndexes } from './core/colours';
import { Hints, share, thaw } from './store/snapshot';
import type { Sheets } from './store/livesnap';

function map(): RawSheet[] {
  // root
  //   a (a1, a2)
  //   b
  //   c (folded: c1)
  return [
    {
      id: 's',
      rootTopic: {
        id: 'root',
        title: 'Root',
        children: {
          attached: [
            { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }, { id: 'a2', title: 'A2' }] } },
            { id: 'b', title: 'B' },
            { id: 'c', title: 'C', branch: 'folded', children: { attached: [{ id: 'c1', title: 'C1' }] } },
          ],
        },
      },
    },
  ];
}
const ids = (t: RawTopic): string[] => attached(t).map((c) => c.id);

// newId
assert.match(newId(), /^[0-9a-f]{32}$/);
assert.notEqual(newId(), newId());

// addChild
{
  const root = map()[0].rootTopic;
  const n = addChild(root, 'b')!;
  assert.deepEqual(ids(findTopic(root, 'b')!), [n]);
  assert.equal(findTopic(root, n)!.title, 'Child Node');
  const m = addChild(root, 'root')!;
  assert.equal(ids(root).slice(-1)[0], m);
  assert.equal(findTopic(root, m)!.title, 'Main Node');
  const k = addChild(root, 'c')!;
  assert.equal(findTopic(root, 'c')!.branch, undefined, 'adding unfolds');
  assert.deepEqual(ids(findTopic(root, 'c')!), ['c1', k]);
  assert.equal(addChild(root, 'nope'), null);
}
console.log('ok - addChild');

// addSibling
{
  const root = map()[0].rootTopic;
  const after = addSibling(root, 'a1')!;
  assert.deepEqual(ids(findTopic(root, 'a')!), ['a1', after, 'a2']);
  const before = addSibling(root, 'b', true)!;
  assert.deepEqual(ids(root), ['a', before, 'b', 'c']);
  const onRoot = addSibling(root, 'root')!;
  assert.equal(ids(root).slice(-1)[0], onRoot, 'Enter on the root adds a child');
}
console.log('ok - addSibling');

// deleteTopic: next sibling, else previous, else parent; root stays
{
  const root = map()[0].rootTopic;
  assert.equal(deleteTopic(root, 'a1'), 'a2');
  assert.equal(deleteTopic(root, 'a2'), 'a');
  assert.deepEqual(ids(findTopic(root, 'a')!), []);
  assert.equal(deleteTopic(root, 'c'), 'b');
  assert.equal(findTopic(root, 'c1'), null, 'children go too');
  assert.equal(deleteTopic(root, 'root'), null);
  assert.ok(findTopic(root, 'root'));
}
console.log('ok - deleteTopic');

// toggleFold
{
  const root = map()[0].rootTopic;
  assert.equal(toggleFold(root, 'a'), 'a');
  assert.equal(findTopic(root, 'a')!.branch, 'folded');
  assert.equal(toggleFold(root, 'a'), 'a');
  assert.equal(findTopic(root, 'a')!.branch, undefined);
  assert.equal(toggleFold(root, 'b'), null, 'no children: nothing to fold');
  assert.equal(toggleFold(root, 'c'), 'c');
  assert.equal(findTopic(root, 'c')!.branch, undefined);
}
console.log('ok - toggleFold');

// navigate
{
  const root = map()[0].rootTopic;
  assert.equal(navigate(root, 'root', 'right'), 'a');
  assert.equal(navigate(root, 'a', 'right'), 'a1');
  assert.equal(navigate(root, 'a1', 'down'), 'a2');
  assert.equal(navigate(root, 'a2', 'down'), 'a2', 'stops at the last sibling');
  assert.equal(navigate(root, 'a2', 'up'), 'a1');
  assert.equal(navigate(root, 'a1', 'left'), 'a');
  assert.equal(navigate(root, 'root', 'left'), 'root');
  assert.equal(navigate(root, 'c', 'right'), 'c', 'folded: stay');
  assert.equal(navigate(root, 'gone', 'up'), 'root');
}
console.log('ok - navigate');

// History: a step is a snapshot of the map from before an edit (src/store/snapshot.ts), swapped with what is on screen.
{
  let sheets = map();
  let sel: string | null = 'b';
  const hints = new Hints();
  let last: Sheets | null = null;
  /** The map as it is now, sharing what did not change with the snapshot before (what MapStore.snapshot does). */
  const snap = (): Sheets => (last = share<RawSheet[]>(last, sheets, hints));
  const h = new History();
  assert.equal(h.canUndo, false);
  h.record(snap(), sel);
  sel = deleteTopic(sheets[0].rootTopic, 'b');
  h.record(snap(), sel);
  sel = addChild(sheets[0].rootTopic, 'a');
  const afterBoth = JSON.stringify(sheets);
  assert.equal(h.undoCount, 2);
  assert.equal(h.snapshots.length, 2);

  let r = h.undo(snap(), sel)!;
  sheets = thaw(r.snap as Sheets) as RawSheet[]; sel = r.selected; last = r.snap as Sheets;
  assert.equal(sel, 'c', 'selection from before the add (set by the delete)');
  assert.deepEqual(ids(findTopic(sheets[0].rootTopic, 'a')!), ['a1', 'a2']);
  r = h.undo(snap(), sel)!;
  sheets = thaw(r.snap as Sheets) as RawSheet[]; sel = r.selected; last = r.snap as Sheets;
  assert.equal(sel, 'b');
  assert.equal(JSON.stringify(sheets), JSON.stringify(map()));
  assert.equal(h.undo(snap(), sel), null);
  assert.equal(h.snapshots.length, 2, 'the steps wait in redo');

  r = h.redo(snap(), sel)!; sheets = thaw(r.snap as Sheets) as RawSheet[]; sel = r.selected; last = r.snap as Sheets;
  r = h.redo(snap(), sel)!; sheets = thaw(r.snap as Sheets) as RawSheet[]; sel = r.selected; last = r.snap as Sheets;
  assert.equal(JSON.stringify(sheets), afterBoth);
  assert.equal(h.redo(snap(), sel), null);

  // A new change drops the redo list.
  h.undo(snap(), sel);
  h.record(snap(), sel);
  assert.equal(h.canRedo, false);

  // Kept to History.LIMIT steps; the oldest go first.
  const capped = new History();
  for (let i = 0; i < History.LIMIT + 5; i++) {
    const s = map();
    s[0].rootTopic.title = `v${i}`;
    capped.record(share<RawSheet[]>(null, s), null);
  }
  const top = share<RawSheet[]>(null, map());
  let n = 0, title = '';
  for (let r2; (r2 = capped.undo(top, null)); n++) title = (r2.snap as Sheets)[0].rootTopic.title!;
  assert.equal(n, History.LIMIT);
  assert.equal(title, 'v5');
  capped.clear();
  assert.equal(capped.canUndo || capped.canRedo, false);
}
console.log('ok - undo / redo');

// Floating (detached) topics
{
  const root: RawTopic = {
    id: 'root', title: 'Root',
    children: {
      attached: [{ id: 'a', title: 'A' }],
      detached: [
        { id: 'f', title: 'F', position: { x: 300, y: 0 }, children: { attached: [{ id: 'f1', title: 'F1' }] } },
        { id: 'g', title: 'G', position: { x: 300, y: 100 } },
      ],
    },
  };
  assert.ok(findTopic(root, 'f1'), 'findTopic sees floating branches');
  const kid = addSibling(root, 'f')!; // a floating topic gets a child instead
  assert.deepEqual(ids(findTopic(root, 'f')!), ['f1', kid]);
  assert.equal(navigate(root, 'f', 'left'), 'f', 'no jump to the root');
  assert.equal(navigate(root, 'f', 'down'), 'g');
  assert.equal(navigate(root, 'f1', 'left'), 'f');
  assert.equal(deleteTopic(root, 'g'), 'root', 'deleting a floating topic selects the root');
  assert.equal(findTopic(root, 'g'), null);
}
console.log('ok - floating topics in edit rules');

// moveTopic / floatTopic (drag and drop)
{
  const root = map()[0].rootTopic;
  assert.equal(moveTopic(root, 'b', 'a', 1), 'b', 'between a1 and a2');
  assert.deepEqual(ids(findTopic(root, 'a')!), ['a1', 'b', 'a2']);
  assert.equal(moveTopic(root, 'a1', 'root', 99), 'a1', 'slot past the end goes last');
  assert.deepEqual(ids(root), ['a', 'c', 'a1']);
  assert.equal(moveTopic(root, 'c', 'root', 0), 'c', 'reorder among siblings');
  assert.deepEqual(ids(root), ['c', 'a', 'a1']);
  assert.equal(moveTopic(root, 'a', 'b', 0), null, 'not into its own descendant');
  assert.equal(moveTopic(root, 'a', 'a', 0), null, 'not into itself');
  assert.equal(moveTopic(root, 'root', 'a', 0), null, 'the root stays');
  moveTopic(root, 'b', 'c', 0);
  assert.equal(findTopic(root, 'c')!.branch, undefined, 'dropping into a folded topic unfolds it');
  assert.deepEqual(ids(findTopic(root, 'c')!), ['b', 'c1']);
}
{
  const root = map()[0].rootTopic;
  assert.equal(floatTopic(root, 'a', { x: 10.4, y: -20 }), 'a');
  assert.deepEqual(ids(root), ['b', 'c']);
  const a = findTopic(root, 'a')!;
  assert.deepEqual(a.position, { x: 10, y: -20 });
  assert.deepEqual(ids(a), ['a1', 'a2'], 'keeps its subtree');
  floatTopic(root, 'b', { x: 0, y: 0 });
  floatTopic(root, 'a', { x: 5, y: 5 });
  assert.deepEqual((root.children!.detached as RawTopic[]).map((t) => t.id), ['a', 'b'], 'moving a floating topic keeps its place');
  assert.deepEqual(a.position, { x: 5, y: 5 });
  assert.equal(moveTopic(root, 'a', 'c', 0), 'a', 'floating topic attaches again');
  assert.equal(a.position, undefined);
  assert.equal(floatTopic(root, 'root', { x: 0, y: 0 }), null);
}
console.log('ok - move and float topics');

// setWidth / resetWidth (dragging a topic's border)
{
  const root = map()[0].rootTopic;
  assert.equal(setWidth(root, 'b', 180.6, 60, 'right'), 'b');
  assert.equal(findTopic(root, 'b')!.customWidth, 181);
  setWidth(root, 'b', 5, 181, 'right', 40);
  assert.equal(findTopic(root, 'b')!.customWidth, 40, 'not below the minimum');
  setWidth(root, 'b', 99999, 40, 'right');
  assert.equal(findTopic(root, 'b')!.customWidth, 3000, 'Xmind caps at 3000');
  assert.equal(findTopic(root, 'b')!.position, undefined, 'attached topics get no position');
  assert.equal(resetWidth(root, 'b'), 'b');
  assert.equal(findTopic(root, 'b')!.customWidth, undefined);
  assert.equal(resetWidth(root, 'b'), null, 'nothing to reset');
  assert.equal(setWidth(root, 'nope', 100, 50, 'right'), null);
}
{
  const root = map()[0].rootTopic;
  floatTopic(root, 'a', { x: 100, y: 50 });
  setWidth(root, 'a', 140, 100, 'right');
  assert.deepEqual(findTopic(root, 'a')!.position, { x: 120, y: 50 }, 'right border: left border stays');
  setWidth(root, 'a', 100, 140, 'left');
  assert.deepEqual(findTopic(root, 'a')!.position, { x: 140, y: 50 }, 'left border: right border stays');
}
console.log('ok - set and reset width');

// Several topics at once (multi-select drag / delete)
{
  const root = map()[0].rootTopic;
  assert.equal(moveTopics(root, ['a1', 'b'], 'c', 1), 'b', 'into c after c1, keeping order');
  assert.deepEqual(ids(findTopic(root, 'c')!), ['c1', 'a1', 'b']);
  assert.deepEqual(ids(root), ['a', 'c']);
  assert.equal(moveTopics(root, ['a', 'c'], 'c1', 0), null, 'not into one of them');
  assert.deepEqual(ids(root), ['a', 'c'], 'nothing moved');
}
{
  const root = map()[0].rootTopic;
  assert.equal(moveTopics(root, ['a', 'b'], 'root', 1), 'b', 'reorder among the others (only c left: after it)');
  assert.deepEqual(ids(root), ['c', 'a', 'b']);
}
{
  const root = map()[0].rootTopic;
  assert.equal(floatTopics(root, ['a', 'b'], [{ x: 10, y: 0 }, { x: 10, y: 50 }]), 'b');
  assert.deepEqual((root.children!.detached as RawTopic[]).map((t) => [t.id, t.position]), [['a', { x: 10, y: 0 }], ['b', { x: 10, y: 50 }]]);
  assert.equal(floatTopics(root, ['root'], [{ x: 0, y: 0 }]), null);
}
{
  const root = map()[0].rootTopic;
  assert.equal(deleteTopics(root, ['a', 'b']), 'c', 'next after the last deleted');
  assert.deepEqual(ids(root), ['c']);
  const r2 = map()[0].rootTopic;
  assert.equal(deleteTopics(r2, ['b', 'c']), 'a');
}
console.log('ok - several topics');

// navigate on the left side (Xmind's rules)
{
  const r: RawTopic = { id: 'r', title: 'R', children: { attached: [
    { id: 'a', title: 'A' }, { id: 'b', title: 'B' },
    { id: 'c', title: 'C', children: { attached: [{ id: 'c1', title: 'C1' }, { id: 'c2', title: 'C2' }] } },
    { id: 'd', title: 'D' },
  ] } };
  const side = (id: string): 1 | -1 => (['c', 'd', 'c1', 'c2'].includes(id) ? -1 : 1);
  assert.equal(navigate(r, 'r', 'right', side), 'a');
  assert.equal(navigate(r, 'r', 'left', side), 'd', 'last child: top of the left side');
  assert.equal(navigate(r, 'd', 'down', side), 'c', 'left half reads bottom-up');
  assert.equal(navigate(r, 'c', 'up', side), 'd');
  assert.equal(navigate(r, 'c', 'down', side), 'c', 'does not cross to the right side');
  assert.equal(navigate(r, 'b', 'down', side), 'b', 'nor from right to left');
  assert.equal(navigate(r, 'c', 'left', side), 'c1', 'left = first child');
  assert.equal(navigate(r, 'c1', 'right', side), 'c', 'right = parent');
  assert.equal(navigate(r, 'c1', 'down', side), 'c2', 'deeper levels read down');
  assert.equal(navigate(r, 'd', 'right', side), 'r');
}
console.log('ok - navigate on the left side');

// Dropping into a childless floating topic can set the side its children grow on.
{
  const root = map()[0].rootTopic;
  floatTopic(root, 'b', { x: 300, y: 0 });
  assert.equal(moveTopics(root, ['a1'], 'b', 0, -1), 'a1');
  assert.equal(findTopic(root, 'b')!.growSide, 'left', 'side saved');
  assert.equal(moveTopics(root, ['a2'], 'b', 1, 1), 'a2');
  assert.equal(findTopic(root, 'b')!.growSide, 'left', 'only a childless one takes a new side');
}
console.log('ok - move into with a side');

// Branch colours follow the branch (core/colours.ts): a main branch dragged out or deleted does not recolour the others.
{
  const mk = () => ({ id: 'r', children: { attached: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } }) as RawTopic;
  const shown = (root: RawTopic) => colourIndexes((root.children!.attached as RawTopic[]));
  const root = mk();
  assert.deepEqual(shown(root), [0, 1, 2], 'an old file keeps its colours');
  assert.equal((root.children!.attached as RawTopic[])[0].formaColour, undefined, 'and is not changed by reading');
  floatTopic(root, 'a', { x: 300, y: 0 });
  assert.deepEqual(shown(root), [1, 2], 'the branches left keep their colours');
  assert.deepEqual(colourIndexes(root.children!.detached as RawTopic[]), [0], 'the dragged branch keeps its colour');
  const r2 = mk();
  deleteTopic(r2, 'a');
  assert.deepEqual(shown(r2), [1, 2], 'deleting a branch does not recolour the rest');
  addSibling(r2, 'c');
  assert.deepEqual(shown(r2), [1, 2, 0], 'a new branch takes the next unused colour');
  const r3 = mk();
  moveTopic(r3, 'c', 'r', 0);
  assert.deepEqual(shown(r3), [2, 0, 1], 'reordering keeps each branch colour');
}

{
  // Adding a branch in the middle of an old file does not recolour the ones after it.
  const root = { id: 'r', children: { attached: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } } as RawTopic;
  addSibling(root, 'a');
  const kids = root.children!.attached as RawTopic[];
  assert.deepEqual(colourIndexes(kids), [0, 3, 1, 2], 'the new branch takes the next unused colour, the others keep theirs');
}

// A page (docs/design/page-space.md): deleting a Node on it selects nothing (its title is no Node to land on).
{
  const page: RawTopic = { id: 'page', title: 'P', formaPage: { created: '' }, children: { detached: [{ id: 'n', title: 'N', position: { x: 0, y: 100 } }, { id: 'o', title: 'O', position: { x: 0, y: 200 } }] } };
  assert.equal(deleteTopics(page, ['n']), '', 'nothing selected after');
  assert.deepEqual((page.children!.detached as RawTopic[]).map((t) => t.id), ['o'], 'and the Node is gone');
  assert.equal(deleteTopics(page, ['page']), null, 'the title is not deleted');
  const kid: RawTopic = { id: 'page', title: 'P', formaPage: { created: '' }, children: { detached: [{ id: 'n', title: 'N', children: { attached: [{ id: 'n1', title: 'N1' }] } }] } };
  assert.equal(deleteTopics(kid, ['n1']), 'n', 'inside a Node, the parent is selected as before');
  // A mind map is as before: the central Node.
  const map: RawTopic = { id: 'root', title: 'R', children: { detached: [{ id: 'f', title: 'F' }] } };
  assert.equal(deleteTopics(map, ['f']), 'root');
  console.log('ok - delete on a page selects nothing');
}

// Branches on both sides of a floating Node (PG4a): arrows, Enter, drops and the balance switch.
{
  const page = (extra: Partial<RawTopic> = {}): RawTopic => ({ id: 'page', title: 'P', formaPage: { created: '' }, children: { detached: [
    { id: 'f', title: 'Trip', position: { x: 400, y: 300 }, ...extra, children: { attached: [
      { id: 'a', title: 'A' }, { id: 'b', title: 'B', formaAway: 1 },
      { id: 'c', title: 'C', formaAway: 1, children: { attached: [{ id: 'c1', title: 'C1' }] } }, { id: 'd', title: 'D' },
    ] } },
    { id: 'free', title: 'Free', position: { x: 0, y: 900 } },
  ] } });
  const side = (id: string): 1 | -1 => (['b', 'c', 'c1'].includes(id) ? -1 : 1);
  const p = page();
  assert.equal(navigate(p, 'f', 'right', side), 'a', 'right: the first one on the right');
  assert.equal(navigate(p, 'f', 'left', side), 'b', 'left: the first one on the left (by hand: top to bottom)');
  assert.equal(navigate(p, 'b', 'down', side), 'c', 'down on the left: the next one there');
  assert.equal(navigate(p, 'a', 'down', side), 'd', 'down on the right skips the left ones');
  assert.equal(navigate(p, 'c', 'down', side), 'c', 'the last one on the left: stays');
  assert.equal(navigate(p, 'c', 'left', side), 'c1', 'outward: its child');
  assert.equal(navigate(p, 'b', 'right', side), 'f', 'back to the Node');
  // Balanced: the left side reads bottom-up, as on the central Node.
  const q = page({ formaBalanced: 1 });
  const bside = (id: string): 1 | -1 => (['c', 'd'].includes(id) ? -1 : 1);
  assert.equal(navigate(q, 'f', 'left', bside), 'd', 'balanced: left goes to the top of the left side (the last child)');
  assert.equal(navigate(q, 'd', 'down', bside), 'c', 'and down reads bottom-up');
  // Enter on a child on the left: the new one is on the left too. Tab on the Node: home side.
  const e = addSibling(p, 'b')!;
  assert.equal(findTopic(p, e)!.formaAway, 1);
  assert.equal(findTopic(p, addChild(p, 'f')!)!.formaAway, undefined);
  assert.equal(findTopic(p, addSibling(p, 'a')!)!.formaAway, undefined, 'next to one on the home side: nothing kept');
  // A drop on the left keeps that side; a drop back home forgets it.
  const r = page();
  moveTopics(r, ['free'], 'f', 4, -1);
  assert.equal(findTopic(r, 'free')!.formaAway, 1);
  moveTopics(r, ['b'], 'f', 0, 1);
  assert.equal(findTopic(r, 'b')!.formaAway, undefined, 'moved to the home side: nothing kept');
  // Into a balanced Node: no side is kept (it splits by itself); deeper than a floating Node's children: none either.
  const s = page({ formaBalanced: 1 });
  moveTopics(s, ['free'], 'f', 0, -1);
  assert.equal(findTopic(s, 'free')!.formaAway, undefined);
  const u = page();
  moveTopics(u, ['b'], 'a', 0, -1);
  assert.equal(findTopic(u, 'b')!.formaAway, undefined, 'under another Node: its parent\'s side');
  moveTopic(u, 'c', 'a', 0);
  assert.equal(findTopic(u, 'c')!.formaAway, undefined);
  console.log('ok - both sides of a floating Node: keys, Enter and drops');
}

// Up and down go past a free frame (docs/design/boundary-summary.md, B4) to the next thing on the space.
{
  const at = (id: string, y: number): RawTopic => ({ id, title: id, position: { x: 300, y } });
  const root: RawTopic = { id: 'r', title: 'R', children: { attached: [], detached: [at('a', 0), at('b', 100), { ...at('f', -30), formaFrame: { width: 200, height: 200 } }, at('c', 400)] } };
  assert.equal(navigate(root, 'b', 'down'), 'c');
  assert.equal(navigate(root, 'c', 'up'), 'b');
  assert.equal(navigate({ ...root, children: { detached: (root.children!.detached as RawTopic[]).slice(0, 3) } }, 'b', 'down'), 'b', 'the last thing: stays');
}
console.log('ok - arrows go past a free frame');
