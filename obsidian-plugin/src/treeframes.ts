// Where the boundaries of a tree are drawn (docs/design/boundary-summary.md, B2): what the layout leaves room for, and the
// rectangle round the Nodes as laid out. A boundary holds no place of its own: it is always worked out from its Nodes.
// So is the bracket of a summary (B3), a frame here too ([sum]): only its outer edge is drawn, and the layout puts the
// summary's Node beside it (layout.ts placeSummaries). Only calculates. Which Nodes each is round is src/spans.ts.
// A free frame (B4, src/frame.ts) is drawn and touched as one of these too ([free]), but its place is its own: the map puts
// it before them (space/freeframes.ts).

import { type Box, hangsFrom } from './layout';
import { type RawTopic, attached } from './xmind';
import { roundsOf } from './spans';
import { type Corner, CORNERS, FREE, cornerAt } from './frame';

export interface Pt { x: number; y: number }
export interface Area { x: number; y: number; w: number; h: number }

/**
 * The look of a boundary (px): [pad] between its line and its Nodes above and below, [padX] at the sides; [name]: the
 * height of the line its name is on, at the top inside, [size] px bold, [nameX] px from its side; no name is drawn wider
 * than [nameMax].
 */
export const FRAME = { pad: 4, padX: 9, name: 18, size: 12, nameX: 9, nameMax: 320, radius: 8, handle: 8, stroke: 1.5, /** A free frame: the room of its arrow before the name, and of a folded one's count after it. */ fold: 14, count: 28 };

/** The bracket of a summary (px): [gap] from its Nodes, [w] wide with the point in its middle, and [stem] from there to its Node. */
export const SUM = { gap: 8, w: 12, stem: 10 };

/** A boundary to lay out: the children [ids] of Node [parent] (null: one floating Node). */
export interface FrameSpec {
  key: string;
  parent: string | null;
  ids: string[];
  /** Its name as drawn: one line, cut short when it is very long. */
  words: string;
  /** It has the line for its name: it has one, or one is being typed. */
  line: boolean;
  /** How wide its name is drawn. */
  nameW: number;
  /** It is a summary's bracket, and this is the summary's Node. */
  sum?: RawTopic;
}

/** The boundaries and brackets of a tree, by the Node whose children they are round ('' : each round one floating Node), the outer ones first. */
export type FrameSpecs = ReadonlyMap<string, FrameSpec[]>;

/** [name] on one line, as much of it as fits in [max] px. */
export function fitted(name: string, widthOf: (s: string) => number, max: number): string {
  const line = name.replace(/\s+/g, ' ').trim();
  if (line === '' || widthOf(line) <= max) return line;
  const chars = [...line];
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (widthOf(chars.slice(0, mid).join('') + '…') <= max) lo = mid; else hi = mid - 1;
  }
  return chars.slice(0, lo).join('') + '…';
}

/**
 * The boundaries and summaries of the file [root]. [widthOf]: how wide a name is; [naming]: the one whose name is being typed and its
 * text; [skip]: the Node looked at alone (what is round it is not drawn: it is all there is).
 */
export function frameSpecs(root: RawTopic, widthOf: (name: string) => number, naming: { key: string; text: string } | null = null, skip: string | null = null): FrameSpecs {
  const out = new Map<string, FrameSpec[]>();
  for (const b of roundsOf(root)) {
    if (skip !== null && b.ids.includes(skip)) continue;
    const parent = !b.own ? b.t.id : b.parent && attached(b.parent).includes(b.t) ? b.parent.id : null;
    const typed = naming?.key === b.key && !b.topic;
    const title = b.topic ? '' : typed ? naming.text : typeof b.entry.title === 'string' ? b.entry.title : '';
    const words = fitted(title, widthOf, FRAME.nameMax);
    const spec: FrameSpec = { key: b.key, parent, ids: b.ids, words, line: typed || words !== '', nameW: words === '' ? 0 : Math.ceil(widthOf(words)), ...(b.topic ? { sum: b.topic } : {}) };
    out.set(parent ?? '', [...(out.get(parent ?? '') ?? []), spec]);
  }
  // Outer first. Of two round the same Nodes the one that is a Node's own comes later in the file's order: inside. A
  // bracket is outside a boundary round the same Nodes.
  for (const list of out.values()) list.sort((a, b) => b.ids.length - a.ids.length || (b.sum ? 1 : 0) - (a.sum ? 1 : 0));
  return out;
}

export const headOf = (f: FrameSpec, named: boolean): number => FRAME.pad + (named && f.line ? FRAME.name : 0);

/** The room (px) to leave above and below each of some children, for the boundaries that begin and end there. */
export interface Room { above: number[]; below: number[] }

