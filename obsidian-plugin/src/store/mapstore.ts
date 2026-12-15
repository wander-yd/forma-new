// One map file in memory (docs/design/file-sync.md, N4): the document, its undo and its saving, shared by every view
// that shows the file (tabs, pop-out windows) and by quick capture. Each view keeps only its own selection, typing and
// place on screen (ViewHost). No page, no Obsidian, no timers (FS14): it stays a calculation file.

import type { RawSheet, XmindDoc } from '../xmind';
import { History } from '../edit';
import { writeMap } from '../forma';
import { type Files, SaveQueue } from '../core/files';

/** A view showing the file (a ViewHost). */
export interface StoreView {
  /** Another view is about to edit: hand in the text being typed first, as its own undo step (FS2). */
  settle(): void;
  /** The document changed outside this view (another view's edit or undo, quick capture): draw it again. */
  changed(): void;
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

/** Saves a map into its file, one save after another, the whole file each time. */
export class FileSaver implements Saver {
  private readonly queue: SaveQueue;
  private count = 0;
  private failed = 0;
  /**
   * Set when the file was deleted (or another file took its place): nothing more is written, since a save would make
   * the file again. An edit made after that is reported once, so it is not lost without a word.
   */
  closed = false;
  private toldClosed = false;

  /** [path] changes when the file is renamed; a save writes to where the file is when it runs. */
  constructor(private readonly files: Files, public path: string, private readonly onError: (path: string, err: Error) => void) {
    this.queue = new SaveQueue((e) => { this.failed++; onError(this.path, e); });
  }

  get pending(): number { return this.count; }
  get failures(): number { return this.failed; }

  save(doc: XmindDoc): void {
    if (this.closed) {
      this.failed++;
      if (!this.toldClosed) this.onError(this.path, new Error(`${this.path} was deleted, so this change is not saved`));
      this.toldClosed = true;
      return;
    }
    // The bytes are made now: a later edit does not change what this save writes.
    const bytes = writeMap(doc, extOf(this.path));
    this.count++;
    this.queue.add(async () => {
      try {
        if (!this.closed) await this.files.writeBytes(this.path, bytes);
      } finally {
        this.count--;
      }
    });
  }

  idle(): Promise<void> { return this.queue.idle(); }
}
