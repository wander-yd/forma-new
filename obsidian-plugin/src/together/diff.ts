// The change that makes one version of a map into the next (docs/design/edit-together.md §4, ET1). The hundreds of
// commands that change a map say nothing about it: the two versions are compared. They are snapshots (store/snapshot.ts),
// in which what did not change is the very same object, so only what changed is looked at, whatever the size of the map.
//
// What goes because a Node is deleted, or put under another one (a line to it, its place in a Boundary, a Boundary with
// nothing left in it), is not said: the room does that itself, so that it stays when the Node does (room.ts).
// A pure calculation.

import type { RawSheet, RawTopic } from '../xmind';
import { bracketsOn } from '../connectors';
import { isNoteBox } from '../note/model';
import { type Json, type List, type Op, type Place, LISTS, MEMBERS, NO_FIELD, fieldsOf, isObject, itemsIn, kidsOf, same, shapeOf, wordsIn } from './change';

/** A Node of one version, where it hangs there. */
interface At { t: RawTopic; p: string | null; l: List | null }

/** The words of a note box: one text, that the file has in two fields. */
export const WORDS: readonly string[] = ['title', 'notes'];

/** What [a] has to go through to become [b]: apply(a, diff(a, b)) reads as [b] does. Two versions of one map: it has one central Node. */
export function diff(a: RawSheet, b: RawSheet): Op[] {
  if (a.rootTopic.id !== b.rootTopic.id) throw new Error('together: not the same map');
  const ops: Op[] = [];
  if (a === b) return ops;
  const { dels, ends } = a.rootTopic !== b.rootTopic ? nodes(a.rootTopic, b.rootTopic, ops) : { dels: [], ends: new Set<unknown>() };
  fields('', a, b, ops, { goes: (key, line) => key === 'relationships' && (ends.has(line.end1Id) || ends.has(line.end2Id)) });
  return [...ops, ...dels];
}

/** The changes of the Nodes. [dels]: to be done last; [ends]: what a line can end at that goes with them. */
function nodes(a: RawTopic, b: RawTopic, ops: Op[]): { dels: Op[]; ends: Set<unknown> } {
  // Every Node that is not the same object in both, and all that is under one that is in another list now. A parent comes before what is under it.
  const was = new Map<string, At>([[a.id, { t: a, p: null, l: null }]]), now = new Map<string, At>([[b.id, { t: b, p: null, l: null }]]);
  const whole = (into: Map<string, At>, t: RawTopic, p: string, l: List): void => { into.set(t.id, { t, p, l }); for (const k of LISTS) for (const c of kidsOf(t, k)) whole(into, c, t.id, k); };
  const pair = (x: RawTopic, y: RawTopic): void => {
    for (const l of LISTS) {
      const xs = kidsOf(x, l), ys = kidsOf(y, l);
      if (xs === ys) continue;
      const old = new Map(xs.map((c) => [c.id, c])), next = new Set(ys.map((c) => c.id));
      for (const c of xs) if (!next.has(c.id)) whole(was, c, x.id, l);
      for (const c of ys) {
        const o = old.get(c.id);
        if (o === undefined) whole(now, c, y.id, l);
        else if (o !== c) { was.set(c.id, { t: o, p: x.id, l }); now.set(c.id, { t: c, p: y.id, l }); pair(o, c); }
      }
    }
  };
  pair(a, b);

  // New and moved Nodes, list by list from the top down: the one before it is in its place by then, and so is its parent (no Node is ever put under itself).
  for (const [id, { t }] of now) {
    const from = was.get(id)?.t;
    for (const l of LISTS) {
      const ys = kidsOf(t, l), xs = from ? kidsOf(from, l) : [];
      if (xs === ys) continue;
      const here = new Set(xs.map((c) => c.id)), stay = staying([...here], ys.map((c) => c.id));
      ys.forEach((c, i) => {
        if (stay.has(c.id)) return;
        const place: Place = { p: id, l, after: ys[i - 1]?.id ?? null, before: ys[i + 1]?.id ?? null };
        // (One that is the same object, only further on in this list, is not in [was].)
        ops.push(was.has(c.id) || here.has(c.id) ? { k: 'move', id: c.id, ...place } : { k: 'put', id: c.id, f: fieldsOf(c), ...place });
      });
    }
  }
  const ends = new Set<unknown>();
  for (const [id, { t, p, l }] of now) {
    const o = was.get(id);
    if (!o || o.t === t) continue;
    // A note box is one text: who changes a word of it says all of it, so that two texts are never mixed.
    const box = isNoteBox(t, l === 'detached' && p === b.id) || isNoteBox(o.t, o.l === 'detached' && o.p === a.id);
    const kids = new Set(kidsOf(t, 'attached').map((c) => c.id));
    const topics = new Set(kidsOf(t, 'summary').map((c) => c.id));
    fields(id, o.t, t, ops, { box, kids, goes: (_, e) => {
      const ids = Array.isArray(e[MEMBERS]) ? (e[MEMBERS] as unknown[]) : [];
      const out = (typeof e.topicId === 'string' && !topics.has(e.topicId)) || (ids.length > 0 && !ids.some((x) => kids.has(x as string)));
      if (out) ends.add(e.id);
      return out;
    } });
  }
  const dels: Op[] = [];
  for (const [id, { t, p }] of was) if (!now.has(id)) {
    ends.add(id);
    for (const x of bracketsOn(t)) ends.add(x);
    if (p === null || !was.has(p) || now.has(p)) dels.push({ k: 'del', id });
  }
  // (A Boundary that went along with its Nodes is still there.)
  for (const { t } of now.values()) for (const x of bracketsOn(t)) ends.delete(x);
  return { dels, ends };
}

