// Two consumers of the same open file. No SVG, Obsidian or map layout in either consumer.
import assert from 'node:assert/strict';
import { ViewHost } from './viewhost';
import { findTopic, type XmindDoc } from './xmind';
import { textToNote, noteText } from './note';
import { TASK_KEY, badgeMap, isReference } from './board/model';
import { referenceItem } from './viewmenu';

const makeDoc = (): XmindDoc => {
  const note = textToNote('First');
  note.id = 'n';
  note.position = { x: 100, y: 100 };
  return {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: {
      id: 'root', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], detached: [note] },
    } }],
  };
};

{
  const calls: string[] = [];
  const host = new ViewHost({
    cancelReveal: () => calls.push('cancel'),
    render: () => calls.push('render'),
    save: () => calls.push('save'),
    edit: (id) => calls.push('edit ' + id),
    insertInEditor: (id, text) => { calls.push('insert ' + id + ' ' + text); return true; },
    plainNote: (text) => ({ w: 40, h: text.split('\n').length * 20, lines: text.split('\n') }),
    notice: () => {},
  });
  const doc = makeDoc();
  host.open(doc);
  host.bus.on('change', () => calls.push('change'));
  const pick = (ids: string[]) => host.send({ do: 'select', ids });
  const other = (view: ViewHost) => ({
    edit: () => view.send({ do: 'edit' }),
    undo: () => view.send({ do: 'undo' }),
    redo: () => view.send({ do: 'redo' }),
  });
  const second = other(host);
  pick(['b', 'a']);
  second.edit();
  assert.equal(host.selected, 'a');
  assert.deepEqual(calls.splice(0), ['render', 'edit a']);
  host.send({ do: 'status', status: 'wip' });
  assert.deepEqual(host.selectedIds, ['b', 'a']);
  assert.deepEqual(calls.splice(0), ['cancel', 'change', 'render', 'save']);
  const topic = (id: string) => findTopic(doc.sheets[0].rootTopic, id)!;
  assert.deepEqual(topic('b').formaTask, { status: 'wip' });
  second.undo();
  assert.equal(host.doc, doc);
  assert.equal(topic('b').formaTask, undefined);
  assert.deepEqual(host.selectedIds, ['a']);
  assert.equal(host.canUndo, false);
  assert.equal(host.canRedo, true);
  assert.deepEqual(calls.splice(0), ['cancel', 'render', 'save']);
  host.change(() => null);
  assert.deepEqual(calls.splice(0), ['cancel', 'change']);
  assert.equal(host.canRedo, true);
  second.redo();
  assert.deepEqual(topic('a').formaTask, { status: 'wip' });
  host.selected = 'n';
  host.setNoteBody('n', 'First\nSecond');
  assert.equal(noteText(topic('n')), 'First\nSecond');
  assert.deepEqual(topic('n').position, { x: 100, y: 110 });
  second.undo();
  assert.equal(noteText(topic('n')), 'First');
  assert.deepEqual(topic('n').position, { x: 100, y: 100 });
  assert.equal(host.insertInEditor('n', 'line'), true);
  assert.equal(calls[calls.length - 1], 'insert n line');
  host.selected = 'a';
  host.send({ do: 'copy' });
  const copied = host.clipboard.decode(null, false, false, 'note');
  assert.equal(copied.clip?.topics[0].title, 'A');
  host.send({ do: 'cut' });
  assert.equal(topic('a'), null);
  second.undo();
  assert.equal(topic('a').title, 'A');
  host.open(makeDoc());
  assert.equal(host.selected, null);
  assert.equal(host.canUndo || host.canRedo, false);
  assert.notEqual(host.doc, doc);
}
console.log('ok - shared view host');

