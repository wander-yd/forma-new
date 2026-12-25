// Versions of the map that come from elsewhere (docs/design/file-sync.md §7): the file was changed by Syncthing or another
// app, a conflict copy or the map under an older name lies beside it, or a page that went left a draft. Each is read in,
// or merged with the map where both changed; where both changed the same thing, the side that lost is kept in a copy.
// A part of FileSaver (store/filesaver.ts), whose queue runs all of it. No page, no Obsidian, no timers.

import type { XmindDoc } from '../xmind';
import { readMap } from '../forma';
import type { Draft } from './drafts';
import { joinNames, namesOf, olderName, raceWinner, setNames } from './filename';
import { nameOf, rootIdOf, sameDoc } from './mapcopy';
import { mergeMaps } from './merge';
import type { SavedFile } from './savedfile';
import type { SaverParts } from './saverparts';
import { joinChains, savesOf, setSaves, syncOriginal } from './saves';
import { clashNote } from './savewords';

export class Incoming {
  private readonly file: SavedFile;

  constructor(private readonly s: Pick<SaverParts, 'file' | 'store' | 'docs' | 'title' | 'tell' | 'drop' | 'putNow'>) { this.file = s.file; }

  /**
   * The file on disk is a newer version from elsewhere ([disk], changed at [theirsAt], ms). [local]: edits made here are not in the file. Nothing
   * here: the map shows the newer version (FS10). Edits here too: the two are merged into one map and saved (§7);
   * where both changed the same thing the later one is kept, and the other side's whole map goes into a copy.
   */
  async newer(disk: Uint8Array, local: boolean, theirsAt: number): Promise<void> {
    const store = this.s.store;
    if (!store) return;
    let next: XmindDoc;
    try {
      next = readMap(disk);
    } catch (e) {
      if (!this.file.broken) this.s.tell(this.file.path, `${nameOf(this.file.path)} was changed elsewhere and cannot be read (${(e as Error).message}). Forma will not save it until it can.`);
      this.file.broken = true;
      if (local) this.file.unsaved = true;
      return;
    }
    this.file.broken = false;
    const name = nameOf(this.file.path);
    if (!local && !this.file.unsaved) {
      this.s.drop();
      this.file.known = disk;
      this.file.outside = disk;
      this.file.keep(next, disk, true);
      this.s.title.saw(next);
      if (this.s.docs.show(store, next, this.s.docs.texts(store.doc), theirsAt)) this.s.tell(this.file.path, `${name} was changed elsewhere and is updated. Its undo history is cleared.`);
      return;
    }
    const later = this.file.editedAt > theirsAt ? 'mine' : 'theirs';
    const base = await this.file.baseOf(next, store.doc, this.file.outside);
    this.file.outside = disk;
    this.file.keep(next, disk, true);
    const { doc: mine, texts, written } = this.s.docs.folded(store.doc);
    const r = mergeMaps(base, mine, next, later, written);
    // Where both changed the same thing, the side that lost keeps its whole map in a copy (and so does a side whose change
    // to a Node now in a door's file was left out).
    const copy = await this.file.keepCopies(r.keep, mine, disk);
    setSaves(r.doc, joinChains(savesOf(mine), savesOf(next)));
    setNames(r.doc, joinNames(namesOf(mine), namesOf(next)));
    this.s.drop();
    this.file.known = disk;
    this.file.unsaved = false;
    this.s.docs.show(store, r.doc, texts, theirsAt);
    this.s.title.saw(r.doc);
    await this.s.putNow(store.doc);
    this.s.tell(this.file.path, `${name} was also changed elsewhere: both are merged into one map. Its undo history is cleared.${clashNote(r.clashes, copy, later)}`);
  }

  /**
   * Merges the map kept when the page went into the map (like a conflict copy, FS12): the file already has it, or is
   * newer, then nothing changes; the file older, the draft is the map; both changed, the two are merged (§7). True when
   * the draft is dealt with (it can be forgotten).
   */
  async draft(draft: Draft): Promise<boolean> {
    const store = this.s.store;
    if (!store || this.file.closed || this.file.broken) return false;
    const name = nameOf(this.file.path);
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
    const later = fromHere || draft.at >= ((await this.file.files.modified?.(this.file.path)) ?? 0) ? 'theirs' : 'mine';
    const base = await this.file.baseOf(other, store.doc, null);
    const { doc: mine, texts, written } = this.s.docs.folded(store.doc);
    const r = mergeMaps(base, mine, other, later, written);
    const lost = await this.file.keepCopies(r.keep, mine, draft.bytes);
    if (!sameDoc(r.doc, mine)) {
      setSaves(r.doc, joinChains(savesOf(mine), savesOf(other)));
      setNames(r.doc, joinNames(namesOf(mine), namesOf(other)));
      this.s.drop();
      this.s.docs.show(store, r.doc, texts, draft.at);
      this.s.title.saw(r.doc);
      await this.s.putNow(store.doc);
      this.s.tell(this.file.path, `${name}: your last edit was not saved when the page closed. It is back now.${clashNote(r.clashes, lost, later)}`);
    } else if (lost.theirs) {
      // All the draft changed was left out (it is in a door's file now, X3): it is in a copy, and that is said.
      this.s.tell(this.file.path, `${name}: your last edit was not saved when the page closed.${clashNote(r.clashes, lost, later)}`);
    } // else the file has everything the draft had (the write ended, under another save id)
    return true;
  }

