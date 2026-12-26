// The rules of the free frame (src/frame.ts, docs/design/boundary-summary.md, B4): what is saved, what is in which frame, how a
// frame grows round it, and its corners pulled. Then the same over many random maps. Run with `npm test`.

import assert from 'node:assert/strict';
import { type FramesNow, type Thing, CORNERS, FRAME_KEY, FREE, addFrame, contentsOf, cornerAt, encloses, foldedAway, foldedOf, foldedOver, frameRound, freeFrames, grown, heldBy, holds, isFreeFrame, layFrames, pulledCorner, sameArea, saveArea, savedArea, setFolded, setTint, tintOf } from './frame';
import type { Area } from './treeframes';
import type { RawTopic } from './xmind';

const at = (x: number, y: number, w: number, h: number): Area => ({ x, y, w, h });
const thing = (id: string, a: Area): Thing => ({ id, own: a, at: a });
const homes = (now: FramesNow): Record<string, string> => Object.fromEntries([...now.things.values()].map((t) => [t.id, t.home]));

// What is a frame, and what is saved: the corner and the size in tenths; other fields stay; nonsense from elsewhere is put right on reading.
{
  assert.ok(isFreeFrame({ id: 'f', [FRAME_KEY]: {} }));
  for (const bad of [null, true, [], 'x']) assert.ok(!isFreeFrame({ id: 'f', [FRAME_KEY]: bad }), `${JSON.stringify(bad)} is no frame`);
  assert.ok(!isFreeFrame({ id: 'f', [FRAME_KEY]: {}, children: { attached: [{ id: 'x' }] } }), 'one that holds Nodes (an older Forma let one be dropped on it) is drawn as the Node it became: nothing is out of sight');
  const t: RawTopic = { id: 'f', title: 'Trip', position: { x: 1, y: 2 }, [FRAME_KEY]: { width: 300, height: 200, color: '#abc' } };
  assert.deepEqual(savedArea(t), at(1, 2, 300, 200));
  saveArea(t, at(10.04, 20.06, 310, 210));
  assert.deepEqual([t.position, t[FRAME_KEY]], [{ x: 10, y: 20.1 }, { width: 310, height: 210, color: '#abc' }]);
  assert.deepEqual([savedArea({ id: 'f', position: { x: 0, y: 0 }, [FRAME_KEY]: { width: 'wide', height: -3 } }).w, savedArea({ id: 'f', position: { x: 0, y: 0 }, [FRAME_KEY]: { width: 2, height: 2 } }).h], [FREE.w, FREE.leastH]);
  const root: RawTopic = { id: 'root', children: { detached: [{ id: 'n' }] } };
  addFrame(root, 'new', at(5, 5, 100, 100));
  assert.deepEqual([freeFrames(root).map((f) => f.id), (root.children!.detached as RawTopic[]).map((f) => f.id)], [['new'], ['n', 'new']], 'at the end: no other floating Node changes its place in the list');
  assert.equal(frameRound([]), null);
  const round = frameRound([at(0, 0, 100, 40), at(200, 100, 50, 50)])!;
  assert.deepEqual(round, at(-FREE.pad, -FREE.top, 250 + 2 * FREE.pad, 150 + FREE.top + FREE.pad));
}

// In a frame: half of it or more. In the smaller of two; a frame in a larger one is in it.
{
  const big = { id: 'big', at: at(0, 0, 1000, 800) }, small = { id: 'small', at: at(100, 100, 300, 200) };
  assert.ok(holds(small.at, at(350, 150, 100, 50)) && !holds(small.at, at(351, 150, 100, 50)));
  const now = layFrames([big, small], [thing('in', at(150, 150, 50, 50)), thing('beside', at(600, 150, 50, 50)), thing('out', at(2000, 0, 50, 50))], null);
  assert.deepEqual(homes(now), { in: 'small', beside: 'big', small: 'big' });
  assert.deepEqual([[...contentsOf(now, ['big'])].sort(), [...contentsOf(now, ['small'])]], [['beside', 'in', 'small'], ['in']]);
  assert.deepEqual(contentsOf(now, ['big', 'small']).has('small'), false, 'what is asked about is not its own contents');
}

