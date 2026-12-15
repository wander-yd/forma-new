// Note <-> map round trip, paste modes and the sample notes (note.samples.ts).
// Run with `npm test` (imported by xmind.test.ts).
//
// The note core (src/note/) keeps each topic's line as typed, so a note
// turned into a map and back is the same text: numbers, bullets, #, indents
// and blank lines all come back. These checks were "known bugs" until 0.3.21.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from './xmind';
import { readMarkdown, Block } from './note/markdown';
import { isNoteAt, noteOf, noteText, srcOf, textToTree, treeToOutline } from './note';
import { isMadeRoot } from './note/source';
import {
  canTurnIntoMap, canTurnIntoNote, copyTopics, pasteFloating, pasteIntoNote, splitBlocks, textToClipAs, turnIntoMap, turnIntoNote,
  TextPasteMode, PASTE_MODES,
} from './paste';
import { NOTE_SAMPLES, SEPARATE_SAMPLE } from './note.samples';

function sheetWith(topics: RawTopic[]): RawSheet {
  const root: RawTopic = { id: 'root', title: 'Central' };
  topics.forEach((t, i) => { t.position = { x: 0, y: i * 200 }; });
  root.children = { detached: topics };
  return { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
}

/** The text of a topic's whole branch, as the note box would show it. */
function pasteNote(text: string, mode: TextPasteMode = 'note'): { sheet: RawSheet; ids: string[] } {
  const clip = textToClipAs(text, mode);
  const sheet = sheetWith(clip.topics);
  return { sheet, ids: clip.topics.map((t) => t.id) };
}

/**
 * Note text, to a map ("Turn into mind map"), and back ("Back to note" on the
 * first part: the note's other top-level parts fold back in with it).
 */
function roundTrip(text: string): { asNote: string; roots: number; back: string } {
  const { sheet, ids } = pasteNote(text);
  const id = ids[0];
  const asNote = noteText(findTopic(sheet.rootTopic, id)!);
  const made = canTurnIntoMap(sheet.rootTopic, id) ? turnIntoMap(sheet, id) : [];
  if (made.length) {
    assert.equal(made[0], id, 'the note keeps its id');
    assert.ok(canTurnIntoNote(sheet.rootTopic, made[made.length - 1]), 'any part can go back to a note');
    assert.deepEqual(turnIntoNote(sheet, made), [id], 'back into the note it was');
    for (const p of made.slice(1)) assert.equal(findTopic(sheet.rootTopic, p), null, 'other parts fold in');
  }
  const t = findTopic(sheet.rootTopic, id)!;
  assert.equal(t.formaNote, true, 'a note again');
  return { asNote, roots: made.length, back: noteText(t) };
}

const words = (s: string): string[] => s.split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '');
const sample = (name: string): string => NOTE_SAMPLES.find((s) => s.name === name)!.text;

// ------------------------------------------------ nothing is lost, on any sample

for (const s of NOTE_SAMPLES) {
  const { back } = roundTrip(s.text);
  // Every real word (3+ letters; numbering like "1." or "ii." does not count) is
  // still there, in the same order, after a trip through a map.
  const real = (x: string): string[] => words(x).filter((w) => /^\p{L}{3,}$/u.test(w));
  const got = real(back);
  let at = 0;
  for (const w of real(s.text)) {
    const i = got.indexOf(w, at);
    assert.ok(i >= 0, `${s.name}: "${w}" kept, in order (got ${JSON.stringify(back)})`);
    at = i + 1;
  }
}
console.log('ok - note round trip: no word is lost on any sample');

// ------------------------------------------------ text that has nothing to nest comes back untouched

for (const name of ['one line']) {
  const { asNote, roots, back } = roundTrip(sample(name));
  assert.equal(asNote, sample(name), `${name}: pasted as one note, text as copied`);
  assert.equal(roots, 0, `${name}: nothing to build, so no map`);
  assert.equal(back, sample(name), `${name}: unchanged`);
}
console.log('ok - note round trip: plain text with nothing to nest stays as it is');

// Several plain paragraphs: one topic each, and back to the same text.
{
  const name = 'plain paragraphs';
  const { asNote, roots, back } = roundTrip(sample(name));
  assert.equal(asNote, sample(name), `${name}: pasted as one note, text as copied`);
  assert.equal(roots, 2, `${name}: a topic per paragraph`);
  assert.equal(back, sample(name), `${name}: unchanged`);
}
console.log('ok - note round trip: plain paragraphs become topics and come back');

// ------------------------------------------------ the map each sample makes

