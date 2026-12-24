// A task in an hour of the Daywheel (docs/design/planner-levels.md §4, step B5): what the day file holds of it, what the
// task gets, what one ↶ takes back, and the question after a tick. Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { findTopic } from '../xmind';
import { type When, setWhen, whenOf } from '../when';
import { setStatus } from '../board/model';
import { emptyDay, hourAt, joinDays, moveSlot, parseDay, setHourDone, setLabel, setRange, setTask, splitDays, swapSlots, tickedTasks, type HourLink } from './model';
import { serializeDay } from './store';
import type { Files } from './store';
import { SharedDays } from './shareddays';
import { hoursLabel } from './levels';
import { hourPut } from './moves';
import { hourTasks, putInHour, type TaskSource } from './hourput';
import type { DaywheelScreen } from './platform';

const MON = '2027-08-09';
const link: HourLink = { file: 'Master.forma', id: 'ethics' };

// ------------------------------------------------------------------ the hour
let d = setRange(emptyDay(MON), 9, 9, 'work');
d = setTask(d, 9, link, ' Ethics form ');
assert.deepEqual(hourAt(d, 9), { hour: 9, category: 'work', label: 'Ethics form', node: link });
d = setLabel(d, 9, 9, 'Ethics form, page 2');
assert.equal(setTask(d, 9, link, 'Ethics form').hours[0].label, 'Ethics form, page 2', 'the same task again: its words stay');
assert.deepEqual(hourAt(d, 9)!.node, link, 'other words: still its task');
assert.equal(hourAt(setLabel(d, 9, 9, ''), 9)!.node, undefined, 'emptied: it lets go');

// a tick belongs to what the hour was for: another task comes in without it
const email = setHourDone(setLabel(emptyDay(MON), 9, 9, 'Email'), 9, true);
assert.equal(hourAt(setTask(email, 9, link, 'Ethics form'), 9)!.done, undefined, 'another task: not ticked');
assert.equal(hourAt(setTask(setHourDone(d, 9, true), 9, link, 'Ethics form'), 9)!.done, true, 'the same task again: still ticked');
const quarter = setHourDone(setHourDone(email, 10, true), 11, true);
assert.equal(setTask(quarter, 9, link, 'Ethics form').checkpoints.some((c) => c.done), false, 'nor is its Quarter any more');
assert.deepEqual(hourAt(setRange(d, 9, 9, 'relax'), 9)!.node, link, 'painted: kept');
assert.deepEqual(hourAt(swapSlots(d, 'hour', 9, 11), 11)!.node, link, 'swapped with another hour: it goes along');
assert.deepEqual(hourAt(moveSlot(d, 'hour', [9, 10, 11], 0, 2), 11)!.node, link, 'dragged down the list: too');
assert.deepEqual(hourAt(joinDays(emptyDay(MON), setTask(emptyDay('2027-08-10'), 1, link, 'Late')), 25)!.node, link, 'a night hour');
assert.deepEqual(splitDays(setTask(emptyDay(MON), 25, link, 'Late'), '2027-08-10')[1].hours[0].node, link);

const read = parseDay(JSON.parse(serializeDay(d)), MON);
assert.deepEqual(hourAt(read, 9)!.node, link, 'in the file and back');
assert.equal(serializeDay(read), serializeDay(d));
for (const bad of [7, { id: 3, file: 'a' }, { id: '', file: 'a' }, { id: 'x' }]) {
  assert.equal(parseDay({ hours: [{ hour: 9, label: 'A', node: bad }] }, MON).hours[0].node, undefined, JSON.stringify(bad));
}
assert.ok(!serializeDay(setRange(emptyDay(MON), 9, 9, 'work')).includes('node'), 'a day without tasks is written as before');

// ticked: only an hour that had the task before and was not ticked
assert.deepEqual(tickedTasks(d, setHourDone(d, 9, true)), [{ hour: 9, node: link }]);
assert.deepEqual(tickedTasks(setHourDone(d, 9, true), setHourDone(d, 9, true)), []);
assert.deepEqual(tickedTasks(d, swapSlots(setHourDone(d, 9, true), 'hour', 9, 11)), [], 'a ticked hour moved here is no tick');

assert.equal(hoursLabel([9]), '09 – 10');
assert.equal(hoursLabel([9, 10]), '09 – 11');
assert.equal(hoursLabel([9, 10, 14]), '09 – 11, 14 – 15');
assert.equal(hoursLabel([23, 24]), '23 – 01');

// ------------------------------------------------------------------ the task's time
const node = (id: string, formaDate?: When, more: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...(formaDate ? { formaDate } : {}), ...more } as RawTopic);
const tree = (): RawTopic => ({ id: 'root', title: 'Map', children: { attached: [
  node('none'), node('week', { in: '2027-W32' }), node('today', { start: MON, end: MON }),
  node('talk', { start: '2027-08-05', end: '2027-08-20' }), node('later', { start: '2027-08-17', end: '2027-08-19' }),
  node('note', undefined, { formaNote: true } as Partial<RawTopic>),
] } });
const day = { start: MON, end: MON };
assert.deepEqual(hourPut(tree(), 'none', MON)!.time, day, 'no time: this day');
assert.deepEqual(hourPut(tree(), 'week', MON)!.time, day, 'any day of the week: this one');
assert.equal(hourPut(tree(), 'today', MON)!.time, null, 'this day already');
assert.equal(hourPut(tree(), 'talk', MON)!.time, null, 'its days cover this one: they stay');
assert.deepEqual(hourPut(tree(), 'later', MON)!.time, { start: MON, end: '2027-08-11' }, 'as a drop on the day: days with an end start here');
assert.equal(hourPut(tree(), 'root', MON), null, 'the central Node is no task');
assert.equal(hourPut(tree(), 'gone', MON), null);

