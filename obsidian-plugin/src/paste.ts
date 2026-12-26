// Copy / paste / duplicate rules, ported from the Flutter app
// (lib/editor/paste_rules.dart). Everything that decides WHAT is copied and
// WHERE a paste goes lives here, as plain functions on content.json.
//
// The defaults follow Xmind (the XMind research notes (not published), "Copy and paste"):
// - Copy takes each selected topic with all its children. A topic whose
//   ancestor is also selected is skipped (it is already inside that copy).
//   Relationships between copied topics come along.
// - Paste puts a fresh copy (new ids) under EACH selected topic, as its last
//   children, and unfolds it. The pasted topics end up selected.
//   With nothing selected the copies become floating topics, like Xmind.
// - Plain text from other apps (smart paste, src/note/): on a topic,
//   headings, lists and indents become a nested tree; on empty space, the
//   whole text becomes one floating note (title + note) to turn into a map
//   later. Xmind itself makes one topic per line and ignores indents.
// - Duplicate puts a copy right after each selected topic, as its sibling.

import { RawSheet, RawTopic, attached, detachedOf, findTopic } from './xmind';
import { isFreeFrame, saveArea, savedArea, sizeOf, foldedOf, setFolded } from './frame';
import type { Area } from './treeframes';
import { type Side, SIDE_KEY, homeSide } from './sides';
import { dropLines, endsAlong, lineKey, linesOf, linesWithin, placesOf } from './connectors';
import { ENDS_KEY } from './doorkey';
import { copySpans, inReading, joinSpans, keepSpans, makeSummaryOf, spansOf } from './spans';
import { setReference } from './board/model';
import { clone } from './core/ids';
import { newId, parentOf, siblingsOf, takeOut } from './edit';
import { NOTE_FLAG, madeFromNote, SRC_KEY, isNoteAt, isNoteBox, noteOf, noteText, setNote, srcOf, textToNote, textToTree, treeToOutline, withRoot } from './note';
import { centreFor, cornerOf } from './layout';
import { readMarkdown } from './note/markdown';
import { KEEP_KEY, remapKept, remapKeptLinks } from './note/keep';
import { blocksToInner, withOwnText } from './note/tohtml';
import { shareInline, shareText, shareTitle } from './note/share';
import { stripCropMarks } from './note/syntax/crop';
import { stripLineIds } from './note/syntax/lineid';
import { FILE_KEY, hasFileKey, pictureLine, settleCrop, titleForNote } from './attach/free';
import { titlePieces } from './note/titletext';
import { asDiagramBlock, wholeDiagram } from './note/diagram';
import { parseEmbedLine } from './note/syntax/embed';
import { fileKind } from './attach/embed';

type Json = Record<string, unknown>;

/** What is on the clipboard: deep copies of topics and the relationships between them. */
export interface Clip {
  topics: RawTopic[];
  relationships: Json[];
  /** A cut: the lines between what was cut and what stayed. The paste that keeps the ids puts them back where what stayed is. */
  outside?: Json[];
  /**
   * A cut: the first paste keeps the ids of what was cut (nothing else has them now), so links to it still find it
   * (design 2026-12-14, internal links). Cleared by that paste; a paste where an id is taken again (the cut was
   * undone) is a copy with new ids, as is every later one.
   */
  keepIds?: boolean;
  /** The vault path of the map it was copied from (unset: not known). */
  path?: string;
  /** The .md files that had the words of copied topics (EM4), by the topic's id; one that is not in it was in [path]. */
  files?: Record<string, string>;
  /** Ids of the copied topics that were note boxes where they were copied from (unset: judge each topic as floating). */
  notes?: string[];
  /** The copied topics that are the summary of others copied with them: which ones. */
  sums?: { id: string; about: string[] }[];
  /** Copied with a free frame: the side each tree standing on the space grew on, so that it is in the copy as it was in the frame. */
  sides?: { id: string; side: Side }[];
  /** Copied with a free frame: the topics that were in a tree, so they have no place of their own beside it. */
  loose?: string[];
}

/** Is [t], one of [clip]'s topics, a note box (copied as its whole text)? */
export const clipNote = (clip: Clip, t: RawTopic): boolean => (clip.notes ? clip.notes.includes(t.id) : isNoteBox(t, true));

/**
 * A pasted Node whose whole title is one picture embed (a picture cut out of a note, or copied as its line) is a picture
 * Node (attach/free.ts childPicture), which shows the picture; without the mark it would show the raw ![[...]] text.
 * Only a Node with no child Nodes of any kind, no note text and no mark yet is marked: anything else stays as it was.
 * Left on empty space ([floating]) a note box that holds only a picture stays a note box (it draws the picture itself);
 * under a Node a note box is a plain Node, so it is marked like any other.
 */
