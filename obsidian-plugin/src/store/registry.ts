// Every open map file, by path: one MapStore per file for the whole plugin (docs/design/file-sync.md §4, N4).
// A view, or quick capture, opens the file's store here and releases it when done; the store goes once nobody holds
// it and its saves have finished. No page, no Obsidian, no timers (FS14).

import { readMap } from '../forma';
import type { RawSheet, XmindDoc } from '../xmind';
import { speed } from '../core/speedlog';
import type { Files } from '../core/files';
import { FileSaver } from './filesaver';
import { docTopics } from './fold';
import { MapStore, type StoreView } from './mapstore';
import { ReadOnlySaver, type SaverOptions } from './saver';
import { MemoryVersions, isConflictCopy, movedPath, syncOriginal } from './saves';
import { namesOf } from './filename';
import { isPage } from '../page';
import { FUSE_NOTICE } from './livesnap';
import { MdFiles, type MdOptions } from './mdfile';

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** A store nobody holds lets go of the .md files it showed. */
const letGo = (entry: Entry): void => { if (entry.saver instanceof FileSaver) entry.saver.closeDocs(); };

interface Entry {
  /** The store once the file is read (several openers at once share the one read). */
  ready: Promise<MapStore>;
  saver: FileSaver | ReadOnlySaver;
  /** The store once read (so a check can start at once). */
  store?: MapStore;
  /** Openers that have not released it yet. */
  holds: number;
}

export class MapStores {
  private readonly entries = new Map<string, Entry>();
  /** Stores whose file was deleted while views still hold them: a file made again at that path brings them back. */
  private readonly gone = new Map<string, Entry>();
  /** Files that went and may only have been moved by another program: their stores are kept until that is known (A3). */
  private readonly kept = new Map<string, MapStore>();
  /** Renames Forma is making now ("from\u0000to"): the vault's event for one of them is not a rename by hand (PG2). */
  private readonly own = new Set<string>();
  /** The .md files the open maps show, one of each for all of them (EM2). */
  private readonly md: MdFiles;

  /** [tell]: something the person must know about the file at path (a failed save, a newer version read in). */
  constructor(private readonly files: Files, private readonly tell: (path: string, message: string) => void, private readonly options: Omit<SaverOptions, 'tell' | 'md'> & Pick<MdOptions, 'wait'> = {}) {
    this.md = new MdFiles(files, { now: options.now, wait: options.wait, tell, versions: options.versions ?? new MemoryVersions() });
  }

  /**
   * The store of the map file [path], read from the file when no one has it open. Every call is matched by one
   * release. Throws (and holds nothing) when the file cannot be read.
   */
  async open(path: string, whole = false): Promise<MapStore> {
    let entry = this.entries.get(path);
    if (!entry) {
      // A conflict copy opens read-only (FS16): nothing typed there would survive its merge into the map.
      const saver = isConflictCopy(path) ? new ReadOnlySaver(path, this.tell) : new FileSaver(this.files, path, {
        ...this.options,
        tell: this.tell,
        md: this.md,
        moved: (from, to) => this.rename(from, to),
        renaming: (from, to, on) => { if (on) this.own.add(`${from}\u0000${to}`); else this.own.delete(`${from}\u0000${to}`); },
      });
      const readStart = performance.now();
      const made: Entry = {
        saver,
        holds: 0,
        ready: this.files.readBytes(path).then(async (bytes) => {
          speed.add('open read', performance.now() - readStart, `${(bytes.length / 1024).toFixed(0)} KB`);
          const doc = speed.time('open parse', () => readMap(bytes));
          const store = new MapStore(doc, saver, () => this.tell(saver.path, `${nameOf(saver.path)}: ${FUSE_NOTICE}`));
          if (saver instanceof FileSaver) {
            saver.read(bytes, doc);
            await saver.lineage(doc); // a copy of another map file starts its own names (FN11)
            saver.store = store;
            saver.openDocs(); // the .md files it shows
            saver.recover(); // what a page that went with a save not finished kept (web)
          }
          made.store = store;
          return store;
        }),
      };
      // Syncthing's conflict copies of the map left while it was closed are merged in now (FS12), and so are files
      // with a name the map had before, brought back by Syncthing (FN11).
      if (saver instanceof FileSaver) {
        void made.ready.then(async (store) => {
          const old = namesOf(store.doc).slice(1);
          for (const p of (await this.files.list?.(dirOf(saver.path)).catch(() => [])) ?? []) {
            if (syncOriginal(p) === saver.path) saver.takeIn(p);
            else if (p !== saver.path && this.mayBeOld(p) && old.includes(nameOf(syncOriginal(p) ?? p))) saver.takeInOld(p, () => this.free(p));
          }
        }, () => {});
      }
      // A file that cannot be read leaves nothing behind: the next open tries again.
      made.ready.catch(() => { if (this.entries.get(saver.path) === made) this.entries.delete(saver.path); });
      this.entries.set(path, (entry = made));
    }
    entry.holds++;
    let store: MapStore;
    try {
      store = await entry.ready;
    } catch (e) {
      entry.holds--;
      throw e;
    }
    // (A map with no .md is handed over at once, as ever: an edit made right away goes before a conflict copy is merged in.)
    if (whole && store.saver instanceof FileSaver && store.saver.partial) await store.saver.whole();
    return store;
  }

