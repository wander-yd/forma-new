// The lines between two things of a map (docs/design/connectors.md, C1). They are XMind's own: a sheet's `relationships`,
// each `{ id, end1Id, end2Id, title? }`. An end is a Node (floating ones, note boxes, pictures and boards are Nodes) or a
// Boundary or summary bracket of a tree, by its id. Everything that asks "is this end still there" asks endsIn() here.
//
// Its look is XMind's `style` (only read) under Forma's own `formaLine: { arrow?, color?, bend? }` (C4), written only for
// what was changed by hand: an arrow at the end unless "none" or "both"; a branch colour's number (null: grey); and how
// far the middle of the line is from the middle between the two things, in map px.
//
// Not every place that takes Nodes away knows about lines. After each edit settleLines() compares the map with the one
// from before it (ViewHost.change, MapStore.edit, right after spans.ts settleSpans): a line whose end went goes too, in
// the same undo step. An edit that keeps a line elsewhere (Back to note, an .md folded away: note/keep.ts) has taken it
// off the sheet by then. What a person does to one line (connect, words, another end,
// away) is here too; the hand is space/connectors.ts. Nothing is drawn here. A pure calculation.

import { branchColour } from './core/colours';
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

// ---------------------------------------------------------------- one line, by hand (C3)

/** The lines of [sheet] with two ends, each by a name no other has: its lineKey, and a ' more for each one before it of the same id (a damaged file). */
export function namedLines(sheet: RawSheet): Map<string, Json> {
  const out = new Map<string, Json>();
  for (const l of linesOf(sheet)) {
    if (typeof l.end1Id !== 'string' || typeof l.end2Id !== 'string') continue;
    let key = lineKey(l);
    while (out.has(key)) key += "'";
    out.set(key, l);
  }
  return out;
}

/** The name of a line between [a] and [b], whichever way it runs; null when there is none. [not]: a line that does not count. */
export function lineBetween(sheet: RawSheet, a: string, b: string, not: string | null = null): string | null {
  for (const [key, l] of namedLines(sheet)) if (key !== not && ((l.end1Id === a && l.end2Id === b) || (l.end1Id === b && l.end2Id === a))) return key;
  return null;
}

/** A line from [a] to [b] with the id [id], after the others. */
export function addLine(sheet: RawSheet, a: string, b: string, id: string): void {
  sheet.relationships = [...(Array.isArray(sheet.relationships) ? (sheet.relationships as unknown[]) : []), { id, end1Id: a, end2Id: b }];
}

/** Changes line [key] as [edit] says, and gives its name from then on ([id]: for one that had none, which was named by all of it). Null: it is gone, or not changed. */
function changeLine(sheet: RawSheet, key: string, id: () => string, edit: (l: Json) => boolean): string | null {
  const l = namedLines(sheet).get(key);
  if (!l || !edit(l)) return null;
  if (typeof l.id === 'string') return key;
  return l.id = id();
}

/** Puts [words] on line [key], or takes them off (''). */
export const wordLine = (sheet: RawSheet, key: string, words: string, id: () => string): string | null => changeLine(sheet, key, id, (l) => {
  if ((typeof l.title === 'string' ? l.title : '') === words) return false;
  if (words === '') delete l.title; else l.title = words;
  return true;
});

/** Line [key] goes from ('from') or to ('to') [at] from now on. Not to what its other end is at. */
export const attachLine = (sheet: RawSheet, key: string, end: 'from' | 'to', at: string, id: () => string): string | null => changeLine(sheet, key, id, (l) => {
  const mine = end === 'from' ? 'end1Id' : 'end2Id', other = end === 'from' ? 'end2Id' : 'end1Id';
  if (l[mine] === at || l[other] === at) return false;
  l[mine] = at;
  setOwn(l, 'bend', undefined); // (it was shaped for the two things it was between)
  return true;
});

// ---------------------------------------------------------------- its look (C4)

/** The field of a line that holds what was changed by hand. */
export const FORMA_LINE = 'formaLine';

/** Arrows: none, one at the end it was pulled to, or both. */
export type Arrows = 'none' | 'end' | 'both';
const HEADS: Record<Arrows, [boolean, boolean]> = { none: [false, false], end: [false, true], both: [true, true] };

/** How a line is drawn: an arrow at its start, at its end; its colour (null: grey); how far it is bent (null: it is not). */
export interface Look { arrows: [boolean, boolean]; colour: string | null; bend: { x: number; y: number } | null }

