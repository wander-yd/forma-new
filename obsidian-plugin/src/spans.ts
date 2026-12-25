// Boundaries (a frame round neighbouring Nodes) and summaries (a bracket with a Node of its own) of a tree, and how they
// stay on their Nodes (docs/design/boundary-summary.md, B1). XMind keeps both on the parent and says which children they
// are round by number: `boundaries: [{ id, range: "(0,1)", title }]`, `summaries: [{ id, range, topicId }]` with the
// summary's Node in `children.summary`. Numbers go wrong as soon as a child is added in front, so Forma keeps the ids of
// the children beside them (`formaIds`): the ids say what is meant, and the numbers are written again from them, so XMind
// reads the same. What has no ids yet (a file from XMind) is read by its numbers and gets ids at the first edit.
// A frame with the range "master" is round the Node that holds it and goes where the Node goes: nothing to do here.
//
// Not every place that moves Nodes knows about this. After each edit settleSpans() compares the map with the one from
// before it (ViewHost.change, MapStore.edit) and puts every span right. Only where the two maps cannot tell what was
// meant (Enter on the last Node of a frame, or on the one after it?) does the edit itself say so: keepSpans() before it
// changes a parent's children, joinSpans() after; movingSpans() round a drag. Nothing is drawn here. A pure calculation.

import { type RawTopic, attached, detachedOf, indexTopics, summariesOf } from './xmind';
import { setReference } from './board/model';

type Json = Record<string, unknown>;
type Kind = 'boundaries' | 'summaries';
const KINDS: readonly Kind[] = ['boundaries', 'summaries'];

/** The field on a boundary or summary: the ids of the children it is round, in their order. [] when it points at none. */
export const IDS_KEY = 'formaIds';

const isObject = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
const entriesOf = (t: RawTopic, kind: Kind): Json[] => {
  const v = t[kind];
  return Array.isArray(v) ? v.filter(isObject) : [];
};

/** The numbers of a range over children; null for "master" and for anything else. */
function numbers(e: Json): [number, number] | null {
  const m = typeof e.range === 'string' ? /^\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*$/.exec(e.range) : null;
  return m ? [Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2])] : null;
}

/** The ids [e] keeps; null when it has none yet. */
const idsOf = (e: Json): string[] | null => (Array.isArray(e[IDS_KEY]) ? (e[IDS_KEY] as unknown[]).filter((x): x is string => typeof x === 'string') : null);

/** Does [e] name Nodes of which none is in [there]? */
const pointsNowhere = (e: Json, there: ReadonlySet<string>): boolean => {
  const ids = overChildren(e) ? idsOf(e) : null;
  return !!ids && ids.length > 0 && !ids.some((id) => there.has(id));
};

/** Is [e] round children (and not round the Node that holds it, nor something this build cannot read)? */
const overChildren = (e: Json): boolean => e.range !== 'master' && (idsOf(e) !== null || numbers(e) !== null);

export const hasSpans = (t: RawTopic): boolean => KINDS.some((k) => Array.isArray(t[k]) && (t[k] as unknown[]).length > 0);

function anySpans(t: RawTopic): boolean {
  if (hasSpans(t)) return true;
  for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) for (const c of list as RawTopic[]) if (anySpans(c)) return true;
  return false;
}

function walk(t: RawTopic, see: (t: RawTopic, parent: RawTopic | null, list: string) => void, parent: RawTopic | null = null, list = ''): void {
  see(t, parent, list);
  for (const [name, kids] of Object.entries(t.children ?? {})) if (Array.isArray(kids)) for (const c of kids as RawTopic[]) walk(c, see, t, name);
}

/** First and last number of a stretch of children. */
type Stretch = [number, number];

/**
 * The stretch of [kids] that the ids [ids] stand for when nothing else is known (the file was changed by something that
 * only knows the numbers): Nodes put in between belong to it, but not many for the sake of a few that were taken far
 * away: then the longest part counts.
 */
function stretchOf(kids: readonly string[], ids: readonly string[]): Stretch | null {
  const want = new Set(ids);
  let runs: { from: number; to: number; n: number }[] = [];
  kids.forEach((id, i) => {
    if (!want.has(id)) return;
    const last = runs[runs.length - 1];
    if (last && last.to === i - 1) { last.to = i; last.n++; } else runs.push({ from: i, to: i, n: 1 });
  });
  for (let joined = true; joined;) {
    joined = false;
    const next: typeof runs = [];
    for (const r of runs) {
      const last = next[next.length - 1];
      if (last && r.from - last.to - 1 <= Math.min(last.n, r.n)) { last.to = r.to; last.n += r.n; joined = true; } else next.push(r);
    }
    runs = next;
  }
  const best = runs.reduce<(typeof runs)[number] | null>((b, r) => (b === null || r.n > b.n ? r : b), null);
  return best && [best.from, best.to];
}

/** The stretch of [kids] that [e] is round now, by its ids, or by its numbers when it has none; null when nothing is there. */
function readStretch(e: Json, kids: readonly string[]): Stretch | null {
  const ids = idsOf(e);
  if (ids) return stretchOf(kids, ids);
  const r = numbers(e);
  return r && r[0] < kids.length ? [r[0], Math.min(r[1], kids.length - 1)] : null;
}

/** [e] round the stretch [at] of [kids]: ids and numbers; [e] itself when it says so already. */
function written(e: Json, kids: readonly string[], at: Stretch): Json {
  const ids = kids.slice(at[0], at[1] + 1), range = `(${at[0]},${at[1]})`, had = idsOf(e);
  return e.range === range && had && had.length === ids.length && had.every((x, i) => x === ids[i]) ? e : { ...e, range, [IDS_KEY]: ids };
}

/** [e] with its ids beside its numbers (none: it points at nothing, and never catches a Node added there later). */
function withIds(e: Json, kids: readonly string[]): Json {
  if (!overChildren(e)) return e;
  const at = readStretch(e, kids);
  return at ? written(e, kids, at) : idsOf(e) ? e : { ...e, [IDS_KEY]: [] };
}

const kidIds = (t: RawTopic): string[] => attached(t).map((c) => c.id);

/** Puts [list] on [t]: a new list only when something in it is another one, none when it is empty. */
function put(t: RawTopic, kind: Kind, list: Json[]): void {
  const was = t[kind] as unknown[] | undefined;
  if (Array.isArray(was) && was.length === list.length && list.every((e, i) => e === was[i])) return;
  if (list.length > 0) t[kind] = list;
  else delete t[kind];
}

/** Every entry of [t]'s list through [change] (null: it goes). What is no entry stays as it is. */
function each(t: RawTopic, change: (e: Json, kind: Kind) => Json | null): void {
  for (const kind of KINDS) {
    const list = t[kind];
    if (!Array.isArray(list) || list.length === 0) continue;
    put(t, kind, (list as unknown[]).map((e) => (isObject(e) ? change(e, kind) : (e as Json))).filter((e): e is Json => e !== null));
  }
}

/** One frame or summary as it is read now, for whoever draws or lists them. */
export interface Span {
  kind: 'boundary' | 'summary';
  entry: Json;
  /** The children it is round, in order: at least one. */
  ids: string[];
  /** The Node of a summary (null: the file has none for it). */
  topic: RawTopic | null;
}

