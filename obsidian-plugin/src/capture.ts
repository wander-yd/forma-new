// Quick capture: typed text becomes a topic under a branch of the master map, picked by typing #, or in Inbox.
// Plain functions (the map, the text, the map file's shared document), so tests can check them; the panel is
// src/obsidian/capture.ts. The branch list and its order are src/branchpick.ts, shared with Move to….

import { RawTopic, attached, detachedOf, findTopic } from './xmind';
import { isPage } from './page';
import { soleCentre } from './mapcentre';
import { floatKind } from './floating';
import { belowPage } from './placement';
import { newId } from './edit';
import { setNote } from './note';
import { BranchItem, branchList, unfoldTo } from './branchpick';
import { parseEmbedLine } from './note/syntax/embed';
import { baseName } from './attach/embed';
import type { MapStores } from './store/registry';
import type { MapStore } from './store/mapstore';

/** The branch that takes captures with no # branch. */
export const INBOX = 'Inbox';

/**
 * The words a first line is, as a title: what the editor wrote for a heading, a list or a to-do (# , - , 1. , - [ ] )
 * and for bold, italic and highlight (** * ==) goes. A link stays as typed, as in any title.
 */
export function captureTitle(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:[-*•](?:\s+(?:\[[ xX]\]\s*)?|$)|\d{1,2}[.)]\s+)/, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/==(.+?)==/g, '$1')
    .replace(/(\\)?<\/?mark(?:\s[^<>]*)?>/gi, (tag: string, esc?: string) => (esc ? tag : ''))
    .replace(/(^|\s)\*(\S(?:.*?\S)?)\*(?=\s|$)/g, '$1$2')
    .trim();
}

/**
 * A topic for [text]: its first line is the title, the rest its note. Blank lines at either end go. Null if empty.
 * When the first line is a picture or file (![[...]]) there are no words to be the title: its name is, and the line
 * stays in the note.
 */
export function captureTopic(text: string): RawTopic | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  // Lines with nothing to read at the start (blank, or only the marks of an empty list item or to-do) are no title.
  const empty = (l: string): boolean => l.trim() === '' || (parseEmbedLine(l) === null && captureTitle(l) === '');
  while (lines.length && empty(lines[0])) lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (lines.length === 0) return null;
  const embed = parseEmbedLine(lines[0]);
  const t: RawTopic = { id: newId(), title: embed ? baseName(embed.target).replace(/\.[^.]*$/, '') : captureTitle(lines[0]) };
  setNote(t, lines.slice(embed ? 0 : 1).join('\n'));
  return t;
}

/**
 * The id of the Inbox (any case): a main branch of a mind map, made at the end of the main branches if there is none; on a
 * page (no branches) a Node standing on it, made at [at] (under what is there, at its left, when not told); on a page with
 * one mind-map centre a main branch of the centre.
 */
export function inboxOf(root: RawTopic, at?: { x: number; y: number }): string {
  const named = (t: RawTopic): boolean => (t.title ?? '').trim().toLowerCase() === INBOX.toLowerCase();
  // A page with one mind-map centre (src/mapcentre.ts): a main branch of the centre, as on the mind map it came from.
  const hub = isPage(root) ? soleCentre(root) ?? null : root;
  if (!hub) {
    const found = detachedOf(root).find((t) => named(t) && floatKind(t) === 'node');
    if (found) return found.id;
    const inbox: RawTopic = { id: newId(), title: INBOX, position: at ?? belowPage(root) };
    root.children = { ...root.children, detached: [...detachedOf(root), inbox] };
    return inbox.id;
  }
  const found = attached(hub).find(named);
  if (found) return found.id;
  const inbox: RawTopic = { id: newId(), title: INBOX };
  hub.children = { ...hub.children, attached: [...attached(hub), inbox] };
  return inbox.id;
}

/** One capture into a map: the new topic, the branch it went to, the Inbox it made (if it did), the topic as saved. */
export interface MapCapture {
  id: string;
  branchId: string;
  /** Inbox's id when this capture made it, else null. */
  made: string | null;
  /** The topic as captured (JSON), so Undo can tell whether it was changed since. */
  snapshot: string;
}

/**
 * Puts [text] under branch [branchId] (Inbox when null or no longer there; on a page never the title) as its last child; the
 * branches above it unfold. Null when nothing was typed. [at]: where a new Inbox goes on a page (map units, its middle).
 */
export function capture(root: RawTopic, text: string, branchId: string | null, at?: { x: number; y: number }): MapCapture | null {
  const t = captureTopic(text);
  if (!t) return null;
  let target = branchId !== null && !(isPage(root) && branchId === root.id) ? findTopic(root, branchId) : null;
  let made: string | null = null;
  if (!target) {
    const hub = soleCentre(root);
    const count = (): number => attached(root).length + detachedOf(root).length + (hub ? attached(hub).length : 0);
    const had = count();
    target = findTopic(root, inboxOf(root, at))!;
    if (count() > had) made = target.id;
  }
  target.children = { ...target.children, attached: [...attached(target), t] };
  unfoldTo(root, target.id);
  return { id: t.id, branchId: target.id, made, snapshot: JSON.stringify(t) };
}

