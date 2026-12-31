// What "#word" in quick capture finds in Forma already, listed under the tags: branches to put the new task under (what
// "#project" is in Todoist, at any depth), and Nodes and note boxes of every Forma file to open instead of typing them
// again. Only calculates; the list is src/tokenpick.ts, the panel src/obsidian/capturepanel.ts.

import { BranchItem, rankBranches } from './branchpick';
import type { SearchEntry } from './search/entries';
import { lower, search } from './search/match';
import { spaceName } from './search/quick';
import { isConflictCopy } from './store/saves';

/** How many of each are listed. */
export const UNDER_MAX = 3;
export const OPEN_MAX = 4;

export type Found =
  | { kind: 'under'; item: BranchItem }
  | { kind: 'open'; path: string; id: string; title: string; detail: string };

/**
 * For the word [query]: from [items] (the @ list of the master map [master]) the branches whose own name has it (a Node
 * with Nodes under it, or a main branch), recent ones first; from [files] every other Node and note box whose own words
 * have it, the master map's first. Nothing is listed twice. A Node's tags and the names above it do not count: the word
 * is also a tag being typed, and one branch's name would list all that is in it.
 */
export function foundFor(query: string, items: BranchItem[], files: { path: string; entries: SearchEntry[] }[], recent: string[], master: string): Found[] {
  const word = lower(query.trim());
  if (word === '') return [];
  // (the list is in map order: a Node with Nodes under it is followed by the first of them)
  const branch = (item: BranchItem, i: number): boolean =>
    item.path.split(' › ').length === 2 || (items[i + 1]?.path.startsWith(`${item.path} › `) ?? false);
  const under = rankBranches(items.filter((item, i) => lower(item.title).includes(word) && branch(item, i)), word, recent).slice(0, UNDER_MAX);
  const listed = new Set(under.map((b) => `${b.file ?? master}\n${b.id}`));

  const open: { rank: number; hit: Found }[] = [];
  const masterFirst = [...files].sort((a, b) => Number(b.path === master) - Number(a.path === master));
  for (const f of masterFirst) {
    if (isConflictCopy(f.path)) continue;
    const own = f.entries.filter((e) => e.kind !== 'line' && !listed.has(`${f.path}\n${e.id}`) && (lower(e.title).includes(word) || lower(e.text).includes(word)));
    const byId = new Map(own.map((e) => [e.id, e]));
    for (const h of search(own, word, OPEN_MAX)) {
      const above = h.trail === '' ? [] : h.trail.split(' › ');
      const name = spaceName(f.path);
      if (above.length > 0 && lower(above[0]) === lower(name)) above.shift(); // (the central Node says the file's name again)
      const done = byId.get(h.id)?.status === 'done' ? ' · Done' : '';
      open.push({ rank: h.rank, hit: { kind: 'open', path: f.path, id: h.id, title: h.title, detail: `${[name, ...above].join(' › ')}${done}` } });
    }
  }
  open.sort((a, b) => a.rank - b.rank); // (within one fit, the master map's stay first)
  return [...under.map((item): Found => ({ kind: 'under', item })), ...open.slice(0, OPEN_MAX).map((o) => o.hit)];
}
