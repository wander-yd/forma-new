// A flowchart changed by tapping, full screen: what a finger gets for the clicking a mouse does in the note itself
// (docs/design/flowchart.md, section 5, M5). A tap selects a step or a line and the bar under it has its buttons; a second
// tap on it types; one finger moves the chart, two make it larger. What is selected, the marks, the box words are typed in
// and every change to the Mermaid code are the desktop's own (note/pm/flow-view.ts); this file is the screen around them.
//
// The chart's code is the note's: each change is written to it at once, as one undo step (a new step together with the
// words typed in it straight away). Which note, and writing it, is the map screen's (FlowScreenHost).

import type { IconFn } from '../core/platform';
import { ensureNoteStyles } from '../note/css';
import { diagramCodeAt, drawDiagram, followDiagram, setDiagramAt } from '../note/diagram';
import { sizeOf } from '../note/flow/drawn';
import type { Shape } from '../note/flow/edit';
import { svgDom } from '../note/htree';
import { FlowPart } from '../note/pm/flow-view';
import { CONNECTOR_TEXT, DELETE } from '../menuitems';
import { keepFromMap } from '../ui/pictureview';

/** What the screen needs of the map screen. */
export interface FlowScreenHost {
  readonly contentEl: HTMLElement;
  /** The note's text, or null when there is no such note. */
  text(id: string): string | null;
  /** Note [id], which was [before], is [text] now: one undo step. An empty note goes away. */
  write(id: string, text: string, before: string): void;
  undo(): void;
  /** Its code is to be typed: the note opens with the caret in diagram [nth]. */
  openCode(id: string, nth: number): void;
  notice(message: string): void;
  icon?: IconFn;
  /** px the bottom must stay clear of (Obsidian's bottom bar); null: the default. */
  room(): number | null;
  /** The screen came up or went away (a phone's Back closes it). */
  changed?(open: boolean): void;
}

/** A finger that moves further than this (px) moves the chart: it is no tap. */
const SLOP = 8;
/** A tap this far (px) from a line still takes it. */
const REACH = 16;
/** How large the chart may be made, and the size words are at least typed at (13 px words read as 16). */
const MOST = 4;
const LEAST = 0.25;
const TYPED = 1.25;
/** Room kept around what is brought into sight (px). */
const EDGE = 24;

const STYLE_ID = 'forma-flow-screen-styles';
const CSS = `
.fn-flows { position: absolute; inset: 0; z-index: 45; display: flex; flex-direction: column; overflow: hidden; background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); font: 15px sans-serif; }
.fn-flows:focus { outline: none; }
.fn-flows-top { flex: none; display: flex; align-items: center; gap: 2px; min-height: 48px; padding: 2px 6px; border-bottom: 1px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-flows-title { flex: 1; text-align: center; font-weight: 600; }
.fn-flows button { display: flex; align-items: center; justify-content: center; min-width: 44px; height: 44px; margin: 0; padding: 0 8px; border: none; border-radius: 8px; background: transparent; box-shadow: none; color: inherit; font: inherit; }
.fn-flows button[hidden] { display: none; }
.fn-flows button:disabled { opacity: 0.3; }
.fn-flows-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; overflow: clip; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.fn-flows-stage > .fn-note { position: absolute; left: 0; top: 0; transform-origin: 0 0; white-space: normal; }
.fn-flows .fn-note .fn-diagram { position: relative; margin: 0; outline: none; }
.fn-flows .fn-note .fn-diagram > svg { display: block; max-width: none; }
.fn-flows .fn-flow-over circle { display: none; }
.fn-flows-hint { position: absolute; left: 0; right: 0; bottom: 8px; text-align: center; pointer-events: none; color: var(--forma-text-muted, #5f6068); font-size: 14px; }
.fn-flows-foot { position: relative; flex: none; padding: 6px 8px var(--fn-room, 64px); }
.fn-flows.fn-kb .fn-flows-foot { padding-bottom: 6px; }
.fn-flows-bar { display: flex; justify-content: space-around; gap: 2px; padding: 4px; border-radius: 16px; background: #222222; color: #ffffff; }
.fn-flows-bar:not(:has(> button:not([hidden]))) { visibility: hidden; }
.fn-flows .fn-flows-bar button { flex: 1; flex-direction: column; gap: 2px; min-width: 44px; height: 52px; padding: 0 2px; font-size: 12px; white-space: nowrap; }
.fn-flows .fn-flows-bar button[aria-pressed="true"] { background: var(--forma-interactive-accent, #7b6cd9); color: var(--forma-text-on-accent, #ffffff); }
.fn-flows-bar svg { width: 20px; height: 20px; }
.fn-flows-list { position: absolute; z-index: 2; display: flex; flex-direction: column; min-width: 180px; padding: 4px; border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 10px; background: var(--forma-background-primary, #ffffff); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25); }
.fn-flows-list[hidden] { display: none; }
.fn-flows .fn-flows-list button { justify-content: flex-start; }
.fn-flows .fn-flows-list button[aria-pressed="true"] { background: var(--forma-background-secondary, #eeeeee); font-weight: 600; }
.fn-flows-list.fn-shapes { left: 8px; right: 8px; bottom: calc(100% - 4px); }
.fn-flows-list.fn-more { top: 50px; right: 6px; }
`;

