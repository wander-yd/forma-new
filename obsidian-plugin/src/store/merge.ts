// Merging two versions of a map that were both changed since a version they share (docs/design/file-sync.md §7, N5b).
// The owner's choice (2026-12-15): both sides' changes are kept in one map; where both changed the same thing, the side
// changed later wins and the other side's whole map stays in a copy. A pure calculation: three documents in, one
// document and the list of clashes out. No page, no Obsidian, no time.
//
// Doors (X3, review 2026-12-19 F2): when one side moved a Node's branches to their own file ("Move to its own file",
// LV3), those Nodes live in the door's file now. The merge never puts them back in this map, even when the other side
// changed them (the usual rule would keep a Node deleted on one side and changed on the other): that would hold the same
// Node in two files. What the other side changed there is left out and that side's whole map is kept in a copy.
// The words of a note box that one side turned into an .md (EM3) go the same way: they are in that file. When the other
// side made Nodes of them, the Nodes stay and the box lets go of the file, which stays in the vault: nothing is lost.

import { doorOf } from '../doorkey';
import { DOC_KEY, docOf, setDoc } from '../dockey';
import { docHolders } from './fold';
import { NOTE_FLAG, isNoteBox } from '../note/model';
import { type RawSheet, type RawTopic, type XmindDoc, findTopic } from '../xmind';
import { TASK_KEY, setReference } from '../board/model';
import { KANBAN_KEY } from '../board/display';
import { KEEP_KEY, keptRecords } from '../note/keep';
import { FRAME_KEY, mergeAreas, sameArea, saveArea, savedArea } from '../frame';
import type { Area } from '../treeframes';
import { bracketsOn, endsIn, linesAgain, placesOf, putAwayIn, settleMerged } from '../connectors';
import { IDS_KEY, comparable, dropTakenAway, holdCommon, joinTwins, matchSummaries, settleSpans, withoutLeft, withoutRounds } from '../spans';
import { type KeepClashes, type Place, docsKept, idsKept, joinLinks, mergeKept, mergeShown, noWords, retold, seenFor, withShown } from './mergekeep';
import { type Has, type Side, canon, isObject, keyed, mergeById, mergeOrder, pick, pickDoc, pickField, unseen } from './threeway';

export { type Side, canon } from './threeway';

/** Something both sides changed differently: the later side's value was kept. */
export interface Clash {
  /** The Node's id ('' for something that is not a Node: a sheet field, a file in the zip). */
  id: string;
  /** Its title as merged, to name it in a message. */
  title: string;
  /**
   * What clashed: a field name, 'place' (moved on both sides), 'deleted' (deleted on one side, changed on the other),
   * 'moved' (changed on one side, taken to a door's file or turned into an .md on the other: the change is left out,
   * see [file]), 'unfiled' (shown from the .md [file] on [side], made into Nodes on the other: the Nodes are kept),
   * 'shown' (the same .md [file] shown as a note box on one and as Nodes on the other: what [side] changed is left out),
   * 'taken' (a card dragged out of the .md [file] on one side, changed there on [side]: the change is left out).
   */
  what: string;
  /** For 'moved': the vault path of the file that holds the Node, or its words, now. */
  file?: string;
  /** For 'moved', 'shown' and 'taken': the side whose change was left out. For 'unfiled': the side that shows the file. */
  side?: Side;
}

export interface Merged {
  doc: XmindDoc;
  clashes: Clash[];
  /**
   * The sides whose whole map must be kept in a copy, so that nothing either side typed is lost: the side that lost a
   * clash (the earlier one), and the side whose change to a Node moved to a door's file was left out.
   */
  keep: Side[];
}

/** Clashes of one named side ([side]): the later one does not win these. */
export const ofOneSide = (c: Clash): boolean => c.what === 'moved' || c.what === 'unfiled' || c.what === 'shown' || c.what === 'taken';

/** Of a free frame: with its place they are its rectangle (frame.ts mergeAreas). */
const SIZE = new Set(['width', 'height']);
/** The words of a Node and what they are shown as: with a file they are its name only (fold.ts foldDoc). */
const WORDS = ['title', 'notes', NOTE_FLAG];
/** The same for one shown as Nodes or as a board: its title is its own. And what goes into the file, or stays, with its Nodes. */
const TREE_WORDS = ['notes', NOTE_FLAG];
const TREE_LISTS = ['branch', 'boundaries', 'summaries'];

/** One Node, flat: its own fields, where it hangs, and its children's ids per list ('attached', 'detached', ...). */
interface Flat {
  fields: Record<string, unknown>;
  /** The keys in the order the file had them. */
  order: string[];
  parent: string | null;
  list: string;
  kids: Record<string, string[]>;
  /** Anything in `children` that is not a list of Nodes. */
  other: Record<string, unknown>;
  /** The words of the .md it shows came from the file as they are: that side typed none of them. */
  came?: boolean;
}
type Tree = Map<string, Flat>;
export interface Written {
  /**
   * The texts each .md file has had on this device (dockey.ts `seen`), the last one last: words changed outside Forma are in the .md alone,
   * so the base may name an older one than both sides had long ago.
   */
  had: readonly (readonly string[])[];
  /** Those of them that came from the file, with nothing in them typed here that the file had not. */
  came: ReadonlySet<string>;
  /** The lines nothing was kept for when this device read them. */
  read: ReadonlySet<string>;
}
/** What Node [f] keeps for the lines of its .md, to tell whether [side] changed it. */
const keepOf = (f: Flat | undefined, side: Flat): unknown => (side.came ? noWords(f?.fields[KEEP_KEY]) : f?.fields[KEEP_KEY]);

