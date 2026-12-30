// The files the page list writes (docs/design/page-tree.md §5, §6, PT3): a page's place (its upper page and rank, the
// `formaTree` mark on its root) set in one or more pages, a new page made, a page deleted. Every map file is written and
// removed in store/ (src/boundaries.test.ts): the marks go through each file's MapStore (shared with a tab that shows
// it), so its FileSaver looks at the disk before it writes and a page open in a tab shows the change.
// A place is no undo step of the page (MapStore.step keeps it: the list's own actions are each other's way back).
// Several pages are written all or none: when one cannot be (a read-only copy, a file that cannot be opened or saved),
// the others are left as they were, or put back, and a notice says which.
// No page, no Obsidian.

import type { Files } from '../core/files';
import type { PageFile, TreeMark, TreeWrite } from '../pagetree';
import type { FileMove } from '../pagelist';
import type { XmindDoc } from '../xmind';
import { fileLabel } from '../door';
import { type MapStore, setPlace } from './mapstore';
import { TREE_KEY, nameOf, pageFileOf, pageInfoOf, treeOf } from '../pagetree';
import { writeMap } from '../forma';
import { isPage } from '../page';
import { newId } from '../edit';
import { setNames } from './filename';

export interface PageMarksDeps {
  /** The one document of each map file (store/registry.ts MapStores), shared with the tabs that show it. */
  stores: { open(path: string): Promise<MapStore>; release(store: MapStore): void };
  /** The app's own delete (asks as the person set it) and rename (links follow). Left out: pages cannot be deleted or moved from the list. */
  files?: Pick<Files, 'remove' | 'rename'>;
  /** New map files: made (read back, never over a file that is there) and taken away again (store/doorfiles.ts). Left out: no copies. */
  made?: { create(path: string, bytes: Uint8Array): Promise<void>; discard(path: string): Promise<void> };
  /** Waits for every save under way (a file is not moved under its own save). */
  settled?(): Promise<void>;
  /** A new central Node id for a copy (edit.ts newId when left out). */
  newId?(): string;
  notice(message: string): void;
}

/** What a move or a copy of pages does (pagelist.ts pastePlan): the files, the page's place where it lands, the places written there first. */
export interface PagesMove { files: FileMove[]; along: FileMove[]; top: TreeMark; others: TreeWrite[] }
/** A copy where the list was not asked for a place ([top] null): the pages keep their own. */
export type PagesCopy = Omit<PagesMove, 'top' | 'along'> & {
  along?: FileMove[]; top: TreeMark | null;
  /** The new id for the copy of the file at [from] (one from newId when left out). */
  fresh?(from: string): string;
};

const plainMark = (m: TreeMark): TreeMark => (m.parent ? { parent: m.parent, rank: m.rank } : { rank: m.rank });

/**
 * [doc] as a copy, at [to]: its central Node has the id [fresh] (else a door, a subpage or a link would take the copy for
 * the page), everything in it that named the old id names the new one (a relationship, a link to the page itself
 * "[[#^id"; a link that names another file stays), its upper page is named by [parent] (null: as it was), its place is
 * [mark] when given, its file names start again (FN11: never taken for the page renamed), and a page is called by its
 * new name (PG2). Changes [doc].
 */