const mineOf = (l: Json): Json => (isObject(l[FORMA_LINE]) ? (l[FORMA_LINE] as Json) : {});

/** The look XMind wrote with a line: an arrow at an end or none, and its colour. What it means by the rest (a pattern, a shape, a curve bent by hand) is not drawn. */
function xmindLook(l: Json): Look {
  const p = ((l.style as { properties?: unknown } | null | undefined)?.properties ?? {}) as Json;
  const arrow = (v: unknown, none: boolean): boolean => (typeof v === 'string' && v.startsWith('org.xmind.arrowShape.') ? v !== 'org.xmind.arrowShape.none' : none);
  const c = p['line-color'];
  return { arrows: [arrow(p['arrow-begin-class'], false), arrow(p['arrow-end-class'], true)], colour: typeof c === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) ? c : null, bend: null };
}

const colourNumber = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** How line [l] is drawn: Forma's own over XMind's. A value that is none of ours counts as not there. */
export function lookOf(l: Json): Look {
  const under = xmindLook(l), mine = mineOf(l), bend = mine.bend as { x?: unknown; y?: unknown } | null | undefined;
  return {
    arrows: typeof mine.arrow === 'string' && Object.prototype.hasOwnProperty.call(HEADS, mine.arrow) ? [...HEADS[mine.arrow as Arrows]] : under.arrows,
    colour: mine.color === null ? null : colourNumber(mine.color) ? branchColour(mine.color) : under.colour,
    bend: bend && Number.isFinite(bend.x) && Number.isFinite(bend.y) ? { x: bend.x as number, y: bend.y as number } : null,
  };
}

/** What the menus tick: the arrows, and the number of the colour (null: grey; undefined: a colour of XMind's, none of ours). */
export function chosenLook(l: Json): { arrows: Arrows | undefined; colour: number | null | undefined; bent: boolean } {
  const now = lookOf(l), color = mineOf(l).color;
  const [a, b] = now.arrows, arrows = a && b ? 'both' : b ? 'end' : a ? undefined : 'none';
  return { arrows, colour: now.colour === null ? null : colourNumber(color) ? color : undefined, bent: now.bend !== null };
}

/** Writes [value] as `formaLine.[key]` of [l] (undefined: takes it off, and `formaLine` with its last one). False: it was so. */
function setOwn(l: Json, key: 'arrow' | 'color' | 'bend', value: unknown): boolean {
  const mine = { ...mineOf(l) };
  if (JSON.stringify(mine[key]) === JSON.stringify(value)) return false;
  if (value === undefined) delete mine[key]; else mine[key] = value;
  if (Object.keys(mine).length > 0) l[FORMA_LINE] = mine; else delete l[FORMA_LINE];
  return true;
}

/** Gives line [key] these arrows. Nothing is written for what XMind's own, or no style at all, draws anyway. */
export const arrowLine = (sheet: RawSheet, key: string, arrows: Arrows, id: () => string): string | null => changeLine(sheet, key, id, (l) => {
  const under = xmindLook(l).arrows, same = under[0] === HEADS[arrows][0] && under[1] === HEADS[arrows][1];
  return setOwn(l, 'arrow', same ? undefined : arrows);
});

/** Gives line [key] branch colour [colour] (null: grey). */
export const colourLine = (sheet: RawSheet, key: string, colour: number | null, id: () => string): string | null => changeLine(sheet, key, id, (l) =>
  setOwn(l, 'color', colour === null && xmindLook(l).colour === null ? undefined : colour));

/** Bends line [key]: its middle is [bend] from the middle between its two things from now on (null: its own way again). */
export const bendLine = (sheet: RawSheet, key: string, bend: { x: number; y: number } | null, id: () => string): string | null => changeLine(sheet, key, id, (l) => {
  const tenth = (v: number): number => Math.round(v * 10) / 10;
  return setOwn(l, 'bend', bend === null ? undefined : { x: tenth(bend.x), y: tenth(bend.y) });
});

/** Takes line [key] away; what it was between stays. False when it is gone. */
export function removeLine(sheet: RawSheet, key: string): boolean {
  const l = namedLines(sheet).get(key);
  if (l) keepLines(sheet, (x) => x !== l);
  return l !== undefined;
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
const hasDoor = (v: unknown): boolean => (Array.isArray(v) ? v.some(hasDoor) : isObject(v) && (doorOf(v as RawTopic) !== null || Object.entries(v).some(([k, x]) => k !== DOOR_KEY && hasDoor(x))));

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
