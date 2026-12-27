// The space objects (space/objects/): boards, Sprint boxes, free pictures and files, note boxes. A new kind is made here and
// added to the registry below; the drawing, the pointers, the menus, the keys and the commands ask the registry. Part of the
// map screen (src/mapscreen.ts).
import { LocalBoards } from '../mapview/localboards';
import { Gantts } from '../mapview/gantts';
import { SprintBoxes } from '../mapview/sprintboxes';
import { DaywheelBoxes } from '../mapview/daywheelbox';
import type { CardEditorEffects } from '../space/cardeditor';
import { type RawTopic, type RawSheet, findTopic } from '../xmind';
import { type Box, centreFor, layoutTree, NOTE } from '../layout';
import { keptProgress, lineStatuses } from '../note';
import { wikiHref } from '../note/wikilink';
import type { Status } from '../board/model';
import { toggle } from '../selection';
import { cardMenu, ganttRowMenu, topicMenu } from '../mapview/menus';
import { BRANCH_COLOURS } from '../core/colours';
import { SpaceObjects } from '../space/objects/registry';
import { NoteBoxes } from '../space/objects/notes';
import { FreeFiles } from '../space/objects/files';
import { NotePictures } from '../mapview/notepictures';
import { PictureViewer } from '../ui/pictureview';
import { PdfView } from '../ui/pdfview';
import { SheetView } from '../ui/sheetview';
import { sheetCopy, sheetCopyWords } from '../attach/sheetcopy';
import { copyNoteText } from '../viewclipboard';
import { bottomBarRoom } from '../mapview/notepage';
import { PdfPageMemory } from '../attach/pdfmemory';
import { SheetMemory } from '../attach/sheetmemory';
import type { SheetSurface } from '../space/objects/sheetspots';
import type { PdfSurface } from '../space/objects/pdfspots';
import { drawNote } from '../mapview/notebox';
import { NOT_SHARED } from '../viewonly';
import { isMasterMap } from '../sprint/master';
import { phonePan } from '../sprint/phonelist';
import type { ScreenParts } from './parts';
import type { MenuEntry } from '../viewhost';

/** Every kind of space object of this map, made and registered in one place. */
export class ScreenObjects {
  constructor(private readonly s: Pick<ScreenParts, 'screenPictures' | 'backlinks' | 'bars' | 'boxes' | 'cancelReveal' | 'contentEl' | 'dialogs' | 'doorJoin' | 'doorSheets' | 'doorWrites' | 'drawSoon' | 'drawing' | 'editing' | 'filing' | 'frames' | 'gestures' | 'host' | 'kept' | 'linkFiles' | 'links' | 'mapLayout' | 'mapSpace' | 'measuring' | 'menus' | 'noteFiles' | 'notePages' | 'notes' | 'openInVault' | 'outside' | 'pictures' | 'pins' | 'places' | 'plainNote' | 'playCard' | 'render' | 'revealSoon' | 'scale' | 'shell' | 'svg' | 'vaultPlatform' | 'viewport' | 'viewSize' | 'pdfBar' | 'where' | 'world'>) {}

  /** What a card editor needs, shared by the in-place boards and the Sprint boxes (space/cardeditor.ts). */
  private readonly cardEditing: CardEditorEffects = {
    container: this.s.contentEl, pictures: this.s.pictures,
    editor: editor => this.s.editing.lend(editor),
    openLink: (href, newTab, from, under) => this.s.links.open(href, newTab, from, under),
    ownFile: () => this.s.shell.file()?.path ?? null,
    links: this.s.linkFiles,
    pastePictures: (files, from) => this.s.bars.attachTool?.pastedLines(files, from) ?? Promise.resolve([]),
    otherTags: () => this.s.filing.otherTags(),
    notice: (m) => this.s.shell.platform.notice(m),
    above: this.s.shell.platform.isPhone,
  };

