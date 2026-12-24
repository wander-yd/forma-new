// The joined read of the master map (docs/design/master-behind-doors.md §4-§5, LV4a): files reached from the master map
// through doors count as part of it (owner, 2026-12-18). Sprint, boards and capture read a copy of the master sheet in
// which each door has its file's first level hung under it (the central Node's branches, then what floats on it; on a
// page, what stands on the page), doors behind doors too, and a table saying which file each Node lives in. Changes are
// never made in that copy: each goes to the Node's own file through its own MapStore (LV4c). The copy is frozen and
// cannot be turned into text, so no save can write it: saving it would put every Node behind a door into the master
// map as a second copy, which is what the owner does not want. Only calculates.
//
// What is followed (§4.2): from the master map, every door in drawing order (branches, then floating), depth first; a
// file already on the way (the master map, a loop, a second door to one file; paths compared without case) is not followed again; nor a door under
// Reference material, in a Sprint box or on a picture (Sprint does not read those places). A Node whose id was already
// met in another file (a sync merge, a copied file) is shown once, where it was met first, and listed in [dupes].

import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from './xmind';
import { type DoorRef, doorOf } from './doorkey';
import { isLeafTask, isReference, manualOf, rolledStatus, setManual, setStatus } from './board/model';
import { isViewBox } from './viewbox';
import { hasFileKey } from './filekey';
import { isPage } from './page';
import { isCentre } from './centre';
import { isNoteBox } from './note/model';
import { floatingInOrder } from './floating';
import { fileLabel } from './door';
import { keptOf } from './note/keep';
import { isViewFrame } from './viewkey';
import { docOf, openOf } from './dockey';
import { isFreeFrame } from './framekey';

/** A file a door leads to, as read: its vault path (where it is now) and its sheet (the first). */
export interface DoorFile { path: string; sheet: RawSheet }

/** Reads the file door [d] leads to: null when it cannot be found or read, undefined when it is not read yet. */
export type ReadDoor = (d: DoorRef) => DoorFile | null | undefined;

/**
 * What became of a door: its file hung under it ('joined'); its file already on the way, so hung elsewhere or nowhere
 * ('again': the master map, a loop, a second door to one file); its file lost ('lost'); not read yet ('unread').
 */
export interface DoorState { door: string; file: string; path?: string; state: 'joined' | 'again' | 'lost' | 'unread' }

/** Where a Node hung under a door sits in its own file [path]: under Node [parent] there, in its [list]. */
export interface Hung { path: string; parent: string; list: 'attached' | 'detached' }

export interface Joined {
  /** The master sheet with the doors' files hung under them. Frozen; never saved (JSON.stringify of it throws). */
  sheet: RawSheet;
  /** Every Node of [sheet] (the central Node too), and every card a note box keeps (formaKeep), to the vault path of the file it lives in. */
  home: ReadonlyMap<string, string>;
  /** The files joined: the master map first, then in the order reached. */
  files: readonly string[];
  /** Each door met where doors are followed, in the order met. */
  doors: readonly DoorState[];
  /** An id met in two files: shown where it was met [first] (the first reached in drawing order, design §7; X3 is the root fix), left out where it was met again ([also]); what is under that copy stays, moved up to the nearest Node shown. */
  dupes: readonly { id: string; first: string; also: string }[];
  /**
   * The note boxes of the files behind doors. They are not hung under the door but float on the joined sheet's central
   * Node (after the master map's own floating things), as in their own file, so every rule that tells a note box by its
   * floating (isNoteAt) still does: they are no Nodes to add to a Sprint and no subtasks, and the cards they keep still count.
   */
  notes: ReadonlySet<string>;
  /**
   * Where each Node hung under a door sits in its own file (LV4c): the Node it is under there (the file's central Node, or
   * on a page the central Node kept there) and in which list. A change that takes it from under the door, or puts one
   * beside it, is written there.
   */
  hung: ReadonlyMap<string, Hung>;
  /**
   * The doors that are leaves in this file, with their file's tasks hung under them here. A status set on such a door by
   * hand (Status, a hover key, a board drag) is kept as its `manual` as well as its own status (cardedits statusOn), so
   * it wins over its file's tasks once they hang under it; with none, it follows them (LV4e part 2). keepDoorStatus
   * keeps the two together on a write through this read.
   */
  leafDoors: ReadonlySet<string>;
  /** The Nodes whose title is in an .md that their file shows (docs/design/embedded-markdown.md, EM7), with its path: their links and pictures lead from there. */
  words: ReadonlyMap<string, string>;
  /** The .md files behind the doors whose Nodes are not here: not there, or not readable. */
  missing: readonly string[];
}

