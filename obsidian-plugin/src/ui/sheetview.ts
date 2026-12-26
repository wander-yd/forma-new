// A sheet of an Excel or CSV file full screen (docs/design/tables-and-excel.md §12): its name, Copy as table, Open in
// Obsidian and ✕ over it, the sheets' names under it, and between them the whole sheet with its A B C and 1 2 3. It lies
// over the whole view and takes every press, key and wheel, so the map under it never moves. The browser scrolls it (a
// wheel, a finger); two fingers, or Ctrl with the wheel, make it larger and smaller. Only what is in sight and a little
// round it is drawn. Nothing here changes the file. The sheets come from whoever opens it (space/objects/sheetspots.ts).

import { SHEET_ROW, colName, colStarts, colWidths, inSight } from '../attach/sheetgrid';
import type { IconFn } from '../core/platform';
import { MAX_COLS, MAX_ROWS, type SheetTable } from '../sheet/model';
import { keepFromMap } from './pictureview';

/** A workbook open for looking. */
export interface SheetBook {
  /**
   * The sheets' names, which one is shown and what is in it; without [table], [words] says why (it is still read, or it
   * cannot be shown).
   */
  now(): { names: readonly string[]; at: number; table: SheetTable | null; words: string };
  /** To sheet [i] (kept as the sheet of the frame on the space too). */
  show(i: number): void;
  close(): void;
}

export interface SheetReading {
  name: string;
  /** [told] runs when there is something new to show, [gone] when the frame it was opened from goes. */
  book(told: () => void, gone: () => void): SheetBook;
  /** Open in Obsidian. */
  elsewhere(): void;
}

export interface SheetViewHost {
  phone(): boolean;
  icon: IconFn;
  /** Px the foot must stay clear of on a phone (Obsidian's bottom bar); null: the default. */
  room(): number | null;
  /** Copy as table: the sheet goes on the clipboard, and what happened is said. */
  copy(table: SheetTable): void;
}

/** How small and how large the sheet can be made. */
const LEAST = 0.5, MOST = 3;
/** The row of letters and the column of numbers, at the size of the sheet. */
const HEAD = 22, SIDE = 44;
/** This much round what is in sight is drawn too (px), so a scroll has something to show. */
const ROUND = 300;

const STYLE_ID = 'forma-sheet-view-styles';
const LINE = 'var(--forma-background-modifier-border-hover, #c2c2ca)';
const CSS = `
.fn-sheet-screen { position: absolute; inset: 0; z-index: 50; display: flex; flex-direction: column; overflow: hidden; background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); font-family: sans-serif; user-select: none; -webkit-user-select: none; }
.fn-sheet-screen:focus { outline: none; }
.fn-sheet-head { display: flex; flex: none; align-items: center; gap: 4px; padding: 4px 8px 4px 16px; background: var(--forma-background-secondary, #eeeeee); border-bottom: 1px solid ${LINE}; font-size: 15px; }
.fn-sheet-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fn-sheet-screen .fn-sheet-btn { display: flex; flex: none; align-items: center; justify-content: center; min-width: 44px; height: 44px; margin: 0; padding: 0 10px; border: none; border-radius: 22px; background: transparent; box-shadow: none; color: inherit; font-size: 15px; white-space: nowrap; cursor: pointer; }
.fn-sheet-screen .fn-sheet-btn:hover { background: var(--forma-background-modifier-hover, rgba(128,128,128,0.15)); }
.fn-sheet-screen .fn-sheet-btn:disabled { opacity: .35; cursor: default; }
.fn-sheet-btn svg { width: 20px; height: 20px; }
.fn-sheet-scroll { position: relative; flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; touch-action: pan-x pan-y; }
.fn-sheet-grid { display: grid; }
.fn-sheet-grid[hidden] { display: none; }
.fn-sheet-corner, .fn-sheet-letters, .fn-sheet-numbers { background: var(--forma-background-secondary, #eeeeee); color: var(--forma-text-muted, #666666); }
.fn-sheet-corner { position: sticky; top: 0; left: 0; z-index: 3; box-sizing: border-box; border-right: 1px solid ${LINE}; border-bottom: 1px solid ${LINE}; }
.fn-sheet-letters { position: sticky; top: 0; z-index: 2; }
.fn-sheet-numbers { position: sticky; left: 0; z-index: 1; }
.fn-sheet-cells { position: relative; }
.fn-sheet-grid > div > div { position: absolute; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; white-space: pre; padding: 0 4px; border-right: 1px solid ${LINE}; border-bottom: 1px solid ${LINE}; }
.fn-sheet-letters > div, .fn-sheet-numbers > div { text-align: center; }
.fn-sheet-cells > div { background: var(--forma-background-primary, #ffffff); }
.fn-sheet-cells > .fn-sheet-number, .fn-sheet-cells > .fn-sheet-date { text-align: right; }
.fn-sheet-cells > .fn-sheet-bool, .fn-sheet-cells > .fn-sheet-error { text-align: center; }
.fn-sheet-none { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; text-align: center; color: var(--forma-text-muted, #666666); pointer-events: none; }
.fn-sheet-foot { flex: none; display: flex; overflow-x: auto; overflow-y: hidden; touch-action: pan-x; border-top: 1px solid ${LINE}; background: var(--forma-background-secondary, #eeeeee); padding-bottom: var(--fn-room, 0px); }
.fn-sheet-foot.fn-sheet-bare { display: block; border: none; background: transparent; }
.fn-sheet-cut { flex: none; padding: 4px 16px; font-size: 13px; color: var(--forma-text-muted, #666666); border-top: 1px solid ${LINE}; }
.fn-sheet-cut[hidden] { display: none; }
.fn-sheet-screen .fn-sheet-foot > button { flex: none; height: 32px; min-width: 44px; max-width: 200px; margin: 0; padding: 0 12px; overflow: hidden; text-overflow: ellipsis; white-space: pre; border: none; border-right: 1px solid ${LINE}; border-radius: 0; background: transparent; box-shadow: none; color: inherit; font-size: 13px; cursor: pointer; }
.fn-sheet-screen.fn-sheet-phone .fn-sheet-foot > button { height: 44px; font-size: 15px; }
.fn-sheet-screen .fn-sheet-foot > button[aria-selected="true"] { background: var(--forma-background-primary, #ffffff); font-weight: 600; }
`;

function ensureStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== CSS) el.textContent = CSS;
}

export class SheetView {
  private shut: (() => void) | null = null;

  constructor(private readonly pane: HTMLElement, private readonly host: SheetViewHost) {}

  get isOpen(): boolean { return this.shut !== null; }

  close(): void { this.shut?.(); }

  open(reading: SheetReading): void {
    this.close();
    const doc = this.pane.ownerDocument, win = doc.defaultView!;
    ensureStyles(doc);
    const phone = this.host.phone();
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const el = make('div', `fn-sheet-screen${phone ? ' fn-sheet-phone' : ''}`);
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', reading.name);
    if (phone) el.style.setProperty('--fn-room', `${this.host.room() ?? 64}px`);

    // A button is pressed only by a press that began on it: the tap that opened the sheet must not press what came under it.
    let began: EventTarget | null = null;
    const press = (b: HTMLButtonElement, run: () => void): void => {
      b.type = 'button';
      b.addEventListener('pointerdown', () => { began = b; });
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0 || began === b) run(); });
    };
    const button = (id: string, label: string, run: () => void, icon?: string): HTMLButtonElement => {
      const b = make('button', 'fn-sheet-btn', icon ? undefined : label);
      b.title = label;
      b.setAttribute('aria-label', label);
      b.dataset.sheet = id;
      if (icon) this.host.icon(b, icon);
      press(b, run);
      return b;
    };

    const head = make('div', 'fn-sheet-head'), scroll = make('div', 'fn-sheet-scroll'), none = make('div', 'fn-sheet-none'), foot = make('div', 'fn-sheet-foot');
    const cut = make('div', 'fn-sheet-cut', `Only the first ${MAX_ROWS.toLocaleString('en-US')} rows and ${MAX_COLS} columns are shown.`);
    cut.hidden = true;
    const grid = make('div', 'fn-sheet-grid'), corner = make('div', 'fn-sheet-corner'), letters = make('div', 'fn-sheet-letters'), numbers = make('div', 'fn-sheet-numbers'), cells = make('div', 'fn-sheet-cells');
    grid.append(corner, letters, numbers, cells);
    scroll.appendChild(grid);
    const middle = make('div');
    middle.style.cssText = 'position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column;';
    middle.append(scroll, none);

    let table: SheetTable | null = null, zoom = 1, shown = -1;
    /** Where the columns start at the size of the file; the drawn part is this times [zoom]. */
    let widths: number[] = [], starts: number[] = [0];
    /** What is drawn now: the columns and rows, so a scroll inside them draws nothing. */
    let drawn: { c0: number; c1: number; r0: number; r1: number } | null = null;
    const rowsOf = (): number => table?.rows.length ?? 0;

    const size = (): void => {
      const wide = starts[starts.length - 1] * zoom, high = rowsOf() * SHEET_ROW * zoom;
      grid.style.gridTemplateColumns = `${SIDE * zoom}px ${wide}px`;
      grid.style.gridTemplateRows = `${HEAD * zoom}px ${high}px`;
      grid.style.width = `${SIDE * zoom + wide}px`;
      grid.style.fontSize = `${(phone ? 13 : 12) * zoom}px`;
    };
    const put = (into: HTMLElement, x: number, y: number, w: number, h: number, text: string, cls?: string): HTMLElement => {
      const d = make('div', cls, text);
      d.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;line-height:${h - 1}px`;
      into.appendChild(d);
      return d;
    };
    /** Draws the part of the sheet that is in sight (again only when the sight left what is drawn). */
    const paint = (again = false): void => {
      if (!table) return;
      const row = SHEET_ROW * zoom, side = SIDE * zoom, top = HEAD * zoom;
      const x = scroll.scrollLeft / zoom, y = scroll.scrollTop, w = scroll.clientWidth / zoom, h = scroll.clientHeight;
      const see = inSight(starts, x, w), r0 = Math.max(0, Math.floor(y / row)), r1 = Math.min(rowsOf(), Math.ceil((y + h) / row));
      if (!again && drawn && see.from >= drawn.c0 && see.to <= drawn.c1 && r0 >= drawn.r0 && r1 <= drawn.r1) return;
      const wide = inSight(starts, x - ROUND / zoom, w + (2 * ROUND) / zoom), more = Math.ceil(ROUND / row);
      const now = { c0: wide.from, c1: wide.to, r0: Math.max(0, r0 - more), r1: Math.min(rowsOf(), r1 + more) };
      drawn = now;
      const at = (c: number): number => starts[c] * zoom;
      const cols = table.cols.length;
      letters.replaceChildren();
      for (let c = now.c0; c < Math.min(now.c1, cols); c++) put(letters, at(c), 0, at(c + 1) - at(c), top, colName(table.cols[c].at));
      numbers.replaceChildren();
      for (let r = now.r0; r < now.r1; r++) put(numbers, 0, r * row, side, row, `${table.rows[r].at + 1}`);
      cells.replaceChildren();
      const cell = (r: number, c: number, rows: number, across: number): void => {
        const had = table!.rows[r].cells[c], text = had?.text.replace(/\s*\n\s*/g, ' ') ?? '';
        const d = put(cells, at(c), r * row, at(c + across) - at(c), rows * row, text, had ? `fn-sheet-${had.kind}` : undefined);
        d.dataset.cell = `${colName(table!.cols[c].at)}${table!.rows[r].at + 1}`;
        if (text) d.title = had!.text;
      };
      // Merged cells first: what they cover of the drawn part is not drawn on its own.
      const covered = new Set<string>();
      for (const m of table.merges) {
        const rows = Math.min(m.rows, rowsOf() - m.row), across = Math.min(m.cols, cols - m.col);
        if (rows < 1 || across < 1 || m.row >= now.r1 || m.row + rows <= now.r0 || m.col >= now.c1 || m.col + across <= now.c0) continue;
        if (covered.has(`${m.row},${m.col}`)) continue;
        for (let r = Math.max(m.row, now.r0); r < Math.min(m.row + rows, now.r1); r++) {
          for (let c = Math.max(m.col, now.c0); c < Math.min(m.col + across, now.c1); c++) covered.add(`${r},${c}`);
        }
        cell(m.row, m.col, rows, across);
        covered.add(`${m.row},${m.col}`);
      }
      for (let r = now.r0; r < now.r1; r++) {
        for (let c = now.c0; c < Math.min(now.c1, cols); c++) if (!covered.has(`${r},${c}`)) cell(r, c, 1, 1);
      }
    };
    /** [to] times as large, the point ([x], [y]) of the window staying under the fingers. */
    const zoomTo = (to: number, x: number, y: number): void => {
      const next = Math.max(LEAST, Math.min(MOST, to));
      if (next === zoom || !table) return;
      const r = scroll.getBoundingClientRect(), px = x - r.left, py = y - r.top, k = next / zoom;
      const left = (scroll.scrollLeft + px) * k - px, top = (scroll.scrollTop + py) * k - py;
      zoom = next;
      size();
      scroll.scrollLeft = left;
      scroll.scrollTop = top;
      paint(true);
    };

    let live = true;
    const book = reading.book(() => { if (live) refresh(); }, () => this.close());
    const copy = button('copy', 'Copy as table', () => { if (table) this.host.copy(table); });
    let tabbed = '';
    const refresh = (): void => {
      const now = book.now();
      const other = shown !== now.at;
      shown = now.at;
      if (other || table !== now.table) {
        table = now.table;
        widths = table ? colWidths(table) : [];
        starts = colStarts(widths);
        drawn = null;
        grid.hidden = !table || table.rows.length === 0 || table.cols.length === 0;
        size();
        if (other) { scroll.scrollTop = 0; scroll.scrollLeft = 0; }
        paint(true);
      }
      // (Every time: why it cannot be shown may come after there is no table already.)
      none.textContent = !table ? (now.words === reading.name ? 'Loading…' : now.words) : grid.hidden ? 'This sheet is empty.' : '';
      copy.disabled = !table || table.rows.length === 0;
      cut.hidden = !table?.cut;
      const names = now.names.length > 1 ? now.names : [];
      foot.classList.toggle('fn-sheet-bare', names.length === 0);
      if (tabbed !== JSON.stringify(names)) {
        tabbed = JSON.stringify(names);
        foot.replaceChildren(...names.map((n, i) => {
          const b = make('button', undefined, n);
          b.dataset.sheetTab = `${i}`;
          press(b, () => book.show(i));
          return b;
        }));
      }
      foot.querySelectorAll('button').forEach((b, i) => {
        const on = i === now.at;
        if (on === (b.getAttribute('aria-selected') === 'true')) return;
        b.setAttribute('aria-selected', `${on}`);
        if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    };

    let waiting = 0;
    scroll.addEventListener('scroll', () => { if (!waiting) waiting = win.requestAnimationFrame(() => { waiting = 0; paint(); }); }, { passive: true });
    // Ctrl with the wheel (a trackpad's pinch, too) makes it larger or smaller where the pointer is; a plain wheel scrolls.
    el.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(zoom * Math.exp(-e.deltaY / 200), e.clientX, e.clientY);
    }, { passive: false });
    // Two fingers: the same. One is the browser's, which scrolls.
    let pinch: { apart: number; zoom: number } | null = null;
    const apart = (t: TouchList): number => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
    const move = (e: TouchEvent): void => {
      if (e.touches.length < 2) return;
      e.preventDefault();
      if (pinch) zoomTo(pinch.zoom * (apart(e.touches) / pinch.apart), (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
    };
    el.addEventListener('touchstart', (e) => {
      e.stopPropagation(); // (Obsidian's side panels do not hear the fingers)
      pinch = e.touches.length === 2 ? { apart: apart(e.touches), zoom } : null;
      // A finger is told of to what it came down on, also once that cell is drawn anew and off the page: listen there.
      const on = e.target as HTMLElement;
      const end = (): void => {
        pinch = null;
        on.removeEventListener('touchmove', move);
        on.removeEventListener('touchend', end);
        on.removeEventListener('touchcancel', end);
      };
      on.addEventListener('touchmove', move, { passive: false });
      on.addEventListener('touchend', end);
      on.addEventListener('touchcancel', end);
    }, { passive: true });
    el.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });

    // On the document: the keys are the sheet's also when nothing in it has them.
    const key = (e: KeyboardEvent): void => {
      const at = e.target as Node | null;
      if (el.getClientRects().length === 0 || (at !== doc.body && !el.contains(at))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key, row = SHEET_ROW * zoom, page = Math.max(row, scroll.clientHeight - HEAD * zoom - row);
      if (k === 'Escape') this.close();
      else if (k === 'ArrowUp' || k === 'ArrowDown') scroll.scrollTop += k === 'ArrowUp' ? -row : row;
      else if (k === 'ArrowLeft' || k === 'ArrowRight') scroll.scrollLeft += k === 'ArrowLeft' ? -80 : 80;
      else if (k === 'PageUp' || k === 'PageDown') scroll.scrollTop += k === 'PageUp' ? -page : page;
      else if (k === 'Home') { scroll.scrollTop = 0; scroll.scrollLeft = 0; }
      else if (k === 'End') scroll.scrollTop = scroll.scrollHeight;
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    doc.addEventListener('keydown', key, true);

    const title = make('div', 'fn-sheet-name', reading.name);
    head.append(
      title,
      copy,
      button('obsidian', 'Open in Obsidian', () => { this.close(); reading.elsewhere(); }, 'external-link'),
      button('close', 'Close', () => this.close(), 'x'),
    );
    el.append(head, middle, cut, foot);
    keepFromMap(el);
    // Nothing pasted, copied, cut or dropped reaches the map.
    for (const type of ['copy', 'cut', 'paste']) el.addEventListener(type, (e) => e.stopPropagation());
    for (const type of ['dragover', 'drop']) el.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); });

    const before = doc.activeElement as HTMLElement | null;
    const watch = new win.ResizeObserver(() => { if (scroll.clientWidth && scroll.clientHeight) paint(); });
    this.shut = () => {
      this.shut = null;
      live = false;
      watch.disconnect();
      if (waiting) win.cancelAnimationFrame(waiting);
      doc.removeEventListener('keydown', key, true);
      const held = el.contains(doc.activeElement) || doc.activeElement === doc.body;
      el.remove();
      book.close();
      if (held && before?.isConnected) before.focus({ preventScroll: true });
    };
    this.pane.appendChild(el);
    watch.observe(scroll);
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    refresh();
  }
}
