// Hide Done and the Display filters (src/space/hide.ts, docs/design/top-bar-display.md sections 5-6). Run with `npm test`.
// The trees are the owner's own pages from the design's mockups (Modules › Kanban, the Modules page with !1).

import assert from 'node:assert/strict';
import { layoutTree } from '../layout';
import type { RawTopic } from '../xmind';
import { rolledStatus, setManual, setStatus, TASK_KEY } from '../board/model';
import { setPriority } from '../board/priority';
import { setTags } from '../tags';
import { NOTE_FLAG } from '../note/model';
import { KANBAN_KEY } from '../board/display';
import { FILE_KEY } from '../filekey';
import { NO_LOOK, hideView, lookCount, lookOn, rolledStatuses, type LookOptions } from './hide';
import { focusView } from './focus';

const t = (id: string, kids: RawTopic[] = [], over: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}), ...over });
const done = (x: RawTopic): RawTopic => { setStatus(x, 'done', '2026-12-20'); return x; };
const wip = (x: RawTopic): RawTopic => { setStatus(x, 'wip', '2026-12-20'); return x; };
const prio = (x: RawTopic, p: 1 | 2 | 3): RawTopic => { setPriority(x, p); return x; };
const measure = (): { w: number; h: number } => ({ w: 50, h: 20 });
const laidOut = (tree: RawTopic): string[] => layoutTree(tree, measure).map((b) => b.id).sort();
const HIDE: LookOptions = { hideDone: true, filter: {} };

/** Modules › Kanban as in desktop-display.png: sprint view is WIP, add a search function was set Done by hand. */
const kanban = (): RawTopic => {
  const search = t('add a search function', [t('search in Sprint box'), done(t('search by tag'))]);
  setManual(search, 'done');
  return t('Modules', [
    t('Kanban', [
      t('sprint view', [done(t('drag lane out')), t('card to lane')]),
      search,
      done(t('top bar as default view')),
      t('lane colours', [done(t('left column')), done(t('top bar'))]),
    ]),
    t('Forma Space', [t('READ ME')]),
  ]);
};

// Nothing on: the tree itself, nothing hidden.
{
  const root = kanban();
  const r = hideView(root, root, NO_LOOK);
  assert.equal(r.tree, root);
  assert.equal(r.hidden.size, 0);
  assert.equal(lookOn(NO_LOOK), false);
  assert.equal(lookCount(NO_LOOK), 0);
}

// Hide Done on the Kanban page (the owner's mockup): Done leaves and the all-Done branch go; the Done parent with open
// work under it stays greyed; "6 Done hidden"; Kanban ✓4, sprint view ✓1, add a search function ✓1.
{
  const root = kanban();
  const before = JSON.stringify(root);
  const r = hideView(root, root, HIDE);
  assert.deepEqual([...r.hidden].sort(), ['drag lane out', 'lane colours', 'left column', 'search by tag', 'top bar', 'top bar as default view']);
  assert.equal(r.hidden.size, 6, '6 Done hidden');
  assert.deepEqual([...r.grey], ['add a search function'], 'a Done parent with work under it stays, greyed');
  assert.deepEqual(Object.fromEntries(r.marks), { 'Kanban': 4, 'sprint view': 1, 'add a search function': 1 });
  assert.deepEqual(laidOut(r.tree), ['Forma Space', 'Kanban', 'Modules', 'READ ME', 'add a search function', 'card to lane', 'search in Sprint box', 'sprint view']);
  assert.equal(JSON.stringify(root), before, 'the file does not change');
  assert.equal(r.tree.children!.attached![1], root.children!.attached![1], 'a branch with nothing hidden is the file\'s own object');
  assert.equal(r.forced.size, 0);
}

// A branch looked at alone (Modules › Kanban, Ctrl+;): the copy is pruned the same way, and the statuses are the file's.
{
  const root = kanban();
  const look = focusView(root, 'Kanban')!;
  const r = hideView(look, root, HIDE, { keep: new Set(['Kanban']) });
  assert.equal(r.hidden.size, 6);
  assert.deepEqual(laidOut(r.tree), ['Kanban', 'Modules', 'add a search function', 'card to lane', 'search in Sprint box', 'sprint view']);
}

// A whole branch looked at alone that is all Done still shows (the branch looked at is kept), its Done children go.
{
  const root = kanban();
  const r = hideView(focusView(root, 'lane colours')!, root, HIDE, { keep: new Set(['lane colours']) });
  assert.deepEqual(laidOut(r.tree), ['Kanban', 'Modules', 'lane colours']);
  assert.deepEqual(Object.fromEntries(r.marks), { 'lane colours': 2 });
  assert.equal(r.grey.has('lane colours'), false, 'a kept Node is drawn as usual');
}

