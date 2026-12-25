// What the search reads of a Forma file: every note box and node as one entry (its words, the words below its first
// line, the nodes above it), and every connector with words on it (docs/design/connectors.md, C4). Touches no page and no
// Obsidian. Design 2026-12-15, docs/design/search.md.

import { type RawSheet, RawTopic, detachedOf, indexTopics, summariesOf } from '../xmind';
import { namedLines, placesOf } from '../connectors';
import { isNoteAt, isNoteBox, noteOf, noteText } from '../note/model';
import { linkTitle } from '../note/linkcopy';
import { pictureNames, plainNote, plainTitle } from '../note/words';
import { tagsOf } from '../tags';
import { Priority, priorityOf } from '../board/priority';
import { Status, isReference, rolledStatus } from '../board/model';
import { isPage } from '../page';
import { type When, whenOf } from '../when';
import { isViewFrame } from '../viewkey';
import { isFreeFrame } from '../framekey';
import { boundariesOf, inReading, roundsOf } from '../spans';

/** One note box or node the search can take you to; a boundary with a name is one too, and leads to its first node; so is a connector with words. */
export interface SearchEntry {
  id: string;
  /** [id] of a 'line' is the connector's (connectors.ts namedLines), not a Node's. */
  kind: 'note' | 'node' | 'line';
  /** What names it: a node's title as words to read, a note box's first line with words. */
  title: string;
  /** The nodes above it, "Trip › Day 1" (the same trail the link box shows). */
  trail: string;
  /** Its words as lines: a note box's whole text, a node's note. Formatting symbols and hidden markers are gone. */
  text: string;
  /** Its tags (design 2026-12-15, docs/design/tags.md), in the order added, the first spelling of each. */
  tags: string[];
  /** Its priority, 1 to 3 (0 for none; a note box has none). */
  priority: Priority;
  /** The status its badge shows (a parent rolls its tasks up); null where a Node has none: the central Node, Reference material and what is under it, a note box. */
  status: Status | null;
  /** Its time, for the Time filter: null when none is set; left out where a Node takes none (as [status] is null). */
  when?: When | null;
  /** Of a connector: the names of the two things it is between, "Flights → Hotel". Shown, not searched. */
  between?: string;
  /** Of a connector: the Node at its start (the first one, of a Boundary), which the search copy links to. */
  near?: string;
}

/** A search entry with where it sits in the tree, for the search copy (src/search/copy.ts). */
export interface EntryAt extends SearchEntry {
  /** How many named Nodes are above it (a Node with no words adds no step, like the trail). */
  depth: number;
  /** True when the title is only the Node's tags ("#a #b"): it has no words of its own. */
  bare: boolean;
}

const SEP = ' › ';

/**
 * Every note box and node of the sheet [root] in the order they are drawn. A node with no title, no note and no tag is left
 * out (nothing to find). Folded branches are read too: a jump opens them. The name of a boundary comes right after the
 * first node in it, whose id it has.
 */
export function entriesIn(root: RawTopic): SearchEntry[] {
  return entriesAt(root).map(({ depth: _depth, bare: _bare, ...entry }) => entry);
}

/** So many letters of a thing's name are shown for an end of a connector. */
const END_NAME = 30;

/**
 * The connectors of [sheet] that have words and both ends. The words are all that is searched: a Node's name would
 * otherwise find every connector it has.
 */
