// A change made on the joined read of the master map, written back to the files its Nodes live in (docs/design/
// master-behind-doors.md §4.1, §5, LV4c). A card's edit runs on a copy of the joined read (it needs the whole picture: the
// master map's Sprints, the Nodes above a card behind a door); what differs after it is cut into the part of each file,
// each Node's change going to the file it lives in. A change that would take a Node from one file into another (a drag
// that makes a Node of the master map a subtask of a card in RA) is refused whole: moves between files are Move to its
// own file / Bring back only. Each file then gets its part as plain steps (set these fields, this list of children is
// now that), checked against the file as it is when written. The same steps, made from the file before and after, take
// the change back (Undo on the notice): only while what it changed is still as it left it. Only calculates.

import { type RawTopic, attached, detachedOf } from './xmind';
import type { Hung, Joined } from './joined';
import { DOC_KEY, OPEN_KEY } from './dockey';
import { SRC_KEY } from './note/source';
import { canon } from './store/merge';

type List = 'attached' | 'detached';
const LISTS: readonly List[] = ['attached', 'detached'];

/** A Node's own fields (anything else under children too), as plain data. */
export type Fields = Record<string, unknown>;

/** A Node without what is under it: its own fields, and the ids of its children in each list. */
export interface Shallow { fields: Fields; kids: Record<List, string[]> }

/** How one Node differs: before null, it was made; after null, it went. */
export interface NodeChange { id: string; before: Shallow | null; after: Shallow | null }

/** One step of a file's part of a change. */
export type Step =
  /** Node [id] is made with [fields] (its children come with list steps). */
  | { do: 'make'; id: string; fields: Fields }
  /** The fields of Node [id] that differ between [from] and [to] become [to]'s; [strict]: only when all of its fields are [from]'s now. */
  | { do: 'fields'; id: string; from: Fields; to: Fields; strict: boolean }
  /** The children of Node [id] in [list] are [to] (they were [from], and must still be). */
  | { do: 'list'; id: string; list: List; from: string[]; to: string[] }
  /** Node [id] leaves the [list] of Node [parent] (a Node that was hung under a door). */
  | { do: 'out'; id: string; parent: string; list: List }
  /** Node [id] goes into the [list] of Node [parent], right after [after] (or right before [before] when [after] is null). */
  | { do: 'in'; id: string; parent: string; list: List; after: string | null; before: string | null }
  /** Node [id] goes (it is in no list after the steps). */
  | { do: 'drop'; id: string };

const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)) as T);

/** The fields of [t]: everything but its lists of children, copied. */
export function fieldsOf(t: RawTopic): Fields {
  const out: Fields = {};
  for (const k of Object.keys(t)) if (k !== 'children') out[k] = copy((t as Record<string, unknown>)[k]);
  const rest: Fields = {};
  for (const [k, v] of Object.entries(t.children ?? {})) if (!LISTS.includes(k as List)) rest[k] = copy(v);
  if (Object.keys(rest).length > 0) out.children = rest;
  return out;
}

export function shallowOf(t: RawTopic): Shallow {
  return { fields: fieldsOf(t), kids: { attached: attached(t).map((k) => k.id), detached: detachedOf(t).map((k) => k.id) } };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Do [a] and [b] have the same fields (in any order)? */
export function sameFields(a: Fields, b: Fields): boolean {
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => k in b && same(a[k], b[k]));
}

/**
 * What a Node has only as a reading of an .md (docs/design/embedded-markdown.md): the line it stands on, and what is known
 * of the file. The file may be read again between a change and its Undo; then these are others, and the Node is the same.
 */
const AS_READ: readonly string[] = [SRC_KEY, OPEN_KEY];

/** The field [k] of [f] without what only says how far a file was read. */
function settled(f: Fields, k: string): unknown {
  if (k !== DOC_KEY || typeof f[k] !== 'object' || f[k] === null) return f[k];
  const { seen: _seen, draft: _draft, ...rest } = f[k] as Fields;
  return rest;
}

/** Do [a] and [b] say the same of a Node, whichever reading of its .md they are from? */
function saysSame(a: Fields, b: Fields): boolean {
  // (In any order: a card's status is on its line in the file, the rest of it in the .forma.)
  const said = (f: Fields): string => canon(Object.fromEntries(Object.keys(f).filter((k) => !AS_READ.includes(k)).map((k) => [k, settled(f, k)])));
  return said(a) === said(b);
}