function markPictures(clip: Clip, topics: RawTopic[], floating: boolean): void {
  for (const top of topics) {
    for (const t of walk(top)) {
      const bare = !Object.values(t.children ?? {}).some((list) => Array.isArray(list) && list.length > 0);
      if (!hasFileKey(t) && !t.notes && bare && !(floating && (clipNote(clip, t) || isNoteBox(t, true))) && pictureLine(t.title ?? '')) t[FILE_KEY] = {};
      settleCrop(t); // (a cropped picture's line from a note: the Node keeps the crop its own way)
    }
  }
}

/** Every topic below [t] (itself included): attached, detached and summary topics. */
export function* walk(t: RawTopic): Generator<RawTopic> {
  yield t;
  const c = t.children;
  if (!c) return;
  for (const key of Object.keys(c)) {
    const list = c[key];
    if (Array.isArray(list)) for (const k of list as RawTopic[]) yield* walk(k);
  }
}

/** [clip] for its words only: a free frame is no text, what is in it is. A copy of nothing but frames, or with no word in them, is their names (a copy always has text: it is known again by it). */
export function clipWords(clip: Clip): Clip {
  const topics = clip.topics.filter((t) => !isFreeFrame(t));
  if (topics.length === clip.topics.length) return clip;
  const said = topics.some((t) => [...walk(t)].some((x) => noteText(x).trim() !== ''));
  return { ...clip, topics: said ? topics : clip.topics.filter(isFreeFrame).map((t) => ({ ...t, title: t.title || 'Boundary' })) };
}

/** The selected topics to copy, in document order, without those inside another selected topic. */
export function topLevelSelection(root: RawTopic, ids: string[]): RawTopic[] {
  const set = new Set(ids);
  const out: RawTopic[] = [];
  const visit = (t: RawTopic, insideSelected: boolean): void => {
    const selected = set.has(t.id);
    if (selected && !insideSelected) out.push(t);
    const c = t.children;
    if (!c) return;
    for (const key of Object.keys(c)) {
      const list = c[key];
      if (Array.isArray(list)) for (const k of list as RawTopic[]) visit(k, insideSelected || selected);
    }
  };
  visit(root, false);
  return out;
}

/**
 * Copy: the selected branches plus relationships that stay inside them. With a free frame among them, what stands on the
 * space by itself is copied from where it is seen, a frame as large as it is seen too ([drawn]: a page may draw a tree away from its stored place, and a board may be shifted on screen).
 */
export function copyTopics(sheet: RawSheet, ids: string[], drawn?: (t: RawTopic) => { x: number; y: number } | null): Clip {
  const top = topLevelSelection(sheet.rootTopic, ids);
  const rels = linesWithin(sheet, endsAlong(top));
  const sums = top.flatMap((t) => {
    const at = parentOf(sheet.rootTopic, t.id), about = at?.list === 'summary' ? spansOf(at.parent).find((s) => s.topic === t)?.ids ?? [] : [];
    return about.length > 0 && about.every((id) => top.some((x) => x.id === id)) ? [{ id: t.id, about }] : [];
  });
  const topics = top.map(clone), sides: { id: string; side: Side }[] = [], loose: string[] = [];
  if (top.some(isFreeFrame)) {
    const tops = new Set(detachedOf(sheet.rootTopic));
    top.forEach((t, i) => {
      if (!tops.has(t)) { loose.push(t.id); return; }
      const at = drawn?.(t);
      if (isFreeFrame(t)) { if (at && 'w' in at) saveArea(topics[i], at as Area); return; }
      if (at) topics[i].position = { x: at.x, y: at.y };
      if (attached(t).length > 0) sides.push({ id: t.id, side: homeSide(sheet.rootTopic, t) });
    });
  }
  return { topics, relationships: rels.map(clone), ...(sums.length > 0 ? { sums } : {}), ...(sides.length > 0 ? { sides } : {}), ...(loose.length > 0 ? { loose } : {}), notes: top.filter((t) => isNoteAt(sheet.rootTopic, t.id)).map((t) => t.id) };
}

/** A copy has no line ids (" ^k3x9ab" at the end of a line): the lines would have them twice, and a link would not know which is meant. */
function dropLineIds(t: RawTopic): void {
  // A topic read from a note line (Turn into mind map) has the line's id, and the line as typed, which has it too.
  const src = t[SRC_KEY] as { lid?: string; line?: string; notes?: { line: string }[] } | undefined;
  if (src && typeof src === 'object') {
    delete src.lid;
    if (typeof src.line === 'string') src.line = stripLineIds(src.line);
    for (const n of src.notes ?? []) if (typeof n.line === 'string') n.line = stripLineIds(n.line);
  }
  const plain = (t.notes as { plain?: { content?: unknown } } | undefined)?.plain;
  if (typeof plain?.content === 'string' && plain.content.includes(' ^')) plain.content = stripLineIds(plain.content);
}