// It grows round what is in it, and only an edit that made something larger is to be saved; it never gets smaller by itself.
{
  const f = { id: 'f', at: at(0, 0, 300, 200) }, note = (h: number): Thing => thing('n', at(20, 40, 100, h));
  const first = layFrames([f], [note(100)], null);
  assert.ok(sameArea(first.drawn.get('f')!, f.at) && first.changed.size === 0);
  const longer = layFrames([f], [note(400)], first);
  assert.deepEqual(longer.drawn.get('f'), at(0, 0, 300, 440 + FREE.pad), 'a note that grew past half of it is still in it');
  assert.deepEqual([...longer.changed], ['f']);
  const saved = { id: 'f', at: longer.drawn.get('f')! }, shorter = layFrames([saved], [note(50)], longer);
  assert.deepEqual([shorter.drawn.get('f'), shorter.changed.size], [saved.at, 0], 'shorter again: the frame stays');
  const opened = layFrames([f], [thing('n', at(20, 40, 100, 180))], null);
  assert.ok(opened.drawn.get('f')!.h > 200 && opened.changed.size === 0, 'a file opened on a device with a wider font: drawn larger, nothing to save');
  assert.equal(layFrames([f], [thing('n', at(20, 40, 100, 180))], opened).changed.size, 0, 'nor at the next draw');
  const moved = layFrames([f], [thing('n', at(280, 40, 100, 100))], first);
  assert.deepEqual(homes(moved), {}, 'moved mostly out of it: out');
}

// Something in a frame made much larger from any side or corner stays in it, and the frame grows round it; the same size elsewhere is moved, and out.
{
  const f = { id: 'f', at: at(0, 0, 400, 300) }, small = at(20, 40, 150, 90), big = { w: 700, h: 420 };
  const were = layFrames([f], [thing('p', small)], null);
  for (const c of CORNERS) {
    const to = cornerAt(small, c), a = at(c[1] === 'w' ? to.x : to.x - big.w, c[0] === 'n' ? to.y : to.y - big.h, big.w, big.h);
    const now = layFrames([f], [thing('p', a)], were);
    assert.ok(now.things.get('p')?.home === 'f' && encloses(now.drawn.get('f')!, a) && now.changed.has('f'), `${c} stays`);
  }
  assert.equal(layFrames([f], [thing('p', { ...small, x: 380 })], were).things.size, 0);
}

// Something that grows stays in its frame, though one as large or smaller beside it would hold half of it now; a new frame, or one that was moved there, takes it.
{
  const f = { id: 'f', at: at(0, 0, 300, 66) }, g = { id: 'g', at: at(0, 70, 300, 64) }, n = at(20, 30, 100, 20), long = at(20, 30, 100, 100);
  const were = layFrames([f, g], [thing('n', n)], null), now = layFrames([f, g], [thing('n', long)], were);
  assert.equal(now.things.get('n')?.home, 'f');
  assert.ok(encloses(now.drawn.get('f')!, long));
  assert.equal(layFrames([{ id: 'f', at: now.drawn.get('f')! }, g], [thing('n', long)], null).things.get('n')?.home, 'f', 'and when the file is opened again');
  const small = { id: 's', at: at(10, 20, 120, 40) };
  assert.equal(layFrames([f, small], [thing('n', n)], were).things.get('n')?.home, 's');
}

// A corner pulled: the opposite one stays, and there is a least size.
for (const c of CORNERS) {
  const a = at(100, 100, 300, 200), p = cornerAt(a, c);
  assert.deepEqual(pulledCorner(a, c, p), a);
  const b = pulledCorner(a, c, { x: p.x + (c[1] === 'w' ? 5000 : -5000), y: p.y + (c[0] === 'n' ? 5000 : -5000) });
  assert.deepEqual([b.w, b.h], [FREE.leastW, FREE.leastH]);
  const other = CORNERS.find((x) => x[0] !== c[0] && x[1] !== c[1])!;
  assert.deepEqual(cornerAt(b, other), cornerAt(a, other), `${c}: the opposite corner stays`);
}

