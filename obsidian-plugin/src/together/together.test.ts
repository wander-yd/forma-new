// Editing a space together (src/together/, docs/design/edit-together.md ET1): several people change one map at random,
// the network brings the changes late, and all must end up with the same one; and the rules of section 5, one by one.
// Run with `npm test`. More of it: FROM=1 N=100000.

import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { bracketsOn, endsAlong, linesOf, settleLines } from '../connectors';
import { makeCopy } from '../share/copy';
import { addSummaries, settleSpans } from '../spans';
import { type Change, type Json, type List, type Numbered, type Op, LISTS, fieldsOf, kidsOf, same } from './change';
import { diff } from './diff';
import { Mine } from './mine';
import { Room } from './room';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isRound = (x: unknown): boolean => typeof x === 'object' && x !== null && ['formaIds', 'end1Id', 'range'].some((k) => k in x);
/** (Without what says nothing: an empty list of lines, the order of lines, Boundaries and summaries, the order of what a Boundary is round, and its numbers when it says that.) */
const canon = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.some((x) => isRound(x)) ? v.map(canon).sort((x, y) => ((x as Json).id! < (y as Json).id! ? -1 : 1)) : v.map(canon);
  if (!v || typeof v !== 'object') return v;
  const o = v as Json, round = Array.isArray(o.formaIds);
  return Object.fromEntries(Object.keys(o).sort().filter((k) => !(round && k === 'range') && !(k === 'relationships' && (o[k] as unknown[]).length === 0)).map((k) => [k, k === 'formaIds' ? [...(o[k] as string[])].sort() : canon(o[k])]));
};
const text = (v: unknown): string => JSON.stringify(canon(v));
const all = (t: RawTopic): RawTopic[] => [t, ...LISTS.flatMap((l) => kidsOf(t, l).flatMap(all))];
const find = (s: RawSheet, id: string): RawTopic | undefined => all(s.rootTopic).find((t) => t.id === id);
const get = (s: RawSheet, id: string): RawTopic => { const t = find(s, id); assert.ok(t, `${id} is there`); return t; };
const node = (id: string, title = id, more: Json = {}, ...kids: RawTopic[]): RawTopic => ({ id, title, ...more, ...(kids.length ? { children: { attached: kids } } : {}) });
const sheetOf = (rootTopic: RawTopic, more: Json = {}): RawSheet => ({ id: 's', title: '', rootTopic, ...more });
const note = (s: string): Json => ({ notes: { plain: { content: s } } });

/** Numbers at random, the same ones for the same seed. */
const dice = (seed: number) => {
  let x = seed * 2654435761 >>> 0;
  const rnd = (): number => { x = (x + 0x6d2b79f5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { rnd, upTo: (n: number): number => Math.floor(rnd() * n), pick: <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)] };
};
type Dice = ReturnType<typeof dice>;

// ---------------------------------------------------------------- edits at random

const start = (): RawSheet => sheetOf(node('r', 'Trip', {},
  node('a', 'Food', { labels: ['x', 'y'], formaTask: { status: 'wip', rank: 'a0' } }, node('a1'), node('a2'), node('a3')),
  node('b', 'Days', { formaKanban: { open: true, style: 'left' }, boundaries: [{ id: 'f1', range: '(0,1)', formaIds: ['b1', 'b2'], title: 'Kyoto' }] }, node('b1', 'b1', {}, node('b11'), node('b12')), node('b2')),
  node('c')), { relationships: [{ id: 'l1', end1Id: 'a1', end2Id: 'b2', title: 'then' }] });
const withFloats = (): RawSheet => { const s = start(); s.rootTopic.children!.detached = [node('n1', 'A note', { formaNote: true, position: { x: 1, y: 2 }, ...note('second line') }), node('n2', 'Loose', { position: { x: 5, y: 5 } })]; return s; };

/** One edit of [s], and what the map screen does after each: Boundaries and lines are put right. */
function change(s: RawSheet, d: Dice, fresh: () => string, only: string | null = null, first = Infinity): void {
  const before = clone(s);
  edits(s, d, fresh, only, first);
  settle(s, before);
}
function settle(s: RawSheet, before: RawSheet): void { settleSpans(s.rootTopic, before.rootTopic); settleLines(s, before); }

/** [s] without what is not drawn: a summary whose Node was deleted, a Boundary round nothing, and lines to them. A room never has them. */
function tidy(s: RawSheet): RawSheet {
  for (const t of all(s.rootTopic)) if (t.summaries) { t.summaries = (t.summaries as Json[]).filter((e) => kidsOf(t, 'summary').some((c) => c.id === e.topicId)); if ((t.summaries as Json[]).length === 0) delete t.summaries; }
  for (const t of all(s.rootTopic)) if (t.boundaries) { t.boundaries = (t.boundaries as Json[]).filter((e) => !e.formaIds || (e.formaIds as string[]).some((x) => kidsOf(t, 'attached').some((c) => c.id === x))); if ((t.boundaries as Json[]).length === 0) delete t.boundaries; }
  const ends = endsAlong([s.rootTopic]);
  if (s.relationships) s.relationships = linesOf(s).filter((l) => ends.has(l.end1Id as string) && ends.has(l.end2Id as string));
  return s;
}

/** Every Node under [only] of [s] can be edited; null: all. Of those the [first] so many. */
function edits(s: RawSheet, d: Dice, fresh: () => string, only: string | null, first: number): void {
  const top = only === null ? s.rootTopic : find(s, only);
  if (!top) return;
  const inside = all(top), t = d.pick(inside.slice(0, first)), up = (x: RawTopic): { p: RawTopic; l: List } | null => { for (const p of all(s.rootTopic)) for (const l of LISTS) if (kidsOf(p, l).includes(x)) return { p, l }; return null; };
  const take = (x: RawTopic): void => { const w = up(x)!, list = kidsOf(w.p, w.l).filter((y) => y !== x); (w.p.children as Json)[w.l] = list; if (list.length === 0) delete (w.p.children as Json)[w.l]; if (Object.keys(w.p.children!).length === 0) delete w.p.children; };
  const put = (x: RawTopic, p: RawTopic, l: List = 'attached'): void => { const list = [...kidsOf(p, l)]; list.splice(d.upTo(list.length + 1), 0, x); p.children = { ...p.children, [l]: list }; };
  const task = (k: string, v: unknown): void => { const o: Json = { ...(t.formaTask as Json) }; if (v === undefined) delete o[k]; else o[k] = v; if (Object.keys(o).length) t.formaTask = o; else delete t.formaTask; };
  switch (d.upTo(17)) {
    case 0: case 1: t.title = fresh(); break;
    case 2: Object.assign(t, d.rnd() < 0.7 ? note(fresh()) : { notes: undefined }); if (!t.notes) delete t.notes; break;
    case 3: case 4: put(node(fresh()), t); break;
    case 5: { const b = node(fresh()); b.children = { attached: [node(fresh()), node(fresh(), 'x', {}, node(fresh()))] }; put(b, t); break; }
    case 6: if (t !== top) take(t); break;
    case 7: case 8: if (t !== top) { take(t); put(t, d.pick(all(top))); } break;
    case 9: { const l = kidsOf(t, 'attached'); if (l.length > 1) t.children = { ...t.children, attached: [...l].sort(() => d.rnd() - 0.5) }; break; }
    case 10: if (d.rnd() < 0.1) t.formaTask = {}; else task('status', d.pick(['wip', 'done', undefined])); break;
    case 11: task('rank', d.pick(['a1', 'b', undefined])); break;
    case 12: { const w = d.pick(['x', 'y', 'z']), had = (t.labels as string[] | undefined) ?? [], now = had.includes(w) ? had.filter((x) => x !== w) : d.rnd() < 0.8 ? [...had, w] : [w, ...had]; if (now.length) t.labels = now; else delete t.labels; break; }
    case 13: if (d.rnd() < 0.3) { const k = kidsOf(t, 'attached'), i = d.upTo(k.length); addSummaries(s.rootTopic, k.slice(i, i + 1 + d.upTo(2)).map((x) => x.id), 'sum', fresh); break; } else { const now = [...((t.boundaries as Json[] | undefined) ?? [])], r = d.rnd(); if (r < 0.5 || !now.length) { const k = kidsOf(t, 'attached').map((x) => x.id), from = d.upTo(k.length); now.push(k.length && d.rnd() < 0.8 ? { id: fresh(), formaIds: k.slice(from, from + 1 + d.upTo(3)) } : { id: fresh(), range: 'master' }); } else if (r < 0.7) now[0] = { ...now[0], title: fresh() }; else now.shift(); if (now.length) t.boundaries = now; else delete t.boundaries; break; }
    case 14: { // A new Node round one that is there, or the two change places.
      const w = t === top ? null : up(t)!;
      if (!w || w.l === 'summary' || up(w.p)?.l === 'summary') break; // (a summary's Node: its bracket is told by the commands themselves)
      if (d.rnd() < 0.5 || w.p === top) { const box = node(fresh()); const list = [...kidsOf(w.p, w.l)]; list[list.indexOf(t)] = box; (w.p.children as Json)[w.l] = list; box.children = { attached: [t] }; } else { const g = up(w.p)!; take(t); take(w.p); put(t, g.p, g.l); put(w.p, t); }
      break;
    }
    case 15: if (only === null) { const ls = [...((s.relationships as Json[] | undefined) ?? [])]; if (d.rnd() < 0.6) ls.push({ id: fresh(), end1Id: t.id, end2Id: d.pick([...all(s.rootTopic).map((x) => x.id), ...all(s.rootTopic).flatMap(bracketsOn)]) }); else if (ls.length && d.rnd() < 0.7) ls[0] = { ...ls[0], title: fresh() }; else ls.pop(); if (ls.length) s.relationships = ls; else delete s.relationships; } break;
    default: { // Turn into a note box, and back: words of Nodes in a text.
      const kids = kidsOf(t, 'attached');
      if (t === top) break;
      if (kids.length > 0) { Object.assign(t, note(kids.map((k) => k.title).join('\n'))); delete t.children!.attached; if (Object.keys(t.children!).length === 0) delete t.children; } else if (t.notes) { put(node(fresh(), 'line'), t); delete t.notes; }
    }
  }
}

/** A map is whole: every id once, no empty list. */
function whole(s: RawSheet, why: string): void {
  const ids = all(s.rootTopic).map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, `${why}: an id is there twice`);
  const rounds = all(s.rootTopic).flatMap(bracketsOn);
  assert.equal(new Set(rounds).size, rounds.length, `${why}: a Boundary is there twice`);
  const ends = endsAlong([s.rootTopic]);
  for (const l of linesOf(s)) assert.ok(ends.has(l.end1Id as string) && ends.has(l.end2Id as string), `${why}: line ${l.id} has no end`);
  for (const t of all(s.rootTopic)) if (t.children) assert.ok(Object.keys(t.children).length > 0 && Object.values(t.children).every((l) => (l as unknown[]).length > 0), `${why}: ${t.id} has an empty list`);
}

const FROM = Number(process.env.FROM ?? 1), N = Number(process.env.N ?? 150);

// One change of anything to anything: what diff() says, done, is the other version; and only what changed is told.
for (let seed = FROM; seed < FROM + N; seed++) {
  const d = dice(seed), before = withFloats();
  let i = 0;
  const fresh = (): string => `x${i++}`;
  for (let k = d.upTo(6); k > 0; k--) change(before, d, fresh);
  const after = clone(before);
  for (let k = d.upTo(5) + 1; k > 0; k--) change(after, d, fresh);
  for (const [x, b] of [[before, after], [after, before]]) {
    const a = tidy(clone(x));
    const ops = JSON.parse(JSON.stringify(diff(a, b))) as Op[], room = new Room(clone(a));
    room.do({ by: 'me', c: 1, seen: 0, n: 1, ops });
    assert.equal(text(room.sheet), text(tidy(clone(b))), `diff, seed ${seed}: ${JSON.stringify(ops)}`);
    assert.deepEqual(diff(room.sheet, tidy(clone(b))), [], `nothing is left to say, seed ${seed}`);
  }
}

// ---------------------------------------------------------------- several people

