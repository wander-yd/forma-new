// The map's file on disk as this device knows it (docs/design/file-sync.md): what Forma last read or wrote there, whether
// it may be written, the versions this device keeps of it (the base of a merge) and the copies made beside it. The only
// code that writes a map that is open. It knows nothing of the map in memory: when to read or write is decided by
// FileSaver (store/filesaver.ts) and its parts. No page, no Obsidian, no timers (FS14).

import type { XmindDoc } from '../xmind';
import { speed } from '../core/speedlog';
import { type Files, inTurn } from '../core/files';
import { readMap, writeMap } from '../forma';
import { extOf, kb, sameBytes } from './mapcopy';
import type { Side } from './merge';
import { type Versions, conflictPath, savesOf } from './saves';
import type { Copies } from './savewords';

export class SavedFile {
  /** The bytes Forma last read from or wrote to the file (FS6); null before the first read. */
  known: Uint8Array | null = null;
  /** The bytes last read from the file (not written here): the base of a merge when no save id is shared (an .xmind). */
  outside: Uint8Array | null = null;
  /** The map in [known], read back (only for a map that shows .md files). */
  private onDisk: { bytes: Uint8Array; doc: XmindDoc } | null = null;
  /** When the map was last changed here (ms): against the file's time, it says which side changed last. */
  editedAt = 0;
  /** The file on disk cannot be read: nothing is saved over it until it can (FS10). */
  broken = false;
  /** Edits that could not be saved (the file unreadable or gone, a write that failed): merged in, or saved again, at the next look at the file. */
  unsaved = false;
  /**
   * Set when the file was deleted (or another file took its place): nothing more is written, since a save would make
   * the file again. An edit made after that is reported once, so it is not lost without a word.
   */
  closed = false;

  /** [path] changes when the file is renamed; a save writes to where the file is when it runs. */
  constructor(readonly files: Files, public path: string, private readonly versions: Versions, private readonly now: () => Date) {}

  /** When the file was last changed (ms); 0 when that is not known. */
  async changedAt(): Promise<number> { return (await this.files.modified?.(this.path).catch(() => null)) ?? 0; }

  /** The file's bytes now, or null when it is not there (deleted or moved: the vault's events handle that). */
  async read(): Promise<Uint8Array | null> {
    const start = performance.now();
    try {
      return await this.files.readBytes(this.path);
    } catch {
      return null;
    } finally {
      speed.add('disk read', performance.now() - start);
    }
  }

  /** The map in the file as last read or written here. */
  doc(): XmindDoc | null {
    if (!this.known) return null;
    if (this.onDisk?.bytes !== this.known) this.onDisk = { bytes: this.known, doc: readMap(this.known) };
    return this.onDisk.doc;
  }

  /**
   * Writes [bytes] (the version with save id [id]) to the file, if the disk still has what Forma last knew there (FS5):
   * looked at and written in one turn, so that no other program on this computer writes in between. Else what the disk has,
   * or 'closed' when the file went away while the turn was waited for.
   */
  putOver(bytes: Uint8Array, id: string | undefined): Promise<Uint8Array | 'closed' | null> {
    return inTurn(this.files, this.path, async () => {
      if (this.closed) return 'closed';
      const disk = await this.read();
      if (disk !== null && this.known !== null && !sameBytes(disk, this.known)) return disk;
      await this.put(bytes, id);
      return null;
    });
  }

  /** Is [bytes] the version with save id [id], as this device keeps it? */
  async isVersion(id: string, bytes: Uint8Array): Promise<boolean> {
    const kept = await this.versions.get(id).catch(() => null);
    return kept !== null && sameBytes(kept, bytes);
  }

  private async put(bytes: Uint8Array, id: string | undefined): Promise<void> {
    const start = performance.now();
    this.unsaved = true; // (until it is there: another program can have the file for a moment, and then the write fails)
    await this.files.writeBytes(this.path, bytes);
    speed.add('write', performance.now() - start, kb(bytes.length));
    this.known = bytes;
    this.broken = false;
    this.unsaved = false;
    this.keepAs(id, bytes);
  }

  /**
   * Keeps [bytes] (the version [doc]) on this device, by its save id, as the base of a later merge; [outside]: read
   * from the file, written elsewhere.
   */
  keep(doc: XmindDoc, bytes: Uint8Array, outside = false): void { this.keepAs(savesOf(doc)[0], bytes, outside); }

  /** Keeps [bytes] as the version with save id [id] (the id the save was stamped with, not the one the map has by now). */
  private keepAs(id: string | undefined, bytes: Uint8Array, outside = false): void {
    if (!id) return;
    const start = performance.now();
    // a version not kept only makes a later merge cruder
    void this.versions.put(id, this.path, bytes, outside).then(() => speed.add('versions put', performance.now() - start), () => {});
  }

  /**
   * The version both [theirs] and [mine] started from: the newest save in both chains that this device still keeps.
   * Without one, [outside] (the last version read from the file) when it is all there is to go by: theirs or it carries
   * no save ids (an .xmind, or a file saved before N5b). Else null: no shared version is known (the merge then takes
   * nothing as deleted, and keeps the other side in a copy).
   */
  async baseOf(theirs: XmindDoc, mine: XmindDoc, outside: Uint8Array | null): Promise<XmindDoc | null> {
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

  /**
   * Keeps the whole map of each side in [keep] (mergeMaps says which) in a copy: [mine] is written to a new copy;
   * [theirs] is written to one when it is bytes, and is that file when it is a path (a Syncthing copy stays as it is).
   */
  async keepCopies(keep: readonly Side[], mine: XmindDoc, theirs: Uint8Array | string): Promise<Copies> {
    const out: Copies = {};
    if (keep.includes('theirs')) out.theirs = typeof theirs === 'string' ? theirs : await this.copyOf(theirs);
    if (keep.includes('mine')) out.mine = await this.copyOf(writeMap(mine, extOf(this.path)));
    return out;
  }

  /** Takes copies back that keepCopies just made ([theirs]: as given there), when the merge they are for was not used. */
  async dropCopies(made: Copies, theirs: Uint8Array | string): Promise<void> {
    for (const p of [made.mine, made.theirs]) if (p !== undefined && p !== theirs) await this.files.trash?.(p).catch(() => {});
  }

  /** Writes [bytes] as a conflict copy beside the file; its path. */
  private async copyOf(bytes: Uint8Array): Promise<string> {
    const at = this.now();
    for (let n = 1; ; n++) {
      const p = conflictPath(this.path, at, n);
      if (await inTurn(this.files, p, async () => {
        if (await this.files.exists(p)) return false;
        await this.files.writeBytes(p, bytes);
        return true;
      })) return p;
    }
  }

  /** The file is at [to] now: the versions this device keeps follow it. */
  moveTo(to: string): void {
    const from = this.path;
    this.path = to;
    void this.versions.move?.(from, to).catch(() => {}); // versions under the old path only thin out a little later
  }
}
