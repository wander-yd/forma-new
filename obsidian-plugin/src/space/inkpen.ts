// The pen on the page: it hears the mouse, the fingers and the pen over [root], asks space/inkhand.ts what they mean, and
// paints the stroke that is being drawn at once, over everything, until the owner has drawn it for good
// (docs/design/drawing.md, section 5). What can be done against the delay is done here: every point the browser held back
// (getCoalescedEvents), a short guess of where the pen goes next (getPredictedEvents), a canvas that skips a step on its
// way to the screen (desynchronized), and the system's own ink where there is one (the Ink API).

import { inkEnd, inkPiece } from '../ink';
import { wheelAction } from '../drag';
import { type HandEvent, InkHand } from './inkhand';
import type { Point, Viewport } from './viewport';

export interface InkPenHost {
  /** What is drawn on: it is positioned, and the pen's canvases go in as its last children. */
  root: HTMLElement;
  viewport: Viewport;
  /** The eraser is picked. */
  erasing(): boolean;
  /** How thick a line is (px at 100 %), and its colour. */
  width: number;
  colour(): string;
  /** A stroke is done, in the places of the content: the owner draws it for good. */
  drawn(points: Point[]): void;
  /** The eraser went from [from] to [to] (content), [radius] wide there. */
  erased(from: Point, to: Point, radius: number): void;
  /** A press began to draw or, with [rubs], to erase. */
  began?(rubs: boolean): void;
  /** That press was none (a zoom, a palm): what it erased comes back. */
  dropped?(rubs: boolean): void;
  /** For measuring: a move of a stroke was painted: when it happened, and when each of its points did. */
  painted?(at: number, points: readonly number[]): void;
}

/** What this browser has against the delay. */
export interface InkHelp { held: boolean; guess: boolean; quick: boolean; system: boolean }

interface Presenter { updateInkTrailStartPoint(e: PointerEvent, style: { color: string; diameter: number }): void }

/** A guess no further ahead than this (ms): a longer one overshoots in a turn. */
const GUESS = 20;
/** The canvas has at most this many pixels per screen pixel. */
const MAX_RATIO = 2;
/** How far (screen px) the eraser reaches. */
export const ERASER_RADIUS = 12;

const placeOf = (e: PointerEvent, box: DOMRect): Point => ({ x: e.clientX - box.left, y: e.clientY - box.top });

export class InkPen {
  readonly hand: InkHand;
  /** What was drawn of the stroke, and its end with the guess, which is painted anew at each move. */
  private line!: CanvasRenderingContext2D;
  private tail!: CanvasRenderingContext2D;
  private tailBox: { x: number; y: number; w: number; h: number } | null = null;
  private points: Point[] = [];
  private rubs = false;
  private colour = '';
  private box: DOMRect;
  private ratio = 1;
  private presenter: Presenter | null = null;
  /** The stroke before is for good on the page: the canvases are wiped with the next frame, or by the next stroke. */
  private wipe = 0;
  private fast = true;
  private readonly off: (() => void)[] = [];
  private readonly size: ResizeObserver;

  constructor(private readonly h: InkPenHost) {
    const { root, viewport } = h;
    this.box = root.getBoundingClientRect();
    this.hand = new InkHand({
      start: (points, eraser) => this.start(points, eraser || h.erasing()),
      more: (points) => this.more(points),
      end: () => this.end(),
      drop: () => { this.points = []; this.clear(); h.dropped?.(this.rubs); },
      pan: (dx, dy) => viewport.panBy(dx, dy),
      zoom: (from, to, by) => viewport.pinch(from, to, viewport.scale * by),
    });
    this.canvases();
    const on = <K extends keyof HTMLElementEventMap>(name: K, f: (e: HTMLElementEventMap[K]) => void): void => {
      root.addEventListener(name, f, { passive: false });
      this.off.push(() => root.removeEventListener(name, f));
    };
    on('pointerdown', (e) => {
      this.box = root.getBoundingClientRect();
      try { root.setPointerCapture(e.pointerId); } catch { /* a synthetic event has no pointer to keep */ }
      this.hand.down(this.told(e));
    });
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.hand.up(this.told(e)));
    on('pointercancel', (e) => this.hand.cancel(this.told(e)));
    on('pointerleave', (e) => this.hand.leave(this.told(e)));
    // Neither the browser (scroll, zoom) nor Obsidian (its side panels open with a swipe) takes a touch from here.
    const keep = (e: TouchEvent): void => { e.stopPropagation(); e.preventDefault(); };
    on('touchstart', keep);
    on('touchmove', keep);
    on('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
    on('wheel', (e) => {
      e.preventDefault();
      const a = this.hand.busy ? null : wheelAction(e);
      if (!a) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? root.clientHeight : 1;
      if (a.kind === 'zoom') viewport.zoomAt(placeOf(e as unknown as PointerEvent, root.getBoundingClientRect()), viewport.scale * a.factor);
      else viewport.panBy(a.dx * unit, a.dy * unit);
    });
    this.size = new ResizeObserver(() => this.fit());
    this.size.observe(root);
  }

