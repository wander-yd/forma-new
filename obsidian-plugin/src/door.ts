// A door: a Node in one Forma file that stands for another Forma file (design docs/design/map-levels.md, option B,
// owner's choice 2026-12-18). What is inside lives only in that file; the door opens it in the same tab, and the path
// bar leads back. Kept in the topic as `formaDoor: { file, id, seen }`: [file] is the vault path of the other file,
// [id] the id of its central Node (so the file is found again by its id after a rename or a move, as links are), [seen]
// the title of that file last copied into the door's own title (so the door's title follows the file's, but a title
// typed on the door is never written over until the file's title changes again). Only calculates.

import { CHILD_LISTS, RawTopic, attached, childrenIn, detachedOf, findTopic, inSummary } from './xmind';
import { plainTitle } from './note/words';
import { inlineText, readInline } from './note/markdown';
import { fileWords } from './store/rootname';
import { parseWiki } from './note/wikilink';
import { wholeLink } from './note/syntax/link';
import { isNoteBox } from './note/model';
import { linkTitle } from './note/linkcopy';
import { DEFAULT_ROOT } from './store/filename';
import { DOOR_KEY, type DoorRef, ENDS_KEY, doorOf } from './doorkey';
import { docOf } from './dockey';
import { isViewFrame } from './viewkey';
import { isFreeFrame } from './framekey';
import { foldedAway } from './frame';
import { isPage } from './page';
import { floatKind, floatingInOrder } from './floating';

export { DOOR_KEY, type DoorRef, doorOf };

let intoPage = (): boolean => false;
/** The setting "Doors open inside the page" (a trial, off until turned on): the app says how it stands. */
export function setDoorsIntoPage(on: () => boolean): void { intoPage = on; }
export const doorsIntoPage = (): boolean => intoPage();

/**
 * The Node a door selects in a page instead of its title: the first mind map on it (a Node with branches), else its first
 * Node, else its first note box or board; in reading order. null for a mind map (its central Node is the place) and for a
 * page with none of these.
 */
export function landingOf(root: RawTopic): string | null {
  if (!isPage(root)) return null;
  const hidden = foldedAway(root); // (selecting something in a folded Boundary would open it: a change to the file)
  const floats = floatingInOrder(root).filter((t) => !hidden.has(t.id) && ['node', 'note', 'board'].includes(floatKind(t)));
  const all = [...attached(root), ...floats];
  const nodes = [...attached(root), ...floats.filter((t) => floatKind(t) === 'node')];
  return (nodes.find((t) => attached(t).length > 0) ?? nodes[0] ?? all[0])?.id ?? null;
}

/** Makes Node [t] a door to [ref] (its own children, if any, stay where they are). */
export function setDoor(t: RawTopic, ref: DoorRef): void {
  t[DOOR_KEY] = ref.seen === undefined ? { file: ref.file, id: ref.id } : { file: ref.file, id: ref.id, seen: ref.seen };
}

/** Node [t] is a plain Node again (its title and children stay). */
export function clearDoor(t: RawTopic): void {
  delete t[DOOR_KEY];
  delete t[ENDS_KEY]; // (a line to something behind it goes to the Node itself then: connectors.ts settleLines)
}

/** The doors of the sheet [root]: each door Node's id with where it leads, in the order they are drawn. */
export function doorsIn(root: RawTopic): { id: string; door: DoorRef }[] {
  const out: { id: string; door: DoorRef }[] = [];
  const visit = (t: RawTopic): void => {
    const d = doorOf(t);
    if (d) out.push({ id: t.id, door: d });
    for (const list of CHILD_LISTS) childrenIn(t, list).forEach(visit);
  };
  visit(root);
  return out;
}

/** What the hover of a door shows of the file it leads to: its title, and its first two levels (titles only). */
export interface DoorPeek {
  /** The id of the file's central Node (what a door keeps). */
  id: string;
  /** The file's title: its central Node's words ('' for an untitled one: the file's name stands in, see doorTitle). */
  title: string;
  /** [title] as it was worked out before note/words.ts, when that differs: what an older door may have seen. */
  was?: string;
  /** A page's first Node (see landingOf); left out for a mind map and an empty page. */
  landing?: string;
  /** The first level: the central Node's branches, then what floats on the space; each with its own first level. */
  items: { title: string; kids: string[] }[];
}

/** The first line of a title as plain words: no marks, no link syntax ("**Grant**" is "Grant"). */
export function plainLine(title: string): string {
  return plainTitle(title).split('\n')[0].trim();
}

/** The first line of a title as doors saw it before note/words.ts (only for [DoorPeek.was]). */
function fileLine(title: string): string {
  return inlineText(readInline(fileWords(title).split('\n')[0])).trim();
}

/** The words a Node or a note box shows in a list ('' for none). */
function wordsOf(t: RawTopic, floating: boolean): string {
  return isNoteBox(t, floating) ? linkTitle(t) : plainLine(t.title ?? '');
}

/** What a door shows of the file whose central Node is [root]. */
export function peekOf(root: RawTopic): DoorPeek {
  const item = (t: RawTopic, floating: boolean): { title: string; kids: string[] } => ({
    title: wordsOf(t, floating),
    kids: attached(t).map((k) => wordsOf(k, false)).filter((w) => w !== ''),
  });
  const items = [...attached(root).map((t) => item(t, false)), ...detachedOf(root).filter((t) => !isViewFrame(t) && !isFreeFrame(t)).map((t) => item(t, true))].filter((i) => i.title !== '' || i.kids.length > 0);
  const own = plainLine(root.title ?? '');
  const title = own === DEFAULT_ROOT ? '' : own;
  const was = fileLine(root.title ?? '');
  const landing = landingOf(root);
  return { id: root.id, title, ...(title !== '' && was !== title ? { was } : {}), ...(landing !== null ? { landing } : {}), items };
}