function sameShallow(a: Shallow, b: Shallow): boolean {
  return sameFields(a.fields, b.fields) && LISTS.every((l) => same(a.kids[l], b.kids[l]));
}

/**
 * A plain copy of the tree under [t] that can be changed: the joined read is frozen and cannot be turned into text, so
 * it is copied field by field.
 */
export function thaw<T>(t: T): T {
  if (Array.isArray(t)) return t.map((x: unknown) => thaw(x)) as T;
  if (typeof t !== 'object' || t === null) return t;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(t)) out[k] = thaw((t as Record<string, unknown>)[k]);
  return out as T;
}

/** Every Node of the tree under [root] (itself too), by id; a second Node with an id met already is left out. */
function indexOf(root: RawTopic): Map<string, RawTopic> {
  const out = new Map<string, RawTopic>();
  const walk = (t: RawTopic): void => {
    if (out.has(t.id)) return;
    out.set(t.id, t);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c);
  };
  walk(root);
  return out;
}

/** A quick text of [t] without what is under it: two Nodes with the same text are the same (the other way round, sameShallow says). */
function quick(t: RawTopic): string {
  return JSON.stringify(t, (k, v: unknown) => (k === 'attached' || k === 'detached' ? (v as RawTopic[]).map((x) => x.id) : v));
}

/** How the tree under [after] differs from the tree under [before], Node by Node. */
export function diffNodes(before: RawTopic, after: RawTopic): NodeChange[] {
  const b = indexOf(before), a = indexOf(after);
  const out: NodeChange[] = [];
  for (const [id, t] of a) {
    const was = b.get(id);
    if (!was) { out.push({ id, before: null, after: shallowOf(t) }); continue; }
    if (was === t || quick(was) === quick(t)) continue;
    const w = shallowOf(was), s = shallowOf(t);
    if (!sameShallow(w, s)) out.push({ id, before: w, after: s });
  }
  for (const [id, t] of b) if (!a.has(id)) out.push({ id, before: shallowOf(t), after: null });
  return out;
}

/** What a change on the joined read is for each file: its steps, by vault path; or the Nodes it would move between files. */
export type Split = { files: Map<string, Step[]> } | { cross: string[]; why: 'files' | 'place' };

/**
 * Cuts [changes] (made on a copy of [joined]'s sheet) into the steps of each file. A Node's fields go to the file it
 * lives in; a Node made goes to the file of the Node it is made under. The children of a Node in its own file are the
 * ones that live there too; what a door hangs under it lives in the door's file and sits under that file's central
 * Node: taken from there, or put beside a Node of it. Anything else (a Node leaving one file for another, a change in
 * the order of what a door hangs) is refused: { cross } names the Nodes.
 */
export function splitChanges(changes: readonly NodeChange[], joined: Pick<Joined, 'home' | 'hung'>): Split {
  const byId = new Map(changes.map((c) => [c.id, c]));
  // Where each Node made by the change is put: the Node above it after the change.
  const madeUnder = new Map<string, string>();
  for (const c of changes) if (c.after) for (const l of LISTS) for (const k of c.after.kids[l]) if (byId.get(k)?.before === null) madeUnder.set(k, c.id);
  const homes = new Map<string, string | null>();
  const homeOf = (id: string, seen = new Set<string>()): string | null => {
    const known = joined.home.get(id);
    if (known !== undefined) return known;
    if (homes.has(id)) return homes.get(id)!;
    const up = madeUnder.get(id);
    const h = up === undefined || seen.has(up) ? null : homeOf(up, new Set(seen).add(id));
    homes.set(id, h);
    return h;
  };

  const files = new Map<string, Step[]>();
  const steps = (path: string): Step[] => { let s = files.get(path); if (!s) files.set(path, (s = [])); return s; };
  const cross = new Set<string>();
  /** A change only of where in a file Nodes sit that cannot be written from here (what a door hangs put in a new order, or floating). */
  let place = false;

  for (const c of changes) {
    const file = homeOf(c.id);
    if (file === null) { cross.add(c.id); continue; }
    if (c.before === null) steps(file).push({ do: 'make', id: c.id, fields: c.after!.fields });
    else if (c.after === null) steps(file).push({ do: 'drop', id: c.id });
    else if (!sameFields(c.before.fields, c.after.fields)) steps(file).push({ do: 'fields', id: c.id, from: c.before.fields, to: c.after.fields, strict: false });
    for (const list of LISTS) {
      const was = c.before?.kids[list] ?? [], now = c.after?.kids[list] ?? [];
      if (same(was, now)) continue;
      const mine = (ids: string[]): string[] => ids.filter((k) => homeOf(k) === file);
      const from = mine(was), to = mine(now);
      if (!same(from, to)) steps(file).push({ do: 'list', id: c.id, list, from, to });
      // What lives in other files: only what a door hangs here, each file's part on its own.
      const others = new Set([...was, ...now].map((k) => homeOf(k)).filter((h): h is string => h !== file));
      if ([...was, ...now].some((k) => homeOf(k) === null)) { for (const k of now) cross.add(k); continue; }
      for (const other of others) {
        const ws = was.filter((k) => homeOf(k) === other), ns = now.filter((k) => homeOf(k) === other);
        const r = hungSteps(ws, ns, (k) => { const h = joined.hung.get(k); return h && h.path === other ? h : null; });
        if ('cross' in r) { for (const k of r.cross) cross.add(k); if (r.place) place = true; }
        else if (r.steps.length > 0) steps(other).push(...r.steps);
      }
    }
  }
  return cross.size > 0 ? { cross: [...cross], why: place ? 'place' : 'files' } : { files };
}

