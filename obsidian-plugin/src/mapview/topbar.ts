// The format bar fixed at the top of the Forma space (design top-toolbar.md, T1; OneNote's Home ribbon): undo and redo, the
// Style box, B I U S, the highlight with its colours, lists and indents, link, table, picture and file, and at the right
// end Recentre, Search and the fold. It floats over the top of the space and never pushes it, so opening, folding or
// resizing it moves nothing. Desktop only: a phone or tablet types its notes in the note page, with a format bar above the keyboard.
//
// The buttons work on whatever note editor has the keys (a note box, a board card, a Sprint subtask: all NoteEditor); with
// none (a Node title is a plain text box, or nothing is typed) they are grey, and undo, redo, Recentre and Search still
// work. A press on the bar never takes the focus from the text, so the caret and the selection stay where they were.
// What each button does is note/pm/topbar.ts; the narrow-bar rule is ui/overflow.ts.

import { closeHistory, redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import type { EditorView } from 'prosemirror-view';
import type { NoteEditor } from '../note/editor';
import { highlightGrid } from '../note/palette';
import { inCell, insertSum, insertTable, setFill, TABLE_ACTIONS, TableAction } from '../note/pm/table-tools';
import { DROP_ORDER, STYLES, TOP_BUTTONS, TopButton, setHeading, styleLabel, tableAt, topFormatAt } from '../note/pm/topbar';
import { highlightColourAt, lastHighlight, rememberHighlight, setHighlight } from '../note/pm/selection-tools';
import { ensureNoteStyles } from '../note/css';
import { calcNote } from '../note/pm/formulas';
import { fillAtCaret, lastShade, rememberShade } from '../note/table-bar';
import { tableIcon } from '../note/tableicons';
import { Fill, fillLabel } from '../note/fill';
import { overflow } from '../ui/overflow';
import { keepIn } from '../ui/popup';
import { pickFiles } from '../ui/pick-files';
import type { MenuEntry } from '../viewhost';
import { MORE_HEAD, RECENTRE, REDO_BUTTON, SEARCH_BUTTON, UNDO_BUTTON } from '../menuitems';
import type { ContextItem, MapHost } from './host';
import { iconButton, pill, recentreLook, stopMapEvents } from './ui';
import { isPage } from '../page';

/** The part of the note editor the bar needs (the map's own, or the one a board's card lent). */
export type TopEditor = Pick<NoteEditor, 'view' | 'openLinkBox' | 'tableBar' | 'insertLines' | 'saveFiles' | 'focus' | 'watch'> & { readonly titleMode?: boolean };

/** What a Node's title has no use for (it has no lists, headings, indents, tables or file cards): grey while one is typed in. */
const NOT_IN_TITLE = new Set(['bullet', 'num', 'todo', 'outdent', 'indent', 'table', 'file']);

export interface TopBarDeps {
  /** The note editor that has the keys, or none. */
  editor(): TopEditor | null;
  /** The bar was shown or folded: the other bars at the top step aside or come back, and a reveal counts the bar. */
  changed(): void;
  /** The buttons for what is selected while no text is typed (empty: the bar stays the format bar, grey). */
  context(): ContextItem[];
  /** New note: an empty note box in the middle of the view, typed in at once. */
  newNote(): void;
  /** New Node: a floating Node in the middle of the view, typed in at once. */
  newNode(): void;
  /** More: what of the selection's right-click menu the buttons [shown] do not have, its top-left corner at [x], [y]. */
  more(x: number, y: number, shown: readonly ContextItem[]): void;
}

/** Remembered on this device: "off" while the bar is folded. */
const KEY = 'forma-top-bar';

/**
 * A grey button. Not `disabled`: a press on a disabled button gets no mouse events, so the browser would take the focus
 * from the text being typed; this one still stops the press, and does nothing.
 */
function off(b: HTMLButtonElement, grey: boolean): void {
  b.classList.toggle('fn-off', grey);
  b.setAttribute('aria-disabled', grey ? 'true' : 'false');
}

function folded(): boolean {
  try { return localStorage.getItem(KEY) === 'off'; } catch { return false; }
}

interface Control {
  id: string;
  el: HTMLButtonElement;
  label: string;
  /** What a click does (the bar's menu "⋯" runs it too). */
  fire(): void;
  /** In the Style box and the colours, which have no entry in the list of format buttons. */
  button?: TopButton;
}

export class TopBar {
  readonly dom: HTMLElement;
  private readonly doc: Document;
  private readonly mid: HTMLElement;
  /** The buttons of what is selected, shown in place of [mid] while no text is typed (owner choice 5, 2026-12-16). */
  private readonly ctxEl: HTMLElement;
  private ctxItems: ContextItem[] = [];
  private ctxKey = '';
  private ctxOn = false;
  /** The selection the open context menu was made for: a menu never stays open over another selection. */
  private ctxSel = '';
  private readonly menu: HTMLElement;
  private readonly more: HTMLButtonElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly style: HTMLButtonElement;
  private readonly swatch: HTMLElement;
  /** The group of table tools (design table-tools.md): there while the caret is in a table. */
  private readonly tbl: HTMLElement;
  private readonly tblSwatch: HTMLElement;
  /** "3 counted, 1 skipped" under the table's buttons. */
  private readonly calc: HTMLElement;
  private tblShown = false;
  private readonly expand: HTMLElement;
  /** The buttons that may be hidden when the bar is narrow, with their groups. */
  private readonly controls: Control[] = [];
  private readonly groups: { el: HTMLElement; ids: string[] }[] = [];
  /** The ids hidden behind "⋯" now, and the editor the bar watches. */
  private hidden: string[] = [];
  private watched: TopEditor | null = null;
  private unwatch: (() => void) | null = null;
  private resizer: ResizeObserver | null = null;
  private wasShown = false;
  /** Recentre, or Back to top on a page. */
  private centre!: HTMLButtonElement;
  private anchor: HTMLElement | null = null;
  /** Escape closes the open menu and nothing else (the note stays open). */
  private readonly escape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || this.menu.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    this.closeMenu();
  };
  private readonly away = (e: Event): void => {
    if (!this.menu.hidden && !this.dom.contains(e.target as Node) && !this.menu.contains(e.target as Node)) this.closeMenu();
  };

  constructor(private readonly host: MapHost, private readonly deps: TopBarDeps) {
    const el = host.contentEl;
    const doc = this.doc = el.ownerDocument;
    ensureNoteStyles(doc);
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-top';
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', 'Format');
    this.dom.style.display = 'none';
    stopMapEvents(this.dom);
    // The map under the bar never sees a press on it (the wheel still pans it); the note keeps the focus.
    this.dom.addEventListener('mousedown', (e) => e.preventDefault());
    this.dom.addEventListener('contextmenu', (e) => e.stopPropagation());

    const icon = (b: HTMLElement, name: string): void => host.platform.icon(b, name);
    const make = (cls: string, label: string, iconName: string | null, text?: string): HTMLButtonElement => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.className = `fn-top-btn ${cls}`.trim();
      b.title = label;
      b.setAttribute('aria-label', label);
      if (iconName) icon(b, iconName);
      if (text) b.textContent = text;
      return b;
    };
    const send = (c: { do: 'undo' } | { do: 'redo' } | { do: 'search' } | { do: 'recentre' }): void => { host.view.send(c); this.update(); };

    // Undo and redo, left (moved from the round buttons at the top left).
    const left = doc.createElement('div');
    left.className = 'fn-top-grp fn-top-fixed';
    this.undoBtn = make('', UNDO_BUTTON.label, UNDO_BUTTON.icon);
    this.redoBtn = make('', REDO_BUTTON.label, REDO_BUTTON.icon);
    this.undoBtn.addEventListener('click', () => this.history(false));
    this.redoBtn.addEventListener('click', () => this.history(true));
    left.append(this.undoBtn, this.redoBtn);

    this.mid = doc.createElement('div');
    this.mid.className = 'fn-top-mid';
    this.ctxEl = doc.createElement('div');
    this.ctxEl.className = 'fn-top-mid fn-top-ctx';
    this.ctxEl.style.display = 'none';

    // The Style box.
    this.style = make('fn-top-style', 'Style', null, 'Normal');
    this.style.dataset.top = 'style';
    this.style.setAttribute('aria-haspopup', 'true');
    this.style.setAttribute('aria-expanded', 'false');
    const caret = doc.createElement('span');
    caret.className = 'fn-top-caret';
    caret.textContent = '▾';
    this.style.append(caret);
    this.style.addEventListener('click', () => { const ed = this.deps.editor(); if (ed && !ed.titleMode) this.toggleMenu(this.style, () => this.openStyles()); });
    const styleGroup = this.group('style');
    styleGroup.el.appendChild(this.style);

    // The format buttons, in their groups; the colours arrow sits beside the highlight.
    this.swatch = doc.createElement('span');
    this.swatch.className = 'fn-sw';
    let current = '';
    let groupEl: HTMLElement | null = null;
    for (const b of TOP_BUTTONS) {
      if (b.group !== current) {
        current = b.group;
        const g = this.group(b.group);
        groupEl = g.el;
      }
      const btn = make('', b.label, b.icon);
      btn.dataset.top = b.id;
      groupEl!.appendChild(btn);
      this.add(current, { id: b.id, el: btn, label: b.label, button: b, fire: () => this.fire(b, btn) });
      btn.addEventListener('click', () => this.controlFor(b.id)?.fire());
      if (b.id === 'highlight') {
        btn.appendChild(this.swatch);
        const arrow = make('fn-top-arrow', 'Highlight colours', null, '▾');
        arrow.dataset.top = 'colours';
        arrow.setAttribute('aria-haspopup', 'true');
        arrow.setAttribute('aria-expanded', 'false');
        groupEl!.appendChild(arrow);
        this.add(current, { id: 'colours', el: arrow, label: 'Highlight colours', fire: () => { if (this.watched) this.toggleMenu(arrow, () => this.openColours()); } });
        arrow.addEventListener('click', () => this.controlFor('colours')?.fire());
      }
    }
    // The table tools, in a group of their own after the others; the group is there while the caret is in a table.
    this.tbl = this.group('table').el;
    this.tbl.dataset.group = 'table';
    this.tblSwatch = doc.createElement('span');
    this.tblSwatch.className = 'fn-sw';
    const tblBtn = (id: string, label: string, glyph: string, fire: (btn: HTMLButtonElement) => void, caret = false): HTMLButtonElement => {
      const b = make(caret ? 'fn-top-lbl' : '', label, null);
      b.dataset.top = id;
      b.append(tableIcon(doc, glyph));
      if (caret) {
        const c = doc.createElement('span');
        c.className = 'fn-top-caret';
        c.textContent = '▾';
        b.append(c);
        b.setAttribute('aria-haspopup', 'true');
        b.setAttribute('aria-expanded', 'false');
      }
      this.tbl.appendChild(b);
      this.add('table', { id, el: b, label, fire: () => fire(b) });
      b.addEventListener('click', () => this.controlFor(id)?.fire());
      return b;
    };
    const tool = (label: string): TableAction => TABLE_ACTIONS.find((a) => a.label === label)!;
    for (const [id, label] of [['tbl-row-above', 'Insert row above'], ['tbl-row-below', 'Insert row below'], ['tbl-col-left', 'Insert column left'], ['tbl-col-right', 'Insert column right']]) {
      tblBtn(id, label, tool(label).glyph, () => this.runTable(tool(label)));
    }
    tblBtn('tbl-delete', 'Delete', 'trash', (b) => this.tableMenu(b, 'delete'), true);
    const shade = tblBtn('tbl-shade', 'Shading', 'fill', () => this.shade());
    shade.append(this.tblSwatch);
    const arrow = make('fn-top-arrow', 'Shading colours', null, '▾');
    arrow.dataset.top = 'tbl-shade-more';
    arrow.setAttribute('aria-haspopup', 'true');
    arrow.setAttribute('aria-expanded', 'false');
    this.tbl.appendChild(arrow);
    this.add('table', { id: 'tbl-shade-more', el: arrow, label: 'Shading colours', fire: () => this.tableMenu(arrow, 'colours') });
    arrow.addEventListener('click', () => this.controlFor('tbl-shade-more')?.fire());
    tblBtn('tbl-sum', 'Σ Sum', 'sum', () => this.runTable(tool('Σ Sum')));
    tblBtn('tbl-sort', 'Sort', 'sort', (b) => this.tableMenu(b, 'sort'), true);
    tblBtn('tbl-size', 'Column width', 'width', (b) => this.tableMenu(b, 'size'), true);
    // Too narrow for those: one button with the whole list (colours, rows and columns, size, delete).
    tblBtn('tbl-menu', 'Table', 'table', (b) => this.tableMenu(b, 'all'), true);
    this.more = make('fn-top-more', MORE_HEAD.title, MORE_HEAD.icon);
    this.more.dataset.top = 'more';
    this.more.setAttribute('aria-haspopup', 'true');
    this.more.setAttribute('aria-expanded', 'false');
    this.more.style.display = 'none';
    this.more.addEventListener('click', () => this.toggleMenu(this.more, () => this.openMore()));
    this.mid.append(styleGroup.el, ...this.groups.filter((g) => g.ids.length).map((g) => g.el), this.more);

    // Right end: Recentre, Search (moved from the pill at the top right), fold.
    const right = doc.createElement('div');
    right.className = 'fn-top-grp fn-top-fixed fn-top-right';
    const centre = this.centre = make('', RECENTRE.title, RECENTRE.icon!);
    centre.dataset.fnRecentre = '1';
    centre.addEventListener('click', () => send({ do: 'recentre' }));
    const find = make('', SEARCH_BUTTON.label, SEARCH_BUTTON.icon);
    find.dataset.fnSearch = '1';
    find.addEventListener('click', () => send({ do: 'search' }));
    const fold = make('', 'Hide format toolbar', 'chevron-up');
    fold.dataset.top = 'fold';
    fold.addEventListener('click', () => this.setFolded(true));
    right.append(centre, find, fold);

    this.menu = doc.createElement('div');
    this.menu.className = 'fn-top-menu';
    this.menu.hidden = true;
    this.menu.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    this.calc = doc.createElement('div');
    this.calc.className = 'fn-top-calc';
    this.calc.setAttribute('role', 'status');
    this.calc.hidden = true;
    this.dom.append(left, this.mid, this.ctxEl, right, this.menu, this.calc);
    el.appendChild(this.dom);

    // Folded: one small button at the top right shows the bar again.
    this.expand = pill(el, { right: '104px', top: '8px', padding: '0', display: 'none' });
    // (A press on it keeps the text being typed: the bar can be shown again in the middle of a note.)
    const open = iconButton(host.platform.icon, 'chevron-down', 'Show format toolbar', () => this.setFolded(false));
    open.style.width = '44px';
    open.dataset.top = 'unfold';
    this.expand.append(open);

    doc.addEventListener('pointerdown', this.away, true);
    doc.addEventListener('keydown', this.escape, true);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizer = new ResizeObserver(() => { this.measured = null; if (this.wasShown) { this.fit(); if (this.ctxOn) this.fitContext(); } });
      this.resizer.observe(this.dom);
    }
    this.update();
  }

  // ------------------------------------------------------------ what the map asks

  /** Is the bar there now (a desktop or tablet, with a file open, not folded)? */
  get shown(): boolean { return this.available && !folded(); }

  /** How many px at the top of the space the bar covers; 0 when it is not there. */
  get height(): number {
    if (!this.shown) return 0;
    // Asked before the first update drew it (the first fit of a file): it is drawn now, its height is set by the styles.
    if (this.dom.style.display === 'none') { this.dom.style.display = 'flex'; this.measured = null; }
    // offsetHeight forces a reflow (19 ms a zoom step on a big map): kept until the bar changes size (the observer) or is shown / hidden.
    if (this.measured !== null) return this.measured;
    const h = this.dom.offsetHeight;
    if (this.resizer && h > 0) this.measured = h;
    return h;
  }

  /** The height last read from the page; null: read it again. Only kept when the observer will say that the bar changed size. */
  private measured: number | null = null;

  private get available(): boolean { return !this.host.platform.isPhone && !!this.host.view.doc; }

  /** The command "Show / hide format toolbar". */
  toggle(): void { this.setFolded(!folded()); }

  destroy(): void {
    this.doc.removeEventListener('pointerdown', this.away, true);
    this.doc.removeEventListener('keydown', this.escape, true);
    this.resizer?.disconnect();
    this.unwatch?.();
    this.dom.remove();
    this.expand.remove();
  }

  // ------------------------------------------------------------ building

  private group(name: string): { el: HTMLElement; ids: string[] } {
    const found = this.groups.find((g) => g.el.dataset.group === name);
    if (found) return found;
    const el = this.doc.createElement('div');
    el.className = 'fn-top-grp';
    el.dataset.group = name;
    const g = { el, ids: [] as string[] };
    this.groups.push(g);
    return g;
  }

  private add(group: string, c: Control): void {
    this.controls.push(c);
    this.group(group).ids.push(c.id);
  }

  private controlFor(id: string): Control | undefined { return this.controls.find((c) => c.id === id); }

  // ------------------------------------------------------------ what the buttons do

  private setFolded(off: boolean): void {
    try { localStorage.setItem(KEY, off ? 'off' : 'on'); } catch { /* no storage: the fold lasts until the view closes */ }
    this.closeMenu();
    this.update();
    this.deps.changed();
  }

  /** Undo and redo: in the note while it is typed in (the words), else on the space (as the round buttons did). */
  private history(again: boolean): void {
    if ((again ? this.redoBtn : this.undoBtn).getAttribute('aria-disabled') === 'true') return;
    const ed = this.deps.editor();
    if (ed) {
      const v = ed.view;
      (again ? redo : undo)(v.state, v.dispatch);
      v.focus();
    } else this.host.view.send({ do: again ? 'redo' : 'undo' });
    this.update();
  }

  private fire(b: TopButton, btn: HTMLElement): void {
    const ed = this.deps.editor();
    if (!ed || (ed.titleMode && NOT_IN_TITLE.has(b.id))) return; // grey in a title: a press does nothing
    this.closeMenu();
    const v = ed.view;
    if (b.run) {
      b.run(v.state, v.dispatch, v);
      // Typing right after must not undo together with the button.
      v.dispatch(closeHistory(v.state.tr));
      v.focus();
    } else if (b.id === 'link') ed.openLinkBox();
    else if (b.id === 'table') this.table(ed, btn);
    else if (b.id === 'picture' || b.id === 'file') this.attach(ed, b.id === 'picture' ? 'photos' : 'files');
    this.update();
  }

  /** A table at the caret, or the table's menu (colours and actions) under the button when the caret is in one. */
  private table(ed: TopEditor, btn: HTMLElement): void {
    const v = ed.view;
    if (!inCell(v.state)) { insertTable(v.state, v.dispatch); v.focus(); return; }
    if (ed.tableBar.close()) return;
    // From the "⋯" menu the button is hidden: the menu's own button is where it opens.
    const r = (btn.offsetParent !== null ? btn : this.more).getBoundingClientRect();
    ed.tableBar.openContext(r.left, r.bottom + 4);
  }

  /** Runs one table tool on the note (one undo step) and keeps the caret where it was. */
  private runTable(a: TableAction): void {
    const ed = this.deps.editor();
    if (!ed) return;
    const v = ed.view;
    this.closeMenu();
    if (a.command(v.state, v.dispatch, v)) v.dispatch(closeHistory(v.state.tr));
    v.focus();
    this.update();
  }

  /** Colours the caret's cell or the selected cells (null: takes the colour off); the colour is the Shading button's next one. */
  private applyShade(f: Fill | null): void {
    const ed = this.deps.editor();
    if (!ed) return;
    const v = ed.view;
    this.closeMenu();
    if (f) rememberShade(f);
    if (setFill(f)(v.state, v.dispatch, v)) v.dispatch(closeHistory(v.state.tr));
    v.focus();
    this.update();
  }

  /** The Shading button: the colour used last, or the colours to choose from when none was used yet. */
  private shade(): void {
    const last = lastShade();
    if (last) this.applyShade(last);
    else this.tableMenu(this.controlFor('tbl-shade-more')!.el, 'colours');
  }

  /** The bar's menu for the table tools: the colours, one group of the list, or all of it. */
  private tableMenu(anchor: HTMLElement, what: 'colours' | TableAction['group'] | 'all'): void {
    const ed = this.deps.editor();
    if (!ed) return;
    const v = ed.view;
    // Shown from the "⋯" menu the button is hidden: the "⋯" button is where it opens.
    const from = anchor.offsetParent !== null ? anchor : this.more;
    this.toggleMenu(from, () => {
      const line = (): void => { const l = this.doc.createElement('div'); l.className = 'fn-top-sep'; this.menu.appendChild(l); };
      if (what === 'colours' || what === 'all') this.menu.appendChild(highlightGrid(this.doc, fillAtCaret(v), (f) => this.applyShade(f)));
      let group = what === 'all' ? 'colours' : '';
      for (const a of TABLE_ACTIONS) {
        if (what !== 'all' && what !== a.group) continue;
        if (group && group !== a.group) line();
        group = a.group;
        const b = this.doc.createElement('button');
        b.type = 'button';
        b.tabIndex = -1;
        b.className = 'fn-top-item fn-act' + (a.danger ? ' fn-danger' : '');
        b.append(tableIcon(this.doc, a.glyph), a.label);
        const can = a.command(v.state, undefined, v);
        off(b, !can);
        b.addEventListener('click', () => { if (can) this.runTable(a); });
        this.menu.appendChild(b);
      }
    });
  }

  /** What is chosen is saved as attachments and their lines go in at the caret, as a pasted screenshot does. */
  private attach(ed: TopEditor, kind: 'photos' | 'files'): void {
    void pickFiles(this.doc, kind)
      // A Node's title takes pictures only (a video or another file has no place in it).
      .then((picked) => { const files = ed.titleMode ? picked.filter((f) => f.type.startsWith('image/')) : picked; return files.length > 0 ? ed.saveFiles(files) : []; })
      .then((lines) => {
        if (lines.length === 0) return;
        if (this.deps.editor() !== ed) { this.host.platform.notice('The note closed before the files were added. They are saved in the attachment folder.'); return; }
        ed.insertLines(lines.join('\n'));
        ed.focus();
      })
      .catch((e) => this.host.platform.notice(`Could not add files: ${e instanceof Error ? e.message : String(e)}`));
  }

  // ------------------------------------------------------------ menus

  private toggleMenu(anchor: HTMLElement, open: () => void): void {
    const was = !this.menu.hidden && this.anchor === anchor;
    this.closeMenu();
    if (was) return;
    this.anchor = anchor;
    this.menu.replaceChildren();
    open();
    this.menu.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    // Under its button, kept inside the bar's width.
    const bar = this.dom.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    this.menu.style.left = `${keepIn(a.left - bar.left, this.menu.offsetWidth, bar.width, 4)}px`;
  }

  /** Closes the open menu; true if one was open. */
  closeMenu(): boolean {
    const was = !this.menu.hidden;
    this.menu.hidden = true;
    this.menu.replaceChildren();
    this.anchor?.setAttribute('aria-expanded', 'false');
    this.anchor = null;
    return was;
  }

  private openStyles(): void {
    const ed = this.deps.editor();
    const now = ed ? topFormatAt(ed.view.state).heading : 0;
    for (const s of STYLES) {
      const b = this.doc.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.className = s.level === now ? 'fn-top-item fn-on' : 'fn-top-item';
      b.textContent = s.label;
      b.dataset.level = String(s.level);
      b.addEventListener('click', () => {
        this.closeMenu();
        if (!ed) return;
        const v = ed.view;
        setHeading(s.level)(v.state, v.dispatch, v);
        v.dispatch(closeHistory(v.state.tr));
        v.focus();
        this.update();
      });
      this.menu.appendChild(b);
    }
  }

  private openColours(): void {
    const ed = this.deps.editor();
    if (!ed) return;
    const v = ed.view;
    this.menu.appendChild(highlightGrid(this.doc, highlightColourAt(v.state), (f: Fill | null) => {
      if (f) rememberHighlight(f);
      setHighlight(f)(v.state, v.dispatch, v);
      v.dispatch(closeHistory(v.state.tr));
      this.closeMenu();
      v.focus();
      this.update();
    }));
  }

  /** The buttons that did not fit, as a list of names. */
  private openMore(): void {
    const ed = this.deps.editor();
    for (const id of this.hidden) {
      const c = this.controlFor(id);
      if (!c || id === 'colours') continue;
      const b = this.doc.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.className = c.el.classList.contains('fn-on') ? 'fn-top-item fn-on' : 'fn-top-item';
      b.textContent = c.label;
      b.disabled = !ed; // (a menu item: the menu is closed when no note is typed in)
      b.addEventListener('click', () => { this.closeMenu(); c.fire(); });
      this.menu.appendChild(b);
    }
  }

  // ------------------------------------------------------------ showing, lighting, fitting

  /** Shows or hides the bar, follows the editor that has the keys, and lights the buttons for the caret. */
  update(): void {
    const shown = this.shown;
    const display = shown ? 'flex' : 'none';
    if (this.dom.style.display !== display) this.measured = null;
    this.dom.style.display = display;
    this.expand.style.display = this.available && !shown ? 'flex' : 'none';
    if (!shown) {
      this.watch(null);
      this.closeMenu();
      this.wasShown = false;
      return;
    }
    if (!this.wasShown) { this.wasShown = true; this.fit(); }
    // On a page, Recentre is Back to top (docs/design/page-space.md).
    recentreLook(this.centre, isPage(this.host.view.doc?.sheets[0].rootTopic), this.host.platform.icon);
    const ed = this.deps.editor();
    this.watch(ed);
    // No text typed: the buttons of what is selected take the place of the format buttons (they stay, grey, behind them).
    const items = ed ? [] : this.deps.context();
    const context = items.length > 0;
    if (context) {
      const sel = this.host.view.selectedIds.join('\u0001');
      if (sel !== this.ctxSel) { this.ctxSel = sel; this.closeMenu(); }
      this.drawContext(items);
    }
    if (context !== this.ctxOn) {
      this.ctxOn = context;
      this.mid.style.display = context ? 'none' : '';
      this.ctxEl.style.display = context ? '' : 'none';
      this.closeMenu();
      if (context) this.fitContext(); else this.fit(); // (the other row could not be measured while it was hidden)
    }
    const v: EditorView | null = ed?.view ?? null;
    const f = v ? topFormatAt(v.state) : null;
    const tbl = v ? tableAt(v.state) : { show: false, edit: false };
    if (tbl.show !== this.tblShown) { this.tblShown = tbl.show; this.fit(); }
    const inTitle = !!ed?.titleMode;
    for (const c of this.controls) {
      off(c.el, !v || (inTitle && NOT_IN_TITLE.has(c.id)));
      const on = !!(f && c.button?.on?.(f));
      c.el.classList.toggle('fn-on', on);
      if (c.button?.on) c.el.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    // The Style box shows the line's style; the highlight shows the colour its next click gives (or the words' own).
    off(this.style, !v || inTitle);
    const label = f ? styleLabel(f.heading) : 'Normal';
    const text = this.style.firstChild;
    if (text && text.nodeType === 3) text.textContent = label; else this.style.prepend(label);
    const colour = v ? (highlightColourAt(v.state) ?? lastHighlight() ?? 'yellow') : (lastHighlight() ?? 'yellow');
    this.swatch.dataset.fill = colour;
    if (tbl.show) this.lightTable(tbl.edit);
    this.showCalc(v);
    off(this.undoBtn, v ? undoDepth(v.state) === 0 : !this.host.view.canUndo);
    off(this.redoBtn, v ? redoDepth(v.state) === 0 : !this.host.view.canRedo);
    if (!v) this.closeMenu();
  }

  /** The table group: the row, column and delete tools grey where the caret is in no single cell; the Shading button shows its colour. */
  private lightTable(edit: boolean): void {
    for (const id of ['tbl-row-above', 'tbl-row-below', 'tbl-col-left', 'tbl-col-right', 'tbl-delete']) {
      const c = this.controlFor(id);
      if (c) off(c.el, !edit);
    }
    const sum = this.controlFor('tbl-sum');
    const v = this.deps.editor()?.view;
    if (sum) off(sum.el, !v || !insertSum(v.state));
    const last = lastShade();
    if (last) this.tblSwatch.dataset.fill = last; else delete this.tblSwatch.dataset.fill;
    const main = this.controlFor('tbl-shade');
    if (main) { const label = last ? `Shading: ${fillLabel(last)}` : 'Shading'; main.el.title = label; main.el.setAttribute('aria-label', label); }
  }

  /** How many cells the caret's formula counted and skipped, under the table's buttons (or under "⋯", where they went). */
  private showCalc(v: EditorView | null): void {
    const note = v ? calcNote(v.state) : null;
    this.calc.hidden = note === null;
    if (note === null) return;
    if (this.calc.textContent !== note) this.calc.textContent = note;
    const under = this.tbl.offsetParent !== null ? this.tbl : this.more;
    const left = under.getBoundingClientRect().left - this.dom.getBoundingClientRect().left;
    this.calc.style.left = `${Math.max(4, Math.min(left, this.dom.clientWidth - this.calc.offsetWidth - 4))}px`;
  }

  /** The context buttons, made again only when the set of buttons changes (a press reads the newest [items], so lists are never stale). */
  private drawContext(items: ContextItem[]): void {
    this.ctxItems = items;
    const key = items.map((i) => `${i.id} ${i.label} ${i.on ?? ''}`).join(',');
    if (key === this.ctxKey) return;
    this.ctxKey = key;
    this.closeMenu();
    this.ctxEl.replaceChildren();
    let group: HTMLElement | null = null;
    let name = '';
    for (const item of items) {
      if (!group || item.group !== name) {
        name = item.group;
        group = this.doc.createElement('div');
        group.className = 'fn-top-grp';
        this.ctxEl.appendChild(group);
      }
      group.appendChild(this.contextButton(item));
    }
    if (this.ctxOn) this.fitContext();
  }

  /** A bar too narrow for the words shows the buttons as icons alone (their names are the tooltips). */
  private fitContext(): void {
    this.ctxEl.classList.remove('fn-compact');
    if (this.ctxEl.clientWidth > 0 && this.ctxEl.scrollWidth > this.ctxEl.clientWidth + 1) this.ctxEl.classList.add('fn-compact');
  }

  private contextButton(item: ContextItem): HTMLButtonElement {
    const b = this.doc.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.className = 'fn-top-btn fn-top-lbl';
    b.title = item.label;
    b.setAttribute('aria-label', item.label);
    b.dataset.top = `ctx-${item.id}`;
    if (item.words) b.classList.add('fn-words');
    if (item.on !== undefined) {
      b.classList.toggle('fn-on', item.on);
      b.setAttribute('aria-pressed', String(item.on));
    }
    this.host.platform.icon(b, item.icon);
    const text = this.doc.createElement('span');
    text.textContent = item.label;
    b.appendChild(text);
    if (item.entries) {
      const caret = this.doc.createElement('span');
      caret.className = 'fn-top-caret';
      caret.textContent = '▾';
      b.appendChild(caret);
      b.setAttribute('aria-haspopup', 'true');
      b.setAttribute('aria-expanded', 'false');
    }
    b.addEventListener('click', () => this.press(item.id, b));
    return b;
  }

  private press(id: ContextItem['id'], btn: HTMLElement): void {
    const item = this.ctxItems.find((i) => i.id === id);
    if (!item) return;
    if (item.entries) { this.toggleMenu(btn, () => this.openEntries(this.ctxItems.find((i) => i.id === id)?.entries ?? [])); return; }
    this.closeMenu();
    if (id === 'new-note') this.deps.newNote();
    else if (id === 'new-node') this.deps.newNode();
    else if (id === 'more') { const r = btn.getBoundingClientRect(); this.deps.more(r.left, r.bottom + 2, this.ctxItems); }
    else if (item.cmd) this.host.view.send(item.cmd);
    this.update();
  }

  /** A list of menu entries (Status, Priority, Branch) in the bar's own menu; a submenu is a small heading over its items. */
  private openEntries(entries: MenuEntry[], nested = false): void {
    for (const e of entries) {
      if (e === '-') { const line = this.doc.createElement('div'); line.className = 'fn-top-sep'; this.menu.appendChild(line); continue; }
      if ('sub' in e) {
        const head = this.doc.createElement('div');
        head.className = 'fn-top-head';
        head.textContent = e.title;
        this.menu.appendChild(head);
        this.openEntries(e.sub, true);
        continue;
      }
      const b = this.doc.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.className = 'fn-top-item' + (e.checked ? ' fn-on' : '') + (nested ? ' fn-sub' : '');
      b.textContent = e.title;
      b.addEventListener('click', () => { this.closeMenu(); this.host.view.send(e.cmd); this.update(); });
      this.menu.appendChild(b);
    }
  }

  private watch(ed: TopEditor | null): void {
    if (ed === this.watched) return;
    this.unwatch?.();
    this.watched = ed;
    this.unwatch = ed ? ed.watch(() => this.update()) : null;
  }

  /** Hides the buttons that do not fit, the least needed first, behind "⋯". Never wraps to a second row. */
  private fit(): void {
    if (!this.mid.clientWidth) return;
    let hidden = this.fitTools(false);
    // The table tools one by one do not fit: they become one "Table" button with the list, before any other button goes.
    if (this.tblShown && hidden.length > 0) hidden = this.fitTools(true);
    this.hidden = hidden;
    if (!this.menu.hidden) this.closeMenu();
  }

  /** The table tools' buttons: one by one, or (when [compact]) the one "Table" button; the group only while there is a table. */
  private tblLayout(compact: boolean, hidden: readonly string[]): void {
    for (const c of this.controls) {
      if (!c.id.startsWith('tbl-')) continue;
      const one = c.id === 'tbl-menu';
      c.el.style.display = one === compact && !hidden.includes(c.id) ? '' : 'none';
    }
    this.tbl.style.display = this.tblShown && !(compact && hidden.includes('tbl-menu')) ? '' : 'none';
  }

  private fitTools(compact: boolean): string[] {
    const bar = this.mid;
    for (const c of this.controls) c.el.style.display = '';
    for (const g of this.groups) g.el.style.display = '';
    this.tblLayout(compact, []);
    this.more.style.display = 'flex';
    const moreWidth = this.more.offsetWidth;
    this.more.style.display = 'none';
    const items = this.controls.map((c) => ({ id: c.id, w: c.el.offsetWidth }));
    // What is not a button (gaps, the lines between groups) is taken off the room.
    const overhead = bar.scrollWidth - items.reduce((sum, i) => sum + i.w, 0);
    // The one Table button can go behind "⋯" only while it is the button that shows (a table, and too narrow for the rest).
    const order = DROP_ORDER.filter((id) => id !== 'tbl-menu' || (compact && this.tblShown));
    let hidden = overflow(items, bar.clientWidth - Math.max(0, overhead), moreWidth, order);
    const apply = (): void => {
      for (const c of this.controls) c.el.style.display = hidden.includes(c.id) ? 'none' : '';
      for (const g of this.groups) g.el.style.display = g.ids.length > 0 && g.ids.every((id) => hidden.includes(id)) ? 'none' : '';
      this.tblLayout(compact, hidden);
      this.more.style.display = hidden.length ? 'flex' : 'none';
    };
    apply();
    // The lines between groups were only estimated: take more away while it still overflows.
    for (const id of order) {
      if (bar.scrollWidth <= bar.clientWidth + 1) break;
      if (!hidden.includes(id)) { hidden = [...hidden, id]; apply(); }
    }
    return hidden;
  }
}
