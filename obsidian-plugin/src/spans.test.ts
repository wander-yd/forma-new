// The rules of src/spans.ts on their own, and random edits: after each one every Node that was not touched is in the
// frames it was in, and in no other. What a person does with it, and the note, merge and file paths: spansfollow.test.ts.
import assert from 'node:assert/strict';
import { type RawTopic, attached, findTopic } from './xmind';
import { ViewHost } from './viewhost';
import { addChild, addSibling, deleteTopics, floatTopics, moveTopic, moveTopics } from './edit';
import { mergeMaps } from './store/merge';
import { topLevel } from './selection';
import { IDS_KEY, copySpans, dropSpans, joinSpans, keepSpans, mergeSpans, settleSpans, spansOf, spansToKeep } from './spans';

type Json = Record<string, unknown>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
const parent = (kids: string, ...frames: Json[]): RawTopic => ({ ...node('p', ...[...kids].map((k) => node(k))), boundaries: frames });
const read = (t: RawTopic): string[] => spansOf(t).map((s) => s.ids.join(''));

// ---- reading: the ids say what is meant, numbers only when there are none
assert.deepEqual(read(parent('abcde', { id: '1', range: '(1,2)' })), ['bc']);
assert.deepEqual(read(parent('abcde', { id: '1', range: '(3,9)' })), ['de'], 'numbers past the end: what is there');
assert.deepEqual(read(parent('abcde', { id: '1', range: '(5,6)' }, { id: '2', range: 'master' }, { id: '3', range: 'what' }, { id: '4' })), [], 'nothing there, the Node itself, not readable');
assert.deepEqual(read(parent('xabcde', { id: '1', range: '(1,2)', [IDS_KEY]: ['b', 'c'] })), ['bc'], 'a Forma that does not know the ids moved the numbers');
assert.deepEqual(read(parent('abxc', { id: '1', range: '(0,2)', [IDS_KEY]: ['a', 'b', 'c'] })), ['abxc'], 'one put in between belongs to it');
assert.deepEqual(read(parent('abvwxyzc', { id: '1', range: '(0,2)', [IDS_KEY]: ['a', 'b', 'c'] })), ['ab'], 'one taken far away does not pull the others in');
assert.deepEqual(read(parent('abc', { id: '1', range: '(0,1)', [IDS_KEY]: [] })), [], 'no ids: it points at nothing, whatever the numbers say');
assert.deepEqual(read(parent('abc', { id: '1', range: '(0,1)', [IDS_KEY]: ['gone'] })), []);
{
  const t = { ...parent('abc'), summaries: [{ id: '1', range: '(0,1)', topicId: 's' }, { id: '2', range: '(2,2)', topicId: 'none' }] } as RawTopic;
  t.children!.summary = [node('s')];
  assert.deepEqual(spansOf(t).map((s) => [s.kind, s.ids.join(''), s.topic?.id ?? null]), [['summary', 'ab', 's'], ['summary', 'c', null]]);
}
assert.deepEqual(spansOf({ id: 'p', boundaries: 'damaged' }), []);

// ---- ids beside the numbers, and the same objects when there is nothing to write
{
  const t = parent('abc', { id: '1', range: '(1,2)', title: 'T', style: { fill: 'x' } });
  keepSpans(t);
  assert.deepEqual(t.boundaries, [{ id: '1', range: '(1,2)', title: 'T', style: { fill: 'x' }, [IDS_KEY]: ['b', 'c'] }]);
  const same = t.boundaries;
  keepSpans(t);
  settleSpans(t, clone(t));
  settleSpans(t);
  assert.equal(t.boundaries, same);
  joinSpans(t, 'a', ['b']);
  assert.equal(t.boundaries, same, 'beside a Node in no frame');
}
// A frame without an id is followed too (by its place in the list).
{
  const before = parent('abc', { range: '(1,2)' });
  const after = clone(before);
  after.children!.attached!.unshift(node('n'));
  settleSpans(after, before);
  assert.deepEqual(read(after), ['bc']);
}
// Entries that are no frames stay as they are; a list left empty goes.
{
  const t = parent('ab', { id: '1', range: '(0,0)' }, { id: '2', range: 'master' });
  dropSpans(t);
  assert.deepEqual(t.boundaries, [{ id: '2', range: 'master' }]);
  const u = parent('ab', { id: '1', range: '(0,0)' });
  dropSpans(u);
  assert.ok(!('boundaries' in u));
}
// What a note keeps names the Nodes; only what is over the children when the frame round the Node itself stays.
{
  const t = parent('ab', { id: '1', range: '(0,0)' }, { id: '2', range: 'master' });
  assert.deepEqual(spansToKeep(t, true).boundaries, [{ id: '1', range: '(0,0)', [IDS_KEY]: ['a'] }]);
  assert.equal(spansToKeep(t, false).boundaries!.length, 2);
  assert.ok(!JSON.stringify(t).includes(IDS_KEY), 'the Node itself is not changed');
}
// A copy names the copies; a Node that was not copied is no longer in it.
{
  const t = parent('ab', { id: '1', range: '(0,1)', [IDS_KEY]: ['a', 'b'] });
  copySpans(t, new Map([['a', 'A']]), () => 'new');
  assert.deepEqual(t.boundaries, [{ id: 'new', range: '(0,1)', [IDS_KEY]: ['A'] }]);
}
// The summary's own Node takes in all that it summed up: it cannot go under itself, so it stands on its own.
{
  const before = { ...parent('abc'), boundaries: undefined, summaries: [{ id: '1', range: '(1,2)', topicId: 's' }] } as unknown as RawTopic;
  before.children!.summary = [node('s')];
  const after = clone(before);
  const [a, b, c] = after.children!.attached!;
  after.children!.attached = [a];
  (after.children!.summary as RawTopic[])[0].children = { attached: [b, c] };
  settleSpans(after, before);
  assert.deepEqual(attached(after).map((t) => t.id), ['a', 's']);
  assert.deepEqual(attached(findTopic(after, 's')!).map((t) => t.id), ['b', 'c']);
}
// Entries that cannot be told apart are for the caller to choose whole.
assert.equal(mergeSpans([], [{ range: '(0,0)' }], [], 'mine', (_b, m) => m, Object.is), null);

