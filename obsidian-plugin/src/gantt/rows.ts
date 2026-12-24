// The rows of a Gantt (docs/design/planner-levels.md section 7, G1): the Node it shows first, then its branch in map order, a
// level under a level, each with its bar. A solid bar has exact days; a striped one says "some time in" a period; a Node with no
// time of its own has the span of what is under it, worked out and never stored. Reference material is no task and has no row,
// as on a board. Only calculates.
import { type RawTopic, attached, detachedOf } from '../xmind';
import { isFreeFrame } from '../framekey';
import { DIRECT_COLOUR, branchColour, colourIndexes } from '../core/colours';
import { type Span, type When, branchDays, daysOf, whenLabel, whenOf } from '../when';
import { isReference, rolledStatus } from '../board/model';
import { childPicture } from '../attach/free';
import { baseName } from '../attach/embed';
import { hasFileKey } from '../filekey';
import { isViewBox } from '../viewbox';
import { plainTitle } from '../note/words';

export interface Bar {
  /** 'exact': these days. 'loose': some time in the period. 'span': the days of what is under it. */
  kind: 'exact' | 'loose' | 'span';
  days: Span;
  /** The words of its time: "9 – 20 Aug"; the days a span covers. */
  label: string;
  /** Longer words, for where there is room: "some time in Q3 2027". */
  long: string;
}

export interface Row {
  id: string;
  /** 0 for the Node the Gantt shows. */
  depth: number;
  name: string;
  /** It has rows under it, drawn or folded. */
  parent: boolean;
  folded: boolean;
  done: boolean;
  bar: Bar | null;
  /** It is a Node that can have a time (not the central Node, nor a picture). */
  timed: boolean;
  /** Its colour on the map (its branch's). */
  colour: string;
}

/** Node [id] with the time [when] it would get. */
export interface Moved { id: string; when: When | null }

export interface RowInput {
  /** The central Node of the map: it takes no time. */
  root: string;
  today: string;
  /** What was folded or unfolded by hand in this Gantt; else a branch is folded as it is on the map. */
  folded: ReadonlyMap<string, boolean>;
  /** Only the first level is open, but for what [folded] says (isLarge). */
  large?: boolean;
  /** A bar that is being dragged: the time it has meanwhile. */
  moved?: Moved | null;
  colours: RowColours;
}

/** A Gantt with more rows than this starts with only the first level open (a whole map would be a wall of rows). */
export const MANY_ROWS = 120;

const nameOf = (t: RawTopic): string => {
  const picture = childPicture(t);
  return picture ? baseName(picture.target) : plainTitle(t.title ?? '').split('\n')[0].trim() || 'Untitled';
};

/** The Nodes under [t] that have a row (what floats in a file behind a door is under the door: its boxes are no tasks). */
const listed = (t: RawTopic): RawTopic[] => attached(t).filter((c) => !isReference(c) && !hasFileKey(c) && !isViewBox(c));

const count = (t: RawTopic): number => listed(t).reduce((n, c) => n + 1 + count(c), 0);

/**
 * Does the Gantt that shows [scope] open with only its first level? [was] is what was said the last time it was laid out
 * (null: never): one that is open stays as it is when a Node more is added, unless it becomes twice that long (a file behind
 * a door that was read in).
 */
export const isLarge = (scope: RawTopic, was: boolean | null): boolean => was === true || count(scope) > (was === null ? MANY_ROWS : 2 * MANY_ROWS);

/** Can Node [t] have a time in a Gantt (as whenmarks.ts takesWhen says it)? Not the central Node, Reference material or a picture. */
const takesTime = (root: string, t: RawTopic): boolean => t.id !== root && !isReference(t) && !hasFileKey(t) && childPicture(t) === null;

/** The time of a Node as it is, but for the one that is being dragged. */
export const timeWith = (moved: Moved | null | undefined) => (t: RawTopic): When | null => (moved?.id === t.id ? moved.when : whenOf(t));

/** The rows of the Gantt that shows [scope]. */
export function ganttRows(scope: RawTopic, input: RowInput): Row[] {
  const timeOf = timeWith(input.moved), large = input.large ?? false;
  const time = (t: RawTopic): When | null => (takesTime(input.root, t) ? timeOf(t) : null);
  const out: Row[] = [];
  const add = (t: RawTopic, depth: number, colour: string): void => {
    const under = listed(t);
    const folded = under.length > 0 && (input.folded.get(t.id) ?? (depth > 0 && (large || t.branch === 'folded')));
    out.push({ id: t.id, depth, name: nameOf(t), parent: under.length > 0, folded, done: t.id !== input.root && rolledStatus(t) === 'done', bar: barOf(t, time, input.today), timed: takesTime(input.root, t), colour });
    if (!folded) for (const c of under) add(c, depth + 1, (depth === 0 ? input.colours.each?.get(c.id) : null) ?? colour);
  };
  add(scope, 0, input.colours.own);
  return out;
}

/** The colours of a Gantt's rows: [own] for all of them, or, where the Node's branches differ, one for [each] of them. */
export interface RowColours { own: string; each: ReadonlyMap<string, string> | null }

/**
 * The colours the map draws the branch of Node [id] in (space/render.ts colourOf): the central Node's branches and those of a
 * Node on the space by itself each have their own; any other Node has the one of the branch it is in.
 */
export function rowColours(root: RawTopic, id: string): RowColours {
  const ofKids = (t: RawTopic): Map<string, string> => {
    const kids = attached(t), at = colourIndexes(kids);
    return new Map(kids.map((c, i) => [c.id, branchColour(at[i])]));
  };
  const has = (t: RawTopic): boolean => t.id === id || attached(t).some(has);
  const tops = detachedOf(root).filter((t) => !isFreeFrame(t)), at = colourIndexes(tops);
  for (const [top, own] of [[root, DIRECT_COLOUR], ...tops.map((t, i) => [t, branchColour(at[i])])] as [RawTopic, string][]) {
    if (top.id === id) return { own, each: ofKids(top) };
    const branch = attached(top).find(has);
    if (branch) return { own: ofKids(top).get(branch.id)!, each: null };
  }
  return { own: DIRECT_COLOUR, each: null };
}

function barOf(t: RawTopic, time: (t: RawTopic) => When | null, today: string): Bar | null {
  const own = time(t);
  if (own) {
    const label = whenLabel(own, today), loose = 'in' in own;
    return { kind: loose ? 'loose' : 'exact', days: daysOf(own), label, long: loose ? `some time in ${label}` : label };
  }
  const days = branchDays(t, time, listed);
  if (!days) return null;
  const label = whenLabel(days, today);
  return { kind: 'span', days, label, long: label };
}

/** The days that [rows] cover together (where the Gantt opens), or null when none has a time. */
export function rowsDays(rows: readonly Row[]): Span | null {
  const all = rows.flatMap((r) => (r.bar ? [r.bar.days] : []));
  if (all.length === 0) return null;
  return all.reduce((a, b) => ({ start: a.start < b.start ? a.start : b.start, end: a.end > b.end ? a.end : b.end }));
}
