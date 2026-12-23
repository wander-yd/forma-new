// The map screen (step S5 of the standalone plan, docs/progress.md): one map file on screen, with no Obsidian in it. It
// owns one ViewHost for the open document (its file's MapStore is shared with the other screens of that file), the
// drawing, the placement and the menus; the pointers are space/gestures.ts, and the modules in mapview/ share the host
// through MapHost. Everything it needs of the app comes through a ScreenShell: the files, the vault, links, notices,
// icons, menus, and when the app's look changes or the screen comes to the front. src/view.ts is Obsidian's thin shell
// around it (a FileView); a browser or desktop app gives it another.
import { LocalBoards } from './mapview/localboards';
import { setBalanced } from './sides';
import { speed } from './core/speedlog';
import { SprintBoxes } from './mapview/sprintboxes';
import type { CardEditorEffects } from './space/cardeditor';
import { RawTopic, RawSheet, MANY_IDS, attached, detachedOf, findTopic, indexTopics } from './xmind';
import type { MapStore } from './store/mapstore';
import type { MapStores } from './store/registry';
import { DoorSheets } from './doorsheets';
import { DoorWrites } from './doorwrite';
import { DoorJoin } from './doorjoin';
import { today as todayDay } from './board/model';
import type { DeviceSizes } from './store/devicesizes';
import { Box, centreFor, drawnPlace, hasNote, layoutTree, NOTE } from './layout';
import { isNoteAt, keptProgress, lineStatuses, noteOf } from './note';
import { wikiHref } from './note/wikilink';
import { plainTitle } from './note/words';
import type { Status } from './board/model';
import { NOTE_ACTIONS, NoteAction } from './note/actions';
import { allLineIds } from './note/lines';
import { Backlink, RefScan, backlinksFor, refsIn, type Others } from './note/backlinks';
import { backlinkList, backlinkPopover, isolate } from './ui/backlinklist';
import { MAP_EXTENSIONS, newFormaPage } from './forma';
import { belowPage, placeClear } from './placement';
import { zoomInLevel, zoomOutLevel } from './zoom';
import { fitKeyOf, selectionRect } from './space/fitkeys';
import { contentBounds } from './space/minimap';
import { Direction, addChild, addSibling, navigate, toggleFold, resetWidth } from './edit';
import { extend, selectAll, toggle } from './selection';
import { ViewHost, type Command, type MenuEntry } from './viewhost';
import type { MapHost, MapPlatform } from './mapview/host';
import { font } from './space/font';
import { copyLineLinkItem, menuItems } from './viewmenu';
import { COPY, CUT, PASTE, copyPictureItem, lineLinkItem } from './menuitems';
import { blankMenu, cardMenu, contextItems, moreMenu, topicMenu } from './mapview/menus';
import { Toolbar } from './mapview/toolbar';
import { TopBar } from './mapview/topbar';
import { BranchTabs, PathBar, tabsOff } from './mapview/branchtabs';
import { dropItems, insideCount, sameLevel } from './space/pathbar';
import { PathMenu } from './mapview/pathmenu';
import { PathSheet } from './mapview/pathsheet';
import { Minimap } from './mapview/minimap';
import { DisplayPanel } from './mapview/displaypanel';
import { HiddenHint } from './mapview/hiddenhint';
import { Scrollbars } from './mapview/scrollbars';
import { PageList } from './mapview/pagelist';
import { FarCanvas } from './space/farcanvas';
import type { OutlineSource } from './outline/panel';
import { foldToLevel, unfoldAll } from './space/focus';
import { FLOATING_ID } from './floating';
import { Where } from './space/where';
import { NotePage } from './mapview/notepage';
import { NotePreview } from './mapview/notepreview';
import { onMark } from './space/notemark';
import { clipToTop, readingOrder, toggleTask } from './note/page';
import { linkBadge, pinBadge, priorityBadge, refBadge, statusBadge } from './mapview/badge';
import { SelectBoxView } from './mapview/selectbox';
import { PasteTool } from './mapview/clipboard';
import { LinkTitles } from './mapview/linktitles';
import { AttachTool } from './mapview/attachtool';
import { fileKind } from './attach/embed';
import { FrameReader } from './attach/draw';
import { firstPicture, pictureMime, titlePictureAt } from './attach/copyout';
import { saverFor } from './vault/attachhost';
import type { Dialogs, FileOut, FormaPlatform, MenuItem, MenuPoint, VaultPlatform } from './core/platform';
import { askLargeFiles } from './ui/largefiles';
import { plainDialogs } from './ui/dialogs';
import { VaultPictures } from './vault/pictures';
import { PlayerLayer } from './mapview/playerlayer';
import { pickBranch } from './mapview/branchpicker';
import { Doors } from './mapview/doors';
import { DoorFiles } from './store/doorfiles';
import type { Files } from './core/files';
import { PageMarks, type PagesMove } from './store/pagemarks';
import { TREE_KEY } from './pagetree';
import { BranchItem, branchList, moveToBranch } from './branchpick';
import { hasFileKey } from './filekey';
import { Edge, Pan, Rect, RevealReason, RevealTarget, Viewport } from './space/viewport';
import { ViewMemory, type KeyValue, type TabView } from './space/viewmemory';
import { LookMemory } from './space/lookmemory';
import { TAB_NAME_MAX, branchInView, branchLabel, cleanTabName } from './space/tabname';
import { askTabName } from './ui/nametab';
import { centreRect, firstOnPage, pageEdge, pageTitleOf, topPan } from './space/centre';
import { randomId } from './core/ids';
import { Links, linkUnder, ownerUnder } from './space/links';
import { Measuring } from './space/measure';
import { BRANCH_COLOURS, MapRender, SVG_NS } from './space/render';
import { CornerPins } from './space/pins';
import { Editing } from './space/editing';
import { Gestures } from './space/gestures';
import { NodeDrag } from './space/nodedrag';
import { WidthDrag } from './space/widthdrag';
import { TitlePictures } from './space/titlepictures';
import { SpaceObjects } from './space/objects/registry';
import { NoteBoxes } from './space/objects/notes';
import { FreeFiles } from './space/objects/files';
import { NotePictures } from './mapview/notepictures';
import { PictureViewer } from './ui/pictureview';
import { LinkFiles } from './vault/linkfiles';
import type { FormaIndex } from './note/linkindex';
import { MapCapture, capture, uncapture } from './capture';
import { openSearch } from './mapview/searchbox';
import { EntriesCache } from './search/cache';
import type { SearchEntry } from './search/entries';
import { linkTitle } from './note/linkcopy';
import { openTagBox } from './mapview/tagbox';
import { tagRows } from './tagpick';
import { allTags, tagsOf, vaultNames } from './tags';
import { takesTags } from './viewmenu';
import { hoverChange, hoverKeyOf, targetIds } from './hoverkeys';
import { drawNote, noteMeasurer } from './mapview/notebox';
import { NoteRenderer } from './mapview/noterender';
import { isMasterMap, masterMapPath } from './sprint/master';
import { OutsideSprints } from './sprint/outside';
import { readMap } from './forma';
import { isPage, pageHint } from './page';
import { canTurnBack, canTurnIntoPage, turnBack, turnIntoPage } from './centre';
import { MAX_OPEN, openSprints } from './sprint/model';
import { sprintsWithoutBox } from './sprint/box';
import { SpaceDisplay } from './space/display';
import { type LookOptions, NO_LOOK, lookCount, lookOn } from './space/hide';
import { hintText } from './space/hidemark';

/** The file a shell shows: its vault path, name ("Plan.forma") and extension ("forma"). */
export interface ShownFile {
  readonly path: string;
  readonly name: string;
  readonly extension: string;
}

/** A key the screen takes before the app's own keymap does: [mods] as Obsidian names them ('Mod' = Ctrl, or Cmd on a Mac). */
export interface ScreenKey {
  mods: ('Mod' | 'Ctrl' | 'Meta' | 'Shift' | 'Alt')[];
  key: string;
  /** Runs the key; false: it was used up (the app does nothing more with it). */
  run(e: KeyboardEvent): boolean | void;
}

/** What the map screen needs from the app it runs in (Obsidian: src/view.ts). */
export interface ScreenShell {
  /** The files, the vault, links, notices, icons, phone or not (core/platform.ts). The dialogs are the screen's own (plain page, ui/dialogs.ts). */
  readonly platform: Pick<FormaPlatform, 'files' | 'vault' | 'links' | 'notice' | 'icon' | 'isPhone' | 'fetchPage'> & {
    out?: FileOut;
    /** A notice with an Undo button that runs [undo] (a change to a card behind a door, LV4c); a plain notice when not given. */
    undoNotice?(message: string, undo: () => void): void;
  };
  /** The app's one index of the vault's Forma files (links, who links here, search), the same for every screen, so a file is read once for all of them. Left out: this screen makes its own. */
  readonly index?: FormaIndex;
  /** Renaming (and moving), deleting a file the app's own way, and the vault's folders (the page list, page-tree.md §6, PT5). Left out: the list cannot rename, move or delete. */
  readonly fileOps?: Pick<Files, 'rename' | 'remove' | 'folders'>;
  /** The file shown now, or null. The same object while one file is shown (a load compares it). */
  file(): ShownFile | null;
  /** Shows menu [items] at a point of the page, or where mouse event [at] happened; [hidden] runs when it closes. */
  menu(items: MenuItem[], at: MenuPoint | MouseEvent, hidden?: () => void): void;
  /** How far the bars at the bottom keep above the edge of the screen (CSS length): an app's own bar may cover it. */
  readonly liftBottom: string;
  /** Tells [f] when the app's look changes (theme, font): notes are measured again. Returns the way to stop. */
  onRestyle(f: () => void): () => void;
  /** Tells [f] when the screen comes to the front again (its tab is picked). Returns the way to stop. */
  onFront(f: () => void): () => void;
  /** Box sizes kept on this device, per file (store/devicesizes.ts); notes use them so a first open measures fewer. Left out: every open measures. */
  readonly sizes?: DeviceSizes;
  /** Where each file was last seen is kept here (this device, not the file). Left out: kept only while the screen lives. */
  readonly memory?: KeyValue;
  /** The Node or note box [id] of the file shown was gone to: kept among the places visited lately (Quick switch). Left out: not kept. */
  visited?(id: string, title: string): void;
  /** A phone's note page opened or closed (the web version gives the Back gesture one step per page). Left out: nobody is told. */
  pageChanged?(open: boolean): void;
  /**
   * This screen's tab, for an app that has tabs (Obsidian). The name the user gave it is kept by the app with the tab
   * (never in the file), and the app is told when the automatic part of the title (the branch in view) changes.
   */
  readonly tab?: {
    /** The name the user gave the tab; '' = none, the automatic one. */
    name(): string;
    /** Keeps [name] as the tab's name ('' = automatic). */
    rename(name: string): void;
    /** The branch in view changed: the title is read again. */
    changed(): void;
    /** The view was moved and came to rest: the tab's state (its place, tabView) is saved again. */
    moved?(): void;
    /** The Node whose branch alone this tab shows changed (null: all). The app keeps it with the tab, never in the file. */
    focusChanged?(id: string | null): void;
    /** The Display options of this tab changed (Hide Done, filters). The app saves the tab's state; never in the file. */
    lookChanged?(o: LookOptions): void;
  };
}

/** The count of who links that [target] is in (a mouse click on it opens the list), or null. */
function backlinkBadgeUnder(target: EventTarget | null): HTMLElement | SVGElement | null {
  return target instanceof Element ? target.closest<SVGElement>('[data-forma="backlinks"]') : null;
}

/**
 * What a press that began on [target] would play: the audio (or, without a frame, video) card it is in (a drawn note or a
 * Node's title), or the video whose ▶ it is on (free, in a note or in a Node's title).
 */
function playUnder(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const video = target.closest('[data-video-play]')?.closest<HTMLElement>('[data-play]');
  return video ?? target.closest<HTMLElement>('.fn-media[data-play]');
}

/** A store that lives as long as the screen: where each file was seen, for an app that keeps nothing between runs. */
function sessionStore(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); } };
}

export class MapScreen {
  /** Maps shifted on screen so a board keeps its corner when its height changes (src/space/pins.ts). This session only. */
  private readonly pins = new CornerPins();
  /** What this device keeps (where each file was seen, the page list's width and folds): the app's, else only for as long as the screen lives. */
  private readonly kept: KeyValue = this.shell.memory ?? sessionStore();
  /** Where each file was last seen on screen, on this device (space/viewmemory.ts). */
  private readonly seen = new ViewMemory(this.kept);
  /** The Display options each file was last given, on this device (space/lookmemory.ts). */
  private readonly looks = new LookMemory(this.kept);
  /** The options this tab's saved state gives the file it is about to load: they go before the file's kept ones. */
  private tabLook: LookOptions | null = null;
  /** Where this tab's saved state says it looked, until its file is drawn there; and where it looked when its file closed. */
  private tabPan: TabView | null = null;
  private leftView: TabView | null = null;
  /** The file whose position is kept as the view moves: the one shown, once it has loaded. */
  private seenPath: string | null = null;
  private seenTimer = 0;
  /** The view's size in px (kept by a ResizeObserver, so moving the map never asks the page for it). */
  private viewW = 0;
  private viewH = 0;
  private svg!: SVGSVGElement;
  private world!: SVGGElement;
  /**
   * Where the map is on screen, and the only thing that moves it (src/space/viewport.ts): this file reads tx / ty /
   * scale and asks the viewport for every pan, zoom, fit, jump and reveal.
   */
  private readonly viewport = new Viewport({
    size: () => this.mapSpace(),
    apply: () => this.applyTransform(),
    edge: () => this.pageEdge(),
    content: () => contentBounds(this.boxes),
    timers: { later: (f, ms) => window.setTimeout(f, ms), cancel: (id) => window.clearTimeout(id) },
  });
  /**
   * A page stops the view at its top left (space/centre.ts pageEdge); a mind map is free. Asked at every move and made from
   * the boxes as they are then (one pass over them, no cache: a cache would go stale when a box moves in place).
   */
  private pageEdge(): Edge | null {
    return pageEdge(this.boxes, this.mapSpace(), this.topCover);
  }
  private get tx(): number { return this.viewport.tx; }
  private get ty(): number { return this.viewport.ty; }
  private get scale(): number { return this.viewport.scale; }
  /** While the ⋮ menu is open, and just after: map taps belong to the menu. */
  private menuOpen = false;
  /** The mouse's place in the window while it is over the map (null: not over it, or a finger). */
  private mouseAt: { x: number; y: number } | null = null;
  private menuHiddenAt = 0;
  /** The rectangle of a selection box being dragged (made when the view opens). */
  private selectBox: SelectBoxView | null = null;
  /** What links, pictures and attachments need of the vault: the files, the set of them, links (core/platform.ts). */
  private readonly vaultPlatform: VaultPlatform = { files: this.shell.platform.files, vault: this.shell.platform.vault, links: this.shell.platform.links };
  /**
   * Plain-page dialogs in this screen's own document (pop-out windows have their own), not the app's. Made on first use,
   * once the shell has put the screen in its window: an element not in a page yet belongs to the main window's document.
   */
  private dialogsOfPage: Dialogs | null = null;
  private get dialogs(): Dialogs { return this.dialogsOfPage ??= plainDialogs(this.contentEl.ownerDocument); }
  /** The open file's document, undo and saving, shared by every view of the file (src/store/mapstore.ts). */
  private store: MapStore | null = null;
  /** The line at the top of a conflict copy, which is never saved (FS16). */
  private copyBar: HTMLElement | null = null;
  private measureCtx = document.createElement('canvas').getContext('2d')!;
  private toolbar: Toolbar | null = null;
  /** The format bar fixed at the top of the space (desktop, tablet). */
  private topBar: TopBar | null = null;
  /** The main-branch tabs and the path at the top of the space (mapview/branchtabs.ts). */
  private branchTabs: BranchTabs | null = null;
  /** The Display panel under the top bar's Display button (mapview/displaypanel.ts). */
  private displayPanel: DisplayPanel | null = null;
  /** The hint at the bottom left while Hide Done or a filter hides something (mapview/hiddenhint.ts). */
  private hiddenHint: HiddenHint | null = null;
  /** The small picture of the whole map at the bottom right (desktop, mapview/minimap.ts). */
  private minimap: Minimap | null = null;
  /** The thin scroll bars of a page, right and bottom (mapview/scrollbars.ts). */
  private scrollbars: Scrollbars | null = null;
  /** The page list on the right of the space (a desktop only, mapview/pagelist.ts). */
  private pageList: PageList | null = null;
  /** The open file's place in the page list as last told to the list (its own saves tell it again only when this changed). */
  private listPlace: string | undefined;
  /** The canvas the plain Nodes are painted on when zoomed far out (V4c, space/farcanvas.ts). */
  private farCanvas: FarCanvas | null = null;
  /** Where this tab is (space/where.ts): one branch or all, the floating objects together, the files above through doors. */
  /** Hide Done and the Display filters of this tab (space/display.ts, docs/design/top-bar-display.md). */
  private readonly display = new SpaceDisplay();

