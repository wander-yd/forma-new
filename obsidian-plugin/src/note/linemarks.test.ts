// Kanban 6c: a note that was a board shows each line's status as a small mark by the line (display only). This is
// the calculation: which line of the text has which status. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { noteText, setNoteText, textToNote, turnIntoNote } from './index';
import { turnIntoBoard } from './convert';
import { blockStarts, lineStatuses } from './linemarks';
import { setReference, setStatus } from '../board/model';

function noteSheet(text: string): { sheet: RawSheet; id: string } {
  const note = textToNote(text);
  note.position = { x: 100, y: 200 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  return { sheet: { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet, id: note.id };
}
const all = (t: RawTopic, out: RawTopic[] = []): RawTopic[] => { for (const c of attached(t)) { out.push(c); all(c, out); } return out; };
const byTitle = (t: RawTopic, title: string): RawTopic => all(t).find((c) => c.title === title)!;

{
  const text = 'Chores\n- pay rent\n- call Sam\n  - ask about the date\n- water plants\n  a note line\n\n- [x] book room';
  const { sheet, id } = noteSheet(text);
  assert.equal(lineStatuses(findTopic(sheet.rootTopic, id)!), null, 'a note that was never a board has no marks');
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  setStatus(byTitle(t, 'pay rent'), 'done', '2026-12-15');
  setStatus(byTitle(t, 'ask about the date'), 'wip', '2026-12-15');
  setReference(byTitle(t, 'water plants'), true);
  turnIntoNote(sheet, id);
  const note = findTopic(sheet.rootTopic, id)!;
  const lines = noteText(note).split('\n');
  const marks = lineStatuses(note)!;
  assert.ok(marks, 'a note that was a board has marks');
  const at = (s: string): number => lines.findIndex((l) => l.includes(s));
  assert.equal(marks.get(at('pay rent')), 'done');
  assert.equal(marks.get(at('ask about the date')), 'wip');
  assert.equal(marks.get(at('call Sam')), 'wip', 'a line with subtasks shows what they add up to');
  assert.equal(marks.get(at('book room')), 'done', 'a box that is checked');
  assert.equal(marks.has(at('water plants')), false, 'Reference material has no status');
  assert.equal(marks.has(at('a note line')), false, 'a line of a card note is no card');
  assert.equal(marks.has(0), false, 'the title of the board is the board, not a card');
  console.log('ok - each card line of a note that was a board has its status');
}

{
  // The text was edited after Back to note: the marks follow the lines, found by their words.
  const { sheet, id } = noteSheet('Chores\n- pay rent\n- call Sam');
  turnIntoBoard(sheet, id);
  setStatus(byTitle(findTopic(sheet.rootTopic, id)!, 'call Sam'), 'done', '2026-12-15');
  turnIntoNote(sheet, id);
  const note = findTopic(sheet.rootTopic, id)!;
  const text = 'Chores\n- something new at the top\n- pay rent\n- call Sam';
  setNoteText(note, text);
  const marks = lineStatuses(note)!;
  assert.equal(marks.get(3), 'done', 'call Sam moved to line 3 and kept its status');
  assert.equal(marks.get(1), 'backlog', 'a new line is a new card');
  console.log('ok - marks follow the lines after the text was edited');
}

{
  // Which line each drawn block starts on: a table or a code block takes several lines, a blank line is a block.
  const text = '# Title\n- one\n\n| a | b |\n| - | - |\n| 1 | 2 |\n```\ncode\nmore\n```\nlast';
  assert.deepEqual(blockStarts(text), [0, 1, 2, 3, 6, 10]);
  assert.deepEqual(blockStarts(''), [0]);
  console.log('ok - the line each block of a note starts on');
}
