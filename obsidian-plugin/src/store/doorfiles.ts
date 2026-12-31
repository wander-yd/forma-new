// The files a door's move touches (docs/design/map-levels.md, LV3; docs/research/2026-12-19-review.md F7, X2): making the
// new map file, taking it to the trash, and putting Nodes into, reading Nodes from and taking Nodes out of ANOTHER map
// file. Every map file is written and removed in store/, nowhere else (src/boundaries.test.ts keeps it so). Changes to
// another file that exists go through its MapStore and so through its FileSaver, which looks at the disk before it
// writes; the two exceptions are here, kept small: a NEW file (written, read back, never over one that is there) and a
// file moved to the trash.
// mapview/doors.ts decides what moves; this says how a file takes it. No page, no Obsidian (FS14).

import type { Files } from '../core/files';
import { type RawSheet, type RawTopic, type XmindDoc, findTopic } from '../xmind';
import { readMap } from '../forma';
import { fileLabel } from '../door';
import { type Branches, addBranches, idsIn, takeByIds } from '../doormove';
import { type Received, type Sent, giveBack, receive } from '../pagesend';
import { type BranchItem, branchList } from '../branchpick';
import { INBOX, inboxOf } from '../capture';
import { fileWith } from './fold';
import { DOC_KEY, OPEN_KEY } from '../dockey';
import { forgetGone, keepAllSpans } from '../spans';
import { canon } from './merge';
import { endsAlong, linesOf } from '../connectors';
import type { MapStore } from './mapstore';

/** What the files of a move need from the plugin. */
export interface DoorFilesDeps {
  /** The vault's files: a new map file is written, a file read, a file moved to the trash. */
  files: Pick<Files, 'readBytes' | 'writeBytes' | 'trash'>;
  /** The one document of another map file (store/registry.ts MapStores), shared with the tabs that show it. */
  stores: { open(path: string): Promise<MapStore>; release(store: MapStore): void };
  /** Is there a file at [path] now? */
  exists(path: string): boolean;
  /** The paths of the map files the plugin knows (a name that differs only in case from one of them is taken too). */
  known(): string[];
  notice(message: string): void;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The saves of the open map: how many failed so far, and waiting for those asked for. */
export interface Saves { readonly failures: number; readonly readOnly?: boolean; idle(): Promise<void>; /** Sheets in memory as a file has them (EM2). */ asFile(sheets: RawSheet[]): RawSheet[] }

/** Waits for the saves of [s]: false when more failed than [failed] (an edit made since did not reach the file), or there is no file. */
export async function savedOf(s: Saves | null, failed: number): Promise<boolean> {
  if (!s) return false;
  await s.idle();
  return s.failures <= failed;
}

/** The same map in both (the file's own names in forma.json may differ: a file opened again writes them). */
export function sameMap(a: Uint8Array, b: Uint8Array): boolean {
  try { return JSON.stringify(readMap(a).sheets) === JSON.stringify(readMap(b).sheets); } catch { return false; }
}

/**
 * Changes the map file [store] holds from outside any view (the other side of a move) and clears its undo: an undo there
 * would put back a map from before, losing or doubling what the move put in or took out (as a newer file read from disk
 * does). Returns whether anything changed.
 */
export function editOther(store: MapStore, edit: (doc: XmindDoc) => boolean): boolean {
  const changed = store.edit(edit);
  if (changed) store.restartUndo();
  return changed;
}

/** The lines of [sheet] with an end in [topics], to compare. */
function linesTo(sheet: RawSheet, topics: RawTopic[]): string {
  const inside = endsAlong(topics);
  return canon(linesOf(sheet).filter((r) => inside.has(r.end1Id as string) || inside.has(r.end2Id as string)));
}

/** A Node as it stands apart from what is under it, to compare. */
const bare = (t: RawTopic): string => canon({ ...t, children: null });

/** Takes the Nodes [got] out of [doc] again, and the Inbox made for them when it is empty and as it was made. */
function unreceive(doc: XmindDoc, got: Received): boolean {
  const sheet = doc.sheets[0];
  const out = takeByIds(sheet, got.ids).topics.length > 0;
  if (got.inbox !== null) {
    const inbox = findTopic(sheet.rootTopic, got.inbox);
    const empty = (t: RawTopic): boolean => !Object.values(t.children ?? {}).some((l) => Array.isArray(l) && l.length > 0);
    if (inbox && empty(inbox) && (got.inboxAs === undefined || bare(inbox) === got.inboxAs)) takeByIds(sheet, [got.inbox]);
  }
  return out;
}

export class DoorFiles {
  constructor(private readonly d: DoorFilesDeps) {}