  private readonly where: Where = new Where({
    root: () => this.host.doc?.sheets[0].rootTopic ?? null,
    view: this.viewportView(),
    settle: () => { this.host.finishEditing?.(true); this.cancelReveal(); },
    render: () => this.render(),
    selected: () => this.host.selectedIds,
    select: (ids) => { this.host.selectedIds = ids; },
    told: (id) => {
      this.shell.tab?.focusChanged?.(id);
      if (id !== null && id !== FLOATING_ID) this.visited(id); // a branch gone into is a place visited (Quick switch)
    },
    titleSoon: () => this.readBranchSoon(),
    revealSoon: () => this.revealSoon('navigate'),
    fileUp: () => { void this.doors.up(); },
    panel: (id) => this.boxes.some((b) => b.id === id && b.panel),
    label: (title) => branchLabel(plainTitle(title)),
    tabsOff: () => tabsOff() && !this.display.on, // an option that is on keeps the bar, so that its way back is in sight
  });
  private pasteTool: PasteTool | null = null;
  private attachTool: AttachTool | null = null;
  /** The pictures notes show: the vault's files (vault/pictures.ts). */
  private pictures = new VaultPictures(this.vaultPlatform, () => this.shell.file()?.path ?? '');
  /** Plays a note's video or audio over its card (mapview/playerlayer.ts). */
  private players = new PlayerLayer(this.contentEl, (t) => this.pictures.url(t));
  /** The first frames of videos, on the space and in notes and titles (attach/draw.ts). */
  private readonly frames = new FrameReader<VaultPictures>(this.pictures,
    (target, pics) => { const path = pics.path(target); return path ? () => this.vaultPlatform.files.readBytes(path) : null; },
    (target, size, pics) => { pics.learn(target, size); this.drawSoon(); });
  /** A note box opened as a sheet from the bottom of the view (phones, mapview/notepage.ts). */
  private notePage = this.makeNotePage();
  /** The note page was open when the shell was last told (pageChanged). */
  private pageWasOpen = false;
  /** Where the view was when a card of a Sprint box opened its note's page: the view goes back there when the page closes (M5). */
  private sprintReturn: Pan | null = null;
  private readonly host = new ViewHost({
    filePath: () => this.shell.file()?.path ?? null,
    pictureFile: (target, from) => this.pictureFile(target, from),
    newSprint: (pin, here) => this.sprintBoxes.askNew(pin, here),
    undoElsewhere: () => this.doorWrites.undoKey(),
    outsideSprints: () => this.outside.open,
    deleting: (ids) => this.sprintBoxes.doorsGoing(ids),
    titled: (id, was) => { void this.doors.typed(id, was); },
    cancelReveal: () => this.cancelReveal(),
    render: (onlySelection) => this.render(onlySelection),
    plainNote: (text, width, id) => this.plainNote(text, width, id),
    drawnPlace: (t) => this.drawnPlaces()(t),
    notice: (message) => { this.shell.platform.notice(message); },
    edit: (id) => {
      if (this.objects.edit(id)) return;
      const box = this.boxes.find((b) => b.id === id);
      if (!box) return;
      if (this.shell.platform.isPhone && box.noteLines) this.openNotePage(id); // a phone reads a note on its page first
      else this.editing.start(box);
    },
    insertInEditor: (id, text) => this.editing.insert(id, text),
    lineInEditor: (id, index, taken, make) => {
      const ed = this.editing.editorFor(id);
      return ed ? { lid: ed.lineId(index, taken, make ?? randomId), text: ed.text } : null;
    },
  });

  /** What this file needs of the vault for links: the other Forma files, the search of the Ctrl+K box (vault/linkfiles.ts). */
  private readonly linkFiles = new LinkFiles(this.vaultPlatform, () => this.shell.file()?.path ?? '', () => this.host.doc?.sheets[0].rootTopic ?? null, (c) => this.host.clipboard.claimLine(c), this.shell.index);
  /** Following and drawing links (space/links.ts); it asks this view for the map's size, the moving and the Obsidian glue. */
  private readonly links = new Links({
    files: this.linkFiles,
    filePath: () => this.shell.file()?.path ?? '',
    root: () => this.host.doc?.sheets[0].rootTopic ?? null,
    boxes: () => this.boxes,
    world: () => this.world,
    // The part of the view a followed link brings its note into: not what the note page covers.
    viewSize: () => ({ w: this.mapSpace().w, h: Math.max(1, this.contentEl.clientHeight - (this.notePage.size === 'half' ? this.notePage.cover : 0)) }),
    scale: () => this.scale,
    pan: () => this.viewport.pan,
    jumpTo: (pan) => this.viewport.jumpTo(pan),
    fitted: () => this.viewport.fitted,
    render: () => this.render(),
    updateChrome: () => this.updateChrome(),
    revealSoon: () => this.revealSoon('navigate'),
    cancelReveal: () => this.cancelReveal(),
    finishEditing: () => this.host.finishEditing?.(true),
    selectedIds: () => this.host.selectedIds,
    setSelectedIds: (ids) => { this.host.selectedIds = ids; },
    select: (id) => { this.host.selected = id; },
    change: (f) => this.host.change(f),
    setNoteBody: (id, text) => this.host.setNoteBody(id, text),
    lineRect: (b, index) => this.lineRect(b, index),
    showLine: (id, index) => this.showLine(id, index),
    visited: (id) => this.visited(id),
    revealLocal: (root, id) => { const left = this.where.leaveFor(id), shown = this.display.reveal(id); return this.objects.reveal(root, id) || left || shown; },
    openInVault: (link, newTab) => this.openInVault(link, newTab),
    openExternal: (href) => { window.open(href, '_blank'); },
    openFile: (path, id, newTab) => this.openForma(path, id, newTab),
    notice: (message) => { this.shell.platform.notice(message); },
    now: () => Date.now(),
  });

  /** The files a door's move touches (store/doorfiles.ts): the new map file, the trash, the Nodes in another file. */
  private readonly doorFiles = new DoorFiles({
    files: this.vaultPlatform.files,
    stores: { open: (path) => this.stores.openWhole(path), release: (store) => this.stores.release(store) },
    exists: (path) => !!this.vaultPlatform.vault.get(path),
    known: () => this.linkFiles.index.knownFiles().map((f) => f.path),
    notice: (message) => { this.shell.platform.notice(message); },
  });

  /** What the page list writes (store/pagemarks.ts, page-tree.md PT3): pages' places, a page deleted. */
  private readonly pageMarks = new PageMarks({
    stores: { open: (path) => this.stores.openWhole(path), release: (store) => this.stores.release(store) },
    files: this.shell.fileOps,
    made: { create: (path, bytes) => this.doorFiles.create(path, bytes), discard: (path) => this.doorFiles.discard(path) },
    settled: () => this.stores.settled(),
    notice: (message) => { this.shell.platform.notice(message); },
  });

  /** Doors to other Forma files (map-levels.md, LV2): how they look, opening one in this tab, the way back up. */
  private readonly doors = new Doors({
    doc: () => this.host.doc,
    path: () => this.shell.file()?.path ?? '',
    index: () => this.linkFiles.index,
    exists: (path) => !!this.vaultPlatform.vault.get(path),
    open: (path, anchor) => this.openForma(path, anchor, false),
    change: (edit) => this.host.change(edit, false, true),
    derive: (edit) => this.host.change(edit, false, true, true, true),
    render: () => this.render(),
    drawnDoors: () => this.boxes.filter((b) => b.doorMark).map((b) => b.id),
    notice: (message) => { this.shell.platform.notice(message); },
    pick: (items, onPick, placeholder) => { void pickBranch(this.dialogs, 'forma-doors', items, onPick, placeholder); },
    files: this.doorFiles,
    stores: { open: (path) => this.stores.openWhole(path), release: (store) => this.stores.release(store) },
    saves: () => {
      const store = this.store;
      return store ? { get failures() { return store.saver.failures; }, readOnly: store.readOnly, idle: () => store.idle(), asFile: (sheets) => store.saver.asFile?.(sheets) ?? sheets } : null;
    },
    restartUndo: () => this.store?.restartUndo(),
    removing: (id) => this.sprintBoxes.doorsGoing([id]),
    named: (name) => this.linkFiles.named(name),
    typedIn: () => this.editing.preview?.id ?? null,
    revealTyping: () => this.revealSoon('editor'),
    layout: (root) => this.mapLayout(root),
  });

  /**
   * Typing on the map (space/editing.ts): the text box over a title, the note editor over a note, a new note not typed
   * in yet. It asks this view for the document, the drawing and a reveal; this file only reads what is open.
   */
  private readonly editing = new Editing({
    host: this.host,
    viewport: this.viewport,
    container: this.contentEl,
    page: this.contentEl.ownerDocument,
    svg: () => this.svg,
    mobile: () => this.shell.platform.isPhone,
    typeInPage: (id) => this.typeInNotePage(id),
    otherTags: () => this.otherTags(),
    unpin: (id) => this.pins.drop(id),
    boxes: () => this.boxes,
    layout: (root) => this.mapLayout(root, true), // where an edited Node is drawn: Hide Done and the filters count
    plainNote: (text, width, id) => this.plainNote(text, width, id),
    render: () => this.render(),
    typedKeepsSize: () => this.drawing.typedKeepsSize(),
    updateChrome: () => this.updateChrome(),
    revealSoon: (reason) => this.revealSoon(reason),
    cancelReveal: () => this.cancelReveal(),
    keyboardOpen: () => !!this.toolbar?.keyboardOpen,
    topInset: () => this.topCover,
    icon: (el, name) => this.shell.platform.icon(el, name),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    ownFile: () => this.shell.file()?.path ?? null,
    links: this.linkFiles,
    pastePictures: (files) => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    notice: (m) => this.shell.platform.notice(m),
    pictures: this.pictures,
    lineMenu: (id, index, at) => this.showEditorLineMenu(id, index, at),
    otherLineIds: (id) => this.otherLineIds(id),
  });

  /** What a card editor needs, shared by the in-place boards and the Sprint boxes (space/cardeditor.ts). */
  private readonly cardEditing: CardEditorEffects = {
    container: this.contentEl, pictures: this.pictures,
    editor: editor => this.editing.lend(editor),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    ownFile: () => this.shell.file()?.path ?? null,
    links: this.linkFiles,
    pastePictures: files => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    otherTags: () => this.otherTags(),
    above: this.shell.platform.isPhone,
  };

  private readonly localBoards = new LocalBoards(this.host, {
    ...this.cardEditing,
    pictures: this.pictures,
    outsideSprints: () => this.outside.open,
    show: (src, alt) => this.viewer.open(src, alt),
    desktop: !this.shell.platform.isPhone,
    corner: id => { const b = this.boxes.find(x => x.id === id); return b ? { x: b.x, y: b.y } : null; },
    pin: (id, x, y) => this.pinCorner(id, x, y),
    world: (x, y) => { const r = this.svg.getBoundingClientRect(); return this.viewport.toWorld({ x: x - r.left, y: y - r.top }); },
    sides: () => {
      const root = this.host.doc?.sheets[0].rootTopic;
      if (!root) return null;
      const kids = this.measuring.together(() => layoutTree(root, this.measuring.titles(root), this.measuring.note, undefined, this.measuring.tags)).filter(b => b.depth === 1 && !b.floating);
      return kids.length ? kids.filter(b => b.side === 1).length : null;
    },
    drawn: () => this.boxes,
    cancelReveal: () => this.cancelReveal(),
    forgetTap: () => this.gestures.forgetTap(),
    keepCorner: (sheet, id, corner) => this.keepCorner(sheet, id, corner),
    unpin: (id) => this.pins.drop(id),
    boardMenu: (id, x, y) => {
      const doc = this.host.doc, box = this.boxes.find((b) => b.id === id);
      if (!doc || !box) return;
      this.host.finishEditing?.(true);
      this.host.selected = id;
      this.render();
      this.showMenu(topicMenu(doc.sheets[0].rootTopic, this.boxes, [id], box, this.sprintBoxes.forMenu(), false, null, this.linkedItem(id), null, this.where.id), { x, y });
    },
    redraw: () => { this.render(); this.contentEl.focus({ preventScroll: true }); },
    // A board card let go on a Sprint box is pinned there (Sprint module M4).
    sprint: (id, x, y, drop) => this.sprintBoxes.pinCard(id, x, y, drop),
    openCard: id => this.openBoardCard(id),
    cardMenu: ids => cardMenu(this.host.doc!.sheets[0].rootTopic, ids, this.sprintBoxes.forMenu()),
    kept: () => this.notes.keptLook(),
    keptWrong: () => this.drawSoon(),
    // A door on a board lists its file's tasks; a change to one is written to that file (LV4e part 2).
    doors: () => this.doorJoin,
    writes: () => this.doorWrites,
    openIn: (path, id) => this.links.open(wikiHref(`${path}#^${id}`)),
    notice: (message) => { this.shell.platform.notice(message); },
  });

  /** The files behind the doors of the master map, read for the Sprint boxes (LV4b): drawn again when one comes or changes. */
  private readonly doorSheets = new DoorSheets(this.linkFiles.index, () => this.render());

  /**
   * This file's joined read, for the boards and the status marks (LV4e part 2): its doors' files hung under them. Its own
   * reads: the ones above follow the master map, and a read forgets what its map's doors do not reach.
   */
  private readonly joinSheets = new DoorSheets(this.linkFiles.index, () => this.render());
  private readonly doorJoin = new DoorJoin(this.joinSheets, () => this.shell.file()?.path ?? null, () => this.host.revision);

  /** The master map's Sprints while this file is behind one of its doors, so its Nodes can be put in them from here (LV4d). */
  private readonly outside = new OutsideSprints({
    master: () => masterMapPath(),
    own: () => this.shell.file()?.path ?? null,
    readMaster: async (path) => {
      try { return readMap(await this.linkFiles.index.bytesOf(path)).sheets[0]; } catch { return null; }
    },
    sheets: this.doorSheets,
    changed: () => this.render(),
  });

  /** A Sprint box's changes to cards behind doors, written to the files they live in (LV4c, src/doorwrite.ts). */
  readonly doorWrites = new DoorWrites({
    stores: { open: (path) => this.stores.openWhole(path), release: (store) => this.stores.release(store) },
    host: this.host,
    notice: (message) => { this.shell.platform.notice(message); },
    undoNotice: (message, undo) => {
      const p = this.shell.platform;
      if (p.undoNotice) p.undoNotice(message, undo);
      else p.notice(message);
    },
    wrote: (path, sheet) => { this.doorSheets.wrote(path, sheet); this.joinSheets.wrote(path, sheet); },
    day: () => todayDay(),
    restartUndo: () => this.store?.restartUndo(),
  });

  /** The Sprint boxes of the master map (docs/design/sprint-module.md). */
  private readonly sprintBoxes = new SprintBoxes(this.host, {
    ...this.cardEditing, desktop: !this.shell.platform.isPhone, colours: BRANCH_COLOURS,
    master: () => isMasterMap(this.shell.file()?.path),
    outsideSprints: () => this.outside.open,
    redraw: () => { this.render(); this.contentEl.focus({ preventScroll: true }); },
    render: () => this.render(),
    dialogs: () => this.dialogs,
    notice: message => { this.shell.platform.notice(message); },
    drawn: () => this.boxes,
    typing: () => this.drawing.typing,
    here: () => this.gestures.floatingPoint,
    revealSoon: () => this.revealSoon('navigate'),
    leave: () => {
      this.sprintReturn = null;
      this.notePage.close();
      this.cancelReveal();
      this.gestures.blankTapAt = null;
    },
    viewWidth: () => this.mapSpace().w,
    jumpTo: pan => this.viewport.jumpTo(pan),
    openMap: id => { this.showTopic(id); },
    doors: this.doorSheets,
    writes: this.doorWrites,
    openIn: (path, id) => this.links.open(wikiHref(`${path}#^${id}`)),
    tagBox: (root, ids, toggle) => this.tagBox(root, ids, toggle),
    // A phone tapped a card of a Sprint box: a note opens as a page (it is selected and brought up above the sheet), else the Node is selected.
    openCard: id => {
      if (this.host.multiMode) {
        // In the multi-select mode a tap on a card picks it, as a tap on a Node does.
        this.host.selectedIds = toggle(this.host.selectedIds, id, true);
        this.render();
      } else if (this.boxes.some(b => b.id === id && b.noteLines)) {
        const pan = this.viewport.pan; // the page brings the note into view; closing it comes back to the list
        this.openNotePage(id);
        if (this.notePage.isOpen) this.sprintReturn = pan;
      } else { this.host.finishEditing?.(true); this.host.selected = id; this.render(); }
    },
    copy: text => { void navigator.clipboard.writeText(text).then(() => this.shell.platform.notice('Forma: copied.'), () => this.shell.platform.notice('Forma: could not copy.')); },
    openMenu: (entries, x, y) => this.showMenu(entries, { x, y }),
    boxMenu: b => topicMenu(this.host.doc!.sheets[0].rootTopic, this.boxes, this.host.selectedIds, b, this.sprintBoxes.forMenu(), true),
    kept: () => this.notes.keptLook(),
    keptWrong: () => this.drawSoon(),
  });

  /** A picture shown full screen (a free picture opened, ui/pictureview.ts). */
  private readonly viewer = new PictureViewer(this.contentEl);

  /** The free pictures on the space (space/objects/files.ts, docs/design/free-attachments.md). */
  private readonly freeFiles = new FreeFiles({
    host: this.host,
    pictures: this.pictures,
    scale: () => this.scale,
    mobile: () => this.shell.platform.isPhone,
    redraw: () => this.render(),
    learned: (target, size) => { this.pictures.learn(target, size); this.drawSoon(); },
    frames: this.frames,
    show: (src, alt) => this.viewer.open(src, alt),
    play: (card) => this.players.open(card),
    openFile: (target) => this.openInVault(target, true),
    vaultPath: (target) => this.pictures.path(target),
    openPath: (path) => this.vaultPlatform.links.open({ path }, true),
    out: this.shell.platform.out ?? null,
    putIntoNote: (id) => this.notePictures.putIntoNote(id),
    takeOut: (id) => this.notePictures.takeOut(id),
    notice: (message) => { this.shell.platform.notice(message); },
    now: () => Date.now(),
  });

  /** Pictures going into a note box and out of it (mapview/notepictures.ts, F2). */
  private readonly notePictures = new NotePictures({
    host: this.host,
    viewport: this.viewport,
    boxes: () => this.boxes,
    world: () => this.world,
    viewRect: () => this.svg.getBoundingClientRect(),
    scale: () => this.scale,
    lineSpans: (text, width) => this.notes.lineSpans(text, width),
    plain: (text, width, id) => this.plainNote(text, width, id),
    contentEl: this.contentEl,
    draggingPicture: () => this.editing.draggingPicture,
    takePictureOut: () => this.editing.takePictureOut(),
  });

  /**
   * Every kind of space object, registered once (space/objects/): the drawing, the pointers and the Node drag ask these,
   * never which kind a Node is; so do the right-click menu, the clipboard keys and the arrow keys (N7), the commands and
   * the phone's ⋮ menu (S5). The screen still asks the Sprint boxes for New Sprint and Show Sprint (the app's commands).
   */
  private readonly objects = new SpaceObjects([
    this.localBoards,
    this.sprintBoxes,
    this.freeFiles,
    new NoteBoxes({
      drawNote,
      content: (b) => this.notes.draw(b),
      contentKey: (b) => this.notes.drawKey(b),
      editing: () => this.editing.preview?.id,
      selectedIds: () => this.host.selectedIds,
      hovered: () => this.gestures.hoverId,
      gripShown: (b) => this.gestures.gripShown(b),
      mobile: () => this.shell.platform.isPhone,
      scale: () => this.scale,
      pageTyping: () => this.notePage.isTyping,
      progress: (id) => this.noteProgress(id),
      marks: (b) => this.noteMarks(b),
    }, this.notePictures.surface),
  ]);

