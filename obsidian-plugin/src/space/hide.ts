// Hide Done and the Display filters (docs/design/top-bar-display.md sections 5 and 6, step HD1): which Nodes of the tree
// a tab shows are hidden, which stay greyed, and how many are hidden under each Node. Like looking at one branch alone
// (space/focus.ts focusView) it gives the layout a pruned copy of the tree; the file never changes. Only calculates.
//
// Every Node gets a verdict of its own. Hide Done: a Node whose status shows Done wants to hide; any other task wants to
// stay. A filter (status, priority, tag, with the search box's own check, search/match.ts fitsFilter): a Node that fits
// wants to stay, one that does not wants to hide. With both, a Node stays only when neither wants it hidden. Then:
//   - a Node that wants to hide and has nothing below it that stays is hidden with its whole branch, which closes up
//     like Fold (a Done leaf, a branch that is all Done, a branch with nothing that fits);
//   - a Node that wants to hide but has something below that stays is kept, greyed, so the way down is not cut (a Done
//     parent with work still open under it; the Nodes on the way to one that fits);
//   - what has no status of its own (Reference material and what is under it, a picture or file hung on a Node) is
//     never judged for Hide Done: it goes when the Node above it goes and stays when it stays;
//   - a note box, an in-place board and a Sprint box are not touched, nor anything inside them (a board has its own Done
//     column and its own Display), and they keep the way to them;
//   - the central Node (or a page's title) always stays.
// The Nodes in [keep] (the selection, a Node a search or a link jumped to, the branch looked at alone) stay with the way
// to them whatever the rules say, drawn as usual (not greyed); what is below them follows the rules. Under a Node in
// [open] (its "✓ N" was clicked) what would be hidden right there is shown greyed, as the file has it; what is hidden
// further down under another Node keeps its own "✓ N".

import { RawTopic, attached, detachedOf, isFolded } from '../xmind';
import { type HungOf, type Status, isReference, rolledStatus } from '../board/model';
import { type Priority, priorityOf } from '../board/priority';
import { tagsOf } from '../tags';
import { isNoteBox } from '../note/model';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';
import { displayOf } from '../board/display';
import { type Fields, type SearchFilter, filtering, fitsFilter } from '../search/match';

/** The filters of the Display panel: each field fits when the Node has one of its values (tags: all of them). */
export interface LookFilter {
  statuses?: Status[];
  priorities?: Priority[];
  tags?: string[];
}

/** What a tab's Display panel has on (never in the file). */
export interface LookOptions {
  hideDone: boolean;
  filter: LookFilter;
}

export const NO_LOOK: LookOptions = { hideDone: false, filter: {} };

/** Does [o] hide anything at all (Hide Done on, or any filter set)? */
export function lookOn(o: LookOptions): boolean {
  return o.hideDone || filtering(o.filter);
}

/** How many options are on, for the number on the Display button (Hide Done counts 1, each kind of filter 1). */
export function lookCount(o: LookOptions): number {
  const f = o.filter;
  return (o.hideDone ? 1 : 0) + [f.statuses, f.priorities, f.tags].filter((v) => (v?.length ?? 0) > 0).length;
}

export interface HideInput {
  /** What a door hangs under it from its file, so a door's status is the one its mark shows (board/model.ts HungOf). */
  hung?: HungOf;
  /** Shown with the way to them whatever the rules say (the selection, a jump, the branch looked at alone). */
  keep?: ReadonlySet<string>;
  /** Spots opened by hand: what would be hidden right under them is shown, greyed. */
  open?: ReadonlySet<string>;
}

export interface HideResult {
  /** The tree to lay out: [shown] itself when nothing is hidden, else a copy (the file's own objects below each change). */
  tree: RawTopic;
  /** Every Node hidden (with everything under it). */
  hidden: ReadonlySet<string>;
  /** Shown greyed: kept for what is below it, or shown in a spot opened by hand. */
  grey: ReadonlySet<string>;
  /** A shown Node: how many Nodes are hidden right under it, counting what is under them (its "✓ N"). */
  marks: ReadonlyMap<string, number>;
  /** The Nodes of [keep] shown only because they are kept: when one is let go, the layout changes. */
  forced: ReadonlySet<string>;
}

type Verdict = 'stay' | 'hide' | 'follow';

/** The fields of every Node of the file [root] the rules read: its status as its mark shows it (null: none), priority and tags. */
function fieldsOf(root: RawTopic, hung?: HungOf): Map<string, Fields> {
  const out = new Map<string, Fields>();
  const walk = (t: RawTopic, floating: boolean, underRef: boolean): void => {
    const ref = underRef || isReference(t);
    const note = isNoteBox(t, floating);
    out.set(t.id, {
      keys: new Set(tagsOf(t).map((x) => x.toLowerCase())),
      priority: priorityOf(t),
      // As the search reads it (search/entries.ts): no status for the central Node, a note box or Reference material.
      status: t === root || note || ref || hasFileKey(t) ? null : rolledStatus(t, hung),
    });
    for (const c of attached(t)) walk(c, false, ref);
    for (const f of detachedOf(t)) walk(f, true, ref);
  };
  walk(root, false, false);
  return out;
}

