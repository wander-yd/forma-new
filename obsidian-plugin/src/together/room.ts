// A map as the changes make it (docs/design/edit-together.md §4 and §5, ET1). do() is the one rule all devices follow:
// from the same map, the same changes in the same order give the same map, whatever is in them. So nothing here may ask
// for the time, the person, or what this device has besides the room.
//
// Who changed the same part last wins. Two things need more than that, for no words may be lost without a trace:
// - A branch is not deleted when somebody changed something in it that the one who deleted it had not seen yet. What
//   is deleted is kept aside, so that it can come back when such a change arrives after it.
//   Lines to it, and its place in a Boundary or summary, go and come with it: nobody says that they went (diff.ts).
//   Its place in those goes too when it is put under another Node.
// - A Node is never put under itself: two people who each put one under the other's: the second does nothing.
// A pure calculation.

import type { RawSheet, RawTopic } from '../xmind';
import { bracketsOn, endsAlong, lineKey, linesOf, putAwayIn } from '../connectors';
import { type Change, type Json, type List, type Numbered, type Op, type Place, DEEPEST, LISTS, MEMBERS, NO_FIELD, ROUNDS, fieldsOf, isObject, isOp, isRound, alike, kidsOf, listed, nameOf, same, shapeOf, tall, withOne } from './change';

/** Who changed something last, with which number. */
export interface Mark { n: number; by: string }
/** The mark of where a Node is (it was made, moved, or came back). No field has this name. */
export const PLACE = '\u0000';
/** The mark of a line drawn to a Node, or changed (with the id of the line and the part): that is a change of the Node too. */
const LINED = '\u0001';
/** The mark of the order of a list ([field, this]). */
export const ORDER = '\u0002';
const keyOf = (at: readonly string[]): string => at.join('\u0000');

/**
 * A deleted Node: its fields and where it was. [as]: the Node that was deleted, which took it along. [rounds]: what that one
 * was in of its parent's Boundaries and summaries, as they were. [marks]: who had changed what of it.
 */
interface Gone extends Mark, Place { as: string; f: Json; marks: ReadonlyMap<string, Mark>; rounds?: Rounds }
type Rounds = { of: typeof ROUNDS[number]; e: Json }[];
interface Where { t: RawTopic; p: string | null; l: List }

export class Room {
  private readonly at = new Map<string, Where>();
  /** By Node ('': the sheet), then by part. Only of what was changed in the room. */
  private readonly marks = new Map<string, Map<string, Mark>>();
  /** Deleted Nodes, a parent before what was under it. */
  private readonly gone = new Map<string, Gone>();
  /** Lines that went with an end of theirs, by lineKey. */
  private readonly lost = new Map<string, Json>();
  /** Boundaries and summaries that went with the last of their Nodes, by "parent, list, id". What is said of one meanwhile is done to it here. */
  private readonly emptied = new Map<string, Json>();
  /** In the change being done: false when an end of a line may have gone; [back]: a deleted Node came back. */
  private swept = true;
  private back = false;
  /** Also in it: Nodes whose summaries may be about nothing now. */
  private readonly heads = new Set<string>();
  /** Also in it: Boundaries and summaries put on a Node, with that Node. */
  private readonly claims = new Map<string, string>();
  /** In the change being done: Nodes that would have gone too deep, and stayed where they were: what they are in is not deleted then. */
  private readonly stayed = new Set<string>();
  /** Which Nodes each Boundary and summary is on; null: to be looked up again. */
  private held: Map<string, RawTopic[]> | null = null;
  /** Deleted Nodes that the last change brought back to where they were. */
  woke: string[] = [];

  readonly sheet: RawSheet;

  /** The map [sheet] at number [n], its lists as listOf() has them. It is copied as far as it will be changed: what a field holds never is, so that is shared. */
  constructor(sheet: RawSheet, public n = 0) {
    const topic = (from: RawTopic, p: string | null, l: List): RawTopic => {
      const t = listed({ ...from }, from.id);
      if (this.at.has(t.id)) throw new Error('together: an id is there twice');
      this.at.set(t.id, { t, p, l });
      if (from.children) {
        const children: Record<string, unknown> = { ...from.children };
        for (const k of LISTS) if (Array.isArray(children[k])) children[k] = kidsOf(from, k).map((c) => topic(c, t.id, k));
        t.children = children;
      }
      return t;
    };
    this.sheet = listed({ ...sheet, rootTopic: topic(sheet.rootTopic, null, 'attached') }, '');
  }

