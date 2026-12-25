// The .md files a map shows, when the map is saved, opened, checked or merged (docs/design/embedded-markdown.md §7.2,
// EM2): each text goes into its .md, the .forma gets the map with the texts folded away, and what the .md files have
// that is new comes into the map. What a text and its file last agreed on is kept by store/mapdocs.ts. A part of
// FileSaver (store/filesaver.ts): it does nothing in a map that shows no .md. No page, no Obsidian, no timers.

import type { RawSheet, RawTopic, XmindDoc } from '../xmind';
import { DOC_KEY, openOf } from '../dockey';
import { KEEP_KEY } from '../note/keep';
import { type FoldedDoc, docHolders, docTopics, placesOf, silentIn, titlesOf } from './fold';
import type { Kept } from './livesnap';
import { copyDoc, copySheets, nameOf, sameBytes, sameDoc } from './mapcopy';
import { MapDocs } from './mapdocs';
import type { MapStore } from './mapstore';
import type { MdFiles } from './mdfile';
import type { SavedFile } from './savedfile';
import type { SaverParts, Stamped } from './saverparts';
import type { Written } from './merge';
import { conflictOriginal, savesOf, setSaves } from './saves';
import { notWritten, onlyInMap } from './savewords';

/** How the field that shows an .md is in a map's text (in a title its quotes would be escaped). */
const DOC_FIELD = `"${DOC_KEY}"`;

/** Did a Node's words go from one file to another? */
const crossed = (before: Map<string, string> | null, now: Map<string, string>): boolean =>
  [...now].some(([id, file]) => { const was = before ? before.get(id) : ''; return was !== undefined && was !== file; });

export class DocSaver {
  private readonly file: SavedFile;
  /** The .md files the map shows; null where there are none to be had: a map that shows some keeps them folded, by name only. */
  private readonly docs: MapDocs | null;
  /** Which file held the words of each Node when the files were last written or read (fold.ts placesOf); null: no .md shown. */
  private places: Map<string, string> | null = null;
  /** The Nodes whose note Markdown has no place for, at the last save (null: none since the map was opened): each is said once. */
  private silent: ReadonlySet<string> | null = null;

  constructor(
    private readonly s: Pick<SaverParts, 'file' | 'store' | 'queued' | 'title' | 'tell' | 'newId' | 'check' | 'idle' | 'whenTypingEnds' | 'newer' | 'drop' | 'send' | 'writeNow'>,
    md?: MdFiles,
  ) {
    this.file = s.file;
    this.docs = md ? new MapDocs(md, {
      sheets: () => this.s.store?.doc.sheets ?? [],
      ask: () => this.s.check(),
      moved: () => { this.s.store?.settle(null); this.s.store?.changed(null); },
    }) : null;
  }

  /** The map was opened: the .md files it shows are read, and shown as they come (EM2). Till then it has their names. */
  open(): void {
    const store = this.s.store;
    if (!this.docs || !store || !this.docs.any()) return;
    this.docs.fill(store.doc.sheets);
    this.places = placesOf(store.doc.sheets);
    this.s.check();
  }

  /** Nobody has the map open any more. */
  close(): void { this.docs?.close(); }

  /** Does the map whose sheets have the text [content] show any .md (that can be written here)? */
  shows(content: string): boolean { return this.docs !== null && content.includes(DOC_FIELD); }

  /** A map that shows no .md is being written. */
  none(): void { this.places = null; }

  /** The saves waiting with the maps [older] (oldest first) are dropped: what only they have of an .md that went from the map since is kept. */
  dropping(older: Kept[]): void {
    if (!this.docs || older.length === 0) return;
    const texts = older.map((sheets) => (typeof sheets === 'string' ? sheets : JSON.stringify(sheets))).filter((c) => c.includes(DOC_FIELD));
    if (texts.length > 0) this.docs.dropping(texts.map((c) => JSON.parse(c) as RawSheet[]));
  }

  /** The sheets [content], which show .md files, for a draft: folded, with the texts that are not in their files yet. */
  forDraft(content: string): string {
    const docs = this.docs!; // (shows(content) said so)
    const sheets = JSON.parse(content) as RawSheet[];
    const texts = docs.fold(sheets);
    docs.keepDrafts(sheets, docs.changed(texts), this.file.editedAt); // (what is typed in an .md may not be in it yet either)
    return JSON.stringify(sheets);
  }

