// The files behind the doors of the master map, read for the joined read (src/doorsheets.ts, LV4b): read once per version,
// the old copy stands while a changed file is read again, a lost file is told, nothing is written. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, XmindDoc } from './xmind';
import { writeMap, newForma, readMap } from './forma';
import { type DoorFile, joinDoors } from './joined';
import { DoorSheets, type DoorSource } from './doorsheets';

const door = (id: string, title: string, file: string, fileId: string): RawTopic => ({ id, title, formaDoor: { file, id: fileId } });
const master = (): RawSheet => ({ id: 'sM', rootTopic: { id: 'mRoot', title: 'Master', children: { attached: [door('d1', 'RA', 'RA.forma', 'raRoot'), door('d2', 'Gone', 'Gone.forma', 'goneRoot')] } } } as RawSheet);

/** The bytes of a file whose central Node is [root] with [kids] under it. */
function bytesOf(root: string, kids: RawTopic[]): Uint8Array {
  const doc: XmindDoc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: root, title: root, children: { attached: kids } } as RawTopic;
  return writeMap(doc, 'forma');
}

class Fake implements DoorSource {
  files = new Map<string, { id: string; version: string; bytes: Uint8Array }>();
  reads: string[] = [];
  put(path: string, id: string, version: string, kids: RawTopic[]): void { this.files.set(path, { id, version, bytes: bytesOf(id, kids) }); }
  async fileOf(file: string, id: string, _here?: string): Promise<string | null> {
    if (this.files.get(file)?.id === id) return file;
    for (const [p, f] of this.files) if (f.id === id) return p;
    return null;
  }
  versionOf(path: string): string | null { return this.files.get(path)?.version ?? null; }
  async sheetOf(path: string): Promise<{ sheet: RawSheet; whole: boolean }> { this.reads.push(path); return { sheet: readMap(this.files.get(path)!.bytes).sheets[0], whole: true }; }
}

