// Doors of a map (design docs/design/map-levels.md, LV2): a Node that stands for another Forma file. This keeps how each
// door looks (read from the other files through the app's one index), opens a door's file in the same tab, keeps the
// way this tab came down through doors (for the path above the space and for going up), and makes or removes a door.
// LV3: moves a Node's branches to a file of their own (the Node stays as a door) and brings them back; such a move is
// a file operation, no undo step (the map's undo starts again; Bring back is the way back). What a door is and what is worked out of it is door.ts
// and doormove.ts; drawing its mark is space/render.ts; a click on the mark is space/gestures.ts.

import type { RawTopic, XmindDoc } from '../xmind';
import { findTopic } from '../xmind';
import type { BranchItem } from '../branchpick';
import type { FormaIndex } from '../note/linkindex';
import type { Files } from '../core/files';
import type { MapStore } from '../store/mapstore';
import { newForma, readMap, writeMap } from '../forma';
import { fileNameFor } from '../store/filename';
import { taskOf } from '../board/model';
import {
  DoorLook, DoorPeek, UpStep, canBeDoor, clearDoor, doorOf, doorTitle, doorsIn, fileLabel, followTitle, lookOf, peekOf, plainLine, setDoor, wayUp,
} from '../door';
import {
  Branches, addBranches, branchesOf, bringIn, canMoveOut, fileWith, idsIn, sharedIds, takeBranches, takeByIds,
} from '../doormove';

export interface DoorsDeps {
  doc(): XmindDoc | null;
  /** The open file's vault path ('' when none). */
  path(): string;
  index(): FormaIndex;
  /** Is there a file at [path] now? */
  exists(path: string): boolean;
  /** Opens Forma file [path] in this tab, at Node [anchor]. */
  open(path: string, anchor: string): void;
  /** One undo step (viewhost.ts change): [edit] returns the id to select, null when nothing changed. */
  change(edit: () => string | null): boolean;
  render(): void;
  /** The ids of the doors the last layout drew (Box.doorMark): one with no look yet has its file read. */
  drawnDoors(): Iterable<string>;
  notice(message: string): void;
  /** The search list to pick one of [items] (mapview/branchpicker.ts). */
  pick(items: BranchItem[], onPick: (item: BranchItem) => void, placeholder: string): void;
  /** The vault's files: a new map file is written, a file read, a file moved to the trash (LV3). */
  files: Pick<Files, 'readBytes' | 'writeBytes' | 'trash'>;
  /** The one document of another map file (store/registry.ts MapStores), shared with the tabs that show it. */
  stores: { open(path: string): Promise<MapStore>; release(store: MapStore): void };
  /** The saves of the open file (null: none open): taken when a job starts, so a file opened meanwhile in this tab is not the one waited for. */
  saves(): Saves | null;
  /**
   * The open map's undo starts again from here (as after a newer file is read from disk): moving Nodes to or from another
   * file is no undo step (owner, 2026-12-19); Bring back into this map is the way back.
   */
  restartUndo(): void;
}

/** Added to the notice of a move: the move is no undo step. */
const RESTART_NOTE = '. Undo starts again here';
const UNDO_NOTE = `${RESTART_NOTE}; Bring back into this map undoes it`;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** [v] as text with its keys in order: the same Node read and written another way is the same text. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const folderOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '');
/** The same map in both (the file's own names in forma.json may differ: a file opened again writes them). */
const sameMap = (a: Uint8Array, b: Uint8Array): boolean => {
  try { return JSON.stringify(readMap(a).sheets) === JSON.stringify(readMap(b).sheets); } catch { return false; }
};

/** The saves of one map file: how many failed so far, and waiting for those asked for. */
export interface Saves { readonly failures: number; readonly readOnly?: boolean; idle(): Promise<void> }

/** Waits for the saves of [s]: false when more failed than [failed] (an edit made since did not reach the file), or there is no file. */
async function savedOf(s: Saves | null, failed: number): Promise<boolean> {
  if (!s) return false;
  await s.idle();
  return s.failures <= failed;
}

/** One file above this one on the way up, for the path above the space. */
export interface DoorCrumb { path: string; door: string; label: string }

