// Try drawing (docs/design/drawing.md, D1): a sheet to feel on a real phone how far a line stays behind the finger or the
// pen, before anything else of drawing is built. Nothing on it is kept. The pen (space/inkpen.ts, space/inkhand.ts, ink.ts)
// is the one drawing will use; this page, its command and inkspeed.ts go when Draw is there (D3). No Obsidian.

import { inkPath, inkTouched } from './ink';
import { InkSpeed, speedLine, speedReport } from './inkspeed';
import { InkPen } from './space/inkpen';
import { type Point, Viewport } from './space/viewport';
import { bottomBarRoom } from './mapview/notepage';

export interface DrawTryDeps {
  /** What the page fills. */
  root: HTMLElement;
  phone: boolean;
  copyText(text: string): Promise<void>;
  notice(message: string): void;
  /** Done was pressed: the page is to be closed. */
  done(): void;
}

const SVG = 'http://www.w3.org/2000/svg';
/** How thick the pen is (px at 100 %). */
const WIDTH = 2.5;
/** The numbers follow the strokes this often (ms), so that writing them does not slow the drawing they are about. */
const TELL = 400;
/** What is on the sheet: things to circle and underline, and to see it move. */
const WORDS: [string, number, number][] = [['Thesis plan', 24, 96], ['Chapter 1', 40, 160], ['Chapter 2', 40, 210], ['Chapter 3', 40, 260], ['Write here:', 24, 340]];
const LINES = [400, 460, 520, 580];

export class DrawTry {
  private readonly viewport: Viewport;
  private readonly pen: InkPen;
  private readonly speed = new InkSpeed();
  private readonly sheet: SVGGElement;
  private readonly numbers: HTMLElement;
  private readonly strokes = new Map<SVGPathElement, Point[]>();
  /** What the eraser took in the press that is on. */
  private readonly rubbed = new Map<SVGPathElement, Point[]>();
  private erasing = false;
  private fast = true;
  private cancelled = 0;
  private readonly penButtons = new Set<number>();
  private timer = 0;
  private closed = false;