/** The frames and summaries over [t]'s children. One that points at nothing is left out; a frame round [t] itself ("master") is no span of its children. */
export function spansOf(t: RawTopic): Span[] {
  if (!hasSpans(t)) return [];
  const kids = kidIds(t);
  return KINDS.flatMap((kind) => entriesOf(t, kind).flatMap((entry): Span[] => {
    const at = overChildren(entry) ? readStretch(entry, kids) : null;
    if (!at) return [];
    const topic = kind === 'summaries' ? summariesOf(t).find((s) => s.id === entry.topicId) ?? null : null;
    return [{ kind: kind === 'boundaries' ? 'boundary' : 'summary', entry, ids: kids.slice(at[0], at[1] + 1), topic }];
  }));
}

/** The Nodes right under [t] as a list reads them: its children, the Node of each summary right after the last one it is about (one about nothing is left out: it is not drawn). */
export function inReading(t: RawTopic): readonly RawTopic[] {
  const kids = attached(t);
  if (summariesOf(t).length === 0) return kids;
  const after = new Map<string, RawTopic[]>();
  // The one about fewer Nodes first: it stands closer to them.
  for (const s of spansOf(t).filter((x) => x.topic !== null).sort((a, b) => a.ids.length - b.ids.length)) {
    const last = s.ids[s.ids.length - 1], there = after.get(last) ?? [];
    if (!there.includes(s.topic!)) after.set(last, [...there, s.topic!]);
  }
  return kids.flatMap((k) => [k, ...(after.get(k.id) ?? [])]);
}

/**
 * For a Node [id] that is the Node of a summary or under one: the children that summary is about, and the Node [holder]
 * they hang from (of summaries inside one another the outermost). It is in sight where they are. Null: it is in no summary.
 */
export function aboutOf(root: RawTopic, id: string, index = indexTopics(root)): { holder: RawTopic; ids: string[] } | null {
  let out: { holder: RawTopic; ids: string[] } | null = null;
  for (let below = id, at = index.parents.get(id); at; below = at.parent.id, at = index.parents.get(below)) {
    if (at.list === 'summary') out = { holder: at.parent, ids: spansOf(at.parent).find((s) => s.topic?.id === below)?.ids ?? [] };
  }
  return out;
}

// ------------------------------------------------------------------ said by the edit itself

/** Before the children of [t] change: each of its spans gets its ids, so it still knows its Nodes afterwards. */
export function keepSpans(t: RawTopic): void {
  if (!hasSpans(t)) return;
  const kids = kidIds(t);
  each(t, (e) => withIds(e, kids));
}

/** The ids of the Nodes under [root] and its own. */
function idsIn(root: RawTopic): Set<string> {
  const out = new Set<string>();
  walk(root, (t) => out.add(t.id));
  return out;
}

/**
 * Each span whose Nodes are nowhere under [root] any more points at nothing, and says so (an older Forma, which does not
 * know the ids, deleted them): it stays as it is, and no later step takes it for one that has just lost its Nodes.
 */
export function forgetGone(root: RawTopic): void {
  const there = idsIn(root);
  walk(root, (t) => { if (hasSpans(t)) each(t, (e) => (pointsNowhere(e, there) ? { ...e, [IDS_KEY]: [] } : e)); });
}

/** Every span of the map under [root] gets its ids (see keepSpans). */
export function keepAllSpans(root: RawTopic): void { walk(root, keepSpans); }

/** Nodes [made] were just put beside child [beside] of [t]: they are in each span that one is in. */
export function joinSpans(t: RawTopic, beside: string, made: readonly string[]): void {
  if (!hasSpans(t)) return;
  const kids = kidIds(t);
  each(t, (e) => {
    const ids = overChildren(e) ? idsOf(e) : null;
    if (!ids?.includes(beside)) return e;
    const all = new Set([...ids, ...made]), at = kids.flatMap((id, i) => (all.has(id) ? [i] : []));
    return at.length ? written(e, kids, [at[0], at[at.length - 1]]) : e;
  });
}

/**
 * Where the Nodes [ids] of a span are among [kids] now that [moved] were moved: the stretch of those that did not move,
 * with what was put between them, and those that were moved but still touch it. All moved: where they are now.
 */
function movedStretch(kids: readonly string[], ids: readonly string[], moved: ReadonlySet<string>): Stretch | null {
  const mine = new Set(ids);
  const still = kids.flatMap((id, i) => (mine.has(id) && !moved.has(id) ? [i] : []));
  if (still.length === 0) return stretchOf(kids, ids);
  let from = still[0], to = still[still.length - 1];
  while (from > 0 && mine.has(kids[from - 1])) from--;
  while (to < kids.length - 1 && mine.has(kids[to + 1])) to++;
  return [from, to];
}

/**
 * Before Nodes are dragged from, to or along the children of [t]: keepSpans, and what to call once they were ([moved]:
 * which ones). Dropped where they were: [t] is as it was, without the ids too, so nothing counts as an edit.
 */
export function movingSpans(t: RawTopic): (moved: ReadonlySet<string>) => void {
  if (!hasSpans(t)) return () => {};
  const kids = kidIds(t), had = KINDS.map((k) => t[k]);
  keepSpans(t);
  return (moved) => {
    const now = kidIds(t);
    if (now.length === kids.length && now.every((id, i) => id === kids[i])) KINDS.forEach((k, i) => { if (had[i] !== undefined) t[k] = had[i]; });
    else movedInSpans(t, moved);
  };
}

function movedInSpans(t: RawTopic, moved: ReadonlySet<string>): void {
  if (!hasSpans(t)) return;
  const kids = kidIds(t);
  each(t, (e) => {
    const at = overChildren(e) ? movedStretch(kids, idsOf(e) ?? [], moved) : null;
    return at ? written(e, kids, at) : e; // (none left here: settleSpans finds where they went)
  });
}

// ------------------------------------------------------------------ made and changed by hand (B2)

/**
 * A boundary or summary where it is kept: on [t], over its children or (a boundary, [own], the range "master") round [t]
 * itself; [parent]: what [t] hangs from; [topic]: the Node of a summary (null: it is a boundary).
 */
export interface Round { key: string; t: RawTopic; parent: RawTopic | null; entry: Json; own: boolean; /** The Nodes it is round, in order. */ ids: string[]; topic: RawTopic | null }

/**
 * Every boundary under [root] that is round something and every summary that is about something, by a name that stays the
 * same while the map changes: its id, or where it is kept when it has none, or one that another has too (each of those,
 * so it does not hang on their order). One round the central Node is no boundary; a summary has a Node of its own.
 */