export function copyPage(doc: XmindDoc, to: string, fresh: string, mark: TreeMark | null, parent: (id: string) => string | undefined): void {
  const root = doc.sheets[0].rootTopic;
  const old = root.id;
  const local = `[[#^${old}`;
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') return v === old ? fresh : v.includes(local) ? v.split(local).join(`[[#^${fresh}`) : v;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = swap(v[i]); return v; }
    if (v && typeof v === 'object') { const o = v as Record<string, unknown>; for (const k of Object.keys(o)) o[k] = swap(o[k]); return o; }
    return v;
  };
  for (const sheet of doc.sheets) swap(sheet);
  const tree = treeOf(root);
  if (mark) root[TREE_KEY] = plainMark(mark);
  else if (tree) root[TREE_KEY] = plainMark({ ...(tree.parent ? { parent: parent(tree.parent) ?? tree.parent } : {}), rank: tree.rank });
  setNames(doc, [to.slice(to.lastIndexOf('/') + 1)]);
  if (isPage(root)) root.title = nameOf(to);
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
  async write(writes: TreeWrite[], failed = 'nothing was moved'): Promise<boolean> {
    if (writes.length === 0) return true;
    const open: { path: string; store: MapStore }[] = [];
    try {
      for (const w of writes) {
        let store: MapStore;
        try { store = await this.d.stores.open(w.path); } catch { this.d.notice(`Forma: cannot open ${fileLabel(w.path)}; ${failed}`); return false; }
        open.push({ path: w.path, store });
        // A read-only copy saves nothing: its place would be on no disk.
        if (store.readOnly) { this.d.notice(`Forma: ${fileLabel(w.path)} is a read-only copy; ${failed}`); return false; }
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
      this.d.notice(`Forma: could not save ${bad.map((x) => fileLabel(open.find((o) => o.store === x.store)!.path)).join(', ')}; ${failed}`);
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

  /**
   * Moves the pages [m.files] to their new paths the app's way (links in notes follow; doors and Forma links find a page
   * by its central Node), the page's conflict copies with them, then writes the page's place there, with the places of
   * the other pages there that it needs (pages never placed, around it), all or none. All or none for the files too: a
   * file that cannot be moved puts back those moved before it, and nothing is written (a conflict copy that cannot go
   * along stays where it was, and a notice says so). No undo step anywhere (a file
   * operation, docs/decisions.md 2026-12-19): the list's Cut and Paste back is the way back.
   */
  async move(m: PagesMove): Promise<boolean> {
    const rename = this.d.files?.rename?.bind(this.d.files);
    if (!rename || m.files.length === 0) { this.d.notice('Forma: pages cannot be moved here'); return false; }
    await this.d.settled?.();
    const done: FileMove[] = [];
    for (const f of m.files) {
      try {
        await rename(f.from, f.to);
        done.push(f);
      } catch (e) {
        for (const d of done.reverse()) { try { await rename(d.to, d.from); } catch { /* told below: it stays moved */ } }
        this.d.notice(`Forma: could not move ${fileLabel(f.from)}: ${(e as Error).message}; nothing was moved`);
        return false;
      }
    }
    const left: string[] = [];
    for (const f of m.along) { try { await rename(f.from, f.to); } catch { left.push(f.from); } }
    if (left.length > 0) this.d.notice(`Forma: the conflict copy ${left.map(fileLabel).join(', ')} stayed where it was`);
    await this.write([...m.others, { path: m.files[0].to, mark: m.top }], 'it was moved; its place in the list was not written');
    return true;
  }

  /**
   * Copies the pages [m.files] to their new paths (what is typed and not saved yet included), each with a new central
   * Node id, the copied subpages under the copy (copyPage), the first one at the place [m.top]; then the places of the
   * other pages there that it needs. All or none: a copy that cannot be written takes back those made before it, and
   * nothing is written. [relink]: sets the links of a copy right for its place. What the
   * list shows of the copies; null when nothing was copied (a notice says why).
   */
  async copy(m: PagesCopy, relink?: (doc: XmindDoc, from: string, to: string) => void): Promise<PageFile[] | null> {
    const made = this.d.made;
    if (!made || m.files.length === 0) { this.d.notice('Forma: pages cannot be copied here'); return null; }
    const docs: { from: string; to: string; doc: XmindDoc }[] = [];
    for (const f of m.files) {
      let store: MapStore;
      try { store = await this.d.stores.open(f.from); } catch { this.d.notice(`Forma: cannot open ${fileLabel(f.from)}; nothing was copied`); return null; }
      try {
        store.settle(null); // what a tab of it is typing counts
        docs.push({ from: f.from, to: f.to, doc: { sheets: JSON.parse(JSON.stringify(store.fileDoc().sheets)), entries: { ...store.doc.entries } } });
      } finally {
        this.d.stores.release(store);
      }
    }
    const fresh = docs.map((d) => m.fresh?.(d.from) ?? (this.d.newId ?? newId)());
    const ids = new Map<string, string>();
    docs.forEach((d, i) => { const id = d.doc.sheets[0].rootTopic.id; if (!ids.has(id)) ids.set(id, fresh[i]); });
    docs.forEach((d, i) => copyPage(d.doc, d.to, fresh[i], i === 0 ? m.top : null, (id) => ids.get(id)));
    if (relink) for (const d of docs) relink(d.doc, d.from, d.to);
    const written: string[] = [];
    for (const d of docs) {
      try {
        await made.create(d.to, writeMap(d.doc, 'forma'));
        written.push(d.to);
      } catch (e) {
        for (const p of written) await made.discard(p).catch(() => {});
        this.d.notice(`Forma: could not write ${fileLabel(d.to)}: ${(e as Error).message}; nothing was copied`);
        return null;
      }
    }
    await this.write(m.others, 'it was copied; the places of the pages around it were not written');
    return docs.map((d) => pageFileOf(d.to, pageInfoOf(d.doc.sheets[0].rootTopic)));
  }
}
