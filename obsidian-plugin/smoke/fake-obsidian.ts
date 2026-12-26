// A stand-in for the 'obsidian' module, so the real map view (src/view.ts) runs in a plain web page for
// smoke/map.mjs. Only what the map view touches is here. Menus are recorded, not drawn: the test reads what a
// menu offers and picks an item by title, as a person would. `?mobile` in the page URL makes it a phone.

import * as pele from 'pele';

export type Modifier = 'Mod' | 'Ctrl' | 'Meta' | 'Shift' | 'Alt';

export const Platform = {
  get isMobile(): boolean { return location.search.includes('mobile'); },
  /** The phone parts on WebKit stand for an iPhone (Chromium's own name has AppleWebKit in it too). */
  get isIosApp(): boolean { return this.isMobile && !/Chrom/.test(navigator.userAgent); },
};

export function setIcon(el: HTMLElement, name: string): void {
  el.dataset.icon = name;
}

export const notices: string[] = [];
/** The buttons of the notices shown (an Undo on a notice, LV4c), newest last. */
export const noticeButtons: HTMLButtonElement[] = [];
export class Notice {
  constructor(message: string | DocumentFragment) {
    notices.push(typeof message === 'string' ? message : message.textContent ?? '');
    if (typeof message !== 'string') noticeButtons.push(...Array.from(message.querySelectorAll('button')));
  }
  hide(): void {}
}

/** Every search box (SuggestModal) opened, oldest first; the open one is last until it closes. */
export const modals: SuggestModal<unknown>[] = [];
export abstract class SuggestModal<T> {
  inputEl = document.createElement('input');
  isOpen = false;
  placeholder = '';
  constructor(public app: unknown) {}
  setPlaceholder(p: string): void { this.placeholder = p; }
  open(): void { this.isOpen = true; modals.push(this as SuggestModal<unknown>); }
  close(): void { this.isOpen = false; }
  abstract getSuggestions(query: string): T[];
  abstract renderSuggestion(value: T, el: HTMLElement): void;
  abstract onChooseSuggestion(item: T, evt: MouseEvent | KeyboardEvent): void;
}

/** A dialog: its contentEl sits in the page while it is open. The last one opened is [openModals]' last. */
export const openModals: Modal[] = [];
export class Modal {
  containerEl = document.createElement('div');
  modalEl = this.containerEl.appendChild(document.createElement('div'));
  contentEl: HTMLElement;
  constructor(public app: unknown) {
    this.containerEl.className = 'modal-container';
    // On top of the map, as Obsidian's modal container is.
    this.modalEl.style.cssText = 'position:fixed;left:0;right:0;top:40px;z-index:1000;background:#fff;padding:8px';
    this.contentEl = this.modalEl.appendChild(document.createElement('div'));
  }
  open(): void { document.body.appendChild(this.containerEl); openModals.push(this); this.onOpen(); }
  close(): void { this.onClose(); this.containerEl.remove(); openModals.splice(openModals.indexOf(this), 1); }
  onOpen(): void {}
  onClose(): void {}
}

/** What the "Delete file?" question answers in the smoke page, and the files it was asked for. */
export const deleteAnswer = { yes: true };
export const deletePrompts: string[] = [];

export interface ShownMenu { menu: Menu; at: { x: number; y: number } }
/** Every menu shown, oldest first; the open one is last until it hides. */
export const menus: ShownMenu[] = [];

export class MenuItem {
  title = '';
  icon = '';
  checked = false;
  disabled = false;
  submenu: Menu | null = null;
  /** The row's element, as Obsidian's MenuItem has (a key hint is written into it). */
  dom: HTMLElement = document.createElement('div');
  click: (() => unknown) | null = null;
  setTitle(t: string): this { this.title = t; return this; }
  setIcon(i: string): this { this.icon = i; return this; }
  setSection(_s: string): this { return this; }
  setChecked(c: boolean): this { this.checked = c; return this; }
  setDisabled(d: boolean): this { this.disabled = d; return this; }
  onClick(f: () => unknown): this { this.click = f; return this; }
  setSubmenu(): Menu { this.submenu = new Menu(); return this.submenu; }
}

