// A flowchart changed by clicking in the note editor (docs/design/flowchart.md, M4): a press selects a step or a line;
// Tab adds the next step, Enter another way out of the step before, Space or a second press types its words, Delete takes
// it away; the dot of the selected step is pulled to another step (or to empty space: a new step). This file has what is
// selected, the marks over the drawing, the keys and the box words are typed in; the rules that write the Mermaid code are
// note/flow/edit.ts, the buttons and the note's text pm/code-view.ts. Nothing here is kept: the drawing follows the code.

import { flowOf } from '../diagram';
import { type Area, type Drawn, type Point, drawnAt, readDrawn, sizeOf, wordsAt } from '../flow/drawn';
import { type Flow, type FlowEdit, type FlowStep, type Shape, NEW_STEP, besideStep, connect, nextStep, removeLine, removeStep, setDirection, setLineWords, setShape, setStepWords } from '../flow/edit';
import { dragResize } from '../../ui/resize-drag';

/** Two presses this close in time (ms) are a double click. */
const DOUBLE_MS = 400;
const DOT = 5;
/** What is selected on the map, too (space/connectordraw.ts). */
const SELECTED = '#2ebdff';

export type Picked = { step: string } | { line: number; from: string; to: string };

/** What the flowchart needs from the code block it is in (pm/code-view.ts). */
export interface FlowSurface {
  /** The element with the drawing in it (its first child is the SVG). */
  readonly drawing: HTMLElement;
  /** The Mermaid code now. */
  code(): string;
  /** Writes the code, as one undo step, or ([join]) as part of the one before. [still]: the view stays where it is. */
  write(code: string, how: { join?: boolean; still?: boolean }): void;
  /** The last step was deleted: the whole diagram goes. */
  removeAll(): void;
  /** This cannot be done by clicking: the code opens, and [why] is said. */
  toCode(why: string): void;
  /** Something else is selected, or nothing: the buttons follow. */
  picked(): void;
}

const SVG = 'http://www.w3.org/2000/svg';

export class FlowPart {
  private sel: Picked | null = null;
  /** The step that was selected before a new one was made: selected again when an undo takes the new one away. */
  private came: string | null = null;
  /** The code as read for clicking, and where its parts are drawn; undefined: not asked yet for the code as it is. */
  private read: { flow: Flow; drawn: Drawn } | null | undefined;
  /** The marks over the drawing (what is selected, the dot, a line being pulled). */
  private readonly over: SVGSVGElement;
  /** The box words are typed in; [fresh]: of a step just made, its words belong to the same undo step. */
  private typed: { box: HTMLElement; field: HTMLTextAreaElement; fresh: boolean } | null = null;
  /** Connect was pressed: the next press on a step is the other end. */
  private joining = false;
  /** The dot is being pulled: where to, and the step under it. */
  private pull: { to: Point; over: string | null } | null = null;
  private stopPull: (() => void) | null = null;
  private last: { step?: string; line?: number; at: number } | null = null;

  constructor(private readonly host: FlowSurface) {
    const { drawing } = host;
    drawing.tabIndex = -1; // it has the keys while a step or a line is selected
    this.over = drawing.ownerDocument.createElementNS(SVG, 'svg');
    this.over.setAttribute('class', 'fn-flow-over');
  }

  // ------------------------------------------------------------------------------------------------ what is there

  private now(): { flow: Flow; drawn: Drawn } | null {
    if (this.read === undefined) {
      if (!this.frame()) return null; // not on the page yet: asked again
      const svg = this.host.drawing.firstElementChild, flow = svg && flowOf(this.host.code());
      const drawn = flow && readDrawn(svg, flow.steps.map((s) => s.id), flow.lines.filter((l) => !l.hidden).map((l) => l.id));
      this.read = flow && drawn ? { flow, drawn } : null;
    }
    return this.read;
  }

  get flow(): Flow | null { return this.now()?.flow ?? null; }
  /** What is selected; null: nothing, or the diagram as a whole. */
  get selected(): Picked | null { return this.sel; }
  get step(): FlowStep | null { const s = this.sel; return s && 'step' in s ? this.flow?.steps.find((x) => x.id === s.step) ?? null : null; }
  /** Are the words of a step or line being typed? */
  get typing(): boolean { return this.typed !== null; }
  get connecting(): boolean { return this.joining; }