export class Doors {
  private looks = new Map<string, DoorLook>();
  /** The steps this tab came down by (opened through doors), the top file first. */
  private came: UpStep[] = [];
  /** A door was opened (or a step up taken): the file this tab waits for, and the steps it will have come by. */
  private pending: { path: string; came: UpStep[] } | null = null;
  /** The way up from the open file, as last worked out (the files with a door to it, the top first). */
  private way: UpStep[] = [];
  /** Counts the reads, so an old read that ends after a newer one changes nothing. */
  private reads = 0;

  /** The file work asked for, one job after another (a move, a bring-back, a door made to a file). */
  private work: Promise<void> = Promise.resolve();

  constructor(private readonly d: DoorsDeps) {}

  /** Runs [job] after the file work asked for before it; a failure is told, and the next job still runs. */
  private queue(job: () => Promise<void>): Promise<void> {
    const run = this.work.then(job).catch((e: unknown) => { this.d.notice(`Forma: ${e instanceof Error ? e.message : String(e)}`); });
    this.work = run;
    return run;
  }

  /** Resolves once the file work asked for so far is done. */
  idle(): Promise<void> { return this.work; }

  /**
   * How each door of the open file looks now, by its Node's id (space/render.ts draws them). A door drawn with no look
   * yet (just made, pasted, back by an undo) has its file read in a moment.
   */
  lookMap(): ReadonlyMap<string, DoorLook> {
    if (!this.refreshing && this.d.path() !== '') {
      for (const id of this.d.drawnDoors()) if (!this.looks.has(id)) { void this.refresh(); break; }
    }
    return this.looks;
  }
  /** A read is going on (the doors drawn meanwhile wait for it, or for one more read after it). */
  private refreshing = false;
  private again = false;

  /** The files above this one (the top first), with the words of the path. */
  crumbs(): DoorCrumb[] {
    return this.way.map((s) => {
      const peek = this.peeks.get(s.path);
      return { path: s.path, door: s.door, label: peek ? doorTitle(peek, s.path) : fileLabel(s.path) };
    });
  }

  /** What was last read of each file a door or the way up names (its title and first levels). */
  private peeks = new Map<string, DoorPeek>();
  /** The file loaded last in this tab. */
  private loadedPath = '';

  /** A file was loaded in this tab: keeps the way it came down when it came through a door (or up); another file forgets it. */
  loaded(path: string): void {
    const p = this.pending;
    this.pending = null;
    if (p && p.path === path) this.came = p.came;
    else if (path !== this.loadedPath) this.came = []; // the same file again (a reload after an outside change) keeps it
    if (path !== this.loadedPath) { this.looks = new Map(); this.way = []; }
    // Come through a door: the way up is known at once (the read of the other files only adds to it).
    if (p && p.path === path) this.way = [...p.came];
    this.loadedPath = path;
  }

  /**
   * Reads what the doors of the open file lead to, and the files above it; draws again when a door's look or the way
   * up changed. A door's title follows its file's title when that changed (door.ts followTitle). Called after a load
   * and when other files changed (with who links here).
   */
  async refresh(): Promise<void> {
    if (this.refreshing) { this.again = true; return; }
    this.refreshing = true;
    try {
      do { this.again = false; await this.readDoors(); } while (this.again);
    } finally { this.refreshing = false; }
  }

  private async readDoors(): Promise<void> {
    const doc = this.d.doc(), path = this.d.path();
    if (!doc || path === '') return;
    const read = ++this.reads;
    const root = doc.sheets[0].rootTopic;
    const index = this.d.index();
    const looks = new Map<string, DoorLook>();
    const follow: { id: string; title: string }[] = [];
    for (const { id, door } of doorsIn(root)) {
      const file = await this.whereIs(door.file, door.id, path);
      const peek = file === null ? null : await index.peekOf(file);
      if (file !== null && peek) { this.peeks.set(file, peek); follow.push({ id, title: doorTitle(peek, file) }); }
      looks.set(id, lookOf(file ?? door.file, file === null ? null : peek));
    }
    await index.readAll();
    if (read !== this.reads || this.d.path() !== path || this.d.doc() !== doc) return;
    const { way } = wayUp(path, root.id, (p, id) => index.doorsToNow(p, id), (p) => index.rootNow(p), this.came);
    for (const s of way) { const peek = await index.peekOf(s.path); if (peek) this.peeks.set(s.path, peek); }
    if (read !== this.reads || this.d.path() !== path || this.d.doc() !== doc) return;
    // A door made while this read went on keeps its look (the next read has it too).
    for (const [id, look] of this.looks) if (!looks.has(id) && this.isDoor(id)) looks.set(id, look);
    const before = JSON.stringify([[...this.looks], this.way]);
    this.looks = looks;
    this.way = way;
    const changed = this.followTitles(follow);
    if (!changed && JSON.stringify([[...this.looks], this.way]) !== before) this.d.render();
  }

