// The simpler look of a map zoomed far out (speed plan V4c, docs/design/big-map-open.md section 6, owner choice A).
// Only calculates: boxes and the zoom in, which Nodes are drawn simply and the shapes to paint out. No page.
//
// A kind of Node (the central Node, the main branches, the rest) whose words would be smaller than about 4.5 px on
// screen has them drawn as grey bars, as long as each line. Those Nodes, and their lines, are painted together on one
// canvas (space/farcanvas.ts) instead of one SVG group each: the positions, sizes, colours, branch boxes and lines stay.
// Words that can be read stay real text in SVG, and so does everything in use (selected, typed in, dragged...), every
// note box, picture and table: nothing changes at a readable zoom. A board or a Sprint box whose cards (13 px, like an
// ordinary Node's words) cannot be read is painted as its grey outline (space/ghost.ts, G3 of docs/design/grey-boards.md).

import { textLeft, whenRoom, type Box } from '../layout';
import { tagTint } from '../tags';
import { TAG } from '../tagrow';
import { font } from './font';
import { lineBounds, meets, type CullRect } from './cull';
import { placeGhost, type Ghost, type PlacedGhost } from './ghost';

/** Words smaller than this on screen (px) become bars. */
export const BAR_IN = 4.5;
/** Bars become words again only above this, so a zoom that stops near the edge does not flip the look back and forth. */
export const BAR_OUT = 5.5;

/** For each kind of Node, the central Node, a main branch, the rest: are its words drawn as bars? */
export type FarLook = readonly [boolean, boolean, boolean];

/** The kind of Node [depth] is, as an index into a FarLook. */
export const kindOf = (depth: number): 0 | 1 | 2 => (depth <= 0 ? 0 : depth === 1 ? 1 : 2);

/** The look at zoom [scale], coming from [before] (the look drawn now; null when none). */
export function lookFor(scale: number, before: FarLook | null): FarLook {
  const bar = (k: 0 | 1 | 2): boolean => {
    const px = font(k).size * scale;
    return px < BAR_IN || (!!before?.[k] && px < BAR_OUT);
  };
  return [bar(0), bar(1), bar(2)];
}

/** Do two looks draw the same? */
export function sameLook(a: FarLook | null, b: FarLook | null): boolean {
  return a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
}

/** Is any kind of Node drawn as bars (so the canvas is needed)? */
export function anyBars(look: FarLook | null): boolean {
  return !!look && (look[0] || look[1] || look[2]);
}

/**
 * Is box [b] painted on the canvas with look [look]? A plain Node whose words are bars now and that is not in use
 * ([always]); a panel (a board, a Sprint box) not in use whose cards are bars (they are words of an ordinary Node's size,
 * whatever its depth) and whose grey outline is known ([hasGhost]). Never a note box, a picture, a table, a title with a
 * picture or a file card, or what a space object draws ([objectDraws]): those keep their own drawing.
 */
export function onCanvas(b: Box, look: FarLook | null, always: ReadonlySet<string>, objectDraws: (b: Box) => boolean, hasGhost?: (b: Box) => boolean): boolean {
  if (!look || always.has(b.id)) return false;
  if (b.panel) return look[2] && !!hasGhost?.(b);
  if (!look[kindOf(b.depth)]) return false;
  if (b.leaf || b.noteLines || b.noteText !== undefined || b.tableTitle || b.rich?.files) return false;
  // Greyed by Hide Done or a filter: it stays SVG, so it is greyed at any zoom (the canvas paints at full strength).
  if (b.dim) return false;
  return !objectDraws(b);
}

export interface Rect { x: number; y: number; w: number; h: number }

/** The line from a parent to a child as drawn (render.ts): along from the parent's edge to the folding point, then a curve. */
export interface Curve { x1: number; y1: number; fx: number; mid: number; x2: number; y2: number }

/** How far the folding point is from the parent's edge, below the central Node: pass FOLD_DISTANCE of fold.ts. */
export function curveOf(b: Pick<Box, 'x' | 'y' | 'w' | 'h' | 'side'>, p: Pick<Box, 'x' | 'y' | 'w' | 'h' | 'depth'>, foldDistance: number): Curve {
  const x1 = b.side > 0 ? p.x + p.w : p.x, y1 = p.y + p.h / 2;
  const x2 = b.side > 0 ? b.x : b.x + b.w, y2 = b.y + b.h / 2;
  const fx = p.depth > 0 ? x1 + b.side * foldDistance : x1;
  return { x1, y1, fx, mid: (fx + x2) / 2, x2, y2 };
}

/**
 * The grey bars standing for the words of box [b]: one per line that has words, from where its words start, as long as
 * they are ([widthOf] says how wide a plain line is), never past the box's inner width. A bar is the middle of the line's
 * height, so two lines show as two bars with a gap. The lines of a formatted title are not wrapped yet: one as long as
 * several rows has a bar for each.
 */
export function barsOf(b: Box, widthOf: (depth: number, line: string) => number): Rect[] {
  const f = font(b.depth), rowH = f.size * 1.3;
  const inner = b.rich ? b.rich.w : Math.max(0, b.w - 2 * f.padX - (b.num?.w ?? 0) - whenRoom(b));
  const out: Rect[] = [];
  let row = 0;
  const rows = b.rich ? Math.round(b.rich.h / rowH) : Infinity;
  for (const line of b.lines) {
    let left = line.trim() === '' ? 0 : widthOf(b.depth, line);
    do {
      const w = Math.min(left, inner);
      if (w > 0 && row < rows) out.push({ x: textLeft(b, f.padX), y: b.y + f.padY + rowH * row + f.size * 0.25, w, h: f.size * 0.7 });
      row++;
      left -= inner;
    } while (b.rich && left > 1);
  }
  return out;
}