/**
 * The room for boundaries [frames] round the children [kids], as they stand from top to bottom on one side of their
 * parent. [elsewhere]: those on its right when these are on its left (a boundary on both sides has its name on the right).
 * Null: none is needed.
 */
export function roomFor(frames: readonly FrameSpec[] | undefined, kids: readonly string[], elsewhere: ReadonlySet<string> = new Set()): Room | null {
  if (!frames || frames.length === 0) return null;
  const at = new Map(kids.map((id, i) => [id, i]));
  let room: Room | null = null;
  for (const f of frames) {
    if (f.sum) continue; // (its Node is laid out beside them)
    const here = f.ids.flatMap((id) => at.get(id) ?? []);
    if (here.length === 0) continue;
    room ??= { above: kids.map(() => 0), below: kids.map(() => 0) };
    room.above[Math.min(...here)] += headOf(f, !f.ids.some((id) => elsewhere.has(id)));
    room.below[Math.max(...here)] += FRAME.pad;
  }
  return room;
}

/** One rectangle of a boundary: round its Nodes on one side of their parent. */
export interface FramePiece extends Area {
  side: 1 | -1;
  /** The Nodes in it, in the order of the children. */
  ids: string[];
  /** Its name (or the place for one) is here. */
  named: boolean;
  /** Of a summary: where its bracket begins ([x] or [x] + [w] is where it ends, by [side]), and the height its point is at, with its Node at [to]. */
  bracket?: { x: number; to: number | null; y: number };
}

/** A boundary as drawn: one piece, or two when its Nodes are on both sides of the central Node. */
export interface TreeFrame extends FrameSpec {
  pieces: FramePiece[];
  /** It is a free frame: [key] is the id of its Node, and it has one piece. */
  free?: true;
  /** A free frame that is folded: it is drawn as a bar, with how many things are in it. */
  folded?: number;
  /** The colour a free frame was given (a branch colour's index); absent: grey. */
  tint?: number;
}

const join = (a: Area | undefined, b: Area): Area => {
  if (!a) return { x: b.x, y: b.y, w: b.w, h: b.h };
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** The boundaries as laid out, and how far each Node reaches with everything under it and the boundaries there. */
export interface FramesLaid { frames: TreeFrame[]; reach: ReadonlyMap<string, Area> }

/** Boundaries [specs] round the Nodes [boxes] (parents before children) as laid out; one with no Node in sight is left out. Outer ones first. [far]: how far the Nodes reach is asked for, also with no boundary. */
export function framesIn(specs: FrameSpecs, boxes: readonly Box[], far = false): FramesLaid {
  const reach = new Map<string, Area>();
  if (specs.size === 0 && !far) return { frames: [], reach };
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const made = new Map<string, TreeFrame[]>();
  const lay = (parent: string): Area[] => {
    const done: TreeFrame[] = [], whole: { ids: string[]; side: 1 | -1; at: Area }[] = [];
    // From the inside out: an outer one goes round the ones inside it.
    for (const f of [...(specs.get(parent) ?? [])].reverse()) {
      const seen = f.ids.filter((id) => byId.has(id));
      const right = seen.some((id) => byId.get(id)!.side > 0);
      const pieces: FramePiece[] = [];
      for (const side of [1, -1] as const) {
        const ids = seen.filter((id) => byId.get(id)!.side === side);
        if (ids.length === 0) continue;
        const has = new Set(ids);
        let at: Area | undefined;
        for (const id of ids) at = join(at, reach.get(id)!);
        for (const d of whole) if (d.side === side && d.ids.every((id) => has.has(id))) at = join(at, d.at);
        if (f.sum) {
          const a = at!, own = byId.get(f.sum.id), node = own?.side === side ? own : undefined;
          // The bracket stands just before its Node; without one here (it is on the other side) just past what it is about.
          const x = node ? (side > 0 ? node.x - SUM.stem - SUM.w : node.x + node.w + SUM.stem + SUM.w) : side > 0 ? a.x + a.w + SUM.gap : a.x - SUM.gap;
          const end = x + side * SUM.w, left = Math.min(a.x, end);
          const piece: FramePiece = { side, ids, named: false, x: left, y: a.y, w: Math.max(a.x + a.w, end) - left, h: a.h, bracket: { x, to: node ? (side > 0 ? node.x : node.x + node.w) : null, y: a.y + a.h / 2 } };
          pieces.push(piece);
          whole.push({ ids, side, at: node ? join(piece, reach.get(f.sum.id)!) : piece });
          continue;
        }
        const named = side > 0 || !right, head = headOf(f, named), a = at!;
        const w = Math.max(a.w + 2 * FRAME.padX, named && f.line ? f.nameW + 2 * FRAME.nameX : 0);
        const piece: FramePiece = { side, ids, named, x: side > 0 ? a.x - FRAME.padX : a.x + a.w + FRAME.padX - w, y: a.y - head, w, h: a.h + head + FRAME.pad };
        pieces.push(piece);
        whole.push({ ids, side, at: piece });
      }
      if (pieces.length > 0) done.push({ ...f, pieces });
    }
    made.set(parent, done.reverse());
    return done.flatMap((d) => d.pieces);
  };
  // Children come after their parents: from the last to the first, what is under a Node is known when it is reached.
  // (Every Node of the map at every layout: one rectangle a Node, grown in place.)
  const grow = (id: string, b: Area): void => {
    const a = reach.get(id);
    if (!a) { reach.set(id, { x: b.x, y: b.y, w: b.w, h: b.h }); return; }
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    a.w = Math.max(a.x + a.w, b.x + b.w) - x;
    a.h = Math.max(a.y + a.h, b.y + b.h) - y;
    a.x = x;
    a.y = y;
  };
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    grow(b.id, b);
    if (specs.has(b.id)) for (const p of lay(b.id)) grow(b.id, p);
    const up = hangsFrom(b);
    if (up && byId.has(up)) grow(up, reach.get(b.id)!);
  }
  lay('');
  const frames = made.get('') ?? [];
  for (const b of boxes) if (specs.has(b.id)) frames.push(...(made.get(b.id) ?? []));
  return { frames, reach };
}

