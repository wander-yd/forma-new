// The Forma outline (docs/design/outline-view.md, O2): the Nodes of the open space as a list with a filter, in a side panel.
// A click on a row goes there on the map (the map keeps the way back, Alt+←). The outline folds on its own, kept on this
// device and never written to the file. Only the rows in sight are drawn. It knows nothing of Obsidian: the plugin gives it
// the space of the active Forma tab through an OutlineSource (src/view.ts).

import type { RawTopic } from '../xmind';
import { branchColour } from '../core/colours';
import { pageHint } from '../page';
import { ensureNoteStyles } from '../note/css';
import { Folds, OutlineRow, outlineRows, parseFolds, pruneFolds, rowIndex, scrollFor, serializeFolds, setOpen, showRow, windowOf } from './rows';

/** What the panel reads of the space it shows. */
export interface OutlineSource {
  /** The file the space is in (what its folds are kept under); null while it has none. */
  path(): string | null;
  /** The central Node of the space, null while nothing is open. */
  root(): RawTopic | null;
  /** The free frame each thing on the space is in: it is listed under it. */
  homes?(): ReadonlyMap<string, string>;
  /** The Node selected on the map now. */
  selected(): string | null;
  /** Go to Node [id] on the map: select it, bring it on screen, keep the way back. */
  go(id: string): void;
  /** Look at all the floating objects together, as the Floating tab does. */
  showFloating(): void;
  /** [f] is called after the map drew again or the selection moved; the returned function stops it. */
  watch(f: () => void): () => void;
}

/** Where the outline's folds are kept on this device. */
export interface OutlineMemory { get(key: string): string | null; set(key: string, value: string): void }

/** A row is this tall (px): 26 with a mouse, 44 where a finger is the pointer (a phone's drawer, a touch laptop). */
const ROW_MOUSE = 26;
const ROW_TOUCH = 44;
/** What marks each kind of floating object in front of its words (a Node and a note box have a dot and a rounded square). */
const ICONS: Partial<Record<OutlineRow['kind'], { glyph: string; name: string }>> = {
  board: { glyph: '▦', name: 'Board' },
  sprint: { glyph: '◷', name: 'Sprint box' },
  daywheel: { glyph: '◔', name: 'Daywheel' },
  frame: { glyph: '▢', name: 'Boundary' },
  picture: { glyph: '▣', name: 'Picture or file' },
};
const EXTRA = 6;
/** The map and the selection are read again this long after the last change (a drag redraws many times). */
const SETTLE_MS = 120;

export class OutlinePanel {
  readonly dom: HTMLElement;
  private readonly filter: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly spacer: HTMLElement;
  private readonly empty: HTMLElement;
  private source: OutlineSource | null = null;
  private unwatch: (() => void) | null = null;
  private path: string | null = null;
  private folds: Folds = {};
  private rows: OutlineRow[] = [];
  private selected: string | null = null;
  /** The row the arrow keys are on. */
  private cursor: string | null = null;
  private timer = 0;
  /** Was a filter on at the last refresh (when it ends, the selected Node's row is made sure of again). */
  private filtering = false;
  /** The map changed while the panel could not be seen: it is read again when it can. */
  private stale = false;
  private readonly resize: ResizeObserver | null;
  private readonly rowHeight: number;

  constructor(parent: HTMLElement, private readonly memory: OutlineMemory) {
    const doc = parent.ownerDocument;
    ensureNoteStyles(doc);
    const touch = !!doc.defaultView?.matchMedia?.('(pointer: coarse)').matches;
    this.rowHeight = touch ? ROW_TOUCH : ROW_MOUSE;
    this.dom = doc.createElement('div');
    // The fold arrow's size follows the row's, from the same reading, so the two never disagree.
    this.dom.className = 'fn-outline' + (touch ? ' fn-otouch' : '');
    const bar = doc.createElement('div');
    bar.className = 'fn-outline-bar';
    this.filter = doc.createElement('input');
    this.filter.type = 'search';
    this.filter.className = 'fn-outline-filter';
    this.filter.placeholder = 'Filter';
    this.filter.setAttribute('aria-label', 'Filter the outline');
    bar.append(this.filter);
    this.list = doc.createElement('div');
    this.list.className = 'fn-outline-list';
    this.list.tabIndex = 0;
    this.list.setAttribute('role', 'tree');
    this.spacer = doc.createElement('div');
    this.spacer.className = 'fn-outline-spacer';
    this.list.append(this.spacer);
    this.empty = doc.createElement('div');
    this.empty.className = 'fn-outline-empty';
    this.dom.append(bar, this.list, this.empty);
    parent.append(this.dom);

    this.filter.addEventListener('input', () => this.refresh());
    this.filter.addEventListener('keydown', (e) => this.filterKey(e));
    this.list.addEventListener('scroll', () => this.draw());
    this.list.addEventListener('keydown', (e) => this.listKey(e));
    this.list.addEventListener('click', (e) => this.click(e));
    // A panel made taller or shown again draws the rows it shows now; a change that came while it was hidden is read then.
    const View = doc.defaultView?.ResizeObserver;
    this.resize = View ? new View(() => { if (this.seen() && this.stale) this.refresh(); else this.draw(); }) : null;
    this.resize?.observe(this.list);
    this.refresh();
  }

