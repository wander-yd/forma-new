// What was dropped on the file list from another program (docs/design/standalone-app.md §13, A3d): the files, and of a folder
// everything in it. The browser hands them over only while the drop is being told of, so they are taken at once and read after.

import { uniqueName } from '../../src/attach/names';
import type { Found, Refused } from '../../src/moves/plan';

/** More than this is not brought in: each file goes through the page's memory, and a folder that large was hardly meant. */
export const MAX_FILES = 5000, MAX_BYTES = 500 * 1024 * 1024;

export interface Dropped extends Found { file?: File }

/** The browser's own (FileSystemEntry), as far as it is used. */
export interface DropEntry {
  readonly name: string;
  readonly isDirectory: boolean;
  file?(done: (f: File) => void, failed: (e: Error) => void): void;
  createReader?(): { readEntries(done: (all: DropEntry[]) => void, failed: (e: Error) => void): void };
}

/** Is something from outside the page being dragged: files? */
export const hasFiles = (data: DataTransfer | null): boolean => !!data && [...data.types].includes('Files');

/** What a drop brings; to be called while it is told of. */
export function takeDropped(data: DataTransfer): DropEntry[] {
  return [...data.items].flatMap((i): DropEntry[] => {
    if (i.kind !== 'file') return [];
    const entry = i.webkitGetAsEntry() as DropEntry | null;
    if (entry) return [entry];
    const file = i.getAsFile(); // (a picture dragged out of a web browser is on no disk)
    return file ? [{ name: file.name, isDirectory: false, file: (done) => done(file) }] : [];
  });
}

/**
 * [entries] with everything in them, a folder before what is in it, by their paths from where they were dragged out; and
 * what could not be looked at. What other programs keep in a folder with a dot in front is left out (it is not brought in,
 * and .git alone can be thousands of files). An error when it is too much.
 */
export async function readDropped(entries: readonly DropEntry[]): Promise<{ all: Dropped[]; left: Refused[] }> {
  const all: Dropped[] = [], left: Refused[] = [], tops = new Set<string>();
  let bytes = 0;
  const add = async (e: DropEntry, path: string): Promise<void> => {
    if (all.length >= MAX_FILES) throw new Error(`There are more than ${MAX_FILES} files in what was dropped. Copy them into the folder with File Explorer`);
    if (!e.isDirectory) {
      const file = await new Promise<File>((ok, no) => { e.file!(ok, no); }).catch((why: Error) => { left.push({ path, why: why.message }); });
      if (!file) return;
      bytes += file.size;
      if (bytes > MAX_BYTES) throw new Error(`What was dropped is larger than ${MAX_BYTES / 1024 / 1024} MB. Copy it into the folder with File Explorer`);
      all.push({ path, dir: false, file });
      return;
    }
    all.push({ path, dir: true });
    if (e.name.startsWith('.')) return;
    const reader = e.createReader!();
    for (;;) { // (it gives a hundred at a time)
      const some = await new Promise<DropEntry[]>((ok, no) => { reader.readEntries(ok, no); }).catch((why: Error) => { left.push({ path, why: `not everything in it could be read (${why.message})` }); return []; });
      if (some.length === 0) return;
      for (const s of some) if (!s.name.startsWith('.')) await add(s, `${path}/${s.name}`);
    }
  };
  for (const e of entries) { // (two of one name can come from a list of search results)
    const name = uniqueName(e.name, (n) => tops.has(n.toLowerCase()));
    tops.add(name.toLowerCase());
    await add(e, name);
  }
  return { all, left };
}
