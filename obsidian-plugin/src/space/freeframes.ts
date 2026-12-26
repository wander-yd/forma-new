// The free frames on the map (docs/design/boundary-summary.md, B4): where each is drawn, what is in it now, and what goes
// with it when it is carried, copied or pulled at a corner. A free frame is a floating Node but no box: it is drawn with the
// other boundaries, under everything (space/render.ts), and only its line and name take the pointer (space/boundaries.ts).
// The rules are src/frame.ts. Nothing here draws.
//
// A frame grows by itself round what is in it. That is worked out at every draw, also while a note in it is typed; it is
// written into the file only with an edit of something in it ([settle]), so looking at a map never changes it.

import { type Box, centreFor, hangsFrom } from '../layout';
import { type Area, type Pt, type TreeFrame, FRAME, fitted } from '../treeframes';
import {
  type Corner, type FrameAt, type FramesNow, type Thing, FREE, addFrame, barOf, contentsOf, encloses, foldedAway, foldedOf, frameRound, grown, heldBy, holds, isFreeFrame,
  layFrames, pulledCorner, sameArea, saveArea, savedArea, setFolded, setTint, tintOf, unmoved,
} from '../frame';
import { positionOf } from '../floating';
import { homeSide } from '../sides';
import { isPage } from '../page';
import { type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import type { ViewHost } from '../viewhost';

/** Boxes as laid out, and how far each Node reaches with everything under it. */
export interface Laid { boxes: readonly Box[]; reach: ReadonlyMap<string, Area> }

/** What the free frames ask of the view. */
export interface FreeFramesSurface {
  /** The open document, its selection and undo steps. */
  readonly host: Pick<ViewHost, 'doc' | 'change' | 'fold' | 'stepping'>;
  /** The boxes as drawn now. */
  boxes(): readonly Box[];
  /** The whole map laid out, with what Hide Done, a filter or a look at one branch hides. */
  everything(root: RawTopic): Laid;
  /** Is one branch looked at alone? */
  looking(): boolean;
  /** What is on the page now, with how far each Node reaches. */
  drawn(): Laid;
  /** How wide a frame's name is drawn. */
  widthOf(name: string): number;
  /** The ids of [ids] without those that are never copied (a Sprint box, a view box). */
  leaveOut(ids: string[]): string[];
  /** The place of floating Node [id] is in the file as it is seen: a shift on screen that held its corner (space/pins.ts) goes. Was there one? */
  unpin(id: string): boolean;
}

/** How many layouts are remembered for undo and redo. */
const PAST = 60;
const NONE: FramesNow = { at: new Map(), things: new Map(), drawn: new Map(), changed: new Set(), holds: new Map() };
const tenth = (v: number): number => Math.round(v * 10) / 10;
const hundredth = (v: number): number => Math.round(v * 100) / 100;
const shifted = (a: Area, dx: number, dy: number): Area => ({ ...a, x: a.x + dx, y: a.y + dy });

/** What stands on the space by itself in [laid], with how far it reaches. */
const thingsIn = (laid: Laid): Thing[] => laid.boxes.filter((b) => b.floating && !b.parentId).map((b) => ({ id: b.id, own: b, at: laid.reach.get(b.id) ?? b }));

/** The free frames of [root] where they are saved, with what the folded ones hold. */
function framesAt(root: RawTopic): FrameAt[] {
  const held = heldBy(root);
  return detachedOf(root).flatMap((t, i) => (isFreeFrame(t) ? [{ id: t.id, at: savedArea(t, i), holds: held.get(t.id) }] : []));
}

/** The free frames of [root] and what is in each, as [laid], with nothing known from before (a step of a Pitch). */
export const framesOn = (root: RawTopic, laid: Laid): FramesNow => layFrames(framesAt(root), thingsIn(laid), null);

/** How many things are in frame [id]. */
const inIt = (now: FramesNow, id: string): number => [...now.things.values()].filter((x) => x.home === id).length;

/**
 * [topics], the free frames of a space that are in sight, as drawn in [now], the larger ones first. [naming]: the one whose
 * name is being typed. [count]: how many things a folded one holds.
 */
export function framesDrawn(topics: readonly RawTopic[], now: FramesNow, widthOf: (name: string) => number, naming: { key: string; text: string } | null = null, count = (id: string): number => inIt(now, id)): TreeFrame[] {
  const size = (a: Area): number => a.w * a.h;
  return topics.map((t) => {
    const folded = foldedOf(t) ? count(t.id) : undefined;
    const full = now.drawn.get(t.id)!, at = folded === undefined ? full : barOf(full), typed = naming?.key === t.id;
    // (The arrow is before the name, and of a folded one the count after it.)
    const room = at.w - 2 * FRAME.nameX - FRAME.fold - (folded === undefined ? 0 : FRAME.count);
    const words = fitted(typed ? naming.text : t.title ?? '', widthOf, Math.max(40, Math.min(FRAME.nameMax, room)));
    const tint = tintOf(t);
    const frame: TreeFrame = {
      key: t.id, parent: null, ids: [], words, line: typed || words !== '', nameW: words === '' ? 0 : Math.ceil(widthOf(words)),
      free: true, pieces: [{ ...at, side: 1, ids: [], named: true }],
      ...(folded === undefined ? {} : { folded }), ...(tint === null ? {} : { tint }),
    };
    return { frame, size: size(now.at.get(t.id)!) };
  }).sort((a, b) => size(b.frame.pieces[0]) - size(a.frame.pieces[0]) || b.size - a.size).map((x) => x.frame);
}

/** Saves frames [ids] as large as they are drawn in [now]. */
function saveAll(root: RawTopic, now: FramesNow, ids: ReadonlySet<string>): void {
  for (const id of ids) { const t = findTopic(root, id); if (t && isFreeFrame(t)) saveArea(t, now.drawn.get(id)!); }
}

export class FreeFrames {
  /** The last layout: null before the first one of a file (then nothing in it counts as a change). */
  private now: FramesNow | null = null;
  private things: Thing[] = [];
  /** The last layout with everything on the space in sight: what is in the frames that a look at one branch, a filter or Hide Done hides. */
  private last: FramesNow | null = null;
  /** What was drawn last, and what was known before that draw. */
  private boxes: readonly Box[] = [];
  private before: { boxes: readonly Box[]; now: FramesNow | null; last: FramesNow | null } | null = null;

  /** The last layouts, for undo and redo. */
  private past: FramesNow[] = [];

  /** What folded frames hold in the last layout: out of sight. */
  private away: ReadonlySet<string> = new Set();

  constructor(private readonly view: FreeFramesSurface) {}

  private get root(): RawTopic | null { return this.view.host.doc?.sheets[0].rootTopic ?? null; }

  // ------------------------------------------------------------ what the drawing reads

  /** The topics of [shown] that are out of sight in a folded frame: their boxes are not drawn. */
  hidden(shown: RawTopic): ReadonlySet<string> { return foldedAway(shown); }

  /** Are there free frames in [shown] (the tree as it is looked at)? */
  any(shown: RawTopic): boolean { return detachedOf(shown).some(isFreeFrame); }

  /**
   * The free frames of [shown] as drawn round [laid], the larger ones first; those in a folded one are left out. [laid]
   * has the boxes that are out of sight in one too. [naming]: the one whose name is being typed.
   */
  lay(shown: RawTopic, laid: Laid, naming: { key: string; text: string } | null): TreeFrame[] {
    const held = heldBy(shown), frames = framesAt(shown);
    this.before = { boxes: this.boxes, now: this.now, last: this.last };
    this.boxes = laid.boxes;
    this.away = new Set([...held.values()].flatMap((s) => [...s]));
    if (frames.length === 0) { this.now = NONE; this.things = []; if (!this.root || !this.any(this.root)) this.last = NONE; return []; }
    this.things = thingsIn(laid);
    this.relay(frames);
    return framesDrawn(detachedOf(shown).filter((t) => isFreeFrame(t) && !this.away.has(t.id)), this.now!, (name) => this.view.widthOf(name), naming);
  }

  /**
   * After a draw: what is in the frames is known once with everything in sight, also when the map was opened as it was left,
   * looking at one branch (settleHidden asks what was in them before the edit).
   */
  drawn(): void {
    const root = this.root;
    if (this.last !== null || !root) return;
    this.last = this.any(root) ? layFrames(framesAt(root), thingsIn(this.view.everything(root)), null) : NONE;
  }

  private relay(frames: readonly FrameAt[]): void {
    // (Back from a look that hid every frame: what is known is from before it.)
    const were = this.now === NONE ? this.last : this.now;
    this.now = layFrames(frames, this.things, (this.view.host.stepping ? this.knownAt(frames) : null) ?? were);
    if (this.now.at.size === 0) return;
    if (this.past.length > 0 && this.sameAs(this.past[this.past.length - 1], frames)) this.past.pop();
    this.past.push(this.now);
    if (this.past.length > PAST) this.past.shift();
    if (this.root && this.allSeen(this.root)) this.last = this.now;
  }

  /** Do [frames] and what [then] had in them stand where they stood in it? */
  private sameAs(then: FramesNow, frames: readonly FrameAt[]): boolean {
    if (then.at.size !== frames.length || !frames.every((f) => { const a = then.at.get(f.id); return !!a && sameArea(a, f.at); })) return false;
    const now = new Map(this.things.map((t) => [t.id, t.own]));
    return [...then.things.values()].every((t) => { const own = now.get(t.id); return then.at.has(t.id) || (!!own && unmoved(t.own, own)); });
  }

  /**
   * Undo and redo put frames and Nodes back where they were: what was in which frame then, the layout that knew most. (From where
   * things are alone it could be another one: a frame that was drawn larger than saved holds less than half of what is in it.)
   */
  private knownAt(frames: readonly FrameAt[]): FramesNow | null {
    let best: FramesNow | null = null;
    for (const then of this.past) if (then.things.size >= (best?.things.size ?? 0) && this.sameAs(then, frames)) best = then;
    return best;
  }

  /**
   * The frames an edit made grow, right after the draw that follows it: something in one that sticks out of it as saved was
   * edited ([edited]: what a note is typed at or pulled to is drawn before it is in the file), or got larger in that draw
   * with it (a Sprint box, from a Node elsewhere). A redraw for another reason (a look, a font, a picture that came in) is no edit.
   */
  private grew(now: FramesNow, edited: (id: string) => boolean): Set<string> {
    const out = new Set(now.changed);
    // (The smallest first: a frame that grew in a larger one makes that one grow.)
    for (const [id, at] of now.drawn) {
      const saved = now.at.get(id)!;
      if (out.has(id) || sameArea(at, saved)) continue;
      for (const t of now.things.values()) if (t.home === id && !encloses(saved, t.at) && (out.has(t.id) || edited(t.id))) { out.add(id); break; }
    }
    return out;
  }

  /**
   * A board is laid out round its middle, so one that got taller or shorter in the edit just drawn has another corner. On
   * screen it keeps the one it had (space/pins.ts, for this session); in a frame its place is saved so, or the frame would
   * grow at the top for nothing, and the file would not say what is seen. True when one was moved back.
   */
  private holdCorners(root: RawTopic, edited: (id: string) => boolean): boolean {
    const b = this.before;
    if (!b?.now || b.now.things.size === 0) return false;
    const was = new Map(b.boxes.map((x) => [x.id, x])), byId = new Map(this.boxes.map((x) => [x.id, x])), held = new Map<string, { t: RawTopic; p: Pt; board: Box }>();
    for (const box of this.boxes) {
      const old = was.get(box.id);
      if (!box.panel || box.anchor || !old?.panel || (Math.abs(old.w - box.w) < 0.5 && Math.abs(old.h - box.h) < 0.5)) continue;
      const dx = old.x - box.x, dy = old.y - box.y;
      let top = box;
      for (let up = hangsFrom(top); up && byId.has(up); up = hangsFrom(top)) top = byId.get(up)!;
      if ((Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) || held.has(top.id) || !b.now.things.has(top.id) || !edited(top.id)) continue;
      const t = findTopic(root, top.id), p = t && positionOf(t);
      if (!t || !p) continue;
      // (Standing by itself it went by half of what it grew; the layout may also have moved it clear of a neighbour, which is no part of its place.)
      const by = top === box ? { x: (box.w - old.w) / 2, y: (box.h - old.h) / 2 } : { x: dx, y: dy };
      t.position = { x: hundredth(p.x + by.x), y: hundredth(p.y + by.y) };
      held.set(top.id, { t, p, board: old });
    }
    if (held.size === 0) return false;
    // Not drawn at its corner so (a neighbour is in the way): its place stays as it was, as for a board in no frame.
    const then = new Map(this.view.everything(root).boxes.map((x) => [x.id, x]));
    for (const [id, { t, p, board }] of held) {
      const at = then.get(board.id);
      if (at && Math.abs(at.x - board.x) < 1 && Math.abs(at.y - board.y) < 1) continue;
      t.position = p;
      held.delete(id);
    }
    // (The draw with it where it jumped to never was.)
    if (held.size > 0) { this.now = b.now; this.last = b.last; }
    return held.size > 0;
  }

  /**
   * After the draw that follows an edit: the frames the edit made grow are saved as large as they are drawn, in the same
   * undo step. [edited]: did the edit change that floating Node, or anything under it? True when the map is to be drawn
   * again, and then asked again (a board went back to its corner; a frame grew over something beside it, which is in it now).
   */
  settle(edited: (id: string) => boolean): boolean {
    const root = this.root, first = this.now;
    if (!root || !first) return false;
    if (this.holdCorners(root, edited)) return true;
    this.settleHidden(root, edited);
    this.takeIn(root, edited);
    // (Each time round a frame takes in at least one thing more, or it ends.)
    for (let n = 0, grew: ReadonlySet<string> = this.grew(this.now!, edited); n < 20 && grew.size > 0; n++, grew = this.now!.changed) {
      saveAll(root, this.now!, grew);
      this.relay(framesAt(root).filter((f) => this.now!.at.has(f.id)));
    }
    this.coverHidden(root, edited);
    this.placeAsSeen(root, edited);
    return [...first.drawn].some(([id, at]) => !sameArea(at, this.now!.drawn.get(id) ?? at));
  }

  /**
   * A frame can be drawn larger than it is saved (a picture that came in late, another font). What the edit put in the part
   * that is seen is in it: it is saved so.
   */
  private takeIn(root: RawTopic, edited: (id: string) => boolean): void {
    const now = this.now!, size = (a: Area): number => a.w * a.h, into = new Set<string>();
    for (const t of this.things) {
      const was = this.before?.now?.things.get(t.id);
      if (!edited(t.id) || (was && was.home === now.things.get(t.id)?.home && unmoved(was.own, t.own))) continue; // (only what was put there)
      const home = now.things.get(t.id)?.home, least = home === undefined ? Infinity : size(now.at.get(home)!);
      const seen = [...now.drawn].filter(([id, a]) => !sameArea(a, now.at.get(id)!) && size(now.at.get(id)!) < least && holds(a, t.at)).sort((a, b) => size(a[1]) - size(b[1]))[0];
      if (seen) into.add(seen[0]);
    }
    if (into.size === 0) return;
    saveAll(root, now, into);
    this.relay(framesAt(root).filter((f) => this.now!.at.has(f.id)));
  }

  /** Did the edit change [id], or a frame it is in? */
  private touched(id: string | undefined, edited: (id: string) => boolean): boolean {
    return id !== undefined && (edited(id) || this.touched(this.now!.things.get(id)?.home, edited));
  }

  /**
   * Hide Done, a filter or a look at one branch hides Nodes of a tree: a frame saved with an edit of it, or of the tree, goes round those too, or
   * most of the tree could be out of it when the file is opened with everything in sight.
   */
  private coverHidden(root: RawTopic, edited: (id: string) => boolean): void {
    const now = this.now!;
    if ((!this.view.looking() && !this.boxes.some((b) => (b.hiddenHere ?? 0) > 0)) || ![...now.things.keys()].some((id) => this.touched(id, edited))) return;
    const all = new Map(thingsIn(this.view.everything(root)).map((t) => [t.id, t.at]));
    // (The smallest first: one that grows can make the one it is in grow.)
    for (const f of framesAt(root).filter((x) => now.at.has(x.id)).sort((a, b) => a.at.w * a.at.h - b.at.w * b.at.h)) {
      const mine = [...now.things.values()].filter((t) => t.home === f.id);
      const at = !f.holds && mine.some((t) => this.touched(t.id, edited)) ? grown(f.at, mine.map((t) => all.get(t.id) ?? t.at)) : f.at;
      if (!sameArea(at, f.at)) saveArea(findTopic(root, f.id)!, at);
      all.set(f.id, f.holds ? barOf(at) : at);
    }
    this.relay(framesAt(root).filter((f) => this.now!.at.has(f.id)));
  }

  /**
   * A board can be shifted on screen for this session (space/pins.ts). A frame is saved round what is seen, so when it, or
   * what is in it, was edited the board's place is saved as it is seen too: it is there again when the file is opened.
   */
  private placeAsSeen(root: RawTopic, edited: (id: string) => boolean): void {
    const now = this.now!, seen = this.seen();
    for (const t of detachedOf(root)) {
      if (isFreeFrame(t) || now.things.get(t.id)?.home === undefined || !this.touched(t.id, edited)) continue;
      const p = seen(t);
      if (p && this.view.unpin(t.id)) t.position = { x: hundredth(p.x), y: hundredth(p.y) };
    }
  }

  /** The same for the frames that are out of sight, when what is in one was edited (a tree looked at alone): on the whole map, as it was last seen. */
  private settleHidden(root: RawTopic, edited: (id: string) => boolean): void {
    const now = this.now!, last = this.last;
    if (!last || ![...last.things.values()].some((t) => !now.at.has(t.home) && edited(t.id))) return;
    const things = thingsIn(this.view.everything(root));
    const lay = (were: FramesNow): FramesNow => layFrames(framesAt(root), things, were);
    // (Those in sight are saved as they are seen.)
    const hidden = (ids: ReadonlySet<string>): Set<string> => new Set([...ids].filter((id) => !now.at.has(id)));
    let all = lay(last);
    for (let n = 0, grew = hidden(this.grew(all, edited)); n < 20 && grew.size > 0; n++, grew = hidden(all.changed)) {
      saveAll(root, all, grew);
      all = lay(all);
    }
    this.last = all;
  }

  /** Another file, or none. */
  reset(): void {
    this.now = null;
    this.last = null;
    this.boxes = [];
    this.before = null;
    this.past = [];
    this.things = [];
    this.away = new Set();
  }

  // ------------------------------------------------------------ what is where

  is(id: string): boolean { return !!this.now?.at.has(id) && !this.away.has(id); }

  /** Is [id] a frame of the file, in sight or not? */
  has(id: string): boolean { const t = this.root && findTopic(this.root, id); return !!t && isFreeFrame(t); }

  /** Is frame [id] folded? */
  folded(id: string): boolean { const t = this.root && findTopic(this.root, id); return !!t && isFreeFrame(t) && foldedOf(t) !== null; }

  /** The colour frame [id] was given, or null. */
  tint(id: string): number | null { const t = this.root && findTopic(this.root, id); return t && isFreeFrame(t) ? tintOf(t) : null; }

  /** Where frame [id] is drawn (a folded one: its bar), or null when it is not. */
  area(id: string): Area | null {
    const a = this.away.has(id) ? undefined : this.now?.drawn.get(id);
    return !a ? null : this.now!.holds.has(id) ? barOf(a) : a;
  }

  /** Where every free frame is drawn. */
  areas(): Area[] { return this.ids().map((id) => this.area(id)!); }

  /** The frames that are wholly inside [r] (a selection box). */
  within(r: Area): string[] { return this.ids().filter((id) => encloses(r, this.area(id)!)); }

  /** Everything that is selected with Ctrl+A besides the boxes. */
  ids(): string[] { return this.now ? [...this.now.drawn.keys()].filter((id) => !this.away.has(id)) : []; }

  /** The first thing right in frame [id], from the top left; null when it is empty or folded. */
  firstIn(id: string): string | null {
    const mine = [...(this.now?.things.values() ?? [])].filter((t) => t.home === id && !this.away.has(t.id)).sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);
    return mine[0]?.id ?? null;
  }

  /** The frame each thing on the space of the file is in, in sight or not (the outline). */
  homes(): ReadonlyMap<string, string> {
    const root = this.root;
    return !root || !this.any(root) ? new Map() : new Map([...this.whole(root).things.values()].map((t) => [t.id, t.home]));
  }

  /** Is everything that stands on the space of [root] in sight? */
  private allSeen(root: RawTopic): boolean {
    const seen = new Set(this.things.map((t) => t.id));
    return !!this.now && detachedOf(root).every((t) => (isFreeFrame(t) ? this.now!.at.has(t.id) : seen.has(t.id)));
  }

  /** What is in which frame, with what is out of sight now (Hide Done, a filter, one branch looked at) too. */
  private whole(root: RawTopic): FramesNow {
    return this.now && this.allSeen(root) ? this.now : layFrames(framesAt(root), thingsIn(this.view.everything(root)), this.last ?? this.now);
  }

  /** [ids] with the free frames before the others: the last one is what the buttons and keys are for, and a frame has a menu of its own. */
  behind(ids: string[]): string[] {
    const first = ids.filter((id) => this.is(id));
    return first.length === 0 || first.every((id, i) => ids[i] === id) ? ids : [...first, ...ids.filter((id) => !this.is(id))];
  }

  /** The free frames among [ids]. */
  private framesOf(root: RawTopic, ids: readonly string[]): string[] {
    const free = new Set(detachedOf(root).filter(isFreeFrame).map((t) => t.id));
    return free.size === 0 ? [] : ids.filter((id) => free.has(id));
  }

  /** [ids] with everything in the frames among them, for a copy, a cut or a duplicate; [ids] itself when there is no frame. */
  withContents(ids: string[]): string[] {
    const root = this.root, frames = root ? this.framesOf(root, ids) : [];
    if (!root || frames.length === 0) return ids;
    return [...new Set([...ids, ...this.view.leaveOut([...contentsOf(this.whole(root), frames)])])];
  }

  // ------------------------------------------------------------ made and pulled

  /** Which of [ids] a new frame can go round: what stands on the space by itself, and is in sight. */
  framable(ids: readonly string[]): string[] {
    const root = this.root;
    if (!root) return [];
    const tops = new Set(detachedOf(root).map((t) => t.id)), seen = new Set([...this.things.map((t) => t.id), ...this.ids()]);
    // (No frame yet: the things are not kept, the boxes say what is in sight.)
    if (seen.size === 0) for (const b of this.view.boxes()) seen.add(b.id);
    return ids.filter((id) => tops.has(id) && seen.has(id));
  }

  /** The frame that has exactly [ids] right in it, in sight or not, or null. */
  roundOf(ids: readonly string[]): string | null {
    const now = this.root && this.whole(this.root), want = new Set(ids);
    if (!now) return null;
    return [...now.at.keys()].find((id) => {
      const mine = [...now.things.values()].filter((t) => t.home === id);
      return mine.length === want.size && mine.length > 0 && mine.every((t) => want.has(t.id));
    }) ?? null;
  }

  /**
   * [ids] for a new frame round them: one that is in a smaller frame than that would stay in it alone, so that frame goes in
   * instead of it. (The new one is in a frame that is larger.)
   */
  gathered(ids: readonly string[]): string[] {
    const now = this.now, size = (a: Area): number => a.w * a.h;
    let out = [...ids];
    // (Each time round one goes a frame further out.)
    for (let n = 0; now && n <= now.at.size; n++) {
      const at = this.round(out), next = [...new Set(out.map((id) => { const home = now.things.get(id)?.home; return home !== undefined && at && size(now.at.get(home)!) < size(at) ? home : id; }))];
      if (next.length === out.length && next.every((id, i) => id === out[i])) break;
      out = next;
    }
    return out;
  }

  private round(ids: readonly string[]): Area | null {
    // (No frame yet: the things are not kept.)
    const things = new Map((this.things.length > 0 ? this.things : thingsIn(this.view.drawn())).map((t) => [t.id, t.at]));
    // (A folded frame by its full size: opened again it is still in the new one.)
    return frameRound(ids.flatMap((x) => (this.away.has(x) ? undefined : this.now?.drawn.get(x)) ?? things.get(x) ?? []));
  }

  /** Puts a new frame [id] round [ids] into the file (inside an edit). */
  add(root: RawTopic, id: string, ids: readonly string[]): void {
    const at = this.round(ids);
    if (at) addFrame(root, id, at);
  }

  /** Corner [c] of frame [id] pulled to [p]: the rectangle it would have, grown round what would be in it. */
  pulled(id: string, c: Corner, p: Pt): Area {
    const at = pulledCorner(this.area(id)!, c, p);
    const frames = [...this.now!.at].map(([x, a]) => ({ id: x, at: x === id ? at : a, holds: this.now!.holds.get(x) }));
    return layFrames(frames, this.things, this.now).drawn.get(id) ?? at;
  }

  /** Frame [id] is [at] from now on, as one undo step. */
  put(id: string, at: Area): void {
    this.view.host.change(() => {
      const t = this.root && findTopic(this.root, id);
      if (!t) return null;
      saveArea(t, at);
      return id;
    }, false, true);
  }

  // ------------------------------------------------------------ folded, fitted, coloured

  /** Everything on the space laid out in the frames, however much of it is in sight. */
  private full(root: RawTopic): FramesNow {
    return layFrames(framesAt(root), thingsIn(this.view.everything(root)), this.now);
  }

  /** Folds frame [id] or opens it, as one undo step. What is in it stays where it is. */
  fold(id: string, on: boolean): void {
    this.view.host.fold(() => {
      const root = this.root, t = root && findTopic(root, id);
      if (!root || !t || !isFreeFrame(t) || (foldedOf(t) !== null) === on) return null;
      if (!on) { setFolded(t, null); return id; }
      const now = this.full(root), inside = contentsOf(now, [id]), seen = this.seen();
      for (const x of detachedOf(root)) {
        if (!inside.has(x.id)) continue;
        // Written as it is seen, so that it is in the saved frame: the frames in it as they are drawn, the rest where they stand.
        if (isFreeFrame(x)) { if (!now.holds.has(x.id)) saveArea(x, now.drawn.get(x.id)!); continue; }
        const p = seen(x), had = positionOf(x);
        if (p && (!had || Math.abs(had.x - p.x) > 0.5 || Math.abs(had.y - p.y) > 0.5)) {
          this.view.unpin(x.id);
          x.position = { x: hundredth(p.x), y: hundredth(p.y) };
        }
      }
      saveArea(t, now.drawn.get(id)!);
      setFolded(t, [...inside]);
      return id;
    }, true);
  }

  /** Opens the folded frames [ids] (something in them is to be shown), as one undo step. */
  open(ids: readonly string[]): void {
    if (ids.length === 0) return;
    this.view.host.fold(() => {
      const root = this.root;
      for (const id of ids) { const t = root && findTopic(root, id); if (t && isFreeFrame(t)) setFolded(t, null); }
      return ids[0];
    }, true);
  }

  /** Is there anything in frame [id] for it to fit? (Not of a folded one.) */
  canFit(id: string): boolean {
    const root = this.root, t = root && findTopic(root, id), at = root && this.now && !this.now.holds.has(id) ? this.fitted(root, id) : null;
    return !!at && !!t && !sameArea(at, savedArea(t));
  }

  /** The rectangle just round what is in frame [id]; null when it is empty. A folded frame in it counts by its full size. */
  private fitted(root: RawTopic, id: string): Area | null {
    const now = this.full(root);
    return frameRound([...now.things.values()].filter((x) => x.home === id).map((x) => (now.holds.has(x.id) ? x.own : x.at)));
  }

  /** Frame [id] just round what is in it, larger or smaller, as one undo step. */
  fit(id: string): void {
    this.view.host.change(() => {
      const root = this.root, t = root && findTopic(root, id);
      if (!root || !t || !isFreeFrame(t) || foldedOf(t) !== null) return null;
      const at = this.fitted(root, id);
      if (!at || sameArea(at, savedArea(t))) return null;
      saveArea(t, at);
      return id;
    }, false, true);
  }

  /** Gives frames [ids] colour [n] (null: grey), as one undo step. */
  colour(ids: readonly string[], n: number | null): void {
    this.view.host.change(() => {
      const root = this.root;
      let done: string | null = null;
      for (const id of ids) {
        const t = root && findTopic(root, id);
        if (!t || !isFreeFrame(t) || tintOf(t) === n) continue;
        setTint(t, n);
        done = id;
      }
      return done;
    }, false, true);
  }

  /** An empty frame [id] with its corner at [p] (inside an edit). */
  addAt(root: RawTopic, id: string, p: Pt): void {
    const title = isPage(root) ? this.view.boxes().find((b) => b.page) : undefined;
    addFrame(root, id, { x: title ? Math.max(0, p.x) : p.x, y: title ? Math.max(title.y + title.h, p.y) : p.y, w: FREE.w, h: FREE.h });
  }

  // ------------------------------------------------------------ carried

  /** Lifted together are [ids]; with a frame among them: all that stands on the space by itself of them, and everything in the frames. Null without one. */
  carried(ids: readonly string[]): string[] | null {
    const root = this.root, frames = root ? this.framesOf(root, ids) : [];
    if (!root || frames.length === 0) return null;
    const tops = new Set(detachedOf(root).map((t) => t.id));
    return [...new Set([...ids.filter((id) => tops.has(id)), ...contentsOf(this.whole(root), frames)])];
  }

  /** How far frames [ids] can really go of [dx], [dy]: on a page not left of it nor over its title (a tree in one would be drawn away from it). */
  stopped(ids: readonly string[], dx: number, dy: number): Pt {
    const root = this.root, title = root && isPage(root) ? this.view.boxes().find((b) => b.page) : undefined;
    const areas = title ? ids.flatMap((id) => this.area(id) ?? []) : [];
    if (!title || areas.length === 0) return { x: Math.round(dx), y: Math.round(dy) };
    const x = Math.min(...areas.map((a) => a.x)), y = Math.min(...areas.map((a) => a.y)) - title.y - title.h;
    return { x: Math.round(Math.max(dx, Math.min(0, -x))), y: Math.round(Math.max(dy, Math.min(0, -y))) };
  }

  /** Where a floating Node or a frame (with its size) is seen now, as a stored position says it (a board may be shifted on screen, a page may draw a tree lower); null for what is not drawn. */
  seen(): (t: RawTopic) => Pt | Area | null {
    const boxes = new Map(this.view.boxes().map((b) => [b.id, b]));
    return (t) => { const b = boxes.get(t.id); return !b ? (this.away.has(t.id) ? null : this.now?.drawn.get(t.id) ?? null) : b.anchor ? centreFor(b, b) : { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };
  }

  /** The frames that none of [ids] is in, for a copy of [ids]: it is to be in no other frame than they are. */
  others(ids: readonly string[]): string[] {
    const now = this.now, homes = new Set<string>();
    if (!now) return [];
    for (const id of ids) for (let at = now.things.get(id)?.home; at !== undefined; at = now.things.get(at)?.home) homes.add(at);
    return [...now.at.keys()].filter((id) => !homes.has(id));
  }

  /** Moves [ids] (from [carried]) by [by], from where each is seen (inside an edit). */
  move(root: RawTopic, ids: readonly string[], by: Pt): void {
    const seen = this.seen();
    detachedOf(root).forEach((t, i) => {
      if (!ids.includes(t.id)) return;
      if (isFreeFrame(t)) { saveArea(t, shifted(this.now?.drawn.get(t.id) ?? savedArea(t, i), by.x, by.y)); return; }
      const p = seen(t) ?? positionOf(t);
      if (!p) return;
      const side = homeSide(root, t);
      t.position = { x: tenth(p.x + by.x), y: tenth(p.y + by.y) };
      // (Carried past the central Node a tree would turn round: in a frame it keeps its shape.)
      if (attached(t).length > 0 && homeSide(root, t) !== side) t.growSide = side < 0 ? 'left' : 'right';
    });
  }

  /**
   * [ids] are carried by [dx], [dy]: what to light up. Things the frames among them would take in if they were let go here, and the
   * frames that would take in what is carried. [reach]: how far a Node lifted out of a tree goes.
   */
  lit(ids: readonly string[], dx: number, dy: number, reach: ReadonlyMap<string, Area>): Area[] {
    const now = this.now;
    if (!now || now.at.size === 0) return [];
    const going = new Set(ids), by = (id: string, a: Area): Area => (going.has(id) ? shifted(a, dx, dy) : a);
    const things = [...this.things.map((t) => ({ id: t.id, own: by(t.id, t.own), at: by(t.id, t.at) }))];
    const known = new Set(things.map((t) => t.id));
    for (const id of ids) { const a = known.has(id) || now.at.has(id) ? undefined : reach.get(id); if (a) things.push({ id, own: by(id, a), at: by(id, a) }); }
    const then = layFrames([...now.at.keys()].map((id) => ({ id, at: by(id, now.drawn.get(id)!), holds: now.holds.get(id) })), things, now);
    const out = new Map<string, Area>();
    for (const t of then.things.values()) {
      if (going.has(t.home) && !going.has(t.id)) out.set(t.id, t.at);
      if (!going.has(t.home) && going.has(t.id)) out.set(t.home, now.drawn.get(t.home)!);
    }
    return [...out.values()];
  }
}
