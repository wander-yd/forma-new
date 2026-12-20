// The top bar's path and level row (docs/design/top-bar-display.md, TB1; src/space/pathbar.ts): the steps of the path (⌂ first,
// no file above, no central Node, no Floating), what a › lists, the level row, where Alt+↑ goes, and which steps a too long
// path folds into "…". Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { FLOATING_ID } from '../floating';
import { barShown, collapseCount, dropItems, fitCount, insideCount, levelRow, levelUp, pathSteps, PathStep, sameLevel } from './pathbar';

const t = (id: string, kids: RawTopic[] = [], over: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}), ...over });
const label = (s: string): string => s.toUpperCase();

const build = (): RawTopic => {
  const r = t('root', [
    t('work', [t('a', [t('a1', [t('a1x')]), t('a2')]), t('b'), t('c', [t('c1')])]),
    t('home', [t('h1'), t('h2')]),
    t('lone'),
  ]);
  r.children!.detached = [
    t('note', [], { position: { x: 0, y: 300 } }),
    t('fl', [t('fl1', [t('fl1x')]), t('fl2')], { position: { x: 400, y: -200 } }),
    t('pic', [], { position: { x: -400, y: 100 } }),
  ];
  return r;
};
const root = build();
const view = (s: PathStep[]): string => s.map((x) => `${x.kind}:${x.id}:${x.label}`).join(' > ');

// ------------------------------------------------ the steps: ⌂, then the Nodes down to what is looked at
assert.equal(view(pathSteps(root, null, label)), 'root:null:⌂', 'all shown: ⌂ alone (no central Node step, no file above)');
assert.equal(view(pathSteps(root, 'a1', label)), 'root:null:⌂ > node:work:WORK > node:a:A > node:a1:A1', 'a branch: ⌂, then down from the main branch (the central Node is ⌂)');
assert.equal(view(pathSteps(root, FLOATING_ID, label)), `root:null:⌂ > node:${FLOATING_ID}:Floating`, 'the look at all floating objects (outline group, old saved tab): a step, so a look that is on shows and ⌂ is the way back');
assert.deepEqual(levelRow(root, pathSteps(root, FLOATING_ID, label), label).map((x) => x.id), ['fl', 'pic', 'note'], 'its level row: the floating objects');
assert.equal(insideCount(root, pathSteps(root, FLOATING_ID, label)[1]), 3);
assert.equal(view(pathSteps(root, 'fl1x', label)), 'root:null:⌂ > node:fl:FL > node:fl1:FL1 > node:fl1x:FL1X', 'inside a floating Node: no Floating step, it is at the level of the main branches');
assert.equal(view(pathSteps(root, 'note', label)), 'root:null:⌂ > node:note:NOTE', 'a floating note is one step');
assert.equal(view(pathSteps(root, 'gone', label)), 'root:null:⌂', 'a Node that is not there: ⌂');

// ------------------------------------------------ what a › lists and the level row
const steps = (id: string | null): PathStep[] => pathSteps(root, id, label);
const last = (id: string): PathStep => steps(id)[steps(id).length - 1];
assert.deepEqual(dropItems(root, steps(null)[0], label).map((x) => [x.id, x.label]), [['work', 'WORK'], ['home', 'HOME'], ['lone', 'LONE'], ['fl', 'FL'], ['pic', 'PIC'], ['note', 'NOTE']], 'after ⌂: the main branches, then every floating object, no Floating group');
assert.deepEqual(dropItems(t('r', [t('only')]), { kind: 'root', id: null, label: '⌂' }, label).map((x) => x.id), ['only'], 'no floating object: just the branches');
assert.deepEqual(dropItems(root, steps('a')[1], label).map((x) => x.id), ['a', 'b', 'c'], 'after a Node: its children');
assert.deepEqual(dropItems(root, last('a2'), label), [], 'a Node with no children lists nothing');
const float = dropItems(root, steps(null)[0], label).filter((x) => x.kind);
assert.deepEqual(float.find((x) => x.id === 'fl')!.detail, '2', 'a Node says how many it has inside');
assert.deepEqual(float.find((x) => x.id === 'note')!.detail, '', 'a plain floating Node with nothing inside says nothing');
assert.equal(dropItems(root, steps('a')[1], label).find((x) => x.id === 'a')!.detail, '2', 'the number inside');
assert.equal(dropItems(root, steps('a')[1], label).find((x) => x.id === 'b')!.detail, '', 'a leaf says nothing');
for (const focus of [null, 'a1x', 'fl1x', FLOATING_ID, 'note']) for (const step of pathSteps(root, focus, label)) assert.equal(insideCount(root, step), dropItems(root, step, label).length, `${step.kind} ${step.id}: the count is the list's length`);

