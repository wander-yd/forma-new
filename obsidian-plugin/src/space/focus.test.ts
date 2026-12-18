// Show one branch only, fold to a level, unfold all (src/space/focus.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { layoutTree } from '../layout';
import type { RawTopic } from '../xmind';
import { FLOATING_FOCUS, FOCUS_KEY, barShown, canFocus, canFocusHere, chainTo, floatChain, focusBar, focusView, foldToLevel, inFocus, mainBranches, readFocus, unfoldAll } from './focus';

const t = (id: string, kids: RawTopic[] = [], over: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}), ...over });
const measure = (): { w: number; h: number } => ({ w: 50, h: 20 });
const ids = (root: RawTopic): string[] => layoutTree(root, measure).map((b) => b.id);

const build = (): RawTopic => {
  const root = t('root', [
    t('work', [t('a', [t('a1', [t('a1x')]), t('a2')]), t('b'), t('c', [t('c1')])]),
    t('home', [t('h1'), t('h2')]),
    t('lone'),
  ]);
  root.children!.detached = [t('note', [], { position: { x: 0, y: 300 } })];
  return root;
};

// The chain from the central Node to a Node, through attached children only.
assert.deepEqual(chainTo(build(), 'a1')!.map((x) => x.id), ['root', 'work', 'a', 'a1']);
assert.equal(chainTo(build(), 'root')!.length, 1);
assert.equal(chainTo(build(), 'note'), null, 'a floating note is on no branch');
assert.equal(chainTo(build(), 'nope'), null);

// Which Nodes can be looked at alone: any Node under the central Node or in a floating tree (F1), not the central Node itself.
assert.equal(canFocus(build(), 'work'), true);
assert.equal(canFocus(build(), 'a1'), true);
assert.equal(canFocus(build(), 'root'), false);
assert.equal(canFocus(build(), 'note'), true, 'a floating note can (F1)');
assert.equal(canFocus(build(), 'nope'), false);

// The tree to lay out: the central Node, the Nodes above the chosen one, and everything under it. Nothing else, and the file's own tree is untouched.
const root = build();
const before = JSON.stringify(root);
assert.deepEqual(ids(focusView(root, 'work')!).sort(), ['a', 'a1', 'a1x', 'a2', 'b', 'c', 'c1', 'root', 'work']);
assert.deepEqual(ids(focusView(root, 'a1')!).sort(), ['a1', 'a1x', 'root', 'a', 'work'].sort());
assert.deepEqual(ids(focusView(root, 'lone')!).sort(), ['lone', 'root']);
assert.equal(JSON.stringify(root), before, 'the document is not changed');
assert.equal(focusView(root, 'root'), null);
assert.equal(focusView(root, 'gone'), null);
assert.deepEqual(ids(root).sort(), ['a', 'a1', 'a1x', 'a2', 'b', 'c', 'c1', 'h1', 'h2', 'home', 'lone', 'note', 'root', 'work'], 'without a focus everything is laid out');
// The Nodes keep their own depth and parents, so selection, menus and colours go on working.
const shown = layoutTree(focusView(root, 'a1')!, measure);
assert.deepEqual(shown.map((b) => [b.id, b.depth, b.parentId]), [['root', 0, null], ['work', 1, 'root'], ['a', 2, 'work'], ['a1', 3, 'a'], ['a1x', 4, 'a1']]);
// A fold on the way down hides what is under it as always.
const folded = build();
folded.children!.attached![0].children!.attached![0].branch = 'folded';
assert.deepEqual(ids(focusView(folded, 'work')!).sort(), ['a', 'b', 'c', 'c1', 'root', 'work']);

// A Node chosen to be looked at is shown open, and so are the Nodes above it, even when the file has them folded (else the
// branch would show as one bare Node). The file is not touched.
const closed = build();
closed.children!.attached![0].branch = 'folded';
closed.children!.attached![0].children!.attached![0].branch = 'folded';
const closedBefore = JSON.stringify(closed);
assert.deepEqual(ids(focusView(closed, 'work')!).sort(), ['a', 'b', 'c', 'c1', 'root', 'work'], 'work is folded in the file: shown open; a (folded, under it) stays folded');
assert.deepEqual(ids(focusView(closed, 'a')!).sort(), ['a', 'a1', 'a1x', 'a2', 'root', 'work'], 'a is chosen: it and the work above it are open');
assert.equal(JSON.stringify(closed), closedBefore, 'the folds in the file are as they were');