  readonly localBoards = new LocalBoards(this.s.host, {
    ...this.cardEditing,
    pictures: this.s.pictures,
    outsideSprints: () => this.s.outside.open,
    pickedElsewhere: id => this.gantts.pickedInView(id),
    show: (src, alt, crop) => this.viewer.open(src, alt, crop),
    desktop: !this.s.shell.platform.isPhone,
    corner: id => this.cornerOf(id),
    pin: (id, x, y) => this.pinCorner(id, x, y),
    onDrawing: at => this.s.svg.contains(at),
    world: (x, y) => { const r = this.s.svg.getBoundingClientRect(); return this.s.viewport.toWorld({ x: x - r.left, y: y - r.top }); },
    sides: () => this.sides(),
    drawn: () => this.s.boxes,
    cancelReveal: () => this.s.cancelReveal(),
    forgetTap: () => this.s.gestures.forgetTap(),
    keepCorner: (sheet, id, corner) => this.keepCorner(sheet, id, corner),
    unpin: (id) => this.s.pins.drop(id),
    boardMenu: (id, x, y, own, head) => this.panelMenu(id, x, y, own, head),
    redraw: () => { this.s.render(); this.s.contentEl.focus({ preventScroll: true }); },
    // A board card let go on a Sprint box is pinned there (Sprint module M4), on a column of the time levels it gets that time (planner B3).
    sprint: (id, x, y, drop) => [this.sprintBoxes.pinCard(id, x, y, drop), this.daywheelBoxes.timeCard(id, x, y, drop)].includes(true),
    openCard: (id, frame, view) => this.s.menus.ofBoardCard(id, frame, view),
    cardMenu: (ids, view) => cardMenu(this.s.host.doc!.sheets[0].rootTopic, ids, this.sprintBoxes.forMenu(), true, null, view),
    // Add view: the new box goes beside its branch, clear of everything as it is seen now (the pins shift a map on screen).
    everywhere: root => { const boxes = this.s.mapLayout(root); this.s.pins.apply(boxes, this.s.host.doc?.sheets); return boxes; },
    showAll: () => { if (this.s.where.id !== null) this.s.where.go(null); },
    revealSoon: () => this.s.revealSoon('navigate'),
    phoneShow: id => {
      this.leave();
      this.s.host.selectedIds = [];
      this.s.render();
      const b = this.s.boxes.find((x) => x.id === id), width = this.s.mapSpace().w;
      if (!b || width <= 0) return;
      this.s.viewport.jumpTo(phonePan(b, width));
      this.s.render();
    },
    kept: () => this.s.notes.keptLook(),
    keptWrong: () => this.s.drawSoon(),
    // A door on a board lists its file's tasks; a change to one is written to that file (LV4e part 2).
    doors: () => this.s.doorJoin,
    writes: () => this.s.doorWrites,
    openIn: (path, id) => this.s.links.open(wikiHref(`${path}#^${id}`)),
    notice: (message) => { this.s.shell.platform.notice(message); },
  });

  /** The Nodes shown as a Gantt (docs/design/planner-levels.md section 7). */
  readonly gantts = new Gantts(this.s.host, {
    container: this.s.contentEl,
    desktop: !this.s.shell.platform.isPhone,
    drawn: () => this.s.boxes,
    scale: () => this.s.scale,
    sides: () => this.sides(),
    settle: () => { this.s.cancelReveal(); this.s.gestures.forgetTap(); },
    redraw: () => { this.s.render(); this.s.contentEl.focus({ preventScroll: true }); },
    corner: id => this.cornerOf(id),
    pin: (id, x, y) => this.pinCorner(id, x, y),
    onDrawing: at => this.s.svg.contains(at),
    boxMenu: id => this.localBoards.viewMenu(id),
    ownMenu: (id, x, y) => this.panelMenu(id, x, y, this.localBoards.viewMenu(id)),
    elsewhere: id => this.sprintBoxes.drawsInside(id) || this.localBoards.drawsInside(id),
    onBoard: id => this.localBoards.drawsInside(id),
    menu: e => this.s.menus.onMap(e),
    rowMenu: (ids, view) => ganttRowMenu(this.s.host.doc!.sheets[0].rootTopic, ids, this.sprintBoxes.forMenu(), ids.length === 1 ? this.s.backlinks.menuItem(ids[0]) : null, view),
    openCard: (id, frame, view) => this.s.menus.ofBoardCard(id, frame, view),
    doors: () => this.s.doorJoin,
    openIn: (path, id) => this.s.links.open(wikiHref(`${path}#^${id}`)),
  });

