// "Back to note" on some of the maps one note became: only the selected ones fold back.
import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { noteText } from './model';
import { canTurnIntoNote, turnIntoMap, turnIntoNote } from './convert';
import { textToClipAs } from '../paste';

// Three paragraphs, each with a list: three maps. (Items at one level with nothing above them are one map: root.test.ts.)
const TEXT = 'Health\n1. Diet\n\nStudy\n1. Read\n\nRest\n1. Sleep';

/** A sheet with the note on it, turned into a mind map: the ids of its three parts, in note order. */
function converted(): { sheet: RawSheet; parts: string[] } {
  const clip = textToClipAs(TEXT, 'note');
  const topics = clip.topics;
  topics.forEach((t) => { t.position = { x: 0, y: 0 }; });
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: topics } };
  const sheet = { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
  const parts = turnIntoMap(sheet, topics[0].id);
  parts.forEach((id, i) => { findTopic(root, id)!.position = { x: 0, y: i * 200 }; });
  return { sheet, parts };
}
const text = (s: RawSheet, id: string): string => noteText(findTopic(s.rootTopic, id)!);
const has = (s: RawSheet, id: string): boolean => !!findTopic(s.rootTopic, id);

// One part selected: only it folds back; the others stay maps.
{
  const { sheet, parts } = converted();
  assert.equal(parts.length, 3);
  assert.deepEqual(turnIntoNote(sheet, [parts[1]]), [parts[1]]);
  assert.equal(text(sheet, parts[1]), 'Study\n1. Read');
  assert.ok(has(sheet, parts[0]) && has(sheet, parts[2]), 'the unselected parts are still there');
  assert.ok(attached(findTopic(sheet.rootTopic, parts[0])!).length > 0, 'and still maps');
  assert.ok(canTurnIntoNote(sheet.rootTopic, parts[0]), 'they can still go back');
}
// Two selected: they merge in canvas order into the top one, which stays where it was.
{
  const { sheet, parts } = converted();
  assert.deepEqual(turnIntoNote(sheet, [parts[2], parts[0]]), [parts[0]], 'the top one keeps its place');
  assert.equal(text(sheet, parts[0]), 'Health\n1. Diet\n\nRest\n1. Sleep', 'in canvas order');
  assert.ok(!has(sheet, parts[2]), 'the other selected one folded in');
  assert.ok(has(sheet, parts[1]), 'the unselected one is untouched');
}
// The whole original group, unchanged: the exact original text.
{
  const { sheet, parts } = converted();
  turnIntoNote(sheet, [parts[2], parts[1], parts[0]]);
  assert.equal(text(sheet, parts[0]), TEXT);
  assert.deepEqual(parts.slice(1).filter((p) => has(sheet, p)), []);
}
// A single id still works (the old call) and means only that one.
{
  const { sheet, parts } = converted();
  turnIntoNote(sheet, parts[0]);
  assert.ok(has(sheet, parts[1]) && has(sheet, parts[2]));
}
console.log('ok - back to note folds back only the selected maps');
