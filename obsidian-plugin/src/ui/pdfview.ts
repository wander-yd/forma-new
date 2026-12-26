// A PDF read full screen (docs/design/read-pdf.md, R3): its name, Open in Obsidian and ✕ over the page, ‹ 3 / 12 › under
// it. It lies over the whole view and takes every press, key and wheel, so the map under it never moves. A desktop scrolls
// the page with the wheel and rolls past its end to the next one; a finger swipes sideways to turn, pinches to zoom, and
// swipes down to close, as on a picture (pictureview.ts). Where the page lies is calculated in readlayout.ts; the pages
// come from whoever opens it (space/objects/pdfspots.ts).

import { decoded } from '../attach/draw';
import { type PdfShown, troubleText } from '../attach/pdfpages';
import type { IconFn } from '../core/platform';
import { swipeCloses } from '../note/page';
import { Fingers } from './fingers';
import { PageBar } from './pagebar';
import { keepFromMap } from './pictureview';
import {
  type Box, type View, UNZOOMED, WheelTurn, atBottom, atTop, clampView, pad, pageSize, startView, swipeTurn, swipeWay, zoomAt,
} from './readlayout';

/** A PDF open for reading. */
export interface ReadBook {
  /** The page meant and what there is of it. */
  now(): PdfShown;
  /** To page [n]; whether that is another page. */
  turn(n: number): boolean;
  close(): void;
}

export interface Reading {
  name: string;
  /** [told] runs when there is something new to show, [gone] when the space it is on goes. Null without PDF.js. */
  book(told: () => void, gone: () => void): ReadBook | null;
  /** Open in Obsidian, at [page]. */
  elsewhere(page: number): void;
}

export interface PdfViewHost {
  phone(): boolean;
  icon: IconFn;
  /** Px the foot must stay clear of on a phone (Obsidian's bottom bar); null: the default. */
  room(): number | null;
}

const STYLE_ID = 'forma-pdf-view-styles';
const CSS = `
.fn-reader { position: absolute; inset: 0; z-index: 50; display: flex; flex-direction: column; overflow: hidden; background: #2b2c30; color: #fff; font: 15px sans-serif; touch-action: none; user-select: none; -webkit-user-select: none; }
.fn-reader:focus { outline: none; }
.fn-reader-head { display: flex; flex: none; align-items: center; gap: 4px; padding: 4px 8px 4px 16px; background: #1e1f22; }
.fn-reader-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fn-reader .fn-reader-btn { display: flex; flex: none; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border: none; border-radius: 22px; background: transparent; box-shadow: none; color: #fff; font-size: 18px; cursor: pointer; }
.fn-reader .fn-reader-btn:hover { background: rgba(255,255,255,0.12); }
.fn-reader-btn svg { width: 20px; height: 20px; }
.fn-reader-area { position: relative; flex: 1; min-height: 0; overflow: hidden; }
.fn-reader-area > img { position: absolute; top: 0; left: 0; max-width: none; background: #fff; box-shadow: 0 2px 12px rgba(0,0,0,0.4); }
.fn-reader-area > img[hidden] { display: none; }
.fn-reader-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; color: #c9cace; text-align: center; pointer-events: none; }
.fn-reader-foot { display: flex; flex: none; justify-content: center; padding: 6px 8px calc(6px + var(--fn-room, 0px)); background: #1e1f22; }
.fn-reader-foot > .fn-sel-bar.fn-page-bar { position: static; border: none; background: transparent; box-shadow: none; font-size: 15px; }
.fn-reader-foot .fn-page-bar > button { height: 44px; min-width: 44px; color: #fff; }
.fn-reader-foot .fn-page-bar > button[data-page="where"] { min-width: 80px; border: 1px solid #5a5b61; border-radius: 6px; }
.fn-reader-foot .fn-page-bar > button:hover { background: rgba(255,255,255,0.12); }
.fn-reader-foot .fn-page-bar > input { width: 80px; height: 44px; border: 1px solid #5a5b61; background: #2b2c30; color: #fff; font-size: 16px; }
`;

function ensureStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== CSS) el.textContent = CSS;
}

export class PdfView {
  private shut: (() => void) | null = null;

  constructor(private readonly pane: HTMLElement, private readonly host: PdfViewHost) {}

  get isOpen(): boolean { return this.shut !== null; }

  close(): void { this.shut?.(); }

