// What boards and Sprint boxes know from the file before they are built (docs/design/grey-boards.md, G2).
import assert from 'node:assert/strict';
import { type RawTopic, indexTopics } from '../xmind';
import { holdsAny, panelsToMeasure, sprintBelow, sprintMayShow } from './panelfind';

const t = (id: string, kids: RawTopic[] = [], extra: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}), ...extra });
const board = t('board', [t('lane', [t('card', [t('sub')])]), t('direct')]);
const folded = t('folded', [t('hiddenBoard')], { branch: 'folded' });
const inner = t('outer', [t('innerBoard', [t('x')])]);
const floatingBoard = t('fb', [t('fcard')], { position: { x: 0, y: 0 } });
const note = t('note', [], { position: { x: 0, y: 0 }, formaNote: true, notes: { plain: { content: 'hello' } } });
const root: RawTopic = { id: 'root', title: 'root', children: { attached: [t('a', [board]), folded, inner], detached: [floatingBoard, note] } };
const up = indexTopics(root);

// A card or subtask inside a board is found from the file, at any depth; the board itself too.
assert.ok(holdsAny(up, 'board', ['sub']), 'a subtask deep in the board');
assert.ok(holdsAny(up, 'board', ['direct']), 'a direct task');
assert.ok(holdsAny(up, 'board', ['board']), 'the board itself');
assert.ok(!holdsAny(up, 'board', ['a', 'root']), 'a Node above it is not in it');
assert.ok(!holdsAny(up, 'board', ['fcard', 'x']), 'a Node of another board is not in it');
assert.ok(!holdsAny(up, 'board', []), 'nothing selected');
assert.ok(holdsAny(up, 'fb', ['fcard']), 'a floating board holds its cards');
assert.ok(!holdsAny(up, 'root', ['fb']), 'a floating Node is not inside the Node it floats from');

// Sprint boxes: a Node pinned to the Sprint, or under one, may be drawn in its box.
const pinned = t('p', [t('p1', [t('p2')])], { formaTask: { sprint: 's1' } });
const other = t('o', [], { formaTask: { sprint: 's2' } });
const sroot: RawTopic = { id: 'r', title: 'r', children: { attached: [pinned, other, t('free')] } };
const sup = indexTopics(sroot);
assert.ok(sprintMayShow(sup, 's1', ['p']), 'a pinned card');
assert.ok(sprintMayShow(sup, 's1', ['p2']), 'a Node under a pinned card');
assert.ok(!sprintMayShow(sup, 's1', ['o', 'free', 'r']), 'Nodes of another Sprint or of none');
assert.ok(!sprintMayShow(sup, 's1', ['gone']), 'an id the file does not have');
// A Node above a card is in that card's path (its title shows on the card); the card itself and Nodes beside it are not "below".
assert.ok(sprintBelow(sroot, 's1') && sprintBelow(sroot, 's2'), 'the central Node is above every card');
assert.ok(!sprintBelow(pinned, 's1'), 'a card is not below itself');
assert.ok(!sprintBelow(t('free'), 's1') && !sprintBelow(pinned, 's2'), 'no card of that Sprint under it');
assert.ok(sprintBelow(t('area', [t('mid', [t('c', [], { formaTask: { sprint: 's3' } })])]), 's3'), 'a card deep below');

// The boards a layout asks a size of: not under a folded Node, not inside another board, floating ones too, no note box.
const open = new Set(['board', 'hiddenBoard', 'innerBoard', 'fb', 'x', 'note']);
assert.deepEqual(panelsToMeasure(root, (x) => open.has(x.id)).map((x) => x.id), ['board', 'innerBoard', 'fb']);
assert.deepEqual(panelsToMeasure({ ...root, id: 'board' } as RawTopic, (x) => x.id === 'board').map((x) => x.id), ['board'], 'the central Node as a board is the only one');
