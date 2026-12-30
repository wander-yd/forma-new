// Web version smoke test, page side: the real web app (web/shell.ts) in a page, with the browser's own private folder (OPFS) as
// the folder the person picks (it has the same handle API as a real folder). smoke/web.mjs drives it with real mouse and touch input.

import { DeskApp } from '../web/desk/desk';
import { WebApp } from '../web/shell';
import { deviceMemory, type Memory } from '../web/kv';
import { BrowserFiles, type DirLike } from '../web/files';
import type { PageFetch } from '../src/core/platform';
import { BrowserPlaces, type Place, type Places, type ShellFiles } from '../web/places';
import { newForma, readMap, writeMap } from '../src/forma';
import type { MapScreen } from '../src/mapscreen';
import { addChild } from '../src/edit';
import { attached, findTopic, type RawTopic } from '../src/xmind';
import { noteText, textToNote } from '../src/note';
import { newSaveId, savesOf, setSaves } from '../src/store/saves';

const names = (t: RawTopic): string => `${t.title ?? ''}${attached(t).length ? `(${attached(t).map(names).join(',')})` : ''}`;

async function folder(): Promise<FileSystemDirectoryHandle> { return navigator.storage.getDirectory(); }
async function walk(dir: FileSystemDirectoryHandle, path: string): Promise<FileSystemFileHandle | null> {
  const parts = path.split('/');
  const name = parts.pop()!;
  let d = dir;
  for (const p of parts) d = await d.getDirectoryHandle(p).catch(() => null as never);
  return d ? d.getFileHandle(name).catch(() => null) : null;
}

/**
 * What the shell remembers, kept in sessionStorage with the folder handle left out (the private folder is fetched again by name).
 * Used where the browser cannot revive a stored folder handle: Playwright's headless Chromium in CI ends its whole process (SIGTRAP)
 * when the page reads one back from IndexedDB. Anywhere else the real IndexedDB path is tested.
 */
const standIn: Memory = {
  async get<T>(k: string): Promise<T | undefined> {
    const v = sessionStorage.getItem(`web:${k}`);
    if (v === null) return undefined;
    const j = JSON.parse(v) as { id?: string };
    return (k === 'folder' ? { handle: await folder(), id: j.id } : j) as T;
  },
  async set(k: string, v: unknown): Promise<void> {
    sessionStorage.setItem(`web:${k}`, JSON.stringify(k === 'folder' ? { id: (v as { id: string }).id } : v));
  },
};

/** The app moves files on the disk (its Rust side); a browser cannot, so here a file or folder is copied and the old one taken away. */
class MovingFiles extends BrowserFiles {
  /** Moves done so far are followed by a crash when it comes to this one. */
  static cutAt = Infinity;
  /** The computer's recycle bin: what went there, or null when it takes none from here. */
  static bin: string[] | null = [];
  rename?: ShellFiles['rename'];
  async recycle(path: string): Promise<boolean> {
    if (!MovingFiles.bin) return false;
    await this.toTrash(path);
    MovingFiles.bin.push(path);
    return true;
  }
  async trash(path: string): Promise<void> { await this.toTrash(path); }
  async toTrash(path: string): Promise<string | null> {
    if (!(await this.exists(path))) return null;
    const name = path.slice(path.lastIndexOf('/') + 1);
    for (let n = 0; ; n++) { const to = `.trash/${n ? `${n} ` : ''}${name}`; if (!(await this.exists(to))) { await this.move(path, to); return to; } }
  }
  putBack(kept: string, path: string): Promise<void> { return this.move(kept, path); }
  async copy(from: string, to: string): Promise<void> {
    if (await this.exists(to)) throw new Error(`There is already something at ${to}`);
    await api.put(to, await api.get(from) as number[]);
  }
  async writeNew(path: string, data: Uint8Array): Promise<void> {
    if (await this.exists(path)) throw new Error(`There is already something at ${path}`);
    await api.put(path, [...data]);
  }
  /** What went to the computer's clipboard last. */
  static clip: string[] = [];
  toClipboard(paths: string[]): Promise<void> { MovingFiles.clip = paths; return Promise.resolve(); }
  async move(from: string, to: string): Promise<void> {
    if (await this.exists(to)) throw new Error(`There is already something at ${to}`);
    if (--MovingFiles.cutAt < 0) await new Promise(() => {}); // (the program was ended)
    const { items } = await this.walk(true), under = items.filter((i) => i.path === from || i.path.startsWith(`${from}/`));
    if (under.length === 0) throw new Error(`${from} is not there`);
    const root = await folder(), parts = from.split('/'), name = parts.pop()!;
    for (const i of under) {
      const now = to + i.path.slice(from.length);
      if (i.dir) await this.mkdir(now); else await api.put(now, await api.get(i.path) as number[]);
    }
    let dir = root;
    for (const p of parts) dir = await dir.getDirectoryHandle(p);
    await dir.removeEntry(name, { recursive: true });
  }
  async removeEmpty(path: string): Promise<boolean> {
    const parts = path.split('/'), name = parts.pop()!;
    let dir = await folder();
    for (const p of parts) dir = await dir.getDirectoryHandle(p);
    return dir.removeEntry(name).then(() => true, () => false);
  }
}
/** The folder as the app has it. */
const movingPlaces = (memory: Memory): Places => {
  const places = new BrowserPlaces(memory, folder as never);
  const moving = async (p: Place): Promise<Place> => {
    const top = await folder() as unknown as DirLike;
    return { name: p.name, id: p.id, watch: (f, changed) => p.watch(f, changed), files: (written) => new MovingFiles(top, written) };
  };
  return {
    saved: async () => { const s = await places.saved(); return s && { ...s, place: await moving(s.place) }; },
    pick: async () => { const p = await places.pick(); return p && moving(p); },
  };
};

