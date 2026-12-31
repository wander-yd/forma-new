// What a note keeps for the branch it was folded from (docs/design/kanban-notebox-roundtrip.md).
//
// A map remembers the text it came from in formaSrc: what text has and a tree has no place for (markers,
// indents, blank lines). This is the other direction. "Back to note" removes the child topics, so everything a
// tree has and text has no place for goes into one field on the note, formaKeep: one record per line that was a
// topic, with its id, its task fields (status, Reference, manual, rank), and every other field it carried
// (priority markers, fold, width, position, what a newer Forma adds). When the note becomes a map again, each
// record goes back to its line, also after the text was edited (see match).
//
// Nothing is dropped. A record that finds no line any more waits on the topic (orphans) until its line comes
// back or restoreKept turns it into a child topic again. Damaged data counts as none: a note always opens.

import { RawSheet, RawTopic, attached, findTopic } from '../xmind';
import { clone } from '../core/ids';
import { bracketsOn, endsIn, lineKey, placesOf } from '../connectors';
import { KEEP_KEY } from './keepkey';
import { ENDS_KEY } from '../doorkey';
import { DOC_KEY, OPEN_KEY, docOf, openOf } from '../dockey';
import { align } from '../core/align';
import { reworded, sameWords, wordsIn } from '../core/reworded';
import { newId, parentOf } from '../edit';
import { noteOf, setNote } from './model';
import { NUMBERS_KEY, ORDERED, SRC_KEY, srcOf } from './source';
import { itemMarker } from './markers';
import { closeSpans, copySpans, isSpanList, moveSpan, ownFrames, putSpansBack, renameInSpans, settleSpans, spanIds, spansOf, spansToKeep, spansWithout } from '../spans';
import { boxOf, saysWip, takesBox } from './checkbox';
import { Status, TASK_KEY, TaskInfo, isLeafTask, rolledStatus, setStatus, taskOf, today } from '../board/model';

export { KEEP_KEY };

type Json = Record<string, unknown>;

/** What one line keeps. */
export interface KeptLine {
  /** The line of the note's text it stood on, counted from 0 as formaSrc.n is; -1 for a root that is no line. */
  n: number;
  /** A fingerprint of its title's first line, without indent and marker, so renumbering does not change it. */
  h: string;
  /** The topic's id: it gets it back if no other topic uses it by then. */
  id: string;
  /** Its title, when it carries something: so a record whose line is gone can still become a card with its text. */
  title?: string;
  /** Its formaTask, as it was. */
  task?: Json;
  /** Every other field text has no place for. */
  more?: Json;
  /** How many lines its title had, when more than one. */
  tl?: number;
  /** Its note, when the text has no way to hold it (a line under a heading would be a Node of its own): kept whole. */
  nt?: string;
  /** A floating part that folded into another part's note: where it stood. */
  at?: Point;
  /** It was folded itself when its branch was folded: what its own note kept about it. */
  fold?: KeptFold;
  /** A line of the note of a topic that was folded itself: that topic's id. */
  of?: string;
  /** It waits, and so do the others of a frame or summary round it: those, as on the topic they are under (`boundaries`, `summaries`, `children.summary`), by their ids. On the others of them it is {}. */
  round?: Json;
}

/** What a folded topic kept about itself, carried by its record while it is a line of another note. */
export interface KeptFold {
  shown?: Status;
  task?: Json;
  more?: Json;
  orphans?: KeptLine[];
}

interface Point { x: number; y: number }

export interface Kept {
  v: 1;
  /** A topic that kept its parent: the status it showed when it was folded (to see a change made since). */
  shown?: Status;
  /** Where the note stood when other floating parts folded into it (they go back to where they were from it). */
  at?: Point;
  lines?: KeptLine[];
  /** Records that found no line the last time the note became a map. They are never dropped. */
  orphans?: KeptLine[];
  /** Relationships cut because one of their ends was folded away. */
  links?: Json[];
  /** A note box that was a board (Kanban 6b): its Progress when it folded, shown as a mark on the note. */
  progress?: { done: number; total: number };
}

const isObject = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStatus = (s: unknown): s is Status => s === 'backlog' || s === 'wip' || s === 'done';

const isPoint = (v: unknown): v is Point => isObject(v) && Number.isFinite(v.x) && Number.isFinite(v.y);

function validFold(v: unknown): v is KeptFold {
  return isObject(v) && (v.shown === undefined || isStatus(v.shown)) && (v.task === undefined || isObject(v.task))
    && (v.more === undefined || isObject(v.more)) && (v.orphans === undefined || (Array.isArray(v.orphans) && v.orphans.every(validLine)));
}

function validLine(v: unknown): v is KeptLine {
  return isObject(v) && typeof v.n === 'number' && Number.isInteger(v.n) && typeof v.h === 'string' && typeof v.id === 'string'
    && (v.title === undefined || typeof v.title === 'string') && (v.task === undefined || isObject(v.task))
    && (v.more === undefined || isObject(v.more)) && (v.tl === undefined || (typeof v.tl === 'number' && v.tl > 1)) && (v.nt === undefined || typeof v.nt === 'string')
    && (v.at === undefined || isPoint(v.at)) && (v.round === undefined || isObject(v.round)) && (v.fold === undefined || validFold(v.fold)) && (v.of === undefined || typeof v.of === 'string');
}

const validLink = (v: unknown): v is Json => isObject(v) && typeof v.end1Id === 'string' && typeof v.end2Id === 'string';

