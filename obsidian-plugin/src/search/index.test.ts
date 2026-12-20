// Searching the other Forma files of the vault (FormaIndex.searchEntries in note/linkindex.ts, searchAll in match.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { newForma, readMap, writeMap } from '../forma';
import { NOTE_FLAG, setNoteText } from '../note/model';
import { FormaIndex, type IndexSource } from '../note/linkindex';
import type { RawTopic } from '../xmind';
import { entriesIn } from './entries';
import { searchAll } from './match';

const file = (title: string, notes: string[]): Uint8Array => {
  const doc = readMap(newForma());
  const root = doc.sheets[0].rootTopic;
  root.title = title;
  root.children = { detached: notes.map((t, i): RawTopic => { const n: RawTopic = { id: `${title}${i}`, title: '' }; setNoteText(n, t); n[NOTE_FLAG] = true; return n; }) };
  return writeMap(doc, 'forma');
};

const files = new Map<string, { bytes: Uint8Array; mtime: number }>([
  ['a.forma', { bytes: file('Alpha', ['Rome\nthe colosseum']), mtime: 1 }],
  ['b.forma', { bytes: file('Beta', ['Rome trip\nflights']), mtime: 1 }],
  ['own.forma', { bytes: file('Own', ['Rome again']), mtime: 1 }],
  ['bad.forma', { bytes: new Uint8Array([1, 2, 3]), mtime: 1 }],
]);
let reads = 0;
const src: IndexSource = {
  files: () => [...files].map(([path, f]) => ({ path, mtime: f.mtime, size: f.bytes.length })),
  read: async (path) => { reads++; return files.get(path)!.bytes; },
};

// This file's hits first, then the best of the others, each with its file.
{
  const here = entriesIn(readMap(file('Own', ['Rome again'])).sheets[0].rootTopic);
  const others = [
    { path: 'a.forma', entries: entriesIn(readMap(file('Alpha', ['Visit Rome', 'Rome'])).sheets[0].rootTopic) },
    { path: 'b.forma', entries: entriesIn(readMap(file('Beta', ['Rome trip'])).sheets[0].rootTopic) },
  ];
  const hits = searchAll(here, others, 'rome');
  assert.deepEqual(hits.map((h) => [h.file ?? '', h.title]), [['', 'Rome again'], ['a.forma', 'Rome'], ['b.forma', 'Rome trip'], ['a.forma', 'Visit Rome']]);
  assert.deepEqual(searchAll(here, others, 'rome', 50, 1).map((h) => h.file ?? ''), ['', 'a.forma'], 'at most [others] from other files');
  assert.deepEqual(searchAll(here, others, ''), []);
}

async function main(): Promise<void> {
  const index = new FormaIndex(src);
  const all = await index.searchEntries('own.forma');
  assert.deepEqual(all.map((f) => f.path), ['a.forma', 'b.forma'], 'the open file and a file that cannot be read are left out');
  assert.equal(reads, 3, 'the open file is not read');
  await index.searchEntries('own.forma');
  assert.equal(reads, 3, 'a file that did not change is not read again');
  files.set('a.forma', { bytes: file('Alpha', ['Rome\nthe colosseum', 'Rome tour']), mtime: 2 });
  const again = await index.searchEntries('own.forma');
  assert.equal(reads, 4, 'a file whose version changed is read again');
  assert.equal(again[0].entries.filter((e) => e.kind === 'note').length, 2);
  // Two searches at once (typing fast) read a file once.
  files.set('a.forma', { bytes: file('Alpha', ['Rome tour']), mtime: 3 });
  const before = reads;
  await Promise.all([index.searchEntries('own.forma'), index.searchEntries('own.forma'), index.searchEntries('own.forma')]);
  assert.equal(reads - before, 1, 'overlapping searches read a changed file once');
  // The same read serves the links: nothing is read again for the places of a file the search has just read.
  const afterSearch = reads;
  assert.deepEqual((await index.all()).map((f) => f.path).sort(), ['a.forma', 'b.forma', 'own.forma'], 'links see the files the search read');
  assert.equal(reads - afterSearch, 1, 'only the open file (the search left it out) is read for the links');
  files.delete('b.forma');
  assert.deepEqual((await index.searchEntries('own.forma')).map((f) => f.path), ['a.forma'], 'a deleted file is gone');
}

main().then(() => console.log('search index ok')).catch((e) => { console.error(e); process.exit(1); });
