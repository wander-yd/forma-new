// The lines between two things of a map (docs/design/connectors.md, C1): a line is in the file exactly as long as both
// its ends are, whatever the edit; an end is a Node or a Boundary. Most of it goes through what a person does
// (ViewHost, MapStore, a merge). Run with `npm test`.
import assert from 'node:assert/strict';
import { copyTopics, cut, duplicate, paste, pasteFloating } from './paste';
import { ViewHost } from './viewhost';
import { MapStore } from './store/mapstore';
import type { Saver } from './store/saver';
import { mergeMaps } from './store/merge';
import { expandDoc, foldDoc } from './store/fold';
import { keepDocs } from './store/docundo';
import { type RawSheet, type RawTopic, type XmindDoc, attached, detachedOf, findTopic } from './xmind';
import { deleteTopics, floatTopics, moveTopics } from './edit';
import { addLine, arrowLine, attachLine, bendLine, chosenLook, colourLine, endsIn, lineBetween, linesGone, linesOf, lookOf, namedLines, placesOf, putLinesBack, settleLines, removeLine, wordLine } from './connectors';
import { addBoundaries, boundariesOf, removeBoundary, roundsOf } from './spans';
import { noteText, setNoteText, turnIntoMap, turnIntoNote } from './note';
import { keptOf, restoreKept } from './note/keep';
import { turnBack, turnIntoPage } from './centre';
import { addBranches, branchesOf, bringIn, canMoveOut, fileWith, moveRefusal, takeBranches, takeByIds } from './doormove';
import { clearDoor, doorOf, setDoor } from './door';
import { newFormaPage, readMap } from './forma';

type Json = Record<string, unknown>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id.toUpperCase(), ...(kids.length ? { children: { attached: kids } } : {}) });
const line = (id: string, end1Id: string, end2Id: string, more: Json = {}): Json => ({ id, end1Id, end2Id, ...more });

/** p has a b c, with Boundary "f" round a b; q has x (x1) y; a note box n floats. */
function sheetOf(...lines: Json[]): RawSheet {
  const p = node('p', node('a'), node('b'), node('c'));
  p.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const root = node('root', p, node('q', node('x', node('x1')), node('y')));
  root.children!.detached = [{ id: 'n', title: 'words', position: { x: 0, y: 300 } }];
  return { id: 'sheet', rootTopic: root, relationships: lines };
}
const topicsIn = (t: RawTopic): RawTopic[] => [t, ...Object.values(t.children ?? {}).flatMap((l) => (Array.isArray(l) ? (l as RawTopic[]).flatMap(topicsIn) : []))];
const docWith = (sheet: RawSheet): XmindDoc => ({ entries: {}, sheets: [sheet] });
/** Each line of [s] with what it is drawn between, a dot for an end that is nowhere. */
const between = (s: RawSheet): string[] => { const at = placesOf(s); return linesOf(s).map((l) => `${String(l.id)} ${at(l.end1Id) ?? '.'}-${at(l.end2Id) ?? '.'}`).sort(); };
const linesIn = (s: RawSheet): string[] => ((s.relationships as Json[] | undefined) ?? []).map((r) => String(r.id)).sort();

function open(sheet: RawSheet): { host: ViewHost; sheet: () => RawSheet; root: () => RawTopic; lines: () => string[]; edit: (f: (s: RawSheet) => void) => void } {
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, notice: () => {},
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }),
  });
  host.open(docWith(sheet));
  const now = (): RawSheet => host.doc!.sheets[0];
  return { host, sheet: now, root: () => now().rootTopic, lines: () => linesIn(now()), edit: (f) => { assert.ok(host.change(() => { f(now()); return ''; }), 'the map changed'); } };
}

// Old bug 1: a line that ends at a Boundary went with the cut of any other Node. It stays; one whose Node was cut goes.
{
  const m = open(sheetOf(line('toFrame', 'x', 'f'), line('inside', 'x', 'x1'), line('toCut', 'y', 'a')));
  m.edit((s) => { cut(s, ['y']); });
  assert.deepEqual(m.lines(), ['inside', 'toFrame']);
  m.host.undo();
  assert.deepEqual(m.lines(), ['inside', 'toCut', 'toFrame'], 'Undo brings it back');
  m.host.redo();
  assert.deepEqual(m.lines(), ['inside', 'toFrame']);
}

// ... and with Back to note of any other branch.
{
  const m = open(sheetOf(line('toFrame', 'y', 'f')));
  m.edit((s) => { turnIntoNote(s, 'x'); });
  assert.deepEqual(m.lines(), ['toFrame']);
}

// Old bug 2: deleting a Node left its line behind with one end. It goes in the same undo step, and comes back with it.
{
  const m = open(sheetOf(line('one', 'x', 'a'), line('under', 'x1', 'b'), line('stays', 'y', 'a')));
  m.edit((s) => { deleteTopics(s.rootTopic, ['x']); });
  assert.deepEqual(m.lines(), ['stays'], 'also the line of a Node under the deleted one');
  m.host.undo();
  assert.deepEqual(m.lines(), ['one', 'stays', 'under']);
}

// The same outside any view (quick capture, a Sprint box).
{
  const store = new MapStore(docWith(sheetOf(line('one', 'x', 'a'), line('stays', 'y', 'f'))), { save: () => {} } as unknown as Saver);
  store.edit((doc) => deleteTopics(doc.sheets[0].rootTopic, ['x']) !== null);
  assert.deepEqual(linesIn(store.doc.sheets[0]), ['stays']);
}

// A Boundary is an end as a Node is: its line goes with it, and only with it.
{
  const m = open(sheetOf(line('toFrame', 'x', 'f')));
  m.edit((s) => { deleteTopics(s.rootTopic, ['a']); });
  assert.deepEqual(m.lines(), ['toFrame'], 'the Boundary is still round b');
  m.edit((s) => { deleteTopics(s.rootTopic, ['b']); });
  assert.deepEqual(m.lines(), [], 'nothing left in the Boundary: it went, and its line');
  m.host.undo();
  assert.deepEqual(m.lines(), ['toFrame']);
  m.edit((s) => { removeBoundary(s.rootTopic, roundsOf(s.rootTopic)[0].key); });
  assert.deepEqual(m.lines(), [], 'Remove on the Boundary itself');
}

// Moving things never takes a line; nor does an edit that has nothing to do with it change the list.
{
  const m = open(sheetOf(line('one', 'x', 'a'), line('toFrame', 'y', 'f'), line('note', 'n', 'c')));
  const was = m.sheet().relationships;
  m.edit((s) => { moveTopics(s.rootTopic, ['x'], 'p', 0); });
  m.edit((s) => { moveTopics(s.rootTopic, ['a', 'b'], 'q', 0); });
  assert.deepEqual(m.sheet().relationships, was);
}

// Copy, Ctrl+D and Cut take a line between two things inside, a Boundary too; the copy's line ends at the copy's own Boundary.
{
  const inside = line('in', 'c', 'f', { title: 'why' }), out = line('out', 'c', 'x');
  const s = sheetOf(inside, out);
  assert.deepEqual(copyTopics(s, ['p']).relationships, [inside], 'the one that leaves the branch is not copied');
  const [made] = duplicate(s, ['p']);
  const copy = findTopic(s.rootTopic, made)!, l = (s.relationships as Json[])[2];
  assert.equal(l.title, 'why');
  assert.equal(l.end1Id, attached(copy)[2].id);
  assert.equal(l.end2Id, (copy.boundaries as Json[])[0].id);
  assert.notEqual(l.end2Id, 'f');

  const m = open(sheetOf(inside));
  let clip = copyTopics(m.sheet(), []);
  m.edit((x) => { clip = cut(x, ['p']); });
  assert.deepEqual(m.lines(), []);
  m.edit((x) => { paste(x, ['q'], clip); });
  const [back] = m.sheet().relationships as Json[];
  assert.deepEqual([back.end1Id, back.end2Id, back.title], ['c', 'f', 'why'], 'a cut that is pasted keeps its ids, the Boundary too');
}

