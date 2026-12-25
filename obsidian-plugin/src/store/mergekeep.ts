// Merging what a map keeps for the lines of an .md that it shows as Nodes or a board (`formaKeep`, note/keep.ts): a time,
// tags, a status, all that Markdown has no place for (review 2026-12-24, 1). It is one field of the Node that shows the
// file, with a record for each line. Two devices that each changed another card of the file changed that one field both,
// so it is merged record by record here, by the rules store/merge.ts has for the Nodes of a map. The words are in the .md,
// which is merged by its lines on its own (store/linemerge.ts) and may come later than the map: nothing here knows them. A
// record whose line is not there when the file is read waits on the Node, as ever. A pure calculation.

import { KANBAN_KEY } from '../board/display';
import { DOC_KEY, docOf } from '../dockey';
import { KEEP_KEY, keptRecords } from '../note/keep';
import { NOTE_FLAG } from '../note/model';
import type { RawSheet, RawTopic } from '../xmind';
import { plain as plainSpan } from '../spans';
import { isLineId, seenButFor } from './fold';
import { type Has, type Side, canon, isObject, keyed, mergeById, mergeOrder, pick, pickField, unseen } from './threeway';

type Json = Record<string, unknown>;

/** Where a Node is: a line of the .md [file] that Node [on] shows, or in the map itself ('' for both). */
export interface Place { on: string; file: string }

/** Who is told what both sides changed. A record is named by its id and title ('' when neither is known). */
export interface KeepClashes {
  /** The later side's was kept; [what]: the field, 'deleted' or 'place'. */
  clash(id: string, title: string, what: string): void;
  /**
   * What [side] changed on a card is left out: the other one took the card out of the file ('taken'), made it a file
   * ('moved'), shows its [file] another way ('shown'), or no more ('unfiled').
   */
  leftOut(what: 'taken' | 'moved' | 'shown' | 'unfiled', id: string, title: string, side: Side, file?: string): void;
  /** Where Node [id] is on that side, in its map or in any file. */
  where(side: Side | 'base', id: string): Place | undefined;
  /** Does a connection, a Boundary or a Summary on that side name the line [id]? */
  named(side: Side, id: string): boolean;
  /** Has this device had the text [seen] (dockey.ts) after the one of the [base]? */
  had?(seen: string, base: string | undefined): boolean;
  /** Did the text [seen] come from the file as it is, with nothing typed here that the file had not? */
  came?(seen: string): boolean;
  /** Was nothing kept for the line [id] when this device read it? */
  read?(id: string): boolean;
  /** Is the line [id] here to stay on this side, though the other has none and nothing is kept for it? */
  stays?(id: string): boolean;
}

/** All that Node [id], [t], which shows an .md, keeps records of, also for the files in its file: where the line of each is. */
export function idsKept(id: string, t: RawTopic, out = new Map<string, Place>()): Map<string, Place> {
  const here: Place = { on: id, file: docOf(t)?.file ?? '' };
  for (const r of keptRecords(t)) {
    if (typeof r.id !== 'string' || r.id === id) continue; // (its own is no line)
    out.set(r.id, here);
    if (isObject(r.more)) idsKept(r.id, r.more as unknown as RawTopic, out);
  }
  return out;
}

/** The Nodes in the files that Node [id], [t], shows that show a file themselves. */
export function docsKept(id: string, t: RawTopic, out = new Set<string>()): Set<string> {
  if (docOf(t)) out.add(id);
  for (const r of keptRecords(t)) if (typeof r.id === 'string' && r.id !== id && isObject(r.more)) docsKept(r.id, r.more as unknown as RawTopic, out);
  return out;
}

// ------------------------------------------------------------------ the status a file's Node shows

/** The task fields of a Node that shows a file, and the status its cards had when it was folded (`formaKeep.shown`). */
interface Shown { task: unknown; shown: unknown }

/**
 * The status of a Node that shows a file follows from its cards and is written beside them (note/keep.ts settleFolded):
 * two devices that each finished another card wrote another status, or another day, and nobody changed the same thing. It
 * is worked out again once the cards are read. Only one that is not what the cards said (set while the file was not
 * there) was given by a person. The other task fields (its Sprint, its rank) are chosen as on any Node.
 */
