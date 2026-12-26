// The right-click menu, the phone's ⋮ menu, a card's menu and the one of a line being typed in. What is in them is
// mapview/menus.ts; the app draws them (ScreenShell.menu). Part of the map screen (src/mapscreen.ts).
import { type RawTopic, findTopic } from '../xmind';
import { type Box, NOTE } from '../layout';
import { toggle } from '../selection';
import type { MenuEntry } from '../viewhost';
import { lookEntries } from '../viewonly';
import type { ContextItem } from '../mapview/host';
import { font } from '../space/font';
import { copyLineLinkItem, menuItems } from '../viewmenu';
import { BOUNDARY, COPY, CUT, OTHER_END, PASTE, copyPictureItem, lineLinkItem, arrowItems, colourItems } from '../menuitems';
import { barMore, blankMenu, boundaryMenu, cardMenu, connectorMenu, frameMenu, moreMenu, topicMenu, withBoxPitch, withConnect, withPitch } from '../mapview/menus';
import { type PictureRef, firstPicture, titlePictureAt } from '../attach/copyout';
import { pictureBoxOf } from '../attach/draw';
import { cropFromData } from '../attach/crop';
import type { MenuItem } from '../core/platform';
import { isMasterMap } from '../sprint/master';
import { isPage } from '../page';
import { makesFlowcharts } from '../note/diagram';
import { MAX_OPEN, openSprints } from '../sprint/model';
import { sprintsWithoutBox } from '../sprint/box';
import { openKeySheet } from '../ui/keysheetdialog';
import type { ScreenParts } from './parts';

/** [menu] with a PDF's own items (screen/pdfnotes.ts) over it. */
const withPdf = (pdf: MenuEntry[], menu: MenuEntry[]): MenuEntry[] => (pdf.length ? [...pdf, '-', ...menu] : menu);

/** The menus over the map: which one opens where, and whether one is open. */
export class ScreenMenus {
  constructor(private readonly s: Pick<ScreenParts, 'backlinks' | 'boundaries' | 'boxes' | 'connectors' | 'contentEl' | 'daywheelBoxes' | 'editing' | 'freeFiles' | 'freeFrames' | 'gestures' | 'host' | 'noteFiles' | 'notePages' | 'notes' | 'objects' | 'pageTurn' | 'pdfNotes' | 'pitch' | 'render' | 'sharing' | 'shell' | 'sprintBoxes' | 'viewport' | 'where'>) {}

  /** While the ⋮ menu is open, and just after: map taps belong to the menu. */
  isOpen = false;

  private hiddenAt = 0;

  /** A menu is open, or closed just now: a press on the map belongs to it. */
  get busy(): boolean { return this.isOpen || Date.now() - this.hiddenAt < 400; }

  /** Draws the menu [entries] at [at]; a picked item goes on the bus. */
  show(entries: MenuEntry[], at: { x: number; y: number }): void {
    const shown = this.shown(entries);
    if (!shown) return;
    this.s.shell.menu(menuItems(shown, this.s.host.send), at);
  }

  /** What of [entries] the screen offers: all of them, or on a look-only one those that only look (no menu when none does). */
  private shown(entries: MenuEntry[]): MenuEntry[] | null {
    if (!this.s.host.viewOnly) return entries;
    const look = lookEntries(entries);
    return look.length > 0 ? look : null;
  }

