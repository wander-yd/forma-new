// Quick switch in Obsidian (docs/design/search.md): gathers what the box lists (the vault's Forma files, the places
// visited on this device, the Nodes of the open space as they are now and of the other files from the shared index)
// and goes to what is picked. Obsidian's own types only, no run-time import of it.

import type { App, TFile } from 'obsidian';
import type { XmindView } from '../view';
import { MAP_EXTENSIONS } from '../forma';
import type { FormaIndex } from '../note/linkindex';
import { openQuickSwitch } from '../ui/quickswitch';
import type { RecentPlaces } from '../search/recent';

/** [map]: the Forma tab that has the focus, if one does; [doc]: the window's document to open the box in. */
export function quickSwitch(app: App, doc: Document, recent: RecentPlaces, index: Pick<FormaIndex, 'searchEntries'>, map: XmindView | null): void {
  if (doc.querySelector('.forma-quick')) return; // the key pressed again: the box is there already
  const path = map?.file?.path ?? null;
  const open = path === null ? null : map!.quickHere();
  openQuickSwitch(doc, {
    now: {
      files: app.vault.getFiles().filter((f: TFile) => MAP_EXTENSIONS.includes(f.extension.toLowerCase())).map((f) => f.path),
      spaces: path !== null && open ? [{ path, entries: open.entries }] : [],
      recent: recent.list(),
      here: path === null ? null : { path, id: open?.selected ?? null },
    },
    // (the open file is left out: it was just taken as it is now)
    others: () => index.searchEntries(path !== null && open ? path : undefined),
    onGo: (to) => {
      // A place of the tab it was opened from: there, keeping the way back. Else its file opens in the current tab, as
      // Obsidian's quick switcher does, and shows the place as a link to it would.
      if (map && to.path === path && map.file?.path === path) {
        if (to.id !== undefined) map.goToPlace(to.id);
        return;
      }
      const file = app.vault.getFileByPath(to.path);
      if (file) void app.workspace.getLeaf(false).openFile(file, to.id === undefined ? undefined : { eState: { subpath: `#^${to.id}` } });
    },
  });
}
