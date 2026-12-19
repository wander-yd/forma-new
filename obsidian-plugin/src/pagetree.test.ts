// The page list calculation (src/pagetree.ts, docs/design/page-tree.md PT1). Run with `npm test`.

import assert from 'node:assert/strict';
import { FormaIndex } from './note/linkindex';
import { newForma, newFormaPage, readMap, writeMap } from './forma';
import {
  Fold, NO_FOLD, PageFile, TREE_KEY, TreeMark, TreeWrite, allFolded, insertAfter, isListed, isOpen, listRows, makeSubpage, moveDown, moveTo,
  moveUp, nameOf, pageWithSubpages, pageFileOf, pageInfoOf, pagesUnfolded, promote, rankBetween, ranksBetween, removePage, revealed, sameMark, toggled,
  treeOf, treeOfFolder, visibleRows,
} from './pagetree';

const file = (path: string, id: string, tree: TreeMark | null = null, created = '', kind: PageFile['kind'] = 'page'): PageFile => ({ path, id, kind, created, tree });
const mark = (rank: string, parent?: string): TreeMark => (parent === undefined ? { rank } : { parent, rank });
/** The order of a folder as text: "A (B C) D" is A with subpages B and C, then D. */
const shape = (files: PageFile[], dir = ''): string => {
  const t = treeOfFolder(files, dir);
  const one = (n: { file: PageFile; kids: { file: PageFile; kids: never[] }[] }): string => (n.kids.length ? `${nameOf(n.file.path)} (${n.kids.map((k) => one(k as never)).join(' ')})` : nameOf(n.file.path));
  return t.roots.map((r) => one(r as never)).join(' ');
};
/** The files after [writes] were written. */
const applied = (files: PageFile[], writes: TreeWrite[] | null): PageFile[] => {
  assert.ok(writes, 'the action can be done');
  return files.map((f) => { const w = writes.find((x) => x.path === f.path); return w ? { ...f, tree: w.mark } : f; });
};

// The mark in a file, and what the index reads of a file.
{
  assert.deepEqual(treeOf({ id: 'r', [TREE_KEY]: { parent: 'p', rank: 'm' } }), { parent: 'p', rank: 'm' });
  assert.deepEqual(treeOf({ id: 'r', [TREE_KEY]: { rank: 'm' } }), { rank: 'm' }, 'no upper page');
  assert.deepEqual(treeOf({ id: 'r', [TREE_KEY]: { parent: '', rank: 'm' } }), { rank: 'm' }, 'an empty upper page is none');
  assert.deepEqual(treeOf({ id: 'r', [TREE_KEY]: { parent: 'p' } }), { parent: 'p', rank: '' }, 'a bad rank is no rank');
  for (const bad of ['A1', 'a0', 'a b', 'é', 5]) assert.deepEqual(treeOf({ id: 'r', [TREE_KEY]: { rank: bad } }), { rank: '' }, `a rank that cannot be put between others is no rank: ${bad}`);
  assert.equal(pageInfoOf({ id: undefined as never }).id, '', 'a file whose root has no id');
  assert.equal(treeOf({ id: 'r' }), null);
  assert.equal(treeOf({ id: 'r', [TREE_KEY]: 'x' }), null);
  assert.equal(treeOf({ id: 'r', [TREE_KEY]: [1] }), null);
  assert.equal(treeOf(null), null);
  assert.equal(sameMark(null, { rank: '' }), true);
  assert.equal(sameMark({ rank: 'a' }, { rank: 'b' }), false);
  assert.equal(sameMark({ rank: 'a', parent: 'x' }, { rank: 'a' }), false);
  const page = pageInfoOf({ id: 'r', formaPage: { created: '2026-12-18T21:15:00.000Z' }, [TREE_KEY]: { rank: 'k' } });
  assert.deepEqual(page, { id: 'r', kind: 'page', created: '2026-12-18T21:15:00.000Z', tree: { rank: 'k' } });
  assert.deepEqual(pageInfoOf({ id: 'm' }), { id: 'm', kind: 'map', created: '', tree: null }, 'a mind map');
  assert.deepEqual(pageFileOf('a/B.xmind', pageInfoOf({ id: 'x', [TREE_KEY]: { rank: 'k' } })), { path: 'a/B.xmind', id: '', kind: 'xmind', created: '', tree: null }, 'an .xmind has no place');
  assert.deepEqual(pageFileOf('a/B.forma', null), { path: 'a/B.forma', id: '', kind: 'map', created: '', tree: null }, 'a file that cannot be read');
  assert.equal(nameOf('Plans/Trip.forma'), 'Trip');
  assert.equal(nameOf('Trip.v2.forma'), 'Trip.v2');
  console.log('ok - the tree mark and what the index reads');
}

