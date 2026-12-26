// What one device has of a space that is edited together (docs/design/edit-together.md §4 and §5, ET1): the map as the
// room has it, the own changes that have no number yet on top of it, and an undo that takes back only what was done here.
//
// An own change is in sight at once. When somebody else's comes first, it is done first and the own ones again after it,
// as the room will. A pure calculation: ET4 sends what edit(), undo() and redo() give, and hands in what arrives.

import type { RawSheet, RawTopic } from '../xmind';
import { type Frozen, Hints, share } from '../store/snapshot';
import { type Change, type Json, type Numbered, type Op, LISTS, alike, fieldsOf, isObject, kidsOf, partOf } from './change';
import { WORDS, diff } from './diff';
import { type Mark, ORDER, Room } from './room';

/** The map before and after something done here, by the own change with the count [c], and the number that has. [made]: the Nodes that change put there. */
interface Step { c: number; n: number; made: ReadonlySet<string>; before: RawSheet; after: RawSheet }
/** What an undo or redo did. [change]: to be sent; null when nothing of it could be done. [left]: how many things were left alone, for somebody else changed them since. */
export interface Taken { change: Change | null; left: number }

export class Mine {
  /** The map with the own changes. */
  private room: Room;
  private readonly hints = new Hints();
  private seenAs: Frozen<RawSheet>;
  private waiting: Change[] = [];
  private undos: Step[] = [];
  private redos: Step[] = [];

  /** [agreed]: the room's map at a number; [me]: this device's name there, which no other has; [count]: how many changes the room was sent under that name, all of them, also those after that number. */
  constructor(private readonly agreed: Room, readonly me: string, private count = 0) {
    this.room = agreed.copy();
    this.seenAs = share(null, this.room.sheet, this.hints);
  }

  /** The map as it is to be shown: a snapshot, the same object as before where nothing changed. */
  get sheet(): RawSheet { return this.seenAs as unknown as RawSheet; }
  /** The last number that arrived. */
  get n(): number { return this.agreed.n; }
  /** Own changes without a number, the first one first: after the line was cut they are sent again. */
  get unsent(): readonly Change[] { return this.waiting; }
  get canUndo(): boolean { return this.undos.length > 0; }
  get canRedo(): boolean { return this.redos.length > 0; }

  /** The person changed the map into [after]: the change to send; null when nothing changed. One undo step. */
  edit(after: RawSheet): Change | null {
    const before = this.sheet, ops = diff(before, share(this.seenAs, after, this.hints) as unknown as RawSheet), c = this.did(ops);
    if (!c) return null;
    this.undos.push({ c: c.c, n: this.room.n, made: madeBy(c), before, after: this.sheet });
    if (this.undos.length > STEPS) this.undos.shift();
    this.redos = [];
    return c;
  }

  /** The room's change [c] arrived. 'gap': one before it is missing, and nothing was done; 'had': it was here already. */
  hear(c: Numbered): 'done' | 'had' | 'gap' {
    if (c.n <= this.agreed.n) return 'had';
    if (c.n > this.agreed.n + 1) return 'gap';
    const own = c.by === this.me ? this.waiting.findIndex((w) => w.c === c.c) : -1, was = own > 0 ? this.agreed.copy() : null;
    this.agreed.do(c);
    const refused = new Set(this.waiting.splice(0, own + 1).slice(0, Math.max(own, 0)).map((w) => w.c));
    if (own === 0) return 'done'; // (it is in sight since it was made)
    // The room takes the changes of one device in their order: those before this one it did not take, and they are nowhere any more. What came after them is worked out again without them.
    if (refused.size > 0) for (const steps of [this.undos, this.redos]) steps.splice(0, steps.length, ...steps.filter((s) => !refused.has(s.c)));
    if (this.waiting.length === 0 && !was) this.room.do(c);
    else {
      this.room = was ?? this.agreed.copy();
      // What a step is taken back to is what was there before it in the room's order: with [c] in it.
      this.look();
      for (const w of was ? [c, ...this.waiting] : this.waiting) {
        let before = this.sheet;
        const without = this.room.asleep(w) ? this.room.copy() : null;
        this.on(w);
        // (It brought back what somebody else deleted: that is no part of the step. Without it, an undo would delete all of that.)
        if (without && this.room.woke.length > 0) {
          without.wake(this.room.woke, { ...w, n: this.room.n });
          this.seenAs = share(this.seenAs, without.sheet, this.hints);
          before = this.sheet;
        }
        this.look();
        for (const s of [...this.undos, ...this.redos]) if (s.c === w.c) Object.assign(s, { n: this.room.n, before, after: this.sheet });
      }
    }
    this.look();
    return 'done';
  }

