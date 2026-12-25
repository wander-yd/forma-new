// Quick capture (src/capture.ts): text into a topic under a branch of the master map. Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from './xmind';
import { attached, detachedOf, findTopic } from './xmind';
import { noteOf } from './note';
import { priorityOf } from './board/priority';
import { setReference } from './board/model';
import { whenOf } from './when';
import { newForma, readMap, writeMap } from './forma';
import type { Files } from './core/files';
import { MapStores } from './store/registry';
import { capture, captureToFile, captureTopic, doorBranches, branchQuery, inboxOf, readBranches, removeToken, uncapture, undoCapture } from './capture';
import type { DoorFile } from './joined';
import type { RawSheet } from './xmind';
import { branchList } from './branchpick';

function life(): RawTopic {
  return {
    id: 'root', title: 'Life',
    children: { attached: [
      { id: 'h', title: 'Health', branch: 'folded', children: { attached: [{ id: 'mh', title: 'Mental health' }] } },
      { id: 'w', title: 'Work' },
    ] },
  };
}

// ---- the topic: first line is the title, the rest its note; blank edges go; nothing typed is nothing ----
{
  const t = captureTopic('\n  Buy milk  \nfull fat\n- 2 litres\n\n')!;
  assert.equal(t.title, 'Buy milk');
  assert.equal(noteOf(t), 'full fat\n- 2 litres');
  assert.equal(t.formaNote, undefined, 'it is a topic in the map, not a floating note box');
  assert.equal(captureTopic('Walk')!.notes, undefined);
  assert.equal(captureTopic('  \n \n'), null);
}

// ---- typed in the formatted editor: the title is plain words; a picture first has no words to be the title ----
{
  const title = (text: string): string | undefined => captureTopic(text)!.title;
  assert.equal(title('**Buy** milk'), 'Buy milk', 'bold marks are not part of the title');
  assert.equal(title('# Trip plan\nday one'), 'Trip plan', 'a heading mark goes');
  assert.equal(title('- [ ] call Ana'), 'call Ana', 'a to-do box goes');
  assert.equal(title('- eggs\n- milk'), 'eggs');
  assert.equal(title('1. first\n2. second'), 'first');
  assert.equal(title('==important== thing'), 'important thing', 'a highlight mark goes');
  assert.equal(title('see [[#^abc|Beta]]'), 'see [[#^abc|Beta]]', 'a link stays as typed, as in any title');
  assert.equal(noteOf(captureTopic('**Buy** milk\n- 2 litres')!), '- 2 litres', 'the rest is the note, as typed');
  // A picture or file first: the title is its name, and the line stays in the note.
  const p = captureTopic('![[Pasted image 20261215101500.png|300x200]]\nat the shop')!;
  assert.equal(p.title, 'Pasted image 20261215101500');
  assert.equal(noteOf(p), '![[Pasted image 20261215101500.png|300x200]]\nat the shop');
  const f = captureTopic('![[folder/paper.pdf]]')!;
  assert.equal(f.title, 'paper');
  assert.equal(noteOf(f), '![[folder/paper.pdf]]');
}

// A first line of only marks (an empty to-do or bullet) is not a title; words that only look like a list mark stay.
{
  assert.equal(captureTopic('- [ ]'), null, 'an empty to-do is nothing typed');
  assert.equal(captureTopic('-\n\n'), null);
  assert.equal(captureTopic('- [ ]\nmilk')!.title, 'milk', 'empty marks first: the next line is the title');
  assert.equal(captureTopic('2024. plan the year')!.title, '2024. plan the year', 'a year with a dot is words');
  assert.equal(captureTopic('a) call Ana')!.title, 'a) call Ana');
}

