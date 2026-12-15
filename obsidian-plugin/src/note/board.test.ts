// Kanban 6b: a Note Box turned into a board (docs/design/kanban-notebox-roundtrip.md, sections 1 and 9). One note
// gives one board; Back to note gives the very same text; what the board kept comes back. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { keptProgress, noteText, textToNote, turnIntoMap, turnIntoNote } from './index';
import { canTurnIntoBoard, turnIntoBoard } from './convert';
import { SRC_KEY } from './source';
import { displayOf } from '../board/display';
import { objectBoard } from '../board/projection';
import { setReference, setStatus, statusOf } from '../board/model';
import { textToTree } from './parse';
import { openBoard } from '../board/display';

function noteSheet(text: string): { sheet: RawSheet; id: string } {
  const note = textToNote(text);
  note.position = { x: 100, y: 200 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  return { sheet: { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet, id: note.id };
}
const titles = (t: RawTopic): string[] => attached(t).map((c) => c.title ?? '');
const all = (t: RawTopic, out: RawTopic[] = []): RawTopic[] => { for (const c of attached(t)) { out.push(c); all(c, out); } return out; };

{
  // One part: it is the board's title. Headings with tasks are lanes (Auto), list items cards, indents subtasks.
  const text = 'Research Project\n- Literature Review\n  - Search papers\n    - Scopus\n  - Read papers\n- Contact Dr J';
  const { sheet, id } = noteSheet(text);
  assert.equal(canTurnIntoBoard(sheet.rootTopic, id), true);
  assert.deepEqual(turnIntoBoard(sheet, id), [id], 'the note keeps its id');
  const t = findTopic(sheet.rootTopic, id)!;
  assert.equal(t.title, 'Research Project');
  assert.deepEqual(titles(t), ['Literature Review', 'Contact Dr J']);
  assert.deepEqual(t.position, { x: 100, y: 200 }, 'and its place (the view keeps its corner)');
  assert.deepEqual(displayOf(t), { ...displayOf({ id: 'x' }), open: true }, 'open as a board, with Lanes Auto');
  const board = objectBoard(sheet.rootTopic, id, displayOf(t).grouping)!;
  assert.deepEqual(board.lanes.map((l) => l.area.title), ['Literature Review']);
  assert.deepEqual(board.direct.backlog.map((c) => c.topic.title), ['Contact Dr J'], 'everything starts in Backlog');
  assert.equal((sheet.rootTopic.children!.detached as RawTopic[]).length, 1, 'no second map is made');
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, 'Back to note gives the same text');
  assert.equal(displayOf(findTopic(sheet.rootTopic, id)!).open, false, 'and the note is no board any more');
  console.log('ok - a note with one part becomes one board under its own title');
}

{
  // Several top-level parts: one board all the same, under a title that is no line of the note.
  for (const text of [
    '## This week\n- Email Dr J\n- Book room\n\n## Later\n- Ethics form',
    '- Buy milk\n- Call Sam\n\nA paragraph at the end.',
    'First idea, a paragraph.\n\nSecond idea, another one.',
  ]) {
    const { sheet, id } = noteSheet(text);
    turnIntoBoard(sheet, id);
    const t = findTopic(sheet.rootTopic, id)!;
    assert.equal((sheet.rootTopic.children!.detached as RawTopic[]).length, 1, 'one board: ' + text);
    assert.ok((t[SRC_KEY] as { n: number }).n < 0, 'its title is no line of the note');
    assert.ok(attached(t).length >= 2, 'every part is under it');
    turnIntoNote(sheet, id);
    assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, 'Back to note writes no title line: ' + text);
  }
  console.log('ok - a note with several parts becomes one board');
}

