// One map file in memory (docs/design/file-sync.md, N4): the document, its undo and its saving, shared by every view
// that shows the file (tabs, pop-out windows) and by quick capture. Each view keeps only its own selection, typing and
// place on screen (ViewHost). Saving checks the disk first and a newer file from elsewhere is read in (N5, FS5-FS11).
// No page, no Obsidian, no timers (FS14): it stays a calculation file.

import type { RawSheet, XmindDoc } from '../xmind';
import { History } from '../edit';
import { readMap, writeMap } from '../forma';
import { type Files, SaveQueue } from '../core/files';

/** A view showing the file (a ViewHost). */
export interface StoreView {
  /** Another view is about to edit: hand in the text being typed first, as its own undo step (FS2). */
  settle(): void;
  /** The document changed outside this view (another view's edit or undo, quick capture, a newer file): draw it again. */
  changed(): void;
  /** Text is being typed in this view (a newer file waits until it is handed in, FS11). */
  readonly typing: boolean;
}

/** Where the document goes when it changed. */
export interface Saver {
  save(doc: XmindDoc): void;
  /** Resolves once every save asked for so far has finished (or failed). */
  idle(): Promise<void>;
  /** Saves asked for and not finished yet. */
  readonly pending: number;
  /** Saves that failed so far (so a caller that waited with idle() can tell whether its edit reached the file). */
  readonly failures: number;
  /** Looks at the file on disk (FS8): a newer version from elsewhere is read in. */
  check?(): void;
  /** Typing ended in a view: a check that waited for it runs now (FS11). */
  typingEnded?(): void;
}

/** The selection an undo step keeps for an edit made outside any view: the view that undoes keeps its own. */
export const OUTSIDE = '';

export class MapStore {
  /** Undo and redo for the file, not for one view (FS3): undo in one tab takes back an edit made in another. */
  readonly history = new History();
  private readonly views = new Set<StoreView>();
  /** True while views hand in their typing, so a view that edits from there does not ask the others again. */
  private settling = false;

  constructor(public doc: XmindDoc, readonly saver: Saver) {}

  /** The views showing the file now. */
  get viewCount(): number { return this.views.size; }

  /** Is text being typed in a view of the file? */
  get typing(): boolean { return [...this.views].some((v) => v.typing); }

  /** Looks at the file on disk now (a tab came back, the app came to the front, the vault says it changed: FS8). */
  check(): void { this.saver.check?.(); }

  /** A view finished typing. */
  typingEnded(): void { this.saver.typingEnded?.(); }

  /**
   * The file's newer version [next], read from disk, replaces the document (FS10): the same document object, so the
   * views keep their place on screen; every view draws it again. Undo is cleared (an undo would put back the older
   * map over the other device's change). Returns whether there was undo to lose.
   */
  reload(next: XmindDoc): boolean {
    this.doc.sheets = next.sheets;
    this.doc.entries = next.entries;
    const had = this.history.canUndo || this.history.canRedo;
    this.history.clear();
    for (const v of [...this.views]) v.changed();
    return had;
  }

  attach(view: StoreView): void { this.views.add(view); }
  detach(view: StoreView): void { this.views.delete(view); }

  /** Before an edit from [from] (null: from no view): every other view hands in what it is typing. */
  settle(from: StoreView | null): void {
    if (this.settling) return;
    this.settling = true;
    try {
      for (const v of [...this.views]) if (v !== from) v.settle();
    } finally {
      this.settling = false;
    }
  }

  /** One undo step: [sheets] as they were before the edit, and what was selected then. */
  record(sheets: RawSheet[], selected: string | null): void {
    this.history.record(sheets, selected);
  }

  /** [from] changed the document (null: no view did): the other views draw it again, and the file is saved (FS4). */
  changed(from: StoreView | null): void {
    for (const v of [...this.views]) if (v !== from) v.changed();
    this.saver.save(this.doc);
  }

  /** Takes the last step back (or does it again, [redo]); what was selected then, or undefined when there was none. */
  step(redo: boolean, selected: string | null): { selected: string | null } | undefined {
    const r = redo ? this.history.redo(this.doc.sheets, selected) : this.history.undo(this.doc.sheets, selected);
    if (!r) return undefined;
    this.doc.sheets = r.sheets;
    return { selected: r.selected };
  }

