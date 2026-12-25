// Where a link can point, and finding a note again by its id (src/note/linkindex.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { FormaIndex, LinkPlace, hitsFor, placesIn, relinkId, titleOfId, firstPlaces } from './linkindex';
import { NOTE_FLAG, setNoteText } from './model';
import { newForma, readMap, writeMap } from '../forma';

const note = (id: string, text: string): RawTopic => { const t: RawTopic = { id, title: '' }; setNoteText(t, text); t[NOTE_FLAG] = true; return t; };
const tree = (): RawTopic => ({
  id: 'root', title: 'Trip',
  children: {
    attached: [
      { id: 'a', title: 'Day 1', children: { attached: [{ id: 'a1', title: 'Airport' }, { id: 'a2', title: '' }] } },
      { id: 'b', title: 'Day 2' },
    ],
    detached: [note('n1', '# Packing list\n- socks'), { id: 'f1', title: 'Floating node' }],
  },
});

// Every note box and node, with the nodes above it as the trail; nothing for a node with no title.
{
  const places = placesIn(tree());
  assert.deepEqual(places.map((p) => [p.id, p.title, p.trail]), [
    ['root', 'Trip', ''],
    ['a', 'Day 1', 'Trip'],
    ['a1', 'Airport', 'Trip › Day 1'],
    ['b', 'Day 2', 'Trip'],
    ['n1', 'Packing list', 'Trip'],
    ['f1', 'Floating node', 'Trip'],
  ]);
  assert.equal(titleOfId(tree(), 'a1'), 'Airport');
  assert.equal(titleOfId(tree(), 'n1'), 'Packing list');
  assert.equal(titleOfId(tree(), 'nope'), null);
}

// The search list: this file first, then other Forma files, then Obsidian notes; best match first in each part.
{
  const here: LinkPlace[] = placesIn(tree());
  const files = [
    { path: 'Plans/Japan.forma', places: [{ id: 'j1', title: 'Day 1 in Tokyo', trail: 'Japan' }, { id: 'j2', title: 'Hotels', trail: 'Japan › Day 1' }] },
  ];
  const notes = [{ path: 'Daily/Day 1 notes.md', link: 'Day 1 notes' }, { path: 'Other.md', link: 'Other' }];
  const hits = hitsFor('day 1', { here, files, notes }, 'Trips/Trip.forma');
  assert.deepEqual(hits.map((h) => [h.kind, h.label]), [
    ['here', 'Day 1'], ['here', 'Airport'], // the title starts with it, then the trail has it
    ['forma', 'Day 1 in Tokyo'], ['forma', 'Hotels'],
    ['note', 'Day 1 notes'],
  ]);
  assert.equal(hits[0].target, '#^a', 'a place in this file: no file name');
  assert.equal(hits[0].text, 'Day 1');
  assert.equal(hits[2].target, 'Plans/Japan.forma#^j1', 'a place in another file: its path');
  assert.equal(hits[2].detail, 'Japan · Japan.forma', 'the detail is the trail, then the file');
  assert.equal(hits[3].detail, 'Japan › Day 1 · Japan.forma');
  assert.equal(hits[0].detail, 'Trip', 'in this file: the trail only');
  assert.equal(hits[4].target, 'Day 1 notes', 'an Obsidian note: its link name');
  assert.equal(hits[4].text, 'Day 1 notes');
  // No words: this file's first places only.
  const first = hitsFor('', { here, files, notes }, 'Trips/Trip.forma');
  assert.ok(first.length > 0 && first.every((h) => h.kind === 'here'), 'nothing typed: this file');
  assert.ok(first.length <= 8);
  // A match anywhere in the title counts, and nothing that does not match is listed.
  assert.deepEqual(hitsFor('port', { here, files, notes }, 'x.forma').map((h) => h.label), ['Airport']);
  assert.deepEqual(hitsFor('zzz', { here, files, notes }, 'x.forma'), []);
  // The list is kept short, and each part leaves room for the others.
  const many = Array.from({ length: 100 }, (_, i) => ({ id: `i${i}`, title: `Item ${i}`, trail: '' }));
  assert.equal(hitsFor('item', { here: many, files: [], notes: [] }, 'x.forma').length, 14);
  const wide = hitsFor('item', { here: many, files: [{ path: 'F.forma', places: many }], notes: many.map((p) => ({ path: `${p.title}.md`, link: p.title })) }, 'x.forma');
  assert.deepEqual([wide.filter((h) => h.kind === 'here').length, wide.filter((h) => h.kind === 'forma').length, wide.filter((h) => h.kind === 'note').length], [14, 10, 6]);
}