(async () => {
  const src = new Fake();
  src.put('RA.forma', 'raRoot', '1:10', [{ id: 'drJ', title: 'Dr J' }]);
  let told = 0;
  const sheets = new DoorSheets(src, () => { told++; });
  const m = { path: 'Master.forma', sheet: master() };

  // Nothing read yet: the doors are unread; after a refresh the file is hung and the lost one is lost.
  assert.deepEqual(joinDoors(m, sheets.read).doors.map((d) => d.state), ['unread', 'unread']);
  await sheets.refresh(m);
  assert.equal(told, 1, 'told once when the files came');
  assert.equal(sheets.generation, 1);
  let j = joinDoors(m, sheets.read);
  assert.deepEqual(j.doors.map((d) => d.state), ['joined', 'lost']);
  assert.equal(j.home.get('drJ'), 'RA.forma');
  assert.deepEqual(src.reads, ['RA.forma'], 'the lost door read no file');

  // Nothing changed: nothing is read again and nobody is told.
  await sheets.refresh(m);
  assert.deepEqual(src.reads, ['RA.forma']);
  assert.equal(told, 1);

  // The file changed (a new version): it is read again and the join has what it holds now.
  src.put('RA.forma', 'raRoot', '2:12', [{ id: 'drJ', title: 'Dr J, PhD' }, { id: 'drY', title: 'Dr Y' }]);
  await sheets.refresh(m);
  assert.deepEqual(src.reads, ['RA.forma', 'RA.forma']);
  assert.equal(told, 2);
  j = joinDoors(m, sheets.read);
  assert.ok(j.home.has('drY'));

  // The file moved: the door finds it by its central Node.
  src.files.set('Areas/RA.forma', src.files.get('RA.forma')!);
  src.files.delete('RA.forma');
  await sheets.refresh(m);
  assert.equal(joinDoors(m, sheets.read).home.get('drY'), 'Areas/RA.forma');

  // A file that cannot be read is a lost door, not an error.
  src.files.set('Areas/RA.forma', { id: 'raRoot', version: '3:1', bytes: new Uint8Array([1, 2, 3]) });
  await sheets.refresh(m);
  assert.equal(joinDoors(m, sheets.read).doors[0].state, 'lost');

  // Doors behind doors are followed in one refresh.
  const deep = new Fake();
  deep.put('A.forma', 'aRoot', '1:1', [door('inner', 'B', 'B.forma', 'bRoot')]);
  deep.put('B.forma', 'bRoot', '1:1', [{ id: 'leaf', title: 'Leaf' }]);
  const chain = new DoorSheets(deep, () => {});
  const m2 = { path: 'Master.forma', sheet: { id: 's', rootTopic: { id: 'r', title: 'M', children: { attached: [door('o', 'A', 'A.forma', 'aRoot')] } } } as RawSheet };
  await chain.refresh(m2);
  assert.equal(joinDoors(m2, chain.read).home.get('leaf'), 'B.forma');

  // Two refreshes at once run as one.
  const once = new Fake();
  once.put('A.forma', 'aRoot', '1:1', []);
  const both = new DoorSheets(once, () => {});
  await Promise.all([both.refresh(m2), both.refresh(m2)]);
  assert.deepEqual(once.reads, ['A.forma']);
  assert.equal(both.busy, false);

  // A source that throws for one door: that door is lost, the others are read and told (review of LV4b).
  {
    const bad = new Fake();
    bad.put('A.forma', 'aRoot', '1:1', [{ id: 'leaf', title: 'Leaf' }]);
    const real = bad.fileOf.bind(bad);
    bad.fileOf = async (file: string, id: string, here?: string) => { if (file === 'Broken.forma') throw new Error('index failed'); return real(file, id, here); };
    let n = 0;
    const s = new DoorSheets(bad, () => { n++; });
    const mm = { path: 'Master.forma', sheet: { id: 's', rootTopic: { id: 'r', title: 'M', children: { attached: [door('o1', 'Broken', 'Broken.forma', 'x'), door('o2', 'A', 'A.forma', 'aRoot')] } } } as RawSheet };
    await s.refresh(mm);
    assert.equal(n, 1);
    assert.deepEqual(joinDoors(mm, s.read).doors.map((d) => d.state), ['lost', 'joined'], 'the failing door is lost, the other is read');
  }
  // A file that cannot be parsed is lost, and read again at the next refresh (it may have been half written).
  {
    const half = new Fake();
    half.files.set('A.forma', { id: 'aRoot', version: '1:1', bytes: new Uint8Array([1, 2, 3]) });
    const s = new DoorSheets(half, () => {});
    const mm = { path: 'Master.forma', sheet: { id: 's', rootTopic: { id: 'r', title: 'M', children: { attached: [door('o', 'A', 'A.forma', 'aRoot')] } } } as RawSheet };
    await s.refresh(mm);
    assert.equal(joinDoors(mm, s.read).doors[0].state, 'lost');
    half.put('A.forma', 'aRoot', '1:1', [{ id: 'leaf', title: 'Leaf' }]); // the same version text, now whole
    await s.refresh(mm);
    assert.equal(joinDoors(mm, s.read).doors[0].state, 'joined', 'tried again, though the version is the same');
  }
  // A refresh asked for while one runs (a door made meanwhile) is done after it, and the draw it makes can ask again.
  {
    const slow = new Fake();
    slow.put('A.forma', 'aRoot', '1:1', []);
    slow.put('B.forma', 'bRoot', '1:1', []);
    let asked: DoorFile | null = null;
    const s = new DoorSheets(slow, () => { assert.equal(s.busy, false, 'not busy when it tells'); asked = null; });
    const one = { path: 'Master.forma', sheet: { id: 's', rootTopic: { id: 'r', title: 'M', children: { attached: [door('o1', 'A', 'A.forma', 'aRoot')] } } } as RawSheet };
    const two = { path: 'Master.forma', sheet: { id: 's', rootTopic: { id: 'r', title: 'M', children: { attached: [door('o1', 'A', 'A.forma', 'aRoot'), door('o2', 'B', 'B.forma', 'bRoot')] } } } as RawSheet };
    const first = s.refresh(one);
    const second = s.refresh(two);
    await Promise.all([first, second]);
    assert.deepEqual(joinDoors(two, s.read).doors.map((d) => d.state), ['joined', 'joined'], 'the door made meanwhile was read too');
    void asked;
  }
  // A door taken out of the master map is forgotten (no memory for files nothing asks for).
  await sheets.refresh({ path: 'Master.forma', sheet: { id: 's', rootTopic: { id: 'r', title: 'M' } } as RawSheet });
  assert.equal(sheets.read({ file: 'RA.forma', id: 'raRoot' }), undefined);
  console.log('door sheets ok');
})().catch((e) => { console.error(e); process.exit(1); });
