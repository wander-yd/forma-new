// The web version (trial, docs/design/web-shell.md, W1), and the inside of Forma's own app (app/, docs/design/standalone-app.md,
// A1), which gives it other files and another way to pick a folder (web/places.ts): a page that opens one folder of .forma files, lists them, and shows
// one on the same map screen the Obsidian plugin uses (src/mapscreen.ts), saving through the same stores
// (src/store/). It gives the screen what Obsidian gives it: files (web/files.ts), the vault and links (web/vault.ts), a menu
// (web/menu.ts), icons (web/icons.ts), notices, the keys. No Obsidian, and nothing here is used by the plugin.
// The folder is remembered on this device (web/kv.ts). Without a change event for folders (Android has none), the shell looks
// at the open file's folder every few seconds while the page is shown, and when it comes back to the front.

import { MAP_EXTENSIONS, newForma, newFormaPage, readMap } from '../src/forma';
import { NEW_MIND_MAP_LABEL, NEW_SPACE_LABEL } from '../src/labels';
import { MapScreen } from '../src/mapscreen';
import { PdfPages } from '../src/attach/pdfpages';
import { webPdf } from './pdfjs';
import type { ScreenShell, ShownFile } from '../src/screen/shell';
import { MapStores } from '../src/store/registry';
import { provideDiagrams } from '../src/note/diagram';
import { scriptDiagrams } from './diagrams';
import { restAWhile, sharedVaultIndex } from '../src/vault/linkfiles';
import { rootTitle } from '../src/store/rootname';
import { LookMemory } from '../src/space/lookmemory';
import type { KeyValue } from '../src/space/viewmemory';
import { syncOriginal } from '../src/store/saves';
import { DeviceVersions } from '../src/obsidian/versions';
import { DeviceSizeStore, pageClock } from '../src/obsidian/devicesizes';
import { DeviceSizes } from '../src/store/devicesizes';
import { DrawnFrame } from '../src/obsidian/framegate';
import { installDomHelpers } from '../src/planner/dom';
import type { DirLike } from './files';
import { BrowserPlaces, type Place, type Places, type ShellFiles } from './places';
import { setIcon } from './icons';
import { pressed } from './keys';
import { isPhoneScreen, visibleHeight } from './device';
import { deviceMemory, type Memory } from './kv';
import { Layers } from './layers';
import { showMenu } from './menu';
import { Timings, type RunKind, type TimingStore } from './timing';
import { lastReadable } from './versions';
import { DeviceDrafts } from './drafts';
import { touches, WebVault, webLinks } from './vault';

declare const FORMA_WEB_VERSION: string | undefined;
export const WEB_VERSION: string = typeof FORMA_WEB_VERSION === 'undefined' ? 'dev' : FORMA_WEB_VERSION;


/** How often the open file's folder is looked at while the page is shown (ms). */
export const POLL_MS = 3000;