// What is listed.
{
  assert.equal(isListed('a/B.forma'), true);
  assert.equal(isListed('a/B.xmind'), true);
  assert.equal(isListed('a/B.md'), false, 'Markdown stays with the file explorer');
  assert.equal(isListed('a/B.sync-conflict-20261215-131200-ABC1234.forma'), false, 'a Syncthing conflict copy');
  assert.equal(isListed('a/B (conflict 2026-12-15 1312).forma'), false, "Forma's own conflict copy");
  assert.equal(isListed('Forma search copies/a/B.forma'), false, 'the search copies');
  console.log('ok - which files are listed');
}

// Ranks: a string between two others, and no page needs the others changed.
{
  assert.equal(rankBetween(null, null) < 'zzzz', true);
  assert.ok(rankBetween('a', 'b') > 'a' && rankBetween('a', 'b') < 'b');
  assert.ok(rankBetween('a', 'a1') > 'a' && rankBetween('a', 'a1') < 'a1', 'between a string and one that starts with it');
  assert.ok(rankBetween('az', null) > 'az');
  assert.ok(rankBetween(null, '1') < '1' && rankBetween(null, '1') !== '');
  assert.ok(!rankBetween('a', 'a1').endsWith('0'));
  assert.throws(() => rankBetween('b', 'a'));
  assert.throws(() => rankBetween('a', 'a'));
  assert.throws(() => rankBetween('A', 'b'), /not a rank/);
  assert.throws(() => rankBetween('a0', 'b'), /not a rank/);
  const spread = ranksBetween(9, null, null);
  assert.equal(spread.length, 9);
  assert.deepEqual([...spread].sort(), spread, 'in order');
  assert.equal(new Set(spread).size, 9);
  assert.ok(spread.every((r) => r.length <= 2), 'spread: none grows long');
  assert.deepEqual(ranksBetween(0, null, null), []);
  // Always inserting at the same place keeps working (the strings grow, they never run out), and so does inserting at both ends.
  let list: string[] = [rankBetween(null, null)];
  let seed = 7;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let i = 0; i < 400; i++) {
    const at = i % 3 === 0 ? 0 : i % 3 === 1 ? list.length : rand(list.length + 1);
    const r = rankBetween(at === 0 ? null : list[at - 1], at === list.length ? null : list[at]);
    list = [...list.slice(0, at), r, ...list.slice(at)];
  }
  assert.deepEqual([...list].sort(), list, 'fuzz: ranks stay in order');
  assert.equal(new Set(list).size, list.length, 'and are all different');
  assert.ok(list.every((r) => !r.endsWith('0')));
  console.log('ok - ranks');
}

