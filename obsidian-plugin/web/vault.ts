// The web version's vault (src/core/platform.ts Vault) and links. The map screen asks the vault for files at once
// (get, list, url are not async), but a browser reads a folder one step at a time. So the vault keeps a small list of the
// files it has seen (the open file's folder, what the screen asked for, what was saved), answers from that, and when it
// is asked for a file it has not seen it looks for it in the background and tells the screen when it is there (a 'create'
// event, which makes the screen draw again). Docs: docs/design/web-shell.md, blind spot 5.
// Pictures, video and sound are loaded into the page as blob addresses: a file counts as there once its address is ready.

import { fileKind } from '../src/attach/embed';
import { MAP_EXTENSIONS } from '../src/forma';
import { uniqueName } from '../src/attach/names';
import type { Links, Vault, VaultEvent, VaultFile } from '../src/core/platform';
import { Paths } from '../src/moves/links';
import { movedPath } from '../src/store/saves';
import type { ShellFiles } from './places';

/** Files bigger than this are not loaded as a picture or video address (the page would hold the whole file). */
export const MAX_BLOB = 80 * 1024 * 1024;

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const extOf = (name: string): string => (name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
const join = (dir: string, name: string): string => (dir === '' ? name : `${dir}/${name}`);

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', pdf: 'application/pdf',
};

/** A file the page loads by address (a picture, video, sound or PDF): it needs a blob address before it is "there". */
const needsAddress = (name: string): boolean => fileKind(name) !== 'file';

/** Does a change of the file or folder [path] change what is in [folder]? A folder that was renamed or moved away is told of by its own name only. */
export const touches = (path: string, folder: string): boolean => dirOf(path) === folder || folder === path || folder.startsWith(`${path}/`);

/** Normalises "a//b/./c" and "../" in a vault path; null when it climbs out of the top. */
export function cleanPath(path: string): string | null {
  const out: string[] = [];
  for (const p of path.split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') { if (out.pop() === undefined) return null; continue; }
    out.push(p);
  }
  return out.join('/');
}

/** The folder new attachments go to, from Obsidian's own setting (.obsidian/app.json, read only), as a path from the map's folder. */
export function attachmentFolder(setting: unknown, from: string): string {
  const raw = typeof setting === 'string' ? setting.trim() : '';
  if (raw === '' || raw === '/') return '';
  if (raw === './') return dirOf(from);
  if (raw.startsWith('./')) return cleanPath(join(dirOf(from), raw.slice(2))) ?? dirOf(from);
  return cleanPath(raw) ?? '';
}

export class WebVault implements Vault {
  private readonly index = new Map<string, VaultFile>();
  private readonly blobs = new Map<string, string>();
  /** The files of the list as links find them; null: the list changed since. */
  private paths: Paths | null = null;
  private readonly probing = new Set<string>();
  /** Files the screen asked for that were not there: when one comes, it is told. */
  private readonly missed = new Set<string>();
  private readonly listeners = new Set<(event: VaultEvent, file?: { name: string; path?: string }) => void>();
  private readonly pathListeners = new Set<(event: VaultEvent, path: string) => void>();
  /** The read of Obsidian's attachment folder setting, started on the first use. */
  private attachment: Promise<unknown> | undefined;

  constructor(private readonly files: ShellFiles) {}

  // ------------------------------------------------------------ the Vault the screen uses

  list(extensions?: string[]): VaultFile[] {
    return [...this.index.values()].filter((f) => !extensions || extensions.includes(f.extension));
  }

  get(path: string): VaultFile | null {
    const f = this.index.get(path);
    if (f && (!needsAddress(f.name) || this.blobs.has(path))) return f;
    if (!f) this.look(path);
    return null;
  }

  url(path: string): string | null {
    return this.blobs.get(path) ?? null;
  }

