// What the parts of FileSaver see of it and of each other: the .md files a map shows (store/docsaver.ts), the file's name
// and title (store/filetitle.ts) and versions of the map that come from elsewhere (store/incoming.ts). FileSaver
// (store/filesaver.ts) makes one of these over itself; each part names what it uses with Pick<SaverParts, …> and never
// imports FileSaver or another part. A part asks for these when something happens; only [file] is there while it is being made.

import type { XmindDoc } from '../xmind';
import type { DocSaver } from './docsaver';
import type { FileTitle } from './filetitle';
import type { Kept } from './livesnap';
import type { MapStore } from './mapstore';
import type { SavedFile } from './savedfile';

/** A map taken for one save: its other files, its sheets (a frozen snapshot, or their text) and the save id it was stamped with. */
export interface Stamped {
  entries: Record<string, Uint8Array>;
  sheets: Kept;
  id: string | undefined;
}

export interface SaverParts {
  /** The file on disk. */
  readonly file: SavedFile;
  /** The map in memory (null until it was read). */
  readonly store: MapStore | null;
  /** Saves waiting behind what runs now: edits the files do not have. */
  readonly queued: number;
  readonly docs: DocSaver;
  readonly title: FileTitle;
  tell(path: string, message: string): void;
  newId(): string;
  /** Runs [work] in the one queue of the file, after what is there: it never crosses a save. The store is kept until it is done. */
  inQueue(work: () => Promise<void>): void;
  /** Asks for a look at the file and the .md files soon (in the queue). */
  check(): void;
  /** Resolves once every save asked for so far has finished. */
  idle(): Promise<void>;
  /** The check runs again when the typing ends (FS11). */
  whenTypingEnds(): void;

  // ---- only from work that is in the queue
  /** A check: a newer file is read in. */
  look(): Promise<void>;
  /** The file has [disk], a newer version from elsewhere; [local]: edits made here are not in it. */
  newer(disk: Uint8Array, local: boolean, at: number): Promise<void>;
  /** The map as it is now is written by whoever calls this: the saves waiting from before are dropped. */
  drop(): void;
  /** Compresses and writes one version of the map ([put]: without looking at the disk first). Whether the file has it now. */
  send(entries: Record<string, Uint8Array>, content: string, id: string | undefined, put: boolean): Promise<boolean>;
  /** Stamps [doc] and writes it with the usual check of the disk first. [always]: also when only .md files changed. */
  writeNow(doc: XmindDoc, always?: boolean): Promise<void>;
  /** The same without the check: for the map just merged with the file. */
  putNow(doc: XmindDoc): Promise<void>;
}
