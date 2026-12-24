// Which files the words of a Forma file name in a link: asked before a note goes to the trash, because the app's own
// list of who links to a note knows the Markdown notes only (docs/design/embedded-markdown.md §5). Only calculates.

import { type DocOpen, docOf, openOf } from '../dockey';
import { keptRecords } from './keep';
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
 * The names the links and embeds under [root] have for a file, each once, as written ("RA", "Notes/RA.md"). Words that
 * are in an .md shown here are left out: the app knows them. The title of a Node or board that shows one is its own.
 */
export function linkedNames(root: RawTopic): string[] {
  const out = new Set<string>();
  const read = (text: string): void => { for (const name of namesIn(text)) out.add(name); };
  // [file]: what is open of the .md the Nodes come from (none in a map as saved). A note Markdown has no place for is in the map.
  const visit = (t: RawTopic, file: DocOpen | null): void => {
    const doc = docOf(t), open = openOf(t), here = open ?? file, isBox = doc?.view === 'note';
    if (!file && !isBox) read(t.title ?? '');
    if (!isBox && (!here || file?.silent?.includes(t.id))) read(noteOf(t));
    if (doc && !open) for (const r of keptRecords(t)) if (typeof r.nt === 'string') read(r.nt);
    under(t).forEach((c) => visit(c, here));
  };
  visit(root, null);
  return [...out];
}