// The selected Node stays until the selection moves (rule 8), with the way to it; it is "forced": letting it go changes the layout.
{
  const root = kanban();
  const r = hideView(root, root, HIDE, { keep: new Set(['left column']) });
  assert.deepEqual([...r.hidden].sort(), ['drag lane out', 'search by tag', 'top bar', 'top bar as default view']);
  assert.ok(r.grey.has('lane colours'), 'the way to it is greyed');
  assert.ok(!r.grey.has('left column'));
  assert.deepEqual([...r.forced], ['left column']);
  // A selected Node the rules show anyway is not forced (a click there can draw the same layout again).
  assert.equal(hideView(root, root, HIDE, { keep: new Set(['card to lane']) }).forced.size, 0);
}

// A spot opened by hand (its ✓ N): what is hidden right there shows greyed, the rest stays hidden.
{
  const root = kanban();
  const r = hideView(root, root, HIDE, { open: new Set(['Kanban']) });
  assert.deepEqual([...r.hidden].sort(), ['drag lane out', 'search by tag']);
  assert.ok(r.grey.has('lane colours') && r.grey.has('left column') && r.grey.has('top bar as default view'));
  assert.equal(r.marks.has('Kanban'), false);
}

// A folded Node keeps its fold: nothing under it is counted, and a folded Done parent with open work under it stays.
{
  const root = kanban();
  const sv = root.children!.attached![0].children!.attached![0];
  sv.branch = 'folded';
  const r = hideView(root, root, HIDE);
  assert.equal(r.hidden.has('drag lane out'), false);
  assert.equal(r.marks.has('sprint view'), false);
}

// Reference material has no status: it goes with a Done Node above it and stays under one that stays. A picture hung on a
// Node is the same.
{
  const ref = t('notes', [t('link')], { [TASK_KEY]: { kind: 'reference' } });
  const pic = t('shot', [], { [FILE_KEY]: { path: 'a.png' } });
  const root = t('root', [done(t('finished', [ref])), t('open', [t('more notes', [], { [TASK_KEY]: { kind: 'reference' } }), { ...pic, id: 'shot2' }]), done(t('pictured', [pic]))]);
  // ('finished' rolls up to Done from its own status: its only child is Reference, so it is a leaf task.)
  const r = hideView(root, root, HIDE);
  assert.deepEqual([...r.hidden].sort(), ['finished', 'link', 'notes', 'pictured', 'shot']);
  assert.deepEqual(laidOut(r.tree), ['more notes', 'open', 'root', 'shot2']);
  assert.deepEqual(Object.fromEntries(r.marks), { root: 5 });
}

// A note box, a board and a Sprint box are never touched, nor what is in them; a Done floating Node hides (rule 10).
{
  const board = t('board', [done(t('card a')), t('card b')], { [KANBAN_KEY]: { open: true } });
  done(board.children!.attached![1]);
  const root = t('root', [t('parent', [board])]);
  setManual(root.children!.attached![0], 'done');
  root.children!.detached = [
    t('note', [], { [NOTE_FLAG]: true, position: { x: 0, y: 300 } }),
    done(t('floating done', [], { position: { x: 0, y: 400 } })),
    t('floating open', [done(t('x')), t('y')], { position: { x: 0, y: 500 } }),
  ];
  const r = hideView(root, root, HIDE);
  assert.deepEqual([...r.hidden].sort(), ['floating done', 'x']);
  assert.ok(!r.hidden.has('card a') && !r.hidden.has('board'), 'a board keeps its Done cards');
  assert.ok(r.grey.has('parent'), 'the Done Node above a board stays, greyed');
  assert.deepEqual((r.tree.children!.detached as RawTopic[]).map((x) => x.id), ['note', 'floating open']);
  assert.equal(r.tree.children!.attached![0], root.children!.attached![0], 'nothing changed on the branch: the file\'s own object');
}

// Filters (the Modules page with Priority !1, desktop-filter.png): what does not fit hides and closes up, the way to what
// fits stays greyed (option A).
{
  const root = t('page', [], {});
  root.children = { attached: [], detached: [t('Modules', [
    t('READ ME', [t('how to'), t('why')]),
    t('Kanban', [prio(t('sprint view'), 1), t('lanes', [t('a'), t('b')])]),
    t('Forma Space', [prio(t('searching in the space? or just use obsidian?'), 1), t('zoom')]),
    t('Onenote'),
  ], { position: { x: 0, y: 0 } })] };
  const r = hideView(root, root, { hideDone: false, filter: { priorities: [1] } });
  assert.deepEqual(laidOut(r.tree), ['Forma Space', 'Kanban', 'Modules', 'page', 'searching in the space? or just use obsidian?', 'sprint view']);
  assert.deepEqual([...r.grey].sort(), ['Forma Space', 'Kanban', 'Modules']);
  assert.deepEqual(Object.fromEntries(r.marks), { Modules: 4, Kanban: 3, 'Forma Space': 1 });
  assert.equal(r.hidden.size, 8);
  assert.equal(lookCount({ hideDone: false, filter: { priorities: [1] } }), 1);
}

