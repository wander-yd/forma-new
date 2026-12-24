// The cards that live in .md files of a map behind a door (docs/design/embedded-markdown.md, EM7): the joined read of the master
// map has them, as the map itself has them when it is opened, with the same ids each time; what is changed on it goes
// into the .md, and Undo takes it back. With the real index, stores and saving over files in memory. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from './core/files';
import { newForma, readMap, writeMap } from './forma';
import { type RawSheet, type RawTopic, attached, findTopic } from './xmind';
import { docOf } from './dockey';
import { MapStores } from './store/registry';
import { ViewHost } from './viewhost';
import { FormaIndex } from './note/linkindex';
import { DoorSheets, openFirst } from './doorsheets';
import { fileUnder, joinDoors, joinNotes } from './joined';
import { DoorWrites } from './doorwrite';
import { pinOn, statusOn, timesOn } from './cardedits';
import { addSubtask } from './board/objectcards';
import { statusOf, taskOf } from './board/model';
import { pinnedCards } from './sprint/cards';
import { addSprint, sprintsOf } from './sprint/model';
import { captureToFile, doorBranches, readDoorBranches, undoCapture } from './capture';
import { settleDocs } from './docsettle';
import { whenOf } from './when';
import { docHolders } from './store/fold';
import { unfoldDocs } from './store/unfold';

const DAY = '2026-12-24';
const enc = new TextEncoder(), dec = new TextDecoder();

/** Files in memory with the time they were written, as a vault has them. */
class Disk implements Files {
  data = new Map<string, { bytes: Uint8Array; at: number }>();
  clock = Date.parse(`${DAY}T09:00:00`);
  set(p: string, b: Uint8Array | string): void { this.data.set(p, { bytes: typeof b === 'string' ? enc.encode(b) : b, at: (this.clock += 1000) }); }
  bytes(p: string): Uint8Array { const f = this.data.get(p); if (!f) throw new Error(`no ${p}`); return f.bytes; }
  text(p: string): string { return dec.decode(this.bytes(p)); }
  async exists(p: string) { return this.data.has(p); }
  async read(p: string) { return this.text(p); }
  async write(p: string, t: string) { this.set(p, t); }
  async mkdir() {}
  async readBytes(p: string) { return this.bytes(p); }
  async writeBytes(p: string, b: Uint8Array) { this.set(p, b); }
  async modified(p: string) { return this.data.get(p)?.at ?? null; }
  async trash(p: string) { this.data.delete(p); }
  async process(p: string, change: (now: string) => string) { const now = this.text(p), next = change(now); if (next !== now) this.set(p, next); }
}

const PLAN = '---\ntags: [x]\n---\n## Writing\n- [ ] Papers\n\t- [ ] Outline\n- [/] Slides [[Notes]]\n- [x] Topic\n\n## Lab\n- [ ] Book\n';
const map = (root: RawTopic, sprint = false): Uint8Array => {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = root;
  if (sprint) addSprint(doc.sheets[0], { name: 'Week' }, DAY, 'sp1');
  return writeMap(doc, 'forma');
};
const door = (id: string, title: string, fileId: string): RawTopic => ({ id, title, formaDoor: { file: `${title}.forma`, id: fileId } });
const board = (id = 'plan', file = 'Plan.md'): RawTopic => ({ id, title: 'Plan', formaKanban: { open: true }, formaDoc: { file, view: 'board' } });

