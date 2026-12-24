// Undo and save, the old way against the code as it is now (docs/design/undo-save-shared.md, section 8, second layer).
//
// Two worlds get the same map and the same random edits, made with the real editing functions: world "old" keeps its
// undo steps and tells what changed the way Forma did before I7 (the whole map as JSON text before and after every
// edit: today's ViewHost.apply, MapStore and History, copied below and never changed again); world "now" is the real
// ViewHost and MapStore. After every step the two must agree on the map's text, the selection of every view, what can be
// undone and redone, the revision, what was drawn and what was handed to the saver. While the real code still works the
// old way (I7a) this proves the copy is faithful; from I7b on it proves the new way gives what the old one gave.
//
// The third layer (I7c): the save is handed the map's frozen snapshot and makes its text after the frame. In one run
// both worlds also save through a real FileSaver into a file kept in memory, the old world the way before I7c (the
// text made in the edit), with every frame held back to the end of the run, so each save waits while hundreds of later
// edits change the map. Every write of the new way must hold, byte for byte, what the old way's holds.
import assert from 'node:assert/strict';
import { type PendingNote, ViewHost, type ViewEffects } from '../viewhost';
import { FileSaver } from './filesaver';
import { sameBytes } from './mapcopy';
import { MapStore, OUTSIDE, type StoreView } from './mapstore';
import type { FrameGate, Saver } from './saver';
import type { Files } from '../core/files';
import { readMap } from '../forma';
import { unzipSync } from 'fflate';
import { type RawSheet, type RawTopic, type XmindDoc, MANY_IDS, attached, detachedOf, findTopic, indexTopics } from '../xmind';
import { preserveFloatingPositions } from '../layout';
import { foldedIds, isNoteAt, setNoteText, textToNote } from '../note';
import { settleTasks, today } from '../board/model';
import { addChild, addSibling, moveTopics, toggleFold } from '../edit';
import { addNoteAt, removeNote } from '../newnote';
import { type MapCapture, capture, uncapture } from '../capture';
import { closeBoard, openBoard } from '../board/display';
import { moveToBranch } from '../branchpick';
import { topLevel } from '../selection';
import { type SnapshotTools, fuse } from './livesnap';
import { share, thaw } from './snapshot';

// ---------------------------------------------------------------- the old way, kept as the standard
// Copied from src/edit.ts (History, without the idle packing, which never changed a result), src/store/mapstore.ts
// (MapStore) and src/viewhost.ts (apply, commitNewNote, step) as they were on 2026-12-17. Do not "fix" this part: it is
// what the new code is measured against. (Since I7b change() says whether the map changed and the real commitNewNote
// takes a snapshot, so the copy's change() returns that too and its commitNewNote is named commitOldNote: no logic changed.)

interface OldStep { json: string; selected: string | null }

class OldHistory {
  static readonly LIMIT = 100;
  private undoSteps: OldStep[] = [];
  private redoSteps: OldStep[] = [];

  get canUndo(): boolean { return this.undoSteps.length > 0; }
  get canRedo(): boolean { return this.redoSteps.length > 0; }
  get undoCount(): number { return this.undoSteps.length; }

  record(sheets: RawSheet[], selected: string | null): void {
    this.undoSteps.push({ json: JSON.stringify(sheets), selected });
    if (this.undoSteps.length > OldHistory.LIMIT) this.undoSteps.shift();
    this.redoSteps = [];
  }

  undo(current: RawSheet[], selected: string | null): { sheets: RawSheet[]; selected: string | null } | null {
    return this.swap(this.undoSteps, this.redoSteps, current, selected);
  }

  redo(current: RawSheet[], selected: string | null): { sheets: RawSheet[]; selected: string | null } | null {
    return this.swap(this.redoSteps, this.undoSteps, current, selected);
  }

  clear(): void {
    this.undoSteps = [];
    this.redoSteps = [];
  }

  /** The step now holds what was on screen; what it held is returned. */
  private swap(from: OldStep[], to: OldStep[], current: RawSheet[], selected: string | null): { sheets: RawSheet[]; selected: string | null } | null {
    const step = from.pop();
    if (step === undefined) return null;
    to.push(step);
    const out = { sheets: JSON.parse(step.json) as RawSheet[], selected: step.selected };
    step.json = JSON.stringify(current);
    step.selected = selected;
    return out;
  }
}

class OldStore {
  readonly history = new OldHistory();
  private readonly views = new Set<StoreView>();
  private settling = false;
  revision = 0;

  constructor(public doc: XmindDoc, private readonly save: (doc: XmindDoc) => void) {}

  reload(next: XmindDoc): boolean {
    this.doc.sheets = next.sheets;
    this.doc.entries = next.entries;
    this.revision++;
    const had = this.history.canUndo || this.history.canRedo;
    this.history.clear();
    for (const v of [...this.views]) v.changed();
    return had;
  }