export function mergeShown(base: Shown, mine: Shown, theirs: Shown, later: Side, clash: () => void): Shown {
  const parts = ({ task, shown }: Shown): { rest: unknown; said: Json; own: boolean } => {
    // (Not started is no field: a Node without one, whose cards said another status, was set back by a person.)
    const { status, done, ...rest } = isObject(task) ? task : {};
    return { rest: Object.keys(rest).length ? rest : undefined, said: { status, done, shown }, own: (status ?? 'backlog') !== (shown ?? 'backlog') };
  };
  const b = parts(base), m = parts(mine), t = parts(theirs);
  const own = m.own === t.own ? null : m.own ? m : t;
  const only = canon(m.said) === canon(b.said) || canon(t.said) === canon(b.said);
  const said = !only && own ? own.said : pick(b.said, m.said, t.said, later, m.own && t.own ? clash : () => {})!;
  const rest = pick(b.rest, m.rest, t.rest, later, clash);
  const task: Json = { ...(rest as Json | undefined) };
  for (const k of ['status', 'done']) if (said[k] !== undefined) task[k] = said[k];
  return { task: Object.keys(task).length || (isObject(mine.task) && isObject(theirs.task)) ? task : undefined, shown: said.shown };
}

// ------------------------------------------------------------------ one record

/** What a record is about: a line, a line that is a file shown as a note box, or one shown as Nodes. */
const shapeOf = (r: Json | undefined): '' | 'note' | 'tree' => {
  const doc = isObject(r?.more) ? docOf(r.more as unknown as RawTopic) : null;
  return doc === null ? '' : doc.view === 'note' ? 'note' : 'tree';
};
/** Of a card: what goes with the file it shows, or with the Nodes under it that are in the file. */
const WITH_FILE = [DOC_KEY, KEEP_KEY, KANBAN_KEY, NOTE_FLAG, 'notes', 'branch', 'boundaries', 'summaries', 'children'];
const WITH_FILE_TOO = ['task', 'nt', 'fold'];
/** Where a line stood and what it said: the .md says so itself. */
const WORDS = ['n', 'h', 'tl', 'title'];

/** Record [r] without what follows from the text alone: a line that others were put above, or that was only read again, is not changed. */
function bare(r: Json): Json {
  const out: Json = { ...r };
  delete out.n;
  if (r.tl === undefined && r.nt === undefined) delete out.title;
  if (isObject(r.more) && DOC_KEY in r.more) {
    const more: Json = { ...r.more, [DOC_KEY]: unseen(r.more[DOC_KEY]) }, keep = more[KEEP_KEY];
    const list = (v: unknown): unknown => (Array.isArray(v) ? v.map((x) => (isObject(x) ? bare(x) : x)) : v);
    if (isObject(keep)) more[KEEP_KEY] = { ...keep, lines: list(keep.lines), orphans: list(keep.orphans) };
    out.more = more;
  }
  return out;
}

/**
 * What a person gave a card, for one that is gone on the other side: not its words, which are in the .md (a clash there is said
 * there, and what the .forma has of them may be older), nor the colour its branch has, which every card of a list gets when one of them goes.
 */
function given(x: Json): Json {
  const { h: _h, ...out } = bare(x);
  if (x.nt === undefined) { delete out.title; delete out.tl; }
  if (!isObject(out.more)) return out;
  const { formaColour: _colour, ...more } = out.more, keep = more[KEEP_KEY];
  const list = (v: unknown): unknown => (Array.isArray(v) ? v.map((y) => (isObject(y) ? given(y) : y)) : v);
  if (isObject(keep)) more[KEEP_KEY] = { ...keep, lines: list(keep.lines), orphans: list(keep.orphans) };
  if (Object.keys(more).length) out.more = more; else delete out.more;
  return out;
}

/**
 * What a Node that shows an .md keeps for its lines, [kept], without their words: words changed in the file are no change of the Node
 * (deleted on the other side, it stays deleted, and the file has them).
 */
export function noWords(kept: unknown): unknown {
  if (!isObject(kept)) return kept;
  const record = (r: unknown): unknown => {
    if (!isObject(r)) return r;
    const { h: _h, ...out } = bare(r);
    return isObject(out.more) && KEEP_KEY in out.more ? { ...out, more: { ...out.more, [KEEP_KEY]: noWords(out.more[KEEP_KEY]) } } : out;
  };
  const list = (v: unknown): unknown => (Array.isArray(v) ? v.map(record) : v);
  return { ...kept, lines: list(kept.lines), orphans: list(kept.orphans) };
}

const titleOf = (...rs: (Json | undefined)[]): string => {
  for (const r of rs) if (typeof r?.title === 'string' && r.title.trim() !== '') return r.title.split('\n')[0].trim();
  return '';
};

/** Did at most one of the two sides change it? */
const same3 = ([b, m, t]: unknown[]): boolean => canon(m) === canon(b) || canon(t) === canon(b) || canon(m) === canon(t);

