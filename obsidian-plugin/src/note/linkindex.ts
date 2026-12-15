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
import { retarget } from './syntax/link';

/**
 * A note box or node a link can point to. [trail]: the titles above it, "Trip › Day 1". [line]: it is a line of a note
 * that has an id (its [id] is the line's, its [trail] ends with the note's title); the search list does not offer these yet.
 */
export interface LinkPlace { id: string; title: string; trail: string; line?: true }

const SEP = ' › ';

/** The lines of note [t] that have an id, as places. */
function linesOf(t: RawTopic, trail: string, out: LinkPlace[]): void {
  const text = noteText(t);
  if (!text.includes(' ^')) return;
  for (const b of readMarkdown(text).blocks) if (b.lid && linkable(b)) out.push({ id: b.lid, title: linkText(wordsOf(b)), trail, line: true });
}

/** Every note box and node of the sheet [root] (nodes with no title are not listed), in the order they are drawn. */
export function placesIn(root: RawTopic): LinkPlace[] {
  const out: LinkPlace[] = [];
  const visit = (t: RawTopic, trail: string, floating: boolean): void => {
    const note = isNoteBox(t, floating);
    const words = plainTitle(t.title ?? '');
    const title = note ? linkTitle(t) : linkText(words);
    if (note || words !== '') out.push({ id: t.id, title, trail });
    if (note) linesOf(t, trail === '' ? title : `${trail}${SEP}${title}`, out);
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
export interface LinkHit { kind: 'here' | 'forma' | 'note'; label: string; detail: string; target: string; text: string }

/** What the Ctrl+K box and the hover ask of the open file: places to link to, and the name of an address. */
export interface LinkSource {
  /** The search list for [query] (hitsFor), this file's places first. */
  search(query: string): Promise<LinkHit[]>;
  /** The name of the address [target] (what is between [[ and the bar) as the box shows it, "Trip.forma › Day 1"; null when it is not known now. */
  label(target: string): string | null;
  /** Reads what label(target) needs (another Forma file), when it is not known yet. */
  ready?(target: string): Promise<void>;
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

const LIMITS = { here: 14, forma: 10, note: 6 };
const FIRST = 8;

/**
 * The search list for [query]: places of this file first, then places of other Forma files, then Obsidian notes; the
 * best match first within each. Nothing typed: this file's first places. [own]: this file's path.
 */
export function hitsFor(
  query: string,
  src: { here: LinkPlace[]; files: { path: string; places: LinkPlace[] }[]; notes: { path: string; link: string }[] },
  own: string,
): LinkHit[] {
  const q = query.trim().toLowerCase();
  src = { ...src, here: src.here.filter((p) => !p.line), files: src.files.map((f) => ({ ...f, places: f.places.filter((p) => !p.line) })) };
  const ranked = <T>(items: T[], at: (x: T) => number | null, limit: number): T[] =>
    items.map((x, i) => ({ x, s: at(x), i })).filter((r) => r.s !== null)
      .sort((a, b) => a.s! - b.s! || a.i - b.i).slice(0, limit).map((r) => r.x);
  const here = (p: LinkPlace): LinkHit => ({ kind: 'here', label: p.title, detail: p.trail, target: `#^${p.id}`, text: p.title });
  if (q === '') return src.here.slice(0, FIRST).map(here);
  const out: LinkHit[] = ranked(src.here, (p) => score(q, p.title, p.trail), LIMITS.here).map(here);
  const others = src.files.filter((f) => f.path !== own).flatMap((f) => f.places.map((p) => ({ f: f.path, p })));
  for (const { f, p } of ranked(others, ({ p }) => score(q, p.title, p.trail), LIMITS.forma)) {
    out.push({ kind: 'forma', label: p.title, detail: p.trail === '' ? baseName(f) : `${p.trail} · ${baseName(f)}`, target: `${f}#^${p.id}`, text: p.title });
  }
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

interface Cached { version: string; places: LinkPlace[] | null }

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
    try { places = placesIn(readMap(await this.src.read(f.path)).sheets[0].rootTopic); } catch { places = null; }
    this.cache.set(f.path, { version, places });
    return places;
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
   * The file that has the note or node [id] (not [except]), with the place; null when no file has it. When several
   * files have it (a copy of a file), the one named [prefer] (a file name, as a link wrote it) wins, else the first.
   */
  async find(id: string, except?: string, prefer?: string): Promise<{ path: string; place: LinkPlace } | null> {
    const want = prefer ? baseName(prefer).toLowerCase() : null;
    let first: { path: string; place: LinkPlace } | null = null;
    for (const f of this.src.files()) {
      if (f.path === except) continue;
      const place = (await this.read(f))?.find((p) => p.id === id);
      if (!place) continue;
      if (want === null || baseName(f.path).toLowerCase() === want) return { path: f.path, place };
      first ??= { path: f.path, place };
    }
    return first;
  }
}
