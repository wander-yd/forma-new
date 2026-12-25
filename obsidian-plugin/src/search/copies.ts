// Keeps the search copies (src/search/copy.ts) up to date: when a Forma file is saved, made, renamed or deleted, its copy
// in the copy folder follows. It only reads the .forma file and writes the copy: the file, its saving and its format are
// not touched. A copy is written only when its words changed. No page, no Obsidian: the app hands in the files and tells
// it what happened in the vault.

import { readMap } from '../forma';
import { SaveQueue, type Files } from '../core/files';
import { COPY_FOLDER, conflictOfCopy, copyMarkdown, copyPathOf, hasCopy, inFolder, isCopyText, sourceOfCopy } from './copy';
import { entriesIn, lineEntries } from './entries';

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
      // Syncthing kept two versions of a copy: it is made again from the file, and the conflict copy goes once the copy is there.
      const source = sourceOfCopy(this.folder, copy);
      this.queue.add(async () => {
        if (source !== null) await this.write(source, false);
        if ((await this.host.files.exists(copy)) && isCopyText(await this.host.files.read(path).catch(() => ''))) await this.host.files.trash(path);
      });
      return;
    }
    if (hasCopy(this.folder, path)) this.soon(path);
  }

  /**
   * The vault says [from] is [to] now. A Forma file moves its copy. A folder: Obsidian tells each file inside it as well, but
   * a sweep (the copies that are out of date or have no file, as at start-up) makes sure, a few seconds later.
   */
  renamed(from: string, to: string, folder = false): void {
    if (!this.ready || !this.host.enabled()) return;
    const [had, has] = [hasCopy(this.folder, from), hasCopy(this.folder, to)];
    if (had || has) this.queue.add(async () => { if (had) await this.remove(from); if (has) await this.write(to, false); });
    if (folder && !inFolder(this.folder, from) && !inFolder(this.folder, to)) this.catchUp();
  }

  /** The vault says [path] is gone ([folder]: a folder, which may have held Forma files). */
  deleted(path: string, folder = false): void {
    if (!this.ready || !this.host.enabled()) return;
    if (hasCopy(this.folder, path)) this.queue.add(() => this.remove(path));
    if (folder && !inFolder(this.folder, path)) this.catchUp();
  }

  /** Looks at every copy a few seconds from now (the start-up check, and after a folder moved): the out-of-date ones are made again, the ones with no file go. */
  catchUp(): void {
    if (this.due.has('')) return;
    this.due.add('');
    this.host.later(() => {
      this.due.delete('');
      if (!this.host.enabled()) return;
      this.queue.add(async () => { try { await this.sweep(false); } catch (e) { this.host.tell(`Search copy: ${(e as Error).message}`); } });
    }, COPY_DELAY);
  }

  private soon(path: string): void {
    if (this.due.has(path)) return;
    this.due.add(path);
    this.host.later(() => {
      this.due.delete(path);
      if (this.host.enabled()) this.queue.add(async () => { await this.write(path, false); });
    }, COPY_DELAY);
  }

  /**
   * Every copy made again where it is out of date (all of them with [all]), copies of files that are gone removed. Returns
   * how many were written and removed. The copy of a file that cannot be read stays as it was. It runs in the same line as
   * the saves, renames and deletes, so none of them touches a copy while it works.
   */
  rebuild(all: boolean): Promise<{ written: number; removed: number }> {
    return new Promise((resolve, reject) => {
      this.queue.add(async () => { try { resolve(await this.sweep(all)); } catch (e) { reject(e); } });
    });
  }

  private async sweep(all: boolean): Promise<{ written: number; removed: number }> {
    let written = 0;
    let removed = 0;
    const sources = new Set(this.host.sources().filter((p) => hasCopy(this.folder, p)));
    for (const path of [...sources].sort()) {
      const stale = all || (await this.stale(path));
      if (!stale) continue;
      // Catching up (not all): a copy older than its file that says the same is touched, so the next start-up trusts it.
      if ((await this.write(path, !all)) === 'changed') written++;
    }
    for (const path of this.host.inCopyFolder()) {
      const original = conflictOfCopy(this.folder, path);
      const source = sourceOfCopy(this.folder, original ?? path);
      if (source === null) continue;
      // A copy goes when its file is gone, a conflict copy of it too, or once the copy it belongs to is there. Only what
      // this code wrote: a note someone put in the folder stays.
      const goes = original !== null ? !sources.has(source) || (await this.host.files.exists(original)) : !sources.has(source);
      if (goes && isCopyText(await this.host.files.read(path).catch(() => ''))) {
        await this.host.files.trash(path);
        removed++;
      }
    }
    return { written, removed };
  }

  /** Is the copy of [source] older than the file (or not there)? */
  private async stale(source: string): Promise<boolean> {
    const [made, saved] = await Promise.all([this.host.files.modified(copyPathOf(this.folder, source)), this.host.files.modified(source)]);
    return made === null || saved === null || made < saved;
  }

  /**
   * Writes the copy of [source] if its words changed ([touch]: also when they did not, to give the copy the time of now).
   * A file that cannot be read (or is gone) leaves its copy as it is.
   */
  private async write(source: string, touch: boolean): Promise<'changed' | 'same' | 'failed'> {
    let text: string;
    try {
      const sheet = readMap(await this.host.files.readBytes(source)).sheets[0];
      text = copyMarkdown(source, sheet.rootTopic, lineEntries(sheet, entriesIn(sheet.rootTopic)));
    } catch {
      return 'failed';
    }
    const path = copyPathOf(this.folder, source);
    const old = (await this.host.files.exists(path)) ? await this.host.files.read(path) : null;
    if (old !== null && !isCopyText(old)) return 'failed'; // a note someone put there is not ours to overwrite
    const same = old === text;
    if (same && !touch) return 'same';
    const dir = path.slice(0, path.lastIndexOf('/'));
    if (!(await this.host.files.exists(dir))) await this.host.files.mkdir(dir);
    await this.host.files.write(path, text);
    return same ? 'same' : 'changed';
  }

  private async remove(source: string): Promise<void> {
    const path = copyPathOf(this.folder, source);
    if (await this.host.files.exists(path)) await this.host.files.trash(path);
  }
}