  /** Shows the space of [source] (null: none). */
  setSource(source: OutlineSource | null): void {
    if (source === this.source) return;
    this.unwatch?.();
    this.source = source;
    this.unwatch = source ? source.watch(() => this.soon()) : null;
    this.path = null;
    this.selected = null;
    this.filter.value = '';
    this.refresh();
  }

  destroy(): void {
    if (this.timer) this.dom.ownerDocument.defaultView?.clearTimeout(this.timer);
    this.timer = 0;
    this.unwatch?.();
    this.unwatch = null;
    this.resize?.disconnect();
    this.source = null;
    this.dom.remove();
  }

  private soon(): void {
    const win = this.dom.ownerDocument.defaultView;
    if (!win || this.timer) return;
    this.timer = win.setTimeout(() => {
      this.timer = 0;
      // A panel nobody can see (the sidebar is closed) does not walk the whole map on every change.
      if (this.seen()) this.refresh(); else this.stale = true;
    }, SETTLE_MS);
  }

  private seen(): boolean { return this.dom.isConnected && this.dom.getClientRects().length > 0; }

  private key(path: string): string { return `forma-outline:${path}`; }

  private save(root: RawTopic): void {
    if (this.path !== null) this.memory.set(this.key(this.path), serializeFolds(pruneFolds(root, this.folds)));
  }

  /** Reads the space again: the rows, the selected one (opened and brought into sight when the map moved it) and what is drawn. */
  private refresh(): void {
    const src = this.source;
    const root = src?.root() ?? null;
    if (!src || !root) {
      this.rows = [];
      this.path = null;
      this.show('Open a Forma space to see its outline.');
      this.draw();
      return;
    }
    const path = src.path();
    if (path !== this.path) {
      this.path = path;
      this.folds = path === null ? {} : parseFolds(this.memory.get(this.key(path)));
      this.selected = null;
    }
    this.stale = false;
    const query = this.filter.value;
    // The filter ended: the Node chosen on the map gets its row again (it was left alone while the filter picked the rows).
    if (this.filtering && query.trim() === '') this.selected = null;
    this.filtering = query.trim() !== '';
    const now = src.selected(), homes = src.homes?.();
    let reveal = false;
    if (now !== this.selected) {
      this.selected = now;
      this.cursor = now;
      reveal = true;
      // A Node chosen on the map: what is above it opens, so its row is there (not while a filter picks the rows).
      if (now && query.trim() === '') {
        const next = showRow(root, this.folds, now, homes);
        if (next !== this.folds) { this.folds = next; this.save(root); }
      }
    }
    this.rows = outlineRows(root, this.folds, query, this.path === null ? '' : pageHint(this.path), homes);
    this.show(this.rows.length === 0 ? 'Nothing found' : null);
    this.spacer.style.height = `${this.rows.length * this.rowHeight}px`;
    const at = now ? rowIndex(this.rows, now) : -1;
    if (reveal && at >= 0) this.list.scrollTop = scrollFor(this.list.scrollTop, this.list.clientHeight, this.rowHeight, at);
    this.draw();
  }

  private show(message: string | null): void {
    this.empty.textContent = message ?? '';
    this.empty.style.display = message === null ? 'none' : '';
    this.list.style.display = this.source?.root() ? '' : 'none';
    this.filter.disabled = !this.source?.root();
  }

