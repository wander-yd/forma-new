// Note <-> map: "Turn into mind map", "Turn each paragraph into a node",
// "Back to note", and pasting into a selected note.

import { RawSheet, RawTopic, attached, findTopic, inSummary } from '../xmind';
import { isFreeFrame } from '../framekey';
import { docOf, holdsDoc, wordsHere } from '../dockey';
import { parentOf, siblingsOf } from '../edit';
import { NOTE_FLAG, isNoteAt, isNoteBox, madeFromNote, noteOf, noteText, setNote, setNoteText } from './model';
import { boardRoot, hasStructure, textToMap, textToTree, withRoot } from './parse';
import { NUMBERS_KEY, SRC_KEY, srcOf } from './source';
import { branchLines } from './write';
import { readMarkdown } from './markdown';
import { KEEP_KEY, foldKept, keptOf, settleFolded, unfoldKept, wholeTitles } from './keep';
import { readBoxes } from './checkbox';
import { NO_CROP, setPictureCrop, settleCrop, titleForNote } from '../attach/free';
import { markNumbered } from './numbers';
import { closeBoard, displayOf, setDisplay } from '../board/display';
import { setGantt } from '../ganttkey';
import { canBeBoard, isReference, progressOf, setReference, settleTasks, today } from '../board/model';
import { clone } from '../core/ids';
import { dropLines, endsAlong } from '../connectors';
import { dropSpans, foldSpans, joinSpans, keepSpans } from '../spans';

/** How far apart the maps from one note go, when it has several top-level parts. */
export const SPLIT_MAP_OFFSET = 160;

/** A topic whose text can become a map: it has more than a title, and no children yet. Not part of a summary (its Node stands alone in its bracket). */
export function canTurnIntoMap(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  return !!t && t !== root && noteOf(t) !== '' && attached(t).length === 0 && !inSummary(root, id);
}

/** Does the note's text have a list, heading or indent for "Turn into mind map" to build a tree from? */
export function noteHasStructure(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  return !!t && hasStructure(noteText(t));
}

/** The top-level parts that the note [t] was turned into (t among them), in their order in the note. */
function partsOf(root: RawTopic, t: RawTopic): RawTopic[] {
  const from = srcOf(t)?.from;
  const at = parentOf(root, t.id);
  if (!from || !at) return [t];
  const seen = new Set<number>();
  return siblingsOf(at)
    .filter((x) => srcOf(x)?.from === from)
    .sort((a, b) => srcOf(a)!.part! - srcOf(b)!.part!)
    .filter((x) => !seen.has(srcOf(x)!.part!) && !!seen.add(srcOf(x)!.part!));
}

/**
 * A branch that can fold back into one note: a topic (not the root) with children, a part of a note
 * turned into a map, or a floating topic of its own (a note turned into one node, or any plain one). Not part of a summary.
 */
export function canTurnIntoNote(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  if (!t || t === root || inSummary(root, id) || isFreeFrame(t)) return false; // (selected with others, a frame is no part of the note)
  if (attached(t).length > 0 || partsOf(root, t).length > 1 || srcOf(t)?.from !== undefined) return true;
  const at = parentOf(root, id);
  return !!at && at.list === 'detached' && at.parent === root && !isNoteBox(t, true);
}

/**
 * "Turn into mind map": the topic's text is read as an outline (parse.ts)
 * and becomes a tree in the same place. The topic keeps its id, position
 * and style, so lines to it stay. When the text has several top-level
 * parts, the others go right after it (floating ones below it). Every
 * topic remembers its line, and every part which note it came from, so
 * "Back to note" gives the same text back. Text with no list, heading or
 * indent stays as it is (nothing to build); [perParagraph] makes one topic
 * per line of it instead. Returns the ids of the top-level topics.
 */
export function turnIntoMap(sheet: RawSheet, id: string, perParagraph = false): string[] {
  const root = sheet.rootTopic;
  const at = parentOf(root, id);
  const t = findTopic(root, id);
  if (!at || !t || !canTurnIntoMap(root, id)) return [];
  const text = noteText(t);
  if (!perParagraph && !hasStructure(text)) return [];
  const whole = wholeTitles(t);
  const parts = withRoot(perParagraph ? textToMap(text, whole) : textToTree(text, true, false, whole));
  if (parts.length === 0) return [];
  return unfold(sheet, at, t, parts);
}

/** How far apart the floating Nodes go that a note was split into: a line or two each. */
const SPLIT_LINE_OFFSET = 64;

/** The lines of [t] as separate topics: a heading keeps the lines under it, no line goes under another. */
const lineParts = (t: RawTopic): RawTopic[] => textToTree(noteText(t), true, true);

