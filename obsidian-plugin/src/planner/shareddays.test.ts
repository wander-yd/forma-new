// One shared copy of each day for every Daywheel that is open (src/planner/shareddays.ts): the tab and the boxes in a
// Forma space edit the same day without overwriting each other. Run with `npm test`.

import assert from 'node:assert/strict';
import { emptyDay, hourAt, joinDays, setNextNote, setNote, setRange } from './model';
import type { Day } from './model';
import { SharedDays } from './shareddays';
import { serializeDay } from './store';
import type { Files } from './store';

class FakeFiles implements Files {
  data = new Map<string, string>();
  writes = 0;
  /** Set: the next read waits for it (a slow disk). */
  slow: Promise<void> | null = null;
  async exists(p: string) { return this.data.has(p) || [...this.data.keys()].some((k) => k.startsWith(p + '/')); }
  async read(p: string) { const wait = this.slow; this.slow = null; const v = this.data.get(p); if (wait) await wait; if (v === undefined) throw new Error('nofile'); return v; }
  async write(p: string, d: string) { this.writes++; this.data.set(p, d); }
  async mkdir() {}
}

const FRI = '2026-12-04', SAT = '2026-12-05';
const path = (d: string) => `planner/${d}.json`;

/** A Daywheel on screen, reduced to what matters here: it shows a date, hears of changes, and edits what it shows. */
class Screen {
  heard: string[][] = [];
  stop: () => void;
  constructor(readonly days: SharedDays, readonly date: string) { this.stop = days.watch((dates) => { this.heard.push(dates); }); }
  get day(): Day { return this.days.joined(this.date); }
  edit(f: (d: Day) => Day) { return this.days.edit(this.date, f(this.day), this); }
}