  /**
   * Desktop Xmind's right-click menu (mapview/menus.ts). A topic outside the selection
   * becomes the selection first. On empty space: Paste there.
   */
  onMap(e: MouseEvent): void {
    if (!this.s.host.doc) return;
    if (this.s.connectors.picking) { this.s.connectors.stop(); return; }
    const root = this.s.host.doc.sheets[0].rootTopic, was = [...this.s.host.selectedIds];
    const p = this.s.gestures.local(e);
    let box = this.s.gestures.hit(p);
    // An object's own menu first (a board's card or lane, a Sprint box or its card, a free picture). A captured pointer
    // reports the view as its target, so the objects look under the pointer.
    const own = this.s.objects.menuAt(box, e.clientX, e.clientY);
    let entries: MenuEntry[];
    // A connector, or a boundary's name or edge, where no Node is.
    const line = own || box ? null : this.s.connectors.at(this.s.viewport.toWorld(p), false);
    const bound = own || box || line !== null ? null : this.s.boundaries.at(this.s.viewport.toWorld(p), false);
    // The bracket of a summary: the menu of its Node.
    const sum = bound?.frame.sum?.id;
    if (sum !== undefined) box = this.s.boxes.find((b) => b.id === sum) ?? null;
    if (line !== null) {
      this.s.connectors.select(line, this.s.viewport.toWorld(p));
      entries = connectorMenu(this.s.connectors.count > 1 ? null : this.s.connectors.look());
    } else if (bound && sum === undefined) {
      const key = bound.frame.key, among = !!bound.frame.free && this.s.host.selectedIds.includes(key);
      if (!among) this.s.boundaries.select(key);
      const all = this.s.host.selectedIds;
      // (As below: a Sprint box selected with it is not copied or cut.)
      if (among) { this.s.host.selectedIds = this.s.objects.leaveOut(all); this.s.render(); }
      entries = bound.frame.free ? this.pitching(this.connecting(this.around(this.ofFrame(this.s.host.selectedIds.length === 1 ? key : null), all), all), all)
        : this.pitching(this.connecting(boundaryMenu(), [key]), [key]);
    } else if (own) {
      this.s.render();
      const all = box && was.includes(box.id) ? was : this.s.host.selectedIds;
      // (A card in a box that was selected: the menu is the card's.)
      entries = this.around(this.pitchingBox(own, all.length === 1 ? this.s.host.selectedIds : all), all);
      if (box && all.includes(box.id)) entries = this.connecting(entries, all); // (not on a card in it)
    } else if (box) {
      if (!this.s.host.selectedIds.includes(box.id)) this.s.host.selected = box.id;
      const all = this.s.host.selectedIds;
      // An object that stays out (a Sprint box) is not cut, copied, duplicated or moved by a Node's menu: it acts on the Nodes.
      this.s.host.selectedIds = this.s.objects.leaveOut(this.s.host.selectedIds);
      this.s.render();
      const line = box.noteLines ? this.lineAt(box, this.s.viewport.toWorld(p).y) : null;
      const target = this.pictureAt(box, e, p);
      const pdf = this.s.pdfNotes.items(box.id, { x: e.clientX, y: e.clientY });
      entries = this.pitching(this.connecting(this.around(withPdf(pdf, topicMenu(root, this.s.boxes, this.s.host.selectedIds, box, this.s.sprintBoxes.forMenu(), false, line === null ? null : copyLineLinkItem(root, box.id, line), this.s.backlinks.menuItem(box.id), target === null ? null : copyPictureItem(target, this.s.noteFiles.drawnFile(box.id)), this.s.where.id, this.s.daywheelBoxes.canView)), all), all), all);
    } else {
      this.s.host.selected = null;
      this.s.boundaries.select(null);
      this.s.connectors.select(null);
      this.s.gestures.floatingPoint = this.s.viewport.toWorld(p);
      this.s.render();
      const sheet = this.s.host.doc.sheets[0];
      entries = blankMenu(isMasterMap(this.s.shell.file()?.path) && !this.s.shell.platform.isPhone
        ? { canNew: openSprints(sheet).length < MAX_OPEN, without: sprintsWithoutBox(sheet), daywheel: this.s.daywheelBoxes.canAdd } : null, isPage(sheet.rootTopic), this.s.pageTurn.canTurnIntoPage ? 'page' : this.s.pageTurn.canTurnBack ? 'map' : null, this.s.where.id === null, this.s.sharing.can, makesFlowcharts(), this.s.pitch.can);
    }
    this.show(entries, { x: e.clientX + 2, y: e.clientY + 2 });
  }

  /** The menu of free frame [id] when it alone is selected (null: it is selected with others). */
  private ofFrame(id: string | null): MenuEntry[] {
    const free = this.s.freeFrames;
    return frameMenu(id === null ? null : { id, folded: free.folded(id), colour: free.tint(id), canFit: free.canFit(id) });
  }

