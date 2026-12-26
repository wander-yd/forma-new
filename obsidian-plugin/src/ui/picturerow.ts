// The buttons over a selected picture of the map and crop mode there (design picture-tools.md, P5): a free picture, a
// picture Node and a picture among the words of a Node's title, on a desktop. The bar and the frame are those of a note
// box's picture (ui/picturebar.ts, ui/cropframe.ts). Crop mode lays the whole picture over the map where it would be,
// so nothing on the map moves until Done (or Enter, or a press somewhere else), which is one undo step; Cancel or Escape
// leaves it as it was. Which picture it is and what the buttons write are the screen's (screen/pictures.ts).

import { type Crop, isCropped, sameCrop, wholeSize } from '../attach/crop';
import type { Rect } from '../attach/resize';
import { COPY, DELETE, openInObsidianItem, resetSizeItem } from '../menuitems';
import { ensureNoteStyles } from '../note/css';
import type { IconFn } from '../core/platform';
import { CropFrame } from './cropframe';
import { type BarItem, PictureBar } from './picturebar';

/** A picture of the map as the buttons see it. */
export interface MapPicture {
  /** Tells one picture from another: the ⋯ list closes, and crop mode ends, when it changes. */
  key: string;
  /** What the file says of it now: a change under a crop frame (an undo, a sync) drops the crop. */
  line: string;
  /** The file it shows, and where to load it from. */
  target: string;
  url: string;
  crop: Crop;
  /** The part shown, on the map. */
  rect: Rect;
  full(): void;
  copy(): void;
  reset(): void;
  open(): void;
  remove(): void;
  setCrop(crop: Crop): void;
}

export interface PictureRowSurface {
  /** The pane the bar and the frame lie in (the map's). */
  readonly pane: HTMLElement;
  /** The picture the buttons are for now; null: none, or something else has the screen. */
  current(): MapPicture | null;
  /** Picture [key] as it is now, whatever is selected. */
  find(key: string): MapPicture | null;
  /** A rectangle of the map in the pane's px. */
  toPane(r: Rect): Rect;
  /** px at the pane's top that something covers. */
  inset(): number;
  readonly icon?: IconFn;
  /** A drag began or ended ([PictureRow.dragging]). */
  dragged?(): void;
  /** The map takes the keys again. */
  focus(): void;
}

/** More room than a note box's bar leaves: the handles at a picture's corners reach a little over it. */
const CLEAR = 4;
/** Under the picture the dot a connector is pulled from comes first (space/connectors.ts), in map px. */
const DOT_ROOM = 13;
/** A pointer that moved this far is dragging something: the bar waits until it is up. */
const DRAG = 4;

const words = (item: { title: string; icon?: string }): { label: string; icon: string } => ({ label: item.title, icon: item.icon ?? '' });

/** The crop mode that is up. */
interface Cropping {
  key: string;
  line: string;
  from: Crop;
  rect: Rect;
  frame: CropFrame;
  /** The whole picture, under the frame. */
  img: HTMLImageElement;
  off(): void;
}

export class PictureRow {
  private bar: PictureBar | null = null;
  private mode: Cropping | null = null;
  /** The picture the ⋯ list was opened for. */
  private at = '';
  /** Something is being dragged. */
  private held = false;

  constructor(private readonly s: PictureRowSurface) {}