// ---- where it goes ----
// Into the picked branch, as its last child; folded branches above it open.
{
  const root = life();
  const r = capture(root, 'Walk 10 min', 'mh')!;
  assert.deepEqual(attached(findTopic(root, 'mh')!).map((t) => t.title), ['Walk 10 min']);
  assert.equal(r.branchId, 'mh');
  assert.equal(findTopic(root, r.id)!.title, 'Walk 10 min');
  assert.equal(findTopic(root, 'h')!.branch, undefined);
}
// No branch: Inbox, made at the end of the main branches the first time, found again after (any case).
{
  const root = life();
  const a = capture(root, 'Milk', null)!;
  assert.deepEqual(attached(root).map((t) => t.title), ['Health', 'Work', 'Inbox']);
  const b = capture(root, 'Eggs', null)!;
  assert.equal(a.branchId, b.branchId);
  assert.deepEqual(attached(findTopic(root, a.branchId)!).map((t) => t.title), ['Milk', 'Eggs']);
  const r2 = life();
  attached(r2).push({ id: 'ib', title: ' inbox ' });
  assert.equal(inboxOf(r2), 'ib');
}
// A branch that is gone (deleted since the list was made) falls back to Inbox; empty text does nothing.
{
  const root = life();
  const r = capture(root, 'Lost', 'nope')!;
  assert.equal(findTopic(root, r.branchId)!.title, 'Inbox');
  const before = JSON.stringify(root);
  assert.equal(capture(root, '   ', 'w'), null);
  assert.equal(JSON.stringify(root), before);
}

// Undo of a capture in an open map: takes the topic out, and Inbox too when the capture made it and it is empty.
// Nothing is undone once the topic was edited or got children (Undo must not delete more than it added).
{
  const root = life();
  const a = capture(root, 'Milk', null)!;
  assert.ok(a.made, 'the capture made Inbox');
  assert.equal(uncapture(root, a), true);
  assert.deepEqual(attached(root).map((t) => t.title), ['Health', 'Work'], 'Inbox it made goes too');
  const b = capture(root, 'Walk', 'mh')!;
  assert.equal(b.made, null);
  findTopic(root, b.id)!.title = 'Walk 20 min';
  assert.equal(uncapture(root, b), false, 'renamed since: nothing undone');
  assert.equal(findTopic(root, b.id)!.title, 'Walk 20 min');
  const c = capture(root, 'Run', 'mh')!;
  findTopic(root, c.id)!.children = { attached: [{ id: 'kid', title: 'Shoes' }] };
  assert.equal(uncapture(root, c), false, 'children since: nothing undone');
  const d = capture(root, 'One', null)!, e = capture(root, 'Two', null)!;
  assert.equal(uncapture(root, e), true);
  assert.ok(findTopic(root, d.branchId), 'Inbox stays while it holds something');
  assert.equal(e.made, null);
  assert.equal(uncapture(root, { id: 'gone', branchId: 'x', title: '', dated: false, made: null, snapshot: '' }), false);
}

// ---- typing @ in the text: the word being typed after @, and taking it out once a branch is picked; # tags ----
assert.deepEqual(branchQuery('Walk @men', 9), { start: 5, end: 9, query: 'men' });
assert.deepEqual(branchQuery('@', 1), { start: 0, end: 1, query: '' });
assert.deepEqual(branchQuery('a\n@He', 5), { start: 2, end: 5, query: 'He' });
assert.equal(branchQuery('Walk @men', 4), null, 'caret not after an @ word');
assert.equal(branchQuery('C@', 2), null, 'an @ inside a word picks nothing');
assert.equal(branchQuery('@done now', 9), null);
assert.equal(branchQuery('me@mail', 7), null, 'an e-mail picks no branch');
assert.equal(branchQuery('#men', 4), null, '# is a tag, not a branch');
assert.deepEqual(branchQuery('散步＠men', 6), { start: 2, end: 6, query: 'men' }, 'after Chinese, full width');
assert.deepEqual(removeToken('Walk #men', 5, 9), { text: 'Walk', caret: 4 });
assert.deepEqual(removeToken('#men walk', 0, 4), { text: 'walk', caret: 0 });
assert.deepEqual(removeToken('a #b c', 2, 4), { text: 'a c', caret: 2 });
assert.deepEqual(removeToken('Buy\n#sho today', 4, 8), { text: 'Buy\ntoday', caret: 4 }, 'no space left at a line start');

