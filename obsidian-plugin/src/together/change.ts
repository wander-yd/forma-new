// What one change of a space that is edited together says (docs/design/edit-together.md §4, ET1): which Node, which part of
// it, and the new value; or a Node added, moved or deleted. Never a whole map. The room puts the changes of everybody in
// one order and gives each a number; every device does the same in that order (together/room.ts), so all end up the same.
//
// The map meant here is the clean copy (share/copy.ts), not the owner's own: its Nodes are in three lists, every id is
// there once, and nothing private is in it. Only calculates.

import type { RawTopic } from '../xmind';

export type Json = Record<string, unknown>;
export type List = 'attached' | 'detached' | 'summary';
export const LISTS: readonly List[] = ['attached', 'detached', 'summary'];

/** Where a Node hangs: under [p], in its list [l], between two Nodes (null: there is none on that side). When [after] is gone by then, [before] says it. */
export interface Place { p: string; l: List; after: string | null; before: string | null }

export type Op =
  /**
   * Part [at] of Node [id] ('': of the sheet) is [v] now; no [v]: it is not there any more. What [at] can say: SHAPES.
   * [after]: a new item or word of a list comes after that one (null: first); not said, or gone: at the end.
   */
  | { k: 'set'; id: string; at: readonly string[]; v?: unknown; after?: string | null }
  /** The items or words [ids] of list [at] of Node [id] are in this order now. It adds none and takes none away. */
  | { k: 'order'; id: string; at: readonly [string]; ids: readonly string[] }
  /** A new Node with fields [f]. Its children come as their own. */
  | ({ k: 'put'; id: string; f: Json } & Place)
  | ({ k: 'move'; id: string } & Place)
  /** Node [id] and all that is under it. */
  | { k: 'del'; id: string };

/** What one device did in one go. */
export interface Change {
  /** The device that did it, one open space of one person: undo and "changed by somebody else" go by it. The room says who, not the sender. */
  by: string;
  /** The how manyth change of that device it is, so one sent twice is known. Never used twice. */
  c: number;
  /** The [c] of the change of that device just before it; not said: it is the first. The room takes it only when that was the last one it took of the device. */
  prev?: number;
  /** The last number the device had when it was made: what came after it, it did not know of. */
  seen: number;
  ops: readonly Op[];
}
export interface Numbered extends Change { n: number }

/**
 * How finely a field is told, so that two people who change two things of it both keep theirs:
 * 'parts': an object, each of its fields on its own ([field, part]); 'loose': the same, and no object is as good as an empty one;
 * 'items': a list of things with ids, each on its own ([field, id] or [field, id, part]); 'words': a list of words, a set ([field, word], true).
 * The Nodes a Boundary or summary is round (MEMBERS) are a set too: [field, id, MEMBERS, Node]; its range is counted from them, so nobody says it.
 * Both lists are never told as a whole, so nobody's item goes with another one's: a new order is told on its own (order).
 * A field that is not here goes as a whole ([field]). Every device must have the same table: it is part of the rules of a room.
 */
export const SHAPES: Readonly<Record<string, 'parts' | 'loose' | 'items' | 'words'>> = {
  formaTask: 'loose',
  formaKanban: 'parts', formaGantt: 'parts', formaFrame: 'parts', formaView: 'parts', formaSprintBox: 'parts',
  boundaries: 'items', summaries: 'items', relationships: 'items', formaSprints: 'items',
  labels: 'words',
};
export const shapeOf = (key: string): 'parts' | 'loose' | 'items' | 'words' | undefined => (Object.prototype.hasOwnProperty.call(SHAPES, key) ? SHAPES[key] : undefined);

/** The field of a Boundary or summary with the ids of its Nodes (spans.ts); in no order here. */
export const MEMBERS = 'formaIds';

/** Not fields: what a Node is and what hangs on it is said by put, move and del. */
export const NO_FIELD: ReadonlySet<string> = new Set(['id', 'children', 'rootTopic', '__proto__']);

export const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
export const kidsOf = (t: RawTopic, l: List): readonly RawTopic[] => { const v = t.children?.[l]; return Array.isArray(v) ? (v as RawTopic[]) : []; };

/** Do [a] and [b] say the same, whatever order their keys are in? (A key that is undefined is not there.) */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const x = a as Json, y = b as Json;
  for (const k of Object.keys(x)) if (!same(x[k], y[k])) return false;
  for (const k of Object.keys(y)) if (y[k] !== undefined && x[k] === undefined) return false;
  return true;
}

/** The same for the fields of a Node or a part of them, whatever the order of what a Boundary or summary is round, and its numbers (they are counted from it). */
export function alike(a: unknown, b: unknown): boolean {
  const bare = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.some((x) => isObject(x) && Array.isArray(x[MEMBERS])) ? v.map(bare) : v;
    if (!isObject(v) || !Array.isArray(v[MEMBERS])) return v;
    const { range: _range, ...rest } = v;
    return { ...rest, [MEMBERS]: [...(v[MEMBERS] as unknown[])].sort() };
  };
  const each = (v: unknown): unknown => (isObject(v) && !Array.isArray(v[MEMBERS]) ? { ...v, ...(v.boundaries ? { boundaries: bare(v.boundaries) } : {}), ...(v.summaries ? { summaries: bare(v.summaries) } : {}) } : bare(v));
  return same(each(a), each(b));
}