function flatten(root: RawTopic, written?: Written): Tree {
  const out: Tree = new Map();
  const walk = (t: RawTopic, parent: string | null, list: string): void => {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(t)) if (k !== 'id' && k !== 'children') fields[k] = v;
    const kids: Record<string, string[]> = {};
    const other: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(t.children ?? {})) {
      if (Array.isArray(v) && v.every((x) => x && typeof x === 'object' && typeof (x as RawTopic).id === 'string')) {
        kids[k] = (v as RawTopic[]).map((c) => c.id);
        for (const c of v as RawTopic[]) walk(c, t.id, k);
      } else other[k] = v;
    }
    out.set(t.id, { fields, order: Object.keys(t), parent, list, kids, other, came: written?.came.has(docOf(t)?.seen ?? '') });
  };
  walk(root, null, '');
  return out;
}

const placeOf = (f: Flat | undefined): string | undefined => (f ? `${f.parent ?? ''}\u0000${f.list}` : undefined);
const parentOfPlace = (p: string): { parent: string | null; list: string } => {
  const [parent, list] = p.split('\u0000');
  return { parent: parent === '' ? null : parent, list };
};

/** Is [s] the Node of a summary ([b], in the base) that had nothing left to sum up, and stands among the children now? */
const stoodUp = (b: Flat | undefined, s: Flat): boolean => b?.list === 'summary' && s.list === 'attached' && b.parent === s.parent;

/**
 * On [side] the Nodes of a summary were deleted, so its words became a plain Node; on [other] one of them was changed or
 * a new one put among them, and that one stays. Then [side] is read as if the words were still the summary's: whether
 * anything is left to sum up is seen when both are together (settleSpans).
 */
function wordsBack(base: Tree, side: Tree, other: Tree): void {
  type Entry = Record<string, unknown>;
  const entry = (tree: Tree, parent: string, id: string): Entry | undefined => {
    const list = tree.get(parent)?.fields.summaries;
    return Array.isArray(list) ? (list as Entry[]).find((e) => e?.topicId === id) : undefined;
  };
  for (const [id, s] of side) {
    const b = base.get(id), p = s.parent;
    if (!b || p === null || !stoodUp(b, s)) continue;
    const was = entry(base, p, id), ids = entry(other, p, id)?.[IDS_KEY], up = side.get(p)!;
    if (!was || entry(side, p, id) || !Array.isArray(ids)) continue;
    if (!(ids as string[]).some((x) => !side.has(x) && other.has(x) && changed(base, other, x))) continue;
    const marked = { ...b.fields };
    setReference(marked as unknown as RawTopic, true);
    if (canon(marked) === canon(s.fields)) s.fields = { ...b.fields };
    s.list = 'summary';
    up.kids = { ...up.kids, attached: (up.kids.attached ?? []).filter((x) => x !== id), summary: [...(up.kids.summary ?? []), id] };
    up.fields = { ...up.fields, summaries: [...((up.fields.summaries as Entry[] | undefined) ?? []), was] };
  }
}

/** Did [side] change Node [id] from the base (or add it)? */
function changed(base: Tree, side: Tree, id: string): boolean {
  const b = base.get(id), s = side.get(id);
  if (!s) return false;
  if (!b) return true;
  const fields = (f: Flat): unknown => withoutRounds(withoutLeft(DOC_KEY in f.fields ? { ...f.fields, [DOC_KEY]: unseen(f.fields[DOC_KEY]), [KEEP_KEY]: keepOf(f, s) } : f.fields, s.kids.attached ?? []));
  // (The Node of a summary with nothing left to sum up stands among the children, as Reference: spans.ts did that, no person.)
  const stood = stoodUp(b, s);
  const was: Flat = stood ? { ...b, fields: { ...b.fields } } : b;
  if (stood) setReference(was.fields as unknown as RawTopic, true);
  return canon(fields(was)) !== canon(fields(s)) || (placeOf(b) !== placeOf(s) && !stood);
}

/** Every Node under [id] in [tree], [id] included. */
function subtree(tree: Tree, id: string): string[] {
  const out: string[] = [];
  const walk = (x: string): void => {
    out.push(x);
    for (const ids of Object.values(tree.get(x)?.kids ?? {})) ids.forEach(walk);
  };
  if (tree.has(id)) walk(id);
  return out;
}

/** The Boundaries and summary brackets on a Node (none: no such Node). */
const bracketsIn = (f: Flat | undefined): string[] => (f ? bracketsOn(f.fields as unknown as RawTopic) : []);

/** What a line can be at that is put away in a Node: a line of the note, what went behind the door. */
const awayIn = (f: Flat | undefined): string[] => (f ? putAwayIn(f.fields as unknown as RawTopic) : []);

/** The .md a Node shows; null for none. */
const docIn = (f: Flat | undefined): ReturnType<typeof docOf> => (f ? docOf(f.fields as unknown as RawTopic) : null);

/**
 * A Node that shows an .md on one side ([filed]) and has its words in the map on the other: they must not end up in both.
 * [unfiled]: the other side made it, or its words, into Nodes, so it is no note box any more; or it brought the Nodes of
 * [base]'s file back. [tree]: they are Nodes under it. [rootId]: the root, right under which a Node floats.
 */
function filedOnOne(base: Flat | undefined, m: Flat, t: Flat, rootId: string): { filed: Side; file: string; unfiled: boolean; tree: boolean } | null {
  const inM = docIn(m), inT = docIn(t);
  if ((inM === null) === (inT === null)) return null;
  const { file, view } = (inM ?? inT)!, plain = inM ? t : m;
  if (view !== 'note') return { filed: inM ? 'mine' : 'theirs', file, unfiled: docIn(base) !== null, tree: true };
  const isBox = (f: Flat): boolean => f.parent === rootId && f.list === 'detached'
    && isNoteBox({ ...f.fields, children: { attached: (f.kids.attached ?? []).map((id) => ({ id })) } } as unknown as RawTopic, true);
  // (One that was no note box in the base either is plain because the other side did nothing: it has a file now, shown as a note box.)
  const unfiled = !isBox(plain) && (!base || docIn(base) !== null || isBox(base));
  return { filed: inM ? 'mine' : 'theirs', file, unfiled, tree: false };
}