  undo(): Taken { return this.back(this.undos, this.redos); }
  redo(): Taken { return this.back(this.redos, this.undos); }

  /** Does [ops] here, as a change of its own. */
  private did(ops: readonly Op[]): Change | null {
    if (ops.length === 0) return null;
    const c: Change = { by: this.me, c: ++this.count, seen: this.agreed.n, ops };
    this.waiting.push(c);
    this.on(c);
    this.look();
    return c;
  }
  /** Does the own change [c] on top of what is in sight, with the number it has when nobody comes first. */
  private on(c: Change): void { this.room.do({ ...c, n: this.room.n + 1 }); }
  private look(): void { this.seenAs = share(this.seenAs, this.room.sheet, this.hints); }

  /** Takes back the last step of [from], as far as it is still as that step left it. */
  private back(from: Step[], to: Step[]): Taken {
    const step = from.pop();
    if (!step) return { change: null, left: 0 };
    const before = this.sheet, { ops, left } = this.mine(this.asNow(diff(step.after, step.before), step.n), step);
    const change = this.did(ops);
    if (change) to.push({ c: change.c, n: this.room.n, made: madeBy(change), before, after: this.sheet });
    return { change, left };
  }

  /** [ops], which take back a step with number [n]: a Boundary that goes back to where it was has the name that somebody gave it since. */
  private asNow(ops: readonly Op[], n: number): Op[] {
    return ops.map((op) => {
      if (op.k === 'put') return { ...op, f: this.room.fresh(op.f, this.me, n) };
      return op.k === 'set' && op.at.length === 2 && ['boundaries', 'summaries'].includes(op.at[0]) && isObject(op.v) ? { ...op, v: this.room.newest(op.at[0], op.v, this.me, n) } : op;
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
    // The fields of [f], without the Boundaries that are on another Node than [t] now.
    const here = (f: Json, t: RawTopic): Json => {
      const out = fieldsOf(f);
      if (isObject(out.formaView)) delete out.title; // (worked out from its branch: nobody changed the box)
      for (const of of ['boundaries', 'summaries']) if (Array.isArray(out[of])) { out[of] = (out[of] as Json[]).filter((e) => typeof e.id !== 'string' || !room.elsewhere(e.id, t)); if ((out[of] as Json[]).length === 0) delete out[of]; }
      return out;
    };
    const ok = (op: Op): boolean => {
      switch (op.k) {
        // (Where it is on the space is of no use when it does not go back there.)
        case 'set': return !(op.at[0] === 'position' && stuck.has(op.id)) && asLeft(op.id, op.at);
        case 'order': return (op.id === '' || room.has(op.id)) && !others(room.last(op.id, [op.at[0], ORDER]));
        case 'put': return !room.has(op.id) && room.has(op.p);
        case 'move': {
          const now = room.placeOf(op.id), then = was.get(op.id);
          return now !== undefined && now.p === then?.p && now.l === then.l && !others(room.lastPlace(op.id))
            // (One that floats is where its position says.)
            && !(now.l === 'detached' && others(room.last(op.id, ['position']))) && room.has(op.p) && !room.within(op.p, op.id);
        }
        // (Not with anything in it that the step did not make, or that somebody else changed or put there. As it is now: a Boundary may have gone from it here with the Node taken out of it.)
        case 'del': return room.has(op.id) && room.under(op.id).every((t) => {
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
    const kept = could.filter((op) => op.k !== 'set' || op.v === undefined || alike(partIn(room, op), op.v)); // (no line to a Node that could not come back)
    const words = ops.some((o) => o.k === 'set' && WORDS.includes(o.at[0]));
    const left = ops.length - kept.length - along, nodes = ops.some((o) => o.k === 'put' || o.k === 'del');
    return left > 0 && words && nodes ? { ops: [], left } : { ops: kept, left };
  }
}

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