  /** The same, on its own from now on. */
  copy(): Room {
    const out = new Room(this.sheet, this.n);
    for (const [id, m] of this.marks) out.marks.set(id, new Map(m));
    for (const [id, g] of this.gone) out.gone.set(id, g);
    for (const [id, l] of this.lost) out.lost.set(id, l);
    for (const [key, e] of this.emptied) out.emptied.set(key, e);
    return out;
  }

  has(id: string): boolean { return this.at.has(id); }
  topic(id: string): RawTopic | undefined { return this.at.get(id)?.t; }
  placeOf(id: string): { p: string | null; l: List } | undefined { return this.at.get(id); }
  /** Node [id] and all that is under it. */
  under(id: string): RawTopic[] {
    const out: RawTopic[] = [], walk = (t: RawTopic): void => { out.push(t); for (const l of LISTS) kidsOf(t, l).forEach(walk); };
    const t = this.topic(id);
    if (t) walk(t);
    return out;
  }
  /** How many Nodes there are from the central one to [id]. */
  private depth(id: string): number {
    let n = 0;
    for (let x: string | null | undefined = id; x !== null && x !== undefined; x = this.at.get(x)?.p) n++;
    return n;
  }
  /** Is [id] the Node [top] or under it? */
  within(id: string, top: string): boolean {
    for (let x: string | null | undefined = id; x !== null && x !== undefined; x = this.at.get(x)?.p) if (x === top) return true;
    return false;
  }

  /** Who changed part [at] of [id] last, or all of the field it is of, or a part of it; undefined: nobody in this room. */
  last(id: string, at: readonly string[]): Mark | undefined {
    const key = keyOf(at);
    let out: Mark | undefined;
    for (const [k, m] of this.marks.get(id) ?? []) if ((k === key || k.startsWith(`${key}\u0000`) || key.startsWith(`${k}\u0000`)) && (!out || m.n >= out.n)) out = m;
    return out;
  }
  lastPlace(id: string): Mark | undefined { return this.marks.get(id)?.get(PLACE); }
  /** Did somebody else than [by] change anything of Node [id], or draw a line to it, after number [seen]? */
  newer(id: string, by: string, seen: number): boolean {
    for (const [k, m] of this.marks.get(id) ?? []) {
      if (m.by === by || m.n <= seen) continue;
      // (Not what was said of a Boundary that is on another Node now.)
      const [key, part] = k.split('\u0000');
      if (isRound(key) && part !== undefined && this.elsewhere(part, this.topic(id))) continue;
      return true;
    }
    return false;
  }
  private mark(id: string, key: string, c: Mark): void {
    let m = this.marks.get(id);
    if (!m) this.marks.set(id, m = new Map());
    m.set(key, { n: c.n, by: c.by });
  }

  /** Does change [c], the next one. */
  do(c: Numbered): void {
    this.n = c.n;
    this.woke = [];
    for (const op of Array.isArray(c.ops) ? c.ops : []) if (isOp(op)) this.one(op, c); // (one that cannot be read is left out, by every device)
    this.end();
  }
  /** After the last part of a change: what lost its Nodes, or got them back, is put right. */
  end(): void {
    // A Boundary is on one Node: where this change put it when what it is round is there by now, or else where it was.
    for (const [id, h] of this.claims) {
      const t = this.topic(h), e = t && ROUNDS.flatMap((of) => (Array.isArray(t[of]) ? (t[of] as Json[]) : [])).find((x) => isObject(x) && x.id === id);
      if (!t || !e) continue;
      const other = this.holders(id).find((x) => x !== t);
      if (other) this.onlyOn(!Array.isArray(e[MEMBERS]) || kidsOf(t, 'attached').some((x) => (e[MEMBERS] as unknown[]).includes(x.id)) ? t : other, id);
    }
    this.claims.clear();
    this.stayed.clear();
    if (this.heads.size > 0) this.settle();
    if (!this.swept) this.sweep();
  }