  async attachmentPath(name: string, from: string): Promise<string> {
    // The setting is read once; a second paste that comes while it is being read waits for the same read.
    const setting = await (this.attachment ??= this.readAttachmentSetting());
    const folder = setting === null ? dirOf(from) : attachmentFolder(setting, from);
    for (const n of uniqueNames(name)) if (!(await this.files.exists(join(folder, n)))) return join(folder, n);
    return join(folder, uniqueName(name, (n) => this.index.has(join(folder, n)))); // (a thousand names taken: never in practice)
  }

  /** Obsidian's attachment folder setting from .obsidian/app.json (read only): the key missing is Obsidian's own default, '/'; null: no setting file. */
  private async readAttachmentSetting(): Promise<unknown> {
    try { return (JSON.parse(await this.files.read('.obsidian/app.json')) as { attachmentFolderPath?: unknown }).attachmentFolderPath ?? '/'; } catch { return null; }
  }

  watch(on: (event: VaultEvent, file?: { name: string; path?: string }) => void): () => void {
    this.listeners.add(on);
    return () => { this.listeners.delete(on); };
  }

  /** Like watch(), but tells the whole path of the file (the shell passes it on to the stores of open maps). */
  onChange(on: (event: VaultEvent, path: string) => void): () => void {
    this.pathListeners.add(on);
    return () => { this.pathListeners.delete(on); };
  }

  // ------------------------------------------------------------ what the shell tells it

  /**
   * Looks at what is directly in [folder] again: new maps and notes are added, changed ones noticed, missing ones dropped. A
   * picture or another file is looked at only when it is known already or the screen asks for it (get): a folder of hundreds
   * of pictures would otherwise be hundreds of steps through a phone's file system, and as many pictures read, at every open.
   */
  async refresh(folder: string): Promise<void> {
    const wanted = (name: string): boolean => MAP_EXTENSIONS.includes(extOf(name)) || extOf(name) === 'md' || this.index.has(join(folder, name)) || this.missed.has(join(folder, name));
    const entries = await this.files.entries(folder, wanted);
    const seen = new Set<string>();
    for (const e of entries) {
      if (e.kind !== 'file') continue;
      seen.add(e.path);
      if (e.looked && !e.unreadable) await this.see(e.path, e.mtime, e.size);
    }
    for (const path of [...this.index.keys()]) {
      // A file that could not be read for a moment (replaced by a sync as we looked) is not a file that went: ask again.
      if (dirOf(path) === folder && !seen.has(path) && !(await this.files.stat(path))) this.forget(path);
    }
  }

  /**
   * Maps and notes that the app's file list found (web/desk/), not all of them looked at through refresh(): the screen can
   * link to any of them, and quick switch reads their Nodes. One that is known already is left to refresh().
   */
  known(files: readonly { path: string; mtime: number; size: number }[]): void {
    let added = 0;
    for (const f of files) {
      const name = nameOf(f.path);
      if (this.index.has(f.path) || !(MAP_EXTENSIONS.includes(extOf(name)) || extOf(name) === 'md')) continue;
      this.put(entryOf(f.path, f.mtime, f.size));
      added++;
    }
    if (added > 0) for (const l of [...this.listeners]) l('index');
  }

  /** The folders with a file in the list that a change of [paths] (files or folders; 'all': of anything) touches. */
  touched(paths: string[] | 'all'): string[] {
    const known = [...new Set([...this.index.keys()].map(dirOf))];
    return paths === 'all' ? known : known.filter((folder) => paths.some((p) => touches(p, folder)));
  }

  /** A file was written here (saved by the map, or a new attachment; [mtime]: the file's own time after the write): its entry and address follow at once. */
  written(path: string, bytes: Uint8Array, mtime: number): void {
    const name = nameOf(path);
    const isNew = !this.index.has(path);
    this.put(entryOf(path, mtime, bytes.byteLength));
    if (needsAddress(name)) this.setBlob(path, bytes);
    this.fire(isNew ? 'create' : 'modify', path);
  }