// ---- the master map file ----
class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.data.set(p, b); }
}
/** Every topic's title in the map [bytes], in order. */
function readBranchTitles(bytes: Uint8Array): string[] {
  const out: string[] = [];
  const walk = (t: RawTopic): void => { out.push(t.title ?? ''); attached(t).forEach(walk); };
  walk(readMap(bytes).sheets[0].rootTopic);
  return out;
}
async function fileTests(): Promise<void> {
  const files = new MemFiles();
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = life();
  files.data.set('Life.forma', writeMap(doc, 'forma'));
  const stores = new MapStores(files, (_p, m) => { throw new Error(m); });

  // The branch list read from the file (same as Move to…).
  const items = await readBranches(stores, 'Life.forma');
  assert.deepEqual(items.map((i) => i.path), ['Life', 'Life › Health', 'Life › Health › Mental health', 'Life › Work']);

  // Saved into the file, read back the same; undo takes the capture out again (as with the map open: the branches it
  // unfolded stay open).
  const titles = (): string[] => readBranchTitles(files.data.get('Life.forma')!);
  const before = titles();
  const r = await captureToFile(stores, 'Life.forma', 'Walk\nslowly', 'mh');
  assert.ok(r);
  const root = readMap(files.data.get('Life.forma')!).sheets[0].rootTopic;
  const t = attached(findTopic(root, 'mh')!)[0];
  assert.equal(t.title, 'Walk');
  assert.equal(noteOf(t), 'slowly');
  assert.equal(r!.path, 'Life › Health › Mental health');
  assert.equal(await undoCapture(stores, 'Life.forma', r!), true);
  assert.equal(findTopic(readMap(files.data.get('Life.forma')!).sheets[0].rootTopic, r!.id), null);
  assert.deepEqual(titles(), before);
  assert.equal(stores.size, 0, 'with no view open, the map is not kept in memory after a capture');

  // Undo takes out only that capture: one made after it stays (Undo is the same with the map open, src/view.ts).
  const r2 = (await captureToFile(stores, 'Life.forma', 'Milk', null))!;
  assert.equal(r2.path, 'Life › Inbox');
  await captureToFile(stores, 'Life.forma', 'Eggs', null);
  assert.equal(await undoCapture(stores, 'Life.forma', r2), true);
  const inbox = (): RawTopic => attached(readMap(files.data.get('Life.forma')!).sheets[0].rootTopic).find((x) => x.title === 'Inbox')!;
  assert.deepEqual(attached(inbox()).map((x) => x.title), ['Eggs']);
  // Changed since (renamed): nothing undone.
  const r3 = (await captureToFile(stores, 'Life.forma', 'Tea', null))!;
  const store = await stores.open('Life.forma');
  store.edit((d) => { findTopic(d.sheets[0].rootTopic, r3.id)!.title = 'Green tea'; return true; });
  stores.release(store);
  assert.equal(await undoCapture(stores, 'Life.forma', r3), false);
  assert.deepEqual(attached(inbox()).map((x) => x.title), ['Eggs', 'Green tea']);

  // Nothing typed: nothing written.
  const n = files.data.get('Life.forma');
  assert.equal(await captureToFile(stores, 'Life.forma', ' ', 'w'), null);
  assert.equal(files.data.get('Life.forma'), n);
  console.log('ok - quick capture');
}
export const captureDone = fileTests();

