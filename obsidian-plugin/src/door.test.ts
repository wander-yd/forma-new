// Doors: a Node that stands for another Forma file (src/door.ts, space/doormark.ts, mapview/doors.ts; design
// docs/design/map-levels.md, LV2). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from './xmind';
import { findTopic } from './xmind';
import {
  DOOR_KEY, canBeDoor, clearDoor, doorLink, doorOf, doorTitle, doorsIn, fileLabel, followTitle, followedTitle, landingOf, lookOf, peekOf, peekText, setDoor, wayUp,
} from './door';
import { DOOR_MARK, NOTE_MARK, layoutTree } from './layout';
import { doorLabel, doorRect, onDoor, onDoorTouch } from './space/doormark';
import { markRect } from './space/notemark';
import { FormaIndex } from './note/linkindex';
import { newForma, readMap, writeMap } from './forma';
import { Doors, DoorsDeps } from './mapview/doors';
import { DoorFiles } from './store/doorfiles';
import type { BranchItem } from './branchpick';

// What a door keeps, and nothing else counts as one.
{
  const t: RawTopic = { id: 'ra', title: 'RA' };
  assert.equal(doorOf(t), null, 'a plain Node');
  setDoor(t, { file: 'Areas/RA.forma', id: 'raRoot' });
  assert.deepEqual(t[DOOR_KEY], { file: 'Areas/RA.forma', id: 'raRoot' });
  assert.deepEqual(doorOf(t), { file: 'Areas/RA.forma', id: 'raRoot' });
  setDoor(t, { file: 'Areas/RA.forma', id: 'raRoot', seen: 'RA' });
  assert.deepEqual(doorOf(t), { file: 'Areas/RA.forma', id: 'raRoot', seen: 'RA' });
  clearDoor(t);
  assert.equal(doorOf(t), null);
  assert.equal(t.title, 'RA', 'its title stays');
  for (const bad of [null, 'x', 3, {}, { file: '', id: 'a' }, { file: 'a.forma' }, { file: 'a.forma', id: 7 }]) {
    assert.equal(doorOf({ id: 'x', title: '', [DOOR_KEY]: bad }), null, `not a door: ${JSON.stringify(bad)}`);
  }
}
console.log('ok - what a door keeps');

// Where a door lands in a page with the trial setting on: not on the title.
{
  const page = (detached: RawTopic[], attachedNodes: RawTopic[] = []): RawTopic => ({
    id: 'p', title: 'RA', formaPage: { created: '' }, children: { attached: attachedNodes, detached },
  });
  const at = (id: string, y: number, more: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, position: { x: 0, y }, ...more });
  const tree = { children: { attached: [{ id: 'kid', title: 'kid' }] } };
  assert.equal(landingOf({ id: 'm', title: 'Map', children: { attached: [{ id: 'a', title: 'a' }] } }), null, 'a mind map: its central Node');
  assert.equal(landingOf(page([])), null, 'an empty page: the title');
  assert.equal(landingOf(page([at('lone', 100), at('map', 300, tree)])), 'map', 'the first mind map');
  assert.equal(landingOf(page([at('low', 300), at('high', 100)])), 'high', 'else the first Node in reading order');
  assert.equal(landingOf(page([at('frame', 50, { formaFrame: { width: 100, height: 100 } }), at('lone', 100)])), 'lone', 'never a frame');
  const folded = at('box', 0, { formaFrame: { width: 600, height: 400, folded: ['inside'] } });
  assert.equal(landingOf(page([folded, at('inside', 100, tree), at('seen', 900)])), 'seen', 'nothing in a folded Boundary: a door must not open it');
}
console.log('ok - where a door lands in a page');

// The doors of a sheet, attached and floating, in drawing order; the central Node is never one.
const academic = (): RawTopic => ({
  id: 'root', title: 'Academic',
  children: {
    attached: [
      { id: 'ra', title: 'RA', [DOOR_KEY]: { file: 'RA.forma', id: 'raRoot' } },
      { id: 'pub', title: 'Publication', children: { attached: [{ id: 'p1', title: 'Paper 1' }] } },
    ],
    detached: [{ id: 'f', title: 'Teaching', position: { x: 300, y: 0 }, [DOOR_KEY]: { file: 'Teach.forma', id: 'tRoot' } }],
  },
});
{
  assert.deepEqual(doorsIn(academic()).map((d) => [d.id, d.door.file]), [['ra', 'RA.forma'], ['f', 'Teach.forma']]);
  const root = academic();
  assert.equal(canBeDoor(root, 'root'), false, 'the central Node stands for this file');
  assert.equal(canBeDoor(root, 'ra'), false, 'already a door');
  assert.equal(canBeDoor(root, 'p1'), true);
  assert.equal(canBeDoor(root, 'nope'), false);
}
console.log('ok - the doors of a sheet');

