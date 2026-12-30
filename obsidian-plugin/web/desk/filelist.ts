// The file list on the left of the app's window (docs/design/standalone-app.md section 13, step A2): the folder as a tree,
// every file in it unless the person hides its kind, several lines selected at once (Ctrl, Shift, the arrows), Display, and
// the buttons under it. A name is typed in its line, and lines are dragged to a folder or cut and pasted (A3b); what is then
// done with the files is not here (filework.ts). What the lines are and what is selected is calculated in tree.ts.

import { setIcon } from '../icons';
import { movedPath } from '../../src/store/saves';
import { type DropEntry, hasFiles, takeDropped } from './dropped';
import { byFolder, dirOf, isSystem, type Item, kindOf, kindsIn, nameOf, NOTHING, pressed, type Row, rowsOf, type Selection, stepped, stillThere, wholeFolder } from './tree';

export interface FileListHost {
  /** A file was picked: [how] says in which tab. */
  open(path: string, how: 'here' | 'new'): void;
  /** A right click on the selected lines; [on] is the line pressed. */
  menu(on: { path: string; dir: boolean }, picked: string[], at: MouseEvent): void;
  quickSwitch(): void;
  newMenu(at: MouseEvent): void;
  chooseFolder(): void;
  /** Escape in the list: the keys go back to the map. */
  leave(): void;
  timings(): void;
  /** What of the list is kept on this device changed: open folders, hidden kinds, System files. */
  keep(): void;
  /** "System files" was switched: the folder is read again. */
  rescan(): void;
  /** Files can be renamed and moved here. */
  readonly canMove: boolean;
  /** [path] is to be called [typed]; resolves with words when it cannot be. */
  rename(path: string, typed: string): Promise<string | null>;
  /** [paths] go into the folder [into] ('' the top). */
  move(paths: string[], into: string): void;
  remove(paths: string[]): void;
  /** What another program had was dropped, for the folder [into]. */
  bring(entries: DropEntry[], into: string): void;
  undo(): void;
  say(message: string): void;
}

/** What of the list is kept on this device. */
export interface KeptList { open: string[]; hidden: string[]; system: boolean }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export class FileList {
  private readonly doc: Document;
  private readonly footer: HTMLElement;
  private display: HTMLElement | null = null;
  /** null: the folder is being read; undefined: there is no folder. */
  private items: Item[] | null | undefined;
  private folders = new Map<string, Item[]>();
  private more = false;
  private rows: Row[] = [];
  private sel: Selection = NOTHING;
  private readonly open = new Set<string>();
  private readonly hidden = new Set<string>();
  private readonly revealed = new Set<string>();
  system = false;
  /** The file in the tab in front. */
  private current: string | null = null;
  /** Ctrl+X: these wait for Ctrl+V. */
  private cut = new Set<string>();
  /** The line whose name is being typed; the list is not drawn anew under it. */
  private naming: string | null = null;
  /** The line whose name is typed as soon as it is there (a folder just made). */
  private toName: string | null = null;
  /** Lines are being dragged, and the folder they would go into, null when there is none under the mouse. */
  private drag: { paths: string[]; into: string | null } | null = null;
  /** The press that ended a drag is no click. */
  private dragged = false;

  /**
   * [aside]: the column; [list]: the element in it that holds the lines. [version]: the words under the list and what they
   * say when the mouse rests on them.
   */
  constructor(aside: HTMLElement, private readonly list: HTMLElement, private readonly host: FileListHost, version: { text: string; about: string }) {
    this.doc = aside.ownerDocument;
    const find = this.button('fw-find', 'search', 'Quick switch', () => host.quickSwitch());
    const hint = find.appendChild(this.doc.createElement('span'));
    hint.className = 'fw-hint';
    hint.textContent = 'Ctrl+O';
    aside.insertBefore(find, list);
    this.footer = aside.appendChild(this.doc.createElement('div'));
    this.footer.className = 'fw-foot';
    this.footer.appendChild(this.button('fw-new', 'file-plus', 'New…', (e) => host.newMenu(e)));
    this.footer.appendChild(this.button('fw-display-btn', 'list-checks', 'Display', () => this.toggleDisplay()));
    this.footer.appendChild(this.button('fw-open-btn', 'folder-input', 'Open folder', () => host.chooseFolder()));
    const about = this.footer.appendChild(this.button('fw-version fw-timing-btn', '', version.text, () => host.timings()));
    about.title = `${version.about}\nPress for the timings.`;
    list.tabIndex = 0;
    list.setAttribute('role', 'tree');
    list.setAttribute('aria-multiselectable', 'true');
    list.addEventListener('keydown', (e) => this.key(e));
    list.addEventListener('mousedown', (e) => { if (e.button === 0) this.down(); }, true);
    list.addEventListener('click', () => { this.pressing = false; }, true);
    this.takesDrops();
  }