  /**
   * An edit made outside any view (quick capture into a map, or its Undo): [edit] changes the document and says whether
   * it did. One undo step; the views draw it again and the file is saved. Returns whether anything changed.
   */
  edit(edit: (doc: XmindDoc) => boolean): boolean {
    this.settle(null);
    const before = JSON.stringify(this.doc.sheets);
    if (!edit(this.doc) || JSON.stringify(this.doc.sheets) === before) return false;
    this.record(JSON.parse(before) as RawSheet[], OUTSIDE);
    this.changed(null);
    return true;
  }

  /** Resolves once every save asked for so far has finished. */
  idle(): Promise<void> { return this.saver.idle(); }
}

const extOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1).toLowerCase();
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const two = (n: number): string => String(n).padStart(2, '0');
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/**
 * Where Forma puts its own conflict copy of the map at [path] (FS9, N5): beside it, "Life (conflict 2026-12-15 1312).forma";
 * [n] > 1 for a second copy made in the same minute.
 */
export function conflictPath(path: string, at: Date, n = 1): string {
  const dot = path.lastIndexOf('.');
  const stamp = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}${two(at.getMinutes())}`;
  return `${path.slice(0, dot)} (conflict ${stamp})${n > 1 ? ` ${n}` : ''}${path.slice(dot)}`;
}

/** What a FileSaver needs: how to tell the person something, and the time (for the name of a conflict copy). */
export interface SaverOptions {
  tell: (path: string, message: string) => void;
  now?: () => Date;
}

/**
 * Saves a map into its file, one step after another, the whole file each time. Before writing it reads the file and
 * compares it with what Forma last read or wrote there (FS5, FS6): when they differ the file came from elsewhere
 * (Syncthing, another app) and is not written over. Checks (FS8) run in the same queue, so they never cross a save.
 */
export class FileSaver implements Saver {
  private readonly queue: SaveQueue;
  /** Saves queued and not finished (edits here that the file may not have yet). */
  private count = 0;
  /** Checks queued and not finished. */
  private checks = 0;
  private failed = 0;
  /** The bytes Forma last read from or wrote to the file (FS6); null before the first read. */
  known: Uint8Array | null = null;
  /** The store this saves (set by the store's maker). */
  store: MapStore | null = null;
  /** Bumped when the map was replaced by a newer file: a save waiting from before has an older map and is dropped. */
  private generation = 0;
  /** The file on disk cannot be read: nothing is saved over it until it can (FS10). */
  private broken = false;
  /** Edits made while nothing could be saved (the file unreadable): they go into a conflict copy when it is readable. */
  private unsaved = false;
  /** A check found a newer file while text was being typed: it runs again when the typing ends (FS11). */
  private waiting = false;
  /**
   * Set when the file was deleted (or another file took its place): nothing more is written, since a save would make
   * the file again. An edit made after that is reported once, so it is not lost without a word.
   */
  closed = false;
  private toldClosed = false;
  private readonly tell: (path: string, message: string) => void;
  private readonly now: () => Date;

  /** [path] changes when the file is renamed; a save writes to where the file is when it runs. */
  constructor(private readonly files: Files, public path: string, options: SaverOptions) {
    this.tell = options.tell;
    this.now = options.now ?? (() => new Date());
    this.queue = new SaveQueue((e) => { this.failed++; this.tell(this.path, `save failed: ${e.message}`); });
  }

  /** Saves and checks not finished (the store is kept until they are). */
  get pending(): number { return this.count + this.checks; }
  get failures(): number { return this.failed; }

  save(doc: XmindDoc): void {
    if (this.closed) {
      this.failed++;
      this.unsaved = true; // if the file comes back (Syncthing may delete and make it again), this goes into a copy
      if (!this.toldClosed) this.tell(this.path, `${this.path} was deleted, so this change is not saved`);
      this.toldClosed = true;
      return;
    }
    // The bytes are made now: a later edit does not change what this save writes.
    const bytes = writeMap(doc, extOf(this.path));
    const generation = this.generation;
    this.count++;
    this.queue.add(async () => {
      try {
        // A save from before the map was replaced by a newer file holds an older map: its edit is in the conflict copy.
        if (this.closed || generation !== this.generation) this.failed++;
        else await this.write(bytes);
      } finally {
        this.count--;
      }
    });
  }

  check(): void {
    if (this.closed) return;
    this.checks++;
    this.queue.add(async () => {
      try {
        await this.look();
      } finally {
        this.checks--;
      }
    });
  }

  /** The file came back after a delete (Syncthing may replace a file by deleting it and making it again). */
  reopen(): void {
    this.closed = false;
    this.toldClosed = false;
  }

  typingEnded(): void {
    if (!this.waiting) return;
    this.waiting = false;
    this.check();
  }

  idle(): Promise<void> { return this.queue.idle(); }

  /** One save: written only when the disk still has what Forma last knew there (FS5). */
  private async write(bytes: Uint8Array): Promise<void> {
    const disk = await this.disk();
    if (disk !== null && this.known !== null && !same(disk, this.known)) {
      // Written over from elsewhere since (or unreadable): this edit (and any after it) is not on disk. A caller
      // waiting for its save (quick capture) learns it did not go in.
      this.failed++;
      if (this.store?.typing) {
        // FS11: not under the typing; it goes in with what is typed when the editor closes.
        this.unsaved = true;
        this.waiting = true;
        return;
      }
      await this.newer(disk, true);
      return;
    }
    await this.files.writeBytes(this.path, bytes);
    this.known = bytes;
    this.broken = false;
    this.unsaved = false;
  }

  /** A check (FS7, FS8): our own write, or nothing new, is left alone; a newer file is read in. */
  private async look(): Promise<void> {
    const disk = await this.disk();
    if (disk === null) return;
    if (this.known !== null && same(disk, this.known)) {
      // The file is what Forma last knew (again, after being unreadable): edits that could not be saved meanwhile go in.
      this.broken = false;
      if (this.unsaved && this.store) {
        this.unsaved = false;
        this.save(this.store.doc);
      }
      return;
    }
    if (this.store?.typing) {
      this.waiting = true; // FS11: not under the typing
      return;
    }
    // Saves queued behind this check hold edits made here that the file does not have.
    await this.newer(disk, this.count > 0);
  }

  /**
   * The file on disk is a newer version from elsewhere ([disk]). [local]: edits made here are not in the file. Until
   * N5b merges the two, the safe way out: the file keeps the other version, ours goes into a conflict copy beside it,
   * and the map shows the other version (FS9, FS10).
   */
  private async newer(disk: Uint8Array, local: boolean): Promise<void> {
    const store = this.store;
    if (!store) return;
    let next: XmindDoc;
    try {
      next = readMap(disk);
    } catch (e) {
      if (!this.broken) this.tell(this.path, `${nameOf(this.path)} was changed elsewhere and cannot be read (${(e as Error).message}). Forma will not save it until it can.`);
      this.broken = true;
      if (local) this.unsaved = true;
      return;
    }
    this.broken = false;
    let copy: string | null = null;
    if (local || this.unsaved) {
      copy = await this.freeCopyPath();
      await this.files.writeBytes(copy, writeMap(store.doc, extOf(this.path)));
      this.unsaved = false;
    }
    this.generation++;
    this.known = disk;
    const hadUndo = store.reload(next);
    const name = nameOf(this.path);
    if (copy !== null) this.tell(this.path, `${name} was changed elsewhere while you edited it here. It now shows that version; yours is saved as ${nameOf(copy)}.`);
    else if (hadUndo) this.tell(this.path, `${name} was changed elsewhere and is updated. Its undo history is cleared.`);
  }

  /** A conflict copy name no file has yet. */
  private async freeCopyPath(): Promise<string> {
    const at = this.now();
    for (let n = 1; ; n++) {
      const p = conflictPath(this.path, at, n);
      if (!(await this.files.exists(p))) return p;
    }
  }

  /** The file's bytes now, or null when it is not there (deleted or moved: the vault's events handle that). */
  private async disk(): Promise<Uint8Array | null> {
    try {
      return await this.files.readBytes(this.path);
    } catch {
      return null;
    }
  }
}
