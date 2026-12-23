// The map screen (step S5 of the standalone plan, docs/progress.md): one map file on screen, with no Obsidian in it. It
// owns one ViewHost for the open document (its file's MapStore is shared with the other screens of that file), the
// drawing and the placement; each other job is a part in screen/ (menus, keys, commands, bars, …), made here and handed
// what it asks for (screen/parts.ts). The pointers are space/gestures.ts, and the modules in mapview/ share the host
// through MapHost. Everything it needs of the app comes through a ScreenShell: the files, the vault, links, notices,
// icons, menus, and when the app's look changes or the screen comes to the front. src/view.ts is Obsidian's thin shell
// around it (a FileView); a browser or desktop app gives it another.
import { LocalBoards } from './mapview/localboards';
import { speed } from './core/speedlog';
import { SprintBoxes } from './mapview/sprintboxes';
import type { CardEditorEffects } from './space/cardeditor';
import { RawTopic, RawSheet, findTopic } from './xmind';
import type { MapStore } from './store/mapstore';
import type { MapStores } from './store/registry';
import { DoorSheets } from './doorsheets';
import { DoorWrites } from './doorwrite';
import { DoorJoin } from './doorjoin';
import { today as todayDay } from './board/model';
import { Box, centreFor, layoutTree, NOTE } from './layout';
import { keptProgress, lineStatuses } from './note';
import { wikiHref } from './note/wikilink';
import { plainTitle } from './note/words';
import type { Status } from './board/model';
import { allLineIds } from './note/lines';
import { MAP_EXTENSIONS } from './forma';
import { contentBounds } from './space/minimap';
import { toggle } from './selection';
import { ViewHost } from './viewhost';
import { cardMenu, topicMenu } from './mapview/menus';
import { tabsOff } from './mapview/branchtabs';
import { FarCanvas } from './space/farcanvas';
import { FLOATING_ID } from './floating';
import { Where } from './space/where';
import { clipToTop } from './note/page';
import { linkBadge, pinBadge, priorityBadge, refBadge, statusBadge } from './mapview/badge';
import { SelectBoxView } from './mapview/selectbox';
import { fileKind } from './attach/embed';
import { FrameReader } from './attach/draw';
import { pictureMime } from './attach/copyout';
import type { Dialogs, VaultPlatform } from './core/platform';
import { plainDialogs } from './ui/dialogs';
import { VaultPictures } from './vault/pictures';
import { PlayerLayer } from './mapview/playerlayer';
import { pickBranch } from './mapview/branchpicker';
import { Doors } from './mapview/doors';
import { DoorFiles } from './store/doorfiles';
import { PageMarks } from './store/pagemarks';
import { Edge, Pan, Rect, RevealReason, RevealTarget, Viewport } from './space/viewport';
import type { KeyValue } from './space/viewmemory';
import { branchLabel } from './space/tabname';
import { pageEdge } from './space/centre';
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
import { drawNote, noteMeasurer } from './mapview/notebox';
import { NoteRenderer } from './mapview/noterender';
import { isMasterMap, masterMapPath } from './sprint/master';
import { OutsideSprints } from './sprint/outside';
import { readMap } from './forma';
import { pageHint } from './page';
import { SpaceDisplay } from './space/display';
import { ScreenBacklinks } from './screen/backlinks';
import { ScreenPlaces } from './screen/places';
import { ScreenFiling } from './screen/filing';
import { ScreenNotePages } from './screen/notepages';
import { ScreenPlace } from './screen/tabplace';
import { ScreenLook } from './screen/look';
import { ScreenReports } from './screen/reports';
import { ScreenFitting } from './screen/fitting';
import { ScreenPageTurn } from './screen/pageturn';
import { ScreenMenus } from './screen/menus';
import { ScreenKeys, typingIn } from './screen/keys';
import { ScreenCommands } from './screen/commands';
import { ScreenBars } from './screen/bars';
import { ScreenOutline } from './screen/outline';
import { noteWindow } from './screen/notewindow';
import type { ScreenParts } from './screen/parts';
import type { ScreenKey, ScreenShell, ShownFile } from './screen/shell';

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
    return pageEdge(this.boxes, this.mapSpace(), this.bars.topCover);
  }
  private get tx(): number { return this.viewport.tx; }
  private get ty(): number { return this.viewport.ty; }
  private get scale(): number { return this.viewport.scale; }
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
  /** The canvas the plain Nodes are painted on when zoomed far out (V4c, space/farcanvas.ts). */
  private farCanvas: FarCanvas | null = null;
  /** Hide Done and the Display filters of this tab (space/display.ts, docs/design/top-bar-display.md). */
  private readonly display = new SpaceDisplay();

  /** Where this tab is (space/where.ts): one branch or all, the floating objects together, the files above through doors. */
  private readonly where: Where = new Where({
    root: () => this.host.doc?.sheets[0].rootTopic ?? null,
    view: this.viewportView(),
    settle: () => { this.host.finishEditing?.(true); this.cancelReveal(); },
    render: () => this.render(),
    selected: () => this.host.selectedIds,
    select: (ids) => { this.host.selectedIds = ids; },
    told: (id) => {
      this.shell.tab?.focusChanged?.(id);
      if (id !== null && id !== FLOATING_ID) this.places.visited(id); // a branch gone into is a place visited (Quick switch)
    },
    titleSoon: () => this.place.readBranchSoon(),
    revealSoon: () => this.revealSoon('navigate'),
    fileUp: () => { void this.doors.up(); },
    panel: (id) => this.boxes.some((b) => b.id === id && b.panel),
    label: (title) => branchLabel(plainTitle(title)),
    tabsOff: () => tabsOff() && !this.display.on, // an option that is on keeps the bar, so that its way back is in sight
  });
  /** The pictures notes show: the vault's files (vault/pictures.ts). */
  private pictures = new VaultPictures(this.vaultPlatform, () => this.shell.file()?.path ?? '');
  /** Plays a note's video or audio over its card (mapview/playerlayer.ts). */
  private players = new PlayerLayer(this.contentEl, (t) => this.pictures.url(t));
  /** The first frames of videos, on the space and in notes and titles (attach/draw.ts). */
  private readonly frames = new FrameReader<VaultPictures>(this.pictures,
    (target, pics) => { const path = pics.path(target); return path ? () => this.vaultPlatform.files.readBytes(path) : null; },
    (target, size, pics) => { pics.learn(target, size); this.drawSoon(); });
  /** What the parts of the screen (src/screen/) see of it, read when they ask. */
  private readonly parts: ScreenParts = ((screen: MapScreen): ScreenParts => ({
    get contentEl() { return screen.contentEl; },
    get svg() { return screen.svg; },
    get shell() { return screen.shell; },
    get dialogs() { return screen.dialogs; },
    get vaultPlatform() { return screen.vaultPlatform; },
    get kept() { return screen.kept; },
    get host() { return screen.host; },
    get store() { return screen.store; },
    get linkFiles() { return screen.linkFiles; },
    get pictures() { return screen.pictures; },
    get viewport() { return screen.viewport; },
    get scale() { return screen.scale; },
    get boxes() { return screen.boxes; },
    get drawing() { return screen.drawing; },
    get pins() { return screen.pins; },
    get notes() { return screen.notes; },
    get display() { return screen.display; },
    get where() { return screen.where; },
    get viewW() { return screen.viewW; },
    get viewH() { return screen.viewH; },
    get gestures() { return screen.gestures; },
    get nodeDrag() { return screen.nodeDrag; },
    get widthDrag() { return screen.widthDrag; },
    get editing() { return screen.editing; },
    get links() { return screen.links; },
    get objects() { return screen.objects; },
    get localBoards() { return screen.localBoards; },
    get sprintBoxes() { return screen.sprintBoxes; },
    get freeFiles() { return screen.freeFiles; },
    get notePictures() { return screen.notePictures; },
    get preview() { return screen.preview; },
    get doors() { return screen.doors; },
    get doorFiles() { return screen.doorFiles; },
    get pageMarks() { return screen.pageMarks; },
    get doorJoin() { return screen.doorJoin; },
    get outside() { return screen.outside; },
    get backlinks() { return screen.backlinks; },
    get bars() { return screen.bars; },
    get commands() { return screen.commands; },
    get filing() { return screen.filing; },
    get fitting() { return screen.fitting; },
    get look() { return screen.look; },
    get menus() { return screen.menus; },
    get notePages() { return screen.notePages; },
    get outline() { return screen.outline; },
    get pageTurn() { return screen.pageTurn; },
    get places() { return screen.places; },
    openInVault: (link, newTab) => screen.openInVault(link, newTab),
    openForma: (path, id, newTab) => screen.openForma(path, id, newTab),
    otherLineIds: (id) => screen.otherLineIds(id),
    mapSpace: () => screen.mapSpace(),
    viewSize: () => screen.viewSize(),
    resized: () => screen.resized(),
    pageEdge: () => screen.pageEdge(),
    mapLayout: (root, drawn) => screen.mapLayout(root, drawn),
    keepCorner: (sheet, id, corner) => screen.keepCorner(sheet, id, corner),
    render: (onlySelection) => screen.render(onlySelection),
    revealSoon: (reason) => screen.revealSoon(reason),
    cancelReveal: () => screen.cancelReveal(),
  }))(this);

  // The parts themselves (each file says what it does).
  readonly backlinks = new ScreenBacklinks(this.parts);
  readonly places = new ScreenPlaces(this.parts);
  readonly filing = new ScreenFiling(this.parts);
  readonly notePages = new ScreenNotePages(this.parts);
  readonly place = new ScreenPlace(this.parts);
  readonly look = new ScreenLook(this.parts);
  readonly reports = new ScreenReports(this.parts);
  readonly fitting = new ScreenFitting(this.parts);
  readonly pageTurn = new ScreenPageTurn(this.parts);
  readonly menus = new ScreenMenus(this.parts);
  readonly keyboard = new ScreenKeys(this.parts);
  readonly commands = new ScreenCommands(this.parts);
  readonly bars = new ScreenBars(this.parts);
  readonly outline = new ScreenOutline(this.parts);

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
    drawnPlace: (t) => this.pageTurn.drawnPlaces()(t),
    notice: (message) => { this.shell.platform.notice(message); },
    edit: (id) => {
      if (this.objects.edit(id)) return;
      const box = this.boxes.find((b) => b.id === id);
      if (!box) return;
      if (this.shell.platform.isPhone && box.noteLines) this.notePages.open(id); // a phone reads a note on its page first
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
    viewSize: () => ({ w: this.mapSpace().w, h: Math.max(1, this.contentEl.clientHeight - (this.notePages.page.size === 'half' ? this.notePages.page.cover : 0)) }),
    scale: () => this.scale,
    pan: () => this.viewport.pan,
    jumpTo: (pan) => this.viewport.jumpTo(pan),
    fitted: () => this.viewport.fitted,
    render: () => this.render(),
    updateChrome: () => this.bars.update(),
    revealSoon: () => this.revealSoon('navigate'),
    cancelReveal: () => this.cancelReveal(),
    finishEditing: () => this.host.finishEditing?.(true),
    selectedIds: () => this.host.selectedIds,
    setSelectedIds: (ids) => { this.host.selectedIds = ids; },
    select: (id) => { this.host.selected = id; },
    change: (f) => this.host.change(f),
    setNoteBody: (id, text) => this.host.setNoteBody(id, text),
    lineRect: (b, index) => this.lineRect(b, index),
    showLine: (id, index) => this.notePages.showLine(id, index),
    visited: (id) => this.places.visited(id),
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
    typeInPage: (id) => this.notePages.typeIn(id),
    otherTags: () => this.filing.otherTags(),
    unpin: (id) => this.pins.drop(id),
    boxes: () => this.boxes,
    layout: (root) => this.mapLayout(root, true), // where an edited Node is drawn: Hide Done and the filters count
    plainNote: (text, width, id) => this.plainNote(text, width, id),
    render: () => this.render(),
    typedKeepsSize: () => this.drawing.typedKeepsSize(),
    updateChrome: () => this.bars.update(),
    revealSoon: (reason) => this.revealSoon(reason),
    cancelReveal: () => this.cancelReveal(),
    keyboardOpen: () => !!this.bars.toolbar?.keyboardOpen,
    topInset: () => this.bars.topCover,
    icon: (el, name) => this.shell.platform.icon(el, name),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    ownFile: () => this.shell.file()?.path ?? null,
    links: this.linkFiles,
    pastePictures: (files) => this.bars.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    notice: (m) => this.shell.platform.notice(m),
    pictures: this.pictures,
    lineMenu: (id, index, at) => this.menus.ofEditorLine(id, index, at),
    otherLineIds: (id) => this.otherLineIds(id),
  });

  /** What a card editor needs, shared by the in-place boards and the Sprint boxes (space/cardeditor.ts). */
  private readonly cardEditing: CardEditorEffects = {
    container: this.contentEl, pictures: this.pictures,
    editor: editor => this.editing.lend(editor),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    ownFile: () => this.shell.file()?.path ?? null,
    links: this.linkFiles,
    pastePictures: files => this.bars.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    otherTags: () => this.filing.otherTags(),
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
      this.menus.show(topicMenu(doc.sheets[0].rootTopic, this.boxes, [id], box, this.sprintBoxes.forMenu(), false, null, this.backlinks.menuItem(id), null, this.where.id), { x, y });
    },
    redraw: () => { this.render(); this.contentEl.focus({ preventScroll: true }); },
    // A board card let go on a Sprint box is pinned there (Sprint module M4).
    sprint: (id, x, y, drop) => this.sprintBoxes.pinCard(id, x, y, drop),
    openCard: id => this.menus.ofBoardCard(id),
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
      this.notePages.leave();
      this.cancelReveal();
      this.gestures.blankTapAt = null;
    },
    viewWidth: () => this.mapSpace().w,
    jumpTo: pan => this.viewport.jumpTo(pan),
    openMap: id => { this.places.show(id); },
    doors: this.doorSheets,
    writes: this.doorWrites,
    openIn: (path, id) => this.links.open(wikiHref(`${path}#^${id}`)),
    tagBox: (root, ids, toggle) => this.filing.tagBox(root, ids, toggle),
    // A phone tapped a card of a Sprint box: a note opens as a page (it is selected and brought up above the sheet), else the Node is selected.
    openCard: id => {
      if (this.host.multiMode) {
        // In the multi-select mode a tap on a card picks it, as a tap on a Node does.
        this.host.selectedIds = toggle(this.host.selectedIds, id, true);
        this.render();
      } else if (this.boxes.some(b => b.id === id && b.noteLines)) this.notePages.openFromSprint(id);
      else { this.host.finishEditing?.(true); this.host.selected = id; this.render(); }
    },
    copy: text => { void navigator.clipboard.writeText(text).then(() => this.shell.platform.notice('Forma: copied.'), () => this.shell.platform.notice('Forma: could not copy.')); },
    openMenu: (entries, x, y) => this.menus.show(entries, { x, y }),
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
      pageTyping: () => this.notePages.page.isTyping,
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
    updateChrome: () => this.bars.update(),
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
    updateChrome: () => this.bars.update(),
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
    menuBusy: () => this.menus.busy,
    showMenu: (e) => this.menus.onMap(e),
    toggleFold: () => this.commands.toggleFold(),
    showHidden: (id) => this.look.showHidden(id),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    play: (card) => this.players.open(card),
    notePage: this.notePages.page,
    openNotePage: (id) => this.notePages.open(id),
    editNodeNote: (id) => this.preview.edit(id),
    openDoor: (id) => { void this.doors.open(id); },
    picture: { is: (id) => this.freeFiles.has(id), open: (id) => this.freeFiles.open(id) },
    editing: this.editing,
    selectBox: () => this.selectBox,
    lift: this.nodeDrag,
    width: this.widthDrag,
  });

  /** The window that shows a Node's note when the mouse rests on it (screen/notewindow.ts). */
  private readonly preview = noteWindow(this.parts);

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
      if (badge?.dataset.id) { e.stopPropagation(); this.backlinks.show(badge.dataset.id); }
    });
    this.listen(el, 'pointerleave', (e) => this.gestures.pointerLeave(e.buttons !== 0));
    // The note window of a Node (mapview/notepreview.ts): opens when the mouse rests, closes on a press, the wheel or leaving.
    this.listen(el, 'pointermove', (e) => this.preview.move(e));
    // Where the mouse is, for the quick keys on hover (hoverkeys.ts); a finger is never hovering.
    this.listen(el, 'pointermove', (e) => { this.keyboard.mouseAt = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY }; });
    this.listen(el, 'pointerleave', () => { this.keyboard.mouseAt = null; });
    this.listen(el, 'pointerdown', () => this.preview.close('press'));
    this.listen(el, 'wheel', () => this.preview.close(), { passive: true });
    this.listen(el, 'pointerleave', () => this.preview.away());
    // Obsidian mobile's side panels must not hear the touches on the map.
    this.listen(el, 'touchstart', (e) => this.gestures.keepTouch(e), { passive: false });
    this.listen(el, 'touchmove', (e) => this.gestures.keepTouch(e), { passive: false });

    // Back to this tab, or the app back in front: the file may have synced in meanwhile (an Android phone may send no
    // change event for it), so the map's store looks at the disk (docs/design/file-sync.md FS8).
    this.register(this.shell.onFront(() => { this.store?.check(); this.bars.pageList?.refresh(); }));
    const doc = this.contentEl.ownerDocument; // the screen's own window (a pop-out has its own document)
    this.listen(doc, 'visibilitychange', () => { if (doc.visibilityState === 'visible') this.store?.check(); });

    // Keyboard: the view takes focus when the map is touched or clicked.
    el.tabIndex = 0;
    el.style.outline = 'none';
    this.listen(el, 'keydown', (e) => this.keyboard.press(e));
    this.selectBox = new SelectBoxView(el);
    this.register(() => this.host.bus.clear());
    this.host.bus.on('command', (c) => this.commands.run(c));
    // A step back or forward may bring an old door title or path back: the doors read their files again (X4).
    this.host.bus.on('stepped', () => { void this.doors.refresh(); });
    this.bars.build((f) => this.register(f));
    this.keys.push(...this.keyboard.taken());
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
    this.register(() => this.place.keep());
    this.register(() => this.place.stopBranch());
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
      if (event === 'index' || (f && !(own && event === 'modify') && MAP_EXTENSIONS.includes(f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase()))) this.backlinks.refresh();
    }));
    this.register(() => this.backlinks.stop());
    this.register(() => this.doorSheets.close());
    this.register(() => this.joinSheets.close());
  }

  /** The space changed its size, or the page list opened, closed or changed its width: what is on screen is worked out again. */
  private resized(): void {
    this.bars.pageList?.place(); // its width keeps to the window's
    ({ w: this.viewW, h: this.viewH } = this.mapSpace());
    this.bars.branchTabs?.update(); // the level row and the path fold to the new width
    this.setNoteView(); // notes the new size brings into view show, whatever happens next
    this.drawing.refill(); // and so do the Nodes and lines
    this.place.readBranchSoon(); // a tab that had no size when it opened (in the background) learns its branch now
    if (this.host.finishEditing) {
      if (!this.notePages.page.isTyping) this.revealSoon('keyboard'); // typing in the page: the map is under it, nothing to show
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

  /** The Node whose branch alone is shown now (null: all). */
  get focus(): string | null { return this.where.id; }

  /** The tab was saved looking at one branch (null: all): it is shown again. [now]: the file is already shown (else its load draws). */
  restoreFocus(id: string | null, now: boolean): void { this.where.restore(id, now); }

  /** Shows only the branch of Node [id] (the tabs, the menu, Ctrl+;), or all branches with null. The view goes to what is shown. */
  setFocus(id: string | null): void { this.where.go(id); }

  /** The viewport as the look reads it (space/where.ts): read when asked, so it can be made before the viewport is. */
  private viewportView(): { readonly fitted: boolean; readonly pan: Pan; unfit(): void } {
    const vp = (): Viewport => this.viewport;
    return { get fitted() { return vp().fitted; }, get pan() { return vp().pan; }, unfit: () => vp().unfit() };
  }

  /**
   * The map laid out (with the branch looked at alone). [drawn]: as drawn, with what Hide Done and the filters hide left
   * out; else with every Node of the file, so that something new is placed clear of a hidden Node too, and a page made from
   * the map has every Node.
   */
  private mapLayout(root: RawTopic, drawn = false): Box[] {
    return this.drawing.layout(root, undefined, drawn);
  }

  /** The line ids of the file's note boxes other than [id]. */
  private otherLineIds(id: string): Set<string> {
    const root = this.host.doc?.sheets[0].rootTopic;
    return root ? allLineIds(root, id) : new Set();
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
    const cover = !input && this.notePages.page.isOpen ? this.notePages.page.cover : 0;
    if (cover) {
      const H = this.contentEl.clientHeight;
      r = clipToTop(r, H - cover - 2 * Math.max(20, 0.05 * H));
    }
    // The format bar fixed at the top covers the top of the view the way the typing buttons cover the bottom.
    return { rect: r, typing: !!input, below: input ? 64 : cover, above: input ? this.bars.topCover : 0 };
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

  /** Is there a Sprint box to show: the master map, a Sprint that runs. */
  get canShowSprint(): boolean {
    return this.sprintBoxes.canShow;
  }

  /** Show Sprint (the command): the view moves to the box of Sprint [id], the one that runs when left out. */
  showSprint(id?: string): void {
    this.sprintBoxes.show(id);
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
    this.place.keep();
    this.place.path = null;
    this.where.forget();
    this.look.startFile(file.path);
    this.bars.displayPanel?.close(); // (another file: its rows belong to the last one)
    this.cancelReveal();
    this.notePages.forgetReturn();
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
      this.bars.pageList?.fileChanged(); // (it has no page to stand by now: it goes)
      return;
    }
    this.viewport.unfit();
    if (this.bars.pageList?.fileChanged()) { this.viewW = 0; this.viewH = 0; } // the page list came or went: the map is fitted into the rest of the space
    this.place.path = file.path;
    this.backlinks.forget();
    this.links.opened();
    this.doors.loaded(file.path);
    this.outside.reset();
    this.measuredBecause('open', () => this.render());
    this.links.settle();
    this.backlinks.refresh();
    this.place.readBranch();
  }

  /** Runs [f], marking notes measured in it with [reason] (the debug report says why each was measured). */
  private measuredBecause(reason: string, f: () => void): void {
    this.notes.reason = reason;
    try { f(); } finally { this.notes.reason = 'redraw'; }
  }

  /** A phone's note page is open over the map. */
  get pageOpen(): boolean { return this.notePages.page.isOpen; }

  /** Closes the note page (the Back gesture of a phone). */
  closePage(): void { this.notePages.page.close(); }

  /** The page is going to the background or away (a phone switching apps): text still being typed is saved with the file now. */
  settle(): void {
    this.host.finishEditing?.(true);
  }

  /** The shell stops showing the file. */
  unload(): void {
    // Text still being typed is saved with the file, whichever editor holds it.
    this.host.finishEditing?.(true);
    this.place.leftFile();
    this.cancelReveal();
    this.players.close();
    this.notePages.leave();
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
    this.outline.changed();
  }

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
    linkCounts: () => this.backlinks.counts(),
    doorLooks: () => this.doors.lookMap(),
    outsideSprints: () => this.outside.open,
    hungThrough: () => this.doorJoin.hungOf(this.host.doc?.sheets[0]),
    pins: this.pins,
    editing: () => this.editing,
    page: this.contentEl.ownerDocument,
    world: () => this.world,
    viewRect: () => this.svg.getBoundingClientRect(),
    // This tab's own place first (two tabs of one file each have theirs), else where the file was last seen.
    remembered: () => this.place.remembered(),
    topInset: () => this.bars.topCover,
    shown: (root) => this.where.shown(root),
    hide: (shown, root) => this.display.hide(shown, root, this.look.keptInSight(), this.doorJoin.hungOf(this.host.doc?.sheets[0]) ?? undefined),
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
      this.bars.minimap?.redrawn(); // the layout changed: its picture is made again
      this.applyTransform();
      this.notePages.sync();
      this.bars.update();
    },
  });
  /** Where block [index] of the note drawn as [b] is, in map units (the box's width, the block's height); null when the note is not measured. */
  private lineRect(b: Box, index: number): Rect | null {
    if (b.noteText === undefined) return null;
    const s = this.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX))[index];
    return s ? { x: b.x, y: b.y + NOTE.padY + s.y, w: b.w, h: s.full } : null;
  }

  /** The Nodes, notes and panels as drawn now. */
  private get boxes(): Box[] { return this.drawing.boxes; }

  /** Draws the map again. [onlySelection]: only what is selected or hovered changed, so the last layout may be used (I4). */
  private render(onlySelection = false): void {
    if (!this.host.doc) return;
    this.where.check();
    speed.time('draw', () => this.drawing.draw(onlySelection), this.notes.reason);
    this.where.drawn(); // back at all branches the view went where they were seen: that was used by this draw
    this.outline.changed();
  }

  /** The picture file [target] means in a text of the file at [from] (null: the open one), for copying a picture out (viewclipboard.ts); null when it is not there or not a picture. */
  private async pictureFile(target: string, from: string | null): Promise<{ bytes: Uint8Array; type: string } | null> {
    const path = this.pictures.of(from).path(target);
    const type = path ? pictureMime(path) : null;
    return path && type ? { bytes: await this.vaultPlatform.files.readBytes(path), type } : null;
  }

  /** Tells the note renderer which part of the map is on screen: notes far outside it are hidden. */
  private setNoteView(): void {
    const size = this.viewSize();
    if (!size) return; // not laid out yet: nothing is hidden
    this.notes.setView(this.viewport.visible(size));
  }

  /** The room the map has (px): the space less the page list that stands at its right edge. Fits, centres, zooms and reveals work in this. */
  private mapSpace(): { w: number; h: number } {
    return { w: Math.max(0, this.contentEl.clientWidth - (this.bars.pageList?.width ?? 0)), h: this.contentEl.clientHeight };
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

  /** Draws the map where the viewport says it is. The viewport calls this after a move; a redraw ends with it. */
  private applyTransform(): void {
    this.place.moved();
    this.preview.follow(); // the note window stays only while its Node is where it was (a pan or zoom closes it)
    this.world.setAttribute('transform', `translate(${this.tx},${this.ty}) scale(${this.scale})`);
    this.setNoteView();
    this.drawing.refill(); // what comes near the screen is drawn from the last layout
    this.editing.place(); // the title editor stays over its topic
    this.players.follow(); // a playing video stays over its card
    this.host.bus.emit('moved'); // the paste chip follows its note
    this.bars.update(); // the menu follows the selected topic
    this.bars.scrollbars?.moved(); // a page's scroll bars show where the view is
  }

  /** Names the file after the central Node once, and it follows from then on (docs/design/file-name-follows-root.md, FN13). */
  nameFileAfterRoot(): void { this.store?.nameFileAfterRoot(); }

  /** Obsidian opens [link] (a note or file of the vault, relative to this map). */
  private openInVault(link: string, newTab: boolean): void {
    this.vaultPlatform.links.follow(link, this.shell.file()?.path ?? '', newTab);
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
    this.outline.stop();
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
