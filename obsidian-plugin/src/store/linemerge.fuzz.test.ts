// Random three-way line merges with a fixed seed (from the review of 2026-12-23; the rules of linemerge.test.ts, with
// empty and repeated lines and both sides changing the same places). With nothing lost: no new line of either side is
// missing, no deletion is undone, an untouched line stays and the order holds. With a loser: it is the earlier side, and
// every new line of the other is there. Run with `npm test`.
import assert from 'node:assert/strict';
import { mergeLines } from './linemerge';

let seed = 12345;
const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const ri = (n: number): number => Math.floor(rnd() * n);
let uid = 0;

/** [base] with a few lines added, removed or rewritten; new lines are marked with [tag], and some are empty. */
function edit(base: string[], tag: string, dup: boolean): string[] {
  const out = [...base];
  for (let i = ri(4); i > 0; i--) {
    const what = ri(3), at = ri(out.length + 1);
    if (what === 0) out.splice(at, 0, dup && rnd() < 0.3 ? '' : `${tag}${uid++}`);
    else if (what === 1 && out.length) out.splice(ri(out.length), 1);
    else if (out.length) out[ri(out.length)] = `${tag}${uid++}`;
  }
  return out;
}

for (let round = 0; round < 20000; round++) {
  const dup = rnd() < 0.3;
  const base = Array.from({ length: ri(8) }, (_, i) => (dup && rnd() < 0.3 ? '' : `b${i}`));
  const mine = edit(base, 'm', dup), theirs = edit(base, 't', dup);
  for (const later of ['mine', 'theirs'] as const) {
    const r = mergeLines(base.join('\n'), mine.join('\n'), theirs.join('\n'), later);
    const out = r.text.split('\n');
    const why = (what: string): string => `round ${round}: ${what} ${JSON.stringify({ base, mine, theirs, later, out, lost: r.lost })}`;
    const has = (side: string[]): void => { for (const l of side) if (/^[mt]\d/.test(l)) assert.ok(out.includes(l), why(`${l} is missing`)); };
    if (r.lost !== null) {
      assert.equal(r.lost, later === 'mine' ? 'theirs' : 'mine', why('wrong loser'));
      has(r.lost === 'mine' ? theirs : mine);
      continue;
    }
    for (const side of [mine, theirs]) {
      has(side);
      for (const l of base) if (/^b/.test(l) && !side.includes(l)) assert.ok(!out.includes(l), why(`the deletion of ${l} is undone`));
      const kept = side.filter((l) => l !== '' && out.includes(l));
      assert.deepEqual(out.filter((l) => kept.includes(l)), kept, why('order'));
    }
    for (const l of base) if (/^b/.test(l) && mine.includes(l) && theirs.includes(l)) assert.ok(out.includes(l), why(`untouched ${l} is gone`));
  }
}
