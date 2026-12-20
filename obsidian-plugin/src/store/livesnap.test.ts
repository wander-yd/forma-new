// The snapshot of the live map and its fuse (docs/design/undo-save-shared.md, I7b; src/store/livesnap.ts).
import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { FUSE_EVERY, FUSE_SMALL, LiveSnapshot, type Sheets, type SnapshotTools, fuse, roomOfSteps } from './livesnap';
import { share, thaw } from './snapshot';
import { MapStore } from './mapstore';

const map = (nodes: number, words = 'a Node'): RawSheet[] => {
  const kids: RawTopic[] = Array.from({ length: nodes }, (_, i) => ({ id: `n${i}`, title: `${words} ${i}`, children: { attached: [{ id: `n${i}k`, title: 'child' }] } }));
  return [{ id: 'sheet', title: 'Sheet 1', rootTopic: { id: 'root', title: 'Central Node', children: { attached: kids } } }];
};
const text = (v: unknown): string => JSON.stringify(v);

/** Runs [f] and says how many times JSON.stringify was called with a whole map (a list of sheets) meanwhile. */
function wholeMaps(f: () => void): number {
  const real = JSON.stringify;
  let n = 0;
  JSON.stringify = ((...a: Parameters<typeof JSON.stringify>) => {
    const v = a[0] as unknown;
    if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'object' && v[0] !== null && 'rootTopic' in v[0]) n++;
    return real(...a);
  }) as typeof JSON.stringify;
  try { f(); } finally { JSON.stringify = real; }
  return n;
}

/** Runs [f] with the fuse in [mode]; what it counted meanwhile is not left behind for the run's own check (test-setup.ts). */
function withFuse(mode: typeof fuse.mode, f: () => void): number {
  const was = { ...fuse };
  fuse.mode = mode;
  fuse.trips = 0;
  try { f(); return fuse.trips; } finally { fuse.mode = was.mode; fuse.trips = was.trips; }
}

// The same object while nothing changed, another one when something did; undo's copy can be changed and its step comes back.
{
  const live = map(5);
  const s = new LiveSnapshot();
  const a = s.take(live);
  assert.equal(s.take(live), a, 'nothing changed: the same snapshot');
  assert.equal(text(a), text(live));
  live[0].rootTopic.children!.attached![2].title = 'changed';
  const b = s.take(live);
  assert.notEqual(b, a);
  assert.equal(b[0].rootTopic.children!.attached![1], a[0].rootTopic.children!.attached![1], 'a branch that did not change is the same object');
  assert.equal(text(b), text(live));
  assert.ok(Object.isFrozen(b[0].rootTopic), 'frozen');
  const back = s.thaw(a);
  s.put(a);
  assert.equal(text(back), text(a));
  assert.ok(!Object.isFrozen(back[0].rootTopic), 'the copy can be changed');
  assert.equal(s.take(back), a, 'the map put back is its step');
  back[0].rootTopic.title = 'again';
  assert.notEqual(s.take(back), a);
  assert.ok(s.walked() >= 0);
  assert.equal(s.walked(), 0, 'asked once');
  assert.equal(s.tripped, null);
}
console.log('ok - live snapshot');

