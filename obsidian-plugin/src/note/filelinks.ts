// Which files the words of a Forma file name in a link: asked before a note goes to the trash, because the app's own
// list of who links to a note knows the Markdown notes only (docs/design/embedded-markdown.md §5). Only calculates.

import { docOf } from '../dockey';
import { under } from '../store/fold';
import type { RawTopic } from '../xmind';
import { noteOf } from './model';
import { retarget } from './syntax/link';
import { parseWiki } from './wikilink';

/** [text](address), also in < >: the address. */
const ADDRESS = /\]\([ \t]*(?:<([^<>\n]+)>|((?:[^\s()<>]|\([^\s()]*\))+))/g;
const OUTSIDE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
const decoded = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** The names the links and embeds of [text] have for a file, each once, as written. */
export function namesIn(text: string): Set<string> {
  const out = new Set<string>();
  if (text.includes('[[')) retarget(text, (target) => { const { file } = parseWiki(target); if (file !== '') out.add(file); return null; });
  if (text.includes('](')) for (const m of text.matchAll(ADDRESS)) {
    const address = m[1] ?? m[2];
    if (!OUTSIDE.test(address)) out.add(decoded(address.split('#')[0]));
  }
  return out;
}

/**
 * The names the links and embeds under [root] have for a file, each once, as written ("RA", "Notes/RA.md"). A box that
 * shows an .md is left out: its words are in that file, which the app knows.
 */
export function linkedNames(root: RawTopic): string[] {
  const out = new Set<string>();
  const read = (text: string): void => { for (const name of namesIn(text)) out.add(name); };
  const visit = (t: RawTopic): void => {
    if (!docOf(t)) { read(t.title ?? ''); read(noteOf(t)); }
    under(t).forEach(visit);
  };
  visit(root);
  return [...out];
}