  /**
   * Boxes that stay out of what a menu does to Nodes (a Sprint box, a Daywheel box, a view beside a branch) can be in a
   * boundary all the same: Boundary in [entries] goes round all of [ids], and is there when only boxes are selected.
   */
  private around(entries: MenuEntry[], ids: string[]): MenuEntry[] {
    if (!ids.some((id) => this.s.objects.staysOut(id)) || this.s.host.selectedIds.some((id) => !ids.includes(id))) return entries;
    const item: MenuEntry = { ...BOUNDARY, cmd: { do: 'boundary', act: 'make', ids } };
    // (The phone's menu has it under More.)
    const has = (es: MenuEntry[]): boolean => es.some((e) => e === BOUNDARY || (e !== '-' && 'sub' in e && has(e.sub)));
    const swap = (es: MenuEntry[]): MenuEntry[] => es.map((e) => (e === BOUNDARY ? item : e !== '-' && 'sub' in e ? { ...e, sub: swap(e.sub) } : e));
    return has(entries) ? swap(entries) : [...entries, '-', item];
  }

  /** Connect to… in [entries] when one thing is selected ([ids]), Connect when two are. */
  private connecting(entries: MenuEntry[], ids: readonly string[]): MenuEntry[] {
    const on = this.s.connectors.among(ids);
    return on ? withConnect(entries, on) : entries;
  }

  /** Pitch in [entries], for one Node with something under it or one boundary ([ids]). */
  private pitching(entries: MenuEntry[], ids: readonly string[]): MenuEntry[] {
    return ids.length === 1 && this.s.pitch.offers(ids[0]) ? withPitch(entries, ids[0]) : entries;
  }

  /** The same in the own menu of a box, when it alone is picked. */
  private pitchingBox(entries: MenuEntry[], ids: readonly string[]): MenuEntry[] {
    return ids.length === 1 && this.s.pitch.offersBox(ids[0]) ? withBoxPitch(entries, ids[0]) : entries;
  }

  /** The "Keys" window: every key and mouse action of a space. */
  keys(): void {
    openKeySheet(this.s.contentEl.ownerDocument, this.s.shell.ownKeys?.());
  }

  /** The top bar's More: the right-click menu of the selection without what the bar [shown] has, its corner at [x], [y]. */
  ofSelection(x: number, y: number, shown: readonly ContextItem[]): void {
    const doc = this.s.host.doc;
    if (!doc) return;
    const all = this.s.host.selectedIds;
    const show = (entries: MenuEntry[]): void => this.show(barMore(this.connecting(entries, all), shown), { x, y });
    // As the right-click does: an object that stays out (a Sprint box) is not cut, copied or moved by a Node's menu.
    // Only boxes selected (free frames among them go with them): the box's own menu, when it is one box.
    if (all.some((i) => this.s.objects.staysOut(i)) && all.every((i) => this.s.objects.staysOut(i) || this.s.freeFrames.is(i))) {
      const box = all.length === 1 ? this.s.boxes.find((b) => b.id === all[0]) : undefined;
      const own = !box ? [] : this.s.objects.moreMenu(box.id, false)
        ?? topicMenu(doc.sheets[0].rootTopic, this.s.boxes, all, box, this.s.sprintBoxes.forMenu(), true);
      show(this.around(this.pitchingBox(own, all), all));
      return;
    }
    this.s.host.selectedIds = this.s.objects.leaveOut(this.s.host.selectedIds);
    if (this.s.host.selectedIds.length !== all.length) this.s.render(); // (the box is not picked any more: show that)
    // The Node the menu is for: the main selection, else the first selected one that is drawn on the map.
    const id = this.s.host.selected && this.s.boxes.some((b) => b.id === this.s.host.selected) ? this.s.host.selected : this.s.host.selectedIds.find((i) => this.s.boxes.some((b) => b.id === i));
    const box = id ? this.s.boxes.find((b) => b.id === id) : undefined;
    // (Nothing but free frames: their own menu.)
    if (!box && this.s.host.selectedIds.some((i) => this.s.freeFrames.is(i))) { show(this.around(this.ofFrame(this.s.host.selectedIds.length === 1 ? this.s.host.selectedIds[0] : null), all)); return; }
    if (!id || !box) return;
    const root = doc.sheets[0].rootTopic;
    // A space object's own list (a free picture's), else the map's Node menu.
    const entries = this.around(this.s.objects.moreMenu(id, false)
      ?? topicMenu(root, this.s.boxes, this.s.host.selectedIds, box, this.s.sprintBoxes.forMenu(), false, null, this.s.backlinks.menuItem(id), null, this.s.where.id, this.s.daywheelBoxes.canView), all);
    show(this.pitching(entries, all));
  }

