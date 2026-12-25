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
// to them whatever the rules say; one the rules would hide is drawn as usual (not greyed), the way to it greyed; one the
// rules show anyway is drawn as the rules say (selecting a greyed Node leaves it greyed). What is below them follows the rules. Under a Node in
// [open] (its "✓ N" was clicked) what would be hidden right there is shown greyed, as the file has it; what is hidden
// further down under another Node keeps its own "✓ N".
//
// A summary (docs/design/boundary-summary.md, B3) is never judged: it is drawn while one of the Nodes it is about is. One in
// [keep], or a Node under it, keeps the first of them when none is shown.

import { RawTopic, attached, detachedOf, indexTopics, isFolded, summariesOf } from '../xmind';
import { type HungOf, type Status, isReference, isTaskChild, manualOf, statusOf } from '../board/model';
import { type Priority, priorityOf } from '../board/priority';
import { tagsOf } from '../tags';
import { isNoteBox } from '../note/model';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';
import { isInPlaceView } from '../board/display';
import { type Fields, type SearchFilter, filtering, fitsFilter } from '../search/match';
import { UNBALANCED, savedRightNumber } from '../sides';
import { aboutOf, roundsOf } from '../spans';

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
  /** The labels of Nodes' times are not shown (planner-levels.md §8); it hides no Node. */
  hideTimes?: true;
}

export const NO_LOOK: LookOptions = { hideDone: false, filter: {} };

/** Does [o] hide any Node (Hide Done on, or any filter set)? */
export function hidesNodes(o: LookOptions): boolean {
  return o.hideDone || filtering(o.filter);
}

/** Is any option of [o] on (one that hides Nodes, or the time labels off)? */
export function lookOn(o: LookOptions): boolean {
  return hidesNodes(o) || !!o.hideTimes;
}

/** How many options are on, for the number on the Display button (Hide Done counts 1, Time labels off 1, each kind of filter 1). */
export function lookCount(o: LookOptions): number {
  const f = o.filter;
  return (o.hideDone ? 1 : 0) + (o.hideTimes ? 1 : 0) + [f.statuses, f.priorities, f.tags].filter((v) => (v?.length ?? 0) > 0).length;
}

export interface HideInput {
  /** What a door hangs under it from its file, so a door's status is the one its mark shows (board/model.ts HungOf). */
  hung?: HungOf;
  /** Shown with the way to them whatever the rules say (the selection, a jump, the branch looked at alone). */
  keep?: ReadonlySet<string>;
  /** Spots opened by hand: what would be hidden right under them is shown, greyed. */
  open?: ReadonlySet<string>;
  /** A board or Gantt that navigation closed for now: its Nodes are on the map, so they are judged as others are. */
  closedNow?(t: RawTopic): boolean;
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
  /** The Nodes of [keep] shown only because they are kept, a summary with them: when one is let go, the layout changes. */
  forced: ReadonlySet<string>;
  /** The Nodes of summaries (and what is under them) out of sight with all they are about. They are not counted in [hidden]. */
  away: ReadonlySet<string>;
  /** The Nodes in folded branches that would be hidden if those were open (worked out when it is asked; a fold hides them already). */
  behindFolds(): ReadonlySet<string>;
  /**
   * How many main branches go right, counted among the central Node's children in [tree], for [n] counted among those
   * of [shown] (a right-number set by hand, or the boards' own): a branch that stays keeps its side when others hide.
   */
  right(n: number | null): number | null;
}

/** [t]'s extensions with its saved right-number set to [n] (only when it has one). */
function withRightNumber(t: RawTopic, n: number): RawTopic['extensions'] {
  const exts = t.extensions;
  if (!Array.isArray(exts)) return exts;
  return exts.map((e: { provider?: unknown; content?: unknown }) => {
    if (e?.provider !== UNBALANCED || !Array.isArray(e.content) || e.content.length === 0) return e;
    const [first, ...rest] = e.content as Record<string, unknown>[];
    return typeof first?.content === 'string' ? { ...e, content: [{ ...first, content: String(n) }, ...rest] } : e;
  });
}

