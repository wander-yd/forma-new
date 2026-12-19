// Moving a branch to its own Forma file and back (design docs/design/map-levels.md, LV3; option B, owner's choice
// 2026-12-18). "Move to its own file": the branches of a Node (its attached children) go into a new file whose central
// Node has the Node's title, and the Node stays where it is as a door to that file (map-levels.md §7: the moved Nodes
// keep their ids, so links to them find them in the new file; the door keeps the Node's own id, note and task).
// "Bring back into this map" does the reverse. Making a door to a file that exists puts the Node's own branches at the
// end of that file first (§4 B, the RA case), so nothing is dropped. Only calculates: the files are written by
// mapview/doors.ts.

import type { RawSheet, RawTopic, XmindDoc } from './xmind';
import { attached, detachedOf, findTopic } from './xmind';
import { doorOf } from './door';
import { isNoteBox } from './note/model';
import { KANBAN_KEY } from './board/display';
import { isSprintBox } from './sprintboxkey';
import { hasFileKey } from './filekey';
import { SPRINTS_KEY } from './sprint/model';

type Json = Record<string, unknown>;

/** What goes to another file with a Node's branches: the branches, and the relationships between Nodes inside them. */
export interface Branches { topics: RawTopic[]; relationships: Json[] }

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Every Node from [t] down (itself too), whatever list it is in. */
function* every(t: RawTopic): Generator<RawTopic> {
  yield t;
  for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) for (const k of list as RawTopic[]) yield* every(k);
}

/** The ids of every Node in [topics] and below. */
export function idsIn(topics: readonly RawTopic[]): Set<string> {
  const out = new Set<string>();
  for (const t of topics) for (const d of every(t)) out.add(d.id);
  return out;
}

/** The Nodes from the central Node [root] down to Node [id] (both included), or null when it is not there. */
function pathTo(root: RawTopic, id: string): RawTopic[] | null {
  if (root.id === id) return [root];
  for (const k of [...attached(root), ...detachedOf(root)]) {
    const p = pathTo(k, id);
    if (p) return [root, ...p];
  }
  return null;
}

/** Has [t] XMind boundaries or summaries over its children? */
function hasSpans(t: RawTopic): boolean {
  const filled = (v: unknown): boolean => Array.isArray(v) && v.length > 0;
  return filled(t.boundaries) || filled(t.summaries) || filled(t.children?.summary);
}

/**
 * Can Node [id] go to its own file: a Node with branches that is not the central Node, a door, a note box, a picture,
 * a Sprint box, a board or part of one (a board's lanes and cards stay with their board).
 */
export function canMoveOut(root: RawTopic, id: string): boolean {
  const path = pathTo(root, id);
  if (!path || path.length < 2) return false;
  const t = path[path.length - 1];
  if (attached(t).length === 0 || doorOf(t) || hasFileKey(t) || isSprintBox(t)) return false;
  if (isNoteBox(t, detachedOf(root).includes(t))) return false;
  // XMind boundaries and summaries span its children by position: they cannot stay behind nor go alone.
  if (hasSpans(t)) return false;
  return !path.some((p) => p[KANBAN_KEY] !== undefined);
}

/** A copy of Node [id]'s branches and the relationships inside them (what a move would take), or null without the Node. */
export function branchesOf(sheet: RawSheet, id: string): Branches | null {
  const t = findTopic(sheet.rootTopic, id);
  if (!t) return null;
  const inside = idsIn(attached(t));
  const rels = ((sheet.relationships as Json[] | undefined) ?? []).filter((r) => inside.has(r.end1Id as string) && inside.has(r.end2Id as string));
  return clone({ topics: attached(t), relationships: rels });
}

/**
 * Takes Node [id]'s branches out of [sheet] (they and the relationships inside them leave; the Node keeps an empty list,
 * so that bringing them back puts every key where it was). Returns what was taken, null when the Node is not there.
 */
export function takeBranches(sheet: RawSheet, id: string): Branches | null {
  const t = findTopic(sheet.rootTopic, id);
  if (!t) return null;
  const topics = attached(t);
  const inside = idsIn(topics);
  const all = (sheet.relationships as Json[] | undefined) ?? [];
  const relationships = all.filter((r) => inside.has(r.end1Id as string) && inside.has(r.end2Id as string));
  if (relationships.length > 0) sheet.relationships = all.filter((r) => !relationships.includes(r));
  if (t.children?.attached) t.children.attached = [];
  return { topics, relationships };
}

