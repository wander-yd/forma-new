// One map file in memory (docs/design/file-sync.md, N4): the document, its undo and its saving, shared by every view
// that shows the file (tabs, pop-out windows) and by quick capture. Each view keeps only its own selection, typing and
// place on screen (ViewHost). Saving checks the disk first and a newer file from elsewhere is read in (N5, FS5-FS11);
// when both this device and the other one changed the map, the two are merged into one (N5b, §7).
// No page, no Obsidian, no timers (FS14): it stays a calculation file.

import type { RawSheet, RawTopic, XmindDoc } from '../xmind';
import { History } from '../edit';
import { otherFiles, packMap, readMap, snapshotMap, writeMap } from '../forma';
import { speed } from '../core/speedlog';
import { type Files, SaveQueue } from '../core/files';
import { type Clash, type Side, canon, mergeMaps } from './merge';
import { type Kept, LiveSnapshot, type Sheets, type SnapshotTools, reading, roomOfSteps } from './livesnap';
import { MemoryVersions, type Versions, conflictOriginal, conflictPath, joinChains, newSaveId, savesOf, setSaves, syncOriginal } from './saves';
import type { Draft, Drafts } from './drafts';
import { cleanName, fileNameFor, follows, joinNames, namesOf, olderName, raceWinner, sameName, setNames, withName } from './filename';
import { isPage } from '../page';
import { TREE_KEY } from '../pagetree';
import { DOC_KEY, openOf } from '../dockey';
import { keepDocs } from './docundo';
import { MapDocs, type NotWritten } from './mapdocs';
import { docTopics, placesOf } from './fold';
import type { MdFiles } from './mdfile';
import { settleSpans } from '../spans';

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
  /**
   * [doc] changed and is to be written. [sheets]: its sheets as they are now, as a frozen snapshot (their text once the
   * fuse went): what is written, made into text only when the bytes are, after the frame (I7c). Left out: the text is
   * made from [doc] at once (the way before I7c; saves that are not an edit's still come this way).
   */
  save(doc: XmindDoc, sheets?: Kept): void;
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
  /** A conflict copy: shown, never saved (FS16). */
  readonly readOnly?: boolean;
  /** Names the file after the central Node once, whatever it is called now (FN13). */
  nameAfterRoot?(): void;
  /** Writes what waits for the next frame now (the file is closing, hidden, or the app is quitting). */
  flush?(): void;
  /** Sheets in memory as a file has them (the .md files they show folded away, EM2). */
  asFile?(sheets: RawSheet[]): RawSheet[];
  /** Is it known that the .md that [t] shows is not there (EM3)? */
  docGone?(t: RawTopic): boolean;
  /** Topic [id] shows no .md any more: its words are in the map and saved (EM3). */
  forgetDoc?(id: string): void;
}

/**
 * The moment after the screen was drawn (Q2): a save only takes a snapshot of the map when the edit is made, and
 * makes its text, compresses and writes it once next() has come. release() brings every waiting one at once (closing, hiding, quitting,
 * or someone waiting for the saves). No page here: the Obsidian side makes the real one (obsidian/framegate.ts).
 */
export interface FrameGate {
  /** Resolves after the next frame has been drawn (at once when no page waits for one). */
  next(): Promise<void>;
  /** Resolves every next() that is waiting now. */
  release(): void;
}

/** No waiting: the save goes on at once (tests, and anywhere no screen is drawn). */
export const noFrame: FrameGate = { next: () => Promise.resolve(), release: () => {} };

/** The selection an undo step keeps for an edit made outside any view: the view that undoes keeps its own. */
export const OUTSIDE = '';

export class MapStore {
  /** Undo and redo for the file, not for one view (FS3): undo in one tab takes back an edit made in another. */
  readonly history: History;
  private readonly views = new Set<StoreView>();
  /** True while views hand in their typing, so a view that edits from there does not ask the others again. */
  private settling = false;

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

  /** One undo step: the map as it was before the edit ([before], from snapshot()), and what was selected then. */
  record(before: Sheets, selected: string | null): void {
    this.revision++;
    this.history.record(this.live.keep(before), selected);
  }

  /**
   * The document changed by following something elsewhere (a door's title, X4): no undo step, and the redo steps stay.
   * Call changed() after it, as after record(). An undo that goes back before it brings the old words back; the next
   * read of the other file takes them again.
   */
  derived(): void { this.revision++; }

  /**
   * The text of an .md that the map shows came from outside (EM2): the views draw it. No undo step and no save: the
   * file has it. The undo steps stay; one from before leaves that text alone (keepDocs).
   */
  shown(): void {
    this.revision++;
    for (const v of [...this.views]) v.changed();
  }

  /** [from] changed the document (null: no view did): the other views draw it again, and the file is saved (FS4). */
  changed(from: StoreView | null): void {
    this.revision++;
    for (const v of [...this.views]) if (v !== from) v.changed();
    // The map as it is now (after the edit's settling): one more walk, and no text of it before the frame (I7c).
    this.saver.save(this.doc, this.live.keep(this.snapshot()));
  }

  /** Takes the last step back (or does it again, [redo]); what was selected then, or undefined when there was none. */
  step(redo: boolean, selected: string | null): { selected: string | null } | undefined {
    if (!(redo ? this.history.canRedo : this.history.canUndo)) return undefined;
    const now = this.live.keep(this.snapshot());
    const r = redo ? this.history.redo(now, selected) : this.history.undo(now, selected);
    if (!r) return undefined;
    // The page's place in the page list is no undo step (page-tree.md §5): it stays as it is now whatever is taken back.
    const place = this.doc.sheets[0]?.rootTopic?.[TREE_KEY];
    // The step's snapshot stays as it is (it may be put back again); the map is a copy of it that can be changed.
    const till = this.doc.sheets;
    this.doc.sheets = this.live.thaw(r.snap);
    this.live.put(r.snap);
    keepDocs(this.doc.sheets, till); // the text of an .md changed elsewhere since that step is no part of it (EM2)
    keepPlace(this.doc, place);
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
    this.record(before, OUTSIDE);
    this.changed(null);
    return true;
  }

  /**
   * The undo and redo of this map start again from the map as it is (as after a newer file is read from disk). For what
   * changed in the file from outside the undo: Nodes moved to or from another file (mapview/doors.ts).
   */
  restartUndo(): void { this.history.clear(); }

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

const extOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1).toLowerCase();
/** The same bytes? A plain loop: Array.every is about eight times slower on a 50 KB file. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a === b) return true;
  const n = a.length;
  if (n !== b.length) return false;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}
const same = sameBytes;
const kb = (n: number): string => `${(n / 1024).toFixed(0)} KB`;
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The central Node's words as a file name is made from them, and as they were made before (see oldRootTitle). */
interface TitleWords { now: string; old: string }

/**
 * What a FileSaver needs: how to tell the person something, the time (an edit's time, the name of a conflict copy),
 * the versions this device keeps (the base of a merge) and how to make a save id.
 */
