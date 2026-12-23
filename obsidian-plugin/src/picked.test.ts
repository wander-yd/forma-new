// What "#waiting" and "!1" picked while a note, a card or a subtask was typed do when it closes (design docs/design/
// typing-tags-priority.md, I3): the tags go on the Node, a note box takes no priority, and the text and the picks are one
// undo step. Run with `npm test`.

import assert from 'node:assert/strict';
import { ViewHost } from './viewhost';
import { findTopic, type XmindDoc } from './xmind';
import { noteText, textToNote } from './note';
import { tagsOf } from './tags';
import { priorityOf } from './board/priority';
import { applyPicked } from './viewmenu';
import { addSubtask } from './board/objectcards';
import { writeCard } from './board/cards';

const makeDoc = (): XmindDoc => {
  const note = textToNote('Shopping #wait');
  note.id = 'n';
  note.position = { x: 100, y: 100 };
  return { entries: {}, sheets: [{ id: 'sheet', rootTopic: { id: 'root', children: { attached: [{ id: 'a', title: 'A' }], detached: [note] } } }] };
};
/** The file's top Node now (an undo puts back an earlier copy of it). */
const rootOf = (host: ViewHost) => host.doc!.sheets[0].rootTopic;
const make = () => {
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => true, plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {} });
  const doc = makeDoc();
  host.open(doc);
  return { host, root: doc.sheets[0].rootTopic };
};

// A note box takes the tag, not the priority; the text and the tag are one undo step.
{
  const { host, root } = make();
  host.setNoteBody('n', 'Shopping', { tags: ['waiting'], priority: 2 });
  const n = findTopic(root, 'n')!;
  assert.equal(noteText(n), 'Shopping');
  assert.deepEqual(tagsOf(n), ['waiting'], 'the whole note box has the tag');
  assert.equal(priorityOf(n), 0, 'a note box takes no priority');
  host.undo();
  assert.equal(noteText(findTopic(rootOf(host), 'n')!), 'Shopping #wait', 'one undo gives the words back');
  assert.deepEqual(tagsOf(findTopic(rootOf(host), 'n')!), [], '…and takes the tag off');
  assert.equal(host.canUndo, false);
}

// A Node, a card: tags and priority; a tag it has already is not added twice.
{
  const { host, root } = make();
  const a = findTopic(root, 'a')!;
  host.change(() => { writeCard(root, 'a', 'Call mum'); applyPicked(root, a, { tags: ['waiting', 'Waiting'], priority: 1 }); return 'a'; });
  assert.deepEqual(tagsOf(a), ['waiting']);
  assert.equal(priorityOf(a), 1);
  host.undo();
  assert.deepEqual(tagsOf(findTopic(rootOf(host), 'a')!), []);
  assert.equal(priorityOf(findTopic(rootOf(host), 'a')!), 0);
}

// A subtask added with its picks: they go on the new subtask, in the same step as the subtask itself.
{
  const { host, root } = make();
  let made: string | null = null;
  host.change(() => {
    made = addSubtask(root, 'a', 'Buy milk');
    const t = made ? findTopic(root, made) : null;
    if (t) applyPicked(root, t, { tags: ['home'], priority: 3 });
    return made;
  });
  const t = findTopic(root, made!)!;
  assert.deepEqual(tagsOf(t), ['home']);
  assert.equal(priorityOf(t), 3);
  host.undo();
  assert.equal(findTopic(rootOf(host), made!), null, 'one undo takes the subtask and its picks away');
}

// Nothing picked: nothing changes.
{
  const { root } = make();
  const a = findTopic(root, 'a')!;
  applyPicked(root, a, undefined);
  applyPicked(root, a, { tags: [], priority: undefined });
  assert.deepEqual(tagsOf(a), []);
}
console.log('picked ok');