/** The room and its people. A change waits on its way there, and on its way to each. */
class Table {
  readonly log: Numbered[] = [];
  readonly people: { who: Mine; sent: number }[];
  constructor(sheet: RawSheet, names: readonly string[]) { this.people = names.map((n) => ({ who: new Mine(new Room(sheet), n), sent: 0 })); }
  who(i: number): Mine { return this.people[i].who; }
  edit(i: number, how: (s: RawSheet) => void): Change | null { const was = this.who(i).sheet, next = clone(was); how(next); settle(next, was); return this.who(i).edit(next); }
  /** The next change of [i] reaches the room. */
  send(i: number): boolean { const p = this.people[i], c = p.who.ready[p.sent]; if (!c) return false; p.sent++; this.log.push({ ...clone(c), n: this.log.length + 1 }); return true; }
  /** The next number reaches [i]. */
  hear(i: number): boolean { const p = this.people[i], c = this.log[p.who.n]; if (!c) return false; assert.equal(p.who.hear(clone(c)), 'done'); if (c.by === p.who.me) p.sent--; return true; }
  /** Everything arrives everywhere. */
  settle(): RawSheet {
    // (More than once: an undo waits for what it takes back.)
    for (let more = true; more;) { more = false; this.people.forEach((_, i) => { while (this.send(i)) more = true; }); this.people.forEach((_, i) => { while (this.hear(i)) more = true; }); }
    for (const p of this.people) { assert.equal(text(p.who.sheet), text(this.who(0).sheet), 'all have the same map'); assert.equal(p.who.unsent.length, 0); }
    return this.who(0).sheet;
  }
}

let crossed = 0, taken = 0, alone = 0;
for (let seed = FROM; seed < FROM + N; seed++) {
  const d = dice(seed + 7e6), t = new Table(withFloats(), ['ann', 'ben', 'mei', 'jun']);
  let i = 0;
  const fresh = (): string => `x${i++}`;
  try {
    for (let k = 0; k < 60; k++) {
      const p = d.upTo(4), r = d.rnd(), who = t.who(p);
      if (r < 0.35) t.edit(p, (s) => change(s, d, fresh, null, seed % 2 ? 6 : Infinity)); // (every other time all at the first six Nodes: they meet more often)
      else if (r < 0.45) {
        // (Several at once: far enough back for somebody else to have changed the same.)
        for (let far = d.upTo(6), redo = d.rnd() < 0.4; far >= 0; far--) {
          const before = who.sheet, { change: c, left } = redo ? who.redo() : who.undo();
          if (c) taken++;
          alone += left;
          if (!c) assert.equal(who.sheet, before);
          whole(who.sheet, 'undo');
        }
      } else if (r < 0.7) t.send(p);
      else { if (who.unsent.length > 0) crossed++; t.hear(p); }
    }
    whole(t.settle(), 'at the end');
    // Somebody who comes later reads the same from the start.
    const late = new Room(withFloats());
    for (const c of t.log) late.do(c);
    assert.equal(text(late.sheet), text(t.who(0).sheet), 'read from the start');
  } catch (e) { (e as Error).message = `seed ${seed}: ${(e as Error).message}`; throw e; }
}
if (process.env.N) console.log(`crossed ${crossed}, undone ${taken}, left alone ${alone}`);
if (N >= 100) assert.ok(crossed > N && taken > N && alone > 0, `the rounds had changes that crossed (${crossed}), undos (${taken}) and things left alone (${alone})`);

// Undo alone: all steps back is the map from before, all steps again is the one after.
for (let seed = FROM; seed < FROM + N / 4; seed++) {
  const d = dice(seed + 9e6), t = new Table(withFloats(), ['ann']);
  let i = 0;
  for (let k = 0; k < 12; k++) { t.edit(0, (s) => change(s, d, () => `x${i++}`)); if (d.rnd() < 0.5) { t.send(0); t.hear(0); } }
  const end = text(t.who(0).sheet);
  while (t.who(0).canUndo) assert.equal(t.who(0).undo().left, 0, `seed ${seed}`);
  assert.equal(text(t.who(0).sheet), text(withFloats()), `all undone, seed ${seed}`);
  while (t.who(0).canRedo) assert.equal(t.who(0).redo().left, 0, `redo, seed ${seed}`);
  assert.equal(text(t.who(0).sheet), end, `all done again, seed ${seed}`);
  t.settle();
}

/** [s] without the order of the Nodes: of two neighbours that both went, the first one back cannot know which side it was on. */
const anyOrder = (s: RawSheet): string => { const c = clone(s); for (const t of all(c.rootTopic)) for (const l of LISTS) if (t.children?.[l]) (t.children as Json)[l] = [...kidsOf(t, l)].sort((x, y) => (x.id < y.id ? -1 : 1)); return text(c); };
// Three people delete things, one after the other, and each takes that back, in whatever order: all is as it was, with lines, Boundaries and summaries.
for (let seed = FROM; seed < FROM + N / 2; seed++) {
  const d = dice(seed + 13e6), t = new Table(withFloats(), ['ann', 'ben', 'mei']);
  let i = 0;
  for (let k = 0; k < 12; k++) { t.edit(d.upTo(3), (s) => change(s, d, () => `x${i++}`)); t.settle(); }
  // (In whatever order: only of deletes that do not need one another. Not what another one was in, for then there is nowhere to go; a summary's Node moves with what it is about.)
  const was = anyOrder(t.who(0).sheet), did: number[] = [], over = new Set<string>(), sums = all(t.who(0).sheet.rootTopic).some((x) => x.summaries);
  for (let k = 0; k < 3; k++) {
    const p = d.upTo(3), nodes = all(t.who(p).sheet.rootTopic).slice(1).filter((x) => !over.has(x.id));
    if (nodes.length === 0) break;
    const one = d.pick(nodes);
    if (!sums) for (const x of all(t.who(p).sheet.rootTopic)) if (all(x).includes(one)) over.add(x.id);
    t.edit(p, dropped(one.id)); did.push(p);
    t.settle();
  }
  // (Each takes back their own last one first.)
  if (sums) did.reverse(); else did.sort(() => d.rnd() - 0.5);
  for (const p of did) { t.who(p).undo(); t.settle(); }
  assert.equal(anyOrder(t.who(0).sheet), was, `all back, seed ${seed}`);
}

// Two people, each in a branch of their own: when one takes back everything, the other's work is there, whole.
for (let seed = FROM; seed < FROM + N / 4; seed++) {
  // (Without the line between the two branches: when each takes one end of it away, it is of both.)
  const { relationships: _line, ...apart } = withFloats(), d = dice(seed + 11e6), two = new Table(apart as RawSheet, ['ann', 'ben']), one = new Table(apart as RawSheet, ['ben']);
  let i = 0, j = 0;
  for (let k = 0; k < 24; k++) {
    if (d.rnd() < 0.5) two.edit(0, (s) => change(s, d, () => `x${i++}`, 'a'));
    else { const s = d.upTo(1e9); two.edit(1, (x) => { const jj = j; change(x, dice(s), () => `y${j++}`, 'b'); one.edit(0, (y) => { j = jj; change(y, dice(s), () => `y${j++}`, 'b'); }); }); }
    for (const p of [0, 1]) if (d.rnd() < 0.5) two.send(p); else two.hear(p);
  }
  two.settle();
  while (two.who(0).canUndo) assert.equal(two.who(0).undo().left, 0, `seed ${seed}`);
  assert.equal(text(two.settle()), text(one.settle()), `only ann's is taken back, seed ${seed}`);
}

// ---------------------------------------------------------------- the rules, one by one

const table = (): Table => new Table(withFloats(), ['ann', 'ben']);
const title = (id: string, to: string) => (s: RawSheet): void => { get(s, id).title = to; };
function dropped(id: string) { return (s: RawSheet): void => { for (const p of all(s.rootTopic)) for (const l of LISTS) if (kidsOf(p, l).some((c) => c.id === id)) { const rest = kidsOf(p, l).filter((c) => c.id !== id); if (rest.length) (p.children as Json)[l] = rest; else delete (p.children as Json)[l]; if (Object.keys(p.children!).length === 0) delete p.children; return; } }; }
const drop = dropped;
const into = (id: string, p: string) => (s: RawSheet): void => { const t = get(s, id); drop(id)(s); const to = get(s, p); to.children = { ...to.children, attached: [...kidsOf(to, 'attached'), t] }; };
const kids = (s: RawSheet, id: string): string[] => kidsOf(get(s, id), 'attached').map((t) => t.id);

