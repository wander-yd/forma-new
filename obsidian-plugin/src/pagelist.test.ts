// What the page list on the right of a space keeps and shows (src/pagelist.ts, docs/design/page-tree.md PT2). Run with `npm test`.

import assert from 'node:assert/strict';
import type { PageFile, TreeWrite } from './pagetree';
import { LIST_WIDTH, KEPT_MAX, clampWidth, deleteWrites, dirName, dropSpot, dropWrites, foldersOf, freePagePath, keptText, newPagePlace, parentDir, placeActions, readKept, renameTarget, shownRows, startsOpen, withWrites } from './pagelist';
import { treeOfFolder } from './pagetree';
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

// What the menu writes (PT3): each action among the pages of the page's own folder, greyed (null) where it cannot be done.
{
  const files = [
    f('P/A.forma', 'a', undefined, 'a'), f('P/A1.forma', 'a1', 'a', 'a'), f('P/A2.forma', 'a2', 'a', 'b'), f('P/B.forma', 'b', undefined, 'b'),
    f('P/C.forma', 'c', undefined, 'c'), f('Q/A.forma', 'qa', undefined, 'a'),
  ];
  const shape = (fs: PageFile[]): string => shownRows(fs, 'P', { closed: [], open: [] }, null).rows.map((r) => `${'-'.repeat(r.depth)}${r.name}`).join(' ');
  assert.equal(shape(files), 'A -A1 -A2 B C');
  const apply = (fs: PageFile[], w: ReturnType<typeof deleteWrites> | null): PageFile[] => withWrites(fs, w!);
  let a = placeActions(files, 'P/B.forma');
  assert.equal(shape(apply(files, a.up)), 'B A -A1 -A2 C', 'Move Up: before the page above on its level, its subpages go with it');
  assert.equal(shape(apply(files, a.down)), 'A -A1 -A2 C B', 'Move Down');
  assert.equal(shape(apply(files, a.sub)), 'A -A1 -A2 -B C', 'Make Subpage: the last subpage of the page above');
  assert.equal(a.promote, null, 'a page at the top cannot go higher');
  assert.equal(a.up!.length, 1, 'one page written');
  a = placeActions(files, 'P/A1.forma');
  assert.equal(a.up, null, 'the first of its level cannot go up');
  assert.equal(a.sub, null, 'nothing above it on its level to go under');
  assert.equal(shape(apply(files, a.promote)), 'A A1 -A2 B C', 'Promote Subpage: one level up, the pages below it on its level go under it');
  a = placeActions(files, 'P/C.forma');
  assert.equal(a.down, null, 'the last of its level cannot go down');
  assert.equal(placeActions(files, 'Q/A.forma').up, null, 'another folder is its own list');
  // Delete: its subpages take its place, one level up.
  assert.equal(shape(apply(files.filter((x) => x.path !== 'P/A.forma'), deleteWrites(files, 'P/A.forma'))), 'A1 A2 B C');
  assert.deepEqual(deleteWrites(files, 'P/B.forma'), [], 'a page with no subpages writes nothing');
  // An .xmind can be neither moved nor put under another.
  const x = [...files, { path: 'P/Old.xmind', id: '', kind: 'xmind' as const, created: '', tree: null }];
  assert.deepEqual(placeActions(x, 'P/Old.xmind'), { up: null, down: null, sub: null, promote: null });
  console.log('ok - what the page list menu writes');
}

// A new page: a free name, its place right after the page it was made from (same level), or last at the top.
{
  const files = [f('P/A.forma', 'a', undefined, 'a'), f('P/A1.forma', 'a1', 'a', 'a'), f('P/B.forma', 'b', undefined, 'b')];
  const taken = new Set(['P/Untitled.forma', 'P/Untitled 1.forma']);
  assert.equal(freePagePath('P', (p) => taken.has(p)), 'P/Untitled 2.forma');
  assert.equal(freePagePath('', () => false), 'Untitled.forma');
  const shapeWith = (path: string, place: NonNullable<ReturnType<typeof newPagePlace>>): string => {
    const all = [...withWrites(files, place.others), f(path, 'new', place.mark.parent, place.mark.rank)];
    return shownRows(all, 'P', { closed: [], open: [] }, null).rows.map((r) => `${'-'.repeat(r.depth)}${r.name}`).join(' ');
  };
  const after1 = newPagePlace(files, 'P/N.forma', 'P/A1.forma')!;
  assert.deepEqual(after1.mark.parent, 'a', 'made from a subpage: a subpage of the same page');
  assert.equal(shapeWith('P/N.forma', after1), 'A -A1 -N B');
  const afterA = newPagePlace(files, 'P/N.forma', 'P/A.forma')!;
  assert.equal(shapeWith('P/N.forma', afterA), 'A -A1 N B', 'made from a page: after it and its subpages, on its level');
  assert.deepEqual(afterA.others, [], 'no other page is written');
  assert.equal(shapeWith('P/N.forma', newPagePlace(files, 'P/N.forma', null)!), 'A -A1 B N', 'from the head of the list: last');
  console.log('ok - a new page from the list');
}

