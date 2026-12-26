// Pitch: which parts of a space are shown full screen one after the other, and what is in each (docs/design/pitch-mode.md
// sections 3 to 5, step PM1). Nothing is made for it and nothing is saved: the order is the one the branches and things
// have. Only as much at once as can be read, so how large things are drawn comes from outside (PitchInput.size) and the
// steps are worked out again for another screen. Only calculates, and never changes the map it is given.
//
// - A mind map: the central Node with the main branches, then each branch with something under it. What floats comes after.
//   A page: its title, then what is on it, row by row from the top, a row from the left.
// - A branch comes whole when its words are large enough. If not: the Node with the level below it (in parts when that is
//   too much too), then each of those with something under it, the same way. Not when that would make nothing larger.
// - A board, a Gantt or a note box is one step, or several screens of it. On its branch a board is only its Node.
// - A free frame comes with all that is in it. Too small to read: a look at all of it, then each thing in it.
// - What is folded is not opened: it says how many are in it (pitchInto opens it). Doors too. A Sprint box, a Daywheel
//   box and a view box with nothing to show are left out, unless one is pitched itself.

import { type RawTopic, type TopicIndex, CHILD_LISTS, attached, childrenIn, detachedOf, indexTopics, isFolded, summariesOf } from '../xmind';
import { type FloatKind, FLOATING_ID, floatKind, floatingFallback, positionOf } from '../floating';
import { type Round, boundariesOf, hasSpans, inReading, keepSpans, spansOf } from '../spans';
import { foldedOf, heldBy, isFreeFrame, setFolded } from '../frame';
import { closeBoard, isInPlaceView } from '../board/display';
import { viewLook, viewProblem } from '../board/branchview';
import { NOTE, PAGE_DEPTH, descendants } from '../layout';
import { UNBALANCED } from '../sides';
import { hasFileKey } from '../filekey';
import { font } from '../space/font';
import { doorOf } from '../doorkey';
import { isPage } from '../page';
import type { Area } from '../treeframes';

/** The room a step has on the screen, and how large words are on it, all in px of the screen. */
export interface PitchScreen {
  w: number;
  h: number;
  /** The smallest words that can be read. */
  least: number;
  /** The same for a step that has only bold titles (the central Node and the main branches). */
  bold: number;
  /** Words are never drawn larger. */
  most: number;
}

/** A window dragged smaller than this (px), or one that is not on the page yet, is taken to be this large: steps for no room at all would have no end. */
const LOW = 160;
const room = (w: number, h: number): { w: number; h: number } => ({ w: Math.max(LOW, w), h: Math.max(LOW, h) });

/** Px of a computer's screen a step keeps clear of: the path above it, the buttons under it, the sides. */
export const CLEAR = { top: 68, bottom: 76, side: 70 };

/** The screen of a computer, or of a projector: words from 1/40 of its height, so that the last row can read them. The margins are for the path and the buttons. */
export const deskScreen = (w: number, h: number): PitchScreen => { const least = Math.max(LOW, h) / 40; return { ...room(w - 2 * CLEAR.side, h - CLEAR.top - CLEAR.bottom), least, bold: least, most: least * 2.2 }; };

/** The same on a phone, where the screen is narrow and what is pressed is 44 px. */
export const CLEAR_PHONE = { top: 72, bottom: 84, side: 16 };

/** A phone held upright. */
export const phoneScreen = (w: number, h: number): PitchScreen => ({ ...room(w - 2 * CLEAR_PHONE.side, h - CLEAR_PHONE.top - CLEAR_PHONE.bottom), least: 15, bold: 12, most: 33 });