  /** The Sprint boxes of the master map (docs/design/sprint-module.md). */
  readonly sprintBoxes = new SprintBoxes(this.s.host, {
    ...this.cardEditing, desktop: !this.s.shell.platform.isPhone, colours: BRANCH_COLOURS,
    master: () => this.master(),
    outsideSprints: () => this.s.outside.open,
    redraw: () => { this.s.render(); this.s.contentEl.focus({ preventScroll: true }); },
    render: () => this.s.render(),
    dialogs: () => this.s.dialogs,
    notice: message => { this.s.shell.platform.notice(message); },
    drawn: () => this.s.boxes,
    typing: () => this.s.drawing.typing,
    here: () => this.s.gestures.floatingPoint,
    revealSoon: () => this.s.revealSoon('navigate'),
    leave: () => this.leave(),
    viewWidth: () => this.s.mapSpace().w,
    jumpTo: pan => this.s.viewport.jumpTo(pan),
    openMap: id => { this.s.places.show(id); },
    doors: this.s.host.viewOnly && !this.s.shell.staged ? null : this.s.doorSheets,
    writes: this.s.doorWrites,
    openIn: (path, id) => this.s.links.open(wikiHref(`${path}#^${id}`)),
    tagBox: (root, ids, toggle) => this.s.filing.tagBox(root, ids, toggle),
    whenPick: (root, ids, apply) => this.s.filing.whenBox(root, ids, apply),
    // A phone tapped a card of a Sprint box: a note opens as a page (it is selected and brought up above the sheet), else the Node is selected.
    openCard: id => {
      if (this.s.host.multiMode) {
        // In the multi-select mode a tap on a card picks it, as a tap on a Node does.
        this.s.host.selectedIds = toggle(this.s.host.selectedIds, id, true);
        this.s.render();
      } else if (this.s.boxes.some(b => b.id === id && b.noteLines)) this.s.notePages.openFromSprint(id);
      else { this.s.host.finishEditing?.(true); this.s.host.selected = id; this.s.render(); }
    },
    copy: text => { void navigator.clipboard.writeText(text).then(() => this.s.shell.platform.notice('Forma: copied.'), () => this.s.shell.platform.notice('Forma: could not copy.')); },
    openMenu: (entries, x, y) => this.s.menus.show(entries, { x, y }),
    boxMenu: b => topicMenu(this.s.host.doc!.sheets[0].rootTopic, this.s.boxes, this.s.host.selectedIds, b, this.sprintBoxes.forMenu(), true),
    kept: () => this.s.notes.keptLook(),
    keptWrong: () => this.s.drawSoon(),
  });

  /** The Daywheel boxes of the master map (docs/design/planner-levels.md, B1). */
  readonly daywheelBoxes = new DaywheelBoxes(this.s.host, {
    container: this.s.contentEl,
    desktop: !this.s.shell.platform.isPhone,
    master: () => this.master(),
    notShared: this.s.host.viewOnly && !this.s.shell.staged,
    make: this.s.shell.daywheel,
    onFront: (f) => this.s.shell.onFront(f),
    here: () => this.s.gestures.floatingPoint,
    redraw: () => { this.s.render(); this.s.contentEl.focus({ preventScroll: true }); },
    revealTyped: () => this.s.revealSoon('keyboard'),
    barChanged: () => this.s.bars.update(),
    // The cards of the time levels are the Sprint boxes' (the joined read of the files behind doors, and the way back to them).
    colours: BRANCH_COLOURS,
    read: () => { const sheet = this.sprintBoxes.readNow(); return sheet ? { sheet, version: this.s.host.revision, notes: this.sprintBoxes.doorNotes } : null; },
    setStatus: (ids, status) => this.sprintBoxes.setStatus(ids, status),
    setTimes: (times) => this.sprintBoxes.setTimes(times),
    whenPick: (root, ids, apply, first) => this.s.filing.whenBox(root, ids, apply, first),
    homeOf: id => this.sprintBoxes.homeOf(id) ?? this.s.shell.file()?.path ?? '',
    open: id => { if (this.sprintBoxes.behindDoor(id)) this.sprintBoxes.openIn(id); else this.s.places.show(id); },
    openLink: (href, from) => this.s.links.open(href, false, from),
    sprints: () => this.sprintBoxes.forMenu(),
    menu: (items, at) => this.s.shell.menu(items, at),
    viewMenu: id => this.localBoards.viewMenu(id),
    viewDots: (id, x, y) => this.panelMenu(id, x, y, this.registry.moreMenu(id, false)),
    kept: this.s.kept,
  });