/** The ids of a list as [side] orders it, keeping only [keep]. */
const listIn = (tree: Tree, parent: string, list: string, keep: Set<string>): string[] =>
  (tree.get(parent)?.kids[list] ?? []).filter((id) => keep.has(id));

/**
 * The Nodes one side took to a door's file since the base: under a Node that is a door on that side and was none in
 * the base ("Move to its own file", or a door made to a file that exists: the Node's branches go there), and gone from
 * that side. Each with the door's file and the side that took it. A door both versions already had takes nothing: its
 * children are its own (LV2). The same for the Nodes under one that was turned into an .md (EM4): the ones it had in the
 * base, or that are kept for the lines of the file, and one that was dragged into a file that was there ([doc]: the Node that shows it).
 * [stay]: the same, but the other side has the file no more, so the merged map has not either: they stay where they were.
 */
interface Moved { file: string; by: Side; doc?: string }
function movedOut(B: Tree, M: Tree, T: Tree): { moved: Map<string, Moved>; stay: Set<string> } {
  const out = new Map<string, Moved>(), stay = new Set<string>();
  const places = placesIn(B);
  const doorIn = (f: Flat | undefined, id: string) => (f ? doorOf({ ...f.fields, id } as RawTopic) : null);
  for (const [by, S, O] of [['mine', M, T], ['theirs', T, M]] as const) {
    for (const [id, f] of S) {
      const doc = docIn(f);
      if (doc && !docIn(B.get(id))) {
        const lines = keptRecords(f.fields as unknown as RawTopic).map((r) => String(r.id));
        for (const x of [...subtree(B, id), ...lines]) if (x !== id && !S.has(x)) out.set(x, { file: doc.file, by, doc: id });
        continue;
      }
      // Dragged into one that was there already: the lines of its file have it now.
      if (doc) {
        const had = idsKept(id, B.get(id)!.fields as unknown as RawTopic);
        const was = docsKept(id, B.get(id)!.fields as unknown as RawTopic), there = docsKept(id, (O.get(id)?.fields ?? {}) as unknown as RawTopic);
        for (const [x, { on, file }] of idsKept(id, f.fields as unknown as RawTopic)) {
          if (!places.has(x) || had.get(x)?.on === on || S.has(x)) continue;
          // (The other side does not show that file any more, or not the one it is in.)
          const gone = O.has(id) && (!docIn(O.get(id)) || (on !== id && was.has(on) && !there.has(on)));
          if (!gone) out.set(x, { file, by, doc: id });
          else if (B.has(x)) stay.add(x);
        }
        continue;
      }
      const door = doorIn(f, id);
      if (!door || !B.has(id) || doorIn(B.get(id), id)) continue;
      // (Also what was dragged under it first: the door lists all that went. Not what was put away before: the other side can have it back.)
      for (const x of [...subtree(B, id), ...awayIn(f).filter((y) => B.has(y))]) if (x !== id && !S.has(x)) out.set(x, { file: door.file, by });
    }
  }
  return { moved: out, stay };
}

/** Where each Node of [tree] is, also those in the .md files it shows. */
function placesIn(tree: Tree): Map<string, Place> {
  const out = new Map<string, Place>();
  for (const [id, f] of tree) idsKept(id, f.fields as unknown as RawTopic, out);
  for (const id of tree.keys()) out.set(id, { on: '', file: '' });
  return out;
}

/** What a merge left out because it is in a door's file now: the ids, and the sides whose changes there were left out. */
interface Left { ids: Set<string>; sides: Set<Side> }