type Shape = string | [string, Shape[]];
function shape(ts: RawTopic[]): Shape[] {
  return ts.map((t) => {
    const n = noteOf(t);
    const name = n ? `${t.title} {${n}}` : t.title ?? '';
    const kids = attached(t);
    return kids.length ? [name, shape(kids)] : name;
  });
}

assert.deepEqual(shape(textToTree(sample('nested numbering (1. a. i.)'))), [
  ['Health', ['Environment', ['Physical health', ['Diet', 'Workout']], 'Mental health']],
  'Study',
]);
assert.deepEqual(shape(textToTree(sample('numbered list with a title line'))), [['Shopping', ['Apples', 'Pears', 'Plums']]]);
assert.deepEqual(shape(textToTree(sample('bullet list with a title line'))), [['Packing', ['socks', 'shirts', 'charger']]]);
assert.deepEqual(shape(textToTree(sample('indented lines without markers'))), [['Meeting', [['agenda', ['budget', 'hiring']], 'actions']]]);
assert.deepEqual(shape(textToTree(sample('headings with a list'))), [
  ['Plan', ['intro line', ['Week 1', ['read', 'write']], ['Week 2', ['test']]]],
]);
console.log('ok - note to map: the tree each sample builds');

// ------------------------------------------------ note -> map -> note is lossless

// "Paste as one note" keeps the text as copied, a list marker or # on the first line too.
for (const s of NOTE_SAMPLES) {
  assert.equal(roundTrip(s.text).asNote, s.text, `${s.name}: pasted as one note, the text is kept`);
}

// Every sample comes back from a map exactly as it was: numbers, bullets, #, blank lines and indents.
for (const s of NOTE_SAMPLES) {
  assert.equal(roundTrip(s.text).back, s.text, `${s.name}: back to note gives the original text`);
}

// The two that used to fail in a telling way: no numbers added, none lost.
assert.ok(!/^\s*(?:[0-9]+|[a-z])\.\s/m.test(roundTrip(sample('indented lines without markers')).back), 'no numbers added');
assert.match(roundTrip(sample('numbered list with a title line')).back, /^\s*1\.\s+Apples/m);
console.log('ok - note round trip: every sample comes back exactly');

// ------------------------------------------------ a map edited before going back to a note

/** Paste [text] as a note, turn it into a map, let [edit] change it, then Back to note. */
function editTrip(text: string, edit: (sheet: RawSheet, parts: RawTopic[]) => void): string {
  const { sheet, ids } = pasteNote(text);
  const made = turnIntoMap(sheet, ids[0]);
  // The note's own parts: a note that starts with items gets a Central Node root, and the items are its children.
  const tops = made.map((id) => findTopic(sheet.rootTopic, id)!);
  edit(sheet, tops.flatMap((t) => (isMadeRoot(srcOf(t)) ? attached(t) : [t])));
  turnIntoNote(sheet, made);
  return noteText(findTopic(sheet.rootTopic, ids[0])!);
}
const kid = (t: RawTopic, i: number): RawTopic => attached(t)[i];
const NESTED = sample('nested numbering (1. a. i.)');

// A title edited in the map keeps its line's indent and marker.
assert.equal(editTrip(NESTED, (_, [h]) => { kid(kid(h, 1), 0).title = 'Food'; }),
  NESTED.replace('i. Diet', 'i. Food'));
// A topic added at the end of a list continues its numbering and indent.
assert.equal(editTrip(NESTED, (_, [h]) => { attached(kid(h, 1)).push({ id: 'new', title: 'Sleep' }); }),
  NESTED.replace('ii. Workout', 'ii. Workout\n\t\tiii. Sleep'));
// Reordered or removed items are numbered again; the rest of the text stays.
assert.equal(editTrip(sample('numbered list with a title line'), (_, [s]) => { attached(s).reverse(); }),
  'Shopping\n1. Plums\n2. Pears\n3. Apples');
assert.equal(editTrip(NESTED, (_, [h]) => { attached(h).splice(0, 1); }),
  '1. Health\n\ta. Physical health\n\t\ti. Diet\n\t\tii. Workout\n\tb. Mental health\n2. Study');
// A child added under a topic that had none: a bullet, one tab in from a list item.
assert.equal(editTrip(sample('numbered list with a title line'), (_, [s]) => { kid(s, 0).children = { attached: [{ id: 'g', title: 'green' }] }; }),
  'Shopping\n1. Apples\n\t- green\n2. Pears\n3. Plums');
// A note edited in the map keeps its lines' indent.
assert.equal(editTrip(sample('list item with a wrapped continuation line'), (_, [s]) => { kid(s, 0).notes = { plain: { content: '(in Downloads)' } }; }),
  'Steps\n1. Open the file\n   (in Downloads)\n2. Save it');