  attach(view: StoreView): void { this.views.add(view); }

  settle(from: StoreView | null): void {
    if (this.settling) return;
    this.settling = true;
    try {
      for (const v of [...this.views]) if (v !== from) v.settle();
    } finally {
      this.settling = false;
    }
  }

  record(sheets: RawSheet[], selected: string | null): void {
    this.revision++;
    this.history.record(sheets, selected);
  }

  changed(from: StoreView | null): void {
    this.revision++;
    for (const v of [...this.views]) if (v !== from) v.changed();
    this.save(this.doc);
  }

  step(redo: boolean, selected: string | null): { selected: string | null } | undefined {
    const r = redo ? this.history.redo(this.doc.sheets, selected) : this.history.undo(this.doc.sheets, selected);
    if (!r) return undefined;
    this.doc.sheets = r.sheets;
    this.revision++;
    return { selected: r.selected };
  }

  edit(edit: (doc: XmindDoc) => boolean): boolean {
    this.settle(null);
    const before = JSON.stringify(this.doc.sheets);
    if (!edit(this.doc) || JSON.stringify(this.doc.sheets) === before) return false;
    this.record(JSON.parse(before) as RawSheet[], OUTSIDE);
    this.changed(null);
    return true;
  }
}

/** A view of the old world: every menu and command of the real ViewHost, with the old bookkeeping under them. */
class OldHost extends ViewHost {
  private old: OldStore | null = null;

  constructor(private readonly fx: ViewEffects) { super(fx); }

  join(store: OldStore): void {
    this.old = store;
    this.selected = null;
    store.attach(this);
  }

  override get doc(): XmindDoc | null { return this.old?.doc ?? null; }
  override get revision(): number { return this.old?.revision ?? 0; }
  override get canUndo(): boolean { return !!this.old?.history.canUndo; }
  override get canRedo(): boolean { return !!this.old?.history.canRedo; }

  override change(edit: () => string | null, editAfter = false, keepSelection = false, settle = true): boolean {
    if (!this.doc || !this.old) return false;
    this.fx.cancelReveal();
    this.bus.emit('change');
    this.old.settle(this);
    const before = JSON.stringify(this.doc.sheets);
    const selectedBefore = this.selected;
    const idsBefore = this.selectedIds;
    const next = edit();
    if (next === null || JSON.stringify(this.doc.sheets) === before) return false;
    const previous = JSON.parse(before) as RawSheet[];
    preserveFloatingPositions(previous[0].rootTopic, this.doc.sheets[0].rootTopic, this.fx.plainNote);
    const root = this.doc.sheets[0].rootTopic;
    const opened = foldedIds(previous[0].rootTopic);
    const wasNote = (id: string): boolean => isNoteAt(previous[0].rootTopic, id);
    if (settle) settleTasks(previous[0].rootTopic, root, today(), (id) => isNoteAt(root, id) || opened.has(id) || wasNote(id));
    this.old.record(previous, selectedBefore);
    if (keepSelection) {
      const after = this.doc.sheets[0].rootTopic;
      const index = idsBefore.length > MANY_IDS ? indexTopics(after) : undefined;
      this.selectedIds = idsBefore.filter((id) => (index ? index.topics.has(id) : findTopic(after, id)));
    }
    else this.selected = next;
    this.fx.render();
    this.old.changed(this);
    if (editAfter) this.fx.edit(next);
    return true;
  }

  commitOldNote(pending: { id: string; before: string; selected: string | null }): void {
    if (!this.old) return;
    this.old.record(JSON.parse(pending.before) as RawSheet[], pending.selected);
    this.selected = pending.id;
    this.fx.render();
    this.old.changed(this);
  }

  override undo(): void { this.oldStep(false); }
  override redo(): void { this.oldStep(true); }

  private oldStep(redo: boolean): void {
    this.finishEditing?.(true);
    if (!this.old) return;
    this.old.settle(this);
    const r = this.old.step(redo, this.selected);
    if (!r) return;
    this.fx.cancelReveal();
    if (r.selected === OUTSIDE) {
      const now = this.doc!.sheets[0].rootTopic;
      const index = this.selectedIds.length > MANY_IDS ? indexTopics(now) : undefined;
      this.selectedIds = this.selectedIds.filter((id) => (index ? index.topics.has(id) : findTopic(now, id)));
    }
    else this.selected = r.selected;
    this.fx.render();
    this.old.changed(this);
  }
}

/** A note made by a double tap that nothing was typed in yet (src/space/editing.ts newNoteAt, as on 2026-12-17). */
interface OldPending { id: string; before: string; selected: string | null; selectedIds: string[] }

