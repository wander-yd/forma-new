// Putting the page in the order a draw wants without touching what is already in place (I2,
// docs/design/incremental-redraw.md section 5.2). SVG has no z-index: what comes later in the page is on top, so the
// order of the elements is part of the drawing. A draw that keeps its elements moves only those it must: an element
// taken out of the page and put back loses the keyboard focus inside it, a held pointer and its scroll position, and
// the browser lays its HTML out again.

/** The page as [arrange] needs it: real DOM, or the tests' stand-in. */
export interface ArrangedParent<E> {
  readonly children: ArrayLike<E>;
  insertBefore(el: E, before: E | null): unknown;
}

/**
 * Which of [positions] may stay where they are: the indexes of a longest run that rises (each position higher than the
 * one before it). A position below zero is not on the page and never stays. [positions]: for each element wanted, in
 * the order wanted, where it is on the page now.
 */
export function staying(positions: readonly number[]): Set<number> {
  // Patience sorting: tails[k] is the index of the smallest last position of a rising run of length k + 1.
  const tails: number[] = [];
  const before = new Array<number>(positions.length).fill(-1);
  positions.forEach((p, i) => {
    if (p < 0) return;
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (positions[tails[mid]] < p) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) before[i] = tails[lo - 1];
    tails[lo] = i;
  });
  const out = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = before[i]) out.add(i);
  return out;
}

/**
 * Makes [world] hold exactly [want], in that order: what is not wanted is taken off, what is new is put in its place,
 * and of what is there already as few elements as possible are moved (the longest run already in order stays).
 * Returns how many elements were put in or moved.
 */
export function arrange<E extends { remove(): void }>(world: ArrangedParent<E>, want: readonly E[]): number {
  const wanted = new Set(want);
  for (const c of Array.from(world.children)) if (!wanted.has(c)) c.remove();
  const at = new Map<E, number>();
  Array.from(world.children).forEach((c, i) => at.set(c, i));
  const stay = staying(want.map((el) => at.get(el) ?? -1));
  let placed = 0;
  // From the last to the first: each one that does not stay goes just before the one that follows it.
  let next: E | null = null;
  for (let i = want.length - 1; i >= 0; i--) {
    const el = want[i];
    if (!stay.has(i)) { world.insertBefore(el, next); placed++; }
    next = el;
  }
  return placed;
}