export interface PitchInput {
  /** The central Node of the file. */
  root: RawTopic;
  /** What the tab shows of it when Hide Done or a filter is on (space/hide.ts HideResult.tree). */
  tree?: RawTopic;
  /** What would be hidden too if folds were open (HideResult.behindFolds()). */
  gone?: ReadonlySet<string>;
  /** Only this part: a Node, a box, a frame, the key of a boundary, or FLOATING_ID. Without it the whole space. */
  from?: string;
  screen: PitchScreen;
  /** Every main branch goes on the right of the central Node (a phone is too narrow for two sides). */
  right?: boolean;
  /** How large [ids] are together, in px of the map, when [view] is laid out (what is round them counts: a boundary, the number on a fold). */
  size(view: RawTopic, ids: readonly string[]): { w: number; h: number };
  /** Where a floating thing is drawn on the space, with everything under it. */
  area(id: string): Area | undefined;
  /** The free frame a floating thing (or another frame) is in, folded or not (frame.ts FramesWere.things). */
  home(id: string): string | undefined;
  /** Where the columns of board [id] begin, in px of the map from its left edge: a board too wide to read is cut there. */
  columns?(id: string): readonly number[];
  /** Where box [id] can be cut with every line of it whole, in px of the map from its top: one too tall to read goes on there. Without them two screens of it both show what is at the edge. */
  breaks?(id: string): readonly number[];
}

/** Something on the screen that holds more than is shown: a fold, a door to another file, or ([later]) a Node with a step of its own. */
export interface PitchStop {
  id: string;
  kind: 'fold' | 'door' | 'later';
  /** How many are in it, as a fold on the map counts; null for a door (its file is not read). */
  count: number | null;
}

export interface PitchStep {
  /** The Node, box or frame it is about (or the key of a boundary). */
  at: string;
  /** Which one of the steps about [at] this is, from 0. */
  turn: number;
  /** From where the Pitch began down to [at]. */
  path: string[];
  /** The tree to lay out for it: a copy with what the step does not show left out or folded. */
  view: RawTopic;
  /** What is on the screen from the start (of [view], only [head] and [items] are shown). */
  head: string[];
  /** What is new in it, for showing one by one: each item with what is under it. */
  items: string[][];
  stops: PitchStop[];
  /** A look at all of a frame, too small to read: what is in it comes again. */
  glance?: true;
  /** Only this part of the box [at] is on the screen, in px of the map from its corner. */
  part?: Area;
  /** How many times larger than on the map it is drawn. */
  scale: number;
}

/** The steps of a Pitch, in order; none when there is no [PitchInput.from]. */
export function pitchSteps(input: PitchInput): PitchStep[] {
  return new Planner(input, []).steps(input.from ?? null);
}

/** The steps of a fold that was clicked while pitching [input], the last of [opened]; the others are the folds clicked before it, to get to it. */
export function pitchInto(input: PitchInput, opened: readonly string[]): PitchStep[] {
  return opened.length > 0 ? new Planner(input, opened).steps(opened[opened.length - 1]) : [];
}

/** The step that shows Node or thing [id] (a link to it goes there), its own one first; -1: it is in none. */
export function stepOf(steps: readonly PitchStep[], id: string): number {
  const own = steps.findIndex((s) => s.at === id);
  return own >= 0 ? own : steps.findIndex((s) => !s.glance && s.items.some((x) => x.includes(id)));
}

/** The step one level above step [i]; -1: there is none. */
export function stepUp(steps: readonly PitchStep[], i: number): number {
  for (const id of steps[i].path.slice(0, -1).reverse()) { const up = steps.findIndex((s) => s.at === id); if (up >= 0) return up; }
  return -1;
}

/** Where a Pitch that was at step [was] is in [steps], worked out again after the map or the screen changed: at the same Node, or when that is gone at the one above it. */
export function samePlace(steps: readonly PitchStep[], was: PitchStep): number {
  for (const id of [...was.path].reverse()) {
    const own = steps.flatMap((s, i) => (s.at === id ? [i] : []));
    if (own.length > 0) return own[id === was.at ? Math.min(was.turn, own.length - 1) : 0];
    const i = stepOf(steps, id);
    if (i >= 0) return i;
  }
  return steps.length > 0 ? 0 : -1;
}

