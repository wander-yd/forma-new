// Kanban 6c: "Split by line" on a board that came from a note (docs/design/kanban-notebox-roundtrip.md, answer 5).
// The headings stay the lanes; every other non-empty line is a card of its own, list indents flattened, each line of
// a paragraph a card. What the board knew about a line stays with it. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { noteOf, noteText, textToNote, turnIntoNote } from './index';
import { canSplitBoard, splitBoard, turnIntoBoard } from './convert';
import { textToTree } from './parse';
import { displayOf, setDisplay } from '../board/display';
import { objectBoard } from '../board/projection';
import { setStatus, statusOf } from '../board/model';

function noteSheet(text: string): { sheet: RawSheet; id: string } {
  const note = textToNote(text);
  note.position = { x: 100, y: 200 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  return { sheet: { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet, id: note.id };
}
const titles = (t: RawTopic): string[] => attached(t).map((c) => c.title ?? '');
const all = (t: RawTopic, out: RawTopic[] = []): RawTopic[] => { for (const c of attached(t)) { out.push(c); all(c, out); } return out; };
const byTitle = (t: RawTopic, title: string): RawTopic => all(t).find((c) => c.title === title)!;

{
  // The reading: headings nest by size and are the lanes; every other line is a flat card under the heading above.
  const text = '# Plan\n## Today\n- call Sam\n  - ask about rent\n- book room\nSome words\nmore words\n## Later\nethics form';
  const tops = textToTree(text, true, true);
  assert.equal(tops.length, 1, 'one top heading');
  assert.deepEqual(titles(tops[0]), ['Today', 'Later'], 'the headings nest as they do in the note');
  assert.deepEqual(titles(attached(tops[0])[0]), ['call Sam', 'ask about rent', 'book room', 'Some words', 'more words'],
    'every line is a card, the indent is flat, a paragraph is one card for each of its lines');
  assert.deepEqual(titles(attached(tops[0])[1]), ['ethics form']);
  console.log('ok - split reading: headings are lanes, every other line is a card');
}

{
  // Tables, pictures and code stay in the note of the line above (as in Turn into Kanban).
  const text = '## Today\nbuy milk\n| a | b |\n| - | - |\n| 1 | 2 |\n![[pic.png]]\nbuy eggs\n```\ncode\n```';
  const [today] = textToTree(text, true, true);
  assert.deepEqual(titles(today), ['buy milk', 'buy eggs'], 'lines of a table, a picture or code are no cards');
  assert.match(noteOf(attached(today)[0]), /\| a \| b \|[\s\S]*pic\.png/, 'they stay with the card above');
  console.log('ok - split reading leaves tables, pictures and code in the card above');
}

{
  // A board from a note: Split by line on and off, one step each way, the text never changes.
  const text = 'Chores\n- buy milk\n  - oat milk\n- call Sam\nplain line one\nplain line two';
  const { sheet, id } = noteSheet(text);
  assert.equal(canSplitBoard(sheet.rootTopic, id), false, 'a note is no board yet');
  turnIntoBoard(sheet, id);
  assert.equal(canSplitBoard(sheet.rootTopic, id), true, 'a board that came from a note can be split');
  let t = findTopic(sheet.rootTopic, id)!;
  assert.equal(displayOf(t).split, false, 'off at first');
  setStatus(byTitle(t, 'call Sam'), 'wip', '2026-12-15');
  assert.deepEqual(splitBoard(sheet, id, true), [id]);
  t = findTopic(sheet.rootTopic, id)!;
  assert.equal(displayOf(t).split, true);
  assert.equal(displayOf(t).open, true, 'it is still a board');
  assert.deepEqual(titles(t), ['buy milk', 'oat milk', 'call Sam', 'plain line one', 'plain line two'], 'every line is a card of the board');
  assert.equal(statusOf(byTitle(t, 'call Sam')), 'wip', 'what the board knew about the line stays with it');
  assert.equal((sheet.rootTopic.children!.detached as RawTopic[]).length, 1, 'still one object');
  assert.deepEqual(t.position, { x: 100, y: 200 });
  const board = objectBoard(sheet.rootTopic, id, displayOf(t).grouping)!;
  assert.equal(board.lanes.length + Object.values(board.direct).flat().length > 0, true);
  // Back to note: the text is the same.
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, 'Back to note gives the same text');
  // The choice belongs to the note: Turn into Kanban again reads it by line.
  turnIntoBoard(sheet, id);
  assert.equal(titles(findTopic(sheet.rootTopic, id)!).length, 5, 'and it is split again');
  // Off: the reading goes back to nested cards.
  assert.deepEqual(splitBoard(sheet, id, false), [id]);
  t = findTopic(sheet.rootTopic, id)!;
  assert.equal(displayOf(t).split, false);
  assert.deepEqual(titles(t), ['buy milk', 'call Sam'], 'back to the nested reading');
  assert.equal(statusOf(byTitle(t, 'call Sam')), 'wip');
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text);
  console.log('ok - Split by line toggles and the text is never touched');
}

