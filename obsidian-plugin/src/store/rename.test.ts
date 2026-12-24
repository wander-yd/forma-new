// The file follows the central Node's title (docs/design/file-name-follows-root.md, FN1-FN4, FN9-FN15, choice A): after
// a title is changed here and its save is written, the saver renames the file through the vault. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { findTopic, type XmindDoc } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { namesOf } from './filename';
import { oldRootTitle, rootTitle } from './rootname';
import { MapStores } from './registry';
import type { FileSaver } from './filesaver';
import type { MapStore } from './mapstore';
import { followCapture } from '../prefs';

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  writes: string[] = [];
  renames: string[] = [];
  /** Set to make the next rename fail (the vault refused it). */
  refuse: string | null = null;
  async exists(p: string) { return [...this.data.keys()].some((k) => k.toLowerCase() === p.toLowerCase()); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.writes.push(p); this.data.set(p, b); }
  async list(folder: string) { return [...this.data.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder); }
  async rename(from: string, to: string) {
    if (this.refuse) throw new Error(this.refuse);
    const b = this.data.get(from);
    if (!b) throw new Error(`${from} not found`);
    if (await this.exists(to)) throw new Error('Destination file already exists!');
    this.renames.push(`${from} > ${to}`);
    this.data.delete(from);
    this.data.set(to, b);
  }
}

function mapOf(title: string, ext = 'forma'): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title, children: { attached: [{ id: 'a', title: 'A' }] } };
  if (ext === 'xmind') delete doc.entries['forma.json'];
  return writeMap(doc, ext);
}

const retitle = (title: string) => (doc: XmindDoc): boolean => { doc.sheets[0].rootTopic.title = title; return true; };
const retitleA = (title: string) => (doc: XmindDoc): boolean => { findTopic(doc.sheets[0].rootTopic, 'a')!.title = title; return true; };

async function opened(path: string, title: string, over: { follow?: () => boolean; ext?: string } = {}): Promise<{ files: MemFiles; stores: MapStores; store: MapStore; told: string[] }> {
  const files = new MemFiles();
  files.data.set(path, mapOf(title, over.ext));
  const told: string[] = [];
  const stores = new MapStores(files, (_p, m) => told.push(m), { follow: over.follow ?? (() => true), rootTitle, oldRootTitle });
  const store = await stores.open(path);
  return { files, stores, store, told };
}

