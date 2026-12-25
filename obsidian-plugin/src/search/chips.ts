// The filters of the search box as chips (design 2026-12-15, docs/design/search-filters-research.md, option B): `#` picks a
// tag, `!` a priority (1 to 3 or none), the words wip, done and backlog a status, a `-` before any of them makes it a "not".
// A symbol typed in the box is only a token: it becomes a chip when it is picked from the list, otherwise it stays words.
// The same chips come from the Tag, Priority, Status and Time buttons (a phone types no symbols). Several tags: all of them;
// several values of priority, of status or of time: any of them. A time (Overdue, Today, This week, No time) has no symbol:
// it is only picked. A saved filter of the Tasks tab is a list of these chips (src/tasks/filters.ts). Full-width symbols (＃ ！ －, １２３) count like the narrow ones.
// Pure calculation: no page, no Obsidian.

import { PRIORITIES, Priority } from '../board/priority';
import { STATUSES, STATUS_TITLES, Status } from '../board/model';
import { TagUse, tagKey } from '../tags';
import type { SearchEntry } from './entries';
import type { SearchFilter } from './match';
import { TIME_KEYS, TIME_TITLES, type TimeKey } from './time';

/** One chosen filter. [not]: the Nodes that do NOT have it. */
export type Chip =
  | { kind: 'tag'; name: string; not: boolean }
  | { kind: 'priority'; value: Priority; not: boolean }
  | { kind: 'status'; value: Status; not: boolean }
  | { kind: 'time'; value: TimeKey; not: boolean };

export type ChipKind = Chip['kind'];

/** What a chip is, without its sign: two chips of the same thing are one (a tag in any case). */
export const chipId = (c: Chip): string => (c.kind === 'tag' ? `tag:${tagKey(c.name) ?? c.name.toLowerCase()}` : `${c.kind}:${c.value}`);

/** The words on a chip: "#waiting", "!1", "!none", "WIP"; "-" first when it is a not. */
export function chipText(c: Chip): string {
  const base = c.kind === 'tag' ? `#${c.name}` : c.kind === 'priority' ? `!${c.value === 0 ? 'none' : c.value}` : c.kind === 'status' ? STATUS_TITLES[c.value] : TIME_TITLES[c.value];
  return c.not ? `-${base}` : base;
}

/** [chips] with [chip] added; a chip of the same thing is replaced (so a second pick can flip its sign). */
export const addChip = (chips: Chip[], chip: Chip): Chip[] => [...removeChip(chips, chipId(chip)), chip];

export const removeChip = (chips: Chip[], id: string): Chip[] => chips.filter((c) => chipId(c) !== id);

/** The search filter the chips make. */
export function filterOf(chips: Chip[]): SearchFilter {
  const f: SearchFilter = {};
  const push = <K extends Exclude<keyof SearchFilter, 'today'>>(key: K, v: NonNullable<SearchFilter[K]>[number]): void => {
    ((f[key] ??= []) as unknown[]).push(v);
  };
  for (const c of chips) {
    if (c.kind === 'tag') push(c.not ? 'notTags' : 'tags', c.name);
    else if (c.kind === 'priority') push(c.not ? 'notPriorities' : 'priorities', c.value);
    else if (c.kind === 'status') push(c.not ? 'notStatuses' : 'statuses', c.value);
    else push(c.not ? 'notTimes' : 'times', c.value);
  }
  return f;
}

/** The tags the entries have: one row per lower-case name, the first spelling, how many entries have it, in the order found. */
export function tagCounts(entries: SearchEntry[]): TagUse[] {
  const rows = new Map<string, TagUse>();
  for (const e of entries) {
    for (const name of e.tags) {
      const key = name.toLowerCase();
      const row = rows.get(key);
      if (row) row.count++;
      else rows.set(key, { key, name, count: 1 });
    }
  }
  return [...rows.values()];
}

/** The word being typed at the end of the box, when it is a symbol and a start of a chip. */
export interface Token { kind: ChipKind; not: boolean; /** What follows the symbol, lower case for a status; priorities in digits. */ text: string; /** Where in the box it starts. */ start: number }

/** Narrow symbols for the full-width ones a Chinese keyboard types (each is one UTF-16 unit, so places stay). */
const narrow = (s: string): string => s.replace(/[＃！－０-９]/g, (c) => (c === '＃' ? '#' : c === '！' ? '!' : c === '－' ? '-' : String.fromCharCode(c.charCodeAt(0) - 0xfee0)));

/**
 * The last word of what is typed, if it starts a chip: `#…` a tag, `!…` a priority, exactly wip, done or backlog a status,
 * each with an optional `-` first. Null once a space follows it (then it is plain words) or when the word is anything else
 * ("C#", "doneness"), so a title that has such letters can still be searched.
 */
export function tokenOf(input: string): Token | null {
  const n = narrow(input);
  if (/\s$/.test(n)) return null;
  const start = n.search(/\S+$/);
  if (start < 0) return null;
  let word = n.slice(start);
  const not = word.startsWith('-');
  if (not) word = word.slice(1);
  if (word.startsWith('#')) return { kind: 'tag', not, text: word.slice(1), start };
  if (word.startsWith('!')) return { kind: 'priority', not, text: word.slice(1), start };
  const low = word.toLowerCase();
  if ((STATUSES as readonly string[]).includes(low)) return { kind: 'status', not, text: low, start };
  return null;
}

/** The box without its last word [token] (the words before it stay). */
export const dropToken = (input: string, token: Token): string => input.slice(0, token.start);

/** Every value of one field, as chips, but what is chosen already. [tags] are the tags to pick from. */
export function valuesOf(kind: ChipKind, tags: TagUse[], chips: Chip[], not: boolean): Chip[] {
  const all: Chip[] = kind === 'tag' ? tags.map((t) => ({ kind: 'tag' as const, name: t.name, not }))
    : kind === 'priority' ? ([...PRIORITIES, 0] as Priority[]).map((value) => ({ kind: 'priority' as const, value, not }))
    : kind === 'status' ? STATUSES.map((value) => ({ kind: 'status' as const, value, not }))
    : TIME_KEYS.map((value) => ({ kind: 'time' as const, value, not }));
  const have = new Set(chips.map(chipId));
  return all.filter((c) => !have.has(chipId(c)));
}

/** What the typed [token] offers: tags that begin with it, priorities that fit, the status. Chips already chosen are not offered. */
export function suggestFor(token: Token, tags: TagUse[], chips: Chip[]): Chip[] {
  const all = valuesOf(token.kind, tags, chips, token.not);
  const text = token.text.toLowerCase();
  if (token.kind === 'tag') return all.filter((c) => c.kind === 'tag' && (tagKey(c.name) ?? c.name.toLowerCase()).startsWith(text));
  if (token.kind === 'status') return all.filter((c) => c.kind === 'status' && c.value === text);
  if (text === '') return all;
  const digit = /^[0-3]$/.test(text) ? Number(text) : 'none'.startsWith(text) ? 0 : -1;
  return all.filter((c) => c.kind === 'priority' && c.value === digit);
}