export class Menu {
  /** Items in order; null is a separator. */
  items: (MenuItem | null)[] = [];
  open = false;
  private hides: (() => void)[] = [];
  addItem(f: (i: MenuItem) => unknown): this { const i = new MenuItem(); f(i); this.items.push(i); return this; }
  addSeparator(): this { this.items.push(null); return this; }
  onHide(f: () => void): void { this.hides.push(f); }
  showAtPosition(at: { x: number; y: number }): void { this.show(at); }
  showAtMouseEvent(e: MouseEvent): void { this.show({ x: e.clientX, y: e.clientY }); }
  hide(): void {
    if (!this.open) return;
    this.open = false;
    for (const f of this.hides) f();
  }
  private show(at: { x: number; y: number }): void {
    for (const m of menus) m.menu.hide(); // one menu at a time, like Obsidian
    this.open = true;
    menus.push({ menu: this, at });
  }
}

/** Keys registered on a view's scope; the harness presses them (Obsidian's keymap is not here). */
export class Scope {
  keys: { mods: Modifier[]; key: string; run: (e: KeyboardEvent) => boolean | void }[] = [];
  constructor(public parent?: Scope) {}
  register(mods: Modifier[] | null, key: string | null, run: (e: KeyboardEvent) => boolean | void): unknown {
    const handler = { mods: mods!, key: key!, run };
    this.keys.push(handler);
    return handler;
  }
  unregister(handler: unknown): void { this.keys = this.keys.filter((k) => k !== handler); }
}

/** A row of a settings page: as much of Obsidian's `Setting` as "Keys in Forma" uses. */
export class Setting {
  settingEl: HTMLElement;
  private info: HTMLElement;
  private control: HTMLElement;
  constructor(el: HTMLElement) {
    const add = (to: HTMLElement, cls: string): HTMLElement => { const d = to.appendChild(document.createElement('div')); d.className = cls; return d; };
    this.settingEl = add(el, 'setting-item');
    this.info = add(this.settingEl, 'setting-item-info');
    add(this.info, 'setting-item-name');
    add(this.info, 'setting-item-description');
    this.control = add(this.settingEl, 'setting-item-control');
  }
  setName(t: string): this { this.info.children[0].textContent = t; return this; }
  setDesc(t: string): this { this.info.children[1].textContent = t; return this; }
  setHeading(): this { this.settingEl.classList.add('setting-item-heading'); return this; }
  private button(cls: string, cb: (b: unknown) => void): this {
    const buttonEl = this.control.appendChild(document.createElement('button'));
    buttonEl.className = cls;
    const b = {
      buttonEl,
      setButtonText: (t: string) => { buttonEl.textContent = t; return b; },
      setIcon: (name: string) => { buttonEl.dataset.icon = name; buttonEl.textContent = name; return b; },
      setTooltip: (t: string) => { buttonEl.setAttribute('aria-label', t); return b; },
      onClick: (f: () => void) => { buttonEl.addEventListener('click', f); return b; },
      setCta: () => b,
    };
    cb(b);
    return this;
  }
  addText(cb: (t: never) => void): this {
    const inputEl = this.control.appendChild(document.createElement('input'));
    inputEl.type = 'text';
    const t = {
      inputEl,
      setPlaceholder: (p: string) => { inputEl.placeholder = p; return t; },
      setValue: (v: string) => { inputEl.value = v; return t; },
      onChange: (f: (v: string) => void) => { inputEl.addEventListener('input', () => f(inputEl.value)); return t; },
    };
    (cb as (t: unknown) => void)(t);
    return this;
  }
  addToggle(cb: (t: never) => void): this {
    const toggleEl = this.control.appendChild(document.createElement('input'));
    toggleEl.type = 'checkbox';
    const t = {
      toggleEl,
      setValue: (on: boolean) => { toggleEl.checked = on; return t; },
      setTooltip: (words: string) => { toggleEl.setAttribute('aria-label', words); return t; },
      onChange: (f: (on: boolean) => void) => { toggleEl.addEventListener('change', () => f(toggleEl.checked)); return t; },
    };
    (cb as (t: unknown) => void)(t);
    return this;
  }
  addButton(cb: (b: never) => void): this { return this.button('mod-button', cb as (b: unknown) => void); }
  addExtraButton(cb: (b: never) => void): this { return this.button('clickable-icon', cb as (b: unknown) => void); }
}