function mergeTree(base: RawTopic | null, mine: RawTopic, theirs: RawTopic, later: Side, clashes: Clash[], left: Left, links: Record<Side, unknown>, written?: Written): RawTopic {
  const B = base ? flatten(base) : new Map<string, Flat>();
  const M = flatten(mine, written), T = flatten(theirs);
  wordsBack(B, M, T);
  wordsBack(B, T, M);
  const L = later === 'mine' ? M : T;
  const rootId = later === 'mine' ? mine.id : theirs.id;
  const ids = new Set<string>([...M.keys(), ...T.keys()]);
  const clashed = new Map<string, string>();
  const note = (id: string, what: string): void => { if (!clashed.has(id)) clashed.set(id, what); };
  const has: Has = { mine: (id) => M.has(id), theirs: (id) => T.has(id) };
  const { moved, stay } = movedOut(B, M, T);
  const inMap: Partial<Record<Side, Set<string>>> = {};
  for (const [id, { by }] of moved) {
    left.ids.add(id);
    // The Boundaries that went along are ends of lines too: those on it and round it that are nowhere in that map any more. And so
    // is what was put away in it.
    const there = (inMap[by] ??= endsIn([by === 'mine' ? mine : theirs]));
    for (const b of [...bracketsIn(B.get(id)), ...awayIn(B.get(id)), ...bracketsIn(B.get(B.get(id)?.parent ?? ''))]) if (!there.has(b)) left.ids.add(b);
  }
  let known: Record<Side | 'base', Map<string, Place>> | null = null;
  const where = (side: Side | 'base', id: string): Place | undefined => (known ??= { base: placesIn(B), mine: placesIn(M), theirs: placesIn(T) })[side].get(id);
  // (A line's id is there once, in its record, unless something else names it.)
  const whole: Partial<Record<Side, string>> = {};
  const named = (side: Side, id: string): boolean => { const all = (whole[side] ??= canon([side === 'mine' ? mine : theirs, links[side]])), one = JSON.stringify(id); return all.indexOf(one) !== all.lastIndexOf(one); };
  const had = (seen: string, base: string | undefined): boolean => !!written?.had.some((all) => all.includes(seen) && all.indexOf(seen) > all.indexOf(base ?? '')), came = (seen: string): boolean => !!written?.came.has(seen);
  /** What is said about the lines of the .md [file] that Node [id] shows. */
  const lines = (id: string, title: string, file: string): KeepClashes => ({
    clash: (card, name, what) => { if (card === '') note(id, what); else if (!clashes.some((c) => c.id === card && !ofOneSide(c))) clashes.push({ id: card, title: name || title, what }); },
    leftOut: (what, card, name, side, its = file) => { if (clashes.some((c) => c.id === card && c.what === what && c.side === side)) return; left.sides.add(side); clashes.push({ id: card, title: name || title, what, file: its, side }); },
    where,
    named,
    had,
    came,
    read: (card) => !written || written.read.has(card),
  });
  // A change on [side] left out of the merged map because the Node it is in (or under) is in the door's [file] now.
  const leaveOut = (id: string, side: Side, file: string): void => {
    left.sides.add(side);
    const f = (side === 'mine' ? M : T).get(id);
    clashes.push({ id, title: String(f?.fields.title ?? ''), what: 'moved', file, side });
  };

  // The same for what no Node there says: one deleted, or the order of its children changed, on the side that has the words in the map.
  const said = new Set<string>();
  for (const [id, { file, by, doc }] of moved) {
    const p = B.get(id)?.parent;
    if (doc === undefined || p === undefined || p === null || said.has(p) || (p !== doc && !moved.has(p))) continue;
    const side: Side = by === 'mine' ? 'theirs' : 'mine', S = side === 'mine' ? M : T;
    if (!S.has(p)) continue;
    const was = B.get(p)!.kids, now = S.get(p)!.kids;
    const same = Object.keys(was).every((list) => {
      const here = (now[list] ?? []).filter((x) => was[list].includes(x));
      return was[list].every((x) => S.has(x)) && canon(here) === canon(was[list].filter((x) => here.includes(x)));
    });
    if (same) continue;
    said.add(p);
    leaveOut(p, side, file);
  }

  // Which Nodes stay: one deleted on one side stays when the other side changed it or anything under it. One taken to a
  // door's file never stays (its change on the other side is left out).
  const kept = new Set<string>();
  const revived = new Set<string>();
  for (const id of ids) {
    const inB = B.has(id), inM = M.has(id), inT = T.has(id);
    const gone = moved.get(id);
    if (gone) {
      const other: Side = gone.by === 'mine' ? 'theirs' : 'mine';
      if (changed(B, other === 'mine' ? M : T, id)) leaveOut(id, other, gone.file);
      continue;
    }
    if ((inM && inT) || stay.has(id)) kept.add(id);
    else if (!inB) kept.add(id); // new on one side
    else {
      const other = inM ? M : T;
      if (subtree(other, id).some((x) => changed(B, other, x))) revived.add(id);
    }
  }
  // A revived Node comes back whole, as the side that kept it has it, and only the top one is a clash.
  for (const id of [...revived]) for (const x of subtree(M.has(id) ? M : T, id)) if (!moved.has(x)) { kept.add(x); revived.add(x); }
  for (const id of revived) {
    const p = B.get(id)?.parent;
    if (p === undefined || p === null || !revived.has(p)) note(id, 'deleted');
  }

  // Each kept Node: every field, and its place (parent and list), chosen three ways.
  const fields = new Map<string, Record<string, unknown>>();
  const order = new Map<string, string[]>();
  const place = new Map<string, string>();
  const other = new Map<string, Record<string, unknown>>();
  for (const id of kept) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    const only = !m || !t ? (m ?? t)! : null;
    const win = (later === 'mine' ? m : t) ?? (m ?? t)!;
    if (only) {
      fields.set(id, { ...only.fields });
      place.set(id, placeOf(only)!);
    } else {
      const keys = new Set([...Object.keys(m!.fields), ...Object.keys(t!.fields)]);
      const out: Record<string, unknown> = {};
      let words: readonly string[] = []; // the fields that are chosen together
      const one = filedOnOne(b, m!, t!, rootId);
      let doc = one?.unfiled ? undefined : pickDoc(b?.fields[DOC_KEY], m!.fields[DOC_KEY], t!.fields[DOC_KEY], later, () => note(id, DOC_KEY));
      if (one) {
        // Its words are the ones of the side whose file, or no file, it takes.
        const [withFile, plain, side] = one.filed === 'mine' ? [m!, t!, 'theirs' as const] : [t!, m!, 'mine' as const];
        const from = doc === undefined ? plain : withFile;
        // (One that the other side made a note box meanwhile has a note's title there, not its own.)
        words = !one.tree || (!one.unfiled && canon(plain.fields[NOTE_FLAG]) !== canon(b?.fields[NOTE_FLAG])) ? WORDS : TREE_WORDS;
        const lists = one.tree ? [...TREE_LISTS, ...(one.unfiled ? [KEEP_KEY] : [])] : [];
        const changedIn = (f: Flat, keys: readonly string[]): boolean => keys.some((k) => canon(k === KEEP_KEY ? keepOf(f, f) : f.fields[k]) !== canon(k === KEEP_KEY ? keepOf(b, f) : b?.fields[k]));
        words = [...words, ...lists];
        for (const k of words) if (from.fields[k] !== undefined) out[k] = from.fields[k];
        const was = b?.fields[DOC_KEY], now = withFile.fields[DOC_KEY];
        if (one.unfiled && (canon(unseen(now)) !== canon(unseen(was)) || (one.tree && changedIn(withFile, [KEEP_KEY])))) {
          clashes.push({ id, title: String(withFile.fields.title ?? ''), what: 'unfiled', file: one.file, side: one.filed });
          if (one.tree || docIn(withFile)?.draft) left.sides.add(one.filed); // (words that are in no file yet)
        } else if (!one.unfiled && was === undefined && changedIn(plain, words)) {
          left.sides.add(side);
          clashes.push({ id, title: String(withFile.fields.title ?? ''), what: 'moved', file: one.file, side });
        }
      }
      // The same file shown another way on the two: it is as the side has it whose way is taken.
      const [wayM, wayT] = [docIn(m!)?.view, docIn(t!)?.view];
      if (wayM && wayT && (wayM === 'note') !== (wayT === 'note')) {
        const way = docIn({ ...m!, fields: { [DOC_KEY]: doc } })?.view, from = (way === 'note') === (wayM === 'note') ? m! : t!;
        words = [...WORDS, KEEP_KEY, KANBAN_KEY, TASK_KEY];
        for (const k of words) if (from.fields[k] !== undefined) out[k] = from.fields[k];
        // What the other side did to them since has no place in that: it is kept in a copy. (Its own way of showing it changes them too.)
        const lost = from === m! ? t! : m!, side: Side = lost === m! ? 'mine' : 'theirs';
        if (words.some((k) => canon(k === KEEP_KEY ? keepOf(lost, lost) : lost.fields[k]) !== canon(k === KEEP_KEY ? keepOf(b, lost) : b?.fields[k]))) {
          left.sides.add(side);
          clashes.push({ id, title: String((docIn(lost)!.view === 'note' ? from : lost).fields.title ?? ''), what: 'shown', file: docIn(lost)!.file, side });
        }
      }
      // Both show it as Nodes: what is kept for its lines is merged card by card, and its status follows from them (mergekeep.ts).
      const keeps = [b, m, t].map((f) => f?.fields[KEEP_KEY]);
      if (wayM && wayT && wayM !== 'note' && wayT !== 'note' && docIn(b) && docIn(b)!.view !== 'note') {
        const kept = mergeKept(id, keeps[0], keeps[1], keeps[2], later, retold(docIn(b), docIn(m!), docIn(t!), had, came), lines(id, String(m!.fields.title ?? ''), docIn(m!)!.file))
          ?? pick(keeps[0], keeps[1], keeps[2], later, () => note(id, KEEP_KEY));
        if (isObject(kept)) {
          const said = (f: Flat): { task: unknown; shown: unknown } => ({ task: f.fields[TASK_KEY], shown: (f.fields[KEEP_KEY] as { shown?: unknown } | undefined)?.shown });
          const { task, shown } = mergeShown(said(b!), said(m!), said(t!), later, () => note(id, TASK_KEY));
          out[KEEP_KEY] = withShown(kept, shown);
          if (isObject(doc)) doc = { ...doc, seen: seenFor(kept, { kept: keeps[1], seen: docIn(m!)!.seen }, { kept: keeps[2], seen: docIn(t!)!.seen }, later) };
          if (task !== undefined) out[TASK_KEY] = task;
          words = [...words, KEEP_KEY, TASK_KEY];
        }
      }
      // A free frame's rectangle is in two fields: they go together.
      const [bf, mf, tf] = [b?.fields[FRAME_KEY], m!.fields[FRAME_KEY], t!.fields[FRAME_KEY]];
      if (isObject(bf) && isObject(mf) && isObject(tf)) {
        const frame: RawTopic = { id }, clash = (): void => note(id, FRAME_KEY), at = (f: Flat): Area => savedArea(f.fields as unknown as RawTopic);
        const rest: Record<string, unknown> = {};
        for (const k of new Set([...Object.keys(mf), ...Object.keys(tf)])) { const v = pick(bf[k], mf[k], tf[k], later, SIZE.has(k) ? () => {} : clash); if (v !== undefined) rest[k] = v; }
        frame[FRAME_KEY] = rest;
        const [was, one, two] = [at(b!), at(m!), at(t!)];
        if (sameArea(one, two)) out.position = m!.fields.position;
        else { saveArea(frame, mergeAreas(was, one, two, later, clash)); out.position = frame.position; }
        out[FRAME_KEY] = frame[FRAME_KEY];
        words = [...words, 'position', FRAME_KEY];
      }
      for (const k of keys) {
        if (words.includes(k)) continue;
        const v = k === DOC_KEY ? doc : pickField(k, b?.fields[k], m!.fields[k], t!.fields[k], later, () => note(id, k), has);
        if (v !== undefined) out[k] = v;
      }
      fields.set(id, out);
      place.set(id, pick(placeOf(b), placeOf(m), placeOf(t), later, () => note(id, 'place'))!);
    }
    order.set(id, win.order);
    other.set(id, win.other);
  }

  // A kept Node placed under a Node that is in a door's file now (the other side added it there, or dragged it there):
  // one the door's side has elsewhere stays where that side has it; one only the other side has is left out, with what
  // is under it. Either way that side's change is left out (named once, at the top).
  const away = new Map<string, string>(); // id -> the door's file it is in, or is left out with
  for (const [id, m] of moved) away.set(id, m.file);
  for (let again = true; again;) {
    again = false;
    for (const id of [...kept]) {
      const { parent } = parentOfPlace(place.get(id)!);
      const file = parent === null ? undefined : away.get(parent);
      if (file === undefined) continue;
      const side: Side = placeOf(M.get(id)) === place.get(id) ? 'mine' : 'theirs';
      const there = (side === 'mine' ? T : M).get(id);
      if (there && !away.has(there.parent ?? '')) place.set(id, placeOf(there)!);
      else { kept.delete(id); away.set(id, file); left.ids.add(id); again = true; }
      if (moved.has(parent!) || there) leaveOut(id, side, file);
      else left.sides.add(side); // under a Node left out itself: named with it
    }
  }

  // A kept Node whose parent is gone (deleted on one side): the parent stays too, so nothing is lost.
  const keepParents = (): void => { for (let again = true; again;) {
    again = false;
    for (const id of [...kept]) {
      const { parent } = parentOfPlace(place.get(id)!);
      if (parent === null || kept.has(parent)) continue;
      const src = away.has(parent) ? undefined : T.get(parent) ?? M.get(parent) ?? B.get(parent);
      if (!src) { place.set(id, `${rootId}\u0000detached`); note(id, 'place'); continue; }
      kept.add(parent);
      fields.set(parent, { ...src.fields });
      order.set(parent, src.order);
      other.set(parent, src.other);
      place.set(parent, placeOf(src)!);
      note(parent, 'deleted');
      again = true;
    }
  } };
  keepParents();

  // Moves on both sides that make a Node its own ancestor: the later side's place for the Nodes in the loop.
  for (const id of kept) {
    const seen = new Set<string>();
    for (let x: string | null = id; x !== null; x = parentOfPlace(place.get(x) ?? '\u0000').parent) {
      if (!seen.has(x)) { seen.add(x); continue; }
      for (const y of seen) {
        const lp = placeOf(L.get(y));
        // A later place under a Node in a door's file is no place here: the Node floats, so the loop is still broken.
        const to = lp && away.has(parentOfPlace(lp).parent ?? '') ? `${rootId}\u0000detached` : lp;
        if (to && to !== place.get(y)) { place.set(y, to); note(y, 'place'); }
      }
      break;
    }
  }
  keepParents(); // a place taken from the later side may be under a Node the other side deleted

  // The children of each Node, in order: the side that reordered them (the later one if both did), then the ones
  // that list does not have, before the Node they come before on their own side.
  const under = new Map<string, Map<string, Set<string>>>();
  for (const id of kept) {
    const { parent, list } = parentOfPlace(place.get(id)!);
    if (parent === null) continue;
    if (!under.has(parent)) under.set(parent, new Map());
    const lists = under.get(parent)!;
    if (!lists.has(list)) lists.set(list, new Set());
    lists.get(list)!.add(id);
  }
  const childrenOf = (parent: string, list: string, keep: Set<string>): string[] =>
    mergeOrder(listIn(B, parent, list, keep), listIn(M, parent, list, keep), listIn(T, parent, list, keep), later, keep);

  const build = (id: string): RawTopic => {
    const f = fields.get(id)!;
    const t: Record<string, unknown> = { id };
    for (const k of order.get(id)!) if (k !== 'id' && k !== 'children' && k in f) t[k] = f[k];
    for (const k of Object.keys(f)) if (!(k in t)) t[k] = f[k];
    const lists = under.get(id);
    const kids: Record<string, unknown> = { ...other.get(id) };
    for (const [list, keep] of lists ?? []) kids[list] = childrenOf(id, list, keep).map(build);
    // Each summary with its Node, and each Node of a summary with its bracket, whichever side changed the one or the other.
    const sums = matchSummaries(t.summaries, [...(lists?.get('summary') ?? [])], (x) => M.has(x) || T.has(x) || B.has(x), [L, M, T, B].map((tree) => tree.get(id)?.fields.summaries));
    if (sums) t.summaries = sums; else if ('summaries' in t) delete t.summaries;
    const hadChildren = order.get(id)!.includes('children');
    if (Object.keys(kids).length > 0 || hadChildren) {
      // Insert children where the file had them (key order), so an unchanged Node writes back the same.
      const ordered: Record<string, unknown> = {};
      for (const k of order.get(id)!) { if (k === 'children') ordered.children = kids; else if (k in t) ordered[k] = t[k]; }
      for (const k of Object.keys(t)) if (!(k in ordered)) ordered[k] = t[k];
      if (!('children' in ordered)) ordered.children = kids;
      return ordered as RawTopic;
    }
    return t as RawTopic;
  };
  const root = build(rootId);
  for (const [id, what] of clashed) clashes.push({ id, title: String(fields.get(id)?.title ?? ''), what });
  return root;
}

