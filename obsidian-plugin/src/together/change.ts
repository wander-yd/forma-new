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
  /** Part [at] of Node [id] ('': of the sheet) is [v] now; no [v]: it is not there any more. What [at] can say: SHAPES. */
  | { k: 'set'; id: string; at: readonly string[]; v?: unknown }
  /** A new Node with fields [f]. Its children come as their own. */
  | ({ k: 'put'; id: string; f: Json } & Place)
  | ({ k: 'move'; id: string } & Place)
  /** Node [id] and all that is under it. */
  | { k: 'del'; id: string };

/** What one device did in one go. */
export interface Change {
  /** The device that did it, one open space of one person: undo and "changed by somebody else" go by it. The room says who, not the sender. */
  by: string;
  /** The how manyth change of that device it is, so one sent twice is known. */
  c: number;
  /** The last number the device had when it was made: what came after it, it did not know of. */
  seen: number;
  ops: readonly Op[];
}
export interface Numbered extends Change { n: number }

/**
 * How finely a field is told, so that two people who change two things of it both keep theirs:
 * 'parts': an object, each of its fields on its own ([field, part]); 'loose': the same, and no object is as good as an empty one;
 * 'items': a list of things with ids, each on its own ([field, id] or [field, id, part]); 'words': a list of words, a set ([field, word], true).
 * A field that is not here goes as a whole ([field]). Every device must have the same table: it is part of the rules of a room.
 */
export const SHAPES: Readonly<Record<string, 'parts' | 'loose' | 'items' | 'words'>> = {
  formaTask: 'loose',
  formaKanban: 'parts', formaGantt: 'parts', formaFrame: 'parts', formaView: 'parts', formaSprintBox: 'parts',
  boundaries: 'items', summaries: 'items', relationships: 'items', formaSprints: 'items',
  labels: 'words',
};
export const shapeOf = (key: string): 'parts' | 'loose' | 'items' | 'words' | undefined => (Object.prototype.hasOwnProperty.call(SHAPES, key) ? SHAPES[key] : undefined);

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

/** The items of a list field when each can be told by its id; null when not (one without an id, or two with the same). No field: none. */
export function itemsIn(v: unknown): Map<string, Json> | null {
  if (v === undefined) return new Map();
  if (!Array.isArray(v)) return null;
  const out = new Map<string, Json>();
  for (const x of v) { if (!isObject(x) || typeof x.id !== 'string' || out.has(x.id)) return null; out.set(x.id, x); }
  return out;
}
/** The words of a list field; null when it is no set of words. No field: none. */
export function wordsIn(v: unknown): Set<string> | null {
  if (v === undefined) return new Set();
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return null;
  const out = new Set<string>(v);
  return out.size === v.length ? out : null;
}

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
  return at.length === 2 || !item ? item : item[at[2]];
}