  /** Does one part [op] of change [c]; end() comes after the last one. */
  one(op: Op, c: Numbered): void {
    switch (op.k) {
      case 'set': if (op.at[0] === 'title' && isObject((this.topic(op.id) ?? this.gone.get(op.id)?.f)?.formaView)) {
        // The name of a view box is worked out from its branch (board/branchview.ts settleViews): nobody changed the box.
        const t = this.topic(op.id);
        if (t && typeof op.v === 'string') t.title = op.v;
        return;
      }
      if (op.id === '' || this.has(op.id) || this.comeBack(op.id, c)) this.set(op.id, op.at, op.v, c, op.after); return;
      case 'order': {
        const t = (op.id === '' ? this.sheet : this.has(op.id) || this.comeBack(op.id, c) ? this.topic(op.id) : undefined) as Json | undefined, list = t?.[op.at[0]];
        if (!t || !Array.isArray(list)) return;
        // (Those it names change places among themselves; one it does not know stays where it is.)
        const by = new Map((list as unknown[]).map((x) => [nameOf(x), x])), next = [...new Set(op.ids)].filter((x) => by.has(x)), named = new Set<unknown>(next);
        let i = 0;
        t[op.at[0]] = (list as unknown[]).map((x) => (named.has(nameOf(x)) ? by.get(next[i++]) : x));
        this.mark(op.id, keyOf([op.at[0], ORDER]), c);
        return;
      }
      case 'put': {
        if (op.id === '' || this.has(op.id) || !this.fits(op, c) || this.has(op.id) || this.depth(op.p) >= DEEPEST) return; // (asked again: it may have come back with what it is put in)
        const was = this.gone.get(op.id);
        this.gone.delete(op.id);
        if (was) this.marks.set(op.id, new Map(was.marks)); else this.marks.delete(op.id);
        // (Where it was: nobody gave it another place.)
        this.hang({ id: op.id, ...this.fresh(listed(fieldsOf(op.f), op.id), c.by, c.seen) }, op, was && was.p === op.p && was.l === op.l ? null : c);
        const now = this.topic(op.id)! as Json;
        // (It is there again with other words: that is a change of them.)
        if (was) for (const k of new Set([...Object.keys(was.f), ...Object.keys(fieldsOf(now))])) if (!alike(was.f[k], now[k])) this.mark(op.id, k, c);
        for (const x of bracketsOn(now as RawTopic)) this.claims.set(x, op.id);
        this.back = true;
        this.swept = false;
        // (Somebody takes back that it was deleted.)
        if (was) this.isBack(op.id, was);
        return;
      }
      case 'move': {
        if ((!this.has(op.id) && !this.unseen(op.id, c)) || !this.fits(op, c)) return;
        // Taken out of a branch that was deleted meanwhile: it is there again, the rest of the branch is not (unless it was put in that).
        if (!this.has(op.id)) { this.revive(op.id, c, op); return; }
        if (this.at.get(op.id)!.p === null || this.within(op.p, op.id)) return;
        if (this.depth(op.p) + tall(this.topic(op.id)!) > DEEPEST) { this.stayed.add(op.id); return; }
        const { t } = this.at.get(op.id)!;
        if (this.at.get(op.id)!.p !== op.p || this.at.get(op.id)!.l !== op.l) { this.leaveRounds(op.id); this.swept = false; }
        this.unhang(op.id);
        this.hang(t, op, c);
        return;
      }
      case 'del': {
        // (One that went with what somebody else deleted meanwhile comes back with that: nobody could bring it back otherwise.)
        const w = this.at.get(op.id);
        if (!w || w.p === null) return;
        const all = this.under(op.id);
        if (all.some((t) => this.stayed.has(t.id) || this.newer(t.id, c.by, c.seen))) return;
        for (const t of all) {
          const { p, l } = this.at.get(t.id)!, beside = kidsOf(this.topic(p!)!, l), i = beside.indexOf(t), { id } = t;
          // (Told again when it was deleted before: the later one counts, after its parent.)
          this.gone.delete(id);
          this.gone.set(id, { n: c.n, by: c.by, as: op.id, f: fieldsOf(t), marks: this.marks.get(id) ?? new Map(), p: p!, l, after: beside[i - 1]?.id ?? null, before: beside[i + 1]?.id ?? null });
        }
        const rounds = this.leaveRounds(op.id);
        if (rounds.length > 0) this.gone.set(op.id, { ...this.gone.get(op.id)!, rounds });
        this.unhang(op.id);
        this.swept = false;
        for (const t of all) {
          this.at.delete(t.id);
          this.marks.delete(t.id);
          for (const x of bracketsOn(t)) this.held?.set(x, (this.held.get(x) ?? []).filter((y) => y !== t));
        }
      }
    }
  }

  // ---------------------------------------------------------------- fields