  private button(cls: string, icon: string, label: string, run: (e: MouseEvent) => void): HTMLButtonElement {
    const b = this.doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.title = label;
    if (icon) {
      const i = b.appendChild(this.doc.createElement('span'));
      i.className = 'fw-row-icon';
      setIcon(i, icon);
    }
    const t = b.appendChild(this.doc.createElement('span'));
    t.className = 'fw-row-text';
    t.textContent = label;
    b.addEventListener('click', run);
    return b;
  }

  // ------------------------------------------------------------ what it is told

  /** What is kept of the list, as of last time. */
  restore(kept: unknown): void {
    const v = (kept ?? {}) as Partial<KeptList>;
    for (const [set, from] of [[this.open, v.open], [this.hidden, v.hidden]] as const) {
      set.clear();
      for (const x of strings(from)) set.add(x);
    }
    this.system = v.system === true;
    this.revealed.clear();
    this.sel = NOTHING;
    this.cut.clear();
    this.naming = this.toName = null;
    this.closeDisplay();
  }

  kept(): KeptList {
    return { open: [...this.open], hidden: [...this.hidden], system: this.system };
  }

  /** Is the kind of the file [path] shown (Display)? */
  shows(path: string): boolean { return !this.hidden.has(kindOf(nameOf(path)).key); }

  setItems(items: Item[] | null | undefined, more = false): void {
    this.items = items;
    this.more = more;
    this.folders = byFolder(items ?? []);
    this.draw();
    if (this.display) this.fillDisplay(this.display);
  }

  /** The file or folder [from] is [to] now: the list shows it there, as it showed it before. */
  moved(from: string, to: string): void {
    const now = (path: string): string => movedPath(path, from, to) ?? path;
    for (const set of [this.open, this.revealed, this.cut]) {
      const all = [...set];
      set.clear();
      for (const p of all) set.add(now(p));
    }
    const at = (p: string | null): string | null => (p === null ? null : now(p));
    if (this.drag) this.drag = { paths: this.drag.paths.map(now), into: at(this.drag.into) };
    this.naming = at(this.naming);
    this.toName = at(this.toName);
    this.sel = { picked: new Set([...this.sel.picked].map(now)), anchor: at(this.sel.anchor), cursor: at(this.sel.cursor) };
    // (A line that is pressed just now is not drawn anew before its click, which is about the file as it is called by then.)
    for (const r of this.rows) r.path = now(r.path);
    for (const line of this.list.querySelectorAll<HTMLElement>('.fw-row')) line.dataset.path = now(line.dataset.path!);
    if (this.items) this.setItems(this.items.map((i) => ({ ...i, path: now(i.path) })), this.more);
  }

  /** The folder a new file or a pasted one goes into: the one the cursor is on, or is in. */
  private get here(): string {
    const at = this.at;
    return at === undefined ? '' : at.kind === 'folder' ? at.path : dirOf(at.path);
  }

  private get at(): Extract<Row, { kind: 'file' | 'folder' }> | undefined {
    return this.rows.find((r) => r.kind !== 'hidden' && r.path === this.sel.cursor) as Extract<Row, { kind: 'file' | 'folder' }> | undefined;
  }

  setCurrent(path: string | null): void {
    if (path === this.current) return;
    this.current = path;
    this.draw();
  }

  // ------------------------------------------------------------ the lines

  draw(): void {
    if (this.items === undefined) { this.list.replaceChildren(); return; }
    if (this.items === null) { this.words('Reading the folder…'); return; }
    if (this.naming !== null) return; // (drawn when the name is typed)
    if (this.pressing && !this.drag) { this.late = true; return; } // (the line that is pressed has to be there still for its click)
    this.rows = rowsOf(this.folders, { open: this.open, hidden: this.hidden, system: this.system, revealed: this.revealed });
    this.sel = stillThere(this.sel, this.rows);
    if (this.rows.length === 0) { this.words('This folder is empty.'); return; }
    this.list.replaceChildren(...this.rows.map((r) => this.row(r)));
    if (this.more) this.note('There are more files than are listed here.');
    if (this.drag) this.showDrop();
    if (this.toName !== null && this.lineOf(this.toName)) this.type(this.toName);
  }