/**
 * Done on both, on two days, and neither is the day in the base: a card that was ticked once. Who reads the tick before the .forma
 * takes the day the .md was last changed (mapdocs.ts dayOf), which is never before the real one: that is the first.
 */
function sameDay(b: Json | undefined, m: Json, t: Json): [Json, Json] {
  const day = (r: Json | undefined): string | undefined => (isObject(r?.task) && r.task.status === 'done' && typeof r.task.done === 'string' ? r.task.done : undefined);
  const [was, one, two] = [day(b), day(m), day(t)];
  if (one === undefined || two === undefined || one === two || one === was || two === was) return [m, t];
  const done = one < two ? one : two, on = (r: Json): Json => ({ ...r, task: { ...(r.task as Json), done } });
  return [on(m), on(t)];
}

/** A record both sides have (its line, `n`, is written by the caller), of the file Node [on] shows. */
function mergeRecord(on: string, b: Json | undefined, m: Json, t: Json, later: Side, say: KeepClashes): Json {
  [m, t] = sameDay(b, m, t);
  const was = b && canon(bare(b)), one = canon(bare(m)), two = canon(bare(t)), [l, e] = later === 'mine' ? [m, t] : [t, m];
  if (one === two) return l.title === undefined && e.title !== undefined ? { ...l, title: e.title } : l;
  const id = String(m.id), title = titleOf(l, e, b), more = (r: Json | undefined): Json => (isObject(r?.more) ? r.more : {});
  const doc = (r: Json | undefined): ReturnType<typeof docOf> => docOf(more(r) as unknown as RawTopic);
  // Its own file was brought back into the one it is in on one side: what the other typed in that file since is not there.
  /** Is the text that side has of it one this device had too? Then no words were typed in it there. */
  const old = (side: Side, r: Json): boolean => side === 'theirs' && !!say.had?.(doc(r)?.seen ?? '', doc(b)?.seen);
  for (const [side, r, o] of [['mine', m, t], ['theirs', t, m]] as const) if (doc(b) && doc(r) && !doc(o) && doc(r)!.seen !== doc(b)!.seen && !old(side, r)) say.leftOut('unfiled', id, title, side, doc(r)!.file);
  if (one === was) return t;
  if (two === was) return m;
  const clash = (what: string) => (): void => say.clash(id, title, what);
  const out: Json = { id };

  // Its words: of the side that changed them. (They are in the .md, whose merge says it when both changed them; the base here may have older
  // ones than both had for long. Only a title with more lines, or a note, is kept here alone.
  // The title is there only to name the line once it is gone: an old one is better than none.)
  const wordsOf = (r: Json): Json => ({ h: r.h, tl: r.tl, title: r.tl !== undefined || r.nt !== undefined ? r.title : undefined });
  // (No base has a line that was typed outside Forma: its id tells which side has its first words, where one has them. Two that differ are no clash.)
  const first = b ? undefined : [m, t].find((r) => typeof r.title === 'string'), typed = first && isLineId(id, on, first.title as string);
  const words = b ? pick(wordsOf(b), wordsOf(m), wordsOf(t), later, [m, t].some((r) => r.tl !== undefined || r.nt !== undefined) ? clash('title') : () => {})! : wordsOf(first === undefined ? l : typed ? (first === m ? t : m) : first);
  const from = canon(words) === canon(wordsOf(l)) ? l : e;
  out.h = from.h;
  if (from.tl !== undefined) out.tl = from.tl;
  const name = from.title ?? (from === l ? e : l).title;
  if (name !== undefined) out.title = name;

  const [mb, mm, mt] = [more(b), more(m), more(t)], all: Json = {};
  const done = new Set<string>(['id', 'more', ...WORDS]);
  let [task, shown]: unknown[] = [undefined, undefined];
  const shapes = [shapeOf(b), shapeOf(m), shapeOf(t)];
  const skip = new Set<string>();
  if (shapes[1] !== shapes[2]) {
    // Made a file, shown another way or brought back on one of the two: what goes with that is as it is there.
    const side: Side = shapes[1] === shapes[0] ? 'theirs' : shapes[2] === shapes[0] ? 'mine' : later, other: Side = side === 'mine' ? 'theirs' : 'mine';
    const [s, o] = side === 'mine' ? [m, t] : [t, m];
    for (const k of WITH_FILE) { skip.add(k); if (more(s)[k] !== undefined) all[k] = more(s)[k]; }
    for (const k of WITH_FILE_TOO) { done.add(k); if (s[k] !== undefined) out[k] = s[k]; }
    const part = (r: Json | undefined): string => { const x = r ? (old(other, o) ? given : bare)(r) : {}; return canon([WITH_FILE.map((k) => more(x)[k]), WITH_FILE_TOO.map((k) => x[k])]); };
    const what = shapeOf(s) === '' ? 'unfiled' : shapeOf(o) === '' ? 'moved' : 'shown';
    if (part(o) !== part(b)) say.leftOut(what, id, title, other, (doc(m) ?? doc(t))!.file);
  } else if (shapes[1] === 'tree') {
    skip.add(KEEP_KEY);
    done.add('task');
    const keep = shapes[0] === 'tree' || !b ? mergeKept(id, mb[KEEP_KEY], mm[KEEP_KEY], mt[KEEP_KEY], later, retold(doc(b), doc(m), doc(t), (seen, was) => !!say.had?.(seen, was), (seen) => !!say.came?.(seen)), say) : null;
    const kept = keep ?? pick(mb[KEEP_KEY], mm[KEEP_KEY], mt[KEEP_KEY], later, clash(KEEP_KEY));
    // (WIP is in the line of the card where that can say it, and not in its record: it is what its cards say, not a person.)
    const onLine = (r: Json | undefined): boolean => { const k = more(r)[KEEP_KEY]; return isObject(k) && k.shown === 'wip' && !(isObject(r?.task) && r.task.status !== undefined); };
    const said = (r: Json | undefined): Shown => { const k = more(r)[KEEP_KEY]; return { task: onLine(r) ? { ...(r!.task as Json | undefined), status: 'wip' } : r?.task, shown: isObject(k) ? k.shown : undefined }; };
    ({ task, shown } = mergeShown(said(b), said(m), said(t), later, clash('task')));
    if ((onLine(m) || onLine(t)) && isObject(task) && task.status === 'wip') { const { status: _wip, ...rest } = task; task = Object.keys(rest).length > 0 ? rest : undefined; }
    if (task !== undefined) out.task = task;
    if (isObject(kept)) all[KEEP_KEY] = withShown(kept, shown);
  }
  // A summary and its Node are in two fields, and there may be more than one: they are chosen together where both changed them.
  const sums = ([mb, mm, mt] as Json[]).map((x) => ({ summaries: x.summaries, children: x.children }));
  if (!skip.has('children') && !same3(sums)) {
    const { summaries, children } = pick(sums[0], sums[1], sums[2], later, clash('summaries'))!;
    if (summaries !== undefined) all.summaries = summaries;
    if (children !== undefined) all.children = children;
    skip.add('summaries').add('children');
  }
  const has: Has = { mine: (x) => !!say.where('mine', x), theirs: (x) => !!say.where('theirs', x) };
  for (const k of new Set([...Object.keys(mm), ...Object.keys(mt)])) {
    if (skip.has(k)) continue;
    const v = pickField(k, mb[k], mm[k], mt[k], later, clash(k), has);
    if (v !== undefined) all[k] = v;
  }
  // A Boundary that is gone from here on one side, with its cards, and was changed on the other: it is nowhere, or in two places.
  const frames = (x: Json): Map<unknown, unknown> => new Map((Array.isArray(x.boundaries) ? x.boundaries.filter(isObject) : []).map((e) => [e.id, plainSpan(e)]));
  const [fb, fm, ft] = [mb, mm, mt].map(frames);
  if (!skip.has('boundaries')) for (const [x, was] of fb) if (fm.has(x) !== ft.has(x) && canon(fm.get(x) ?? ft.get(x)) !== canon(was)) { clash('boundaries')(); break; }
  if (shapes[1] === 'tree' && shapes[2] === 'tree' && isObject(all[DOC_KEY])) all[DOC_KEY] = { ...all[DOC_KEY], seen: seenFor(all[KEEP_KEY], { kept: mm[KEEP_KEY], seen: doc(m)!.seen }, { kept: mt[KEEP_KEY], seen: doc(t)!.seen }, later) };
  if (Object.keys(all).length > 0) out.more = all;
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
    if (done.has(k)) continue;
    const v = pick(b?.[k], m[k], t[k], later, clash(k));
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// ------------------------------------------------------------------ connections

/** Every connection of [sheet], also those kept for the lines of an .md because an end is one: the lists they are in, each with the Node that has it ('' for the map). */
export function linksIn(sheet: RawSheet | undefined): { on: string; list: Json[] }[] {
  if (!sheet) return [];
  const out: { on: string; list: unknown }[] = [{ on: '', list: sheet.relationships }];
  const kept = (t: RawTopic): void => {
    if (isObject(t[KEEP_KEY])) out.push({ on: t.id, list: t[KEEP_KEY].links });
    for (const r of keptRecords(t)) if (isObject(r.more)) kept({ ...r.more, id: String(r.id) } as RawTopic);
  };
  const walk = (t: RawTopic): void => {
    kept(t);
    for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) (list as RawTopic[]).forEach(walk);
  };
  walk(sheet.rootTopic);
  return out.filter((l): l is { on: string; list: Json[] } => Array.isArray(l.list));
}
const linkLists = (sheet: RawSheet | undefined): Json[][] => linksIn(sheet).map((l) => l.list);
/** Where each connection of [sheet] is, by its id. */
const linkPlaces = (sheet: RawSheet | undefined): Map<unknown, string> => new Map(linksIn(sheet).flatMap(({ on, list }) => list.filter(isObject).map((x): [unknown, string] => [x.id, on])));