/** How many of the indexes [kept] (children that stay, in order) are among the first [n]. */
const keptBefore = (kept: readonly number[], n: number): number => kept.filter((i) => i < n).length;

type Verdict = 'stay' | 'hide' | 'follow';

/**
 * The status each Node's mark shows (board/model.ts rolledStatus: a task its own, a Node with child tasks its manual status
 * or what its tasks roll up to, a door with its file's tasks through [hung]), worked out once for every Node, bottom up.
 */
export function rolledStatuses(hung?: HungOf): (t: RawTopic) => Status {
  const memo = new Map<RawTopic, Status>();
  const rolled = (t: RawTopic): Status => {
    let s = memo.get(t);
    if (s !== undefined) return s;
    const h = hung?.(t);
    const tasks = (h ? [...attached(t), ...h] : attached(t)).filter(isTaskChild);
    if (tasks.length === 0) s = statusOf(t);
    else {
      s = manualOf(t) ?? undefined;
      if (s === undefined) {
        let done = 0, wip = 0;
        for (const c of tasks) { const k = rolled(c); if (k === 'done') done++; else if (k === 'wip') wip++; }
        s = done === tasks.length ? 'done' : wip > 0 || done > 0 ? 'wip' : 'backlog';
      }
    }
    memo.set(t, s);
    return s;
  };
  return rolled;
}

/** The fields of every Node of the file [root] the rules read: its status as its mark shows it (null: none), priority and tags. */
function fieldsOf(root: RawTopic, hung?: HungOf): Map<string, Fields> {
  const out = new Map<string, Fields>();
  const rolledStatus = rolledStatuses(hung);
  const walk = (t: RawTopic, floating: boolean, underRef: boolean): void => {
    const ref = underRef || isReference(t);
    const note = isNoteBox(t, floating);
    out.set(t.id, {
      keys: new Set(tagsOf(t).map((x) => x.toLowerCase())),
      priority: priorityOf(t),
      // As the search reads it (search/entries.ts): no status for the central Node, a note box or Reference material.
      status: t === root || note || ref || hasFileKey(t) ? null : rolledStatus(t),
    });
    for (const c of attached(t)) walk(c, false, ref);
    for (const f of detachedOf(t)) walk(f, true, ref);
  };
  walk(root, false, false);
  return out;
}

/** Drawn as a thing of its own, with nothing inside judged: a note box, an in-place board or Gantt, a Sprint box. */
function drawnApart(root: RawTopic, t: RawTopic, floating: boolean, input: HideInput): boolean {
  return isNoteBox(t, floating) || isViewBox(t) || (isInPlaceView(root, t) && !input.closedNow?.(t));
}

/**
 * What a tab shows of [shown] (the file's tree, or the branch looked at alone) with [options] on: see the top of this
 * file. [root]: the file's own tree, whose statuses count (a branch looked at alone is a copy with parts left out).
 */
