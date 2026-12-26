// A code block in the note editor. A ```mermaid block (diagram.ts) is its diagram: the code shows under it while the
// caret is in it, or when it cannot be drawn. A press on the diagram shows buttons over it: Code, Full screen where
// the host can show one, Copy (as a picture), and under ⋯ Copy code and Delete (docs/design/flowchart.md). Any other
// code block is as it always was.

import { Node } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';
import { drawDiagram, isDiagramLang, onDiagrams } from '../diagram';
import { svgDom } from '../htree';
import { COPY, DELETE, MORE_HEAD } from '../../menuitems';
import { diagramPng } from '../../ui/diagrampng';
import { nodes } from './schema';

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
  /** Shows the drawing full screen. Not given: no Full screen button. */
  showDiagram?(svg: Element): void;
  /** A short message: what was copied, or that it could not be. */
  notice?(message: string): void;
}

export class CodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private readonly diagram: boolean;
  private drawing: HTMLElement | null = null;
  private why: HTMLElement | null = null;
  private tools: HTMLElement | null = null;
  /** The list under ⋯, and its button. */
  private more: HTMLElement | null = null;
  private dots: HTMLElement | null = null;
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
    const tools = this.tools = part('fn-diagram-tools');
    const button = (id: string, label: string, run: () => void, into: HTMLElement = tools): HTMLButtonElement => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.dataset.diagram = id;
      b.textContent = label;
      b.addEventListener('click', (e) => { e.preventDefault(); this.pick(false); run(); });
      into.appendChild(b);
      return b;
    };
    button('code', 'Code', () => this.openCode());
    if (host.showDiagram) button('full', 'Full screen', () => { const svg = this.drawing!.querySelector('svg'); if (svg) host.showDiagram!(svg); });
    button('copy', COPY.title, () => this.copyPicture());
    const dots = this.dots = doc.createElement('button');
    dots.type = 'button';
    dots.dataset.diagram = 'more';
    dots.textContent = '⋯';
    dots.title = MORE_HEAD.title;
    dots.setAttribute('aria-label', MORE_HEAD.title);
    dots.setAttribute('aria-haspopup', 'true');
    dots.addEventListener('click', (e) => { e.preventDefault(); this.openMore(!!this.more!.hidden); });
    tools.appendChild(dots);
    const more = this.more = tools.appendChild(part('fn-diagram-more'));
    button('copy-code', 'Copy code', () => this.copyCode(), more);
    button('delete', DELETE.title, () => this.remove(), more);
    this.openMore(false);
    // A press on the diagram or a button leaves the caret and the focus where they are.
    for (const el of [this.drawing, tools]) el.addEventListener('mousedown', (e) => e.preventDefault());
    this.drawing.addEventListener('click', () => this.pick(true));
    this.dom.append(this.drawing, tools, pre, this.why);
    this.off.push(onDiagrams(() => { this.code = ''; this.draw(); this.host.resized?.(); }));
    this.draw();
  }

  /** Draws the diagram of the code as it is now. A mistake keeps the last drawing (shown while the code is open). */
  private draw(): void {
    const code = this.node.textContent, drawing = this.drawing!;
    if (code === this.code && code !== '') return;
    this.code = code;
    const d = drawDiagram(code);
    const svg = 'svg' in d ? svgDom(d.svg, drawing.ownerDocument) : null;
    if (svg) drawing.replaceChildren(svg);
    this.dom.classList.toggle('fn-plain', !svg);
    this.why!.textContent = 'svg' in d ? '' : d.message ?? '';
  }

  /** The buttons over the diagram, shown until the next press elsewhere. */
  private pick(on: boolean): void {
    this.openMore(false);
    const doc = this.dom.ownerDocument;
    this.dom.classList.toggle('fn-picked', on);
    if (on) this.place();
    const away = (e: Event): void => { if (!this.dom.contains(e.target as globalThis.Node)) this.pick(false); };
    this.unpick?.();
    this.unpick = null;
    if (!on) return;
    doc.addEventListener('pointerdown', away, true);
    this.unpick = () => doc.removeEventListener('pointerdown', away, true);
  }

  private unpick: (() => void) | null = null;

  /**
   * The buttons go above the diagram, as over a picture: from its left edge, or from its right one where the pane ends.
   * Where neither is in sight (the top of a note page, under the bar at the top of the space) they go under it, as a
   * picture's do, and only then on it.
   */
  private place(): void {
    const tools = this.tools!;
    const ends = [...tools.children].filter((c) => c.tagName === 'BUTTON');
    for (const where of ['fn-left', 'fn-right', 'fn-under', 'fn-inside']) {
      tools.className = `fn-diagram-tools ${where}`;
      if (this.seen(ends[0]) && this.seen(ends[ends.length - 1])) return;
    }
  }

  private openMore(open: boolean): void {
    if (!this.more) return;
    this.more.hidden = !open;
    this.dots!.setAttribute('aria-expanded', String(open));
    // Under the buttons; over them where that is out of sight (the foot of a note page, the bar above a keyboard).
    this.more.classList.remove('fn-up');
    if (open && !this.seen(this.more.lastElementChild!)) this.more.classList.add('fn-up');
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
    this.pick(false);
    for (const f of this.off) f();
  }
}