/**
 * A connection goes from the map to what is kept for a file when its card is dragged into the file, and back: one that is
 * in both places of the [merged] sheet now is the same one, chosen three ways, and one that is only in another place than
 * it was, and gone on the other side, was deleted. Changes [merged].
 */
export function joinLinks(merged: RawSheet, base: RawSheet | undefined, mine: RawSheet, theirs: RawSheet, later: Side, clash: (title: string) => void): void {
  const lists = linkLists(merged), at = new Map<string, Json[]>();
  for (const l of lists) for (const x of l) if (isObject(x) && typeof x.id === 'string') at.set(x.id, [...(at.get(x.id) ?? []), x]);
  const read = (s: RawSheet | undefined): Map<string, Json> => {
    const out = new Map<string, Json>();
    for (const x of linkLists(s).flat()) if (isObject(x) && typeof x.id === 'string' && !out.has(x.id)) out.set(x.id, x);
    return out;
  };
  const [B, M, T] = [read(base), read(mine), read(theirs)], was = linkPlaces(base), is = linkPlaces(merged);
  const now = new Map<unknown, Json | null>();
  for (const [id, xs] of at) {
    // Deleted on one side, and only in another place on the other: it is gone.
    const b = B.get(id), one = M.get(id) ?? T.get(id);
    if (b && M.has(id) !== T.has(id) && canon(b) === canon(one) && was.get(id) !== is.get(id)) { for (const x of xs) now.set(x, null); continue; }
    if (xs.every((x) => canon(x) === canon(xs[0]))) continue;
    const v = pick(B.get(id), M.get(id), T.get(id), later, () => clash(typeof xs[0].title === 'string' ? xs[0].title : '')) ?? xs[0];
    for (const x of xs) now.set(x, v);
  }
  if (now.size === 0) return;
  // (New lists: the ones here may be a side's own.)
  const change = (o: Json, k: string): void => { const l = o[k]; if (Array.isArray(l) && l.some((x) => now.has(x))) o[k] = l.map((x) => (now.has(x) ? now.get(x) : x)).filter((x) => x !== null); };
  const kept = (t: Json): void => {
    const keep = t[KEEP_KEY];
    if (!isObject(keep)) return;
    const copy: Json = { ...keep };
    change(copy, 'links');
    if (Array.isArray(copy.links) && copy.links.length === 0) delete copy.links;
    for (const list of ['lines', 'orphans']) if (Array.isArray(copy[list])) copy[list] = (copy[list] as unknown[]).map((r) => { if (!isObject(r) || !isObject(r.more)) return r; const more = { ...r.more }; kept(more); return { ...r, more }; });
    t[KEEP_KEY] = copy;
  };
  const walk = (t: RawTopic): void => { kept(t); for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) (list as RawTopic[]).forEach(walk); };
  change(merged, 'relationships');
  walk(merged.rootTopic);
}