  /** A selected Node's side border dragged to set its width (space/widthdrag.ts). */
  private readonly widthDrag = new WidthDrag({
    host: this.host,
    scale: () => this.scale,
    render: () => this.render(),
    cursor: (css) => { this.svg.style.cursor = css; },
    timers: window,
  });

  /** The pictures written in Node titles: picked, and resized by their handles (space/titlepictures.ts). */
  private readonly titlePictures = new TitlePictures({
    host: this.host,
    boxes: () => this.boxes,
    scale: () => this.scale,
    mobile: () => this.shell.platform.isPhone,
    render: () => this.render(),
    timers: window,
  });

  /** Nodes lifted and dropped: the preview and the move (space/nodedrag.ts). */
  private readonly nodeDrag = new NodeDrag({
    host: this.host,
    viewport: this.viewport,
    boxes: () => this.boxes,
    world: () => this.world,
    viewRect: () => this.svg.getBoundingClientRect(),
    render: () => this.render(),
    updateChrome: () => this.updateChrome(),
    objects: this.objects,
    unpin: (id) => this.pins.drop(id),
    keepCorner: (sheet, id, corner) => this.keepCorner(sheet, id, corner),
    // A board or Sprint box painted as its grey outline zoomed far out (G3): nothing lands in it.
    greyAt: (p) => {
      const grey = this.drawing.painted;
      return grey.size > 0 && this.boxes.some((b) => b.panel && grey.has(b.id) && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    },
  });

  /**
   * The pointers on the map (space/gestures.ts): taps, pans, pinches, the wheel, the holds and drags that lift a Node,
   * draw a selection box or pull a border. It asks this view for what a gesture acts on; this file registers its events.
   */
  private readonly gestures = new Gestures({
    host: this.host,
    viewport: this.viewport,
    timers: window,
    now: () => Date.now(),
    mobile: () => this.shell.platform.isPhone,
    boxes: () => this.boxes,
    viewRect: () => this.svg.getBoundingClientRect(),
    viewHeight: () => this.contentEl.clientHeight,
    capture: (pointerId) => {
      this.contentEl.focus({ preventScroll: true });
      this.contentEl.setPointerCapture(pointerId);
    },
    cursor: (css) => { this.svg.style.cursor = css; },
    render: (onlySelection) => this.render(onlySelection),
    updateChrome: () => this.updateChrome(),
    revealSoon: () => this.revealSoon('navigate'),
    targets: {
      typing: typingIn,
      // (The line with an attachment's link does not scroll: the wheel over it pans the map.)
      textBox: (t) => t instanceof HTMLTextAreaElement && !t.classList.contains('fn-source'),
      inObject: (t, ctrl) => this.objects.ownsPress(t, ctrl) || this.titlePictures.ownsPress(t) || backlinkBadgeUnder(t) !== null,
      object: (t) => this.objects.tapAt(t),
      link: linkUnder,
      owner: ownerUnder,
      play: playUnder,
    },
    menuBusy: () => this.menuOpen || Date.now() - this.menuHiddenAt < 400,
    showMenu: (e) => this.showDesktopMenu(e),
    toggleFold: () => this.toggleFoldSelected(),
    showHidden: (id) => this.showHidden(id),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    play: (card) => this.players.open(card),
    notePage: this.notePage,
    openNotePage: (id) => this.openNotePage(id),
    editNodeNote: (id) => this.preview.edit(id),
    openDoor: (id) => { void this.doors.open(id); },
    picture: { is: (id) => this.freeFiles.has(id), open: (id) => this.freeFiles.open(id) },
    editing: this.editing,
    selectBox: () => this.selectBox,
    lift: this.nodeDrag,
    width: this.widthDrag,
  });

  /** The page icon of a card the mouse was last on (anchors its note window). */
  private iconOver: HTMLElement | null = null;

  /** The window that shows a Node's note when the mouse rests on it (mapview/notepreview.ts). */
  private readonly preview = new NotePreview({
    contentEl: this.contentEl,
    pictures: this.pictures,
    target: (e) => {
      // The page icon of a card (Kanban or Sprint, NP1b): cards open it from the icon only.
      // (duck-typed: a node of a pop-out window is not an `Element` of this window)
      const icon = (e.target as Element | null)?.closest?.<HTMLElement>('[data-note-icon]') ?? null;
      if (icon?.dataset.noteIcon) { this.iconOver = icon; return { id: icon.dataset.noteIcon, via: 'icon' }; }
      const p = this.gestures.local(e);
      const b = this.gestures.hit(p);
      if (!b?.noteMark) return null;
      const at = this.viewport.toWorld(p);
      return { id: b.id, via: onMark(b, at.x, at.y) ? 'icon' : 'node' };
    },
    node: (id) => {
      const b = this.boxes.find((x) => x.id === id);
      const doc = this.host.doc;
      const t = doc ? findTopic(doc.sheets[0].rootTopic, id) : null;
      if (!t || !hasNote(t)) return null;
      const note = noteOf(t);
      if (b?.noteMark) return { title: b.lines.join(' ').trim(), note, rect: this.viewport.rectToScreen({ x: b.x, y: b.y, w: b.w, h: b.h }), side: b.side };
      // A card of a board or a Sprint box: beside the card (its page icon is what the mouse is on), to the right first.
      // The icon the mouse is on (the same Node can be a card in a board and in a Sprint box); after a redraw, the first with its id.
      const over = this.iconOver?.isConnected && this.iconOver.dataset.noteIcon === id ? this.iconOver : null;
      const icon = over ?? [...this.contentEl.querySelectorAll<HTMLElement>('[data-note-icon]')].find((x) => x.dataset.noteIcon === id);
      const at = (icon?.closest<HTMLElement>('[data-task],[data-scard],[data-cand],[data-sub]') ?? icon)?.getBoundingClientRect();
      if (!at) return null;
      const origin = this.contentEl.getBoundingClientRect();
      return { title: plainTitle(t.title ?? '').trim(), note, rect: { x: at.left - origin.left, y: at.top - origin.top, w: at.width, h: at.height }, side: 1 };
    },
    // Not while a button is down, a Node is dragged or its border pulled, a title or note is typed in, a menu or the list
    // of who links here is open, or a note page covers the map.
    busy: () => this.gestures.pressing || this.nodeDrag.active || this.widthDrag.active || this.host.typing || this.menuOpen
      || this.listShut !== null || this.notePage.isOpen,
    openLink: (href, id) => this.links.open(href, false, id),
    built: (note) => this.links.mark(note),
    // Typing in the window (NP4): the same editor and the same one undo step as a note box; the map's keys go to it.
    links: () => this.linkFiles,
    ownFile: () => this.shell.file()?.path ?? null,
    otherLineIds: (id) => this.otherLineIds(id),
    pastePictures: (files) => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    notice: (m) => this.shell.platform.notice(m),
    topInset: () => this.topCover,
    icon: (el, name) => this.shell.platform.icon(el, name),
    lend: (id, editor, end) => {
      this.editing.pageTyping(editor && end ? { id, editor, end } : null);
      this.updateChrome();
    },
    typed: (id, text, initial, save) => this.editing.nodeNoteTyped(id, text, initial, save),
  });

  /**
   * [contentEl]: the element the map fills (the shell's). [stores]: the app's one store per map file, so two tabs (or a
   * pop-out window) of a file share one document.
   */
  constructor(readonly contentEl: HTMLElement, private readonly shell: ScreenShell, private readonly stores: MapStores) {}

  /** What close() undoes: the page listeners, the observers, the watches. */
  private readonly cleanups: (() => void)[] = [];
  private register(f: () => void): void { this.cleanups.push(f); }
  private listen<K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, f: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void;
  private listen<K extends keyof DocumentEventMap>(el: Document, type: K, f: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions): void;
  private listen(el: EventTarget, type: string, f: (e: never) => void, opts?: AddEventListenerOptions): void {
    const run = f as unknown as EventListener;
    el.addEventListener(type, run, opts);
    this.register(() => el.removeEventListener(type, run, opts));
  }

  /** The keys the screen takes before the app's keymap: the shell registers them once the screen is open (open()). */
  readonly keys: ScreenKey[] = [];

  /** The screen is shown: builds the map's elements and listens to the page. */
  open(): void {
    this.keys.length = 0;
    const el = this.contentEl;
    el.replaceChildren();
    el.classList.add('xmind-trial');
    el.style.position = 'relative';
    el.style.overflow = 'hidden';
    el.style.touchAction = 'none'; // we handle pan / pinch ourselves
    el.style.padding = '0';
    this.svg = this.contentEl.ownerDocument.createElementNS(SVG_NS, 'svg');
    this.svg.style.width = '100%';
    this.svg.style.height = '100%';
    this.svg.style.display = 'block';
    // Positioned, so it sits over the canvas of the far look (V4c) that comes before it.
    this.svg.style.position = 'relative';
    // Dragging over the map never selects its text: a selection there turns a later Ctrl+drag into the browser's
    // own drag and drop, which cancels the press (seen with the box selection).
    this.svg.style.userSelect = 'none';
    this.svg.style.webkitUserSelect = 'none';
    this.world = this.contentEl.ownerDocument.createElementNS(SVG_NS, 'g');
    this.svg.appendChild(this.world);
    el.appendChild(this.svg);
    const far = new FarCanvas({ parent: el, under: this.svg, viewport: this.viewport, viewSize: () => this.viewSize() });
    this.farCanvas = far;
    this.register(() => { far.destroy(); if (this.farCanvas === far) this.farCanvas = null; });

    // The pointers on the map (space/gestures.ts).
    this.listen(el, 'pointerdown', (e) => this.titlePictures.pressAnywhere(e), { capture: true });
    // Which pointers are down anywhere on the map, its objects' handles too: while one is, a move of the view takes
    // nothing off the page (space/render.ts refill). Let go anywhere in the window.
    // When the last one is let go, what a held move left far away is taken off. A pointer whose release never comes here
    // (the window lost the focus, the app went to the background) is forgotten then, or nothing would ever be taken off.
    this.listen(el, 'pointerdown', (e) => { this.down.add(e.pointerId); }, { capture: true });
    const release = (id: number | null): void => {
      if (id === null) this.down.clear();
      else this.down.delete(id);
      if (this.down.size === 0) this.drawing.refill(true);
    };
    const page = this.contentEl.ownerDocument;
    for (const type of ['pointerup', 'pointercancel'] as const) this.listen(page, type, (e) => release(e.pointerId), { capture: true });
    this.listen(page, 'visibilitychange', () => { if (page.visibilityState === 'hidden') release(null); });
    const win = page.defaultView;
    if (win) {
      const blur = (): void => release(null);
      win.addEventListener('blur', blur);
      this.register(() => win.removeEventListener('blur', blur));
    }
    this.listen(el, 'pointerdown', (e) => this.gestures.down(e));
    this.listen(el, 'pointermove', (e) => this.gestures.move(e));
    this.listen(el, 'pointerup', (e) => this.gestures.up(e));
    this.listen(el, 'pointercancel', (e) => this.gestures.up(e, true));
    this.listen(el, 'wheel', (e) => this.gestures.wheel(e), { passive: false });
    this.listen(el, 'contextmenu', (e) => this.gestures.contextMenu(e));
    this.listen(el, 'click', (e) => {
      const badge = backlinkBadgeUnder(e.target);
      if (badge?.dataset.id) { e.stopPropagation(); this.showBacklinks(badge.dataset.id); }
    });
    this.listen(el, 'pointerleave', (e) => this.gestures.pointerLeave(e.buttons !== 0));
    // The note window of a Node (mapview/notepreview.ts): opens when the mouse rests, closes on a press, the wheel or leaving.
    this.listen(el, 'pointermove', (e) => this.preview.move(e));
    // Where the mouse is, for the quick keys on hover (hoverkeys.ts); a finger is never hovering.
    this.listen(el, 'pointermove', (e) => { this.mouseAt = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY }; });
    this.listen(el, 'pointerleave', () => { this.mouseAt = null; });
    this.listen(el, 'pointerdown', () => this.preview.close('press'));
    this.listen(el, 'wheel', () => this.preview.close(), { passive: true });
    this.listen(el, 'pointerleave', () => this.preview.away());
    // Obsidian mobile's side panels must not hear the touches on the map.
    this.listen(el, 'touchstart', (e) => this.gestures.keepTouch(e), { passive: false });
    this.listen(el, 'touchmove', (e) => this.gestures.keepTouch(e), { passive: false });

    // Back to this tab, or the app back in front: the file may have synced in meanwhile (an Android phone may send no
    // change event for it), so the map's store looks at the disk (docs/design/file-sync.md FS8).
    this.register(this.shell.onFront(() => { this.store?.check(); this.pageList?.refresh(); }));
    const doc = this.contentEl.ownerDocument; // the screen's own window (a pop-out has its own document)
    this.listen(doc, 'visibilitychange', () => { if (doc.visibilityState === 'visible') this.store?.check(); });

    // Keyboard: the view takes focus when the map is touched or clicked.
    el.tabIndex = 0;
    el.style.outline = 'none';
    this.listen(el, 'keydown', (e) => this.onKey(e));
    this.selectBox = new SelectBoxView(el);
    this.buildModules();
    // Obsidian's keymap takes Ctrl/Cmd+Enter before any page listener and
    // stops it; the shell offers the screen's keys first (a view Scope there, checked on the tablet).
    // Copy / cut / paste / duplicate topics. While a title is being typed
    // the text box keeps the normal text clipboard (return true = not ours).
    const topicKeys: [string, () => void][] = [
      ['C', () => this.host.send({ do: 'copy' })],
      ['X', () => this.host.send({ do: 'cut' })],
      ['V', () => this.host.send({ do: 'paste' })],
      ['D', () => this.host.duplicateSelected()],
      // Xmind's select-all and zoom keys; Obsidian would otherwise zoom the whole app.
      ['A', () => { this.selectEverything(); this.render(); }],
      ['=', () => this.zoomCentre(zoomInLevel(this.scale))],
      ['-', () => this.zoomCentre(zoomOutLevel(this.scale))],
      ['0', () => this.zoomCentre(1)],
    ];
    for (const [key, run] of topicKeys) {
      this.keys.push({ mods: ['Mod'], key, run: (e) => {
        // A line of the page list has the focus: Cut, Copy and Paste are the list's (PT5), never the map's Nodes.
        if (['C', 'X', 'V'].includes(key) && this.pageList?.has(this.contentEl.ownerDocument.activeElement)) return !this.pageList.writeKey(e);
        if (this.host.finishEditing || !this.host.doc || typingIn(this.contentEl.ownerDocument.activeElement)) return true;
        if (key === 'C' && this.preview.selecting()) return true; // words selected in the note window: the browser copies them
        // An object that stays out (a Sprint box: one box per Sprint) is not copied, cut, duplicated or pasted into: the
        // rest of the selection is.
        const kept = this.objects.leaveOut(this.host.selectedIds);
        if (['C', 'X', 'D', 'V'].includes(key) && kept.length < this.host.selectedIds.length) {
          this.host.selectedIds = kept;
          if (key !== 'V' && kept.length === 0) { this.render(); return false; }
        }
        // Ctrl+V with the map focused is left to the browser: its paste event shows the files on the clipboard (a video
        // from Snipping Tool), which the clipboard read cannot (AttachTool.onPaste).
        if (key === 'V' && this.attachTool && this.contentEl.contains(this.contentEl.ownerDocument.activeElement)) return true;
        run();
        return false;
      } });
    }
    for (const mods of [['Mod'], ['Ctrl']] as ScreenKey['mods'][]) {
      this.keys.push({ mods, key: 'Enter', run: (e) => this.editing.enterKey(e) });
    }
    // The page list's keys that write (PT3), while one of its lines has the focus: Obsidian's keymap would give Ctrl+N to
    // its own New note first. The list runs a key once, whichever of the two hears it first.
    const listKeys: [ScreenKey['mods'], string][] = [[['Mod'], 'N'], [['Alt', 'Shift'], 'ArrowUp'], [['Alt', 'Shift'], 'ArrowDown'], [['Alt', 'Shift'], 'ArrowRight'], [['Alt', 'Shift'], 'ArrowLeft'], [['Mod', 'Alt'], 'M']];
    for (const [mods, key] of listKeys) this.keys.push({ mods, key, run: (e) => !(this.pageList?.writeKey(e) ?? false) });
    // Tab / Shift+Tab while a box is open indent its text. Another plugin's Tab hotkey (Notebook Navigator's search
    // bar) would otherwise take the key; the view scope is offered it first, like Ctrl+Enter above.
    for (const mods of [[], ['Shift']] as ScreenKey['mods'][]) {
      this.keys.push({ mods, key: 'Tab', run: (e) => this.editing.tabKey(e, mods.includes('Shift')) });
    }
    // The note editor's own keys (pm/commands.ts): Obsidian's keymap would otherwise give some of them to its own
    // commands first. The editor runs a key once, whichever of the two hears it first.
    const editorKeys: [ScreenKey['mods'], string][] = [
      [['Mod'], 'B'], [['Mod'], 'I'], [['Mod'], 'U'], [['Mod'], 'K'], [['Mod'], 'Z'], [['Mod'], 'Y'], [['Mod', 'Shift'], 'Z'],
      [['Mod'], '/'], [['Mod'], '.'], [['Mod', 'Alt'], 'H'], [['Mod', 'Alt'], '1'], [['Mod', 'Alt'], '2'], [['Mod', 'Alt'], '3'],
    ];
    for (const [mods, key] of editorKeys) {
      this.keys.push({ mods, key, run: (e) => this.editing.editorKey(e) });
    }
    this.listen(el, 'mouseover', (e: MouseEvent) => this.links.hover(e));
    // The map moves by tx / ty only; never let the browser scroll this view.
    this.listen(el, 'scroll', () => {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    });

    // The view often has no size yet when the file loads, so fit() skips.
    // Fit only on first usable size. Keyboard and pane changes keep the same world transform.
    const ro = new ResizeObserver(() => this.resized());
    ro.observe(this.contentEl);
    this.register(() => ro.disconnect());
    this.register(() => this.cancelReveal());
    this.register(() => this.keepView());
    this.register(() => this.win.clearTimeout(this.branchTimer));
    this.notes.onWrong = () => this.drawSoon(); // a kept size was wrong: laid out again with the measured one
    // The device's look for kept sizes includes how a sample board comes out (boards and Sprint boxes keep theirs too, G2).
    this.notes.lookMore = () => this.localBoards.sample();
    this.register(() => this.notes.destroy());
    this.register(() => this.players.close());
    // A theme or font change changes how big notes are drawn.
    this.register(this.shell.onRestyle(() => { this.notes.reset(); this.measuring.reset(); this.objects.restyle(); this.farCanvas?.restyle(); this.drawing.forget(); this.measuredBecause('css-change', () => this.render()); }));
    // Pictures: drawn again when a file comes, goes or is renamed (or Obsidian's link index catches up), and when a
    // picture with no stored size has loaded and its size is known.
    this.notes.setPictures(this.pictures, (target, size, from) => { if (this.pictures.of(from ?? null).learn(target, size)) this.drawSoon(); });
    this.pictures.useFrames((target, pics) => this.frames.frame(target, pics));
    this.notes.onBuilt = (note) => this.links.mark(note);
    this.register(() => window.clearTimeout(this.drawFrame));
    // Only an attachment going or moving can change what a note or a Node's title shows; a file coming or the link index catching up, one it missed.
    // Who links here changes when another Forma file is saved, renamed or removed, or the link index catches up.
    this.register(this.vaultPlatform.vault.watch((event, f) => {
      if (event === 'delete' || event === 'rename') { if (f && fileKind(f.name) !== 'note') this.drawSoon(); }
      else if (event !== 'modify' && this.pictures.missing.size > 0) this.drawSoon();
      // This file's own save changes nothing about the other files, so it does not read them again.
      const own = f?.path !== undefined && f.path === this.shell.file()?.path;
      if (event === 'index' || (f && !(own && event === 'modify') && MAP_EXTENSIONS.includes(f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase()))) this.refreshBacklinks();
    }));
    this.register(() => window.clearTimeout(this.othersTimer));
    this.register(() => this.doorSheets.close());
    this.register(() => this.joinSheets.close());
  }

