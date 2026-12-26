// What one device has of a space that is edited together (docs/design/edit-together.md §4 and §5, ET1): the map as the
// room has it, the own changes that have no number yet on top of it, and an undo that takes back only what was done here.
//
// An own change is in sight at once. When somebody else's comes first, it is done first and the own ones again after it,
// as the room will. A pure calculation: ET4 sends what edit(), undo() and redo() give, and hands in what arrives.

import type { RawSheet, RawTopic } from '../xmind';
import { linesOf } from '../connectors';
import { isNoteBox } from '../note/model';
import { type Frozen, Hints, share } from '../store/snapshot';
import { type Change, type Json, type Numbered, type Op, DEEPEST, LISTS, ROUNDS, alike, fieldsOf, isObject, isRound, kidsOf, partOf, tall } from './change';
import { WORDS, diff } from './diff';
import { type Mark, ORDER, Room } from './room';

/** The map before and after something done here, by the own change with the count [c], and the number that has. [made]: the Nodes that change put there. */
interface Step { c: number; n: number; made: ReadonlySet<string>; before: RawSheet; after: RawSheet }
/** What an undo or redo did. [change]: what it was; null when nothing of it could be done. [left]: how many things were left alone, for somebody else changed them since. */
export interface Taken { change: Change | null; left: number }

export class Mine {
  /** The map with the own changes. */
  private room: Room;
  private readonly hints = new Hints();
  private seenAs: Frozen<RawSheet>;
  private waiting: Change[] = [];
  private readonly undos: Step[] = [];
  private readonly redos: Step[] = [];
  /** The steps taken back (or done again) by own changes that have no number yet: when the room refuses such a change, its step is there again. */
  private readonly taken = new Map<number, { step: Step; from: Step[] }>();

  /** How many own changes there were, and the last one that got a number. */
  private count = 0;
  private last = 0;

  /** [agreed]: the room's map at a number; [me]: this device's name there, which no other has, nor had: a new one each time the space is opened. */
  constructor(private readonly agreed: Room, readonly me: string) {
    this.room = agreed.copy();
    this.seenAs = share(null, this.room.sheet, this.hints);
  }

  /** The map as it is to be shown: a snapshot, the same object as before where nothing changed. */
  get sheet(): RawSheet { return this.seenAs as unknown as RawSheet; }
  /** The last number that arrived. */
  get n(): number { return this.agreed.n; }
  /** Own changes without a number, the first one first. */
  get unsent(): readonly Change[] { return this.waiting; }
  /**
   * Those of them that can be sent now; after the line was cut they are sent again. An undo of something that has no number yet waits for that, and all after it:
   * it brings back what was there before, and only then is that known (somebody else may have changed it just before).
   */
  get ready(): readonly Change[] { const i = this.waiting.findIndex((w) => this.early(w)); return i < 0 ? this.waiting : this.waiting.slice(0, i); }
  private early(w: Change): boolean { const t = this.taken.get(w.c); return t !== undefined && this.waiting.some((x) => x.c === t.step.c); }
  get canUndo(): boolean { return this.undos.some(says); }
  get canRedo(): boolean { return this.redos.some(says); }

  /** The person changed the map into [after]: the change it is (to be sent: ready); null when nothing changed. One undo step.
   * Also null, and nothing is done, when it hangs Nodes under each other deeper than a room takes (DEEPEST): not the half of it. */
  edit(after: RawSheet): Change | null {
    if (tall(after.rootTopic) > DEEPEST && tall(after.rootTopic) > tall(this.sheet.rootTopic)) return null;
    const before = this.sheet, ops = diff(before, share(this.seenAs, after, this.hints) as unknown as RawSheet), c = this.did(ops);
    if (!c) return null;
    this.undos.push({ c: c.c, n: this.room.n, made: madeBy(c), before, after: this.sheet });
    if (this.undos.length > STEPS) this.undos.shift();
    this.redos.length = 0;
    return c;
  }

