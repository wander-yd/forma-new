// Quick capture: typed text becomes a topic under a branch of the master map, picked by typing #, or in Inbox.
// Plain functions (the map, the text, a Files store), so tests can check them; the panel is
// src/obsidian/capture.ts. The branch list and its order are src/branchpick.ts, shared with Move to….

import { RawTopic, attached, findTopic } from './xmind';
import { newId } from './edit';
import { setNote } from './note';
import { BranchItem, branchList, unfoldTo } from './branchpick';
import { readMap, writeMap } from './forma';
import { parseEmbedLine } from './note/syntax/embed';
import { baseName } from './attach/embed';
import type { Files } from './core/files';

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

/** The id of the Inbox main branch (any case), made at the end of the main branches if there is none. */
export function inboxOf(root: RawTopic): string {
  const found = attached(root).find((t) => (t.title ?? '').trim().toLowerCase() === INBOX.toLowerCase());
  if (found) return found.id;
  const inbox: RawTopic = { id: newId(), title: INBOX };
  root.children = { ...root.children, attached: [...attached(root), inbox] };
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
 * Puts [text] under branch [branchId] (Inbox when null or no longer there) as its last child; the branches above
 * it unfold. Null when nothing was typed.
 */
export function capture(root: RawTopic, text: string, branchId: string | null): MapCapture | null {
  const t = captureTopic(text);
  if (!t) return null;
  let target = branchId !== null ? findTopic(root, branchId) : null;
  let made: string | null = null;
  if (!target) {
    const had = attached(root).length;
    target = findTopic(root, inboxOf(root))!;
    if (attached(root).length > had) made = target.id;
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
  if (c.made === parent.id && attached(parent).length === 0 && attached(root).some((x) => x.id === parent.id)) drop(root, parent.id);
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

const extOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1).toLowerCase();

/** The branches of the map in file [path], as Move to… lists them. */
export async function readBranches(files: Files, path: string): Promise<BranchItem[]> {
  return branchList(readMap(await files.readBytes(path)).sheets[0].rootTopic, []);
}

/** What a capture to a file did, to say where it went and to undo it. */
export interface Captured {
  id: string;
  /** The branch's whole path: "Life › Health". */
  path: string;
  before: Uint8Array;
  after: Uint8Array;
}

/** Captures [text] into the map file [path] (not open in a view). Null when nothing was typed. */
export async function captureToFile(files: Files, path: string, text: string, branchId: string | null): Promise<Captured | null> {
  const before = await files.readBytes(path);
  const doc = readMap(before);
  const root = doc.sheets[0].rootTopic;
  const r = capture(root, text, branchId);
  if (!r) return null;
  const after = writeMap(doc, extOf(path));
  await files.writeBytes(path, after);
  const item = branchList(root, []).find((i) => i.id === r.branchId);
  return { id: r.id, path: item?.path ?? INBOX, before, after };
}

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Undoes capture [c] in file [path]: the old bytes go back, but only if nothing changed the file since. */
export async function undoCapture(files: Files, path: string, c: Captured): Promise<boolean> {
  if (!same(await files.readBytes(path), c.after)) return false;
  await files.writeBytes(path, c.before);
  return true;
}