// The level row = what is inside the last step; a picture is no button.
assert.deepEqual(levelRow(root, steps(null), label).map((x) => x.id), ['work', 'home', 'lone', 'fl', 'pic', 'note'], 'all shown: the level of the file, floating ones in map order');
assert.deepEqual(levelRow(root, steps('work'), label).map((x) => x.id), ['a', 'b', 'c'], 'inside a branch: its children');
assert.deepEqual(levelRow(root, steps('a2'), label), [], 'a leaf: an empty row');
assert.deepEqual(levelRow(root, steps('fl'), label).map((x) => x.id), ['fl1', 'fl2'], 'inside a floating Node: its children');
assert.equal(barShown(t('r', [t('only')]), null), true, 'one branch: the bar shows (⌂, the branch, Display)');
assert.equal(barShown(t('r'), null), false, 'an empty map: no bar');
assert.equal(barShown(t('r'), 'x'), true, 'a look that is on keeps the bar, the way back');

// ------------------------------------------------ Alt+↑ goes one level only
assert.deepEqual(levelUp(root, 'a1x'), { to: 'a1' }, 'up from a deep Node: its parent');
assert.deepEqual(levelUp(root, 'a1'), { to: 'a' });
assert.deepEqual(levelUp(root, 'a'), { to: 'work' });
assert.deepEqual(levelUp(root, 'work'), { to: null }, 'a main branch: the whole file');
assert.deepEqual(levelUp(root, 'fl1x'), { to: 'fl1' }, 'inside a floating Node: its parent');
assert.deepEqual(levelUp(root, 'fl'), { to: null }, 'a floating object is at the level of the file: ⌂');
assert.deepEqual(levelUp(root, 'note'), { to: null });
assert.deepEqual(levelUp(root, FLOATING_ID), { to: null }, 'Floating: the whole file');
assert.deepEqual(levelUp(root, null), { file: true }, 'the whole file: only here does it leave the file');
assert.deepEqual(levelUp(root, 'gone'), { to: null }, 'a Node that is gone: the whole file');
{
  let at: string | null = 'fl1x';
  const way: (string | null)[] = [];
  for (let i = 0; i < 10; i++) { const up = levelUp(root, at); if ('file' in up) break; at = up.to; way.push(at); }
  assert.deepEqual(way, ['fl1', 'fl', null], 'fl1x > fl1 > fl > whole file');
}

// ------------------------------------------------ the last step's ▾ (and the phone's list): who else is at its level
assert.deepEqual(sameLevel(root, steps('a2'), label).map((x) => [x.id, x.current]), [['a1', false], ['a2', true]], 'a Node: its parent\'s children, its own marked');
assert.deepEqual(sameLevel(root, steps('work'), label).map((x) => [x.id, x.current]).filter((x) => x[1]), [['work', true]], 'a main branch: the other branches and floating objects, its own marked');
assert.deepEqual(sameLevel(root, steps('fl'), label).map((x) => [x.id, x.current]).filter((x) => x[1]), [['fl', true]], 'a floating object: next to the branches');
assert.deepEqual(sameLevel(root, steps(null), label), [], '⌂ has nobody next to it');

// ------------------------------------------------ the level row folds into "+N"
assert.equal(fitCount([50, 50, 50], 4, 200, 30), 3, 'they all fit: no +N');
assert.equal(fitCount([50, 50, 50, 50], 4, 200, 30), 3, 'four of 50 in 200 do not fit (212); three and a +N (50+4+50+4+50+4+30 = 192) do');
assert.equal(fitCount([50, 50, 50, 50], 4, 120, 30), 1, 'tighter: one button and +N');
assert.equal(fitCount([50, 50, 50, 50], 4, 40, 30), 0, 'no room even for one: only +N');
assert.equal(fitCount([], 4, 100, 30), 0);
assert.equal(fitCount([100, 20], 4, 130, 30), 2, 'the last one fits without needing +N room');