// The order and the nesting of a folder.
{
  // Ranked first by rank; then those never placed by when they were made (none: last), then by name.
  const files = [
    file('Z.forma', 'z', null, '2026-12-01T00:00:00Z'),
    file('B.forma', 'b', mark('b')),
    file('A.forma', 'a', mark('a')),
    file('Y.forma', 'y', null, '2026-11-01T00:00:00Z'),
    file('M.forma', 'm', null, ''),
    file('L.forma', 'l', null, ''),
  ];
  assert.equal(shape(files), 'A B Y Z L M', 'ranked, then oldest first, then the ones with no date by name');
  // Same rank: older first, then path.
  assert.equal(shape([file('B.forma', 'b', mark('k'), '2026-12-02T00:00:00Z'), file('A.forma', 'a', mark('k'), '2026-12-01T00:00:00Z')]), 'A B');
  assert.equal(shape([file('B.forma', 'b', mark('k')), file('A.forma', 'a', mark('k'))]), 'A B', 'same rank, same time: by path');
  // Subpages by the root id of the upper page; in their own order; any depth.
  assert.equal(shape([
    file('P.forma', 'p', mark('a')), file('Q.forma', 'q', mark('b')),
    file('C2.forma', 'c2', mark('b', 'p')), file('C1.forma', 'c1', mark('a', 'p')), file('G.forma', 'g', mark('a', 'c1')),
  ]), 'P (C1 (G) C2) Q');
  // Only the same folder: the upper page in another folder, or gone, is no upper page; the field stays.
  const other = [file('A/P.forma', 'p', mark('a')), file('B/C.forma', 'c', mark('a', 'p')), file('B/D.forma', 'd', mark('b', 'gone'))];
  assert.equal(shape(other, 'B'), 'C D');
  assert.equal(shape(other, 'A'), 'P');
  assert.equal(other[1].tree?.parent, 'p');
  // A page is not its own upper page.
  assert.equal(shape([file('A.forma', 'a', mark('a', 'a'))]), 'A');
  // A circle is cut at the smallest id: b is lower than c, so b is at the top and c hangs under it.
  assert.equal(shape([file('B.forma', 'b', mark('a', 'c')), file('C.forma', 'c', mark('a', 'b'))]), 'B (C)');
  assert.equal(shape([file('X.forma', 'x', mark('a', 'z')), file('Y.forma', 'y', mark('a', 'x')), file('Z.forma', 'z', mark('a', 'y')), file('W.forma', 'w', mark('b'))]), 'X (Y (Z)) W', 'a circle of three');
  // A page under a circle is not lost.
  assert.equal(shape([file('B.forma', 'b', mark('a', 'c')), file('C.forma', 'c', mark('a', 'b')), file('D.forma', 'd', mark('a', 'c'))]), 'B (C (D))');
  // Two files with the id of the upper page (a copy): the first in order is it.
  assert.equal(shape([file('P1.forma', 'p', mark('a')), file('P2.forma', 'p', mark('b')), file('C.forma', 'c', mark('a', 'p'))]), 'P1 (C) P2');
  // An .xmind is listed at the end of the top, never an upper page, never a subpage.
  assert.equal(shape([file('X.xmind', '', mark('a'), '', 'xmind'), file('A.forma', 'a', mark('z')), file('C.forma', 'c', mark('a', 'a'))]), 'A (C) X');
  // Not listed: conflict copies, the search copies, Markdown, files of other folders.
  assert.equal(shape([file('A.forma', 'a'), file('A.sync-conflict-20261215-131200-ABC1234.forma', 'a'), file('N.md', 'n'), file('d/B.forma', 'b')]), 'A');
  // A mind map is a page of the list like any other.
  assert.equal(shape([file('Map.forma', 'm', mark('a'), '', 'map'), file('Sub.forma', 's', mark('a', 'm'))]), 'Map (Sub)');
  console.log('ok - order and nesting');
}

