// Dragging a table's column and row borders in the note editor (design 2026-12-14, desktop; the phone only shows sizes).
//
// - Drag a column's border: its width. The first drag sets every column (as they are now), so the others do not jump.
// - Drag a row's bottom border: its minimum height (the text can still make it taller).
// - Double-click a column's border: that column fits its longest content. Double-click a row's: automatic height.
// - A square at the table's bottom-right corner (shown when the mouse is on the table, like Word's): drag it to scale
//   every column and row together, keeping their proportions.
//
// While dragging, the document itself changes (each step is a transaction kept out of the undo history), so the note
// box grows with the table as it is dragged. At the end the table goes back to how it was and the final sizes are
// applied once: one undo step. The mouse only: prosemirror-tables' own resizing is not used, as it cannot do this
// (it sets one column, counts a minimum width of its own, and cannot do rows).

import { Node } from 'prosemirror-model';
import { Plugin, TextSelection, Transaction } from 'prosemirror-state';
import { closeHistory } from 'prosemirror-history';
import { EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';
import { clampHeight, clampWidth, tableLayout } from '../tablesize';
import { dragResize } from '../../ui/resize-drag';
import { Sizes, applySizes, scaleHeights, scaleWidths, sizesOf } from './sizes';

/** How close to a border (px on screen) counts as on it. */
const EDGE = 5;
/** The narrowest and the lowest a drag makes a column or a row. */
const DRAG_MIN_W = 30, DRAG_MIN_H = 16;

/** The table as the editor draws it: a column group for the widths and a class that lifts the width cap. */
export class SizedTableView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private table: HTMLElement;
  private colgroup: HTMLElement;

  constructor(private node: Node, doc: Document = activeDocument) {
    this.dom = doc.createElement('div');
    // The holder is as wide as the table, so the corner square sits on the table's own corner.
    const holder = this.dom.appendChild(doc.createElement('div'));
    holder.className = 'fn-tholder';
    this.table = holder.appendChild(doc.createElement('table'));
    const handle = holder.appendChild(doc.createElement('div'));
    handle.className = 'fn-thandle';
    handle.contentEditable = 'false';
    handle.title = 'Resize table';
    this.colgroup = this.table.appendChild(doc.createElement('colgroup'));
    this.contentDOM = this.table.appendChild(doc.createElement('tbody'));
    this.render();
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  private render(): void {
    const layout = tableLayout(sizesOf(this.node).widths);
    this.dom.className = layout ? 'fn-tw fn-sized' : 'fn-tw';
    this.table.className = layout ? 'fn-table fn-sized' : 'fn-table';
    this.table.style.cssText = layout?.style ?? '';
    const doc = this.dom.ownerDocument;
    this.colgroup.replaceChildren(...(layout?.cols ?? []).map((w) => {
      const col = doc.createElement('col');
      if (w !== null) col.style.width = `${w}px`;
      return col;
    }));
  }

  /** What is drawn around the rows (the group, the width) is ours; the rows are ProseMirror's. */
  ignoreMutation(m: ViewMutationRecord): boolean {
    if (m.type === 'selection') return false;
    return !(m.target === this.contentDOM || this.contentDOM.contains(m.target));
  }
}

interface Hit { kind: 'col' | 'row' | 'corner'; index: number; cell: HTMLTableCellElement; table: HTMLTableElement }

/** The border of a cell the mouse is on, if any: a column's (its right one, or the left one of the next column) or a row's bottom. */
function hitAt(view: EditorView, e: MouseEvent): Hit | null {
  const cell = (e.target as HTMLElement | null)?.closest?.('td,th') as HTMLTableCellElement | null;
  if (!cell || !view.dom.contains(cell)) return null;
  const table = cell.closest('table') as HTMLTableElement | null;
  if (!table) return null;
  const r = cell.getBoundingClientRect();
  const edge = Math.min(EDGE, r.width / 3, r.height / 3);
  const col = cell.cellIndex;
  if (r.right - e.clientX <= edge) return { kind: 'col', index: col, cell, table };
  if (e.clientX - r.left <= edge && col > 0) return { kind: 'col', index: col - 1, cell, table };
  if (r.bottom - e.clientY <= edge) return { kind: 'row', index: (cell.parentElement as HTMLTableRowElement).rowIndex, cell, table };
  return null;
}

/** A mouse or pen (not a finger): on a phone the sizes are shown, never changed. */
const finePointer = (view: EditorView): boolean => view.dom.ownerDocument.defaultView?.matchMedia?.('(pointer: coarse)').matches !== true;

/** The table's position in the document (tables sit at the top level). */
function tablePosOf(view: EditorView, hit: Hit): number | null {
  try {
    const $p = view.state.doc.resolve(view.posAtDOM(hit.cell, 0));
    return $p.depth >= 1 && $p.node(1).type.name === 'table' ? $p.before(1) : null;
  } catch {
    return null;
  }
}

/** Every column's width: the one it has, else the one it is drawn at now (so setting one column does not move the others). */
function pinned(table: HTMLTableElement, known: (number | null)[]): number[] {
  return Array.from(table.rows[0]?.cells ?? [], (c, i) => known[i] ?? clampWidth(c.offsetWidth));
}

/** How wide column [col] must be to hold its longest line on one line (measured in a copy, so the editor is not touched). */
export function fitWidth(view: EditorView, table: HTMLTableElement, col: number): number {
  const doc = table.ownerDocument;
  const host = view.dom.parentElement ?? view.dom;
  const probe = doc.createElement('div');
  probe.className = 'fn-note';
  Object.assign(probe.style, { position: 'absolute', left: '0', top: '0', visibility: 'hidden', width: 'max-content', pointerEvents: 'none' });
  const copy = table.cloneNode(true) as HTMLTableElement;
  copy.style.cssText = 'table-layout:auto;width:auto;min-width:0';
  const colEl = copy.querySelector('colgroup')?.children[col] as HTMLElement | undefined;
  if (colEl) colEl.style.width = '';
  const cells = Array.from(copy.rows, (r) => r.cells[col]).filter(Boolean);
  for (const c of cells) c.style.whiteSpace = 'nowrap';
  probe.appendChild(copy);
  host.appendChild(probe);
  const w = Math.max(...cells.map((c) => c.offsetWidth), 0);
  probe.remove();
  return clampWidth(w);
}

export function tableSizing(): Plugin {
  let dragging = false;
  const cursor = (view: EditorView, kind: 'col' | 'row' | 'corner' | null): void => {
    view.dom.classList.toggle('fn-corner-resize', kind === 'corner');
    view.dom.classList.toggle('fn-col-resize', kind === 'col');
    view.dom.classList.toggle('fn-row-resize', kind === 'row');
  };

  return new Plugin({
    props: {
      nodeViews: { table: (node: Node, view: EditorView) => new SizedTableView(node, view.dom.ownerDocument) },
      handleDOMEvents: {
        mousemove: (view, e) => {
          if (!dragging && view.editable) cursor(view, hitAt(view, e)?.kind ?? null);
          return false;
        },
        mouseleave: (view) => {
          if (!dragging) cursor(view, null);
          return false;
        },
        mousedown: (view, e) => {
          if (e.button !== 0 || !view.editable || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !finePointer(view)) return false;
          const corner = (e.target as HTMLElement | null)?.closest?.('.fn-thandle') as HTMLElement | null;
          const owner = corner?.parentElement?.querySelector('table') as HTMLTableElement | null;
          const first = owner?.querySelector('td,th') as HTMLTableCellElement | null;
          if (corner && owner && first) {
            const at = tablePosOf(view, { kind: 'col', index: 0, cell: first, table: owner });
            if (at === null) return false;
            start(view, { kind: 'corner', index: 0, cell: first, table: owner }, at, e);
            return true;
          }
          const hit = hitAt(view, e);
          if (!hit) return false;
          const pos = tablePosOf(view, hit);
          if (pos === null) return false;
          start(view, hit, pos, e);
          return true;
        },
        dblclick: (view, e) => {
          if (!view.editable || !finePointer(view)) return false;
          const hit = hitAt(view, e);
          if (!hit) return false;
          const pos = tablePosOf(view, hit);
          if (pos === null) return false;
          const sizes = sizesOf(view.state.doc.nodeAt(pos)!);
          if (hit.kind === 'col') {
            const widths = pinned(hit.table, sizes.widths);
            widths[hit.index] = fitWidth(view, hit.table, hit.index);
            view.dispatch(closeHistory(applySizes(view.state.tr, pos, { ...sizes, widths })));
          } else {
            if (sizes.heights[hit.index] == null) { e.preventDefault(); return true; }
            sizes.heights[hit.index] = null;
            view.dispatch(closeHistory(applySizes(view.state.tr, pos, sizes)));
          }
          e.preventDefault();
          return true;
        },
      },
    },
  });

  function start(view: EditorView, hit: Hit, pos: number, down: MouseEvent): void {
    const before = sizesOf(view.state.doc.nodeAt(pos)!);
    // Every column as it is drawn now (set ones as set), and every row as drawn: the bases a drag starts from.
    const widths0 = hit.kind === 'row' ? before.widths : pinned(hit.table, before.widths);
    const heights0 = Array.from(hit.table.rows, (r) => r.offsetHeight);
    // Screen px to the table's own px: the editor is zoomed with the map.
    const zoom = hit.table.getBoundingClientRect().width / (hit.table.offsetWidth || 1) || 1;
    let last: Sizes = before;
    dragging = true;
    cursor(view, hit.kind);
    // Nothing joins this drag in the undo history: close what came before.
    view.dispatch(closeHistory(view.state.tr));

    /** The sizes after the mouse moved [dx], [dy] table px. */
    const sizesAt = (dx: number, dy: number): Sizes => {
      if (hit.kind === 'col') {
        const widths = widths0.slice();
        widths[hit.index] = clampWidth(Math.max(DRAG_MIN_W, widths0[hit.index]! + dx));
        return { widths, heights: before.heights };
      }
      if (hit.kind === 'row') {
        const heights = before.heights.slice();
        heights[hit.index] = clampHeight(Math.max(DRAG_MIN_H, heights0[hit.index] + dy));
        return { widths: before.widths, heights };
      }
      // The corner: every column and every row scales, each axis only once the mouse has gone that way.
      const nums = widths0 as number[];
      const wide = nums.reduce((a, w) => a + w, 0), tall = heights0.reduce((a, h) => a + h, 0);
      return {
        widths: Math.abs(dx) < 1 ? before.widths : scaleWidths(nums, wide + dx),
        heights: Math.abs(dy) < 1 ? before.heights : scaleHeights(heights0, (tall + dy) / (tall || 1)),
      };
    };
    const apply = (tr: Transaction, sizes: Sizes, history: boolean): void => {
      applySizes(tr, pos, sizes);
      if (!history) tr.setMeta('addToHistory', false);
      if (tr.docChanged) view.dispatch(history ? closeHistory(tr) : tr);
    };
    const along = (dx: number, dy: number): number => (hit.kind === 'col' ? dx : hit.kind === 'row' ? dy : Math.max(Math.abs(dx), Math.abs(dy)));

    // The shared drag (ui/resize-drag.ts): the threshold, Escape and a lost button are its rules.
    dragResize(view.dom.ownerDocument, down, {
      zoom, threshold: 2, along, buttonGuard: true, events: 'mouse',
      move: ({ dx, dy }) => {
        last = sizesAt(dx, dy);
        apply(view.state.tr, last, false);
      },
      end: ({ commit, moved }) => {
        dragging = false;
        cursor(view, null);
        if (!moved) {
          // Only a click: it was ours, so put the caret where it was pressed (the corner square has no text under it).
          const at = hit.kind === 'corner' ? null : view.posAtCoords({ left: down.clientX, top: down.clientY });
          if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
          view.focus();
          return;
        }
        // Back to how it was, then the result once: one undo step.
        apply(view.state.tr, before, false);
        if (commit) apply(view.state.tr, last, true);
      },
    });
    down.preventDefault();
  }
}