// Back to note and Turn into mind map: a line to a Node, or to a Boundary round some, is drawn to the note, and then to them again.
{
  const s0 = sheetOf(line('toFrame', 'x', 'f'), line('toNode', 'x', 'c'));
  findTopic(s0.rootTopic, 'c')!.children = { attached: [node('c1')] };
  const m = open(s0);
  m.edit((s) => { turnIntoNote(s, 'p'); });
  assert.deepEqual(between(m.sheet()), ['toFrame x-p', 'toNode x-p']);
  m.edit((s) => { turnIntoMap(s, 'p'); });
  assert.deepEqual(between(m.sheet()), ['toFrame x-f', 'toNode x-c']);
}

// A line between two branches that both became notes is back once both are maps again, in any order.
for (const order of [['p', 'q'], ['q', 'p']]) {
  const m = open(sheetOf(line('between', 'a', 'x1')));
  m.edit((s) => { turnIntoNote(s, 'p'); });
  m.edit((s) => { turnIntoNote(s, 'q'); });
  assert.deepEqual(between(m.sheet()), ['between p-q']);
  for (const id of order) m.edit((s) => { turnIntoMap(s, id, true); });
  assert.deepEqual(between(m.sheet()), ['between a-x1'], order.join());
}

// A frame round the Node itself stays on the note, and its line with it.
{
  const s = sheetOf(line('own', 'x', 'g'));
  findTopic(s.rootTopic, 'p')!.boundaries = [{ id: 'g', range: 'master' }];
  const m = open(s);
  m.edit((x) => { turnIntoNote(x, 'p'); });
  assert.deepEqual(m.lines(), ['own']);
}

// The Nodes of an .md: a line to a Boundary round them waits while the file is folded away.
{
  const s = sheetOf(line('r', 'x', 'g'));
  const t: RawTopic = { id: 'd', title: 'd', formaDoc: { file: 'd.md', view: 'branch' } };
  s.rootTopic.children!.attached!.push(t);
  expandDoc(s, t, '- one\n- two\n', 1);
  t.boundaries = [{ id: 'g', range: '(0,1)', formaIds: attached(t).map((k) => k.id) }];
  const { text } = foldDoc(s, t);
  assert.deepEqual(linesIn(s), []);
  expandDoc(s, t, text, 2);
  assert.deepEqual(linesIn(s), ['r']);
  // An undo past a change of that file elsewhere keeps the line to a Boundary of the map.
  s.relationships = [...(s.relationships as Json[]), line('toFrame', 'x', 'f')];
  const now = clone(s), at = findTopic(now.rootTopic, 'd')!;
  foldDoc(now, at);
  expandDoc(now, at, '- one\n- three\n', 3);
  keepDocs([s], [now]);
  assert.ok(linesIn(s).includes('toFrame'));
}

// Move to its own file: a line that only leaves with one end waits for it (its other end is behind the door), through
// other edits too, and Bring back finds it again. One with both ends inside goes along, a Boundary's too.
{
  const deep = sheetOf(line('across', 'y', 'c'), line('inside', 'a1', 'h'));
  const a = findTopic(deep.rootTopic, 'a')!;
  a.children = { attached: [node('a1'), node('a2')] };
  a.boundaries = [{ id: 'h', range: '(1,1)' }];
  delete findTopic(deep.rootTopic, 'p')!.boundaries;
  const m = open(deep);
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(m.sheet(), 'p')!));
  assert.deepEqual(linesIn(page.sheets[0]), ['inside']);
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.sheets[0].rootTopic.id }); });
  assert.deepEqual(m.lines(), ['across']);
  m.edit((s) => { deleteTopics(s.rootTopic, ['x']); });
  assert.deepEqual(m.lines(), ['across'], 'another edit leaves it');
  m.edit((s) => { assert.ok(bringIn(s, 'p', clone(page.sheets[0]))); });
  assert.deepEqual(m.lines(), ['across', 'inside']);
  m.edit((s) => { deleteTopics(s.rootTopic, ['y']); });
  assert.deepEqual(m.lines(), ['inside']);
}

// The Boundary over the branches is a free one on the page and one over them again after Bring back: the lines to it, from
// inside and from outside, are right in all three.
{
  const m = open(sheetOf(line('across', 'x', 'f'), line('inside', 'c', 'f')));
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(m.sheet(), 'p')!)).sheets[0];
  assert.deepEqual(linesIn(page), ['inside']);
  assert.ok(findTopic(page.rootTopic, 'f'), 'the free Boundary has the id');
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id }); });
  assert.deepEqual(m.lines(), ['across']);
  // The door folded away in a note is still a door: it comes back with its branch.
  m.edit((s) => { moveTopics(s.rootTopic, ['p'], 'y', 0); });
  m.edit((s) => { turnIntoNote(s, 'y'); });
  assert.deepEqual(m.lines(), ['across']);
  m.edit((s) => { turnIntoMap(s, 'y', true); });
  // A second Boundary round the same trees, made on the page: the two are one here, and its line ends at that one.
  const f = findTopic(page.rootTopic, 'f')!, big = clone(f), area = big.formaFrame as { width: number; height: number };
  Object.assign(big, { id: 'f2', formaFrame: { width: area.width + 4, height: area.height + 4 }, position: { x: (f.position as { x: number }).x - 2, y: (f.position as { y: number }).y - 2 } });
  page.rootTopic.children!.detached = [...detachedOf(page.rootTopic), big];
  page.relationships = [...(page.relationships as Json[]), line('second', 'c', 'f2'), line('between', 'f', 'f2')];
  m.edit((s) => { assert.ok(bringIn(s, 'p', clone(page))); });
  const [b, ...more] = boundariesOf(m.root());
  assert.equal(more.length, 0);
  assert.deepEqual((m.sheet().relationships as Json[]).map((l) => [l.id, l.end2Id === b.entry.id]).sort(), [['across', true], ['inside', true], ['second', true]], 'the line between the two went: they are one');
}

// A door inside a file behind a door: the line waits in the file, then in this map, until both are back.
{
  const m = open(sheetOf(line('l', 'x1', 'y')));
  const take = (from: ReturnType<typeof open>, id: string): RawSheet => {
    const page = fileWith(readMap(newFormaPage()), id, clone(branchesOf(from.sheet(), id)!)).sheets[0];
    from.edit((s) => { takeBranches(s, id); setDoor(findTopic(s.rootTopic, id)!, { file: `${id}.forma`, id: page.rootTopic.id }); });
    return page;
  };
  const q = open(take(m, 'q')), x = take(q, 'x');
  assert.deepEqual([m.lines(), q.lines(), linesIn(x)], [[], ['l'], []]);
  m.edit((s) => { assert.ok(bringIn(s, 'q', clone(q.sheet()))); });
  assert.deepEqual(m.lines(), ['l']);
  m.edit((s) => { assert.ok(bringIn(s, 'x', clone(x))); });
  assert.deepEqual(m.lines(), ['l']);
  assert.ok(findTopic(m.root(), 'x1') && findTopic(m.root(), 'y'));
}

// Branches with their doors go to files and back in any order, from the map and from the files: when all of them are back,
// so is every line, once.
{
  let seed = 0;
  const next = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  for (let run = 1; run <= 150; run++) {
    seed = run;
    const all = ['a', 'b', 'c', 'x', 'x1', 'y', 'n', 'p', 'q', 'f', 'd', 'd1', 'e'];
    const s = sheetOf(...Array.from({ length: 8 }, (_, i) => line(`l${i}`, all[next(all.length)], all[next(all.length)])).filter((l) => l.end1Id !== l.end2Id));
    s.rootTopic.children!.attached = [node('r', ...attached(s.rootTopic), node('d', node('d1', node('e'))))];
    const lines = linesIn(s), files = new Map([['', open(s)]]), steps: string[] = [];
    const back = (at: string, id: string): void => {
      const key = doorOf(findTopic(files.get(at)!.root(), id)!)!.file, page = files.get(key)!;
      files.get(at)!.edit((m) => { assert.ok(bringIn(m, id, clone(page.sheet()))); });
      files.delete(key);
      steps.push(`${id} back into ${at || 'the map'}`);
    };
    const doors = (at: string): string[] => topicsIn(files.get(at)!.root()).filter((t) => doorOf(t)).map((t) => t.id);
    for (let i = 0; i < 12; i++) {
      const at = [...files.keys()][next(files.size)], from = files.get(at)!;
      if (next(3) === 0) { const d = doors(at); if (d.length > 0) back(at, d[next(d.length)]); continue; }
      const can = topicsIn(from.root()).map((t) => t.id).filter((id) => canMoveOut(from.root(), id) && moveRefusal(from.root(), id) === null), id = can[next(can.length || 1)];
      if (!id) continue;
      const page = fileWith(readMap(newFormaPage()), id, clone(branchesOf(from.sheet(), id)!)).sheets[0], key = `${id}-${i}.forma`;
      from.edit((m) => { takeBranches(m, id); setDoor(findTopic(m.rootTopic, id)!, { file: key, id: page.rootTopic.id }); });
      files.set(key, open(page));
      steps.push(`${id} out of ${at || 'the map'}`);
      // At any time each line is drawn to something in the file it is in: the thing, or the door it went behind.
      for (const [name, f] of files) for (const l of between(f.sheet())) assert.ok(!/ \.|-\./.test(l), `run ${run}: ${steps.join(', ')}: ${l} in ${name}`);
    }
    for (let d = doors(''); d.length > 0; d = doors('')) back('', d[next(d.length)]);
    const m = files.get('')!, there = endsIn([m.root()]), say = `run ${run}: ${steps.join(', ')}`;
    assert.deepEqual(m.lines(), lines, say);
    for (const l of m.sheet().relationships as Json[]) assert.ok(there.has(String(l.end1Id)) && there.has(String(l.end2Id)), `${say}: ${String(l.id)} has both ends`);
  }
}

