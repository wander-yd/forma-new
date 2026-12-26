// The web version's files: a folder the person picked (the browser's File System Access API) as Forma's Files
// (src/core/files.ts). Paths are relative to that folder, with '/' between names, as in an Obsidian vault.
// Nothing here knows the page or Obsidian. The handle types are small interfaces so a test can serve a fake folder, and
// the smoke test serves the browser's own private folder (OPFS), which has the same handle API.
// Writing: createWritable() in Chrome on a computer writes to a swap file and replaces the file when closed. Android does not
// promise that (docs/design/web-shell.md, blind spot 2), so every write is read back and its size compared.

import type { Files } from '../src/core/files';

export interface FileLike { kind: 'file'; name: string; getFile(): Promise<{ lastModified: number; size: number; arrayBuffer(): Promise<ArrayBuffer>; text(): Promise<string> }>; createWritable(): Promise<{ write(data: Uint8Array | string): Promise<void>; close(): Promise<void> }> }
export interface DirLike {
  kind: 'directory';
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileLike>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  values(): AsyncIterable<FileLike | DirLike>;
}

/** One entry of a folder, with the path it has from the top. */
export interface Entry {
  path: string;
  name: string;
  kind: 'file' | 'directory';
  mtime: number;
  size: number;
  /** The file is there but could not be looked at (a sync is replacing it as we look): it did not go, but nothing is known of it now. */
  unreadable?: boolean;
  /** The file was looked at (its time and size are in this entry). A folder has nothing to look at: true. */
  looked: boolean;
}

/**
 * Reads the file once: a File the browser hands out is a snapshot, and it cannot be read any more (NotReadableError) when the
 * file was written after it was handed out. A save racing a read is the usual cause; looking the file up again gets the new one.
 */
async function readOnce<T>(handle: FileLike, read: (f: Awaited<ReturnType<FileLike['getFile']>>) => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try { return await read(await handle.getFile()); } catch (e) {
      if (tries >= 4 || (e as Error).name !== 'NotReadableError') throw e;
      await new Promise((ok) => setTimeout(ok, 20 * tries));
    }
  }
}

/** So many files and folders walk() lists at most (as app/files/src/folder.rs does). */
const LISTED = 50_000;

const split = (path: string): string[] => path.split('/').filter((p) => p !== '');
const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** Reads a file back after a write: false when it is not what was written (a short or missing file). */
export class WriteCheckError extends Error {}

export class BrowserFiles implements Files {
  /** [onWritten]: a file was written (path, its bytes), so the vault's own list and picture addresses can follow. */
  constructor(readonly root: DirLike, private readonly onWritten?: (path: string, bytes: Uint8Array, mtime: number) => void) {}

  /** The browser's own handle of [folder] (for watching it). */
  handle(folder: string): Promise<DirLike> {
    return this.dir(folder);
  }

  private async dir(folder: string, create = false): Promise<DirLike> {
    let d = this.root;
    for (const part of split(folder)) d = await d.getDirectoryHandle(part, { create });
    return d;
  }

  private async fileHandle(path: string, create = false): Promise<FileLike> {
    const parts = split(path);
    const name = parts.pop();
    if (name === undefined) throw new Error('no file name');
    return (await this.dir(parts.join('/'), create)).getFileHandle(name, { create });
  }

  async exists(path: string): Promise<boolean> {
    return (await this.stat(path)) !== null || (await this.dir(path).then(() => split(path).length > 0, () => false));
  }

  async read(path: string): Promise<string> {
    return readOnce(await this.fileHandle(path), (f) => f.text());
  }

  async write(path: string, data: string): Promise<void> {
    await this.writeBytes(path, new TextEncoder().encode(data));
  }

  async mkdir(path: string): Promise<void> {
    await this.dir(path, true);
  }

