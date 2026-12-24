// Who links to a note box, a Node or a line (design 2026-12-15, docs/design/internal-links.md, "Backlinks"): every
// [[...#^id|text]] in the text of a space (Node titles and notes, note boxes), in other Forma files and in Obsidian
// notes, matched with the places of the open space. Plain data only: the files and the vault come in through the
// shapes below (obsidian/links.ts).

import { RawTopic, detachedOf, findTopic } from '../xmind';
import { inReading } from '../spans';
import { findLine, nodeOfLine } from './lines';
import { isNoteBox, noteText } from './model';
import { linkTitle } from './linkcopy';
import { linkAt } from './syntax/link';
import { splitLineId } from './syntax/lineid';
import { WikiParts, linkText, parseWiki } from './wikilink';
import { plainTitle } from './words';

/** The sentence a link is in, as words: [from, to) is the link's own words (shown bold). */
export interface Snippet { text: string; from: number; to: number }

/** One link with an id in the text of a space: where it points ([file] as written, '' for the same file) and where it is. */
export interface LinkRef {
  file: string;
  id: string;
  /** The note box or Node whose text has the link, its words and the titles above it. */
  from: string;
  title: string;
  trail: string;
  snippet: Snippet;
}

const SEP = ' › ';
const SNIPPET_MAX = 140;