function oldBeginNote(host: ViewHost, fx: ViewEffects, corner: { x: number; y: number }): OldPending | null {
  if (!host.doc) return null;
  host.finishEditing?.(true);
  fx.cancelReveal();
  host.bus.emit('change');
  const before = JSON.stringify(host.doc.sheets);
  const id = addNoteAt(host.doc.sheets[0], corner, fx.plainNote('', undefined));
  const pending = { id, before, selected: host.selected, selectedIds: [...host.selectedIds] };
  host.selected = id;
  fx.render();
  return pending;
}

function oldCommitNote(host: OldHost, fx: ViewEffects, pending: OldPending, text: string, corner: { x: number; y: number }): void {
  const t = findTopic(host.doc!.sheets[0].rootTopic, pending.id);
  if (!t) { fx.render(); return; }
  setNoteText(t, text);
  t.position = { x: corner.x + 20, y: corner.y + 10 };
  host.commitOldNote(pending);
}

function oldDropNote(host: ViewHost, fx: ViewEffects, pending: OldPending): void {
  if (!host.doc) return;
  removeNote(host.doc.sheets[0], pending.id);
  host.selectedIds = pending.selectedIds;
  fx.render();
}

// ---------------------------------------------------------------- the two worlds

/** What the test drives and compares: one open file with two views of it. */
interface World {
  readonly name: string;
  readonly doc: XmindDoc;
  readonly hosts: ViewHost[];
  /** What the views were asked to do (draw, open an editor, show a notice), in order. */
  readonly log: string[];
  /** The text of the sheets every time the saver was handed the document, in order. */
  readonly saves: string[];
  readonly revision: number;
  readonly undoCount: number;
  /** An edit made outside any view (quick capture and its Undo: MapStore.edit). */
  outside(edit: (doc: XmindDoc) => boolean): boolean;
  /** A newer file from another device replaced the document (MapStore.reload). */
  reload(next: XmindDoc): boolean;
  /** A double tap on empty space in view [v]: an empty note, in no undo step yet. Then it is typed in, or dropped. */
  beginNote(v: number, corner: { x: number; y: number }): unknown;
  commitNote(v: number, pending: unknown, text: string, corner: { x: number; y: number }): void;
  dropNote(v: number, pending: unknown): void;
  /** Captures of this world that can still be taken back. */
  readonly captures: MapCapture[];
}

const effects = (log: string[], tag: string): ViewEffects => ({
  cancelReveal: () => { log.push(`${tag} cancel`); },
  render: (only) => { log.push(`${tag} render${only ? ' selection' : ''}`); },
  edit: (id) => { log.push(`${tag} edit ${id}`); },
  insertInEditor: () => true,
  plainNote: (text) => ({ w: 60 + (text.length % 7) * 10, h: text.split('\n').length * 20, lines: text.split('\n') }),
  notice: (message) => { log.push(`${tag} notice ${message}`); },
});

// A real FileSaver writing into memory, with its frames held back until the run is over.

class HeldFrame implements FrameGate {
  private waiting: Array<() => void> = [];
  next(): Promise<void> { return new Promise((resolve) => this.waiting.push(resolve)); }
  release(): void { for (const w of this.waiting.splice(0)) w(); }
}

class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  /** Every write, in order. */
  log: Uint8Array[] = [];
  async exists(p: string) { return this.data.has(p); }
  async read(): Promise<string> { throw new Error('no text'); }
  async write(): Promise<void> { throw new Error('no text'); }
  async mkdir(): Promise<void> {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error(`${p} not found`); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.log.push(b); this.data.set(p, b); }
  async modified() { return null; }
}

interface Disk { files: MemFiles; saver: FileSaver; /** The text of the sheets at each save, in order. */ texts: string[] }

function disk(): Disk {
  const files = new MemFiles();
  let id = 0;
  const saver = new FileSaver(files, 'Map.forma', { tell: (_p, m) => { throw new Error(m); }, now: () => new Date(2026, 11, 17, 12, 0), newId: () => `save-${++id}`, frame: new HeldFrame() });
  return { files, saver, texts: [] };
}

function oldWorld(doc: XmindDoc, onDisk?: Disk): World {
  const log: string[] = [], saves: string[] = [];
  const store = new OldStore(doc, (d) => {
    saves.push(JSON.stringify(d.sheets));
    // The way before I7c: no snapshot is handed in, so the saver makes the map's text at once, in the edit.
    if (onDisk) { onDisk.texts.push(saves[saves.length - 1]); onDisk.saver.save(d); }
  });
  const fx = [effects(log, 'view 0'), effects(log, 'view 1')];
  const hosts = fx.map((f) => { const h = new OldHost(f); h.join(store); return h; });
  return {
    name: 'old', doc, hosts, log, saves, captures: [],
    get revision() { return store.revision; },
    get undoCount() { return store.history.undoCount; },
    outside: (edit) => store.edit(edit),
    reload: (next) => store.reload(next),
    beginNote: (v, corner) => oldBeginNote(hosts[v], fx[v], corner),
    commitNote: (v, pending, text, corner) => oldCommitNote(hosts[v], fx[v], pending as OldPending, text, corner),
    dropNote: (v, pending) => oldDropNote(hosts[v], fx[v], pending as OldPending),
  };
}

