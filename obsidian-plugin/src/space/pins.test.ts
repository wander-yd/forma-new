// Corner pins: a map shifted on screen so that a board in it keeps its top-left corner (src/space/pins.ts).
// Run with `npm test`.

import assert from 'node:assert/strict';
import { CornerPins } from './pins';

interface B { id: string; parentId: string | null; x: number; y: number }
/** Two maps: Central with A (A1) and B, and a floating Island with a Twig. */
const boxes = (): B[] => [
  { id: 'root', parentId: null, x: 0, y: 0 },
  { id: 'a', parentId: 'root', x: 100, y: -40 },
  { id: 'a1', parentId: 'a', x: 200, y: -40 },
  { id: 'b', parentId: 'root', x: 100, y: 40 },
  { id: 'island', parentId: null, x: 900, y: 500 },
  { id: 'twig', parentId: 'island', x: 1000, y: 500 },
];
const at = (list: B[], id: string): { x: number; y: number } => { const b = list.find((x) => x.id === id)!; return { x: b.x, y: b.y }; };
const sheets = [{}];

// Nothing pinned: the layout is drawn as it is.
{
  const pins = new CornerPins();
  const list = boxes();
  pins.apply(list, sheets);
  assert.deepEqual(list, boxes());
}

// A board got taller and the layout moved it up 30: its whole map is shifted back down 30, the other map stays.
{
  const pins = new CornerPins();
  const before = boxes();
  pins.apply(before, sheets); // the draw before the change
  const now = boxes();
  now.find((b) => b.id === 'a')!.y = -70;
  assert.equal(pins.hold(now, 'a', before[1].x, before[1].y), true, 'it moved: draw again');
  const drawn = boxes();
  drawn.find((b) => b.id === 'a')!.y = -70;
  pins.apply(drawn, sheets);
  assert.deepEqual(at(drawn, 'a'), { x: 100, y: -40 }, 'the board is where it was');
  assert.deepEqual(at(drawn, 'root'), { x: 0, y: 30 }, 'its map moved with it');
  assert.deepEqual(at(drawn, 'a1'), { x: 200, y: -10 });
  assert.deepEqual(at(drawn, 'island'), { x: 900, y: 500 }, 'another map is not touched');
  // A second change adds to the first, measured from where the board is drawn now.
  assert.equal(pins.hold(drawn, 'a', 100, -25), true);
  const again = boxes();
  again.find((b) => b.id === 'a')!.y = -70;
  pins.apply(again, sheets);
  assert.deepEqual(at(again, 'a'), { x: 100, y: -25 });
  assert.deepEqual(at(again, 'root'), { x: 0, y: 45 });
}

// Where it already is (to a twentieth of a unit), or a box that is not drawn: nothing to hold.
{
  const pins = new CornerPins();
  const list = boxes();
  assert.equal(pins.hold(list, 'a', 100.04, -40.04), false);
  assert.equal(pins.hold(list, 'gone', 5, 5), false);
  pins.apply(list, sheets);
  assert.deepEqual(list, boxes());
}

// A pin is kept by the map's top box: a box inside another map pins that map.
{
  const pins = new CornerPins();
  pins.apply(boxes(), sheets);
  const list = boxes();
  assert.equal(pins.hold(list, 'twig', 1010, 520), true);
  pins.apply(list, sheets);
  assert.deepEqual(at(list, 'island'), { x: 910, y: 520 });
  assert.deepEqual(at(list, 'twig'), { x: 1010, y: 520 });
  assert.deepEqual(at(list, 'root'), { x: 0, y: 0 });
  // The file keeps that map's place now (it was dragged, or turned into a note): its shift goes.
  pins.drop('island');
  const fresh = boxes();
  pins.apply(fresh, sheets);
  assert.deepEqual(fresh, boxes());
}

// Undo and redo swap in other sheets: the layout is what it was then, so every shift goes.
{
  const pins = new CornerPins();
  const list = boxes();
  pins.apply(list, sheets);
  pins.hold(list, 'a', 100, 0);
  const same = boxes();
  pins.apply(same, sheets);
  assert.deepEqual(at(same, 'root'), { x: 0, y: 40 }, 'the same sheets: the shift holds');
  const other = boxes();
  pins.apply(other, [{}]);
  assert.deepEqual(other, boxes(), 'other sheets: no shift');
  const back = boxes();
  pins.apply(back, sheets);
  assert.deepEqual(back, boxes(), 'and it does not come back');
}

// A new file.
{
  const pins = new CornerPins();
  const list = boxes();
  pins.apply(list, sheets);
  pins.hold(list, 'b', 100, 90);
  pins.clear();
  const fresh = boxes();
  pins.apply(fresh, sheets);
  assert.deepEqual(fresh, boxes());
}

console.log('space pins ok');
