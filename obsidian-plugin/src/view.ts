// FileView owns one ViewHost for the open document (its file's MapStore is shared with the other views of that file). Map drawing, placement and the menus stay here; the pointers
// are space/gestures.ts. The modules in mapview/ share the host through MapHost.

import { EventRef, FileView, TFile, WorkspaceLeaf, Notice, Menu, Platform, Scope, Modifier, setIcon } from 'obsidian';
import { LocalBoards } from './mapview/localboards';
import { SprintBoxes } from './mapview/sprintboxes';
import { RawTopic, RawSheet, detachedOf, findTopic } from './xmind';
import { MAP_EXTENSIONS } from './forma';
import type { MapStore } from './store/mapstore';
import type { MapStores } from './store/registry';
import { ObsidianFiles } from './obsidian/files';
import { Box, centreFor, layoutTree, MeasureNote, NOTE } from './layout';
import { canTurnIntoBoard, keptProgress, lineStatuses, splitBoard, turnIntoBoard } from './note';
import { type Status, canBeBoard, today } from './board/model';
import { NOTE_ACTIONS, NoteAction } from './note/actions';
import { allLineIds } from './note/lines';
import { Backlink, backlinksFor, refsIn, type Others } from './note/backlinks';
import { backlinkList, backlinkPopover, isolate } from './ui/backlinklist';
import { placeClear } from './placement';
import { zoomInLevel, zoomOutLevel } from './zoom';
import { Direction, addChild, addSibling, navigate, toggleFold, resetWidth } from './edit';
import { extend, toggle } from './selection';
import { ViewHost, type Command, type MenuEntry } from './viewhost';
import type { MapHost, MapPlatform } from './mapview/host';
import { copyLineLinkItem, drawMenu } from './viewmenu';
import { blankMenu, cardMenu, moreMenu, topicMenu } from './mapview/menus';
import { pictureMoreMenu } from './space/objects/filemenu';
import { Toolbar } from './mapview/toolbar';
import { NotePage } from './mapview/notepage';
import { clipToTop, readingOrder, toggleTask } from './note/page';
import { linkBadge, pinBadge, priorityBadge, refBadge, statusBadge } from './mapview/badge';
import { SelectBoxView } from './mapview/selectbox';
import { PasteTool } from './mapview/clipboard';
import { AttachTool } from './mapview/attachtool';
import { saveAttachment } from './attach/store';
import { fileKind } from './attach/embed';
import { isCard } from './attach/card';
import { attachHost } from './vault/attachhost';
import { obsidianLinks, obsidianVault } from './obsidian/vault';
import type { VaultPlatform } from './core/platform';
import { askLargeFiles } from './ui/largefiles';
import { plainDialogs } from './ui/dialogs';
import { VaultPictures } from './vault/pictures';
import { PlayerLayer } from './mapview/playerlayer';
import { pickBranch } from './mapview/branchpicker';
import { BranchItem, branchList, moveToBranch } from './branchpick';
import { hasFileKey } from './filekey';
import { Pan, Rect, RevealReason, RevealTarget, Viewport } from './space/viewport';
import { randomId } from './core/ids';
import { Links, linkUnder } from './space/links';
import { Measuring } from './space/measure';
import { BRANCH_COLOURS, MapRender, SVG_NS } from './space/render';
import { CornerPins } from './space/pins';
import { Editing } from './space/editing';
import { Gestures } from './space/gestures';
import { NodeDrag } from './space/nodedrag';
import { WidthDrag } from './space/widthdrag';
import { SpaceObjects } from './space/objects/registry';
import { NoteBoxes } from './space/objects/notes';
import { FreeFiles } from './space/objects/files';
import { NotePictures } from './mapview/notepictures';
import { goesInNote } from './attach/intonote';
import { PictureViewer } from './ui/pictureview';
import { LinkFiles } from './vault/linkfiles';
import { MapCapture, capture, uncapture } from './capture';
import { drawNote, noteMeasurer } from './mapview/notebox';
import { NoteRenderer } from './mapview/noterender';
import { openSprintDialog } from './sprint/sprintdialog';
import { openEndSprintDialog } from './sprint/endsprintdialog';
import { endPlan } from './sprint/end';
import { isMasterMap, masterMapPath } from './sprint/master';
import { MAX_OPEN, Sprint, nextSprintName, openSprints, weekOf } from './sprint/model';
import { boxOfSprint, sprintsWithoutBox } from './sprint/box';
import { phonePan } from './sprint/phonelist';

export const VIEW_TYPE = 'xmind-trial-view';

/** The count of who links that [target] is in (a mouse click on it opens the list), or null. */
function backlinkBadgeUnder(target: EventTarget | null): HTMLElement | SVGElement | null {
  return target instanceof Element ? target.closest<SVGElement>('[data-forma="backlinks"]') : null;
}

/** The video or audio card that [target], an element a press began on, is in: a card in a drawn note. */
function playUnder(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>('.fn-media[data-play]') : null;
}

