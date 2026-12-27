// The files behind the sheets on the space (sheetspots.ts): read once, kept while wanted, tried again after a failed read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type SheetSurface, SheetSpots } from './sheetspots';

const csv = new TextEncoder().encode('a,b\n1,2\n');
function made(read: () => Promise<Uint8Array>): { spots: SheetSpots; drawn(): number; later(ms: number): void; remove(): void } {
  let redraws = 0, now = 0, there = true;
  const surface: SheetSurface = {
    supported: true,
    phone: () => false,
    file: (target) => (there ? { path: target, stamp: '1', bytes: csv.length } : null),
    read,
    memory: { get: () => null, set: () => {} },
    mapPath: () => 'a.forma',
    redraw: () => { redraws++; },
    menu: () => {},
    now: () => now,
  };
  return { spots: new SheetSpots(surface), drawn: () => redraws, later: (ms) => { now += ms; }, remove: () => { there = false; } };
}

void test('a sheet file is kept while Show sheet waits for it, and read again after a failed read', async () => {
  // Show sheet waits for the file; the map is laid out meanwhile, and no line shows the file yet.
  {
    let give!: (b: Uint8Array) => void;
    const { spots } = made(() => new Promise((done) => { give = done; }));
    const shape = spots.shape('n', 'x.csv');
    spots.keep(new Map());
    give(csv);
    const got = await shape;
    assert.ok(got && 'size' in got, `Show sheet still answers (${JSON.stringify(got)})`);
  }
  // Another file on the screen meanwhile: the answer is dropped.
  {
    let give!: (b: Uint8Array) => void;
    const { spots } = made(() => new Promise((done) => { give = done; }));
    const shape = spots.shape('n', 'x.csv');
    spots.reset();
    give(csv);
    assert.equal(await shape, null);
  }
  // A read that failed (a sync tool held the file) is tried again a minute later, though the file did not change.
  {
    let reads = 0;
    const { spots, later } = made(async () => { if (++reads === 1) throw new Error('locked'); return csv; });
    await spots.shape('n', 'x.csv');
    assert.equal(spots.trouble('x.csv'), 'This file could not be read.');
    later(30_000);
    assert.equal(spots.trouble('x.csv'), 'This file could not be read.', 'not at once: every draw would ask');
    later(31_000);
    assert.equal(spots.trouble('x.csv'), null, 'a minute later it is drawn as a sheet again, which reads it');
    const got = await spots.shape('n', 'x.csv');
    assert.ok(got && 'size' in got && reads === 2);
  }
});

void test('a sheet open full screen is told when its file is read, and goes with its frame', async () => {
  const { spots, remove } = made(async () => csv);
  let told = 0, gone = 0;
  const book = spots.book('n', 'x.csv', 'x.csv', () => { told++; }, () => { gone++; });
  assert.ok(spots.reading);
  assert.deepEqual([book.now().table, book.now().words], [null, 'x.csv'], 'not read yet');
  await spots.shape('n', 'x.csv');
  assert.ok(told > 0, 'told when it is read');
  assert.equal(book.now().table?.rows.length, 2);
  // The link changed (the file was renamed): the same book follows it.
  told = 0;
  spots.keep(new Map([['n', 'y.csv']]));
  assert.equal(told, 1);
  assert.equal(gone, 0);
  // The file was deleted: it says so, and does not wait for ever.
  told = 0;
  remove();
  spots.keep(new Map([['n', 'y.csv']]));
  assert.deepEqual([told, book.now().words], [1, 'This file could not be read.']);
  // The frame is no sheet any more.
  spots.keep(new Map());
  assert.equal(gone, 1);
  book.close();
  assert.equal(spots.reading, false);
});

void test('a sheet open full screen says why it cannot be shown, and changes sheets while a new version is read', async () => {
  // A file that cannot be read.
  {
    const { spots } = made(async () => new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]));
    const book = spots.book('n', 'x.csv', 'x.csv', () => {}, () => {});
    book.now();
    await spots.shape('m', 'x.csv');
    assert.equal(book.now().words, 'This is an old .xls file. Save it as .xlsx in Excel to see it here.');
  }
  // The file was saved and is being read again: the sheet's names are still there, and a press on one counts.
  {
    let stamp = '1', picked: string | null = null, held = false;
    const spots = new SheetSpots({
      supported: true, phone: () => false, file: (path) => ({ path, stamp, bytes: csv.length }),
      read: () => (held ? new Promise<Uint8Array>(() => {}) : Promise.resolve(csv)),
      memory: { get: () => null, set: (_m, _i, name) => { picked = name; } }, mapPath: () => 'a.forma', redraw: () => {}, menu: () => {},
    });
    const book = spots.book('n', 'x.csv', 'x.csv', () => {}, () => {});
    await spots.shape('n', 'x.csv');
    held = true;
    stamp = '2';
    assert.deepEqual(book.now().names, ['x'], 'what was read before stays meanwhile');
    book.show(0);
    assert.equal(picked, 'x');
  }
});