  /**
   * The room's changes [cs] arrived, in the order of their numbers. 'gap': one is missing, and nothing was done from there on; 'had': all were here already.
   * What came while the line was cut is to be handed in at once: the own changes that wait are then done again once, not after each.
   */
  hear(...cs: readonly Numbered[]): 'done' | 'had' | 'gap' {
    let out: 'done' | 'had' | 'gap' = 'had', again = false;
    // (Not sent yet: they can still be made anew.)
    const kept = this.ready.length, held = new Set(this.waiting.slice(kept).map((w) => w.c));
    for (const c of cs) {
      if (c.n <= this.agreed.n) continue;
      if (c.n > this.agreed.n + 1) { out = 'gap'; break; }
      out = 'done';
      const own = c.by === this.me ? this.waiting.findIndex((w) => w.c === c.c) : -1;
      if (own !== 0) {
        // (Its own, and not the first that waits: a room that keeps to refuse() never says that. What waits is given up, so that the map is the room's again.)
        if (c.by === this.me) this.last = c.c;
        if (own > 0) { this.drop(this.waiting[0].c); again = true; }
        this.agreed.do(c);
        if (this.waiting.length === 0 && !again) this.room.do(c); else again = true;
        continue;
      }
      this.waiting.shift();
      this.taken.delete(c.c);
      this.last = c.c;
      if (again) this.anew(this.agreed, c); else this.agreed.do(c); // (it is in sight since it was made)
    }
    if (again) {
      this.room = this.agreed.copy();
      this.waiting.forEach((w, i) => {
        const t = held.has(w.c) ? this.taken.get(w.c) : undefined;
        if (t) { this.look(); this.waiting[i] = { ...w, seen: this.agreed.n, ops: this.reverse(t.step).ops }; }
        this.anew(this.room, this.waiting[i]);
      });
    }
    this.look();
    return out;
  }

  /** Does the own change [w] in [room], now that something else came before it: what its step is taken back to is what was there before it in the room's order. */
  private anew(room: Room, w: Change): void {
    this.look(room);
    let before = this.sheet;
    const without = room.asleep(w) ? room.copy() : null;
    room.do({ ...w, n: room.n + 1 });
    // (It brought back what somebody else deleted: that is no part of the step. Without it, an undo would delete all of that.)
    if (without && room.woke.length > 0) {
      without.wake(room.woke, { ...w, n: room.n });
      this.look(without);
      before = this.sheet;
    }
    this.look(room);
    for (const s of [...this.undos, ...this.redos, ...[...this.taken.values()].map((t) => t.step)]) if (s.c === w.c) Object.assign(s, { n: room.n, made: madeBy(w), before, after: this.sheet });
  }

  /**
   * The room did not take the own change with the count [c]. It takes the changes of one device in their order and leaves none out, for a later one may
   * need it, or hold its words (an undo): it refuses all until one comes that knows (Change.prev). So all from [c] on are gone from the map here, with their steps.
   */
  refuse(c: number): void {
    if (!this.waiting.some((w) => w.c === c)) return;
    this.drop(c);
    this.room = this.agreed.copy();
    for (const w of this.waiting) this.room.do({ ...w, n: this.room.n + 1 });
    this.look();
  }
  private drop(from: number): void {
    // From the last one back, each as it was done.
    while (this.waiting.length > 0 && this.waiting[this.waiting.length - 1].c >= from) {
      const { c } = this.waiting.pop()!, t = this.taken.get(c);
      for (const steps of [this.undos, this.redos]) if (steps[steps.length - 1]?.c === c) steps.pop();
      if (t) t.from.push(t.step);
      this.taken.delete(c);
    }
  }

  undo(): Taken { return this.back(this.undos, this.redos); }
  redo(): Taken { return this.back(this.redos, this.undos); }