  /**
   * Where the file of a door is now: the path it names when the file there has its central Node [id]; else the file
   * that has that central Node (renamed or moved); null when none (lost: a file now at the old path is another file).
   */
  private async whereIs(file: string, id: string, here: string): Promise<string | null> {
    const index = this.d.index();
    const peek = this.d.exists(file) ? await index.peekOf(file) : null;
    if (peek?.id === id) return file;
    const found = await index.rootFile(id, here, file);
    return found === here ? null : found;
  }

  /** Takes each file's title into its door where it changed since the door last took it: one undo step for all; true when any changed. */
  private followTitles(follow: { id: string; title: string }[]): boolean {
    const doc = this.d.doc();
    if (!doc) return false;
    const root = doc.sheets[0].rootTopic;
    const due = follow.filter((f) => { const t = findTopic(root, f.id); return !!t && doorOf(t)?.seen !== f.title; });
    if (due.length === 0) return false;
    return this.d.change(() => {
      let any = false;
      for (const f of due) { const t = findTopic(root, f.id); if (t && followTitle(t, f.title)) any = true; }
      return any ? due[0].id : null;
    });
  }

  /** Opens the file door [id] leads to, in this tab (a moved file is found by its central Node's id first, and the door mended). */
  async open(id: string): Promise<void> {
    const doc = this.d.doc(), here = this.d.path();
    const t = doc ? findTopic(doc.sheets[0].rootTopic, id) : null;
    const door = doorOf(t);
    if (!doc || !t || !door) return;
    const file = await this.whereIs(door.file, door.id, here);
    // Another file was opened meanwhile: this click is old.
    if (this.d.path() !== here || this.d.doc() !== doc) return;
    if (file === null) { this.d.notice(`Forma: cannot find ${fileLabel(door.file)}`); return; }
    if (file !== door.file) {
      // The door remembers where its file is now (one undo step).
      this.d.change(() => { const at = findTopic(doc.sheets[0].rootTopic, id); const d = doorOf(at); if (!at || !d || d.file === file) return null; setDoor(at, { ...d, file }); return id; });
    }
    // This tab comes down by this door: the way up so far (as shown), then this file (named as it is now in the path).
    this.peeks.set(here, peekOf(doc.sheets[0].rootTopic));
    this.pending = { path: file, came: [...this.way, { path: here, door: id }] };
    this.d.open(file, door.id);
  }

  /** Goes up one file ([steps] from the open one, 1: the file with the door to it). Several doors to it and none come by: a list to pick from. */
  async up(steps = 1): Promise<void> {
    const here = this.d.path(), doc = this.d.doc();
    if (!doc || here === '') return;
    if (this.way.length >= steps) { this.goUp(this.way.length - steps); return; }
    const index = this.d.index();
    await index.readAll();
    const { way, choices } = wayUp(here, doc.sheets[0].rootTopic.id, (p, id) => index.doorsToNow(p, id), (p) => index.rootNow(p), this.came);
    if (way.length > 0) { this.way = way; this.goUp(Math.max(0, way.length - steps)); return; }
    if (choices.length === 0) { this.d.notice('Forma: no file has a door to this one'); return; }
    const items: BranchItem[] = [];
    for (const c of choices) {
      const peek = await index.peekOf(c.path);
      items.push({ id: `${c.path}\n${c.door}`, title: peek ? doorTitle(peek, c.path) : fileLabel(c.path), path: c.path });
    }
    this.d.pick(items, (item) => {
      const [path, door] = item.id.split('\n');
      this.pending = { path, came: [] };
      this.d.open(path, door);
    }, 'Go up to…');
  }

