// A boundary's element (docs/design/boundary-summary.md, B2): its line, a light tint, its name, and round handles while
// it is selected; and the bracket of a summary (B3), with the same handles while the summary's Node is selected; and a free frame (B4), grey, with a handle at each corner. It is drawn under everything else of the map. Where it goes is src/treeframes.ts; when it is drawn,
// kept or taken off is space/render.ts.

import { FRAME, type FrameHandle, type FramePiece, SUM, type TreeFrame, nameArea } from '../treeframes';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A free frame has no branch to take a colour from. */
export const FREE_COLOUR = 'var(--forma-text-muted, #888)';

/** What a boundary is drawn from. */
export interface FrameLook {
  frame: TreeFrame;
  colour: string;
  /** It is selected, alone or with others. */
  selected: boolean;
  /** Its ends (a free frame: its corners) to pull; shown while it is selected alone (else null). */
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
  return JSON.stringify([l.colour, l.selected, l.faded, l.typed, l.mobile, f.words, f.pieces.map((p) => [p.x, p.y, p.w, p.h, p.named, p.bracket]), l.handles?.map((h) => [h.x, h.y]) ?? null]);
}

/** The bracket of a summary: a line down its Nodes with its point halfway, and on to the summary's Node. */
function bracketPath(p: FramePiece): string {
  const { x, to, y } = p.bracket!, mid = x + (p.side * SUM.w) / 2, tip = x + p.side * SUM.w, end = p.y + p.h;
  const r = Math.min(SUM.w / 2, p.h / 4), c = p.side * r;
  return `M${mid - c},${p.y} Q${mid},${p.y} ${mid},${p.y + r} V${y - r} Q${mid},${y} ${mid + c},${y} Q${mid},${y} ${mid},${y + r} V${end - r} Q${mid},${end} ${mid - c},${end} M${mid + c},${y} H${to ?? tip}`;
}

/** The group of a boundary: `data-frame` is its key. The map hears the pointer (space/gestures.ts), never this. */
export function drawFrame(page: Pick<Document, 'createElementNS'>, l: FrameLook): SVGGElement {
  const f = l.frame, selected = l.selected;
  const g = page.createElementNS(SVG_NS, 'g');
  g.dataset.frame = f.key;
  g.setAttribute('pointer-events', 'none');
  if (l.faded) g.style.opacity = '0.3';
  for (const p of f.pieces) {
    if (p.bracket) {
      const b = page.createElementNS(SVG_NS, 'path');
      for (const [k, v] of Object.entries({ d: bracketPath(p), fill: 'none', stroke: l.colour, 'stroke-width': selected ? 2.5 : 2, 'stroke-linecap': 'round' })) b.setAttribute(k, `${v}`);
      g.appendChild(b);
      continue;
    }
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
    c.dataset.end = h.corner ?? h.end;
    g.appendChild(c);
  }
  return g;
}
