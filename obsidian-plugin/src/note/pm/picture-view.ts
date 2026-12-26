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
import { cardOnError, fillVideos, firstPictureBox } from '../../attach/draw';
import { markedEmbed, shownPart } from '../../attach/crop';
import { embedNode } from '../../attach/markup';
import type { Pictures } from '../../attach/shown';
import { embedOf, embedText } from './convert';
import { WIDTH_MAX } from '../tablesize';
import { resizedPicture } from './pictures';
import { markResize } from './sizes';
import { dragResize } from '../../ui/resize-drag';

type Kind = 'right' | 'corner';

/** What the editor does with the link field of an attachment (selected, then Enter or "Show link"). */
export interface SourceHost {
  /** A finger types here: a selected attachment has a "Show link" button, as a phone has no handy Enter. */
  button: boolean;
  /** The field opened or closed. */
  opened(view: EmbedView | null): void;
  /** The field's line came, went or changed its height: what holds the editor takes its new size. */
  resized(): void;
  /** A drag that resizes an attachment began ([on]) or ended: what lies over it waits. */
  held?(on: boolean): void;
  /** The field closed with [value] typed for the attachment at [pos]. [next]: the caret goes on after it (Enter). */
  typed(pos: number, value: string, next: boolean): void;
  /** The focus went from the field to somewhere outside the editor. */
  left(to: globalThis.Node | null): void;
}

/** The view of each attachment on screen, so a key can reach the selected one. */
const views = new WeakMap<globalThis.Node, EmbedView>();

/** The view of the attachment at [pos], if one is drawn there. */
export function embedViewAt(view: EditorView, pos: number): EmbedView | null {
  const dom = view.nodeDOM(pos);
  return dom ? views.get(dom) ?? null : null;
}

export class EmbedView implements NodeView {
  dom: HTMLElement;
  private handles: HTMLElement[] = [];
  /** Ends a drag that is going on (puts the size back), so a closed or rebuilt view leaves nothing on the window. */
  private cancel: (() => void) | null = null;
  /** When a finger last pressed a handle: the mouse events a phone sends after a tap are not a new press. */
  private touchedAt = -1e9;
  /** The whole picture is shown in place of the cut one (crop mode). */
  private whole = false;
  /** The link field, while it is open; its button, while the attachment is selected on a phone. */
  private field: HTMLTextAreaElement | null = null;
  private button: HTMLButtonElement | null = null;

  /** [pdfShown]: PDF lines show their pages, and this is called when one is drawn (screen/pdfnotes.ts puts its picture on it). */
  constructor(private node: Node, private view: EditorView, private getPos: () => number | undefined, private pics: Pictures | undefined, private source?: SourceHost, private pdfShown?: () => void) {
    this.dom = this.draw(node);
    views.set(this.dom, this);
  }

