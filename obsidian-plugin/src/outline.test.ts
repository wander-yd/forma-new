// Smart paste (src/note/, src/paste.ts). Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from './xmind';
import { expandTabs, layoutTree } from './layout';
import { formatsToMarkdown } from './clipboard-format';
import { hasStructure, isNoteAt, isNoteBox, setNote, noteOf, noteText, setNoteText, textToMap, textToNote, textToTree, treeToOutline } from './note';
import {
  TopicClipboard, canTurnIntoMap, canTurnIntoNote, outlineText, pasteFloating, splitBlocks, stackFloating, textToNoteClip,
  turnIntoMap, turnIntoNote, textToClipAs, isPasteMode, pasteIntoNote,
} from './paste';

/** A tree as nested [title, children] for easy comparing; notes shown as "title {note}". */
type T = string | [string, T[]];
function shape(ts: RawTopic[]): T[] {
  return ts.map((t) => {
    const n = noteOf(t);
    const name = n ? `${t.title} {${n}}` : t.title ?? '';
    const kids = attached(t);
    return kids.length ? [name, shape(kids)] : name;
  });
}

const HEALTH = [
  '1. Health',
  '\ta. Enviroment',
  '\tb. Physical health',
  '\t\ti. Diet',
  '\t\tii. workout',
  '\tc. Mental heath',
].join('\n');
const HEALTH_TREE: T[] = [['Health', ['Enviroment', ['Physical health', ['Diet', 'workout']], 'Mental heath']]];

// The Health list from OneNote (tabs), and the same list with spaces.
assert.deepEqual(shape(textToTree(HEALTH)), HEALTH_TREE);
assert.deepEqual(shape(textToTree(HEALTH.replace(/\t/g, '   '))), HEALTH_TREE, 'any indent width');
console.log('ok - smart paste: Health list');

// The indent was lost: the numbering style decides (1. → a. → i., back up to 2.).
assert.deepEqual(shape(textToTree('1. Health\na. Diet\ni. Less sugar\nii. More veg\nb. Workout\n2. Study')),
  [['Health', [['Diet', ['Less sugar', 'More veg']], 'Workout']], 'Study']);
// "i." after "h." is a letter, not a roman one.
assert.deepEqual(shape(textToTree('a. A\nb. B\nc. C\nd. D\ne. E\nf. F\ng. G\nh. H\ni. I')).length, 9);
console.log('ok - smart paste: numbering without indents');

// Levels are relative: only ## headings are the top level.
assert.deepEqual(shape(textToTree('## Health\n- Diet\n- Workout\n## Study\n- Exam')),
  [['Health', ['Diet', 'Workout']], ['Study', ['Exam']]]);
// # then ### with no ##: no empty level in between.
assert.deepEqual(shape(textToTree('# Life\n### Health\n### Study\n# Work')),
  [['Life', ['Health', 'Study']], 'Work']);
// # with mixed numbering depths.
assert.deepEqual(shape(textToTree('# Life\n1. Health\n   a. Diet\n      i. Less sugar\n2. Study')),
  [['Life', [['Health', [['Diet', ['Less sugar']]]], 'Study']]]);
// A deeper heading after a list closes the list.
assert.deepEqual(shape(textToTree('# A\n- a1\n  - a11\n## B\n- b1')),
  [['A', [['a1', ['a11']], ['B', ['b1']]]]]);
console.log('ok - smart paste: relative heading levels');

// A paragraph is a topic of its own (under the heading above), its extra lines its note; a list right after it nests under it.
assert.deepEqual(shape(textToTree([
  '## Health',
  'I want to sleep better this month.',
  '',
  'Groceries:',
  '- milk',
  '  semi-skimmed',
  '- eggs',
  '',
  'Back to the heading.',
].join('\n'))), [['Health', ['I want to sleep better this month.', ['Groceries:', ['milk {semi-skimmed}', 'eggs']], 'Back to the heading.']]]);
// A plain title line before a list is its parent.
assert.deepEqual(shape(textToTree('Today\n- gym\n- read')), [['Today', ['gym', 'read']]]);
// Checkboxes and Word/OneNote deeper bullets.
assert.deepEqual(shape(textToTree('• one\no\ttwo\n§\tthree\n- [ ] four')), [['one', [['two', ['three']]]], 'four']);
console.log('ok - smart paste: notes and leads');

// No structure: one paragraph is one topic (first line the title, the rest its note); several paragraphs, one topic each.
assert.deepEqual(shape(textToTree('agenda backlog\nsprint backlog')), ['agenda backlog {sprint backlog}']);
assert.deepEqual(shape(textToTree('agenda backlog\nsprint backlog\n\nbacklog\nWIP')),
  ['agenda backlog {sprint backlog}', 'backlog {WIP}']);