export interface SaverOptions {
  tell: (path: string, message: string) => void;
  now?: () => Date;
  versions?: Versions;
  newId?: () => string;
  /** The central Node's plain words of a document (FN5). Left out: the file is never renamed after its Node. */
  rootTitle?: (doc: XmindDoc) => string;
  /** The same words as an earlier rule made them: a file named that way still follows (choice A). */
  oldRootTitle?: (doc: XmindDoc) => string;
  /** Waits for the screen to be drawn before a save is compressed and written (Q2). Left out: no wait. */
  frame?: FrameGate;
  /** Is the setting "File name follows the central Node" on (FN13)? Left out: on. */
  follow?: () => boolean;
  /** The file was renamed here from [from] to [to] (FN14): whoever keeps files by path moves it too. */
  moved?: (from: string, to: string) => void;
  /**
   * Forma starts ([on]) or ends renaming the file from [from] to [to]: the vault's rename event that comes meanwhile is
   * Forma's own, not one made by hand (a page's title takes a name given by hand, PG2).
   */
  renaming?: (from: string, to: string, on: boolean) => void;
  /** The .md files that open maps show (EM2). Left out: a map that shows some keeps them folded, by name only. */
  md?: MdFiles;
  /** Where the map is kept when the page goes with a save not finished (the web version). Left out: nothing is kept. */
  drafts?: Drafts;
}

/**
 * Saves a map into its file, one step after another, the whole file each time. Before writing it reads the file and
 * compares it with what Forma last read or wrote there (FS5, FS6): when they differ the file came from elsewhere
 * (Syncthing, another app) and is not written over: it is read in, and merged with what was changed here (N5b).
 * Checks (FS8) and Syncthing's conflict copies (FS12) run in the same queue, so they never cross a save.
 */
export class FileSaver implements Saver {
  private readonly queue: SaveQueue;
  /** Saves queued and not finished (edits here that the file may not have yet). */
  private count = 0;
  /** The maps of the saves queued now, with the [generation] they are from (EM2; see drop). */
  private readonly waitingSaves: { snap: Stamped; generation: number }[] = [];
  /** A queued save is running now (it is one of [count]). */
  private saving = false;
  /** Checks queued and not finished. */
  private checks = 0;
  private failed = 0;
  /** The bytes Forma last read from or wrote to the file (FS6); null before the first read. */
  known: Uint8Array | null = null;
  /** The bytes last read from the file (not written here): the base of a merge when no save id is shared (an .xmind). */
  private outside: Uint8Array | null = null;
  /** When the map was last changed here (ms): against the file's time, it says which side changed last. */
  private editedAt = 0;
  /** The store this saves (set by the store's maker). */
  store: MapStore | null = null;
  /** The .md files the map shows (EM2); they do nothing in a map that shows none. */
  private readonly docs: MapDocs | null;
  /** The map in [known], read back (only for a map that shows .md files). */
  private onDisk: { bytes: Uint8Array; doc: XmindDoc } | null = null;
  /** Which file held the words of each Node when the files were last written or read (fold.ts placesOf); null: no .md shown. */
  private places: Map<string, string> | null = null;
  /** Bumped when the map was replaced by a newer file: a save waiting from before has an older map and is dropped. */
  private generation = 0;
  /** The file on disk cannot be read: nothing is saved over it until it can (FS10). */
  private broken = false;
  /** Edits made while nothing could be saved (the file unreadable or gone): merged in when the file can be read. */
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
  private readonly versions: Versions;
  private readonly newId: () => string;
  private readonly rootTitle?: (doc: XmindDoc) => string;
  private readonly oldRootTitle?: (doc: XmindDoc) => string;
  private readonly follow: () => boolean;
  private readonly moved?: (from: string, to: string) => void;
  private readonly renaming?: (from: string, to: string, on: boolean) => void;
  private readonly frame: FrameGate;
  private readonly drafts?: Drafts;
  /** How many times the map was kept for a page that may go (a draft is forgotten only if no newer one was kept). */
  private stashes = 0;
  /** The central Node's words as last read, saved or merged here (null before the file is read). */
  private titleSeen: TitleWords | null = null;
  /** The words they were before the title changes made here that are not renamed for yet (null: none). */
  private titleBefore: TitleWords | null = null;
  /** The words in the file as last written by a save from here. */
  private writtenTitle: TitleWords = { now: '', old: '' };
  /** Title-changing saves queued whose rename step has not run (the last one renames, FN3). */
  private titleSaves = 0;
  /**
   * The file is a copy of another map file made on purpose (Obsidian's Make a copy): the names it carries are the
   * original's. The next save starts its own list, so it never looks like the original renamed (FN11).
   */
  private copied = false;
  /**
   * The path a page was renamed to by hand while text was being typed in it (FS11): its title takes that name when the
   * typing ends (PG2). Null: none waits.
   */
  private nameWaits: string | null = null;

  /** [path] changes when the file is renamed; a save writes to where the file is when it runs. */
  constructor(private readonly files: Files, public path: string, options: SaverOptions) {
    this.tell = options.tell;
    this.now = options.now ?? (() => new Date());
    this.versions = options.versions ?? new MemoryVersions();
    this.newId = options.newId ?? newSaveId;
    this.rootTitle = options.rootTitle;
    this.oldRootTitle = options.oldRootTitle;
    this.follow = options.follow ?? (() => true);
    this.moved = options.moved;
    this.renaming = options.renaming;
    this.frame = options.frame ?? noFrame;
    this.drafts = options.drafts;
    this.docs = options.md ? new MapDocs(options.md, {
      sheets: () => this.store?.doc.sheets ?? [],
      ask: () => this.check(),
      moved: () => { this.store?.settle(null); this.store?.changed(null); },
    }) : null;
    this.queue = new SaveQueue((e) => { this.failed++; this.tell(this.path, `save failed: ${e.message}`); });
  }

  /** Saves waiting behind what runs now: edits the files do not have. */
  private get queued(): number { return this.count - (this.saving ? 1 : 0); }
  /** Saves and checks not finished (the store is kept until they are). */
  get pending(): number { return this.count + this.checks; }
  get failures(): number { return this.failed; }

  /** The file was read (when the map was opened): what is on disk now, and a version this device keeps. */
  read(bytes: Uint8Array, doc: XmindDoc): void {
    this.known = bytes;
    this.outside = bytes;
    this.keep(doc, bytes, true);
    this.sawTitle(doc);
  }

  /**
   * After read(): is the file a copy of another map file? Its names say it was last saved under another name; when a
   * file of that name is beside it with the same central Node, it is a copy (made by hand, or by Obsidian's Make a
   * copy), not the map renamed. Done before the map is handed out, so no save can carry the original's names first.
   */
  async lineage(doc: XmindDoc): Promise<void> {
    const names = namesOf(doc);
    const own = nameOf(this.path);
    if (extOf(this.path) !== 'forma' || names.length === 0 || names[0] === own) return;
    const other = this.path.slice(0, this.path.lastIndexOf('/') + 1) + names[0];
    if (other === this.path) return;
    try {
      if (rootIdOf(readMap(await this.files.readBytes(other))) === rootIdOf(doc)) this.copied = true;
    } catch {
      // no such file (the map was renamed while closed, here or on the other device): its names go on
    }
  }

