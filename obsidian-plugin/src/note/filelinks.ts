// Which files the words of a Forma file name in a link: asked before a note goes to the trash, because the app's own
// list of who links to a note knows the Markdown notes only (docs/design/embedded-markdown.md §5). Only calculates.

import { clone } from '../core/ids';
import { docOf } from '../dockey';
import { keptRecords } from './keep';
import { foldSheets, under } from '../store/fold';
import type { RawSheet, RawTopic } from '../xmind';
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
 * The names the links and embeds under [root], a map as saved, have for a file, each once, as written ("RA", "Notes/RA.md").
 * Words that are in an .md shown here are not in it: the app knows those. The title of a Node or board that shows one is
 * its own, and a note that Markdown has no place for is in the map.
 */
export function linkedNames(root: RawTopic): string[] {
  const out = new Set<string>();
  const read = (text: string): void => { for (const name of namesIn(text)) out.add(name); };
  const visit = (t: RawTopic): void => {
    const doc = docOf(t);
    if (doc?.view !== 'note') { read(t.title ?? ''); read(noteOf(t)); }
    // (The name of a Node that is a note box now, the Nodes a line of a text has beside its words: summaries, callouts.)
    if (doc?.title !== undefined) read(doc.title);
    for (const r of keptRecords(t)) {
      if (doc && typeof r.nt === 'string') read(r.nt);
      for (const more of [r.more, (r.fold as { more?: unknown } | undefined)?.more]) {
        const children = (more as { children?: RawTopic['children'] } | undefined)?.children;
        if (children) under({ id: '', children }).forEach(visit);
      }
    }
    under(t).forEach(visit);
  };
  visit(root);
  return [...out];
}

/** The same for an open map ([root], not changed): what would be in it if it were saved now. */
export function linkedNow(root: RawTopic): string[] {
  const copy = { id: '', rootTopic: clone(root) } as RawSheet;
  foldSheets([copy]);
  return linkedNames(copy.rootTopic);
}