assert.deepEqual(shape(textToTree('Just one line')), ['Just one line']);
assert.deepEqual(textToTree('  \n\n'), []);
// Forma's / Xmind's own copy (indents, no markers) nests by indent.
assert.deepEqual(shape(textToTree('A\n\tA1\n\t\tA1x\n\tA2')), [['A', [['A1', ['A1x']], 'A2']]]);
console.log('ok - smart paste: plain text');

// A floating note keeps the text as it is, "# " / "1. " on its first line too.
{
  const n = textToNote(`\n${HEALTH}\n`);
  assert.equal(n.title, '1. Health');
  assert.equal(noteText(n), HEALTH);
  assert.equal(noteOf(n), HEALTH.split('\n').slice(1).join('\n'));
  assert.deepEqual(n.notes, { plain: { content: noteOf(n) } }, 'Xmind note format');
}
// Turn into mind map on unstructured text: one child per line.
assert.deepEqual(shape(textToMap('Board\nBacklog\nWIP')), [['Board', ['Backlog', 'WIP']]]); // one block: a topic per line
assert.deepEqual(shape(textToMap('Board\nBacklog\n\nDone')), ['Board {Backlog}', 'Done']); // several paragraphs: one topic each
console.log('ok - smart paste: notes');

// Copy as outline: 1. / a. / i. / -, notes under their topic; reads back the same.
{
  const tree = textToTree('# Life\n1. Health\n   a. Diet\n      i. Less sugar\n         - no soda\n            later\n2. Study');
  const text = treeToOutline(tree);
  assert.equal(text, [
    '1. Life',
    '\ta. Health',
    '\t\ti. Diet',
    '\t\t\t- Less sugar',
    '\t\t\t\t- no soda',
    '\t\t\t\t\tlater',
    '\tb. Study',
  ].join('\n'));
  assert.deepEqual(shape(textToTree(text)), shape(tree), 'round trip');
}
console.log('ok - copy as outline');

function sheet(): RawSheet {
  return {
    id: 's',
    rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }] } },
    relationships: [],
  };
}

// Canvas paste: other apps' text becomes one floating note; on a topic, a tree.
{
  const s = sheet();
  const cb = new TopicClipboard();
  const made = pasteFloating(s, cb.get(HEALTH, true)!, { x: 300, y: 40 });
  assert.equal(made.length, 1);
  const note = findTopic(s.rootTopic, made[0])!;
  assert.equal(note.title, '1. Health');
  assert.deepEqual(note.position, { x: 300, y: 40 });
  assert.deepEqual(shape(cb.get(HEALTH)!.topics), HEALTH_TREE);

  // Turn into mind map: same topic, same place, now a tree.
  assert.ok(canTurnIntoMap(s.rootTopic, note.id));
  assert.ok(!canTurnIntoMap(s.rootTopic, 'root'));
  assert.deepEqual(turnIntoMap(s, note.id), [note.id]);
  assert.deepEqual(shape([note]), HEALTH_TREE);
  assert.deepEqual(note.position, { x: 300, y: 40 });
  assert.equal(note.notes, undefined);

  // A line to a topic inside stays when the branch folds back into a note, and is drawn to the note (connectors.ts placesOf).
  const diet = attached(attached(note)[1])[0];
  s.relationships = [{ id: 'r', end1Id: 'a', end2Id: diet.id }, { id: 'r2', end1Id: 'a', end2Id: note.id }];
  assert.ok(canTurnIntoNote(s.rootTopic, note.id));
  assert.deepEqual(turnIntoNote(s, note.id), [note.id]);
  assert.equal(attached(note).length, 0);
  assert.equal(noteText(note), HEALTH, 'the note comes back as it was pasted');
  assert.deepEqual((s.relationships as { id: string }[]).map((r) => r.id), ['r', 'r2']);

  // ...and back into the same tree.
  turnIntoMap(s, note.id);
  assert.deepEqual(shape([note]), HEALTH_TREE);
  assert.equal(outlineText(s, [note.id]), treeToOutline([note]));
}
console.log('ok - turn into mind map / back to note');