// ---- random edits
let seed = 7;
const rnd = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
const every = (t: RawTopic): RawTopic[] => [t, ...Object.values(t.children ?? {}).flatMap((l) => (Array.isArray(l) ? (l as RawTopic[]).flatMap(every) : []))];

/** A map of three branches with 3 to 7 children, each with some frames and summaries. */
function randomMap(): RawTopic {
  let n = 0;
  const branches = [0, 1, 2].map((i) => {
    const p = node(`p${i}`, ...Array.from({ length: 3 + rnd(5) }, () => (rnd(4) === 0 ? node(`n${n++}`, node(`n${n++}`), node(`n${n++}`)) : node(`n${n++}`))));
    const spans = (kind: string, count: number): Json[] => Array.from({ length: count }, (_, k) => {
      const from = rnd(attached(p).length), to = Math.min(attached(p).length - 1, from + rnd(3));
      return { id: `${kind}${i}${k}`, range: `(${from},${to})`, title: `${kind}${i}${k}` };
    });
    p.boundaries = spans('f', rnd(3));
    p.summaries = spans('s', rnd(3)).map((s) => ({ id: s.id, range: s.range, topicId: `t${s.id as string}` }));
    if ((p.summaries as Json[]).length) p.children!.summary = (p.summaries as Json[]).map((s) => node(s.topicId as string));
    return p;
  });
  return node('root', ...branches);
}

/** Every span, by its id: where it is and what it is round. The ids and the numbers must say the same. */
function spansIn(root: RawTopic): Map<string, { at: string; ids: string[] }> {
  const out = new Map<string, { at: string; ids: string[] }>();
  for (const t of every(root)) {
    for (const s of spansOf(t)) {
      const kids = attached(t).map((c) => c.id), from = kids.indexOf(s.ids[0]);
      if (s.entry[IDS_KEY]) {
        assert.deepEqual(s.entry[IDS_KEY], s.ids);
        assert.equal(s.entry.range, `(${from},${from + s.ids.length - 1})`);
      }
      assert.ok(!out.has(s.entry.id as string), 'a span is there once');
      out.set(s.entry.id as string, { at: t.id, ids: s.ids });
    }
  }
  return out;
}

/** The last edit did not say which of two neighbours it moved: one more may be in a frame then, but none that nobody moved is out of it. */
let untold = false;

/** One random edit of the map under [root]; the Nodes it moves, adds beside or takes away. */
function randomEdit(root: RawTopic): Set<string> {
  untold = false;
  const kids = every(root).filter((t) => t.id !== 'root' && !every(root).some((x) => ((x.children?.summary as RawTopic[] | undefined) ?? []).some((s) => findTopic(s, t.id))));
  if (kids.length === 0) return new Set();
  const some = topLevel(root, Array.from({ length: 1 + rnd(3) }, () => kids[rnd(kids.length)].id));
  const one = some[0];
  switch (rnd(8)) {
    case 0: addSibling(root, one, rnd(2) === 0); return new Set();
    case 1: addChild(root, one); return new Set();
    case 2: deleteTopics(root, some); return new Set(some);
    case 3: floatTopics(root, [one], [{ x: 0, y: 0 }]); return new Set([one]);
    case 4: case 5: {
      // One after another, as a board does with several cards.
      const to = kids[rnd(kids.length)].id, slot = rnd(6);
      untold = true;
      for (const id of some) moveTopic(root, id, to, slot);
      return new Set(some);
    }
    default: {
      const to = kids[rnd(kids.length)].id;
      moveTopics(root, some, to, rnd(6));
      return new Set(some);
    }
  }
}