  private get win(): Window & typeof globalThis { return this.h.root.ownerDocument.defaultView as Window & typeof globalThis; }

  /** All that shortens the delay on, or off (to feel what it does). */
  setFast(on: boolean): void {
    this.fast = on;
    this.canvases();
  }

  /** What helps here. (A canvas may be asked for the short way and not get it.) */
  help(): InkHelp {
    const p = this.win.PointerEvent.prototype;
    return {
      held: 'getCoalescedEvents' in p,
      guess: 'getPredictedEvents' in p,
      quick: this.line.getContextAttributes?.().desynchronized === true,
      system: this.presenter !== null,
    };
  }

  destroy(): void {
    this.size.disconnect();
    this.win.cancelAnimationFrame(this.wipe);
    for (const f of this.off.splice(0)) f();
    this.line.canvas.remove();
    this.tail.canvas.remove();
    this.presenter = null;
  }

  // ---------------------------------------------------------------- the canvases

  private canvases(): void {
    const { root } = this.h;
    this.line?.canvas.remove();
    this.tail?.canvas.remove();
    const make = (): CanvasRenderingContext2D => {
      const el = root.appendChild(root.ownerDocument.createElement('canvas'));
      el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none' });
      return el.getContext('2d', { desynchronized: this.fast })!;
    };
    this.line = make();
    this.tail = make();
    this.fit();
    this.presenter = null;
    const ink = (this.win.navigator as Navigator & { ink?: { requestPresenter(p: { presentationArea: Element }): Promise<Presenter> } }).ink;
    const area = this.line.canvas;
    if (this.fast && ink) void ink.requestPresenter({ presentationArea: area }).then((p) => { if (this.line.canvas === area && area.isConnected) this.presenter = p; }, () => {});
  }

  /** The canvases have the size of the view; what is being drawn stays on them. */
  private fit(): void {
    const { root } = this.h;
    this.ratio = Math.min(MAX_RATIO, this.win.devicePixelRatio || 1);
    const w = Math.round(root.clientWidth * this.ratio), h = Math.round(root.clientHeight * this.ratio);
    for (const { canvas } of [this.line, this.tail]) {
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    }
    this.box = root.getBoundingClientRect();
    this.clear();
    if (this.points.length === 0 || this.rubs) return;
    this.brush();
    this.pieces(1);
    this.tailTo(this.points, []);
  }