/** Steps that make nothing this much larger are not worth taking. */
const GAIN = 1.1;
/** Of the Nodes right under one, those that could be read are not drawn this much smaller for the sake of a long one beside them. */
const SPARE = 1.5;
/** Px of the map that two screens of one box both show, so that a line cut by the edge of one is whole on the other. */
const OVERLAP = 40;

/** What a step would show. [word]: the size its smallest words have on the map. */
interface Draft { at: string; path: string[]; view: RawTopic; head: string[]; items: string[][]; stops: PitchStop[]; word: number; bold?: boolean }
/** A step with how large its words are: 1 is just large enough to be read. [box]: it is about a board or box on a branch. */
interface Made { step: PitchStep; clear: number; box?: true }

/** A box [h] high in screens of at most [page] ([y, height]): each ends at the last of [breaks] it has room for. The last one is as full as the others. */
function down(h: number, page: number, breaks: readonly number[]): [number, number][] {
  const last = Math.max(0, h - page), out: [number, number][] = [];
  if (last < 1) return [[0, Math.min(page, h)]];
  // (A cut that would leave half of the screen empty is none: something larger than a screen is there.)
  const cutAt = (from: number): number | undefined => breaks.filter((b) => b > from + page / 2 && b <= from + page).pop();
  const both = page - Math.min(OVERLAP, page / 4);
  let y = 0;
  while (y < last) {
    const cut = cutAt(y);
    out.push([y, cut === undefined ? page : cut - y]);
    y = cut ?? y + both;
  }
  const from = breaks.find((b) => b >= last && b <= y) ?? last;
  return [...out, [from, h - from]];
}

const best = (list: readonly Made[]): number => list.reduce((m, x) => Math.max(m, x.clear), 0);

class Planner {
  /** What is shown of the map: a copy without what is hidden, with the clicked folds open and every boundary and summary saying which Nodes it is round. */
  private readonly tree: RawTopic;
  private readonly index: TopicIndex;
  /** What each folded frame holds out of sight. */
  private readonly held: ReadonlyMap<string, ReadonlySet<string>>;
  private readonly saved: TopicIndex;
  private readonly places = new Map<RawTopic, boolean>();
  /** The boundary the Pitch is about, when it is about one. */
  private round: Round | null = null;
  /** The Nodes right in it: the ones it is round, and those of the summaries about only them. */
  private inRound: readonly RawTopic[] = [];

  constructor(private readonly input: PitchInput, private readonly opened: readonly string[]) {
    const shown = input.tree ?? input.root, open = new Set([...opened, input.from ?? input.root.id]);
    this.saved = indexTopics(input.root);
    this.held = heldBy(shown);
    const away = new Set([...this.held].flatMap(([f, ids]) => (open.has(f) ? [] : [...ids])));
    this.tree = this.tidy(shown, open, (id) => !!input.gone?.has(id) || away.has(id));
    this.index = indexTopics(this.tree);
  }

  steps(target: string | null): PitchStep[] {
    const made = this.about(target), turns = new Map<string, number>();
    return made.map(({ step }) => {
      const turn = turns.get(step.at) ?? 0;
      turns.set(step.at, turn + 1);
      return { ...step, turn };
    });
  }

  private about(target: string | null): Made[] {
    if (target === null) return [...this.branch(this.tree), ...this.loose()];
    if (target === FLOATING_ID) return this.loose();
    this.round = boundariesOf(this.tree).find((b) => b.key === this.input.from) ?? null;
    const holder = this.round && (this.round.own ? this.round.parent : this.round.t);
    if (this.round && holder && attached(holder).some((k) => k.id === this.round!.ids[0])) {
      const { ids } = this.round, about = new Map(spansOf(holder).flatMap((s) => (s.topic ? [[s.topic.id, s.ids] as const] : [])));
      this.inRound = inReading(holder).filter((k) => (about.get(k.id) ?? [k.id]).every((id) => ids.includes(id)));
    }
    const t = this.index.topics.get(target);
    if (t) return this.index.parents.get(target)?.list === 'detached' ? this.thing(t) : this.branch(t);
    if (!this.round || target !== this.round.key) return [];
    // (Round a floating Node: that Node.)
    return holder && this.inRound.length > 0 ? this.boundary(this.round, holder, this.inRound) : this.branch(this.round.t);
  }