// The note made by a double tap in the real code: what the map screen does around the host's own bookkeeping
// (src/space/editing.ts newNoteAt, commitPendingNote, discardPendingNote; the rest of those needs a page).

function nowBeginNote(host: ViewHost, fx: ViewEffects, corner: { x: number; y: number }): PendingNote | null {
  if (!host.doc) return null;
  host.finishEditing?.(true);
  fx.cancelReveal();
  host.bus.emit('change');
  const pending = host.beginNewNote((sheet) => addNoteAt(sheet, corner, fx.plainNote('', undefined)));
  fx.render();
  return pending;
}

function nowCommitNote(host: ViewHost, fx: ViewEffects, pending: PendingNote, text: string, corner: { x: number; y: number }): void {
  const t = findTopic(host.doc!.sheets[0].rootTopic, pending.id);
  if (!t) { fx.render(); return; }
  setNoteText(t, text);
  t.position = { x: corner.x + 20, y: corner.y + 10 };
  host.commitNewNote(pending);
}

function nowDropNote(host: ViewHost, fx: ViewEffects, pending: PendingNote): void {
  if (!host.doc) return;
  host.dropNewNote(pending);
  fx.render();
}

/** The real ViewHost and MapStore. What changes with I7b and I7c changes here, and only here. */
function nowWorld(doc: XmindDoc, tools?: SnapshotTools, fuseWent?: (why: string) => void, onDisk?: Disk): World {
  const log: string[] = [], saves: string[] = [];
  /** The fuse just went: the save that follows at once is the map written again, the old way (not an edit's save). */
  let again = false;
  const saver: Saver = {
    save: (d, sheets) => {
      if (again) {
        again = false;
        assert.equal(sheets, undefined, 'the map written again when the fuse went: the old way');
        return;
      }
      // An edit hands in what is to be written: the frozen snapshot of the map as it is now (its text once the fuse went).
      assert.ok(sheets !== undefined, 'a save is handed the snapshot');
      assert.ok(typeof sheets === 'string' ? store.fuseWent !== null : Object.isFrozen(sheets) && store.fuseWent === null);
      saves.push(typeof sheets === 'string' ? sheets : JSON.stringify(sheets));
      onDisk?.saver.save(d, sheets);
    },
    idle: () => Promise.resolve(), pending: 0, failures: 0,
  };
  const store: MapStore = new MapStore(doc, saver, (why) => { again = true; fuseWent?.(why); }, tools);
  const fx = [effects(log, 'view 0'), effects(log, 'view 1')];
  const hosts = fx.map((f) => { const h = new ViewHost(f); h.attach(store); return h; });
  return {
    name: 'now', doc, hosts, log, saves, captures: [],
    get revision() { return store.revision; },
    get undoCount() { return store.history.undoCount; },
    outside: (edit) => store.edit(edit),
    reload: (next) => store.reload(next),
    beginNote: (v, corner) => nowBeginNote(hosts[v], fx[v], corner),
    commitNote: (v, pending, text, corner) => nowCommitNote(hosts[v], fx[v], pending as PendingNote, text, corner),
    dropNote: (v, pending) => nowDropNote(hosts[v], fx[v], pending as PendingNote),
  };
}

// ---------------------------------------------------------------- the same random numbers in both worlds

/** A small seeded generator (mulberry32): the same run every time. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Runs [f] with the ids it makes (Math.random, crypto.getRandomValues) coming from [seed], so both worlds make the same. */
function withIds<T>(seed: number, f: () => T): T {
  const r = rng(seed);
  const random = Math.random;
  const own = Object.getOwnPropertyDescriptor(globalThis.crypto, 'getRandomValues');
  Math.random = r;
  Object.defineProperty(globalThis.crypto, 'getRandomValues', {
    configurable: true,
    value: <B extends ArrayBufferView>(bytes: B): B => {
      const b = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (let i = 0; i < b.length; i++) b[i] = Math.floor(r() * 256);
      return bytes;
    },
  });
  try {
    return f();
  } finally {
    Math.random = random;
    if (own) Object.defineProperty(globalThis.crypto, 'getRandomValues', own);
    else delete (globalThis.crypto as { getRandomValues?: unknown }).getRandomValues;
  }
}

/** Two texts are the same; when not, says where they part instead of printing both whole. */
function sameText(now: string, old: string, what: string): void {
  if (now === old) return;
  let i = 0;
  while (i < now.length && i < old.length && now[i] === old[i]) i++;
  assert.fail(`${what}: differs at character ${i}\n  old: …${old.slice(Math.max(0, i - 80), i + 120)}…\n  now: …${now.slice(Math.max(0, i - 80), i + 120)}…`);
}

