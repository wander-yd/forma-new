// The lines between two things of a map (docs/design/connectors.md, C1). They are XMind's own: a sheet's `relationships`,
// each `{ id, end1Id, end2Id, title? }`. An end is a Node (floating ones, note boxes, pictures and boards are Nodes) or a
// Boundary or summary bracket of a tree, by its id. Everything that asks "is this end still there" asks endsIn() here.
//
// Not every place that takes Nodes away knows about lines. After each edit settleLines() compares the map with the one
// from before it (ViewHost.change, MapStore.edit, right after spans.ts settleSpans): a line whose end went goes too, in
// the same undo step. An edit that keeps a line elsewhere (Back to note, an .md folded away: note/keep.ts) has taken it
// off the sheet by then. Nothing is drawn here. A pure calculation.

import type { RawSheet, RawTopic } from './xmind';
import { clone } from './core/ids';
import { DOOR_KEY, doorOf } from './doorkey';

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The lines of [sheet], as the file has them. */
export const linesOf = (sheet: RawSheet): Json[] => (Array.isArray(sheet.relationships) ? (sheet.relationships as unknown[]).filter(isObject) : []);

/** The ids a line names as its ends. (One that names none there is no line of ours: it is left as it is.) */
const ends = (l: Json): string[] => [l.end1Id, l.end2Id].filter((x): x is string => typeof x === 'string');

/** What says that two lines are one line: its id, or all of it for one without (another tool's). */
export const lineKey = (l: Json): string => (typeof l.id === 'string' ? l.id : JSON.stringify(l));

/** The ids of the Boundaries and summary brackets kept on [t]. */
export const bracketsOn = (t: RawTopic): string[] =>
  [t.boundaries, t.summaries].flatMap((list) => (Array.isArray(list) ? list.flatMap((e: unknown) => (isObject(e) && typeof e.id === 'string' ? [e.id] : [])) : []));

const under = (t: RawTopic): RawTopic[] => Object.values(t.children ?? {}).flatMap((list) => (Array.isArray(list) ? (list as unknown[]).filter(isObject) as RawTopic[] : []));

/** Everything in [topics] and below that a line can end at. */
export function endsIn(topics: readonly RawTopic[], out = new Set<string>()): Set<string> {
  for (const t of topics) {
    out.add(t.id);
    for (const id of bracketsOn(t)) out.add(id);
    endsIn(under(t), out);
  }
  return out;
}

/** The lines of [sheet] that lie inside the set [inside] with both ends. */
export const linesWithin = (sheet: RawSheet, inside: ReadonlySet<string>): Json[] => linesOf(sheet).filter((l) => inside.has(l.end1Id as string) && inside.has(l.end2Id as string));

/**
 * The lines of [sheet] that wait for a door and can go with the things [inside]: each end is one of those or not in the
 * map (also both: two doors), and [topics], what holds those things, has a door it can be behind.
 */
export function linesWaiting(sheet: RawSheet, inside: ReadonlySet<string>, topics: readonly RawTopic[]): Json[] {
  if (linesOf(sheet).length === 0) return [];
  const now = endsIn([sheet.rootTopic]);
  const waits = linesOf(sheet).filter((l) => ends(l).some((id) => !now.has(id)) && ends(l).every((id) => inside.has(id) || !now.has(id)));
  return waits.length > 0 && hasDoor(topics) ? waits : [];
}

/** Keeps the lines of [sheet] that [stays] says; the list is left alone when that is all of them. */
function keepLines(sheet: RawSheet, stays: (l: Json) => boolean): void {
  const list = sheet.relationships;
  if (!Array.isArray(list)) return;
  const left = (list as unknown[]).filter((l) => !isObject(l) || stays(l));
  if (left.length < list.length) sheet.relationships = left;
}

/** Of the lines of [sheet], those that end at something of [was] that is not in the map any more go. */
export function dropLines(sheet: RawSheet, was: ReadonlySet<string>): void {
  if (linesOf(sheet).length === 0) return;
  const now = endsIn([sheet.rootTopic]);
  keepLines(sheet, (l) => ends(l).every((id) => now.has(id) || !was.has(id)));
}

/** The lines of [sheet] ([only]: just these of them) that end at [from] end at [to] from now on; one between the two would go from [to] to itself, and goes. */
export function moveEnds(sheet: RawSheet, from: string, to: string, only?: readonly Json[]): void {
  const those = linesOf(sheet).filter((l) => ends(l).includes(from) && (!only || only.includes(l)));
  if (those.length === 0) return;
  keepLines(sheet, (l) => !(those.includes(l) && ends(l).includes(to)));
  for (const l of those) for (const k of ['end1Id', 'end2Id']) if (l[k] === from) l[k] = to;
}

/** What was under a Node of [before] that became a door since ([root]: the map now): it is in the door's file now, not gone. */
function wentOut(before: RawTopic, root: RawTopic): Set<string> {
  const doors = new Set<string>(), out = new Set<string>();
  const now = (t: RawTopic): void => { if (doorOf(t)) doors.add(t.id); under(t).forEach(now); };
  now(root);
  if (doors.size === 0) return out;
  const was = (t: RawTopic): void => {
    if (doors.has(t.id) && !doorOf(t)) { endsIn(under(t), out); bracketsOn(t).forEach((id) => out.add(id)); return; }
    under(t).forEach(was);
  };
  was(before);
  return out;
}