(async () => {
  // The tab and a box on the same day: an edit in one is in the other at once, and the next edit there keeps it.
  {
    const files = new FakeFiles(), days = new SharedDays(files);
    const tab = new Screen(days, FRI), box = new Screen(days, FRI);
    await days.read(FRI);
    const a = tab.edit((d) => setRange(d, 9, 9, 'work'));
    assert.equal(hourAt(box.day, 9)?.category, 'work', 'the box has it before the file is written');
    assert.deepEqual(box.heard[box.heard.length - 1], [FRI]);
    const b = box.edit((d) => setRange(d, 14, 14, 'relax'));
    assert.deepEqual((await a).clashed, []);
    assert.deepEqual((await b).clashed, [], 'the second one is no false "changed on another device"');
    const onDisk = files.data.get(path(FRI))!;
    assert.match(onDisk, /"hour": 9,\s+"category": "work"/);
    assert.match(onDisk, /"hour": 14,\s+"category": "relax"/);

    // One undo list for the day: the box's ↶ takes the last edit back wherever it was made.
    assert.ok(days.canUndo(FRI));
    await days.travel(FRI, 'undo', box);
    assert.equal(hourAt(tab.day, 14), undefined);
    await days.travel(FRI, 'undo', box);
    assert.equal(hourAt(tab.day, 9), undefined);
    assert.ok(!days.canUndo(FRI) && days.canRedo(FRI));
    await days.travel(FRI, 'redo', tab);
    assert.equal(hourAt(box.day, 9)?.category, 'work');

    // A closed one hears nothing more.
    const n = box.heard.length;
    box.stop();
    await tab.edit((d) => setRange(d, 3, 3, 'sleep'));
    assert.equal(box.heard.length, n);
  }

  // Next Day in Friday's Daywheel is Saturday's Today: a Daywheel on Saturday shows it.
  {
    const days = new SharedDays(new FakeFiles());
    const fri = new Screen(days, FRI), sat = new Screen(days, SAT);
    await days.read(FRI);
    await days.read(SAT);
    await fri.edit((d) => setNextNote(d, 'plan the week'));
    assert.equal(sat.day.note, 'plan the week');
    assert.deepEqual(sat.heard[sat.heard.length - 1], [SAT]);

    // Undo on Friday never takes back what was done on Saturday later: that step waits until Saturday's own edit is undone.
    await sat.edit((d) => setNote(d, 'plan the week with Ann'));
    assert.ok(!days.canUndo(FRI), 'Saturday changed after it');
    await days.travel(FRI, 'undo', fri);
    assert.equal(sat.day.note, 'plan the week with Ann');
    await days.travel(SAT, 'undo', sat);
    assert.ok(days.canUndo(FRI));
    await days.travel(FRI, 'undo', fri);
    assert.equal(sat.day.note, undefined);
  }

  // Changed on another device: not overwritten; everyone gets the new version, and undo does not bring the old one back.
  {
    const files = new FakeFiles(), days = new SharedDays(files);
    const tab = new Screen(days, FRI), box = new Screen(days, FRI);
    await days.read(FRI);
    await tab.edit((d) => setRange(d, 9, 9, 'work'));
    const theirs = serializeDay(setRange(emptyDay(FRI), 20, 20, 'sleep'));
    files.data.set(path(FRI), theirs);
    const r = await box.edit((d) => setRange(d, 10, 10, 'work'));
    assert.deepEqual(r.clashed, [FRI]);
    assert.equal(files.data.get(path(FRI)), theirs);
    for (const s of [tab, box]) assert.deepEqual(s.day, joinDays(setRange(emptyDay(FRI), 20, 20, 'sleep'), emptyDay(SAT)));
    assert.ok(!days.canUndo(FRI));
    // The same found by reading again (back to the tab): the other Daywheel is told, and only when something changed.
    const heard = box.heard.length;
    await days.read(FRI);
    assert.equal(box.heard.length, heard, 'nothing new in the file');
    files.data.set(path(FRI), serializeDay(setRange(emptyDay(FRI), 21, 21, 'sleep')));
    await days.read(FRI);
    assert.equal(hourAt(box.day, 21)?.category, 'sleep');
    assert.equal(box.heard.length, heard + 1);
  }

  // An edit made while the file is being read again is not lost from the screen when the read comes back.
  {
    const files = new FakeFiles(), days = new SharedDays(files);
    const tab = new Screen(days, FRI);
    await days.read(FRI);
    await tab.edit((d) => setRange(d, 9, 9, 'work'));
    let go = () => {};
    files.slow = new Promise((r) => { go = r; });
    const reading = days.read(FRI);
    await new Promise((r) => setTimeout(r, 0));
    const edit = tab.edit((d) => setRange(d, 10, 10, 'relax'));
    go();
    await reading;
    assert.equal(hourAt(tab.day, 10)?.category, 'relax');
    assert.deepEqual((await edit).clashed, []);
    assert.match(files.data.get(path(FRI))!, /"hour": 10,\s+"category": "relax"/);
  }

  // Another device's hour, and an edit made while only the first of the two files is read again: nothing is written over.
  for (const second of ['reads', 'fails']) {
    const files = new FakeFiles(), days = new SharedDays(files);
    const tab = new Screen(days, FRI);
    await days.read(FRI);
    await tab.edit((d) => setNextNote(setRange(d, 9, 9, 'work'), 'Tomorrow'));
    files.data.set(path(FRI), serializeDay(setRange(emptyDay(FRI), 20, 20, 'sleep'))); // (synced in)
    let go = () => {};
    const read = files.read.bind(files), waiting = new Promise<void>((r) => { go = r; });
    files.read = async (p) => { if (p === path(SAT)) { await waiting; if (second === 'fails') throw new Error('disk'); } return read(p); };
    const reading = days.read(FRI).catch(() => {});
    await new Promise((r) => setTimeout(r, 5));
    const edit = tab.edit((d) => setRange(d, 10, 10, 'relax'));
    await new Promise((r) => setTimeout(r, 5));
    go();
    await reading;
    assert.deepEqual((await edit).clashed, [FRI], `${second}: the other device's version is found, not written over`);
    assert.match(files.data.get(path(FRI))!, /"hour": 20,\s+"category": "sleep"/, second);
    assert.equal(hourAt(tab.day, 20)?.category, 'sleep', `${second}: and shown`);
  }

  // A day file that cannot be read is shown empty and never written, whichever Daywheel edits it.
  {
    const files = new FakeFiles(), days = new SharedDays(files);
    files.data.set(path(FRI), '{oops');
    await days.read(FRI);
    assert.ok(days.corrupt(FRI));
    const r = await new Screen(days, FRI).edit((d) => setRange(d, 9, 9, 'work'));
    assert.deepEqual(r.unreadable, [FRI]);
    assert.equal(files.data.get(path(FRI)), '{oops');
  }

  // A disk that refuses: said, not thrown.
  {
    const files = new FakeFiles(), days = new SharedDays(files);
    await days.read(FRI);
    files.write = async () => { throw new Error('disk full'); };
    const r = await new Screen(days, FRI).edit((d) => setRange(d, 9, 9, 'work'));
    assert.deepEqual(r.failed, ['disk full']);
  }

  console.log('shared days ok');
})().catch((e) => { console.error(e); process.exit(1); });