function compare(old: World, now: World, what: string): void {
  sameText(JSON.stringify(now.doc.sheets), JSON.stringify(old.doc.sheets), `${what}: the map`);
  for (const [v, h] of old.hosts.entries()) {
    const n = now.hosts[v];
    assert.deepEqual(n.selectedIds, h.selectedIds, `${what}: what view ${v} has selected`);
    assert.equal(n.canUndo, h.canUndo, `${what}: undo offered in view ${v}`);
    assert.equal(n.canRedo, h.canRedo, `${what}: redo offered in view ${v}`);
    assert.equal(n.typing, h.typing, `${what}: typing in view ${v}`);
    assert.equal(n.revision, h.revision, `${what}: the revision view ${v} sees`);
  }
  assert.equal(now.revision, old.revision, `${what}: the revision`);
  assert.equal(now.undoCount, old.undoCount, `${what}: steps that can be undone`);
  assert.deepEqual(now.log.splice(0), old.log.splice(0), `${what}: what the views were asked to do`);
  assert.equal(now.saves.length, old.saves.length, `${what}: how often the saver was handed the map`);
  for (const [i, s] of old.saves.entries()) sameText(now.saves[i], s, `${what}: save ${i}`);
  old.saves.length = 0;
  now.saves.length = 0;
}

// ---------------------------------------------------------------- the map and the edits

function startMap(r: () => number): RawSheet[] {
  const int = (n: number): number => Math.floor(r() * n);
  const words = ['plan', 'review', 'budget', 'draft', '计划', '复习', '预算', '会议', 'call Sam', 'read'];
  let n = 0;
  const node = (depth: number): RawTopic => {
    const t: RawTopic = { id: `n${n++}`, title: `${words[int(words.length)]} ${n}` };
    if (r() < 0.2) t.notes = { plain: { content: `About ${t.title}` } };
    if (r() < 0.3) t.formaTask = { status: ['backlog', 'wip', 'done'][int(3)] };
    if (r() < 0.15) t.labels = ['home', 'work'].slice(0, 1 + int(2));
    if (depth < 3 && r() < 0.65) t.children = { attached: Array.from({ length: 1 + int(4) }, () => node(depth + 1)) };
    if (t.children && r() < 0.2) t.branch = 'folded';
    return t;
  };
  const top = Array.from({ length: 6 }, () => node(1));
  const floating: RawTopic[] = [];
  for (let i = 0; i < 5; i++) {
    const note = textToNote(`# ${words[i]}\nline one\nline two ${i}`);
    note.id = `note${i}`;
    note.position = { x: 900 + i * 300 + 0.5, y: -200 + i * 40 };
    floating.push(note);
  }
  const free = node(2);
  free.position = { x: -700, y: 300 };
  floating.push(free);
  const board = node(1);
  board.position = { x: -900, y: -600 };
  openBoard(board);
  floating.push(board);
  const root: RawTopic = { id: 'root', class: 'topic', title: 'Central Node', structureClass: 'org.xmind.ui.map.unbalanced', children: { attached: top, detached: floating } };
  return [{ id: 'sheet', class: 'sheet', title: 'Sheet 1', rootTopic: root, theme: { map: { properties: { 'svg:fill': '#ffffff' } } } }];
}

interface Op { what: string; run(w: World): void }