  /** Opens the file of crumb [i] of the way up (0: the top one), showing the door this tab came down by. */
  goUp(i: number): void {
    const step = this.way[i];
    if (!step) return;
    this.pending = { path: step.path, came: this.way.slice(0, i) };
    this.d.open(step.path, step.door);
  }

  /** Is Node [id] of the open map a door? */
  isDoor(id: string): boolean {
    const doc = this.d.doc();
    return !!doc && doorOf(findTopic(doc.sheets[0].rootTopic, id)) !== null;
  }

  /** Can Node [id] become a door (any Node but the central one, and not one already)? */
  canMake(id: string): boolean {
    const doc = this.d.doc();
    return !!doc && canBeDoor(doc.sheets[0].rootTopic, id);
  }

  /**
   * Lets the user pick the Forma file Node [id] leads to, then makes it a door (its title becomes the file's). For a
   * door already (Find the file…: its file was lost), it leads to the file picked instead.
   */
  async make(id: string): Promise<void> {
    const here = this.d.path();
    const index = this.d.index();
    await index.readAll();
    const files = index.knownFiles().filter((f) => f.path !== here && f.peek !== null);
    if (files.length === 0) { this.d.notice('Forma: there is no other Forma file yet'); return; }
    const items: BranchItem[] = files.map((f) => ({ id: f.path, title: doorTitle(f.peek!, f.path), path: f.path }));
    this.d.pick(items, (item) => {
      const f = files.find((x) => x.path === item.id);
      if (f?.peek) void this.queue(() => this.makeDoor(id, f.path, f.peek!, here));
    }, 'Which Forma file does it open?');
  }

  /**
   * Makes Node [id] a door to the file [path] (whose central Node and first levels are [peek]): the Node takes the
   * file's title. A Node that is no door yet and has branches puts them at the end of that file first (map-levels.md
   * §4 B, the RA case), so that nothing is left behind or kept twice; the Node leaves this map only once the file has them.
   */
  private async makeDoor(id: string, path: string, peek: DoorPeek, here: string): Promise<void> {
    const doc = this.d.doc();
    if (!doc || this.d.path() !== here) return;
    const sheet = doc.sheets[0];
    const t = findTopic(sheet.rootTopic, id);
    if (!t || !(doorOf(t) || canBeDoor(sheet.rootTopic, id))) return;
    // Only branches that could go to a file of their own (not a board's lanes and cards): others stay under the door.
    // (Not from a read-only copy: what it gives up would stay in it on disk, so the Nodes would be in two files.)
    const parts = !doorOf(t) && !this.readOnly() && canMoveOut(sheet.rootTopic, id) ? branchesOf(sheet, id) : null;
    // Put in that file by this (taken out again when the door is not made); false when it had them all already.
    let added = false;
    if (parts) {
      const put = await this.putInto(path, parts);
      if (put === 'failed') return;
      added = put === 'added';
      // The file has them all already (a move that stopped half way): the door is made only when they are the same
      // there, so the copies here can go without losing anything.
      if (!added && !(await this.sameThere(path, parts))) {
        this.d.notice(`Forma: ${fileLabel(path)} has other versions of these Nodes; nothing was moved`);
        return;
      }
    }
    const giveBack = async (): Promise<void> => { if (parts && added) await this.takeFrom(path, parts.topics.map((k) => k.id)); };
    if (this.d.path() !== here || this.d.doc() !== doc) { await giveBack(); return; }
    const title = doorTitle(peek, path);
    this.peeks.set(path, peek);
    const wanted = parts ? JSON.stringify(parts) : null;
    const saves = this.d.saves(), failedBefore = saves?.failures ?? 0;
    const ok = this.d.change(() => {
      const sh = doc.sheets[0]; // (an undo meanwhile puts in other sheets)
      const at = findTopic(sh.rootTopic, id);
      if (!at || !(doorOf(at) || canBeDoor(sh.rootTopic, id))) return null;
      // Changed while the other file was written: it gives them back, nothing moves.
      if (wanted !== null && JSON.stringify(branchesOf(sh, id)) !== wanted) return null;
      if (wanted !== null) takeBranches(sh, id);
      setDoor(at, { file: path, id: peek.id, seen: title });
      at.title = title;
      return id;
    });
    if (!ok) {
      if (parts) { await giveBack(); this.d.notice('Forma: the Node changed meanwhile; nothing was moved'); }
      return;
    }
    // The file just got the branches: its look is read again (a door drawn with no look has its file read).
    if (parts) this.looks.delete(id);
    else this.looks.set(id, lookOf(path, peek));
    if (!parts) { this.d.render(); return; }
    // Nodes went to another file: no undo step.
    this.d.restartUndo();
    this.d.render();
    // Done once this map is on disk without them: until then both files have them there.
    if (!(await savedOf(saves, failedBefore))) { this.d.notice(`Forma: this map could not be saved; its file still has the branches moved to ${fileLabel(path)}`); return; }
    // (Bring back would bring that whole file, not only these branches: the notice does not offer it.)
    this.d.notice(added ? `Forma: its branches went to the end of ${fileLabel(path)}${this.sprintNote(parts)}${RESTART_NOTE}` : `Forma: ${fileLabel(path)} has these branches already; the copies here went${RESTART_NOTE}`);
  }

