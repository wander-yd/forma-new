// A picture shown full screen (the phone's note page, P1; a free picture; the Full screen button of a note box's
// picture): pinch to zoom, drag it when zoomed in, swipe down to close (the numbers are in note/page.ts). It lies over the whole view and takes every press, so the map under it
// never moves.

import { clampZoom, swipeCloses } from '../note/page';

const STYLE_ID = 'forma-picture-view-styles';
const CSS = `
.fn-pview { position: absolute; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.92); touch-action: none; overflow: hidden; }
.fn-pview:focus { outline: none; }
.fn-pview img { max-width: 100%; max-height: 100%; object-fit: contain; transform-origin: center; user-select: none; -webkit-user-select: none; }
.fn-pview-x { position: absolute; top: 8px; right: 8px; width: 44px; height: 44px; border: none; border-radius: 22px; background: rgba(0,0,0,0.5); color: #fff; font-size: 18px; box-shadow: none; }
`;

/** The viewer's styles, added to the page once (the viewer is used by the phone's note page and by a free picture on the map). */
function ensureStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== CSS) el.textContent = CSS;
}

export class PictureViewer {
  private el: HTMLElement | null = null;
  private off: (() => void) | null = null;
  /** What had the keys before the viewer took them. */
  private before: HTMLElement | null = null;

  constructor(private readonly host: HTMLElement) {}

  get isOpen(): boolean { return this.el !== null; }

  open(src: string, alt: string): void {
    this.close();
    const doc = this.host.ownerDocument;
    ensureStyles(doc);
    const el = doc.createElement('div');
    el.className = 'fn-pview';
    el.setAttribute('data-picture-view', '1');
    const img = doc.createElement('img');
    img.src = src;
    img.alt = alt;
    img.draggable = false;
    const x = doc.createElement('button');
    x.type = 'button';
    x.className = 'fn-pview-x';
    x.textContent = '✕';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
    el.append(img, x);

    // Where the picture is: a zoom, a move, and a swipe down that is about to close it.
    let zoom = 1, mx = 0, my = 0, swipe = 0;
    const place = (): void => {
      img.style.transform = `translate(${mx}px, ${my + swipe}px) scale(${zoom})`;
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
    // Nothing under it hears what is done on it.
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'contextmenu']) {
      el.addEventListener(t, (e) => e.stopPropagation());
    }
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.close(); } };
    doc.addEventListener('keydown', esc, true);
    this.off = () => doc.removeEventListener('keydown', esc, true);
    this.host.appendChild(el);
    this.el = el;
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