/**
 * A Node or note box holding several things to do, a line each (a batch typed into one capture): they can be split
 * apart. Its title may hold the lines, or its note. Not one with Nodes under it, part of a summary, or made into one
 * Node on purpose (Turn into one node: Back to note first).
 */
export function canSplitLines(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  if (!t || t === root || attached(t).length > 0 || inSummary(root, id) || isFreeFrame(t) || madeFromNote(t) || !/\n\s*\S/.test(noteText(t).trim())) return false;
  const parts = lineParts(t);
  return parts.length > 1 || parts.some((p) => attached(p).length > 0);
}

/**
 * "Split into Nodes": each line becomes a Node of its own, side by side (a heading over lines stays their parent). The
 * topic keeps its id and marks as the first of them; the others come right after it. "Back to note" on all of them
 * gives the text back. Returns the ids of the top-level ones.
 */
export function splitLines(sheet: RawSheet, id: string): string[] {
  const root = sheet.rootTopic;
  const at = parentOf(root, id);
  const t = findTopic(root, id);
  if (!at || !t || !canSplitLines(root, id)) return [];
  const reference = isReference(t);
  const made = unfold(sheet, at, t, lineParts(t), SPLIT_LINE_OFFSET);
  // Reference material stays so, every line of it: none becomes a task.
  if (reference) for (const x of made) setReference(findTopic(root, x)!, true);
  return made;
}

/** A note that Turn into Kanban can work on: a Note Box with text. */
export function canTurnIntoBoard(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  // Reference material is no board (canBeBoard): such a note stays a note.
  return !!t && isNoteAt(root, id) && attached(t).length === 0 && noteText(t).trim() !== '' && canBeBoard(root, t);
}

/**
 * "Turn into Kanban" on a Note Box (docs/design/kanban-notebox-roundtrip.md, 6b): the text is read as Turn into
 * mind map reads it, but always into one tree, so the note is one board: its one top-level part is the board, or
 * several parts go under a title that is no line of the note (Back to note leaves it out). The note keeps its id;
 * what Back to note kept comes back (keep.ts), and the board opens, with Lanes Auto unless it was set before.
 * Returns the board's id.
 */
export function turnIntoBoard(sheet: RawSheet, id: string): string[] {
  if (!canTurnIntoBoard(sheet.rootTopic, id)) return [];
  const made = turnIntoCard(sheet, id);
  if (made.length) setDisplay(findTopic(sheet.rootTopic, id)!, { open: true });
  return made;
}

/**
 * The one tree a note's text makes for a board or a card (6b title rule): null for a note with no text. A note whose
 * board was set to Split by line (6c) is read by line: every line below a heading is a card of its own.
 */
export function cardTree(t: RawTopic): RawTopic | null {
  const split = displayOf(t).split;
  // (Split by line is a card for every line, a title's other lines too.)
  return boardRoot(textToTree(noteText(t), true, split, split ? [] : wholeTitles(t)), split);
}

/** A floating board that came from a note (a Note Box turned into Kanban): the one kind Split by line is for. */
export function canSplitBoard(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  const at = t ? parentOf(root, id) : null;
  return !!t && !!at && at.list === 'detached' && at.parent === root && srcOf(t)?.from === id && displayOf(t).open && !holdsDoc(t) && canTurnIntoNote(root, id);
}

/**
 * Split by line on a board that came from a note, on or off (Kanban 6c): the board folds back into its note, keeping
 * what it knew about each line, and is read again by line (or as nested cards again) and opened. The text is never
 * changed. The caller makes it one undo step. Returns the board's id, or nothing when it cannot be done.
 */
export function splitBoard(sheet: RawSheet, id: string, on: boolean): string[] {
  const root = sheet.rootTopic;
  if (!canSplitBoard(root, id) || displayOf(findTopic(root, id)!).split === on) return [];
  const before = clone(findTopic(root, id)!) as RawTopic;
  const saved = JSON.stringify(sheet);
  if (!turnIntoNote(sheet, id).length) return [];
  const t = findTopic(root, id)!;
  setDisplay(t, { split: on });
  const made = turnIntoBoard(sheet, id);
  if (!made.length) {
    // It cannot be read as a board again: leave the file as it was, never a board folded away for good.
    Object.assign(sheet, JSON.parse(saved));
    return [];
  }
  // A card whose subtasks became cards of their own (or the other way round) settles as an edit of the map would:
  // it keeps the status it showed. The text has the last word for the lines that have a box.
  settleTasks(before, t, today());
  readBoxes([t]);
  return made;
}