// A title that is one link to a whole file (what makes a new Node a door): anything around the link, a heading or a
// link inside this file makes it a plain link.
{
  assert.deepEqual(doorLink('[[RA]]'), { file: 'RA', id: null, text: null });
  assert.deepEqual(doorLink(' [[Areas/RA.forma]] '), { file: 'Areas/RA.forma', id: null, text: null });
  assert.deepEqual(doorLink('[[RA.forma#^raRoot|My RA]]'), { file: 'RA.forma', id: 'raRoot', text: 'My RA' });
  for (const t of ['RA', '', 'Ask [[RA]] on Friday', '[[RA]] [[Teach]]', '[[RA]]\nmore', '![[RA.forma]]', '[[#^p1|Paper 1]]', '[[RA#Plan]]', '[RA](RA.forma)']) {
    assert.equal(doorLink(t), null, `no door: ${t}`);
  }
}
console.log('ok - a title that is one link to a file');

// What the hover shows: the file's title and its first two levels.
const raFile = (): RawTopic => ({
  id: 'raRoot', title: 'RA',
  children: {
    attached: [
      { id: 'j', title: 'Dr J', children: { attached: [{ id: 'j1', title: 'Paper' }, { id: 'j2', title: '**Grant**' }] } },
      { id: 'y', title: 'Dr Y' },
    ],
    detached: [{ id: 'n', title: 'Idea', position: { x: 0, y: 200 } }],
  },
});
{
  const peek = peekOf(raFile());
  assert.equal(peek.id, 'raRoot');
  assert.equal(peek.title, 'RA');
  assert.deepEqual(peek.items, [{ title: 'Dr J', kids: ['Paper', 'Grant'] }, { title: 'Dr Y', kids: [] }, { title: 'Idea', kids: [] }]);
  assert.equal(peekText(peek, 'RA.forma'), 'RA\n├ Dr J\n│  ├ Paper\n│  └ Grant\n├ Dr Y\n└ Idea');
  const untitled = peekOf({ id: 'u', title: 'Central Node' });
  assert.equal(untitled.title, '', 'an untitled file: its name stands in');
  assert.equal(doorTitle(untitled, 'Areas/Lab notes.forma'), 'Lab notes');
  assert.equal(peekText(untitled, 'Lab.forma'), 'Lab\n(empty)');
  const many = peekOf({ id: 'm', title: 'Many', children: { attached: Array.from({ length: 30 }, (_, i) => ({ id: `k${i}`, title: `K${i}` })) } });
  const lines = peekText(many, 'Many.forma').split('\n');
  assert.equal(lines.length, 14, 'a long file is cut');
  assert.equal(lines[13], '…');
  assert.equal(fileLabel('A/B/C.forma'), 'C');
  assert.equal(fileLabel('Plain'), 'Plain');
}
console.log('ok - what a door shows of its file');

// How a door looks: not read yet, read, lost.
{
  assert.deepEqual(lookOf('RA.forma', undefined), { count: null, lost: false, tip: 'Open RA' });
  assert.deepEqual(lookOf('RA.forma', null), { count: null, lost: true, tip: 'Cannot find RA' });
  const read = lookOf('RA.forma', peekOf(raFile()));
  assert.equal(read.count, 3);
  assert.equal(read.lost, false);
  assert.ok(read.tip.startsWith('RA\n├ Dr J'));
  assert.equal(doorLabel(3, false), '↘3');
  assert.equal(doorLabel(null, false), '↘');
  assert.equal(doorLabel(null, true), '↘?');
  assert.equal(doorLabel(250, false), '↘99+');
}
console.log('ok - how a door looks');