  /** Are the Sprint and Daywheel boxes of the file drawn: is it the master map? (A look-only screen shows a copy, under whatever name.) */
  private master(): boolean { return this.s.shell.staged ? this.s.shell.staged.master : this.s.host.viewOnly || isMasterMap(this.s.shell.file()?.path); }

  /** A phone's view goes to a box: the note page closes, nothing waits to be brought on screen, the last blank tap is forgotten. */
  private leave(): void {
    this.s.notePages.leave();
    this.s.cancelReveal();
    this.s.gestures.blankTapAt = null;
  }

  /** A picture shown full screen (a free picture opened, ui/pictureview.ts). */
  readonly viewer = new PictureViewer(this.s.contentEl);

  /** A PDF's pages read full screen (ui/pdfview.ts). */
  readonly pdfView = new PdfView(this.s.contentEl, {
    phone: () => this.s.shell.platform.isPhone,
    icon: (el, name) => this.s.shell.platform.icon(el, name),
    room: () => bottomBarRoom(this.s.contentEl),
  });

  /** A sheet of an Excel or CSV file full screen (ui/sheetview.ts). */
  readonly sheetView = new SheetView(this.s.contentEl, {
    phone: () => this.s.shell.platform.isPhone,
    icon: (el, name) => this.s.shell.platform.icon(el, name),
    room: () => bottomBarRoom(this.s.contentEl),
    copy: (table) => {
      const copy = sheetCopy(table), say = (words: string): void => { this.s.shell.platform.notice(words); };
      if (!copy) { say('Forma: this sheet is empty.'); return; }
      void copyNoteText(copy.written).then((done) => say(done ? sheetCopyWords(copy) : 'Forma: could not copy.'));
    },
  });

  /** What the pages of PDFs need of the screen: the free files', and the ones written in texts (screen/pdfnotes.ts). */
  pdfSurface(): PdfSurface {
    const s = this.s;
    return {
      service: s.shell.pdfs ?? null,
      file: (target) => {
        const path = s.pictures.path(target), f = path === null ? null : s.vaultPlatform.vault.get(path);
        return f && { path: f.path, stamp: `${f.mtime}`, bytes: f.size };
      },
      memory: new PdfPageMemory(s.kept),
      mapPath: () => s.shell.file()?.path ?? '',
      visible: () => { const size = s.viewSize(); return size && s.viewport.visible(size); },
      density: () => s.scale * (s.contentEl.ownerDocument.defaultView?.devicePixelRatio ?? 1),
      redraw: () => s.drawSoon(),
      changed: () => s.pdfBar.update(),
      later: (ms, f) => { const t = window.setTimeout(f, ms); return () => window.clearTimeout(t); },
    };
  }

  /** What the sheets of Excel and CSV files need of the screen. */
  private sheetSurface(): SheetSurface {
    const s = this.s;
    return {
      supported: !!s.shell.sheets,
      phone: () => s.shell.platform.isPhone,
      file: (target) => this.pdfSurface().file(target),
      read: (path) => s.vaultPlatform.files.readBytes(path),
      memory: new SheetMemory(s.kept),
      mapPath: () => s.shell.file()?.path ?? '',
      redraw: () => s.drawSoon(),
      menu: (items, at) => s.shell.menu(items, at),
    };
  }

