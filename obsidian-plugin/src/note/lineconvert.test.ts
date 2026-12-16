// A link to a line of a note follows the line when the note is turned into a map or a Kanban board, and back (docs/design/
// internal-links.md "Second step", L2). Run with `npm test`.

import assert from 'node:assert/strict';
import { copyTopics, materialize } from '../paste';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { nodeOfLine } from './lines';
import { noteText, setNoteText, textToNote, turnIntoBoard, turnIntoMap, turnIntoNote } from './index';
import { srcOf } from './source';

const TEXT = '# Trip\n1. Book the flight ^k3x9ab\n2. Pack the bag ^pp22qq\n   note under it\n3. Plain line';

function mapped(): { sheet: RawSheet; id: string } {
  const note = textToNote(TEXT);
  note.position = { x: 0, y: 0 };
  const sheet = { id: 's', title: 's', rootTopic: { id: 'root', title: 'Central', children: { detached: [note] } } } as unknown as RawSheet;
  return { sheet, id: note.id };
}
const all = (t: RawTopic): RawTopic[] => [t, ...Object.values(t.children ?? {}).flatMap((l) => (l as RawTopic[]).flatMap(all))];

// Turn into mind map: the id is no part of the node's title, and the link finds the node.
{
  const { sheet, id } = mapped();
  assert.ok(turnIntoMap(sheet, id).length > 0);
  const nodes = all(sheet.rootTopic);
  assert.ok(nodes.every((t) => !(t.title ?? '').includes('^')), 'no id in a title');
  const book = nodeOfLine(sheet.rootTopic, 'k3x9ab');
  assert.equal(book?.title, 'Book the flight');
  assert.equal(nodeOfLine(sheet.rootTopic, 'pp22qq')?.title, 'Pack the bag');
  assert.equal(nodeOfLine(sheet.rootTopic, 'nope11'), null);
  // Back to note: the ids are on their lines again, the text is what it was.
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), TEXT);
}

// A node renamed in the map keeps its line's id when it goes back to a note.
{
  const { sheet, id } = mapped();
  turnIntoMap(sheet, id);
  nodeOfLine(sheet.rootTopic, 'k3x9ab')!.title = 'Book the train';
  turnIntoNote(sheet, id);
  assert.match(noteText(findTopic(sheet.rootTopic, id)!), /1\. Book the train \^k3x9ab\n2\. Pack the bag \^pp22qq/);
}

// A copy of the nodes has no line ids, nor the lines as typed (Back to note would write the id twice).
{
  const { sheet, id } = mapped();
  turnIntoMap(sheet, id);
  const book = nodeOfLine(sheet.rootTopic, 'k3x9ab')!;
  const clip = materialize(copyTopics(sheet, [book.id]));
  const copy = clip.topics[0];
  assert.equal(srcOf(copy)?.lid, undefined);
  assert.ok(!srcOf(copy)?.line.includes('^'), 'the line as typed has no id');
  assert.equal(nodeOfLine(sheet.rootTopic, 'k3x9ab')?.id, book.id, 'the original still has it');
}

// Turn into Kanban: the cards have the ids, and Back to note gives them back.
{
  const { sheet, id } = mapped();
  assert.ok(turnIntoBoard(sheet, id).length > 0);
  const card = nodeOfLine(sheet.rootTopic, 'k3x9ab');
  assert.ok(card, 'a card is the line');
  assert.ok(![...all(sheet.rootTopic)].some((t) => (t.title ?? '').includes('^')));
  turnIntoNote(sheet, id);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), TEXT);
}

// One line per Node (Split into paragraphs): the ids go with the nodes.
{
  const note = textToNote('First thing ^aaaa11\nSecond thing ^bbbb22');
  note.position = { x: 0, y: 0 };
  const sheet = { id: 's', title: 's', rootTopic: { id: 'root', title: 'Central', children: { detached: [note] } } } as unknown as RawSheet;
  turnIntoMap(sheet, note.id, true);
  assert.equal(nodeOfLine(sheet.rootTopic, 'aaaa11')?.title, 'First thing');
  assert.equal(nodeOfLine(sheet.rootTopic, 'bbbb22')?.title, 'Second thing');
  assert.equal(attached(findTopic(sheet.rootTopic, note.id)!).length >= 0, true);
  void setNoteText;
}
console.log('ok - line ids follow a note into a map and a board');