function mergeSheet(base: RawSheet | undefined, mine: RawSheet, theirs: RawSheet, later: Side, clashes: Clash[], left: Left, written?: Written): RawSheet {
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(later === 'mine' ? mine : theirs), ...Object.keys(later === 'mine' ? theirs : mine)]);
  for (const k of keys) {
    if (k === 'rootTopic') {
      if (mine.rootTopic.id !== theirs.rootTopic.id) {
        // A different central Node on each side: the later tree, plus what only the other has; the other is in a copy.
        const root = JSON.parse(JSON.stringify((later === 'mine' ? mine : theirs).rootTopic)) as RawTopic;
        // The other central Node's branches go under this one (as branches, not floating).
        addMissing(root, { ...(later === 'mine' ? theirs : mine).rootTopic, id: root.id });
        clashes.push({ id: root.id, title: root.title ?? '', what: 'place' });
        out[k] = root;
        continue;
      }
      const sameRoot = base && base.rootTopic.id === mine.rootTopic.id;
      out[k] = mergeTree(sameRoot ? base!.rootTopic : null, mine.rootTopic, theirs.rootTopic, later, clashes, left, { mine: mine.relationships, theirs: theirs.relationships }, written);
      continue;
    }
    const b = base?.[k], m = mine[k], t = theirs[k];
    const clash = (): void => { clashes.push({ id: '', title: k, what: k }); };
    // A list of items with ids (an emptied list counts, when another version of it has items with ids).
    const list = (v: unknown): boolean => v === undefined || keyed(v) || (Array.isArray(v) && v.length === 0);
    if (list(m) && list(t) && (keyed(m) || keyed(t) || keyed(b))) {
      const v = mergeById(Array.isArray(b) ? b : undefined, (m as unknown[] | undefined) ?? [], (t as unknown[] | undefined) ?? [], later, clash);
      if (v.length > 0 || m !== undefined || t !== undefined) out[k] = v;
    } else {
      const v = pick(b, m, t, later, clash);
      if (v !== undefined) out[k] = v;
    }
  }
  // A relationship between two Nodes in a door's file went there with them (doormove.ts takes the same ones): one that
  // is here only because the other side changed it is left out, and that side is kept in a copy. (One that both sides
  // still have went into no file, nor did one between two doors: it stays, drawn between them.)
  if (Array.isArray(out.relationships) && left.ids.size > 0) {
    type Rel = { id?: unknown; end1Id?: unknown; end2Id?: unknown; title?: unknown };
    const has = (s: RawSheet, id: unknown): boolean => Array.isArray(s.relationships) && (s.relationships as Rel[]).some((r) => r.id === id);
    const places = [mine, theirs].map(placesOf);
    out.relationships = (out.relationships as Rel[]).filter((r) => {
      if (!left.ids.has(String(r.end1Id)) || !left.ids.has(String(r.end2Id))) return true;
      const inM = has(mine, r.id), inT = has(theirs, r.id);
      if (inM === inT || !places.some((at) => at(r.end1Id) === at(r.end2Id))) return true;
      const side: Side = inM ? 'mine' : 'theirs';
      left.sides.add(side);
      clashes.push({ id: '', title: typeof r.title === 'string' ? r.title : '', what: 'moved', side });
      return false;
    });
  }
  joinLinks(out as RawSheet, base, mine, theirs, later, (title) => { clashes.push({ id: '', title, what: 'relationships' }); });
  return out as RawSheet;
}

