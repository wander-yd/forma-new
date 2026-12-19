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
import { joinDoors } from '../joined';
import { DoorWrites } from '../doorwrite';
import { autoThrough, statusOn, statusThrough } from '../cardedits';
import { hoverChange } from '../hoverkeys';
import { statusAsShown, statusMenu } from '../viewmenu';
import { contextItems } from '../mapview/menus';
import { badgeMap, progressOf, rolledStatus, statusOf, taskOf } from './model';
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

  ['a status given on the map to a door follows what its mark shows (its file\'s tasks), and is written here', async () => {
    const w = await world();
    const j = w.join();
    const real = host(w);
    // The door shows WIP (one of RA's three done). Done on it: a status by hand on the door (it has tasks, as shown).
    assert.equal(statusThrough(real, j.sheet.rootTopic, ['d'], 'done', DAY), true);
    assert.deepEqual(taskOf(findTopic(real, 'd')!), { manual: 'done' });
    const again = joinDoors({ path: 'Master.forma', sheet: w.host.doc!.sheets[0] }, (d) => (w.map.has(d.file) ? { path: d.file, sheet: readMap(w.map.get(d.file)!).sheets[0] } : null));
    assert.equal(badgeMap(again.sheet.rootTopic).get('d'), 'done', 'its mark shows Done now');
    // Back to Auto: it follows RA's tasks again.
    assert.equal(autoThrough(real, again.sheet.rootTopic, ['d']), true);
    assert.deepEqual(taskOf(findTopic(real, 'd')!), {});
    // A Node with no door under it takes the status as before.
    assert.equal(statusThrough(real, j.sheet.rootTopic, ['other'], 'wip', DAY), true);
    assert.equal(statusOf(findTopic(real, 'other')!), 'wip');
    // Nothing behind the door is touched from here (its file's part is the Sprint box's or the board's).
    assert.equal(statusThrough(real, j.sheet.rootTopic, ['dry'], 'done', DAY), false);
  }],

  ['the hover keys and the Status menu read the door as its mark shows it', async () => {
    const w = await world();
    const j = w.join();
    // RB is all done: D on it is Backlog (a toggle), as for any Done Node.
    assert.deepEqual(hoverChange(j.sheet.rootTopic, { do: 'status', status: 'toggle-done' }, ['d2']), { do: 'status', status: 'backlog', ids: ['d2'] });
    const menu = statusMenu(j.sheet.rootTopic, ['d']) as { sub: { title: string; checked?: boolean }[] };
    assert.deepEqual(menu.sub.filter((e) => typeof e === 'object' && e.checked).map((e) => e.title), ['WIP', 'Auto']);
    // Every menu that lists Status reads it so: the right-click menu (made again), the top bar and the phone's ⋮.
    const plain = statusMenu(host(w), ['d'])!;
    const again = statusAsShown(['-', plain], j.sheet.rootTopic, ['d'])[1] as { sub: { title: string }[] };
    assert.ok(again.sub.some((e) => typeof e === 'object' && e.title === 'Auto'), 'the menu made again has Auto');
    const bar = contextItems(host(w), [], ['d'], null, () => false, () => false, j.sheet.rootTopic).find((i) => i.id === 'status')!;
    assert.ok(bar.entries!.some((e) => typeof e === 'object' && 'title' in e && e.title === 'Auto'), 'the top bar too');
  }],

  ['the joined read of the open file is made once per change, read in the background, null without doors', async () => {
    const w = await world();
    let drawn = 0, rev = 0;
    const sheets = new DoorSheets({
      fileOf: async (file) => (w.map.has(file) ? file : null),
      versionOf: (p) => (w.map.has(p) ? 'v1' : null),
      bytesOf: async (p) => w.map.get(p)!,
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
