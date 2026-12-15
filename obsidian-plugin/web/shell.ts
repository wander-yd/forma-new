// The web version (trial, docs/design/web-shell.md, W1): a page that opens one folder of .forma files, lists them, and shows
// one on the same map screen the Obsidian plugin uses (src/mapscreen.ts), saving through the same stores
// (src/store/). It gives the screen what Obsidian gives it: files (web/files.ts), the vault and links (web/vault.ts), a menu
// (web/menu.ts), icons (web/icons.ts), notices, the keys. No Obsidian, and nothing here is used by the plugin.
// The folder is remembered on this device (web/kv.ts). Without a change event for folders (Android has none), the shell looks
// at the open file's folder every few seconds while the page is shown, and when it comes back to the front.

import { MAP_EXTENSIONS, newForma, readMap } from '../src/forma';
import { NEW_SPACE_LABEL } from '../src/labels';
import { MapScreen, type ScreenShell, type ShownFile } from '../src/mapscreen';
import { MapStores } from '../src/store/registry';
import { rootTitle } from '../src/store/rootname';
import { syncOriginal } from '../src/store/saves';
import { DeviceVersions } from '../src/obsidian/versions';
import { installDomHelpers } from '../src/planner/dom';
import { BrowserFiles, type DirLike } from './files';
import { setIcon } from './icons';
import { pressed } from './keys';
import { deviceMemory, type Memory } from './kv';
import { showMenu } from './menu';
import { lastReadable } from './versions';
import { WebVault, webLinks } from './vault';

declare const FORMA_WEB_VERSION: string | undefined;
export const WEB_VERSION: string = typeof FORMA_WEB_VERSION === 'undefined' ? 'dev' : FORMA_WEB_VERSION;

/** How often the open file's folder is looked at while the page is shown (ms). */
export const POLL_MS = 3000;

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

interface Remembered { handle: DirLike; id: string }

export interface WebAppOptions {
  /** Asks the person for a folder (the browser's picker). Tests give their own. */
  pick?: () => Promise<DirLike>;
  /** A phone: touch and a narrow page. Decided from the page when left out. */
  phone?: boolean;
  /** Where the folder and the open file are remembered. This device's IndexedDB when left out; a test gives its own. */
  memory?: Memory;
}

export class WebApp {
  private readonly doc: Document;
  private readonly phone: boolean;
  private readonly bar: HTMLElement;
  private readonly title: HTMLElement;
  private readonly list: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly screenEl: HTMLElement;
  private readonly aside: HTMLElement;
  private toast: HTMLElement | null = null;
  private toastTimer = 0;

  private dir: DirLike | null = null;
  private folderId = '';
  private files: BrowserFiles | null = null;
  private vault: WebVault | null = null;
  private stores: MapStores | null = null;
  private screen: MapScreen | null = null;
  private shown: ShownFile | null = null;
  /** The folder the file list shows. */
  private listing = '';
  /** Counts opens, so one that was overtaken by a later one (two quick taps) stops at its next step. */
  private openSeq = 0;
  private pollTimer = 0;
  private polling = false;
  private stopChanges: (() => void) | null = null;
  private readonly front = new Set<() => void>();
  private readonly restyle = new Set<() => void>();
  private readonly memory: Memory;