  /** Node [id] is a plain Node again (its title and own branches stay). */
  remove(id: string): void {
    const doc = this.d.doc();
    if (!doc) return;
    this.d.change(() => {
      const t: RawTopic | null = findTopic(doc.sheets[0].rootTopic, id);
      if (!t || !doorOf(t)) return null;
      clearDoor(t);
      return id;
    });
    this.looks.delete(id);
  }

  // ------------------------------------------------------------ LV3: a branch to its own file and back

  /** Can Node [id] go to a file of its own (doormove.ts canMoveOut)? */
  canMoveOut(id: string): boolean {
    const doc = this.d.doc();
    return !!doc && canMoveOut(doc.sheets[0].rootTopic, id);
  }

  /** Is the open map a read-only copy (a Syncthing conflict copy: nothing changed in it is saved)? */
  private readOnly(): boolean { return this.d.saves()?.readOnly === true; }

  /** Says so and true when the open map is a read-only copy (moving Nodes out of it or into it would not be saved). */
  private refusedReadOnly(): boolean {
    if (!this.readOnly()) return false;
    this.d.notice('Forma: this is a read-only copy; nothing was moved');
    return true;
  }

  /** Is a file at [path], or one whose name differs only in case (Windows and macOS disks ignore case)? */
  private taken(path: string): boolean {
    if (this.d.exists(path)) return true;
    const low = path.toLowerCase();
    return this.d.index().knownFiles().some((f) => f.path.toLowerCase() === low);
  }

  /** A free path for a new file in the folder of [near], named after [words] ("Untitled" when they give no name). */
  private freePath(near: string, words: string): string {
    const dir = folderOf(near);
    const taken = (name: string): boolean => this.taken(`${dir}${name}.forma`);
    const name = fileNameFor(words, taken) || fileNameFor('Untitled', taken);
    return `${dir}${name}.forma`;
  }

  /**
   * Writes [bytes] as the new file [path] and reads it back: throws when what is there is not what was written, and
   * when a file is at [path] already (one made since the name was picked is never written over).
   */
  private async writeNew(path: string, bytes: Uint8Array): Promise<void> {
    if (this.taken(path)) throw new Error(`${fileLabel(path)} is there already; try again`);
    let ok = false;
    try {
      await this.d.files.writeBytes(path, bytes);
      ok = sameMap(await this.d.files.readBytes(path), bytes);
    } catch { /* told below */ }
    if (ok) return;
    // Nothing half written stays behind (its Nodes would be in two files). No file was there just before, but one can
    // come meanwhile (Syncthing, another tab): only what is no map, or is what this wrote, goes.
    if (this.d.exists(path) && (await this.mineOrBroken(path, bytes))) await this.trash(path).catch(() => {});
    throw new Error(`could not write ${fileLabel(path)}`);
  }