// How often the fuse compares: a small map every time, a big one the first time and then one time in FUSE_EVERY.
{
  const small = map(20), big = map(1200, 'a longer title that makes the text of the map long enough to count as big');
  assert.ok(text(small).length <= FUSE_SMALL && text(big).length > FUSE_SMALL);
  const trips = withFuse('usual', () => {
    const s = new LiveSnapshot();
    assert.equal(wholeMaps(() => { for (let i = 0; i < 10; i++) s.take(small); }), 20, 'small: the map and the snapshot as text, every time');
    const b = new LiveSnapshot();
    assert.equal(wholeMaps(() => b.take(big)), 2, 'big: the first time (its size is not known yet)');
    assert.equal(wholeMaps(() => { for (let i = 0; i < FUSE_EVERY - 1; i++) { big[0].rootTopic.title = `t${i}`; b.take(big); } }), 0, 'then not');
    assert.equal(wholeMaps(() => b.take(big)), 2, `the ${FUSE_EVERY}th time again`);
    const snap = b.take(big);
    // What undo puts back is counted apart from the snapshots taken: the first one is compared, then one in FUSE_EVERY,
    // whatever number of snapshots is taken in between.
    assert.equal(wholeMaps(() => b.thaw(snap)), 2, 'the first undo');
    assert.equal(wholeMaps(() => { for (let i = 0; i < FUSE_EVERY - 1; i++) { b.thaw(snap); } }), 0, 'then not');
    assert.equal(wholeMaps(() => b.thaw(snap)), 2, `the ${FUSE_EVERY}th undo again`);
    assert.equal(wholeMaps(() => { for (let i = 0; i < FUSE_EVERY - 2; i++) { b.take(big); } }), 0, 'thaws did not use up the snapshots\' count');
    assert.equal(wholeMaps(() => b.take(big)), 2, 'nor reset it');
    assert.equal(wholeMaps(() => { for (let i = 0; i < FUSE_EVERY - 1; i++) { b.thaw(snap); } }), 0, 'and the other way round');
    assert.equal(wholeMaps(() => b.thaw(snap)), 2);
    // A big map that became small is checked every time from its next check on.
    const shrunk = new LiveSnapshot();
    shrunk.take(big);
    for (let i = 0; i < FUSE_EVERY; i++) shrunk.take(small);
    assert.equal(wholeMaps(() => shrunk.take(small)), 2);
  });
  assert.equal(trips, 0);
  assert.equal(withFuse('always', () => { const s = new LiveSnapshot(); s.take(big); assert.equal(wholeMaps(() => s.take(big)), 2, 'always: every time, whatever the size'); }), 0);
  assert.equal(withFuse('off', () => { const s = new LiveSnapshot(); assert.equal(wholeMaps(() => { s.take(small); s.take(big); s.thaw(s.take(big)); }), 0, 'off: never'); }), 0);
}
console.log('ok - how often the fuse compares');

// A share() that goes wrong: the fuse goes at that very snapshot, the snapshot handed out is right, and from then on the
// old way (the whole text) decides, with the same answers.
{
  /** Wrong from the [at]th call on, for good: once the fuse went, share() is not asked again. */
  const wrongOnce = (at: number, how: 'not seen' | 'other'): SnapshotTools => {
    let n = 0;
    return {
      thaw,
      share: ((old, live, hints) => {
        const right = share(old, live, hints);
        if (++n < at) return right;
        if (how === 'not seen' && old) return old;
        const copy = JSON.parse(JSON.stringify(right)) as RawSheet[];
        copy[0].rootTopic.title = 'not what the map says';
        return copy;
      }) as typeof share,
    };
  };
  for (const how of ['not seen', 'other'] as const) {
    const told: string[] = [];
    const live = map(6);
    const trips = withFuse('usual', () => {
      const s = new LiveSnapshot((why) => told.push(why), wrongOnce(3, how));
      const a = s.take(live);
      assert.equal(s.take(live), a);
      live[0].rootTopic.title = 'changed';
      const b = s.take(live); // the third walk: share() is wrong here
      assert.equal(text(b), text(live), 'the snapshot handed out is what the map is');
      assert.notEqual(b, a, 'and the change is seen');
      assert.equal(told.length, 1);
      assert.equal(told[0], how === 'not seen' ? 'a change of the map was not seen' : 'a snapshot was not what the map is');
      assert.equal(s.tripped, told[0]);
      // The old way from here on: the same snapshot while the text is the same, another when it is not.
      assert.equal(s.take(live), b);
      live[0].rootTopic.children!.attached!.pop();
      const c = s.take(live);
      assert.notEqual(c, b);
      assert.equal(text(c), text(live));
      const back = s.thaw(b);
      s.put(b);
      assert.equal(text(back), text(b));
      assert.equal(s.take(back), b, 'undo: the step is the snapshot again');
      assert.equal(told.length, 1, 'told once');
    });
    assert.equal(trips, 1);
  }
  // Wrong on a walk where nothing changed: no change is reported.
  {
    const live = map(4);
    const trips = withFuse('usual', () => {
      const s = new LiveSnapshot(undefined, wrongOnce(2, 'other'));
      const a = s.take(live);
      assert.equal(s.take(live), a, 'the snapshot before is still what the map is');
      assert.notEqual(s.tripped, null);
    });
    assert.equal(trips, 1);
  }
  // A thaw() that goes wrong: undo puts back the step all the same.
  {
    const live = map(4);
    const trips = withFuse('usual', () => {
      const badThaw = ((snap: Sheets) => { const t = thaw(snap) as RawSheet[]; t[0].rootTopic.children!.attached!.pop(); return t; }) as typeof thaw;
      const told: string[] = [];
      const s = new LiveSnapshot((why) => told.push(why), { share, thaw: badThaw });
      const a = s.take(live);
      const back = s.thaw(a);
      assert.equal(text(back), text(a));
      assert.deepEqual(told, ['the map put back by undo was not the step']);
      assert.equal(text(s.thaw(a)), text(a), 'and the next ones are made the old way');
    });
    assert.equal(trips, 1);
  }
}
console.log('ok - the fuse goes and the old way takes over');