// Fold to a level, counted from the Node: its children are level 1. Those at the level fold, the ones above open, deeper ones are left as they are.
const f = build();
assert.equal(foldToLevel(f, 'work', 1), true);
assert.deepEqual(ids(f).sort(), ['a', 'b', 'c', 'h1', 'h2', 'home', 'lone', 'note', 'root', 'work']);
assert.equal(foldToLevel(f, 'work', 1), false, 'again: nothing to change, so no undo step');
assert.equal(foldToLevel(f, 'work', 2), true);
assert.deepEqual(ids(f).filter((x) => x.startsWith('a') || x.startsWith('c')).sort(), ['a', 'a1', 'a2', 'c', 'c1']);
assert.equal(f.children!.attached![0].children!.attached![0].children!.attached![0].branch, 'folded', 'a1 is at level 2 and has children: folded');
const g = build();
g.children!.attached![0].children!.attached![0].children!.attached![0].branch = 'folded';
foldToLevel(g, 'work', 3);
assert.equal(g.children!.attached![0].children!.attached![0].children!.attached![0].branch, undefined, 'level 1 and 2 open');
assert.equal(JSON.stringify(g).includes('"a1x","branch"'), false, 'a Node with no children never gets a fold');
// A folded Node it starts from opens; a Node with no children is not folded; the Nodes outside it are not touched.
const h = build();
h.children!.attached![0].branch = 'folded';
foldToLevel(h, 'work', 1);
assert.equal(h.children!.attached![0].branch, undefined);
assert.equal(h.children!.attached![1].branch, undefined, 'home is outside work');
assert.equal(foldToLevel(build(), 'lone', 1), false, 'a Node with no children has nothing to fold');
assert.equal(foldToLevel(build(), 'nope', 1), false);
// From the central Node itself (all branches), and Nodes the screen draws as boards are left alone.
const r = build();
foldToLevel(r, 'root', 1);
assert.deepEqual(ids(r).sort(), ['home', 'lone', 'note', 'root', 'work']);
const p = build();
foldToLevel(p, 'work', 1, (x) => x.id === 'a');
assert.equal(p.children!.attached![0].children!.attached![0].branch, undefined, 'a skipped Node keeps its state');

// Unfold all: every Node under it opens (the Node too); the others stay.
const u = build();
u.children!.attached![0].branch = 'folded';
u.children!.attached![0].children!.attached![0].branch = 'folded';
u.children!.attached![1].branch = 'folded';
assert.equal(unfoldAll(u, 'work'), true);
assert.equal(JSON.stringify(u.children!.attached![0]).includes('folded'), false);
assert.equal(u.children!.attached![1].branch, 'folded', 'home stays folded');
assert.equal(unfoldAll(u, 'work'), false, 'nothing left to open');

// The tabs and the path above the space.
const label = (s: string): string => s.toUpperCase();
assert.deepEqual(mainBranches(root).map((x) => x.id), ['work', 'home', 'lone']);
assert.equal(barShown(root, null), true, 'three branches: the tabs show');
assert.equal(barShown(t('r', [t('only')]), null), false, 'one branch: nothing to choose, no bar');
assert.equal(barShown(t('r', [t('only')]), 'only'), true, 'but a bar that is on stays, to go back');
assert.deepEqual(focusBar(root, null, label), { tabs: [{ id: null, label: '', active: true }, { id: 'work', label: 'WORK', active: false }, { id: 'home', label: 'HOME', active: false }, { id: 'lone', label: 'LONE', active: false }, { id: FLOATING_FOCUS, label: 'Floating', active: false }] }, 'build() has one floating note: the last tab is Floating (F2)');
const bar = focusBar(root, 'a1', label);
assert.deepEqual(bar.tabs.map((x) => [x.id, x.active]), [[null, false], ['work', true], ['home', false], ['lone', false], [FLOATING_FOCUS, false]], 'the branch the Node is in is the active tab');

// What is in sight while one Node's branch is shown: it, what is under it, and the Nodes above it; nothing else.
assert.equal(inFocus(root, 'a', 'a1x'), true);
assert.equal(inFocus(root, 'a', 'a'), true);
assert.equal(inFocus(root, 'a', 'work'), true);
assert.equal(inFocus(root, 'a', 'root'), true);
assert.equal(inFocus(root, 'a', 'b'), false, 'a sibling is hidden');
assert.equal(inFocus(root, 'a', 'home'), false);
assert.equal(inFocus(root, 'a', 'note'), false, 'a floating note is hidden');