// Its other end was folded into a note and opened again meanwhile: the line is there once Bring back brings the last end.
{
  const m = open(sheetOf(line('l', 'x1', 'c')));
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(m.sheet(), 'p')!)).sheets[0];
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id }); });
  m.edit((s) => { turnIntoNote(s, 'q'); });
  m.edit((s) => { turnIntoMap(s, 'q', true); });
  m.edit((s) => { assert.ok(bringIn(s, 'p', clone(page))); });
  assert.deepEqual(m.lines(), ['l']);
}

// Two devices: one moves the branches out, the other changes a line from one of them to the Boundary over them. It is in
// the door's file, so it is left out here, and that change is kept in a copy, as for a line between two Nodes.
{
  const base = docWith(sheetOf(line('l', 'c', 'f'))), out = open(clone(base.sheets[0])), named = clone(base);
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(out.sheet(), 'p')!)).sheets[0];
  out.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id }); });
  (named.sheets[0].relationships as Json[])[0].title = 'why';
  for (const later of ['mine', 'theirs'] as const) {
    const r = mergeMaps(base, docWith(clone(out.sheet())), named, later);
    assert.deepEqual(linesIn(r.doc.sheets[0]), []);
    assert.deepEqual(r.keep, ['theirs']);
    const back = open(clone(r.doc.sheets[0]));
    back.edit((s) => { assert.ok(bringIn(s, 'p', clone(page))); });
    assert.deepEqual(back.lines(), ['l']);
  }
}

// Two devices: one drags a and b away, their Boundary with them, and then moves p out. The line from c to the Boundary
// waits in the map, also in the merged one.
{
  const base = docWith(sheetOf(line('l', 'c', 'f'))), out = open(clone(base.sheets[0])), named = clone(base);
  out.edit((s) => { moveTopics(s.rootTopic, ['a', 'b'], 'q', 0); });
  assert.ok(endsIn([findTopic(out.root(), 'q')!]).has('f'));
  out.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: 'r' }); });
  assert.deepEqual(out.lines(), ['l']);
  findTopic(named.sheets[0].rootTopic, 'n')!.title = 'changed';
  for (const later of ['mine', 'theirs'] as const) assert.deepEqual(linesIn(mergeMaps(base, docWith(clone(out.sheet())), named, later).doc.sheets[0]), ['l']);
}

// Two devices: one moves p's and then q's branches out, the other changes something else. A line between the two waits in
// the map, also in the merged one.
{
  const base = docWith(sheetOf(line('l', 'a', 'x'), line('m', 'f', 'x'))), out = open(clone(base.sheets[0])), other = clone(base);
  for (const id of ['p', 'q']) out.edit((s) => { takeBranches(s, id); setDoor(findTopic(s.rootTopic, id)!, { file: `${id}.forma`, id: 'r' }); });
  assert.deepEqual(out.lines(), ['l', 'm']);
  findTopic(other.sheets[0].rootTopic, 'n')!.title = 'changed';
  for (const [mine, theirs] of [[docWith(clone(out.sheet())), other], [other, docWith(clone(out.sheet()))]]) {
    const got = mergeMaps(base, mine, theirs, 'mine');
    assert.deepEqual([linesIn(got.doc.sheets[0]), got.clashes.length], [['l', 'm'], 0]);
  }
}

// The file behind the door has a Boundary with the id of one of this map: each line stays with its own.
{
  const m = open(sheetOf());
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(m.sheet(), 'p')!)).sheets[0];
  m.edit((s) => {
    takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id });
    findTopic(s.rootTopic, 'q')!.boundaries = [{ id: 'f', range: '(0,0)' }];
    s.relationships = [line('own', 'y', 'f')];
  });
  page.relationships = [line('in', 'c', 'f')];
  m.edit((s) => { assert.ok(bringIn(s, 'p', clone(page))); });
  const over = (id: string): unknown => boundariesOf(m.root()).find((b) => b.ids.includes(id))!.entry.id;
  assert.notEqual(over('a'), over('x'));
  assert.deepEqual((m.sheet().relationships as Json[]).map((l) => [l.id, l.end2Id]), [['own', over('x')], ['in', over('a')]]);
}

// The same when the line to the Boundary is folded away in a note while its Boundary comes back as another one.
{
  const m = open(sheetOf(line('l', 'x', 'f')));
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(m.sheet(), 'p')!)).sheets[0];
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id }); });
  m.edit((s) => { turnIntoNote(s, 'q'); });
  assert.deepEqual(between(m.sheet()), ['l q-p']);
  const f = findTopic(page.rootTopic, 'f')!, area = f.formaFrame as { width: number; height: number }, at = f.position as { x: number; y: number };
  page.rootTopic.children!.detached = [...detachedOf(page.rootTopic), { ...clone(f), id: 'f2', formaFrame: { width: area.width + 4, height: area.height + 4 }, position: { x: at.x - 2, y: at.y - 2 } }];
  m.edit((s) => { assert.ok(bringIn(s, 'p', clone(page))); });
  m.edit((s) => { turnIntoMap(s, 'q', true); });
  const [b, ...more] = boundariesOf(m.root());
  assert.equal(more.length, 0);
  assert.deepEqual(linesOf(m.sheet()).map((l) => [l.id, l.end2Id]), [['l', b.entry.id]]);
}

// ... and one of them that went with its Node is back with it.
{
  const m = open(sheetOf({ end1Id: 'a', end2Id: 'b' }, { end1Id: 'x', end2Id: 'c' })), was = clone(m.sheet());
  m.edit((s) => { deleteTopics(s.rootTopic, ['x']); });
  const again = { ...clone(was), relationships: clone(m.sheet().relationships) } as RawSheet;
  putLinesBack(again, linesGone(was, m.sheet()));
  assert.deepEqual(again.relationships, was.relationships);
}

// Lines without an id (of another tool) are lines of their own, there and back.
{
  const m = open(sheetOf({ end1Id: 'a', end2Id: 'c' }, { end1Id: 'x', end2Id: 'y' }));
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(m.sheet(), 'p')!)).sheets[0];
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id }); });
  m.edit((s) => { assert.ok(bringIn(s, 'p', clone(page))); });
  assert.deepEqual((m.sheet().relationships as Json[]).map((l) => l.end1Id), ['x', 'a']);
}

// A line to something this build does not know as an end stays in the map too when its other end moves out with a door.
{
  const s = sheetOf(line('l', 'x', 'Z'));
  s.zones = [{ id: 'Z' }];
  const m = open(s);
  m.edit((x) => { takeBranches(x, 'x'); setDoor(findTopic(x.rootTopic, 'x')!, { file: 'X.forma', id: 'r' }); });
  m.edit((x) => { takeBranches(x, 'q'); setDoor(findTopic(x.rootTopic, 'q')!, { file: 'Q.forma', id: 'r' }); });
  assert.deepEqual(m.lines(), ['l']);
}

