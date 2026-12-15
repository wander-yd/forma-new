// Outside changes (docs/design/file-sync.md, N5, FS5-FS11): Syncthing (or another app) replaces a map file while Forma
// has it open. The file is never saved over, the newer version shows, and nothing typed here is lost. Run with `npm test`.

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
  async writeBytes(p: string, b: Uint8Array) { this.writes.push(p); this.data.set(p, b); }
  /** What Syncthing does: the whole file is replaced by another device's version. */
  replace(p: string, edit: (doc: XmindDoc) => void): void {
    const doc = readMap(this.data.get(p)!);
    edit(doc);
    this.data.set(p, writeMap(doc, 'forma'));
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

  // FS5/FS9 (N5's safe way out until N5b merges): an edit here while the file was replaced: the save sees the disk is
  // not what we last knew and does not write over it. The file keeps the other device's version, ours goes into a
  // conflict copy beside it, the map shows the other version, and the person is told the copy's name.
  {
    const { files, store, A, told } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    A.host.setTitle('a', 'A typed here');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone', 'FS5: the other version is not saved over');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'A', 'FS5: our edit is not in it');
    const copy = 'Life (conflict 2026-12-15 1312).forma';
    assert.ok(files.data.has(copy), 'the edit made here is kept in a conflict copy');
    assert.equal(fileTitle(files, copy, 'a'), 'A typed here');
    assert.equal(titleOf(A.host.doc!, 'b'), 'B from the phone', 'the map now shows the other version');
    assert.equal(told.length, 1);
    assert.ok(told[0].includes(copy), 'the message names the copy');
    // After that, saving works again (from the other version).
    A.host.setTitle('b', 'B again here');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B again here');
    // A second conflict the same minute gets a name of its own.
    files.replace('Life.forma', setTitle('a', 'phone again'));
    A.host.setTitle('b', 'and here again');
    await store.idle();
    assert.ok(files.data.has('Life (conflict 2026-12-15 1312) 2.forma'), 'a copy never replaces an older copy');
  }

  // Saves already waiting when the conflict was found do not write their older map over the other version.
  {
    const { files, store, A } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    A.host.setTitle('a', 'one');
    A.host.setTitle('a', 'two');
    A.host.setTitle('a', 'three');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone');
    assert.equal(fileTitle(files, 'Life.forma', 'a'), 'A', 'no queued save of ours went in after the conflict');
    assert.equal(fileTitle(files, 'Life (conflict 2026-12-15 1312).forma', 'a'), 'three', 'the copy has the last edit');
  }

  // A check that finds edits here not yet saved (queued behind it) treats them the same way: nothing lost.
  {
    const { files, stores, store, A } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    stores.changedOutside('Life.forma');
    A.host.setTitle('a', 'typed while the check ran');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'B from the phone');
    assert.equal(fileTitle(files, 'Life (conflict 2026-12-15 1312).forma', 'a'), 'typed while the check ran');
  }

  // FS10: a newer file that cannot be read does not replace the map, and the map is not saved over it (that would
  // throw away the other device's file) until it can be read again; then it is read as usual.
  {
    const { files, stores, store, A, told } = await opened();
    files.data.set('Life.forma', new Uint8Array([1, 2, 3]));
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'a'), 'A', 'FS10: the map stays as it was');
    assert.equal(told.length, 1);
    assert.match(told[0], /cannot be read/);
    A.host.setTitle('a', 'typed while broken');
    await store.idle();
    assert.deepEqual([...files.data.get('Life.forma')!], [1, 2, 3], 'FS10: not saved over the unreadable file');
    files.data.set('Life.forma', mapBytes());
    files.replace('Life.forma', setTitle('b', 'fixed on the phone'));
    stores.changedOutside('Life.forma');
    await store.idle();
    assert.equal(titleOf(A.host.doc!, 'b'), 'fixed on the phone', 'readable again: the newer version shows');
    assert.equal(fileTitle(files, 'Life (conflict 2026-12-15 1312).forma', 'a'), 'typed while broken', 'and what was typed meanwhile is in a copy');
  }

  // FS11: while a title is being typed the newer version waits; when the typing ends it goes in like any edit here
  // (the safe way out: a conflict copy), and nothing typed is lost.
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
    assert.equal(fileTitle(files, 'Life (conflict 2026-12-15 1312).forma', 'a'), 'typed', 'FS11: what was typed is kept');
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
    assert.equal(fileTitle(files, 'Life (conflict 2026-12-15 1312).forma', 'a'), 'typed, the end', 'FS11: the whole typing is in the copy');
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
  // file that came back, and an edit made in between is kept in a copy.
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
    assert.equal(fileTitle(files, 'Life (conflict 2026-12-15 1312).forma', 'a'), 'edited while gone');
    A.host.setTitle('b', 'saved again');
    await store.idle();
    assert.equal(fileTitle(files, 'Life.forma', 'b'), 'saved again', 'saving goes on');
    assert.ok(told.some((m) => /deleted/.test(m)));
    stores.release(store, A.host);
  }

  // Quick capture into an open map whose file was just replaced: the capture went into the conflict copy, not the
  // file, so the capture says it could not be saved (its notice would otherwise offer an Undo for nothing).
  {
    const { files, stores } = await opened();
    files.replace('Life.forma', setTitle('b', 'B from the phone'));
    await assert.rejects(captureToFile(stores, 'Life.forma', 'Milk', null), /could not be saved/);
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