{ // One word changed is one small change, whatever the size of the map.
  const t = new Table(sheetOf(node('r', 'r', {}, ...Array.from({ length: 300 }, (_, i) => node(`n${i}`, `n${i}`, {}, node(`m${i}`))))), ['ann']);
  const c = t.edit(0, title('m7', 'new'));
  assert.deepEqual(c, { by: 'ann', c: 1, seen: 0, ops: [{ k: 'set', id: 'm7', at: ['title'], v: 'new' }] });
  const was = t.who(0).sheet;
  t.edit(0, title('m8', 'new'));
  assert.equal(get(t.who(0).sheet, 'n7'), get(was, 'n7'), 'what did not change is the same object');
  assert.equal(t.edit(0, () => {}), null, 'nothing changed: nothing to send');
}
{ // The same thing changed twice: the later number. Two things of one Node: both. Two things of its task, two tags: both.
  const t = table();
  t.edit(0, title('a', 'by ann')); t.edit(1, title('a', 'by ben'));
  t.edit(0, (s) => { (get(s, 'a').formaTask as Json).status = 'done'; get(s, 'a').labels = ['x', 'y', 'ann']; });
  t.edit(1, (s) => { (get(s, 'a').formaTask as Json).rank = 'z'; get(s, 'a').labels = ['y', 'ben']; });
  t.edit(1, (s) => { get(s, 'a').customWidth = 300; });
  t.send(1); t.send(0); t.send(0); t.send(1); t.send(1);
  const a = get(t.settle(), 'a');
  assert.deepEqual([a.title, a.formaTask, a.labels, a.customWidth], ['by ann', { status: 'done', rank: 'z' }, ['y', 'ann', 'ben'], 300]);
}
{ // Before the room has said anything, the own change is in sight, also when another's comes first.
  const t = table();
  t.edit(1, title('b1', 'ben')); t.send(1);
  t.edit(0, title('a1', 'ann'));
  t.hear(0);
  assert.deepEqual([get(t.who(0).sheet, 'a1').title, get(t.who(0).sheet, 'b1').title], ['ann', 'ben']);
  assert.equal(t.who(0).hear(t.log[0]), 'had');
  assert.equal(t.who(0).hear({ ...t.log[0], n: 5 }), 'gap');
}
// A branch deleted by one, something in it changed by the other who did not know: it stays, whichever comes first.
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, drop('b')); t.edit(1, title('b12', 'Fushimi'));
  t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.equal(get(s, 'b12').title, 'Fushimi');
  assert.deepEqual([kids(s, 'r'), kids(s, 'b'), kids(s, 'b1')], [['a', 'b', 'c'], ['b1', 'b2'], ['b11', 'b12']], 'all of it, where it was');
  // Now both know, so it can be deleted.
  t.edit(0, drop('b'));
  assert.equal(find(t.settle(), 'b'), undefined);
}
// The same with a Node put into it, or with one taken out of it (then only that one stays).
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, drop('b1')); t.edit(1, (s) => { get(s, 'b11').children = { attached: [node('new')] }; });
  t.send(first); t.send(1 - first);
  assert.deepEqual(kids(t.settle(), 'b11'), ['new']);
  const u = table();
  u.edit(0, drop('b1')); u.edit(1, into('b11', 'c'));
  u.send(first); u.send(1 - first);
  const s = u.settle();
  assert.deepEqual([kids(s, 'c'), kids(s, 'b')], [['b11'], ['b2']]);
}
{ // What was deleted in two goes comes back when something in the inner one was changed.
  const t = table();
  t.edit(0, drop('b1')); t.edit(0, drop('b')); t.edit(1, title('b11', 'kept'));
  t.send(0); t.send(0); t.send(1);
  assert.deepEqual(kids(t.settle(), 'b'), ['b1', 'b2']);
}
{ // Each puts one under the other's: no ring, nothing lost.
  const t = table();
  t.edit(0, into('a', 'c')); t.edit(1, into('c', 'a'));
  const s = t.settle();
  assert.deepEqual([kids(s, 'r'), kids(s, 'c')], [['b', 'c'], ['a']]);
}
{ // New Nodes of two people at one spot stay in runs, not one by one.
  const t = table(), more = (who: string) => (s: RawSheet): void => { const a = get(s, 'a'); a.children = { attached: [...kidsOf(a, 'attached'), node(`${who}1`), node(`${who}2`)] }; };
  t.edit(0, more('p')); t.edit(1, more('q'));
  assert.deepEqual(kids(t.settle(), 'a'), ['a1', 'a2', 'a3', 'q1', 'q2', 'p1', 'p2']);
}
{ // A note box is one text: two versions of it are never mixed.
  const t = table();
  t.edit(0, (s) => { Object.assign(get(s, 'n1'), { title: 'Ann first', ...note('A note\nsecond line') }); });
  t.edit(1, (s) => { Object.assign(get(s, 'n1'), note('second line\nthird')); });
  t.send(0); t.send(1);
  const n = get(t.settle(), 'n1');
  assert.deepEqual([n.title, n.notes], ['A note', note('second line\nthird').notes]);
}
{ // Undo takes back the own change only, and not where somebody else changed the same since.
  const t = table();
  t.edit(0, (s) => { title('a1', 'ann')(s); title('a2', 'ann')(s); }); t.settle();
  t.edit(1, (s) => { title('a2', 'ben')(s); title('b2', 'ben')(s); }); t.settle();
  assert.equal(t.who(0).undo().left, 1);
  let s = t.settle();
  assert.deepEqual(['a1', 'a2', 'b2'].map((id) => get(s, id).title), ['a1', 'ben', 'ben']);
  assert.equal(t.who(0).redo().left, 0);
  s = t.settle();
  assert.deepEqual(['a1', 'a2', 'b2'].map((id) => get(s, id).title), ['ann', 'ben', 'ben']);
}
{ // Ben changed it back to what Ann had made of it, or changed it before Ann did a second time: both are his to keep.
  const t = table();
  t.edit(0, title('a1', 'one')); t.settle();
  t.edit(1, title('a1', 'ben')); t.settle();
  t.edit(0, title('a1', 'two')); t.settle();
  t.who(0).undo();
  assert.equal(get(t.settle(), 'a1').title, 'ben');
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
}
{ // Undo of new Nodes: not when somebody wrote in them. Undo of a delete: they come back, unless what they were in is gone.
  const t = table();
  t.edit(0, (s) => { get(s, 'c').children = { attached: [node('n', 'n', {}, node('m'))] }; }); t.settle();
  t.edit(1, title('m', 'ben')); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
  t.edit(0, drop('b1')); t.settle();
  t.who(0).undo();
  assert.deepEqual(kids(t.settle(), 'b1'), ['b11', 'b12']);
  t.edit(0, drop('b1')); t.settle(); t.edit(1, drop('b')); t.settle();
  assert.equal(t.who(0).undo().change, null);
}
{ // A Node put round another one: undone, the inner one goes back with what Ben did to it.
  const t = table();
  t.edit(0, (s) => { const a1 = get(s, 'a1'), a = get(s, 'a'); a.children = { attached: [node('box', 'box', {}, a1), ...kidsOf(a, 'attached').slice(1)] }; }); t.settle();
  t.edit(1, title('a1', 'ben')); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  const s = t.settle();
  assert.deepEqual([kids(s, 'a'), get(s, 'a1').title], [['a1', 'a2', 'a3'], 'ben']);
}
{ // Nodes made into words: taken back whole or not at all, or the words would be there twice.
  const words = (s: RawSheet): void => { const a = get(s, 'a'); Object.assign(a, note(kidsOf(a, 'attached').map((k) => k.title).join('\n'))); delete a.children; };
  const t = table();
  t.edit(0, words); t.settle();
  t.edit(1, (s) => { Object.assign(get(s, 'a'), note('a1\na2 and more\na3')); }); t.settle();
  assert.equal(t.who(0).undo().change, null);
  assert.deepEqual([kids(t.settle(), 'a'), get(t.who(0).sheet, 'a').notes], [[], note('a1\na2 and more\na3').notes]);
}
{ // Put or taken into a branch that comes back for it: what comes back with it is there once, and a Node taken out of it is where it was put.
  const t = table();
  t.edit(0, drop('b')); t.edit(1, into('b11', 'b2'));
  t.send(0); t.send(1);
  const s = t.settle();
  assert.deepEqual([kids(s, 'b'), kids(s, 'b1'), kids(s, 'b2')], [['b1', 'b2'], ['b12'], ['b11']]);
  const room = new Room(withFloats());
  room.do({ by: 'ann', c: 1, seen: 0, n: 1, ops: [{ k: 'del', id: 'b' }] });
  room.do({ by: 'ben', c: 1, seen: 0, n: 2, ops: [{ k: 'put', id: 'b11', f: {}, p: 'b1', l: 'attached', after: null, before: null }] });
  assert.deepEqual(room.under('b').map((x) => x.id), ['b', 'b1', 'b11', 'b12', 'b2']);
}
{ // Only what went with it comes back: not what was deleted before, which the other knew. And who knew of it brings nothing back.
  const t = table();
  t.edit(0, drop('b1')); t.settle();
  t.edit(0, drop('b')); t.edit(1, title('b2', 'ben'));
  t.send(0); t.send(1);
  assert.deepEqual(kids(t.settle(), 'b'), ['b2']);
  const room = new Room(withFloats());
  room.do({ by: 'ann', c: 1, seen: 0, n: 1, ops: [{ k: 'del', id: 'b' }] });
  room.do({ by: 'ben', c: 1, seen: 1, n: 2, ops: [{ k: 'set', id: 'b2', at: ['title'], v: 'x' }] });
  assert.ok(!room.has('b'));
}
{ // A new Node goes where it was put, also when the one before it is gone.
  const t = table();
  t.edit(1, drop('a1'));
  t.edit(0, (s) => { const a = get(s, 'a'), k = kidsOf(a, 'attached'); a.children = { attached: [k[0], node('new'), ...k.slice(1)] }; });
  t.send(1); t.send(0);
  assert.deepEqual(kids(t.settle(), 'a'), ['new', 'a2', 'a3']);
}
{ // Undo leaves alone what somebody else touched since, also when it reads or hangs as before.
  const t = table();
  t.edit(0, title('a1', 'one')); t.settle();
  t.edit(1, title('a1', 'ben')); t.settle(); t.edit(1, title('a1', 'one')); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
  t.edit(0, into('a1', 'c')); t.settle();
  t.edit(1, (s) => { get(s, 'c').children = { attached: [get(s, 'a1'), node('x'), node('y')] }; }); t.settle(); t.edit(1, into('a1', 'c')); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
  t.edit(0, (s) => { get(s, 'a').children = { attached: [...kidsOf(get(s, 'a'), 'attached'), node('n')] }; }); t.settle(); t.edit(1, into('n', 'c')); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 }, 'a new Node that Ben found a place for');
}
{ // Ben put the tags in another order, with Ann's in it: she takes hers out, and the order stays his; which she cannot take back.
  const t = table();
  t.edit(0, (s) => { get(s, 'a').labels = ['x', 'y', 'z']; }); t.settle();
  t.edit(1, (s) => { get(s, 'a').labels = ['z', 'y', 'x']; }); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.deepEqual(get(t.settle(), 'a').labels, ['y', 'x']);
  t.edit(0, (s) => { get(s, 'a').labels = ['x', 'y']; }); t.settle(); t.edit(0, (s) => { get(s, 'a').labels = ['y', 'x']; }); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.deepEqual(get(t.settle(), 'a').labels, ['x', 'y']);
  t.who(0).redo(); t.settle(); t.edit(1, (s) => { get(s, 'a').labels = ['x', 'y']; }); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
}
{ // A new edit after an undo: nothing to do again. A change of this device from another day is not the one that waits.
  const t = table(), ann = t.who(0);
  t.edit(0, title('a1', 'one')); ann.undo();
  assert.ok(ann.canRedo);
  t.edit(0, title('a2', 'two'));
  assert.ok(!ann.canRedo && ann.unsent.length === 3);
  ann.hear({ by: 'ann', c: 50, seen: 0, n: 1, ops: [{ k: 'set', id: 'a3', at: ['title'], v: 'old' }] });
  assert.deepEqual([ann.unsent.length, get(ann.sheet, 'a2').title, get(ann.sheet, 'a3').title], [3, 'two', 'old']);
}
// ---------------------------------------------------------------- lines and Boundaries go and come with their Nodes

const lines = (s: RawSheet): string[] => linesOf(s).map((l) => `${l.id} ${l.end1Id}-${l.end2Id}${l.title ? ` ${l.title}` : ''}`);
const line = (id: string, a: string, b: string) => (s: RawSheet): void => { s.relationships = [...linesOf(s), { id, end1Id: a, end2Id: b }]; };
const members = (s: RawSheet, id: string): unknown => { const l = get(s, id).boundaries as Json[] | undefined; return l?.map((e) => [e.id, [...(e.formaIds as string[])].sort()]); };
const add = (id: string, p: string) => (s: RawSheet): void => { const t = get(s, p); t.children = { ...t.children, attached: [...kidsOf(t, 'attached'), node(id)] }; };