// The list with folders, what is folded away.
{
  const files = [
    file('P.forma', 'p', mark('a')), file('C.forma', 'c', mark('a', 'p')), file('G.forma', 'g', mark('a', 'c')), file('Q.forma', 'q', mark('b')),
    file('Areas/RA.forma', 'ra', mark('a')), file('Areas/Sub/Deep.forma', 'deep'),
  ];
  const folders = ['Areas', 'Areas/Sub', 'Empty', 'Forma search copies', 'Forma search copies/Areas', '.obsidian', 'Areas/.hidden'];
  const rows = listRows(files, folders, '');
  const text = (rs: typeof rows): string => rs.map((r) => `${' '.repeat(r.depth)}${r.kind === 'folder' ? '[' + r.name + ']' : r.name}${r.hasKids ? '+' : ''}`).join('|');
  assert.equal(text(rows), 'P+| C+|  G|Q|[Areas]+| RA| [Sub]+|  Deep|[Empty]', 'pages with subpages, then folders by name with what is in them; no search copies, no hidden folders');
  assert.deepEqual(rows.map((r) => r.parentKey), [null, 'p:p', 'p:c', null, null, 'f:Areas', 'f:Areas', 'f:Areas/Sub', null]);
  assert.deepEqual(rows.map((r) => r.key).slice(0, 5), ['p:p', 'p:c', 'p:g', 'p:q', 'f:Areas']);
  // Folders start folded, pages unfolded.
  assert.equal(text(visibleRows(rows, NO_FOLD)), 'P+| C+|  G|Q|[Areas]+|[Empty]');
  const f1 = toggled(NO_FOLD, rows[4]);
  assert.equal(text(visibleRows(rows, f1)), 'P+| C+|  G|Q|[Areas]+| RA| [Sub]+|[Empty]');
  assert.equal(text(visibleRows(rows, toggled(f1, rows[4]))), 'P+| C+|  G|Q|[Areas]+|[Empty]', 'folded again');
  const f2 = toggled(NO_FOLD, rows[0]);
  assert.deepEqual(f2, { closed: ['p:p'], open: [] });
  assert.equal(text(visibleRows(rows, f2)), 'P+|Q|[Areas]+|[Empty]', 'a folded page hides its subpages and theirs');
  assert.equal(text(visibleRows(rows, toggled(NO_FOLD, rows[1]))), 'P+| C+|Q|[Areas]+|[Empty]', 'a subpage folded alone');
  assert.deepEqual(toggled(f2, rows[0]), { closed: [], open: [] });
  assert.equal(toggled(NO_FOLD, rows[2]), NO_FOLD, 'a line with nothing below it: nothing to fold');
  assert.equal(isOpen(NO_FOLD, rows[2]), false);
  assert.equal(isOpen(NO_FOLD, rows[0]), true);
  assert.equal(isOpen(NO_FOLD, rows[4]), false);
  // Reveal the page being shown: everything above it opens.
  const shown = revealed(rows, f2, 'Areas/Sub/Deep.forma');
  assert.deepEqual(shown, { closed: ['p:p'], open: ['f:Areas/Sub', 'f:Areas'] });
  assert.equal(text(visibleRows(rows, shown)).includes('Deep'), true);
  const buried = revealed(rows, { closed: ['p:p', 'p:c'], open: [] }, 'G.forma');
  assert.deepEqual(buried, { closed: [], open: [] }, 'a page folded above it is unfolded');
  assert.equal(revealed(rows, NO_FOLD, 'Nowhere.forma'), NO_FOLD, 'a page that is not there: unchanged');
  assert.deepEqual(allFolded(rows), { closed: ['p:p', 'p:c'], open: [] });
  assert.equal(text(visibleRows(rows, allFolded(rows))), 'P+|Q|[Areas]+|[Empty]');
  assert.deepEqual(pagesUnfolded({ closed: ['p:p'], open: ['f:Areas'] }), { closed: [], open: ['f:Areas'] });
  // Two files with the same central Node id (a copy) are two lines, folded apart.
  const copies = [file('P1.forma', 'p', mark('a')), file('P2.forma', 'p', mark('b')), file('C.forma', 'c', mark('a', 'p')), file('D.forma', 'd')];
  const dup = listRows(copies, [], '');
  assert.deepEqual(dup.map((r) => r.key), ['p:P1.forma', 'p:c', 'p:P2.forma', 'p:d'], 'a shared id: kept by path; the others by id');
  assert.equal(text(visibleRows(dup, toggled(NO_FOLD, dup[2]))).includes('C'), true, 'folding the copy that has no subpage changes nothing');
  assert.equal(toggled(NO_FOLD, dup[0]).closed[0], 'p:P1.forma');
  // The list of a deeper folder: its own pages at depth 0.
  assert.equal(text(listRows(files, folders, 'Areas')), 'RA|[Sub]+| Deep');
  const state: Fold = { closed: [], open: [] };
  assert.equal(state.closed.length + state.open.length, 0);
  console.log('ok - the list, folded and unfolded');
}

