// An hour typed in quick capture goes into that hour of the Daywheel (docs/design/todoist-style.md section 3, TD2): what
// the day file holds then, what an hour that has words keeps, and what Undo takes back. Run with `npm test`.

import assert from 'node:assert/strict';
import { emptyDay, hourAt, setHourDone, setLabel, setRange } from './model';
import { type Files, serializeDay } from './store';
import { SharedDays } from './shareddays';
import { type HourSaid, type TypedNode, putTypedHour, slotOf } from './typedhour';

const FRI = '2026-12-25', SAT = '2026-12-26';

class FakeFiles implements Files {
  data = new Map<string, string>();
  fail = false;
  async exists(p: string) { return this.data.has(p) || [...this.data.keys()].some((k) => k.startsWith(p + '/')); }
  async read(p: string) { const v = this.data.get(p); if (v === undefined) throw new Error('nofile'); return v; }
  async write(p: string, v: string) { if (this.fail) throw new Error('disk full'); this.data.set(p, v); }
  async mkdir() {}
}

/** A day, its file, the Node just captured, and the notices. */
function setUp(before?: (files: FakeFiles) => void) {
  const files = new FakeFiles();
  before?.(files);
  const days = new SharedDays(files);
  const said: HourSaid[] = [];
  const node = { there: true, changed: false, opened: 0, name: 'Call Ann' };
  const captured: TypedNode = {
    file: 'Master.forma', id: 'n1', name: 'Call Ann', added: 'Added to Inbox', undone: 'Capture undone',
    nameNow: async () => (node.there ? node.name : null),
    undo: async () => { if (node.changed) return false; node.there = false; return true; },
    open: () => { node.opened++; },
  };
  const put = (slot = 15, day = FRI) => putTypedHour(days, captured, { day, slot, today: '2026-12-24' }, (n) => said.push(n));
  const last = () => said[said.length - 1];
  const buttons = () => last().buttons.map((b) => b.label);
  /** Presses [label] on the newest notice and waits for what it does. */
  const press = async (label: string) => {
    const n = said.length;
    last().buttons.find((b) => b.label === label)!.run();
    for (let i = 0; i < 100 && said.length === n && label !== 'Open'; i++) await new Promise((r) => setTimeout(r, 1));
  };
  const file = (date = FRI) => files.data.get(`planner/${date}.json`);
  const hour = async (slot = 15, day = FRI) => { await days.read(day); return hourAt(days.joined(day), slot); };
  return { files, days, said, node, put, last, buttons, press, file, hour };
}

