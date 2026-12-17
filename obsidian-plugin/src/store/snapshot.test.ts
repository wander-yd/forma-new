// share() and thaw() (docs/design/undo-save-shared.md, section 8, first layer): a snapshot always reads as the JSON text
// of the live map, share() gives the old snapshot back exactly when that text did not change, what did not change is the
// same object as before, and everything is frozen. First the odd values one by one, then tens of thousands of random
// edits of random maps, every step compared with what JSON itself says.
import assert from 'node:assert/strict';
import { Hints, share, thaw } from './snapshot';

type Bag = Record<string, unknown>;
const isObj = (v: unknown): v is Bag => typeof v === 'object' && v !== null;
const text = (v: unknown): string => JSON.stringify(v);

/** Every object and list in [v] is frozen. */
function frozenAll(v: unknown): boolean {
  if (!isObj(v)) return true;
  if (!Object.isFrozen(v)) return false;
  return Array.isArray(v) ? v.every(frozenAll) : Object.keys(v).every((k) => frozenAll(v[k]));
}
/** No object or list in [v] is frozen. */
function frozenNone(v: unknown): boolean {
  if (!isObj(v)) return true;
  if (Object.isFrozen(v)) return false;
  return Array.isArray(v) ? v.every(frozenNone) : Object.keys(v).every((k) => frozenNone(v[k]));
}
/** How many objects and lists [v] holds as JSON. */
function objs(v: unknown): number {
  const count = (x: unknown): number => (!isObj(x) ? 0 : 1 + (Array.isArray(x) ? x : Object.values(x)).reduce((n: number, y) => n + count(y), 0));
  const t = JSON.stringify(v);
  return t === undefined ? 0 : count(JSON.parse(t));
}

