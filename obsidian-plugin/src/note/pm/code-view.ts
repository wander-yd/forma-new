// A code block in the note editor. A ```mermaid block (diagram.ts) is its diagram: the code shows under it while the
// caret is in it, or when it cannot be drawn. A press on the diagram shows buttons over it: Code, and Full screen where
// the host can show one (docs/design/flowchart.md). Any other code block is as it always was.

import { Node } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';
import { drawDiagram, isDiagramLang, onDiagrams } from '../diagram';
import { svgDom } from '../htree';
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
}

export class CodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private readonly diagram: boolean;
  private drawing: HTMLElement | null = null;
  private why: HTMLElement | null = null;
  private tools: HTMLElement | null = null;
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
    const button = (id: string, label: string, run: () => void): void => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.dataset.diagram = id;
      b.textContent = label;
      b.addEventListener('click', (e) => { e.preventDefault(); this.pick(false); run(); });
      tools.appendChild(b);
    };
    button('code', 'Code', () => this.openCode());
    if (host.showDiagram) button('full', 'Full screen', () => { const svg = this.drawing!.querySelector('svg'); if (svg) host.showDiagram!(svg); });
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
    const doc = this.dom.ownerDocument;
    this.dom.classList.toggle('fn-picked', on);
    const away = (e: Event): void => { if (!this.dom.contains(e.target as globalThis.Node)) this.pick(false); };
    this.unpick?.();
    this.unpick = null;
    if (!on) return;
    doc.addEventListener('pointerdown', away, true);
    this.unpick = () => doc.removeEventListener('pointerdown', away, true);
  }

  private unpick: (() => void) | null = null;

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
