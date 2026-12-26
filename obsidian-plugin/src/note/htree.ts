// A small tree of HTML as plain data: what a note (html.ts) and an attachment in it (attach/markup.ts) are made of. It
// can be tested without a browser (htmlOf) and is turned into DOM nodes (toDom) without innerHTML: text typed in a note
// is always text, never markup.

/** An element: tag, attributes, children; or a piece of text. */
/** [svg]: a drawing's own SVG text, after the kids (a diagram, diagram.ts: from the app's drawer, never typed text). */
export type HNode = { tag: string; attrs?: Record<string, string>; kids: HNode[]; svg?: string } | string;

export const el = (tag: string, kids: HNode[], attrs?: Record<string, string>): HNode => (attrs ? { tag, attrs, kids } : { tag, kids });

/** How far each list or indent level moves right, in px. */
export const DEPTH_PX = 20;

export const pad = (depth: number): Record<string, string> | undefined => (depth > 0 ? { style: `padding-left:${depth * DEPTH_PX}px` } : undefined);

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ESC[c]);
const VOID = new Set(['br', 'img', 'col']);

/** The tree as an HTML string (for tests and debugging; the canvas uses toDom). */
export function htmlOf(n: HNode): string {
  if (typeof n === 'string') return esc(n);
  const attrs = Object.entries(n.attrs ?? {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  return VOID.has(n.tag) ? `<${n.tag}${attrs}>` : `<${n.tag}${attrs}>${n.kids.map(htmlOf).join('')}${n.svg ?? ''}</${n.tag}>`;
}

/** The words the tree shows. */
export function textOf(n: HNode): string {
  return typeof n === 'string' ? n : n.kids.map(textOf).join(n.tag === 'tr' || n.tag === 'div' ? ' ' : '');
}

/** The tree as DOM nodes of document [doc]. Text goes in as text nodes, so nothing typed becomes markup. */
export function toDom(n: HNode, doc: Document): Node {
  if (typeof n === 'string') return doc.createTextNode(n);
  const e = doc.createElement(n.tag);
  for (const [k, v] of Object.entries(n.attrs ?? {})) e.setAttribute(k, v);
  for (const k of n.kids) e.appendChild(toDom(k, doc));
  if (n.svg !== undefined) {
    const svg = svgDom(n.svg, doc);
    if (svg) e.appendChild(svg);
  }
  return e;
}

/** [text] as an SVG element of document [doc]; null when it is not one. Read as XML, so nothing in it runs. */
export function svgDom(text: string, doc: Document): Element | null {
  const Parser = doc.defaultView!.DOMParser;
  const root = new Parser().parseFromString(text, 'image/svg+xml').documentElement;
  return root.localName === 'svg' ? doc.importNode(root, true) : null;
}