/** The Nodes of the list [xs] that need not be moved to make it [ys]: the longest run of them that is in the same order in both. */
function staying(xs: readonly string[], ys: readonly string[]): Set<string> {
  const at = new Map(xs.map((id, i) => [id, i])), both = ys.filter((id) => at.has(id)), seq = both.map((id) => at.get(id)!);
  if (seq.every((v, i) => i === 0 || seq[i - 1] < v)) return new Set(both);
  // (Patience: tails[n] is the end of the best run of n + 1.)
  const tails: number[] = [], prev: number[] = [];
  seq.forEach((v, i) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (seq[tails[m]] < v) lo = m + 1; else hi = m; }
    prev[i] = lo > 0 ? tails[lo - 1] : -1;
    tails[lo] = i;
  });
  const out = new Set<string>();
  for (let i = tails[tails.length - 1]; i >= 0; i = prev[i]) out.add(both[i]);
  return out;
}

interface Known {
  /** It is a note box. */
  box?: boolean;
  /** What hangs under it now. */
  kids?: ReadonlySet<string>;
  /** Item [e] of field [key] is not there any more: does it go because of Nodes that did? */
  goes(key: string, e: Json): boolean;
}

/** What changed of the fields of [id]. */
function fields(id: string, a: Json, b: Json, ops: Op[], { box = false, kids, goes }: Known): void {
  const set = (at: readonly string[], v: unknown, after?: { after: string | null }): void => { ops.push(v === undefined ? { k: 'set', id, at } : { k: 'set', id, at, v, ...after }); };
  /** Where [x], new in the list [to], is there: said only when one that was there before comes after it. */
  const spot = (x: string, to: readonly string[], had: { has(x: string): boolean }): { after: string | null } | undefined => { const i = to.indexOf(x); return to.slice(i + 1).some((y) => had.has(y)) ? { after: to[i - 1] ?? null } : undefined; };
  /** Each part of [x] that is another in [y]. */
  const parts = (at: readonly string[], x: Json, y: Json): void => {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
      if (same(x[k], y[k]) || (k === 'range' && Array.isArray(y[MEMBERS]))) continue;
      const p = at.length === 2 && k === MEMBERS ? wordsIn(x[k]) : null, q = p && wordsIn(y[k]);
      if (!p || !q || q.size === 0) { set([...at, k], y[k]); continue; }
      for (const w of p) if (!q.has(w) && kids?.has(w)) set([...at, k, w], undefined);
      for (const w of q) if (!p.has(w)) set([...at, k, w], true);
    }
  };
  const text = box && WORDS.some((k) => !same(a[k], b[k]));
  if (text) for (const k of WORDS) set([k], b[k]);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k], y = b[k];
    if (NO_FIELD.has(k) || (text && WORDS.includes(k)) || same(x, y)) continue;
    switch (shapeOf(k)) {
      case 'loose': case 'parts': {
        const loose = shapeOf(k) === 'loose', [p, q] = [x, y].map((v) => (v === undefined && loose ? {} : v));
        // (An empty one that is there cannot be told from none by its parts.)
        if (isObject(p) && isObject(q) && !(loose && [x, y].some((v) => isObject(v) && Object.keys(v).length === 0))) { parts([k], p, q); continue; }
        break;
      }
      case 'items': {
        // (One without an id, of another tool, is let be while it is as it was, or went with its Nodes.)
        const ided = (v: unknown, yes: boolean): unknown => (Array.isArray(v) ? (v as unknown[]).filter((e) => (isObject(e) && typeof e.id === 'string') === yes) : v), rest = ided(y ?? [], false) as Json[];
        const p = same((ided(x ?? [], false) as Json[]).filter((e) => rest.some((o) => same(o, e)) || !isObject(e) || !goes(k, e)), rest) ? itemsIn(ided(x, true)) : null, q = itemsIn(ided(y, true));
        // (An empty list is as good as none.)
        if (!p || !q || !inOrder([...p.keys()], [...q.keys()])) break;
        for (const [i, e] of p) if (!q.has(i) && !goes(k, e)) set([k, i], undefined);
        for (const [i, v] of q) { const o = p.get(i); if (!o) set([k, i], v, spot(i, [...q.keys()], p)); else parts([k, i], o, v); }
        continue;
      }
      case 'words': {
        const p = wordsIn(x), q = wordsIn(y);
        if (!p || !q || (y !== undefined && q.size === 0) || !inOrder([...p], [...q])) break;
        for (const w of p) if (!q.has(w)) set([k, w], undefined);
        for (const w of q) if (!p.has(w)) set([k, w], true, spot(w, [...q], p));
        continue;
      }
      default:
    }
    set([k], y);
  }
}

/** Are those that are in both [from] and [to] in the same order? */
function inOrder(from: readonly string[], to: readonly string[]): boolean {
  const next = new Set(to), had = new Set(from), kept = to.filter((x) => had.has(x));
  return from.filter((x) => next.has(x)).every((x, i) => x === kept[i]);
}
