// Box sizes kept on this device (docs/design/grey-boards.md, G1): what is kept, when it is used, when it is dropped, when it is written.
import assert from 'node:assert/strict';
import { DeviceSizes, MAX_BOXES, MAX_FILES, filesToDrop, hashKey, parseRecord, sameSize, type SizeBacking, type SizeRecord } from './devicesizes';

/** A backing in memory, and a clock and timers the test turns by hand. */
function setup(stored: SizeRecord[] = []) {
  const disk = new Map(stored.map((r) => [r.path, r]));
  const log: string[] = [];
  const backing: SizeBacking & { failRead?: boolean; failWrite?: boolean; slowRead?: Promise<void> } = {
    async read(path) {
      log.push(`read ${path}`);
      if (backing.slowRead) await backing.slowRead;
      if (backing.failRead) throw new Error('no storage');
      return disk.get(path) ?? null;
    },
    async write(rec) {
      if (backing.failWrite) throw new Error('full');
      log.push(`write ${rec.path} ${Object.keys(rec.notes).length}`);
      disk.set(rec.path, rec);
    },
    async remove(path) { log.push(`remove ${path}`); disk.delete(path); },
  };
  let now = 1000;
  const timers: { at: number; f: () => void }[] = [];
  const sizes = new DeviceSizes(backing, {
    now: () => now,
    later: (f, ms) => { const t = { at: now + ms, f }; timers.push(t); return () => { timers.splice(timers.indexOf(t) >>> 0, 1); }; },
  });
  /** Time goes on by [ms]: timers that are due run. */
  const wait = async (ms: number) => {
    now += ms;
    for (const t of timers.filter((x) => x.at <= now)) { timers.splice(timers.indexOf(t), 1); t.f(); }
    await new Promise((r) => setTimeout(r, 0));
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { sizes, backing, disk, log, wait, settle };
}
const rec = (path: string, fp: string, notes: Record<string, [number, number]>): SizeRecord => ({ v: 1, path, fp, at: 5, notes });

// ---- keys: a hash, the same text the same hash, any change another
{
  assert.equal(hashKey('a|b|text'), hashKey('a|b|text'), 'the same key hashes the same');
  assert.notEqual(hashKey('a|b|text'), hashKey('a|b|texu'), 'another key hashes differently');
  assert.notEqual(hashKey('300|x'), hashKey('x|300'), 'the order counts');
  assert.match(hashKey('anything'), /^[0-9a-z]{1,12}$/, 'a short plain string (no words of the note are kept)');
  assert.ok(!hashKey('secret words').includes('secret'), 'the text is not in it');
  assert.ok(sameSize({ w: 100, h: 50 }, { w: 100.4, h: 50 }), 'half a pixel is the same size');
  assert.ok(!sameSize({ w: 100, h: 50 }, { w: 101, h: 50 }), 'a pixel more is not');
}

// ---- reading a record from storage: anything wrong is no record
{
  const good = rec('a.forma', 'fp', { k1: [10, 20] });
  assert.deepEqual(parseRecord(JSON.parse(JSON.stringify(good)), 'a.forma'), good, 'a record comes back as it went');
  assert.equal(parseRecord(null, 'a.forma'), null);
  assert.equal(parseRecord('text', 'a.forma'), null);
  assert.equal(parseRecord({ ...good, v: 2 }, 'a.forma'), null, 'another format number is not read');
  assert.equal(parseRecord({ ...good, path: 'b.forma' }, 'a.forma'), null, 'a record of another file is not read');
  assert.equal(parseRecord({ ...good, fp: 7 }, 'a.forma'), null);
  assert.equal(parseRecord({ ...good, notes: { k: [1] } }, 'a.forma'), null, 'a size that is not two numbers is not read');
  assert.equal(parseRecord({ ...good, notes: { k: [NaN, 3] } }, 'a.forma'), null);
  assert.equal(parseRecord({ ...good, notes: { k: [-1, 3] } }, 'a.forma'), null);
  const many: Record<string, [number, number]> = {};
  for (let i = 0; i < MAX_BOXES + 50; i++) many[`k${i}`] = [1, 1];
  assert.equal(Object.keys(parseRecord({ ...good, notes: many }, 'a.forma')!.notes).length, MAX_BOXES, 'at most the most boxes are read');
}

// ---- which files keep a record: the newest MAX_FILES
{
  const list = Array.from({ length: MAX_FILES + 3 }, (_, i) => ({ path: `f${i}`, at: i }));
  assert.deepEqual(filesToDrop(list).sort(), ['f0', 'f1', 'f2'], 'the files used longest ago go');
  assert.deepEqual(filesToDrop(list.slice(0, MAX_FILES)), [], 'nothing goes while there is room');
}

async function run(): Promise<void> {
// ---- a size kept is used again, only for the same device look
{
  const { sizes, settle } = setup([rec('a.forma', 'fp1', { [hashKey('note one')]: [120, 44] })]);
  const f = sizes.file('a.forma');
  assert.equal(f.get('fp1', 'note one'), undefined, 'the record has not been read yet: nothing is waited for, the note is measured');
  await settle();
  assert.deepEqual(f.get('fp1', 'note one'), { w: 120, h: 44 }, 'once read, the kept size is used');
  assert.equal(f.get('fp1', 'note two'), undefined, 'a note that was not kept has none');
  assert.equal(f.get('fp2', 'note one'), undefined, 'a different device look (font, pixel ratio, phone) uses none of them');
  assert.equal(sizes.file('a.forma'), f, 'a second tab of the same file shares the same sizes');
  assert.equal(f.stats().used, 1, 'one kept size was used');
}

// ---- a record that arrives late is used from then on, not waited for
{
  let release = (): void => {};
  const { sizes, backing, settle } = setup([rec('a.forma', 'fp', { [hashKey('n')]: [50, 60] })]);
  backing.slowRead = new Promise<void>((r) => { release = r; });
  const f = sizes.file('a.forma');
  f.put('fp', 'other', { w: 1, h: 2 }); // measured while the record was on its way
  release();
  await settle();
  assert.deepEqual(f.get('fp', 'n'), { w: 50, h: 60 }, 'the late record is used');
  assert.deepEqual(f.get('fp', 'other'), { w: 1, h: 2 }, 'what was measured meanwhile is kept too');
}

// ---- storage that fails is the same as nothing kept
{
  const { sizes, backing, wait } = setup();
  backing.failRead = true;
  backing.failWrite = true;
  const f = sizes.file('a.forma');
  f.put('fp', 'n', { w: 3, h: 4 });
  assert.deepEqual(f.get('fp', 'n'), { w: 3, h: 4 }, 'it is still kept in memory');
  await wait(3000); // the write fails: nothing is thrown
}

// ---- written 2 s after the last new size, with only what this open used and measured
{
  const { sizes, disk, wait, settle } = setup([rec('a.forma', 'fp', { [hashKey('old')]: [9, 9], [hashKey('kept')]: [7, 8] })]);
  const f = sizes.file('a.forma');
  await settle();
  f.get('fp', 'kept');
  f.put('fp', 'new', { w: 30, h: 40 });
  await wait(1500);
  assert.equal(disk.get('a.forma')!.at, 5, 'not yet: the page is not idle');
  f.put('fp', 'new2', { w: 31, h: 41 });
  await wait(1500);
  assert.equal(disk.get('a.forma')!.at, 5, 'another size restarts the wait');
  await wait(600);
  const w = disk.get('a.forma')!;
  assert.deepEqual(Object.keys(w.notes).sort(), [hashKey('kept'), hashKey('new'), hashKey('new2')].sort(), 'the unused old size is not written again');
  assert.equal(w.fp, 'fp');
  assert.deepEqual(w.notes[hashKey('new')], [30, 40]);
}

// ---- nothing new, nothing written
{
  const { sizes, log, wait, settle } = setup([rec('a.forma', 'fp', { [hashKey('kept')]: [7, 8] })]);
  const f = sizes.file('a.forma');
  await settle();
  assert.ok(f.get('fp', 'kept'));
  await wait(5000);
  assert.ok(!log.some((l) => l.startsWith('write')), `no write when every size was already kept (${log.join(', ')})`);
}

// ---- a new device look replaces the old record (the old sizes are not kept beside it)
{
  const { sizes, disk, wait, settle } = setup([rec('a.forma', 'old', { [hashKey('kept')]: [7, 8] })]);
  const f = sizes.file('a.forma');
  await settle();
  assert.equal(f.get('new', 'kept'), undefined);
  f.put('new', 'kept', { w: 70, h: 80 });
  await wait(2100);
  const w = disk.get('a.forma')!;
  assert.equal(w.fp, 'new');
  assert.deepEqual(w.notes, { [hashKey('kept')]: [70, 80] });
}

// ---- a kept size that was wrong twice: this device's record of the file is dropped
{
  const { sizes, disk, log, wait, settle } = setup([rec('a.forma', 'fp', { [hashKey('a')]: [1, 1], [hashKey('b')]: [2, 2] })]);
  const f = sizes.file('a.forma');
  await settle();
  assert.ok(f.get('fp', 'a'));
  f.wrong('fp', 'a', { w: 5, h: 5 });
  assert.deepEqual(f.get('fp', 'a'), { w: 5, h: 5 }, 'the right size replaces the wrong one');
  assert.ok(f.get('fp', 'b'), 'one wrong size does not drop the others');
  f.wrong('fp', 'b', { w: 6, h: 6 });
  assert.equal(f.get('fp', 'a'), undefined, 'after the second wrong size nothing kept is used any more');
  assert.equal(f.get('fp', 'b'), undefined);
  assert.equal(f.stats().wrong, 2);
  await wait(2100);
  assert.ok(log.includes('remove a.forma') || !disk.has('a.forma'), 'the record is removed from the device');
  const after = f.get('fp', 'a');
  assert.equal(after, undefined, 'and stays unused for this session');
}

// ---- the record of a file nobody opens is not read; reading is once per file
{
  const { sizes, log, settle } = setup([rec('a.forma', 'fp', {})]);
  sizes.file('a.forma');
  sizes.file('a.forma');
  await settle();
  assert.deepEqual(log, ['read a.forma'], 'read once, only for the file opened');
}
  // ---- wrong sizes are counted for each open: two wrong ones in two separate opens do not drop the record
  {
    const { sizes, log, settle } = setup([rec('a.forma', 'fp', { [hashKey('a')]: [1, 1], [hashKey('b')]: [2, 2] })]);
    const f = sizes.file('a.forma');
    await settle();
    f.wrong('fp', 'a', { w: 5, h: 5 });
    f.opened();
    f.wrong('fp', 'b', { w: 6, h: 6 });
    assert.ok(f.get('fp', 'a'), 'one wrong size in each open keeps the record');
    assert.ok(!log.includes('remove a.forma'));
    assert.equal(f.stats().wrong, 2, 'both are counted for the report');
  }

  // ---- closing the window writes what is waiting at once
  {
    const { sizes, disk } = setup();
    sizes.file('a.forma').put('fp', 'n', { w: 3, h: 4 });
    assert.ok(!disk.has('a.forma'), 'not yet');
    sizes.flush();
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(disk.get('a.forma')!.notes, { [hashKey('n')]: [3, 4] }, 'written when the window closes');
  }

  // ---- a file still in use is not let go of when many others are opened
  {
    const { sizes } = setup();
    const first = sizes.file('first.forma');
    for (let i = 0; i < 300; i++) { sizes.file(`f${i}.forma`); sizes.file('first.forma'); }
    assert.equal(sizes.file('first.forma'), first, 'asking for a file again keeps it');
  }
  // ---- a board's grey outline (G3) is kept with its size, read back, replaced with a wrong size, and a bad one is no outline
  {
    const ghost = { fills: [0, 0, 10, 10], cards: [1, 1, 5, 5], edges: [], dots: [2, 2, 9, 0], bars: [1, 2, 3, 1], colours: ['#e4a24b'] };
    const { sizes, disk, wait, settle } = setup();
    const f = sizes.file('a.forma');
    f.put('fp', 'board', { w: 300, h: 200 }, ghost);
    f.put('fp', 'note', { w: 30, h: 20 });
    await wait(2500);
    const r = disk.get('a.forma')!;
    assert.deepEqual(r.shapes, { [hashKey('board')]: ghost }, 'the outline is written beside the size, only for the box that has one');
    assert.deepEqual(parseRecord(JSON.parse(JSON.stringify(r)), 'a.forma'), r, 'and read back as it went');
    const again = setup([r]);
    const g = again.sizes.file('a.forma');
    await again.settle();
    assert.deepEqual(g.get('fp', 'board'), { w: 300, h: 200, ghost }, 'a kept size brings its outline');
    assert.deepEqual(g.get('fp', 'note'), { w: 30, h: 20 }, 'a note has none');
    const moved = { ...ghost, cards: [9, 9, 5, 5] };
    g.wrong('fp', 'board', { w: 310, h: 200 }, moved);
    assert.deepEqual(g.get('fp', 'board'), { w: 310, h: 200, ghost: moved }, 'a wrong size is replaced with its new outline');
    // Read from storage: an outline that is not one is left out; the size stays.
    const bad = parseRecord({ ...r, shapes: { [hashKey('board')]: { fills: 'x' } } }, 'a.forma')!;
    assert.deepEqual([bad.notes[hashKey('board')], bad.shapes], [[300, 200], {}], 'a bad outline is dropped, its size kept');
    assert.equal(parseRecord({ ...r, shapes: 3 }, 'a.forma')!.shapes, undefined, 'no outlines when they are not a table');
    // An older record (G1, G2) has no outlines: its sizes are used as before.
    const old = setup([rec('b.forma', 'fp', { [hashKey('board')]: [300, 200] })]);
    const o = old.sizes.file('b.forma');
    await old.settle();
    assert.deepEqual(o.get('fp', 'board'), { w: 300, h: 200 });
    // Built and found right, its outline is added to the kept size (not counted as measured), and written.
    const measured = o.stats().measured;
    o.shaped('fp', 'board', ghost);
    o.shaped('fp', 'gone', ghost);
    assert.deepEqual(o.get('fp', 'board'), { w: 300, h: 200, ghost }, 'an older kept size takes the outline it was built with');
    assert.equal(o.get('fp', 'gone'), undefined, 'no outline without a kept size');
    assert.equal(o.stats().measured, measured, 'adding an outline measures nothing');
    await old.wait(2500);
    assert.deepEqual(old.disk.get('b.forma')!.shapes, { [hashKey('board')]: ghost }, 'and it is written');
    void settle;
  }
  console.log('devicesizes: ok');
}
export const deviceSizesDone = run();
