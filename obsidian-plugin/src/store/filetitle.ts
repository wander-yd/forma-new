// The file's name and the map's title: a file named after its central Node follows it (FN1-FN14), a page's title and its
// file name are always the same (page-space.md §5, PG2), and the names a file has had are kept in it (FN11). A part of
// FileSaver (store/filesaver.ts). No page, no Obsidian, no timers.

import type { XmindDoc } from '../xmind';
import { readMap } from '../forma';
import { isPage } from '../page';
import { cleanName, fileNameFor, follows, namesOf, sameName, setNames, withName } from './filename';
import { extOf, nameOf, rootIdOf } from './mapcopy';
import type { SavedFile } from './savedfile';
import type { SaverOptions } from './saver';
import type { SaverParts } from './saverparts';

/** The central Node's words as a file name is made from them, and as they were made before (see oldRootTitle). */
export interface TitleWords { now: string; old: string }

export class FileTitle {
  private readonly file: SavedFile;
  private readonly rootTitle?: (doc: XmindDoc) => string;
  private readonly oldRootTitle?: (doc: XmindDoc) => string;
  private readonly follow: () => boolean;
  private readonly moved?: (from: string, to: string) => void;
  private readonly renaming?: (from: string, to: string, on: boolean) => void;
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

  constructor(
    private readonly s: Pick<SaverParts, 'file' | 'store' | 'tell' | 'inQueue' | 'look' | 'writeNow'>,
    options: Pick<SaverOptions, 'rootTitle' | 'oldRootTitle' | 'follow' | 'moved' | 'renaming'>,
  ) {
    this.file = s.file;
    this.rootTitle = options.rootTitle;
    this.oldRootTitle = options.oldRootTitle;
    this.follow = options.follow ?? (() => true);
    this.moved = options.moved;
    this.renaming = options.renaming;
  }

  /**
   * After read(): is the file a copy of another map file? Its names say it was last saved under another name; when a
   * file of that name is beside it with the same central Node, it is a copy (made by hand, or by Obsidian's Make a
   * copy), not the map renamed. Done before the map is handed out, so no save can carry the original's names first.
   */
  async lineage(doc: XmindDoc): Promise<void> {
    const names = namesOf(doc);
    const own = nameOf(this.file.path);
    if (extOf(this.file.path) !== 'forma' || names.length === 0 || names[0] === own) return;
    const other = this.file.path.slice(0, this.file.path.lastIndexOf('/') + 1) + names[0];
    if (other === this.file.path) return;
    try {
      if (rootIdOf(readMap(await this.file.files.readBytes(other))) === rootIdOf(doc)) this.copied = true;
    } catch {
      // no such file (the map was renamed while closed, here or on the other device): its names go on
    }
  }

  private titleOf(doc: XmindDoc): TitleWords {
    const now = this.rootTitle?.(doc) ?? '';
    return { now, old: this.oldRootTitle?.(doc) ?? now };
  }

  /** The map was read, or came from outside or a merge: its title is not one changed here (FN2); nothing renames for it. */
  saw(doc: XmindDoc): void {
    if (!this.rootTitle) return;
    this.titleSeen = this.titleOf(doc);
    this.writtenTitle = this.titleSeen;
    this.titleBefore = null;
  }

  /**
   * An edit of [doc] is being saved: the title's words in it (null: titles are not followed), and whether they changed
   * here (FN1): then renameNow() is to run right behind the write.
   */
  edited(doc: XmindDoc): { words: TitleWords | null; changed: boolean } {
    const title = this.rootTitle && this.titleSeen !== null ? this.titleOf(doc) : null;
    const titleChanged = title !== null && (title.now !== this.titleSeen?.now || title.old !== this.titleSeen.old);
    if (titleChanged) {
      this.titleBefore ??= this.titleSeen;
      this.titleSeen = title;
      this.titleSaves++;
    }
    return { words: title, changed: titleChanged };
  }

  /** The file has these words now. */
  wrote(words: TitleWords | null): void { if (words !== null) this.writtenTitle = words; }

  /** The file has the title of [doc] now. */
  wroteMap(doc: XmindDoc): void { if (this.rootTitle) this.writtenTitle = this.titleOf(doc); }

  /** The rename step of a save that changed the title, in the queue behind its write. */
  async renameNow(): Promise<void> {
    this.titleSaves--;
    if (this.titleSaves > 0) return; // a later title change is queued: it renames, to the last name (FN3)
    const before = this.titleBefore;
    this.titleBefore = null;
    // A rename that was skipped or refused leaves the name as it was: it still matches the words it matched, so the
    // next title change is judged against those, not against words the name never had.
    if (before !== null && !(await this.renameFor(this.writtenTitle.now, before)) && this.titleBefore === null) this.titleBefore = before;
  }