/**
 * Fresh topics and relationships (new ids everywhere), so one clip can be pasted many times. A cut's first paste into
 * [sheet] keeps its topics' ids, unless one of them is in [sheet] again. [all]: filled with what each id became.
 */
export function materialize(clip: Clip, sheet?: RawSheet, all = new Map<string, string>()): Clip {
  const ids = new Map<string, string>();
  let keep = clip.keepIds === true && !!sheet;
  if (keep) {
    const taken = new Set<string>();
    for (const d of walk(sheet!.rootTopic)) taken.add(d.id);
    keep = !clip.topics.some((t) => [...walk(t)].some((d) => taken.has(d.id)));
  }
  clip.keepIds = false;
  const topics = clip.topics.map((j) => {
    const t = clone(j);
    // Like Xmind: a pasted branch takes the layout of where it lands (and the side, src/sides.ts).
    delete t.structureClass;
    delete t[SIDE_KEY];
    if (keep) for (const id of endsAlong([t])) ids.set(id, id); // (its Boundaries keep theirs too, and what is put away in it)
    for (const d of walk(t)) {
      const fresh = keep ? d.id : newId();
      ids.set(d.id, fresh);
      const wasNote = (clip.notes ?? []).includes(d.id);
      d.id = fresh;
      // Only a note box (and a Node made from one) has lines with ids: other Nodes' titles are left as they are.
      // A copy is a new branch: it takes the next unused colour, not the original's (a cut keeps it).
      if (!keep) delete d.formaColour;
      if (!keep) { if ((wasNote || d[NOTE_FLAG] === false) && d.title?.includes(' ^')) d.title = stripLineIds(d.title); dropLineIds(d); }
    }
    return t;
  });
  // (All of them first: a line that a folded note keeps can end at a Boundary of another Node.)
  if (!keep) for (const t of topics) for (const d of walk(t)) copySpans(d, ids, newId);
  // What a folded note keeps (formaKeep) holds ids too: a copy must not share them with the original (a cut keeps them).
  // (All of them first here too: a line kept in one note can end at what another one keeps.)
  if (!keep) {
    const kept = topics.flatMap((t) => [...walk(t)].filter((d) => d[KEEP_KEY] !== undefined).map((d) => [d, remapKept(d, ids, newId)] as const));
    for (const [was, id] of ids) all.set(was, id);
    for (const [, to] of kept) for (const [was, id] of to) if (!all.has(was)) all.set(was, id);
    for (const [d, to] of kept) remapKeptLinks(d, to, all, newId);
    // (What is behind a door has its lines at the original door; one that is copied too goes to the copy of the door.)
    for (const t of topics) for (const d of walk(t)) {
      if (Array.isArray(d[ENDS_KEY])) for (const id of d[ENDS_KEY] as string[]) if (!all.has(id)) all.set(id, d.id);
      delete d[ENDS_KEY];
    }
  } else for (const [was, id] of ids) all.set(was, id);
  for (const t of topics) {
    for (const d of walk(t)) {
      // A folded frame lists what is in it: its copy, the copies.
      const held = !keep && isFreeFrame(d) ? foldedOf(d) : null;
      if (held) setFolded(d, held.flatMap((x) => ids.get(x) ?? []));
      // A copy of a map made from a note belongs to the copied note, or to none.
      const src = srcOf(d);
      if (src?.from !== undefined) {
        const { from, part, ...rest } = src;
        d[SRC_KEY] = ids.has(from) ? { ...rest, from: ids.get(from), part } : rest;
      }
    }
  }
  const relationships = linesCopied(clip.relationships, all);
  if (!keep) return { topics, relationships };
  // A cut that is put down is a move: its lines are the ones they were, also those to what stayed.
  const have = new Set(linesOf(sheet!).map(lineKey)), place = placesOf(sheet!);
  // (Not all of the clip need be put down: a free Boundary is not put on a Node.)
  const same = clip.relationships.filter((l) => all.has(l.end1Id as string) && all.has(l.end2Id as string)).map((l) => (have.has(lineKey(l)) ? { ...clone(l), id: newId() } : clone(l)));
  const back = (clip.outside ?? []).filter((l) => !have.has(lineKey(l)) && [l.end1Id, l.end2Id].every((id) => all.has(id as string) || place(id) !== null));
  return { topics, relationships: [...same, ...back.map(clone)] };
}