// Branches put into a file that exists and taken out again (the save failed): its own lines stay, also one that waits in both.
{
  const sent = branchesOf({ id: 's', rootTopic: node('root', node('p', node('d1'), node('d2'))), relationships: [] }, 'p')!;
  sent.relationships = [line('both', 'gone1', 'gone2'), line('theirs', 'o', 'o2', { title: 'old' })];
  const there: RawSheet = { id: 't', rootTopic: node('r', node('o'), node('o2')), relationships: [line('own', 'o', 'away'), line('both', 'gone1', 'gone2'), line('theirs', 'o', 'o2', { title: 'new' })] };
  addBranches(there, clone(sent));
  takeByIds(there, ['d1', 'd2']);
  assert.deepEqual(linesOf(there).map((l) => l.title ?? l.id), ['own', 'both', 'new']);
}

// Two devices, a line to the door p in q: one moves q's branches out, and the line with them; the other changes the line.
// The change is kept in a copy. (With a door of an older Forma, which does not say what went, the line waits in both files.)
for (const old of [false, true]) {
  const s = sheetOf(line('l', 'x', 'c')), root = s.rootTopic;
  root.children!.attached = [node('q', ...attached(findTopic(root, 'q')!), findTopic(root, 'p')!)];
  const m = open(s);
  m.edit((x) => { takeBranches(x, 'p'); setDoor(findTopic(x.rootTopic, 'p')!, { file: 'P.forma', id: 'r' }); });
  if (old) delete findTopic(m.root(), 'p')!.formaEnds;
  const base = docWith(clone(m.sheet())), changed = clone(base);
  (changed.sheets[0].relationships as Json[])[0].title = 'why';
  assert.deepEqual(branchesOf(m.sheet(), 'q')!.relationships.map((l) => l.id), ['l']);
  m.edit((x) => { takeBranches(x, 'q'); setDoor(findTopic(x.rootTopic, 'q')!, { file: 'Q.forma', id: 'r2' }); });
  assert.deepEqual(m.lines(), old ? ['l'] : []);
  const moved = docWith(clone(m.sheet()));
  for (const [mine, theirs] of [[moved, changed], [changed, moved]]) {
    const got = mergeMaps(base, mine, theirs, 'theirs');
    if (old) assert.deepEqual([linesOf(got.doc.sheets[0]).map((l) => l.title), got.clashes], [['why'], []]);
    else assert.deepEqual([linesIn(got.doc.sheets[0]), got.keep], [[], [theirs === changed ? 'theirs' : 'mine']]);
  }
}

// A line that waits for a door goes with its other end, and is back (waiting) with it: by the Undo of a change behind a
// door, and in a merge where the other device changed that Node.
{
  const m = open(sheetOf(line('l', 'y', 'c'), line('m', 'x', 'c')));
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: 'r' }); });
  const base = docWith(clone(m.sheet())), renamed = clone(base);
  findTopic(renamed.sheets[0].rootTopic, 'y')!.title = 'changed';
  m.edit((s) => { deleteTopics(s.rootTopic, ['y']); s.relationships = []; });
  const went = linesGone(base.sheets[0], m.sheet()), again = clone(base.sheets[0]);
  again.relationships = [];
  putLinesBack(again, went);
  assert.deepEqual(linesIn(again), ['l', 'm']);
  for (const later of ['mine', 'theirs'] as const) assert.deepEqual(linesIn(mergeMaps(base, docWith(clone(m.sheet())), renamed, later).doc.sheets[0]), ['l'], 'not m, which was taken away by itself');
}

// ... until its other end is deleted, or the door is one no more.
// (Then it goes to the Node the door was: C5.)
for (const how of ['end', 'door'] as const) {
  const m = open(sheetOf(line('across', 'y', 'c')));
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: 'r' }); });
  assert.deepEqual(m.lines(), ['across']);
  m.edit((s) => { if (how === 'end') deleteTopics(s.rootTopic, ['y']); else clearDoor(findTopic(s.rootTopic, 'p')!); });
  assert.deepEqual(between(m.sheet()), how === 'end' ? [] : ['across y-p'], how);
}

// A line an older Forma left with one end goes at the next edit; one whose end is something this build does not know as
// an end, or that names none, stays as it is.
{
  const s = sheetOf(line('broken', 'x', 'gone'), line('good', 'x', 'y'), line('zone', 'x', 'z1'), { id: 'free', end1Id: 'x' });
  s.zones = [{ id: 'z1' }];
  const m = open(s);
  assert.deepEqual(m.lines(), ['broken', 'free', 'good', 'zone'], 'opening changes nothing');
  m.edit((x) => { findTopic(x.rootTopic, 'x')!.title = 'other'; });
  assert.deepEqual(m.lines(), ['free', 'good', 'zone']);
}

// Two devices by chance: one also moves branches to files, both rename, drag, delete and connect. When the two are merged and
// all doors are brought back, a line (also a new one) is there, once, at its ends, when both of those are there.
{
  let seed = 0;
  const next = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  for (let run = 1; run <= 300; run++) {
    seed = run;
    const all = ['a', 'b', 'c', 'x', 'x1', 'y', 'n', 'p', 'q', 'f'];
    const base = docWith(sheetOf(...Array.from({ length: 8 }, (_, i) => line(`l${i}`, all[next(all.length)], all[next(all.length)])).filter((l) => l.end1Id !== l.end2Id)));
    const steps: string[] = [], files = new Map<string, RawSheet>(), made = linesOf(base.sheets[0]).map((l) => clone(l));
    const device = (name: string, moves: boolean): XmindDoc => {
      const m = open(clone(base.sheets[0]));
      for (let i = next(4); i >= 0; i--) {
        const nodes = topicsIn(m.root()).map((t) => t.id).filter((id) => id !== 'root'), id = nodes[next(nodes.length)], to = nodes[next(nodes.length)], what = next(moves ? 6 : 4);
        if (!id) break;
        if (what === 0) m.host.change(() => { findTopic(m.root(), id)!.title += ` ${name}`; return ''; });
        else if (what === 1) { if (doorOf(findTopic(m.root(), to)!)) continue; m.host.change(() => moveTopics(m.root(), [id], to, next(3))); }
        else if (what === 2) { if (topicsIn(findTopic(m.root(), id)!).some((t) => doorOf(t))) continue; m.edit((s) => { deleteTopics(s.rootTopic, [id]); }); }
        else if (what === 3) { if (id === to) continue; m.edit((s) => { addLine(s, id, to, `${name}${i}`); }); made.push(line(`${name}${i}`, id, to)); }
        else {
          if (!canMoveOut(m.root(), id) || moveRefusal(m.root(), id) !== null) continue;
          const page = fileWith(readMap(newFormaPage()), id, clone(branchesOf(m.sheet(), id)!)).sheets[0], key = `${id}-${i}.forma`;
          m.edit((s) => { takeBranches(s, id); setDoor(findTopic(s.rootTopic, id)!, { file: key, id: page.rootTopic.id }); });
          files.set(key, page);
        }
        steps.push(`${name} ${['renames', 'drags', 'deletes', 'connects', 'moves out', 'moves out'][what]} ${id}${what === 1 || what === 3 ? ` to ${to}` : ''}`);
      }
      // (A new one that went again on its own device, with an end that was deleted there, is no line.)
      const has = new Set([m.sheet(), ...files.values()].flatMap(linesIn));
      for (let i = made.length - 1; i >= 0; i--) if (String(made[i].id).startsWith(name) && !has.has(String(made[i].id))) made.splice(i, 1);
      return docWith(clone(m.sheet()));
    };
    const one = device('one', true), two = device('two', false);
    for (const later of ['mine', 'theirs'] as const) for (const [mine, theirs] of [[one, two], [two, one]]) {
      const say = `run ${run} (${later}, ${mine === one ? 'one' : 'two'} is mine): ${steps.join(', ')}`;
      const merged = mergeMaps(clone(base), clone(mine), clone(theirs), later), m = open(clone(merged.doc.sheets[0]));
      // (A new one between two Nodes that both went to a file on the other device is left out, and said: that map is kept in a copy.)
      const left = (l: Json): boolean => String(l.id).startsWith('two') && merged.clashes.some((c) => c.what === 'moved') && merged.keep.includes(mine === two ? 'mine' : 'theirs');
      for (;;) {
        const door = topicsIn(m.root()).find((t) => doorOf(t));
        if (!door) break;
        m.edit((s) => { assert.ok(bringIn(s, door.id, clone(files.get(doorOf(door)!.file)!)), say); });
      }
      const there = endsIn([m.root()]), nodes = topicsIn(m.root()).map((t) => t.id);
      assert.equal(new Set(nodes).size, nodes.length, `${say}: no Node twice`);
      const at = (l: Json): string => `${String(l.id)} ${[l.end1Id, l.end2Id].map((id) => (findTopic(m.root(), String(id)) ? id : there.has(String(id)) ? 'Boundary' : 'nowhere')).join('-')}`;
      const want = made.filter((l) => there.has(String(l.end1Id)) && there.has(String(l.end2Id)) && !left(l)).map(at).sort();
      assert.deepEqual(linesOf(m.sheet()).map(at).sort().filter((l, i, a) => want.includes(l) || a.indexOf(l) !== i), want, say);
    }
  }
}

