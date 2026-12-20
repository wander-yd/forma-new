// Forma's items in Notebook Navigator's own menus (docs/design/page-tree.md, PT7). Navigator's menus do not fire Obsidian's
// `file-menu`, so the items Forma adds there (the new-space items on a folder) are not seen in it, and a .forma
// page could not be moved in the list from it. Navigator has a Menus API (version 1.2.0 and later): `registerFileMenu` and
// `registerFolderMenu`. This asks Navigator for its API now and then (it can be installed, turned on or turned off after
// Forma started), registers once per Navigator, lets go when it goes, and does nothing and says nothing where it is missing.
// No Obsidian at run time: Navigator's objects are described by what is used of them.

import { type PageFile, type TreeWrite, isListed } from '../pagetree';
import { placeActions } from '../pagelist';
import { NEW_MIND_MAP_LABEL, NEW_SPACE_LABEL } from '../labels';

/** A menu row of Navigator's (an Obsidian MenuItem). */
export interface NavItem {
  setTitle(title: string): unknown;
  setIcon(icon: string): unknown;
  setDisabled?(disabled: boolean): unknown;
  onClick(cb: () => void): unknown;
}
export interface NavFileContext {
  addItem(cb: (item: NavItem) => unknown): unknown;
  file: { path: string; extension: string };
  selection?: { mode: string };
}
export interface NavFolderContext {
  addItem(cb: (item: NavItem) => unknown): unknown;
  folder: { path: string };
}
/** The part of Navigator's public API (`app.plugins.plugins['notebook-navigator'].api`) that Forma uses. */
export interface NavigatorApi {
  getVersion?(): string;
  menus?: {
    registerFileMenu?(cb: (context: NavFileContext) => void): () => void;
    registerFolderMenu?(cb: (context: NavFolderContext) => void): () => void;
  };
}

export interface NavigatorDeps {
  /** Navigator's API now, undefined where it is not installed or not on. */
  api(): NavigatorApi | undefined;
  /** Every Forma file as the page list sees it (read now). */
  files(): Promise<PageFile[]>;
  /** Writes pages' places, all or none; false when it could not (it has said why). */
  write(writes: TreeWrite[]): Promise<boolean>;
  /** A new Forma space (a page) or, with [centre], a new mind map in this folder, opened. */
  newMap(folder: { path: string }, centre: boolean): void;
  notice(message: string): void;
}

/** "1.2.0" as [1, 2]; null when it is not a version. */
export function parseApiVersion(text: string): [number, number] | null {
  const m = /^(\d+)\.(\d+)/.exec(text.trim());
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Does this Navigator have the file and folder menu hooks (API 1.2.0)? A version it does not give is judged by the hooks. */
function usable(api: NavigatorApi): boolean {
  if (typeof api.menus?.registerFileMenu !== 'function' || typeof api.menus.registerFolderMenu !== 'function') return false;
  const text = typeof api.getVersion === 'function' ? api.getVersion() : '';
  const v = text ? parseApiVersion(text) : null;
  return v === null || v[0] > 1 || (v[0] === 1 && v[1] >= 2);
}

type Place = 'up' | 'down' | 'sub' | 'promote';
const PLACES: { which: Place; title: string; icon: string }[] = [
  { which: 'sub', title: 'Make Subpage', icon: 'chevrons-right' },
  { which: 'promote', title: 'Promote Subpage', icon: 'chevrons-left' },
  { which: 'up', title: 'Move Up', icon: 'arrow-up' },
  { which: 'down', title: 'Move Down', icon: 'arrow-down' },
];

/** Keeps Forma's items in whichever Navigator is there. Call `check()` whenever it might have come or gone; `stop()` on unload. */
export class NavigatorLink {
  private api: NavigatorApi | undefined;
  private drops: (() => void)[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly d: NavigatorDeps) {}

  check(): void {
    let api: NavigatorApi | undefined;
    try { api = this.d.api(); } catch { api = undefined; }
    if (api && api === this.api) return; // already registered with this one
    this.stop();
    if (!api) return;
    // Remembered only once it took them: a Navigator still starting up (no Menus API yet) is looked at again.
    try {
      if (!usable(api)) return;
      const menus = api.menus!;
      this.drops.push(menus.registerFileMenu!((c) => this.fileMenu(c)));
      this.drops.push(menus.registerFolderMenu!((c) => this.folderMenu(c)));
      this.api = api;
    } catch { this.stop(); } // a Navigator that does not take them: Forma goes on without
  }

  stop(): void {
    const drops = this.drops;
    this.drops = [];
    this.api = undefined;
    for (const drop of drops) { try { drop(); } catch { /* it is gone already */ } }
  }

  private folderMenu(c: NavFolderContext): void {
    try {
      const { folder } = c;
      c.addItem((i) => { i.setTitle(NEW_SPACE_LABEL); i.setIcon('file-plus'); i.onClick(() => this.d.newMap(folder, false)); });
      c.addItem((i) => { i.setTitle(NEW_MIND_MAP_LABEL); i.setIcon('git-fork'); i.onClick(() => this.d.newMap(folder, true)); });
    } catch { /* Navigator's menu changed under us: no items */ }
  }

  private fileMenu(c: NavFileContext): void {
    try {
      if (c.selection && c.selection.mode !== 'single') return;
      const path = c.file.path;
      if (!/\.forma$/i.test(path) || !isListed(path)) return;
      for (const p of PLACES) c.addItem((i) => { i.setTitle(p.title); i.setIcon(p.icon); i.onClick(() => void this.place(path, p.which)); });
    } catch { /* Navigator's menu changed under us: no items */ }
  }

  /** What the page list's menu does for this page, worked out when it is chosen (the files are read then, not when the menu opened). */
  private async place(path: string, which: Place): Promise<void> {
    // One at a time: a second click waits for the first one's write (both work from the files as they are then).
    const turn = this.queue.then(() => this.run(path, which));
    this.queue = turn.catch(() => undefined);
    await turn;
  }

  private async run(path: string, which: Place): Promise<void> {
    try {
      const writes = placeActions(await this.d.files(), path)[which];
      if (!writes) { this.d.notice('Forma: that cannot be done for this page here'); return; }
      await this.d.write(writes);
    } catch (e) {
      this.d.notice(`Forma: ${(e as Error).message}`);
    }
  }
}