// Moving: the files to write.
{
  const base = (): PageFile[] => [
    file('A.forma', 'a', mark('c')), file('B.forma', 'b', mark('g')), file('C.forma', 'c', mark('k')), file('D.forma', 'd', mark('p')),
  ];
  const tree = (files: PageFile[]): ReturnType<typeof treeOfFolder> => treeOfFolder(files, '');
  // One page moved between others: that page only.
  let w = moveTo(tree(base()), 'D.forma', null, 'B.forma');
  assert.deepEqual(w, [{ path: 'D.forma', mark: { rank: rankBetween('c', 'g') } }]);
  assert.equal(shape(applied(base(), w)), 'A D B C');
  w = moveTo(tree(base()), 'A.forma', null, null);
  assert.equal(w?.length, 1, 'to the end');
  assert.equal(shape(applied(base(), w)), 'B C D A');
  w = moveTo(tree(base()), 'D.forma', null, 'A.forma');
  assert.equal(w?.length, 1, 'to the start');
  assert.equal(shape(applied(base(), w)), 'D A B C');
  assert.deepEqual(moveTo(tree(base()), 'B.forma', null, 'C.forma'), [], 'where it is: nothing');
  assert.deepEqual(moveTo(tree(base()), 'D.forma', null, null), []);
  assert.deepEqual(moveTo(tree(base()), 'B.forma', null, 'B.forma'), [], 'dropped on itself: nothing');
  // A foreign rank next to the page being moved does not stop the move.
  const odd = [file('A.forma', 'a', treeOf({ id: 'x', [TREE_KEY]: { rank: 'A1' } })), file('B.forma', 'b', mark('g')), file('C.forma', 'c', mark('k'))];
  assert.equal(shape(applied(odd, moveUp(treeOfFolder(odd, ''), 'C.forma'))), 'C B A', 'A has no usable rank: it is last, and the move still works');
  // Up and down swap with the neighbour; the first cannot go up.
  assert.equal(shape(applied(base(), moveUp(tree(base()), 'C.forma'))), 'A C B D');
  assert.equal(shape(applied(base(), moveDown(tree(base()), 'B.forma'))), 'A C B D');
  assert.equal(shape(applied(base(), moveDown(tree(base()), 'A.forma'))), 'B A C D');
  assert.equal(shape(applied(base(), moveDown(tree(base()), 'C.forma'))), 'A B D C');
  assert.equal(moveUp(tree(base()), 'A.forma'), null);
  assert.equal(moveDown(tree(base()), 'D.forma'), null);
  assert.equal(moveUp(tree(base()), 'Nope.forma'), null);
  assert.equal(moveUp(tree(base()), 'C.forma')?.length, 1, 'one file written');
  // Pages never placed get ranks when one is moved (the order they were shown in is kept).
  const loose = (): PageFile[] => [file('A.forma', 'a', null, '2026-01-01T00:00:00Z'), file('B.forma', 'b', null, '2026-01-02T00:00:00Z'), file('C.forma', 'c', null, '2026-01-03T00:00:00Z')];
  w = moveUp(tree(loose()), 'C.forma');
  assert.equal(w?.length, 3, 'every page of the level gets a rank');
  assert.equal(shape(applied(loose(), w)), 'A C B');
  // Make subpage: last subpage of the page above; none above: not possible; the page below it on its level stay.
  w = makeSubpage(tree(base()), 'B.forma');
  assert.deepEqual(w, [{ path: 'B.forma', mark: { parent: 'a', rank: w![0].mark!.rank } }], 'one file written');
  assert.equal(shape(applied(base(), w)), 'A (B) C D');
  assert.equal(makeSubpage(tree(base()), 'A.forma'), null);
  assert.equal(makeSubpage(tree(base()), 'Nope.forma'), null);
  const nested = applied(base(), makeSubpage(tree(base()), 'B.forma'));
  assert.equal(shape(nested), 'A (B) C D');
  assert.equal(shape(applied(nested, makeSubpage(tree(nested), 'C.forma'))), 'A (B C) D', 'the page above it on its level is A, so it goes last under A');
  // A page with its subpages goes together.
  const twoLevels = applied(nested, makeSubpage(tree(nested), 'C.forma'));
  assert.equal(shape(applied(twoLevels, makeSubpage(tree(twoLevels), 'D.forma'))), 'A (B C D)');
  const under = applied(twoLevels, moveTo(tree(twoLevels), 'A.forma', null, null));
  assert.equal(shape(under), 'D A (B C)', 'A moved to the end takes B and C along');
  // Not under itself or under its own subpage; not an .xmind; not into another folder.
  assert.equal(moveTo(tree(twoLevels), 'A.forma', 'A.forma', null), null);
  assert.equal(moveTo(tree(twoLevels), 'A.forma', 'B.forma', null), null);
  assert.equal(moveTo(tree(twoLevels), 'B.forma', 'Nope.forma', null), null);
  assert.equal(moveTo(tree(twoLevels), 'B.forma', null, 'Nope.forma'), null);
  const withX = [...base(), file('X.xmind', '', null, '', 'xmind')];
  assert.equal(moveTo(tree(withX), 'X.xmind', null, 'A.forma'), null);
  assert.equal(moveTo(tree(withX), 'A.forma', 'X.xmind', null), null);
  assert.equal(moveUp(tree(withX), 'X.xmind'), null);
  // Promote: stays where it is in the list; the pages after it on its old level become its subpages.
  const family = [file('P.forma', 'p', mark('a')), file('C1.forma', 'c1', mark('a', 'p')), file('C2.forma', 'c2', mark('b', 'p')), file('C3.forma', 'c3', mark('c', 'p')), file('Q.forma', 'q', mark('b'))];
  assert.equal(shape(family), 'P (C1 C2 C3) Q');
  w = promote(tree(family), 'C2.forma');
  assert.equal(shape(applied(family, w)), 'P (C1) C2 (C3) Q', 'C3 now hangs under C2');
  assert.deepEqual(w?.map((x) => x.path).sort(), ['C2.forma', 'C3.forma'], 'only the two files that changed are written');
  assert.equal(shape(applied(family, promote(tree(family), 'C3.forma'))), 'P (C1 C2) C3 Q', 'the last: nothing follows it');
  assert.equal(promote(tree(family), 'C3.forma')?.length, 1);
  assert.equal(shape(applied(family, promote(tree(family), 'C1.forma'))), 'P C1 (C2 C3) Q', 'the first: its brothers go under it');
  assert.equal(promote(tree(family), 'P.forma'), null, 'at the top: nothing to do');
  const deep = applied(family, promote(tree(family), 'C2.forma'));
  assert.equal(shape(applied(deep, promote(tree(deep), 'C3.forma'))), 'P (C1) C2 C3 Q', 'again, one level more');
  // A page that has its own subpages keeps them, the later brothers come after them.
  const mixed = [file('P.forma', 'p', mark('a')), file('C1.forma', 'c1', mark('a', 'p')), file('G.forma', 'g', mark('a', 'c1')), file('C2.forma', 'c2', mark('b', 'p'))];
  assert.equal(shape(applied(mixed, promote(tree(mixed), 'C1.forma'))), 'P C1 (G C2)');
  // New page: right after a page, on its level; last at the top.
  const fresh = file('New.forma', 'n', null, '2026-12-19T00:00:00Z');
  w = insertAfter(tree(family), fresh, 'C1.forma');
  assert.equal(w?.find((x) => x.path === 'New.forma')?.mark?.parent, 'p', 'on the level of the page it follows');
  assert.equal(shape([...applied(family, w), { ...fresh, tree: w!.find((x) => x.path === 'New.forma')!.mark }]), 'P (C1 New C2 C3) Q');
  w = insertAfter(tree(family), fresh, null);
  assert.equal(shape([...applied(family, w), { ...fresh, tree: w!.find((x) => x.path === 'New.forma')!.mark }]), 'P (C1 C2 C3) Q New');
  assert.equal(insertAfter(tree(family), file('d/New.forma', 'n'), null), null, 'another folder');
  assert.equal(insertAfter(tree(family), file('P.forma', 'n'), null), null, 'a file that is listed already');
  assert.equal(insertAfter(tree(family), fresh, 'Nope.forma'), null);
  // Delete: the subpages take its place one level up.
  w = removePage(tree(family), 'P.forma');
  assert.equal(shape(applied(family.filter((f) => f.path !== 'P.forma'), w)), 'C1 C2 C3 Q');
  assert.ok(!w!.some((x) => x.path === 'P.forma'), 'the page that goes is not written');
  w = removePage(tree(family), 'C2.forma');
  assert.deepEqual(w, [], 'a page with no subpages: nothing to write');
  const gp = [file('P.forma', 'p', mark('a')), file('C.forma', 'c', mark('a', 'p')), file('G1.forma', 'g1', mark('a', 'c')), file('G2.forma', 'g2', mark('b', 'c')), file('C2.forma', 'c2', mark('b', 'p'))];
  assert.equal(shape(applied(gp.filter((f) => f.path !== 'C.forma'), removePage(tree(gp), 'C.forma'))), 'P (G1 G2 C2)', 'in the place the deleted page had');
  assert.equal(removePage(tree(gp), 'Nope.forma'), null);
  // The pages to take along with a page.
  assert.deepEqual(pageWithSubpages(tree(gp), 'C.forma'), ['C.forma', 'G1.forma', 'G2.forma']);
  console.log('ok - moving pages: what to write');
}