/**
 * The steps in a door's file for what the door hangs: [was] before the change, [now] after (in the order shown). Taken
 * away: out of where it sits there. Added: beside the one shown before it (or after it), in the same place. Those that
 * stay must keep their order; one that sits nowhere known, or with no neighbour that does, is refused.
 */
function hungSteps(was: string[], now: string[], hung: (id: string) => Hung | null): { steps: Step[] } | { cross: string[]; place?: boolean } {
  const kept = now.filter((k) => was.includes(k));
  if (!same(kept, was.filter((k) => now.includes(k)))) return { cross: kept, place: true };
  const out: Step[] = [];
  for (const k of was) {
    if (now.includes(k)) continue;
    const h = hung(k);
    if (!h) return { cross: [k] };
    out.push({ do: 'out', id: k, parent: h.parent, list: h.list });
  }
  // Where each one put in sits: beside a neighbour already placed (one that stayed, or one put in before it).
  const placed = new Map<string, { parent: string; list: List }>();
  for (const k of kept) { const h = hung(k); if (h) placed.set(k, h); }
  for (let i = 0; i < now.length; i++) {
    const k = now[i];
    if (was.includes(k)) continue;
    const before = now.slice(0, i).reverse().find((x) => placed.has(x));
    const after = before === undefined ? now.slice(i + 1).find((x) => placed.has(x)) : undefined;
    const by = before ?? after;
    if (by === undefined) return { cross: [k] };
    const at = placed.get(by)!;
    // Beside a Node that floats: a new floating Node would need a place on the space of its file.
    if (at.list === 'detached') return { cross: [k], place: true };
    out.push({ do: 'in', id: k, parent: at.parent, list: at.list, after: before ?? null, before: before === undefined ? by : null });
    placed.set(k, at);
  }
  return { steps: out };
}

/** The steps that take [changes] (a file's own, before and after) back: only while each Node is still as the change left it. */
export function undoSteps(changes: readonly NodeChange[]): Step[] {
  const out: Step[] = [];
  for (const c of changes) {
    if (c.after === null) out.push({ do: 'make', id: c.id, fields: c.before!.fields });
    else if (c.before === null) out.push({ do: 'drop', id: c.id }, { do: 'fields', id: c.id, from: c.after.fields, to: c.after.fields, strict: true });
    else out.push({ do: 'fields', id: c.id, from: c.after.fields, to: c.before.fields, strict: true });
    for (const list of LISTS) {
      const was = c.after?.kids[list] ?? [], now = c.before?.kids[list] ?? [];
      if (!same(was, now) || c.after !== null) out.push({ do: 'list', id: c.id, list, from: was, to: now });
    }
  }
  return out;
}

/**
 * Makes [steps] on the tree under [root]: all of them, or none (false) when the tree is not as they expect (a list that
 * is not what it was, a Node that changed since, a Node that is not there) or when they would leave a Node in two places
 * or lose one. Returns whether the tree changed.
 */
