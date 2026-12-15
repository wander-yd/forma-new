import assert from 'node:assert/strict';
import { colourIndexes, pinColours, storedColour } from './colours';

// An old file keeps no colours: they are 0, 1, 2 ... in order, as they always were.
assert.deepEqual(colourIndexes([{}, {}, {}]), [0, 1, 2]);
// A Node that keeps its colour has it; the others take the lowest unused ones, in order.
assert.deepEqual(colourIndexes([{ formaColour: 1 }, {}, {}]), [1, 0, 2]);
assert.deepEqual(colourIndexes([{}, { formaColour: 0 }, {}]), [1, 0, 2]);
// A bad value counts as none.
assert.equal(storedColour({ formaColour: -1 }), null);
assert.equal(storedColour({ formaColour: 1.5 }), null);
assert.equal(storedColour({ formaColour: '2' }), null);
assert.deepEqual(colourIndexes([{ formaColour: 'x' }, {}]), [0, 1]);
// Pinning writes what is shown now, so removing a neighbour cannot change it.
const items: { formaColour?: unknown }[] = [{}, {}, {}];
pinColours(items);
assert.deepEqual(items.map((i) => i.formaColour), [0, 1, 2]);
items.shift();
assert.deepEqual(colourIndexes(items), [1, 2]);
