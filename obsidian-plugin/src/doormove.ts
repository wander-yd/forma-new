// Moving a branch to its own Forma file and back (design docs/design/map-levels.md, LV3; option B, owner's choice
// 2026-12-18). "Move to its own file": the branches of a Node (its attached children) go into a new file, a page (owner,
// 2026-12-19) whose title is the Node's title and whose content is the branches, each standing on the page; the Node stays
// where it is as a door to that file (map-levels.md §7: the moved Nodes keep their ids, so links to them find them in the
// new file; the door keeps the Node's own id, note and task). "Bring back into this map" does the reverse. Making a door to a file that exists puts the Node's own branches at the
// end of that file first (§4 B, the RA case), so nothing is dropped. Only calculates: the files are written by
// mapview/doors.ts.

import type { RawSheet, RawTopic, XmindDoc } from './xmind';
import { attached, detachedOf, findTopic } from './xmind';
import { bracketsOn, endsAlong, endsIn, lineKey, linesOf, linesWaiting, linesWithin, moveEnds } from './connectors';
import { ENDS_KEY, doorOf } from './doorkey';
import { canBeDoor } from './door';
import { docOf } from './dockey';
import { isNoteBox, noteOf, setNote } from './note/model';
import { moveKeptEnds } from './note/keep';
import { displayOf, isInPlaceView } from './board/display';
import { ganttOf } from './ganttkey';
import { isViewBox } from './viewbox';
import { followNode } from './viewkey';
import { hasFileKey } from './filekey';
import { SPRINTS_KEY } from './sprint/model';
import { isPage } from './page';
import { floatKind, floatingInOrder, positionOf } from './floating';
import { newId } from './edit';
import type { Area } from './treeframes';
import { isCentre } from './centre';
import { BELOW_GAP, PAGE_TOP, guessArea, placeColumn } from './placement';
import { homeSide } from './sides';
import { addBoundaries, boundariesOf, moveSpans, nameBoundary, spansOf } from './spans';
import { FREE, addFrame, contentsOf, frameRound, freeFrames, heldBy, holdsPoint, isFreeFrame, layFrames, savedArea, sizeOf } from './frame';

type Json = Record<string, unknown>;

/**
 * The field on a Node that stands on a page because it was a branch of a door's Node (Move to its own file): Bring back
 * puts it under the Node again, whatever it looks like on the page (a leaf with a note is a note box there).
 */
export const MOVED_KEY = 'formaOut';

/** What goes to another file with a Node's branches: the branches, the relationships between Nodes inside them, and the Boundaries over the branches. */
export interface Branches { topics: RawTopic[]; relationships: Json[]; frames?: { /** Its own, kept there and back: a line can end at it. */ id?: string; title: string; ids: string[] }[] }

/** How large what floats on [root] is as a map lays it out: each one's own box, and how far it reaches with everything under it. */
export type Sizes = (root: RawTopic) => ReadonlyMap<string, { own: Area; at: Area }>;

/** For when nothing is drawn: as large as each would be guessed. */
const guessSizes: Sizes = (root) => new Map(detachedOf(root).flatMap((t) => {
  const at = isFreeFrame(t) ? null : guessArea(root, t);
  return at ? [[t.id, { own: at, at }] as const] : [];
}));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The id [id] for something that comes to [root], or a new one when it has none or something there has it. */
const idFor = (root: RawTopic, id: unknown): string => (typeof id === 'string' && id !== '' && !endsIn([root]).has(id) ? id : newId());

/** Everything of Node [t]'s branches a line can end at, the Boundaries over them that go along too. */
const endsOut = (t: RawTopic): Set<string> => new Set([...endsAlong(attached(t)), ...framesOn(t).flatMap((s) => (typeof s.entry.id === 'string' ? [s.entry.id] : []))]);

/** Every Node from [t] down (itself too), whatever list it is in. */
function* every(t: RawTopic): Generator<RawTopic> {
  yield t;
  for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) for (const k of list as RawTopic[]) yield* every(k);
}