// ---- LV4e: the # list reaches the branches of the files behind doors; a capture there goes to that file ----
const masterSheet = (): RawSheet => ({
  id: 'sM',
  rootTopic: { id: 'mRoot', title: 'Master', children: { attached: [
    { id: 'academic', title: 'Academic', children: { attached: [{ id: 'raDoor', title: 'RA', formaDoor: { file: 'RA.forma', id: 'raRoot' } }] } },
    { id: 'teaching', title: 'Teaching' },
    { id: 'gone', title: 'Lost', formaDoor: { file: 'Nope.forma', id: 'x' } },
  ] } },
} as RawSheet);
const raSheet = (): RawSheet => ({
  id: 'sRA',
  rootTopic: { id: 'raRoot', title: 'RA', children: { attached: [
    { id: 'drJ', title: 'Dr J', children: { attached: [{ id: 'drJ1', title: 'Email' }] } },
    { id: 'drY', title: 'Dr Y' },
  ] } },
} as RawSheet);
{
  const reads: Record<string, DoorFile | null> = { 'RA.forma': { path: 'RA.forma', sheet: raSheet() }, 'Nope.forma': null };
  const master: DoorFile = { path: 'Master.forma', sheet: masterSheet() };
  const items = doorBranches(master, (d) => reads[d.file]);
  assert.deepEqual(items.map((i) => i.path), [
    'Master', 'Master › Academic', 'Master › Academic › RA', 'Master › Academic › RA › Dr J', 'Master › Academic › RA › Dr J › Email',
    'Master › Academic › RA › Dr Y', 'Master › Teaching', 'Master › Lost',
  ], 'a door\'s file hangs under the door, with the path from the master map; a lost door has nothing under it');
  assert.deepEqual(items.filter((i) => i.file).map((i) => [i.id, i.file]), [['drJ', 'RA.forma'], ['drJ1', 'RA.forma'], ['drY', 'RA.forma']], 'the file a branch lives in is told; the master map\'s own say nothing');
  assert.equal(items.find((i) => i.id === 'raDoor')!.file, undefined, 'the door Node itself lives in the master map');
  assert.equal(doorBranches(master, () => undefined).length, 5, 'a file not read yet is left out for now');
  // The master sheet is not changed and the list is the same list branchList gives when there is no door.
  assert.equal(JSON.stringify(master.sheet), JSON.stringify(masterSheet()));
  assert.deepEqual(doorBranches({ path: 'L.forma', sheet: { id: 's', rootTopic: life() } as RawSheet }, () => undefined), branchList(life(), []));
}
async function doorFileTests(): Promise<void> {
  const files = new MemFiles();
  const put = (path: string, sheet: RawSheet): void => {
    const doc = readMap(newForma());
    doc.sheets[0] = sheet;
    files.data.set(path, writeMap(doc, 'forma'));
  };
  put('Master.forma', masterSheet());
  put('RA.forma', raSheet());
  put('RA (conflict 2026-12-15 1312).forma', raSheet());
  const stores = new MapStores(files, (_p, m) => { throw new Error(m); });
  const master0 = files.data.get('Master.forma')!;
  const r = (await captureToFile(stores, 'RA.forma', 'Call Dr J', 'drJ', true))!;
  assert.ok(r, 'written to the file the branch lives in');
  assert.equal(files.data.get('Master.forma'), master0, 'the master map is not a byte different');
  const ra = readMap(files.data.get('RA.forma')!).sheets[0].rootTopic;
  assert.deepEqual(attached(findTopic(ra, 'drJ')!).map((x) => x.title), ['Email', 'Call Dr J']);
  assert.equal(r.path, 'RA › Dr J');
  assert.equal(await undoCapture(stores, 'RA.forma', r), true);
  assert.deepEqual(attached(findTopic(readMap(files.data.get('RA.forma')!).sheets[0].rootTopic, 'drJ')!).map((x) => x.title), ['Email']);
  // The branch is gone from that file since the list was made: nothing is written (not into its Inbox).
  const ra1 = files.data.get('RA.forma')!;
  await assert.rejects(captureToFile(stores, 'RA.forma', 'Lost one', 'nothere', true), /not in/);
  assert.equal(files.data.get('RA.forma'), ra1);
  // A read-only copy takes nothing.
  const copy = files.data.get('RA (conflict 2026-12-15 1312).forma')!;
  await assert.rejects(captureToFile(stores, 'RA (conflict 2026-12-15 1312).forma', 'x', 'drJ', true), /read-only/);
  assert.equal(files.data.get('RA (conflict 2026-12-15 1312).forma'), copy);
  assert.equal(stores.size, 0);
  console.log('ok - quick capture behind a door');
}
export const captureDoorDone = doorFileTests();

