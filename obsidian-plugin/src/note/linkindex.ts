// Where a link can point: every note box and node of a Forma file (its id, its title, the nodes above it), the search
// list of the Ctrl+K box, and finding a note again by its id in the other Forma files (when a file was renamed or
// moved). Design 2026-12-14, docs/design/internal-links.md. No Obsidian and no DOM: the files come in through
// IndexSource.

import { readMap } from '../forma';
import { RawTopic, attached, detachedOf } from '../xmind';
import { isNoteBox, noteText } from './model';
import { linkable, wordsOf } from './lines';
import { readMarkdown } from './markdown';
import { linkTitle } from './linkcopy';
import { linkText, plainTitle } from './wikilink';
import { LinkRef, refsIn } from './backlinks';
import { retarget } from './syntax/link';
import { srcOf } from './source';
import { isLineId } from './syntax/lineid';
import { namesOf } from '../store/filename';

/**
 * A note box or node a link can point to. [trail]: the titles above it, "Trip › Day 1". [line]: it is a line of a note
 * (its [id] is the line's, '' when it has none yet; [note] and [index] say which block of which note it is; its [trail]
 * ends with the note's title). [alias]: the id of a line that is a node now (the note was turned into a map): a link
 * with it finds the node, but the search list has the node already.
 */
export interface LinkPlace { id: string; title: string; trail: string; line?: true; alias?: true; note?: string; index?: number }

/** A line that gets its id when a link to it is made: block [index] of note [note] gets [lid]. */
export interface LineClaim { note: string; index: number; lid: string; /** The line's words as the search showed them: the line is found by them if the note changed since. */ words: string }

const SEP = ' › ';

/** The lines of note [t] that have an id, as places ([all]: and those with none yet, with id ''; a blank line is none). */
function linesOf(t: RawTopic, trail: string, all: boolean, out: LinkPlace[]): void {
  const text = noteText(t);
  if (!all && !text.includes(' ^')) return;
  readMarkdown(text).blocks.forEach((b, index) => {
    if (!linkable(b) || (!b.lid && !all)) return;
    const title = linkText(wordsOf(b));
    if (!b.lid && wordsOf(b) === '' && b.type !== 'embed') return;
    out.push({ id: b.lid ?? '', title, trail, line: true, note: t.id, index });
  });
}

/**
 * Every note box and node of the sheet [root] (nodes with no title are not listed), in the order they are drawn. The
 * lines of note boxes that have an id come with them; [allLines]: all the lines (this file's search list).
 */
export function placesIn(root: RawTopic, allLines = false): LinkPlace[] {
  const out: LinkPlace[] = [];
  const visit = (t: RawTopic, trail: string, floating: boolean): void => {
    const note = isNoteBox(t, floating);
    const words = plainTitle(t.title ?? '');
    const title = note ? linkTitle(t) : linkText(words);
    if (note || words !== '') out.push({ id: t.id, title, trail });
    const lid = srcOf(t)?.lid;
    if (lid) out.push({ id: lid, title, trail, alias: true });
    if (note) linesOf(t, trail === '' ? title : `${trail}${SEP}${title}`, allLines, out);
    const next = trail === '' ? title : `${trail}${SEP}${title}`;
    const below = (list: RawTopic[], fl: boolean): void => { for (const k of list) visit(k, note ? trail : next, fl); };
    below(attached(t), false);
    below(detachedOf(t), t === root);
  };
  visit(root, '', false);
  return out;
}

/** The title of the note or node [id] (what a link to it shows on hover), null when the sheet has none. */
export function titleOfId(root: RawTopic, id: string): string | null {
  return placesIn(root).find((p) => p.id === id)?.title ?? null;
}

/** One line of the search list. [target]: what goes between [[ and the bar; [text]: the words the link shows. */
export interface LinkHit {
  kind: 'here' | 'forma' | 'note'; label: string; detail: string; target: string; text: string;
  /** The line the link is to has no id yet: it gets [claim].lid when the link is made (the note is changed then, not by the search). */
  claim?: LineClaim;
}

/** What the Ctrl+K box and the hover ask of the open file: places to link to, and the name of an address. */
export interface LinkSource {
  /** The search list for [query] (hitsFor), this file's places first. */
  search(query: string): Promise<LinkHit[]>;
  /** The name of the address [target] (what is between [[ and the bar) as the box shows it, "Trip.forma › Day 1"; null when it is not known now. */
  label(target: string): string | null;
  /** Reads what label(target) needs (another Forma file), when it is not known yet. */
  ready?(target: string): Promise<void>;
  /** A link to a line that had no id was made (a hit with a claim): the line gets its id now. */
  claim?(c: LineClaim): void;
}

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const dirName = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** How well [query] (lower case) fits a place: 0 is best, null is no match. */
function score(query: string, title: string, trail: string): number | null {
  const t = title.toLowerCase();
  if (t.startsWith(query)) return 0;
  if (t.split(/[\s_\-/.]+/).some((w) => w.startsWith(query))) return 1;
  if (t.includes(query)) return 2;
  return trail.toLowerCase().includes(query) ? 3 : null;
}

