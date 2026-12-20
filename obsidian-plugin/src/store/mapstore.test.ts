// One document per map file (docs/design/file-sync.md, N4): two views of a file share one document, one undo and one
// save path. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { ViewHost, type ViewEffects } from '../viewhost';
import { attached, findTopic, type RawTopic } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { captureToFile, undoCapture } from '../capture';
import { MapStores } from './registry';

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  reads = 0;
  writes: string[] = [];
  /** When set, writes wait until it is called (a slow disk). */
  hold: Promise<void> | null = null;
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { this.reads++; const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { if (this.hold) await this.hold; this.writes.push(p); this.data.set(p, b); }
}

function mapBytes(): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] } };
  return writeMap(doc, 'forma');
}

/** A view of a file: its host, and what it was told to do. */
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

const title = (bytes: Uint8Array | undefined, id: string): string | undefined => findTopic(readMap(bytes!).sheets[0].rootTopic, id)?.title;
const titleIn = (host: ViewHost, id: string): string | undefined => findTopic(host.doc!.sheets[0].rootTopic, id)?.title;

async function run(): Promise<void> {
  // FS1: the same file in two tabs is one document, read once; FS2: an edit in one shows in the other, and the file
  // keeps both edits (before N4 each tab saved its own copy, and the last save lost the other tab's edit).
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const stores = new MapStores(files, (_p, m) => { throw new Error(m); });
    const [s1, s2] = await Promise.all([stores.open('Life.forma'), stores.open('Life.forma')]);
    assert.equal(s1, s2, 'FS1: one store per file');
    assert.equal(files.reads, 1, 'FS1: the file is read once');
    const A = view(), B = view();
    A.host.attach(s1);
    B.host.attach(s2);
    assert.equal(A.host.doc, B.host.doc, 'FS1: one document');

    A.host.setTitle('a', 'A from tab one');
    assert.deepEqual(B.calls.splice(0), ['render'], 'FS2: the other tab draws the edit');
    B.host.setTitle('b', 'B from tab two');
    assert.equal(titleIn(A.host, 'b'), 'B from tab two');
    await s1.idle();
    assert.equal(title(files.data.get('Life.forma'), 'a'), 'A from tab one', 'FS2: the file keeps the first tab\'s edit');
    assert.equal(title(files.data.get('Life.forma'), 'b'), 'B from tab two', 'FS2: and the second tab\'s');
    assert.deepEqual(files.writes, ['Life.forma', 'Life.forma'], 'FS4: one save per edit, one save path');

    // FS2: what each view selects is its own; a Node deleted in one tab is no longer selected in the other.
    A.host.selected = 'a';
    B.host.selectedIds = ['a', 'b'];
    A.host.deleteSelected();
    assert.deepEqual(B.host.selectedIds, ['b'], 'FS2: the deleted Node left the other selection');

    // FS3: undo is the file's: undo in tab two takes back the delete made in tab one, redo in tab one does it again.
    assert.ok(B.host.canUndo);
    B.host.undo();
    assert.equal(titleIn(A.host, 'a'), 'A from tab one', 'FS3: undo in another tab takes back this tab\'s edit');
    A.host.redo();
    assert.equal(findTopic(B.host.doc!.sheets[0].rootTopic, 'a'), null, 'FS3: redo in the first tab');
    A.host.undo();

    // FS2: text being typed in tab two is handed in before tab one edits, as its own undo step.
    let typed = false;
    B.host.finishEditing = (save) => { B.host.finishEditing = null; if (save) { typed = true; B.host.setTitle('b', 'typed in tab two'); } };
    A.host.setTitle('a', 'tab one again');
    assert.ok(typed, 'FS2: the other tab\'s typing went in first');
    assert.equal(titleIn(A.host, 'b'), 'typed in tab two');
    A.host.undo();
    assert.equal(titleIn(B.host, 'a'), 'A from tab one', 'one undo takes back only tab one\'s edit');
    assert.equal(titleIn(B.host, 'b'), 'typed in tab two', 'the typing was its own step');

    // FS4: quick capture into a map open in a tab goes into the same document: the tab shows it, undo there takes it back.
    B.calls.length = 0;
    B.host.selectedIds = ['a'];
    const c = (await captureToFile(stores, 'Life.forma', 'Milk', null))!;
    assert.ok(findTopic(B.host.doc!.sheets[0].rootTopic, c.id), 'FS4: the capture is in the open document');
    assert.deepEqual(B.calls, ['render'], 'FS4: the open tab draws it');
    assert.equal(stores.size, 1, 'FS4: still one store for the file (not a second copy read from disk)');
    assert.equal(title(files.data.get('Life.forma'), c.id), 'Milk');
    assert.deepEqual(B.host.selectedIds, ['a'], 'a capture does not change what a tab selects');
    B.host.undo();
    assert.equal(findTopic(A.host.doc!.sheets[0].rootTopic, c.id), null, 'FS3: Ctrl+Z in a tab takes the capture back');
    assert.deepEqual(B.host.selectedIds, ['a'], 'and keeps the tab\'s selection (the capture was made in no tab)');
    B.host.redo();
    assert.equal(await undoCapture(stores, 'Life.forma', c), true);
    assert.equal(findTopic(A.host.doc!.sheets[0].rootTopic, c.id), null);

    // Closing one tab leaves the other with the same document; closing both lets the store go once saved.
    stores.release(s1, A.host);
    A.host.detach();
    B.host.setTitle('a', 'only tab two');
    assert.deepEqual(A.calls.filter((x) => x === 'render').length > 0, true);
    A.calls.length = 0;
    B.host.setTitle('a', 'still only tab two');
    assert.deepEqual(A.calls, [], 'a closed tab is not told any more');
    stores.release(s2, B.host);
    B.host.detach();
    await s2.idle();
    assert.equal(stores.size, 0, 'no view, no saves left: the store is gone');
    assert.equal(title(files.data.get('Life.forma'), 'a'), 'still only tab two');
  }

  // A tab closed while its save is still being written: opening the file again gets the same document, not the
  // older file on disk; nobody waits for the save (FS14).
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const stores = new MapStores(files, (_p, m) => { throw new Error(m); });
    const A = view();
    const s = await stores.open('Life.forma');
    A.host.attach(s);
    let letWrite!: () => void;
    files.hold = new Promise((r) => { letWrite = r; });
    A.host.setTitle('a', 'not written yet');
    stores.release(s, A.host);
    A.host.detach();
    assert.equal(stores.size, 1, 'kept while its save runs');
    const again = await stores.open('Life.forma');
    assert.equal(again, s, 'opened again: the same document');
    assert.equal(again.doc.sheets[0].rootTopic.children!.attached![0].title, 'not written yet');
    letWrite();
    files.hold = null;
    await s.idle();
    stores.release(again);
    assert.equal(stores.size, 0);
  }

  // A file renamed while open saves to its new place; a deleted one is not made again by a late save.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const told: string[] = [];
    const stores = new MapStores(files, (_p, m) => told.push(m));
    const A = view();
    const s = await stores.open('Life.forma');
    A.host.attach(s);
    files.data.set('Areas/Life.forma', files.data.get('Life.forma')!);
    files.data.delete('Life.forma');
    stores.rename('Life.forma', 'Areas/Life.forma');
    A.host.setTitle('a', 'after the move');
    await s.idle();
    assert.equal(files.data.has('Life.forma'), false, 'nothing written at the old place');
    assert.equal(title(files.data.get('Areas/Life.forma'), 'a'), 'after the move');
    // A folder renamed: the maps in it follow.
    stores.rename('Areas', 'Areas 2');
    files.data.set('Areas 2/Life.forma', files.data.get('Areas/Life.forma')!);
    files.data.delete('Areas/Life.forma');
    A.host.setTitle('a', 'after the folder move');
    await s.idle();
    assert.equal(title(files.data.get('Areas 2/Life.forma'), 'a'), 'after the folder move');
    files.data.delete('Areas 2/Life.forma');
    stores.deleted('Areas 2/Life.forma');
    A.host.setTitle('a', 'after the delete');
    A.host.setTitle('a', 'after the delete, again');
    await s.idle();
    assert.equal(files.data.has('Areas 2/Life.forma'), false, 'a deleted map is not saved again');
    assert.deepEqual(told, ['Areas 2/Life.forma was deleted, so this change is not saved'], 'an edit to a deleted map is reported, once');
    stores.release(s, A.host);
  }

  // A map renamed onto the place of another open map: the other one stops saving there (one save path per file).
  {
    const files = new MemFiles();
    files.data.set('One.forma', mapBytes());
    files.data.set('Two.forma', mapBytes());
    const stores = new MapStores(files, () => {});
    const one = await stores.open('One.forma');
    const two = await stores.open('Two.forma');
    files.data.set('Two.forma', files.data.get('One.forma')!);
    files.data.delete('One.forma');
    stores.rename('One.forma', 'Two.forma');
    const again = await stores.open('Two.forma');
    assert.equal(again, one, 'the moved map is the one at its new place');
    two.edit((d) => { d.sheets[0].rootTopic.title = 'old Two'; return true; });
    one.edit((d) => { d.sheets[0].rootTopic.title = 'moved One'; return true; });
    await one.idle();
    await two.idle();
    assert.equal(readMap(files.data.get('Two.forma')!).sheets[0].rootTopic.title, 'moved One');
  }

  // Quick capture into a closed map that cannot be saved says so (the panel shows its "could not save" notice).
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const stores = new MapStores(files, () => {});
    files.writeBytes = async () => { throw new Error('read-only'); };
    await assert.rejects(captureToFile(stores, 'Life.forma', 'Milk', null), /could not be saved/);
    assert.equal(stores.size, 0);
  }

  // A file that cannot be read holds nothing: the next open tries again.
  {
    const files = new MemFiles();
    const stores = new MapStores(files, (_p, m) => { throw new Error(m); });
    await assert.rejects(stores.open('Missing.forma'));
    assert.equal(stores.size, 0);
    files.data.set('Missing.forma', mapBytes());
    const s = await stores.open('Missing.forma');
    assert.deepEqual(attached(s.doc.sheets[0].rootTopic).map((t: RawTopic) => t.id), ['a', 'b']);
    stores.release(s);
  }

  // A failed save is reported, with the file's path, and the next save still runs.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const failed: string[] = [];
    const stores = new MapStores(files, (p, m) => failed.push(`${p}: ${m}`));
    const s = await stores.open('Life.forma');
    const A = view();
    A.host.attach(s);
    const write = files.writeBytes.bind(files);
    files.writeBytes = async () => { throw new Error('disk full'); };
    A.host.setTitle('a', 'lost');
    await s.idle();
    files.writeBytes = write;
    A.host.setTitle('a', 'kept');
    await s.idle();
    assert.deepEqual(failed, ['Life.forma: save failed: disk full']);
    assert.equal(title(files.data.get('Life.forma'), 'a'), 'kept');
    stores.release(s, A.host);
  }
  // Q7: the store counts every change of the document, so what is made from it (the search entries) is kept until the count moves.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const stores = new MapStores(files, (_p, m) => { throw new Error(m); });
    const s = await stores.open('Life.forma');
    const A = view();
    A.host.attach(s);
    const seen = [s.revision];
    A.host.setTitle('a', 'one');
    seen.push(s.revision);
    A.host.undo();
    seen.push(s.revision);
    A.host.redo();
    seen.push(s.revision);
    s.edit((doc) => { findTopic(doc.sheets[0].rootTopic, 'b')!.title = 'outside'; return true; });
    seen.push(s.revision);
    assert.equal(new Set(seen).size, seen.length, `Q7: an edit, undo, redo and an outside edit each move the count (${seen})`);
    const still = s.revision;
    A.host.selected = 'b';
    assert.equal(s.revision, still, 'Q7: selecting changes nothing');
    stores.release(s, A.host);
  }
  // X4: a derived edit (a door's title following its file) is saved and drawn, makes no undo step, and keeps redo.
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes());
    const stores = new MapStores(files, (_p, m) => { throw new Error(m); });
    const s = await stores.open('Life.forma');
    const A = view();
    A.host.attach(s);
    A.host.setTitle('a', 'first');
    A.host.setTitle('b', 'second');
    A.host.undo();
    assert.ok(A.host.canRedo);
    assert.ok(A.host.change(() => { findTopic(A.host.doc!.sheets[0].rootTopic, 'a')!.title = 'followed'; return 'a'; }, false, true, true, true));
    assert.ok(A.host.canRedo, 'X4: a derived edit keeps the redo steps');
    await s.idle();
    assert.equal(title(files.data.get('Life.forma'), 'a'), 'followed', 'X4: and is saved');
    let stepped = 0;
    A.host.bus.on('stepped', () => stepped++);
    A.host.undo(); // takes back "first" only: the derived edit was no step of its own
    assert.equal(titleIn(A.host, 'a'), 'A', 'X4: one undo takes back the one real step');
    assert.equal(stepped, 1, 'X4: undo says it stepped');
    assert.ok(!A.host.canUndo, 'X4: no step left over from the derived edit');
    stores.release(s, A.host);
  }
  console.log('ok - one document per map file (FS1-FS4)');
}

export const storeDone = run();
storeDone.catch((e) => { console.error(e); process.exit(1); });
