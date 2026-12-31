// Map view smoke test, page side: the real map view (src/view.ts) in a plain web page, with the 'obsidian'
// module swapped for smoke/fake-obsidian.ts (menus are recorded, files kept in memory) and an in-memory
// system clipboard. smoke/map.mjs drives it in Chromium through Playwright with real mouse and touch input.

import { bookShelf } from '../src/obsidian/booktab';
import { BookReader } from '../src/books/reader';
import { openBook } from '../src/books/epub';
import { parseSpot } from '../src/books/spot';
import { highlightNote, highlightsNote, quoteNote } from '../src/bookquote';
import { type Mark, ownMarksName, parseMarks } from '../src/books/marks';
import { BookMarks, OwnMarks } from '../src/books/ownmarks';
import { DOT, makeBook, page } from '../src/books/book.samples';
import { md5 } from '../src/books/md5';
import { sharedPicture } from '../src/share/pictures';
import type { PictureFrom } from '../src/share/copy';
import { ownerKeys, seal, unseal } from '../src/share/seal';
import { savesOf, setSaves } from '../src/store/saves';
import { LookMemory } from '../src/space/lookmemory';
import { localStore } from '../src/obsidian/localstore';
import { FileView, Menu, MenuItem, Scope, Setting, TFile, WorkspaceLeaf, Vault, deleteAnswer, deletePrompts, menus, noticeButtons, notices, openModals, requestUrl, web } from './fake-obsidian';
import { setLinkTitles } from '../src/linktitle';
import { setDoorsIntoPage } from '../src/door';
import type { Command, ViewHost } from '../src/viewhost';
import { XmindView } from '../src/view';
import { MapScreen } from '../src/mapscreen';
import type { ScreenShell } from '../src/screen/shell';
import { quickSwitch } from '../src/obsidian/quickswitch';
import { FormaKeys } from '../src/obsidian/keys';
import { drawKeySettings } from '../src/obsidian/keysettings';
import { ShareDesk } from '../src/sharing/desk';
import { CopyMaker } from '../src/sharing/make';
import { drawShareSettings } from '../src/sharing/settings';
import { calendarView, drawCalendarSettings } from '../src/calendar/settings';
import { CalendarSource } from '../src/calendar/source';
import { CalendarShelf, calendarAsk, calendarSecrets, newId } from '../src/obsidian/calendar';
import { formaCommands, type CommandHost } from '../src/commands';
import { newVaultIndex } from '../src/vault/linkfiles';
import { keyText } from '../src/formakeys';
import { restAWhile, sharedVaultIndex } from '../src/vault/linkfiles';
import { obsidianLinks, obsidianVault } from '../src/obsidian/vault';
import { RecentPlaces } from '../src/search/recent';
import { OutlinePanel } from '../src/outline/panel';
import { CapturePanel } from '../src/obsidian/capturepanel';
import { newForma, newFormaPage, readMap, writeMap } from '../src/forma';
import { TREE_KEY } from '../src/pagetree';
import { CHILD_LISTS, RawTopic, attached, childrenIn, detachedOf, findTopic } from '../src/xmind';
import { doorOf, setDoor } from '../src/door';
import { isNoteAt, noteOf, noteText, setNote, textToNote } from '../src/note';
import { incomingFiles, linesFor } from '../src/attach/lines';
import type { AttachServices } from '../src/attach/lines';
import { installDomHelpers } from '../src/planner/dom';
import { masterMapPath, setMasterMap } from '../src/sprint/master';
import { DaywheelTabLevels } from '../src/daywheeltab';
import { TasksTab } from '../src/taskstab';
import { DrawTry } from '../src/drawtry';
import { FilterStore } from '../src/tasks/filters';
import type { TextFiles } from '../src/core/files';
import { BRANCH_COLOURS } from '../src/core/colours';
import { fillMenu } from '../src/obsidian/platform';
import { plainDialogs as plainDialogs_ } from '../src/ui/dialogs';
import { Daywheels } from '../src/obsidian/daywheel';
import type { PlannerHost, PlannerPrefs } from '../src/planner/app';
import { EMPTY_TEMPLATE, emptyDay, type Hour } from '../src/planner/model';
import { serializeDay } from '../src/planner/store';
import { dayOf } from '../src/core/days';
import { SharedDays } from '../src/planner/shareddays';
import { captureSaved } from '../src/obsidian/capture';
import { type MapCapture, type Timed, titleNow } from '../src/capture';
import { isDaywheelBox } from '../src/planner/box';
import type { Viewport } from '../src/space/viewport';
import type { Boundaries } from '../src/space/boundaries';
import type { FreeFrames } from '../src/space/freeframes';
import { freeFrames, savedArea } from '../src/frame';
import { boundariesOf, roundsOf } from '../src/spans';
import { lineBounds, meets } from '../src/space/cull';
import { FOLD_DISTANCE } from '../src/fold';
import { MapStores } from '../src/store/registry';
import type { MapStore } from '../src/store/mapstore';
import { ObsidianFiles } from '../src/obsidian/files';
import { rootTitle } from '../src/store/rootname';
import { wrapLines } from '../src/wrap';
import { font } from '../src/space/font';
import { DrawnFrame } from '../src/obsidian/framegate';
import { FUSE_SMALL, fuse } from '../src/store/livesnap';
import { DeviceSizes, type SizeBacking, type SizeRecord } from '../src/store/devicesizes';
import type { Box } from '../src/layout';
import { captureLinks, type LinkFiles } from '../src/vault/linkfiles';
import { PdfPages } from '../src/attach/pdfpages';
import { PdfReads, type PdfRead, type PdfService } from '../src/attach/pdfreads';
import type { PdfJs } from '../src/core/platform';
import type { VaultPlatform } from '../src/core/platform';

/** The search box open now (the last dialog with a text field), typed with [query]: its field and its rows. */
function searchBox(query: string): { input: HTMLInputElement; rows: HTMLElement[] } | null {
  const d = plainDialogs().pop();
  const input = d?.querySelector('input');
  if (!d || !input) return null;
  input.value = query;
  input.dispatchEvent(new Event('input'));
  return { input, rows: [...(input.nextElementSibling?.children ?? [])] as HTMLElement[] };
}

/** The Daywheel tab with its levels (map.openLevelsTab). */
let tab: DaywheelTabLevels | null = null;
/** The Tasks tab (map.openTasksTab). */
let tasks: TasksTab | null = null;
let heldFiles: Set<string> | null = null;
let tabUndo: (() => void) | null = null;
const tabAsked: string[] = [];

/** The content elements of the plain-page dialogs (src/ui/dialog.ts) open now, oldest first. */
function plainDialogs(): HTMLElement[] { return [...document.querySelectorAll<HTMLElement>('.forma-dialog .modal-content')]; }
/** The newest dialog's content element: a plain one, or else a fake Obsidian window's (the quick capture panel). */
function lastDialog(): HTMLElement { return plainDialogs().pop() ?? openModals[openModals.length - 1].contentEl; }

installDomHelpers();

// ---- the system clipboard ----
let clip = '';
/** HTML beside the text (a copy from OneNote, Word or a web page, or a note copied in Forma). */
let clipHtml = '';
/** A picture on the system clipboard (a screenshot): text and a picture are not both set. */
let clipImage: { type: string; bytes: Uint8Array } | null = null;
/** Files on the system clipboard, as a file manager or Snipping Tool copies them: only a paste event shows them (the async API does not). */
let clipFiles: { name: string; type: string; bytes: Uint8Array }[] = [];
/** The picture Forma wrote beside the text of a copy (a copied picture Node): it goes with the text, as in a real clipboard item. */
let writtenImage: { type: string; bytes: Uint8Array } | null = null;
let lastCapture: (() => boolean) | null = null;
Object.defineProperty(navigator, 'clipboard', {
  value: {
    readText: async () => clip,
    writeText: async (t: string) => { clip = t; clipHtml = ''; clipFiles = []; writtenImage = null; },
    // The async clipboard API: one item, either the picture or the text.
    read: async () => {
      if (clipImage) { const i = clipImage; const h = clipHtml; if (h) return [{ types: ['text/html', i.type], getType: async (t: string) => (t === 'text/html' ? new Blob([h], { type: t }) : new Blob([i.bytes.slice()], { type: i.type })) }]; return [{ types: [i.type], getType: async () => new Blob([i.bytes.slice()], { type: i.type }) }]; }
      if (!clip && !clipHtml) return [];
      const types = [...(clip ? ['text/plain'] : []), ...(clipHtml ? ['text/html'] : []), ...(writtenImage ? [writtenImage.type] : [])];
      return [{ types, getType: async (t: string) => (writtenImage && t === writtenImage.type ? new Blob([writtenImage.bytes.slice()], { type: t }) : new Blob([t === 'text/html' ? clipHtml : clip], { type: t })) }];
    },
    write: async (items: ClipboardItem[]) => {
      // Like a real clipboard: nothing changes when a part of the item cannot be made.
      const item = items[0];
      const text = item.types.includes('text/plain') ? await (await item.getType('text/plain')).text() : '';
      const html = item.types.includes('text/html') ? await (await item.getType('text/html')).text() : '';
      const image = item.types.find((t) => t.startsWith('image/'));
      const picture = image ? { type: image, bytes: new Uint8Array(await (await item.getType(image)).arrayBuffer()) } : null;
      clip = text;
      clipHtml = html;
      writtenImage = picture;
      clipImage = null; clipFiles = [];
    },
  },
});

// ---- links a note opens (window.open is recorded, not followed) ----
const opened: string[] = [];
const vaultLinks: string[] = [];
let counted = 0;
let timed: { render: number[]; move: number[] } = { render: [], move: [] };
window.open = ((url?: string | URL) => { opened.push(String(url)); return null; }) as typeof window.open;

// ---- the map: Central with A (A1, A2) and B attached, and a floating note ----
function startMap(): Uint8Array {
  const doc = readMap(newForma());
  const root = doc.sheets[0].rootTopic;
  root.title = 'Central';
  root.id = 'root';
  const note = textToNote('Shopping\n- eggs\n- milk');
  note.id = 'note';
  note.position = { x: 0, y: 260 };
  root.children = {
    attached: [
      { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }, { id: 'a2', title: 'A2' }] } },
      { id: 'b', title: 'B' },
    ],
    detached: [note],
  };
  return writeMap(doc, 'forma');
}

const leaf = new WorkspaceLeaf();
const cssChange: (() => void)[] = [];
/** How many times the tab layout was asked to be saved (a tab's own state changed). */
let layoutSaves = 0;
/** Files Obsidian was asked to open from a link, and how. */
const openedFiles: { path: string; sub: string | null; newTab: boolean }[] = [];
/** What opening a file from a link does in Obsidian: the tab shows that file, then is told where to look. */
async function openFileFromLink(file: TFile, state: { eState?: unknown } | undefined, newTab: boolean): Promise<void> {
  const sub = (state?.eState as { subpath?: string } | undefined)?.subpath ?? null;
  openedFiles.push({ path: file.path, sub, newTab });
  if (isMd(file)) return; // (Obsidian's own view shows it, in another tab)
  v.file = file as never;
  await view.onLoadFile(file as never);
  await frames();
  view.setEphemeralState(state?.eState);
}
const bookTabs: string[] = [];
/** The place a link asked each of those tabs for, or null. */
const bookAsked: (string | null)[] = [];
/** Highlights made in that reader: a file kept in the page. */
let markText: string | null = null, markIds = 0;
const pageMarks = (): OwnMarks => {
  const file = ownMarksName('pc'), mine = (): Mark[] => (markText === null ? [] : parseMarks(markText, file, 'sea') ?? []);
  return new OwnMarks({
    kept: { get: () => null, set: () => {} }, id: () => 'pc', device: 'pc',
    read: async () => ({ marks: mine(), own: mine(), file }),
    file: async () => ({ path: file, read: async () => markText, write: async (t) => { markText = t; }, putAside: async () => {} }),
    gone: async () => false, now: () => Date.now(), later: (run) => { const t = setTimeout(run, 10); return () => { clearTimeout(t); }; }, failed: () => {}, damaged: () => {},
  });
};
/** A reader put over the right of the space (map.bookBeside). */
let beside: BookReader | null = null;
leaf.openFile = (file, state) => openFileFromLink(file, state, false);
(leaf.app as unknown as { workspace: unknown }).workspace = {
  openLinkText: (l: string) => { vaultLinks.push(l); },
  requestSaveLayout: () => { layoutSaves++; },
  getLeaf: () => ({
    openFile: (file: TFile, state?: { eState?: unknown }) => openFileFromLink(file, state, true),
    setViewState: (s: { type: string; state: { file: string } }, e?: { subpath?: string }) => { bookTabs.push(`${s.type} ${s.state.file}`); bookAsked.push(e?.subpath ?? null); },
  }),
  getLeavesOfType: () => [],
  getActiveViewOfType: () => null,
  on: (name: string, f: () => void) => { if (name === 'css-change') cssChange.push(f); return { name, f }; },
  offref: (ref: { name?: string; f?: () => void }) => { const i = cssChange.indexOf(ref.f!); if (ref.name === 'css-change' && i >= 0) cssChange.splice(i, 1); },
};
/** Obsidian's keymap (app.keymap): the scope put on last gets every key of the page, before anything on it. */
const scopes: Scope[] = [];
(leaf.app as unknown as { keymap: unknown }).keymap = {
  pushScope: (s: Scope) => { scopes.push(s); },
  popScope: (s: Scope) => { const i = scopes.indexOf(s); if (i >= 0) scopes.splice(i, 1); },
};
window.addEventListener('keydown', (e) => {
  const k = scopes[scopes.length - 1]?.keys.find((x) => x.key === null || x.key.toLowerCase() === e.key.toLowerCase());
  if (k?.run(e) === false) { e.preventDefault(); e.stopPropagation(); }
}, true);
const vault = leaf.app.vault as Vault;
/** What a drag from Obsidian's own file list carries (app.dragManager): set while one of map.listFile's lines is dragged. */
const dragManager: { draggable: { type: string; file: TFile } | null } = { draggable: null };
(leaf.app as unknown as { dragManager: unknown }).dragManager = dragManager;
/** A file as it was at some moment (syncOldName). */
let snapshotBytes: Uint8Array | null = null;
/** The plugin's one document per map file (main.ts): a second tab of the same file shares it. */
const stores = new MapStores(new ObsidianFiles(vault as never, leaf.app.fileManager as never), (_p, m) => { notices.push(`Forma: ${m}`); }, { rootTitle, follow: () => true, frame: new DrawnFrame() });
// main.ts: a file renamed in the vault, by hand or by Forma, moves its open map.
const looks = new LookMemory(localStore(leaf.app as never));
vault.on('rename', ((f: TFile, old: string) => { stores.rename(old, f.path); looks.renamed(old, f.path); }) as never);
// main.ts: an .md that a note box shows (EM3) is looked at again when it changes, comes or goes.
const isMd = (f: TFile): boolean => f.path.endsWith('.md');
for (const event of ['modify', 'create'] as const) vault.on(event, ((f: TFile) => { if (isMd(f)) stores.changedOutside(f.path); }) as never);
vault.on('delete', ((f: TFile) => { if (isMd(f)) stores.deleted(f.path); }) as never);
/** The sizes this device keeps (main.ts): in memory here; `stored` is what the device's storage would hold. */
const stored = new Map<string, SizeRecord>();
const deviceStore: SizeBacking = { read: async (p) => stored.get(p) ?? null, write: async (r) => { stored.set(r.path, r); }, remove: async (p) => { stored.delete(p); } };
const deviceSizes = new DeviceSizes(deviceStore, { now: () => Date.now(), later: (f, ms) => { const t = window.setTimeout(f, ms); return () => window.clearTimeout(t); } });
/** Keys in Forma, as the plugin gives them to each tab (main.ts). */
const formaKeys = new FormaKeys(false, async () => {});
/** The Daywheels of the app (main.ts): the days are files in memory, apart from the vault of the maps. */
const dayFiles = new Map<string, string>();
const plannerHost: PlannerHost = {
  plannerMode: 'dual', plannerSplit: 'ampm', plannerNumbers: true, plannerActivities: true, plannerSquare: false,
  plannerQuarters: false, plannerRules: '', plannerTimeLabels: false, plannerDebug: false,
  plannerTemplates: [{ id: 'default', name: 'Default', quarters: [...EMPTY_TEMPLATE] }], plannerWeekdays: Array(7).fill('default'), plannerFolder: 'My week',
  async savePlanner(patch: Partial<PlannerPrefs>) { Object.assign(plannerHost, patch); daywheels.redraw(); },
};
const dayText: TextFiles = {
  async exists(p) { return [...dayFiles.keys()].some((k) => k === p || k.startsWith(p + '/')); },
  async read(p) { const v = dayFiles.get(p); if (v === undefined) throw new Error(`${p} not found`); return v; },
  async write(p, d) { dayFiles.set(p, d); },
  async mkdir() {},
};
const sharedDays = new SharedDays(dayText);
/** The saved filters of the Tasks tab, beside the days (main.ts). */
const filters = new FilterStore(dayText);
const daywheels: Daywheels = new Daywheels(plannerHost, sharedDays, () => { window.setTimeout(readCalendars, 500); });
/** The calendars, as main.ts makes them; Obsidian's store of secrets is a list here, and the web fake-obsidian's. */
const secretList = new Map<string, string>();
const calendarApp = { secretStorage: { getSecret: (id: string) => secretList.get(id) ?? null, setSecret: (id: string, t: string) => { secretList.set(id, t); } } };
const makeCalendars = (able = true): CalendarSource => new CalendarSource({
  secrets: calendarSecrets((able ? calendarApp : {}) as never, localStore(leaf.app as never)),
  shelf: new CalendarShelf('smoke'),
  ask: calendarAsk(requestUrl as never, (ms) => new Promise((done) => { window.setTimeout(done, ms); })),
  now: () => Date.now() + calendarLater,
  rest: async () => {},
  newId,
});
/** So much later (ms) it is for the calendars than on the page's clock. */
let calendarLater = 0;
let calendars = makeCalendars();
const readCalendars = (): void => { if (daywheels.inSight) void calendars.refresh().catch(() => {}); };
let calendarPage = calendarView();
let calendarSettings: { el: HTMLElement; stop(): void } | null = null;
/** Shared spaces, as main.ts makes them; the server is asked through the test (smoke/sharing.mjs puts `shareAsk` on the page). */
const inPage = window as unknown as { shareAsk?(method: string, path: string, body: string | null, token: string | null): Promise<{ status: number; body: string }> };
const sharing = new ShareDesk({
  kept: localStore(leaf.app as never),
  maker: new CopyMaker({
    stores: { openWhole: (path) => stores.openWhole(path), release: (store) => stores.release(store as MapStore) },
    files: new ObsidianFiles(vault as never), vault: obsidianVault(leaf.app as never), links: obsidianLinks(leaf.app as never, () => null),
    index: { fileOf: (file, id, here) => newVaultIndex(new ObsidianFiles(vault as never), obsidianVault(leaf.app as never)).fileOf(file, id, here) },
  }),
  readBytes: (path) => new ObsidianFiles(vault as never).readBytes(path),
  picture: sharedPicture,
  exists: (path) => vault.files.has(path),
  wire: () => async (method, path, body, token) => {
    if (!inPage.shareAsk) throw new Error('no server');
    const r = await inPage.shareAsk(method, path, body ? btoa(Array.from(body, (b) => String.fromCharCode(b)).join('')) : null, token ?? null);
    return { status: r.status, bytes: Uint8Array.from(atob(r.body), (c) => c.charCodeAt(0)) };
  },
  version: '1.0.0',
  wait: (ms) => new Promise((done) => { window.setTimeout(done, ms); }),
});
for (const event of ['modify', 'create', 'delete'] as const) vault.on(event, ((f: TFile) => { sharing.changed(f.path); }) as never);
vault.on('rename', ((f: TFile, old: string) => { sharing.renamed(old, f.path); }) as never);
let shareSettings: { el: HTMLElement; stop(): void } | null = null;
/** PDF pages, as main.ts makes them: only on a page served with PDF.js beside it (?pdf, smoke/pdf-screen.mjs). */
type PdfLib = PdfJs & { GlobalWorkerOptions: { workerSrc: string } };
const pdfReads = new PdfReads(localStore(leaf.app as never), (ms, f) => { const t = window.setTimeout(f, ms); return () => window.clearTimeout(t); });
/** What another plugin was told (the api of main.ts). */
const pdfHeard: PdfRead[] = [];
pdfReads.api().onPdfRead((r) => pdfHeard.push(r));
const pdfPages = location.search.includes('pdf') ? new PdfPages({
  source: async () => {
    const lib = await import(`${location.origin}/pdfjs/build/pdf.min.mjs`) as PdfLib;
    lib.GlobalWorkerOptions.workerSrc = `/pdfjs/build/pdf.worker.min.mjs`;
    return { lib, data: `${location.origin}/pdfjs/` };
  },
  read: (path) => new ObsidianFiles(vault as never).readBytes(path),
  phone: location.search.includes('mobile'),
}) : null;
const pdfs: PdfService | undefined = pdfPages ? { pages: pdfPages, read: (path, page, pages) => pdfReads.read(path, page, pages) } : undefined;
/** What the phone was asked to open with another app. */
const handed: string[] = [];
(leaf.app as unknown as { openWithDefaultApp(p: string): void }).openWithDefaultApp = (p) => { handed.push(p); };
const books = bookShelf(leaf.app as never, new ObsidianFiles(vault as never), { kept: localStore(leaf.app as never), folder: () => '', own: { id: () => null } }, location.search.includes('mobile'));
const view = new XmindView(leaf as never, stores, deviceSizes, formaKeys, daywheels, filters, { desk: sharing, openSettings: () => map.shareSettings() }, pdfs, books);
formaKeys.use(formaCommands({ activeMap: () => view, quickSwitch: () => map.quickSwitch() } as Partial<CommandHost> as CommandHost));
/** A second tab showing a file (map.openSecondTab), or null. */
let second: XmindView | null = null;
/** The map screen inside the view (src/mapscreen.ts): its insides, for the checks. */
let sc = view.screen as unknown as Record<string, unknown>;
let kinds = sc.kinds as Record<string, unknown>;
let otherFiles = sc.otherFiles as Record<string, unknown>;
let host = (sc as unknown as { host: ViewHost }).host;
const v = view as unknown as Record<string, unknown> & FileView & { scope: Scope };

/**
 * The draw check (src/space/drawcheck.ts, docs/design/incremental-redraw.md I1): after each draw the map compares its page with
 * what a full draw would show, and what it finds is kept here for the test to read (map.drawProblems). On in every part except the
 * timed ones (the check costs time): smoke/map.mjs turns it off for those before the plugin starts.
 */
const drawProblems: string[] = [];
const drawCheckOn = !(window as unknown as { formaNoDrawCheck?: boolean }).formaNoDrawCheck;
type Checked = { check: ((problem: string) => void) | null };
const checkInto = (tab: string) => (problem: string): void => { if (drawProblems.length < 20) drawProblems.push(`${tab}: ${problem}`); };
if (drawCheckOn) (sc.drawing as Checked).check = checkInto('tab 1');
// The fuse of the map snapshots (src/store/livesnap.ts) compares every snapshot with the map's text here, whatever the size of
// the map, and the test fails when one differs (map.fuseTrips). The timed parts run it as the app does (it costs time).
if (drawCheckOn) fuse.mode = 'always';
/** How many elements the page made since map.countElements (null: not counting). */
let elementsMade: number | null = null;
const makeElement = document.createElementNS.bind(document);
document.createElementNS = ((ns: string, name: string, options?: ElementCreationOptions) => {
  if (elementsMade !== null) elementsMade++;
  return makeElement(ns, name, options);
}) as typeof document.createElementNS;