// A branch that stays, or comes back, has its lines and is in its Boundary; whoever was first.
for (const first of [0, 1]) for (const what of ['b2', 'b']) {
  const t = table();
  t.edit(0, drop(what)); t.edit(1, title('b2', 'ben'));
  assert.deepEqual([lines(t.who(0).sheet), what === 'b' ? null : members(t.who(0).sheet, 'b')], [[], what === 'b' ? null : [['f1', ['b1']]]]);
  t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.deepEqual([lines(s), members(s, 'b')], [['l1 a1-b2 then'], [['f1', ['b1', 'b2']]]], `${what}, ${first} first`);
}
// Also the Boundary that went with the last Node in it.
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, (s) => { drop('b1')(s); drop('b2')(s); }); t.edit(1, title('b2', 'ben'));
  assert.equal(members(t.who(0).sheet, 'b'), undefined);
  t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.deepEqual([kids(s, 'b'), members(s, 'b'), lines(s)], [['b2'], [['f1', ['b2']]], ['l1 a1-b2 then']]);
}
// A line drawn to a Node, or to a Boundary in a branch, that another deletes meanwhile: it stays, for it was used.
for (const first of [0, 1]) for (const end of ['b12', 'f1']) {
  const t = table();
  t.edit(0, drop('b')); t.edit(1, line('l2', 'c', end));
  t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.deepEqual([kids(s, 'b'), lines(s)], [['b1', 'b2'], first === 0 ? ['l2 c-' + end, 'l1 a1-b2 then'] : ['l1 a1-b2 then', 'l2 c-' + end]]);
}
{ // Words on a line that went with its Node: both are there again. Its other end put elsewhere: only the line is.
  const t = table();
  t.edit(0, drop('a1')); t.edit(1, (s) => { linesOf(s)[0].title = 'ben'; }); t.send(0); t.send(1);
  assert.deepEqual([lines(t.settle()), kids(t.who(0).sheet, 'a')], [['l1 a1-b2 ben'], ['a1', 'a2', 'a3']]);
  t.edit(0, drop('a1')); t.edit(1, (s) => { linesOf(s)[0].end1Id = 'c'; }); t.send(0); t.send(1);
  assert.deepEqual([lines(t.settle()), kids(t.who(0).sheet, 'a')], [['l1 c-b2 ben'], ['a2', 'a3']]);
}
{ // A line taken away is no use of its ends, and does not come back with them.
  const t = table();
  t.edit(0, drop('a1')); t.edit(1, (s) => { delete s.relationships; }); t.edit(1, title('a1', 'ben')); t.send(0); t.send(1); t.send(1);
  assert.deepEqual([lines(t.settle()), kids(t.who(0).sheet, 'a')], [[], ['a1', 'a2', 'a3']]);
  t.edit(0, line('l3', 'c', 'a2')); t.settle();
  t.edit(1, (s) => { delete s.relationships; }); t.edit(0, drop('a2')); t.send(1); t.send(0);
  assert.equal(find(t.settle(), 'a2'), undefined);
}
// A line that is at a Boundary goes and comes with it.
for (const what of [['b'], ['b1', 'b2']]) {
  const t = table();
  t.edit(1, line('l2', 'c', 'f1')); t.settle();
  t.edit(0, (s) => what.forEach((id) => drop(id)(s))); t.edit(1, title('b2', 'ben'));
  assert.deepEqual(lines(t.who(0).sheet), []);
  t.send(1); t.send(0);
  assert.deepEqual(lines(t.settle()), ['l1 a1-b2 then', 'l2 c-f1']);
}
{ // A new Boundary with a line to it is taken back, and the line with it: nothing is left alone.
  const t = table();
  t.edit(0, (s) => { get(s, 'a').boundaries = [{ id: 'g', formaIds: ['a2'] }]; line('l2', 'c', 'g')(s); }); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.deepEqual(lines(t.settle()), ['l1 a1-b2 then']);
}
{ // The Node of a summary put elsewhere, or deleted, and nobody took the summary away: it is none, and a line to it neither.
  const t = table();
  let i = 0;
  t.edit(0, (s) => { addSummaries(s.rootTopic, ['a1', 'a2'], 'Both', () => `sum${i++}`); }); t.settle();
  const a = get(t.who(0).sheet, 'a'), e = (a.summaries as Json[])[0], id = e.topicId as string;
  t.edit(0, line('l2', 'c', e.id as string)); t.settle();
  t.edit(0, into(id, 'c'));
  assert.deepEqual([get(t.settle(), 'a').summaries, lines(t.who(0).sheet), kids(t.who(0).sheet, 'c')], [undefined, ['l1 a1-b2 then'], [id]]);
  t.edit(0, (x) => { get(x, 'c').children = { attached: [node('n', 'n', { summaries: [{ id: 'q', topicId: id, formaIds: ['m'] }] }, node('m'))] }; });
  assert.equal(get(t.settle(), 'n').summaries, undefined);
}
{ // A Boundary taken away does not come back with its Nodes, and one round a Node that is not there is round nothing.
  const t = table();
  t.edit(0, (s) => { drop('b1')(s); drop('b2')(s); }); t.edit(1, (s) => { delete get(s, 'b').boundaries; }); t.edit(1, title('b2', 'ben'));
  t.send(0); t.send(1); t.send(1);
  assert.deepEqual([kids(t.settle(), 'b'), members(t.who(0).sheet, 'b')], [['b2'], undefined]);
  const u = table();
  u.edit(0, into('b2', 'c')); u.settle(); u.edit(1, into('b2', 'a')); u.settle();
  u.who(1).hear({ by: 'x', c: 1, seen: 2, n: 3, ops: [{ k: 'set', id: 'b', at: ['boundaries', 'f1', 'formaIds', 'b2'], v: true }] });
  assert.deepEqual(members(u.who(1).sheet, 'b'), [['f1', ['b1']]]);
}
{ // A line said anew with other ends while an end of the old one was away: it is there once.
  const room = new Room(withFloats()), l1 = { id: 'l1', end1Id: 'c', end2Id: 'b2' };
  room.do({ by: 'ann', c: 1, seen: 0, n: 1, ops: [{ k: 'del', id: 'a1' }] });
  room.do({ by: 'ben', c: 1, seen: 0, n: 2, ops: [{ k: 'set', id: '', at: ['relationships', 'l1'], v: l1 }] });
  room.do({ by: 'ben', c: 2, seen: 0, n: 3, ops: [{ k: 'set', id: 'a1', at: ['title'], v: 'ben' }] });
  assert.deepEqual(room.sheet.relationships, [l1]);
}
// The Node of a summary deleted by one and changed by the other: the summary is there with it, whoever was first.
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, (s) => { addSummaries(s.rootTopic, ['a1', 'a2'], 'Both', () => 'sum'); }); t.settle();
  const s0 = t.who(0).sheet, id = kidsOf(get(s0, 'a'), 'summary')[0].id;
  t.edit(0, drop(id)); t.edit(1, title(id, 'ben'));
  t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.equal(get(s, id).title, 'ben');
  assert.deepEqual((get(s, 'a').summaries as Json[]).map((e) => [e.topicId, e.formaIds]), [[id, ['a1', 'a2']]]);
}
// A tag, or a line, taken away and put back where it was: the one that somebody else added meanwhile stays, whether it was heard of or not.
for (const heard of [true, false]) {
  const t = table();
  t.edit(0, (s) => { get(s, 'a').labels = ['y']; }); t.edit(0, drop('a1')); t.settle();
  t.edit(1, (s) => { get(s, 'a').labels = ['y', 'z']; line('l2', 'c', 'a2')(s); });
  if (heard) t.settle(); else t.send(1);
  assert.deepEqual([t.who(0).undo().left, t.who(0).undo().left], [0, 0]);
  const s = t.settle();
  assert.deepEqual([get(s, 'a').labels, lines(s).sort(), kids(s, 'a')], [['x', 'y', 'z'], ['l1 a1-b2 then', 'l2 c-a2'], ['a1', 'a2', 'a3']]);
}
// Two people take away what a summary is about, each a half: its words are a plain Node, as when one does it. Also a new one about what is gone.
for (const how of [drop, (id: string) => into(id, 'c')]) {
  const t = table();
  let i = 0;
  t.edit(0, (s) => { addSummaries(s.rootTopic, ['a1', 'a2'], 'Both', () => `sum${i++}`); }); t.settle();
  t.edit(0, how('a1')); t.edit(1, how('a2'));
  const s = t.settle(), a = get(s, 'a'), both = kidsOf(a, 'attached').find((x) => x.title === 'Both');
  assert.deepEqual([a.summaries, kidsOf(a, 'summary'), (both!.formaTask as Json).kind], [undefined, [], 'reference']);
  assert.equal(t.who(1).undo().left, 0);
  const back = get(t.settle(), 'a');
  assert.deepEqual([kidsOf(back, 'summary').map((x) => x.title), (back.summaries as Json[])[0].formaIds], [['Both'], ['a2']]);
}
for (const first of [0, 1]) {
  const t = table();
  let i = 0;
  t.edit(0, (s) => { addSummaries(s.rootTopic, ['a1'], 'One', () => `sum${i++}`); }); t.edit(1, drop('a1'));
  t.send(first); t.send(1 - first);
  const a = get(t.settle(), 'a');
  assert.deepEqual([a.summaries, kidsOf(a, 'attached').map((x) => x.title)], [undefined, ['a2', 'a3', 'One']]);
}
// A Boundary that went with its Nodes, while somebody named it or put a Node in it: it comes back with them, and says that.
for (const first of [0, 1]) for (const more of [false, true]) {
  const t = table();
  t.edit(0, (s) => { drop('b1')(s); drop('b2')(s); });
  t.edit(1, (s) => { const b = get(s, 'b'), f = (b.boundaries as Json[])[0]; f.title = 'Nara'; if (more) { add('b3', 'b')(s); f.formaIds = ['b1', 'b2', 'b3']; } });
  if (!more) t.edit(1, title('b2', 'ben'));
  for (const i of [first, 1 - first]) while (t.send(i));
  const s = t.settle();
  assert.deepEqual([kids(s, 'b'), members(s, 'b'), (get(s, 'b').boundaries as Json[])[0].title], more ? [['b3'], [['f1', ['b3']]], 'Nara'] : [['b2'], [['f1', ['b2']]], 'Nara']);
}
{ // A Node in no summary, however it came to that, is a plain one. A tag after one that is gone is the last.
  const room = new Room(withFloats()), op = (...ops: Op[]): void => room.do({ by: 'x', c: 1, seen: room.n, n: room.n + 1, ops });
  op({ k: 'put', id: 's1', f: {}, p: 'a', l: 'summary', after: null, before: null });
  assert.deepEqual(kids(room.sheet, 'a'), ['a1', 'a2', 'a3', 's1']);
  op({ k: 'put', id: 's2', f: {}, p: 'a', l: 'summary', after: null, before: null }, { k: 'set', id: 'a', at: ['summaries', 'e'], v: { id: 'e', topicId: 's2', formaIds: ['a1'] } });
  op({ k: 'set', id: '', at: ['relationships', 'l5'], v: { id: 'l5', end1Id: 'c', end2Id: 'e' } });
  assert.deepEqual([kidsOf(get(room.sheet, 'a'), 'summary').length, lines(room.sheet).length], [1, 2]);
  op({ k: 'set', id: 'a', at: ['summaries', 'e', 'formaIds', 'a1'] });
  assert.deepEqual([kids(room.sheet, 'a'), lines(room.sheet)], [['a1', 'a2', 'a3', 's1', 's2'], ['l1 a1-b2 then']]);
  op({ k: 'set', id: 'a', at: ['labels', 'w'], v: true, after: 'gone' }, { k: 'set', id: 'a', at: ['labels', 'v'], v: true, after: 'x' });
  assert.deepEqual(get(room.sheet, 'a').labels, ['x', 'v', 'y', 'w']);
}
{ // Two people drew a line to one Node: each of them used it.
  const t = table();
  t.edit(0, add('n', 'c')); t.settle(); t.edit(1, line('l2', 'a', 'n')); t.settle(); t.edit(0, line('l3', 'b', 'n')); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
  assert.deepEqual(lines(t.settle()), ['l1 a1-b2 then', 'l2 a-n']);
  const u = table();
  u.edit(1, line('l2', 'a', 'c')); u.edit(0, line('l3', 'b', 'c')); u.edit(0, drop('c')); u.send(1); u.send(0); u.send(0);
  assert.deepEqual([kids(u.settle(), 'r'), lines(u.who(0).sheet)], [['a', 'b', 'c'], ['l1 a1-b2 then', 'l2 a-c', 'l3 b-c']]);
}
// A line at a Boundary that is there again because of a Node put in it.
for (const first of [0, 1]) {
  const t = table();
  t.edit(1, line('l2', 'c', 'f1')); t.settle();
  t.edit(0, (s) => { drop('b1')(s); drop('b2')(s); }); t.edit(1, (s) => { add('b3', 'b')(s); (get(s, 'b').boundaries as Json[])[0].formaIds = ['b1', 'b2', 'b3']; });
  t.send(first); t.send(1 - first);
  assert.deepEqual([members(t.settle(), 'b'), lines(t.who(0).sheet)], [[['f1', ['b3']]], ['l2 c-f1']]);
}
// A Boundary that two people emptied, or a new one round what is gone, goes with its lines.
for (const first of [0, 1]) {
  const t = table();
  t.edit(1, line('l2', 'c', 'f1')); t.settle();
  t.edit(0, into('b1', 'c')); t.edit(1, into('b2', 'c')); t.send(first); t.send(1 - first);
  assert.deepEqual([members(t.settle(), 'b'), lines(t.who(0).sheet)], [undefined, ['l1 a1-b2 then']]);
  const u = table();
  u.edit(0, (s) => { get(s, 'a').boundaries = [{ id: 'g', formaIds: ['a1', 'a2'] }]; line('l3', 'c', 'g')(s); }); u.edit(1, (s) => { drop('a1')(s); drop('a2')(s); }); u.send(first); u.send(1 - first);
  assert.deepEqual([members(u.settle(), 'a'), lines(u.who(0).sheet)], [undefined, []]);
}
// Taken out of a branch that is deleted, and out of its Boundary with that: the branch goes all the same.
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, drop('b')); t.edit(1, into('b2', 'c')); t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.deepEqual([kids(s, 'r'), kids(s, 'c'), lines(s)], [['a', 'c'], ['b2'], ['l1 a1-b2 then']]);
}
{ // Deleted and back: what somebody else did to it before is still known.
  const t = table();
  t.edit(0, add('n', 'c')); t.settle(); t.edit(1, line('l2', 'a', 'n')); t.settle(); t.edit(0, drop('n')); t.settle();
  assert.equal(t.who(0).undo().left, 0); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
  assert.deepEqual(lines(t.settle()), ['l1 a1-b2 then', 'l2 a-n']);
}
// Two people each delete one end of a line, and one Node of a Boundary each, and both take it back: all is there.
for (const [mine, his] of [['b2', 'a1'], ['b2', 'b1']]) for (const back of [[0, 1], [1, 0]]) {
  const t = table(), was = text(t.who(0).sheet);
  t.edit(0, drop(mine)); t.settle(); t.edit(1, drop(his)); t.settle();
  for (const i of back) { t.who(i).undo(); t.settle(); }
  assert.equal(text(t.who(0).sheet), was, `${mine} and ${his}`);
}
// The name of a view box follows its branch: that is no change of the box.
for (const first of [0, 1]) {
  const t = table(), named = (name: string) => (s: RawSheet): void => { title('b', name)(s); title('v', `${name} · Kanban view`)(s); };
  t.edit(0, (s) => { s.rootTopic.children!.detached = [...kidsOf(s.rootTopic, 'detached'), node('v', 'Days · Kanban view', { formaView: { of: 'b', look: 'kanban' }, position: { x: 0, y: 0 } })]; }); t.settle();
  t.edit(1, named('Tour')); t.settle();
  assert.equal(get(t.who(0).sheet, 'v').title, 'Tour · Kanban view');
  t.edit(0, drop('v')); t.edit(1, named('Trip')); t.send(first); t.send(1 - first);
  assert.deepEqual([find(t.settle(), 'v'), get(t.who(0).sheet, 'b').title], [undefined, 'Trip']);
}
// What was changed in a branch that another one had just deleted: undo takes back the change, and never the branch.
{
  const edits: [string, (s: RawSheet) => void, (s: RawSheet) => void][] = [
    ['title', title('b1', 'X'), () => {}], ['new', add('n', 'b1'), () => {}], ['line', line('l2', 'c', 'b11'), () => {}],
    ['moved in', into('a1', 'b1'), () => {}], ['moved out', into('b11', 'c'), (s) => { drop('b')(s); add('b11', 'c')(s); }],
  ];
  for (const [what, how, end] of edits) for (const first of [0, 1]) {
    const t = table(), want = withFloats();
    t.edit(0, how); t.edit(1, drop('b')); t.send(first); t.send(1 - first); t.settle();
    t.who(0).undo();
    if (what === 'moved out') { const was = clone(want); end(want); settle(want, was); }
    assert.equal(text(t.settle()), text(want), `${what}, ${first} first`);
  }
}
// What each did to another line without an id, or to the order of a list, does not undo what the other did.
for (const first of [0, 1]) {
  const s0 = withFloats(), run = (a: (s: RawSheet) => void, b: (s: RawSheet) => void): RawSheet => { const t = new Table(clone(s0), ['ann', 'ben']); t.edit(0, a); t.edit(1, b); t.send(first); t.send(1 - first); return t.settle(); };
  s0.relationships = [{ end1Id: 'a', end2Id: 'b' }, { end1Id: 'b', end2Id: 'c' }];
  const words = (s: RawSheet): string[] => linesOf(s).map((l) => `${String(l.end1Id)}-${String(l.end2Id)} ${String(l.title)}`).sort();
  const name = (i: number, to: string) => (s: RawSheet): void => { linesOf(s)[i].title = to; };
  assert.deepEqual(words(run(name(0, 'ANN'), name(1, 'BEN'))), ['a-b ANN', 'b-c BEN']);
  assert.deepEqual(words(run((s) => { s.relationships = linesOf(s).slice(1); }, name(1, 'BEN'))), ['b-c BEN']);
  const kept = run(drop('a'), name(0, 'BEN'));
  assert.deepEqual([words(kept), find(kept, 'a')?.title], [['a-b BEN', 'b-c undefined'], 'Food']);
  const tags = run((s) => { get(s, 'a').labels = ['y', 'x', 'ann']; }, (s) => { get(s, 'a').labels = ['y', 'x', 'ben']; });
  assert.deepEqual([...(get(tags, 'a').labels as string[])].sort(), ['ann', 'ben', 'x', 'y']);
}
const boxed = (s: RawSheet): void => { const b = get(s, 'b'); b.children = { attached: [node('box', 'box', {}, ...kidsOf(b, 'attached'))] }; };
{ // A new Node round what is in a Boundary, taken back, and done again after somebody named the Boundary: it has that name.
  const t = table();
  t.edit(0, boxed); t.settle(); t.who(0).undo(); t.settle();
  t.edit(1, (s) => { (get(s, 'b').boundaries as Json[])[0].title = 'Nara'; }); t.settle();
  assert.equal(t.who(0).redo().left, 0);
  assert.deepEqual((get(t.settle(), 'box').boundaries as Json[]).map((e) => e.title), ['Nara']);
}
{ // The same new Node, by one who did not know that the Boundary was taken away: it is there with it, and so is the line drawn to it.
  const t = table();
  t.edit(1, (s) => { delete get(s, 'b').boundaries; }); t.edit(0, line('l2', 'c', 'f1')); t.edit(0, boxed); t.send(1); t.send(0); t.send(0);
  const s = t.settle();
  assert.deepEqual([bracketsOn(get(s, 'box')), lines(s).sort()], [['f1'], ['l1 a1-b2 then', 'l2 c-f1']]);
}
{ // A new view of a branch is taken back, also when somebody named the branch, and the view with it, since.
  const t = table();
  t.edit(0, (s) => { s.rootTopic.children!.detached = [...kidsOf(s.rootTopic, 'detached'), node('v', 'Days', { formaView: { of: 'b' } })]; }); t.settle();
  t.edit(1, (s) => { title('b', 'new')(s); title('v', 'new')(s); }); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.equal(find(t.settle(), 'v'), undefined);
}
{ // The room did not take a change (too big, or not allowed): it and all after it are gone here, with their steps, and the next one says that it knows.
  const s = withFloats(), ann = new Mine(new Room(s), 'ann');
  const one = (how: (s: RawSheet) => void): Change => { const x = clone(ann.sheet); how(x); return ann.edit(x)!; };
  const first = one(title('a1', 'first')), no = one(title('a2', 'refused'));
  ann.undo(); one(title('b2', 'Y')); one(title('b2', 'Z')); ann.undo();
  ann.hear({ ...first, n: 1 });
  ann.refuse(no.c);
  assert.deepEqual([ann.unsent.length, get(ann.sheet, 'a1').title, text(ann.sheet).includes('refused'), ann.canRedo], [0, 'first', false, false]);
  const next = one(title('a3', 'next'));
  assert.deepEqual([no.prev, next.prev, next.c > no.c + 4], [first.c, first.c, true]);
  ann.undo(); ann.undo();
  assert.deepEqual([text(ann.sheet), ann.canUndo], [text(s), false]);
  // (Said of one that is gone already, as when two were on their way: nothing.)
  ann.refuse(no.c + 1);
  assert.equal(ann.unsent.length, 3);
}
{ // One that waits before the refused one stays. A refused undo: what it took back is in sight again, and can be taken back. A refused redo: it can be done again.
  const s = withFloats(), ann = new Mine(new Room(s), 'ann');
  const one = (how: (s: RawSheet) => void): Change => { const x = clone(ann.sheet); how(x); return ann.edit(x)!; };
  const x = one(title('a1', 'X')); ann.refuse(ann.undo().change!.c);
  assert.deepEqual([ann.unsent, get(ann.sheet, 'a1').title, ann.canUndo, ann.canRedo], [[x], 'X', true, false]);
  ann.hear({ ...x, n: 1 }); ann.hear({ ...ann.undo().change!, n: 2 });
  ann.refuse(ann.redo().change!.c);
  assert.deepEqual([get(ann.sheet, 'a1').title, ann.canUndo, ann.canRedo], ['a1', false, true]);
  ann.redo();
  assert.equal(get(ann.sheet, 'a1').title, 'X');
}
{ // A room that leaves one out all the same: the map here is the room's.
  const s = withFloats(), ann = new Mine(new Room(s), 'ann'), other = new Room(s);
  const one = (how: (s: RawSheet) => void): Change => { const x = clone(ann.sheet); how(x); return ann.edit(x)!; };
  one(title('a1', 'left out')); const c = { ...one(title('a2', 'taken')), n: 1 }; one(title('a3', 'after'));
  assert.equal(ann.hear(c), 'done'); other.do(c);
  assert.deepEqual([ann.unsent.length, text(ann.sheet), ann.canUndo, one(title('a1', 'x')).prev], [0, text(other.sheet), false, 2]);
}
{ // An undo of what waited while somebody else's change came: back to what that one wrote, also when the undo was refused in between.
  const s = withFloats(), ann = new Mine(new Room(s), 'ann'), x0 = clone(ann.sheet);
  title('a1', 'X')(x0); const x = ann.edit(x0)!, u = ann.undo().change!;
  ann.hear({ by: 'ben', c: 1, seen: 0, n: 1, ops: [{ k: 'set', id: 'a1', at: ['title'], v: 'ben' }] }); ann.hear({ ...x, n: 2 }); ann.refuse(u.c);
  assert.equal(get(ann.sheet, 'a1').title, 'X');
  ann.undo();
  assert.equal(get(ann.sheet, 'a1').title, 'ben');
}
{ // Nodes under each other without end, or a value like that: up to there and no further, and what is there still works.
  const s = withFloats(), room = new Room(s), put = (i: number, p: string): Op => ({ k: 'put', id: `d${i}`, f: {}, p, l: 'attached', after: null, before: null }), ann = new Mine(new Room(s), 'ann');
  let deep: unknown = 1;
  for (let i = 0; i < 5000; i++) deep = [deep];
  const cs: Numbered[] = [Array.from({ length: 3000 }, (_, i) => put(i, i ? `d${i - 1}` : 'c')), Array.from({ length: 150 }, (_, i) => put(i + 5000, i ? `d${i + 4999}` : 'a')), [{ k: 'move', id: 'd5000', p: 'd100', l: 'attached', after: null, before: null } as Op], [{ k: 'set', id: 'a', at: ['x'], v: deep } as Op], [{ k: 'move', id: 'd5100', p: 'd100', l: 'attached', after: null, before: null } as Op]]
    .map((ops, i) => ({ by: 'eve', c: i + 1, seen: i, n: i + 1, ops }));
  for (const c of cs) { room.do(c); ann.hear(c); }
  assert.equal(text(room.sheet), text(ann.sheet));
  assert.deepEqual([room.has('d197'), room.has('d198'), room.placeOf('d5000')!.p, room.placeOf('d5100')!.p, room.topic('a')!.x], [true, false, 'a', 'd100', undefined]);
  // Deleted, and what it was in goes deep meanwhile: it is back, under the central Node.
  const two = new Room(s);
  [cs[0].ops.slice(0, 150), [put(6000, 'b')], Array.from({ length: 100 }, (_, i) => put(i + 7000, i ? `d${i + 6999}` : 'd6000')), [{ k: 'del', id: 'd7000' } as Op], [{ k: 'move', id: 'd6000', p: 'd140', l: 'attached', after: null, before: null } as Op]]
    .forEach((ops, i) => two.do({ by: 'eve', c: i + 1, seen: i, n: i + 1, ops }));
  two.do({ by: 'ann', c: 1, seen: 3, n: 6, ops: [{ k: 'set', id: 'd7099', at: ['title'], v: 'kept' }] });
  assert.deepEqual([two.placeOf('d6000')!.p, two.placeOf('d7000')!.p, two.topic('d7099')!.title], ['d140', 'r', 'kept']);
}
// A Node is put in a Boundary, or taken out of one, while somebody deletes it and then takes that back: in it, or out of it, whoever was first.
for (const first of [0, 1]) for (const [gone, how, want] of [
  [['b3'], (s: RawSheet): void => { (get(s, 'b').boundaries as Json[])[0].formaIds = ['b1', 'b2', 'b3']; }, ['b1', 'b2', 'b3']],
  [['b1', 'b2'], (s: RawSheet): void => { (get(s, 'b').boundaries as Json[])[0].formaIds = ['b1']; }, ['b1']],
  [['b3', 'b1', 'b2'], (s: RawSheet): void => { (get(s, 'b').boundaries as Json[])[0].formaIds = ['b1', 'b2', 'b3']; }, ['b1', 'b2', 'b3']],
  [['b2'], (s: RawSheet): void => { (get(s, 'b').boundaries as Json[])[0].formaIds = ['b1']; }, ['b1']],
] as [string[], (s: RawSheet) => void, string[]][]) {
  const s0 = withFloats();
  add('b3', 'b')(s0);
  const t = new Table(s0, ['ann', 'ben']);
  t.edit(0, (s) => gone.forEach((id) => drop(id)(s))); t.edit(1, how);
  t.send(first); t.send(1 - first); t.settle();
  t.who(0).undo();
  const s = t.settle();
  assert.deepEqual([[...kids(s, 'b')].sort(), members(s, 'b')], [['b1', 'b2', 'b3'], [['f1', want]]], `${first} first, ${gone}`);
}
// Two delete the same branch, or one a Node in it: it is gone for both, and somebody can always bring all of it back.
for (const first of [0, 1]) for (const id of ['b', 'b1']) {
  const t = table();
  t.edit(0, drop('b')); t.edit(1, drop(id)); t.send(first); t.send(1 - first);
  assert.equal(find(t.settle(), 'b'), undefined);
  t.who(0).undo(); t.settle(); t.who(1).undo();
  const s = t.settle();
  assert.deepEqual([kids(s, 'b'), kids(s, 'b1')], [['b1', 'b2'], ['b11', 'b12']], `${first} first, ${id}`);
}
{ // A delete that did nothing, for somebody had changed something in it: undo goes on to the step before it.
  const t = table();
  t.edit(1, title('b2', 'ben')); t.send(1); t.edit(0, title('c', 'ann')); t.edit(0, drop('b')); t.settle();
  t.who(0).undo();
  assert.deepEqual([get(t.settle(), 'c').title, t.who(0).canUndo], ['c', false]);
  t.edit(1, title('b2', 'again')); t.send(1); t.edit(0, drop('b')); t.settle();
  assert.equal(t.who(0).canUndo, false);
}
{ // The text of a note box is taken back whole, or not at all: also when somebody put a Node under it since.
  const t = table();
  t.edit(0, (s) => { Object.assign(get(s, 'n1'), { title: 'New', ...note('A note\nsecond line') }); }); t.settle();
  t.edit(1, add('kid', 'n1')); t.edit(1, (s) => { Object.assign(get(s, 'n1'), note('A note\nsecond line!')); }); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 2 });
}
// All that came while the line was cut, at once or one by one: the same, also for the undo.
for (let seed = FROM; seed < FROM + N / 4; seed++) {
  const d = dice(seed + 19e6), s = withFloats(), people = [0, 1].map(() => new Mine(new Room(s), 'ann')), ben = new Mine(new Room(s), 'ben'), log: Numbered[] = [];
  let i = 0;
  const say = (c: Change | null): void => { if (c) log.push({ ...clone(c), n: log.length + 1 }); };
  const both = (how: number): void => { const was = i; for (const p of people) { i = was; const x = clone(p.sheet); change(x, dice(how), () => `x${i++}`, null, 6); p.edit(x); } };
  // (What they take back has its number: an undo of something that waits is made anew as more is known, so it may come out otherwise.)
  for (let k = 0; k < 3; k++) { both(d.upTo(1e9)); const c = people[0].unsent[0]; if (c) { say(c); for (const p of [...people, ben]) p.hear(clone(log[log.length - 1])); } }
  for (let k = d.upTo(3); k > 0; k--) for (const p of people) p.undo();
  for (let k = 0; k < 3; k++) both(d.upTo(1e9));
  const known = log.length;
  let mine = 0;
  for (let k = 0; k < 8; k++) {
    if (d.rnd() < 0.5) { const x = clone(ben.sheet); change(x, d, () => `y${i++}`, null, 6); say(ben.edit(x)); } else say(people[0].ready[mine++] ?? null);
    ben.hear(...log);
  }
  for (const c of clone(log.slice(known))) assert.equal(people[0].hear(c), 'done');
  assert.equal(people[1].hear(...clone(log)), log.length > known ? 'done' : 'had');
  for (let k = 0; k < 9; k++) {
    assert.equal(text(people[1].sheet), text(people[0].sheet), `at once, seed ${seed}`);
    assert.deepEqual([people[1].canUndo, people[1].canRedo], [people[0].canUndo, people[0].canRedo], `at once, seed ${seed}`);
    const a = people[0].undo(), b = people[1].undo();
    assert.equal(b.left, a.left, `at once, seed ${seed}`);
  }
}
// A Boundary round a Node that somebody else put elsewhere just before: not round that one, also when it is put back.
for (const first of [0, 1]) {
  const t = table();
  t.edit(1, into('a2', 'c')); t.edit(0, (s) => { get(s, 'a').boundaries = [{ id: 'g', formaIds: ['a1', 'a2'] }]; }); t.send(first); t.send(1 - first);
  assert.deepEqual(members(t.settle(), 'a'), [['g', ['a1']]]);
  t.edit(1, into('a2', 'a'));
  assert.deepEqual(members(t.settle(), 'a'), [['g', ['a1']]]);
}
// An edit taken back before the network answered: what somebody else wrote there first is there again, also after a redo and one more undo, and for a Node put elsewhere.
for (const times of [1, 3]) {
  const t = table();
  t.edit(1, title('a1', 'BEN')); t.edit(1, into('b1', 'c')); t.send(1); t.send(1);
  t.edit(0, (s) => { title('a1', 'X')(s); into('b1', 'a')(s); });
  for (let k = 0; k < times; k++) { if (k % 2) t.who(0).redo(); else t.who(0).undo(); }
  t.edit(0, title('a2', 'after'));
  assert.deepEqual([t.who(0).ready.length, t.who(0).unsent.length], [1, times + 2]);
  const s = t.settle();
  assert.deepEqual([get(s, 'a1').title, kids(s, 'c'), kids(s, 'a'), get(s, 'a2').title], ['BEN', ['b1'], ['a1', 'a2', 'a3'], 'after']);
  assert.deepEqual(t.log.map((c) => [c.by, c.prev]), [['ben', undefined], ['ben', 1], ['ann', undefined], ...Array.from({ length: times + 1 }, (_, i) => ['ann', i + 1])]);
}
{ // A Boundary taken away and taken back, while one of its Nodes went elsewhere: it is there, round the other one.
  const t = table();
  t.edit(0, (s) => { delete get(s, 'b').boundaries; }); t.settle(); t.edit(1, into('b2', 'c')); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.deepEqual([members(t.settle(), 'b'), (get(t.who(0).sheet, 'b').boundaries as Json[])[0].title], [[['f1', ['b1']]], 'Kyoto']);
}
// A new Boundary, Node or summary is not taken back when that would take away what somebody else did to it or to what goes with it.
for (const [mine, his] of [
  [(s: RawSheet): void => { get(s, 'a').boundaries = [{ id: 'g', formaIds: ['a1'] }]; }, line('l2', 'c', 'g')],
  [add('n', 'a'), (s: RawSheet): void => { get(s, 'a').boundaries = [{ id: 'g', title: 'BEN', formaIds: ['n'] }]; }],
  [(s: RawSheet): void => { addSummaries(s.rootTopic, ['a1', 'a2'], 'Both', () => 'sum'); }, (s: RawSheet): void => { (get(s, 'a').summaries as Json[])[0].formaIds = ['a1', 'a2', 'a3']; }],
  [(s: RawSheet): void => { addSummaries(s.rootTopic, ['a1', 'a2'], 'Both', (() => { let k = 0; return () => `s${k++}`; })()); }, (s: RawSheet): void => { line('l2', 'c', bracketsOn(get(s, 'a'))[0])(s); }],
] as [(s: RawSheet) => void, (s: RawSheet) => void][]) {
  const t = table();
  t.edit(0, mine); t.settle(); t.edit(1, his);
  const was = text(t.settle()), { left } = t.who(0).undo();
  assert.ok(left > 0);
  assert.equal(text(t.settle()), was);
}
{ // New words on a line keep its Node, also when the one who deletes that changed something else of the line.
  const t = table();
  t.edit(1, (s) => { linesOf(s)[0].title = 'BEN words'; }); t.send(1);
  t.edit(0, (s) => { linesOf(s)[0].formaLine = { color: 1 }; }); t.edit(0, drop('b2'));
  assert.deepEqual(lines(t.settle()), ['l1 a1-b2 BEN words']);
}
{ // Deleted, and put back in part: what somebody wrote in the rest, not knowing, brings that back too.
  const t = table();
  t.edit(1, title('b12', 'WORDS'));
  const b = clone(get(t.who(0).sheet, 'b'));
  t.edit(0, drop('b')); b.children = { attached: [node('b1')] };
  t.edit(0, (s) => { s.rootTopic.children!.attached!.push(b); });
  t.send(0); t.send(0); t.send(1);
  const s = t.settle();
  assert.deepEqual([kids(s, 'b'), kids(s, 'b1'), get(s, 'b12').title], [['b1'], ['b12'], 'WORDS']);
}
// Put back with other words: who deletes it and did not see those, does not. Put back as it was: it goes.
for (const words of [true, false]) {
  const t = table(), a1 = clone(get(t.who(0).sheet, 'a1'));
  t.edit(1, drop('a1')); t.edit(0, drop('a1')); t.edit(0, (s) => { const l = [...kidsOf(get(s, 'a'), 'attached')]; l.unshift(words ? { ...a1, title: 'NEW' } : a1); get(s, 'a').children = { attached: l }; });
  t.send(0); t.send(0); t.send(1);
  assert.equal(find(t.settle(), 'a1')?.title, words ? 'NEW' : undefined);
}
{ // Each one deleted out of the next, thousands: a change in the first brings back what it can, and nothing stops.
  const room = new Room(withFloats()), at = { l: 'attached', after: null, before: null } as const;
  const ops = Array.from({ length: 4000 }, (_, i): Op[] => [{ k: 'put', id: `x${i}`, f: {}, p: 'r', ...at }, ...(i ? [{ k: 'move', id: `x${i - 1}`, p: `x${i}`, ...at }, { k: 'del', id: `x${i - 1}` }] as Op[] : [])]).flat();
  room.do({ by: 'eve', c: 1, seen: 0, n: 1, ops: [...ops, { k: 'del', id: 'x3999' }] });
  room.do({ by: 'ann', c: 1, seen: 0, n: 2, ops: [{ k: 'set', id: 'x0', at: ['title'], v: 'back' }] });
  assert.equal(room.topic('x0')?.title, 'back');
  whole(room.copy().sheet, 'deleted out of each other');
}
{ // Deeper than a room takes: an edit that does it is not done at all, and when only two of them together would, what is moved stays, with what it is in.
  const s = withFloats(), chain = (n: number, id: string): RawTopic => { let t = node(`${id}${n}`); for (let i = n - 1; i >= 0; i--) t = node(`${id}${i}`, 'x', {}, t); return t; };
  s.rootTopic.children!.attached!.push(chain(150, 'p'), chain(40, 'q'), chain(30, 'o'));
  const ann = new Mine(new Room(s), 'ann'), was = ann.sheet, x = clone(was);
  get(x, 'p150').children = { attached: [chain(60, 'n')] };
  assert.equal(ann.edit(x), null);
  assert.equal(ann.sheet, was);
  const room = new Room(s), at = { l: 'attached', after: null, before: null } as const;
  room.do({ by: 'x', c: 1, seen: 0, n: 1, ops: [{ k: 'move', id: 'q0', p: 'p150', ...at }] });
  room.do({ by: 'y', c: 1, seen: 0, n: 2, ops: [{ k: 'move', id: 'o1', p: 'q40', ...at }, { k: 'del', id: 'o0' }] });
  assert.equal(room.placeOf('o1')?.p, 'o0');
}
{ // A line of the title went into the note, and somebody changed the title since: an undo of the half would lose that line.
  const t = table();
  t.edit(0, (s) => { Object.assign(get(s, 'a1'), { title: 'Shop', ...note('a1\nmore') }); }); t.settle();
  t.edit(1, title('a1', 'Shopping')); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 2 });
}
// Each gives a Node its first board settings: both are there. Who knew of the other's and says all anew, means it.
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, (s) => { get(s, 'a').formaKanban = { open: true }; }); t.edit(1, (s) => { get(s, 'a').formaKanban = { style: 'left' }; });
  t.send(first); t.send(1 - first);
  assert.deepEqual(get(t.settle(), 'a').formaKanban, { open: true, style: 'left' });
  // (A part that is undefined is not there: it takes nothing away.)
  const room = new Room(withFloats()), say = (v: Json, n: number): void => room.do({ by: `p${n}`, c: 1, seen: 0, n, ops: [{ k: 'set', id: 'a', at: ['formaKanban'], v }] });
  say({ open: true }, 1); say({ open: undefined, style: 'left' }, 2);
  assert.deepEqual(room.topic('a')!.formaKanban, { open: true, style: 'left' });
  t.edit(0, (s) => { delete get(s, 'a').formaKanban; }); t.settle(); t.edit(1, (s) => { get(s, 'a').formaKanban = { open: false }; });
  assert.deepEqual(get(t.settle(), 'a').formaKanban, { open: false });
}
{ // Very many Boundaries at once do not stop the page.
  const s = withFloats(), room = new Room(s), many = 3000, from = Date.now();
  room.do({ by: 'eve', c: 1, seen: 0, n: 1, ops: Array.from({ length: many }, (_, i) => ({ k: 'put', id: `m${i}`, f: { boundaries: [{ id: `g${i}`, range: 'master' }] }, p: 'c', l: 'attached', after: null, before: null } as Op)) });
  assert.ok(Date.now() - from < 2000, `${Date.now() - from} ms`);
}
// The same with one that was deleted just before: it is in it when that is taken back, and not when a third one put it elsewhere.
for (const how of ['undone', 'moved']) {
  const t = new Table(withFloats(), ['ann', 'ben', 'mei']);
  t.edit(0, drop('a2')); t.edit(1, (s) => { get(s, 'a').boundaries = [{ id: 'g', formaIds: ['a1', 'a2'] }]; }); if (how === 'moved') t.edit(2, into('a2', 'c'));
  t.settle();
  if (how === 'undone') t.who(0).undo(); else { assert.deepEqual(members(t.who(0).sheet, 'a'), [['g', ['a1']]]); t.edit(2, into('a2', 'a')); }
  assert.deepEqual(members(t.settle(), 'a'), [['g', how === 'undone' ? ['a1', 'a2'] : ['a1']]]);
}
{ // A note box is deleted, what was put away in it is a Node again, and the line to that was erased: that is said.
  const a = withFloats();
  a.rootTopic.children!.detached = [node('d', 'd', { formaNote: true, formaKeep: { lines: [{ id: 'P' }] } })];
  line('l2', 'P', 'a')(a);
  const b = clone(a), room = new Room(a);
  drop('d')(b); add('P', 'c')(b); b.relationships = linesOf(b).filter((l) => l.id !== 'l2');
  room.do({ by: 'ann', c: 1, seen: 0, n: 1, ops: diff(a, b) });
  assert.equal(text(room.sheet), text(b));
}
// A line to something behind a door, or put away in a note box: it goes and comes back with that, and words on it keep that.
for (const first of [0, 1]) for (const away of [{ formaDoor: { file: 'x.forma', id: 'q' }, formaEnds: ['P'] }, { formaNote: true, formaKeep: { lines: [{ id: 'P' }] } }]) for (const how of [title('d', 'ben'), (s: RawSheet): void => { linesOf(s).find((l) => l.id === 'l2')!.title = 'words'; }]) {
  const s0 = withFloats();
  s0.rootTopic.children!.detached = [...kidsOf(s0.rootTopic, 'detached'), node('d', 'd', away)];
  line('l2', 'P', 'a')(s0);
  const t = new Table(s0, ['ann', 'ben']);
  t.edit(0, drop('d'));
  assert.deepEqual([t.who(0).unsent[0].ops, lines(t.who(0).sheet)], [[{ k: 'del', id: 'd' }], ['l1 a1-b2 then']]);
  t.edit(1, how); t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.deepEqual([find(s, 'd') !== undefined, lines(s).length], [true, 2], `${first} first`);
}
// The tags of a Node in another order, while somebody deletes it: it stays.
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, drop('a')); t.edit(1, (s) => { get(s, 'a').labels = ['y', 'x']; });
  t.send(first); t.send(1 - first);
  assert.deepEqual(get(t.settle(), 'a').labels, ['y', 'x']);
}
{ // An order that names some that are not there, one twice, and not all: those it names change places.
  const s0 = withFloats();
  get(s0, 'a').labels = ['x', 'mine', 'y', 'z'];
  const room = new Room(s0);
  room.do({ by: 'ben', c: 1, seen: 0, n: 1, ops: [{ k: 'order', id: 'a', at: ['labels'], ids: ['gone', 'z', 'z', 'x', 'y'] }] });
  assert.deepEqual(room.topic('a')!.labels, ['z', 'mine', 'x', 'y']);
}
// A Boundary goes to another branch with its Nodes, while somebody puts the Boundaries of the old one in another order: it is there once.
for (const first of [0, 1]) {
  const s0 = withFloats();
  (get(s0, 'b').boundaries as Json[]).push({ id: 'f2', range: 'master' });
  const t = new Table(s0, ['ann', 'ben']);
  t.edit(0, (s) => { into('b1', 'c')(s); into('b2', 'c')(s); });
  t.edit(1, (s) => { add('b3', 'b')(s); const b = get(s, 'b'), [f1, f2] = b.boundaries as Json[]; b.boundaries = [f2, { ...f1, formaIds: ['b1', 'b2', 'b3'] }]; });
  t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.deepEqual(all(s.rootTopic).flatMap(bracketsOn).sort(), ['f1', 'f2']);
}
// The Node of a summary is deleted while somebody puts one more Node in the summary: it is still about the others, when that Node comes back.
for (const first of [0, 1]) for (const back of ['renamed', 'undone']) {
  const s0 = withFloats();
  s0.rootTopic.children!.summary = [node('t')];
  s0.rootTopic.summaries = [{ id: 's1', topicId: 't', range: '(0,1)', formaIds: ['a', 'b'] }];
  const t = new Table(s0, ['ann', 'ben']);
  t.edit(0, drop('t')); t.edit(1, (s) => { (s.rootTopic.summaries as Json[])[0].formaIds = ['a', 'b', 'c']; if (back === 'renamed') title('t', 'BEN')(s); });
  t.send(first); t.send(1 - first); t.settle();
  if (back === 'undone') t.who(0).undo();
  assert.deepEqual([...((t.settle().rootTopic.summaries as Json[])[0].formaIds as string[])].sort(), ['a', 'b', 'c'], `${first} first, ${back}`);
}
{ // A list as another tool may leave it: words twice, things without an id or with the same one. Each is told on its own, by the same name everywhere.
  const s0 = withFloats();
  get(s0, 'a').labels = ['x', 'x', 3, 'y'];
  s0.relationships = [{ id: 'l1', end1Id: 'a1', end2Id: 'b2' }, { id: 'l1', end1Id: 'a', end2Id: 'c' }, null];
  const s = new Room(s0).sheet, ids = linesOf(s).map((l) => l.id), other = clone(s0);
  linesOf(other)[1].title = 'words';
  assert.deepEqual([get(s, 'a').labels, ids.length, new Set(ids).size, linesOf(new Room(clone(s0)).sheet).map((l) => l.id)], [['x', 'y'], 2, 2, ids]);
  assert.deepEqual(diff(s, other), [{ k: 'set', id: '', at: ['relationships', ids[1], 'title'], v: 'words' }]);
  assert.deepEqual([(s0.relationships as unknown[]).length, get(s0, 'a').labels], [3, ['x', 'x', 3, 'y']], 'what was handed in is as it was');
}
{ // Lines without an id (another tool's): two people each draw one, and both are there; such a line comes back with its Node.
  const named = (s: RawSheet): string[] => lines(s).map((l) => l.replace(/^relationships .* (?=a1-c)/, 'ID '));
  const s0 = withFloats();
  s0.relationships = [{ end1Id: 'a1', end2Id: 'c' }];
  const t = new Table(s0, ['ann', 'ben']);
  t.edit(0, line('l2', 'a', 'b')); t.edit(1, line('l3', 'b', 'c'));
  assert.deepEqual(named(t.settle()), ['ID a1-c', 'l2 a-b', 'l3 b-c']);
  t.edit(0, drop('a1')); t.edit(1, title('a1', 'ben')); t.send(0); t.send(1);
  assert.deepEqual(named(t.settle()).sort(), ['ID a1-c', 'l2 a-b', 'l3 b-c']);
}
// A Boundary that went to another Node with all it was round, while somebody put a Node in it: it is there once.
for (const first of [0, 1]) {
  const t = table();
  t.edit(0, (s) => { into('b1', 'c')(s); into('b2', 'c')(s); });
  t.edit(1, (s) => { add('b3', 'b')(s); (get(s, 'b').boundaries as Json[])[0].formaIds = ['b1', 'b2', 'b3']; });
  t.send(first); t.send(1 - first);
  const s = t.settle();
  assert.deepEqual([all(s.rootTopic).flatMap(bracketsOn), kids(s, 'b')], [['f1'], ['b3']]);
}
{ // Dragged into a branch, and by somebody else into another: undo leaves it there, without a place on the space.
  const t = table();
  t.edit(0, (s) => { into('n2', 'a')(s); delete get(s, 'n2').position; }); t.settle(); t.edit(1, into('n2', 'c')); t.settle();
  assert.equal(t.who(0).undo().change, null);
  assert.equal(get(t.settle(), 'n2').position, undefined);
}
// A line that somebody drew to a Boundary, just taken away: when that is taken back, it is there.
{
  const t = table();
  t.edit(0, (s) => { delete get(s, 'b').boundaries; }); t.edit(1, (s) => { line('l2', 'c', 'f1')(s); }); t.send(0); t.send(1);
  assert.deepEqual(lines(t.settle()), ['l1 a1-b2 then']);
  assert.equal(t.who(0).undo().left, 0);
  assert.deepEqual(lines(t.settle()), ['l1 a1-b2 then', 'l2 c-f1']);
}
{ // A branch comes back without the Boundary that went elsewhere with its Nodes meanwhile: that is where it is, with its line.
  const t = table();
  t.edit(1, line('l2', 'a', 'f1')); t.settle();
  t.edit(0, drop('b')); t.edit(1, (s) => { into('b1', 'c')(s); into('b2', 'c')(s); }); t.send(0); t.send(1); t.settle();
  t.who(0).undo();
  const s = t.settle();
  assert.deepEqual([members(s, 'c'), get(s, 'b').boundaries, lines(s).sort()], [[['f1', ['b1', 'b2']]], undefined, ['l1 a1-b2 then', 'l2 a-f1']]);
}
// Named by one while another one puts it, with its Nodes, elsewhere (also on a new Node round them): it has the name there, and after an undo.
for (const first of [0, 1]) for (const how of [(s: RawSheet): void => { into('b1', 'c')(s); into('b2', 'c')(s); }, (s: RawSheet): void => { const b = get(s, 'b'); b.children = { attached: [node('box', 'box', {}, ...kidsOf(b, 'attached'))] }; }]) {
  const t = table(), frame = (): unknown => all(t.settle().rootTopic).flatMap((x) => ((x.boundaries as Json[] | undefined) ?? []).map((e) => [x.id, e.title]));
  t.edit(0, how); t.edit(1, (s) => { (get(s, 'b').boundaries as Json[])[0].title = 'Nara'; }); t.send(first); t.send(1 - first);
  const at = kids(t.settle(), 'c').length > 0 ? 'c' : 'box';
  assert.deepEqual(frame(), [[at, 'Nara']]);
  assert.equal(t.who(0).undo().left, 0);
  assert.deepEqual(frame(), [['b', 'Nara']]);
  assert.equal(t.who(0).redo().left, 0);
  assert.deepEqual(frame(), [[at, 'Nara']]);
}
{ // Tags put in another order, or words on a line without an id: what somebody else added or took away meanwhile is not undone by that.
  const t = table();
  t.edit(1, (s) => { get(s, 'a').labels = ['y', 'ben']; }); t.edit(0, (s) => { get(s, 'a').labels = ['new', 'y', 'x']; }); t.send(1); t.send(0);
  assert.deepEqual(get(t.settle(), 'a').labels, ['new', 'y', 'ben']);
  const s0 = withFloats();
  s0.relationships = [{ end1Id: 'a1', end2Id: 'c' }];
  const u = new Table(s0, ['ann', 'ben']);
  u.edit(1, line('l3', 'b', 'c')); u.edit(0, (s) => { Object.assign(linesOf(s)[0], { id: 'l9', title: 'words' }); }); u.send(1); u.send(0);
  assert.deepEqual(lines(u.settle()).sort(), ['l3 b-c', 'l9 a1-c words']);
}
{ // Two people each put a Node in one Boundary: both are in it. What it is counted from says nothing by itself.
  const t = table(), more = (id: string) => (s: RawSheet): void => { add(id, 'b')(s); const f = (get(s, 'b').boundaries as Json[])[0]; f.formaIds = [...(f.formaIds as string[]), id]; };
  t.edit(0, more('p')); t.edit(1, more('q'));
  assert.deepEqual(members(t.settle(), 'b'), [['f1', ['b1', 'b2', 'p', 'q']]]);
  const c = t.edit(1, (s) => { const b = get(s, 'b'); b.children = { attached: [node('top'), ...kidsOf(b, 'attached')] }; })!;
  assert.deepEqual(c.ops.map((o) => o.k), ['put'], 'the numbers of the Boundary are no change');
}
{ // A Boundary is taken back also when somebody put a Node above it since, or in another place.
  const t = table();
  t.edit(0, (s) => { get(s, 'a').boundaries = [{ id: 'g', formaIds: ['a2', 'a3'] }]; }); t.settle();
  t.edit(1, (s) => { const a = get(s, 'a'); a.children = { attached: [node('top'), ...kidsOf(a, 'attached')] }; }); t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.equal(members(t.settle(), 'a'), undefined);
}
{ // What somebody else's change came to before the own one is what an undo goes back to.
  const t = table();
  t.edit(1, title('a1', 'BEN')); t.edit(0, title('a1', 'ANN')); t.edit(0, title('a1', 'ANN 2')); t.send(1); t.send(0); t.send(0);
  t.settle();
  assert.equal(t.who(0).undo().left, 0);
  assert.equal(get(t.settle(), 'a1').title, 'ANN');
  assert.equal(t.who(0).undo().left, 0);
  assert.equal(get(t.settle(), 'a1').title, 'BEN');
  t.who(0).redo(); t.who(0).redo();
  assert.equal(get(t.settle(), 'a1').title, 'ANN 2');
  t.edit(1, into('a2', 'b')); t.edit(0, into('a2', 'c')); t.send(1); t.send(0); t.settle();
  t.who(0).undo();
  assert.deepEqual(kids(t.settle(), 'b'), ['b1', 'b2', 'a2']);
}
{ // Undo of a deleted Node with a line to one that is gone too: the Node comes, the line does not.
  const t = table();
  t.edit(0, (s) => { drop('b2')(s); drop('a1')(s); }); t.settle(); t.edit(1, drop('b')); t.settle();
  t.who(0).undo();
  assert.deepEqual([kids(t.settle(), 'a'), lines(t.who(0).sheet)], [['a1', 'a2', 'a3'], []]);
  assert.deepEqual(t.log[t.log.length - 1].ops.map((o) => `${o.k} ${o.id}`), ['put a1'], 'nothing is said of the line');
}
{ // Dragged out to the space, and put elsewhere there by somebody else: it stays where that one put it.
  const t = table(), at = (x: number) => (s: RawSheet): void => { get(s, 'a1').position = { x, y: 0 }; };
  t.edit(0, (s) => { const a1 = get(s, 'a1'); drop('a1')(s); s.rootTopic.children!.detached = [...kidsOf(s.rootTopic, 'detached'), { ...a1, position: { x: 1, y: 0 } }]; }); t.settle();
  t.edit(1, at(500)); t.settle();
  t.who(0).undo();
  assert.deepEqual([kids(t.settle(), 'a'), get(t.who(0).sheet, 'a1').position], [['a2', 'a3'], { x: 500, y: 0 }]);
}
{ // A new Node that somebody else wrote in, or drew a line to, stays, also when it reads as before.
  const t = table();
  t.edit(0, add('n', 'c')); t.settle();
  t.edit(1, title('n', 'ben')); t.settle(); t.edit(1, title('n', 'n')); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
  t.edit(0, add('m', 'c')); t.settle(); t.edit(1, line('l4', 'a', 'm')); t.settle();
  assert.deepEqual(t.who(0).undo(), { change: null, left: 1 });
}
{ // The words of a note box go back together or not at all.
  const t = table();
  t.edit(0, (s) => { Object.assign(get(s, 'n1'), { title: 'one', ...note('two') }); }); t.settle();
  t.edit(1, title('n1', 'ben')); t.settle();
  assert.equal(t.who(0).undo().change, null);
  assert.deepEqual([get(t.settle(), 'n1').title, get(t.who(0).sheet, 'n1').notes], ['ben', note('two').notes]);
}
{ // A new Node goes, but not with one in it that cannot go back.
  const t = table();
  t.edit(0, (s) => { const b1 = get(s, 'b1'); drop('b1')(s); get(s, 'c').children = { attached: [node('box', 'box', {}, b1)] }; }); t.settle();
  t.edit(1, drop('b')); t.settle();
  t.who(0).undo();
  assert.deepEqual([kids(t.settle(), 'box'), kids(t.who(0).sheet, 'b1')], [['b1'], ['b11', 'b12']]);
}
{ // The owner's own map is compared by its clean copy: what stays on the device is no change, and says nothing.
  const own = withFloats(), clean = (): RawSheet => makeCopy({ sheet: own, file: 'Trip.forma', look: () => null }).copy.sheet;
  const me = new Mine(new Room(clean()), 'ann');
  get(own, 'n1').formaKeep = { v: 1, lines: [{ title: 'a deleted line' }] };
  (get(own, 'a').formaTask as Json).done = '2026-12-26';
  assert.equal(me.edit(clean()), null);
  get(own, 'a1').title = 'see [[Private/Diary|my notes]]';
  assert.deepEqual(me.edit(clean())!.ops, [{ k: 'set', id: 'a1', at: ['title'], v: 'see my notes' }]);
}
{ // Whatever is in a change, the map stays whole (what a friend may write at all is ET3's).
  const room = new Room(withFloats()), at = { p: 'a', l: 'attached' as const, after: null, before: null }, was = text(room.sheet);
  const bad = [{ k: 'del', id: 'r' }, { k: 'del', id: '' }, { k: 'move', id: 'r', ...at }, { k: 'move', id: 'a', ...at }, { k: 'move', id: 'a', ...at, p: 'a1' }, { k: 'move', id: 'c', ...at, l: 'other' }, { k: 'put', id: 'z', f: {}, ...at, p: 'nowhere' }, { k: 'put', id: 'a', f: { title: 'x' }, ...at },
    { k: 'set', id: 'a', at: ['id'], v: 'b' }, { k: 'set', id: 'a', at: ['children'] }, { k: 'set', id: '', at: ['rootTopic'] }, { k: 'set', id: 'a', at: [] }, { k: 'set', id: 'a', at: ['title', 'x'], v: 1 }, { k: 'set', id: 'a', at: ['__proto__'], v: { x: 1 } }, { k: 'set', id: 'a', at: ['formaTask', '__proto__'], v: { x: 1 } },
    { k: 'set', id: 'b', at: ['boundaries', 'f1', 'id'], v: 'g' }, { k: 'set', id: 'b', at: ['boundaries', 'f2'], v: { id: 'f3' } }, { k: 'set', id: 'nobody', at: ['title'], v: 'x' }, { k: 'set', id: 'a', at: [['children']], v: { attached: [{ id: 'r' }] } }, { k: 'set', id: 'a' }, { k: 'put', id: 'z', ...at }, { k: 'put', id: 'z', f: [], ...at }, { k: 'move', id: 'c' }, { k: 'order', id: 'a', at: ['labels'], ids: 3 }, { k: 'order', id: 'a', at: ['title'], ids: ['x'] }, null, 'del', { k: 'other', id: 'a' }] as unknown as Op[];
  bad.forEach((op, i) => room.do({ by: 'x', c: i, seen: i, n: i + 1, ops: [op] }));
  assert.equal(text(room.sheet), was);
  room.do({ by: 'x', c: 99, seen: 99, n: 99, ops: [{ k: 'put', id: 'z', f: { title: 'z', children: { attached: [{ id: 'a' }] }, id: 'q' }, ...at }] });
  assert.ok(same(fieldsOf(room.topic('z')!), { title: 'z' }) && room.topic('z')!.id === 'z');
  whole(room.sheet, 'after nonsense');
}

