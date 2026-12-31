// Move to… another page (src/pagesend.ts, and its writes in store/doorfiles.ts): what leaves one map stands in the
// other, and Undo puts both back exactly. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from './core/files';
import { newForma, readMap, writeMap } from './forma';
import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from './xmind';
import { giveBack, receive, sendRefusal, sendable, takeToSend } from './pagesend';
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
  console.log('ok - the other page is written, and Undo takes it out again');
})();