export function applySteps(root: RawTopic, steps: readonly Step[]): boolean {
  const trial = copy(root);
  if (!run(trial, steps)) return false;
  if (same(trial, root)) return false;
  run(root, steps);
  return true;
}

/** Could [steps] be made on the tree under [root] now (see applySteps)? Nothing changes. */
export function canApply(root: RawTopic, steps: readonly Step[]): boolean {
  return run(copy(root), steps);
}

function run(root: RawTopic, steps: readonly Step[]): boolean {
  const nodes = indexOf(root);
  const was = counts(root);
  const made = new Set<string>(), dropped = new Set<string>();
  const order: Step['do'][] = ['make', 'out', 'list', 'in', 'fields', 'drop'];
  const ordered = [...steps].sort((a, b) => order.indexOf(a.do) - order.indexOf(b.do));
  const listOf = (t: RawTopic, list: List): RawTopic[] => {
    t.children ??= {};
    const l = t.children[list];
    if (Array.isArray(l)) return l as RawTopic[];
    return (t.children[list] = []) as RawTopic[];
  };
  for (const s of ordered) {
    if (s.do === 'make') {
      if (nodes.has(s.id)) return false;
      const t = { ...copy(s.fields), id: s.id } as RawTopic;
      const rest = t.children as Fields | undefined;
      t.children = rest ? { ...rest } : undefined;
      if (!t.children) delete t.children;
      nodes.set(s.id, t);
      made.add(s.id);
      continue;
    }
    const t = nodes.get(s.id);
    if (s.do === 'drop') { dropped.add(s.id); continue; }
    if (!t) return false;
    if (s.do === 'fields') {
      const now = fieldsOf(t);
      if (s.strict && !saysSame(now, s.from)) return false;
      const keys = new Set([...Object.keys(s.from), ...Object.keys(s.to)]);
      for (const k of keys) {
        if (!s.strict && same(s.from[k], s.to[k])) continue;
        if (s.strict && (AS_READ.includes(k) ? !same(now[k], s.from[k]) : k === DOC_KEY && same(settled(s.from, k), settled(s.to, k)))) continue; // as it is read now
        if (k === 'children') {
          const lists = Object.fromEntries(LISTS.filter((l) => t.children?.[l] !== undefined).map((l) => [l, t.children![l]]));
          const rest = (s.to.children ?? {}) as Fields;
          t.children = { ...copy(rest), ...lists };
          if (Object.keys(t.children).length === 0) delete t.children;
          continue;
        }
        if (s.to[k] === undefined) delete (t as Record<string, unknown>)[k];
        else (t as Record<string, unknown>)[k] = copy(s.to[k]);
      }
    } else if (s.do === 'list') {
      const l = listOf(t, s.list);
      if (!same(l.map((k) => k.id), s.from)) return false;
      const next: RawTopic[] = [];
      for (const id of s.to) { const k = nodes.get(id); if (!k) return false; next.push(k); }
      t.children![s.list] = next;
      if (next.length === 0) tidy(t, s.list);
    } else if (s.do === 'out') {
      const p = nodes.get(s.parent);
      if (!p) return false;
      const l = listOf(p, s.list), i = l.findIndex((k) => k.id === s.id);
      if (i < 0) return false;
      l.splice(i, 1);
      if (l.length === 0) tidy(p, s.list);
    } else if (s.do === 'in') {
      const p = nodes.get(s.parent);
      if (!p) return false;
      const l = listOf(p, s.list);
      const by = s.after ?? s.before;
      const i = l.findIndex((k) => k.id === by);
      if (i < 0) return false;
      l.splice(s.after !== null ? i + 1 : i, 0, t);
    }
  }
  // Every Node is where it was or where the steps put it: none twice, none lost but the ones that went, the new ones in.
  const now = counts(root);
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const want = made.has(id) ? 1 : dropped.has(id) ? 0 : was.get(id) ?? 0;
    if ((now.get(id) ?? 0) !== want) return false;
  }
  return true;
}

/** How many times each id is in the tree under [root]. */
function counts(root: RawTopic): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (t: RawTopic): void => {
    out.set(t.id, (out.get(t.id) ?? 0) + 1);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c);
  };
  walk(root);
  return out;
}

/** A list left empty goes, as the map keeps it (no empty children). */
function tidy(t: RawTopic, list: List): void {
  if (!t.children) return;
  delete t.children[list];
  if (Object.keys(t.children).length === 0) delete t.children;
}
