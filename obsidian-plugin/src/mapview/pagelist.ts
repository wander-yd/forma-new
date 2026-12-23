// The page list on the right of a space (docs/design/page-tree.md, PT2): the Forma files of this file's folder, subpages
// indented under their page, folders folded, the open page bold, long names cut with "…". Read only: a click opens a page,
// nothing is written to a file. What is shown and kept is src/pagelist.ts; the tree itself is src/pagetree.ts.
// PT3: the right-click menu and its keys write: New Page (Ctrl+N), Make Subpage and Promote Subpage (Alt+Shift+→ / ←),
// Move Up and Down (Alt+Shift+↑ / ↓), Rename (F2), Delete, Copy Link to Page, and fold (kept on the device). A page's
// place is written into the page itself (store/pagemarks.ts), never as an undo step there.
// PT4: a page is dragged by the mouse: up and down chooses the gap, left and right the level (one step of 16 px, a level's indent, each), a bar
// shows where it lands, Esc or leaving the list cancels, and the drop writes what the menu's Move and Make Subpage write.
//
// PT5: Cut, Copy and Paste (Ctrl+X / C / V on a line, and the menu), Move or Copy… (Ctrl+Alt+M: a box to pick a folder), and a page
// dragged onto a folder's line: the page and its subpages go to that folder (the files, the app's own rename, so links follow), or are
// copied there (new files, each with a new central Node id). A file operation, no undo step (docs/decisions.md 2026-12-19).
//
// PT6: on a phone (portrait) the same list is a sheet that slides in from the right edge (the 📑 button at the top right of
// the space opens it): rows of 48 px, a › of 44 px, and a ⋮ of 44 px on each page that opens the same menu. A tap on a page opens
// it and the sheet goes; a tap outside, a swipe to the right, Esc or the ✕ close it. The sheet takes no room from the map (it covers it).
//
// The list stands at the right edge of the space and the map lies beside it: the map's drawing is as wide as what the list leaves
// (the svg), and the minimap, the scroll bar and the add buttons keep clear of it through the CSS length --fn-list-w on the space.

import { ensureNoteStyles } from '../note/css';
import { longPress, type LongPress } from '../ui/long-press';
import {
  KEPT_KEY, LIST_WIDTH, clampWidth, deleteWrites, dirName, dropSpot, dropWrites, folderLabel, freePagePath, keptText, moveFolders, newPagePlace, parentDir, pastePlan,
  placeActions, readKept, renameTarget, shownRows, startsOpen, withWrites, type DropSpot, type Kept, type PageClip, type PasteRefusal, type PasteSpot,
} from '../pagelist';
import type { PagesMove } from '../store/pagemarks';
import { openPicker } from '../ui/picker';
import { allFolded, listRows, toggled, type PageFile, type Row, type TreeMark, type TreeWrite } from '../pagetree';
import type { MenuItem, MenuPoint } from '../core/platform';
import { copyLinkText } from '../note/wikilink';
import type { KeyValue } from '../space/viewmemory';
import type { MapHost } from './host';
import { COPY, CUT, DELETE, PASTE, RENAME } from '../menuitems';

export interface PageListDeps {
  /** The file shown, null when none. */
  path(): string | null;
  /** The Forma files as last read, no read now (a file never read is listed by its name only). */
  filesNow(): PageFile[];
  /** The Forma files after the changed ones were read. */
  files(): Promise<PageFile[]>;
  /** Opens page [path], in a new tab or here. */
  open(path: string, newTab: boolean): void;
  /** Tells [on] when a Forma file came, went, was renamed or changed by something else than this screen. Returns the way to stop. */
  watch(on: () => void): () => void;
  /** Where the list keeps its width, whether it is open and what is folded: this device. */
  memory: KeyValue;
  /** Px at the top of the space that other bars cover (the list starts under them). */
  top(): number;
  /** The list opened or closed, or its width changed by the person (the map is shown in the rest of the space). */
  changed(): void;
  /** Shows the menu [items] where [at] happened. */
  menu(items: MenuItem[], at: MouseEvent | MenuPoint): void;
  /** Writes the places [writes] into their pages, all or none (a notice says why not). Whether they were written. */
  write(writes: TreeWrite[]): Promise<boolean>;
  /** Makes the new page [path] with its place [mark]. Whether it was made (a notice says why not). */
  create(path: string, mark: TreeMark): Promise<boolean>;
  /** Renames the file [from] to [to] the app's way (links follow). Whether it was. Left out: no Rename. */
  rename?(from: string, to: string): Promise<boolean>;
  /** Deletes the file [path] the app's way (it may ask first). Whether it went. Left out: no Delete. */
  remove?(path: string): Promise<boolean>;
  /** Moves pages to another folder (the files, the app's rename), all or none. Whether they went. Left out: a page is not cut into another folder. */
  movePages?(plan: PagesMove): Promise<boolean>;
  /** Copies pages (new files); what the list shows of the copies, null when none was made. Left out: no Copy. */
  copyPages?(plan: PagesMove): Promise<PageFile[] | null>;
  /** Every folder of the vault, for the Move or Copy box. Left out: the folders that hold Forma files. */
  folders?(): string[];
  /** Is a file at [path], or one whose name differs only in case? */
  taken(path: string): boolean;
  /** Puts [text] on the clipboard. */
  copy(text: string): Promise<void>;
  notice(message: string): void;
}

/** A page being dragged (PT4): where the pointer went down, what it is over now. [started]: it moved enough to be a drag, not a click. */
interface Drag {
  row: Row; id: number; x: number; y: number; started: boolean; spot: DropSpot | null; at: { x: number; y: number };
  /** The lines on screen and the files they come from when it started: the list is not drawn again under the pointer, so these are what the pointer is over. */
  rows: Row[]; files: PageFile[];
  /** How far the pointer goes to the side for one level (px): a finger needs more than a mouse. */
  step: number;
  /** The folder whose line it is over (dropped there, the page moves into it, PT5), null when none. */
  folder: string | null;
}

/** What Cut or Copy holds: one for the app (another tab's list pastes it too), like the system's clipboard. */
let clip: PageClip | null = null;

/** What a paste that cannot be done says. */
const REFUSED: Record<PasteRefusal, string> = {
  gone: 'Forma: the page that was cut or copied is not there any more',
  xmind: 'Forma: an .xmind file has no place in the list; convert it to .forma first',
  itself: 'Forma: a page cannot go under its own subpage',
  spot: 'Forma: there is no page to paste it after',
};

/** How far the pointer must go (px) before a press on a page is a drag, and how far a step to the side is (one level). */
const DRAG_FROM = 5;
const LEVEL_PX = 16; // as far as a level is indented in the list
const SWIPE_PX = 72; // a swipe to the right this far closes a phone's sheet
const TOUCH_LEVEL_PX = 24; // a finger's step to the side for one level (page-tree.md §8)

/** The dir a path is in. */
const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

