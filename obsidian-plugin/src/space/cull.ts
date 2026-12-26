// Which boxes and lines of the map to draw (speed plan V3a, docs/design/draw-visible.md). Only calculates: boxes in,
// ids out. No page. Drawing does not use it yet (V3b does).
//
// The layout still holds the whole map (`boxes`); this only says which of them get an element. A box is drawn when it
// meets the range (the screen plus half a screen on each side, like the notes) or is on the always-draw list. A line is
// drawn when the outline of the whole line from its parent to it meets the range, so a line that passes over the screen
// with both ends off screen is drawn too.

export interface CullRect { x: number; y: number; w: number; h: number }

/** What the calculation needs of a laid out box (a subset of Box in src/layout.ts). */
export interface CullBox {
  id: string;
  parentId: string | null;
  x: number; y: number; w: number; h: number;
  depth: number;
  /** 1: to the right of its parent, -1: to the left. */
  side: number;
}

/** Half a screen on each side, the same number the notes use (mapview/noterender.ts CULL_MARGIN). */
export const CULL_MARGIN = 0.5;
/** The outline of a line is made this much wider on every side: the stroke has a width, and a flat line has none. */
export const STROKE_PAD = 2;
/** Things further than this from the screen (in screens) are taken away again, when nothing is held down. */
export const KEEP_MARGIN = 1;
/** The screen may come this close (in screens) to the edge of what was drawn before more is drawn. */
export const REFILL_MARGIN = 0.25;

/** The range to draw for a [view] (content units): the view with [margin] screens added on every side. */
export function drawRange(view: CullRect, margin = CULL_MARGIN): CullRect {
  const mx = view.w * margin, my = view.h * margin;
  return { x: view.x - mx, y: view.y - my, w: view.w + 2 * mx, h: view.h + 2 * my };
}

/** True when the rectangles overlap (touching edges do not count). */
export function meets(a: CullRect, b: CullRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * The outline of the line from [parent] to [b], like render.ts draws it: from the parent's edge facing the child, along
 * to the folding point, then a curve to the child's inner edge. The curve stays inside this rectangle (plus
 * [STROKE_PAD]). [foldDistance]: how far the folding point is from the parent's edge, below the central Node; pass
 * FOLD_DISTANCE of render.ts (required, so a caller cannot forget it).
 */
export function lineBounds(b: CullBox, parent: CullBox, foldDistance: number): CullRect {
  const x1 = b.side > 0 ? parent.x + parent.w : parent.x, y1 = parent.y + parent.h / 2;
  const x2 = b.side > 0 ? b.x : b.x + b.w, y2 = b.y + b.h / 2;
  const fx = parent.depth > 0 ? x1 + b.side * foldDistance : x1;
  const left = Math.min(x1, x2, fx), right = Math.max(x1, x2, fx);
  const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
  return { x: left - STROKE_PAD, y: top - STROKE_PAD, w: right - left + 2 * STROKE_PAD, h: bottom - top + 2 * STROKE_PAD };
}

export interface CullPlan {
  /** Ids of the boxes to draw, in the order of [boxes] (later ones sit on top). */
  boxes: string[];
  /** Ids of the boxes whose line to their parent is drawn (a line has its child's id). */
  lines: string[];
}

/**
 * What to draw for [range]. [range] null (the view has no size yet, a background tab: the caller passes null, not a range of size 0): everything. [always]: ids that
 * are drawn wherever they are (selected, being typed in, pinned, dragged, a board or Sprint box in use). Their lines
 * follow the line rule, not this list. A box whose parent is not in [boxes] has no line.
 */
export function plan(boxes: readonly CullBox[], range: CullRect | null, always: ReadonlySet<string>, foldDistance: number): CullPlan {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const out: CullPlan = { boxes: [], lines: [] };
  for (const b of boxes) {
    if (!range || always.has(b.id) || meets(range, b)) out.boxes.push(b.id);
    const parent = b.parentId ? byId.get(b.parentId) : undefined;
    if (parent && (!range || meets(range, lineBounds(b, parent, foldDistance)))) out.lines.push(b.id);
  }
  return out;
}

/**
 * True when the screen [view] has come too close to the edge of [drawn] (the range the last draw covered), so more
 * should be drawn: it is not inside [drawn] with at least [REFILL_MARGIN] screens to spare on every side. One
 * comparison per move of the view. [drawn] null (everything was drawn): never.
 */
export function needsRefill(view: CullRect, drawn: CullRect | null): boolean {
  if (!drawn) return false;
  const mx = view.w * REFILL_MARGIN, my = view.h * REFILL_MARGIN;
  return view.x - mx < drawn.x || view.y - my < drawn.y || view.x + view.w + mx > drawn.x + drawn.w || view.y + view.h + my > drawn.y + drawn.h;
}

/** The range drawn may be this many times wider (or taller) than the range for the view now before the extra is taken off. */
export const TRIM_RATIO = 2;

/**
 * True when [drawn] is far larger than a draw for the screen [view] would cover: the view zoomed in since, so the
 * screen is nowhere near an edge and [needsRefill] never says so, yet most of what is on the page is out of range.
 * [drawn] null (everything was drawn): never.
 */
export function needsTrim(view: CullRect, drawn: CullRect | null): boolean {
  if (!drawn) return false;
  const want = drawRange(view);
  return drawn.w > want.w * TRIM_RATIO || drawn.h > want.h * TRIM_RATIO;
}

/** What is on the page now, by id. */
export interface Drawn { boxes: ReadonlySet<string>; lines: ReadonlySet<string> }

/** What to add to the page: [wanted] (a plan for the new range) without what is [drawn], in the same order. */
export function additions(wanted: CullPlan, drawn: Drawn): CullPlan {
  return { boxes: wanted.boxes.filter((id) => !drawn.boxes.has(id)), lines: wanted.lines.filter((id) => !drawn.lines.has(id)) };
}

/**
 * What to take off the page: drawn things that are more than [KEEP_MARGIN] screens from the screen [view] and not on
 * [always]. Nothing at all while [held] (a finger or mouse button is down: the browser ties a drag to the element it
 * started on, and taking that away would end the drag). [boxes] is the whole layout; ids no longer in it are taken off.
 */
export function stale(boxes: readonly CullBox[], drawn: Drawn, view: CullRect, always: ReadonlySet<string>, held: boolean, foldDistance: number): CullPlan {
  const out: CullPlan = { boxes: [], lines: [] };
  if (held) return out;
  const keep = drawRange(view, KEEP_MARGIN);
  const byId = new Map(boxes.map((b) => [b.id, b]));
  for (const id of drawn.boxes) {
    const b = byId.get(id);
    if (!b || (!always.has(id) && !meets(keep, b))) out.boxes.push(id);
  }
  for (const id of drawn.lines) {
    const b = byId.get(id), parent = b?.parentId ? byId.get(b.parentId) : undefined;
    if (!b || !parent || !meets(keep, lineBounds(b, parent, foldDistance))) out.lines.push(id);
  }
  return out;
}

/** [p] without the boxes in [out], and without their lines (a line has its child's id). */
export function without(p: CullPlan, out: ReadonlySet<string>): CullPlan {
  return out.size === 0 ? p : { boxes: p.boxes.filter((id) => !out.has(id)), lines: p.lines.filter((id) => !out.has(id)) };
}
