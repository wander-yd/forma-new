// Note into a map: the root rule and numbered-list levels (docs/decisions.md, 2026-12-14). Run with `npm test`.
//
// Direct "Turn into mind map" and "Paste as mind map" must give the same tree, with one root:
// a heading or one short line right before the list (a trailing ":" dropped), else a root named
// "Central Node". Items at the same level are siblings under it. "Back to note" gives the text back.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { noteOf, noteText, textToNote } from './index';
import { outlineText, textToClipAs, turnIntoMap, turnIntoNote } from '../paste';

type T = string | [string, T[]];
function shape(ts: RawTopic[]): T[] {
  return ts.map((t) => {
    const name = noteOf(t) ? `${t.title} {${noteOf(t)}}` : t.title ?? '';
    const kids = attached(t);
    return kids.length ? [name, shape(kids)] : name;
  });
}

function sheetWith(topics: RawTopic[]): RawSheet {
  const root: RawTopic = { id: 'root', title: 'Central' };
  topics.forEach((t, i) => { t.position = { x: 0, y: i * 200 }; });
  root.children = { detached: topics };
  return { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
}

/** The note turned into a map the direct way: the floating maps it became. */
function direct(text: string, perParagraph = false): { tops: RawTopic[]; sheet: RawSheet; id: string } {
  const note = textToNote(text);
  const sheet = sheetWith([note]);
  turnIntoMap(sheet, note.id, perParagraph);
  return { tops: sheet.rootTopic.children!.detached as RawTopic[], sheet, id: note.id };
}

/** The same text pasted as a mind map. */
const pasted = (text: string): T[] => shape(textToClipAs(text, 'map').topics);

// 1. Items at one level, nothing above them: one root, "Central Node", and the items are its children.
{
  const text = '1. Apples\n2. Pears\n3. Plums';
  const { tops } = direct(text);
  assert.equal(tops.length, 1, 'one map, not three');
  assert.deepEqual(shape(tops), [['Central Node', ['Apples', 'Pears', 'Plums']]]);
  assert.deepEqual(pasted(text), shape(tops), 'pasting gives the same tree');
}
// ...also when the first item has sub-items of its own.
{
  const text = '1. Milk\n   a. Oat\n   b. Soy\n2. Eggs\n3. Bread';
  const { tops } = direct(text);
  assert.deepEqual(shape(tops), [['Central Node', [['Milk', ['Oat', 'Soy']], 'Eggs', 'Bread']]]);
  assert.deepEqual(pasted(text), shape(tops));
}
// Bullets are the same.
assert.deepEqual(shape(direct('- a\n- b').tops), [['Central Node', ['a', 'b']]]);
console.log('ok - root rule: same-level items get a Central Node root');

// 2. A heading or one short line right before the list is the root; the colon is dropped.
{
  const withLine = 'Groceries:\n1. Milk\n2. Eggs\n3. Bread';
  assert.deepEqual(shape(direct(withLine).tops), [['Groceries', ['Milk', 'Eggs', 'Bread']]]);
  assert.deepEqual(pasted(withLine), [['Groceries', ['Milk', 'Eggs', 'Bread']]]);
  const withHeading = '# Shopping\n1. Milk\n2. Eggs';
  assert.deepEqual(shape(direct(withHeading).tops), [['Shopping', ['Milk', 'Eggs']]]);
  assert.deepEqual(pasted(withHeading), [['Shopping', ['Milk', 'Eggs']]]);
  // Every item is a child: the first one is no root of the others.
  const { tops } = direct(withLine);
  assert.equal(tops.length, 1);
}
// A long sentence above the list is not a name for it: Central Node is the root, the sentence a node with the list.
{
  const sentence = 'Everything I need to buy for the weekend trip, written down in one long sentence here';
  const { tops } = direct(`${sentence}\n- a\n- b`);
  assert.deepEqual(shape(tops), [['Central Node', [[sentence, ['a', 'b']]]]]);
}
// A line that is long is not a title: it stays text, and the items get Central Node.
{
  const long = 'This paragraph is far too long to be the name of the list that follows it, truly.';
  const text = `1. One\n2. Two\n\n${long}`;
  const { tops } = direct(text);
  assert.deepEqual(shape(tops), [['Central Node', ['One', 'Two']], long]);
}
console.log('ok - root rule: a heading or short line before the list is the root');

// 3. Back to note gives the text back exactly, with or without the Central Node root.
for (const text of [
  '1. Apples\n2. Pears\n3. Plums',
  '1. Milk\n   a. Oat\n   b. Soy\n2. Eggs\n3. Bread',
  'Groceries:\n1. Milk\n2. Eggs',
  '# Shopping\n- a\n- b',
  '1. One\n2. Two\n\nAnother paragraph.\n- x',
]) {
  for (const perParagraph of [false, true]) {
    const { tops, sheet, id } = direct(text, perParagraph);
    turnIntoNote(sheet, tops.map((t) => t.id));
    assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, `${JSON.stringify(text)} (${perParagraph ? 'paragraphs' : 'map'})`);
    assert.equal((sheet.rootTopic.children!.detached as RawTopic[]).length, 1);
  }
}
// A Central Node root that the user renamed or gave a note is a line of the note again.
{
  const { tops, sheet, id } = direct('1. A\n2. B');
  tops[0].title = 'Letters';
  turnIntoNote(sheet, [tops[0].id]);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Letters\n1. A\n2. B');
  // ...which reads back as a root named Letters.
  turnIntoMap(sheet, id);
  assert.deepEqual(shape(sheet.rootTopic.children!.detached as RawTopic[]), [['Letters', ['A', 'B']]]);
}
// Only some of the parts: a Central Node folds back alone, and a part beside it folds back alone.
{
  const text = '1. One\n2. Two\n\nPara\n- x';
  const a = direct(text);
  assert.equal(a.tops.length, 2);
  turnIntoNote(a.sheet, [a.tops[1].id]);
  assert.equal(noteText(findTopic(a.sheet.rootTopic, a.tops[1].id)!), 'Para\n- x');
  assert.deepEqual(shape([findTopic(a.sheet.rootTopic, a.id)!]), [['Central Node', ['One', 'Two']]], 'the root is untouched');
  const b = direct(text);
  turnIntoNote(b.sheet, [b.id]);
  assert.equal(noteText(findTopic(b.sheet.rootTopic, b.id)!), '1. One\n2. Two');
  assert.ok((b.sheet.rootTopic.children!.detached as RawTopic[]).length === 2, 'the other part stays a map');
}
// A label's colon is dropped for the root only: renaming a nested label sticks.
{
  const { tops, sheet, id } = direct('Todo:\n- Tasks:\n  - a\n- b');
  assert.deepEqual(shape(tops), [['Todo', [['Tasks:', ['a']], 'b']]]);
  attached(tops[0])[0].title = 'Tasks';
  turnIntoNote(sheet, [tops[0].id]);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Todo:\n- Tasks\n  - a\n- b');
}
// A topic added to the new root joins the note's list.
{
  const { tops, sheet, id } = direct('1. A\n2. B');
  tops[0].children!.attached!.push({ id: 'c', title: 'C' });
  turnIntoNote(sheet, [tops[0].id]);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), '1. A\n2. B\n3. C');
}
console.log('ok - root rule: Back to note drops the synthetic root');

