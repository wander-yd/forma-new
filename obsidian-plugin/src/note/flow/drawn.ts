// Where a flowchart's steps and lines are in its drawing (docs/design/flowchart.md, M4). The drawer (Pele) writes each
// one's name in the SVG as data-id; its documentation does not promise that, so it is read here and nowhere else, and
// where it is not as expected there is no answer: such a diagram is looked at, not clicked in. Needs the page.

/** A rectangle in the drawing's own px. */
export interface Area { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

export interface DrawnLine {
  /** How it runs (an SVG path). */
  d: string;
  /** Points along it, close together. */
  points: Point[];
  /** Where its words are, null with none. */
  words: Area | null;
}

export interface Drawn {
  w: number;
  h: number;
  steps: Map<string, Area>;
  lines: Map<string, DrawnLine>;
}

/** How far from a line a press still takes it, in px of the drawing. */
const LINE_SLACK = 7;

/** The drawing's size: its viewBox (it starts at 0, 0). */
export function sizeOf(svg: Element): { w: number; h: number } | null {
  const [x, y, w, h] = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  return x === 0 && y === 0 && w > 0 && h > 0 ? { w, h } : null;
}

/** Reads the drawing [svg], which is on the page, for the steps and lines named; null when one of them is not found in it. */
export function readDrawn(svg: Element, steps: readonly string[], lines: readonly string[]): Drawn | null {
  const size = sizeOf(svg), out = svg.getBoundingClientRect();
  if (!size || out.width === 0) return null;
  const k = size.w / out.width;
  const area = (el: Element): Area => {
    const r = el.getBoundingClientRect();
    return { x: (r.left - out.left) * k, y: (r.top - out.top) * k, w: r.width * k, h: r.height * k };
  };
  const named = (group: string): Map<string, Element> => new Map([...svg.querySelectorAll(`.${group} [data-id]`)].map((e) => [e.getAttribute('data-id')!, e]));
  const boxes = named('pele-nodes'), paths = named('pele-edges'), words = named('pele-edge-labels');
  const drawn: Drawn = { ...size, steps: new Map(), lines: new Map() };
  for (const id of steps) {
    const el = boxes.get(id);
    if (!el) return null;
    drawn.steps.set(id, area(el));
  }
  for (const id of lines) {
    const path = paths.get(id)?.querySelector('path') as SVGPathElement | null | undefined;
    const d = path?.getAttribute('d');
    if (!path || !d) return null;
    const length = path.getTotalLength(), n = Math.max(1, Math.ceil(length / 6));
    const points = Array.from({ length: n + 1 }, (_, i) => { const p = path.getPointAtLength((length * i) / n); return { x: p.x, y: p.y }; });
    const label = words.get(id);
    drawn.lines.set(id, { d, points, words: label ? area(label) : null });
  }
  return drawn;
}

const inside = (a: Area, p: Point): boolean => p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h;

/** What a press at [p] is on: a step, else a line (its words, or within [slack] of where it runs), else nothing. */
export function drawnAt(drawn: Drawn, p: Point, slack = 0): { step: string } | { line: string } | null {
  for (const [step, a] of drawn.steps) if (inside(a, p)) return { step };
  for (const [line, l] of drawn.lines) if (l.words && inside(l.words, p)) return { line };
  let best: string | null = null, near = Math.max(LINE_SLACK, slack);
  for (const [line, l] of drawn.lines) for (const q of l.points) {
    const far = Math.hypot(q.x - p.x, q.y - p.y);
    if (far <= near) { near = far; best = line; }
  }
  return best === null ? null : { line: best };
}

/** Where the words of line [l] are, or would be: at its middle. */
export function wordsAt(l: DrawnLine): Area {
  if (l.words) return l.words;
  const m = l.points[Math.floor(l.points.length / 2)];
  return { x: m.x, y: m.y, w: 0, h: 0 };
}