/** The timings are kept in this device's localStorage (a few lines of text); a browser without it keeps them for this visit only. */
function localStorageStore(win: Window): TimingStore {
  let kept: string | null = null;
  return {
    get: () => { try { return win.localStorage.getItem('forma-web-timings'); } catch { return kept; } },
    set: (v) => { kept = v; try { win.localStorage.setItem('forma-web-timings', v); } catch { /* kept for this visit */ } },
  };
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

export interface WebAppOptions {
  /** How the folder is had. The browser's own way when left out. */
  places?: Places;
  /** Asks the person for a folder (the browser's picker). Tests give their own. */
  pick?: () => Promise<DirLike>;
  /** A phone: touch and a narrow page. Decided from the page when left out. */
  phone?: boolean;
  /** Where the folder and the open file are remembered. This device's IndexedDB when left out; a test gives its own. */
  memory?: Memory;
  /** Where the timings are kept. This device's localStorage when left out. */
  timings?: TimingStore;
  /** What the word Trial in the bar says when the mouse rests on it. */
  about?: string;
  /** How long ago what the person started was started (ms). When left out: since the page began to load. */
  sinceStart?: () => Promise<number>;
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

  private place: Place | null = null;
  private folderId = '';
  private files: ShellFiles | null = null;
  private vault: WebVault | null = null;
  private stores: MapStores | null = null;
  private screen: MapScreen | null = null;
  /** The pages of PDFs as pictures, one for the folder (the same path in another folder is another PDF). */
  private pdfPages: PdfPages | null = null;
  private readonly pdfSource = webPdf(() => this.doc.baseURI);
  private shown: ShownFile | null = null;
  /** The folder the file list shows. */
  private listing = '';
  /** Counts opens, so one that was overtaken by a later one (two quick taps) stops at its next step. */
  private openSeq = 0;
  private pollTimer = 0;
  private polling = false;
  /** What was told to have changed since the last look ('all': too much to be named). */
  private changedPaths: string[] | 'all' = [];
  private listSeq = 0;
  private sizes: DeviceSizes | undefined;
  private stopChanges: (() => void) | null = null;
  private readonly front = new Set<() => void>();
  private readonly restyle = new Set<() => void>();
  private readonly memory: Memory;
  private readonly places: Places;
  /** The back gesture of a phone: what is open on top of the map closes first (web/layers.ts). */
  private readonly layers: Layers;
  readonly timings: Timings;
  private readonly scriptReady = performance.now();
  /** The open file is the one this device remembered, opened as the page started: its time is the "load" run. */
  private cold = false;
  private stopWatching: (() => void) | null = null;
  private timingPanel: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement, private readonly options: WebAppOptions = {}) {
    installDomHelpers();
    provideDiagrams(scriptDiagrams('diagrams.js', root.ownerDocument));
    this.memory = options.memory ?? deviceMemory;
    this.places = options.places ?? new BrowserPlaces(this.memory, options.pick);
    this.doc = root.ownerDocument;
    const win = this.doc.defaultView ?? window;
    this.phone = options.phone ?? isPhoneScreen(win.matchMedia('(pointer: coarse)').matches, win.innerWidth, win.innerHeight);
    this.layers = new Layers(win.history);
    win.addEventListener('popstate', () => this.layers.popped());
    this.timings = new Timings(options.timings ?? localStorageStore(win), 20);
    // The keyboard being up leaves less page (blind spot 9): the app is as high as what shows.
    const fit = (): void => { root.style.setProperty('--fw-vh', `${visibleHeight(win.visualViewport, win.innerHeight)}px`); };
    fit();
    win.visualViewport?.addEventListener('resize', fit);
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
      if (this.doc.visibilityState === 'visible') { this.startPolling(); this.fireFront(); void this.poll(); void this.timed('resume'); } else { this.screen?.settle(); this.stores?.flush(); this.stopPolling(); }
    });
    // Chrome may freeze or end a page in the background (a phone switching apps): the words being typed are saved first (blind spot 16).
    win.addEventListener('pagehide', () => { this.screen?.settle(); this.stores?.flush(); }); // and what waits for the next frame is written (Q2)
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
    button('Files', 'folder-open', () => this.setList(!this.root.classList.contains('fw-list-open')), 'fw-files-btn');
    const title = this.doc.createElement('div');
    title.className = 'fw-title';
    this.bar.appendChild(title);
    button('Open folder', 'folder-input', () => void this.chooseFolder(), 'fw-open-btn');
    button('Timing', 'timer', () => this.showTimings(), 'fw-timing-btn');
    const version = this.doc.createElement('div');
    version.className = 'fw-version';
    version.textContent = `Trial ${WEB_VERSION}`;
    version.title = this.options.about ?? 'Forma on the web is a trial. It reads and writes the folder you gave it, on this device only; nothing is sent anywhere.';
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
    const t0 = performance.now();
    const saved = await this.places.saved();
    if (!saved) return;
    const { place, allow } = saved;
    const last = async (): Promise<string | null> => {
      const path = await this.memory.get<string>('last:' + place.id);
      return path && (await this.files?.stat(path).catch(() => null)) ? path : null;
    };
    if (!allow) {
      await this.useFolder(place);
      this.timings.add('folder', performance.now() - t0, `${this.listed} names listed`);
      const path = await last();
      if (path) { this.cold = true; await this.openFile(path); this.cold = false; }
      return;
    }
    // The browser asks again once per visit unless the page is installed: one button, which is a tap the browser accepts.
    this.showEmpty('');
    const b = this.doc.createElement('button');
    b.className = 'fw-btn fw-allow-btn';
    b.type = 'button';
    b.textContent = `Allow Forma to use the folder "${place.name}"`;
    b.addEventListener('click', () => {
      void (async () => {
        if (!(await allow())) { this.notice('The folder was not allowed.'); return; }
        await this.useFolder(place);
        const path = await last();
        if (path) await this.openFile(path);
      })();
    });
    this.screenEl.firstElementChild?.appendChild(b);
  }

  /** The person picks a folder. */
  async chooseFolder(): Promise<void> {
    let place: Place | null;
    try {
      place = await this.places.pick();
    } catch (e) {
      this.notice(`Could not open a folder: ${(e as Error).message}`);
      return;
    }
    if (place) await this.useFolder(place);
  }

  private async useFolder(place: Place): Promise<void> {
    const { id } = place;
    await this.settled(); // (what was changed in the folder left behind is written there first)
    this.closeScreen();
    this.stopChanges?.();
    this.stopWatching?.();
    this.stopWatching = null;
    this.place = place;
    this.folderId = id;
    // The vault and the files know each other: a write tells the vault (its list and picture addresses follow).
    let vault!: WebVault;
    const files = place.files((p, b, m) => vault.written(p, b, m));
    vault = new WebVault(files);
    this.files = files;
    this.vault = vault;
    this.pdfPages?.close();
    this.pdfPages = new PdfPages({ source: this.pdfSource, read: (path) => files.readBytes(path), phone: this.phone });
    this.sizes = new DeviceSizes(new DeviceSizeStore(`web-${id}`), pageClock);
    this.stores = new MapStores(files, (_path, message) => this.notice(`Forma: ${message}`, 10000), {
      versions: new DeviceVersions(`web-${id}`),
      drafts: new DeviceDrafts(id), // an edit whose write the page did not live to finish is kept here
      rootTitle,
      follow: () => false, // the file name does not follow the central Node here (the plugin does that)
      frame: new DrawnFrame(), // a save is compressed and written after the edit was drawn (Q2)
      wait: (ms) => new Promise((done) => { window.setTimeout(done, ms); }),
    });
    // What the vault sees change is told to the stores, as the plugin does with Obsidian's events (src/main.ts).
    this.stopChanges = vault.onChange((event, path) => {
      if (event === 'delete') { this.stores?.deleted(path); new LookMemory(this.kept).deleted(path); }
      else this.stores?.changedOutside(path);
    });
    this.shown = null;
    this.title.textContent = place.name;
    this.listing = '';
    await this.renderList();
    this.setList(true);
    this.showEmpty('Pick a space in the list, or make a new one.');
    this.startPolling();
  }

  // ------------------------------------------------------------ the file list

  /** How many names the file list read last (for the timing panel). */
  private listed = 0;

  /** Shows or hides the file list. On a phone the list covers the map, and with a map open Back closes it (a layer). */
  private setList(open: boolean): void {
    this.root.classList.toggle('fw-list-open', open);
    if (!this.phone) return;
    if (open && this.shown) this.layers.open('list', () => this.root.classList.remove('fw-list-open'));
    else if (!open) this.layers.closed('list');
  }

  private async renderList(): Promise<void> {
    const files = this.files;
    if (!files) return;
    const seq = ++this.listSeq;
    // (A folder that cannot be read is shown empty, with the way up, not with what the one before had.)
    const all = await files.names(this.listing).catch((e: Error) => {
      if (seq === this.listSeq) this.notice(`Could not look in the folder: ${e.message}`);
      return [];
    });
    if (seq !== this.listSeq) return; // asked for again meanwhile: another folder, or a newer look
    this.listed = all.length;
    const entries = all.filter((e) => e.kind === 'directory' || MAP_EXTENSIONS.includes(e.name.slice(e.name.lastIndexOf('.') + 1).toLowerCase()));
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
    row(NEW_MIND_MAP_LABEL, 'git-fork', () => void this.newSpace(true), 'fw-new fw-new-map');
    if (this.listing !== '') row('..', 'chevron-left', () => { this.listing = dirOf(this.listing); void this.renderList(); });
    for (const e of entries) {
      if (e.kind === 'directory') row(e.name, 'folder', () => { this.listing = e.path; void this.renderList(); }, 'fw-folder');
      else row(e.name, 'file-text', () => void this.openFile(e.path), `fw-file${this.shown?.path === e.path ? ' is-open' : ''}`);
    }
  }

  /** A new Forma space in the folder shown: a page (docs/design/page-space.md), or with [centre] a mind map with a central Node. */
  private async newSpace(centre = false): Promise<void> {
    const files = this.files;
    if (!files) return;
    const base = this.listing === '' ? '' : `${this.listing}/`;
    let path = `${base}Untitled.forma`;
    for (let i = 1; await files.exists(path); i++) path = `${base}Untitled ${i}.forma`;
    try { await files.writeBytes(path, centre ? newForma() : newFormaPage()); } catch (e) { this.notice(`Could not make the file: ${(e as Error).message}`); return; }
    await this.openFile(path);
  }

  // ------------------------------------------------------------ one file

  /** Shows the Forma file at [path] (and the place [anchor], the id of a note or Node, in it). */
  async openFile(path: string, anchor?: string): Promise<void> {
    const files = this.files, vault = this.vault, stores = this.stores;
    if (!files || !vault || !stores) return;
    if (this.shown?.path === path && !anchor) { this.setList(false); return; }
    const seq = ++this.openSeq;
    const t0 = performance.now();
    const cold = this.cold;
    // The file must read before the screen takes it (blind spot 2: Android may leave half a file).
    try {
      readMap(await files.readBytes(path));
    } catch (e) {
      if (seq === this.openSeq) this.showDamaged(path, e as Error);
      return;
    }
    const shown: ShownFile = { path, name: nameOf(path), extension: nameOf(path).slice(nameOf(path).lastIndexOf('.') + 1).toLowerCase() };
    await vault.refresh(dirOf(path)).catch(() => {}); // the small list: what is next to the file (blind spot 5)
    if (seq !== this.openSeq) return;
    this.screen?.unload();
    if (this.screen && !this.screen.pageOpen) this.layers.closed('page'); // a note page of the file left behind is gone with it
    this.shown = shown;
    this.title.textContent = `${this.place?.name ?? ''} / ${path}`;
    this.listing = dirOf(path);
    this.screenEl.classList.add('fw-has-map');
    if (!this.screen) this.makeScreen();
    await this.screen!.load(shown);
    if (seq !== this.openSeq) return; // another file was asked for while this one loaded: it is the one shown now
    // The keys are the map's from here (Ctrl+F, the arrows), as in an Obsidian tab that was just opened: not the list's line that was
    // pressed. (A line of the page list keeps the focus: it has keys of its own.)
    const on = this.doc.activeElement;
    if (!this.phone && (!on || on === this.doc.body || this.aside.contains(on))) this.screenEl.focus({ preventScroll: true });
    if (anchor) this.screen!.lookAt(`#^${anchor}`);
    this.setList(false);
    void this.memory.set('last:' + this.folderId, path);
    await this.renderList();
    this.startPolling();
    this.watchOpenFolder(dirOf(path));
    const drawn = await this.painted(), since = cold && drawn ? await (this.options.sinceStart?.().catch(() => null) ?? null) : null;
    if (drawn) this.timings.add(cold ? 'load' : 'open', cold ? since ?? performance.now() : performance.now() - t0, cold ? `script ready at ${Math.round(this.scriptReady)} ms, ${path}` : path);
  }

  /** Resolves true when the page has drawn two frames (what is on the screen is what was asked for); false when it is in the background (no frames come). */
  private painted(): Promise<boolean> {
    const win = this.doc.defaultView ?? window;
    return new Promise((ok) => {
      const give = win.setTimeout(() => ok(false), 1500);
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => { win.clearTimeout(give); ok(this.doc.visibilityState === 'visible'); }));
    });
  }

  /** Times the way back to the front: from now until the map has drawn again. */
  private async timed(kind: RunKind): Promise<void> {
    const t0 = performance.now();
    if (this.shown && (await this.painted())) this.timings.add(kind, performance.now() - t0);
  }

  /** Where the system tells of changes in a folder (a computer), it is looked at when it does, besides the look every few seconds. */
  private watchOpenFolder(folder: string): void {
    this.stopWatching?.();
    this.stopWatching = null;
    const place = this.place, seq = this.openSeq;
    if (!place) return;
    void place.watch(folder, (paths) => void this.poll(paths)).then((stop) => {
      if (this.place === place && this.openSeq === seq) this.stopWatching = stop; else stop?.(); // (another file was opened meanwhile)
    }, () => {});
  }

  // ------------------------------------------------------------ the timing panel

  /** The panel with the numbers of this trial as text to copy (docs/design/web-shell.md section 4). */
  showTimings(): void {
    this.timingPanel?.remove();
    const win = this.doc.defaultView ?? window;
    const panel = this.doc.createElement('div');
    panel.className = 'fw-timing fw-chrome';
    const pre = this.doc.createElement('pre');
    const device = `${navigator.userAgent}; ${win.innerWidth}x${win.innerHeight}; ${this.phone ? 'phone' : 'computer'}; ${win.matchMedia('(display-mode: standalone)').matches ? 'installed' : 'in the browser'}`;
    const show = (): void => { pre.textContent = this.timings.text(WEB_VERSION, device); };
    show();
    const stop = this.timings.onChange(show); // a run that comes while the panel is open shows at once
    const row = this.doc.createElement('div');
    row.className = 'fw-timing-row';
    const btn = (label: string, run: () => void): void => {
      const b = this.doc.createElement('button');
      b.type = 'button';
      b.className = 'fw-btn';
      b.textContent = label;
      b.addEventListener('click', run);
      row.appendChild(b);
    };
    btn('Copy', () => { void navigator.clipboard?.writeText(pre.textContent ?? '').then(() => this.notice('Copied.'), () => this.notice('Could not copy: select the text and copy it.')); });
    btn('Clear', () => { this.timings.clear(); });
    btn('Close', () => { stop(); panel.remove(); this.timingPanel = null; });
    panel.append(pre, row);
    this.root.appendChild(panel);
    this.timingPanel = panel;
  }

  /** What this device keeps for the open folder (where each file was seen, its Display options). */
  private readonly kept: KeyValue = {
    get: (k) => window.localStorage.getItem(`forma-web:${this.folderId}:${k}`),
    set: (k, v) => { window.localStorage.setItem(`forma-web:${this.folderId}:${k}`, v); },
  };

  private makeScreen(): void {
    const vault = this.vault!, files = this.files!, stores = this.stores!;
    const phone = this.phone;
    const links = webLinks(vault, (path, anchor) => void this.openFile(path, anchor), (m) => this.notice(m));
    const shell: ScreenShell = {
      index: sharedVaultIndex(vault, files, vault, restAWhile),
      platform: { files, vault, links, notice: (m, ms) => this.notice(m, ms), icon: setIcon, isPhone: phone },
      sizes: this.sizes,
      file: () => this.shown,
      menu: (items, at, hidden) => { showMenu(this.doc, items, at, hidden); },
      liftBottom: '16px',
      onRestyle: (f) => { this.restyle.add(f); return () => { this.restyle.delete(f); }; },
      onFront: (f) => { this.front.add(f); return () => { this.front.delete(f); }; },
      pageChanged: (open, over) => { if (this.phone) { if (open) this.layers.open(over ?? 'page', () => this.screen?.closePage()); else this.layers.closed(over ?? 'page'); } },
      memory: this.kept,
      sheets: true,
      pdfs: { pages: this.pdfPages!, only: !phone, read: () => {} }, // (on a phone Back would leave the page, not the reader: a PDF there is read from its page; what was read is told to other plugins: there are none here)
    };
    const screen = new MapScreen(this.screenEl, shell, stores);
    this.screen = screen;
    screen.open();
  }

  private closeScreen(): void {
    if (this.screen) { this.screen.unload(); this.screen.close(); this.screen = null; }
    this.shown = null;
    this.layers.closed('flow');
    this.layers.closed('page');
    this.layers.closed('list');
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
   * [paths]: what the system says changed, in any folder ('all': too much to name).
   */
  async poll(paths: string[] | 'all' = []): Promise<void> {
    this.changedPaths = paths === 'all' || this.changedPaths === 'all' ? 'all' : [...this.changedPaths, ...paths];
    if (this.polling || !this.vault || !this.shown) return;
    this.polling = true;
    try {
      const here = dirOf(this.shown.path);
      let failed: unknown = null;
      await this.vault.refresh(here).catch((e: unknown) => { failed = e; });
      // The others that were told of: a note or picture the space shows from there. (One nobody has asked for is left alone.)
      const changed = this.changedPaths;
      this.changedPaths = [];
      for (const f of this.vault.touched(changed)) {
        if (f !== here) await this.vault.refresh(f).catch(() => { if (this.changedPaths !== 'all') this.changedPaths = [...this.changedPaths, f]; }); // (looked at again next time)
      }
      if (changed === 'all' || changed.some((p) => touches(p, this.listing))) await this.renderList();
      if (failed) return; // not readable this time: the next look
      // A conflict copy that was there before the file was opened: the store takes it in when it is opened (registry.ts); one
      // that is still not merged is told again here, so a copy that arrives while the map is open is not missed.
      for (const f of this.vault.list(MAP_EXTENSIONS)) if (syncOriginal(f.path) === this.shown.path) this.stores?.changedOutside(f.path);
    } catch { /* the folder was not readable this time: the next look */ } finally {
      this.polling = false;
    }
  }

  /** The window is about to close: resolves when the words being typed and every save asked for are in the files (or could not be written: they are kept on this device). */
  async settled(): Promise<void> {
    this.screen?.settle();
    await this.stores?.settled();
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