const LIMITS = { here: 14, forma: 10, note: 6, lines: 6, formaLines: 4 };
const FIRST = 8;

/**
 * The search list for [query]: places of this file first, then places of other Forma files, then Obsidian notes; the
 * best match first within each; the lines of notes whose words fit come after the notes and nodes of their group.
 * Nothing typed: this file's first places (no lines). [own]: this file's path. [fresh]: a new id for a line of this file
 * that has none (a hit for it carries a claim); without it such lines are not listed.
 */
export function hitsFor(
  query: string,
  src: { here: LinkPlace[]; files: { path: string; places: LinkPlace[] }[]; notes: { path: string; link: string }[] },
  own: string,
  fresh?: () => string,
): LinkHit[] {
  const q = query.trim().toLowerCase();
  const ranked = <T>(items: T[], at: (x: T) => number | null, limit: number): T[] =>
    items.map((x, i) => ({ x, s: at(x), i })).filter((r) => r.s !== null)
      .sort((a, b) => a.s! - b.s! || a.i - b.i).slice(0, limit).map((r) => r.x);
  const here = (p: LinkPlace): LinkHit => {
    if (p.id !== '' || p.note === undefined || p.index === undefined) return { kind: 'here', label: p.title, detail: p.trail, target: `#^${p.id}`, text: p.title };
    const lid = fresh!(); // a line with no id yet (only listed when [fresh] is there)
    return { kind: 'here', label: p.title, detail: p.trail, target: `#^${lid}`, text: p.title, claim: { note: p.note, index: p.index, lid, words: p.title } };
  };
  const nodes = (ps: LinkPlace[]): LinkPlace[] => ps.filter((p) => !p.line && !p.alias);
  const lines = (ps: LinkPlace[]): LinkPlace[] => ps.filter((p) => p.line && (p.id !== '' || fresh));
  if (q === '') return nodes(src.here).slice(0, FIRST).map(here);
  const byTitle = (p: LinkPlace): number | null => score(q, p.title, '');
  const out: LinkHit[] = [
    ...ranked(nodes(src.here), (p) => score(q, p.title, p.trail), LIMITS.here).map(here),
    ...ranked(lines(src.here), byTitle, LIMITS.lines).map(here),
  ];
  const others = src.files.filter((f) => f.path !== own);
  const other = (f: string, p: LinkPlace): LinkHit => ({ kind: 'forma', label: p.title, detail: p.trail === '' ? baseName(f) : `${p.trail} · ${baseName(f)}`, target: `${f}#^${p.id}`, text: p.title });
  const inFiles = (pick: (ps: LinkPlace[]) => LinkPlace[]): { f: string; p: LinkPlace }[] => others.flatMap((f) => pick(f.places).map((p) => ({ f: f.path, p })));
  for (const { f, p } of ranked(inFiles(nodes), ({ p }) => score(q, p.title, p.trail), LIMITS.forma)) out.push(other(f, p));
  for (const { f, p } of ranked(inFiles((ps) => ps.filter((p) => p.line && p.id !== '')), ({ p }) => byTitle(p), LIMITS.formaLines)) out.push(other(f, p));
  for (const n of ranked(src.notes, (n) => score(q, baseName(n.link), dirName(n.path)), LIMITS.note)) {
    out.push({ kind: 'note', label: baseName(n.link), detail: dirName(n.path), target: n.link, text: baseName(n.link) });
  }
  return out;
}

/**
 * Text whose links to the note [id] name the file [file] ([[File.forma#^id|x]]; [file] '' for a link inside the file
 * itself, [[#^id|x]]). Links to other notes, and the words of a link, stay as they are. With [only], just the links
 * that now name the file [only] ('' for none): the same id may be meant in another file (a copy of it).
 */
export function relinkId(text: string, id: string, file: string, only?: string): string {
  if (!text.includes(`#^${id}`)) return text;
  const tail = `#^${id}`;
  return retarget(text, (t) => {
    if (!t.endsWith(tail)) return null;
    const named = t.slice(0, -tail.length);
    if (named.includes('#') || (only !== undefined && named.trim() !== only)) return null;
    return file + tail;
  });
}

