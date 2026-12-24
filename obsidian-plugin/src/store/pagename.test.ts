// A page's title and its file name are always the same, both ways (docs/design/page-space.md §5, PG2): a title changed
// on a page renames the file whatever the setting and whatever the file is called (FN rules for the name); a file
// renamed here in the vault (by hand, a command, another plugin) writes its new name into the title; a rename that
// comes from the other device writes nothing. Mind maps with a central Node keep FN rule A. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { findTopic, type XmindDoc } from '../xmind';
import { newForma, newFormaPage, readMap, writeMap } from '../forma';
import { namesOf, setNames } from './filename';
import { rootTitle } from './rootname';
import { MapStores } from './registry';
import type { FileSaver } from './filesaver';
import type { MapStore } from './mapstore';
import { MemoryVersions, savesOf, setSaves } from './saves';
import { isPage } from '../page';

/** Files in memory that tell the vault's rename while it happens, as Obsidian's renameFile does. */
class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  writes: string[] = [];
  renames: string[] = [];
  trashed: string[] = [];
  /** The vault's rename event (set to the registry's rename, as main.ts does). */
  onRename: ((from: string, to: string) => void) | null = null;
  async exists(p: string) { return [...this.data.keys()].some((k) => k.toLowerCase() === p.toLowerCase()); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.writes.push(p); this.data.set(p, b); }
  async list(folder: string) { return [...this.data.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder); }
  async trash(p: string) { this.trashed.push(p); this.data.delete(p); }
  async rename(from: string, to: string) {
    const b = this.data.get(from);
    if (!b) throw new Error(`${from} not found`);
    if (await this.exists(to)) throw new Error('Destination file already exists!');
    this.renames.push(`${from} > ${to}`);
    this.data.delete(from);
    this.data.set(to, b);
    this.onRename?.(from, to); // the vault's event comes before the rename's promise ends
  }
  /** A person renames the file in the file list (or a folder holding it): it moves and the vault says so. */
  byHand(from: string, to: string): void {
    for (const p of [...this.data.keys()]) {
      const moved = p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : null;
      if (moved === null) continue;
      this.data.set(moved, this.data.get(p)!);
      this.data.delete(p);
    }
    this.onRename?.(from, to);
  }
}

/** A page called [title] with one Node on it, saved once as [name] (save id "v0"). */
function pageBytes(title: string, name: string): Uint8Array {
  const doc = readMap(newFormaPage(new Date('2026-12-18T21:15:00Z')));
  const root = doc.sheets[0].rootTopic;
  root.id = 'page';
  root.title = title;
  root.children = { detached: [{ id: 'n1', title: 'N1', position: { x: 0, y: 120 } }] };
  setSaves(doc, ['v0']);
  setNames(doc, [name]);
  return writeMap(doc, 'forma');
}

/** A mind map with central Node [title], saved once as [name]. */
function mapBytes(title: string, name: string): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title, children: { attached: [{ id: 'a', title: 'A' }] } };
  setSaves(doc, ['v0']);
  setNames(doc, [name]);
  return writeMap(doc, 'forma');
}

const retitle = (title: string) => (doc: XmindDoc): boolean => { doc.sheets[0].rootTopic.title = title; return true; };
const fileDoc = (files: MemFiles, p: string): XmindDoc => readMap(files.data.get(p)!);
const titleIn = (files: MemFiles, p: string): string | undefined => fileDoc(files, p).sheets[0].rootTopic.title;
const only = (files: MemFiles): string[] => [...files.data.keys()].sort();

interface Opened { files: MemFiles; stores: MapStores; store: MapStore; told: string[] }

/** The registry over [files] (the vault's renames go to it, as in main.ts), with the setting [follow]. */
function storesOf(files: MemFiles, told: string[], follow = true): MapStores {
  let n = 0;
  const stores = new MapStores(files, (_p, m) => told.push(m), { rootTitle, follow: () => follow, versions: new MemoryVersions(), newId: () => `here${++n}` });
  files.onRename = (from, to) => stores.rename(from, to);
  return stores;
}

/** [path] holding [bytes], opened here. */
async function opened(path: string, bytes: Uint8Array, follow = true): Promise<Opened> {
  const files = new MemFiles();
  files.data.set(path, bytes);
  const told: string[] = [];
  const stores = storesOf(files, told, follow);
  const store = await stores.open(path);
  await settle(stores, store);
  return { files, stores, store, told };
}