const inside = (p: Pt, a: Area, by = 0): boolean => p.x >= a.x - by && p.x <= a.x + a.w + by && p.y >= a.y - by && p.y <= a.y + a.h + by;

/** The keys of the boundaries round children of [parent] that point [p] is in. */
export function framesAt(frames: readonly TreeFrame[], parent: string, p: Pt): Set<string> {
  return new Set(frames.filter((f) => f.parent === parent && f.pieces.some((x) => inside(p, x))).map((f) => f.key));
}

/** The place of the arrow that folds free frame [p], before its name. */
export const foldArea = (p: Area): Area => ({ x: p.x + FRAME.nameX - 4, y: p.y + (p.h <= FREE.bar ? (p.h - FRAME.name) / 2 : 3), w: FRAME.fold + 4, h: FRAME.name });

/** The place of a boundary's name in its piece [p]: its words, or the room for some when it has none. [free]: after the arrow. */
export function nameArea(f: Pick<FrameSpec, 'line' | 'nameW'> & { free?: true }, p: Area): Area {
  if (f.free) return { x: p.x + FRAME.nameX + FRAME.fold, y: p.y + (p.h <= FREE.bar ? (p.h - FRAME.name) / 2 : 3), w: f.line ? Math.max(24, f.nameW) : 30, h: FRAME.name };
  return f.line
    ? { x: p.x + FRAME.nameX, y: p.y + 3, w: Math.max(24, f.nameW), h: FRAME.name }
    : { x: p.x, y: p.y - FRAME.name / 2, w: 44, h: FRAME.name };
}

/** One end of a boundary to pull: [end] of its Nodes, at [x], [y] on its outer corner; or a [corner] of a free frame. */
export interface FrameHandle { corner?: Corner; end: 'from' | 'to'; /** The Node in sight it is at. */ id: string; x: number; y: number; piece: FramePiece; top: boolean }

/** Do the children on this side of the piece stand from the bottom up (the left side of the central Node)? */
function upwards(piece: FramePiece, boxes: readonly Box[], parent: string): boolean {
  const side = boxes.filter((b) => b.parentId === parent && b.side === piece.side);
  return side.length > 1 && side[0].y > side[side.length - 1].y;
}

/** The handles of boundary [f]: its ends, or the four corners of a free frame (one round a floating Node has none: there is nothing beside it to take in). */
export function handlesOf(f: TreeFrame, boxes: readonly Box[]): FrameHandle[] {
  if (f.free) return f.folded !== undefined ? [] : CORNERS.map((corner) => ({ corner, end: corner[0] === 'n' ? 'from' : 'to', id: f.key, piece: f.pieces[0], top: corner[0] === 'n', ...cornerAt(f.pieces[0], corner) }));
  if (f.parent === null) return [];
  const parent = f.parent;
  return (['from', 'to'] as const).flatMap((end) => {
    const seen = f.ids.filter((id) => f.pieces.some((p) => p.ids.includes(id)));
    const id = end === 'from' ? seen[0] : seen[seen.length - 1];
    const piece = f.pieces.find((p) => p.ids.includes(id))!;
    const top = (end === 'from') !== upwards(piece, boxes, parent);
    const x = piece.bracket ? piece.bracket.x + (piece.side * SUM.w) / 2 : piece.side > 0 ? piece.x + piece.w : piece.x;
    return [{ end, id, piece, top, x, y: top ? piece.y : piece.y + piece.h }];
  });
}

