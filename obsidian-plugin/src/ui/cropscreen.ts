// Cropping on a phone (design picture-tools.md §5): the whole picture over the whole view, under the same crop frame as
// on a desktop (ui/cropframe.ts) with 44 px handles, Cancel and Done above it and Whole picture below. There is no zoom
// here, so a second finger moves nothing. Enter is Done, Escape undoes a drag or is Cancel. This file is only the
// screen: what is written is the caller's (mapview/notepage.ts).

import type { Crop } from '../attach/crop';
import type { IconFn } from '../core/platform';
import { CropFrame } from './cropframe';
import { ensureViewerStyles, keepFromMap, viewerButton } from './pictureview';

const STYLE_ID = 'forma-crop-screen-styles';
const CSS = `
.fn-pcrop { position: absolute; inset: 0; z-index: 51; display: flex; flex-direction: column; background: #000; touch-action: none; overflow: hidden; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.fn-pcrop:focus { outline: none; }
.fn-pcrop-top { flex: none; display: flex; justify-content: space-between; padding: 8px 12px; }
.fn-pcrop-top .fn-pview-btn[data-pic="done"] { background: var(--forma-interactive-accent, #7b6cd9); color: var(--forma-text-on-accent, #fff); }
.fn-pcrop-stage { flex: 1; min-height: 0; position: relative; margin: 24px; }
.fn-pcrop-stage > img { position: absolute; max-width: none; pointer-events: none; }
.fn-pcrop-bottom { flex: none; display: flex; justify-content: center; padding: 8px 8px var(--fn-room, 64px); }
.fn-pcrop .fn-cropframe-keep { outline: none; box-shadow: 0 0 0 1px #fff inset, 0 0 0 9999px rgba(0,0,0,0.65); }
.fn-pcrop .fn-crophandle { width: 44px; height: 44px; margin: -22px 0 0 -22px; }
.fn-pcrop .fn-crophandle::after { background: #fff; border-color: #111; border-radius: 3px; }
.fn-pcrop .fn-crophandle-left::after, .fn-pcrop .fn-crophandle-right::after { left: 18px; top: 7px; width: 8px; height: 30px; }
.fn-pcrop .fn-crophandle-top::after, .fn-pcrop .fn-crophandle-bottom::after { left: 7px; top: 18px; width: 30px; height: 8px; }
.fn-pcrop .fn-crophandle-tl::after, .fn-pcrop .fn-crophandle-tr::after, .fn-pcrop .fn-crophandle-bl::after, .fn-pcrop .fn-crophandle-br::after { left: 13px; top: 13px; width: 18px; height: 18px; }
`;

export interface CropScreenOptions {
  src: string;
  alt: string;
  /** The whole picture's size in the note's px (what the line stores), and what is cut from it now. */
  whole: { w: number; h: number };
  from: Crop;
  icon?: IconFn;
  /** px the bottom must stay clear of (Obsidian's bottom bar); null: the default. */
  room: number | null;
  /** Done with the crop as it stands, or null: Cancel. The screen is gone by then. */
  end(crop: Crop | null): void;
}

export class CropScreen {
  private off: (() => void) | null = null;

  constructor(private readonly host: HTMLElement) {}

  get isOpen(): boolean { return this.off !== null; }

  open(o: CropScreenOptions): void {
    this.close();
    const doc = this.host.ownerDocument, win = doc.defaultView!;
    ensureViewerStyles(doc);
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = STYLE_ID;
      doc.head.appendChild(style);
    }
    if (style.textContent !== CSS) style.textContent = CSS;
    const el = doc.createElement('div');
    el.className = 'fn-pcrop';
    el.setAttribute('data-picture-crop', '1');
    if (o.room !== null) el.style.setProperty('--fn-room', `${o.room}px`);
    const stage = doc.createElement('div');
    stage.className = 'fn-pcrop-stage';
    const img = doc.createElement('img');
    img.src = o.src;
    img.alt = o.alt;
    img.draggable = false;
    stage.appendChild(img);
    const frame = new CropFrame(doc, { key: () => {}, blur: () => {} });
    const end = (keep: boolean): void => {
      const crop = frame.crop;
      this.close();
      o.end(keep ? crop : null);
    };
    const top = doc.createElement('div');
    top.className = 'fn-pcrop-top';
    top.append(
      viewerButton(doc, 'cancel', 'Cancel', null, o.icon, () => end(false)),
      viewerButton(doc, 'done', 'Done', 'check', o.icon, () => end(true)));
    const bottom = doc.createElement('div');
    bottom.className = 'fn-pcrop-bottom';
    bottom.appendChild(viewerButton(doc, 'whole', 'Whole picture', 'undo-2', o.icon, () => frame.whole()));
    el.append(top, stage, bottom);
    keepFromMap(el);
    // The picture as large as the room between the buttons holds, and the frame over it.
    frame.set(o.whole, o.from);
    const place = (): void => {
      const s = Math.min(stage.clientWidth / o.whole.w, stage.clientHeight / o.whole.h);
      if (!(s > 0)) return;
      const at = { width: o.whole.w * s, height: o.whole.h * s, left: (stage.clientWidth - o.whole.w * s) / 2, top: (stage.clientHeight - o.whole.h * s) / 2 };
      Object.assign(img.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
      frame.cancelDrag(); // the scale changes: a drag that is going on is put back
      frame.place(stage, at);
    };
    // Every key is the screen's: Delete must not reach what is selected under it.
    const key = (e: KeyboardEvent): void => {
      e.stopPropagation();
      e.preventDefault();
      if (e.isComposing) return;
      if (e.key === 'Enter') end(true);
      else if (e.key === 'Escape' && !frame.cancelDrag()) end(false);
    };
    doc.addEventListener('keydown', key, true);
    const before = doc.activeElement as HTMLElement | null;
    this.host.appendChild(el);
    const resized = new win.ResizeObserver(place);
    resized.observe(stage);
    this.off = () => {
      resized.disconnect();
      doc.removeEventListener('keydown', key, true);
      frame.destroy();
      el.remove();
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
    place();
    frame.focus();
  }

  /** Takes the screen away; nothing is said to whoever opened it. */
  close(): void {
    const off = this.off;
    this.off = null;
    off?.();
  }
}
