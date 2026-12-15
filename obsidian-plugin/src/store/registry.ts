// Every open map file, by path: one MapStore per file for the whole plugin (docs/design/file-sync.md §4, N4).
// A view, or quick capture, opens the file's store here and releases it when done; the store goes once nobody holds
// it and its saves have finished. No page, no Obsidian, no timers (FS14).

import { readMap } from '../forma';
import type { Files } from '../core/files';
import { FileSaver, MapStore, type SaverOptions, type StoreView } from './mapstore';

interface Entry {
  /** The store once the file is read (several openers at once share the one read). */
  ready: Promise<MapStore>;
  saver: FileSaver;
  /** The store once read (so a check can start at once). */
  store?: MapStore;
  /** Openers that have not released it yet. */
  holds: number;
}

export class MapStores {
  private readonly entries = new Map<string, Entry>();
  /** Stores whose file was deleted while views still hold them: a file made again at that path brings them back. */
  private readonly gone = new Map<string, Entry>();

  /** [tell]: something the person must know about the file at path (a failed save, a newer version read in). */
  constructor(private readonly files: Files, private readonly tell: (path: string, message: string) => void, private readonly options: Omit<SaverOptions, 'tell'> = {}) {}

  /**
   * The store of the map file [path], read from the file when no one has it open. Every call is matched by one
   * release. Throws (and holds nothing) when the file cannot be read.
   */
  async open(path: string): Promise<MapStore> {
    let entry = this.entries.get(path);
    if (!entry) {
      const saver = new FileSaver(this.files, path, { ...this.options, tell: this.tell });
      const made: Entry = {
        saver,
        holds: 0,
        ready: this.files.readBytes(path).then((bytes) => {
          const store = new MapStore(readMap(bytes), saver);
          saver.known = bytes;
          saver.store = store;
          made.store = store;
          return store;
        }),
      };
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
    return store;
  }

  /**
   * Gives back what open() gave ([view] stops hearing about edits). Nobody waits for the saves (FS14): when the last
   * holder lets go, the store goes as soon as they have finished, unless someone opened it again meanwhile.
   */
  release(store: MapStore, view?: StoreView): void {
    if (view) store.detach(view);
    const gone = [...this.gone].find(([, e]) => e.saver === store.saver);
    if (gone) {
      gone[1].holds = Math.max(0, gone[1].holds - 1);
      if (gone[1].holds === 0) this.gone.delete(gone[0]);
      return;
    }
    const entry = [...this.entries.values()].find((e) => e.saver === store.saver);
    if (!entry) return;
    entry.holds = Math.max(0, entry.holds - 1);
    if (entry.holds > 0) return;
    const drop = (): void => {
      if (entry.holds === 0 && entry.saver.pending === 0 && this.entries.get(entry.saver.path) === entry) this.entries.delete(entry.saver.path);
    };
    if (entry.saver.pending === 0) drop();
    else void store.idle().then(drop);
  }

  /** The vault says the file at [path] changed (or was made): its store, if open, looks at it (FS7, FS8). */
  changedOutside(path: string): void {
    const back = this.entries.has(path) ? undefined : this.gone.get(path);
    if (back) {
      // Deleted and made again (how some file watchers report Syncthing replacing a file): the open map goes on.
      this.gone.delete(path);
      back.saver.reopen();
      this.entries.set(path, back);
    }
    const entry = this.entries.get(path);
    if (entry?.store) entry.store.check();
    else void entry?.ready.then((s) => s.check(), () => {}); // still being read: it reads the newest anyway, but look once more
  }

  /** The file (or a folder holding it) moved from [from] to [to]: its store keeps going, saving to the new place. */
  rename(from: string, to: string): void {
    for (const [path, entry] of [...this.entries]) {
      const moved = path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : null;
      if (moved === null) continue;
      this.entries.delete(path);
      entry.saver.path = moved;
      // A store already at the new place lost its file to this one: it saves nothing more there.
      const replaced = this.entries.get(moved);
      if (replaced && replaced !== entry) replaced.saver.closed = true;
      this.entries.set(moved, entry);
    }
  }

  /** The file (or a folder holding it) was deleted: its store saves nothing more (a save would make the file again). */
  deleted(path: string): void {
    for (const [p, entry] of [...this.entries]) {
      if (p !== path && !p.startsWith(`${path}/`)) continue;
      entry.saver.closed = true;
      this.entries.delete(p);
      if (entry.holds > 0) this.gone.set(p, entry);
    }
  }

  /** How many files are held now (for tests). */
  get size(): number { return this.entries.size; }
}
