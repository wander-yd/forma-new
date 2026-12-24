// Sprints of the master map for a file behind one of its doors (src/sprint/outside.ts, LV4d): the file of a tab is
// behind a door of the master map (so its Nodes can be put in the master map's open Sprints), or it is not. Also what
// pinOn and pinMap take from such a list. Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, XmindDoc, findTopic } from '../xmind';
import { newForma, readMap, writeMap } from '../forma';
import { DoorSheets, type DoorSource } from '../doorsheets';
import { OutsideSprints } from './outside';
import { addSprint, pinMap, sprintOf } from './model';
import { pinOn } from '../cardedits';

const door = (id: string, file: string, fileId: string): RawTopic => ({ id, title: file, formaDoor: { file, id: fileId } });
const master = (sprint: boolean): RawSheet => {
  const sheet = { id: 'sM', rootTopic: { id: 'mRoot', title: 'Master', children: { attached: [door('d1', 'RA.forma', 'raRoot')] } } } as RawSheet;
  if (sprint) addSprint(sheet, { name: 'Week' }, '2026-12-19', 'sp1');
  return sheet;
};
function bytesOf(root: string, kids: RawTopic[]): Uint8Array {
  const doc: XmindDoc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: root, title: root, children: { attached: kids } } as RawTopic;
  return writeMap(doc, 'forma');
}
class Fake implements DoorSource {
  files = new Map<string, { id: string; version: string; bytes: Uint8Array }>();
  put(path: string, id: string, kids: RawTopic[] = []): void { this.files.set(path, { id, version: '1', bytes: bytesOf(id, kids) }); }
  async fileOf(file: string, id: string): Promise<string | null> { return this.files.get(file)?.id === id ? file : null; }
  versionOf(path: string): string | null { return this.files.get(path)?.version ?? null; }
  async sheetOf(path: string): Promise<{ sheet: RawSheet; whole: boolean }> { return { sheet: readMap(this.files.get(path)!.bytes).sheets[0], whole: true }; }
}

void (async () => {
  const src = new Fake();
  src.put('RA.forma', 'raRoot', [{ id: 'drj', title: 'Dr J' }]);
  src.put('Other.forma', 'otherRoot');
  let own: string | null = 'RA.forma', masterPath = 'Master.forma', told = 0;
  let sheet: RawSheet | null = master(true), whole = true;
  const laters: { ms: number; go: () => void }[] = [];
  const outside = new OutsideSprints({
    master: () => masterPath, own: () => own,
    readMaster: async () => sheet && { sheet, whole },
    later: (ms) => new Promise((go) => { laters.push({ ms, go }); }),
    sheets: new DoorSheets(src, () => {}),
    changed: () => { told++; },
  });

  assert.equal(outside.open as unknown, null, 'nothing is known before the first read');
  await outside.refresh();
  assert.deepEqual(outside.open?.map((s: { id: string }) => s.id), ['sp1'], 'a file behind a door has the master map\'s open Sprints');
  assert.equal(told, 1);
  await outside.refresh();
  assert.equal(told, 1, 'told only when the answer changed');

  // An .md of the master map cannot be read just now, and the door may be in it: what was known stands, and it is read again by itself.
  const doors = sheet.rootTopic.children;
  sheet.rootTopic.children = undefined;
  whole = false;
  await outside.refresh();
  assert.ok(outside.open, 'not taken away for a file that is held');
  assert.equal(laters.length, 1);
  whole = true;
  laters.pop()!.go();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(outside.open as unknown, null, 'read whole: there is no door');
  sheet.rootTopic.children = doors;
  await outside.refresh();
  assert.ok(outside.open);
  assert.equal(laters.length, 0);

  own = 'Other.forma';
  await outside.refresh();
  assert.equal(outside.open, null, 'a file no door reaches has none');

  own = 'ra.FORMA';
  await outside.refresh();
  assert.ok(outside.open, 'paths are compared without case');

  own = 'Master.forma';
  await outside.refresh();
  assert.equal(outside.open, null, 'the master map itself reads its own Sprints, not these');

  own = 'RA.forma';
  sheet = master(false);
  await outside.refresh();
  assert.equal(outside.open, null, 'no open Sprint, nothing to put a Node in');

  sheet = null;
  await outside.refresh();
  assert.equal(outside.open, null, 'a master map that cannot be read');
  masterPath = '';
  sheet = master(true);
  await outside.refresh();
  assert.equal(outside.open, null, 'no master map picked');

  // The tab shows another file while the master map is read: the answer is not kept for it. And a load forgets the last file's answer.
  own = 'RA.forma';
  masterPath = 'Master.forma';
  sheet = master(true);
  await outside.refresh();
  assert.ok(outside.open, 'behind a door again');
  outside.reset();
  assert.equal(outside.open, null, 'a new file loaded: nothing known');
  const slow = new OutsideSprints({
    master: () => masterPath, own: () => own,
    readMaster: async () => { own = 'Other.forma'; return { sheet, whole: true }; },
    sheets: new DoorSheets(src, () => {}),
    changed: () => { told++; },
  });
  await slow.refresh();
  assert.equal(slow.open, null, 'the tab changed file during the read: the answer is dropped');
  own = 'RA.forma';

  // The pin goes on the Node, in its own file, with the master map's Sprint list.
  const raSheet = readMap(bytesOf('raRoot', [{ id: 'drj', title: 'Dr J' }, { id: 'x', title: 'X' }])).sheets[0];
  const open = sprintsOf();
  assert.equal(pinOn(raSheet, ['drj'], 'sp1'), false, 'this file has no Sprint of its own');
  assert.equal(pinOn(raSheet, ['drj'], 'sp1', open), true);
  assert.equal(sprintOf(findTopic(raSheet.rootTopic, 'drj')!), 'sp1');
  assert.equal(pinOn(raSheet, ['drj'], 'gone', open), false, 'a Sprint that is not open');
  assert.deepEqual([...pinMap(raSheet)], [], 'no pin shows without the list');
  assert.deepEqual([...pinMap(raSheet, open)], [['drj', 'sp1']], 'with the master map\'s list the pin shows');
  assert.equal(pinOn(raSheet, ['drj'], null, open), true, 'and goes again');
  console.log('outside: ok');

  function sprintsOf() { const s = master(true); return (s as unknown as { formaSprints: { id: string; name: string; start: string; end: string }[] }).formaSprints; }
})();