  constructor(private readonly d: DrawTryDeps) {
    const doc = d.root.ownerDocument;
    d.root.replaceChildren();
    d.root.classList.add('fdt');
    d.root.classList.toggle('fdt-phone', d.phone);
    const paper = d.root.appendChild(doc.createElement('div'));
    paper.className = 'fdt-paper';
    paper.dataset.ignoreSwipe = 'true'; // (Obsidian's own word for it, beside the touches the pen keeps)
    const svg = paper.appendChild(doc.createElementNS(SVG, 'svg'));
    this.sheet = svg.appendChild(doc.createElementNS(SVG, 'g'));
    this.background();
    this.viewport = new Viewport({
      size: () => ({ w: paper.clientWidth, h: paper.clientHeight }),
      apply: () => this.place(),
      content: () => ({ x: 0, y: 0, w: 400, h: 640 }),
    });
    this.viewport.jumpTo({ tx: 0, ty: 0, scale: 1 });
    this.place();
    this.pen = new InkPen({
      root: paper,
      viewport: this.viewport,
      erasing: () => this.erasing,
      width: WIDTH,
      colour: () => getComputedStyle(paper).color,
      drawn: (points) => this.keep(points),
      erased: (from, to, radius) => {
        for (const [el, points] of this.strokes) if (inkTouched(points, from, to, radius + WIDTH / 2)) { el.remove(); this.strokes.delete(el); this.rubbed.set(el, points); }
      },
      began: (rubs) => { this.rubbed.clear(); if (!rubs) this.speed.begin(this.fast); },
      dropped: (rubs) => {
        if (!rubs) this.speed.drop();
        for (const [el, points] of this.rubbed) { this.sheet.appendChild(el); this.strokes.set(el, points); }
        this.rubbed.clear();
      },
      painted: (at, points) => this.painted(at, points),
    });
    paper.addEventListener('pointercancel', () => { this.cancelled++; });
    const buttons = (e: PointerEvent): void => { if (e.pointerType === 'pen' && e.buttons > 1) this.penButtons.add(e.buttons); };
    for (const type of ['pointerdown', 'pointermove'] as const) paper.addEventListener(type, buttons);

    const top = d.root.appendChild(doc.createElement('div'));
    top.className = 'fdt-top';
    this.numbers = top.appendChild(doc.createElement('div'));
    this.numbers.className = 'fdt-numbers';
    this.button(top, 'Copy numbers', () => this.copy());
    const bar = d.root.appendChild(doc.createElement('div'));
    bar.className = 'fdt-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Try drawing');
    const pen = this.button(bar, 'Pen', () => pick(false)), eraser = this.button(bar, 'Eraser', () => pick(true));
    const pick = (on: boolean): void => {
      this.erasing = on;
      pen.setAttribute('aria-pressed', `${!on}`);
      eraser.setAttribute('aria-pressed', `${on}`);
    };
    pick(false);
    this.button(bar, 'Clear', () => { for (const el of this.strokes.keys()) el.remove(); this.strokes.clear(); });
    const fast = this.button(bar, 'Fast', () => { this.fast = !this.fast; this.pen.setFast(this.fast); fast.setAttribute('aria-pressed', `${this.fast}`); });
    fast.title = 'Shorten the delay: switch it off to feel the difference';
    fast.setAttribute('aria-pressed', 'true');
    this.button(bar, 'Done', () => d.done()).classList.add('fdt-done');
    this.tell();
    this.shown();
  }

  /** The page is in sight: the phone's bottom bar may lie over its end. */
  shown(): void { this.d.root.style.setProperty('--fn-room', `${(this.d.phone ? bottomBarRoom(this.d.root) : null) ?? 0}px`); }

  close(): void {
    this.closed = true;
    this.win.clearTimeout(this.timer);
    this.pen.destroy();
    this.d.root.replaceChildren();
    this.d.root.classList.remove('fdt', 'fdt-phone');
  }

  private get win(): Window { return this.d.root.ownerDocument.defaultView ?? window; }

  private button(parent: HTMLElement, text: string, run: () => void): HTMLButtonElement {
    const b = parent.appendChild(this.d.root.ownerDocument.createElement('button'));
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', run);
    return b;
  }

  private background(): void {
    const add = (name: string, at: Record<string, number>, text = ''): void => {
      const el = this.sheet.appendChild(this.d.root.ownerDocument.createElementNS(SVG, name));
      for (const [k, v] of Object.entries(at)) el.setAttribute(k, `${v}`);
      el.textContent = text;
    };
    for (const [text, x, y] of WORDS) add('text', { x, y }, text);
    for (const y of LINES) add('line', { x1: 24, x2: 376, y1: y, y2: y });
  }

  private place(): void {
    const { tx, ty, scale } = this.viewport;
    this.sheet.setAttribute('transform', `translate(${tx} ${ty}) scale(${scale})`);
  }

  private keep(points: Point[]): void {
    const el = this.sheet.appendChild(this.d.root.ownerDocument.createElementNS(SVG, 'path'));
    el.setAttribute('d', inkPath(points));
    el.setAttribute('stroke-width', `${WIDTH}`);
    this.strokes.set(el, points);
  }

  private painted(at: number, points: readonly number[]): void {
    const { win } = this, shown = this.speed.paint(at, points, win.performance.now());
    // A message sent from the frame's own turn is read once the frame has been handed over.
    win.requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => { shown(win.performance.now()); port1.close(); };
      port2.postMessage(null);
    });
    if (!this.timer) this.timer = win.setTimeout(() => { this.timer = 0; this.tell(); }, TELL);
  }

  private tell(): void {
    if (this.closed) return;
    this.numbers.textContent = `${speedLine(this.speed.last())}${this.pen.hand.penSeen ? ' · pen: a finger moves the page' : ''}`;
  }

  private copy(): void {
    const { win } = this, { hand } = this.pen;
    const text = speedReport(this.speed, {
      pen: hand.penSeen, penButtons: [...this.penButtons], palms: hand.palms, cancelled: this.cancelled, help: this.pen.help(),
      screen: `${win.innerWidth} x ${win.innerHeight}, ${win.devicePixelRatio} pixels each`, browser: win.navigator.userAgent,
    });
    void this.d.copyText(text).then(
      () => this.d.notice('Forma: numbers copied. Paste them into the chat.'),
      (e: Error) => this.d.notice(`Forma: could not copy the numbers: ${e.message}`));
  }
}