/** What [t] keeps, read with care: null for none, for another version and for damaged data; bad entries are left out. */
export function keptOf(t: RawTopic): Kept | null {
  const v = t[KEEP_KEY];
  if (!isObject(v) || v.v !== 1) return null;
  const list = (x: unknown): KeptLine[] => (Array.isArray(x) ? x.filter(validLine) : []);
  const out: Kept = { v: 1 };
  if (isStatus(v.shown)) out.shown = v.shown;
  if (isPoint(v.at)) out.at = { x: v.at.x, y: v.at.y };
  const lines = list(v.lines), orphans = list(v.orphans);
  const links = Array.isArray(v.links) ? v.links.filter(validLink) : [];
  if (lines.length) out.lines = lines;
  if (orphans.length) out.orphans = orphans;
  if (links.length) out.links = links;
  const p = v.progress;
  if (isObject(p) && Number.isInteger(p.done) && Number.isInteger(p.total) && (p.total as number) > 0
    && (p.done as number) >= 0 && (p.done as number) <= (p.total as number)) out.progress = { done: p.done as number, total: p.total as number };
  return out;
}

function putKept(t: RawTopic, k: Kept): void {
  if (!k.lines?.length) delete k.lines;
  if (!k.orphans?.length) delete k.orphans;
  if (!k.links?.length) delete k.links;
  if (k.lines || k.orphans || k.links) t[KEEP_KEY] = k;
  else delete t[KEEP_KEY];
}

/** Every record of [t]'s formaKeep, in its lines, its orphans and the orphans a folded record carries; damaged data is skipped. */
export function keptRecords(t: RawTopic): Json[] {
  const k = t[KEEP_KEY];
  if (!isObject(k)) return [];
  const out: Json[] = [];
  const add = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const r of list) {
      if (!isObject(r)) continue;
      out.push(r);
      if (isObject(r.fold)) add(r.fold.orphans);
    }
  };
  add(k.lines);
  add(k.orphans);
  return out;
}

/**
 * For a copy of [t] (copy and paste): every id its formaKeep holds becomes another one, through [fresh] (an id that
 * [tree] already knows keeps what the paste gave it), and so does what points at those ids: a record's `of` (the
 * connections it holds: remapKeptLinks). Two copies of one note then never share kept ids. Changes [t] (a copy) in
 * place; returns what each id that is not in [tree] became.
 */
export function remapKept(t: RawTopic, tree: ReadonlyMap<string, string>, fresh: () => string): Map<string, string> {
  const records = keptRecords(t);
  if (!records.length) return new Map();
  const to = new Map(tree);
  for (const r of records) if (typeof r.id === 'string' && !to.has(r.id)) to.set(r.id, fresh());
  // What a line keeps beside its words: the Nodes of its summaries, and the frames round the lines.
  const held = records.flatMap((r) => [r.more, r.round, isObject(r.fold) ? r.fold.more : undefined]).filter(isObject) as unknown as RawTopic[];
  const rename = (x: RawTopic): void => {
    const id = to.get(x.id) ?? fresh();
    to.set(x.id, id);
    x.id = id;
    everyChild(x).forEach(rename);
  };
  for (const m of held) everyChild(m).forEach(rename);
  // (The lines to what is behind a door stay with the original door: a copy says nothing of them. A line that is copied too goes to the copy.)
  const spans = (x: RawTopic, at = x.id): void => {
    copySpans(x, to, fresh);
    if (Array.isArray(x[ENDS_KEY])) for (const id of x[ENDS_KEY] as string[]) if (!to.has(id)) to.set(id, at);
    delete x[ENDS_KEY];
    everyChild(x).forEach((c) => spans(c));
  };
  for (const r of records) for (const m of [r.more, r.round, isObject(r.fold) ? r.fold.more : undefined]) if (isObject(m)) spans(m as unknown as RawTopic, to.get(r.id as string));
  const map = (v: unknown): unknown => (typeof v === 'string' && to.has(v) ? to.get(v) : v);
  for (const r of records) {
    r.id = map(r.id);
    if (r.of !== undefined) r.of = map(r.of);
  }
  return new Map([...to].filter(([was, id]) => tree.get(was) !== id));
}

/**
 * After remapKept of everything copied: the connections the copy [t] holds are between copies. [own]: what the ids of
 * [t] became, [all]: those of everything copied with it. One to a thing that was not copied stays with the original only.
 */
export function remapKeptLinks(t: RawTopic, own: ReadonlyMap<string, string>, all: ReadonlyMap<string, string>, fresh: () => string): void {
  const kept = keptOf(t);
  if (!kept?.links) return;
  const at = (id: unknown): string | undefined => own.get(id as string) ?? all.get(id as string);
  putKept(t, { ...kept, links: kept.links.flatMap((l) => {
    const a = at(l.end1Id), b = at(l.end2Id);
    return a && b ? [{ ...l, end1Id: a, end2Id: b, ...(typeof l.id === 'string' ? { id: fresh() } : {}) }] : [];
  }) });
}

/** The lines kept in the notes in and under [topics] that end at [from] end at [to] from now on (connectors.ts moveEnds). */
export function moveKeptEnds(topics: readonly RawTopic[], from: string, to: string): void {
  for (const t of topics) {
    const kept = t[KEEP_KEY] !== undefined ? keptOf(t) : null;
    if (kept?.links?.some((l) => l.end1Id === from || l.end2Id === from)) {
      const at = (id: unknown): unknown => (id === from ? to : id);
      const links = kept.links.map((l) => ({ ...l, end1Id: at(l.end1Id), end2Id: at(l.end2Id) }));
      putKept(t, { ...kept, links: links.filter((l) => l.end1Id !== l.end2Id) });
    }
    moveKeptEnds(everyChild(t), from, to);
  }
}

/** The titles of several lines that [t] keeps a record of: the note is read with them, so each stays one Node (parse.ts). */
export function wholeTitles(t: RawTopic): { n: number; title: string }[] {
  const k = keptOf(t);
  return [...(k?.lines ?? []), ...(k?.orphans ?? [])].flatMap((r) => (r.tl && r.title !== undefined ? [{ n: r.n, title: r.title }] : []));
}

/** The Progress a note box showed when it was a board (Kanban 6b); null when it was none or has no tasks. */
export function keptProgress(t: RawTopic): { done: number; total: number } | null {
  return keptOf(t)?.progress ?? null;
}