/** Drawn as a thing of its own, with nothing inside judged: a note box, an in-place board, a Sprint box. */
function untouched(t: RawTopic, floating: boolean): boolean {
  return isNoteBox(t, floating) || isSprintBox(t) || displayOf(t).open;
}

/**
 * What a tab shows of [shown] (the file's tree, or the branch looked at alone) with [options] on: see the top of this
 * file. [root]: the file's own tree, whose statuses count (a branch looked at alone is a copy with parts left out).
 */
export function hideView(shown: RawTopic, root: RawTopic, options: LookOptions, input: HideInput = {}): HideResult {
  const hidden = new Set<string>(), grey = new Set<string>(), marks = new Map<string, number>(), forced = new Set<string>();
  if (!lookOn(options)) return { tree: shown, hidden, grey, marks, forced };
  const fields = fieldsOf(root, input.hung);
  const keep = input.keep ?? new Set<string>(), open = input.open ?? new Set<string>();
  const filter: SearchFilter = options.filter;
  const filtered = filtering(filter);
  const floats = new Set(detachedOf(shown));

  const verdicts = new Map<RawTopic, Verdict>();
  const verdict = (t: RawTopic): Verdict => {
    let v = verdicts.get(t);
    if (v) return v;
    const f = fields.get(t.id);
    if (untouched(t, floats.has(t))) v = 'stay';
    else if (!f || hasFileKey(t)) v = 'follow';
    else {
      const done = !options.hideDone ? 'follow' : f.status === null ? 'follow' : f.status === 'done' ? 'hide' : 'stay';
      const fits = !filtered ? 'follow' : fitsFilter(f, filter) ? 'stay' : 'hide';
      v = done === 'hide' || fits === 'hide' ? 'hide' : done === 'stay' || fits === 'stay' ? 'stay' : 'follow';
    }
    verdicts.set(t, v);
    return v;
  };
  // Does the branch of [t] hold something that stays: by the rules alone ([byRule]), or with [keep] too.
  const memo = [new Map<RawTopic, boolean>(), new Map<RawTopic, boolean>()];
  const holds = (t: RawTopic, byRule: boolean): boolean => {
    const m = memo[byRule ? 0 : 1];
    let h = m.get(t);
    if (h !== undefined) return h;
    h = verdict(t) === 'stay' || (!byRule && keep.has(t.id)) || (!untouched(t, floats.has(t)) && attached(t).some((c) => holds(c, byRule)));
    m.set(t, h);
    return h;
  };
  // Is a Node under a shown parent shown: it holds something that stays, or has no say of its own (it follows its parent).
  const shownUnder = (c: RawTopic, byRule: boolean): boolean => holds(c, byRule) || verdict(c) === 'follow';
  const count = (t: RawTopic): number => {
    hidden.add(t.id);
    let n = 1;
    for (const c of attached(t)) n += count(c);
    return n;
  };
  const greyAll = (t: RawTopic): void => {
    if (verdict(t) === 'hide') grey.add(t.id);
    if (!untouched(t, floats.has(t)) && !isFolded(t)) for (const c of attached(t)) greyAll(c);
  };

  /** [t] is shown ([rule]: the rules alone would show it too); its children are judged. A copy when any of them goes. */
  const prune = (t: RawTopic, rule: boolean): RawTopic => {
    if (rule === false) forced.add(t.id);
    if (untouched(t, floats.has(t)) || isFolded(t)) return t; // a fold hides what is below it already
    const out: RawTopic[] = [];
    let changed = false, here = 0;
    for (const c of attached(t)) {
      if (!shownUnder(c, false)) {
        // Opened by hand: what would be hidden right here is shown, greyed, as the file has it.
        if (open.has(t.id)) { greyAll(c); out.push(c); continue; }
        here += count(c);
        changed = true;
        continue;
      }
      if (verdict(c) === 'hide' && !keep.has(c.id)) grey.add(c.id);
      const next = prune(c, rule && shownUnder(c, true));
      if (next !== c) changed = true;
      out.push(next);
    }
    if (here > 0) marks.set(t.id, here);
    return changed ? { ...t, children: { ...t.children, attached: out } } : t;
  };

  // The central Node stays; so does its branch while it holds anything. The floating Nodes are judged like its children.
  const top = prune(shown, true);
  const fl: RawTopic[] = [];
  let floatChanged = false;
  for (const f of detachedOf(shown)) {
    if (!shownUnder(f, false)) { count(f); floatChanged = true; continue; }
    if (verdict(f) === 'hide' && !keep.has(f.id)) grey.add(f.id);
    const next = prune(f, shownUnder(f, true));
    if (next !== f) floatChanged = true;
    fl.push(next);
  }
  // [rule] is false only for a Node shown because of [keep]: those are the ones whose letting go changes the layout.
  for (const id of forced) if (!keep.has(id)) forced.delete(id);
  if (!floatChanged) return { tree: top, hidden, grey, marks, forced };
  return { tree: { ...top, children: { ...top.children, detached: fl } }, hidden, grey, marks, forced };
}
