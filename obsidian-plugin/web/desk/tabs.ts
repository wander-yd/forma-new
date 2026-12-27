// The tabs of the app's window (docs/design/standalone-app.md, step A2), as Obsidian's tabs behave: a file picked in the
// list opens in the tab in front, a middle click or New tab opens another; closing the one in front shows the one that
// takes its place. A file that is in a tab already is shown there (two tabs of one file would be two places to type in).
// What is kept of them is kept on this device, per folder. No page here: web/desk/tabbar.ts draws them.

import { movedPath } from '../../src/store/saves';

/** What a tab shows and remembers. */
export interface Tab {
  /** Its own, for this visit only. */
  readonly id: number;
  /** The file in it; null: an empty tab. */
  path: string | null;
  /** The name the person gave it ('' = the file's). */
  name: string;
  /** The Node whose branch it shows alone (null: all). */
  focus: string | null;
}

/** As kept on the device. */
export interface KeptTabs {
  tabs: { path: string; name?: string; focus?: string }[];
  front: number;
}

export class Tabs {
  private next = 1;
  private readonly list: Tab[] = [];
  private frontId = 0;

  constructor() {
    this.frontId = this.make(null, 0).id;
  }

  get all(): readonly Tab[] { return this.list; }
  get front(): Tab { return this.list.find((t) => t.id === this.frontId)!; }

  private make(path: string | null, at: number): Tab {
    const tab: Tab = { id: this.next++, path, name: '', focus: null };
    this.list.splice(at, 0, tab);
    return tab;
  }

  byId(id: number): Tab | null { return this.list.find((t) => t.id === id) ?? null; }
  of(path: string): Tab | null { return this.list.find((t) => t.path === path) ?? null; }

  /** The tab [id] comes to the front. */
  show(id: number): void {
    if (this.byId(id)) this.frontId = id;
  }

  /**
   * Gives the tab that is to show [path] and brings it to the front: the one that has it, else the one in front ([how]
   * 'here': its file gives way) or a new one after it ('new'; an empty tab in front is used).
   */
  open(path: string, how: 'here' | 'new'): Tab {
    let tab = this.of(path);
    if (!tab) {
      const front = this.front;
      tab = how === 'here' || front.path === null ? front : this.make(null, this.list.indexOf(front) + 1);
      if (tab.path !== path) { tab.path = path; tab.name = ''; tab.focus = null; }
    }
    this.frontId = tab.id;
    return tab;
  }

  /** A new empty tab, after all the others, in front. An empty one that is there is used. */
  add(): Tab {
    const tab = this.list.find((t) => t.path === null) ?? this.make(null, this.list.length);
    this.frontId = tab.id;
    return tab;
  }

  /** Closes the tab [id]. The last one gives way to an empty tab. */
  close(id: number): void {
    const at = this.list.findIndex((t) => t.id === id);
    if (at < 0) return;
    this.list.splice(at, 1);
    if (this.list.length === 0) this.frontId = this.make(null, 0).id;
    else if (this.frontId === id) this.frontId = this.list[Math.min(at, this.list.length - 1)].id;
  }

  /** Ctrl+Tab and back: the tab [by] places on, round the ends. */
  turn(by: 1 | -1): void {
    const at = this.list.indexOf(this.front);
    this.frontId = this.list[(at + by + this.list.length) % this.list.length].id;
  }

  /** Ctrl+1 … Ctrl+8: that tab; Ctrl+9: the last one. */
  nth(n: number): void {
    const tab = n >= 9 ? this.list[this.list.length - 1] : this.list[n - 1];
    if (tab) this.frontId = tab.id;
  }

  /** The file or folder [from] is [to] now: its tabs go on with it. Whether any did. */
  moved(from: string, to: string): boolean {
    let any = false;
    for (const tab of [...this.list]) {
      const now = tab.path === null ? null : movedPath(tab.path, from, to);
      if (now === null || now === tab.path) continue;
      tab.path = now;
      any = true;
    }
    return any;
  }

  kept(): KeptTabs {
    const full = this.list.filter((t) => t.path !== null);
    return {
      tabs: full.map((t) => ({ path: t.path!, ...(t.name ? { name: t.name } : {}), ...(t.focus ? { focus: t.focus } : {}) })),
      front: Math.max(0, full.indexOf(this.front)),
    };
  }

  /** The tabs of last time. [there]: is the file still in the folder? What is not is left out. */
  static from(kept: unknown, there: (path: string) => boolean): Tabs {
    const tabs = new Tabs();
    const v = kept as Partial<KeptTabs> | null;
    if (!v || !Array.isArray(v.tabs)) return tabs;
    let front: Tab | null = null;
    v.tabs.forEach((k, i) => {
      if (!k || typeof k.path !== 'string' || !there(k.path) || tabs.of(k.path)) return;
      const tab = tabs.make(k.path, tabs.list.length);
      tab.name = typeof k.name === 'string' ? k.name : '';
      tab.focus = typeof k.focus === 'string' ? k.focus : null;
      if (i === v.front) front = tab;
    });
    if (tabs.list.length > 1) tabs.list.shift(); // (the empty one it was made with)
    tabs.frontId = ((front as Tab | null) ?? tabs.list[0]).id;
    return tabs;
  }
}

/**
 * The tabs of last time (Tabs.from). A file that the folder read did not list ([listed]) is asked for by name ([exists])
 * before its tab goes: the read can have failed, or stopped at its limit, and what is kept is written over at once.
 */
export async function restoreTabs(kept: unknown, listed: (path: string) => boolean, exists: (path: string) => Promise<boolean>): Promise<Tabs> {
  const tabs = (kept as Partial<KeptTabs> | null)?.tabs;
  const found = new Set<string>();
  for (const k of Array.isArray(tabs) ? tabs : []) {
    if (typeof k?.path === 'string' && !listed(k.path) && (await exists(k.path).catch(() => true))) found.add(k.path);
  }
  return Tabs.from(kept, (path) => listed(path) || found.has(path));
}
