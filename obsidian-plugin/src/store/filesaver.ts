// Saves an open map into its file (docs/design/file-sync.md): one queue of saves and checks, each save looking at the disk
// before it writes. What belongs to one subject is in a part, which sees this saver through SaverParts
// (store/saverparts.ts): the file on disk (store/savedfile.ts), the .md files the map shows (store/docsaver.ts), the
// file's name and the map's title (store/filetitle.ts), versions that come from elsewhere (store/incoming.ts).
// No page, no Obsidian, no timers (FS14).

import type { RawSheet, RawTopic, XmindDoc } from '../xmind';
import { otherFiles, packMap, snapshotMap } from '../forma';
import { speed } from '../core/speedlog';
import { type Files, SaveQueue } from '../core/files';
import { DocSaver } from './docsaver';
import type { Drafts } from './drafts';
import { FileTitle } from './filetitle';
import { Incoming } from './incoming';
import type { Kept } from './livesnap';
import { extOf, kb, sameBytes } from './mapcopy';
import type { MapStore } from './mapstore';
import { SavedFile } from './savedfile';
import { type FrameGate, type Saver, type SaverOptions, noFrame } from './saver';
import type { SaverParts, Stamped } from './saverparts';
import { MemoryVersions, newSaveId, savesOf, setSaves } from './saves';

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
  /** The store this saves (set by the store's maker). */
  store: MapStore | null = null;
  /** Bumped when the map was replaced by a newer file: a save waiting from before has an older map and is dropped. */
  private generation = 0;
  /** A check found a newer file while text was being typed: it runs again when the typing ends (FS11). */
  private waiting = false;
  /** The person was told that the file is gone and an edit is not saved. */
  private toldClosed = false;
  /** The file is gone, but another program may only have moved it: an edit not saved is told when that is known (notComing). */
  mayComeBack = false;
  private readonly tell: (path: string, message: string) => void;
  private readonly now: () => Date;
  private readonly newId: () => string;
  private readonly frame: FrameGate;
  private readonly drafts?: Drafts;
  /** How many times the map was kept for a page that may go (a draft is forgotten only if no newer one was kept). */
  private stashes = 0;
  /** The file on disk. */
  private readonly file: SavedFile;
  /** The .md files the map shows (EM2). */
  private readonly docs: DocSaver;
  /** The file's name and the map's title. */
  private readonly title: FileTitle;
  /** Versions of the map that come from elsewhere. */
  private readonly incoming: Incoming;

  constructor(files: Files, path: string, options: SaverOptions) {
    this.tell = options.tell;
    this.now = options.now ?? (() => new Date());
    this.newId = options.newId ?? newSaveId;
    this.frame = options.frame ?? noFrame;
    this.drafts = options.drafts;
    this.file = new SavedFile(files, path, options.versions ?? new MemoryVersions(), this.now);
    this.queue = new SaveQueue((e) => { this.failed++; this.tell(this.path, `save failed: ${e.message}`); });
    const parts = this.parts();
    this.docs = new DocSaver(parts, options.md);
    this.title = new FileTitle(parts, options);
    this.incoming = new Incoming(parts);
  }

  /** What the parts see of this saver and of each other. */
  private parts(): SaverParts {
    const me = this;
    return {
      file: this.file,
      get store() { return me.store; },
      get queued() { return me.queued; },
      get docs() { return me.docs; },
      get title() { return me.title; },
      tell: this.tell,
      newId: this.newId,
      inQueue: (work) => this.inQueue(work),
      check: () => this.check(),
      idle: () => this.idle(),
      whenTypingEnds: () => { this.waiting = true; },
      look: () => this.look(),
      newer: (disk, local, at) => this.incoming.newer(disk, local, at),
      drop: () => this.drop(),
      send: (entries, content, id) => this.send(entries, content, id),
      writeNow: (doc, always) => this.writeNow(doc, always),
    };
  }

  /** The draft that is in the map and not in the file yet: what `stashes` was then. */
  private mergedDraft: { stashes: number } | null = null;

  /** Runs [work] in the queue, after what is there; it counts as pending until it is done. */
  private inQueue(work: () => Promise<void>): void {
    this.checks++;
    this.queue.add(async () => {
      try {
        await work();
      } finally {
        this.checks--;
      }
    });
  }

  /** Where the file is now. */
  get path(): string { return this.file.path; }
  /** The file was deleted, or another took its place: nothing more is written (SavedFile.closed). */
  get closed(): boolean { return this.file.closed; }
  set closed(on: boolean) { this.file.closed = on; }
  /** The bytes of the file as last read or written here; null before that. */
  get known(): Uint8Array | null { return this.file.known; }

  /** Saves waiting behind what runs now: edits the files do not have. */
  private get queued(): number { return this.count - (this.saving ? 1 : 0); }
  /** Saves and checks not finished (the store is kept until they are). */
  get pending(): number { return this.count + this.checks; }
  get failures(): number { return this.failed; }

  /** The file was read (when the map was opened): what is on disk now, and a version this device keeps. */
  read(bytes: Uint8Array, doc: XmindDoc): void {
    this.file.known = bytes;
    this.file.outside = bytes;
    this.file.keep(doc, bytes, true);
    this.title.saw(doc);
  }

  save(doc: XmindDoc, sheets?: Kept): void {
    this.file.editedAt = this.now().getTime();
    if (this.closed) { this.notSaved(); return; }
    // The map is taken now (its frozen snapshot, the save id, the names): a later edit does not change what this save
    // writes. Making its text and compressing it wait until the screen has been drawn (Q2, I7c).
    const snap = this.stamp(doc, sheets);
    const frame = this.frame.next();
    const generation = this.generation;
    // A title changed here (FN1): its words, and the rename step queued behind the write.
    const title = this.title.edited(doc);
    this.count++;
    this.waitingSaves.push({ snap, generation });
    this.queue.add(async () => {
      this.saving = true;
      this.waitingSaves.shift();
      try {
        await frame; // the edit is drawn; the queue keeps the saves in order meanwhile
        if (this.closed) this.notSaved(); // the file went away after this save was asked for
        else if (generation === this.generation) {
          // made into text and compressed here, after the frame
          if (await this.writeStamped(snap)) this.title.wrote(title.words); // the file has these words now
        } // else a save from before the map was merged with a newer file: its edit is in the merged map, already written
      } finally {
        this.saving = false;
        this.count--;
      }
    });
    if (title.changed) this.queue.add(() => this.title.renameNow());
  }

  /** The file is gone: the edit is not saved, which is said once. If the file comes back (Syncthing may delete and make it again), it is merged in. */
  private notSaved(): void {
    this.failed++;
    this.file.unsaved = true;
    if (this.mayComeBack) return;
    if (!this.toldClosed) this.tell(this.path, `${this.path} was deleted, so this change is not saved`);
    this.toldClosed = true;
  }

  /** Whether the file was only moved is known now: when it was not, an edit made since is lost, and that is said. */
  notComing(): void {
    this.mayComeBack = false;
    if (this.closed && this.file.unsaved) this.notSaved();
  }

  /** The map as it is now is written by whoever calls this: the saves waiting from before have older ones, and are dropped. */
  private drop(): void {
    const older = this.waitingSaves.filter((w) => w.generation === this.generation);
    this.generation++;
    this.docs.dropping(older.map((w) => w.snap.sheets));
  }

  check(): void {
    if (this.closed) return;
    this.inQueue(async () => {
      await this.look();
      await this.docs.sync(true);
    });
  }

  /**
   * Syncthing left a conflict copy of this map at [copy] (FS12): it is merged into the map, and goes to the trash when
   * nothing clashed; when something did it stays (FS13), and is not merged again (its save id is in the map's chain).
   */
  takeIn(copy: string): void {
    if (this.closed) return;
    this.inQueue(async () => {
      await this.look(); // the map first shows what the file has now
      await this.incoming.copy(copy);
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
    this.inQueue(async () => {
      await this.look();
      await this.incoming.copy(other, free);
    });
  }

  /** The file at [other] is this map at the place it was moved from, changed there on another device: as takeInOld ([change]: its links, for here), but not while something is typed. */
  takeInMoved(other: string, free: () => boolean, change: (doc: XmindDoc) => void): void {
    if (this.closed) return;
    this.inQueue(async () => {
      await this.look();
      await this.incoming.copy(other, free, change);
    });
  }

  /** The file came back after a delete (Syncthing may replace a file by deleting it and making it again). */
  reopen(): void {
    this.closed = false;
    this.toldClosed = false;
    this.mayComeBack = false;
  }

  typingEnded(): void {
    this.title.typingEnded();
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
    if (!drafts || !store || this.closed || (this.count === 0 && !this.file.unsaved)) return;
    const path = this.path;
    // The map's chain starts with the id of the last edit that asked for a save (stamped then), so the draft is known by it.
    const mine = ++this.stashes;
    const snap = snapshotMap(store.doc, extOf(path));
    if (this.docs.shows(snap.content)) snap.content = this.docs.forDraft(snap.content);
    drafts.put(path, { bytes: packMap(snap), at: this.file.editedAt });
    // Forgotten when the saves have finished (the page stayed), unless the map was kept again since.
    void this.queue.idle().then(() => { if (this.count === 0 && !this.file.unsaved && this.stashes === mine) return drafts.clear(this.path); }).catch(() => {});
  }

  /** The map was opened: a draft left by a page that went with a save not finished is merged in (never over a newer file). */
  recover(): void {
    const drafts = this.drafts;
    if (!drafts || this.closed) return;
    this.inQueue(async () => {
      const path = this.path;
      const draft = await drafts.get(path).catch(() => null);
      if (!draft) return;
      await this.look(); // the map first shows what the file has now
      if (this.store?.typing) return; // not under the typing: the draft stays for the next time
      const done = await this.incoming.draft(draft);
      if (done === true) await drafts.clear(this.path); // (it went along when the file was moved meanwhile)
      else if (done === 'waits') this.mergedDraft = { stashes: this.stashes };
    });
  }

  /**
   * The map [doc] as it is now, to be written: a new save id goes in front of its chain and the file's name into its
   * names (a .forma only), then the map is taken (cheap): its other files by reference and its sheets as [sheets], the
   * frozen snapshot of them an edit hands in (I7c), or as their text, made here, when none is. The text of a snapshot
   * and the compressing are writeStamped(), later.
   */
  private stamp(doc: XmindDoc, sheets?: Kept): Stamped {
    setSaves(doc, [this.newId(), ...savesOf(doc)]);
    this.title.putNames(doc);
    return { entries: otherFiles(doc, extOf(this.path)), sheets: sheets ?? JSON.stringify(doc.sheets), id: savesOf(doc)[0] };
  }

  /**
   * Writes a stamped map (the costly part of a save). A snapshot is made into text here: the same text the map had at its
   * edit, since a snapshot reads as the map did and nothing can change it. [always]: also when only .md files changed.
   * Whether the file has the map now.
   */
  private async writeStamped(s: Stamped, always = false): Promise<boolean> {
    const start = performance.now();
    const content = typeof s.sheets === 'string' ? s.sheets : JSON.stringify(s.sheets);
    if (typeof s.sheets !== 'string') speed.add('save text', performance.now() - start);
    if (this.docs.shows(content)) return this.docs.write(s, content, always);
    this.docs.none();
    return this.send(s.entries, content, s.id);
  }

  /** Compresses and writes one version of the map. Whether the file has it now. */
  private async send(entries: Record<string, Uint8Array>, content: string, id: string | undefined): Promise<boolean> {
    const start = performance.now();
    const bytes = packMap({ entries, content });
    speed.add('compress', performance.now() - start, kb(bytes.length));
    await this.write(bytes, id);
    return this.known === bytes;
  }

  /**
   * Stamps [doc] and writes it with the usual check of the disk first: for a save made right away (a rename, a map just
   * merged with the file: when the file changed again meanwhile, it is merged again). [always]: see writeStamped.
   */
  private async writeNow(doc: XmindDoc, always = true): Promise<void> {
    await this.writeStamped(this.stamp(doc), always);
  }

  /** One save: written only when the disk still has what Forma last knew there (FS5). */
  private async write(bytes: Uint8Array, id: string | undefined): Promise<void> {
    const disk = await this.file.putOver(bytes, id);
    if (disk === null) {
      // The map a draft was merged into is in the file now: the draft is forgotten, unless the page kept a newer one since.
      const mine = this.mergedDraft;
      this.mergedDraft = null;
      if (mine?.stashes === this.stashes) await this.drafts?.clear(this.path).catch(() => {});
      return;
    }
    if (disk === 'closed') { this.notSaved(); return; }
    // Written over from elsewhere since (or unreadable): this edit is not on disk yet.
    if (this.store?.typing) {
      // FS11: not under the typing; it is merged in with what is typed when the editor closes. A caller waiting for
      // its save (quick capture) learns it did not go in yet.
      this.failed++;
      this.file.unsaved = true;
      this.waiting = true;
      return;
    }
    const failed = this.failed;
    await this.incoming.newer(disk, true, await this.file.changedAt());
    if (this.file.unsaved && this.failed === failed) this.failed++; // (typing began meanwhile, or the file cannot be read: whoever waits for this save learns that it is not in)
  }

  /** A check (FS7, FS8): our own write, or nothing new, is left alone; a newer file is read in. */
  private async look(): Promise<void> {
    const disk = await this.file.read();
    if (disk === null) return;
    if (this.known !== null && sameBytes(disk, this.known)) {
      // The file is what Forma last knew (again, after being unreadable): edits that could not be saved meanwhile go in.
      this.file.broken = false;
      if (this.file.unsaved && this.store) {
        this.file.unsaved = false;
        this.save(this.store.doc);
      }
      return;
    }
    const at = await this.file.changedAt(); // (nothing is waited for between the look at the typing and the new map)
    if (this.store?.typing) {
      this.waiting = true; // FS11: not under the typing
      return;
    }
    // Saves queued behind this check hold edits made here that the file does not have.
    await this.incoming.newer(disk, this.count > 0, at);
  }

  // ---- asked of a part from outside

  /** After read(): is the file a copy of another map file (FileTitle.lineage)? */
  lineage(doc: XmindDoc): Promise<void> { return this.title.lineage(doc); }
  nameAfterRoot(): void { this.title.nameAfterRoot(); }
  /** The file is at [to] now (FileTitle.moveTo). */
  moveTo(to: string, byHand = false): void { this.title.moveTo(to, byHand); }
  /** A page renamed while it was closed takes the file's name as its title (FileTitle.titleFromName). */
  titleFromName(): Promise<void> { return this.title.titleFromName(); }
  /** The map was opened: the .md files it shows are read (DocSaver.open). */
  openDocs(): void { this.docs.open(); }
  /** Nobody has the map open any more. */
  closeDocs(): void { this.docs.close(); }
  asFile(sheets: RawSheet[]): RawSheet[] { return this.docs.asFile(sheets); }
  docGone(t: RawTopic): boolean { return this.docs.docGone(t); }
  docsLost(): string[] { return this.docs.docsLost(); }
  forgetDoc(id: string): void { this.docs.forget(id); }
  /** Is there an .md whose text the map does not show yet? */
  get partial(): boolean { return this.docs.partial; }
  /** Resolves once the map shows the text of every .md it has (or that cannot be read now). */
  whole(): Promise<void> { return this.docs.whole(); }
}
