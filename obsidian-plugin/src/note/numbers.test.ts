// Numbers on the Nodes of a numbered list (decided 2026-12-23). Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { layoutTree, withNumbers, type Measure } from '../layout';
import { materialize, copyTopics, turnIntoMap, turnIntoNote } from '../paste';
import { canShowNumbers, noteText, numberLabels, setNoteText, setNumbers, showsNumbers, textToNote } from './index';

/** A note box with [text], turned into a map: the sheet and the map's top Node. */
function mapOf(text: string): { sheet: RawSheet; id: string; top: () => RawTopic } {
  const note = textToNote(text);
  note.position = { x: 0, y: 0 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  const sheet = { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
  turnIntoMap(sheet, note.id);
  return { sheet, id: note.id, top: () => findTopic(sheet.rootTopic, note.id)! };
}

/** Each Node under [t] as "number title", nested. */
function shown(sheet: RawSheet, t: RawTopic): unknown[] {
  const labels = numberLabels(sheet.rootTopic);
  return attached(t).map((k) => {
    const name = `${labels.get(k.id) ? `${labels.get(k.id)} ` : ''}${k.title}`;
    return attached(k).length ? [name, shown(sheet, k)] : name;
  });
}

const back = (sheet: RawSheet, id: string): string => {
  turnIntoNote(sheet, id);
  return noteText(findTopic(sheet.rootTopic, id)!);
};

// A numbered list shows its numbers, in the shapes of a note box; a bullet list shows none.
{
  const text = 'Plan\n1. one\n\t1. inner\n\t2. inner two\n2. two\n\t- dot\n\t- dot two';
  const m = mapOf(text);
  assert.deepEqual(shown(m.sheet, m.top()), [['1. one', ['a. inner', 'b. inner two']], ['2. two', ['dot', 'dot two']]]);
  assert.equal(showsNumbers(m.top()), true);
  assert.equal(back(m.sheet, m.id), text, 'back to the same note');
  assert.equal(m.top()['formaNumbers'], undefined, 'on is not kept on the note: its lines carry the numbers');
}

// A list of bullets: no numbers, no switch, no menu item.
{
  const m = mapOf('Buy\n- eggs\n- milk');
  assert.deepEqual(shown(m.sheet, m.top()), ['eggs', 'milk']);
  assert.equal(m.top()['formaNumbers'], undefined);
  assert.equal(canShowNumbers(m.top()), false);
}

// Typed shapes are kept, a list that starts at 5 starts at 5, and "1. 1. 1." counts up as the note box shows it.
{
  assert.deepEqual(shown(...pair('Steps\na) one\nb) two')), ['a) one', 'b) two']);
  assert.deepEqual(shown(...pair('Steps\n5. five\n6. six')), ['5. five', '6. six']);
  assert.deepEqual(shown(...pair('Steps\n1. a\n1. b\n1. c')), ['1. a', '2. b', '3. c']);
}
function pair(text: string): [RawSheet, RawTopic] {
  const m = mapOf(text);
  return [m.sheet, m.top()];
}

// Items with nothing above them: the made root numbers them.
{
  const m = mapOf('1. Health\n2. Work');
  assert.equal(m.top().title, 'Central Node');
  assert.deepEqual(shown(m.sheet, m.top()), ['1. Health', '2. Work']);
}

// Dragged to another place, deleted, added: the numbers are counted again, and the note agrees.
{
  const m = mapOf('Plan\n1. one\n2. two\n3. three');
  const kids = m.top().children!.attached as RawTopic[];
  kids.unshift(kids.pop()!);
  assert.deepEqual(shown(m.sheet, m.top()), ['1. three', '2. one', '3. two']);
  kids.splice(1, 1);
  kids.push({ id: 'new', title: 'new' });
  assert.deepEqual(shown(m.sheet, m.top()), ['1. three', '2. two', '3. new']);
  assert.equal(back(m.sheet, m.id), 'Plan\n1. three\n2. two\n3. new');
}

// Every item replaced by new Nodes: still numbered, in the map and back in the note.
{
  const m = mapOf('Plan\n1. one\n2. two');
  m.top().children!.attached = [{ id: 'x', title: 'x' }, { id: 'y', title: 'y' }];
  assert.deepEqual(shown(m.sheet, m.top()), ['1. x', '2. y']);
  assert.equal(back(m.sheet, m.id), 'Plan\n1. x\n2. y');
}

// A numbered Node dragged among bullets is a bullet.
{
  const m = mapOf('Plan\n1. one\n\t- dot\n2. two');
  const [one, two] = attached(m.top());
  (one.children!.attached as RawTopic[]).push(two);
  (m.top().children!.attached as RawTopic[]).pop();
  assert.deepEqual(shown(m.sheet, m.top()), [['1. one', ['dot', 'two']]]);
}

// Turned off: no numbers, the menu item stays, and off is remembered through Back to note and back again.
{
  const text = '# Plan\n## Steps\n1. one\n2. two';
  const m = mapOf(text);
  const steps = (): RawTopic => attached(m.top())[0];
  assert.equal(setNumbers(steps(), false), true);
  assert.equal(setNumbers(steps(), false), false);
  assert.deepEqual(shown(m.sheet, steps()), ['one', 'two']);
  assert.equal(canShowNumbers(steps()), true);
  assert.equal(back(m.sheet, m.id), text, 'the note keeps its numbered list');
  turnIntoMap(m.sheet, m.id);
  assert.equal(steps()['formaNumbers'], false);
  // The line of the parent deleted: nothing waits on the note only because its numbers were off.
  turnIntoNote(m.sheet, m.id);
  const note = findTopic(m.sheet.rootTopic, m.id)!;
  setNoteText(note, '# Plan\n- other');
  turnIntoMap(m.sheet, m.id);
  assert.ok(!JSON.stringify(findTopic(m.sheet.rootTopic, m.id)!['formaKeep'] ?? {}).includes('formaNumbers'));
}

// The top Node's own switch turned off is on the note box itself, and stays.
{
  const m = mapOf('Plan\n1. one\n2. two');
  setNumbers(m.top(), false);
  turnIntoNote(m.sheet, m.id);
  turnIntoMap(m.sheet, m.id);
  assert.deepEqual(shown(m.sheet, m.top()), ['one', 'two']);
}

// Turning numbers off changes only what is drawn: Back to note writes new Nodes as numbered lines all the same.
{
  const m = mapOf('Plan\n1. one\n2. two');
  setNumbers(m.top(), false);
  m.top().children!.attached = [{ id: 'x', title: 'x' }, { id: 'y', title: 'y' }];
  assert.equal(back(m.sheet, m.id), 'Plan\n1. x\n2. y');
}

// A new Node under a bullet list is a list item too: what is numbered under it is one level deeper, as in the note.
{
  const m = mapOf('Plan\n- dot\n- dot two');
  const added: RawTopic = { id: 'new', title: 'new', formaNumbers: true, children: { attached: [{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }] } };
  (m.top().children!.attached as RawTopic[]).push(added);
  assert.deepEqual(shown(m.sheet, m.top()), ['dot', 'dot two', ['new', ['a. a', 'b. b']]]);
}

// A copy keeps the numbers.
{
  const m = mapOf('Plan\n1. one\n2. two');
  const [copy] = materialize(copyTopics(m.sheet, [m.id])).topics;
  const sheet = { id: 's', title: 's', rootTopic: { id: 'r', title: 'r', children: { attached: [copy] } } } as unknown as RawSheet;
  assert.deepEqual(shown(sheet, copy), ['1. one', '2. two']);
}

// The layout gives the number its room: the box is that much wider; a set width holds and the words wrap earlier.
{
  const m = mapOf('Plan\n1. one\n2. two');
  const widths: (number | undefined)[] = [];
  const measure: Measure = (text, _depth, customWidth) => { widths.push(customWidth); return { w: customWidth ?? text.length * 10, h: 20 }; };
  const labels = numberLabels(m.sheet.rootTopic);
  const [first, second] = attached(m.top());
  second.customWidth = 100;
  const boxes = layoutTree(m.sheet.rootTopic, withNumbers(measure, labels, () => 15));
  const box = (id: string) => boxes.find((b) => b.id === id)!;
  assert.deepEqual(box(first.id).num, { text: '1.', w: 15 });
  assert.equal(box(first.id).w, 45);
  assert.equal(box(second.id).w, 100);
  assert.ok(widths.includes(85));
  assert.equal(box(m.id).num, undefined);
}

console.log('list numbers ok');
