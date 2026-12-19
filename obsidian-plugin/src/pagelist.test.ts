// What the page list on the right of a space keeps and shows (src/pagelist.ts, docs/design/page-tree.md PT2). Run with `npm test`.

import assert from 'node:assert/strict';
import type { PageFile } from './pagetree';
import { LIST_WIDTH, KEPT_MAX, clampWidth, dirName, foldersOf, keptText, parentDir, readKept, shownRows, startsOpen } from './pagelist';
import { NO_FOLD, listRows } from './pagetree';

const f = (path: string, id = path, parent?: string, rank = ''): PageFile => ({ path, id, kind: 'page', created: '', tree: parent || rank ? { parent, rank } : null });

// The folders that hold pages (the vault's empty folders are not listed), with the folders above them.
{
  assert.deepEqual(foldersOf([]), []);
  assert.deepEqual(foldersOf([f('A.forma')]), [], 'a page at the top of the vault has no folder');
  assert.deepEqual(foldersOf([f('Plans/2026/Trip.forma'), f('Plans/Todo.forma'), f('Notes/N.forma')]).sort(), ['Notes', 'Plans', 'Plans/2026']);
  assert.deepEqual(foldersOf([f('Plans/A (conflict 2026-12-19 1031).forma'), f('Plans/A.sync-conflict-20261215-131200-ABC1234.forma'), f('Forma search copies/A.forma')]), [], 'a conflict copy or a search copy holds no folder');
  assert.deepEqual(foldersOf([f('Plans/x.png'), f('Plans/A.forma'), f('Plans/A.forma')]), ['Plans'], 'a folder once, and only for Forma files');
  assert.equal(parentDir('Plans/2026'), 'Plans');
  assert.equal(parentDir('Plans'), '');
  assert.equal(parentDir(''), null, 'the top of the vault has nothing above it');
  assert.equal(dirName('Plans/2026'), '2026');
  assert.equal(dirName(''), 'Pages');
  console.log('ok - folders of the list');
}

// What shows: the pages of the folder, subpages under their page, folders folded, the open page unfolded to.
{
  const files = [f('Plans/Trip.forma', 't', undefined, 'a'), f('Plans/Hotel.forma', 'h', 't', 'a'), f('Plans/Todo.forma', 'd', undefined, 'b'), f('Plans/2026/Ideas.forma', 'i'), f('Notes/N.forma', 'n')];
  const names = (r: { name: string; depth: number }[]): string => r.map((x) => `${'-'.repeat(x.depth)}${x.name}`).join(' ');
  const s = shownRows(files, 'Plans', NO_FOLD, 'Plans/Todo.forma');
  assert.equal(names(s.rows), 'Trip -Hotel Todo 2026', 'the pages with their subpages, then the folder, folded');
  assert.equal(s.rows.find((r) => r.name === 'Todo')?.path, 'Plans/Todo.forma');
  // Showing the page in a folded place unfolds up to it, and says so in the fold it gives back.
  const deep = shownRows(files, 'Plans', NO_FOLD, 'Plans/2026/Ideas.forma');
  assert.equal(names(deep.rows), 'Trip -Hotel Todo 2026 -Ideas', 'the folder holding the open page is open');
  assert.deepEqual(deep.fold.open, ['f:Plans/2026']);
  const folded = shownRows(files, 'Plans', { closed: ['p:t'], open: [] }, 'Plans/Todo.forma');
  assert.equal(names(folded.rows), 'Trip Todo 2026', 'a page folded by the person stays folded when the open page is not under it');
  const under = shownRows(files, 'Plans', { closed: ['p:t'], open: [] }, 'Plans/Hotel.forma');
  assert.equal(names(under.rows), 'Trip -Hotel Todo 2026', 'a page folded over the open page is unfolded');
  assert.deepEqual(under.fold.closed, []);
  // The list of a folder above lists this one folded.
  const up = shownRows(files, parentDir('Plans')!, NO_FOLD, 'Plans/Todo.forma');
  assert.equal(names(up.rows), 'Notes Plans -Trip --Hotel -Todo -2026', 'the top of the vault: its folders, the one holding the open page open');
  assert.deepEqual(up.fold.open, ['f:Plans']);
  assert.equal(listRows(files, foldersOf(files), 'Plans').length, 5, 'the whole list is longer than what shows');
  console.log('ok - what the list shows');
}

// What is kept on this device: whether it is open, how wide, what is folded.
{
  assert.deepEqual(readKept(null), { fold: NO_FOLD });
  assert.deepEqual(readKept('not json'), { fold: NO_FOLD });
  assert.deepEqual(readKept('[1]'), { fold: NO_FOLD });
  const k = { open: false, width: 300, fold: { closed: ['p:a'], open: ['f:Plans'] } };
  assert.deepEqual(readKept(keptText(k)), k, 'what is kept comes back');
  assert.deepEqual(readKept(JSON.stringify({ open: 'yes', width: 'wide', fold: { closed: [1, 'p:x'], open: 'f' } })), { fold: { closed: ['p:x'], open: [] } }, 'what is not understood is left out');
  assert.equal(readKept(JSON.stringify({ width: 10 })).width, LIST_WIDTH.min, 'a width out of the range is brought into it');
  assert.equal(readKept(JSON.stringify({ width: 9999 })).width, LIST_WIDTH.max);
  const many = { closed: Array.from({ length: KEPT_MAX + 50 }, (_, i) => `p:${i}`), open: [] };
  assert.equal(readKept(keptText({ fold: many })).fold.closed.length, KEPT_MAX, 'what is kept is bounded (the newest folds stay)');
  assert.equal(readKept(keptText({ fold: many })).fold.closed[KEPT_MAX - 1], `p:${KEPT_MAX + 49}`);
  console.log('ok - what the list keeps');
}

// The width, and whether it starts open.
{
  assert.equal(clampWidth(100, 1000), LIST_WIDTH.min);
  assert.equal(clampWidth(500, 1000), 400, 'no more than 40 % of the window');
  assert.equal(clampWidth(500, 2000), LIST_WIDTH.max);
  assert.equal(clampWidth(260, 1000), 260);
  assert.equal(clampWidth(300, 600), 240, 'never more than 40 % of a narrow window');
  assert.equal(clampWidth(260, 300), LIST_WIDTH.min, 'and never less than the least');
  assert.equal(startsOpen(699), false, 'a window narrower than 700 px starts closed');
  assert.equal(startsOpen(700), true);
  console.log('ok - the width');
}
