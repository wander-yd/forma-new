// Move to… another page (src/pagesend.ts, and its writes in store/doorfiles.ts): what leaves one map stands in the
// other, and Undo puts both back exactly. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from './core/files';
import { newForma, readMap, writeMap } from './forma';
import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from './xmind';
import { giveBack, noteFrames, receive, sendRefusal, sendable, takeToSend } from './pagesend';
import { DoorFiles } from './store/doorfiles';
import { MapStores } from './store/registry';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const source = (): RawSheet => ({
  id: 's', title: 'Sheet',
  rootTopic: {
    id: 'root', title: 'Todo',
    children: {
      attached: [{ id: 'inbox', title: 'Inbox', boundaries: [{ id: 'f', range: '(0,1)' }], children: { attached: [
        { id: 'a', title: 'call the bank', labels: ['home'], children: { attached: [{ id: 'a1', title: 'ask about the card' }] } },
        { id: 'b', title: 'buy milk' },
        { id: 'c', title: 'book a table' },
      ] } }],
      detached: [{ id: 'n', title: 'a note', formaNote: true, position: { x: 10, y: 20 } }],
    },
  },
  relationships: [{ id: 'r', end1Id: 'a1', end2Id: 'b' }, { id: 'out', end1Id: 'b', end2Id: 'c' }],
}) as unknown as RawSheet;

const other = (): RawSheet => ({ id: 's2', title: 'Sheet', rootTopic: { id: 'root2', title: 'Work', children: { attached: [{ id: 'w', title: 'Week' }] } } }) as unknown as RawSheet;

const titles = (t: RawTopic | null): string[] => (t ? attached(t).map((c) => c.title ?? '') : []);

// The top ones of what is selected go, not the central Node.
assert.deepEqual(sendable(source().rootTopic, ['root', 'a', 'a1', 'n']), ['a', 'n']);

// Taken out, put in a branch, and put back: both maps are as they were.
{
  const from = source(), to = other();
  const sent = takeToSend(from, ['a', 'b', 'n']);
  assert.deepEqual(titles(findTopic(from.rootTopic, 'inbox')), ['book a table']);
  assert.equal(detachedOf(from.rootTopic).length, 0);
  assert.deepEqual(from.relationships, [], 'the line among them went along, the one to a Node that stays is gone');
  const got = receive(to, 'w', sent)!;
  assert.deepEqual(titles(findTopic(to.rootTopic, 'w')), ['call the bank', 'buy milk', 'a note']);
  assert.deepEqual(titles(findTopic(to.rootTopic, 'a')), ['ask about the card']);
  assert.equal(findTopic(to.rootTopic, 'n')!.position, undefined, 'a floating one takes its place under the branch');
  assert.equal(got.inbox, null);
  assert.equal((to.relationships as unknown[]).length, 1);
  assert.ok(giveBack(from, sent));
  assert.deepEqual(from, source(), 'everything where it was, the Boundary and the line too');
}

// No branch picked: the page's Inbox, made when there is none; a branch that is gone takes nothing.
{
  const to = other();
  const sent = takeToSend(source(), ['b']);
  assert.equal(receive(to, 'gone', sent), null);
  assert.deepEqual(to, other());
  const got = receive(to, null, sent)!;
  assert.equal(findTopic(to.rootTopic, got.inbox!)!.title, 'Inbox');
  assert.deepEqual(titles(findTopic(to.rootTopic, got.inbox!)), ['buy milk']);
  const again = receive(to, null, takeToSend(source(), ['c']))!;
  assert.equal(again.inbox, null, 'the Inbox that is there is used');
}

// Putting back is refused, and changes nothing, when the place is gone or a Node is there already.
{
  const from = source();
  const sent = takeToSend(from, ['b']);
  assert.ok(!giveBack(source(), sent), 'there already');
  const root = from.rootTopic;
  root.children!.attached = [];
  const before = clone(from);
  assert.ok(!giveBack(from, sent), 'its parent is gone');
  assert.deepEqual(from, before);
}

// A Node picked together with one above it goes once, inside it.
{
  const from = source(), to = other();
  const sent = takeToSend(from, ['a1', 'a']);
  assert.deepEqual(sent.topics.map((t) => t.id), ['a']);
  receive(to, 'w', sent);
  assert.equal(JSON.stringify(to).split('"a1"').length - 1, 1, 'a1 once');
}

// The mark of a branch moved out of a door does not go along: an Undo would take the Nodes for changed ones.
{
  const from = source(), to = other();
  findTopic(from.rootTopic, 'b')!.formaOut = 1;
  const got = receive(to, 'w', takeToSend(from, ['b']))!;
  assert.equal(findTopic(to.rootTopic, 'b')!.formaOut, undefined);
  assert.equal(got.topics[0].formaOut, undefined);
}

// Another Boundary changed since the move does not keep the one the move took away from coming back.
{
  const two = (): RawSheet => { const x = source(); findTopic(x.rootTopic, 'inbox')!.boundaries = [{ id: 'f', range: '(0,0)' }, { id: 'g', range: '(2,2)' }]; return x; };
  const from = two();
  const sent = takeToSend(from, ['a']);
  findTopic(from.rootTopic, 'inbox')!.boundaries = [{ id: 'g', range: '(1,1)' }]; // as the map notes it once settled
  noteFrames(from, sent);
  findTopic(from.rootTopic, 'inbox')!.boundaries = [{ id: 'g', range: '(0,1)' }]; // and changed since
  assert.ok(giveBack(from, sent));
  assert.deepEqual((findTopic(from.rootTopic, 'inbox')!.boundaries as { id: string; range: string }[]).map((f) => [f.id, f.range]), [['g', '(0,1)'], ['f', '(0,0)']]);
}