/** What the buttons are of: a selected step or line, or words being typed. */
type Of = 'step' | 'line' | 'typing';
const SHAPES: [Shape, string][] = [['step', 'Step'], ['decision', 'Decision'], ['end', 'Start / End']];

interface Open {
  id: string;
  nth: number;
  el: HTMLElement;
  stage: HTMLElement;
  holder: HTMLElement;
  drawing: HTMLElement;
  flow: FlowPart;
  /** The code as it is drawn, and the note's text as it is in the file. */
  code: string;
  saved: string;
  /** The note's text after each step written from here, the latest last: what ↶ may take back. */
  steps: string[];
  /** Where the chart is in the stage, and how large. */
  x: number;
  y: number;
  k: number;
  off: () => void;
}

export class FlowScreen {
  private open_: Open | null = null;
  /** The note is being written from here: what is drawn meanwhile is not news. */
  private writing = false;

  constructor(private readonly host: FlowScreenHost) {}

  get isOpen(): boolean { return this.open_ !== null; }
  /** The note whose chart is shown, or null. */
  get id(): string | null { return this.open_?.id ?? null; }

  /** Shows diagram [nth] of note [id]. [typeFirst]: a flowchart just made, whose first words are typed at once. */
  open(id: string, nth: number, typeFirst = false): void {
    this.close();
    const saved = this.host.text(id), code = saved === null ? null : diagramCodeAt(saved, nth);
    if (saved === null || code === null) return;
    const doc = this.host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    ensureStyles(doc);
    const make = (cls: string, parent?: HTMLElement): HTMLElement => {
      const d = doc.createElement('div');
      d.className = cls;
      parent?.appendChild(d);
      return d;
    };
    const el = make('fn-flows');
    el.tabIndex = -1;
    const top = make('fn-flows-top', el), stage = make('fn-flows-stage', el), foot = make('fn-flows-foot', el);
    const holder = make('fn-note', stage), drawing = make('fn-diagram', holder);
    make('fn-flows-hint', stage);
    const bar = make('fn-flows-bar', foot);
    const shapes = make('fn-flows-list fn-shapes', foot), more = make('fn-flows-list fn-more', el);
    shapes.hidden = more.hidden = true;
    const flow = new FlowPart({
      drawing,
      code: () => this.open_?.code ?? '',
      write: (next) => this.redraw(next),
      removeAll: () => { this.write(null); this.close(); },
      toCode: (why) => { this.toCode(); this.host.notice(why); },
      picked: () => this.show(),
    });
    const o: Open = { id, nth, el, stage, holder, drawing, flow, code, saved, steps: [], x: 0, y: 0, k: 1, off: () => undefined };
    this.open_ = o;

    const button = (into: HTMLElement, key: string, label: string, icon: string | null, run: () => void, words = label): HTMLButtonElement => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.dataset.flow = key;
      b.setAttribute('aria-label', label);
      if (icon !== null && this.host.icon) {
        const i = doc.createElement('span');
        this.host.icon(i, icon);
        b.appendChild(i);
      }
      b.appendChild(doc.createTextNode(words));
      // (Each button ends what it starts: what it changed is written when it is done, unless words are now being typed.)
      b.addEventListener('click', () => { if (this.open_ !== o) return; run(); this.done(); });
      into.appendChild(b);
      return b;
    };
    button(top, 'close', 'Close', null, () => this.close(), '✕');
    make('fn-flows-title', top).textContent = 'Flowchart';
    button(top, 'undo', 'Undo', null, () => this.undo(), '↶');
    button(top, 'more', 'More', null, () => { shapes.hidden = true; more.hidden = !more.hidden; }, '⋮');
    const item = (key: string, label: string, icon: string, of: Of[], run: () => void): void => {
      button(bar, key, label, icon, () => { if (key !== 'shape') shapes.hidden = true; more.hidden = true; run(); }).dataset.of = of.join(' ');
    };
    item('done', 'Done', 'check', ['typing'], () => flow.finish(true));
    item('text', CONNECTOR_TEXT.title, 'type', ['step', 'line'], () => flow.type());
    item('next', 'Next step', 'plus', ['step', 'typing'], () => this.next());
    item('shape', 'Shape', 'diamond', ['step'], () => { shapes.hidden = !shapes.hidden; });
    item('connect', 'Connect', 'spline', ['step'], () => flow.startConnect());
    item('delete', DELETE.title, 'trash-2', ['step', 'line'], () => flow.remove());
    for (const [shape, label] of SHAPES) button(shapes, `shape-${shape}`, label, null, () => { shapes.hidden = true; flow.shape(shape); });
    button(more, 'turn', 'Left to right', null, () => { more.hidden = true; flow.turn(); this.fit(); });
    button(more, 'code', 'Code', null, () => this.toCode());