  private set(id: string, at: readonly string[], said: unknown, c: Numbered, after?: string | null): void {
    let v = said;
    const t = (id === '' ? this.sheet : this.topic(id)!) as Json, [key, part, more, one] = at, shape = shapeOf(key);
    if (NO_FIELD.has(key) || at.length === 0 || at.length > (shape === 'items' ? (more === MEMBERS ? 4 : 3) : shape ? 2 : 1) || part === '__proto__' || more === '__proto__' || more === 'id') return;
    if (at.length === 1 && (shape === 'items' || shape === 'words')) return; // (never as a whole)
    if (shape === 'items') {
      // Before anything is read: a line may bring Nodes back.
      this.swept = false;
      if (key === 'relationships' && at.length === 2 && this.lost.has(part) && same(this.lost.get(part), v)) {
        // (It only went with a Node that is taken back now: whoever drew it, drew it.)
        this.lost.delete(part);
        this.sheet.relationships = placed(linesOf(this.sheet).filter((x) => x.id !== part), v, after, (x) => (x as Json).id);
        return;
      }
      if (key === 'relationships' && part !== undefined) this.reach(part, more, v, c);
      if (isRound(key)) this.heads.add(id);
      if (one !== undefined) this.later(one, id, key as typeof ROUNDS[number], part, v !== undefined);
      // (Round a Node that is not under it any more, or never came: nothing.)
      if (one !== undefined && v !== undefined && !kidsOf(t as RawTopic, 'attached').some((x) => x.id === one)) return;
      const name = `${id} ${key} ${part}`, away = this.waits(name, part), round = isRound(key);
      if (round && at.length === 2 && isObject(v)) {
        this.claims.set(part, id);
        v = this.newest(key, v, c.by, c.seen);
      } else if (round && at.length > 1 && !(one !== undefined && v !== undefined) && !bracketsOn(t as RawTopic).includes(part)) {
        // It went to another Node with all it is round, and [c] did not know: it is said of it there.
        const there = this.holders(part)[0]?.id;
        if (there !== undefined && this.newer(there, c.by, c.seen)) { this.set(there, at, v, c); return; }
      }
      if (round && v !== undefined) this.back = true; // (a line to it can come back)
      if (at.length === 2) this.emptied.delete(name);
      // One that went with its Nodes: it is there again when a Node is put in it, and otherwise waits with what is said of it.
      else if (away && one !== undefined && v !== undefined) { this.emptied.delete(name); t[key] = [...(Array.isArray(t[key]) ? (t[key] as unknown[]) : []), stillIn(away, t as RawTopic)]; } else if (away && one === undefined) this.emptied.set(name, withPart(away, more, v));
    }
    const put = (x: unknown): void => { if (x === undefined) delete t[key]; else t[key] = x; };
    if (isRound(key)) this.held = null;
    const now = t[key], list = Array.isArray(now) ? (now as unknown[]) : [], some = (x: unknown[]): unknown[] | undefined => (x.length > 0 ? x : undefined);
    // (Two people each gave it its first settings, one not knowing of the other: both are there.)
    if (at.length === 1) put(shape === 'parts' && isObject(now) && isObject(v) && this.unknown(id, key, c) ? { ...now, ...fieldsOf(v) } : v);
    else if (shape === 'words') {
      if (v === undefined) { if (list.includes(part)) put(some(list.filter((x) => x !== part))); } else if (!list.includes(part)) put(placed(list, part, after, (x) => x));
    } else if (shape === 'items') {
      const i = list.findIndex((x) => isObject(x) && x.id === part);
      if (at.length === 2) {
        if (v === undefined) { if (i >= 0) put(some(list.filter((_, j) => j !== i))); }
        else if (isObject(v) && v.id === part) put(i < 0 ? placed(list, v, after, (x) => (isObject(x) ? x.id : undefined)) : list.map((x, j) => (j === i ? v : x)));
        else return;
      } else {
        if (i < 0) return; // (somebody took it away)
        put(list.map((x, j) => (j === i ? withPart(x as Json, more, at.length === 4 ? withOne((x as Json)[more], one, v !== undefined) : v) : x)));
      }
    } else {
      if (!isObject(now) && shape !== 'loose') return; // (it is no board any more)
      const next = withPart(isObject(now) ? now : {}, part, v);
      put(shape === 'loose' && Object.keys(next).length === 0 ? undefined : next);
    }
    this.mark(id, keyOf(at), c);
  }

