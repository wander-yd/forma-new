// The file list on the left of the app's window (docs/design/standalone-app.md section 13, step A2): the folder as a tree,
// every file in it unless the person hides its kind, several lines selected at once (Ctrl, Shift, the arrows), Display, and
// the buttons under it. It only shows and opens: nothing here moves, renames or deletes a file (that is A3).
// What the lines are and what is selected is calculated in tree.ts.

import { setIcon } from '../icons';
import { byFolder, dirOf, type Item, kindsIn, NOTHING, pressed, type Row, rowsOf, type Selection, stepped, stillThere, wholeFolder } from './tree';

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
    this.closeDisplay();
  }

  kept(): KeptList {
    return { open: [...this.open], hidden: [...this.hidden], system: this.system };
  }

  setItems(items: Item[] | null | undefined, more = false): void {
    this.items = items;
    this.more = more;
    this.folders = byFolder(items ?? []);
    this.draw();
    if (this.display) this.fillDisplay(this.display);
  }

  setCurrent(path: string | null): void {
    if (path === this.current) return;
    this.current = path;
    this.draw();
  }

  /** The folder the keys are in: of the selected folder itself, or of the selected file; null when nothing is. */
  cursorFolder(): string | null {
    const at = this.sel.cursor;
    if (at === null) return null;
    return this.rows.some((r) => r.kind === 'folder' && r.path === at) ? at : dirOf(at);
  }

  // ------------------------------------------------------------ the lines

  draw(): void {
    if (this.items === undefined) { this.list.replaceChildren(); return; }
    if (this.items === null) { this.words('Reading the folder…'); return; }
    this.rows = rowsOf(this.folders, { open: this.open, hidden: this.hidden, system: this.system, revealed: this.revealed });
    this.sel = stillThere(this.sel, this.rows);
    if (this.rows.length === 0) { this.words('This folder is empty.'); return; }
    this.list.replaceChildren(...this.rows.map((r) => this.row(r)));
    if (this.more) this.note('There are more files than are listed here.');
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
      el.appendChild(this.doc.createElement('span')).textContent = `${r.title} · `;
      const show = el.appendChild(this.doc.createElement('button'));
      show.type = 'button';
      show.textContent = 'Show';
      show.addEventListener('click', () => { this.revealed.add(r.path); this.draw(); });
      return el;
    }
    el.className = [
      'fw-row', r.kind === 'folder' ? 'fw-folder' : 'fw-file', r.path === this.current ? 'is-open' : '', this.sel.picked.has(r.path) ? 'is-picked' : '',
      this.sel.cursor === r.path ? 'is-cursor' : '', r.system ? 'is-system' : '',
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
    el.addEventListener('mousedown', (e) => { e.preventDefault(); this.list.focus({ preventScroll: true }); }); // (no words selected by Shift+click, no autoscroll by the middle button)
    el.addEventListener('click', (e) => {
      const keys = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
      this.sel = pressed(this.sel, this.rows, r.path, keys);
      if (keys.ctrl || keys.shift) { this.draw(); return; }
      if (folder) { this.toggle(r.path); return; }
      this.draw();
      if (e.detail <= 1) this.host.open(r.path, 'here'); // (a double click opens once)
    });
    el.addEventListener('auxclick', (e) => { if (e.button === 1 && !folder) { e.preventDefault(); this.host.open(r.path, 'new'); } });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.sel.picked.has(r.path)) { this.sel = pressed(this.sel, this.rows, r.path, {}); this.draw(); }
      this.host.menu({ path: r.path, dir: folder }, this.rows.flatMap((x) => (x.kind !== 'hidden' && this.sel.picked.has(x.path) ? [x.path] : [])), e);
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
    const ctrl = e.ctrlKey || e.metaKey;
    const at = this.rows.find((r) => r.kind !== 'hidden' && r.path === this.sel.cursor) as Extract<Row, { kind: 'file' | 'folder' }> | undefined;
    const move = (by: 1 | -1): void => { this.sel = stepped(this.sel, this.rows, by, e.shiftKey); this.draw(); this.showCursor(); };
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') move(e.key === 'ArrowDown' ? 1 : -1);
    else if (ctrl && e.key.toLowerCase() === 'a') { this.sel = wholeFolder(this.sel, this.rows); this.draw(); }
    else if (e.key === 'ArrowRight' && at?.kind === 'folder') { if (at.open) move(1); else this.toggle(at.path); }
    else if (e.key === 'ArrowLeft' && at) {
      if (at.kind === 'folder' && at.open) this.toggle(at.path);
      else if (dirOf(at.path) !== '') { this.sel = pressed(this.sel, this.rows, dirOf(at.path), {}); this.draw(); this.showCursor(); }
    } else if (e.key === 'Enter' && at) { if (at.kind === 'folder') this.toggle(at.path); else this.host.open(at.path, ctrl ? 'new' : 'here'); }
    else if (e.key === 'Escape') { if (this.sel.picked.size > 1 && this.sel.cursor !== null) { this.sel = pressed(this.sel, this.rows, this.sel.cursor, {}); this.draw(); } else this.host.leave(); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private showCursor(): void {
    this.list.querySelector('.is-cursor')?.scrollIntoView({ block: 'nearest' });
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