  /**
   * The first sheet (a copy) of the map [path] that is open here, with its .md files as they are now; null when nobody
   * has it open, it shows no .md, something is typed in it, or it cannot take in now what the disk has: the files say it then. A line of
   * an .md that the .forma has no record of keeps its id in an open map, whatever its words become (EM7).
   */
  async sheetNow(path: string): Promise<RawSheet | null> {
    const entry = this.entries.get(path), store = entry?.store;
    if (!entry || !store || !(entry.saver instanceof FileSaver) || store.typing || docTopics(store.doc.sheets).length === 0) return null;
    store.check();
    await store.idle();
    if (this.entries.get(path) !== entry || store.typing || entry.saver.partial || entry.saver.closed) return null;
    return JSON.parse(JSON.stringify(store.doc.sheets[0])) as RawSheet;
  }

  /** open() for whoever works on the map without showing it (quick capture, doors, the page list): with the text of every .md it shows. */
  openWhole(path: string): Promise<MapStore> { return this.open(path, true); }

  /**
   * Gives back what open() gave ([view] stops hearing about edits). Nobody waits for the saves (FS14): when the last
   * holder lets go, the store goes as soon as they have finished, unless someone opened it again meanwhile.
   */
  release(store: MapStore, view?: StoreView): void {
    if (view) store.detach(view);
    const gone = [...this.gone].find(([, e]) => e.saver === store.saver);
    if (gone) {
      gone[1].holds = Math.max(0, gone[1].holds - 1);
      if (gone[1].holds === 0) { this.gone.delete(gone[0]); letGo(gone[1]); }
      return;
    }
    const entry = [...this.entries.values()].find((e) => e.saver === store.saver);
    if (!entry) return;
    entry.holds = Math.max(0, entry.holds - 1);
    if (entry.holds > 0) return;
    store.verify(); // the last holder lets go: a snapshot a save was handed and that was never compared with the map is, now
    const drop = (): void => {
      if (entry.holds > 0 || this.entries.get(entry.saver.path) !== entry) return;
      if (entry.saver.pending > 0) { void store.idle().then(drop); return; } // (what it waited for can ask for more: an .md that was read just now)
      this.entries.delete(entry.saver.path);
      letGo(entry);
    };
    drop();
  }

  /**
   * The vault says the file at [path] changed (or was made): its store, if open, looks at it (FS7, FS8). A Syncthing
   * conflict copy of an open map is merged into it (FS12); one of a closed map waits until the map is opened.
   */
  changedOutside(path: string): void {
    if (this.md.changed(path)) return; // an .md that a map shows, or Syncthing's conflict copy of one
    const original = syncOriginal(path);
    if (original !== null) {
      const saver = this.entries.get(original)?.saver;
      if (saver instanceof FileSaver) saver.takeIn(path);
      else this.oldName(path);
      return;
    }
    if (!this.entries.has(path) && !this.gone.has(path)) this.oldName(path);
    const back = this.entries.has(path) ? undefined : this.gone.get(path);
    if (back) {
      // Deleted and made again (how some file watchers report Syncthing replacing a file): the open map goes on.
      this.gone.delete(path);
      if (back.saver instanceof FileSaver) back.saver.reopen();
      this.entries.set(path, back);
    }
    const entry = this.entries.get(path);
    if (entry?.store) entry.store.check();
    else void entry?.ready.then((s) => s.check(), () => {}); // still being read: it reads the newest anyway, but look once more
  }

  /**
   * The .md [from] that open maps show and cannot find is the file [to] now (moved while Obsidian was closed, EM3): the
   * maps follow, as for a rename that was seen.
   */
  foundMoved(from: string, to: string): void { this.md.renamed(from, to); }

