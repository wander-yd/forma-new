// The files behind the sheets on the space (sheetspots.ts): read once, kept while wanted, tried again after a failed read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type SheetSurface, SheetSpots } from './sheetspots';

const csv = new TextEncoder().encode('a,b\n1,2\n');
function made(read: () => Promise<Uint8Array>): { spots: SheetSpots; drawn(): number; later(ms: number): void } {
  let redraws = 0, now = 0;
  const surface: SheetSurface = {
    supported: true,
    phone: () => false,
    file: (target) => ({ path: target, stamp: '1', bytes: csv.length }),
    read,
    memory: { get: () => null, set: () => {} },
    mapPath: () => 'a.forma',
    redraw: () => { redraws++; },
    menu: () => {},
    now: () => now,
  };
  return { spots: new SheetSpots(surface), drawn: () => redraws, later: (ms) => { now += ms; } };
}

void test('a sheet file is kept while Show sheet waits for it, and read again after a failed read', async () => {
  // Show sheet waits for the file; the map is laid out meanwhile, and no line shows the file yet.
  {
    let give!: (b: Uint8Array) => void;
    const { spots } = made(() => new Promise((done) => { give = done; }));
    const shape = spots.shape('n', 'x.csv');
    spots.keep([]);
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