/**
 * The first level of a file whose central Node is [root]: its branches, then what floats on it in the order the map shows
 * it (top to bottom). On a page, what stands on it, a central Node kept there giving its branches in its place (and
 * branches an old Forma put on the page's title first, as the Sprint walk reads them). Not a view box: it only shows
 * Nodes that are here already. Nor a free frame.
 */
// The page's central Node itself is left out, as the Sprint walk leaves it out (sprint/cards.ts visits): it stands for the
// file, as the door does.
export function firstLevel(root: RawTopic): RawTopic[] {
  const floating = floatingInOrder(root).filter((f) => !isViewFrame(f) && !isFreeFrame(f));
  return [...attached(root), ...(isPage(root) ? floating.flatMap((f) => (isCentre(f) ? attached(f) : [f])) : floating)];
}

const joinedSheets = new WeakSet<object>();

/** Is [sheet] a joined read (never to be saved)? */
export function isJoined(sheet: unknown): boolean {
  return typeof sheet === 'object' && sheet !== null && joinedSheets.has(sheet);
}

const NEVER_SAVED = 'The joined read of the master map is never saved: change the Node in its own file (docs/design/master-behind-doors.md §5)';

/** A plain copy of a value read from a file (JSON data only). */
const copyOf = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function freeze(v: unknown): void {
  if (typeof v !== 'object' || v === null || Object.isFrozen(v)) return;
  Object.freeze(v);
  for (const k of Object.keys(v)) freeze((v as Record<string, unknown>)[k]);
}

/** Gives [t] its attached list (a copy has none when it had no children). */
function attachedList(t: RawTopic): RawTopic[] {
  t.children ??= {};
  t.children.attached ??= [];
  return t.children.attached;
}

/**
 * The joined read of [master] (the master map's path and sheet), reading the files behind its doors with [read]. The
 * sheets given are not changed: the result is a copy.
 */
