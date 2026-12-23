import { closeHistory } from 'prosemirror-history';
import { Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { CellSelection } from 'prosemirror-tables';
import { FILLS, Fill, fillLabel, isFill } from './fill';
import { inCell, setFill, TABLE_ACTIONS } from './pm/table-tools';
import { tableIcon } from './tableicons';
import { keepIn } from '../ui/popup';

const SHADING_KEY = 'forma-shading';

/** The colour the Shading button applies (the one used last on this device). */
export function lastShade(): Fill | null {
  try {
    const v = localStorage.getItem(SHADING_KEY);
    return v !== null && isFill(v) ? v : null;
  } catch {
    return null;
  }
}

export function rememberShade(f: Fill): void {
  try {
    localStorage.setItem(SHADING_KEY, f);
  } catch {
    // no storage: the button just opens the palette
  }
}

/** The colour of the one cell the caret is in (null for no colour, or when several cells are selected). */
export function fillAtCaret(view: EditorView): Fill | null {
  const { selection } = view.state;
  if (selection instanceof CellSelection) return null;
  return inCell(view.state) ? ((selection.$from.parent.attrs.fill as Fill | null) ?? null) : null;
}

/**
 * The table tools' list (right-click in a cell, the ▦ button of the bars): the colours and the tools, at the pointer. It sits
 * outside the measured and zoomed note. Mouse presses leave the editor focused so the command sees the original caret.
 * The small "Table" and "Shading" buttons that used to sit over the note are gone: the top bar has the group
 * (mapview/topbar.ts, design table-tools.md).
 */
export class TableBar {
  readonly dom: HTMLElement;
  private ctx: HTMLElement | null = null;

  constructor(private view: EditorView) {
    const doc = view.dom.ownerDocument;
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-table-bar';
    this.dom.addEventListener('pointerdown', e => e.stopPropagation());
    this.dom.addEventListener('mousedown', e => e.preventDefault());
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

  /** Colours the cell or the selected cells (null: no colour); the colour is remembered for the Shading button of the top bar. */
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

  /** The colours and the table actions, at the pointer (client coordinates). */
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
    const x = keepIn(clientX - hostBox.left, menu.offsetWidth, hostBox.width, 4);
    const y = keepIn(clientY - hostBox.top, menu.offsetHeight, hostBox.height, 4);
    menu.style.left = hostBox.left + x - at.left + 'px';
    menu.style.top = hostBox.top + y - at.top + 'px';
  }

  /** Closes the open list; true if one was open. */
  close(): boolean {
    if (!this.ctx) return false;
    this.ctx.remove();
    this.ctx = null;
    return true;
  }

  /** The caret or the words moved: an open list is for the old place, so it closes. */
  update(): void {
    this.close();
  }

  /** Puts the (empty) holder the list opens from in the pane, at the note's top-left corner. [inset]: px at the top the format bar covers. */
  place(host: HTMLElement, x: number, y: number, inset = 0): void {
    if (!this.dom.parentElement) host.appendChild(this.dom);
    this.dom.style.left = keepIn(x, 0, host.clientWidth, 4, 8) + 'px';
    this.dom.style.top = keepIn(y - 38, 0, host.clientHeight, 4 + inset, 32) + 'px';
  }
}