export function hideView(shown: RawTopic, root: RawTopic, options: LookOptions, input: HideInput = {}): HideResult {
  const untouched = (t: RawTopic, floating: boolean): boolean => drawnApart(root, t, floating, input);
  const hidden = new Set<string>(), grey = new Set<string>(), marks = new Map<string, number>(), forced = new Set<string>();
  const same = (n: number | null): number | null => n;
  if (!hidesNodes(options)) return { tree: shown, hidden, grey, marks, forced, away: new Set(), behindFolds: () => new Set(), right: same };
  const fields = fieldsOf(root, input.hung);
  const keep = new Set(input.keep), open = input.open ?? new Set<string>();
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
  if (keep.size > 0) {
    const index = indexTopics(root), here = indexTopics(shown).topics, more: string[] = [];
    for (const id of keep) {
      const about = (aboutOf(root, id, index)?.ids ?? []).flatMap((x) => here.get(x) ?? []);
      if (about.length > 0 && !about.some((t) => holds(t, false))) more.push((about.find((t) => verdict(t) === 'follow') ?? about[0]).id);
    }
    if (more.length > 0) memo[1].clear();
    for (const id of more) keep.add(id);
  }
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

  /** The indexes of the central Node's children that stay (null: all of them). */
  let rootKept: number[] | null = null;
  /** [t] is shown ([rule]: the rules alone would show it too); its children are judged. A copy when any of them goes. */
  const prune = (t: RawTopic, rule: boolean): RawTopic => {
    if (rule === false) forced.add(t.id);
    if (untouched(t, floats.has(t)) || isFolded(t)) return t; // a fold hides what is below it already
    const out: RawTopic[] = [], kept: number[] = [];
    let changed = false, here = 0;
    for (const [i, c] of attached(t).entries()) {
      if (!shownUnder(c, false)) {
        // Opened by hand: what would be hidden right here is shown, greyed, as the file has it.
        if (open.has(t.id)) { greyAll(c); out.push(c); kept.push(i); continue; }
        here += count(c);
        changed = true;
        continue;
      }
      const byRule = rule && shownUnder(c, true);
      if (verdict(c) === 'hide' && (byRule || !keep.has(c.id))) grey.add(c.id); // only a Node shown because it is kept is drawn as usual
      const next = prune(c, byRule);
      if (next !== c) changed = true;
      out.push(next);
      kept.push(i);
    }
    if (here > 0) marks.set(t.id, here);
    if (t === shown) rootKept = here > 0 ? kept : null;
    if (!changed) return t;
    const copy: RawTopic = { ...t, children: { ...t.children, attached: out } };
    // A right-number set by hand counts the children: the ones that stay keep their side (a balanced floating Node too).
    const saved = here > 0 ? savedRightNumber(t) : null;
    if (saved !== null) copy.extensions = withRightNumber(t, keptBefore(kept, saved));
    return copy;
  };

  // The central Node stays; so does its branch while it holds anything. The floating Nodes are judged like its children.
  const top = prune(shown, true);
  const fl: RawTopic[] = [];
  let floatChanged = false;
  for (const f of detachedOf(shown)) {
    if (!shownUnder(f, false)) { count(f); floatChanged = true; continue; }
    if (verdict(f) === 'hide' && (shownUnder(f, true) || !keep.has(f.id))) grey.add(f.id);
    const next = prune(f, shownUnder(f, true));
    if (next !== f) floatChanged = true;
    fl.push(next);
  }
  // [rule] is false only for a Node shown because of [keep]: those are the ones whose letting go changes the layout.
  for (const id of forced) if (!keep.has(id)) forced.delete(id);
  const away = new Set<string>();
  const under = (t: RawTopic, into: Set<string>): void => { into.add(t.id); for (const c of [...attached(t), ...summariesOf(t)]) under(c, into); };
  for (const r of roundsOf(root)) {
    if (!r.topic) continue;
    if (r.ids.every((id) => hidden.has(id) || away.has(id))) under(r.topic, away); else if (r.ids.some((id) => forced.has(id))) under(r.topic, forced);
  }
  let behind: Set<string> | null = null;
  const behindFolds = (): ReadonlySet<string> => {
    if (behind) return behind;
    const out = behind = new Set<string>();
    const goes = (t: RawTopic): void => { out.add(t.id); attached(t).forEach(goes); };
    const look = (t: RawTopic, folded: boolean): void => {
      if (untouched(t, floats.has(t)) || hidden.has(t.id)) return;
      for (const c of attached(t)) {
        if (shownUnder(c, false)) look(c, folded || isFolded(c));
        else if (folded && !open.has(t.id)) goes(c); // (Opened by hand: its whole branch shows, greyed.)
      }
    };
    [shown, ...detachedOf(shown)].forEach((t) => look(t, isFolded(t)));
    for (const r of roundsOf(root)) if (r.topic && r.ids.every((id) => out.has(id))) under(r.topic, out);
    return out;
  };
  const kept = rootKept as number[] | null;
  const right = (n: number | null): number | null => (n === null || kept === null ? n : keptBefore(kept, n));
  if (!floatChanged) return { tree: top, hidden, grey, marks, forced, away, behindFolds, right };
  return { tree: { ...top, children: { ...top.children, detached: fl } }, hidden, grey, marks, forced, away, behindFolds, right };
}