  private titleOf(doc: XmindDoc): TitleWords {
    const now = this.rootTitle?.(doc) ?? '';
    return { now, old: this.oldRootTitle?.(doc) ?? now };
  }

  /** The map was read, or came from outside or a merge: its title is not one changed here (FN2); nothing renames for it. */
  private sawTitle(doc: XmindDoc): void {
    if (!this.rootTitle) return;
    this.titleSeen = this.titleOf(doc);
    this.writtenTitle = this.titleSeen;
    this.titleBefore = null;
  }

  save(doc: XmindDoc, sheets?: Kept): void {
    this.editedAt = this.now().getTime();
    if (this.closed) {
      this.failed++;
      this.unsaved = true; // if the file comes back (Syncthing may delete and make it again), this is merged in
      if (!this.toldClosed) this.tell(this.path, `${this.path} was deleted, so this change is not saved`);
      this.toldClosed = true;
      return;
    }
    // The map is taken now (its frozen snapshot, the save id, the names): a later edit does not change what this save
    // writes. Making its text and compressing it wait until the screen has been drawn (Q2, I7c).
    const snap = this.stamp(doc, sheets);
    const frame = this.frame.next();
    const generation = this.generation;
    // A title changed here (FN1): its words, and the rename step queued behind the write.
    const title = this.rootTitle && this.titleSeen !== null ? this.titleOf(doc) : null;
    const titleChanged = title !== null && (title.now !== this.titleSeen?.now || title.old !== this.titleSeen.old);
    if (titleChanged) {
      this.titleBefore ??= this.titleSeen;
      this.titleSeen = title;
      this.titleSaves++;
    }
    this.count++;
    this.waitingSaves.push({ snap, generation });
    this.queue.add(async () => {
      this.saving = true;
      this.waitingSaves.shift();
      try {
        await frame; // the edit is drawn; the queue keeps the saves in order meanwhile
        if (this.closed) {
          // The file went away after this save was asked for: not saved, and merged in if the file comes back.
          this.failed++;
          this.unsaved = true;
          if (!this.toldClosed) this.tell(this.path, `${this.path} was deleted, so this change is not saved`);
          this.toldClosed = true;
        } else if (generation === this.generation) {
          // made into text and compressed here, after the frame
          if ((await this.writeStamped(snap)) && title !== null) this.writtenTitle = title; // the file has these words now
        } // else a save from before the map was merged with a newer file: its edit is in the merged map, already written
      } finally {
        this.saving = false;
        this.count--;
      }
    });
    if (titleChanged) {
      this.queue.add(async () => {
        this.titleSaves--;
        if (this.titleSaves > 0) return; // a later title change is queued: it renames, to the last name (FN3)
        const before = this.titleBefore;
        this.titleBefore = null;
        // A rename that was skipped or refused leaves the name as it was: it still matches the words it matched, so the
        // next title change is judged against those, not against words the name never had.
        if (before !== null && !(await this.renameFor(this.writtenTitle.now, before)) && this.titleBefore === null) this.titleBefore = before;
      });
    }
  }

  /** The map as it is now is written by whoever calls this: the saves waiting from before have older ones, and are dropped. */
  private drop(): void {
    const older = this.waitingSaves.filter((w) => w.generation === this.generation);
    this.generation++;
    if (!this.docs || older.length === 0) return;
    const texts = older.map(({ snap }) => (typeof snap.sheets === 'string' ? snap.sheets : JSON.stringify(snap.sheets))).filter((c) => c.includes(DOC_FIELD));
    if (texts.length > 0) this.docs.dropping(texts.map((c) => JSON.parse(c) as RawSheet[]));
  }

  /** Names the file after the central Node once, whatever it is called now; from then on it follows (FN13). */
  nameAfterRoot(): void {
    if (this.closed || !this.rootTitle) return;
    this.checks++;
    this.queue.add(async () => {
      try {
        const store = this.store;
        if (store) await this.renameFor(this.rootTitle?.(store.doc) ?? '', null);
      } finally {
        this.checks--;
      }
    });
  }

  /**
   * Renames the file to the name the central Node's words [title] give (FN1). [before]: the words before the change, to
   * tell whether the file follows its Node (choice A); null for the command, which renames whatever the file is called.
   * Never an .xmind, a file whose saves are paused, or when the setting is off (FN4, FN13). A refusal changes nothing (FN12).
   * False when the file is left under a name that does not match [title] only because no name could be made or the vault
   * said no (the caller then keeps the words the name still matches); true otherwise.
   */
  private async renameFor(title: string, before: TitleWords | null): Promise<boolean> {
    const path = this.path;
    const dot = path.lastIndexOf('.');
    const ext = path.slice(dot);
    const slash = path.lastIndexOf('/') + 1;
    const base = path.slice(slash, dot);
    const asked = before === null;
    if (extOf(path) !== 'forma' || this.closed || this.broken || this.unsaved || !this.files.rename) return true;
    // A page's file name is always its title (page-space.md §5, PG2): whatever the setting, whatever it is called now.
    const page = isPage(this.store?.doc.sheets[0]?.rootTopic);
    if (!asked && !page && (!this.follow() || !(follows(base, before.now) || follows(base, before.old)))) return true;
    // The same already: a name given by hand is the title as written, even where its words read otherwise ("_draft_", or
    // one the cleaning would cut).
    if (page && (title === base || this.store?.doc.sheets[0]?.rootTopic.title === base)) return true;
    const dir = path.slice(0, slash);
    const taken = new Set((await this.files.list?.(dir.replace(/\/$/, '')).catch(() => [] as string[]) ?? []).filter((p) => p !== path).map((p) => nameOf(p).toLowerCase()));
    const name = fileNameFor(title, (n) => taken.has(`${n}${ext}`.toLowerCase()), page);
    if (name === '') {
      if (asked) this.tell(path, `${nameOf(path)} was not renamed: the central Node has no words to make a file name from.`);
      return false;
    }
    if (sameName(name, base)) {
      if (asked) this.tell(path, `${nameOf(path)} is named after the central Node already.`);
      return true;
    }
    if (this.path !== path) return true; // moved meanwhile (by hand)
    const to = `${dir}${name}${ext}`;
    this.renaming?.(path, to, true);
    try {
      try {
        await this.files.rename(path, to);
      } catch (e) {
        this.tell(path, `${nameOf(path)} could not be renamed to ${name}${ext} (${(e as Error).message}).`);
        return false;
      }
      this.moveTo(to);
      this.moved?.(path, to);
    } finally {
      this.renaming?.(path, to, false);
    }
    return true;
  }