export class TFile {
  /** The vault the files are in (one per page): a file's size is its bytes there. */
  static vault: { files: Map<string, Uint8Array>; mtimes: Map<string, number> } | null = null;
  constructor(public path: string) {}
  get stat(): { size: number; mtime: number } {
    return { size: TFile.vault?.files.get(this.path)?.length ?? 0, mtime: TFile.vault?.mtimes.get(this.path) ?? 0 };
  }
  get name(): string { return this.path.split('/').pop()!; }
  get basename(): string { return this.name.replace(/\.[^.]+$/, ''); }
  get extension(): string { return this.name.split('.').pop()!; }
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', pdf: 'application/pdf' };

/** Files kept in memory. */
export class Vault {
  /** When each file last changed (ms, always later than the last one): a file put or written again has a new time. */
  mtimes = new Map<string, number>();
  files: Map<string, Uint8Array> = (() => {
    const mtimes = this.mtimes;
    let n = 0;
    return new (class extends Map<string, Uint8Array> {
      set(k: string, v: Uint8Array): this { n = Math.max(n + 1, Date.now()); mtimes.set(k, n); return super.set(k, v); }
    })();
  })();
  /** The top folder and the folders by path: only their files (children), as TFile. */
  getRoot(): { children: TFile[] } { return this.getFolderByPath('')!; }
  getFolderByPath(folder: string): { children: TFile[] } | null {
    const inIt = [...this.files.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder);
    return { children: inIt.map((p) => new TFile(p)) };
  }
  async trash(f: TFile): Promise<void> { this.files.delete(f.path); this.emit('delete', f); }
  getFiles(): TFile[] { return [...this.files.keys()].map((p) => new TFile(p)); }
  /** Folders that hold no file (a test makes them); the others come from the files' paths. */
  emptyFolders = new Set<string>();
  getAllFolders(): { path: string }[] {
    const out = new Set<string>(this.emptyFolders);
    for (const p of this.files.keys()) for (let d = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''; d !== ''; d = d.includes('/') ? d.slice(0, d.lastIndexOf('/')) : '') out.add(d);
    return [...out].map((path) => ({ path }));
  }
  writes = 0;
  constructor() { TFile.vault = this; }
  private handlers: { name: string; f: (...a: unknown[]) => void }[] = [];
  on(name: string, f: (...a: never[]) => void): unknown { this.handlers.push({ name, f: f as (...a: unknown[]) => void }); return {}; }
  /** Tells whoever listens (the map view) that a file came, went or was renamed, as Obsidian does. */
  emit(name: string, ...a: unknown[]): void { for (const h of this.handlers) if (h.name === name) h.f(...a); }
  /**
   * A address the page can load [f] from: its bytes as a blob. The same file at the same time of change gets the same address, as
   * Obsidian's (`app://…/path?mtime`) does: the draw check (I1) compares a drawn picture with one drawn again.
   */
  getResourcePath(f: TFile): string {
    const key = `${f.path}|${this.mtimes.get(f.path)}`;
    let url = this.resourceUrls.get(key);
    if (!url) {
      const bytes = this.files.get(f.path)!;
      url = URL.createObjectURL(new Blob([bytes.slice()], { type: MIME[f.extension.toLowerCase()] ?? 'application/octet-stream' }));
      this.resourceUrls.set(key, url);
    }
    return url;
  }
  private readonly resourceUrls = new Map<string, string>();
  getAbstractFileByPath(p: string): TFile | null { return this.getFileByPath(p); }
  adapter = {
    exists: async (p: string) => this.files.has(p) || [...this.files.keys()].some((k) => k.startsWith(`${p}/`)),
    list: async (folder: string) => ({ files: [...this.files.keys()].filter((k) => k.slice(0, Math.max(0, k.lastIndexOf('/'))) === folder), folders: [] }),
    stat: async (p: string) => { const b = this.files.get(p); return b ? { type: 'file', size: b.length, ctime: 0, mtime: 0 } : null; },
    read: async (p: string) => {
      const b = this.files.get(p);
      if (!b) throw new Error(`ENOENT: no such file or directory, open '${p}'`);
      return new TextDecoder().decode(b);
    },
    write: async (p: string, d: string) => { this.files.set(p, new TextEncoder().encode(d)); },
    mkdir: async () => {},
    /** Where the file is on the computer (a desktop's file system adapter). */
    getFullPath: (p: string) => `/vault/${p}`,
  };
  getFileByPath(p: string): TFile | null { return this.files.has(p) ? new TFile(p) : null; }
  async readBinary(f: TFile): Promise<ArrayBuffer> { const b = this.files.get(f.path)!; return b.slice().buffer; }
  async modifyBinary(f: TFile, d: ArrayBuffer): Promise<void> { this.writes++; this.files.set(f.path, new Uint8Array(d)); }
  /** Text changed in one go, from what the file has now (Vault.process): the .md files that note boxes show are written so. */
  async process(f: TFile, change: (now: string) => string): Promise<string> {
    const next = change(new TextDecoder().decode(this.files.get(f.path)!));
    this.writes++;
    this.files.set(f.path, new TextEncoder().encode(next));
    this.emit('modify', new TFile(f.path));
    return next;
  }
  async createBinary(p: string, d: ArrayBuffer): Promise<void> { this.writes++; this.files.set(p, new Uint8Array(d)); this.emit('create', new TFile(p)); }
}

export class WorkspaceLeaf {
  /** Opens a file in this tab (the harness decides what that does). */
  openFile: (file: TFile, state?: { eState?: unknown }) => Promise<void> = async () => {};
  /** How many times a tab's header was asked to read its name again (all the views of the page share this one leaf). */
  headerUpdates = 0;
  updateHeader(): void { this.headerUpdates++; }
  app: { vault: Vault; scope: Scope; metadataCache: unknown; fileManager: unknown };
  constructor() {
    const vault = new Vault();
    this.app = {
      vault,
      scope: new Scope(),
      // Obsidian's link index: a link means the file beside the one it is written in, else the first of that name (or path) in the vault.
      metadataCache: {
        getFirstLinkpathDest: (link: string, source = ''): TFile | null => {
          const beside = source.slice(0, source.lastIndexOf('/') + 1) + link;
          if (vault.files.has(beside)) return new TFile(beside);
          for (const p of vault.files.keys()) if (p === link || p.endsWith(`/${link}`) || p === `${link}.md`) return new TFile(p);
          return null;
        },
        on: () => ({}),
        /** Which files each note links to. */
        get resolvedLinks(): Record<string, Record<string, number>> {
          const out: Record<string, Record<string, number>> = {};
          for (const [p, b] of vault.files) {
            if (!p.endsWith('.md')) continue;
            const to: Record<string, number> = (out[p] = {});
            for (const m of new TextDecoder().decode(b).matchAll(/\[\[([^\]|#]+)/g)) for (const q of [m[1], `${m[1]}.md`]) if (vault.files.has(q)) to[q] = 1;
          }
          return out;
        },
        fileToLinktext: (f: TFile): string => f.basename,
      },
      // "Default location for new attachments": a folder next to the map, with a free name.
      fileManager: {
        // Obsidian's own rename: the file moves, and the vault says so (the plugin passes that on to the map's store).
        renameFile: async (f: TFile, to: string): Promise<void> => {
          if (vault.files.has(to)) throw new Error('Destination file already exists!');
          const old = f.path;
          vault.files.set(to, vault.files.get(old)!);
          vault.files.delete(old);
          f.path = to; // (Obsidian keeps the one file object and changes its path)
          vault.emit('rename', f, old);
        },
        trashFile: (f: TFile): Promise<void> => vault.trash(f),
        // Obsidian's "Delete file?" question: answered as the test says (deleteAnswer), the file trashed on yes.
        promptForDeletion: async (f: TFile): Promise<boolean> => {
          deletePrompts.push(f.path);
          if (!deleteAnswer.yes) return false;
          await vault.trash(f);
          return true;
        },
        getAvailablePathForAttachment: async (name: string): Promise<string> => {
          const dot = name.lastIndexOf('.');
          let path = `Attachments/${name}`;
          for (let i = 1; vault.files.has(path); i++) path = `Attachments/${dot > 0 ? `${name.slice(0, dot)} ${i}${name.slice(dot)}` : `${name} ${i}`}`;
          return path;
        },
      },
    };
  }
}

export class FileView {
  app: WorkspaceLeaf['app'];
  containerEl: HTMLElement;
  contentEl: HTMLElement;
  file: TFile | null = null;
  scope: Scope | null = null;
  private cleanups: (() => unknown)[] = [];
  constructor(public leaf: WorkspaceLeaf) {
    this.app = leaf.app;
    this.containerEl = document.createElement('div');
    this.contentEl = this.containerEl.appendChild(document.createElement('div'));
  }
  /** Obsidian's: what a tab keeps of itself in the layout (the file); a view adds its own keys. */
  getState(): Record<string, unknown> { return { file: this.file?.path }; }
  async setState(_state: unknown, _result: unknown): Promise<void> {}
  onPaneMenu(menu: Menu, _source: string): void { menu.addItem((i) => i.setTitle('Close').setIcon('x')); }
  registerDomEvent(el: EventTarget, type: string, f: (e: never) => unknown, opts?: AddEventListenerOptions): void {
    el.addEventListener(type, f as EventListener, opts);
    this.cleanups.push(() => el.removeEventListener(type, f as EventListener, opts));
  }
  register(f: () => unknown): void { this.cleanups.push(f); }
  registerEvent(_ref: unknown): void { /* events are the harness's own; nothing to undo */ }
  /** Not in Obsidian's API: the harness closes the view with it. */
  closeForTest(): void { for (const f of this.cleanups.splice(0)) f(); }
}
/** A view that is not a file's (the outline); the harness does not open one. */
export class ItemView extends FileView {}
export const requireApiVersion = (_v: string): boolean => true;

export const apiVersion = '1.15.0';
/** As Obsidian 1.15: Mermaid is drawn by Pele, on window.pele once this resolves. */
export async function loadMermaid(): Promise<void> { (window as unknown as { pele?: unknown }).pele = pele; }

/** The web as the tests see it: a page's title by its address; while [hold] is on, answers wait for release(). */
export const web = { /** what stands at an address, as it is */ texts: {} as Record<string, { status: number; text: string }>, titles: {} as Record<string, string>, asked: [] as string[], hold: false, waiting: [] as (() => void)[] };
export async function requestUrl(p: { url: string; method: string }): Promise<{ status: number; headers: Record<string, string>; arrayBuffer: ArrayBuffer }> {
  web.asked.push(`${p.method} ${p.url}`);
  if (web.hold) await new Promise<void>((ok) => web.waiting.push(ok));
  const whole = web.texts[p.url];
  if (whole) return { status: whole.status, headers: {}, arrayBuffer: new TextEncoder().encode(whole.text).buffer as ArrayBuffer };
  const title = web.titles[p.url];
  return { status: title === undefined ? 404 : 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, arrayBuffer: new TextEncoder().encode(`<title>${title ?? ''}</title>`).buffer as ArrayBuffer };
}