// Two note boxes with a line kept between them, copied: the copies have a line of their own, whichever is opened first; a
// copy never has one to an original.
for (const both of [true, false]) {
  const m = open(sheetOf(line('l', 'a', 'x')));
  m.edit((s) => { turnIntoNote(s, 'p'); });
  m.edit((s) => { turnIntoNote(s, 'q'); });
  let made: string[] = [];
  m.edit((s) => { const clip = copyTopics(s, both ? ['p', 'q'] : ['p']); made = paste(s, ['root'], clip); });
  for (const id of [...made, 'q', 'p']) m.edit((s) => { assert.ok(turnIntoMap(s, id, true).length > 0); });
  const at = (id: unknown): string => `${id === 'a' || id === 'x' ? 'the' : 'copy of'} ${findTopic(m.root(), String(id))!.title}`;
  assert.deepEqual(linesOf(m.sheet()).map((l) => [at(l.end1Id), at(l.end2Id)]), [['the A', 'the X'], ...(both ? [['copy of A', 'copy of X']] : [])]);
}

// The central Node of a map that became a page: its line stays in the file, and is right again when the map is back.
{
  const m = open(sheetOf(line('toCentre', 'n', 'root')));
  m.edit((s) => { turnIntoPage(s.rootTopic, [], new Date(0)); });
  assert.deepEqual(m.lines(), ['toCentre']);
  m.edit((s) => { turnBack(s.rootTopic); });
  assert.deepEqual(m.lines(), ['toCentre']);
}

// Two devices: one deletes a Node (its line goes with it), the other changes that Node, so it stays: its line does too.
// Not one the first device removed by itself, nor one whose end is really gone.
{
  const base = docWith(sheetOf(line('one', 'x', 'a', { title: 'why' }), line('two', 'y', 'a')));
  const change = (f: (s: RawSheet) => void): XmindDoc => { const m = open(clone(base.sheets[0])); m.edit(f); return docWith(clone(m.sheet())); };
  const deletes = change((s) => { deleteTopics(s.rootTopic, ['x', 'y']); });
  const renames = change((s) => { findTopic(s.rootTopic, 'x')!.title = 'changed'; });
  assert.deepEqual(linesIn(deletes.sheets[0]), []);
  for (const later of ['mine', 'theirs'] as const) {
    for (const [mine, theirs] of [[deletes, renames], [renames, deletes]]) {
      const s = mergeMaps(base, mine, theirs, later).doc.sheets[0];
      assert.ok(findTopic(s.rootTopic, 'x') && !findTopic(s.rootTopic, 'y'));
      assert.deepEqual(s.relationships, [line('one', 'x', 'a', { title: 'why' })]);
    }
  }
  const removed = change((s) => { s.relationships = (s.relationships as Json[]).slice(1); });
  assert.deepEqual(linesIn(mergeMaps(base, removed, renames, 'theirs').doc.sheets[0]), ['two'], 'a line taken away by itself stays away');
}

// Many edits in a row, by chance: every line has both its ends after each; one goes only when an end of it went; one
// whose ends are both back from a note is back too; Undo to the start gives the start.
{
  let seed = 0;
  const next = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  for (let run = 1; run <= 150; run++) {
    seed = run;
    const all = ['a', 'b', 'c', 'x', 'x1', 'y', 'n', 'p', 'q', 'f'];
    const lines = Array.from({ length: 8 }, (_, i) => line(`l${i}`, all[next(all.length)], all[next(all.length)])).filter((l) => l.end1Id !== l.end2Id);
    const m = open(sheetOf(...lines));
    const start = JSON.stringify(m.sheet().relationships);
    const steps: string[] = [];
    for (let i = 0; i < 12; i++) {
      const nodes = [...endsIn([m.root()])].filter((id) => id !== 'root' && findTopic(m.root(), id)), id = nodes[next(nodes.length)] ?? 'root', to = nodes[next(nodes.length)] ?? 'root';
      const was = clone(m.sheet());
      const [what, act] = ([
        ['delete', (s: RawSheet) => deleteTopics(s.rootTopic, [id])],
        ['move', (s: RawSheet) => moveTopics(s.rootTopic, [id], to, next(3))],
        ['float', (s: RawSheet) => floatTopics(s.rootTopic, [id], [{ x: 9, y: 9 }])],
        ['cut and paste', (s: RawSheet) => { const clip = cut(s, [id]); return paste(s, [findTopic(s.rootTopic, to) ? to : 'root'], clip)[0] ?? ''; }],
        ['copy', (s: RawSheet) => duplicate(s, [id])[0] ?? null],
        ['note', (s: RawSheet) => turnIntoNote(s, [id])[0] ?? null],
        ['map', (s: RawSheet) => turnIntoMap(s, id, true)[0] ?? null],
        ['boundary', (s: RawSheet) => addBoundaries(s.rootTopic, [id], () => `f${run}x${i}`)[0] ?? null],
        ['no boundary', (s: RawSheet) => { const b = boundariesOf(s.rootTopic); return b.length > 0 && removeBoundary(s.rootTopic, b[next(b.length)].key) ? '' : null; }],
        ['a line out of the note', (s: RawSheet) => { const t = findTopic(s.rootTopic, id)!, text = noteText(t).split('\n'); if (!t.notes || text.length < 2) return null; text.splice(next(text.length), 1); setNoteText(t, text.join('\n')); return id; }],
        ['restore', (s: RawSheet) => restoreKept(s, id)[0] ?? null],
        ['wip', (s: RawSheet) => { findTopic(s.rootTopic, id)!.formaTask = { status: 'wip' }; return id; }],
      ] as const)[next(12)];
      m.host.change(() => act(m.sheet()));
      steps.push(`${what} ${id} ${to}`);
      const say = `run ${run}: ${steps.join(', ')}`;
      const place = placesOf(m.sheet()), there = endsIn([m.root()]), had = linesIn(was), have = m.lines(), before = placesOf(was);
      for (const l of m.sheet().relationships as Json[]) assert.ok(place(l.end1Id) && place(l.end2Id), `${say}: ${String(l.id)} has both ends`);
      assert.equal(new Set(have).size, have.length, `${say}: no line twice`);
      // One goes only when what it was drawn to went, or when nobody saw it (both its ends in one note).
      for (const l of (was.relationships as Json[]).filter((x) => had.includes(String(x.id)) && !have.includes(String(x.id)))) {
        const [a, b] = [before(l.end1Id)!, before(l.end2Id)!];
        assert.ok(!there.has(a) || !there.has(b) || a === b, `${say}: ${String(l.id)} went with an end`);
      }
      for (const t of topicsIn(m.root())) assert.equal(keptOf(t)?.links, undefined, `${say}: no line is kept in a note`);
    }
    while (m.host.canUndo) m.host.undo();
    assert.equal(JSON.stringify(m.sheet().relationships), start, `run ${run}: ${steps.join(', ')}, all undone`);
  }
}

// ---------------------------------------------------------------- moved about (C5)

