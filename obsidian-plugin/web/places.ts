// The folder a shell has open, and how it gets one (web/shell.ts): the browser's folder picker for the web version (below),
// the app's own window for the app (app/places.ts). The shell works with either and knows nothing of how the files are reached.

import type { Files } from '../src/core/files';
export type { PageFetch } from '../src/core/platform';
import type { Item } from './desk/tree';
import { BrowserFiles, type DirLike, type Entry } from './files';
import type { Memory } from './kv';
import { watchFolder, type ObserverClass } from './observer';

/** The files of the folder, with what the shell's file list and vault (web/vault.ts) ask besides. */
export interface ShellFiles extends Files {
  /** Last change and size of the file at [path]; null when there is no such file. */
  stat(path: string): Promise<{ mtime: number; size: number } | null>;
  /** What is directly in [folder], sorted, without hidden names; only the files [look] likes need their time and size. */
  entries(folder: string, look?: (name: string) => boolean): Promise<Entry[]>;
  /** The same, none of them looked at. */
  names(folder: string): Promise<Entry[]>;
  /** Everything in the folder, for the file list of the app's window (web/desk/); [hidden]: names with a dot first too. [more]: there was more than is listed. */
  walk(hidden: boolean): Promise<{ items: Item[]; more: boolean }>;
  /** Opens a file with the program the computer has for it (documents only), or shows it in the file manager; absent in a browser. */
  openOutside?(path: string): Promise<void>;
  showInFolder?(path: string): Promise<void>;
  /**
   * Another path for a file or folder on the disk, never over one that is there; nothing follows it (Files.rename is the
   * one after which the links do). Absent in a browser: the window then moves and renames nothing.
   */
  move?(from: string, to: string): Promise<void>;
  /** Takes an empty folder away; whether it did. */
  removeEmpty?(path: string): Promise<boolean>;
  /** Puts a file or folder in the computer's recycle bin; false: that takes none from here, and it stays. */
  recycle?(path: string): Promise<boolean>;
  /** Puts a file or folder in the folder .trash: where it is there; null when there was none. And back from there, never over anything. */
  toTrash?(path: string): Promise<string | null>;
  putBack?(kept: string, path: string): Promise<void>;
  /** A copy of a file, never over one that is there; its folder is made. */
  copy?(from: string, to: string): Promise<void>;
  /** A file that was not there yet, from outside the folder; never over one that is there. The vault is not told: it may be one of thousands. */
  writeNew?(path: string, data: Uint8Array): Promise<void>;
  /** Puts files and folders on the computer's clipboard, for another program. */
  toClipboard?(paths: string[]): Promise<void>;
}

/** Tells the vault of a file that was written (its bytes, and its time after that). */
export type Written = (path: string, bytes: Uint8Array, mtime: number) => void;

export interface Place {
  readonly name: string;
  /** Stays the same for the same folder: what this device keeps (versions, where a file was seen) is filed under it. */
  readonly id: string;
  files(written: Written): ShellFiles;
  /**
   * Calls [changed] when something changed in [folder] (the open file's), or, where the system tells of the whole place, in
   * others: [paths] are the files and folders that changed, 'all' when they were too many to name. Returns the way to stop, or null when nothing tells (the shell looks every few seconds in any case).
   */
  watch(folder: string, changed: (paths?: string[] | 'all') => void): Promise<(() => void) | null>;
}

export interface Places {
  /** The place of last time. [allow]: it has to be asked for again, from a press; whether it was given. */
  saved(): Promise<{ place: Place; allow?: () => Promise<boolean> } | null>;
  /** The person picks one; null when they did not. Throws with words for them when it cannot be opened. */
  pick(): Promise<Place | null>;
}

// ---------------------------------------------------------------- the browser's

interface Remembered { handle: DirLike; id: string }
type Handle = DirLike & { queryPermission?(o: { mode: string }): Promise<string>; requestPermission?(o: { mode: string }): Promise<string>; isSameEntry?(o: unknown): Promise<boolean> };

const asPlace = (dir: DirLike, id: string): Place => {
  const top = new BrowserFiles(dir);
  return {
    name: dir.name,
    id,
    files: (written) => new BrowserFiles(dir, written),
    watch: async (folder, changed) => {
      const Observer = (window as unknown as { FileSystemObserver?: ObserverClass }).FileSystemObserver;
      return watchFolder(await top.handle(folder), () => changed(), Observer);
    },
  };
};

export class BrowserPlaces implements Places {
  /** [memory]: where the folder is remembered; [ask]: asks the person for one (a test gives its own). */
  constructor(private readonly memory: Memory, private readonly ask: () => Promise<DirLike> = () => (window as unknown as { showDirectoryPicker(o: { mode: string }): Promise<DirLike> }).showDirectoryPicker({ mode: 'readwrite' })) {}

  async saved(): ReturnType<Places['saved']> {
    const saved = await this.memory.get<Remembered>('folder');
    if (!saved) return null;
    const h = saved.handle as Handle, place = asPlace(saved.handle, saved.id);
    const state = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt') : 'granted';
    if (state === 'granted') return { place };
    return { place, allow: async () => (await h.requestPermission!({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted' };
  }

  async pick(): Promise<Place | null> {
    let dir: DirLike;
    try {
      dir = await this.ask();
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
      throw e;
    }
    // The same folder picked again keeps its id (the versions this device kept and the view positions are filed under it).
    const saved = await this.memory.get<Remembered>('folder');
    const same = saved ? await (dir as Handle).isSameEntry?.(saved.handle).catch(() => false) : false;
    const id = same && saved ? saved.id : Math.random().toString(36).slice(2, 10);
    await this.memory.set('folder', { handle: dir, id } satisfies Remembered);
    return asPlace(dir, id);
  }
}
