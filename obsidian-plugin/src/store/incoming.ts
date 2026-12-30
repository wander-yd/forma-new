// Versions of the map that come from elsewhere (docs/design/file-sync.md §7): the file was changed by Syncthing or another
// app, a conflict copy or the map under an older name lies beside it, or a page that went left a draft. Each is read in,
// or merged with the map where both changed; where both changed the same thing, the side that lost is kept in a copy.
// A part of FileSaver (store/filesaver.ts), whose queue runs all of it. No page, no Obsidian, no timers.

import type { XmindDoc } from '../xmind';
import { readMap, writeMap } from '../forma';
import type { Draft } from './drafts';
import { joinNames, namesOf, olderName, raceWinner, setNames } from './filename';
import { nameOf, rootIdOf, sameDoc } from './mapcopy';
import { type Merged, type Side, mergeMaps } from './merge';
import type { MapStore } from './mapstore';
import type { SavedFile } from './savedfile';
import type { SaverParts } from './saverparts';
import { CHAIN, joinChains, savesOf, setSaves, syncOriginal, wentApart } from './saves';
import { type Copies, clashNote } from './savewords';

export class Incoming {
  private readonly file: SavedFile;
  /** The saves of this device that were merged with a file that had gone its own way: Syncthing's copy of one holds nothing more. */
  private readonly merged = new Set<string>();
  /** The conflict copies that came before that file did, by the save each holds. */
  private readonly early = new Map<string, string>();

  constructor(private readonly s: Pick<SaverParts, 'file' | 'store' | 'queued' | 'docs' | 'title' | 'tell' | 'whenTypingEnds' | 'drop' | 'writeNow'>) { this.file = s.file; }

  /**
   * The file on disk is a newer version from elsewhere ([disk], changed at [theirsAt], ms). [local]: edits made here are not in the file. Nothing
   * here: the map shows the newer version (FS10). Edits here too, or saved here and not known to whoever wrote the file
   * (FS17): the two are merged into one map and saved (§7); where both changed the same thing the later one is kept,
   * and the other side's whole map goes into a copy.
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
    const edits = local || this.file.unsaved, before = savesOf(this.file.doc() ?? next)[0];
    if (!edits && !this.apart(next)) {
      if (!before || !savesOf(next).includes(before)) this.merged.clear(); // (an older version put back, or another map: what was merged in may be gone)
      this.s.drop();
      this.file.known = disk;
      this.file.outside = disk;
      this.file.keep(next, disk, true);
      this.s.title.saw(next);
      if (this.s.docs.show(store, next, this.s.docs.texts(store.doc), theirsAt)) this.s.tell(this.file.path, `${name} was changed elsewhere and is updated. Its undo history is cleared.`);
      return;
    }
    const base = await this.file.baseOf(next, store.doc, this.file.outside);
    const m = await this.merge(store, base, next, disk, () => (this.file.editedAt > theirsAt ? 'mine' : 'theirs'));
    if (store.typing) { // FS11: begun meanwhile. It is looked at again when that ends.
      if (local) this.file.unsaved = true;
      this.s.whenTypingEnds();
      await this.file.dropCopies(m.copies, disk); // (they are made again then)
      return;
    }
    const { r, mine, texts, copies: copy, later } = m;
    this.file.outside = disk;
    this.file.keep(next, disk, true);
    // The file has it all (the other program merged the two as well): it is not written again, or the two would go on for ever.
    const there = !edits && sameDoc(r.doc, next);
    if (there) r.doc = next;
    else setSaves(r.doc, joinChains(savesOf(mine), savesOf(next)));
    if (!there) setNames(r.doc, joinNames(namesOf(mine), namesOf(next)));
    this.s.drop();
    this.file.known = disk;
    this.file.unsaved = false;
    const had = this.s.docs.show(store, r.doc, texts, theirsAt);
    this.s.title.saw(r.doc);
    const done = there || (await this.saved(store));
    if (!there || had || r.keep.length > 0) this.s.tell(this.file.path, `${name} was also changed elsewhere: both are merged into one map. Its undo history is cleared.${clashNote(r.clashes, copy, later)}`);
    if (!before || !done) return;
    this.merged.add(before);
    const early = this.early.get(before);
    if (early !== undefined) await this.away(early, before);
  }

  /**
   * The map merged with [next] ([theirs]: its bytes, or the copy it is in), and where both changed the same thing, a copy
   * of the whole map of the side that lost (and of a side whose change to a Node now in a door's file was left out). An
   * edit made while that copy is written is in what comes back: whoever calls this shows it before anything else happens.
   * [side]: which of the two was changed last, asked each time (such an edit is later than what came).
   */
  private async merge(store: MapStore, base: XmindDoc | null, next: XmindDoc, theirs: Uint8Array | string, side: () => Side): Promise<{ r: Merged; mine: XmindDoc; texts: Map<string, string>; copies: Copies; later: Side }> {
    for (;;) {
      const asked = this.s.queued, later = side();
      const { doc: mine, texts, written } = this.s.docs.folded(store.doc);
      const r = mergeMaps(base, mine, next, later, written);
      const copies = await this.file.keepCopies(r.keep, mine, theirs);
      if (this.s.queued === asked) return { r, mine, texts, copies, later };
      await this.file.dropCopies(copies, theirs);
    }
  }

