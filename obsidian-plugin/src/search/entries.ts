// What the search reads of a Forma file: every note box and node as one entry (its words, the words below its first
// line, the nodes above it). Touches no page and no Obsidian. Design 2026-12-15, docs/design/search.md.

import { RawTopic, attached, detachedOf } from '../xmind';
import { isNoteBox, noteOf, noteText } from '../note/model';
import { linkTitle } from '../note/linkcopy';
import { plainText, readMarkdown } from '../note/markdown';
import { plainTitle } from '../note/wikilink';
import { tagsOf } from '../tags';

/** One note box or node the search can take you to. */
export interface SearchEntry {
  id: string;
  kind: 'note' | 'node';
  /** What names it: a node's title as words to read, a note box's first line with words. */
  title: string;
  /** The nodes above it, "Trip › Day 1" (the same trail the link box shows). */
  trail: string;
  /** Its words as lines: a note box's whole text, a node's note. Formatting symbols and hidden markers are gone. */
  text: string;
  /** Its tags (design 2026-12-15, docs/design/tags.md), in the order added, the first spelling of each. */
  tags: string[];
}

const SEP = ' › ';

/** A text's words, one line per block, without Markdown symbols (list numbers and bullets stay, table cells split by tabs). */
export function wordsOfText(markdown: string): string {
  return markdown.trim() === '' ? '' : plainText(readMarkdown(markdown));
}

/**
 * Every note box and node of the sheet [root] in the order they are drawn. A node with no title and no note is left
 * out (nothing to find). Folded branches are read too: a jump opens them.
 */
export function entriesIn(root: RawTopic): SearchEntry[] {
  const out: SearchEntry[] = [];
  const visit = (t: RawTopic, trail: string, floating: boolean): void => {
    const note = isNoteBox(t, floating);
    const words = plainTitle(t.title ?? '');
    const title = note ? linkTitle(t) : words;
    const text = note ? wordsOfText(noteText(t)) : wordsOfText(noteOf(t));
    const tags = tagsOf(t); // a Node with no words stays out even with a tag: a row with no name cannot be shown
    if (note || words !== '' || text !== '') out.push({ id: t.id, kind: note ? 'note' : 'node', title, trail, text, tags });
    const next = title === '' ? trail : trail === '' ? title : `${trail}${SEP}${title}`; // a Node with no words adds nothing to the trail
    const below = (list: RawTopic[], fl: boolean): void => { for (const k of list) visit(k, note ? trail : next, fl); };
    below(attached(t), false);
    below(detachedOf(t), t === root);
  };
  visit(root, '', false);
  return out;
}