export function roundsOf(root: RawTopic): Round[] {
  const out: Round[] = [], ids = new Map<unknown, number>(), topics = new Set<RawTopic>();
  walk(root, (t, parent, list) => {
    if (!hasSpans(t)) return;
    const kids = kidIds(t);
    for (const kind of KINDS) {
      entriesOf(t, kind).forEach((entry, i) => {
        ids.set(entry.id, (ids.get(entry.id) ?? 0) + 1); // (also one that is round nothing for now: its Node is being moved)
        const own = kind === 'boundaries' && entry.range === 'master';
        if (own && (!parent || (list !== 'attached' && list !== 'detached'))) return;
        const at = !own && overChildren(entry) ? readStretch(entry, kids) : null;
        const topic = kind === 'summaries' ? summariesOf(t).find((s) => s.id === entry.topicId) ?? null : null;
        if ((!own && !at) || (kind === 'summaries' && (!topic || topics.has(topic)))) return;
        if (topic) topics.add(topic);
        out.push({ key: `${t.id}#${kind === 'summaries' ? 's' : ''}${i}`, t, parent, entry, own, ids: at ? kids.slice(at[0], at[1] + 1) : [t.id], topic });
      });
    }
  });
  for (const b of out) if (typeof b.entry.id === 'string' && b.entry.id !== '' && ids.get(b.entry.id) === 1) b.key = b.entry.id;
  return out;
}

export const boundariesOf = (root: RawTopic): Round[] => roundsOf(root).filter((b) => b.topic === null);
const roundOf = (root: RawTopic, key: string): Round | null => roundsOf(root).find((b) => b.key === key) ?? null;
const replaced = (t: RawTopic, was: Json, now: Json | null): void => each(t, (e) => (e === was ? now : e));

/** The Nodes of [ids] a boundary or summary can be put round: children of another Node (not the central Node, nor what stands free), the top ones only, with their parents. */
function framable(root: RawTopic, ids: readonly string[]): Map<RawTopic, Set<string>> {
  const want = new Set(ids), out = new Map<RawTopic, Set<string>>();
  const down = (t: RawTopic): void => {
    for (const c of attached(t)) {
      if (!want.has(c.id)) down(c);
      else if (out.has(t)) out.get(t)!.add(c.id);
      else out.set(t, new Set([c.id]));
    }
    for (const s of summariesOf(t)) if (!want.has(s.id)) down(s);
  };
  if (want.has(root.id)) return out;
  down(root);
  for (const f of detachedOf(root)) if (!want.has(f.id)) down(f);
  return out;
}

/** Is there a Node in [ids] a boundary or summary can be put round? */
export const canBound = (root: RawTopic, ids: readonly string[]): boolean => framable(root, ids).size > 0;

/**
 * A boundary round each stretch of neighbours among the Nodes [ids] (ones that only [hidden] Nodes stand between are
 * neighbours too: that is how they look). A stretch that has its own already keeps that one. Returns their keys, in the
 * order of the map; empty when none can be made.
 */
export function addBoundaries(root: RawTopic, ids: readonly string[], fresh: () => string, hidden: (id: string) => boolean = () => false): string[] {
  return addRounds(root, ids, hidden, boundariesOf(root), (t, kids, at) => {
    const entry = written({ id: fresh() }, kids, at);
    put(t, 'boundaries', [...((t.boundaries as Json[] | undefined) ?? []), entry]);
    return entry.id as string;
  });
}

/** A summary about each stretch of neighbours among the Nodes [ids], as addBoundaries; its Node is called [title]. Returns the ids of their Nodes. */
export function addSummaries(root: RawTopic, ids: readonly string[], title: string, fresh: () => string, hidden: (id: string) => boolean = () => false): string[] {
  const had = roundsOf(root).filter((b) => b.topic !== null).map((b) => ({ ...b, key: b.topic!.id }));
  return addRounds(root, ids, hidden, had, (t, kids, at) => {
    const topic: RawTopic = { id: fresh(), title };
    put(t, 'summaries', [...((t.summaries as Json[] | undefined) ?? []), written({ id: fresh(), topicId: topic.id }, kids, at)]);
    t.children = { ...t.children, summary: [...summariesOf(t), topic] };
    return topic.id;
  });
}

/** The Node [topic], just put among the children of [t], becomes the summary of its neighbours [ids] (a paste of all of them together). */
export function makeSummaryOf(t: RawTopic, topic: RawTopic, ids: readonly string[], fresh: () => string): void {
  keepSpans(t);
  t.children = { ...t.children, attached: attached(t).filter((x) => x !== topic), summary: [...summariesOf(t), topic] };
  const kids = kidIds(t);
  put(t, 'summaries', [...((t.summaries as Json[] | undefined) ?? []), written({ id: fresh(), topicId: topic.id }, kids, [kids.indexOf(ids[0]), kids.indexOf(ids[ids.length - 1])])]);
}

function addRounds(root: RawTopic, ids: readonly string[], hidden: (id: string) => boolean, had: readonly Round[], make: (t: RawTopic, kids: string[], at: Stretch) => string): string[] {
  const out: string[] = [];
  for (const [t, picked] of framable(root, ids)) {
    const kids = kidIds(t), stretches: Stretch[] = [];
    kids.forEach((id, i) => {
      if (!picked.has(id)) return;
      const last = stretches[stretches.length - 1];
      if (last && kids.slice(last[1] + 1, i).every(hidden)) last[1] = i; else stretches.push([i, i]);
    });
    for (const at of stretches) {
      const round = kids.slice(at[0], at[1] + 1);
      const same = had.find((b) => (b.own ? b.parent : b.t) === t && sameSet(b.ids, round));
      out.push(same ? same.key : make(t, kids, at));
    }
  }
  return out;
}

/** Takes boundary [key] away; its Nodes stay. False when there is none. */
export function removeBoundary(root: RawTopic, key: string): boolean {
  const b = roundOf(root, key);
  if (b) replaced(b.t, b.entry, null);
  return b !== null;
}

/** The Node [topic] of a summary of [t] goes: so does its bracket. */
export function takeOutSummary(t: RawTopic, topic: RawTopic): void {
  takeSummary(t, topic);
  each(t, (e, kind) => (kind === 'summaries' && e.topicId === topic.id ? null : e));
}

/** Gives boundary [key] its [name] (none when empty). False when nothing changed. */
export function nameBoundary(root: RawTopic, key: string, name: string): boolean {
  const b = roundOf(root, key);
  if (!b || (typeof b.entry.title === 'string' ? b.entry.title : '') === name) return false;
  const { title: _title, ...rest } = b.entry;
  replaced(b.t, b.entry, name === '' ? rest : { ...rest, title: name });
  return true;
}

/** Boundary [b] as one over the children of its Node's parent, so that it can be round more than that Node; null when that Node stands free. */
function overParent(b: Round): { t: RawTopic; entry: Json } | null {
  if (!b.own) return { t: b.t, entry: b.entry };
  if (!b.parent || !attached(b.parent).includes(b.t)) return null;
  const at = kidIds(b.parent).indexOf(b.t.id), entry = written(b.entry, kidIds(b.parent), [at, at]);
  replaced(b.t, b.entry, null);
  put(b.parent, 'boundaries', [...((b.parent.boundaries as Json[] | undefined) ?? []), entry]);
  return { t: b.parent, entry };
}

