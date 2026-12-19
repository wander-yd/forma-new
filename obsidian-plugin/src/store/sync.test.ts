// Outside changes (docs/design/file-sync.md, N5 and N5b, FS5-FS11): Syncthing (or another app) replaces a map file while
// Forma has it open. The file is never saved over, the newer version shows, and what was changed here too is merged in
// (nothing typed here is lost). Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { ViewHost, type ViewEffects } from '../viewhost';
import { findTopic, type XmindDoc } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { MapStores } from './registry';
import { captureToFile } from '../capture';
import type { MapStore } from './mapstore';

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  writes: string[] = [];
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.writes.push(p); this.data.set(p, b); this.times.set(p, this.at); }
  /** Each file's time (ms); [at] is the time a write gets now. */
  times = new Map<string, number>();
  at = 0;
  async modified(p: string) { return this.times.get(p) ?? null; }
  /** What Syncthing does: the whole file is replaced by another device's version. */
  replace(p: string, edit: (doc: XmindDoc) => void): void {
    const doc = readMap(this.data.get(p)!);
    edit(doc);
    this.data.set(p, writeMap(doc, 'forma'));
    this.times.set(p, this.at);
  }
}

function mapBytes(): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] } };
  return writeMap(doc, 'forma');
}

function view(): { host: ViewHost; calls: string[] } {
  const calls: string[] = [];
  const effects: ViewEffects = {
    cancelReveal: () => {},
    render: () => calls.push('render'),
    edit: () => {},
    insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: [text] }),
    notice: () => {},
  };
  return { host: new ViewHost(effects), calls };
}

const titleOf = (doc: XmindDoc, id: string): string | undefined => findTopic(doc.sheets[0].rootTopic, id)?.title;
const fileTitle = (files: MemFiles, path: string, id: string): string | undefined => titleOf(readMap(files.data.get(path)!), id);
const setTitle = (id: string, title: string) => (doc: XmindDoc): void => { findTopic(doc.sheets[0].rootTopic, id)!.title = title; };

/** A map open in one tab, with what the person was told. */
async function opened(): Promise<{ files: MemFiles; stores: MapStores; store: MapStore; A: ReturnType<typeof view>; told: string[] }> {
  const files = new MemFiles();
  files.data.set('Life.forma', mapBytes());
  const told: string[] = [];
  const stores = new MapStores(files, (_p, m) => told.push(m), { now: () => new Date(2026, 11, 15, 13, 12) });
  const store = await stores.open('Life.forma');
  const A = view();
  A.host.attach(store);
  return { files, stores, store, A, told };
}

