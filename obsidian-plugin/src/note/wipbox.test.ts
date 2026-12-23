// "[/]" is WIP (docs/design/embedded-markdown.md, EM1): a note box, a board and a map read "- [ ]", "- [/]" and
// "- [x]" as Backlog, WIP and Done, and write the same three back, changing only the one character in the brackets.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { noteText, textToNote, turnIntoMap, turnIntoNote } from './index';
import { turnIntoBoard } from './convert';
import { textToTree } from './parse';
import { branchText } from './write';
import { setNoteText } from './model';
import { readMarkdown, writeMarkdown, plainText } from './markdown';
import { toggleTask } from './page';
import { checkOf } from './titletext';
import { blocksToHtml } from './tohtml';
import { htmlToMarkdown } from './pasted';
import { captureTitle } from '../capture';
import { shareText } from './share';
import { restoreKept } from './keep';
import { setStatus, statusOf, taskOf } from '../board/model';

function noteSheet(text: string): { sheet: RawSheet; id: string } {
  const note = textToNote(text);
  note.position = { x: 100, y: 200 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  return { sheet: { id: 's', title: 'S', rootTopic: root } as unknown as RawSheet, id: note.id };
}
const all = (t: RawTopic, out: RawTopic[] = []): RawTopic[] => { for (const c of attached(t)) { out.push(c); all(c, out); } return out; };
const top = (s: { sheet: RawSheet; id: string }): RawTopic => findTopic(s.sheet.rootTopic, s.id)!;
const card = (s: { sheet: RawSheet; id: string }, title: string): RawTopic => all(top(s)).find((c) => c.title === title)!;

{
  // Reading: [/] is WIP, and the box is no part of the title.
  for (const turn of [turnIntoBoard, turnIntoMap]) {
    const s = noteSheet('Writing\n- [ ] find papers\n- [/] outline\n\t- [x] part one\n\t- [/] part two\n- [x] title');
    turn(s.sheet, s.id);
    assert.equal(statusOf(card(s, 'find papers')), 'backlog');
    assert.equal(statusOf(card(s, 'part two')), 'wip', 'a subtask too');
    assert.equal(statusOf(card(s, 'title')), 'done');
  }
  const s = noteSheet('Chores\n- [/] pay rent\n- [ ] call Sam');
  turnIntoBoard(s.sheet, s.id);
  assert.equal(statusOf(card(s, 'pay rent')), 'wip');
  assert.equal(checkOf(card(s, 'pay rent')), 'wip', 'the Node draws a WIP box');
  console.log('ok - [/] reads as WIP');
}

{
  // Writing: the three states change only the character in the brackets; a line with no box gets none.
  const s = noteSheet('Chores\n- [ ] pay rent\n- [x] call Sam\n- [/] book room\n- water plants');
  turnIntoBoard(s.sheet, s.id);
  setStatus(card(s, 'pay rent'), 'wip', '2026-12-23');
  setStatus(card(s, 'call Sam'), 'backlog', '2026-12-23');
  setStatus(card(s, 'book room'), 'done', '2026-12-23');
  setStatus(card(s, 'water plants'), 'wip', '2026-12-23');
  turnIntoNote(s.sheet, s.id);
  assert.equal(noteText(top(s)), 'Chores\n- [/] pay rent\n- [ ] call Sam\n- [x] book room\n- water plants');
  turnIntoBoard(s.sheet, s.id);
  assert.equal(statusOf(card(s, 'pay rent')), 'wip');
  assert.equal(statusOf(card(s, 'water plants')), 'wip', 'no box: the status is kept beside the text');
  console.log('ok - Back to note writes [ ] [/] [x]');
}

{
  // Untouched text comes back byte for byte.
  const text = 'Plan\n- [/] one\n- [ ] two\n  - [/] two a\n  - [ ] two b\n1. [/] three';
  const s = noteSheet(text);
  for (let i = 0; i < 3; i++) {
    turnIntoBoard(s.sheet, s.id);
    turnIntoNote(s.sheet, s.id);
    assert.equal(noteText(top(s)), text, 'round ' + i);
  }
  console.log('ok - [/] round-trips byte for byte');
}

{
  // The text wins: "[ ]" typed over "[/]" is not started.
  const s = noteSheet('Chores\n- [ ] pay rent\n- [ ] call Sam');
  turnIntoBoard(s.sheet, s.id);
  setStatus(card(s, 'pay rent'), 'wip', '2026-12-23');
  turnIntoNote(s.sheet, s.id);
  setNoteText(top(s), noteText(top(s)).replace('[/] pay rent', '[ ] pay rent'));
  turnIntoBoard(s.sheet, s.id);
  assert.equal(statusOf(card(s, 'pay rent')), 'backlog');
  console.log('ok - [ ] typed over [/] is Backlog');
}

{
  // A note folded before this: its WIP card was written "[ ]". It stays WIP, and is written "[/]" the next time.
  const s = noteSheet('Chores\n- [ ] pay rent\n- [ ] call Sam');
  turnIntoBoard(s.sheet, s.id);
  setStatus(card(s, 'pay rent'), 'wip', '2026-12-23');
  turnIntoNote(s.sheet, s.id);
  const t = top(s);
  const kept = t.formaKeep as { lines: { n: number; task?: object }[] };
  kept.lines.find((r) => r.n === 1)!.task = { status: 'wip' }; // as the old build kept it
  setNoteText(t, 'Chores\n- [ ] pay rent\n- [ ] call Sam');
  turnIntoBoard(s.sheet, s.id);
  assert.equal(statusOf(card(s, 'pay rent')), 'wip');
  turnIntoNote(s.sheet, s.id);
  assert.equal(noteText(top(s)), 'Chores\n- [/] pay rent\n- [ ] call Sam');
  console.log('ok - an old note keeps its WIP');
}

{
  // What else a WIP card keeps (its rank) stays beside the text; a "[/]" line deleted by hand is gone like any other.
  const s = noteSheet('Chores\n- [ ] pay rent\n- [ ] call Sam');
  turnIntoBoard(s.sheet, s.id);
  setStatus(card(s, 'pay rent'), 'wip', '2026-12-23');
  card(s, 'pay rent').formaTask = { ...taskOf(card(s, 'pay rent')), rank: 'm' };
  turnIntoNote(s.sheet, s.id);
  setNoteText(top(s), 'Chores\n- [ ] call Sam');
  turnIntoBoard(s.sheet, s.id);
  restoreKept(s.sheet, s.id);
  assert.equal(taskOf(card(s, 'pay rent')).rank, 'm');
  console.log('ok - the rest of a WIP card is still kept');
}

{
  // Text pasted in as nodes is not read for boxes: its [/] stays as typed.
  const text = 'Chores\n- [/] pay rent\n- [ ] call Sam';
  const tops = textToTree(text, true);
  assert.equal(tops[0].children!.attached![0].title, 'pay rent');
  assert.equal(branchText(tops), text);
  console.log('ok - pasted nodes keep [/] as typed');
}

{
  // The note editor's reading: a box that is WIP, written back as typed, and as [/] after an edit.
  const text = '- [/] outline\n- [ ] two';
  const doc = readMarkdown(text);
  const first = doc.blocks[0];
  assert.ok(first.type === 'item' && first.checked === false && first.wip === true, 'a box, not ticked, WIP');
  assert.equal(writeMarkdown(doc), text);
  if (first.type === 'item') first.content = [{ text: 'outline more' }];
  assert.equal(writeMarkdown(doc), '- [/] outline more\n- [ ] two');
  assert.equal(writeMarkdown(readMarkdown(text), { fresh: true }), text);
  assert.equal(plainText(readMarkdown(text)), '- [/] outline\n- [ ] two');
  console.log('ok - the note keeps [/]');
}

{
  // A tap on a WIP box ticks it; a tap again unticks it.
  assert.equal(toggleTask('- [/] outline', 0), '- [x] outline');
  assert.equal(toggleTask(toggleTask('- [/] outline', 0)!, 0), '- [ ] outline');
  console.log('ok - a tap on WIP is Done');
}

{
  // Copied to another app and pasted back, a WIP box is still one; quick capture takes it off a title.
  assert.equal(htmlToMarkdown(blocksToHtml(readMarkdown('- [/] outline').blocks)), '- [/] outline');
  assert.equal(captureTitle('- [/] outline'), 'outline');
  assert.equal(shareText('- [/] outline\n- [x] done\n- [ ] open'), '- [/] outline\n- [x] done\n- [ ] open', 'the plain text of a copy too');
  console.log('ok - copy, paste and capture know [/]');
}

{
  // A "[/]" line with no list marker is words, not a box (only list lines have one): the status stays beside the text.
  const s = noteSheet('# T\n\n[/] a\n\nb');
  turnIntoBoard(s.sheet, s.id);
  setStatus(card(s, '[/] a'), 'wip', '2026-12-23');
  turnIntoNote(s.sheet, s.id);
  turnIntoBoard(s.sheet, s.id);
  assert.equal(statusOf(card(s, '[/] a')), 'wip');
  console.log('ok - a bare [/] line keeps the card WIP');
}

{
  // A note the old build folded: "[/]" was words of the card's title then, and the card was set to Done with a rank.
  const old = (edit: (text: string) => string): { s: { sheet: RawSheet; id: string }; pay: RawTopic } => {
    const s = noteSheet('Chores\n- \\[/] pay\n- [ ] call');
    turnIntoBoard(s.sheet, s.id);
    const pay = card(s, '\\[/] pay') ?? card(s, '[/] pay');
    pay.title = '[/] pay';
    setStatus(pay, 'done', '2026-12-20');
    pay.formaTask = { ...taskOf(pay), rank: 'm' };
    turnIntoNote(s.sheet, s.id);
    setNoteText(top(s), edit('Chores\n- [/] pay\n- [ ] call'));
    turnIntoBoard(s.sheet, s.id);
    return { s, pay: card(s, 'pay') };
  };
  for (const edit of [(t: string) => t, (t: string) => t.replace('Chores\n', 'Chores\n- new\n')]) {
    const { s, pay } = old(edit);
    assert.equal(statusOf(pay), 'done', 'the status given after "[/]" was written wins over it');
    assert.equal(taskOf(pay).done, '2026-12-20');
    assert.equal(taskOf(pay).rank, 'm', 'and the rest comes back with the line');
    assert.equal((top(s).formaKeep as { orphans?: unknown[] } | undefined)?.orphans, undefined, 'no record is left waiting');
    turnIntoNote(s.sheet, s.id);
    assert.match(noteText(top(s)), /- \[x\] pay/, 'the box then says so');
  }
  console.log('ok - an old "[/]" card keeps its status and its rank');
}