  /** Does [ops] here, as a change of its own. */
  private did(ops: readonly Op[]): Change | null {
    if (ops.length === 0) return null;
    const prev = this.waiting[this.waiting.length - 1]?.c ?? this.last, c: Change = { by: this.me, c: ++this.count, ...(prev > 0 ? { prev } : {}), seen: this.agreed.n, ops };
    this.waiting.push(c);
    this.on(c);
    this.look();
    return c;
  }
  /** Does the own change [c] on top of what is in sight, with the number it has when nobody comes first. */
  private on(c: Change): void { this.room.do({ ...c, n: this.room.n + 1 }); }
  private look(room = this.room): void { this.seenAs = share(this.seenAs, room.sheet, this.hints); }

  /** Takes back the last step of [from], as far as it is still as that step left it. */
  private back(from: Step[], to: Step[]): Taken {
    let step = from.pop();
    while (step && !says(step)) step = from.pop();
    if (!step) return { change: null, left: 0 };
    const before = this.sheet, { ops, left } = this.reverse(step);
    const change = this.did(ops);
    if (change) {
      to.push({ c: change.c, n: this.room.n, made: madeBy(change), before, after: this.sheet });
      this.taken.set(change.c, { step, from });
    }
    return { change, left };
  }

  private reverse(step: Step): { ops: Op[]; left: number } { return this.mine(this.asNow(diff(step.after, step.before), step.n), step); }

  /** [ops], which take back a step with number [n]: a Boundary that goes back to where it was has the name that somebody gave it since. */
  private asNow(ops: readonly Op[], n: number): Op[] {
    return ops.map((op) => {
      if (op.k === 'put') return { ...op, f: this.room.fresh(op.f, this.me, n) };
      return op.k === 'set' && op.at.length === 2 && isRound(op.at[0]) && isObject(op.v) ? { ...op, v: this.room.newest(op.at[0], op.v, this.me, n) } : op;
    });
  }