/**
 * A Note Box dropped into a board cell (drag-in, owner's answer 2026-12-14) becomes one card: its text read into one
 * tree as Turn into Kanban reads it, but no board opens. Same id; what Back to note kept comes back. Returns its id.
 */
export function turnIntoCard(sheet: RawSheet, id: string): string[] {
  const root = sheet.rootTopic;
  const at = parentOf(root, id);
  const t = findTopic(root, id);
  if (!at || !t || !isNoteAt(root, id)) return [];
  const one = cardTree(t);
  if (!one) return [];
  return unfold(sheet, at, t, [one]).slice(0, 1);
}

/** The note [t] (at [at]) takes the first of [parts] as itself; the others go after it. Returns their ids. */
function unfold(sheet: RawSheet, at: NonNullable<ReturnType<typeof parentOf>>, t: RawTopic, parts: RawTopic[], apart = SPLIT_MAP_OFFSET): string[] {
  const kept = t[KEEP_KEY] !== undefined ? keptOf(t) : null;
  parts.forEach((p, i) => {
    const s = srcOf(p);
    if (s) p[SRC_KEY] = { ...s, from: t.id, part: i };
  });
  const [first, ...rest] = parts;
  t.title = first.title;
  setNote(t, noteOf(first));
  t.children = { ...(t.children ?? {}), attached: attached(first) };
  if (first[SRC_KEY]) t[SRC_KEY] = first[SRC_KEY];
  else delete t[SRC_KEY];
  delete t.branch;
  delete t[NOTE_FLAG]; // a map now, not a note box
  if (at.list === 'detached') {
    const p = (t.position as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
    rest.forEach((r, i) => { r.position = { x: p.x, y: p.y + apart * (i + 1) }; });
  }
  keepSpans(at.parent);
  siblingsOf(at).splice(at.index + 1, 0, ...rest);
  // What the note kept for its lines (statuses, ids and the rest) goes back on them (keep.ts).
  const remembered = kept ? unfoldKept(sheet, t, kept, [t, ...rest]) : undefined;
  joinSpans(at.parent, t.id, rest.map((r) => r.id)); // the note was in a frame: all of it still is
  everyUnder([t, ...rest], settleCrop); // a picture Node given back its mark: the crop on its line is the one that counts
  // A line that already had a box ("- [x]") is Done or not by it, whatever the board remembered (Kanban 6c).
  readBoxes([t, ...rest], remembered);
  markNumbered([t, ...rest]);
  return [t.id, ...rest.map((r) => r.id)];
}

/** Does [to] for each of [topics] and every topic under them. */
function everyUnder(topics: RawTopic[], to: (t: RawTopic) => void): void {
  for (const t of topics) {
    to(t);
    for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) everyUnder(list as RawTopic[], to);
  }
}

function moveCropToTitle(t: RawTopic): void {
  const title = titleForNote(t);
  if (title === t.title) return;
  t.title = title;
  setPictureCrop(t, NO_CROP);
}

/** Canvas order: top to bottom, then left to right. Without a spot for every topic: their order in the note, then as given. */
function canvasOrder(ts: RawTopic[]): RawTopic[] {
  const at = (t: RawTopic): { x: number; y: number } | undefined => t.position as { x: number; y: number } | undefined;
  const placed = ts.every((t) => !!at(t));
  return ts.map((t, i) => ({ t, i })).sort((a, b) => (placed
    ? at(a.t)!.y - at(b.t)!.y || at(a.t)!.x - at(b.t)!.x
    : (srcOf(a.t)?.part ?? 0) - (srcOf(b.t)?.part ?? 0)) || a.i - b.i).map((x) => x.t);
}

/**
 * "Back to note": the selected topics [ids] fold back into one note, written in canvas order (top to
 * bottom, then left to right) in the top one (or the topic that was the note itself, if selected); a single id is just that topic. The ones not
 * selected stay as they are, even if they came from the same note. Each topic gives its text as typed
 * when it is unchanged (so the whole group, untouched, gives the original note exactly) and is written
 * from its current content with the same format rules when not (write.ts). Relationships to the
 * removed topics go to the note, until it is a map again. Returns the note's id; nothing when a Node among them shows an .md, whose words are that file's
 * (it is brought back into the map first).
 */