/**
 * Puts into [into] every Node of [from] it does not have (with what is under it); true if any was added. Nothing is put
 * under a Node that is a door in [into] and none in [from]: what [from] has under it went to the door's file (X3).
 */
function addMissing(into: RawTopic, from: RawTopic): boolean {
  const byId = new Map<string, RawTopic>();
  const index = (t: RawTopic): void => {
    byId.set(t.id, t);
    for (const v of Object.values(t.children ?? {})) if (Array.isArray(v)) (v as RawTopic[]).forEach(index);
  };
  index(into);
  let added = false;
  const walk = (t: RawTopic, parent: RawTopic | null, list: string, above: RawTopic | null = null): void => {
    let here = byId.get(t.id) ?? null;
    if (!here && parent) {
      const own: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(t)) if (k !== 'children') own[k] = v;
      here = JSON.parse(JSON.stringify(own)) as RawTopic;
      const ch = (parent.children ??= {}) as Record<string, unknown>;
      ch[list] = [...((ch[list] as RawTopic[] | undefined) ?? []), here];
      byId.set(t.id, here);
      added = true;
      // The Node of a summary comes with its bracket.
      const sums = list === 'summary' ? matchSummaries(parent.summaries, ((ch.summary as RawTopic[]) ?? []).map((x) => x.id), () => false, [above?.summaries]) : undefined;
      if (sums) parent.summaries = JSON.parse(JSON.stringify(sums));
    }
    if (here && doorOf(here) && !doorOf(t)) return;
    if (here && (docOf(here)?.view ?? 'note') !== 'note' && !docOf(t)) return; // (they are in its .md)
    for (const [k, v] of Object.entries(t.children ?? {})) if (Array.isArray(v)) for (const c of v as RawTopic[]) walk(c, here ?? into, here ? k : 'detached', t);
  };
  walk(from, null, '');
  return added;
}