// Reference on a multi-select that mixes Reference and plain Nodes (the Nodes marked earlier end up under the one marked now).
{
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 'sheet', rootTopic: { id: 'root', children: { attached: [
    { id: 'top', title: 'Top', children: { attached: [
      { id: 'mid', title: 'Mid', [TASK_KEY]: { kind: 'reference' }, children: { attached: [{ id: 'kid', title: 'Kid', [TASK_KEY]: { kind: 'reference' } }] } },
      { id: 'plain', title: 'Plain' },
    ] } },
    { id: 'other', title: 'Other' },
  ] } } }] };
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => true,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  host.open(doc);
  const root = doc.sheets[0].rootTopic;
  const ids = ['kid', 'top', 'mid', 'plain', 'other'];
  host.send({ do: 'select', ids });
  const item = referenceItem(root, host.selectedIds);
  assert.ok(item && item !== '-' && 'cmd' in item, 'the Reference item is offered on the mix');
  host.send(item.cmd);
  for (const id of ids) assert.equal(isReference(findTopic(root, id)!), true, `${id} is Reference`);
  const badges = badgeMap(root);
  for (const id of ids) assert.equal(badges.get(id), 'ref', `${id} shows the Ref mark`);
  assert.deepEqual(host.selectedIds, ids, 'the selection stays');
  const again = referenceItem(root, host.selectedIds);
  assert.ok(again && again !== '-' && 'cmd' in again, 'and the item is still offered');
  assert.equal(again.checked, true);
  host.send(again.cmd);
  for (const id of ids) assert.equal(isReference(findTopic(root, id)!), false, `${id} is a task again`);
}

// Tags… (design 2026-12-15, tags T2): a tag goes to every selected Node and note box that takes tags, as one undo step; the
// selection stays; a Node that is no place for one (a Sprint box, a free picture) is left alone.
{
  const note = textToNote('First');
  note.id = 'n';
  note.position = { x: 100, y: 100 };
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 's', rootTopic: {
    id: 'root', children: { attached: [{ id: 'a', title: 'A', labels: ['waiting'] }, { id: 'b', title: 'B' }, { id: 'brd', title: 'Board', formaKanban: { open: true } }, { id: 'tbl', title: '| a | b |\n| - | - |\n| 1 | 2 |' }], detached: [note, { id: 'pic', title: '![[a.png]]', formaFile: { target: 'a.png' } }] },
  } }] };
  let saved = 0;
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => { saved++; }, edit: () => {}, insertInEditor: () => true,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  host.open(doc);
  const labels = (id: string): unknown => findTopic(host.doc!.sheets[0].rootTopic, id)!.labels; // undo puts the saved tree back
  const ids = ['a', 'b', 'n', 'pic'];
  host.send({ do: 'select', ids });
  assert.equal(host.setTagOn(ids, 'Waiting', true), true);
  assert.deepEqual(labels('a'), ['waiting'], 'a tag it has (any case) is not added twice');
  assert.deepEqual(labels('b'), ['Waiting']);
  assert.deepEqual(labels('n'), ['Waiting'], 'a note box takes a tag');
  assert.equal(labels('pic'), undefined, 'a free picture does not');
  // What has no place for chips takes no tag (a tag nobody can see could not be taken away): an open board, a table Node.
  assert.equal(host.setTagOn(['brd', 'tbl'], 'x', true), false);
  assert.equal(labels('brd'), undefined);
  assert.equal(labels('tbl'), undefined);
  assert.deepEqual(host.selectedIds, ids, 'the selection stays');
  assert.equal(saved, 1);
  assert.equal(host.setTagOn(ids, 'waiting', true), false, 'nothing to do: no step, no save');
  assert.equal(saved, 1);
  assert.equal(host.setTagOn(ids, 'WAITING', false), true);
  for (const id of ['a', 'b', 'n']) assert.equal(labels(id), undefined, `${id} has no tags left`);
  host.send({ do: 'undo' });
  assert.deepEqual(labels('b'), ['Waiting'], 'one undo brings the tag back on all of them');
  assert.deepEqual(labels('a'), ['waiting']);
}
console.log('ok - tags on the selection');