  private words(text: string): void {
    this.list.replaceChildren();
    this.note(text);
  }

  private note(text: string): void {
    const p = this.list.appendChild(this.doc.createElement('div'));
    p.className = 'fw-note';
    p.textContent = text;
  }

  private row(r: Row): HTMLElement {
    const el = this.doc.createElement('div');
    el.style.paddingLeft = `${8 + r.depth * 16}px`;
    if (r.kind === 'hidden') {
      el.className = 'fw-hidden';
      el.dataset.into = r.path;
      el.appendChild(this.doc.createElement('span')).textContent = `${r.title} · `;
      const show = el.appendChild(this.doc.createElement('button'));
      show.type = 'button';
      show.textContent = 'Show';
      show.addEventListener('click', () => { this.revealed.add(r.path); this.draw(); });
      return el;
    }
    el.className = [
      'fw-row', r.kind === 'folder' ? 'fw-folder' : 'fw-file', r.path === this.current ? 'is-open' : '', this.sel.picked.has(r.path) ? 'is-picked' : '',
      this.sel.cursor === r.path ? 'is-cursor' : '', r.system ? 'is-system' : '', [...this.cut].some((c) => movedPath(r.path, c, c) !== null) ? 'is-cut' : '',
    ].filter(Boolean).join(' ');
    el.dataset.path = r.path;
    el.setAttribute('role', 'treeitem');
    el.setAttribute('aria-selected', String(this.sel.picked.has(r.path)));
    el.setAttribute('aria-level', String(r.depth + 1));
    if (r.kind === 'folder') el.setAttribute('aria-expanded', String(r.open));
    const icon = el.appendChild(this.doc.createElement('span'));
    icon.className = 'fw-row-icon';
    if (r.kind === 'folder') setIcon(icon, r.open ? 'chevron-down' : 'chevron-right');
    const title = el.appendChild(this.doc.createElement('span'));
    title.className = 'fw-row-text';
    title.textContent = r.title;
    title.title = r.path;
    if (r.badge) {
      const badge = el.appendChild(this.doc.createElement('span'));
      badge.className = 'fw-badge';
      badge.textContent = r.badge;
    }
    const folder = r.kind === 'folder';
    el.addEventListener('mousedown', (e) => { // (no words selected by Shift+click, no autoscroll by the middle button)
      e.preventDefault();
      this.list.focus({ preventScroll: true });
      if (e.button === 0 && !r.system && !e.shiftKey && !e.ctrlKey && !e.metaKey) this.press(r, e);
    });
    el.addEventListener('click', (e) => {
      if (this.dragged) return;
      const keys = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
      this.sel = pressed(this.sel, this.rows, r.path, keys);
      // Where words were being typed on a map, the map took the keys back as that ended, and Ctrl+X and Delete would be for a Node.
      if (keys.ctrl || keys.shift || folder) this.list.focus({ preventScroll: true });
      if (keys.ctrl || keys.shift) { this.draw(); return; }
      if (folder) { this.toggle(r.path); return; }
      this.draw();
      if (e.detail <= 1) this.host.open(r.path, 'here'); // (a double click opens once)
    });
    el.addEventListener('auxclick', (e) => { if (e.button === 1 && !folder) { e.preventDefault(); this.host.open(r.path, 'new'); } });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.sel.picked.has(r.path)) { this.sel = pressed(this.sel, this.rows, r.path, {}); this.draw(); }
      this.host.menu({ path: r.path, dir: folder }, this.picked(), e);
    });
    return el;
  }

  private toggle(path: string): void {
    if (!this.open.delete(path)) this.open.add(path);
    this.draw();
    this.host.keep();
  }

  private key(e: KeyboardEvent): void {
    if (e.altKey || e.isComposing) return;
    const ctrl = e.ctrlKey || e.metaKey, { at } = this;
    const letter = ctrl && !e.shiftKey && this.host.canMove ? e.key.toLowerCase() : '';
    const move = (by: 1 | -1): void => { this.sel = stepped(this.sel, this.rows, by, e.shiftKey); this.draw(); this.showCursor(); };
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') move(e.key === 'ArrowDown' ? 1 : -1);
    else if (ctrl && e.key.toLowerCase() === 'a') { this.sel = wholeFolder(this.sel, this.rows); this.draw(); }
    else if (e.key === 'ArrowRight' && at?.kind === 'folder') { if (at.open) move(1); else this.toggle(at.path); }
    else if (e.key === 'ArrowLeft' && at) {
      if (at.kind === 'folder' && at.open) this.toggle(at.path);
      else if (dirOf(at.path) !== '') { this.sel = pressed(this.sel, this.rows, dirOf(at.path), {}); this.draw(); this.showCursor(); }
    } else if (e.key === 'Enter' && at) { if (at.kind === 'folder') this.toggle(at.path); else this.host.open(at.path, ctrl ? 'new' : 'here'); }
    else if (e.key === 'F2' && at) this.rename(at.path);
    else if (e.key === 'Delete' && !e.repeat && this.host.canMove && this.picked().length > 0) this.host.remove(this.picked().filter((p) => !isSystem(p)));
    else if (letter === 'x' && this.sel.picked.size > 0) { this.cut = new Set(this.picked()); this.draw(); }
    else if (letter === 'v' && this.cut.size > 0) this.paste();
    else if (letter === 'z' && !e.repeat) this.host.undo();
    else if (e.key === 'Escape' && this.cut.size > 0) { this.cut.clear(); this.draw(); }
    else if (e.key === 'Escape') { if (this.sel.picked.size > 1 && this.sel.cursor !== null) { this.sel = pressed(this.sel, this.rows, this.sel.cursor, {}); this.draw(); } else this.host.leave(); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private showCursor(): void {
    this.list.querySelector('.is-cursor')?.scrollIntoView({ block: 'nearest' });
  }

  /** The selected lines, in order. */
  private picked(): string[] {
    return this.rows.flatMap((r) => (r.kind !== 'hidden' && this.sel.picked.has(r.path) ? [r.path] : []));
  }

  private paste(): void {
    const paths = [...this.cut];
    this.cut.clear();
    this.draw();
    this.host.move(paths, this.here);
  }

  // ------------------------------------------------------------ a name typed in its line

  private lineOf(path: string): HTMLElement | null {
    return this.list.querySelector<HTMLElement>(`.fw-row[data-path="${CSS.escape(path)}"]`);
  }

  /** The keys are the list's: Ctrl+Z after something done from its menu is for the files, not for a Node. */
  takeKeys(): void { this.list.focus({ preventScroll: true }); }

  /** The name of [path] is typed in its line, also when that line is still to come. */
  rename(path: string): void {
    if (!this.host.canMove || this.naming !== null) return;
    for (let d = dirOf(path); d !== ''; d = dirOf(d)) this.open.add(d);
    this.toName = path;
    this.draw();
  }

  private type(path: string): void {
    this.toName = null;
    const line = this.lineOf(path), title = line?.querySelector<HTMLElement>('.fw-row-text');
    const row = this.rows.find((r) => r.kind !== 'hidden' && r.path === path);
    if (!line || !title || row?.kind === 'hidden' || row?.system !== false) return;
    this.sel = pressed(this.sel, this.rows, path, {});
    this.naming = path;
    const input = this.doc.createElement('input');
    input.type = 'text';
    input.className = 'fw-name';
    input.value = row.title;
    input.setAttribute('aria-label', 'Name');
    title.replaceWith(input);
    let over = false;
    const end = (back: boolean): void => {
      over = true;
      this.naming = null;
      input.replaceWith(title);
      this.draw();
      if (back) this.list.focus({ preventScroll: true });
    };
    const give = async (left: boolean): Promise<void> => {
      if (over) return;
      if (input.value.trim() === row.title) { end(!left); return; }
      over = true;
      input.readOnly = true;
      const wrong = await this.host.rename(this.naming ?? path, input.value).catch((e: Error) => e.message);
      if (this.naming === null || !input.isConnected) return; // (another folder is open by now)
      if (wrong !== null) this.host.say(wrong);
      if (wrong === null || left) { end(!left); return; }
      over = false;
      input.readOnly = false;
      input.focus();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // (the arrows, Ctrl+A and Ctrl+Z are the box's here)
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); void give(false); } else if (e.key === 'Escape') { e.preventDefault(); if (!over) end(true); }
    });
    input.addEventListener('blur', () => void give(true));
    for (const type of ['mousedown', 'click', 'contextmenu', 'auxclick']) input.addEventListener(type, (e) => e.stopPropagation());
    input.focus();
    input.select();
    line.scrollIntoView({ block: 'nearest' });
  }

  // ------------------------------------------------------------ dragging lines to a folder

  /** The mouse is down on the list, and it is to be drawn anew when that is over. */
  private pressing = false;
  private late = false;

  private readonly down = (): void => {
    const { doc } = this, win = doc.defaultView ?? window;
    const up = (): void => {
      doc.removeEventListener('mouseup', up, true);
      win.removeEventListener('blur', up);
      win.setTimeout(() => { // (after the click)
        this.pressing = false;
        if (this.late) { this.late = false; this.draw(); }
      }, 0);
    };
    this.pressing = true;
    doc.addEventListener('mouseup', up, true);
    win.addEventListener('blur', up);
  };

  /** The mouse is over the list with something to go in: the folder under it (null: none), what is near the edges scrolls, and a closed folder it rests on opens. */
  private hover(e: MouseEvent, scrolls: { by: number }): string | null {
    const { doc } = this, win = doc.defaultView ?? window;
    const box = this.list.getBoundingClientRect(), over = doc.elementFromPoint(e.clientX, e.clientY);
    scrolls.by = e.clientY < box.top + 24 ? -8 : e.clientY > box.bottom - 24 ? 8 : 0;
    const line = over?.closest<HTMLElement>('.fw-row'), folder = line?.classList.contains('fw-folder') ? line.dataset.path! : null;
    if (folder !== this.under) {
      this.under = folder;
      win.clearTimeout(this.rest);
      if (folder !== null && !this.open.has(folder)) this.rest = win.setTimeout(() => { this.open.add(folder); this.draw(); this.host.keep(); }, 700);
    }
    return !over || !this.list.contains(over) ? null
      : folder ?? (line?.dataset.path !== undefined ? dirOf(line.dataset.path) : over.closest<HTMLElement>('.fw-hidden')?.dataset.into ?? '');
  }

  /** The folder the mouse rests on while something is dragged, and the wait until it opens. */
  private under: string | null = null;
  private rest = 0;
  private hoverEnds(): void {
    (this.doc.defaultView ?? window).clearTimeout(this.rest);
    this.under = null;
  }

  /** Files from another program are dropped on the folder under the mouse. */
  private takesDrops(): void {
    const { list } = this, win = this.doc.defaultView ?? window, scrolls = { by: 0 };
    let scroll = 0;
    const end = (): void => {
      if (!scroll) return;
      win.clearInterval(scroll);
      scroll = 0;
      this.hoverEnds();
      this.drag = null;
      this.showDrop();
    };
    const over = (e: DragEvent): void => {
      if (!hasFiles(e.dataTransfer) || !this.host.canMove || !this.items || this.naming !== null) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
      scroll ||= win.setInterval(() => { list.scrollTop += scrolls.by; }, 30);
      this.drag = { paths: [], into: this.hover(e, scrolls) };
      this.showDrop();
    };
    list.addEventListener('dragenter', over);
    list.addEventListener('dragover', over);
    list.addEventListener('dragleave', (e) => { if (!list.contains(e.relatedTarget as Node | null)) end(); });
    // (A line that was drawn anew under the mouse does not tell that the mouse left it.)
    for (const type of ['dragenter', 'dragover'] as const) this.doc.addEventListener(type, (e) => { if (!list.contains(e.target as Node)) end(); }, true);
    list.addEventListener('drop', (e) => {
      if (!scroll) return;
      e.preventDefault();
      const into = this.hover(e, scrolls), entries = takeDropped(e.dataTransfer!);
      end();
      if (into === null || entries.length === 0) return;
      list.focus({ preventScroll: true }); // (Ctrl+Z is for the files)
      this.host.bring(entries, into);
    });
  }

  /** The mouse went down on the line [on]: moved with it, the line (with the others selected, if it is one of them) is dragged. */
  private press(on: Row, down: MouseEvent): void {
    if (!this.host.canMove || this.naming !== null) return;
    const { doc } = this, win = doc.defaultView ?? window;
    const scrolls = { by: 0 };
    let ghost: HTMLElement | null = null, scroll = 0;
    const move = (e: MouseEvent): void => {
      if (!ghost) {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return;
        if (!this.sel.picked.has(on.path)) this.sel = pressed(this.sel, this.rows, on.path, {});
        const paths = this.picked().filter((p) => !isSystem(p));
        ghost = this.doc.body.appendChild(doc.createElement('div'));
        ghost.className = 'fw-drag';
        ghost.textContent = paths.length === 1 ? nameOf(paths[0]) : `${paths.length} selected`;
        this.drag = { paths, into: null };
        this.draw();
        scroll = win.setInterval(() => { this.list.scrollTop += scrolls.by; }, 30);
      }
      ghost.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 8}px)`;
      const at = this.hover(e, scrolls);
      // (Let go over itself, or in itself: a hand that slipped while it pressed.)
      this.drag!.into = at !== null && this.drag!.paths.some((p) => movedPath(at, p, p) !== null) ? null : at;
      this.showDrop();
    };
    const end = (drop: boolean): void => {
      doc.removeEventListener('mousemove', move, true);
      doc.removeEventListener('mouseup', up, true);
      doc.removeEventListener('keydown', key, true);
      win.removeEventListener('blur', off);
      win.clearInterval(scroll);
      this.hoverEnds();
      if (!ghost) return;
      ghost.remove();
      const { paths, into } = this.drag!;
      this.drag = null;
      this.showDrop();
      this.dragged = true;
      win.setTimeout(() => { this.dragged = false; }, 0);
      this.draw();
      if (drop && into !== null) this.host.move(paths, into);
    };
    const up = (): void => end(true), off = (): void => end(false);
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' && ghost) { e.preventDefault(); e.stopPropagation(); end(false); } };
    doc.addEventListener('mousemove', move, true);
    doc.addEventListener('mouseup', up, true);
    doc.addEventListener('keydown', key, true);
    win.addEventListener('blur', off);
  }

  /** Where the dragged lines would go: that folder's line, or the whole list for the top. */
  private showDrop(): void {
    const into = this.drag?.into ?? null;
    for (const el of this.list.querySelectorAll('.is-drop')) el.classList.remove('is-drop');
    this.list.classList.toggle('is-drop', into === '');
    if (into) this.lineOf(into)?.classList.add('is-drop');
  }

  // ------------------------------------------------------------ Display

  private readonly outside = (e: Event): void => {
    const on = e.target as Node;
    if (!this.display?.contains(on) && !(on as Element).closest?.('.fw-display-btn')) this.closeDisplay();
  };

  private readonly escape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.closeDisplay();
  };

  private closeDisplay(): void {
    if (!this.display) return;
    this.display.remove();
    this.display = null;
    this.doc.removeEventListener('pointerdown', this.outside, true);
    this.doc.removeEventListener('keydown', this.escape, true);
  }

  private toggleDisplay(): void {
    if (this.display) { this.closeDisplay(); return; }
    const panel = this.doc.createElement('div');
    panel.className = 'fw-display';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Display');
    this.fillDisplay(panel);
    this.footer.appendChild(panel);
    this.display = panel;
    this.doc.addEventListener('pointerdown', this.outside, true);
    this.doc.addEventListener('keydown', this.escape, true);
  }

  private fillDisplay(panel: HTMLElement): void {
    panel.replaceChildren();
    const line = (label: string, count: number | null, on: boolean, set: (on: boolean) => void): void => {
      const row = panel.appendChild(this.doc.createElement('label'));
      row.className = 'fw-check';
      const box = row.appendChild(this.doc.createElement('input'));
      box.type = 'checkbox';
      box.checked = on;
      box.addEventListener('change', () => set(box.checked));
      row.appendChild(this.doc.createElement('span')).textContent = label;
      if (count !== null) {
        const n = row.appendChild(this.doc.createElement('span'));
        n.className = 'fw-count';
        n.textContent = String(count);
      }
    };
    for (const kind of kindsIn(this.items ?? [])) {
      line(kind.label, kind.count, !this.hidden.has(kind.key), (on) => {
        if (on) this.hidden.delete(kind.key); else this.hidden.add(kind.key);
        this.revealed.clear();
        this.draw();
        this.host.keep();
      });
    }
    panel.appendChild(this.doc.createElement('hr'));
    line('System files', null, this.system, (on) => { this.system = on; this.draw(); this.host.keep(); this.host.rescan(); });
    const all = panel.appendChild(this.doc.createElement('button'));
    all.type = 'button';
    all.textContent = 'Show all';
    all.addEventListener('click', () => {
      this.hidden.clear();
      this.draw();
      this.fillDisplay(panel);
      this.host.keep();
    });
  }
}