// A link that names another file is made to name the right one: the id stays, only what is before # changes.
{
  const text = 'See [[Old/Trip.forma#^abc|the trip]] and [[#^abc|same]] and [[Old/Trip.forma#^other|other]] and [x](http://a)';
  assert.equal(
    relinkId(text, 'abc', 'New/Trip.forma'),
    'See [[New/Trip.forma#^abc|the trip]] and [[New/Trip.forma#^abc|same]] and [[Old/Trip.forma#^other|other]] and [x](http://a)',
  );
  assert.equal(relinkId('plain', 'abc', 'X.forma'), 'plain');
  // A path with $ in it goes in as it is.
  assert.equal(relinkId('[[#^abc|x]]', 'abc', 'Cost $&.forma'), '[[Cost $&.forma#^abc|x]]');
  assert.equal(relinkId('[[#^abc|x]]', 'abc', "A $' $1 $$.forma"), "[[A $' $1 $$.forma#^abc|x]]");
  // Only the links that name the file that failed (the same id may be meant in another file, a copy of it).
  assert.equal(
    relinkId('[[Japan.forma#^abc|a]] [[Japan copy.forma#^abc|b]] [[#^abc|c]]', 'abc', 'Trips/Japan copy.forma', 'Japan.forma'),
    '[[Trips/Japan copy.forma#^abc|a]] [[Japan copy.forma#^abc|b]] [[#^abc|c]]',
  );
  assert.equal(relinkId('[[#^abc|c]] [[A.forma#^abc|d]]', 'abc', 'B.forma', ''), '[[B.forma#^abc|c]] [[A.forma#^abc|d]]', 'the link inside the file: no file part');
  // Dropping the name (a file given back its own links).
  assert.equal(relinkId('[[A.forma#^abc|x]]', 'abc', ''), '[[#^abc|x]]');
}