/** [tools], [fuseWent]: for the world "now" (a share() or thaw() that goes wrong, and what the fuse says then). */
function run(seed: number, steps: number, tools?: SnapshotTools, fuseWent?: (why: string) => void, disks?: { old: Disk; now: Disk }): number {
  const r = rng(seed);
  const int = (n: number): number => Math.floor(r() * n);
  const pick = <X>(list: readonly X[]): X => list[int(list.length)];
  const start = JSON.stringify(startMap(r));
  const fresh = (text: string): XmindDoc => ({ sheets: JSON.parse(text) as RawSheet[], entries: {} });
  const old = oldWorld(fresh(start), disks?.old), now = nowWorld(fresh(start), tools, fuseWent, disks?.now);
  compare(old, now, `seed ${seed}: at the start`);

  // What the next edit is made of is read from the old world (the two hold the same map: compared after every step).
  const rootOf = (w: World): RawTopic => w.doc.sheets[0].rootTopic;
  const all = (): RawTopic[] => {
    const out: RawTopic[] = [];
    const walk = (t: RawTopic): void => { out.push(t); for (const c of [...attached(t), ...detachedOf(t)]) walk(c); };
    walk(rootOf(old));
    return out;
  };
  const words = ['plan', 'review', '预算', '会议', 'ship it @waiting', 'x', 'two\nlines', '| a | b |\n| - | - |\n| 1 | 2 |', ''];
  /** Those of [ids] still in the map of [w] (a note left open and dropped when the typing ended is gone by now). */
  const there = (w: World, ids: string[]): string[] => ids.filter((id) => findTopic(rootOf(w), id));
  /** What change() answered (did the map change? Move to… tells the person by it): compared with the rest of the log. */
  const said = (w: World, changed: boolean): void => { w.log.push(`changed: ${changed}`); };
  /** The view [v] of [w], with what is typed there handed in first (as a click elsewhere does on the map). */
  const view = (w: World, v: number): ViewHost => { const h = w.hosts[v]; h.finishEditing?.(true); return h; };

  const next = (): Op => {
    const nodes = all();
    const ids = nodes.map((t) => t.id);
    const id = pick(ids), other = pick(ids);
    const some = Array.from({ length: 1 + int(r() < 0.1 ? 12 : 3) }, () => pick(ids)).filter((x, i, l) => l.indexOf(x) === i);
    const v = r() < 0.8 ? 0 : 1;
    const notes = nodes.filter((t) => isNoteAt(rootOf(old), t.id)).map((t) => t.id);
    const big = nodes.length > 140, small = nodes.length < 40;
    const kind = big ? pick([3, 3, 16]) : small ? pick([1, 2, 12, 14]) : int(31);
    switch (kind) {
      case 0: return { what: `select ${some.join(',')} in view ${v}`, run: (w) => w.hosts[v].send({ do: 'select', ids: some }) };
      case 1: return { what: `add a child to ${id}`, run: (w) => { const h = view(w, v); said(w, h.change(() => addChild(rootOf(w), id), true)); } };
      case 2: return { what: `add a sibling to ${id}`, run: (w) => { const h = view(w, v); h.change(() => addSibling(rootOf(w), id, r2(w) < 0.5), true); } };
      case 3: return { what: `delete ${some.join(',')}`, run: (w) => { const h = view(w, v); h.selectedIds = there(w, some); h.send({ do: 'delete' }); } };
      case 4: { const title = pick(words); return { what: `title of ${id}`, run: (w) => view(w, v).setTitle(id, title) }; }
      case 5: { const same = nodes.find((t) => t.id === id)!.title ?? ''; return { what: `the same title for ${id}`, run: (w) => view(w, v).setTitle(id, same) }; }
      case 6: { const text = pick(words), nid = notes.length ? pick(notes) : id; return { what: `note box ${nid} typed`, run: (w) => view(w, v).setNoteBody(nid, `${text}\nmore`) }; }
      case 7: { const text = pick(words); return { what: `note of ${id}`, run: (w) => view(w, v).setNodeNote(id, text) }; }
      case 8: return { what: `fold ${id}`, run: (w) => { const h = view(w, v); said(w, h.change(() => toggleFold(rootOf(w), id))); } };
      case 9: { const slot = int(4); return { what: `drag ${some.join(',')} onto ${other}`, run: (w) => { const h = view(w, v); h.change(() => moveTopics(rootOf(w), topLevel(rootOf(w), there(w, some)), other, slot)); } }; }
      case 10: return { what: `move ${some.join(',')} to ${other}`, run: (w) => { const h = view(w, v); said(w, h.change(() => moveToBranch(rootOf(w), some, other))); } };
      case 11: { const status = pick(['backlog', 'wip', 'done'] as const); return { what: `status ${status} on ${some.join(',')}`, run: (w) => { const h = view(w, v); h.selectedIds = there(w, some); h.send({ do: 'status', status }); } }; }
      case 12: { const c = pick([{ do: 'auto' }, { do: 'reference', on: true }, { do: 'reference', on: false }, { do: 'lane', on: true }, { do: 'lane', on: false }, { do: 'priority', priority: 1 }, { do: 'priority', priority: 0 }, { do: 'duplicate' }] as const); return { what: `${c.do} on ${some.join(',')}`, run: (w) => { const h = view(w, v); h.selectedIds = there(w, some); h.send(c); } }; }
      case 13: { const name = pick(['waiting', 'Home', 'x']), on = r() < 0.6; return { what: `tag ${name} ${on ? 'on' : 'off'} ${some.join(',')}`, run: (w) => { view(w, v).setTagOn(some, name, on); } }; }
      case 14: { const open = r() < 0.6; return { what: `${open ? 'open' : 'close'} a board on ${id}`, run: (w) => { const h = view(w, v); h.change(() => { const t = findTopic(rootOf(w), id); return t && (open ? openBoard(t) : closeBoard(t)) ? id : null; }, false, true); } }; }
      case 15: { const text = pick(words), branch = r() < 0.5 ? id : null; return { what: `quick capture "${text}"`, run: (w) => { let c: MapCapture | null = null; w.outside((doc) => (c = capture(doc.sheets[0].rootTopic, text, branch)) !== null); if (c) w.captures.push(c); } }; }
      case 16: return { what: 'quick capture taken back', run: (w) => { const c = w.captures.pop(); if (c) w.outside((doc) => uncapture(doc.sheets[0].rootTopic, c)); } };
      case 17: { // a double tap on empty space: the note is typed in at once, dropped at once, or left open for now
        const corner = { x: int(2000) - 1000, y: int(2000) - 1000 }, text = pick(words), how = int(3);
        return { what: `new note, ${['typed', 'dropped', 'left open'][how]}`, run: (w) => {
          const pending = w.beginNote(v, corner);
          if (!pending) return;
          const finish = (save: boolean): void => {
            w.hosts[v].finishEditing = null;
            if (save && text.trim() !== '') w.commitNote(v, pending, text, corner);
            else w.dropNote(v, pending);
          };
          if (how === 2) w.hosts[v].finishEditing = finish;
          else finish(how === 0);
        } };
      }
      case 18: { // a title being typed in a view: handed in when anyone edits, as its own undo step
        const title = pick(words);
        return { what: `typing a title of ${id} in view ${v}`, run: (w) => {
          const h = view(w, v);
          h.finishEditing = (save) => { h.finishEditing = null; if (save) h.setTitle(id, title); };
        } };
      }
      case 19: { const save = r() < 0.7; return { what: `typing in view ${v} ${save ? 'done' : 'given up'}`, run: (w) => w.hosts[v].finishEditing?.(save) }; }
      case 20: case 21: case 22: case 23: return { what: `undo in view ${v}`, run: (w) => w.hosts[v].send({ do: 'undo' }) };
      case 24: case 25: return { what: `redo in view ${v}`, run: (w) => w.hosts[v].send({ do: 'redo' }) };
      case 26: { // a newer file from another device (not while a view is typing: FS11 waits for that)
        const title = pick(words);
        return { what: `a newer file, ${id} renamed`, run: (w) => {
          if (w.hosts.some((h) => h.typing)) return;
          const copy = fresh(JSON.stringify(w.doc.sheets));
          const t = findTopic(copy.sheets[0].rootTopic, id);
          if (t) t.title = `${title} (from the other device)`;
          w.reload(copy);
        } };
      }
      case 27: return { what: 'an edit that changes nothing', run: (w) => { const h = view(w, v); const changed = h.change(() => (r2(w) < 0.5 ? null : id)); assert.equal(changed, false); said(w, changed); } };
      case 28: { // a field taken away and put back (it is the last one now), and values JSON rewrites
        const how = int(5);
        return { what: `odd write ${how} on ${id}`, run: (w) => { const h = view(w, v); h.change(() => {
          const t = findTopic(rootOf(w), id);
          if (!t) return null;
          if (how === 0) { const title = t.title; delete t.title; t.title = title; }
          else if (how === 1) t.customWidth = undefined;
          else if (how === 2) t.position = { x: NaN, y: -0 };
          else if (how === 3) t.extra = { when: new Date(86400000), list: [undefined, 1], f: () => 1 };
          else delete t.extra;
          return id;
        }, false, true); } };
      }
      case 29: return { what: 'an outside edit that says it changed the map and did not', run: (w) => { w.outside((doc) => { const t = doc.sheets[0].rootTopic; t.title = `${t.title ?? ''}`; return true; }); } };
      default: { const input = { name: `Sprint ${int(100)}` }, box = { x: int(500), y: int(500) }; return { what: `new Sprint pinned to ${some.join(',')}`, run: (w) => { view(w, v).createSprint(input, some, '2026-12-17', box); } }; }
    }
  };
  // A second stream for choices made inside an edit: started again for each world, so both make the same ones.
  const inner = new Map<World, () => number>();
  const r2 = (w: World): number => inner.get(w)!();

  let edits = 0;
  const both = (op: Op, step: number | string): void => {
    for (const w of [old, now]) {
      inner.set(w, rng(seed * 7919 + (typeof step === 'number' ? step : 0)));
      withIds(seed * 100003 + (typeof step === 'number' ? step : 0), () => op.run(w));
    }
    if (old.saves.length > 0) edits++;
    compare(old, now, `seed ${seed} step ${step}: ${op.what}`);
  };
  for (let step = 0; step < steps; step++) both(next(), step);

  // More edits in a row than undo keeps (100): the oldest steps fall off the same way.
  for (let i = 0; i < 120; i++) both({ what: `title ${i}`, run: (w) => view(w, 0).setTitle('root', `Central ${i}`) }, steps + i);
  assert.equal(old.undoCount, 100);
  // All the way back, then all the way forward again, from one view and the other.
  both({ what: 'typing handed in', run: (w) => { for (const h of w.hosts) h.finishEditing?.(true); } }, 'end');
  let back = 0;
  while (old.hosts[0].canUndo) { const v = back++ % 3 === 0 ? 1 : 0; both({ what: `undo ${back}`, run: (w) => w.hosts[v].send({ do: 'undo' }) }, 'back'); }
  assert.equal(now.hosts[0].canUndo, false);
  assert.ok(back >= 100, 'the steps were there to undo');
  let forth = 0;
  while (old.hosts[0].canRedo) { const v = forth++ % 3 === 0 ? 1 : 0; both({ what: `redo ${forth}`, run: (w) => w.hosts[v].send({ do: 'redo' }) }, 'forth'); }
  assert.equal(forth, back, 'every step undone is done again');
  return edits;
}