  /** Screen px per px of the drawing, and where the drawing is. */
  private frame(): { k: number; left: number; top: number } | null {
    const svg = this.host.drawing.firstElementChild, size = svg && sizeOf(svg), r = svg?.getBoundingClientRect();
    return size && r && r.width > 0 ? { k: r.width / size.w, left: r.left, top: r.top } : null;
  }

  private point(e: { clientX: number; clientY: number }): Point | null {
    const f = this.frame();
    return f && { x: (e.clientX - f.left) / f.k, y: (e.clientY - f.top) / f.k };
  }

  /** Where [what] is in the drawing. */
  private areaOf(what: Picked): Area | null {
    const n = this.now();
    if (!n) return null;
    if ('step' in what) return n.drawn.steps.get(what.step) ?? null;
    const l = n.drawn.lines.get(n.flow.lines[what.line]?.id);
    return l ? wordsAt(l) : null;
  }

  /** What is selected, on screen (the view keeps it in sight); null when nothing is. */
  rect(): DOMRect | null {
    const a = this.sel && this.areaOf(this.sel), f = this.frame();
    if (!a || !f) return null;
    const r = this.typed?.box.getBoundingClientRect();
    return r ?? new DOMRect(f.left + a.x * f.k, f.top + a.y * f.k, a.w * f.k, a.h * f.k);
  }

  // ------------------------------------------------------------------------------------------------ selecting

  /** The drawing is new (the code changed, or it could only now be drawn). */
  redrawn(): void {
    this.read = undefined;
    const s = this.sel;
    if (!s) { this.paint(); return; }
    const flow = this.flow;
    const there = !!flow && ('step' in s ? flow.steps.some((x) => x.id === s.step) : flow.lines[s.line]?.from === s.from && flow.lines[s.line].to === s.to);
    if (there) { this.placeBox(); this.paint(); this.host.picked(); return; }
    this.dropBox();
    this.stopPull?.();
    this.choose(flow && this.came !== null && flow.steps.some((x) => x.id === this.came) ? { step: this.came } : null);
  }

  /** Selects [what] (null: nothing). */
  choose(what: Picked | null): void {
    this.joining = false;
    this.sel = what;
    if (what && !this.typed) this.host.drawing.focus({ preventScroll: true });
    this.paint();
    this.host.picked();
  }

  /** Nothing is selected any more; words being typed are written. */
  leave(): void {
    if (!this.sel && !this.typed) return;
    this.finish(true);
    this.last = null;
    this.choose(null);
  }

  private line(flow: Flow, index: number): Picked { const { from, to } = flow.lines[index]; return { line: index, from, to }; }

  /**
   * A press of the mouse, or a tap of a finger, at [e]. False: it is on no step or line (the diagram as a whole). [time]:
   * when; a second press on the same thing within DOUBLE_MS types its words. [reach]: how far (screen px) from a line a
   * press still takes it, more for a finger.
   */
  press(e: { clientX: number; clientY: number }, time: number, reach = 0): boolean {
    const n = this.now(), p = this.point(e), hit = n && p && drawnAt(n.drawn, p, reach / (this.frame()?.k ?? 1));
    const line = n && hit && 'line' in hit ? n.flow.lines.findIndex((l) => l.id === hit.line) : -1;
    const step = hit && 'step' in hit ? hit.step : null;
    if (this.joining && this.sel && 'step' in this.sel) {
      const from = this.sel.step;
      this.joining = false;
      if (step !== null) this.join(from, step); else this.choose(this.sel);
      return true;
    }
    const last = this.last;
    this.finish(true); // (what was pressed is known by its name: the words typed may move everything)
    this.last = null;
    if (!n || (step === null && line < 0)) { this.sel = null; this.paint(); return false; }
    if (step !== null) {
      if (!this.flow?.steps.some((s) => s.id === step)) return false;
      this.choose({ step });
      if (last?.step === step && time - last.at < DOUBLE_MS) this.type();
      else this.last = { step, at: time };
      return true;
    }
    const flow = this.flow;
    if (!flow?.lines[line]) return false;
    this.choose(this.line(flow, line));
    if (last?.line === line && time - last.at < DOUBLE_MS) this.type();
    else this.last = { line, at: time };
    return true;
  }