// The tab's saved state.
assert.equal(readFocus({ [FOCUS_KEY]: 'work' }), 'work');
assert.equal(readFocus({ [FOCUS_KEY]: '' }), null);
assert.equal(readFocus({ [FOCUS_KEY]: 5 }), null);
assert.equal(readFocus({}), null);
assert.equal(readFocus(null), null);

// ------------------------------------------------ floating Nodes (F1: floating Nodes are the normal case, not an extra)

const withFloats = (): RawTopic => {
  const r = build();
  r.children!.detached = [
    t('note', [], { position: { x: 0, y: 300 } }),
    t('fl', [t('fl1', [t('fl1x')]), t('fl2')], { position: { x: 400, y: -200 } }),
    t('pic', [], { position: { x: -400, y: 100 } }),
  ];
  return r;
};
const wf = withFloats();

// The chain inside a floating tree: from the floating Node (the top) down to [id]; not through the central Node.
assert.deepEqual(floatChain(wf, 'fl1x')!.map((x) => x.id), ['fl', 'fl1', 'fl1x']);
assert.deepEqual(floatChain(wf, 'note')!.map((x) => x.id), ['note']);
assert.equal(floatChain(wf, 'a1'), null, 'a branch Node is not in a floating tree');
assert.equal(floatChain(wf, 'root'), null);
assert.equal(floatChain(wf, 'gone'), null);

// A floating Node, and a Node under it, can be looked at alone; so can all floating objects together (when there are any).
assert.equal(canFocus(wf, 'note'), true, 'a floating note');
assert.equal(canFocus(wf, 'fl'), true);
assert.equal(canFocus(wf, 'fl1x'), true, 'a Node under a floating Node');
assert.equal(canFocus(wf, 'root'), false);
assert.equal(canFocus(wf, FLOATING_FOCUS), true, 'all the floating objects');
assert.equal(canFocus(build(), FLOATING_FOCUS), true, 'build() has one floating note');
assert.equal(canFocus(t('r', [t('only')]), FLOATING_FOCUS), false, 'nothing floating: nothing to look at');
// The menu and Ctrl+; offer it on a floating Node even with no children; on a branch it still needs children.
assert.equal(canFocusHere(wf, findIn(wf, 'note')), true, 'a floating note has no children and still can');
assert.equal(canFocusHere(wf, findIn(wf, 'fl')), true);
assert.equal(canFocusHere(wf, findIn(wf, 'fl1')), true, 'a Node with children under a floating one');
assert.equal(canFocusHere(wf, findIn(wf, 'fl2')), false, 'a leaf under a floating Node, as on a branch');
assert.equal(canFocusHere(wf, findIn(wf, 'lone')), false, 'a leaf on a branch');
assert.equal(canFocusHere(wf, findIn(wf, 'a')), true);
assert.equal(canFocusHere(wf, wf), false, 'the central Node');
function findIn(r: RawTopic, id: string): RawTopic {
  const all: RawTopic[] = [];
  const walk = (x: RawTopic): void => { all.push(x); for (const c of [...(x.children?.attached as RawTopic[] ?? []), ...(x.children?.detached as RawTopic[] ?? [])]) walk(c); };
  walk(r);
  return all.find((x) => x.id === id)!;
}

// What is laid out: the central Node (alone, no branches) and the floating Node's way down; other floating objects and all branches are left out; the file is untouched.
const wfBefore = JSON.stringify(wf);
assert.deepEqual(ids(focusView(wf, 'fl')!).sort(), ['fl', 'fl1', 'fl1x', 'fl2', 'root']);
assert.deepEqual(ids(focusView(wf, 'fl1')!).sort(), ['fl', 'fl1', 'fl1x', 'root'], 'the floating Node above it is kept, its other child is not');
assert.deepEqual(ids(focusView(wf, 'note')!).sort(), ['note', 'root']);
assert.deepEqual(ids(focusView(wf, FLOATING_FOCUS)!).sort(), ['fl', 'fl1', 'fl1x', 'fl2', 'note', 'pic', 'root'], 'all floating, no branch');
assert.equal(JSON.stringify(wf), wfBefore, 'the document is not changed');
// The floating Node stays where the file put it, and keeps its depth and parents (selection, menus and colours go on working).
const placed = layoutTree(focusView(wf, 'fl')!, measure).find((b) => b.id === 'fl')!;
const placedAll = layoutTree(wf, measure).find((b) => b.id === 'fl')!;
assert.deepEqual([placed.x, placed.y, placed.floating], [placedAll.x, placedAll.y, true], 'it does not move');
// Folds on the way down are shown open (as for a branch).
const fold = withFloats();
(fold.children!.detached as RawTopic[])[1].branch = 'folded';
assert.deepEqual(ids(focusView(fold, 'fl')!).sort(), ['fl', 'fl1', 'fl1x', 'fl2', 'root']);
assert.equal(focusView(wf, 'gone'), null);
assert.equal(focusView(t('r', [t('only')]), FLOATING_FOCUS), null, 'no floating objects: nothing to show');