  // ------------------------------------------------------------ the tree

  private tidy(t: RawTopic, open: ReadonlySet<string>, gone: (id: string) => boolean): RawTopic {
    const out: RawTopic = { ...t };
    if (hasSpans(t)) {
      // (Their numbers count the children in the file.)
      const own = { ...(this.saved.topics.get(t.id) ?? t) };
      keepSpans(own);
      out.boundaries = own.boundaries;
      out.summaries = own.summaries;
    }
    if (open.has(t.id)) {
      delete out.branch;
      if (isFreeFrame(t) && foldedOf(t)) setFolded(out, null);
    }
    if (t.children) {
      out.children = { ...t.children };
      for (const list of CHILD_LISTS) {
        if (!Array.isArray(t.children[list])) continue;
        const kids = childrenIn(t, list).map((c, i) => (list === 'detached' && !positionOf(c) ? { ...c, position: floatingFallback(i) } : c));
        out.children[list] = kids.filter((c) => !gone(c.id)).map((c) => this.tidy(c, open, gone));
      }
    }
    return out;
  }

  /** Is [t] a board or a Gantt in place? It has a step of its own. */
  private apart(t: RawTopic): boolean {
    let is = this.places.get(t);
    if (is === undefined) this.places.set(t, is = isInPlaceView(this.input.root, t));
    return is;
  }

  /** The Nodes right under [t] that the map draws, as they are read: none in a fold, a board or a picture. */
  private inside(t: RawTopic): readonly RawTopic[] { return isFolded(t) || hasFileKey(t) || this.apart(t) ? [] : inReading(t); }

  private idsIn(t: RawTopic): string[] { return [t.id, ...this.inside(t).flatMap((c) => this.idsIn(c))]; }

  private depth(t: RawTopic): number {
    const up = this.index.parents.get(t.id);
    return !up ? (isPage(t) ? PAGE_DEPTH : 0) : up.list === 'attached' ? Math.max(0, this.depth(up.parent)) + 1 : 1;
  }

  /** From where the Pitch began down to [t]. */
  private pathOf(t: RawTopic): string[] {
    const { from } = this.input, out: string[] = [];
    for (let at = t; ;) {
      out.unshift(at.id);
      if (at.id === from) return out;
      if (this.round && this.inRound.includes(at)) return [this.round.key, ...out];
      const up = this.index.parents.get(at.id);
      if (!up) return out;
      if (up.list === 'detached') {
        for (let f = this.homeOf(at.id); f !== undefined; f = this.homeOf(f)) { out.unshift(f); if (f === from) return out; }
        return [from === FLOATING_ID ? from : up.parent.id, ...out];
      }
      at = up.parent;
    }
  }

  /** What [t] itself holds out of sight, as drawn on the map. */
  private tell(t: RawTopic, stops: PitchStop[]): void {
    if (doorOf(t)) stops.push({ id: t.id, kind: 'door', count: null });
    if (isFolded(t) && !hasFileKey(t) && attached(t).length > 0) stops.push({ id: t.id, kind: 'fold', count: descendants(t) });
  }

  /** [t] folded, for a step before its own. */
  private shut(t: RawTopic, stops: PitchStop[]): RawTopic {
    if (doorOf(t)) stops.push({ id: t.id, kind: 'door', count: null });
    stops.push({ id: t.id, kind: 'later', count: descendants(t) });
    const out: RawTopic = { ...t, branch: 'folded' };
    if (this.apart(t)) closeBoard(out);
    return out;
  }