/** Copies of [lines] between the copies of what they are between ([ids]: what became of each). One with both ends at one thing (a door) goes. */
function linesCopied(lines: readonly Json[], ids: ReadonlyMap<string, string>): Json[] {
  return lines.flatMap((l) => {
    const a = ids.get(l.end1Id as string), b = ids.get(l.end2Id as string);
    return a && b && a !== b ? [{ ...clone(l), id: newId(), end1Id: a, end2Id: b }] : [];
  });
}

function addRelationships(sheet: RawSheet, rels: Json[]): void {
  if (rels.length === 0) return;
  const list = ((sheet.relationships as Json[] | undefined) ?? []);
  list.push(...rels);
  sheet.relationships = list;
}

/** The summaries of [clip] with what they are about, as pasted ([topics], in the order of the clip's). */
function sumsIn(clip: Clip, topics: readonly RawTopic[]): { topic: RawTopic; about: string[] }[] {
  const now = new Map(clip.topics.filter((t) => topics.length === clip.topics.length || !isFreeFrame(t)).map((t, i) => [t.id, topics[i]]));
  return (clip.sums ?? []).map((s) => ({ topic: now.get(s.id)!, about: s.about.map((id) => now.get(id)!.id) }));
}

/** Paste [clip] under each selected topic. Returns the new selection (pasted topic ids). */
export function paste(sheet: RawSheet, ids: string[], clip: Clip): string[] {
  const root = sheet.rootTopic;
  const out: string[] = [];
  for (const id of ids) {
    const target = findTopic(root, id);
    if (!target) continue;
    // (A free frame stands on the space only: into a branch goes what was in it.)
    const fresh = materialize({ ...clip, topics: clip.topics.filter((t) => !isFreeFrame(t)) }, sheet);
    clip.keepIds = false;
    if (fresh.topics.length === 0) continue;
    markPictures(clip, fresh.topics, false);
    target.children ??= {};
    target.children.attached ??= [];
    target.children.attached.push(...fresh.topics);
    for (const s of sumsIn(clip, fresh.topics)) makeSummaryOf(target, s.topic, s.about, newId);
    if (target.branch === 'folded') delete target.branch; // show what was pasted
    addRelationships(sheet, fresh.relationships);
    out.push(...fresh.topics.map((t) => t.id));
  }
  return out;
}

/** Those of [made], pasted from [clip] in its order, that were in a tree where they were copied together with a free frame. */
export const looseOf = <T>(clip: Clip, made: readonly T[]): T[] => made.filter((_, i) => clip.loose?.includes(clip.topics[i].id));

/** How far below the original a duplicated floating topic goes. */
export const DUPLICATE_FLOATING_OFFSET = 80;
/** How far below a free frame its copy goes. */
const PAST_FRAME = 24;

/**
 * Paste with nothing selected (Xmind): the copies become floating topics at
 * [point], the spot last tapped on empty space, in sheet coordinates (the
 * root's centre is the origin). Several are stacked 60 apart. Returns their ids.
 */
export function pasteFloating(sheet: RawSheet, clip: Clip, point: { x: number; y: number }): string[] {
  const root = sheet.rootTopic;
  // A free frame comes first, the largest one: its corner lands on [point], and what was in it keeps its place in it.
  const frames = clip.topics.filter(isFreeFrame).sort((a, b) => sizeOf(b) - sizeOf(a));
  if (frames.length > 0) clip.topics = [...frames, ...clip.topics.filter((t) => !frames.includes(t))];
  const fresh = materialize(clip, sheet);
  markPictures(clip, fresh.topics, true);
  for (const s of sumsIn(clip, fresh.topics)) setReference(s.topic, true); // (free Nodes have no summary: its words stay, as no task)
  // Xmind (viewer-kit zA): the first lands on [point]; the others keep their
  // offset from it (their own position, else i * 20 in x and y).
  const own = fresh.topics.map((t, i) => {
    const p = t.position as { x?: unknown; y?: unknown } | undefined;
    return p && typeof p.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y } : { x: i * 20, y: i * 20 };
  });
  fresh.topics.forEach((t, i) => {
    t.position = { x: Math.round(point.x + own[i].x - own[0].x), y: Math.round(point.y + own[i].y - own[0].y) };
    const side = clip.sides?.find((s) => s.id === clip.topics[i].id)?.side;
    if (side !== undefined && homeSide(root, t) !== side) t.growSide = side < 0 ? 'left' : 'right';
  });
  // (From a tree, pasted with a frame: under the frames. Where exactly, once they are laid out: mapview/clipboard.ts.)
  const loose = looseOf(clip, fresh.topics);
  if (loose.length > 0) {
    const under = Math.max(...fresh.topics.filter(isFreeFrame).map((t) => { const a = savedArea(t); return a.y + a.h; }));
    loose.forEach((t, i) => { t.position = { x: Math.round(point.x + 60), y: Math.round(under + 60 * (i + 1)) }; });
  }
  root.children ??= {};
  const list = ((root.children.detached as RawTopic[] | undefined) ?? []);
  list.push(...fresh.topics);
  root.children.detached = list;
  addRelationships(sheet, fresh.relationships);
  return fresh.topics.map((t) => t.id);
}