// ---- a page (docs/design/page-space.md section 3, row 14): no branches, so Inbox is a Node standing on the page
{
  const page = (): RawTopic => ({
    id: 'page', title: 'Trip', formaPage: { created: '' },
    children: { detached: [
      { id: 'days', title: 'Days', position: { x: 100, y: 200 }, children: { attached: [{ id: 'd1', title: 'Airport' }, { id: 'd2', title: 'Hotel' }, { id: 'd3', title: 'Food' }] } },
      { id: 'memo', title: 'Memo', position: { x: 400, y: 300 } },
    ] },
  });
  const p = page();
  assert.deepEqual(branchList(p, []).map((i) => [i.id, i.path]), [['days', 'Days'], ['d1', 'Days › Airport'], ['d2', 'Days › Hotel'], ['d3', 'Days › Food'], ['memo', 'Memo']], 'the branches: what is on the page; the title is not one and not in a path');
  // No branch picked: Inbox, a Node on the page, under what is there and at its left.
  const c = capture(p, 'Buy milk', null, { x: 80, y: 700 })!;
  const inbox = findTopic(p, c.branchId)!;
  assert.equal(inbox.title, 'Inbox');
  assert.deepEqual(attached(p), [], 'not a branch of the title');
  assert.deepEqual(detachedOf(p).map((x) => x.id), ['days', 'memo', inbox.id], 'it stands on the page');
  assert.deepEqual(inbox.position, { x: 80, y: 700 }, 'where it was told');
  assert.equal(c.made, inbox.id);
  assert.equal(attached(inbox)[0].title, 'Buy milk');
  // A second capture finds that Inbox (any case) and does not make another.
  inbox.title = 'inbox';
  const c2 = capture(p, 'Call Ana', null, { x: 80, y: 900 })!;
  assert.equal(c2.branchId, inbox.id);
  assert.equal(c2.made, null);
  assert.equal(detachedOf(p).length, 3);
  // The title is never a branch: a capture "into" it goes to Inbox.
  assert.equal(capture(p, 'Pack', 'page', { x: 0, y: 0 })!.branchId, inbox.id);
  // Under a Node of the page.
  const c3 = capture(p, 'Taxi', 'days')!;
  assert.equal(c3.branchId, 'days');
  assert.deepEqual(attached(findTopic(p, 'days')!).map((x) => x.id).slice(-1), [c3.id]);
  // Undo takes the Inbox it made away again, when it is empty then.
  const q = page();
  const first = capture(q, 'One', null, { x: 0, y: 500 })!;
  assert.equal(uncapture(q, first), true);
  assert.deepEqual(detachedOf(q).map((x) => x.id), ['days', 'memo'], 'the Inbox is gone with its only capture');
  // With no place given, Inbox goes under what is there anyway (a file that is not open has no drawing to measure).
  const r = page();
  const guess = capture(r, 'Two', null)!;
  const at = findTopic(r, guess.branchId)!.position as { x: number; y: number };
  assert.ok(at.y > 300 + 30, `below the lowest of them (${at.y})`);
  assert.ok(at.x <= 400, `at their left, not beyond them (${at.x})`);
  // A mind map still makes Inbox a main branch.
  const m = life();
  capture(m, 'x', null);
  assert.deepEqual(attached(m).map((b) => b.title), ['Health', 'Work', 'Inbox']);
  console.log('ok - quick capture on a page');
}

// ---- tags picked with # go on the captured Node ----
{
  const root: RawTopic = { id: 'r', title: 'Life', children: { attached: [] } };
  const c = capture(root, 'Buy milk', null, undefined, ['Waiting', 'waiting', 'Home'])!;
  assert.deepEqual(findTopic(root, c.id)!.labels, ['Waiting', 'Home']);
  assert.equal(uncapture(root, c), true, 'the Node with its tags is taken back');
  const d = capture(root, 'Plain', null)!;
  assert.equal(findTopic(root, d.id)!.labels, undefined, 'no tags: no field');
}

// ---- a priority picked with !1 goes on the captured Node ----
{
  const root: RawTopic = { id: 'r', title: 'Life', children: { attached: [] } };
  const c = capture(root, 'Buy milk', null, undefined, ['Home'], 2)!;
  assert.equal(priorityOf(findTopic(root, c.id)!), 2);
  assert.equal(uncapture(root, c), true, 'the Node with its priority is taken back');
  const d = capture(root, 'Plain', null)!;
  assert.equal(findTopic(root, d.id)!.markers, undefined, 'no priority: no field');
}

// ---- a day typed in words (TD1): the Node gets the time; under a Reference Node it keeps the words instead ----
{
  const time = { when: { start: '2026-12-25', end: '2026-12-25' }, typed: 'tomorrow call Ann\nabout tax' };
  const root = life();
  const c = capture(root, 'call Ann\nabout tax', 'w', undefined, [], 0, time)!;
  assert.deepEqual(whenOf(findTopic(root, c.id)!), time.when);
  assert.equal(findTopic(root, c.id)!.title, 'call Ann');
  assert.equal(noteOf(findTopic(root, c.id)!), 'about tax');
  assert.ok(uncapture(root, c), 'Undo takes it out, time and all');

  const ref = life();
  setReference(findTopic(ref, 'w')!, true);
  const r = capture(ref, 'call Ann\nabout tax', 'w', undefined, [], 0, time)!;
  assert.equal(whenOf(findTopic(ref, r.id)!), null);
  assert.equal(findTopic(ref, r.id)!.title, 'tomorrow call Ann', 'nothing typed is lost');
}