/** The first ([end] 'from') or last Node of boundary or summary [key] is now [id], one of the children it is among; never past its other end. False when nothing changed. */
export function boundTo(root: RawTopic, key: string, end: 'from' | 'to', id: string): boolean {
  const b = roundOf(root, key), t = b?.own ? b.parent : b?.t;
  if (!b || !t) return false;
  const kids = kidIds(t), i = kids.indexOf(id), at: Stretch = [kids.indexOf(b.ids[0]), kids.indexOf(b.ids[b.ids.length - 1])];
  if (i < 0 || at[0] < 0) return false;
  const next: Stretch = end === 'from' ? [Math.min(i, at[1]), at[1]] : [at[0], Math.max(i, at[0])];
  if (next[0] === at[0] && next[1] === at[1]) return false;
  const over = overParent(b);
  if (!over) return false;
  replaced(over.t, over.entry, written(over.entry, kids, next));
  return true;
}

/**
 * Nodes [moved] were just let go among the children of [t], with the pointer inside the frames of the boundaries [inside]
 * (their keys) and of no other: they are in those and out of the others, as far as they stand at an end; a summary's bracket counts as a boundary here. (One put
 * between two Nodes of a boundary is in it; a boundary all of whose Nodes were moved goes with them.) Let go just
 * outside a boundary that begins or ends with [hidden] Nodes, they stand between those and the ones in sight: they are
 * put past them, which looks the same. Let go inside one with only hidden Nodes between: they are put next to it. (That
 * comes last, so it holds. Another boundary or a summary that is round both the Node they are next to and the hidden
 * ones has them between its Nodes then, and so in it too: a stretch has no holes.)
 */
export function dropInBoundaries(root: RawTopic, t: RawTopic, moved: ReadonlySet<string>, inside: ReadonlySet<string>, hidden: (id: string) => boolean = () => false): void {
  const here = roundsOf(root).filter((b) => (b.own ? b.parent : b.t) === t);
  const list = attached(t);
  // Those that stay of [b]: the first and the last place, [-1, -2] with none.
  const stretch = (b: Round): Stretch => {
    const at = list.flatMap((x, i) => (b.ids.includes(x.id) && !moved.has(x.id) ? [i] : []));
    return at.length > 0 ? [at[0], at[at.length - 1]] : [-1, -2];
  };
  // The Nodes from place [from] on become [next], the same ones in another order (in place: it is the list of the file).
  const reorder = (from: number, next: readonly RawTopic[]): void => {
    if (next.every((x, i) => x === list[from + i])) return;
    keepSpans(t);
    list.splice(from, next.length, ...next);
  };
  for (const b of here) {
    if (inside.has(b.key)) continue;
    const [first, last] = stretch(b), all = list.slice(first, last + 1);
    const out = all.filter((x) => moved.has(x.id)), stay = all.filter((x) => !moved.has(x.id));
    if (first < 0 || out.length === 0) continue;
    if (all.slice(all.indexOf(out[out.length - 1]) + 1).every((x) => hidden(x.id))) reorder(first, [...stay, ...out]);
    else if (all.slice(0, all.indexOf(out[0])).every((x) => hidden(x.id))) reorder(first, [...out, ...stay]);
  }
  for (const b of here) {
    if (!inside.has(b.key) || stretch(b)[0] < 0) continue;
    // After it, then before it: past the hidden ones to those let go there.
    for (const step of [1, -1]) {
      const edge = stretch(b)[step > 0 ? 1 : 0] + step;
      const run = (at: number, is: (x: RawTopic) => boolean): number => { while (list[at] && is(list[at])) at += step; return at; };
      const to = run(edge, (x) => !moved.has(x.id) && hidden(x.id)), end = run(to, (x) => moved.has(x.id));
      const between = (p: number, q: number): RawTopic[] => (step > 0 ? list.slice(p, q) : list.slice(q + 1, p + 1));
      const passed = between(edge, to), dropped = between(to, end);
      if (step > 0) reorder(edge, [...dropped, ...passed]); else reorder(end + 1, [...passed, ...dropped]);
    }
  }
  const kids = kidIds(t);
  for (const b of roundsOf(root)) {
    // (Its Nodes as they were before the order changed: read now, a hidden one just passed would count as between them.)
    const still = here.find((x) => x.key === b.key)?.ids.filter((id) => !moved.has(id) && kids.includes(id)) ?? [];
    if (still.length === 0) continue;
    const at: Stretch = [kids.indexOf(still[0]), kids.indexOf(still[still.length - 1])];
    if (inside.has(b.key)) {
      while (at[0] > 0 && moved.has(kids[at[0] - 1])) at[0]--;
      while (at[1] < kids.length - 1 && moved.has(kids[at[1] + 1])) at[1]++;
    }
    if (sameSet(kids.slice(at[0], at[1] + 1), b.ids)) continue;
    const over = overParent(b);
    if (over) replaced(over.t, over.entry, written(over.entry, kids, at));
  }
}

// ------------------------------------------------------------------ after every edit

/** A span as the map from before the edit had it. */
interface Was { ids: string[]; kids: string[]; raw: unknown; range: unknown }
/** A span with none of its Nodes under [t] any more; [ids]: what it was round; [kids]: the children of its parent before (null: not known). */
interface Lost { t: RawTopic; kind: Kind; entry: Json; ids: string[]; kids: string[] | null }

const keyOf = (kind: Kind, e: Json, i: number): string => `${kind} ${typeof e.id === 'string' ? e.id : `#${i}`}`;
const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Puts every span of the map under [root] right after an edit; [before]: the map from before it (only read; left out when
 * there is none to compare with: Nodes just read from a text, two maps just merged). The Nodes a span was round are
 * still what it is round: one that went elsewhere is out of it, one put between them is in it. When all of them went
 * under another Node, the span goes with them (not side by side: with the longest row of them). When none is left, a frame goes; the words of a summary
 * become a plain Node where it was (marked Reference: it is no task). A span the edit said more about (joinSpans, movingSpans, a merge) is as it says.
 * [only]: just the spans on these Nodes. Returns the frames that went, with the Node each was on.
 */