export class XmindView extends FileView {
  /** Maps shifted on screen so a board keeps its corner when its height changes (src/space/pins.ts). This session only. */
  private readonly pins = new CornerPins();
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
    size: () => ({ w: this.contentEl.clientWidth, h: this.contentEl.clientHeight }),
    apply: () => this.applyTransform(),
    timers: { later: (f, ms) => window.setTimeout(f, ms), cancel: (id) => window.clearTimeout(id) },
  });
  private get tx(): number { return this.viewport.tx; }
  private get ty(): number { return this.viewport.ty; }
  private get scale(): number { return this.viewport.scale; }
  /** While the ⋮ menu is open, and just after: map taps belong to the menu. */
  private menuOpen = false;
  private menuHiddenAt = 0;
  /** The rectangle of a selection box being dragged (made when the view opens). */
  private selectBox: SelectBoxView | null = null;
  private files = new ObsidianFiles(this.app.vault);
  /** What links, pictures and attachments need of the vault: the files, the set of them, links (core/platform.ts), here Obsidian's. */
  private readonly vaultPlatform: VaultPlatform = { files: this.files, vault: obsidianVault(this.app), links: obsidianLinks(this.app, () => this.leaf) };
  /** The open file's document, undo and saving, shared by every view of the file (src/store/mapstore.ts). */
  private store: MapStore | null = null;
  /** The line at the top of a conflict copy, which is never saved (FS16). */
  private copyBar: HTMLElement | null = null;
  private measureCtx = document.createElement('canvas').getContext('2d')!;
  private toolbar: Toolbar | null = null;
  private pasteTool: PasteTool | null = null;
  private attachTool: AttachTool | null = null;
  /** The pictures notes show: the vault's files (vault/pictures.ts). */
  private pictures = new VaultPictures(this.vaultPlatform, () => this.file?.path ?? '');
  /** Plays a note's video or audio over its card (mapview/playerlayer.ts). */
  private players = new PlayerLayer(this.contentEl, (t) => this.pictures.url(t));
  /** A note box opened as a sheet from the bottom of the view (phones, mapview/notepage.ts). */
  private notePage = this.makeNotePage();
  /** Where the view was when a card of a Sprint box opened its note's page: the view goes back there when the page closes (M5). */
  private sprintReturn: Pan | null = null;
  /** Bottom offset clearing Obsidian mobile's nav bar (about 100px, no CSS variable). */
  private readonly liftBottom = Platform.isMobile ? '100px' : '16px';
  private readonly host = new ViewHost({
    filePath: () => this.file?.path ?? null,
    newSprint: (pin, here) => this.askSprint(pin, here),
    cancelReveal: () => this.cancelReveal(),
    render: () => this.render(),
    plainNote: (text, width, id) => this.plainNote(text, width, id),
    notice: (message) => { new Notice(message); },
    edit: (id) => {
      if (this.objects.edit(id)) return;
      const box = this.boxes.find((b) => b.id === id);
      if (!box) return;
      if (Platform.isMobile && box.noteLines) this.openNotePage(id); // a phone reads a note on its page first
      else this.editing.start(box);
    },
    insertInEditor: (id, text) => this.editing.insert(id, text),
    lineInEditor: (id, index, taken, make) => {
      const ed = this.editing.editorFor(id);
      return ed ? { lid: ed.lineId(index, taken, make ?? randomId), text: ed.text } : null;
    },
  });

  /** What this file needs of the vault for links: the other Forma files, the search of the Ctrl+K box (vault/linkfiles.ts). */
  private readonly linkFiles = new LinkFiles(this.vaultPlatform, () => this.file?.path ?? '', () => this.host.doc?.sheets[0].rootTopic ?? null, (c) => this.host.clipboard.claimLine(c));
  /** Following and drawing links (space/links.ts); it asks this view for the map's size, the moving and the Obsidian glue. */
  private readonly links = new Links({
    files: this.linkFiles,
    filePath: () => this.file?.path ?? '',
    root: () => this.host.doc?.sheets[0].rootTopic ?? null,
    boxes: () => this.boxes,
    world: () => this.world,
    // The part of the view a followed link brings its note into: not what the note page covers.
    viewSize: () => ({ w: this.contentEl.clientWidth, h: Math.max(1, this.contentEl.clientHeight - (this.notePage.size === 'half' ? this.notePage.cover : 0)) }),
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
    revealLocal: (root, id) => this.objects.reveal(root, id),
    openInVault: (link, newTab) => this.openInVault(link, newTab),
    openExternal: (href) => { window.open(href, '_blank'); },
    openFile: (path, id, newTab) => this.openForma(path, id, newTab),
    notice: (message) => { new Notice(message); },
    now: () => Date.now(),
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
    mobile: () => Platform.isMobile,
    typeInPage: (id) => this.typeInNotePage(id),
    boxes: () => this.boxes,
    layout: (root) => this.mapLayout(root),
    plainNote: (text, width, id) => this.plainNote(text, width, id),
    render: () => this.render(),
    updateChrome: () => this.updateChrome(),
    revealSoon: (reason) => this.revealSoon(reason),
    cancelReveal: () => this.cancelReveal(),
    keyboardOpen: () => !!this.toolbar?.keyboardOpen,
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    ownFile: () => this.file?.path ?? null,
    links: this.linkFiles,
    pastePictures: (files) => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    pictures: this.pictures,
    lineMenu: (id, index, at) => this.showEditorLineMenu(id, index, at),
    otherLineIds: (id) => this.otherLineIds(id),
  });

  private readonly localBoards = new LocalBoards(this.host, {
    container: this.contentEl, pictures: this.pictures,
    show: (src, alt) => this.viewer.open(src, alt),
    desktop: !Platform.isMobile,
    corner: id => { const b = this.boxes.find(x => x.id === id); return b ? { x: b.x, y: b.y } : null; },
    pin: (id, x, y) => this.pinCorner(id, x, y),
    world: (x, y) => { const r = this.svg.getBoundingClientRect(); return this.viewport.toWorld({ x: x - r.left, y: y - r.top }); },
    sides: () => {
      const root = this.host.doc?.sheets[0].rootTopic;
      if (!root) return null;
      const kids = layoutTree(root, this.measuring.title, this.measuring.note).filter(b => b.depth === 1 && !b.floating);
      return kids.length ? kids.filter(b => b.side === 1).length : null;
    },
    act: (id, back) => this.localAction(id, back),
    note: id => {
      this.host.finishEditing?.(true);
      this.cancelReveal();
      this.host.selected = id;
      this.run({ do: 'note', key: 'note', id });
    },
    redraw: () => { this.render(); this.contentEl.focus({ preventScroll: true }); },
    editor: editor => this.editing.lend(editor),
    openLink: (href, newTab) => this.links.open(href, newTab),
    ownFile: () => this.file?.path ?? null,
    links: this.linkFiles,
    pastePictures: files => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
    // A board card let go on a Sprint box is pinned there (Sprint module M4).
    sprint: (id, x, y, drop) => this.sprintBoxes.pinCard(id, x, y, drop),
    openCard: id => this.openBoardCard(id),
    cardMenu: ids => cardMenu(this.host.doc!.sheets[0].rootTopic, ids, this.sprintsForMenu()),
  });

  /** The Sprint boxes of the master map (docs/design/sprint-module.md). */
  private readonly sprintBoxes = new SprintBoxes(this.host, {
    container: this.contentEl, desktop: !Platform.isMobile, colours: BRANCH_COLOURS,
    master: () => isMasterMap(this.file?.path),
    redraw: () => { this.render(); this.contentEl.focus({ preventScroll: true }); },
    end: id => this.askEndSprint(id),
    openMap: id => { this.showTopic(id); },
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
    copy: text => { void navigator.clipboard.writeText(text).then(() => new Notice('Forma: copied.'), () => new Notice('Forma: could not copy.')); },
    boxMenu: b => topicMenu(this.host.doc!.sheets[0].rootTopic, this.boxes, this.host.selectedIds, b, this.sprintsForMenu(), true),
  });

  /** A picture shown full screen (a free picture opened, ui/pictureview.ts). */
  private readonly viewer = new PictureViewer(this.contentEl);

  /** The free pictures on the space (space/objects/files.ts, docs/design/free-attachments.md). */
  private readonly freeFiles = new FreeFiles({
    host: this.host,
    pictures: this.pictures,
    scale: () => this.scale,
    mobile: () => Platform.isMobile,
    redraw: () => this.render(),
    learned: (target, size) => { if (this.pictures.learn(target, size)) this.drawSoon(); },
    show: (src, alt) => this.viewer.open(src, alt),
    play: (card) => this.players.open(card),
    openFile: (target) => this.openInVault(target, true),
    notice: (message) => { new Notice(message); },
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
   * never which kind a Node is; so do the view's right-click menu, its clipboard keys and its arrow keys (N7). The view
   * still keeps the boards and Sprint boxes above for their own commands (Turn into Kanban, Show Sprint, End Sprint).
   */
  private readonly objects = new SpaceObjects([
    this.localBoards,
    this.sprintBoxes,
    this.freeFiles,
    new NoteBoxes({
      drawNote,
      content: (b) => this.notes.draw(b),
      editing: () => this.editing.preview?.id,
      selectedIds: () => this.host.selectedIds,
      hovered: () => this.gestures.hoverId,
      gripShown: (b) => this.gestures.gripShown(b),
      mobile: () => Platform.isMobile,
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
    mobile: () => Platform.isMobile,
    boxes: () => this.boxes,
    viewRect: () => this.svg.getBoundingClientRect(),
    viewHeight: () => this.contentEl.clientHeight,
    capture: (pointerId) => {
      this.contentEl.focus({ preventScroll: true });
      this.contentEl.setPointerCapture(pointerId);
    },
    cursor: (css) => { this.svg.style.cursor = css; },
    render: () => this.render(),
    updateChrome: () => this.updateChrome(),
    revealSoon: () => this.revealSoon('navigate'),
    targets: {
      typing: typingIn,
      textBox: (t) => t instanceof HTMLTextAreaElement,
      inObject: (t, ctrl) => this.objects.ownsPress(t, ctrl) || backlinkBadgeUnder(t) !== null,
      object: (t) => this.objects.tapAt(t),
      link: linkUnder,
      play: playUnder,
    },
    menuBusy: () => this.menuOpen || Date.now() - this.menuHiddenAt < 400,
    showMenu: (e) => this.showDesktopMenu(e),
    toggleFold: () => this.toggleFoldSelected(),
    openLink: (href, newTab, from) => this.links.open(href, newTab, from),
    play: (card) => this.players.open(card),
    notePage: this.notePage,
    openNotePage: (id) => this.openNotePage(id),
    picture: { is: (id) => this.freeFiles.has(id), open: (id) => this.freeFiles.open(id) },
    editing: this.editing,
    selectBox: () => this.selectBox,
    lift: this.nodeDrag,
    width: this.widthDrag,
  });

  /** [stores]: the plugin's one store per map file, so two tabs (or a pop-out window) of a file share one document. */
  constructor(leaf: WorkspaceLeaf, private readonly stores: MapStores) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.file?.basename ?? 'Forma';
  }

  canAcceptExtension(ext: string): boolean {
    return MAP_EXTENSIONS.includes(ext);
  }

  async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.empty();
    el.addClass('xmind-trial');
    el.style.position = 'relative';
    el.style.overflow = 'hidden';
    el.style.touchAction = 'none'; // we handle pan / pinch ourselves
    el.style.padding = '0';
    this.svg = this.contentEl.ownerDocument.createElementNS(SVG_NS, 'svg');
    this.svg.style.width = '100%';
    this.svg.style.height = '100%';
    this.svg.style.display = 'block';
    // Dragging over the map never selects its text: a selection there turns a later Ctrl+drag into the browser's
    // own drag and drop, which cancels the press (seen with the box selection).
    this.svg.style.userSelect = 'none';
    this.svg.style.webkitUserSelect = 'none';
    this.world = this.contentEl.ownerDocument.createElementNS(SVG_NS, 'g');
    this.svg.appendChild(this.world);
    el.appendChild(this.svg);

    // The pointers on the map (space/gestures.ts).
    this.registerDomEvent(el, 'pointerdown', (e) => this.gestures.down(e));
    this.registerDomEvent(el, 'pointermove', (e) => this.gestures.move(e));
    this.registerDomEvent(el, 'pointerup', (e) => this.gestures.up(e));
    this.registerDomEvent(el, 'pointercancel', (e) => this.gestures.up(e, true));
    this.registerDomEvent(el, 'wheel', (e) => this.gestures.wheel(e), { passive: false });
    this.registerDomEvent(el, 'contextmenu', (e) => this.gestures.contextMenu(e));
    this.registerDomEvent(el, 'click', (e) => {
      const badge = backlinkBadgeUnder(e.target);
      if (badge?.dataset.id) { e.stopPropagation(); this.showBacklinks(badge.dataset.id); }
    });
    this.registerDomEvent(el, 'pointerleave', (e) => this.gestures.pointerLeave(e.buttons !== 0));
    // Obsidian mobile's side panels must not hear the touches on the map.
    this.registerDomEvent(el, 'touchstart', (e) => this.gestures.keepTouch(e), { passive: false });
    this.registerDomEvent(el, 'touchmove', (e) => this.gestures.keepTouch(e), { passive: false });

    // Back to this tab, or the app back in front: the file may have synced in meanwhile (an Android phone may send no
    // change event for it), so the map's store looks at the disk (docs/design/file-sync.md FS8).
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => { if (leaf === this.leaf) this.store?.check(); }));
    const doc = this.containerEl.ownerDocument; // the view's own window (a pop-out has its own document)
    this.registerDomEvent(doc, 'visibilitychange', () => { if (doc.visibilityState === 'visible') this.store?.check(); });

    // Keyboard: the view takes focus when the map is touched or clicked.
    el.tabIndex = 0;
    el.style.outline = 'none';
    this.registerDomEvent(el, 'keydown', (e) => this.onKey(e));
    this.selectBox = new SelectBoxView(el);
    this.buildModules();
    // Obsidian's keymap takes Ctrl/Cmd+Enter before any page listener and
    // stops it; a view Scope is offered it first (checked on the tablet).
    this.scope = new Scope(this.app.scope);
    // Copy / cut / paste / duplicate topics. While a title is being typed
    // the text box keeps the normal text clipboard (return true = not ours).
    const topicKeys: [string, () => void][] = [
      ['C', () => this.host.send({ do: 'copy' })],
      ['X', () => this.host.send({ do: 'cut' })],
      ['V', () => this.host.send({ do: 'paste' })],
      ['D', () => this.host.duplicateSelected()],
      // Xmind's select-all and zoom keys; Obsidian would otherwise zoom the whole app.
      ['A', () => { this.host.selectedIds = this.boxes.map((b) => b.id); this.render(); }],
      ['=', () => this.zoomCentre(zoomInLevel(this.scale))],
      ['-', () => this.zoomCentre(zoomOutLevel(this.scale))],
      ['0', () => this.zoomCentre(1)],
    ];
    for (const [key, run] of topicKeys) {
      this.scope.register(['Mod'], key, () => {
        if (this.host.finishEditing || !this.host.doc || typingIn(this.contentEl.ownerDocument.activeElement)) return true;
        // An object that stays out (a Sprint box: one box per Sprint) is not copied, cut, duplicated or pasted into: the
        // rest of the selection is.
        const kept = this.objects.leaveOut(this.host.selectedIds);
        if (['C', 'X', 'D', 'V'].includes(key) && kept.length < this.host.selectedIds.length) {
          this.host.selectedIds = kept;
          if (key !== 'V' && kept.length === 0) { this.render(); return false; }
        }
        run();
        return false;
      });
    }
    for (const mods of [['Mod'], ['Ctrl']] as Modifier[][]) {
      this.scope.register(mods, 'Enter', (e: KeyboardEvent) => this.editing.enterKey(e));
    }
    // Tab / Shift+Tab while a box is open indent its text. Another plugin's Tab hotkey (Notebook Navigator's search
    // bar) would otherwise take the key; the view scope is offered it first, like Ctrl+Enter above.
    for (const mods of [[], ['Shift']] as Modifier[][]) {
      this.scope.register(mods, 'Tab', (e: KeyboardEvent) => this.editing.tabKey(e, mods.includes('Shift')));
    }
    // The note editor's own keys (pm/commands.ts): Obsidian's keymap would otherwise give some of them to its own
    // commands first. The editor runs a key once, whichever of the two hears it first.
    const editorKeys: [Modifier[], string][] = [
      [['Mod'], 'B'], [['Mod'], 'I'], [['Mod'], 'U'], [['Mod'], 'K'], [['Mod'], 'Z'], [['Mod'], 'Y'], [['Mod', 'Shift'], 'Z'],
      [['Mod'], '/'], [['Mod'], '.'], [['Mod', 'Alt'], 'H'], [['Mod', 'Alt'], '1'], [['Mod', 'Alt'], '2'], [['Mod', 'Alt'], '3'],
    ];
    for (const [mods, key] of editorKeys) {
      this.scope.register(mods, key, (e: KeyboardEvent) => this.editing.editorKey(e));
    }
    this.registerDomEvent(el, 'mouseover', (e: MouseEvent) => this.links.hover(e));
    // The map moves by tx / ty only; never let the browser scroll this view.
    this.registerDomEvent(el, 'scroll', () => {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    });

    // The view often has no size yet when the file loads, so fit() skips.
    // Fit only on first usable size. Keyboard and pane changes keep the same world transform.
    const ro = new ResizeObserver(() => {
      this.viewW = this.contentEl.clientWidth;
      this.viewH = this.contentEl.clientHeight;
      this.setNoteView(); // notes the new size brings into view show, whatever happens next
      if (this.host.finishEditing) {
        if (!this.notePage.isTyping) this.revealSoon('keyboard'); // typing in the page: the map is under it, nothing to show
        return;
      }
      if (this.host.doc && !this.viewport.fitted) { this.render(); this.links.settle(); }
    });
    ro.observe(this.contentEl);
    this.register(() => ro.disconnect());
    this.register(() => this.cancelReveal());
    this.register(() => this.notes.destroy());
    this.register(() => this.players.close());
    // A theme or font change changes how big notes are drawn.
    const ws = (this.app as { workspace?: { on?: (name: 'css-change', f: () => void) => EventRef } }).workspace;
    if (ws?.on) this.registerEvent(ws.on('css-change', () => { this.notes.reset(); this.measuredBecause('css-change', () => this.render()); }));
    // Pictures: drawn again when a file comes, goes or is renamed (or Obsidian's link index catches up), and when a
    // picture with no stored size has loaded and its size is known.
    this.notes.setPictures(this.pictures, (target, size) => { if (this.pictures.learn(target, size)) this.drawSoon(); });
    this.notes.onBuilt = (note) => this.links.mark(note);
    this.register(() => window.clearTimeout(this.drawFrame));
    // Only a picture going or moving can change what a note shows; a file coming or the link index catching up, a picture it missed.
    // Who links here changes when another Forma file is saved, renamed or removed, or the link index catches up.
    this.register(this.vaultPlatform.vault.watch((event, f) => {
      if (event === 'delete' || event === 'rename') { if (f && fileKind(f.name) === 'image') this.drawSoon(); }
      else if (event !== 'modify' && this.pictures.missing.size > 0) this.drawSoon();
      if (event === 'index' || (f && MAP_EXTENSIONS.includes(f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase()))) this.refreshBacklinks();
    }));
    this.register(() => window.clearTimeout(this.othersTimer));
  }

  private drawFrame = 0;
  /** Draws the map again in a moment (a burst of picture events makes one redraw). */
  private drawSoon(): void {
    if (this.drawFrame) return;
    this.drawFrame = window.setTimeout(() => { this.drawFrame = 0; if (this.host.doc) this.render(); }, 50);
  }

  /** What the map modules use of the app (core/platform.ts), here made from Obsidian's own pieces. */
  private platformSlice: MapPlatform | null = null;
  private mapPlatform(): MapPlatform {
    if (this.platformSlice) return this.platformSlice;
    return this.platformSlice = {
      notice: (message, ms) => { new Notice(message, ms); },
      icon: setIcon,
      isPhone: Platform.isMobile,
      // Plain-page dialogs in this view's own document (pop-out windows have their own), not Obsidian's Modal.
      dialogs: plainDialogs(this.contentEl.ownerDocument),
    };
  }

  /** The bars, the paste tool and the commands this view runs itself. */
  private buildModules(): void {
    const view = this;
    const host: MapHost = {
      view: this.host,
      platform: this.mapPlatform(),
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
      isSprintBox: (id) => view.sprintBoxes.has(id),
      isCropping: (id) => view.freeFiles.isCropping(id),
      get canShowSprint() { return view.canShowSprint; },
      liftBottom: this.liftBottom,
      layout: () => this.mapLayout(this.host.doc!.sheets[0].rootTopic),
      pasteFiles: () => this.attachTool?.pasteFromClipboard() ?? Promise.resolve(false),
    };
    this.register(() => this.host.bus.clear());
    this.host.bus.on('command', (c) => this.run(c));
    this.pasteTool = new PasteTool(host);
    const attachTarget = attachHost(this.vaultPlatform);
    this.attachTool = new AttachTool(host, {
      state: () => (!this.file ? 'none' : this.file.extension === 'xmind' ? 'xmind' : 'ok'),
      save: async (name, bytes) => {
        const saved = await saveAttachment({ host: attachTarget, files: this.files }, name, bytes, this.file!.path);
        this.pictures.remember(saved.path);
        return saved;
      },
      askLarge: (files) => askLargeFiles(this.mapPlatform().dialogs, files),
    });
    this.toolbar = new Toolbar(host, (f) => this.register(f), () => {
      if (this.editing.input) this.revealSoon('keyboard');
    });
  }

  /** A file is open on a desktop: the commands that plan (New Sprint) can run. A phone only captures and views. */
  get hasFile(): boolean { return !Platform.isMobile && !!this.host.doc; }

  private localAction = (id: string, toggle: boolean): void => {
    this.host.finishEditing?.(true);
    this.cancelReveal();
    this.gestures.forgetTap();
    if (toggle && this.boxes.some(b => b.id === id && b.noteLines)) return this.noteToBoard(id);
    if (!this.boxes.some(b => b.id === id && !b.noteLines)) return;
    // Reference material is no board. Closing one that is open stays possible.
    const root = this.host.doc?.sheets[0].rootTopic;
    if (toggle && !this.boxes.some(b => b.id === id && b.panel) && (!root || !canBeBoard(root, findTopic(root, id)))) return;
    const before = this.boxes.find((b) => b.id === id);
    if (toggle) this.localBoards.toggle(id, this.boxes);
    this.host.selected = id;
    this.render();
    if (!toggle && before) this.pinCorner(id, before.x, before.y);
    this.contentEl.focus({ preventScroll: true });
  };

  /**
   * Turn into Kanban on a Note Box (Kanban 6b): one note becomes one board, as one undo step. The board's top-left
   * corner is where the note's was: the new position is written in the same step, so a reopened file agrees.
   */
  private noteToBoard(id: string): void {
    const doc = this.host.doc;
    const before = this.boxes.find((b) => b.id === id);
    if (!doc || !before || !canTurnIntoBoard(doc.sheets[0].rootTopic, id)) return;
    const corner = { x: before.x, y: before.y };
    const sheet = doc.sheets[0];
    this.host.change(() => {
      if (!turnIntoBoard(sheet, id).length) return null;
      this.keepCorner(sheet, id, corner);
      return id;
    });
    this.pins.drop(id);
    this.host.selected = id;
    this.render();
    this.contentEl.focus({ preventScroll: true });
  }

  /**
   * Split by line on a board that came from a note (Kanban 6c): one undo step, the text unchanged, and the board's
   * top-left corner stays where it is seen (it gets taller or shorter with the number of cards).
   */
  private splitLines(id: string, on: boolean): void {
    const doc = this.host.doc;
    const before = this.boxes.find((b) => b.id === id && b.panel);
    if (!doc || !before) return;
    const corner = { x: before.x, y: before.y };
    const sheet = doc.sheets[0];
    this.host.finishEditing?.(true);
    this.host.change(() => {
      if (!splitBoard(sheet, id, on).length) return null;
      this.keepCorner(sheet, id, corner);
      return id;
    }, false, false, false);
    this.pins.drop(id);
    this.host.selected = id;
    this.render();
    this.contentEl.focus({ preventScroll: true });
  }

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

  private mapLayout(root: RawTopic, measureNote?: MeasureNote): Box[] {
    return this.drawing.layout(root, measureNote);
  }

  private run(c: Command): void {
    switch (c.do) {
      case 'toggle-kanban': this.localAction(c.id, true); break;
      case 'sprint-show': this.showSprint(c.id, c.here); break;
      case 'file': this.runFileAction(c.key, c.id); break;
      case 'sprint-end': this.askEndSprint(c.id); break;
      case 'board-open': this.showTopic(c.id); break;
      case 'split-lines': this.splitLines(c.id, c.on); break;
      case 'link-back': this.links.goBack(); break;
      case 'backlinks': this.showBacklinks(c.id); break;
      case 'add-child': this.addChildTopic(); break;
      case 'add-sibling': this.addSiblingTopic(false); break;
      case 'add-from-editor': this.editing.handOver(() => (c.child ? this.addChildTopic() : this.addSiblingTopic(false))); break;
      case 'fold': this.toggleFoldSelected(); break;
      case 'reset-width': this.resetWidthSelected(); break;
      case 'move-to': this.moveTo(); break;
      case 'more': this.showMoreMenu(c.event); break;
      case 'note': {
        const a = NOTE_ACTIONS.find((x) => x.key === c.key);
        if (!a || !this.host.doc) break;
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
    if (ids.length === 0) { new Notice('Select a node or note to move'); return; }
    const items = branchList(root, ids);
    void pickBranch(this.mapPlatform().dialogs, this.file?.path ?? '', items, (item) => {
      if (!this.host.doc) return;
      const r = this.host.doc.sheets[0].rootTopic;
      const before = JSON.stringify(this.host.doc.sheets);
      this.host.change(() => moveToBranch(r, ids, item.id));
      if (JSON.stringify(this.host.doc.sheets) === before) return; // nothing moved (already there)
      this.host.selectedIds = ids.filter((x) => findTopic(r, x));
      this.render();
      new Notice(`Moved to ${item.path}`);
    }, 'Move to… (type a branch)');
  }

  // ------------------------------------------------------ quick capture (src/obsidian/capture.ts)

  /** Every branch of this map, for the capture panel's # list. */
  /** The branches of this map for quick capture, or null while it has not loaded (then the file is read). */
  branchItems(): BranchItem[] | null {
    return this.host.doc ? branchList(this.host.doc.sheets[0].rootTopic, []) : null;
  }

  /**
   * Quick capture into this open map: [text] becomes the last child of [branchId] (Inbox when null), as one undo
   * step. What is selected and on screen stays (Open on the notice shows the new topic). Returns the capture and
   * the branch's path, or null when nothing was typed or the map has not loaded.
   */
  captureHere(text: string, branchId: string | null): { capture: MapCapture; path: string } | null {
    if (!this.host.doc) return null;
    // A title being edited is saved first, so the redraw does not drop it.
    this.host.finishEditing?.(true);
    const root = this.host.doc.sheets[0].rootTopic;
    let r: MapCapture | null = null;
    this.host.change(() => { r = capture(root, text, branchId); return r ? (r as MapCapture).id : null; }, false, true);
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

  /** Selects topic [id] and brings it on screen (the capture notice's Open). */
  showTopic(id: string): boolean {
    if (!this.host.doc || !findTopic(this.host.doc.sheets[0].rootTopic, id)) return false;
    if (this.objects.reveal(this.host.doc.sheets[0].rootTopic, id)) this.render();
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
    const m = new Menu();
    if (editor.linkable(index)) { // judged by the note as typed so far, not by what was last saved
      m.addItem((i) => i.setTitle('Copy link to line').setIcon('link').onClick(() => this.host.send({ do: 'copy-line-link', id, index })));
      m.addSeparator();
    }
    const doc = editor.dom.ownerDocument;
    const run = (cmd: 'cut' | 'copy'): void => { editor.view.focus(); doc.execCommand(cmd); };
    m.addItem((i) => i.setTitle('Cut').setIcon('scissors').onClick(() => run('cut')));
    m.addItem((i) => i.setTitle('Copy').setIcon('copy').onClick(() => run('copy')));
    m.addItem((i) => i.setTitle('Paste').setIcon('clipboard-paste').onClick(() => {
      editor.view.focus();
      void navigator.clipboard.readText().then((text) => { if (text !== '') editor.pasteContent(text, '', []); }).catch(() => undefined);
    }));
    m.showAtPosition(at);
  }

  // ------------------------------------------------------------ who links here (note/backlinks.ts)

  /** What is known of the other files and Obsidian notes that link to places of this file, as last read (obsidian/links.ts). */
  private others: Others | null = null;
  private othersTimer = 0;
  /** Closes the open "Linked from" list (it takes its own listeners off), null when none is open. */
  private listShut: (() => void) | null = null;

  /** Who links to each note box and Node of this file: its own links, the other Forma files' and the notes' as last read. */
  private backlinkMap(): Map<string, Backlink[]> {
    const root = this.host.doc?.sheets[0].rootTopic;
    if (!root) return new Map();
    const o = this.others;
    return backlinksFor(root, this.file?.path ?? '', refsIn(root), {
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
      const at = this.file?.path;
      if (!at) return;
      void this.linkFiles.backlinkSources().then((o) => {
        if (this.file?.path !== at) return; // another file was opened while it read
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
      if (Platform.isMobile && this.boxes.some((x) => x.id === b.from && x.noteLines)) this.openNotePage(b.from);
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
    if (Platform.isMobile) {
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
    const m = new Menu();
    drawMenu(m, entries, this.host.send);
    m.showAtPosition(at);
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
    return { rect: r, typing: !!input, below: input ? 64 : cover };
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

  /** The Sprints open in this file for the menus' Add to Sprint, or null when this file is not the master map. */
  private sprintsForMenu(): Sprint[] | null {
    const doc = this.host.doc;
    return doc && isMasterMap(this.file?.path) ? openSprints(doc.sheets[0]) : null;
  }

  /**
   * The New Sprint window (command, and the menu when there is no Sprint yet). Sprints live in the master map. The new
   * Sprint's box goes where the right-click was with [here] (New Sprint here…), else beside the other boxes; the view
   * then moves to it.
   */
  askSprint(pin: boolean, here = false): void {
    const doc = this.host.doc;
    if (!doc) return;
    if (!isMasterMap(this.file?.path)) {
      new Notice(masterMapPath() === ''
        ? 'Forma: pick your Master map in the settings first. Sprints live there.'
        : `Forma: Sprints live in your Master map (${masterMapPath()}). Open it to make one.`);
      return;
    }
    const week = weekOf(today());
    // The Nodes selected now, not when Create is pressed: the map stays alive behind the window.
    const pinIds = pin ? [...this.host.selectedIds] : [];
    // Where the box goes is decided now too: the right-click spot, or beside the boxes as the map is now.
    // A phone draws no box (yet): the Sprint is made without one, and Show Sprint on a desktop puts it in.
    const at = Platform.isMobile ? undefined : here && this.gestures.floatingPoint ? { ...this.gestures.floatingPoint } : this.newBoxCorner();
    openSprintDialog(this.mapPlatform().dialogs, {
      start: week.start, end: week.end, namePlaceholder: nextSprintName(doc.sheets[0]),
      onSubmit: (input) => {
        if (this.host.doc !== doc) return 'The file changed. Close this window and try again.';
        const r = this.host.createSprint(input, pinIds, today(), at);
        if ('sprint' in r) {
          if (!here && at) this.showSprint(r.sprint.id);
          return null;
        }
        return r.error === 'dates' ? 'The end day is before the start day, or a day is not a real date.'
          : 'A Sprint is running and the next one is made already.';
      },
    });
  }

  /** Is there a Sprint box to show: the master map, a Sprint that runs. A phone shows it too (a list, M5). */
  get canShowSprint(): boolean {
    const doc = this.host.doc;
    return !!doc && isMasterMap(this.file?.path) && openSprints(doc.sheets[0]).length > 0;
  }

  /**
   * Show Sprint: the view moves to the box of Sprint [id] (the one that runs when left out) and selects it. A Sprint with
   * no box gets one first, as one undo step: where the right-click was with [here], else beside the other boxes.
   */
  showSprint(id?: string, here = false): void {
    const doc = this.host.doc;
    if (!doc || !isMasterMap(this.file?.path)) return;
    const sheet = doc.sheets[0];
    const sprint = id ?? openSprints(sheet)[0]?.id;
    if (!sprint) return;
    this.host.finishEditing?.(true);
    const box = boxOfSprint(sheet, sprint);
    if (Platform.isMobile) {
      // A phone: the view goes to the box, zoomed so the list is as wide as the screen. A Sprint with no box gets one (one undo step).
      if (!box && !this.host.addSprintBox(sprint, this.newBoxCorner())) return;
      this.goToSprintBox(sprint);
      return;
    }
    if (box) {
      this.host.selected = box.id;
      this.render();
    } else {
      const at = here && this.gestures.floatingPoint ? { ...this.gestures.floatingPoint } : this.newBoxCorner();
      if (!this.host.addSprintBox(sprint, at)) return;
    }
    if (!here) this.revealSoon('navigate');
  }

  /** The phone's Show Sprint: nothing selected, the view jumps to box of Sprint [id] with its width filling the screen (docs/design/sprint-module.md, M5). */
  private goToSprintBox(id: string): void {
    const doc = this.host.doc;
    const node = doc ? boxOfSprint(doc.sheets[0], id) : null;
    if (!node) return;
    this.sprintReturn = null;
    this.notePage.close();
    this.cancelReveal();
    this.gestures.blankTapAt = null;
    this.host.selectedIds = [];
    this.render();
    const b = this.boxes.find((x) => x.id === node.id);
    const W = this.contentEl.clientWidth;
    if (!b || W <= 0) return;
    this.viewport.jumpTo(phonePan(b, W));
    this.render();
  }

  /**
   * Where a new Sprint box goes when no spot was picked: to the right of the rightmost box, level with its top; with no
   * box yet, to the right of everything on the map, level with the central Node's top.
   */
  private newBoxCorner(): { x: number; y: number } {
    const boxes = this.boxes.filter((b) => this.sprintBoxes.has(b.id));
    const gap = 40;
    if (boxes.length) {
      const last = boxes.reduce((a, b) => (b.x + b.w > a.x + a.w ? b : a));
      return { x: last.x + last.w + gap, y: last.y };
    }
    const root = this.boxes.find((b) => b.depth === 0 && !b.floating);
    const right = this.boxes.length ? Math.max(...this.boxes.map((b) => b.x + b.w)) : 0;
    return { x: right + 2 * gap, y: root?.y ?? 0 };
  }

  /** The End Sprint window: what was done, and where each card that is not done goes (src/sprint/end.ts). */
  private askEndSprint(id: string): void {
    const doc = this.host.doc;
    const plan = doc ? endPlan(doc.sheets[0], id, today()) : null;
    if (!plan) return;
    openEndSprintDialog(this.mapPlatform().dialogs, {
      plan,
      onSubmit: (input) => {
        if (this.host.doc !== doc) return 'The file changed. Close this window and try again.';
        const r = this.host.endSprint(id, input);
        if ('ended' in r) return null;
        return r.error === 'next' ? 'The next Sprint could not be made.' : 'This Sprint is not the one that runs.';
      },
    });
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
      entries = topicMenu(root, this.boxes, this.host.selectedIds, box, this.sprintsForMenu(), false, line === null ? null : copyLineLinkItem(root, box.id, line), this.linkedItem(box.id));
    } else {
      this.host.selected = null;
      this.gestures.floatingPoint = this.viewport.toWorld(p);
      this.render();
      const sheet = this.host.doc.sheets[0];
      entries = blankMenu(isMasterMap(this.file?.path) && !Platform.isMobile
        ? { canNew: openSprints(sheet).length < MAX_OPEN, without: sprintsWithoutBox(sheet) } : null);
    }
    this.showMenu(entries, { x: e.clientX + 2, y: e.clientY + 2 });
  }

  /** A free picture's own menu items: Open in Obsidian, Reset size. */
  private runFileAction(key: 'open' | 'reset-size' | 'to-note' | 'take-out' | 'crop', id: string): void {
    if (key === 'crop') { this.freeFiles.startCrop(id); return; }
    if (key === 'reset-size') { void this.freeFiles.resetSize(id); return; }
    if (key === 'to-note') { this.notePictures.putIntoNote(id); return; }
    if (key === 'take-out') { this.host.finishEditing?.(true); this.notePictures.takeOut(id); return; }
    const target = this.freeFiles.targetOf(id);
    const path = target ? this.pictures.path(target) : null;
    if (!target || !path) { new Notice('Forma: the file is not in the vault.'); return; }
    // A picture or PDF opens as a file; any other (a document, a video Obsidian cannot play) as Obsidian's own link does.
    if (isCard(target)) this.openInVault(target, true);
    else this.vaultPlatform.links.open({ path }, true);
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

  /** The phone's ⋮ menu, under the button that opened it. */
  private showMoreMenu(e: MouseEvent): void {
    const id = this.host.selected;
    const t = id && this.host.doc ? findTopic(this.host.doc.sheets[0].rootTopic, id) : null;
    if (!t) return;
    const m = new Menu();
    const root = this.host.doc!.sheets[0].rootTopic;
    // A free picture (not a picture child of a Node, which stays a Node) has its own list (no status, priority or Move to); Crop is only here, as a phone has no edge bars to drag.
    const entries = this.freeFiles.floats(t.id)
      ? pictureMoreMenu(this.host.multiMode, t.id, {
        crop: this.freeFiles.canCrop(t.id),
        resizable: this.freeFiles.resizable(t.id),
        intoNote: goesInNote(t, detachedOf(root).includes(t)),
      })
      : null;
    if (entries) drawMenu(m, entries, this.host.send);
    else drawMenu(m, moreMenu(root, t, this.host.multiMode, this.boxes.find((b) => b.id === t.id), this.linkedItem(t.id)), this.host.send);
    this.menuOpen = true;
    m.onHide(() => { this.menuOpen = false; this.menuHiddenAt = Date.now(); });
    m.showAtMouseEvent(e);
  }

  /** Shows, hides, places and enables the bars for the current state. */
  private updateChrome(): void {
    this.toolbar?.update();
  }

  /** Paste on empty space as one note per block (gaps of 2+ blank lines): the plugin's "Paste as separate notes" command (main.ts). */
  async pasteSeparateNotes(): Promise<void> {
    await this.pasteTool?.pasteSeparateNotes();
  }

  private toggleFoldSelected(): void {
    const ids = this.host.selectedIds;
    // A box drawn as an object, or a Node drawn inside one (a board's card: shown by its board), does not fold.
    if (ids.length === 0 || this.boxes.some(b => b.panel && ids.includes(b.id)) || ids.some(id => this.objects.owners([id])[0] !== id)) return;
    const id = this.host.selected!;
    // Several selected: all fold if the active one would fold, else all unfold.
    this.host.change(() => {
      const root = this.host.doc!.sheets[0].rootTopic;
      const folding = findTopic(root, id)?.branch !== 'folded';
      for (const x of ids) {
        const t = findTopic(root, x);
        if (t && (t.branch === 'folded') !== folding) toggleFold(root, x);
      }
      return id;
    });
  }

  async onLoadFile(file: TFile): Promise<void> {
    this.cancelReveal();
    this.sprintReturn = null;
    this.gestures.reset();
    this.viewer.close();
    this.letGo();
    try {
      this.objects.reset();
      this.pins.clear();
      const store = await this.stores.open(file.path);
      // Another file was shown while this one was read: this one is not wanted any more.
      if (this.file !== file) { this.stores.release(store, this.host); return; }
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
      this.contentEl.setText(`Cannot open ${file.name}: ${(e as Error).message}`);
      return;
    }
    this.viewport.unfit();
    this.others = null;
    this.closeBacklinks();
    this.links.opened();
    this.measuredBecause('open', () => this.render());
    this.links.settle();
    this.refreshBacklinks();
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

  async onUnloadFile(): Promise<void> {
    // Text still being typed is saved with the file, whichever editor holds it.
    this.host.finishEditing?.(true);
    this.cancelReveal();
    this.players.close();
    this.sprintReturn = null;
    this.notePage.close();
    this.viewer.close();
    // The store saves on by itself: nobody waits for it here (a closing pop-out window must not, FS14).
    this.letGo();
    this.gestures.reset();
    this.objects.reset();
    this.pins.clear();
    this.links.closed();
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
    pins: this.pins,
    editing: () => this.editing,
    page: this.contentEl.ownerDocument,
    world: () => this.world,
    viewRect: () => this.svg.getBoundingClientRect(),
    mobile: () => Platform.isMobile,
    objects: this.objects,
    pinned: () => this.widthDrag.pinned,
    lookAgain: () => this.pictures.missing.clear(),
    showView: () => this.setNoteView(),
    drawn: () => {
      this.links.redrawn(this.world);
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
    if (!Platform.isMobile) return;
    this.notePage.open(id);
    this.notePage.showLine(index);
  }

  /** The Nodes, notes and panels as drawn now. */
  private get boxes(): Box[] { return this.drawing.boxes; }

  private render(): void {
    if (!this.host.doc) return;
    this.drawing.draw();
  }

  /** The host of the note page (mapview/notepage.ts): what it asks of the view. */
  private makeNotePage(): NotePage {
    const note = (id: string): Box | undefined => this.boxes.find((b) => b.id === id && b.noteLines);
    const editing = (): Editing => this.editing;
    return new NotePage({
      contentEl: this.contentEl,
      pictures: this.pictures,
      filePath: () => this.file?.path ?? null,
      text: (id) => (this.host.doc ? note(id)?.noteText ?? null : null),
      title: (id) => (note(id)?.title ?? '').split('\n')[0].trim(),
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
      ownFile: () => this.file?.path ?? null,
      // A screenshot pasted while typing: saved as an attachment, its line goes in at the caret.
      pastePictures: (files) => this.attachTool?.pastedLines(files) ?? Promise.resolve([]),
      notice: (message) => { new Notice(message); },
      get hardwareKeyboard() { return editing().hardware; },
      set hardwareKeyboard(on: boolean) { if (on) editing().hardwareKey(); else editing().softKey(); },
      // Typing in the page (P2): Obsidian's keys (Enter, Tab, Ctrl+B ...) go to its editor, and whatever needs the
      // map first (undo, another file, a closing view) ends it as any edit (space/editing.ts).
      typing: (id, editor, end) => {
        this.editing.pageTyping(editor && end ? { id, editor, end } : null);
        if (editor) this.render(); // no width handle on the note while it is typed in
        else this.updateChrome(); // the redraw comes with the text (typed)
      },
      typed: (id, text, initial, save) => {
        const box = note(id);
        this.editing.typed(id, text, initial, save, box ? { x: box.x, y: box.y } : null);
      },
      layoutChanged: () => {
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
    if (this.viewW === 0 || this.viewH === 0) {
      this.viewW = this.contentEl.clientWidth;
      this.viewH = this.contentEl.clientHeight;
    }
    if (this.viewW === 0 || this.viewH === 0) return; // not laid out yet: nothing is hidden
    this.notes.setView(this.viewport.visible({ w: this.viewW, h: this.viewH }));
  }

  /** Draws the map where the viewport says it is. The viewport calls this after a move; a redraw ends with it. */
  private applyTransform(): void {
    this.world.setAttribute('transform', `translate(${this.tx},${this.ty}) scale(${this.scale})`);
    this.setNoteView();
    this.editing.place(); // the title editor stays over its topic
    this.players.follow(); // a playing video stays over its card
    this.host.bus.emit('moved'); // the paste chip follows its note
    this.updateChrome(); // the menu follows the selected topic
  }

  private resetWidthSelected(): void {
    const id = this.host.selected;
    if (id && this.host.doc) this.host.change(() => resetWidth(this.host.doc!.sheets[0].rootTopic, id));
  }

  private zoomCentre(newScale: number): void {
    this.cancelReveal();
    this.viewport.zoomAt({ x: this.contentEl.clientWidth / 2, y: this.contentEl.clientHeight / 2 }, newScale);
    this.render();
  }

  /** Obsidian opens [link] (a note or file of the vault, relative to this map). */
  private openInVault(link: string, newTab: boolean): void {
    this.vaultPlatform.links.follow(link, this.file?.path ?? '', newTab);
  }

  /** Opens the Forma file [path] and shows its note [id] (in a new tab, or in this one). */
  private openForma(path: string, id: string, newTab: boolean): void {
    if (!this.vaultPlatform.vault.get(path)) return;
    this.host.finishEditing?.(true);
    this.vaultPlatform.links.open({ path, anchor: id }, newTab);
  }

  /** Obsidian asks where in the file to look when it opens it from a link; the links (space/links.ts) show that note. */
  setEphemeralState(state: unknown): void {
    super.setEphemeralState?.(state);
    this.links.askFor((state as { subpath?: unknown } | null)?.subpath);
  }

  // ------------------------------------------------------------ editing
  // Starting and ending an edit, and the new note of a double tap: src/space/editing.ts.

  private addChildTopic(): void {
    const id = this.host.selected;
    if (id && !this.freeFiles.has(id)) this.host.change(() => addChild(this.host.doc!.sheets[0].rootTopic, id), true);
  }

  private addSiblingTopic(before: boolean): void {
    const id = this.host.selected;
    if (id && !this.freeFiles.floats(id)) this.host.change(() => addSibling(this.host.doc!.sheets[0].rootTopic, id, before), true);
  }

  /** Keys follow Xmind Android's table (the XMind research notes (not published)). */
  private onKey(e: KeyboardEvent): void {
    if (!this.host.doc || typingIn(e.target)) return;
    if (e.code && e.key !== 'Enter' && e.key !== 'Backspace') this.editing.hardwareKey();
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    const root = this.host.doc.sheets[0].rootTopic;
    let run: (() => void) | null = null;
    // Asked once: what the key does to a Node drawn inside an object (Delete and Backspace always delete).
    const objectKey = this.host.selected && !['Delete', 'Backspace'].includes(k) ? this.objects.keyOn(this.host.selected, k) : undefined;
    if (ctrl && k.toLowerCase() === 'z') run = e.shiftKey ? () => this.host.redo() : () => this.host.undo();
    else if (ctrl && k.toLowerCase() === 'y') run = () => this.host.redo();
    else if (ctrl && k === '/') run = () => this.toggleFoldSelected();
    // Xmind: Ctrl+A selects every topic; Ctrl+= / - / 0 zoom about the view's centre.
    else if (ctrl && k.toLowerCase() === 'a') run = () => { this.host.selectedIds = this.boxes.map((b) => b.id); this.render(); };
    else if (ctrl && (k === '=' || k === '+')) run = () => this.zoomCentre(zoomInLevel(this.scale));
    else if (ctrl && k === '-') run = () => this.zoomCentre(zoomOutLevel(this.scale));
    else if (ctrl && k === '0') run = () => this.zoomCentre(1);
    else if (ctrl) return;
    else if (e.altKey && k === 'ArrowLeft') run = () => this.links.goBack();
    else if (k === 'Escape' && [this.gestures.escape(), this.objects.cancelDrag()].includes(true)) run = () => {}; // both: a Node lifted over a board ends in each
    else if (k === 'Escape') {
      if (this.host.selected) run = () => { this.host.selected = null; this.host.multiMode = false; this.render(); };
    } else if (!this.host.selected) {
      // Like the Flutter app: an arrow with nothing selected picks the root.
      if (k.startsWith('Arrow')) run = () => { this.host.selected = root.id; this.render(); this.revealSoon('navigate'); };
    } else if (objectKey !== undefined) {
      // A Node drawn inside an object (a board's card) takes the object's keys: map structure keys mean nothing there.
      const does = objectKey;
      if (does === 'pass') return;
      run = does === 'edit' ? () => this.host.send({ do: 'edit' }) : () => {};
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
      run = e.shiftKey
        ? () => { this.host.selectedIds = this.objects.owners(extend(root, this.host.selectedIds, dir, (id) => this.boxes.find((b) => b.id === id)?.side ?? 1)); this.render(); this.revealSoon('navigate'); }
        : () => { this.host.selectedIds = this.objects.owners([navigate(root, this.host.selected!, dir, (id) => this.boxes.find((b) => b.id === id)?.side ?? 1)]); this.render(); this.revealSoon('navigate'); };
    }
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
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
  return t instanceof Element && t.closest('.fn-editor, .fn-linkbox') !== null;
}
