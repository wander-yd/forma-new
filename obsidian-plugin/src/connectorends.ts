// What the lines between two things are drawn from (docs/design/connectors.md section 4, C2): for each end the thing in
// sight it goes to, and which lines become one. An end that is put away inside something in sight (a folded Node, a
// folded free frame, a board) goes to that, and the line is dashed; one that Hide Done, a filter or a look at one branch
// hides is not drawn at all. Reads the map and the layout; changes nothing. Which lines there are is src/connectors.ts,
// how each runs src/connectorpath.ts. A pure calculation.

import type { Box } from './layout';
import { lineKey, linesOf } from './connectors';
import { FOLD_DISTANCE, UNFOLD_R } from './fold';
import { heldBy } from './frame';
import { type RawSheet, type RawTopic, indexTopics } from './xmind';
import { roundsOf } from './spans';
import { type Area, SUM, type TreeFrame } from './treeframes';

export type Side = 'left' | 'right' | 'top' | 'bottom';

/** What a line goes to: a Node, note box, board or picture ([box]), or a Boundary or the bracket of a summary ([frame]). */
export interface End {
  /** The id of the thing in sight. */
  id: string;
  /** Where it is: one rectangle, or two of a Boundary on both sides of the central Node. */
  areas: Area[];
  box?: Box;
  frame?: TreeFrame;
  /** The end is put away inside this. */
  inside: boolean;
  /** Sides with something of the map on them already: how far past it a line starts, and how much worse the side is (px of line). */
  sides?: Partial<Record<Side, { gap?: number; cost?: number }>>;
}

/** The map as it is drawn, for its lines. */
export interface InSight {
  root: RawTopic;
  /** The tree that is laid out: [root], or the branch looked at alone. */
  shown: RawTopic;
  boxes: ReadonlyMap<string, Box>;
  frames: readonly TreeFrame[];
  /** Is this Node hidden by Hide Done or a filter, also one in a folded branch? */
  hidden(id: string): boolean;
}

/** A line to draw. */
export interface Connector {
  /** Which line of the file it is; of several drawn as one, the first. */
  key: string;
  from: End;
  to: End;
  /** An end is put away in what the line goes to. */
  dashed: boolean;
  /** The words on it, on one line. */
  words: string;
  /** So many lines are drawn as this one; 1 mostly. */
  count: number;
  /** An arrow at [from], at [to]. */
  arrows: [boolean, boolean];
  /** Its colour, when the file gives it one. */
  colour: string | null;
  /** Lines between the same two things run beside each other: 0 alone, else -0.5 and 0.5, or -1, 0 and 1... */
  lane: number;
}

/** Of a side a line of the tree is on: another side is taken when that makes the line less than this much longer. */
const TREE_LINE = 60;

function sidesOf(b: Box): End['sides'] {
  const out: NonNullable<End['sides']> = {}, side = (n: number): Side => (n > 0 ? 'right' : 'left');
  if (b.panel || b.noteLines) return out;
  if (b.depth === 0 && !b.floating) return b.foldable ? { left: { cost: TREE_LINE }, right: { cost: TREE_LINE } } : out;
  if (b.parentId !== null || b.sum) out[side(-b.side)] = { cost: TREE_LINE };
  // (Past the circle with the count of what is folded away.)
  if (b.folded) out[side(b.side)] = { gap: FOLD_DISTANCE + UNFOLD_R + 4 };
  else if (b.foldable) out[side(b.side)] = { cost: TREE_LINE };
  return out;
}

const boxEnd = (b: Box, inside: boolean): End => ({ id: b.id, areas: [{ x: b.x, y: b.y, w: b.w, h: b.h }], box: b, inside, sides: sidesOf(b) });

/** (A line to a summary's bracket goes to the bracket alone: its piece holds the Nodes too.) */
const frameEnd = (f: TreeFrame, id: string, inside: boolean): End => ({
  id, frame: f, inside,
  areas: f.pieces.map((p) => (p.bracket ? { x: Math.min(p.bracket.x, p.bracket.x + p.side * SUM.w), y: p.y, w: SUM.w, h: p.h } : { x: p.x, y: p.y, w: p.w, h: p.h })),
});