export function settleSpans(root: RawTopic, before?: RawTopic, only?: readonly RawTopic[]): { t: RawTopic; entry: Json }[] {
  const holders: RawTopic[] = only?.filter(hasSpans) ?? [];
  if (!only) walk(root, (t) => { if (hasSpans(t)) holders.push(t); });
  if (holders.length === 0) return [];
  const was = new Map<string, Was>();
  if (before) {
    walk(before, (t) => {
      if (!hasSpans(t)) return;
      const kids = kidIds(t);
      for (const kind of KINDS) {
        entriesOf(t, kind).forEach((e, i) => {
          if (!overChildren(e)) return;
          const at = readStretch(e, kids), one: Was = { ids: at ? kids.slice(at[0], at[1] + 1) : [], kids, raw: e[IDS_KEY], range: e.range };
          was.set(`${t.id} ${keyOf(kind, e, i)}`, one);
          // (Its Node may have another id now: the central Node of a map turned into a page.)
          if (typeof e.id === 'string' && !was.has(keyOf(kind, e, i))) was.set(keyOf(kind, e, i), one);
        });
      }
    });
  }

  let had: Set<string> | undefined, now: Set<string> | undefined;
  const lost: Lost[] = [];
  /** What each span was round, by its entry as written: a summary that becomes a Node is in the frames that held all it was about. */
  const round = new Map<Json, string[]>();
  for (const t of holders) {
    const kids = kidIds(t);
    const at: Record<Kind, number> = { boundaries: 0, summaries: 0 };
    each(t, (e, kind) => {
      const i = at[kind]++;
      if (!overChildren(e)) return e;
      const old = was.get(`${t.id} ${keyOf(kind, e, i)}`) ?? (typeof e.id === 'string' ? was.get(keyOf(kind, e, i)) : undefined);
      const own = idsOf(e);
      // (Numbers alone, where there were ids or other numbers before, were put there: a change taken back in a file that had no ids yet.)
      const said = own === null ? !!old && (e.range !== old.range || Array.isArray(old.raw)) : !old || (JSON.stringify(own) !== JSON.stringify(old.raw) && !sameSet(own, old.ids));
      let ids: string[], stretch: Stretch | null;
      if (old && !said) {
        ids = old.ids;
        if (ids.length === 0) return own && !(own.length > 0 && pointsNowhere(e, (had ??= idsIn(before!)))) ? e : { ...e, [IDS_KEY]: [] }; // it pointed at nothing before too
        stretch = movedStretch(kids, ids, movedAmong(old.kids, kids));
      } else {
        ids = own ?? [];
        stretch = readStretch(e, kids);
        if (!own && stretch) ids = kids.slice(stretch[0], stretch[1] + 1);
        if (!stretch && ids.length === 0) return own ? e : { ...e, [IDS_KEY]: [] };
      }
      // (It came in with this edit, and names none that did: it pointed at nothing where it was, too.)
      if (!stretch && before && !old && pointsNowhere(e, (now ??= idsIn(root)))) return { ...e, [IDS_KEY]: [] };
      if (!stretch) { lost.push({ t, kind, entry: e, ids, kids: old?.kids ?? null }); return null; }
      const out = written(e, kids, stretch);
      round.set(out, ids);
      return out;
    });
  }
  return lost.length > 0 ? rehome(root, lost, round) : [];
}

/** For each number of [p], how long the longest rising row is that ends with it. */
function risingTo(p: readonly number[]): number[] {
  const ends: number[] = [];
  return p.map((x) => {
    let lo = 0, hi = ends.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ends[mid] < x) lo = mid + 1; else hi = mid; }
    ends[lo] = x;
    return lo + 1;
  });
}

/**
 * Which children were surely moved among each other: those of both lists that are in none of the longest orders the two
 * have in common. Of two neighbours that changed places nobody can say which one was moved: then neither was, and no
 * Node leaves its frame by a guess.
 */
function movedAmong(was: readonly string[], now: readonly string[]): Set<string> {
  const there = new Set(now), had = new Set(was);
  const a = was.filter((id) => there.has(id)), b = now.filter((id) => had.has(id));
  if (a.every((id, i) => id === b[i])) return new Set();
  const at = new Map(b.map((id, i) => [id, i])), p = a.map((id) => at.get(id)!);
  const to = risingTo(p), from = risingTo(p.map((x) => -x).reverse()).reverse(), most = to.reduce((x, y) => Math.max(x, y), 0);
  return new Set(a.filter((_, i) => to[i] + from[i] - 1 < most));
}

/** First and last of the longest row of numbers of [at] (rising) that follow one another. */
function longestRow(at: readonly number[]): Stretch {
  let best: Stretch = [at[0], at[0]], from = at[0];
  at.forEach((x, i) => {
    if (i > 0 && x !== at[i - 1] + 1) from = x;
    if (x - from > best[1] - best[0]) best = [from, x];
  });
  return best;
}

/** Finds a place for each of [lost]; returns the frames that have none any more. */
function rehome(root: RawTopic, lost: readonly Lost[], round: Map<Json, string[]>): { t: RawTopic; entry: Json }[] {
  const went: { t: RawTopic; entry: Json }[] = [];
  const places = new Map<string, { t: RawTopic; parent: RawTopic; list: string }>();
  walk(root, (t, parent, list) => { if (parent && !places.has(t.id)) places.set(t.id, { t, parent, list }); });
  for (const { t, kind, entry, ids, kids } of lost) {
    const left = ids.flatMap((id) => places.get(id) ?? []);
    const topic = kind === 'summaries' ? summariesOf(t).find((s) => s.id === entry.topicId) : undefined;
    const to = left[0]?.parent;
    if (to && left.every((p) => p.parent === to && p.list === 'attached') && !(topic && holds(topic, to))) {
      const now = kidIds(to), at = left.map((p) => now.indexOf(p.t.id)).sort((x, y) => x - y);
      if (topic) {
        takeSummary(t, topic);
        to.children = { ...to.children, summary: [...summariesOf(to), topic] };
      }
      put(to, kind, [...((to[kind] as Json[] | undefined) ?? []), written(entry, now, longestRow(at))]); // (all of them, when they are side by side)
      continue;
    }
    if (kind === 'boundaries') {
      // A frame that was round one Node, which floats now: it is that Node's own.
      if (ids.length === 1 && left.length === 1 && left[0].list === 'detached') {
        const { [IDS_KEY]: _ids, ...own } = entry;
        put(left[0].t, kind, [...((left[0].t[kind] as Json[] | undefined) ?? []), { ...own, range: 'master' }]);
      } else went.push({ t, entry });
      continue;
    }
    if (topic) standAlone(t, topic, ids, kids, numbers(entry)?.[0] ?? 0, round);
  }
  return went;
}

const holds = (t: RawTopic, what: RawTopic): boolean => {
  let found = false;
  walk(t, (x) => { if (x === what) found = true; });
  return found;
};

function takeSummary(t: RawTopic, topic: RawTopic): void {
  const rest = summariesOf(t).filter((s) => s !== topic);
  const { summary: _summary, ...others } = t.children ?? {};
  if (rest.length > 0) t.children = { ...others, summary: rest };
  else if (Object.keys(others).length > 0) t.children = others;
  else delete t.children;
}

/** The Node [topic] of a summary of [t] that sums up nothing any more becomes a plain child, where the Nodes [ids] were ([first]: the number of the first). */
function standAlone(t: RawTopic, topic: RawTopic, ids: readonly string[], was: readonly string[] | null, first: number, round: Map<Json, string[]>): void {
  takeSummary(t, topic);
  setReference(topic, true); // a summary is no task, and is none now: a finished Node whose tasks went stays finished
  const kids = kidIds(t);
  let at = Math.min(first, kids.length);
  if (was) {
    // After the nearest one in front of them that is still there.
    let i = was.indexOf(ids[0]) - 1;
    while (i >= 0 && !kids.includes(was[i])) i--;
    at = i < 0 ? 0 : kids.indexOf(was[i]) + 1;
  }
  // The frames and brackets that were round all of it are round the Node too.
  const around = new Set<Json>();
  for (const kind of KINDS) {
    for (const e of entriesOf(t, kind)) {
      const s = overChildren(e) ? stretchOf(kids, idsOf(e) ?? []) : null, had = round.get(e);
      if (!s || !had || !ids.every((id) => had.includes(id))) continue;
      around.add(e);
      at = Math.max(s[0], Math.min(at, s[1] + 1));
    }
  }
  t.children = { ...t.children, attached: [...attached(t).slice(0, at), topic, ...attached(t).slice(at)] };
  const now = kidIds(t);
  each(t, (e) => {
    if (!overChildren(e)) return e;
    const s = stretchOf(now, around.has(e) ? [...(idsOf(e) ?? []), topic.id] : idsOf(e) ?? []);
    const out = s ? written(e, now, s) : e;
    if (round.has(e)) round.set(out, round.get(e)!);
    return out;
  });
}