// ------------------------------------------------ a too long path folds the middle into "…"
// widths: first step, middles, last step; [room]: what the bar has; [dots]: the width of "…".
assert.equal(collapseCount([50, 50, 50], 200, 20), 0, 'it fits: nothing folds');
assert.equal(collapseCount([50, 50, 50, 50, 50], 200, 20), 2, 'five steps of 50 in 200: two middle ones fold (50 + 20 + 50 + 50 = 170 fits; one is 220, too much)');
assert.equal(collapseCount([50, 50, 50, 50, 50], 140, 20), 3, 'tighter: all three middle steps fold (first + … + last)');
assert.equal(collapseCount([50, 50, 50, 50, 50], 40, 20), 3, 'never folds the first or the last step');
assert.equal(collapseCount([50, 50], 10, 20), 0, 'two steps: nothing to fold');
assert.equal(collapseCount([], 100, 20), 0);
assert.equal(collapseCount([100, 30, 30, 30, 100], 250, 20), 2, 'the fewest that fit: one folded is 100 + 20 + 30 + 30 + 100 = 280 > 250, two is 100 + 20 + 30 + 100 = 250 fits');
console.log('ok - path bar');

// PG3 (docs/design/page-space.md section 3): on a page ⌂ is the page, there is no Floating step, and the level row lists what
// is on it, top to bottom (Modules page: one Node, one button).
{
  const page = t('page', [], { title: 'Trip', formaPage: { created: '' } });
  page.children = {
    detached: [
      t('days', [t('d1', [t('d1x')]), t('d2')], { position: { x: 0, y: 100 } }),
      t('plan', [t('p1')], { position: { x: 0, y: 300 } }),
      t('pic', [], { position: { x: 400, y: 50 } }),
    ],
  };
  const v = (s: PathStep[]): string => s.map((x) => `${x.kind}:${x.id}:${x.label}`).join(' > ');
  assert.equal(v(pathSteps(page, null, label)), 'root:null:⌂', 'all shown: ⌂');
  assert.equal(v(pathSteps(page, 'd1x', label)), 'root:null:⌂ > node:days:DAYS > node:d1:D1 > node:d1x:D1X', 'inside a Node of the page: ⌂, then down');
  const home = pathSteps(page, null, label)[0];
  assert.deepEqual(dropItems(page, home, label).map((x) => [x.id, x.detail]), [['pic', ''], ['days', '2'], ['plan', '1']], 'after ⌂: what is on the page, top first, with how many each has inside');
  assert.deepEqual(levelRow(page, pathSteps(page, null, label), label).map((x) => x.id), ['pic', 'days', 'plan'], 'the level row: the Nodes top first');
  assert.equal(insideCount(page, home), 3, 'the › counts them');
  assert.deepEqual(levelUp(page, 'days'), { to: null }, 'up from a Node on the page: all');
  assert.deepEqual(levelUp(page, 'd1x'), { to: 'd1' });
  assert.deepEqual(levelUp(page, null), { file: true });
  assert.deepEqual(sameLevel(page, pathSteps(page, 'plan', label), label).map((x) => [x.id, x.current]), [['pic', false], ['days', false], ['plan', true]], 'a Node on the page: the others on it');
  // The owner's own pages (2026-12-20): Modules has the one Node "Modules"; Bug-Archieved has first-level Nodes; clicking sync bug lists phone, laptop.
  const modules = t('mp', [], { title: 'M', formaPage: { created: '' } });
  modules.children = { detached: [t('Modules', ['READ ME', 'Forma Space', 'Onenote', 'Mindmap', 'Daywheel', 'Kanban'].map((x) => t(x)), { position: { x: 0, y: 0 } })] };
  assert.deepEqual(levelRow(modules, pathSteps(modules, null, label), label).map((x) => x.label), ['MODULES'], 'Modules page: only "Modules" until clicked');
  assert.deepEqual(levelRow(modules, pathSteps(modules, 'Modules', label), label).map((x) => x.label), ['READ ME', 'FORMA SPACE', 'ONENOTE', 'MINDMAP', 'DAYWHEEL', 'KANBAN'], 'click Modules: its next level; the path is ⌂ › Modules');
  assert.equal(v(pathSteps(modules, 'Kanban', label)), 'root:null:⌂ > node:Modules:MODULES > node:Kanban:KANBAN');
  assert.deepEqual(sameLevel(modules, pathSteps(modules, 'Kanban', label), label).map((x) => x.current).filter(Boolean).length, 1, 'Kanban ▾ lists the same level, itself marked');
  const bug = t('bp', [], { title: 'B', formaPage: { created: '' } });
  bug.children = { detached: [t('sync bug', [t('phone'), t('laptop')], { position: { x: 0, y: 0 } }), t('paste bug', [], { position: { x: 0, y: 100 } })] };
  assert.deepEqual(levelRow(bug, pathSteps(bug, 'sync bug', label), label).map((x) => x.label), ['PHONE', 'LAPTOP'], 'click sync bug: phone, laptop');
  console.log('ok - path bar on a page');
}