  /** The phone's Arrow and Colour of the selected connector, under the button that opened it. */
  ofConnector(what: 'arrows' | 'colours', e: MouseEvent): void {
    const look = this.s.connectors.look();
    if (look) this.openMore(what === 'arrows' ? arrowItems(look.arrows) : colourItems(look.colour, 'connector-colour'), e);
  }

  /** The phone's ⋮ menu, under the button that opened it. */
  more(e: MouseEvent): void {
    // (With free frames among several, the menu is the last other thing's.)
    const id = this.s.host.selectedIds.filter((x) => !this.s.freeFrames.is(x)).pop() ?? this.s.host.selected;
    const t = id && this.s.host.doc ? findTopic(this.s.host.doc.sheets[0].rootTopic, id) : null;
    if (!t) {
      // The ⋮ of a selected connector, or of a boundary round Nodes.
      const bound = this.s.boundaries.selected;
      if (this.s.connectors.selected) this.openMore([OTHER_END], e);
      else if (bound) {
        const rest = this.connecting([], [bound.key]);
        this.openMore(this.s.pitch.offers(bound.key) ? withBoxPitch(rest, bound.key) : rest, e);
      }
      return;
    }
    const root = this.s.host.doc!.sheets[0].rootTopic;
    // A space object's own list (a free picture's), else the map's.
    const pdf = this.s.host.multiMode || this.s.freeFiles.has(t.id) ? [] : this.s.pdfNotes.items(t.id);
    const entries = this.around(this.s.freeFrames.is(t.id) ? this.ofFrame(this.s.host.multiMode ? null : t.id) : withPdf(pdf, this.s.objects.moreMenu(t.id, this.s.host.multiMode) ?? moreMenu(root, t, this.s.host.multiMode, this.s.boxes.find((b) => b.id === t.id), this.s.backlinks.menuItem(t.id), this.s.host.multiMode ? null : this.firstPictureItem(t), this.s.where.id, this.s.host.selectedIds, this.s.daywheelBoxes.canView)), this.s.host.selectedIds);
    const ids = this.s.host.selectedIds;
    // (A box that stays out has its own list, so its Pitch goes first there, as in a right-click menu.)
    this.openMore(this.s.objects.staysOut(t.id) ? this.pitchingBox(this.connecting(entries, ids), ids) : this.pitching(this.connecting(entries, ids), ids), e);
  }

  private openMore(all: MenuEntry[], e: MouseEvent): void {
    const entries = this.shown(all);
    if (!entries || entries.length === 0) return;
    this.isOpen = true;
    this.s.shell.menu(menuItems(entries, this.s.host.send), e, () => { this.isOpen = false; this.hiddenAt = Date.now(); });
  }