// Over random maps. Raise the count by hand when the rules change.
{
  let seed = 7;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const area = (m: number): Area => at(rnd(1500), rnd(1500), 20 + rnd(m), 20 + rnd(m));
  for (let run = 0; run < 1500; run++) {
    let frames = Array.from({ length: 1 + rnd(5) }, (_, i) => ({ id: `f${i}`, at: at(rnd(1500), rnd(1500), 80 + rnd(900), 60 + rnd(900)) }));
    let things = Array.from({ length: rnd(8) }, (_, i) => thing(`n${i}`, area(300)));
    let now = layFrames(frames, things, null);
    for (let step = 0; step < 4; step++) {
      const say = `run ${run}, step ${step}`;
      for (const t of now.things.values()) {
        const f = now.drawn.get(t.home)!;
        assert.ok(encloses(f, t.at), `${say}: ${t.id} is all in ${t.home}`);
        assert.ok(!contentsOf(now, [t.id]).has(t.id), `${say}: nothing is in itself`);
      }
      for (const f of frames) assert.ok(encloses(now.drawn.get(f.id)!, f.at), `${say}: drawn no smaller than saved`);
      // Saved as drawn, it is drawn the same again (one can grow over something beside it: a few rounds, never without end).
      for (let n = 0; ; n++) {
        const saved = frames.map((f) => ({ id: f.id, at: now.drawn.get(f.id)! })), again = layFrames(saved, things, now);
        assert.ok(n < 20, `${say}: it comes to rest`);
        frames = saved;
        const same = frames.every((f) => sameArea(again.drawn.get(f.id)!, f.at));
        now = again;
        if (same) break;
      }
      assert.equal(now.changed.size, 0, `${say}: nothing left to save`);
      // Opened again, only what stands nearly whole in a smaller frame too can be in that one instead.
      const opened = layFrames(frames, things, null);
      for (const t of things) {
        const a = homes(now)[t.id], b = homes(opened)[t.id];
        if (a !== b) assert.ok(a !== undefined && b !== undefined && holds(opened.at.get(b)!, t.at, 0.8), `${say}: ${t.id} is where it was when opened again`);
      }
      // Carried with all that is in it, everything keeps its home.
      const f = frames[rnd(frames.length)], going = contentsOf(now, [f.id]).add(f.id), far = (a: Area): Area => ({ ...a, x: a.x + 100000 });
      const alone = layFrames(frames.filter((x) => going.has(x.id)).map((x) => ({ id: x.id, at: far(x.at) })), things.filter((t) => going.has(t.id)).map((t) => thing(t.id, far(t.at))), now);
      for (const id of going) if (id !== f.id) assert.equal(homes(alone)[id], homes(now)[id], `${say}: ${id} is where it was`);
      // One thing gets larger or is moved.
      if (things.length > 0) {
        const i = rnd(things.length), a = things[i].at;
        things = things.map((t, k) => (k !== i ? t : thing(t.id, rnd(2) ? { ...a, w: a.w + rnd(200), h: a.h + rnd(400) } : area(300))));
        now = layFrames(frames, things, now);
      }
    }
  }
  const f = at(0, 0, 100, 100);
  assert.deepEqual(grown(f, []), f);
}

// Folded and coloured (B5): both are saved inside the frame's own field. A folded frame holds what it was folded with, takes nothing
// else in and does not grow; in a larger frame it counts by its bar.
{
  const f: RawTopic = { id: 'f', position: { x: 0, y: 0 }, [FRAME_KEY]: { width: 400, height: 300 } };
  assert.deepEqual([foldedOf(f), tintOf(f)], [null, null]);
  setFolded(f, ['b', 'a']);
  setTint(f, 2);
  assert.deepEqual([foldedOf(f), tintOf(f), savedArea(f)], [['a', 'b'], 2, at(0, 0, 400, 300)], 'in the order of the ids, so two devices save the same');
  setFolded(f, []);
  assert.deepEqual(foldedOf(f), [], 'folded with nothing in it is still folded');
  setFolded(f, null);
  setTint(f, null);
  assert.deepEqual(f[FRAME_KEY], { width: 400, height: 300 });

  // What is listed but was moved far off is in sight again; what is under a hidden Node is hidden with it.
  const root: RawTopic = { id: 'root', children: { detached: [
    { id: 'f', position: { x: 0, y: 0 }, [FRAME_KEY]: { width: 400, height: 300, folded: ['in', 'gone', 'far'] } },
    { id: 'in', position: { x: 100, y: 100 }, children: { attached: [{ id: 'under' }] } },
    { id: 'far', position: { x: 2000, y: 100 } },
  ] } };
  assert.deepEqual([...heldBy(root).get('f')!], ['in']);
  assert.deepEqual([[...foldedAway(root)].sort(), foldedOver(root, 'under'), foldedOver(root, 'far')], [['in', 'under'], ['f'], []]);
  // The outer one comes first, whatever their order in the file.
  const nested: RawTopic = { id: 'r', children: { detached: [{ id: 'inner', position: { x: 50, y: 50 }, [FRAME_KEY]: { width: 100, height: 100, folded: ['x'] } }, { id: 'outer', position: { x: 0, y: 0 }, [FRAME_KEY]: { width: 300, height: 300, folded: ['inner', 'x'] } }, { id: 'x', position: { x: 80, y: 80 } }] } };
  assert.deepEqual(foldedOver(nested, 'x'), ['outer', 'inner']);

  const saved = at(0, 0, 400, 300), things = [thing('in', at(40, 60, 100, 40)), thing('new', at(200, 60, 100, 40))];
  const open = layFrames([{ id: 'f', at: saved }], things, null);
  assert.deepEqual(homes(open), { in: 'f', new: 'f' });
  const shut = layFrames([{ id: 'f', at: saved, holds: new Set(['in']) }], [thing('in', at(40, 60, 900, 900)), things[1]], open);
  assert.deepEqual([homes(shut), shut.drawn.get('f'), shut.changed.size], [{ in: 'f' }, saved, 0], 'nothing comes in, and a thing grown out of sight does not push the edge');
  // Folded, it is the bar that a larger frame has in it.
  const two = layFrames([{ id: 'big', at: at(-50, -50, 600, 200) }, { id: 'f', at: saved, holds: new Set<string>() }], [], null);
  assert.deepEqual([two.things.get('f')?.home, two.drawn.get('big')!.h], ['big', 200]);
}

console.log('free frame rules ok');