{
  // Not on a board that did not come from a note, nor on one that is no board.
  const root: RawTopic = { id: 'root', title: 'Central', children: { attached: [{ id: 'a', title: 'A', children: { attached: [{ id: 'b', title: 'B' }] } }] } };
  const sheet = { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet;
  setDisplay(findTopic(root, 'a')!, { open: true });
  assert.equal(canSplitBoard(root, 'a'), false);
  assert.deepEqual(splitBoard(sheet, 'a', true), []);
  console.log('ok - only a board that came from a note can be split');
}

{
  // The field: written only when on, kept apart from the rest.
  const t: RawTopic = { id: 'x' };
  assert.equal(displayOf(t).split, false);
  setDisplay(t, { open: true, split: true });
  assert.deepEqual(t.formaKanban, { open: true, split: true });
  setDisplay(t, { split: false });
  assert.deepEqual(t.formaKanban, { open: true }, 'off is the unwritten default');
  console.log('ok - split is saved only when on');
}

{
  // A card with subtasks that become cards of their own settles like any edit: it keeps the status it showed. A box
  // in the text has the last word.
  const text = 'Trip\n- [x] Book flight\n  - Pack bag\n- Plan days\n  - Museum\n  - Beach\n- Visa';
  const { sheet, id } = noteSheet(text);
  turnIntoBoard(sheet, id);
  let t = findTopic(sheet.rootTopic, id)!;
  assert.equal(statusOf(byTitle(t, 'Book flight')), 'backlog', 'its box is not read while it has a subtask');
  setStatus(byTitle(t, 'Museum'), 'done', '2026-12-15');
  setStatus(byTitle(t, 'Beach'), 'done', '2026-12-15');
  splitBoard(sheet, id, true);
  t = findTopic(sheet.rootTopic, id)!;
  assert.equal(statusOf(byTitle(t, 'Book flight')), 'done', 'a line with a checked box is Done, as a card of its own');
  assert.equal(statusOf(byTitle(t, 'Plan days')), 'done', 'a card with no box keeps the status its subtasks added up to');
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, 'the text is the same');
  console.log('ok - splitting settles a card that lost its subtasks, and the text has the last word');
}

{
  // A board that holds a Node with an .md of its own is not taken apart into text: that file's words would come along.
  const { sheet, id } = noteSheet('## Today\n- call Sam\n- book room');
  turnIntoBoard(sheet, id);
  const board = findTopic(sheet.rootTopic, id)!;
  assert.ok(canSplitBoard(sheet.rootTopic, id));
  byTitle(board, 'call Sam').formaDoc = { file: 'call Sam.md', view: 'branch' };
  assert.equal(canSplitBoard(sheet.rootTopic, id), false, 'no Split by line');
  const before = JSON.stringify(sheet);
  assert.deepEqual(turnIntoNote(sheet, id), [], 'no Back to note');
  assert.equal(JSON.stringify(sheet), before);
  console.log('ok - a board that holds an .md stays a board');
}
