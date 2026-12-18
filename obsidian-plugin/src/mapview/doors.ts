// Doors of a map (design docs/design/map-levels.md, LV2): a Node that stands for another Forma file. This keeps how each
// door looks (read from the other files through the app's one index), opens a door's file in the same tab, keeps the
// way this tab came down through doors (for the path above the space and for going up), and makes or removes a door.
// What a door is and what is worked out of it is door.ts; drawing its mark is space/render.ts; a click on the mark is
// space/gestures.ts.

import type { RawTopic, XmindDoc } from '../xmind';
import { findTopic } from '../xmind';
import type { BranchItem } from '../branchpick';
import type { FormaIndex } from '../note/linkindex';
import {
  DoorLook, DoorPeek, UpStep, canBeDoor, clearDoor, doorOf, doorTitle, doorsIn, fileLabel, followTitle, lookOf, peekOf, setDoor, wayUp,
} from '../door';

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

  constructor(private readonly d: DoorsDeps) {}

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
      const doc = this.d.doc();
      if (!f?.peek || !doc || this.d.path() !== here) return;
      const peek = f.peek;
      const title = doorTitle(peek, f.path);
      this.peeks.set(f.path, peek);
      this.d.change(() => {
        const t = findTopic(doc.sheets[0].rootTopic, id);
        if (!t || !(doorOf(t) || canBeDoor(doc.sheets[0].rootTopic, id))) return null;
        setDoor(t, { file: f.path, id: peek.id, seen: title });
        t.title = title;
        return id;
      });
      this.looks.set(id, lookOf(f.path, peek));
      this.d.render();
    }, 'Which Forma file does it open?');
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
}