  /** Is a file at [path], or one whose name differs only in case (Windows and macOS disks ignore case)? */
  taken(path: string): boolean {
    if (this.d.exists(path)) return true;
    const low = path.toLowerCase();
    return this.d.known().some((f) => f.toLowerCase() === low);
  }

  /** What the file at [path] holds now. */
  read(path: string): Promise<Uint8Array> { return this.d.files.readBytes(path); }

  /**
   * Writes [bytes] as the new file [path] and reads it back: throws when what is there is not what was written, and
   * when a file is at [path] already (one made since the name was picked is never written over).
   */
  async create(path: string, bytes: Uint8Array): Promise<void> {
    if (this.taken(path)) throw new Error(`${fileLabel(path)} is there already; try again`);
    let ok = false;
    try {
      await this.d.files.writeBytes(path, bytes);
      ok = sameMap(await this.d.files.readBytes(path), bytes);
    } catch { /* told below */ }
    if (ok) return;
    // Nothing half written stays behind (its Nodes would be in two files). No file was there just before, but one can
    // come meanwhile (Syncthing, another tab): only what is no map, or is what this wrote, goes.
    if (this.d.exists(path) && (await this.mineOrBroken(path, bytes))) await this.discard(path).catch(() => {});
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
  async discard(path: string): Promise<void> {
    if (!this.d.files.trash) { this.d.notice(`Forma: ${fileLabel(path)} is not needed any more; move it to the trash yourself`); return; }
    await this.d.files.trash(path);
  }

  /**
   * Puts the branches [b] at the end of the map file [path] and waits until they are written: 'added'; 'there' when
   * that file has them all already; 'failed' (nothing left there) when some are there or they cannot be written.
   */
  async putInto(path: string, b: Branches): Promise<'added' | 'there' | 'failed'> {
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
      editOther(store, (doc) => { addBranches(doc.sheets[0], clone(b)); return true; });
      await store.idle();
      if (store.saver.failures > failed) {
        editOther(store, (doc) => takeByIds(doc.sheets[0], b.topics.map((t) => t.id)).topics.length > 0);
        this.d.notice(`Forma: could not save ${fileLabel(path)}; nothing was moved`);
        return 'failed';
      }
      return 'added';
    } finally {
      this.d.stores.release(store);
    }
  }

  /**
   * The branches of page [path] that Move to… offers under its Inbox (not those whose words are in an .md); null, said,
   * when the page cannot be written.
   */
  async branchesFor(path: string): Promise<BranchItem[] | null> {
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { this.d.notice(`Forma: cannot open ${fileLabel(path)}`); return null; }
    try {
      if (store.readOnly) { this.d.notice(`Forma: ${fileLabel(path)} is a read-only copy; nothing can be moved there`); return null; }
      const root = store.doc.sheets[0].rootTopic;
      return branchList(root, []).filter((b) => b.id !== root.id && b.title.toLowerCase() !== INBOX.toLowerCase() && fileWith(root, b.id) === null);
    } finally {
      this.d.stores.release(store);
    }
  }