/** Adds [b]'s branches at the end of Node [t]'s branches, and its relationships to [sheet]. */
function addTo(sheet: RawSheet, t: RawTopic, b: Branches): void {
  t.children ??= {};
  t.children.attached = [...(t.children.attached ?? []), ...b.topics];
  if (b.relationships.length > 0) sheet.relationships = [...((sheet.relationships as Json[] | undefined) ?? []), ...b.relationships];
}

/**
 * The new file for "Move to its own file": [base] (a new, empty Forma mind map) with its central Node called [title]
 * and holding the branches [b].
 */
export function fileWith(base: XmindDoc, title: string, b: Branches): XmindDoc {
  const sheet = base.sheets[0];
  sheet.rootTopic.title = title;
  addTo(sheet, sheet.rootTopic, b);
  return base;
}

/** Puts the branches [b] at the end of [sheet]'s central Node (a door made to a file that exists: the Node's own branches go there). */
export function addBranches(sheet: RawSheet, b: Branches): void {
  addTo(sheet, sheet.rootTopic, b);
}

/**
 * Takes the Nodes [ids] out of [sheet] wherever they are now (an undo of a move takes them back from the other file),
 * with the relationships inside them. Returns them in the order of [ids]; one that is gone is left out.
 */
export function takeByIds(sheet: RawSheet, ids: readonly string[]): Branches {
  const topics: RawTopic[] = [];
  for (const id of ids) {
    const p = pathTo(sheet.rootTopic, id);
    if (!p || p.length < 2) continue;
    const parent = p[p.length - 2], t = p[p.length - 1];
    for (const list of Object.values(parent.children ?? {})) {
      if (!Array.isArray(list)) continue;
      const i = (list as RawTopic[]).indexOf(t);
      if (i >= 0) { list.splice(i, 1); break; }
    }
    topics.push(t);
  }
  const inside = idsIn(topics);
  const all = (sheet.relationships as Json[] | undefined) ?? [];
  const relationships = all.filter((r) => inside.has(r.end1Id as string) && inside.has(r.end2Id as string));
  if (relationships.length > 0) sheet.relationships = all.filter((r) => !relationships.includes(r));
  return { topics, relationships };
}

/** Is there nothing on [sheet] but its central Node (no branch, nothing floating)? */
export function isEmptyFile(sheet: RawSheet): boolean {
  return attached(sheet.rootTopic).length === 0 && detachedOf(sheet.rootTopic).length === 0;
}

/** The ids that both [sheet] and the file [file] have below their central Nodes: what bringing it back would have twice. */
export function sharedIds(sheet: RawSheet, file: RawSheet): string[] {
  const here = idsIn([sheet.rootTopic]);
  return [...idsIn([...attached(file.rootTopic), ...detachedOf(file.rootTopic)])].filter((id) => here.has(id));
}

/**
 * "Bring back into this map": what the file [file] holds goes into door [id] of [sheet], and the door is a plain Node
 * again. The central Node's branches go under the Node (after any it has of its own), what floats on that file floats
 * here (at the same place), its relationships and Sprints come too (a Sprint this map has already is not added twice),
 * and a note on its central Node goes to the Node when the Node has none. [file] is used, not copied. False when Node
 * [id] is no door.
 */
export function bringIn(sheet: RawSheet, id: string, file: RawSheet): boolean {
  const t = findTopic(sheet.rootTopic, id);
  if (!t || !doorOf(t)) return false;
  const fr = file.rootTopic;
  // Only relationships whose two ends come too (one to the file's central Node would point at nothing here).
  const come = idsIn([...attached(fr), ...detachedOf(fr)]);
  const rels = ((file.relationships as Json[] | undefined) ?? []).filter((r) => come.has(r.end1Id as string) && come.has(r.end2Id as string));
  addTo(sheet, t, { topics: attached(fr), relationships: rels });
  const floating = detachedOf(fr);
  if (floating.length > 0) {
    sheet.rootTopic.children ??= {};
    sheet.rootTopic.children.detached = [...detachedOf(sheet.rootTopic), ...floating];
  }
  const theirs = Array.isArray(file[SPRINTS_KEY]) ? (file[SPRINTS_KEY] as Json[]) : [];
  if (theirs.length > 0) {
    const mine = Array.isArray(sheet[SPRINTS_KEY]) ? (sheet[SPRINTS_KEY] as Json[]) : [];
    const have = new Set(mine.map((s) => s.id));
    const add = theirs.filter((s) => !have.has(s.id));
    if (add.length > 0) sheet[SPRINTS_KEY] = [...mine, ...add];
  }
  if (fr.notes !== undefined && t.notes === undefined) t.notes = fr.notes;
  delete t.formaDoor;
  return true;
}
