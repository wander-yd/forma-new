// The files the page list writes (docs/design/page-tree.md §5, §6, PT3): a page's place (its upper page and rank, the
// `formaTree` mark on its root) set in one or more pages, a new page made, a page deleted. Every map file is written and
// removed in store/ (src/boundaries.test.ts): the marks go through each file's MapStore (shared with a tab that shows
// it), so its FileSaver looks at the disk before it writes and a page open in a tab shows the change.
// A place is no undo step of the page (MapStore.step keeps it: the list's own actions are each other's way back).
// Several pages are written all or none: when one cannot be (a read-only copy, a file that cannot be opened or saved),
// the others are left as they were, or put back, and a notice says which.
// No page, no Obsidian.

import type { Files } from '../core/files';
import type { TreeWrite } from '../pagetree';
import { fileLabel } from '../door';
import { type MapStore, setPlace } from './mapstore';
import { TREE_KEY } from '../pagetree';

export interface PageMarksDeps {
  /** The one document of each map file (store/registry.ts MapStores), shared with the tabs that show it. */
  stores: { open(path: string): Promise<MapStore>; release(store: MapStore): void };
  /** The app's own delete (asks as the person set it). Left out: pages cannot be deleted from the list. */
  files?: Pick<Files, 'remove'>;
  notice(message: string): void;
}

const markOf = (store: MapStore): Record<string, unknown> | null => {
  const m = store.doc.sheets[0]?.rootTopic?.[TREE_KEY];
  return m && typeof m === 'object' && !Array.isArray(m) ? (JSON.parse(JSON.stringify(m)) as Record<string, unknown>) : null;
};

export class PageMarks {
  constructor(private readonly d: PageMarksDeps) {}

  /**
   * Sets each page's mark as [writes] say, and waits until they are saved. True when all were; false (none changed,
   * a notice says why) when one of them cannot be.
   */
  async write(writes: TreeWrite[]): Promise<boolean> {
    if (writes.length === 0) return true;
    const open: { path: string; store: MapStore }[] = [];
    try {
      for (const w of writes) {
        let store: MapStore;
        try { store = await this.d.stores.open(w.path); } catch { this.d.notice(`Forma: cannot open ${fileLabel(w.path)}; nothing was moved`); return false; }
        open.push({ path: w.path, store });
        // A read-only copy saves nothing: its place would be on no disk.
        if (store.readOnly) { this.d.notice(`Forma: ${fileLabel(w.path)} is a read-only copy; nothing was moved`); return false; }
      }
      const done: { store: MapStore; before: Record<string, unknown> | null; failed: number }[] = [];
      writes.forEach((w, i) => {
        const store = open[i].store;
        const before = markOf(store);
        const failed = store.saver.failures;
        if (setPlace(store, w.mark ? { ...w.mark } : null)) done.push({ store, before, failed });
      });
      await Promise.all(done.map((x) => x.store.idle()));
      const bad = done.filter((x) => x.store.saver.failures > x.failed);
      if (bad.length === 0) return true;
      // One could not be saved: every page goes back to its place before (each saved again, so all agree).
      for (const x of done) setPlace(x.store, x.before);
      await Promise.all(done.map((x) => x.store.idle()));
      this.d.notice(`Forma: could not save ${bad.map((x) => fileLabel(open.find((o) => o.store === x.store)!.path)).join(', ')}; nothing was moved`);
      return false;
    } finally {
      for (const o of open) this.d.stores.release(o.store);
    }
  }

  /** Deletes the page [path] the app's own way (it may ask first). Whether it went. */
  async remove(path: string): Promise<boolean> {
    if (!this.d.files?.remove) { this.d.notice('Forma: pages cannot be deleted here'); return false; }
    try {
      return await this.d.files.remove(path);
    } catch (e) {
      this.d.notice(`Forma: could not delete ${fileLabel(path)}: ${(e as Error).message}`);
      return false;
    }
  }
}
