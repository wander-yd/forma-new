// The tab's name (src/space/tabname.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { Box } from '../layout';
import { FLOATING_FOCUS } from './focus';
import { branchInView, branchLabel, cleanTabName, readTabName, tabBranch, tabTitle, TAB_NAME_KEY } from './tabname';

const box = (id: string, x: number, y: number, w: number, h: number, over: Partial<Box> = {}): Box =>
  ({ id, title: id, depth: 1, x, y, w, h, parentId: 'root', folded: false, hiddenChildren: 0, foldable: false, lines: [id], side: 1, ...over });

const root = box('root', 0, 0, 100, 40, { depth: 0, parentId: null });
const boxes = [
  root,
  box('work', 200, -100, 80, 30),
  box('work1', 400, -100, 80, 30, { depth: 2, parentId: 'work' }),
  box('work2', 400, -60, 80, 30, { depth: 2, parentId: 'work' }),
  box('home', -180, 60, 80, 30),
  box('home1', -380, 60, 80, 30, { depth: 2, parentId: 'home' }),
  box('note', 5000, 5000, 80, 30, { parentId: null, floating: true }),
];

// Which main branch is in view: the one whose Node is nearest the middle of the view, children counted with their branch.
assert.equal(branchInView(boxes, { x: 150, y: -150, w: 400, h: 200 })?.id, 'work', 'the right side shows Work');
assert.equal(branchInView(boxes, { x: -500, y: 0, w: 400, h: 200 })?.id, 'home', 'the left side shows Home');
assert.equal(branchInView(boxes, { x: -500, y: -150, w: 1100, h: 400 })?.id, 'home', 'both in view: the one nearest the middle of the view');
assert.equal(branchInView(boxes, { x: -500, y: -150, w: 1300, h: 400 })?.id, 'work', 'and the middle moves with the view');
// A wide Node does not win just for taking more room: the middle of the view decides.
assert.equal(branchInView([root, box('wide', 200, -300, 600, 200), box('small', 200, 200, 50, 30)], { x: 100, y: -300, w: 800, h: 600 })?.id, 'wide', 'the middle (500, 0) is nearer the wide Node (100 away) than the small one (about 320 away)');
assert.equal(branchInView([root, box('wide', 200, -300, 600, 200), box('small', 480, -10, 50, 30)], { x: 100, y: -300, w: 800, h: 600 })?.id, 'small', 'a Node right at the middle beats a wider one');
assert.equal(branchInView(boxes, { x: -10, y: -10, w: 120, h: 60 }), null, 'only the central Node in view: no branch');
assert.equal(branchInView(boxes, { x: 4900, y: 4900, w: 300, h: 200 }), null, 'a floating note is not a branch');
assert.equal(branchInView([root], { x: 0, y: 0, w: 100, h: 40 }), null, 'a map with no branch');
assert.equal(branchInView([], { x: 0, y: 0, w: 100, h: 40 }), null, 'nothing drawn');
// A Node hidden by a fold is not a box, so the folded branch still counts by its own box.
assert.equal(branchInView([root, box('x', 200, 0, 80, 30, { folded: true, hiddenChildren: 3 })], { x: 150, y: -50, w: 300, h: 200 })?.id, 'x');

// The label: the first line, one space between words, at most 24 characters.
assert.equal(branchLabel('Work'), 'Work');
assert.equal(branchLabel('  Work \n second line'), 'Work');
assert.equal(branchLabel('a  b\tc'), 'a b c');
assert.equal(branchLabel(''), '');
assert.equal(branchLabel('x'.repeat(40)), 'x'.repeat(23) + '…');
assert.equal(branchLabel('工作'.repeat(20)), '工作'.repeat(11) + '工…');

// The title: the name given by hand wins; else file · branch; else the file.
assert.equal(tabTitle('Todo', '', 'Work'), 'Todo · Work');
assert.equal(tabTitle('Todo', '', ''), 'Todo');
assert.equal(tabTitle('Todo', '', null), 'Todo');
assert.equal(tabTitle('Todo', 'Weekly plan', 'Work'), 'Weekly plan');
assert.equal(tabTitle(null, '', 'Work'), 'Forma', 'no file yet');
assert.equal(tabTitle(null, 'Mine', null), 'Mine');

// A name given by hand: tidy, never empty, not too long; empty means automatic.
assert.equal(cleanTabName('  Weekly   plan '), 'Weekly plan');
assert.equal(cleanTabName('a\nb'), 'a b');
assert.equal(cleanTabName('   '), '');
assert.equal(cleanTabName('x'.repeat(100)), 'x'.repeat(60));
assert.equal(cleanTabName(undefined), '');

// Kept in the tab's own state: read back from what Obsidian restores, whatever it holds.
assert.equal(TAB_NAME_KEY, 'formaTabName');
assert.equal(readTabName({ file: 'a.forma', formaTabName: ' Plan ' }), 'Plan');
assert.equal(readTabName({ file: 'a.forma' }), '');
assert.equal(readTabName({ formaTabName: 5 }), '');
assert.equal(readTabName(null), '');
assert.equal(readTabName('x'), '');

// F2: while all the floating objects are shown the title says so ("file · Floating"); otherwise the branch in view.
assert.equal(tabBranch(FLOATING_FOCUS, null), 'Floating');
assert.equal(tabBranch(FLOATING_FOCUS, 'Work'), 'Floating', 'no main branch is drawn then; the look decides');
assert.equal(tabBranch('work', 'Work'), 'Work');
assert.equal(tabBranch(null, 'Work'), 'Work');
assert.equal(tabBranch(null, null), null);
assert.equal(tabTitle('Todo', '', tabBranch(FLOATING_FOCUS, null)), 'Todo · Floating');

console.log('tabname ok');

// A page (docs/design/page-space.md): no main branches, the tab is the file's name only, even with Nodes in view.
{
  const title = box('page', 0, 0, 320, 70, { depth: -1, parentId: null, page: { created: '', textH: 36 } });
  const onPage = [title, box('k', 400, 0, 80, 30, { parentId: 'page' }), box('n', 100, 200, 80, 30, { parentId: null, floating: true })];
  assert.equal(branchInView(onPage, { x: -100, y: -100, w: 1000, h: 1000 }), null, 'nothing to name on a page');
  assert.equal(tabTitle('Design', '', null), 'Design');
  console.log('ok - a page tab is its file name');
}
