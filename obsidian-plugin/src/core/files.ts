// Forma Core storage: the file interface every module saves through, and a queue that writes one at a time.
// Platform-neutral: Obsidian (src/obsidian/files.ts), a browser or a test fake can provide the files.

/** Text files (the Daywheel's day files). Paths are relative to the vault / app root. */
export interface TextFiles {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  /**
   * Runs [work] while no other Forma on this computer (another program with the same file open) is in an exclusive of the
   * same [path]: for looking at a file and then writing it. Short work only, never one inside another of the same path.
   * Left out where programs cannot take turns: use inTurn().
   */
  exclusive?<T>(path: string, work: () => Promise<T>): Promise<T>;
}

/** [work], which looks at the file at [path] and then writes it, in turn with other programs where that can be. */
export const inTurn = <T>(files: Pick<TextFiles, 'exclusive'>, path: string, work: () => Promise<T>): Promise<T> => (files.exclusive ? files.exclusive(path, work) : work());

/** Text and binary files (binary: .xmind mind maps). writeBytes creates the file if it is missing. */
export interface Files extends TextFiles {
  readBytes(path: string): Promise<Uint8Array>;
  writeBytes(path: string, data: Uint8Array): Promise<void>;
  /** When the file was last changed (ms since 1970; Syncthing keeps the other device's time), null if unknown. */
  modified?(path: string): Promise<number | null>;
  /** The files directly in [folder] ('' for the top), by path. */
  list?(folder: string): Promise<string[]>;
  /** Moves the file to the trash (where it can be found again). */
  trash?(path: string): Promise<void>;
  /** Renames (moves) the file; links to it follow where the app can do that. Throws when it cannot (the name is taken, the path is too long). */
  rename?(from: string, to: string): Promise<void>;
  /**
   * Changes the text of the file at [path] in one step: [change] gets the text it has now and gives the new one (the
   * same text: nothing is written). Left out where the app has no such step: the text is read and then written.
   */
  process?(path: string, change: (now: string) => string): Promise<void>;
  /** Every folder ('' for the top is left out), by path. */
  folders?(): string[];
  /**
   * The app's own delete of a file: asks first when the person's setting says so, then moves it to the trash as that
   * setting says. Whether it went (false: the person said no).
   */
  remove?(path: string): Promise<boolean>;
}

/** Runs saves one after another, in order. A failed save is reported and the next one still runs. */
export class SaveQueue {
  private tail: Promise<void> = Promise.resolve();

  constructor(private onError: (err: Error) => void) {}

  add(job: () => Promise<void>): void {
    this.tail = this.tail.then(job).catch((e) => this.onError(e instanceof Error ? e : new Error(String(e))));
  }

  /** Resolves once every save added so far has finished. */
  idle(): Promise<void> { return this.tail; }
}
