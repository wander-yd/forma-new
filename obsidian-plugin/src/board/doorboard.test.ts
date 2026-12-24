// In-place boards read through doors (docs/design/master-behind-doors.md §4.4, LV4e part 2): a door that is a card (or
// a lane) on a board lists its file's tasks, with their progress and status; the map's status mark on the door rolls up
// from them (display only); a change made on the board to a Node behind the door is written to its own file, and a move
// between files is refused. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newForma, readMap, writeMap } from '../forma';
import { type RawTopic, type XmindDoc, attached, findTopic } from '../xmind';
import { MapStores } from '../store/registry';
import { ViewHost } from '../viewhost';
import { doorsHung, joinDoors } from '../joined';
import { statusMenu } from '../viewmenu';
import { hoverChange } from '../hoverkeys';
import { dropOnSprint } from '../sprint/drop';
import { SPRINTS_KEY } from '../sprint/model';
import { DoorWrites } from '../doorwrite';
import { autoOn, statusOn } from '../cardedits';
import { badgeMap, manualOf, progressOf, rolledStatus, setManual, statusOf, taskOf } from './model';
import { objectBoard } from './projection';
import { moveObjectCard } from './objectcards';
import { behindDoor, boardScope } from './doorboard';
import { DoorSheets } from '../doorsheets';
import { DoorJoin } from '../doorjoin';

const DAY = '2026-12-19';

function bytes(root: RawTopic): Uint8Array {
  const doc: XmindDoc = readMap(newForma());
  doc.sheets[0].rootTopic = root;
  return writeMap(doc, 'forma');
}

/** The master map: board Plan with a lane (Area, one card) and a door card to RA; a door outside any board too. */
const masterRoot = (): RawTopic => ({ id: 'mRoot', title: 'Master', children: { attached: [
  { id: 'plan', title: 'Plan', formaKanban: { open: true }, children: { attached: [
    { id: 'area', title: 'Area', children: { attached: [{ id: 'a1', title: 'A1' }] } },
    { id: 'd', title: 'RA', formaDoor: { file: 'RA.forma', id: 'raRoot' } },
  ] } },
  { id: 'other', title: 'Other' },
  { id: 'd2', title: 'RB', formaDoor: { file: 'RB.forma', id: 'rbRoot' } },
] } } as RawTopic);
const raRoot = (): RawTopic => ({ id: 'raRoot', title: 'RA', children: { attached: [
  { id: 'drj', title: 'Dr J', formaTask: { status: 'wip' }, children: { attached: [{ id: 's', title: 'Sub' }] } },
  { id: 'dry', title: 'Dr Y' },
  { id: 'drz', title: 'Dr Z', formaTask: { status: 'done', done: '2026-12-01' } },
] } } as RawTopic);
const rbRoot = (): RawTopic => ({ id: 'rbRoot', title: 'RB', children: { attached: [{ id: 'b1', title: 'B1', formaTask: { status: 'done', done: '2026-12-01' } }] } } as RawTopic);

async function world() {
  const map = new Map<string, Uint8Array>([['Master.forma', bytes(masterRoot())], ['RA.forma', bytes(raRoot())], ['RB.forma', bytes(rbRoot())]]);
  const files: Files = {
    exists: async (p) => map.has(p), read: async () => '', write: async () => {}, mkdir: async () => {},
    readBytes: async (p) => { const b = map.get(p); if (!b) throw new Error(`no ${p}`); return b; },
    writeBytes: async (p, b) => { map.set(p, b); },
  };
  const stores = new MapStores(files, () => {});
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: () => ({ w: 1, h: 1, lines: [] }), notice: () => {} });
  const master = await stores.open('Master.forma');
  host.attach(master);
  const told: string[] = [];
  const writes = new DoorWrites({
    stores, host, day: () => DAY, notice: (m) => told.push(m), undoNotice: (m) => told.push(m), wrote: () => {},
    restartUndo: () => master.restartUndo(),
  });
  const join = () => joinDoors({ path: 'Master.forma', sheet: host.doc!.sheets[0] }, (d) => (map.has(d.file) ? { path: d.file, sheet: readMap(map.get(d.file)!).sheets[0] } : null));
  const inFile = (p: string, id: string) => findTopic(readMap(map.get(p)!).sheets[0].rootTopic, id);
  return { map, stores, host, master, writes, told, join, inFile };
}