async function world(ra: RawTopic[] = [board()]) {
  const disk = new Disk();
  disk.set('Master.forma', map({ id: 'mRoot', title: 'Master', children: { attached: [{ id: 'a', title: 'A' }, door('d', 'RA', 'raRoot')] } }, true));
  disk.set('RA.forma', map({ id: 'raRoot', title: 'RA', children: { attached: [{ id: 'n', title: 'A Node' }, ...ra] } }));
  disk.set('Plan.md', PLAN);
  const waits: number[] = [], onWait: { run?: () => void } = {};
  const told: string[] = [], undos: (() => void)[] = [];
  const stores = new MapStores(disk, (_p, m) => told.push(m), { now: () => new Date(disk.clock) });
  const index = new FormaIndex({
    files: () => [...disk.data].filter(([p]) => p.endsWith('.forma')).map(([path, f]) => ({ path, mtime: f.at, size: f.bytes.length })),
    read: (p) => disk.readBytes(p),
    wait: async (ms) => { waits.push(ms); await onWait.run?.(); },
    note: { version: (p) => { const f = disk.data.get(p); return f ? `${f.at}:${f.bytes.length}` : null; }, at: (p) => disk.data.get(p)?.at ?? 0, read: (p) => disk.read(p) },
  });
  let drawn = 0;
  const laters: { ms: number; go: () => void }[] = [];
  const sheets = new DoorSheets(openFirst(index, (p) => stores.sheetNow(p)), () => { drawn++; }, (ms) => new Promise((go) => { laters.push({ ms, go }); }));
  const plain = (): { w: number; h: number; lines: string[] } => ({ w: 1, h: 1, lines: [] });
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  const master = await stores.openWhole('Master.forma');
  host.attach(master);
  const file = () => ({ path: 'Master.forma', sheet: host.doc!.sheets[0] });
  const writes = new DoorWrites({
    stores: { open: (p) => stores.openWhole(p), release: (s) => stores.release(s) }, host, day: () => DAY,
    notice: (m) => told.push(m), undoNotice: (m, undo) => { told.push(m); undos.push(undo); },
    settle: (before, after, path) => { settleDocs(before, after, path, plain, { resolve: () => null, textFor: (p) => p }); },
    wrote: (p, sheet) => sheets.wrote(p, sheet), restartUndo: () => master.restartUndo(),
  });
  await sheets.refresh(file());
  const join = () => joinDoors(file(), sheets.read);
  const all = (t: RawTopic): RawTopic[] => [t, ...attached(t).flatMap(all)];
  const w = {
    disk, waits, onWait, laters, stores, index, sheets, host, writes, told, undos, join, master,
    get drawn() { return drawn; },
    refresh: () => sheets.refresh(file()),
    /** The Node of the joined read with that title. */
    at: (title: string): RawTopic => { const found = all(join().sheet.rootTopic).filter((t) => t.title === title); assert.equal(found.length, 1, `"${title}" once, not ${found.length} times`); return found[0]; },
    /** Nobody has a map behind a door open, and all is written. */
    async quiet(): Promise<void> { await writes.idle(); await stores.settled(); assert.equal(stores.size, 1, 'only the master map is open'); },
    write: (edit: Parameters<DoorWrites['write']>[1], what = 'x') => writes.write(join, edit, what),
    async undo(): Promise<void> { undos.pop()!(); await w.quiet(); },
  };
  return w;
}