const sameBytes = (a: Uint8Array | undefined, b: Uint8Array | undefined): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));

/**
 * Merges [mine] and [theirs], both changed since [base] (null: no shared version is known). [later] is the side
 * changed last: it wins where both changed the same thing. Without a base, nothing is taken as deleted: the later
 * map, plus what only the other one has (counted as a clash, so the other map is kept in a copy). [written]: of [mine].
 */
export function mergeMaps(base: XmindDoc | null, mine: XmindDoc, theirs: XmindDoc, later: Side, written?: Written): Merged {
  // Frames and summaries are compared by the ids of their Nodes (a file from XMind has only numbers, spans.ts).
  const byIds = (d: XmindDoc): XmindDoc => ({ ...d, sheets: d.sheets.map(comparable) });
  const B = base && byIds(base), M = byIds(mine), T = byIds(theirs);
  const r = mergeNamed(B, M, T, later, written);
  // Put right once both sides' Nodes are in. A sheet that is one side's as it was comes out as that side had it.
  r.doc.sheets = r.doc.sheets.map((s) => {
    if ([mine, theirs].some((d) => d.sheets.includes(s))) return s;
    const [b, m, t] = [B, M, T].map((d) => d?.sheets.find((x) => x.id === s.id)?.rootTopic);
    if (m && t) holdCommon(s.rootTopic, m, t, later);
    const went = settleSpans(s.rootTopic);
    if (b && m && t) dropTakenAway(s.rootTopic, b, m, t, (x, y) => canon(x) === canon(y));
    if (m && t) {
      const clash = (on: RawTopic, what: string, lost: Side): void => {
        if (!r.clashes.some((c) => c.id === on.id)) r.clashes.push({ id: on.id, title: String(on.title ?? ''), what });
        if (!r.keep.includes(lost)) r.keep.push(lost);
      };
      joinTwins(s.rootTopic, b, m, t, (holder, kind, was, mineNow, theirsNow) => pick(was, mineNow, theirsNow, later, () => clash(holder, kind, later === 'mine' ? 'theirs' : 'mine')));
      // A frame that went because one side took all of its Nodes away: what the other side changed about it is in a copy.
      const said = (root: RawTopic | undefined, { t: on, entry }: (typeof went)[number]): string | null => {
        const holder = root && findTopic(root, on.id), e = Array.isArray(holder?.boundaries) ? (holder.boundaries as Record<string, unknown>[]).find((x) => x?.id === entry.id) : undefined;
        return e ? canon(withoutRounds({ boundaries: [e] })) : null;
      };
      for (const w of went) for (const [side, root] of [['mine', m], ['theirs', t]] as const) { const now = said(root, w); if (now !== null && now !== said(b, w)) clash(w.t, 'boundaries', side); }
    }
    const [bs, ms, ts] = [B, M, T].map((d) => d?.sheets.find((x) => x.id === s.id));
    if (bs && ms && ts) linesAgain(s, bs, ms, ts);
    if (ms && ts) for (const { title, side } of settleMerged(s, bs, ms, ts, (x, y) => canon(x) === canon(y))) {
      r.clashes.push({ id: '', title, what: 'relationships' });
      if (!r.keep.includes(side)) r.keep.push(side);
    }
    for (const [now, d] of later === 'mine' ? [[M, mine], [T, theirs]] as const : [[T, theirs], [M, mine]] as const) {
      const i = now.sheets.findIndex((x) => x.id === s.id);
      if (i >= 0 && now.sheets[i] !== d.sheets[i] && canon(now.sheets[i]) === canon(s)) return d.sheets[i];
    }
    return s;
  });
  return r;
}