// The index of the other Forma files: read once per version of a file, found again by id.
{
  const make = (id: string, title: string): Uint8Array => {
    const doc = readMap(newForma());
    doc.sheets[0].rootTopic.id = 'r';
    doc.sheets[0].rootTopic.title = 'Root';
    doc.sheets[0].rootTopic.children = { attached: [{ id, title }] };
    return writeMap(doc, 'forma');
  };
  const store = new Map<string, { bytes: Uint8Array; mtime: number }>([
    ['A.forma', { bytes: make('idA', 'In A'), mtime: 1 }],
    ['Sub/B.forma', { bytes: make('idB', 'In B'), mtime: 1 }],
    ['Broken.forma', { bytes: new Uint8Array([1, 2, 3]), mtime: 1 }],
  ]);
  let reads = 0;
  const index = new FormaIndex({
    files: () => [...store].map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })),
    read: async (path) => { reads++; return store.get(path)!.bytes; },
  });
  void (async () => {
    // A map that shows an .md: a line of it is a place of the map, found by the search too, and read again when the .md changes.
    const shows = readMap(newForma());
    shows.sheets[0].rootTopic.children = { detached: [{ id: 'box', title: 'Trip', formaNote: true, formaDoc: { file: 'Trip.md', view: 'note' }, position: { x: 0, y: 0 } }] };
    const maps = new Map([['Life.forma', writeMap(shows, 'forma')]]);
    let md: { text: string; at: number } | null = { text: 'Trip\nbook the flight ^k3x9ab\nsee [[Life.forma#^zz11|x]]\n', at: 1 }, mapReads = 0;
    const withNotes = new FormaIndex({
      files: () => [...maps].map(([path, b]) => ({ path, mtime: 1, size: b.length })), read: async (p) => { mapReads++; return maps.get(p)!; },
      note: { version: () => (md ? `${md.at}` : null), read: async () => md!.text },
    });
    assert.ok((await withNotes.places('Life.forma'))!.some((p) => p.id === 'k3x9ab' && p.line));
    assert.equal((await withNotes.find('k3x9ab', undefined, 'Life.forma'))?.path, 'Life.forma');
    assert.deepEqual((await withNotes.allRefs())[0].refs, [], 'the links in the .md are told by the app, as those of any note');
    assert.match(JSON.stringify(await withNotes.searchEntries()), /flight/);
    const reads0 = mapReads;
    await withNotes.places('Life.forma');
    assert.equal(mapReads, reads0, 'nothing changed: nothing is read');
    md = { text: 'Trip\nbook the train\n', at: 2 };
    assert.ok(!(await withNotes.places('Life.forma'))!.some((p) => p.id === 'k3x9ab'));
    assert.match(JSON.stringify(await withNotes.searchEntries()), /train/);
    md = null;
    assert.deepEqual((await withNotes.places('Life.forma'))!.filter((p) => p.id === 'box').map((p) => p.title), ['Trip'], 'not there: its name');
    const found = await index.find('idB');
    assert.deepEqual(found && [found.path, found.place.title], ['Sub/B.forma', 'In B'], 'found by id in whichever file has it');
    assert.equal(await index.find('missing'), null);
    // The same id in two files (a copy): the one the link's file name looks like wins.
    store.set('Copies/A copy.forma', { bytes: make('idA', 'Copy of A'), mtime: 1 });
    assert.equal((await index.find('idA', undefined, 'A copy.forma'))?.path, 'Copies/A copy.forma', 'the file name asked for wins');
    assert.equal((await index.find('idA', undefined, 'Nothing.forma'))?.path, 'A.forma', 'no name that fits: the first file');
    store.delete('Copies/A copy.forma');
    const after = reads;
    let listed = 0;
    const counting = new FormaIndex({ files: () => { listed++; return [...store].map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })); }, read: async (path) => store.get(path)!.bytes });
    await counting.find('missing');
    await counting.all();
    assert.equal(listed, 2, 'the list of files is taken once per search, not once per file');
    await index.find('idA');
    assert.equal(reads, after, 'a file that did not change is not read again');
    assert.equal((await index.find('idA', 'A.forma')), null, 'a file can be left out (the one that was already tried)');
    store.set('A.forma', { bytes: make('idA2', 'New in A'), mtime: 2 });
    assert.equal((await index.find('idA'))?.path, undefined, 'a changed file is read again: the old id is gone');
    assert.equal((await index.find('idA2'))?.place.title, 'New in A');
    // A line's id is short, so another file is only the one the link meant when it is the only one that has it.
    const withLine = (): Uint8Array => {
      const doc = readMap(newForma());
      doc.sheets[0].rootTopic.id = 'r';
      doc.sheets[0].rootTopic.title = 'Root';
      doc.sheets[0].rootTopic.children = { detached: [note('nl', 'Trip\nBook the flight ^k3x9ab')] };
      return writeMap(doc, 'forma');
    };
    store.set('Sub/B.forma', { bytes: withLine(), mtime: 5 });
    const one = await index.find('k3x9ab');
    assert.deepEqual(one && [one.path, one.place.title, one.place.line], ['Sub/B.forma', 'Book the flight', true], 'the only file with the line');
    store.set('Copy of B.forma', { bytes: withLine(), mtime: 5 });
    assert.equal(await index.find('k3x9ab'), null, 'two files have it: no guessing');
    assert.equal((await index.find('k3x9ab', undefined, 'Copy of B.forma'))?.path, 'Copy of B.forma', 'unless the link named one of them');
    store.delete('Copy of B.forma');
    store.set('Sub/B.forma', { bytes: make('idB', 'In B'), mtime: 6 });
    assert.deepEqual((await index.places('Sub/B.forma'))?.map((p) => p.title), ['Root', 'In B']);
    assert.equal(await index.places('Broken.forma'), null, 'a file that cannot be read has no places');
    assert.equal(await index.places('Gone.forma'), null);
    const all = await index.all();
    assert.deepEqual(all.map((f) => f.path).sort(), ['A.forma', 'Sub/B.forma'], 'the files with places');
  })().catch((e) => { console.error(e); process.exit(1); });
}