{
  // A table, a picture line and a code block are no cards: each stays whole in the note of the card above it.
  const text = [
    '- Card one', '', '| a | b |', '|---|---|', '| 1 | 2 |', '', '![[photo.png]] ![[other.png]]', '',
    '```', '# not a heading', '- not an item', '```', '- Card two',
  ].join('\n');
  for (const turn of ['board', 'map'] as const) {
    const { sheet, id } = noteSheet('Plan\n' + text);
    if (turn === 'board') turnIntoBoard(sheet, id);
    else turnIntoMap(sheet, id);
    const t = findTopic(sheet.rootTopic, id)!;
    assert.deepEqual(titles(t), ['Card one', 'Card two'], turn + ': only the list items are Nodes');
    const one = attached(t)[0];
    const note = noteText(one);
    for (const bit of ['| 1 | 2 |', '![[photo.png]] ![[other.png]]', '# not a heading', '- not an item']) {
      assert.ok(note.includes(bit), turn + ': the card above keeps ' + bit);
    }
    assert.equal(all(t).some((x) => /^[|#!`-]/.test(x.title ?? '')), false, turn + ': no Node is made of a block line');
    turnIntoNote(sheet, id);
    assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Plan\n' + text, turn + ': the text comes back as it was');
  }
  console.log('ok - tables, picture lines and code blocks stay in the card above');
}

{
  // Statuses, ids and display choices kept by Back to note come back when the note is a board again.
  const text = 'Trip\n- Book flight\n- Pack\n- Visa';
  const { sheet, id } = noteSheet(text);
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  const ids = attached(t).map((c) => c.id);
  setStatus(attached(t)[0], 'done', '2026-12-14');
  setStatus(attached(t)[2], 'wip', '2026-12-14');
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, 'statuses stay out of the text');
  assert.deepEqual(keptProgress(findTopic(sheet.rootTopic, id)!), { done: 1, total: 3 }, 'the note shows the Progress it had');
  turnIntoBoard(sheet, id);
  const again = findTopic(sheet.rootTopic, id)!;
  assert.equal(keptProgress(again), null, 'a board shows its live Progress, not the kept one');
  assert.deepEqual(attached(again).map((c) => c.id), ids, 'the same ids');
  assert.deepEqual(attached(again).map(statusOf), ['done', 'backlog', 'wip'], 'the same statuses');
  assert.equal(displayOf(again).open, true);
  assert.equal(displayOf(again).grouping, 'auto', 'still Lanes Auto');
  console.log('ok - a note that was a board is the same board again');
}

{
  // A one-line note gives a board with its title and no cards; an empty note or a Node is no Note Box.
  const { sheet, id } = noteSheet('Ideas');
  assert.equal(canTurnIntoBoard(sheet.rootTopic, id), true);
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  assert.equal(t.title, 'Ideas');
  assert.equal(attached(t).length, 0);
  assert.equal(displayOf(t).open, true);
  const plain: RawTopic = { id: 'n', title: 'A Node' };
  const s2 = { id: 's', title: 'S', rootTopic: { id: 'root', title: 'C', children: { attached: [plain] } } } as unknown as RawSheet;
  assert.equal(canTurnIntoBoard(s2.rootTopic, 'n'), false, 'only a Note Box');
  assert.deepEqual(turnIntoBoard(s2, 'n'), []);
  console.log('ok - a one-line note is an empty board; only a Note Box turns');
}

{
  // Only a board leaves a Progress mark: Back to note from a mind map of the note keeps statuses but shows none.
  const { sheet, id } = noteSheet('Trip\n- Book flight\n- Pack');
  turnIntoMap(sheet, id);
  setStatus(attached(findTopic(sheet.rootTopic, id)!)[0], 'done', '2026-12-14');
  turnIntoNote(sheet, id);
  assert.equal(keptProgress(findTopic(sheet.rootTopic, id)!), null);
  // A damaged mark is not shown.
  const t = findTopic(sheet.rootTopic, id)!;
  (t.formaKeep as Record<string, unknown>).progress = { done: 4, total: 2 };
  assert.equal(keptProgress(t), null);
  console.log('ok - only a note that was a board shows a Progress mark');
}

{
  // Review of PR 117. A code fence that never closes is a line as typed: the list after it is still cards.
  const { sheet, id } = noteSheet('Plan\n- a\n```\n- b\n- c');
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  const every = all(t).map((x) => x.title);
  assert.ok(every.includes('b') && every.includes('c'), 'b and c are still Nodes, read as typed: ' + JSON.stringify(every));
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Plan\n- a\n```\n- b\n- c');

  // Pasted text is read as before 6b: a heading inside a code fence is still a heading there; a note keeps it as code.
  const names = (ts: RawTopic[]): string[] => ts.flatMap((x) => [x.title ?? '', ...all(x).map((c) => c.title ?? '')]);
  assert.ok(names(textToTree('```\n# Heading\n```\n- item')).includes('Heading'), 'paste: unchanged');
  assert.ok(!names(textToTree('```\n# Heading\n```\n- item', true)).includes('Heading'), 'a note: code stays code');

  // A Reference note is no board: it is not offered and does not turn.
  const r = noteSheet('Sources\n- Paper A\n- Paper B');
  setReference(findTopic(r.sheet.rootTopic, r.id)!, true);
  assert.equal(canTurnIntoBoard(r.sheet.rootTopic, r.id), false, 'a Reference note stays a note');
  assert.deepEqual(turnIntoBoard(r.sheet, r.id), []);

  // A branch that is no note box stays a board through Back to note and Turn into mind map, as before 6b.
  const branch: RawTopic = { id: 'b', title: 'Branch', children: { attached: [{ id: 'b1', title: 'One' }, { id: 'b2', title: 'Two' }] } };
  const s3 = { id: 's', title: 'S', rootTopic: { id: 'root', title: 'C', children: { attached: [branch] } } } as unknown as RawSheet;
  openBoard(findTopic(s3.rootTopic, 'b')!);
  turnIntoNote(s3, 'b');
  assert.equal(displayOf(findTopic(s3.rootTopic, 'b')!).open, true, 'a folded branch board keeps its board');
  turnIntoMap(s3, 'b');
  assert.equal(displayOf(findTopic(s3.rootTopic, 'b')!).open, true);
  console.log('ok - review of 6b: unclosed fence, paste as before, Reference note, branch boards');
}
