// The page list on the right of a space (docs/design/page-tree.md, PT2): the Forma files of this file's folder, subpages
// indented under their page, folders folded, the open page bold, long names cut with "…". Read only: a click opens a page,
// nothing is written to a file. A desktop only (the phone's list is PT6). What is shown and kept is src/pagelist.ts; the
// tree itself is src/pagetree.ts.
//
// The list stands at the right edge of the space and the map lies beside it: the map's drawing is as wide as what the list leaves
// (the svg), and the minimap, the scroll bar and the add buttons keep clear of it through the CSS length --fn-list-w on the space.

import { ensureNoteStyles } from '../note/css';
import { KEPT_KEY, LIST_WIDTH, clampWidth, dirName, keptText, parentDir, readKept, shownRows, startsOpen, type Kept } from '../pagelist';
import { toggled, type PageFile, type Row } from '../pagetree';
import type { KeyValue } from '../space/viewmemory';
import type { MapHost } from './host';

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
}

/** The dir a path is in. */
const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

export class PageList {
  private readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly up: HTMLButtonElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly tab: HTMLButtonElement;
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
  private readonly stop: () => void;

  constructor(private readonly host: MapHost, private readonly deps: PageListDeps) {
    const doc = host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    this.kept = readKept(deps.memory.get(KEPT_KEY));
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] => {
      const el = doc.createElement(tag);
      el.className = cls;
      parent?.appendChild(el);
      return el;
    };
    this.root = make('div', 'fn-pgl');
    this.root.style.display = 'none';
    this.head = make('div', 'fn-pgl-head', this.root);
    this.up = make('button', 'fn-pgl-btn', this.head);
    this.up.type = 'button';
    this.up.title = 'Up one folder';
    this.up.setAttribute('aria-label', 'Up one folder');
    host.platform.icon(this.up, 'arrow-up');
    this.title = make('div', 'fn-pgl-title', this.head);
    const close = make('button', 'fn-pgl-btn', this.head);
    close.type = 'button';
    close.title = 'Hide pages';
    close.setAttribute('aria-label', 'Hide pages');
    close.dataset.fnPgl = 'hide';
    host.platform.icon(close, 'panel-right-close');
    this.body = make('div', 'fn-pgl-body', this.root);
    this.body.setAttribute('role', 'tree');
    const grip = make('div', 'fn-pgl-grip', this.root);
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
    for (const el of [this.root, this.tab]) {
      for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'click', 'dblclick', 'contextmenu', 'wheel', 'copy', 'cut', 'paste']) el.addEventListener(t, (e) => e.stopPropagation());
    }
    this.up.addEventListener('click', () => this.goUp());
    close.addEventListener('click', () => this.setOpen(false));
    this.tab.addEventListener('click', () => this.setOpen(true));
    this.body.addEventListener('click', (e) => this.click(e, false));
    this.body.addEventListener('auxclick', (e) => { if (e.button === 1) this.click(e, true); });
    this.body.addEventListener('keydown', (e) => this.key(e));
    this.grip(grip);
    this.stop = deps.watch(() => this.reloadSoon());
  }

  /** The list and its tab go for good. */
  destroy(): void {
    this.stop();
    this.host.contentEl.ownerDocument.defaultView?.clearTimeout(this.timer);
    this.host.contentEl.style.removeProperty('--fn-list-w');
    this.host.svg.style.width = '100%';
    this.root.remove();
    this.tab.remove();
  }

  /** Is [target] in the list (the map's own keys leave it alone)? */
  has(target: EventTarget | null): boolean {
    return !!target && (this.root.contains(target as Node) || this.tab.contains(target as Node)); // not instanceof: a pop-out window has its own classes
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
    if (!win || !this.opened || this.host.platform.isPhone) return;
    win.clearTimeout(this.timer);
    this.timer = win.setTimeout(() => { void this.reload(); }, ms);
  }

  /** Reads what changed and draws the list. The list shows once everything has been read the first time (no list that then reorders). */
  private async reload(): Promise<void> {
    if (!this.shown) return;
    const seq = ++this.seq;
    const now = this.deps.filesNow();
    if (this.files !== null || now.every((f) => f.id !== '' || !/\.forma$/i.test(f.path))) this.draw(now);
    let all: PageFile[];
    try { all = await this.deps.files(); } catch { if (seq === this.seq) this.draw(this.deps.filesNow()); return; } // (what is known by name, not nothing)
    if (seq === this.seq) this.draw(all);
  }

  private draw(files: PageFile[]): void {
    this.files = files;
    const path = this.deps.path();
    if (this.at !== path) { this.at = path; this.dir = path === null ? '' : dirOf(path); }
    const shown = shownRows(files, this.dir, this.kept.fold, this.reveal ? path : null);
    if (this.reveal && files.length > 0) {
      this.reveal = false;
      if (shown.fold !== this.kept.fold) { this.kept = { ...this.kept, fold: shown.fold }; this.save('fold'); }
    }
    this.rows = shown.rows;
    this.paint(path);
  }

  private paint(path: string | null): void {
    const doc = this.host.contentEl.ownerDocument;
    this.title.textContent = dirName(this.dir);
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
      row.className = 'fn-pgl-row' + (r.kind === 'folder' ? ' fn-pgl-folder' : '') + (r.kind === 'xmind' ? ' fn-pgl-xmind' : '') + (r.kind !== 'folder' && r.path === path ? ' fn-pgl-cur' : '');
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
    const el = this.rowOf(e);
    const r = el ? this.rows.find((x) => x.key === el.dataset.key) : undefined;
    if (!r) return;
    const t = e.target as Node;
    const onArrow = t.instanceOf(Element) && !!t.closest('[data-fn-arrow]');
    if (r.kind === 'folder' || (onArrow && r.hasKids)) { if (!aux) this.fold(r); return; }
    this.openRow(r, aux || e.ctrlKey || e.metaKey);
  }

  private openRow(r: Row, newTab: boolean): void {
    if (r.path === this.deps.path() && !newTab) return;
    this.deps.open(r.path, newTab);
  }

  private fold(r: Row): void {
    this.kept = { ...this.kept, fold: toggled(this.kept.fold, r) };
    this.save('fold');
    this.dirty();
  }

  /** Draws again from the files already read (a fold changed). */
  private dirty(): void {
    if (this.files === null) return;
    const shown = shownRows(this.files, this.dir, this.kept.fold, null);
    this.rows = shown.rows;
    this.paint(this.deps.path());
  }

  private goUp(): void {
    const above = parentDir(this.dir);
    if (above === null) return;
    this.dir = above;
    this.reveal = true;
    this.scrollToCurrent = true;
    if (this.files) this.draw(this.files);
  }

  // ------------------------------------------------------------ the keys of the list

  private focusRow(i: number): void {
    const rows = this.body.querySelectorAll<HTMLElement>('.fn-pgl-row');
    const row = rows[Math.max(0, Math.min(rows.length - 1, i))];
    row?.focus();
    if (row) this.scrollIn(row);
  }

  private key(e: KeyboardEvent): void {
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

  /** Folds or unfolds [r] by a key: the row keeps the focus. */
  private foldKeep(r: Row): void {
    this.fold(r);
    this.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(r.key)}"]`)?.focus({ preventScroll: true });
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