/**
 * Handle [h] of boundary [f] is pulled to height [y]: the child it ends at then, and the rectangle it would have. An
 * edge takes in a Node once it is past the middle of what that Node reaches, and never lets go of the last one.
 */
export function pulledTo(f: TreeFrame, h: FrameHandle, y: number, boxes: readonly Box[], reach: ReadonlyMap<string, Area>): { id: string; area: Area } {
  const kids = boxes.filter((b) => b.parentId === f.parent && b.side === h.piece.side).sort((a, b) => a.y - b.y).map((b) => ({ id: b.id, at: reach.get(b.id)! }));
  const own = kids.map((k, i) => (h.piece.ids.includes(k.id) ? i : -1)).filter((i) => i >= 0);
  let from = own[0], to = own[own.length - 1];
  const mid = (i: number): number => kids[i].at.y + kids[i].at.h / 2;
  if (h.top) {
    from = to;
    while (from > 0 && mid(from - 1) > y) from--;
  } else {
    to = from;
    while (to < kids.length - 1 && mid(to + 1) < y) to++;
  }
  let at: Area | undefined;
  for (let i = from; i <= to; i++) at = join(at, kids[i].at);
  const a = at!;
  return { id: kids[h.top ? from : to].id, area: { x: a.x - FRAME.padX, y: a.y - FRAME.pad, w: a.w + 2 * FRAME.padX, h: a.h + 2 * FRAME.pad } };
}

/** What of a boundary is at a point. */
export interface FrameHit { frame: TreeFrame; part: 'name' | 'edge' | 'handle' | 'fold'; handle?: FrameHandle }

/** [a] made at least [least] wide and tall, round its middle. */
const atLeast = (a: Area, least: number): Area => {
  const dx = Math.max(0, least - a.w) / 2, dy = Math.max(0, least - a.h) / 2;
  return { x: a.x - dx, y: a.y - dy, w: a.w + 2 * dx, h: a.h + 2 * dy };
};

/** Is [p] on the arrow of free frame piece [a]? (With a finger's 44 px it stops where the name begins.) */
const onFold = (p: Pt, a: Area, least: number): boolean => inside(p, atLeast(foldArea(a), least)) && p.x < a.x + FRAME.nameX + FRAME.fold;

/**
 * The boundary whose name or edge is at [p]: the handles of the [selected] one first, then the innermost. [reach]: how
 * far from it still counts; [least]: a name is at least this wide and tall to touch (0 with a mouse).
 */
export function frameHit(frames: readonly TreeFrame[], boxes: readonly Box[], p: Pt, selected: string | null, reach: number, least = 0): FrameHit | null {
  const sel = selected === null ? undefined : frames.find((f) => f.key === selected);
  if (sel) {
    const at = sel.pieces[0], name = nameArea(sel, at);
    const near = handlesOf(sel, boxes).map((handle) => ({ handle, d: Math.hypot(p.x - handle.x, p.y - handle.y) })).sort((a, b) => a.d - b.d)[0];
    // (The corners of a small frame leave some of its line to touch, and on its name the nearer of the two counts: outside the circle that is the name.)
    const far = Math.max(reach * 1.5, least / 2), most = sel.free ? Math.min(far, Math.max(FRAME.handle, Math.min(at.w, at.h) / 3)) : far;
    // (The arrow beats the corner only inside the frame: past the corner it is the corner.)
    const onName = sel.free && near && near.d > FRAME.handle && ((sel.line && inside(p, name, near.d)) || (inside(p, at) && onFold(p, at, least)));
    if (near && near.d <= most && !onName) return { frame: sel, part: 'handle', handle: near.handle };
  }
  let edge: FrameHit | null = null;
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    for (const piece of f.pieces) {
      if (piece.bracket) {
        // Of a summary only the bracket itself: its Nodes are not inside a line.
        const { x, to } = piece.bracket, end = to ?? x + piece.side * SUM.w;
        if (!edge && inside(p, { x: Math.min(x, end), y: piece.y, w: Math.abs(end - x), h: piece.h }, Math.min(reach, SUM.gap / 2))) edge = { frame: f, part: 'edge' };
        continue;
      }
      if (f.free && onFold(p, piece, least)) return { frame: f, part: 'fold' };
      if (piece.named) {
        // (Without a name there is something to touch only with a finger: a mouse has the edge.)
        if ((f.line || least > 0) && inside(p, atLeast(nameArea(f, piece), least))) return { frame: f, part: 'name' };
      }
      // (A folded one is a bar: all of it is touched.)
      if (!edge && inside(p, piece, reach) && (f.folded !== undefined || !(piece.w > 2 * reach && piece.h > 2 * reach && inside(p, piece, -reach)))) edge = { frame: f, part: 'edge' };
    }
  }
  return edge;
}
