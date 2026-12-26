// Daywheel boxes in the map file (src/planner/box.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { DAYWHEEL_BOX_KEY, DAYWHEEL_SIZE, addDaywheelBox, daywheelBoxInfo, daywheelBoxes, isWide, setDaywheelBoxLook, setDaywheelBoxSize } from './box';
import { floatKind } from '../floating';
import { isViewBox } from '../viewbox';
import type { RawSheet, RawTopic, XmindDoc } from '../xmind';
import { ViewHost } from '../viewhost';

const sheet = (): RawSheet => ({ id: 's', title: 's', rootTopic: { id: 'root', title: 'Master' } }) as unknown as RawSheet;
const field = (v: unknown): RawTopic => ({ id: 'd', title: 'Daywheel', [DAYWHEEL_BOX_KEY]: v }) as RawTopic;

{
  const s = sheet();
  const t = addDaywheelBox(s, { x: 12.345, y: -7 }, 'd1');
  assert.deepEqual(t, { id: 'd1', title: 'Daywheel', position: { x: 12.3, y: -7 }, formaDaywheel: {} }, 'a new box says nothing that it need not');
  assert.deepEqual(daywheelBoxes(s), [t]);
  assert.equal(isViewBox(t), true, 'a box, so no task');
  assert.equal(floatKind(t), 'daywheel');
  assert.deepEqual(daywheelBoxInfo(t), { ...DAYWHEEL_SIZE, look: 'columns' });
  addDaywheelBox(s, { x: 0, y: 0 });
  assert.equal(daywheelBoxes(s).length, 2, 'one can stand beside another');
}
{
  const t = field({ look: 'wheel', later: 1 });
  assert.equal(daywheelBoxInfo(t)!.look, 'wheel');
  assert.equal(setDaywheelBoxSize(t, { width: 801.4, height: 10 }), true);
  assert.deepEqual(t[DAYWHEEL_BOX_KEY], { width: 801, height: 320, look: 'wheel', later: 1 }, 'kept in range; the look and what a later version wrote stay');
  assert.equal(setDaywheelBoxSize(t, { width: 801, height: 320 }), false, 'nothing changed: no undo step');
  assert.equal(setDaywheelBoxSize(t, null), true);
  assert.deepEqual(t[DAYWHEEL_BOX_KEY], { look: 'wheel', later: 1 });
}
{
  const t = field({ width: 800, later: 1 });
  assert.equal(setDaywheelBoxLook(t, 'columns'), false, 'columns is what it has');
  assert.equal(setDaywheelBoxLook(t, 'wheel'), true);
  assert.deepEqual(t[DAYWHEEL_BOX_KEY], { width: 800, later: 1, look: 'wheel' });
  assert.equal(setDaywheelBoxLook(t, 'columns'), true);
  assert.deepEqual(t[DAYWHEEL_BOX_KEY], { width: 800, later: 1 }, 'columns is left out of the file');
  assert.equal(setDaywheelBoxLook({ id: 'n', title: 'n' } as RawTopic, 'wheel'), false, 'no box');
}
for (const v of [{ width: 'x', height: -3, look: 7 }, { width: NaN }]) assert.deepEqual(daywheelBoxInfo(field(v)), { ...DAYWHEEL_SIZE, look: 'columns' }, 'a damaged field is a plain box');
for (const v of [null, 'x', true, []]) assert.equal(daywheelBoxInfo(field(v)), null);
assert.equal(setDaywheelBoxSize({ id: 'n', title: 'n' } as RawTopic, null), false);
assert.ok(isWide(720, 440) && !isWide(360, 600));

// The map's steps: a box made is selected and one undo takes it away; its size is one step and the selection stays.
{
  const doc: XmindDoc = { entries: {}, sheets: [sheet()] };
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  host.open(doc);
  const now = (): RawTopic[] => daywheelBoxes(host.doc!.sheets[0]);
  const id = host.addDaywheelBox({ x: 5, y: 6 })!;
  assert.deepEqual([now().map((t) => t.id), host.selectedIds], [[id], [id]]);
  host.send({ do: 'select', ids: ['root'] });
  assert.equal(host.setDaywheelBoxSize(id, { width: 500, height: 400 }), true);
  assert.deepEqual([daywheelBoxInfo(now()[0])!.width, host.selectedIds], [500, ['root']]);
  assert.equal(host.setDaywheelBoxSize(id, { width: 500, height: 400 }), false, 'no change, no step');
  assert.equal(host.setDaywheelBoxSize('gone', null), false);
  assert.equal(host.setDaywheelBoxLook(id, 'wheel'), true);
  assert.deepEqual([daywheelBoxInfo(now()[0])!.look, daywheelBoxInfo(now()[0])!.width, host.selectedIds], ['wheel', 500, ['root']]);
  host.undo();
  assert.equal(daywheelBoxInfo(now()[0])!.look, 'columns', 'one undo: the look');
  host.undo();
  assert.equal(daywheelBoxInfo(now()[0])!.width, DAYWHEEL_SIZE.width, 'one undo: the size');
  host.undo();
  assert.deepEqual(now(), [], 'the next one: the box');
}

console.log('daywheel box ok');

// The Calendar look (docs/design/google-calendar.md, C1): a third value of the look. An older Forma reads it as columns,
// and a newer one's value is kept when the size changes.
{
  const t: RawTopic = { id: 'c', title: 'Daywheel', [DAYWHEEL_BOX_KEY]: {} };
  assert.equal(setDaywheelBoxLook(t, 'calendar'), true);
  assert.deepEqual(t[DAYWHEEL_BOX_KEY], { look: 'calendar' });
  assert.equal(daywheelBoxInfo(t)!.look, 'calendar');
  assert.equal(setDaywheelBoxLook(t, 'calendar'), false);
  assert.equal(setDaywheelBoxSize(t, { width: 900, height: 600 }), true);
  assert.equal(daywheelBoxInfo(t)!.look, 'calendar');
  assert.equal(setDaywheelBoxLook(t, 'columns'), true);
  assert.deepEqual(t[DAYWHEEL_BOX_KEY], { width: 900, height: 600 });
}
