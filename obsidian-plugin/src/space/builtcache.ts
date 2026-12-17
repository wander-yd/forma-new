// What a layout built and measured for one space object that is drawn as a page element (an in-place board, a Sprint box),
// kept for the next layout (docs/design/speed-review.md, Q4). Building the element and asking the page how big it is
// (offsetWidth, offsetHeight: a reflow) cost 6 ms for a board of a hundred cards, on every redraw, in view or not. The
// next layout asks here first: the element and its size are used again when what the element is drawn from has not
// changed. This file only keeps and compares; what counts as "the same" is each object's own key.
//
// The rule that keeps it safe: an entry is used only when its keys are equal to the keys now, and is dropped whenever
// the element may have been changed by something other than the build (a press on it, a drag or an editor over it).

export interface Built {
  /** What the element was drawn from: the entry is used again only when these are all equal to the keys now. */
  keys: readonly string[];
  /** The measured size, as the layout wants it. */
  size: { w: number; h: number };
}

export class BuiltCache<E extends Built> {
  private readonly entries = new Map<string, E>();
  private hits = 0;
  private builds = 0;

  /** The entry for [id] when it was drawn from exactly [keys] (and [fits], when given, agrees), else undefined. */
  hit(id: string, keys: readonly string[], fits?: (e: E) => boolean): E | undefined {
    const e = this.entries.get(id);
    if (e && e.keys.length === keys.length && e.keys.every((k, i) => k === keys[i]) && (!fits || fits(e))) {
      this.hits++;
      return e;
    }
    return undefined;
  }

  /** Would [hit] use an entry (not counted as a use)? */
  holds(id: string, keys: readonly string[], fits?: (e: E) => boolean): boolean {
    const e = this.entries.get(id);
    return !!e && e.keys.length === keys.length && e.keys.every((k, i) => k === keys[i]) && (!fits || fits(e));
  }

  /** Keeps [e] as what [id] was drawn as. */
  put(id: string, e: E): void {
    this.builds++;
    this.entries.set(id, e);
  }

  /** [id]'s element may not be what it was when built (a press on it): the next layout builds it again. */
  drop(id: string): void { this.entries.delete(id); }

  /** Everything goes (a new file, the theme's fonts changed, something is being dragged or edited). */
  clear(): void { this.entries.clear(); }

  /** Only the entries of [ids] stay: a board that was closed, or a Sprint box that is gone, keeps nothing. */
  keepOnly(ids: ReadonlySet<string>): void {
    for (const id of this.entries.keys()) if (!ids.has(id)) this.entries.delete(id);
  }

  get size(): number { return this.entries.size; }

  /** How many layouts used an entry and how many built one, since the last [clear] of the counts (for tests and the speed report). */
  get counts(): { hits: number; builds: number } { return { hits: this.hits, builds: this.builds }; }
}

const names = new WeakMap<object, number>();
let lastName = 0;

/**
 * A name for [el] that no other element ever has: what is drawn around a built element (its group on the map) is kept
 * while the element it holds has the same name, and drawn again when the element was built again (I2).
 */
export function nameOf(el: object): string {
  let n = names.get(el);
  if (n === undefined) names.set(el, n = ++lastName);
  return `#${n}`;
}

/**
 * What decides how picture cards are drawn besides their text: whether the vault has each file in [targets] and the size it
 * turned out to have. '' when there are none (most boards). A file that loads later changes this, so the element is built
 * again then.
 */
export function pictureTail(targets: readonly string[], pictures: { url(target: string): string | null; natural(target: string): { w: number; h: number } | null } | undefined): string {
  if (!pictures || targets.length === 0) return '';
  return targets.map((target) => {
    const n = pictures.natural(target);
    return `${pictures.url(target) === null ? 0 : 1}${n ? `:${n.w}x${n.h}` : ''}`;
  }).join('|');
}