  /** Node [one], deleted from under [id], is put in item [part] of its Boundaries or summaries, or taken out of it: that is how it comes back. */
  private later(one: string, id: string, of: typeof ROUNDS[number], part: string, there: boolean): void {
    const g = this.gone.get(one), t = this.topic(id);
    if (!g || !t || g.p !== id) return;
    const rounds = (g.rounds ?? []).filter((r) => r.e.id !== part);
    const e = !there ? undefined : (Array.isArray(t[of]) ? (t[of] as unknown[]) : []).find((x): x is Json => isObject(x) && x.id === part) ?? this.emptied.get(`${id} ${of} ${part}`);
    this.gone.set(one, { ...g, rounds: e ? [...rounds, { of, e }] : rounds });
  }

  /** Did somebody else say anything of field [key] of [id] that the one who made [c] did not know? */
  private unknown(id: string, key: string, c: Numbered): boolean {
    for (const [k, m] of this.marks.get(id) ?? []) if (m.by !== c.by && m.n > c.seen && k.split('\u0000')[0] === key) return true;
    return false;
  }

  /** The Boundary or summary [e] as somebody puts it on a Node, with what others said of it where it was: that [by] did not know at number [seen]. */
  newest(key: string, e: Json, by: string, seen: number): Json {
    let out = e;
    for (const [h, marks] of this.marks) for (const [k, m] of marks) {
      const [f, id, part, more] = k.split('\u0000');
      if (f !== key || id !== e.id || part === undefined || more !== undefined || m.by === by || m.n <= seen || [MEMBERS, 'range', 'topicId'].includes(part)) continue;
      const t = this.topic(h), is = (t && Array.isArray(t[key]) ? (t[key] as unknown[]) : []).find((x): x is Json => isObject(x) && x.id === id) ?? this.emptied.get(`${h} ${key} ${id}`);
      if (is) out = withPart(out, part, is[part]);
    }
    return out;
  }
  /** The same for all that are in the fields [f] of a Node. */
  fresh(f: Json, by: string, seen: number): Json {
    const out = { ...f };
    for (const of of ROUNDS) if (Array.isArray(f[of])) out[of] = (f[of] as unknown[]).map((e) => (isObject(e) ? this.newest(of, e, by, seen) : e));
    return out;
  }

  /** Line [id] is drawn, or part [more] of it is another, by [c]: a Node at an end of it that was deleted without [c] knowing comes back, and both ends count as changed. */
  private reach(id: string, more: string | undefined, v: unknown, c: Numbered): void {
    const there = linesOf(this.sheet).find((x) => x.id === id), now = there ?? this.lost.get(id), whole = more === undefined;
    this.lost.delete(id); // (drawn anew, or taken away: the one from before does not come back)
    if (whole ? !isObject(v) : !now) return;
    if (!whole && !there) this.sheet.relationships = [...linesOf(this.sheet), now!]; // (it goes again if its ends do not come back)
    const line = whole ? (v as Json) : withPart(now!, more, v);
    for (const end of [line.end1Id, line.end2Id]) {
      if (typeof end !== 'string') continue;
      // (At a Boundary, or at something put away in a note box or behind a door: the Node that holds it.)
      const holds = (t: Json): boolean => t.id === end || bracketsOn(t as RawTopic).includes(end) || putAwayIn(t as RawTopic).includes(end);
      const at = this.has(end) || this.gone.has(end) ? end : [...this.at.values()].find((w) => holds(w.t))?.t.id ?? [...this.gone].find(([, g]) => holds(g.f))?.[0];
      if (at !== undefined && (this.has(at) || this.comeBack(at, c))) this.mark(at, `${LINED}${id}\u0000${more ?? ''}`, c);
    }
  }

  /** Lines with an end that is nowhere go; when a Node came back in this change, so do its lines. */
  private sweep(): void {
    const { back } = this, lines = linesOf(this.sheet);
    this.swept = true;
    this.back = false;
    if (lines.length === 0 && !(back && this.lost.size > 0)) return;
    const there = endsAlong([this.sheet.rootTopic]), whole = (l: Json): boolean => [l.end1Id, l.end2Id].every((x) => typeof x !== 'string' || there.has(x)), kept = lines.filter(whole);
    for (const l of lines) if (!whole(l)) this.lost.set(lineKey(l), l);
    if (back) for (const [id, l] of [...this.lost]) if (whole(l)) { this.lost.delete(id); if (!kept.some((x) => lineKey(x) === id)) kept.push(l); }
    if (kept.length === lines.length && kept.every((l, k) => l === lines[k])) return;
    if (kept.length > 0) this.sheet.relationships = kept; else delete this.sheet.relationships;
  }

