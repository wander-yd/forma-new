// The plain words of a map's central Node (FN5): what its file name is made from. The first sheet's root topic, as the
// reader sees it (marks, link brackets and line ids dropped), first line only, pictures left out. A table gives none.

import type { XmindDoc } from '../xmind';
import { titlePieces } from '../note/titletext';
import { plainTitle } from '../note/wikilink';

/** The central Node's words ('' when it has none, or is a table). */
export function rootTitle(doc: XmindDoc): string {
  const raw = doc.sheets[0]?.rootTopic?.title;
  if (typeof raw !== 'string' || raw.trimStart().startsWith('|')) return '';
  const line = raw.split(/\r?\n/)[0] ?? '';
  const words = (titlePieces(line) ?? [{ text: line }]).map((p) => ('text' in p ? p.text : ' ')).join('');
  return plainTitle(words);
}
