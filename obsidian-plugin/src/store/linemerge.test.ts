// Merging two versions of an .md file by line (EM2). Run with `npm test`.
import assert from 'node:assert/strict';
import { mergeLines } from './linemerge';
import type { Side } from './merge';

const L = (...lines: string[]): string => lines.join('\n');
const both = (base: string | null, mine: string, theirs: string, text: string, lost: Side | null, later: Side = 'mine'): void =>
  assert.deepEqual(mergeLines(base, mine, theirs, later), { text, lost });
const base = L('a', 'b', 'c', 'd', '');

// One side changed: that side, whole.
both(base, base, L('a', 'B', 'c', 'd', ''), L('a', 'B', 'c', 'd', ''), null);
both(base, L('a', 'B', 'c', 'd', ''), base, L('a', 'B', 'c', 'd', ''), null);
both(base, L('x'), L('x'), L('x'), null);
// Different lines on both sides: both, also when they are neighbours, and the rest byte for byte (spaces, a CR).
both(base, L('A', 'b', 'c', 'd', ''), L('a', 'b', 'c', 'D', ''), L('A', 'b', 'c', 'D', ''), null);
both(base, L('a', 'B', 'c', 'd', ''), L('a', 'b', 'C', 'd', ''), L('a', 'B', 'C', 'd', ''), null);
both(L('a  ', 'b\r', '\tc'), L('A', 'b\r', '\tc'), L('a  ', 'b\r', '\tC'), L('A', 'b\r', '\tC'), null);
both(base, L('A', 'B', 'c', 'd', ''), L('a', 'B', 'C', 'd', ''), L('A', 'B', 'C', 'd', ''), null);
// The same line on both: the later one, and which side lost.
both(base, L('a', 'mine', 'c', 'd', ''), L('a', 'theirs', 'c', 'D', ''), L('a', 'mine', 'c', 'D', ''), 'theirs', 'mine');
both(base, L('A', 'mine', 'c', 'd', ''), L('a', 'theirs', 'c', 'd', ''), L('A', 'theirs', 'c', 'd', ''), 'mine', 'theirs');
// Deleted on one side and changed on the other: a clash; deleted and untouched: gone.
both(base, L('a', 'c', 'd', ''), L('a', 'B', 'c', 'd', ''), L('a', 'B', 'c', 'd', ''), 'mine', 'theirs');
both(base, L('a', 'c', 'd', ''), L('a', 'b', 'c', 'D', ''), L('a', 'c', 'D', ''), null);
// Lines added at different places, at one spot (theirs, on disk already, first), and the same ones once.
both(base, L('new', 'a', 'b', 'c', 'd', ''), L('a', 'b', 'c', 'd', 'end', ''), L('new', 'a', 'b', 'c', 'd', 'end', ''), null);
both(base, L('a', 'b', 'm', 'c', 'd', ''), L('a', 'b', 't', 'c', 'd', ''), L('a', 'b', 't', 'm', 'c', 'd', ''), null);
both(base, L('a', 'b', 'x', 'c', 'd', ''), L('a', 'b', 'x', 'y', 'c', 'd', ''), L('a', 'b', 'x', 'y', 'c', 'd', ''), null);
both(base, L('a', 'b', 'x', 'y', 'c', 'd', ''), L('a', 'b', 'y', 'c', 'd', ''), L('a', 'b', 'x', 'y', 'c', 'd', ''), null);
// A line added right above one the other side changed.
both(base, L('a', 'm', 'b', 'c', 'd', ''), L('a', 'B', 'c', 'd', ''), L('a', 'm', 'B', 'c', 'd', ''), null);
// No shared version: the later whole text, the other lost.
both(null, 'mine', 'theirs', 'theirs', 'mine', 'theirs');
both(null, 'same', 'same', 'same', null);
both('', 'x', '', 'x', null);

// An empty line says nothing about where it was: lines are lined up by their words first, so the line that was changed on
// one side and taken away on the other is seen as the same one (it was merged into a wrong order, without a word).
both(L('b0', ''), L('b0', 'm'), L('', 'b0'), L('', 'b0', 'm'), 'theirs', 'mine');
both(L('b0', ''), L('b0', 'm'), L('', 'b0'), L('', 'b0'), 'mine', 'theirs');
// A line that is there more often, and one that was moved: where the result has lines in an order neither side has, or a
// line back that one side took away, it says so and the caller keeps a copy.
both(L('a', 'r', 'b'), L('r', 'a', 'b'), L('a', 'new', 'r', 'b'), L('new', 'r', 'a', 'b'), 'theirs');
both(L('a', 'b', 'c'), L('b', 'c'), L('b', 'a', 'c'), L('b', 'a', 'c'), 'theirs');
// A line moved on one side and another changed on the other is no clash.
both(L('a', 'b', 'c', 'd'), L('a', 'b', 'c', 'D'), L('b', 'a', 'c', 'd'), L('b', 'a', 'c', 'D'), null);