  // ---------------------------------------------------------------- places

  /** Can something hang at [to]? The Node there may have been deleted meanwhile: then it comes back for it. */
  private fits(to: Place, c: Numbered): boolean {
    return LISTS.includes(to.l) && (this.has(to.p) || this.comeBack(to.p, c));
  }

  private hang(t: RawTopic, to: Place, c: Mark | null): void {
    const up = this.topic(to.p)!, list = [...kidsOf(up, to.l)];
    const spot = (id: string | null, plus: number): number => { const i = id === null ? -1 : list.findIndex((x) => x.id === id); return i < 0 ? -1 : i + plus; };
    let i = to.after === null ? 0 : spot(to.after, 1);
    if (i < 0) i = spot(to.before, 0);
    list.splice(i < 0 ? list.length : i, 0, t);
    up.children = { ...up.children, [to.l]: list };
    if (!this.has(t.id)) for (const x of bracketsOn(t)) this.held?.set(x, [...(this.held.get(x) ?? []), t]);
    this.at.set(t.id, { t, p: to.p, l: to.l });
    this.heads.add(to.p).add(t.id);
    if (c) this.mark(t.id, PLACE, c);
  }

  private unhang(id: string): void {
    const { t, p, l } = this.at.get(id)!, up = this.topic(p!)!, list = kidsOf(up, l).filter((x) => x !== t), rest = { ...up.children, [l]: list };
    this.heads.add(p!);
    if (list.length === 0) delete (rest as Json)[l];
    if (Object.keys(rest).length === 0) delete up.children; else up.children = rest;
  }

  // ---------------------------------------------------------------- deleted, and back

  /** Node [id], still in its place, goes out of the Boundaries and summaries it is in (returned as they were); one that has none left goes too, and a summary whose Node it is. */
  private leaveRounds(id: string): Rounds {
    const up = this.topic(this.at.get(id)!.p!)!, kids = new Set(kidsOf(up, 'attached').map((c) => c.id)), rounds: Rounds = [];
    kids.delete(id);
    for (const of of ROUNDS) {
      if (!Array.isArray(up[of])) continue;
      const list = (up[of] as unknown[]).flatMap((e): unknown[] => {
        const ids = isObject(e) && Array.isArray(e[MEMBERS]) ? (e[MEMBERS] as string[]) : [];
        if (!isObject(e) || typeof e.id !== 'string' || (e.topicId !== id && !ids.includes(id))) return [e];
        rounds.push({ of, e });
        const rest = ids.filter((x) => x !== id);
        if (e.topicId !== id && rest.some((x) => kids.has(x))) return [{ ...e, [MEMBERS]: rest }];
        this.emptied.set(`${up.id} ${of} ${e.id}`, e);
        return [];
      });
      if (list.length > 0) up[of] = list; else delete up[of];
    }
    if (rounds.length > 0) this.held = null;
    return rounds;
  }

  /** Node [id] was deleted, as [was] says, and is there again: so are its lines, and it is in its Boundaries when it is where it was. */
  private isBack(id: string, was: Gone): void {
    const { p, l } = this.at.get(id)!;
    if (was.rounds && p === was.p && l === was.l) this.joinRounds(id, was.rounds);
    this.back = true;
    this.swept = false;
  }

  /** The Boundary or summary [id] is on [t] now, and not on another Node any more. */
  private onlyOn(t: RawTopic, id: string): void {
    for (const x of this.holders(id)) {
      if (x === t) continue;
      for (const of of ROUNDS) if (Array.isArray(x[of])) x[of] = (x[of] as unknown[]).filter((e) => !isObject(e) || e.id !== id);
      for (const of of ROUNDS) if ((x[of] as unknown[] | undefined)?.length === 0) delete x[of];
      this.heads.add(x.id);
    }
    this.held?.set(id, [t]);
  }
  private holders(id: string): readonly RawTopic[] {
    if (!this.held) {
      this.held = new Map();
      for (const { t } of this.at.values()) for (const x of bracketsOn(t)) this.held.set(x, [...(this.held.get(x) ?? []), t]);
    }
    return this.held.get(id) ?? [];
  }