// Fuzz: any sequence of moves gives the order a plain list of lists gives, and each move writes few files.
{
  type L = { id: string; kids: L[] };
  let seed = 11;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const ids = Array.from({ length: 9 }, (_, i) => String.fromCharCode(97 + i));
  let files = ids.map((id) => file(`${id.toUpperCase()}.forma`, id, null, `2026-01-0${ids.indexOf(id) + 1}T00:00:00Z`));
  const model: L = { id: '', kids: ids.map((id) => ({ id, kids: [] })) };
  const find = (n: L, id: string, up: L | null = null): { n: L; up: L | null } | null => {
    if (n.id === id) return { n, up };
    for (const k of n.kids) { const f = find(k, id, n); if (f) return f; }
    return null;
  };
  const text = (n: L): string => n.kids.map((k) => (k.kids.length ? `${k.id.toUpperCase()} (${text(k)})` : k.id.toUpperCase())).join(' ');
  let worst = 0;
  for (let step = 0; step < 300; step++) {
    const t = treeOfFolder(files, '');
    const who = ids[rand(ids.length)];
    const f = find(model, who)!;
    const action = rand(5);
    let w: TreeWrite[] | null = null;
    const path = `${who.toUpperCase()}.forma`;
    if (action === 0) {
      const to = rand(ids.length + 1);
      const parent = to === ids.length ? null : ids[to];
      const level = (parent === null ? model : find(model, parent)!.n).kids.filter((k) => k.id !== who);
      const at = rand(level.length + 1);
      const before = at === level.length ? null : level[at].id;
      w = moveTo(t, path, parent === null ? null : `${parent.toUpperCase()}.forma`, before === null ? null : `${before.toUpperCase()}.forma`);
      if (w) {
        f.up!.kids = f.up!.kids.filter((k) => k !== f.n);
        const into = parent === null ? model : find(model, parent)!.n;
        into.kids.splice(before === null ? into.kids.length : into.kids.findIndex((k) => k.id === before), 0, f.n);
      }
    } else if (action === 1) {
      w = moveUp(t, path);
      const i = f.up!.kids.indexOf(f.n);
      if (i > 0) { f.up!.kids.splice(i - 1, 2, f.up!.kids[i], f.up!.kids[i - 1]); } else assert.equal(w, null);
    } else if (action === 2) {
      w = makeSubpage(t, path);
      const i = f.up!.kids.indexOf(f.n);
      if (i > 0) { const above = f.up!.kids[i - 1]; f.up!.kids.splice(i, 1); above.kids.push(f.n); } else assert.equal(w, null);
    } else if (action === 3) {
      w = promote(t, path);
      if (f.up!.id !== '') {
        const up = f.up!;
        const i = up.kids.indexOf(f.n);
        const later = up.kids.splice(i + 1);
        up.kids.splice(i, 1);
        const g = find(model, up.id)!.up!;
        g.kids.splice(g.kids.indexOf(up) + 1, 0, f.n);
        f.n.kids.push(...later);
      } else assert.equal(w, null);
    } else {
      w = moveDown(t, path);
      const i = f.up!.kids.indexOf(f.n);
      if (i < f.up!.kids.length - 1) { f.up!.kids.splice(i, 2, f.up!.kids[i + 1], f.up!.kids[i]); } else assert.equal(w, null);
    }
    if (w === null) continue;
    worst = Math.max(worst, w.length);
    files = applied(files, w);
    assert.equal(shape(files), text(model), `step ${step}: the order is what the plain list gives`);
    // Every written mark is in order and valid.
    for (const x of w) assert.ok(x.mark && x.mark.rank !== '' && !x.mark.rank.endsWith('0'));
  }
  assert.ok(worst >= 1);
  console.log('ok - fuzz: any moves give the order a plain list gives');
}