  open(reading: Reading): void {
    this.close();
    const doc = this.pane.ownerDocument, win = doc.defaultView!;
    ensureStyles(doc);
    const phone = this.host.phone(), gap = pad(phone);
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] => {
      const e = doc.createElement(tag);
      e.className = cls;
      return e;
    };
    const el = make('div', 'fn-reader'), head = make('div', 'fn-reader-head'), area = make('div', 'fn-reader-area'), foot = make('div', 'fn-reader-foot');
    el.setAttribute('data-pdf-read', '1');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', reading.name);
    if (phone) el.style.setProperty('--fn-room', `${this.host.room() ?? 64}px`);
    const title = make('div', 'fn-reader-name');
    title.textContent = reading.name;
    const button = (id: string, label: string, icon: string, run: () => void): HTMLButtonElement => {
      const b = make('button', 'fn-reader-btn');
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.dataset.read = id;
      this.host.icon(b, icon);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
      return b;
    };
    const img = make('img', 'fn-reader-page');
    img.alt = '';
    img.draggable = false;
    img.hidden = true;
    const words = make('div', 'fn-reader-msg');
    area.append(img, words);

    // Where the page is. [shape]: the picture's pixels; [shown]: the page it is of.
    let shape: Box = { w: 595, h: 842 }, shown = 0, wanted = '', toEnd = false;
    let view: View = { zoom: 1, x: 0, y: 0 };
    /** A swipe under way: the page follows the finger. */
    let off = { x: 0, y: 0 };
    const size = (): Box => ({ w: area.clientWidth, h: area.clientHeight });
    const page = (): Box => pageSize(size(), shape, phone);
    const place = (): void => {
      if (img.hidden) return;
      const p = page();
      img.style.width = `${p.w * view.zoom}px`;
      img.style.height = `${p.h * view.zoom}px`;
      img.style.transform = `translate(${view.x + off.x}px, ${view.y + off.y}px)`;
      el.style.opacity = `${Math.max(0.4, 1 - off.y / 600)}`;
    };
    const hold = (next: View = view): void => { view = clampView(size(), page(), next, gap); place(); };

    const book = reading.book(() => { if (live) refresh(); }, () => this.close());
    if (!book) return;
    let live = true;
    const turnTo = (n: number, end = false): void => {
      if (!book.turn(n)) return;
      toEnd = end;
      refresh();
    };
    const turn = (by: number, end = false): void => turnTo(book.now().page + by, end);
    const bar = new PageBar(doc, phone, { step: (by) => turn(by), go: (n) => turnTo(n), done: () => el.focus({ preventScroll: true }) });
    const refresh = (): void => {
      const now = book.now();
      if (now.pages !== null) bar.show(now.page, now.pages);
      const url = now.trouble ? null : now.picture?.url ?? null;
      words.textContent = now.trouble ? troubleText(now.trouble) : url ? '' : 'Loading…';
      if (now.trouble) {
        img.hidden = true;
        img.removeAttribute('src');
        wanted = '';
        shown = 0;
      }
      if (!url || url === wanted) return;
      wanted = url;
      const picture = now.picture!;
      // A picture that is there is swapped for the next one only once that one can be drawn, so nothing flashes.
      void decoded(url).then(() => {
        if (!live || wanted !== url) return;
        img.src = url;
        img.hidden = false;
        shape = { w: picture.w, h: picture.h };
        if (shown !== picture.page) {
          view = startView(size(), page(), gap, toEnd);
          toEnd = false;
          shown = picture.page;
          img.dataset.page = `${shown}`;
          place();
        } else hold(); // (the same page, drawn sharp)
      });
    };