  /**
   * The file or folder [from] is [to] now, renamed by the app itself: what is known of the files goes along. Only the
   * screens are told, not who hears of changes made elsewhere (onChange): nothing went and nothing came.
   */
  moved(from: string, to: string): void {
    const gone = [...this.index.values()].flatMap((f) => { const now = movedPath(f.path, from, to); return now === null ? [] : [{ f, now }]; });
    if (gone.length === 0) return;
    this.paths = null;
    for (const { f, now } of gone) {
      this.index.delete(f.path);
      this.index.set(now, entryOf(now, f.mtime, f.size));
      this.missed.delete(now);
      const url = this.blobs.get(f.path);
      if (url) { this.blobs.delete(f.path); this.blobs.set(now, url); }
    }
    for (const { now } of gone) for (const l of [...this.listeners]) l('rename', { name: nameOf(now), path: now });
  }

  /** The file [path] is there again, wherever a link that asked for it expected it. */
  async came(path: string): Promise<void> { await this.see(path); }

  /** The file [path] is not in the folder any more, as the app's file list found. */
  dropped(path: string): void { this.forget(path); }

  /** The file of the list that a link's words mean, as Obsidian reads them (moves/links.ts); null when none does. */
  named(text: string, from: string): string | null {
    return (this.paths ??= new Paths(this.index.keys())).find(text.split('#')[0], from);
  }

  /** The vault's own paths of files whose names mean [text] seen from [from] (the screen's rule: the path, next to the map, or by name). */
  candidates(text: string, from: string): string[] {
    const t = text.split('#')[0].trim();
    if (t === '') return [];
    const out: string[] = [];
    const add = (p: string | null): void => { if (p !== null && p !== '' && !out.includes(p)) out.push(p); };
    for (const base of t.startsWith('/') ? [''] : [dirOf(from), '']) { // ("/Plan": from the top, never the one beside the file)
      const p = cleanPath(join(base, t));
      add(p);
      if (p !== null && extOf(nameOf(t)) === '') { add(`${p}.forma`); add(`${p}.md`); }
    }
    return out;
  }

  /**
   * The vault path that link [text] means seen from [from]: the path as written, next to the map, then any file in the
   * folders already seen with that name, then a search of the whole folder by name (bounded). Null when there is none.
   */
  async find(text: string, from: string): Promise<string | null> {
    for (const p of this.candidates(text, from)) if (await this.files.stat(p).catch(() => null)) { await this.see(p); return p; }
    const t = text.split('#')[0].trim();
    if (t === '') return null;
    const wanted = new Set([t, `${t}.forma`, `${t}.md`].map((n) => n.toLowerCase()));
    const known = this.named(text, from);
    if (known !== null) return known;
    return this.search((n) => wanted.has(n.toLowerCase()));
  }

  /** Looks through the folders (not the hidden ones) for a file whose name [match] likes, at most [limit] entries in all. */
  async search(match: (name: string) => boolean, limit = 3000): Promise<string | null> {
    const queue = [''];
    let seen = 0;
    while (queue.length > 0 && seen < limit) {
      const folder = queue.shift()!;
      for (const e of await this.files.names(folder).catch(() => [])) { // (one that cannot be read does not end the search)
        seen++;
        if (e.kind === 'directory') queue.push(e.path);
        else if (match(e.name)) { await this.see(e.path); return e.path; }
      }
    }
    return null;
  }

  // ------------------------------------------------------------ inside

  /** A file not seen before: looks for it in the background; the screen hears 'create' when it is there. */
  private look(path: string): void {
    if (this.probing.has(path) || path === '') return;
    this.probing.add(path);
    void this.files.stat(path).then(async (s) => { if (s) await this.see(path, s.mtime, s.size); else this.missed.add(path); }, () => {}).finally(() => { setTimeout(() => this.probing.delete(path), 5000); });
  }

