// A frozen copy of the map that shares every part that did not change with the copy before it
// (docs/design/undo-save-shared.md, I7). The live map (doc.sheets) is still changed in place by every edit; share()
// walks it beside the last snapshot and gives back a snapshot in which an unchanged branch is the very same object as
// before, so one edit makes a handful of new objects (the changed Node and the chain up to the root) whatever the size
// of the map. thaw() makes a snapshot into a tree that can be changed again (what undo puts back).
//
// "The same" means what it has always meant here: the same JSON text. JSON.stringify(share(old, live)) is always
// JSON.stringify(live), key order included, and share() gives back [old] itself exactly when the two texts are equal.
// What JSON leaves out or rewrites is left out or rewritten the same way: a field that is undefined (or a function, or
// a symbol) is not there, in a list it is null; NaN and the infinities are null; -0 is 0; a value with toJSON, and
// anything that is not a plain object or a list (a Date, a Map), is what JSON makes of it.
// No page, no Obsidian: a calculation file.

/** A snapshot value: read only all the way down (frozen, so a write throws in strict code). */
export type Frozen<T> = T extends readonly (infer U)[] ? readonly Frozen<U>[] : T extends object ? { readonly [K in keyof T]: Frozen<T[K]> } : T;

/** What JSON leaves out of an object (and writes as null in a list). */
const DROP = Symbol('left out');
const hasOwn = Object.prototype.hasOwnProperty;
const plainProto = Object.prototype;

/** No snapshot (Hints): the table is not made yet, or is to be made again. */
const NONE = Symbol('no snapshot');

type Bag = Record<string, unknown>;
const isObj = (v: unknown): v is Bag => typeof v === 'object' && v !== null;

/**
 * What share() keeps between calls for one map: every Node of the last snapshot by its id, so a branch moved under
 * another parent is found again and shared, not copied. Only a help for sharing: a wrong or missing entry never changes
 * the result's text. The table is made from a snapshot only when a walk first needs it (see ready()). Also counts, for
 * the tests.
 */
export class Hints {
  private byId = new Map<string, object>();
  /** The snapshot the table holds the Nodes of now; NONE when it is to be made again before it is next used. */
  private filled: unknown = NONE;
  /** The snapshot the walk now running started from; after it, the snapshot it gave. */
  private old: unknown = undefined;
  /** Objects with an id met in the walk now running. */
  private seen = 0;
  /** The walk now running found a Node through the table, or made one whose id another object has: see end(). */
  private unsure = false;
  /** The walk now running made a Node while the table was still to be made, so the table was not told of it. */
  private untold = false;
  /** The snapshot the table was last made from holds two objects with the same id (a map should not, but one read from a file may). */
  private repeated = false;
  /** Objects and lists made (not shared) by every share() so far. */
  made = 0;
  /** How many times the table was made from a snapshot (the tests). */
  fills = 0;

  /** The Node with [id] in the last snapshot (the tests). */
  get(id: string): object | undefined { this.ready(); return this.byId.get(id); }
  /** Entries kept now (the tests). */
  get size(): number { this.ready(); return this.byId.size; }

  /** The walk asks for the Node with [id] that is not where it was: one that moved, or a second one with that id. */
  find(id: string): object | undefined {
    this.ready();
    const found = this.byId.get(id);
    if (found !== undefined) this.unsure = true;
    return found;
  }
  /** [made] is a new snapshot object with [id], made from [was] (the object it was, if any). */
  set(id: string, made: object, was: object | null): void {
    // The table is still to be made (it is made whole when a walk first looks in it). If this walk makes it later, from
    // the snapshot before, it will not know of this Node: see end().
    if (this.filled !== this.old) { this.untold = true; return; }
    const had = this.byId.get(id);
    if (had !== undefined && had !== was) this.unsure = true; // another object has this id
    this.byId.set(id, made);
  }
  /** An object with an id of the live map is walked. */
  met(): void { this.seen++; }

  /** Before a walk from [old]. */
  begin(old: unknown): void {
    this.seen = 0;
    this.unsure = false;
    this.untold = false;
    this.old = old;
  }

  /**
   * A walk looks in the table: it must hold the Nodes of the snapshot the walk started from. It is made (one walk of
   * that snapshot) only here, when it is first looked in, so a walk in which every Node is where it was never pays for
   * it: an undo puts another snapshot back, and the walk after it looks nothing up; neither does a changed title.
   */
  private ready(): void {
    if (this.filled !== this.old) this.fill(this.old);
  }

  /**
   * After a walk that gave [snapshot]. While the table held the Nodes of the snapshot before, the walk added and
   * replaced entries in it, so it holds the Nodes of [snapshot] and no others unless it may hold more than the map: a
   * Node went away (deleted, or given another id: more entries than Nodes met), or the count cannot tell (a Node was
   * found through the table, an id is there twice), or the table was made in the middle of this walk, after a Node it
   * was not told of. Then it is made again from the snapshot of the walk that next looks in it.
   */
  end(snapshot: unknown): void {
    if (snapshot !== this.old && this.filled === this.old) {
      this.filled = this.unsure || this.untold || this.repeated || this.byId.size !== this.seen ? NONE : snapshot;
    } // else nothing changed (the table is for what it was for), or the table was not for the snapshot before (it still is not)
    this.old = snapshot;
  }

  private fill(snapshot: unknown): void {
    this.fills++;
    this.byId.clear();
    let met = 0;
    const walk = (v: unknown): void => {
      if (!isObj(v)) return;
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) walk(v[i]); return; }
      if (typeof v.id === 'string') { met++; this.byId.set(v.id, v); }
      const keys = Object.keys(v);
      for (let i = 0; i < keys.length; i++) walk(v[keys[i]]);
    };
    walk(snapshot);
    this.filled = snapshot;
    this.repeated = this.byId.size !== met;
  }
}