  /** The Boundaries and summaries that go when Node [id] is deleted, or its line to them: where each is said. */
  goWith(id: string): { id: string; at: [string, string] }[] {
    const w = this.at.get(id), up = w && w.p !== null ? this.topic(w.p)! : undefined;
    return up ? ROUNDS.flatMap((of) => (Array.isArray(up[of]) ? (up[of] as unknown[]) : []).flatMap((e) => (isObject(e) && typeof e.id === 'string'
      && (e.topicId === id || (Array.isArray(e[MEMBERS]) && e[MEMBERS].includes(id) && kidsOf(up, 'attached').every((x) => x.id === id || !(e[MEMBERS] as unknown[]).includes(x.id)))) ? [{ id: up.id, at: [of, e.id] as [string, string] }] : []))) : [];
  }

  /** Is the Boundary or summary [id] on a Node (another one than [not])? */
  elsewhere(id: string, not?: RawTopic): boolean { return this.holders(id).some((t) => t !== not); }

  /** The Boundary or summary [id] that went with its Nodes, by its [name]; not when it is on another Node now, with those that were put there. */
  private waits(name: string, id: unknown): Json | undefined {
    const e = this.emptied.get(name);
    if (!e || !this.elsewhere(id as string)) return e;
    this.emptied.delete(name);
    return undefined;
  }

  /** Node [id], back in its place, is in them again: in those that are still there, and in those that went with the last Node. */
  private joinRounds(id: string, rounds: Rounds): void {
    const up = this.topic(this.at.get(id)!.p!)!;
    this.held = null;
    for (const { of, e } of rounds) {
      const list = Array.isArray(up[of]) ? (up[of] as unknown[]) : [], i = list.findIndex((x) => isObject(x) && x.id === e.id), mine = e.topicId !== id;
      if (i >= 0) { if (mine) up[of] = list.map((x, j) => (j === i ? { ...(x as Json), [MEMBERS]: withOne((x as Json)[MEMBERS], id, true) } : x)); }
      else {
        const name = `${up.id} ${of} ${String(e.id)}`, away = this.waits(name, e.id);
        if (away && this.emptied.delete(name)) { const e = stillIn(away, up); up[of] = [...list, mine ? { ...e, [MEMBERS]: withOne(e[MEMBERS], id, true) } : e]; this.held = null; }
      }
    }
  }

  /**
   * A Boundary that is round nothing any more goes, and so does a summary about nothing, or whose Node is elsewhere. That Node is in no summary then and
   * would not be seen: it becomes a plain one, marked Reference (as spans.ts settleSpans does; that does not see it when two people each took away a half).
   */
  private settle(): void {
    const heads = [...this.heads];
    for (const id of heads) {
      const t = this.topic(id);
      if (!t) continue;
      const kids = new Set(kidsOf(t, 'attached').map((x) => x.id)), topics = new Map(kidsOf(t, 'summary').map((x) => [x.id, x]));
      // (Said to be round one that is under another Node now, by somebody who did not know: not round that one.)
      const off = (x: unknown): boolean => this.has(x as string) && !kids.has(x as string);
      for (const of of ROUNDS) {
        const said = Array.isArray(t[of]) ? (t[of] as unknown[]) : [];
        const list = said.map((e) => (isObject(e) && Array.isArray(e[MEMBERS]) && (e[MEMBERS] as unknown[]).some(off) ? { ...e, [MEMBERS]: (e[MEMBERS] as unknown[]).filter((x) => !off(x)) } : e));
        if (list.some((e, k) => e !== said[k])) t[of] = list;
        const live = list.filter((e) => isObject(e) && (of === 'boundaries' || topics.has(e.topicId as string)) && (!Array.isArray(e[MEMBERS]) || (e[MEMBERS] as string[]).some((x) => kids.has(x)))) as Json[];
        if (live.length < list.length) {
          this.swept = false;
          this.held = null;
          for (const e of list) if (isObject(e) && typeof e.id === 'string' && !live.includes(e)) this.emptied.set(`${id} ${of} ${e.id}`, e);
          if (live.length > 0) t[of] = live; else delete t[of];
        }
        if (of === 'summaries') for (const e of live) topics.delete(e.topicId as string);
      }
      for (const [x, s] of topics) {
        this.unhang(x);
        this.hang(s, { p: id, l: 'attached', after: '', before: null }, null);
        const { sprint: _sprint, ...task } = isObject(s.formaTask) ? s.formaTask : {};
        s.formaTask = { ...task, kind: 'reference' };
      }
    }
    this.heads.clear();
  }
  /** Was anything deleted without the one who made [c] knowing? */
  asleep(c: Change): boolean {
    for (const g of this.gone.values()) if (g.by !== c.by && g.n > c.seen) return true;
    return false;
  }
  /** Brings the deleted Nodes [ids] back as change [c] did (woke), without the rest of what it said. */
  wake(ids: readonly string[], c: Numbered): void {
    for (const id of ids) this.revive(id, c);
    this.end();
  }