  /**
   * Writes a map that shows .md files (EM2, docs/design/embedded-markdown.md §7.2): each text that changed into its file,
   * and the map with the texts folded away, if anything but the texts changed. No moment leaves words in no file:
   * - an .md that cannot be written: its text goes into the .forma (a draft) until it can;
   * - a Node that moved from one file to another (a card dragged out of a board): the .forma has the new texts too
   *   before any file is written, and lets go of them after.
   */
  async write(s: Stamped, content: string, put: boolean, always: boolean): Promise<boolean> {
    const docs = this.docs!; // (shows(content) said so)
    const at = this.file.editedAt;
    const sheets = JSON.parse(content) as RawSheet[];
    const places = placesOf(sheets);
    const texts = docs.fold(sheets);
    const changed = docs.changed(texts);
    this.tellSilent(texts, content);
    let entries = s.entries, first = false;
    if (changed.length > 0 && crossed(this.places, places)) {
      const both = copySheets(sheets);
      docs.keepDrafts(both, changed, at);
      const id = this.s.newId();
      const doc: XmindDoc = { sheets: [], entries: { ...entries } };
      setSaves(doc, [id, ...savesOf(doc).filter((x) => x !== s.id)]);
      if (!(await this.s.send(doc.entries, JSON.stringify(both), id, put))) return false; // the file is newer: merged with it, all is written there
      // The save after it comes from it, and so does the map.
      setSaves(doc, [...(s.id ? [s.id] : []), ...savesOf(doc)]);
      entries = doc.entries;
      if (this.s.store) setSaves(this.s.store.doc, savesOf(this.s.store.doc).flatMap((x) => (x === s.id ? [x, id] : [x])));
      first = true;
    }
    const r = await docs.write(changed, at);
    for (const f of r.failed) if (f.first) this.s.tell(this.file.path, notWritten(f, nameOf(this.file.path)));
    this.tellCopies(r.copies);
    const failed = r.failed.map((f) => f.doc);
    const disk = this.file.doc();
    if (!always && !first && disk) {
      const steady = docs.steady(sheets, texts, disk.sheets);
      docs.keepDrafts(steady, failed, at);
      if (sameDoc({ sheets: steady, entries }, disk)) {
        // Only words of .md files changed: the .forma stays as it is (and the save id goes, since no file has it).
        if (this.s.store) setSaves(this.s.store.doc, savesOf(this.s.store.doc).filter((x) => x !== s.id));
        this.file.unsaved = false;
        this.places = places;
        const there = await this.file.read();
        if (there !== null && this.file.known !== null && !sameBytes(there, this.file.known)) {
          if (this.s.store?.typing) this.s.whenTypingEnds();
          else await this.s.newer(there, this.s.queued > 0);
        }
        await this.sync(false);
        return true;
      }
    }
    docs.keepDrafts(sheets, failed, at);
    if (!(await this.s.send(entries, JSON.stringify(sheets), s.id, put))) return false;
    this.places = places;
    await this.sync(false);
    return true;
  }

  /**
   * Takes what the .md files have that the map does not show yet into the map ([read]: looks at the files first, and
   * tries those again that could not be written), and writes what they do not have. Not under typing: it runs again when that ends.
   */
  async sync(read: boolean): Promise<void> {
    const docs = this.docs, store = this.s.store;
    if (!docs || !store || this.file.closed || !docs.any()) return;
    if (read) await docs.read();
    if (!docs.due(read)) return;
    if (store.typing) {
      this.s.whenTypingEnds();
      return;
    }
    await docs.remember();
    const formaAt = (await this.file.files.modified?.(this.file.path).catch(() => null)) ?? 0;
    if (store.typing || this.file.closed) { if (!this.file.closed) this.s.whenTypingEnds(); return; }
    const queued = this.s.queued;
    const r = docs.adopt(this.file.editedAt, read, formaAt);
    if (r.changed) store.shown();
    // Saves waiting from before have older texts: they are dropped, and the map as it is now is written.
    const write = r.dirty || (r.changed && queued > 0);
    if (r.changed && !write) this.places = placesOf(store.doc.sheets);
    if (write && queued > 0) this.s.drop();
    const { made, error, only, forma } = await docs.writeCopies();
    this.tellCopies(made.filter((c) => !c.gone).map((c) => c.path));
    for (const c of made) if (c.gone) this.s.tell(this.file.path, `${nameOf(conflictOriginal(c.path) ?? c.path)} is not shown any more (the file it was in changed), and it lacked your last changes: they are in ${nameOf(c.path)}.`);
    if (error) this.s.tell(this.file.path, `a copy of what was changed could not be written (${error.message}); ${only ? 'it is in no file yet: keep Forma open, it is tried again' : `it is kept in ${nameOf(this.file.path)} and tried again`}.`);
    if (!write && !forma) return;
    await this.s.writeNow(store.doc, false);
    this.s.title.wroteMap(store.doc);
  }

