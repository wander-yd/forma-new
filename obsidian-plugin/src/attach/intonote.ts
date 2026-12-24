// A picture into a note box and out of it (docs/design/free-attachments.md, F2). Plain functions on the file's topics:
// the drag, the menus and the drawing are elsewhere (space/objects/notes.ts, view.ts, note/editor.ts).
//
// A picture in a note is one line, ![[pic.png|300x200]]; a free picture is a floating Node whose title is that same line
// (attach/free.ts). So going in is moving a line, with its size, from a Node's title into a note's text, and coming out
// is the way back.

import { type RawTopic, detachedOf, findTopic } from '../xmind';
import { wordsHere } from '../dockey';
import { deleteTopics } from '../edit';
import { NOTE_FLAG, isNoteBox, noteText, setNoteText } from '../note/model';
import type { Embed } from '../note/syntax/embed';
import { FILE_KEY, cropOf, freeFile, isCropped, pictureLine } from './free';

/** Where a block of a note starts: its first source line, its top and the height of its first line (px below the text's top). */
export interface Span { line: number; y: number; h: number }

/**
 * Where a picture let go at [y] (px below the text's top) goes in a note: the gap between two blocks nearest to it,
 * as the source line the picture takes (the line number it will have) and the gap's height. The gaps are the top of
 * every block, and the bottom of the text ([height], [lineCount] lines): a table or a code block is never cut in two.
 * A note whose blocks are not known takes it at the end.
 */
export function gapAt(spans: readonly Span[], height: number, lineCount: number, y: number): { line: number; y: number } {
  let best = { line: lineCount, y: height };
  let dist = Math.abs(y - height);
  for (let i = spans.length - 1; i >= 0; i--) {
    const d = Math.abs(y - spans[i].y);
    if (d <= dist) { dist = d; best = { line: spans[i].line, y: spans[i].y }; }
  }
  return best;
}

/** [text] with [lines] put in as lines of their own, from source line [at] (past the end is the end). */
export function insertLines(text: string, lines: string[], at: number): string {
  const all = text === '' ? [] : text.split('\n');
  all.splice(Math.max(0, Math.min(at, all.length)), 0, ...lines);
  return all.join('\n');
}

/** [text] without its source line [at]. */
export function takeLineOut(text: string, at: number): string {
  const all = text.split('\n');
  all.splice(at, 1);
  return all.join('\n');
}

/**
 * The picture a note's text is, when it is only that: one line from its first character, one picture, nothing before or
 * after but blank space. Null for any other text. (Such a note, taken out of its box, leaves the picture where it was.)
 */
export function onlyPicture(text: string): Embed | null {
  const t = text.replace(/\s+$/, '');
  if (t === '' || t.includes('\n') || t !== t.trimStart()) return null;
  return pictureLine(t);
}

/**
 * Can free picture or file [t] go into a note: it is one (attach/free.ts), and shows all of itself. A cropped picture
 * cannot: a note's line has a size and no crop, so it would show the whole picture squeezed into the cropped shape.
 */
export function goesInNote(t: RawTopic | null | undefined, floating: boolean): boolean {
  return !!t && floating && freeFile(t, true) !== null && !isCropped(cropOf(t));
}

/**
 * Lets go of the free pictures [ids] on note box [noteId], as the lines from source line [at] of its text, in the order
 * of [ids], each with its size. The picture Nodes are gone. Returns the note's id, or null (and nothing changes) when
 * [noteId] is no note box or one of [ids] is no free picture. [written]: a line as it is to be written in that note.
 */
export function dropPictures(root: RawTopic, noteId: string, ids: string[], at: number, written: (line: string) => string = (l) => l): string | null {
  const note = findTopic(root, noteId);
  if (!note || !isNoteBox(note, detachedOf(root).includes(note)) || ids.length === 0 || !wordsHere(note)) return null;
  const lines: string[] = [];
  for (const id of ids) {
    const t = findTopic(root, id);
    if (!t || !detachedOf(root).includes(t) || !goesInNote(t, true)) return null;
    lines.push(written(t.title ?? ''));
  }
  setNoteText(note, insertLines(noteText(note), lines, at));
  deleteTopics(root, ids);
  return noteId;
}

/** What a note box may carry and still be only a picture: anything else (a task's status, a board, a Sprint pin, what it was made from) would stay behind on a free picture, which is no task. */
const PLAIN_KEYS = new Set(['id', 'title', 'position', 'notes', NOTE_FLAG, 'customWidth', 'style', 'class', 'structureClass']);

/** Can note box [t] be taken out of its box: it is only one picture, and nothing else is on it? */
export function canTakeOut(t: RawTopic): boolean {
  return canTakeOutAs(t, noteText(t));
}

/** The same, with [text] as the box's text: what is typed in it now. */
export function canTakeOutAs(t: RawTopic, text: string): boolean {
  return isNoteBox(t, true) && onlyPicture(text) !== null && isPlain(t);
}

/** Is there nothing on note box [t] but its words and its place? Else (a tag, a status, a board) it must not go. */
export function isPlain(t: RawTopic): boolean {
  return Object.keys(t).every((k) => PLAIN_KEYS.has(k));
}

/**
 * Note box [t], when it is only one picture ([canTakeOut]), becomes a free picture in the same Node (same id): its
 * position is [corner], where the picture is drawn now. False, and nothing changes, for any other note.
 */
export function noteToFree(t: RawTopic, corner: { x: number; y: number }): boolean {
  if (!canTakeOut(t)) return false;
  t.title = noteText(t).replace(/\s+$/, '');
  delete t.notes;
  delete t[NOTE_FLAG];
  delete t.customWidth;
  t[FILE_KEY] = {};
  t.position = { x: corner.x, y: corner.y };
  return true;
}

/**
 * Free picture or file [t] becomes a note box that holds only it, in the same Node; [centre] is its stored position.
 * False, and nothing changes, for a Node that cannot go into a note ([goesInNote]).
 */
export function freeToNote(t: RawTopic, centre: { x: number; y: number }, floating: boolean): boolean {
  if (!goesInNote(t, floating)) return false;
  delete t[FILE_KEY];
  setNoteText(t, t.title ?? '');
  t.position = { x: centre.x, y: centre.y };
  return true;
}
