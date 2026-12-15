// Day Planner model (src/planner/model.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import {
  foldersOf, normalizeWeeks, emptyDay, quarterOf, quarterHours, setRange, setHour, setLabel, clearRange, brushHours, hourAt, setQuarter, quarterCategory,
  hourCategory, parseTemplate, EMPTY_TEMPLATE, quarterAt, setCheckpoint, checkpointAt, parseDay, joinDays, splitDays,
  parseTemplates, parseWeekdays, setNote, setHourDone, swapSlots, moveSlot, templateOf, setDayTemplate, weekdayOf, Template,
} from './model';
import { serializeDay } from './store';

// quarters are clock-aligned
assert.equal(quarterOf(0), 0);
assert.equal(quarterOf(11), 9);
assert.equal(quarterOf(23), 21);
assert.throws(() => quarterOf(48)); // 24–47 = the next day while joined
assert.deepEqual(quarterHours(12), [12, 13, 14]);
assert.throws(() => quarterHours(13));

const tpl = parseTemplate(['sleep', 'sleep', 'routine', 'work', 'personal', 'work', 'relax', 'bogus']);
assert.deepEqual(tpl, ['sleep', 'sleep', 'routine', 'work', 'personal', 'work', 'relax', null]);
assert.deepEqual(parseTemplate('x'), EMPTY_TEMPLATE);

// colour order: own hour → day's Quarter → template → none
let d = emptyDay('2026-12-04');
assert.equal(hourCategory(d, tpl, 10), 'work'); // template
assert.equal(hourCategory(d, EMPTY_TEMPLATE, 10), null); // grey
d = setQuarter(d, 9, 'personal');
assert.equal(hourCategory(d, tpl, 10), 'personal'); // day's Quarter beats template
d = setHour(d, 10, 'relax');
assert.equal(hourCategory(d, tpl, 10), 'relax'); // own colour beats Quarter
assert.equal(hourCategory(d, tpl, 11), 'personal');

// setting a Quarter clears its hours' own colours; null = grey that day; undefined = back to template
d = setRange(d, 11, 13, 'sleep'); // crosses into the next Quarter
d = setQuarter(d, 9, 'work');
assert.deepEqual(d.hours.map((h) => h.hour), [12, 13]);
assert.equal(hourCategory(d, tpl, 10), 'work');
d = setQuarter(d, 9, null);
assert.equal(quarterCategory(d, tpl, 9), null);
assert.deepEqual(quarterAt(d, 9), { start_hour: 9, category: null });
assert.equal(hourCategory(d, tpl, 9), null);
d = setQuarter(d, 9, undefined);
assert.equal(quarterAt(d, 9), undefined);
assert.equal(hourCategory(d, tpl, 9), 'work');
assert.throws(() => setQuarter(d, 10, 'work'));

// ranges: backwards drag, clear back to the Quarter, immutability
d = setRange(emptyDay('x'), 5, 3, 'work');
assert.deepEqual(d.hours.map((h) => [h.hour, h.category]), [[3, 'work'], [4, 'work'], [5, 'work']]);
d = clearRange(d, 4);
assert.deepEqual(d.hours.map((h) => h.hour), [3, 5]);
const before = d;
setHour(d, 7, 'sleep');
assert.equal(before.hours.length, 2);
assert.equal(hourAt(d, 4), undefined);

// a checkpoint's tick moves its hours' ticks (not their colours)
d = setCheckpoint(d, 3, { deliverable: '  Ship it ', done: true });
assert.deepEqual(d.hours.map((h) => [h.hour, h.category]), [[3, "work"], [4, null], [5, "work"]]); // ticking the Quarter ticks its hours; colours stay
assert.deepEqual(checkpointAt(d, 3), { start_hour: 3, deliverable: 'Ship it', done: true });
// an empty, not-done checkpoint is not kept
assert.equal(checkpointAt(setCheckpoint(d, 3, { deliverable: ' ', done: false }), 3), undefined);
assert.ok(checkpointAt(setCheckpoint(d, 3, { deliverable: '', done: true }), 3));

// activity and colour are independent
{
  const a = setLabel(setRange(emptyDay('x'), 8, 9, 'work'), 8, 9, ' Planner ');
  assert.deepEqual(a.hours, [{ hour: 8, category: 'work', label: 'Planner' }, { hour: 9, category: 'work', label: 'Planner' }]);
  assert.equal(setHour(a, 8, 'relax').hours[0].label, 'Planner'); // colour change keeps activity
  const c = clearRange(a, 8, 9); // back to Quarter colour, activity stays
  assert.deepEqual(c.hours, [{ hour: 8, category: null, label: 'Planner' }, { hour: 9, category: null, label: 'Planner' }]);
  assert.equal(setQuarter(a, 6, 'sleep').hours[0].category, null);
  assert.equal(setQuarter(a, 6, 'sleep').hours[0].label, 'Planner');
  assert.deepEqual(setLabel(c, 8, 9, '').hours, []); // nothing left → dropped
}