// 4. Levels written 1. / 1.1 / 1.1.1 nest by their numbers, with or without indents.
{
  const plain = '1. Milk\n1.1 Oat\n1.2 Soy\n1.2.1 Barista\n2. Eggs\n2.1 Free range';
  const indented = '1. Milk\n   1.1 Oat\n   1.2 Soy\n      1.2.1 Barista\n2. Eggs\n   2.1 Free range';
  const want: T[] = [['Central Node', [['Milk', ['Oat', ['Soy', ['Barista']]]], ['Eggs', ['Free range']]]]];
  for (const text of [plain, indented]) {
    assert.deepEqual(pasted(text), want, 'pasted');
    assert.deepEqual(shape(direct(text).tops), want, 'direct');
    const { tops, sheet, id } = direct(text);
    turnIntoNote(sheet, tops.map((t) => t.id));
    assert.equal(noteText(findTopic(sheet.rootTopic, id)!), text, 'Back to note is exact');
  }
  // A decimal at the start of an ordinary line is not a level: there is no 1.4 open above it, nor an item "2".
  assert.deepEqual(pasted('1. Buy milk\n1.5 litres of it.\n2. Eggs'), [['Central Node', ['Buy milk {1.5 litres of it.}', 'Eggs']]]);
  assert.deepEqual(pasted('Shopping\n- Milk\n2.5 litres of it.\n- Eggs'), [['Shopping', ['Milk {2.5 litres of it.}', 'Eggs']]]);
}
console.log('ok - numbered levels 1. / 1.1 / 1.1.1');

// 5. Copy as outline, then paste and convert, gives the tree that converting the note directly gives.
{
  for (const text of ['1. Apples\n2. Pears\n3. Plums', 'Groceries:\n1. Milk\n   a. Oat\n2. Eggs', '1. Milk\n1.1 Oat\n2. Eggs']) {
    const { tops, sheet } = direct(text);
    const outline = outlineText(sheet, tops.map((t) => t.id));
    const again = direct(outline);
    assert.deepEqual(shape(again.tops), shape(tops), `${JSON.stringify(text)} through its outline`);
  }
}
// "Turn each paragraph into a node" also gives the items one root.
assert.deepEqual(shape(direct('1. Apples\n2. Pears', true).tops), [['Central Node', ['Apples', 'Pears']]]);
console.log('ok - root rule: direct convert and the outline path give the same tree');