{
  const started = performance.now();
  let steps = 0;
  for (const seed of [11, 12, 13, 14, 15]) { run(seed, 1000); steps += 1000; }
  console.log(`ok - undo and save: ${steps} random steps, the old way and the code now agree at every one (${Math.round(performance.now() - started)} ms)`);
}

// The fuse (src/store/livesnap.ts): in the middle of a run share() misses a change, or gives a snapshot that is not the
// map, or thaw() gives undo a wrong copy. The fuse sees it at that very snapshot, the file goes on the old way, and the two
// worlds still agree at every step, to the end of the run (the undo steps from before, all the way back and forth, too).
{
  const started = performance.now();
  const wrong = (at: number, how: 'not seen' | 'other' | 'thaw'): SnapshotTools => {
    let shares = 0, thaws = 0; // wrong from the [at]th call on, for good: once the fuse went neither is asked again
    const spoil = <T>(v: T): T => { const copy = JSON.parse(JSON.stringify(v)) as RawSheet[]; copy[0].rootTopic.title = 'not what the map says'; return copy as T; };
    return {
      share: ((old, live, hints) => {
        const right = share(old, live, hints);
        if (how === 'thaw' || ++shares < at) return right;
        if (how === 'not seen') return old ?? right; // every change from here on is missed
        return spoil(right);
      }) as typeof share,
      thaw: ((snap) => {
        const right = thaw(snap);
        if (how !== 'thaw' || ++thaws < at) return right;
        return spoil(right);
      }) as typeof thaw,
    };
  };
  const before = fuse.trips;
  let steps = 0;
  for (const [seed, at, how] of [[21, 400, 'not seen'], [22, 400, 'other'], [23, 20, 'thaw']] as const) {
    const told: string[] = [];
    run(seed, 500, wrong(at, how), (why) => told.push(why));
    steps += 500;
    assert.equal(told.length, 1, `${how}: the fuse went, once (${told.join('; ')})`);
  }
  assert.equal(fuse.trips - before, 3);
  fuse.trips = before; // (these were made on purpose: the run's own check counts the others, test-setup.ts)
  console.log(`ok - the fuse: ${steps} random steps with a snapshot gone wrong in the middle, the old way and the code now still agree (${Math.round(performance.now() - started)} ms)`);
}