  /** Watches for drags, so that the bar is out of the way of one. Gives what stops it. */
  watch(): () => void {
    const win = this.s.pane.ownerDocument.defaultView;
    if (!win) return () => {};
    let down: { x: number; y: number; id: number } | null = null;
    const start = (e: PointerEvent): void => { if (!this.owns(e.target)) down = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
    const move = (e: PointerEvent): void => {
      if (this.held || down?.id !== e.pointerId || Math.hypot(e.clientX - down.x, e.clientY - down.y) <= DRAG) return;
      this.held = true;
      this.update();
      this.s.dragged?.();
    };
    const end = (e: PointerEvent): void => {
      if (down?.id !== e.pointerId) return;
      down = null;
      if (!this.held) return;
      this.held = false;
      win.setTimeout(() => { this.update(); this.s.dragged?.(); }, 0); // after what the drop does to the map
    };
    const all: [string, (e: PointerEvent) => void][] = [['pointerdown', start], ['pointermove', move], ['pointerup', end], ['pointercancel', end]];
    for (const [type, f] of all) win.addEventListener(type, f as EventListener, true);
    return () => { for (const [type, f] of all) win.removeEventListener(type, f as EventListener, true); };
  }

  /** Is something being dragged on the map? */
  get dragging(): boolean { return this.held; }

  /** Is crop mode up? It has all the keys. */
  get cropping(): boolean { return this.mode !== null; }

  /** Shows, hides and moves the bar (and the crop frame) for the map as it is now. */
  update(): void {
    const m = this.mode;
    if (m) {
      const p = this.s.find(m.key);
      if (p && p.line === m.line) { this.place(p.rect); return; }
      this.leaveCrop(); // it changed under the frame: nothing is written
      this.s.focus();
    }
    const p = this.held ? null : this.s.current();
    if (!p) { this.bar?.hide(); return; }
    const pane = this.s.pane, box = this.s.toPane(p.rect), inset = this.s.inset();
    // The picture is out of the pane: no bar at the edge pointing at nothing.
    if (box.y + box.h < inset || box.y > pane.clientHeight || box.x + box.w < 0 || box.x > pane.clientWidth) { this.bar?.hide(); return; }
    if (p.key !== this.at) this.bar?.closeMore();
    this.at = p.key;
    const key = p.key;
    // Asked again at the press: the file may have changed since the bar was placed.
    const on = (run: (now: MapPicture) => void) => (): void => { const now = this.s.find(key); if (now) run(now); };
    this.show([
      { id: 'crop', label: 'Crop', icon: 'crop', run: on((now) => this.startCrop(now)) },
      { id: 'full', label: 'Full screen', icon: 'maximize', run: on((now) => now.full()) },
      { id: 'copy', ...words(COPY), run: on((now) => now.copy()) },
      { id: 'reset', ...words(resetSizeItem('')), run: on((now) => now.reset()) },
    ], [
      { id: 'open', ...words(openInObsidianItem('')), run: on((now) => now.open()) },
      { id: 'delete', ...words(DELETE), run: on((now) => now.remove()) },
    ], box, CLEAR, (DOT_ROOM * box.h) / Math.max(1, p.rect.h));
  }

  /** A key in crop mode: Enter is Done, Escape undoes a drag or is Cancel. */
  key(e: KeyboardEvent): void {
    if (e.isComposing) return;
    if (e.key === 'Enter') this.endCrop(true);
    else if (e.key === 'Escape' && !this.mode?.frame.cancelDrag()) this.endCrop(false);
  }

  /** Closes the ⋯ list; true if it was open (Escape). */
  closeMenu(): boolean { return this.bar?.closeMore() ?? false; }

  /** Another file, or the map goes: crop mode ends with nothing written. */
  reset(): void {
    if (this.mode) this.leaveCrop();
    this.held = false;
    this.bar?.hide();
  }

  private owns(el: EventTarget | null): boolean {
    const node = el as Node | null;
    return !!node && !!(this.bar?.dom.contains(node) || this.mode?.frame.dom.contains(node));
  }

  private show(items: BarItem[], more: BarItem[], box: Rect, clear: number, under = clear): void {
    const doc = this.s.pane.ownerDocument;
    ensureNoteStyles(doc);
    this.bar ??= new PictureBar(doc);
    this.bar.show(items, more, this.s.pane, { left: box.x, top: box.y - clear, right: box.x + box.w, bottom: box.y + box.h + under }, this.s.inset(), this.s.icon);
  }

  private startCrop(p: MapPicture): void {
    const pane = this.s.pane, doc = pane.ownerDocument, win = doc.defaultView!;
    const img = doc.createElement('img');
    img.className = 'fn-mapcrop';
    img.src = p.url;
    img.alt = '';
    img.draggable = false;
    const frame = new CropFrame(doc, { key: (e) => this.key(e), blur: () => {} });
    // A press anywhere else is Done; it then does what it does there.
    const outside = (e: PointerEvent): void => { if (!this.owns(e.target)) this.endCrop(true); };
    win.addEventListener('pointerdown', outside, true);
    this.mode = { key: p.key, line: p.line, from: p.crop, rect: p.rect, frame, img, off: () => win.removeEventListener('pointerdown', outside, true) };
    frame.set(wholeSize(p.rect, p.crop), p.crop);
    pane.classList.add('fn-mapcropping');
    pane.appendChild(img);
    this.bar?.closeMore();
    this.place(p.rect);
    frame.focus();
  }

  /** The whole picture, the frame over it and the bar over the frame, where the map has the picture now. */
  private place(rect: Rect): void {
    const m = this.mode!;
    const whole = wholeSize(rect, m.from);
    const at = this.s.toPane({ x: rect.x - m.from.l * whole.w, y: rect.y - m.from.t * whole.h, w: whole.w, h: whole.h });
    Object.assign(m.img.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
    m.frame.place(this.s.pane, { left: at.x, top: at.y, width: at.w, height: at.h });
    this.show([
      { id: 'done', label: 'Done', icon: 'check', run: () => this.endCrop(true) },
      { id: 'cancel', label: 'Cancel', icon: 'x', run: () => this.endCrop(false) },
      { id: 'whole', label: 'Whole picture', icon: 'undo-2', run: () => m.frame.whole() },
    ], [], at, 0);
  }

  private endCrop(keep: boolean): void {
    const m = this.mode;
    if (!m) return;
    const crop = m.frame.crop;
    this.leaveCrop();
    this.s.focus();
    const now = this.s.find(m.key);
    if (keep && now && now.line === m.line && !sameCrop(crop, m.from) && (isCropped(crop) || isCropped(m.from))) now.setCrop(crop);
    this.update();
  }

  private leaveCrop(): void {
    const m = this.mode!;
    this.mode = null;
    m.off();
    m.frame.destroy();
    m.img.remove();
    this.s.pane.classList.remove('fn-mapcropping');
    this.bar?.hide();
  }
}
