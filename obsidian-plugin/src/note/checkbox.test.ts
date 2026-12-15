// Kanban 6c: the checkboxes a note already has ("- [ ]", "- [x]") and Done are one thing
// (docs/design/kanban-notebox-roundtrip.md, answer 3). Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { noteText, textToNote, turnIntoMap, turnIntoNote } from './index';
import { turnIntoBoard } from './convert';
import { textToTree } from './parse';
import { branchText } from './write';
import { setNoteText } from './model';
import { isReference, setReference, setStatus, statusOf, taskOf } from '../board/model';

function noteSheet(text: string): { sheet: RawSheet; id: string } {
  const note = textToNote(text);
  note.position = { x: 100, y: 200 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  return { sheet: { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet, id: note.id };
}
const all = (t: RawTopic, out: RawTopic[] = []): RawTopic[] => { for (const c of attached(t)) { out.push(c); all(c, out); } return out; };
const byTitle = (t: RawTopic, title: string): RawTopic => all(t).find((c) => c.title === title)!;

{
  // Reading: [x] is Done, [ ] is not; a line with no box keeps what it has.
  const { sheet, id } = noteSheet('Chores\n- [x] pay rent\n- [ ] call Sam\n- water plants');
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  assert.equal(statusOf(byTitle(t, 'pay rent')), 'done', '[x] is Done');
  assert.match(taskOf(byTitle(t, 'pay rent')).done ?? '', /^\d{4}-\d\d-\d\d$/, 'with the day it entered Done');
  assert.equal(statusOf(byTitle(t, 'call Sam')), 'backlog', '[ ] is not Done');
  assert.equal(statusOf(byTitle(t, 'water plants')), 'backlog', 'a line with no box is as it was');
  console.log('ok - [x] reads as Done');
}

{
  // The same on every way a note becomes a tree.
  const { sheet, id } = noteSheet('Chores\n- [x] pay rent\n- [ ] call Sam');
  turnIntoMap(sheet, id);
  assert.equal(statusOf(byTitle(findTopic(sheet.rootTopic, id)!, 'pay rent')), 'done', 'Turn into mind map too');
  console.log('ok - the map reads boxes as the board does');
}

{
  // Writing: only the bracket character changes, and only on lines that had a box.
  const text = 'Chores\n- [ ] pay rent\n- [x] call Sam\n- [X] book room\n- water plants\n  a note line';
  const { sheet, id } = noteSheet(text);
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  assert.equal(statusOf(byTitle(t, 'book room')), 'done', 'a capital X is checked too');
  setStatus(byTitle(t, 'pay rent'), 'done', '2026-12-15'); // dragged to Done
  setStatus(byTitle(t, 'call Sam'), 'backlog', '2026-12-15'); // dragged back
  setStatus(byTitle(t, 'water plants'), 'done', '2026-12-15'); // no box: none is added
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Chores\n- [x] pay rent\n- [ ] call Sam\n- [X] book room\n- water plants\n  a note line',
    'only the brackets of pay rent and call Sam changed; [X] stays as typed; no box was added');
  console.log('ok - Back to note edits only the bracket character');
}

{
  // Untouched: byte for byte, and the status the lines read as is not lost by a second round.
  const text = 'Plan\n- [x] one\n- [ ] two\n  - [x] two a\n  - [ ] two b\n- [ ] three';
  const { sheet, id } = noteSheet(text);
  for (let i = 0; i < 3; i++) {
    turnIntoBoard(sheet, id);
    turnIntoNote(sheet, id);
    assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, 'round ' + i + ' gives the same text');
  }
  console.log('ok - a note with boxes round-trips byte for byte');
}

{
  // A line with subtasks shows what its subtasks add up to: its box stays as typed (it is no card of its own).
  const text = 'Plan\n- [x] parent\n  - [ ] child';
  const { sheet, id } = noteSheet(text);
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  assert.equal(statusOf(byTitle(t, 'child')), 'backlog');
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, "a parent's box is not rewritten from its children");
  console.log('ok - a parent line keeps its box as typed');
}

{
  // Text wins: a status the board remembered gives way to the box the text has now.
  const { sheet, id } = noteSheet('Chores\n- [ ] pay rent\n- [ ] call Sam');
  turnIntoBoard(sheet, id);
  setStatus(byTitle(findTopic(sheet.rootTopic, id)!, 'pay rent'), 'wip', '2026-12-15');
  setStatus(byTitle(findTopic(sheet.rootTopic, id)!, 'call Sam'), 'done', '2026-12-15');
  turnIntoNote(sheet, id);
  // WIP and [ ] agree (not Done): the text was not touched, so WIP is kept. Done and [ ]: the person unchecked
  // the box in the note's text after it, so make that edit now.
  const t = findTopic(sheet.rootTopic, id)!;
  assert.equal(noteText(t), 'Chores\n- [ ] pay rent\n- [x] call Sam', 'Done is written as [x]');
  const edited = noteText(t).replace('[x] call Sam', '[ ] call Sam');
  setNoteText(t, edited);
  turnIntoBoard(sheet, id);
  const u = findTopic(sheet.rootTopic, id)!;
  assert.equal(statusOf(byTitle(u, 'call Sam')), 'backlog', 'unchecked in the text: no longer Done');
  assert.equal(statusOf(byTitle(u, 'pay rent')), 'wip', 'an unchecked box does not take WIP away');
  console.log('ok - the text wins over a remembered status');
}

{
  // Reference material is no task: its box is left alone.
  const { sheet, id } = noteSheet('Chores\n- [x] read this\n- [ ] do that');
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  setReference(byTitle(t, 'read this'), true);
  assert.equal(isReference(byTitle(t, 'read this')), true);
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Chores\n- [x] read this\n- [ ] do that');
  console.log('ok - Reference lines keep their box');
}

{
  // Text pasted in as nodes was never read for boxes (paste.ts): its [x] stays as typed, whatever status the nodes have.
  const text = 'Chores\n- [x] pay rent\n- [ ] call Sam';
  const tops = textToTree(text, true);
  assert.equal(statusOf(tops[0].children!.attached![0]), 'backlog', 'pasting gives no status');
  assert.equal(branchText(tops), text, 'and Back to note does not uncheck the box');
  console.log('ok - pasted nodes keep their boxes as typed');
}

{
  // A card added beside lines that follow their boxes gets the same: its box shows its status.
  const { sheet, id } = noteSheet('Chores\n- [ ] pay rent\n- [ ] call Sam');
  turnIntoBoard(sheet, id);
  const t = findTopic(sheet.rootTopic, id)!;
  t.children!.attached!.push({ id: 'new', title: 'book room' });
  setStatus(t.children!.attached![2], 'done', '2026-12-15');
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Chores\n- [ ] pay rent\n- [ ] call Sam\n- [x] book room');
  console.log('ok - a new card beside boxed lines gets a box that follows its status');
}