  /** Is the file at [path] what [bytes] hold, or no map that can be read (a write that stopped half way)? */
  private async mineOrBroken(path: string, bytes: Uint8Array): Promise<boolean> {
    let there: Uint8Array;
    try { there = await this.d.files.readBytes(path); } catch { return false; }
    try { readMap(there); } catch { return true; }
    return sameMap(there, bytes);
  }

  /** Moves the file [path] to the trash (where it can be found again). */
  private async trash(path: string): Promise<void> {
    if (!this.d.files.trash) { this.d.notice(`Forma: ${fileLabel(path)} is not needed any more; move it to the trash yourself`); return; }
    await this.d.files.trash(path);
  }

  /**
   * Changes the map file [store] holds from here (the other side of a move) and clears its undo: an undo there would put
   * back a map from before, losing or doubling what the move put in or took out (as a newer file read from disk does).
   */
  private editOther(store: MapStore, edit: (doc: XmindDoc) => boolean): boolean {
    const changed = store.edit(edit);
    if (changed) store.history.clear();
    return changed;
  }

  /**
   * Puts the branches [b] at the end of the map file [path] and waits until they are written: 'added'; 'there' when
   * that file has them all already; 'failed' (nothing left there) when some are there or they cannot be written.
   */
  private async putInto(path: string, b: Branches): Promise<'added' | 'there' | 'failed'> {
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { this.d.notice(`Forma: cannot open ${fileLabel(path)}; nothing was moved`); return 'failed'; }
    try {
      // A read-only copy saves nothing: what went into it would be on no disk.
      if (store.readOnly) { this.d.notice(`Forma: ${fileLabel(path)} is a read-only copy; nothing was moved`); return 'failed'; }
      const have = idsIn([store.doc.sheets[0].rootTopic]);
      const ids = idsIn(b.topics);
      const both = [...ids].filter((x) => have.has(x));
      if (both.length === ids.size) return 'there';
      if (both.length > 0) {
        this.d.notice(`Forma: ${fileLabel(path)} has some of these Nodes already; nothing was moved`);
        return 'failed';
      }
      const failed = store.saver.failures;
      this.editOther(store, (doc) => { addBranches(doc.sheets[0], clone(b)); return true; });
      await store.idle();
      if (store.saver.failures > failed) {
        this.editOther(store, (doc) => takeByIds(doc.sheets[0], b.topics.map((t) => t.id)).topics.length > 0);
        this.d.notice(`Forma: could not save ${fileLabel(path)}; nothing was moved`);
        return 'failed';
      }
      return 'added';
    } finally {
      this.d.stores.release(store);
    }
  }

  /** Does the map file [path] hold the branches [b] just as they are (each Node and everything under it)? */
  private async sameThere(path: string, b: Branches): Promise<boolean> {
    const there = await this.readFrom(path, b.topics.map((k) => k.id));
    if (!there || there.topics.length !== b.topics.length) return false;
    const mine = new Map(b.topics.map((k) => [k.id, canon(k)]));
    return there.topics.every((k) => mine.get(k.id) === canon(k));
  }

  /** What the Nodes [ids] are in the map file [path] now (copies), without taking them; null when the file cannot be opened. */
  private async readFrom(path: string, ids: string[]): Promise<Branches | null> {
    if (!this.d.exists(path)) return null;
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { return null; }
    try {
      store.settle(null); // what a tab of it is typing counts
      return takeByIds(clone(store.doc.sheets[0]), ids);
    } finally {
      this.d.stores.release(store);
    }
  }

  /**
   * Takes the Nodes [ids] out of the map file [path] again (a door made to it changed nothing here after all) and waits
   * for the save. False when the file cannot be opened.
   */
  private async takeFrom(path: string, ids: string[]): Promise<boolean> {
    if (!this.d.exists(path)) return false;
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { return false; }
    try {
      this.editOther(store, (doc) => takeByIds(doc.sheets[0], ids).topics.length > 0);
      await store.idle();
    } finally {
      this.d.stores.release(store);
    }
    return true;
  }

