// Move to… another page: the selected Nodes go into a branch of another Forma file, or its Inbox (the owner's capture
// workflow: sort what was captured into branches of other pages; busy, into their Inbox). What is taken out of one map,
// how it goes into the other, and how it is put back (the notice's Undo). Only calculates: the files are written by
// store/doorfiles.ts, and the screen's part is mapview/sendpage.ts.

import { type RawSheet, type RawTopic, attached, findTopic } from './xmind';
import { parentOf, deleteTopics } from './edit';
import { topLevel } from './selection';
import { inboxOf } from './capture';
import { unfoldTo } from './branchpick';
import { endsAlong, linesOf, linesWithin } from './connectors';
import { spansOf } from './spans';
import { docOf, holdsDoc } from './dockey';
import { doorsIn } from './door';
import { hasFileKey } from './filekey';
import { isFreeFrame } from './framekey';
import { isViewBox } from './viewbox';
import { belowPage } from './placement';
import { MOVED_KEY } from './doormove';
import { fileWith } from './store/fold';
import { SIDE_KEY } from './sides';

type Json = Record<string, unknown>;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** One moved Node's old place, so that it can be put back there. */
interface Place { id: string; parent: string; list: string; index: number; topic: RawTopic }

/** What was taken out of a map to go to another: the Nodes as they stood, the lines among them, and where they were. */
export interface Sent {
  topics: RawTopic[];
  relationships: Json[];
  /** Lines from one of them to a Node that stays: they go with the move, and come back with Undo. */
  cut: Json[];
  places: Place[];
  /** The Boundaries of the Nodes' parents before and after: removing Nodes changes them. */
  frames: { parent: string; before: Json[]; after?: Json[] }[];
}

/**
 * The selected Nodes that would go: the top ones only (their children come along). The central Node, pictures, files and
 * Boundaries with a size of their own stay, as for Move to… a branch of this map.
 */
export function sendable(root: RawTopic, ids: readonly string[]): string[] {
  return topLevel(root, [...ids]).filter((id) => { const t = findTopic(root, id); return !!t && !hasFileKey(t) && !isFreeFrame(t); });
}

/** Why the Nodes [ids] cannot go to the page [path], in words for the user; null when they can. */
export function sendRefusal(root: RawTopic, ids: readonly string[], path: string): string | null {
  for (const id of ids) {
    const t = findTopic(root, id), at = parentOf(root, id);
    if (!t || !at) return 'it is not there any more';
    if (at.list === 'summary' || spansOf(at.parent).some((s) => s.topic !== null && s.ids.includes(id))) return 'a Summary is about these Nodes. Drag them away from it first';
    if (isViewBox(t)) return 'a box that shows other Nodes cannot go to another page';
    if (docOf(t) !== null || holdsDoc(t) || fileWith(root, id) !== null) return 'the words of these Nodes are in a Markdown file. Bring them back into this map first';
    if (doorsIn(t).some((d) => d.door.file === path)) return 'they hold a door to that page';
  }
  return null;
}

/** Takes the selected Nodes [picked] that would go ([sendable]) out of [sheet], with the lines among them. */
export function takeToSend(sheet: RawSheet, picked: readonly string[]): Sent {
  const root = sheet.rootTopic;
  // (A Node picked together with one above it goes inside that one, once.)
  const ids = sendable(root, picked);
  // Where each stands, in the order the lists have them, before anything is taken out.
  const places: Place[] = ids.map((id) => {
    const at = parentOf(root, id)!;
    const t = (at.parent.children![at.list] as RawTopic[])[at.index];
    return { id, parent: at.parent.id, list: at.list, index: at.index, topic: clone(t) };
  });
  const parents = [...new Set(places.map((p) => p.parent))];
  const before = new Map(parents.map((p) => [p, clone((findTopic(root, p)!.boundaries as Json[] | undefined) ?? [])]));
  const inside = endsAlong(places.map((p) => p.topic));
  const relationships = clone(linesWithin(sheet, inside));
  const lines = new Set(linesWithin(sheet, inside));
  const crossing = linesOf(sheet).filter((r) => !lines.has(r) && (inside.has(r.end1Id as string) || inside.has(r.end2Id as string)));
  const cut = clone(crossing);
  const gone = new Set<unknown>([...lines, ...crossing]);
  if (gone.size > 0) sheet.relationships = (sheet.relationships as Json[]).filter((r) => !gone.has(r));
  deleteTopics(root, ids);
  const frames = parents.filter((parent) => before.get(parent)!.length > 0).map((parent) => ({ parent, before: before.get(parent)! }));
  return { topics: places.map((p) => clone(p.topic)), relationships, cut, places, frames };
}