/**
 * Takes capture [c] back out of [root]: the topic, and the Inbox the capture made if it is empty then. False (and
 * nothing changes) when the topic is gone or was changed since (renamed, given a note or children).
 */
export function uncapture(root: RawTopic, c: MapCapture): boolean {
  const t = findTopic(root, c.id);
  if (!t || JSON.stringify(t) !== c.snapshot) return false;
  const drop = (parent: RawTopic, id: string): void => {
    parent.children = { ...parent.children, attached: attached(parent).filter((x) => x.id !== id) };
  };
  const parent = findTopic(root, c.branchId);
  if (!parent || !attached(parent).some((x) => x.id === c.id)) return false;
  drop(parent, c.id);
  if (c.made === parent.id && attached(parent).length === 0) {
    const hub = soleCentre(root);
    if (attached(root).some((x) => x.id === parent.id)) drop(root, parent.id);
    else if (hub && attached(hub).some((x) => x.id === parent.id)) drop(hub, parent.id);
    else if (isPage(root) && detachedOf(root).some((x) => x.id === parent.id)) root.children = { ...root.children, detached: detachedOf(root).filter((x) => x.id !== parent.id) };
  }
  return true;
}

/** The `#word` being typed just before [caret] in [text] (a # at the start or after a space), or null. */
export function hashQuery(text: string, caret: number): { start: number; end: number; query: string } | null {
  const m = /(^|\s)#([^\s#]*)$/.exec(text.slice(0, caret));
  if (!m) return null;
  const start = m.index + m[1].length;
  return { start, end: caret, query: m[2] };
}

/** [text] without its characters [start, end) and one space they leave doubled; where the caret goes then. */
export function removeToken(text: string, start: number, end: number): { text: string; caret: number } {
  let before = text.slice(0, start), after = text.slice(end);
  if (after.startsWith(' ') && (before === '' || before.endsWith(' ') || before.endsWith('\n'))) after = after.slice(1);
  else if (after === '' && before.endsWith(' ')) before = before.slice(0, -1);
  return { text: before + after, caret: before.length };
}

/** Runs [f] on the shared document of the map file [path] (read from the file when no view has it open). */
async function withStore<T>(stores: MapStores, path: string, f: (store: MapStore) => T): Promise<T> {
  const store = await stores.open(path);
  try {
    return f(store);
  } finally {
    stores.release(store);
  }
}

/** The branches of the map in file [path], as Move to… lists them. */
export function readBranches(stores: MapStores, path: string): Promise<BranchItem[]> {
  return withStore(stores, path, (s) => branchList(s.doc.sheets[0].rootTopic, []));
}

/** What a capture into a map that is not open did, to say where it went and to undo it. */
export interface Captured {
  id: string;
  /** The branch's whole path: "Life › Health". */
  path: string;
  capture: MapCapture;
}

/**
 * Captures [text] into the map file [path] when no view shows it, through its one document (docs/design/file-sync.md
 * FS4), and waits for the save. Null when nothing was typed.
 */
export async function captureToFile(stores: MapStores, path: string, text: string, branchId: string | null): Promise<Captured | null> {
  let r: MapCapture | null = null;
  const store = await stores.open(path);
  try {
    const failed = store.saver.failures;
    store.edit((doc) => (r = capture(doc.sheets[0].rootTopic, text, branchId)) !== null);
    const done = r as MapCapture | null;
    if (!done) return null;
    await saved(store, failed);
    const item = branchList(store.doc.sheets[0].rootTopic, []).find((i) => i.id === done.branchId);
    return { id: done.id, path: item?.path ?? INBOX, capture: done };
  } finally {
    stores.release(store);
  }
}

/** Waits for [store]'s saves; throws when one failed since it had [failed] failures (the file did not get the edit). */
async function saved(store: MapStore, failed: number): Promise<void> {
  await store.idle();
  if (store.saver.failures > failed) throw new Error('the map could not be saved');
}

/** Takes capture [c] out of map file [path] again (the notice's Undo); false, and nothing changes, if it was changed since. */
export async function undoCapture(stores: MapStores, path: string, c: Captured): Promise<boolean> {
  const store = await stores.open(path);
  try {
    const failed = store.saver.failures;
    const ok = store.edit((doc) => uncapture(doc.sheets[0].rootTopic, c.capture));
    await saved(store, failed);
    return ok;
  } finally {
    stores.release(store);
  }
}