  /** The names the file has had go into [doc], which is about to be written (FN11); a copy starts its own list. */
  putNames(doc: XmindDoc): void {
    setNames(doc, withName(this.copied ? [] : namesOf(doc), nameOf(this.file.path)));
    this.copied = false;
  }

  /** Names the file after the central Node once, whatever it is called now; from then on it follows (FN13). */
  nameAfterRoot(): void {
    if (this.file.closed || !this.rootTitle) return;
    this.s.inQueue(async () => {
      const store = this.s.store;
      if (store) await this.renameFor(this.rootTitle?.(store.doc) ?? '', null);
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
    const path = this.file.path;
    const dot = path.lastIndexOf('.');
    const ext = path.slice(dot);
    const slash = path.lastIndexOf('/') + 1;
    const base = path.slice(slash, dot);
    const asked = before === null;
    if (extOf(path) !== 'forma' || this.file.closed || this.file.broken || this.file.unsaved || !this.file.files.rename) return true;
    // A page's file name is always its title (page-space.md §5, PG2): whatever the setting, whatever it is called now.
    const page = isPage(this.s.store?.doc.sheets[0]?.rootTopic);
    if (!asked && !page && (!this.follow() || !(follows(base, before.now) || follows(base, before.old)))) return true;
    // The same already: a name given by hand is the title as written, even where its words read otherwise ("_draft_", or
    // one the cleaning would cut).
    if (page && (title === base || this.s.store?.doc.sheets[0]?.rootTopic.title === base)) return true;
    const dir = path.slice(0, slash);
    const taken = new Set((await this.file.files.list?.(dir.replace(/\/$/, '')).catch(() => [] as string[]) ?? []).filter((p) => p !== path).map((p) => nameOf(p).toLowerCase()));
    const name = fileNameFor(title, (n) => taken.has(`${n}${ext}`.toLowerCase()), page);
    if (name === '') {
      if (asked) this.s.tell(path, `${nameOf(path)} was not renamed: the central Node has no words to make a file name from.`);
      return false;
    }
    if (sameName(name, base)) {
      if (asked) this.s.tell(path, `${nameOf(path)} is named after the central Node already.`);
      return true;
    }
    if (this.file.path !== path) return true; // moved meanwhile (by hand)
    const to = `${dir}${name}${ext}`;
    this.renaming?.(path, to, true);
    try {
      try {
        await this.file.files.rename(path, to);
      } catch (e) {
        this.s.tell(path, `${nameOf(path)} could not be renamed to ${name}${ext} (${(e as Error).message}).`);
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
    const from = this.file.path;
    if (from === to) return;
    this.file.moveTo(to);
    if (nameOf(from) === nameOf(to) || this.file.closed) return;
    this.s.inQueue(async () => {
      if (byHand && this.file.path === to) await this.titleAfterName();
      const store = this.s.store;
      if (!store || this.file.closed || this.file.broken || this.file.unsaved || extOf(this.file.path) !== 'forma') return;
      if (namesOf(store.doc)[0] === nameOf(this.file.path) && !this.copied) return; // written already (a save came first)
      await this.s.writeNow(store.doc);
    });
  }

  /**
   * A page renamed here while it was closed (the registry opened it for this): its title takes the file's name (PG2).
   * Resolves once that is done (the save it asks for is queued by then).
   */
  titleFromName(): Promise<void> {
    if (this.file.closed) return Promise.resolve();
    return new Promise((done) => {
      this.s.inQueue(async () => {
        try {
          await this.titleAfterName();
        } finally {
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
    const store = this.s.store;
    if (!store || !this.rootTitle || this.file.closed || this.file.broken || extOf(this.file.path) !== 'forma') return;
    if (!isPage(store.doc.sheets[0]?.rootTopic)) return;
    const own = nameOf(this.file.path);
    if (!waited) {
      const disk = await this.file.read();
      let there: string[] = [];
      try {
        if (disk) there = namesOf(readMap(disk));
      } catch {
        return; // cannot be read: nothing is written over it (FS10)
      }
      await this.s.look(); // the map first shows what the file has now
      if (there[0] === own) return;
    }
    if (store.typing) {
      this.nameWaits = this.file.path;
      return;
    }
    const root = store.doc.sheets[0]?.rootTopic;
    if (!isPage(root) || this.file.closed || this.file.broken || this.file.unsaved) return;
    const name = own.slice(0, own.lastIndexOf('.'));
    if (cleanName(this.rootTitle(store.doc), true) === name) return;
    store.edit((doc) => {
      const r = doc.sheets[0]?.rootTopic;
      if (!r || r.title === name) return false;
      r.title = name;
      return true;
    });
  }

  /** Typing ended: a page renamed by hand meanwhile takes its file's name now. */
  typingEnded(): void {
    const named = this.nameWaits;
    if (named === null || this.file.closed) return;
    this.nameWaits = null;
    this.s.inQueue(async () => { if (this.file.path === named) await this.titleAfterName(true); });
  }
}
