// The note menu as data (src/note/actions.ts): what each kind of topic offers, and that
// "Turn into one node" and "Back to note" give back the same text. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { drawnAsNote, isNoteAt, noteActions, noteOf, noteText, srcOf, textToNote } from './index';
import { NOTE_ACTIONS } from './actions';
import { NOTE_SAMPLES } from '../note.samples';
import { isReference, setReference, statusOf } from '../board/model';

function sheetWith(topics: RawTopic[]): RawSheet {
  const root: RawTopic = { id: 'root', title: 'Central' };
  topics.forEach((t, i) => { t.position = { x: 0, y: i * 200 }; });
  root.children = { detached: topics };
  return { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
}

const keys = (s: RawSheet, id: string): string[] => noteActions(s.rootTopic, id).map((a) => a.key);
const act = (s: RawSheet, id: string, key: string, ids?: string[]): string | null =>
  noteActions(s.rootTopic, id).find((a) => a.key === key)!.run(s, id, ids);

// One list: each action has its own key, and the list keeps its order.
assert.deepEqual(NOTE_ACTIONS.map((a) => a.key), ['split', 'map', 'paragraphs', 'topic', 'note']);

// Every note, whatever it holds, offers "Turn into one node" and never "Back to note".
for (const s of NOTE_SAMPLES) {
  const note = textToNote(s.text);
  const sheet = sheetWith([note]);
  assert.ok(isNoteAt(sheet.rootTopic, note.id), s.name);
  const offered = keys(sheet, note.id);
  assert.ok(offered.includes('topic'), `${s.name}: turn into one node`);
  assert.ok(!offered.includes('note'), `${s.name}: already a note`);
}
console.log('ok - every note offers Turn into one node');

// What each kind of note offers: map needs structure, paragraphs need two lines.
{
  const cases: [string, string[]][] = [
    ['Remember to call', ['topic']], // one line
    ['one wrapped paragraph that has no list heading or indent at all', ['topic']],
    ['Title\nsecond line', ['split', 'paragraphs', 'topic']], // lines, no structure
    ['Shopping\n1. Apples\n2. Pears', ['split', 'map', 'paragraphs', 'topic']],
  ];
  for (const [text, want] of cases) {
    const note = textToNote(text);
    const sheet = sheetWith([note]);
    assert.deepEqual(keys(sheet, note.id), want, text);
  }
}
console.log('ok - each note offers what is valid for it');

// Turn into one node: one ordinary topic whose title is all of the text (no note, so no note icon: everything is seen
// in the Node itself); Back to note gives it back exactly.
for (const s of NOTE_SAMPLES) {
  const note = textToNote(s.text);
  const sheet = sheetWith([note]);
  const before = noteText(note);
  assert.equal(act(sheet, note.id, 'topic'), note.id, s.name);
  const t = findTopic(sheet.rootTopic, note.id)!;
  assert.equal(t.title, before, `${s.name}: the whole text is the title`);
  assert.equal(t.notes, undefined, `${s.name}: nothing is put away in a note`);
  assert.equal(t.formaNote, false, `${s.name}: marked as a Node made from a note`);
  assert.ok(!isNoteAt(sheet.rootTopic, note.id), `${s.name}: an ordinary topic now`);
  assert.equal(attached(t).length, 0);
  assert.deepEqual(keys(sheet, note.id), ['note'], `${s.name}: only Back to note is left`);
  assert.equal(act(sheet, note.id, 'note'), note.id, s.name);
  assert.ok(isNoteAt(sheet.rootTopic, note.id), `${s.name}: a note again`);
  assert.equal(noteText(findTopic(sheet.rootTopic, note.id)!), before, `${s.name}: same text`);
}
console.log('ok - Turn into one node keeps everything in the title, and Back to note gives the text back exactly');

// A Node made so is drawn as its note box was when its text holds what a title's lines cannot draw; words and pictures
// alone are drawn as any title is. A title typed in the map with "- " stays as typed.
for (const [text, want] of [
  ['Just words', false],
  ['sad\n![[shot.png|300x168]]', false],
  ['A **bold** line\n\nand another', false],
  ['# Head\nwords', true],
  ['Shopping\n- milk\n- eggs', true],
  ['- [ ] call', true],
  ['```\ncode\n```', true],
  ['Head\n\tindented', true],
  ['Head\nlinked line ^k3x9ab\nmore', true],
] as [string, boolean][]) {
  const note = textToNote(text);
  const sheet = sheetWith([note]);
  assert.equal(drawnAsNote(note), false, `${text}: a note box itself`);
  act(sheet, note.id, 'topic');
  assert.equal(drawnAsNote(findTopic(sheet.rootTopic, note.id)!), want, text);
  assert.equal(drawnAsNote({ id: 'typed', title: text }), false, `${text}: typed in the map`);
}
// A Node turned by 0.5.4 to 0.5.13 (first line the title, the rest its note) stays as it was.
assert.equal(drawnAsNote({ id: 'old', title: '# Head', notes: { plain: { content: '- a' } }, formaNote: false }), false);
console.log('ok - a Node made from a note is drawn as the note only where titles cannot draw it');

// A note that came from a map is not offered "one topic" (Back to note folds the parts first);
// a map and its parts offer Back to note.
{
  const note = textToNote('Plan\n- a\n- b');
  const sheet = sheetWith([note]);
  assert.equal(act(sheet, note.id, 'map'), note.id);
  assert.ok(srcOf(findTopic(sheet.rootTopic, note.id)!));
  assert.deepEqual(keys(sheet, note.id), ['note']);
  act(sheet, note.id, 'note');
  assert.equal(noteText(findTopic(sheet.rootTopic, note.id)!), 'Plan\n- a\n- b');
}
console.log('ok - a map made from a note offers only Back to note');

// Not notes: the root offers nothing, a child topic with no children offers nothing,
// a floating plain topic offers Back to note (it becomes a note).
{
  const kid: RawTopic = { id: 'kid', title: 'Child' };
  const floating: RawTopic = { id: 'fl', title: 'Free topic' };
  const sheet = sheetWith([floating]);
  sheet.rootTopic.children!.attached = [kid];
  assert.deepEqual(keys(sheet, 'root'), []);
  assert.deepEqual(keys(sheet, 'kid'), []);
  assert.deepEqual(keys(sheet, 'fl'), ['note']);
  assert.equal(act(sheet, 'fl', 'note'), 'fl');
  assert.ok(isNoteAt(sheet.rootTopic, 'fl'));
  assert.equal(noteText(findTopic(sheet.rootTopic, 'fl')!), 'Free topic');
  const parent: RawTopic = { id: 'p', title: 'Parent', children: { attached: [{ id: 'c', title: 'c' }] } } as RawTopic;
  sheet.rootTopic.children!.attached!.push(parent);
  assert.deepEqual(keys(sheet, 'p'), ['note']);
}
console.log('ok - topics that are not notes offer only what fits');

// A mixed note (paragraphs and lists): the whole note converts, nothing is left as a note box,
// and Back to note gives the same text. Turn into mind map nests a list under the paragraph above it;
// Turn each paragraph into a node keeps list items flat.
{
  const text = NOTE_SAMPLES.find((s) => s.name === 'mixed paragraphs and lists')!.text;
  const title = (t: RawTopic): string => t.title ?? '';
  const kids = (t: RawTopic): string[] => attached(t).map(title);
  for (const key of ['map', 'paragraphs'] as const) {
    const note = textToNote(text);
    const sheet = sheetWith([note]);
    assert.ok(keys(sheet, note.id).includes(key), key);
    const made = noteActions(sheet.rootTopic, note.id).find((a) => a.key === key)!;
    assert.equal(made.run(sheet, note.id), note.id);
    const tops = (sheet.rootTopic.children!.detached as RawTopic[]);
    for (const top of tops) {
      assert.ok(!isNoteAt(sheet.rootTopic, top.id), `${key}: "${title(top)}" is not a note box`);
      const all = (t: RawTopic): RawTopic[] => [t, ...attached(t).flatMap(all)];
      for (const x of all(top)) assert.ok(!isNoteAt(sheet.rootTopic, x.id), `${key}: "${title(x)}" is not a note box`);
    }
    if (key === 'map') {
      // Paragraphs are topics, a list nests under the paragraph right above it.
      assert.deepEqual(tops.map(title), ['Weekly plan', 'Groceries:', 'The second paragraph is a sentence.', 'Work', 'A closing paragraph.']);
      assert.deepEqual(kids(tops[1]), ['milk', 'eggs']);
      assert.deepEqual(kids(tops[3]), ['Email Sam', 'Finish report']);
      assert.equal(noteOf(tops[2]), 'It has two lines.');
    } else {
      // List items stand beside the paragraph, one topic each.
      assert.deepEqual(tops.map(title), ['Weekly plan', 'Groceries:', 'milk', 'eggs', 'The second paragraph is a sentence.', 'Work', 'Email Sam', 'Finish report', 'A closing paragraph.']);
      assert.ok(tops.every((t) => attached(t).length === 0));
    }
    // Back to note with every part selected gives the whole note again, exactly.
    const last = tops[tops.length - 1];
    assert.ok(noteActions(sheet.rootTopic, last.id).some((a) => a.key === 'note'));
    assert.equal(act(sheet, last.id, 'note', tops.map((t) => t.id)), note.id);
    assert.equal(noteText(findTopic(sheet.rootTopic, note.id)!), text, `${key}: back to note is exact`);
    assert.equal((sheet.rootTopic.children!.detached as RawTopic[]).length, 1);
  }
}
console.log('ok - a mixed note converts whole: no note box left, Back to note exact');

// The same on every sample, both ways: no note box left behind, and the text comes back exactly.
for (const s of NOTE_SAMPLES) {
  for (const key of ['map', 'paragraphs'] as const) {
    const note = textToNote(s.text);
    const sheet = sheetWith([note]);
    const a = noteActions(sheet.rootTopic, note.id).find((x) => x.key === key);
    if (!a) continue;
    a.run(sheet, note.id);
    const tops = sheet.rootTopic.children!.detached as RawTopic[];
    const all = (t: RawTopic): RawTopic[] => [t, ...attached(t).flatMap(all)];
    for (const x of tops.flatMap(all)) assert.ok(!isNoteAt(sheet.rootTopic, x.id), `${s.name} (${key}): "${x.title}" left as a note box`);
    const back = tops[tops.length - 1];
    assert.equal(act(sheet, back.id, 'note', tops.map((t) => t.id)), note.id);
    assert.equal(noteText(findTopic(sheet.rootTopic, note.id)!), s.text, `${s.name} (${key}): exact`);
  }
}
console.log('ok - every sample converts whole both ways and comes back exactly');

// Split into Nodes: a batch of tasks, a line each, becomes that many Nodes side by side.
{
  const title = (t: RawTopic): string => t.title ?? '';
  const tops = (s: RawSheet): RawTopic[] => s.rootTopic.children!.detached as RawTopic[];
  const text = 'buy milk\ncall the bank\n- [x] send the form\n\nbook a table';
  // A note box: floating Nodes, one below another.
  const note = textToNote(text);
  const sheet = sheetWith([note]);
  assert.equal(act(sheet, note.id, 'split'), note.id);
  assert.deepEqual(tops(sheet).map(title), ['buy milk', 'call the bank', 'send the form', 'book a table']);
  assert.ok(tops(sheet).every((t) => attached(t).length === 0 && !isNoteAt(sheet.rootTopic, t.id)), 'no line under another, no note box');
  assert.equal(statusOf(tops(sheet)[2]), 'done', 'a ticked line stays done');
  assert.deepEqual(tops(sheet).map((t) => (t.position as { y: number }).y), [0, 64, 128, 192]);
  assert.equal(act(sheet, tops(sheet)[0].id, 'note', tops(sheet).map((t) => t.id)), note.id);
  assert.equal(noteText(findTopic(sheet.rootTopic, note.id)!), text, 'Back to note is exact');

  // A captured Node in a branch (first line its title, the rest its note): siblings in its place, its marks on the first.
  const caught: RawTopic = { id: 'c', title: 'buy milk', labels: ['home'], notes: { plain: { content: 'call the bank\nbook a table' } } };
  const s2 = sheetWith([]);
  s2.rootTopic.children = { attached: [{ id: 'inbox', title: 'Inbox', children: { attached: [caught, { id: 'z', title: 'later' }] } }] };
  assert.equal(act(s2, 'c', 'split'), 'c');
  const inbox = findTopic(s2.rootTopic, 'inbox')!;
  assert.deepEqual(attached(inbox).map(title), ['buy milk', 'call the bank', 'book a table', 'later']);
  assert.deepEqual(attached(inbox)[0].labels, ['home']);
  assert.ok(attached(inbox).every((t) => t.notes === undefined));

  // Reference material split apart is all still Reference: none of its lines becomes a task.
  const ref: RawTopic = { id: 'r', title: 'one\ntwo\nthree' };
  setReference(ref, true);
  const s5 = sheetWith([ref]);
  act(s5, 'r', 'split');
  assert.deepEqual(tops(s5).map(isReference), [true, true, true]);

  // Lines typed into a title count too.
  const s3 = sheetWith([{ id: 't', title: 'one\ntwo' }]);
  assert.equal(act(s3, 't', 'split'), 't');
  assert.deepEqual(tops(s3).map(title), ['one', 'two']);

  // Indented lines are side by side too; a heading keeps its lines under it.
  const s4 = sheetWith([textToNote('# Work\n- report\n  - draft\n# Home\n- dishes')]);
  act(s4, tops(s4)[0].id, 'split');
  assert.deepEqual(tops(s4).map((t) => [title(t), attached(t).map(title)]), [['Work', ['report', 'draft']], ['Home', ['dishes']]]);

  // Nothing to split: one line, blank lines only around it, or Nodes under it already.
  for (const t of [textToNote('one line'), { id: 'a', title: 'one', notes: { plain: { content: '  \n ' } } }, { id: 'b', title: 'one\ntwo', children: { attached: [{ id: 'k', title: 'kid' }] } }] as RawTopic[]) {
    assert.ok(!keys(sheetWith([t]), t.id).includes('split'), t.title);
  }
}
console.log('ok - Split into Nodes makes one Node a line, and Back to note gives the text back');