  /**
   * The file is at [to] now (renamed here by Forma or by hand, or its folder moved): saves go there, the versions this
   * device keeps follow it, and a new name is written into the file at once (FN11), so the other device can tell the
   * renamed map from a copy made on purpose and merge an old name that comes back. [byHand]: the vault's rename was not
   * Forma's own (made in the file list, by a command or another plugin, or reported for a file Syncthing moved): a page
   * then takes the new name as its title (PG2).
   */
  moveTo(to: string, byHand = false): void {
    const from = this.path;
    if (from === to) return;
    this.path = to;
    void this.versions.move?.(from, to).catch(() => {}); // versions under the old path only thin out a little later
    if (nameOf(from) === nameOf(to) || this.closed) return;
    this.checks++;
    this.queue.add(async () => {
      try {
        if (byHand && this.path === to) await this.titleAfterName();
        const store = this.store;
        if (!store || this.closed || this.broken || this.unsaved || extOf(this.path) !== 'forma') return;
        if (namesOf(store.doc)[0] === nameOf(this.path) && !this.copied) return; // written already (a save came first)
        await this.writeNow(store.doc);
      } finally {
        this.checks--;
      }
    });
  }

  /**
   * A page renamed here while it was closed (the registry opened it for this): its title takes the file's name (PG2).
   * Resolves once that is done (the save it asks for is queued by then).
   */
  titleFromName(): Promise<void> {
    if (this.closed) return Promise.resolve();
    this.checks++;
    return new Promise((done) => {
      this.queue.add(async () => {
        try {
          await this.titleAfterName();
        } finally {
          this.checks--;
          done();
        }
      });
    });
  }

  /**
   * The file was given its name by hand (page-space.md §5, PG2): a page's title becomes the file's name, as one undo
   * step, saved like any edit (one save). Not when the name is what the title already cleans to (a title with a `/`
   * keeps it), nor for a mind map (its central Node never follows the file), nor when the file already says it was
   * saved under this name: then the rename came from the other device, which wrote its title itself, and writing one
   * here would start the two devices renaming back and forth. While text is typed in the page nothing is written under
   * it (FS11): the title follows when the typing ends ([waited]: that is now, and the rename was found to be one made
   * here; saves since then carry the new name, so the file's names no longer tell).
   */
  private async titleAfterName(waited = false): Promise<void> {
    const store = this.store;
    if (!store || !this.rootTitle || this.closed || this.broken || extOf(this.path) !== 'forma') return;
    if (!isPage(store.doc.sheets[0]?.rootTopic)) return;
    const own = nameOf(this.path);
    if (!waited) {
      const disk = await this.disk();
      let there: string[] = [];
      try {
        if (disk) there = namesOf(readMap(disk));
      } catch {
        return; // cannot be read: nothing is written over it (FS10)
      }
      await this.look(); // the map first shows what the file has now
      if (there[0] === own) return;
    }
    if (store.typing) {
      this.nameWaits = this.path;
      return;
    }
    const root = store.doc.sheets[0]?.rootTopic;
    if (!isPage(root) || this.closed || this.broken || this.unsaved) return;
    const name = own.slice(0, own.lastIndexOf('.'));
    if (cleanName(this.rootTitle(store.doc), true) === name) return;
    store.edit((doc) => {
      const r = doc.sheets[0]?.rootTopic;
      if (!r || r.title === name) return false;
      r.title = name;
      return true;
    });
  }

  check(): void {
    if (this.closed) return;
    this.checks++;
    this.queue.add(async () => {
      try {
        await this.look();
        await this.syncDocs(true);
      } finally {
        this.checks--;
      }
    });
  }

  /** The map was opened: the .md files it shows are read, and shown as they come (EM2). Till then it has their names. */
  openDocs(): void {
    const store = this.store;
    if (!this.docs || !store || !this.docs.any()) return;
    this.docs.fill(store.doc.sheets);
    this.places = placesOf(store.doc.sheets);
    this.check();
  }

  /** Nobody has the map open any more. */
  closeDocs(): void { this.docs?.close(); }

  /**
   * Syncthing left a conflict copy of this map at [copy] (FS12): it is merged into the map, and goes to the trash when
   * nothing clashed; when something did it stays (FS13), and is not merged again (its save id is in the map's chain).
   */
  takeIn(copy: string): void {
    if (this.closed) return;
    this.checks++;
    this.queue.add(async () => {
      try {
        await this.look(); // the map first shows what the file has now
        await this.mergeCopy(copy);
      } finally {
        this.checks--;
      }
    });
  }