  /** Child [t] of a step: with everything under it ([deep]) but the boards, or by itself. */
  private drawn(t: RawTopic, deep: boolean, stops: PitchStop[]): RawTopic {
    if (this.apart(t) || (!deep && this.inside(t).length > 0)) return this.shut(t, stops);
    this.tell(t, stops);
    const kids = this.inside(t);
    return kids.length === 0 ? t : this.withKids(t, new Map(kids.map((k) => [k.id, this.drawn(k, deep, stops)])));
  }

  private withKids(t: RawTopic, kids: ReadonlyMap<string, RawTopic>): RawTopic {
    const of = (list: RawTopic[]): RawTopic[] => list.flatMap((k) => kids.get(k.id) ?? []);
    return { ...t, children: { ...t.children, attached: of(attached(t)), summary: of(summariesOf(t)), detached: [] } };
  }

  /** The central Node's copy [out], with every branch on the right when that is asked. */
  private sided(out: RawTopic): RawTopic {
    if (this.input.right && !isPage(out)) out.structureClass = 'org.xmind.ui.logic.right';
    return out;
  }

  /** The map with nothing but [part] in it, where Node [t] hangs, so that it is drawn as it is there. The Nodes above it are laid out and not shown. */
  private hang(t: RawTopic, part: RawTopic): RawTopic {
    const bare = (up: RawTopic, children: RawTopic['children']): RawTopic => {
      const { branch: _branch, boundaries: _boundaries, summaries: _summaries, ...rest } = up;
      const out = { ...rest, children } as RawTopic;
      if (this.apart(up)) closeBoard(out);
      return up === this.tree ? this.sided(out) : out;
    };
    let cur = part;
    for (let at = this.index.parents.get(t.id); at; at = this.index.parents.get(at.parent.id)) {
      if (at.list === 'detached') return bare(this.tree, { attached: [], detached: [cur] });
      // (The Node of a summary is drawn as a main branch is.)
      if (at.list === 'summary') return bare(this.tree, { attached: [cur] });
      cur = bare(at.parent, { attached: [cur] });
    }
    return cur;
  }

  /** A step of [t] with [kids] of it: with everything under them ([deep]) or only themselves. [round]: they alone, in this boundary. */
  private draft(t: RawTopic, kids: readonly RawTopic[], deep: boolean, round?: Round): Draft {
    const stops: PitchStop[] = [], all = this.inside(t).length;
    if (!round) this.tell(t, stops);
    const made = new Map(kids.map((k) => [k.id, this.drawn(k, deep, stops)]));
    const part = kids.length > 0 ? this.withKids(t, made) : { ...t };
    if (Array.isArray(part.boundaries)) {
      const within = round && new Set(spansOf(t).filter((s) => s.ids.every((id) => round.ids.includes(id))).map((s) => s.entry));
      part.boundaries = (part.boundaries as { range?: unknown }[]).filter((e) => (within ? within.has(e as Record<string, unknown>) : e?.range !== 'master'));
    }
    if (t === this.tree) {
      this.sided(part);
      // (How many go right was set for all of them.)
      if (kids.length < all && Array.isArray(part.extensions)) part.extensions = (part.extensions as { provider?: unknown }[]).filter((e) => e?.provider !== UNBALANCED);
    }
    const level = this.depth(t), under = kids.length === 0 ? [] : [this.depth(kids[0]), ...(deep && kids.some((k) => this.inside(k).length > 0) ? [this.depth(kids[0]) + 1] : [])];
    const small = [...(round ? [] : [level]), ...under].map(font).reduce((a, b) => (b.size < a.size ? b : a));
    return {
      at: round?.key ?? t.id, path: round ? [round.key] : this.pathOf(t), view: this.hang(t, part), head: round ? [] : [t.id],
      items: this.items(t, kids, made), stops, word: small.size, bold: small.weight >= 600,
    };
  }