  /**
   * The .forma file [path], not open here, changed or appeared: it may be an open map under a name that map had before
   * (FN11), brought back by Syncthing. Each open map in the folder that was ever renamed looks at it.
   */
  private oldName(path: string): void {
    if (!this.mayBeOld(path)) return;
    for (const entry of this.entries.values()) {
      const saver = entry.saver;
      if (!(saver instanceof FileSaver) || !entry.store || saver.closed || saver.path === path || dirOf(saver.path) !== dirOf(path)) continue;
      const names = namesOf(entry.store.doc);
      // Only a map settled under its own name that has had other names can have [name] as an old name (or have been
      // renamed in a race with it): no file is read for the others.
      if (names[0] !== nameOf(saver.path) || names.length < 2) continue;
      saver.takeInOld(path, () => this.free(path));
    }
  }

  /** Could [path] be a map under an older name: a .forma file, or Syncthing's conflict copy of one (not Forma's own copy)? */
  private mayBeOld(path: string): boolean {
    const original = syncOriginal(path);
    if (original === null && isConflictCopy(path)) return false;
    return (original ?? path).toLowerCase().endsWith('.forma');
  }

  /** Nobody has the file at [path] open here (its store is not held, nor kept after a delete). */
  private free(path: string): boolean {
    return !this.entries.has(path) && !this.gone.has(path);
  }

  /**
   * The file (or a folder holding it) moved from [from] to [to]: its store keeps going, saving to the new place. A
   * rename Forma did not make itself (by hand, a command, another plugin) gives a page its new name as its title
   * (page-space.md §5, PG2), also when the page is not open.
   */
  rename(from: string, to: string): void {
    this.md.renamed(from, to);
    this.options.drafts?.moved?.(from, to); // (before a map is opened at its new place)
    const byHand = !this.own.has(`${from}\u0000${to}`);
    let open = false;
    for (const [path, entry] of [...this.entries]) {
      const moved = path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : null;
      if (moved === null) continue;
      open = true;
      this.entries.delete(path);
      if (entry.saver instanceof FileSaver) entry.saver.moveTo(moved, byHand);
      else entry.saver.path = moved;
      // A store already at the new place lost its file to this one: it saves nothing more there.
      const replaced = this.entries.get(moved);
      if (replaced && replaced !== entry) replaced.saver.closed = true;
      this.entries.set(moved, entry);
    }
    if (!open && byHand && nameOf(from) !== nameOf(to) && to.toLowerCase().endsWith('.forma') && !isConflictCopy(to) && syncOriginal(to) === null) void this.titleAfterName(to);
  }

  /**
   * The page at [path], not open here, was renamed by hand: it is opened, its title takes the file's name, and it is let
   * go once that is saved (PG2). A mind map, or a page whose file already says it was saved under this name (the rename
   * came from the other device), is only read.
   */
  private async titleAfterName(path: string): Promise<void> {
    if (!this.options.rootTitle || this.entries.has(path)) return;
    try {
      const doc = readMap(await this.files.readBytes(path));
      if (!isPage(doc.sheets[0]?.rootTopic) || namesOf(doc)[0] === nameOf(path)) return;
    } catch {
      return; // gone again, or cannot be read: nothing to do
    }
    let store: MapStore;
    try {
      store = await this.open(path);
    } catch {
      return;
    }
    try {
      if (store.saver instanceof FileSaver) await store.saver.titleFromName();
      await store.idle();
    } finally {
      this.release(store);
    }
  }

  /**
   * The file (or a folder holding it) was deleted: its store saves nothing more (a save would make the file again).
   * [maybeMoved]: another program may only have moved it (store/outsidemoves.ts): what is changed in the map now is kept,
   * also when its view closes, until movedOutside() says where the file is or notMoved() that it was not moved.
   */
  deleted(path: string, maybeMoved = false): void {
    this.md.deleted(path);
    const entry = maybeMoved ? this.entries.get(path) : undefined;
    if (entry?.store && entry.saver instanceof FileSaver && entry.holds > 0 && !this.kept.has(path)) {
      entry.holds++;
      entry.saver.mayComeBack = true;
      this.kept.set(path, entry.store);
    }
    for (const [p, entry] of [...this.entries]) {
      if (p !== path && !p.startsWith(`${path}/`)) continue;
      entry.saver.closed = true;
      this.entries.delete(p);
      if (entry.holds > 0) this.gone.set(p, entry);
      else letGo(entry);
    }
  }

