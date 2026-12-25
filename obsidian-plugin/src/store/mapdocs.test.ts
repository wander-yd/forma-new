// Maps that show .md files, from the disk to the map and back (docs/design/embedded-markdown.md §6 and §9, EM2): what
// is written and what is not, a write that does not land, changes from outside while typing and at the same line, files
// that come late or go, Nodes dragged between the map and a file, undo, and a power cut at any moment.
// Run with `npm test`.
import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { clone } from '../core/ids';
import { newForma, readMap, writeMap } from '../forma';
import { type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { docOf, openOf } from '../dockey';
import { noteText, setNoteText } from '../note/model';
import { setStatus, statusOf } from '../board/model';
import { DoorFiles } from './doorfiles';
import { MapStores } from './registry';
import type { MapStore, StoreView } from './mapstore';
import { MemoryDrafts } from './drafts';
import { MemoryVersions, savesOf } from './saves';
import { docText, foldSheets, seenOf, under } from './fold';
import { canon } from './merge';
import { keptOf } from '../note/keep';

const enc = new TextEncoder(), dec = new TextDecoder();
class Disk implements Files {
  data = new Map<string, Uint8Array>();
  times = new Map<string, number>();
  at = 1000;
  /** Files are written at the time of the clock, and this device is so much later (ms); null: at [at]. */
  skew: number | null = null;
  writes: string[] = [];
  reads: string[] = [];
  drop = 0;
  /** The files as they were after each write: what a power cut leaves. */
  cuts: Map<string, Uint8Array>[] = [];
  /** What this device keeps of the versions of its maps, also while Forma is closed. */
  versions = new MemoryVersions(() => clock);
  /** (Each write is a little later than the one before.) */
  private ticks = 0;
  set(p: string, b: Uint8Array | string): void { this.data.set(p, typeof b === 'string' ? enc.encode(b) : b); this.times.set(p, (this.skew === null ? this.at : clock + this.skew) + (this.ticks += 1e-4)); }
  /** All that [from] has, as Syncthing brings it: with its times. */
  take(from: Disk): void { this.ticks = Math.max(this.ticks, from.ticks); for (const p of from.data.keys()) this.bring(from, p); }
  bring(from: Disk, p: string): void { this.data.set(p, from.data.get(p)!); this.times.set(p, from.times.get(p)!); }
  text(p: string): string { return dec.decode(this.data.get(p)!); }
  private wrote(p: string, b: Uint8Array): void { this.writes.push(p); this.set(p, b); this.cuts.push(new Map(this.data)); }
  async exists(p: string) { return this.data.has(p); }
  async read(p: string) { this.reads.push(p); if (!this.data.has(p)) throw new Error('not found'); return this.text(p); }
  async write(p: string, t: string) { this.wrote(p, enc.encode(t)); }
  async mkdir() {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error('not found'); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.wrote(p, b); }
  async modified(p: string) { return this.times.get(p) ?? null; }
  async trash(p: string) { this.data.delete(p); }
  async list(folder: string) { return [...this.data.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder); }
  async process(p: string, change: (now: string) => string) {
    if (!this.data.has(p)) throw new Error('not found');
    const now = this.text(p), next = change(now);
    if (next === now) return;
    if (this.drop > 0) { this.drop--; return; }
    this.wrote(p, enc.encode(next));
  }
}

const BOARD = '## Writing\n- [ ] Papers\n- [/] Outline\n- [x] Topic\n\n## Lab\n- [ ] Book\n';
const NOTE = '---\ntags: [x]\n---\n# Hello\n\none\ntwo\nthree\n';
function map(edit?: (root: RawTopic) => void): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = {
    id: 'root', title: 'Life',
    children: {
      attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B', children: { attached: [{ id: 'b1', title: 'B1' }] } }],
      detached: [
        { id: 'note', title: 'Note', formaNote: true, position: { x: 0, y: 300 }, formaDoc: { file: 'Note.md', view: 'note' } },
        { id: 'board', title: 'Board', position: { x: 0, y: 600 }, formaKanban: { open: true }, formaDoc: { file: 'Board.md', view: 'board' } },
      ],
    },
  };
  edit?.(doc.sheets[0].rootTopic);
  return writeMap(doc, 'forma');
}

/** What a file held on disk, read by itself. */
const onDisk = (disk: Disk, p = 'Life.forma'): RawTopic => readMap(disk.data.get(p)!).sheets[0].rootTopic;
const root = (s: MapStore): RawTopic => s.doc.sheets[0].rootTopic;
const at = (s: MapStore, id: string): RawTopic => findTopic(root(s), id)!;
const every = (t: RawTopic, out: RawTopic[] = []): RawTopic[] => { out.push(t); under(t).forEach((x) => every(x, out)); return out; };
const titled = (s: MapStore, title: string): RawTopic => {
  const found = every(root(s)).filter((x) => x.title === title);
  assert.equal(found.length, 1, `"${title}" once, not ${found.length} times`);
  return found[0];
};
const retitle = (s: MapStore, from: string, to: string): void => { s.edit(() => { titled(s, from).title = to; return true; }); };
const note = (s: MapStore, change: (text: string) => string): void => { s.edit(() => { setNoteText(at(s, 'note'), change(noteText(at(s, 'note')))); return true; }); };
/** Moves the Node called [title] under the Node [to]. */
const move = (s: MapStore, title: string, to: string): void => {
  s.edit(() => {
    const t = titled(s, title);
    for (const x of every(root(s))) if (x.children?.attached?.includes(t)) x.children.attached = x.children.attached.filter((y) => y !== t);
    const p = at(s, to);
    p.children = { ...(p.children ?? {}), attached: [...attached(p), t] };
    return true;
  });
};
const undo = (s: MapStore, redo = false): void => { assert.ok(s.step(redo, null)); s.changed(null); };

interface World { disk: Disk; stores: MapStores; store: MapStore; told: string[]; view: StoreView & { typing: boolean; drawn: number }; drafts: MemoryDrafts }
async function world(setup?: (disk: Disk) => void): Promise<World> {
  const disk = new Disk();
  disk.set('Life.forma', map());
  disk.set('Note.md', NOTE);
  disk.set('Board.md', BOARD);
  setup?.(disk);
  return start(disk);
}
let clock = 2000;
async function start(disk: Disk, path = 'Life.forma'): Promise<World> {
  const told: string[] = [];
  const drafts = new MemoryDrafts();
  const stores = new MapStores(disk, (_p, m) => told.push(m), { now: () => new Date(clock + (disk.skew ?? 0)), drafts, versions: disk.versions });
  const store = await stores.open(path);
  const view = { typing: false, drawn: 0, settle() {}, changed() { view.drawn++; } };
  store.attach(view);
  await stores.settled();
  return { disk, stores, store, told, view, drafts };
}
/** The other device or another app writes [p]. */
async function outside(w: World, p: string, text: string | null, when = clock + 1): Promise<void> {
  if (text === null) { w.disk.data.delete(p); w.stores.deleted(p); }
  else { w.disk.at = when; w.disk.set(p, text); w.disk.at = 1000; w.stores.changedOutside(p); }
  await w.stores.settled();
}
/** The map opened again from what is on disk. */
const reopened = (w: World): Promise<World> => start(w.disk);
/** The map in memory without what is about one session only (the numbers of the texts, and where a line stood when it was read). */
const plain = (s: MapStore): string => {
  const c = clone(s.doc.sheets);
  // (Connections have no order: one goes to the end when its card goes from a file onto the map.)
  if (c[0].relationships) c[0].relationships = [...(c[0].relationships as { id: string }[])].sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const t of every(c[0].rootTopic)) { delete t.formaDocOpen; delete t.formaSrc; if (t.formaDoc) delete (t.formaDoc as { seen?: string }).seen; if (t.children && attached(t).length === 0 && detachedOf(t).length === 0) delete t.children; }
  return canon(c);
};