  constructor(private readonly root: HTMLElement, private readonly options: WebAppOptions = {}) {
    installDomHelpers();
    this.memory = options.memory ?? deviceMemory;
    this.doc = root.ownerDocument;
    const win = this.doc.defaultView ?? window;
    this.phone = options.phone ?? (win.matchMedia('(pointer: coarse)').matches && Math.min(win.innerWidth, win.innerHeight) < 800);
    root.classList.add('fw-app');
    root.classList.toggle('fw-phone', this.phone);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement = root): HTMLElementTagNameMap[K] => {
      const e = this.doc.createElement(tag);
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    this.bar = el('div', 'fw-bar fw-chrome');
    this.stage = el('div', 'fw-stage');
    this.aside = el('div', 'fw-aside fw-chrome', this.stage);
    this.list = el('div', 'fw-list', this.aside);
    this.screenEl = el('div', 'fw-screen', this.stage);
    this.title = this.buildBar();
    this.showEmpty('Open a folder with Forma files in it.');
    win.addEventListener('keydown', (e) => this.onKey(e), true);
    this.doc.addEventListener('visibilitychange', () => {
      if (this.doc.visibilityState === 'visible') { this.startPolling(); this.fireFront(); void this.poll(); } else { this.screen?.settle(); this.stopPolling(); }
    });
    // Chrome may freeze or end a page in the background (a phone switching apps): the words being typed are saved first (blind spot 16).
    win.addEventListener('pagehide', () => this.screen?.settle());
    win.addEventListener('focus', () => this.fireFront());
    win.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { for (const f of [...this.restyle]) f(); });
    void navigator.storage?.persist?.().catch(() => false); // keep the remembered folder when the phone is short of room (blind spot 10)
  }

  // ------------------------------------------------------------ the page

  private buildBar(): HTMLElement {
    const button = (label: string, icon: string, run: () => void, cls = ''): HTMLButtonElement => {
      const b = this.doc.createElement('button');
      b.className = `fw-btn ${cls}`.trim();
      b.type = 'button';
      const i = this.doc.createElement('span');
      i.className = 'fw-btn-icon';
      setIcon(i, icon);
      const t = this.doc.createElement('span');
      t.className = 'fw-btn-text';
      t.textContent = label;
      b.append(i, t);
      b.title = label;
      b.addEventListener('click', run);
      this.bar.appendChild(b);
      return b;
    };
    button('Files', 'folder-open', () => this.root.classList.toggle('fw-list-open'), 'fw-files-btn');
    const title = this.doc.createElement('div');
    title.className = 'fw-title';
    this.bar.appendChild(title);
    button('Open folder', 'folder-input', () => void this.chooseFolder(), 'fw-open-btn');
    const version = this.doc.createElement('div');
    version.className = 'fw-version';
    version.textContent = `Trial ${WEB_VERSION}`;
    version.title = 'Forma on the web is a trial. It reads and writes the folder you gave it, on this device only; nothing is sent anywhere.';
    this.bar.appendChild(version);
    return title;
  }

  private showEmpty(message: string): void {
    this.screenEl.replaceChildren();
    this.screenEl.classList.remove('fw-has-map');
    const p = this.doc.createElement('div');
    p.className = 'fw-empty';
    p.textContent = message;
    this.screenEl.appendChild(p);
  }

  /** A short message at the bottom (the screen's notices). */
  notice(message: string, ms = 4000): void {
    this.toast ??= (() => { const t = this.doc.createElement('div'); t.className = 'fw-toast'; t.setAttribute('role', 'status'); this.root.appendChild(t); return t; })();
    this.toast.textContent = message;
    this.toast.classList.add('is-shown');
    const win = this.doc.defaultView ?? window;
    win.clearTimeout(this.toastTimer);
    this.toastTimer = win.setTimeout(() => this.toast?.classList.remove('is-shown'), ms);
  }

  // ------------------------------------------------------------ starting, and the folder

  /** Opens the folder and file this device remembers, if the browser still lets the page use it. */
  async start(): Promise<void> {
    const saved = await this.memory.get<Remembered>('folder');
    if (!saved) return;
    const h = saved.handle as DirLike & { queryPermission?(o: { mode: string }): Promise<string> };
    const state = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt') : 'granted';
    if (state === 'granted') {
      await this.useFolder(saved.handle, saved.id);
      const last = await this.memory.get<string>('last:' + saved.id);
      if (last && (await this.files?.stat(last))) await this.openFile(last);
      return;
    }
    // The browser asks again once per visit unless the page is installed: one button, which is a tap the browser accepts.
    this.showEmpty('');
    const b = this.doc.createElement('button');
    b.className = 'fw-btn fw-allow-btn';
    b.type = 'button';
    b.textContent = `Allow Forma to use the folder "${saved.handle.name}"`;
    b.addEventListener('click', () => {
      void (async () => {
        const granted = h.queryPermission ? await (h as unknown as { requestPermission(o: { mode: string }): Promise<string> }).requestPermission({ mode: 'readwrite' }).catch(() => 'denied') : 'granted';
        if (granted !== 'granted') { this.notice('The folder was not allowed.'); return; }
        await this.useFolder(saved.handle, saved.id);
        const last = await this.memory.get<string>('last:' + saved.id);
        if (last && (await this.files?.stat(last))) await this.openFile(last);
      })();
    });
    this.screenEl.firstElementChild?.appendChild(b);
  }

  /** The person picks a folder. */
  async chooseFolder(): Promise<void> {
    let dir: DirLike;
    try {
      const pick = this.options.pick ?? (() => (window as unknown as { showDirectoryPicker(o: { mode: string }): Promise<DirLike> }).showDirectoryPicker({ mode: 'readwrite' }));
      dir = await pick();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.notice(`Could not open a folder: ${(e as Error).message}`);
      return;
    }
    // The same folder picked again keeps its id (the versions this device kept and the view positions are filed under it).
    const saved = await this.memory.get<Remembered>('folder');
    const same = saved ? await (dir as DirLike & { isSameEntry?(o: unknown): Promise<boolean> }).isSameEntry?.(saved.handle).catch(() => false) : false;
    const id = same && saved ? saved.id : Math.random().toString(36).slice(2, 10);
    await this.memory.set('folder', { handle: dir, id } satisfies Remembered);
    await this.useFolder(dir, id);
  }

  private async useFolder(dir: DirLike, id: string): Promise<void> {
    this.closeScreen();
    this.stopChanges?.();
    this.dir = dir;
    this.folderId = id;
    // The vault and the files know each other: a write tells the vault (its list and picture addresses follow).
    let vault!: WebVault;
    const files = new BrowserFiles(dir, (p, b, m) => vault.written(p, b, m));
    vault = new WebVault(files);
    this.files = files;
    this.vault = vault;
    this.stores = new MapStores(files, (_path, message) => this.notice(`Forma: ${message}`, 10000), {
      versions: new DeviceVersions(`web-${id}`),
      rootTitle,
      follow: () => false, // the file name does not follow the central Node here (the plugin does that)
    });
    // What the vault sees change is told to the stores, as the plugin does with Obsidian's events (src/main.ts).
    this.stopChanges = vault.onChange((event, path) => {
      if (event === 'delete') this.stores?.deleted(path);
      else this.stores?.changedOutside(path);
    });
    this.shown = null;
    this.title.textContent = dir.name;
    this.listing = '';
    await this.renderList();
    this.root.classList.add('fw-list-open');
    this.showEmpty('Pick a space in the list, or make a new one.');
    this.startPolling();
  }

  // ------------------------------------------------------------ the file list

  private async renderList(): Promise<void> {
    const files = this.files;
    if (!files) return;
    const entries = (await files.entries(this.listing)).filter((e) => e.kind === 'directory' || MAP_EXTENSIONS.includes(e.name.slice(e.name.lastIndexOf('.') + 1).toLowerCase()));
    this.list.replaceChildren();
    const row = (label: string, icon: string, run: () => void, cls = ''): void => {
      const r = this.doc.createElement('button');
      r.type = 'button';
      r.className = `fw-row ${cls}`.trim();
      const i = this.doc.createElement('span');
      i.className = 'fw-row-icon';
      setIcon(i, icon);
      const t = this.doc.createElement('span');
      t.className = 'fw-row-text';
      t.textContent = label;
      r.append(i, t);
      r.addEventListener('click', run);
      this.list.appendChild(r);
    };
    row(NEW_SPACE_LABEL, 'plus', () => void this.newSpace(), 'fw-new');
    if (this.listing !== '') row('..', 'chevron-left', () => { this.listing = dirOf(this.listing); void this.renderList(); });
    for (const e of entries) {
      if (e.kind === 'directory') row(e.name, 'folder', () => { this.listing = e.path; void this.renderList(); }, 'fw-folder');
      else row(e.name, 'file-text', () => void this.openFile(e.path), `fw-file${this.shown?.path === e.path ? ' is-open' : ''}`);
    }
  }

  private async newSpace(): Promise<void> {
    const files = this.files;
    if (!files) return;
    const base = this.listing === '' ? '' : `${this.listing}/`;
    let path = `${base}Untitled.forma`;
    for (let i = 1; await files.exists(path); i++) path = `${base}Untitled ${i}.forma`;
    try { await files.writeBytes(path, newForma()); } catch (e) { this.notice(`Could not make the file: ${(e as Error).message}`); return; }
    await this.openFile(path);
  }

  // ------------------------------------------------------------ one file

  /** Shows the Forma file at [path] (and the place [anchor], the id of a note or Node, in it). */
  async openFile(path: string, anchor?: string): Promise<void> {
    const files = this.files, vault = this.vault, stores = this.stores;
    if (!files || !vault || !stores) return;
    if (this.shown?.path === path && !anchor) { this.root.classList.remove('fw-list-open'); return; }
    const seq = ++this.openSeq;
    // The file must read before the screen takes it (blind spot 2: Android may leave half a file).
    try {
      readMap(await files.readBytes(path));
    } catch (e) {
      if (seq === this.openSeq) this.showDamaged(path, e as Error);
      return;
    }
    const shown: ShownFile = { path, name: nameOf(path), extension: nameOf(path).slice(nameOf(path).lastIndexOf('.') + 1).toLowerCase() };
    await vault.refresh(dirOf(path)); // the small list: what is next to the file (blind spot 5)
    if (seq !== this.openSeq) return;
    this.screen?.unload();
    this.shown = shown;
    this.title.textContent = `${this.dir?.name ?? ''} / ${path}`;
    this.listing = dirOf(path);
    this.screenEl.classList.add('fw-has-map');
    if (!this.screen) this.makeScreen();
    await this.screen!.load(shown);
    if (seq !== this.openSeq) return; // another file was asked for while this one loaded: it is the one shown now
    if (anchor) this.screen!.lookAt(`#^${anchor}`);
    this.root.classList.remove('fw-list-open');
    void this.memory.set('last:' + this.folderId, path);
    await this.renderList();
    this.startPolling();
  }

  private makeScreen(): void {
    const vault = this.vault!, files = this.files!, stores = this.stores!;
    const phone = this.phone;
    const links = webLinks(vault, (path, anchor) => void this.openFile(path, anchor), (m) => this.notice(m));
    const shell: ScreenShell = {
      platform: { files, vault, links, notice: (m, ms) => this.notice(m, ms), icon: setIcon, isPhone: phone },
      file: () => this.shown,
      menu: (items, at, hidden) => { showMenu(this.doc, items, at, hidden); },
      liftBottom: '16px',
      onRestyle: (f) => { this.restyle.add(f); return () => { this.restyle.delete(f); }; },
      onFront: (f) => { this.front.add(f); return () => { this.front.delete(f); }; },
      memory: {
        get: (k) => window.localStorage.getItem(`forma-web:${this.folderId}:${k}`),
        set: (k, v) => { window.localStorage.setItem(`forma-web:${this.folderId}:${k}`, v); },
      },
    };
    const screen = new MapScreen(this.screenEl, shell, stores);
    this.screen = screen;
    screen.open();
  }

  private closeScreen(): void {
    if (this.screen) { this.screen.unload(); this.screen.close(); this.screen = null; }
    this.shown = null;
  }

  /** The file cannot be read: it is not opened; the person can bring back the version this device kept last. */
  private showDamaged(path: string, error: Error): void {
    this.screen?.unload();
    this.shown = null;
    this.closeScreen();
    this.screenEl.classList.remove('fw-has-map');
    this.screenEl.replaceChildren();
    const box = this.doc.createElement('div');
    box.className = 'fw-empty fw-damaged';
    const msg = this.doc.createElement('p');
    msg.textContent = `${nameOf(path)} cannot be read: ${error.message}. It was not opened, and nothing was changed.`;
    box.appendChild(msg);
    this.screenEl.appendChild(box);
    void lastReadable(`web-${this.folderId}`, path).then((v) => {
      if (!v) { const p = this.doc.createElement('p'); p.textContent = 'This device keeps no earlier version of it.'; box.appendChild(p); return; }
      const b = this.doc.createElement('button');
      b.type = 'button';
      b.className = 'fw-btn fw-restore-btn';
      b.textContent = `Restore the version from ${new Date(v.at).toLocaleString()}`;
      b.addEventListener('click', () => void this.restore(path, v.bytes));
      box.appendChild(b);
    });
  }

  /** Puts [bytes] back as the file at [path]; the damaged file is kept beside it first (a name Forma does not open). */
  private async restore(path: string, bytes: Uint8Array): Promise<void> {
    const files = this.files;
    if (!files) return;
    try {
      const damaged = await files.readBytes(path);
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      await files.writeBytes(`${path}.damaged-${stamp}`, damaged);
      await files.writeBytes(path, bytes);
    } catch (e) {
      this.notice(`Could not restore: ${(e as Error).message}`);
      return;
    }
    this.notice(`Restored ${nameOf(path)}. The damaged file is kept beside it.`);
    await this.openFile(path);
  }

  // ------------------------------------------------------------ looking for changes made elsewhere

  private startPolling(): void {
    const win = this.doc.defaultView ?? window;
    if (this.pollTimer || this.doc.visibilityState !== 'visible' || !this.files) return;
    this.pollTimer = win.setInterval(() => void this.poll(), POLL_MS);
  }

  private stopPolling(): void {
    (this.doc.defaultView ?? window).clearInterval(this.pollTimer);
    this.pollTimer = 0;
  }

  /**
   * Looks at the open file's folder: a file that changed, came (Syncthing's conflict copies too) or went is told to the stores,
   * which read, merge and trash as they do in the plugin. No change events for folders on Android, so this is a look.
   */
  async poll(): Promise<void> {
    if (this.polling || !this.vault || !this.shown) return;
    this.polling = true;
    try {
      await this.vault.refresh(dirOf(this.shown.path));
      // A conflict copy that was there before the file was opened: the store takes it in when it is opened (registry.ts); one
      // that is still not merged is told again here, so a copy that arrives while the map is open is not missed.
      for (const f of this.vault.list(MAP_EXTENSIONS)) if (syncOriginal(f.path) === this.shown.path) this.stores?.changedOutside(f.path);
    } catch { /* the folder was not readable this time: the next look */ } finally {
      this.polling = false;
    }
  }

  private fireFront(): void {
    for (const f of [...this.front]) f();
  }

  // ------------------------------------------------------------ keys

  /** The keys the map screen takes first (Ctrl+C on a Node, Ctrl+Enter, Tab in a note box ...). */
  private onKey(e: KeyboardEvent): void {
    const screen = this.screen;
    if (!screen || !this.shown) return;
    const target = e.target as Element | null;
    if (target?.closest?.('.fw-chrome')) return; // the bar and the list are not the map's
    for (const k of screen.keys) {
      if (!pressed(e, k)) continue;
      if (k.run(e) === false) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
  }
}
