// Quick capture in Obsidian: the ribbon icon, the command and obsidian://forma-capture open the capture panel
// for the master map (Settings → Quick capture; asked for the first time). The text goes in through the map's
// view when the map is open (one undo step there), or into the map's one shared document when it is not
// (src/store/registry.ts), which saves the file. A notice says
// where it went, with Undo and Open. An hour typed in words goes into the Daywheel (src/planner/typedhour.ts).

import { Notice, SuggestModal, TFile } from 'obsidian';
import type { App } from 'obsidian';
import { MAP_EXTENSIONS } from '../forma';
import { BranchItem } from '../branchpick';
import { Captured, type MapCapture, type Timed, captureToFile, readBranches, readDoorBranches, titleNow, undoCapture, undoTime } from '../capture';
import type { ScreenShell } from '../screen/shell';
import { dayOf } from '../core/days';
import type { When } from '../when';
import { type Split, planNow } from '../planner/clock';
import type { SharedDays } from '../planner/shareddays';
import { type HourSaid, putTypedHour, slotOf } from '../planner/typedhour';
import { hourName } from '../planner/hourput';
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
  /** The one copy of the days every Daywheel shows: a typed hour is written through it. */
  days: SharedDays;
  stores: MapStores;
  saveCaptureMap(path: string): Promise<void>;
  /** Looks for the master map when its file is not there any more (moved outside Obsidian). */
  findCaptureMap(): Promise<void>;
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

/** A notice of [text] with [buttons]; a press hides it. [ms]: how long it stays (0: until pressed). */
function buttonNotice({ text, buttons, ms }: { text: string; buttons: { label: string; run(): void }[]; ms: number }): void {
  const frag = document.createDocumentFragment();
  frag.appendChild(document.createElement('span')).textContent = text;
  let n: Notice | null = null;
  for (const { label, run } of buttons) {
    const b = frag.appendChild(document.createElement('button'));
    b.textContent = label;
    b.style.marginLeft = '8px';
    b.addEventListener('click', (e) => { e.stopPropagation(); n?.hide(); run(); });
  }
  n = new Notice(frag, ms);
}

/** What a capture just saved: where it went, and how to take it back or go to it. */
export interface Saved {
  file: string;
  capture: MapCapture;
  /** "Life › Health". */
  where: string;
  /** The Node's title now; null: it is gone. */
  titleNow(): Promise<string | null>;
  undo(): Promise<boolean>;
  open(): void;
}

/**
 * Says where the capture went, with Undo and Open ("Added to Life › Health"); with an hour typed, puts it into that hour
 * of the Daywheel first (TD2). Not for a Node that could take no day: it kept the words.
 */
export async function captureSaved(s: Saved, time: Timed | undefined, days: SharedDays, start: number, today: string): Promise<void> {
  if (time?.hour && s.capture.dated && 'start' in time.when) {
    const named = (title: string): string => hourName({ id: s.capture.id, title });
    const nameNow = async (): Promise<string | null> => { const title = await s.titleNow(); return title === null ? null : named(title); };
    const node = { file: s.file, id: s.capture.id, name: named(s.capture.title), nameNow, added: `Added to ${s.where}`, undone: 'Capture undone', undo: s.undo, open: s.open };
    const say = (said: HourSaid): void => buttonNotice(said);
    return putTypedHour(days, node, { day: time.when.start, slot: slotOf(time.hour.hour, start), today }, say);
  }
  const undo = (): void => void s.undo().then((ok) => { new Notice(ok ? 'Capture undone' : 'The map changed since: nothing undone'); });
  buttonNotice({ text: `Added to ${s.where}`, buttons: [{ label: 'Undo', run: undo }, { label: 'Open', run: s.open }], ms: 6000 });
}

/**
 * The Daywheel for a time typed in a title or card (TD3, ScreenShell.hours): its "today" and clock, and the hour put into
 * it, with a notice whose Undo takes the Node's time and the hour back together.
 */