  /** The space changed its size, or the page list opened, closed or changed its width: what is on screen is worked out again. */
  private resized(): void {
    this.pageList?.place(); // its width keeps to the window's
    ({ w: this.viewW, h: this.viewH } = this.mapSpace());
    this.branchTabs?.update(); // the level row and the path fold to the new width
    this.setNoteView(); // notes the new size brings into view show, whatever happens next
    this.drawing.refill(); // and so do the Nodes and lines
    this.readBranchSoon(); // a tab that had no size when it opened (in the background) learns its branch now
    if (this.host.finishEditing) {
      if (!this.notePage.isTyping) this.revealSoon('keyboard'); // typing in the page: the map is under it, nothing to show
      return;
    }
    if (this.host.doc && !this.viewport.fitted) { this.render(); this.links.settle(); }
  }

  private drawFrame = 0;
  /** Draws the map again in a moment (a burst of picture events makes one redraw). */
  private drawSoon(): void {
    if (this.drawFrame) return;
    this.drawFrame = window.setTimeout(() => { this.drawFrame = 0; if (this.host.doc) this.render(); }, 50);
  }

  /** What the map modules use of the app (core/platform.ts): the shell's notices and icons, the screen's dialogs. */
  private readonly mapPlatform: MapPlatform = ((screen: MapScreen): MapPlatform => ({
    notice: (message, ms) => { screen.shell.platform.notice(message, ms); },
    icon: (el, name) => screen.shell.platform.icon(el, name),
    isPhone: screen.shell.platform.isPhone,
    get dialogs() { return screen.dialogs; },
    fetchPage: screen.shell.platform.fetchPage,
  }))(this);

  /** The bars, the paste tool and the commands this view runs itself. */
  private buildModules(): void {
    const view = this;
    const host: MapHost = {
      view: this.host,
      platform: this.mapPlatform,
      contentEl: this.contentEl,
      svg: this.svg,
      get boxes() { return view.boxes; },
      get floatingPoint() { return view.gestures.floatingPoint; },
      set floatingPoint(p) { view.gestures.floatingPoint = p; },
      get blankTapAt() { return view.gestures.blankTapAt; },
      set blankTapAt(p) { view.gestures.blankTapAt = p; },
      get lastTapPoint() { return view.gestures.lastTapPoint; },
      get tx() { return view.tx; },
      get ty() { return view.ty; },
      get scale() { return view.scale; },
      get pressing() { return view.gestures.pressing; },
      get canLinkBack() { return view.links.canGoBack; },
      get pageOpen() { return view.notePage.isOpen; },
      get titleTyped() { return view.editing.titleTyped; },
      isSprintBox: (id) => view.sprintBoxes.has(id),
      isCropping: (id) => view.freeFiles.isCropping(id),
      get canShowSprint() { return view.canShowSprint; },
      get topBarShown() { return !!view.topBar?.shown; },
      liftBottom: this.shell.liftBottom,
      layout: () => this.mapLayout(this.host.doc!.sheets[0].rootTopic),
      pasteFiles: () => this.attachTool?.pasteFromClipboard() ?? Promise.resolve(false),
      addPastedFiles: (files) => this.attachTool?.addPasted(files) ?? Promise.resolve(),
      pastePictures: (files) => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    };
    this.register(() => this.host.bus.clear());
    this.host.bus.on('command', (c) => this.run(c));
    // A step back or forward may bring an old door title or path back: the doors read their files again (X4).
    this.host.bus.on('stepped', () => { void this.doors.refresh(); });
    this.pasteTool = new PasteTool(host);
    new LinkTitles(host);
    this.attachTool = new AttachTool(host, {
      state: () => { const file = this.shell.file(); return !file ? 'none' : file.extension === 'xmind' ? 'xmind' : 'ok'; },
      save: saverFor(this.vaultPlatform, this.pictures),
      askLarge: (files) => askLargeFiles(this.dialogs, files),
    });
    // A phone has no bar at the top (its format bar is above the keyboard): none is made.
    if (!this.shell.platform.isPhone) {
      this.topBar = new TopBar(host, {
        editor: () => this.editing.editor,
        pastePictures: (files) => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
        changed: () => this.updateChrome(),
        context: () => {
          const doc = this.host.doc;
          return doc ? contextItems(doc.sheets[0].rootTopic, this.boxes, this.host.selectedIds, this.where.id, (id) => this.sprintBoxes.has(id), (id) => this.freeFiles.has(id)) : [];
        },
        newNote: () => {
          const size = this.viewSize();
          if (size) this.editing.newNoteAt({ x: size.w / 2, y: Math.max(120, size.h / 3) });
        },
        more: (x, y) => this.showSelectionMenu(x, y),
      });
      this.register(() => this.topBar?.destroy());
    }
    // The top bar (⌂ › path, the level row, Display): on a phone too (the format bar is not there, the round buttons are: it sits between them).
    this.branchTabs = new BranchTabs(host, {
      bar: (): PathBar | null => {
        const root = this.host.doc?.sheets[0].rootTopic;
        if (!root) return null;
        const all = this.where.levels(root);
        if (!all) return null;
        // What Hide Done or a filter hides is not a button (the › lists still name it, so a jump to it works).
        const hidden = this.display.on ? this.display.result?.hidden : undefined;
        const levels = hidden ? all.filter((x) => !hidden.has(x.id)) : all;
        const label = (title: string): string => branchLabel(plainTitle(title));
        const path = this.where.path(root).map((s) => ({ ...s, inside: insideCount(root, s) }));
        path[path.length - 1].beside = sameLevel(root, path, label).length; // (its ▾, and the phone's sheet, list them)
        return { levels, path };
      },
      go: (id) => this.where.go(id),
      menu: new PathMenu(host.contentEl),
      sheet: this.shell.platform.isPhone ? new PathSheet(host.contentEl) : undefined,
      beside: () => {
        const root = this.host.doc?.sheets[0].rootTopic;
        if (!root) return [];
        const label = (t: string): string => branchLabel(plainTitle(t));
        return sameLevel(root, this.where.path(root), label);
      },
      inside: (step) => {
        const root = this.host.doc?.sheets[0].rootTopic;
        if (!root) return [];
        const path = this.where.path(root);
        const at = path.findIndex((x) => x.kind === step.kind && x.id === step.id);
        const through = at >= 0 ? path[at + 1]?.id : undefined;
        return dropItems(root, step, (t) => branchLabel(plainTitle(t))).map((x) => ({ ...x, current: x.id === through }));
      },
      display: (anchor, keyboard) => this.displayPanel?.toggle(anchor, keyboard),
      options: () => lookCount(this.display.options),
      changed: () => this.updateChrome(),
      place: () => (this.topBar?.shown ? { top: this.topBar.height, left: 0 } : { top: 52, left: 60 }),
    });
    this.register(() => this.branchTabs?.destroy());
    this.displayPanel = new DisplayPanel(host.contentEl, this.shell.platform.isPhone, {
      look: () => this.display.options,
      set: (o) => this.setLook(o),
      hidden: () => this.hiddenCount,
      tags: () => { const root = this.host.doc?.sheets[0].rootTopic; return root ? allTags(root) : []; },
    });
    this.register(() => this.displayPanel?.close());
    this.hiddenHint = new HiddenHint(host, { text: () => hintText(this.display.options, this.hiddenCount), show: () => this.setLook(NO_LOOK) });
    this.register(() => this.hiddenHint?.destroy());
    this.minimap = new Minimap(host, {
      boxes: () => this.boxes,
      colour: (b) => this.drawing.colourOf(b),
      view: () => {
        const size = this.viewSize();
        return size ? { visible: this.viewport.visible(size), scale: this.scale } : null;
      },
      moveBy: (dx, dy) => this.gestures.moveMap(dx, dy),
      changed: () => this.updateChrome(),
    });
    this.register(() => this.minimap?.destroy());
    this.scrollbars = new Scrollbars(host, {
      edge: () => this.pageEdge(),
      view: () => {
        const size = this.viewSize();
        return size ? { visible: this.viewport.visible(size), scale: this.scale, size } : null;
      },
      topInset: () => this.topCover,
      moveBy: (dx, dy) => this.gestures.moveMap(dx, dy),
    });
    this.register(() => this.scrollbars?.destroy());
    this.pageList = new PageList(host, {
      path: () => this.shell.file()?.path ?? null,
      filesNow: () => this.linkFiles.index.pageFilesNow(),
      files: () => this.linkFiles.index.pageFiles(),
      open: (path, newTab) => {
        this.host.finishEditing?.(true);
        this.vaultPlatform.links.open({ path }, newTab);
      },
      // A file coming, going or renamed, or another file saved (a sync, another window). This file's own saves only when
      // its place in the list changed (another tab's list, or a sync, wrote it: PT3); the saves of what is typed change none.
      watch: (on) => this.vaultPlatform.vault.watch((event, f) => {
        if (event === 'index') return;
        if (event === 'modify' && (!f || !MAP_EXTENSIONS.includes(f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase()))) return;
        if (event === 'modify' && f!.path === this.shell.file()?.path) {
          const place = JSON.stringify(this.store?.doc.sheets[0]?.rootTopic?.[TREE_KEY] ?? null);
          if (place === this.listPlace) return;
          this.listPlace = place;
        }
        on();
      }),
      memory: this.kept,
      top: () => this.topCover,
      changed: () => this.resized(),
      menu: (items, at) => this.shell.menu(items, at),
      write: (writes) => this.pageMarks.write(writes),
      create: async (path, mark) => {
        try {
          await this.doorFiles.create(path, newFormaPage(new Date(), mark));
          return true;
        } catch (e) {
          this.shell.platform.notice(`Forma: could not make the page: ${(e as Error).message}`);
          return false;
        }
      },
      ...(this.shell.fileOps?.rename ? {
        rename: async (from: string, to: string) => {
          try { await this.shell.fileOps!.rename!(from, to); return true; } catch (e) { this.shell.platform.notice(`Forma: could not rename: ${(e as Error).message}`); return false; }
        },
      } : {}),
      ...(this.shell.fileOps?.remove ? { remove: (path: string) => this.pageMarks.remove(path) } : {}),
      ...(this.shell.fileOps?.rename ? { movePages: (plan: PagesMove) => this.pageMarks.move(plan) } : {}),
      copyPages: (plan) => this.pageMarks.copy(plan),
      ...(this.shell.fileOps?.folders ? { folders: () => this.shell.fileOps!.folders!() } : {}),
      taken: (path) => this.doorFiles.taken(path),
      copy: async (text) => { try { await navigator.clipboard.writeText(text); } catch { /* no clipboard here */ } },
      notice: (message) => { this.shell.platform.notice(message); },
    });
    this.register(() => this.pageList?.destroy());
    this.toolbar = new Toolbar(host, (f) => this.register(f), () => {
      if (this.editing.input) this.revealSoon('keyboard');
    }, () => this.pageList?.toggleSheet(true));
  }

  /** A file is open on a desktop: the commands that plan (New Sprint) can run. A phone only captures and views. */
  get hasFile(): boolean { return !this.shell.platform.isPhone && !!this.host.doc; }