/** The ids of every Node in [topics] and below. */
export function idsIn(topics: readonly RawTopic[]): Set<string> {
  const out = new Set<string>();
  for (const t of topics) for (const d of every(t)) out.add(d.id);
  return out;
}

/** The Nodes from the central Node [root] down to Node [id] (both included), or null when it is not there. */
function pathTo(root: RawTopic, id: string): RawTopic[] | null {
  if (root.id === id) return [root];
  for (const k of [...attached(root), ...detachedOf(root)]) {
    const p = pathTo(k, id);
    if (p) return [root, ...p];
  }
  return null;
}

/**
 * Can Node [id] go to its own file: a Node that is not the central Node, a door, a Node that shows an .md
 * (its branches are that file's words), a note box, a picture,
 * a Sprint box, a board or a Gantt, or part of one (a board's lanes and cards stay with their board).
 * Without branches too (its new file is an empty page), where it could be made a door (door.ts canBeDoor).
 */
export function canMoveOut(root: RawTopic, id: string): boolean {
  const path = pathTo(root, id);
  if (!path || path.length < 2) return false;
  const t = path[path.length - 1];
  if ((attached(t).length === 0 && !canBeDoor(root, id)) || doorOf(t) || docOf(t) || hasFileKey(t) || isViewBox(t)) return false;
  if (isNoteBox(t, detachedOf(root).includes(t))) return false;
  return !path.some((p) => isInPlaceView(root, p));
}

/**
 * Why the branches of Node [id] cannot go to a page now, in words for the user; null when they can (boundary-summary.md,
 * B6). A Boundary over them becomes a free Boundary on the page; a Summary has no place there, nor do two Boundaries
 * of which neither is inside the other with fewer branches (two round the same ones would come back as one).
 */
export function moveRefusal(root: RawTopic, id: string): string | null {
  const t = findTopic(root, id);
  const spans = t ? spansOf(t) : [];
  if (spans.some((s) => s.topic !== null)) return 'a Summary is about these branches, and a page has no place for it. Drag the Summary away or delete it first';
  const within = (a: readonly string[], b: readonly string[]): boolean => a.length < b.length && a.every((x) => b.includes(x));
  const clash = spans.some((a, i) => spans.slice(i + 1).some((b) => a.ids.some((x) => b.ids.includes(x)) && !within(a.ids, b.ids) && !within(b.ids, a.ids)));
  return clash ? 'two Boundaries on these branches cross each other or are round the same ones, and a page cannot keep both apart. Remove one of them first' : null;
}

/** The Boundaries over the children of [t] that go with them. (One round [t] itself stays on it.) */
const framesOn = (t: RawTopic): ReturnType<typeof spansOf> => spansOf(t).filter((s) => s.kind === 'boundary');

/** A copy of Node [id]'s branches, the relationships inside them and the Boundaries over them (what a move would take), or null without the Node. */
export function branchesOf(sheet: RawSheet, id: string): Branches | null {
  const t = findTopic(sheet.rootTopic, id);
  if (!t) return null;
  const inside = endsOut(t);
  // (One that waits for a door goes along when that door can be among the branches: takeBranches leaves it here too.)
  const rels = [...linesWithin(sheet, inside), ...linesWaiting(sheet, inside, attached(t))];
  const frames = framesOn(t).map((s) => ({ ...(typeof s.entry.id === 'string' ? { id: s.entry.id } : {}), title: typeof s.entry.title === 'string' ? s.entry.title : '', ids: s.ids }));
  return clone({ topics: attached(t), relationships: rels, ...(frames.length > 0 ? { frames } : {}) });
}

/**
 * Takes Node [id]'s branches out of [sheet] (they, the relationships inside them and the Boundaries over them leave; the
 * Node keeps an empty list, so that bringing them back puts every key where it was). Returns what was taken, null when
 * the Node is not there.
 */
