// A connector's element (docs/design/connectors.md, C2): the curve, its arrows, and its words in the gap they make in it.
// It lies over the boundaries and the lines of the tree and under every Node. How it runs is src/connectorpath.ts; when it
// is drawn, kept or taken off is space/render.ts.

import { LINE, type Way, wordsArea } from '../connectorpath';
import type { Pt } from '../treeframes';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A connector that was given no colour. */
const GREY = 'var(--forma-text-muted, #6b7280)';

/** The blue of what is selected, as round a Node. */
export const SELECTED = '#2ebdff';

/** What a connector is drawn from. */
export interface ConnectorLook {
  key: string;
  way: Way;
  /** Its words as drawn, and how wide they are; '' for none (also when they would be too small to read). */
  words: string;
  wide: number;
  arrows: readonly [boolean, boolean];
  dashed: boolean;
  colour: string | null;
  /** One of its ends is being dragged: another is drawn to where the hand is. */
  faded: boolean;
  /** It is the selected one: a light band along it. */
  selected: boolean;
}

/** What is being done to a connector: it is selected, its words are being typed (over it, so they are not drawn), or one of its ends is in the hand. */
export type ConnectorMark = 'selected' | 'typed' | 'lifted' | null;

/** Everything [drawConnector] draws [l] from, as one string: the same string, the same element. */
export const connectorKey = (l: ConnectorLook): string => JSON.stringify([l.way, l.words, l.wide, l.arrows, l.dashed, l.colour, l.faded, l.selected]);

/** (A little up: a half stays the same half when the line was moved there instead of worked out there.) */
const n = (v: number): number => Math.round(v * 10 + 1e-5) / 10;
const at = (p: Pt): string => `${n(p.x)},${n(p.y)}`;

/** An open arrow with its point at [tip], coming from [from]. */
function arrow(tip: Pt, from: Pt): string {
  const long = Math.hypot(tip.x - from.x, tip.y - from.y) || 1, x = (tip.x - from.x) / long, y = (tip.y - from.y) / long;
  const back = LINE.arrow, side = LINE.arrow * 0.5;
  return `M${at({ x: tip.x - x * back - y * side, y: tip.y - y * back + x * side })} L${at(tip)} L${at({ x: tip.x - x * back + y * side, y: tip.y - y * back - x * side })}`;
}

/** The group of a connector: `data-connector` is its key. It takes no pointer. */
export function drawConnector(page: Pick<Document, 'createElementNS'>, l: ConnectorLook): SVGGElement {
  const g = page.createElementNS(SVG_NS, 'g'), { a, c1, c2, b } = l.way, colour = l.colour ?? GREY;
  g.dataset.connector = l.key;
  g.setAttribute('pointer-events', 'none');
  if (l.faded) g.style.opacity = '0.3';
  const add = <T extends SVGElement>(el: T, attrs: Record<string, string | number>): T => {
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, `${v}`);
    g.appendChild(el);
    return el;
  };
  const stroke = { fill: 'none', stroke: colour, 'stroke-width': LINE.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const d = `M${at(a)} C${at(c1)} ${at(c2)} ${at(b)}`;
  if (l.selected) add(page.createElementNS(SVG_NS, 'path'), { d, fill: 'none', stroke: SELECTED, 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-opacity': 0.35 });
  add(page.createElementNS(SVG_NS, 'path'), { d, ...stroke, ...(l.dashed ? { 'stroke-dasharray': '3 6' } : {}) });
  const heads = [l.arrows[0] ? arrow(a, c1) : '', l.arrows[1] ? arrow(b, c2) : ''].filter((d) => d !== '').join(' ');
  if (heads !== '') add(page.createElementNS(SVG_NS, 'path'), { d: heads, ...stroke });
  if (l.words === '') return g;
  const r = wordsArea(l.way.words, l.wide);
  add(page.createElementNS(SVG_NS, 'rect'), { x: n(r.x), y: n(r.y), width: n(r.w), height: r.h, rx: 4, fill: 'var(--forma-background-primary, #fff)' });
  add(page.createElementNS(SVG_NS, 'text'), {
    x: n(l.way.words.x), y: n(l.way.words.y), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': LINE.size, 'font-weight': 600, 'font-family': 'sans-serif', fill: colour,
  }).textContent = l.words;
  return g;
}