/** How many kept records of [t] have no line now: what restoreKept would bring back as cards. */
export function waitingCount(t: RawTopic): number {
  return keptOf(t)?.orphans?.length ?? 0;
}

/**
 * The ids of the topics under [root] that are folded with kept lines. Opening one gives it its child tasks and its
 * manual status back: that is no new first child task, which would take the manual status off (settleTasks).
 */
export function foldedIds(root: RawTopic): Set<string> {
  const out = new Set<string>();
  const walk = (t: RawTopic): void => {
    if (t[KEEP_KEY] !== undefined && attached(t).length === 0 && keptOf(t)?.lines) out.add(t.id);
    for (const c of everyChild(t)) walk(c);
  };
  walk(root);
  return out;
}

function everyChild(t: RawTopic): RawTopic[] {
  const out: RawTopic[] = [];
  for (const list of Object.values(t.children ?? {})) {
    if (Array.isArray(list)) for (const c of list) if (isObject(c) && typeof c.id === 'string') out.push(c as RawTopic);
  }
  return out;
}

function everyId(t: RawTopic, out = new Set<string>()): Set<string> {
  out.add(t.id);
  for (const c of everyChild(t)) everyId(c, out);
  return out;
}

/** The first line of a title, as a line of a note gives it back. */
const firstLine = (title: string | undefined): string => (title ?? '').replace(/\r\n?/g, '\n').split('\n')[0].trim();
const titleLines = (title: string | undefined): number => (title ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n').length;

/** A title with no words; an empty card is read as one that is its box. */
const blank = (title: string | undefined): boolean => /^(?:\[.\])?$/.test(firstLine(title));

/** The frames round [t] itself. */
const ownFramesOf = (t: RawTopic): unknown[] => (Array.isArray(t.boundaries) ? t.boundaries.filter((e) => isObject(e) && e.range === 'master') : []);

/** A short fingerprint of a title's first line (FNV-1a), so the text is not stored twice. */
function fingerprint(title: string | undefined): string {
  let h = 0x811c9dc5;
  for (const ch of firstLine(title)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// ------------------------------------------------------------------ fold: a branch into a note

/** The fields a line of text gives back by itself: everything else on a topic is kept. */
const REMADE = new Set(['id', 'title', 'notes', 'children', SRC_KEY, TASK_KEY]);

/**
 * What of [x] text has no place for. [stays]: it is the note itself, so only what goes with its children (its fold, the
 * frames and summaries round them); [whole]: also a frame round itself, which else stays on it; [noted]: its own note is
 * in the text too, so what more it has goes along.
 */
function moreOf(x: RawTopic, stays: boolean, whole: boolean, noted = false): Json | undefined {
  const out: Json = {};
  if (stays) {
    if (noted) richNote(x, out);
    if (x.branch !== undefined) out.branch = x.branch;
    if (x.children?.summary !== undefined) out.children = { summary: clone(x.children.summary) };
  } else {
    // One whose .md is unfolded: its words are lines of this note now, a copy of the file's, so it does not show the file any more.
    const words = openOf(x) !== null;
    // (Numbers on come back from the lines themselves, numbers.ts: only "off" has to be kept.)
    const left = (k: string, v: unknown) => REMADE.has(k) || v === undefined || k === OPEN_KEY || (words && k === DOC_KEY) || (k === NUMBERS_KEY && v === true);
    for (const [k, v] of Object.entries(x)) if (!left(k, v)) out[k] = clone(v);
    const lists = Object.entries(x.children ?? {}).filter(([k]) => k !== 'attached');
    if (lists.length) out.children = clone(Object.fromEntries(lists));
    richNote(x, out);
  }
  Object.assign(out, spansToKeep(x, stays && !whole)); // by the ids of their Nodes: the lines may be others when they come back
  return Object.keys(out).length ? out : undefined;
}

/** Xmind's rich copy of a note (realHTML): text cannot hold it, and it is only right while the note is unchanged. */
function richNote(x: RawTopic, out: Json): void {
  if (isObject(x.notes) && Object.keys(x.notes).some((k) => k !== 'plain')) out.notes = clone(x.notes);
}

const hasData = (r: KeptLine): boolean => (!!r.task && Object.keys(r.task).length > 0) || !!r.more || !!r.fold || !!r.round || r.nt !== undefined;

/**
 * The task fields a topic has once it is a parent again. [live] is what it carries now, folded; [shown] the status
 * it showed when it was folded; [was] its task fields from before. Unchanged since: as before. A status set while
 * it was folded is what it shows afterwards: its manual status if it has child tasks again ([parent]).
 */
function taskAgain(live: TaskInfo, shown: Status | undefined, was: Json | undefined, parent: boolean): Json {
  if (shown === undefined) {
    // It was a note box: no status of its own to compare. Its Sprint pin is the one thing a note box has, so the pin
    // it has now is the one it gets (one taken off while it was a note box stays off).
    const out: Json = clone(was ?? {});
    for (const k of NOTE_BOX_FIELDS) {
      delete out[k];
      if (live[k] !== undefined) out[k] = clone(live[k]);
    }
    return out;
  }
  const now: Status = isStatus(live.status) ? live.status : 'backlog';
  const out: Json = { ...clone(live) };
  if (now === shown || parent) {
    for (const k of ['status', 'done', 'manual']) {
      delete out[k];
      if (was?.[k] !== undefined) out[k] = clone(was[k]);
    }
    if (now !== shown) out.manual = now;
  }
  return out;
}

/**
 * What the note that [keep] is about to become must keep: called by "Back to note" before it removes the parts'
 * children. [parts] are the branches that fold into the note (keep among them, or their made root), [at] the line
 * of [text], the new text, each topic stands on (write.ts branchLines), [noteBox] whether the result is a note box
 * (which takes no status) and not a topic under a parent. [silent]: the topics whose note is not in the text (given when
 * the text is an .md's). With that, or with several [parts], a frame round [keep] itself is kept too: it is of that one
 * line, not of the note. Changes nothing.
 */
export function foldKept(sheet: RawSheet, parts: RawTopic[], keep: RawTopic, text: string, at: Map<string, number>, noteBox: boolean, silent?: ReadonlySet<string>): Kept {
  const lines: KeptLine[] = [];
  const orphans: KeptLine[] = [];
  const links: Json[] = [];
  const gone = new Set<string>();
  const taken = new Set(at.values());
  const textLines = text.split('\n');

  // [round]: a frame or summary is round it. Its record can come to wait with that, so it has the title.
  const named = new Set((keptOf(keep)?.orphans ?? []).flatMap((r) => spanIds((r.more ?? {}) as unknown as RawTopic))); // (by frames that wait)
  const record = (x: RawTopic, top: boolean, round = named.has(x.id)): void => {
    const stays = x === keep;
    if (!stays) gone.add(x.id);
    const n = at.get(x.id) ?? -1;
    const rec: KeptLine = { n, h: fingerprint(x.title), id: x.id };
    const task: Json = clone(taskOf(x));
    // A "[/]" line carries its card's WIP itself: it is not kept a second time, so "[ ]" typed over it is not started.
    if (task.status === 'wip' && takesBox(x) && n >= 0 && saysWip(textLines[n])) delete task.status;
    let more = moreOf(x, stays, silent !== undefined || parts.length > 1, silent !== undefined && !silent.has(x.id));
    // Numbers that no line under it says: in an .md a board writes boxes, and the numbered ones may have gone elsewhere.
    if (silent !== undefined && !stays && x[NUMBERS_KEY] === true && !attached(x).some((c) => isNumbered(textLines[at.get(c.id) ?? -1]))) more = { ...more, [NUMBERS_KEY]: true };
    if (top && !stays && more && isPoint(more.position)) {
      rec.at = more.position;
      delete more.position;
    }
    // What this topic keeps from a fold of its own.
    // (Not of one that shows an .md: what it keeps is for that file's lines, not for these. It goes along as it is.
    // Nor of one whose note an .md does not hold: what it keeps is for that note's lines, which stay in the .forma.)
    const apart = !stays && silent !== undefined && (silent.has(x.id) || noteOf(x) === '');
    const inner = x[KEEP_KEY] !== undefined && !apart && (stays || !docOf(x)) ? keptOf(x) : null;
    if (inner) {
      if (more) delete more[KEEP_KEY];
      const self = inner.lines?.find((r) => r.id === x.id && r.n <= 0);
      // Its note's lines follow its own line in the new text, and their records go with them. A record whose
      // line is a topic's line now is outdated: a Forma that does not know this field opened the note.
      if (n >= 0) {
        for (const r of inner.lines ?? []) if (r.n > 0 && !taken.has(n + r.n)) lines.push({ ...clone(r), n: n + r.n, of: r.of ?? x.id });
      }
      const fold: KeptFold = {};
      if (attached(x).length === 0) {
        // Still folded: what it kept about itself waits on its record, until it is a parent again.
        if (inner.shown) fold.shown = inner.shown;
        if (self?.task) fold.task = clone(self.task);
        if (self?.more) fold.more = clone(self.more);
      }
      if (stays) orphans.push(...clone(inner.orphans ?? []));
      else if (inner.orphans) fold.orphans = clone(inner.orphans);
      links.push(...clone(inner.links ?? []));
      if (Object.keys(fold).length) rec.fold = fold;
    }
    if (more && Object.keys(more).length === 0) more = undefined;
    if (Object.keys(task).length) rec.task = task;
    if (more) rec.more = more;
    if (titleLines(x.title) > 1) rec.tl = titleLines(x.title);
    if (silent?.has(x.id) && !stays) rec.nt = noteOf(x); // (its own stays on it)
    if (hasData(rec) || rec.tl || round) rec.title = x.title ?? '';
    lines.push(rec);
    const spanned = new Set(spansOf(x).flatMap((s) => s.ids));
    for (const c of attached(x)) record(c, false, spanned.has(c.id) || named.has(c.id));
  };
  for (const p of parts) record(p, true);
  // What is under the parts in other lists (summary topics, callouts) goes with them too, and the frames on them: a line
  // can end there. (A frame round [keep] itself stays on it, unless it is kept with its line: see moreOf.)
  for (const id of endsIn(parts)) if (id !== keep.id) gone.add(id);
  if (silent === undefined && parts.length === 1) for (const id of bracketsOn({ id: '', boundaries: ownFramesOf(keep) })) gone.delete(id);

  // (In a note the lines stay on the map and are drawn to the note, connectors.ts; what an .md holds is kept with its text.)
  if (silent !== undefined) for (const r of (sheet.relationships as Json[] | undefined) ?? []) {
    if (isObject(r) && (gone.has(r.end1Id as string) || gone.has(r.end2Id as string))) links.push(clone(r));
  }
  lines.sort((a, b) => a.n - b.n);
  const kept: Kept = { v: 1, lines, orphans, links };
  if (!noteBox) kept.shown = rolledStatus(keep);
  if (isPoint(keep.position) && lines.some((r) => r.at)) kept.at = { x: keep.position.x, y: keep.position.y };
  return kept;
}

/** Is [line] of a text a numbered list item ("1. ", "a) ")? */
function isNumbered(line: string | undefined): boolean {
  const m = itemMarker((line ?? '').trim());
  return m !== null && ORDERED.has(m.style);
}

/** The task fields a note box has itself: its Sprint pin and how often it was carried to the next Sprint. */
const NOTE_BOX_FIELDS: readonly string[] = ['sprint', 'carried'];

/**
 * After the fold: the note [keep] gets what it keeps. A note box takes no status, so its task fields are only in
 * its record. A topic under a parent goes on as a task: it shows the status its branch showed, and keeps its rank.
 */
export function settleFolded(keep: RawTopic, kept: Kept): void {
  if (kept.shown === undefined) {
    // A note box can be pinned to a Sprint (src/sprint/model.ts): that stays on it, the rest waits in the record.
    const own = taskOf(keep), pin: Record<string, unknown> = {};
    for (const k of NOTE_BOX_FIELDS) if (own[k] !== undefined) pin[k] = own[k];
    if (Object.keys(pin).length) keep[TASK_KEY] = pin;
    else delete keep[TASK_KEY];
  } else {
    const task: TaskInfo = { ...taskOf(keep) };
    delete task.manual;
    if (Object.keys(task).length) keep[TASK_KEY] = task;
    else delete keep[TASK_KEY];
    setStatus(keep, kept.shown, today());
  }
  putKept(keep, kept);
}

// ------------------------------------------------------------------ unfold: a note into a map again

/**
 * Which record belongs to which topic now. In order:
 * 1. the records and the topics' lines are lined up by their titles, in order (two equal lines keep their order);
 * 2. a record and the line in its place that has most of its words (and is no other record's line); then a record and a
 *    line with one title that is there once among what is left of each: a line that was moved (before 3, or two moved lines
 *    would each be taken for the other, reworded; an empty one says nothing);
 * 3. a record and a line that have the same words (core/reworded.ts sameWords), each the only such one for the other: also
 *    where lines were added, taken out or moved around it. A line with the title of a record that waits is left for that one;
 * 4. between two lines that matched in 1, records and lines left over in equal number pair up in order: a line that was
 *    reworded where it stands. Only those that did so before 3: what 3 takes away makes no new pairs;
 * 5. what is still left pairs up by title as in 2, also with [waiting], the records left over from earlier times: one that
 *    was gone and is typed again.
 * Returns the pairs and the records that found no line.
 */
function match(recs: KeptLine[], waiting: KeptLine[], now: { topic: RawTopic; h: string }[]): { pairs: [KeptLine, RawTopic][]; left: KeptLine[] } {
  const pairs: [KeptLine, RawTopic][] = [];
  const usedRec = new Set<number>(), usedNow = new Set<number>();
  const take = (i: number, j: number): void => {
    pairs.push([recs[i], now[j].topic]);
    usedRec.add(i);
    usedNow.add(j);
  };
  const { pairs: lined, whole } = align(recs.map((r) => r.h), now.map((x) => x.h));
  for (const [i, j] of lined) take(i, j);
  // Pairing by place needs the lines lined up first: without the table, only titles pair them.
  const stops: [number, number][] = whole ? [...lined, [recs.length, now.length]] : [];
  /** The records and lines not taken yet between two lines that are lined up, as many as each other from the start: one that is gone is not the new line where another was moved away. */
  const inPlace = (each: (rs: number[], ls: number[]) => void): void => {
    const between = (a: number, b: number, used: ReadonlySet<number>): number[] => { const out: number[] = []; for (let k = a; k < b; k++) if (!used.has(k)) out.push(k); return out; };
    let pi = 0, pj = 0;
    for (const [i, j] of stops) {
      const rs = between(pi, i, usedRec), ls = between(pj, j, usedNow);
      if (i - pi === j - pj && rs.length === ls.length) each(rs, ls);
      pi = i + 1;
      pj = j + 1;
    }
  };
  const known = new Set(recs.map((r) => r.h));
  inPlace((rs, ls) => rs.forEach((r, k) => { if (recs[r].title !== undefined && !known.has(now[ls[k]].h) && reworded(firstLine(recs[r].title), firstLine(now[ls[k]].topic.title))) take(r, ls[k]); }));
  const count = (hs: string[]): Map<string, number> => hs.reduce((m, h) => m.set(h, (m.get(h) ?? 0) + 1), new Map<string, number>());
  const free = now.flatMap((x, j) => (usedNow.has(j) ? [] : [{ h: x.h, j }])), lines = count(free.map((x) => x.h)), lineAt = new Map(free.map((x) => [x.h, x.j]));
  const loose = recs.flatMap((r, i) => (usedRec.has(i) ? [] : [{ h: r.h, i }])), many = count(loose.map((r) => r.h));
  for (const { h, i } of loose) if (many.get(h) === 1 && lines.get(h) === 1 && !blank(now[lineAt.get(h)!].topic.title)) take(i, lineAt.get(h)!);
  const placed: [number, number][] = [];
  inPlace((rs, ls) => rs.forEach((r, k) => placed.push([r, ls[k]])));
  for (const [i, j] of byWords(recs, now, usedRec, usedNow, new Set([...known, ...waiting.map((r) => r.h)]), whole ? lined : null)) take(i, j);
  for (const [i, j] of placed) if (!usedRec.has(i) && !usedNow.has(j)) take(i, j);
  const leftRecs = [...recs.filter((_, i) => !usedRec.has(i)), ...waiting];
  const leftNow = now.filter((_, j) => !usedNow.has(j));
  const recCount = count(leftRecs.map((r) => r.h)), nowCount = count(leftNow.map((x) => x.h));
  const left: KeptLine[] = [];
  for (const r of leftRecs) {
    const to = recCount.get(r.h) === 1 && nowCount.get(r.h) === 1 ? leftNow.find((x) => x.h === r.h) : undefined;
    if (to) pairs.push([r, to.topic]);
    else left.push(r);
  }
  return { pairs, left };
}

/** How many of the lined up pairs stand before [at], an index of the records ([side] 0) or of the lines (1). */
const before = (lined: [number, number][], at: number, side: 0 | 1): number => {
  let lo = 0, hi = lined.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (lined[mid][side] < at) lo = mid + 1; else hi = mid; }
  return lo;
};

/** Step 3 of match: the records and lines that are one card reworded, where neither could be another's. [taken]: the fingerprints of titles that are a record's. */
function byWords(recs: KeptLine[], now: { topic: RawTopic; h: string }[], usedRec: ReadonlySet<number>, usedNow: ReadonlySet<number>,
  taken: ReadonlySet<string>, aligned: [number, number][] | null): [number, number][] {
  const lined = aligned ?? []; // (null: the lines were not lined up, so no line is known to be between the same two as before)
  const lines = now.flatMap((x, j) => (usedNow.has(j) || taken.has(x.h) ? [] : [{ j, words: wordsIn(firstLine(x.topic.title)), gap: before(lined, j, 1) }]));
  const found: [number, number][] = [], asked = new Map<number, number>();
  // A rival is a card whose record has no title. In a stretch (between two lined up lines) that has fewer lines than it had
  // cards, or for half of a line, it could be the line that is asked about.
  const unnamed = new Set(recs.flatMap((r, i) => (usedRec.has(i) || r.title !== undefined ? [] : [before(lined, i, 0)])));
  const more = (gap: number): boolean => { // were cards taken out of it?
    const size = (at: 0 | 1, end: number): number => (gap < lined.length ? lined[gap][at] : end) - (gap > 0 ? lined[gap - 1][at] + 1 : 0);
    return size(0, recs.length) > size(1, now.length);
  };
  recs.forEach((r, i) => {
    if (usedRec.has(i) || r.title === undefined) return;
    const was = wordsIn(firstLine(r.title)), gap = before(lined, i, 0);
    const rival = unnamed.has(gap), out = rival && more(gap);
    const fits = lines.filter((l) => sameWords(was, l.words, aligned !== null && l.gap === gap, rival) && !(out && l.gap === gap));
    for (const l of fits) asked.set(l.j, (asked.get(l.j) ?? 0) + 1);
    if (fits.length === 1) found.push([i, fits[0].j]);
  });
  return found.filter(([, j]) => asked.get(j) === 1);
}

/** Puts a record's fields back on its topic. [own]: the topic had fields of its own before (the note), which win. */
function putBack(t: RawTopic, rec: KeptLine, own: boolean): void {
  if (rec.nt !== undefined) {
    if (rec.tl && rec.tl > 1 && rec.title !== undefined) t.title = [t.title ?? '', ...rec.title.replace(/\r\n?/g, '\n').split('\n').slice(1)].join('\n');
    if (rec.nt !== '') setNote(t, noteOf(t) === '' ? rec.nt : `${noteOf(t)}\n${rec.nt}`);
  } else if (rec.tl && rec.tl > 1 && rec.title !== undefined) {
    // The title's other lines were written in front of the note: they are the title's again, if they are still there.
    const lines = noteOf(t) === '' ? [] : noteOf(t).split('\n');
    const rest = rec.title.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n').slice(1);
    // (Blank lines between them do not all come back from a text: the title has its own.)
    let at = 0;
    const there = rest.length === rec.tl - 1 && rest.every((l) => {
      if (l.trim() === '') return true;
      while (at < lines.length && lines[at].trim() === '') at++;
      return at < lines.length && lines[at++].trim() === l.trim();
    });
    if (there) {
      t.title = [t.title ?? '', ...(rest.some((l) => l.trim() === '') ? rest : lines.slice(0, at))].join('\n');
      setNote(t, lines.slice(at).join('\n'));
    }
  }
  for (const [k, v] of Object.entries(rec.more ?? {})) {
    if (k === 'children') {
      if (!isObject(v)) continue;
      for (const [list, kids] of Object.entries(v)) {
        if (list === 'attached' || t.children?.[list] !== undefined) continue;
        t.children = { ...(t.children ?? {}), [list]: clone(kids) };
      }
    } else if (k === 'notes') {
      const plain = isObject(v) && isObject(v.plain) ? v.plain.content : undefined;
      if (typeof plain === 'string' && plain === noteOf(t)) t.notes = clone(v) as RawTopic['notes'];
    } else if (isSpanList(k)) {
      putSpansBack(t, k, clone(v));
    } else if (!REMADE.has(k) && !(own && t[k] !== undefined)) {
      t[k] = clone(v);
    }
  }
}

/**
 * The other half of foldKept: [t] was a note holding [kept] and has just become a map again ([tops]: the
 * top-level parts it became, t first, already in the sheet). Every record goes back to its line's topic: id,
 * task fields and the rest. Records with something on them that found no line stay on t, with the relationships
 * that still miss an end. [doc]: the text is an .md's, where a line can be gone for a moment: a summary whose lines all
 * are gone waits with them (in a note its words become a Node). Returns the topics whose kept status was given while their "[/]" was still read as words
 * of the title: it wins over the box (checkbox.ts).
 */
export function unfoldKept(sheet: RawSheet, t: RawTopic, kept: Kept, tops: RawTopic[], doc = false): Set<RawTopic> {
  const now: { topic: RawTopic; n: number; h: string }[] = [];
  // Before "[/]" was a box it was part of the title, and so of the record's fingerprint: that one -> the one now.
  const worded = new Map<string, string>();
  let madeRoot: RawTopic | null = null;
  const walk = (x: RawTopic): void => {
    const n = srcOf(x)?.n;
    if (n !== undefined && n < 0) madeRoot = x;
    else if (n !== undefined) {
      const h = fingerprint(x.title);
      now.push({ topic: x, n, h });
      if (boxOf(srcOf(x)!.head) === 'wip') worded.set(fingerprint(`[/] ${firstLine(x.title)}`), h);
    }
    for (const c of attached(x)) walk(c);
  };
  tops.forEach(walk);
  now.sort((a, b) => a.n - b.n);

  const old = new Set<KeptLine>();
  const read = new Set(now.map((x) => x.h));
  const current = (r: KeptLine): KeptLine => {
    const h = read.has(r.h) ? undefined : worded.get(r.h); // a title that still is "[/] x" keeps its own
    if (h === undefined) return r;
    const out = { ...r, h };
    old.add(out);
    return out;
  };
  const all = (kept.lines ?? []).map(current);
  const { pairs, left } = match(all.filter((r) => r.n >= 0), (kept.orphans ?? []).map(current), now);
  const rootless = all.filter((r) => r.n < 0);
  // A root that is no line of the note has one record at most, which needs no line to find it.
  const made = madeRoot as RawTopic | null;
  if (made && rootless.length) pairs.push([rootless.shift()!, made]);
  left.push(...rootless);
  // The note's own record is the note's, whether its first line is the root this time or not.
  const own = left.findIndex((r) => r.id === t.id);
  if (own >= 0 && !pairs.some(([, topic]) => topic === t)) pairs.push(...left.splice(own, 1).map((r): [KeptLine, RawTopic] => [r, t]));

  const used = everyId(sheet.rootTopic);
  const renamed = new Map<string, string>(); // a Node whose old id is another's now
  const move = kept.at && isPoint(t.position) ? { x: t.position.x - kept.at.x, y: t.position.y - kept.at.y } : { x: 0, y: 0 };
  for (const [rec, topic] of pairs) {
    if (topic === t) {
      const again = rec.id === t.id ? taskAgain(taskOf(t), kept.shown, rec.task, !isLeafTask(t)) : clone(rec.task ?? {});
      if (Object.keys(again).length) t[TASK_KEY] = again;
      else delete t[TASK_KEY];
      putBack(t, rec, true);
      continue;
    }
    if (topic.id !== rec.id && !used.has(rec.id)) {
      used.delete(topic.id);
      topic.id = rec.id;
      used.add(rec.id);
    }
    if (topic.id !== rec.id) renamed.set(rec.id, topic.id);
    if (rec.task && Object.keys(rec.task).length) topic[TASK_KEY] = clone(rec.task);
    putBack(topic, rec, false);
    if (rec.at && tops.includes(topic)) topic.position = { x: rec.at.x + move.x, y: rec.at.y + move.y };
  }

  // Records with no line. One that was a line of a folded topic's note goes back to that topic while it still has
  // a note for it to be a line of; the others wait on the note, if they carry anything.
  const topicOf = new Map<KeptLine, RawTopic>(pairs);
  const byId = new Map(all.map((r) => [r.id, r]));
  const holder = (r: KeptLine): { rec: KeptLine; topic: RawTopic } | null => {
    for (let of = r.of, hops = 0; of !== undefined && hops < 50; hops++) {
      const rec = byId.get(of);
      if (!rec) return null;
      const topic = topicOf.get(rec);
      if (topic) return { rec, topic };
      of = rec.of;
    }
    return null;
  };
  const inside = new Map<RawTopic, KeptLine[]>();
  const waiting: KeptLine[] = [];
  const wait = (r: KeptLine): void => {
    const { of: _of, at: _at, fold, ...rest } = r;
    // A Node that was folded on its own: what it kept about itself (its manual status, its fold) goes with it.
    if (fold?.task) rest.task = { ...clone(fold.task), ...(rest.task ?? {}), ...(fold.task.manual !== undefined ? { manual: fold.task.manual } : {}) };
    if (fold?.more) {
      rest.more = { ...clone(fold.more), ...(rest.more ?? {}) };
      // (Frames both have: those round its lines, and one round itself.)
      for (const k of ['boundaries', 'summaries'] as const) if (fold.more[k]) putSpansBack(rest.more as unknown as RawTopic, k, clone(fold.more[k]));
    }
    // A line that is gone is not brought back only because its numbers were off.
    if (rest.more?.[NUMBERS_KEY] !== undefined) {
      const { [NUMBERS_KEY]: _numbers, ...others } = rest.more;
      if (Object.keys(others).length) rest.more = others;
      else delete rest.more;
    }
    if (rest.task || rest.more) rest.title ??= '';
    if (hasData(rest)) waiting.push({ ...rest, n: -1 });
    for (const o of fold?.orphans ?? []) wait(o);
  };
  for (const r of left) {
    const to = holder(r);
    if (!to || noteOf(to.topic) === '' || r.n <= to.rec.n) wait(r);
    else {
      const line: KeptLine = { ...r, n: r.n - to.rec.n };
      if (line.of === to.rec.id) delete line.of;
      inside.set(to.topic, [...(inside.get(to.topic) ?? []), line]);
    }
  }

  // Topics that were folded themselves. With children again, each is the parent it was; still without, it is the
  // folded topic it was, with what it kept.
  for (const [rec, topic] of pairs) {
    const fold = rec.fold, lines = inside.get(topic) ?? [];
    if (!fold && !lines.length) continue;
    const open = attached(topic).length > 0;
    const k: Kept = { v: 1, lines, orphans: clone(fold?.orphans ?? []) };
    if (fold && open) {
      const again = taskAgain(taskOf(topic), fold.shown, fold.task, !isLeafTask(topic));
      if (fold.shown !== undefined || fold.task) {
        if (Object.keys(again).length) topic[TASK_KEY] = again;
        else delete topic[TASK_KEY];
      }
      putBack(topic, { n: 0, h: '', id: topic.id, more: fold.more }, true);
    } else if (fold) {
      const self: KeptLine = { n: 0, h: fingerprint(topic.title), id: topic.id };
      if (fold.task) self.task = clone(fold.task);
      if (fold.more) self.more = clone(fold.more);
      if (fold.shown !== undefined) k.shown = fold.shown;
      k.lines = [self, ...lines];
    }
    if (topic === t) waiting.push(...(k.orphans ?? [])); // the note's own are written below
    else putKept(topic, k);
  }
  const framed = new Set(pairs.map(([, topic]) => topic));
  for (const [rec, topic] of pairs) {
    const at = rec.round ? parentOf(sheet.rootTopic, topic.id) : null;
    if (!at) continue;
    // It waited with this line. A line that is a floating part now has a frame as its own; a summary's words stay with the note.
    const inTree = at.list === 'attached', { boundaries, ...summed } = clone(rec.round!);
    if (inTree) putSpansBack(at.parent, 'boundaries', boundaries);
    else putSpansBack(topic, 'boundaries', ownFrames(boundaries));
    giveRound(inTree ? at.parent : t, summed);
    framed.add(inTree ? at.parent : t);
  }
  for (const topic of framed) renameInSpans(topic, renamed);
  // A frame whose lines all are gone waits with them, on the record of the first. All of them wait, also those with nothing
  // else to keep: they come back as the Nodes it names. So do the lines under one that is gone with the frames round them.
  const there = everyId(sheet.rootTopic);
  const waitFor = (ids: readonly string[]): void => {
    for (const id of ids) {
      const one = waiting.find((r) => r.id === id);
      if (one) { one.round ??= {}; continue; }
      const line = left.find((r) => r.id === id && r.title !== undefined); // (without its words it could only come back as an empty one)
      if (!line) continue;
      const { of: _of, at: _at, ...gone } = line;
      waiting.push({ ...gone, n: -1, round: {} });
    }
  };
  for (const topic of framed) {
    for (const { kind, entry, ids } of spansWithout(topic, there)) {
      if (kind === 'summaries' && !doc) continue;
      waitFor(ids);
      const first = waiting.find((r) => ids.includes(r.id));
      if (first) moveSpan(topic, first.round as unknown as RawTopic, kind, entry);
    }
  }
  for (const r of waiting) waitFor(spanIds((r.more ?? {}) as unknown as RawTopic).filter((id) => !there.has(id)));
  for (const topic of framed) closeSpans(topic);
  settleSpans(sheet.rootTopic, undefined, [...framed]); // the frames that came back, round what is still there of their lines
  const rest: Kept = { v: 1, lines: inside.get(t) ?? [], orphans: waiting };
  putKept(t, rest); // (first, so that a line of the text that is gone is not found in what was kept)
  const links = restoreLinks(sheet, kept.links ?? []);
  if (links.length > 0) putKept(t, { ...rest, links });
  return new Set(pairs.filter(([rec]) => old.has(rec) && isStatus(rec.task?.status)).map(([, topic]) => topic));
}

/** Puts back the relationships whose two ends are on the map again, or put away in something there ([place]: connectors.ts placesOf); returns the ones that still miss an end. */
function restoreLinks(sheet: RawSheet, links: Json[], place: (id: unknown) => string | null = placesOf(sheet)): Json[] {
  const back = (l: Json): boolean => place(l.end1Id) !== null && place(l.end2Id) !== null;
  if (!links.some(back)) return links;
  const rels = ((sheet.relationships as Json[] | undefined) ?? []).slice();
  const have = new Set(rels.map(lineKey));
  const left: Json[] = [];
  let any = false;
  for (const l of links) {
    if (!back(l)) left.push(l);
    else if (!have.has(lineKey(l))) {
      rels.push(clone(l));
      have.add(lineKey(l));
      any = true;
    }
  }
  if (any) sheet.relationships = rels;
  return left;
}

/** Tries again the connections [t] keeps because an end was not there: the text that end is in may have come since. */
export function relink(sheet: RawSheet, t: RawTopic, place?: (id: unknown) => string | null): void {
  const kept = keptOf(t);
  if (!kept?.links?.length) return;
  const links = restoreLinks(sheet, kept.links, place);
  if (links.length !== kept.links.length) putKept(t, { ...kept, links });
}

/** The same for every Node of [sheet], after every edit (as connectors.ts settleLines): an end of a line kept in one note can come back with another note, a file behind a door or a paste. */
export function relinkAll(sheet: RawSheet): void {
  const place = placesOf(sheet); // (reads the map when it is first asked, and only when a note keeps a line: this runs after every edit)
  const walk = (t: RawTopic): void => {
    if (isObject(t[KEEP_KEY]) && t[KEEP_KEY].links !== undefined) relink(sheet, t, place);
    everyChild(t).forEach(walk);
  };
  walk(sheet.rootTopic);
}

/** The frames and summaries [round] that waited with a record come to [t]. */
function giveRound(t: RawTopic, round: Json): void {
  putSpansBack(t, 'boundaries', round.boundaries);
  putSpansBack(t, 'summaries', round.summaries);
  const have = new Set(everyChild(t).map((c) => c.id));
  const words = everyChild(round as unknown as RawTopic).filter((c) => !have.has(c.id));
  if (words.length > 0) t.children = { ...t.children, summary: [...((t.children?.summary as RawTopic[] | undefined) ?? []), ...words] };
}

/**
 * Brings back, as child topics of [id], the kept records that have no line: each with the title, task fields and
 * other fields it had (and its id, if free). Returns the new topics' ids; none when nothing is waiting.
 */
export function restoreKept(sheet: RawSheet, id: string): string[] {
  const t = findTopic(sheet.rootTopic, id);
  const kept = t ? keptOf(t) : null;
  if (!t || !kept?.orphans?.length) return [];
  const used = everyId(sheet.rootTopic);
  const made: RawTopic[] = [];
  const renamed = new Map<string, string>(); // one whose old id is another's now: the frames that come back mean this one
  for (const rec of kept.orphans) {
    const topic: RawTopic = { id: used.has(rec.id) ? newId() : rec.id, title: (rec.title ?? '').trim() === '' ? 'Untitled' : rec.title };
    used.add(topic.id);
    if (topic.id !== rec.id) renamed.set(rec.id, topic.id);
    if (rec.task && Object.keys(rec.task).length) topic[TASK_KEY] = clone(rec.task);
    putBack(topic, { ...rec, tl: undefined }, false);
    delete topic.position; // it was a floating part once; now it is a child
    for (const c of everyChild(topic)) everyId(c, used);
    made.push(topic);
  }
  t.children = { ...(t.children ?? {}), attached: [...attached(t), ...made] };
  for (const rec of kept.orphans) {
    if (!rec.round) continue;
    const round = clone(rec.round);
    renameInSpans(round as unknown as RawTopic, renamed);
    giveRound(t, round);
  }
  for (const topic of made) renameInSpans(topic, renamed);
  putKept(t, { ...kept, orphans: undefined, links: restoreLinks(sheet, kept.links ?? []) });
  return made.map((m) => m.id);
}
