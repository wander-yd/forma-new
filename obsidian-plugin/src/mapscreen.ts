// The map screen (step S5 of the standalone plan, docs/progress.md): one map file on screen, with no Obsidian in it. It
// owns one ViewHost for the open document (its file's MapStore is shared with the other screens of that file), the
// drawing and the placement; each other job is a part in screen/ (menus, keys, commands, bars, …), made here and handed
// what it asks for (screen/parts.ts). The pointers are space/gestures.ts, and the modules in mapview/ share the host
// through MapHost. Everything it needs of the app comes through a ScreenShell: the files, the vault, links, notices,
// icons, menus, and when the app's look changes or the screen comes to the front. src/view.ts is Obsidian's thin shell
// around it (a FileView); a browser or desktop app gives it another.
import { fingerUsed } from './mapview/ui';
import { speed } from './core/speedlog';
import { RawTopic } from './xmind';
import type { MapStore } from './store/mapstore';
import type { DoorLook } from './door';
import { NOT_SHARED } from './viewonly';
import type { MapStores } from './store/registry';
import type { Box, MeasureNote } from './layout';
import { placeClear } from './placement';
import { plainTitle } from './note/words';
import { allLineIds } from './note/lines';
import { MAP_EXTENSIONS, readMap } from './forma';
import { contentBounds } from './space/minimap';
import { type Command, ViewHost } from './viewhost';
import { tabsOff } from './mapview/branchtabs';
import { FLOATING_ID } from './floating';
import { Where } from './space/where';
import { backlinkBadgeUnder } from './mapview/badge';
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
import { PlayerLayer, playUnder } from './mapview/playerlayer';
import { Edge, Pan, Viewport } from './space/viewport';
import type { KeyValue } from './space/viewmemory';
import { branchLabel } from './space/tabname';
import { pageEdge } from './space/centre';
import { randomId } from './core/ids';
import { bookLink, parseSpot } from './books/spot';
import { Links, linkUnder, ownerUnder } from './space/links';
import type { Measuring } from './space/measure';
import type { MapRender } from './space/render';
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
import type { NoteRenderer } from './mapview/noterender';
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
import { ScreenPitch } from './screen/pitch';
import { ScreenSharing } from './screen/sharing';
import { ScreenStage } from './screen/stage';
import { ScreenMenus } from './screen/menus';
import { ScreenKeys, typingIn } from './screen/keys';
import { ScreenCommands } from './screen/commands';
import { ScreenBars } from './screen/bars';
import { ScreenPictures } from './screen/pictures';
import { ScreenPdfBar } from './screen/pdfbar';
import { ScreenPdfNotes } from './screen/pdfnotes';
import { isSheet } from './attach/sheetline';
import { ScreenOutline } from './screen/outline';
import { ScreenOtherFiles } from './screen/otherfiles';
import { ScreenObjects } from './screen/objects';
import { ScreenDrawing } from './screen/drawing';
import { ScreenInput } from './screen/input';
import { ScreenReveal } from './screen/reveal';
import { ScreenRoom } from './screen/room';
import { listen } from './ui/listen';
import { lookOnlyDoors, lookStore, lookThrough } from './screen/lookdoors';
import { lookOnlyShell } from './screen/lookshell';
import { noteWindow } from './screen/notewindow';
import type { ScreenParts } from './screen/parts';
import type { ScreenKey, ScreenShell, ShownFile } from './screen/shell';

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
  private svg!: SVGSVGElement;
  private world!: SVGGElement;
  /**
   * Where the map is on screen, and the only thing that moves it (src/space/viewport.ts): this file reads tx / ty /
   * scale and asks the viewport for every pan, zoom, fit, jump and reveal.
   */
  private readonly viewport = new Viewport({
    size: () => this.room.mapSpace(),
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
    if (this.stage.on) return null; // (a step goes in the middle)
    return pageEdge(this.boxes, this.room.mapSpace(), this.bars.topCover, undefined, this.freeFrames.areas());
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
  /** Hide Done and the Display filters of this tab (space/display.ts, docs/design/top-bar-display.md). */
  private readonly display = new SpaceDisplay();

  /** Where this tab is (space/where.ts): one branch or all, the floating objects together, the files above through doors. */
  private readonly where: Where = new Where({
    root: () => this.host.doc?.sheets[0].rootTopic ?? null,
    view: this.viewportView(),
    settle: () => { this.host.finishEditing?.(true); this.reveal.cancel(); },
    render: () => this.render(),
    selected: () => this.host.selectedIds,
    select: (ids) => { this.host.selectedIds = ids; },
    told: (id) => {
      this.shell.tab?.focusChanged?.(id);
      if (id !== null && id !== FLOATING_ID) this.places.visited(id); // a branch gone into is a place visited (Quick switch)
    },
    titleSoon: () => this.place.readBranchSoon(),
    revealSoon: () => this.reveal.soon('navigate'),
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
    (target, size, pics) => { pics.learn(target, size); this.draw.soon(); });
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
    get viewW() { return screen.room.w; },
    get viewH() { return screen.room.h; },
    get gestures() { return screen.gestures; },
    get nodeDrag() { return screen.nodeDrag; },
    get widthDrag() { return screen.widthDrag; },
    get boundaries() { return screen.boundaries; },
    get connectors() { return screen.connectors; },
    get freeFrames() { return screen.freeFrames; },
    get editing() { return screen.editing; },
    get input() { return screen.input; },
    get keyboard() { return screen.keyboard; },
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
    get pdfBar() { return screen.pdfBar; },
    get pdfNotes() { return screen.pdfNotes; },
    get pdfSurface() { return screen.kinds.pdfSurface(); },
    readPdf: (reading) => screen.kinds.pdfView.open(reading),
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
    get tabDoors() { return screen.viewOnly ? { ...screen.otherFiles.tabDoors, doorLooks: () => screen.sentDoorLooks() } : screen.otherFiles.tabDoors; },
    throughDoor: (door, here, stale) => (screen.viewOnly
      ? lookThrough({ files: screen.vaultPlatform.files, vault: screen.vaultPlatform.vault, kept: screen.kept, tabDoors: screen.otherFiles.tabDoors }, door)
      : screen.otherFiles.through(door, here, stale)),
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
    get place() { return screen.place; },
    get places() { return screen.places; },
    get reveal() { return screen.reveal; },
    get room() { return screen.room; },
    get pitch() { return screen.pitch; },
    get sharing() { return screen.sharing; },
    get stage() { return screen.stage; },
    drawSoon: () => screen.draw.soon(),
    openInVault: (link, newTab, from) => screen.openInVault(link, newTab, from),
    playCard: (card, play) => screen.playCard(card, play),
    openForma: (path, id, newTab) => screen.openForma(path, id, newTab),
    otherLineIds: (id) => screen.otherLineIds(id),
    mapSpace: () => screen.room.mapSpace(),
    viewSize: () => screen.room.viewSize(),
    resized: () => screen.room.resized(),
    pageEdge: () => screen.pageEdge(),
    mapLayout: (root, drawn) => screen.mapLayout(root, drawn),
    keepCorner: (sheet, id, corner) => screen.kinds.keepCorner(sheet, id, corner),
    render: (onlySelection) => screen.render(onlySelection),
    applyTransform: () => screen.applyTransform(),
    revealSoon: (reason) => screen.reveal.soon(reason),
    cancelReveal: () => screen.reveal.cancel(),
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
  /** Starts a Pitch of this space; and, on the screen of one, what shows its steps. */
  readonly pitch = new ScreenPitch(this.parts);
  readonly stage = new ScreenStage(this.parts);
  readonly menus = new ScreenMenus(this.parts);
  readonly keyboard = new ScreenKeys(this.parts);
  readonly commands = new ScreenCommands(this.parts);
  readonly bars = new ScreenBars(this.parts);
  readonly outline = new ScreenOutline(this.parts);
  readonly screenPictures = new ScreenPictures(this.parts);
  /** The bar under a selected PDF page (screen/pdfbar.ts). */
  private readonly pdfBar = new ScreenPdfBar(this.parts);
  /** The pages of the PDFs written in note boxes and Nodes (screen/pdfnotes.ts). */
  private readonly pdfNotes = new ScreenPdfNotes(this.parts);
  readonly room = new ScreenRoom(this.parts);
  readonly reveal = new ScreenReveal(this.parts);
  readonly input = new ScreenInput(this.parts);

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
    cancelReveal: () => this.reveal.cancel(),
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
    viewSize: () => ({ w: this.room.mapSpace().w, h: Math.max(1, this.contentEl.clientHeight - (this.notePages.page.size === 'half' ? this.notePages.page.cover : 0)) }),
    scale: () => this.scale,
    pan: () => this.viewport.pan,
    jumpTo: (pan) => this.viewport.jumpTo(pan),
    fitted: () => this.viewport.fitted,
    wordsComing: () => !!this.host.doc && docTopics(this.host.doc.sheets).some((t) => !openOf(t) && !this.otherFiles.noteFiles.box(t.id).gone),
    render: () => this.render(),
    updateChrome: () => this.bars.update(),
    revealSoon: () => this.reveal.soon('navigate'),
    cancelReveal: () => this.reveal.cancel(),
    finishEditing: () => this.host.finishEditing?.(true),
    selectedIds: () => this.host.selectedIds,
    setSelectedIds: (ids) => { this.host.selectedIds = ids; },
    select: (id) => { this.host.selected = id; },
    fold: (f) => this.host.fold(f),
    setNoteBody: (id, text) => this.host.setNoteBody(id, text),
    lineRect: (b, index) => this.draw.lineRect(b, index),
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
    revealSoon: (reason) => this.reveal.soon(reason),
    cancelReveal: () => this.reveal.cancel(),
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
    showDiagram: (svg, at) => { if (!at || !fingerUsed(this.shell.platform) || !this.notePages.showDiagram(at.id, at.nth, at.code)) this.kinds.viewer.openDiagram(svg); },
    takeOutNote: (id) => { this.kinds.notePictures.takeOut(id); },
    placePicture: (out, at) => this.kinds.notePictures.place(out, at),
    lineMenu: (id, index, at) => this.menus.ofEditorLine(id, index, at),
    otherLineIds: (id) => this.otherLineIds(id),
    pdfShown: this.shell.pdfs ? () => this.pdfNotes.soon() : undefined,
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
    revealSoon: () => this.reveal.soon('caret'),
    notice: (m) => this.shell.platform.notice(m),
  });

  /** The lines between two things: made, selected, worded, their ends pulled (space/connectors.ts). */
  readonly connectors = new Connectors({
    host: this.host,
    viewport: this.viewport,
    container: this.contentEl,
    svg: () => this.svg,
    viewSize: () => this.room.viewSize(),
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
    revealSoon: () => this.reveal.soon('caret'),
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
    revealSoon: () => this.reveal.soon('navigate'),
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
      page: (t) => (t instanceof Element ? t.closest<HTMLElement>('g[data-id] .fn-pdf') : null),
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
    pdfPage: { pick: (el) => this.pdfNotes.press(el), open: (el) => this.pdfNotes.openPage(el) },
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
    this.register(this.screenPictures.row.watch());
    this.register(() => this.kinds.freeFiles.pdfs.reset()); // (the PDFs' places are the plugin's: given back)
    this.register(() => this.pdfNotes.reset());

    const until = (f: () => void): void => this.register(f);
    this.input.watch(until);

    // Back to this tab, or the app back in front: the file may have synced in meanwhile (an Android phone may send no
    // change event for it), so the map's store looks at the disk (docs/design/file-sync.md FS8).
    this.register(this.shell.onFront(() => { this.store?.check(); this.bars.pageList?.refresh(); this.shell.books?.refresh(); }));
    // A book read, here or on the phone: its card says how far (books/shelf.ts).
    if (this.shell.books) this.register(this.shell.books.watch((paths) => { if (paths.some((p) => this.kinds.freeFiles.showsBook(p))) this.draw.soon(); }));
    const doc = this.contentEl.ownerDocument; // the screen's own window (a pop-out has its own document)
    listen(until, doc, 'visibilitychange', () => { if (doc.visibilityState === 'visible') { this.store?.check(); this.shell.books?.refresh(); } });
    // (Back to the window: Syncthing may have brought the phone's place in the meantime.)
    const win = doc.defaultView, back = (): void => this.shell.books?.refresh();
    if (win) { win.addEventListener('focus', back); this.register(() => win.removeEventListener('focus', back)); }

    // Keyboard: the view takes focus when the map is touched or clicked.
    el.tabIndex = 0;
    el.style.outline = 'none';
    listen(until, el, 'keydown', (e) => this.keyboard.press(e));
    this.selectBox = new SelectBoxView(el);
    this.register(() => this.host.bus.clear());
    this.host.bus.on('command', (c) => this.commands.run(c));
    // A step back or forward may bring an old door title or path back: the doors read their files again (X4).
    this.host.bus.on('stepped', () => { void this.otherFiles.doors.refresh(); });
    this.bars.build((f) => this.register(f));
    this.register(() => this.sharing.left());
    this.register(() => this.pitch.left());
    this.keys.push(...this.keyboard.taken());
    listen(until, el, 'mouseover', (e: MouseEvent) => this.links.hover(e));
    // The map moves by tx / ty only; never let the browser scroll this view.
    listen(until, el, 'scroll', () => {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    });

    // The view often has no size yet when the file loads, so fit() skips.
    // Fit only on first usable size. Keyboard and pane changes keep the same world transform.
    const ro = new ResizeObserver(() => this.room.resized());
    ro.observe(this.contentEl);
    this.register(() => ro.disconnect());
    this.register(() => this.reveal.cancel());
    this.register(() => this.place.keep());
    this.register(() => this.place.stopBranch());
    this.draw.open(until);
    this.register(() => this.players.close());
    // Only an attachment going or moving can change what a note or a Node's title shows; a file coming or the link index catching up, one it missed.
    // Who links here changes when another Forma file is saved, renamed or removed, or the link index catches up.
    this.register(this.vaultPlatform.vault.watch((event, f) => {
      if (event === 'delete' || event === 'rename') { if (f && fileKind(f.name) !== 'note') this.draw.soon(); }
      else if (event === 'modify' && f && (fileKind(f.name) === 'pdf' || isSheet(f.name))) this.draw.soon(); // (a page or sheet shown is read again)
      else if (event !== 'modify' && this.pictures.missing.size > 0) this.draw.soon();
      if (this.viewOnly) return; // (no other file is read for this one, and nobody is listed as linking here)
      if (f && (event === 'create' || event === 'rename') && f.path && fileKind(f.name) === 'note') {
        this.otherFiles.noteFiles.noteCame();
        if (this.store?.saver.docsLost?.().length) this.draw.soon(); // (it may be the file one of them shows, moved)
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
    this.pitch.left();
    this.place.keep();
    this.place.path = null;
    this.where.forget();
    this.look.startFile(file.path);
    this.bars.displayPanel?.close(); // (another file: its rows belong to the last one)
    this.filing.closeWhen();
    this.reveal.cancel();
    this.notePages.forgetReturn();
    this.gestures.reset();
    this.kinds.viewer.close();
    this.notePages.flow.close(); // (written into the file that is being left)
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
      const store = this.shell.staged ? lookStore(this.shell.staged.doc(), (t) => this.shell.staged!.docGone(t))
        : this.viewOnly ? lookStore(readMap(await this.vaultPlatform.files.readBytes(file.path))) : await this.stores.open(file.path);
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
    if (this.bars.pageList?.fileChanged()) this.room.forget(); // the page list came or went: the map is fitted into the rest of the space
    this.place.path = file.path;
    this.backlinks.forget();
    this.links.opened();
    if (!this.viewOnly) {
      this.otherFiles.doors.loaded(file.path);
      this.otherFiles.noteFiles.loaded();
    }
    this.otherFiles.outside.reset();
    this.draw.because('open', () => this.render());
    this.links.settle();
    if (!this.viewOnly) this.backlinks.refresh();
    this.place.readBranch();
  }

  /** A phone's note page, or a flowchart full screen, is open over the map. */
  get pageOpen(): boolean { return this.notePages.isOpen; }

  /** Closes the one on top (the Back gesture of a phone). */
  closePage(): void { this.notePages.closeTop(); }

  /** The page is going to the background or away (a phone switching apps): text still being typed is saved with the file now. */
  settle(): void {
    this.host.finishEditing?.(true);
    this.notePages.flow.settle();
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
    this.pitch.left();
    this.reveal.cancel();
    this.players.close();
    this.notePages.leave();
    this.filing.closeWhen();
    this.preview.destroy();
    this.kinds.viewer.close();
    this.screenPictures.reset();
    this.pdfBar.reset();
    this.pdfNotes.reset();
    // The store saves on by itself: nobody waits for it here (a closing pop-out window must not, FS14).
    this.letGo();
    this.gestures.reset();
    this.kinds.registry.reset();
    this.drawing.forget();
    this.pins.clear();
    this.links.closed();
    this.draw.leftFile();
    this.outline.changed();
  }

  /** What draws the map, and what that is given (screen/drawing.ts). */
  private readonly draw = new ScreenDrawing(this.parts, () => (this.shell.staged ? this.shell.staged.doorLooks() : this.viewOnly ? this.sentDoorLooks() : this.otherFiles.doors.lookMap()));
  private get drawing(): MapRender { return this.draw.map; }
  private get notes(): NoteRenderer { return this.draw.notes; }
  private get measuring(): Measuring { return this.draw.measuring; }
  private get plainNote(): MeasureNote { return this.draw.plainNote; }

  /** The Nodes, notes and panels as drawn now. */
  private get boxes(): Box[] { return this.drawing.boxes; }

  /** Draws the map again. [onlySelection]: only what is selected or hovered changed, so the last layout may be used (I4). */
  private render(onlySelection = false): void {
    if (!this.host.doc || !this.stage.draws()) return;
    this.where.check();
    speed.time('draw', () => this.drawing.draw(onlySelection), this.notes.reason);
    if (!this.stage.on) this.freeFrames.drawn();
    this.where.drawn(); // back at all branches the view went where they were seen: that was used by this draw
    this.pdfNotes.soon(); // pages written in notes and titles get their pictures
    this.outline.changed();
    this.links.drawn();
  }

  /** The picture file [target] means in a text of the file at [from] (null: the open one), for copying a picture out (viewclipboard.ts); null when it is not there or not a picture. */
  private async pictureFile(target: string, from: string | null): Promise<{ bytes: Uint8Array; type: string } | null> {
    const path = this.pictures.of(from).path(target);
    const type = path ? pictureMime(path) : null;
    return path && type ? { bytes: await this.vaultPlatform.files.readBytes(path), type } : null;
  }

  /** Draws the map where the viewport says it is. The viewport calls this after a move; a redraw ends with it. */
  private applyTransform(): void {
    this.place.moved();
    this.preview.follow(); // the note window stays only while its Node is where it was (a pan or zoom closes it)
    this.world.setAttribute('transform', `translate(${this.tx},${this.ty}) scale(${this.scale})`);
    this.room.showNotes();
    this.drawing.refill(); // what comes near the screen is drawn from the last layout
    this.editing.place(); // the title editor stays over its topic
    this.players.follow(); // a playing video stays over its card
    this.screenPictures.row.update(); // the buttons stay over their picture
    this.kinds.freeFiles.pdfs.moved(); // PDF pages in sight are asked for, sharp when zoomed in
    this.pdfNotes.moved();
    this.pdfBar.update(); // and the bar stays under its page
    this.host.bus.emit('moved'); // the paste chip follows its note
    this.bars.update(); // the menu follows the selected topic
    this.bars.scrollbars?.moved(); // a page's scroll bars show where the view is
  }

  /** Names the file after the central Node once, and it follows from then on (docs/design/file-name-follows-root.md, FN13). */
  nameFileAfterRoot(): void { this.store?.nameFileAfterRoot(); }

  /** Obsidian opens [link] (a note or file of the vault, relative to the file [from]; null: this map). */
  private openInVault(link: string, newTab: boolean, from: string | null = null): void {
    // (A link to words of a book names the place after the file: a space that only looks asks for the file.)
    if (this.viewOnly) { this.takeFile(parseSpot(link).file); return; }
    // A book or a Word file has Forma's own reader, also where another plugin took it for the file list.
    const here = from ?? this.shell.file()?.path ?? '';
    const book = this.shell.readBook ? bookLink(link, (name) => this.vaultPlatform.links.resolve(name, here)) : null;
    if (book) { this.shell.readBook!(book.path, book.spot ?? undefined); return; }
    if (this.pdfNotes.readFile(link, here)) return;
    this.vaultPlatform.links.follow(link, here, newTab);
  }

  private sentDoorLooks(): ReadonlyMap<string, DoorLook> { return lookOnlyDoors(this.host.doc, (p) => !!this.vaultPlatform.vault.get(p)); }

  /** A look-only screen was asked for a file: [then] plays it; left out, it is offered to be saved. */
  private takeFile(link: string, then?: () => void): void {
    const path = this.vaultPlatform.links.resolve(link, this.shell.file()?.path ?? '');
    if (path === null || !this.shell.take?.(path, then)) this.notShared();
  }

  /** Plays the video or audio file of [card] with [play]: by the player over it, or where the note page has it. */
  private playCard(card: HTMLElement, play: () => void = () => this.players.open(card)): void {
    // (A player of the map is put over its card, one of the note page goes where the card is. A Pitch of a look-only space
    // has to ask for the file too: ScreenShell.take.)
    if (!this.viewOnly || (this.stage.on && !this.shell.take)) { play(); return; }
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