// ------------------------------------------------------------------ copies, notes, other files

/** For a copy of [t] (changed in place): its spans get ids of their own (put into [to] too: a line can end at one), and those of their Nodes from [to]; a Node that was not copied is left out. */
export function copySpans(t: RawTopic, to: Map<string, string>, fresh: () => string): void {
  each(t, (e, kind) => {
    const id = fresh(), out: Json = { ...e, id };
    if (typeof e.id === 'string' && !to.has(e.id)) to.set(e.id, id);
    const ids = idsOf(e);
    if (ids) out[IDS_KEY] = ids.flatMap((x) => to.get(x) ?? []);
    if (kind === 'summaries' && typeof e.topicId === 'string') out.topicId = to.get(e.topicId) ?? e.topicId;
    return out;
  });
}

/** Some Nodes under [t] could not keep their id ([to]: the old one to the new one): its spans name them as they are now. */
export function renameInSpans(t: RawTopic, to: ReadonlyMap<string, string>): void {
  if (to.size > 0) each(t, (e) => { const ids = idsOf(e); return ids?.some((x) => to.has(x)) ? { ...e, [IDS_KEY]: ids.map((x) => to.get(x) ?? x) } : e; });
}

/**
 * The spans of [t] as they are kept when its children fold into a text: with their ids, as the text's lines say no
 * numbers. [children] true: only those over its children (a frame round [t] itself stays on it).
 */
export function spansToKeep(t: RawTopic, children: boolean): { boundaries?: unknown[]; summaries?: unknown[] } {
  if (!hasSpans(t)) return {};
  const kids = kidIds(t), there = new Set(kids), out: { boundaries?: unknown[]; summaries?: unknown[] } = {};
  for (const kind of KINDS) {
    const list = entriesOf(t, kind).filter((e) => !children || e.range !== 'master').map((e) => withIds(e, kids)).map((e) => (pointsNowhere(e, there) ? { ...e, [IDS_KEY]: [] } : e));
    if (list.length > 0) out[kind] = JSON.parse(JSON.stringify(list)) as unknown[];
  }
  return out;
}

/** The spans [kept] (spansToKeep) come back to [t], beside those it has. */
export function putSpansBack(t: RawTopic, kind: Kind, kept: unknown): void {
  if (!Array.isArray(kept)) return;
  const own = Array.isArray(t[kind]) ? (t[kind] as Json[]) : [];
  const have = new Set(own.flatMap((e) => (isObject(e) && typeof e.id === 'string' ? [e.id] : [])));
  put(t, kind, [...own, ...(kept as Json[]).filter((e) => !(isObject(e) && (typeof e.id === 'string' ? have.has(e.id) : own.some((o) => JSON.stringify(o) === JSON.stringify(e)))))]);
}

/** Frames [list] as the own ones of a Node: round itself, not round children. */
export const ownFrames = (list: unknown): Json[] =>
  (Array.isArray(list) ? list.filter(isObject) : []).map((e) => { const { [IDS_KEY]: _ids, ...rest } = e; return { ...rest, range: 'master' }; });

/**
 * Children [gone] of [t] are about to fold into Node [into]: a span that was only round some of them is round that one,
 * or, when [into] is no child of [t], a frame becomes its own.
 */
export function foldSpans(t: RawTopic, gone: ReadonlySet<string>, into: RawTopic): void {
  if (!hasSpans(t)) return;
  keepSpans(t);
  const beside = attached(t).includes(into), own: Json[] = [];
  each(t, (e, kind) => {
    const ids = overChildren(e) ? idsOf(e) : null;
    if (!ids?.length || !ids.every((id) => gone.has(id))) return e;
    if (beside) return { ...e, [IDS_KEY]: [into.id] };
    if (kind === 'summaries') return e; // (its words become a Node where they are: settleSpans)
    own.push(...ownFrames([e]));
    return null;
  });
  if (own.length > 0) put(into, 'boundaries', [...((into.boundaries as Json[] | undefined) ?? []), ...own]);
}

/** The Nodes each span of [t] names are all there in their old order: what stands between them now (lines typed in a note) is in it too. */
export function closeSpans(t: RawTopic): void {
  const kids = kidIds(t);
  each(t, (e) => {
    const at = overChildren(e) ? (idsOf(e) ?? []).map((id) => kids.indexOf(id)) : [];
    return at.length > 0 && at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])) ? written(e, kids, [at[0], at[at.length - 1]]) : e;
  });
}

/** The spans over [t]'s children that name Nodes of which none is in [there] any more, with those names. */
export const spansWithout = (t: RawTopic, there: ReadonlySet<string>): { kind: Kind; entry: Json; ids: string[] }[] =>
  KINDS.flatMap((kind) => entriesOf(t, kind).flatMap((entry) => (pointsNowhere(entry, there) ? [{ kind, entry, ids: idsOf(entry)! }] : [])));

/** The ids of every Node a span over the children of [t] names. */
export const spanIds = (t: RawTopic): string[] => KINDS.flatMap((kind) => entriesOf(t, kind).flatMap((e) => (overChildren(e) ? idsOf(e) ?? [] : [])));

/** The span [entry] of [from] goes to [to], with the Node of a summary. */
export function moveSpan(from: RawTopic, to: RawTopic, kind: Kind, entry: Json): void {
  each(from, (e) => (e === entry ? null : e));
  put(to, kind, [...((to[kind] as Json[] | undefined) ?? []), entry]);
  const topic = kind === 'summaries' ? summariesOf(from).find((s) => s.id === entry.topicId) : undefined;
  if (!topic) return;
  takeSummary(from, topic);
  to.children = { ...to.children, summary: [...summariesOf(to), topic] };
}

/** The spans over children of [t] with the Nodes of its summaries, taken off it while its children are others for a moment (giveSpans puts them back). */
export interface TakenSpans { boundaries?: unknown[]; summaries?: unknown[]; topics: RawTopic[] }
export function takeSpans(t: RawTopic): TakenSpans {
  const topics = summariesOf(t), out = { ...spansToKeep(t, true), topics };
  dropSpans(t);
  for (const s of topics) takeSummary(t, s);
  return out;
}

/** Puts back what takeSpans took, beside what [t] has by now; [renamed]: Nodes that have another id since. */
export function giveSpans(t: RawTopic, taken: TakenSpans, renamed: ReadonlyMap<string, string>): void {
  const held = { id: '', boundaries: taken.boundaries, summaries: taken.summaries } as RawTopic;
  renameInSpans(held, renamed);
  each(held, (e) => (typeof e.topicId === 'string' && renamed.has(e.topicId) ? { ...e, topicId: renamed.get(e.topicId) } : e));
  for (const kind of KINDS) putSpansBack(t, kind, held[kind]);
  if (taken.topics.length > 0) t.children = { ...t.children, summary: [...summariesOf(t), ...taken.topics] };
  keepSpans(t); // (the numbers, from the ids)
}

