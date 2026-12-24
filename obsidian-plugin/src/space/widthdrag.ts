// Dragging a selected Node's side border to set its width (Xmind's topic-resize-handle), or a note's right border or
// round handle (OneNote). The Node is laid out at the new width while the pointer moves; letting go writes the width
// once, as one undo step; a tap or a cancelled press puts the old width back. Moved out of view.ts (refactor R7d,
// docs/design/code-architecture.md).
//
// The gestures (space/gestures.ts) say when a press is on a border and feed this the pointer; the rules of a resize
// drag (the tap threshold, the one end) are the shared ones of ui/resize-drag.ts. A width drag never moves the map.

import { Box, NOTE, whenRoom } from '../layout';
import { setWidth } from '../edit';
import { resizeEdgeAt, resizedWidth } from '../drag';
import { resizeGesture, ResizeGesture } from '../ui/resize-drag';
import { findTopic } from '../xmind';
import type { ViewHost } from '../viewhost';
import { font } from './font';

interface Point { x: number; y: number }

/** What a width drag asks of the view. */
export interface WidthDragSurface {
  /** The open document and its undo steps (viewhost.ts). */
  readonly host: ViewHost;
  /** The map's zoom now. */
  scale(): number;
  /** Draws the map again. */
  render(): void;
  /** The mouse cursor over the map ('' for the usual one). */
  cursor(css: string): void;
  /** The page's frames: the live layout is drawn once a frame. */
  readonly timers: { requestAnimationFrame(f: () => void): number; cancelAnimationFrame(id: number): void };
}

export class WidthDrag {
  private resize: {
    id: string; edge: 'left' | 'right'; oldW: number; oldH: number; min: number;
    /** The shared drag (ui/resize-drag.ts): the tap threshold and the one end. */
    drag: ResizeGesture;
    /** A note's top-left corner when the drag began: it stays there while the note grows right and down. */
    anchor?: Point;
    w: number; original: unknown;
  } | null = null;
  private resizeFrame = 0;

  constructor(private readonly view: WidthDragSurface) {}

  /** Is a border being dragged? */
  get active(): boolean { return this.resize !== null; }

  /** The note whose width is being dragged and its top-left corner, which stays where it is (right edge only). */
  get pinned(): { id: string; x: number; y: number } | null {
    return this.resize?.anchor ? { id: this.resize.id, ...this.resize.anchor } : null;
  }

  /** Which side border of the selected box [b] the map point [w] grabs. A note only has its right one (OneNote). */
  edgeAt(b: Box, w: Point, tolerance: number): 'left' | 'right' | null {
    if (b.panel || b.page) return null; // a page's title is as wide as its words (and its line)
    const edge = resizeEdgeAt(b, w, this.view.scale(), tolerance);
    return b.noteLines && edge === 'left' ? null : edge;
  }

  /** A press on [edge] of [box] at [at] (view px): the drag begins. */
  start(box: Box, edge: 'left' | 'right', at: Point): void {
    const host = this.view.host;
    const t = host.doc ? findTopic(host.doc.sheets[0].rootTopic, box.id) : null;
    if (!t) return;
    host.finishEditing?.(true);
    const f = font(box.depth);
    const min = box.noteLines ? NOTE.minW : 2 * f.padX + f.size + (box.num?.w ?? 0) + whenRoom(box); // Xmind: the text's minimum width plus paddings; here about one letter.
    const drag = resizeGesture(at, {
      zoom: this.view.scale(), threshold: 2, along: (dx) => dx, // a tap cancels (Xmind)
      move: ({ dx }) => {
        const r = this.resize;
        const t = r && host.doc ? findTopic(host.doc.sheets[0].rootTopic, r.id) : null;
        if (!r || !t) return;
        r.w = resizedWidth(r.oldW, r.edge, 0, dx, r.min);
        t.customWidth = Math.round(r.w);
        if (!this.resizeFrame) {
          this.resizeFrame = this.view.timers.requestAnimationFrame(() => {
            this.resizeFrame = 0;
            if (this.resize) this.view.render();
          });
        }
      },
      end: ({ commit, moved }) => this.finish(commit && moved),
    });
    this.resize = {
      id: box.id, edge, oldW: box.w, oldH: box.h, drag,
      anchor: box.noteLines ? { x: box.x, y: box.y } : undefined,
      min, w: box.w, original: t.customWidth,
    };
    this.view.cursor('ew-resize');
  }

  /** Live preview: the topic is laid out at the new width until the pointer lifts. */
  move(p: Point): void {
    this.resize?.drag.move(p.x, p.y);
  }

  /** Lets go: puts the old width back, then applies the new one as one undo step. */
  end(commit: boolean): void {
    this.resize?.drag.end(commit);
  }

  /** The drag's one end: [write] is true only for a drop that went past the tap threshold. */
  private finish(write: boolean): void {
    const host = this.view.host;
    const r = this.resize;
    this.resize = null;
    this.view.cursor('');
    this.view.timers.cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = 0;
    const root = host.doc?.sheets[0].rootTopic;
    const t = r && root ? findTopic(root, r.id) : null;
    if (!r || !root || !t) return;
    if (r.original === undefined) delete t.customWidth;
    else t.customWidth = r.original;
    this.view.render();
    if (write) {
      host.change(() => setWidth(root, r.id, r.w, r.oldW, r.edge, r.min));
    }
  }
}