// Anything at all, at random: no change stops the room, all rooms do the same, and the map stays one.
for (let seed = FROM; seed < FROM + N; seed++) {
  const d = dice(seed + 17e6), room = new Room(withFloats()), other = new Room(withFloats());
  const ids = ['r', 'a', 'a1', 'b', 'b1', 'b2', 'c', 'n1', 'f1', 'l1', 'new1', 'new2', '', 'e1', '__proto__'], keys = ['title', 'labels', 'boundaries', 'summaries', 'relationships', 'formaTask', 'formaKanban', 'formaView', 'formaIds', 'children', 'id', 'rootTopic', 'end1Id', 'topicId', '__proto__', 'range'];
  const any = (deep = 0): unknown => {
    switch (d.upTo(deep > 2 ? 5 : 9)) {
      case 0: return null;
      case 1: return undefined;
      case 2: return 3;
      case 3: return d.pick(ids);
      case 4: return d.pick(keys);
      case 5: return [];
      case 6: return [any(deep + 1), any(deep + 1)];
      case 7: return { id: d.pick(ids), formaIds: [d.pick(ids), d.pick(ids)], topicId: d.pick(ids), end1Id: d.pick(ids), end2Id: any(deep + 1) };
      default: return { [d.pick(keys)]: any(deep + 1), id: any(3) };
    }
  };
  const or = (v: unknown): unknown => (d.rnd() < 0.05 ? any() : v);
  for (let n = 1; n < 25; n++) {
    const ops = Array.from({ length: 1 + d.upTo(4) }, () => or({
      k: or(d.pick(['set', 'set', 'put', 'move', 'del', 'order'])), id: or(d.pick(ids)), at: or(Array.from({ length: 1 + d.upTo(4) }, (_, i) => or(d.pick(i % 2 ? ids : keys)))), ids: or([d.pick(ids), d.pick(ids), d.pick(ids)]), v: any(), after: d.pick([undefined, null, d.pick(ids)]), before: or(null),
      f: or({ [d.pick(keys)]: any(), [d.pick(keys)]: any() }), p: or(d.pick(ids)), l: or(d.pick(LISTS)),
    }));
    const c = { by: d.pick(['x', 'y', 'z']), c: n, seen: d.upTo(n), n, ops: or(ops) } as unknown as Numbered;
    try { room.do(c); other.do(clone(c)); } catch (e) { (e as Error).message = `anything, seed ${seed}: ${JSON.stringify(c)}: ${(e as Error).message}`; throw e; }
    const now = all(room.sheet.rootTopic).map((t) => t.id);
    assert.equal(new Set(now).size, now.length, `anything, seed ${seed}: an id is there twice`);
    assert.equal(JSON.stringify(room.sheet), JSON.stringify(other.sheet), `anything, seed ${seed}`);
    assert.equal(JSON.stringify(room.copy().sheet), JSON.stringify(room.sheet));
  }
}

console.log('together: all tests passed');