  /** Saves the map just merged. Whether the file has it (not when it changed once more while something is typed, or cannot be read): what was merged in may go only then. */
  private async saved(store: MapStore): Promise<boolean> {
    await this.s.writeNow(store.doc);
    return !this.file.unsaved;
  }

  /**
   * Was [next], now on disk, written by someone who had not seen what this device last read or wrote there (FS17)? Two
   * programs that saved at the same moment, or a sync that keeps the later file and leaves no copy.
   */
  private apart(next: XmindDoc): boolean {
    const known = this.file.doc();
    if (!known) return false;
    const theirs = savesOf(next), apart = wentApart(savesOf(known), theirs);
    if (apart !== 'unknown') return apart;
    // No save in common: another map was put in its place, or there were more saves since than a file lists. But the first
    // save of each may have gone on from a file that had none yet.
    const { outside } = this.file;
    return savesOf(known).length > 0 && theirs.length > 0 && theirs.length < CHAIN && rootIdOf(known) === rootIdOf(next)
      && outside !== null && savesOf(readMap(outside)).length === 0;
  }

  /** Syncthing's conflict copy [path] is the save [id] of this device, which is merged in: it goes to the trash. False: it is not that save. */
  private async away(path: string, id: string): Promise<boolean> {
    this.early.delete(id);
    const bytes = await this.file.files.readBytes(path).catch(() => null);
    if (!bytes || !(await this.file.isVersion(id, bytes))) return false;
    const gone = this.file.files.trash ? await this.file.files.trash(path).then(() => true, () => false) : false;
    this.s.tell(this.file.path, `${nameOf(path)} (Syncthing's conflict copy of ${nameOf(this.file.path)}) is merged in${gone ? ' and moved to the trash' : '; it can be deleted'}.`);
    return true;
  }

  /**
   * Merges the map kept when the page went into the map (like a conflict copy, FS12): the file already has it, or is
   * newer, then nothing changes; the file older, the draft is the map; both changed, the two are merged (§7). True when
   * the draft is dealt with (it can be forgotten); 'waits' when it is in the map, and the map not in the file yet.
   */
  async draft(draft: Draft): Promise<boolean | 'waits'> {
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
    const { r, mine, texts, copies: lost } = await this.merge(store, base, other, draft.bytes, () => later);
    if (!sameDoc(r.doc, mine)) {
      setSaves(r.doc, joinChains(savesOf(mine), savesOf(other)));
      setNames(r.doc, joinNames(namesOf(mine), namesOf(other)));
      this.s.drop();
      this.s.docs.show(store, r.doc, texts, draft.at);
      this.s.title.saw(r.doc);
      const done = await this.saved(store);
      this.s.tell(this.file.path, `${name}: your last edit was not saved when the page closed. It is back now.${clashNote(r.clashes, lost, later)}`);
      return done || 'waits';
    }
    if (lost.theirs) {
      // All the draft changed was left out (it is in a door's file now, X3): it is in a copy, and that is said.
      this.s.tell(this.file.path, `${name}: your last edit was not saved when the page closed.${clashNote(r.clashes, lost, later)}`);
    } // else the file has everything the draft had (the write ended, under another save id)
    return true;
  }