  /** Puts the file in the list (loading its address first when it needs one) and tells the screen about what changed. */
  private async see(path: string, mtime?: number, size?: number): Promise<void> {
    const name = nameOf(path);
    if (mtime === undefined || size === undefined) {
      const s = await this.files.stat(path);
      if (!s) return;
      mtime = s.mtime; size = s.size;
    }
    const old = this.index.get(path);
    const changed = !old || old.mtime !== mtime || old.size !== size;
    const entry = entryOf(path, mtime, size);
    if (changed && needsAddress(name) && size <= MAX_BLOB) {
      try { this.setBlob(path, await this.files.readBytes(path)); } catch { return; }
    }
    this.put(entry);
    this.missed.delete(path);
    if (changed) this.fire(old ? 'modify' : 'create', path);
  }

  private put(entry: VaultFile): void {
    if (!this.index.has(entry.path)) this.paths = null;
    this.index.set(entry.path, entry);
  }

  private forget(path: string): void {
    if (!this.index.delete(path)) return;
    this.paths = null;
    const url = this.blobs.get(path);
    if (url) { URL.revokeObjectURL(url); this.blobs.delete(path); }
    this.fire('delete', path);
  }

  private setBlob(path: string, bytes: Uint8Array): void {
    const old = this.blobs.get(path);
    if (old) URL.revokeObjectURL(old);
    this.blobs.set(path, URL.createObjectURL(new Blob([bytes.slice()], { type: MIME[extOf(path)] ?? 'application/octet-stream' })));
  }

  private fire(event: VaultEvent, path: string): void {
    for (const l of [...this.listeners]) l(event, { name: nameOf(path) });
    for (const l of [...this.pathListeners]) l(event, path);
  }
}

function entryOf(path: string, mtime: number, size: number): VaultFile {
  const name = nameOf(path);
  const ext = extOf(name);
  return { path, name, basename: ext ? name.slice(0, -(ext.length + 1)) : name, extension: ext, mtime, size };
}

/** The names [name] can have, then "name 1", "name 2", ... (the first free one is used). */
function* uniqueNames(name: string): Generator<string> {
  yield name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; i < 1000; i++) yield `${stem} ${i}${ext}`;
}

/**
 * Links (src/core/platform.ts Links) over the vault. [open]: shows a Forma file (and a place in it); other files are
 * not opened here: a note (.md) belongs to Obsidian, a picture or PDF has no page of its own in this version. The app
 * hands them to the computer's own programs ([elsewhere]).
 */
export function webLinks(vault: WebVault, open: (path: string, anchor?: string, newTab?: boolean) => void, notice: (message: string) => void, elsewhere?: (path: string) => void): Links {
  const show = (path: string, anchor?: string, newTab?: boolean): void => {
    const ext = extOf(nameOf(path));
    if (ext === 'forma' || ext === 'xmind') open(path, anchor, newTab);
    else if (elsewhere) elsewhere(path);
    else if (ext === 'md') notice(`Open ${nameOf(path)} in Obsidian: notes are not opened here.`);
    else notice(`${nameOf(path)} cannot be opened here.`);
  };
  return {
    open: (target, newTab) => show(target.path, target.anchor, newTab),
    follow(link, from, newTab) {
      const hash = link.indexOf('#^');
      void vault.find(link, from).then((path) => {
        if (path === null) notice(`Not found: ${link.split('#')[0]}`);
        else show(path, hash >= 0 ? link.slice(hash + 2) : undefined, newTab);
      }, () => notice(`Could not look for ${link.split('#')[0]}`));
    },
    resolve(text, from) {
      for (const p of vault.candidates(text, from)) if (vault.list().some((f) => f.path === p)) return p;
      return vault.named(text, from);
    },
    textFor(path) {
      const name = nameOf(path);
      const short = extOf(name) === 'md' ? name.slice(0, -3) : name;
      return vault.list().filter((f) => f.name === name).length > 1 ? (extOf(name) === 'md' ? path.slice(0, -3) : path) : short;
    },
    placeLinks: () => [],
    tags: () => [],
  };
}