export class PageList {
  private readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly up: HTMLButtonElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly tab: HTMLButtonElement;
  /** A phone's sheet (PT6): its dark back, null on a desktop. */
  private readonly back: HTMLElement | null = null;
  private readonly phone: boolean;
  /** Whether a phone's sheet is open. */
  private sheet = false;
  private kept: Kept;
  /** Whether it is open now (the person's choice, else by the width of the space). */
  private opened: boolean | null = null;
  /** The folder listed. */
  private dir = '';
  /** The path the folder was chosen for: another file opened lists its folder. */
  private at: string | null = null;
  private files: PageFile[] | null = null;
  private rows: Row[] = [];
  private w = 0;
  /** The line above each line as last drawn (where the focus goes when its line goes). */
  private above = new Map<string, string | null>();
  private seq = 0;
  private timer = 0;
  private reveal = true;
  /** The next drawing scrolls the list to the open page. */
  private scrollToCurrent = true;
  /** The actions of the menu and keys, one after another (each reads the list as the one before left it). */
  private acting: Promise<void> = Promise.resolve();
  /** The line whose name is being typed (Rename), null when none: the list is not drawn again under it. */
  private renaming: string | null = null;
  /** The page being dragged, null when none. */
  private drag: Drag | null = null;
  /** A finger on a page, waiting for its 300 ms (PT6). */
  private hold: { press: LongPress; id: number } | null = null;
  /** When a page was last lifted (ms). */
  private liftedAt = 0;
  /** The bar that shows where a dragged page lands. */
  private readonly bar: HTMLElement;
  private scrollTimer = 0;
  /** When the last drag ended (ms): the click that follows it is not a click. */
  private dragEnded = 0;
  /** The list was to be drawn while a page was dragged. */
  private late = false;
  private onKeyDrag: ((e: KeyboardEvent) => void) | null = null;
  /** Actions asked for and not done yet. */
  private busy = 0;
  private readonly stop: () => void;
  /** What goes when the list does (listeners on the document). */
  private readonly later: (() => void)[] = [];

  constructor(private readonly host: MapHost, private readonly deps: PageListDeps) {
    const doc = host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    this.phone = host.platform.isPhone;
    this.kept = readKept(deps.memory.get(KEPT_KEY));
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] => {
      const el = doc.createElement(tag);
      el.className = cls;
      parent?.appendChild(el);
      return el;
    };
    this.root = make('div', 'fn-pgl' + (this.phone ? ' fn-pgl-phone' : ''));
    this.root.style.display = 'none';
    this.head = make('div', 'fn-pgl-head', this.root);
    this.up = make('button', 'fn-pgl-btn', this.head);
    this.up.type = 'button';
    this.up.title = 'Up one folder';
    this.up.setAttribute('aria-label', 'Up one folder');
    host.platform.icon(this.up, 'arrow-up');
    this.title = make('div', 'fn-pgl-title', this.head);
    const add = make('button', 'fn-pgl-btn', this.head);
    add.type = 'button';
    add.title = 'New page';
    add.setAttribute('aria-label', 'New page');
    add.dataset.fnPgl = 'new';
    host.platform.icon(add, 'file-plus');
    const close = make('button', 'fn-pgl-btn', this.head);
    close.type = 'button';
    close.title = this.phone ? 'Close' : 'Hide pages';
    close.setAttribute('aria-label', this.phone ? 'Close pages' : 'Hide pages');
    close.dataset.fnPgl = 'hide';
    host.platform.icon(close, this.phone ? 'x' : 'panel-right-close');
    this.body = make('div', 'fn-pgl-body', this.root);
    this.body.setAttribute('role', 'tree');
    const grip = make('div', 'fn-pgl-grip', this.root);
    this.bar = make('div', 'fn-pgl-bar', this.root);
    this.bar.style.display = 'none';
    if (this.phone) {
      this.back = make('div', 'fn-pgl-back');
      this.back.style.display = 'none';
      host.contentEl.appendChild(this.back);
      grip.remove(); // (a sheet has a fixed width)
    }
    host.contentEl.appendChild(this.root);

    this.tab = make('button', 'fn-pgl-tab');
    this.tab.type = 'button';
    this.tab.title = 'Show pages';
    this.tab.setAttribute('aria-label', 'Show pages');
    this.tab.dataset.fnPgl = 'show';
    this.tab.style.display = 'none';
    host.platform.icon(this.tab, 'panel-right-open');
    host.contentEl.appendChild(this.tab);