// ---------------------------------------------------------------- the odd values, one by one
{
  /** share(nothing, v) reads as JSON reads v, is frozen, and thaws to the same text; then share(that, v) is that. */
  const same = (v: unknown, what: string): unknown => {
    const want = JSON.stringify(v);
    const s = share<unknown>(undefined, v);
    assert.equal(JSON.stringify(s), want, what);
    assert.ok(frozenAll(s), `${what}: frozen`);
    const back = thaw(s);
    assert.equal(JSON.stringify(back), want, `${what}: thawed`);
    assert.ok(frozenNone(back), `${what}: the thawed copy can be changed`);
    assert.equal(share<unknown>(s, v), s, `${what}: nothing changed, the same snapshot`);
    if (want !== undefined) {
      assert.deepEqual(s, JSON.parse(want), `${what}: what JSON.parse would give`);
      assert.equal(share<unknown>(s, JSON.parse(want)), s, `${what}: the text read back is the same snapshot`);
    }
    return s;
  };
  class Point { constructor(public x: number, public y: number) {} get sum(): number { return this.x + this.y; } }
  const sparse: unknown[] = [1];
  sparse[3] = 4;
  const hidden = { a: 1 };
  Object.defineProperty(hidden, 'secret', { value: 2, enumerable: false });
  const bare = Object.create(null) as Bag;
  bare.b = 2;
  bare.a = 1;
  const named = JSON.parse('{"__proto__":{"x":1},"a":[{"__proto__":2}]}') as Bag;
  const keyed = { toJSON(key: string) { return `under ${key}`; } };
  const fn = Object.assign(() => 1, { toJSON: () => 'a function that says what it is' });
  const cases: [string, unknown][] = [
    ['a string', 'x'], ['an empty string', ''], ['a number', 1.5], ['true', true], ['null', null],
    ['undefined', undefined], ['a function', () => 1], ['a symbol', Symbol('s')],
    ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity], ['-0', -0],
    ['an empty object', {}], ['an empty list', []],
    ['undefined fields', { a: undefined, b: 1, c: undefined, d: { e: undefined } }],
    ['only undefined fields', { a: undefined }],
    ['functions and symbols as fields', { f: () => 1, s: Symbol('s'), n: 1 }],
    ['undefined, functions and symbols in a list', [undefined, () => 1, Symbol('s'), 1]],
    ['odd numbers', { a: NaN, b: Infinity, c: -0, d: [NaN, -0, -Infinity], e: 1e21, f: 5e-324, g: 0.1 + 0.2 }],
    ['a list with holes', sparse], ['a list with a field', Object.assign([1, 2], { extra: 3 })],
    ['number keys come first', { b: 1, 10: 'ten', a: 2, 2: 'two', '-1': 'minus', '01': 'text' }],
    ['a symbol key', { [Symbol('k')]: 1, a: 2 }], ['a field that is not listed', hidden],
    ['an object with no prototype', bare], ['a field named __proto__', named],
    ['a Date', { at: new Date(86400000) }], ['a Date in a list', [new Date(0)]],
    ['toJSON is told its key', { title: keyed, list: [keyed, keyed] }], ['toJSON at the top', keyed],
    ['toJSON gives undefined', { a: { toJSON: () => undefined }, b: [{ toJSON: () => undefined }] }],
    ['toJSON gives an object with odd values', { a: { toJSON: () => ({ x: NaN, y: undefined, z: [undefined] }) } }],
    ['a function with toJSON', { f: fn, l: [fn] }],
    ['a field toJSON that is not a function', { toJSON: 'words', a: 1 }],
    ['an object of a class', new Point(1, 2)], ['a Map and a Set', { m: new Map([[1, 2]]), s: new Set([1]) }],
    ['boxed values', [new Number(3), new String('s'), new Boolean(false)]],
    ['bytes', { bytes: new Uint8Array([1, 2, 3]) }],
    ['words that need escapes', { '"': '\\ \n \u2028 \ud800 😀', 'a\u0000b': '\t' }],
    ['deep lists', [[[[[]]]], [[{ a: [[1]] }]]]],
  ];
  for (const [what, v] of cases) same(v, what);
  // A field named __proto__ stays a field, in the snapshot and in the thawed copy.
  const s = share(undefined, named) as Bag;
  assert.ok(Object.prototype.hasOwnProperty.call(s, '__proto__') && Object.getPrototypeOf(s) === Object.prototype);
  const t = thaw(s) as Bag;
  assert.ok(Object.prototype.hasOwnProperty.call(t, '__proto__') && Object.getPrototypeOf(t) === Object.prototype);
  // A new field with a name every object answers to (__proto__, constructor) is not taken for the old value of it.
  const plain = share<unknown>(undefined, { a: 1 });
  for (const body of ['"__proto__":{}', '"constructor":{}', '"toString":"x"', '"__proto__":[]', '"hasOwnProperty":{"a":1}']) {
    const more = JSON.parse(`{"a":1,${body}}`) as Bag;
    const s2 = share<unknown>(plain, more);
    assert.equal(JSON.stringify(s2), JSON.stringify(more), body);
    assert.ok(frozenAll(s2) && !Object.isFrozen(Object.prototype), `${body}: frozen, and nothing else is`);
    assert.equal(JSON.stringify(thaw(s2)), JSON.stringify(more), `${body}: thawed`);
  }
  // What JSON refuses is refused the same way.
  assert.throws(() => share(undefined, { n: 1n }), TypeError);
  assert.throws(() => JSON.stringify({ n: 1n }), TypeError);
  // A snapshot cannot be written (this file is strict code, as all of Forma is).
  const frozen = share(undefined, { a: { b: [1] } }) as unknown as { a: { b: number[]; c?: number } };
  assert.throws(() => { frozen.a.b.push(2); }, TypeError);
  assert.throws(() => { frozen.a.c = 1; }, TypeError);
  assert.throws(() => { (frozen as { a: unknown }).a = 1; }, TypeError);
}
console.log('ok - snapshot: what JSON leaves out or rewrites');

