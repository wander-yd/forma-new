// Quick capture in Obsidian: the ribbon icon, the command and obsidian://forma-capture open the capture panel
// for the master map (Settings → Quick capture; asked for the first time). The text goes in through the map's
// view when the map is open (one undo step there), or into the map's one shared document when it is not
// (src/store/registry.ts), which saves the file. A notice says
// where it went, with Undo and Open.

import { Notice, SuggestModal, TFile } from 'obsidian';
import type { App } from 'obsidian';
import { MAP_EXTENSIONS } from '../forma';
import { BranchItem } from '../branchpick';
import { Captured, type Timed, captureToFile, readBranches, readDoorBranches, undoCapture } from '../capture';
import { dayOf } from '../core/days';
import { type Split, planNow } from '../planner/clock';
import { captureLinks, restAWhile, sharedVaultIndex } from '../vault/linkfiles';
import { stripOwnFile } from '../note/wikilink';
import { ObsidianFiles } from './files';
import type { MapStores } from '../store/registry';
import { saverFor } from '../vault/attachhost';
import { VaultPictures } from '../vault/pictures';
import { obsidianLinks, obsidianVault } from './vault';
import { plainDialogs } from '../ui/dialogs';
import { askLargeFiles } from '../ui/largefiles';
import { vaultNames } from '../tags';
import type { Priority } from '../board/priority';
import { incomingFiles, linesFor } from '../attach/lines';
import type { AttachServices } from '../attach/lines';
import { CapturePanel } from './capturepanel';
import { recentBranches, rememberBranch } from '../mapview/branchpicker';
import { VIEW_TYPE, XmindView } from '../view';
import { viewsOf } from '../core/leaves';

/** What quick capture needs from the plugin: the master map's path, and saving it; the open maps' documents. */
export interface CaptureHost {
  captureMap: string;
  /** The Daywheel's split: with ☀ / ☾ its day, and so "today" in the text, starts at 06:00. */
  plannerSplit: Split;
  stores: MapStores;
  saveCaptureMap(path: string): Promise<void>;
}

/** Every map file in the vault, for the master map picker. */
export function mapFiles(app: App): TFile[] {
  return app.vault.getFiles().filter((f) => MAP_EXTENSIONS.includes(f.extension)).sort((a, b) => a.path.localeCompare(b.path));
}

class MapPicker extends SuggestModal<TFile> {
  constructor(app: App, private onPick: (f: TFile) => void) {
    super(app);
    this.setPlaceholder('Pick your master map: quick capture puts things there');
  }
  getSuggestions(q: string): TFile[] {
    const s = q.toLowerCase();
    return mapFiles(this.app).filter((f) => f.path.toLowerCase().includes(s));
  }
  renderSuggestion(f: TFile, el: HTMLElement): void { el.textContent = f.path; }
  onChooseSuggestion(f: TFile): void { this.onPick(f); }
}

/** The open view showing map [path], if any. */
function openView(app: App, path: string): XmindView | null {
  return viewsOf(app.workspace.getLeavesOfType(VIEW_TYPE), XmindView).find((v) => v.file?.path === path) ?? null;
}

/** Opens map [path] in a tab and shows topic [id] (once the map has loaded). */
export async function openAt(app: App, path: string, id: string): Promise<void> {
  const file = app.vault.getFileByPath(path);
  if (!file) return;
  let v = openView(app, path);
  if (!v) {
    await app.workspace.getLeaf('tab').openFile(file);
    v = openView(app, path);
  } else {
    await app.workspace.revealLeaf(v.leaf);
  }
  // The file loads after the tab opens: try again briefly until the map is there.
  for (let i = 0; i < 20 && v && !v.showTopic(id); i++) await new Promise((r) => window.setTimeout(r, 100));
}

/** "Added to Life › Health" with Undo and Open buttons. */
function savedNotice(path: string, undo: () => Promise<boolean>, open: () => void): void {
  const frag = document.createDocumentFragment();
  frag.appendChild(document.createElement('span')).textContent = `Added to ${path}`;
  let n: Notice | null = null;
  const add = (label: string, run: () => void): void => {
    const b = frag.appendChild(document.createElement('button'));
    b.textContent = label;
    b.style.marginLeft = '8px';
    b.addEventListener('click', (e) => { e.stopPropagation(); n?.hide(); run(); });
  };
  add('Undo', () => void undo().then((ok) => { new Notice(ok ? 'Capture undone' : 'The map changed since: nothing undone'); }));
  add('Open', open);
  n = new Notice(frag, 6000);
}