// ------------------------------------------------------------------ putting, undo, the question
class FakeFiles implements Files {
  data = new Map<string, string>();
  async exists(p: string) { return this.data.has(p) || [...this.data.keys()].some((k) => k.startsWith(p + '/')); }
  async read(p: string) { const v = this.data.get(p); if (v === undefined) throw new Error('nofile'); return v; }
  async write(p: string, v: string) { this.data.set(p, v); }
  async mkdir() {}
}

(async () => {
  const days = new SharedDays(new FakeFiles()), root = tree();
  const saves: Promise<unknown>[] = [];
  const app = { putTask: (hour, to, title, also) => { const r = days.edit(MON, setTask(days.joined(MON), hour, to, title), undefined, also).then((x) => x.clashed.length === 0); saves.push(r); return r; } } as DaywheelScreen;
  let shown = true;
  const done: string[][] = [];
  const source: TaskSource = {
    root: () => root,
    fileOf: () => 'Master.forma',
    setTimes: (times) => { for (const [id, when] of times) setWhen(findTopic(root, id)!, when); },
    setStatus: (ids) => { done.push(ids); for (const id of ids) setStatus(findTopic(root, id)!, 'done', MON); },
    go: () => {},
    alive: () => shown,
  };
  const time = (id: string) => whenOf(findTopic(root, id)!);
  const hour = (h: number) => hourAt(days.joined(MON), h);
  await days.read(MON); // as on screen: a day is read before it is edited

  assert.equal(putInHour(app, source, 'week', 9, MON), true);
  await Promise.all(saves);
  assert.deepEqual([hour(9)!.label, hour(9)!.node, time('week')], ['week', { file: 'Master.forma', id: 'week' }, day]);
  await days.travel(MON, 'undo');
  assert.deepEqual([hour(9), time('week')], [undefined, { in: '2027-W32' }], 'one ↶ takes the hour and the time back');
  await days.travel(MON, 'redo');
  assert.deepEqual([hour(9)!.label, time('week')], ['week', day], 'and ↷ brings both again');

  // A time changed elsewhere meanwhile is not written over.
  setWhen(findTopic(root, 'week')!, { in: '2027-09' });
  await days.travel(MON, 'undo');
  assert.deepEqual([hour(9), time('week')], [undefined, { in: '2027-09' }]);
  // Nor anything once the map is gone from the screen.
  assert.equal(putInHour(app, source, 'none', 10, MON), true);
  await Promise.all(saves);
  shown = false;
  await days.travel(MON, 'undo');
  assert.deepEqual([hour(10), time('none')], [undefined, day]);
  shown = true;

  assert.equal(putInHour(app, source, 'root', 11, MON), false, 'no task: nothing is written');
  assert.equal(hour(11), undefined);
  assert.equal(putInHour(app, source, 'today', 11, MON), true);
  assert.deepEqual([hour(11)!.label, time('today')], ['today', day], 'its time was this day: only the hour');

  // Its hour has it already, but it was moved since: putting it there again moves it back, and one ↶ undoes that move.
  setWhen(findTopic(root, 'today')!, { start: '2027-08-17', end: '2027-08-17' });
  assert.equal(putInHour(app, source, 'today', 11, MON), true);
  await Promise.all(saves);
  assert.deepEqual(time('today'), day);
  await days.travel(MON, 'undo');
  assert.deepEqual([hour(11)!.label, time('today')], ['today', { start: '2027-08-17', end: '2027-08-17' }], 'only the time goes back');
  await days.travel(MON, 'redo');
  assert.deepEqual(time('today'), day);

  // A day that cannot be saved takes nothing: the task stays at its time.
  const files = new FakeFiles(), broken = new SharedDays(files);
  await files.write(`planner/${MON}.json`, 'not json');
  await broken.read(MON);
  const there: Promise<boolean>[] = [];
  const other = { putTask: (h, to, title, also) => { const r = broken.edit(MON, setTask(broken.joined(MON), h, to, title), undefined, also).then((x) => x.unreadable.length + x.failed.length + x.clashed.length === 0); there.push(r); return r; } } as DaywheelScreen;
  setWhen(findTopic(root, 'week')!, { in: '2027-W32' });
  assert.equal(putInHour(other, source, 'week', 9, MON), true);
  await Promise.all(there);
  assert.deepEqual(time('week'), { in: '2027-W32' }, 'not saved: the time stays');

  const links = hourTasks(source, () => {});
  assert.equal(links.todo({ file: 'Master.forma', id: 'today' }), 'today');
  assert.equal(links.todo({ file: 'Master.forma', id: 'gone' }), null);
  links.done([{ file: 'Master.forma', id: 'today' }, { file: 'Master.forma', id: 'gone' }]);
  assert.deepEqual(done, [['today']]);
  assert.equal(links.todo({ file: 'Master.forma', id: 'today' }), null, 'Done: not asked again');

  await Promise.all(saves);
  console.log('hour tasks ok');
})().catch((e) => { console.error(e); process.exit(1); });
