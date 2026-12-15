// Forma Core storage: the file interface every module saves through, and a queue that writes one at a time.
// Platform-neutral: Obsidian (src/obsidian/files.ts), a browser or a test fake can provide the files.

/** Text files (the Daywheel's day files). Paths are relative to the vault / app root. */
export interface TextFiles {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
  mkdir(path: string): Promise<void>;
}

/** Text and binary files (binary: .xmind mind maps). writeBytes creates the file if it is missing. */
export interface Files extends TextFiles {
  readBytes(path: string): Promise<Uint8Array>;
  writeBytes(path: string, data: Uint8Array): Promise<void>;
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
