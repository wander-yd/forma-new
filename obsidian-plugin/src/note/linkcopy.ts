// The link Copy link puts on the clipboard for a note box or a node: its file, its id and its title as the text.

import type { RawTopic } from '../xmind';
import { readMarkdown } from './markdown';
import { wordsOf } from './lines';
import { noteText } from './model';
import { copyLinkText, linkText } from './wikilink';

/** The words that name topic [t]: a note's first line that has words (no Markdown symbols), a node's title. 'Note' when there are none. */
export function linkTitle(t: RawTopic): string {
  for (const b of readMarkdown(noteText(t)).blocks) {
    const words = wordsOf(b);
    if (words !== '') return linkText(words);
  }
  return 'Note';
}

/** The text of the link to topic [t] in file [file] (null: a link inside its own file). */
export function linkTextFor(file: string | null, t: RawTopic): string {
  return copyLinkText(file, t.id, linkTitle(t));
}
