// What a note is, and how its text is stored.
//
// A note is a floating topic drawn as a box of text (like OneNote's). Its
// text is kept exactly as typed or pasted: the first line is the topic's
// title, everything after the first line break is its Xmind plain note
// (notes.plain.content). Nothing is tidied on the way in: list markers, #,
// indents and blank lines all stay, so noteText gives back the very text.

import { RawTopic, TopicIndex, attached } from '../xmind';
import { docOf } from '../dockey';
import { newId, parentOf } from '../edit';
import { readMarkdown } from './markdown';
import { SRC_KEY } from './source';

/** The marker Forma puts on a topic that is a note (a floating box of text, like OneNote's). */
export const NOTE_FLAG = 'formaNote';

/** A topic's plain-text note (Xmind: notes.plain.content). */
export function noteOf(t: RawTopic): string {
  const n = t.notes as { plain?: { content?: unknown } } | undefined;
  const c = n?.plain?.content;
  return typeof c === 'string' ? c : '';
}

/** Sets (or, for empty text, removes) a topic's plain note, the way Xmind stores it. Trailing blank space goes. */
export function setNote(t: RawTopic, text: string): void {
  const s = text.replace(/\s+$/, '');
  if (s.trim() === '') {
    delete t.notes;
    return;
  }
  // Xmind keeps a rich copy in realHTML; it would be stale now, so drop it
  // and let Xmind show the plain text.
  t.notes = { plain: { content: s } };
}

/**
 * THE rule for "is it a note" (every other check goes through this one): a
 * floating topic with no child topics, marked as a note (paste on empty
 * space, Back to note) or, from older files, carrying a note. A topic made
 * from a note's lines (it has a formaSrc) is a map topic, never a note box,
 * even with a note of its own; nor is one marked as not a note (false: Turn
 * into one node; in files of 0.5.4 to 0.5.13 such a Node has a note too),
 * nor one that shows an .md as Nodes or as a board.
 */
export function isNoteBox(t: RawTopic, floating: boolean): boolean {
  return floating && attached(t).length === 0 && (docOf(t)?.view ?? 'note') === 'note'
    && (t[NOTE_FLAG] === true || (t[NOTE_FLAG] !== false && noteOf(t) !== '' && t[SRC_KEY] === undefined));
}

/** isNoteBox for the topic [id] of a sheet whose root is [root]. */
export function isNoteAt(root: RawTopic, id: string, index?: TopicIndex): boolean {
  if (id === root.id) return false;
  if (index) {
    const where = index.parents.get(id), t = index.topics.get(id);
    return !!where && !!t && isNoteBox(t, where.list === 'detached' && where.parent === root);
  }
  const at = parentOf(root, id);
  if (!at) return false;
  const t = (at.parent.children![at.list] as RawTopic[])[at.index];
  return isNoteBox(t, at.list === 'detached' && at.parent === root);
}

/**
 * Can Node [id] have its note typed in, or be given one (Add note)? Not a note box (its text is its own), a Node that
 * shows an .md (the words live there) or one that is not in this file. A Node with no note yet is refused too where a
 * note would redraw it as something else: a floating Node with nothing under it would become a note box, and one drawn
 * as the note it was made from would lose that look.
 */
export function takesNodeNote(root: RawTopic, id: string): boolean {
  const at = parentOf(root, id);
  const t = id === root.id ? root : at ? (at.parent.children![at.list] as RawTopic[])[at.index] : null;
  if (!t || docOf(t) !== null) return false;
  const floating = !!at && at.list === 'detached' && at.parent === root;
  if (isNoteBox(t, floating)) return false;
  if (noteOf(t).trim() !== '') return true;
  return !drawnAsNote(t) && !isNoteBox({ ...t, notes: { plain: { content: 'x' } } }, floating);
}

/** Is [t] a Node made from a note (Turn into one node), all of the note's lines in its title? */
export const madeFromNote = (t: RawTopic): boolean => t[NOTE_FLAG] === false && noteOf(t) === '';

/**
 * Is [t] a Node that is drawn as the note box it was made from (Turn into one node) was: one with all of that text in
 * its title, holding a heading, a list or to-do, a code block, an indented line or a line's link id? Words and pictures
 * alone draw the same either way, and stay with the other titles. (A title with a table is drawn as a note already.)
 */
export function drawnAsNote(t: RawTopic): boolean {
  if (!madeFromNote(t)) return false;
  const text = t.title ?? '';
  let known = blockText.get(text);
  if (known === undefined) {
    known = readMarkdown(text).blocks.some((b) => b.lid !== undefined || b.type === 'heading' || b.type === 'item' || b.type === 'code'
      || ((b.type === 'paragraph' || b.type === 'embed') && b.depth > 0));
    if (blockText.size >= 500) blockText.clear();
    blockText.set(text, known);
  }
  return known;
}

/** What [drawnAsNote] found in a text, kept by text (the layout asks on every redraw). */
const blockText = new Map<string, boolean>();

/** All of a note's text: the title, then its note below. */
export function noteText(t: RawTopic): string {
  const n = noteOf(t);
  return (t.title ?? '') + (n === '' ? '' : `\n${n}`);
}

/** Sets a note's text: the first line is the title, the rest the note, kept as it is. Marks it as a note. */
export function setNoteText(t: RawTopic, text: string): void {
  const s = text.replace(/\r\n?/g, '\n');
  const i = s.indexOf('\n');
  t.title = i < 0 ? s : s.slice(0, i);
  setNote(t, i < 0 ? '' : s.slice(i + 1));
  t[NOTE_FLAG] = true;
}

/**
 * One note holding [text] exactly as given, but for blank lines at its very
 * start and end and trailing spaces on the first line. Markers and # on the
 * first line stay, and so does a blank line right below it.
 */
export function textToNote(text: string): RawTopic {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  const t: RawTopic = { id: newId(), title: '' };
  setNoteText(t, lines.join('\n').replace(/^([^\n]*?)[ \t]+(?=\n|$)/, '$1'));
  return t;
}