// A floating object made after the choice stays in sight (F1: making one no longer ends the look): [extra] names the ones to keep.
assert.deepEqual(ids(focusView(wf, 'work', new Set(['note']))!).sort(), ['a', 'a1', 'a1x', 'a2', 'b', 'c', 'c1', 'note', 'root', 'work'], 'a branch look keeps a new floating object');
assert.deepEqual(ids(focusView(wf, 'fl', new Set(['note']))!).sort(), ['fl', 'fl1', 'fl1x', 'fl2', 'note', 'root'], 'a look at one floating Node keeps the new one too');
assert.deepEqual(ids(focusView(wf, 'work')!).sort(), ids(focusView(wf, 'work', new Set())!).sort(), 'with none named: as before');

// What is in sight.
assert.equal(inFocus(wf, 'fl', 'fl'), true);
assert.equal(inFocus(wf, 'fl', 'fl1x'), true, 'under the chosen floating Node');
assert.equal(inFocus(wf, 'fl1', 'fl'), true, 'above it');
assert.equal(inFocus(wf, 'fl1', 'fl2'), false, 'its sibling is hidden');
assert.equal(inFocus(wf, 'fl', 'root'), true, 'the central Node is drawn');
assert.equal(inFocus(wf, 'fl', 'note'), false);
assert.equal(inFocus(wf, 'fl', 'a'), false, 'a branch is hidden');
assert.equal(inFocus(wf, 'a', 'fl'), false, 'a floating Node is hidden while a branch is shown');
assert.equal(inFocus(wf, 'a', 'fl', new Set(['fl'])), true, 'unless it was made after the choice');
assert.equal(inFocus(wf, 'a', 'fl1x', new Set(['fl'])), true, 'and so is what is under it');
assert.equal(inFocus(wf, FLOATING_FOCUS, 'fl1x'), true);
assert.equal(inFocus(wf, FLOATING_FOCUS, 'a'), false);
assert.equal(inFocus(wf, 'gone', 'fl'), false, 'a look at a Node that is not there shows nothing');

// The tabs and path for a floating Node: no main-branch tab is the chosen one; the path starts at the central Node (back to all).
const fbar = focusBar(wf, 'fl1', label);
assert.deepEqual(fbar.tabs.map((x) => x.active), [false, false, false, false, false], 'no branch tab is on, nor Floating: one floating Node is not the Floating tab (F2)');
assert.equal(barShown(t('r', [t('only')]), 'fl'), true, 'a bar that is on stays, to go back');
assert.deepEqual(focusBar(wf, FLOATING_FOCUS, label).tabs.map((x) => x.active), [false, false, false, false, true], 'all floating objects: the Floating tab is the chosen one (F2)');

// F2: one Floating tab (last) when the space has floating objects; none when it has none. Its words are not run through [label].
assert.deepEqual(focusBar(wf, null, label).tabs[focusBar(wf, null, label).tabs.length - 1], { id: FLOATING_FOCUS, label: 'Floating', active: false });
assert.equal(focusBar(t('r', [t('a'), t('b')]), null, label).tabs.some((x) => x.id === FLOATING_FOCUS), false, 'no floating object: no Floating tab');
assert.equal(focusBar(wf, 'work', label).tabs.slice(-1)[0].active, false, 'a branch chosen: Floating is not on');
// The bar shows when there are floating objects even with fewer than two main branches; with neither it stays hidden.
const floatOnly = (n: number, f: number): RawTopic => {
  const r = t('r', Array.from({ length: n }, (_, i) => t(`m${i}`)));
  r.children = { ...(r.children ?? {}), detached: Array.from({ length: f }, (_, i) => t(`f${i}`, [], { position: { x: i * 100, y: 300 } })) };
  return r;
};
assert.equal(barShown(floatOnly(0, 1), null), true, 'no branch, one floating object: All and Floating');
assert.equal(barShown(floatOnly(1, 1), null), true, 'one branch and a floating object');
assert.equal(barShown(floatOnly(1, 0), null), false, 'one branch, nothing floating: nothing to choose');
assert.equal(barShown(floatOnly(0, 0), null), false, 'an empty space: no bar');
assert.deepEqual(focusBar(floatOnly(0, 2), null, label).tabs.map((x) => x.label), ['', 'Floating'], 'no central branches: All and Floating');

