// Obsidian's side of FormaPlatform (src/core/platform.ts). Obsidian's own functions (Notice, setIcon, Menu, ...) are
// handed in by the caller as `ObsidianApi`, so this file has no run time import of Obsidian, needs no entry in the
// OBSIDIAN_RUNTIME whitelist and can be tested with stand-ins. The caller (main.ts, later the map shell) fills it in.

import type { Files } from '../core/files';
import { hintText } from '../hinttext';
import type { Dialogs, FormaPlatform, IconFn, Links, MenuItem, MenuPoint, PageFetch, Settings, Vault } from '../core/platform';

/** A menu as Obsidian's Menu class builds it: the parts Forma uses. */
export interface ObsidianMenu {
  addItem(cb: (item: ObsidianMenuItem) => unknown): unknown;
  addSeparator(): unknown;
  showAtPosition(pos: MenuPoint): unknown;
}
export interface ObsidianMenuItem {
  setTitle(t: string): unknown;
  setIcon(i: string | null): unknown;
  setChecked(c: boolean): unknown;
  setDisabled(d: boolean): unknown;
  onClick(cb: () => void): unknown;
  setSubmenu?(): ObsidianMenu;
}

/** Obsidian's requestUrl: it is not held back by the browser's cross-site rule, on a computer and on a phone. */
type RequestUrl = (param: { url: string; method: string; throw: boolean }) => Promise<{ status: number; headers: Record<string, string>; arrayBuffer: ArrayBuffer }>;
export function obsidianFetch(requestUrl: RequestUrl): PageFetch {
  return async (url, method) => {
    const res = await requestUrl({ url, method, throw: false });
    const header = (name: string): string => Object.entries(res.headers).find(([k]) => k.toLowerCase() === name)?.[1] ?? '';
    return { status: res.status, type: header('content-type'), length: Number(header('content-length')) || 0, bytes: method === 'HEAD' ? new Uint8Array() : new Uint8Array(res.arrayBuffer) };
  };
}

/** What the Obsidian side supplies. Every field is something the plugin already has. */
export interface ObsidianApi {
  files: Files;
  Notice: new (message: string, ms?: number) => unknown;
  setIcon: IconFn;
  isMobile: boolean;
  newMenu(): ObsidianMenu;
  dialogs: Dialogs;
  links: Links;
  vault: Vault;
  settings: Settings;
}

/** Writes [hint] at the right of the row [o] when the Obsidian version gives the row's element (`dom`); else the row has none. */
function showHint(o: ObsidianMenuItem, hint: string): void {
  const dom = (o as { dom?: HTMLElement }).dom;
  if (!dom) return;
  const span = dom.ownerDocument.createElement('span');
  span.className = 'menu-item-hotkey fn-menu-key';
  span.textContent = hintText(hint);
  dom.appendChild(span);
}

/** Puts `items` into an Obsidian menu (sub menus when the Obsidian version has them, else flattened under the title). */
export function fillMenu(menu: ObsidianMenu, items: MenuItem[]): void {
  for (const it of items) {
    if (it.separator) { menu.addSeparator(); continue; }
    let flatten = false;
    menu.addItem((o) => {
      if (it.title !== undefined) o.setTitle(it.title);
      if (it.icon) o.setIcon(it.icon);
      if (it.checked !== undefined) o.setChecked(it.checked);
      if (it.hint) showHint(o, it.hint);
      if (it.items?.length && o.setSubmenu) { fillMenu(o.setSubmenu(), it.items); if (it.disabled) o.setDisabled(true); return; }
      if (it.items?.length) { flatten = true; o.setDisabled(true); return; } // no sub menus here: the title is a heading, children follow
      if (it.disabled) o.setDisabled(true);
      if (it.onClick) o.onClick(it.onClick);
    });
    if (flatten && it.items) fillMenu(menu, it.items);
  }
}

export function obsidianPlatform(api: ObsidianApi): FormaPlatform {
  return {
    files: api.files,
    notice: (message, ms) => { new api.Notice(message, ms); },
    icon: api.setIcon,
    isPhone: api.isMobile,
    menu: (items, at) => { const m = api.newMenu(); fillMenu(m, items); m.showAtPosition(at); },
    dialogs: api.dialogs,
    links: api.links,
    vault: api.vault,
    settings: api.settings,
  };
}
