// The status mark by each line of a note that was a board (Kanban 6c, docs/design/kanban-notebox-roundtrip.md, answer
// 2, plan B). Display only: nothing is written to the text or the file. Which line of the note's text is which card,
// and what status it shows, is worked out the way Turn into Kanban would read the note now (so a note edited since
// still has its marks on the right lines), on a scratch copy.

import { RawSheet, RawTopic, attached } from '../xmind';
import { clone } from '../core/ids';
import { KEEP_KEY, keptOf } from './keep';
import { noteText } from './model';
import { srcOf } from './source';
import { turnIntoCard, turnIntoMap } from './convert';
import { hasStructure } from './parse';
import { readMarkdown } from './markdown';
import { displayOf } from '../board/display';
import { type Status, isReference, rolledStatus } from '../board/model';

/** Per kept record (a new object each time the note folds or restores: see keep.ts putKept), so a redraw asks nothing of the file. */
const cache = new WeakMap<object, { text: string; split: boolean; out: Map<number, Status> | null }>();

/**
 * The status of each line of [note]'s text that is a card or a lane (line numbers from 0, as formaSrc.n counts), or
 * null when the note was never a board (it has no kept lines). Reference lines have no status and are left out, and
 * so are the lines of a card's note and the title line of the board.
 */
export function lineStatuses(note: RawTopic): Map<number, Status> | null {
  const keep = note[KEEP_KEY];
  if (keep === null || typeof keep !== 'object') return null;
  const text = noteText(note), split = displayOf(note).split;
  const hit = cache.get(keep);
  if (hit && hit.text === text && hit.split === split) return hit.out;
  const out = keptOf(note)?.lines?.length ? compute(note) : null;
  cache.set(keep, { text, split, out });
  return out;
}

/** What [turn] would make of [note] now, on a scratch copy: its parts, the first with the note's id; none when its text makes none. */
function readNow(note: RawTopic, turn: (sheet: RawSheet, id: string) => string[]): RawTopic[] {
  const copy = clone(note) as RawTopic;
  const root: RawTopic = { id: `${copy.id}~root`, title: '', children: { detached: [copy] } };
  const sheet = { id: 'scratch', title: '', rootTopic: root, relationships: [] } as unknown as RawSheet;
  return turn(sheet, copy.id).length ? (root.children!.detached as RawTopic[]) : [];
}

const words = new WeakMap<object, { text: string; split: boolean; out: ReadonlyMap<string, string> }>();

/**
 * The Nodes [note] keeps for its lines (formaKeep) whose line is still in its text, by id, with the title the line has
 * now: the records themselves only follow the text when the note becomes a map again. A line counts when any way to
 * read the note as Nodes finds it.
 */
export function keptTitles(note: RawTopic): ReadonlyMap<string, string> {
  const keep = note[KEEP_KEY];
  if (keep === null || typeof keep !== 'object') return new Map();
  const text = noteText(note), split = displayOf(note).split;
  const hit = words.get(keep);
  if (hit && hit.text === text && hit.split === split) return hit.out;
  const out = new Map<string, string>();
  const add = (id: string, title: string | undefined): void => { if (!out.has(id)) out.set(id, title ?? ''); };
  const walk = (t: RawTopic): void => {
    add(t.id, t.title);
    // (Lines of the note of a Node that was folded itself.)
    if (t.id !== note.id) for (const r of keptOf(t)?.lines ?? []) add(r.id, r.title);
    for (const c of attached(t)) walk(c);
  };
  const byLine = (sheet: RawSheet, id: string): string[] => turnIntoMap(sheet, id, true);
  for (const turn of split ? [turnIntoCard] : hasStructure(text) ? [turnIntoMap, byLine] : [byLine]) readNow(note, turn).forEach(walk);
  words.set(keep, { text, split, out });
  return out;
}

function compute(note: RawTopic): Map<number, Status> | null {
  const [copy] = readNow(note, turnIntoCard);
  if (!copy) return null;
  const out = new Map<number, Status>();
  const walk = (t: RawTopic): void => {
    for (const c of attached(t)) {
      if (isReference(c)) continue; // nor anything under it
      const n = srcOf(c)?.n;
      if (n !== undefined && n >= 0) out.set(n, rolledStatus(c));
      walk(c);
    }
  };
  walk(copy);
  return out;
}

/** The line of [text] each block of its Markdown starts on (from 0): a table or a code block takes several lines. */
export function blockStarts(text: string): number[] {
  let line = 0;
  return readMarkdown(text).blocks.map((b) => {
    const at = line;
    line += (b.src?.raw ?? '').split('\n').length;
    return at;
  });
}