// Cut and paste in the same map is a move: the lines to what stayed are there again, as they were. In another map only those inside come.
{
  const lines = [line('out', 'x1', 'a', { title: 'why', formaLine: { color: 2 } }), line('in', 'x', 'x1'), line('frame', 'x', 'f'), line('other', 'y', 'c')];
  const m = open(sheetOf(...lines)), was = clone(m.sheet().relationships) as Json[];
  let clip = copyTopics(m.sheet(), []);
  m.edit((s) => { clip = cut(s, ['x']); });
  assert.deepEqual(m.lines(), ['other']);
  const later = clone(clip);
  m.edit((s) => { paste(s, ['p'], clip); });
  const byId = (l: Json[]): Json[] => [...l].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  assert.deepEqual(byId(m.sheet().relationships as Json[]), byId(was));
  m.edit((s) => { paste(s, ['q'], clip); });
  assert.equal(m.lines().length, 5, 'a second paste is a copy: only the line inside');
  const other = open({ id: 'o', rootTopic: node('r2', node('o1')) });
  other.edit((s) => { paste(s, ['o1'], later); });
  assert.deepEqual(between(other.sheet()), ['in x-x1']);
  // What a line went to was taken away before the paste: the line does not come.
  const gone = open(sheetOf(line('out', 'x', 'a')));
  gone.edit((s) => { clip = cut(s, ['x']); });
  gone.edit((s) => { deleteTopics(s.rootTopic, ['a']); });
  gone.edit((s) => { paste(s, ['p'], clip); });
  assert.deepEqual(gone.lines(), []);
}

// The same on empty space, for several things, for a note box and for a door that have ends put away in them.
{
  const m = open(sheetOf(line('note', 'n', 'x1'), line('l', 'a', 'y'), line('two', 'x', 'n')));
  m.edit((s) => { turnIntoNote(s, 'x'); });
  assert.deepEqual(between(m.sheet()), ['l a-y', 'note n-x', 'two x-n']);
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(m.sheet(), 'p')!)).sheets[0];
  m.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id }); });
  assert.deepEqual(between(m.sheet()), ['l p-y', 'note n-x', 'two x-n']);
  let clip = copyTopics(m.sheet(), []);
  m.edit((s) => { clip = cut(s, ['x', 'p']); });
  assert.deepEqual(m.lines(), []);
  m.edit((s) => { pasteFloating(s, clip, { x: 0, y: 500 }); });
  assert.deepEqual(between(m.sheet()), ['l p-y', 'note n-x', 'two x-n']);
  m.edit((s) => { turnIntoMap(s, 'x', true); });
  m.edit((s) => { assert.ok(bringIn(s, 'p', clone(page))); });
  assert.deepEqual(between(m.sheet()), ['l a-y', 'note n-x1', 'two x-n']);
}

// Ctrl+D of two things copies the lines between them, once; a copy of a door has the line itself, not what is behind it.
{
  const m = open(sheetOf(line('l', 'a', 'x1', { title: 'why' }), line('in', 'x', 'x1'), line('out', 'y', 'n')));
  let made: string[] = [];
  m.edit((s) => { made = duplicate(s, ['p', 'x']); });
  assert.deepEqual(m.lines().length, 5);
  const copy = linesOf(m.sheet()).filter((l) => l.title === 'why')[1], [p2, x2] = made.map((id) => findTopic(m.root(), id)!);
  assert.deepEqual([copy.end1Id, copy.end2Id], [attached(p2)[0].id, attached(x2)[0].id]);
  const d = open(sheetOf(line('l', 'a', 'y')));
  d.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: 'r' }); });
  d.edit((s) => { made = duplicate(s, ['p', 'y']); });
  assert.deepEqual(between(d.sheet()).sort(), ['l p-y', `${String(linesOf(d.sheet())[1].id)} ${made[0]}-${made[1]}`].sort());
}

// A line of the note was taken out of the text, or the Node behind the door was deleted there: its line is at the note's
// Node, or at what was the door, where it was drawn. A line inside, which nobody saw, goes with its end.
{
  const m = open(sheetOf(line('l', 'a', 'y', { title: 'why' }), line('in', 'a', 'b')));
  delete findTopic(m.root(), 'p')!.boundaries;
  m.edit((s) => { turnIntoNote(s, 'p'); });
  assert.deepEqual(between(m.sheet()), ['in p-p', 'l p-y']);
  m.edit((s) => { const p = findTopic(s.rootTopic, 'p')!; setNoteText(p, noteText(p).split('\n').filter((t) => !/\bA\b/.test(t)).join('\n')); });
  assert.deepEqual(between(m.sheet()), ['in p-p', 'l p-y'], 'typing in the note changes nothing');
  m.edit((s) => { turnIntoMap(s, 'p', true); });
  assert.deepEqual(between(m.sheet()), ['l p-y']);
  m.host.undo();
  assert.deepEqual(between(m.sheet()), ['in p-p', 'l p-y']);

  const d = open(sheetOf(line('l', 'c', 'y'), line('m', 'b', 'x')));
  const page = open(fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(d.sheet(), 'p')!)).sheets[0]);
  d.edit((s) => { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.root().id }); });
  assert.deepEqual(between(d.sheet()), ['l p-y', 'm p-x']);
  page.edit((s) => { deleteTopics(s.rootTopic, ['c']); });
  d.edit((s) => { assert.ok(bringIn(s, 'p', clone(page.sheet()))); });
  assert.deepEqual(between(d.sheet()), ['l p-y', 'm b-x']);
  assert.ok(!('formaEnds' in findTopic(d.root(), 'p')!));
}

// A door in a branch that moves out, or that becomes a note: the line is drawn to the outer one, and comes back step by step.
{
  const m = open(sheetOf(line('l', 'x1', 'n')));
  const take = (from: ReturnType<typeof open>, id: string): RawSheet => {
    const page = fileWith(readMap(newFormaPage()), id, clone(branchesOf(from.sheet(), id)!)).sheets[0];
    from.edit((s) => { takeBranches(s, id); setDoor(findTopic(s.rootTopic, id)!, { file: `${id}.forma`, id: page.rootTopic.id }); });
    return page;
  };
  const x = take(m, 'x');
  assert.deepEqual(between(m.sheet()), ['l x-n']);
  m.edit((s) => { turnIntoNote(s, 'q'); });
  assert.deepEqual(between(m.sheet()), ['l q-n']);
  m.edit((s) => { turnIntoMap(s, 'q', true); });
  assert.deepEqual(between(m.sheet()), ['l x-n']);
  const q = take(m, 'q');
  assert.deepEqual(between(m.sheet()), ['l q-n']);
  assert.deepEqual(linesIn(q), []);
  m.edit((s) => { assert.ok(bringIn(s, 'q', clone(q))); });
  assert.deepEqual(between(m.sheet()), ['l x-n']);
  m.edit((s) => { assert.ok(bringIn(s, 'x', clone(x))); });
  assert.deepEqual(between(m.sheet()), ['l x1-n']);
}

// By hand: a line drawn to a note box is one between the box and the other thing.
{
  const m = open(sheetOf(line('l', 'a', 'y')));
  m.edit((s) => { turnIntoNote(s, 'p'); });
  assert.equal(lineBetween(m.sheet(), 'y', 'p'), 'l');
  assert.equal(lineBetween(m.sheet(), 'y', 'a'), null);
}

// Two devices: one puts branches away (a note box, a file of their own) while the other connects something in them. The
// new line is drawn to the note or the door, and goes to its Node once that is back.
for (const how of ['note', 'door'] as const) {
  const base = docWith(sheetOf()), out = open(clone(base.sheets[0])), other = open(clone(base.sheets[0]));
  const page = fileWith(readMap(newFormaPage()), 'P', clone(branchesOf(out.sheet(), 'p')!)).sheets[0];
  out.edit((s) => {
    if (how === 'note') turnIntoNote(s, 'p');
    else { takeBranches(s, 'p'); setDoor(findTopic(s.rootTopic, 'p')!, { file: 'P.forma', id: page.rootTopic.id }); }
  });
  other.edit((s) => { addLine(s, 'y', 'c', 'l'); addLine(s, 'y', 'f', 'm'); });
  for (const later of ['mine', 'theirs'] as const) for (const [mine, theirs] of [[out, other], [other, out]]) {
    const r = mergeMaps(clone(base), docWith(clone(mine.sheet())), docWith(clone(theirs.sheet())), later);
    assert.deepEqual([between(r.doc.sheets[0]), r.clashes, r.keep], [['l y-p', 'm y-p'], [], []], `${how} ${later}`);
    const m = open(clone(r.doc.sheets[0]));
    m.edit((s) => { if (how === 'note') turnIntoMap(s, 'p', true); else assert.ok(bringIn(s, 'p', clone(page))); });
    assert.deepEqual(between(m.sheet()), ['l y-c', 'm y-f'], `${how} ${later}`);
  }
}

