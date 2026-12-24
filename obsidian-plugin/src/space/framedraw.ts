// A boundary's element (docs/design/boundary-summary.md, B2): its line, a light tint, its name, and round handles while
// it is selected. It is drawn under everything else of the map. Where it goes is src/treeframes.ts; when it is drawn,
// kept or taken off is space/render.ts.

import { FRAME, type FrameHandle, type TreeFrame, nameArea } from '../treeframes';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** What a boundary is drawn from. */
export interface FrameLook {
  frame: TreeFrame;
  colour: string;
  /** Its ends to pull; shown while it is selected (else null). */
  handles: readonly FrameHandle[] | null;
  /** Its Nodes are being dragged. */
  faded: boolean;
  /** Its name is being typed: the text box is over it. */
  typed: boolean;
  /** A finger: larger handles. */
  mobile: boolean;
}

/** Everything [drawFrame] draws [l] from, as one string: the same string, the same element. */
export function frameKey(l: FrameLook): string {
  const f = l.frame;
  return JSON.stringify([l.colour, l.faded, l.typed, l.mobile, f.words, f.pieces.map((p) => [p.x, p.y, p.w, p.h, p.named]), l.handles?.map((h) => [h.x, h.y]) ?? null]);
}

/** The group of a boundary: `data-frame` is its key. The map hears the pointer (space/gestures.ts), never this. */
export function drawFrame(page: Pick<Document, 'createElementNS'>, l: FrameLook): SVGGElement {
  const f = l.frame, selected = l.handles !== null;
  const g = page.createElementNS(SVG_NS, 'g');
  g.dataset.frame = f.key;
  g.setAttribute('pointer-events', 'none');
  if (l.faded) g.style.opacity = '0.3';
  for (const p of f.pieces) {
    const r = page.createElementNS(SVG_NS, 'rect');
    for (const [k, v] of Object.entries({ x: p.x, y: p.y, width: p.w, height: p.h, rx: FRAME.radius })) r.setAttribute(k, `${v}`);
    r.setAttribute('fill', l.colour);
    r.setAttribute('fill-opacity', '0.07');
    r.setAttribute('stroke', l.colour);
    r.setAttribute('stroke-width', `${selected ? 2.5 : FRAME.stroke}`);
    g.appendChild(r);
    if (!p.named || l.typed || f.words === '') continue;
    const at = nameArea(f, p), t = page.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', `${at.x}`);
    t.setAttribute('y', `${at.y + at.h / 2}`);
    t.setAttribute('dominant-baseline', 'central');
    t.setAttribute('font-size', `${FRAME.size}`);
    t.setAttribute('font-weight', '600');
    t.setAttribute('font-family', 'sans-serif');
    t.setAttribute('fill', l.colour);
    t.textContent = f.words;
    g.appendChild(t);
  }
  for (const h of l.handles ?? []) {
    const c = page.createElementNS(SVG_NS, 'circle');
    for (const [k, v] of Object.entries({ cx: h.x, cy: h.y, r: l.mobile ? 8 : 5 })) c.setAttribute(k, `${v}`);
    c.setAttribute('fill', 'var(--forma-background-primary, #fff)');
    c.setAttribute('stroke', l.colour);
    c.setAttribute('stroke-width', '2');
    c.dataset.end = h.end;
    g.appendChild(c);
  }
  return g;
}