  /**
   * The file at [other] may be this map under a name it had before, brought back by Syncthing (FN11): the other device
   * changed it under that name before the rename reached it (or renamed it too). When it is (same central Node, and the
   * names say so), it is merged in like a conflict copy (FS12, FS13) and goes to the trash when nothing clashed.
   * [free]: nobody has the other file open here (it is not merged or trashed under someone looking at it).
   */
  takeInOld(other: string, free: () => boolean): void {
    if (this.closed) return;
    this.checks++;
    this.queue.add(async () => {
      try {
        await this.look();
        await this.mergeCopy(other, free);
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
    const named = this.nameWaits;
    if (named !== null && !this.closed) {
      this.nameWaits = null;
      this.checks++;
      this.queue.add(async () => {
        try {
          if (this.path === named) await this.titleAfterName(true);
        } finally {
          this.checks--;
        }
      });
    }
    if (!this.waiting) return;
    this.waiting = false;
    this.check();
  }

  /** Resolves once every save asked for so far has finished; whoever waits does not wait for the next frame. */
  idle(): Promise<void> {
    this.frame.release();
    return this.queue.idle();
  }

  /** The file is closing, hidden, or the app quits: saves waiting for the next frame go on now. */
  flush(): void {
    this.store?.verify(); // a snapshot handed to a save and never compared with the map is compared now (it saves again if not the map)
    this.stash(); // first: what the write below may not finish
    this.frame.release();
  }

  /**
   * The page is going (or hidden) and a save is not finished: a write the browser does not finish is lost, so the map as
   * it is now is kept on this device first (drafts). It is forgotten when the saves have finished; when the page is gone
   * instead, recover() reads it in the next time the file is opened.
   */
  stash(): void {
    const drafts = this.drafts, store = this.store;
    if (!drafts || !store || this.closed || (this.count === 0 && !this.unsaved)) return;
    const path = this.path;
    // The map's chain starts with the id of the last edit that asked for a save (stamped then), so the draft is known by it.
    const mine = ++this.stashes;
    const snap = snapshotMap(store.doc, extOf(path));
    if (this.docs && snap.content.includes(DOC_FIELD)) {
      const sheets = JSON.parse(snap.content) as RawSheet[];
      const texts = this.docs.fold(sheets);
      this.docs.keepDrafts(sheets, this.docs.changed(texts), this.editedAt); // (what is typed in an .md may not be in it yet either)
      snap.content = JSON.stringify(sheets);
    }
    drafts.put(path, { bytes: packMap(snap), at: this.editedAt });
    // Forgotten when the saves have finished (the page stayed), unless the map was kept again since.
    void this.queue.idle().then(() => { if (this.count === 0 && !this.unsaved && this.path === path && this.stashes === mine) return drafts.clear(path); }).catch(() => {});
  }

  /** The map was opened: a draft left by a page that went with a save not finished is merged in (never over a newer file). */
  recover(): void {
    const drafts = this.drafts;
    if (!drafts || this.closed) return;
    this.checks++;
    this.queue.add(async () => {
      try {
        const path = this.path;
        const draft = await drafts.get(path).catch(() => null);
        if (!draft) return;
        await this.look(); // the map first shows what the file has now
        if (this.store?.typing) return; // not under the typing: the draft stays for the next time
        if (await this.mergeDraft(draft)) await drafts.clear(path);
      } finally {
        this.checks--;
      }
    });
  }

  /**
   * Merges the map kept when the page went into the map (like a conflict copy, FS12): the file already has it, or is
   * newer, then nothing changes; the file older, the draft is the map; both changed, the two are merged (§7). True when
   * the draft is dealt with (it can be forgotten).
   */
  private async mergeDraft(draft: Draft): Promise<boolean> {
    const store = this.store;
    if (!store || this.closed || this.broken) return false;
    const name = nameOf(this.path);
    let other: XmindDoc;
    try {
      other = readMap(draft.bytes);
    } catch {
      return true; // a draft that does not read is of no use
    }
    const id = savesOf(other)[0];
    if (id && savesOf(store.doc).includes(id)) return true; // the write did finish (or a later one): the file has it
    // The file is this device's own earlier write (its newest save is in the draft's chain): the draft is the later side. A file
    // that came from elsewhere is later only when it was changed after the draft's last edit.
    const own = savesOf(store.doc)[0];
    const fromHere = !own || savesOf(other).includes(own);
    const later = fromHere || draft.at >= ((await this.files.modified?.(this.path)) ?? 0) ? 'theirs' : 'mine';
    const base = await this.baseOf(other, store.doc, null);
    const { doc: mine, texts } = this.folded(store.doc);
    const r = mergeMaps(base, mine, other, later);
    const lost = await this.keepCopies(r.keep, mine, draft.bytes);
    if (!sameDoc(r.doc, mine)) {
      setSaves(r.doc, joinChains(savesOf(mine), savesOf(other)));
      setNames(r.doc, joinNames(namesOf(mine), namesOf(other)));
      this.drop();
      this.show(store, r.doc, texts);
      this.sawTitle(r.doc);
      await this.putNow(store.doc);
      this.tell(this.path, `${name}: your last edit was not saved when the page closed. It is back now.${clashNote(r.clashes, lost, later)}`);
    } else if (lost.theirs) {
      // All the draft changed was left out (it is in a door's file now, X3): it is in a copy, and that is said.
      this.tell(this.path, `${name}: your last edit was not saved when the page closed.${clashNote(r.clashes, lost, later)}`);
    } // else the file has everything the draft had (the write ended, under another save id)
    return true;
  }

  /**
   * The map [doc] as it is now, to be written: a new save id goes in front of its chain and the file's name into its
   * names (a .forma only), then the map is taken (cheap): its other files by reference and its sheets as [sheets], the
   * frozen snapshot of them an edit hands in (I7c), or as their text, made here, when none is. The text of a snapshot
   * and the compressing are pack(), later.
   */
  private stamp(doc: XmindDoc, sheets?: Kept): Stamped {
    setSaves(doc, [this.newId(), ...savesOf(doc)]);
    // The names the file has had (FN11); a copy starts its own list.
    setNames(doc, withName(this.copied ? [] : namesOf(doc), nameOf(this.path)));
    this.copied = false;
    return { entries: otherFiles(doc, extOf(this.path)), sheets: sheets ?? JSON.stringify(doc.sheets), id: savesOf(doc)[0] };
  }

  /**
   * Writes a stamped map (the costly part of a save). A snapshot is made into text here: the same text the map had at its
   * edit, since a snapshot reads as the map did and nothing can change it. [put]: without looking at the disk first (the
   * map was just merged with the file). [always]: also when only .md files changed. Whether the file has the map now.
   */
  private async writeStamped(s: Stamped, put = false, always = false): Promise<boolean> {
    const start = performance.now();
    const content = typeof s.sheets === 'string' ? s.sheets : JSON.stringify(s.sheets);
    if (typeof s.sheets !== 'string') speed.add('save text', performance.now() - start);
    if (this.docs && content.includes(DOC_FIELD)) return this.writeWithDocs(this.docs, s, content, put, always);
    this.places = null;
    return this.send(s.entries, content, s.id, put);
  }

  /** Compresses and writes one version of the map. Whether the file has it now. */
  private async send(entries: Record<string, Uint8Array>, content: string, id: string | undefined, put: boolean): Promise<boolean> {
    const start = performance.now();
    const bytes = packMap({ entries, content });
    speed.add('compress', performance.now() - start, kb(bytes.length));
    if (put) await this.put(bytes, id);
    else await this.write(bytes, id);
    return this.known === bytes;
  }

  /**
   * Writes a map that shows .md files (EM2, docs/design/embedded-markdown.md §7.2): each text that changed into its file,
   * and the map with the texts folded away, if anything but the texts changed. No moment leaves words in no file:
   * - an .md that cannot be written: its text goes into the .forma (a draft) until it can;
   * - a Node that moved from one file to another (a card dragged out of a board): the .forma has the new texts too
   *   before any file is written, and lets go of them after.
   */
  private async writeWithDocs(docs: MapDocs, s: Stamped, content: string, put: boolean, always: boolean): Promise<boolean> {
    const at = this.editedAt;
    const sheets = JSON.parse(content) as RawSheet[];
    const places = placesOf(sheets);
    const texts = docs.fold(sheets);
    const changed = docs.changed(texts);
    let entries = s.entries, first = false;
    if (changed.length > 0 && crossed(this.places, places)) {
      const both = copySheets(sheets);
      docs.keepDrafts(both, changed, at);
      const id = this.newId();
      const doc: XmindDoc = { sheets: [], entries: { ...entries } };
      setSaves(doc, [id, ...savesOf(doc).filter((x) => x !== s.id)]);
      if (!(await this.send(doc.entries, JSON.stringify(both), id, put))) return false; // the file is newer: merged with it, all is written there
      // The save after it comes from it, and so does the map.
      setSaves(doc, [...(s.id ? [s.id] : []), ...savesOf(doc)]);
      entries = doc.entries;
      if (this.store) setSaves(this.store.doc, savesOf(this.store.doc).flatMap((x) => (x === s.id ? [x, id] : [x])));
      first = true;
    }
    const r = await docs.write(changed, at);
    for (const f of r.failed) if (f.first) this.tell(this.path, notWritten(f, nameOf(this.path)));
    this.tellCopies(r.copies);
    const failed = r.failed.map((f) => f.doc);
    const disk = this.diskDoc();
    if (!always && !first && disk) {
      const steady = docs.steady(sheets, texts, disk.sheets);
      docs.keepDrafts(steady, failed, at);
      if (sameDoc({ sheets: steady, entries }, disk)) {
        // Only words of .md files changed: the .forma stays as it is (and the save id goes, since no file has it).
        if (this.store) setSaves(this.store.doc, savesOf(this.store.doc).filter((x) => x !== s.id));
        this.unsaved = false;
        this.places = places;
        const there = await this.disk();
        if (there !== null && this.known !== null && !same(there, this.known)) {
          if (this.store?.typing) this.waiting = true;
          else await this.newer(there, this.queued > 0);
        }
        await this.syncDocs(false);
        return true;
      }
    }
    docs.keepDrafts(sheets, failed, at);
    if (!(await this.send(entries, JSON.stringify(sheets), s.id, put))) return false;
    this.places = places;
    await this.syncDocs(false);
    return true;
  }

  /**
   * Takes what the .md files have that the map does not show yet into the map ([read]: looks at the files first, and
   * tries those again that could not be written), and writes what they do not have. Not under typing: it runs again when that ends.
   */
  private async syncDocs(read: boolean): Promise<void> {
    const docs = this.docs, store = this.store;
    if (!docs || !store || this.closed || !docs.any()) return;
    if (read) await docs.read();
    if (!docs.due(read)) return;
    if (store.typing) {
      this.waiting = true;
      return;
    }
    const queued = this.queued;
    const r = docs.adopt(this.editedAt, read);
    if (r.changed) store.shown();
    // Saves waiting from before have older texts: they are dropped, and the map as it is now is written.
    const write = r.dirty || (r.changed && queued > 0);
    if (r.changed && !write) this.places = placesOf(store.doc.sheets);
    if (write && queued > 0) this.drop();
    const { made, error, only, forma } = await docs.writeCopies();
    this.tellCopies(made.filter((c) => !c.gone).map((c) => c.path));
    for (const c of made) if (c.gone) this.tell(this.path, `${nameOf(conflictOriginal(c.path) ?? c.path)} is not shown any more (the file it was in changed), and it lacked your last changes: they are in ${nameOf(c.path)}.`);
    if (error) this.tell(this.path, `a copy of what was changed could not be written (${error.message}); ${only ? 'it is in no file yet: keep Forma open, it is tried again' : `it is kept in ${nameOf(this.path)} and tried again`}.`);
    if (!write && !forma) return;
    await this.writeNow(store.doc, false);
    if (this.rootTitle) this.writtenTitle = this.titleOf(store.doc);
  }

  private tellCopies(copies: string[]): void {
    for (const c of copies) this.tell(this.path, `${nameOf(conflictOriginal(c) ?? c)} was changed here and elsewhere on the same lines: the later version is kept, the other is in ${nameOf(c)}.`);
  }

  /** The map in the file as last read or written here. */
  private diskDoc(): XmindDoc | null {
    if (!this.known) return null;
    if (this.onDisk?.bytes !== this.known) this.onDisk = { bytes: this.known, doc: readMap(this.known) };
    return this.onDisk.doc;
  }

  /**
   * [sheets] (the map, or Nodes of it for another file) as a file has them: the texts of the .md files folded away, but
   * for what those have not got yet. The very same sheets when none is unfolded.
   */
  asFile(sheets: RawSheet[]): RawSheet[] {
    if (!this.docs || !docTopics(sheets).some((t) => openOf(t))) return sheets;
    let out = copySheets(sheets);
    const texts = this.docs.fold(out);
    const disk = this.diskDoc();
    if (disk) out = this.docs.steady(out, texts, disk.sheets);
    this.docs.keepDrafts(out, this.docs.changed(texts), this.editedAt);
    return out;
  }

  docGone(t: RawTopic): boolean { return !!this.docs?.docGone(t); }
  forgetDoc(id: string): void { this.docs?.forget(id); }

  /** Is there an .md whose text the map does not show yet? */
  get partial(): boolean { return !!this.docs?.any() && this.docs.unread(); }

  /** Resolves once the map shows the text of every .md it has (or that cannot be read now). */
  async whole(): Promise<void> {
    for (let i = 0; i < 5 && this.docs && this.partial && !this.store?.typing; i++) {
      await this.docs.read();
      await this.idle();
    }
  }

  /** A copy of the map as a file has it (the .md files folded away), and their texts as the map has them. */
  private folded(doc: XmindDoc): { doc: XmindDoc; texts: Map<string, string> } {
    const out = copyDoc(doc);
    if (!this.docs?.any()) return { doc: out, texts: new Map() };
    const docs = this.docs.fold(out.sheets);
    const disk = this.diskDoc();
    if (disk) out.sheets = this.docs.steady(out.sheets, docs, disk.sheets);
    return { doc: out, texts: new Map(docs.map((d) => [d.id, d.text])) };
  }

  /** [doc] (as a file has it) replaces the map: the .md files it shows are unfolded ([texts]: as the map had them till now). Whether there was undo to lose. */
  private show(store: MapStore, doc: XmindDoc, texts: ReadonlyMap<string, string>): boolean {
    this.docs?.fill(doc.sheets, texts);
    const had = store.reload(doc);
    if (this.docs?.any()) this.check(); // the ones not read yet
    return had;
  }

  /** Stamps [doc] and writes it with the usual check of the disk first: for a save made right away (a rename). [always]: see writeStamped. */
  private async writeNow(doc: XmindDoc, always = true): Promise<void> {
    await this.writeStamped(this.stamp(doc), false, always);
  }

  /** The same without the check: for the map just merged with the file (a merge, a conflict copy). */
  private async putNow(doc: XmindDoc): Promise<void> {
    await this.writeStamped(this.stamp(doc), true, true);
  }

  /**
   * Keeps [bytes] (the version [doc]) on this device, by its save id, as the base of a later merge; [outside]: read
   * from the file, written elsewhere.
   */
  private keep(doc: XmindDoc, bytes: Uint8Array, outside = false): void { this.keepAs(savesOf(doc)[0], bytes, outside); }

  /** Keeps [bytes] as the version with save id [id] (the id the save was stamped with, not the one the map has by now). */
  private keepAs(id: string | undefined, bytes: Uint8Array, outside = false): void {
    if (!id) return;
    const start = performance.now();
    // a version not kept only makes a later merge cruder
    void this.versions.put(id, this.path, bytes, outside).then(() => speed.add('versions put', performance.now() - start), () => {});
  }

  /** One save: written only when the disk still has what Forma last knew there (FS5). */
  private async write(bytes: Uint8Array, id: string | undefined): Promise<void> {
    const disk = await this.disk();
    if (disk !== null && this.known !== null && !same(disk, this.known)) {
      // Written over from elsewhere since (or unreadable): this edit is not on disk yet.
      if (this.store?.typing) {
        // FS11: not under the typing; it is merged in with what is typed when the editor closes. A caller waiting for
        // its save (quick capture) learns it did not go in yet.
        this.failed++;
        this.unsaved = true;
        this.waiting = true;
        return;
      }
      await this.newer(disk, true);
      return;
    }
    await this.put(bytes, id);
  }

  /** Writes [bytes] (the version with save id [id]) to the file: now the file has it. */
  private async put(bytes: Uint8Array, id: string | undefined): Promise<void> {
    const start = performance.now();
    await this.files.writeBytes(this.path, bytes);
    speed.add('write', performance.now() - start, kb(bytes.length));
    this.known = bytes;
    this.broken = false;
    this.unsaved = false;
    this.keepAs(id, bytes);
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
   * The file on disk is a newer version from elsewhere ([disk]). [local]: edits made here are not in the file. Nothing
   * here: the map shows the newer version (FS10). Edits here too: the two are merged into one map and saved (§7);
   * where both changed the same thing the later one is kept, and the other side's whole map goes into a copy.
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
    const name = nameOf(this.path);
    if (!local && !this.unsaved) {
      this.drop();
      this.known = disk;
      this.outside = disk;
      this.keep(next, disk, true);
      this.sawTitle(next);
      if (this.show(store, next, this.docs?.any() ? this.folded(store.doc).texts : new Map())) this.tell(this.path, `${name} was changed elsewhere and is updated. Its undo history is cleared.`);
      return;
    }
    const theirsAt = (await this.files.modified?.(this.path)) ?? 0;
    const later = this.editedAt > theirsAt ? 'mine' : 'theirs';
    const base = await this.baseOf(next, store.doc, this.outside);
    this.outside = disk;
    this.keep(next, disk, true);
    const { doc: mine, texts } = this.folded(store.doc);
    const r = mergeMaps(base, mine, next, later);
    // Where both changed the same thing, the side that lost keeps its whole map in a copy (and so does a side whose change
    // to a Node now in a door's file was left out).
    const copy = await this.keepCopies(r.keep, mine, disk);
    setSaves(r.doc, joinChains(savesOf(mine), savesOf(next)));
    setNames(r.doc, joinNames(namesOf(mine), namesOf(next)));
    this.drop();
    this.known = disk;
    this.unsaved = false;
    this.show(store, r.doc, texts);
    this.sawTitle(r.doc);
    await this.putNow(store.doc);
    this.tell(this.path, `${name} was also changed elsewhere: both are merged into one map. Its undo history is cleared.${clashNote(r.clashes, copy, later)}`);
  }

  /**
   * Merges Syncthing's conflict copy [path] into the map (FS12, FS13). With [free]: [path] is a file that may be this
   * map under an older name (FN11), merged only when it is, and while nobody has it open here.
   */
  private async mergeCopy(path: string, free?: () => boolean): Promise<void> {
    const store = this.store;
    if (!store || this.closed || this.broken) return;
    let bytes: Uint8Array;
    let other: XmindDoc;
    try {
      bytes = await this.files.readBytes(path);
    } catch {
      return; // gone already (merged by another tab's store, or deleted)
    }
    const name = nameOf(this.path);
    try {
      other = readMap(bytes);
    } catch (e) {
      this.tell(this.path, `${nameOf(path)} (a conflict copy of ${name}) cannot be read (${(e as Error).message}); it is left as it is.`);
      return;
    }
    const copyAt = (await this.files.modified?.(path)) ?? 0;
    if (free) {
      if (!free() || rootIdOf(other) === null || rootIdOf(other) !== rootIdOf(store.doc)) return;
      const kind = olderName(namesOf(store.doc), name, nameOf(syncOriginal(path) ?? path), namesOf(other));
      if (kind === null) return;
      // Both renamed: the one saved later keeps its name; when that is the other file, this map is merged into it there
      // (on the device that has it open, or here once this map is closed and the file changes again).
      if (kind === 'race' && raceWinner({ path: this.path, at: (await this.files.modified?.(this.path)) ?? 0 }, { path, at: copyAt }) !== this.path) return;
    }
    // Merged before (its newest save is in the map's chain): a copy kept after a clash is not merged again.
    const id = savesOf(other)[0];
    if (id && savesOf(store.doc).includes(id)) return;
    const mainAt = Math.max((await this.files.modified?.(this.path)) ?? 0, this.editedAt);
    const later = copyAt > mainAt ? 'theirs' : 'mine';
    const base = await this.baseOf(other, store.doc, null); // the file's last version is no base for a copy made beside it
    const { doc: mine, texts } = this.folded(store.doc);
    const r = mergeMaps(base, mine, other, later);
    // Where both changed the same thing: Syncthing's copy stays (FS13); when it won, the map's own version goes into a
    // copy of Forma's, so the side that lost is always kept.
    const lost = await this.keepCopies(r.keep, mine, path);
    if (!sameDoc(r.doc, mine)) {
      setSaves(r.doc, joinChains(savesOf(mine), savesOf(other)));
      setNames(r.doc, joinNames(namesOf(mine), namesOf(other)));
      this.drop();
      this.show(store, r.doc, texts);
      this.sawTitle(r.doc);
      await this.putNow(store.doc);
    } else if (id) {
      // Nothing new from the copy, but the file remembers it was merged (its chain takes the copy's ids).
      setSaves(store.doc, joinChains(savesOf(store.doc), savesOf(other)));
      await this.putNow(store.doc);
    }
    const what = free
      ? `${nameOf(path)} (this map under an earlier name, brought back by sync) is merged into ${name}`
      : `${nameOf(path)} (Syncthing's conflict copy of ${name}) is merged in`;
    if (r.clashes.length && (!free || lost.theirs)) {
      this.tell(this.path, `${what}.${clashNote(r.clashes, lost, later)}`);
      return;
    }
    const note = r.clashes.length ? clashNote(r.clashes, lost, later) : '';
    // An old-name file whose side won every clash is all in the map now (and this map's own side is in Forma's copy):
    // it goes to the trash like a clean merge, so no third file with the same central Node is left behind.
    if (free && !free()) {
      this.tell(this.path, `${what}; it is open, so it stays.${note}`);
      return;
    }
    const gone = this.files.trash ? await this.files.trash(path).then(() => true, () => false) : false;
    this.tell(this.path, `${what}${gone ? ' and moved to the trash' : '; it can be deleted'}.${note}`);
  }

  /**
   * The version both [theirs] and [mine] started from: the newest save in both chains that this device still keeps.
   * Without one, [outside] (the last version read from the file) when it is all there is to go by: theirs or it carries
   * no save ids (an .xmind, or a file saved before N5b). Else null: no shared version is known (the merge then takes
   * nothing as deleted, and keeps the other side in a copy).
   */
  private async baseOf(theirs: XmindDoc, mine: XmindDoc, outside: Uint8Array | null): Promise<XmindDoc | null> {
    const ours = new Set(savesOf(mine));
    for (const id of savesOf(theirs).filter((x) => ours.has(x))) {
      const bytes = await this.versions.get(id).catch(() => null);
      if (!bytes) continue;
      try {
        return readMap(bytes);
      } catch {
        continue;
      }
    }
    if (!outside) return null;
    try {
      const doc = readMap(outside);
      return savesOf(theirs).length === 0 || savesOf(doc).length === 0 ? doc : null;
    } catch {
      return null;
    }
  }

  /** Writes [bytes] as a conflict copy beside the file; its path. */
  /**
   * Keeps the whole map of each side in [keep] (mergeMaps says which) in a copy: [mine] is written to a new copy;
   * [theirs] is written to one when it is bytes, and is that file when it is a path (a Syncthing copy stays as it is).
   */
  private async keepCopies(keep: readonly Side[], mine: XmindDoc, theirs: Uint8Array | string): Promise<Copies> {
    const out: Copies = {};
    if (keep.includes('theirs')) out.theirs = typeof theirs === 'string' ? theirs : await this.copyOf(theirs);
    if (keep.includes('mine')) out.mine = await this.copyOf(writeMap(mine, extOf(this.path)));
    return out;
  }

  private async copyOf(bytes: Uint8Array): Promise<string> {
    const at = this.now();
    for (let n = 1; ; n++) {
      const p = conflictPath(this.path, at, n);
      if (await this.files.exists(p)) continue;
      await this.files.writeBytes(p, bytes);
      return p;
    }
  }

  /** The file's bytes now, or null when it is not there (deleted or moved: the vault's events handle that). */
  private async disk(): Promise<Uint8Array | null> {
    const start = performance.now();
    try {
      return await this.files.readBytes(this.path);
    } catch {
      return null;
    } finally {
      speed.add('disk read', performance.now() - start);
    }
  }
}

/** A map taken for one save: its other files, its sheets (a frozen snapshot, or their text) and the save id it was stamped with. */
interface Stamped {
  entries: Record<string, Uint8Array>;
  sheets: Kept;
  id: string | undefined;
}

/** A conflict copy (FS16): shown like any map, never saved; the first change says so. */
export class ReadOnlySaver implements Saver {
  readonly readOnly = true;
  readonly pending = 0;
  private told = false;
  private failed = 0;
  /** Like FileSaver's (the registry moves and closes either kind); nothing is written anyway. */
  closed = false;

  constructor(public path: string, private readonly tell: (path: string, message: string) => void) {}

  get failures(): number { return this.failed; }

  save(): void {
    this.failed++;
    if (!this.told) this.tell(this.path, `${nameOf(this.path)} is a conflict copy: changes here are not saved.`);
    this.told = true;
  }

  idle(): Promise<void> { return Promise.resolve(); }
}

/** The same map: the same sheets (whatever order keys were written in) and the same other files (the sheets' own file and forma.json aside). */
function sameDoc(a: XmindDoc, b: XmindDoc): boolean {
  if (canon(a.sheets) !== canon(b.sheets)) return false;
  const names = new Set([...Object.keys(a.entries), ...Object.keys(b.entries)]);
  names.delete('forma.json');
  names.delete('content.json');
  for (const n of names) {
    const x = a.entries[n], y = b.entries[n];
    if (!x || !y || !same(x, y)) return false;
  }
  return true;
}

/** The id of the central Node of the first sheet (null when there is none). */
const rootIdOf = (doc: XmindDoc): string | null => doc.sheets[0]?.rootTopic?.id ?? null;

const copySheets = (sheets: RawSheet[]): RawSheet[] => JSON.parse(JSON.stringify(sheets)) as RawSheet[];
/** A copy of [doc] that edits to the map do not reach. */
const copyDoc = (doc: XmindDoc): XmindDoc => ({ sheets: copySheets(doc.sheets), entries: { ...doc.entries } });

/** How the field that shows an .md is in a map's text (in a title its quotes would be escaped). */
const DOC_FIELD = `"${DOC_KEY}"`;

/** Did a Node's words go from one file to another? */
const crossed = (before: Map<string, string> | null, now: Map<string, string>): boolean =>
  [...now].some(([id, file]) => { const was = before ? before.get(id) : ''; return was !== undefined && was !== file; });

const notWritten = (f: NotWritten, map: string): string => (f.why === 'missing'
  ? `${nameOf(f.doc.file)} is not there, so what was changed in it is kept in ${map} until it is back.`
  : `${nameOf(f.doc.file)} could not be written. What was changed in it is kept in ${map} and written when it can be.`);

/** The copies a merge kept, by side: the vault path of each. */
type Copies = { mine?: string; theirs?: string };

/** Up to three titles in quotes ("A", "B", "C" and 2 more). */
const someTitles = (named: string[]): string =>
  `${named.slice(0, 3).map((t) => `"${t}"`).join(', ')}${named.length > 3 ? ` and ${named.length - 3} more` : ''}`;

/**
 * The end of a merge message: which Nodes both sides changed, which side was kept there, where the other one is; and
 * which changes were left out because their Nodes are in a door's file now (X3), and where that side is kept; which .md
 * files are not shown any more.
 */
function clashNote(clashes: Clash[], copies: Copies, later: Side): string {
  let out = '';
  const both = clashes.filter((c) => c.what !== 'moved' && c.what !== 'unfiled');
  const loser = copies[later === 'mine' ? 'theirs' : 'mine'];
  if (both.length && loser) {
    const named = [...new Set(both.map((c) => c.title).filter((t) => t))];
    const what = named.length ? `Both changed ${someTitles(named)}` : 'Some things were changed on both';
    out += ` ${what}: the ${later === 'mine' ? 'version from here' : 'other version'} is kept (it was changed last); the other is in ${nameOf(loser)}.`;
  }
  for (const side of ['mine', 'theirs'] as const) {
    const moved = clashes.filter((c) => c.what === 'moved' && c.side === side);
    const copy = copies[side];
    if (!moved.length || !copy) continue;
    const named = [...new Set(moved.map((c) => c.title).filter((t) => t))];
    const files = [...new Set(moved.map((c) => c.file).filter((f): f is string => !!f))];
    const where = files.length === 1 ? ` now in ${nameOf(files[0])}` : ' now in their own files';
    const what = named.length ? `${someTitles(named)} ${named.length === 1 ? 'is' : 'are'}${where}` : `Some Nodes are${where}`;
    out += ` ${what} (moved out of this map), so the change ${side === 'mine' ? 'made here' : 'from the other version'} is not merged in; that version is in ${nameOf(copy)}.`;
  }
  for (const c of clashes) {
    if (c.what !== 'unfiled') continue;
    const copy = copies[c.side!];
    out += ` ${nameOf(c.file!)} is not shown any more: its box was made into Nodes on one of the devices.${copy ? ` The version with the file is in ${nameOf(copy)}.` : ''}`;
  }
  return out;
}