/** Every step queued (and the steps they queued) has run. */
async function settle(stores: MapStores, store?: MapStore): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await stores.settled();
    await store?.idle();
    await new Promise((r) => setTimeout(r, 0));
  }
}

async function run(): Promise<void> {
  // A page follows its title whatever the setting says and whatever the file is called (not only Untitled, choice A
  // is for mind maps): the title is written first, then the file renamed.
  {
    const { files, stores, store } = await opened('Untitled.forma', pageBytes('', 'Untitled.forma'), false);
    assert.ok(isPage(store.doc.sheets[0].rootTopic));
    store.edit(retitle('Trip'));
    await settle(stores, store);
    assert.deepEqual(files.renames, ['Untitled.forma > Trip.forma'], 'a page follows its title with the setting off');
    assert.equal(titleIn(files, 'Trip.forma'), 'Trip');
    assert.equal((store.saver as FileSaver).path, 'Trip.forma');
  }
  {
    const { files, stores, store } = await opened('Plans/Master.forma', pageBytes('Life', 'Master.forma'));
    store.edit(retitle('Work'));
    await settle(stores, store);
    assert.deepEqual(files.renames, ['Plans/Master.forma > Plans/Work.forma'], 'a page named by hand follows too, in its folder');
    assert.equal(titleIn(files, 'Plans/Work.forma'), 'Work', 'the title is what was typed (not written again)');
    assert.deepEqual(namesOf(fileDoc(files, 'Plans/Work.forma')).slice(0, 2), ['Work.forma', 'Master.forma'], 'FN11: names kept');
  }

  // An empty title does not rename (FN8); the next title does.
  {
    const { files, stores, store } = await opened('Trip.forma', pageBytes('Trip', 'Trip.forma'));
    store.edit(retitle(''));
    await settle(stores, store);
    assert.deepEqual(files.renames, [], 'an empty title keeps the file name');
    store.edit(retitle('Rome'));
    await settle(stores, store);
    assert.deepEqual(files.renames, ['Trip.forma > Rome.forma']);
  }

  // Characters a file name cannot take: the file name is cleaned (FN6), the title keeps what was typed; the rename
  // Forma makes is not taken as one by hand (the title is not overwritten with the cleaned name).
  {
    const { files, stores, store } = await opened('Untitled.forma', pageBytes('', 'Untitled.forma'));
    store.edit(retitle('Trip/Plan: 2026?'));
    await settle(stores, store);
    assert.deepEqual(files.renames, ['Untitled.forma > Trip Plan 2026.forma']);
    assert.equal(rootTitle(store.doc), 'Trip/Plan: 2026?', 'the title keeps the typed characters');
    assert.equal(titleIn(files, 'Trip Plan 2026.forma'), 'Trip/Plan: 2026?');
    assert.equal(store.history.canUndo, true);
    store.step(false, null); // undo takes back the title change made here, not a title written by the rename
    assert.equal(rootTitle(store.doc), '');
  }

  // A name taken in the folder gets " 1" (FN9); the title stays as typed, and stays so.
  {
    const { files, stores, store } = await opened('Untitled.forma', pageBytes('', 'Untitled.forma'));
    files.data.set('trip.forma', mapBytes('Other', 'trip.forma'));
    store.edit(retitle('Trip'));
    await settle(stores, store);
    assert.deepEqual(files.renames, ['Untitled.forma > Trip 1.forma'], 'FN9');
    assert.equal(rootTitle(store.doc), 'Trip', 'the title is not changed to Trip 1');
    assert.equal(titleIn(files, 'Trip 1.forma'), 'Trip');
  }

  // A name given by hand that reads as marks ("_draft_") is kept: the title takes it, and the file is not renamed to the
  // words between them.
  {
    const { files, stores, store } = await opened('Trip.forma', pageBytes('Trip', 'Trip.forma'));
    files.byHand('Trip.forma', '_draft_.forma');
    await settle(stores, store);
    assert.deepEqual(files.renames, [], 'no rename back');
    assert.deepEqual(only(files), ['_draft_.forma']);
    assert.equal(titleIn(files, '_draft_.forma'), '_draft_');
  }

  // A page titled like the mind map default is named after it (the page's own default is an empty title).
  {
    const { files, stores, store } = await opened('Untitled.forma', pageBytes('', 'Untitled.forma'));
    store.edit(retitle('Central Node'));
    await settle(stores, store);
    assert.deepEqual(files.renames, ['Untitled.forma > Central Node.forma']);
  }

  // Renamed by hand here while open: the title takes the new name, as one undo step, saved; the file is not renamed again.
  {
    const { files, stores, store } = await opened('Trip.forma', pageBytes('Trip', 'Trip.forma'));
    files.byHand('Trip.forma', 'Holiday in Rome.forma');
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Holiday in Rome', 'the title follows the file name');
    assert.equal(titleIn(files, 'Holiday in Rome.forma'), 'Holiday in Rome', 'and is saved');
    assert.deepEqual(namesOf(fileDoc(files, 'Holiday in Rome.forma')).slice(0, 2), ['Holiday in Rome.forma', 'Trip.forma']);
    assert.deepEqual(files.renames, [], 'no rename back');
    assert.deepEqual(only(files), ['Holiday in Rome.forma']);
    // Undo takes the title back; that is a title change here, so the file follows it back (FN17).
    store.step(false, null);
    store.changed(null);
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Trip');
    assert.deepEqual(only(files), ['Trip.forma'], 'undo of the title renames the file back');
  }

  // Renamed by hand while something is typed in the page: nothing is written under the typing (FS11); the title takes
  // the name when the typing ends, also after a save of what was typed.
  {
    const { files, stores, store } = await opened('Trip.forma', pageBytes('Trip', 'Trip.forma'));
    const view = { typing: true, settle() {}, changed() {} };
    store.attach(view);
    files.byHand('Trip.forma', 'Holiday.forma');
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Trip', 'not under the typing');
    view.typing = false;
    store.edit((doc) => { findTopic(doc.sheets[0].rootTopic, 'n1')!.title = 'N1 typed'; return true; }); // what was typed goes in
    await settle(stores, store);
    store.typingEnded();
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Holiday', 'the title follows once the typing ended');
    assert.equal(titleIn(files, 'Holiday.forma'), 'Holiday');
    assert.equal(findTopic(store.doc.sheets[0].rootTopic, 'n1')?.title, 'N1 typed');
    assert.deepEqual(files.renames, []);
  }

  // A name that only differs in case, by hand: the title takes it too (the file and title are the same again).
  {
    const { files, stores, store } = await opened('trip.forma', pageBytes('trip', 'trip.forma'));
    files.byHand('trip.forma', 'Trip.forma');
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Trip');
    assert.deepEqual(files.renames, []);
  }

  // A long name by hand: the title is the whole name, and the file is not cut to 60 characters after it.
  {
    const long = 'A very long page name that goes on and on well past sixty characters in all';
    const { files, stores, store } = await opened('Trip.forma', pageBytes('Trip', 'Trip.forma'));
    files.byHand('Trip.forma', `${long}.forma`);
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), long);
    assert.deepEqual(files.renames, [], 'the name typed by hand stays');
    assert.deepEqual(only(files), [`${long}.forma`]);
  }

  // Renamed by hand to the cleaned form of the title: the title keeps its characters.
  {
    const { files, stores, store } = await opened('Other.forma', pageBytes('Trip/Plan', 'Other.forma'));
    files.byHand('Other.forma', 'Trip Plan.forma');
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Trip/Plan', 'the file name is already the title\'s');
    assert.equal(store.history.canUndo, false, 'nothing was edited');
  }

  // A folder moved (or the file moved to another folder): the name is the same, the title is not touched.
  {
    const { files, stores, store } = await opened('A/Trip.forma', pageBytes('Trip', 'Trip.forma'));
    const writes = files.writes.length;
    files.byHand('A', 'B');
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Trip');
    assert.equal(store.history.canUndo, false);
    assert.equal(files.writes.length, writes, 'nothing written');
    assert.equal((store.saver as FileSaver).path, 'B/Trip.forma');
  }

  // Renamed by hand while closed: the file is opened, its title written, and let go.
  {
    const files = new MemFiles();
    files.data.set('Notes/Trip.forma', pageBytes('Trip', 'Trip.forma'));
    const told: string[] = [];
    const stores = storesOf(files, told);
    files.byHand('Notes/Trip.forma', 'Notes/Holiday.forma');
    await settle(stores);
    assert.equal(titleIn(files, 'Notes/Holiday.forma'), 'Holiday', 'a closed page takes its new name as its title');
    assert.deepEqual(namesOf(fileDoc(files, 'Notes/Holiday.forma')).slice(0, 2), ['Holiday.forma', 'Trip.forma']);
    assert.deepEqual(files.renames, []);
    assert.equal(stores.size, 0, 'and is not kept open');
    assert.deepEqual(told, []);
  }

  // A rename that came from the other device (the file there already says it is saved under that name): nothing is
  // written here, whether the page is open or not, so two devices never rename back and forth.
  {
    const files = new MemFiles();
    // There, "Holiday" was taken, so the file is "Holiday 1".
    const there = readMap(pageBytes('Holiday', 'Holiday 1.forma'));
    setNames(there, ['Holiday 1.forma', 'Trip.forma']);
    files.data.set('Holiday 1.forma', writeMap(there, 'forma'));
    const told: string[] = [];
    const stores = storesOf(files, told);
    files.onRename?.('Trip.forma', 'Holiday 1.forma');
    await settle(stores);
    assert.deepEqual(files.writes, [], 'a closed page renamed by sync is not written');
    assert.equal(titleIn(files, 'Holiday 1.forma'), 'Holiday');
  }
  {
    const { files, stores, store } = await opened('Trip.forma', pageBytes('Trip', 'Trip.forma'));
    // The other device titled it "Holiday", renamed the file to Holiday 1.forma (Holiday was taken there) and wrote its
    // names; Syncthing moves the file here and brings that content, and the vault reports a rename.
    const there = fileDoc(files, 'Trip.forma');
    there.sheets[0].rootTopic.title = 'Holiday';
    setSaves(there, ['phone1', ...savesOf(there)]);
    setNames(there, ['Holiday 1.forma', 'Trip.forma']);
    files.data.delete('Trip.forma');
    files.data.set('Holiday 1.forma', writeMap(there, 'forma'));
    const writes = files.writes.length;
    files.onRename?.('Trip.forma', 'Holiday 1.forma');
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Holiday', 'the other device\'s title shows');
    assert.equal(titleIn(files, 'Holiday 1.forma'), 'Holiday', 'and is not overwritten with the file name');
    assert.equal(files.writes.length, writes, 'nothing written');
    assert.deepEqual(files.renames, []);
  }

  // Mind maps keep their rules: a hand rename does not change the central Node, and a name chosen by hand stays.
  {
    const { files, stores, store } = await opened('Life.forma', mapBytes('Life', 'Life.forma'));
    files.byHand('Life.forma', 'Master.forma');
    await settle(stores, store);
    assert.equal(rootTitle(store.doc), 'Life', 'a mind map\'s central Node does not follow its file');
    store.edit(retitle('Work'));
    await settle(stores, store);
    assert.deepEqual(files.renames, [], 'rule A: a name chosen by hand stays');
  }
  {
    const files = new MemFiles();
    files.data.set('Life.forma', mapBytes('Life', 'Life.forma'));
    const stores = storesOf(files, []);
    files.byHand('Life.forma', 'Master.forma');
    await settle(stores);
    assert.deepEqual(files.writes, [], 'a closed mind map renamed by hand is not written');
    assert.equal(stores.size, 0);
  }

  // An old name brought back by sync (FN11) is merged into the renamed page, as for a mind map.
  {
    const { files, stores, store } = await opened('Trip.forma', pageBytes('Trip', 'Trip.forma'));
    const old = files.data.get('Trip.forma')!;
    store.edit(retitle('Rome'));
    await settle(stores, store);
    assert.deepEqual(only(files), ['Rome.forma']);
    const phone = readMap(old);
    findTopic(phone.sheets[0].rootTopic, 'n1')!.title = 'N1 from the phone';
    setSaves(phone, ['phone1', ...savesOf(phone)]);
    files.data.set('Trip.forma', writeMap(phone, 'forma'));
    stores.changedOutside('Trip.forma');
    await settle(stores, store);
    assert.equal(findTopic(store.doc.sheets[0].rootTopic, 'n1')?.title, 'N1 from the phone', 'the phone\'s change is merged');
    assert.equal(rootTitle(store.doc), 'Rome', 'the title here stays');
    assert.deepEqual(only(files), ['Rome.forma'], 'the old name goes to the trash');
  }

  console.log('ok - a page\'s title and file name stay the same (PG2)');
}

export const pageNameDone = run();
pageNameDone.catch((e) => { console.error(e); process.exit(1); });