/** Notes what the Boundaries are once the move is done and [sheet] is settled: Undo puts them back only over that. */
export function noteFrames(sheet: RawSheet, sent: Sent): void {
  for (const f of sent.frames) {
    const now = findTopic(sheet.rootTopic, f.parent)?.boundaries as Json[] | undefined;
    f.after = now ? clone(now) : undefined;
  }
}

/** What [sheet] got: the Nodes as they stand there now, and the Inbox it had to make for them. */
export interface Received {
  ids: string[];
  topics: RawTopic[];
  inbox: string | null;
  /** The lines to them and that Inbox as they were once written (store/doorfiles.ts): Undo looks for a change since. */
  lines?: string;
  inboxAs?: string;
}

/**
 * Puts what was [sent] at the end of Node [branch] of [sheet], or of its Inbox (null, or a branch that is gone: null
 * back, nothing changed). The branches above unfold. A Node that stood by itself takes its place under the branch.
 */
export function receive(sheet: RawSheet, branch: string | null, sent: Sent): Received | null {
  const root = sheet.rootTopic;
  let target = branch === null ? null : findTopic(root, branch);
  if (branch !== null && !target) return null;
  let inbox: string | null = null;
  if (!target) {
    const had = new Set(allIds(root));
    target = findTopic(root, inboxOf(root, belowPage(root)))!;
    if (!had.has(target.id)) inbox = target.id;
  }
  const topics = sent.topics.map((t) => {
    const k = clone(t);
    delete k.position;
    delete k.growSide;
    delete k[SIDE_KEY];
    delete k[MOVED_KEY]; // (it was a branch of a door in the map it left, not here)
    return k;
  });
  target.children = { ...target.children, attached: [...attached(target), ...topics] };
  if (sent.relationships.length > 0) sheet.relationships = [...((sheet.relationships as Json[] | undefined) ?? []), ...clone(sent.relationships)];
  unfoldTo(root, target.id);
  return { ids: topics.map((t) => t.id), topics: clone(topics), inbox };
}

/** Every id from [t] down. */
function allIds(t: RawTopic): string[] {
  return [t.id, ...Object.values(t.children ?? {}).flatMap((l) => (Array.isArray(l) ? (l as RawTopic[]).flatMap(allIds) : []))];
}

/**
 * The Boundaries of [parent] as they were [before] the move, where nothing changed them since the move left them as
 * [after]: what was changed, added or removed since stays as it is.
 */
function giveFrames(parent: RawTopic, before: Json[], after: Json[] | undefined): void {
  const now = parent.boundaries as Json[] | undefined;
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  if (same(now, after)) { parent.boundaries = clone(before); return; }
  const was = new Map(before.map((f) => [f.id, f])), left = new Map((after ?? []).map((f) => [f.id, f]));
  const have = new Set((now ?? []).map((f) => f.id));
  parent.boundaries = clone([
    ...(now ?? []).map((f) => (same(f, left.get(f.id)) ? was.get(f.id) ?? f : f)),
    ...before.filter((f) => !left.has(f.id) && !have.has(f.id)), // taken away by the move
  ]);
}

/**
 * Puts what was [sent] back where it stood in [sheet] (Undo). False, and nothing changes, when a place it needs is gone
 * or one of the Nodes is there already.
 */
export function giveBack(sheet: RawSheet, sent: Sent): boolean {
  const root = sheet.rootTopic;
  const have = new Set(allIds(root));
  if (sent.places.some((p) => !have.has(p.parent)) || sent.topics.flatMap(allIds).some((id) => have.has(id))) return false;
  // Lowest place first, so that each index counts the ones put back before it.
  for (const p of [...sent.places].sort((a, b) => a.index - b.index)) {
    const parent = findTopic(root, p.parent)!;
    parent.children ??= {};
    const list = ((parent.children as Record<string, RawTopic[]>)[p.list] ??= []);
    list.splice(Math.min(p.index, list.length), 0, clone(p.topic));
  }
  for (const f of sent.frames) giveFrames(findTopic(root, f.parent)!, f.before, f.after);
  const lines = [...sent.relationships, ...sent.cut];
  if (lines.length > 0) sheet.relationships = [...((sheet.relationships as Json[] | undefined) ?? []), ...clone(lines)];
  return true;
}