// The door's title follows its file's title when that changes; a title typed on the door stays until then.
{
  const t: RawTopic = { id: 'ra', title: 'RA', [DOOR_KEY]: { file: 'RA.forma', id: 'raRoot' } };
  assert.equal(followedTitle(t, 'RA'), '', 'the same words: it only remembers that it saw them');
  assert.equal(followTitle(t, 'RA'), true);
  assert.equal(doorOf(t)?.seen, 'RA');
  assert.equal(followTitle(t, 'RA'), false, 'nothing new');
  t.title = 'Research assistants';
  assert.equal(followTitle(t, 'RA'), false, 'typed on the door: it stays');
  assert.equal(t.title, 'Research assistants');
  assert.equal(followTitle(t, 'RA work'), true, 'the file was renamed: the door follows');
  assert.equal(t.title, 'RA work');
  assert.equal(doorOf(t)?.seen, 'RA work');
  assert.equal(followTitle({ id: 'p', title: 'x' }, 'y'), false, 'not a door');
  assert.equal(followTitle(t, ''), false, 'no title to take');
}
// A door that last saw the words as they used to be worked out: the file did not change, so nothing is taken over.
{
  const peek = peekOf({ id: 'home', title: 'Home ![[logo.png]]' });
  assert.equal(peek.title, 'Home');
  const typed: RawTopic = { id: 't', title: 'My home', [DOOR_KEY]: { file: 'B.forma', id: 'home', seen: peek.was } };
  assert.equal(followTitle(typed, peek.title, peek.was), true, 'it remembers the new words');
  assert.equal(typed.title, 'My home', 'a title typed on the door stays');
  assert.equal(doorOf(typed)?.seen, 'Home');
  const followed: RawTopic = { id: 'f', title: peek.was, [DOOR_KEY]: { file: 'B.forma', id: 'home', seen: peek.was } };
  followTitle(followed, peek.title, peek.was);
  assert.equal(followed.title, 'Home', 'a title that was the file\'s gets the clean words');
}
console.log('ok - the door\'s title follows its file');

// The layout leaves room for the mark after the words (and after a note's page icon); the editor and the mark agree.
{
  const seen: (number | undefined)[] = [];
  const m = (t: string, _d: number, cw?: number): { w: number; h: number } => { seen.push(cw); return { w: cw ?? 20 + t.length * 8, h: 30 }; };
  const door = { [DOOR_KEY]: { file: 'RA.forma', id: 'r' } };
  const map: RawTopic = {
    id: 'r', title: 'Root',
    children: {
      attached: [
        { id: 'a', title: 'Same', ...door },
        { id: 'b', title: 'Same' },
        { id: 'c', title: 'Same', notes: { plain: { content: 'more' } }, ...door },
        { id: 'd', title: 'Fixed', customWidth: 200, ...door },
      ],
    },
  };
  const bs = layoutTree(map, m, () => ({ w: 100, h: 40, lines: [''] }));
  const get = (id: string) => bs.find((b) => b.id === id)!;
  assert.equal(get('a').doorMark, true);
  assert.equal(get('a').w, get('b').w + DOOR_MARK.reserve, 'wider by the mark');
  assert.equal(get('b').doorMark, undefined);
  assert.equal(get('c').w, get('b').w + DOOR_MARK.reserve + NOTE_MARK.reserve, 'a door with a note: room for both');
  assert.equal(get('c').noteMark, true);
  assert.equal(get('d').w, 200, 'a set width holds');
  assert.ok(seen.includes(200 - DOOR_MARK.reserve), 'its words wrap that much earlier');
  // The mark sits at the very end, the page icon before it, and neither on the other.
  const c = get('c');
  const door1 = doorRect(c)!, page = markRect(c)!;
  assert.ok(page.x + page.w <= door1.x - DOOR_MARK.gap + 0.01, 'the page icon is left of the mark');
  assert.equal(doorRect(get('b')), null);
  assert.ok(onDoor(c, door1.x + 2, door1.y + 2));
  assert.equal(onDoor(c, page.x + 2, page.y + 2), false, 'the page icon is not the mark');
  // A finger: a 44 px area, which never reaches back over the page icon or the words.
  assert.ok(onDoorTouch(c, door1.x + door1.w + 6, door1.y + door1.h + 12, 1), "44 px around the pill");
  assert.equal(onDoorTouch(c, page.x + page.w / 2, page.y + page.h / 2, 1), false);
}
console.log('ok - room for the mark');

