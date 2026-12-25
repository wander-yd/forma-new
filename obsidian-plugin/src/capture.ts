// Quick capture: typed text becomes a topic under a branch of the master map, picked by typing @, or in Inbox; #word tags it, !1 to !3 sets its priority.
// Plain functions (the map, the text, the map file's shared document), so tests can check them; the panel is
// src/obsidian/capture.ts. The branch list and its order are src/branchpick.ts, shared with Move to….

import { type WrittenTime, takeBackTime } from './whentake';
import { RawSheet, RawTopic, attached, detachedOf, findTopic } from './xmind';
import { isPage } from './page';
import { hubOf } from './centre';
import { floatKind } from './floating';
import { belowPage } from './placement';
import { newId } from './edit';
import { type When, setWhen } from './when';
import { underReference } from './board/model';
import { setTags } from './tags';
import { type Priority, setPriority } from './board/priority';
import { mayStart } from './tokens';
import { setNote } from './note';
import { BranchItem, branchList, unfoldTo } from './branchpick';
import { type DoorFile, type ReadDoor, joinDoors } from './joined';
import { type DoorSource, DoorSheets, openFirst } from './doorsheets';
import { parseEmbedLine } from './note/syntax/embed';
import { baseName } from './attach/embed';
import { SRC_KEY } from './note/source';
import { canon } from './store/merge';
import { fileWith } from './store/fold';
import { namesMap } from './docsettle';
import type { MapStores } from './store/registry';
import type { MapStore } from './store/mapstore';

/** The branch that takes captures with no @ branch. */
export const INBOX = 'Inbox';

/**
 * The words a first line is, as a title: what the editor wrote for a heading, a list or a to-do (# , - , 1. , - [ ] )
 * and for bold, italic and highlight (** * ==) goes. A link stays as typed, as in any title.
 */
export function captureTitle(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:[-*•](?:\s+(?:\[[ xX/]\]\s*)?|$)|\d{1,2}[.)]\s+)/, '')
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
 * page (no branches) a Node standing on it, made at [at] (under what is there, at its left, when not told).
 */