/** The list [v] with [x] in it, or without. */
export const withOne = (v: unknown, x: string, there: boolean): string[] => { const list = Array.isArray(v) ? (v as string[]) : []; return there ? (list.includes(x) ? list : [...list, x]) : list.filter((y) => y !== x); };

/**
 * The list [v] of 'items' or 'words' in field [key] of [holder] as a room has it: each item with an id of its own, each word once; undefined when nothing is in it.
 * An item without an id (of another tool) or with one that is there already gets one from what it is about: the same on every device, and the same after its words changed.
 */
export function listOf(key: string, v: unknown, holder: string): unknown[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: unknown[] = [], had = new Set<unknown>();
  let clean = true;
  for (const x of v as unknown[]) {
    if (shapeOf(key) === 'words' ? typeof x !== 'string' || had.has(x) : !isObject(x)) { clean = false; continue; }
    if (!isObject(x)) { had.add(x); out.push(x); continue; }
    let { id } = x;
    if (typeof id !== 'string' || had.has(id)) {
      clean = false;
      const about = JSON.stringify([holder, x.end1Id ?? x.topicId ?? (Array.isArray(x[MEMBERS]) ? (x[MEMBERS] as unknown[])[0] : x.range), x.end2Id]);
      for (let i = 0; typeof id !== 'string' || had.has(id); i++) id = `${key} ${about} ${i}`;
    }
    had.add(id);
    out.push(id === x.id ? x : { ...x, id });
  }
  return out.length === 0 ? undefined : clean ? (v as unknown[]) : out;
}
const LISTED = Object.keys(SHAPES).filter((k) => SHAPES[k] === 'items' || SHAPES[k] === 'words');
/** The fields [t] of [holder] with their lists as listOf() has them. Changes [t]. */
export function listed<T extends object>(t: T, holder: string): T {
  const f = t as Json;
  for (const k of LISTED) if (f[k] !== undefined) { const v = listOf(k, f[k], holder); if (v === undefined) delete f[k]; else f[k] = v; }
  return t;
}
/** What an item or word of such a list is called. */
export const nameOf = (x: unknown): unknown => (isObject(x) ? x.id : x);

/** The words of a list field; null when it is no set of words. No field: none. */
export function wordsIn(v: unknown): Set<string> | null {
  if (v === undefined) return new Set();
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return null;
  const out = new Set<string>(v);
  return out.size === v.length ? out : null;
}

/** So many Nodes can hang under each other, and so deep can a value be: more than anybody makes, and few enough for every walk along them, also on a phone. */
export const DEEPEST = 200;
/** How many Nodes hang under each other in [t], with itself. */
export const tall = (t: RawTopic): number => 1 + LISTS.reduce((n, l) => kidsOf(t, l).reduce((m, x) => Math.max(m, tall(x)), n), 0);
const shallow = (v: unknown, left = DEEPEST): boolean => typeof v !== 'object' || v === null || (left > 0 && Object.values(v).every((x) => shallow(x, left - 1)));

/** Can [op] be read? What comes in from somebody else can be anything. */
export function isOp(op: unknown): op is Op {
  if (!isObject(op) || typeof op.id !== 'string') return false;
  const none = (v: unknown): boolean => v === null || typeof v === 'string', place = typeof op.p === 'string' && LISTS.includes(op.l as List) && none(op.after) && none(op.before);
  switch (op.k) {
    case 'set': return Array.isArray(op.at) && op.at.length > 0 && op.at.every((x) => typeof x === 'string') && (op.after === undefined || none(op.after)) && shallow(op.v);
    case 'order': return Array.isArray(op.at) && op.at.length === 1 && LISTED.includes(op.at[0] as string) && Array.isArray(op.ids) && op.ids.every((x) => typeof x === 'string');
    case 'put': return place && isObject(op.f) && shallow(op.f);
    case 'move': return place;
    default: return op.k === 'del';
  }
}

/** The fields with Boundaries and summaries. */
export const ROUNDS = ['boundaries', 'summaries'] as const;
export const isRound = (key: string): boolean => (ROUNDS as readonly string[]).includes(key);

/** The fields of a Node or the sheet, without what is no field. */
export function fieldsOf(t: Json): Json {
  const out: Json = {};
  for (const k of Object.keys(t)) if (!NO_FIELD.has(k) && t[k] !== undefined) out[k] = t[k];
  return out;
}

/** What part [at] of [t] is now; undefined: not there. */
export function partOf(t: Json, at: readonly string[]): unknown {
  const v = t[at[0]];
  if (at.length === 1 || v === undefined) return v;
  const shape = shapeOf(at[0]);
  if (shape === 'words') return Array.isArray(v) && v.includes(at[1]) ? true : undefined;
  if (shape !== 'items') return isObject(v) ? v[at[1]] : undefined;
  const item = Array.isArray(v) ? (v as unknown[]).find((x): x is Json => isObject(x) && x.id === at[1]) : undefined;
  if (at.length === 2 || !item) return item;
  const x = item[at[2]];
  return at.length === 3 ? x : Array.isArray(x) && x.includes(at[3]) ? true : undefined;
}
