// Smallest and largest of a list, by a loop. Math.min(...list) passes every item as an argument and fails ("Maximum
// call stack size exceeded") from about 125,000 items; a map or branch with that many boxes must not break the layout.

/** The smallest of [values] (and [start], when given); Infinity for none, like Math.min(). */
export function minOf(values: readonly number[], start = Infinity): number {
  let m = start;
  for (const v of values) if (v < m) m = v;
  return m;
}

/** The largest of [values] (and [start], when given); -Infinity for none, like Math.max(). */
export function maxOf(values: readonly number[], start = -Infinity): number {
  let m = start;
  for (const v of values) if (v > m) m = v;
  return m;
}