  /**
   * Merges Syncthing's conflict copy [path] into the map (FS12, FS13). With [free]: [path] is a file that may be this
   * map under an older name (FN11), merged only when it is, and while nobody has it open here.
   */
  async copy(path: string, free?: () => boolean): Promise<void> {
    const store = this.s.store;
    if (!store || this.file.closed || this.file.broken) return;
    let bytes: Uint8Array;
    let other: XmindDoc;
    try {
      bytes = await this.file.files.readBytes(path);
    } catch {
      return; // gone already (merged by another tab's store, or deleted)
    }
    const name = nameOf(this.file.path);
    try {
      other = readMap(bytes);
    } catch (e) {
      this.s.tell(this.file.path, `${nameOf(path)} (a conflict copy of ${name}) cannot be read (${(e as Error).message}); it is left as it is.`);
      return;
    }
    const copyAt = (await this.file.files.modified?.(path)) ?? 0;
    if (free) {
      if (!free() || rootIdOf(other) === null || rootIdOf(other) !== rootIdOf(store.doc)) return;
      const kind = olderName(namesOf(store.doc), name, nameOf(syncOriginal(path) ?? path), namesOf(other));
      if (kind === null) return;
      // Both renamed: the one saved later keeps its name; when that is the other file, this map is merged into it there
      // (on the device that has it open, or here once this map is closed and the file changes again).
      if (kind === 'race' && raceWinner({ path: this.file.path, at: (await this.file.files.modified?.(this.file.path)) ?? 0 }, { path, at: copyAt }) !== this.file.path) return;
    }
    // Merged before (its newest save is in the map's chain): a copy kept after a clash is not merged again.
    const id = savesOf(other)[0];
    if (id && savesOf(store.doc).includes(id)) return;
    const mainAt = Math.max((await this.file.files.modified?.(this.file.path)) ?? 0, this.file.editedAt);
    const later = copyAt > mainAt ? 'theirs' : 'mine';
    const base = await this.file.baseOf(other, store.doc, null); // the file's last version is no base for a copy made beside it
    const { doc: mine, texts, written } = this.s.docs.folded(store.doc);
    const r = mergeMaps(base, mine, other, later, written);
    // Where both changed the same thing: Syncthing's copy stays (FS13); when it won, the map's own version goes into a
    // copy of Forma's, so the side that lost is always kept.
    const lost = await this.file.keepCopies(r.keep, mine, path);
    if (!sameDoc(r.doc, mine)) {
      setSaves(r.doc, joinChains(savesOf(mine), savesOf(other)));
      setNames(r.doc, joinNames(namesOf(mine), namesOf(other)));
      this.s.drop();
      this.s.docs.show(store, r.doc, texts, copyAt);
      this.s.title.saw(r.doc);
      await this.s.putNow(store.doc);
    } else if (id) {
      // Nothing new from the copy, but the file remembers it was merged (its chain takes the copy's ids).
      setSaves(store.doc, joinChains(savesOf(store.doc), savesOf(other)));
      await this.s.putNow(store.doc);
    }
    const what = free
      ? `${nameOf(path)} (this map under an earlier name, brought back by sync) is merged into ${name}`
      : `${nameOf(path)} (Syncthing's conflict copy of ${name}) is merged in`;
    if (r.clashes.length && (!free || lost.theirs)) {
      this.s.tell(this.file.path, `${what}.${clashNote(r.clashes, lost, later)}`);
      return;
    }
    const note = r.clashes.length ? clashNote(r.clashes, lost, later) : '';
    // An old-name file whose side won every clash is all in the map now (and this map's own side is in Forma's copy):
    // it goes to the trash like a clean merge, so no third file with the same central Node is left behind.
    if (free && !free()) {
      this.s.tell(this.file.path, `${what}; it is open, so it stays.${note}`);
      return;
    }
    const gone = this.file.files.trash ? await this.file.files.trash(path).then(() => true, () => false) : false;
    this.s.tell(this.file.path, `${what}${gone ? ' and moved to the trash' : '; it can be deleted'}.${note}`);
  }
}
