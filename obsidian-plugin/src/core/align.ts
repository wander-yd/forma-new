// Lining up two lists of lines: which line of the old one is which line of the new one. Used to give a note's lines what
// was kept for them (note/keep.ts) and to merge two versions of a text by line (store/linemerge.ts).

/** The most cells the line table may have (a 2,000 by 2,000 edited middle): about 16 MB. */
const ALIGN_LIMIT = 4_000_000;

/**
 * Lines that are once in each of [a] and [b], in the same order in both (the longest run of them): where a middle that
 * is too big for one table can be cut into smaller ones.
 */
function anchors(a: string[], b: string[]): [number, number][] {
  const once = (list: string[]): Map<string, number> => {
    const at = new Map<string, number>();
    list.forEach((l, i) => at.set(l, at.has(l) ? -1 : i));
    return at;
  };
  const inB = once(b);
  const both: { i: number; j: number; prev: number }[] = [];
  const ends: number[] = []; // ends[k]: the run of k + 1 lines that ends first in [b]
  for (const [l, i] of once(a)) {
    const j = inB.get(l) ?? -1;
    if (i < 0 || j < 0) continue;
    let lo = 0, hi = ends.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (both[ends[mid]].j < j) lo = mid + 1; else hi = mid; }
    both.push({ i, j, prev: lo > 0 ? ends[lo - 1] : -1 });
    ends[lo] = both.length - 1;
  }
  const out: [number, number][] = [];
  for (let k = ends.length > 0 ? ends[ends.length - 1] : -1; k >= 0; k = both[k].prev) out.push([both[k].i, both[k].j]);
  return out.reverse();
}

/**
 * The longest run of pairs (i of [a], j of [b]) with equal values, in order: which old line is which new line. With
 * [weigh] the run whose lines weigh the most together, whole numbers.
 */
export function align(a: string[], b: string[], weigh?: (line: string) => number): { pairs: [number, number][]; whole: boolean } {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let ea = a.length, eb = b.length;
  while (ea > start && eb > start && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const pairs: [number, number][] = [];
  for (let i = 0; i < start; i++) pairs.push([i, i]);
  const n = ea - start, m = eb - start;
  let whole = true;
  if (n > 0 && m > 0 && n * m <= ALIGN_LIMIT) {
    const w = m + 1;
    const len = weigh ? new Float64Array((n + 1) * w) : new Uint32Array((n + 1) * w); // (weights add up to more than 32 bits)
    for (let i = n - 1; i >= 0; i--) {
      const own = weigh ? weigh(a[start + i]) : 1;
      for (let j = m - 1; j >= 0; j--) {
        len[i * w + j] = a[start + i] === b[start + j] ? len[(i + 1) * w + j + 1] + own : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++]);
      else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++;
      else j++;
    }
  }
  // A huge edited middle gets no table of its own (memory n*m): it is cut at lines that are there once. Without any, the
  // later passes still pair lines by place and by title.
  else if (n > 0 && m > 0) {
    const cuts = anchors(a.slice(start, ea), b.slice(start, eb));
    whole = cuts.length > 0;
    let i = start, j = start;
    for (const [ci, cj] of whole ? [...cuts, [n, m]] : []) {
      const part = align(a.slice(i, start + ci), b.slice(j, start + cj), weigh);
      for (const [x, y] of part.pairs) pairs.push([i + x, j + y]);
      whole &&= part.whole;
      if (ci < n) pairs.push([start + ci, start + cj]);
      i = start + ci + 1;
      j = start + cj + 1;
    }
  }
  for (let i = ea, j = eb; i < a.length; i++, j++) pairs.push([i, j]);
  return { pairs, whole };
}