// Rename: the typed name in the same folder, cleaned as a page title becomes a file name.
{
  const there = new Set(['P/Trip.forma', 'P/Hotel.forma']);
  const taken = (p: string): boolean => [...there].some((x) => x.toLowerCase() === p.toLowerCase());
  assert.deepEqual(renameTarget('P/Trip.forma', 'Trip 2027', taken), { to: 'P/Trip 2027.forma' });
  assert.equal(renameTarget('P/Trip.forma', ' Trip ', taken), 'same');
  assert.equal(renameTarget('P/Trip.forma', 'hotel', taken), 'taken', 'another page has it (case does not count)');
  assert.deepEqual(renameTarget('P/Trip.forma', 'trip', taken), { to: 'P/trip.forma' }, 'a change of case alone is a rename');
  assert.equal(renameTarget('P/Trip.forma', '///', taken), 'empty');
  assert.deepEqual(renameTarget('P/Trip.forma', 'A/B: C', taken), { to: 'P/A B C.forma' }, 'what a file name cannot hold becomes a space');
  assert.deepEqual(renameTarget('Old.xmind', 'New', () => false), { to: 'New.xmind' }, 'the extension stays');
  assert.equal(treeOfFolder([], 'P').roots.length, 0);
  console.log('ok - renaming a page from the list');
}