    // Nothing of the map hears the pointer, the wheel or a copy here (no pan, no box, no new note, no paste into the map).
    for (const el of this.back ? [this.root, this.tab, this.back] : [this.root, this.tab]) {
      for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'click', 'dblclick', 'contextmenu', 'wheel', 'copy', 'cut', 'paste']) el.addEventListener(t, (e) => e.stopPropagation());
      // The map cancels every touchmove it hears (space/gestures keepTouch), which would stop the list from scrolling and Obsidian's
      // side panels would hear a swipe: the list and its back keep their touches to themselves (as the branch bar does).
      for (const t of ['touchstart', 'touchmove']) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    }
    close.addEventListener('click', () => (this.phone ? this.toggleSheet(false) : this.setOpen(false)));
    add.addEventListener('click', () => this.act(() => this.newPage(null)));
    this.body.addEventListener('contextmenu', (e) => this.menuAt(e));
    this.tab.addEventListener('click', () => this.setOpen(true));
    if (this.back) this.sheetEvents(this.back);
    this.body.addEventListener('click', (e) => this.click(e, false));
    this.body.addEventListener('auxclick', (e) => { if (e.button === 1) this.click(e, true); });
    this.body.addEventListener('keydown', (e) => this.key(e));
    // A page being lifted must not scroll the list under the finger (the touchmove is cancelled while it is held; before that the finger still scrolls).
    this.body.addEventListener('touchmove', (e) => { if (this.drag?.started && e.cancelable) e.preventDefault(); }, { passive: false });
    this.body.addEventListener('pointerdown', (e) => this.dragDown(e));
    this.body.addEventListener('pointermove', (e) => this.dragMove(e));
    this.body.addEventListener('pointerup', (e) => this.dragUp(e));
    this.body.addEventListener('pointercancel', () => this.endDrag());
    this.grip(grip);
    this.stop = deps.watch(() => this.reloadSoon());
  }

  /** The list and its tab go for good. */
  destroy(): void {
    this.endDrag(false);
    this.stop();
    for (const f of this.later) f();
    this.host.contentEl.ownerDocument.defaultView?.clearTimeout(this.timer);
    this.host.contentEl.style.removeProperty('--fn-list-w');
    this.host.svg.style.width = '100%';
    this.root.remove();
    this.tab.remove();
    this.back?.remove();
  }

  /** Is [target] in the list (the map's own keys leave it alone)? */
  has(target: EventTarget | null): boolean {
    return !!target && (this.root.contains(target as Node) || this.tab.contains(target as Node) || !!this.back?.contains(target as Node)); // not instanceof: a pop-out window has its own classes
  }

  /** Is the list on screen now? */
  get shown(): boolean { return this.root.style.display !== 'none'; }

  /** The room it takes now (px; 0 when not shown). */
  get width(): number { return this.shown ? this.w : 0; }

  /**
   * The file shown changed (or there is none now): the folder of the new file is listed, and the way to it unfolded. Whether the
   * room it takes changed (the owner then works out its view before it draws the file: a map is fitted into the rest of the space).
   */
  fileChanged(): boolean {
    this.sheet = false; // (a phone's sheet goes when another page is shown)
    this.at = null;
    this.reveal = true;
    this.scrollToCurrent = true;
    const room = this.place();
    this.reloadSoon(0);
    return room;
  }

  /** The space came to the front again, or the window was resized: the list is read again, and put where it belongs. */
  refresh(): void {
    if (this.place()) this.deps.changed();
    this.reloadSoon(0);
  }

  /** Shows, hides and puts the list for the state now (after every redraw of the bars, and when the space is resized). Whether the room it takes changed. */
  place(): boolean {
    if (this.phone) return this.placeSheet();
    const before = this.width;
    const room = this.host.contentEl.clientWidth;
    const canShow = !this.host.platform.isPhone && !!this.host.view.doc && room > 0;
    if (canShow && this.opened === null) this.opened = this.kept.open ?? startsOpen(room);
    const open = canShow && this.opened === true;
    const w = clampWidth(this.kept.width ?? LIST_WIDTH.start, room);
    this.root.style.display = open ? 'flex' : 'none';
    this.tab.style.display = canShow && !open ? 'flex' : 'none';
    if (open) {
      Object.assign(this.root.style, { width: `${w}px`, top: `${Math.max(this.deps.top(), 48)}px` });
      this.host.contentEl.style.setProperty('--fn-list-w', `${w}px`);
      this.w = w;
    } else {
      this.host.contentEl.style.removeProperty('--fn-list-w');
    }
    this.host.svg.style.width = open ? `calc(100% - ${w}px)` : '100%'; // the map lies beside the list, not under it
    return this.width !== before;
  }

  /** A phone's sheet: shown while it is open and a file is shown. It takes no room from the map. */
  private placeSheet(): boolean {
    const open = this.sheet && !!this.host.view.doc;
    this.root.style.display = open ? 'flex' : 'none';
    if (this.back) this.back.style.display = open ? 'block' : 'none';
    this.tab.style.display = 'none';
    this.root.style.bottom = this.host.liftBottom;
    return false;
  }

  /** Is a phone's sheet open? */
  get sheetOpen(): boolean { return this.phone && this.root.style.display !== 'none'; }

  /** A phone: opens the sheet (listing the folder of the page shown, the page in view) or closes it. */
  toggleSheet(open: boolean = !this.sheet): void {
    if (!this.phone || open === this.sheet) return;
    this.sheet = open;
    if (open) { this.at = null; this.reveal = true; this.scrollToCurrent = true; }
    this.place();
    if (open) this.reloadSoon(0);
    else { this.endDrag(false); this.host.contentEl.ownerDocument.defaultView?.clearTimeout(this.timer); }
  }

  /** What closes the sheet: a tap on its dark back, Esc. (A swipe to the right on the sheet itself: see sheetSwipe.) */
  private sheetEvents(back: HTMLElement): void {
    let armed = false;
    back.addEventListener('pointerdown', () => { armed = true; });
    back.addEventListener('click', () => { if (armed) this.toggleSheet(false); armed = false; });
    const doc = this.host.contentEl.ownerDocument;
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || !this.sheet || this.renaming !== null || this.drag) return;
      if (!this.has(e.target) && e.target !== doc.body) return; // (a menu or dialog over the sheet has its own Esc)
      e.preventDefault();
      e.stopPropagation();
      this.toggleSheet(false);
    };
    doc.addEventListener('keydown', esc, true);
    this.later.push(() => doc.removeEventListener('keydown', esc, true));
    this.sheetSwipe();
  }

  /** A swipe to the right on the sheet closes it (not one that began while a page was lifted: that moved a level). */
  private sheetSwipe(): void {
    let from: { x: number; y: number; at: number } | null = null;
    this.root.addEventListener('touchstart', (e) => {
      from = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now() } : null;
    }, { passive: true });
    this.root.addEventListener('touchend', (e) => {
      const f = from;
      from = null;
      const t = e.changedTouches[0];
      if (!f || !t || this.liftedAt >= f.at || e.touches.length > 0) return;
      const dx = t.clientX - f.x, dy = t.clientY - f.y;
      if (dx >= SWIPE_PX && Math.abs(dy) <= dx / 2) this.toggleSheet(false);
    }, { passive: true });
  }

  private setOpen(open: boolean): void {
    this.opened = open;
    this.kept = { ...this.kept, open };
    this.save('open');
    if (this.place()) this.deps.changed();
    if (open) this.reloadSoon(0);
  }

  /** Keeps what changed ([fields]) on this device: another tab's other choices are read again and kept, not written over. */
  private save(...fields: ('open' | 'width' | 'fold')[]): void {
    try {
      const stored = readKept(this.deps.memory.get(KEPT_KEY));
      const mine = this.kept;
      const next: Kept = { ...stored };
      for (const f of fields) {
        if (f === 'fold') next.fold = mine.fold;
        else if (mine[f] !== undefined) next[f] = mine[f] as never;
      }
      this.deps.memory.set(KEPT_KEY, keptText(next));
    } catch { /* not kept */ }
  }

  // ------------------------------------------------------------ what is listed

  private reloadSoon(ms = 400): void {
    const win = this.host.contentEl.ownerDocument.defaultView;
    if (!win || !(this.phone ? this.sheet : this.opened)) return;
    win.clearTimeout(this.timer);
    this.timer = win.setTimeout(() => { void this.reload(); }, ms);
  }

  /** Reads what changed and draws the list. The list shows once everything has been read the first time (no list that then reorders). */
  private async reload(): Promise<void> {
    if (!this.shown) return;
    const seq = ++this.seq;
    const now = this.deps.filesNow();
    // What was read before draws at once the first time; after that the list waits for the files read now (what was
    // read before may not have this list's own last change yet: a page would jump back for a moment).
    if (this.files === null && now.every((f) => f.id !== '' || !/\.forma$/i.test(f.path))) this.draw(now);
    let all: PageFile[];
    try { all = await this.deps.files(); } catch { if (seq === this.seq && this.busy === 0) this.draw(this.deps.filesNow()); return; } // (what is known by name, not nothing)
    // While the menu or a key is writing, the list shows what it writes; the files are read again when it is done.
    if (seq === this.seq && this.busy === 0) this.draw(all);
  }

  private draw(files: PageFile[]): void {
    this.files = files;
    const path = this.deps.path();
    if (this.at !== path) { this.at = path; this.reveal = true; this.scrollToCurrent = true; } // (the list is the whole vault whatever page is open: an opened page only switches the page, and is shown unfolded to)
    const shown = shownRows(files, this.dir, this.kept.fold, this.reveal ? path : null);
    if (this.reveal && files.length > 0) {
      this.reveal = false;
      if (shown.fold !== this.kept.fold) { this.kept = { ...this.kept, fold: shown.fold }; this.save('fold'); }
    }
    this.rows = shown.rows;
    if (this.renaming === null) this.paintUnlessDragging(path);
  }

  /** Draws the list, unless a page is being dragged (the lines under the pointer stay as they are; the list is drawn when the drag is over). */
  private paintUnlessDragging(path: string | null): void {
    if (this.drag?.started) this.late = true; else this.paint(path);
  }

  private paint(path: string | null): void {
    const doc = this.host.contentEl.ownerDocument;
    this.title.textContent = this.dir === '' ? '' : dirName(this.dir); // (no folder title while the list is the whole vault)
    this.title.title = this.dir === '' ? '' : this.dir;
    this.up.style.visibility = parentDir(this.dir) === null ? 'hidden' : 'visible';
    let focused = this.has(doc.activeElement) ? (doc.activeElement as HTMLElement).dataset.key : undefined;
    // The line that had the focus is gone (its page was folded away or renamed): the nearest line above it keeps the focus, so a key typed next stays in the list.
    if (focused !== undefined && !this.rows.some((r) => r.key === focused)) {
      let up: string | null | undefined = this.above.get(focused);
      while (up && !this.rows.some((r) => r.key === up)) up = this.above.get(up);
      focused = up ?? this.rows[0]?.key;
    }
    this.above = new Map(this.rows.map((r) => [r.key, r.parentKey]));
    const tabStop = (this.rows.find((x) => x.kind !== 'folder' && x.path === path) ?? this.rows[0])?.key;
    this.body.textContent = '';
    for (const r of this.rows) {
      const row = doc.createElement('div');
      row.className = 'fn-pgl-row' + (r.kind === 'folder' ? ' fn-pgl-folder' : '') + (r.kind === 'xmind' ? ' fn-pgl-xmind' : '') + (r.kind !== 'folder' && r.path === path ? ' fn-pgl-cur' : '')
        + (clip?.mode === 'cut' && r.kind !== 'folder' && r.path === clip.path ? ' fn-pgl-cut' : '');
      row.setAttribute('role', 'treeitem');
      row.setAttribute('aria-level', String(r.depth + 1));
      if (r.kind !== 'folder' && r.path === path) row.setAttribute('aria-current', 'page');
      row.tabIndex = r.key === tabStop ? 0 : -1; // one stop for the Tab key: the open page, else the first line
      row.dataset.key = r.key;
      row.dataset.path = r.path;
      row.dataset.kind = r.kind;
      row.style.paddingLeft = `${4 + r.depth * 16}px`;
      row.title = r.kind === 'folder' ? r.path : r.name;
      const open = r.hasKids && this.isOpen(r);
      if (r.hasKids) row.setAttribute('aria-expanded', String(open));
      const arrow = doc.createElement('span');
      arrow.className = 'fn-pgl-arrow' + (r.hasKids ? ' fn-pgl-has' : '') + (open ? ' fn-pgl-open' : '');
      arrow.dataset.fnArrow = '1';
      arrow.textContent = r.hasKids ? '›' : '';
      row.appendChild(arrow);
      if (r.kind === 'folder') {
        const icon = doc.createElement('span');
        icon.className = 'fn-pgl-icon';
        this.host.platform.icon(icon, 'folder');
        row.appendChild(icon);
      }
      const name = doc.createElement('span');
      name.className = 'fn-pgl-name';
      name.textContent = r.name;
      row.appendChild(name);
      if (this.phone && r.kind !== 'folder') { // the menu of the page, by a tap (a finger has no right button)
        const more = doc.createElement('button');
        more.type = 'button';
        more.className = 'fn-pgl-more';
        more.dataset.fnMore = '1';
        more.title = 'Page menu';
        more.setAttribute('aria-label', `Menu of ${r.name}`);
        this.host.platform.icon(more, 'more-vertical');
        row.appendChild(more);
      }
      this.body.appendChild(row);
      if (r.key === focused) row.focus({ preventScroll: true });
    }
    const cur = this.body.querySelector<HTMLElement>('.fn-pgl-cur');
    if (cur && this.scrollToCurrent) { this.scrollToCurrent = false; this.scrollIn(cur); }
  }

  /** Scrolls the list so that [row] shows (the list only: nothing else on the page moves). */
  private scrollIn(row: HTMLElement): void {
    const b = this.body;
    const top = row.offsetTop - b.offsetTop;
    if (top < b.scrollTop) b.scrollTop = top;
    else if (top + row.offsetHeight > b.scrollTop + b.clientHeight) b.scrollTop = top + row.offsetHeight - b.clientHeight;
  }

  private isOpen(r: Row): boolean {
    return r.hasKids && (r.kind === 'folder' ? this.kept.fold.open.includes(r.key) : !this.kept.fold.closed.includes(r.key));
  }

  // ------------------------------------------------------------ what a press does

  private rowOf(e: Event): HTMLElement | null {
    const t = e.target as Node | null;
    return t?.instanceOf(Element) ? t.closest<HTMLElement>('.fn-pgl-row') : null;
  }

  private click(e: MouseEvent, aux: boolean): void {
    if (Date.now() - this.dragEnded < 150) return; // the press that ended a drag opens nothing
    const el = this.rowOf(e);
    const r = el ? this.rows.find((x) => x.key === el.dataset.key) : undefined;
    if (!r) return;
    const t = e.target as Node;
    if (t.instanceOf(Element) && t.closest('[data-fn-more]')) { if (!aux && r.kind !== 'folder') this.moreMenu(r, el!); return; }
    const onArrow = t.instanceOf(Element) && !!t.closest('[data-fn-arrow]');
    if (r.kind === 'folder' || (onArrow && r.hasKids)) { if (!aux) this.fold(r); return; }
    this.openRow(r, aux || e.ctrlKey || e.metaKey);
  }

  private openRow(r: Row, newTab: boolean): void {
    if (this.phone) this.toggleSheet(false); // (the page is opened, the sheet goes)
    if (r.path === this.deps.path() && !newTab) return;
    this.deps.open(r.path, newTab);
  }

  private fold(r: Row): void {
    this.kept = { ...this.kept, fold: toggled(this.kept.fold, r) };
    this.save('fold');
    this.dirty();
  }

  /** Draws again from the files already read (a fold changed, a page moved), with what holds [reveal] unfolded. */
  private dirty(reveal: string | null = null): void {
    if (this.files === null) return;
    const shown = shownRows(this.files, this.dir, this.kept.fold, reveal);
    if (shown.fold !== this.kept.fold) { this.kept = { ...this.kept, fold: shown.fold }; this.save('fold'); }
    this.rows = shown.rows;
    if (this.renaming === null) this.paintUnlessDragging(this.deps.path());
  }

  // ------------------------------------------------------------ the keys of the list

  private focusRow(i: number): void {
    const rows = this.body.querySelectorAll<HTMLElement>('.fn-pgl-row');
    const row = rows[Math.max(0, Math.min(rows.length - 1, i))];
    row?.focus();
    if (row) this.scrollIn(row);
  }

  /** The line that has the focus, if any. */
  private focusedRow(): Row | undefined {
    const rows = [...this.body.querySelectorAll<HTMLElement>('.fn-pgl-row')];
    const at = rows.indexOf(this.host.contentEl.ownerDocument.activeElement as HTMLElement);
    return at >= 0 ? this.rows[at] : undefined;
  }

  private key(e: KeyboardEvent): void {
    if (this.renaming !== null || e.isComposing) return;
    if (this.writeKey(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const rows = [...this.body.querySelectorAll<HTMLElement>('.fn-pgl-row')];
    const at = rows.indexOf(this.host.contentEl.ownerDocument.activeElement as HTMLElement);
    const r = at >= 0 ? this.rows[at] : undefined;
    let done = true;
    if (e.key === 'ArrowDown') this.focusRow(at + 1);
    else if (e.key === 'ArrowUp') this.focusRow(Math.max(0, at - 1));
    else if (e.key === 'Home') this.focusRow(0);
    else if (e.key === 'End') this.focusRow(rows.length - 1);
    else if (e.key === 'ArrowRight' && r?.hasKids && !this.isOpen(r)) this.foldKeep(r);
    else if (e.key === 'ArrowLeft' && r?.hasKids && this.isOpen(r)) this.foldKeep(r);
    else if ((e.key === 'Enter' || e.key === ' ') && r) { if (r.kind === 'folder') this.foldKeep(r); else this.openRow(r, false); }
    else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }
  }

  /**
   * The keys that write (PT3), while a line of the list has the focus: Ctrl/Cmd+N, Alt+Shift+arrows, F2, Delete. Whether
   * [e] was one of them (it is then done). The app's own keymap may hear Ctrl+N first (mapscreen.ts keys): whichever hears
   * it first runs it, the other sees it done (defaultPrevented).
   */
  writeKey(e: KeyboardEvent): boolean {
    if (e.defaultPrevented || this.renaming !== null || !this.shown) return false;
    const doc = this.host.contentEl.ownerDocument;
    if (!this.body.contains(doc.activeElement)) return false;
    const r = this.focusedRow();
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    let run: (() => Promise<void> | void) | null = null;
    const letter = (c: string): boolean => k.toLowerCase() === c || e.code === `Key${c.toUpperCase()}`;
    if (mod && !e.altKey && !e.shiftKey && letter('n')) run = () => this.newPage(r && r.kind !== 'folder' ? r : null);
    else if (r && mod && !e.altKey && !e.shiftKey && (letter('x') || letter('c'))) { if (r.kind === 'folder' || r.kind === 'xmind') return false; run = () => this.take(r, letter('x') ? 'cut' : 'copy'); }
    else if (r && mod && !e.altKey && !e.shiftKey && letter('v')) { if (r.kind === 'xmind' || !clip) return false; run = () => this.paste(r.kind === 'folder' ? { dir: r.path } : { after: r.path }); }
    else if (r && r.kind !== 'folder' && r.kind !== 'xmind' && mod && e.altKey && !e.shiftKey && letter('m')) run = () => this.moveOrCopy(r);
    else if (r && r.kind !== 'folder' && !mod && e.altKey && e.shiftKey) {
      const which = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowRight: 'sub', ArrowLeft: 'promote' } as const)[k as 'ArrowUp'];
      if (which) run = () => this.placePage(r, which);
    } else if (r && r.kind !== 'folder' && !mod && !e.altKey && !e.shiftKey) {
      if (k === 'F2') run = () => this.startRename(r);
      else if (k === 'Delete') run = () => this.deletePage(r);
    }
    if (!run) return false;
    e.preventDefault();
    const go = run;
    this.act(() => go());
    return true;
  }

  /** Folds or unfolds [r] by a key: the row keeps the focus. */
  private foldKeep(r: Row): void {
    this.fold(r);
    this.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(r.key)}"]`)?.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ the menu and what it writes (PT3)

  /** Runs [f] after the actions before it (each reads the list as the one before left it); a failure is told, not thrown. */
  private act(f: () => Promise<void> | void): void {
    this.busy++;
    this.acting = this.acting.then(async () => {
      try { await f(); } catch (e) { this.deps.notice(`Forma: ${(e as Error).message}`); } finally { this.busy--; }
      if (this.busy === 0) this.reloadSoon(0);
    });
  }

  /** The files as last read, with what this list wrote since (a read under way is not drawn over them). */
  private now(): PageFile[] { return this.files ?? this.deps.filesNow(); }

  /** What the list shows now is [files] (written, or being written): a read under way is dropped, the list drawn. */
  private shows(files: PageFile[], reveal: string | null = null): void {
    this.seq++;
    this.files = files;
    this.dirty(reveal);
  }

  /** Puts the focus on the line [key] (after a change the line may be another element). */
  private focusKey(key: string): void {
    const row = this.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    if (row) { row.focus({ preventScroll: true }); this.scrollIn(row); }
  }

  private menuAt(e: MouseEvent): void {
    const el = this.rowOf(e);
    const r = el ? this.rows.find((x) => x.key === el.dataset.key) : undefined;
    e.preventDefault();
    if (this.phone || this.drag?.started || this.hold) return; // a long press lifts the page (a phone's menu is the ⋮)
    if (!r) return;
    el?.focus({ preventScroll: true });
    // A folder: only Paste (folders themselves are Notebook Navigator's, page-tree.md deviation b).
    if (r.kind === 'folder') { this.deps.menu([{ title: PASTE.title, icon: PASTE.icon, hint: 'Mod+V', disabled: !clip, onClick: () => this.act(() => this.paste({ dir: r.path })) }], e); return; }
    this.deps.menu(this.menuItems(r), e);
  }

  /** A phone: the menu of the page on line [r] at its ⋮, with the whole name at the top (the line cuts it). */
  private moreMenu(r: Row, row: HTMLElement): void {
    const b = row.querySelector<HTMLElement>('[data-fn-more]')?.getBoundingClientRect();
    const at = b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : { x: 0, y: 0 };
    this.deps.menu([{ title: r.name, disabled: true }, { separator: true }, ...this.menuItems(r).map((i) => ({ ...i, hint: undefined }))], at);
  }

  /** The menu of the page on line [r] (OneNote's, page-tree.md §6); what cannot be done there is greyed. */
  menuItems(r: Row): MenuItem[] {
    const placed = r.kind !== 'xmind';
    const can = placed ? placeActions(this.now(), r.path) : { up: null, down: null, sub: null, promote: null };
    const id = this.now().find((f) => f.path === r.path)?.id ?? '';
    const open = r.hasKids && this.isOpen(r);
    const run = (f: () => Promise<void> | void) => () => this.act(f);
    return [
      { title: 'New Page', icon: 'file-plus', hint: 'Mod+N', onClick: run(() => this.newPage(r)) },
      { separator: true },
      { title: 'Make Subpage', icon: 'chevrons-right', hint: 'Alt+Shift+→', disabled: !can.sub, onClick: run(() => this.placePage(r, 'sub')) },
      { title: 'Promote Subpage', icon: 'chevrons-left', hint: 'Alt+Shift+←', disabled: !can.promote, onClick: run(() => this.placePage(r, 'promote')) },
      { title: open || !r.hasKids ? 'Collapse Subpages' : 'Expand Subpages', icon: open || !r.hasKids ? 'chevrons-down-up' : 'chevrons-up-down', disabled: !r.hasKids, onClick: () => this.foldKeep(r) },
      { title: 'Collapse All Subpages', icon: 'chevrons-down-up', onClick: () => this.foldAll() },
      { separator: true },
      { title: 'Move Up', icon: 'arrow-up', hint: 'Alt+Shift+↑', disabled: !can.up, onClick: run(() => this.placePage(r, 'up')) },
      { title: 'Move Down', icon: 'arrow-down', hint: 'Alt+Shift+↓', disabled: !can.down, onClick: run(() => this.placePage(r, 'down')) },
      { separator: true },
      { title: CUT.title, icon: CUT.icon, hint: 'Mod+X', disabled: !placed || id === '', onClick: () => this.take(r, 'cut') },
      { title: COPY.title, icon: COPY.icon, hint: 'Mod+C', disabled: !placed || id === '' || !this.deps.copyPages, onClick: () => this.take(r, 'copy') },
      { title: PASTE.title, icon: PASTE.icon, hint: 'Mod+V', disabled: !placed || !clip, onClick: run(() => this.paste({ after: r.path })) },
      { title: 'Move or Copy…', icon: 'folder-input', hint: 'Mod+Alt+M', disabled: !placed || id === '' || (!this.deps.movePages && !this.deps.copyPages), onClick: () => this.moveOrCopy(r) },
      { separator: true },
      { title: RENAME.title, icon: RENAME.icon, hint: 'F2', disabled: !this.deps.rename, onClick: run(() => this.startRename(r)) },
      { title: 'Copy Link to Page', icon: 'link', disabled: !placed || id === '', onClick: run(() => this.copyLink(r, id)) },
      { title: DELETE.title, icon: DELETE.icon, hint: 'Delete', disabled: !this.deps.remove, onClick: run(() => this.deletePage(r)) },
    ];
  }

  /** Every page's subpages folded (and the folders): the whole list at its top level. */
  private foldAll(): void {
    if (this.files === null) return;
    const all = listRows(this.files, [...new Set(this.rows.filter((x) => x.kind === 'folder').map((x) => x.path))], this.dir);
    this.kept = { ...this.kept, fold: allFolded(all) };
    this.save('fold');
    this.dirty();
  }

  /** Move Up, Move Down, Make Subpage, Promote Subpage on the page of line [r]: its place (and the others it moves) written. */
  private async placePage(r: Row, which: 'up' | 'down' | 'sub' | 'promote'): Promise<void> {
    const writes = placeActions(this.now(), r.path)[which];
    if (writes) await this.writePlace(r, writes);
  }

  /** The places [writes] written for the page of line [r]: shown at once, put back when they cannot be written. */
  private async writePlace(r: Pick<Row, 'path' | 'key'>, writes: TreeWrite[]): Promise<void> {
    const before = this.now();
    this.shows(withWrites(before, writes), r.path);
    this.focusKey(r.key);
    if (!(await this.deps.write(writes))) this.shows(before, r.path);
    this.focusKey(r.key);
  }

  // ------------------------------------------------------------ cut, copy, paste, Move or Copy (PT5)

  /** Cut or Copy: the page of line [r] is held for a Paste (a cut one is drawn faded until it is pasted). */
  private take(r: Row, mode: 'cut' | 'copy'): void {
    const id = this.now().find((f) => f.path === r.path)?.id ?? '';
    if (r.kind === 'folder' || r.kind === 'xmind' || id === '') return;
    clip = { mode, path: r.path, id };
    this.dirty();
    this.focusKey(r.key);
  }

  /** Paste: what Cut or Copy holds goes to [spot]; a cut page is pasted once. */
  private async paste(spot: PasteSpot): Promise<void> {
    const c = clip;
    if (!c) return;
    if ((await this.transfer(c, spot)) && c.mode === 'cut' && clip === c) { clip = null; this.dirty(); }
  }

  /**
   * The page [c] (and its subpages) to [spot]: in its own folder a cut only writes places; into another folder the files
   * move; a copy makes new files. Shown once done. Whether it was done (a notice says why not).
   */
  private async transfer(c: PageClip, spot: PasteSpot): Promise<boolean> {
    const files = this.now();
    const plan = pastePlan(files, c, spot, (p) => this.deps.taken(p));
    if (typeof plan === 'string') { this.deps.notice(REFUSED[plan]); return false; }
    if (plan.kind === 'place') {
      if (plan.writes.length > 0) await this.writePlace({ path: plan.path, key: this.rows.find((x) => x.path === plan.path)?.key ?? '' }, plan.writes);
      return true;
    }
    const lands = plan.files[0].to;
    if (plan.kind === 'move') {
      if (!this.deps.movePages) { this.deps.notice('Forma: pages cannot be moved here'); return false; }
      if (!(await this.deps.movePages(plan))) return false;
      const to = new Map([...plan.files, ...plan.along].map((m) => [m.from, m.to]));
      this.shows(withWrites(files.map((f) => (to.has(f.path) ? { ...f, path: to.get(f.path)! } : f)), [...plan.others, { path: lands, mark: plan.top }]), lands);
    } else {
      if (!this.deps.copyPages) { this.deps.notice('Forma: pages cannot be copied here'); return false; }
      const made = await this.deps.copyPages(plan);
      if (!made) return false;
      this.shows([...withWrites(files, plan.others), ...made], lands);
    }
    const row = this.rows.find((x) => x.path === lands);
    if (row) this.focusKey(row.key);
    return true;
  }

  /**
   * Move or Copy… (OneNote's): a box lists the folders; Move takes the page and its subpages there (last at the top of that
   * folder), Copy copies them there. Move is chosen first; the two buttons switch.
   */
  private moveOrCopy(r: Row): void {
    const id = this.now().find((f) => f.path === r.path)?.id ?? '';
    if (r.kind === 'folder' || r.kind === 'xmind' || id === '') return;
    const doc = this.host.contentEl.ownerDocument;
    const here = dirOf(r.path);
    const all = moveFolders(this.deps.folders?.() ?? this.foldersKnown());
    let mode: 'cut' | 'copy' = this.deps.movePages ? 'cut' : 'copy';
    openPicker<string>(doc, {
      placeholder: `Move or copy “${r.name}” to…`,
      className: 'fn-pgl-move',
      extras: (el, _refresh, input) => {
        const make = (m: 'cut' | 'copy', label: string): HTMLButtonElement => {
          const b = el.appendChild(doc.createElement('button'));
          b.type = 'button';
          b.textContent = label;
          b.dataset.fnMode = m;
          b.disabled = m === 'cut' ? !this.deps.movePages : !this.deps.copyPages;
          b.addEventListener('click', () => { mode = m; paint(); input.focus(); }); // (the typing goes on in the search box)
          return b;
        };
        const buttons = [make('cut', 'Move'), make('copy', 'Copy')];
        const paint = (): void => { for (const b of buttons) { const on = b.dataset.fnMode === mode; b.classList.toggle('mod-cta', on); b.setAttribute('aria-pressed', String(on)); } };
        paint();
      },
      suggest: (q) => { const s = q.trim().toLowerCase(); return all.filter((d) => folderLabel(d).toLowerCase().includes(s)); },
      render: (d, el) => {
        el.textContent = folderLabel(d);
        if (d === here) el.appendChild(doc.createElement('span')).textContent = '  (here)';
      },
      onPick: (d) => {
        if (mode === 'cut' && d === here) { this.deps.notice(`Forma: ${r.name} is in that folder already`); return; }
        this.act(() => this.transfer({ mode, path: r.path, id }, { dir: d }).then(() => {}));
      },
    });
  }

  /** The folders that hold Forma files (and those above them): what the Move or Copy box lists when the app cannot list every folder. */
  private foldersKnown(): string[] {
    const out = new Set<string>();
    for (const f of this.now()) for (let d = dirOf(f.path); d !== '' && !out.has(d); d = dirOf(d)) out.add(d);
    return [...out];
  }

  /** New Page: a page right after the page of line [after] on its level (null: last in the folder of the open page), made and opened. */
  private async newPage(after: Row | null): Promise<void> {
    const files = this.now();
    const here = this.deps.path();
    const dir = after ? dirOf(after.path) : here === null ? this.dir : dirOf(here); // (the head button: last in the folder of the open page)
    const path = freePagePath(dir, (p) => this.deps.taken(p) || files.some((f) => f.path.toLowerCase() === p.toLowerCase()));
    const place = newPagePlace(files, path, after && after.kind !== 'xmind' ? after.path : null);
    if (!place) return;
    if (place.others.length > 0 && !(await this.deps.write(place.others))) return;
    if (!(await this.deps.create(path, place.mark))) return;
    this.shows([...withWrites(files, place.others), { path, id: '', kind: 'page', created: new Date().toISOString(), tree: place.mark }], path);
    this.deps.open(path, false);
  }

  /** Rename: the name of line [r] becomes a box to type in; Enter (or leaving it) renames the file, Esc does not. */
  private startRename(r: Row): void {
    if (!this.deps.rename) return;
    const row = this.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(r.key)}"]`);
    const name = row?.querySelector<HTMLElement>('.fn-pgl-name');
    if (!row || !name) return;
    const doc = this.host.contentEl.ownerDocument;
    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'fn-pgl-input';
    input.value = r.name;
    input.setAttribute('aria-label', 'Page name');
    name.replaceWith(input);
    this.renaming = r.key;
    input.focus();
    input.select();
    let ended = false;
    const end = (keep: boolean): void => {
      if (ended) return;
      ended = true;
      const typed = input.value;
      this.renaming = null;
      this.dirty();
      this.focusKey(r.key);
      if (keep) this.act(() => this.rename(r, typed));
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // the list's keys and the map's keys leave the typing alone
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); end(false); }
    });
    input.addEventListener('blur', () => end(true));
    for (const t of ['click', 'dblclick', 'pointerdown']) input.addEventListener(t, (e) => e.stopPropagation()); // a click in the box opens no page
  }

  private async rename(r: Row, typed: string): Promise<void> {
    if (!this.deps.rename) return;
    const files = this.now();
    const target = renameTarget(r.path, typed, (p) => this.deps.taken(p));
    if (target === 'same') return;
    if (target === 'empty') { this.deps.notice('Forma: that name cannot be a file name'); return; }
    if (target === 'taken') { this.deps.notice(`Forma: there is already a file named ${typed.trim()} here`); return; }
    this.shows(files.map((f) => (f.path === r.path ? { ...f, path: target.to } : f)));
    if (!(await this.deps.rename(r.path, target.to))) this.shows(files);
  }

  /** Delete: the page of line [r] goes the app's way (it may ask); its subpages take its place, one level up. */
  private async deletePage(r: Row): Promise<void> {
    if (!this.deps.remove) return;
    const before = this.now();
    const writes = r.kind === 'xmind' ? [] : deleteWrites(before, r.path);
    if (!(await this.deps.remove(r.path))) return;
    this.shows(withWrites(before.filter((f) => f.path !== r.path), writes));
    // The page is gone; its subpages are written now (if that fails they show at the top, the place they had kept: no loss).
    if (writes.length > 0) await this.deps.write(writes);
  }

  private async copyLink(r: Row, id: string): Promise<void> {
    if (id === '') return;
    await this.deps.copy(copyLinkText(r.path, id, r.name));
    this.deps.notice('Link copied');
  }

  // ------------------------------------------------------------ dragging a page (PT4)

  /** The press on a line: a page or a mind map (not an .xmind, not a folder, not the › or a name being typed) may become a drag. */
  private dragDown(e: PointerEvent): void {
    this.hold?.press.cancel();
    this.hold = null;
    if (e.button !== 0 || this.renaming !== null || this.drag) return;
    const el = this.rowOf(e);
    const r = el ? this.rows.find((x) => x.key === el.dataset.key) : undefined;
    if (!r || r.kind === 'folder' || r.kind === 'xmind') return;
    const t = e.target as Node;
    if (t.instanceOf(Element) && (t.closest('[data-fn-arrow]') || t.closest('[data-fn-more]') || t.closest('input'))) return;
    const touch = e.pointerType === 'touch';
    const d: Drag = { row: r, id: e.pointerId, x: e.clientX, y: e.clientY, started: false, spot: null, at: { x: e.clientX, y: e.clientY }, rows: this.rows, files: this.now(), step: touch ? TOUCH_LEVEL_PX : LEVEL_PX, folder: null };
    if (!touch) { this.drag = d; return; }
    // A finger: it scrolls the list, unless it is held still for 300 ms first (the one long-press rule, ui/long-press.ts): then the page is lifted.
    const win = this.host.contentEl.ownerDocument.defaultView;
    if (!win) return;
    const press = longPress({ x: e.clientX, y: e.clientY }, {
      timers: { set: (fn, ms) => win.setTimeout(fn, ms), clear: (h) => win.clearTimeout(h as number) },
      fire: () => { this.hold = null; if (!this.drag) { this.drag = d; this.liftDrag(d); this.dragSpot(); } },
    });
    this.hold = { press, id: e.pointerId };
  }

  /** What a page being lifted needs: the lines and files as they are now, the pointer kept, the lifted look, Esc, and the list scrolling at its edges. */
  private liftDrag(d: Drag): void {
    d.started = true;
    this.liftedAt = Date.now();
    d.rows = this.rows; // what is on screen now (it may have been drawn again since the press)
    d.files = this.now();
    try { this.body.setPointerCapture(d.id); } catch { /* the pointer is gone */ }
    this.root.classList.add('fn-pgl-dragging');
    this.body.querySelector(`[data-key="${CSS.escape(d.row.key)}"]`)?.classList.add('fn-pgl-lifted');
    const win = this.host.contentEl.ownerDocument.defaultView;
    this.onKeyDrag = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); this.endDrag(); } };
    this.host.contentEl.ownerDocument.addEventListener('keydown', this.onKeyDrag, true);
    if (win) this.scrollTimer = win.setInterval(() => this.dragScroll(), 30);
  }

  private dragMove(e: PointerEvent): void {
    const h = this.hold;
    if (h && h.id === e.pointerId) { h.press.move(e.clientX, e.clientY); if (!h.press.active) this.hold = null; } // (moving first: a scroll, no lift)
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.started) {
      if (e.buttons === 0) { this.drag = null; return; }
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_FROM) return;
      this.liftDrag(d);
    }
    d.at = { x: e.clientX, y: e.clientY };
    e.preventDefault();
    this.dragSpot();
  }

  /** The list scrolls while the pointer stays near its top or bottom edge. */
  private dragScroll(): void {
    const d = this.drag;
    if (!d?.started) return;
    const box = this.body.getBoundingClientRect();
    const near = 24;
    const by = d.at.y < box.top + near ? -(box.top + near - d.at.y) : d.at.y > box.bottom - near ? d.at.y - (box.bottom - near) : 0;
    if (by === 0 || d.at.x < box.left || d.at.x > box.right) return;
    const before = this.body.scrollTop;
    this.body.scrollTop += Math.max(-16, Math.min(16, by / 2));
    if (this.body.scrollTop !== before) this.dragSpot();
  }

  /** Works out where the dragged page would land with the pointer where it is, and puts the bar there. */
  private dragSpot(): void {
    const d = this.drag;
    if (!d?.started) return;
    const { x, y } = d.at;
    const box = this.root.getBoundingClientRect();
    let spot: DropSpot | null = null;
    d.folder = null;
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
      const els = [...this.body.querySelectorAll<HTMLElement>('.fn-pgl-row')];
      // Over the middle of a folder's line (not its own folder): dropped, the page moves into that folder, last (PT5).
      const over = this.deps.movePages ? els.find((el) => {
        if (el.dataset.kind !== 'folder') return false;
        const rect = el.getBoundingClientRect();
        return y >= rect.top + rect.height / 4 && y <= rect.bottom - rect.height / 4;
      }) : undefined;
      if (over && over.dataset.path !== undefined && over.dataset.path !== dirOf(d.row.path)) d.folder = over.dataset.path;
      let gap = els.length;
      for (let i = 0; i < els.length; i++) {
        const rect = els[i].getBoundingClientRect();
        if (y < rect.top + rect.height / 2) { gap = i; break; }
      }
      if (d.folder === null) spot = dropSpot(d.rows, d.files, d.row.path, gap, d.row.depth + Math.round((x - d.x) / d.step));
    }
    d.spot = spot;
    this.showBar(spot);
    for (const el of this.body.querySelectorAll<HTMLElement>('.fn-pgl-row[data-kind="folder"]')) el.classList.toggle('fn-pgl-target', d.folder !== null && el.dataset.path === d.folder);
  }

  private showBar(spot: DropSpot | null): void {
    if (!spot) { this.bar.style.display = 'none'; return; }
    const els = this.body.querySelectorAll<HTMLElement>('.fn-pgl-row');
    const last = els.length - 1;
    const rect = spot.gap <= last ? els[spot.gap]?.getBoundingClientRect() : els[last]?.getBoundingClientRect();
    const root = this.root.getBoundingClientRect();
    const box = this.body.getBoundingClientRect();
    if (!rect) { this.bar.style.display = 'none'; return; }
    const y = spot.gap <= last ? rect.top : rect.bottom;
    const left = 4 + spot.depth * 16;
    Object.assign(this.bar.style, {
      display: 'block', left: `${left}px`, width: `${Math.max(12, root.width - left - 8)}px`,
      top: `${Math.max(box.top, Math.min(box.bottom, y)) - root.top - 1}px`,
    });
  }

  private dragUp(e: PointerEvent): void {
    if (this.hold?.id === e.pointerId) { this.hold.press.cancel(); this.hold = null; } // (lifted before the hold was over: a tap)
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.started) { this.drag = null; return; }
    d.at = { x: e.clientX, y: e.clientY };
    this.dragSpot();
    const spot = d.spot;
    const r = d.row;
    const folder = d.folder;
    const id = d.files.find((f) => f.path === r.path)?.id ?? '';
    this.endDrag();
    this.dragEnded = Date.now();
    if (folder !== null) { this.act(() => this.transfer({ mode: 'cut', path: r.path, id }, { dir: folder }).then(() => {})); return; }
    // The drop is written against the files as they are now (another device may have moved a page since the drag began).
    if (spot && spot.writes.length > 0) {
      this.act(async () => {
        const writes = dropWrites(this.now(), r.path, spot);
        if (writes && writes.length > 0) await this.writePlace(r, writes);
      });
    }
  }

  /** The drag is over (dropped, cancelled by Esc, or the list was drawn again): nothing is written. */
  private endDrag(repaint = true): void {
    this.hold?.press.cancel();
    this.hold = null;
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const doc = this.host.contentEl.ownerDocument;
    if (this.onKeyDrag) doc.removeEventListener('keydown', this.onKeyDrag, true);
    this.onKeyDrag = null;
    doc.defaultView?.clearInterval(this.scrollTimer);
    this.root.classList.remove('fn-pgl-dragging');
    this.body.querySelector('.fn-pgl-lifted')?.classList.remove('fn-pgl-lifted');
    for (const el of this.body.querySelectorAll('.fn-pgl-target')) el.classList.remove('fn-pgl-target');
    this.bar.style.display = 'none';
    if (d.started) { try { this.body.releasePointerCapture(d.id); } catch { /* it was let go */ } }
    if (this.late && repaint && this.renaming === null) this.paint(this.deps.path());
    this.late = false;
  }

  // ------------------------------------------------------------ the width

  /** Dragging the left edge of the list changes its width (kept on this device). */
  private grip(grip: HTMLElement): void {
    let drag: { id: number; x: number; w: number } | null = null;
    grip.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, w: this.root.offsetWidth };
      grip.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    grip.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      this.kept = { ...this.kept, width: clampWidth(drag.w + (drag.x - e.clientX), this.host.contentEl.clientWidth) };
      if (this.place()) this.deps.changed();
    });
    const end = (e: PointerEvent): void => {
      if (!drag || drag.id !== e.pointerId) return;
      drag = null;
      this.save('width');
    };
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }
}