// ------------------------------------------------------------------ all of them

/** [kept] saying that its Node showed the status [shown]. */
export function withShown(kept: Json, shown: unknown): Json {
  if (canon(kept.shown) === canon(shown)) return kept;
  const { shown: _shown, ...rest } = kept;
  return shown === undefined ? rest : { ...rest, shown };
}

/** The lists of records: the lines of the text, and those that wait for theirs. */
type List = 'lines' | 'orphans';
/** The records of one side by their ids, each with its list and how far it stands below the line before it. */
interface Read { at: Map<string, { r: Json; list: List; gap: number }>; ids: Record<List, string[]> }

/** [v] read; null when it cannot be (another version, damaged, an id that is there twice): then it is chosen as a whole. */
function read(v: unknown): Read | null {
  if (!isObject(v) || v.v !== 1) return null;
  const out: Read = { at: new Map(), ids: { lines: [], orphans: [] } };
  for (const list of ['lines', 'orphans'] as const) {
    const all = v[list] ?? [];
    if (!Array.isArray(all)) return null;
    let last = -1;
    for (const r of all as unknown[]) {
      if (!isObject(r) || typeof r.id !== 'string' || !Number.isInteger(r.n) || out.at.has(r.id)) return null;
      const n = r.n as number;
      out.at.set(r.id, { r, list, gap: n - last });
      out.ids[list].push(r.id);
      if (n >= 0) last = n;
    }
  }
  return out;
}