/** The name of a vault path without its folder and extension ("Areas/RA.forma" is "RA"). */
export function fileLabel(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** The title a door to [path] takes from the file: its central Node's words, or the file's name when it has none. */
export function doorTitle(peek: DoorPeek, path: string): string {
  return peek.title !== '' ? peek.title : fileLabel(path);
}

/** At most this many lines in the hover of a door. */
const PEEK_LINES = 14;

/** The hover text of a door: the file's title, then its first two levels as a small tree ("├ Dr J", "│  └ Paper"). */
export function peekText(peek: DoorPeek, path: string): string {
  const lines = [doorTitle(peek, path)];
  peek.items.forEach((it, i) => {
    const last = i === peek.items.length - 1;
    lines.push(`${last ? '└' : '├'} ${it.title || '…'}`);
    it.kids.forEach((k, j) => lines.push(`${last ? '   ' : '│  '}${j === it.kids.length - 1 ? '└' : '├'} ${k}`));
  });
  if (peek.items.length === 0) lines.push('(empty)');
  return lines.length > PEEK_LINES ? [...lines.slice(0, PEEK_LINES - 1), '…'].join('\n') : lines.join('\n');
}

/** How the door of Node [id] looks now: how many things are inside (null: not read yet), whether its file is lost, the hover text. */
export interface DoorLook { count: number | null; lost: boolean; tip: string }

/** The look of a door to [path] with what was read of it ([peek]; null: the file cannot be found or read; undefined: not read yet). */
export function lookOf(path: string, peek: DoorPeek | null | undefined): DoorLook {
  if (peek === undefined) return { count: null, lost: false, tip: `Open ${fileLabel(path)}` };
  if (peek === null) return { count: null, lost: true, tip: `Cannot find ${fileLabel(path)}` };
  return { count: peek.items.length, lost: false, tip: peekText(peek, path) };
}

/**
 * The new title of door [t] when the file it leads to is called [now]: the file's title when it changed since the door
 * last took it (a title typed on the door stays until then); null when nothing is to change.
 */
export function followedTitle(t: RawTopic, now: string, was?: string): string | null {
  const d = doorOf(t);
  if (!d || now === '' || d.seen === now) return null;
  // Seen as the words were worked out before: the file did not change. A title that was the file's gets the new words.
  if (was !== undefined && d.seen === was) return t.title === was ? now : '';
  return plainLine(t.title ?? '') === now ? '' : now;
}

/**
 * Takes the file's title [now] into door [t] (see followedTitle): returns true when the door changed. A door whose title
 * already says it only remembers that it saw it ('' from followedTitle).
 */
export function followTitle(t: RawTopic, now: string, was?: string): boolean {
  const next = followedTitle(t, now, was);
  const d = doorOf(t);
  if (next === null || !d) return false;
  if (next !== '') t.title = next;
  setDoor(t, { ...d, seen: now });
  return true;
}

/** Can Node [id] of the sheet [root] become a door: any Node but the central one, a note box, a free frame and part of a summary (a board's own menu has no such item). */
export function canBeDoor(root: RawTopic, id: string): boolean {
  if (id === root.id) return false;
  const t = findTopic(root, id);
  return !!t && !doorOf(t) && !docOf(t) && !isFreeFrame(t) && !isNoteBox(t, detachedOf(root).includes(t)) && !inSummary(root, id);
}

/** A link to a whole file: the name it has, the id after #^ (a door's file has it as its central Node), the words after the bar. */
export interface DoorLink { file: string; id: string | null; text: string | null }

/**
 * What the title [title] of a new Node leads to when it is one link and nothing else ("[[RA]]"), else null: a link inside a
 * sentence only mentions the file, and one to a heading or to a place in this file is no link to another file.
 */
export function doorLink(title: string): DoorLink | null {
  const l = wholeLink(title);
  if (!l) return null;
  const { file, id, sub } = parseWiki(l.target);
  return file === '' || sub !== '' ? null : { file, id, text: l.text?.trim() || null };
}

/** One step of the way up from a file through the doors that lead to it: the file, and the door in it that leads down. */
export interface UpStep { path: string; door: string }

/**
 * The way up from the file [path] (whose central Node is [rootId]): the files with a door to it, nearest last, as far up
 * as each step has one door leading to it ([parents] gives the doors to a file). [came]: the steps this tab came down
 * by (opened through doors), which come first whatever the files hold now (a door just made may not be saved yet). Stops at a loop. When the first step up
 * is not clear (several doors and none was come through), the way is empty and [choices] lists them.
 */
export function wayUp(
  path: string,
  rootId: string | null,
  parents: (path: string, rootId: string | null) => UpStep[],
  rootOf: (path: string) => string | null,
  came: readonly UpStep[] = [],
  most = 6,
): { way: UpStep[]; choices: UpStep[] } {
  const way: UpStep[] = [];
  const seen = new Set([path]);
  let at = path, id = rootId;
  for (let i = 0; i < most; i++) {
    const all = parents(at, id).filter((s) => s.path !== at);
    // The step this tab came down by wins (that file had a door here a moment ago, maybe not saved yet), then the one door there is.
    const cameBy = came.length > way.length ? came[came.length - 1 - way.length] : null;
    const pick = cameBy && cameBy.path !== at ? cameBy : all.length === 1 ? all[0] : null;
    if (!pick) return { way: way.reverse(), choices: way.length === 0 ? all : [] };
    if (seen.has(pick.path)) break;
    seen.add(pick.path);
    way.push(pick);
    at = pick.path;
    id = rootOf(at);
  }
  return { way: way.reverse(), choices: [] };
}
