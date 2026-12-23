// Typing in a Sprint box or its Add cards column: which cards stay (design docs/design/search.md, "Inside a Sprint box"). Only the
// drawing changes: nothing here writes, and the tree is not touched. Pure calculation.
//
// Every word typed must be found, anywhere inside a text (so Chinese works), in any case: in the card's title, the words
// above it (its path, or its lane), its note, its tags, or the title or tags of a task under it. "#home" (or "@home") looks
// at tags only, "!1" at the priority, as the search box reads them (search/chips.ts tokenOf); wip, done and backlog also
// find the cards of that status. A "-" before a tag or a priority hides the cards that have it.

import { type Status } from '../board/model';
import { noteOf, noteText } from '../note/model';
import { tokenOf } from '../search/chips';
import { wordsOfText } from '../search/entries';
import { tagKey, tagsOf } from '../tags';
import type { BoxRow, SprintCard, SprintColumns, SprintSub } from './cards';

export type FindTerm =
  | { kind: 'text'; text: string; status: Status | null }
  | { kind: 'tag'; text: string; not: boolean }
  | { kind: 'priority'; value: number; not: boolean };

/** What [query] asks for, one term for each word of it; a "#" or "!" with nothing after it asks for nothing yet. */
export function findTerms(query: string): FindTerm[] {
  const out: FindTerm[] = [];
  for (const word of query.split(/\s+/).filter((w) => w !== '')) {
    const token = tokenOf(word);
    if (token?.kind === 'tag') {
      if (token.text !== '') out.push({ kind: 'tag', text: token.text.toLowerCase(), not: token.not });
    } else if (token?.kind === 'priority' && /^([0-3]|none)?$/i.test(token.text)) {
      if (token.text !== '') out.push({ kind: 'priority', value: /^[1-3]$/.test(token.text) ? Number(token.text) : 0, not: token.not });
    } else {
      out.push({ kind: 'text', text: word.toLowerCase(), status: token?.kind === 'status' && !token.not ? token.text as Status : null });
    }
  }
  return out;
}

/** A card that stays. [opened]: it stays for a task under it, so its list shows those tasks, with the ones above them open. */
export type FoundCard = SprintCard & { opened?: ReadonlySet<string> };

const hasTag = (tags: readonly string[], text: string): boolean => tags.some((t) => (tagKey(t) ?? t.toLowerCase()).startsWith(text));

/** What is read of a card itself: its words and its tags. */
function ownWords(c: SprintCard): string {
  const note = wordsOfText(noteOf(c.topic));
  return [c.title, c.path, c.lane ?? '', wordsOfText(noteText(c.topic)), note, ...tagsOf(c.topic)].join('\n').toLowerCase();
}

function cardHas(c: SprintCard, words: string, t: FindTerm): boolean {
  if (t.kind === 'tag') return hasTag(tagsOf(c.topic), t.text);
  if (t.kind === 'priority') return c.priority === t.value;
  return words.includes(t.text) || c.status === t.status;
}

/** A task's own title and tags (its priority and status are not asked: those words are about the card). */
function subHas(s: SprintSub, t: FindTerm): boolean {
  if (t.kind === 'tag') return !t.not && hasTag(s.tags, t.text);
  return t.kind === 'text' && [s.title, ...s.tags].join('\n').toLowerCase().includes(t.text);
}

const anySub = (subs: readonly SprintSub[], t: FindTerm): boolean => subs.some((s) => subHas(s, t) || anySub(s.subs, t));

/** The tasks of [subs] that have one of [terms], and the ones above them; [opened] gets the ids of those above. */
function prune(subs: readonly SprintSub[], terms: readonly FindTerm[], opened: Set<string>): SprintSub[] {
  const out: SprintSub[] = [];
  for (const s of subs) {
    const under = prune(s.subs, terms, opened);
    if (under.length > 0) opened.add(s.id);
    if (under.length > 0 || terms.some((t) => subHas(s, t))) out.push({ ...s, subs: under });
  }
  return out;
}

/** Card [c] as it stays for [terms], or null when it does not. */
export function findCard(c: SprintCard, terms: readonly FindTerm[]): FoundCard | null {
  if (terms.length === 0) return c;
  const words = ownWords(c);
  const below: FindTerm[] = [];
  for (const t of terms) {
    const own = cardHas(c, words, t);
    if (t.kind !== 'text' && t.not) {
      if (own) return null;
    } else if (!own) {
      if (!anySub(c.subs, t)) return null;
      below.push(t);
    }
  }
  if (below.length === 0) return c;
  const opened = new Set<string>();
  const subs = prune(c.subs, below, opened);
  return { ...c, subs, opened };
}

export const findCards = (cards: readonly SprintCard[], terms: readonly FindTerm[]): FoundCard[] => cards.map((c) => findCard(c, terms)).filter((c): c is FoundCard => c !== null);

export function findColumns(columns: SprintColumns, terms: readonly FindTerm[]): SprintColumns {
  return { backlog: findCards(columns.backlog, terms), wip: findCards(columns.wip, terms), done: findCards(columns.done, terms) };
}

/** The rows that have a card that stays. A lane whose own name has the words keeps all of its tasks, also with none of them matching. */
export function findRows(rows: readonly BoxRow[], terms: readonly FindTerm[]): BoxRow[] {
  if (terms.length === 0) return [...rows];
  const out: BoxRow[] = [];
  for (const row of rows) {
    // (The lane card is read without its subtasks: a lane with no tasks in the Sprint still has a name to find.)
    const lane = row.lane && findCard({ ...row.lane, subs: [] }, terms);
    if (lane) {
      out.push(row);
      continue;
    }
    const columns = findColumns(row.columns, terms);
    if (columns.backlog.length + columns.wip.length + columns.done.length > 0) out.push({ ...row, columns });
  }
  return out;
}
