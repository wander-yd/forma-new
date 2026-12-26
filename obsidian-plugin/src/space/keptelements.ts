// The elements of the map that stay on the page (I2, docs/design/incremental-redraw.md section 5.2): each is noted with what
// it was drawn from, as one string, and while a draw would draw it from the same things again it is kept; else it is built
// new. How a Node looks is space/drawbox.ts, a boundary space/framedraw.ts, a connector space/connectordraw.ts; the lines
// between Nodes are made here. Which elements are wanted, and their order, is space/render.ts.

import type { Box } from '../layout';
import { FOLD_DISTANCE } from '../fold';
import { curveOf } from './far';
import { type FrameLook, drawFrame, frameKey } from './framedraw';
import { type ConnectorLook, connectorKey, drawConnector } from './connectordraw';
import type { RenderSurface } from './rendersurface';
import { type BoxDrawing, type DrawContext, SVG_NS, at0 } from './drawbox';

/** The opacity of the Nodes being dragged and their branches (Xmind: the originals fade to 30 %). */
const FADED = '0.3';

export class KeptElements {
  /** What each element on the page was drawn from ([BoxDrawing.keyOf], [line]): it is kept while that is the same (I2). */
  private keys = new WeakMap<Element, string>();
  /** What a space object's group was built with, and each element's first child (intact). */
  private held = new WeakMap<Element, [Element, ChildNode | null][]>();

  constructor(private readonly s: Pick<RenderSurface, 'objects' | 'page'>, private readonly boxes: BoxDrawing) {}

  /** Nothing on the page is kept by the next draw: every element is built again. */
  forget(): void {
    this.keys = new WeakMap();
  }

  /** What [el] was drawn from; undefined when it was not noted. */
  keyOf(el: Element): string | undefined { return this.keys.get(el); }

  /** The element of a boundary: [old] when it was drawn from the same things, else a new one. */
  frame(look: FrameLook, old: SVGGElement | undefined): SVGGElement {
    const key = frameKey(look);
    if (old && this.keys.get(old) === key) return old;
    const g = drawFrame(this.s.page, look);
    this.keys.set(g, key);
    return g;
  }

  /** The element of a connector: [old] when it was drawn from the same things, else a new one. */
  connector(look: ConnectorLook, old: SVGGElement | undefined): SVGGElement {
    const key = connectorKey(look);
    if (old && this.keys.get(old) === key) return old;
    const g = drawConnector(this.s.page, look);
    this.keys.set(g, key);
    return g;
  }

  /**
   * The line to [b]: [old], the one on the page, when it was drawn the same way (its colour and width, faded or not),
   * given its shape now; else a new one.
   */
  line(b: Box, p: Box, colour: string, faded: boolean, old: SVGPathElement | undefined): SVGPathElement {
    const shape = lineShape(b, p), look = `|${colour}|${lineWidth(b)}|${faded}`, key = shape + look;
    const was = old ? this.keys.get(old) : undefined;
    if (old && was !== undefined && was.endsWith(look)) {
      // The same look, maybe somewhere else (a Node above was added): the element only takes its new shape (I3).
      if (was !== key) { old.setAttribute('d', shape); this.keys.set(old, key); }
      return old;
    }
    const path = this.freshLine(b, p, colour);
    if (faded) fade(path, b.id);
    this.keys.set(path, key);
    return path;
  }

  /** Box [b]'s group: [old], the one on the page, when it was drawn from the same things ([BoxDrawing.keyOf]); else a new one. */
  group(b: Box, c: DrawContext, faded: boolean, old: SVGGElement | undefined): SVGGElement {
    if (old) {
      const key = this.boxes.keyOf(b, c, faded);
      if (key !== null && this.keys.get(old) === key && this.intact(old)) {
        // A plain Node's key leaves out where it is (I3): one that only moved is moved, not built again.
        if (this.boxes.movable(b)) {
          const at = at0(b);
          if (old.getAttribute('transform') !== at) old.setAttribute('transform', at);
        }
        return old;
      }
    }
    return this.built(b, c, faded);
  }

  /** Box [b]'s group built new, with what it was drawn from noted for the next draw. */
  built(b: Box, c: DrawContext, faded: boolean): SVGGElement {
    const g = this.boxes.box(b, c);
    if (faded) fade(g, b.id);
    // Asked after the build: what a space object or a note built for it is part of what it says.
    const key = this.boxes.keyOf(b, c, faded);
    if (key !== null) this.keys.set(g, key);
    // A space object, a table title or a formatted title gives the group an element it keeps and moves into its next group (a note's frame,
    // a board's body): what the group held is noted, so the group is kept only while it still holds it (intact).
    if (key !== null && (b.panel || b.tableTitle || b.rich || this.s.objects.draws(b))) this.held.set(g, Array.from(g.children, (e) => [e, e.firstChild]));
    return g;
  }

  /** The line from parent [p] to its child [b]. */
  freshLine(b: Box, p: Box, colour: string): SVGPathElement {
    const path = this.s.page.createElementNS(SVG_NS, 'path');
    path.dataset.id = b.id;
    path.setAttribute('d', lineShape(b, p));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', colour);
    path.setAttribute('stroke-width', lineWidth(b));
    return path;
  }

  /**
   * Does group [g] still hold what it was built with (built)? A draw that stopped half way (it threw) may have moved a
   * note's frame or a board's body into a group that never reached the page: the group on the page has the same key
   * but is empty, and is built again rather than kept (review of I2, finding 1). A frame that was empty when built (a
   * note not yet near the screen) may have been filled since.
   */
  private intact(g: Element): boolean {
    const held = this.held.get(g);
    return !held || held.every(([e, first]) => e.parentNode === g && (first === null || e.firstChild === first));
  }
}

/**
 * Element [el] of Node [id] drawn faded, with what in it is marked as that Node's too (its link count), as the drag
 * used to fade every element marked with the Node's id.
 */
export function fade(el: SVGElement, id: string): void {
  el.style.opacity = FADED;
  el.querySelectorAll?.<SVGElement>(`[data-id="${id}"]`).forEach((n) => { n.style.opacity = FADED; });
}

/**
 * The shape of the line from parent [p] to its child [b]: from the parent's edge facing the child to the child's inner
 * edge. Xmind: below the root, lines run straight from the edge to the folding point (where the fold button sits) and
 * split there (the canvas paints the same, far.ts).
 */
function lineShape(b: Box, p: Box): string {
  const { x1, y1, fx, mid, x2, y2 } = curveOf(b, p, FOLD_DISTANCE);
  return `M${x1},${y1} H${fx} C${mid},${y1} ${mid},${y2} ${x2},${y2}`;
}

/** How thick the line to [b] is: the lines to the main branches are thicker. */
function lineWidth(b: Box): string {
  return b.depth === 1 ? '2.5' : '1.5';
}