    this.gestures(o);
    // The keys are this screen's while it is up: nothing reaches the map under it, or the note page.
    keepFromMap(el);
    drawing.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && flow.typing) { e.preventDefault(); if (!e.shiftKey) this.next(); this.done(); }
      else if (flow.key(e)) { e.preventDefault(); this.done(); }
    });
    // The map would paste, and copy what is selected there; words being typed have their own clipboard.
    for (const what of ['cut', 'copy', 'paste']) el.addEventListener(what, (e) => { e.stopPropagation(); if (!flow.typing) e.preventDefault(); });
    // A press on a button leaves the keys, and a phone's keyboard, where they are.
    el.addEventListener('mousedown', (e) => { if (!flow.owns(e.target)) e.preventDefault(); });
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (!shapes.hidden || !more.hidden) shapes.hidden = more.hidden = true;
      else if (flow.typing || flow.selected) { flow.back(); this.done(); }
      else this.close();
    };
    doc.addEventListener('keydown', esc, true);
    const win = doc.defaultView;
    const kb = (up: boolean) => (): void => { el.classList.toggle('fn-kb', up); };
    const shown = kb(true), hidden = kb(false);
    win?.addEventListener('keyboardDidShow', shown);
    win?.addEventListener('keyboardDidHide', hidden);
    // Switching to another app may end Obsidian without a word: what is typed is written first.
    const away = (): void => { if (doc.visibilityState === 'hidden') this.settle(); };
    doc.addEventListener('visibilitychange', away);
    const ro = new ResizeObserver(() => this.keepInSight()); // the keyboard shrinks the view
    this.host.contentEl.appendChild(el);
    ro.observe(stage);
    o.off = () => {
      ro.disconnect();
      doc.removeEventListener('keydown', esc, true);
      doc.removeEventListener('visibilitychange', away);
      win?.removeEventListener('keyboardDidShow', shown);
      win?.removeEventListener('keyboardDidHide', hidden);
    };
    const room = this.host.room();
    if (room !== null) el.style.setProperty('--fn-room', `${room}px`);
    el.focus({ preventScroll: true });
    if (!this.redraw(code)) { this.close(); return; }
    this.fit();
    this.show();
    this.host.changed?.(true);
    const first = typeFirst ? flow.flow?.steps[0] : undefined;
    if (first) { flow.choose({ step: first.id }); flow.type(); }
  }

  /** Words being typed are written, and the screen goes. */
  close(): void {
    const o = this.open_;
    if (!o) return;
    this.settle();
    if (this.open_ !== o) return; // writing took it away already
    this.open_ = null;
    o.off();
    o.flow.destroy();
    o.el.remove();
    this.host.contentEl.focus({ preventScroll: true });
    this.host.changed?.(false);
  }

  /** Words being typed are written now (the screen stays). */
  settle(): void {
    const o = this.open_;
    if (!o) return;
    o.flow.finish(true);
    if (this.open_ === o) this.commit();
  }

  /** The map was drawn again: the chart follows the file (an undo, a change from another device). */
  sync(): void {
    const o = this.open_;
    if (!o || this.writing) return;
    const text = this.host.text(o.id);
    if (text === o.saved) return;
    const nth = text === null ? -1 : followDiagram(o.saved, text, o.nth);
    if (text === null || nth < 0) {
      if (text !== null) this.host.notice('The note changed meanwhile, so the flowchart was closed.');
      this.drop();
      return;
    }
    const was = diagramCodeAt(o.saved, o.nth), code = diagramCodeAt(text, nth)!;
    const unwritten = o.code !== was;
    o.saved = text;
    o.nth = nth;
    // Only other lines changed: a step just made, with words still being typed, stays. A changed chart wins.
    if (code !== was) {
      if (unwritten) this.host.notice('The note changed meanwhile, so the flowchart was left as it is.');
      if (code !== o.code && !this.redraw(code)) { this.drop(); return; }
    }
    this.show();
  }

  /** Goes without writing: the note, or the chart, is no longer there. */
  private drop(): void {
    const o = this.open_;
    if (!o) return;
    o.flow.destroy();
    this.open_ = null;
    o.off();
    o.el.remove();
    this.host.contentEl.focus({ preventScroll: true });
    this.host.changed?.(false);
  }

  /** The next step. What was being typed is written first: each step with its words is its own undo step. */
  private next(): void {
    const o = this.open_;
    if (!o || !o.flow.finish(true) || this.open_ !== o) return;
    this.commit();
    o.flow.next();
  }

  /** After a press: what changed is written, unless words are still being typed (they belong to the same undo step). */
  private done(): void {
    const o = this.open_;
    if (!o) return;
    if (!o.flow.typing) this.commit();
    this.show();
    this.keepInSight();
  }

  private commit(): void {
    const o = this.open_;
    if (o && o.code !== diagramCodeAt(o.saved, o.nth)) this.write(o.code);
  }

  /** Writes [code] into the note (null: the diagram goes), as one undo step. */
  private write(code: string | null): void {
    const o = this.open_;
    if (!o) return;
    if (this.host.text(o.id) !== o.saved) {
      // Changed from elsewhere. Another line: ours is written into the note as it is now. The chart: not written over.
      const chart = diagramCodeAt(o.saved, o.nth);
      this.sync();
      if (this.open_ !== o || diagramCodeAt(o.saved, o.nth) !== chart) return;
    }
    const before = o.saved, next = setDiagramAt(before, o.nth, code);
    if (next === null || next === before) return;
    this.writing = true;
    try { this.host.write(o.id, next, before); } finally { this.writing = false; }
    const now = this.host.text(o.id);
    if (now === null) { this.drop(); return; }
    o.saved = now;
    o.code = diagramCodeAt(now, o.nth) ?? o.code;
    o.steps.push(now);
  }

  /** ↶: the last step made here. */
  private undo(): void {
    const o = this.open_;
    if (!o) return;
    this.settle();
    const last = o.steps.pop();
    if (last === undefined) return;
    if (this.host.text(o.id) !== last) { o.steps.length = 0; return; } // changed from elsewhere: not ours to take back
    this.host.undo();
    this.sync();
  }

  private toCode(): void {
    const o = this.open_;
    if (!o) return;
    const { id, nth } = o;
    this.close();
    this.host.openCode(id, nth);
  }

  /** Draws [code]; false when it cannot be drawn. What is selected stays where it is on the screen. */
  private redraw(code: string): boolean {
    const o = this.open_;
    if (!o) return false;
    const d = drawDiagram(code), doc = o.el.ownerDocument;
    const svg = 'svg' in d ? (svgDom(d.svg, doc) as SVGSVGElement) : null, size = svg && sizeOf(svg);
    if (!svg || !size) return false;
    const was = o.flow.typing ? null : o.flow.rect();
    o.code = code;
    svg.style.width = o.drawing.style.width = `${size.w}px`;
    svg.style.height = `${size.h}px`;
    if (o.drawing.firstElementChild) o.drawing.firstElementChild.replaceWith(svg);
    else o.drawing.appendChild(svg);
    o.flow.redrawn();
    const now = was && o.flow.rect();
    if (was && now) { o.x += was.x - now.x; o.y += was.y - now.y; this.place(); }
    return true;
  }

  private place(): void {
    const o = this.open_;
    if (o) o.holder.style.transform = `translate(${o.x}px, ${o.y}px) scale(${o.k})`;
  }

  /** The whole chart on the screen, as large as it goes (half as large again at most). */
  private fit(): void {
    const o = this.open_, svg = o?.drawing.firstElementChild, size = svg && sizeOf(svg);
    if (!o || !size) return;
    const W = o.stage.clientWidth, H = o.stage.clientHeight;
    o.k = Math.max(LEAST, Math.min(1.5, (W - 2 * EDGE) / size.w, (H - 2 * EDGE) / size.h));
    o.x = (W - size.w * o.k) / 2;
    o.y = Math.max(EDGE, (H - size.h * o.k) / 2);
    this.place();
  }

  /** [k] times as large, what is at [x], [y] of the stage staying there. */
  private zoom(k: number, x: number, y: number): void {
    const o = this.open_;
    if (!o) return;
    const to = Math.max(LEAST, Math.min(MOST, k));
    o.x = x - ((x - o.x) * to) / o.k;
    o.y = y - ((y - o.y) * to) / o.k;
    o.k = to;
    this.place();
  }

  /** What is selected is brought on screen; words being typed are also large enough to read. */
  private keepInSight(): void {
    const o = this.open_;
    let r = o?.flow.rect();
    if (!o || !r) return;
    const s = o.stage.getBoundingClientRect();
    if (o.flow.typing && o.k < TYPED) {
      this.zoom(TYPED, r.x + r.width / 2 - s.x, r.y + r.height / 2 - s.y);
      r = o.flow.rect()!;
    }
    const shift = (from: number, size: number, least: number, room: number): number => {
      if (size > room - 2 * EDGE) return least + (room - size) / 2 - from; // wider than the screen: its middle
      return Math.max(0, least + EDGE - from) + Math.min(0, least + room - EDGE - (from + size));
    };
    const dx = shift(r.x, r.width, s.x, s.width), dy = shift(r.y, r.height, s.y, s.height);
    if (dx === 0 && dy === 0) return;
    o.x += dx;
    o.y += dy;
    this.place();
  }

  /** The buttons of what is selected now. */
  private show(): void {
    const o = this.open_;
    if (!o) return;
    const { flow, el } = o, sel = flow.selected;
    const of: Of | null = flow.typing ? 'typing' : !sel ? null : 'step' in sel ? 'step' : 'line';
    for (const b of el.querySelectorAll<HTMLButtonElement>('.fn-flows-bar > button')) {
      // (Words on a line have no next step.)
      b.hidden = !of || !b.dataset.of!.split(' ').includes(of) || (b.dataset.flow === 'next' && !flow.step);
    }
    el.querySelector('[data-flow="connect"]')!.setAttribute('aria-pressed', String(flow.connecting));
    for (const [shape] of SHAPES) el.querySelector(`[data-flow="shape-${shape}"]`)!.setAttribute('aria-pressed', String(flow.step?.shape === shape));
    if (of !== 'step') el.querySelector<HTMLElement>('.fn-shapes')!.hidden = true;
    el.querySelector<HTMLButtonElement>('[data-flow="undo"]')!.disabled = o.steps.length === 0 && o.code === diagramCodeAt(o.saved, o.nth);
    el.querySelector('[data-flow="turn"]')!.textContent = flow.down ? 'Left to right' : 'Top to bottom';
    el.querySelector('.fn-flows-hint')!.textContent = flow.connecting ? 'Tap the other step' : !sel && flow.flow ? 'Tap a step' : '';
  }

  /** One finger moves the chart, two make it larger; a finger that stays put taps. */
  private gestures(o: Open): void {
    const { stage, flow } = o;
    const down = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number } | null = null, moved = false;
    const mid = (): { x: number; y: number; far: number } => {
      const [a, b] = [...down.values()], s = stage.getBoundingClientRect();
      return { x: (a.x + b.x) / 2 - s.x, y: (a.y + b.y) / 2 - s.y, far: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    };
    stage.addEventListener('pointerdown', (e) => {
      if (flow.owns(e.target)) return; // the box's own presses
      stage.setPointerCapture?.(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 1) { start = { x: e.clientX, y: e.clientY }; moved = false; } else moved = true;
    });
    stage.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId);
      if (!p || !start) return;
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= SLOP) return;
      moved = true;
      const before = down.size === 2 ? mid() : null;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (before) {
        const now = mid();
        this.zoom((o.k * now.far) / before.far, before.x, before.y);
        o.x += now.x - before.x;
        o.y += now.y - before.y;
      } else { o.x += dx; o.y += dy; }
      this.place();
    });
    const up = (e: PointerEvent): void => {
      if (!down.delete(e.pointerId) || down.size > 0 || this.open_ !== o) return;
      if (e.type !== 'pointerup' || moved) return;
      o.el.querySelector<HTMLElement>('.fn-shapes')!.hidden = true;
      o.el.querySelector<HTMLElement>('.fn-more')!.hidden = true;
      if (!flow.press(e, performance.now(), REACH)) o.el.focus({ preventScroll: true });
      this.done();
    };
    // A tap ends here: no mouse events made up after it. Safari aims them at what is under the finger by then, which is
    // the box a second tap just opened, and they would undo its picked words.
    stage.addEventListener('touchend', (e) => { if (!flow.owns(e.target)) e.preventDefault(); });
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    // (A mouse's wheel, on a touch screen that has one.)
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const s = stage.getBoundingClientRect();
      this.zoom(o.k * Math.exp(-e.deltaY / 500), e.clientX - s.x, e.clientY - s.y);
    }, { passive: false });
  }
}

function ensureStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== CSS) el.textContent = CSS;
}