/** The key event Obsidian's keymap hands a scope handler. */
function scopeEvent(mods: string[], key: string): KeyboardEvent {
  const mod = mods.includes('Mod') || mods.includes('Ctrl');
  return new KeyboardEvent('keydown', { key: key.length === 1 ? key.toLowerCase() : key, ctrlKey: mod, shiftKey: mods.includes('Shift'), altKey: mods.includes('Alt'), bubbles: true, cancelable: true });
}
/** Runs a scope key; true when the view handled it (false when it let the key through). */
function runScopeKey(k: { mods: string[]; key: string; run: (e: KeyboardEvent) => unknown }): boolean {
  const handled = k.run(scopeEvent(k.mods, k.key));
  if (handled !== true || k.key !== 'V') return handled === false;
  // A box being typed in keeps Ctrl+V for itself: the view let the key through.
  const at = document.activeElement as HTMLElement | null;
  if (at && (at instanceof HTMLTextAreaElement || at instanceof HTMLInputElement || at.isContentEditable)) return false;
  // The view left Ctrl+V to the browser: its default action is a paste event with what the clipboard holds.
  const dt = new DataTransfer();
  if (clip) dt.setData('text/plain', clip);
  if (clipHtml) dt.setData('text/html', clipHtml);
  if (clipImage) dt.items.add(new File([clipImage.bytes.slice()], 'image.png', { type: clipImage.type }));
  for (const f of clipFiles) dt.items.add(new File([f.bytes.slice()], f.name, { type: f.type }));
  const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e.defaultPrevented;
}
Object.assign(v.containerEl.style, { position: 'fixed', inset: '0' });
v.contentEl.style.height = '100%';
document.body.appendChild(v.containerEl);

const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function root(): RawTopic {
  return host.doc!.sheets[0].rootTopic;
}

/** The map as one line: Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]; "+" marks a folded topic. */
function tree(): string {
  const name = (t: RawTopic): string => {
    const n = isNoteAt(root(), t.id) ? `note:${noteText(t).replace(/\n/g, '/')}` : t.title ?? '';
    const kids = attached(t);
    return kids.length ? `${n}${t.branch === 'folded' ? '+' : ''}(${kids.map(name).join(',')})` : n;
  };
  const r = root();
  const floating = (r.children?.detached ?? []) as RawTopic[];
  return name(r) + floating.map((t) => ` [${name(t)}]`).join('');
}

function titleOf(id: string): string {
  const find = (t: RawTopic): RawTopic | null => {
    if (t.id === id) return t;
    for (const list of CHILD_LISTS) for (const k of childrenIn(t, list)) { const f = find(k); if (f) return f; }
    return null;
  };
  const t = find(root());
  return !t ? id : isNoteAt(root(), id) ? `note:${noteText(t).split('\n')[0]}` : t.title ?? '';
}

function idOf(title: string): string {
  if (title.startsWith('note:')) {
    const f = ((root().children?.detached ?? []) as RawTopic[]).find((t) => isNoteAt(root(), t.id) && noteText(t).startsWith(title.slice(5)));
    if (!f) throw new Error(`no note ${title}`);
    return f.id;
  }
  const find = (t: RawTopic): string | null => {
    if (t.title === title) return t.id;
    for (const list of CHILD_LISTS) for (const k of childrenIn(t, list)) { const f = find(k); if (f) return f; }
    return null;
  };
  const id = find(root());
  if (!id) throw new Error(`no topic ${title}`);
  return id;
}

function menuData(m: Menu): unknown[] {
  return m.items.map((i: MenuItem | null) => (i === null ? '---' : {
    title: i.title, ...(i.icon ? { icon: i.icon } : {}), ...(i.checked ? { checked: true } : {}),
    ...(i.disabled ? { disabled: true } : {}), ...(i.dom.querySelector('.fn-menu-key') ? { key: i.dom.querySelector('.fn-menu-key')!.textContent } : {}), ...(i.submenu ? { sub: menuData(i.submenu) } : {}),
  }));
}

const openMenu = (): Menu | null => {
  const last = menus[menus.length - 1];
  return last && last.menu.open ? last.menu : null;
};

const shown = (el: HTMLElement | undefined): boolean => !!el && el.style.display !== 'none' && el.isConnected;

let outlinePanel: OutlinePanel | null = null;
const outlineMemory = new Map<string, string>();
const pushed: Scope[] = [];
/** The map screens of the Pitch that runs (or ran last: one for each file it shows), and what its draw check found. */
let pitchScreens: MapScreen[] = [];
const pitchFound: string[] = [];
const openScreen = MapScreen.prototype.open;
MapScreen.prototype.open = function (this: MapScreen): void {
  openScreen.call(this);
  if (!this.stage.on) return;
  pitchScreens = [...pitchScreens.filter((s) => s.contentEl.isConnected), this];
  if (drawCheckOn) ((this as unknown as Record<string, unknown>).drawing as Checked).check = (problem) => { pitchFound.push(problem); };
};
let keysPage: { el: HTMLElement; stop(): void } | null = null;
/** How much of the left edge of the picture at [src] is dark, in twelfths: it says which page of smoke/pdf/text.pdf it is. */
async function darkTwelfths(src: string): Promise<number> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(Math.floor(c.width / 100), 0, 1, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++;
  return Math.round((n / c.height) * 12);
}

