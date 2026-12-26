// A picture shown full screen (the phone's note page, P1; a free picture; the Full screen button of a note box's
// picture): pinch to zoom, drag it when zoomed in, swipe down to close (the numbers are in note/page.ts). It lies over the whole view and takes every press, so the map under it
// never moves. The note page gives it a row of buttons under the picture (P4, design picture-tools.md §5).

import { type Crop, cropLayout } from '../attach/crop';
import type { IconFn } from '../core/platform';
import { clampZoom, swipeCloses } from '../note/page';

const STYLE_ID = 'forma-picture-view-styles';
const CSS = `
.fn-pview { position: absolute; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.92); touch-action: none; overflow: hidden; }
.fn-pview:focus { outline: none; }
.fn-pview > img { max-width: 100%; max-height: 100%; object-fit: contain; transform-origin: center; user-select: none; -webkit-user-select: none; }
.fn-pview-crop { position: relative; flex: none; overflow: hidden; transform-origin: center; }
.fn-pview-crop > img { position: absolute; max-width: none; user-select: none; -webkit-user-select: none; }
.fn-pview-diagram.fn-note { flex: none; padding: 16px; border-radius: 8px; background: var(--forma-background-primary, #ffffff); transform-origin: center; }
.fn-pview-diagram.fn-note > .fn-diagram { margin: 0; max-width: none; }
.fn-pview-diagram.fn-note > .fn-diagram > svg { max-width: none; }
.fn-pview-x { position: absolute; z-index: 1; top: 8px; right: 8px; width: 44px; height: 44px; border: none; border-radius: 22px; background: rgba(0,0,0,0.5); color: #fff; font-size: 18px; box-shadow: none; }
.fn-pview.fn-pview-tools { box-sizing: border-box; padding: 56px 0 calc(var(--fn-room, 64px) + 60px); }
.fn-pview-bar { position: absolute; z-index: 1; left: 0; right: 0; bottom: 0; display: flex; justify-content: center; gap: 10px; padding: 8px 8px var(--fn-room, 64px); }
.fn-pview-btn { display: flex; align-items: center; justify-content: center; gap: 6px; flex: none; height: 44px; padding: 0 16px; border: none; border-radius: 22px; background: rgba(60,60,60,0.9); color: #fff; font-size: 15px; box-shadow: none; }
.fn-pview-btn svg { width: 18px; height: 18px; }
.fn-pview-btn-icon { display: flex; }
`;

/** The viewer's styles, added to the page once (the viewer is used by the phone's note page and by a free picture on the map). */
export function ensureViewerStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== CSS) el.textContent = CSS;
}

/** A button under or over a full-screen picture. [icon]: its Lucide name, drawn by [draw] (without it, words only). */
export function viewerButton(doc: Document, id: string, label: string, icon: string | null, draw: IconFn | undefined, run: () => void): HTMLButtonElement {
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'fn-pview-btn';
  b.dataset.pic = id;
  b.setAttribute('aria-label', label);
  if (icon !== null && draw) {
    const i = doc.createElement('span');
    i.className = 'fn-pview-btn-icon';
    draw(i, icon);
    b.appendChild(i);
  }
  b.appendChild(doc.createTextNode(label));
  b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
  return b;
}

/** Gives [box] the size [w]x[h] made to fit the viewer [el] (less [pad] at the sides), [most] times it at most. */
function sizeToFit(el: HTMLElement, box: HTMLElement, w: number, h: number, most: number, pad = 0): void {
  if (!(w > 0 && h > 0)) return;
  const css = el.ownerDocument.defaultView!.getComputedStyle(el);
  const room = el.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - 2 * pad;
  const s = Math.min(most, (el.clientWidth - 2 * pad) / w, room / h);
  box.style.width = `${w * s}px`;
  box.style.height = `${h * s}px`;
}

/** Nothing under [el] hears what is done on it. */
export function keepFromMap(el: HTMLElement): void {
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'contextmenu']) {
    el.addEventListener(t, (e) => e.stopPropagation());
  }
}

/** The buttons under the picture. [run] gets the drawn picture (its own size, once it has loaded). */
export interface ViewerTools {
  items: { id: string; label: string; icon: string; run(img: HTMLImageElement): void }[];
  icon?: IconFn;
  /** px the bottom must stay clear of (Obsidian's bottom bar); null: the default. */
  room: number | null;
}

export class PictureViewer {
  private el: HTMLElement | null = null;
  private off: (() => void) | null = null;
  /** What had the keys before the viewer took them. */
  private before: HTMLElement | null = null;

  constructor(private readonly host: HTMLElement) {}

  get isOpen(): boolean { return this.el !== null; }

  /** [crop]: only the part it leaves is shown, as the picture is where it was pressed. */
  open(src: string, alt: string, crop?: Crop, tools?: ViewerTools): void {
    const doc = this.host.ownerDocument;
    const img = doc.createElement('img');
    img.src = src;
    img.alt = alt;
    img.draggable = false;
    // What is zoomed and moved: the picture, or the box that shows its part.
    let shown: HTMLElement = img;
    let fit: (el: HTMLElement) => void = () => {};
    if (crop) {
      const box = doc.createElement('div');
      box.className = 'fn-pview-crop';
      const at = cropLayout(crop);
      Object.assign(img.style, { width: `${at.width}%`, height: `${at.height}%`, left: `${at.left}%`, top: `${at.top}%` });
      box.appendChild(img);
      shown = box;
      let view: HTMLElement | null = null;
      // As large as the screen holds, never larger than the file (as an uncropped one).
      fit = (el) => {
        view = el;
        sizeToFit(el, box, img.naturalWidth * (1 - crop.l - crop.r), img.naturalHeight * (1 - crop.t - crop.b), 1);
      };
      img.addEventListener('load', () => { if (view) fit(view); });
    }
    this.show(shown, fit, tools, img);
  }