(async () => {
  assert.deepEqual([slotOf(15, 0), slotOf(1, 0), slotOf(1, 6), slotOf(6, 6)], [15, 1, 25, 6]);

  // A free hour: the Node's name and where it is; Undo takes both back.
  {
    const t = setUp();
    await t.put();
    assert.deepEqual(await t.hour(), { hour: 15, category: null, label: 'Call Ann', node: { file: 'Master.forma', id: 'n1' } });
    assert.equal(t.last().text, 'Added to Inbox, Fri 25 Dec, 15:00 – 16:00');
    assert.deepEqual(t.buttons(), ['Undo', 'Open']);
    await t.press('Open');
    assert.equal(t.node.opened, 1);
    await t.press('Undo');
    assert.deepEqual([t.node.there, await t.hour(), t.last().text], [false, undefined, 'Capture undone']);
  }

  // A painted hour keeps its colour.
  {
    const t = setUp((f) => f.data.set(`planner/${FRI}.json`, serializeDay(setRange(emptyDay(FRI), 15, 15, 'work'))));
    await t.put();
    assert.deepEqual([(await t.hour())!.category, (await t.hour())!.label], ['work', 'Call Ann']);
    await t.press('Undo');
    assert.deepEqual(await t.hour(), { hour: 15, category: 'work', label: '' });
  }

  // An hour with words is not written over; Put here does, and Undo gives them back.
  {
    const gym = serializeDay(setLabel(emptyDay(FRI), 15, 15, 'Gym'));
    const t = setUp((f) => f.data.set(`planner/${FRI}.json`, gym));
    await t.put();
    assert.equal(t.file(), gym, 'nothing written');
    assert.equal(t.last().text, 'Added to Inbox, Fri 25 Dec. 15:00 has “Gym”.');
    assert.deepEqual(t.buttons(), ['Put here', 'Undo', 'Open']);
    await t.press('Put here');
    assert.equal((await t.hour())!.label, 'Call Ann');
    assert.equal(t.last().text, 'Added to Inbox, Fri 25 Dec, 15:00 – 16:00 (was “Gym”)');
    await t.press('Undo');
    assert.deepEqual([t.node.there, t.file()], [false, gym]);
  }
  // Undo on the first notice leaves the other words alone.
  {
    const gym = serializeDay(setLabel(emptyDay(FRI), 15, 15, 'Gym'));
    const t = setUp((f) => f.data.set(`planner/${FRI}.json`, gym));
    await t.put();
    await t.press('Undo');
    assert.deepEqual([t.node.there, t.file(), t.last().text], [false, gym, 'Capture undone']);
  }
  // A ticked hour with no words is not unticked unasked.
  {
    const ticked = serializeDay(setHourDone(emptyDay(FRI), 15, true));
    const t = setUp((f) => f.data.set(`planner/${FRI}.json`, ticked));
    await t.put();
    assert.equal(t.last().text, 'Added to Inbox, Fri 25 Dec. 15:00 is ticked.');
    assert.equal(t.file(), ticked);
    await t.press('Put here');
    await t.press('Undo');
    assert.equal((await t.hour())!.done, true);
  }

  // One of the two was changed since: neither is taken back.
  {
    const t = setUp();
    await t.put();
    await t.days.edit(FRI, setLabel(t.days.joined(FRI), 15, 15, 'Call Ann and Bo'));
    await t.press('Undo');
    assert.deepEqual([t.node.there, (await t.hour())!.label], [true, 'Call Ann and Bo']);
    assert.equal(t.last().text, '15:00 in the Daywheel changed since: nothing undone');
  }
  {
    const t = setUp();
    await t.put();
    t.node.changed = true;
    await t.press('Undo');
    assert.deepEqual([t.node.there, (await t.hour())!.label, t.last().text], [true, 'Call Ann', 'The map changed since: nothing undone']);
  }

  // A night hour of the day is in the next day's file.
  {
    const t = setUp();
    await t.put(25);
    assert.equal(t.file(FRI), undefined);
    assert.ok(t.file(SAT)!.includes('"hour": 1'));
    assert.equal(t.last().text, 'Added to Inbox, Fri 25 Dec, 01:00 – 02:00');
    await t.press('Undo');
    assert.equal(await t.hour(25), undefined);
  }

  // A day file that cannot be read is never written, and the notice stays with the hour it could not take.
  {
    const t = setUp((f) => f.data.set(`planner/${FRI}.json`, 'not json'));
    await t.put();
    assert.equal(t.file(), 'not json');
    assert.equal(t.last().text, 'Added to Inbox, Fri 25 Dec. 15:00 is not in the Daywheel: the day file cannot be read.');
    assert.deepEqual([t.buttons(), t.last().ms], [['Undo', 'Open'], 0]);
  }
  // A day that cannot be saved says so, and can be tried again.
  {
    const t = setUp();
    t.files.fail = true;
    await t.put();
    assert.equal(t.last().text, 'Added to Inbox, Fri 25 Dec. 15:00 is not in the Daywheel: the day could not be saved.');
    assert.deepEqual([t.buttons(), t.last().ms], [['Put here', 'Undo', 'Open'], 0]);
  }

  // A save that failed leaves nothing behind in the Daywheel: a later edit of the day does not write it.
  {
    const t = setUp();
    t.files.fail = true;
    await t.put();
    t.files.fail = false;
    assert.equal(await t.hour(), undefined);
    await t.days.edit(FRI, setRange(t.days.joined(FRI), 9, 9, 'work'));
    assert.ok(!t.file()!.includes('Call Ann'), t.file());
    await t.press('Put here');
    assert.equal((await t.hour())!.label, 'Call Ann', 'and Put here tries again');
  }
  // Put here on a Node that was renamed uses the name it has now; on one that is gone, writes nothing.
  {
    const gym = serializeDay(setLabel(emptyDay(FRI), 15, 15, 'Gym'));
    const t = setUp((f) => f.data.set(`planner/${FRI}.json`, gym));
    await t.put();
    t.node.name = 'Call Bo';
    await t.press('Put here');
    assert.equal((await t.hour())!.label, 'Call Bo');
    const u = setUp((f) => f.data.set(`planner/${FRI}.json`, gym));
    await u.put();
    u.node.there = false;
    await u.press('Put here');
    assert.deepEqual([u.file(), u.last().text], [gym, 'The Node is not there any more: 15:00 is left as it is']);
  }

  console.log('typed hour ok');
})().catch((e) => { console.error(e); process.exit(1); });
