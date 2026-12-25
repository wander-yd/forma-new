// Matching a typed query against the entries of a file: every word typed must be found, the best fit first, and what
// to show for it (the line it was found in, with the matching letters marked). Pure calculation. Design 2026-12-15,
// docs/design/search.md.
//
// Case does not matter. A word is found anywhere inside a text ("包含"), so Chinese works with no word breaks; the
// ranking is the only place English words matter (a title that starts with it comes first).

import { Priority } from '../board/priority';
import type { Status } from '../board/model';
import { tagKey } from '../tags';
import type { SearchEntry } from './entries';
import { type TimeKey, timeFits } from './time';
import type { When } from '../when';

/** A stretch [start, end) of a shown text. */
export type Span = [number, number];

export interface SearchHit {
  id: string;
  /** How well it fits: 0 is a title that starts with the words, 4 is only the trail (rankOf). */
  rank: number;
  /** The Forma file it is in, when it is not the open one (searchAll). */
  file?: string;
  kind: 'note' | 'node' | 'line';
  title: string;
  /** Where in [title] the words were found. */
  titleMarks: Span[];
  trail: string;
  /** Its tags, as written on it. */
  tags: string[];
  /** The line of the text the words were found in (cut to fit), '' when only the title or the trail has them. */
  snippet: string;
  /** Where in [snippet] the words were found. */
  snippetMarks: Span[];
  /** Of a connector: what it is between. */
  between?: string;
}

/** The words of [query], lower case; none for an empty query. */
export function termsOf(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter((w) => w !== '');
}

const SNIPPET = 90;
const LEAD = 24;

/** Lower case that keeps every letter where it was (a letter that would grow when lowered, like the dotted İ, stays as it is). */
export const lower = (s: string): string => {
  let out = '';
  for (const c of s) {
    const l = c.toLowerCase();
    out += l.length === c.length ? l : c;
  }
  return out;
};