// The room undo steps take: a hundred steps of a big map are a small part of one map.
{
  // 40 branches of 50 Nodes each, every Node with a child: 4,041 Nodes.
  const live = map(40);
  for (const b of live[0].rootTopic.children!.attached!) b.children = { attached: map(50, `under ${b.id}`)[0].rootTopic.children!.attached!.map((t) => ({ ...t, id: `${b.id}-${t.id}` })) };
  const s = new LiveSnapshot();
  const steps: Sheets[] = [];
  const whole = roomOfSteps([s.take(live)], null);
  for (let i = 0; i < 100; i++) {
    steps.push(s.take(live));
    live[0].rootTopic.children!.attached![i % 40].children!.attached![(i * 7) % 50].title = `a new title, number ${i}`;
  }
  const now = s.take(live);
  assert.ok(s.walked() > 0, 'the time the walks took is kept for the speed report');
  const room = roomOfSteps(steps, now);
  assert.ok(whole > 200_000, `one map of 4,000 Nodes is big (${whole})`);
  assert.ok(room > 100 * 500 && room < whole / 2, `a hundred steps hold the changed Nodes and the lists above them, not a hundred maps (${room} of ${whole})`);
  assert.equal(roomOfSteps([now], now), 0, 'a step that is the map itself takes nothing more');
  assert.equal(roomOfSteps([], now), 0);
  console.log(`ok - the room undo steps take (100 steps ${Math.round(room / 1024)} KB, one map ${Math.round(whole / 1024)} KB)`);
}