export function takeBranches(sheet: RawSheet, id: string): Branches | null {
  const taken = branchesOf(sheet, id);
  const t = findTopic(sheet.rootTopic, id);
  if (!taken || !t) return null;
  const topics = attached(t);
  const inside = endsOut(t);
  const framed = new Set<unknown>(framesOn(t).map((s) => s.entry));
  if (framed.size > 0) {
    const rest = (t.boundaries as Json[]).filter((e) => !framed.has(e));
    if (rest.length > 0) t.boundaries = rest; else delete t.boundaries;
  }
  const all = (sheet.relationships as Json[] | undefined) ?? [];
  const within = linesWithin(sheet, inside), relationships = [...within, ...linesWaiting(sheet, inside, topics)];
  if (t.children?.attached) t.children.attached = [];
  // (Which door a line of an older Forma waits for is not known: it waits here too, so none is lost. Bring back makes the two one.)
  if (within.length > 0) sheet.relationships = all.filter((r) => !within.includes(r));
  // A line with one end in there is drawn to the door from now on (connectors.ts placesOf). All that went is listed, not
  // only what has a line here: the line can be in the map this file is a door in, or come from the other device.
  if (inside.size > 0) t[ENDS_KEY] = [...inside]; else delete t[ENDS_KEY];
  return { ...taken, topics, relationships };
}

/**
 * Adds [b]'s branches to [sheet]: at the end of Node [t]'s branches, or, when [t] is a page's own Node, as Nodes standing
 * on the page, in a column under what is there and marked as branches (MOVED_KEY). Its relationships come to [sheet] too.
 */
function addTo(sheet: RawSheet, t: RawTopic, b: Branches): void {
  const here = b.relationships.length > 0 ? endsIn([sheet.rootTopic]) : new Set<unknown>();
  t.children ??= {};
  if (t === sheet.rootTopic && isPage(t)) {
    placeColumn(t, b.topics);
    for (const k of b.topics) k[MOVED_KEY] = 1;
    t.children.detached = [...detachedOf(t), ...b.topics];
  } else {
    t.children.attached = [...(t.children.attached ?? []), ...b.topics];
  }
  // (One that waited in both files is one line again, as the file it comes from has it: it can have been changed there,
  // and here only when both its ends were here.)
  const come = new Map(b.relationships.map((l) => [lineKey(l), l])), have = new Set(linesOf(sheet).map(lineKey));
  const waited = new Set(linesOf(sheet).filter((l) => !here.has(l.end1Id) || !here.has(l.end2Id)));
  if (come.size > 0) sheet.relationships = [...((sheet.relationships as Json[] | undefined) ?? []).map((l) => (waited.has(l) ? come.get(lineKey(l)) : undefined) ?? l), ...b.relationships.filter((l) => !have.has(lineKey(l)))];
}

/** Far from a page's edges, so that nothing is pushed away from them while it is measured. */
const FAR = 10000;

/**
 * A free Boundary round the trees of each Boundary that was over the branches: [trees], in their column on page [root],
 * stand so far apart that the frames' lines and names have room, as large as [sizes] says the page lays them out.
 */
function framePage(root: RawTopic, trees: readonly RawTopic[], frames: NonNullable<Branches['frames']>, sizes: Sizes): void {
  for (const t of trees) { const p = positionOf(t)!; t.position = { x: p.x + FAR, y: p.y + FAR }; }
  const drawn = sizes(root);
  const tenth = (v: number): number => Math.round(v * 10) / 10;
  // How many frames are round one another at the most: that much room is left of the column.
  const left = FREE.pad * Math.max(...trees.map((t) => frames.filter((f) => f.ids.includes(t.id)).length));
  const placed = new Map<string, Area>();
  let top = PAGE_TOP;
  for (const t of trees) {
    const at = drawn.get(t.id)?.at ?? guessArea(root, t)!, p = positionOf(t)!;
    top += FREE.top * frames.filter((f) => f.ids[0] === t.id).length;
    t.position = { x: tenth(p.x + left - at.x), y: tenth(p.y + top - at.y) };
    placed.set(t.id, { x: left, y: top, w: at.w, h: at.h });
    top += at.h + FREE.pad * frames.filter((f) => f.ids[f.ids.length - 1] === t.id).length + BELOW_GAP;
  }
  // The ones with fewer trees first: a Boundary inside another is a frame inside its frame.
  const made: { ids: string[]; area: Area }[] = [];
  for (const f of [...frames].sort((a, b) => a.ids.length - b.ids.length)) {
    const inner = made.filter((m) => m.ids.every((id) => f.ids.includes(id)));
    const area = frameRound([...f.ids.flatMap((id) => placed.get(id) ?? []), ...inner.map((m) => m.area)]);
    if (!area) continue;
    const id = idFor(root, f.id);
    addFrame(root, id, area);
    detachedOf(root).find((t) => t.id === id)!.title = f.title;
    made.push({ ids: f.ids, area });
  }
}

