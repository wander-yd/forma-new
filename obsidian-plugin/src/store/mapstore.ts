// One map file in memory (docs/design/file-sync.md, N4): the document and its undo, shared by every view that shows the
// file (tabs, pop-out windows) and by quick capture. Each view keeps only its own selection, typing and place on screen
// (ViewHost). Its saving is the Saver it is given (store/saver.ts; for a real file store/filesaver.ts).
// No page, no Obsidian, no timers (FS14): it stays a calculation file.

import type { XmindDoc } from '../xmind';
import { History } from '../edit';
import { speed } from '../core/speedlog';
import { canon } from './merge';
import { LiveSnapshot, type Sheets, type SnapshotTools, reading, roomOfSteps } from './livesnap';
import { TREE_KEY } from '../pagetree';
import { keepDocs } from './docundo';
import { settleSpans } from '../spans';
import { settleLines } from '../connectors';
import { relinkAll } from '../note/keep';
import type { Saver } from './saver';

/** A view showing the file (a ViewHost). */
export interface StoreView {
  /** Another view is about to edit: hand in the text being typed first, as its own undo step (FS2). */
  settle(): void;
  /**
   * The document changed outside this view (another view's edit or undo, quick capture, a newer file): draw it again.
   * [before]: the map before an edit made in no view: this one also writes what the drawing shows the edit made grow (a free frame),
   * and says that it did (a view that draws no map cannot).
   */
  changed(before?: Sheets): boolean | void;
  /** Text is being typed in this view (a newer file waits until it is handed in, FS11). */
  readonly typing: boolean;
}

/** The selection an undo step keeps for an edit made outside any view: the view that undoes keeps its own. */
export const OUTSIDE = '';

export class MapStore {
  /** Undo and redo for the file, not for one view (FS3): undo in one tab takes back an edit made in another. */
  readonly history: History;
  private readonly views = new Set<StoreView>();
  /** True while views hand in their typing, so a view that edits from there does not ask the others again. */
  private settling = false;

  /** The views are drawing an undo or redo step now. */
  stepping = false;

  /** The changes of [follow], oldest first; an undo step says how many of them its snapshot has. */
  private follows: ((sheets: XmindDoc['sheets']) => boolean)[] = [];

  /** The map as a snapshot, kept true by a walk of the map each time it is asked for (I7b). */
  private readonly live: LiveSnapshot;

  /**
   * [fuseWent]: a snapshot was found different from the map, so this file is back on the old, slower undo
   * (store/livesnap.ts). [tools]: only the tests give them.
   */
  constructor(public doc: XmindDoc, readonly saver: Saver, fuseWent?: (why: string) => void, tools?: SnapshotTools) {
    this.history = new History();
    this.live = new LiveSnapshot((why) => {
      speed.add('snapshot fuse', 0, why);
      fuseWent?.(why);
      // A save from before may have been handed a snapshot that was not the map: the map as it is now is written again,
      // the old way (its text, made at once). An edit under way saves once more when it is done.
      if (!this.saver.readOnly) this.saver.save(this.doc);
    }, tools);
  }

  /**
   * The map as it is now: frozen, and the very same object as last time when nothing changed since. The one place that
   * says whether the map changed (an edit compares the snapshot before with the one after), and what an undo step keeps.
   */
  snapshot(): Sheets { return this.live.take(this.doc.sheets); }

  /**
   * The file is being hidden or closed: the map is compared with its snapshot now if it was not since snapshots were
   * taken (store/livesnap.ts verify). Does nothing in most calls; never changes the map.
   */
  verify(): void { this.live.verify(this.doc.sheets); }

  /** The ms spent on snapshots since this was last asked (the speed report). */
  walked(): number { return this.live.walked(); }

  /** Why undo went back to the old way for this file, or null (the speed report). */
  get fuseWent(): string | null { return this.live.tripped; }

  /** How the undo steps are kept: about how many bytes they take beyond the map itself (the speed report). */
  undoRoom(): number { return roomOfSteps(this.history.snapshots, this.snapshot()); }

  /** Moves with every change of the document (an edit, undo, redo, an outside edit, a reload): what is made from the document may be kept while it stays (Q7). */
  revision = 0;

  /** The size of the file as last read or written (bytes); null when not known. */
  get fileBytes(): number | null { return (this.saver as { known?: Uint8Array | null }).known?.length ?? null; }

  /** The views showing the file now. */
  get viewCount(): number { return this.views.size; }

  /** Can something be taken back, or done again? */
  get undoable(): boolean { return this.history.canUndo || this.history.canRedo; }

  /** Is text being typed in a view of the file? */
  get typing(): boolean { return [...this.views].some((v) => v.typing); }

  /** A conflict copy: what is changed here is not saved (FS16); the views say so. */
  get readOnly(): boolean { return this.saver.readOnly === true; }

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
    this.revision++;
    const had = this.history.canUndo || this.history.canRedo;
    this.restartUndo();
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

  /** One undo step: the map as it was before the edit ([before], from snapshot()), and what was selected then. */
  record(before: Sheets, selected: string | null): void {
    this.revision++;
    this.history.record(this.live.keep(before), selected, this.follows.length);
  }

  /**
   * The document changed by following something elsewhere (a door's title, X4): no undo step, and the redo steps stay.
   * Call changed() after it, as after record(). An undo that goes back before it brings the old words back; the next
   * read of the other file takes them again.
   */
  derived(): void { this.revision++; }