// A note with its own text and several top-level parts.
{
  const s = sheet();
  const [id] = pasteFloating(s, new TopicClipboard().get('Plan\nWhy: feel better.\n\n## Health\n- gym\n## Study\n- exam', true)!, { x: 0, y: 200 });
  const ids = turnIntoMap(s, id);
  const det = s.rootTopic.children!.detached as RawTopic[];
  assert.deepEqual(det.map((t) => t.id), ids);
  assert.deepEqual(shape(det), ['Plan {Why: feel better.}', ['Health', ['gym']], ['Study', ['exam']]]);
  assert.deepEqual(det.map((t) => t.position), [{ x: 0, y: 200 }, { x: 0, y: 360 }, { x: 0, y: 520 }]);
}
// A topic's own note survives Back to note and Turn into mind map.
{
  const s = sheet();
  const a = findTopic(s.rootTopic, 'a')!;
  a.notes = { plain: { content: 'Keep this.' } };
  a.children = { attached: [{ id: 'k', title: 'Kid', notes: { plain: { content: 'kid note' } } }] };
  turnIntoNote(s, 'a');
  assert.equal(noteOf(a), 'Keep this.\n\n1. Kid\n\tkid note');
  turnIntoMap(s, 'a');
  assert.deepEqual(shape([a]), [['A {Keep this.}', ['Kid {kid note}']]]);
}
console.log('ok - turn into mind map: several parts, own notes');

// Layout: a floating note is one block of text; a floating map or a plain floating topic is not.
{
  const measure = (text: string): { w: number; h: number } => ({ w: 10 * text.length + 20, h: 30 });
  const measureNote = (text: string, customWidth?: number) => {
    const lines = text.split('\n');
    return { w: customWidth ?? 8 * Math.max(...lines.map((l) => l.length)), h: 18 * lines.length, lines };
  };
  const root: RawTopic = {
    id: 'root', title: 'R',
    children: { detached: [
      { id: 'n', title: 'Note', position: { x: 300, y: 0 }, notes: { plain: { content: 'line one is long\nline two' } } },
      { id: 'm', title: 'Map', position: { x: 300, y: 300 }, notes: { plain: { content: 'x' } }, children: { attached: [{ id: 'k', title: 'K' }] } },
      { id: 'p', title: 'Plain', position: { x: 0, y: 400 } },
      { id: 't', title: 'Just a title', formaNote: true, customWidth: 200, position: { x: -300, y: 0 } },
    ] },
  };
  const boxes = layoutTree(root, measure, measureNote);
  const n = boxes.find((b) => b.id === 'n')!;
  assert.deepEqual(n.noteLines, ['Note', 'line one is long', 'line two']);
  assert.equal(n.h, 54);
  assert.equal(n.w, 8 * 16);
  assert.deepEqual([n.x + n.w / 2, n.y + n.h / 2], [300, 0], 'centred on its position');
  assert.equal(boxes.find((b) => b.id === 'm')!.noteLines, undefined, 'a map is not a note');
  assert.equal(boxes.find((b) => b.id === 'p')!.noteLines, undefined, 'a plain floating topic is not a note');
  const t = boxes.find((b) => b.id === 't')!;
  assert.deepEqual([t.noteLines, t.w, t.customWidth], [['Just a title'], 200, 200], 'marked note, own width');
  assert.equal(layoutTree(root, measure).find((b) => b.id === 'n')!.noteLines, undefined, 'no measurer: title only');
  const first = (root.children!.detached as RawTopic[])[0];
  assert.ok(isNoteBox(first, true) && !isNoteBox(first, false));
}
// Editing a note: the first line is the title, the rest the note.
{
  const t: RawTopic = { id: 'x', title: 'old' };
  setNoteText(t, 'Title\n  indented\nlast');
  assert.deepEqual([t.title, noteOf(t), t.formaNote], ['Title', '  indented\nlast', true]);
  assert.equal(noteText(t), 'Title\n  indented\nlast');
  setNoteText(t, 'only a title');
  assert.deepEqual([t.title, t.notes, noteText(t)], ['only a title', undefined, 'only a title']);
}
console.log('ok - floating note layout and text');

// OneNote text: no-break space indents, empty list items, zero-width characters.
{
  const nb = '\u00a0';
  const text = `1.\tHealth\r\n${nb.repeat(4)}a.\tEnviroment\r\n${nb.repeat(4)}b.\tPhysical health\r\n${nb.repeat(8)}i.\tDiet\r\n${nb.repeat(8)}ii.\tworkout\r\n${nb.repeat(4)}c.\u200b\tMental heath\r\n1.`;
  assert.deepEqual(shape(textToTree(text)), HEALTH_TREE, 'no-break indents, the empty "1." is dropped');
}
console.log('ok - smart paste: OneNote clipboard text');

