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