async function run(): Promise<void> {
  // FS7: our own save is seen as ours (its modify reads back what we wrote): nothing reloads, nothing is said.
  {
    const { files, stores, store, A, told } = await opened();
    A.host.setTitle('a', 'mine');
    await store.idle();
    A.calls.length = 0;
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.deepEqual(A.calls, [], 'FS7: our own write does not reload the map');
    assert.ok(A.host.canUndo, 'FS7: and keeps undo');
    assert.deepEqual(told, []);
    assert.deepEqual(files.writes, ['Life.forma']);
  }

  // FS9/FS10: the file was replaced and nothing here is unsaved: the newer version shows, the file is not written, the
  // selection that still exists stays, undo is cleared and that is said (only when there was undo to lose).
  {
    const { files, stores, store, A, told } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    A.host.selectedIds = ['a', 'b'];
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'B from the phone', 'FS10: the newer version shows');
    assert.deepEqual(A.host.selectedIds, ['a', 'b'], 'FS10: the selection stays');
    assert.ok(A.calls.includes('render'));
    assert.deepEqual(files.writes, [], 'FS9: nothing is written back');
    assert.deepEqual(told, [], 'FS10: no undo to lose, nothing to say');

    A.host.setTitle('a', 'mine');
    await store.idle();
    files.replace('Life.forma', (d) => { d.sheets[0].rootTopic.children!.attached = d.sheets[0].rootTopic.children!.attached!.filter((t) => t.id !== 'a'); });
    A.host.selectedIds = ['a', 'b'];
    store.check(); // the tab came back to front, or the app did (FS8: Android may send no modify)
    await store.idle();
    assert.equal(findTopic(A.host.doc!.sheets[0].rootTopic, 'a'), null, 'FS8: a check without an event finds the newer version');
    assert.deepEqual(A.host.selectedIds, ['b'], 'FS10: a Node gone in the newer version is no longer selected');
    assert.equal(A.host.canUndo, false, 'FS10: undo is cleared (it would undo the other device\'s change)');
    assert.equal(told.length, 1, 'FS10: and that is said once');
    assert.match(told[0], /changed elsewhere/);
  }

  // FS5/FS9, N5b: an edit here while the file was replaced: the save sees the disk is not what we last knew and does
  // not write over it. The two versions are merged into one map, which is shown and saved; nothing else is written.
  {
    const { files, store, A, told } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    A.host.setTitle('a', 'A typed here');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone', 'FS5: the other version is not lost');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'A typed here', '§7: our edit is merged in');
    assert.equal(titleOf(A.host.doc!, 'b'), 'B from the phone', 'the map shows the merged map');
    assert.equal(titleOf(A.host.doc!, 'a'), 'A typed here');
    assert.deepEqual(files.writes, ['Life.forma'], 'no copy: nothing clashed');
    assert.equal(told.length, 1);
    assert.match(told[0], /merged/);
    assert.equal(A.host.canUndo, false, 'undo is cleared (it would take back the other side\'s change too)');
    // After that, saving works again.
    A.host.setTitle('b', 'B again here');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B again here');
  }

  // §7: both changed the same Node: the side changed later wins, and the other side's whole map is kept in a copy.
  {
    const { files, store, A, told } = await opened();
    files.at = new Date(2026, 11, 15, 13, 20).getTime(); // the phone's change came after the edit here
    files.replace('Life.forma', setTitle('a', 'A from the phone'));
    A.host.setTitle('a', 'A typed here');
    await store.idle();
    const copy = 'Life (conflict 2026-12-15 1312).forma';
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'A from the phone', 'the later side wins');
    assert.equal(fileTitle(files, copy, 'a'), 'A typed here', 'the other side is kept in a copy');
    assert.equal(titleOf(A.host.doc!, 'a'), 'A from the phone');
    assert.equal(told.length, 1);
    assert.ok(told[0].includes(copy) && told[0].includes('A from the phone'), 'the message names the Node and the copy');
    // Here changed later than the phone: this side wins, and the phone's map is the copy.
    files.at = new Date(2026, 11, 15, 13, 0).getTime();
    files.replace('Life.forma', setTitle('a', 'phone again'));
    A.host.setTitle('a', 'here again');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'here again');
    assert.equal(fileTitle(files, 'Life (conflict 2026-12-15 1312) 2.forma', 'a'), 'phone again', 'a copy never replaces an older copy');
  }

  // X3 (review 2026-12-19 F2): the phone moved A's branches to their own file (A is a door now) while A1 was changed
  // here. A1 is not put back under the door (it would be in two files); the change made here is kept in a copy and the
  // message says where A1 is now. Here is the later side, so before X3 the copy was the phone's map and the edit was lost.
  {
    const files = new MemFiles();
    const start = readMap(newForma());
    start.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { attached: [{ id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }] } }, { id: 'b', title: 'B' }] } };
    files.data.set('Life.forma', writeMap(start, 'forma'));
    const told: string[] = [];
    const stores = new MapStores(files, (_p, m) => told.push(m), { now: () => new Date(2026, 11, 15, 13, 12) });
    const store = await stores.open('Life.forma');
    const A = view();
    A.host.attach(store);
    const a1 = 'a1';
    files.at = new Date(2026, 11, 15, 13, 0).getTime(); // the phone's move came before the edit here
    files.replace('Life.forma', (doc) => {
      const a = findTopic(doc.sheets[0].rootTopic, 'a')!;
      a.children!.attached = [];
      a.formaDoor = { file: 'Work/A.forma', id: 'aroot' };
    });
    files.at = new Date(2026, 11, 15, 13, 20).getTime();
    A.host.setTitle(a1, 'A1 (email sent)');
    await store.idle();
    const map = readMap(files.data.get('Life.forma')!);
    assert.equal(findTopic(map.sheets[0].rootTopic, a1), null, 'X3: A1 is not back in this map');
    assert.ok(findTopic(map.sheets[0].rootTopic, 'a')!.formaDoor, 'A is still a door');
    const copy = 'Life (conflict 2026-12-15 1312).forma';
    assert.equal(fileTitle(files, copy, a1), 'A1 (email sent)', 'X3: the edit made here is kept in a copy');
    assert.equal(told.length, 1);
    assert.ok(told[0].includes('"A1 (email sent)" is now in A.forma') && told[0].includes(copy), `X3: the message says where A1 is and names the copy: ${told[0]}`);
  }

  // Saves already waiting when the newer file was found do not write their older map over the merged one.
  {
    const { files, store, A } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    A.host.setTitle('a', 'one');
    A.host.setTitle('a', 'two');
    A.host.setTitle('a', 'three');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'three', 'the last edit is in, and no older save went in after it');
    assert.deepEqual(files.writes, ['Life.forma']);
  }

  // A check that finds edits here not yet saved (queued behind it) merges them the same way: nothing lost.
  {
    const { files, stores, store, A } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    stores.changedOutside('Life.forma');
    A.host.setTitle('a', 'typed while the check ran');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'typed while the check ran', 'merged in');
  }

  // FS10: a newer file that cannot be read does not replace the map, and the map is not saved over it (that would
  // throw away the other device's file) until it can be read again; then it is read as usual.
  {
    const { files, stores, store, A, told } = await opened();
    const good = files.data.get('Life.forma')!;
    files.data.set('Life.forma', new Uint8Array([1, 2, 3]));
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'a'), 'A', 'FS10: the map stays as it was');
    assert.equal(told.length, 1);
    assert.match(told[0], /cannot be read/);
    A.host.setTitle('a', 'typed while broken');
    await store.idle();
    assert.deepEqual([...files.data.get('Life.forma')!], [1, 2, 3], 'FS10: not saved over the unreadable file');
    files.data.set('Life.forma', good);
    files.replace('Life.forma', setTitle('b', 'fixed on the phone'));
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'fixed on the phone', 'readable again: the newer version shows');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'typed while broken', 'and what was typed meanwhile is merged in');
  }

  // FS11: while a title is being typed the newer version waits; when the typing ends it is merged with what was typed,
  // and nothing typed is lost.
  {
    const { files, stores, store, A } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    A.host.finishEditing = (save) => { A.host.finishEditing = null; if (save) A.host.setTitle('a', 'typed'); };
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'B', 'FS11: nothing changes under the typing');
    A.host.finishEditing!(true);
    await store.idle();
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'B from the phone', 'FS11: after the typing the newer version shows');
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'typed', 'FS11: what was typed is kept');
  }

  // FS11 on the save path too: a save while typing (the phone's note page keeps what is typed as it goes) finds the
  // newer file and waits for the typing, instead of replacing the map under the open editor.
  {
    const { files, store, A } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    A.host.finishEditing = (save) => { A.host.finishEditing = null; if (save) A.host.setTitle('a', 'typed, the end'); };
    A.host.setTitle('a', 'typed so far'); // kept while the editor stays open
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'B', 'FS11: the map is not replaced under the typing');
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone', 'and the newer file is not saved over');
    A.host.finishEditing!(true);
    await store.idle();
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'B from the phone');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'typed, the end', 'FS11: the whole typing is merged in');
  }

  // A file that was unreadable for a moment and then is just what Forma last wrote again: saving goes on, and what
  // was edited meanwhile is saved.
  {
    const { files, stores, store, A } = await opened();
    const good = files.data.get('Life.forma')!;
    files.data.set('Life.forma', new Uint8Array([9, 9]));
    stores.changedOutside('Life.forma');
    A.host.setTitle('a', 'edited while unreadable');
    await store.idle();
    files.data.set('Life.forma', good);
    stores.changedOutside('Life.forma');
    await store.idle();
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'edited while unreadable', 'the edit made meanwhile is saved');
    A.host.setTitle('a', 'and after');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'and after', 'saving goes on');
  }

  // Deleted and made again (some file watchers report Syncthing's replace like that): the open map goes on with the
  // file that came back, and an edit made in between is merged in.
  {
    const { files, stores, store, A, told } = await opened();
    const bytes = files.data.get('Life.forma')!;
    files.data.delete('Life.forma');
    stores.deleted('Life.forma');
    A.host.setTitle('a', 'edited while gone');
    files.data.set('Life.forma', bytes);
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'B from the phone', 'the file that came back shows');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'edited while gone');
    A.host.setTitle('b', 'saved again');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'saved again', 'saving goes on');
    assert.ok(told.some((m) => /deleted/.test(m)));
    stores.release(store, A.host);
  }

  // Quick capture into an open map whose file was just replaced: the capture is merged into the newer version and
  // saved, so it reports success (and its Undo takes back only the capture).
  {
    const { files, stores } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    await captureToFile(stores, 'Life.forma', 'Milk', null);
    const doc = readMap(files.data.get('Life.forma')!);
    assert.equal(titleOf(doc, 'b'), 'B from the phone');
    assert.ok(JSON.stringify(doc.sheets).includes('"Milk"'), 'the capture is in the file');
  }

  // A check with nothing changed outside reads the file and does nothing else.
  {
    const { files, store, A, told } = await opened();
    store.check();
    await store.idle();
    assert.deepEqual([files.writes, A.calls, told], [[], [], []]);
  }
  console.log('ok - outside changes (FS5-FS11)');
}

export const syncDone = run();
syncDone.catch((e) => { console.error(e); process.exit(1); });