export function turnIntoNote(sheet: RawSheet, ids: string | string[]): string[] {
  const root = sheet.rootTopic;
  const want = new Set(typeof ids === 'string' ? [ids] : ids);
  // Not inside another selected topic (it folds in with that one), and able to go back.
  const picked = [...want].map((id) => findTopic(root, id)).filter((t): t is RawTopic => !!t && canTurnIntoNote(root, t.id));
  const parts = canvasOrder(picked.filter((t) => !picked.some((o) => o !== t && findTopic(o, t.id))));
  if (parts.length === 0 || parts.some((p) => docOf(p) || holdsDoc(p))) return [];
  const was = endsAlong([root]);
  // The topmost takes the note's place; if the topic that was the note itself is among them, it keeps its id.
  const keep = parts.find((p) => p.id === srcOf(p)?.from) ?? parts[0];
  // A cropped picture Node's line carries the crop in the note; what is kept of the Node then holds none of its own.
  everyUnder(parts, moveCropToTitle);
  const { text, at: lineOf } = branchLines(parts); // in canvas order, whichever topic hosts it
  // What text has no place for is kept on the note (keep.ts). A topic with nothing under it only changes its
  // shape: what it keeps from before stays as it is.
  const place = parentOf(root, keep.id);
  const noteBox = !!place && place.list === 'detached' && place.parent === root;
  // A board that becomes a note box shows its Progress on the note (Kanban 6b): read before its tasks fold away.
  const progress = noteBox && displayOf(keep).open && canBeBoard(root, keep) ? progressOf(keep) : null;
  const kept = parts.length === 1 && attached(keep).length === 0 ? null : foldKept(sheet, parts, keep, text, lineOf, noteBox);
  if (kept && progress) kept.progress = progress;
  setNoteText(keep, text);
  delete keep[SRC_KEY];
  dropSpans(keep, parts.length > 1); // round children that are gone now, or round one part of several (keep.ts has them)
  if (keep.children) {
    delete keep.children.attached;
    delete keep.children.summary;
    if (Object.keys(keep.children).length === 0) delete keep.children;
  }
  delete keep.branch;
  if (keep[NUMBERS_KEY] === true) delete keep[NUMBERS_KEY]; // the note's lines carry the numbers; "off" is remembered
  const gone = new Set(parts.filter((p) => p !== keep).map((p) => p.id));
  for (const p of parts) {
    if (p === keep) continue;
    const at = parentOf(root, p.id);
    if (at?.list === 'attached') foldSpans(at.parent, gone, keep);
    if (at) at.parent.children![at.list] = siblingsOf(at).filter((x) => !gone.has(x.id));
  }
  if (kept) settleFolded(keep, kept);
  // A board folded into a note box is no board any more: Turn into Kanban opens it again with its choices. A branch
  // that is no note box stays a board, so Turn into mind map gives the board back as before.
  if (noteBox && displayOf(keep).open) closeBoard(keep);
  setGantt(keep, { open: false }); // nor a Gantt, a note box or not: there is nothing left to list (its scale stays)
  dropLines(sheet, was, keep.id); // (the lines to what the note keeps are drawn to it as they are: connectors.ts placesOf)
  return [keep.id];
}

/** A note that "Turn into one node" can work on: a note box that did not come from a map. */
export function canTurnIntoTopic(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  return !!t && isNoteAt(root, id) && !srcOf(t);
}

/**
 * "Turn into one node": the note becomes an ordinary topic (a node of a map, not a text box) whose title is all of the
 * note's text, line breaks included, so everything is seen in the Node itself and no note icon shows (a note box dragged
 * onto a map is what keeps the first line as the title and the rest as the note). Nothing is cut or reworded, so "Back to
 * note" gives the very same text. It is marked as made from a note (formaNote: false; model.ts drawnAsNote). Returns
 * the topic's id.
 */
export function turnIntoTopic(sheet: RawSheet, id: string): string[] {
  const t = findTopic(sheet.rootTopic, id);
  if (!t || !canTurnIntoTopic(sheet.rootTopic, id)) return [];
  t.title = noteText(t);
  delete t.notes;
  t[NOTE_FLAG] = false;
  return [t.id];
}

/**
 * Pasting while a note is selected (OneNote): the text goes into that note, on a new line at its end,
 * not under it as child topics. Returns false if [id] is not a note.
 */
export function pasteIntoNote(sheet: RawSheet, id: string, text: string): boolean {
  if (!isNoteAt(sheet.rootTopic, id)) return false;
  const t = findTopic(sheet.rootTopic, id)!;
  if (!wordsHere(t)) return false;
  const add = text.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
  if (add === '') return false;
  const now = noteText(t);
  // After a table the new text starts a new block: right under it, a pipe in the text would split it into cells.
  const kept = now.replace(/\s+$/, '');
  const gap = readMarkdown(kept).blocks.slice(-1)[0]?.type === 'table' ? '\n\n' : '\n';
  setNoteText(t, now === '' ? add : `${kept}${gap}${add}`);
  return true;
}
