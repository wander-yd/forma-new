import { closeHistory } from 'prosemirror-history';
import { Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { CellSelection } from 'prosemirror-tables';
import { FILLS, Fill, fillLabel, isFill } from './fill';
import { inCell, insertTable, setFill, TABLE_ACTIONS } from './pm/table-tools';
import { tableIcon } from './tableicons';

const SHADING_KEY = 'forma-shading';

/** The colour the Shading button applies (the one used last on this device). */
function lastShade(): Fill | null {
  try {
    const v = localStorage.getItem(SHADING_KEY);
    return v !== null && isFill(v) ? v : null;
  } catch {
    return null;
  }
}

function rememberShade(f: Fill): void {
  try {
    localStorage.setItem(SHADING_KEY, f);
  } catch {
    // no storage: the button just opens the palette
  }
}

/** The colour of the one cell the caret is in (null for no colour, or when several cells are selected). */
function fillAtCaret(view: EditorView): Fill | null {
  const { selection } = view.state;
  if (selection instanceof CellSelection) return null;
  return inCell(view.state) ? ((selection.$from.parent.attrs.fill as Fill | null) ?? null) : null;
}

/** One desktop tool, outside the measured and zoomed note. Mouse presses
 * leave the editor focused so the command sees the original caret. */
export class TableBar {
  readonly dom: HTMLElement;
  private toggle: HTMLButtonElement;
  private menu: HTMLElement;
  private shade: HTMLElement;
  private shadeMain: HTMLButtonElement;
  private shadeSwatch: HTMLElement;
  private shadeMore: HTMLButtonElement;
  private palette: HTMLElement;
  private ctx: HTMLElement | null = null;

  constructor(private view: EditorView) {
    const doc = view.dom.ownerDocument;
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-table-bar';
    this.dom.addEventListener('pointerdown', e => e.stopPropagation());
    this.dom.addEventListener('mousedown', e => e.preventDefault());
    this.toggle = this.button('Table', () => {
      if (!inCell(view.state)) this.run(insertTable);
      else if (!this.close(this.menu)) this.openMenu();
    });
    this.menu = doc.createElement('div');
    this.menu.className = 'fn-table-menu';
    // A short pane scrolls the actions, not the Forma space underneath.
    this.menu.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    this.menu.hidden = true;

    // Shading: one click applies the colour used last; the arrow opens the palette. Only in a table.
    this.shade = doc.createElement('div');
    this.shade.className = 'fn-shade';
    this.shadeMain = this.button('Shading', () => {
      const last = lastShade();
      if (last) this.applyFill(last);
      else this.openPalette();
    });
    this.shadeSwatch = doc.createElement('span');
    this.shadeSwatch.className = 'fn-sw';
    this.shadeMain.prepend(this.shadeSwatch);
    this.shadeMore = this.button('▾', () => {
      if (!this.close(this.palette)) this.openPalette();
    });
    this.shadeMore.setAttribute('aria-label', 'Shading colours');
    this.palette = doc.createElement('div');
    this.palette.className = 'fn-shade-menu';
    this.palette.hidden = true;
    this.shade.append(this.shadeMain, this.shadeMore, this.palette);
    this.shade.hidden = true;

    this.dom.append(this.toggle, this.shade, this.menu);
    this.update();
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const button = this.dom.ownerDocument.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }

  private run(command: Command): void {
    this.close();
    const { view } = this;
    if (command(view.state, view.dispatch, view)) {
      // Typing immediately afterwards must not undo together with the tool.
      view.dispatch(closeHistory(view.state.tr));
    }
    view.focus();
  }

  /** Colours the cell or the selected cells (null: no colour); the colour is remembered for the button. */
  private applyFill(f: Fill | null): void {
    if (f) rememberShade(f);
    this.run(setFill(f));
  }

  /** The palette: the eight colours and No colour. The one the caret's cell has is marked. */
  private fillButtons(into: HTMLElement): void {
    const doc = this.dom.ownerDocument;
    const now = fillAtCaret(this.view);
    const grid = doc.createElement('div');
    grid.className = 'fn-palette';
    for (const f of FILLS) {
      const b = this.button('', () => this.applyFill(f));
      b.className = f === now ? 'fn-sw fn-on' : 'fn-sw';
      b.dataset.fill = f;
      b.title = fillLabel(f);
      b.setAttribute('aria-label', fillLabel(f));
      grid.appendChild(b);
    }
    const none = this.button('No colour', () => this.applyFill(null));
    none.className = 'fn-none';
    grid.appendChild(none);
    into.appendChild(grid);
  }

  /** The table tools, a picture and the words each, a line between rows and columns, size and delete. */
  private actionButtons(into: HTMLElement): void {
    const doc = this.dom.ownerDocument;
    let group = '';
    for (const a of TABLE_ACTIONS) {
      if (group && a.group !== group) into.appendChild(doc.createElement('hr'));
      group = a.group;
      const item = this.button('', () => this.run(a.command));
      item.append(tableIcon(doc, a.glyph), a.label);
      item.classList.add('fn-act');
      if (a.danger) item.classList.add('fn-danger');
      item.disabled = !a.command(this.view.state, undefined, this.view);
      into.appendChild(item);
    }
  }

  /** Shows [menu] under its button, above it when there is no room, and scrolls it when the pane is short. */
  private show(menu: HTMLElement, expanded: HTMLElement | null): void {
    menu.style.maxHeight = '';
    menu.hidden = false;
    expanded?.setAttribute('aria-expanded', 'true');
    const host = this.dom.parentElement!;
    const below = host.clientHeight - this.dom.offsetTop - this.dom.offsetHeight;
    const up = below < menu.offsetHeight + 6 && this.dom.offsetTop > below;
    menu.classList.toggle('fn-above', up);
    menu.style.maxHeight = Math.max(0, (up ? this.dom.offsetTop : below) - 6) + 'px';
    const left = menu.parentElement === this.shade ? this.shade.offsetLeft : 0;
    menu.style.left = Math.min(0, host.clientWidth - this.dom.offsetLeft - left - menu.offsetWidth - 4) + 'px';
  }

  private openMenu(): void {
    this.close();
    this.menu.replaceChildren();
    this.actionButtons(this.menu);
    this.show(this.menu, this.toggle);
  }

  private openPalette(): void {
    this.close();
    this.palette.replaceChildren();
    this.fillButtons(this.palette);
    this.show(this.palette, this.shadeMore);
  }

  /** Right-click in a table cell: the colours and the table actions, at the pointer (client coordinates). */
  openContext(clientX: number, clientY: number): void {
    this.close();
    if (!this.dom.parentElement) return; // not placed yet: nothing to anchor to
    const doc = this.dom.ownerDocument;
    const menu = doc.createElement('div');
    menu.className = 'fn-table-menu fn-ctx';
    menu.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    menu.addEventListener('contextmenu', e => e.preventDefault());
    this.fillButtons(menu);
    menu.appendChild(doc.createElement('hr'));
    this.actionButtons(menu);
    this.dom.appendChild(menu);
    this.ctx = menu;
    const host = this.dom.parentElement!;
    const at = this.dom.getBoundingClientRect();
    const hostBox = host.getBoundingClientRect();
    // Keep it inside the pane: shift left and up when it would run out, and scroll it when the pane is short.
    const room = Math.max(60, hostBox.height - 8);
    menu.style.maxHeight = room + 'px';
    const x = Math.min(clientX, hostBox.right - menu.offsetWidth - 4);
    const y = Math.min(clientY, hostBox.bottom - menu.offsetHeight - 4);
    menu.style.left = Math.max(hostBox.left + 4, x) - at.left + 'px';
    menu.style.top = Math.max(hostBox.top + 4, y) - at.top + 'px';
  }

  /** Closes the open menu (or just [only]); true if one was open. */
  close(only?: HTMLElement): boolean {
    let was = false;
    for (const m of [this.menu, this.palette]) {
      if (m.hidden || (only && only !== m)) continue;
      m.hidden = true;
      was = true;
    }
    if (!only || only === this.menu) this.toggle.setAttribute('aria-expanded', 'false');
    if (!only || only === this.palette) this.shadeMore.setAttribute('aria-expanded', 'false');
    if (this.ctx && !only) {
      this.ctx.remove();
      this.ctx = null;
      was = true;
    }
    return was;
  }

  update(): void {
    this.close();
    const cell = inCell(this.view.state);
    const cells = this.view.state.selection instanceof CellSelection;
    this.toggle.title = cell ? 'Table options' : 'Insert table (3 × 3)';
    this.toggle.disabled = !cell && !insertTable(this.view.state);
    if (cell) this.toggle.setAttribute('aria-expanded', 'false');
    else this.toggle.removeAttribute('aria-expanded');
    this.shade.hidden = !cell && !cells;
    const last = lastShade();
    if (last) this.shadeSwatch.dataset.fill = last;
    else delete this.shadeSwatch.dataset.fill;
    this.shadeMain.title = last ? `Shading: ${fillLabel(last)}` : 'Shading';
  }

  /** Keep the button in the visible pane without moving or measuring the note. [inset]: px at the top the format bar covers. */
  place(host: HTMLElement, x: number, y: number, inset = 0): void {
    if (!this.dom.parentElement) host.appendChild(this.dom);
    const width = this.dom.offsetWidth || 68;
    const left = y >= 42 ? x : x > width + 4 ? x - width : host.clientWidth - width;
    this.dom.style.left = Math.max(4, Math.min(left, host.clientWidth - width)) + 'px';
    this.dom.style.top = Math.max(4 + inset, Math.min(y - 38, host.clientHeight - 32)) + 'px';
  }
}