// The index gives the page list its files.
const tests: Promise<void>[] = [];
tests.push((async () => {
  const withMark = (bytes: Uint8Array, m: TreeMark, id?: string): Uint8Array => {
    const doc = readMap(bytes);
    doc.sheets[0].rootTopic[TREE_KEY] = m;
    if (id) doc.sheets[0].rootTopic.id = id;
    return writeMap(doc, 'forma');
  };
  const store = new Map<string, { bytes: Uint8Array; mtime: number }>([
    ['Notes/Page.forma', { bytes: withMark(newFormaPage(new Date('2026-12-18T21:15:00Z')), { rank: 'k' }, 'pg'), mtime: 1 }],
    ['Notes/Sub.forma', { bytes: withMark(newFormaPage(new Date('2026-12-19T08:00:00Z')), { parent: 'pg', rank: 'a' }, 'sb'), mtime: 1 }],
    ['Notes/Map.forma', { bytes: newForma(), mtime: 1 }],
    ['Notes/Old.xmind', { bytes: newForma(), mtime: 1 }],
    ['Notes/Broken.forma', { bytes: new Uint8Array([1, 2, 3]), mtime: 1 }],
  ]);
  const index = new FormaIndex({
    files: () => [...store].map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })),
    read: async (path) => store.get(path)!.bytes,
  });
  assert.deepEqual(index.pageFilesNow().map((f) => [f.path, f.kind]), [['Notes/Page.forma', 'map'], ['Notes/Sub.forma', 'map'], ['Notes/Map.forma', 'map'], ['Notes/Old.xmind', 'xmind'], ['Notes/Broken.forma', 'map']], 'nothing read yet: names only');
  const all = await index.pageFiles();
  const by = (p: string): PageFile => all.find((f) => f.path === p)!;
  assert.deepEqual(by('Notes/Page.forma'), { path: 'Notes/Page.forma', id: 'pg', kind: 'page', created: '2026-12-18T21:15:00.000Z', tree: { rank: 'k' } });
  assert.deepEqual(by('Notes/Sub.forma').tree, { parent: 'pg', rank: 'a' });
  assert.equal(by('Notes/Map.forma').kind, 'map');
  assert.equal(by('Notes/Map.forma').tree, null);
  assert.equal(by('Notes/Old.xmind').kind, 'xmind');
  assert.equal(by('Notes/Broken.forma').id, '', 'a file that cannot be read is listed by its name');
  assert.equal((await index.pageInfo('Notes/Sub.forma'))?.id, 'sb');
  assert.equal(await index.pageInfo('Notes/Broken.forma'), null);
  assert.equal(await index.pageInfo('Notes/Gone.forma'), null);
  assert.equal(shape(all, 'Notes'), 'Page (Sub) Broken Map Old', 'the page list of the folder: the page with its subpage, then those with no date by name, the .xmind last');
  // A file written again is read again.
  const bytes = withMark(newFormaPage(new Date('2026-12-18T21:15:00Z')), { parent: 'sb', rank: 'a' }, 'pg');
  store.set('Notes/Page.forma', { bytes, mtime: 2 });
  assert.deepEqual((await index.pageInfo('Notes/Page.forma'))?.tree, { parent: 'sb', rank: 'a' });
  console.log('ok - the index reads what the page list needs');
})());

void Promise.all(tests).catch((e) => { console.error(e); process.exitCode = 1; });