  /** The file [from], deleted a moment ago, is the file [to]: another program moved it. Its open map goes on there. */
  movedOutside(from: string, to: string): void {
    const entry = this.gone.get(from);
    // (Opened at its new place already: that one goes on, and has what the file has.)
    if (entry && !entry.store) this.gone.delete(from); // (it went while it was being read: it is read anew at its new place)
    else if (entry && !this.entries.has(to) && !this.entries.has(from) && entry.saver instanceof FileSaver) {
      this.gone.delete(from);
      entry.saver.reopen();
      this.entries.set(from, entry);
    }
    this.rename(from, to);
    this.entries.get(to)?.store?.check(); // what was changed while the file was away is saved there
    this.letKept(from);
  }

  /** The file [path], deleted a while ago, was not moved: it is nowhere, or at its own place again. */
  notMoved(path: string): void { this.letKept(path); }

  private letKept(path: string): void {
    const store = this.kept.get(path);
    if (!store) return;
    this.kept.delete(path);
    if (store.saver instanceof FileSaver) store.saver.notComing();
    this.release(store);
  }

  /** The maps open here, and the .md files they show, that are at [path] or in the folder [path]. */
  openAt(path: string): string[] { return [...this.entries.keys()].filter((p) => movedPath(p, path, path) !== null).concat(this.md.at(path)); }

  /** The maps open here in which something can be taken back, or done again. */
  undoable(): string[] { return [...this.entries].filter(([, e]) => e.store?.undoable).map(([path]) => path); }

  /**
   * The map at [path] follows files that moved ([moves], done already): the .md files it shows are found where they are
   * now, and [change] does the rest (its links, moves/links.ts). No undo step (MapStore.follow). Whether the file has it.
   */
  async follow(path: string, moves: readonly { from: string; to: string }[], change: (sheets: RawSheet[]) => boolean): Promise<boolean> {
    const store = await this.open(path);
    try {
      if (store.readOnly) return true; // (a conflict copy: what it has is merged into its map, whose links follow)
      for (const m of moves) this.md.renamed(m.from, m.to);
      await store.idle();
      const failed = store.saver.failures;
      store.follow(change);
      await store.idle();
      return store.saver.failures === failed;
    } finally {
      this.release(store);
    }
  }

  /**
   * The map at [from] is the one at [into] before it was moved there, changed on a device that had not heard of that: it is
   * merged into that one, and goes to the trash. [change]: its links, as they are to be at the new place. 'later': not
   * now (something is typed in it, or it could not be saved); 'cannot': it is only looked at (a conflict copy).
   */
  async takeMoved(from: string, into: string, change: (doc: XmindDoc) => void): Promise<'taken' | 'later' | 'cannot'> {
    const store = await this.open(into, true);
    try {
      if (!(store.saver instanceof FileSaver)) return 'cannot';
      store.saver.takeInMoved(from, () => this.free(from), change);
      await store.idle();
      return (await this.files.exists(from)) ? 'later' : 'taken';
    } finally {
      this.release(store);
    }
  }

  /** The same for the steps only of the map open at [path] (MapStore.followSteps). */
  followSteps(path: string, change: (sheets: RawSheet[]) => boolean): void { this.entries.get(path)?.store?.followSteps(change); }

  /** The .md at [path] follows files that moved: [change] is made in its text as it is now, also where a map shows it. Whether the file has it. */
  followNote(path: string, change: (text: string) => string): Promise<boolean> {
    return this.md.change(path, change, () => (this.options.now?.() ?? new Date()).getTime());
  }

  /** The id of the central Node of the map open at [path]; null when it is not open. */
  rootIdOf(path: string): string | null { return this.entries.get(path)?.store?.doc.sheets[0]?.rootTopic?.id ?? null; }

  /**
   * Writes every save that waits for the next frame now (Q2): the app is going to the background, losing focus or
   * quitting, or a window is closing. A save that was asked for is never kept back past that.
   */
  flush(): void {
    for (const entry of [...this.entries.values(), ...this.gone.values()]) if (entry.saver instanceof FileSaver) entry.saver.flush();
  }

  /** Resolves once every save asked for so far, in every open file, has been written (or failed); nothing waits for a frame. */
  async settled(): Promise<void> {
    this.flush();
    // What the .md files say is taken in by the maps, which can ask for more of them (a file shown in another).
    const savers = (): (FileSaver | ReadOnlySaver)[] => [...this.entries.values(), ...this.gone.values()].map((e) => e.saver);
    do {
      await this.md.idle();
      await Promise.all(savers().map((s) => s.idle()));
    } while (this.md.size > 0 && (this.md.busy || savers().some((s) => s.pending > 0)));
  }

  /** How many files are held now (for tests). */
  get size(): number { return this.entries.size; }
}