// The central Node folded in the file must not hide the floating objects: it is drawn open for these looks (as the Nodes above a chosen one are).
const foldedRoot = withFloats();
foldedRoot.branch = 'folded';
assert.deepEqual(ids(focusView(foldedRoot, 'note')!).sort(), ['note', 'root'], 'a folded central Node: the note is still shown');
assert.deepEqual(ids(focusView(foldedRoot, FLOATING_FOCUS)!).sort(), ['fl', 'fl1', 'fl1x', 'fl2', 'note', 'pic', 'root']);
assert.equal(foldedRoot.branch, 'folded', 'and the file keeps its fold');
// Floating objects nested in the way down to a Node are not part of the look.
const nested = withFloats();
(nested.children!.detached as RawTopic[])[1].children!.detached = [t('inner', [], { position: { x: 1, y: 1 } })];
assert.deepEqual(ids(focusView(nested, 'fl1')!).sort(), ['fl', 'fl1', 'fl1x', 'root'], 'a floating object inside the floating Node above is left out');

// PG3 (docs/design/page-space.md section 3, row 11): on a page there is no central Node and no main branch. The tabs are All and
// each Node on the page that has branches of its own, top to bottom as the map shows them; no Floating tab (everything is floating).
{
  const pageRoot = (): RawTopic => {
    const r = t('page', [], { formaPage: { created: '' }, title: 'Trip' });
    r.children = {
      detached: [
        t('plan', [t('p1', [t('p1x')]), t('p2')], { position: { x: 0, y: 300 } }),
        t('memo', [], { position: { x: 0, y: 900 } }),
        t('days', [t('d1')], { position: { x: 0, y: 100 } }),
        t('note', [], { position: { x: 400, y: 50 } }),
      ],
    };
    return r;
  };
  const p = pageRoot();
  const lab = (s: string): string => s.toUpperCase();
  assert.deepEqual(focusBar(p, null, lab).tabs.map((x) => [x.id, x.label, x.active]), [[null, '', true], ['days', 'DAYS', false], ['plan', 'PLAN', false]], 'All, then the Nodes with branches, top first; no Floating tab, no lone Node');
  assert.equal(barShown(p, null), true, 'two Nodes with branches: something to choose');
  const one = pageRoot(); one.children!.detached = (one.children!.detached as RawTopic[]).filter((x) => x.id !== 'days');
  assert.equal(barShown(one, null), false, 'one Node with branches: nothing to choose, no bar');
  assert.equal(barShown(one, 'plan'), true, 'a look that is on keeps the bar, the way back');
  const none = pageRoot(); none.children!.detached = [t('memo', [], { position: { x: 0, y: 0 } })];
  assert.equal(barShown(none, null), false, 'only lone Nodes: no bar (the old Floating tab is gone)');
  assert.deepEqual(focusBar(p, 'p1x', lab).tabs.map((x) => x.active), [false, false, true], 'inside a Node of the page: its tab is on');
  assert.deepEqual(focusBar(p, 'days', lab).tabs.map((x) => x.active), [false, true, false]);
  assert.deepEqual(focusBar(p, 'memo', lab).tabs.map((x) => x.active), [false, false, false], 'a lone Node or a note looked at alone turns no tab on (as on a mind map, F1); the path says where it is');
  // The old look at all floating objects does not exist on a page: it is dropped (checkFocus), the tab opens all.
  assert.equal(canFocus(p, FLOATING_FOCUS), false);
  assert.equal(canFocus(p, 'plan'), true, 'a Node on the page can be looked at alone');
  assert.equal(canFocus(p, 'page'), false, 'the title cannot');
  assert.deepEqual(focusBar(p, FLOATING_FOCUS, lab).tabs.map((x) => x.active), [true, false, false], 'a stale Floating look turns nothing on');
  // A mind map is unchanged (the central Node, main branches and Floating as before).
  assert.equal(focusBar(wf, null, label).tabs.slice(-1)[0].label, 'Floating');
  console.log('ok - tabs on a page');
}
