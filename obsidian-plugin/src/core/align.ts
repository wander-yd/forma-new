// Lining up two lists of lines: which line of the old one is which line of the new one. Used to give a note's lines what
// was kept for them (note/keep.ts) and to merge two versions of a text by line (store/linemerge.ts).

/** The most cells the line table may have (a 2,000 by 2,000 edited middle): about 16 MB. */
const ALIGN_LIMIT = 4_000_000;

/** The longest run of pairs (i of [a], j of [b]) with equal values, in order: which old line is which new line. */
export function align(a: string[], b: string[]): { pairs: [number, number][]; whole: boolean } {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let ea = a.length, eb = b.length;
  while (ea > start && eb > start && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const pairs: [number, number][] = [];
  for (let i = 0; i < start; i++) pairs.push([i, i]);
  const n = ea - start, m = eb - start;
  // A huge edited middle gets no table (memory n*m): the later passes still pair lines by place and by title.
  if (n > 0 && m > 0 && n * m <= ALIGN_LIMIT) {
    const w = m + 1;
    const len = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        len[i * w + j] = a[start + i] === b[start + j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++]);
      else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++;
      else j++;
    }
  }
  for (let i = ea, j = eb; i < a.length; i++, j++) pairs.push([i, j]);
  return { pairs, whole: n === 0 || m === 0 || n * m <= ALIGN_LIMIT };
}
