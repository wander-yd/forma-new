// The crop frame over a whole picture (design picture-tools.md §4): what is cut away is faded, and the part kept has a
// bar on each side and a mark at each corner to drag. It lies over the pane in screen px, so the handles keep their size
// at any zoom; the crop itself is in fractions of the picture. While it is up it has the keys. This file is only the
// frame: when it starts and ends, and what is written, are the caller's (note/picture-tools.ts in a note box).

import { type Crop, type CropHandle, NO_CROP, dragCrop } from '../attach/crop';
import { dragResize } from './resize-drag';

/** Where the whole picture is drawn, in the pane's own px. */
export interface FrameRect { left: number; top: number; width: number; height: number }

export interface CropFrameHost {
  /** A key was pressed while the frame has the keys. */
  key(e: KeyboardEvent): void;
  /** The frame lost the focus to something else. */
  blur(e: FocusEvent): void;
}

const HANDLES: CropHandle[] = ['left', 'right', 'top', 'bottom', 'tl', 'tr', 'bl', 'br']; // corners last: they win where they meet

export class CropFrame {
  readonly dom: HTMLElement;
  private readonly keep: HTMLElement;
  private readonly handles = new Map<CropHandle, HTMLElement>();
  private value: Crop = NO_CROP;
  /** The whole picture in its own units (a note's px). */
  private size = { w: 1, h: 1 };
  /** Screen px per own unit. */
  private zoom = 1;
  /** Ends a drag that is going on (puts the crop back). */
  private cancel: (() => void) | null = null;
  /** Taken down: a focused element that is removed reports a blur, which is not the focus going anywhere. */
  private gone = false;

  constructor(private readonly doc: Document, host: CropFrameHost) {
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-cropframe';
    this.dom.tabIndex = -1;
    this.dom.setAttribute('role', 'group');
    this.dom.setAttribute('aria-label', 'Crop picture');
    // The map under the frame never sees a press on it (the wheel it does see), and a press does not move the focus. A
    // middle press pastes nothing either (Linux).
    this.dom.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.button === 1) e.preventDefault(); });
    this.dom.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.dom.addEventListener('dblclick', (e) => e.stopPropagation());
    this.dom.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.dom.addEventListener('keydown', (e) => { e.stopPropagation(); e.preventDefault(); host.key(e); });
    this.dom.addEventListener('blur', (e) => { if (!this.gone) host.blur(e); });
    const clip = doc.createElement('div');
    clip.className = 'fn-cropframe-clip';
    this.keep = doc.createElement('div');
    this.keep.className = 'fn-cropframe-keep';
    clip.appendChild(this.keep);
    this.dom.appendChild(clip);
    for (const at of HANDLES) {
      const h = doc.createElement('span');
      h.className = `fn-crophandle fn-crophandle-${at}`;
      h.dataset.handle = at;
      h.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !e.isPrimary) return; // a second finger does not take a drag over
        e.preventDefault();
        e.stopPropagation();
        this.drag(at, e);
      });
      this.dom.appendChild(h);
      this.handles.set(at, h);
    }
  }

  /** What is cut away as the frame stands. */
  get crop(): Crop { return this.value; }

  /** The picture is [size] big in its own units, and [crop] is cut from it. */
  set(size: { w: number; h: number }, crop: Crop): void {
    this.size = size;
    this.value = crop;
    this.draw();
  }

  /** Keeps the whole picture. */
  whole(): void {
    this.cancelDrag();
    this.value = NO_CROP;
    this.draw();
  }

  /** Lies over the whole picture, which is drawn at [at] in [pane]. */
  place(pane: HTMLElement, at: FrameRect): void {
    if (this.dom.parentElement !== pane) pane.appendChild(this.dom);
    this.zoom = at.width / this.size.w || 1;
    Object.assign(this.dom.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
  }

  focus(): void { this.dom.focus({ preventScroll: true }); }

  /** Puts a drag that is going on back; true if there was one. */
  cancelDrag(): boolean {
    const cancel = this.cancel;
    cancel?.();
    return !!cancel;
  }

  destroy(): void {
    this.gone = true;
    this.cancelDrag();
    this.dom.remove();
  }

  private draw(): void {
    const { l, t, r, b } = this.value;
    const pc = (n: number): string => `${n * 100}%`;
    const w = 1 - l - r, h = 1 - t - b;
    Object.assign(this.keep.style, { left: pc(l), top: pc(t), width: pc(w), height: pc(h) });
    for (const [at, el] of this.handles) {
      const x = at === 'left' || at === 'tl' || at === 'bl' ? l : at === 'right' || at === 'tr' || at === 'br' ? l + w : l + w / 2;
      const y = at === 'top' || at === 'tl' || at === 'tr' ? t : at === 'bottom' || at === 'bl' || at === 'br' ? t + h : t + h / 2;
      el.style.left = pc(x);
      el.style.top = pc(y);
    }
  }

  private drag(at: CropHandle, down: PointerEvent): void {
    this.cancelDrag();
    const from = this.value;
    const end = dragResize(this.doc, down, {
      zoom: this.zoom, threshold: 1,
      move: ({ dx, dy }) => { this.value = dragCrop(this.size, from, at, dx, dy); this.draw(); },
      end: ({ commit }) => {
        this.cancel = null;
        if (!commit) { this.value = from; this.draw(); }
      },
    });
    this.cancel = end;
  }
}