/** What tells where the end [id] of a line is drawn; null: it is not in sight, nor is anything it is put away in. */
function finder(s: InSight): (id: string) => End | null {
  const index = indexTopics(s.shown), byKey = new Map(s.frames.map((f) => [f.key, f]));
  let held: ReturnType<typeof heldBy> | undefined, rounds: ReturnType<typeof roundsOf> | undefined;
  const node = (id: string): End | null => {
    if (!index.topics.has(id)) return null;
    // Up from the Node to the first one in sight; hidden on the way is hidden.
    for (let at = id; ;) {
      const b = s.boxes.get(at), frame = byKey.get(at);
      if (b) return b.page ? null : boxEnd(b, at !== id);
      if (frame?.free) return frameEnd(frame, at, at !== id);
      if (s.hidden(at)) return null;
      const up = index.parents.get(at);
      if (!up) return null;
      if (up.parent === s.shown && up.list === 'detached') {
        // What stands by itself is out of sight in a folded free frame, or in one that is in another.
        held ??= heldBy(s.shown);
        const frames = [...held].filter(([, mine]) => mine.has(at)).map(([f]) => f);
        const f = frames.map((x) => byKey.get(x)).find((x) => x?.free);
        return f ? frameEnd(f, f.key, true) : null;
      }
      at = up.parent.id;
    }
  };
  return (id) => {
    if (index.topics.has(id)) return node(id);
    const r = (rounds ??= roundsOf(s.root)).find((x) => x.entry.id === id);
    if (!r) return null;
    const f = byKey.get(r.key);
    if (f) return frameEnd(f, id, false);
    // None of its Nodes is in sight: it is where they are put away. (One is: it is the one looked at alone, and what is round it is not drawn.)
    if (r.ids.some((x) => s.boxes.has(x))) return null;
    for (const x of r.ids) { const e = node(x); if (e) return { ...e, inside: true }; }
    return null;
  };
}

/** The look XMind wrote with a line: an arrow at an end or none, and its colour. What it means by the rest (a pattern, a shape, a curve bent by hand) is not drawn. */
function lookOf(l: Record<string, unknown>): Pick<Connector, 'arrows' | 'colour'> {
  const p = ((l.style as { properties?: unknown } | null | undefined)?.properties ?? {}) as Record<string, unknown>;
  const arrow = (v: unknown, none: boolean): boolean => (typeof v === 'string' && v.startsWith('org.xmind.arrowShape.') ? v !== 'org.xmind.arrowShape.none' : none);
  const c = p['line-color'];
  return { arrows: [arrow(p['arrow-begin-class'], false), arrow(p['arrow-end-class'], true)], colour: typeof c === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) ? c : null };
}

/**
 * [lines] as they are drawn: dashed ones between the same two things are one, with how many they are; the others between the same
 * two run beside each other. A line with both its ends in one thing is left out.
 */
export function joined(lines: readonly Connector[]): Connector[] {
  const out: Connector[] = [], pairs = new Map<string, Connector[]>();
  for (const l of lines) {
    if (l.from.id === l.to.id) continue;
    const pair = JSON.stringify([l.from.id, l.to.id].sort()), beside = pairs.get(pair) ?? [];
    const one = l.dashed ? beside.find((c) => c.dashed) : undefined;
    if (one) {
      const same = one.from.id === l.from.id;
      one.count += l.count;
      one.arrows = [one.arrows[0] || l.arrows[same ? 0 : 1], one.arrows[1] || l.arrows[same ? 1 : 0]];
      if (one.colour !== l.colour) one.colour = null;
      continue;
    }
    const c = { ...l };
    out.push(c);
    pairs.set(pair, [...beside, c]);
  }
  for (const beside of pairs.values()) beside.forEach((c, i) => { c.lane = i - (beside.length - 1) / 2; });
  return out;
}

/** The lines of [sheet] to draw, in the order of the file. */
export function connectorsIn(sheet: RawSheet, s: InSight): Connector[] {
  const lines = linesOf(sheet);
  if (lines.length === 0) return [];
  const find = finder(s), out: Connector[] = [], keys = new Set<string>();
  for (const l of lines) {
    if (typeof l.end1Id !== 'string' || typeof l.end2Id !== 'string') continue;
    const from = find(l.end1Id), to = from && find(l.end2Id);
    if (!from || !to) continue;
    // (Two lines of one id, in a damaged file, are two.)
    let key = lineKey(l);
    while (keys.has(key)) key += "'";
    keys.add(key);
    out.push({ key, from, to, dashed: from.inside || to.inside, words: typeof l.title === 'string' ? l.title.replace(/\s+/g, ' ').trim() : '', count: 1, ...lookOf(l), lane: 0 });
  }
  return joined(out);
}