  /** What "N Sprint cards went too" adds to a notice ('' for none): until Sprint reads files behind doors (LV4) they leave its box. */
  private sprintNote(b: Branches): string {
    let n = 0;
    const visit = (t: RawTopic): void => { if (typeof taskOf(t).sprint === 'string') n++; for (const l of Object.values(t.children ?? {})) if (Array.isArray(l)) (l as RawTopic[]).forEach(visit); };
    b.topics.forEach(visit);
    return n === 0 ? '' : `. ${n} Sprint ${n === 1 ? 'card' : 'cards'} went too: the Sprint box shows ${n === 1 ? 'it again once it is' : 'them again once they are'} brought back`;
  }

  /**
   * "Move to its own file": Node [id]'s branches go into a new Forma file beside this one (named after the Node, its
   * central Node has the Node's title), and the Node stays here as a door to it. The new file is written and read back
   * before anything leaves this map, so a crash leaves the branches in both files, never in none. No undo step: the
   * map's undo starts again here, and Bring back into this map is the way back.
   */
  moveOut(id: string): Promise<void> { return this.queue(() => this.doMoveOut(id)); }

  private async doMoveOut(id: string): Promise<void> {
    const doc = this.d.doc(), here = this.d.path();
    if (!doc || here === '' || this.refusedReadOnly()) return;
    const sheet = doc.sheets[0];
    const t = findTopic(sheet.rootTopic, id);
    if (!t || !canMoveOut(sheet.rootTopic, id)) return;
    const parts = branchesOf(sheet, id)!;
    const title = t.title ?? '';
    const path = this.freePath(here, plainLine(title));
    const file = fileWith(readMap(newForma()), title, clone(parts));
    const root = file.sheets[0].rootTopic;
    const bytes = writeMap(file, 'forma');
    try { await this.writeNew(path, bytes); } catch (e) { this.d.notice(`Forma: ${e instanceof Error ? e.message : String(e)}; nothing was moved`); return; }
    const peek = peekOf(root);
    const wanted = JSON.stringify(parts);
    const saves = this.d.saves(), failedBefore = saves?.failures ?? 0;
    // Only now do the branches leave this map; changed meanwhile (typed, another tab): nothing moves.
    const ok = this.d.path() === here && this.d.doc() === doc && this.d.change(() => {
      const sh = doc.sheets[0]; // (an undo meanwhile puts in other sheets)
      const at = findTopic(sh.rootTopic, id);
      if (!at || doorOf(at) || JSON.stringify(branchesOf(sh, id)) !== wanted) return null;
      takeBranches(sh, id);
      setDoor(at, { file: path, id: root.id, seen: doorTitle(peek, path) });
      return id;
    });
    if (!ok) { await this.trash(path); this.d.notice('Forma: the branch changed meanwhile; nothing was moved'); return; }
    this.d.restartUndo();
    this.peeks.set(path, peek);
    this.looks.set(id, lookOf(path, peek));
    this.d.render();
    // The move is done once this map is on disk without them: until then both files have them there.
    if (!(await savedOf(saves, failedBefore))) { this.d.notice(`Forma: this map could not be saved; its file still has the branches moved to ${fileLabel(path)}`); return; }
    this.d.notice(`Forma: moved to ${fileLabel(path)}${this.sprintNote(parts)}${UNDO_NOTE}`);
  }

  /**
   * "Bring back into this map": what the file of door [id] holds comes into this map under the Node (doormove.ts
   * bringIn), the Node is a plain Node again, and the file goes to the trash once this map is saved. Not done when another
   * file has a door to it too (that door would lead nowhere), or when some of its Nodes are here already. No undo step:
   * the map's undo starts again here (Move to its own file is the way out again).
   */
  bringBack(id: string): Promise<void> { return this.queue(() => this.doBringBack(id)); }