  /**
   * The status mark by each card line of a note that was a board (Kanban 6c), where the lines are drawn now. Only a note
   * that kept its lines has any (note/linemarks.ts); a note that was never a board costs one field check.
   */
  private noteMarks(b: Box): { y: number; h: number; status: Status }[] {
    const floating = (this.host.doc?.sheets[0].rootTopic.children?.detached ?? []) as RawTopic[];
    const t = floating.find((x) => x.id === b.id);
    const status = t ? lineStatuses(t) : null;
    if (!status || b.noteText === undefined) return [];
    const spans = this.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX));
    return spans.flatMap((s) => (status.has(s.line) ? [{ y: s.y, h: s.h, status: status.get(s.line)! }] : []));
  }

  /** The Progress a note that was a board keeps (Kanban 6b), shown on a phone too. */
  private noteProgress(id: string): { done: number; total: number } | null {
    // Note boxes float, so only the top of the file is searched: this runs for every note on every redraw.
    const floating = (this.host.doc?.sheets[0].rootTopic.children?.detached ?? []) as RawTopic[];
    const t = floating.find((x) => x.id === id);
    return t ? keptProgress(t) : null;
  }

  /**
   * A floating object that changed shape keeps its top-left corner where it is seen now, [corner]: its saved centre
   * moves instead, so the screen shift that held a board's corner (pinCorner) can go.
   */
  private keepCorner(sheet: RawSheet, id: string, corner: { x: number; y: number }): void {
    const t = findTopic(sheet.rootTopic, id);
    const b = this.mapLayout(sheet.rootTopic).find((x) => x.id === id);
    if (t?.position && b) t.position = centreFor(b, corner);
  }

  /**
   * A board that gets taller or shorter (a lane folded, a card opened) keeps its top-left corner, like a note box.
   * The map it sits in is shifted on screen by what the layout moved the board; the tree and the view stay as they are.
   */
  private pinCorner(id: string, x: number, y: number): void {
    if (this.pins.hold(this.boxes, id, x, y)) this.render();
  }

  /** How many px at the top of the space the bars cover (the format bar, and the branch tabs under it). */
  private get topCover(): number { return Math.max(this.topBar?.height ?? 0, this.branchTabs?.bottom ?? 0); }

  // ------------------------------------------------------------ show one branch only (docs/design/outline-view.md, O1)

  /** The Node whose branch alone is shown now (null: all). */
  get focus(): string | null { return this.where.id; }

  /** The tab was saved looking at one branch (null: all): it is shown again. [now]: the file is already shown (else its load draws). */
  restoreFocus(id: string | null, now: boolean): void { this.where.restore(id, now); }

  /** Shows only the branch of Node [id] (the tabs, the menu, Ctrl+;), or all branches with null. The view goes to what is shown. */
  setFocus(id: string | null): void { this.where.go(id); }

  // ------------------------------------------------------------ Hide Done and filters (docs/design/top-bar-display.md, HD1)

  /** What Hide Done and the filters of this tab have on. */
  get look(): LookOptions { return this.tabLook ?? this.display.options; }

  /** Sets Hide Done and the filters of this tab (the Display panel, the command), and keeps them for the file; the map is drawn again. */
  setLook(o: LookOptions): void {
    if (!this.display.set(o)) return;
    const path = this.shell.file()?.path;
    if (path !== undefined) this.looks.set(path, this.display.options);
    this.shell.tab?.lookChanged?.(this.display.options);
    if (this.host.doc) this.render();
  }

  /**
   * The options to keep in the tab's saved state; null to keep none. A tab with nothing on says so only when the file has
   * options kept (another tab of it turned them on), else it would take those on its next load.
   */
  savedLook(): LookOptions | null {
    if (this.tabLook) return this.tabLook;
    const o = this.display.options, path = this.shell.file()?.path;
    return lookOn(o) || (path !== undefined && lookOn(this.looks.get(path))) ? o : null;
  }

  /** The tab was saved with these options: they are on again. [now]: the file is already shown (else its load sets them). */
  restoreLook(o: LookOptions, now: boolean): void {
    this.tabLook = now ? null : o;
    if (now && this.display.set(o) && this.host.doc) this.render();
  }

  /** The command "Hide Done": on or off; says how many it hid. */
  toggleHideDone(): void {
    const on = !this.display.options.hideDone;
    this.setLook({ ...this.display.options, hideDone: on });
    const n = this.display.result?.hidden.size ?? 0;
    this.shell.platform.notice(on ? `Hide Done: ${n} hidden` : 'Hide Done off');
  }

  /** How many Nodes Hide Done and the filters hide now (the corner's "N hidden"); 0 with nothing on. */
  get hiddenCount(): number { return lookOn(this.display.options) ? this.display.result?.hidden.size ?? 0 : 0; }

  /** The "✓ N" under Node [id] was clicked: what is hidden right there shows (until the options change). */
  showHidden(id: string): void {
    if (this.display.open(id) && this.host.doc) this.render();
  }

  /** What stays in sight whatever Hide Done and the filters say: the selection (rule 8) and the branch looked at alone. */
  private keptInSight(): string[] {
    const focus = this.where.id;
    return focus === null || focus === FLOATING_ID ? this.host.selectedIds : [...this.host.selectedIds, focus];
  }

  /** The viewport as the look reads it (space/where.ts): read when asked, so it can be made before the viewport is. */
  private viewportView(): { readonly fitted: boolean; readonly pan: Pan; unfit(): void } {
    const vp = (): Viewport => this.viewport;
    return { get fitted() { return vp().fitted; }, get pan() { return vp().pan; }, unfit: () => vp().unfit() };
  }

  /** Fold the branch under [id] to [level], or unfold all of it (null). One undo step; the file keeps the folds, as for any fold. */
  private foldBranch(id: string, level: 1 | 2 | 3 | null): void {
    // What the screen draws as a board is one piece, with no levels in it.
    const panels = this.objects.panels();
    const skip = (t: RawTopic): boolean => panels?.measure(t) !== undefined;
    this.host.finishEditing?.(true);
    this.host.change(() => {
      const root = this.host.doc!.sheets[0].rootTopic;
      const changed = level === null ? unfoldAll(root, id, skip) : foldToLevel(root, id, level, skip);
      return changed ? id : null;
    }, false, true);
  }

  /** Balance both sides of floating Node [id], or stop (one undo step; the selection stays). */
  private balance(id: string, on: boolean): void {
    this.host.finishEditing?.(true);
    this.host.change(() => {
      const t = findTopic(this.host.doc!.sheets[0].rootTopic, id);
      return t && setBalanced(t, on) ? id : null;
    }, false, true);
  }

  /**
   * The map laid out (with the branch looked at alone). [drawn]: as drawn, with what Hide Done and the filters hide left
   * out; else with every Node of the file, so that something new is placed clear of a hidden Node too, and a page made from
   * the map has every Node.
   */
  private mapLayout(root: RawTopic, drawn = false): Box[] {
    return this.drawing.layout(root, undefined, drawn);
  }

  private run(c: Command): void {
    // A space object's own command (Turn into Kanban, Show Sprint, End Sprint, a picture's items) is the object's.
    if (this.objects.run(c)) return;
    switch (c.do) {
      case 'board-open': this.showTopic(c.id); break;
      case 'show-note': this.openNotePage(c.id); break;
      case 'link-back': this.links.goBack(); break;
      case 'add-link': {
        const box = this.host.selectedIds.length === 1 ? this.boxes.find((b) => b.id === this.host.selected) : undefined;
        if (box) this.editing.addLink(box);
        break;
      }
      case 'title-mark': this.editing.markTitle(c.mark); break;
      case 'title-link': this.editing.linkTitle(); break;
      case 'search': this.searchSpace(); break;
      case 'recentre': this.recentre(); break;
      case 'turn': if (c.to === 'page') this.turnIntoPage(); else this.turnBack(); break;
      case 'backlinks': this.showBacklinks(c.id); break;
      case 'door': this.runDoor(c.act, c.id ?? this.host.selected); break;
      case 'add-child': this.addChildTopic(); break;
      case 'add-sibling': this.addSiblingTopic(false); break;
      case 'add-from-editor': this.editing.handOver(() => (c.child ? this.addChildTopic() : this.addSiblingTopic(false))); break;
      case 'fold': this.toggleFoldSelected(); break;
      case 'focus-branch': this.where.go(c.id); break;
      case 'fold-level': this.foldBranch(c.id, c.level); break;
      case 'unfold-all': this.foldBranch(c.id, null); break;
      case 'balance': this.balance(c.id, c.on); break;
      case 'reset-width': this.resetWidthSelected(); break;
      case 'move-to': this.moveTo(); break;
      case 'tags': this.openTags(); break;
      case 'more': this.showMoreMenu(c.event); break;
      case 'note': {
        const a = NOTE_ACTIONS.find((x) => x.key === c.key);
        if (!a || !this.host.doc) break;
        // A note that is only a picture turned into one node is a picture Node, drawn where it was (a plain Node would show the raw ![[…]] line).
        if (a.key === 'topic' && this.notePictures.takeOut(c.id)) break;
        // A board folded back into a note keeps its top-left corner, as the note did when it became the board (6b).
        const board = a.key === 'note' ? this.boxes.find((b) => b.id === c.id && b.panel && b.floating) : undefined;
        const corner = board ? { x: board.x, y: board.y } : null;
        let folded = false;
        this.host.change(() => {
          const sheet = this.host.doc!.sheets[0];
          const next = this.runNoteAction(a, sheet, c.id, this.host.selectedIds);
          if (next !== null && corner) { this.keepCorner(sheet, c.id, corner); folded = true; }
          return next;
        });
        // Its corner is in the file now: the screen shift that held it goes (only when the board did fold).
        if (folded) { this.pins.drop(c.id); this.render(); }
        break;
      }
    }
  }

  /** What the search box made of this space, kept until the document changes (Q7). */
  private readonly searchEntries = new EntriesCache();

  /** Search (Ctrl+F, the Search command): a box to find a note or Node by its words; choosing one goes there like a link (docs/design/search.md). */
  searchSpace(): void {
    if (!this.host.doc) return;
    this.host.finishEditing?.(true);
    const entries = this.searchEntries.get(this.host.revision, this.host.doc.sheets[0].rootTopic);
    openSearch(this.contentEl.ownerDocument, entries, () => this.linkFiles.searchEntries(), () => this.linkFiles.vaultTags(), (to) => {
      // A note of another Forma file opens that file at the note, as a link to it does.
      if (to.file !== undefined) this.links.open(wikiHref(`${to.file}#^${to.id}`));
      else {
        if (!this.links.goTo(to.id)) this.shell.platform.notice('Forma: cannot find that');
        this.contentEl.focus(); // Alt+← goes back from here
      }
    });
  }

  /**
   * Tags… (a Node's menu, the command of that name): the tag box over the selected Nodes and note boxes that take tags
   * (design 2026-12-15, docs/design/tags.md). A click gives the tag to all of them or takes it from all, one undo step each;
   * the box stays open to tick several. The tags of the other Forma files are listed after this file's, once read.
   */
  openTags(from: readonly string[] = this.host.selectedIds): void {
    if (!this.host.doc) return;
    // (setTagOn gives it only to the Nodes that take tags, as the box lists them.)
    this.tagBox(() => this.host.doc?.sheets[0].rootTopic ?? null, from, (name, on) => { this.host.setTagOn([...from], name, on); });
  }

  /**
   * The tag box over the Nodes [from] of the tree [read] gives now (this map, or a Sprint box's joined read for cards behind
   * doors, LV4c) that take tags; [toggle] gives a tag to all of them or takes it from all.
   */
  private tagBox(read: () => RawTopic | null, from: readonly string[], toggle: (name: string, on: boolean) => void): void {
    this.host.finishEditing?.(true);
    const root0 = read();
    const ids = root0 ? from.filter((x) => takesTags(root0, findTopic(root0, x) ?? null)) : [];
    if (ids.length === 0) { this.shell.platform.notice('Select a node or note to tag'); return; }
    let others: string[] = [];
    openTagBox(this.contentEl.ownerDocument, {
      rows: (query) => {
        const root = read();
        return root ? tagRows(root, ids.map((x) => findTopic(root, x)).filter((t): t is RawTopic => !!t), others, query) : [];
      },
      toggle,
      loaded: (refresh) => {
        void this.otherTags().then((names) => { others = names; refresh(); });
      },
      onClose: () => this.contentEl.focus({ preventScroll: true }),
    });
  }

  /**
   * Move to…: a search box of branches (all but what is selected and what is under it); the picked one gets the
   * selection as its last children, in one undo step, and stays selected. The plugin's "Move selected to…" too.
   */
  moveTo(): void {
    if (!this.host.doc) return;
    this.host.finishEditing?.(true);
    const root = this.host.doc.sheets[0].rootTopic;
    // One selection for both the list and the move, taken after any edit has finished.
    const ids = this.host.selectedIds.filter((x) => { const t = findTopic(root, x); return x !== root.id && !(t && hasFileKey(t)); });
    if (ids.length === 0) { this.shell.platform.notice('Select a node or note to move'); return; }
    const items = branchList(root, ids);
    void pickBranch(this.dialogs, this.shell.file()?.path ?? '', items, (item) => {
      if (!this.host.doc) return;
      const r = this.host.doc.sheets[0].rootTopic;
      if (!this.host.change(() => moveToBranch(r, ids, item.id))) return; // nothing moved (already there)
      this.host.selectedIds = ids.filter((x) => findTopic(r, x));
      this.render();
      this.shell.platform.notice(`Moved to ${item.path}`);
    }, 'Move to… (type a branch)');
  }

  // ------------------------------------------------------ quick capture (src/obsidian/capture.ts)

  /** Every branch of this map, for the capture panel's @ list. */
  /** The branches of this map for quick capture, or null while it has not loaded (then the file is read). */
  branchItems(): BranchItem[] | null {
    return this.host.doc ? branchList(this.host.doc.sheets[0].rootTopic, []) : null;
  }

  /**
   * Quick capture into this open map: [text] becomes the last child of [branchId] (Inbox when null), as one undo
   * step. What is selected and on screen stays (Open on the notice shows the new topic). Returns the capture and
   * the branch's path, or null when nothing was typed or the map has not loaded.
   */
  captureHere(text: string, branchId: string | null, tags: string[] = []): { capture: MapCapture; path: string } | null {
    if (!this.host.doc) return null;
    // A title being edited is saved first, so the redraw does not drop it.
    this.host.finishEditing?.(true);
    const root = this.host.doc.sheets[0].rootTopic;
    let r: MapCapture | null = null;
    // A new Inbox on a page goes under what is drawn, at its left (with one branch shown only part is drawn: it is guessed then).
    const at = isPage(root) ? belowPage(root, this.where.id === null && !this.display.on ? this.boxes : undefined) : undefined;
    this.host.change(() => { r = capture(root, text, branchId, at, tags); return r ? (r as MapCapture).id : null; }, false, true);
    const done = r as MapCapture | null;
    if (!done) return null;
    return { capture: done, path: branchList(root, []).find((i) => i.id === done.branchId)?.path ?? '' };
  }

  /** Takes capture [c] out again (the capture notice's Undo), as its own undo step; false if it changed since. */
  uncaptureHere(c: MapCapture): boolean {
    if (!this.host.doc) return false;
    this.host.finishEditing?.(true);
    const root = this.host.doc.sheets[0].rootTopic;
    let ok = false;
    this.host.change(() => { ok = uncapture(root, c); return ok ? '' : null; }, false, true);
    return ok;
  }

  /** The Node or note box [id] was gone to: the app keeps it among the places visited lately. */
  private visited(id: string): void {
    const root = this.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, id) : null;
    if (!root || !t || !this.shell.visited) return;
    // (a Node with tags and no words is named by them, as in the list)
    const title = (isNoteAt(root, id) ? linkTitle(t) : plainTitle(t.title ?? '')) || tagsOf(t).map((x) => `#${x}`).join(' ');
    if (title !== '') this.shell.visited(id, title);
  }

  /** What Quick switch reads of the open space: its Nodes as they are now (text still being typed is finished first) and the selected one. Null with nothing open. */
  quickHere(): { selected: string | null; entries: SearchEntry[] } | null {
    if (!this.host.doc) return null;
    this.host.finishEditing?.(true);
    return { selected: this.host.selected, entries: this.searchEntries.get(this.host.revision, this.host.doc.sheets[0].rootTopic) };
  }

  /** Goes to the Node or note box [id] of the open space, as a link does (Quick switch; Alt+← goes back). */
  goToPlace(id: string): void {
    this.notePage.close(); // (a phone's note page lies over the map)
    if (!this.links.goTo(id)) this.shell.platform.notice('Forma: cannot find that');
    this.contentEl.focus({ preventScroll: true });
  }

  /** Selects topic [id] and brings it on screen (the capture notice's Open). */
  showTopic(id: string): boolean {
    if (!this.host.doc || !findTopic(this.host.doc.sheets[0].rootTopic, id)) return false;
    const left = this.where.leaveFor(id), shown = this.display.reveal(id);
    if (this.objects.reveal(this.host.doc.sheets[0].rootTopic, id) || left || shown) this.render();
    this.host.selected = id;
    this.render();
    this.revealSoon('navigate');
    return true;
  }

  /** Runs a note action; the maps it makes keep clear of the notes and maps already on the canvas. */
  private runNoteAction(a: NoteAction, sheet: RawSheet, id: string, ids: string[]): string | null {
    const had = new Set((detachedOf(sheet.rootTopic)).map((t) => t.id));
    const next = a.run(sheet, id, ids);
    if (next === null || (a.key !== 'map' && a.key !== 'paragraphs')) return next;
    // The note's own spot first, then the parts split off after it, each below the one before.
    const made = detachedOf(sheet.rootTopic).map((t) => t.id).filter((x) => x === id || !had.has(x));
    placeClear(sheet, made.map((x) => [x]), () => this.mapLayout(sheet.rootTopic));
    return next;
  }

  /**
   * Right-click on a line while a note is typed in on the map: Copy link to line, and the system menu's Cut, Copy and Paste
   * (the editor's own right-click shows this in place of the system's, which has no link item).
   */
  private showEditorLineMenu(id: string, index: number, at: { x: number; y: number }): void {
    const editor = this.editing.editorFor(id);
    const root = this.host.doc?.sheets[0].rootTopic;
    if (!editor || !root) return;
    const m: MenuItem[] = [];
    const picture = editor.pictureAt(index);
    if (picture) m.push(...menuItems([copyPictureItem(picture), '-'], this.host.send));
    if (editor.linkable(index)) { // judged by the note as typed so far, not by what was last saved
      m.push(...menuItems([lineLinkItem(id, index), '-'], this.host.send));
    }
    const doc = editor.dom.ownerDocument;
    const run = (cmd: 'cut' | 'copy'): void => { editor.view.focus(); doc.execCommand(cmd); };
    m.push(
      // The text's own clipboard, not the map's: only the words and icons are the menu table's.
      { title: CUT.title, icon: CUT.icon, onClick: () => run('cut') },
      { title: COPY.title, icon: COPY.icon, onClick: () => run('copy') },
      { title: PASTE.title, icon: PASTE.icon, onClick: () => {
        editor.view.focus();
        // (plain text as before; of a Forma copy with pictures, the text as written)
        void this.host.clipboard.read().then(({ plain }) => { if (plain) editor.pasteContent(plain, '', []); });
      } },
    );
    this.shell.menu(m, at);
  }

  // ------------------------------------------------------------ who links here (note/backlinks.ts)

  /** What is known of the other files and Obsidian notes that link to places of this file, as last read (obsidian/links.ts). */
  private others: Others | null = null;
  private othersTimer = 0;
  /** What the last read of this space's links worked out, reused while a Node's text stays (a redraw reads again). */
  private readonly refScan = new RefScan();
  /** Closes the open "Linked from" list (it takes its own listeners off), null when none is open. */
  private listShut: (() => void) | null = null;

  /** Who links to each note box and Node of this file: its own links, the other Forma files' and the notes' as last read. */
  private backlinkMap(): Map<string, Backlink[]> {
    const root = this.host.doc?.sheets[0].rootTopic;
    if (!root) return new Map();
    const o = this.others;
    return backlinksFor(root, this.shell.file()?.path ?? '', refsIn(root, this.refScan), {
      forma: o?.forma ?? [], notes: o?.notes ?? [], resolve: (name, from) => this.linkFiles.resolvePath(name, from),
    });
  }

  private linkCounts(): ReadonlyMap<string, number> {
    const out = new Map<string, number>();
    for (const [id, list] of this.backlinkMap()) out.set(id, list.length);
    return out;
  }

  /** The menu item that shows who links to [id], when somebody does. */
  private linkedItem(id: string): MenuEntry | null {
    return this.backlinkMap().has(id) ? { title: 'Linked from…', icon: 'link', cmd: { do: 'backlinks', id } } : null;
  }

  /** Reads the other files again in a moment (a burst of changes makes one read) and draws the counts when they changed. */
  private refreshBacklinks(): void {
    window.clearTimeout(this.othersTimer);
    this.othersTimer = window.setTimeout(() => {
      const at = this.shell.file()?.path;
      if (!at) return;
      void this.doors.refresh();
      this.sprintBoxes.refreshDoors();
      this.doorJoin.refresh(this.host.doc?.sheets[0]);
      void this.outside.refresh();
      void this.linkFiles.backlinkSources().then((o) => {
        if (this.shell.file()?.path !== at) return; // another file was opened while it read
        const before = this.backlinkKey();
        this.others = o;
        // Draws again only when what the map shows changed (a count or the Linked from… item), so a read in the middle of a drag costs nothing.
        if (this.backlinkKey() !== before) this.render();
      }, () => undefined);
    }, 600);
  }

  /** What the map shows of who links, as one string (the counts). */
  private backlinkKey(): string {
    return [...this.linkCounts()].map(([id, n]) => `${id}:${n}`).join(',');
  }

  private closeBacklinks(): void {
    const shut = this.listShut;
    this.listShut = null;
    shut?.();
  }

  /** What a pick in the list does: go to the note or Node that has the link, in this space, in another file, or in Obsidian. */
  private openBacklink(b: Backlink): void {
    this.closeBacklinks();
    if (b.kind === 'here') {
      this.links.goTo(b.from);
      // A phone reads a note on its page.
      if (this.shell.platform.isPhone && this.boxes.some((x) => x.id === b.from && x.noteLines)) this.openNotePage(b.from);
    }
    else if (b.kind === 'forma') this.openForma(b.path, b.from, false);
    else this.openInVault(b.path, false);
  }

  /** The list of who links to [id]: beside its count on a desktop, a sheet over the bottom of the view on a phone. */
  private showBacklinks(id: string): void {
    const items = this.backlinkMap().get(id) ?? [];
    if (items.length === 0) return;
    this.closeBacklinks();
    const doc = this.contentEl.ownerDocument;
    const open = (b: Backlink): void => this.openBacklink(b);
    if (this.shell.platform.isPhone) {
      const sheet = doc.createElement('div');
      sheet.className = 'fn-bl-sheet';
      sheet.dataset.forma = 'backlink-list';
      const head = doc.createElement('div');
      head.className = 'fn-bl-head';
      head.textContent = items.length === 1 ? 'Linked from 1 place' : `Linked from ${items.length} places`;
      sheet.append(head, backlinkList(doc, items, open));
      isolate(sheet);
      const away = (e: Event): void => { if (!sheet.contains(e.target as Node)) this.closeBacklinks(); };
      const timer = window.setTimeout(() => doc.addEventListener('pointerdown', away, true), 0);
      this.contentEl.appendChild(sheet);
      this.listShut = () => { window.clearTimeout(timer); doc.removeEventListener('pointerdown', away, true); sheet.remove(); };
      return;
    }
    const b = this.boxes.find((x) => x.id === id);
    const r = this.svg.getBoundingClientRect();
    const { tx, ty, scale } = this.viewport;
    const near = b
      ? { left: r.left + tx + b.x * scale, top: r.top + ty + b.y * scale, right: r.left + tx + (b.x + b.w) * scale, bottom: r.top + ty + (b.y + b.h) * scale }
      : { left: r.left + 20, top: r.top + 20, right: r.left + 20, bottom: r.top + 20 };
    this.listShut = backlinkPopover(doc, this.contentEl, near, items, open, () => { this.listShut = null; });
  }

  /** The line ids of the file's note boxes other than [id]. */
  private otherLineIds(id: string): Set<string> {
    const root = this.host.doc?.sheets[0].rootTopic;
    return root ? allLineIds(root, id) : new Set();
  }

  /** Draws the menu [entries] at [at]; a picked item goes on the bus. */
  private showMenu(entries: MenuEntry[], at: { x: number; y: number }): void {
    this.shell.menu(menuItems(entries, this.host.send), at);
  }

  /**
   * What a reveal keeps on screen (px in this view): the caret of the open editor, or else the selected topic. How
   * far the map then moves is the viewport's rule (revealShift in src/space/viewport.ts, like Xmind's
   * viewportMetricsToRevealArea). While typing, it also keeps clear of the add / done buttons.
   */
  private revealTarget(): RevealTarget | null {
    const input = this.editing.input;
    let r = this.editing.caret();
    if (!r) {
      const b = this.boxes.find((x) => x.id === this.host.selected);
      if (b) r = this.viewport.rectToScreen(b);
    }
    if (!r) return null;
    // The safety margin applies only on a clipped axis while typing. A keyboard
    // covering the bottom must not pull a visible first column sideways.
    // A note page covers the bottom of the view: the note is brought up into what shows above it, by its top.
    const cover = !input && this.notePage.isOpen ? this.notePage.cover : 0;
    if (cover) {
      const H = this.contentEl.clientHeight;
      r = clipToTop(r, H - cover - 2 * Math.max(20, 0.05 * H));
    }
    // The format bar fixed at the top covers the top of the view the way the typing buttons cover the bottom.
    return { rect: r, typing: !!input, below: input ? 64 : cover, above: input ? this.topCover : 0 };
  }

  private cancelReveal(): void {
    this.viewport.cancelReveal();
  }

  /**
   * Asks the viewport to show the caret or the selected topic in a moment, and says why: only explicit navigation and
   * an active caret move the map ([reason], see RevealReason). An old request is never retargeted.
   */
  private revealSoon(reason: RevealReason): void {
    const doc = this.host.doc, selection = this.host.selectedIds, editor = this.editing.input;
    this.viewport.revealSoon(reason, !doc || (!this.host.selected && !editor) ? null : {
      current: () => doc === this.host.doc && selection === this.host.selectedIds && editor === this.editing.input && !this.gestures.pressing,
      target: () => this.revealTarget(),
    });
  }

  /** The New Sprint window (command, and the menu when there is no Sprint yet): the Sprint boxes' (mapview/sprintboxes.ts). */
  askSprint(pin: boolean, here = false): void {
    this.sprintBoxes.askNew(pin, here);
  }

  /** Is the open space a page (src/page.ts): a title at the top left, no central Node? */
  /** Select All (both Ctrl+A paths): every box, on a page not the page itself; when that leaves nothing (an empty page) the selection stays. */
  private selectEverything(): void {
    const r = this.host.doc?.sheets[0].rootTopic;
    const ids = selectAll(this.boxes, r?.id ?? '', isPage(r));
    if (ids.length > 0) this.host.selectedIds = ids;
  }

  get isPage(): boolean {
    return isPage(this.host.doc?.sheets[0].rootTopic);
  }

  /** Is there a Sprint box to show: the master map, a Sprint that runs. */
  get canShowSprint(): boolean {
    return this.sprintBoxes.canShow;
  }

  /** Show Sprint (the command): the view moves to the box of Sprint [id], the one that runs when left out. */
  showSprint(id?: string): void {
    this.sprintBoxes.show(id);
  }

  /**
   * Desktop Xmind's right-click menu (mapview/menus.ts). A topic outside the selection
   * becomes the selection first. On empty space: Paste there.
   */
  private showDesktopMenu(e: MouseEvent): void {
    if (!this.host.doc) return;
    const root = this.host.doc.sheets[0].rootTopic;
    const p = this.gestures.local(e);
    const box = this.gestures.hit(p);
    // An object's own menu first (a board's card or lane, a Sprint box or its card, a free picture). A captured pointer
    // reports the view as its target, so the objects look under the pointer.
    const own = this.objects.menuAt(box, e.clientX, e.clientY);
    let entries: MenuEntry[];
    if (own) {
      this.render();
      entries = own;
    } else if (box) {
      if (!this.host.selectedIds.includes(box.id)) this.host.selected = box.id;
      // An object that stays out (a Sprint box) is not cut, copied, duplicated or moved by a Node's menu: it acts on the Nodes.
      this.host.selectedIds = this.objects.leaveOut(this.host.selectedIds);
      this.render();
      const line = box.noteLines ? this.lineAtPoint(box, this.viewport.toWorld(p).y) : null;
      const target = this.pictureAt(box, e, p);
      entries = topicMenu(root, this.boxes, this.host.selectedIds, box, this.sprintBoxes.forMenu(), false, line === null ? null : copyLineLinkItem(root, box.id, line), this.linkedItem(box.id), target === null ? null : copyPictureItem(target), this.where.id);
    } else {
      this.host.selected = null;
      this.gestures.floatingPoint = this.viewport.toWorld(p);
      this.render();
      const sheet = this.host.doc.sheets[0];
      entries = blankMenu(isMasterMap(this.shell.file()?.path) && !this.shell.platform.isPhone
        ? { canNew: openSprints(sheet).length < MAX_OPEN, without: sprintsWithoutBox(sheet) } : null, isPage(sheet.rootTopic), this.canTurnIntoPage ? 'page' : this.canTurnBack ? 'map' : null);
    }
    this.showMenu(entries, { x: e.clientX + 2, y: e.clientY + 2 });
  }

  /** The top bar's More: the right-click menu of the selection, its corner at [x], [y]. */
  private showSelectionMenu(x: number, y: number): void {
    const doc = this.host.doc;
    if (!doc) return;
    // As the right-click does: an object that stays out (a Sprint box) is not cut, copied or moved by a Node's menu.
    this.host.selectedIds = this.objects.leaveOut(this.host.selectedIds);
    // The Node the menu is for: the main selection, else the first selected one that is drawn on the map.
    const id = this.host.selected && this.boxes.some((b) => b.id === this.host.selected) ? this.host.selected : this.host.selectedIds.find((i) => this.boxes.some((b) => b.id === i));
    const box = id ? this.boxes.find((b) => b.id === id) : undefined;
    if (!id || !box) return;
    const root = doc.sheets[0].rootTopic;
    // A space object's own list (a free picture's), else the map's Node menu.
    const entries = this.objects.moreMenu(id, false)
      ?? topicMenu(root, this.boxes, this.host.selectedIds, box, this.sprintBoxes.forMenu(), false, null, this.linkedItem(id), null, this.where.id);
    this.showMenu(entries, { x, y });
  }

  /**
   * The picture inside [box] under the pointer, for Copy picture: one written among the words of a Node's title (where
   * the layout put it), or one drawn in a note box (the page says which). Null on
   * words, on a picture the vault does not have and on a box with no pictures.
   */
  private pictureAt(box: Box, e: MouseEvent, p: { x: number; y: number }): string | null {
    const inTitle = box.pictures?.length ? titlePictureAt(box, font(box.depth), this.viewport.toWorld(p)) : null;
    if (inTitle !== null || !box.noteLines) return inTitle;
    // (A note's page lets pointers through, so its pictures are found by where they are drawn. Only this note's own
    // group is searched: another Node or note drawn over it must not give its picture.)
    const group = this.contentEl.querySelector(`g[data-id="${CSS.escape(box.id)}"]`);
    const imgs = Array.from(group?.querySelectorAll<HTMLImageElement>('img.fn-img') ?? []);
    for (const img of imgs.reverse()) {
      const r = img.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return img.dataset.embed || null;
    }
    return null;
  }

  /**
   * A phone tapped the text of a card of a board's list: the card is selected, and its menu (status, priority, move, copy,
   * delete) opens under it. No Edit and no Sprint items: planning and typing in a card are for a desktop.
   */
  private openBoardCard(id: string): void {
    const doc = this.host.doc;
    // The note page covers the bottom of the view and keeps the selection until it is closed.
    if (!doc || this.notePage.isOpen) return;
    this.host.finishEditing?.(true);
    if (this.host.multiMode) {
      // In the multi-select mode a tap on a card picks it, as a tap on a Node does.
      this.host.selectedIds = toggle(this.host.selectedIds, id, true);
      this.render();
      return;
    }
    this.host.selected = id;
    this.render();
    // The redraw may have moved the list (the outline, a group that opened): the menu goes under the card where it is now.
    const row = this.contentEl.querySelector<HTMLElement>(`[data-local-board] [data-task="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    if (row) this.showMenu(cardMenu(doc.sheets[0].rootTopic, this.host.selectedIds, null, false, this.linkedItem(id)), { x: row.left + 12, y: row.bottom });
  }

  /** Copy picture for the phone's ⋮ menu, which has no pointer to say which: the first picture of the Node or note, if it has one. */
  private firstPictureItem(t: RawTopic): MenuEntry | null {
    const box = this.boxes.find((b) => b.id === t.id);
    const target = box?.pictures?.[0]?.target ?? (box?.noteLines ? firstPicture(box.noteText ?? '') : null);
    return target ? copyPictureItem(target) : null;
  }

  /** The phone's ⋮ menu, under the button that opened it. */
  private showMoreMenu(e: MouseEvent): void {
    const id = this.host.selected;
    const t = id && this.host.doc ? findTopic(this.host.doc.sheets[0].rootTopic, id) : null;
    if (!t) return;
    const root = this.host.doc!.sheets[0].rootTopic;
    // A space object's own list (a free picture's), else the map's.
    const entries = this.objects.moreMenu(t.id, this.host.multiMode) ?? moreMenu(root, t, this.host.multiMode, this.boxes.find((b) => b.id === t.id), this.linkedItem(t.id), this.host.multiMode ? null : this.firstPictureItem(t), this.where.id);
    this.menuOpen = true;
    this.shell.menu(menuItems(entries, this.host.send), e, () => { this.menuOpen = false; this.menuHiddenAt = Date.now(); });
  }

  /** Shows, hides, places and enables the bars for the current state. */
  private updateChrome(): void {
    this.topBar?.update(); // first: the round buttons step aside when it shows
    this.branchTabs?.update(); // under it
    this.displayPanel?.refresh(); // (a command or a click on the hint may have changed the options)
    this.hiddenHint?.update();
    this.minimap?.update();
    if (this.pageList?.place()) this.resized(); // it came or went, or its width changed: the map is shown in the rest
    this.toolbar?.update();
    this.outlineChanged(); // the selected Node may have moved
  }

  /** Paste on empty space as one note per block (gaps of 2+ blank lines): the plugin's "Paste as separate notes" command (main.ts). */
  async pasteSeparateNotes(): Promise<void> {
    await this.pasteTool?.pasteSeparateNotes();
  }

  /** Is Node [id] drawn (with one branch shown, or Nodes hidden by Hide Done or a filter, an arrow key must not land on one that is out of sight)? */
  private drawn(id: string): boolean { return (this.where.id === null && !this.display.on) || this.boxes.some((b) => b.id === id); }

  private toggleFoldSelected(): void {
    const ids = this.host.selectedIds;
    // A box drawn as an object, or a Node drawn inside one (a board's card: shown by its board), does not fold.
    const chosen = new Set(ids);
    if (ids.length === 0 || this.boxes.some(b => b.panel && chosen.has(b.id)) || ids.some(id => this.objects.owners([id])[0] !== id)) return;
    const id = this.host.selected!;
    // Several selected: all fold if the active one would fold, else all unfold.
    this.host.change(() => {
      const root = this.host.doc!.sheets[0].rootTopic;
      const folding = findTopic(root, id)?.branch !== 'folded';
      const index = ids.length > MANY_IDS ? indexTopics(root) : undefined; // one walk, not one per selected Node
      for (const x of ids) {
        const t = index ? index.topics.get(x) : findTopic(root, x);
        if (t && (t.branch === 'folded') !== folding) toggleFold(root, x, t);
      }
      return id;
    });
  }

  /** Shows [file] (the shell's file() from now on): its store is opened, or shared with another screen of it. */
  async load(file: ShownFile): Promise<void> {
    const started = performance.now();
    try {
      await this.loadFile(file);
    } finally {
      speed.add('open total', performance.now() - started);
    }
  }

  private async loadFile(file: ShownFile): Promise<void> {
    this.keepView();
    this.seenPath = null;
    this.where.forget();
    this.display.forget();
    this.display.set(this.tabLook ?? this.looks.get(file.path));
    this.tabLook = null;
    this.displayPanel?.close(); // (another file: its rows belong to the last one)
    this.cancelReveal();
    this.sprintReturn = null;
    this.gestures.reset();
    this.viewer.close();
    this.letGo();
    try {
      this.objects.reset();
      this.drawing.forget(); // another file: nothing drawn for the last one is kept
      this.pins.clear();
      // Notes of this file come with the sizes this device kept of them (read in the background, never waited for).
      this.notes.useKept(this.shell.sizes?.file(file.path) ?? null, this.shell.platform.isPhone);
      const store = await this.stores.open(file.path);
      // Another file was shown while this one was read: this one is not wanted any more.
      if (this.shell.file() !== file) { this.stores.release(store, this.host); return; }
      this.letGo();
      this.store = store;
      this.host.attach(store);
      if (store.readOnly) {
        this.copyBar = this.contentEl.ownerDocument.createElement('div');
        this.copyBar.className = 'forma-copy-bar';
        this.copyBar.textContent = 'This is a conflict copy. Changes here are not saved.';
        this.contentEl.appendChild(this.copyBar);
      }
    } catch (e) {
      this.host.open(null);
      this.contentEl.textContent = `Cannot open ${file.name}: ${(e as Error).message}`;
      this.pageList?.fileChanged(); // (it has no page to stand by now: it goes)
      return;
    }
    this.viewport.unfit();
    if (this.pageList?.fileChanged()) { this.viewW = 0; this.viewH = 0; } // the page list came or went: the map is fitted into the rest of the space
    this.seenPath = file.path;
    this.others = null;
    this.closeBacklinks();
    this.links.opened();
    this.doors.loaded(file.path);
    this.outside.reset();
    this.measuredBecause('open', () => this.render());
    this.links.settle();
    this.refreshBacklinks();
    this.readBranch();
  }

  /** Runs [f], marking notes measured in it with [reason] (the debug report says why each was measured). */
  private measuredBecause(reason: string, f: () => void): void {
    this.notes.reason = reason;
    try { f(); } finally { this.notes.reason = 'redraw'; }
  }

  /**
   * Debug (command "Debug: copy note size report"): every note's size as kept, measured again now, and as drawn,
   * and the last measurements with why they were made. Plain text, to paste into a bug report.
   */
  noteSizeReport(): string {
    const root = this.host.doc?.sheets[0].rootTopic;
    if (!root) return 'No map open.';
    const notes = this.boxes.filter((b) => b.noteLines).map((b) => ({ id: b.id, text: b.noteText ?? '', customWidth: b.customWidth }));
    const { notes: checks, stylesCss } = this.notes.check(notes);
    const win = this.contentEl.ownerDocument.defaultView ?? window;
    const sz = (s: { w: number; h: number } | null): string => (s ? `${s.w}x${s.h}` : '-');
    const off = (a: { w: number; h: number } | null, b: { w: number; h: number } | null): boolean =>
      !!a && !!b && (Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1);
    const bad = checks.filter((c) => off(c.kept, c.fresh) || off(c.fresh, c.drawn));
    const time = (t: number): string => new Date(t).toISOString().slice(11, 23);
    return [
      `Forma note size report, ${new Date().toISOString()}, ${checks.length} notes, ${bad.length} off`,
      `zoom ${this.scale.toFixed(3)}, view ${this.viewW}x${this.viewH}, window ${win.innerWidth}x${win.innerHeight}, devicePixelRatio ${win.devicePixelRatio}, styles.css applied ${stylesCss ? 'yes' : 'NO'}`,
      '',
      ...this.editorLine(),
      'note | kept | measured now | drawn | off',
      ...checks.map((c) => `${c.note} | ${sz(c.kept)} | ${sz(c.fresh)} | ${sz(c.drawn)} | ${off(c.kept, c.fresh) || off(c.fresh, c.drawn) ? 'OFF' : ''}`),
      '',
      'last measurements: time | why | note | size',
      ...this.notes.log.slice(-80).map((l) => `${time(l.t)} | ${l.reason} | ${l.note} | ${l.w}x${l.h}${l.other ? ` (${l.otherIs} ${l.other.w}x${l.other.h})` : ''}`),
    ].join('\n');
  }

  /**
   * Debug (command "Debug: copy speed report"): how big the map is, and how long the last open, edits and saves took on
   * this device (src/core/speedlog.ts). Plain text, to paste into a chat.
   */
  speedReport(): string {
    const root = this.host.doc?.sheets[0].rootTopic;
    const win = this.contentEl.ownerDocument.defaultView ?? window;
    const count = (t: RawTopic): number => 1 + [...attached(t), ...detachedOf(t)].reduce((n, k) => n + count(k), 0);
    const notes = this.boxes.filter((b) => b.noteLines).length;
    const bytes = this.store?.fileBytes ?? null;
    const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const undoSize = this.store ? ` (about ${(this.store.undoRoom() / 1024).toFixed(0)} KB${this.store.fuseWent === null ? '' : `; ON THE OLD WAY: ${this.store.fuseWent}`})` : '';
    const nav = win.navigator as Navigator & { deviceMemory?: number };
    return speed.report([
      `Forma speed report, ${new Date().toISOString()}`,
      root
        ? `${count(root)} Nodes, ${notes} note boxes, ${this.boxes.filter((b) => b.panel).length} boards and Sprint boxes, ${this.boxes.length} boxes drawn, file ${bytes === null ? '?' : `${(bytes / 1024).toFixed(0)} KB`}, undo ${this.store?.history.undoCount ?? 0} steps${undoSize}`
        : 'No map open.',
      `zoom ${this.scale.toFixed(3)}, view ${this.viewW}x${this.viewH}, devicePixelRatio ${win.devicePixelRatio}, ${nav.hardwareConcurrency ?? '?'} cores, ${nav.deviceMemory ?? '?'} GB, JS heap ${heap === undefined ? '?' : `${(heap / 1048576).toFixed(0)} MB`}`,
      this.keptLine(),
      nav.userAgent,
    ]);
  }

  /** Speed report: what the sizes kept on this device did (store/devicesizes.ts): used without measuring, measured, found wrong. */
  private keptLine(): string {
    const all = this.shell.sizes?.stats();
    if (!all) return 'Kept box sizes: not used here';
    const k = this.notes.keptStats;
    const b = this.localBoards.keptStats, sp = this.sprintBoxes.keptStats;
    const panels = (name: string, x: typeof b): string => `${name} ${x.kept} not built until drawn, ${x.measured} measured, ${x.compared} compared, ${x.wrong} wrong`;
    return `Kept box sizes (this device): ${all.used} used, ${all.measured} measured, ${all.wrong} wrong${all.dropped ? ' (a record was dropped)' : ''}; this screen: notes compared ${k.verified}; ${panels('boards', b)}; ${panels('Sprint boxes', sp)}; the device look took ${k.fingerprintMs.toFixed(1)} ms`;
  }

  /** Debug report: the open note editor's real size against its box (text outside the box shows as "TEXT OUTSIDE THE BOX"). */
  private editorLine(): string[] {
    const e = this.editing.editor, id = this.editing.preview?.id;
    const box = id ? this.boxes.find((b) => b.id === id) : undefined;
    if (!e || !box) return [];
    const r = e.view.dom.getBoundingClientRect();
    const zoom = e.dom.style.transform ? this.scale : 1;
    const h = Math.ceil(r.height / zoom), w = Math.ceil(r.width / zoom);
    const outside = h > box.h - 2 * NOTE.padY + 1;
    return [`editor open: shows ${w}x${h}, its box holds ${box.w - 2 * NOTE.padX}x${box.h - 2 * NOTE.padY}${outside ? ' TEXT OUTSIDE THE BOX' : ''}`, ''];
  }

  /** A phone's note page is open over the map. */
  get pageOpen(): boolean { return this.notePage.isOpen; }

  /** Closes the note page (the Back gesture of a phone). */
  closePage(): void { this.notePage.close(); }

  /** The page is going to the background or away (a phone switching apps): text still being typed is saved with the file now. */
  settle(): void {
    this.host.finishEditing?.(true);
  }

  /** The shell stops showing the file. */
  unload(): void {
    // Text still being typed is saved with the file, whichever editor holds it.
    this.host.finishEditing?.(true);
    this.keepView();
    this.leftView = this.tabView();
    this.seenPath = null;
    if (this.branchTimer) this.win.clearTimeout(this.branchTimer);
    this.branchTimer = 0;
    if (this.branchShown !== null) { this.branchShown = null; this.shell.tab?.changed(); }
    this.cancelReveal();
    this.players.close();
    this.sprintReturn = null;
    this.notePage.close();
    this.preview.destroy();
    this.viewer.close();
    // The store saves on by itself: nobody waits for it here (a closing pop-out window must not, FS14).
    this.letGo();
    this.gestures.reset();
    this.objects.reset();
    this.drawing.forget();
    this.pins.clear();
    this.links.closed();
    this.farCanvas?.show(null);
    this.outlineChanged();
  }

  // ------------------------------------------------------------ the outline panel (src/outline/panel.ts)

  private readonly outlineWatchers = new Set<() => void>();

  private outlineChanged(): void {
    for (const f of [...this.outlineWatchers]) f();
  }

  /** What the outline panel reads of this space: the Nodes, the selected one, a way to go to one, and a call after the map changed. */
  get outline(): OutlineSource {
    return {
      path: () => this.shell.file()?.path ?? null,
      root: () => this.host.doc?.sheets[0].rootTopic ?? null,
      selected: () => this.host.selected,
      go: (id) => {
        if (!this.links.goTo(id)) this.shell.platform.notice('Forma: cannot find that');
        this.contentEl.focus({ preventScroll: true }); // Alt+← goes back from here
      },
      showFloating: () => {
        this.where.go(FLOATING_ID);
        this.contentEl.focus({ preventScroll: true });
      },
      watch: (f) => { this.outlineWatchers.add(f); return () => { this.outlineWatchers.delete(f); }; },
    };
  }

  // ------------------------------------------------------------ drawing

  /** A note's text as plain text, as its editor shows it: 13 px, wrapped at 300 px or its own width (notebox.ts). */
  private plainNote = noteMeasurer(this.measureCtx);
  /** Notes drawn with their formatting, and measured as drawn (mapview/noterender.ts). */
  private notes = new NoteRenderer(this.plainNote, () => this.contentEl.ownerDocument);

  /** How big Nodes, notes and the note being typed in are, before they are drawn (space/measure.ts). */
  private readonly measuring = new Measuring({
    ctx: this.measureCtx,
    notes: this.notes,
    preview: () => this.editing.preview,
    editor: () => this.editing.editor,
    scale: () => this.scale,
    pictures: this.pictures,
    hint: () => pageHint(this.host.ownPath),
  });

  /**
   * Draws the map (space/render.ts): lays the tree out with the text being typed, and draws the Nodes, lines, notes and
   * panels. It asks this view for the pieces that are Obsidian's or the app's, and for what follows a redraw.
   */
  private readonly drawing = new MapRender({
    host: this.host,
    viewport: this.viewport,
    measuring: this.measuring,
    notes: this.notes,
    parts: { statusBadge, refBadge, priorityBadge, pinBadge, linkBadge },
    linkCounts: () => this.linkCounts(),
    doorLooks: () => this.doors.lookMap(),
    outsideSprints: () => this.outside.open,
    hungThrough: () => this.doorJoin.hungOf(this.host.doc?.sheets[0]),
    pins: this.pins,
    editing: () => this.editing,
    page: this.contentEl.ownerDocument,
    world: () => this.world,
    viewRect: () => this.svg.getBoundingClientRect(),
    // This tab's own place first (two tabs of one file each have theirs), else where the file was last seen.
    remembered: () => (this.tabPan && this.tabPan.path === this.seenPath ? this.tabPan : this.where.id !== null || this.seenPath === null ? null : this.where.back ?? this.seen.get(this.seenPath)),
    topInset: () => this.topCover,
    shown: (root) => this.where.shown(root),
    hide: (shown, root) => this.display.hide(shown, root, this.keptInSight(), this.doorJoin.hungOf(this.host.doc?.sheets[0]) ?? undefined),
    hideKey: () => this.display.key(this.host.selectedIds),
    mainBranches: (root) => this.where.mainBranches(root),
    floatingTops: (root) => this.where.floatingTops(root),
    mobile: () => this.shell.platform.isPhone,
    objects: this.objects,
    pinned: () => this.widthDrag.pinned,
    titlePictures: this.titlePictures,
    lookAgain: () => { const had = this.pictures.missing.size > 0; this.pictures.missing.clear(); return had; },
    showView: () => this.setNoteView(),
    viewSize: () => this.viewSize(),
    dragged: () => this.nodeDrag.fading,
    held: () => this.down.size > 0,
    focused: () => this.focusedNode(),
    added: (g) => { this.links.mark(g); if (g.dataset.id) this.sprintBoxes.restoreScroll(g.dataset.id); },
    far: { show: (src) => this.farCanvas?.show(src) },
    drawn: () => {
      this.links.redrawn(this.world);
      this.sprintBoxes.restoreScroll();
      this.minimap?.redrawn(); // the layout changed: its picture is made again
      this.applyTransform();
      this.syncNotePage();
      this.updateChrome();
    },
  });
  /** Where block [index] of the note drawn as [b] is, in map units (the box's width, the block's height); null when the note is not measured. */
  private lineRect(b: Box, index: number): Rect | null {
    if (b.noteText === undefined) return null;
    const s = this.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX))[index];
    return s ? { x: b.x, y: b.y + NOTE.padY + s.y, w: b.w, h: s.full } : null;
  }

  /** The block of the note drawn as [b] at map height [y]: the last one that starts above it; null when the note is not measured. */
  private lineAtPoint(b: Box, y: number): number | null {
    if (b.noteText === undefined || y < b.y || y > b.y + b.h) return null; // the grip above the note is not a line
    const spans = this.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX));
    const at = y - b.y - NOTE.padY;
    let found = spans.length ? 0 : null;
    spans.forEach((s, i) => { if (s.y <= at) found = i; });
    return found;
  }

  /** A phone shows the note in its page, scrolled to block [index] with a flash (a link to a line). A desktop has the map. */
  private showLine(id: string, index: number): void {
    if (!this.shell.platform.isPhone) return;
    this.notePage.open(id);
    this.notePage.showLine(index);
  }

  /** The Nodes, notes and panels as drawn now. */
  private get boxes(): Box[] { return this.drawing.boxes; }

  /** Draws the map again. [onlySelection]: only what is selected or hovered changed, so the last layout may be used (I4). */
  private render(onlySelection = false): void {
    if (!this.host.doc) return;
    this.where.check();
    speed.time('draw', () => this.drawing.draw(onlySelection), this.notes.reason);
    this.where.drawn(); // back at all branches the view went where they were seen: that was used by this draw
    this.outlineChanged();
  }

  /** The picture file [target] means in a text of the file at [from] (null: the open one), for copying a picture out (viewclipboard.ts); null when it is not there or not a picture. */
  private async pictureFile(target: string, from: string | null): Promise<{ bytes: Uint8Array; type: string } | null> {
    const path = this.pictures.of(from).path(target);
    const type = path ? pictureMime(path) : null;
    return path && type ? { bytes: await this.vaultPlatform.files.readBytes(path), type } : null;
  }

  /** The tags of the other Forma files (the list after "#" offers them too). */
  private otherTags(): Promise<string[]> {
    const vault = vaultNames(this.linkFiles.vaultTags()); // (not behind the file read: a file that cannot be read keeps them)
    return this.linkFiles.searchEntries().then((files) => [...files.flatMap((f) => f.entries.flatMap((e) => e.tags)), ...vault], () => vault);
  }

  /** The host of the note page (mapview/notepage.ts): what it asks of the view. */

  private makeNotePage(): NotePage {
    const note = (id: string): Box | undefined => this.boxes.find((b) => b.id === id && b.noteLines);
    // A Node (or a card) that holds a note, for the page opened from its icon or menu (NP3): read only.
    const holder = (id: string): RawTopic | null => {
      const root = this.host.doc?.sheets[0].rootTopic;
      const t = root && !note(id) ? findTopic(root, id) : null;
      return t && hasNote(t) ? t : null;
    };
    const editing = (): Editing => this.editing;
    return new NotePage({
      contentEl: this.contentEl,
      pictures: this.pictures,
      filePath: () => this.shell.file()?.path ?? null,
      text: (id) => (this.host.doc ? note(id)?.noteText ?? (holder(id) ? noteOf(holder(id)!) : null) : null),
      title: (id) => (note(id)?.title ?? plainTitle(holder(id)?.title ?? '')).split('\n')[0].trim(),
      nodeTitle: (id) => { const t = holder(id); return t ? plainTitle(t.title ?? '').trim() : null; },
      order: () => readingOrder(this.boxes.filter((b) => b.noteLines)),
      show: (id) => {
        this.host.selected = id;
        this.render();
        this.revealSoon('navigate');
      },
      lineMenu: (id, index, at) => {
        const root = this.host.doc?.sheets[0].rootTopic;
        const item = root ? copyLineLinkItem(root, id, index) : null;
        if (item) this.showMenu([item], at);
      },
      otherLineIds: (id) => this.otherLineIds(id),
      linked: (id) => this.backlinkMap().get(id) ?? [],
      openLinked: (b) => { this.notePage.close(); this.openBacklink(b); },
      toggleTask: (id, n) => {
        const next = toggleTask(note(id)?.noteText ?? '', n);
        if (next !== null) this.host.setNoteBody(id, next); // one undo step; the redraw updates the page
      },
      openLink: (href, id) => this.links.open(href, false, id),
      links: () => this.linkFiles, // (asked when typing starts: the page is made before the view's link files are)
      ownFile: () => this.shell.file()?.path ?? null,
      // A screenshot pasted while typing: saved as an attachment, its line goes in at the caret.
      pastePictures: (files) => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
      notice: (message) => { this.shell.platform.notice(message); },
      get hardwareKeyboard() { return editing().hardware; },
      set hardwareKeyboard(on: boolean) { if (on) editing().hardwareKey(); else editing().softKey(); },
      // Typing in the page (P2): Obsidian's keys (Enter, Tab, Ctrl+B ...) go to its editor, and whatever needs the
      // map first (undo, another file, a closing view) ends it as any edit (space/editing.ts).
      typing: (id, editor, end) => {
        this.editing.pageTyping(editor && end ? { id, editor, end } : null);
        if (editor) this.render(); // no width handle on the note while it is typed in
        else this.updateChrome(); // the redraw comes with the text (typed)
      },
      typed: (id, text, initial, save, picked) => {
        const box = note(id);
        if (!box && holder(id)) { this.editing.nodeNoteTyped(id, text, initial, save); return; } // a Node's note (NP4)
        this.editing.typed(id, text, initial, save, box ? { x: box.x, y: box.y } : null, picked);
      },
      // "#waiting" typed in the page tags the whole note box (a note takes tags, no priority). Not in a Node's note (NP4): its
      // tags are the Node's, set in its own place.
      tokens: (id) => {
        const first = this.host.doc?.sheets[0].rootTopic;
        if (!note(id) || !first || !takesTags(first, findTopic(first, id))) return undefined;
        // Looked up again at each use: the file may be replaced while the page is typed in (an undo, a sync).
        const now = () => { const root = this.host.doc?.sheets[0].rootTopic; return root ? { root, t: findTopic(root, id) } : null; };
        return {
          can: { tag: true, priority: false },
          rows: (query, others) => { const c = now(); return c?.t ? tagRows(c.root, [c.t], others, query) : []; },
          others: () => this.otherTags(),
          has: (name) => { const t = now()?.t; return !!t && tagsOf(t).some((x) => x.toLowerCase() === name.toLowerCase()); },
        };
      },
      layoutChanged: () => {
        if (this.notePage.isOpen !== this.pageWasOpen) { this.pageWasOpen = this.notePage.isOpen; this.shell.pageChanged?.(this.pageWasOpen); }
        if (!this.notePage.isOpen && this.sprintReturn) {
          const back = this.sprintReturn;
          this.sprintReturn = null;
          this.cancelReveal();
          this.viewport.jumpTo(back);
          this.render();
        }
        this.updateChrome();
        if (this.notePage.isOpen && !this.notePage.isTyping) this.revealSoon('navigate');
      },
    });
  }

  /** A phone types in a note in its page (P2): opened on it if it is not showing it already, then typing. */
  private typeInNotePage(id: string): void {
    if (this.notePage.id !== id) this.openNotePage(id);
    this.notePage.startTyping();
    this.cancelReveal(); // opening the page asked to bring the note up above a half sheet: the page now covers the view
  }

  /** Opens note [id] as a page: selected, and brought up above the sheet. */
  private openNotePage(id: string): void {
    this.host.finishEditing?.(true);
    this.host.selected = id;
    this.render();
    this.notePage.open(id);
  }

  /** The page follows the file (a tick, an undo, a note deleted) and the selection (a link, another note tapped). */
  private syncNotePage(): void {
    const page = this.notePage;
    if (!page.isOpen) return;
    const sel = this.host.selected;
    if (sel && sel !== page.id && this.boxes.some((b) => b.id === sel && b.noteLines)) page.showNote(sel);
    else page.sync();
  }

  /** Tells the note renderer which part of the map is on screen: notes far outside it are hidden. */
  private setNoteView(): void {
    const size = this.viewSize();
    if (!size) return; // not laid out yet: nothing is hidden
    this.notes.setView(this.viewport.visible(size));
  }

  /** The room the map has (px): the space less the page list that stands at its right edge. Fits, centres, zooms and reveals work in this. */
  private mapSpace(): { w: number; h: number } {
    return { w: Math.max(0, this.contentEl.clientWidth - (this.pageList?.width ?? 0)), h: this.contentEl.clientHeight };
  }

  /** The view's size on screen (px), or null while it has none (not laid out yet: nothing is hidden or left out). */
  private viewSize(): { w: number; h: number } | null {
    if (this.viewW === 0 || this.viewH === 0) {
      ({ w: this.viewW, h: this.viewH } = this.mapSpace());
    }
    return this.viewW === 0 || this.viewH === 0 ? null : { w: this.viewW, h: this.viewH };
  }

  /** The pointers down on the map now (see [viewSize]'s neighbour, the drawing's refill). */
  private readonly down = new Set<number>();

  /** The Node whose drawing holds the keyboard focus (an editor in a board, a Sprint box or a note), or null. */
  private focusedNode(): string | null {
    let el: Element | null = this.contentEl.ownerDocument.activeElement;
    if (!el || !this.world.contains(el)) return null;
    while (el && el.parentElement !== (this.world as unknown as Element)) el = el.parentElement;
    return (el as SVGElement | null)?.dataset?.id ?? null;
  }

  /** The main branch this screen is looking at, as a few words for the tab's title (space/tabname.ts); null when none. */
  get branchInView(): string | null { return this.branchShown; }
  private branchShown: string | null = null;
  /** The window this screen is in (a pop-out window has its own timers). */
  private get win(): Window { return this.contentEl.ownerDocument.defaultView ?? window; }
  private branchTimer = 0;

  /** Reads the branch in view now, and tells the tab when it is not the one it shows. */
  private readBranch(): void {
    if (this.branchTimer) this.win.clearTimeout(this.branchTimer);
    this.branchTimer = 0;
    const size = this.mapSpace();
    const b = this.host.doc && size.w > 0 && size.h > 0 ? branchInView(this.boxes, this.viewport.visible(size)) : null;
    const label = this.where.tabWord(b ? branchLabel(plainTitle(b.title)) || null : null);
    if (label === this.branchShown) return;
    this.branchShown = label;
    this.shell.tab?.changed();
  }

  /** The tab's title follows the view only after it has stopped moving: a drag or a wheel never makes the title jump. */
  private readBranchSoon(): void {
    if (!this.shell.tab) return;
    if (this.branchTimer) this.win.clearTimeout(this.branchTimer);
    this.branchTimer = this.win.setTimeout(() => this.readBranch(), 400);
  }

  /** The command "Name this tab…": asks for a name that stays with this tab; empty goes back to the automatic one. */
  nameTab(): void {
    const tab = this.shell.tab;
    if (!tab) return;
    askTabName(this.dialogs, tab.name(), TAB_NAME_MAX, (typed) => tab.rename(cleanTabName(typed)));
  }

  /** Draws the map where the viewport says it is. The viewport calls this after a move; a redraw ends with it. */
  private applyTransform(): void {
    if (this.tabPan && this.tabPan.path === this.seenPath && this.viewport.fitted) this.tabPan = null; // used
    this.readBranchSoon();
    this.keepViewSoon();
    this.preview.follow(); // the note window stays only while its Node is where it was (a pan or zoom closes it)
    this.world.setAttribute('transform', `translate(${this.tx},${this.ty}) scale(${this.scale})`);
    this.setNoteView();
    this.drawing.refill(); // what comes near the screen is drawn from the last layout
    this.editing.place(); // the title editor stays over its topic
    this.players.follow(); // a playing video stays over its card
    this.host.bus.emit('moved'); // the paste chip follows its note
    this.updateChrome(); // the menu follows the selected topic
    this.scrollbars?.moved(); // a page's scroll bars show where the view is
  }

  private resetWidthSelected(): void {
    const id = this.host.selected;
    if (id && this.host.doc) this.host.change(() => resetWidth(this.host.doc!.sheets[0].rootTopic, id));
  }

  /** Keeps where the view is for the file shown, if the user put it there (a fit of the whole map is not kept: the next open fits again). */
  private keepView(): void {
    if (this.seenTimer) window.clearTimeout(this.seenTimer);
    this.seenTimer = 0;
    if (this.seenPath !== null && this.where.id === null && this.host.doc && this.viewport.fitted && this.viewport.touched) this.seen.set(this.seenPath, this.viewport.pan);
  }

  /** A moving view is kept at most twice a second, and for good when the file or the screen closes. */
  private keepViewSoon(): void {
    if (this.seenTimer || !this.viewport.touched) return;
    this.seenTimer = window.setTimeout(() => { this.keepView(); this.shell.tab?.moved?.(); }, 500);
  }

  /** Where the tab's state says it looked, before its file is shown. */
  restoreView(view: TabView): void { this.tabPan = view; }

  /** Where the tab looks, to keep in its state; null when it has shown nothing and was told nothing. */
  tabView(): TabView | null {
    // (The path the file has now: it may have been renamed since it was loaded.)
    if (this.seenPath !== null && this.viewport.fitted) return { path: this.shell.file()?.path ?? this.seenPath, ...this.viewport.pan };
    const kept = this.tabPan ?? this.leftView;
    return kept && kept.path === this.shell.file()?.path ? kept : null;
  }

  /** The command "Show / hide format toolbar". */
  toggleTopBar(): void { this.topBar?.toggle(); }

  /** The command "Show / hide branch tabs". */
  toggleBranchTabs(): void { this.branchTabs?.toggle(); }

  /** The command "Show / hide minimap". */
  toggleMinimap(): void { this.minimap?.toggle(); }

  /**
   * Recentre: the view goes to the central Node and its first branches, whole, and is kept like any move (space/centre.ts).
   * On a page it is Back to top: the title at the top left, at 100% (docs/design/page-space.md).
   */
  recentre(): void {
    if (!this.host.doc) return;
    this.host.finishEditing?.(true);
    this.cancelReveal();
    const view = this.mapSpace();
    const title = pageTitleOf(this.boxes);
    if (title) {
      if (!view.w || !view.h) return;
      this.viewport.jumpTo(topPan(title, view, this.topCover));
      this.render();
    } else if (this.viewport.recentre(centreRect(this.boxes), view)) this.render();
  }

  /** Can the open mind map be turned into a page (src/centre.ts)? */
  get canTurnIntoPage(): boolean {
    const root = this.host.doc?.sheets[0].rootTopic;
    // Only a .forma file: an .xmind is always a mind map (src/page.ts).
    return !!root && this.shell.file()?.extension === 'forma' && canTurnIntoPage(root);
  }

  /** Can the open page be turned back into a mind map: it has exactly one central Node (src/centre.ts)? */
  get canTurnBack(): boolean {
    const root = this.host.doc?.sheets[0].rootTopic;
    return !!root && this.shell.file()?.extension === 'forma' && canTurnBack(root);
  }

  /**
   * "Turn into page": the whole mind map stays as it is, the central Node standing on a page with its branches on both
   * sides, all of it moved under the new title. One undo step. The view goes to the top of the page.
   */
  turnIntoPage(): void {
    const doc = this.host.doc;
    if (!doc || !this.canTurnIntoPage) return;
    this.host.finishEditing?.(true);
    // The whole map is measured (not the one branch a tab shows), so every Node moves by the same amount.
    this.where.go(null);
    const root = doc.sheets[0].rootTopic;
    const boxes = this.mapLayout(root);
    this.host.change(() => turnIntoPage(root, boxes, new Date()), false, false);
    this.viewport.unfit();
    this.recentre();
  }

  /** "Turn back into mind map": the page's one central Node is the root again, the rest of the page placed round it. One undo step. */
  turnBack(): void {
    const doc = this.host.doc;
    if (!doc || !this.canTurnBack) return;
    this.host.finishEditing?.(true);
    this.where.go(null);
    const root = doc.sheets[0].rootTopic;
    const drawn = this.drawnPlaces();
    this.host.change(() => turnBack(root, drawn), false, false);
    this.viewport.unfit();
    this.render();
    this.recentre();
  }

  /** Where the page's moved trees are seen (layout.ts drawnPlace), from one layout made at the first ask: before the change that asks. */
  private drawnPlaces(): (t: RawTopic) => { x: number; y: number } | null {
    let boxes: Box[] | null = null;
    return (t) => {
      const root = this.host.doc?.sheets[0].rootTopic;
      return root && isPage(root) ? drawnPlace(boxes ??= this.mapLayout(root, true), t) : null;
    };
  }

  /** Shift+1 and the command "Fit whole map": every Node and object, never zoomed in past 150%; kept like any move. */
  fitAll(): void { this.fitTo(contentBounds(this.boxes)); }

  /** Shift+2 and the command "Fit selection": the selected Nodes that are drawn; with none selected, the whole map. A selection with nothing drawn in it (a card inside a board) does nothing. */
  fitSelection(): void {
    if (this.host.selectedIds.length === 0) { this.fitAll(); return; }
    this.fitTo(selectionRect(this.boxes, this.host.selectedIds));
  }

  private fitTo(target: Rect | null): void {
    if (!this.host.doc) return;
    this.host.finishEditing?.(true);
    this.cancelReveal();
    const view = this.mapSpace();
    if (this.viewport.recentre(target, view)) this.render();
  }

  /** Names the file after the central Node once, and it follows from then on (docs/design/file-name-follows-root.md, FN13). */
  nameFileAfterRoot(): void { this.store?.nameFileAfterRoot(); }

  private zoomCentre(newScale: number): void {
    this.cancelReveal();
    const room = this.mapSpace();
    this.viewport.zoomAt({ x: room.w / 2, y: room.h / 2 }, newScale);
    this.render();
  }

  /** Obsidian opens [link] (a note or file of the vault, relative to this map). */
  private openInVault(link: string, newTab: boolean): void {
    this.vaultPlatform.links.follow(link, this.shell.file()?.path ?? '', newTab);
  }

  /** A door command (menus, keys): open door [id], make Node [id] one, make it a plain Node again, or go up a file. */
  private runDoor(act: 'open' | 'make' | 'remove' | 'up' | 'out' | 'back', id: string | null): void {
    if (act === 'up') { this.where.up(); return; }
    if (!id) return;
    if (act === 'open') void this.doors.open(id);
    else if (act === 'make') void this.doors.make(id);
    else if (act === 'out') void this.doors.moveOut(id);
    else if (act === 'back') void this.doors.bringBack(id);
    else this.doors.remove(id);
  }

  /** Opens the Forma file [path] and shows its note [id] (in a new tab, or in this one). */
  private openForma(path: string, id: string, newTab: boolean): void {
    if (!this.vaultPlatform.vault.get(path)) return;
    this.host.finishEditing?.(true);
    this.vaultPlatform.links.open({ path, anchor: id }, newTab);
  }

  /** The app says where in the file to look when it opens it from a link ([subpath]: "#^id"); the links (space/links.ts) show that note. */
  lookAt(subpath: unknown): void {
    this.links.askFor(subpath);
  }

  /** The screen goes for good: every page listener, observer and watch it made stops. */
  close(): void {
    for (const f of this.cleanups.splice(0)) f();
    this.outlineChanged();
    this.outlineWatchers.clear();
  }

  // ------------------------------------------------------------ editing
  // Starting and ending an edit, and the new note of a double tap: src/space/editing.ts.

  /** A page's title (src/page.ts) is selected: it takes no branch, Tab and Enter only end its typing. */
  private onPageTitle(): boolean {
    const root = this.host.doc?.sheets[0].rootTopic;
    return !!root && this.host.selected === root.id && isPage(root);
  }

  private addChildTopic(): void {
    if (this.onPageTitle()) return;
    const id = this.host.selected;
    // A card of a board: the new subtask is typed first, for one card only (the Node itself is made once it has text).
    if (id && this.objects.keyOn(id, 'Tab') === 'subtask') {
      if (this.host.selectedIds.length === 1) this.objects.addChild(id);
      return;
    }
    if (id && !this.freeFiles.has(id)) this.host.change(() => addChild(this.host.doc!.sheets[0].rootTopic, id), true);
  }

  private addSiblingTopic(before: boolean): void {
    if (this.onPageTitle()) return;
    const id = this.host.selected;
    if (id && !this.freeFiles.floats(id)) this.host.change(() => addSibling(this.host.doc!.sheets[0].rootTopic, id, before), true);
  }

  /** Keys follow Xmind Android's table (the XMind research notes (not published)). */
  private onKey(e: KeyboardEvent): void {
    // A key (Esc too) closes the note window; Esc then does what it did before. A modifier alone changes nothing.
    const copying = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && this.preview.selecting();
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && !copying) this.preview.close('key');
    // Ctrl+F (Cmd+F) searches the space, also while a title or a note is being typed (that ends first).
    if (this.host.doc && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !e.isComposing && (e.key.toLowerCase() === 'f' || e.code === 'KeyF')) {
      e.preventDefault();
      e.stopPropagation();
      this.searchSpace();
      return;
    }
    if (!this.host.doc || typingIn(e.target) || this.pageList?.has(e.target)) return; // the page list has its own keys
    if (e.code && e.key !== 'Enter' && e.key !== 'Backspace') this.editing.hardwareKey();
    const ctrl = e.ctrlKey || e.metaKey;
    // Ctrl+V is the browser's own paste (topicKeys above). It sends the paste event to where the caret is, and an editor
    // that closed leaves one at the end of the space: with nothing drawn there (a mouse desktop has no bottom bar) no
    // event is sent at all. Without a caret it goes to what has the keyboard.
    if (ctrl && e.key.toLowerCase() === 'v' && !this.preview.selecting()) this.contentEl.ownerDocument.getSelection()?.removeAllRanges();
    const k = e.key;
    const root = this.host.doc.sheets[0].rootTopic;
    let run: (() => void) | null = null;
    const hover = ctrl ? null : this.hoverAction(e);
    // Asked once: what the key does to a Node drawn inside an object (Delete and Backspace always delete).
    const objectKey = this.host.selected && !['Delete', 'Backspace'].includes(k) ? this.objects.keyOn(this.host.selected, k) : undefined;
    const fit = fitKeyOf(e);
    if (fit) run = this.menuOpen || this.host.typing || this.gestures.pressing || this.nodeDrag.active || this.widthDrag.active || this.notePage.isOpen ? () => {} : fit === 'all' ? () => this.fitAll() : () => this.fitSelection();
    else if (ctrl && k.toLowerCase() === 'z') run = e.shiftKey ? () => this.host.redo() : () => this.host.undoByHand();
    else if (ctrl && k.toLowerCase() === 'y') run = () => this.host.redo();
    else if (ctrl && k === '/') run = () => this.toggleFoldSelected();
    // XMind's Show Branch Only: the selected Node's branch alone, and the same key again for all.
    else if (ctrl && k === ';' && !e.shiftKey && !e.altKey) run = () => this.where.toggle();
    // Xmind: Ctrl+A selects every topic; Ctrl+= / - / 0 zoom about the view's centre.
    else if (ctrl && k.toLowerCase() === 'a') run = () => { this.selectEverything(); this.render(true); };
    else if (ctrl && (k === '=' || k === '+')) run = () => this.zoomCentre(zoomInLevel(this.scale));
    else if (ctrl && k === '-') run = () => this.zoomCentre(zoomOutLevel(this.scale));
    else if (ctrl && k === '0') run = () => this.zoomCentre(1);
    else if (ctrl) return;
    else if (hover) run = hover;
    else if (e.altKey && k === 'ArrowLeft') run = () => this.links.goBack();
    // Levels (path-bar.md): up one level, and from the top of a file up to the file with a door to it; down through the selected door.
    else if (e.altKey && !e.shiftKey && k === 'ArrowUp') run = () => this.where.up();
    else if (e.altKey && !e.shiftKey && k === 'ArrowDown' && this.host.selected && this.doors.isDoor(this.host.selected)) run = () => { void this.doors.open(this.host.selected!); };
    else if (k === 'Escape' && [this.gestures.escape(), this.objects.cancelDrag()].includes(true)) run = () => {}; // both: a Node lifted over a board ends in each
    else if (k === 'Escape') {
      if (this.host.selected) run = () => { this.host.selected = null; this.host.multiMode = false; this.render(true); };
    } else if (!this.host.selected) {
      // Like the Flutter app: an arrow with nothing selected picks the root; on a page the first thing at the top left.
      if (k.startsWith('Arrow')) run = () => { this.host.selected = isPage(root) ? firstOnPage(this.boxes) ?? root.id : root.id; this.render(true); this.revealSoon('navigate'); };
    } else if (objectKey !== undefined) {
      // A Node drawn inside an object (a board's card) takes the object's keys: map structure keys mean nothing there.
      const does = objectKey;
      if (does === 'pass') return;
      run = does === 'edit' ? () => this.host.send({ do: 'edit' }) : does === 'subtask' && !e.shiftKey ? () => this.addChildTopic() : () => {};
    } else if (['Tab', 'Enter', ' ', 'F2', '/'].includes(k) && this.boxes.some(b => b.id === this.host.selected && b.panel)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    } else if (k === 'Tab') run = () => this.addChildTopic();
    else if (k === 'Enter') run = () => this.addSiblingTopic(e.shiftKey);
    else if (k === 'Delete' || k === 'Backspace') run = () => this.host.deleteSelected();
    else if (k === '/') run = () => this.toggleFoldSelected();
    else if (k === ' ' || k === 'F2') {
      const box = this.boxes.find((b) => b.id === this.host.selected);
      if (box) run = () => this.editing.start(box);
    } else if (k.startsWith('Arrow')) {
      const dir = k.slice(5).toLowerCase() as Direction;
      // With Nodes hidden by Hide Done or a filter, the keys walk the tree as laid out, so they step over what is hidden.
      const tree = this.display.on ? this.display.result?.tree ?? root : root;
      run = e.shiftKey
        ? () => { const to = this.objects.owners(extend(tree, this.host.selectedIds, dir, (id) => this.boxes.find((b) => b.id === id)?.side ?? 1)).filter((x) => this.drawn(x)); if (to.length > 0) this.host.selectedIds = to; this.render(true); this.revealSoon('navigate'); }
        : () => { const to = navigate(tree, this.host.selected!, dir, (id) => this.boxes.find((b) => b.id === id)?.side ?? 1); this.host.selectedIds = this.objects.owners([this.drawn(to) ? to : this.host.selected!]); this.render(true); this.revealSoon('navigate'); };
    }
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }

  /**
   * A quick key on hover (hoverkeys.ts, design typing-tags-priority.md I1): what to do now, or null when [e] is not one, or
   * nothing under the mouse (else the selection) can take it. Desktop only; not while a title or note is typed, a menu or
   * the note page is open, or a press or drag is going on.
   */
  private hoverAction(e: KeyboardEvent): (() => void) | null {
    const key = hoverKeyOf(e);
    const root = this.host.doc?.sheets[0].rootTopic;
    // The mouse must be over the map: a phone or a tablet's finger has no hover, and a keyboard alone never changes Nodes.
    if (!key || !root || this.shell.platform.isPhone || !this.mouseAt) return null;
    if (this.menuOpen || this.host.typing || this.gestures.pressing || this.nodeDrag.active || this.widthDrag.active || this.notePage.isOpen) return null;
    const change = hoverChange(root, key, targetIds(this.hoveredId(), this.host.selectedIds), this.doorJoin.hungOf(this.host.doc?.sheets[0]) ?? undefined);
    if (!change) return null;
    switch (change.do) {
      case 'priority': return () => this.host.setPriorityOf(change.ids, change.priority);
      case 'status': return () => this.host.setStatusOf(change.ids, change.status);
      case 'tags': return () => this.openTags(change.ids);
    }
  }

  /** The Node under the mouse: a card, lane title or subtask of an object, else a map Node or note box (not a whole board or Sprint box). */
  private hoveredId(): string | null {
    const m = this.mouseAt;
    if (!m) return null;
    const inside = this.objects.nodeAt(m.x, m.y);
    if (inside) return inside;
    const b = this.gestures.hit(this.gestures.local({ clientX: m.x, clientY: m.y }));
    return b && !b.panel ? b.id : null;
  }

  /** This view stops showing its file's store (a file shown again without closing first lets go of the old one). */
  private letGo(): void {
    const store = this.store;
    this.store = null;
    this.copyBar?.remove();
    this.copyBar = null;
    this.host.detach();
    if (store) this.stores.release(store, this.host);
  }
}

/** Is [t] a place where text is typed (a title's text box, the note editor or its link box)? The map leaves its keys and presses alone. */
function typingIn(t: EventTarget | null): boolean {
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement) return true;
  return t instanceof Element && t.closest('.fn-editor, .fn-linkbox, .forma-inline-list') !== null;
}