/** What one paint of the canvas draws, grouped so each colour is one path. */
export interface FarScene {
  /** Lines and the underlines of the Nodes below the main branches: by colour, then by width (map units). */
  strokes: Map<string, { width: number; curves: Curve[]; segs: Rect[] }>;
  /** Main branch boxes: filled with their colour, faint, and outlined in it. */
  branches: { colour: string; rect: Rect }[];
  /** The central Node's box (filled dark), when it is painted here. */
  roots: Rect[];
  /** The words of the Nodes: grey bars; on a dark box (the central Node), light bars. */
  bars: Rect[];
  rootBars: Rect[];
  /** The tag chips, without their words: a pill in the tag's own tint. */
  tags: { fill: string; rect: Rect }[];
  /** Boards and Sprint boxes: a frame in the branch colour and the grey outline inside (their words are in [bars]). */
  panels: { colour: string; rect: Rect; ghost: PlacedGhost }[];
}

/** The line widths (render.ts): a main branch's line, and the rest. */
const MAIN_LINE = 2.5, LINE = 1.5;

/** One box the canvas paints, with everything a paint needs worked out once (a pan paints the same items again). */
export interface FarItem {
  rect: Rect;
  depth: number;
  colour: string;
  /** The line to its parent, its outline (to skip it off screen) and its width; null: none (the central Node, a floating Node). */
  line: { curve: Curve; bounds: CullRect; width: number } | null;
  bars: Rect[];
  tags: { fill: string; rect: Rect }[];
  /** A board or a Sprint box: its grey outline, placed. */
  ghost?: PlacedGhost;
}

/**
 * The items for the boxes [ids] of the layout [boxes], in its order: [colourOf] is the branch colour each box is drawn
 * in, [widthOf] how wide a plain line is, [foldDistance] as for curveOf, [ghostOf] a panel's grey outline. Worked out once
 * for what the canvas paints.
 */
export function farItems(boxes: readonly Box[], ids: ReadonlySet<string>, colourOf: (b: Box) => string, widthOf: (depth: number, line: string) => number, foldDistance: number, ghostOf: (b: Box) => Ghost | null = () => null): FarItem[] {
  if (ids.size === 0) return [];
  const byId = new Map<string, Box>();
  for (const b of boxes) byId.set(b.id, b);
  const out: FarItem[] = [];
  for (const b of boxes) {
    if (!ids.has(b.id)) continue;
    const parent = b.parentId ? byId.get(b.parentId) : undefined;
    const colour = colourOf(b);
    const ghost = b.panel ? ghostOf(b) : null;
    if (ghost) {
      const placed = placeGhost(ghost, b);
      out.push({
        rect: { x: b.x, y: b.y, w: b.w, h: b.h }, depth: b.depth, colour, bars: placed.bars, tags: [], ghost: placed,
        line: parent ? { curve: curveOf(b, parent, foldDistance), bounds: lineBounds(b, parent, foldDistance), width: b.depth === 1 ? MAIN_LINE : LINE } : null,
      });
      continue;
    }
    out.push({
      rect: { x: b.x, y: b.y, w: b.w, h: b.h }, depth: b.depth, colour,
      line: parent ? { curve: curveOf(b, parent, foldDistance), bounds: lineBounds(b, parent, foldDistance), width: b.depth === 1 ? MAIN_LINE : LINE } : null,
      bars: barsOf(b, widthOf),
      tags: (b.tags?.chips ?? []).map((c) => ({ fill: c.name === null ? 'rgba(130, 130, 130, 0.25)' : tagTint(c.name), rect: { x: b.x + c.x, y: b.y + b.tags!.y, w: c.w, h: TAG.h } })),
    });
  }
  return out;
}

/** The scene for the part [view] of the map (map units): the [items] and lines that meet it. */
export function farScene(items: readonly FarItem[], view: CullRect): FarScene {
  const scene: FarScene = { strokes: new Map(), branches: [], roots: [], bars: [], rootBars: [], tags: [], panels: [] };
  const stroke = (colour: string, width: number): { width: number; curves: Curve[]; segs: Rect[] } => {
    const key = `${colour}|${width}`;
    let s = scene.strokes.get(key);
    if (!s) scene.strokes.set(key, (s = { width, curves: [], segs: [] }));
    return s;
  };
  for (const it of items) {
    if (it.line && meets(view, it.line.bounds)) stroke(it.colour, it.line.width).curves.push(it.line.curve);
    const r = it.rect;
    if (!meets(view, r)) continue;
    if (it.ghost) {
      scene.panels.push({ colour: it.colour, rect: r, ghost: it.ghost });
      for (const bar of it.bars) scene.bars.push(bar);
      continue;
    }
    if (it.depth === 0) scene.roots.push(r);
    else if (it.depth === 1) scene.branches.push({ colour: it.colour, rect: r });
    else stroke(it.colour, LINE).segs.push({ x: r.x, y: r.y + r.h, w: r.w, h: 0 });
    const into = it.depth === 0 ? scene.rootBars : scene.bars;
    for (const bar of it.bars) into.push(bar);
    for (const t of it.tags) scene.tags.push(t);
  }
  return scene;
}