// Status, tags (all of them, case does not matter), and filters with Hide Done: a Node stays only when neither hides it.
{
  const root = t('root', [
    wip(t('a')), done(t('b')), t('c'),
    t('tagged', [t('both'), t('one')]),
  ]);
  setTags(root.children!.attached![3].children!.attached![0], ['Urgent', 'home']);
  setTags(root.children!.attached![3].children!.attached![1], ['urgent']);
  const ids = (o: LookOptions): string[] => laidOut(hideView(root, root, o).tree);
  assert.deepEqual(ids({ hideDone: false, filter: { statuses: ['wip', 'done'] } }), ['a', 'b', 'root']);
  assert.deepEqual(ids({ hideDone: true, filter: { statuses: ['wip', 'done'] } }), ['a', 'root']);
  assert.deepEqual(ids({ hideDone: false, filter: { tags: ['urgent', 'HOME'] } }), ['both', 'root', 'tagged']);
  assert.deepEqual(ids({ hideDone: false, filter: { tags: ['urgent'] } }), ['both', 'one', 'root', 'tagged']);
  assert.deepEqual(ids({ hideDone: false, filter: { tags: ['nope'] } }), ['root'], 'a tag nobody has: everything goes');
  assert.equal(lookCount({ hideDone: true, filter: { statuses: ['wip'], tags: ['x'], priorities: [] } }), 3);
}

// A door's status is the one its mark shows (the tasks of its file, through [hung]).
{
  const door = t('door');
  const root = t('root', [door]);
  const r = hideView(root, root, HIDE, { hung: (x) => (x === door ? [done(t('far'))] : undefined) });
  assert.deepEqual([...r.hidden], ['door']);
}
// Main branches keep their side when others hide, where the sides were set by hand (XMind's right-number) or by boards:
// A, B and C are on the right, D, E and F on the left; A and B are Done. With Hide Done on, C stays the only one on the
// right and D stays on the left.
{
  const kids = ['A', 'B', 'C', 'D', 'E', 'F'].map((x) => t(x));
  done(kids[0]); done(kids[1]);
  const root = t('root', kids, { extensions: [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '3' }] }] });
  const sides = (tree: RawTopic): Record<string, number> => Object.fromEntries(layoutTree(tree, measure).filter((b) => b.depth === 1).map((b) => [b.id, b.side]));
  assert.deepEqual(sides(root), { A: 1, B: 1, C: 1, D: -1, E: -1, F: -1 });
  const r = hideView(root, root, HIDE);
  assert.deepEqual(sides(r.tree), { C: 1, D: -1, E: -1, F: -1 }, 'D does not jump to the right');
  assert.equal(JSON.stringify(root.extensions), JSON.stringify([{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '3' }] }]), 'the file keeps its number');
  assert.equal(r.right(3), 1, 'a boards\' right-number of 3 is 1 among the shown');
  assert.equal(r.right(null), null);
  assert.equal(hideView(root, root, NO_LOOK).right(3), 3);
}

// The statuses worked out bottom up are the ones the marks show (board/model.ts rolledStatus).
{
  const root = kanban();
  const door = t('door');
  root.children!.attached!.push(door);
  const hung = (x: RawTopic): RawTopic[] | undefined => (x === door ? [done(t('far')), t('near')] : undefined);
  const rolled = rolledStatuses(hung);
  const walk = (x: RawTopic): void => { assert.equal(rolled(x), rolledStatus(x, hung), x.id); for (const c of x.children?.attached ?? []) walk(c as RawTopic); };
  walk(root);
}

console.log('space hide ok');

// What is hidden in folded branches as well, for the lines that go there (src/connectorends.ts): the same as what is hidden
// when every fold is open, and nothing that is not folded away.
{
  let n = 11;
  const rnd = (): number => (n = (n * 16807) % 2147483647) / 2147483647;
  let some = 0;
  for (let run = 0; run < 300; run++) {
    let i = 0;
    const make = (depth: number): RawTopic => { const x = t(`${i++}`, depth < 4 ? Array.from({ length: Math.floor(rnd() * 4) }, () => make(depth + 1)) : []); return rnd() < 0.5 ? done(x) : rnd() < 0.2 ? wip(x) : x; };
    const root = make(0), open = structuredClone(root), all: RawTopic[] = [];
    const walk = (x: RawTopic): void => { all.push(x); (x.children?.attached ?? []).forEach(walk); };
    walk(root);
    for (const x of all) if (x !== root && rnd() < 0.3) x.branch = 'folded';
    // (Some shown again by hand with their "✓ N".)
    const input = { open: new Set(all.filter(() => rnd() < 0.15).map((x) => x.id)) };
    const r = hideView(root, root, HIDE, input), behind = r.behindFolds(), want = hideView(open, open, HIDE, input).hidden;
    assert.deepEqual([...new Set([...r.hidden, ...behind])].sort(), [...want].sort());
    some += [...behind].filter((id) => !r.hidden.has(id)).length;
  }
  assert.ok(some > 200, `${some}`);
  const root = kanban();
  assert.equal(hideView(root, root, NO_LOOK).behindFolds().size, 0);
}