// Two devices: one deletes a Node, the other connects it meanwhile, or writes on its line. The Node stays deleted and the
// line goes with it; with words on it, that side's map is kept in a copy.
for (const [words, was] of [['', false], ['why', false], ['why', true]] as const) {
  const base = docWith(sheetOf(...(was ? [line('l', 'y', 'c')] : []))), deletes = open(clone(base.sheets[0])), connects = open(clone(base.sheets[0]));
  deletes.edit((s) => { deleteTopics(s.rootTopic, ['c']); });
  connects.edit((s) => { if (!was) addLine(s, 'y', 'c', 'l'); if (words) wordLine(s, 'l', words, () => ''); });
  for (const later of ['mine', 'theirs'] as const) {
    const r = mergeMaps(clone(base), docWith(clone(deletes.sheet())), docWith(clone(connects.sheet())), later);
    assert.deepEqual(linesIn(r.doc.sheets[0]), []);
    assert.ok(!findTopic(r.doc.sheets[0].rootTopic, 'c'));
    assert.deepEqual([r.clashes.map((c) => c.title), r.keep], words ? [['why'], ['theirs']] : [[], []]);
  }
}

// Two devices: one cuts a branch and puts it elsewhere, the other writes on its line: it is the same line.
{
  const base = docWith(sheetOf(line('l', 'x1', 'a'))), moves = open(clone(base.sheets[0])), writes = open(clone(base.sheets[0]));
  let clip = copyTopics(moves.sheet(), []);
  moves.edit((s) => { clip = cut(s, ['x']); });
  moves.edit((s) => { paste(s, ['p'], clip); });
  writes.edit((s) => { wordLine(s, 'l', 'why', () => ''); });
  const r = mergeMaps(base, docWith(clone(moves.sheet())), docWith(clone(writes.sheet())), 'mine');
  assert.deepEqual([linesOf(r.doc.sheets[0]).map((l) => l.title), r.clashes], [['why'], []]);
}

// ---------------------------------------------------------------- one line, by hand (C3)

{
  let made = 0;
  const id = (): string => `new${++made}`;
  // A damaged file: two lines of one id, one with none, one that ends nowhere.
  const s = sheetOf(line('1', 'a', 'x'), line('1', 'b', 'x'), { end1Id: 'c', end2Id: 'y' }, { id: 'z', end1Id: 'c' });
  const [one, two, none, ...rest] = [...namedLines(s).keys()];
  assert.deepEqual([one, two, rest], ['1', "1'", []], 'each has a name of its own; one without two ends has none');
  assert.equal(lineBetween(s, 'x', 'a'), '1', 'whichever way it runs');
  assert.equal(lineBetween(s, 'x', 'a', '1'), null);
  assert.equal(lineBetween(s, 'a', 'b'), null);
  assert.equal(wordLine(s, two, 'why', id), two);
  assert.equal(wordLine(s, two, 'why', id), null, 'the same words: nothing changed');
  assert.deepEqual(linesOf(s).map((l) => l.title), [undefined, 'why', undefined, undefined], 'only the second');
  assert.equal(attachLine(s, two, 'to', 'b', id), null, 'not to itself');
  assert.equal(attachLine(s, two, 'from', 'y', id), two);
  assert.deepEqual([linesOf(s)[1].end1Id, linesOf(s)[1].end2Id, linesOf(s)[1].title], ['y', 'x', 'why']);
  assert.equal(attachLine(s, none, 'to', 'a', id), 'new1', 'one without an id gets one, or its name would change with it');
  assert.equal(namedLines(s).get('new1')!.end2Id, 'a');
  assert.equal(wordLine(s, two, '', id), two);
  assert.ok(!('title' in linesOf(s)[1]), 'no words: no title left');
  assert.equal(removeLine(s, two), true);
  assert.equal(removeLine(s, two), false);
  assert.deepEqual(linesOf(s).map((l) => l.id), ['1', 'new1', 'z']);
  addLine(s, 'n', 'f', 'last');
  assert.deepEqual(linesOf(s)[3], { id: 'last', end1Id: 'n', end2Id: 'f' });
}

// A new note with a line to it (the dot let go on empty space): left empty it is gone without a trace, typed in it is one undo step with its line.
for (const lines of [[], [line('1', 'a', 'x')]]) {
  const start = sheetOf(...lines);
  if (lines.length === 0) delete start.relationships;
  const w = open(start), before = clone(w.sheet());
  const begin = () => w.host.beginNewNote((s) => { (s.rootTopic.children!.detached as RawTopic[]).push({ id: 'new', title: '' }); addLine(s, 'q', 'new', 'l'); return 'new'; })!;
  w.host.dropNewNote(begin());
  assert.deepEqual(w.sheet(), before, 'nothing is left of it, no empty list either');
  const pending = begin();
  findTopic(w.root(), 'new')!.title = 'words';
  w.host.commitNewNote(pending);
  assert.ok(w.lines().includes('l') && findTopic(w.root(), 'new'));
  w.host.undo();
  assert.deepEqual(w.sheet(), before, 'one undo takes both');
}

// Its look (C4): `formaLine` holds only what was changed by hand, over XMind's own `style`, which is left as it is.
{
  const id = (): string => 'new';
  const style = { properties: { 'line-color': '#E32C2D', 'arrow-begin-class': 'org.xmind.arrowShape.triangle', 'arrow-end-class': 'org.xmind.arrowShape.none' } };
  const s = sheetOf(line('plain', 'a', 'b'), line('theirs', 'b', 'c', { style }));
  const of = (key: string): Json => namedLines(s).get(key)!;
  assert.deepEqual(chosenLook(of('plain')), { arrows: 'end', colour: null, bent: false });
  assert.deepEqual(chosenLook(of('theirs')), { arrows: undefined, colour: undefined, bent: false }, 'none of the menu\'s');
  // What a line shows anyway writes nothing.
  assert.equal(arrowLine(s, 'plain', 'end', id), null);
  assert.equal(colourLine(s, 'plain', null, id), null);
  assert.equal(bendLine(s, 'plain', null, id), null);
  assert.deepEqual(of('plain'), line('plain', 'a', 'b'));
  assert.equal(arrowLine(s, 'plain', 'both', id), 'plain');
  assert.equal(colourLine(s, 'plain', 3, id), 'plain');
  bendLine(s, 'plain', { x: 10.123, y: -4 }, id);
  assert.deepEqual(of('plain').formaLine, { arrow: 'both', color: 3, bend: { x: 10.1, y: -4 } });
  assert.deepEqual(lookOf(of('plain')), { arrows: [true, true], colour: '#3d7fd6', bend: { x: 10.1, y: -4 } });
  // Back to what it was: the field goes with its last value.
  arrowLine(s, 'plain', 'end', id);
  colourLine(s, 'plain', null, id);
  bendLine(s, 'plain', null, id);
  assert.deepEqual(of('plain'), line('plain', 'a', 'b'));
  // Over XMind's: grey and one arrow have to be written there; XMind's own stays.
  colourLine(s, 'theirs', null, id);
  arrowLine(s, 'theirs', 'end', id);
  assert.deepEqual(of('theirs'), line('theirs', 'b', 'c', { style, formaLine: { color: null, arrow: 'end' } }));
  assert.deepEqual(chosenLook(of('theirs')), { arrows: 'end', colour: null, bent: false });
  // Another end: the bend was for the two it was between.
  bendLine(s, 'theirs', { x: 1, y: 2 }, id);
  attachLine(s, 'theirs', 'to', 'x', id);
  assert.deepEqual(of('theirs').formaLine, { color: null, arrow: 'end' });
  // Values that are none of ours count as not there.
  assert.deepEqual(lookOf(line('1', 'a', 'b', { formaLine: { arrow: 'toString', color: -1, bend: { x: 'far', y: 0 } } })), { arrows: [false, true], colour: null, bend: null });
  assert.deepEqual(lookOf(line('1', 'a', 'b', { formaLine: 'no' })), { arrows: [false, true], colour: null, bend: null });
  // A line with no id gets one with the first change.
  const bare = sheetOf({ end1Id: 'a', end2Id: 'b' });
  assert.equal(colourLine(bare, [...namedLines(bare).keys()][0], 1, id), 'new');
  // It goes along with copies and comes back from a note box as it was.
  const m = open(sheetOf(line('1', 'x', 'x1', { formaLine: { color: 2, bend: { x: 5, y: 6 } } })));
  m.edit((s) => { duplicate(s, ['x']); });
  assert.deepEqual(linesOf(m.sheet()).map((l) => l.formaLine), [{ color: 2, bend: { x: 5, y: 6 } }, { color: 2, bend: { x: 5, y: 6 } }]);
}

