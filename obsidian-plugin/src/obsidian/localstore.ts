// What this device keeps for a vault and no file holds (where each file was last seen, its Display options): Obsidian's
// own per-vault storage when it has one (two vaults with a file of the same path must not share), else the page's.

import type { App } from 'obsidian';
import type { KeyValue } from '../space/viewmemory';

export function localStore(app: App): KeyValue {
  const own = app as { loadLocalStorage?: (key: string) => unknown; saveLocalStorage?: (key: string, data: unknown) => void };
  return {
    get: (k) => { const v = own.loadLocalStorage ? own.loadLocalStorage(k) : window.localStorage.getItem(k); return typeof v === 'string' ? v : null; },
    set: (k, v) => { if (own.saveLocalStorage) own.saveLocalStorage(k, v); else window.localStorage.setItem(k, v); },
  };
}