async function run(): Promise<void> {
  // A file named by the rule before note/words.ts: opening it renames nothing, and the next change of its title's words
  // still finds it following (it is not taken for a name the person chose).
  {
    const { files, store, told } = await opened('==hot== plan.forma', '==hot== plan');
    store.edit(retitleA('A2'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'no rename on open or for another Node');
    store.edit(retitle('==hot== trip'));
    await store.idle();
    assert.deepEqual(files.renames, ['==hot== plan.forma > hot trip.forma']);
    assert.deepEqual(told, []);
  }
  // Taking a mark off renamed such a file before; it still does.
  {
    const { files, store } = await opened('==hot== plan.forma', '==hot== plan');
    store.edit(retitle('hot plan'));
    await store.idle();
    assert.deepEqual(files.renames, ['==hot== plan.forma > hot plan.forma']);
  }
  // Marking words renames nothing: the name is the words.
  {
    const { files, store } = await opened('hot plan.forma', 'hot plan');
    store.edit(retitle('==hot== plan'));
    await store.idle();
    assert.deepEqual(files.renames, []);
  }
  // FN1, FN14: Untitled.forma whose central Node is renamed becomes that name, through the vault's rename; the next
  // save goes to the new path (it never makes Untitled.forma again).
  {
    const { files, store, told } = await opened('Untitled.forma', 'Central Node');
    store.edit(retitle('Trip plan'));
    await store.idle();
    assert.deepEqual(files.renames, ['Untitled.forma > Trip plan.forma'], 'FN1');
    assert.ok(!files.data.has('Untitled.forma') && files.data.has('Trip plan.forma'));
    assert.equal((store.saver as FileSaver).path, 'Trip plan.forma', 'the saver writes to the new place');
    store.edit(retitleA('A2'));
    await store.idle();
    assert.ok(!files.data.has('Untitled.forma'), 'a later save does not make the old file again');
    assert.equal(findTopic(readMap(files.data.get('Trip plan.forma')!).sheets[0].rootTopic, 'a')?.title, 'A2');
    assert.deepEqual(told, []);
    // FN11: the names the map remembers, written by the save after the rename.
    assert.deepEqual(namesOf(readMap(files.data.get('Trip plan.forma')!)), ['Trip plan.forma', 'Untitled.forma']);
  }

  // The rename comes after the write: the file already has the new title when it moves.
  {
    const { files, store } = await opened('Untitled.forma', 'Central Node');
    store.edit(retitle('Trip'));
    await store.idle();
    assert.equal(rootTitle(readMap(files.data.get('Trip.forma')!)), 'Trip');
  }

  // FN3: several title changes in a row give one rename, to the last name.
  {
    const { files, store } = await opened('Untitled.forma', 'Central Node');
    store.edit(retitle('One'));
    store.edit(retitle('Two'));
    store.edit(retitle('Three'));
    await store.idle();
    assert.deepEqual(files.renames, ['Untitled.forma > Three.forma'], 'FN3');
  }

  // A change that is not the central Node's title does not rename.
  {
    const { files, store } = await opened('Untitled.forma', 'Trip');
    store.edit(retitleA('B'));
    await store.idle();
    assert.deepEqual(files.renames, []);
  }

  // Choice A: a name he chose stays; a file named like its Node follows, also with a number.
  {
    const { files, store } = await opened('Master.forma', 'Life');
    store.edit(retitle('Life 2'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'a name he chose is never changed');
  }
  {
    const { files, store } = await opened('Plans/Life.forma', 'Life');
    store.edit(retitle('Work'));
    await store.idle();
    assert.deepEqual(files.renames, ['Plans/Life.forma > Plans/Work.forma'], 'a file named like its Node follows, in its folder');
    store.edit(retitle('Rest'));
    await store.idle();
    assert.deepEqual(files.renames.slice(1), ['Plans/Work.forma > Plans/Rest.forma'], 'and goes on following');
  }
  {
    // Renamed by hand to another name: following stops for that file (the registry hears the vault's rename).
    const { files, stores, store } = await opened('Life.forma', 'Life');
    files.data.set('Mine.forma', files.data.get('Life.forma')!); files.data.delete('Life.forma');
    stores.rename('Life.forma', 'Mine.forma');
    store.edit(retitle('Work'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'renaming by hand switches following off');
    // Renamed back to the Node's name: it follows again.
    files.data.set('Work.forma', files.data.get('Mine.forma')!); files.data.delete('Mine.forma');
    stores.rename('Mine.forma', 'Work.forma');
    store.edit(retitle('Play'));
    await store.idle();
    assert.deepEqual(files.renames, ['Work.forma > Play.forma']);
  }

  // FN2: a title that arrives from outside (another device) never renames the file here.
  {
    const { files, store } = await opened('Untitled.forma', 'Central Node');
    const doc = readMap(files.data.get('Untitled.forma')!);
    doc.sheets[0].rootTopic.title = 'From the phone';
    files.data.set('Untitled.forma', writeMap(doc, 'forma'));
    store.check();
    await store.idle();
    assert.equal(rootTitle(store.doc), 'From the phone', 'the title arrived');
    store.edit(retitleA('B')); // an edit here that is not the title
    await store.idle();
    assert.deepEqual(files.renames, [], 'FN2');
  }

  // FN4: an .xmind is never renamed; a conflict copy neither; the setting off neither (names are still kept).
  {
    const { files, store } = await opened('Old.xmind', 'Central Node', { ext: 'xmind' });
    store.edit(retitle('Trip'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'FN4: .xmind');
  }
  {
    const { files, store } = await opened('Untitled.forma', 'Central Node', { follow: () => false });
    store.edit(retitle('Trip'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'FN13: setting off');
    store.edit(retitle('Trip 2'));
    await store.idle();
    assert.deepEqual(namesOf(readMap(files.data.get('Untitled.forma')!)), ['Untitled.forma'], 'FN11: names are kept with the setting off');
  }
  {
    const { files, store } = await opened('Life (conflict 2026-12-15 1312).forma', 'Life');
    store.edit(retitle('Trip'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'FN4: a conflict copy');
  }

  // FN8: the untouched default and an empty title give no name.
  {
    const { files, store } = await opened('Untitled.forma', 'Trip');
    store.edit(retitle('Central Node'));
    await store.idle();
    store.edit(retitle('???'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'FN8');
  }

  // FN9: a name taken in the folder, ignoring case, gets " 1"; a case-only change does not rename (FN10).
  {
    const { files, store } = await opened('Untitled.forma', 'Central Node');
    files.data.set('trip.forma', mapOf('Other'));
    store.edit(retitle('Trip'));
    await store.idle();
    assert.deepEqual(files.renames, ['Untitled.forma > Trip 1.forma'], 'FN9');
    files.data.delete('trip.forma');
    store.edit(retitle('Trip?')); // cleaned to the same words, and the name is free again
    await store.idle();
    assert.deepEqual(files.renames.slice(1), ['Trip 1.forma > Trip.forma'], 'FN9: a name that is free again is taken');
    store.edit(retitle('trip'));
    await store.idle();
    assert.equal(files.renames.length, 2, 'FN10: and a case-only change after it does nothing');
  }
  {
    const { files, store } = await opened('Life.forma', 'Life');
    store.edit(retitle('LIFE'));
    await store.idle();
    assert.deepEqual(files.renames, [], 'FN10: case only');
  }

  // FN12: a rename the vault refuses leaves the name as it was, says so once, and saving goes on.
  {
    const { files, store, told } = await opened('Untitled.forma', 'Central Node');
    files.refuse = 'path too long';
    store.edit(retitle('Trip'));
    await store.idle();
    assert.equal(told.length, 1);
    assert.ok(/could not be renamed/.test(told[0]) && /path too long/.test(told[0]), told[0]);
    assert.ok(files.data.has('Untitled.forma'));
    store.edit(retitleA('B'));
    await store.idle();
    assert.equal(findTopic(readMap(files.data.get('Untitled.forma')!).sheets[0].rootTopic, 'a')?.title, 'B', 'saving goes on');
    files.refuse = null;
    store.edit(retitle('Trip again'));
    await store.idle();
    assert.deepEqual(files.renames, ['Untitled.forma > Trip again.forma'], 'the next title change tries again');
  }

  // A rename that was skipped (no name) or refused leaves the file under the name it had: the next title change is still
  // judged against the words that name matches, so the file does not stop following (code review of PR 124).
  {
    const { files, store } = await opened('Trip.forma', 'Trip');
    store.edit(retitle(''));
    await store.idle();
    store.edit(retitle('Holiday'));
    await store.idle();
    assert.deepEqual(files.renames, ['Trip.forma > Holiday.forma'], 'a title with no name does not end following');
  }
  {
    const { files, store } = await opened('Trip.forma', 'Trip');
    files.refuse = 'taken a moment ago';
    store.edit(retitle('Holiday'));
    await store.idle();
    files.refuse = null;
    store.edit(retitle('Rome'));
    await store.idle();
    assert.deepEqual(files.renames, ['Trip.forma > Rome.forma'], 'a refused rename does not end following');
  }

  // FN13: the command names the file once, whatever it is called now, and it follows from then on.
  {
    const { files, store, told } = await opened('Master.forma', 'Life');
    store.nameFileAfterRoot();
    await store.idle();
    assert.deepEqual(files.renames, ['Master.forma > Life.forma']);
    store.edit(retitle('Work'));
    await store.idle();
    assert.deepEqual(files.renames.slice(1), ['Life.forma > Work.forma'], 'it follows from then on');
    assert.deepEqual(told, []);
  }
  {
    const { files, store, told } = await opened('Master.forma', 'Central Node');
    store.nameFileAfterRoot();
    await store.idle();
    assert.deepEqual(files.renames, []);
    assert.equal(told.length, 1, 'the person is told why nothing happened');
  }

  // FN15: the quick capture map setting follows a rename of that file, or of a folder holding it.
  assert.equal(followCapture('Inbox/Master.forma', 'Inbox/Master.forma', 'Inbox/Life.forma'), 'Inbox/Life.forma');
  assert.equal(followCapture('Inbox/Master.forma', 'Inbox', 'Notes'), 'Notes/Master.forma');
  assert.equal(followCapture('Inbox/Master.forma', 'Other.forma', 'X.forma'), 'Inbox/Master.forma');
  assert.equal(followCapture('Inbox2/Master.forma', 'Inbox', 'Notes'), 'Inbox2/Master.forma');
  assert.equal(followCapture('', '', 'X'), '');
  console.log('ok - the file follows the central Node (FN1-FN15)');
}

export const renameDone = run();
renameDone.catch((e) => { console.error(e); process.exit(1); });
