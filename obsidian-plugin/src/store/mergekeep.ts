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
import type { RawTopic } from '../xmind';
import { type Side, canon, isObject, keyed, mergeById, mergeOrder, pick, pickField, unseen } from './threeway';

type Json = Record<string, unknown>;

/** Who is told what both sides changed. A record is named by its id and title ('' when neither is known). */
export interface KeepClashes {
  /** The later side's was kept; [what]: the field, or 'deleted'. */
  clash(id: string, title: string, what: string): void;
  /** What [side] changed on a card is left out: the other one took the card out of the file ('taken'), or shows the [file] of the card itself another way, or no more ('shown'). */
  leftOut(what: 'taken' | 'shown', id: string, title: string, side: Side, file?: string): void;
  /** Is there a Node [id] on that side, in its map or kept for a line of any file? */
  has: Record<Side, (id: string) => boolean>;
}

/** All that [t], which shows an .md, keeps records of: each id with the file its line is in, also for the files in that file. */
export function idsKept(t: RawTopic, out = new Map<string, string>()): Map<string, string> {
  const file = docOf(t)?.file ?? '';
  for (const r of keptRecords(t)) {
    if (typeof r.id === 'string') out.set(r.id, file);
    if (isObject(r.more)) idsKept(r.more as unknown as RawTopic, out);
  }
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
    if (!isObject(task)) return { rest: undefined, said: { shown }, own: false };
    const { status, done, ...rest } = task;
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

const titleOf = (...rs: (Json | undefined)[]): string => {
  for (const r of rs) if (typeof r?.title === 'string' && r.title.trim() !== '') return r.title.split('\n')[0].trim();
  return '';
};

/** A record both sides have (its line, `n`, is written by the caller). */
function mergeRecord(b: Json | undefined, m: Json, t: Json, later: Side, say: KeepClashes): Json {
  const was = b && canon(bare(b)), one = canon(bare(m)), two = canon(bare(t)), [l, e] = later === 'mine' ? [m, t] : [t, m];
  if (one === two) return l.title === undefined && e.title !== undefined ? { ...l, title: e.title } : l;
  if (one === was) return t;
  if (two === was) return m;
  const id = String(m.id), title = titleOf(l, e, b);
  const clash = (what: string) => (): void => say.clash(id, title, what);
  const out: Json = { id };

  // Its words: of the side that changed them. (They are in the .md, so both having changed them is no loss, but it is the same thing changed.
  // The title is there only to name the line once it is gone: an old one is better than none.)
  const wordsOf = (r: Json): Json => ({ h: r.h, tl: r.tl, title: r.tl !== undefined || r.nt !== undefined ? r.title : undefined });
  const words = pick(b && wordsOf(b), wordsOf(m), wordsOf(t), later, clash('title'))!;
  const from = canon(words) === canon(wordsOf(l)) ? l : e;
  out.h = from.h;
  if (from.tl !== undefined) out.tl = from.tl;
  const name = from.title ?? (from === l ? e : l).title;
  if (name !== undefined) out.title = name;

  const more = (r: Json | undefined): Json => (isObject(r?.more) ? r.more : {});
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
    const part = (r: Json | undefined): string => { const x = r ? bare(r) : {}; return canon([WITH_FILE.map((k) => more(x)[k]), WITH_FILE_TOO.map((k) => x[k])]); };
    if (part(o) !== part(b)) say.leftOut('shown', id, title, other, (docOf(mm as unknown as RawTopic) ?? docOf(mt as unknown as RawTopic))!.file);
  } else if (shapes[1] === 'tree') {
    skip.add(KEEP_KEY);
    done.add('task');
    const keep = shapes[0] === 'tree' || !b ? mergeKept(mb[KEEP_KEY], mm[KEEP_KEY], mt[KEEP_KEY], later, say) : null;
    const kept = keep ?? pick(mb[KEEP_KEY], mm[KEEP_KEY], mt[KEEP_KEY], later, clash(KEEP_KEY));
    const said = (r: Json | undefined): Shown => { const k = more(r)[KEEP_KEY]; return { task: r?.task, shown: isObject(k) ? k.shown : undefined }; };
    ({ task, shown } = mergeShown(said(b), said(m), said(t), later, clash('task')));
    if (task !== undefined) out.task = task;
    if (isObject(kept)) all[KEEP_KEY] = withShown(kept, shown);
  }
  for (const k of new Set([...Object.keys(mm), ...Object.keys(mt)])) {
    if (skip.has(k)) continue;
    const v = pickField(k, mb[k], mm[k], mt[k], later, clash(k), say.has);
    if (v !== undefined) all[k] = v;
  }
  if (Object.keys(all).length > 0) out.more = all;
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
    if (done.has(k)) continue;
    const v = pick(b?.[k], m[k], t[k], later, clash(k));
    if (v !== undefined) out[k] = v;
  }
  return out;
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
 * What is kept for the lines of one .md, three ways, card by card. Null when a side cannot be read: the caller chooses
 * one of them as a whole. A [base] that is not there yet (a file nobody opened in the map before) counts as empty.
 */
export function mergeKept(base: unknown, mine: unknown, theirs: unknown, later: Side, say: KeepClashes): Json | null {
  const B = read(base ?? { v: 1 }), M = read(mine), T = read(theirs);
  if (!B || !M || !T) return null;
  const [kb, km, kt] = [(base ?? {}) as Json, mine as Json, theirs as Json];

  const merged = new Map<string, Json>();
  const ids: Record<List, Set<string>> = { lines: new Set(), orphans: new Set() };
  for (const id of new Set([...M.at.keys(), ...T.at.keys()])) {
    const b = B.at.get(id), m = M.at.get(id), t = T.at.get(id);
    if (m && t) {
      merged.set(id, mergeRecord(b?.r, m.r, t.r, later, say));
      ids[pick(b?.list, m.list, t.list, later, () => {})!].add(id);
      continue;
    }
    // On one side only: new there, or its line went on the other.
    const one = (m ?? t)!, side: Side = m ? 'mine' : 'theirs', other: Side = m ? 'theirs' : 'mine';
    if (b) {
      if (canon(bare(b.r)) === canon(bare(one.r))) continue;
      const title = titleOf(one.r, b.r);
      // It is somewhere else on the other one (dragged out of the file): never twice.
      if (say.has[other](id)) { say.leftOut('taken', id, title, side); continue; }
      say.clash(id, title, 'deleted');
    }
    merged.set(id, one.r);
    ids[one.list].add(id);
  }

  // Each in its list, in the order of the text as far as that can be known: the lines stand as far apart as they did.
  const listOf = (list: List): Json[] => {
    const keep = ids[list], here = (s: Read): string[] => s.ids[list].filter((id) => keep.has(id));
    let last = -1;
    return mergeOrder(here(B), here(M), here(T), later, keep).map((id) => {
      const r = merged.get(id)!, [b, m, t] = [B, M, T].map((s) => (s.at.get(id)?.list === list ? s.at.get(id) : undefined));
      const { r: seen, gap } = (later === 'mine' ? m ?? t : t ?? m)!;
      if (list === 'orphans' || (seen.n as number) < 0) return { ...r, n: seen.n };
      last += Math.max(1, m && t ? pick(b?.gap, m.gap, t.gap, later, () => {})! : gap);
      return { ...r, n: last };
    });
  };
  const out: Json = {};
  const whole = (): void => say.clash('', '', KEEP_KEY);
  for (const k of new Set([...Object.keys(km), ...Object.keys(kt)])) {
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