  /**
   * A phone tapped the text of card [id] in the list of board [frame], or a row of Gantt [frame]: the card is selected, and its menu (status, priority, move, copy,
   * delete) opens under it. No Edit and no Sprint items: planning and typing in a card are for a desktop. [view]: the board is a
   * box beside the map (Open in map then).
   */
  ofBoardCard(id: string, frame: string, view: boolean): void {
    const doc = this.s.host.doc;
    // The note page covers the bottom of the view and keeps the selection until it is closed.
    if (!doc || this.s.notePages.page.isOpen) return;
    this.s.host.finishEditing?.(true);
    if (this.s.host.multiMode) {
      // In the multi-select mode a tap on a card picks it, as a tap on a Node does.
      this.s.host.selectedIds = toggle(this.s.host.selectedIds, id, true);
      this.s.render();
      return;
    }
    this.s.host.selected = id;
    this.s.render();
    // The redraw may have moved the list (the outline, a group that opened): the menu goes under the card where it is now.
    const row = this.s.contentEl.querySelector(`[data-local-board="${CSS.escape(frame)}"] [data-task="${CSS.escape(id)}"], [data-local-gantt="${CSS.escape(frame)}"] [data-gantt-row="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    if (row) this.show(cardMenu(doc.sheets[0].rootTopic, this.s.host.selectedIds, null, false, this.s.backlinks.menuItem(id), view ? frame : undefined), { x: row.left + 12, y: row.bottom });
  }

  /**
   * Right-click on a line while a note is typed in on the map: Copy link to line, and the system menu's Cut, Copy and Paste
   * (the editor's own right-click shows this in place of the system's, which has no link item).
   */
  ofEditorLine(id: string, index: number, at: { x: number; y: number }): void {
    const editor = this.s.editing.editorFor(id);
    const root = this.s.host.doc?.sheets[0].rootTopic;
    if (!editor || !root) return;
    const m: MenuItem[] = [];
    const picture = editor.pictureAt(index);
    if (picture) m.push(...menuItems([copyPictureItem(picture, this.s.noteFiles.drawnFile(id)), '-'], this.s.host.send));
    if (editor.linkable(index)) { // judged by the note as typed so far, not by what was last saved
      m.push(...menuItems([lineLinkItem(id, index), '-'], this.s.host.send));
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
        void this.s.host.clipboard.read().then(({ plain }) => { if (plain) editor.pasteContent(plain, '', []); });
      } },
    );
    this.s.shell.menu(m, at);
  }

  /**
   * The picture inside [box] under the pointer, for Copy picture: one written among the words of a Node's title (where
   * the layout put it), or one drawn in a note box (the page says which). Null on
   * words, on a picture the vault does not have and on a box with no pictures.
   */
  private pictureAt(box: Box, e: MouseEvent, p: { x: number; y: number }): PictureRef | null {
    const inTitle = box.pictures?.length ? titlePictureAt(box, font(box.depth), this.s.viewport.toWorld(p)) : null;
    if (inTitle !== null || !box.noteLines) return inTitle;
    // (A note's page lets pointers through, so its pictures are found by where they are drawn. Only this note's own
    // group is searched: another Node or note drawn over it must not give its picture.)
    const group = this.s.contentEl.querySelector(`g[data-id="${CSS.escape(box.id)}"]`);
    const imgs = Array.from(group?.querySelectorAll<HTMLImageElement>('img.fn-img') ?? []);
    for (const img of imgs.reverse()) {
      const drawn = pictureBoxOf(img), r = drawn.getBoundingClientRect(), target = img.dataset.embed;
      const crop = cropFromData(drawn.dataset.crop);
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return target ? { target, ...(crop ? { crop } : {}) } : null;
    }
    return null;
  }

  /** Copy picture for the phone's ⋮ menu, which has no pointer to say which: the first picture of the Node or note, if it has one. */
  private firstPictureItem(t: RawTopic): MenuEntry | null {
    const box = this.s.boxes.find((b) => b.id === t.id);
    const first = box?.pictures?.[0];
    const picture = first ? { target: first.target, ...(first.crop ? { crop: first.crop } : {}) } : box?.noteLines ? firstPicture(box.noteText ?? '') : null;
    return picture ? copyPictureItem(picture, this.s.noteFiles.drawnFile(t.id)) : null;
  }

  /** The block of the note drawn as [b] at map height [y]: the last one that starts above it; null when the note is not measured. */
  private lineAt(b: Box, y: number): number | null {
    if (b.noteText === undefined || (b.doc && (b.doc.state !== 'open' || y - b.y - NOTE.padY > (b.doc.textH ?? Infinity))) || y < b.y || y > b.y + b.h) return null; // the grip above the note is not a line
    const spans = this.s.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX), b.doc?.file);
    const at = y - b.y - NOTE.padY;
    let found = spans.length ? 0 : null;
    spans.forEach((s, i) => { if (s.y <= at) found = i; });
    return found;
  }
}
