// The path bar (docs/design/path-bar.md, PB1; src/space/pathbar.ts): the steps of the path, what a › lists, where ↑ goes,
// and which steps a too long path folds into "…". Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { FLOATING_FOCUS } from './focus';
import { collapseCount, dropItems, insideCount, levelUp, pathSteps, PathStep, sameLevel, wayUp } from './pathbar';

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

// ------------------------------------------------ the steps: central Node, then Floating when inside a floating object, then Nodes
assert.deepEqual(pathSteps(root, null, label, []), [], 'all shown and not from a door: no path');
assert.equal(view(pathSteps(root, null, label, [{ label: 'ACADEMIC' }])), 'file:null:ACADEMIC > root:null:ROOT', 'from a door: the file above, then this file\'s central Node');
assert.equal(view(pathSteps(root, 'a1', label, [])), 'root:null:ROOT > node:work:WORK > node:a:A > node:a1:A1', 'a branch: from the central Node down');
assert.equal(view(pathSteps(root, 'work', label, [{ label: 'X' }, { label: 'Y' }])), 'file:null:X > file:null:Y > root:null:ROOT > node:work:WORK', 'files above lead, the top first');
assert.deepEqual(pathSteps(root, 'work', label, [{ label: 'X' }, { label: 'Y' }]).filter((s) => s.kind === 'file').map((s) => s.file), [0, 1], 'a file step knows which file above it is');
assert.equal(view(pathSteps(root, FLOATING_FOCUS, label, [])), `root:null:ROOT > floating:${FLOATING_FOCUS}:Floating`, 'all the floating objects: central Node, Floating');
assert.equal(view(pathSteps(root, 'fl1x', label, [])), `root:null:ROOT > floating:${FLOATING_FOCUS}:Floating > node:fl:FL > node:fl1:FL1 > node:fl1x:FL1X`, 'inside a floating Node: central Node, Floating, then down');
assert.equal(view(pathSteps(root, 'note', label, [])), `root:null:ROOT > floating:${FLOATING_FOCUS}:Floating > node:note:NOTE`, 'a floating note is one step under Floating');
assert.deepEqual(pathSteps(root, 'gone', label, []), [], 'a Node that is not there: no path');

// ------------------------------------------------ what a › lists
const steps = (id: string | null): PathStep[] => pathSteps(root, id, label, []);
const last = (id: string): PathStep => steps(id)[steps(id).length - 1];
assert.deepEqual(dropItems(root, steps('a')[0], label).map((x) => [x.id, x.label]), [['work', 'WORK'], ['home', 'HOME'], ['lone', 'LONE'], [FLOATING_FOCUS, 'Floating']], 'after the central Node: the main branches, then Floating');
assert.deepEqual(dropItems(t('r', [t('only')]), { kind: 'root', id: null, label: 'R' }, label).map((x) => x.id), ['only'], 'no floating object: no Floating in the list');
assert.deepEqual(dropItems(root, steps('a')[1], label).map((x) => x.id), ['a', 'b', 'c'], 'after a Node: its children');
assert.deepEqual(dropItems(root, last('a2'), label), [], 'a Node with no children lists nothing');
const float = dropItems(root, steps('fl1x')[1], label);
assert.deepEqual(float.map((x) => x.id).sort(), ['fl', 'note', 'pic'], 'after Floating: every floating object, each once');
assert.deepEqual(float.find((x) => x.id === 'fl')!.detail, '2', 'a Node says how many it has inside');
assert.deepEqual(float.find((x) => x.id === 'note')!.detail, '', 'a plain floating Node with nothing inside says nothing');
assert.deepEqual(dropItems(root, { kind: 'file', id: null, label: 'X', file: 0 }, label), [], 'a file above lists nothing (its inside is in the other file)');
assert.equal(dropItems(root, steps('a')[1], label).find((x) => x.id === 'a')!.detail, '2', 'the number inside');
assert.equal(dropItems(root, steps('a')[1], label).find((x) => x.id === 'b')!.detail, '', 'a leaf says nothing');

// The count the bar asks at every draw is the length of the list.
for (const focus of [null, 'a1x', 'fl1x', FLOATING_FOCUS, 'note']) for (const step of pathSteps(root, focus, label, [{ label: 'F' }])) assert.equal(insideCount(root, step), dropItems(root, step, label).length, `${step.kind} ${step.id}: the count is the list's length`);

// ------------------------------------------------ ↑ goes one level only
assert.deepEqual(levelUp(root, 'a1x'), { to: 'a1' }, 'up from a deep Node: its parent');
assert.deepEqual(levelUp(root, 'a1'), { to: 'a' });
assert.deepEqual(levelUp(root, 'a'), { to: 'work' });
assert.deepEqual(levelUp(root, 'work'), { to: null }, 'a main branch: the whole file');
assert.deepEqual(levelUp(root, 'fl1x'), { to: 'fl1' }, 'inside a floating Node: its parent');
assert.deepEqual(levelUp(root, 'fl'), { to: FLOATING_FOCUS }, 'a floating object: Floating');
assert.deepEqual(levelUp(root, 'note'), { to: FLOATING_FOCUS });
assert.deepEqual(levelUp(root, FLOATING_FOCUS), { to: null }, 'Floating: the whole file');
assert.deepEqual(levelUp(root, null), { file: true }, 'the whole file: only here does it leave the file');
assert.deepEqual(levelUp(root, 'gone'), { to: null }, 'a Node that is gone: the whole file');
// Reading the way up one key at a time (a floating Node three deep) ends at the file, in exactly this many steps.
{
  let at: string | null = 'fl1x';
  const way: (string | null)[] = [];
  for (let i = 0; i < 10; i++) { const up = levelUp(root, at); if ('file' in up) break; at = up.to; way.push(at); }
  assert.deepEqual(way, ['fl1', 'fl', FLOATING_FOCUS, null], 'fl1x > fl1 > fl > Floating > whole file');
}


