// Keeps the search copies (src/search/copy.ts) up to date: when a Forma file is saved, made, renamed or deleted, its copy
// in the copy folder follows. It only reads the .forma file and writes the copy: the file, its saving and its format are
// not touched. A copy is written only when its words changed. No page, no Obsidian: the app hands in the files and tells
// it what happened in the vault.

import { readMap } from '../forma';
import { SaveQueue, type Files } from '../core/files';
import { COPY_FOLDER, conflictOfCopy, copyMarkdown, copyPathOf, hasCopy, inFolder, sourceOfCopy } from './copy';

/** What the copies need from the app. */
export interface CopyHost {
  files: Files & Required<Pick<Files, 'trash' | 'modified'>>;
  /** Is the setting on? */
  enabled(): boolean;
  /** Every Forma file of the vault (path). */
  sources(): string[];
  /** Every file in the copy folder and below it (path). */
  inCopyFolder(): string[];
  /** Runs [job] after [ms] (the app's timer; a test runs it at once). */
  later(job: () => void, ms: number): void;
  /** Something the person must know. */
  tell(message: string): void;
}

/** How long after a save the copy is written (a space saves many times while it is typed in). */
export const COPY_DELAY = 3000;

export class SearchCopies {
  private readonly queue: SaveQueue;
  /** Files whose copy is due; a second save of the same file before then changes nothing. */
  private readonly due = new Set<string>();
  /** The vault has been read; events before that (Obsidian making every file known) are not saves. */
  private ready = false;

  constructor(private readonly host: CopyHost, private readonly folder = COPY_FOLDER) {
    this.queue = new SaveQueue((e) => host.tell(`Search copy: ${e.message}`));
  }

  /** The vault is known now: events count from here. */
  start(): void { this.ready = true; }

  /** Resolves once everything asked so far is written. */
  idle(): Promise<void> { return this.queue.idle(); }

  /** The vault says [path] changed or was made. */
  changed(path: string): void {
    if (!this.ready || !this.host.enabled()) return;
    const copy = conflictOfCopy(this.folder, path);
    if (copy !== null) {
      // Syncthing kept two versions of a copy: it is made again from the file and the conflict copy goes.
      const source = sourceOfCopy(this.folder, copy);
      this.queue.add(async () => { if (source !== null) await this.write(source); await this.host.files.trash(path); });
      return;
    }
    if (hasCopy(this.folder, path)) this.soon(path);
  }

  /** The vault says [from] is [to] now (a file, or a folder holding Forma files: each of those is told on its own, and a rebuild clears what is left). */
  renamed(from: string, to: string): void {
    if (!this.ready || !this.host.enabled()) return;
    if (hasCopy(this.folder, from)) this.queue.add(() => this.remove(from));
    if (hasCopy(this.folder, to)) this.soon(to);
  }

  /** The vault says [path] is gone. */
  deleted(path: string): void {
    if (!this.ready || !this.host.enabled()) return;
    if (hasCopy(this.folder, path)) this.queue.add(() => this.remove(path));
  }

  private soon(path: string): void {
    if (this.due.has(path)) return;
    this.due.add(path);
    this.host.later(() => {
      this.due.delete(path);
      this.queue.add(async () => { await this.write(path); });
    }, COPY_DELAY);
  }

  /**
   * Every copy made again where it is out of date (all of them with [all]), copies of files that are gone removed. Returns
   * how many were written and removed. The copy of a file that cannot be read stays as it was.
   */
  async rebuild(all: boolean): Promise<{ written: number; removed: number }> {
    let written = 0;
    let removed = 0;
    await this.queue.idle();
    const sources = new Set(this.host.sources().filter((p) => hasCopy(this.folder, p)));
    for (const path of [...sources].sort()) {
      if (!all && !(await this.stale(path))) continue;
      if (await this.write(path)) written++;
    }
    for (const path of this.host.inCopyFolder()) {
      const source = sourceOfCopy(this.folder, conflictOfCopy(this.folder, path) ?? path);
      if (source === null || !inFolder(this.folder, path)) continue;
      if (conflictOfCopy(this.folder, path) !== null || !sources.has(source)) { await this.host.files.trash(path); removed++; }
    }
    return { written, removed };
  }

  /** Is the copy of [source] older than the file (or not there)? */
  private async stale(source: string): Promise<boolean> {
    const [made, saved] = await Promise.all([this.host.files.modified(copyPathOf(this.folder, source)), this.host.files.modified(source)]);
    return made === null || saved === null || made < saved;
  }

  /** Writes the copy of [source] if its words changed. True when it wrote. A file that cannot be read (or is gone) leaves its copy as it is. */
  private async write(source: string): Promise<boolean> {
    let text: string;
    try {
      text = copyMarkdown(source, readMap(await this.host.files.readBytes(source)).sheets[0].rootTopic);
    } catch {
      return false;
    }
    const path = copyPathOf(this.folder, source);
    if ((await this.host.files.exists(path)) && (await this.host.files.read(path)) === text) return false;
    const dir = path.slice(0, path.lastIndexOf('/'));
    if (!(await this.host.files.exists(dir))) await this.host.files.mkdir(dir);
    await this.host.files.write(path, text);
    return true;
  }

  private async remove(source: string): Promise<void> {
    const path = copyPathOf(this.folder, source);
    if (await this.host.files.exists(path)) await this.host.files.trash(path);
  }
}