  /** What comes with one press each when they come one by one: a child with all under it, those in one boundary together. */
  private items(t: RawTopic, kids: readonly RawTopic[], made: ReadonlyMap<string, RawTopic>): string[][] {
    const out: string[][] = [], spans = spansOf(t), rounds = spans.filter((s) => s.kind === 'boundary').sort((a, b) => b.ids.length - a.ids.length);
    let last: unknown = null;
    for (const k of kids) {
      const about = spans.find((s) => s.topic === k)?.ids ?? [k.id];
      const round = rounds.find((r) => about.every((id) => r.ids.includes(id)))?.entry ?? null;
      const ids = this.idsIn(made.get(k.id)!);
      if (round && round === last) out[out.length - 1].push(...ids); else out.push(ids);
      last = round;
    }
    return out;
  }

  private make(d: Draft): Made {
    const { screen } = this.input, { w, h } = this.input.size(d.view, [...d.head, ...d.items.flat()]);
    const scale = Math.min(screen.w / Math.max(1, w), screen.h / Math.max(1, h), screen.most / d.word);
    const { word, bold, ...step } = d;
    return { step: { ...step, turn: 0, scale }, clear: (scale * word) / (bold ? screen.bold : screen.least) };
  }

  /** The steps of the boards under [kids]. */
  private boards(kids: readonly RawTopic[]): Made[] {
    return kids.flatMap((k) => (this.apart(k) ? this.box(k) : this.boards(this.inside(k))));
  }

  private branch(t: RawTopic): Made[] {
    if (this.apart(t)) return this.box(t);
    const kids = this.inside(t), more = kids.filter((k) => this.apart(k) || this.inside(k).length > 0);
    const whole = (): Made[] => [first, ...this.boards(kids)], first = this.make(this.draft(t, kids, true));
    // (The central Node first shows what main branches there are, however small the map is.)
    const overview = t === this.tree && more.length > 0;
    if (!overview && first.clear >= 1) return whole();
    const split = [...this.level(t, kids, more.length > 0 ? null : first), ...more.flatMap((k) => this.branch(k))];
    return !overview && first.clear * GAIN >= best(split.filter((s) => !s.box)) ? whole() : split;
  }

  /** [t] with the level below it: in one step, or in as many as it takes to read them, [t] in each. [known]: that one step, when it was made already. */
  private level(t: RawTopic, kids: readonly RawTopic[], known: Made | null): Made[] {
    const show = (list: readonly RawTopic[]): Made => this.make(this.draft(t, list, false));
    const all = known ?? show(kids);
    if (all.clear >= 1) return [all];
    const out: Made[] = [];
    let now: RawTopic[] = [], made: Made | null = null, worst = 1, could = 0;
    for (const part of this.parts(t, kids, show)) {
      const one = show(part), low = Math.min(worst, one.clear), high = Math.max(could, one.clear), next: Made | null = made ? show([...now, ...part]) : null;
      // (One too wide to be read even alone takes others along, as long as they do not make it smaller nor it them a lot.)
      if (next && (next.clear >= 1 || (low < 1 && next.clear * GAIN >= low && next.clear * SPARE >= Math.min(1, high)))) { now = [...now, ...part]; made = next; worst = low; could = high; continue; }
      if (made) out.push(made);
      now = [...part]; made = one; worst = could = one.clear;
    }
    if (made) out.push(made);
    return out.length > 1 && best(out) <= all.clear * GAIN ? [all] : out;
  }