  /**
   * Merges Syncthing's conflict copy [path] into the map (FS12, FS13). With [free]: [path] is a file that may be this
   * map under an older name (FN11), merged only when it is, and while nobody has it open here. With [moved] too: it is this
   * map at the place it was moved from, changed there by another device that had not heard of the move (whoever asks knows
   * that, moves/cameback.ts); that changes its links to what they are to be here, and it never stays there as a copy.
   */
  async copy(path: string, free?: () => boolean, moved?: (doc: XmindDoc) => void): Promise<void> {
    const store = this.s.store;
    if (!store || this.file.closed || this.file.broken || (moved && store.typing)) return;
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
      const kind = moved ? 'old' : olderName(namesOf(store.doc), name, nameOf(syncOriginal(path) ?? path), namesOf(other));
      if (kind === null) return;
      // Both renamed: the one saved later keeps its name; when that is the other file, this map is merged into it there
      // (on the device that has it open, or here once this map is closed and the file changes again).
      if (kind === 'race' && raceWinner({ path: this.file.path, at: (await this.file.files.modified?.(this.file.path)) ?? 0 }, { path, at: copyAt }) !== this.file.path) return;
    }
    // Merged before (its newest save is in the map's chain): a copy kept after a clash is not merged again.
    const id = savesOf(other)[0];
    if (id && this.merged.has(id) && (await this.away(path, id))) return;
    if (id && savesOf(store.doc).includes(id)) {
      if (!this.merged.has(id)) this.early.set(id, path); // (the file it lost to may still be on its way)
      return;
    }
    const mainAt = (await this.file.files.modified?.(this.file.path)) ?? 0;
    moved?.(other);
    const theirs = moved ? writeMap(other, 'forma') : path;
    const base = await this.file.baseOf(other, store.doc, null); // the file's last version is no base for a copy made beside it
    // Where both changed the same thing: Syncthing's copy stays (FS13); when it won, the map's own version goes into a
    // copy of Forma's, so the side that lost is always kept.
    const { r, mine, texts, copies: lost, later } = await this.merge(store, base, other, theirs, () => (copyAt > Math.max(mainAt, this.file.editedAt) ? 'theirs' : 'mine'));
    if (moved && store.typing) { await this.file.dropCopies(lost, theirs); return; } // (begun meanwhile: whoever asks asks again)
    let done = true;
    if (!sameDoc(r.doc, mine)) {
      setSaves(r.doc, joinChains(savesOf(mine), savesOf(other)));
      setNames(r.doc, joinNames(namesOf(mine), namesOf(other)));
      this.s.drop();
      this.s.docs.show(store, r.doc, texts, copyAt);
      this.s.title.saw(r.doc);
      done = await this.saved(store);
    } else if (id) {
      // Nothing new from the copy, but the file remembers it was merged (its chain takes the copy's ids).
      setSaves(store.doc, joinChains(savesOf(store.doc), savesOf(other)));
      done = await this.saved(store);
    }
    const what = moved
      ? `${name} was also changed on another device at the place it was moved from (${path}). Both are one now, at the new place`
      : free
      ? `${nameOf(path)} (this map under an earlier name, brought back by sync) is merged into ${name}`
      : `${nameOf(path)} (Syncthing's conflict copy of ${name}) is merged in`;
    if (r.clashes.length && (!free || (lost.theirs && !moved))) {
      this.s.tell(this.file.path, `${what}.${clashNote(r.clashes, lost, later)}`);
      return;
    }
    const note = r.clashes.length ? clashNote(r.clashes, lost, later) : '';
    if (!done) {
      this.s.tell(this.file.path, `${what}; ${moved ? 'the old file' : 'it'} stays, since ${name} could not be saved yet.${note}`);
      return;
    }
    // An old-name file whose side won every clash is all in the map now (and this map's own side is in Forma's copy):
    // it goes to the trash like a clean merge, so no third file with the same central Node is left behind.
    if (free && !free()) {
      this.s.tell(this.file.path, `${what}; ${moved ? 'the old file' : 'it'} is open, so it stays.${note}`);
      return;
    }
    const gone = this.file.files.trash ? await this.file.files.trash(path).then(() => true, () => false) : false;
    this.s.tell(this.file.path, `${what}${moved ? (gone ? ', and the old file is in the trash' : '; the old file can be deleted') : gone ? ' and moved to the trash' : '; it can be deleted'}.${note}`);
  }
}