async function run(): Promise<void> {
  // Opened: the texts are shown, and nothing is written for looking.
  {
    const w = await world();
    assert.equal(noteText(at(w.store, 'note')), '# Hello\n\none\ntwo\nthree');
    assert.deepEqual(attached(at(w.store, 'board')).map((x) => x.title), ['Writing', 'Lab']);
    assert.equal(statusOf(titled(w.store, 'Topic')), 'done');
    assert.ok(w.view.drawn > 0);
    assert.deepEqual([w.disk.writes, w.told, w.store.history.canUndo], [[], [], false]);
    w.stores.release(w.store, w.view);
    await w.stores.settled();
    assert.equal(w.stores.size, 0);
    assert.equal((w.stores as unknown as { md: { size: number } }).md.size, 0, 'and the files are let go of');
  }

  // A map that shows no .md reads and writes no text at all.
  {
    const w = await world((d) => d.set('Life.forma', map((r) => { delete r.children!.detached; })));
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    w.stores.changedOutside('Board.md');
    await w.stores.settled();
    assert.deepEqual([w.disk.reads, w.disk.writes], [[], ['Life.forma']]);
  }

  // Typing in a note box changes its .md, and the .forma not at all. A card's new words go into both: what is kept for the card
  // names them, so the other device, which gets the two files apart, can tell the card. An edit of the map writes the .forma only.
  {
    const w = await world();
    note(w.store, (t) => t.replace('two', 'TWO'));
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('two', 'TWO'));
    retitle(w.store, 'Book', 'Book the lab'); // (the cards get their ids into the .forma with the first edit)
    await w.stores.settled();
    w.disk.writes.length = 0;
    for (const x of ['a', 'b', 'c']) { retitle(w.store, x === 'a' ? 'Papers' : x === 'b' ? 'Papers a' : 'Papers b', `Papers ${x}`); await w.stores.settled(); }
    const saves = savesOf(w.store.doc);
    note(w.store, (t) => `${t}\nfour`);
    await w.stores.settled();
    assert.deepEqual(w.disk.writes, ['Board.md', 'Life.forma', 'Board.md', 'Life.forma', 'Board.md', 'Life.forma', 'Note.md'], 'the .forma is not written for typing in a note');
    assert.equal(w.disk.text('Board.md'), BOARD.replace('Papers', 'Papers c').replace('Book', 'Book the lab'));
    assert.deepEqual(savesOf(w.store.doc), saves, 'a save that wrote no .forma leaves no id in it');
    w.disk.writes.length = 0;
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    assert.deepEqual(w.disk.writes, ['Life.forma']);
    assert.ok(!JSON.stringify(onDisk(w.disk)).includes('three'), 'the words are in the .md only');
    assert.ok(!JSON.stringify(onDisk(w.disk)).includes('formaDocOpen'));
    const again = await reopened(w);
    assert.equal(plain(again.store), plain(w.store));
    assert.deepEqual(w.told, []);
  }

  // What Markdown cannot write is in the .forma, and an edit of it leaves the .md alone.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Papers').markers = [{ markerId: 'priority-1' }]; return true; });
    await w.stores.settled();
    assert.deepEqual(w.disk.writes, ['Life.forma']);
    w.store.edit(() => setStatus(titled(w.store, 'Papers'), 'done', '2026-12-01'));
    await w.stores.settled();
    assert.equal(w.disk.text('Board.md'), BOARD.replace('[ ] Papers', '[x] Papers'));
    const again = await reopened(w);
    assert.deepEqual(titled(again.store, 'Papers').markers, [{ markerId: 'priority-1' }]);
    assert.equal(plain(again.store), plain(w.store));
  }

  // A write that does not land and says nothing: it is written again.
  {
    const w = await world();
    w.disk.drop = 2;
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE'));
    assert.deepEqual(w.told, []);
  }
  // It never lands: that is said once, the words are in the .forma (so closing loses nothing), and they go into the
  // file as soon as it can be written, with what was changed there meanwhile.
  {
    const w = await world();
    w.disk.drop = Infinity;
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    note(w.store, (t) => t.replace('ONE', 'ONE!'));
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE);
    assert.equal(w.told.length, 1);
    assert.match(w.told[0], /Note\.md could not be written/);
    assert.equal(docOf(findTopic(onDisk(w.disk), 'note'))!.draft!.text, NOTE.replace('one', 'ONE!'));
    w.disk.set('Note.md', NOTE.replace('three', 'THREE'));
    w.disk.drop = 0;
    const again = await reopened(w);
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE!').replace('three', 'THREE'));
    assert.equal(noteText(at(again.store, 'note')), '# Hello\n\nONE!\ntwo\nTHREE');
    assert.equal(docOf(findTopic(onDisk(w.disk), 'note'))!.draft, undefined);
    // And in the map that stayed open: with its next look.
    w.stores.changedOutside('Note.md');
    await w.stores.settled();
    assert.equal(noteText(at(w.store, 'note')), '# Hello\n\nONE!\ntwo\nTHREE');
  }

  // Changed elsewhere: shown, with undo kept and nothing written.
  {
    const w = await world();
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    w.disk.writes.length = 0;
    const id = titled(w.store, 'Book').id;
    await outside(w, 'Board.md', BOARD.replace('## Lab\n', '## Lab\n- [ ] First\n').replace('[ ] Book', '[x] Book'));
    assert.equal(titled(w.store, 'Book').id, id);
    assert.equal(statusOf(titled(w.store, 'Book')), 'done');
    assert.deepEqual([w.disk.writes, w.told, w.store.history.canUndo], [[], [], true]);
  }

  // Changed elsewhere while typing in the map: nothing moves under the typing; then both sides' lines are there.
  {
    const w = await world();
    w.view.typing = true;
    await outside(w, 'Note.md', NOTE.replace('three', 'THREE'));
    assert.equal(noteText(at(w.store, 'note')), '# Hello\n\none\ntwo\nthree', 'not while typing');
    note(w.store, (t) => t.replace('one', 'ONE')); // what was typed is handed in
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE').replace('three', 'THREE'), 'the file has both already');
    assert.equal(noteText(at(w.store, 'note')), '# Hello\n\nONE\ntwo\nthree');
    note(w.store, (t) => t.replace('two', 'TWO'));
    w.view.typing = false;
    w.store.typingEnded();
    await w.stores.settled();
    assert.equal(noteText(at(w.store, 'note')), '# Hello\n\nONE\nTWO\nTHREE');
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE').replace('two', 'TWO').replace('three', 'THREE'));
    assert.deepEqual(w.told, []);
  }

  // The same line on both sides: the later one is kept, the other whole text is in a conflict copy, and that is said.
  for (const mineLater of [true, false]) {
    const w = await world();
    const theirs = NOTE.replace('two', 'theirs').replace('one', 'ONE');
    w.disk.at = mineLater ? clock - 1 : clock + 1;
    w.disk.set('Note.md', theirs); // (no event: Android may send none)
    note(w.store, (t) => t.replace('two', 'mine'));
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('two', mineLater ? 'mine' : 'theirs').replace('one', 'ONE'));
    assert.equal(noteText(at(w.store, 'note')), `# Hello\n\nONE\n${mineLater ? 'mine' : 'theirs'}\nthree`);
    const copy = [...w.disk.data.keys()].filter((p) => p.includes('conflict'));
    assert.equal(copy.length, 1);
    assert.match(copy[0], /^Note \(conflict .*\)\.md$/);
    assert.equal(w.disk.text(copy[0]), mineLater ? theirs : NOTE.replace('two', 'mine'));
    assert.equal(w.told.length, 1);
    assert.match(w.told[0], /Note\.md was changed here and elsewhere on the same lines/);
  }

  // The .forma comes first (Syncthing), the .md later: the name till then, nothing written, edits of the map are saved.
  {
    const w = await world((d) => { d.data.delete('Board.md'); });
    assert.deepEqual([at(w.store, 'board').title, attached(at(w.store, 'board')), openOf(at(w.store, 'board'))], ['Board', [], null]);
    assert.deepEqual(w.disk.writes, []);
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    assert.deepEqual(w.disk.writes, ['Life.forma']);
    assert.deepEqual(w.told, []);
    w.disk.writes.length = 0;
    await outside(w, 'Board.md', BOARD);
    assert.equal(titled(w.store, 'Book').title, 'Book');
    assert.deepEqual(w.disk.writes, []);
    undo(w.store); // a step from before the file came: the map goes back, the text stays
    await w.stores.settled();
    assert.equal(at(w.store, 'a').title, 'A');
    assert.equal(titled(w.store, 'Book').title, 'Book');
    assert.equal(w.disk.text('Board.md'), BOARD);
  }

  // Deleted: the name stays; back: the text is back, with what the .forma kept for its lines. It is never made again.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').markers = [{ markerId: 'flag' }]; return true; });
    await w.stores.settled();
    await outside(w, 'Board.md', null);
    assert.deepEqual([at(w.store, 'board').title, attached(at(w.store, 'board'))], ['Board', []]);
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    assert.equal(w.disk.data.has('Board.md'), false);
    await outside(w, 'Board.md', BOARD);
    assert.deepEqual(titled(w.store, 'Book').markers, [{ markerId: 'flag' }]);
    assert.deepEqual(w.told, []);
    // Deleted with words here that it did not have: they stay in the map and in the .forma, and go into it when it is back.
    w.disk.data.delete('Note.md');
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    assert.equal(w.disk.data.has('Note.md'), false);
    assert.match(w.told.join(), /Note\.md is not there/);
    assert.match(noteText(at(w.store, 'note')), /ONE/);
    const again = await reopened(w);
    assert.match(noteText(at(again.store, 'note')), /ONE/, 'also after closing');
    await outside(w, 'Note.md', NOTE);
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE'));
    assert.equal(docOf(findTopic(onDisk(w.disk), 'note'))!.draft, undefined);
  }

  // Undo and redo reach the .md, as in any note box.
  {
    const w = await world();
    note(w.store, (t) => t.replace('one', 'ONE'));
    retitle(w.store, 'Book', 'Books');
    await w.stores.settled();
    undo(w.store);
    undo(w.store);
    await w.stores.settled();
    assert.deepEqual([w.disk.text('Note.md'), w.disk.text('Board.md')], [NOTE, BOARD]);
    undo(w.store, true);
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE'));
  }
  // Changed elsewhere since: older steps leave that file alone, the rest of the map still goes back and forth.
  {
    const w = await world();
    note(w.store, (t) => t.replace('one', 'ONE'));
    retitle(w.store, 'A', 'A2');
    retitle(w.store, 'Book', 'Books');
    await w.stores.settled();
    const theirs = NOTE.replace('one', 'ONE').replace('three', 'THREE');
    await outside(w, 'Note.md', theirs);
    undo(w.store); undo(w.store); undo(w.store);
    await w.stores.settled();
    assert.equal(at(w.store, 'a').title, 'A');
    assert.deepEqual([w.disk.text('Note.md'), w.disk.text('Board.md')], [theirs, BOARD]);
    undo(w.store, true); undo(w.store, true); undo(w.store, true);
    await w.stores.settled();
    assert.equal(at(w.store, 'a').title, 'A2');
    assert.deepEqual([w.disk.text('Note.md'), w.disk.text('Board.md')], [theirs, BOARD.replace('Book', 'Books')]);
  }
  // A card dragged between the map and a file, the file changed elsewhere, then undo: the card is there once.
  for (const [title, to] of [['Book', 'a'], ['B1', 'board']] as const) {
    const w = await world();
    move(w.store, title, to);
    await w.stores.settled();
    await outside(w, 'Board.md', `${w.disk.text('Board.md').trimEnd()}\n- [ ] Theirs\n`);
    undo(w.store);
    await w.stores.settled();
    titled(w.store, title);
    titled(w.store, 'Theirs');
    undo(w.store, true);
    await w.stores.settled();
    titled(w.store, title);
    const again = await reopened(w);
    titled(again.store, title);
    titled(again.store, 'Theirs');
  }
  // A box deleted, its file changed elsewhere, undo: the box is back with what the file has now.
  {
    const w = await world();
    w.store.edit(() => { root(w.store).children!.detached = detachedOf(root(w.store)).filter((t) => t.id !== 'note'); return true; });
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE, 'taking the box away leaves the file');
    await outside(w, 'Note.md', NOTE.replace('two', 'TWO'));
    undo(w.store);
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('two', 'TWO'));
    assert.equal(noteText(at(w.store, 'note')), '# Hello\n\none\nTWO\nthree');
  }

  // A Node dragged from one file to another, and the power goes after any of the writes: it is somewhere, always.
  for (const steps of [[['Book', 'a']], [['B1', 'board']], [['Book', 'a'], ['B1', 'board']]] as const) {
    const w = await world();
    retitle(w.store, 'Papers', 'Papers!'); // (the ids of the cards are in the .forma)
    await w.stores.settled();
    w.disk.cuts.length = 0;
    for (const [title, to] of steps) move(w.store, title, to);
    await w.stores.settled();
    assert.ok(w.disk.cuts.length >= 2);
    const full = plain(w.store);
    for (const cut of w.disk.cuts) {
      const d = new Disk();
      d.data = new Map(cut);
      const after = await start(d);
      for (const [title] of steps) titled(after.store, title); // (once: not even twice)
      assert.deepEqual(after.told, []);
    }
    assert.equal(plain((await reopened(w)).store), full);
  }

  // The same .md in two maps open at once: one text for both.
  {
    const w = await world((d) => d.set('Other.forma', map((r) => { r.id = 'other'; })));
    const other = await w.stores.open('Other.forma');
    await w.stores.settled();
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    assert.equal(noteText(at(other, 'note')), '# Hello\n\nONE\ntwo\nthree');
    note(w.store, (t) => t.replace('two', 'TWO'));
    note(other, (t) => t.replace('three', 'THREE')); // both at once
    await w.stores.settled();
    await w.stores.settled();
    const both = NOTE.replace('one', 'ONE').replace('two', 'TWO').replace('three', 'THREE');
    assert.equal(w.disk.text('Note.md'), both);
    assert.deepEqual([docText(at(w.store, 'note')), docText(at(other, 'note'))], [both, both]);
    // (Each .forma once: the ids of the cards, with the first edit.)
    assert.deepEqual(w.disk.writes.filter((p) => p.endsWith('.forma')), ['Life.forma', 'Other.forma']);
    assert.deepEqual(w.told, []);
  }

  // The .forma was changed on the other device too (merged in its folded form), with words typed here in an .md at the
  // same moment: all of it is there, and no words get into the .forma.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Papers').markers = [{ markerId: 'priority-1' }]; return true; });
    await w.stores.settled();
    const theirs = readMap(w.disk.data.get('Life.forma')!);
    findTopic(theirs.sheets[0].rootTopic, 'b')!.title = 'B from the phone';
    w.disk.at = clock + 1;
    w.disk.set('Life.forma', writeMap(theirs, 'forma'));
    w.disk.set('Board.md', w.disk.text('Board.md').replace('Outline', 'Outline from the phone'));
    retitle(w.store, 'A', 'A2');
    retitle(w.store, 'Book', 'Books');
    note(w.store, (t) => t.replace('one', 'ONE'));
    w.stores.changedOutside('Life.forma');
    w.stores.changedOutside('Board.md');
    await w.stores.settled();
    for (const t of ['A2', 'B from the phone', 'Books', 'Outline from the phone']) titled(w.store, t);
    assert.deepEqual(titled(w.store, 'Papers').markers, [{ markerId: 'priority-1' }]);
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE'));
    assert.equal(w.disk.text('Board.md'), BOARD.replace('Outline', 'Outline from the phone').replace('Book', 'Books'));
    assert.ok(!JSON.stringify(onDisk(w.disk)).includes('ONE'));
    assert.deepEqual([...w.disk.data.keys()].filter((p) => p.includes('conflict')), [], 'nothing clashed');
    assert.equal(plain((await reopened(w)).store), plain(w.store));
  }
  // Each device gave another card of the same .md a time, a tag or a status, and one added a card (review 2026-12-24, 1): all
  // of it is in the map, with no copy, whether the .forma or the .md comes first, and once the first device has it back too.
  // (When this one has saved its .forma already, Syncthing puts the other's beside it as a conflict copy.)
  for (const first of ['Life.forma', 'Board.md']) {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Papers').markers = [{ markerId: 'priority-1' }]; return true; }); // (both have a saved map)
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    phone.store.edit(() => { titled(phone.store, 'Papers').labels = ['food']; attached(at(phone.store, 'board')).unshift({ id: 'new', title: 'From the phone', formaDate: { in: '2027' } }); return true; });
    await phone.stores.settled();
    w.store.edit(() => { titled(w.store, 'Book').formaDate = { in: '2026-12' }; return true; });
    for (const p of [first, first === 'Board.md' ? 'Life.forma' : 'Board.md']) {
      const to = p !== first && p === 'Life.forma' ? 'Life.sync-conflict-20261224-131300-ABCDEFG.forma' : p;
      w.disk.data.set(to, other.data.get(p)!);
      w.disk.times.set(to, clock + 1);
      w.stores.changedOutside(to);
      await w.stores.settled();
    }
    const all = (s: MapStore): unknown => [titled(s, 'Book').formaDate, titled(s, 'Papers').labels, titled(s, 'Papers').markers, titled(s, 'From the phone').formaDate];
    const want = [{ in: '2026-12' }, ['food'], [{ markerId: 'priority-1' }], { in: '2027' }];
    assert.deepEqual(all(w.store), want, `${first} first`);
    assert.deepEqual([...w.disk.data.keys()].filter((p) => p.includes('conflict')), [], `${first} first: nothing clashed`);
    assert.ok(!w.told.join().includes('Both changed'), w.told.join());
    assert.deepEqual(all((await reopened(w)).store), want);
    for (const p of ['Life.forma', 'Board.md']) { phone.disk.data.set(p, w.disk.data.get(p)!); phone.stores.changedOutside(p); await phone.stores.settled(); }
    assert.deepEqual(all(phone.store), want, `${first} first, back on the phone`);
  }
  // The .md of the phone comes first, so this device makes records from its new lines alone; then its .forma, beside the one saved here.
  const copyIn = async (w: World, from: Disk, p: string): Promise<void> => {
    const to = 'Life.sync-conflict-20261224-131300-ABCDEFG.forma';
    w.disk.data.set(to, from.data.get(p)!);
    w.disk.times.set(to, clock + 1);
    w.stores.changedOutside(to);
    await w.stores.settled();
  };
  const mdFirst = async (phoneDid: (s: MapStore) => void, thisDid: (s: MapStore) => void, between?: (s: MapStore) => void): Promise<World> => {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    phone.store.edit(() => { phoneDid(phone.store); return true; });
    await phone.stores.settled();
    w.store.edit(() => { thisDid(w.store); return true; });
    await w.stores.settled();
    for (const [p, to] of [['Board.md', 'Board.md'], ['Life.forma', 'Life.sync-conflict-20261224-131300-ABCDEFG.forma']]) {
      w.disk.data.set(to, other.data.get(p)!);
      w.disk.times.set(to, clock + 1);
      w.stores.changedOutside(to);
      await w.stores.settled();
      if (between && p === 'Board.md') { w.store.edit(() => { between(w.store); return true; }); await w.stores.settled(); }
    }
    return w;
  };
  {
    const lane = (s: MapStore, title: string): RawTopic[] => titled(s, title).children!.attached!;
    // Two new cards, each with a tag.
    let w = await mdFirst((s) => { lane(s, 'Lab').push({ id: 'n1', title: 'New 1', labels: ['one'] }); lane(s, 'Writing').push({ id: 'n2', title: 'New 2', labels: ['two'] }); }, (s) => { titled(s, 'Book').labels = ['food', 'z']; });
    assert.deepEqual([titled(w.store, 'New 1').labels, titled(w.store, 'New 2').labels, titled(w.store, 'Book').labels, at(w.store, 'board').formaKeep], [['one'], ['two'], ['food', 'z'], undefined], w.told.join());
    // A card with another title and one above it, which has a tag of each device.
    w = await mdFirst((s) => { titled(s, 'Book').title = 'Owned'; lane(s, 'Lab').unshift({ id: 'n1', title: 'New 1' }); }, (s) => { titled(s, 'Book').labels = ['food', 'z']; });
    assert.ok(canon(titled(w.store, 'Owned').labels) === canon(['food', 'z']) || w.told.join().includes('Both changed'), w.told.join());
  }
  // The .forma of the phone comes first, and what it keeps is for a text that is not here yet: a card that was moved and renamed
  // there, with a new one in its old place, has its tag again when that text is here; also when this one is given a tag meanwhile,
  // when the phone renamed it after its .forma was written, and when this one changed nothing itself. Then the same on the phone.
  for (const between of [false, true]) for (const twice of [false, true]) for (const own of [true, false]) {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other), lane = titled(phone.store, 'Book');
    const from = every(at(phone.store, 'board')).find((x) => attached(x).includes(lane))!, to = attached(at(phone.store, 'board')).find((x) => x !== from && attached(x).length > 0)!.id;
    phone.store.edit(() => { const i = attached(from).indexOf(lane); from.children!.attached!.splice(i, 1, { id: 'n1', title: 'Zebra' }); attached(at(phone.store, to)).push(lane); if (!twice) lane.title = 'Owned'; return true; });
    await phone.stores.settled();
    if (twice) { retitle(phone.store, 'Book', 'Owned'); await phone.stores.settled(); }
    if (own) { w.store.edit(() => { titled(w.store, 'Topic').labels = ['z']; return true; }); await w.stores.settled(); }
    if (own) await copyIn(w, phone.disk, 'Life.forma');
    else { w.disk.data.set('Life.forma', phone.disk.data.get('Life.forma')!); w.disk.times.set('Life.forma', clock + 1); w.stores.changedOutside('Life.forma'); await w.stores.settled(); }
    if (between) { w.store.edit(() => { titled(w.store, 'Papers').labels = ['p']; return true; }); await w.stores.settled(); }
    w.disk.data.set('Board.md', phone.disk.data.get('Board.md')!);
    w.disk.times.set('Board.md', clock + 1);
    w.stores.changedOutside('Board.md');
    await w.stores.settled();
    const all = (s: MapStore): unknown => [titled(s, 'Owned').labels, titled(s, 'Zebra').labels, titled(s, 'Topic').labels, titled(s, 'Papers').labels];
    const want = [['food'], undefined, own ? ['z'] : undefined, between ? ['p'] : undefined], say = `${between ? 'a tag between, ' : ''}${twice ? 'renamed later, ' : ''}${own ? 'both' : 'the phone only'}`;
    assert.deepEqual(all(w.store), want, say);
    assert.ok(!w.told.join().includes('Both changed'), `${say}: ${w.told.join()}`);
    for (const p of ['Life.forma', 'Board.md']) { phone.disk.data.set(p, w.disk.data.get(p)!); phone.disk.times.set(p, clock + 2); phone.stores.changedOutside(p); await phone.stores.settled(); }
    assert.deepEqual(all(phone.store), want, `${say}: back on the phone`);
  }
  // A board that was deleted, or whose cards were brought back into the map, on the phone, while a card in it was only reworded in
  // the .md before, outside Forma (the .forma is not written for that), and something else changed here: that is no change of the board.
  for (const back of [false, true]) {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const forma = w.disk.data.get('Life.forma');
    await outside(w, 'Board.md', BOARD.replace('Book', 'Books'));
    assert.equal(w.disk.data.get('Life.forma'), forma, 'the .forma is not written for what came from outside');
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    phone.store.edit(() => {
      const t = at(phone.store, 'board');
      if (back) for (const k of ['formaDoc', 'formaDocOpen']) delete t[k];
      else for (const x of every(root(phone.store))) for (const l of Object.values(x.children ?? {}) as RawTopic[][]) if (l.includes(t)) l.splice(l.indexOf(t), 1);
      return true;
    });
    await phone.stores.settled();
    retitle(w.store, 'B', 'B2');
    w.disk.bring(phone.disk, 'Life.forma');
    w.disk.times.set('Life.forma', clock + 1);
    w.stores.changedOutside('Life.forma');
    await w.stores.settled();
    assert.equal(every(root(w.store)).some((t) => t.id === 'board'), back);
    assert.ok(!w.told.join().includes('Both changed'), w.told.join());
    assert.deepEqual([...w.disk.data.keys()].filter((p) => p.includes('conflict')), [], w.told.join());
    if (back) assert.deepEqual(titled(w.store, 'Books').labels, ['food']);
  }
  // The two .md files first, then the .forma of the phone, while what was done here is not saved yet: two boards ([second]: the
  // other one's text), what each device did, and the map here and on the phone after it all.
  const toAndBack = async (board: string, second: string, had: (s: MapStore) => void, phoneDid: (s: MapStore) => void, thisDid: (s: MapStore) => void, order: string[]): Promise<[MapStore, MapStore, World]> => {
    const w = await world((d) => {
      d.set('Board.md', board);
      d.set('Second.md', second);
      d.set('Life.forma', map((r) => { detachedOf(r).push({ id: 'second', title: 'Second', position: { x: 0, y: 900 }, formaKanban: { open: true }, formaDoc: { file: 'Second.md', view: 'board' } } as unknown as RawTopic); }));
    });
    w.store.edit(() => { had(w.store); return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    phone.store.edit(() => { phoneDid(phone.store); return true; });
    await phone.stores.settled();
    w.store.edit(() => { thisDid(w.store); return true; });
    const bring = async (from: Disk, to: World, p: string, as = p): Promise<void> => { to.disk.data.set(as, from.data.get(p)!); to.disk.times.set(as, clock + 1); to.stores.changedOutside(as); await to.stores.settled(); };
    for (const p of order) await bring(phone.disk, w, p, p === 'Life.forma' && w.disk.writes.length > 0 && order[0] !== p ? 'Life.sync-conflict-20261224-131300-ABCDEFG.forma' : p);
    for (const p of ['Life.forma', 'Board.md', 'Second.md']) await bring(w.disk, phone, p);
    return [(await reopened(w)).store, phone.store, w];
  };
  {
    const take = (s: MapStore, t: RawTopic): RawTopic => { for (const x of every(root(s))) if (x.children?.attached?.includes(t)) x.children.attached = x.children.attached.filter((y) => y !== t); return t; };
    // A card the phone dragged to another file, and tied to a Node here: the connection is in the file.
    const ties = (s: MapStore): unknown => ((s.doc.sheets[0].relationships ?? []) as { id: string }[]).map((r) => r.id);
    let [here, there, w] = await toAndBack('## One\n- [ ] Book\n- [ ] Pen\n', '## Two\n- [ ] Ink\n- [ ] Cup\n', (s) => { titled(s, 'Pen').labels = ['i']; },
      (s) => { titled(s, 'Two').children!.attached!.push(take(s, titled(s, 'Book'))); },
      (s) => { s.doc.sheets[0].relationships = [{ id: 'tie', end1Id: titled(s, 'Book').id, end2Id: 'a' }]; titled(s, 'Cup').title = 'Mug'; }, ['Second.md', 'Board.md', 'Life.forma']);
    for (const s of [here, there]) assert.deepEqual(ties(s), ['tie'], w.told.join());
    // Two cards with the same words: the phone, which has its own text yet when the merged map comes, does not take what is kept for the merged one as its own.
    [here, there, w] = await toAndBack('## Writing\n- [ ] Test\n- [ ] Call\n- [ ] Plan\n\n## Lab\n- [ ] Call\n- [ ] Book\n', '## Two\n- [ ] Ink\n', (s) => { titled(s, 'Writing').children!.attached![1].labels = ['writing']; },
      (s) => { titled(s, 'Plan').labels = ['p']; take(s, titled(s, 'Test')); },
      (s) => { const [w1, l] = [titled(s, 'Writing'), titled(s, 'Lab')], c = attached(w1)[1]; attached(l)[0].title = 'Ask Bob'; take(s, c); l.children!.attached!.push(c); }, ['Board.md', 'Second.md', 'Life.forma']);
    for (const s of [here, there]) assert.deepEqual([titled(s, 'Call').labels, titled(s, 'Ask Bob').labels, titled(s, 'Plan').labels], [['writing'], undefined, ['p']], w.told.join());
  }
  // Both added a subtask or a card with the same words, each with its tag: none is dropped or given to the other without a word.
  for (const phoneCard of [true, false]) {
    const w = await mdFirst((s) => { const b = titled(s, 'Book'), x = { id: 'pc', title: 'Call', labels: ['phone'] }; const l = every(root(s)).find((y) => attached(y).includes(b))!; if (phoneCard) attached(l).splice(attached(l).indexOf(b) + 1, 0, x); else b.children = { attached: [x] }; },
      (s) => { titled(s, 'Book').children = { attached: [{ id: 'dc', title: 'Call', labels: ['desk'] }] }; });
    const all = JSON.stringify(root(w.store)), copies = [...w.disk.data].filter(([p]) => p.includes('conflict')).map(([p, b]) => (p.endsWith('.forma') ? JSON.stringify(readMap(b).sheets) : '')).join();
    assert.ok(w.told.join().includes('Both changed') && ['phone', 'desk'].every((x) => all.includes(x) || copies.includes(x)), `${phoneCard}: ${w.told.join()}`);
  }
  // The map is opened between the two files, and given a tag: the tag the phone moved is on its card, also when the map is opened again.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other), lab = titled(phone.store, 'Lab'), book = titled(phone.store, 'Book');
    phone.store.edit(() => { lab.children!.attached = [{ id: 'n1', title: 'Zebra' }]; attached(titled(phone.store, 'Writing')).push(book); return true; });
    await phone.stores.settled();
    retitle(phone.store, 'Book', 'Owned');
    await phone.stores.settled();
    w.disk.bring(phone.disk, 'Life.forma');
    const late = await start(w.disk);
    late.store.edit(() => { titled(late.store, 'Papers').labels = ['p']; return true; });
    await late.stores.settled();
    await outside(late, 'Board.md', phone.disk.text('Board.md'));
    for (const s of [late.store, (await reopened(late)).store]) assert.deepEqual([titled(s, 'Owned').labels, titled(s, 'Zebra').labels, titled(s, 'Papers').labels], [['food'], undefined, ['p']]);
  }
  // The other device moved a tagged card, put a new one in its place, saved, and reworded it. Its .forma is here before the .md, and meanwhile:
  // another map has the file open; the file has another name there; a card is put in here. The tag is on its card once the .md is here.
  for (const what of ['twin', 'named', 'named, tagged', 'card', 'card with a tag'] as const) {
    let w = await world((d) => { if (what === 'twin') d.set('Other.forma', map((r) => { r.id = 'other'; })); });
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other), lab = titled(phone.store, 'Lab'), book = titled(phone.store, 'Book'), board = what.startsWith('named') ? 'Plan.md' : 'Board.md';
    if (board !== 'Board.md') { other.data.set(board, other.data.get('Board.md')!); other.data.delete('Board.md'); phone.stores.rename('Board.md', board); await phone.stores.settled(); }
    phone.store.edit(() => { lab.children!.attached = [{ id: 'n1', title: 'Zebra' }]; attached(titled(phone.store, 'Writing')).push(book); return true; });
    await phone.stores.settled();
    retitle(phone.store, 'Book', 'Owned');
    await phone.stores.settled();
    const change = async (edit: (s: MapStore) => void): Promise<void> => { w.store.edit(() => { edit(w.store); return true; }); await w.stores.settled(); };
    if (what === 'twin') {
      w.disk.bring(other, 'Life.forma');
      const y = await start(w.disk, 'Other.forma'), store = await y.stores.open('Life.forma');
      store.attach({ typing: false, settle() {}, changed() {} });
      await y.stores.settled();
      w = { ...y, store };
      await change((s) => { titled(s, 'Papers').labels = ['p']; });
    } else {
      if (what === 'named, tagged') await change((s) => { titled(s, 'Papers').labels = ['p']; });
      const to = what === 'named, tagged' ? 'Life.sync-conflict-20261224-131300-ABCDEFG.forma' : 'Life.forma';
      w.disk.data.set(to, other.data.get('Life.forma')!);
      w.disk.times.set(to, clock + 1);
      w.stores.changedOutside(to);
      await w.stores.settled();
      if (what.startsWith('card')) await change((s) => { attached(titled(s, 'Writing')).push({ id: 'm1', title: 'Mine', ...(what === 'card' ? {} : { labels: ['mine'] }) }); });
    }
    if (board !== 'Board.md') { w.disk.data.delete('Board.md'); w.stores.deleted('Board.md'); }
    await outside(w, board, other.text(board));
    assert.deepEqual([titled(w.store, 'Owned').labels, titled(w.store, 'Zebra').labels], [['food'], undefined], `${what}: ${w.told.join()}`);
  }
  // Only words were changed on the phone, and the .md with them came later than a .forma saved here: it is older by its time, and still the
  // newer text. A card deleted, dragged out or tied to a Node here is saved as it is. One that is moved can leave the
  // reworded card's tag waiting, till the .forma of the phone is here too.
  for (const what of ['delete', 'drag', 'move', 'tie'] as const) {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; titled(w.store, 'Papers').labels = ['p']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    retitle(phone.store, 'Papers', 'Papers q');
    await phone.stores.settled();
    if (what !== 'move') phone.disk.set('Board.md', phone.disk.text('Board.md').replace('- [x] Topic\n', '- [x] Topic\n- [ ] Fresh\n'));
    w.disk.at = 1500;
    retitle(w.store, 'B', 'B!');
    await w.stores.settled();
    w.disk.at = 1000;
    w.disk.bring(phone.disk, 'Board.md');
    const late = await start(w.disk), s = late.store;
    if (what === 'delete') s.edit(() => { titled(s, 'Lab').children!.attached = []; return true; });
    else if (what === 'drag') move(s, 'Book', 'a');
    else if (what === 'move') s.edit(() => { const l = titled(s, 'Writing'), f = titled(s, 'Topic'); l.children!.attached = [f, ...attached(l).filter((x) => x !== f)]; return true; });
    else s.edit(() => { const f = titled(s, 'Fresh'); f.title = 'Zed'; s.doc.sheets[0].relationships = [{ id: 'tie', end1Id: f.id, end2Id: 'a' }]; return true; });
    await late.stores.settled();
    const after = await reopened(late);
    if (what === 'move') {
      assert.match(JSON.stringify(after.store.doc.sheets), /"labels":\["p"\]/);
      const copy = 'Life.sync-conflict-20261224-131300-ABCDEFG.forma';
      after.disk.data.set(copy, other.data.get('Life.forma')!);
      after.disk.times.set(copy, other.times.get('Life.forma')!);
      after.stores.changedOutside(copy);
      await after.stores.settled();
      assert.deepEqual([titled(after.store, 'Papers q').labels, titled(after.store, 'Book').labels], [['p'], ['food']], after.told.join());
      continue;
    }
    assert.equal(plain(after.store), plain(s), what);
    assert.equal(keptOf(at(after.store, 'board'))?.orphans, undefined, what);
    if (what === 'tie') assert.equal((after.store.doc.sheets[0].relationships as { end1Id: string }[] | undefined)?.[0]?.end1Id, titled(after.store, 'Zed').id, what);
  }
  // The .md is here before the .forma, whose own text was never here (words were changed after it was saved): what the phone did to
  // a card holds. Deleted there: nothing waits. Dragged into the file from the map there: it has its tag, and nothing is said.
  for (const what of ['deleted', 'dragged in'] as const) {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; at(w.store, 'b1').labels = ['old']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    if (what === 'deleted') phone.store.edit(() => { titled(phone.store, 'Lab').children!.attached = []; return true; });
    else move(phone.store, 'B1', titled(phone.store, 'Lab').id);
    await phone.stores.settled();
    if (what === 'deleted') { retitle(phone.store, 'Papers', 'Papers today'); await phone.stores.settled(); }
    retitle(w.store, 'A', 'A!');
    await w.stores.settled();
    await outside(w, 'Board.md', phone.disk.text('Board.md'));
    const copy = 'Life.sync-conflict-20261224-131300-ABCDEFG.forma';
    w.disk.data.set(copy, phone.disk.data.get('Life.forma')!);
    w.disk.times.set(copy, clock + 1);
    w.stores.changedOutside(copy);
    await w.stores.settled();
    for (const s of [w.store, (await reopened(w)).store]) {
      assert.equal(keptOf(at(s, 'board'))?.orphans, undefined, `${what}: ${w.told.join()}`);
      if (what === 'dragged in') { assert.deepEqual(titled(s, 'B1').labels, ['old']); assert.ok(attached(titled(s, 'Lab')).some((x) => x.title === 'B1')); }
      titled(s, 'A!');
    }
    assert.doesNotMatch(w.told.join(), /both|Both/, what);
  }
  // The phone saved, and changed words after that (in the .md alone). The files come here, the .md first: the .forma is for a text that was
  // never here, and is not ahead of the .md all the same. What is saved here then is right on both: the tag stays on its card.
  for (const what of ['one after another', 'a new card', 'tagged here'] as const) {
    const w = await world();
    w.store.edit(() => { if (what !== 'tagged here') titled(w.store, 'Papers').labels = ['food']; at(w.store, 'b1').labels = ['x']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other), change = async (x: World, edit: () => void): Promise<void> => { x.store.edit(() => { edit(); return true; }); await x.stores.settled(); };
    const writing = titled(phone.store, 'Writing'), lab = titled(phone.store, 'Lab');
    let name = 'Essay', tag = 'food';
    if (what === 'one after another') { await change(phone, () => { lab.children!.attached = []; }); retitle(phone.store, 'Papers', name); }
    else if (what === 'a new card') { [name, tag] = ['Plan milk', 'shop']; await change(phone, () => { attached(writing).push({ id: 'n1', title: 'Bob rent', labels: ['shop'] }); }); retitle(phone.store, 'Bob rent', name); await change(w, () => { titled(w.store, 'Book').labels = ['mine']; }); }
    else { [name, tag] = ['Zebra', 'mine']; await change(phone, () => { attached(lab).unshift({ id: 'n1', title: 'Pen' }); }); retitle(phone.store, 'Book', name); await change(w, () => { titled(w.store, 'Book').labels = ['mine']; }); }
    await phone.stores.settled();
    const together = what !== 'one after another', copy = together ? 'Life.sync-conflict-20261224-131300-ABCDEFG.forma' : 'Life.forma';
    for (const [p, to] of [['Board.md', 'Board.md'], ['Life.forma', copy]]) {
      w.disk.data.set(to, other.data.get(p)!);
      w.disk.times.set(to, other.times.get(p)!);
      w.stores.changedOutside(to);
      await w.stores.settled();
    }
    if (together) {
      // (Which card the new words are cannot be told: it is said, and the side that lost is in a copy.)
      const all = [...w.disk.data].filter(([p]) => p.includes('conflict')).map(([, b]) => JSON.stringify(readMap(b).sheets)).join();
      assert.ok(((titled(w.store, name).labels as string[] | undefined) ?? []).includes(tag) || (all.includes(tag) && w.told.some((x) => /[Bb]oth changed/.test(x))), `${what}: ${w.told.join()}`);
      continue;
    }
    assert.deepEqual(titled(w.store, name).labels, [tag]);
    await change(w, () => { const l = titled(w.store, 'Writing'), t = titled(w.store, 'Topic'); l.children!.attached = [t, ...attached(l).filter((x) => x !== t)]; });
    for (const p of ['Board.md', 'Life.forma']) { other.bring(w.disk, p); phone.stores.changedOutside(p); await phone.stores.settled(); }
    for (const s of [w.store, phone.store, (await reopened(w)).store]) { assert.deepEqual(titled(s, name).labels, [tag]); assert.equal(keptOf(at(s, 'board'))?.orphans, undefined); }
  }
  // The phone puts the words back as they were (undo, or renamed back): a text this device has had is the newest one again. A card
  // deleted here meanwhile, whose line is back with that text, has its tag, or it waits, or it is said; and a tag stays on its card
  // when the .forma comes first. ([open]: the map was closed and opened in between.)
  for (const open of [false, true]) for (const what of ['renamed back', 'undone'] as const) {
    clock += 200_000;
    let w = await world();
    w.disk.skew = 0;
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.skew = 0;
    other.take(w.disk);
    const phone = await start(other);
    const send = async (order: string[], unsaved?: () => void): Promise<void> => {
      if (unsaved) { for (const p of order) w.disk.bring(other, p); unsaved(); }
      for (const p of order) { w.disk.bring(other, p); w.stores.changedOutside(p); if (!unsaved) await w.stores.settled(); }
      await w.stores.settled();
    };
    clock += 1000;
    retitle(phone.store, 'Book', 'Books');
    if (what === 'undone') phone.store.edit(() => { const l = titled(phone.store, 'Writing'), [a, b, c] = attached(l); l.children!.attached = [b]; titled(phone.store, 'Lab').children!.attached = [a, titled(phone.store, 'Books'), c]; return true; });
    await phone.stores.settled();
    await send(['Board.md', 'Life.forma']);
    if (open) w = await reopened(w);
    clock += 1000;
    if (what === 'renamed back') retitle(phone.store, 'Books', 'Book'); else { undo(phone.store); undo(phone.store); }
    await phone.stores.settled();
    if (what === 'renamed back') {
      await send(['Board.md', 'Life.forma'], () => { clock -= 500; w.store.edit(() => { titled(w.store, 'Lab').children!.attached = []; return true; }); clock += 500; });
      const all = JSON.stringify(w.store.doc.sheets) + [...w.disk.data].filter(([p]) => p.endsWith('.forma') && p.includes('conflict')).map(([, b]) => JSON.stringify(readMap(b).sheets)).join();
      assert.ok(all.includes('food') || !every(root(w.store)).some((t) => t.title === 'Book'), `${what}, ${open}: ${w.told.join()}`);
      continue;
    }
    await send(['Life.forma', 'Board.md']);
    for (const s of [w.store, (await reopened(w)).store]) assert.deepEqual([titled(s, 'Book').labels, keptOf(at(s, 'board'))?.orphans], [['food'], undefined], `${what}, ${open}: ${w.told.join()}`);
  }
  // The map is opened between the two files, given a tag, and closed again before the .md comes.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other), lab = titled(phone.store, 'Lab'), book = titled(phone.store, 'Book');
    phone.store.edit(() => { lab.children!.attached = [{ id: 'n1', title: 'Zebra' }]; attached(titled(phone.store, 'Writing')).push(book); return true; });
    await phone.stores.settled();
    retitle(phone.store, 'Book', 'Owned');
    await phone.stores.settled();
    w.disk.bring(phone.disk, 'Life.forma');
    const between = await start(w.disk);
    between.store.edit(() => { titled(between.store, 'Papers').labels = ['p']; return true; });
    await between.stores.settled();
    w.disk.bring(phone.disk, 'Board.md');
    const late = await start(w.disk);
    assert.deepEqual([titled(late.store, 'Zebra').labels, titled(late.store, 'Papers').labels], [undefined, ['p']]);
    assert.deepEqual(titled(late.store, 'Owned').labels, ['food']);
  }
  // A card reworded here (that is written to the .md alone), and then a new card with its old words from outside: the tag stays, also when the map was opened again in between.
  for (const [again, forma] of [[false, true], [true, false], [true, true]]) for (const lane of ['Writing', 'Lab']) {
    let w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    retitle(w.store, 'Book', 'Owned');
    await w.stores.settled();
    if (again) w = await reopened(w);
    if (forma) { // (another device's .forma that has the old words)
      const doc = readMap(w.disk.data.get('Life.forma')!);
      every(doc.sheets[0].rootTopic).find((t) => t.id === 'a')!.title = 'A2';
      w.disk.data.set('Life.forma', writeMap(doc, 'forma'));
      w.stores.changedOutside('Life.forma');
      await w.stores.settled();
      assert.ok(titled(w.store, 'A2'));
    }
    await outside(w, 'Board.md', w.disk.text('Board.md').replace(`## ${lane}\n`, `## ${lane}\n- [ ] Book\n`));
    assert.deepEqual([titled(w.store, 'Owned').labels, titled(w.store, 'Book').labels], [['food'], undefined], `${lane} ${again} ${forma}`);
  }
  // Two devices, the other one's .md first and its .forma as a conflict copy. [here]: what this device changed.
  const both = async (setup: (s: MapStore) => void, there: (phone: World) => Promise<void>, here: (s: MapStore) => void, order: string[], then?: (s: MapStore) => void): Promise<{ w: World; phone: World; copies: string[] }> => {
    const w = await world();
    for (const f of [setup, then]) if (f) { w.store.edit(() => { f(w.store); return true; }); await w.stores.settled(); }
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    await there(phone);
    await phone.stores.settled();
    w.store.edit(() => { here(w.store); return true; });
    await w.stores.settled();
    for (const p of order) {
      const to = p === 'Life.forma' ? 'Life.sync-conflict-20261224-131300-ABCDEFG.forma' : p;
      w.disk.data.set(to, other.data.get(p)!);
      w.disk.times.set(to, clock + 1);
      w.stores.changedOutside(to);
      await w.stores.settled();
    }
    return { w, phone, copies: [...w.disk.data.keys()].filter((p) => p.includes('conflict')) };
  };
  // Words were changed before, and both devices have them (they went into the .md alone, so the .forma still names the text before
  // that): then one takes the only tag off a card, or deletes the card, and the other gives another card a tag.
  for (const order of [['Board.md', 'Life.forma'], ['Life.forma', 'Board.md']]) for (const deleted of [false, true]) for (const swap of [false, true]) {
    const one = (s: MapStore): void => { if (deleted) attached(titled(s, 'Writing')).splice(0, 1); else delete titled(s, 'Papers').labels; };
    const two = (s: MapStore): void => { titled(s, 'Topic').labels = ['t']; };
    const { w, copies } = await both((s) => { titled(s, 'Papers').labels = ['food']; }, async (phone) => { phone.store.edit(() => { (swap ? one : two)(phone.store); return true; }); }, swap ? two : one, deleted && !swap ? ['Life.forma'] : order, (s) => { titled(s, 'Book').title = 'Book a room'; });
    const say = `${order[0]} ${deleted} ${swap}: ${w.told.join()}`, kept = JSON.stringify(at(w.store, 'board').formaKeep ?? {});
    assert.deepEqual([copies, titled(w.store, 'Topic').labels], [[], ['t']], say);
    assert.equal(every(root(w.store)).some((t) => (t.labels as string[] | undefined)?.includes('food')), false, say);
    // (.forma first: whether the text here was ever on the other device is not known, so what was kept for the card waits.)
    if (!swap || order[0] === 'Board.md') assert.equal(kept.includes('food'), false, say);
  }
  const mapOnly = (s: MapStore): void => { at(s, 'a').title = 'A2'; };
  {
    // A tagged card gets one above it, and is reworded after that: its tag is on it, or it is said and in a copy.
    const { w, copies } = await both((s) => { titled(s, 'Papers').labels = ['food']; }, async (phone) => {
      phone.store.edit(() => { attached(titled(phone.store, 'Writing')).unshift({ id: 'n1', title: 'New card' }); return true; });
      await phone.stores.settled();
      retitle(phone.store, 'Papers', 'Papers to read');
    }, mapOnly, ['Board.md', 'Life.forma']);
    if (copies.length === 0) assert.deepEqual(titled(w.store, 'Papers to read').labels, ['food']);
    else assert.ok(w.told.some((x) => x.match(/changed on both|Both changed/)), w.told.join());
  }
  {
    // A card ticked on the other device, two days before its .md was last written: only one of the two changed it.
    const { w, copies } = await both((s) => { titled(s, 'Book').labels = ['food']; }, async (phone) => { phone.store.edit(() => { setStatus(titled(phone.store, 'Papers'), 'done', '1969-12-30'); return true; }); }, (s) => { titled(s, 'Outline').labels = ['mine']; }, ['Board.md', 'Life.forma']);
    assert.deepEqual([copies, w.told.filter((x) => x.match(/changed on both|Both changed/))], [[], []], w.told.join(' | '));
    assert.deepEqual([titled(w.store, 'Papers').formaTask, titled(w.store, 'Outline').labels], [{ status: 'done', done: '1969-12-30' }, ['mine']]);
  }
  for (const order of [['Life.forma', 'Board.md'], ['Board.md', 'Life.forma']]) {
    // A card typed outside Forma, that the .forma has no record of, is reworded on the other device, and another gets a tag there.
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    await outside(w, 'Board.md', `${BOARD}- [ ] Typed card\n`);
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    retitle(phone.store, 'Typed card', 'Typed card more');
    phone.store.edit(() => { titled(phone.store, 'Papers').labels = ['p']; return true; });
    await phone.stores.settled();
    w.store.edit(() => { mapOnly(w.store); return true; });
    await w.stores.settled();
    for (const p of order) {
      const to = p === 'Life.forma' ? 'Life.sync-conflict-20261224-131300-ABCDEFG.forma' : p;
      w.disk.data.set(to, other.data.get(p)!);
      w.disk.times.set(to, clock + 1);
      w.stores.changedOutside(to);
      await w.stores.settled();
    }
    assert.deepEqual([w.told.filter((x) => x.match(/changed on both|Both changed/)), titled(w.store, 'Papers').labels, titled(w.store, 'Typed card more').labels], [[], ['p'], undefined], order[0]);
  }
  // A .forma says which text it was written with, also when only that changed for the file and another Node for the map (the merge asks it).
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    w.store.edit(() => { titled(w.store, 'Book').title = 'Owned'; titled(w.store, 'B').title = 'B2'; return true; });
    await w.stores.settled();
    const holder = every(onDisk(w.disk)).find((t) => t.id === 'board')!;
    assert.equal((holder.formaDoc as { seen: string }).seen, seenOf(w.disk.text('Board.md')));
  }
  // Where it cannot be told which card a line is, or a card would be there twice, it is said and the other map is in a copy.
  {
    const copied = (w: World, what: string): void => { assert.ok(w.told.join().includes('Both changed'), `${what}: ${w.told.join()}`); assert.ok([...w.disk.data.keys()].some((p) => p.includes('conflict')), what); };
    const add = (s: MapStore, lane: string, x: RawTopic): void => { titled(s, lane).children!.attached!.push(x); };
    const out = (s: MapStore, title: string): RawTopic => { const t = titled(s, title); for (const x of every(root(s))) if (x.children?.attached?.includes(t)) x.children.attached = x.children.attached.filter((y) => y !== t); return t; };
    // Deleted here and its line back with the phone's text: with nothing it had.
    copied(await mdFirst((s) => { setStatus(titled(s, 'Book'), 'wip', '2026-12-24'); titled(s, 'Papers').labels = ['p']; }, (s) => { out(s, 'Book'); }), 'deleted and read again');
    // A card of the phone's, given a tag, or an end of a connection, before its .forma came.
    const milk = (s: MapStore): void => { add(s, 'Lab', { id: 'milk', title: 'Buy milk' }); titled(s, 'Papers').labels = ['p']; };
    copied(await mdFirst(milk, (s) => { titled(s, 'Topic').labels = ['t']; }, (s) => { titled(s, 'Buy milk').labels = ['shop']; }), 'a tag on a line just read');
    const tied = await mdFirst(milk, (s) => { titled(s, 'Topic').labels = ['t']; }, (s) => { s.doc.sheets[0].relationships = [{ id: 'r', end1Id: titled(s, 'Buy milk').id, end2Id: 'a' }]; });
    assert.deepEqual((tied.store.doc.sheets[0].relationships as { end1Id: string }[]).map((r) => r.end1Id), [titled(tied.store, 'Buy milk').id], 'a connection to a line just read');
    // Dragged onto the map here, and its line back with the phone's text.
    copied(await mdFirst((s) => { titled(s, 'Papers').labels = ['p']; titled(s, 'Outline').title = 'Plan'; }, (s) => { at(s, 'a').children = { attached: [out(s, 'Book')] }; }), 'dragged out and read again');
  }
  // A card typed outside Forma, so the .forma both have knows nothing of it: tagged here, dragged onto the map on the phone.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Papers').labels = ['p']; return true; }); // (both have a saved map)
    await w.stores.settled();
    await outside(w, 'Board.md', `${BOARD}- [ ] Typed\n`);
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    move(phone.store, 'Typed', 'a');
    await phone.stores.settled();
    w.store.edit(() => { titled(w.store, 'Typed').labels = ['t']; return true; });
    await w.stores.settled();
    w.disk.data.set('Board.md', phone.disk.data.get('Board.md')!);
    await copyIn(w, phone.disk, 'Life.forma');
    assert.ok(w.told.join().includes('was moved out of Board.md'), w.told.join());
  }
  // A Boundary renamed on the phone, whose cards were taken out of the lane here: it is in two places, or nowhere, and that is said.
  for (const away of ['a', '']) {
    const w = await world(), take = (s: MapStore): void => {
      const lane = titled(s, 'Writing'), two = attached(lane).filter((x) => x.title !== 'Papers');
      lane.children!.attached = attached(lane).filter((x) => !two.includes(x));
      delete lane.boundaries;
      if (away) Object.assign(at(s, away), { children: { attached: two }, boundaries: [{ id: 'f', title: 'F', range: '(0,1)', formaIds: two.map((x) => x.id) }] });
    };
    w.store.edit(() => { const lane = titled(w.store, 'Writing'); lane.boundaries = [{ id: 'f', title: 'F', range: '(1,2)', formaIds: attached(lane).slice(1).map((x) => x.id) }]; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    phone.store.edit(() => { (titled(phone.store, 'Writing').boundaries as { title: string }[])[0].title = 'G'; return true; });
    await phone.stores.settled();
    w.store.edit(() => { take(w.store); return true; });
    await w.stores.settled();
    await copyIn(w, other, 'Life.forma');
    assert.ok(w.told.join().includes('Both changed'), `${away || 'nowhere'}: ${w.told.join()}`);
  }
  // Deleted on the phone, made WIP here and not saved yet: the line stays, and its tag with it, or it waits.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Book').labels = ['food']; return true; });
    await w.stores.settled();
    const other = new Disk();
    other.take(w.disk);
    const phone = await start(other);
    phone.store.edit(() => { const l = titled(phone.store, 'Lab'); l.children!.attached = []; at(phone.store, 'b').title = 'B2'; return true; });
    await phone.stores.settled();
    w.store.edit(() => { setStatus(titled(w.store, 'Book'), 'wip', '2026-12-24'); at(w.store, 'a').title = 'A2'; return true; });
    for (const p of ['Life.forma', 'Board.md']) { w.disk.data.set(p, other.data.get(p)!); w.disk.times.set(p, clock - 1); }
    w.stores.changedOutside('Life.forma');
    w.stores.changedOutside('Board.md');
    await w.stores.settled();
    assert.ok(JSON.stringify(root(w.store)).includes('food'), w.told.join());
  }
  // A card deleted outside Forma, a new line in its place and the one after it moved: the new one is not the old one reworded.
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Papers').labels = ['p']; return true; });
    await w.stores.settled();
    await outside(w, 'Board.md', '## Writing\n- [ ] Buy milk\n- [/] Outline\n\n## Lab\n- [ ] Book\n- [x] Topic\n');
    assert.deepEqual(titled(w.store, 'Buy milk').labels, ['p']); // (one line for one line: reworded, as ever)
    await outside(w, 'Board.md', '## Writing\n- [ ] Call\n\n## Lab\n- [ ] Book\n- [x] Topic\n- [/] Outline\n');
    assert.deepEqual([titled(w.store, 'Call').labels, at(w.store, 'board').formaKeep !== undefined], [undefined, true]);
  }
  // A card reworded outside Forma, and a new one with the words it had further down: the reworded one is the same card. The same for one that was empty.
  for (const [was, now] of [['Milk', 'Milk oat'], ['', 'Filled in']]) {
    const w = await world((d) => d.set('Board.md', `## Writing\n- [ ] ${was}\n- [ ] Z\n`));
    w.store.edit(() => { attached(titled(w.store, 'Writing'))[0].labels = ['tag']; return true; });
    await w.stores.settled();
    await outside(w, 'Board.md', `## Writing\n- [ ] ${now}\n- [ ] Z\n- [ ] ${was}\n`);
    assert.deepEqual(attached(titled(w.store, 'Writing')).map((t) => t.labels), [['tag'], undefined, undefined], now);
  }
  // Two cards that changed places outside Forma: each keeps its own time (each was taken for the other, reworded).
  {
    const w = await world();
    w.store.edit(() => { titled(w.store, 'Papers').formaDate = { in: '2026' }; titled(w.store, 'Book').formaDate = { in: '2027' }; return true; });
    await w.stores.settled();
    await outside(w, 'Board.md', BOARD.replace('Papers', '@').replace('Book', 'Papers').replace('@', 'Book'));
    assert.deepEqual([titled(w.store, 'Papers').formaDate, titled(w.store, 'Book').formaDate], [{ in: '2026' }, { in: '2027' }]);
  }
  // A card reworded in Obsidian with a line added above it keeps its time and tags (review 2026-12-24, 3).
  {
    const w = await world((d) => d.set('Board.md', '## Writing\n- [ ] Read papers\n- [ ] Draft outline\n\n## Lab\n- [ ] Book\n'));
    w.store.edit(() => {
      const card = titled(w.store, 'Read papers');
      card.formaDate = { in: '2026-W52' };
      card.labels = ['food'];
      return true;
    });
    await w.stores.settled();
    await outside(w, 'Board.md', '## Writing\n- [ ] Call Ann\n- [ ] Read papers today\n- [ ] Draft the outline\n\n## Lab\n- [ ] Book\n');
    const card = titled(w.store, 'Read papers today');
    assert.deepEqual([card.formaDate, card.labels, titled(w.store, 'Call Ann').labels], [{ in: '2026-W52' }, ['food'], undefined]);
  }
  // Only the .forma was changed elsewhere: the texts stay unfolded, also a word not written yet.
  {
    const w = await world();
    const theirs = readMap(w.disk.data.get('Life.forma')!);
    findTopic(theirs.sheets[0].rootTopic, 'b')!.title = 'B2';
    w.disk.set('Life.forma', writeMap(theirs, 'forma'));
    w.stores.changedOutside('Life.forma');
    await w.stores.settled();
    titled(w.store, 'B2');
    titled(w.store, 'Book');
    assert.deepEqual(w.disk.writes, []);
  }

  // Renamed or moved with its folder while the map is open: the map follows and says so in the .forma; undo keeps to it.
  {
    const w = await world();
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    for (const [from, to] of [['Note.md', 'In/New.md'], ['Board.md', 'In/Plan.md']]) {
      w.disk.data.set(to, w.disk.data.get(from)!);
      w.disk.data.delete(from);
      w.stores.rename(from, to);
      await w.stores.settled();
    }
    assert.equal(docOf(findTopic(onDisk(w.disk), 'note'))!.file, 'In/New.md');
    assert.equal(at(w.store, 'board').title, 'Plan', 'a Node is called what its file is called');
    undo(w.store);
    await w.stores.settled();
    assert.equal(w.disk.text('In/New.md'), NOTE);
    assert.equal(w.disk.data.has('Note.md'), false);
    assert.deepEqual(w.told, []);
  }

  // The page goes before the .md is written (the web version): what was typed comes back.
  {
    const w = await world();
    w.disk.drop = Infinity;
    note(w.store, (t) => t.replace('one', 'ONE'));
    w.store.flush();
    const kept = await w.drafts.get('Life.forma');
    assert.ok(kept);
    const disk = new Disk();
    disk.set('Life.forma', map());
    disk.set('Note.md', NOTE.replace('two', 'TWO'));
    disk.set('Board.md', BOARD);
    const drafts = new MemoryDrafts();
    drafts.put('Life.forma', kept);
    const stores = new MapStores(disk, () => {}, { now: () => new Date(clock), drafts });
    const store = await stores.open('Life.forma');
    await stores.settled();
    assert.equal(disk.text('Note.md'), NOTE.replace('one', 'ONE').replace('two', 'TWO'));
    assert.equal(noteText(at(store, 'note')), '# Hello\n\nONE\nTWO\nthree');
    assert.equal(await drafts.get('Life.forma'), null);
  }

  // A map file that was made with texts unfolded in it (a branch moved to its own file as it was in memory).
  {
    const w = await world();
    const live = clone(root(w.store));
    w.disk.set('Moved.forma', map((r) => { Object.assign(r, live); }));
    const other = await start(w.disk, 'Moved.forma');
    assert.equal(noteText(at(other.store, 'note')), '# Hello\n\none\ntwo\nthree');
    assert.deepEqual([w.disk.text('Note.md'), w.disk.text('Board.md')], [NOTE, BOARD]);
    retitle(other.store, 'A', 'A2');
    await other.stores.settled();
    assert.ok(!JSON.stringify(onDisk(w.disk, 'Moved.forma')).includes('three'));
  }

  // A copy of a box that shows a file, pasted, is that file's box once the first one is gone: what the file got meanwhile stays.
  {
    const w = await world();
    const copy = { ...clone(at(w.store, 'note')), id: 'copy' };
    w.store.edit(() => { root(w.store).children!.detached = [...detachedOf(root(w.store)), copy]; return true; });
    await w.stores.settled();
    note(w.store, (t) => t.replace('one', 'NEWER'));
    await w.stores.settled();
    w.store.edit(() => { root(w.store).children!.detached = detachedOf(root(w.store)).filter((t) => t.id !== 'note'); return true; });
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'NEWER'));
    assert.match(noteText(at(w.store, 'copy')), /NEWER/);
    assert.deepEqual(w.told, []);
  }
  // Nobody knows what a text was made from (it comes from another session): the file's words win, the other is in a copy.
  {
    const w = await world();
    const copy = clone(at(w.store, 'note'));
    setNoteText(copy, 'Old words');
    (copy.formaDocOpen as { rev: number }).rev = 1e9;
    w.store.edit(() => { root(w.store).children!.detached = [...detachedOf(root(w.store)).filter((t) => t.id !== 'note'), { ...copy, id: 'other' }]; return true; });
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE);
    assert.match(noteText(at(w.store, 'other')), /three/);
    assert.equal([...w.disk.data.keys()].filter((p) => p.includes('conflict')).length, 1);
  }

  // A file in a file: a card of the board shows Card.md.
  const nested = async (): Promise<World> => {
    const w = await world((d) => d.set('Card.md', '- [ ] inside\n'));
    w.store.edit(() => { titled(w.store, 'Book').formaDoc = { file: 'Card.md', view: 'branch' }; return true; });
    await w.stores.settled();
    w.stores.changedOutside('Life.forma');
    await w.stores.settled();
    titled(w.store, 'inside');
    w.store.restartUndo(); // (as turning a Node into a file does, §7.5)
    w.disk.writes.length = 0;
    return w;
  };
  // It cannot be written: its words are in the .forma, as for any other, and go into it later.
  {
    const w = await nested();
    w.disk.drop = Infinity;
    retitle(w.store, 'inside', 'typed inside');
    await w.stores.settled();
    assert.match(JSON.stringify(onDisk(w.disk)), /typed inside/);
    w.disk.drop = 0;
    const again = await reopened(w);
    titled(again.store, 'typed inside');
    assert.equal(w.disk.text('Card.md'), '- [ ] typed inside\n');
    assert.doesNotMatch(JSON.stringify(onDisk(w.disk)), /typed inside/);
    assert.equal(w.disk.text('Board.md'), BOARD);
  }
  // Its words are nowhere else yet, and the board's file goes, or its line in it: they are in a copy, and that is said.
  for (const text of [null, BOARD.replace('- [ ] Book\n', '')]) {
    const w = await nested();
    w.disk.drop = Infinity;
    retitle(w.store, 'inside', 'typed inside');
    await w.stores.settled();
    w.told.length = 0;
    await outside(w, 'Board.md', text);
    const copy = [...w.disk.data.keys()].filter((p) => /^Card \(conflict/.test(p));
    assert.equal(copy.length, 1);
    assert.equal(w.disk.text(copy[0]), '- [ ] typed inside\n');
    assert.match(w.told.join(), /Card\.md is not shown any more/);
  }

  // Renamed, and then another file is made with the old name: a map that shows the old name shows that one.
  {
    const w = await world((d) => d.set('Other.forma', map((r) => { r.id = 'other'; })));
    w.disk.data.set('New.md', w.disk.data.get('Note.md')!);
    w.disk.data.delete('Note.md');
    w.stores.rename('Note.md', 'New.md');
    await w.stores.settled();
    w.disk.set('Note.md', 'Another file\n');
    w.stores.changedOutside('Note.md');
    const other = await w.stores.open('Other.forma');
    await w.stores.settled();
    assert.equal(noteText(at(other, 'note')), 'Another file');
  }

  // A file that cannot be read for a moment is not gone: nothing changes on the screen, and nothing is said.
  {
    const w = await world();
    const read = w.disk.read.bind(w.disk);
    w.disk.read = async (p: string) => { if (p.endsWith('.md')) throw new Error('EBUSY'); return read(p); };
    w.stores.changedOutside('Board.md');
    w.stores.changedOutside('Life.forma');
    await w.stores.settled();
    titled(w.store, 'Book');
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    assert.match(w.told.join(), /Note\.md could not be written/);
    w.disk.read = read;
    w.stores.changedOutside('Note.md');
    await w.stores.settled();
    assert.equal(w.disk.text('Note.md'), NOTE.replace('one', 'ONE'));
  }

  // The same line changed on both sides in a file that cannot be written: one copy, said once, however often it is tried.
  {
    const w = await world();
    w.disk.drop = Infinity;
    w.disk.set('Note.md', NOTE.replace('two', 'theirs'));
    for (const x of ['mine', 'mine 2', 'mine 3']) { note(w.store, (t) => t.replace(/two|mine.*/, x)); await w.stores.settled(); }
    assert.equal([...w.disk.data.keys()].filter((p) => p.includes('conflict')).length, 1);
    assert.equal(w.told.filter((x) => /same lines/.test(x)).length, 1);
  }

  // The other device renamed the file and changed it: both the .forma and the file come, and what is typed here goes on in it.
  {
    const w = await world();
    const theirs = readMap(w.disk.data.get('Life.forma')!);
    findTopic(theirs.sheets[0].rootTopic, 'note')!.formaDoc = { file: 'New.md', view: 'note' };
    w.disk.data.delete('Note.md');
    w.disk.set('New.md', NOTE.replace('two', 'TWO'));
    w.disk.set('Life.forma', writeMap(theirs, 'forma'));
    w.stores.changedOutside('Life.forma');
    await w.stores.settled();
    assert.equal(noteText(at(w.store, 'note')), '# Hello\n\none\nTWO\nthree');
    note(w.store, (t) => `${t}\nmore`);
    await w.stores.settled();
    assert.equal(w.disk.text('New.md'), `${NOTE.replace('two', 'TWO')}more\n`);
    assert.deepEqual([...w.disk.data.keys()].filter((p) => p.includes('conflict')), []);
  }

  // Undo takes back the name of a board, also when its file was changed elsewhere since.
  {
    const w = await world();
    w.store.edit(() => { at(w.store, 'board').title = 'Renamed'; return true; });
    await w.stores.settled();
    await outside(w, 'Board.md', `${BOARD}- [ ] Theirs\n`);
    undo(w.store);
    assert.equal(at(w.store, 'board').title, 'Board');
    titled(w.store, 'Theirs');
  }

  // No conflict copy can be written (the disk is full): the other edits are saved, and the words that would be lost are in the .forma.
  {
    const w = await world();
    const write = w.disk.writeBytes.bind(w.disk);
    w.disk.writeBytes = async (p: string, b: Uint8Array) => { if (p.includes('conflict')) throw new Error('disk full'); return write(p, b); };
    w.disk.set('Note.md', NOTE.replace('two', 'theirs'));
    note(w.store, (t) => t.replace('two', 'MINE'));
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    assert.match(JSON.stringify(onDisk(w.disk)), /A2/);
    const both = JSON.stringify(onDisk(w.disk)) + w.disk.text('Note.md');
    assert.match(both, /MINE/);
    assert.match(both, /theirs/);
    w.disk.writeBytes = write;
    const again = await reopened(w);
    assert.match(noteText(at(again.store, 'note')), /MINE/);
    assert.deepEqual([...w.disk.data.keys()].filter((p) => p.includes('conflict')).map((p) => w.disk.text(p)), [NOTE.replace('two', 'theirs')]);
    // The same when the map takes in what the file has.
    const v = await world();
    v.disk.drop = Infinity;
    note(v.store, (t) => t.replace('two', 'MINE'));
    await v.stores.settled();
    v.disk.drop = 0;
    const put = v.disk.writeBytes.bind(v.disk);
    v.disk.writeBytes = async (p: string, b: Uint8Array) => { if (p.includes('conflict')) throw new Error('disk full'); return put(p, b); };
    await outside(v, 'Note.md', NOTE.replace('two', 'theirs'));
    retitle(v.store, 'A', 'A2');
    await v.stores.settled();
    assert.match(JSON.stringify(onDisk(v.disk)), /MINE/);
    v.disk.writeBytes = put;
    v.stores.changedOutside('Life.forma');
    await v.stores.settled();
    const copy = [...v.disk.data.keys()].filter((p) => p.includes('conflict'));
    assert.deepEqual(copy.map((p) => v.disk.text(p)), [NOTE.replace('two', 'MINE')]);
    assert.doesNotMatch(JSON.stringify(onDisk(v.disk)), /MINE/);
  }

  // Another program puts the old text back each time, and the vault tells of every write: Forma stops trying, and says it once.
  {
    const w = await world();
    let calls = 0;
    w.disk.process = async (p: string, change: (now: string) => string) => {
      if (++calls > 200) throw new Error('without end');
      change(w.disk.text(p));
      w.stores.changedOutside(p);
      w.stores.changedOutside(p);
    };
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    assert.ok(calls <= 12, `${calls} tries`);
    assert.equal(w.told.length, 1);
  }

  // A file that is locked holds nothing else up: the map has its other edits, and the words, before the first wait.
  {
    const w = await world();
    const disk = w.disk;
    let go = (): void => {};
    const told: string[] = [];
    const stores = new MapStores(disk, (_p, m) => told.push(m), { now: () => new Date(clock), wait: () => new Promise((ok) => { go = ok; }) });
    const store = await stores.open('Life.forma');
    await stores.settled();
    disk.drop = 2;
    note(store, (t) => t.replace('one', 'ONE'));
    retitle(store, 'A', 'A2');
    await stores.settled();
    assert.match(JSON.stringify(onDisk(disk)), /A2/);
    assert.match(JSON.stringify(onDisk(disk)), /ONE/);
    go();
    await new Promise((ok) => setTimeout(ok));
    await stores.settled();
    assert.equal(disk.text('Note.md'), NOTE.replace('one', 'ONE'));
    assert.doesNotMatch(JSON.stringify(onDisk(disk)), /ONE/);
    assert.deepEqual(told, []);
  }

  // A board that is emptied: saved, and so is every edit after it.
  {
    const w = await world();
    w.store.edit(() => { delete at(w.store, 'board').children; return true; });
    await w.stores.settled();
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    assert.equal(w.disk.text('Board.md').trim(), '');
    assert.equal(at((await reopened(w)).store, 'a').title, 'A2');
  }

  // What the .forma keeps for a line that is gone is not given to a line that comes later.
  {
    const w = await world();
    move(w.store, 'Outline', 'board');
    await w.stores.settled();
    undo(w.store);
    await w.stores.settled();
    await outside(w, 'Board.md', `${w.disk.text('Board.md')}- [ ] New\n`);
    const status = (s: MapStore) => statusOf(titled(s, 'New'));
    assert.equal(status(w.store), 'backlog');
    assert.equal(status((await reopened(w)).store), 'backlog');
  }

  // Deleted, its file renamed, and the delete undone: the .forma has the new name.
  {
    const w = await world();
    w.store.edit(() => { const r = root(w.store); r.children!.detached = detachedOf(r).filter((t) => t.id !== 'board'); return true; });
    await w.stores.settled();
    w.disk.data.set('B2.md', w.disk.data.get('Board.md')!);
    w.disk.data.delete('Board.md');
    w.stores.rename('Board.md', 'B2.md');
    await w.stores.settled();
    undo(w.store);
    await w.stores.settled();
    assert.equal(docOf(at(w.store, 'board'))?.file, 'B2.md');
    titled((await reopened(w)).store, 'Papers');
  }

  // Closed right after it was opened: the map is let go, with its files.
  {
    const w = await world();
    const stores = new MapStores(w.disk, () => {}, { now: () => new Date(clock) });
    stores.release(await stores.open('Life.forma'));
    await stores.settled();
    assert.equal(stores.size, 0);
  }

  // Undo gives back no connection to a card that is not in the file any more, and keeps one whose card came back.
  {
    const w = await world();
    const links = (s: MapStore) => ((s.doc.sheets[0].relationships ?? []) as { id: string }[]).map((r) => r.id);
    const board = w.disk.text('Board.md');
    w.store.edit(() => { w.store.doc.sheets[0].relationships = [{ id: 'link', end1Id: 'a', end2Id: titled(w.store, 'Papers').id }]; return true; });
    await w.stores.settled();
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    await outside(w, 'Board.md', board.replace('- [ ] Papers\n', ''));
    assert.deepEqual(links(w.store), []);
    undo(w.store);
    await w.stores.settled();
    assert.deepEqual(links(w.store), []);
    await outside(w, 'Board.md', board);
    const now = links(w.store);
    retitle(w.store, 'B', 'B2');
    undo(w.store);
    assert.deepEqual(links(w.store), now);
  }

  let copied = false;
  const noteOnMap = (s: MapStore): boolean => findTopic(root(s), 'note') !== null;
  // The other device took the note box away while its words were typed here: they are in a copy, and that is said.
  for (let wait = -1; wait < 30; wait++) {
    const locked = wait < 0;
    const w = await world();
    const without = map((r) => { r.children!.detached = detachedOf(r).filter((t) => t.id !== 'note'); });
    if (locked) w.disk.drop = Infinity;
    if (locked) { note(w.store, (t) => t.replace('one', 'TYPED')); await w.stores.settled(); }
    w.disk.at = clock + 1;
    w.disk.set('Life.forma', without);
    w.disk.at = 1000;
    w.stores.changedOutside('Life.forma');
    for (let i = 0; i < wait; i++) await Promise.resolve();
    if (!locked && noteOnMap(w.store)) note(w.store, (t) => t.replace('one', 'TYPED'));
    else if (!locked) break;
    await w.stores.settled();
    const all = [...w.disk.data.keys()].filter((p) => p.endsWith('.md')).map((p) => w.disk.text(p)).join();
    assert.match(all, /TYPED/, `after ${wait}`);
    if (!w.disk.text('Note.md').includes('TYPED')) assert.match(w.told.join(), /Note.*in Note \(conflict/);
    copied ||= [...w.disk.data.keys()].some((p) => p.includes('conflict') && p.endsWith('.md'));
  }

  assert.ok(copied);

  // A move of Nodes that show a file, stopped half way: the other map is seen to have the very same ones.
  {
    const w = await world();
    retitle(w.store, 'A', 'A2');
    await w.stores.settled();
    w.disk.data.set('Other.forma', w.disk.data.get('Life.forma')!);
    const files = new DoorFiles({ files: w.disk, stores: { open: (p) => w.stores.openWhole(p), release: (s) => w.stores.release(s) }, exists: () => true, known: () => [], notice: () => {} });
    const mine = await files.readFrom('Life.forma', ['board']);
    assert.ok(mine && attached(mine.topics[0]).length > 0);
    assert.ok(await files.sameThere('Other.forma', mine));
    titled({ doc: { sheets: [{ rootTopic: mine.topics[0] }] } } as unknown as MapStore, 'Papers').title = 'Other';
    assert.ok(!(await files.sameThere('Other.forma', mine)));
  }

  // The same Node showed another file later, and an undo puts the first one back: each file keeps its own words.
  {
    const w = await world((d) => d.set('B.md', 'B words\n'));
    const file = (name: string) => w.store.edit(() => { const t = at(w.store, 'note'); delete t.formaDocOpen; t.formaDoc = { file: name, view: 'note' }; t.title = name.replace('.md', ''); return true; });
    note(w.store, (t) => t.replace('one', 'ONE'));
    await w.stores.settled();
    w.store.edit(() => { const t = at(w.store, 'note'); delete t.formaDoc; delete t.formaDocOpen; return true; });
    await w.stores.settled();
    file('B.md');
    await w.stores.settled();
    note(w.store, (t) => `${t}\nmore`);
    await w.stores.settled();
    for (let i = 0; i < 4; i++) { undo(w.store); await w.stores.settled(); }
    assert.match(w.disk.text('B.md'), /^B words/);
    assert.match(w.disk.text('Note.md'), /tags: \[x\][^]*(one|ONE)/);
    assert.deepEqual([...w.disk.data.keys()].filter((p) => p.includes('conflict')), []);
  }

  // Edited, then deleted, while another file is read in: the edit is in a copy or in its file.
  {
    const w = await world();
    w.disk.at = clock + 1;
    w.disk.set('Board.md', BOARD.replace('Book', 'Books'));
    w.disk.at = 1000;
    for (let wait = 0; wait < 40; wait++) {
      const v = await start(Object.assign(new Disk(), { data: new Map(w.disk.data) }));
      v.disk.at = clock + 1;
      v.disk.set('Board.md', `${BOARD}- [ ] more\n`);
      v.stores.changedOutside('Board.md');
      for (let i = 0; i < wait; i++) await Promise.resolve();
      note(v.store, (t) => t.replace('one', 'TYPED'));
      v.store.edit(() => { const r = root(v.store); r.children!.detached = detachedOf(r).filter((t) => t.id !== 'note'); return true; });
      await v.stores.settled();
      const all = [...v.disk.data.keys()].filter((p) => p.endsWith('.md')).map((p) => v.disk.text(p)).join();
      assert.match(all, /TYPED/, `after ${wait}`);
    }
  }

  // The other device's .forma has words its file could not take, on a line changed here: one copy, once, and the .forma lets go of them.
  {
    const w = await world();
    w.disk.drop = Infinity;
    note(w.store, (t) => t.replace('one', 'MINE'));
    await w.stores.settled();
    w.disk.drop = 0;
    w.disk.at = clock - 1;
    w.disk.set('Life.forma', map((r) => { (detachedOf(r)[0].formaDoc as { draft?: unknown }).draft = { text: NOTE.replace('one', 'THEIRS'), base: NOTE, at: 1 }; }));
    w.disk.at = 1000;
    w.stores.changedOutside('Life.forma');
    await w.stores.settled();
    const copies = (d: Disk) => [...d.data.keys()].filter((p) => p.includes('conflict') && p.endsWith('.md'));
    assert.equal(copies(w.disk).length, 1);
    assert.doesNotMatch(JSON.stringify(onDisk(w.disk)), /THEIRS/);
    await reopened(w);
    await reopened(w);
    assert.equal(copies(w.disk).length, 1);
  }

  // Two maps lose the same line of one file at once: each has its copy.
  {
    const w = await world((d) => d.set('Other.forma', map((r) => { r.id = 'other'; })));
    const other = await w.stores.open('Other.forma');
    await w.stores.settled();
    w.disk.drop = Infinity;
    const exists = w.disk.exists.bind(w.disk);
    w.disk.exists = async (p: string) => { const r = await exists(p); await new Promise((ok) => setTimeout(ok)); return r; };
    note(w.store, (t) => t.replace('one', 'FIRST'));
    note(other, (t) => t.replace('one', 'SECOND'));
    await w.stores.settled();
    await outside(w, 'Note.md', NOTE.replace('one', 'theirs'), clock + 5000);
    const all = [...w.disk.data.keys()].filter((p) => p.includes('conflict')).map((p) => w.disk.text(p)).join();
    assert.match(all, /FIRST/);
    assert.match(all, /SECOND/);
  }

  // Whoever opens a map without showing it (quick capture) waits for what its files hold.
  {
    const w = await world((d) => d.set('Other.forma', map((r) => { r.id = 'other'; })));
    const other = await w.stores.openWhole('Other.forma');
    titled(other, 'Lab');
    w.stores.release(other);
  }

  // What is on disk is the map as its file has it, also after typing in a file changed only that (and in a file in a file).
  {
    const w = await nested();
    note(w.store, (t) => `${t}\nmore`);
    retitle(w.store, 'inside', 'inside!');
    await w.stores.settled();
    retitle(w.store, 'inside!', 'inside!!');
    retitle(w.store, 'Papers', 'Papers!');
    await w.stores.settled();
    assert.equal(canon(w.store.fileDoc().sheets), canon(readMap(w.disk.data.get('Life.forma')!).sheets));
  }

  // The map as another file would have it (a page copied, a branch moved to its own file): no words, but those its .md has not got.
  {
    const w = await world();
    let out = w.store.fileDoc();
    assert.notEqual(out, w.store.doc);
    assert.doesNotMatch(JSON.stringify(out.sheets), /three|formaDocOpen|draft/);
    titled(w.store, 'Book');
    note(w.store, (t) => t.replace('one', 'ONE'));
    out = w.store.fileDoc();
    assert.deepEqual(docOf(findTopic(out.sheets[0].rootTopic, 'note'))!.draft!.base, NOTE);
    await w.stores.settled();
    const none = await world((d) => d.set('Life.forma', map((r) => { delete r.children!.detached; })));
    assert.equal(none.store.fileDoc(), none.store.doc, 'a map that shows no .md is itself');
  }

  // At random: edits, drags, undo, other writers, failing writes, typing. At the end the files have what the map shows,
  // a map opened from them is the same, and no Node is there twice.
  let seed = 11;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  // Only dragging, between the map, a board and back, with the power going after any write: every Node is there.
  for (let round = 0; round < 12; round++) {
    const w = await world();
    retitle(w.store, 'B', 'B!');
    await w.stores.settled();
    w.disk.cuts.length = 0;
    const names = ['Papers', 'Outline', 'Topic', 'Book', 'B1'];
    for (let i = 0; i < 8; i++) {
      if (w.store.history.canUndo && rnd(4) === 0) undo(w.store);
      else move(w.store, names[rnd(names.length)], ['a', 'b', 'board', titled(w.store, 'Lab').id][rnd(4)]);
      if (rnd(3) === 0) await w.stores.settled();
      else for (let k = rnd(20); k > 0; k--) await Promise.resolve();
    }
    await w.stores.settled();
    for (const cut of w.disk.cuts) {
      const d = new Disk();
      d.data = new Map(cut);
      const after = await start(d);
      for (const name of names) titled(after.store, name);
    }
  }
  for (let round = 0; round < 60; round++) {
    const w = await (round % 3 === 2 ? nested() : world());
    const log: string[] = [];
    let n = 0;
    for (let i = 0; i < 25; i++) {
      clock += 5;
      const cards = every(at(w.store, 'board')).slice(1), pick = <T>(xs: T[]): T => xs[rnd(xs.length)];
      const what = rnd(12);
      log.push(String(what));
      if (what === 0) note(w.store, (t) => `${t}\nline ${n++}`);
      else if (what === 1) note(w.store, (t) => t.split('\n').filter((_, k) => k !== 1 + rnd(4)).join('\n'));
      else if (what === 2 && cards.length) w.store.edit(() => { pick(cards).title = `card ${n++}`; return true; });
      else if (what === 3 && cards.length) w.store.edit(() => setStatus(pick(cards), pick(['backlog', 'wip', 'done'] as const), '2026-12-05'));
      else if (what === 4 && cards.length) { const c = pick(cards); if (every(root(w.store)).filter((x) => x.title === c.title).length === 1) move(w.store, c.title!, 'a'); }
      else if (what === 5 && attached(at(w.store, 'a')).length) { const c = pick(attached(at(w.store, 'a'))); if (every(root(w.store)).filter((x) => x.title === c.title).length === 1) move(w.store, c.title!, 'board'); }
      else if (what === 6 && w.store.history.canUndo) undo(w.store);
      else if (what === 7 && w.store.history.canRedo) undo(w.store, true);
      else if (what === 8) { w.disk.at = clock; w.disk.set('Note.md', `${w.disk.text('Note.md')}theirs ${n++}\n`); w.disk.at = 1000; if (rnd(2)) w.stores.changedOutside('Note.md'); }
      else if (what === 9) { w.disk.at = clock; w.disk.set('Board.md', `- [ ] theirs ${n++}\n${w.disk.text('Board.md')}`); w.disk.at = 1000; if (rnd(2)) w.stores.changedOutside('Board.md'); }
      else if (what === 10) { w.view.typing = !w.view.typing; if (!w.view.typing) w.store.typingEnded(); }
      else if (what === 11) w.disk.drop = rnd(6);
      if (rnd(3) === 0) await w.stores.settled();
      else for (let k = rnd(12); k > 0; k--) await Promise.resolve();
    }
    w.view.typing = false;
    w.disk.drop = 0;
    clock += 60_000; // (a file that did not take a text for long is tried once a minute)
    w.store.typingEnded();
    w.stores.changedOutside('Note.md');
    w.stores.changedOutside('Board.md');
    await w.stores.settled();
    await w.stores.settled();
    const say = `round ${round}: ${log.join(' ')}`;
    for (const d of foldSheets(clone(w.store.doc.sheets))) assert.equal(w.disk.text(d.file), d.text, say);
    const ids = every(root(w.store)).map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length, `${say}: a Node twice`);
    retitle(w.store, 'B', 'B end'); // (new cards from outside get their ids into the .forma)
    await w.stores.settled();
    const again = await reopened(w);
    assert.equal(plain(again.store), plain(w.store), say);
  }
}
/**
 * Two devices each change cards of the same .md at random, and Syncthing brings what one saved to the other, the .md or the
 * .forma first, while the other has saved its own times and tags, or has not saved anything yet: each tag is on its card, or it
 * waits, or it is in a copy and that is said; no card is there twice and no status is taken for one given by hand without a word.
 */