/**
 * The new file for "Move to its own file": [base] (a new, empty Forma page) with its title [title] and the branches [b]
 * standing on it, a free Boundary round those that had one ([sizes]: how large they are there). (On a mind map as
 * [base]: its central Node is called [title] and holds the branches.)
 */
export function fileWith(base: XmindDoc, title: string, b: Branches, sizes: Sizes = guessSizes): XmindDoc {
  const sheet = base.sheets[0], root = sheet.rootTopic;
  root.title = title;
  addTo(sheet, root, b);
  if (!b.frames) return base;
  if (isPage(root)) framePage(root, b.topics, b.frames, sizes);
  else for (const f of b.frames) for (const key of addBoundaries(root, f.ids, () => idFor(root, f.id))) nameBoundary(root, key, f.title);
  return base;
}

/** Puts the branches [b] at the end of [sheet]'s central Node (a door made to a file that exists: the Node's own branches go there). */
export function addBranches(sheet: RawSheet, b: Branches): void {
  addTo(sheet, sheet.rootTopic, b);
}

/**
 * Takes the Nodes [ids] out of [sheet] wherever they are now (an undo of a move takes them back from the other file),
 * with the relationships inside them. Returns them in the order of [ids]; one that is gone is left out.
 */
export function takeByIds(sheet: RawSheet, ids: readonly string[]): Branches {
  const topics: RawTopic[] = [];
  for (const id of ids) {
    const p = pathTo(sheet.rootTopic, id);
    if (!p || p.length < 2) continue;
    const parent = p[p.length - 2], t = p[p.length - 1];
    delete t[MOVED_KEY];
    for (const list of Object.values(parent.children ?? {})) {
      if (!Array.isArray(list)) continue;
      const i = (list as RawTopic[]).indexOf(t);
      if (i >= 0) { list.splice(i, 1); break; }
    }
    topics.push(t);
  }
  const inside = endsAlong(topics);
  const all = (sheet.relationships as Json[] | undefined) ?? [];
  const relationships = linesWithin(sheet, inside);
  if (relationships.length > 0) sheet.relationships = all.filter((r) => !relationships.includes(r));
  return { topics, relationships };
}

/** Is there nothing on [sheet] but its central Node (no branch, nothing floating)? */
export function isEmptyFile(sheet: RawSheet): boolean {
  return attached(sheet.rootTopic).length === 0 && detachedOf(sheet.rootTopic).length === 0;
}

/** Everything right below central Node [root] that comes along: its branches, what floats, the Nodes of its summaries. */
const belowCentre = (root: RawTopic): RawTopic[] => [...attached(root), ...detachedOf(root), ...((root.children?.summary as RawTopic[] | undefined) ?? [])];

/** The ids that both [sheet] and the file [file] have below their central Nodes: what bringing it back would have twice. */
export function sharedIds(sheet: RawSheet, file: RawSheet): string[] {
  const here = idsIn([sheet.rootTopic]);
  return [...idsIn(belowCentre(file.rootTopic))].filter((id) => here.has(id));
}

