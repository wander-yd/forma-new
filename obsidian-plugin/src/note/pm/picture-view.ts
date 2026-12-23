// An attachment line in the note editor: drawn as the canvas draws it (a picture, or a card), and kept as it is. A
// picture that is selected gets two handles, on its right edge and its bottom-right corner; dragging one resizes it
// (the shape stays, the size is written in the line: ![[pic.png|300x150]]). Design 2026-12-14.
//
// While dragging, the document changes at each step (kept out of the undo history), so the note box grows with the
// picture. At the end the line goes back to how it was and the final size is applied once: one undo step. Escape
// puts it back. The same way the table borders are dragged (sizing.ts).

import { Node } from 'prosemirror-model';
import { NodeSelection, Transaction } from 'prosemirror-state';
import { closeHistory } from 'prosemirror-history';
import { EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';
import { DEPTH_PX, toDom } from '../htree';
import { cardOnError } from '../../attach/draw';
import { embedNode } from '../../attach/markup';
import type { Pictures } from '../../attach/shown';
import { blockOf } from './convert';
import { WIDTH_MAX } from '../tablesize';
import { resizedPicture } from './pictures';
import { markResize } from './sizes';
import { dragResize } from '../../ui/resize-drag';

type Kind = 'right' | 'corner';

export class EmbedView implements NodeView {
  dom: HTMLElement;
  private handles: HTMLElement[] = [];
  /** Ends a drag that is going on (puts the size back), so a closed or rebuilt view leaves nothing on the window. */
  private cancel: (() => void) | null = null;
  /** When a finger last pressed a handle: the mouse events a phone sends after a tap are not a new press. */
  private touchedAt = -1e9;

  constructor(private node: Node, private view: EditorView, private getPos: () => number | undefined, private pics: Pictures | undefined) {
    this.dom = this.draw(node);
  }

  /** [live]: the element that stays on screen (its pictures get the error card); false for one only read for its size. */
  private draw(node: Node, live = true): HTMLElement {
    const b = blockOf(node);
    const el = toDom(embedNode(b as Extract<typeof b, { type: 'embed' }>, this.pics), this.view.dom.ownerDocument) as HTMLElement;
    el.contentEditable = 'false';
    for (const img of Array.from(el.querySelectorAll('img'))) {
      img.draggable = false; // a picture dragged out would arrive as a new file
      if (live) {
        cardOnError(img);
        img.addEventListener('load', () => this.place());
      }
    }
    return el;
  }

  /** Same file, another size: the picture on screen is kept and only its size changes (a drag does this at every step). */
  update(node: Node): boolean {
    if (node.type !== this.node.type) return false;
    if (node.attrs.width === this.node.attrs.width && node.attrs.height === this.node.attrs.height && node.attrs.target === this.node.attrs.target
      && node.attrs.alias === this.node.attrs.alias && node.attrs.depth === this.node.attrs.depth) { this.node = node; return true; }
    const next = this.draw(node, false);
    const img = this.dom.querySelector('img'), nextImg = next.querySelector('img');
    if (!img || !nextImg || node.attrs.target !== this.node.attrs.target || node.attrs.alias !== this.node.attrs.alias) return false;
    this.node = node;
    img.style.cssText = nextImg.style.cssText;
    this.dom.style.cssText = next.style.cssText;
    this.place();
    return true;
  }

  selectNode(): void {
    this.dom.classList.add('ProseMirror-selectednode');
    const img = this.dom.querySelector('img.fn-img');
    if (!img || this.handles.length) return;
    for (const kind of ['right', 'corner'] as Kind[]) {
      const h = this.dom.ownerDocument.createElement('span');
      h.className = `fn-resize fn-resize-${kind}`;
      h.contentEditable = 'false';
      h.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // the editor keeps the focus
        e.stopPropagation();
        if (performance.now() - this.touchedAt < 800) return; // the mouse event of a finger that has been handled
        this.drag(kind, e, img as HTMLImageElement, false);
      });
      h.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.pointerType !== 'touch') return;
        // A finger (P3): the handle has a 44 px touch area (css.ts), and the drag follows pointer events, which a
        // phone sends all the way (it sends no mouse events while a finger moves).
        e.preventDefault(); // the editor keeps the focus, so the keyboard stays up
        this.touchedAt = performance.now();
        this.drag(kind, e, img as HTMLImageElement, true);
      });
      this.dom.appendChild(h);
      this.handles.push(h);
    }
    this.place();
  }

  deselectNode(): void {
    this.dom.classList.remove('ProseMirror-selectednode');
    for (const h of this.handles) h.remove();
    this.handles = [];
  }

  /** The handles sit on the picture's edges (the line itself is as wide as the note). */
  private place(): void {
    const img = this.dom.querySelector('img.fn-img') as HTMLImageElement | null;
    if (!img || !this.handles.length) return;
    const [right, corner] = this.handles;
    const x = img.offsetLeft + img.offsetWidth - 5;
    right.style.left = corner.style.left = `${x}px`;
    right.style.top = `${img.offsetTop + img.offsetHeight / 2 - 5}px`;
    corner.style.top = `${img.offsetTop + img.offsetHeight - 5}px`;
  }

  private drag(kind: Kind, down: MouseEvent | PointerEvent, img: HTMLImageElement, touch: boolean): void {
    const { view } = this;
    const pos0 = this.getPos();
    if (pos0 === undefined || img.offsetWidth < 1 || img.offsetHeight < 1) return; // not laid out yet: nothing to scale from
    this.cancel?.();
    const before = view.state.doc.nodeAt(pos0)!.attrs;
    const start = { w: img.offsetWidth, h: img.offsetHeight };
    // Screen px to the note's own px: the editor is zoomed with the map.
    const zoom = img.getBoundingClientRect().width / (img.offsetWidth || 1) || 1;
    // No wider than the note: the note's box grows with the picture (as it does for a table), up to the same limit.
    const max = WIDTH_MAX - (before.depth as number) * DEPTH_PX;
    let last = { w: start.w, h: start.h };
    // Nothing joins this drag in the undo history: close what came before.
    view.dispatch(closeHistory(view.state.tr));

    const apply = (size: { w: number; h: number } | null, history: boolean): void => {
      const pos = this.getPos();
      if (pos === undefined) return;
      const attrs = size ? { ...before, width: size.w, height: size.h } : before;
      let tr: Transaction = view.state.tr.setNodeMarkup(pos, undefined, attrs);
      // Only a picture that was already selected is a pure resize: selecting another one may need the view to follow.
      const sel = view.state.selection;
      const selected = sel instanceof NodeSelection && sel.from === pos;
      tr = tr.setSelection(NodeSelection.create(tr.doc, pos));
      if (selected) markResize(tr);
      if (!history) tr.setMeta('addToHistory', false);
      view.dispatch(history ? closeHistory(tr) : tr);
    };
    // The shared drag (ui/resize-drag.ts): the threshold, Escape and a lost button are its rules.
    this.cancel = dragResize(view.dom.ownerDocument, down, {
      zoom, threshold: 2, along: (dx, dy) => Math.max(Math.abs(dx), Math.abs(dy)), buttonGuard: !touch, events: touch ? 'pointer' : 'mouse',
      move: ({ dx, dy }) => {
        last = resizedPicture(start, { dx, dy }, max, kind === 'corner');
        apply(last, false);
      },
      end: ({ commit, moved }) => {
        this.cancel = null;
        if (!moved) return;
        // Back to how it was, then the result once: one undo step.
        apply(null, false);
        if (commit && (last.w !== start.w || last.h !== start.h)) apply(last, true);
        view.focus();
      },
    });
  }

  destroy(): void {
    this.cancel?.();
  }

  /** The handles' own events are theirs, not the editor's. */
  stopEvent(e: Event): boolean {
    return this.handles.includes(e.target as HTMLElement);
  }

  ignoreMutation(_m: ViewMutationRecord): boolean { return true; }
}