/** The web, as the app's Rust side asks it: one page. */
const askedPage: PageFetch = async (url, method) => {
  if (url !== 'https://example.org/trip') throw new Error('no such page');
  return { status: 200, type: 'text/html; charset=utf-8', length: 0, bytes: method === 'HEAD' ? new Uint8Array() : new TextEncoder().encode('<html><head><title>Trip to Rome</title></head></html>') };
};

const api = {
  app: null as WebApp | null,
  /** Empties the folder. */
  async clear(): Promise<void> {
    const root = await folder();
    for await (const h of (root as unknown as { values(): AsyncIterable<{ name: string }> }).values()) await root.removeEntry(h.name, { recursive: true });
  },
  /** Writes [data] (text, or bytes as numbers) at [path] in the folder. */
  async put(path: string, data: string | number[]): Promise<void> {
    const root = await folder();
    const parts = path.split('/');
    const name = parts.pop()!;
    let d = root;
    for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(name, { create: true })).createWritable();
    await w.write(typeof data === 'string' ? data : new Uint8Array(data));
    await w.close();
  },
  async remove(path: string): Promise<void> {
    const parts = path.split('/'), name = parts.pop()!;
    let d = await folder();
    for (const p of parts) d = await d.getDirectoryHandle(p);
    await d.removeEntry(name);
  },
  async get(path: string): Promise<number[] | null> {
    const h = await walk(await folder(), path);
    if (!h) return null;
    for (let i = 0; ; i++) { // a File is a snapshot: read again when the file was written meanwhile
      try { return [...new Uint8Array(await (await h.getFile()).arrayBuffer())]; } catch (e) { if (i >= 5) throw e; await new Promise((r) => setTimeout(r, 30)); }
    }
  },
  async exists(path: string): Promise<boolean> { return (await walk(await folder(), path)) !== null; },
  async names(folderPath = ''): Promise<string[]> {
    let d = await folder();
    for (const p of folderPath.split('/').filter(Boolean)) d = await d.getDirectoryHandle(p);
    const out: string[] = [];
    for await (const h of (d as unknown as { values(): AsyncIterable<{ name: string }> }).values()) out.push(h.name);
    return out.sort();
  },
  /** A .forma with the central Node and [titles] as its children, as the plugin would save it (bytes as numbers). */
  sample(titles: string[], saveChain?: boolean): number[] {
    const doc = readMap(newForma());
    const root = doc.sheets[0].rootTopic;
    root.title = 'Central';
    for (const t of titles) { const id = addChild(root, root.id)!; findTopic(root, id)!.title = t; }
    void saveChain;
    return [...writeMap(doc, 'forma')];
  },
  /** A space with the central Node and one note box with [text] (a link in it, for instance). */
  sampleWithNote(text: string): number[] {
    const doc = readMap(newForma());
    const root = doc.sheets[0].rootTopic;
    root.title = 'Central';
    const n = textToNote(text);
    n.id = 'note1';
    n.position = { x: 300, y: 200 };
    root.children ??= {};
    root.children.detached = [n];
    return [...writeMap(doc, 'forma')];
  },
  /** A space with one file put straight on it (a PDF's card: docs/design/free-attachments.md). */
  sampleWithFile(line: string): number[] {
    const doc = readMap(newForma());
    const root = doc.sheets[0].rootTopic;
    root.title = 'Central';
    root.children ??= {};
    root.children.detached = [{ id: 'file1', title: line, position: { x: 300, y: 150 }, formaFile: {} } as RawTopic];
    return [...writeMap(doc, 'forma')];
  },
  /** The sample plus one more child, made from [bytes] (what another device's copy of the file looks like). */
  withChild(bytes: number[], title: string): number[] {
    const doc = readMap(new Uint8Array(bytes));
    const root = doc.sheets[0].rootTopic;
    const id = addChild(root, root.id)!;
    findTopic(root, id)!.title = title;
    setSaves(doc, [newSaveId(), ...savesOf(doc)]); // another device's save: a new id in front of the ones it came from
    return [...writeMap(doc, 'forma')];
  },
  /** The tree of the map saved at [path]: "Central(A,B(B1))", or null when it does not read. */
  tree(bytes: number[]): string | null {
    try { return names(readMap(new Uint8Array(bytes)).sheets[0].rootTopic); } catch { return null; }
  },
  /** The text of every note box of the map saved in [bytes]. */
  notes(bytes: number[]): string[] { return ((readMap(new Uint8Array(bytes)).sheets[0].rootTopic.children?.detached ?? []) as RawTopic[]).map((t) => noteText(t)); },
  /** The sheets of a map without its save chain (what must not change when nothing was edited). */
  sheets(bytes: number[]): string { return JSON.stringify(readMap(new Uint8Array(bytes)).sheets); },
  /** How many saves the file's id chain remembers (more after each save). */
  saves(bytes: number[]): number { return savesOf(readMap(new Uint8Array(bytes))).length; },
  start(phone: boolean, memory = false): Promise<void> {
    const root = document.getElementById('app')!;
    root.replaceChildren();
    this.app = new WebApp(root, { pick: folder as never, phone, memory: memory ? standIn : undefined });
    return this.app.start();
  },
  /** The window of Forma's own app (web/desk/) over the same folder. */
  startDesk(memory = false, moving = false): Promise<void> {
    const root = document.getElementById('app')!;
    root.replaceChildren();
    this.app = new DeskApp(root, { ...(moving ? { places: movingPlaces(memory ? standIn : deviceMemory), fetchPage: askedPage } : { pick: folder as never }), memory: memory ? standIn : undefined });
    return this.app.start();
  },
  /** The app goes, as if it was ended, before the [n]th move from now is done. */
  cutMoves(n: number): void { MovingFiles.cutAt = n; },
  /** What went to the computer's recycle bin; [takes]: whether it takes any from here. */
  bin(takes?: boolean): string[] | null { if (takes !== undefined) MovingFiles.bin = takes ? [] : null; return MovingFiles.bin; },
  clip(): string[] { return MovingFiles.clip; },
  /** Every map topic title drawn now (of the screen that shows: the app's window has one for each tab). */
  drawn(): string[] { return [...document.querySelectorAll('.fw-screen:not([hidden]) g[data-id]')].map((g) => g.textContent ?? ''); },
  /** Middle of the drawn topic whose text is [title]. */
  point(title: string): { x: number; y: number } | null {
    const g = [...document.querySelectorAll('.fw-screen:not([hidden]) g[data-id]')].find((e) => (e.textContent ?? '') === title);
    const r = g?.querySelector('rect')?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  },
  /** Opens the file in the page, as a click on its list row does. */
  open(path: string): Promise<void> { return this.app!.openFile(path); },
  poll(): Promise<void> { return this.app!.poll(); },
  /** Opens the note page of the note box [id] (a phone's second tap does this; the page is what is tested). */
  openPage(id: string): void { (this.app as unknown as { pane: { screen: MapScreen } }).pane.screen.notePages.open(id); },
  pageOpen(): boolean { return !!document.querySelector('[data-note-page]'); },
  /** Counts the files the page asks the browser to look at from now on (each is a step through the phone's file system). */
  countLooks(): void {
    const w = window as unknown as { looks: number };
    w.looks = 0;
    const proto = FileSystemFileHandle.prototype;
    const get = proto.getFile;
    proto.getFile = function (this: FileSystemFileHandle) { w.looks++; return get.call(this); };
  },
  looks(): number { return (window as unknown as { looks: number }).looks; },
  /** How many picture addresses (blob) the page holds. */
  blobs(): number { return [...document.querySelectorAll('img')].filter((i) => i.src.startsWith('blob:')).length; },
};
(window as unknown as { web: typeof api }).web = api;