// What cannot go.
{
  const s = source();
  findTopic(s.rootTopic, 'b')!.formaDoor = { file: 'Work.forma', id: 'root2' };
  assert.match(sendRefusal(s.rootTopic, ['b'], 'Work.forma')!, /door to that page/);
  assert.equal(sendRefusal(s.rootTopic, ['b'], 'Life.forma'), null);
  findTopic(s.rootTopic, 'a1')!.formaDoc = { file: 'a.md', view: 'branch' };
  assert.match(sendRefusal(s.rootTopic, ['a'], 'Work.forma')!, /Markdown/);
}
console.log('ok - Nodes go to another page and come back exactly');

// The writes: into the other file, out of it again, and back where they were.
void (async () => {
  const map = new Map<string, Uint8Array>();
  const files: Files = {
    exists: async (p) => map.has(p), read: async () => '', write: async () => {}, mkdir: async () => {},
    readBytes: async (p) => { const b = map.get(p); if (!b) throw new Error(`no ${p}`); return b; },
    writeBytes: async (p, b) => { map.set(p, b); }, trash: async (p) => { map.delete(p); },
  };
  const put = (path: string, sheet: RawSheet): void => { const doc = readMap(newForma()); doc.sheets = [sheet]; map.set(path, writeMap(doc, 'forma')); };
  const there = (path: string): RawTopic => readMap(map.get(path)!).sheets[0].rootTopic;
  put('Todo.forma', source());
  put('Work.forma', other());
  const told: string[] = [];
  const doorFiles = new DoorFiles({ files, stores: new MapStores(files, () => {}), exists: (p) => map.has(p), known: () => [], notice: (m) => told.push(m) });

  assert.deepEqual((await doorFiles.branchesFor('Work.forma'))!.map((b) => b.title), ['Week']);
  const from = source();
  const sent = takeToSend(from, ['a', 'b']);
  put('Todo.forma', from);
  const got = (await doorFiles.sendInto('Work.forma', null, sent))!;
  assert.deepEqual(titles(findTopic(there('Work.forma'), got.inbox!)), ['call the bank', 'buy milk']);
  assert.equal(await doorFiles.sendInto('Work.forma', 'w', sent), null, 'never twice');
  assert.match(told[told.length - 1], /already/);
  assert.ok(await doorFiles.stillThere('Work.forma', got));
  assert.ok(await doorFiles.sendBack('Todo.forma', sent));
  await doorFiles.unsend('Work.forma', got);
  assert.deepEqual(titles(findTopic(there('Todo.forma'), 'inbox')), ['call the bank', 'buy milk', 'book a table']);
  assert.deepEqual(titles(there('Work.forma')), ['Week'], 'the Inbox made for them went too');
  // Through the map's own edits, which put the Boundaries right after every one: Undo brings the Boundary back whole,
  // also when every Node in it had gone.
  for (const ids of [['b'], ['a', 'b']]) {
    put('Todo.forma', source());
    put('Work.forma', other());
    const stores = new MapStores(files, () => {});
    const open = await stores.openWhole('Todo.forma');
    open.edit(() => false);
    // (The map notes the ids the frame is round beside its range.)
    const frames = (): unknown => (findTopic(open.doc.sheets[0].rootTopic, 'inbox')!.boundaries as { id: string; range: string }[] | undefined)?.map((f) => [f.id, f.range]);
    let gone: ReturnType<typeof takeToSend>;
    open.edit((doc) => { gone = takeToSend(doc.sheets[0], ids); return true; });
    noteFrames(open.doc.sheets[0], gone!);
    const writer = new DoorFiles({ files, stores, exists: (p) => map.has(p), known: () => [], notice: (m) => told.push(m) });
    assert.equal(await writer.sendBack('Todo.forma', gone!), 'back');
    assert.deepEqual(frames(), [['f', '(0,1)']], `the Boundary is round a and b again (${ids.join()})`);
    stores.release(open);
  }
  // A line drawn on the other page to what was put there since: Undo would take it away, so it is refused.
  {
    put('Todo.forma', source());
    put('Work.forma', other());
    const stores = new MapStores(files, () => {});
    const writer = new DoorFiles({ files, stores, exists: (p) => map.has(p), known: () => [], notice: (m) => told.push(m) });
    const made = (await writer.sendInto('Work.forma', 'w', takeToSend(source(), ['a', 'b'])))!;
    assert.ok(await writer.stillThere('Work.forma', made), 'the line that came along is part of what was put');
    const open = await stores.openWhole('Work.forma');
    open.edit((doc) => { doc.sheets[0].relationships = [...(doc.sheets[0].relationships as unknown[]), { id: 'new', end1Id: 'b', end2Id: 'w' }]; return true; });
    assert.ok(!(await writer.stillThere('Work.forma', made)), 'a new line: changed since');
    stores.release(open);
  }
  // An Inbox made for them that was named or marked since stays, empty.
  {
    put('Work.forma', other());
    const stores = new MapStores(files, () => {});
    const writer = new DoorFiles({ files, stores, exists: (p) => map.has(p), known: () => [], notice: (m) => told.push(m) });
    const made = (await writer.sendInto('Work.forma', null, takeToSend(source(), ['c'])))!;
    const open = await stores.openWhole('Work.forma');
    open.edit((doc) => { findTopic(doc.sheets[0].rootTopic, made.inbox!)!.labels = ['later']; return true; });
    assert.ok(await writer.unsend('Work.forma', made));
    assert.deepEqual(titles(there('Work.forma')), ['Week', 'Inbox']);
    stores.release(open);
  }
  console.log('ok - the other page is written, and Undo takes it out again');
})();