export function joinDoors(master: DoorFile, read: ReadDoor): Joined {
  const sheet = copyOf(master.sheet);
  const files = [master.path];
  // A vault's paths are compared without case (a file differs from another by more than case: store/doorfiles.ts).
  const key = (path: string): string => path.toLowerCase();
  const on = new Set([key(master.path)]);
  /** Note boxes of the files behind doors, already walked: they float on the joined sheet once the walk is done. */
  const lifted: RawTopic[] = [];
  const doors: DoorState[] = [];
  const dupes: { id: string; first: string; also: string }[] = [];
  const notes = new Set<string>();
  const hung = new Map<string, Hung>();
  const leafDoors = new Set<string>();
  const words = new Map<string, string>(), missing = new Set<string>(), opened = new Set<string>();

  /** The Nodes walked so far, by id, with their file: what tells a Node met again in another file. */
  const nodes = new Map<string, string>();
  /** The cards note boxes keep (formaKeep), by id, with the note's file: in the home table, but never what drops a Node. */
  const kept = new Map<string, string>();

  /**
   * Walks the copied Node [t] of file [path] and gives what stands in its place: [t] itself; or, when its id lives in
   * another file already (met there first), only what is under it, walked the same way, so a Node only this file has is
   * not lost with it (it moves up to the nearest Node shown; under a copy that floats on the space it floats there,
   * where a leaf with a note reads as a note box: rare, ids in two files only, X3 is the root fix). [md]: the .md its title is in.
   */
  const visit = (t: RawTopic, path: string, follow: boolean, md: string | null = null): RawTopic[] => {
    const first = nodes.get(t.id);
    const again = first !== undefined && first !== path;
    if (again) dupes.push({ id: t.id, first, also: path });
    else {
      if (first === undefined) nodes.set(t.id, path);
      if (md !== null) words.set(t.id, md);
      // A card folded into a note box (its formaKeep record) is a card of the Sprint too: it lives in the note's file.
      for (const line of keptOf(t)?.lines ?? []) if (!kept.has(line.id)) kept.set(line.id, path);
    }
    const doc = docOf(t);
    if (doc && openOf(t)) opened.add(doc.file); // (a file is shown once in a map: another Node that names it has none of its words)
    else if (doc && doc.view !== 'note' && path !== master.path) missing.add(doc.file);
    const goes = follow && !isReference(t) && !isViewBox(t) && !hasFileKey(t);
    const hung = goes ? hang(t) : null;
    // Its own children first (they live here), then what the door's file hangs under it.
    const own = { attached: [] as RawTopic[], detached: [] as RawTopic[] };
    for (const list of ['attached', 'detached'] as const) {
      const kids = t.children?.[list] as RawTopic[] | undefined;
      if (Array.isArray(kids)) own[list] = kids.flatMap((k) => visit(k, path, goes, doc?.file ?? md));
    }
    const behind: RawTopic[] = [];
    if (hung) {
      for (const k of hung.kids) behind.push(...visit(k, hung.path, true));
      for (const k of hung.boxes) {
        const shown = visit(k, hung.path, true);
        if (shown[0] === k) notes.add(k.id);
        lifted.push(...shown);
      }
    }
    if (again) return [...own.attached, ...own.detached, ...behind];
    if (t.children) {
      if (Array.isArray(t.children.attached)) t.children.attached = own.attached;
      if (Array.isArray(t.children.detached)) t.children.detached = own.detached;
    }
    if (behind.length > 0) {
      // With its file's tasks under it, a door that is a leaf here shows them, or its status by hand (LV4e part 2).
      if (isLeafTask(t)) leafDoors.add(t.id);
      attachedList(t).push(...behind);
    }
    return [t];
  };

  /** The file behind door Node [t] (null when it is no door or its file is not joined here), with what it hangs under it; the door's state is recorded. */
  const hang = (t: RawTopic): { path: string; kids: RawTopic[]; boxes: RawTopic[] } | null => {
    const d = doorOf(t);
    if (!d) return null;
    // A file whose central Node is not the door's is another file now at that path: the door is lost (as mapview/doors.ts whereIs).
    const got = read(d);
    const f = got && got.sheet.rootTopic?.id !== d.id ? null : got;
    const state: DoorState = { door: t.id, file: d.file, state: f === undefined ? 'unread' : f === null ? 'lost' : on.has(key(f.path)) ? 'again' : 'joined' };
    if (f) state.path = f.path;
    doors.push(state);
    if (!f || state.state !== 'joined') return null;
    on.add(key(f.path));
    files.push(f.path);
    const root = copyOf(f.sheet.rootTopic);
    const floating = new Set(detachedOf(root));
    const at = (k: RawTopic, parent: string, list: Hung['list']): void => { if (!hung.has(k.id)) hung.set(k.id, { path: f.path, parent, list }); };
    for (const k of attached(root)) at(k, root.id, 'attached');
    for (const k of floating) {
      if (isPage(root) && isCentre(k)) for (const c of attached(k)) at(c, k.id, 'attached');
      else at(k, root.id, 'detached');
    }
    const kids: RawTopic[] = [], boxes: RawTopic[] = [];
    for (const k of firstLevel(root)) (floating.has(k) && isNoteBox(k, true) ? boxes : kids).push(k);
    return { path: f.path, kids, boxes };
  };
  visit(sheet.rootTopic, master.path, true);
  const home = new Map(nodes);
  for (const [id, path] of kept) if (!home.has(id)) home.set(id, path);
  if (lifted.length > 0) {
    const root = sheet.rootTopic;
    root.children ??= {};
    root.children.detached = [...detachedOf(root), ...lifted];
  }

  // Never saved: every save turns the sheets into text first (writeXmind, snapshotMap, MapStore), and that throws here.
  const never = { value: () => { throw new Error(NEVER_SAVED); }, enumerable: false };
  Object.defineProperty(sheet, 'toJSON', never);
  Object.defineProperty(sheet.rootTopic, 'toJSON', never);
  freeze(sheet);
  joinedSheets.add(sheet);
  return { sheet, home, files, doors, dupes, notes, hung, leafDoors, words, missing: [...missing].filter((f) => !opened.has(f)) };
}

/**
 * After [after] (a thawed copy of [joined]'s sheet, [before] as it was) was changed: a door that is a leaf in its own
 * file whose status by hand the change set or took off (a board drag on it compares with what it shows) takes it as its
 * own status too (none: what its file's tasks show), as setDoorStatus does in its own file (LV4e part 2; see Joined.leafDoors).
 */