export function lineEntries(sheet: RawSheet): SearchEntry[] {
  const worded = [...namedLines(sheet)].filter(([, l]) => typeof l.title === 'string' && l.title.trim() !== '');
  if (worded.length === 0) return [];
  const root = sheet.rootTopic, place = placesOf(sheet), index = indexTopics(root), rounds = new Map(roundsOf(root).map((r) => [r.entry.id as string, r]));
  const node = (id: string): string => {
    const t = index.topics.get(id);
    return !t ? '' : isNoteAt(root, id, index) ? linkTitle(t) : plainTitle(t.title ?? '');
  };
  // (A Boundary is called by its name, the bracket of a summary by the summary's Node.)
  const nameOf = (id: string): string => {
    const r = rounds.get(id);
    const n = !r ? node(id) || 'Untitled' : r.topic ? node(r.topic.id) || 'Summary' : (typeof r.entry.title === 'string' && r.entry.title.trim()) || 'Boundary';
    return n.length > END_NAME ? `${n.slice(0, END_NAME)}…` : n;
  };
  // (A page's title is no end: the line waits in the file and is not drawn.)
  const end = (id: unknown): string | null => { const at = place(id); return at === root.id && isPage(root) ? null : at; };
  return worded.flatMap(([id, l]) => {
    const from = end(l.end1Id), to = end(l.end2Id);
    if (from === null || to === null || from === to) return [];
    const r = rounds.get(from);
    return [{ id, kind: 'line' as const, title: (l.title as string).replace(/\s+/g, ' ').trim(), trail: '', text: '', tags: [], priority: 0 as const, status: null, between: `${nameOf(from)} → ${nameOf(to)}`, near: r ? r.topic?.id ?? r.ids[0] : from }];
  });
}

/** Everything the search finds in [sheet]: its note boxes and Nodes, then its connectors. */
export function entriesOf(sheet: RawSheet): SearchEntry[] {
  return [...entriesIn(sheet.rootTopic), ...lineEntries(sheet)];
}

/** The same entries with their depth in the tree and whether the title is only tags. */
export function entriesAt(root: RawTopic): EntryAt[] {
  const out: EntryAt[] = [];
  const names = new Map<string, string[]>();
  for (const b of boundariesOf(root)) {
    const name = typeof b.entry.title === 'string' ? b.entry.title.trim() : '';
    if (name !== '') names.set(b.ids[0], [...(names.get(b.ids[0]) ?? []), name]);
  }
  const visit = (t: RawTopic, trail: string, floating: boolean, underRef: boolean, depth: number): void => {
    if (floating && isViewFrame(t)) return; // it shows Nodes that are listed where they are
    const note = isNoteBox(t, floating);
    const words = plainTitle(t.title ?? '');
    let text = note ? plainNote(noteText(t)) : plainNote(noteOf(t));
    // Pictures among words are not shown, but their names are still found.
    const unseen = pictureNames(note ? noteText(t) : `${t.title ?? ''}\n${noteOf(t)}`).filter((n) => !text.includes(n) && !words.includes(n) && !(note && linkTitle(t).includes(n)));
    if (unseen.length) text = [text, ...unseen].filter((l) => l !== '').join('\n');
    const tags = tagsOf(t);
    const name = note ? linkTitle(t) : words;
    // A Node with tags but no title and no note is named by its tags ("#a #b"): that is what a row shows for it. It adds nothing to the trail below.
    const bare = !note && name === '' && text === '' && tags.length > 0;
    const title = bare ? tags.map((x) => `#${x}`).join(' ') : name;
    const ref = underRef || isReference(t);
    if (note || title !== '' || text !== '') {
      const task = !(note || t === root || ref || isFreeFrame(t));
      out.push({ id: t.id, kind: note ? 'note' : 'node', title, trail, text, tags, priority: priorityOf(t), status: task ? rolledStatus(t) : null, ...(task ? { when: whenOf(t) } : {}), depth, bare });
    }
    for (const b of names.get(t.id) ?? []) out.push({ id: t.id, kind: 'node', title: b, trail, text: '', tags: [], priority: 0, status: null, depth, bare: false });
    const next = name === '' || (t === root && isPage(root)) ? trail : trail === '' ? name : `${trail}${SEP}${name}`; // a Node with no words adds nothing to the trail, nor does a page's title (the file's name)
    const down = note || name === '' ? depth : depth + 1;
    // (A summary is no task, nor is what is under it.)
    const sums = new Set(summariesOf(t));
    const below = (list: readonly RawTopic[], fl: boolean): void => { for (const k of list) visit(k, note ? trail : next, fl, ref || sums.has(k), down); };
    below(inReading(t), false);
    below(detachedOf(t), t === root);
  };
  visit(root, '', false, false, 0);
  return out;
}