// A Node's title in the search list shows words, not the link or table-row markers it is written with.
{
  const root: RawTopic = { id: 'r', title: 'Trip', children: { attached: [
    { id: 'n1', title: 'Book [[#^01ABC|hotel]]' },
    { id: 'n2', title: '| <!--bg:yellow-->Day | Plan |' },
    { id: 'n3', title: '<!--bg:yellow-->' },
  ] } };
  assert.deepEqual(placesIn(root).slice(1).map((p) => p.title), ['Book hotel', 'Day | Plan']);
}

// One read of a file serves the links, who links here and the search, and a first read of many files rests between them.
{
  const make = (id: string, title: string): Uint8Array => {
    const doc = readMap(newForma());
    doc.sheets[0].rootTopic = { id: `r-${id}`, title, children: { attached: [{ id, title: `${title} child` }] } };
    return writeMap(doc, 'forma');
  };
  const store = new Map<string, { bytes: Uint8Array; mtime: number }>();
  for (let i = 0; i < 6; i++) store.set(`F${i}.forma`, { bytes: make(`id${i}`, `File ${i}`), mtime: 1 });
  let reads = 0, rests = 0, held = false;
  const shared = new FormaIndex({
    files: () => [...store].map(([path, v]) => ({ path, mtime: v.mtime, size: v.bytes.length })),
    read: async (path) => { reads++; if (held) throw new Error('locked'); return store.get(path)!.bytes; },
    rest: () => { rests++; return new Promise((done) => { setTimeout(done, 0); }); },
  });
  void (async () => {
    // Links first (no search yet): the files are read, and not made into search entries.
    await shared.allRefs();
    assert.equal(reads, 6);
    assert.equal(rests, 6, 'a first read of many files lets the page breathe after each file it parsed');
    await shared.allRefs();
    assert.equal(rests, 6, 'a read of nothing new rests no more');
    // The first search reads each file once more, only for its entries; after that nothing is read for an unchanged file.
    await shared.searchEntries();
    assert.equal(reads, 12, 'the first search makes the entries');
    await shared.all(); await shared.allRefs(); await shared.searchEntries();
    assert.equal(reads, 12, 'links, who-links and search share the reads of an unchanged file');
    // A changed file: callers of one kind at the same time read it once; the links do not make entries nobody asked for.
    store.set('F2.forma', { bytes: make('id2b', 'File 2 again'), mtime: 2 });
    const [a1, a2, c] = await Promise.all([shared.all(), shared.all(), shared.allRefs()]);
    assert.equal(reads, 13, 'a changed file is read once for the callers at the same time');
    assert.ok(a1.find((f) => f.path === 'F2.forma')!.places.some((p) => p.id === 'id2b'));
    assert.equal(a2.length, 6);
    assert.equal(c.length, 6);
    const [s1, s2] = await Promise.all([shared.searchEntries(), shared.searchEntries()]);
    assert.equal(reads, 14, 'the search reads the changed file once more, only for its entries');
    assert.ok(s1.find((f) => f.path === 'F2.forma')!.entries.some((e) => e.title === 'File 2 again'));
    assert.equal(s2.length, 6);
    assert.ok(shared.peek('F2.forma')!.some((p) => p.id === 'id2b'), 'the places are kept');
    // A read for links and a search at the same time, whichever ends last: the file keeps its entries.
    store.set('F1.forma', { bytes: make('id1c', 'File 1 third'), mtime: 3 });
    const before = reads;
    await Promise.all([shared.searchEntries(), shared.all()]);
    const settled = reads;
    assert.ok(settled - before <= 2);
    await shared.searchEntries();
    assert.equal(reads, settled, 'the entries are not lost when the links read ends last');
    // A file the search reads first gives its places too.
    store.set('F5.forma', { bytes: make('id5b', 'File 5 again'), mtime: 2 });
    await shared.searchEntries();
    const afterFirst = reads;
    assert.ok((await shared.all()).find((f) => f.path === 'F5.forma')!.places.some((p) => p.id === 'id5b'));
    assert.equal(reads, afterFirst, 'one read served both');
    // The tasks (the Tasks tab): known at once for what was read for them, read once more per file for the rest, and kept beside the entries.
    assert.deepEqual(shared.tasksNow().map((f) => f.tasks), Array.from({ length: 6 }, () => undefined), 'nobody asked for them yet');
    const got: string[] = [];
    await shared.readTasks(['F0.forma', 'gone.forma', 'F1.forma', 'F2.forma'], (path, tasks) => { got.push(`${path} ${tasks?.top.id}`); return got.length < 2; });
    assert.deepEqual(got, ['F0.forma r-id0', 'F1.forma r-id1c'], 'a file that is gone is passed over, and the reader can stop');
    assert.equal(reads, afterFirst + 2);
    assert.deepEqual(shared.tasksNow().map((f) => f.tasks !== undefined), [true, true, false, false, false, false]);
    store.set('F0.forma', { bytes: new Uint8Array([1, 2, 3]), mtime: 9 });
    assert.equal(shared.tasksNow()[0].tasks, undefined, 'a newer version is not read yet');
    await Promise.all([shared.readTasks(['F0.forma', 'F3.forma'], () => true), shared.searchEntries(), shared.all()]);
    assert.equal(shared.tasksNow()[0].tasks, null, 'one that cannot be read');
    const all = reads;
    await shared.searchEntries(); await shared.readTasks(['F0.forma', 'F1.forma', 'F3.forma'], () => true);
    assert.equal(reads, all, 'neither the entries nor the tasks are lost, whichever read ends last');
    // A file that another program holds for a moment is read again the next time, though it did not change.
    store.set('F4.forma', { bytes: make('id4', 'File 4'), mtime: 3 });
    held = true;
    const seen: boolean[] = [];
    for (let i = 0; i < 2; i++) { await shared.readTasks(['F4.forma'], (_path, tasks) => { seen.push(tasks !== null); return true; }); held = false; assert.equal(shared.tasksNow()[4].tasks === undefined, i === 0); }
    assert.deepEqual(seen, [false, true]);
  })().then(() => console.log('shared index ok'), (e) => { console.error(e); process.exit(1); });
}

// Quick capture with nothing typed after "[[": the first places of the master map, each naming the file.
{
  const hits = firstPlaces('Plans/Life.forma', [{ id: 'r', title: 'Life', trail: '' }, { id: 'k', title: 'Trip', trail: 'Life' }, { id: 'l', title: 'a line', trail: 'Life', line: true }]);
  assert.deepEqual(hits.map((h) => [h.target, h.text, h.detail]), [['Plans/Life.forma#^r', 'Life', 'Life.forma'], ['Plans/Life.forma#^k', 'Trip', 'Life · Life.forma']]);
}

// A note's first line is its name: the search lists the note once, not the line beside it.
{
  const root: RawTopic = { id: 'root', title: 'Trip', children: { detached: [note('n1', 'Packing list\nsocks Packing')] } };
  let n = 0;
  const hits = hitsFor('pack', { here: placesIn(root, true), files: [], notes: [] }, 'Trip.forma', () => `new${n++}`);
  assert.deepEqual(hits.map((h) => h.label), ['Packing list', 'socks Packing']);
}