// A line put under one that the other side took away has no place left: it is under the card above that now, and that is said.
{
  const cards = L('- X', '    - Step', '- Y', '- Z', '');
  both(cards, L('- X', '    - Step', '- Z', ''), L('- X', '    - Step', '- Y', '  words', '- Z', ''), L('- X', '    - Step', '  words', '- Z', ''), 'mine', 'theirs');
  both(cards, L('- X', '    - Step', '- Z', ''), L('- X', '    - Step', '- Y', '    - New', '- Z', ''), L('- X', '    - Step', '    - New', '- Z', ''), 'theirs', 'mine');
  // One beside it, one under a card that was only reworded, and one under a card further up: no clash.
  both(cards, L('- X', '    - Step', '- Z', ''), L('- X', '    - Step', '- Y', '- New', '- Z', ''), L('- X', '    - Step', '- New', '- Z', ''), null);
  both(cards, L('- X', '    - Step', '- Y now', '- Z', ''), L('- X', '    - Step', '- Y', '    - New', '- Z', ''), L('- X', '    - Step', '- Y now', '    - New', '- Z', ''), null);
  both(cards, L('- X', '- Y', '- Z', ''), L('- X', '    - Step', '    - New', '- Y', '- Z', ''), L('- X', '    - New', '- Y', '- Z', ''), null);
  // Another card in its place is not the same one reworded.
  both(cards, L('- X', '    - Step', '- Wool', '- Z', ''), L('- X', '    - Step', '- Y', '    - New', '- Z', ''), L('- X', '    - Step', '- Wool', '    - New', '- Z', ''), 'mine', 'theirs');
  // The same for a lane.
  const lanes = L('## One', '', '- a', '', '## Two', '', '- b', '');
  both(lanes, L('## One', '', '- a', ''), L('## One', '', '- a', '', '## Two', '', '- b', '- c', ''), L('## One', '', '- a', ''), 'theirs', 'mine');
}

// A card taken out of the file on one side and moved in it, further in, on the other: it may be on the map now, so its being
// here too is said. And one that both sides dragged in, each to its own place. (Two sides that put in the same words at one
// place say so once.)
both(L('- a', '- b', '- c', ''), L('- a', '- b', ''), L('- a', '    - c', '- b', ''), L('- a', '    - c', '- b', ''), 'theirs', 'mine');
both(L('- a', '- b', ''), L('- c', '- a', '- b', ''), L('- a', '- b', '- c', ''), L('- c', '- a', '- b', '- c', ''), 'theirs', 'mine');
both(L('- a', '- b', '- c', '- d', '# Two', ''), L('- a', '- c', '- b', '- d', '# Two', ''), L('- a', '- c', '- d', '# Two', '- b', ''), L('- a', '- c', '- b', '- d', '# Two', '- b', ''), 'theirs', 'mine');
both(L('- a', '- b', ''), L('- a', '- b', '- c', ''), L('- a', '- b', '- c', ''), L('- a', '- b', '- c', ''), null);

// Random edits: a line only one side touched is never lost, the merge is the same whichever side is called mine (but for
// the order of lines added at one spot), and nothing that is in neither side appears.
{
  let seed = 7;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let round = 0; round < 400; round++) {
    const b = Array.from({ length: 1 + rnd(12) }, (_, i) => `l${i}`);
    const edit = (tag: string, only: number): string[] => b.flatMap((l, i) => {
      if (i % 2 !== only) return [l];
      const what = rnd(5);
      return what === 0 ? [`${l}${tag}`] : what === 1 ? [] : what === 2 ? [l, `${tag}${i}`] : [l];
    });
    const mine = edit('m', 0), theirs = edit('t', 1); // each side has its own lines: never the same one
    const r = mergeLines(b.join('\n'), mine.join('\n'), theirs.join('\n'), rnd(2) ? 'mine' : 'theirs');
    const out = r.text === '' ? [] : r.text.split('\n');
    const known = new Set([...mine, ...theirs]);
    for (const l of out) assert.ok(known.has(l), `round ${round}: "${l}" is in neither side`);
    assert.equal(new Set(out).size, out.length, `round ${round}: a line twice`);
    if (r.lost !== null) continue; // (a deleted last or first line can read as a change of its neighbour)
    for (const l of [...mine, ...theirs]) if (!b.includes(l)) assert.ok(out.includes(l), `round ${round}: "${l}" was typed and is gone\n${mine}\n${theirs}\n${out}`);
  }
}

// A very long file.
{
  const lines = Array.from({ length: 200_000 }, (_, i) => `line ${i}`);
  const base = lines.join('\n'), r = mergeLines(base, `mine\n${base}`, `${base}\ntheirs`, 'mine');
  assert.ok(r.text === `mine\n${base}\ntheirs` && r.lost === null);
}

// Changes far apart in a very long text are no clash.
{
  const lines = Array.from({ length: 2600 }, (_, i) => `line ${i}`);
  const with_ = (change: (l: string[]) => void): string => { const l = [...lines]; change(l); return l.join('\n'); };
  const mine = with_((l) => { l.splice(2500, 0, 'mine b'); l.splice(5, 0, 'mine a'); }), theirs = with_((l) => { l[1200] = 'theirs'; });
  const both = with_((l) => { l[1200] = 'theirs'; l.splice(2500, 0, 'mine b'); l.splice(5, 0, 'mine a'); });
  assert.deepEqual(mergeLines(lines.join('\n'), mine, theirs, 'mine'), { text: both, lost: null });
}

console.log('merge by line ok');