  /** The free pictures on the space (space/objects/files.ts, docs/design/free-attachments.md). */
  readonly freeFiles = new FreeFiles({
    host: this.s.host,
    pictures: this.s.pictures,
    scale: () => this.s.scale,
    mobile: () => this.s.shell.platform.isPhone,
    redraw: () => this.s.render(),
    learned: (target, size) => { this.s.pictures.learn(target, size); this.s.drawSoon(); },
    frames: this.s.frames,
    books: this.s.shell.books ?? null,
    // (A phone's full screen has Crop, Copy and Reset size under a picture.)
    show: (src, alt, crop, id) => { if (!this.s.shell.platform.isPhone || !this.s.screenPictures.openOnPhone(id)) this.viewer.open(src, alt, crop); },
    play: (card) => { this.s.playCard(card); },
    read: (reading) => this.pdfView.open(reading),
    readSheet: (reading) => this.sheetView.open(reading),
    openFile: (target) => this.s.openInVault(target, true),
    vaultPath: (target) => this.s.pictures.path(target),
    openPath: (path) => { if (this.s.host.viewOnly) this.s.shell.platform.notice(NOT_SHARED); else this.s.vaultPlatform.links.open({ path }, true); },
    out: this.s.shell.platform.out ?? null,
    putIntoNote: (id) => this.notePictures.putIntoNote(id),
    takeOut: (id) => this.notePictures.takeOut(id),
    notice: (message) => { this.s.shell.platform.notice(message); },
    now: () => Date.now(),
    pdf: this.pdfSurface(),
    sheet: this.sheetSurface(),
  });

  /** Pictures going into a note box and out of it (mapview/notepictures.ts, F2). */
  readonly notePictures = new NotePictures({
    host: this.s.host,
    viewport: this.s.viewport,
    boxes: () => this.s.boxes,
    world: () => this.s.world,
    viewRect: () => this.s.svg.getBoundingClientRect(),
    scale: () => this.s.scale,
    lineSpans: (text, width, from) => this.s.notes.lineSpans(text, width, from),
    plain: (text, width, id) => this.s.plainNote(text, width, id),
    contentEl: this.s.contentEl,
    draggingPicture: () => this.s.editing.draggingPicture,
    takePictureOut: () => this.s.editing.takePictureOut(),
  });

  /**
   * Every kind of space object, registered once (space/objects/): the drawing, the pointers and the Node drag ask these,
   * never which kind a Node is; so do the right-click menu, the clipboard keys and the arrow keys (N7), the commands and
   * the phone's ⋮ menu (S5). The screen still asks the Sprint boxes for New Sprint and Show Sprint (the app's commands).
   */
  readonly registry = new SpaceObjects([
    this.localBoards,
    this.gantts,
    this.sprintBoxes,
    this.daywheelBoxes,
    this.freeFiles,
    new NoteBoxes({
      drawNote,
      content: (b) => this.s.notes.draw(b),
      contentKey: (b) => this.s.notes.drawKey(b),
      editing: () => this.s.editing.preview?.id,
      selectedIds: () => this.s.host.selectedIds,
      hovered: () => this.s.gestures.hoverId,
      gripShown: (b) => this.s.gestures.gripShown(b),
      mobile: () => this.s.shell.platform.isPhone,
      scale: () => this.s.scale,
      pageTyping: () => this.s.notePages.page.isTyping,
      progress: (id) => this.noteProgress(id),
      marks: (b) => this.noteMarks(b),
      docTap: (id, act) => this.docTap(id, act),
    }, this.notePictures.surface),
  ]);

  /** The top-left corner of box [id] on the map now. */
  private cornerOf(id: string): { x: number; y: number } | null {
    const b = this.s.boxes.find((x) => x.id === id);
    return b ? { x: b.x, y: b.y } : null;
  }