// ------------------------------------------------ the phone's lists (PB2): the way up, and who else is at this level
const deep = pathSteps(root, 'a1x', label, [{ label: 'X' }, { label: 'Y' }]); // X > Y > ROOT > WORK > A > A1 > A1X
assert.deepEqual(wayUp(deep).map((x) => x.label), ['A1', 'A', 'WORK', 'ROOT', 'Y', 'X'], 'the way up: every level above the last, the nearest first, the files at the end');
assert.deepEqual(wayUp(deep).map((x) => x.id), ['5', '4', '3', '2', '1', '0'], 'each line says its place in the path');
assert.deepEqual(wayUp(deep).map((x) => x.detail), ['', '', '', '', 'File', 'File'], 'a file above says it is a file');
assert.deepEqual(wayUp(steps('work')).map((x) => x.label), ['ROOT'], 'a main branch: only the central Node is above');
assert.deepEqual(wayUp(steps(null)), [], 'no path: nothing above');
assert.deepEqual(wayUp(pathSteps(root, null, label, [{ label: 'X' }])).map((x) => x.label), ['X'], 'from a door, whole file: the file above');
assert.deepEqual(wayUp(steps('fl1x')).map((x) => x.label), ['FL1', 'FL', 'Floating', 'ROOT'], 'inside a floating Node: its parents, Floating, the central Node');
assert.deepEqual(sameLevel(root, steps('a2'), label).map((x) => [x.id, x.current]), [['a1', false], ['a2', true]], 'a Node: its parent\'s children, its own marked');
assert.deepEqual(sameLevel(root, steps('work'), label).map((x) => [x.id, x.current]), [['work', true], ['home', false], ['lone', false], [FLOATING_FOCUS, false]], 'a main branch: the other main branches and Floating');
assert.deepEqual(sameLevel(root, steps(FLOATING_FOCUS), label).map((x) => x.id), ['work', 'home', 'lone', FLOATING_FOCUS], 'Floating: next to the main branches');
assert.deepEqual(sameLevel(root, steps('fl'), label).map((x) => [x.id, x.current]).filter((x) => x[1]), [['fl', true]], 'a floating object: the other floating objects, its own marked');
assert.deepEqual(sameLevel(root, pathSteps(root, null, label, [{ label: 'X' }]), label), [], 'the central Node under a file: nothing next to it');
assert.deepEqual(sameLevel(root, steps(null), label), [], 'no path: nothing');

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

// PG3 (docs/design/page-space.md section 3): on a page the first step is the page (its title, or the file's name while it has
// none), there is no Floating step (everything is floating), and the › after the page lists what is on it.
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
  assert.equal(v(pathSteps(page, null, label, [])), '', 'all shown and not from a door: no path');
  assert.equal(v(pathSteps(page, 'd1x', label, [])), 'root:null:TRIP > node:days:DAYS > node:d1:D1 > node:d1x:D1X', 'inside a Node of the page: the page, then down; no Floating step');
  assert.equal(v(pathSteps(page, 'days', label, [{ label: 'ACADEMIC' }])), 'file:null:ACADEMIC > root:null:TRIP > node:days:DAYS', 'from a door: the file above, then the page');
  const untitled = t('page', [], { title: '', formaPage: { created: '' }, children: page.children });
  assert.equal(pathSteps(untitled, 'days', label, [], 'Untitled 3')[0].label, 'UNTITLED 3', 'no title yet: the file\'s name, as the page shows it');
  assert.equal(pathSteps(untitled, 'days', label, [])[0].label, '', 'no name to give: empty, as before');
  assert.equal(pathSteps(t('r', [], { title: '' }), null, label, [{ label: 'X' }], 'ignored')[1].label, '', 'a mind map never takes the hint');
  const rootStep = pathSteps(page, 'days', label, [])[0];
  assert.deepEqual(dropItems(page, rootStep, label).map((x) => [x.id, x.detail]), [['pic', ''], ['days', '2'], ['plan', '1']], 'after the page: what is on it, top first, with how many each has inside');
  assert.equal(insideCount(page, rootStep), 3, 'the › counts them');
  assert.deepEqual(levelUp(page, 'days'), { to: null }, 'up from a Node on the page: all');
  assert.deepEqual(levelUp(page, 'd1x'), { to: 'd1' });
  assert.deepEqual(levelUp(page, null), { file: true });
  assert.deepEqual(sameLevel(page, pathSteps(page, 'plan', label, []), label).map((x) => [x.id, x.current]), [['pic', false], ['days', false], ['plan', true]], 'a Node on the page: the others on it');
  console.log('ok - path bar on a page');
}