// In the store: an undo makes the map a copy of the step and the step's own snapshot is the map's again (so the steps
// around it go on sharing with it); what the report says about the room.
{
  const doc = { sheets: map(30), entries: {} };
  const store = new MapStore(doc, { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0 });
  const a = store.snapshot();
  assert.equal(store.snapshot(), a);
  assert.equal(store.edit(() => true), false, 'an edit that changes nothing');
  assert.equal(store.edit((d) => { d.sheets[0].rootTopic.children!.attached![3].title = 'new'; return true; }), true);
  const b = store.snapshot();
  assert.notEqual(b, a);
  assert.deepEqual(store.history.snapshots, [a], 'the step is the snapshot from before the edit');
  const room = store.undoRoom();
  assert.ok(room > 0 && room < 1000, `one step of one changed title: ${room} bytes`);
  assert.deepEqual(store.step(false, 'x'), { selected: '' });
  assert.equal(store.snapshot(), a, 'undo: the very snapshot of the step');
  assert.equal(doc.sheets[0].rootTopic.children!.attached![3].title, 'a Node 3');
  assert.ok(!Object.isFrozen(doc.sheets[0].rootTopic), 'the map can be changed');
  assert.deepEqual(store.history.snapshots, [b], 'and redo holds the map from before the undo');
  assert.deepEqual(store.step(true, null), { selected: 'x' });
  assert.equal(store.snapshot(), b);
  assert.equal(store.step(true, null), undefined, 'nothing more to do again');
  assert.equal(store.fuseWent, null);
  assert.ok(store.walked() >= 0);
}
console.log('ok - undo steps in the store are snapshots');

// After the fuse went snapshots share nothing (each is a parsed copy of the whole map), so an undo step is kept as the
// map's text, as before I7: a hundred whole copies of a big map as objects would take several times the room. Steps from
// before stay the snapshots they are, and undo and redo put back the same maps either way.
{
  const doc = { sheets: map(30), entries: {} };
  let shares = 0;
  const tools: SnapshotTools = {
    thaw,
    share: ((old, live, hints) => (++shares < 4 ? share(old, live, hints) : (old ?? share(old, live, hints)))) as typeof share, // from the 4th walk on no change is seen
  };
  const told: string[] = [];
  const texts: string[] = [];
  const trips = withFuse('usual', () => {
    const store = new MapStore(doc, { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0 }, (why) => told.push(why), tools);
    const edit = (title: string): void => { texts.push(text(doc.sheets)); assert.equal(store.edit((d) => { d.sheets[0].rootTopic.title = title; return true; }), true); };
    edit('one'); // walks 1 and 2: the fuse holds
    assert.equal(store.fuseWent, null);
    edit('two'); // walk 4 misses the change: the fuse goes, the edit is still seen
    assert.equal(told.length, 1);
    edit('three');
    edit('four');
    const steps = store.history.snapshots;
    assert.equal(steps.length, 4);
    assert.equal(typeof steps[0], 'object', 'a step from before the fuse went is the snapshot it was');
    assert.deepEqual(steps.slice(1), texts.slice(1), 'steps made on the old way are kept as text (the step of the edit the fuse went in, too)');
    assert.equal(text(steps[0]), texts[0]);
    assert.ok(store.undoRoom() >= 2 * (texts[2].length + texts[3].length), 'the report counts the text');
    // All the way back and forth: the maps are the ones from before each edit.
    const end = text(doc.sheets);
    for (let i = 3; i >= 0; i--) { assert.ok(store.step(false, null)); assert.equal(text(doc.sheets), texts[i], `undo ${4 - i}`); }
    assert.equal(store.step(false, null), undefined);
    assert.ok(!Object.isFrozen(doc.sheets) && !Object.isFrozen(doc.sheets[0].rootTopic), 'a step from before the fuse went is put back as a copy that can be changed');
    assert.ok(store.history.snapshots.every((x) => typeof x === 'string'), 'what redo holds was put there on the old way: text');
    for (let i = 1; i <= 4; i++) { assert.ok(store.step(true, null)); assert.equal(text(doc.sheets), i < 4 ? texts[i] : end, `redo ${i}`); }
    assert.equal(store.edit(() => true), false, 'and an edit that changes nothing is still none');
    assert.equal(told.length, 1);
  });
  assert.equal(trips, 1);
}
console.log('ok - after the fuse went undo steps are text');


