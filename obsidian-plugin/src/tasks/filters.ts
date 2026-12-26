// The saved filters of the Tasks tab (docs/design/todoist-style.md §4, TD6): a name and the chips of the search box, kept in
// one file beside the Daywheel's days, so they sync. A change is made to what the file says at that moment (read, change,
// write, in one turn with other programs on this computer), never to what was last shown, so filters added on another device are kept. A file that cannot be read is never
// written. Pure calculation and Core's text files (core/files.ts): no page, no Obsidian.

import { type TextFiles, inTurn } from '../core/files';
import type { Chip } from '../search/chips';
import { PRIORITIES } from '../board/priority';
import { STATUSES } from '../board/model';
import { TIME_KEYS } from '../search/time';
import { tagKey } from '../tags';
import { DEFAULT_FOLDER } from '../planner/store';

export const FILTERS_PATH = `${DEFAULT_FOLDER}/filters.json`;

export interface SavedFilter { id: string; name: string; chips: Chip[] }

/** A filter as the file holds it: what this Forma does not know of it is kept. */
type Raw = Record<string, unknown> & { id: string };

/** What a new list starts with. */
const FIRST: readonly Raw[] = [{ id: 'p1', name: 'P1 not done', chips: [{ kind: 'priority', value: 1, not: false }, { kind: 'status', value: 'done', not: true }] }];

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The filters in [text] (null: no file yet); null when it cannot be read (damaged, or of a newer Forma). */
export function parseFilters(text: string | null): Raw[] | null {
  if (text === null) return FIRST.map((f) => JSON.parse(JSON.stringify(f)) as Raw);
  try {
    const data: unknown = JSON.parse(text);
    if (!isObject(data) || data.version !== 1 || !Array.isArray(data.filters)) return null;
    return data.filters.filter((f): f is Raw => isObject(f) && typeof f.id === 'string');
  } catch { return null; }
}

function chipOf(c: unknown): Chip | null {
  if (!isObject(c)) return null;
  const not = c.not === true;
  if (c.kind === 'tag' && typeof c.name === 'string' && tagKey(c.name) !== null) return { kind: 'tag', name: c.name, not };
  if (c.kind === 'priority') { const value = ([...PRIORITIES, 0] as const).find((p) => p === c.value); return value === undefined ? null : { kind: 'priority', value, not }; }
  if (c.kind === 'status') { const value = STATUSES.find((s) => s === c.value); return value ? { kind: 'status', value, not } : null; }
  if (c.kind === 'time') { const value = TIME_KEYS.find((k) => k === c.value); return value ? { kind: 'time', value, not } : null; }
  return null;
}

/** What can be shown of them: one without a name is named by nothing else, so it is left out. */
export function filtersOf(raw: readonly Raw[]): SavedFilter[] {
  return raw.flatMap((f) => (typeof f.name === 'string' && Array.isArray(f.chips) ? [{ id: f.id, name: f.name, chips: f.chips.flatMap((c) => chipOf(c) ?? []) }] : []));
}

export type FilterChange =
  /** A new filter, or one edited: it keeps its place; one that is not there (any more) goes last. */
  | { do: 'put'; id: string; name: string; chips: readonly Chip[] }
  | { do: 'remove'; id: string }
  /** One place up (-1) or down (1). */
  | { do: 'move'; id: string; by: -1 | 1 }
  /** A removed one comes back to its place. */
  | { do: 'restore'; filter: Raw; at: number };

export function changed(raw: readonly Raw[], change: FilterChange): Raw[] {
  const out = [...raw];
  if (change.do === 'restore') {
    if (!out.some((f) => f.id === change.filter.id)) out.splice(Math.min(change.at, out.length), 0, change.filter);
    return out;
  }
  const at = out.findIndex((f) => f.id === change.id);
  if (change.do === 'put') {
    // (A chip of a kind this Forma does not know was not in the window: it stays.)
    const before = at < 0 ? [] : out[at].chips;
    const unknown = Array.isArray(before) ? before.filter((c) => !chipOf(c)) : [];
    const next = { ...(at < 0 ? {} : out[at]), id: change.id, name: change.name, chips: [...change.chips.map((c) => ({ ...c })), ...unknown] };
    if (at < 0) out.push(next);
    else out[at] = next;
  } else if (at >= 0 && change.do === 'remove') out.splice(at, 1);
  else if (at >= 0 && change.do === 'move' && out[at + change.by]) [out[at], out[at + change.by]] = [out[at + change.by], out[at]];
  return out;
}

export const serializeFilters = (raw: readonly Raw[]): string => JSON.stringify({ version: 1, filters: raw }, null, 2) + '\n';

export const newFilterId = (): string => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The one list of the app: the Tasks tab shows it, and the search box adds to it. */
export class FilterStore {
  /** As last read or written. */
  list: SavedFilter[] = [];
  private tail: Promise<unknown> = Promise.resolve();
  private readonly watchers = new Set<() => void>();
  private seen = '';

  constructor(private readonly files: TextFiles) {}

  /** Calls [f] when the list is another one. Returns a stop function. */
  watch(f: () => void): () => void {
    this.watchers.add(f);
    return () => { this.watchers.delete(f); };
  }

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.tail.then(job);
    this.tail = run.catch(() => undefined);
    return run;
  }

  private async current(): Promise<Raw[]> {
    const raw = parseFilters((await this.files.exists(FILTERS_PATH)) ? await this.files.read(FILTERS_PATH) : null);
    if (!raw) throw new Error(`${FILTERS_PATH} cannot be read, so it is left as it is`);
    return raw;
  }

  private show(raw: readonly Raw[]): void {
    const list = filtersOf(raw), key = JSON.stringify(list);
    this.list = list;
    if (key === this.seen) return;
    this.seen = key;
    for (const f of [...this.watchers]) f();
  }

  /** Reads the file again (another device may have changed it). Throws when it cannot be read; the list then stays. */
  read(): Promise<void> {
    return this.queue(async () => this.show(await this.current()));
  }

  /** Makes [change] and saves it. Returns what was there of the filter it names, and at which place (for Undo). */
  change(change: FilterChange): Promise<{ filter: Raw; at: number } | null> {
    return this.queue(() => inTurn(this.files, FILTERS_PATH, async () => {
      const raw = await this.current();
      const id = change.do === 'restore' ? change.filter.id : change.id;
      const at = raw.findIndex((f) => f.id === id);
      const next = changed(raw, change);
      if (!(await this.files.exists(DEFAULT_FOLDER))) await this.files.mkdir(DEFAULT_FOLDER);
      await this.files.write(FILTERS_PATH, serializeFilters(next));
      this.show(next);
      return at < 0 ? null : { filter: raw[at], at };
    }));
  }
}