// erasing an hour in a Quarter painted for the day: that hour goes back to the template, its neighbours keep the paint
{
  const tpl: Template = ['sleep', 'sleep', 'relax', 'relax', 'relax', 'relax', 'relax', 'relax'];
  const q = setQuarter(emptyDay('x'), 6, 'work');
  const e = clearRange(q, 7);
  assert.equal(quarterAt(e, 6), undefined);
  assert.deepEqual([6, 7, 8].map((h) => hourCategory(e, tpl, h)), ['work', 'relax', 'work']);
  // erasing a Quarter: its painted hours go too
  const p = setQuarter(setHour(emptyDay('x'), 7, 'work'), 6, undefined);
  assert.deepEqual([6, 7, 8].map((h) => hourCategory(p, tpl, h)), ['relax', 'relax', 'relax']);
}

// parsing drops bad records and old label/status fields, round-trips good ones
assert.deepEqual(parseDay(JSON.parse(JSON.stringify(d)), d.date), d);
const messy = parseDay({
  hours: [
    { hour: 3, category: 'sleep', label: 'z', status: 'done' },
    { hour: 3, category: 'work' },
    { hour: 24, category: 'work' },
    { hour: 5, category: 'gaming' },
    null,
  ],
  quarters: [{ start_hour: 4, category: 'work' }, { start_hour: 6, direction: 'Gym' }, { start_hour: 9, category: 'gym' }, { start_hour: 12, category: null }, { start_hour: 15, category: 'work' }],
  checkpoints: [{ start_hour: 6, energy: 9, note: 'old' }, { start_hour: 9, deliverable: 'Gym', done: 'yes' }, { start_hour: 12, deliverable: 3, done: true }],
}, '2026-12-04');
assert.deepEqual(messy.hours, [{ hour: 3, category: 'sleep', label: 'z' }]);
assert.deepEqual(messy.quarters, [{ start_hour: 12, category: null }, { start_hour: 15, category: 'work' }]);
assert.deepEqual(messy.checkpoints, [{ start_hour: 9, deliverable: 'Gym', done: false }, { start_hour: 12, deliverable: '', done: true }]);
assert.deepEqual(parseDay('garbage', 'x'), emptyDay('x'));


// a night past midnight: tomorrow's hours are 24–47 while joined, and go back on split
{
  const fri = setRange(emptyDay('2026-12-04'), 22, 23, 'sleep');
  const sat = setQuarter(setLabel(emptyDay('2026-12-05'), 1, 1, 'dream'), 3, 'relax');
  let j = joinDays(fri, sat);
  assert.equal(j.date, '2026-12-04');
  assert.equal(hourAt(j, 25)?.label, 'dream');
  assert.equal(hourCategory(j, tpl, 28), 'relax');
  assert.equal(hourCategory(j, tpl, 24), 'sleep', "tomorrow 00 uses the template's 00 Quarter");
  j = setRange(j, 23, 26, 'sleep'); // drag across midnight
  const [f, s2] = splitDays(j, '2026-12-05');
  assert.deepEqual(f.hours.map((h) => h.hour), [22, 23]);
  assert.deepEqual(s2.hours.map((h) => [h.hour, h.category, h.label]), [[0, 'sleep', ''], [1, 'sleep', 'dream'], [2, 'sleep', '']]);
  assert.deepEqual(s2.quarters, [{ start_hour: 3, category: 'relax' }]);
  assert.equal(s2.date, '2026-12-05');
  assert.deepEqual(splitDays(joinDays(fri, sat), '2026-12-05'), [fri, sat], 'round trip');
  assert.equal(parseDay({ hours: [{ hour: 25, category: 'work' }] }, 'x').hours.length, 0, 'files only hold 0–23');
}