  /**
   * Move to… another page: puts what was [sent] into branch [branch] (null: its Inbox) of the map file [path] and waits
   * until it is written. Null, said, when it could not: nothing is left there then.
   */
  async sendInto(path: string, branch: string | null, sent: Sent): Promise<Received | null> {
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { this.d.notice(`Forma: cannot open ${fileLabel(path)}; nothing was moved`); return null; }
    try {
      if (store.readOnly) { this.d.notice(`Forma: ${fileLabel(path)} is a read-only copy; nothing was moved`); return null; }
      const have = idsIn([store.doc.sheets[0].rootTopic]);
      if ([...idsIn(sent.topics)].some((x) => have.has(x))) { this.d.notice(`Forma: ${fileLabel(path)} has some of these Nodes already; nothing was moved`); return null; }
      // Words that are in an .md are not written from here (the list leaves such branches out; the Inbox is checked too).
      const probe = JSON.parse(JSON.stringify(store.doc.sheets[0].rootTopic)) as RawTopic;
      const target = branch ?? inboxOf(probe, { x: 0, y: 0 });
      if (fileWith(probe, target) !== null) { this.d.notice(`Forma: that branch of ${fileLabel(path)} is a Markdown file; pick another one. Nothing was moved`); return null; }
      const failed = store.saver.failures;
      let got: Received | null = null;
      editOther(store, (doc) => { got = receive(doc.sheets[0], branch, sent); return got !== null; });
      const made = got as Received | null;
      if (!made) { this.d.notice(`Forma: that branch of ${fileLabel(path)} is not there any more; nothing was moved`); return null; }
      await store.idle();
      if (store.saver.failures > failed) {
        editOther(store, (doc) => unreceive(doc, made));
        this.d.notice(`Forma: could not save ${fileLabel(path)}; nothing was moved`);
        return null;
      }
      const sheet = store.doc.sheets[0];
      made.lines = linesTo(sheet, made.topics);
      const inbox = made.inbox === null ? null : findTopic(sheet.rootTopic, made.inbox);
      if (inbox) made.inboxAs = bare(inbox);
      return made;
    } finally {
      this.d.stores.release(store);
    }
  }

  /** Are the Nodes [got] still in the map file [path] as they were put there (an Undo takes them out again)? */
  async stillThere(path: string, got: Received): Promise<boolean> {
    if (!(await this.sameThere(path, { topics: got.topics, relationships: [] }))) return false;
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { return false; }
    try {
      // (A line drawn to one of them since would go with them.)
      return linesTo(store.doc.sheets[0], got.topics) === got.lines;
    } finally {
      this.d.stores.release(store);
    }
  }

  /**
   * Takes what [sendInto] put into [path] out again, with the Inbox it made if that is empty then, and waits for the save.
   * False when the file may still hold them.
   */
  async unsend(path: string, got: Received): Promise<boolean> {
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { return false; }
    try {
      if (store.readOnly) return false;
      const failed = store.saver.failures;
      editOther(store, (doc) => unreceive(doc, got));
      await store.idle();
      return store.saver.failures <= failed;
    } finally {
      this.d.stores.release(store);
    }
  }

  /**
   * Puts what was [sent] back where it stood in the map file [path] and waits until it is written: 'back'; 'no' when its
   * place is gone (nothing changed); 'unsaved' when it is back in the map but could not be written.
   */
  async sendBack(path: string, sent: Sent): Promise<'back' | 'no' | 'unsaved'> {
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { return 'no'; }
    try {
      if (store.readOnly) return 'no';
      const failed = store.saver.failures;
      if (!editOther(store, (doc) => giveBack(doc.sheets[0], sent))) return 'no';
      await store.idle();
      return store.saver.failures <= failed ? 'back' : 'unsaved';
    } finally {
      this.d.stores.release(store);
    }
  }

  /** Does the map file [path] hold the branches [b] just as they are (each Node and everything under it)? */
  async sameThere(path: string, b: Branches): Promise<boolean> {
    const there = await this.readFrom(path, b.topics.map((k) => k.id));
    if (!there || there.topics.length !== b.topics.length) return false;
    // (Without what each map counts for itself about an .md that is unfolded in it; a frame from XMind with the ids it gets at the first edit.)
    const plain = (k: RawTopic): string => {
      const copy = JSON.parse(JSON.stringify(k, (key, v: unknown) => (key === OPEN_KEY ? undefined : key === DOC_KEY ? { ...(v as object), seen: undefined } : v))) as RawTopic;
      keepAllSpans(copy);
      forgetGone(copy);
      return canon(copy);
    };
    const mine = new Map<string, string>(b.topics.map((k: RawTopic) => [k.id, plain(k)]));
    return there.topics.every((k) => mine.get(k.id) === plain(k));
  }

  /** What the Nodes [ids] are in the map file [path] now (copies), without taking them; null when the file cannot be opened. */
  async readFrom(path: string, ids: string[]): Promise<Branches | null> {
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
  async takeFrom(path: string, ids: string[]): Promise<boolean> {
    if (!this.d.exists(path)) return false;
    let store: MapStore;
    try { store = await this.d.stores.open(path); } catch { return false; }
    try {
      editOther(store, (doc) => takeByIds(doc.sheets[0], ids).topics.length > 0);
      await store.idle();
    } finally {
      this.d.stores.release(store);
    }
    return true;
  }
}
