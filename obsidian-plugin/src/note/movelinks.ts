// The links in a note's words when the words move to another file (docs/design/embedded-markdown.md §6, EM3): a note box
// that becomes an .md, and its words when they come back. A link is written as seen from the file it is in, so one that
// would mean another file from the new place, or that means "this map", is written so that it leads where it led.
// Only calculates.

import { linkPath } from '../attach/inuse';
import { retarget } from './syntax/link';
import { lineIdsOf } from './syntax/lineid';
import { parseWiki } from './wikilink';

/** How the app finds a file by a link's words, and writes a link to one. */
export interface LinkRules {
  /** The path of the file [name] means in a link of the file [from]; null when none. */
  resolve(name: string, from: string): string | null;
  /** The link text for the file [path] as seen from [from]. */
  textFor(path: string, from: string): string;
  /** Is there a file at [path]? (Left out: not known.) */
  exists?(path: string): boolean;
}

/** [text](address) and ![alt](address): the address with its brackets, when it has some. */
const ADDRESS = /(\]\([ \t]*)(<[^<>\n]+>|(?:[^\s()<>]|\([^\s()]*\))+)/g;
const OUTSIDE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
const folder = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1);
const coded = (c: string): string => `%${c.charCodeAt(0).toString(16).toUpperCase()}`;
const decoded = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/**
 * [text], written in the file [from], as it is to be written in [to]. [map]: the Forma file one of the two is about: a
 * link to a place in it is [[#^id]] in the map itself and [[Folder/Map.forma#^id]] in the .md (an id of one of the
 * text's own lines stays: that line moves with it; so does one of [along], other text of [from] that moves too).
 */
export function moveLinks(text: string, from: string, to: string, map: string, rules: LinkRules, along = ''): string {
  const own = new Set([...lineIdsOf(text), ...lineIdsOf(along)]);
  /** How [name] is to be written in [to]; null: as it is. */
  const file = (name: string): string | null => {
    const there = rules.resolve(name, from);
    if (there === null || rules.resolve(name, to) === there) return null;
    const as = rules.textFor(there, to);
    return rules.resolve(as, to) === there ? as : there;
  };
  const wiki = retarget(text, (target) => {
    const parts = parseWiki(target);
    const at = target.indexOf('#'), after = at < 0 ? '' : target.slice(at);
    if (parts.file === '') return parts.id !== null && !own.has(parts.id) && from === map ? map + after : null;
    if (to === map && parts.id !== null && rules.resolve(parts.file, from) === map) return after;
    const next = file(parts.file);
    return next === null ? null : next + after;
  });
  if (!wiki.includes('](')) return wiki;
  return wiki.replace(ADDRESS, (whole, start: string, address: string) => {
    const angled = address.startsWith('<');
    const plain = angled ? address.slice(1, -1) : address;
    if (OUTSIDE.test(plain)) return whole;
    const at = plain.indexOf('#'), after = at < 0 ? '' : plain.slice(at);
    const name = decoded(at < 0 ? plain : plain.slice(0, at));
    const seen = linkPath(name, from), next = file(seen);
    // (./ and ../ are about the folder: written out, unless both files are in the same one.)
    const relative = /^\.\.?\//.test(name) && folder(from) !== folder(to);
    if (next === null && !relative) return whole;
    const path = next ?? seen;
    // (A # or ? of the name itself would read as the start of a heading.)
    return start + (angled ? `<${path.replace(/[%#?]/g, coded)}${after}>` : encodeURI(path).replace(/[()#?]/g, coded) + after);
  });
}