// A topic dragged to another list takes that list's marker and indent, and its children move with it.
assert.equal(editTrip(NESTED, (_, [h, study]) => {
  const env = attached(h).splice(0, 1)[0];
  study.children = { attached: [env] };
}), '1. Health\n\ta. Physical health\n\t\ti. Diet\n\t\tii. Workout\n\tb. Mental health\n2. Study\n\t- Environment');
// Lazy Markdown numbering (1. 1. 1.) is not "fixed" when nothing changed.
assert.equal(roundTrip('Todo\n1. a thing\n1. another\n1. third').back, 'Todo\n1. a thing\n1. another\n1. third');
// Headings keep their # and a closing #, checkboxes their [ ].
assert.equal(roundTrip('# Plan #\n- [ ] read\n- [x] write').back, '# Plan #\n- [ ] read\n- [x] write');
// Upper-case and bracketed numbering is counted again in its own style.
assert.equal(editTrip('List\n(A) one\n(B) two', (_, [l]) => { attached(l).push({ id: 'n', title: 'three' }); }),
  'List\n(A) one\n(B) two\n(C) three');
console.log('ok - back to note after editing the map: markers, numbers and indents follow the edits');

// A map pasted as a mind map (no note behind it) goes back to the text it was pasted from.
{
  const { sheet, ids } = pasteNote(NESTED.split('\n2.')[0], 'map');
  turnIntoNote(sheet, ids[0]);
  assert.equal(noteText(findTopic(sheet.rootTopic, ids[0])!), NESTED.split('\n2.')[0]);
}
// A topic from inside a list goes back as its title, its lines moved to the margin.
{
  const { sheet, ids } = pasteNote(NESTED, 'map');
  const ph = attached(attached(findTopic(sheet.rootTopic, ids[0])!)[0])[1]; // Central Node > Health > Physical health
  turnIntoNote(sheet, ph.id);
  assert.equal(noteText(ph), 'Physical health\n\ti. Diet\n\tii. Workout');
}
// A copy of a map made from a note still goes back losslessly (sources travel with the topics).
{
  const { sheet, ids } = pasteNote(sample('headings with a list'));
  turnIntoMap(sheet, ids[0]);
  const [copy] = pasteFloating(sheet, copyTopics(sheet, [ids[0]]), { x: 500, y: 0 });
  turnIntoNote(sheet, copy);
  assert.equal(noteText(findTopic(sheet.rootTopic, copy)!), sample('headings with a list'));
}
// A map with no source (an Xmind file) goes back as before: a numbered outline, or plain lines.
{
  const sheet = sheetWith([{ id: 'x', title: 'X', children: { attached: [{ id: 'a', title: 'A', children: { attached: [{ id: 'b', title: 'B' }] } }] } }]);
  turnIntoNote(sheet, 'x');
  assert.equal(noteText(findTopic(sheet.rootTopic, 'x')!), 'X\n1. A\n\ta. B');
}
// OneNote's own copy (no-break space indents, tabs after markers, a zero-width space, an empty last item) comes back as pasted.
{
  const nb = '\u00a0';
  const one = `1.\tHealth\n${nb.repeat(4)}a.\tEnviroment\n${nb.repeat(4)}b.\tPhysical health\n${nb.repeat(8)}i.\tDiet\n${nb.repeat(4)}c.\u200b\tMental heath\n1.\n\nNotes after`;
  assert.equal(roundTrip(one).back, one);
}
console.log('ok - back to note: pasted maps, inner topics, copies and Xmind maps');

// ------------------------------------------------ one rule for "is it a note"

{
  const { sheet, ids } = pasteNote('Groceries\nmilk', 'note');
  assert.ok(isNoteAt(sheet.rootTopic, ids[0]), 'a pasted note is a note');
  assert.ok(!isNoteAt(sheet.rootTopic, 'root'), 'the central topic is not');
  turnIntoMap(sheet, ids[0], true);
  assert.ok(!isNoteAt(sheet.rootTopic, ids[0]), 'a map is not');
  assert.ok(!pasteIntoNote(sheet, ids[0], 'eggs'), 'so text pasted on it is not added to a note');
  const inner = attached(findTopic(sheet.rootTopic, ids[0])!)[0];
  inner.notes = { plain: { content: 'a topic with a note' } };
  assert.ok(!isNoteAt(sheet.rootTopic, inner.id), 'a topic inside a map is not, even with a note');
}
console.log('ok - one rule for "is it a note"');

// ------------------------------------------------ the four paste modes