/** Cut: copy, then remove the copied branches (never the root). */
export function cut(sheet: RawSheet, ids: string[], drawn?: (t: RawTopic) => { x: number; y: number } | null): Clip {
  const root = sheet.rootTopic;
  const was = endsAlong([root]);
  const clip = copyTopics(sheet, ids.filter((id) => id !== root.id), drawn);
  const mine = endsAlong(clip.topics), outside = linesOf(sheet).filter((l) => mine.has(l.end1Id as string) !== mine.has(l.end2Id as string));
  if (outside.length > 0) clip.outside = outside.map(clone);
  for (const t of clip.topics) {
    const at = parentOf(root, t.id);
    if (at) takeOut(at);
  }
  dropLines(sheet, was); // the lines to what was taken go too
  clip.keepIds = true;
  return clip;
}

/** Duplicate: a copy right after each selected attached topic. Returns the copies' ids. */
export function duplicate(sheet: RawSheet, ids: string[], drawn?: (t: RawTopic) => { x: number; y: number } | null): string[] {
  const root = sheet.rootTopic;
  const out: string[] = [];
  // The root is never duplicated, and must not hide the topics under it.
  const all = topLevelSelection(root, ids.filter((id) => id !== root.id));
  // With a free frame everything goes down together, past the lowest frame, so the copies are not in the frame they came from.
  const frames = all.filter(isFreeFrame).map((t) => { const at = drawn?.(t); return at && 'w' in at ? (at as Area) : savedArea(t); });
  const down = frames.length > 0 ? Math.ceil(Math.max(...frames.map((a) => a.y + a.h)) - Math.min(...frames.map((a) => a.y))) + PAST_FRAME : DUPLICATE_FLOATING_OFFSET;
  // The lines from one of the things to another: each thing is copied by itself, so these come after.
  const parts = all.map((t) => endsAlong([t])), partOf = (id: unknown): number => parts.findIndex((p) => p.has(id as string));
  const between = all.length < 2 ? [] : linesWithin(sheet, new Set(parts.flatMap((p) => [...p]))).filter((l) => partOf(l.end1Id) !== partOf(l.end2Id));
  const became = new Map<string, string>();
  const copies = new Map<string, string>(); // (each thing is copied by itself: a folded frame's list is put right after)
  const folded: { copy: RawTopic; held: string[] }[] = [];
  for (const t of all) {
    const at = parentOf(root, t.id);
    if (!at) continue; // the root (or a topic we cannot place) is not duplicated
    const fresh = materialize(copyTopics(sheet, [t.id], isFreeFrame(t) ? drawn : undefined), undefined, became);
    copies.set(t.id, fresh.topics[0]?.id ?? '');
    const held = isFreeFrame(t) ? foldedOf(t) : null;
    if (held && fresh.topics[0]) folded.push({ copy: fresh.topics[0], held });
    if (at.list === 'detached') {
      // A floating topic's copy goes a little below it (Flutter's offset;
      // Xmind puts it just under the original's branch).
      // Below where it is seen ([drawn]: a page may draw its tree lower), or the copy could land right on top of it.
      const p = drawn?.(t) ?? (t.position as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
      for (const c of fresh.topics) c.position = { x: p.x, y: p.y + down };
    }
    // A copy goes next to its original, on its side of a floating Node (src/sides.ts).
    else if (t[SIDE_KEY] !== undefined) for (const c of fresh.topics) c[SIDE_KEY] = t[SIDE_KEY];
    keepSpans(at.parent);
    if (at.list === 'summary') {
      // A copy of a summary's Node is a plain one, after the last Node it is about.
      const about = spansOf(at.parent).find((s) => s.topic === t)?.ids ?? [], kids = (at.parent.children!.attached ??= []);
      kids.splice(kids.findIndex((x) => x.id === about[about.length - 1]) + 1 || kids.length, 0, ...fresh.topics);
    } else {
      siblingsOf(at).splice(at.index + 1, 0, ...fresh.topics);
      joinSpans(at.parent, t.id, fresh.topics.map((x) => x.id)); // in the frame its original is in
    }
    addRelationships(sheet, fresh.relationships);
    out.push(...fresh.topics.map((x) => x.id));
  }
  for (const f of folded) setFolded(f.copy, f.held.flatMap((x) => copies.get(x) || []));
  addRelationships(sheet, linesCopied(between, became));
  return out;
}

// ------------------------------------------------------------ plain text

/**
 * The text of a copy made in Forma, for pasting it another way (the paste options): a note's whole text, a
 * branch as an indented outline; several topics are told apart by a gap of two blank lines.
 */
export function clipSourceText(clip: Clip): string {
  return clipWords(clip).topics
    .map((t) => (clipNote(clip, t) || (madeFromNote(t) && attached(t).length === 0) ? noteText(t) : clipToText({ topics: [t], relationships: [] })))
    .join('\n\n\n');
}

/**
 * What the paste options paste when switched to [mode]: the Forma copy [own] itself for "copy", otherwise
 * [text] the way [mode] says. Null when that gives nothing (an empty text), so the paste stays as it is.
 */
export function repasteClip(mode: PasteMode, text: string, own: Clip | null): Clip | null {
  const clip = mode === 'copy' ? own : textToClipAs(text, mode);
  return clip && clip.topics.length > 0 ? clip : null;
}

/**
 * Clipboard text for other apps: a note as its whole text (Markdown), other topics one line each, children indented
 * with a tab. Several notes are told apart by a gap of two blank lines (as "Paste as separate notes" reads them).
 */
export function clipToText(clip: Clip): string {
  const parts: string[] = [];
  let lines: string[] = [];
  const write = (t: RawTopic, depth: number): void => {
    lines.push('\t'.repeat(depth) + titleForNote(t).replace(/\n/g, ' '));
    for (const c of attached(t)) write(c, depth + 1);
  };
  const endLines = (): void => { if (lines.length) parts.push(lines.join('\n').trimEnd()); lines = []; };
  for (const t of clip.topics) {
    if (clipNote(clip, t)) { endLines(); parts.push(noteText(t).trimEnd()); } else write(t, 0);
  }
  endLines();
  return parts.join('\n\n\n');
}

/** Is [line] only one picture embed (a line of a note that shows a picture)? */
function pictureOnlyLine(line: string): boolean {
  const e = parseEmbedLine(line);
  return !!e && fileKind(e.target) === 'image';
}

/** [line] without its picture embeds (![[pic.png|300x90]]): the words only, spaces closed up. Null when it holds none. */
function withoutPictures(line: string): string | null {
  const pieces = titlePieces(line);
  if (!pieces) return null;
  let out = '';
  let seam = false; // a picture was just taken out
  for (const p of pieces) {
    if (!('text' in p)) { seam = true; continue; }
    // Where a picture was, the words each side keep one space between them (and are not glued when they had none).
    if (seam && out !== '' && !out.endsWith(' ') && !p.text.startsWith(' ')) out += ' ';
    else if (seam && out.endsWith(' ') && p.text.startsWith(' ')) out = out.slice(0, -1);
    out += p.text;
    seam = false;
  }
  return out.trim();
}

/**
 * Clipboard text for other apps when the copy holds pictures: the same as [clipToText] with the picture embeds left
 * out (another app cannot show them, and would paste the raw ![[...]]), a line that was only a picture leaving no
 * empty line. The pictures themselves travel as HTML (attach/richcopy.ts). When nothing is left (a copy of pictures
 * only) it is [clipToText], so the clipboard is never given an empty text.
 */
export function clipToPlain(clip: Clip): string {
  const parts: string[] = [];
  let lines: string[] = [];
  const write = (t: RawTopic, depth: number): void => {
    const written = t.title ?? '';
    const title = written.replace(/\n/g, ' ');
    const words = withoutPictures(title);
    // A table Node has no pictures to take out here, and keeps its rows.
    if (words === null) lines.push('\t'.repeat(depth) + shareTitle(written));
    else if (words !== '') lines.push('\t'.repeat(depth) + shareInline(words));
    for (const c of attached(t)) write(c, depth + 1);
  };
  const endLines = (): void => { if (lines.length) parts.push(lines.join('\n').trimEnd()); lines = []; };
  for (const t of clip.topics) {
    // (A Node made from a note, with nothing under it, is the note's lines: they stay lines.)
    if (clipNote(clip, t) || (madeFromNote(t) && attached(t).length === 0)) {
      endLines();
      // A note shows a picture only on a line of its own (note/html.ts): that line goes, words around an embed stay as typed.
      let fenced = false;
      const kept = noteText(t).trimEnd().split('\n').filter((line) => {
        if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
        return fenced || !pictureOnlyLine(line); // (a picture line inside a code block is code)
      });
      parts.push(shareText(kept.join('\n')));
    } else write(t, 0);
  }
  endLines();
  const text = parts.join('\n\n\n');
  return text.trim() === '' ? clipToText(clip) : text;
}

/** Clipboard HTML for other apps when the copy is notes (formatted: lists, tables, bold); null for branches (text only). */
export function clipHtml(clip: Clip): string | null {
  if (clip.topics.length === 0 || !clip.topics.every((t) => clipNote(clip, t))) return null;
  const blocks = clip.topics.flatMap((t, i) => [
    ...(i > 0 ? [{ type: 'blank' as const }, { type: 'blank' as const }] : []),
    ...readMarkdown(noteText(t)).blocks,
  ]);
  return withOwnText(blocksToInner(blocks), clipToText(clip));
}

/**
 * Plain text pasted from another app onto a topic: headings, lists and
 * indents nest (src/note/parse.ts); text with no structure is one topic with a note.
 */
export function textToClip(text: string): Clip {
  return { topics: textToTree(text), relationships: [] };
}

/**
 * Splits pasted text into blocks at a gap of two or more blank lines (a line
 * with only spaces counts as blank). One blank line stays inside its block.
 * Each block loses its leading and trailing blank lines.
 */
export function splitBlocks(text: string): string[] {
  return text.replace(/\r\n?/g, '\n')
    .split(/\n(?:[ \t\u00a0]*\n){2,}/)
    .map((b) => b.replace(/^(?:[ \t\u00a0]*\n)+/, '').replace(/(?:\n[ \t\u00a0]*)+$/, ''))
    .filter((b) => b.trim() !== '');
}

/**
 * Plain text pasted on empty space: one floating note, the text kept as it is
 * (markers on the first line, indents and blank lines too). With [split] one
 * note per block (see splitBlocks).
 */
export function textToNoteClip(text: string, split = false): Clip {
  const blocks = split ? splitBlocks(text) : text.trim() === '' ? [] : [text];
  return { topics: blocks.map((b) => textToNote(b)), relationships: [] };
}

/** The ways text from another app can be pasted on empty space (the chip after a paste switches between them). */
export type TextPasteMode = 'note' | 'separate' | 'map' | 'plain';

/** The ways [TextPasteMode] lists, plus "copy": a copy made inside Forma, pasted as it was. */
export type PasteMode = TextPasteMode | 'copy';

export const PASTE_MODES: { mode: TextPasteMode; label: string }[] = [
  { mode: 'note', label: 'Paste as one note' },
  { mode: 'separate', label: 'Paste as separate notes' },
  { mode: 'map', label: 'Paste as mind map' },
  { mode: 'plain', label: 'Paste as plain text' },
];

/** Is [v] a way to paste text (the only kind that can be the default paste)? */
export function isPasteMode(v: unknown): v is TextPasteMode {
  return v === 'note' || v === 'separate' || v === 'map' || v === 'plain';
}

/**
 * One note with the text exactly as copied: its first line keeps any list marker or #.
 * (A note now always keeps the text as it is, so this is the same as Paste as one note.)
 */
export function textToPlainClip(text: string): Clip {
  return textToNoteClip(text);
}

/** Text from another app, pasted on empty space the way [mode] says. */
export function textToClipAs(text: string, mode: TextPasteMode): Clip {
  // Mermaid code becomes a note box that shows its diagram (each piece of its own, pasted as separate notes); "as plain
  // text" and "as mind map" take the code alone, also out of the ```mermaid block a web page's code box was read as.
  const shown = (block: string): string => asDiagramBlock(block) ?? block;
  if (mode === 'note') return textToNoteClip(shown(text));
  if (mode === 'separate') return { topics: splitBlocks(text).map((b) => textToNote(shown(b))), relationships: [] };
  text = wholeDiagram(text) ?? text;
  if (mode === 'map') return { topics: withRoot(textToTree(text)), relationships: [] };
  if (mode === 'plain') return textToPlainClip(text);
  return textToNoteClip(text);
}

/**
 * Stacks floating notes [ids] top to bottom, [gap] apart, keeping the first
 * one's top-left corner and the order. [size] gives each note's drawn size
 * (positions are centres, of the anchor size for a note: layout.ts cornerOf).
 */
export function stackFloating(
  sheet: RawSheet, ids: string[], size: (id: string) => { w: number; h: number; anchor?: { w: number; h: number } }, gap = 24,
): void {
  let left = 0, y = 0;
  ids.forEach((id, i) => {
    const t = findTopic(sheet.rootTopic, id);
    const p = t?.position as { x: number; y: number } | undefined;
    if (!t || !p) return;
    const b = size(id);
    if (i === 0) ({ x: left, y } = cornerOf(b, p));
    t.position = centreFor(b, { x: left, y });
    y += b.h + gap;
  });
}

/**
 * The clipboard for topics: plain text on the system clipboard (so other
 * apps can paste it) plus the full copy kept in memory (like Xmind's
 * cachedItems), used while the system clipboard still holds our text.
 */
export class TopicClipboard {
  private clip: Clip | null = null;
  private text: string | null = null;
  /** The text as written ([clipToText]) when it differs from [text]: a copy with pictures read back from its own HTML. */
  private raw: string | null = null;

  /**
   * Remember [clip]; returns the text to put on the system clipboard: the words only when the copy holds pictures (they
   * travel as HTML), or with [keepPictures] (one picture beside its PNG) the lines as written.
   */
  put(clip: Clip, keepPictures = false): string {
    this.clip = clip;
    const words = clipWords(clip);
    this.raw = clipToText(words);
    this.text = keepPictures ? this.raw : clipToPlain(words);
    return this.text;
  }

  /** Is [text] what a copy in this app put on the system clipboard (so it pastes as topics, not as other apps' text)? */
  isOwn(text: string | null): boolean {
    return !!this.clip && (text == null || text.trim() === '' || text === this.text || text === this.raw);
  }

  /**
   * What to paste for the system clipboard's [text]. Text from other apps
   * becomes a tree, or with [asNote] (a paste on empty space) one note, or
   * with [split] one note per block.
   */
  get(text: string | null, asNote = false, split = false): Clip | null {
    if (text == null || text.trim() === '') return this.clip;
    if (this.clip && (text === this.text || text === this.raw)) return this.clip;
    return asNote ? textToNoteClip(text, split) : textToClip(text);
  }
}

// ------------------------------------------------------------ note <-> map (src/note/convert.ts)

export {
  SPLIT_MAP_OFFSET, canTurnIntoMap, canTurnIntoNote, canTurnIntoTopic, noteHasStructure, pasteIntoNote,
  turnIntoMap, turnIntoNote, turnIntoTopic,
} from './note';

/** [picked], with each summary of them after the last Node it is about, when all of those are picked. */
function withSummaries(root: RawTopic, picked: RawTopic[]): RawTopic[] {
  let out = picked;
  const have = new Set(picked.map((t) => t.id));
  for (const p of new Set(picked.flatMap((t) => parentOf(root, t.id)?.parent ?? []))) {
    // (The one about more Nodes first: each goes right after its last, so the one about fewer ends up closer.)
    for (const s of spansOf(p).sort((a, b) => b.ids.length - a.ids.length)) {
      if (!s.topic || !s.ids.every((id) => have.has(id))) continue;
      out = out.filter((t) => t !== s.topic);
      out.splice(out.findIndex((t) => t.id === s.ids[s.ids.length - 1]) + 1, 0, s.topic);
    }
  }
  return out;
}

/** The Node of each summary under [t] (changed in place) becomes a child after the last Node it is about, to be written as a line. */
function summariesAsLines(t: RawTopic): void {
  const kids = inReading(t);
  if (kids !== attached(t)) t.children = { ...t.children, attached: [...kids] };
  kids.forEach(summariesAsLines);
}

/**
 * "Copy as outline": the selected branches as numbered text for OneNote or a Markdown note. A summary is a line of its
 * own, so no words are lost; the names of Boundaries are not written.
 */
export function outlineText(sheet: RawSheet, ids: string[]): string {
  const root = sheet.rootTopic;
  const picked = withSummaries(root, topLevelSelection(root, ids));
  const topics = clipWords({ topics: picked, relationships: [] }).topics.map((t) => {
    const copy = clone(t);
    summariesAsLines(copy);
    wordsOnly(copy, isNoteAt(root, t.id) || (madeFromNote(t) && attached(t).length === 0));
    return copy;
  });
  return stripCropMarks(treeToOutline(topics));
}

/** [t] and its children with titles and notes as words (note/share.ts); a note box's text is read as one piece. */
function wordsOnly(t: RawTopic, noteBox: boolean): void {
  if (noteBox) {
    const [first, ...rest] = shareText(noteText(t)).split('\n');
    t.title = first;
    setNote(t, rest.join('\n'));
    return;
  }
  t.title = shareTitle(t.title ?? '');
  const note = noteOf(t);
  if (note !== '') setNote(t, shareText(note));
  for (const c of attached(t)) wordsOnly(c, false);
}
