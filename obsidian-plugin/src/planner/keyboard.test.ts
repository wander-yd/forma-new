// Daywheel keyboard helpers (src/planner/keyboard.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { barRoom } from './keyboard';

// the bar's room: how far it covers the view's bottom
assert.equal(barRoom(876, null), 0, 'no bar: no room');
assert.equal(barRoom(876, { top: 796, bottom: 876 }), 80, 'bar over the view\'s last 80px (the phone readout)');
assert.equal(barRoom(796, { top: 796, bottom: 876 }), 0, 'bar docked right below the view');
assert.equal(barRoom(700, { top: 796, bottom: 876 }), 0, 'bar further below: still 0, never negative');
assert.equal(barRoom(876, { top: 0, bottom: 0 }), 0, 'hidden bar (empty rect): no room');