export function keepDoorStatus(before: RawTopic, after: RawTopic, joined: Pick<Joined, 'leafDoors'>, day: string): void {
  for (const id of joined.leafDoors) {
    const was = findTopic(before, id), now = findTopic(after, id);
    if (!was || !now) continue;
    let m = manualOf(now);
    if (m === manualOf(was)) continue;
    // Backlog by hand on a door is none (it follows its file's tasks), as Backlog from the Status menu is (setDoorStatus).
    if (m === 'backlog') { setManual(now, null); m = null; }
    // With none, its own status is what its file's tasks show now (as a branch moved to its own file keeps it).
    setStatus(now, m ?? rolledStatus(now), day);
  }
}

/** The .md that holds the words of what is under Node [id] of [j] (and its own note); null when they are in the .forma it lives in. */
export function fileUnder(j: Joined, id: string): string | null {
  const t = findTopic(j.sheet.rootTopic, id);
  return (openOf(t) ? docOf(t)?.file : null) ?? j.words.get(id) ?? null;
}

/**
 * What each door of [master] hangs under it, read in place (nothing copied, nothing frozen): the same doors as
 * joinDoors joins (not under Reference, a Sprint box or a picture; a file reached again or lost hangs nothing; doors in
 * the files behind followed too), each with its file's first level (note boxes left out), for the map's status marks
 * (board/model.ts HungOf). A first-level Node whose id, or one under it, was met already (ids in two files, rare) is
 * left out of the marks, so no roll-up goes round (joinDoors keeps what only that file has). [unread]: some door's file
 * is not read yet.
 */
export function doorsHung(master: DoorFile, read: ReadDoor): { hung: Map<string, readonly RawTopic[]>; unread: boolean } {
  const out = new Map<string, readonly RawTopic[]>();
  const key = (path: string): string => path.toLowerCase();
  const on = new Set([key(master.path)]);
  let unread = false;
  /** The ids met so far: a Node met again in another file is left out with what is under it (no roll-up loops on it). */
  const met = new Set<string>();
  const walk = (t: RawTopic, follow: boolean): void => {
    met.add(t.id);
    const goes = follow && !isReference(t) && !isViewBox(t) && !hasFileKey(t);
    // The door's file is taken before what is under the door here, in the order joinDoors takes it.
    const kids = goes ? hang(t) : null;
    for (const c of attached(t)) walk(c, goes);
    for (const c of detachedOf(t)) walk(c, goes);
    for (const k of kids ?? []) walk(k, true);
  };
  const hang = (t: RawTopic): RawTopic[] | null => {
    const d = doorOf(t);
    if (!d) return null;
    const got = read(d);
    if (got === undefined) { unread = true; return null; }
    if (!got || got.sheet.rootTopic?.id !== d.id || on.has(key(got.path))) return null;
    on.add(key(got.path));
    const root = got.sheet.rootTopic;
    const floating = new Set(detachedOf(root));
    const kids = firstLevel(root).filter((k) => !(floating.has(k) && isNoteBox(k, true)) && !met.has(k.id) && !holds(k, met));
    out.set(t.id, kids);
    return kids;
  };
  /** Is an id met already somewhere under [t]? Such a branch is left out of the marks (rare: ids in two files). */
  const holds = (t: RawTopic, ids: ReadonlySet<string>): boolean => [...attached(t), ...detachedOf(t)].some((c) => ids.has(c.id) || holds(c, ids));
  walk(master.sheet.rootTopic, true);
  return { hung: out, unread };
}

/**
 * What a box (and the Daywheel tab) says about the files behind the doors of the master map (docs/design/master-behind-doors.md §4.2, §7): a file
 * that cannot be read is not silently left out, one still being read is told, and a Node that lives in two files is shown once.
 */
export function joinNotes(j: Joined): string[] {
  const names = (state: 'lost' | 'unread'): string[] => [...new Set(j.doors.filter((d) => d.state === state).map((d) => fileLabel(d.file)))];
  const out: string[] = [];
  // (An .md is named in full: "Plan.md", as the box that shows it says.)
  const lost = [...names('lost'), ...j.missing.map((f) => f.slice(f.lastIndexOf('/') + 1))].join(', '), unread = names('unread').join(', ');
  if (lost) out.push(`${lost} cannot be read: the cards in it are not shown.`);
  if (unread) out.push(`Reading ${unread}…`);
  if (j.dupes.length > 0) out.push(`${j.dupes.length === 1 ? 'A Node is' : j.dupes.length + ' Nodes are'} in two files: each is shown once.`);
  return out;
}