for (let run = 0; run < 150; run++) {
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, notice: () => {},
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }),
  });
  host.open({ entries: {}, sheets: [{ id: 'sheet', rootTopic: randomMap() }] });
  const root = (): RawTopic => host.doc!.sheets[0].rootTopic;
  const texts = [JSON.stringify(root())];
  for (let step = 0; step < 12; step++) {
    const before = clone(root()), was = spansIn(before);
    let touched = new Set<string>();
    if (!host.change(() => { touched = randomEdit(root()); return 'root'; })) continue;
    const now = spansIn(root()), there = new Map(every(root()).map((t) => [t.id, t])), had = new Set(every(before).map((t) => t.id));
    const say = `run ${run} step ${step}`;
    for (const [id, w] of was) {
      const n = now.get(id);
      const stay = w.ids.filter((x) => !touched.has(x) && there.has(x));
      if (stay.length > 0) {
        assert.ok(n, `${say}: ${id} is still there`);
        assert.equal(n.at, w.at, `${say}: ${id} is on the same Node`);
        for (const x of stay) assert.ok(n.ids.includes(x), `${say}: ${x} is still in ${id}`);
      }
      for (const x of n?.ids ?? []) {
        const words = (findTopic(before, w.at)!.children!.summary as RawTopic[] | undefined)?.some((s) => s.id === x);
        assert.ok(untold || w.ids.includes(x) || touched.has(x) || !had.has(x) || words, `${say}: ${x} was not in ${id} and nobody put it there`);
      }
    }
    for (const id of now.keys()) assert.ok(was.has(id), `${say}: no span appears`);
    // The words of a summary are lost only with the Node it was on.
    for (const t of every(before)) for (const s of (t.children?.summary as RawTopic[] | undefined) ?? []) assert.ok(there.has(s.id) || !there.has(t.id), `${say}: ${s.id}`);
    assert.equal(there.size, every(root()).length, `${say}: no Node twice`);
    const settled = JSON.stringify(root());
    settleSpans(root(), before);
    settleSpans(root());
    assert.equal(JSON.stringify(root()), settled, `${say}: nothing left to put right`);
    texts.push(settled);
  }
  for (let i = texts.length - 2; i >= 0; i--) { host.undo(); assert.equal(JSON.stringify(root()), texts[i]); }
}

// ---- random edits on two devices, merged
for (let run = 0; run < 200; run++) {
  const base = randomMap();
  const touched = new Set<string>();
  let guessed = false; // (a board's moves, one by one, do not say which Nodes were moved)
  const side = (): RawTopic => {
    const t = clone(base);
    for (let i = 1 + rnd(3); i > 0; i--) {
      const before = clone(t);
      for (const id of randomEdit(t)) touched.add(id);
      guessed ||= untold;
      settleSpans(t, before);
    }
    return t;
  };
  const doc = (rootTopic: RawTopic) => ({ entries: {}, sheets: [{ id: 'sheet', rootTopic }] });
  const mine = side(), theirs = side(), texts = [mine, theirs].map((t) => JSON.stringify(t));
  const merged = mergeMaps(doc(base), doc(mine), doc(theirs), rnd(2) ? 'mine' : 'theirs').doc.sheets[0].rootTopic;
  assert.deepEqual([mine, theirs].map((t) => JSON.stringify(t)), texts, 'what is merged is not changed');
  const all = every(merged), ids = new Set(all.map((t) => t.id));
  assert.equal(ids.size, all.length, `merge ${run}: no Node twice`);
  const M = spansIn(mine), T = spansIn(theirs), now = spansIn(merged);
  for (const [id, s] of now) {
    // Both sides have the Node in it, at the same place: it is in it.
    const m = M.get(id), t = T.get(id);
    if (m && t && m.at === s.at && t.at === s.at) for (const x of m.ids) if (t.ids.includes(x) && attached(findTopic(merged, s.at)!).some((c) => c.id === x)) assert.ok(s.ids.includes(x), `merge ${run}: ${x} in ${id}`);
  }
  // Neither side moved it or took it away, and it is where it was: it is in every frame it was in, and the frame is there.
  if (!guessed) for (const [id, s] of spansIn(base)) {
    const at = findTopic(merged, s.at);
    for (const x of s.ids) if (!touched.has(x) && at && attached(at).some((c) => c.id === x)) assert.ok(now.get(id)?.at === s.at && now.get(id)!.ids.includes(x), `merge ${run}: ${x} is still in ${id}`);
  }
  // A span both sides have is not lost while anything either side has in it is still there (when none of it went to another Node).
  for (const [id, m] of M) {
    const t = T.get(id), kids = t?.at === m.at ? attached(findTopic(merged, m.at) ?? merged).map((c) => c.id) : [];
    const either = [...m.ids, ...(t?.ids ?? [])];
    if (either.some((x) => kids.includes(x)) && either.every((x) => kids.includes(x) || !ids.has(x))) assert.ok(now.has(id), `merge ${run}: ${id} is lost`);
  }
  // Every Node of a summary has its bracket (its words can be seen), and the other way round.
  for (const t of all) {
    const topics = ((t.children?.summary as RawTopic[] | undefined) ?? []).map((s) => s.id).sort();
    assert.deepEqual(((t.summaries as Json[] | undefined) ?? []).map((s) => s.topicId).sort(), topics, `merge ${run}: brackets and their Nodes on ${t.id}`);
  }
}
console.log('spans ok');