    // ------------------------------------------------------------- fingers and the mouse
    const fingers = new Fingers();
    let startZoom = 1, from = { x: 0, y: 0 }, fromTop = false, way: 'x' | 'y' | 'close' | null = null;
    area.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      area.setPointerCapture?.(e.pointerId);
      if (fingers.press(e.pointerId, e.clientX, e.clientY)) {
        startZoom = view.zoom;
        off = { x: 0, y: 0 };
        way = null;
        place();
      } else {
        from = { x: e.clientX, y: e.clientY };
        fromTop = atTop(size(), page(), view, gap);
        way = null;
      }
    });
    area.addEventListener('pointermove', (e) => {
      const move = fingers.move(e.pointerId, e.clientX, e.clientY);
      if (!move || img.hidden && fingers.count > 1) return;
      if (move.two) {
        const r = area.getBoundingClientRect(), t = move.two;
        view = zoomAt(size(), page(), view, startZoom * t.ratio, t.x - r.left, t.y - r.top, gap);
        hold({ zoom: view.zoom, x: view.x + t.dx, y: view.y + t.dy });
        return;
      }
      // Zoomed in, after a pinch, or with a mouse: the page is dragged (a mouse does not swipe).
      if (e.pointerType === 'mouse' || fingers.pinched || view.zoom > UNZOOMED) { hold({ zoom: view.zoom, x: view.x + move.dx, y: view.y + move.dy }); return; }
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (way === null) {
        way = swipeWay(dx, dy);
        if (way === null) return;
        // Down from the top closes; any other way up or down scrolls a page taller than the screen.
        if (way === 'y' && dy > 0 && fromTop) way = 'close';
        if (way === 'y') { hold({ zoom: view.zoom, x: view.x, y: view.y + dy }); return; }
      }
      if (way === 'y') { hold({ zoom: view.zoom, x: view.x, y: view.y + move.dy }); return; }
      off = way === 'x' ? { x: dx, y: 0 } : { x: 0, y: Math.max(0, dy) };
      place();
    });
    const up = (e: PointerEvent): void => {
      if (!fingers.lift(e.pointerId)) return;
      const ended = way, moved = off;
      way = null;
      off = { x: 0, y: 0 };
      if (e.type === 'pointerup' && ended === 'close' && swipeCloses(moved.y, view.zoom)) { this.close(); return; }
      if (view.zoom <= UNZOOMED) view = { ...view, zoom: 1 };
      hold();
      if (e.type === 'pointerup' && ended === 'x') {
        const by = swipeTurn(moved.x);
        if (by) turn(by);
      }
    };
    area.addEventListener('pointerup', up);
    area.addEventListener('pointercancel', up);

    // ------------------------------------------------------------- the wheel
    const wheel = new WheelTurn();
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (img.hidden && !words.textContent) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? area.clientHeight : 1;
      const dx = e.deltaX * unit, dy = e.deltaY * unit;
      // Ctrl with the wheel (a trackpad's pinch, too) zooms where the pointer is.
      if (e.ctrlKey || e.metaKey) {
        const r = area.getBoundingClientRect();
        view = zoomAt(size(), page(), view, view.zoom * Math.exp(-dy / 200), e.clientX - r.left, e.clientY - r.top, gap);
        place();
        return;
      }
      const by = wheel.roll(dy, e.timeStamp, atTop(size(), page(), view, gap), atBottom(size(), page(), view, gap));
      if (by) {
        // While a page is still drawn the one before is in sight, at its end: a roll then must not pass the new one by.
        const now = book.now();
        if (now.trouble || shown === now.page) turn(by, by < 0);
      } else if (!wheel.spent) hold({ zoom: view.zoom, x: view.x - dx, y: view.y - dy });
    }, { passive: false });

    // ------------------------------------------------------------- the keys
    // On the document: the keys are the reader's also when nothing in it has them (a press on the page).
    const key = (e: KeyboardEvent): void => {
      const at = e.target as Node | null;
      // Another tab is in front, or a window of the app is over this one: its keys are its own.
      if (el.getClientRects().length === 0 || (at !== doc.body && !el.contains(at))) return;
      if ((at as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === 'Escape') this.close();
      else if (k === 'ArrowLeft' || k === 'PageUp') turn(-1);
      else if (k === 'ArrowRight' || k === 'PageDown') turn(1);
      else if (k === 'ArrowUp' || k === 'ArrowDown') hold({ zoom: view.zoom, x: view.x, y: view.y + (k === 'ArrowUp' ? 80 : -80) });
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    doc.addEventListener('keydown', key, true);

    head.append(
      title,
      button('obsidian', 'Open in Obsidian', 'external-link', () => { const at = book.now().page; this.close(); reading.elsewhere(at); }),
      button('close', 'Close', 'x', () => this.close()),
    );
    foot.appendChild(bar.dom);
    el.append(head, area, foot);
    keepFromMap(el);
    // Nothing pasted, copied, cut or dropped reaches the map, and Obsidian's side panels do not hear the fingers.
    for (const type of ['copy', 'cut', 'paste']) el.addEventListener(type, (e) => e.stopPropagation());
    for (const type of ['dragover', 'drop']) el.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); });
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    el.addEventListener('touchmove', (e) => { e.stopPropagation(); e.preventDefault(); }, { passive: false });

    const before = doc.activeElement as HTMLElement | null;
    // (A tab that is hidden has no size: the page stays where it was for when it is back.)
    const watch = new win.ResizeObserver(() => { if (area.clientWidth && area.clientHeight) hold(); });
    this.shut = () => {
      this.shut = null;
      live = false;
      watch.disconnect();
      doc.removeEventListener('keydown', key, true);
      const held = el.contains(doc.activeElement) || doc.activeElement === doc.body;
      bar.hide(); // (a number half typed is dropped: taking the box away would else turn to it)
      el.remove();
      book.close();
      if (held && before?.isConnected) before.focus({ preventScroll: true });
    };
    this.pane.appendChild(el);
    watch.observe(area);
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    refresh();
  }
}