  private clear(): void {
    this.win.cancelAnimationFrame(this.wipe);
    this.wipe = 0;
    for (const g of [this.line, this.tail]) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    }
    this.tailBox = null;
  }

  // ---------------------------------------------------------------- a stroke

  private told(e: PointerEvent): HandEvent {
    const kind = e.pointerType === 'touch' || e.pointerType === 'pen' ? e.pointerType : 'mouse';
    return { id: e.pointerId, kind, t: e.timeStamp, button: e.button, buttons: e.buttons, ...placeOf(e, this.box) };
  }

  private move(e: PointerEvent): void {
    const all = e.getCoalescedEvents?.() ?? [], events = all.length ? all : [e];
    this.hand.move(this.told(e), events.map((x) => placeOf(x, this.box)));
    if (this.hand.drawing !== e.pointerId || this.rubs) return;
    const guess = this.fast ? (e.getPredictedEvents?.() ?? []).filter((x) => x.timeStamp - e.timeStamp <= GUESS).map((x) => placeOf(x, this.box)) : [];
    this.tailTo(this.points, guess);
    if (this.presenter) {
      try { this.presenter.updateInkTrailStartPoint(e, { color: this.colour, diameter: Math.max(1, this.thick) }); } catch { this.presenter = null; }
    }
    this.h.painted?.(e.timeStamp, events.map((x) => x.timeStamp));
  }

  private get thick(): number { return this.h.width * this.h.viewport.scale; }

  private brush(): void {
    for (const g of [this.line, this.tail]) {
      g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.lineWidth = this.thick;
      g.strokeStyle = this.colour;
    }
  }

  private start(points: Point[], rubs: boolean): void {
    this.clear();
    this.rubs = rubs;
    this.points = [...points];
    this.h.began?.(rubs);
    this.colour = this.h.colour();
    this.brush();
    if (rubs) { this.rub(points[0], points); return; }
    this.pieces(1);
    this.tailTo(this.points, []);
  }

  private more(points: Point[]): void {
    const from = this.points.length;
    if (this.rubs) this.rub(this.points[from - 1], points);
    this.points.push(...points);
    if (!this.rubs) this.pieces(from);
  }

  private end(): void {
    const points = this.points;
    this.points = [];
    if (this.rubs) { this.clear(); return; }
    this.tailTo(points, []); // (the guess goes)
    const { viewport } = this.h;
    this.h.drawn(points.map((p) => viewport.toWorld(p)));
    // The page shows it with its next frame, so the canvas lets it go one frame later: it is never gone for a moment.
    this.wipe = this.win.requestAnimationFrame(() => { this.wipe = this.win.requestAnimationFrame(() => this.clear()); });
  }

  /** Paints what the points from [from] on add. */
  private pieces(from: number): void {
    const g = this.line, points = this.points;
    if (from >= points.length) return;
    g.beginPath();
    for (let i = Math.max(1, from); i < points.length; i++) {
      const { from: a, bend, to } = inkPiece(points, i);
      if (i === Math.max(1, from)) g.moveTo(a.x, a.y);
      if (bend) g.quadraticCurveTo(bend.x, bend.y, to.x, to.y);
      else g.lineTo(to.x, to.y);
    }
    g.stroke();
  }

  /** The last bit up to the pen and the [guess] beyond it, in place of the one before. */
  private tailTo(points: readonly Point[], guess: readonly Point[]): void {
    const { from, to } = inkEnd(points);
    this.spot([from, to, ...guess], this.thick / 2 + 2, (g) => {
      g.moveTo(from.x, from.y);
      g.lineTo(to.x, to.y);
      for (const p of guess) g.lineTo(p.x, p.y);
    });
  }

  /** Paints on the second canvas, which holds only this: around [points], [room] px clear. */
  private spot(points: readonly Point[], room: number, path: (g: CanvasRenderingContext2D) => void): void {
    const g = this.tail, was = this.tailBox;
    if (was) g.clearRect(was.x, was.y, was.w, was.h);
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const x = Math.floor(Math.min(...xs) - room), y = Math.floor(Math.min(...ys) - room);
    this.tailBox = { x, y, w: Math.ceil(Math.max(...xs) + room) - x, h: Math.ceil(Math.max(...ys) + room) - y };
    g.beginPath();
    path(g);
    g.stroke();
  }

  private rub(from: Point, points: readonly Point[]): void {
    const { viewport, erased } = this.h;
    let a = from;
    for (const p of points) {
      erased(viewport.toWorld(a), viewport.toWorld(p), ERASER_RADIUS / viewport.scale);
      a = p;
    }
    this.tail.lineWidth = 1;
    this.spot([a], ERASER_RADIUS + 2, (g) => g.arc(a.x, a.y, ERASER_RADIUS, 0, Math.PI * 2));
  }
}