export function inboxOf(root: RawTopic, at?: { x: number; y: number }): string {
  const named = (t: RawTopic): boolean => (t.title ?? '').trim().toLowerCase() === INBOX.toLowerCase();
  // The Node whose branches are the main branches: a mind map's root, a page's central Node (src/centre.ts: a map turned into a page).
  const hub = hubOf(root);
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

/**
 * The day typed in words (TD1): the time, and the text with the words still in it, for a branch that takes no time.
 * [hour]: the hour typed with it, for the Daywheel (TD2, src/planner/typedhour.ts).
 */
export interface Timed { when: When; typed: string; hour?: { hour: number; minute: number } }

/** One capture into a map: the new topic, the branch it went to, the Inbox it made (if it did), the topic as saved. */
export interface MapCapture {
  id: string;
  branchId: string;
  /** The Node's title as saved. */
  title: string;
  /** It was given the day typed in words. */
  dated: boolean;
  /** Inbox's id when this capture made it, else null. */
  made: string | null;
  /** The topic as captured (JSON), so Undo can tell whether it was changed since. */
  snapshot: string;
}

/**
 * Puts [text] under branch [branchId] (Inbox when null or no longer there; on a page never the title) as its last child; the
 * branches above it unfold. Null when nothing was typed. [at]: where a new Inbox goes on a page (map units, its middle).
 * [tags]: the ones picked with # while it was typed; [priority]: the one picked with !1 to !3 (0: none). [time]: the
 * day typed in words, which [text] is without.
 */
export function capture(root: RawTopic, text: string, branchId: string | null, at?: { x: number; y: number }, tags: string[] = [], priority: Priority = 0, time?: Timed): MapCapture | null {
  const t = captureTopic(text);
  if (!t) return null;
  setTags(t, tags);
  setPriority(t, priority);
  let target = branchId !== null && !(isPage(root) && branchId === root.id) ? findTopic(root, branchId) : null;
  let made: string | null = null;
  if (!target) {
    const hub = hubOf(root) ?? root;
    const had = attached(hub).length + detachedOf(root).length;
    target = findTopic(root, inboxOf(root, at))!;
    if (attached(hub).length + detachedOf(root).length > had) made = target.id;
  }
  target.children = { ...target.children, attached: [...attached(target), t] };
  // A Node that can have no time (under a Reference one) keeps the words, so nothing typed is lost.
  const dated = !!time && !underReference(root, t.id);
  if (time) {
    if (!dated) t.title = captureTopic(time.typed)!.title;
    else setWhen(t, time.when);
  }
  unfoldTo(root, target.id);
  return { id: t.id, branchId: target.id, title: t.title ?? '', dated, made, snapshot: asCaptured(t) };
}

/** What a captured topic says, as text. (One that went into an .md is read back from there: which line it stands on is not part of it.) */
const asCaptured = (t: RawTopic): string => {
  const { [SRC_KEY]: _line, ...said } = t;
  return canon(said);
};

/**
 * Takes capture [c] back out of [root]: the topic, and the Inbox the capture made if it is empty then. False (and
 * nothing changes) when the topic is gone or was changed since (renamed, given a note or children).
 */
export function uncapture(root: RawTopic, c: MapCapture): boolean {
  const t = findTopic(root, c.id);
  if (!t || asCaptured(t) !== c.snapshot) return false;
  const drop = (parent: RawTopic, id: string): void => {
    parent.children = { ...parent.children, attached: attached(parent).filter((x) => x.id !== id) };
  };
  const parent = findTopic(root, c.branchId);
  if (!parent || !attached(parent).some((x) => x.id === c.id)) return false;
  drop(parent, c.id);
  if (c.made === parent.id && attached(parent).length === 0) {
    const hub = hubOf(root) ?? root;
    if (attached(hub).some((x) => x.id === parent.id)) drop(hub, parent.id);
    else if (isPage(root) && detachedOf(root).some((x) => x.id === parent.id)) root.children = { ...root.children, detached: detachedOf(root).filter((x) => x.id !== parent.id) };
  }
  return true;
}

/** The `@word` being typed just before [caret] in [text] (an @ where a word may start: "me@mail.com" has none), or null. */
export function branchQuery(text: string, caret: number): { start: number; end: number; query: string } | null {
  const m = /[@＠]([^\s@＠]*)$/.exec(text.slice(0, caret));
  if (!m) return null;
  let ws = m.index;
  while (ws > 0 && !/\s/.test(text[ws - 1])) ws--;
  if (!mayStart(text.slice(ws), m.index - ws)) return null;
  return { start: m.index, end: caret, query: m[1] };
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
  const store = await stores.openWhole(path);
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

/**
 * The branches quick capture offers for the master map [master]: its own and, hung under each door, those of the file the door
 * leads to (doors behind doors too), with the path from the master map ("Academic › RA › Dr J"), as the Sprint box reads
 * them (docs/design/master-behind-doors.md §4.5, LV4e). [file] on an item says which file it lives in; the master map's own
 * have none. A file not read yet, or lost, gives nothing. The master sheet is not changed.
 */
export function doorBranches(master: DoorFile, read: ReadDoor): BranchItem[] {
  const j = joinDoors(master, read);
  return branchList(j.sheet.rootTopic, []).map((i) => {
    const home = j.home.get(i.id);
    return home !== undefined && home !== master.path ? { ...i, file: home } : i;
  });
}

/**
 * The @ list of the master map file [path] with the branches of the files behind its doors (doorBranches): the files are read
 * as saved ([src], the vault's Forma files), then joined. The master map is read from its one document. Nothing is written.
 */
export async function readDoorBranches(stores: MapStores, path: string, src: DoorSource): Promise<BranchItem[]> {
  const sheet = await withStore(stores, path, (s) => JSON.parse(JSON.stringify(s.doc.sheets[0])) as RawSheet);
  const sheets = new DoorSheets(openFirst(src, (p) => stores.sheetNow(p)), () => undefined);
  try {
    await sheets.refresh({ path, sheet });
    return doorBranches({ path, sheet }, sheets.read);
  } finally {
    sheets.close();
  }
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
 * FS4), and waits for the save. Null when nothing was typed. [mustFind]: a branch that is gone is an error, not the Inbox.
 */
export async function captureToFile(stores: MapStores, path: string, text: string, branchId: string | null, mustFind = false, tags: string[] = [], priority: Priority = 0, time?: Timed): Promise<Captured | null> {
  let r: MapCapture | null = null;
  const store = await stores.openWhole(path);
  try {
    if (store.readOnly) throw new Error(`${baseName(path)} is a read-only copy`);
    // A branch of a file behind a door that is not there any more: not into that file's Inbox, which the person did not pick.
    if (mustFind && branchId !== null && !findTopic(store.doc.sheets[0].rootTopic, branchId)) throw new Error(`that branch is not in ${baseName(path)} any more`);
    const failed = store.saver.failures;
    store.edit((doc) => {
      const root = doc.sheets[0].rootTopic;
      r = capture(root, text, branchId, undefined, tags, priority, time);
      // Into an .md that the map shows: written for there.
      const t = r && fileWith(root, r.branchId) !== null ? findTopic(root, r.id) : null;
      if (r && t) { namesMap(t, path); r.snapshot = asCaptured(t); }
      return r !== null;
    });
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

/** The title Node [id] of map file [path] has now; null: it is not there. */
export function titleNow(stores: MapStores, path: string, id: string): Promise<string | null> {
  return withStore(stores, path, (s) => { const t = findTopic(s.doc.sheets[0].rootTopic, id); return t ? t.title ?? '' : null; });
}

/** Takes the time [written] back off its Node of map file [path] (the notice's Undo); false, and nothing changes, if it was changed since. */
export async function undoTime(stores: MapStores, path: string, written: WrittenTime): Promise<boolean> {
  const store = await stores.openWhole(path);
  try {
    const failed = store.saver.failures;
    const ok = store.edit((doc) => { const t = findTopic(doc.sheets[0].rootTopic, written.id); return !!t && takeBackTime(t, written); });
    await saved(store, failed);
    return ok;
  } finally {
    stores.release(store);
  }
}

/** Takes capture [c] out of map file [path] again (the notice's Undo); false, and nothing changes, if it was changed since. */
export async function undoCapture(stores: MapStores, path: string, c: Captured): Promise<boolean> {
  const store = await stores.openWhole(path);
  try {
    const failed = store.saver.failures;
    const ok = store.edit((doc) => uncapture(doc.sheets[0].rootTopic, c.capture));
    await saved(store, failed);
    return ok;
  } finally {
    stores.release(store);
  }
}
