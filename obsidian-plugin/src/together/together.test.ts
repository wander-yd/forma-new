// Editing a space together (src/together/, docs/design/edit-together.md ET1): several people change one map at random,
// the network brings the changes late, and all must end up with the same one; and the rules of section 5, one by one.
// Run with `npm test`. More of it: FROM=1 N=100000.

import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { makeCopy } from '../share/copy';
import { type Change, type Json, type List, type Numbered, type Op, LISTS, fieldsOf, itemsIn, kidsOf, same } from './change';
import { diff } from './diff';
import { Mine } from './mine';
import { Room } from './room';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Json)[k])])) : v);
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

/** Every Node under [ids] of [s] can be edited; null: all. */
function change(s: RawSheet, d: Dice, fresh: () => string, only: string | null = null): void {
  const top = only === null ? s.rootTopic : find(s, only);
  if (!top) return;
  const inside = all(top), t = d.pick(inside), up = (x: RawTopic): { p: RawTopic; l: List } | null => { for (const p of all(s.rootTopic)) for (const l of LISTS) if (kidsOf(p, l).includes(x)) return { p, l }; return null; };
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
    case 13: { const now = [...(itemsIn(t.boundaries) ?? new Map<string, Json>()).values()], r = d.rnd(); if (r < 0.4 || !now.length) now.push({ id: fresh(), range: 'master' }); else if (r < 0.7) now[0] = { ...now[0], title: fresh() }; else now.shift(); if (now.length) t.boundaries = now; else delete t.boundaries; break; }
    case 14: { // A new Node round one that is there, or the two change places.
      const w = t === top ? null : up(t)!;
      if (!w) break;
      if (d.rnd() < 0.5 || w.p === top) { const box = node(fresh()); const list = [...kidsOf(w.p, w.l)]; list[list.indexOf(t)] = box; (w.p.children as Json)[w.l] = list; box.children = { attached: [t] }; } else { const g = up(w.p)!; take(t); take(w.p); put(t, g.p, g.l); put(w.p, t); }
      break;
    }
    case 15: if (only === null) { const ls = [...((s.relationships as Json[] | undefined) ?? [])]; if (d.rnd() < 0.6) ls.push({ id: fresh(), end1Id: t.id, end2Id: 'c' }); else if (ls.length) ls[0] = { ...ls[0], title: fresh() }; if (ls.length) s.relationships = ls; } break;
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
  for (const [a, b] of [[before, after], [after, before]]) {
    const ops = JSON.parse(JSON.stringify(diff(a, b))) as Op[], room = new Room(clone(a));
    room.do({ by: 'me', c: 1, seen: 0, n: 1, ops });
    assert.equal(text(room.sheet), text(b), `diff, seed ${seed}: ${JSON.stringify(ops)}`);
    assert.deepEqual(diff(room.sheet, b), [], `nothing is left to say, seed ${seed}`);
  }
}

// ---------------------------------------------------------------- several people

/** The room and its people. A change waits on its way there, and on its way to each. */
class Table {
  readonly log: Numbered[] = [];
  readonly people: { who: Mine; sent: number }[];
  constructor(sheet: RawSheet, names: readonly string[]) { this.people = names.map((n) => ({ who: new Mine(new Room(sheet), n), sent: 0 })); }
  who(i: number): Mine { return this.people[i].who; }
  edit(i: number, how: (s: RawSheet) => void): Change | null { const next = clone(this.who(i).sheet); how(next); return this.who(i).edit(next); }
  /** The next change of [i] reaches the room. */
  send(i: number): boolean { const p = this.people[i], c = p.who.unsent[p.sent]; if (!c) return false; p.sent++; this.log.push({ ...clone(c), n: this.log.length + 1 }); return true; }
  /** The next number reaches [i]. */
  hear(i: number): boolean { const p = this.people[i], c = this.log[p.who.n]; if (!c) return false; assert.equal(p.who.hear(clone(c)), 'done'); if (c.by === p.who.me) p.sent--; return true; }
  /** Everything arrives everywhere. */
  settle(): RawSheet {
    this.people.forEach((_, i) => { while (this.send(i)); });
    this.people.forEach((_, i) => { while (this.hear(i)); });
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
      if (r < 0.35) t.edit(p, (s) => change(s, d, fresh));
      else if (r < 0.45) {
        const before = who.sheet, redo = d.rnd() < 0.4, { change: c, left } = redo ? who.redo() : who.undo();
        if (c) taken++;
        alone += left;
        if (!c) assert.equal(who.sheet, before);
        whole(who.sheet, 'undo');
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
if (N >= 100) assert.ok(crossed > N && taken > N && alone > 0, `the rounds had changes that crossed (${crossed}), undos (${taken}) and things left alone (${alone})`);

// Undo alone: all steps back is the map from before, all steps again is the one after.
for (let seed = FROM; seed < FROM + N / 4; seed++) {
  const d = dice(seed + 9e6), t = new Table(withFloats(), ['ann']);
  let i = 0;
  for (let k = 0; k < 12; k++) { t.edit(0, (s) => change(s, d, () => `x${i++}`)); if (d.rnd() < 0.5) { t.send(0); t.hear(0); } }
  const end = text(t.who(0).sheet);
  while (t.who(0).canUndo) assert.equal(t.who(0).undo().left, 0, `seed ${seed}`);
  assert.equal(text(t.who(0).sheet), text(withFloats()), `all undone, seed ${seed}`);
  while (t.who(0).canRedo) assert.equal(t.who(0).redo().left, 0);
  assert.equal(text(t.who(0).sheet), end, `all done again, seed ${seed}`);
  t.settle();
}

// Two people, each in a branch of their own: when one takes back everything, the other's work is there, whole.
for (let seed = FROM; seed < FROM + N / 4; seed++) {
  const d = dice(seed + 11e6), two = new Table(withFloats(), ['ann', 'ben']), one = new Table(withFloats(), ['ben']);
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
const drop = (id: string) => (s: RawSheet): void => { for (const p of all(s.rootTopic)) for (const l of LISTS) if (kidsOf(p, l).some((c) => c.id === id)) { const rest = kidsOf(p, l).filter((c) => c.id !== id); if (rest.length) (p.children as Json)[l] = rest; else delete (p.children as Json)[l]; if (Object.keys(p.children!).length === 0) delete p.children; return; } };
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
{ // Ben said the whole field anew, with Ann's word in it.
  const t = table();
  t.edit(0, (s) => { get(s, 'a').labels = ['x', 'y', 'z']; }); t.settle();
  t.edit(1, (s) => { get(s, 'a').labels = ['z', 'y', 'x']; }); t.settle();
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
    { k: 'set', id: 'b', at: ['boundaries', 'f1', 'id'], v: 'g' }, { k: 'set', id: 'b', at: ['boundaries', 'f2'], v: { id: 'f3' } }, { k: 'set', id: 'nobody', at: ['title'], v: 'x' }] as unknown as Op[];
  bad.forEach((op, i) => room.do({ by: 'x', c: i, seen: i, n: i + 1, ops: [op] }));
  assert.equal(text(room.sheet), was);
  room.do({ by: 'x', c: 99, seen: 99, n: 99, ops: [{ k: 'put', id: 'z', f: { title: 'z', children: { attached: [{ id: 'a' }] }, id: 'q' }, ...at }] });
  assert.ok(same(fieldsOf(room.topic('z')!), { title: 'z' }) && room.topic('z')!.id === 'z');
  whole(room.sheet, 'after nonsense');
}

console.log('together: all tests passed');