/**
 * The .md of one device can reach the other before its .forma does. The other then reads lines it has no record of, and
 * gives each a Node of its own, or takes a line for the wrong card where several moved. The .forma that comes later says
 * which cards they are. A record made that way that holds nothing, and that nothing on the map names, goes from [M] or [T], for
 * the one the other side has: the cards that have no line there only because of that are returned. Null when it cannot be told
 * which card a line is, or whether a person took something off a card: then one side is chosen as a whole and the other is in a copy.
 */
function sameLines(on: string, B: Read, M: Read, T: Read, words: Words, say: KeepClashes): Set<string> | null {
  const out = new Set<string>();
  /** Anything but its status, which the text says. */
  const more = (r: Json): boolean => { const { task, ...rest } = r; return holds(rest) || (isObject(task) && Object.keys(task).some((k) => k !== 'status' && k !== 'done')); };
  const mark = (r: Json): string => String(r.h ?? ''), rec = (S: Read, id: string): Json => S.at.get(id)!.r;
  /** [id] goes from [S] for [card] of the other side; false when something would go with it, or it was not made by reading. (No title is known where neither holds anything.) */
  const drop = (S: Read, side: Side, id: string, card: string): boolean => {
    const title = titleOf(rec(S, id), rec(S === M ? T : M, card));
    if (B.at.has(id) || (title !== '' && !isLineId(id, on, title)) || holds(rec(S, id)) || say.named(side, id)) return false;
    S.at.delete(id);
    S.ids.lines.splice(S.ids.lines.indexOf(id), 1);
    if (!S.at.has(card)) out.add(card);
    return true;
  };
  // A card that had something: the text was written on both, and it has nothing left on one. Its line may have been away and read again.
  // (With one text on both only a line this device read can be such a one.)
  if (words.mine && words.theirs) for (const [id, b] of B.at) if (more(b.r) && M.at.has(id) && T.at.has(id) && (!words.same || (!more(rec(M, id)) && say.read?.(id) !== false)) && more(rec(M, id)) !== more(rec(T, id))) return null;
  if (words.same) {
    // The very same text: a line is one card.
    const lineAt = (S: Read): Map<number, string> => new Map(S.ids.lines.map((id) => [rec(S, id).n as number, id]));
    const there = lineAt(T);
    for (const [n, id] of lineAt(M)) {
      const x = there.get(n);
      if (n >= 0 && x !== undefined && x !== id && !drop(M, 'mine', id, x) && !drop(T, 'theirs', x, id)) return null;
    }
    return out;
  }
  for (const [S, O, side] of [[M, T, 'mine'], [T, M, 'theirs']] as const) {
    const other = O.ids.lines.filter((id) => S.at.get(id)?.list !== 'lines');
    for (const id of [...S.ids.lines]) {
      if (B.at.has(id) || O.at.has(id)) continue;
      const i = other.findIndex((x) => { const title = titleOf(rec(O, x), rec(S, id)); return title !== '' && mark(rec(O, x)) === mark(rec(S, id)) && isLineId(id, on, title); });
      if (i < 0) continue;
      const [card] = other.splice(i, 1);
      if (!drop(S, side, id, card)) return null;
    }
  }
  // A card that waits here, for the line it has there was reworded since: is a line that was only read here, in that place, the card? It cannot be told.
  const wasRead = (r: Json, side: Side): boolean => { const id = String(r.id), title = titleOf(r); return (side === 'theirs' || say.read?.(id) !== false) && (title === '' || isLineId(id, on, title)); };
  for (const [S, O, side] of [[M, T, 'mine'], [T, M, 'theirs']] as const) {
    const at = new Map(S.ids.lines.map((id, i) => [id, i]));
    for (const [k, id] of O.ids.lines.entries()) {
      // (Or one that has no record here, since it was put in there: only this device knows which of its lines were just read.)
      const mine = S.at.get(id), waits = mine ? mine.list === 'orphans' : side === 'mine' && !B.at.has(id) && !out.has(id);
      if (!waits || (!holds(rec(O, id)) && !(mine && holds(mine.r)))) continue;
      const near = (list: string[]): number | undefined => { const x = list.find((y) => at.has(y)); return x === undefined ? undefined : at.get(x); };
      const from = near(O.ids.lines.slice(0, k).reverse()) ?? -1, to = near(O.ids.lines.slice(k + 1)) ?? S.ids.lines.length;
      if (S.ids.lines.slice(from + 1, Math.max(to, from + 1)).some((x) => !B.at.has(x) && !O.at.has(x) && wasRead(rec(S, x), side))) return null;
    }
  }
  const once = (S: Read): Map<string, string> => {
    const at = new Map<string, string>(), more = new Set<string>();
    for (const id of S.ids.lines) { const w = mark(rec(S, id)); if (w === '' || at.has(w)) more.add(w); else at.set(w, id); }
    for (const w of more) at.delete(w);
    return at;
  };
  const there = once(T);
  for (const [w, id] of once(M)) { const x = there.get(w); if (x !== undefined && x !== id && (B.at.has(x) || B.at.has(id))) return null; }
  return out;
}