// A run of undos on a big map: each undo takes one snapshot and thaws one step, in turn. Counted together, one time in
// FUSE_EVERY (an even number) fell on the same kind every time, so with the wrong start a hundred undos never compared
// the map put back with its step. Takes and thaws are counted apart: whatever came before the run, a thaw that goes
// wrong is caught within FUSE_EVERY undos, and the maps put back are the right ones.
for (const extra of [0, 1]) {
  const doc = { sheets: map(1200, 'a longer title that makes the text of the map long enough to count as big'), entries: {} };
  let thaws = 0, wrong = 0;
  const tools: SnapshotTools = {
    share,
    thaw: ((snap) => { // right the first time (the first undo is always compared), wrong from then on
      const live = thaw(snap) as RawSheet[];
      if (++thaws > 1) { live[0].rootTopic.children!.attached![7].title = 'LOST'; wrong++; }
      return live as never;
    }) as typeof thaw,
  };
  const texts: string[] = [];
  const trips = withFuse('usual', () => {
    const store = new MapStore(doc, { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0 }, undefined, tools);
    for (let i = 0; i < 60; i++) { texts.push(text(doc.sheets)); store.edit((d) => { d.sheets[0].rootTopic.title = `e${i}`; return true; }); }
    for (let i = 0; i < extra; i++) store.snapshot(); // one more take before the run (a speed report, an edit that changed nothing)
    let undone = 0;
    while (store.fuseWent === null && store.step(false, null)) undone++;
    assert.ok(store.fuseWent !== null, `extra takes ${extra}: the fuse went (after ${undone} undos, ${wrong} wrong maps)`);
    assert.ok(wrong <= FUSE_EVERY, `extra takes ${extra}: within ${FUSE_EVERY} undos, got ${wrong}`);
    while (store.step(false, null)) undone++;
    assert.equal(undone, 60);
    assert.equal(text(doc.sheets), texts[0], 'once the fuse went the maps put back are the steps');
  });
  assert.equal(trips, 1);
}
console.log('ok - a run of undos on a big map compares what undo puts back');

// verify(): what a file being hidden or closed asks for (I7c: a save is handed the snapshot). Snapshots taken since the
// map was last compared are compared now; when none was, or the file is on the old way already, nothing is made into text.
{
  const big = map(1200, 'a longer title that makes the text of the map long enough to count as big');
  const trips = withFuse('usual', () => {
    const s = new LiveSnapshot();
    s.take(big); // (compared: the first of a big map)
    assert.equal(wholeMaps(() => s.verify(big)), 0, 'nothing taken since the map was compared');
    big[0].rootTopic.title = 'changed';
    const a = s.take(big);
    assert.equal(wholeMaps(() => s.verify(big)), 2, 'a snapshot taken and not compared: the map and the snapshot as text');
    assert.equal(s.take(big), a, 'the snapshot is the one from before');
    assert.equal(wholeMaps(() => s.verify(big)), 2, 'taken again since');
    assert.equal(wholeMaps(() => s.verify(big)), 0);
    assert.equal(s.tripped, null);
  });
  assert.equal(trips, 0);
  // On the old way (here the fuse went in a thaw, with snapshots taken and not compared before it) there is nothing to compare.
  const told: string[] = [];
  assert.equal(withFuse('usual', () => {
    const wrong: SnapshotTools = { share, thaw: ((snap) => { const live = thaw(snap) as RawSheet[]; live[0].rootTopic.title = 'wrong'; return live as never; }) as typeof thaw };
    const s = new LiveSnapshot((why) => told.push(why), wrong);
    s.take(big);
    const a = s.take(big);
    s.take(big);
    s.thaw(a); // the first thaw is compared: the fuse goes
    assert.equal(told.length, 1);
    assert.equal(wholeMaps(() => s.verify(big)), 0, 'on the old way: nothing');
  }), 1);
  assert.equal(withFuse('off', () => { const s = new LiveSnapshot(); s.take(big); s.take(big); assert.equal(wholeMaps(() => s.verify(big)), 0, 'off: never'); }), 0);
}
console.log('ok - a file hidden or closed compares what was not compared');