/** Does floating [t] of a page come back as a branch (marked, or a plain Node)? Notes, boards, pictures, files and a kept central Node (Turn into page) do not unless marked. */
function isBranch(t: RawTopic): boolean {
  return t[MOVED_KEY] === 1 || (floatKind(t) === 'node' && !isCentre(t));
}

/** The ids of what floats on file [file] (a page) and would float here when it is brought back, not stand under the Node: place them clear of what is there. Of a mind map only with a free frame (it would take in what it lands on). */
export function floatsOf(file: RawSheet): string[] {
  const all = detachedOf(file.rootTopic);
  return (isPage(file.rootTopic) ? all.filter((k) => !isBranch(k)) : all.some(isFreeFrame) ? all : []).map((k) => k.id);
}

/**
 * Adds the plain note [theirs] after Node [t]'s own, unless it says nothing new (line ends and trailing space aside).
 * A note of [t]'s with no plain text (XMind's rich copy alone) is not replaced: the plain text goes beside it.
 */
function joinNote(t: RawTopic, theirs: string): void {
  const clean = (s: string): string => s.replace(/\r\n?/g, '\n').trimEnd();
  const own = noteOf(t);
  if (clean(theirs) === '' || clean(theirs) === clean(own)) return;
  if (own === '') t.notes = { ...(t.notes as Json | undefined), plain: { content: theirs } };
  else setNote(t, `${own}\n\n${theirs}`);
}

/** The free frames of page [fr] that have some of [trees] in them, the largest first, and whether something else is in them too. */
function framesOver(fr: RawTopic, trees: readonly RawTopic[], sizes: Sizes): { frame: RawTopic; ids: string[]; stays: boolean }[] {
  // (The rule is the one of the map, on how large it would draw them. This screen draws pictures, boards and Gantts of
  // its own file only: a tree with one, and what is no tree or note, is guessed.)
  const drawn = sizes(fr), guessed = guessSizes(fr);
  const own = (t: RawTopic): boolean => (floatKind(t) === 'node' || floatKind(t) === 'note') && ![...every(t)].some((x) => hasFileKey(x) || displayOf(x).open || ganttOf(x).open);
  const things = detachedOf(fr).filter((t) => !isFreeFrame(t)).flatMap((t) => {
    const s = (own(t) ? drawn.get(t.id) : undefined) ?? guessed.get(t.id);
    return s ? [{ id: t.id, own: s.own, at: s.at, place: positionOf(t) ?? s.at }] : [];
  });
  const held = heldBy(fr);
  const now = layFrames(freeFrames(fr).map((f) => ({ id: f.id, at: savedArea(f), holds: held.get(f.id) })), things, null);
  return freeFrames(fr).sort((a, b) => sizeOf(b) - sizeOf(a)).map((frame) => ({ frame, all: contentsOf(now, [frame.id]) })).map(({ frame, all }) => ({
    frame, ids: trees.filter((t) => all.has(t.id)).map((t) => t.id),
    // (What is no tree goes by its place too: a frame that stays for nothing does no harm, one that goes from round a picture does.)
    stays: things.some((t) => !trees.some((x) => x.id === t.id) && (all.has(t.id) || holdsPoint(savedArea(frame), t.place))),
  })).filter((f) => f.ids.length > 0);
}

/**
 * "Bring back into this map": what the file [file] holds goes into door [id] of [sheet], and the door is a plain Node
 * again. The central Node's branches go under the Node (after any it has of its own), what floats on that file floats
 * here (at the same place), its relationships and Sprints come too (a Sprint this map has already is not added twice),
 * and a note on its central Node goes to the Node (after the Node's own note, when it has one). [file] is used, not copied. False when Node
 * [id] is no door. [sizes]: how large what floats on the file is (which trees a free Boundary of it is round).
 */
