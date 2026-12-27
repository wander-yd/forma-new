// The master map is found again by its central Node when another program moved its file. Run with `npm test`.
import assert from 'node:assert/strict';
import { MasterMap, pickMaster } from './mastermap';

function world(files: Record<string, string>, path: string, id: string) {
  const w = {
    files, path, id, told: [] as string[], kept: 0,
    master: null as unknown as MasterMap,
  };
  w.master = new MasterMap({
    now: () => ({ path: w.path, id: w.id }),
    keep: async (p, i) => { w.path = p; w.id = i; w.kept++; },
    exists: (p) => p in w.files,
    idOf: async (p) => w.files[p] ?? null,
    find: async (i) => { const hits = Object.keys(w.files).filter((p) => w.files[p] === i); return hits.length === 1 ? hits[0] : null; },
    tell: (m) => w.told.push(m),
  });
  return w;
}

async function run(): Promise<void> {
  // Kept from before ids were: the id is learnt, and nothing is said or written twice.
  const a = world({ 'Master.forma': 'm' }, 'Master.forma', '');
  await a.master.check();
  await a.master.check();
  assert.deepEqual([a.path, a.id, a.kept, a.told], ['Master.forma', 'm', 1, []]);
  // Moved while Obsidian was closed.
  a.files = { 'Life/Master.forma': 'm', 'Other.forma': 'x' };
  await a.master.check();
  assert.deepEqual([a.path, a.id], ['Life/Master.forma', 'm']);
  assert.deepEqual(a.told, ['the master map was moved: it is Life/Master.forma now']);
  // Another file at its path is believed (someone put it there, or picked it on another device).
  const b = world({ 'Master.forma': 'new', 'Old/Master.forma': 'm' }, 'Master.forma', 'm');
  await b.master.check();
  assert.deepEqual([b.path, b.id, b.told], ['Master.forma', 'new', []]);
  // Gone, never known by id, or two copies: left as it is, to be picked again.
  for (const [files, id] of [[{}, 'm'], [{ 'B.forma': 'm' }, ''], [{ 'B.forma': 'm', 'C.forma': 'm' }, 'm']] as [Record<string, string>, string][]) {
    const c = world(files, 'Master.forma', id);
    await c.master.check();
    assert.deepEqual([c.path, c.kept, c.told], ['Master.forma', 0, []]);
  }
  // Another one is picked while the vault is read: its id is learnt too.
  const e = world({ 'New.forma': 'n' }, 'Master.forma', 'gone');
  const looking = e.master.check();
  e.path = 'New.forma'; e.id = '';
  await e.master.check();
  await looking;
  assert.deepEqual([e.path, e.id], ['New.forma', 'n']);
  // Which of several files it is.
  assert.equal(pickMaster(['Life/M.forma', 'M.xmind', 'M (conflict 2026-12-20 1312).forma', 'M.sync-conflict-20261227-101112-ABCDEFG.forma']), 'Life/M.forma');
  assert.equal(pickMaster(['A.forma', 'B.forma']), null);
  assert.equal(pickMaster(['A.xmind']), 'A.xmind');
  // None picked: nothing is looked for.
  const d = world({ 'B.forma': 'm' }, '', '');
  await d.master.check();
  assert.equal(d.kept, 0);
}

run().catch((e) => { console.error(e); process.exit(1); });