// Tabs go to the next stop every 4 columns, like the typing box's tab size.
assert.equal(expandTabs('\ta.\tx\n  \ty\nab\tc'), '    a.  x\n    y\nab  c');
console.log('ok - note tabs');

// Clipboard dump note: every format in its own fence, longer than any backticks inside.
{
  const md = formatsToMarkdown([{ type: 'text/plain', text: 'a' }, { type: 'text/html', text: '<p>```x```</p>' }], new Date('2026-12-09T00:00:00Z'));
  assert.ok(md.startsWith('Saved 2026-12-09T00:00:00.000Z. 2 clipboard format(s): text/plain, text/html.'));
  assert.ok(md.includes('## text/plain\n\n```\na\n```'));
  assert.ok(md.includes('## text/html\n\n````\n<p>```x```</p>\n````'));
}
console.log('ok - clipboard dump note');

// Paste on empty space: a gap of two or more blank lines starts a new note.
{
  const page = [
    'First idea, one line.',
    '', '',
    'Second idea',
    '',
    'still the second idea (one blank line stays inside).',
    '', '   ', '',
    '\t1. Health',
    '\t\ta. Enviroment',
    '\t\tb. Physical health',
    '',
    '', '', '',
  ].join('\r\n');
  assert.deepEqual(splitBlocks(page), [
    'First idea, one line.',
    'Second idea\n\nstill the second idea (one blank line stays inside).',
    '\t1. Health\n\t\ta. Enviroment\n\t\tb. Physical health',
  ]);
  const clip = textToNoteClip(page, true);
  const whole = textToNoteClip(page).topics;
  assert.equal(whole.length, 1, 'a normal paste is one note');
  assert.equal(whole[0].formaNote, true);
  assert.match((whole[0].notes as any).plain.content, /still the second idea[\s\S]*Physical health/);
  assert.deepEqual(clip.topics.map((t) => t.title), ['First idea, one line.', 'Second idea', '\t1. Health']); // as copied
  assert.ok(clip.topics.every((t) => t.formaNote === true));
  assert.deepEqual(splitBlocks('one\n\ntwo'), ['one\n\ntwo'], 'one blank line does not split');
  assert.deepEqual(splitBlocks('  \n\n\n'), []);
  assert.deepEqual(textToNoteClip('').topics, []);
  // Pasted on empty space they land one under the other, left edges aligned, in order.
  const s = sheet();
  const made = pasteFloating(s, clip, { x: 100, y: 50 });
  const sizes: Record<string, { w: number; h: number }> = {};
  made.forEach((id, i) => { sizes[id] = { w: 100 + 20 * i, h: 40 }; });
  stackFloating(s, made, (id) => sizes[id], 10);
  const pos = made.map((id) => (findTopic(s.rootTopic, id)!.position as { x: number; y: number }));
  assert.deepEqual(pos, [{ x: 100, y: 50 }, { x: 110, y: 100 }, { x: 120, y: 150 }]);
}
console.log('ok - paste split at blank lines');

// A plain note with several paragraphs: one topic each; one paragraph stays one topic (Turn into one node keeps a note whole). Back to note adds no numbers it never had.
{
  const plain = 'Then I turn this\nThen maybe I feel\nThe kanban is a backlog\n\nSo one is backlog';
  for (const perParagraph of [false, true]) {
    const s = sheet();
    const [id] = pasteFloating(s, new TopicClipboard().get(plain, true)!, { x: 0, y: 0 });
    const t = findTopic(s.rootTopic, id)!;
    assert.ok(canTurnIntoMap(s.rootTopic, id));
    assert.ok(hasStructure(plain));
    const made = turnIntoMap(s, id, perParagraph);
    assert.equal(made.length, 2);
    assert.equal(t.title, 'Then I turn this');
    assert.equal(noteOf(t), 'Then maybe I feel\nThe kanban is a backlog'); // extra lines are its note
    assert.equal(findTopic(s.rootTopic, made[1])!.title, 'So one is backlog');
    for (const m of made) assert.ok(!isNoteAt(s.rootTopic, m), 'no note box left over');
    turnIntoNote(s, made);
    assert.equal(noteText(t), plain); // no 1. 2. 3., and the blank line is back
  }
  // One paragraph: nothing to build for the map; each paragraph (here each line) is opt-in.
  const one = 'Then I turn this\nThen maybe I feel';
  const s = sheet();
  const [id] = pasteFloating(s, new TopicClipboard().get(one, true)!, { x: 0, y: 0 });
  const t = findTopic(s.rootTopic, id)!;
  assert.ok(!hasStructure(one));
  assert.deepEqual(turnIntoMap(s, id), []);
  assert.deepEqual(turnIntoMap(s, id, true), [id]);
  assert.deepEqual(attached(t).map((k) => k.title), ['Then maybe I feel']);
  turnIntoNote(s, id);
  assert.equal(noteText(t), one);
  assert.ok(hasStructure('Plan\n- a\n- b'));
}
console.log('ok - paragraphs become topics; one paragraph stays one topic; no invented numbers');