  /** Is [el] the box words are typed in (its presses are its own)? */
  owns(el: EventTarget | null): boolean { return !!this.typed && this.typed.box.contains(el as Node | null); }

  // ------------------------------------------------------------------------------------------------ keys

  /** A key while something is selected. False: it is not the flowchart's. */
  key(e: KeyboardEvent): boolean {
    if (e.isComposing || e.keyCode === 229) return false; // an input method's Enter picks the word
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (this.typed) {
      if (e.key === 'Escape') { this.back(); return true; }
      if (e.key === 'Tab' && plain) { if (this.finish(true) && !e.shiftKey) this.next(); return true; }
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey) { this.finish(true); return true; }
      return false;
    }
    if (!this.sel || !plain) return false;
    const step = 'step' in this.sel;
    switch (e.key) {
      case 'Escape': this.back(); return true;
      case 'Tab': if (step && !e.shiftKey) this.next(); return true;
      case 'Enter': if (step && !e.shiftKey) this.beside(); return true;
      case ' ': case 'F2': this.type(); return true;
      case 'Delete': case 'Backspace': this.remove(); return true;
      default: return false;
    }
  }

  /** Escape, where the app took the key before it got here: one step back. */
  back(): void {
    if (this.typed) this.finish(false);
    else if (this.joining) this.choose(this.sel);
    else { this.last = null; this.choose(null); }
  }

  // ------------------------------------------------------------------------------------------------ changing

  /** Writes what an edit gave; false when there was nothing to change or it takes the code. */
  private made(edit: FlowEdit, how: { join?: boolean; still?: boolean } = {}): edit is { code: string; step?: string; line?: number } {
    if ('code' in edit) { this.host.write(edit.code, how); return true; }
    if (edit.no === 'formatted') this.host.toCode('These words have formatting: change them in the code');
    else if (edit.no === 'code') this.host.toCode('This can only be changed in the code');
    return false;
  }

  /** The next step after the selected one, open for typing (Tab). */
  next(): void {
    const s = this.step, flow = this.flow;
    if (s && flow) this.added(nextStep(flow, s.id, NEW_STEP), s.id);
  }

  /** One more way out of the step before the selected one (Enter). */
  private beside(): void {
    const s = this.step, flow = this.flow;
    if (s && flow) this.added(besideStep(flow, s.id, NEW_STEP), s.id);
  }

  private added(edit: FlowEdit, from: string): void {
    const { came } = this;
    this.came = from;
    if (!this.made(edit)) { this.came = came; return; }
    this.choose({ step: edit.step! });
    this.type(true);
  }

  /** A line from step [from] to [to]; the one there is already is selected. */
  private join(from: string, to: string): void {
    const flow = this.flow;
    if (!flow) return;
    const old = flow.lines.findIndex((l) => l.from === from && l.to === to && !l.hidden);
    if (from === to) this.choose({ step: from });
    else if (old >= 0) this.choose(this.line(flow, old));
    else {
      const edit = connect(flow, from, to);
      if (this.made(edit) && this.flow) this.choose(this.line(this.flow, edit.line!));
    }
  }

  /** Connect: the next press on a step is the other end; pressed again: not after all. */
  startConnect(): void {
    if (!this.finish(true) || !this.step) return;
    const on = !this.joining;
    this.choose(this.sel);
    this.joining = on;
    this.host.picked();
  }

  shape(to: Shape): void {
    if (this.finish(true) && this.step && this.flow) this.made(setShape(this.flow, this.step.id, to));
  }

  /** Does it run down (or up) the page, not across? */
  get down(): boolean { const d = this.flow?.direction; return d !== 'LR' && d !== 'RL'; }

  /** From top to bottom, or from left to right. */
  turn(): void {
    if (this.finish(true) && this.flow) this.made(setDirection(this.flow, this.down ? 'LR' : 'TD'), { still: !this.sel });
  }

  /** Takes away the selected step or line. */
  remove(): void {
    this.finish(false);
    const s = this.sel, flow = this.flow;
    if (!s || !flow) return;
    if ('line' in s) {
      const edit = removeLine(flow, s.line);
      if (!('code' in edit)) { this.made(edit); return; }
      this.choose({ step: s.from });
      this.made(edit);
      return;
    }
    if (flow.steps.length === 1) { this.host.removeAll(); return; }
    const near = flow.lines.find((l) => l.to === s.step && l.from !== s.step) ?? flow.lines.find((l) => l.from === s.step && l.to !== s.step);
    const then = near && (near.to === s.step ? near.from : near.to);
    const edit = removeStep(flow, s.step);
    if (!('code' in edit)) { this.made(edit); return; }
    this.choose(then !== undefined && flow.steps.some((x) => x.id === then) ? { step: then } : null);
    this.made(edit);
  }

  // ------------------------------------------------------------------------------------------------ typing

  /** Opens the words of what is selected for typing, all of them picked. [fresh]: of a step just made. */
  type(fresh = false): void {
    const s = this.sel, flow = this.flow;
    if (this.typed || !s || !flow) return;
    const now = 'step' in s ? flow.steps.find((x) => x.id === s.step) : flow.lines[s.line];
    if (!now) return;
    if (now.formatted) { this.made({ no: 'formatted' }); return; }
    const doc = this.host.drawing.ownerDocument;
    // It grows with its words: css.ts sizes the holder from a copy of them ([data-value]).
    const box = doc.createElement('div'), field = doc.createElement('textarea');
    box.className = 'fn-flow-text';
    field.rows = field.cols = 1;
    field.setAttribute('aria-label', 'step' in s ? 'Text of the step' : 'Text on the line');
    field.value = box.dataset.value = now.words;
    field.addEventListener('input', () => { box.dataset.value = field.value; });
    box.appendChild(field);
    this.host.drawing.appendChild(box);
    this.typed = { box, field, fresh };
    this.placeBox();
    this.paint();
    field.focus({ preventScroll: true });
    field.select();
    this.host.picked();
  }

  private placeBox(): void {
    const a = this.sel && this.areaOf(this.sel), svg = this.host.drawing.firstElementChild, size = svg && sizeOf(svg);
    if (!this.typed || !a || !size) return;
    // (The drawing is made smaller where the note is narrower: css.ts max-width.)
    const k = Math.min(1, this.host.drawing.clientWidth / size.w), step = 'step' in this.sel!;
    Object.assign(this.typed.box.style, { left: `${(a.x + a.w / 2) * k}px`, top: `${(a.y + a.h / 2) * k}px`, fontSize: `${(step ? 13 : 11) * k}px`, minWidth: `${Math.max(a.w, 30) * k}px`, minHeight: step ? `${a.h * k}px` : '' });
  }

  private dropBox(): void {
    const t = this.typed;
    if (!t) return;
    this.typed = null;
    // (The keys first: an element that goes while it has the focus leaves them nowhere.)
    if (t.box.contains(t.box.ownerDocument.activeElement)) this.host.drawing.focus({ preventScroll: true });
    t.box.remove();
  }

  /**
   * Ends the typing, if any. [keep]: the words are written; a step left with none keeps those it had. False: they could
   * not be written, and the code is open instead.
   */
  finish(keep: boolean): boolean {
    const t = this.typed, s = this.sel, flow = this.flow;
    if (!t) return true;
    const words = t.field.value;
    this.dropBox();
    let ok = true;
    if (keep && s && flow && !('step' in s && words.trim() === '')) {
      const edit = 'step' in s ? setStepWords(flow, s.step, words) : setLineWords(flow, s.line, words);
      ok = this.made(edit, { join: t.fresh }) || ('no' in edit && edit.no === 'same');
    }
    this.paint();
    if (ok) this.host.picked();
    return ok;
  }

  // ------------------------------------------------------------------------------------------------ the marks and the dot

  /** Where the dot of the selected step is: on the side its next step goes. */
  private dotAt(a: Area): Point {
    const mid = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    switch (this.flow?.direction) {
      case 'LR': return { x: a.x + a.w + DOT, y: mid.y };
      case 'RL': return { x: a.x - DOT, y: mid.y };
      case 'BT': return { x: mid.x, y: a.y - DOT };
      default: return { x: mid.x, y: a.y + a.h + DOT };
    }
  }

  private paint(): void {
    const { over, sel } = this, { drawing } = this.host, n = sel ? this.now() : null;
    const svg = drawing.firstElementChild;
    drawing.classList.toggle('fn-joining', this.joining || this.pull !== null);
    if (!n || !svg || !sel) { over.remove(); return; }
    for (const a of ['viewBox', 'width', 'height']) over.setAttribute(a, svg.getAttribute(a) ?? '');
    const doc = drawing.ownerDocument, marks: Element[] = [];
    const mark = (tag: string, attrs: Record<string, string | number>): Element => {
      const el = doc.createElementNS(SVG, tag);
      for (const [name, v] of Object.entries(attrs)) el.setAttribute(name, String(v));
      marks.push(el);
      return el;
    };
    const ring = (a: Area): void => { mark('rect', { x: a.x - 3, y: a.y - 3, width: a.w + 6, height: a.h + 6, rx: 6, fill: 'none', stroke: SELECTED, 'stroke-width': 2 }); };
    if ('line' in sel) {
      const l = n.drawn.lines.get(n.flow.lines[sel.line]?.id);
      if (l) mark('path', { d: l.d, fill: 'none', stroke: SELECTED, 'stroke-width': 2.5 });
      if (l?.words) ring({ x: l.words.x + 2, y: l.words.y + 2, w: l.words.w - 4, h: l.words.h - 4 });
    } else {
      const a = n.drawn.steps.get(sel.step);
      if (a) {
        if (!this.typed) ring(a);
        const at = this.dotAt(a), { pull } = this, target = pull?.over ? n.drawn.steps.get(pull.over) : undefined;
        if (target) ring(target);
        if (pull) mark('path', { d: `M${at.x},${at.y}L${pull.to.x},${pull.to.y}`, fill: 'none', stroke: SELECTED, 'stroke-width': 2, 'stroke-dasharray': '5 4' });
        if (!this.typed) {
          mark('circle', { cx: at.x, cy: at.y, r: DOT, fill: SELECTED });
          const grip = mark('circle', { cx: at.x, cy: at.y, r: DOT + 4, class: 'fn-flow-dot', fill: 'transparent' }) as SVGElement;
          grip.addEventListener('mousedown', (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); this.startPull(e, at); });
        }
      }
    }
    over.replaceChildren(...marks);
    if (over.parentNode !== drawing) svg.after(over);
  }

  /** The dot is pulled: to a step it makes a line, to empty space a new step. */
  private startPull(down: MouseEvent, at: Point): void {
    const s = this.step, f = this.frame();
    if (!s || !f) return;
    this.joining = false;
    this.stopPull = dragResize(this.host.drawing.ownerDocument, down, {
      zoom: f.k, threshold: 4, events: 'mouse', buttonGuard: true,
      move: ({ dx, dy }) => {
        const n = this.now(), to = { x: at.x + dx, y: at.y + dy }, hit = n && drawnAt(n.drawn, to);
        this.pull = { to, over: hit && 'step' in hit && hit.step !== s.id ? hit.step : null };
        this.paint();
      },
      end: ({ commit, moved }) => {
        const { pull } = this, n = this.now();
        this.pull = null;
        this.stopPull = null;
        this.paint();
        if (!commit || !moved || !pull || !n) return;
        if (pull.over !== null) this.join(s.id, pull.over);
        // (Let go on the step it came from: not after all.)
        else if (!drawnAt({ ...n.drawn, lines: new Map() }, pull.to)) this.next();
      },
    });
  }

  destroy(): void {
    this.stopPull?.();
    this.typed = null;
    this.sel = null;
  }
}
