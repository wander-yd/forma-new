// What the page list on the right of a space keeps and shows (src/pagelist.ts, docs/design/page-tree.md PT2). Run with `npm test`.

import assert from 'node:assert/strict';
import type { PageFile, TreeWrite } from './pagetree';
import { LIST_WIDTH, KEPT_MAX, type PageClip, clampWidth, deleteWrites, dirName, dropSpot, dropWrites, folderLabel, foldersOf, freePagePath, keptText, moveFolders, newPagePlace, parentDir, pastePlan, placeActions, readKept, renameTarget, shownRows, startsOpen, withWrites } from './pagelist';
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

// ---------------------------------------------------------------- cut, copy, paste, Move or Copy (PT5)

// Cut and Paste in the same folder: only places are written (no file moves), as a drag would.
{
  const files = [f('P/Trip.forma', 't', undefined, 'a'), f('P/Hotel.forma', 'h', 't', 'a'), f('P/Flights.forma', 'fl', 't', 'b'), f('P/Todo.forma', 'd', undefined, 'b'), f('Q/Old.forma', 'o', undefined, 'a')];
  const none = (): boolean => false;
  const cut = (path: string, id: string): PageClip => ({ mode: 'cut', path, id });
  const p = pastePlan(files, cut('P/Todo.forma', 'd'), { after: 'P/Hotel.forma' }, none);
  assert.ok(typeof p !== 'string' && p.kind === 'place', 'same folder: a place');
  if (typeof p !== 'string' && p.kind === 'place') {
    assert.deepEqual(p.writes.map((w) => [w.path, w.mark?.parent]), [['P/Todo.forma', 't']], 'Todo under Trip, right after Hotel; only Todo written');
    assert.ok(p.writes[0].mark!.rank > 'a' && p.writes[0].mark!.rank < 'b', 'between Hotel and Flights');
  }
  assert.equal(pastePlan(files, cut('P/Trip.forma', 't'), { after: 'P/Hotel.forma' }, none), 'itself', 'a page is never pasted under its own subpage');
  const same = pastePlan(files, cut('P/Todo.forma', 'd'), { after: 'P/Todo.forma' }, none);
  assert.ok(typeof same !== 'string' && same.kind === 'place' && same.writes.length === 0, 'pasted after itself: nothing moves');
  // The page it was cut as was renamed since: it is found by its central Node.
  const renamed = files.map((g) => (g.path === 'P/Todo.forma' ? { ...g, path: 'P/To do.forma' } : g));
  const r = pastePlan(renamed, cut('P/Todo.forma', 'd'), { after: 'P/Trip.forma' }, none);
  assert.ok(typeof r !== 'string' && r.kind === 'place' && r.path === 'P/To do.forma', 'a renamed page is found by its id');
  assert.equal(pastePlan(files, cut('P/Gone.forma', 'gone'), { after: 'P/Trip.forma' }, none), 'gone', 'a page that is gone is not pasted');
  assert.equal(pastePlan(files, cut('P/Todo.forma', 'd'), { after: 'P/Nope.forma' }, none), 'spot', 'no page to paste after');
  console.log('ok - cut and paste in one folder');
}

