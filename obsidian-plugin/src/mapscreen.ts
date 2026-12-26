// The map screen (step S5 of the standalone plan, docs/progress.md): one map file on screen, with no Obsidian in it. It
// owns one ViewHost for the open document (its file's MapStore is shared with the other screens of that file), the
// drawing and the placement; each other job is a part in screen/ (menus, keys, commands, bars, …), made here and handed
// what it asks for (screen/parts.ts). The pointers are space/gestures.ts, and the modules in mapview/ share the host
// through MapHost. Everything it needs of the app comes through a ScreenShell: the files, the vault, links, notices,
// icons, menus, and when the app's look changes or the screen comes to the front. src/view.ts is Obsidian's thin shell
// around it (a FileView); a browser or desktop app gives it another.
import { speed } from './core/speedlog';
import { RawTopic, type XmindDoc } from './xmind';
import { MapStore } from './store/mapstore';
import type { Saver } from './store/saver';
import type { Files } from './core/files';
import { type DoorLook, doorsIn, lookOf } from './door';
import { NOT_SHARED } from './viewonly';
import type { MapStores } from './store/registry';
import { Box, NOTE } from './layout';
import { placeClear } from './placement';
import { plainTitle } from './note/words';
import { allLineIds } from './note/lines';
import { MAP_EXTENSIONS, readMap } from './forma';
import { contentBounds } from './space/minimap';
import { type Command, ViewHost } from './viewhost';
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
import { openOf } from './dockey';
import { dayOf } from './core/days';
import { docTopics } from './store/fold';
import { PlayerLayer } from './mapview/playerlayer';
import { Edge, Pan, Rect, RevealReason, RevealTarget, Viewport } from './space/viewport';
import type { KeyValue } from './space/viewmemory';
import { branchLabel } from './space/tabname';
import { pageEdge } from './space/centre';
import { randomId } from './core/ids';
import { Links, linkUnder, ownerUnder } from './space/links';
import { Measuring } from './space/measure';
import { MapRender } from './space/render';
import { SVG_NS } from './space/drawbox';
import { CornerPins } from './space/pins';
import { Editing } from './space/editing';
import { Gestures } from './space/gestures';
import { NodeDrag } from './space/nodedrag';
import { WidthDrag } from './space/widthdrag';
import { FreeFrames } from './space/freeframes';
import { foldedOver } from './frame';
import { Boundaries } from './space/boundaries';
import { Connectors } from './space/connectors';
import { TitlePictures } from './space/titlepictures';
import { LinkFiles } from './vault/linkfiles';
import { noteMeasurer } from './mapview/notebox';
import { NoteRenderer } from './mapview/noterender';
import { pageHint } from './page';
import { lookOn } from './space/hide';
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
import { ScreenSharing } from './screen/sharing';
import { ScreenMenus } from './screen/menus';
import { ScreenKeys, typingIn } from './screen/keys';
import { ScreenCommands } from './screen/commands';
import { ScreenBars } from './screen/bars';
import { ScreenPictures } from './screen/pictures';
import { ScreenOutline } from './screen/outline';
import { ScreenOtherFiles } from './screen/otherfiles';
import { ScreenObjects } from './screen/objects';
import { lookOnlyShell } from './screen/lookshell';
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

/** The copy of the file a look-only screen shows: read once, and whatever is done to it stays here. */
async function lookStore(files: Files, path: string): Promise<MapStore> {
  const never: Saver = { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0, readOnly: true };
  return new MapStore(readMap(await files.readBytes(path)), never);
}

/** How the doors of a look-only screen look: of most, what is behind them is not there; [has]: that one was sent along. */
function lookOnlyDoors(doc: XmindDoc | null, has: (path: string) => boolean): ReadonlyMap<string, DoorLook> {
  return new Map(doc ? doorsIn(doc.sheets[0].rootTopic).map((d) => [d.id, has(d.door.file) ? lookOf(d.door.file, undefined) : { count: null, lost: false, tip: NOT_SHARED }]) : []);
}

/** A store that lives as long as the screen: where each file was seen, for an app that keeps nothing between runs. */
function sessionStore(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); } };
}