  async readBytes(path: string): Promise<Uint8Array> {
    return new Uint8Array(await readOnce(await this.fileHandle(path), (f) => f.arrayBuffer()));
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    const handle = await this.fileHandle(path, true);
    const w = await handle.createWritable();
    await w.write(data);
    await w.close();
    // Read it back: the size must be what was written (Android may leave half a file, blind spot 2).
    const back = await handle.getFile();
    if (back.size !== data.byteLength) throw new WriteCheckError(`${path}: wrote ${data.byteLength} bytes, found ${back.size} when read back`);
    this.onWritten?.(path, data, back.lastModified);
  }

  async modified(path: string): Promise<number | null> {
    return (await this.stat(path))?.mtime ?? null;
  }

  /** Last change and size of the file at [path]; null when there is no such file. */
  async stat(path: string): Promise<{ mtime: number; size: number } | null> {
    try {
      const f = await (await this.fileHandle(path)).getFile();
      return { mtime: f.lastModified, size: f.size };
    } catch {
      return null;
    }
  }

  /** The files directly in [folder] ('' for the top), by path. */
  async list(folder: string): Promise<string[]> {
    return (await this.names(folder)).filter((e) => e.kind === 'file').map((e) => e.path);
  }

  /**
   * Everything directly in [folder] (hidden names, those with a dot first, are left out); [] when the folder is not there.
   * Only the files [look] likes (all, when it is left out) are looked at for their time and size: each look is a step through the
   * phone's file system, and a folder of hundreds of files makes hundreds of them (docs/design/web-shell.md, blind spot 5).
   */
  async entries(folder: string, look: (name: string) => boolean = () => true): Promise<Entry[]> {
    let d: DirLike;
    try { d = await this.dir(folder); } catch { return []; }
    const base = split(folder).join('/');
    const out: Entry[] = [];
    for await (const h of d.values()) {
      if (h.name.startsWith('.')) continue; // .obsidian, .stfolder, .stversions, .trash, .git
      const path = base === '' ? h.name : `${base}/${h.name}`;
      if (h.kind === 'directory') { out.push({ path, name: h.name, kind: 'directory', mtime: 0, size: 0, looked: true }); continue; }
      if (!look(h.name)) { out.push({ path, name: h.name, kind: 'file', mtime: 0, size: 0, looked: false }); continue; }
      try {
        const f = await readOnce(h, async (x) => x);
        out.push({ path, name: h.name, kind: 'file', mtime: f.lastModified, size: f.size, looked: true });
      } catch {
        out.push({ path, name: h.name, kind: 'file', mtime: 0, size: 0, unreadable: true, looked: true });
      }
    }
    return out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1));
  }

  /** Everything in the folder (web/places.ts), the nearest folders first. A file that cannot be looked at is listed without its time. */
  async walk(hidden: boolean): Promise<{ items: { path: string; dir: boolean; mtime: number; size: number }[]; more: boolean }> {
    const items: { path: string; dir: boolean; mtime: number; size: number }[] = [];
    const queue: { path: string; dir: DirLike }[] = [{ path: '', dir: this.root }];
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        for await (const h of next.dir.values()) {
          if (!hidden && h.name.startsWith('.')) continue;
          if (items.length >= LISTED) return { items, more: true };
          const path = next.path === '' ? h.name : `${next.path}/${h.name}`;
          if (h.kind === 'directory') { queue.push({ path, dir: h }); items.push({ path, dir: true, mtime: 0, size: 0 }); continue; }
          const f = await h.getFile().catch(() => null);
          items.push({ path, dir: false, mtime: f?.lastModified ?? 0, size: f?.size ?? 0 });
        }
      } catch (e) {
        if (next.path === '') throw e; // (a folder in it that cannot be read is left empty)
      }
    }
    return { items, more: false };
  }

  /** The names directly in [folder], none of them looked at (the file list needs no more). */
  names(folder: string): Promise<Entry[]> {
    return this.entries(folder, () => false);
  }

  /** The web has no trash: the file is deleted. Only used on conflict copies that were merged. */
  async trash(path: string): Promise<void> {
    const dir = await this.dir(parentOf(path)).catch(() => null);
    if (!dir) return;
    try { await dir.removeEntry(path.slice(path.lastIndexOf('/') + 1)); } catch { /* already gone */ }
  }
}