  /** Was [id] deleted without the one who made [c] knowing? */
  private unseen(id: string, c: Numbered): boolean {
    const g = this.gone.get(id);
    return g !== undefined && g.by !== c.by && g.n > c.seen;
  }

  /** [c] changes the deleted Node [id] and did not know that it was: all that was deleted with it is there again. Whether it is. */
  private comeBack(id: string, c: Numbered): boolean {
    if (!this.unseen(id, c)) return false;
    this.revive(this.topOf(id), c);
    return this.has(id);
  }

  /** Puts the deleted Node [id] back where it was, or at [to], with all that went when it did. */
  private revive(id: string, c: Numbered, to?: Place): void {
    if (!this.gone.has(id)) return;
    // (What it was in was deleted after it, and so on up: that is there again too, the uppermost first.)
    const ups: string[] = [];
    if (!to) for (let p = this.gone.get(id)!.p; !this.has(p) && this.gone.has(p); p = this.gone.get(ups[ups.length - 1])!.p) ups.push(this.topOf(p));
    for (const x of ups.reverse()) this.again(x, c);
    this.again(id, c, to);
  }
  /** The uppermost of what was deleted together with the deleted Node [id] and has it under it, as far as that is not there again. */
  private topOf(id: string): string {
    const { as } = this.gone.get(id)!;
    let x = id;
    for (let p = this.gone.get(x)!.p; this.gone.get(p)?.as === as; p = this.gone.get(x)!.p) x = p;
    return x;
  }
  private again(id: string, c: Numbered, to?: Place): void {
    const top = this.gone.get(id)!;
    // How many Nodes come back under each other. (What it was in may be deep in another branch now.)
    const rows = new Map([[id, 1]]);
    for (const [x, g] of this.gone) if (g.as === top.as && x !== id && rows.has(g.p)) rows.set(x, rows.get(g.p)! + 1);
    const goes = (p: string): boolean => this.has(p) && this.depth(p) + Math.max(...rows.values()) <= DEEPEST;
    const place = to && goes(to.p) ? to : (goes(top.p) ? top : { p: this.sheet.rootTopic.id, l: 'attached' as const, after: '', before: null });
    if (!to) this.woke.push(id);
    const back = new Set<string>();
    this.heads.add(top.p); // (it may be in a Boundary there, and is somewhere else)
    for (const [x, g] of [...this.gone]) {
      if (g.as !== top.as || (x !== id && !back.has(g.p))) continue;
      back.add(x);
      this.gone.delete(x);
      this.marks.set(x, new Map(g.marks));
      const t: RawTopic = { id: x, ...g.f };
      // (What went to another Node meanwhile is there.)
      for (const of of ROUNDS) if (Array.isArray(t[of])) t[of] = (t[of] as unknown[]).filter((e) => !isObject(e) || typeof e.id !== 'string' || !this.elsewhere(e.id));
      for (const of of ROUNDS) if ((t[of] as unknown[] | undefined)?.length === 0) delete t[of];
      this.hang(t, x === id ? place : g, x === id && place !== top ? c : null);
    }
    this.isBack(id, top);
  }
}

/** [list] with [x] in it, after the one that [id] calls [after] (null: first); at the end when that is not said, or gone. */
function placed(list: readonly unknown[], x: unknown, after: string | null | undefined, id: (x: unknown) => unknown): unknown[] {
  const i = after === null ? 0 : typeof after === 'string' ? list.findIndex((y) => id(y) === after) + 1 || list.length : list.length;
  return [...list.slice(0, i), x, ...list.slice(i)];
}

/** The Boundary or summary [e], that went and is on [t] again: round those of its Nodes that are still there. */
function stillIn(e: Json, t: RawTopic): Json {
  const kids = new Set<unknown>(kidsOf(t, 'attached').map((x) => x.id));
  return Array.isArray(e[MEMBERS]) ? { ...e, [MEMBERS]: (e[MEMBERS] as unknown[]).filter((x) => kids.has(x)) } : e;
}

function withPart(o: Json, k: string, v: unknown): Json {
  const out = { ...o };
  if (v === undefined) delete out[k]; else out[k] = v;
  return out;
}