// templates: per weekday, a day can pick another; painted colours stay when it switches
{
  const old = parseTemplates(undefined, ['sleep', null, 'work']);
  assert.deepEqual(old.map((t) => [t.id, t.name, t.quarters[2]]), [['default', 'Default', 'work']], 'old single template migrates');
  const ts = parseTemplates([{ id: 'w', name: 'Workday', quarters: [] }, { id: 'e', name: 'Weekend', quarters: ['relax'] }, { id: 'w' }, {}], null);
  assert.equal(ts.length, 2, 'duplicate and id-less templates dropped');
  const wd = parseWeekdays(['e', 'w', 'w', 'w', 'w', 'w', 'gone'], ts);
  assert.equal(wd[6], 'w', 'unknown id → first template');
  assert.equal(weekdayOf('2026-12-05'), 6, 'Saturday');
  assert.equal(templateOf(ts, wd, '2026-12-06').id, 'e', 'Sunday → its weekday template');
  assert.equal(templateOf(ts, wd, '2026-12-06', 'w').id, 'w', 'own choice wins');
  assert.equal(templateOf(ts, wd, '2026-12-06', 'deleted').id, 'e', 'deleted choice → weekday');
  const painted = setHour(emptyDay('2026-12-06'), 1, 'work');
  const sw = setDayTemplate(painted, 'w');
  assert.equal(hourAt(sw, 1)?.category, 'work', 'painted hour stays');
  assert.equal(setDayTemplate(sw, undefined).template, undefined, 'back to weekday');
  assert.equal(parseDay(JSON.parse(serializeDay(sw)), sw.date).template, 'w', 'saved in the day file');
  const j = joinDays({ ...emptyDay('a'), template: 'w' }, { ...emptyDay('b'), template: 'e' });
  assert.deepEqual(splitDays(j, 'b').map((d) => d.template), ['w', 'e'], 'both days keep their choice through join/split');
  const t16 = [...EMPTY_TEMPLATE, 'relax', ...EMPTY_TEMPLATE.slice(1)] as typeof EMPTY_TEMPLATE;
  assert.equal(quarterCategory(emptyDay('a'), t16, 24), 'relax', 'hours 24+ use the next day template');
}

// day note: trimmed, empty = none, saved, kept through join/split
{
  const d = setNote(emptyDay('a'), '  note app  ');
  assert.equal(d.note, 'note app');
  assert.equal(setNote(d, ' ').note, undefined);
  assert.equal(parseDay(JSON.parse(serializeDay(d)), 'a').note, 'note app');
  const j = joinDays(d, { ...emptyDay('b'), note: 'nearo day' });
  assert.equal(j.nextNote, 'nearo day');
  assert.deepEqual(splitDays(j, 'b').map((x) => x.note), ['note app', 'nearo day']);
}

// hour ticks: kept alone, colour/activity untouched, saved only when ticked, separate from the Quarter tick
{
  const d = setHourDone(setLabel(emptyDay('a'), 9, 9, 'meds'), 9, true);
  assert.equal(hourAt(d, 9)?.done, true);
  assert.equal(hourAt(d, 9)?.label, 'meds');
  const only = setHourDone(emptyDay('a'), 10, true);
  assert.equal(only.hours.length, 1, 'a tick alone keeps the hour');
  assert.equal(setHourDone(only, 10, false).hours.length, 0, 'untick removes the empty record');
  assert.equal(parseDay(JSON.parse(serializeDay(d)), 'a').hours[0].done, true, 'saved');
  assert.ok(!serializeDay(setLabel(emptyDay('a'), 9, 9, 'x')).includes('done'), 'not written when not ticked');
  assert.equal(parseDay({ hours: [{ hour: 9, category: null, label: 'old' }] }, 'a').hours[0].done, undefined, 'old files load as not done');
  assert.equal(checkpointAt(d, 9), undefined, 'Quarter not ticked');
}

// moving plans between slots
{
  let d = setLabel(setRange(emptyDay('a'), 9, 9, 'work'), 9, 9, 'meds');
  d = setHourDone(d, 9, true);
  d = setLabel(d, 12, 12, 'walk');
  const sw = swapSlots(d, 'hour', 9, 12);
  assert.deepEqual([hourAt(sw, 12)?.label, hourAt(sw, 12)?.category, hourAt(sw, 12)?.done], ['meds', 'work', true], 'colour, text, tick move');
  assert.equal(hourAt(sw, 9)?.label, 'walk');
  assert.equal(hourAt(swapSlots(d, 'hour', 9, 15), 9), undefined, 'swap with an empty slot empties the source');
  // insert and shift: 9 → 11 in [9,10,11,12]
  const m = moveSlot(setLabel(setLabel(setLabel(emptyDay('a'), 9, 9, 'A'), 10, 10, 'B'), 11, 11, 'C'), 'hour', [9, 10, 11, 12], 0, 2);
  assert.deepEqual([9, 10, 11].map((h) => hourAt(m, h)?.label), ['B', 'C', 'A']);
  const up = moveSlot(setLabel(setLabel(emptyDay('a'), 9, 9, 'A'), 11, 11, 'C'), 'hour', [9, 10, 11], 2, 0);
  assert.deepEqual([9, 10, 11].map((h) => hourAt(up, h)?.label), ['C', 'A', undefined], 'upwards shifts down');
  // Quarters: colour choice + checkpoint move; hours inside stay
  let q = setCheckpoint(setQuarter(emptyDay('a'), 6, 'relax'), 6, { deliverable: 'oat', done: true });
  q = setRange(q, 7, 7, 'sleep');
  const qs = swapSlots(q, 'quarter', 6, 12);
  assert.equal(quarterAt(qs, 12)?.category, 'relax');
  assert.equal(checkpointAt(qs, 12)?.deliverable, 'oat');
  assert.equal(quarterAt(qs, 6), undefined, 'back to the template');
  assert.equal(hourAt(qs, 7)?.category, 'sleep', 'hours inside a Quarter stay');
  // across midnight on a joined day (24 = next day's 00)
  const j = swapSlots(joinDays(setLabel(emptyDay('a'), 21, 21, 'late'), emptyDay('b')), 'hour', 21, 24);
  assert.equal(splitDays(j, 'b')[1].hours[0]?.label, 'late');
}