export function bringIn(sheet: RawSheet, id: string, file: RawSheet, sizes: Sizes = guessSizes): boolean {
  const t = findTopic(sheet.rootTopic, id);
  if (!t || !doorOf(t)) return false;
  const fr = file.rootTopic;
  // Only relationships whose two ends come too (one to the file's central Node would point at nothing here).
  const come = new Set([...endsAlong(belowCentre(fr)), ...bracketsOn(fr)]); // (its Boundaries come: moveSpans)
  const rels = [...linesWithin(file, come), ...linesWaiting(file, come, [fr])]; // (one that waits for a door in that file goes on waiting here)
  // On a page, the Nodes standing on it (the ones Move to its own file put there, and Nodes made there since) are
  // branches again, top to bottom as the page shows them; its notes, boards and pictures float here.
  const standing = isPage(fr) ? floatingInOrder(fr).filter(isBranch) : [];
  const frames = framesOver(fr, standing, sizes);
  for (const k of standing) { delete k.position; delete k.growSide; delete k[MOVED_KEY]; }
  moveSpans(fr, t); // the frames and summaries over those branches (the numbers are put right after the edit: spans.ts)
  const had = endsIn([sheet.rootTopic]), brought = belowCentre(fr);
  addTo(sheet, t, { topics: [...attached(fr), ...standing], relationships: rels });
  // (A frame round trees only is a boundary round those branches now; one with a note in it, or with nothing, floats here.)
  // (Two round the same trees, one in the other, are one boundary: with both names.)
  // (It keeps its id, so the lines to it find it; one that is there already takes them. When this map has another one with
  // its id, only the lines that came with it are meant.)
  for (const f of frames) {
    const keys = addBoundaries(sheet.rootTopic, f.ids, () => (f.stays ? newId() : idFor(sheet.rootTopic, f.frame.id)));
    for (const key of keys) {
      const name = boundariesOf(sheet.rootTopic).find((b) => b.key === key)?.entry.title;
      nameBoundary(sheet.rootTopic, key, [...new Set([typeof name === 'string' ? name : '', f.frame.title ?? ''])].filter((x) => x !== '').join(' / '));
    }
    const to = boundariesOf(sheet.rootTopic).find((b) => b.key === keys[0])?.entry.id;
    if (f.stays || typeof to !== 'string' || to === f.frame.id) continue;
    const other = had.has(f.frame.id);
    moveEnds(sheet, f.frame.id, to, other ? rels : undefined);
    moveKeptEnds(other ? brought : [sheet.rootTopic, ...brought], f.frame.id, to); // (also of lines folded away in a note)
  }
  const floating = detachedOf(fr).filter((k) => !standing.includes(k) && !frames.some((f) => f.frame === k && !f.stays));
  followNode(floating, fr.id, t.id); // that file's central Node stays behind: its branches are under this Node now
  if (floating.length > 0) {
    const root = sheet.rootTopic;
    // (In a frame a tree keeps its shape: it would turn round and out of it where the centre is elsewhere, or on a page.)
    if (floating.some(isFreeFrame)) for (const k of floating) { const side = homeSide(fr, k); if (attached(k).length > 0 && homeSide(root, k) !== side) k.growSide = side < 0 ? 'left' : 'right'; }
    root.children ??= {};
    root.children.detached = [...detachedOf(root), ...floating];
  }
  const theirs = Array.isArray(file[SPRINTS_KEY]) ? (file[SPRINTS_KEY] as Json[]) : [];
  if (theirs.length > 0) {
    const mine = Array.isArray(sheet[SPRINTS_KEY]) ? (sheet[SPRINTS_KEY] as Json[]) : [];
    const have = new Set(mine.map((s) => s.id));
    const add = theirs.filter((s) => !have.has(s.id));
    if (add.length > 0) sheet[SPRINTS_KEY] = [...mine, ...add];
  }
  // The file goes to the trash: its central Node's note comes too, after the Node's own when both have one.
  if (fr.notes !== undefined && t.notes === undefined) t.notes = fr.notes;
  else joinNote(t, noteOf(fr));
  delete t.formaDoor;
  delete t[ENDS_KEY];
  return true;
}