/**
 * The text that [kept] is for (dockey.ts `seen`): that of the side it is as it was there, else a marked one. What both
 * sides changed is written before the merged text is there, and a device that still has its own must not take it for that one's.
 */
export function seenFor(kept: unknown, mine: { kept: unknown; seen: string | undefined }, theirs: { kept: unknown; seen: string | undefined }, later: Side): string | undefined {
  if (mine.seen === theirs.seen) return mine.seen;
  const plain = (v: unknown): string => canon(isObject(v) ? { ...v, shown: undefined } : v), now = plain(kept);
  for (const s of later === 'mine' ? [mine, theirs] : [theirs, mine]) if (plain(s.kept) === now) return s.seen;
  return seenButFor((later === 'mine' ? mine : theirs).seen, now);
}

type Doc = ReturnType<typeof docOf>;
/** Is the text of the .md another one than in the [base], on each side, and the [same] one on both? */
export type Words = Record<Side | 'same', boolean> & { /** Mine is the text the .md had when it came, with nothing typed here since. */ came?: boolean };
/**
 * (`seen` is the text a side had when it last wrote its records. The base may have an older one than both sides have had for
 * long, since words alone are not written to the .forma: where this device [had] the text of the other after that one, the other has not changed it. A text put back as it was before the
 * base, by an undo, is a change.)
 */
export function retold(base: Doc, mine: Doc, theirs: Doc, had: (seen: string, base: string | undefined) => boolean, came: (seen: string) => boolean = () => false): Words {
  const old = theirs?.seen !== undefined && !theirs.draft && theirs.seen !== mine?.seen && had(theirs.seen, base?.seen);
  if (old) return { mine: true, theirs: false, same: false };
  const other = (d: Doc): boolean => d?.seen !== base?.seen || !!d?.draft;
  return { mine: other(mine), theirs: other(theirs), same: other(mine) && mine?.seen === theirs?.seen && !mine?.draft && !theirs?.draft, came: !mine?.draft && came(mine?.seen ?? '') };
}

/** Does a record hold anything besides where its line is and the colour its branch was given (core/colours.ts)? */
const holds = (r: Json): boolean => ['task', 'fold', 'nt', 'round'].some((k) => r[k] !== undefined) || (isObject(r.more) && Object.keys(r.more).some((k) => k !== 'formaColour'));

/** Did both sides put in a card with the same words, and gave one of them something? The text may have one line for the two, or two in either order. */
function sameWords(B: Read, M: Read, T: Read): boolean {
  const fresh = (S: Read, O: Read): Json[] => S.ids.lines.filter((id) => !B.at.has(id) && !O.at.has(id)).map((id) => S.at.get(id)!.r);
  const mine = new Map<unknown, boolean>();
  for (const r of fresh(M, T)) mine.set(r.h, holds(r) || mine.get(r.h) === true);
  return fresh(T, M).some((r) => r.h !== '' && mine.has(r.h) && (mine.get(r.h) === true || holds(r)));
}

/**
 * What is kept for the lines of the .md that Node [on] shows, three ways, card by card. [words]: the sides whose text is another. Null when a side cannot be read: the caller chooses
 * one of them as a whole. A [base] that is not there yet (a file nobody opened in the map before) counts as empty.
 */
