// Trial of highlights in the EPUB reader: name a passage by its words, find it again, draw it without touching the page. Not plugin code.
const SKIP = /[\s\u00ad\u200b-\u200d\u2060\ufeff\ufffd]/;
/** The letters of a chapter without blanks (two programs differ in those), and where each one is. rt: the small reading above a word. */
export function letters(root, rt = false) {
  const w = document.createTreeWalker(root, 4), node = [], at = []; let s = '';
  for (let n; (n = w.nextNode());) { if (!rt && n.parentElement?.closest('rt,rp')) continue; for (let i = 0; i < n.length; i++) if (!SKIP.test(n.data[i])) { s += n.data[i]; node.push(n); at.push(i); } }
  return { s, node, at };
}
export const fold = (t) => [...t].filter((c) => !SKIP.test(c)).join('');
const N = 64;
export function name(root, range) {
  const L = letters(root); let a = -1, b = -1;
  for (let i = 0; i < L.s.length; i++) if (range.comparePoint(L.node[i], L.at[i]) === 0 && range.comparePoint(L.node[i], L.at[i] + 1) === 0) { if (a < 0) a = i; b = i + 1; }
  return a < 0 ? null : { text: L.s.slice(a, b), before: L.s.slice(Math.max(0, a - N), a), after: L.s.slice(b, b + N), progression: a / L.s.length, a, b };
}
/** Same words, most alike around it, then nearest. null when it is there more than once and nothing around it tells which. */
export function find(L, m) {
  const q = fold(m.text), B = fold(m.before ?? ''), A = fold(m.after ?? ''); if (!q) return null;
  let best = -1, ctx = -1, n = 0; const want = (m.progression ?? 0) * L.s.length;
  for (let i = L.s.indexOf(q); i >= 0; i = L.s.indexOf(q, i + 1)) { n++; let b = 0, a = 0;
    while (b < B.length && i - 1 - b >= 0 && B[B.length - 1 - b] === L.s[i - 1 - b]) b++; while (a < A.length && A[a] === L.s[i + q.length + a]) a++;
    if (a + b > ctx || (a + b === ctx && Math.abs(i - want) < Math.abs(best - want))) { best = i; ctx = a + b; } }
  if (!n || (n > 1 && ctx < 8)) return null;
  return [best, best + q.length];
}
export function range(L, [a, b]) { const r = new Range(); r.setStart(L.node[a], L.at[a]); r.setEnd(L.node[b - 1], L.at[b - 1] + 1); return r; }
/** As the phone and KOReader may say it: without the small readings above words, or with them. */
export function findIn(root, m) { for (const rt of [false, true]) { const L = letters(root, rt), f = find(L, m); if (f) return range(L, f); } return null; }