export function typedHours(app: App, stores: MapStores, days: SharedDays, split: () => Split): NonNullable<ScreenShell['hours']> {
  const now = () => planNow(split(), new Date());
  const start = (): number => (split() === 'sunnight' ? 6 : 0);
  const today = (): string => dayOf(now().day);
  return {
    moment: () => ({ today: today(), clock: { now: now().hour, start: start() } }),
    put: (file, written) => {
      if (!written.hour || !('start' in written.when)) return;
      const named = (title: string): string => hourName({ id: written.id, title });
      const node = {
        file, id: written.id, name: named(written.title),
        nameNow: async (): Promise<string | null> => { const title = await titleNow(stores, file, written.id); return title === null ? null : named(title); },
        added: `“${named(written.title)}”`, undone: 'Time taken back',
        undo: () => undoTime(stores, file, written),
        open: () => void openAt(app, file, written.id),
      };
      void putTypedHour(days, node, { day: written.when.start, slot: slotOf(written.hour.hour, start()), today: today() }, buttonNotice)
        .catch((e) => { new Notice(`Forma: the Daywheel was not written: ${(e as Error).message}`); });
    },
  };
}

/** Opens the capture panel for the master map, asking for the map first if none is set. [text] fills it in, [when] its time. */
export async function quickCapture(app: App, host: CaptureHost, text = '', when?: When): Promise<void> {
  if (host.captureMap && !app.vault.getFileByPath(host.captureMap)) await host.findCaptureMap();
  const path = host.captureMap;
  if (!path || !app.vault.getFileByPath(path)) {
    if (mapFiles(app).length === 0) { new Notice('Forma: make a mind map first; quick capture puts things there.'); return; }
    new MapPicker(app, (f) => void host.saveCaptureMap(f.path).then(() => quickCapture(app, host, text, when))).open();
    return;
  }
  const files = new ObsidianFiles(app.vault);
  // "Today" is the Daywheel's: with ☀ / ☾ it starts at 06:00.
  const now = () => planNow(host.plannerSplit, new Date());
  const start = (): number => (host.plannerSplit === 'sunnight' ? 6 : 0);
  const today = (): string => dayOf(now().day);
  const said = (s: Omit<Saved, 'titleNow'>, time: Timed | undefined): Promise<void> => captureSaved({ ...s, titleNow: () => titleNow(host.stores, s.file, s.capture.id) }, time, host.days, start(), today());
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
    const time = timed && { ...timed, typed: stripOwnFile(timed.typed, target) };
    const view = openView(app, target);
    if (branch?.file && view?.branchItems() && !view.branchItems()?.some((i) => i.id === branch.id)) {
      new Notice(`Forma: ${branch.path} is not in ${target} any more. Pick the branch again.`);
      return false;
    }
    const r = view?.captureHere(t, branch?.id ?? null, tags, priority, time);
    if (view && r) {
      if (branch) rememberBranch(path, branch.id);
      await said({ file: target, capture: r.capture, where: branch?.file ? branch.path : r.path, undo: async () => view.uncaptureHere(r.capture), open: () => void openAt(app, target, r.capture.id) }, time);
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
    await said({ file: target, capture: done.capture, where: branch?.file ? branch.path : done.path, undo: () => undoCapture(host.stores, target, done), open: () => void openAt(app, target, done.id) }, time);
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
    existing: { master: path, entries: () => index.searchEntries(), open: (file, id) => void openAt(app, file, id) },
    items, recent: recentBranches(path), onSave: save, initial: text, key: path, ...(when ? { when } : {}),
    today,
    clock: () => ({ now: now().hour, start: start() }),
    pictures, notice: say, pastePictures: (fs) => linesFor(svc, incomingFiles(fs, new Date()), path, say),
  });
  panel.open();
  // The branches of the files behind the master map's doors come a moment later (they are read from the vault), not before the panel.
  void readDoorBranches(host.stores, path, index).then((all) => {
    if (all.some((i) => i.file)) panel.setItems(all);
  }, () => undefined);
}