// ---------------------------------------------------------------- what is shared
{
  interface T { id: string; title?: string; children?: { attached?: T[]; detached?: T[] }; [k: string]: unknown }
  const kid = (id: string, kids?: T[]): T => ({ id, title: `Node ${id}`, notes: { plain: { content: `about ${id}` } }, ...(kids ? { children: { attached: kids } } : {}) });
  const live = [{ id: 'sheet', rootTopic: kid('root', [kid('a', [kid('a1'), kid('a2', [kid('a2x')])]), kid('b', [kid('b1')]), kid('c')]), theme: { map: { fill: '#fff' } } }];
  const at = (s: unknown, ...path: (string | number)[]): unknown => path.reduce((v, k) => (v as Bag)[k as string], s);
  const find = (t: T, id: string): T | null => (t.id === id ? t : (t.children?.attached ?? []).reduce<T | null>((f, c) => f ?? find(c, id), null));
  const root = live[0].rootTopic;
  const h = new Hints();
  const s0 = share(null, live, h);
  const all = h.made;
  assert.equal(all, objs(live), 'the first snapshot makes every object once');
  assert.equal(share(s0, live, h), s0);
  assert.equal(h.made, all, 'and a walk of an unchanged map makes nothing');

  // One title: the Node, its list, its parent's "children" and so on up to the top; every other branch is the same object.
  find(root, 'a2x')!.title = 'changed';
  const s1 = share(s0, live, h);
  assert.notEqual(s1, s0);
  assert.equal(h.made - all, 3 + 3 * 3, 'the sheets, the sheet and the central Node, then a children, a list and a Node per level');
  assert.equal(at(s1, 0, 'theme'), at(s0, 0, 'theme'));
  for (const path of [['children', 'attached', 1], ['children', 'attached', 2], ['children', 'attached', 0, 'children', 'attached', 0], ['notes'], ['children', 'attached', 0, 'notes']]) {
    assert.equal(at(s1, 0, 'rootTopic', ...path), at(s0, 0, 'rootTopic', ...path), `${path.join('.')} is shared`);
  }
  assert.equal(text(s0), text(JSON.parse(text(s0))), 'the older snapshot still reads as it did');
  assert.ok((at(s0, 0, 'rootTopic', 'children', 'attached', 0, 'children', 'attached', 1, 'children', 'attached', 0) as T).title === 'Node a2x');

  // A Node put in front: the ones after it are found by their id and shared.
  let made = h.made;
  root.children!.attached!.unshift(kid('new'));
  const s2 = share(s1, live, h);
  assert.equal(h.made - made, 2 + 3 + objs(kid('new')), 'the chain to the central Node and the new Node, nothing else');
  for (const [i, id] of ['a', 'b', 'c'].entries()) assert.equal(at(s2, 0, 'rootTopic', 'children', 'attached', i + 1), at(s1, 0, 'rootTopic', 'children', 'attached', i), `${id} is shared`);

  // Two Nodes change places: only the list is new.
  made = h.made;
  const list = root.children!.attached!;
  [list[1], list[3]] = [list[3], list[1]];
  const s3 = share(s2, live, h);
  assert.equal(h.made - made, 2 + 3);

  // A branch moved under another parent is found through the table and shared whole.
  made = h.made;
  const a = find(root, 'a')!, b = find(root, 'b')!;
  const [moved] = a.children!.attached!.splice(1, 1); // a2 (with a2x under it)
  b.children!.attached!.push(moved);
  const s4 = share(s3, live, h);
  assert.equal(h.made - made, 2 + 3 + 3 + 3, 'the central Node, and the two parents with their lists');
  const a2before = at(s3, 0, 'rootTopic', 'children', 'attached', 3, 'children', 'attached', 1) as T;
  assert.equal(a2before.id, 'a2');
  assert.equal(at(s4, 0, 'rootTopic', 'children', 'attached', 2, 'children', 'attached', 1), a2before, 'the moved branch is the same object');
  // A table of its own (none given) is made from the old snapshot: the same sharing.
  const alone = share(s3, live);
  assert.equal(text(alone), text(live));
  assert.equal(at(alone, 0, 'rootTopic', 'children', 'attached', 2, 'children', 'attached', 1), a2before);

  // A field taken away and put back is at the end now: another text, so another snapshot; what the Node holds is shared.
  made = h.made;
  const c = find(root, 'c')!;
  const notes = c.notes;
  delete c.notes;
  c.notes = notes;
  assert.deepEqual(Object.keys(c), ['id', 'title', 'notes'], 'still in this order: the last field put back last');
  assert.equal(share(s4, live, h), s4, 'the same order, the same snapshot');
  const title = c.title;
  delete c.title;
  c.title = title;
  const s5 = share(s4, live, h);
  assert.notEqual(s5, s4);
  assert.equal(text(s5), text(live));
  assert.equal(h.made - made, 3 + 3);
  assert.equal((at(s5, 0, 'rootTopic', 'children', 'attached', 1) as T).notes, (at(s4, 0, 'rootTopic', 'children', 'attached', 1) as T).notes);

  // Undo: the map thawed from an older snapshot shares with the newest one whatever is the same in both.
  made = h.made;
  const older = thaw(s1) as typeof live;
  const s6 = share(s5, older, h);
  assert.equal(text(s6), text(s1));
  assert.ok(h.made - made < all / 2, 'most of the map is shared with the snapshot before');
  assert.equal(share(s6, thaw(s6), h), s6, 'a thawed copy of a snapshot is that snapshot');

  // The walk may start from another snapshot than the last one (an undo went back to it): the table follows.
  const again = thaw(s1) as typeof live;
  assert.equal(share(s1, again, h), s1);
  made = h.made;
  const [a2] = find(again[0].rootTopic, 'a')!.children!.attached!.splice(1, 1);
  find(again[0].rootTopic, 'c')!.children = { attached: [a2] };
  const s7 = share(s1, again, h);
  assert.equal(text(s7), text(again));
  assert.equal(h.made - made, 2 + 3 + 3 + 3);
  assert.equal(at(s7, 0, 'rootTopic', 'children', 'attached', 2, 'children', 'attached', 0), at(s1, 0, 'rootTopic', 'children', 'attached', 0, 'children', 'attached', 1), 'the moved branch is the one of the snapshot the walk started from');

  // A field that goes undefined is gone, as in the text.
  const one = { id: 'x', a: 1, b: 2 as number | undefined };
  const h2 = new Hints();
  const x0 = share(null, one, h2);
  one.b = undefined;
  const x1 = share(x0, one, h2);
  assert.notEqual(x1, x0);
  assert.deepEqual(Object.keys(x1), ['id', 'a']);
  one.b = 2;
  assert.equal(text(share(x1, one, h2)), text(x0));
  // -0 and 0, NaN and null are the same text, so the same snapshot.
  const odd = { n: 0 as number | null, m: null as number | null };
  const o0 = share(null, odd);
  odd.n = -0;
  odd.m = NaN;
  assert.equal(share(o0, odd), o0);
}
console.log('ok - snapshot: what did not change is the same object');