  /** [kids] of [t] in the pieces that are not cut: a summary with the last Node it is about; what one boundary or summary is round together, when that can be read. */
  private parts(t: RawTopic, kids: readonly RawTopic[], show: (list: readonly RawTopic[]) => Made): RawTopic[][] {
    const place = new Map(kids.map((k, i) => [k.id, i])), joined = kids.map(() => false); // (is it held together with the one before it?)
    for (const s of spansOf(t)) {
      const at = [...s.ids, ...(s.topic ? [s.topic.id] : [])].flatMap((id) => place.get(id) ?? []);
      for (let i = Math.min(...at) + 1; i <= Math.max(...at); i++) joined[i] = true;
    }
    const sums = new Set(summariesOf(t)), out: RawTopic[][] = [];
    const cut = (list: readonly RawTopic[], together: (k: RawTopic) => boolean): RawTopic[][] => list.reduce<RawTopic[][]>((all, k) => {
      if (all.length > 0 && together(k)) all[all.length - 1].push(k); else all.push([k]);
      return all;
    }, []);
    for (const big of cut(kids, (k) => joined[place.get(k.id)!])) {
      if (big.length === 1 || show(big).clear >= 1) out.push(big); else out.push(...cut(big, (k) => sums.has(k)));
    }
    return out;
  }

  /** Only what is in boundary [b], [kids] of [holder]: all of it, or a look at it and then each Node in it. */
  private boundary(b: Round, holder: RawTopic, kids: readonly RawTopic[]): Made[] {
    return this.lookThen(this.make(this.draft(holder, kids, true, b)), () => kids.flatMap((k) => this.branch(k)), () => this.boards(kids));
  }

  /** [all] when it can be read or nothing in it gets larger by itself ([rest]: what it did not show); else a look at it, then [each]. */
  private lookThen(all: Made, each: () => Made[], rest: () => Made[] = () => []): Made[] {
    if (all.clear >= 1) return [all, ...rest()];
    const list = each();
    if (all.clear * GAIN >= best(list)) return [all, ...rest()];
    return [{ ...all, step: { ...all.step, glance: true } }, ...list];
  }

  // ------------------------------------------------------------ what stands on the space

  private homeOf(id: string): string | undefined {
    const f = this.input.home(id);
    return f !== undefined && f !== id && this.index.topics.has(f) ? f : undefined;
  }

  /** What stands on the space in no frame, in order. */
  private loose(): Made[] {
    return this.inOrder(detachedOf(this.tree).filter((t) => this.shows(t) && this.homeOf(t.id) === undefined)).flatMap((t) => this.thing(t));
  }

  /** Is floating thing [t] something to show? */
  private shows(t: RawTopic): boolean {
    const kind = floatKind(t);
    if (kind === 'view') return viewLook(t) !== 'daywheel' && viewProblem(this.input.root, t) === null;
    return kind !== 'sprint' && kind !== 'daywheel';
  }

  /**
   * [things] row by row from the top, each row from the left: a row is what begins above the middle of its topmost thing. Things
   * under one another in a row stay so. One with no place comes last.
   */
  private inOrder(things: readonly RawTopic[]): RawTopic[] {
    const all = things.map((t) => ({ t, a: this.input.area(t.id) }));
    type Placed = { t: RawTopic; a: Area };
    const lines = (list: readonly Placed[], from: 'x' | 'y', size: 'w' | 'h'): Placed[][] => {
      const out: Placed[][] = [];
      for (const p of [...list].sort((p, q) => p.a[from] - q.a[from])) {
        const first = out[out.length - 1]?.[0];
        if (first && p.a[from] < first.a[from] + first.a[size] / 2) out[out.length - 1].push(p); else out.push([p]);
      }
      return out;
    };
    const placed = lines(all.filter((p): p is Placed => !!p.a), 'y', 'h').flatMap((row) => lines(row, 'x', 'w').flatMap((column) => [...column].sort((p, q) => p.a.y - q.a.y || p.a.x - q.a.x)));
    return [...placed, ...all.filter((p) => !p.a)].map((p) => p.t);
  }

  private thing(t: RawTopic): Made[] {
    const kind = floatKind(t);
    return kind === 'frame' ? this.frame(t) : kind === 'node' || kind === 'board' ? this.branch(t) : this.box(t, kind); // (a board marked Reference is drawn as branches)
  }