/**
 * [back], a map an undo puts back, has Nodes as they are in the map of now ([live]): those [stays] says, with their spans,
 * and [moved], under the parents they have now. A span there is not on another Node too, and one round moved Nodes comes with them.
 */
export function spansOfNow(back: RawTopic, live: RawTopic, stays: (id: string) => boolean, moved: ReadonlySet<string>): void {
  const keys = (root: RawTopic, on: (t: RawTopic) => boolean): Set<string> => {
    const out = new Set<string>();
    walk(root, (t) => { if (on(t)) for (const kind of KINDS) for (const e of entriesOf(t, kind)) if (typeof e.id === 'string') out.add(`${kind} ${e.id}`); });
    return out;
  };
  const now = keys(back, (t) => stays(t.id)), places = new Map<string, RawTopic>();
  walk(back, (t) => { places.set(t.id, t); if (!stays(t.id)) each(t, (e, kind) => (typeof e.id === 'string' && now.has(`${kind} ${e.id}`) ? null : e)); });
  if (moved.size === 0) return;
  const have = keys(back, () => true);
  walk(live, (t) => {
    const to = places.get(t.id);
    if (!to || stays(t.id)) return;
    const kids = kidIds(to);
    for (const kind of KINDS) {
      const come = entriesOf(t, kind).filter((e) => typeof e.id === 'string' && !have.has(`${kind} ${e.id}`) && idsOf(e)?.some((id) => moved.has(id) && kids.includes(id)));
      if (come.length > 0) put(to, kind, [...((to[kind] as Json[] | undefined) ?? []), ...(JSON.parse(JSON.stringify(come)) as Json[])]);
    }
  });
}

/** The children of [t] fold away: the spans over them go with them; a frame round [t] itself stays, unless [own]. */
export function dropSpans(t: RawTopic, own = false): void {
  each(t, (e, kind) => (!own && kind === 'boundaries' && e.range === 'master' ? e : null));
}

/** All spans of [from] and the Nodes of its summaries go to [to], which has (or gets) its children too. */
export function moveSpans(from: RawTopic, to: RawTopic): void {
  keepSpans(from);
  keepSpans(to);
  for (const kind of KINDS) {
    const list = from[kind];
    if (!Array.isArray(list)) continue;
    put(to, kind, [...((to[kind] as Json[] | undefined) ?? []), ...(list as Json[])]);
    delete from[kind];
  }
  const topics = summariesOf(from);
  if (topics.length === 0) return;
  for (const s of topics) takeSummary(from, s);
  to.children = { ...to.children, summary: [...summariesOf(to), ...topics] };
}

// ------------------------------------------------------------------ two versions of a map

/** [root] with ids on all its spans, so versions can be compared: a copy when any is without; [root] itself otherwise. */
export function comparable<T extends { rootTopic: RawTopic }>(sheet: T): T {
  if (!anySpans(sheet.rootTopic)) return sheet;
  const copy = JSON.parse(JSON.stringify(sheet)) as T;
  keepAllSpans(copy.rootTopic);
  forgetGone(copy.rootTopic);
  return copy;
}

/** A Node's fields without which Nodes its spans are round: that only follows from what was done with its children. */
export function withoutRounds(fields: Json): Json {
  if (!KINDS.some((k) => Array.isArray(fields[k]))) return fields;
  const out = { ...fields };
  for (const k of KINDS) if (Array.isArray(fields[k])) out[k] = (fields[k] as unknown[]).map(plain);
  return out;
}
/** The fields of a Node without the spans whose Nodes all went from under it ([kids]: its children now): that is no change of the Node itself. */
export function withoutLeft(fields: Json, kids: readonly string[]): Json {
  const out = { ...fields };
  for (const k of KINDS) {
    if (!Array.isArray(fields[k])) continue;
    const list = (fields[k] as unknown[]).filter((e) => !isObject(e) || !overChildren(e) || !idsOf(e)?.length || idsOf(e)!.some((id) => kids.includes(id)));
    if (list.length > 0) out[k] = list; else delete out[k];
  }
  return out;
}
export const plain = (e: unknown): unknown => {
  if (!isObject(e) || !overChildren(e)) return e;
  const { range: _range, [IDS_KEY]: _ids, ...rest } = e;
  return rest;
};

export const isSpanList = (key: string): key is Kind => (KINDS as readonly string[]).includes(key);

/**
 * One list of spans changed on two sides since [base] (all three with their ids: comparable()). Each span on its own:
 * a Node both sides did not take out of it is in it, also one only one side put in; its other fields are chosen by [pick].
 * One taken away on one side stays away, unless the other side changed more than which Nodes it is round. A Node a side
 * does not have ([there]) was deleted there, not taken out: if the merge keeps it, it is still in the span. Null when the
 * entries have no ids to tell them apart: then the list is chosen whole.
 */
export function mergeSpans(
  base: unknown, mine: unknown, theirs: unknown, later: 'mine' | 'theirs', pick: (base: unknown, mine: unknown, theirs: unknown) => unknown, same: (a: unknown, b: unknown) => boolean,
  there: { mine: (id: string) => boolean; theirs: (id: string) => boolean } = { mine: () => true, theirs: () => true },
): Json[] | null {
  const lists: unknown[] = [base, mine, theirs].map((v) => v ?? []);
  if (!lists.every((l): l is Json[] => Array.isArray(l) && l.every((e) => isObject(e) && typeof e.id === 'string'))) return null;
  const [B, M, T] = (lists as Json[][]).map((l) => new Map(l.map((e) => [e.id as string, e])));
  const out: Json[] = [];
  for (const id of new Set(later === 'mine' ? [...M.keys(), ...T.keys()] : [...T.keys(), ...M.keys()])) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (!m || !t) {
      const one = (m ?? t)!;
      const had = b ? idsOf(b) ?? [] : [];
      if (!b || !same(plain(b), plain(one)) || (had.length > 0 && !had.some(m ? there.theirs : there.mine))) out.push(one);
      continue;
    }
    const last = later === 'mine' ? m : t;
    const e: Json = {};
    for (const k of new Set([...Object.keys(last), ...Object.keys(m), ...Object.keys(t)])) {
      const v = k === IDS_KEY ? mergeIds(b && idsOf(b), idsOf(m), idsOf(t), later, there)
        : k === 'range' && overChildren(m) && overChildren(t) ? last.range // (written again from the ids)
        : pick(b?.[k], m[k], t[k]);
      if (v !== undefined) e[k] = v;
    }
    if (e.range === 'master') delete e[IDS_KEY];
    out.push(e);
  }
  return out;
}

/**
 * After a merge settled: a span one side's Nodes took along and the other side changed or took elsewhere is there twice.
 * It is one again, where most of its Nodes are, its fields chosen by [pick] from the three versions ([base], [mine],
 * [theirs]: central Nodes).
 */