  /** How many of the root's branches go on the right, laid out without any board or Gantt. */
  private sides(): number | null {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    if (!root) return null;
    const kids = this.s.measuring.together(() => layoutTree(root, this.s.measuring.titles(root), this.s.measuring.note, undefined, this.s.measuring.tags)).filter(b => b.depth === 1 && !b.floating);
    return kids.length ? kids.filter(b => b.side === 1).length : null;
  }

  /** The menu of the ⋯ button of board or Gantt [id], at [x], [y]: [own] (a box beside its branch), else its Node's right-click menu. */
  private panelMenu(id: string, x: number, y: number, own: MenuEntry[] | null = null, head: MenuEntry[] = []): void {
    const doc = this.s.host.doc, box = this.s.boxes.find((b) => b.id === id);
    if (!doc || !box) return;
    this.s.host.finishEditing?.(true);
    this.s.host.selected = id;
    this.s.render();
    this.s.menus.show([...head, ...(own ?? topicMenu(doc.sheets[0].rootTopic, this.s.boxes, [id], box, this.sprintBoxes.forMenu(), false, null, this.s.backlinks.menuItem(id), null, this.s.where.id, this.daywheelBoxes.canView))], { x, y });
  }

  /**
   * The status mark by each card line of a note that was a board (Kanban 6c), where the lines are drawn now. Only a note
   * that kept its lines has any (note/linemarks.ts); a note that was never a board costs one field check.
   */
  private noteMarks(b: Box): { y: number; h: number; status: Status }[] {
    const floating = (this.s.host.doc?.sheets[0].rootTopic.children?.detached ?? []) as RawTopic[];
    const t = floating.find((x) => x.id === b.id);
    const status = t ? lineStatuses(t) : null;
    if (!status || b.noteText === undefined || (b.doc && b.doc.state !== 'open')) return [];
    const spans = this.s.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX), b.doc?.file);
    return spans.flatMap((s) => (status.has(s.line) && s.y + s.h <= (b.doc?.textH ?? Infinity) ? [{ y: s.y, h: s.h, status: status.get(s.line)! }] : []));
  }

  /** A tap on the page mark or the bottom row of note box [id], which shows an .md. */
  private docTap(id: string, act: 'open' | 'more' | 'less' | 'choose' | 'props'): void {
    if (act === 'open' || act === 'choose' || act === 'props') { this.s.host.send({ do: 'doc', act, id }); return; }
    this.s.host.finishEditing?.(true);
    this.s.noteFiles.showAll(id, act === 'more');
    this.s.host.selected = id;
    this.s.render();
    // Its end was on screen: the box, small again, may be far above.
    if (act === 'less') this.s.revealSoon('navigate');
  }

  /** The Progress a note that was a board keeps (Kanban 6b), shown on a phone too. */
  private noteProgress(id: string): { done: number; total: number } | null {
    // Note boxes float, so only the top of the file is searched: this runs for every note on every redraw.
    const floating = (this.s.host.doc?.sheets[0].rootTopic.children?.detached ?? []) as RawTopic[];
    const t = floating.find((x) => x.id === id);
    return t ? keptProgress(t) : null;
  }

  /**
   * A floating object that changed shape keeps its top-left corner where it is seen now, [corner]: its saved centre
   * moves instead, so the screen shift that held a board's corner (pinCorner) can go.
   */
  keepCorner(sheet: RawSheet, id: string, corner: { x: number; y: number }): void {
    const t = findTopic(sheet.rootTopic, id);
    const b = this.s.mapLayout(sheet.rootTopic).find((x) => x.id === id);
    if (!t?.position || !b) return;
    t.position = centreFor(b, corner);
    this.s.pins.drop(id); // (before the draw that ends the edit: a free frame grows round what that draw shows)
  }

  /**
   * A board that gets taller or shorter (a lane folded, a card opened) keeps its top-left corner, like a note box.
   * The map it sits in is shifted on screen by what the layout moved the board; the tree and the view stay as they are.
   */
  private pinCorner(id: string, x: number, y: number): void {
    if (this.s.pins.hold(this.s.boxes, id, x, y)) this.s.render();
  }
}