/**
 * The snapshot of [live]: frozen, the same JSON text as [live], and made of the parts of [old] wherever the two are
 * equal; [old] itself when nothing changed. [old] is an earlier result of share() (or nothing, for the first one);
 * [hints] is the map's own table, the same one at every call for that map. [live] is only read.
 *
 * While no two Nodes of the map have the same id, a Node that reads the same in [old] and in [live] is the same object
 * in the result as in [old], wherever it hangs now.
 */
export function share<T>(old: Frozen<T> | null | undefined, live: T, hints: Hints = new Hints()): Frozen<T> {
  hints.begin(old);
  const v = walk(old, live, '', hints);
  const out = v === DROP ? undefined : v; // as JSON.stringify(undefined) is undefined
  hints.end(out);
  return out as Frozen<T>;
}

/** [key]: the name (or place in a list) [live] is kept under, which a toJSON is told. */
function walk(old: unknown, live: unknown, key: string | number, h: Hints): unknown {
  switch (typeof live) {
    case 'string': case 'boolean': return live;
    case 'number': return Number.isFinite(live) ? (live === 0 ? 0 : live) : null;
    case 'undefined': case 'symbol': return DROP;
    case 'object': break;
    default: return foreign(old, live, key, h); // a function (left out, unless it has a toJSON), a BigInt (JSON throws)
  }
  if (live === null) return null;
  const o = live as Bag;
  if (typeof o.toJSON === 'function') return foreign(old, live, key, h);
  if (Array.isArray(live)) return list(old, live, h);
  const proto: unknown = Object.getPrototypeOf(live);
  if (proto !== plainProto && proto !== null) return foreign(old, live, key, h);
  return record(old, o, h);
}

/** A value that is not plain data is what JSON makes of it: written and read back, alone, under its own key. */
function foreign(old: unknown, live: unknown, key: string | number, h: Hints): unknown {
  const k = String(key);
  const box = Object.create(null) as Bag;
  box[k] = live;
  const back = JSON.parse(JSON.stringify(box)) as Bag;
  return hasOwn.call(back, k) ? walk(old, back[k], key, h) : DROP;
}

function put(out: Bag, k: string, v: unknown): void {
  // A field really named __proto__ (JSON.parse makes one): a plain write would set the prototype instead.
  if (k === '__proto__') Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });
  else out[k] = v;
}

function record(old: unknown, live: Bag, h: Hints): unknown {
  const o = isObj(old) && !Array.isArray(old) ? old : null;
  const okeys = o !== null ? Object.keys(o) : null;
  const keys = Object.keys(live);
  if (typeof live.id === 'string') h.met();
  // [out] stays null while everything so far is as in [o]: the same keys in the same order with the same values.
  let out: Bag | null = null, at = 0;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const lv = live[k];
    const here = okeys !== null && at < okeys.length && okeys[at] === k;
    // What this field was: at the same place, or (a field before it came or went) anywhere in the old object.
    const ov = o === null ? undefined : here || hasOwn.call(o, k) ? o[k] : undefined;
    const v = walk(ov, lv, k, h);
    if (v === DROP) continue;
    if (out === null && (!here || v !== ov)) {
      out = {};
      for (let j = 0; j < at; j++) put(out, okeys![j], o![okeys![j]]);
    }
    if (out !== null) put(out, k, v);
    at++;
  }
  if (out === null) {
    if (okeys !== null && okeys.length === at) return o; // nothing changed
    out = {}; // only fields at the end went away
    for (let j = 0; j < at; j++) put(out, okeys![j], o![okeys![j]]);
  }
  h.made++;
  if (typeof out.id === 'string') h.set(out.id, out, o);
  return Object.freeze(out);
}

function list(old: unknown, live: unknown[], h: Hints): unknown {
  const o = Array.isArray(old) ? (old as unknown[]) : null;
  const n = live.length;
  let out: unknown[] | null = null;
  for (let i = 0; i < n; i++) {
    const lv = live[i];
    let ov = o !== null && i < o.length ? o[i] : undefined;
    // A list of Nodes: the Node as it was is found by its id, wherever it is now: further on in this list (one was put
    // in front of it, or it was dragged) or under another parent.
    if (isObj(lv) && typeof lv.id === 'string' && !(isObj(ov) && ov.id === lv.id)) ov = h.find(lv.id);
    let v = walk(ov, lv, i, h);
    if (v === DROP) v = null;
    if (out === null && (o === null || i >= o.length || v !== o[i])) {
      out = new Array<unknown>(n);
      for (let j = 0; j < i; j++) out[j] = o![j];
    }
    if (out !== null) out[i] = v;
  }
  if (out === null) {
    if (o !== null && o.length === n) return o; // nothing changed
    out = o === null ? [] : o.slice(0, n); // an empty first list, or only items at the end went away
  }
  h.made++;
  return Object.freeze(out);
}

/** A copy of snapshot [snap] that can be changed: the same JSON text, key order included, and no part shared with it. */
export function thaw<T>(snap: Frozen<T>): T {
  return copy(snap) as T;
}

function copy(v: unknown): unknown {
  if (!isObj(v)) return v;
  if (Array.isArray(v)) {
    const out = new Array<unknown>(v.length);
    for (let i = 0; i < v.length; i++) out[i] = copy(v[i]);
    return out;
  }
  const out: Bag = {};
  const keys = Object.keys(v);
  for (let i = 0; i < keys.length; i++) put(out, keys[i], copy(v[keys[i]]));
  return out;
}