// Paste options: the same text pasted the four ways (the chip after a paste).
{
  const text = '- first\n- second\n\n\nA second block';
  const one = textToClipAs(text, 'note').topics;
  assert.equal(one.length, 1);
  assert.equal(one[0].title, '- first'); // kept as copied
  const plain = textToClipAs(text, 'plain').topics;
  assert.equal(plain.length, 1);
  assert.equal(plain[0].title, '- first'); // kept as copied
  assert.equal(noteOf(plain[0]), '- second\n\n\nA second block');
  assert.equal(textToClipAs(text, 'separate').topics.length, 2);
  const map = textToClipAs(text, 'map').topics;
  assert.ok(map.length >= 1 && map.some((t) => attached(t).length > 0 || map.length > 1));
  assert.equal(textToClipAs('   ', 'plain').topics.length, 0);
  const cb = new TopicClipboard();
  assert.ok(!cb.isOwn('text from elsewhere'));
  cb.put({ topics: [{ id: 'x', title: 'X' }], relationships: [] });
  assert.ok(cb.isOwn(null));
  assert.ok(!cb.isOwn('other text'));
  assert.ok(isPasteMode('map') && !isPasteMode('nope'));
}
console.log('ok - paste options: one note, separate, mind map, plain text');

// Paste into a selected note: the text joins the note, no child topics.
{
  const s = sheet();
  const [id] = pasteFloating(s, new TopicClipboard().get('Title\nbody line', true)!, { x: 0, y: 0 });
  const t = findTopic(s.rootTopic, id)!;
  assert.ok(pasteIntoNote(s, id, '1. one\n2. two\n'));
  assert.equal(attached(t).length, 0);
  assert.equal(t.title, 'Title');
  assert.equal(noteOf(t), 'body line\n1. one\n2. two');
  assert.ok(!pasteIntoNote(s, id, '  \n'));
  assert.ok(!pasteIntoNote(s, 'root', 'x'));
  // an empty note gets the text as its own
  const [e] = pasteFloating(s, new TopicClipboard().get('x', true)!, { x: 0, y: 300 });
  const et = findTopic(s.rootTopic, e)!; et.title = ''; setNote(et, '');
  assert.ok(pasteIntoNote(s, e, 'fresh'));
  assert.equal(noteText(et), 'fresh');
}
console.log('ok - paste into a selected note adds to it');

// Copy as outline and Boundary and Summary (boundary-summary.md, B6): a Summary is a line after the last Node it is
// about, with what is under it, so no words are lost; the name of a Boundary is not written.
{
  const sheet = (): RawSheet => ({
    id: 's', rootTopic: {
      id: 'root', title: 'Trip',
      boundaries: [{ id: 'b', range: '(0,1)', title: 'Named frame', formaIds: ['a', 'b1'] }],
      summaries: [{ id: 'sm', range: '(0,1)', topicId: 'sum', formaIds: ['a', 'b1'] }],
      children: {
        attached: [{ id: 'a', title: 'Flights' }, { id: 'b1', title: 'Hotel' }, { id: 'c', title: 'Food' }],
        summary: [{ id: 'sum', title: 'Book early', children: { attached: [{ id: 'k', title: 'By May' }] } }],
      },
    },
  });
  const all = outlineText(sheet(), ['root']);
  assert.deepEqual(all.split('\n').map((l) => l.trim()), ['1. Trip', 'a. Flights', 'b. Hotel', 'c. Book early', 'i. By May', 'd. Food']);
  assert.ok(!all.includes('Named frame'));
  assert.deepEqual(outlineText(sheet(), ['a', 'b1']).split('\n').map((l) => l.trim()), ['1. Flights', '2. Hotel', '3. Book early', 'a. By May'], 'all it is about are copied: it goes along');
  assert.deepEqual(outlineText(sheet(), ['sum', 'a', 'b1', 'c']).split('\n').map((l) => l.trim()), ['1. Flights', '2. Hotel', '3. Book early', 'a. By May', '4. Food'], 'selected too: once, in its place');
  assert.equal(outlineText(sheet(), ['a']), '1. Flights', 'only some of them: not the Summary');
}