export function joinTwins(
  root: RawTopic, base: RawTopic | undefined, mine: RawTopic, theirs: RawTopic, pick: (holder: RawTopic, kind: Kind, base: unknown, mine: unknown, theirs: unknown) => unknown,
): void {
  /** Every span of a map by its kind and id; [size]: how much says that it belongs there. */
  const read = (side: RawTopic): Map<string, { t: RawTopic; kind: Kind; e: Json; size: number }[]> => {
    const all = new Map<string, { t: RawTopic; kind: Kind; e: Json; size: number }[]>();
    walk(side, (t, _parent, list) => {
      for (const kind of KINDS) {
        for (const e of entriesOf(t, kind)) {
          if (typeof e.id !== 'string') continue;
          // (A Node's own frame, once round it as a child, is right while the Node floats.)
          const size = e.range === 'master' ? (list === 'detached' ? 1 : 0) : idsOf(e)?.length ?? 0, key = `${kind} ${e.id}`;
          all.set(key, [...(all.get(key) ?? []), { t, kind, e, size }]);
        }
      }
    });
    return all;
  };
  const twins = [...read(root)].filter(([, list]) => list.length > 1);
  if (twins.length === 0) return;
  const [B, M, T] = [base, mine, theirs].map((side) => (side ? read(side) : new Map<string, { e: Json }[]>()));
  for (const [key, list] of twins) {
    const m = M.get(key), th = T.get(key), b = B.get(key)?.[0].e;
    if (m?.length !== 1 || th?.length !== 1) continue; // (the file itself has two: not for a merge to choose)
    const at = list.reduce((x, y) => (y.size > x.size ? y : x)), one: Json = {};
    for (const k of new Set([...Object.keys(at.e), ...Object.keys(m[0].e), ...Object.keys(th[0].e)])) {
      const v = k === IDS_KEY || k === 'range' ? at.e[k] : pick(at.t, at.kind, b?.[k], m[0].e[k], th[0].e[k]);
      if (v !== undefined) one[k] = v;
    }
    for (const t of new Set(list.map((x) => x.t))) each(t, (e) => (e === at.e ? one : list.some((x) => x.e === e) ? null : e));
  }
}

/**
 * Before a merge settles: the Nodes both sides ([mine], [theirs]: central Nodes) have in a span are what it is round, with
 * the ones only one side put there as far as they still stand with them (the other side may have moved those away). When
 * all it named are deleted, it is round what the side changed last ([later]) has in it, or the other one.
 */
export function holdCommon(root: RawTopic, mine: RawTopic, theirs: RawTopic, later: 'mine' | 'theirs'): void {
  const read = (side: RawTopic): Map<string, string[]> => {
    const all = new Map<string, string[]>();
    walk(side, (t) => { for (const kind of KINDS) for (const e of entriesOf(t, kind)) all.set(`${t.id} ${kind} ${String(e.id)}`, idsOf(e) ?? []); });
    return all;
  };
  const [M, T] = [mine, theirs].map(read);
  if (M.size === 0 || T.size === 0) return;
  const there = idsIn(root);
  walk(root, (t) => {
    if (!hasSpans(t)) return;
    const kids = kidIds(t);
    each(t, (e, kind) => {
      const key = `${t.id} ${kind} ${String(e.id)}`, m = M.get(key), th = T.get(key), ids = overChildren(e) ? idsOf(e) : null;
      if (m && th && pointsNowhere(e, there)) {
        const left = (later === 'mine' ? [m, th] : [th, m]).find((s) => s.some((x) => kids.includes(x))), at = left && stretchOf(kids, left);
        return at ? written(e, kids, at) : e;
      }
      if (!m || !th || !ids || !ids.some((x) => m.includes(x) && th.includes(x) && kids.includes(x))) return e;
      const at = movedStretch(kids, ids, new Set(ids.filter((x) => !m.includes(x) || !th.includes(x))));
      return at ? written(e, kids, at) : e;
    });
  });
}

/**
 * After a merge settled: a frame one side took away ([mine], [theirs], [base]: central Nodes) while the other only took
 * it along to another parent stays away. Not when its Nodes, or the one they were under, are gone on that
 * side too: then it went with them.
 */
export function dropTakenAway(root: RawTopic, base: RawTopic, mine: RawTopic, theirs: RawTopic, same: (a: unknown, b: unknown) => boolean): void {
  const read = (side: RawTopic): { frames: Map<unknown, { e: Json; on: string }>; nodes: Set<string> } => {
    const frames = new Map<unknown, { e: Json; on: string }>(), nodes = new Set<string>();
    walk(side, (t) => { nodes.add(t.id); for (const e of entriesOf(t, 'boundaries')) if (typeof e.id === 'string') frames.set(e.id, { e, on: t.id }); });
    return { frames, nodes };
  };
  const [B, M, T] = [base, mine, theirs].map(read);
  const named = (e: Json): Json => { const { range: _range, [IDS_KEY]: _ids, ...rest } = e; return rest; };
  const away = new Set<unknown>();
  for (const [id, was] of B.frames) {
    const here = M.frames.get(id) ?? T.frames.get(id), without = M.frames.has(id) ? T : M;
    if (here && !without.frames.has(id) && same(named(was.e), named(here.e)) && without.nodes.has(was.on) && (idsOf(was.e) ?? []).some((x) => without.nodes.has(x))) away.add(id);
  }
  if (away.size > 0) walk(root, (t) => { if (hasSpans(t)) each(t, (e, kind) => (kind === 'boundaries' && away.has(e.id) ? null : e)); });
}

function mergeIds(
  base: string[] | null | undefined, mine: string[] | null, theirs: string[] | null, later: 'mine' | 'theirs', there: { mine: (id: string) => boolean; theirs: (id: string) => boolean },
): string[] | undefined {
  if (!mine || !theirs) return mine ?? theirs ?? undefined;
  const all = [...new Set([...mine, ...theirs])].filter((x) => !base?.includes(x) || ((mine.includes(x) || !there.mine(x)) && (theirs.includes(x) || !there.theirs(x))));
  return all.length > 0 ? all : later === 'mine' ? mine : theirs;
}

/**
 * The summaries of a merged Node whose summary Nodes are [topics] now: one whose Node went elsewhere ([known]: it was in
 * one of the versions) goes, and a Node that is still there keeps the bracket one of [sides] has for it.
 */
export function matchSummaries(list: unknown, topics: readonly string[], known: (id: string) => boolean, sides: readonly unknown[]): Json[] | undefined {
  const own = Array.isArray(list) ? (list as Json[]) : [];
  const out = own.filter((e) => !isObject(e) || typeof e.topicId !== 'string' || topics.includes(e.topicId) || !known(e.topicId));
  for (const id of topics) {
    if (out.some((e) => isObject(e) && e.topicId === id)) continue;
    const e = sides.flatMap((s) => (Array.isArray(s) ? (s as unknown[]) : [])).find((x): x is Json => isObject(x) && x.topicId === id);
    if (e) out.push(e);
  }
  return out.length > 0 ? out : undefined;
}
