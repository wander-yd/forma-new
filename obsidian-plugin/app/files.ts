// The files of the folder that Forma's own app has open (docs/design/standalone-app.md, A1): Forma's Files, done by the app's
// Rust side (app/shell/src/main.rs, app/files/), which alone touches the disk. It checks every path and writes a file whole
// or not at all. Every ask names the folder by its id, so a save that is still on its way when another folder is picked
// goes to the folder it is of. No page here, so a test can check it.

import type { Item } from '../web/desk/tree';
import type { Entry } from '../web/files';
import type { PageFetch, ShellFiles, Written } from '../web/places';

/** Asks the Rust side (Tauri's invoke). An error comes as text. */
export type Invoke = (command: string, args?: Record<string, unknown> | Uint8Array, options?: { headers: Record<string, string> }) => Promise<unknown>;

/**
 * The title of a web address that was pasted (src/linktitle.ts) is asked by the Rust side (files/src/web.rs): the page itself
 * may reach nothing outside the app. The answer is a line that says how the site answered, and then what it sent.
 */
export function webPages(invoke: Invoke): PageFetch {
  return async (url, method) => {
    // (After one call that failed, Tauri brings bytes as a list of numbers.)
    const all = new Uint8Array((await invoke('web_page', { url, head: method === 'HEAD' })) as ArrayBuffer | number[]);
    const end = all.indexOf(10);
    const [status, type, length] = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as [number, string, number];
    return { status, type, length, bytes: all.slice(end + 1) };
  };
}

interface Stat { mtime: number; size: number }

export class AppFiles implements ShellFiles {
  /** In this program they wait for each other here, without asking for the lock. */
  private readonly tails = new Map<string, Promise<unknown>>();

  constructor(private readonly invoke: Invoke, private readonly folder: string, private readonly written?: Written) {}

  private async ask<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
    try {
      return (await this.invoke(command, { folder: this.folder, ...args })) as T;
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  }

  exists(path: string): Promise<boolean> { return this.ask('exists', { path }); }
  /** (An error is not "no such file": a drive that went for a moment would close the map as if it was deleted.) */
  stat(path: string): Promise<Stat | null> { return this.ask('stat', { path }); }
  async modified(path: string): Promise<number | null> { return (await this.stat(path))?.mtime ?? null; }
  mkdir(path: string): Promise<void> { return this.ask('mkdir', { path }); }
  async trash(path: string): Promise<void> { await this.toTrash(path); }
  toTrash(path: string): Promise<string | null> { return this.ask('trash', { path }); }
  recycle(path: string): Promise<boolean> { return this.ask('recycle', { path }); }
  putBack(kept: string, path: string): Promise<void> { return this.ask('put_back', { kept, to: path }); }
  copy(from: string, to: string): Promise<void> { return this.ask('copy', { from, to }); }
  toClipboard(paths: string[]): Promise<void> { return this.ask('copy_files', { paths }); }
  move(from: string, to: string): Promise<void> { return this.ask('rename', { from, to }); }
  removeEmpty(path: string): Promise<boolean> { return this.ask('rmdir', { path }); }
  /** Given by the window (web/desk/filework.ts): the links follow. */
  rename?: ShellFiles['rename'];

  async readBytes(path: string): Promise<Uint8Array> {
    return new Uint8Array(await this.ask<ArrayBuffer | number[]>('read', { path }));
  }

  /** (Without the mark some editors put at the start, as Obsidian reads it.) */
  async read(path: string): Promise<string> { return new TextDecoder().decode(await this.readBytes(path)); }

  /** The bytes go as they are; a header takes no letters outside ASCII. */
  private async put(path: string, data: Uint8Array, more: Record<string, string> = {}): Promise<Stat> {
    try {
      return (await this.invoke('write', data, { headers: { folder: this.folder, path: encodeURIComponent(path), ...more } })) as Stat;
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    const now = await this.put(path, data);
    this.written?.(path, data, now.mtime);
  }
  async writeNew(path: string, data: Uint8Array): Promise<void> { await this.put(path, data, { new: '1' }); }

  write(path: string, data: string): Promise<void> { return this.writeBytes(path, new TextEncoder().encode(data)); }

  /** In turn with the other programs of Forma on this computer (docs/design/file-sync.md section 12); without, where no lock can be had. */
  async exclusive<T>(path: string, work: () => Promise<T>): Promise<T> {
    const before = this.tails.get(path);
    let done = (): void => {};
    const mine = new Promise<void>((r) => { done = r; });
    this.tails.set(path, mine);
    try {
      await before;
      const token = await this.ask<string | null>('lock_take', { path }).catch(() => null);
      try {
        return await work();
      } finally {
        if (token) await this.ask('lock_leave', { path, token }).catch(() => {});
      }
    } finally {
      if (this.tails.get(path) === mine) this.tails.delete(path);
      done();
    }
  }

  /** (All of them have their time here; which are [looked] at says which ones the vault reads, web/vault.ts refresh.) */
  async entries(folder: string, look: (name: string) => boolean = () => true): Promise<Entry[]> {
    const all = await this.ask<{ name: string; dir: boolean; mtime: number; size: number }[]>('entries', { path: folder });
    return all
      .map(({ name, dir, mtime, size }): Entry => ({ path: folder === '' ? name : `${folder}/${name}`, name, kind: dir ? 'directory' : 'file', mtime, size, looked: dir || look(name) }))
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1));
  }

  names(folder: string): Promise<Entry[]> { return this.entries(folder, () => false); }
  walk(hidden: boolean): Promise<{ items: Item[]; more: boolean }> { return this.ask('walk', { hidden }); }
  openOutside(path: string): Promise<void> { return this.ask('open_file', { path }); }
  showInFolder(path: string): Promise<void> { return this.ask('show_file', { path }); }
  async list(folder: string): Promise<string[]> { return (await this.entries(folder)).filter((e) => e.kind === 'file').map((e) => e.path); }
}
