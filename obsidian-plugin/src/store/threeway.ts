// Choosing between two versions of one thing that were both made from a third: a value, a list of ids in order, a list of
// items with ids, and the fields of a Node that need more than that. Used for the Nodes of a map (store/merge.ts) and for
// what a map keeps for the lines of an .md (store/mergekeep.ts), so a card is merged the same way in both. A pure calculation.

import { ENDS_KEY } from '../doorkey';
import { isTagList, mergeTagLists } from '../tags';
import { DOC_KEY } from '../dockey';
import { isSpanList, mergeSpans } from '../spans';

export type Side = 'mine' | 'theirs';

/** JSON with keys sorted, so two equal values compare equal whatever order their keys were written in. */
export function canon(v: unknown): string {
  if (v === undefined) return '\u0000none';
  return JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, (x as Record<string, unknown>)[k]]))
    : x));
}

/** Three-way choice for one value: [clash] is called when both sides changed it differently (the later side wins). */
export function pick<T>(base: T | undefined, mine: T | undefined, theirs: T | undefined, later: Side, clash: () => void): T | undefined {
  const b = canon(base), m = canon(mine), t = canon(theirs);
  if (m === t) return mine;
  if (m === b) return theirs;
  if (t === b) return mine;
  clash();
  return later === 'mine' ? mine : theirs;
}

export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Without what a side last saw in the .md the Node shows (dockey.ts `seen`): the file itself says what is in it, so that alone is no change. */
export const unseen = (v: unknown): unknown => (isObject(v) ? { ...v, seen: undefined } : v);

/** The .md a Node shows, three ways (undefined: it shows none). */
export function pickDoc(base: unknown, mine: unknown, theirs: unknown, later: Side, clash: () => void): unknown {
  const b = canon(unseen(base)), m = canon(unseen(mine)), t = canon(unseen(theirs));
  if (m === t) return pick(base, mine, theirs, later, () => {});
  if (m === b) return theirs;
  if (t === b) return mine;
  clash();
  return later === 'mine' ? mine : theirs;
}

/** Is there a Node [id] on that side? */
export type Has = Record<Side, (id: string) => boolean>;

/** The frames or the summaries over a Node's children, three ways: each on its own (spans.ts). */
function pickSpans(base: unknown, mine: unknown, theirs: unknown, later: Side, clash: () => void, has: Has): unknown {
  if (canon(mine) === canon(theirs)) return mine;
  const one = (b: unknown, m: unknown, t: unknown): unknown => pick(b, m, t, later, clash);
  const all = mergeSpans(base, mine, theirs, later, one, (a, b) => canon(a) === canon(b), has);
  if (all === null) return one(base, mine, theirs);
  return all.length > 0 ? all : undefined;
}

/** What went behind a door, three ways: a set. What a side took back is there no more, what a side added is. */
function pickEnds(base: unknown, mine: unknown, theirs: unknown, later: Side): unknown {
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const [b, m, t] = [base, mine, theirs].map((v) => new Set(list(v)));
  const first = later === 'mine' ? mine : theirs, second = later === 'mine' ? theirs : mine;
  const out = [...new Set([...list(first), ...list(second)])].filter((id) => (m.has(id) && t.has(id)) || !b.has(id));
  return out.length > 0 ? out : undefined;
}

/** Field [k] of a Node, three ways. */
export function pickField(k: string, base: unknown, mine: unknown, theirs: unknown, later: Side, clash: () => void, has: Has): unknown {
  if (isSpanList(k)) return pickSpans(base, mine, theirs, later, clash, has);
  if (k === DOC_KEY) return pickDoc(base, mine, theirs, later, clash);
  // Tags (`labels`) changed on both sides: a set, so two devices that each added a tag keep both (no clash). Anything else: the usual way.
  // (A list only one side changed is taken as it is, so nothing is reordered.)
  if (k === 'labels' && isTagList(base) && isTagList(mine) && isTagList(theirs) && canon(mine) !== canon(base) && canon(theirs) !== canon(base) && canon(mine) !== canon(theirs)) return mergeTagLists(base, mine, theirs, later);
  if (k === ENDS_KEY) return pickEnds(base, mine, theirs, later);
  return pick(base, mine, theirs, later, clash);
}

/**
 * The ids [keep] in order, from the lists that have only such: the side that reordered them (the later one if both did),
 * then the ones that list does not have, before the one they come before on their own side.
 */
export function mergeOrder(b: string[], m: string[], t: string[], later: Side, keep: ReadonlySet<string>): string[] {
  const same = (x: string[], y: string[]): boolean => x.join('\u0000') === y.join('\u0000');
  const common = (x: string[], y: string[]): string[] => { const there = new Set(y); return x.filter((id) => there.has(id)); };
  // Compare the order of what both have, so an added or removed Node is not read as a reorder.
  const reorderedM = !same(common(b, m), common(m, b));
  const reorderedT = !same(common(b, t), common(t, b));
  const from = reorderedM && !reorderedT ? m : reorderedT && !reorderedM ? t : later === 'mine' ? m : t;
  const out = [...from], has = new Set(out);
  for (const side of [m, t, b]) {
    side.forEach((id, i) => {
      if (has.has(id)) return;
      // Before the Node it comes before on its own side (at the end if none), so Nodes added at the same
      // spot on both sides sit side by side, and an added last Node stays last.
      const after = side.slice(i + 1).find((x) => has.has(x));
      out.splice(after === undefined ? out.length : out.indexOf(after), 0, id);
      has.add(id);
    });
  }
  for (const id of keep) if (!has.has(id)) out.push(id); // moved here from a list neither side had
  return out;
}

/** A list of items with ids (Sprints, relationships): each item chosen three ways, in the later side's order. */
export function mergeById(base: unknown[] | undefined, mine: unknown[], theirs: unknown[], later: Side, clash: () => void): unknown[] {
  const idOf = (x: unknown): string => String((x as { id: unknown }).id);
  const map = (xs: unknown[] | undefined): Map<string, unknown> => new Map((xs ?? []).map((x) => [idOf(x), x]));
  const B = map(base), M = map(mine), T = map(theirs);
  const first = later === 'mine' ? mine : theirs, second = later === 'mine' ? theirs : mine;
  const out: unknown[] = [];
  for (const x of [...first, ...second]) {
    const id = idOf(x);
    if (out.some((y) => idOf(y) === id)) continue;
    const inM = M.has(id), inT = T.has(id);
    if (!inM || !inT) {
      // On one side only: new there (kept), or deleted on the other (kept only if it changed since the base).
      const one = (inM ? M : T).get(id);
      if (!B.has(id) || canon(B.get(id)) !== canon(one)) out.push(one);
      continue;
    }
    const v = pick(B.get(id), M.get(id), T.get(id), later, clash);
    if (v !== undefined) out.push(v);
  }
  return out;
}

/** Is [v] a list of items with ids (and not empty)? */
export const keyed = (v: unknown): v is unknown[] => Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === 'object' && 'id' in (x as object));