  private frame(f: RawTopic): Made[] {
    const draft = (inside: readonly RawTopic[], stops: PitchStop[]): Draft => ({
      at: f.id, path: this.pathOf(f), view: { ...this.hang(f, f), children: { attached: [], detached: [f, ...inside] } }, head: [],
      items: [[f.id, ...inside.flatMap((t) => this.idsIn(t))]], stops, word: NOTE.size,
    });
    if (foldedOf(f)) return [this.make(draft([], [this.folded(f)]))];
    const inFrame = (id: string): RawTopic[] => this.inOrder(detachedOf(this.tree).filter((t) => this.shows(t) && this.homeOf(t.id) === id));
    const deep = (id: string): RawTopic[] => inFrame(id).flatMap((t) => [t, ...(isFreeFrame(t) ? deep(t.id) : [])]);
    const all = deep(f.id), stops: PitchStop[] = [];
    const look = (t: RawTopic): void => { if (isFreeFrame(t)) { if (foldedOf(t)) stops.push(this.folded(t)); } else if (!this.apart(t)) { this.tell(t, stops); this.inside(t).forEach(look); } };
    all.forEach(look);
    return this.lookThen(this.make(draft(all, stops)), () => inFrame(f.id).flatMap((t) => this.thing(t)));
  }

  /** What folded frame [f] says is in it. */
  private folded(f: RawTopic): PitchStop {
    const mine = [...(this.held.get(f.id) ?? [])].filter((id) => this.input.home(id) === f.id && this.shows(this.saved.topics.get(id)!));
    return { id: f.id, kind: 'fold', count: mine.length };
  }

  /** One thing with an outline of its own: all of it, or as many screens as it takes to read it. */
  private box(t: RawTopic, kind?: FloatKind): Made[] {
    // (A boundary round it alone is no part of it.)
    const own: RawTopic = Array.isArray(t.boundaries) ? { ...t, boundaries: (t.boundaries as { range?: unknown }[]).filter((e) => e?.range !== 'master') } : t;
    const all = this.make({ at: t.id, path: this.pathOf(t), view: this.hang(t, own), head: [], items: [[t.id]], stops: doorOf(t) ? [{ id: t.id, kind: 'door', count: null }] : [], word: NOTE.size });
    // (Nothing to read on a picture or a file.)
    if (kind === 'picture') return [{ ...all, clear: 1 }];
    if (all.clear >= 1) return [{ ...all, box: true }];
    const { screen } = this.input, size = this.input.size(all.step.view, [t.id]);
    const scaleOf = (w: number): number => Math.min(screen.w / w, screen.most / NOTE.size), clearOf = (scale: number): number => (scale * NOTE.size) / screen.least;
    const out: Made[] = [], breaks = [...(this.input.breaks?.(t.id) ?? [])].sort((a, b) => a - b);
    const across = this.across(t.id, size.w), scale = scaleOf(Math.max(...across.map(([, w]) => w)));
    for (const [x, w] of across) {
      for (const [y, h] of down(size.h, screen.h / scale, breaks)) out.push({ step: { ...all.step, scale, part: { x, y, w, h } }, clear: clearOf(scale), box: true });
    }
    return best(out) <= all.clear * GAIN ? [{ ...all, box: true }] : out;
  }

  /** The widths a box is shown in, one after the other ([x, width]): all of it, or as many of its columns at once as can be read. The last one is as full as the others. */
  private across(id: string, w: number): [number, number][] {
    const { screen } = this.input, room = (screen.w * NOTE.size) / screen.least;
    const cuts = w > room ? [...new Set(this.input.columns?.(id) ?? [])].filter((x) => x > 0 && x < w).sort((a, b) => a - b) : [];
    const out: [number, number][] = [];
    let from = 0;
    cuts.forEach((x, i) => { if ((cuts[i + 1] ?? w) - from > room) { out.push([from, x - from]); from = x; } });
    if (out.length > 0) from = cuts.find((x) => w - x <= room) ?? from;
    return [...out, [from, w - from]];
  }
}