// The saves themselves (I7c): one run with a real FileSaver in each world. Nothing is written until the run is over, then
// every save goes to the file in order. The new way's writes hold what the old way's hold, byte for byte, and each
// holds the map as it was at its own edit.
export const savedDone = (async (): Promise<void> => {
  const started = performance.now();
  const disks = { old: disk(), now: disk() };
  run(31, 500, undefined, undefined, disks);
  assert.equal(disks.old.files.log.length + disks.now.files.log.length, 0, 'nothing is written while the frames are held');
  await Promise.all([disks.old.saver.idle(), disks.now.saver.idle()]);
  const olds = disks.old.files.log, nows = disks.now.files.log;
  assert.ok(olds.length > 500, `saves made: ${olds.length}`);
  assert.equal(olds.length, disks.old.texts.length, 'every save of the old way was written');
  assert.equal(nows.length, olds.length, 'the new way wrote as many');
  // The files inside each written file, in order, byte for byte (content.json is the map, forma.json its save ids and
  // names). Not the zip around them: it carries the time of day it was made at, which is the clock's, not the save's.
  const inside = (bytes: Uint8Array): Array<[string, Uint8Array]> => Object.entries(unzipSync(bytes));
  for (const [i, bytes] of olds.entries()) {
    const a = inside(bytes), b = inside(nows[i]);
    assert.deepEqual(b.map(([name]) => name), a.map(([name]) => name), `write ${i}: the same files inside, in the same order`);
    for (const [k, [name, data]] of a.entries()) assert.ok(sameBytes(b[k][1], data), `write ${i}: ${name} has the same bytes`);
    if (i % 10 === 0 || i === olds.length - 1) assert.equal(JSON.stringify(readMap(bytes).sheets), JSON.stringify(JSON.parse(disks.old.texts[i])), `write ${i}: the map of its own edit`);
  }
  assert.equal(disks.old.saver.failures + disks.now.saver.failures, 0);
  console.log(`ok - saves: ${olds.length} writes of a 500-step run, each made after hundreds of later edits, the same bytes inside as the old way (${Math.round(performance.now() - started)} ms)`);
})();
savedDone.catch((e) => { console.error(e); process.exit(1); });