const tests: [string, () => Promise<void> | void][] = [
  ['a board without a door, or no joined read, draws its own Node', async () => {
    const w = await world();
    const real = host(w);
    const plan = findTopic(real, 'plan')!;
    assert.equal(boardScope(null, plan), plan);
    const j = w.join();
    // A board whose Nodes are all in this file is drawn from the file itself (the same object: nothing else changes).
    const plain = { id: 'flat', title: 'Flat', children: { attached: [{ id: 'x', title: 'X' }] } } as RawTopic;
    assert.equal(boardScope(j, plain), plain);
    // A door that is not joined (its file lost) draws as before too.
    const lost = joinDoors({ path: 'Master.forma', sheet: w.host.doc!.sheets[0] }, () => null);
    assert.equal(boardScope(lost, plan), plan);
  }],

  ['a door card lists the tasks of its file, with their progress and the status they roll up to', async () => {
    const w = await world();
    const j = w.join();
    const plan = boardScope(j, findTopic(host(w), 'plan')!);
    // Lanes off: the door is a card, its subtasks are RA's first level.
    const flat = objectBoard(plan, 'plan', 'none')!;
    const card = [...flat.direct.backlog, ...flat.direct.wip, ...flat.direct.done].find((c) => c.topic.id === 'd')!;
    assert.ok(card, 'the door is a card');
    assert.deepEqual(attached(card.topic).map((t) => t.id), ['drj', 'dry', 'drz']);
    assert.deepEqual(progressOf(card.topic), { done: 1, total: 3 });
    assert.equal(rolledStatus(card.topic), 'wip');
    assert.ok(flat.direct.wip.some((c) => c.topic.id === 'd'), 'in the WIP column');
    // Lanes on: a door with tasks behind it is a lane by rule, its file's tasks its cards (design: "a card or a lane").
    const lanes = objectBoard(plan, 'plan', 'auto')!;
    const lane = lanes.lanes.find((l) => l.area.id === 'd')!;
    // (Dr J has a subtask of its own in RA: its status rolls up from it, Backlog.)
    assert.deepEqual(lane.columns.backlog.map((c) => c.topic.id), ['drj', 'dry']);
    assert.deepEqual(lane.columns.wip.map((c) => c.topic.id), []);
    assert.deepEqual(lane.columns.done.map((c) => c.topic.id), ['drz']);
  }],

  ['the map marks a door with the status of its file\'s tasks, and the Nodes above it roll up from it', async () => {
    const w = await world();
    const j = w.join();
    const plain = badgeMap(host(w)), joined = badgeMap(j.sheet.rootTopic);
    assert.equal(plain.get('d'), undefined, 'the door alone is a Backlog leaf');
    assert.equal(joined.get('d'), 'wip', 'through the door: one of three done');
    assert.equal(joined.get('d2'), 'done', 'RB: all done');
    assert.equal(joined.get('plan'), 'wip', 'the board Node above it rolls up too');
    assert.equal(joined.get('mRoot'), undefined, 'the central Node never has one');
    // Display only: the master map's own Nodes are not changed.
    assert.equal(statusOf(findTopic(host(w), 'd')!), 'backlog');
  }],

  ['what lives behind a door is told from what lives here', async () => {
    const w = await world();
    const j = w.join();
    assert.equal(behindDoor(j, 'drj'), true);
    assert.equal(behindDoor(j, 's'), true);
    assert.equal(behindDoor(j, 'd'), false, 'the door itself lives here');
    assert.equal(behindDoor(j, 'plan'), false);
    assert.equal(behindDoor(j, 'nowhere'), false);
    assert.equal(behindDoor(j, null), false);
    assert.equal(behindDoor(null, 'drj'), false);
  }],

  ['a tick on a task behind the door is written to its file; this map is not touched', async () => {
    const w = await world();
    const before = w.map.get('Master.forma');
    assert.equal(await w.writes.write(w.join(), (sh) => statusOn(sh.rootTopic, ['dry'], 'done', DAY), '"Dr Y" → Done'), true);
    await w.stores.settled();
    assert.equal(statusOf(w.inFile('RA.forma', 'dry')!), 'done');
    assert.equal(taskOf(w.inFile('RA.forma', 'dry')!).done, DAY);
    assert.equal(w.map.get('Master.forma'), before, 'the master map is the same, byte for byte');
    assert.ok(w.told.some((t) => t.includes('"Dr Y" → Done (in RA)')), w.told.join(' | '));
  }],

  ['a card dragged to another column of the door\'s lane is written to its file; to a lane of this map, refused', async () => {
    const w = await world();
    const before = w.map.get('Master.forma');
    // Lanes on: Dr Y (RA, Backlog) to Done in the RA lane.
    assert.equal(await w.writes.write(w.join(), (sh) => moveObjectCard(sh.rootTopic, 'plan', 'auto', 'dry', 'd', 'done', null), '"Dr Y" moved'), true);
    await w.stores.settled();
    assert.equal(statusOf(w.inFile('RA.forma', 'dry')!), 'done');
    assert.deepEqual(attached(w.inFile('RA.forma', 'raRoot')!).map((t) => t.id), ['drj', 'dry', 'drz'], 'it stays where it is in RA');
    assert.equal(w.map.get('Master.forma'), before);
    // Dr Z (RA) to the Area lane (this map): a move between files, refused whole.
    const ra = w.map.get('RA.forma');
    assert.equal(await w.writes.write(w.join(), (sh) => moveObjectCard(sh.rootTopic, 'plan', 'auto', 'drz', 'area', 'backlog', null), '"Dr Z" moved'), false);
    await w.stores.settled();
    assert.equal(w.map.get('RA.forma'), ra, 'RA is the same');
    assert.equal(w.map.get('Master.forma'), before, 'and so is this map');
    assert.ok(w.told.some((t) => t.includes('Move to its own file')), w.told.join(' | '));
  }],

  ['a status set on a door by hand (its own, as a Node of this map) wins over its file\'s tasks; none: it follows them', async () => {
    const w = await world();
    const rejoin = () => w.join();
    assert.equal(badgeMap(rejoin().sheet.rootTopic).get('d'), 'wip', 'no status of its own: it follows RA (one of three done)');
    // Status ▸ Done (or D) on the door, as on any Node of this map: the door is a leaf here, it takes it as its own.
    assert.equal(statusOn(host(w), ['d'], 'done', DAY), true);
    assert.equal(statusOf(findTopic(host(w), 'd')!), 'done', 'written on the door, in this map');
    const j = rejoin();
    const door = findTopic(j.sheet.rootTopic, 'd')!;
    assert.equal(rolledStatus(door), 'done', 'shown as its status by hand');
    assert.equal(badgeMap(j.sheet.rootTopic).get('d'), 'done', 'and so is its mark');
    assert.deepEqual(progressOf(door), { done: 1, total: 3 }, 'its Progress still counts RA\'s tasks');
    assert.equal(statusOf(findTopic(readMap(w.map.get('RA.forma')!).sheets[0].rootTopic, 'drj')!), 'wip', 'RA is not touched');
    // Backlog: no status of its own again, it follows RA.
    assert.equal(statusOn(host(w), ['d'], 'backlog', DAY), true);
    assert.equal(badgeMap(rejoin().sheet.rootTopic).get('d'), 'wip');
  }],

  ['a door\'s status by hand and its own status are kept together through the joined read', async () => {
    const w = await world();
    assert.equal(statusOn(host(w), ['d'], 'wip', DAY), true);
    // Something else on the door changes (as End Sprint moves its pin), with a task behind it: no made-up `manual` here.
    assert.equal(await w.writes.write(w.join(), (sh) => {
      const t = findTopic(sh.rootTopic, 'd')!;
      t.formaTask = { ...taskOf(t), sprint: 's1' };
      statusOn(sh.rootTopic, ['dry'], 'done', DAY);
    }, 'changed'), true);
    await w.stores.settled();
    assert.deepEqual(taskOf(findTopic(host(w), 'd')!), { status: 'wip', manual: 'wip', sprint: 's1' });
    assert.equal(statusOf(w.inFile('RA.forma', 'dry')!), 'done');
    // A status by hand given on the joined read (a board drag on the door) is written as its own status.
    assert.equal(await w.writes.write(w.join(), (sh) => setManual(findTopic(sh.rootTopic, 'd')!, 'done'), 'done'), true);
    assert.deepEqual(taskOf(findTopic(host(w), 'd')!), { status: 'done', done: DAY, manual: 'done', sprint: 's1' });
    // Back to Auto there: no status by hand (its own status what RA shows), it follows its file's tasks again.
    assert.equal(await w.writes.write(w.join(), (sh) => setManual(findTopic(sh.rootTopic, 'd')!, null), 'auto'), true);
    assert.deepEqual(taskOf(findTopic(host(w), 'd')!), { status: 'wip', sprint: 's1' });
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'wip', 'two of three done in RA');
  }],

  ['a door with no status of its own given one through the joined read: by hand, and its own status too', async () => {
    const w = await world();
    // As a Sprint box or End Sprint does on a Node with tasks: a status by hand on the door.
    assert.equal(await w.writes.write(w.join(), (sh) => setManual(findTopic(sh.rootTopic, 'd')!, 'done'), 'done'), true);
    assert.deepEqual(taskOf(findTopic(host(w), 'd')!), { status: 'done', done: DAY, manual: 'done' });
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'done');
  }],

  ['a door made by Move to its own file (the status its tasks showed is its own, none by hand) follows its file\'s tasks', async () => {
    const w = await world();
    w.host.change(() => { const t = findTopic(host(w), 'd')!; t.formaTask = { status: 'done', done: DAY }; return 'd'; });
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'wip', 'RA: one of three done');
    // Done by hand, though it was Done already; then Auto: it follows RA again.
    assert.equal(statusOn(host(w), ['d'], 'done', DAY), true, 'Done by hand, though it was Done already');
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'done');
    assert.equal(autoOn(host(w), ['d']), true);
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'wip');
  }],

  ['a write asked for through a read that is gone when it runs: nothing written, said so', async () => {
    const w = await world();
    const before = [w.map.get('Master.forma'), w.map.get('RA.forma')];
    assert.equal(await w.writes.write(() => null, (sh) => statusOn(sh.rootTopic, ['dry'], 'done', DAY), 'tick'), false);
    assert.deepEqual([w.map.get('Master.forma'), w.map.get('RA.forma')], before);
    assert.ok(w.told.some((t) => t.includes('changed meanwhile')), w.told.join(' | '));
  }],

  ['before its file is read, a board drag or Auto on a leaf door keeps its status by hand with its own; other writes leave it', async () => {
    const w = await world();
    // Lanes off, nothing read: Plan's door card dragged to Done, on this map alone.
    assert.equal(moveObjectCard(host(w), 'plan', 'none', 'd', 'direct', 'done', null), 'd');
    assert.equal(manualOf(findTopic(host(w), 'd')!), 'done', 'Done by hand');
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'done', 'so it stays Done once RA is read');
    // Auto: nothing by hand; its own status stays (what shows while its file is not read). Auto again: nothing to do.
    assert.equal(autoOn(host(w), ['d']), true);
    assert.deepEqual([statusOf(findTopic(host(w), 'd')!), manualOf(findTopic(host(w), 'd')!)], ['done', null]);
    assert.equal(autoOn(host(w), ['d']), false);
    // A door whose own status and status by hand differ is left as it is by a write that does not touch it.
    w.host.change(() => { findTopic(host(w), 'd')!.formaTask = { status: 'done', done: DAY, manual: 'wip' }; return 'd'; });
    assert.equal(await w.writes.write(w.join(), (sh) => statusOn(sh.rootTopic, ['dry'], 'done', DAY), 'tick'), true);
    assert.deepEqual(taskOf(findTopic(host(w), 'd')!), { status: 'done', done: DAY, manual: 'wip' });
  }],

  ['a door card dragged to Backlog on the joined read: no status by hand, it follows its file\'s tasks', async () => {
    const w = await world();
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'wip');
    // Lanes off: the door card (WIP, from RA) to Backlog, as a board drag on it does.
    assert.equal(await w.writes.write(w.join(), (sh) => moveObjectCard(sh.rootTopic, 'plan', 'none', 'd', 'direct', 'backlog', null), 'moved'), true);
    assert.equal(manualOf(findTopic(host(w), 'd')!), null, 'nothing by hand');
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'wip', 'it follows RA');
    // Done by hand, then Done again when all of RA is Done (by hand goes, as for any Node): it shows Done, its own status too.
    assert.equal(statusOn(host(w), ['d'], 'done', DAY), true);
    for (const id of ['drj', 'dry', 's']) await w.writes.write(w.join(), (sh) => statusOn(sh.rootTopic, [id], 'done', DAY), 'tick');
    assert.equal(await w.writes.write(w.join(), (sh) => statusOn(sh.rootTopic, ['d'], 'done', DAY), 'done'), true);
    assert.deepEqual([statusOf(findTopic(host(w), 'd')!), manualOf(findTopic(host(w), 'd')!)], ['done', null]);
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'done');
  }],

  ['Status ▸ Auto on the map offers and takes off a leaf door\'s status by hand; a drop on a Sprint column gives one', async () => {
    const w = await world();
    statusOn(host(w), ['d'], 'done', DAY);
    assert.ok(JSON.stringify(statusMenu(host(w), ['d'])).includes('"title":"Auto"'), 'Auto is in the Status menu of a leaf door');
    w.host.selected = 'd';
    w.host.send({ do: 'auto' });
    assert.equal(manualOf(findTopic(host(w), 'd')!), null);
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'wip', 'it follows RA');
    // A Sprint box's Done column: Done by hand, so it stays there once RA is read.
    w.host.change(() => { w.host.doc!.sheets[0][SPRINTS_KEY] = [{ id: 'sp', name: 'Sprint 1', start: DAY, end: DAY }]; return 'd'; });
    assert.equal(dropOnSprint(w.host.doc!.sheets[0], ['d'], 'sp', 'done', DAY), true);
    assert.equal(manualOf(findTopic(host(w), 'd')!), 'done');
    assert.equal(badgeMap(w.join().sheet.rootTopic).get('d'), 'done');
  }],

  ['the map\'s marks through doors are read in place, as the joined read shows them', async () => {
    const w = await world();
    const read = (d: { file: string }) => (w.map.has(d.file) ? { path: d.file, sheet: readMap(w.map.get(d.file)!).sheets[0] } : null);
    const { hung, unread } = doorsHung({ path: 'Master.forma', sheet: w.host.doc!.sheets[0] }, read);
    assert.equal(unread, false);
    assert.deepEqual([...hung.keys()].sort(), ['d', 'd2']);
    const through = badgeMap(host(w), (t) => hung.get(t.id));
    const joined = badgeMap(w.join().sheet.rootTopic);
    for (const id of ['d', 'd2', 'plan', 'area', 'a1', 'other']) assert.equal(through.get(id), joined.get(id), id);
    assert.equal(through.get('d'), 'wip');
    // The DoorJoin of the open file: nothing copied (the hung Nodes are the read file's own), made once per change.
    let rev = 0;
    const sheets = new DoorSheets({
      fileOf: async (file) => (w.map.has(file) ? file : null), versionOf: (p) => (w.map.has(p) ? 'v1' : null), sheetOf: async (p) => ({ sheet: readMap(w.map.get(p)!).sheets[0], whole: true }),
    }, () => {});
    const join = new DoorJoin(sheets, () => 'Master.forma', () => rev);
    const sheet = w.host.doc!.sheets[0];
    assert.equal(join.hungOf(sheet), null, 'nothing read yet');
    await sheets.refresh({ path: 'Master.forma', sheet });
    const h = join.hungOf(sheet)!;
    assert.ok(h, 'read in the background');
    assert.equal(join.hungOf(sheet), h, 'kept while the map is the same');
    const ra = sheets.read({ file: 'RA.forma', id: 'raRoot' })!;
    assert.equal(h(findTopic(sheet.rootTopic, 'd')!)![0], attached(ra.sheet.rootTopic)[0], 'the file\'s own Node, not a copy');
  }],

  ['marks in place: a file is hung under the first door that reaches it; an id met again stops no draw; the Done key reads the mark', async () => {
    const ra = raRoot();
    const read = (files: Record<string, RawTopic>) => (d: { file: string }) => (files[d.file] ? { path: d.file, sheet: { id: 's', title: 'S', rootTopic: files[d.file] } as never } : null);
    // Door D1 to RA holds a door D2 to RA too: RA hangs under D1, as on the boards (joinDoors).
    const m1 = { id: 'm', title: 'M', children: { attached: [{ id: 'd1', title: 'RA', formaDoor: { file: 'RA.forma', id: 'raRoot' }, children: { attached: [{ id: 'd2', title: 'RA again', formaDoor: { file: 'RA.forma', id: 'raRoot' } }] } }] } } as RawTopic;
    const sheet1 = { id: 's1', title: 'S', rootTopic: m1 } as never;
    const h1 = doorsHung({ path: 'Master.forma', sheet: sheet1 }, read({ 'RA.forma': ra })).hung;
    assert.deepEqual([...h1.keys()], ['d1']);
    assert.deepEqual([...joinDoors({ path: 'Master.forma', sheet: sheet1 }, read({ 'RA.forma': ra })).doors.filter((d) => d.state === 'joined').map((d) => d.door)], ['d1']);
    // Door K in RA leads to RB, whose first level holds a copy of K (same id): left out, the marks are drawn.
    const k = { id: 'k', title: 'K', formaDoor: { file: 'RB.forma', id: 'rbRoot' } } as RawTopic;
    const ra2 = { id: 'raRoot', title: 'RA', children: { attached: [k] } } as RawTopic;
    const rb = { id: 'rbRoot', title: 'RB', children: { attached: [{ id: 'k', title: 'K copy', children: { attached: [{ id: 'x', title: 'X', formaTask: { status: 'done' } }] } }, { id: 'y', title: 'Y', formaTask: { status: 'wip' } }] } } as RawTopic;
    const m2 = { id: 'm', title: 'M', children: { attached: [{ id: 'd', title: 'RA', formaDoor: { file: 'RA.forma', id: 'raRoot' } }] } } as RawTopic;
    const h2 = doorsHung({ path: 'Master.forma', sheet: { id: 's2', title: 'S', rootTopic: m2 } as never }, read({ 'RA.forma': ra2, 'RB.forma': rb })).hung;
    assert.deepEqual(h2.get('k')!.map((t) => t.id), ['y']);
    assert.equal(badgeMap(m2, (t) => h2.get(t.id)).get('d'), 'wip');
    // The Done key on a door whose mark shows Done (its tasks all Done, its own status Backlog): Backlog.
    const allDone = { id: 'raRoot', title: 'RA', children: { attached: [{ id: 'z', title: 'Z', formaTask: { status: 'done' } }] } } as RawTopic;
    const h3 = doorsHung({ path: 'Master.forma', sheet: { id: 's3', title: 'S', rootTopic: m2 } as never }, read({ 'RA.forma': allDone })).hung;
    assert.deepEqual(hoverChange(m2, { do: 'status', status: 'toggle-done' }, ['d'], (t) => h3.get(t.id)), { do: 'status', status: 'backlog', ids: ['d'] });
  }],

  ['two quick writes: the second is made on the read as the first left it', async () => {
    const w = await world();
    const flip = (sh: { rootTopic: RawTopic }) => {
      const t = findTopic(sh.rootTopic, 'dry')!;
      statusOn(sh.rootTopic, ['dry'], statusOf(t) === 'done' ? 'backlog' : 'done', DAY);
    };
    const first = w.writes.write(() => w.join(), flip, 'tick');
    const second = w.writes.write(() => w.join(), flip, 'tick');
    assert.deepEqual([await first, await second], [true, true]);
    await w.stores.settled();
    assert.equal(statusOf(w.inFile('RA.forma', 'dry')!), 'backlog', 'ticked twice: as it was');
  }],

  ['the joined read of the open file is made once per change, read in the background, null without doors', async () => {
    const w = await world();
    let drawn = 0, rev = 0;
    const sheets = new DoorSheets({
      fileOf: async (file) => (w.map.has(file) ? file : null),
      versionOf: (p) => (w.map.has(p) ? 'v1' : null),
      sheetOf: async (p) => ({ sheet: readMap(w.map.get(p)!).sheets[0], whole: true }),
    }, () => { drawn++; });
    const join = new DoorJoin(sheets, () => 'Master.forma', () => rev);
    const sheet = w.host.doc!.sheets[0];
    assert.equal(join.of(sheet), null, 'nothing read yet: drawn from the file');
    await sheets.refresh({ path: 'Master.forma', sheet });
    assert.equal(drawn, 1, 'drawn again once the files came');
    const j = join.of(sheet)!;
    assert.deepEqual(j.files, ['Master.forma', 'RA.forma', 'RB.forma']);
    assert.equal(join.of(sheet), j, 'kept while the map is the same');
    rev++;
    assert.notEqual(join.of(sheet), j, 'made again after a change');
    assert.equal(join.of({ ...sheet, rootTopic: { id: 'x', title: 'X' } }), null, 'a map with no door has none');
    assert.equal(join.of(null), null);
  }],
];

function host(w: { host: ViewHost }): RawTopic {
  return w.host.doc!.sheets[0].rootTopic;
}

void (async () => {
  for (const [name, fn] of tests) {
    try { await fn(); } catch (e) { throw new Error(`doorboard: ${name}: ${(e as Error).message}`); }
  }
  console.log('doorboard: ok');
})().catch((e: unknown) => { console.error(e); process.exit(1); });