/** Opens the capture panel for the master map, asking for the map first if none is set. [text] fills it in. */
export async function quickCapture(app: App, host: CaptureHost, text = ''): Promise<void> {
  const path = host.captureMap;
  if (!path || !app.vault.getFileByPath(path)) {
    if (mapFiles(app).length === 0) { new Notice('Forma: make a mind map first; quick capture puts things there.'); return; }
    new MapPicker(app, (f) => void host.saveCaptureMap(f.path).then(() => quickCapture(app, host, text))).open();
    return;
  }
  const files = new ObsidianFiles(app.vault);
  let items: BranchItem[];
  try {
    items = openView(app, path)?.branchItems() ?? await readBranches(host.stores, path);
  } catch (e) {
    new Notice(`Forma: could not read ${path}: ${(e as Error).message}`);
    return;
  }
  // A branch behind a door lives in its own file (LV4e, docs/design/master-behind-doors.md §4.5): the text goes there, the notice says the path from the master map.
  const save = async (typed: string, branch: BranchItem | null, tags: string[], priority: Priority, timed?: Timed): Promise<boolean> => {
    const target = branch?.file ?? path;
    // A link picked from the "[[" list names its file; one into the file the text lands in does without (it survives a rename).
    const t = stripOwnFile(typed, target);
    const time = timed && { when: timed.when, typed: stripOwnFile(timed.typed, target) };
    const view = openView(app, target);
    if (branch?.file && view?.branchItems() && !view.branchItems()?.some((i) => i.id === branch.id)) {
      new Notice(`Forma: ${branch.path} is not in ${target} any more. Pick the branch again.`);
      return false;
    }
    const r = view?.captureHere(t, branch?.id ?? null, tags, priority, time);
    if (view && r) {
      if (branch) rememberBranch(path, branch.id);
      savedNotice(branch?.file ? branch.path : r.path, async () => view.uncaptureHere(r.capture), () => void openAt(app, target, r.capture.id));
      return true;
    }
    // The map is open but has not loaded yet, or is closed: write the file.
    if (view?.branchItems() !== null && view) return false;
    let c: Captured | null;
    try {
      c = await captureToFile(host.stores, target, t, branch?.id ?? null, !!branch?.file, tags, priority, time);
    } catch (e) {
      new Notice(`Forma: could not save to ${target}: ${(e as Error).message}`);
      return false;
    }
    if (!c) return false;
    if (branch) rememberBranch(path, branch.id);
    const done = c;
    savedNotice(branch?.file ? branch.path : done.path, () => undoCapture(host.stores, target, done), () => void openAt(app, target, done.id));
    return true;
  };
  // Pictures and files in the text (📷 🖼 📎, a pasted screenshot): saved in the attachment folder, next to the master map's own place.
  const vaultPlatform = { files, vault: obsidianVault(app), links: obsidianLinks(app, () => null) };
  const pictures = new VaultPictures(vaultPlatform, () => path);
  const say = (m: string): void => { new Notice(m); };
  const svc: AttachServices = {
    state: () => (path.endsWith('.xmind') ? 'xmind' : 'ok'),
    save: saverFor(vaultPlatform, pictures),
    askLarge: (fs) => askLargeFiles(plainDialogs(activeDocument), fs),
  };
  // The # list: the tags of every Forma file (the master map's first) and of the vault's notes.
  const index = sharedVaultIndex(app.vault, files, obsidianVault(app), restAWhile);
  const otherTags = (): Promise<string[]> => {
    const vault = vaultNames(vaultPlatform.links.tags());
    return index.searchEntries().then((all) => [...all.sort((a, b) => Number(b.path === path) - Number(a.path === path)).flatMap((f) => f.entries.flatMap((e) => e.tags)), ...vault], () => vault);
  };
  const panel = new CapturePanel(app, {
    otherTags, links: captureLinks(vaultPlatform, index, path),
    items, recent: recentBranches(path), onSave: save, initial: text, key: path,
    today: () => dayOf(planNow(host.plannerSplit, new Date()).day),
    pictures, notice: say, pastePictures: (fs) => linesFor(svc, incomingFiles(fs, new Date()), path, say),
  });
  panel.open();
  // The branches of the files behind the master map's doors come a moment later (they are read from the vault), not before the panel.
  void readDoorBranches(host.stores, path, index).then((all) => {
    if (all.some((i) => i.file)) panel.setItems(all);
  }, () => undefined);
}