/** Where [terms] are in [text] (left to right, overlapping stretches joined). */
export function spansOf(text: string, terms: string[]): Span[] {
  const low = lower(text);
  const found: Span[] = [];
  for (const w of terms) {
    for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) found.push([i, i + w.length]);
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Span[] = [];
  for (const s of found) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

/** An entry's lower-case words, made once (typing a word again must not lower every note of the space again). */
interface Lowered { title: string; /** The title cut into words (where a word starts). */ words: string[]; text: string; trail: string; tags: string; keys: Set<string> }
/** Where a word ends in a title. */
export const BREAKS = /[\s_\-/.,;:()[\]|›]+/;
const lowered = new WeakMap<SearchEntry[], Lowered[]>();
function loweredOf(entries: SearchEntry[]): Lowered[] {
  let l = lowered.get(entries);
  if (!l) {
    l = entries.map((e) => { const title = lower(e.title); return { title, words: title.split(BREAKS), text: lower(e.text), trail: lower(e.trail), tags: lower(e.tags.join('\n')), keys: new Set(e.tags.map((x) => x.toLowerCase())) }; });
    lowered.set(entries, l);
  }
  return l;
}

/** 0 when the title starts with [w], 1 at a word start, 2 inside the title, 3 in the text or a tag, 4 in the trail, null nowhere. */
function rankOf(w: string, e: Lowered): number | null {
  if (e.title.startsWith(w)) return 0;
  for (const x of e.words) if (x.startsWith(w)) return 1;
  if (e.title.includes(w)) return 2;
  if (e.text.includes(w) || e.tags.includes(w)) return 3;
  return e.trail.includes(w) ? 4 : null;
}

/** The line of [text] to show: the first one with a typed word (not the first line of a note when the title has them all). */
function snippetOf(e: SearchEntry, terms: string[], titleHasAll: boolean): { snippet: string; marks: Span[] } {
  if (terms.length === 0) return { snippet: '', marks: [] };
  const lines = e.text.split('\n');
  // A note's first line with words is what names it: not shown again when the title has every word.
  const head = lines.findIndex((l) => l.trim() !== '');
  const name = lower(e.title).replace(/…$/, '');
  const from = e.kind === 'note' && titleHasAll && head >= 0 && lower(lines[head]).includes(name) ? head + 1 : 0;
  const first = terms[0];
  const has = (l: string, w: string): boolean => lower(l).includes(w);
  const firstHit = lines.findIndex((l, i) => i >= from && has(l, first));
  const at = firstHit >= 0 ? firstHit : lines.findIndex((l, i) => i >= from && terms.some((w) => has(l, w)));
  if (at < 0) return { snippet: '', marks: [] };
  const line = lines[at].replace(/\t/g, ' ').trim();
  const where = spansOf(line, terms)[0] ?? [0, 0];
  let start = 0;
  let snippet = line;
  if (line.length > SNIPPET) {
    start = Math.max(0, Math.min(where[0] - LEAD, line.length - SNIPPET));
    snippet = `${start > 0 ? '…' : ''}${line.slice(start, start + SNIPPET)}${start + SNIPPET < line.length ? '…' : ''}`;
  }
  return { snippet, marks: spansOf(snippet, terms) };
}

/**
 * What narrows a search besides its words. Tags: the entry must have every one of [tags] and none of [notTags] (case does
 * not matter; a name that is no tag matches nothing, and drops nothing). Priorities and statuses: the entry must have one
 * of the listed values (0 is "no priority"), and not one of the "not" values; an entry with no status is no value of its own,
 * so it never fits a listed status and always fits a "not". Times (search/time.ts) are asked on day [today]; an entry that
 * takes no time is treated like one with no status. Different fields must all fit.
 */
export interface SearchFilter {
  tags?: string[];
  notTags?: string[];
  priorities?: Priority[];
  notPriorities?: Priority[];
  statuses?: Status[];
  notStatuses?: Status[];
  times?: TimeKey[];
  notTimes?: TimeKey[];
  today?: string;
}

/** Is [filter] narrowing anything (any field with a value)? */
export function filtering(filter: SearchFilter): boolean {
  return [filter.tags, filter.notTags, filter.priorities, filter.notPriorities, filter.statuses, filter.notStatuses, filter.times, filter.notTimes].some((v) => (v?.length ?? 0) > 0);
}

/** What a filter is checked against: the lower-case keys of the tags (tagKey), the priority, the status (null: none) and the time (null: none set; left out: it takes none). */
export interface Fields { keys: ReadonlySet<string>; priority: Priority; status: Status | null; when?: When | null }

/**
 * Does [f] fit [filter] (the rules of SearchFilter)? The one check the search box and the Display filters
 * (docs/design/top-bar-display.md section 6) share. A tag name that is no tag matches nothing.
 */
export function fitsFilter(f: Fields, filter: SearchFilter): boolean {
  for (const raw of filter.tags ?? []) { const k = tagKey(raw); if (k === null || !f.keys.has(k)) return false; }
  for (const raw of filter.notTags ?? []) { const k = tagKey(raw); if (k !== null && f.keys.has(k)) return false; }
  const priorities = filter.priorities ?? [], statuses = filter.statuses ?? [];
  if (priorities.length > 0 && !priorities.includes(f.priority)) return false;
  if (filter.notPriorities?.includes(f.priority)) return false;
  if (statuses.length > 0 && (f.status === null || !statuses.includes(f.status))) return false;
  if (f.status !== null && filter.notStatuses?.includes(f.status)) return false;
  const is = (key: TimeKey): boolean => f.when !== undefined && filter.today !== undefined && timeFits(f.when, key, filter.today, f.status);
  const times = filter.times ?? [];
  if (times.length > 0 && !times.some(is)) return false;
  return !filter.notTimes?.some(is);
}

/**
 * The entries that have every word of [query] in their title, text, tags or trail and fit [filter], best first (document
 * order within the same fit), at most [limit]. Nothing typed and no filter: nothing found; a filter alone lists every
 * entry that fits it.
 */
export function search(entries: SearchEntry[], query: string, limit = 50, filter: SearchFilter = {}): SearchHit[] {
  const terms = termsOf(query);
  const filtered = filtering(filter);
  if (terms.length === 0 && !filtered) return [];
  if ((filter.tags ?? []).some((x) => tagKey(x) === null)) return [];
  const ranked: { e: SearchEntry; score: number; i: number }[] = [];
  const low = loweredOf(entries);
  entries.forEach((e, i) => {
    // (A connector has no tag, priority, status or time: with a filter it is nothing that was asked for.)
    if (filtered && e.kind === 'line') return;
    if (filtered && !fitsFilter({ keys: low[i].keys, priority: e.priority, status: e.status, when: e.when }, filter)) return;
    let score = 0;
    for (const w of terms) {
      const r = rankOf(w, low[i]);
      if (r === null) return;
      score = Math.max(score, r);
    }
    ranked.push({ e, score, i });
  });
  ranked.sort((a, b) => a.score - b.score || a.i - b.i);
  return ranked.slice(0, limit).map(({ e, score }) => {
    const titleHasAll = terms.every((w) => lower(e.title).includes(w));
    const s = snippetOf(e, terms, titleHasAll);
    return { id: e.id, rank: score, kind: e.kind, title: e.title, titleMarks: spansOf(e.title, terms), trail: e.trail, tags: e.tags, snippet: s.snippet, snippetMarks: s.marks, ...(e.between === undefined ? {} : { between: e.between }) };
  });
}

/**
 * What the box lists for [query] when other Forma files are searched too: the open file's hits first (as search()), then
 * the best [others] of the other files ([files], each with its path), best fit first.
 */
export function searchAll(here: SearchEntry[], files: { path: string; entries: SearchEntry[] }[], query: string, limit = 50, others = 30, filter: SearchFilter = {}): SearchHit[] {
  const mine = search(here, query, limit, filter);
  const rest: SearchHit[] = [];
  for (const f of files) for (const h of search(f.entries, query, others, filter)) rest.push({ ...h, file: f.path });
  rest.sort((a, b) => a.rank - b.rank);
  return [...mine, ...rest.slice(0, others)];
}