// Cut and Paste into another folder: the page and its subpages move (the files), the page lands after the one pasted on;
// the subpages keep their places (their upper page moves with them), nothing in the old folder is written.
{
  const files = [
    f('P/Trip.forma', 't', undefined, 'a'), f('P/Hotel.forma', 'h', 't', 'a'), f('P/Room.forma', 'r', 'h', 'a'), f('P/Flights.forma', 'fl', 't', 'b'), f('P/Todo.forma', 'd', undefined, 'b'),
    f('Q/Old.forma', 'o', undefined, 'a'), f('Q/Hotel.forma', 'qh', undefined, 'b'), f('Q/New.forma', 'n', undefined, 'c'),
    f('P/Trip.sync-conflict-20261215-131200-ABC1234.forma', 't'), f('P/Hotel (conflict 2026-12-19 1031).forma', 'h'),
  ];
  const disk = new Set(files.map((g) => g.path.toLowerCase()));
  const taken = (p: string): boolean => disk.has(p.toLowerCase());
  const p = pastePlan(files, { mode: 'cut', path: 'P/Trip.forma', id: 't' }, { after: 'Q/Old.forma' }, taken);
  assert.ok(typeof p !== 'string' && p.kind === 'move', 'another folder: the files move');
  if (typeof p !== 'string' && p.kind === 'move') {
    assert.deepEqual(p.files, [
      { from: 'P/Trip.forma', to: 'Q/Trip.forma' }, { from: 'P/Hotel.forma', to: 'Q/Hotel 1.forma' }, { from: 'P/Room.forma', to: 'Q/Room.forma' }, { from: 'P/Flights.forma', to: 'Q/Flights.forma' },
    ], 'the page first, then its subpages in list order; a name taken there gets " 1"');
    assert.equal(p.top.parent, undefined, 'it lands at the top level of Q, after Old');
    assert.ok(p.top.rank > 'a' && p.top.rank < 'b', `between Old and Hotel: ${p.top.rank}`);
    assert.deepEqual(p.others, [], 'no other page of Q is written');
    assert.deepEqual(p.along, [
      { from: 'P/Trip.sync-conflict-20261215-131200-ABC1234.forma', to: 'Q/Trip.sync-conflict-20261215-131200-ABC1234.forma' },
      { from: 'P/Hotel (conflict 2026-12-19 1031).forma', to: 'Q/Hotel 1 (conflict 2026-12-19 1031).forma' },
    ], 'their conflict copies go along, named after the page they belong to');
    assert.equal(p.dir, 'Q');
  }
  // Pasted on a subpage: under that subpage's upper page.
  const sub = pastePlan([...files, f('Q/Sub.forma', 's', 'o', 'a')], { mode: 'cut', path: 'P/Todo.forma', id: 'd' }, { after: 'Q/Sub.forma' }, taken);
  assert.ok(typeof sub !== 'string' && sub.kind === 'move' && sub.top.parent === 'o', 'after a subpage: a subpage of the same page');
  // Onto a folder: last at its top.
  const dir = pastePlan(files, { mode: 'cut', path: 'P/Todo.forma', id: 'd' }, { dir: 'Q' }, taken);
  assert.ok(typeof dir !== 'string' && dir.kind === 'move' && dir.top.parent === undefined && dir.top.rank > 'c', 'onto a folder: last at the top');
  assert.ok(typeof dir !== 'string' && dir.kind === 'move' && dir.files.length === 1 && dir.files[0].to === 'Q/Todo.forma');
  // The top of the vault.
  const top = pastePlan(files, { mode: 'cut', path: 'P/Todo.forma', id: 'd' }, { dir: '' }, taken);
  assert.ok(typeof top !== 'string' && top.kind === 'move' && top.files[0].to === 'Todo.forma');
  // An .xmind has no place: it is not cut or copied from the list.
  const xm: PageFile = { path: 'P/Old.xmind', id: '', kind: 'xmind', created: '', tree: null };
  assert.equal(pastePlan([...files, xm], { mode: 'cut', path: 'P/Old.xmind', id: '' }, { dir: 'Q' }, taken), 'xmind');
  console.log('ok - cut and paste into another folder');
}

// Copy and Paste: new files (the same name where it is free, else " 1"), the copied subpages under the copy; a copy into the
// same folder too. The new central Node ids are made where the files are written (store/pagemarks.ts copyPage).
{
  const files = [f('P/Trip.forma', 't', undefined, 'a'), f('P/Hotel.forma', 'h', 't', 'a'), f('P/Todo.forma', 'd', undefined, 'b')];
  const disk = new Set(files.map((g) => g.path.toLowerCase()));
  const taken = (p: string): boolean => disk.has(p.toLowerCase());
  const p = pastePlan(files, { mode: 'copy', path: 'P/Trip.forma', id: 't' }, { after: 'P/Todo.forma' }, taken);
  assert.ok(typeof p !== 'string' && p.kind === 'copy', 'a copy');
  if (typeof p !== 'string' && p.kind === 'copy') {
    assert.deepEqual(p.files, [{ from: 'P/Trip.forma', to: 'P/Trip 1.forma' }, { from: 'P/Hotel.forma', to: 'P/Hotel 1.forma' }], 'the same folder: " 1"');
    assert.ok(p.top.parent === undefined && p.top.rank > 'b', 'after Todo');
    assert.deepEqual(p.along, [], 'no conflict copy is copied');
  }
  // After its own subpage: allowed (the copy is a new page).
  const own = pastePlan(files, { mode: 'copy', path: 'P/Trip.forma', id: 't' }, { after: 'P/Hotel.forma' }, taken);
  assert.ok(typeof own !== 'string' && own.kind === 'copy' && own.top.parent === 't', 'a copy can go under the page it copies');
  console.log('ok - copy and paste');
}

// Pages that were never placed get their places when a page is pasted between them (written before the files move).
{
  const files = [f('Q/A.forma', 'a'), f('Q/B.forma', 'b'), f('P/X.forma', 'x', undefined, 'a')];
  const p = pastePlan(files, { mode: 'cut', path: 'P/X.forma', id: 'x' }, { after: 'Q/A.forma' }, () => false);
  assert.ok(typeof p !== 'string' && p.kind === 'move');
  if (typeof p !== 'string' && p.kind === 'move') {
    assert.deepEqual(p.others.map((w) => w.path).sort(), ['Q/A.forma', 'Q/B.forma'], 'the unplaced pages around it are placed');
    const rank = (path: string): string => p.others.find((w) => w.path === path)!.mark!.rank;
    assert.ok(rank('Q/A.forma') < p.top.rank && p.top.rank < rank('Q/B.forma'), 'in order');
  }
  console.log('ok - paste among unplaced pages');
}

// The folders the Move or Copy box offers: every folder (the top of the vault first), not the search copies or hidden ones.
{
  assert.deepEqual(moveFolders(['Plans/2026', 'Plans', '.obsidian', 'Forma search copies', 'Notes', 'Notes/.trash']), ['', 'Notes', 'Plans', 'Plans/2026']);
  assert.equal(folderLabel(''), 'Vault (top)');
  assert.equal(folderLabel('Plans/2026'), 'Plans/2026');
  console.log('ok - folders to move or copy to');
}
