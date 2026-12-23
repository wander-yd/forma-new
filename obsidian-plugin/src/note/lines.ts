// The lines of a file's note boxes that links point at (note/syntax/lineid.ts): which line of which note an id is,
// and giving a line an id. Plain data only. Design 2026-12-15, docs/design/internal-links.md "Second step".

import type { RawTopic } from '../xmind';
import { Block, readMarkdown, writeMarkdown } from './markdown';
import { isNoteBox, noteText } from './model';
import { srcOf } from './source';
import { newLineId } from './syntax/lineid';
import { linkText } from './wikilink';
import { runWords } from './words';

/** The note boxes of a file: floating topics at the top of the map (a note box has no place anywhere else). */
export function noteBoxes(root: RawTopic): RawTopic[] {
  return ((root.children?.detached ?? []) as RawTopic[]).filter((t) => isNoteBox(t, true));
}

/** The words a line has, none for a blank line or a picture or file. */
export function wordsOf(b: Block): string {
  switch (b.type) {
    case 'paragraph': case 'heading': case 'item': return runWords(b.content).trim();
    case 'table': return b.rows.flat().map((cell) => runWords(cell).trim()).find((c) => c !== '') ?? '';
    case 'code': return b.text.split('\n').find((l) => l.trim() !== '')?.trim() ?? '';
    default: return '';
  }
}

/** Can a link point at block [b]? A paragraph, heading, list item or attachment line (not a blank line, a table or a code block). */
export const linkable = (b: Block): boolean => b.type === 'paragraph' || b.type === 'heading' || b.type === 'item' || b.type === 'embed';

/** The topic that came from the line with id [lid] when a note was turned into a map or a board (note/source.ts), null when none. */
export function nodeOfLine(root: RawTopic, lid: string): RawTopic | null {
  let found: RawTopic | null = null;
  const visit = (t: RawTopic): void => {
    if (found) return;
    if (srcOf(t)?.lid === lid) { found = t; return; }
    for (const list of Object.values(t.children ?? {})) for (const k of list as RawTopic[]) visit(k);
  };
  visit(root);
  return found;
}

/** Where line id [lid] is: the note box and the block (from 0) of its text, or null. */
export function findLine(root: RawTopic, lid: string): { id: string; index: number } | null {
  for (const t of noteBoxes(root)) {
    const text = noteText(t);
    if (!text.includes(` ^${lid}`)) continue;
    const index = readMarkdown(text).blocks.findIndex((b) => b.lid === lid);
    if (index >= 0) return { id: t.id, index };
  }
  return null;
}

/** Every line id of the file's note boxes (but those of note box [except], when given). */
export function allLineIds(root: RawTopic, except?: string): Set<string> {
  const out = new Set<string>();
  for (const t of noteBoxes(root)) {
    if (t.id === except) continue;
    const text = noteText(t);
    if (!text.includes(' ^')) continue;
    for (const b of readMarkdown(text).blocks) if (b.lid) out.add(b.lid);
  }
  return out;
}

/** The words that name a line as a link's text: its words without symbols (at most 60 characters), 'Note' when it has none. */
export function lineLinkText(text: string, index: number): string {
  const b = readMarkdown(text).blocks[index];
  return linkText(b ? wordsOf(b) : '');
}

/**
 * Where the line with [words] (as lineLinkText gives them) is in [text] now: [index] when it still is there, else the
 * first linkable line with no id that has them; -1 when the note has no such line any more.
 */
export function locateLine(text: string, index: number, words: string): number {
  const blocks = readMarkdown(text).blocks;
  const has = (b: Block | undefined): boolean => !!b && linkable(b) && linkText(wordsOf(b)) === words;
  if (has(blocks[index]) && !blocks[index].lid) return index;
  return blocks.findIndex((b) => has(b) && !b.lid);
}

/**
 * Note [t]'s line [index] with an id: the id it has, or a new one (none of [taken], which gets it) written into the
 * note. Null when there is no such line or it cannot have one. [make]: random text of a length.
 */
export function ensureLineId(t: RawTopic, index: number, taken: Set<string>, make: (length: number) => string): { lid: string; text: string | null } | null {
  const text = noteText(t);
  const doc = readMarkdown(text);
  const b = doc.blocks[index];
  if (!b || !linkable(b)) return null;
  if (b.lid) return { lid: b.lid, text: null };
  const lid = newLineId(taken, make);
  b.lid = lid;
  return { lid, text: writeMarkdown(doc) };
}
