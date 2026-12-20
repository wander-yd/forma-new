// Editing the filters of the Display panel (docs/design/top-bar-display.md section 6, HD3): what a tap on a status, a
// priority or a tag does to the options, the words each filter says for itself, and the tags the panel offers. The check
// itself (which Nodes fit) is the search's own (search/match.ts fitsFilter) and what hides is worked out in space/hide.ts;
// this only changes the options and words them. Only calculates.

import { PRIORITIES, type Priority } from '../board/priority';
import { STATUSES, STATUS_TITLES, type Status } from '../board/model';
import { type TagUse, tagKey } from '../tags';
import { type LookFilter, type LookOptions } from './hide';

/** The three filters of the panel, in the order the panel lists them. */
export type FilterKind = 'status' | 'priority' | 'tag';
export const FILTER_KINDS: readonly FilterKind[] = ['status', 'priority', 'tag'];

export const FILTER_TITLES: Record<FilterKind, string> = { status: 'Status', priority: 'Priority', tag: 'Tag' };

/** What a priority is called in the panel and on a chip: "!1", "!2", "!3", "None". */
export const priorityTitle = (p: Priority): string => (p === 0 ? 'None' : `!${p}`);

/** The priorities the panel offers: 1 to 3, then none. */
export const PRIORITY_CHOICES: readonly Priority[] = [...PRIORITIES, 0];

/** [list] with [v] added or taken out; undefined when nothing is left (the filter then has no key). */
function flip<T>(list: readonly T[] | undefined, v: T, same: (a: T, b: T) => boolean): T[] | undefined {
  const have = list ?? [];
  const out = have.some((x) => same(x, v)) ? have.filter((x) => !same(x, v)) : [...have, v];
  return out.length > 0 ? out : undefined;
}

/** [o] with [rest] as its filter (a field without values is left out, so the saved state stays small). */
function withFilter(o: LookOptions, edit: (f: LookFilter) => void): LookOptions {
  const f: LookFilter = { ...o.filter };
  edit(f);
  for (const k of Object.keys(f) as (keyof LookFilter)[]) if (f[k] === undefined) delete f[k];
  return { ...o, filter: f };
}

/** A tap on status [s]: on when it was off (several statuses: a Node with any of them fits). */
export const toggleStatus = (o: LookOptions, s: Status): LookOptions => withFilter(o, (f) => { f.statuses = flip(f.statuses, s, (a, b) => a === b); });

/** A tap on priority [p]. */
export const togglePriority = (o: LookOptions, p: Priority): LookOptions => withFilter(o, (f) => { f.priorities = flip(f.priorities, p, (a, b) => a === b); });

/** A tap on tag [name] (several tags: a Node needs all of them; one tag in any case is one). */
export function toggleTag(o: LookOptions, name: string): LookOptions {
  const key = tagKey(name);
  if (key === null) return o;
  return withFilter(o, (f) => { f.tags = flip(f.tags, name, (a, b) => tagKey(a) === tagKey(b)); });
}

/** One filter turned off (the other options stay). */
export const clearFilter = (o: LookOptions, kind: FilterKind): LookOptions =>
  withFilter(o, (f) => { delete f[kind === 'status' ? 'statuses' : kind === 'priority' ? 'priorities' : 'tags']; });

/** Is the choice [value] of filter [kind] on? ([value]: a status, a priority number, a tag name.) */
export function chosen(o: LookOptions, kind: FilterKind, value: Status | Priority | string): boolean {
  const f = o.filter;
  if (kind === 'status') return (f.statuses ?? []).includes(value as Status);
  if (kind === 'priority') return (f.priorities ?? []).includes(value as Priority);
  const k = tagKey(value);
  return k !== null && (f.tags ?? []).some((t) => tagKey(t) === k);
}

/** The words a filter says for itself on its row: "All" while nothing is chosen, else the choices ("WIP, Done", "!1", "#home"), "+N" after two. */
export function filterSummary(o: LookOptions, kind: FilterKind): string {
  const f = o.filter;
  const words = kind === 'status' ? STATUSES.filter((s) => f.statuses?.includes(s)).map((s) => STATUS_TITLES[s])
    : kind === 'priority' ? PRIORITY_CHOICES.filter((p) => f.priorities?.includes(p)).map(priorityTitle)
    : (f.tags ?? []).map((t) => `#${t}`);
  if (words.length === 0) return 'All';
  return words.length <= 2 ? words.join(', ') : `${words.slice(0, 2).join(', ')} +${words.length - 2}`;
}

/**
 * The tags the panel offers: the file's own [uses] (most used first, then in the order found), then the tags chosen that
 * the file does not have (count 0, so a tag that went from the file can still be turned off).
 */
export function tagChoices(uses: readonly TagUse[], o: LookOptions): TagUse[] {
  const sorted = uses.map((u, i) => ({ u, i })).sort((a, b) => b.u.count - a.u.count || a.i - b.i).map((x) => x.u);
  const seen = new Set(sorted.map((u) => u.key));
  const extra: TagUse[] = [];
  for (const name of o.filter.tags ?? []) {
    const key = tagKey(name);
    if (key !== null && !seen.has(key)) { seen.add(key); extra.push({ key, name, count: 0 }); }
  }
  return [...sorted, ...extra];
}