// ---------------------------------------------------------------- the table of Nodes
{
  interface T { id: string; children: { attached: T[] } }
  const root: T = { id: 'root', children: { attached: [] } };
  const h = new Hints();
  let snap = share(null, root, h);
  for (let i = 0; i < 2000; i++) {
    root.children.attached = Array.from({ length: 10 }, (_, k) => ({ id: `n${i}_${k}`, children: { attached: [] } }));
    snap = share(snap, root, h);
    assert.equal(h.size, 11, 'Nodes that are gone leave the table');
  }
  assert.equal(text(snap), text(root));
}
// Two Nodes with one id (a map should not have that, a file may): a Node that goes away still leaves the table, and the
// snapshot reads as the map all the same.
{
  interface T { id: string; children: { attached: T[] } }
  const leaf = (id: string): T => ({ id, children: { attached: [] } });
  const root: T = { id: 'root', children: { attached: [leaf('a'), leaf('b'), leaf('b'), leaf('c')] } };
  const h = new Hints();
  let snap = share(null, root, h);
  assert.equal(h.size, 4);
  root.children.attached.shift(); // a goes
  snap = share(snap, root, h);
  assert.equal(text(snap), text(root));
  assert.equal(h.get('a'), undefined, 'the deleted Node is not kept');
  assert.equal(h.size, 3);
  // The same in one walk: a second Node with an id that is there comes, and another Node goes.
  const two: T = { id: 'root', children: { attached: [leaf('a'), leaf('b'), leaf('c')] } };
  const h2 = new Hints();
  let s2 = share(null, two, h2);
  two.children.attached = [two.children.attached[1], leaf('b'), two.children.attached[2]];
  s2 = share(s2, two, h2);
  assert.equal(text(s2), text(two));
  assert.equal(h2.get('a'), undefined, 'the Node that went is not kept');
  assert.equal(h2.size, 3);
  // An object with an id that a Node has, kept in a field (not in a list), while the last Node of a list goes: no Node
  // changes its place, and as many objects have an id as before.
  const first: T & { extra?: { id: string } } = leaf('a');
  const field: T = { id: 'root', children: { attached: [first, leaf('b'), leaf('c')] } };
  const h4 = new Hints();
  let s4 = share(null, field, h4);
  field.children.attached.pop();
  first.extra = { id: 'b' };
  s4 = share(s4, field, h4);
  assert.equal(text(s4), text(field));
  assert.equal(h4.get('c'), undefined, 'the Node that went is not kept');
  assert.equal(h4.size, 3);
  // And the same object in two lists.
  const shared = leaf('s');
  const both: T = { id: 'root', children: { attached: [leaf('a'), shared, leaf('p')] } };
  const h3 = new Hints();
  let s3 = share(null, both, h3);
  both.children.attached[2].children.attached.push(shared);
  both.children.attached.shift();
  s3 = share(s3, both, h3);
  assert.equal(text(s3), text(both));
  assert.equal(h3.get('a'), undefined);
  assert.equal(h3.size, 3);
}
console.log('ok - snapshot: the table holds only the Nodes of the map');