const map = {
  /**
   * The tab's screen is swapped for a look-only one over the same files (sharing, S2), made as the friend's page will make it
   * (S4): the same shell, said to be look only. What the map holds now is saved first.
   */
  async lookOnly(): Promise<void> {
    host.finishEditing?.(true);
    await (sc.store as MapStore).idle();
    const tab = view as unknown as { screen: MapScreen; contentEl: HTMLElement; onOpen(): Promise<void> };
    const given = (tab.screen as unknown as { given: ScreenShell }).given;
    tab.screen.unload();
    tab.screen.close();
    const el = tab.contentEl.cloneNode(false) as HTMLElement; // (its size and classes, nothing in it)
    tab.contentEl.replaceWith(el);
    tab.contentEl = el;
    tab.screen = new MapScreen(el, { ...given, viewOnly: true }, stores);
    sc = tab.screen as unknown as Record<string, unknown>;
    kinds = sc.kinds as Record<string, unknown>;
    otherFiles = sc.otherFiles as Record<string, unknown>;
    host = (sc as unknown as { host: ViewHost }).host;
    await tab.onOpen();
    if (drawCheckOn) (sc.drawing as Checked).check = checkInto('look only');
    await view.onLoadFile(v.file as never);
    await frames();
  },
  /** Every file there is (the maps and the days), to see that nothing was written. */
  everyFile: (): string => JSON.stringify([[...vault.files].map(([p, b]) => [p, new TextDecoder().decode(b)]), [...dayFiles]]),
  /** The open map with what is folded or opened left out: what a look-only space must never change. */
  unfoldedText: (): string => JSON.stringify(host.doc!.sheets, (k, v2) => (['branch', 'folded', 'foldedCards', 'foldedRows', 'doneOpen', 'open', 'formaFolded', 'formaDocOpen'].includes(k) ? undefined : v2)),
  async ready(): Promise<void> {
    vault.files.set('Map.forma', startMap());
    await view.onOpen();
    v.file = new TFile('Map.forma');
    await view.onLoadFile(v.file as never);
    await frames();
  },
  /** Seed floating maps and older files that omit position. */
  addFloating(items: RawTopic[]): void {
    const r = root();
    r.children ??= {};
    // A seeded map is an older file: a board in it was saved before Lanes All, so it is Auto. A Node seeded with
    // formaKanban: null is a fresh one, which gets the default for a new board.
    const seeded = items.map((t) => t.formaKanban === undefined ? { ...t, formaKanban: {} } : t.formaKanban === null ? (({ formaKanban, ...rest }) => rest)(t) : t);
    r.children.detached = [...((r.children.detached ?? []) as RawTopic[]), ...seeded];
    (sc.render as () => void)();
  },
  /** Moves floating Node [id] as a change from outside would (a reload from disk): its stored centre, then a redraw. */
  movedOutside(id: string, dx: number, dy: number): void {
    const t = findTopic(root(), id)!;
    const p = t.position as { x: number; y: number };
    t.position = { x: p.x + dx, y: p.y + dy };
    (sc.render as () => void)();
  },
  /** Changes Node [id] of the Forma file [path] as another tab or device saving it would ([patch] is merged into the Node); the vault says it changed (LV4b). */
  editFile(path: string, id: string, patch: Record<string, unknown>): void {
    const doc = readMap(vault.files.get(path)!);
    Object.assign(findTopic(doc.sheets[0].rootTopic, id)!, patch);
    vault.files.set(path, writeMap(doc, 'forma'));
    vault.emit('modify', new TFile(path));
  },
  /** main.ts: file [path] was changed by something else, so what is open of it is read again. */
  fileChanged(path: string): void { stores.changedOutside(path); },
  /** Pins Node [id] of the Forma file [path] to the first Sprint of this map, in [status] (what Add to Sprint does there, once a card behind a door can be changed). */
  pinInFile(path: string, id: string, status: 'backlog' | 'wip' | 'done' = 'backlog'): void {
    map.editFile(path, id, { formaTask: { sprint: map.sprintIds()[0], status } });
  },
  /** The same for the Node called [title] of file [path], also one whose words are in an .md it shows: through the file's own document, as a tab of it does. */
  async pinTitleInFile(path: string, title: string): Promise<void> {
    const store = await stores.openWhole(path), pin = map.sprintIds()[0];
    store.edit((doc) => {
      const all = (t: RawTopic): RawTopic[] => [t, ...attached(t).flatMap(all)];
      const t = all(doc.sheets[0].rootTopic).find((x) => x.title === title);
      if (t) t.formaTask = { ...(t.formaTask as object | undefined), sprint: pin };
      return !!t;
    });
    await store.idle();
    stores.release(store);
    vault.emit('modify', new TFile(path));
  },
  /** Makes Node [id] a door to Forma file [file] whose central Node is [rootId] (map-levels.md, LV2), as one undo step. */
  makeDoor(id: string, file: string, rootId: string): void {
    host.change(() => { const t = findTopic(root(), id); if (!t) return null; setDoor(t, { file, id: rootId }); return id; });
  },
  /** The ids of Node [id]'s branches in this map. */
  /** A command of the bars and menus, as their buttons send it. */
  send(c: Command): void { host.send(c); },
  kidsOf: (id: string): string[] => attached(findTopic(root(), id) ?? { id: '' }).map((t) => t.id),
  /** The titles of everything in file [p], each with its path from the central Node; null without the file. */
  fileTree: (p: string): string[] | null => {
    const b = vault.files.get(p);
    if (!b) return null;
    const walk = (t: RawTopic, above: string): string[] => [...attached(t), ...detachedOf(t)].flatMap((c) => [`${above}${c.title ?? ''}`, ...walk(c, `${above}${c.title ?? ''}/`)]);
    return walk(readMap(b).sheets[0].rootTopic, '');
  },
  /** The ids of the central Node's branches in the Forma file [p] as saved, then of what stands on its page, null when there is no such file. */
  fileKids: (p: string): string[] | null => { const b = vault.files.get(p); if (!b) return null; const r = readMap(b).sheets[0].rootTopic; return [...attached(r), ...detachedOf(r)].map((t) => t.id); },
  /** The title of the Forma file [p] when it is a page (as saved), null for a mind map, no such file or no title. */
  filePageTitle: (p: string): string | null => { const b = vault.files.get(p); if (!b) return null; const r = readMap(b).sheets[0].rootTopic; return r['formaPage'] ? (r.title ?? '') : null; },
  /** The open map as stored (to compare a round trip). */
  mapText: (): string => JSON.stringify(host.doc!.sheets),
  /** Waits for the file work of doors (a move to a file, a bring-back, an undo of one: map-levels.md LV3). */
  /** Puts the text file [p] in the vault as another app or device would, or takes it away (null); the vault says so. */
  putText(p: string, text: string | null): void {
    const had = vault.files.has(p), f = new TFile(p);
    if (text === null) { vault.files.delete(p); vault.emit('delete', f); return; }
    vault.files.set(p, new TextEncoder().encode(text));
    vault.emit(had ? 'modify' : 'create', f);
  },
  /** A line for file [p] as in Obsidian's file list, outside the map, to drag with the mouse. Returns its middle. */
  listFile(p: string): { x: number; y: number } {
    const line = document.body.appendChild(document.createElement('div'));
    line.textContent = p;
    line.draggable = true;
    line.style.cssText = 'position: fixed; left: 4px; top: 4px; z-index: 100; padding: 6px; background: #ddd';
    line.addEventListener('dragstart', (e) => {
      dragManager.draggable = { type: 'file', file: new TFile(p) };
      e.dataTransfer!.setData('text/plain', `obsidian://open?file=${encodeURIComponent(p)}`);
      e.dataTransfer!.effectAllowed = 'all';
    });
    line.addEventListener('dragend', () => { dragManager.draggable = null; });
    const r = line.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /** The text of file [p] (UTF-8), null when there is none. */
  textOf: (p: string): string | null => { const b = vault.files.get(p); return b ? new TextDecoder().decode(b) : null; },
  /** Note box [id]: the .md it shows in the map and in the saved .forma, how it is drawn, and its text. */
  noteFile(id: string): { file: string | null; saved: Record<string, unknown> | null; state: string | null; row: string | null; h: number; w: number; text: string } | null {
    const t = findTopic(root(), id), b = (sc.boxes as Box[]).find((x) => x.id === id);
    if (!t || !b) return null;
    const s = findTopic(readMap(vault.files.get(v.file!.path)!).sheets[0].rootTopic, id);
    return { file: (t.formaDoc as { file: string } | undefined)?.file ?? null, saved: s ? { title: s.title, doc: (s.formaDoc as { file: string } | undefined)?.file ?? null } : null, state: b.doc?.state ?? null, row: b.doc?.row ?? null, h: b.h, w: b.w, text: noteText(t) };
  },
  /** The middle of the page mark ('open') or the bottom row of note box [id], on screen. */
  noteFilePoint(id: string, act: string): { x: number; y: number; w: number; h: number } | null {
    const r = document.querySelector(`[data-forma="note-doc"][data-id="${CSS.escape(id)}"][data-act="${act}"] rect`)?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } : null;
  },
  noteFilesIdle: async (): Promise<void> => { await (otherFiles.noteFiles as { idle(): Promise<void> }).idle(); await stores.settled(); },
  doorsIdle: (): Promise<void> => (otherFiles.doors as { idle(): Promise<void> }).idle(),
  /** Waits for the Sprint box's writes to files behind doors (LV4c) and their saves. */
  doorWritesIdle: (): Promise<void> => (otherFiles.doorWrites as { idle(): Promise<void> }).idle().then(() => stores.settled()),
  /** Clicks the button [label] of the newest notice that has one (Undo on a change behind a door, LV4c); false when none. */
  noticeButton(label: string): boolean {
    const b = [...noticeButtons].reverse().find((x) => x.textContent === label);
    b?.click();
    return !!b;
  },
  /** The time Node [id] has in the saved file [path]. */
  whenInFile: (path: string, id: string): unknown => findTopic(readMap(vault.files.get(path)!).sheets[0].rootTopic, id)?.formaDate ?? null,
  /** The first sheet of the saved file [path], as text. */
  sheetText: (path: string): string => JSON.stringify(readMap(vault.files.get(path)!).sheets[0]),
  /** The task fields (formaTask) of Node [id] in the Forma file [path] as saved. */
  taskInFile: (path: string, id: string): Record<string, unknown> | null => { const b = vault.files.get(path); const t = b ? findTopic(readMap(b).sheets[0].rootTopic, id) : null; return t ? (t.formaTask as Record<string, unknown> | undefined) ?? {} : null; },
  /** The markers (priority) of Node [id] in the Forma file [path] as saved. */
  markersInFile: (path: string, id: string): unknown[] | null => { const b = vault.files.get(path); const t = b ? findTopic(readMap(b).sheets[0].rootTopic, id) : null; return t ? (t.markers as unknown[] | undefined) ?? [] : null; },
  /** The ids of Node [id]'s children in the Forma file [path] as saved. */
  kidsInFile: (path: string, id: string): string[] | null => { const b = vault.files.get(path); const t = b ? findTopic(readMap(b).sheets[0].rootTopic, id) : null; return t ? attached(t).map((k) => k.id) : null; },
  /** Where Node [id] of this map leads, null when it is no door. */
  doorOf: (id: string): { file: string; id: string } | null => { const d = doorOf(findTopic(root(), id)); return d && { file: d.file, id: d.id }; },
  /** The mark of door [id] on screen: its middle, size, words and hover text; null when none is drawn. */
  doorMark(id: string): { x: number; y: number; w: number; h: number; label: string; tip: string; lost: boolean } | null {
    const g = v.contentEl.querySelector(`g[data-forma="door-mark"][data-door="${id}"]`) as SVGGElement | null;
    if (!g) return null;
    const r = g.querySelector('rect')!.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, label: g.querySelector('text')?.textContent ?? '', tip: g.querySelector('title')?.textContent ?? '', lost: g.dataset.lost === '1' };
  },
  /** The steps of the path bar that go up to a file above (doors), with their middle and height on screen. */
  /** Marks the Node [id] as one whose board was saved before Lanes All, so turning it into a board keeps it Auto. */
  legacyBoard(id: string): void {
    const t = findTopic(root(), id);
    if (t) t.formaKanban = {};
  },
  /** Adds [child] as the last child of topic [parentId], as one undo step (seeding a tree a test needs). */
  graft(parentId: string, child: RawTopic): void {
    host.change(() => {
      const p = findTopic(root(), parentId);
      if (!p) return null;
      p.children = { ...p.children, attached: [...attached(p), child] };
      return child.id;
    });
  },
  /** Adds a leaf titled [title] under [parentId] (one edit, one redraw). */
  addLeaf(parentId: string, title: string): void { map.graft(parentId, { id: `leaf-${title}`, title }); },
  /** The id of the Node titled [title]. */
  idOf: (title: string): string => idOf(title),
  /**
   * Seeds a big tree under the central Node, as one step: 'wide' = 20 branches x 101 Nodes (2,020), 'tall' = one branch with 1,000 rows.
   * [titles]: 'short' = the id (as before), 'chinese' = a different line of about 25 Chinese characters each (which wraps like a real one).
   * 'rich' = a few words with a bold one, a highlight or a link in every title; 'media' = the same, and a video or PDF line in every tenth.
   * Returns how many Nodes the map has.
   */
  seedBig(shape: 'wide' | 'tall', titles: 'short' | 'chinese' | 'rich' | 'media' = 'short'): number {
    const pool = '的一是不了人我在有他这中大来上国个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对可她里后小么心多天而能好都然没日于起还发成事只作当想看文无开手十用主行方又如前所本见经头面公同三已老从动两长知民样现分将外但身些与高意进把法此实回二理美点月明其种声全工已';
    const title = (id: string, n: number): string => {
      if (titles === 'short') return id;
      if (titles === 'rich' || titles === 'media') {
        const words = [`**${id}** plan 计划`, `review ==${id}== 复习`, `[${id}](https://example.com/${id}) read`, `*draft* ${id} ~~old~~`][n % 4];
        return titles === 'media' && n % 10 === 0 ? `${words}\n![[${n % 20 === 0 ? 'clip.mp4' : 'paper.pdf'}]]` : words;
      }
      let x = n * 2654435761 % 4294967296;
      let out = '';
      for (let i = 0; i < 25; i++) { x = (x * 1664525 + 1013904223) % 4294967296; out += pool[x % pool.length]; }
      return out;
    };
    let n = 0;
    const t = (id: string, children?: RawTopic[]): RawTopic => ({ id, title: title(id, n++), ...(children ? { children: { attached: children } } : {}) });
    const top: RawTopic[] = shape === 'tall'
      ? [t('tall', Array.from({ length: 1000 }, (_, i) => t(`row${i}`)))]
      : Array.from({ length: 20 }, (_, b) => t(`b${b}`, Array.from({ length: 10 }, (_, s) => t(`b${b}s${s}`, Array.from({ length: 9 }, (_, l) => t(`b${b}s${s}l${l}`))))));
    host.change(() => { const r = root(); r.children = { ...r.children, attached: [...attached(r), ...top] }; return 'seed'; });
    const count = (x: RawTopic): number => 1 + attached(x).reduce((k, c) => k + count(c), 0);
    return count(root());
  },
  /**
   * Seeds a map like a real one (docs/design/speed-review.md): 20 branches x 10 x 9 (2,021 Nodes) with 2 to 4 word titles in
   * English and Chinese, a note of about 300 characters on every tenth Node, and 50 floating note boxes of about 1,000 characters.
   * Returns Nodes plus note boxes (2,071).
   */
  seedMixed(): number {
    const words = ['plan', 'review', 'budget', 'draft', 'meeting', 'travel', 'read', 'design', '计划', '复习', '预算', '会议', '旅行', '笔记', '项目', '整理', '周报', '目标'];
    const title = (i: number): string => Array.from({ length: 2 + (i % 3) }, (_, k) => words[(i * 7 + k * 5) % words.length]).join(i % 2 ? ' ' : '');
    const note = (i: number, len: number): string => {
      let s = `Notes ${i}: `;
      for (let k = 0; s.length < len; k++) s += `${words[(i + k * 3) % words.length]}${k % 9 === 8 ? '。' : ' '}`;
      return s;
    };
    let n = 0;
    const t = (id: string, children?: RawTopic[]): RawTopic => {
      const topic: RawTopic = { id, title: title(n), ...(children ? { children: { attached: children } } : {}) };
      if (n++ % 10 === 0) topic.notes = { plain: { content: note(n, 300) } };
      return topic;
    };
    const top = Array.from({ length: 20 }, (_, b) => t(`b${b}`, Array.from({ length: 10 }, (_, s) => t(`b${b}s${s}`, Array.from({ length: 9 }, (_, l) => t(`b${b}s${s}l${l}`))))));
    host.change(() => { const r = root(); r.children = { ...r.children, attached: [...attached(r), ...top] }; return 'seed'; });
    map.addNotes(Array.from({ length: 50 }, (_, i) => ({ x: 6000 + (i % 5) * 420, y: (Math.floor(i / 5) - 5) * 400, text: `# ${title(i)}\n${note(i, 1000)}` })));
    const count = (x: RawTopic): number => 1 + [...attached(x), ...((x.children?.detached ?? []) as RawTopic[])].reduce((m, k) => m + count(k), 0);
    return count(root());
  },
  /**
   * Adds [n] open boards (floating Nodes), each with 4 lanes of 25 cards (a hundred cards), a third of them with two subtasks and the
   * statuses spread over the columns (docs/design/speed-review.md, Q4). Returns how many cards there are.
   */
  seedBoards(n: number): number {
    const status = ['backlog', 'wip', 'done'];
    let cards = 0;
    const items: RawTopic[] = Array.from({ length: n }, (_, b) => ({
      id: `board${b}`, title: `Board ${b}`, position: { x: -3000 + b * 900, y: -2200 },
      formaKanban: { open: true, grouping: 'all', style: b % 2 ? 'top' : 'left' },
      children: { attached: Array.from({ length: 4 }, (_, l) => ({
        id: `board${b}lane${l}`, title: `Lane ${l}`,
        children: { attached: Array.from({ length: 25 }, (_, c) => {
          cards++;
          const id = `board${b}l${l}c${c}`;
          return {
            id, title: `Card ${c} of lane ${l}`, formaTask: { status: status[(c + l) % 3] },
            ...(c % 3 === 0 ? { children: { attached: [{ id: id + 'a', title: 'First step' }, { id: id + 'b', title: 'Second step', formaTask: { status: 'done' } }] } } : {}),
          } as RawTopic;
        }) },
      })) },
    }));
    map.addFloating(items);
    return cards;
  },
  /**
   * Makes the two Sprints that can be open, each with a box holding [each] cards pinned from the map (the master map; call
   * seedMixed first). Returns the ids of the Sprints.
   */
  seedSprints(each: number, x = 6000): string[] {
    map.setMaster(true);
    const ids = (k: number): string[] => Array.from({ length: each }, (_, i) => `b${(i + k * each) % 20}s${(i * 3 + k) % 10}l${(i + k) % 9}`);
    host.createSprint({}, ids(0), undefined, { x, y: -2400 });
    host.createSprint({ start: '2099-01-04', end: '2099-01-10' }, ids(1), undefined, { x: x + 1000, y: -2400 });
    return map.sprintIds();
  },
  /** One edit (a new leaf under [parentId]) the way a person makes it: how long the whole change took, redraw and save included (ms). */
  timeEdit(parentId: string, title: string): number {
    const s = performance.now();
    map.addLeaf(parentId, title);
    return performance.now() - s;
  },
  /**
   * Breaks many texts into lines two ways on the page's real canvas fonts (V4b): the exact way (the line so far measured at every word)
   * and the way the map measures (each word once, src/wrap.ts). English, Chinese, mixed, emoji, long words, tabs, line breaks, at the
   * three depths and several widths. Says how many wraps there were, how many broke differently, the first few that did, and the
   * most the words of a final line added up differ from the line measured whole (px).
   */
  wrapCompare(): { checked: number; differing: number; examples: string[]; drift: number } {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const words = ['plan', 'review', 'a', 'I', 'budget', 'extraordinarily', 'internationalization', 'draft', 'meeting', 'to', 'WWW', 'i', 'mm', 'fi', 'AV', 'T.', 'Yo', '(a)', 'e-mail', '12:30', 'https://example.com/a/b?c=d', '计划', '复习', '预算', '会议', '，', '。', '「引用」', '（注）', '🙂', '👨‍👩‍👧', 'ｆｕｌｌ', 'x'.repeat(70), '一二三四五六七八九十一二三四五六七八九十', 'ありがとう', '한국어'];
    const seps = [' ', ' ', ' ', '  ', '\t', '', '', '\n', ' \n'];
    let seed = 11;
    const rnd = (n: number): number => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed % n; };
    const samples: string[] = ['', '中文'.repeat(70), 'word '.repeat(60), 'ab'.repeat(90), '   spaces   ', 'a\n\n\nb'];
    for (let i = 0; i < 700; i++) {
      let t = '';
      for (let k = 1 + rnd(26); k > 0; k--) t += words[rnd(words.length)] + seps[rnd(seps.length)];
      samples.push(t);
    }
    let checked = 0;
    let differing = 0;
    let drift = 0;
    const examples: string[] = [];
    for (const depth of [0, 1, 2]) {
      const f = font(depth);
      const widthOf = (t: string): number => { ctx.font = `${f.weight} ${f.size}px sans-serif`; return ctx.measureText(t).width; };
      const memo = new Map<string, number>();
      for (const maxW of [40, 100, 160, 220, 300, 301, 420]) {
        for (const text of samples) {
          const exact = wrapLines(text, maxW, widthOf);
          const fast = wrapLines(text, maxW, widthOf, memo);
          checked++;
          if (JSON.stringify(exact) !== JSON.stringify(fast)) { differing++; if (examples.length < 3) examples.push(`${depth}/${maxW}: ${JSON.stringify(text).slice(0, 100)}`); }
          for (const line of exact.filter((x) => !x.includes('\t'))) {
            const parts = line.match(/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]|\s+|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/g) ?? [];
            if (parts.length > 1 && parts.every((x) => widthOf(x) < maxW)) drift = Math.max(drift, Math.abs(parts.reduce((w, x) => w + widthOf(x), 0) - widthOf(line)));
          }
        }
      }
    }
    return { checked, differing, examples, drift };
  },
  /** The speed report as the command copies it. */
  speedReport: (): string => (view as unknown as { speedReport(): string }).speedReport(),
  /** Counts the text widths the page reads (the canvas asked how wide a text is) from now on; stopCounting says how many. */
  startCounting(): void {
    const proto = CanvasRenderingContext2D.prototype as unknown as { measureText: (s: string) => TextMetrics; __real?: (s: string) => TextMetrics };
    proto.__real ??= proto.measureText;
    counted = 0;
    proto.measureText = function (this: unknown, s: string) { counted++; return proto.__real!.call(this, s); };
  },
  stopCounting(): number {
    const proto = CanvasRenderingContext2D.prototype as unknown as { measureText: (s: string) => TextMetrics; __real?: (s: string) => TextMetrics };
    if (proto.__real) proto.measureText = proto.__real;
    return counted;
  },
  /** Screen point inside topic [title] (its middle), or on a note's grip with [where] = 'grip'. */
  point(title: string, where: 'middle' | 'grip' | 'left' = 'middle'): { x: number; y: number } {
    const g = document.querySelector(`g[data-id="${idOf(title)}"] rect`) as SVGRectElement | null;
    // A Node painted on the canvas of the far look (V4c) has no element: where the layout puts it on screen.
    const l = g ? null : map.laidOut(title);
    const r = g ? g.getBoundingClientRect() : { left: l!.left, top: l!.top, width: l!.right - l!.left, height: l!.bottom - l!.top };
    if (where === 'grip') return { x: r.left + r.width / 2, y: r.top - 4 };
    if (where === 'left') return { x: r.left + 8, y: r.top + r.height / 2 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  tree,
  /** Lines between things as XMind wrote them (docs/design/connectors.md): from the thing titled [from] to [to], with words and a style if given. */
  connect(lines: { from: string; to: string; words?: string; style?: Record<string, string> }[]): void {
    host.change(() => {
      const sheet = host.doc!.sheets[0], had = (sheet.relationships ?? []) as unknown[];
      sheet.relationships = [...had, ...lines.map((l, i) => ({
        id: `line${had.length + i}`, end1Id: idOf(l.from), end2Id: idOf(l.to),
        ...(l.words === undefined ? {} : { title: l.words }), ...(l.style ? { style: { properties: l.style } } : {}),
      }))];
      return 'line';
    });
  },
  /** The lines between things on the page: their ends on screen, dashed or not, words, how many arrows, pale (one end is being dragged). */
  connectors: (where = 'svg'): { key: string; mid: { x: number; y: number }; selected: boolean; from: { x: number; y: number }; to: { x: number; y: number }; dashed: boolean; words: string; arrows: number; pale: boolean }[] =>
    [...document.querySelectorAll<SVGGElement>(`${where} g[data-connector]`)].map((g) => {
      const line = g.querySelector('path:not([stroke-opacity])') as SVGPathElement, selected = !!g.querySelector('path[stroke-opacity]'), spot = (at: number): { x: number; y: number } => { const p = line.getPointAtLength(at).matrixTransform(line.getScreenCTM()!); return { x: p.x, y: p.y }; };
      return {
        key: g.dataset.connector!, mid: spot(line.getTotalLength() / 2), selected, from: spot(0), to: spot(line.getTotalLength()), dashed: line.hasAttribute('stroke-dasharray'), words: g.querySelector('text')?.textContent ?? '',
        arrows: (g.querySelectorAll('path:not([stroke-opacity])')[1]?.getAttribute('d')?.match(/M/g) ?? []).length, pale: g.style.opacity !== '',
      };
    }),
  /** The lines between things in the file: what each is from and to, and its words. */
  joined: (): string[] => ((host.doc!.sheets[0].relationships ?? []) as { end1Id: string; end2Id: string; title?: string }[]).map((l) => `${titleOf(l.end1Id) || l.end1Id} > ${titleOf(l.end2Id) || l.end2Id}${l.title ? `: ${l.title}` : ''}`),
  /** How far screen point [x], [y] is from the nearest drawn connector, px. */
  farFrom: (x: number, y: number): number => Math.min(...[...document.querySelectorAll<SVGPathElement>('svg g[data-connector] path:first-child:not([stroke-opacity]), svg g[data-connector] path[stroke-opacity] + path')].flatMap((line) =>
    Array.from({ length: 201 }, (_, i) => { const p = line.getPointAtLength((line.getTotalLength() * i) / 200).matrixTransform(line.getScreenCTM()!); return Math.hypot(p.x - x, p.y - y); }))),
  /** What was changed of each line's look, as the file has it. */
  lineLooks: (): unknown[] => ((host.doc!.sheets[0].relationships ?? []) as { formaLine?: unknown }[]).map((l) => l.formaLine ?? null),
  /** What lies over the map for the connectors: the dot, the ends to pull, what would be connected to, the line in the hand (middles on screen). */
  connectTools: (): { dot: { x: number; y: number; r: number } | null; ends: { x: number; y: number }[]; target: { left: number; top: number; right: number; bottom: number } | null; hand: boolean; strip: string | null; box: string | null } => {
    const mid = (e: Element): { x: number; y: number; r: number } => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }, one = (c: string): Element | null => document.querySelector(c);
    const dot = one('.forma-connect-dot'), t = one('.forma-connect-target')?.getBoundingClientRect(), strip = one('.forma-connect-strip') as HTMLElement | null;
    return {
      dot: dot && mid(dot), ends: [...document.querySelectorAll('.forma-connector-end')].map(mid), target: t ? { left: t.left, top: t.top, right: t.right, bottom: t.bottom } : null, hand: !!one('.forma-connector-tools g[data-connector]'),
      strip: strip && strip.offsetWidth > 0 ? strip.textContent : null, box: (one('.forma-connector-words') as HTMLInputElement | null)?.value ?? null,
    };
  },
  /** The boundaries of the map: name, the titles of the Nodes each is round (space/boundaries.ts). */
  /** What the boundaries are asked for by (Command `pitch`). */
  boundaryKeys: (): string[] => boundariesOf(root()).map((b) => b.key),
  boundaries: (): { name: string; nodes: string[] }[] => boundariesOf(root()).map((b) => ({ name: (b.entry.title as string | undefined) ?? '', nodes: b.ids.map(titleOf) })),
  /** The first boundary's name put in the file as another app may have written it. */
  boundaryTitle: (title: string): void => { boundariesOf(root())[0].entry.title = title; sc.render(); },
  /** The boundaries on the page: where each piece is, the name as drawn, its handles, whether it is the selected one. */
  drawnBoundaries: (): { pieces: { left: number; top: number; right: number; bottom: number }[]; name: string; selected: boolean; handles: { end: string; x: number; y: number }[] }[] =>
    [...document.querySelectorAll<SVGGElement>('g[data-frame]')].filter((g) => g.querySelector('rect')).map((g) => ({
      pieces: [...g.querySelectorAll('rect')].map((r) => { const b = r.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; }),
      name: g.querySelector('text')?.textContent ?? '',
      selected: (sc.boundaries as Boundaries).selected?.key === g.dataset.frame,
      handles: [...g.querySelectorAll<SVGCircleElement>('circle')].map((c) => { const b = c.getBoundingClientRect(); return { end: c.dataset.end!, x: b.left + b.width / 2, y: b.top + b.height / 2 }; }),
    })),
  /** The free frames (B4): the name and size as saved, what is in each by its words, its drawn corners and name, its handles, and how many things the drag lights up. */
  freeFrames: (): { id: string; name: string; w: number; h: number; inside: string[]; left: number; top: number; right: number; bottom: number; drawnName: string; handles: { end: string; x: number; y: number }[] }[] =>
    freeFrames(root()).map((t) => {
      const free = sc.freeFrames as FreeFrames, at = savedArea(t), g = document.querySelector<SVGGElement>(`g[data-frame="${t.id}"]`)!, b = g.querySelector('rect')!.getBoundingClientRect();
      return {
        id: t.id, name: t.title ?? '', w: at.w, h: at.h, inside: (free.carried([t.id]) ?? []).filter((x) => x !== t.id).map((x) => (titleOf(x) || x).replace(/^note:/, '')).sort(),
        left: b.left, top: b.top, right: b.right, bottom: b.bottom, drawnName: g.querySelector('text')?.textContent ?? '',
        handles: [...g.querySelectorAll<SVGCircleElement>('circle')].map((c) => { const r = c.getBoundingClientRect(); return { end: c.dataset.end!, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }),
      };
    }),
  /** The outlines that show what a drag would take into a free frame. */
  litFrames: (): number => document.querySelectorAll('.forma-frame-lit rect').length,
  /** The summaries of the map: the words of each one's Node, the titles of the Nodes it is about. */
  summaries: (): { words: string; nodes: string[] }[] => roundsOf(root()).flatMap((b) => (b.topic ? [{ words: b.topic.title ?? '', nodes: b.ids.map(titleOf) }] : [])),
  /** The brackets on the page: where each is, its colour and its handles (while its Node is selected). */
  brackets: (): { left: number; top: number; right: number; bottom: number; colour: string; handles: { end: string; x: number; y: number }[] }[] =>
    [...document.querySelectorAll<SVGPathElement>('g[data-frame] > path')].map((p) => {
      const b = p.getBoundingClientRect();
      return {
        left: b.left, top: b.top, right: b.right, bottom: b.bottom, colour: p.getAttribute('stroke') ?? '',
        handles: [...p.parentElement!.querySelectorAll<SVGCircleElement>('circle')].map((c) => { const r = c.getBoundingClientRect(); return { end: c.dataset.end!, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }),
      };
    }),
  /** The text box a boundary's name is typed in: its text and place; null while none is typed. */
  boundaryInput: (): { value: string; left: number; top: number; right: number; bottom: number } | null => {
    const i = document.querySelector<HTMLInputElement>('.forma-boundary-name'), b = i?.getBoundingClientRect();
    return i && b ? { value: i.value, left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null;
  },
  /** The phone's menu over the selected boundary: what it offers; null while it is away. */
  boundaryMenu: (): string[] | null => {
    const d = [...document.querySelectorAll<HTMLElement>('[aria-label="Boundary"]')].find((x) => x.style.display !== 'none');
    return d ? [...d.querySelectorAll('button')].filter((b) => b.style.display !== 'none').map((b) => b.textContent ?? '') : null;
  },
  /** Gives the tag [name] to the topics titled [titles], as one undo step (seeding tags a test needs). */
  tagNodes(titles: string[], name: string): void { host.setTagOn(titles.map(idOf), name, true); },
  /** The tags of the topic titled [title] as saved (XMind's labels field). */
  labels(title: string): string[] { return (findTopic(root(), idOf(title))?.labels as string[] | undefined) ?? []; },
  whenOfTitle(title: string): unknown { return findTopic(root(), idOf(title))?.formaDate ?? null; },
  /** The day of the Node titled [title] as the file has it, or null. */
  dated(title: string): unknown { return findTopic(root(), idOf(title))?.formaDate ?? null; },
  /** The tag chips drawn on the map for [title]: the tag, the words on the chip, its fill, and whether it sits inside the Node's outline. */
  tagChips(title: string): { name: string; text: string; fill: string; inside: boolean }[] {
    const g = document.querySelector(`g[data-id="${idOf(title)}"]`) as SVGGElement;
    const outline = g.querySelector('rect')!.getBoundingClientRect();
    return (Array.from(g.querySelectorAll('rect[data-forma="tag"]')) as SVGRectElement[]).map((p) => {
      const r = p.getBoundingClientRect();
      return {
        name: p.dataset.tag ?? '', text: p.nextElementSibling?.textContent ?? '', fill: p.getAttribute('fill') ?? '',
        inside: r.left >= outline.left - 0.5 && r.right <= outline.right + 0.5 && r.top >= outline.top - 0.5 && r.bottom <= outline.bottom + 0.5,
      };
    });
  },
  /** The text drawn in the Node titled [title]: its pieces with their look, and whether they all sit inside its outline. */
  drawn(title: string): { pieces: { text: string; weight: string; style: string; decoration: string; fill: string }[]; inside: boolean; bars: number } {
    const g = document.querySelector(`g[data-id="${idOf(title)}"]`) as SVGGElement;
    const outline = g.querySelector('rect')!.getBoundingClientRect();
    const texts = Array.from(g.querySelectorAll('text'));
    const rich = g.querySelector('.fn-title');
    if (rich) {
      // Drawn by the note renderer: each run of text with the look the page gives it.
      const walk = document.createTreeWalker(rich, NodeFilter.SHOW_TEXT), runs: Text[] = [];
      while (walk.nextNode()) if (walk.currentNode.textContent!.trim() !== '') runs.push(walk.currentNode as Text);
      return {
        pieces: runs.map((t) => {
          const cs = getComputedStyle(t.parentElement!);
          return { text: t.textContent!.trim(), weight: cs.fontWeight, style: cs.fontStyle === 'normal' ? '' : cs.fontStyle, decoration: cs.textDecorationLine === 'none' ? '' : cs.textDecorationLine, fill: cs.color };
        }),
        inside: runs.every((t) => { const range = document.createRange(); range.selectNodeContents(t); const r = range.getBoundingClientRect(); return r.left >= outline.left - 1 && r.right <= outline.right + 1 && r.top >= outline.top - 1 && r.bottom <= outline.bottom + 1; }),
        bars: rich.querySelectorAll('mark').length,
      };
    }
    return {
      pieces: texts.map((t) => ({
        text: t.textContent ?? '', weight: t.getAttribute('font-weight') ?? '', style: t.getAttribute('font-style') ?? '',
        decoration: t.getAttribute('text-decoration') ?? '', fill: t.getAttribute('fill') ?? '',
      })),
      inside: texts.every((t) => { const r = t.getBoundingClientRect(); return r.left >= outline.left - 1 && r.right <= outline.right + 1; }),
      bars: g.querySelectorAll('rect').length - 1,
    };
  },
  /**
   * Pairs of drawn groups whose boxes overlap: the central map, and each floating note or map as one group.
   * Empty when everything on the canvas keeps clear of everything else.
   */
  overlaps(): string[] {
    const boxes = sc.boxes as { id: string; parentId: string | null; x: number; y: number; w: number; h: number }[];
    const byId = new Map(boxes.map((b) => [b.id, b]));
    const group = (b: { id: string; parentId: string | null }): string => {
      let t = b;
      while (t.parentId && byId.has(t.parentId)) t = byId.get(t.parentId)!;
      return titleOf(t.id);
    };
    const out = new Set<string>();
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (group(a) === group(b)) continue;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.add([group(a), group(b)].sort().join(' x '));
    }
    return [...out];
  },
  /** The left edge and top of Node [id]'s drawn box (map units), null when it is not drawn. */
  boxCorner: (id: string): { x: number; y: number } | null => { const b = (sc.boxes as { id: string; x: number; y: number }[]).find((x) => x.id === id); return b ? { x: b.x, y: b.y } : null; },
  /** The map's pan and zoom, to see whether a drag moved it. */
  viewport: (): { tx: number; ty: number; scale: number } => ({ tx: sc.tx as number, ty: sc.ty as number, scale: sc.scale as number }),
  /**
   * Opens the quick capture panel for this open map, as the plugin does when the master map is open: saving goes
   * through the view (one undo step). [recent]: branch ids used lately.
   */
  openCapture(recent: string[] = [], withFiles = false, initial = '', day?: string): void {
    const xv = view as unknown as {
      branchItems(): never[];
      captureHere(t: string, b: string | null, tags: string[], priority: number, time?: Timed): { capture: MapCapture; path: string } | null;
      uncaptureHere(c: MapCapture): boolean;
    };
    // Files chosen in the panel are saved into the fake vault as the plugin saves them (attachment folder).
    const svc: AttachServices = {
      state: () => 'ok',
      save: async (name, bytes) => { const path = `Attachments/${name}`; vault.files.set(path, bytes); return { path, line: `![[${name}]]`, embed: { target: name } }; },
      askLarge: async () => true,
    };
    new CapturePanel(leaf.app as never, {
      items: xv.branchItems(),
      recent,
      key: 'smoke-map',
      initial,
      ...(day ? { when: day.includes('W') ? { in: day } : { start: day, end: day } } : {}),
      today: () => '2026-12-24', // a Thursday
      clock: () => ({ now: 10, start: 0 }),
      ...(withFiles ? { pictures: { url: () => null, natural: () => null }, pastePictures: (fs: File[]) => linesFor(svc, incomingFiles(fs, new Date()), 'Map.forma', (m) => { notices.push(m); }) } : {}),
      otherTags: async () => ['Waiting', 'Home'],
      existing: {
        master: 'Map.forma',
        entries: () => (sc as unknown as { linkFiles: LinkFiles }).linkFiles.index.searchEntries(),
        open: (file: string, id: string) => { notices.push(`Open ${file} ${titleOf(id)}`); },
      },
      links: captureLinks((sc as unknown as { vaultPlatform: VaultPlatform }).vaultPlatform, (sc as unknown as { linkFiles: LinkFiles }).linkFiles.index, 'Map.forma'),
      onSave: async (t, b, tags, priority, time) => {
        const r = xv.captureHere(t, b?.id ?? null, tags, priority, time);
        if (r) {
          lastCapture = () => xv.uncaptureHere(r.capture);
          if (!time?.hour) notices.push(`Added to ${r.path}`);
          // With an hour, the plugin's own notice and the hour into the Daywheel.
          else await captureSaved({ file: 'Map.forma', capture: r.capture, where: r.path, titleNow: () => titleNow(stores, 'Map.forma', r.capture.id), undo: async () => xv.uncaptureHere(r.capture), open: () => {} }, time, sharedDays, 0, '2026-12-24');
        }
        return r !== null;
      },
    }).open();
  },
  /** Closes the open capture panel (what Escape does in Obsidian, whose modal keys the fake has none of). */
  closeCapture(): void { openModals[openModals.length - 1]?.close(); },
  /** Android's back button: Obsidian closes the window of its own that was opened last (a Pitch has one, not seen). */
  androidBack(): void { openModals[openModals.length - 1]?.close(); },
  /** How many windows of Obsidian's are open. */
  openWindows: (): number => openModals.length,
  /** The Daywheel's file of [day] as it is written, or null. */
  dayFile: (day: string): unknown => { const text = dayFiles.get(`planner/${day}.json`); return text === undefined ? null : JSON.parse(text); },
  /** The capture notice's Undo. */
  undoCapture(): boolean { return lastCapture ? lastCapture() : false; },
  /** The capture panel as it shows: the chip's text, the @ list rows (title + path), the tag chips, and whether it is open. */
  capturePanel(): { open: boolean; chip: string; tags: string[]; priority: string; when: string; marked: string; repeat: boolean; rows: string[]; text: string; bar: string[]; pictures: number } {
    const el = document.querySelector('.forma-capture') as HTMLElement | null;
    if (!el || !el.isConnected) return { open: false, chip: '', tags: [], priority: '', when: '', marked: '', repeat: false, rows: [], text: '', bar: [], pictures: 0 };
    const list = el.querySelector('.forma-capture-list') as HTMLElement;
    return {
      open: true,
      chip: (el.querySelector('.forma-capture-chip-label')?.textContent ?? ''),
      tags: [...el.querySelectorAll('.forma-capture-tag')].map((c) => (c as HTMLElement).dataset.tag ?? ''),
      priority: el.querySelector('.forma-capture-priority')?.textContent ?? '',
      when: el.querySelector('.forma-capture-when')?.textContent ?? '',
      marked: el.querySelector('.forma-when-word')?.textContent ?? '',
      repeat: (el.querySelector('.forma-capture-repeat') as HTMLElement | null)?.style.display === '',
      rows: list.style.display === 'none' ? [] : [...list.querySelectorAll('.forma-capture-row')].map((r) => r.textContent ?? ''),
      text: el.querySelector('.forma-capture-editor .fn-editor')?.textContent ?? '',
      bar: [...el.querySelectorAll('.forma-capture-bar button')].map((b) => b.textContent ?? ''),
      pictures: el.querySelectorAll('.forma-capture-editor .fn-editor > :is(.fn-pic, .fn-embed)').length,
    };
  },
  /** The note of the topic titled [title] (a captured thought's lines), or null when there is no such topic. */
  topicNote(title: string): string | null {
    const find = (t: RawTopic): RawTopic | null => (t.title === title ? t : attached(t).map(find).find((x) => x) ?? null);
    const t = find(root());
    return t ? noteOf(t) : null;
  },
  /** Gives the Node titled [title] the note [text] (one undo step); an empty text takes the note away. */
  setNoteOf(title: string, text: string): void {
    const id = idOf(title);
    host.change(() => { const t = findTopic(root(), id); if (t) setNote(t, text); return id; });
  },
  /** The page icon drawn on the Node titled [title]: where it is on screen and whether it sits inside the Node's outline; null when it has none. */
  noteMark(title: string): { x: number; y: number; w: number; h: number; inside: boolean } | null {
    const g = document.querySelector(`g[data-id="${idOf(title)}"]`);
    const icon = g?.querySelector('[data-forma="note-mark"]');
    if (!g || !icon) return null;
    const r = icon.getBoundingClientRect(), box = (g.querySelector('rect') as SVGRectElement).getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, inside: r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom };
  },
  /** The note window of a Node as it is on screen now, or null when none is open. */
  preview(): { id: string; title: string; text: string; x: number; y: number; w: number; h: number; tables: number; strong: number; boxes: number; scrolls: boolean } | null {
    const el = document.querySelector('.fn-preview') as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      id: el.dataset.id ?? '', title: el.querySelector('.fn-preview-title')?.textContent ?? '', text: el.querySelector('.fn-note')?.textContent ?? '',
      x: r.left, y: r.top, w: r.width, h: r.height, tables: el.querySelectorAll('table').length, strong: el.querySelectorAll('strong').length,
      boxes: el.querySelectorAll('.fn-box').length, scrolls: el.scrollHeight > el.clientHeight + 1,
    };
  },
  /** The open search box (a dialog with a text field): its placeholder and what it lists for [query], as each row reads. Null when none is open. */
  suggest(query: string): { placeholder: string; rows: string[] } | null {
    const box = searchBox(query);
    return box && { placeholder: box.input.placeholder, rows: box.rows.map((r) => r.textContent ?? '') };
  },
  /** Picks row [i] of what the open search box lists for [query], as a tap does; then it closes. */
  choose(query: string, i: number): void {
    const box = searchBox(query);
    if (!box) throw new Error('no search box is open');
    box.rows[i].click();
  },
  /** Screen centre of the selected note's round width handle (phones), or null when none is drawn. */
  handle(): { x: number; y: number } | null {
    const h = document.querySelector('[data-forma="note-handle"]') as SVGCircleElement | null;
    if (!h) return null;
    const r = h.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /** Screen rectangle of topic [title]. */
  rect(title: string): { left: number; top: number; right: number; bottom: number } {
    const r = (document.querySelector(`g[data-id="${idOf(title)}"] rect`) as SVGRectElement).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  },
  /** The edge of Node [title]'s box: 'full' selected, 'pale' selected as a card in a box beside its branch, 'none' neither. */
  edge(title: string): string {
    const r = document.querySelector(`g[data-id="${idOf(title)}"] rect`)!;
    return r.getAttribute('stroke') !== '#2f80ed' ? 'none' : r.hasAttribute('stroke-opacity') ? 'pale' : 'full';
  },
  /**
   * Where Node [title] is on screen by the layout and the view (as [rect] reads it from its element), whether or not it is
   * drawn: only what is near the screen has an element (docs/design/draw-visible.md).
   */
  laidOut(title: string): { left: number; top: number; right: number; bottom: number } {
    const b = (sc.boxes as { id: string; x: number; y: number; w: number; h: number }[]).find((x) => x.id === idOf(title))!;
    const svg = v.contentEl.querySelector('svg')!.getBoundingClientRect();
    const { tx, ty, scale } = (sc.viewport as Viewport).pan;
    return { left: svg.left + tx + b.x * scale, top: svg.top + ty + b.y * scale, right: svg.left + tx + (b.x + b.w) * scale, bottom: svg.top + ty + (b.y + b.h) * scale };
  },
  /**
   * What should be seen on screen but has no element (docs/design/draw-visible.md): the boxes that meet the screen, and
   * the lines ('line ' and the child's id) whose outline meets it. Empty when nothing is missing.
   */
  blank(): string[] {
    const boxes = sc.boxes as { id: string; parentId: string | null; x: number; y: number; w: number; h: number; depth: number; side: number }[];
    const view = (sc.viewport as Viewport).visible({ w: v.contentEl.clientWidth, h: v.contentEl.clientHeight });
    const byId = new Map(boxes.map((b) => [b.id, b]));
    const kids = [...(sc.world as SVGGElement).children] as SVGElement[];
    const groups = new Set(kids.filter((c) => c.tagName === 'g').map((c) => c.dataset.id));
    const lines = new Set(kids.filter((c) => c.tagName === 'path').map((c) => c.dataset.id));
    // What the canvas of the far look paints (V4c) is drawn there, box and line, while the canvas shows.
    if (map.far().shown) for (const id of (sc.drawing as { painted: ReadonlySet<string> }).painted) { groups.add(id); lines.add(id); }
    const out: string[] = [];
    for (const b of boxes) {
      if (meets(view, b) && !groups.has(b.id)) out.push(b.id);
      const p = b.parentId ? byId.get(b.parentId) : undefined;
      if (p && meets(view, lineBounds(b, p, FOLD_DISTANCE)) && !lines.has(b.id)) out.push(`line ${b.id}`);
    }
    return out;
  },
  /**
   * The far look (V4c, space/farcanvas.ts): how many boxes the canvas paints now, whether the canvas shows, and for Node
   * [title] whether it is one of them and whether the canvas has paint where its first line of words is (null: no title).
   */
  far(title?: string): { painted: number; shown: boolean; mine: boolean | null; ink: boolean | null } {
    const painted = (sc.drawing as { painted: ReadonlySet<string> }).painted;
    const el = v.contentEl.querySelector('canvas.fn-far') as HTMLCanvasElement | null;
    const shown = !!el && el.style.display !== 'none' && el.width > 0;
    if (title === undefined) return { painted: painted.size, shown, mine: null, ink: null };
    const b = (sc.boxes as { id: string; x: number; y: number; depth: number }[]).find((x) => x.id === idOf(title))!;
    let ink = false;
    if (shown) {
      const f = font(b.depth), { tx, ty, scale } = (sc.viewport as Viewport).pan;
      const ratio = el!.width / el!.clientWidth;
      const px = Math.round((tx + (b.x + f.padX + 2) * scale) * ratio), py = Math.round((ty + (b.y + f.padY + f.size * 0.6) * scale) * ratio);
      const d = el!.getContext('2d')!.getImageData(Math.max(0, px - 1), Math.max(0, py - 1), 3, 3).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink = true;
    }
    return { painted: painted.size, shown, mine: painted.has(b.id), ink };
  },
  /**
   * A board or Sprint box seen from far (G3, src/space/ghost.ts): painted as its grey outline or not, built (an element on
   * the page) or not, how many parts its outline has, and the canvas's pixels (r, g, b, a) at its page colour (a spot no
   * part covers), at its first word bar and at its first coloured dot ([] when the canvas is hidden).
   */
  grey(id: string): { painted: boolean; built: boolean; ghost: { cards: number; bars: number; dots: number; edges: number; fills: number } | null; paper: number[]; bar: number[]; dot: number[]; dotColour: string | null } {
    const b = (sc.boxes as Box[]).find((x) => x.id === id)!;
    const objects = kinds.registry as { ghost(b: Box): { cards: number[]; bars: number[]; dots: number[]; edges: number[]; fills: number[]; colours: string[] } | null };
    const g = objects.ghost(b);
    const painted = (sc.drawing as { painted: ReadonlySet<string> }).painted.has(id);
    const built = !!document.querySelector(`[data-local-board="${id}"], [data-sprint-box="${id}"]`);
    const el = v.contentEl.querySelector('canvas.fn-far') as HTMLCanvasElement | null;
    const shown = !!el && el.style.display !== 'none' && el.width > 0;
    const px = (x: number, y: number): number[] => {
      if (!shown) return [];
      const { tx, ty, scale } = (sc.viewport as Viewport).pan;
      const ratio = el!.width / el!.clientWidth;
      return [...el!.getContext('2d')!.getImageData(Math.round((tx + x * scale) * ratio), Math.round((ty + y * scale) * ratio), 1, 1).data];
    };
    let paper: number[] = [];
    if (g) {
      // A spot inside the frame that no part of the outline covers (nor comes near).
      const near = (x: number, y: number): boolean => [g.fills, g.cards, g.bars].some((l) => { for (let i = 0; i < l.length; i += 4) if (x > l[i] - 6 && x < l[i] + l[i + 2] + 6 && y > l[i + 1] - 6 && y < l[i + 1] + l[i + 3] + 6) return true; return false; })
        || (() => { for (let i = 0; i < g.edges.length; i += 5) if (x > g.edges[i] - 6 && x < g.edges[i] + g.edges[i + 2] + 6 && y > g.edges[i + 1] - 6 && y < g.edges[i + 1] + g.edges[i + 3] + 6) return true; return false; })();
      outer: for (let y = 16; y < b.h - 16; y += 8) for (let x = 16; x < b.w - 16; x += 8) if (!near(x, y)) { paper = px(b.x + x, b.y + y); break outer; }
    }
    return {
      painted, built,
      ghost: g && { cards: g.cards.length / 4, bars: g.bars.length / 4, dots: g.dots.length / 4, edges: g.edges.length / 5, fills: g.fills.length / 4 },
      paper,
      bar: g && g.bars.length ? px(b.x + g.bars[0] + g.bars[2] / 2, b.y + g.bars[1] + g.bars[3] / 2) : [],
      dot: g && g.dots.length ? px(b.x + g.dots[0], b.y + g.dots[1]) : [],
      dotColour: g && g.dots.length ? g.colours[g.dots[3]] ?? null : null,
    };
  },
  /** The page's theme: light or dark (the Obsidian colours the plugin reads), and Obsidian's css-change event. */
  theme(light: boolean): void {
    const s = document.body.style;
    for (const [k, l, d] of [['--text-normal', '#222', '#ddd'], ['--text-muted', '#555', '#aaa'], ['--background-primary', '#ffffff', '#111'], ['--background-secondary', '#f2f2f2', '#1c1c1c']]) s.setProperty(k, light ? l : d);
    document.body.style.background = light ? '#fff' : '#111';
    map.cssChange();
  },
  /** The view at [scale] with the map point [x], [y] (content units) in its middle. */
  centreAt(x: number, y: number, scale: number): void {
    map.look(x - v.contentEl.clientWidth / 2 / scale, y - v.contentEl.clientHeight / 2 / scale, scale);
  },
  /** The view at [scale] with Node [title] in its middle (by the layout: it need not be drawn). */
  lookAt(title: string, scale = 1): void {
    const b = (sc.boxes as { id: string; x: number; y: number; w: number; h: number }[]).find((x) => x.id === idOf(title))!;
    map.look(b.x + b.w / 2 - v.contentEl.clientWidth / 2 / scale, b.y + b.h / 2 - v.contentEl.clientHeight / 2 / scale, scale);
  },
  /**
   * [n] Ctrl+wheel steps in and out over the middle of the view, each dispatched as the browser does and timed to the end
   * of the handler plus the frame's style and layout (the sizes read back), in ms.
   */
  zoomStepTimes(n: number, dir = 0): { median: number; worst: number } {
    const el = v.contentEl as HTMLElement;
    const r = el.getBoundingClientRect();
    const times: number[] = [];
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      el.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: dir ? -100 * dir : i % 2 === 0 ? -100 : 100, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
      void el.offsetHeight; // the page's style and layout of this step, as the next frame would do
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return { median: times[times.length >> 1], worst: times[times.length - 1] };
  },
  /** How many Nodes, notes and panels have an element now, and how many the layout has. */
  drawnCount(): { drawn: number; boxes: number } {
    return { drawn: [...(sc.world as SVGGElement).children].filter((c) => c.tagName === 'g' && (c as SVGElement).dataset.id).length, boxes: (sc.boxes as unknown[]).length };
  },
  /** The opacity attribute of the group of the Node titled [title] (Hide Done greys with it); null when none or no element. */
  dimOf(title: string): string | null {
    const g = v.contentEl.querySelector(`g[data-id="${CSS.escape(idOf(title))}"]`);
    return g ? g.getAttribute('opacity') : null;
  },
  /** How many Nodes Hide Done and the filters hide now in the first tab. */
  hiddenCount: (): number => (sc.look as { hiddenCount: number }).hiddenCount,
  /** The opacity of Node [id]'s group and line ('' when not set; null when it has no element). */
  opacityOf(id: string): { group: string | null; line: string | null } {
    const kids = [...(sc.world as SVGGElement).children] as SVGElement[];
    const g = kids.find((c) => c.tagName === 'g' && c.dataset.id === id), l = kids.find((c) => c.tagName === 'path' && c.dataset.id === id);
    return { group: g ? g.style.opacity : null, line: l ? l.style.opacity : null };
  },
  /** The selection box drawn on the map while one is being dragged, or null. */
  boxOverlay(): { left: number; top: number; width: number; height: number } | null {
    const e = v.contentEl.querySelector('[aria-label="Selection box"]') as HTMLElement | null;
    if (!e || !shown(e)) return null;
    const r = e.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  },
  /** Xmind's multi-select mode (the bar is open while it is on). */
  multiMode: (): boolean => host.multiMode,
  /** Turns the multi-select mode on or off, as ⋮ › Multi-select does. */
  setMulti(on: boolean): void { host.multiMode = on; (sc.render as () => void)(); },
  /** The multi-select bar's visible button labels, or null when it is not shown. */
  selectBar(): string[] | null {
    const e = v.contentEl.querySelector('[aria-label="Multi-select bar"]') as HTMLElement | null;
    if (!e || !shown(e)) return null;
    return [...e.querySelectorAll('button')].filter((b) => b.style.display !== 'none').map((b) => b.textContent ?? '');
  },
  /** Selects topics by title, as a menu's Select does. */
  /** Selects these Nodes as a click does: only the selection changed, so the last layout may be drawn again (I4). */
  select(titles: string[]): void { host.selectedIds = titles.map(idOf); (sc.render as (onlySelection: boolean) => void)(true); },
  /** Ctrl+[key] as Obsidian's keymap hands it to the screen, before any listener of the page hears it. */
  appKey(key: string): void {
    const taken = sc.keys as { mods: string[]; key: string; run(e: KeyboardEvent): boolean }[];
    taken.find((k) => k.key === key && k.mods.join() === 'Mod')!.run(new KeyboardEvent('keydown', { key: key.toLowerCase(), ctrlKey: true }));
  },
  /** Selects Nodes by id (a free picture has no title to find it by). */
  selectIds(ids: string[]): void { host.selectedIds = ids; (sc.render as (onlySelection: boolean) => void)(true); },
  /** How many times the map was laid out since it opened (a click lays nothing out, I4). */
  layouts: (): number => (sc.drawing as { layouts: number }).layouts,
  /** What the draw check found since the last call (and forgets it), see drawProblems above. */
  drawProblems: (): string[] => drawProblems.splice(0),
  /** How many times a snapshot of a map was found different from the map since the last call (the fuse; it must stay 0). */
  fuseTrips(): number { const n = fuse.trips; fuse.trips = 0; return n; },
  /**
   * Runs [f] and counts the times the whole map was made into text or read from text meanwhile (JSON.stringify giving, or
   * JSON.parse given, more than FUSE_SMALL characters): what an edit does before its frame (docs/design/undo-save-shared.md,
   * section 8). The fuse's own comparison is off meanwhile: it is counted apart (one edit in twenty of a big map).
   */
  bigJsonIn(f: () => void): { stringify: number; parse: number } {
    const out = { stringify: 0, parse: 0 };
    const stringify = JSON.stringify, parse = JSON.parse, mode = fuse.mode;
    JSON.stringify = ((...a: Parameters<typeof JSON.stringify>) => {
      const text = stringify(...a) as string | undefined;
      if (typeof text === 'string' && text.length > FUSE_SMALL) out.stringify++;
      return text;
    }) as typeof JSON.stringify;
    JSON.parse = ((...a: Parameters<typeof JSON.parse>) => {
      if (typeof a[0] === 'string' && a[0].length > FUSE_SMALL) out.parse++;
      return parse(...a) as unknown;
    }) as typeof JSON.parse;
    fuse.mode = 'off';
    try { f(); } finally { JSON.stringify = stringify; JSON.parse = parse; fuse.mode = mode; }
    return out;
  },
  /**
   * Counts the elements the page makes with createElementNS (the map's SVG) from now on; elementsCounted says how many. The draw
   * check is off meanwhile: it builds fresh elements to compare with.
   */
  countElements(): void { elementsMade = 0; (sc.drawing as Checked).check = null; },
  elementsCounted(): number {
    const n = elementsMade ?? 0;
    elementsMade = null;
    if (drawCheckOn) (sc.drawing as Checked).check = checkInto('tab 1');
    return n;
  },
  /** The central Node's id. */
  rootId: (): string => root().id,
  /** The title of the Node with this id, as the checks name it (a note box: `note:` and its first line). */
  titleOfId: (id: string): string => titleOf(id),
  /**
   * Marks every element of the map on the page now (I2): an element that a later draw keeps still has the mark, one built
   * again has none. keptMarks says, of the elements on the page then, which have it and which do not (as "g <title>" or "path <title>").
   */
  markDrawn(): number {
    const els = [...(sc.world as SVGGElement).children] as (Element & { formaKept?: boolean })[];
    for (const el of els) el.formaKept = true;
    return els.length;
  },
  keptMarks(): { kept: string[]; made: string[] } {
    const kept: string[] = [], made: string[] = [];
    for (const el of [...(sc.world as SVGGElement).children] as (SVGElement & { formaKept?: boolean })[]) {
      const id = el.dataset.id;
      (el.formaKept ? kept : made).push(`${el.tagName.toLowerCase()} ${id ? titleOf(id) : '-'}`);
    }
    return { kept, made };
  },
  selected: (): string[] => host.selectedIds.map(titleOf),
  menu: (): unknown[] | null => { const m = openMenu(); return m ? menuData(m) : null; },
  menuCount: (): number => menus.length,
  /** The open menu's item titled [title], in the menu or in one of its submenus; null when there is none. */
  menuItem(title: string): unknown {
    const m = openMenu();
    type Entry = '---' | { title: string; sub?: Entry[] };
    const find = (items: Entry[]): Entry | null => {
      for (const i of items) {
        if (i === '---') continue;
        const hit = i.title === title ? i : i.sub ? find(i.sub) : null;
        if (hit) return hit;
      }
      return null;
    };
    return m ? find(menuData(m) as Entry[]) : null;
  },
  /**
   * Clicks the open menu's item at [path] (a submenu's title, then the item), then the menu hides. A first title that is
   * not on the menu itself is looked for under More, Branch and Turn into, where what has a key, what folds and the other forms are (where each item
   * sits is checked on its own, smoke/map.mjs).
   */
  pick(path: string[]): void {
    const m = openMenu();
    if (!m) throw new Error('no menu is open');
    let items = m.items;
    let item: MenuItem | undefined;
    for (const t of path) {
      const named = (i: MenuItem | null): i is MenuItem => !!i && i.title === t;
      if (!item && !items.find(named)) items = m.items.flatMap((i) => (i && ['More', 'Branch', 'Turn into'].includes(i.title ?? '') ? i.submenu?.items ?? [] : []));
      item = items.find(named);
      if (!item) throw new Error(`no menu item "${t}" in ${JSON.stringify(menuData(m))}`);
      if (item.submenu) items = item.submenu.items;
    }
    item!.click?.();
    m.hide();
  },
  closeMenu(): void { openMenu()?.hide(); },
  /**
   * The context menu at [x, y], fired after the button is up (Windows' order, the user's desktop). Chromium on
   * Linux fires it on the press, which the view ignores while a press is in progress.
   */
  contextMenu(x: number, y: number, mods: { ctrl?: boolean; button?: number } = {}): void {
    const target = document.elementFromPoint(x, y) ?? v.contentEl;
    target.dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, bubbles: true, cancelable: true, button: mods.button ?? 2, ctrlKey: !!mods.ctrl }));
  },
  /** Presses a key the view registered on its scope (Mod+C, Mod+V…); false if the view let it through. */
  key(mod: string, key: string): boolean {
    const k = v.scope.keys.find((x) => x.mods.includes(mod as never) && x.key === key);
    if (!k) throw new Error(`no scope key ${mod}+${key}`);
    return runScopeKey(k);
  },
  /** Presses a scope key with exactly these modifiers (none for a bare Tab); false if the view let it through. */
  scopeKey(mods: string[], key: string): boolean {
    const k = v.scope.keys.find((x) => x.key === key && x.mods.length === mods.length && mods.every((m) => x.mods.includes(m as never)));
    if (!k) throw new Error(`no scope key ${mods.join('+')} ${key}`);
    return runScopeKey(k);
  },
  /** The view's undo, however it is reached (the Undo button hides while a box is open, Ctrl+Z goes to the box). */
  undo(): void { host.undo(); },
  redo(): void { host.redo(); },
  /** Gives the map the keyboard, as a click on it does. */
  focus(): void { v.contentEl.focus(); },
  /** A page on the web with this title; [hold]: answers wait until webRelease(). */
  webPage(url: string, title: string, hold = false): void { web.titles[url] = title; web.hold = hold; },
  webRelease(): void { web.hold = false; for (const ok of web.waiting.splice(0)) ok(); },
  webAsked: (): string[] => [...web.asked],
  linkTitles(on: boolean): void { setLinkTitles(() => on); },
  doorsIntoPage(on: boolean): void { setDoorsIntoPage(() => on); },
  setClipboard(t: string): void { clip = t; clipHtml = ''; clipImage = null; clipFiles = []; writtenImage = null; },
  /** The picture Forma put on the clipboard with its text (base64 of a PNG, size and type), or null. */
  copiedImage: (): { type: string; bytes: number } | null => (writtenImage ? { type: writtenImage.type, bytes: writtenImage.bytes.length } : null),
  copiedImageData: (): string | null => (writtenImage ? btoa(Array.from(writtenImage.bytes, (b) => String.fromCharCode(b)).join('')) : null),
  /** Puts files on the system clipboard (a screen recording copied in Snipping Tool): no text, nothing the async API can read. */
  setClipboardFiles(files: { name: string; type: string; bytes: number[] }[]): void {
    clip = ''; clipHtml = ''; clipImage = null;
    clipFiles = files.map((f) => ({ ...f, bytes: new Uint8Array(f.bytes) }));
  },
  /** Puts text and its HTML on the system clipboard, as OneNote, Word or a browser copies. */
  setClipboardHtml(html: string, text: string): void { clip = text; clipHtml = html; clipImage = null; clipFiles = []; },
  clipboardHtml: (): string => clipHtml,
  /** Puts a picture on the system clipboard, as a screenshot would (base64 of the file). */
  setClipboardImage(type: string, base64: string): void { clipImage = { type, bytes: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) }; clip = ''; clipHtml = ''; clipFiles = []; },
  /** OneNote's copy of pictures: the HTML that holds them, and one bitmap of the lot beside it. */
  setClipboardPictures(html: string, base64: string): void { clip = ''; clipHtml = html; clipImage = { type: 'image/png', bytes: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) }; clipFiles = []; },
  /** The vault's files: path → size. */
  vaultFiles: (): Record<string, number> => Object.fromEntries([...vault.files].map(([p, b]) => [p, b.length])),
  /** Puts a file in the vault (as if it were synced in). */
  vaultPut(p: string, bytes: number[]): void { vault.files.set(p, new Uint8Array(bytes)); },
  /** A book with a cover in Attachments, and the progress file a phone wrote for it: [percent] of it, yesterday. */
  vaultBook(name: string, percent: number): void {
    const words = (n: number): string => page(`<h1>Chapter ${n}</h1>${'<p>The keeper of the clocks walked by the sea and counted the waves.</p>'.repeat(40)}`);
    const bytes = makeBook({ files: { 'c1.xhtml': words(1), 'c2.xhtml': words(2), 'dot.png': DOT }, metadata: '<meta name="cover" content="dot.png"/>' });
    vault.files.set(`Attachments/${name}`, bytes);
    const read = { md5: md5(bytes), title: name, author: null, percent, lastRead: new Date(Date.now() - 86400000).toISOString(), finished: false, href: 'OPS/c2.xhtml', spine: 2, progression: 0.5 };
    vault.files.set('Attachments/.reading/progress-phone.json', new TextEncoder().encode(JSON.stringify({ format: 'reading-app-progress', version: 1, books: [read] })));
  },
  handed: (): string[] => handed,
  /** A file of the vault is deleted, as from Obsidian's file list. */
  vaultDelete: (p: string): Promise<void> => vault.trash(new TFile(p)),
  vaultBytes: (p: string): number[] | null => { const b = vault.files.get(p); return b ? [...b.slice(0, 16)] : null; },
  /** Every open dialog's buttons (data-action), and a way to press one. */
  dialogs: (): { text: string; actions: string[] }[] => [...openModals.map((d) => d.contentEl), ...plainDialogs()].map((el) => ({ text: el.textContent ?? '', actions: [...el.querySelectorAll('button')].map((b) => b.dataset.action ?? '') })),
  pressDialog(action: string): void { (lastDialog().querySelector(`button[data-action="${action}"]`) as HTMLElement).click(); },
  /** Taps the dim backdrop of the open plain dialog; returns whether it is still open. */
  tapBackdrop(): boolean { const d = lastDialog(); (d.closest('.forma-dialog')!.querySelector('.modal-bg') as HTMLElement).click(); return d.isConnected; },
  /** Whether a plain search box (a dialog with a text field) is open. */
  searchOpen: (): boolean => !!plainDialogs().pop()?.querySelector('input'),
  /** The pictures drawn in note [id]: their address loaded, their size on screen (CSS px). */
  pictures(id: string): { src: string; loaded: boolean; w: number; h: number; alt: string }[] {
    return [...document.querySelectorAll(`g[data-id="${id}"] img.fn-img`)].map((i) => {
      const img = i as HTMLImageElement;
      const r = img.getBoundingClientRect();
      return { src: img.getAttribute('src') ?? '', loaded: img.complete && img.naturalWidth > 0, w: r.width, h: r.height, alt: img.alt };
    });
  },
  /** The file cards (video, audio, PDF, other files) drawn in note [id]: icon, name, detail line, what a click does, size on screen. */
  cards(id: string): { icon: string; name: string; detail: string; href: string | null; play: string | null; w: number; h: number; x: number; y: number }[] {
    return [...document.querySelectorAll(`g[data-id="${id}"] .fn-card`)].map((e) => {
      const r = e.getBoundingClientRect();
      return { icon: e.querySelector('.fn-ic')?.textContent ?? '', name: e.querySelector('.fn-cn')?.textContent ?? '', detail: e.querySelector('.fn-cd')?.textContent ?? '',
        href: e.getAttribute('data-href'), play: e.getAttribute('data-play'), w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  },
  /** The open video or audio player (the HTML layer over the map): its element, source, rectangle on screen, and the card under it. */
  player(): { kind: string; tag: string; src: string; x: number; y: number; w: number; h: number; text: string } | null {
    const p = document.querySelector('.fn-player') as HTMLElement | null;
    if (!p) return null;
    const r = p.getBoundingClientRect();
    const media = p.querySelector('video,audio');
    return { kind: p.getAttribute('data-player') ?? '', tag: media?.tagName.toLowerCase() ?? '', src: media?.getAttribute('src') ?? '', x: r.left, y: r.top, w: r.width, h: r.height, text: p.textContent ?? '' };
  },
  /** Anything playing in the page (a detached player would keep sounding): how many media elements exist anywhere. */
  mediaElements: (): number => document.querySelectorAll('video,audio').length,
  /** A file pasted into the page (like Ctrl+V of files copied in a file manager). */
  pasteFile(name: string, type: string, bytes: number[]): void {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], name, { type }));
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  },
  /** Gray cards of note [id]: their text and size. */
  missing(id: string): { text: string; w: number; h: number }[] {
    return [...document.querySelectorAll(`g[data-id="${id}"] .fn-missing`)].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent ?? '', w: r.width, h: r.height }; });
  },
  /** Ids of the floating notes, in order. */
  noteIds: (): string[] => ((root().children?.detached ?? []) as RawTopic[]).filter((t) => isNoteAt(root(), t.id)).map((t) => t.id),
  /**
   * The free pictures (docs/design/free-attachments.md): id, line, stored corner, the screen rectangle of what is drawn, and
   * whether the picture is drawn (an <image>) or is the gray card of a file the vault lacks.
   */
  freePictures(): { id: string; title: string; position: { x: number; y: number }; rect: { x: number; y: number; w: number; h: number } | null; image: boolean; missing: string | null; card: { icon: string; name: string; detail: string; play: string | null } | null }[] {
    return ((root().children?.detached ?? []) as RawTopic[]).filter((t) => t.formaFile).map((t) => {
      const g = document.querySelector(`g[data-id="${t.id}"]`);
      const face = g?.querySelector('[data-forma="file-face"]') as SVGGraphicsElement | null;
      // (a cropped picture's window is as big as what shows; its picture inside it is the whole one, clipped)
      const r = (g?.querySelector(':scope > rect') as SVGGraphicsElement | null)?.getBoundingClientRect();
      return {
        id: t.id, title: t.title ?? '', position: { ...(t.position as { x: number; y: number }) },
        rect: r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null,
        image: !!face?.querySelector('image'), missing: g?.querySelector('text')?.textContent ?? null,
        card: (() => {
          const c = g?.querySelector('.fn-card');
          return c ? { icon: c.querySelector('.fn-ic')?.textContent ?? '', name: c.querySelector('.fn-cn')?.textContent ?? '', detail: c.querySelector('.fn-cd')?.textContent ?? '', play: c.getAttribute('data-play') } : null;
        })(),
      };
    });
  },
  /** The picture children (F3): Nodes under a Node that are only a picture: id, parent, line, the screen rectangle drawn, and whether the picture is drawn. */
  childPictures(): { id: string; parent: string; title: string; hasPosition: boolean; rect: { x: number; y: number; w: number; h: number } | null; image: boolean }[] {
    const out: { id: string; parent: string; title: string; hasPosition: boolean; rect: { x: number; y: number; w: number; h: number } | null; image: boolean }[] = [];
    const walk = (p: RawTopic): void => {
      for (const t of attached(p)) {
        if (t.formaFile) {
          const g = document.querySelector(`g[data-id="${t.id}"]`);
          const r = (g?.querySelector(':scope > rect') as SVGGraphicsElement | null)?.getBoundingClientRect();
          out.push({ id: t.id, parent: p.id, title: t.title ?? '', hasPosition: t.position !== undefined, rect: r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null, image: !!g?.querySelector('[data-forma="file-face"] image') });
        }
        walk(t);
      }
    };
    walk(root());
    for (const d of (root().children?.detached ?? []) as RawTopic[]) walk(d);
    return out;
  },
  /**
   * The free video drawn for Node [id]: the screen rectangle of what shows, its first frame (the picture's address, '' while
   * there is none), the centre and size of its ▶, and whether it is (wrongly) a small file card.
   */
  videoOf(id: string): { x: number; y: number; w: number; h: number; frame: string; play: { x: number; y: number; w: number } | null; card: boolean } | null {
    const g = document.querySelector(`g[data-id="${id}"]`);
    const face = g?.querySelector('[data-forma="file-face"][data-play]') as SVGGraphicsElement | null;
    if (!g || !face) return null;
    const r = (g.querySelector(':scope > rect') as SVGGraphicsElement).getBoundingClientRect();
    const b = face.querySelector('[data-video-play]')?.getBoundingClientRect();
    return {
      x: r.left, y: r.top, w: r.width, h: r.height, frame: face.querySelector('image')?.getAttribute('href') ?? '',
      play: b ? { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width } : null, card: !!g.querySelector('.fn-card'),
    };
  },
  /**
   * The video drawn in the note box or Node title [id], or in the phone's note page ('page'): its rectangle on screen, the
   * address of its first frame ('' while none), its ▶, and whether the outline of the box holds it.
   */
  shownVideo(id: string): { x: number; y: number; w: number; h: number; frame: string; play: { x: number; y: number; w: number } | null; inside: boolean } | null {
    const g = document.querySelector(id === 'page' ? '[data-note-page] .fn-page-body' : `g[data-id="${id}"]`);
    const face = g?.querySelector<HTMLElement>('.fn-video');
    if (!g || !face) return null;
    const r = face.getBoundingClientRect(), o = (g.querySelector(':scope > rect') ?? g).getBoundingClientRect();
    const b = face.querySelector('[data-video-play]')?.getBoundingClientRect();
    return {
      x: r.left, y: r.top, w: r.width, h: r.height, frame: face.dataset.poster ?? '',
      play: b && b.width > 0 ? { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width } : null,
      inside: r.left >= o.left - 1 && r.right <= o.right + 1 && r.top >= o.top - 1 && r.bottom <= o.bottom + 1,
    };
  },
  /** The open player: whether it has a × button. */
  playerCloses: (): boolean => !!document.querySelector('.fn-player .fn-pclose'),
  /** The screen centre of a free picture's handle (nw, ne, sw, se; e on a phone), or null when it has none now. */
  handleOf(id: string, grip: string): { x: number; y: number; w: number; h: number } | null {
    const h = document.querySelector(`g[data-id="${id}"] [data-forma="file-handle"][data-grip="${grip}"]`) as SVGGraphicsElement | null;
    if (!h) return null;
    const r = h.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  },
  /** The screen centre of a handle of the box around several selected pictures (nw, ne, sw, se; e on a phone), or null when it has none now. */
  groupHandleOf(grip: string): { x: number; y: number; w: number; h: number } | null {
    const h = document.querySelector(`[data-forma="file-group-handle"][data-grip="${grip}"]`) as SVGGraphicsElement | null;
    if (!h) return null;
    const r = h.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  },
  /** Is the full-screen picture view open, and which picture does it show? */
  pictureView: (): string | null => (document.querySelector('[data-picture-view] img') as HTMLImageElement | null)?.getAttribute('alt') ?? null,
  /** The words of the floating note boxes, in the order they were made. */
  addedTexts: (): string[] => ((root().children?.detached ?? []) as RawTopic[]).map((t) => noteText(t)),
  noteTextOf: (id: string): string => noteText(((root().children?.detached ?? []) as RawTopic[]).find((t) => t.id === id)!),
  /** Writes [text] into floating note [id] (one undo step), as a change from elsewhere would. */
  setNoteBody: (id: string, text: string): void => host.setNoteBody(id, text),
  /** The phone's note page (mapview/notepage.ts), or null when it is closed: the note it shows, its size, its text, its ‹ › buttons. */
  notePage() {
    const sheet = document.querySelector('[data-note-page]') as HTMLElement | null;
    if (!sheet) return null;
    const view = v.contentEl.getBoundingClientRect(), r = sheet.getBoundingClientRect();
    const body = sheet.querySelector('.fn-page-body') as HTMLElement;
    const note = body.querySelector('.fn-note') as HTMLElement | null;
    const btn = (sel: string) => { const b = sheet.querySelector(sel) as HTMLButtonElement; return { text: b.textContent, off: b.disabled || b.offsetParent === null }; };
    return {
      id: sheet.getAttribute('data-note-id'), size: sheet.getAttribute('data-size'), top: r.top - view.top, height: r.height, viewH: view.height,
      label: (sheet.querySelector('.fn-page-label') as HTMLElement).textContent, text: body.textContent, font: note ? parseFloat(getComputedStyle(note).fontSize) : 0,
      prev: btn('.fn-page-nav button:first-child'), next: btn('.fn-page-nav button:last-child'), scroll: body.scrollTop,
      viewer: document.querySelector('[data-picture-view]') !== null, player: sheet.querySelector('[data-player]')?.tagName ?? null,
      back: (sheet.querySelector('.fn-page-back') as HTMLElement).style.display !== 'none',
    };
  },
  /** The zoom of the full-screen picture (1 = fitted to the screen), or null when none is shown. */
  pictureZoom(): number | null {
    const img = document.querySelector('[data-picture-view] img') as HTMLElement | null;
    return img ? Number(/scale\(([\d.]+)\)/.exec(img.style.transform)?.[1] ?? 1) : null;
  },
  /** The screen centre of the [n]th element matching [selector] in the note page (or the whole page, when [text] is given: the one holding it). */
  pagePoint(selector: string, n = 0, text?: string): { x: number; y: number; w: number; h: number } {
    const all = [...document.querySelectorAll(`[data-note-page] ${selector}`)].filter((e) => text === undefined || e.textContent?.includes(text));
    const r = all[n].getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  },
  /** The box of floating note [id] on screen. */
  noteBox(id: string): { left: number; top: number; right: number; bottom: number } {
    const r = (document.querySelector(`g[data-id="${id}"] rect`) as SVGRectElement).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  },
  clipboard: (): string => clip,
  notices: (): string[] => [...notices],
  chip(): { x: number; y: number } | null {
    const b = v.contentEl.querySelector('button[aria-label="Paste options"]') as HTMLElement | null;
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /** The chip's own text. */
  /** The chip's tooltip sources: Obsidian shows aria-label as its own label, so a title attribute would add a second one. */
  chipTooltip: () => { const b = v.contentEl.querySelector('button[aria-label="Paste options"]'); return b ? { label: b.getAttribute('aria-label'), nativeTitle: b.getAttribute('title') } : null; },
  chipText: (): string | null => v.contentEl.querySelector('button[aria-label="Paste options"]')?.textContent?.trim() ?? null,
  /** The open "Paste Options:" row: its label, an icon for each way to paste, and the Set as Default Paste button. */
  pasteRow() {
    const row = v.contentEl.querySelector('[data-forma="paste-options"]') as HTMLElement | null;
    if (!row) return null;
    const at = (b: Element) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; };
    const d = row.querySelector('button[data-action="default"]');
    return {
      label: row.querySelector('[data-role="label"]')?.textContent ?? '',
      modes: [...row.querySelectorAll('button[data-mode]')].map((b) => ({
        mode: (b as HTMLElement).dataset.mode!, nativeTitle: b.getAttribute('title'), icon: (b as HTMLElement).dataset.icon ?? '', title: b.getAttribute('aria-label') ?? '',
        selected: b.getAttribute('aria-pressed') === 'true', isDefault: (b as HTMLElement).dataset.default === 'true', ...at(b),
      })),
      setDefault: d ? { text: d.textContent?.trim() ?? '', ...at(d) } : null,
    };
  },
  /** The phone's dark menus: the visible button labels of the topic menu and of the empty-space menu. */
  pills(): { topic: string[] | null; blank: string[] | null } {
    const pills = [...v.contentEl.children].filter((e) => (e as HTMLElement).style.background === 'rgb(34, 34, 34)') as HTMLElement[];
    const labels = (p: HTMLElement): string[] | null => (shown(p) ? [...p.querySelectorAll('button')]
      .filter((b) => b.style.display !== 'none').map((b) => b.textContent ?? '') : null);
    return { topic: labels(pills[0]), blank: labels(pills[1]) };
  },
  /** The undo / redo buttons, when shown: [undo enabled, redo enabled]. */
  undoButtons(): boolean[] | null {
    // The ones on screen: the bar at the top of the space has its own (grey is aria-disabled, not disabled), the round ones are for a phone.
    const on = (prefix: string): HTMLButtonElement | undefined => [...v.contentEl.querySelectorAll<HTMLButtonElement>(`button[aria-label^="${prefix}"]`)].find((b) => b.offsetParent !== null);
    const u = on('Undo'), r = on('Redo');
    if (!u || !r) return null;
    const enabled = (b: HTMLButtonElement): boolean => !b.disabled && b.getAttribute('aria-disabled') !== 'true';
    return [enabled(u), enabled(r)];
  },
  /** The bottom add bar's buttons: visible and enabled. */
  addBar(): boolean[] | null {
    const s = v.contentEl.querySelector('button[aria-label="Add sibling (Enter)"]') as HTMLButtonElement;
    if (!shown(s.parentElement as HTMLElement)) return null;
    const c = v.contentEl.querySelector('button[aria-label="Add child (Tab)"]') as HTMLButtonElement;
    return [!s.disabled, !c.disabled];
  },
  /** Is the typing bar's round + ↳ ✓ row on screen? (the bar that sits above the keyboard on a phone) */
  typingRound(): boolean {
    const bars = [...v.contentEl.querySelectorAll<HTMLButtonElement>('button[aria-label="Add sibling (Enter)"]')]
      .map((b) => b.parentElement?.parentElement as HTMLElement | null).filter((x): x is HTMLElement => !!x && x.style.justifyContent === 'space-between');
    return bars.some((bar) => shown(bar));
  },
  clickButton(label: string): void {
    const named = [...v.contentEl.querySelectorAll('button')].filter((x) => x.getAttribute('aria-label') === label || x.textContent === label);
    const b = named.find((x) => x.offsetParent !== null) ?? named[0]; // the one on screen first
    if (!b) throw new Error(`no button ${label}`);
    b.click();
  },
  /** The text in the open editor with the focus: a title's text box, or the note editor (its note text). */
  editing: (): string | null => {
    if (document.activeElement instanceof HTMLTextAreaElement) return document.activeElement.value;
    const ed = (sc as unknown as { editing: { editor: { text: string; view: { dom: Element } } | null } }).editing.editor;
    return ed && ed.view.dom === document.activeElement ? ed.text : null;
  },
  /** Is the note editor open (the formatted one, desktop)? */
  noteEditorOpen: (): boolean => document.querySelector('.fn-editor') !== null,
  async saved(): Promise<string> {
    await (sc.store as MapStore | null)?.idle();
    const d = readMap(vault.files.get('Map.forma')!);
    return JSON.stringify(d.sheets);
  },
  /**
   * Opens Map.forma again in a second tab, on the right half of the page (the first tab takes the left half), as
   * Obsidian does for a split or a pop-out window: the same plugin, so the same document (docs/design/file-sync.md).
   */
  async openSecondTab(path = 'Map.forma'): Promise<void> {
    second = new XmindView(leaf as never, stores);
    if (drawCheckOn) ((second.screen as unknown as Record<string, unknown>).drawing as Checked).check = checkInto('tab 2');
    const s = second as unknown as FileView;
    v.containerEl.style.right = '50%';
    Object.assign(s.containerEl.style, { position: 'fixed', top: '0', bottom: '0', left: '50%', right: '0' });
    s.contentEl.style.height = '100%';
    document.body.appendChild(s.containerEl);
    await second.onOpen();
    s.file = new TFile(path) as never;
    await second.onLoadFile(s.file as never);
    // The first tab is half as wide now: it fits the map again, as a resized tab does.
    (sc.viewport as Viewport).unfit();
    (sc.render as () => void)();
    await frames();
  },
  /** Where tab [tab] looks, and a pan and zoom of its own view, as its drag and wheel would make. */
  tabViewport: (tab: 1 | 2): Pan => ({ ...((tab === 1 ? sc : (second!.screen as unknown as Record<string, unknown>)).viewport as Viewport).pan }),
  tabLook(tab: 1 | 2, tx: number, ty: number, scale: number): void {
    ((tab === 1 ? sc : (second!.screen as unknown as Record<string, unknown>)).viewport as Viewport).jumpTo({ tx, ty, scale });
  },
  /** Both tabs closed and opened again from the state each kept, as an update of the plugin does. */
  async reloadTabs(): Promise<void> {
    const tabs = [view, second!];
    const states = tabs.map((t) => t.getState());
    for (const t of tabs) await t.onUnloadFile();
    for (const [i, t] of tabs.entries()) {
      const s = t as unknown as FileView;
      s.file = null;
      await t.setState(states[i], {} as never);
      s.file = new TFile(states[i].file as string) as never;
      await t.onLoadFile(s.file as never);
    }
    await frames();
  },
  /** The name tab [tab] shows (1: the first, 2: the second). */
  tabTitle: (tab: 1 | 2): string => (tab === 1 ? view : second!).getDisplayText(),
  /** What tab [tab] keeps of itself in the layout. */
  tabState: (tab: 1 | 2): Record<string, unknown> => (tab === 1 ? view : second!).getState(),
  /** Opens tab [tab] again from the state kept in the layout, as a restart does. */
  async restoreTab(tab: 1 | 2, state: Record<string, unknown>): Promise<void> { await (tab === 1 ? view : second!).setState(state, {} as never); },
  /** The titles of the tab's own menu, and how often the layout and the tab header were told about a change. */
  paneMenu(tab: 1 | 2): string[] {
    const menu = new Menu();
    (tab === 1 ? view : second!).onPaneMenu(menu as never, 'tab-header');
    return menu.items.filter((i): i is MenuItem => !!i).map((i) => i.title);
  },
  clickPaneItem(tab: 1 | 2, title: string): void {
    const menu = new Menu();
    (tab === 1 ? view : second!).onPaneMenu(menu as never, 'tab-header');
    menu.items.find((i) => i?.title === title)!.click!();
  },
  /** The command "Name this tab…" as the command palette runs it (the tab that has the focus). */
  nameTabCommand(tab: 1 | 2): void { (tab === 1 ? view : second!).nameTab(); },
  headerUpdates: (): number => leaf.headerUpdates,
  layoutSaves: (): number => layoutSaves,
  /** Types [text] into the open "Name this tab" window and presses [action] (save or automatic). */
  nameTabWindow(text: string, action: 'save' | 'automatic'): boolean {
    const d = lastDialog();
    (d.querySelector('input') as HTMLInputElement).value = text;
    (d.querySelector(`button[data-action="${action}"]`) as HTMLElement).click();
    return d.isConnected;
  },
  nameTabWindowText: (): string => (lastDialog().querySelector('input') as HTMLInputElement | null)?.value ?? '',
  /** Moves tab 1's view so the Node [id] fills it (a pan and a zoom), as a drag and a wheel would. */
  centreOn(id: string, scale: number): void {
    const b = (sc.boxes as { id: string; x: number; y: number; w: number; h: number }[]).find((x) => x.id === id)!;
    const W = v.contentEl.clientWidth, H = v.contentEl.clientHeight;
    (sc.viewport as Viewport).jumpTo({ tx: W / 2 - (b.x + b.w / 2) * scale, ty: H / 2 - (b.y + b.h / 2) * scale, scale });
    (sc.applyTransform as () => void)();
  },
  /** Closes the second tab, as Obsidian does when the tab is closed. */
  async closeSecondTab(): Promise<void> {
    if (!second) return;
    await second.onUnloadFile();
    const s = second as unknown as FileView;
    s.closeForTest();
    s.containerEl.remove();
    second = null;
    v.containerEl.style.right = '0';
  },
  /** The titles drawn in tab [tab] (1: the first, 2: the second), in drawing order, from the page itself. */
  drawnTitles(tab: 1 | 2): string[] {
    const el = tab === 1 ? v.contentEl : (second as unknown as FileView).contentEl;
    return [...el.querySelectorAll('g[data-id]')].map((g) => [...g.querySelectorAll(':scope > text')].map((t) => t.textContent).join('')).filter(Boolean);
  },
  /** Where the Node titled [title] is drawn in tab [tab] (screen point, middle of its outline). */
  pointIn(tab: 1 | 2, title: string): { x: number; y: number } {
    const el = tab === 1 ? v.contentEl : (second as unknown as FileView).contentEl;
    const r = (el.querySelector(`g[data-id="${idOf(title)}"] rect`) as SVGRectElement).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /**
   * What Syncthing does with a map open: another device's version replaces Map.forma ([title] renamed to [to]) and
   * the vault says the file changed (main.ts passes that on to the map's store). [event] false: no event comes (an
   * Android phone may send none) and only a check finds it.
   */
  syncIn(title: string, to: string, event = true): void {
    const d = readMap(vault.files.get('Map.forma')!);
    const t = findTopic(d.sheets[0].rootTopic, idOf(title));
    if (!t) throw new Error(`no topic ${title}`);
    t.title = to;
    vault.files.set('Map.forma', writeMap(d, 'forma'));
    if (event) stores.changedOutside('Map.forma');
  },
  /**
   * What Syncthing does when both devices saved: the file at Map.forma stays, and the other version arrives beside it
   * as a conflict copy ([title] renamed [to] in it, from the file as it is now). Returns the copy's path.
   */
  syncCopy(title: string, to: string): string {
    const d = readMap(vault.files.get('Map.forma')!);
    const t = findTopic(d.sheets[0].rootTopic, idOf(title));
    if (!t) throw new Error(`no topic ${title}`);
    t.title = to;
    setSaves(d, ['laptop1', ...savesOf(d)]); // saved by Forma on the other device: a save id of its own
    const copy = 'Map.sync-conflict-20261215-131300-ABCDEFG.forma';
    vault.files.set(copy, writeMap(d, 'forma'));
    stores.changedOutside(copy);
    return copy;
  },
  /** Remembers the file [path] as it is now (what another device has before a rename reaches it). */
  snapshot(path: string): void { snapshotBytes = vault.files.get(path)!.slice(); },
  /**
   * What Syncthing does when the other device changed the map under its old name before the rename reached it: the
   * remembered version, with [title] renamed [to] and saved there, comes back as [old] (FN11).
   */
  syncOldName(old: string, title: string, to: string): void {
    if (!snapshotBytes) throw new Error('no snapshot');
    const d = readMap(snapshotBytes);
    const t = findTopic(d.sheets[0].rootTopic, idOf(title));
    if (!t) throw new Error(`no topic ${title}`);
    t.title = to;
    setSaves(d, ['phone1', ...savesOf(d)]);
    vault.files.set(old, writeMap(d, 'forma'));
    stores.changedOutside(old);
  },
  /** Renames the open map's file as a person does in the file list (Obsidian's rename; the open map follows). */
  async renameFileTo(from: string, to: string): Promise<void> {
    await (leaf.app.fileManager as unknown as { renameFile(f: TFile, to: string): Promise<void> }).renameFile((view as unknown as FileView).file?.path === from ? (view as unknown as { file: TFile }).file : new TFile(from), to);
  },
  /** Copies a vault file (as a person or another app would). */
  copyFile(from: string, to: string): void { vault.files.set(to, vault.files.get(from)!.slice()); },
  /** The line at the top of the second tab (a conflict copy says it is not saved), or ''. */
  secondTabBar: (): string => (second as unknown as FileView | null)?.contentEl.querySelector('.forma-copy-bar')?.textContent ?? '',
  /** The titles in the vault's file [path] (Map.forma when left out), in order. */
  fileTitles(path = 'Map.forma'): string[] {
    const out: string[] = [];
    const walk = (t: RawTopic): void => { out.push(t.title ?? ''); attached(t).forEach(walk); };
    walk(readMap(vault.files.get(path)!).sheets[0].rootTopic);
    return out;
  },
  /** The files in the vault whose names have [part]. */
  filesNamed: (part: string): string[] => [...vault.files.keys()].filter((p) => p.includes(part)),
  /** The tab coming back to front, as Obsidian says it (the view checks the file). */
  tabShown(): void { (sc.store as MapStore | null)?.check(); },
  /** Waits until the map's file work (saves, checks) is done. */
  async settled(): Promise<void> { await (sc.store as MapStore | null)?.idle(); },
  /** How many times the vault wrote a file. */
  writes: (): number => vault.writes,
  /** Makes the open file the master map (Sprints live there), or not. */
  daywheelBoxIds: (): string[] => detachedOf(host.doc!.sheets[0].rootTopic).filter(isDaywheelBox).map((t) => t.id),
  /** Puts a Daywheel box with its corner at a point of the map, as Daywheel here does. */
  addDaywheel: (x: number, y: number): string => host.addDaywheelBox({ x, y })!,
  /** Gives a Daywheel box a size, as its corner does. */
  resizeDaywheel: (id: string, width: number, height: number): boolean => host.setDaywheelBoxSize(id, { width, height }),
  setDaywheelLook: (id: string, look: 'columns' | 'wheel' | 'calendar'): boolean => host.setDaywheelBoxLook(id, look),
  /** The day files, by path. */
  dayFiles: (): Record<string, string> => Object.fromEntries(dayFiles),
  /** Opens the Daywheel tab beside the map (its own part of the page), sharing the days with the boxes. */
  async openDaywheelTab(): Promise<void> {
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'smoke-daywheel-tab';
    Object.assign(el.style, { position: 'fixed', top: '0', left: '0', width: '320px', height: '100%', overflow: 'auto', background: 'white', zIndex: '50' });
    await daywheels.make(el, { isMobile: false, isActive: () => el.contains(document.activeElement), onShow: () => () => {} }).open();
  },
  /**
   * The Daywheel tab with its time levels (src/daywheeltab.ts), over the whole window, on the Master map "Map.forma".
   * [phone]: as on a phone. Tells what it asked the app for in tabAsked.
   */
  async openLevelsTab(phone: boolean): Promise<void> {
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'smoke-levels-tab view-content';
    Object.assign(el.style, { position: 'fixed', inset: '0', overflow: 'hidden', background: 'white', zIndex: '50', boxSizing: 'border-box' });
    el.tabIndex = -1;
    const levels = new DaywheelTabLevels({
      root: el,
      phone,
      master: () => masterMapPath(),
      exists: (path) => !!vault.getFileByPath(path),
      stores: { open: (path) => stores.openWhole(path), release: (store) => stores.release(store) },
      index: sharedVaultIndex(vault as never, new ObsidianFiles(vault as never), obsidianVault(leaf.app as never), restAWhile),
      notice: (message) => { notices.push(message); },
      undoNotice: (message, undo) => { notices.push(message); tabUndo = undo; },
      menu: (items, at) => { const m = new Menu(); fillMenu(m as never, items); m.showAtPosition(at); },
      dialogs: plainDialogs_(document),
      open: (path, id) => { tabAsked.push(`open ${path} ${id}`); },
      link: (href) => { tabAsked.push(`link ${href}`); },
      kept: localStore(leaf.app as never),
      colours: BRANCH_COLOURS,
    }, () => daywheel);
    const daywheel = daywheels.make(el, { isMobile: phone, isActive: () => el.contains(document.activeElement) && !levels.away, onShow: () => () => {}, levels: levels.levels });
    const opened = daywheel.open();
    await levels.start();
    await opened;
    tab = levels;
  },
  /** The Tasks tab (src/taskstab.ts) over the whole window; [phone]: as on a phone. It tells what it asked the app for in tabAsked, and its Undo is levelsTabUndo's. */
  async openTasksTab(phone: boolean): Promise<void> {
    tasks?.close();
    document.querySelector('.smoke-tasks-tab')?.remove();
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'smoke-tasks-tab view-content';
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '50', boxSizing: 'border-box' });
    const index = sharedVaultIndex(vault as never, new ObsidianFiles(vault as never), obsidianVault(leaf.app as never), restAWhile);
    tasks = new TasksTab({
      root: el,
      phone,
      index,
      stores: { open: (path) => stores.openWhole(path), release: (store) => stores.release(store) },
      days: sharedDays,
      filters,
      now: () => ({ today: dayOf(), start: 0 }),
      tags: () => index.searchEntries().then((files) => files.flatMap((f) => f.entries.flatMap((e) => e.tags))),
      notice: (message) => { notices.push(message); },
      undoNotice: (message, undo) => { notices.push(message); tabUndo = undo; },
      menu: (items, at) => { const m = new Menu(); fillMenu(m as never, items); m.showAtPosition(at); },
      dialogs: plainDialogs_(document),
      open: (path, id) => { tabAsked.push(`open ${path} ${id}`); },
      link: (href, from) => { tabAsked.push(`link ${href} in ${from}`); },
      capture: (when) => { tabAsked.push(when ? `capture ${'in' in when ? when.in : when.start}` : 'capture'); },
      kept: localStore(leaf.app as never),
      colours: BRANCH_COLOURS,
    });
    for (const name of ['modify', 'create', 'delete', 'rename']) vault.on(name, () => tasks!.changed());
    await tasks.shown();
  },
  /** The Try drawing page (src/drawtry.ts) over the whole window; [phone]: as on a phone. Done and what it copied go to tabAsked. */
  openDrawTry(phone: boolean): void {
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'smoke-draw-try view-content';
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '50' });
    const page = new DrawTry({
      root: el, phone, notice: (message) => { notices.push(message); },
      copyText: async (text) => { tabAsked.push(text); },
      done: () => { page.close(); el.remove(); tabAsked.push('done'); },
    });
  },
  /** What the Tasks tab wrote is on disk, and what changed is read. */
  tasksIdle: async (): Promise<void> => { await tasks!.idle(); await stores.settled(); await tasks!.refresh(); },
  /** File [path] cannot be read, as while another program holds it, until it is let go ([held] false). */
  holdFile(path: string, held = true): void {
    if (!heldFiles) {
      heldFiles = new Set();
      const read = vault.readBinary.bind(vault);
      vault.readBinary = async (f) => { if (heldFiles!.has(f.path)) throw new Error('EBUSY'); return read(f); };
    }
    if (held) heldFiles.add(path); else heldFiles.delete(path);
  },
  /** File [path] takes long to read: it is not there until what is kept in the page as `openSlow` is called. */
  slowFile(path: string): void {
    const read = vault.readBinary.bind(vault), gate = new Promise<void>((done) => { (window as unknown as { openSlow: () => void }).openSlow = done; });
    vault.readBinary = async (f) => { if (f.path === path) await gate; return read(f); };
  },
  /** The saved filters as their file has them (undefined: none written). */
  filtersFile: (): { name: string; chips: unknown[] }[] | undefined => { const text = dayFiles.get('planner/filters.json'); return text === undefined ? undefined : (JSON.parse(text) as { filters: { name: string; chips: unknown[] }[] }).filters; },
  /** The Tasks tab's look at the clock. */
  tasksLook(): void { tasks!.look(); },
  /** The Tasks tab goes out of sight. */
  tasksLeft(): void { tasks!.left(); },
  /** The day file of [day] with these hours, before anything shows it. */
  putDay(day: string, hours: Hour[]): void { dayFiles.set(`planner/${day}.json`, serializeDay({ ...emptyDay(day), hours })); },
  /** What the tab wrote is on disk. */
  levelsTabIdle: async (): Promise<void> => { await tab!.idle(); await stores.settled(); },
  /** Undo on the notice of the tab's last change. */
  async levelsTabUndo(): Promise<void> { tabUndo!(); await (tasks ? map.tasksIdle() : map.levelsTabIdle()); },
  levelsTabAsked: (): string[] => tabAsked,
  setMaster(on: boolean, path = 'Map.forma'): void { setMasterMap(() => (on ? path : '')); },
  /** Sets the priority (1-3) of the Nodes with these titles, as the menu does. */
  setPriority(titles: string[], priority: 1 | 2 | 3): void { map.select(titles); host.send({ do: 'priority', priority }); map.select([]); },
  /** Gives the Nodes with these titles a status, as Status ▸ does. */
  setStatus(titles: string[], status: 'backlog' | 'wip' | 'done'): void { map.select(titles); host.send({ do: 'status', status }); map.select([]); },
  /** Makes a Sprint (this week) and pins the Nodes named by title, as the New Sprint window would. */
  makeSprint(titles: string[], days: { start?: string; end?: string } = {}): void { map.select(titles); host.createSprint(days, host.selectedIds); },
  /** Makes the Sprint ahead (far in the future, so it is after this week's), as New Sprint does when one runs. */
  makeNextSprint(): void { host.createSprint({ start: '2099-01-04', end: '2099-01-10' }, []); },
  /** Pins the selection to the current Sprint, as Add to Sprint does. */
  pinSelected(): void { host.send({ do: 'sprint-pin', sprint: ((host.doc!.sheets[0].formaSprints as { id: string }[])[0]).id }); },
  /** The ids of the Sprints in the file, current first. */
  /** Puts Nodes [ids] in the Sprint [sprint] (one undo step), in Backlog. */
  pinTo(ids: string[], sprint: string): void { host.dropOnSprint(ids, sprint, 'backlog'); },
  /** Shows only the branch of Node [id] (null: all), as the branch tabs do. */
  showBranch(id: string | null): void { (sc.setFocus as (id: string | null) => void).call(sc, id); },
  /** Does a Sprint box say it draws Node [id] as a card (what the keys, menus and editing go by)? */
  sprintShows: (id: string): boolean => (kinds.sprintBoxes as { shows(id: string): boolean }).shows(id),
  /** The Nodes of the Sprint boxes drawn, in the order of their Sprints. */
  sprintBoxIds: (): string[] => (kinds.sprintBoxes as { ids: string[] }).ids,
  sprintIds: (): string[] => (host.doc!.sheets[0].formaSprints as { id: string }[]).map((x) => x.id),
  /** Shows the Sprint's cards named by title as lanes in its box (the menu's Show as lane); the box must be on the map. */
  sprintLanes(titles: string[]): void {
    const root = host.doc!.sheets[0].rootTopic;
    const box = (root.children?.detached ?? []).find((t) => (t as { formaSprintBox?: unknown }).formaSprintBox);
    host.send({ do: 'sprint-lane', box: box!.id, ids: titles.map(idOf), on: true });
  },
  /** A plugin command on the view: show-sprint (Show Sprint). */
  command(id: string, sprint?: string): void {
    if (id === 'show-sprint') (v as unknown as { showSprint(id?: string): void }).showSprint(sprint);
    else if (id === 'turn-into-page') v.turnIntoPage();
    else if (id === 'turn-back-into-map') v.turnBack();
    else if (id === 'toggle-hide-done') v.toggleHideDone();
    else if (id === 'boundary') v.addBoundary();
    else if (id === 'summary') v.addSummary();
    else if (id === 'connect-to') v.connectTo();
    else if (id === 'connect') v.connectSelected();
    else if (id === 'share') v.share();
    else if (id === 'pitch') (view as unknown as { pitch(): void }).pitch();
    else throw new Error('no command ' + id);
  },
  /** Draws the map again, as a file change would. */
  render(): void { (sc.render as () => void)(); },
  /** The Nodes that wear a Sprint pin on the drawn map, by title. */
  pins(): string[] {
    return [...v.contentEl.querySelectorAll('g[data-pin]')].map((b) => titleOf((b.parentElement as SVGGElement).dataset.id!)).sort();
  },
  /** The Sprints the first sheet holds, as the file keeps them. */
  sprints: (): unknown => host.doc?.sheets[0].formaSprints,
  /** Types into the New Sprint window (fields by their label) and presses Create; returns what the window says after. */
  fillSprint(fields: Record<string, string>): { open: boolean; message: string } {
    const d = lastDialog();
    for (const row of d.querySelectorAll('label')) {
      const label = row.querySelector('span')!.textContent!;
      if (label in fields) {
        const input = row.querySelector('input')!;
        input.value = fields[label];
      }
    }
    (d.querySelector('button.mod-cta') as HTMLElement).click();
    return { open: d.isConnected, message: d.querySelector('.forma-sprint-message')?.textContent ?? '' };
  },
  sprintDialogOpen: (): boolean => plainDialogs().some((d) => d.classList.contains('forma-sprint')),
  /** The Sprint window's fields as they start: label to value. */
  sprintDefaults(): Record<string, string> {
    const d = lastDialog();
    return Object.fromEntries([...d.querySelectorAll('label')].map((row) => [row.querySelector('span')!.textContent!, row.querySelector('input')!.value]));
  },
  /** The status badges on the drawn map, as {title: 'wip' | 'done'}. */
  badges(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const b of v.contentEl.querySelectorAll('g[data-badge]')) {
      const id = (b.parentElement as SVGGElement).dataset.id!;
      out[titleOf(id)] = (b as SVGGElement).dataset.badge!;
    }
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  },
  /** The priority markers on the drawn map, as {title: '1' | '2' | '3'}. */
  priorities(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const b of v.contentEl.querySelectorAll('g[data-priority]')) {
      const id = (b.parentElement as SVGGElement).dataset.id!;
      out[titleOf(id)] = (b as SVGGElement).dataset.priority!;
    }
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  },
  current: (): string => JSON.stringify(host.doc!.sheets),
  /** How big text [text] is as a plain note (what older Forma drew). */
  plainSize: (text: string): { w: number; h: number } => (sc.plainNote as (t: string) => { w: number; h: number })(text),
  /** Links opened from notes (window.open), in order. */
  opened: (): string[] => [...opened],
  /** The debug note size report (command "Debug: copy note size report"). */
  noteReport: (): string => (view as unknown as { noteSizeReport(): string }).noteSizeReport(),
  /** The command "Quick switch" (main.ts), with this view as the active tab. */
  /**
   * Obsidian's keymap, for real key presses: a key goes to the scope on top (else the tab's) before any page listener,
   * and is stopped there when the handler says so.
   */
  keymap(): void {
    window.addEventListener('keydown', (e) => {
      const top = pushed[pushed.length - 1];
      const mods = (e.ctrlKey ? ['Mod'] : []).concat(e.altKey ? ['Alt'] : [], e.shiftKey ? ['Shift'] : []).sort().join('+');
      const found = (top ?? v.scope).keys.find((k) => (k.key === null || k.key.toLowerCase() === e.key.toLowerCase())
        && (k.mods === null || [...k.mods].sort().join('+') === mods));
      if (found && found.run(e) === false) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  },
  /** The "Keys in Forma" section of the settings, over the page; the second call takes it away. */
  keySettings(): void {
    if (keysPage) { keysPage.stop(); keysPage.el.remove(); keysPage = null; return; }
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'keys-page';
    el.style.cssText = 'position:fixed;inset:0;z-index:100;overflow:auto;background:white';
    const section = drawKeySettings(el, {
      Setting: Setting as never, Scope: Scope as never,
      keymap: { pushScope: (s: unknown) => { pushed.push(s as Scope); }, popScope: (s: unknown) => { const i = pushed.indexOf(s as Scope); if (i >= 0) pushed.splice(i, 1); } },
    }, formaKeys, () => [{ id: 'app:quit', name: 'Quit', combo: { mods: ['Mod'], key: 'Q' } }], { all: false });
    keysPage = { el, stop: () => section.stop() };
  },
  /** The Sharing part of the settings, on a page of its own; false: away again. */
  shareSettings(on = true): void {
    shareSettings?.stop();
    shareSettings?.el.remove();
    shareSettings = null;
    if (!on) return;
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'share-page';
    el.style.cssText = 'position:fixed;inset:0;z-index:40;overflow:auto;background:white;padding:12px';
    const section = drawShareSettings(el, { Setting: Setting as never, dialogs: plainDialogs_(document), notice: (m) => { notices.push(m); } }, sharing);
    shareSettings = { el, stop: () => section.stop() };
  },
  /** The Google Calendar part of the settings, on a page of its own; false: away again. [able]: this Obsidian can keep a secret. */
  calendarSettings(on = true, able = true, again = false): void {
    if (!again) calendarPage = calendarView(); // (the settings were closed)
    calendarSettings?.stop();
    calendarSettings?.el.remove();
    calendarSettings = null;
    if (!on) return;
    if (!able) calendars = makeCalendars(false);
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'calendar-page';
    el.style.cssText = 'position:fixed;inset:0;z-index:40;overflow:auto;background:white;padding:12px';
    const section = drawCalendarSettings(el, { Setting: Setting as never, dialogs: plainDialogs_(document) }, calendars, calendarPage);
    calendarSettings = { el, stop: () => section.stop() };
  },
  /** Obsidian closed and opened again: the calendars start from what the device kept. */
  calendarsAgain(): void { this.calendarSettings(false); calendars = makeCalendars(); },
  calendarsLater(ms: number): void { calendarLater += ms; },
  /** An answer of the web that does not come until webRelease. */
  webHold(): void { web.hold = true; },
  /** What stands at an address of the web. */
  webText(url: string, text: string, status = 200): void { web.texts[url] = { status, text }; },
  /** The titles of the events on some days. */
  calendarEvents: (from: string, to: string): string[] => calendars.on(from, to).map((e) => e.title),
  /** Where [word] stands of all that is kept on the page: the store of secrets, the vault, the day files, the page's own storage, the calendars' database. */
  async whereIs(word: string): Promise<string[]> {
    const out: string[] = [], look = (where: string, text: string): void => { if (text.includes(word) && !out.includes(where)) out.push(where); };
    for (const t of secretList.values()) look('secrets', t);
    for (const [path, bytes] of vault.files) look(`file ${path}`, new TextDecoder('latin1').decode(bytes));
    for (const [path, t] of dayFiles) look(`day file ${path}`, t);
    for (let i = 0; i < localStorage.length; i++) look('localStorage', `${localStorage.key(i)} ${localStorage.getItem(localStorage.key(i)!)}`);
    for (const row of await new CalendarShelf('smoke').all()) look('events', JSON.stringify(row));
    look('page', document.documentElement.outerHTML);
    for (const f of document.querySelectorAll('input')) look('page', f.value);
    look('notices', notices.join());
    return out;
  },
  /** The setup a device has, for a second device in a test. */
  shareLock: (): Promise<string | null> => sharing.lock(),
  /** How many scopes are pushed over the tab's (a key being recorded), and the key of a command. */
  pushedScopes(): number { return pushed.length; },
  keyOf(id: string): string | null { const c = formaKeys.keyOf(id); return c ? keyText(c, false) : null; },
  quickSwitch(): void {
    const app = leaf.app as never;
    quickSwitch(app, document, new RecentPlaces(localStore(app)), sharedVaultIndex(leaf.app.vault, new ObsidianFiles(vault as never), obsidianVault(app), restAWhile), view);
  },
  /** Obsidian's css-change event (a theme, font or snippet changed). */
  cssChange(): void { for (const f of cssChange) f(); },
  /** The tabs asked for to read a book (main.ts's book view): "type path". */
  bookTabs: (): string[] => [...bookTabs],
  bookAsked: (): (string | null)[] => [...bookAsked],
  /** A made-up book at Attachments/[name], read by the real reader over the right of the space, as its tab beside it would be. */
  async bookBeside(name: string, marking = false): Promise<void> {
    const words = (n: number): string => page(`<h1>Chapter ${n}</h1>${Array.from({ length: 60 }, (_, i) => `<p id="p${n}-${i}">${n}-${i} The keeper counted the waves.</p>`).join('')}`);
    // (With [marking]: a picture with words for it before those of chapter 2, which a link back must not count.)
    const second = marking ? words(2).replace('<h1>', '<img src="dot.png" alt="Map of the island and its harbour"/><h1>') : words(2);
    const bytes = makeBook({ title: 'Sea', files: { 'c1.xhtml': words(1), 'c2.xhtml': second, 'dot.png': DOT } });
    vault.files.set(`Attachments/${name}`, bytes);
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;right:0;top:0;width:420px;height:600px;z-index:1000;background:#fff';
    document.body.append(el);
    beside = new BookReader(el, openBook(bytes, false), md5(bytes), {
      kept: { get: () => null, set: () => {} }, readings: async () => [], progress: () => {}, icon: (e, icon) => { e.textContent = icon; }, web: () => {}, now: () => Date.now(),
      quote: (q) => quoteNote(q, name),
      ...(marking ? {
        marking: (finder) => ({ marks: new BookMarks(pageMarks(), () => name, { md5: 'sea', title: 'Sea', author: null }, finder, () => `map-mark-${++markIds}`), device: 'pc', lastColour: () => null, rememberColour: () => {} }),
        space: { one: (m) => highlightNote(m, name), all: (b) => highlightsNote(b, name), put: (words) => { view.dropWords(words); } },
      } : {}),
    });
    await beside.start();
  },
  /** The reader is told the place a link named, as its tab is. */
  bookOpenAt(subpath: string): void { beside!.openAt(parseSpot(subpath).spot!); },
  /** Vault links opened from notes (Obsidian's openLinkText), in order. */
  vaultLinks: (): string[] => [...vaultLinks],
  /** What another plugin can ask about the PDFs read, and what it was told. */
  pdfReads: (): { list: PdfRead[]; heard: PdfRead[] } => ({ list: pdfReads.all(), heard: [...pdfHeard] }),
  /** The PDF cards and pages written in text, in [scope]: what each shows ([left] as pdfPage says it), and where it is. */
  async textPdfs(scope: string): Promise<{ card: boolean; left: number; words: string; label: string | null; x: number; y: number; w: number; h: number }[]> {
    const all = [...document.querySelectorAll<HTMLElement>(`${scope} [data-embed*=".pdf"]`)];
    return Promise.all(all.map(async (el) => {
      const src = /url\("(.*)"\)/.exec(el.style.backgroundImage)?.[1];
      const count = el.querySelector<HTMLElement>('.fn-pdfn');
      const r = el.getBoundingClientRect();
      return {
        card: !el.classList.contains('fn-pdf'), left: src ? await darkTwelfths(src) : -1, words: el.querySelector('.fn-pdfname')?.textContent ?? '',
        label: count && count.offsetParent !== null && getComputedStyle(count).display !== 'none' ? count.textContent || null : null,
        x: r.left, y: r.top, w: r.width, h: r.height,
      };
    }));
  },
  /** The PDF page drawn on Node [id]: its picture (how much of the left edge is dark says which page of text.pdf it is), its words and its "3 / 12". */
  async pdfPage(id: string): Promise<{ left: number; words: string; label: string | null } | null> {
    const face = document.querySelector(`g[data-id="${id}"] [data-pdf]`);
    if (!face) return null;
    const href = face.querySelector('image')!.getAttribute('href');
    const texts = [...face.querySelectorAll('text')];
    const label = texts[1].closest('svg') as SVGSVGElement;
    const left = href ? await darkTwelfths(href) : -1;
    return { left, words: texts[0].textContent ?? '', label: label.style.display === 'none' ? null : texts[1].textContent };
  },
  /**
   * Adds floating notes [notes] (text, top-left corner in map units, optional width) as if they had been saved
   * there by an older Forma: positions are the centres of their plain-text size. Redraws; returns their ids.
   */
  addNotes(notes: { text: string; x: number; y: number; width?: number }[]): string[] {
    const r = root();
    r.children ??= {};
    const list = (r.children.detached ?? []) as RawTopic[];
    const plain = sc.plainNote as (t: string, w?: number) => { w: number; h: number };
    const ids = notes.map((n, i) => {
      const t = textToNote(n.text);
      t.id = `n${list.length + i}`;
      if (n.width !== undefined) t.customWidth = n.width;
      const s = plain(noteText(t), n.width);
      t.position = { x: n.x + s.w / 2, y: n.y + s.h / 2 };
      return t;
    });
    list.push(...ids);
    r.children.detached = list;
    (sc.render as () => void)();
    return ids.map((t) => t.id);
  },
  /** Puts free pictures on the space: file name, size and top-left corner (map units). The files themselves are put with vaultPut. */
  addPictures(pics: { file: string; w?: number; h?: number; x: number; y: number }[]): string[] {
    const r = root();
    r.children ??= {};
    const list = (r.children.detached ?? []) as RawTopic[];
    const made = pics.map((p, i) => ({ id: `pic${list.length + i}`, title: p.w === undefined ? `![[${p.file}]]` : `![[${p.file}|${p.w}x${p.h}]]`, position: { x: p.x, y: p.y }, formaFile: {} }) as RawTopic);
    list.push(...made);
    r.children.detached = list;
    (sc.render as () => void)();
    return made.map((t) => t.id);
  },
  /** The free picture [id]'s stored corner and line. */
  pictureOf(id: string): { title: string; position: { x: number; y: number } } | null {
    const t = ((root().children?.detached ?? []) as RawTopic[]).find((x) => x.id === id);
    return t ? { title: t.title ?? '', position: { ...(t.position as { x: number; y: number }) } } : null;
  },
  /** The status stored on the Node titled [title] ('backlog', 'wip', 'done'), or null when it has none. */
  statusOf(title: string): string | null {
    const find = (t: RawTopic): RawTopic | null => (t.title === title ? t : attached(t).map(find).find((x) => x) ?? null);
    return (find(root())?.formaTask as { status?: string } | undefined)?.status ?? null;
  },
  /** A Node's stored title and custom width (the pictures written in a title are resized there). */
  topicOf(id: string): { title: string; customWidth: number | null } | null {
    const t = findTopic(root(), id);
    return t ? { title: t.title ?? '', customWidth: typeof t.customWidth === 'number' ? t.customWidth : null } : null;
  },
  /** The pictures drawn among the words of Node titles: their Node, drawn size and the screen centre of each. */
  titlePictures(): { id: string; w: number; h: number; x: number; y: number }[] {
    return [...document.querySelectorAll<HTMLElement>('img[data-forma="title-picture"]')].map((i) => {
      const r = i.getBoundingClientRect();
      return { id: (i.closest('g[data-id]') as SVGGElement).dataset.id!, w: i.offsetWidth, h: i.offsetHeight, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  },
  /** The file cards and videos drawn in the title of Node [id] (refactor step 4): what each says (a video: its name only), where it is, and whether it is inside the Node's outline. */
  titleCards(id: string): { name: string; detail: string; play: boolean; missing: boolean; x: number; y: number; inside: boolean }[] {
    const g = document.querySelector(`g[data-id="${id}"]`), outline = g?.querySelector('rect')?.getBoundingClientRect();
    return [...(g?.querySelectorAll<HTMLElement>('.fn-title :is(.fn-card, .fn-video, .fn-missing)') ?? [])].map((c) => {
      const r = c.getBoundingClientRect();
      return {
        name: c.querySelector('.fn-cn, .fn-vname')?.textContent ?? c.textContent ?? '', detail: c.querySelector('.fn-cd')?.textContent ?? '', play: c.hasAttribute('data-play'), missing: c.classList.contains('fn-missing'),
        x: r.left + r.width / 2, y: r.top + r.height / 2, inside: !!outline && r.left >= outline.left - 1 && r.right <= outline.right + 1 && r.top >= outline.top - 1 && r.bottom <= outline.bottom + 1,
      };
    });
  },
  /** The screen centre of a handle of the picked pictures in Node titles (nw, ne, sw, se; e on a phone), or null. */
  titleHandle(grip: string): { x: number; y: number; w: number; h: number } | null {
    const h = document.querySelector(`[data-forma="title-picture-handle"][data-grip="${grip}"]`) as SVGGraphicsElement | null;
    if (!h) return null;
    const r = h.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  },
  /** How many boxes are drawn around picked title pictures (a single picture's, or one for a group). */
  titleFrames: (): number => document.querySelectorAll('[data-forma="title-picture-frame"]').length,
  /** The crop stored on free picture [id] (null: none), and the part of the picture drawn (the window's viewBox). */
  cropOf(id: string): { stored: { l: number; t: number; r: number; b: number } | null; view: string | null } {
    const t = ((root().children?.detached ?? []) as RawTopic[]).find((x) => x.id === id);
    const stored = ((t?.formaFile ?? {}) as { crop?: { l: number; t: number; r: number; b: number } }).crop ?? null;
    return { stored: stored ? { ...stored } : null, view: document.querySelector(`g[data-id="${id}"] [data-forma="file-face"]`)?.getAttribute('viewBox') ?? null };
  },
  /** Note [id] as drawn: its box (map units), its formatted HTML and how it sits in the box (screen px). */
  note(id: string) {
    const box = (sc.boxes as { id: string; x: number; y: number; w: number; h: number }[]).find((b) => b.id === id)!;
    // (A note far off screen has no element at all: only what is near the screen is drawn, docs/design/draw-visible.md.)
    const g = document.querySelector(`g[data-id="${id}"]`);
    const fo = g?.querySelector('foreignObject');
    const html = fo?.querySelector('.fn-note') as HTMLElement | null;
    const rect = (g?.querySelector('rect') as SVGRectElement | undefined)?.getBoundingClientRect();
    const inner = html?.getBoundingClientRect();
    return {
      box: { x: box.x, y: box.y, w: box.w, h: box.h },
      /** Has an element on the page. */
      drawn: !!g,
      html: html?.innerHTML ?? null,
      text: html?.textContent ?? null,
      svgText: g?.querySelectorAll('text').length ?? 0,
      shown: !!fo && fo.style.display !== 'none',
      // The HTML fits inside the note's box (it is measured as drawn): its bottom is not below the box's.
      fits: !!inner && !!rect && inner.bottom <= rect.bottom + 0.5 && inner.right <= rect.right + 0.5,
      scrollFits: !!html && html.scrollHeight <= html.clientHeight + 1,
      tags: html ? [...new Set([...html.querySelectorAll('*')].map((e) => e.tagName.toLowerCase()))].sort() : [],
    };
  },
  /** The id of the Node or note box with this title (a note: `note:` and its first words). */
  noteIdOf: (title: string): string => idOf(title),
  /** Note [id]'s saved text (title line first), as in the file. */
  noteSource(id: string): string | null {
    const t = ((root().children?.detached ?? []) as RawTopic[]).find((x) => x.id === id);
    return t ? noteText(t) : null;
  },
  /** Has the map an undo step? */
  canUndo: (): boolean => host.canUndo,
  /** The note editor's page box and its inner HTML (desktop), or null. */
  noteEditor() {
    const e = document.querySelector('.fn-editor') as HTMLElement | null;
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { rect: { x: r.left, y: r.top, w: r.width, h: r.height }, html: e.innerHTML, text: e.textContent ?? '',
      tags: [...new Set([...e.querySelectorAll('*')].map((x) => x.tagName.toLowerCase()))].sort(),
      focused: document.activeElement === e, linkBox: document.querySelector('.fn-linkbox input') !== null };
  },
  /** The screen box of the drawn note's HTML (the part the editor covers). */
  drawnRect(id: string) {
    const html = document.querySelector(`g[data-id="${id}"] foreignObject .fn-note`) as HTMLElement | null;
    if (!html) return null;
    const r = html.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  },
  /** Pastes [text] into the focused element, as the system clipboard would. */
  pasteText(text: string): void {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  },
  /** Pastes [html] with its plain [text] into the focused element, as a copy from OneNote, Word or a web page comes. */
  pasteHtml(html: string, text: string): void {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    dt.setData('text/html', html);
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  },
  /** Pastes a picture (bytes of a PNG) into the focused element, as a screenshot on the clipboard would come. */
  pastePicture(bytes: number[]): void {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }));
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  },
  /** A link in note [id], by its text: its screen centre. */
  linkPoint(id: string, text: string): { x: number; y: number } {
    const a = [...document.querySelectorAll(`g[data-id="${id}"] a.fn-a`)].find((x) => x.textContent === text)!;
    const r = a.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /** Links to a note (a [[#^id|text]] link): the ids selected now, the ← button and the flash. */
  selectedIds: (): string[] => [...host.selectedIds],
  backButton(): { x: number; y: number; w: number; h: number } | null {
    const b = v.contentEl.querySelector('[aria-label="Back (Alt+Left)"]') as HTMLElement | null;
    if (!b || !shown(b) || !shown(b.parentElement as HTMLElement)) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  },
  /** The search button (top right): its screen centre and size, null when it is not shown. */
  searchButton(): { x: number; y: number; w: number; h: number } | null {
    const b = v.contentEl.querySelector('[data-fn-search]') as HTMLElement | null;
    if (!b || !shown(b) || !shown(b.parentElement as HTMLElement)) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  },
  /** The count of who links to a box (🔗N): its text and screen centre, null when it has none. */
  backlinkBadge(id: string): { text: string; x: number; y: number } | null {
    const e = document.querySelector(`[data-forma="backlinks"][data-id="${id}"]`) as SVGGElement | null;
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { text: e.textContent ?? '', x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /** The open "Linked from" list (a popover on a desktop, a sheet on a phone): its head and its rows with their screen centres, null when closed. */
  backlinkList() {
    const box = document.querySelector('.fn-bl-pop, .fn-bl-sheet') as HTMLElement | null;
    if (!box) return null;
    return {
      sheet: box.classList.contains('fn-bl-sheet'),
      rows: [...box.querySelectorAll('.fn-bl-item')].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent ?? '', x: r.left + r.width / 2, y: r.top + r.height / 2 }; }),
    };
  },
  flashShown: (): boolean => !!v.contentEl.querySelector('.fn-flash'),
  /** Where the flash is on screen, null when there is none. */
  flashRect(): { x: number; y: number; w: number; h: number } | null {
    const r = v.contentEl.querySelector('.fn-flash')?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } : null;
  },
  /** Block [index] of note [id] on screen (its drawn text, or the editor's while it is typed in): its middle and size. */
  lineRect(id: string, index: number): { x: number; y: number; w: number; h: number } | null {
    const note = document.querySelector('.fn-editor') ?? document.querySelector(`g[data-id="${id}"] .fn-note`);
    const el = note?.children[index];
    const r = el?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } : null;
  },
  /** The classes of the link with [text] in note [id]. */
  linkClasses(id: string, text: string): string {
    return [...document.querySelectorAll(`g[data-id="${id}"] a.fn-a`)].find((x) => x.textContent === text)?.getAttribute('class') ?? '';
  },
  /** The view's centre in screen pixels, and where [title]'s box has its centre. */
  centreOf(title: string): { view: { x: number; y: number }; box: { x: number; y: number } } {
    const c = v.contentEl.getBoundingClientRect();
    const r = (document.querySelector(`g[data-id="${idOf(title)}"] rect`) as SVGRectElement).getBoundingClientRect();
    return { view: { x: c.left + c.width / 2, y: c.top + c.height / 2 }, box: { x: r.left + r.width / 2, y: r.top + r.height / 2 } };
  },
  /** Sizes kept on this device (store/devicesizes.ts): the counts so far, and what the screen compared. */
  keptStats: () => ({ ...deviceSizes.stats(), ...(sc.notes as { keptStats: { verified: number; wrong: number; fingerprintMs: number } }).keptStats }),
  /** Every box's place and size, as one string (two layouts are the same when it is). */
  layoutKey: () => JSON.stringify((sc.boxes as { id: string; x: number; y: number; w: number; h: number }[]).map((b) => [b.id, b.x, b.y, b.w, b.h])),
  /** The next reads of the kept sizes of the open file say each size is [by] px wider than it was measured (a stale record). */
  keptLie(by: number): void {
    const f = deviceSizes.file('Map.forma');
    const get = f.get.bind(f);
    f.get = (fp: string, key: string) => { const s = get(fp, key); return s && { w: s.w + by, h: s.h }; };
  },
  /** What the kept sizes did for the boards and Sprint boxes of this screen (G2), and how many of them are on the page now. */
  panelStats: () => ({
    boards: (kinds.localBoards as { keptStats: object }).keptStats as { kept: number; measured: number; compared: number; wrong: number },
    sprints: (kinds.sprintBoxes as { keptStats: object }).keptStats as { kept: number; measured: number; compared: number; wrong: number },
    onPage: document.querySelectorAll('[data-local-board]').length,
    sprintsOnPage: document.querySelectorAll('.fsb').length,
    selectedCards: [...document.querySelectorAll('[data-local-board] [data-selected="true"]')].map((el) => (el as HTMLElement).dataset.task ?? (el as HTMLElement).dataset.sub),
  }),
  /**
   * Opens the map again as the page would on another day, at the view it shows now (where the file was last seen): the
   * note and title sizes the page measured are forgotten, the sizes kept on the device stay. How long it took (ms).
   */
  async reopenHere(): Promise<number> {
    const pan = (sc.viewport as Viewport).pan;
    (sc.place as { seen: { set(path: string, pan: unknown): void } }).seen.set('Map.forma', pan);
    vault.files.set('Map.forma', writeMap(host.doc!, 'forma'));
    (sc.notes as { reset(): void }).reset();
    (sc.measuring as { reset?(): void }).reset?.();
    const s = performance.now();
    await view.onLoadFile(v.file as never);
    await frames();
    return performance.now() - s;
  },
  /** What the device's storage holds for the open file (how many boxes), or null. */
  keptRecord: () => { const r = stored.get('Map.forma'); return r ? Object.keys(r.notes).length : null; },
  /** How many notes are drawn, hidden off screen, and built (mapview/noterender.ts). */
  noteCounts: () => (sc.notes as { counts(): { drawn: number; hidden: number; built: number } }).counts(),
  /** Zooms to [scale] with map point [x, y] (map units) at the view's top-left corner. */
  look(x: number, y: number, scale: number): void {
    (sc.viewport as Viewport).jumpTo({ tx: -x * scale, ty: -y * scale, scale });
    (sc.applyTransform as () => void)();
  },
  /**
   * Pans the map [dx] px in each of [n] frames, as a held drag does, from the view as it is; how long each frame took from
   * one to the next (ms), the browser's own drawing included (the middle one is the usual frame).
   */
  async panFrames(n: number, dx = 6): Promise<number[]> {
    const out: number[] = [];
    let last = 0;
    for (let i = 0; i <= n; i++) {
      await new Promise<void>((done) => requestAnimationFrame((t) => {
        if (i > 0) out.push(t - last);
        last = t;
        const vp = sc.viewport as Viewport, p = vp.pan;
        vp.jumpTo({ ...p, tx: p.tx + dx });
        (sc.applyTransform as () => void)();
        done();
      }));
    }
    return out;
  },
  /** Times every redraw and every move of the map from now on, until stopTiming (ms each). */
  startTiming(): void {
    timed = { render: [], move: [] };
    for (const [name, into] of [['render', timed.render], ['applyTransform', timed.move]] as const) {
      const f = (Object.getPrototypeOf(view.screen) as Record<string, () => void>)[name];
      sc[name] = function (this: unknown) { const s = performance.now(); try { f.call(this); } finally { into.push(performance.now() - s); } };
    }
  },
  stopTiming(): { render: number[]; move: number[] } {
    delete sc.render;
    delete sc.applyTransform;
    return timed;
  },
  /** Other Forma files and opening them from a link. */
  putForma(path: string, items: { id: string; title?: string; text?: string }[]): void {
    const doc = readMap(newForma());
    const r = doc.sheets[0].rootTopic;
    r.id = `root-${path}`;
    r.title = path.replace(/^.*\//, '').replace(/\.forma$/, '');
    const nodes: RawTopic[] = [];
    const notes: RawTopic[] = [];
    for (const it of items) {
      if (it.text !== undefined) { const n = textToNote(it.text); n.id = it.id; n.position = { x: 0, y: 200 + 120 * notes.length }; notes.push(n); } else nodes.push({ id: it.id, title: it.title ?? it.id });
    }
    r.children = { attached: nodes, ...(notes.length ? { detached: notes } : {}) };
    vault.files.set(path, writeMap(doc, 'forma'));
  },
  /**
   * A page (docs/design/page-space.md) at [path], made on 18 December 2026 at 21:15 UTC: its title [title] ('' shows the
   * file's name in grey) and floating Nodes [items] (with the Nodes [kids] under them) at their places (centres, from the title's top-left corner).
   */
  putPage(path: string, title: string, items: { id: string; title?: string; x: number; y: number; kids?: unknown[]; extra?: Record<string, unknown> }[]): void {
    const doc = readMap(newFormaPage(new Date('2026-12-18T21:15:00Z')));
    const r = doc.sheets[0].rootTopic;
    r.id = `page-${path}`;
    r.title = title;
    const make = (k: { id: string; title?: string; kids?: unknown[]; extra?: Record<string, unknown> }): RawTopic => ({ id: k.id, title: k.title ?? k.id, ...k.extra, ...(k.kids?.length ? { children: { attached: (k.kids as typeof items).map(make) } } : {}) });
    r.children = { detached: items.map((it) => ({ ...make(it), position: { x: it.x, y: it.y } })) };
    vault.files.set(path, writeMap(doc, 'forma'));
  },
  /** Puts the tree mark (its upper page and place, docs/design/page-tree.md) on the root of the file at [path]. */
  treeMark(path: string, mark: { parent?: string; rank: string }): void {
    const doc = readMap(vault.files.get(path)!);
    doc.sheets[0].rootTopic[TREE_KEY] = mark;
    vault.files.set(path, writeMap(doc, 'forma'));
  },
  /** The tree mark (upper page and place) on the root of the file at [path] as saved; undefined when it has none, null when there is no file. */
  treeMarkIn(path: string): unknown {
    const b = vault.files.get(path);
    return b ? readMap(b).sheets[0].rootTopic[TREE_KEY] : null;
  },
  /** The id of the central Node of the file at [path], null when there is no file. */
  rootIdIn(path: string): string | null {
    const b = vault.files.get(path);
    return b ? readMap(b).sheets[0].rootTopic.id : null;
  },
  /** A folder with no file in it (the Move or Copy box lists it). */
  emptyFolder(path: string): void { vault.emptyFolders.add(path); },
  /** The Move or Copy box (PT5): its folders as listed, which of Move / Copy is chosen; null when it is not open. */
  moveBox(): { rows: string[]; mode: string | null; move: { x: number; y: number }; copy: { x: number; y: number } } | null {
    const box = document.querySelector<HTMLElement>('.fn-pgl-move');
    if (!box) return null;
    const mid = (e: Element): { x: number; y: number } => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    return {
      rows: [...box.querySelectorAll('.forma-picker-row')].map((r) => r.textContent ?? ''),
      mode: box.querySelector<HTMLElement>('[aria-pressed="true"]')?.dataset.fnMode ?? null,
      move: mid(box.querySelector('[data-fn-mode="cut"]')!), copy: mid(box.querySelector('[data-fn-mode="copy"]')!),
    };
  },
  /** Does the vault have a file at [path]? */
  hasFile: (path: string): boolean => vault.files.has(path),
  /** What Obsidian's "Delete file?" question answers, and the files it was asked for. */
  answerDelete(yes: boolean): void { deleteAnswer.yes = yes; },
  deletePrompts: (): string[] => [...deletePrompts],
  /** What is typed in the page list's name box (Rename), null when none is open. */
  pageListTyping: (): string | null => v.contentEl.querySelector<HTMLInputElement>('.fn-pgl-input')?.value ?? null,
  /** Tells the map view what Obsidian tells it when a file came, went or was renamed ([old]: where a renamed file was). */
  vaultEmit(name: 'create' | 'delete' | 'rename' | 'modify', path: string, old?: string): void {
    vault.emit(name, new TFile(path), ...(old === undefined ? [] : [old]));
  },
  /** The page list (docs/design/page-tree.md, PT2) as it is on screen: null when it is not shown; its place, head, lines (with where to click) and the tab that opens it. */
  pageList(): { box: { left: number; top: number; width: number; height: number }; head: string; up: { x: number; y: number } | null; hide: { x: number; y: number } | null; grip: { x: number; y: number };
    rows: { key: string; name: string; title: string; kind: string; level: number; cur: boolean; open: boolean | null; ellipsed: boolean; bold: boolean; x: number; y: number; arrow: { x: number; y: number }; tab: number; lifted: boolean; cut: boolean; target: boolean; more: { x: number; y: number } | null; h: number }[]; empty: { x: number; y: number }; focus: string | null; room: string;
    bar: { y: number; x: number; width: number } | null } | null {
    const el = v.contentEl.querySelector<HTMLElement>('.fn-pgl');
    if (!el || el.style.display === 'none') return null;
    const mid = (e: Element): { x: number; y: number } => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const box = el.getBoundingClientRect();
    const body = el.querySelector<HTMLElement>('.fn-pgl-body')!;
    const rows = [...el.querySelectorAll<HTMLElement>('.fn-pgl-row')].map((r) => {
      const name = r.querySelector<HTMLElement>('.fn-pgl-name') ?? r.querySelector<HTMLElement>('.fn-pgl-input')!; // (a name being typed is a box)
      const rect = r.getBoundingClientRect();
      return {
        key: r.dataset.key ?? '', name: name.textContent ?? '', title: r.title, kind: r.dataset.kind ?? '', level: Number(r.getAttribute('aria-level')) - 1,
        cur: r.classList.contains('fn-pgl-cur'), open: r.hasAttribute('aria-expanded') ? r.getAttribute('aria-expanded') === 'true' : null,
        ellipsed: name.scrollWidth > name.clientWidth, bold: Number(getComputedStyle(name).fontWeight) >= 600,
        x: rect.left + 90, y: rect.top + rect.height / 2, arrow: mid(r.querySelector('[data-fn-arrow]')!), tab: r.tabIndex, lifted: r.classList.contains('fn-pgl-lifted'), cut: r.classList.contains('fn-pgl-cut'), target: r.classList.contains('fn-pgl-target'),
        more: r.querySelector('[data-fn-more]') ? mid(r.querySelector('[data-fn-more]')!) : null, h: rect.height,
      };
    });
    const last = rows.length ? body.querySelector<HTMLElement>('.fn-pgl-row:last-child')!.getBoundingClientRect().bottom : body.getBoundingClientRect().top;
    const barEl = el.querySelector<HTMLElement>('.fn-pgl-bar');
    const barBox = barEl && barEl.style.display !== 'none' ? barEl.getBoundingClientRect() : null; // the drop bar of a page being dragged (PT4)
    const up = el.querySelector<HTMLElement>('.fn-pgl-head button');
    const hide = el.querySelector<HTMLElement>('[data-fn-pgl="hide"]');
    return {
      box: { left: box.left, top: box.top, width: box.width, height: box.height }, head: el.querySelector('.fn-pgl-title')!.textContent ?? '',
      up: up && up.style.visibility !== 'hidden' ? mid(up) : null, hide: hide ? mid(hide) : null,
      grip: { x: box.left + 1, y: box.top + box.height / 2 }, rows, empty: { x: box.left + box.width / 2, y: Math.min(last + 40, box.bottom - 10) },
      focus: (document.activeElement as HTMLElement | null)?.dataset?.key ?? null, room: v.contentEl.style.getPropertyValue('--fn-list-w'),
      bar: barBox ? { y: barBox.top + barBox.height / 2, x: barBox.left, width: barBox.width } : null,
    };
  },
  /** How wide the map's drawing is on screen (px). */
  mapWidth: (): number => Math.round(v.contentEl.querySelector(':scope > svg')!.getBoundingClientRect().width),
  /** A phone's page list (PT6): the 📑 button at the top right (null: not there), the dark back left of the sheet (null: no sheet), the sheet's scroll. */
  pageSheet(): { button: { x: number; y: number } | null; back: { x: number; y: number } | null; scroll: number; scrollable: boolean; width: number } {
    const b = v.contentEl.querySelector<HTMLElement>('[data-fn-pages]');
    const shown = (e: HTMLElement | null): e is HTMLElement => !!e && e.getClientRects().length > 0;
    const br = shown(b) ? b.getBoundingClientRect() : null;
    const back = v.contentEl.querySelector<HTMLElement>('.fn-pgl-back');
    const body = v.contentEl.querySelector<HTMLElement>('.fn-pgl-body');
    const root = v.contentEl.querySelector<HTMLElement>('.fn-pgl');
    return {
      button: br ? { x: br.left + br.width / 2, y: br.top + br.height / 2 } : null,
      back: back && back.style.display !== 'none' ? { x: 10, y: 300 } : null,
      scroll: body?.scrollTop ?? 0, scrollable: !!body && body.scrollHeight > body.clientHeight, width: root && root.style.display !== 'none' ? Math.round(root.getBoundingClientRect().width) : 0,
    };
  },
  /** The tab that opens the page list when it is closed: where to click, null when it is not there. */
  pageListTab(): { x: number; y: number } | null {
    const t = v.contentEl.querySelector<HTMLElement>('.fn-pgl-tab');
    if (!t || t.style.display === 'none') return null;
    const r = t.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /** The page's title as drawn (null: none drawn): its words (or the grey name), their colour, the date, the line, and its box on screen. */
  pageTitle(): { words: string; grey: boolean; date: string; rule: boolean; box: { left: number; top: number; right: number; bottom: number } } | null {
    const g = v.contentEl.querySelector(`g[data-id="${root().id}"]`);
    if (!g || !g.querySelector('[data-forma="page-rule"]')) return null;
    const texts = [...g.querySelectorAll('text')].filter((t) => !(t as SVGElement).dataset.forma);
    const r = (g.querySelector('rect') as SVGRectElement).getBoundingClientRect();
    return {
      words: texts.map((t) => t.textContent ?? '').join('\n'), grey: texts.some((t) => t.getAttribute('fill')?.includes('faint')),
      date: g.querySelector('[data-forma="page-date"]')?.textContent ?? '', rule: true,
      box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
    };
  },
  /** Field [key] of the Node titled [title], as stored (both sides of a floating Node: formaAway, formaBalanced). */
  field: (title: string, key: string): unknown => findTopic(root(), idOf(title))?.[key] ?? null,
  /** The page's title as stored. */
  rootTitle: (): string => root().title ?? '',
  /** The open map's root (on a page: the page) and its floating Nodes, as stored: id, title, attached children. */
  pageTree: (): string => JSON.stringify({ attached: attached(root()).map((t) => t.title), detached: ((root().children?.detached ?? []) as RawTopic[]).map((t) => [t.title, attached(t).map((k) => k.title)]) }),
  /** The whole file [path] as text (to compare byte for byte). */
  fileText: (p: string): string => { const b = vault.files.get(p); return b ? Array.from(b, (x) => String.fromCharCode(x)).join('') : ''; },
  /** The aria-label of the Recentre button in sight (Back to top on a page). */
  recentreLabel: (): string => ([...v.contentEl.querySelectorAll<HTMLElement>('[data-fn-recentre]')].find((b) => b.offsetParent !== null) ?? null)?.getAttribute('aria-label') ?? '',
  /** A Forma file at [path] whose central Node is [root], as it is to be in the file. */
  putRoot(path: string, root: RawTopic): void {
    const doc = readMap(newForma());
    doc.sheets[0].rootTopic = root;
    vault.files.set(path, writeMap(doc, 'forma'));
  },
  /**
   * The Pitch over the page (null: none): its path and count, the titles of the Nodes and things in sight with how high
   * their words are, how far everything drawn is from the edges, and the colour of each Node's border.
   */
  pitch() {
    const el = document.querySelector<HTMLElement>('.forma-pitch');
    const seen = pitchScreens.find((s) => s.contentEl.isConnected && !s.contentEl.closest('.is-away'));
    if (!el || !seen) return null;
    const p = seen as unknown as Record<string, unknown>, ids = [...seen.contentEl.querySelectorAll<SVGGElement>('g[data-id]')];
    const world = (p.world as SVGGElement).getBoundingClientRect(), all = (p.host as ViewHost).doc!.sheets[0].rootTopic, r = (n: number): number => Math.round(n);
    return {
      path: el.querySelector('.forma-pitch-path')!.textContent, count: el.querySelector('.forma-pitch-count')!.textContent,
      shown: [...new Map(ids.map((g) => [g.dataset.id, g])).values()].map((g) => { const t = findTopic(all, g.dataset.id!); return t ? (noteText(t) || (t.title ?? '')).split('\n')[0] || t.id : g.dataset.id!; }),
      scale: (p.viewport as Viewport).scale,
      room: { left: r(world.left), top: r(world.top), right: r(innerWidth - world.right), bottom: r(innerHeight - world.bottom) },
      full: document.fullscreenElement === document.documentElement,
      // px on the screen of the smallest words (the small number of a Node whose own come later is left out)
      words: Math.min(...ids.flatMap((g) => [...g.querySelectorAll('text')]).filter((t) => !/^\d+$/.test(t.textContent ?? '')).map((t) => parseFloat(getComputedStyle(t).fontSize) * (p.viewport as Viewport).scale)),
    };
  },
  /**
   * The middle of what a click in the Pitch would find of Node [id] (screen/stage.ts under): its number ('fold', 'later'),
   * 'door', 'link' (or a part of its address), 'play', 'note', 'page'. null: not there.
   */
  pitchSpot(what: string, id: string): { x: number; y: number } | null {
    const seen = pitchScreens.find((s) => s.contentEl.isConnected && !s.contentEl.closest('.is-away')), el = seen?.contentEl.querySelector(`g[data-id="${id}"], [data-frame="${id}"]`), found: [number, number][] = [];
    if (!seen || !el) return null;
    const r = el.getBoundingClientRect(), step = Math.max(3, Math.min(r.width, r.height) / 24);
    for (let y = r.top - 30; y <= r.bottom + 30; y += step) for (let x = r.left - 60; x <= r.right + 60; x += step) {
      const hit = seen.stage.under({ clientX: x, clientY: y });
      if (hit && (hit.do === what ? !('id' in hit) || hit.id === id : hit.do === 'link' && hit.href.includes(what))) found.push([x, y]);
    }
    const mid = (i: 0 | 1): number => found.reduce((n, p) => n + p[i], 0) / found.length;
    return found.length > 0 ? { x: mid(0), y: mid(1) } : null;
  },
  /** A dialog of the app's opens, with a field that has the focus: it takes Escape, and the other keys go to the field. */
  appDialog(): void {
    const box = document.body.appendChild(document.createElement('div')), scope = new Scope();
    box.className = 'modal-container';
    box.style.cssText = 'position:fixed;left:0;top:40px;z-index:1000';
    scope.register(null, 'Escape', () => { scopes.splice(scopes.indexOf(scope), 1); box.remove(); return false; });
    scopes.push(scope);
    box.appendChild(document.createElement('input')).focus();
  },
  /** Goes to Node [id] as a search does: a board it is in is closed for now. */
  jumpTo: (id: string): void => (sc.places as { show(id: string): void }).show(id),
  /** Every way the Pitch's own page differed from a full draw of its step. */
  pitchProblems: (): string[] => pitchFound,
  /** A Forma file with a whole tree under the central Node: [kids] are nested { id, title?, kids? }. */
  putTree(path: string, kids: { id: string; title?: string; kids?: unknown[] }[]): void {
    const doc = readMap(newForma());
    const r = doc.sheets[0].rootTopic;
    r.id = `root-${path}`;
    r.title = 'Top';
    const make = (k: { id: string; title?: string; kids?: unknown[] }): RawTopic => ({ id: k.id, title: k.title ?? k.id, ...(k.kids?.length ? { children: { attached: (k.kids as typeof kids).map(make) } } : {}) });
    r.children = { attached: kids.map(make) };
    vault.files.set(path, writeMap(doc, 'forma'));
  },
  /** The titles of the Nodes the map draws now. */
  drawnNames: (): string[] => [...v.contentEl.querySelectorAll('g[data-id]')].map((g) => titleOf((g as SVGGElement).dataset.id!)),
  /** The top bar: the words of the level row and of the path steps, the Display button, and the bar's box (null: no bar). */
  branchBar(): { levels: string[]; path: string[]; display: { text: string; off: boolean } | null; box: { left: number; top: number; width: number; height: number }; levelHeight: number } | null {
    const bar = v.contentEl.querySelector('.fn-ftabs') as HTMLElement | null;
    if (!bar || bar.style.display === 'none') return null;
    const r = bar.getBoundingClientRect();
    const levels = [...bar.querySelectorAll('.fn-ftab')] as HTMLElement[];
    const display = bar.querySelector('.fn-fdisplay') as HTMLButtonElement | null;
    return {
      levels: levels.map((b) => b.textContent ?? ''),
      path: [...bar.querySelectorAll('.fn-fstep:not(.fn-fdots)')].map((b) => b.textContent ?? ''),
      display: display ? { text: display.textContent ?? '', off: display.disabled } : null,
      box: { left: r.left, top: r.top, width: r.width, height: r.height }, levelHeight: Math.round(levels[0]?.getBoundingClientRect().height ?? 0),
    };
  },
  /** The outline panel (O2) at the right edge, following this map; folds are kept in the page's own memory, as Obsidian's local storage keeps them. */
  outlineOpen(): void {
    map.outlineClose();
    const box = document.createElement('div');
    box.id = 'smoke-outline';
    box.style.cssText = 'position:fixed;right:0;top:0;width:280px;height:100%;z-index:99999;background:#fff';
    document.body.append(box);
    outlinePanel = new OutlinePanel(box, { get: (k) => outlineMemory.get(k) ?? null, set: (k, x) => { outlineMemory.set(k, x); } });
    outlinePanel.setSource(view.screen.outline.source);
  },
  /** The panel follows no space (the Forma tab it followed is gone). */
  outlineDetach(): void { outlinePanel?.setSource(null); },
  outlineClose(): void { outlinePanel?.destroy(); outlinePanel = null; document.getElementById('smoke-outline')?.remove(); },
  /** The rows drawn now: id, words (the row's text), level, whether it is the selected one, the twisty, the dot colour. */
  outlineRows: (): { id: string; text: string; level: number; selected: boolean; twisty: string; dot: string; marks: string[]; kind: string; glyph: string; height: number }[] => [...document.querySelectorAll<HTMLElement>('#smoke-outline .fn-orow')].map((r) => ({
    id: r.dataset.id!, text: r.querySelector('.fn-olabel')!.textContent ?? '', level: Number(r.getAttribute('aria-level')), selected: r.classList.contains('fn-osel'),
    twisty: r.querySelector('.fn-otw')!.textContent ?? '', dot: ((r.querySelector('.fn-odot') ?? r.querySelector('.fn-oicon')) as HTMLElement | null)?.style.background || ((r.querySelector('.fn-oicon') as HTMLElement | null)?.style.color ?? ''), marks: [...r.querySelectorAll('mark')].map((x) => x.textContent ?? ''),
    kind: r.dataset.kind ?? '', glyph: r.querySelector('.fn-oicon')?.textContent ?? '', height: Math.round(r.getBoundingClientRect().height),
  })),
  /** The centre of the outline's row [text] (or its twisty), the filter box, in screen pixels. */
  outlinePoint(text: string, part: 'row' | 'twisty' | 'filter' = 'row'): { x: number; y: number } {
    const row = [...document.querySelectorAll<HTMLElement>('#smoke-outline .fn-orow')].find((r) => r.querySelector('.fn-olabel')?.textContent === text);
    const el = part === 'filter' ? document.querySelector<HTMLElement>('#smoke-outline .fn-outline-filter')! : part === 'twisty' ? row!.querySelector<HTMLElement>('.fn-otw')! : row!.querySelector<HTMLElement>('.fn-olabel')!;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  outlineFocusList(): void { document.querySelector<HTMLElement>('#smoke-outline .fn-outline-list')!.focus(); },
  outlineNotice: (): string => document.querySelector('#smoke-outline .fn-outline-empty')?.textContent ?? '',
  /** How many rows are in the page (only those in sight are drawn) and how tall the whole list is. */
  outlineDrawn: (): { rows: number; height: number } => ({ rows: document.querySelectorAll('#smoke-outline .fn-orow').length, height: document.querySelector<HTMLElement>('#smoke-outline .fn-outline-spacer')!.offsetHeight }),
  outlineScroll(top: number): void { document.querySelector<HTMLElement>('#smoke-outline .fn-outline-list')!.scrollTop = top; },
  /** The minimap (mapview/minimap.ts): whether it is shown, where its picture and its box are on screen, and how many boxes it was drawn from (canvas pixels with colour). */
  minimap(): { shown: boolean; picture: { x: number; y: number; w: number; h: number }; box: { x: number; y: number; w: number; h: number }; inked: boolean } | null {
    const el = v.contentEl.querySelector<HTMLElement>('.fn-minimap');
    if (!el) return null;
    const r = el.getBoundingClientRect(), b = el.querySelector<HTMLElement>('.fn-minimap-view')!.getBoundingClientRect();
    const c = el.querySelector('canvas')!;
    const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let inked = false;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 0) { inked = true; break; }
    return { shown: el.style.display !== 'none', picture: { x: r.left, y: r.top, w: r.width, h: r.height }, box: { x: b.left, y: b.top, w: b.width, h: b.height }, inked };
  },
  /** The command "Show / hide minimap". */
  toggleMinimap(): void { sc.bars.toggleMinimap(); },
  /**
   * The Display panel of the top bar and what Hide Done puts on the map (docs/design/top-bar-display.md, HD2): the button (its
   * words, the number on it, where it is), the panel's rows and Reset all (null: no panel open), the corner hint, and every
   * "✓ N" mark with the Node it is under; each with the screen pixel to click.
   */
  displayUi(): {
    button: { text: string; on: string; expanded: boolean; x: number; y: number; w: number; h: number } | null;
    panel: { rows: { option: string; checked: boolean; detail: string; x: number; y: number; h: number }[]; sections: { option: string; said: string; open: boolean; x: number; y: number; h: number }[]; choices: { option: string; label: string; checked: boolean; x: number; y: number; h: number }[]; reset: { off: boolean; x: number; y: number } | null; scope: string; sheet: boolean } | null;
    hint: { text: string; x: number; y: number; w: number; h: number } | null;
    marks: { title: string; text: string; x: number; y: number }[];
  } {
    const c = (e: Element): { x: number; y: number; w: number; h: number } => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
    const btn = v.contentEl.querySelector('.fn-fdisplay') as HTMLButtonElement | null;
    const panel = v.contentEl.querySelector('.fn-dpanel, .fn-dpanel-sheet') as HTMLElement | null;
    const hint = v.contentEl.querySelector('.fn-hidhint') as HTMLElement | null;
    return {
      button: btn && btn.offsetParent !== null ? { text: btn.textContent ?? '', on: btn.dataset.on ?? '', expanded: btn.hasAttribute('aria-expanded'), ...c(btn) } : null,
      panel: panel ? {
        rows: [...panel.querySelectorAll<HTMLElement>('.fn-drow')].map((r) => ({ option: r.dataset.option ?? '', checked: r.getAttribute('aria-checked') === 'true', detail: r.querySelector('.fn-ddetail')?.textContent ?? '', ...c(r) })),
        sections: [...panel.querySelectorAll<HTMLElement>('.fn-dsec')].map((r) => ({ option: r.dataset.option ?? '', said: r.querySelector('.fn-dsaid')?.textContent ?? '', open: r.getAttribute('aria-expanded') === 'true', ...c(r) })),
        choices: [...panel.querySelectorAll<HTMLElement>('.fn-dopt')].map((r) => ({ option: r.dataset.option ?? '', label: r.querySelector('.fn-dwords')?.textContent ?? '', checked: r.getAttribute('aria-checked') === 'true', ...c(r) })),
        reset: ((r) => (r ? { off: r.disabled, ...c(r) } : null))(panel.querySelector<HTMLButtonElement>('.fn-dreset')),
        scope: panel.querySelector('.fn-dscope')?.textContent ?? '',
        sheet: panel.classList.contains('fn-dpanel-sheet'),
      } : null,
      hint: hint && hint.style.display !== 'none' ? { text: hint.textContent ?? '', ...c(hint) } : null,
      marks: [...v.contentEl.querySelectorAll<SVGGElement>('.fn-hidmark')].map((m) => ({ title: titleOf((m.parentElement as unknown as SVGElement).dataset.id!), text: m.querySelector('text')!.textContent ?? '', ...c(m.querySelector('rect')!) })),
    };
  },
  /** The centre of a level button or a path step of the bar, in screen pixels. */
  barPoint(words: string, kind: 'level' | 'step' = 'level'): { x: number; y: number } {
    const b = [...v.contentEl.querySelectorAll(kind === 'level' ? '.fn-ftab' : '.fn-fstep')].find((x) => x.textContent === words) as HTMLElement;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  /** The path's buttons (docs/design/top-bar-display.md): each step with its › (null: none), "…", each with the screen pixel to click; [last] marks the level you are in, [pull] one with a ▾. */
  pathUi(): { steps: { label: string; last: boolean; pull: boolean; h: number; x: number; y: number; drop: { x: number; y: number } | null }[]; dots: { x: number; y: number } | null; width: number; display: { x: number; y: number } | null } {
    const c = (b: Element | null): { x: number; y: number } | null => { if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const path = v.contentEl.querySelector('.fn-fpath') as HTMLElement | null;
    const steps = [...(path?.querySelectorAll('.fn-fstep:not(.fn-fdots)') ?? [])].map((b) => {
      const next = b.nextElementSibling;
      return { label: b.textContent ?? '', last: b.hasAttribute('aria-current'), pull: b.classList.contains('fn-fpull'), h: b.getBoundingClientRect().height, ...c(b)!, drop: next && next.classList.contains('fn-fdrop') ? c(next) : null };
    });
    return { steps, dots: c(path?.querySelector('.fn-fdots') ?? null), width: Math.round(path?.getBoundingClientRect().width ?? 0), display: c(v.contentEl.querySelector('.fn-fdisplay')) };
  },
  /** The list a › opened: its lines (with where to click) and whether it has a filter box; null when none is open. */
  pathMenu(): { items: { label: string; detail: string; current: boolean; on: boolean; x: number; y: number }[]; filter: boolean } | null {
    const menu = v.contentEl.querySelector('.fn-pmenu');
    if (!menu) return null;
    const items = [...menu.querySelectorAll('.fn-pitem')].map((b) => {
      const r = b.getBoundingClientRect();
      return { label: b.querySelector('.fn-pwords')?.textContent ?? '', detail: b.querySelector('.fn-pdetail')?.textContent ?? '', current: b.hasAttribute('aria-current'), on: b.classList.contains('fn-on'), x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    return { items, filter: !!menu.querySelector('.fn-pfilter') };
  },
  /** The phone's sheet for the path bar (docs/design/path-bar.md, PB2): each heading with its lines (with where to tap and how tall they are); null when none is open. */
  pathSheet(): { heads: string[]; items: { head: string; label: string; detail: string; current: boolean; x: number; y: number; h: number }[]; top: number } | null {
    const sheet = v.contentEl.querySelector('.fn-psheet');
    if (!sheet) return null;
    const heads: string[] = [];
    const items: { head: string; label: string; detail: string; current: boolean; x: number; y: number; h: number }[] = [];
    for (const e of [...sheet.children]) {
      if (e.classList.contains('fn-pshead')) { heads.push(e.textContent ?? ''); continue; }
      const r = e.getBoundingClientRect();
      items.push({ head: heads[heads.length - 1] ?? '', label: e.querySelector('.fn-pwords')?.textContent ?? '', detail: e.querySelector('.fn-pdetail')?.textContent ?? '', current: e.hasAttribute('aria-current'), x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height });
    }
    return { heads, items, top: Math.round(sheet.getBoundingClientRect().top) };
  },
  /** Where the path bar sits (screen px) and where the space's round buttons and the note page are, to check they do not overlap. */
  barBox(): { bar: { left: number; top: number; right: number; bottom: number } | null; others: { name: string; left: number; top: number; right: number; bottom: number }[] } {
    const box = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
    const bar = v.contentEl.querySelector('.fn-ftabs') as HTMLElement | null;
    const others = [...v.contentEl.querySelectorAll('[data-fn-back], [data-fn-search], [data-fn-recentre], .fn-page, .fn-top')].map((e) => ({ name: e.getAttribute('aria-label') || e.className.toString(), ...box(e)! })).filter((o) => o.right > o.left);
    return { bar: bar && bar.style.display !== 'none' ? box(bar) : null, others };
  },
  /** Brings Node [title] into view as a link or the capture notice's Open does. */
  showTopic: (title: string): boolean => view.showTopic(idOf(title)),
  /** Writes the open file to the vault now (the notes a test put in with addNotes are not saved by themselves). */
  async saveNow(): Promise<void> {
    // Through the map's one save path (src/store/mapstore.ts): a file written behind its back reads as a newer version
    // from another device.
    const store = sc.store as MapStore;
    store.saver.save(host.doc!);
    await store.idle();
  },
  /** Renames or moves a file of the vault. */
  moveFile(from: string, to: string): void { vault.files.set(to, vault.files.get(from)!); vault.files.delete(from); },
  /** Shows the file [path] as a click on it in Obsidian's file list would. */
  async openPath(path: string): Promise<void> { v.file = new TFile(path) as never; await view.onLoadFile(v.file as never); await frames(); },
  /** The file the view shows now, and the files opened from links (path, where to look, new tab or not). */
  currentPath: (): string => v.file!.path,
  openedFiles: (): typeof openedFiles => openedFiles.map((o) => ({ ...o })),
  /** What Obsidian does when a note of the vault links to [[File.forma#^id]]: it opens the file and says where to look. */
  async setSubpath(subpath: string): Promise<void> { view.setEphemeralState({ subpath }); await frames(); },
  /** The hover text of the link with [text] in note [id]. */
  linkTitle(id: string, text: string): string {
    return ([...document.querySelectorAll(`g[data-id="${id}"] a.fn-a`)].find((x) => x.textContent === text) as HTMLElement | undefined)?.title ?? '';
  },
  /** The words of every link in note [id]. */
  linkWords: (id: string): string[] => [...document.querySelectorAll(`g[data-id="${id}"] a.fn-a`)].map((x) => x.textContent ?? ''),
  /** A link drawn in the title of Node [id] with words [text] (A3): its middle on screen, its address and the pointer over it; null when none is drawn. */
  titleLink(id: string, text: string): { x: number; y: number; href: string; cursor: string } | null {
    const t = [...document.querySelectorAll(`g[data-id="${id}"] .fn-title a[data-href]`)].find((x) => x.textContent === text);
    if (!t) return null;
    const r = t.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, href: t.getAttribute('data-href') ?? '', cursor: getComputedStyle(t).cursor };
  },
  /** The typing bar's B, I and link buttons for a title in the text box (A3): which of them show. */
  typingMarks: (): boolean[] => ['Bold', 'Italic', 'Add link'].map((l) => {
    const b = v.contentEl.querySelector(`button[aria-label="${l}"][data-typing]`) as HTMLElement | null;
    return !!b && shown(b) && shown(b.parentElement as HTMLElement) && shown(b.parentElement!.parentElement as HTMLElement);
  }),
  /** Closes the file as Obsidian does when the tab shows another one. */
  async unload(): Promise<void> { await view.onUnloadFile(); },
  /**
   * Opens the map again from its saved file with nothing measured yet, as opening it does; the time it took (ms). A first
   * open: the position kept from earlier moves is forgotten, so the map is fitted (reopening where it was left is
   * checked on its own, smoke/viewport.mjs).
   */
  async timeOpen(): Promise<number> {
    window.localStorage.removeItem('forma-last-views');
    (sc.place as { path: string | null }).path = null;
    vault.files.set('Map.forma', writeMap(host.doc!, 'forma'));
    (sc.notes as { reset(): void }).reset();
    (sc.measuring as { reset?(): void }).reset?.(); // (the Node titles' sizes too: as if the page had just been opened)
    (sc.viewport as Viewport).unfit();
    const s = performance.now();
    await view.onLoadFile(v.file as never);
    await frames();
    return performance.now() - s;
  },
  /** Fit whole map (Shift+1, the command): for a phone, whose first open of a big map shows its middle. */
  fitAll: (): void => (sc.fitting as { all(): void }).all(),
  defaultPaste: (): string | null => localStorage.getItem('forma-paste-default'),
  clearDefault: (): void => localStorage.removeItem('forma-paste-default'),
  scale: (): number => sc.scale as number,
  /** Makes the open file an .xmind (or a .forma again), to see what the view does with it. */
  setExtension(ext: string): void { v.file = new TFile(`Map.${ext}`) as never; },
  /** What the file of a picture of a shared copy is made of (src/share/pictures.ts): its bytes, or null when it does not go. */
  sharedPicture: async (name: string, path: string, crop: PictureFrom['crop'], bytes: number[]): Promise<number[] | null> => {
    const out = await sharedPicture({ name, path, crop }, new Uint8Array(bytes));
    return out && [...out];
  },
  /** Opens [sealed] of share [id] with the main key [main] (src/share/seal.ts), and seals its words again. */
  async reseal(main: number[], id: string, what: string, sealed: number[]): Promise<{ words: string; again: number[] }> {
    const keys = await ownerKeys(new Uint8Array(main), id), plain = await unseal(keys, what, new Uint8Array(sealed));
    return { words: new TextDecoder().decode(plain), again: [...await seal(keys, what, plain)] };
  },
  frames,
  wait,
};
(window as unknown as Record<string, unknown>).map = map;