  /** A diagram's drawing (a copy of [svg]) as large as the screen holds, on the theme's background. [code]: a Code button under it. */
  openDiagram(svg: Element, code?: { run(): void; room: number | null }): void {
    const doc = this.host.ownerDocument;
    const box = doc.createElement('div');
    box.className = 'fn-note fn-pview-diagram';
    const inner = doc.createElement('div');
    inner.className = 'fn-diagram';
    const drawing = doc.importNode(svg, true) as SVGSVGElement;
    drawing.style.width = drawing.style.height = drawing.style.maxWidth = '100%';
    inner.appendChild(drawing);
    box.appendChild(inner);
    const [, , w, h] = (drawing.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
    // (A drawing is sharp at any size: it may fill the screen, up to three times its own size.)
    this.show(box, (el) => sizeToFit(el, inner, w, h, 3, 24));
    if (code) this.underDiagram(box, code, (el) => sizeToFit(el, inner, w, h, 3, 24));
  }

  private underDiagram(box: HTMLElement, code: { run(): void; room: number | null }, fit: (el: HTMLElement) => void): void {
    const el = this.el!, doc = el.ownerDocument;
    el.classList.add('fn-pview-tools');
    if (code.room !== null) el.style.setProperty('--fn-room', `${code.room}px`);
    const bar = doc.createElement('div');
    bar.className = 'fn-pview-bar';
    bar.appendChild(viewerButton(doc, 'code', 'Code', null, undefined, () => { this.close(); code.run(); }));
    el.appendChild(bar);
    fit(el); // (less room now)
    box.style.transform = 'translate(0px, 0px) scale(1)';
  }

  private show(shown: HTMLElement, fit: (el: HTMLElement) => void, tools?: ViewerTools, img?: HTMLImageElement): void {
    this.close();
    const doc = this.host.ownerDocument;
    ensureViewerStyles(doc);
    const el = doc.createElement('div');
    el.className = 'fn-pview';
    el.setAttribute('data-picture-view', '1');
    const x = doc.createElement('button');
    x.type = 'button';
    x.className = 'fn-pview-x';
    x.textContent = '✕';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
    el.append(shown, x);
    if (tools && img) {
      el.classList.add('fn-pview-tools');
      if (tools.room !== null) el.style.setProperty('--fn-room', `${tools.room}px`);
      const bar = doc.createElement('div');
      bar.className = 'fn-pview-bar';
      for (const item of tools.items) bar.appendChild(viewerButton(doc, item.id, item.label, item.icon, tools.icon, () => item.run(img)));
      el.appendChild(bar);
    }

    // Where the picture is: a zoom, a move, and a swipe down that is about to close it.
    let zoom = 1, mx = 0, my = 0, swipe = 0;
    const place = (): void => {
      shown.style.transform = `translate(${mx}px, ${my + swipe}px) scale(${zoom})`;
      el.style.background = `rgba(0,0,0,${Math.max(0.35, 0.92 - swipe / 600)})`;
    };
    const down = new Map<number, { x: number; y: number }>();
    let startDist = 0, startZoom = 1;
    // Two fingers were down: what the one left does until it lifts is not a swipe.
    let pinched = false;
    const spread = (): number => {
      const [a, b] = [...down.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      el.setPointerCapture?.(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 2) { startDist = spread() || 1; startZoom = zoom; swipe = 0; pinched = true; }
    });
    el.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (down.size >= 2) zoom = clampZoom((startZoom * spread()) / startDist);
      else if (zoom > 1.05) { mx += dx; my += dy; } else if (!pinched) swipe = Math.max(0, swipe + dy);
      place();
    });
    const up = (e: PointerEvent): void => {
      if (!down.delete(e.pointerId) || down.size > 0) return;
      pinched = false;
      if (e.type === 'pointerup' && swipeCloses(swipe, zoom)) { this.close(); return; }
      swipe = 0;
      if (zoom <= 1.05) { zoom = 1; mx = 0; my = 0; }
      place();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    keepFromMap(el);
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.close(); } };
    doc.addEventListener('keydown', esc, true);
    const win = doc.defaultView;
    const resized = (): void => fit(el);
    win?.addEventListener('resize', resized);
    this.off = () => { doc.removeEventListener('keydown', esc, true); win?.removeEventListener('resize', resized); };
    this.host.appendChild(el);
    this.el = el;
    fit(el);
    place();
    // The keys are the viewer's while it is open: Delete must not reach what is selected under it.
    el.tabIndex = -1;
    this.before = doc.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });
  }

  close(): void {
    this.off?.();
    this.off = null;
    const held = !!this.el && this.el.contains(this.el.ownerDocument.activeElement);
    this.el?.remove();
    this.el = null;
    if (held && this.before?.isConnected) this.before.focus({ preventScroll: true });
    this.before = null;
  }
}