// PT4: where a dragged page lands. The pointer's gap between two lines and the level it asks for give the page's place;
// the writes are moveTo's (pagetree.ts), so the rules are the menu's.
{
  const x = (path: string, id: string, kind: 'page' | 'xmind' = 'page', parent?: string, rank = ''): PageFile => ({ path, id: kind === 'xmind' ? '' : id, kind, created: '', tree: parent || rank ? { parent, rank } : null });
  const files = [
    x('P/Trip.forma', 't', 'page', undefined, 'a'), x('P/Hotel.forma', 'h', 'page', 't', 'a'), x('P/Flights.forma', 'fl', 'page', 't', 'b'),
    x('P/Todo.forma', 'd', 'page', undefined, 'b'), x('P/Long.forma', 'l', 'page', undefined, 'c'), x('P/Old.xmind', '', 'xmind'), x('P/2026/Ideas.forma', 'i'),
  ];
  const open = (fold = NO_FOLD) => shownRows(files, 'P', { ...fold, open: ['f:P/2026'] }, null).rows;
  const shape = (writes: TreeWrite[] | null): string => listRows(withWrites(files, writes ?? []), foldersOf(files), 'P').filter((r) => r.kind !== 'folder' && dirOf(r.path) === 'P').map((r) => `${'-'.repeat(r.depth)}${r.name}`).join(' ');
  const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
  const rows = open();
  assert.equal(rows.map((r) => `${'-'.repeat(r.depth)}${r.name}`).join(' '), 'Trip -Hotel -Flights Todo Long Old 2026 -Ideas', 'the lines the cases below point at');
  const spot = (drag: string, gap: number, depth: number, list = rows) => dropSpot(list, files, `P/${drag}.forma`, gap, depth);

  // Between two pages of one level: the level is the page's own while it fits.
  let d = spot('Todo', 0, 0)!;
  assert.deepEqual([d.parent, d.before, d.gap, d.depth], [null, 'P/Trip.forma', 0, 0], 'above the first line: first');
  assert.equal(shape(d.writes), 'Todo Trip -Hotel -Flights Long Old');
  assert.equal(d.writes.length, 1, 'one page written (the least that gives the order)');
  d = spot('Todo', 4, 0)!; // between Todo and Long: where it is now
  assert.deepEqual(d.writes, [], 'dropped where it is: nothing to write');
  // A gap inside a subtree of pages: the level asked for chooses which upper page.
  d = spot('Todo', 2, 1)!; // between Hotel and Flights
  assert.deepEqual([d.parent, d.before, d.depth], ['P/Trip.forma', 'P/Flights.forma', 1], 'between two subpages: a subpage of that page, before the lower');
  assert.equal(shape(d.writes), 'Trip -Hotel -Todo -Flights Long Old');
  d = spot('Todo', 2, 2)!;
  assert.deepEqual([d.parent, d.before, d.depth], ['P/Hotel.forma', null, 2], 'one level deeper than the line above: its subpage, last');
  d = spot('Todo', 2, 9)!;
  assert.equal(d.depth, 2, 'a level that is too deep is the deepest there can be');
  d = spot('Todo', 3, 0)!; // after the last subpage of Trip, before Todo itself
  assert.deepEqual([d.parent, d.before], [null, 'P/Long.forma'], 'level 0 after a subtree: after the whole page');
  d = spot('Todo', 3, 1)!;
  assert.deepEqual([d.parent, d.before], ['P/Trip.forma', null], 'level 1 after the last subpage: last subpage of the same page');
  assert.equal(shape(d.writes), 'Trip -Hotel -Flights -Todo Long Old');
  // Promote: a subpage dragged left past its page, staying between the same two lines.
  d = spot('Hotel', 3, 0)!; // between Flights and Todo
  assert.deepEqual([d.parent, d.before, d.depth], [null, 'P/Todo.forma', 0], 'a subpage dropped at level 0 is a page');
  assert.equal(shape(d.writes), 'Trip -Flights Hotel Todo Long Old');
  assert.equal(d.writes.length, 1, 'one page written');
  d = spot('Hotel', 3, 1)!;
  assert.deepEqual([d.parent, d.before], ['P/Trip.forma', null], 'level 1 there: last subpage of Trip');
  // The page with its subpages moves as one, and never lands in itself.
  d = spot('Trip', 5, 0)!; // between Long and the Old.xmind
  assert.deepEqual([d.parent, d.before], [null, null], 'a page with subpages dropped last');
  assert.equal(shape(d.writes), 'Todo Long Trip -Hotel -Flights Old');
  d = spot('Trip', 5, 1)!;
  assert.deepEqual([d.parent, d.before, d.depth], ['P/Long.forma', null, 1], 'a subpage of another page, subpages with it');
  assert.equal(shape(d.writes), 'Todo Long -Trip --Hotel --Flights Old');
  for (const g of [1, 2]) { // over its own subpages: the place it has
    d = spot('Trip', g, 3)!;
    assert.deepEqual([d.parent, d.depth, d.gap], [null, 0, 0], 'over its own subpages it stays a page of its own level (never in itself)');
    assert.deepEqual(d.writes, [], 'nothing is written');
  }
  d = spot('Trip', 0, 1)!;
  assert.equal(d.depth, 0, 'nothing above the first line to go under');
  // A page at the end is not put after the mind map file that cannot be placed.
  d = spot('Todo', 6, 0)!; // between Old.xmind and the folder
  assert.equal(d, null, 'below an .xmind: no place');
  d = spot('Todo', 5, 0)!;
  assert.deepEqual([d.parent, d.before], [null, null], 'before an .xmind: last page');
  // An .xmind cannot be dragged; nothing outside the folder of the page is a place.
  assert.equal(spot('Old', 0, 0), null, 'an .xmind has no place');
  assert.equal(spot('Todo', 8, 0), null, 'a gap among the lines of another folder is no place');
  assert.equal(dropSpot(rows, files, 'P/Nope.forma', 0, 0), null, 'a page that is not in the list');
  assert.equal(spot('Todo', -4, 0)!.gap, 0, 'a gap above the list is the first');
  // Folded: the lines under a folded page are hidden, dropping on its level at its depth + 1 appends after them.
  const folded = open({ closed: ['p:t'], open: [] });
  assert.equal(folded.map((r) => r.name).join(' '), 'Trip Todo Long Old 2026 Ideas');
  d = spot('Todo', 1, 1, folded)!;
  assert.deepEqual([d.parent, d.before], ['P/Trip.forma', null], 'under a folded page: after its hidden subpages');
  assert.equal(shape(d.writes), 'Trip -Hotel -Flights -Todo Long Old');
  // A page that cannot hold subpages (not read yet: no id) is not made an upper page.
  const unread = [...files.filter((f) => f.path !== 'P/Long.forma'), x('P/Long.forma', '', 'page', undefined, 'c')];
  assert.equal(dropSpot(shownRows(unread, 'P', NO_FOLD, null).rows, unread, 'P/Todo.forma', 5, 1), null, 'no id: no subpages yet');
  // The drop is written against the files as they are when it lands: the page it was to land before may be gone by then.
  d = spot('Todo', 0, 0)!;
  assert.equal(shape(dropWrites(files, 'P/Todo.forma', d)), shape(d.writes), 'the same files: the same writes');
  assert.equal(dropWrites(files.filter((g) => g.path !== 'P/Trip.forma'), 'P/Todo.forma', d), null, 'the page it was to land before is gone: nothing is written');
  console.log('ok - where a dragged page lands');
}