  /** [live]: the element that stays on screen (its pictures get the error card); false for one only read for its size. */
  private draw(node: Node, live = true): HTMLElement {
    const inline = node.isInline;
    const el = toDom(embedNode({ ...embedOf(node), depth: inline ? 0 : node.attrs.depth as number }, this.pics, undefined, !!this.pdfShown), this.view.dom.ownerDocument) as HTMLElement;
    // Among a title's words it stands on a row of its own, as on the map.
    if (inline) el.classList.add('fn-title-file');
    el.contentEditable = 'false';
    if (live) fillVideos(el, this.pics);
    if (live && this.pdfShown && el.querySelector('.fn-pdf')) queueMicrotask(this.pdfShown); // (once it is in the page)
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
      && node.attrs.alias === this.node.attrs.alias && node.attrs.depth === this.node.attrs.depth
      && JSON.stringify(node.attrs.crop) === JSON.stringify(this.node.attrs.crop)) { this.node = node; return true; }
    if (this.whole) return false; // changed under a crop mode: it is drawn anew
    if (this.field) return false; // the file changed under an open field: it is drawn anew
    const next = this.draw(node, false);
    const img = firstPictureBox(this.dom), nextImg = firstPictureBox(next);
    // Another crop is another picture to draw.
    if (!img || !nextImg || node.attrs.target !== this.node.attrs.target || node.attrs.alias !== this.node.attrs.alias
      || JSON.stringify(node.attrs.crop) !== JSON.stringify(this.node.attrs.crop)) return false;
    this.node = node;
    img.style.cssText = nextImg.style.cssText;
    this.dom.style.cssText = next.style.cssText;
    this.place();
    return true;
  }

  /**
   * Crop mode: the whole picture, [size] big, in place of the part the line keeps, and no handles of its own; null draws
   * the line as it is again. The document does not change. Returns what is drawn now.
   */
  showWhole(size: { w: number; h: number } | null): HTMLElement | null {
    const now = firstPictureBox(this.dom);
    if (!now) return null;
    const node = size ? this.node.type.create({ ...this.node.attrs, width: size.w, height: size.h, crop: null }, null, this.node.marks) : this.node;
    const next = this.draw(node);
    const box = firstPictureBox(next);
    if (!box) return null;
    this.whole = size !== null;
    this.removeHandles();
    now.replaceWith(box);
    this.dom.classList.toggle('fn-sized', next.classList.contains('fn-sized'));
    this.dom.style.cssText = next.style.cssText;
    if (!size && this.dom.classList.contains('ProseMirror-selectednode')) this.selectNode();
    return box;
  }

  selectNode(): void {
    this.dom.classList.add('ProseMirror-selectednode');
    if (this.field || this.whole) return; // the field or the crop frame is up: no handles under it
    if (this.source?.button) this.addButton();
    const img = firstPictureBox(this.dom);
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
        this.drag(kind, e, img, false);
      });
      h.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.pointerType !== 'touch') return;
        // A finger (P3): the handle has a 44 px touch area (css.ts), and the drag follows pointer events, which a
        // phone sends all the way (it sends no mouse events while a finger moves).
        e.preventDefault(); // the editor keeps the focus, so the keyboard stays up
        this.touchedAt = performance.now();
        this.drag(kind, e, img, true);
      });
      this.dom.appendChild(h);
      this.handles.push(h);
    }
    this.place();
  }

  deselectNode(): void {
    this.dom.classList.remove('ProseMirror-selectednode');
    this.button?.remove();
    this.button = null;
    this.removeHandles();
  }

  private removeHandles(): void {
    for (const h of this.handles) h.remove();
    this.handles = [];
  }

  /**
   * Opens the field with the attachment's ![[...]] as a line above it, as Obsidian does: the picture stays, moved down,
   * and the note box or Node grows by the line.
   */
  showSource(): void {
    if (!this.source) return;
    if (this.field) { this.field.focus(); return; }
    const doc = this.dom.ownerDocument;
    // The field wraps and grows as a line of the note would: css.ts sizes its holder from the words ([data-value]).
    const line = doc.createElement('span');
    line.className = this.source.button ? 'fn-source-line fn-source-line-touch' : 'fn-source-line';
    const field = doc.createElement('textarea');
    field.rows = 1;
    field.cols = 1;
    field.className = 'fn-source';
    field.spellcheck = false;
    field.setAttribute('aria-label', 'Link of the attachment');
    field.value = line.dataset.value = embedText(this.node);
    field.addEventListener('input', () => {
      if (/[\r\n]/.test(field.value)) field.value = field.value.replace(/[\r\n]+/g, ' '); // pasted: a link is one line
      line.dataset.value = field.value;
      this.source?.resized();
    });
    field.addEventListener('keydown', (e) => {
      e.stopPropagation(); // the map and the editor have no use for what is typed here
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); this.closeSource(true, true); }
      else if (e.key === 'Escape') { e.preventDefault(); this.closeSource(false, true); }
      else if (e.key === 'Tab') e.preventDefault();
    });
    field.addEventListener('blur', (e) => {
      if (this.field !== field) return; // closed by a key already
      if (doc.activeElement === field) return; // another window came to the front: the field is as it was on return
      const to = e.relatedTarget as globalThis.Node | null;
      this.closeSource(true, false);
      this.source?.left(to);
    });
    this.field = field;
    this.button?.remove();
    this.button = null;
    this.removeHandles(); // a drag of one would rebuild the attachment under the field
    line.appendChild(field);
    this.dom.classList.add('fn-linking');
    this.dom.prepend(line);
    this.source.opened(this);
    this.source.resized();
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }

  /**
   * Closes the field, if it is open. [keep]: what was typed is written. [back]: the editor takes the keys again, with
   * the caret after the attachment when something was entered (Enter).
   */
  closeSource(keep: boolean, back: boolean): void {
    const field = this.field;
    if (!field) return;
    this.field = null;
    const pos = this.getPos(), value = field.value;
    this.source?.opened(null);
    if (back) this.view.focus(); // before the field goes: a focused element that is removed may report a blur
    field.parentElement?.remove();
    this.dom.classList.remove('fn-linking');
    if (this.dom.classList.contains('ProseMirror-selectednode')) this.selectNode(); // the handles and the button again
    this.source?.resized();
    if (keep && pos !== undefined) this.source?.typed(pos, value, back);
  }

  private addButton(): void {
    if (this.button || this.field) return;
    const b = this.dom.ownerDocument.createElement('button');
    b.type = 'button';
    b.className = 'fn-source-open';
    b.textContent = 'Show link';
    // The press must not move the editor's selection; the act is on release (WebKit gives no click after a held pointerdown).
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    b.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); this.showSource(); });
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); this.showSource(); } });
    this.button = b;
    this.dom.appendChild(b);
  }

  /** The handles sit on the picture's edges (the line itself is as wide as the note). */
  private place(): void {
    const img = firstPictureBox(this.dom);
    if (!img || !this.handles.length) return;
    const [right, corner] = this.handles;
    const x = img.offsetLeft + img.offsetWidth - 5;
    right.style.left = corner.style.left = `${x}px`;
    right.style.top = `${img.offsetTop + img.offsetHeight / 2 - 5}px`;
    corner.style.top = `${img.offsetTop + img.offsetHeight - 5}px`;
  }

  private drag(kind: Kind, down: MouseEvent | PointerEvent, img: HTMLElement, touch: boolean): void {
    const { view } = this;
    const pos0 = this.getPos();
    if (pos0 === undefined || img.offsetWidth < 1 || img.offsetHeight < 1) return; // not laid out yet: nothing to scale from
    this.cancel?.();
    const before = view.state.doc.nodeAt(pos0)!.attrs;
    const start = { w: img.offsetWidth, h: img.offsetHeight };
    // Screen px to the note's own px: the editor is zoomed with the map.
    const zoom = img.getBoundingClientRect().width / (img.offsetWidth || 1) || 1;
    // No wider than the note: the note's box grows with the picture (as it does for a table), up to the same limit.
    const max = WIDTH_MAX - ((before.depth as number | undefined) ?? 0) * DEPTH_PX;
    let last = start;
    // The phone's page shows a picture wider than itself smaller (notepage.ts): a finger's tremble must not write that
    // smaller size, so such a picture takes a real drag (8 px, the touch rule), inward, and is then sized from what is seen.
    const written = before.crop && before.width ? shownPart({ w: before.width as number, h: (before.height ?? before.width) as number }, before.crop).w : (before.width as number | null);
    const squeezed = touch && !!written && written - start.w > 1;
    // Nothing joins this drag in the undo history: close what came before.
    view.dispatch(closeHistory(view.state.tr));
    this.source?.held?.(true);

    const apply = (size: { w: number; h: number } | null, history: boolean): void => {
      const pos = this.getPos();
      if (pos === undefined) return;
      // The drag sizes what is shown; a cropped picture's line says the whole picture's size.
      let attrs = before;
      if (size) {
        const line = { target: before.target as string, width: size.w, height: size.h };
        const stored = before.crop ? markedEmbed(line, before.crop) : line;
        attrs = { ...before, width: stored.width, height: stored.height };
      }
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
      zoom, threshold: squeezed ? 8 : 2, along: (dx, dy) => Math.max(Math.abs(dx), Math.abs(dy)), buttonGuard: !touch, events: touch ? 'pointer' : 'mouse',
      move: ({ dx, dy }) => {
        last = resizedPicture(start, { dx, dy }, max, kind === 'corner');
        // A squeezed picture cannot be shown bigger here: outward, the line keeps its own size.
        if (squeezed && last.w >= start.w) last = start;
        apply(last === start ? null : last, false);
      },
      end: ({ commit, moved }) => {
        this.cancel = null;
        this.source?.held?.(false);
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
    if (this.field) {
      this.field = null;
      this.source?.opened(null);
    }
  }

  /** The handles' own events are theirs, not the editor's; so are those of the link field and its button. */
  stopEvent(e: Event): boolean {
    const t = e.target as HTMLElement;
    return this.handles.includes(t) || t === this.field || (!!this.field && t === this.field.parentElement) || t === this.button;
  }

  ignoreMutation(_m: ViewMutationRecord): boolean { return true; }
}