// The way up: the files with a door to this one, through the doors this tab came down by where there are several.
{
  // Life → Academic → RA; Work also has a door to RA.
  const doorsTo: Record<string, { path: string; door: string }[]> = {
    'RA.forma': [{ path: 'Academic.forma', door: 'ra' }, { path: 'Work.forma', door: 'w-ra' }],
    'Academic.forma': [{ path: 'Life.forma', door: 'acad' }],
    'Life.forma': [],
    'Work.forma': [],
  };
  const parents = (p: string) => doorsTo[p] ?? [];
  const rootOf = () => null;
  const one = wayUp('Academic.forma', null, parents, rootOf);
  assert.deepEqual(one, { way: [{ path: 'Life.forma', door: 'acad' }], choices: [] }, 'one door to it: that file');
  const several = wayUp('RA.forma', null, parents, rootOf);
  assert.deepEqual(several.way, [], 'two doors to it and none come by: no way');
  assert.deepEqual(several.choices.map((c) => c.path), ['Academic.forma', 'Work.forma'], 'they are offered instead');
  const came = wayUp('RA.forma', null, parents, rootOf, [{ path: 'Life.forma', door: 'acad' }, { path: 'Academic.forma', door: 'ra' }]);
  assert.deepEqual(came.way.map((s) => s.path), ['Life.forma', 'Academic.forma'], 'the way this tab came down, the top first');
  // A loop (A has a door to B, B to A) stops.
  const loop = wayUp('A.forma', null, (p) => (p === 'A.forma' ? [{ path: 'B.forma', door: 'b' }] : [{ path: 'A.forma', door: 'a' }]), rootOf);
  assert.deepEqual(loop.way.map((s) => s.path), ['B.forma']);
  // A door to the file itself is no way up.
  assert.deepEqual(wayUp('A.forma', null, () => [{ path: 'A.forma', door: 'x' }], rootOf).way, []);
}
console.log('ok - the way up');

// The index: what a door shows of each file, the file of a central Node, the doors to a file.
const fileOf = (root: RawTopic): Uint8Array => { const doc = readMap(newForma()); doc.sheets[0].rootTopic = root; return writeMap(doc, 'forma'); };
const vault = (): Map<string, { bytes: Uint8Array; mtime: number }> => new Map([
  ['Academic.forma', { bytes: fileOf(academic()), mtime: 1 }],
  ['RA.forma', { bytes: fileOf(raFile()), mtime: 1 }],
  ['Broken.forma', { bytes: new Uint8Array([1, 2, 3]), mtime: 1 }],
]);
const indexOf = (store: Map<string, { bytes: Uint8Array; mtime: number }>): FormaIndex => new FormaIndex({
  files: () => [...store].map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })),
  read: async (path) => store.get(path)!.bytes,
});
const asyncTests: Promise<void>[] = [];
asyncTests.push((async () => {
  const store = vault();
  const index = indexOf(store);
  assert.equal((await index.peekOf('RA.forma'))?.title, 'RA');
  assert.equal(await index.landingIn('RA.forma'), null, 'a mind map has no place to land but its central Node');
  assert.equal(await index.landingIn('Gone.forma'), null);
  assert.equal(await index.peekOf('Broken.forma'), null, 'a file that cannot be read');
  assert.equal(await index.peekOf('Gone.forma'), null);
  assert.deepEqual(index.doorsToNow('RA.forma', 'raRoot'), [], 'nothing read yet: no doors known');
  await index.readAll();
  assert.deepEqual(index.doorsToNow('RA.forma', 'raRoot'), [{ path: 'Academic.forma', door: 'ra' }]);
  // Moved: the door still names the old path, but its central Node's id finds it.
  store.set('Areas/RA.forma', store.get('RA.forma')!);
  store.delete('RA.forma');
  assert.deepEqual(index.doorsToNow('Areas/RA.forma', 'raRoot'), [{ path: 'Academic.forma', door: 'ra' }], 'by the id of its central Node');
  assert.equal(await index.rootFile('raRoot'), 'Areas/RA.forma');
  assert.equal(await index.rootFile('raRoot', 'Areas/RA.forma'), null, 'a file can be left out');
  assert.equal(index.rootNow('Areas/RA.forma'), 'raRoot');
  assert.deepEqual(index.knownFiles().map((f) => [f.path, f.peek?.title ?? null]), [['Academic.forma', 'Academic'], ['Broken.forma', null], ['Areas/RA.forma', 'RA']]);
  // A copy of a file has the same central Node: a door that names a file still there leads only there, and a lost
  // door finds the copy named like its old path, or none when that cannot be told.
  store.set('Areas/RA copy.forma', store.get('Areas/RA.forma')!);
  store.set('RA.forma', store.get('Areas/RA.forma')!);
  assert.deepEqual(index.doorsToNow('Areas/RA copy.forma', 'raRoot'), [], 'the door names RA.forma, which is there: the copy is not it');
  assert.deepEqual(index.doorsToNow('RA.forma', 'raRoot'), [{ path: 'Academic.forma', door: 'ra' }]);
  store.delete('RA.forma');
  assert.equal(await index.rootFile('raRoot', undefined, 'Old/RA.forma'), 'Areas/RA.forma', 'two files: the one with the old name');
  assert.equal(await index.rootFile('raRoot', undefined, 'Old/Other.forma'), null, 'two files, neither named so: none');
  store.delete('Areas/RA copy.forma');
  // A file that is gone has no doors any more.
  store.delete('Academic.forma');
  assert.deepEqual(index.doorsToNow('Areas/RA.forma', 'raRoot'), []);
  console.log('ok - the index knows doors');
})());

