// A folder kept in memory with the shape of the browser's folder handle (DirLike, web/files.ts), for the unit tests.
// Not part of the page.

import type { DirLike, FileLike } from './files';

export class FakeFile implements FileLike {
  readonly kind = 'file' as const;
  constructor(public name: string, public data: Uint8Array = new Uint8Array(), public mtime = 1000, private readonly parent?: FakeDir) {}
  /** The next reads of a File got from this handle fail as the browser's do when the file was written after the File was handed out. */
  failReads = 0;
  /** How many times a File was asked of this handle (a folder of thousands is slow on a phone because of this). */
  looks = 0;
  async getFile() {
    this.looks++;
    const data = this.data, mtime = this.mtime;
    const gate = (): void => { if (this.failReads > 0) { this.failReads--; throw new DOMException('changed', 'NotReadableError'); } };
    return { lastModified: mtime, size: data.byteLength, arrayBuffer: async () => { gate(); return data.slice().buffer as ArrayBuffer; }, text: async () => { gate(); return new TextDecoder().decode(data); } };
  }
  async createWritable() {
    let pending: Uint8Array = new Uint8Array();
    return {
      write: async (d: Uint8Array | string) => { pending = typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d); },
      close: async () => {
        // a failing disk: [truncate] keeps only the first bytes (what Android may leave behind)
        this.data = this.parent?.truncate !== null && this.parent?.truncate !== undefined ? pending.slice(0, this.parent.truncate) : pending;
        this.mtime = ++FakeDir.clock;
      },
    };
  }
}

export class FakeDir implements DirLike {
  static clock = 5000;
  readonly kind = 'directory' as const;
  readonly children = new Map<string, FakeFile | FakeDir>();
  /** When set, a write keeps only this many bytes (a half-written file). Looked at on the folder of the file. */
  truncate: number | null = null;
  constructor(public name = 'vault') {}

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirLike> {
    const c = this.children.get(name);
    if (c instanceof FakeDir) return c;
    if (c) throw new DOMException('not a directory', 'TypeMismatchError');
    if (!options?.create) throw new DOMException('not found', 'NotFoundError');
    const d = new FakeDir(name);
    this.children.set(name, d);
    return d;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FileLike> {
    const c = this.children.get(name);
    if (c instanceof FakeFile) return c;
    if (c) throw new DOMException('not a file', 'TypeMismatchError');
    if (!options?.create) throw new DOMException('not found', 'NotFoundError');
    const f = new FakeFile(name, new Uint8Array(), ++FakeDir.clock, this);
    this.children.set(name, f);
    return f;
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.children.delete(name)) throw new DOMException('not found', 'NotFoundError');
  }

  async *values(): AsyncIterable<FileLike | DirLike> {
    for (const c of [...this.children.values()]) yield c;
  }

  /** Puts a file at [path] ('a/b/c.txt'), making the folders; returns it. */
  put(path: string, data: string | Uint8Array, mtime = 1000): FakeFile {
    const parts = path.split('/');
    const name = parts.pop()!;
    let d: FakeDir = this;
    for (const p of parts) { let n = d.children.get(p); if (!(n instanceof FakeDir)) { n = new FakeDir(p); d.children.set(p, n); } d = n; }
    const f = new FakeFile(name, typeof data === 'string' ? new TextEncoder().encode(data) : data, mtime, d);
    d.children.set(name, f);
    return f;
  }

  /** The file at [path] ('a/b/c.txt'), or null. */
  at(path: string): FakeFile | null {
    let d: FakeDir = this;
    const parts = path.split('/');
    const name = parts.pop()!;
    for (const p of parts) { const n = d.children.get(p); if (!(n instanceof FakeDir)) return null; d = n; }
    const f = d.children.get(name);
    return f instanceof FakeFile ? f : null;
  }
}