const LIST = sample('numbered list with a title line');
{
  // one note: text kept, title is the first line
  const { sheet, ids } = pasteNote(LIST, 'note');
  assert.equal(ids.length, 1);
  assert.equal(noteText(findTopic(sheet.rootTopic, ids[0])!), LIST);
  assert.equal(attached(findTopic(sheet.rootTopic, ids[0])!).length, 0, 'one note: no child topics');
}
{
  // separate notes: two or more blank lines split
  const { sheet, ids } = pasteNote(SEPARATE_SAMPLE, 'separate');
  assert.deepEqual(splitBlocks(SEPARATE_SAMPLE), ['First note\nline two', 'Second note\n\nstill second', 'Third']);
  const texts = ids.map((id) => noteText(findTopic(sheet.rootTopic, id)!));
  // Each note keeps its blank lines, one right after its first line too (the second block has one).
  assert.deepEqual(texts, splitBlocks(SEPARATE_SAMPLE));
}
{
  // mind map: headings, lists and indents become topics
  const { sheet, ids } = pasteNote(LIST, 'map');
  assert.deepEqual(shape(ids.map((id) => findTopic(sheet.rootTopic, id)!)), [['Shopping', ['Apples', 'Pears', 'Plums']]]);
}
{
  // plain text: one note, the first line keeps its marker
  const { sheet, ids } = pasteNote('1. Apples\n2. Pears', 'plain');
  const t = findTopic(sheet.rootTopic, ids[0])!;
  assert.equal(t.title, '1. Apples');
  assert.equal(noteText(t), '1. Apples\n2. Pears');
}
for (const m of PASTE_MODES) {
  assert.deepEqual(textToClipAs('  \n\n', m.mode).topics, [], `${m.mode}: blank text pastes nothing`);
}
console.log('ok - paste modes: one note, separate notes, mind map, plain text');

// "Paste as plain text" and "Paste as one note" keep every sample exactly, the gap after the title too.
for (const s of NOTE_SAMPLES) {
  for (const mode of ['plain', 'note'] as TextPasteMode[]) {
    const { sheet, ids } = pasteNote(s.text, mode);
    assert.equal(noteText(findTopic(sheet.rootTopic, ids[0])!), s.text, `${s.name}: ${mode} keeps the text`);
  }
}
console.log('ok - paste as plain text or one note keeps the samples exactly');

// ------------------------------------------------ paste into a selected note

{
  const { sheet, ids } = pasteNote('Groceries\nmilk', 'note');
  assert.ok(pasteIntoNote(sheet, ids[0], '1. eggs\n2. bread\n'));
  const t = findTopic(sheet.rootTopic, ids[0])!;
  assert.equal(noteText(t), 'Groceries\nmilk\n1. eggs\n2. bread');
  assert.equal(attached(t).length, 0, 'text goes into the note, not under it');
  assert.ok(!pasteIntoNote(sheet, ids[0], '   \n'), 'blank text adds nothing');
}
{
  // A note that ends with a table: text with a pipe (Copy link, a sized picture) must not become a table row.
  const table = '| a | b |\n|---|---|\n| 1 | 2 |';
  for (const [tail, add] of [['', '[[#^01ABC|Trip]]'], ['', '![[pic.png|300x200]]'], ['', 'x | y'], ['\n', 'x | y'], ['\n\n', 'x | y']]) {
    const { sheet, ids } = pasteNote(table + tail, 'note');
    assert.ok(pasteIntoNote(sheet, ids[0], add));
    const text = noteText(findTopic(sheet.rootTopic, ids[0])!);
    const doc = readMarkdown(text);
    assert.deepEqual(doc.blocks.map((b) => b.type), ['table', 'blank', doc.blocks[2].type], add);
    assert.notEqual(doc.blocks[2].type, 'table', add);
    assert.equal((doc.blocks[0] as Extract<Block, { type: 'table' }>).rows.length, 2, `${add}: the table keeps its rows`);
    assert.ok(text.endsWith(`\n\n${add}`), add);
  }
  const plain = pasteNote('Groceries\nmilk', 'note');
  assert.ok(pasteIntoNote(plain.sheet, plain.ids[0], 'a | b'));
  assert.equal(noteText(findTopic(plain.sheet.rootTopic, plain.ids[0])!), 'Groceries\nmilk\na | b', 'no extra blank line after plain text');
}
console.log('ok - paste into a selected note appends the text, markers kept');

// ------------------------------------------------ outline text is stable once it is a map

for (const s of NOTE_SAMPLES) {
  const once = textToTree(s.text);
  const outline = treeToOutline(once);
  if (outline === '') continue;
  // treeToOutline's own format reads back into the same tree (titles and notes).
  assert.deepEqual(shape(textToTree(outline)), shape(once), `${s.name}: outline reads back into the same tree`);
}
console.log('ok - copy as outline reads back into the same tree for all samples');