// The map's doors (mapview/doors.ts) with a fake app: open in this tab, mend a moved file, the way back up, make and remove.
asyncTests.push((async () => {
  const store = vault();
  const index = indexOf(store);
  const docs = new Map<string, ReturnType<typeof readMap>>();
  const docOf = (path: string) => { if (!docs.has(path)) docs.set(path, readMap(store.get(path)!.bytes)); return docs.get(path)!; };
  let open = 'Academic.forma';
  const log: string[] = [];
  let picker: { items: BranchItem[]; onPick: (i: BranchItem) => void } | null = null;
  let undo = 0, derived = 0;
  let typedIn: string | null = null, reveals = 0;
  const deps: DoorsDeps = {
    doc: () => docOf(open),
    path: () => open,
    index: () => index,
    exists: (p) => store.has(p),
    open: (p, anchor) => { log.push(`open ${p}#${anchor}`); open = p; doors.loaded(p); },
    change: (edit) => { const r = edit(); if (r !== null) undo++; return r !== null; },
    derive: (edit) => { const r = edit(); if (r !== null) derived++; return r !== null; },
    render: () => log.push('render'),
    drawnDoors: () => [],
    notice: (m) => log.push(`notice ${m}`),
    pick: (items, onPick) => { picker = { items, onPick }; },
    files: new DoorFiles({
      files: { readBytes: async (p) => store.get(p)!.bytes, writeBytes: async (p, b) => { store.set(p, { bytes: b, mtime: 2 }); } },
      stores: { open: async () => { throw new Error('no other file is opened here'); }, release: () => {} },
      exists: (p) => store.has(p), known: () => index.knownFiles().map((f) => f.path), notice: (m) => log.push(`notice ${m}`),
    }),
    stores: { open: async () => { throw new Error('no other file is opened here'); }, release: () => {} },
    saves: () => ({ failures: 0, idle: async () => {}, asFile: (sheets) => sheets }), restartUndo: () => {},
    named: (name) => [...store.keys()].find((p) => [name, `${name}.forma`].some((n) => p === n || p.endsWith(`/${n}`))) ?? null,
    typedIn: () => typedIn, revealTyping: () => { reveals++; },
  };
  const doors = new Doors(deps);
  doors.loaded(open);
  await doors.refresh();
  assert.equal(doors.lookMap().get('ra')?.count, 3, 'the door to RA counts its first level');
  assert.equal(doors.lookMap().get('f')?.lost, true, 'Teach.forma is not there');
  assert.equal(doorOf(findTopic(docOf(open).sheets[0].rootTopic, 'ra'))?.seen, 'RA', 'it took its file\'s title');
  assert.equal(undo, 0, 'following a title is no undo step (X4)');
  assert.ok(derived > 0, 'it is a derived edit');
  assert.deepEqual(doors.crumbs(), [], 'Academic is the top');
  // Down through the door, and the way back up is known at once.
  await doors.open('ra');
  assert.equal(open, 'RA.forma');
  assert.equal(log[log.length - 1], 'open RA.forma#raRoot');
  await doors.refresh();
  assert.deepEqual(doors.crumbs().map((c) => c.label), ['Academic']);
  doors.goUp(0);
  assert.equal(open, 'Academic.forma');
  assert.equal(log[log.length - 1], 'open Academic.forma#ra', 'up shows the door it came down by');
  // A lost file: a notice, nothing opens.
  await doors.open('f');
  assert.equal(log[log.length - 1], 'notice Forma: cannot find Teach');
  // A moved file is found by its central Node's id, and the door is mended (one undo step).
  store.set('Areas/RA.forma', store.get('RA.forma')!);
  store.delete('RA.forma');
  const before = undo, derivedBefore = derived;
  await doors.open('ra');
  assert.equal(open, 'Areas/RA.forma');
  assert.equal(doorOf(findTopic(docOf('Academic.forma').sheets[0].rootTopic, 'ra'))?.file, 'Areas/RA.forma');
  assert.equal(undo, before, 'mending a door is no undo step (X4)');
  assert.equal(derived, derivedBefore + 1);
  // Up with nothing come by (another tab, a link): the one file with a door here.
  doors.loaded('Other.forma');
  doors.loaded('Areas/RA.forma');
  await doors.up();
  assert.equal(open, 'Academic.forma');
  // A new, other file at the old path of a door is not its file: lost, nothing opens.
  store.set('Teach.forma', { bytes: fileOf({ id: 'someoneElse', title: 'Teach' }), mtime: 1 });
  const opens = log.filter((l) => l.startsWith('open')).length;
  await doors.open('f');
  assert.equal(log.filter((l) => l.startsWith('open')).length, opens, 'another file at the old path does not open');
  assert.equal(log[log.length - 1], 'notice Forma: cannot find Teach');
  // A click whose file is read while another file is opened does nothing when the read ends.
  const slow = doors.open('ra');
  open = 'Other.forma';
  docs.set('Other.forma', readMap(fileOf({ id: 'o', title: 'Other' })));
  await slow;
  assert.equal(open, 'Other.forma', 'an old click opens nothing');
  open = 'Academic.forma';
  doors.loaded('Academic.forma');
  // Make a door: the list of the other files, then the Node takes the file's title; remove makes it plain again.
  await doors.make('p1');
  assert.ok(picker, 'a list to pick from');
  const p = picker as unknown as { items: BranchItem[]; onPick: (i: BranchItem) => void };
  assert.deepEqual(p.items.map((i) => i.id), ['Areas/RA.forma', 'Teach.forma'], 'readable files but this one');
  p.onPick(p.items[0]);
  await doors.idle();
  const p1 = findTopic(docOf('Academic.forma').sheets[0].rootTopic, 'p1')!;
  assert.deepEqual(doorOf(p1), { file: 'Areas/RA.forma', id: 'raRoot', seen: 'RA' });
  assert.equal(p1.title, 'RA');
  // Find the file… on a door: it leads to the file picked instead.
  picker = null;
  await doors.make('f');
  const q = picker as unknown as { items: BranchItem[]; onPick: (i: BranchItem) => void };
  q.onPick(q.items.find((i) => i.id === 'Teach.forma')!);
  await doors.idle();
  assert.deepEqual(doorOf(findTopic(docOf('Academic.forma').sheets[0].rootTopic, 'f')), { file: 'Teach.forma', id: 'someoneElse', seen: 'Teach' });
  doors.remove('p1');
  assert.equal(doorOf(p1), null);
  assert.equal(p1.title, 'RA');
  // A door drawn with no look yet (pasted, back by an undo) has its file read.
  const fresh = new Doors({ ...deps, drawnDoors: () => ['ra'] });
  fresh.loaded('Academic.forma');
  assert.equal(fresh.lookMap().size, 0);
  await new Promise((r) => setTimeout(r, 0));
  await fresh.refresh();
  assert.equal(fresh.lookMap().get('ra')?.count, 3, 'read when it was drawn');
  console.log('ok - opening, going up, making and removing doors');

  // A new Node typed as one link to a Forma file becomes a door by itself (one undo step, after the one of the typing).
  doors.loaded('Academic.forma');
  store.set('Notes/Diary.md', { bytes: new Uint8Array(), mtime: 1 });
  store.set('Untitled.forma', { bytes: fileOf({ id: 'uRoot', title: '' }), mtime: 1 });
  const root = docOf('Academic.forma').sheets[0].rootTopic;
  let n = 0;
  /** Types [title] in a Node that was called [was]; [more]: what else it has. Returns the Node after it settled. */
  const type = async (title: string, was = 'Child Node', more: Partial<RawTopic> = {}, meanwhile: (t: RawTopic) => void = () => {}): Promise<RawTopic> => {
    const t: RawTopic = { id: `new${n++}`, title, ...more };
    findTopic(root, 'pub')!.children!.attached!.push(t);
    const done = doors.typed(t.id, was);
    meanwhile(t);
    await done;
    return t;
  };
  const steps = undo;
  const made = await type('[[RA]]');
  assert.deepEqual(doorOf(made), { file: 'Areas/RA.forma', id: 'raRoot', seen: 'RA' }, 'a door to the file');
  assert.equal(made.title, 'RA', 'it takes the file\'s title');
  assert.equal(undo, steps + 1, 'one undo step');
  assert.equal(doors.lookMap().get(made.id)?.count, 3, 'its mark counts at once');
  assert.ok(doorOf(await type('[[RA.forma]]', 'Main Node')), 'with the ending, on a main branch');
  assert.ok(doorOf(await type('[[Areas/RA.forma#^raRoot|RA]]')), 'a link picked in the link box: to the file\'s central Node');
  const own = await type('[[RA|The lab]]');
  assert.deepEqual([own.title, doorOf(own)?.seen], ['The lab', 'RA'], 'words typed for the link stay (until the file is renamed)');
  assert.equal((await type('[[Untitled]]')).title, 'Untitled', 'a file with no title: its name');
  store.set('Map 2.forma', { bytes: fileOf({ id: 'mRoot', title: 'Central Node' }), mtime: 1 });
  const picked = await type('[[Map 2.forma#^mRoot|Central Node]]');
  assert.equal(picked.title, 'Map 2', 'the words the link box wrote are not the user\'s own: the name is the file\'s');
  assert.equal(reveals, 0);
  await type('[[RA]]', 'Child Node', {}, () => { typedIn = 'next'; });
  assert.equal(reveals, 1, 'the next Node, typed in by now, is still brought into view');
  typedIn = null;
  const links: [string, Promise<RawTopic>][] = [
    ['a sentence', type('Ask [[RA]] on Friday')],
    ['an old Node', type('[[RA]]', 'Ask RA')],
    ['a link typed before', type('[[RA]]', '[[RA]] ')],
    ['a Node with children', type('[[RA]]', 'Child Node', { children: { attached: [{ id: 'k', title: 'K' }] } })],
    ['a Node inside the file', type('[[RA.forma#^drj|Dr J]]')],
    ['a note', type('[[Notes/Diary.md]]')],
    ['no such file', type('[[Nowhere]]')],
    ['this file', type('[[Academic]]')],
    ['typed on meanwhile', type('[[RA]]', 'Child Node', {}, (t) => { t.title = 'Ask [[RA]]'; })],
    ['a child added meanwhile', type('[[RA]]', 'Child Node', {}, (t) => { t.children = { attached: [{ id: 'k2', title: 'K' }] }; })],
  ];
  for (const [what, p] of links) { const was = await p; assert.equal(doorOf(was), null, `stays a link: ${what}`); assert.ok(was.title!.includes('[['), `its words stay: ${what}`); }
  const again = await type('[[RA]]', 'Child Node', {}, (t) => { typedIn = t.id; });
  assert.equal(doorOf(again), null, 'not under the typing');
  typedIn = null;
  doors.lookMap(); // the map is drawn again when the typing ends
  await doors.idle();
  assert.ok(doorOf(again), 'once the typing ended with the link as it was');
  console.log('ok - a new Node that is one link to a Forma file is a door');
})());

void Promise.all(asyncTests).catch((e) => { console.error(e); process.exitCode = 1; });