export class MapScreen {
  /** The app's side of the screen. A look-only one (sharing, S2) has no way to write in it (screen/lookshell.ts). First: the fields below read it. */
  private readonly shell: ScreenShell = this.given.viewOnly ? lookOnlyShell(this.given) : this.given;
  /** A look-only screen: see ScreenShell.viewOnly. */
  private readonly viewOnly = this.shell.viewOnly === true;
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
    content: () => contentBounds([...this.boxes, ...this.freeFrames.areas()]),
    timers: { later: (f, ms) => window.setTimeout(f, ms), cancel: (id) => window.clearTimeout(id) },
  });
  /**
   * A page stops the view at its top left (space/centre.ts pageEdge); a mind map is free. Asked at every move and made from
   * the boxes as they are then (one pass over them, no cache: a cache would go stale when a box moves in place).
   */
  private pageEdge(): Edge | null {
    return pageEdge(this.boxes, this.mapSpace(), this.bars.topCover, undefined, this.freeFrames.areas());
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
    fileUp: () => { if (!this.viewOnly || !this.shell.back?.()) void this.otherFiles.doors.up(); },
    panel: (id) => this.boxes.some((b) => b.id === id && b.panel),
    label: (title) => branchLabel(plainTitle(title)),
    tabsOff: () => tabsOff() && !lookOn(this.display.options), // an option that is on keeps the bar, so that its way back is in sight
  });
  /** The pictures notes show: the vault's files (vault/pictures.ts). */
  private pictures = new VaultPictures(this.vaultPlatform, () => this.shell.file()?.path ?? '');
  /** Plays a note's video or audio over its card (mapview/playerlayer.ts). */
  private players = new PlayerLayer(this.contentEl, (t, id) => this.pictures.of(this.otherFiles.noteFiles.drawnFile(id)).url(t));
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
    get boundaries() { return screen.boundaries; },
    get connectors() { return screen.connectors; },
    get freeFrames() { return screen.freeFrames; },
    get editing() { return screen.editing; },
    get links() { return screen.links; },
    get objects() { return screen.kinds.registry; },
    get localBoards() { return screen.kinds.localBoards; },
    get sprintBoxes() { return screen.kinds.sprintBoxes; },
    get gantts() { return screen.kinds.gantts; },
    get daywheelBoxes() { return screen.kinds.daywheelBoxes; },
    get freeFiles() { return screen.kinds.freeFiles; },
    get viewer() { return screen.kinds.viewer; },
    get titlePictures() { return screen.titlePictures; },
    get screenPictures() { return screen.screenPictures; },
    get notePictures() { return screen.kinds.notePictures; },
    get preview() { return screen.preview; },
    get stores() { return screen.stores; },
    get plainNote() { return screen.plainNote; },
    get measuring() { return screen.measuring; },
    get frames() { return screen.frames; },
    get players() { return screen.players; },
    get world() { return screen.world; },
    get doors() { return screen.otherFiles.doors; },
    get doorSheets() { return screen.otherFiles.doorSheets; },
    get doorWrites() { return screen.otherFiles.doorWrites; },
    get doorFiles() { return screen.otherFiles.doorFiles; },
    get noteFiles() { return screen.otherFiles.noteFiles; },
    get pageMarks() { return screen.otherFiles.pageMarks; },
    get doorJoin() { return screen.otherFiles.doorJoin; },
    get outside() { return screen.otherFiles.outside; },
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
    get sharing() { return screen.sharing; },
    drawSoon: () => screen.drawSoon(),
    openInVault: (link, newTab, from) => screen.openInVault(link, newTab, from),
    playCard: (card, play) => screen.playCard(card, play),
    openForma: (path, id, newTab) => screen.openForma(path, id, newTab),
    otherLineIds: (id) => screen.otherLineIds(id),
    mapSpace: () => screen.mapSpace(),
    viewSize: () => screen.viewSize(),
    resized: () => screen.resized(),
    pageEdge: () => screen.pageEdge(),
    mapLayout: (root, drawn) => screen.mapLayout(root, drawn),
    keepCorner: (sheet, id, corner) => screen.kinds.keepCorner(sheet, id, corner),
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
  readonly sharing = new ScreenSharing(this.parts);
  readonly menus = new ScreenMenus(this.parts);
  readonly keyboard = new ScreenKeys(this.parts);
  readonly commands = new ScreenCommands(this.parts);
  readonly bars = new ScreenBars(this.parts);
  readonly outline = new ScreenOutline(this.parts);
  readonly screenPictures = new ScreenPictures(this.parts);

  private readonly host = new ViewHost({
    viewOnly: this.viewOnly,
    filePath: () => this.shell.file()?.path ?? null,
    pictureFile: (target, from) => this.pictureFile(target, from),
    newSprint: (pin, here) => this.kinds.sprintBoxes.askNew(pin, here),
    undoElsewhere: () => this.otherFiles.doorWrites.undoKey(),
    outsideSprints: () => this.otherFiles.outside.open,
    deleting: (ids) => [this.kinds.sprintBoxes.doorsGoing(ids), this.otherFiles.noteFiles.going(ids)].filter((x) => x !== null).join('\n') || null,
    linkRules: { resolve: (name, from) => this.linkFiles.rules.resolve(name, from), textFor: (path, from) => this.linkFiles.rules.textFor(path, from), exists: (path) => this.linkFiles.rules.exists!(path) },
    docsLeft: (files) => this.otherFiles.noteFiles.left(files),
    titled: (id, was) => { void this.otherFiles.doors.typed(id, was); },
    cancelReveal: () => this.cancelReveal(),
    moment: () => this.shell.hours?.moment() ?? { today: dayOf() },
    timeWritten: (written, file) => this.filing.timeWritten(written, file),
    render: (onlySelection) => this.render(onlySelection),
    plainNote: (text, width, id) => this.plainNote(text, width, id),
    // (With free frames everything as it is seen: what is copied with one keeps its place in it.)
    drawnPlaces: () => { const page = this.pageTurn.drawnPlaces(); if (this.freeFrames.ids().length === 0) return page; const seen = this.freeFrames.seen(); return (t) => seen(t) ?? page(t); },
    unpin: (id) => { this.pins.drop(id); },
    settled: (edited) => this.freeFrames.settle(edited),
    withContents: (ids) => this.freeFrames.withContents(ids),
    placeCopies: (made, ids) => { const sheet = this.host.doc!.sheets[0]; placeClear(sheet, [made], () => [...this.drawing.everything(sheet.rootTopic).boxes], undefined, { apart: this.freeFrames.others(ids) }); },
    notice: (message) => { this.shell.platform.notice(message); },
    edit: (id) => {
      if (this.kinds.registry.edit(id)) return;
      if (this.freeFrames.is(id)) { this.boundaries.select(id); this.boundaries.rename(); return; }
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
    frameAt: (id) => this.freeFrames.area(id),
    world: () => this.world,
    // The part of the view a followed link brings its note into: not what the note page covers.
    viewSize: () => ({ w: this.mapSpace().w, h: Math.max(1, this.contentEl.clientHeight - (this.notePages.page.size === 'half' ? this.notePages.page.cover : 0)) }),
    scale: () => this.scale,
    pan: () => this.viewport.pan,
    jumpTo: (pan) => this.viewport.jumpTo(pan),
    fitted: () => this.viewport.fitted,
    wordsComing: () => !!this.host.doc && docTopics(this.host.doc.sheets).some((t) => !openOf(t) && !this.otherFiles.noteFiles.box(t.id).gone),
    render: () => this.render(),
    updateChrome: () => this.bars.update(),
    revealSoon: () => this.revealSoon('navigate'),
    cancelReveal: () => this.cancelReveal(),
    finishEditing: () => this.host.finishEditing?.(true),
    selectedIds: () => this.host.selectedIds,
    setSelectedIds: (ids) => { this.host.selectedIds = ids; },
    select: (id) => { this.host.selected = id; },
    fold: (f) => this.host.fold(f),
    setNoteBody: (id, text) => this.host.setNoteBody(id, text),
    lineRect: (b, index) => this.lineRect(b, index),
    showLine: (id, index) => this.notePages.showLine(id, index),
    visited: (id) => this.places.visited(id),
    lineEnds: (id) => this.connectors.endsOf(id),
    showConnector: (id) => this.connectors.show(id),
    revealLocal: (root, id) => { const left = this.where.leaveFor(id), shown = this.display.reveal(id); return this.kinds.registry.reveal(root, id) || left || shown; },
    openFrames: (id) => { const root = this.host.doc?.sheets[0].rootTopic; if (root) this.freeFrames.open(foldedOver(root, id)); },
    openInVault: (link, newTab, from) => this.openInVault(link, newTab, from),
    textFile: (id, note) => (note ? this.otherFiles.noteFiles.fileOf(id) : this.otherFiles.noteFiles.drawnFile(id)) ?? this.kinds.sprintBoxes.mdOf(id, note) ?? this.kinds.localBoards.mdOf(id, note),
    // (A friend's page gives the page it opens no way back to it, and not its address: the key is in that.)
    openExternal: (href) => { window.open(href, '_blank', this.viewOnly ? 'noopener,noreferrer' : undefined); },
    openFile: (path, id, newTab) => this.openForma(path, id, newTab),
    notice: (message) => { this.shell.platform.notice(message); },
    now: () => Date.now(),
  });

  /** The other Forma files this map reads and writes: doors, the page list's marks (screen/otherfiles.ts). */
  readonly otherFiles = new ScreenOtherFiles(this.parts);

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
    pastePictures: (files, from) => this.bars.attachTool?.pastedLines(files, from) ?? Promise.resolve([]),
    notice: (m) => this.shell.platform.notice(m),
    pictures: this.pictures,
    showPicture: (src, alt, crop) => this.kinds.viewer.open(src, alt, crop),
    takeOutNote: (id) => { this.kinds.notePictures.takeOut(id); },
    placePicture: (out, at) => this.kinds.notePictures.place(out, at),
    lineMenu: (id, index, at) => this.menus.ofEditorLine(id, index, at),
    otherLineIds: (id) => this.otherLineIds(id),
  });

  /** Every kind of space object, made and registered once (screen/objects.ts). */
  private readonly kinds = new ScreenObjects(this.parts);

  /** A selected Node's side border dragged to set its width (space/widthdrag.ts). */
  private readonly widthDrag = new WidthDrag({
    host: this.host,
    scale: () => this.scale,
    render: () => this.render(),
    cursor: (css) => { this.svg.style.cursor = css; },
    timers: window,
  });

  /** The free frames: where they are, what is in them (space/freeframes.ts). */
  readonly freeFrames: FreeFrames = new FreeFrames({
    host: this.host,
    boxes: () => this.boxes,
    everything: (root) => this.drawing.everything(root),
    drawn: () => this.drawing.drawn(),
    looking: () => this.where.id !== null,
    widthOf: (name) => this.measuring.boundaryName(name),
    leaveOut: (ids) => this.kinds.registry.leaveOut(ids),
    unpin: (id) => this.pins.drop(id),
  });

  /** The boundaries round Nodes: the selected one, made, named, their ends pulled (space/boundaries.ts). */
  readonly boundaries = new Boundaries({
    host: this.host,
    free: this.freeFrames,
    viewport: this.viewport,
    container: this.contentEl,
    world: () => this.world,
    boxes: () => this.boxes,
    laid: () => this.drawing.frames,
    colourOf: (b) => this.drawing.colourOf(b),
    lookedAt: () => this.where.id,
    render: (onlySelection) => this.render(onlySelection),
    updateChrome: () => this.bars.update(),
    cursor: (css) => { this.svg.style.cursor = css; },
    revealSoon: () => this.revealSoon('caret'),
    notice: (m) => this.shell.platform.notice(m),
  });

  /** The lines between two things: made, selected, worded, their ends pulled (space/connectors.ts). */
  readonly connectors = new Connectors({
    host: this.host,
    viewport: this.viewport,
    container: this.contentEl,
    svg: () => this.svg,
    viewSize: () => this.viewSize(),
    layer: () => this.drawing.connectors,
    hit: (p) => this.gestures.hit(p),
    boundaries: this.boundaries,
    mobile: () => this.shell.platform.isPhone,
    busy: () => (this.host.typing && !this.noteTyped()) || this.nodeDrag.active || this.widthDrag.active || this.kinds.freeFiles.resizing || this.titlePictures.active || this.boundaries.pulling || this.screenPictures.row.cropping || this.notePages.page.isOpen,
    looking: () => this.where.id !== null,
    newNote: (p, from) => this.editing.newNoteAt(p, from),
    goTo: (id) => this.links.goTo(id),
    render: (onlySelection) => this.render(onlySelection),
    updateChrome: () => this.bars.update(),
    revealSoon: () => this.revealSoon('caret'),
    notice: (m) => this.shell.platform.notice(m),
  });

  /** Is a note box typed in, with words in it (its dot stays: a click on a note is a click into its words)? */
  private noteTyped(): boolean {
    const p = this.editing.preview;
    return !!p && p.text.trim() !== '' && !!this.boxes.find((b) => b.id === p.id)?.noteLines;
  }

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
    objects: this.kinds.registry,
    unpin: (id) => this.pins.drop(id),
    keepCorner: (sheet, id, corner) => this.kinds.keepCorner(sheet, id, corner),
    boundaries: this.boundaries,
    freeFrames: this.freeFrames,
    reach: () => this.drawing.frames.reach,
    connectors: (ids, by) => this.drawing.carriedConnectors(ids, by),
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
      inObject: (t, ctrl) => this.kinds.registry.ownsPress(t, ctrl) || this.titlePictures.ownsPress(t) || backlinkBadgeUnder(t) !== null,
      object: (t) => this.kinds.registry.tapAt(t),
      swipe: (t) => this.kinds.registry.swipeAt(t),
      link: linkUnder,
      owner: ownerUnder,
      play: playUnder,
    },
    menuBusy: () => this.menus.busy,
    showMenu: (e) => this.menus.onMap(e),
    toggleFold: () => this.commands.toggleFold(),
    showHidden: (id) => this.look.showHidden(id),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    play: (card) => { this.playCard(card); },
    notePage: this.notePages.page,
    openNotePage: (id) => this.notePages.open(id),
    editNodeNote: (id) => this.preview.edit(id),
    openDoor: (id) => { void this.otherFiles.doors.open(id); },
    picture: {
      is: (id) => this.kinds.freeFiles.has(id),
      open: (id) => this.kinds.freeFiles.open(id),
      tappedAgain: (id) => this.screenPictures.tappedAgain(id),
    },
    editing: this.editing,
    selectBox: () => this.selectBox,
    lift: this.nodeDrag,
    width: this.widthDrag,
    boundaries: this.boundaries,
    connectors: this.viewOnly ? undefined : this.connectors,
    framesIn: (area) => this.freeFrames.within(area),
  });

  /** The window that shows a Node's note when the mouse rests on it (screen/notewindow.ts). */
  private readonly preview = noteWindow(this.parts);

  /**
   * [contentEl]: the element the map fills (the shell's). [stores]: the app's one store per map file, so two tabs (or a
   * pop-out window) of a file share one document.
   */
  constructor(readonly contentEl: HTMLElement, private readonly given: ScreenShell, private readonly stores: MapStores) {}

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
    el.classList.toggle('forma-view-only', this.viewOnly);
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

    this.register(this.screenPictures.row.watch());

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
    this.host.bus.on('stepped', () => { void this.otherFiles.doors.refresh(); });
    this.bars.build((f) => this.register(f));
    this.register(() => this.sharing.left());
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
    this.notes.lookMore = () => this.kinds.localBoards.sample();
    this.register(() => this.notes.destroy());
    this.register(() => this.players.close());
    // A theme or font change changes how big notes are drawn.
    this.register(this.shell.onRestyle(() => { this.notes.reset(); this.measuring.reset(); this.kinds.registry.restyle(); this.farCanvas?.restyle(); this.drawing.forget(); this.measuredBecause('css-change', () => this.render()); }));
    // Pictures: drawn again when a file comes, goes or is renamed (or Obsidian's link index catches up), and when a
    // picture with no stored size has loaded and its size is known.
    this.notes.setPictures(this.pictures, (target, size, from) => { if (this.pictures.of(from ?? null).learn(target, size)) this.drawSoon(); });
    // (A look-only screen has no bytes of a video until it is asked for: it is a card with its name and size.)
    if (!this.viewOnly) this.pictures.useFrames((target, pics) => this.frames.frame(target, pics));
    this.notes.onBuilt = (note) => this.links.mark(note);
    this.register(() => window.clearTimeout(this.drawFrame));
    // Only an attachment going or moving can change what a note or a Node's title shows; a file coming or the link index catching up, one it missed.
    // Who links here changes when another Forma file is saved, renamed or removed, or the link index catches up.
    this.register(this.vaultPlatform.vault.watch((event, f) => {
      if (event === 'delete' || event === 'rename') { if (f && fileKind(f.name) !== 'note') this.drawSoon(); }
      else if (event !== 'modify' && this.pictures.missing.size > 0) this.drawSoon();
      if (this.viewOnly) return; // (no other file is read for this one, and nobody is listed as linking here)
      if (f && (event === 'create' || event === 'rename') && f.path && fileKind(f.name) === 'note') {
        this.otherFiles.noteFiles.noteCame();
        if (this.store?.saver.docsLost?.().length) this.drawSoon(); // (it may be the file one of them shows, moved)
      }
      // This file's own save changes nothing about the other files, so it does not read them again.
      const at = this.shell.file()?.path, own = f?.path !== undefined && f.path === at;
      // (Another map's .md too: its cards are shown here through a door. Not one that only this map shows.)
      const shown = f?.path !== undefined && fileKind(f.name) === 'note' && this.linkFiles.index.showing(f.path, at ?? '').length > 0;
      if (event === 'index' || shown || (f && !(own && event === 'modify') && MAP_EXTENSIONS.includes(f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase()))) this.backlinks.refresh();
    }));
    this.register(() => this.backlinks.stop());
    this.register(() => this.otherFiles.close());
  }

  /** The space changed its size, or the page list opened, closed or changed its width: what is on screen is worked out again. */
  private resized(): void {
    this.bars.pageList?.place(); // its width keeps to the window's
    ({ w: this.viewW, h: this.viewH } = this.mapSpace());
    this.bars.branchTabs?.update(); // the level row and the path fold to the new width
    this.setNoteView(); // notes the new size brings into view show, whatever happens next
    this.drawing.refill(); // and so do the Nodes and lines
    this.place.readBranchSoon(); // a tab that had no size when it opened (in the background) learns its branch now
    if (this.host.finishEditing || this.typedAt()) {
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
  get hasFile(): boolean { return !this.shell.platform.isPhone && !this.viewOnly && !!this.host.doc; }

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

  /** Where text is typed that is not a title or a note (in a space object, a boundary's name), in the window; null when none is. */
  private typedAt(): DOMRect | null { return this.kinds.registry.typedAt() ?? this.boundaries.typedAt() ?? this.connectors.typedAt(); }

  /**
   * What a reveal keeps on screen (px in this view): the caret of the open editor, or else the selected topic. How
   * far the map then moves is the viewport's rule (revealShift in src/space/viewport.ts, like Xmind's
   * viewportMetricsToRevealArea). While typing, it also keeps clear of the add / done buttons.
   */
  private revealTarget(): RevealTarget | null {
    const input = this.editing.input;
    let r = this.editing.caret();
    const inside = input ? null : this.typedAt();
    if (inside) {
      const v = this.svg.getBoundingClientRect();
      r = { x: inside.x - v.x, y: inside.y - v.y, w: inside.width, h: inside.height };
    }
    if (!r) {
      const b = this.boxes.find((x) => x.id === this.host.selected) ?? (this.host.selected ? this.freeFrames.area(this.host.selected) : null);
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
    return { rect: r, typing: !!input || !!inside, below: input ? 64 : cover, above: input ? this.bars.topCover : 0 };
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
    this.viewport.revealSoon(reason, !doc || (!this.host.selected && !editor && !this.typedAt()) ? null : {
      current: () => doc === this.host.doc && selection === this.host.selectedIds && editor === this.editing.input && !this.gestures.pressing,
      target: () => this.revealTarget(),
    });
  }

  /** The New Sprint window (command, and the menu when there is no Sprint yet): the Sprint boxes' (mapview/sprintboxes.ts). */
  askSprint(pin: boolean, here = false): void {
    this.kinds.sprintBoxes.askNew(pin, here);
  }

  /** Is there a Sprint box to show: the master map, a Sprint that runs. */
  get canShowSprint(): boolean {
    return this.kinds.sprintBoxes.canShow;
  }

  /** Show Sprint (the command): the view moves to the box of Sprint [id], the one that runs when left out. */
  showSprint(id?: string): void {
    this.kinds.sprintBoxes.show(id);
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
    this.filing.closeWhen();
    this.cancelReveal();
    this.notePages.forgetReturn();
    this.gestures.reset();
    this.kinds.viewer.close();
    this.boundaries.reset();
    this.connectors.reset();
    this.letGo();
    try {
      this.kinds.registry.reset();
      this.drawing.forget(); // another file: nothing drawn for the last one is kept
      this.pins.clear();
      // Notes of this file come with the sizes this device kept of them (read in the background, never waited for).
      this.notes.useKept(this.shell.sizes?.file(file.path) ?? null, this.shell.platform.isPhone);
      // A look-only screen reads the file into a copy of its own, which no other tab shares and which is never saved.
      const store = this.viewOnly ? await lookStore(this.vaultPlatform.files, file.path) : await this.stores.open(file.path);
      // Another file was shown while this one was read: this one is not wanted any more.
      if (this.shell.file() !== file) { this.stores.release(store, this.host); return; }
      this.letGo();
      this.store = store;
      this.host.attach(store);
      if (store.readOnly && !this.viewOnly) {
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
    if (!this.viewOnly) {
      this.otherFiles.doors.loaded(file.path);
      this.otherFiles.noteFiles.loaded();
    }
    this.otherFiles.outside.reset();
    this.measuredBecause('open', () => this.render());
    this.links.settle();
    if (!this.viewOnly) this.backlinks.refresh();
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

  /** A command from outside the screen (the command palette), taken as a menu's is. */
  send(command: Command): void {
    this.host.send(command);
  }

  /** The shell stops showing the file. */
  unload(): void {
    // Text still being typed is saved with the file, whichever editor holds it.
    this.host.finishEditing?.(true);
    this.place.leftFile();
    this.sharing.left();
    this.cancelReveal();
    this.players.close();
    this.notePages.leave();
    this.filing.closeWhen();
    this.preview.destroy();
    this.kinds.viewer.close();
    this.screenPictures.reset();
    // The store saves on by itself: nobody waits for it here (a closing pop-out window must not, FS14).
    this.letGo();
    this.gestures.reset();
    this.kinds.registry.reset();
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
    titleFiles: () => this.otherFiles.noteFiles.drawnFiles(),
    docBox: (id) => this.otherFiles.noteFiles.box(id),
    hint: () => pageHint(this.host.ownPath),
    times: () => !this.display.options.hideTimes,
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
    doorLooks: () => (this.viewOnly ? lookOnlyDoors(this.host.doc, (p) => !!this.vaultPlatform.vault.get(p)) : this.otherFiles.doors.lookMap()),
    outsideSprints: () => this.otherFiles.outside.open,
    hungThrough: () => this.otherFiles.doorJoin.hungOf(this.host.doc?.sheets[0]),
    pins: this.pins,
    editing: () => this.editing,
    page: this.contentEl.ownerDocument,
    world: () => this.world,
    viewRect: () => this.svg.getBoundingClientRect(),
    // This tab's own place first (two tabs of one file each have theirs), else where the file was last seen.
    remembered: () => this.place.remembered(),
    topInset: () => this.bars.topCover,
    shown: (root) => this.where.shown(root),
    hide: (shown, root) => this.display.hide(shown, root, this.look.keptInSight(), this.otherFiles.doorJoin.hungOf(this.host.doc?.sheets[0]) ?? undefined, (t) => this.kinds.registry.closedNow(t)),
    hideKey: () => this.display.key(this.host.selectedIds),
    mainBranches: (root) => this.where.mainBranches(root),
    floatingTops: (root) => this.where.floatingTops(root),
    mobile: () => this.shell.platform.isPhone,
    objects: this.kinds.registry,
    boundaries: this.boundaries,
    picked: this.connectors,
    freeFrames: this.freeFrames,
    pinned: () => this.widthDrag.pinned,
    titlePictures: this.titlePictures,
    lookAgain: () => { const had = this.pictures.missing.size > 0; this.pictures.missing.clear(); return had; },
    showView: () => this.setNoteView(),
    viewSize: () => this.viewSize(),
    dragged: () => this.nodeDrag.fading,
    held: () => this.down.size > 0,
    focused: () => this.focusedNode(),
    added: (g) => { this.links.mark(g); if (g.dataset.id) this.kinds.registry.placed(g.dataset.id); },
    far: { show: (src) => this.farCanvas?.show(src) },
    drawn: () => {
      this.links.redrawn(this.world);
      this.kinds.registry.placed();
      this.bars.minimap?.redrawn(); // the layout changed: its picture is made again
      this.applyTransform();
      this.notePages.sync();
      this.bars.update();
      this.otherFiles.noteFiles.missing();
    },
  });
  /** Where block [index] of the note drawn as [b] is, in map units (the box's width, the block's height); null when the note is not measured. */
  private lineRect(b: Box, index: number): Rect | null {
    if (b.noteText === undefined) return null;
    const s = this.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX), b.doc?.file)[index];
    // (A line behind Show all: the foot of what is shown.)
    const y = s && Math.min(s.y, b.doc?.textH ?? s.y);
    return s ? { x: b.x, y: b.y + NOTE.padY + y!, w: b.w, h: s.full } : null;
  }

  /** The Nodes, notes and panels as drawn now. */
  private get boxes(): Box[] { return this.drawing.boxes; }

  /** Draws the map again. [onlySelection]: only what is selected or hovered changed, so the last layout may be used (I4). */
  private render(onlySelection = false): void {
    if (!this.host.doc) return;
    this.where.check();
    speed.time('draw', () => this.drawing.draw(onlySelection), this.notes.reason);
    this.freeFrames.drawn();
    this.where.drawn(); // back at all branches the view went where they were seen: that was used by this draw
    this.outline.changed();
    this.links.drawn();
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
    this.screenPictures.row.update(); // the buttons stay over their picture
    this.host.bus.emit('moved'); // the paste chip follows its note
    this.bars.update(); // the menu follows the selected topic
    this.bars.scrollbars?.moved(); // a page's scroll bars show where the view is
  }

  /** Names the file after the central Node once, and it follows from then on (docs/design/file-name-follows-root.md, FN13). */
  nameFileAfterRoot(): void { this.store?.nameFileAfterRoot(); }

  /** Obsidian opens [link] (a note or file of the vault, relative to the file [from]; null: this map). */
  private openInVault(link: string, newTab: boolean, from: string | null = null): void {
    if (this.viewOnly) { this.takeFile(link); return; }
    this.vaultPlatform.links.follow(link, from ?? this.shell.file()?.path ?? '', newTab);
  }

  /** A look-only screen was asked for a file: [then] plays it; left out, it is offered to be saved. */
  private takeFile(link: string, then?: () => void): void {
    const path = this.vaultPlatform.links.resolve(link, this.shell.file()?.path ?? '');
    if (path === null || !this.shell.take?.(path, then)) this.notShared();
  }

  /** Plays the video or audio file of [card] with [play]: by the player over it, or where the note page has it. */
  private playCard(card: HTMLElement, play: () => void = () => this.players.open(card)): void {
    // (A player of the map is put over its card, one of the note page goes where the card is.)
    if (!this.viewOnly) { play(); return; }
    this.takeFile(card.getAttribute('data-play') ?? '', () => { if (card.isConnected) play(); });
  }

  /** A look-only screen was asked for something that is not in it: another file, or a file's own contents. */
  private notShared(): void { this.shell.platform.notice(NOT_SHARED); }

  /** Opens the Forma file [path] and shows its note [id] (in a new tab, or in this one). */
  private openForma(path: string, id: string, newTab: boolean): void {
    // (A look-only screen has only the maps that were sent: a door's own, and nothing else.)
    if (!this.vaultPlatform.vault.get(path)) { if (this.viewOnly) this.notShared(); return; }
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