async function twoDevices(from: number, to: number): Promise<void> {
  let calm = 0, both = 0;
  for (let round = from; round <= to; round++) {
    let seed = round * 7919;
    const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    let w = await world((d) => d.set('Board.md', '## Writing\n- [ ] a1\n- [ ] b2\n- [ ] c3\n- [ ] d4\n\n## Lab\n- [ ] e5\n- [ ] f6\n    - [ ] g7\n- [ ] h8\n'));
    const lanes = attached(at(w.store, 'board')).map((l) => l.id);
    w.store.edit(() => { attached(at(w.store, 'board')).forEach((l) => attached(l).forEach((c) => { if (rnd(2)) { c.labels = [`old${c.title}`]; } })); at(w.store, 'b1').labels = ['b']; return true; }); // (saved in any case: a base for the merge)
    await w.stores.settled();
    // (A word changed before, in the .md alone: both devices have it.)
    if (rnd(3) === 0) { retitle(w.store, 'c3', 'k9'); await w.stores.settled(); }
    if (rnd(4) === 0) w = await reopened(w);
    // (Another map shows the same file, so its text is known as soon as this one is opened.)
    const twin = rnd(4) === 0;
    if (twin) w.disk.set('Other.forma', map((x) => { x.id = 'other'; }));
    const again = async (x: World): Promise<World> => {
      if (!twin) return reopened(x);
      const y = await start(x.disk, 'Other.forma'), store = await y.stores.open('Life.forma');
      store.attach({ typing: false, settle() {}, changed() {} });
      await y.stores.settled();
      return { ...y, store };
    };
    if (twin) w = await again(w);
    const other = new Disk();
    other.take(w.disk);
    // (What was done on the phone was done before what is done here, or after.)
    clock += 200_000;
    w.disk.skew = 0;
    other.skew = rnd(2) ? 50_000 : -50_000;
    const phone = await start(other), shared = other.text('Board.md');
    const ties: string[] = [], names = new Map<string, Set<string>>(), gone = new Set<string>(), log: string[] = []; // each card's id: what it was ever called
    const cards = (s: MapStore): RawTopic[] => attached(at(s, 'board')).flatMap((l) => attached(l));
    for (const c of cards(w.store)) names.set(c.id, new Set([c.title!]));
    const tagged = new Map<string, string>(); // tag -> card
    for (const c of cards(w.store)) for (const l of (c.labels as string[] | undefined) ?? []) tagged.set(l, c.id);
    const words = rnd(2) === 0; // may the first device change the words too? Then it has not saved them yet.
    let n = 0, apart = true; // each device only tagged, reworded or ticked cards, and [touched] which
    let outer = false; // was a card reworded outside Forma?
    const touched = { p: new Set<string>(), c: new Set<string>() };
    const act = (s: MapStore, who: string, kinds: number): void => {
      if (cards(s).length === 0) return; // (its file is not there)
      const c = cards(s)[rnd(cards(s).length)], what = rnd(kinds);
      if (every(root(s)).filter((t) => t.title === c.title).length > 1) return; // (it is on the map there, and its line is still here)
      if (!names.has(c.id)) names.set(c.id, new Set([c.title!])); // (read from the text alone)
      if (what <= 2 || what === 5) touched[who as 'p' | 'c'].add(c.id); else apart = false;
      if (what <= 1) { const tag = `${who}tag${++n}`; s.edit(() => { c.labels = [...((c.labels as string[] | undefined) ?? []), tag]; return true; }); tagged.set(tag, c.id); log.push(`${who}: ${c.title} has ${tag}`); }
      else if (what === 2) { const old = [...names.get(c.id)!].filter((x) => x !== c.title && !every(root(s)).some((t) => t.title === x)), to = old.length > 0 && rnd(2) ? old[0] : `${who}new${++n}`; // (or what it was called before)
        log.push(`${who}: ${c.title} is ${to}`); names.get(c.id)!.add(to); s.edit(() => { c.title = to; return true; }); }
      else if (what === 3) { const id = `${who}${++n}`, title = `${who}card${n}`, tag = `${who}tag${n}`, lane = at(s, lanes[rnd(2)]); names.set(id, new Set([title])); tagged.set(tag, id); s.edit(() => { attached(lane).splice(rnd(attached(lane).length + 1), 0, { id, title, labels: [tag] }); return true; }); log.push(`${who}: ${title} with ${tag} in ${lane.title}`); }
      else if (what === 4) { const to = lanes[rnd(2)]; if (attached(at(s, lanes.find((l) => attached(at(s, l)).includes(c))!)).length > 1) { move(s, c.title!, to); log.push(`${who}: ${c.title} to ${to}`); } }
      else if (what === 5) { s.edit(() => { setStatus(c, (['backlog', 'wip', 'done'] as const)[rnd(3)], '2026-12-24'); return true; }); log.push(`${who}: ${c.title} is ${statusOf(c)}`); }
      else if (what === 7) { const id = `${who}${++n}`, title = `${who}card${n}`, lane = at(s, lanes[rnd(2)]); names.set(id, new Set([title])); s.edit(() => { attached(lane).splice(rnd(attached(lane).length + 1), 0, { id, title }); return true; }); log.push(`${who}: ${title} in ${lane.title}`); }
      else if (what === 8 && cards(s).length > 4) { move(s, c.title!, 'a'); log.push(`${who}: ${c.title} onto the map`); }
      else if (what === 9 && cards(s).length > 4) { const id = `${who}link${++n}`; s.edit(() => { const sheet = s.doc.sheets[0]; sheet.relationships = [...((sheet.relationships as object[] | undefined) ?? []), { id, end1Id: c.id, end2Id: 'b' }]; return true; }); ties.push(id); log.push(`${who}: ${c.title} tied to B`); }
      else if (what === 6 && cards(s).length > 4) { gone.add(c.id); for (const [tag, id] of tagged) if (id === c.id && tag.startsWith(`${who}tag`)) tagged.delete(tag); const l = attached(at(s, 'board')).find((x) => attached(x).includes(c))!; s.edit(() => { l.children!.attached = attached(l).filter((x) => x !== c); return true; }); log.push(`${who}: ${c.title} deleted`); }
    };
    // (Saved after each or at the end: the .forma may be older than the .md, which alone has the words typed after it.)
    for (let k = 1 + rnd(3), each = rnd(2); k > 0; k--) { act(phone.store, 'p', 10); if (each) await phone.stores.settled(); }
    await phone.stores.settled();
    // (A card is reworded there outside Forma: the .forma still has its old words.)
    if (rnd(3) === 0 && cards(phone.store).length > 0) {
      const c = cards(phone.store)[rnd(cards(phone.store).length)], was = c.title!, to = `pout${++n}`;
      if (every(root(phone.store)).filter((t) => t.title === was).length === 1) {
        if (!names.has(c.id)) names.set(c.id, new Set([was]));
        names.get(c.id)!.add(to);
        touched.p.add(c.id);
        await outside(phone, 'Board.md', other.text('Board.md').replace(`] ${was}\n`, `] ${to}\n`));
        log.push(`p: ${was} is ${to} outside`);
        outer = true;
      }
    }
    // (The other device gives the file another name.)
    let board = 'Board.md';
    if (rnd(4) === 0) {
      board = 'Plan.md';
      other.bring(other, 'Board.md');
      other.data.set(board, other.data.get('Board.md')!);
      other.times.set(board, other.times.get('Board.md')!);
      other.data.delete('Board.md');
      phone.stores.rename('Board.md', board);
      await phone.stores.settled();
      log.push('p: the file is Plan.md');
      if (rnd(2)) { act(phone.store, 'p', 10); await phone.stores.settled(); }
    }
    for (let k = rnd(4); k > 0; k--) act(w.store, 'c', words ? 10 : 2);
    if (!words) await w.stores.settled();
    clock += 100_000;
    other.skew = 0;
    const mine = (): boolean => log.some((l) => l.startsWith('c')), saved = !words || !mine(), first = rnd(2) ? board : 'Life.forma';
    log.push(`${first} first${saved ? '' : ', nothing saved'}`);
    // An .md that both have written: the later text is the file, the other one a conflict copy of Syncthing's own beside it.
    // (With another name for the file it is a new one here, and there before the .forma that shows it where this one has words to save.)
    if (!saved && first !== board && board !== 'Board.md') { w.disk.data.set(board, other.data.get(board)!); w.disk.times.set(board, other.times.get(board)!); }
    const typed = new Set<string>(); // the cards only one of the two texts had, when both wrote it
    const bringText = async (p: string): Promise<void> => {
      const here = w.disk.data.has('Board.md') ? w.disk.text('Board.md') : null, there = other.text(p);
      const twice = here !== null && p === 'Board.md' && here !== shared && there !== shared && here !== there;
      const copy = 'Board.sync-conflict-20261224-131300-ABCDEFG.md';
      if (!twice) { if (there !== shared) w.disk.bring(other, p); w.stores.changedOutside(p); return; } // (one that only this device wrote stays)
      const mine = w.disk.times.get(p)! >= other.times.get(p)!, late = mine ? other : w.disk;
      both++;
      for (const l of [...here.split('\n'), ...there.split('\n')].filter((x) => x.trim() !== '' && !shared.includes(x))) typed.add(l.replace(/^\s*- \[.\] /, ''));
      log.push(`both wrote the .md, ${mine ? 'this one' : 'the other'} later`);
      w.disk.data.set(copy, late.data.get(p)!);
      w.disk.times.set(copy, late.times.get(p)!);
      if (!mine) w.disk.bring(other, p);
      const events = rnd(2) ? [p, copy] : [copy, p];
      for (const x of events) { w.stores.changedOutside(x); if (rnd(2)) await w.stores.settled(); }
    };
    for (const p of [first, first === board ? 'Life.forma' : board]) {
      const dirty = p === 'Life.forma' && mine() && (saved || p !== first);
      const path = dirty ? 'Life.sync-conflict-20261224-131300-ABCDEFG.forma' : p;
      if (p === board && board !== 'Board.md' && !saved && first !== board) { w.stores.changedOutside(p); await w.stores.settled(); continue; }
      if (p === board && board !== 'Board.md') { w.disk.data.delete('Board.md'); w.stores.deleted('Board.md'); }
      if (p === board) await bringText(p);
      else {
        w.disk.data.set(path, other.data.get(p)!);
        w.disk.times.set(path, other.times.get(p)!);
        w.stores.changedOutside(path);
      }
      await w.stores.settled();
      // (Between the two files this device goes on: a tag on what it shows, or cards added, moved, reworded and deleted. None
      // dragged onto the map: one the other device deleted has lost its tags by then, with its line still here.)
      if (p === first && (saved || first === board) && rnd(2)) { act(w.store, 'c', first === board || rnd(2) ? 2 : 8); await w.stores.settled(); }
      if (p === first && saved && rnd(3) === 0) { const { told } = w; w = await again(w); w.told.unshift(...told); log.push('opened again'); if (rnd(2)) { act(w.store, 'c', 2); await w.stores.settled(); } }
    }
    clock += 60_000;
    await w.stores.settled();
    const say = `round ${round}: ${log.join('; ')}\ntold: ${w.told.join(' | ')}`;
    const copies = [...w.disk.data].filter(([p]) => p.includes('conflict')).map(([p, b]) => (p.endsWith('.forma') ? JSON.stringify(readMap(b).sheets) : dec.decode(b))).join('\n');
    if (copies === '') calm++;
    // (A .forma that the other one did not write again is no conflict copy: the test makes one all the same, which stays.)
    else if (apart && w.told.some((x) => x.match(/changed on both|Both changed/)) && ![...touched.p].some((id) => touched.c.has(id))) assert.fail(`nothing was changed on both, ${say}`);
    assert.ok(![...w.disk.data.keys()].some((p) => p.includes('sync-conflict') && p.endsWith('.md')), `a copy of the .md is left, ${say}`);
    // (Its words are in the file or in a copy, or this device took them out afterwards.)
    for (const x of typed) assert.ok(w.disk.text(board).includes(x) || copies.includes(x) || [...log, ...w.told].some((l) => l.startsWith(`c: ${x} `) || l.includes(`"${x}"`)), `${x} is in no file, ${say}`);
    // (Deleted on one device or dragged onto the map, with the line back in the .md since it is not known there that it went: that is said.)
    const back = (x: string): boolean => [...w.told, ...phone.told].some((l) => { const said = /Only one of the two still had (.*): that stays/.exec(l)?.[1]; return said !== undefined && (said.includes(`"${x}"`) || / more$/.test(said)); });
    // (The same where that is not said: this device cannot know that the other one ever had the line.)
    const stays = (x: string): boolean => log.some((l) => l.startsWith('both wrote')) && (back(x) || log.some((l) => l.endsWith(`: ${x} onto the map`) || l.endsWith(`: ${x} deleted`)));
    const check = (s: MapStore, say: string): void => {
      const now = every(root(s)), kept = JSON.stringify(at(s, 'board').formaKeep ?? {});
      for (const [tag, id] of tagged) {
        // (Deleted here in the file, which has another name there: that text never knew of it, so the line is back.)
        if (gone.has(id) && (copies !== '' || board !== 'Board.md' || !now.some((t) => names.get(id)!.has(t.title!)))) continue;
        // (Deleted on one device while both wrote the .md: where it is not known that the line went it stays, but its tags went with the card.)
        if (gone.has(id) && log.some((l) => l.startsWith('both wrote'))) continue;
        const on = now.filter((t) => ((t.labels as string[] | undefined) ?? []).includes(tag));
        // (One that waits though its card is there is a fault too, when nothing is said; but for a card reworded outside Forma while others
        // were moved: nothing tells which one it is, note/keep.ts match. Nor where both devices wrote the .md: one of the two texts goes, review 2026-12-24, 2.)
        if (on.length === 0) assert.ok(copies.includes(tag) || (kept.includes(tag) && (outer || copies !== '' || !now.some((t) => names.get(id)!.has(t.title!)))), `${tag} is lost, ${say}`);
        // (Or on a line that stood in its place when the .forma came before the .md, and that then stayed: that line is named.)
        else if (copies === '') assert.ok(on.length === 1 && names.get(id)!.has(on[0].title!) || on.length === 1 && stays(on[0].title!), `${tag} is on ${on.map((t) => t.title).join()}, ${say}`);
      }
      const map = JSON.stringify([s.doc.sheets[0].relationships ?? [], kept, copies]);
      for (const id of ties) if (gone.size === 0) assert.ok(map.includes(id), `${id} is lost, ${say}`);
      const titles = now.map((t) => t.title!).filter((x) => /\d$/.test(x));
      if (copies === '') assert.deepEqual(titles.filter((x, i) => titles.indexOf(x) !== i && !stays(x)), [], `twice, ${say}`);
      if (copies === '') assert.equal((at(s, 'board').formaTask as { manual?: string } | undefined)?.manual, undefined, `a status by hand, ${say}`);
    };
    check(w.store, say);
    // The other device gets what this one wrote: the same there.
    for (const p of rnd(2) ? [board, 'Life.forma'] : ['Life.forma', board]) {
      other.bring(w.disk, p);
      phone.stores.changedOutside(p);
      await phone.stores.settled();
    }
    clock += 60_000;
    await phone.stores.settled();
    check(phone.store, `on the other device: ${say} | ${phone.told.join(' | ')}`);
    // Words changed on one device, after the other saved its .forma or before (it comes later either way, with its own time); then the
    // other goes on: what it shows is what is there when it is opened again. (Not where one side was kept as a whole, with a copy: the
    // .forma then names a text that was never here, beside an .md with the words of both.)
    if (copies === '' && !outer && rnd(2)) {
      const from = log.length;
      act(phone.store, 'p', 3);
      await phone.stores.settled();
      clock += 1000;
      for (let k = rnd(3); k > 0; k--) { act(w.store, 'c', 2); await w.stores.settled(); }
      const late = await again(w);
      late.disk.bring(other, board);
      const next = await again(late);
      for (let k = 1 + rnd(3); k > 0; k--) { act(next.store, 'c', 10); await next.stores.settled(); }
      await next.stores.settled();
      assert.equal(plain((await again(next)).store), plain(next.store), `opened again: ${say}\nthen: ${log.slice(from).join('; ')}`);
    }
  }
  if (process.env.FROM) console.log(`${both} times both wrote the .md`);
  assert.ok(calm >= (to - from) / 3, `${calm} of ${to - from + 1} without a copy`);
}
const [first, last] = [Number(process.env.FROM ?? 1), Number(process.env.N ?? 200)];
/** Rounds that found something once. */
const again = async (): Promise<void> => { for (const x of [271, 1715, 14727, 20659]) await twoDevices(x, x); };
void (process.env.FROM ? Promise.resolve() : run().then(again)).then(() => twoDevices(first, last)).then(() => console.log('maps that show .md files ok'), (e) => { console.error(e); process.exit(1); });
