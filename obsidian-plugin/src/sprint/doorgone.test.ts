// The Sprint cards a removed or deleted door takes out of the box (src/sprint/doorgone.ts, LV4d). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawSheet } from '../xmind';
import { joinDoors } from '../joined';
import { addSprint } from './model';
import { cardsBehindDoors, goneNotice } from './doorgone';

const master: RawSheet = { id: 's', rootTopic: { id: 'm', title: 'M', children: { attached: [
  { id: 'a', title: 'A', formaTask: { sprint: 'sp1' } },
  { id: 'd', title: 'RA', formaDoor: { file: 'RA.forma', id: 'ra' }, children: { attached: [{ id: 'own', title: 'Own', formaTask: { sprint: 'sp1' } }] } },
  { id: 'd2', title: 'RB', formaDoor: { file: 'RB.forma', id: 'rb' } },
] } } } as RawSheet;
addSprint(master, { name: 'Week' }, '2026-12-19', 'sp1');
const ra: RawSheet = { id: 'r', rootTopic: { id: 'ra', title: 'RA', children: { attached: [
  { id: 'j', title: 'J', formaTask: { sprint: 'sp1' } },
  { id: 'y', title: 'Y', formaTask: { sprint: 'old' } },
  { id: 'z', title: 'Z', formaTask: { sprint: 'sp1' }, children: { attached: [{ id: 'z1', title: 'sub', formaTask: { sprint: 'sp1' } }] } },
] } } } as RawSheet;
const rb: RawSheet = { id: 'b', rootTopic: { id: 'rb', title: 'RB', children: { attached: [{ id: 'b1', title: 'B1', formaTask: { sprint: 'sp1' } }] } } } as RawSheet;
const files: Record<string, RawSheet> = { 'RA.forma': ra, 'RB.forma': rb };
const j = joinDoors({ path: 'Master.forma', sheet: master }, (d) => (files[d.file] ? { path: d.file, sheet: files[d.file] } : null));

// A door: only what lives behind it counts, not its own children in the master map.
assert.deepEqual(cardsBehindDoors(j, ['d']), [{ file: 'RA', path: 'RA.forma', count: 2 }], 'J and Z (its pinned subtask is held by it); not Y (another Sprint), not Own (master map)');
// A branch that holds both doors, as a delete of it would.
assert.deepEqual(cardsBehindDoors(j, ['m']).map((g) => `${g.file}:${g.count}`).sort(), ['RA:2', 'RB:1']);
assert.deepEqual(cardsBehindDoors(j, ['a']), [], 'a card of the master map is not behind a door');
assert.equal(goneNotice([]), null);
assert.equal(goneNotice([{ file: 'RA', count: 1 }]), 'Forma: 1 Sprint card in RA will not show in the Sprint box without this door. They stay pinned in their file.');
assert.ok(goneNotice([{ file: 'RA', count: 2 }, { file: 'RB', count: 1 }])!.includes('3 Sprint cards in RA, RB'));
console.log('doorgone: ok');