  private async doBringBack(id: string): Promise<void> {
    const doc = this.d.doc(), here = this.d.path();
    const door = doorOf(doc ? findTopic(doc.sheets[0].rootTopic, id) : null);
    if (!doc || here === '' || !door || this.refusedReadOnly()) return;
    const path = await this.whereIs(door.file, door.id, here);
    if (path === null) { this.d.notice(`Forma: cannot find ${fileLabel(door.file)}`); return; }
    if (await this.inUse(path, door.id, id)) return;
    // The file's one document is held until it is in the trash, so nothing typed or saved there is missed.
    const store = await this.d.stores.open(path);
    try {
      if (store.viewCount > 0) { this.d.notice(`Forma: ${fileLabel(path)} is open in a tab; close it first`); return; }
      // A read-only copy is no file to take apart; a file with more sheets would lose them to the trash.
      if (store.readOnly) { this.d.notice(`Forma: ${fileLabel(path)} is a read-only copy; nothing was brought back`); return; }
      if (store.doc.sheets.length > 1) { this.d.notice(`Forma: ${fileLabel(path)} has more than one sheet; nothing was brought back`); return; }
      const failed = store.saver.failures;
      await store.idle();
      const bytes = await this.d.files.readBytes(path);
      // What is on disk must be the whole map (no save that failed or waits).
      if (store.saver.failures > failed || store.saver.pending > 0 || !sameMap(bytes, writeMap(store.doc, 'forma'))) {
        this.d.notice(`Forma: ${fileLabel(path)} is not saved yet; try again in a moment`);
        return;
      }
      const theirs = readMap(bytes).sheets[0];
      if (this.d.path() !== here || this.d.doc() !== doc) return;
      // A door in it to this map would lead from this map to itself.
      if (doorsIn(theirs.rootTopic).some((x) => x.door.file === here || x.door.id === doc.sheets[0].rootTopic.id)) { this.d.notice(`Forma: ${fileLabel(path)} has a door to this map; remove it there first`); return; }
      if (sharedIds(doc.sheets[0], theirs).length > 0) { this.d.notice(`Forma: some Nodes of ${fileLabel(path)} are in this map already; nothing was brought back`); return; }
      const peek = peekOf(theirs.rootTopic);
      const saves = this.d.saves(), failedBefore = saves?.failures ?? 0;
      const ok = this.d.change(() => {
        const sh = doc.sheets[0];
        const at = findTopic(sh.rootTopic, id);
        if (!at || !doorOf(at)) return null;
        followTitle(at, doorTitle(peek, path));
        return bringIn(sh, id, theirs) ? id : null;
      });
      if (!ok) return;
      this.d.restartUndo();
      this.looks.delete(id);
      this.d.render();
      // The file goes only once this map has its Nodes on disk, and only while the Node is still no door.
      if (!(await savedOf(saves, failedBefore))) { this.d.notice(`Forma: this map could not be saved; ${fileLabel(path)} is kept`); return; }
      const still = findTopic(doc.sheets[0].rootTopic, id);
      if (!still || doorOf(still)) return;
      if (store.viewCount > 0 || !sameMap(writeMap(store.doc, 'forma'), bytes)) { this.d.notice(`Forma: ${fileLabel(path)} was changed meanwhile and is kept`); return; }
      await this.trash(path);
    } finally {
      this.d.stores.release(store);
    }
  }

  /**
   * Does something still need the file [path] (central Node [rootId]) that door [node] of this map leads to: a door to it
   * from another file or from another Node of this map, or a tab that shows it? Says which, and true.
   */
  private async inUse(path: string, rootId: string, node: string): Promise<boolean> {
    const here = this.d.path(), doc = this.d.doc();
    const twin = doc ? doorsIn(doc.sheets[0].rootTopic).find((x) => x.id !== node && (x.door.id === rootId || x.door.file === path)) : undefined;
    if (twin) { this.d.notice(`Forma: another door in this map leads to ${fileLabel(path)} too; remove it first`); return true; }
    const index = this.d.index();
    await index.readAll();
    const other = index.doorsToNow(path, rootId).find((x) => x.path !== here);
    if (other) { this.d.notice(`Forma: ${fileLabel(other.path)} has a door to ${fileLabel(path)} too; remove that door first`); return true; }
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { return false; }
    const shown = store.viewCount > 0;
    this.d.stores.release(store);
    if (shown) this.d.notice(`Forma: ${fileLabel(path)} is open in a tab; close it first`);
    return shown;
  }
}