/** The line of [text] that has the link at [at], with every link shown as its words, and where [at]'s own words are. */
function snippetAt(text: string, at: number): Snippet {
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const endAt = text.indexOf('\n', at);
  const line = text.slice(start, endAt < 0 ? text.length : endAt);
  let out = '';
  let from = 0;
  let to = 0;
  for (let i = 0; i < line.length; i++) {
    const l = line[i] === '[' ? linkAt(line, i) : null;
    if (l) {
      const words = l.text ?? l.target.replace(/^.*#\^?/, '');
      if (start + i === at) from = out.length;
      out += words;
      if (start + i === at) to = out.length;
      i = l.end - 1;
    } else out += line[i];
  }
  const head = out.length - out.trimStart().length;
  let s = out.trim();
  let f = Math.max(0, from - head);
  let t = Math.max(0, to - head);
  s = s.replace(/^[-*+]\s+|^#{1,6}\s+|^\d+[.)]\s+/, (m) => { f = Math.max(0, f - m.length); t = Math.max(0, t - m.length); return ''; });
  if (s.length > SNIPPET_MAX) {
    // Keep the link in view: the window starts before it.
    const w0 = Math.max(0, Math.min(f - 40, s.length - SNIPPET_MAX));
    s = (w0 > 0 ? '…' : '') + s.slice(w0, w0 + SNIPPET_MAX) + (w0 + SNIPPET_MAX < s.length ? '…' : '');
    const shift = w0 - (w0 > 0 ? 1 : 0);
    f = Math.max(0, f - shift);
    t = Math.min(s.length, Math.max(f, t - shift));
  }
  return { text: s, from: Math.min(f, s.length), to: Math.min(t, s.length) };
}

/** Every link with an id in [text]: where it points and its sentence. */
export function linksIn(text: string): { parts: WikiParts; snippet: Snippet }[] {
  const out: { parts: WikiParts; snippet: Snippet }[] = [];
  if (!text.includes('#^')) return out;
  for (let i = text.indexOf('[['); i >= 0; i = text.indexOf('[[', i)) {
    const l = linkAt(text, i);
    if (!l) { i++; continue; }
    if (text[i - 1] !== '!') { // a picture or file line is no link to a place
      const parts = parseWiki(l.target);
      if (parts.id !== null && parts.id !== '') out.push({ parts, snippet: snippetAt(text, i) });
    }
    i = l.end;
  }
  return out;
}

/** What [RefScan] keeps of one Node or note box: its parsed links (when it has any) and its words, each valid while its text is the same. */
interface Scanned { text: string; links: { parts: WikiParts; snippet: Snippet }[]; titleKey: string; title: string }

/**
 * Remembers, between reads of one space, what [refsIn] worked out for each Node or note box that has links, so a read
 * after an edit parses only the text that changed. A Node with no link in its text costs one search for `#^`; nothing is
 * kept of it. Entries are checked against the text itself, so a stale one is never used (the document is changed in place).
 */
export class RefScan {
  private readonly kept = new Map<string, Scanned>();
  /** Texts parsed for their links since the start (tests). */
  parsed = 0;
  /** Titles worked out since the start (tests). */
  titled = 0;

  /** The links of [t] ([text] is its text): the parsed ones are kept while the text stays. */
  linksOf(t: RawTopic, text: string): Scanned | null {
    if (!text.includes('#^')) return null;
    let e = this.kept.get(t.id);
    if (!e || e.text !== text) {
      this.parsed++;
      e = { text, links: linksIn(text), titleKey: '', title: '' };
      this.kept.set(t.id, e);
    }
    return e;
  }

  /** The words of [t] as a link's place: kept while the text it comes from stays. */
  titleOf(t: RawTopic, note: boolean, text: string): string {
    const key = (note ? 'n' : 't') + (note ? text : (t.title ?? ''));
    const e = this.kept.get(t.id) ?? { text, links: [], titleKey: '', title: '' };
    if (e.titleKey !== key) {
      this.titled++;
      e.title = note ? linkTitle(t) : linkText(plainTitle(t.title ?? ''));
      e.titleKey = key;
      this.kept.set(t.id, e);
    }
    return e.title;
  }

  /** Forgets the Nodes that are gone ([live]: the ids still in the sheet). */
  prune(live: ReadonlySet<string>): void {
    for (const id of this.kept.keys()) if (!live.has(id)) this.kept.delete(id);
  }
}

/**
 * Every link with an id in the sheet [root], in the order the Nodes are drawn. With [scan] the work of the last read is
 * reused; the titles above a link are worked out only when a link is found below them.
 */
export function refsIn(root: RawTopic, scan: RefScan = new RefScan()): LinkRef[] {
  const out: LinkRef[] = [];
  const live = new Set<string>();
  const path: { t: RawTopic; note: boolean }[] = [];
  const visit = (t: RawTopic, floating: boolean): void => {
    live.add(t.id);
    const note = isNoteBox(t, floating);
    const text = noteText(t);
    const found = scan.linksOf(t, text);
    if (found && found.links.length > 0) {
      const title = scan.titleOf(t, note, text);
      let trail = '';
      for (const p of path) { const w = scan.titleOf(p.t, p.note, noteText(p.t)); trail = trail === '' ? w : `${trail}${SEP}${w}`; }
      for (const { parts, snippet } of found.links) out.push({ file: parts.file, id: parts.id!, from: t.id, title, trail, snippet });
    }
    if (!note) path.push({ t, note });
    for (const k of inReading(t)) visit(k, false);
    for (const k of detachedOf(t)) visit(k, t === root);
    if (!note) path.pop();
  };
  visit(root, false);
  scan.prune(live);
  return out;
}

/** A link from an Obsidian note, as its link index has it: [link] is what is between [[ and the bar. */
export interface NoteRef { path: string; link: string }

/** One place that links to a place of the open space. [kind]: this space, another Forma file, or an Obsidian note. */
export interface Backlink {
  kind: 'here' | 'forma' | 'note';
  /** The file it is in ('' for this space). */
  path: string;
  /** The note box or Node of that file whose text has the link ('' for an Obsidian note). */
  from: string;
  title: string;
  trail: string;
  /** The sentence (none for an Obsidian note: its text is not read here). */
  snippet?: Snippet;
  /** When the link is to one line of the note, the words of that line. */
  line?: string;
}

/** What is known of the other files, to find who links here. */
export interface Others {
  /** The links of the other Forma files (the open file is not among them). */
  forma: { path: string; refs: LinkRef[] }[];
  /** The links of Obsidian notes. */
  notes: NoteRef[];
  /** The file a link of [from] (a path) means by [name] ("Trip.forma" or a path): null when none. */
  resolve(name: string, from: string): string | null;
}

/** The place of the sheet [root] that id [id] is, or null: the Node or note box, a line of a note (its note) or a node that came from a line. */
function placeOf(root: RawTopic, id: string): { place: string; line?: string } | null {
  if (findTopic(root, id)) return { place: id };
  const line = findLine(root, id);
  if (line) {
    const t = findTopic(root, line.id);
    return { place: line.id, line: t ? lineWords(t, line.index) : undefined };
  }
  const node = nodeOfLine(root, id);
  return node ? { place: node.id } : null;
}

/** The words of block [index] of note [t] (as a link to it shows them). */
function lineWords(t: RawTopic, index: number): string {
  const text = noteText(t).split('\n')[index];
  return text === undefined ? '' : linkText(plainTitle(splitLineId(text).text.replace(/^\s*(?:[-*+]|\d+[.)])\s+|^#{1,6}\s+/, '')));
}

/**
 * Who links to each place of the sheet [root] of the file [own]: by the id of the note box or Node (a link to a line
 * counts for the note, and says which line). A note that links to itself is not listed.
 */
export function backlinksFor(root: RawTopic, own: string, mine: LinkRef[], others: Others): Map<string, Backlink[]> {
  const out = new Map<string, Backlink[]>();
  const add = (place: string, b: Backlink): void => {
    const list = out.get(place);
    if (!list) { out.set(place, [b]); return; }
    // Two links from one place to the same place are one entry (the count is of places, as its tip says).
    if (!list.some((x) => x.kind === b.kind && x.path === b.path && x.from === b.from && x.line === b.line)) list.push(b);
  };
  const land = (id: string, b: Backlink, self: string | null): void => {
    const p = placeOf(root, id);
    if (!p || p.place === self) return;
    add(p.place, p.line === undefined ? b : { ...b, line: p.line });
  };
  for (const r of mine) {
    if (r.file !== '' && others.resolve(r.file, own) !== own) continue; // a link to another file
    land(r.id, { kind: 'here', path: '', from: r.from, title: r.title, trail: r.trail, snippet: r.snippet }, r.from);
  }
  for (const f of others.forma) {
    for (const r of f.refs) {
      if (r.file === '' || others.resolve(r.file, f.path) !== own) continue; // a link inside the other file points there
      land(r.id, { kind: 'forma', path: f.path, from: r.from, title: r.title, trail: r.trail, snippet: r.snippet }, null);
    }
  }
  for (const n of others.notes) {
    const parts = parseWiki(n.link);
    if (parts.id === null || parts.file === '' || others.resolve(parts.file, n.path) !== own) continue;
    land(parts.id, { kind: 'note', path: n.path, from: '', title: n.path.replace(/^.*\//, '').replace(/\.md$/i, ''), trail: n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : '' }, null);
  }
  return out;
}