/** What the index needs of the vault: the Forma files with their version, and a file's bytes. */
export interface IndexSource {
  files(): { path: string; mtime: number; size: number }[];
  read(path: string): Promise<Uint8Array>;
}

/** [old]: the names the file had before (FN11), only when it is settled under its own name (its list starts with it). */
interface Cached { version: string; places: LinkPlace[] | null; refs: LinkRef[]; old: string[] }

/**
 * The places of the Forma files of the vault. A file is read once per version (its modified time and size), so a
 * search, a hover or finding a note again costs nothing for the files that did not change. A file that cannot be read
 * has no places.
 */
export class FormaIndex {
  private cache = new Map<string, Cached>();
  constructor(private readonly src: IndexSource) {}

  /** The places of file [path], null when it is not there or cannot be read. */
  places(path: string): Promise<LinkPlace[] | null> {
    const f = this.src.files().find((x) => x.path === path);
    if (!f) { this.cache.delete(path); return Promise.resolve(null); }
    return this.read(f);
  }

  private async read(f: { path: string; mtime: number; size: number }): Promise<LinkPlace[] | null> {
    const version = `${f.mtime}:${f.size}`;
    const hit = this.cache.get(f.path);
    if (hit && hit.version === version) return hit.places;
    let places: LinkPlace[] | null;
    let refs: LinkRef[] = [];
    let old: string[] = [];
    try {
      const doc = readMap(await this.src.read(f.path));
      const root = doc.sheets[0].rootTopic;
      places = placesIn(root);
      refs = refsIn(root);
      const names = namesOf(doc);
      // A copy, or a file renamed and not saved since, carries names that are not its own: none are trusted.
      if (names[0] === baseName(f.path)) old = names.slice(1);
    } catch { places = null; }
    this.cache.set(f.path, { version, places, refs, old });
    return places;
  }

  /** The links with an id in the text of every readable Forma file but [except] (who links to what, backlinks.ts). */
  async allRefs(except?: string): Promise<{ path: string; refs: LinkRef[] }[]> {
    const out: { path: string; refs: LinkRef[] }[] = [];
    for (const f of this.src.files()) {
      if (f.path === except) continue;
      if (await this.read(f)) out.push({ path: f.path, refs: this.cache.get(f.path)?.refs ?? [] });
    }
    return out;
  }

  /** The places of [path] as last read (no read now, no check that the file is still the same), null when never read. */
  peek(path: string): LinkPlace[] | null {
    return this.cache.get(path)?.places ?? null;
  }

  /** Every readable file with its places. */
  async all(): Promise<{ path: string; places: LinkPlace[] }[]> {
    const out: { path: string; places: LinkPlace[] }[] = [];
    for (const f of this.src.files()) {
      const places = await this.read(f);
      if (places) out.push({ path: f.path, places });
    }
    return out;
  }

  /**
   * The Forma files (as last read) that were called [name] before they were renamed ("Life.forma", any case), by path:
   * a link that names a file no longer there means one of them (FN16).
   */
  formerly(name: string): string[] {
    const want = baseName(name).toLowerCase();
    const there = new Set(this.src.files().map((f) => f.path));
    return [...this.cache].filter(([p, c]) => there.has(p) && c.old.some((n) => n.toLowerCase() === want)).map(([p]) => p);
  }

  /**
   * The file that has the note or node [id] (not [except]), with the place; null when no file has it. When several
   * files have it (a copy of a file), the one named [prefer] (a file name, as a link wrote it) wins, else the first.
   * A line's id is short and chosen by chance, so for it the file must be the only one that has it (or the named one).
   */
  async find(id: string, except?: string, prefer?: string): Promise<{ path: string; place: LinkPlace } | null> {
    const want = prefer ? baseName(prefer).toLowerCase() : null;
    // Named so by the link: the file's name now, or a name it had (FN16).
    const named = (path: string): boolean => want !== null && (baseName(path).toLowerCase() === want || (this.cache.get(path)?.old ?? []).some((n) => n.toLowerCase() === want));
    const line = isLineId(id);
    const found: { path: string; place: LinkPlace }[] = [];
    for (const f of this.src.files()) {
      if (f.path === except) continue;
      const place = (await this.read(f))?.find((p) => p.id === id);
      if (!place) continue;
      if (!line && (want === null || named(f.path))) return { path: f.path, place };
      found.push({ path: f.path, place });
    }
    if (line && want !== null) { const hit = found.find((x) => named(x.path)); if (hit) return hit; }
    return line ? (found.length === 1 ? found[0] : null) : found[0] ?? null;
  }
}