console.log('planner model ok');

{ // with the template, the colour a slot shows travels with it (and the one it meets comes back)
  const T: Template = ['sleep', 'sleep', 'work', 'work', 'relax', 'relax', 'sleep', 'sleep'];
  const d = setLabel(emptyDay('a'), 6, 6, 'run');
  const sw = swapSlots(d, 'hour', 6, 12, T);
  assert.equal(hourAt(sw, 12)?.label, 'run'); assert.equal(hourCategory(sw, T, 12), 'work', 'template colour moved');
  assert.equal(hourCategory(sw, T, 6), 'relax', 'other colour came back');
  const q = swapSlots(emptyDay('a'), 'quarter', 6, 12, T);
  assert.equal(quarterCategory(q, T, 6), 'relax'); assert.equal(quarterCategory(q, T, 12), 'work');
  const m = moveSlot(emptyDay('a'), 'quarter', [0, 3, 6, 9], 0, 3, T);
  assert.deepEqual([0, 3, 6, 9].map((s) => quarterCategory(m, T, s)), ['sleep', 'work', 'work', 'sleep']);
}

// brush stroke: every hour passed stays changed, even if they are not next to each other
{
  const painted = setRange(emptyDay('2026-12-05'), 8, 12, 'work');
  const erased = brushHours(painted, [8, 10, 9], 'clear');
  assert.deepEqual([8, 9, 10, 11].map((h) => hourAt(erased, h)?.category ?? null), [null, null, null, 'work'], 'erased hours stay erased');
  const dots = brushHours(emptyDay('2026-12-05'), [3, 7], 'relax');
  assert.deepEqual([3, 5, 7].map((h) => hourAt(dots, h)?.category ?? null), ['relax', null, 'relax'], 'scattered hours in one stroke');
}

// template folders (week plans)
{
  const ts = parseTemplates([{ id: 'a', name: 'A', quarters: [], folder: ' Good ' }, { id: 'b', name: 'B', quarters: [] }, { id: 'c', name: 'C', quarters: [], folder: 'Good' }], null);
  assert.equal(ts[0].folder, 'Good');
  assert.equal(ts[1].folder, undefined);
  assert.deepEqual(foldersOf(ts), ['Good']);
}

// week plans
{
  const ts = parseTemplates([{ id: 'a', name: 'A', quarters: [] }, { id: 'b', name: 'B', quarters: [] }], null);
  const m = normalizeWeeks(ts, undefined, ['a', 'b', 'a', 'a', 'a', 'a', 'b']);
  assert.deepEqual(Object.keys(m.weeks), ['My week'], 'no plans yet → My week');
  assert.ok(m.ts.every((t) => t.folder === 'My week'));
  assert.equal(m.weeks['My week'][1], 'b', 'old weekdays kept');
  const two = normalizeWeeks([{ ...ts[0], folder: 'Work' }, { ...ts[1], folder: 'Gone' }], { Work: ['b', 'a'], Holiday: [] }, null);
  assert.equal(two.ts[1].folder, undefined, 'folder with no plan → Shared');
  assert.deepEqual(Object.keys(two.weeks), ['Work', 'Holiday']);
  assert.deepEqual(two.weeks.Work.slice(0, 2), ['b', 'a'], 'Shared templates usable by any plan');
  assert.equal(two.weeks.Holiday[0], 'b', 'empty plan → its first usable template');
}

// linked checks: a Quarter's tick and its three hours' ticks follow each other
{
  let d = emptyDay('a');
  d = setCheckpoint(d, 3, { deliverable: '', done: true });
  assert.deepEqual([3, 4, 5].map((h) => hourAt(d, h)?.done), [true, true, true]);
  d = setHourDone(d, 4, false);
  assert.equal(checkpointAt(d, 3), undefined, 'one hour unticked unticks the Quarter');
  d = setHourDone(d, 4, true);
  assert.equal(checkpointAt(d, 3)?.done, true, 'all three ticked ticks the Quarter');
  d = setCheckpoint(d, 3, { deliverable: 'x', done: false });
  assert.deepEqual([3, 4, 5].map((h) => hourAt(d, h)?.done ?? false), [false, false, false]);
  assert.equal(checkpointAt(d, 3)?.deliverable, 'x');
}