/** [sheet], whatever text of its .md files it was that a side saw last; without their words for the Nodes in [came]. */
function plainDocs(sheet: RawSheet, came: ReadonlySet<string>): RawSheet {
  const holders = docHolders([sheet]);
  if (holders.length === 0) return sheet;
  const out = JSON.parse(JSON.stringify(sheet)) as RawSheet;
  for (const { id, holder } of docHolders([out])) { setDoc(holder, { seen: undefined }); if (came.has(id) && KEEP_KEY in holder) holder[KEEP_KEY] = noWords(holder[KEEP_KEY]); }
  return out;
}

/** mergeMaps on versions whose frames and summaries all name their Nodes. */
function mergeNamed(base: XmindDoc | null, mine: XmindDoc, theirs: XmindDoc, later: Side, written?: Written): Merged {
  const clashes: Clash[] = [];
  if (!base) {
    // Nothing is known to be deleted: the later map, plus every Node only the other map has, under the same parent
    // when the later map has it (else floating). Counted as a clash, so the other map is kept in a copy.
    const L = later === 'mine' ? mine : theirs, O = later === 'mine' ? theirs : mine;
    const sheets = JSON.parse(JSON.stringify(L.sheets)) as RawSheet[];
    let added = false;
    for (const os of O.sheets) {
      const ls = sheets.find((x) => x.id === os.id);
      if (!ls) { sheets.push(JSON.parse(JSON.stringify(os)) as RawSheet); added = true; continue; }
      if (addMissing(ls.rootTopic, os.rootTopic)) added = true;
    }
    // Any difference may be an edit on the other side that the later map does not have: the other map goes into a copy.
    if (added || canon(L.sheets) !== canon(O.sheets)) clashes.push({ id: '', title: '', what: 'no shared version' });
    return { doc: { sheets, entries: { ...O.entries, ...L.entries } }, clashes, keep: clashes.length ? [later === 'mine' ? 'theirs' : 'mine'] : [] };
  }
  const left: Left = { ids: new Set(), sides: new Set() };
  const first = later === 'mine' ? mine : theirs, second = later === 'mine' ? theirs : mine;
  const sheets: RawSheet[] = [];
  for (const s of [...first.sheets, ...second.sheets]) {
    if (sheets.some((x) => x.id === s.id)) continue;
    const m = mine.sheets.find((x) => x.id === s.id), t = theirs.sheets.find((x) => x.id === s.id);
    const b = base.sheets.find((x) => x.id === s.id);
    if (m && t) sheets.push(mergeSheet(b, m, t, later, clashes, left, written));
    else {
      const one = (m ?? t)!, came = new Set(m && written ? docHolders([m]).filter(({ holder }) => written.came.has(docOf(holder)?.seen ?? '')).map((x) => x.id) : []);
      if (!b || canon(plainDocs(b, came)) !== canon(plainDocs(one, came))) sheets.push(one); // new on one side, or deleted on one and changed on the other
    }
  }
  // The other files in the zip (pictures Xmind kept inside, metadata): by name, three ways. forma.json is the saver's.
  const entries: Record<string, Uint8Array> = {};
  const names = new Set([...Object.keys(mine.entries), ...Object.keys(theirs.entries)]);
  for (const n of names) {
    const b = base.entries[n], m = mine.entries[n], t = theirs.entries[n];
    let v: Uint8Array | undefined;
    if (sameBytes(m, t)) v = m;
    else if (sameBytes(m, b)) v = t;
    else if (sameBytes(t, b)) v = m;
    else {
      v = later === 'mine' ? m : t;
      if (n !== 'content.json' && n !== 'forma.json') clashes.push({ id: '', title: n, what: 'file' });
    }
    if (v) entries[n] = v;
  }
  // Kept in a copy: the side that lost a clash, and each side whose change to a Node now in a door's file was left out.
  const keep = new Set<Side>(left.sides);
  if (clashes.some((c) => !ofOneSide(c))) keep.add(later === 'mine' ? 'theirs' : 'mine');
  return { doc: { sheets, entries }, clashes, keep: [...keep] };
}