// ---------------------------------------------------------------- random maps, random edits
{
  /** A small seeded generator (mulberry32): the same run every time. */
  const rng = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  interface T { id: string; title?: unknown; children?: { attached?: unknown[]; detached?: unknown[]; [k: string]: unknown }; [k: string]: unknown }
  const isTopic = (v: unknown): v is T => isObj(v) && !Array.isArray(v) && typeof v.id === 'string';
  const kidsOf = (t: T): unknown[][] => {
    const c = t.children;
    return isObj(c) && !Array.isArray(c) ? [c.attached, c.detached].filter((l): l is unknown[] => Array.isArray(l)) : [];
  };

  /** [repeat]: now and then a Node is copied with its ids, or the same object is put in a second list. */
  const run = (seed: number, steps: number, repeat = false): void => {
    const r = rng(seed);
    const int = (n: number): number => Math.floor(r() * n);
    const pick = <X>(list: readonly X[]): X => list[int(list.length)];
    let ids = 0;
    const words = ['plan', 'review', '预算', '会议', 'a "quoted" word', 'line\nbreak', '', '😀', 'x'.repeat(40)];
    const odd = (): unknown => pick<() => unknown>([
      () => undefined, () => NaN, () => -0, () => Infinity, () => null, () => () => 1, () => Symbol('s'), () => new Date(int(1e9)),
      () => ({ toJSON: (k: string) => ({ under: k, n: NaN }) }), () => { const a: unknown[] = [1]; a[2 + int(3)] = 'end'; return a; },
      () => ({ 7: 'seven', b: 1, 2: 'two', a: undefined }), () => [undefined, () => 1, NaN, [undefined]], () => ({}), () => [],
      () => ({ deep: { deeper: [{ deepest: pick(words) }] } }), () => new Map([[1, 2]]), () => JSON.parse('{"__proto__":{"x":1}}') as unknown,
    ])();
    const topic = (depth: number): T => {
      const t: T = { id: `t${ids++}`, title: pick(words) };
      if (r() < 0.3) t.notes = { plain: { content: `${pick(words)} ${pick(words)}` } };
      if (r() < 0.2) t.formaTask = { status: pick(['backlog', 'wip', 'done']) };
      if (r() < 0.2) t.labels = [pick(words), pick(words)].slice(0, 1 + int(2));
      if (r() < 0.15) t.position = { x: int(2000) - 1000 + 0.5, y: int(2000) - 1000 };
      if (r() < 0.1) t.formaKanban = { open: r() < 0.5, grouping: 'all', widths: { backlog: 200 + int(100) } };
      if (r() < 0.1) t.odd = odd();
      if (depth < 3 && r() < 0.6) {
        t.children = { attached: Array.from({ length: 1 + int(4) }, () => topic(depth + 1)) };
        if (r() < 0.2) t.children.detached = [topic(depth + 1)];
      }
      if (r() < 0.2) t.branch = 'folded';
      return t;
    };
    let live: unknown = [{ id: `sheet${seed}`, class: 'sheet', rootTopic: topic(0), theme: { map: { properties: { 'svg:fill': '#ffffff' } } } }];
    const rootOf = (): T => ((live as Bag[])[0].rootTopic as T);

    /** Every Node of the live map with how deep it is, and (but for the central Node) the list that holds it. */
    interface Place { t: T; depth: number; list: unknown[] | null }
    const places = (): Place[] => {
      const out: Place[] = [];
      const walk = (t: T, depth: number, list: unknown[] | null): void => {
        if (out.length > 400) return; // (with [repeat] an object in two lists is met twice: enough is enough)
        out.push({ t, depth, list });
        for (const l of kidsOf(t)) for (const c of l) if (isTopic(c)) walk(c, depth + 1, l);
      };
      walk(rootOf(), 0, null);
      return out;
    };
    const holds = (t: T, other: T): boolean => t === other || kidsOf(t).some((l) => l.some((c) => isTopic(c) && holds(c, other)));
    /** The objects and lists of a Node that are its own (not its child Nodes'). */
    const own = (t: T): number => {
      let n = 1;
      for (const k of Object.keys(t)) {
        if (k !== 'children' || !isObj(t.children) || Array.isArray(t.children)) { n += objs(t[k]); continue; }
        n++;
        for (const l of Object.keys(t.children)) {
          const list = t.children[l];
          if (!Array.isArray(list)) { n += objs(list); continue; }
          n++;
          for (const c of list) if (!isTopic(c)) n += objs(c);
        }
      }
      return n;
    };
    /** The objects a change at [depth] makes on the way up: the sheets, the sheet and the central Node, then a children, a list and a Node per level. */
    const chain = (depth: number): number => 3 + 3 * depth;

    const h = new Hints();
    let snap = share<unknown>(null, live, h);
    let was = text(live);
    assert.equal(text(snap), was);
    const history: unknown[] = [snap];
    /** The text of a snapshot Node, kept while the Node is the same object. */
    const texts = new WeakMap<object, string>();
    const textOf = (t: object): string => { let s = texts.get(t); if (s === undefined) texts.set(t, s = text(t)); return s; };
    /** The Nodes of a snapshot: the last object met with each id, every object with it, and how many objects have an id. */
    interface Nodes { last: Map<string, object>; all: Map<string, Set<object>>; count: number }
    const byId = (s: unknown): Nodes => {
      const out: Nodes = { last: new Map(), all: new Map(), count: 0 };
      const walk = (v: unknown): void => {
        if (!isObj(v)) return;
        if (Array.isArray(v)) { v.forEach(walk); return; }
        if (typeof v.id === 'string') {
          out.count++;
          out.last.set(v.id, v);
          const set = out.all.get(v.id);
          if (set) set.add(v); else out.all.set(v.id, new Set([v]));
        }
        Object.keys(v).forEach((k) => walk(v[k]));
      };
      walk(s);
      return out;
    };
    let last = byId(snap);
    for (let step = 0; step < steps; step++) {
      const all = places();
      const p = pick(all), t = p.t;
      const grow = all.length < 20, shrink = all.length > 60;
      /** The most objects this step may make (Infinity: the whole map may be new). */
      let room = chain(p.depth) + own(t) + 4;
      const kind = grow ? 4 : shrink ? 5 : int(repeat ? 18 : 16);
      switch (kind) {
        case 0: room = 0; break; // nothing
        case 1: t.title = pick(words); break;
        case 2: { // a field set, changed or taken away
          const k = pick(['notes', 'labels', 'formaTask', 'position', 'branch', 'formaKanban']);
          if (r() < 0.4) delete t[k];
          else t[k] = pick<() => unknown>([() => ({ plain: { content: pick(words) } }), () => [pick(words)], () => ({ status: 'wip' }), () => ({ x: int(100), y: -int(100) }), () => 'folded'])();
          room += objs(t[k]);
          break;
        }
        case 3: { // a field taken away and put back: it is the last one now
          const keys = Object.keys(t);
          const k = pick(keys);
          const v = t[k];
          delete t[k];
          t[k] = v;
          break;
        }
        case 4: { // a new Node in front, at the end or between
          const kid = topic(3);
          t.children = isObj(t.children) && !Array.isArray(t.children) ? t.children : {};
          const l = (Array.isArray(t.children.attached) ? t.children.attached : (t.children.attached = []));
          l.splice(int(l.length + 1), 0, kid);
          room = chain(p.depth) + own(t) + objs(kid) + 6;
          break;
        }
        case 5: // a Node deleted
          if (p.list) { p.list.splice(p.list.indexOf(t), 1); room = chain(p.depth) + 4; }
          else room = 0;
          break;
        case 6: // two Nodes of a list change places
          if (p.list && p.list.length > 1) { const i = p.list.indexOf(t), j = int(p.list.length); [p.list[i], p.list[j]] = [p.list[j], p.list[i]]; room = chain(p.depth) + 4; }
          else room = 0;
          break;
        case 7: { // a branch moved under another Node
          const to = pick(all);
          if (!p.list || holds(t, to.t)) { room = 0; break; }
          p.list.splice(p.list.indexOf(t), 1);
          to.t.children = isObj(to.t.children) && !Array.isArray(to.t.children) ? to.t.children : {};
          const l = (Array.isArray(to.t.children.attached) ? to.t.children.attached : (to.t.children.attached = []));
          l.splice(int(l.length + 1), 0, t);
          room = chain(p.depth) + chain(to.depth) + own(to.t) + 8;
          break;
        }
        case 8: t.id = `t${ids++}`; break; // another id: the Node is new, its child Nodes are found by theirs
        case 9: { // an object becomes a list, a list an object, a Node a word
          const k = pick(['labels', 'notes', 'position']);
          t[k] = Array.isArray(t[k]) ? { was: 'a list' } : isObj(t[k]) ? ['was an object'] : pick(words);
          if (r() < 0.2 && p.list && all.length > 20) { p.list[p.list.indexOf(t)] = 'a word where a Node was'; }
          room += 2;
          break;
        }
        case 10: t.odd = odd(); room += objs(t.odd); break;
        case 11: t[pick(['odd', 'title', 'position'])] = odd(); room += 4; break;
        case 12: { // a number moves a little
          const pos = isObj(t.position) && !Array.isArray(t.position) ? t.position : (t.position = { x: 0, y: 0 });
          pos.x = (typeof pos.x === 'number' ? pos.x : 0) + pick([0, 0.25, -1, 1e-7]);
          room += 2;
          break;
        }
        case 13: live = thaw(snap); room = 0; break; // what undo does with the newest snapshot: the same map in new objects
        case 14: live = JSON.parse(was); room = 0; break; // the text read back
        case 15: live = thaw(pick(history)); room = Infinity; break; // back to an older map
        default: { // (only with [repeat]) a copy of a Node with the same ids, or the very same object in a second list
          const to = pick(all);
          room = Infinity;
          if (!p.list || holds(t, to.t)) break;
          to.t.children = isObj(to.t.children) && !Array.isArray(to.t.children) ? to.t.children : {};
          const l = (Array.isArray(to.t.children.attached) ? to.t.children.attached : (to.t.children.attached = []));
          l.splice(int(l.length + 1), 0, kind === 16 ? thaw(share<unknown>(undefined, t)) : t);
          break;
        }
      }
      const now = text(live);
      const before = h.made;
      const next = share(snap, live, h);
      const made = h.made - before;
      const what = `seed ${seed} step ${step} (kind ${kind})`;
      assert.equal(text(next), now, `${what}: the snapshot reads as the map`);
      assert.equal(next === snap, now === was, `${what}: the same snapshot exactly when the text is the same`);
      if (now === was) assert.equal(made, 0, `${what}: nothing changed, nothing made`);
      if (next !== snap) {
        const nodes = byId(next);
        // While no id is there twice: a Node that reads the same in both snapshots is the same object in both, wherever
        // it hangs now, and no more objects were made than the change needs.
        const once = nodes.count === nodes.last.size && last.count === last.last.size;
        if (once) {
          for (const [id, o] of nodes.last) {
            const b = last.last.get(id);
            if (b !== undefined && b !== o) assert.notEqual(textOf(b), textOf(o), `${what}: Node ${id} did not change and was made again`);
          }
          assert.ok(made <= room, `${what}: ${made} objects made, at most ${room} expected`);
        }
        last = nodes;
        assert.ok(frozenAll(next), `${what}: frozen all the way down`);
      }
      // The table holds the Nodes of the map and no others, each as an object of this snapshot.
      assert.equal(h.size, last.last.size, `${what}: the table holds the Nodes of the map and no others`);
      if (step % 4 === 0) for (const [id, set] of last.all) assert.ok(set.has(h.get(id)!), `${what}: the table's Node ${id} is one of this snapshot`);
      if (step % 8 === 0) {
        const back = thaw(next);
        assert.equal(text(back), now, `${what}: thawed`);
        assert.ok(frozenNone(back), `${what}: nothing of the thawed copy is the snapshot's`);
        assert.equal(text(snap), was, `${what}: the snapshot before still reads as it did`);
      }
      snap = next;
      was = now;
      if (step % 50 === 0) { history.push(snap); if (history.length > 8) history.shift(); }
    }
    // Every older snapshot kept along the way still reads as valid JSON of a whole map.
    for (const s of history) assert.ok(text(s).startsWith('[{"id":"sheet'));
  };
  const started = performance.now();
  let steps = 0;
  for (const seed of [1, 2, 3, 4, 5]) { run(seed, 3600); steps += 3600; }
  run(6, 2000, true);
  steps += 2000;
  console.log(`ok - snapshot: ${steps} random edits read as JSON does (${Math.round(performance.now() - started)} ms)`);
}
