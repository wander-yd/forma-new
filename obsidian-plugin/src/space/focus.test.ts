// Show one branch only, fold to a level, unfold all (src/space/focus.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { layoutTree } from '../layout';
import type { RawTopic } from '../xmind';
import { FOCUS_KEY, barShown, canFocus, chainTo, focusBar, focusView, foldToLevel, inFocus, mainBranches, readFocus, unfoldAll } from './focus';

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

// Which Nodes can be looked at alone: any Node under the central Node, not the central Node, not a floating one.
assert.equal(canFocus(build(), 'work'), true);
assert.equal(canFocus(build(), 'a1'), true);
assert.equal(canFocus(build(), 'root'), false);
assert.equal(canFocus(build(), 'note'), false);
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
assert.deepEqual(focusBar(root, null, label), { tabs: [{ id: null, label: '', active: true }, { id: 'work', label: 'WORK', active: false }, { id: 'home', label: 'HOME', active: false }, { id: 'lone', label: 'LONE', active: false }], path: [] });
const bar = focusBar(root, 'a1', label);
assert.deepEqual(bar.tabs.map((x) => [x.id, x.active]), [[null, false], ['work', true], ['home', false], ['lone', false]], 'the branch the Node is in is the active tab');
assert.deepEqual(bar.path, [{ id: null, label: 'ROOT' }, { id: 'work', label: 'WORK' }, { id: 'a', label: 'A' }, { id: 'a1', label: 'A1' }], 'the path starts at the central Node, which means all');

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