  /** Draws the rows in sight (the rest of the list is the spacer's height). */
  private draw(): void {
    const doc = this.dom.ownerDocument;
    const { first, last } = windowOf(this.list.scrollTop, this.list.clientHeight || 600, this.rowHeight, this.rows.length, EXTRA);
    const filtering = this.filter.value.trim() !== '';
    const els: HTMLElement[] = [];
    for (let i = first; i < last; i++) {
      const r = this.rows[i];
      const el = doc.createElement('div');
      el.className = 'fn-orow' + (r.kind === 'group' || r.kind === 'page' ? ' fn-ogroup' : '') + (r.id === this.selected ? ' fn-osel' : '') + (r.id === this.cursor ? ' fn-ocur' : '');
      el.dataset.id = r.id;
      el.dataset.kind = r.kind;
      el.style.top = `${i * this.rowHeight}px`;
      el.style.height = `${this.rowHeight}px`;
      el.style.paddingLeft = `${6 + r.depth * 14}px`;
      el.setAttribute('role', 'treeitem');
      el.setAttribute('aria-level', String(r.depth + 1));
      el.setAttribute('aria-selected', String(r.id === this.selected));
      if (r.hasChildren) el.setAttribute('aria-expanded', String(r.open));
      const twisty = doc.createElement('span');
      twisty.className = 'fn-otw' + (r.hasChildren && !filtering ? ' fn-oon' : '');
      twisty.textContent = r.hasChildren && !filtering ? (r.open ? '▾' : '▸') : '';
      // A Node is a dot, a note box a rounded square, the other floating objects a small icon; the colour a Node keeps tints it.
      const icon = ICONS[r.kind];
      const dot = doc.createElement('span');
      dot.className = icon ? 'fn-oicon' : 'fn-odot' + (r.kind === 'note' ? ' fn-onote' : '');
      if (icon) { dot.textContent = icon.glyph; dot.title = icon.name; dot.setAttribute('aria-label', icon.name); }
      if (r.branch >= 0) { if (icon) dot.style.color = branchColour(r.branch); else dot.style.background = branchColour(r.branch); }
      const text = doc.createElement('span');
      text.className = 'fn-olabel' + (r.label === '' ? ' fn-oblank' : '');
      if (r.marks.length === 0) text.textContent = r.label === '' ? '…' : r.label;
      else {
        const [[a, b]] = r.marks;
        const mark = doc.createElement('mark');
        mark.textContent = r.label.slice(a, b);
        text.append(r.label.slice(0, a), mark, r.label.slice(b));
      }
      el.title = r.label;
      el.append(twisty, ...(r.kind === 'group' || r.kind === 'page' ? [] : [dot]), text);
      els.push(el);
    }
    this.spacer.replaceChildren(...els);
  }

  private click(e: MouseEvent): void {
    const el = (e.target as Element | null)?.closest<HTMLElement>('.fn-orow');
    const row = el ? this.rows.find((r) => r.id === el.dataset.id) : undefined;
    if (!row) return;
    this.cursor = row.id;
    if ((e.target as Element).closest('.fn-oon')) { this.toggle(row, !row.open); return; }
    this.open(row);
  }

  /** What a row does when it is chosen: a Node, a note box or another object is gone to on the map; the Floating group shows all the floating objects. */
  private open(row: OutlineRow): void {
    if (row.kind === 'group') this.source?.showFloating(); else this.source?.go(row.id);
  }

  private toggle(row: OutlineRow, open: boolean): void {
    const root = this.source?.root();
    if (!root || this.filter.value.trim() !== '' || !row.hasChildren) return;
    this.folds = setOpen(this.folds, row.id, row.depth, open);
    this.save(root);
    this.refresh();
  }

  private filterKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (this.filter.value !== '') { this.filter.value = ''; this.refresh(); e.preventDefault(); e.stopPropagation(); }
    } else if (e.key === 'Enter') {
      const hit = this.rows.find((r) => r.marks.length > 0) ?? this.rows.find((r) => r.kind !== 'group');
      if (hit && this.filter.value.trim() !== '') this.source?.go(hit.id);
      e.preventDefault();
    } else if (e.key === 'ArrowDown') {
      const first = this.rows[0];
      if (first) { this.cursor = first.id; this.draw(); this.list.focus({ preventScroll: true }); }
      e.preventDefault();
    }
  }

  private listKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // Obsidian's own keys (Alt+← back) stay Obsidian's
    const rows = this.rows;
    let i = rows.findIndex((r) => r.id === this.cursor);
    const row = rows[i];
    let move = false;
    switch (e.key) {
      case 'ArrowDown': i = Math.min(rows.length - 1, i + 1); move = true; break;
      case 'ArrowUp': i = Math.max(0, i - 1); move = true; break;
      case 'Home': i = 0; move = true; break;
      case 'End': i = rows.length - 1; move = true; break;
      case 'Enter': if (row) this.open(row); break;
      case 'ArrowRight': if (row?.hasChildren && !row.open) this.toggle(row, true); else if (row?.open) { i = Math.min(rows.length - 1, i + 1); move = true; } break;
      case 'ArrowLeft': if (row?.hasChildren && row.open) this.toggle(row, false); else if (row) { const up = this.parentRow(row); if (up) { this.cursor = up.id; move = false; this.reveal(up.id); } } break;
      default: return;
    }
    e.preventDefault();
    if (move && rows[i]) { this.cursor = rows[i].id; this.reveal(rows[i].id); }
  }

  /** The row above [row] one level up. */
  private parentRow(row: OutlineRow): OutlineRow | null {
    for (let j = rowIndex(this.rows, row.id) - 1; j >= 0; j--) if (this.rows[j].depth < row.depth) return this.rows[j];
    return null;
  }

  /** Brings row [id] into sight and draws. */
  private reveal(id: string): void {
    const at = rowIndex(this.rows, id);
    if (at >= 0) this.list.scrollTop = scrollFor(this.list.scrollTop, this.list.clientHeight, this.rowHeight, at);
    this.draw();
  }
}
