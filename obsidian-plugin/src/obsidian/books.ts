// Where the progress files of books are read from (books/progressfile.ts): the vault, or on a computer a folder outside it.
// Only reads: there is nothing here that writes. (Obsidian's own list of files leaves out folders that start with a dot, so
// `.reading` is asked of the adapter, which looks at the disk.)

import type { DataAdapter } from 'obsidian';
import type { ReadingFolder } from '../books/progressfile';
import type { NodeSide } from './fileout';

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** Paths from the top of the vault. */
export const vaultReading = (adapter: Pick<DataAdapter, 'exists' | 'list' | 'stat' | 'read'>): ReadingFolder => ({
  exists: (path) => adapter.exists(path),
  names: async (folder) => (await adapter.list(folder)).files.map(nameOf),
  size: async (path) => { const s = await adapter.stat(path); if (!s) throw new Error(`${path} not found`); return s.size; },
  read: (path) => adapter.read(path),
});

interface Fs { promises: { access(p: string): Promise<void>; readdir(p: string): Promise<string[]>; stat(p: string): Promise<{ size: number }>; readFile(p: string, as: 'utf8'): Promise<string> } }

/** Whole paths on this computer, with / or \. Null where there is no Node (a phone). */
export function diskReading(node: NodeSide): ReadingFolder | null {
  let fs: Fs['promises'] | undefined;
  try { fs = (node.req?.('fs') as Fs | undefined)?.promises; } catch { fs = undefined; }
  if (!fs) return null;
  const disk = fs;
  return {
    exists: (path) => disk.access(path).then(() => true, () => false),
    names: (folder) => disk.readdir(folder),
    size: async (path) => (await disk.stat(path)).size,
    read: (path) => disk.readFile(path, 'utf8'),
  };
}
