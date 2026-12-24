// What saves a map (MapStore asks it), what it needs, and the one that saves nothing. FileSaver (store/filesaver.ts) is
// the one that writes a file. No page, no Obsidian, no timers (FS14).

import type { RawSheet, RawTopic, XmindDoc } from '../xmind';
import type { Drafts } from './drafts';
import type { Kept } from './livesnap';
import { nameOf } from './mapcopy';
import type { MdFiles } from './mdfile';
import type { Versions } from './saves';

/** Where the document goes when it changed. */
export interface Saver {
  /**
   * [doc] changed and is to be written. [sheets]: its sheets as they are now, as a frozen snapshot (their text once the
   * fuse went): what is written, made into text only when the bytes are, after the frame (I7c). Left out: the text is
   * made from [doc] at once (the way before I7c; saves that are not an edit's still come this way).
   */
  save(doc: XmindDoc, sheets?: Kept): void;
  /** Resolves once every save asked for so far has finished (or failed). */
  idle(): Promise<void>;
  /** Saves asked for and not finished yet. */
  readonly pending: number;
  /** Saves that failed so far (so a caller that waited with idle() can tell whether its edit reached the file). */
  readonly failures: number;
  /** Looks at the file on disk (FS8): a newer version from elsewhere is read in. */
  check?(): void;
  /** Typing ended in a view: a check that waited for it runs now (FS11). */
  typingEnded?(): void;
  /** A conflict copy: shown, never saved (FS16). */
  readonly readOnly?: boolean;
  /** Names the file after the central Node once, whatever it is called now (FN13). */
  nameAfterRoot?(): void;
  /** Writes what waits for the next frame now (the file is closing, hidden, or the app is quitting). */
  flush?(): void;
  /** Sheets in memory as a file has them (the .md files they show folded away, EM2). */
  asFile?(sheets: RawSheet[]): RawSheet[];
  /** Is it known that the .md that [t] shows is not there (EM3)? */
  docGone?(t: RawTopic): boolean;
  /** The ids of the topics whose .md is known not to be there. */
  docsLost?(): string[];
  /** An .md that the map shows could not be read yet (another program has it): its Nodes are not in the document. */
  readonly partial?: boolean;
  /** Topic [id] shows no .md any more: its words are in the map and saved (EM3). */
  forgetDoc?(id: string): void;
}

/**
 * The moment after the screen was drawn (Q2): a save only takes a snapshot of the map when the edit is made, and
 * makes its text, compresses and writes it once next() has come. release() brings every waiting one at once (closing, hiding, quitting,
 * or someone waiting for the saves). No page here: the Obsidian side makes the real one (obsidian/framegate.ts).
 */
export interface FrameGate {
  /** Resolves after the next frame has been drawn (at once when no page waits for one). */
  next(): Promise<void>;
  /** Resolves every next() that is waiting now. */
  release(): void;
}

/** No waiting: the save goes on at once (tests, and anywhere no screen is drawn). */
export const noFrame: FrameGate = { next: () => Promise.resolve(), release: () => {} };

/**
 * What a FileSaver needs: how to tell the person something, the time (an edit's time, the name of a conflict copy),
 * the versions this device keeps (the base of a merge) and how to make a save id.
 */
export interface SaverOptions {
  tell: (path: string, message: string) => void;
  now?: () => Date;
  versions?: Versions;
  newId?: () => string;
  /** The central Node's plain words of a document (FN5). Left out: the file is never renamed after its Node. */
  rootTitle?: (doc: XmindDoc) => string;
  /** The same words as an earlier rule made them: a file named that way still follows (choice A). */
  oldRootTitle?: (doc: XmindDoc) => string;
  /** Waits for the screen to be drawn before a save is compressed and written (Q2). Left out: no wait. */
  frame?: FrameGate;
  /** Is the setting "File name follows the central Node" on (FN13)? Left out: on. */
  follow?: () => boolean;
  /** The file was renamed here from [from] to [to] (FN14): whoever keeps files by path moves it too. */
  moved?: (from: string, to: string) => void;
  /**
   * Forma starts ([on]) or ends renaming the file from [from] to [to]: the vault's rename event that comes meanwhile is
   * Forma's own, not one made by hand (a page's title takes a name given by hand, PG2).
   */
  renaming?: (from: string, to: string, on: boolean) => void;
  /** The .md files that open maps show (EM2). Left out: a map that shows some keeps them folded, by name only. */
  md?: MdFiles;
  /** Where the map is kept when the page goes with a save not finished (the web version). Left out: nothing is kept. */
  drafts?: Drafts;
}

/** A conflict copy (FS16): shown like any map, never saved; the first change says so. */
export class ReadOnlySaver implements Saver {
  readonly readOnly = true;
  readonly pending = 0;
  private told = false;
  private failed = 0;
  /** Like FileSaver's (the registry moves and closes either kind); nothing is written anyway. */
  closed = false;

  constructor(public path: string, private readonly tell: (path: string, message: string) => void) {}

  get failures(): number { return this.failed; }

  save(): void {
    this.failed++;
    if (!this.told) this.tell(this.path, `${nameOf(this.path)} is a conflict copy: changes here are not saved.`);
    this.told = true;
  }

  idle(): Promise<void> { return Promise.resolve(); }
}