  /**
   * [change] follows files that moved (the paths in the map's links, moves/links.ts): no undo step, and the map is
   * saved. An undo to a step from before gets the same change, or its links would lead nowhere again. Whether anything
   * was changed.
   */
  follow(change: (sheets: XmindDoc['sheets']) => boolean): boolean {
    this.settle(null);
    this.followSteps(change);
    if (!change(this.doc.sheets)) return false;
    this.derived();
    this.changed(null);
    return true;
  }

  /** The same for a map that has nothing to be changed now: what is only in a step (a Node that was deleted) gets it. */
  followSteps(change: (sheets: XmindDoc['sheets']) => boolean): void { if (this.undoable) this.follows.push(change); }

  /**
   * The text of an .md that the map shows came from outside (EM2): the views draw it. No undo step and no save: the
   * file has it. The undo steps stay; one from before leaves that text alone (keepDocs).
   */
  shown(): void {
    this.revision++;
    for (const v of [...this.views]) v.changed();
  }

  /** [from] changed the document (null: no view did): the other views draw it again, and the file is saved (FS4). */
  changed(from: StoreView | null, before?: Sheets): void {
    this.revision++;
    // (One view is enough to write what grew: the others draw it.)
    let grown = before;
    for (const v of [...this.views]) if (v !== from && v.changed(grown) === true) grown = undefined;
    // The map as it is now (after the edit's settling): one more walk, and no text of it before the frame (I7c).
    this.saver.save(this.doc, this.live.keep(this.snapshot()));
  }

  /** Takes the last step back (or does it again, [redo]); what was selected then, or undefined when there was none. */
  step(redo: boolean, selected: string | null): { selected: string | null } | undefined {
    if (!(redo ? this.history.canRedo : this.history.canUndo)) return undefined;
    const now = this.live.keep(this.snapshot());
    const r = redo ? this.history.redo(now, selected, this.follows.length) : this.history.undo(now, selected, this.follows.length);
    if (!r) return undefined;
    // The page's place in the page list is no undo step (page-tree.md §5): it stays as it is now whatever is taken back.
    const place = this.doc.sheets[0]?.rootTopic?.[TREE_KEY];
    // The step's snapshot stays as it is (it may be put back again); the map is a copy of it that can be changed.
    const till = this.doc.sheets;
    this.doc.sheets = this.live.thaw(r.snap);
    this.live.put(r.snap);
    keepDocs(this.doc.sheets, till); // the text of an .md changed elsewhere since that step is no part of it (EM2)
    keepPlace(this.doc, place);
    for (const change of this.follows.slice(r.follows)) change(this.doc.sheets);
    this.revision++;
    return { selected: r.selected };
  }

  /**
   * An edit made outside any view (quick capture into a map, or its Undo): [edit] changes the document and says whether
   * it did. One undo step; the views draw it again and the file is saved. Returns whether anything changed.
   */
  edit(edit: (doc: XmindDoc) => boolean): boolean {
    this.settle(null);
    const before = this.snapshot();
    if (!edit(this.doc) || this.snapshot() === before) return false;
    settleSpans(this.doc.sheets[0].rootTopic, reading(before)[0].rootTopic); // as every edit of a view (viewhost.ts)
    relinkAll(this.doc.sheets[0]);
    settleLines(this.doc.sheets[0], reading(before)[0]);
    this.record(before, OUTSIDE);
    this.changed(null, before);
    return true;
  }

  /**
   * The undo and redo of this map start again from the map as it is (as after a newer file is read from disk). For what
   * changed in the file from outside the undo: Nodes moved to or from another file (mapview/doors.ts).
   */
  restartUndo(): void {
    this.history.clear();
    this.follows = [];
  }

  /** Names the file after the central Node once, and from then on it follows (FN13). */
  nameFileAfterRoot(): void { this.saver.nameAfterRoot?.(); }

  /** The map as its file has it (the .md files it shows folded away, EM2): the map itself when it shows none. */
  fileDoc(): XmindDoc {
    const sheets = this.saver.asFile?.(this.doc.sheets) ?? this.doc.sheets;
    return sheets === this.doc.sheets ? this.doc : { ...this.doc, sheets };
  }

  /** Resolves once every save asked for so far has finished. */
  idle(): Promise<void> { return this.saver.idle(); }

  /** Writes what waits for the next frame now. */
  flush(): void { this.saver.flush?.(); }
}

/** Puts the page-list place [place] (as the map had it before an undo or redo; undefined: none) back on the root of [doc]. */
function keepPlace(doc: XmindDoc, place: unknown): void {
  const root = doc.sheets[0]?.rootTopic;
  if (!root || canon(root[TREE_KEY]) === canon(place)) return;
  if (place === undefined) delete root[TREE_KEY];
  else root[TREE_KEY] = JSON.parse(JSON.stringify(place));
}

/**
 * Sets the page-list place of the map [store] holds ([mark] null: none) as a change that follows from elsewhere (the
 * page list, page-tree.md §5): no undo step, and an undo or redo keeps it. The views draw it and the file is saved.
 * Whether anything changed.
 */
export function setPlace(store: MapStore, mark: Record<string, unknown> | null): boolean {
  store.settle(null);
  const root = store.doc.sheets[0]?.rootTopic;
  if (!root || canon(root[TREE_KEY] ?? null) === canon(mark)) return false;
  if (mark === null) delete root[TREE_KEY];
  else root[TREE_KEY] = JSON.parse(JSON.stringify(mark));
  store.derived();
  store.changed(null);
  return true;
}