// ---------------------------------------------------------------- the review of PR 517

/** Moves the branches of [id] in [from] to a file of their own. */
const moveOut = (from: ReturnType<typeof open>, id: string): RawSheet => {
  const page = fileWith(readMap(newFormaPage()), id, clone(branchesOf(from.sheet(), id)!)).sheets[0];
  from.edit((s) => { takeBranches(s, id); setDoor(findTopic(s.rootTopic, id)!, { file: `${id}.forma`, id: page.rootTopic.id }); });
  return page;
};

// Two devices: one moves branches out with a door in them; the other brought that door back and dragged its Node away: it stays.
{
  const start = open(sheetOf(line('l', 'x1', 'n')));
  const x = moveOut(start, 'x'), base = docWith(clone(start.sheet()));
  const one = open(clone(base.sheets[0])), two = open(clone(base.sheets[0]));
  moveOut(one, 'q');
  two.edit((s) => { assert.ok(bringIn(s, 'x', clone(x))); });
  two.edit((s) => { moveTopics(s.rootTopic, ['x1'], 'p', 0); });
  for (const later of ['mine', 'theirs'] as const) for (const [mine, theirs] of [[one, two], [two, one]]) {
    const r = mergeMaps(clone(base), docWith(clone(mine.sheet())), docWith(clone(theirs.sheet())), later).doc.sheets[0];
    assert.ok(findTopic(r.rootTopic, 'x1'), later);
    assert.deepEqual(between(r), ['l x1-n'], later);
  }
}

// A line of the note that was taken out of the text but waits (it had a status): its line is drawn to the note's Node, and
// goes to the Node itself with Restore.
{
  const s = sheetOf(line('l', 'a', 'y'));
  findTopic(s.rootTopic, 'a')!.formaTask = { status: 'wip' };
  const m = open(s);
  m.edit((x) => { turnIntoNote(x, 'p'); });
  m.edit((x) => { const p = findTopic(x.rootTopic, 'p')!; setNoteText(p, noteText(p).split('\n').filter((t) => !/\bA\b/.test(t)).join('\n')); });
  m.edit((x) => { turnIntoMap(x, 'p', true); });
  assert.deepEqual(between(m.sheet()), ['l p-y']);
  m.edit((x) => { assert.deepEqual(restoreKept(x, 'p'), ['a']); });
  assert.deepEqual(between(m.sheet()), ['l a-y']);
}

// Ctrl+D of a note with a door folded away in it, and what the line from behind that door goes to: the copies have a line too.
{
  const m = open(sheetOf(line('l', 'x1', 'n')));
  moveOut(m, 'x');
  m.edit((s) => { turnIntoNote(s, 'q'); });
  let made: string[] = [];
  m.edit((s) => { made = duplicate(s, ['q', 'n']); });
  assert.deepEqual(between(m.sheet()).map((l) => l.split(' ')[1]).sort(), ['q-n', `${made[0]}-${made[1]}`].sort());
}

// A Node cut in the door's file and pasted in this map is behind that door no more: deleted here, its line goes with it.
{
  const m = open(sheetOf(line('l', 'x1', 'a'))), page = open(moveOut(m, 'x'));
  let clip = copyTopics(page.sheet(), []);
  page.edit((s) => { clip = cut(s, ['x1']); });
  m.edit((s) => { paste(s, ['p'], clip); });
  assert.deepEqual(between(m.sheet()), ['l x1-a']);
  m.edit((s) => { deleteTopics(s.rootTopic, ['x1']); });
  assert.deepEqual(between(m.sheet()), []);
  m.host.undo();
  assert.deepEqual(between(m.sheet()), ['l x1-a']);
}

// The same line that waits, while its note is folded into a larger one and opened again, or shows an .md: Restore still brings the line to it.
for (const how of ['larger note', 'md as a note', 'md as nodes'] as const) {
  const s = sheetOf(line('l', 'x1', 'n'));
  findTopic(s.rootTopic, 'x1')!.formaTask = { status: 'wip' };
  attached(findTopic(s.rootTopic, 'x')!).push(node('x2'));
  const m = open(s);
  m.edit((x) => { turnIntoNote(x, 'x'); });
  m.edit((x) => { const t = findTopic(x.rootTopic, 'x')!; setNoteText(t, noteText(t).split('\n').filter((l) => !/\bX1\b/.test(l)).join('\n')); });
  if (how !== 'md as a note') m.edit((x) => { turnIntoMap(x, 'x', true); });
  if (how === 'larger note') { m.edit((x) => { turnIntoNote(x, 'q'); }); assert.deepEqual(between(m.sheet()), ['l q-n']); m.edit((x) => { turnIntoMap(x, 'q', true); }); }
  else {
    // (As "Turn into Markdown file" leaves it: the store writes the field itself.)
    const now = m.sheet(), t = findTopic(now.rootTopic, 'x')!, was = clone(now);
    t.formaDoc = { file: 'X.md', view: how === 'md as a note' ? 'note' : 'tree' };
    settleLines(now, was);
    assert.deepEqual(between(now), ['l x-n'], how);
    delete t.formaDoc;
    if (how === 'md as a note') m.edit((x) => { turnIntoMap(x, 'x', true); });
  }
  m.edit((x) => { assert.deepEqual(restoreKept(x, 'x'), ['x1'], how); });
  assert.deepEqual(between(m.sheet()), ['l x1-n'], how);
}

// Two devices each bring another Node back from behind one door: no conflict, and the door lists neither.
{
  const start = open(sheetOf()), page = moveOut(start, 'p'), base = docWith(clone(start.sheet()));
  const back = (id: string): XmindDoc => {
    const file = open(clone(page)), m = open(clone(base.sheets[0]));
    let clip = copyTopics(file.sheet(), []);
    file.edit((s) => { clip = cut(s, [id]); });
    m.edit((s) => { paste(s, ['q'], clip); });
    return docWith(clone(m.sheet()));
  };
  const r = mergeMaps(base, back('a'), back('b'), 'mine');
  assert.deepEqual([r.clashes, r.keep, findTopic(r.doc.sheets[0].rootTopic, 'p')!.formaEnds], [[], [], ['c', 'f']]);
}

// A free Boundary cut with a note and pasted on a Node does not come: nor does the line between the two.
{
  const m = open(sheetOf(line('l', 'fr', 'n')));
  m.edit((s) => { detachedOf(s.rootTopic).push({ id: 'fr', title: 'Frame', formaFrame: { width: 50, height: 50 }, position: { x: 900, y: 900 } }); });
  moveOut(m, 'x');
  let clip = copyTopics(m.sheet(), []);
  m.edit((s) => { clip = cut(s, ['fr', 'n']); });
  m.edit((s) => { paste(s, ['y'], clip); });
  assert.ok(findTopic(m.root(), 'n') && !findTopic(m.root(), 'fr'));
  assert.deepEqual(m.lines(), []);
}

// A door or a note box cut in the door's file and pasted in this map holds what is put away in it, not the outer door any more.
for (const how of ['door', 'note'] as const) {
  const m = open(sheetOf(line('l', 'x1', 'n')));
  if (how === 'door') moveOut(m, 'x'); else m.edit((s) => { turnIntoNote(s, 'x'); });
  const q = open(moveOut(m, 'q'));
  assert.deepEqual(between(m.sheet()), ['l q-n']);
  let clip = copyTopics(q.sheet(), []);
  q.edit((s) => { clip = cut(s, ['x']); });
  m.edit((s) => { paste(s, ['c'], clip); });
  assert.deepEqual([between(m.sheet()), findTopic(m.root(), 'q')!.formaEnds], [['l x-n'], ['y']], how);
  m.edit((s) => { deleteTopics(s.rootTopic, ['x']); });
  assert.deepEqual(between(m.sheet()), [], how);
}

console.log('connectors: ok');
