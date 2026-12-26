// What Quick switch lists (docs/design/search.md): with nothing typed the places visited lately; else the Forma spaces
// and the Nodes and note boxes of all of them whose names fit, best first. Names only: the words inside a note are what
// Search this space is for. This file only calculates.

import type { SearchEntry } from './entries';
import { BREAKS, Span, lower, spansOf, termsOf } from './match';
import type { RecentPlace } from './recent';

/** One row: the space [path], or with [id] a Node or note box in it. */
export interface QuickRow {
  path: string;
  id?: string;
  title: string;
  /** The line under the title: the folder of a space; the file and the Nodes above of a Node. */
  detail: string;
  titleMarks: Span[];
}

export interface QuickSources {
  /** Every Forma file of the vault, by path (the app: every file). */
  files: string[];
  /** The Nodes and note boxes of the files read so far. */
  spaces: { path: string; entries: SearchEntry[] }[];
  recent: RecentPlace[];
  /** Where the box was opened from (the space of the tab, and its selected Node): not offered as a place to go. */
  here: { path: string; id: string | null } | null;
}

const RECENT_SHOWN = 20;

/** "Work/Trip.forma" is "Trip", in "Work". */
export function spaceName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.(forma|xmind)$/i, '');
}
const folderOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** The entries of a file that are places of their own: named ones (no connectors), and not the central Node that only repeats the file's name. */
function placesOf(path: string, entries: SearchEntry[]): SearchEntry[] {
  const name = lower(spaceName(path));
  return entries.filter((e, i) => e.title !== '' && e.kind !== 'line' && !(i === 0 && e.trail === '' && e.kind === 'node' && lower(e.title) === name));
}

const spaceRow = (path: string, marks: Span[] = []): QuickRow => {
  const folder = folderOf(path), what = /\.(forma|xmind)$/i.test(path) ? 'Space' : 'File'; // (the app lists every file)
  return { path, title: spaceName(path), detail: folder === '' ? what : `${what} · ${folder}`, titleMarks: marks };
};
function nodeRow(path: string, id: string, title: string, trail: string, marks: Span[] = []): QuickRow {
  const name = spaceName(path);
  const above = trail === '' ? [] : trail.split(' › ');
  if (above.length > 0 && lower(above[0]) === lower(name)) above.shift(); // (the central Node says the file's name again)
  return { path, id, title, detail: [name, ...above].join(' › '), titleMarks: marks };
}

/** Nothing typed: the places visited lately that are still there, under the names they have now where their file has been read. */
function recentRows(src: QuickSources): QuickRow[] {
  const there = new Set(src.files);
  const read = new Map(src.spaces.map((s) => [s.path, s.entries]));
  const out: QuickRow[] = [];
  for (const p of src.recent) {
    if (out.length >= RECENT_SHOWN) break;
    if (!there.has(p.path)) continue;
    const here = src.here?.path === p.path;
    if (p.id === undefined) {
      if (!here) out.push(spaceRow(p.path));
      continue;
    }
    if (here && src.here?.id === p.id) continue;
    const entries = read.get(p.path);
    if (!entries) { if (p.title) out.push(nodeRow(p.path, p.id, p.title, '')); continue; }
    const e = placesOf(p.path, entries).find((x) => x.id === p.id); // gone, or it repeats the file's name (the space has its own row)
    if (e) out.push(nodeRow(p.path, e.id, e.title, e.trail));
  }
  return out;
}

/** Where [w] is in a title: 0 at its start, 1 at a word start, 2 inside it, null not in it. */
function inTitle(w: string, title: string, words: string[]): number | null {
  if (title.startsWith(w)) return 0;
  if (words.some((x) => x.startsWith(w))) return 1;
  return title.includes(w) ? 2 : null;
}

/** An entry's lower-case names, made once. */
interface Named { e: SearchEntry; title: string; words: string[]; trail: string }
const named = new WeakMap<SearchEntry[], Named[]>();
function namedOf(path: string, entries: SearchEntry[]): Named[] {
  let l = named.get(entries);
  if (!l) {
    l = placesOf(path, entries).map((e) => { const title = lower(e.title); return { e, title, words: title.split(BREAKS), trail: lower(e.trail) }; });
    named.set(entries, l);
  }
  return l;
}

/**
 * How well [terms] fit a name: every word must be in the title or in what is around it ([around]), and at least one in
 * the title itself (so a file's name does not list every Node in the file). The worst word decides; null: no fit.
 */
function fit(terms: string[], title: string, words: string[], around: string): number | null {
  let score = 0, own = false;
  for (const w of terms) {
    const at = inTitle(w, title, words);
    if (at === null && !around.includes(w)) return null;
    if (at !== null) own = true;
    score = Math.max(score, at ?? 3);
  }
  return own ? score : null;
}

/**
 * The rows for [query]: best fit first; within the same fit the places visited lately (newest first), then spaces, then
 * Nodes (the open space's first), at most [limit].
 */
export function quickRows(query: string, src: QuickSources, limit = 50): QuickRow[] {
  const terms = termsOf(query);
  if (terms.length === 0) return recentRows(src);
  const seen = new Map(src.recent.map((p, i) => [`${p.path}\n${p.id ?? ''}`, i]));
  const found: { row: () => QuickRow; score: number; recent: number; group: number; i: number }[] = [];
  const add = (path: string, id: string, score: number, group: number, row: () => QuickRow): void => {
    found.push({ row, score, recent: seen.get(`${path}\n${id}`) ?? Infinity, group, i: found.length });
  };
  for (const path of src.files) {
    if (src.here?.path === path) continue;
    const title = lower(spaceName(path));
    const score = fit(terms, title, title.split(BREAKS), lower(folderOf(path)));
    if (score !== null) add(path, '', score, 0, () => spaceRow(path, spansOf(spaceName(path), terms)));
  }
  for (const s of src.spaces) {
    const file = lower(spaceName(s.path));
    const group = src.here?.path === s.path ? 1 : 2;
    for (const n of namedOf(s.path, s.entries)) {
      const score = fit(terms, n.title, n.words, `${n.trail}\n${file}`);
      if (score !== null) add(s.path, n.e.id, score, group, () => nodeRow(s.path, n.e.id, n.e.title, n.e.trail, spansOf(n.e.title, terms)));
    }
  }
  found.sort((a, b) => a.score - b.score || (a.recent === b.recent ? 0 : a.recent - b.recent) || a.group - b.group || a.i - b.i);
  return found.slice(0, limit).map((f) => f.row());
}
