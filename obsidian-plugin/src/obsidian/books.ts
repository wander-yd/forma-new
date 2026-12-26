// Where the files of other devices about books are read from (books/progressfile.ts, books/marks.ts): the vault, or on a
// computer a folder outside it. (Obsidian's own list of files leaves out folders that start with a dot, so `.reading` is
// asked of the adapter, which looks at the disk.) And what is written there: this computer's own two files, its progress
// (ownProgressFile) and its highlights (ownMarksFile), and for the second the `.reading` folder itself where there is none.

import type { DataAdapter } from 'obsidian';
import { ownMarksName } from '../books/marks';
import { type OwnFile, ownFileName } from '../books/ownprogress';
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

type WriteFs = Pick<typeof import('node:fs/promises'), 'mkdir' | 'open' | 'readFile' | 'rename' | 'stat' | 'unlink'>;

/** How long another program (Syncthing, a virus scanner) that has the file open is waited for (ms), each time it is in the way. */
const BUSY = [50, 200, 600];

/** A half file that nothing was written to for so long was left by a crash (ms). */
const LEFT = 60_000;

type Wait = (ms: number) => Promise<void>;
/** What a file is called, and the names it has while it is written and once it is put away as damaged. */
interface Names { file: string; half: string; damaged(): string }

// (None of the other names is progress-… or marks-…: nobody takes them for a device's file.)
/** This computer's progress file, with its [id], in the `.reading` folder at [folder], a whole path. Null where there is no Node (a phone). */
export const ownProgressFile = (node: NodeSide, folder: string, id: string, wait: Wait): OwnFile | null =>
  ownFile(node, folder, { file: ownFileName(id), half: `forma-${id}.tmp`, damaged: () => `forma-${id}-damaged.txt` }, wait);
/** Its file of highlights. The folder is made when it is not there. (What is damaged is the person's work: each is kept.) */
export const ownMarksFile = (node: NodeSide, folder: string, id: string, wait: Wait): OwnFile | null =>
  ownFile(node, folder, { file: ownMarksName(id), half: `forma-marks-${id}.tmp`, damaged: () => `forma-marks-${id}-damaged-${Date.now()}.txt` }, wait, true);

function ownFile(node: NodeSide, folder: string, names: Names, wait: Wait, make = false): OwnFile | null {
  let fs: WriteFs | undefined;
  try { fs = (node.req?.('fs') as { promises: WriteFs } | undefined)?.promises; } catch { fs = undefined; }
  if (!fs) return null;
  const disk = fs, path = `${folder}/${names.file}`, half = `${folder}/${names.half}`;
  const patient = async <T>(work: () => Promise<T>): Promise<T> => {
    for (let i = 0; ; i++) {
      try { return await work(); } catch (e) {
        if (i >= BUSY.length || !['EACCES', 'EBUSY', 'EPERM'].includes((e as { code?: string }).code ?? '')) throw e;
        await wait(BUSY[i]);
      }
    }
  };
  const move = (from: string, to: string): Promise<void> => patient(() => disk.rename(from, to));
  return {
    path,
    read: () => patient(() => disk.readFile(path, 'utf8')).catch((e: { code?: string }) => { if (e.code === 'ENOENT') return null; throw e; }),
    async write(text) {
      // (Only this one folder: when what it is to be in is not there either, that is away.)
      if (make) await disk.mkdir(folder).catch((e: { code?: string }) => { if (e.code !== 'EEXIST') throw e; });
      // (Forma that was just updated may still be writing: its half file is not taken from it.)
      const left = await disk.stat(half).then((s) => Math.abs(Date.now() - s.mtimeMs) > LEFT, () => false);
      if (left) await disk.unlink(half);
      const f = await disk.open(half, 'wx');
      try {
        // (On the disk before it gets its name, or a computer that loses its power now has an empty file. Not every drive can say so.)
        try { await f.writeFile(text, 'utf8'); await f.sync().catch(() => {}); } finally { await f.close(); }
        await move(half, path);
      } catch (e) {
        await disk.unlink(half).catch(() => {});
        throw e;
      }
    },
    putAside: () => move(path, `${folder}/${names.damaged()}`),
  };
}