export function mergeKept(on: string, base: unknown, mine: unknown, theirs: unknown, later: Side, words: Words, say: KeepClashes): Json | null {
  const B = read(base ?? { v: 1 }), M = read(mine), T = read(theirs);
  if (!B || !M || !T) return null;
  const [kb, km, kt] = [(base ?? {}) as Json, mine as Json, theirs as Json];

  // (Only one of them changed it: nothing to tell apart.)
  const known = [mine, theirs].some((x) => canon(x) === canon(base)) ? new Set<string>() : sameLines(on, B, M, T, words, say);
  if (!known || sameWords(B, M, T)) return null;
  const merged = new Map<string, Json>();
  const ids: Record<List, Set<string>> = { lines: new Set(), orphans: new Set() };
  for (const id of new Set([...M.at.keys(), ...T.at.keys()])) {
    const b = B.at.get(id), m = M.at.get(id), t = T.at.get(id);
    if (m && t) {
      merged.set(id, mergeRecord(on, b?.r, m.r, t.r, later, say));
      // (Waiting on one and a line on the other: it is tried as a line, and waits again if that is not there.)
      ids[m.list === t.list ? m.list : 'lines'].add(id);
      continue;
    }
    // On one side only: new there, or its line went on the other.
    const one = (m ?? t)!, side: Side = m ? 'mine' : 'theirs', other: Side = m ? 'theirs' : 'mine';
    const there = say.where(other, id);
    if (known.has(id) && there?.on === '' && say.where('base', id)?.on !== '') {
      // Dragged onto the map there, and its line came back with the text: it is on the map, and that its words are here too is said.
      say.clash(id, titleOf(one.r, b?.r), 'place');
      continue;
    }
    if (b && !known.has(id) && !(m && say.stays?.(id))) {
      if (canon(given(b.r)) === canon(given(one.r))) {
        // Nothing here says that its line was not changed (a status is in the .md alone), and a changed line stays there: what
        // was kept for it waits, so that it has it again. One that is somewhere else has it there.
        // (One that was waiting on both had no line that could be changed, and one that waits here because its line went with the text
        // that came from the other side was deleted there.)
        if (there || !words[side] || (m && words.came && one.list === 'orphans') || words.same || !holds(one.r) || (one.list === 'orphans' && b.list === 'orphans')) continue;
        merged.set(id, one.r);
        ids.orphans.add(id);
        continue;
      }
      const title = titleOf(one.r, b.r);
      // It is somewhere else on the other one (dragged out of the file): never twice.
      if (there) { say.leftOut('taken', id, title, side); continue; }
      say.clash(id, title, 'deleted');
    } else if (there?.on === '' && !say.where('base', id)) {
      // Its line was typed outside Forma, so the base has no record of it: the other one dragged it onto the map.
      if (holds(one.r)) say.leftOut('taken', id, titleOf(one.r), side);
      continue;
    } else if (there && there.on !== '' && there.on !== say.where('base', id)?.on) {
      // Both dragged it, each into another file: it is where the later one put it. (Its words are a line of both files.)
      say.clash(id, titleOf(one.r), 'place');
      if (later !== side) continue;
    }
    merged.set(id, one.r);
    ids[one.list].add(id);
  }

  // Each in its list, in the order of the text as far as that can be known: the lines stand as far apart as they did.
  const listOf = (list: List): Json[] => {
    const keep = ids[list], here = (s: Read): string[] => s.ids[list].filter((id) => keep.has(id));
    let last = -1;
    const [b, m, t] = [here(B), here(M), here(T)];
    return mergeOrder(b, m, t, later, keep).map((id) => {
      const r = merged.get(id)!;
      if (list === 'orphans') return { ...r, n: -1 };
      const [b, m, t] = [B, M, T].map((s) => (s.at.get(id)?.list === list ? s.at.get(id) : undefined));
      const { r: seen, gap } = (later === 'mine' ? m ?? t : t ?? m)!;
      if ((seen.n as number) < 0) return { ...r, n: seen.n };
      last += Math.max(1, m && t ? pick(b?.gap, m.gap, t.gap, later, () => {})! : gap);
      return { ...r, n: last };
    });
  };
  const out: Json = {};
  const whole = (): void => say.clash('', '', KEEP_KEY);
  for (const k of new Set([...Object.keys(km), 'lines', 'orphans', ...Object.keys(kt)])) {
    if (k === 'lines' || k === 'orphans') { const list = listOf(k); if (list.length > 0) out[k] = list; continue; }
    const [b, m, t] = [kb[k], km[k], kt[k]];
    // (`shown` goes with the status the Node has: mergeShown. Connections have ids.)
    const v = k === 'links' && [b, m, t].every((x) => x === undefined || keyed(x))
      ? mergeById(b as unknown[] | undefined, (m as unknown[] | undefined) ?? [], (t as unknown[] | undefined) ?? [], later, whole)
      : pick(b, m, t, later, k === 'shown' ? () => {} : whole);
    if (v !== undefined && !(Array.isArray(v) && v.length === 0)) out[k] = v;
  }
  return out;
}