void (async () => {
  // The joined read has the lanes and cards of the .md, as its map has them once it is open: same Nodes, same ids, each read.
  {
    const w = await world();
    const j = w.join();
    assert.deepEqual(attached(w.at('Plan')).map((t) => t.title), ['Writing', 'Lab']);
    assert.deepEqual(['Papers', 'Slides [[Notes]]', 'Topic'].map((t) => statusOf(w.at(t))), ['backlog', 'wip', 'done']);
    const id = w.at('Papers').id;
    assert.equal(j.home.get(id), 'RA.forma', 'a card of the .md lives in the map that shows it');
    assert.equal(j.words.get(id), 'Plan.md', 'and its words are in the .md');
    assert.equal(j.words.get(w.at('Plan').id), undefined, 'the title of the board itself is in the map');
    assert.equal(fileUnder(j, 'plan'), 'Plan.md');
    assert.deepEqual([fileUnder(j, 'n'), fileUnder(j, id)], [null, 'Plan.md']);
    assert.equal(taskOf(w.at('Topic')).done, DAY, 'done on the day the .md was changed');
    const { sheet: fresh } = await w.index.sheetOf('RA.forma');
    const store = await w.stores.openWhole('RA.forma');
    const ids = (t: RawTopic): string[] => [t.id, ...attached(t).flatMap(ids)];
    assert.deepEqual(ids(fresh.rootTopic), ids(store.doc.sheets[0].rootTopic), 'read twice and opened: the same ids');
    assert.ok(findTopic(store.doc.sheets[0].rootTopic, id));
    w.stores.release(store);
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN, 'looking at it changes no file');
  }

  // A tick goes into the .md, the .forma of the master map stays as it is; Undo puts the .md back byte for byte, though its map was closed meanwhile.
  {
    const w = await world();
    const master = w.disk.bytes('Master.forma'), id = w.at('Papers').id;
    assert.equal(await w.write((sh) => statusOn(sh.rootTopic, [w.at('Outline').id], 'done', DAY), '"Outline" → Done'), true);
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN.replace('- [ ] Papers\n\t- [ ] Outline', '- [x] Papers\n\t- [x] Outline'));
    assert.deepEqual(w.told, ['Forma: "Outline" → Done (in RA)']);
    assert.equal(w.disk.bytes('Master.forma'), master);
    assert.equal(w.at('Papers').id, id);
    // (What the vault says of the files afterwards is what was taken at once.)
    const drawn = w.drawn;
    await w.refresh();
    assert.equal(w.at('Papers').id, id);
    assert.ok(w.drawn <= drawn + 1);
    await w.undo();
    assert.deepEqual(w.told, ['Forma: "Outline" → Done (in RA)'], 'nothing more to say');
    assert.equal(w.disk.text('Plan.md'), PLAN);
    assert.equal(statusOf(w.at('Outline')), 'backlog');
  }

  // Sprint: the card of the .md is in the box once it is pinned, and stays the same card when it is reworded outside.
  {
    const w = await world();
    const id = w.at('Papers').id;
    await w.write((sh) => pinOn(sh, [id], 'sp1'));
    await w.quiet();
    const inSprint = (): string[] => { const { sheet } = w.join(); return pinnedCards(sheet, sprintsOf(sheet)[0].id).map((c) => c.topic.id); };
    assert.deepEqual(inSprint(), [id]);
    assert.equal(w.disk.text('Plan.md'), PLAN, 'the pin is no word: it is kept in the .forma');
    w.disk.set('Plan.md', PLAN.replace('Papers', 'Three papers'));
    await w.refresh();
    assert.equal(w.at('Three papers').id, id);
    assert.deepEqual(inSprint(), [id]);
    await w.write((sh) => pinOn(sh, [id], null));
    await w.quiet();
    assert.deepEqual(inSprint(), []);
    await w.undo();
    assert.deepEqual(inSprint(), [id], 'Undo after the .md was read again');
  }

  // A time, a subtask made and taken back, a subtask deleted and brought back.
  {
    const w = await world();
    const when = { start: '2026-12-25', end: '2026-12-25' } as unknown as Parameters<typeof timesOn>[1] extends ReadonlyMap<string, infer T> ? NonNullable<T> : never;
    const id = w.at('Book').id;
    await w.write((sh) => timesOn(sh.rootTopic, new Map([[id, when]])));
    await w.quiet();
    assert.ok(whenOf(w.at('Book')), 'the day is on the card');
    await w.write((sh) => addSubtask(sh.rootTopic, id, 'Chapter 1'));
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN.replace('- [ ] Book\n', '- [ ] Book\n\t- [ ] Chapter 1\n'));
    await w.undo();
    assert.equal(w.disk.text('Plan.md'), PLAN);
    const outline = w.at('Outline').id;
    await w.write((sh) => { const p = findTopic(sh.rootTopic, w.at('Papers').id)!; delete p.children; });
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN.replace('\t- [ ] Outline\n', ''));
    await w.undo();
    assert.equal(w.disk.text('Plan.md'), PLAN, 'the line is back where it was');
    assert.equal(w.at('Outline').id, outline);
  }

  // Undo does not run over what was changed since in the .md.
  {
    const w = await world();
    const id = w.at('Papers').id;
    await w.write((sh) => statusOn(sh.rootTopic, [id], 'wip', DAY));
    await w.quiet();
    const now = w.disk.text('Plan.md').replace('Papers', 'Papers, changed').replace('- [ ] Book', '- [x] Book');
    w.disk.set('Plan.md', now);
    await w.undo();
    assert.match(w.told.pop()!, /changed since; nothing was undone there/);
    assert.equal(w.disk.text('Plan.md'), now);
  }

  // Changed outside after it was read: refused, and the next try is made on what is there now.
  {
    const w = await world();
    const id = w.at('Papers').id;
    w.disk.set('Plan.md', PLAN.replace('- [ ] Papers\n\t- [ ] Outline\n', ''));
    assert.equal(await w.write((sh) => addSubtask(sh.rootTopic, id, 'x')), false);
    assert.match(w.told.pop()!, /changed since it was read; nothing was changed. Try again/);
    assert.deepEqual(attached(w.at('Writing')).map((t) => t.title), ['Slides [[Notes]]', 'Topic']);
    await w.write((sh) => statusOn(sh.rootTopic, [w.at('Slides [[Notes]]').id], 'done', DAY));
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN.replace('- [ ] Papers\n\t- [ ] Outline\n', '').replace('[/]', '[x]'));
  }

  // The .md changed: read again, though the .forma did not. It went: said, and back when it is back.
  {
    const w = await world();
    const drawn = w.drawn;
    await w.refresh();
    assert.equal(w.drawn, drawn, 'nothing changed: nothing is read');
    w.disk.set('Plan.md', `${PLAN}- [ ] Paint\n`);
    await w.refresh();
    assert.equal(w.drawn, drawn + 1);
    assert.equal(statusOf(w.at('Paint')), 'backlog');
    const id = w.at('Papers').id;
    w.disk.data.delete('Plan.md');
    await w.refresh();
    assert.deepEqual(joinNotes(w.join()), ['Plan.md cannot be read: the cards in it are not shown.']);
    assert.deepEqual(attached(w.at('Plan')), []);
    w.disk.set('Plan.md', PLAN);
    await w.refresh();
    assert.deepEqual(joinNotes(w.join()), []);
    assert.equal(w.at('Papers').id, id);
  }

  // One .md that cannot be read just now (held by another program): the others are shown, and it is tried again though no file changed.
  {
    const w = await world([board(), board('other', 'Other.md')]);
    w.disk.set('Other.md', '- [ ] Another card\n');
    w.disk.set('Plan.md', PLAN.replace('Papers', 'More papers'));
    const read = w.disk.read.bind(w.disk);
    let held = true;
    w.disk.read = async (p) => { if (held && p === 'Plan.md') throw new Error('busy'); return read(p); };
    w.onWait.run = () => { assert.equal(statusOf(w.at('Papers')), 'backlog', 'while it is tried again the box shows what it had'); };
    await w.refresh();
    assert.deepEqual(w.waits, [300, 1000, 2000]);
    assert.equal(statusOf(w.at('Another card')), 'backlog');
    assert.deepEqual(joinNotes(w.join()), ['Plan.md cannot be read: the cards in it are not shown.']);
    assert.ok((await w.index.places('RA.forma'))!.some((p) => p.title === 'Another card'));
    const drawn = w.drawn;
    await w.refresh();
    assert.equal(w.drawn, drawn, 'still held: nothing new to draw');
    assert.equal(w.waits.length, 3, 'and it is not waited for again');
    held = false;
    await w.refresh();
    assert.equal(statusOf(w.at('More papers')), 'backlog');
    assert.deepEqual(joinNotes(w.join()), []);
    assert.ok((await w.index.places('RA.forma'))!.some((p) => p.title === 'More papers'), 'links and search too');
    // Held for a moment only: the box never loses the cards.
    w.disk.set('Plan.md', PLAN.replace('Papers', 'Even more papers'));
    held = true;
    w.onWait.run = () => { held = false; };
    await w.refresh();
    assert.equal(w.waits.length, 4);
    assert.equal(statusOf(w.at('Even more papers')), 'backlog');
  }

  // Held while a card of it is ticked: nothing is changed, the box keeps its cards, and the next try works.
  {
    const w = await world();
    const read = w.disk.read.bind(w.disk), id = w.at('Papers').id;
    w.disk.read = async (p) => { if (p === 'Plan.md') throw new Error('busy'); return read(p); };
    const tick = (): Promise<boolean> => w.write((sh) => statusOn(sh.rootTopic, [id], 'wip', DAY));
    assert.equal(await tick(), false);
    assert.match(w.told.pop()!, /RA cannot be read whole just now; nothing was changed/);
    assert.equal(w.at('Papers').id, id);
    w.disk.read = read;
    await w.quiet();
    assert.equal(await tick(), true, w.told.join('; '));
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN.replace('- [ ] Papers', '- [/] Papers'));
  }

  // Held while Undo is pressed: said, and Undo is offered again.
  {
    const w = await world();
    const read = w.disk.read.bind(w.disk);
    await w.write((sh) => statusOn(sh.rootTopic, [w.at('Book').id], 'done', DAY));
    await w.quiet();
    w.disk.read = async (p) => { if (p === 'Plan.md') throw new Error('busy'); return read(p); };
    await w.undo();
    assert.match(w.told.pop()!, /RA cannot be read whole just now; nothing was undone there/);
    w.disk.read = read;
    await w.undo();
    assert.equal(w.disk.text('Plan.md'), PLAN);
  }

  // A card ticked while its map is being read again (one of its files is slow): the tick stands.
  {
    const w = await world([board(), board('other', 'Other.md')]);
    w.disk.set('Other.md', '- [ ] Another card\n');
    await w.refresh();
    const read = w.disk.read.bind(w.disk), id = w.at('Book').id;
    let go = (): void => {}, slow = true;
    const held = new Promise<void>((r) => { go = r; });
    w.disk.set('Other.md', '- [ ] Another card, changed\n');
    w.disk.read = async (p) => { const text = await read(p); if (slow && p === 'Other.md') { slow = false; await held; } return text; };
    const reading = w.refresh();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(await w.write((sh) => statusOn(sh.rootTopic, [id], 'wip', DAY)), true, w.told.join('; '));
    assert.equal(statusOf(w.at('Book')), 'wip');
    go();
    await reading;
    assert.equal(statusOf(w.at('Book')), 'wip', 'not put back by the older read');
    assert.equal(statusOf(w.at('Another card, changed')), 'backlog');
    await w.quiet();
  }

  // Waiting for a held file, the master map gets another door: the wait ends with the map as it is then.
  {
    const w = await world();
    const read = w.disk.read.bind(w.disk);
    w.disk.set('Plan.md', `${PLAN}- [ ] More\n`);
    w.disk.read = async (p) => { if (p === 'Plan.md') throw new Error('busy'); return read(p); };
    const old = { path: 'Master.forma', sheet: JSON.parse(JSON.stringify(w.host.doc!.sheets[0])) as RawSheet };
    await w.sheets.refresh(old);
    w.disk.set('New.forma', map({ id: 'newRoot', title: 'New', children: { attached: [{ id: 'x', title: 'X' }] } }));
    w.host.change(() => { attached(w.host.doc!.sheets[0].rootTopic).push(door('nd', 'New', 'newRoot')); return ''; }, false, true);
    await w.refresh();
    assert.ok(w.at('X'));
    w.laters.shift()!.go();
    await new Promise((r) => setTimeout(r, 5));
    assert.ok(w.at('X'), 'the new door is not forgotten');
    await w.quiet();
  }

  // Two are held and one comes back: its cards are drawn though the other is still away.
  {
    const w = await world([board(), board('other', 'Other.md')]);
    const read = w.disk.read.bind(w.disk), held = new Set(['Plan.md', 'Other.md']);
    w.disk.set('Other.md', '- [ ] Another card\n');
    w.disk.set('Plan.md', PLAN);
    w.disk.read = async (p) => { if (held.has(p)) throw new Error('busy'); return read(p); };
    await w.refresh();
    const drawn = w.drawn;
    held.delete('Plan.md');
    // (Nothing tells that a file is free again: it is looked at by itself after a while.)
    const again = async (): Promise<number> => { const x = w.laters.shift()!; x.go(); await new Promise((r) => setTimeout(r, 0)); await w.refresh(); return x.ms; };
    assert.equal(await again(), 5000);
    assert.equal(w.drawn, drawn + 1);
    assert.equal(statusOf(w.at('Papers')), 'backlog');
    assert.deepEqual(joinNotes(w.join()), ['Other.md cannot be read: the cards in it are not shown.']);
    held.clear();
    assert.equal(await again(), 15000);
    assert.deepEqual(joinNotes(w.join()), []);
    assert.equal(w.laters.length, 0, 'all read: no more waiting');
  }

  // A draft in the .forma and an .md that cannot be read: said, the older words are not shown for the file's.
  {
    const w = await world([{ ...board(), formaDoc: { file: 'Plan.md', view: 'board', draft: { text: PLAN, base: PLAN, at: 1 } } }]);
    const read = w.disk.read.bind(w.disk);
    w.disk.set('Plan.md', `${PLAN}- [ ] Added\n`);
    w.disk.read = async (p) => { if (p === 'Plan.md') throw new Error('busy'); return read(p); };
    await w.refresh();
    assert.deepEqual(joinNotes(w.join()), ['Plan.md cannot be read: the cards in it are not shown.']);
    w.disk.read = read;
    await w.refresh();
    assert.equal(statusOf(w.at('Added')), 'backlog');
  }

  // The map is open in a tab, and a line it has no record of is reworded in Obsidian: the box has the tab's Node, so the first tick works.
  {
    const w = await world();
    const tab = await w.stores.openWhole('RA.forma'), id = w.at('Papers').id;
    w.disk.set('Plan.md', PLAN.replace('Papers', 'Three papers'));
    await w.refresh();
    assert.equal(w.at('Three papers').id, id);
    assert.ok(findTopic(tab.doc.sheets[0].rootTopic, id));
    assert.equal(await w.write((sh) => statusOn(sh.rootTopic, [id], 'wip', DAY)), true, w.told.join('; '));
    await tab.idle();
    assert.equal(w.disk.text('Plan.md'), PLAN.replace('[ ] Papers', '[/] Three papers'));
    w.stores.release(tab);
    await w.quiet();
  }

  // An .md that no Nodes can be made of takes nothing else of its map with it, and leaves its own Node as it was.
  {
    const bad = board(), was = JSON.stringify(bad);
    const sheet = { id: 's', title: 's', rootTopic: { id: 'r', title: 'r', children: { attached: [bad, board('other', 'Other.md')] } } } as unknown as RawSheet;
    await unfoldDocs([sheet], async (f) => ({ at: 0, text: f === 'Plan.md' ? (7 as unknown as string) : '- [ ] Another card\n' }));
    assert.equal(JSON.stringify(bad), was);
    assert.deepEqual(attached(attached(sheet.rootTopic)[1]).map((t) => t.title), ['Another card']);
  }

  // Two Nodes that name one .md (two devices): it is shown by the first, and not said to be missing.
  {
    const w = await world([board(), board('twice')]);
    assert.equal(statusOf(w.at('Papers')), 'backlog');
    assert.deepEqual(joinNotes(w.join()), []);
  }

  // The map is open in a tab that has not taken a newer .md yet: a tick on a new line goes in at once, and nothing goes back to the older text.
  {
    const w = await world();
    const tab = await w.stores.openWhole('RA.forma');
    w.disk.set('Plan.md', `${PLAN}- [ ] New line\n`);
    await w.refresh();
    assert.equal(await w.write((sh) => statusOn(sh.rootTopic, [w.at('New line').id], 'done', DAY)), true, w.told.join('; '));
    await tab.idle();
    assert.equal(w.disk.text('Plan.md'), `${PLAN}- [x] New line\n`);
    assert.equal(statusOf(w.at('New line')), 'done');
    w.stores.release(tab);
    await w.quiet();
  }

  // Equal lines, and a line equal to a Node that was moved out of the board: each its own id.
  {
    const w = await world();
    w.disk.set('Plan.md', '- [ ] Same\n- [ ] Same\n\t- [ ] Same\n- [ ] Papers\n');
    await w.refresh();
    const ids: string[] = [];
    const walk = (t: RawTopic): void => { ids.push(t.id); attached(t).forEach(walk); };
    walk(w.join().sheet.rootTopic);
    assert.equal(new Set(ids).size, ids.length);
    const id = w.at('Papers').id;
    await w.write((sh) => { const all = findTopic(sh.rootTopic, 'plan')!, to = findTopic(sh.rootTopic, 'n')!; const t = all.children!.attached!.pop()!; to.children = { attached: [t] }; });
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), '- [ ] Same\n- [ ] Same\n\t- [ ] Same\n');
    assert.deepEqual(attached(w.at('A Node')).map((t) => t.id), [id], 'the card went from the .md into the map, as the same Node');
    w.disk.set('Plan.md', '- [ ] Papers\n');
    await w.refresh();
    assert.equal(attached(w.at('Plan')).length, 1);
    assert.notEqual(attached(w.at('Plan'))[0].id, id);
  }

  // A door on a line of an .md, an .md in an .md, a door in there: all followed.
  {
    const w = await world();
    const store = await w.stores.openWhole('RA.forma');
    store.edit((doc) => {
      const all = (t: RawTopic): RawTopic[] => [t, ...attached(t).flatMap(all)];
      const find = (title: string): RawTopic => all(doc.sheets[0].rootTopic).find((t) => t.title === title)!;
      find('Book').formaDoor = { file: 'Deep.forma', id: 'deepRoot' };
      return true;
    });
    await store.idle();
    w.stores.release(store);
    w.disk.set('Deep.forma', map({ id: 'deepRoot', title: 'Deep', children: { attached: [board('inner', 'Inner.md')] } }));
    w.disk.set('Inner.md', '- [ ] Deep card\n');
    await w.refresh();
    const j = w.join();
    assert.deepEqual(j.files, ['Master.forma', 'RA.forma', 'Deep.forma']);
    const id = w.at('Deep card').id;
    assert.deepEqual([j.home.get(id), j.words.get(id)], ['Deep.forma', 'Inner.md']);
    assert.equal(j.words.get('inner'), undefined, 'the board of the second file is in no .md');
    await w.index.readAll();
    assert.deepEqual(w.index.doorsToNow('Deep.forma', 'deepRoot').map((s) => s.path), ['RA.forma'], 'the way back up knows the door in the .md');
    await w.write((sh) => statusOn(sh.rootTopic, [id], 'done', DAY));
    await w.quiet();
    assert.equal(w.disk.text('Inner.md'), '- [x] Deep card\n');
    assert.equal(w.disk.text('Plan.md'), PLAN);
  }

  // A text that the .md could not take yet (the .forma has it): that is what is read, as when the map is opened.
  {
    const w = await world([{ ...board(), formaDoc: { file: 'Plan.md', view: 'board', draft: { text: PLAN.replace('Papers', 'My papers'), base: PLAN, at: 1 } } }]);
    assert.equal(statusOf(w.at('My papers')), 'backlog');
    w.disk.set('Plan.md', PLAN.replace('Book', 'Books'));
    await w.refresh();
    const id = w.at('My papers').id;
    assert.ok(w.at('Books'), 'and what changed in the .md meanwhile');
    await w.write((sh) => statusOn(sh.rootTopic, [id], 'wip', DAY));
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN.replace('Book', 'Books').replace('[ ] Papers', '[/] My papers'));
  }

  // Quick capture under a card of an .md: offered with its path, written into the .md; a link in it names the map; Undo.
  {
    const w = await world();
    const items = await readDoorBranches(w.stores, 'Master.forma', w.index);
    const lab = items.find((i) => i.path === 'Master › RA › Plan › Lab');
    assert.ok(lab, items.map((i) => i.path).join(', '));
    assert.equal(lab.file, 'RA.forma');
    assert.deepEqual(doorBranches({ path: 'Master.forma', sheet: w.host.doc!.sheets[0] }, w.sheets.read), items);
    const c = await captureToFile(w.stores, 'RA.forma', 'See [[#^n|A Node]]\nmore', lab.id, true, ['idea']);
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), `${PLAN}- [ ] See [[RA.forma#^n|A Node]]\n\tmore\n`);
    assert.equal(await undoCapture(w.stores, 'RA.forma', c!), true);
    await w.quiet();
    assert.equal(w.disk.text('Plan.md'), PLAN);
  }

  // The same words with a record: what the .forma keeps for a line that is new in the .md is written with the next change, so a later rewording keeps the Node.
  {
    const w = await world();
    const id = w.at('Papers').id;
    await w.write((sh) => statusOn(sh.rootTopic, [w.at('Book').id], 'done', DAY));
    await w.quiet();
    const kept = docHolders(readMap(w.disk.bytes('RA.forma')).sheets)[0].holder;
    assert.equal(docOf(kept)?.file, 'Plan.md');
    assert.ok(JSON.stringify(kept).includes(id), 'the .forma knows the line by its id now');
    w.disk.set('Plan.md', w.disk.text('Plan.md').replace('Papers', 'Something else'));
    await w.refresh();
    assert.equal(w.at('Something else').id, id);
  }

  // Random files, changed outside and from the joined read: what is read is always what the map has once it is open, and Undo gives the file back.
  const N = Number(process.env.N ?? 60);
  for (let seed = 1; seed <= N; seed++) {
    let r = seed * 7919;
    const rnd = (n: number): number => { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; return (r >>> 8) % n; };
    const pick = <T>(list: readonly T[]): T => list[rnd(list.length)];
    const words = ['Papers', 'Book', 'Book', 'Slides', 'a **b** c', '[[Notes]]', '1', 'x'];
    const line = (): string => pick([() => `## ${pick(words)}`, () => `- [${pick([' ', '/', 'x'])}] ${pick(words)}`, () => `\t- [ ] ${pick(words)}`, () => `- ${pick(words)}`, () => `\t- ${pick(words)}`, () => `1. ${pick(words)}`, () => '', () => pick(words), () => `  ${pick(words)}`, () => '\t\t- [x] deep'])();
    const text = (): string => Array.from({ length: rnd(9) }, line).join('\n') + pick(['', '\n']);
    const w = await world([{ id: 'plan', title: 'Plan', ...(rnd(2) ? { formaKanban: { open: true }, formaDoc: { file: 'Plan.md', view: 'board' } } : { formaDoc: { file: 'Plan.md', view: 'branch' } }) }]);
    const log: string[] = [];
    try {
      for (let step = 0; step < 6; step++) {
        const shape = (t: RawTopic): unknown => [t.id, t.title, taskOf(t), t.notes ?? null, attached(t).map(shape)];
        const plan = (sheet: RawSheet): RawTopic => findTopic(sheet.rootTopic, 'plan')!;
        const before = w.disk.text('Plan.md'), was = plan(w.join().sheet);
        if (rnd(3) === 0) {
          const lines = before.split('\n');
          lines.splice(rnd(lines.length + 1), rnd(3), ...Array.from({ length: rnd(3) }, line));
          const next = rnd(4) === 0 ? text() : lines.join('\n');
          log.push(`outside ${JSON.stringify(next)}`);
          w.disk.set('Plan.md', next);
          await w.refresh();
        } else {
          const nodes = [...w.join().words.keys()].filter((id) => findTopic(w.join().sheet.rootTopic, id));
          const id = nodes.length ? pick(nodes) : 'plan';
          const todo = rnd(4);
          log.push(`${['status', 'add', 'delete', 'pin'][todo]} ${id}`);
          const done = await w.write((sh) => {
            if (todo === 0) return statusOn(sh.rootTopic, [id], pick(['backlog', 'wip', 'done'] as const), DAY);
            if (todo === 1) return addSubtask(sh.rootTopic, id, 'New');
            if (todo === 3) return pinOn(sh, [id], 'sp1');
            const up = (t: RawTopic): boolean => attached(t).some((k, i) => (k.id === id && id !== 'plan' ? (t.children!.attached!.splice(i, 1), true) : up(k)));
            return up(sh.rootTopic);
          });
          await w.quiet();
          if (done && rnd(2)) {
            log.push('undo');
            const told = w.told.length;
            await w.undo();
            assert.deepEqual(w.told.slice(told).filter((m) => m.startsWith('Forma: ')), [], 'Undo was not refused');
            // (Lines that Forma would write another way may come back as it writes them: the same Nodes.
            // A blank line in front of what was the first line for a moment is gone; a line that got a box for its status keeps an empty one.)
            const lines = (text: string): string => text.split('\n').filter((l) => l.trim() !== '').join('\n').replace(/^(\s*(?:-|\d+\.) )\[ \] /gm, '$1');
            if (!log.some((l) => l.startsWith('outside'))) assert.equal(lines(w.disk.text('Plan.md')), lines(before), 'Undo gave the file back');
            assert.deepEqual(shape(plan(w.join().sheet)), shape(was), 'Undo gave the Nodes back');
          }
        }
        const seen = w.join().sheet, store = await w.stores.openWhole('RA.forma');
        const [there, here] = [plan(store.doc.sheets[0]), plan(seen)];
        w.stores.release(store);
        assert.deepEqual(shape(here), shape(there), 'what is read is what the map has');
        await w.quiet();
      }
    } catch (e) { console.error(`seed ${seed}: ${log.join(' | ')}`); throw e; }
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