/** Is there a door in [v], also one that is folded away in a note (it comes back with its branch)? */
export const hasDoor = (v: unknown): boolean => (Array.isArray(v) ? v.some(hasDoor) : isObject(v) && (doorOf(v as RawTopic) !== null || Object.entries(v).some(([k, x]) => k !== DOOR_KEY && hasDoor(x))));

/** Every `id` anywhere in [sheet] but in its lines: also of what is folded away in a note, and of things this build does not know. */
function everyIdIn(sheet: RawSheet): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!isObject(v)) return;
    if (typeof v.id === 'string') out.add(v.id);
    Object.values(v).forEach(walk);
  };
  for (const [k, v] of Object.entries(sheet)) if (k !== 'relationships') walk(v);
  return out;
}

/**
 * Puts the lines of [sheet] right after an edit; [before]: the sheet from before it (only read). A line whose end the
 * edit took away goes. One whose end went into a door's file (Move to its own file) stays and waits: Bring back brings
 * the end back. One that had no end before the edit either was left by an older Forma: it goes when nothing of the map
 * has that id and there is no door it could be behind.
 */
export function settleLines(sheet: RawSheet, before: RawSheet): void {
  const lines = linesOf(sheet);
  if (lines.length === 0) return;
  const now = endsIn([sheet.rootTopic]);
  if (lines.every((l) => ends(l).every((id) => now.has(id)))) return;
  const was = endsIn([before.rootTopic]), out = wentOut(before.rootTopic, sheet.rootTopic);
  let known: Set<string> | undefined, door: boolean | undefined;
  const gone = (id: string): boolean => !now.has(id) && (was.has(id) ? !out.has(id) : !(door ??= hasDoor(sheet.rootTopic)) && !(known ??= everyIdIn(sheet)).has(id));
  keepLines(sheet, (l) => !ends(l).some(gone));
}

/** A line that went, and those of its ends that were in the map until then (the other one can be behind a door). */
export interface GoneLine { line: Json; ends: string[] }

/** The lines [before] has and [after] has not: what went with an edit. */
export function linesGone(before: RawSheet, after: RawSheet): GoneLine[] {
  const have = new Set(linesOf(after).map(lineKey)), went = linesOf(before).filter((l) => !have.has(lineKey(l)));
  if (went.length === 0) return [];
  const was = endsIn([before.rootTopic]);
  return went.map((l) => ({ line: clone(l), ends: ends(l).filter((id) => was.has(id)) }));
}

/** Puts [lines] into [sheet] again: those it does not have, whose ends that were there are there again. */
export function putLinesBack(sheet: RawSheet, lines: readonly GoneLine[]): void {
  if (lines.length === 0) return;
  const have = new Set(linesOf(sheet).map(lineKey)), now = endsIn([sheet.rootTopic]);
  const come = lines.filter((g) => !have.has(lineKey(g.line)) && g.ends.every((id) => now.has(id)));
  if (come.length > 0) sheet.relationships = [...((sheet.relationships as Json[] | undefined) ?? []), ...come.map((g) => clone(g.line))];
}

/**
 * [sheet] is [mine] and [theirs] merged, both changed since [base]. A Node one side deleted stays when the other side changed it
 * (store/merge.ts): the line that went with it is there again, as the side has it that kept it (none: as it was). An end
 * that a side moved into a door's file is waited for. A line that was taken away by itself stays away.
 */
export function linesAgain(sheet: RawSheet, base: RawSheet, mine: RawSheet, theirs: RawSheet): void {
  const have = new Set(linesOf(sheet).map(lineKey)), lost = linesOf(base).filter((l) => !have.has(lineKey(l)));
  if (lost.length === 0) return;
  const had = endsIn([base.rootTopic]), now = endsIn([sheet.rootTopic]);
  const sides = [mine, theirs].map((s) => {
    const there = endsIn([s.rootTopic]), out = wentOut(base.rootTopic, s.rootTopic);
    return { lines: new Map(linesOf(s).map((l) => [lineKey(l), l])), gone: (id: string) => had.has(id) && !there.has(id), inFile: (id: string) => out.has(id) && !there.has(id) };
  });
  const back = lost.flatMap((was) => {
    const line = sides.map((s) => s.lines.get(lineKey(was))).find((l) => l !== undefined) ?? was, at = ends(line);
    // Each side without it lost it with an end; not into a door's file, where it is when none of its ends is left here.
    const withEnd = sides.every((s) => s.lines.has(lineKey(was)) || (at.some(s.gone) && at.some((id) => had.has(id) && !s.inFile(id))));
    return withEnd && at.every((id) => now.has(id) || !had.has(id) || sides.some((s) => s.inFile(id))) ? [clone(line)] : [];
  });
  if (back.length > 0) sheet.relationships = [...((sheet.relationships as Json[] | undefined) ?? []), ...back];
}
