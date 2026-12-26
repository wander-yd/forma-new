// A code block in the note editor. A ```mermaid block (diagram.ts) is its diagram: the code shows under it while the
// caret is in it, or when it cannot be drawn. A press on the diagram shows buttons over it: Code, Full screen where
// the host can show one, Copy (as a picture), and under ⋯ Copy code and Delete (docs/design/flowchart.md). In a flowchart
// a press with a mouse is on a step or a line of it (pm/flow-view.ts), and the buttons are that one's. Any other code
// block is as it always was.

import { Node } from 'prosemirror-model';
import { closeHistory } from 'prosemirror-history';
import { EditorState, Plugin, TextSelection, Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';
import { drawDiagram, isDiagramLang, onDiagrams } from '../diagram';
import { svgDom } from '../htree';
import { CONNECTOR_TEXT, COPY, DELETE, MORE_HEAD } from '../../menuitems';
import { diagramPng } from '../../ui/diagrampng';
import type { Shape } from '../flow/edit';
import { FlowPart } from './flow-view';
import { caretAfter } from './pictures';
import { nodes } from './schema';
import { markResize } from './sizes';

const isDiagram = (n: Node): boolean => n.type === nodes.code_block && isDiagramLang(n.attrs.lang as string);

/** Where the diagram block the caret is in starts (its code shows, so the note is taller), -1 when it is in none. */
export function diagramAt(state: EditorState): number {
  const { $from } = state.selection;
  return isDiagram($from.parent) ? $from.before() : -1;
}

/** Marks the diagram block the caret is in (fn-in): its code shows. */
export const diagramCaret = (): Plugin => new Plugin({
  props: {
    decorations(state) {
      const at = diagramAt(state);
      return at < 0 ? null : DecorationSet.create(state.doc, [Decoration.node(at, at + state.doc.nodeAt(at)!.nodeSize, { class: 'fn-in' })]);
    },
  },
});

/** What a diagram in the editor asks of what holds the editor. */
export interface DiagramHost {
  /** Its height changed with no edit of the text (it was drawn late). */
  resized?(): void;
  /** Shows the drawing full screen. Not given: no Full screen button. [at]: which diagram of the note it is, and its code. */
  showDiagram?(svg: Element, at?: { nth: number; code: string }): void;
  /** A short message: what was copied, or that it could not be. */
  notice?(message: string): void;
  /** A flowchart is changed by clicking in it (a mouse). Not given: a press is on the diagram as a whole. */
  flow?: {
    /** [on]: a step or line of [view] is selected, or its words are typed: the keys are its own. Else: not any more. */
    keys(view: CodeView, on: boolean): void;
    /** A key pressed there. True: it was taken. */
    key(e: KeyboardEvent): boolean;
    /** The focus left it for [to]. */
    left(to: globalThis.Node | null): void;
  };
}

/** What the buttons are of: the diagram as a whole, or the step or line of a flowchart that is selected. */
type Of = 'all' | 'step' | 'line';
const SHAPES: [Shape, string][] = [['step', 'Step'], ['decision', 'Decision'], ['end', 'Start / End']];

const views = new WeakMap<globalThis.Node, CodeView>();
/** The diagram that [el] is in the drawing of, if it is changed by clicking. */
export function diagramOf(el: Element | null): CodeView | null {
  const at = el?.closest('.fn-diagram')?.parentElement;
  return (at && views.get(at)) ?? null;
}

export class CodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private readonly diagram: boolean;
  private drawing: HTMLElement | null = null;
  private why: HTMLElement | null = null;
  private tools: HTMLElement | null = null;
  /** The lists under ⋯ and Shape, each with its button. */
  private lists: { list: HTMLElement; button: HTMLButtonElement }[] = [];
  /** Which buttons are for what. */
  private readonly buttons: { el: HTMLElement; of: readonly Of[] }[] = [];
  private turner: HTMLButtonElement | null = null;
  private joiner: HTMLButtonElement | null = null;
  /** The flowchart to click in (null: no diagram, or the host has no clicking). */
  readonly flow: FlowPart | null = null;
  private off: (() => void)[] = [];
  private code = '';

  constructor(private node: Node, private readonly view: EditorView, private readonly getPos: () => number | undefined, private readonly host: DiagramHost) {
    const doc = view.dom.ownerDocument;
    const pre = doc.createElement('pre');
    pre.className = 'fn-code';
    this.contentDOM = pre.appendChild(doc.createElement('code'));
    this.diagram = isDiagram(node);
    if (!this.diagram) { this.dom = pre; return; }
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-diagram-edit';
    const part = (cls: string): HTMLElement => {
      const el = doc.createElement('div');
      el.className = cls;
      el.contentEditable = 'false';
      return el;
    };
    this.drawing = part('fn-diagram');
    this.why = part('fn-diagram-why');
    this.tools = part('fn-diagram-tools');
    if (host.flow) this.flow = this.clicking(host.flow);
    this.fill();
    // A press on the diagram or a button leaves the caret and the focus where they are.
    for (const el of [this.drawing, this.tools]) el.addEventListener('mousedown', (e) => { if (!this.flow?.owns(e.target)) e.preventDefault(); });
    if (this.flow) this.drawing.addEventListener('mousedown', (e) => { if (e.button === 0 && !this.flow!.owns(e.target)) this.press(e); });
    else this.drawing.addEventListener('click', () => this.pick(true));
    this.dom.append(this.drawing, this.tools, pre, this.why);
    if (this.flow) views.set(this.dom, this);
    this.off.push(onDiagrams(() => { this.code = ''; this.draw(); this.host.resized?.(); }));
    this.draw();
  }

  /** The buttons over the diagram. */
  private fill(): void {
    const { host } = this, flow = this.flow!, tools = this.tools!, doc = tools.ownerDocument;
    const button = (id: string, label: string, of: readonly Of[], run: () => void, into: HTMLElement = tools): HTMLButtonElement => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.dataset.diagram = id;
      b.textContent = label;
      b.addEventListener('click', (e) => { e.preventDefault(); run(); });
      into.appendChild(b);
      this.buttons.push({ el: b, of });
      return b;
    };
    /** Of the diagram as a whole: the buttons have done their work. */
    const once = (run: () => void) => (): void => { this.pick(false); run(); };
    const list = (id: string, label: string, title: string, of: readonly Of[]): HTMLElement => {
      const b = button(id, label, of, () => this.openList(el.hidden ? el : null)), el = doc.createElement('div');
      b.title = title;
      b.setAttribute('aria-label', title);
      b.setAttribute('aria-haspopup', 'true');
      el.className = 'fn-diagram-more';
      tools.appendChild(el);
      this.lists.push({ list: el, button: b });
      return el;
    };
    /** From a list: it closes. */
    const pickOne = (run: () => void) => (): void => { this.openList(null); run(); };
    button('code', 'Code', ['all'], once(() => this.openCode()));
    if (host.showDiagram) button('full', 'Full screen', ['all'], once(() => {
      const svg = this.drawing!.querySelector('svg'), nth = [...this.view.dom.querySelectorAll('.fn-diagram-edit')].indexOf(this.dom);
      if (svg) host.showDiagram!(svg, { nth, code: this.node.textContent });
    }));
    button('copy', COPY.title, ['all'], once(() => this.copyPicture()));
    if (this.flow) {
      button('text', CONNECTOR_TEXT.title, ['step', 'line'], () => flow.type());
      button('next', '+ Next step', ['step'], () => { if (flow.finish(true)) flow.next(); });
      const shapes = list('shape', 'Shape ▾', 'Shape', ['step']);
      for (const [shape, label] of SHAPES) button(`shape-${shape}`, label, ['step'], pickOne(() => flow.shape(shape)), shapes);
      this.joiner = button('connect', 'Connect', ['step'], () => flow.startConnect());
      button('delete-line', DELETE.title, ['line'], () => flow.remove());
    }
    const more = list('more', '⋯', MORE_HEAD.title, ['all', 'step']);
    if (this.flow) this.turner = button('turn', '', ['all', 'step'], pickOne(() => { flow.turn(); this.show(); }), more);
    if (this.flow) button('open-code', 'Code', ['step'], once(() => this.openCode()), more);
    button('copy-code', 'Copy code', ['all'], once(() => this.copyCode()), more);
    button('delete', DELETE.title, ['all'], once(() => this.remove()), more);
    if (this.flow) button('delete-step', DELETE.title, ['step'], pickOne(() => flow.remove()), more);
    this.openList(null);
  }

  /** What the flowchart in this block asks of it. */
  private clicking(keys: NonNullable<DiagramHost['flow']>): FlowPart {
    const { dom } = this, doc = dom.ownerDocument;
    const flow = new FlowPart({
      drawing: this.drawing!,
      code: () => this.node.textContent,
      write: (code, how) => this.write(code, how),
      removeAll: () => { this.pick(false); this.remove(); },
      toCode: (why) => { this.pick(false); this.openCode(); this.host.notice?.(why); },
      picked: () => {
        const on = flow.selected !== null;
        keys.keys(this, on);
        // Nothing is selected (Escape): the note has the keys again.
        if (!on && this.drawing!.contains(doc.activeElement)) this.view.focus();
        if (on) { if (!this.dom.classList.contains('fn-picked')) this.pick(true); else this.show(); }
        else if (!this.pressing) this.pick(false);
      },
    });
    dom.addEventListener('keydown', (e) => {
      // (Taken before it got here: Escape in quick capture, by the panel's scope.)
      if (e.defaultPrevented) { e.stopPropagation(); return; }
      if (!flow.selected || !this.drawing!.contains(e.target as globalThis.Node)) return;
      if (keys.key(e) || flow.typing) e.stopPropagation(); // (what is typed there is nobody else's)
    });
    // The map would paste, and copy what is selected there; words being typed have their own clipboard.
    for (const what of ['cut', 'copy', 'paste']) this.drawing!.addEventListener(what, (e) => { e.stopPropagation(); if (!flow.typing) e.preventDefault(); });
    this.drawing!.addEventListener('focusout', (e) => {
      const to = e.relatedTarget as globalThis.Node | null;
      // (Another window came to the front: the focus is where it was on return.)
      if (!flow.selected || this.drawing!.contains(to) || this.tools!.contains(to) || this.drawing!.contains(doc.activeElement)) return;
      flow.leave();
      keys.left(to);
    });
    return flow;
  }

  /** A press of the mouse is being handled: what it selects is shown at its end. */
  private pressing = false;

  /** A press of the mouse on the drawing at [e]: a step or a line of a flowchart, or else the diagram as a whole. */
  press(e: { clientX: number; clientY: number }): void {
    this.pressing = true;
    const on = this.flow!.press(e, performance.now());
    this.pressing = false;
    if (on) return; // (its buttons are shown: picked)
    this.host.flow!.keys(this, false);
    if (this.drawing!.contains(this.dom.ownerDocument.activeElement)) this.view.focus();
    this.pick(true);
  }

  /** A flowchart just made: the words of its first step are typed. */
  typeFirst(): void {
    const first = this.flow?.flow?.steps[0];
    if (!first) return;
    this.flow!.choose({ step: first.id });
    this.flow!.type();
  }

  /** Is there a drawing (not only the code)? */
  get isDrawn(): boolean { return this.diagram && !this.dom.classList.contains('fn-plain'); }

  /** The code changed by clicking: only the characters that differ, as one undo step or ([join]) with the one before. */
  private write(code: string, { join, still }: { join?: boolean; still?: boolean }): void {
    const pos = this.getPos(), was = this.node.textContent;
    if (pos === undefined || code === was) return;
    let from = 0, end = 0;
    const most = Math.min(code.length, was.length);
    while (from < most && code[from] === was[from]) from++;
    while (end < most - from && code[code.length - 1 - end] === was[was.length - 1 - end]) end++;
    const { view } = this, at = pos + 1 + from, to = pos + 1 + was.length - end, text = code.slice(from, code.length - end);
    if (!join) view.dispatch(closeHistory(view.state.tr));
    const tr: Transaction = text === '' ? view.state.tr.delete(at, to) : view.state.tr.insertText(text, at, to);
    // (To the history, an appended transaction is part of the undo step it was appended to.)
    if (join) tr.setMeta('appendedTransaction', tr);
    if (still) markResize(tr);
    view.dispatch(tr);
  }

  /** The caret goes after the diagram, so that its code is closed. */
  caretAfter(): void {
    const pos = this.getPos();
    if (pos !== undefined) this.view.dispatch(caretAfter(this.view.state, pos + this.node.nodeSize));
  }

  /** Draws the diagram of the code as it is now. A mistake keeps the last drawing (shown while the code is open). */
  private draw(): void {
    const code = this.node.textContent, drawing = this.drawing!;
    if (code === this.code && code !== '') return;
    this.code = code;
    const d = drawDiagram(code);
    const svg = 'svg' in d ? svgDom(d.svg, drawing.ownerDocument) : null;
    // (Only the drawing goes: the marks over a flowchart, and the box its words are typed in, stay.)
    if (svg && drawing.firstElementChild) drawing.firstElementChild.replaceWith(svg);
    else if (svg) drawing.appendChild(svg);
    this.dom.classList.toggle('fn-plain', !svg);
    this.why!.textContent = 'svg' in d ? '' : d.message ?? '';
    this.flow?.redrawn();
  }

  /** The buttons over the diagram, shown until the next press elsewhere. */
  private pick(on: boolean): void {
    this.openList(null);
    const doc = this.dom.ownerDocument;
    this.dom.classList.toggle('fn-picked', on);
    if (on) this.show();
    const away = (e: Event): void => { if (!this.dom.contains(e.target as globalThis.Node)) this.pick(false); };
    this.unpick?.();
    this.unpick = null;
    if (!on) { this.flow?.leave(); return; }
    doc.addEventListener('pointerdown', away, true);
    this.unpick = () => doc.removeEventListener('pointerdown', away, true);
  }

  /** The buttons of what is selected now. */
  private show(): void {
    const s = this.flow?.selected, of: Of = !s ? 'all' : 'step' in s ? 'step' : 'line';
    const canTurn = !!this.flow?.flow;
    for (const b of this.buttons) b.el.hidden = !b.of.includes(of) || (b.el === this.turner && !canTurn);
    if (this.turner && canTurn) this.turner.textContent = this.flow!.down ? 'Left to right' : 'Top to bottom';
    this.joiner?.setAttribute('aria-pressed', String(!!this.flow?.connecting));
    const now = this.flow?.step?.shape;
    for (const [shape] of SHAPES) this.tools!.querySelector(`[data-diagram="shape-${shape}"]`)?.setAttribute('aria-pressed', String(shape === now));
    this.place();
  }

  private unpick: (() => void) | null = null;

  /**
   * The buttons go above the diagram, as over a picture: from its left edge, or from its right one where the pane ends.
   * Where neither is in sight (the top of a note page, under the bar at the top of the space) they go under it, as a
   * picture's do, and only then on it.
   */
  private place(): void {
    const tools = this.tools!;
    const ends = [...tools.children].filter((c) => c.tagName === 'BUTTON' && !(c as HTMLElement).hidden);
    tools.style.top = tools.style.left = '';
    for (const where of ['fn-left', 'fn-right', 'fn-under', 'fn-inside']) {
      tools.className = `fn-diagram-tools ${where}`;
      if (this.seen(ends[0]) && this.seen(ends[ends.length - 1])) return;
    }
    // A flowchart taller than the view: right over the step or line, or under it.
    const at = this.flow?.rect(), dom = this.dom.getBoundingClientRect(), zoom = dom.width / this.dom.offsetWidth || 1;
    if (!at) return;
    tools.className = 'fn-diagram-tools fn-near';
    tools.style.left = `${(at.left - dom.left) / zoom}px`;
    for (const y of [(at.top - dom.top) / zoom - tools.offsetHeight - 8, (at.bottom - dom.top) / zoom + 16]) {
      tools.style.top = `${y}px`;
      if (this.seen(ends[0])) return;
    }
  }

  /** Opens [list] (⋯ or Shape) and closes the other; null: closes both. */
  private openList(list: HTMLElement | null): void {
    for (const l of this.lists) {
      const open = l.list === list;
      l.list.hidden = !open;
      l.button.setAttribute('aria-expanded', String(open));
      if (!open) continue;
      l.list.style.left = `${l.button.offsetLeft}px`;
      // Under the buttons; over them where that is out of sight (the foot of a note page, the bar above a keyboard).
      l.list.classList.remove('fn-up');
      const last = [...l.list.children].filter((c) => !(c as HTMLElement).hidden).pop();
      if (last && !this.seen(last)) l.list.classList.add('fn-up');
    }
  }

  /** Is the whole height of button [b] of the diagram's own to press? (Half under the top of a page is not.) */
  private seen(b: Element): boolean {
    const r = b.getBoundingClientRect(), doc = b.ownerDocument;
    return [r.top + 2, r.bottom - 2].every((y) => this.tools!.contains(doc.elementFromPoint(r.x + r.width / 2, y)));
  }

  /** The diagram as a picture on the clipboard, with the colours it has here. */
  private copyPicture(): void {
    const svg = this.drawing!.querySelector('svg');
    const failed = (): void => this.host.notice?.('Could not copy the picture');
    if (!svg || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) { failed(); return; }
    // Asked for at once (a browser allows it only while the press is fresh); the item waits for the picture.
    const png = diagramPng(svg).then((blob) => { if (!blob) throw new Error('no picture'); return blob; });
    png.catch(() => undefined); // told below, by the write that waits for it
    navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => this.host.notice?.('Copied'), failed);
  }

  private copyCode(): void {
    const failed = (): void => this.host.notice?.('Could not copy the code');
    if (!navigator.clipboard?.writeText) { failed(); return; }
    navigator.clipboard.writeText(this.node.textContent).then(() => this.host.notice?.('Copied'), failed);
  }

  private remove(): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(this.view.state.tr.delete(pos, pos + this.node.nodeSize));
    this.view.focus();
  }

  private openCode(): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(this.view.state.tr.setSelection(TextSelection.create(this.view.state.doc, pos + this.node.nodeSize - 1)).scrollIntoView());
    this.view.focus();
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type || isDiagram(node) !== this.diagram) return false;
    this.node = node;
    if (this.diagram) this.draw();
    return true;
  }

  stopEvent(e: Event): boolean {
    const t = e.target as globalThis.Node;
    return !!this.drawing && (this.drawing.contains(t) || this.tools!.contains(t));
  }

  ignoreMutation(m: ViewMutationRecord): boolean {
    return this.diagram && m.type !== 'selection' && !this.contentDOM.contains(m.target);
  }

  destroy(): void {
    this.flow?.destroy();
    this.unpick?.();
    this.host.flow?.keys(this, false);
    for (const f of this.off) f();
  }
}
