// What "#word" in quick capture finds in Forma already, listed under the tags: branches to put the new task under (what
// "#project" is in Todoist, at any depth), and Nodes and note boxes of every Forma file to open instead of typing them
// again. Only calculates; the list is src/tokenpick.ts, the panel src/obsidian/capturepanel.ts.

import { BranchItem, rankBranches } from './branchpick';
import type { SearchEntry } from './search/entries';
import { BREAKS, lower } from './search/match';
import { spaceName } from './search/quick';
import { isConflictCopy } from './store/saves';

/** How many of each are listed. */
export const UNDER_MAX = 3;
export const OPEN_MAX = 4;

export type Found =
  | { kind: 'under'; item: BranchItem }
  | { kind: 'open'; path: string; id: string; title: string; detail: string };

/** An entry's lower-case words, made once per list (every letter typed looks again). */
interface Named { e: SearchEntry; title: string; words: string[]; text: string }
const named = new WeakMap<SearchEntry[], Named[]>();

/**
 * The entries of a file that can be opened: one for each Node and note box, its own (the name of a Boundary comes as a
 * second entry with the same id, after it), with words of its own (a Node that is only its tags is not one).
 */
function namedOf(entries: SearchEntry[]): Named[] {
  let l = named.get(entries);
  if (!l) {
    const seen = new Set<string>();
    l = [];
    for (const e of entries) {
      if (e.kind === 'line' || seen.has(e.id)) continue;
      seen.add(e.id);
      if (e.text === '' && e.tags.length > 0 && e.title === e.tags.map((x) => `#${x}`).join(' ')) continue;
      const title = lower(e.title);
      l.push({ e, title, words: title.split(BREAKS), text: lower(e.text) });
    }
    named.set(entries, l);
  }
  return l;
}

/** 0 when the title starts with [w], 1 at a word start, 2 inside the title, 3 in the text, null nowhere. */
function rankOf(w: string, n: Named): number | null {
  if (n.title.startsWith(w)) return 0;
  if (n.words.some((x) => x.startsWith(w))) return 1;
  if (n.title.includes(w)) return 2;
  return n.text.includes(w) ? 3 : null;
}

/**
 * For the word [query]: from [items] (the @ list of the master map [master]) the branches whose own name has it (a main
 * branch, or a Node with Nodes under it), recent ones first; from [files] every other Node and note box whose own words
 * have it, the master map's first. Nothing is listed twice. A Node's tags and the names above it do not count: the word
 * is also a tag being typed, and one branch's name would list all that is in it.
 */
export function foundFor(query: string, items: BranchItem[], files: { path: string; entries: SearchEntry[] }[], recent: string[], master: string): Found[] {
  const word = lower(query.trim());
  if (word === '') return [];
  const branches = rankBranches(items.filter((item) => item.holds && lower(item.title).includes(word)), word, recent);
  // (all of them, not only those listed: a branch is never offered as a task to open)
  const listed = new Set(branches.map((b) => `${b.file ?? master}\n${b.id}`));

  const open: { rank: number; path: string; e: SearchEntry }[] = [];
  const masterFirst = [...files].sort((a, b) => Number(b.path === master) - Number(a.path === master));
  for (const f of masterFirst) {
    if (isConflictCopy(f.path)) continue;
    for (const n of namedOf(f.entries)) {
      const rank = rankOf(word, n);
      if (rank !== null && !listed.has(`${f.path}\n${n.e.id}`)) open.push({ rank, path: f.path, e: n.e });
    }
  }
  open.sort((a, b) => a.rank - b.rank); // (within one fit, the master map's stay first)

  return [
    ...branches.slice(0, UNDER_MAX).map((item): Found => ({ kind: 'under', item })),
    ...open.slice(0, OPEN_MAX).map(({ path, e }): Found => {
      const above = e.trail === '' ? [] : e.trail.split(' › ');
      const name = spaceName(path);
      if (above.length > 0 && lower(above[0]) === lower(name)) above.shift(); // (the central Node says the file's name again)
      const done = e.status === 'done' ? ' · Done' : '';
      return { kind: 'open', path, id: e.id, title: e.title, detail: `${[name, ...above].join(' › ')}${done}` };
    }),
  ];
}