  /**
   * Of [ops], which take a step back that left the map as [after]: those about things that are still as it left them and that
   * nobody else touched since. A step that made Nodes of words, or words of Nodes, is taken back whole or not at all:
   * half of it would show the same words twice, or nowhere.
   */
  private mine(ops: readonly Op[], { n, made, before, after }: Step): { ops: Op[]; left: number } {
    // Tried one after the other on a copy, for one may need the one before it (a Node out of the one that goes).
    const room = this.room.copy(), was = placesIn(after);
    const others = (m: Mark | undefined): boolean => m !== undefined && m.by !== this.me && m.n > n;
    const asLeft = (id: string, at: readonly string[]): boolean => {
      const now = id === '' ? room.sheet : room.topic(id), then = id === '' ? after : was.get(id)?.t;
      return now !== undefined && then !== undefined && alike(partOf(now, at), partOf(then, at)) && !others(room.last(id, at));
    };
    // Did somebody else draw a line to the Boundary or summary [id], or change it?
    const lined = (id: string): boolean => linesOf(room.sheet).some((l) => (l.end1Id === id || l.end2Id === id) && others(room.last('', ['relationships', String(l.id)])));
    // The fields of [f], without the Boundaries that are on another Node than [t] now.
    const here = (f: Json, t: RawTopic): Json => {
      const out = fieldsOf(f);
      if (isObject(out.formaView)) delete out.title; // (worked out from its branch: nobody changed the box)
      for (const of of ROUNDS) if (Array.isArray(out[of])) { out[of] = (out[of] as Json[]).filter((e) => typeof e.id !== 'string' || !room.elsewhere(e.id, t)); if ((out[of] as Json[]).length === 0) delete out[of]; }
      return out;
    };
    const texts = new Map<string, boolean>();
    let old: typeof was | undefined;
    const isBox = (id: string): boolean => [was, old ??= placesIn(before)].some((m) => { const x = m.get(id); return x !== undefined && isNoteBox(x.t, x.l === 'detached' && x.p === after.rootTopic.id); });
    const ok = (op: Op): boolean => {
      switch (op.k) {
        // (Where it is on the space is of no use when it does not go back there.)
        case 'set': {
          if (!WORDS.includes(op.at[0]) || !isBox(op.id)) return !(op.at[0] === 'position' && stuck.has(op.id)) && asLeft(op.id, op.at) && !(op.v === undefined && op.at.length === 2 && isRound(op.at[0]) && lined(op.at[1]));
          // (The title and the text of a note box are one text: both, or none.)
          const all = texts.get(op.id) ?? ops.every((o) => o.k !== 'set' || o.id !== op.id || !WORDS.includes(o.at[0]) || asLeft(o.id, o.at));
          texts.set(op.id, all);
          return all;
        }
        case 'order': return (op.id === '' || room.has(op.id)) && !others(room.last(op.id, [op.at[0], ORDER]));
        case 'put': return !room.has(op.id) && room.has(op.p);
        case 'move': {
          const now = room.placeOf(op.id), then = was.get(op.id);
          return now !== undefined && now.p === then?.p && now.l === then.l && !others(room.lastPlace(op.id))
            // (One that floats is where its position says.)
            && !(now.l === 'detached' && others(room.last(op.id, ['position']))) && room.has(op.p) && !room.within(op.p, op.id);
        }
        // (Not with anything in it that the step did not make, or that somebody else changed or put there. As it is now: a Boundary may have gone from it here with the Node taken out of it.)
        case 'del': return room.has(op.id) && !room.goWith(op.id).some((e) => others(room.last(e.id, e.at)) || lined(e.at[1])) && room.under(op.id).every((t) => {
          const then = was.get(t.id)?.t;
          return then !== undefined && made.has(t.id) && alike(here(this.room.topic(t.id) ?? t, t), here(then, t)) && !room.newer(t.id, this.me, n);
        });
      }
    };
    const partIn = (r: Room, op: Op & { k: 'set' }): unknown => { const t = op.id === '' ? r.sheet : r.topic(op.id); return t && partOf(t, op.at); };
    const me: Numbered = { by: this.me, c: 0, seen: room.n, n: room.n + 1, ops: [] };
    // (Something that is there again, or in its Boundary, since a Node before it in [ops] is: done, with nothing to say.)
    const done = (op: Op): boolean => op.k === 'set' && op.v !== undefined && partIn(room, op) !== undefined && partIn(this.room, op) === undefined;
    let along = 0;
    const stuck = new Set<string>();
    const could = ops.filter((op) => { if (done(op)) { along++; return false; } const now = ok(op); if (now) room.one(op, me); else if (op.k === 'move') stuck.add(op.id); return now; });
    room.end();
    const kept = could.filter((op) => op.k !== 'set' || op.v === undefined || (op.at.length === 2 && isRound(op.at[0]) ? partIn(room, op) !== undefined : alike(partIn(room, op), op.v))); // (a Boundary without a Node that is elsewhere now; no line to a Node that could not come back)
    const words = ops.some((o) => o.k === 'set' && WORDS.includes(o.at[0]));
    const left = ops.length - kept.length - along, nodes = ops.some((o) => o.k === 'put' || o.k === 'del');
    return left > 0 && words && nodes ? { ops: [], left } : { ops: kept, left };
  }
}

/** Did [s] change anything? (Not when somebody else's change, that came before it, left nothing of it.) */
const says = (s: Step): boolean => s.before !== s.after;
const madeBy = (c: Change): ReadonlySet<string> => new Set(c.ops.flatMap((o) => (o.k === 'put' ? [o.id] : [])));

/** Every Node of [sheet] and where it hangs. */
function placesIn(sheet: RawSheet): Map<string, { t: RawTopic; p: string | null; l: string }> {
  const out = new Map<string, { t: RawTopic; p: string | null; l: string }>();
  const walk = (t: RawTopic, p: string | null, l: string): void => { out.set(t.id, { t, p, l }); for (const k of LISTS) for (const c of kidsOf(t, k)) walk(c, t.id, k); };
  walk(sheet.rootTopic, null, '');
  return out;
}

/** How many steps can be taken back. */
const STEPS = 100;