  /** A note that Markdown has no place for stays in the .forma ([texts]: the files, of the map with the text [content]): said when it comes to be so. */
  private tellSilent(texts: FoldedDoc[], content: string): void {
    const before = this.silent ?? silentIn(this.file.doc()?.sheets ?? []);
    this.silent = new Set(texts.flatMap((d) => d.silent));
    const fresh = texts.map((d) => ({ file: d.file, ids: d.silent.filter((id) => !before.has(id)) })).filter((d) => d.ids.length > 0);
    if (fresh.length === 0) return;
    const titles = titlesOf(JSON.parse(content) as RawSheet[]);
    for (const { file, ids } of fresh) this.s.tell(this.file.path, onlyInMap(ids.map((id) => titles.get(id) ?? ''), file, this.file.path));
  }

  private tellCopies(copies: string[]): void {
    for (const c of copies) this.s.tell(this.file.path, `${nameOf(conflictOriginal(c) ?? c)} was changed here and elsewhere on the same lines: the later version is kept, the other is in ${nameOf(c)}.`);
  }

  /**
   * [sheets] (the map, or Nodes of it for another file) as a file has them: the texts of the .md files folded away, but
   * for what those have not got yet. The very same sheets when none is unfolded.
   */
  asFile(sheets: RawSheet[]): RawSheet[] {
    if (!this.docs || !docTopics(sheets).some((t) => openOf(t))) return sheets;
    let out = copySheets(sheets);
    const texts = this.docs.fold(out);
    const disk = this.file.doc();
    if (disk) out = this.docs.steady(out, texts, disk.sheets);
    this.docs.keepDrafts(out, this.docs.changed(texts), this.file.editedAt);
    return out;
  }

  docGone(t: RawTopic): boolean { return !!this.docs?.docGone(t); }
  /** The ids of the topics whose file is not there. */
  docsLost(): string[] { return this.docs?.lost() ?? []; }

  forget(id: string): void { this.docs?.forget(id); }

  /** Is there an .md whose text the map does not show yet? */
  get partial(): boolean { return !!this.docs?.any() && this.docs.unread(); }

  /** Resolves once the map shows the text of every .md it has (or that cannot be read now). */
  async whole(): Promise<void> {
    for (let i = 0; i < 5 && this.docs && this.partial && !this.s.store?.typing; i++) {
      await this.docs.read();
      await this.s.idle();
    }
  }

  /**
   * A copy of the map for a merge: the .md files folded away, and their texts as the map has them. What is kept for their lines
   * goes with those texts, not with the ones the .forma on disk was written for (steady): a merge asks whether they were changed here.
   * [written]: what the .forma would have, and which texts were here, to tell whether the Nodes that show them were changed.
   */
  folded(doc: XmindDoc): { doc: XmindDoc; texts: Map<string, string>; written: Written } {
    const out = copyDoc(doc);
    if (!this.docs?.any()) return { doc: out, texts: new Map(), written: { kept: new Map(), had: new Set(), came: new Set(), read: new Set() } };
    const docs = this.docs.fold(out.sheets), disk = this.file.doc();
    const kept = new Map(disk ? docHolders(this.docs.steady(out.sheets, docs, disk.sheets)).map(({ id, holder }) => [id, holder[KEEP_KEY]]) : []);
    return { doc: out, texts: new Map(docs.map((d) => [d.id, d.text])), written: { kept, ...this.docs.known() } };
  }

  /** The texts of the .md files as the map [doc] has them now. */
  texts(doc: XmindDoc): Map<string, string> { return this.docs?.any() ? this.folded(doc).texts : new Map<string, string>(); }

  /** [doc] (as a file has it) replaces the map: the .md files it shows are unfolded ([texts]: as the map had them till now). Whether there was undo to lose. */
  show(store: MapStore, doc: XmindDoc, texts: ReadonlyMap<string, string>): boolean {
    this.docs?.fill(doc.sheets, texts, true);
    const had = store.reload(doc);
    if (this.docs?.any()) this.s.check(); // the ones not read yet
    return had;
  }
}
