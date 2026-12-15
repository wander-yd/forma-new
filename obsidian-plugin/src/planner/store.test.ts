// Day Planner storage (src/planner/store.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { emptyDay, setRange, setQuarter } from './model';
import { Files, PlannerStore, dayPath, dateKey, shiftDate, serializeDay } from './store';

class FakeFiles implements Files {
  data = new Map<string, string>();
  dirs = new Set<string>();
  async exists(p: string) { return this.data.has(p) || this.dirs.has(p); }
  async read(p: string) { const v = this.data.get(p); if (v === undefined) throw new Error('nofile'); return v; }
  async write(p: string, d: string) { this.data.set(p, d); }
  async mkdir(p: string) { this.dirs.add(p); }
}

(async () => {
  assert.equal(dayPath('planner/', '2026-12-04'), 'planner/2026-12-04.json');
  assert.throws(() => dayPath('planner', '2026-12-4'));
  assert.equal(dateKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');

  const f = new FakeFiles();
  const s = new PlannerStore(f);

  // missing → empty, not corrupt; saving an empty day creates nothing
  assert.deepEqual(await s.load('2026-12-04'), { day: emptyDay('2026-12-04'), corrupt: false, text: null });
  await s.save(emptyDay('2026-12-04'));
  assert.equal(f.data.size, 0);

  // round trip, folder created
  let d = setQuarter(emptyDay('2026-12-04'), 9, 'work');
  d = setRange(d, 10, 11, 'relax');
  await s.save(d);
  assert.ok(f.dirs.has('planner'));
  assert.equal(f.data.get('planner/2026-12-04.json'), serializeDay(d));
  assert.deepEqual((await s.load('2026-12-04')).day, d);

  // clearing a day that has a file writes the empty day (doesn't leave stale data)
  await s.save(emptyDay('2026-12-04'));
  assert.deepEqual((await s.load('2026-12-04')).day, emptyDay('2026-12-04'));

  // corrupt file is flagged, not thrown
  f.data.set('planner/2026-12-05.json', '{oops');
  const bad = await s.load('2026-12-05');
  assert.equal(bad.corrupt, true);
  assert.deepEqual(bad.day, emptyDay('2026-12-05'));

  // changed elsewhere (another device, Syncthing) since it was read: not overwritten
  const g = new FakeFiles(), t = new PlannerStore(g);
  const P = 'planner/2026-12-06.json';
  g.data.set(P, serializeDay(setRange(emptyDay('2026-12-06'), 8, 8, 'work')));
  const open = async (date: string) => { const r = await t.load(date); t.remember(date, r.text); return r.day; };
  const mine = setRange(await open('2026-12-06'), 9, 9, 'relax');
  const theirs = serializeDay(setRange(emptyDay('2026-12-06'), 8, 10, 'sleep'));
  g.data.set(P, theirs);
  assert.equal(await t.save(mine), 'changed');
  assert.equal(g.data.get(P), theirs, 'the other device\'s version is kept');
  // after reading it again, saving works
  const again = setRange(await open('2026-12-06'), 9, 9, 'relax');
  assert.equal(await t.save(again), 'saved');
  assert.equal(g.data.get(P), serializeDay(again));
  // a file that appeared elsewhere after we read "no file" is not overwritten either
  assert.deepEqual(await open('2026-12-07'), emptyDay('2026-12-07'));
  g.data.set('planner/2026-12-07.json', theirs.replace('2026-12-06', '2026-12-07'));
  assert.equal(await t.save(setRange(emptyDay('2026-12-07'), 1, 1, 'work')), 'changed');
  // our own saves in a row, not awaited one by one (fast taps): no false clash
  const quick = [1, 2, 3].map((h) => t.save(setRange(again, h, h, 'work')));
  assert.deepEqual(await Promise.all(quick), ['saved', 'saved', 'saved']);
  // a save made on the old version while a reload is under way: checked against the old version, so a file
  // changed elsewhere is still not overwritten even though the reload has been adopted meanwhile
  const base = await open('2026-12-06');
  const late = t.save(setRange(base, 5, 5, 'work'));
  const other = serializeDay(setRange(emptyDay('2026-12-06'), 0, 0, 'sleep'));
  g.data.set(P, other);
  t.remember('2026-12-06', other);
  assert.equal(await late, 'changed');
  assert.equal(g.data.get(P), other);
  // a day never read (e.g. first save of a fresh store) is written as before
  assert.equal(await new PlannerStore(g).save(setRange(emptyDay('2026-12-08'), 1, 1, 'work')), 'saved');

  console.log('planner store ok');
})().catch((e) => { console.error(e); process.exit(1); });
// field order is fixed whatever order the objects were built in
assert.match(serializeDay({ date: 'x', hours: [{ category: 'work', hour: 1 } as never], quarters: [], checkpoints: [] }), /"hour": 1,\s+"category"/);
