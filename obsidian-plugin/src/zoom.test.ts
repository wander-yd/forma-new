// Zoom levels (src/zoom.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { zoomInLevel, zoomOutLevel } from './zoom';

assert.equal(zoomInLevel(1), 1.2);
assert.equal(zoomInLevel(0.9), 1, 'between levels: the next one up');
assert.equal(zoomInLevel(5), 5, 'stops at the top');
assert.equal(zoomOutLevel(1), 0.8);
assert.equal(zoomOutLevel(0.9), 0.8);
assert.equal(zoomOutLevel(0.1), 0.05, 'below the lowest level it halves: the viewport says where to stop');
assert.equal(zoomOutLevel(0.04), 0.02);
console.log('ok - zoom levels');
