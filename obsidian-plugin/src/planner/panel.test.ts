// Daywheel activity panel (src/planner/panel.ts): rows are built once and updated in place. Run with `npm test`.

import assert from 'node:assert/strict';
import { FakeEl, flushTimers, installFakeDom } from './fakedom';
import { ActivityPanel, PanelHost, quarterLabel } from './panel';
import { ClockMode } from './clock';
import { Action } from './gesture';
import { Day, EMPTY_TEMPLATE, checkpointAt, emptyDay, hourAt, joinDays, setCheckpoint, setLabel, setQuarter, setRange, splitDays } from './model';
import { checkpointText } from './export';

const { doc, box } = installFakeDom();

type TestHost = { -readonly [K in keyof PanelHost]: PanelHost[K] } & { applied: number; times: boolean; words: string };

/** A view stand-in: holds the day, and `apply` shows the edit at once (like the real view's draw). */
function setup(date = '2026-12-07', clock: ClockMode = 'pm') {
  doc.activeElement?.blur(); // the last test's row lets go
  flushTimers();
  const host: TestHost = {
    date, clock, day: emptyDay(date) as Day, sel: null as Action, applied: 0, times: false, words: '',
    timeLabels: () => host.times,
    rules: () => '',
    phrase: () => host.words,
    template: () => [...EMPTY_TEMPLATE, ...EMPTY_TEMPLATE],
    today: () => ({ date: '2000-01-01', hour: 0 }),
    apply(d: Day) { host.day = d; host.applied++; list.render(); },
  };
  const list: ActivityPanel = new ActivityPanel(box, host);
  list.render();
  assert.equal(list.builds, 1, 'built');
  return { host, list };
}
const input = (key: string) => box.querySelector(`input[data-key="${key}"]`) as unknown as FakeEl;
const rowOf = (key: string) => input(key).closest('.pl-list-row')!;
const fieldOf = (key: string) => input(key).parentElement!;

// editing one row's text: no row is replaced, only that row's text changes
{
  const { host, list } = setup();
  const before = list.rowEls.slice();
  const builds = list.builds;
  assert.equal(before.length, 16, 'pm: twelve hour rows + four Quarter rows');
  const i14 = input('h14');
  i14.focus();
  i14.value = 'Write report';
  i14.change(); // saved (Enter / leaving the row)
  assert.equal(hourAt(host.day, 14)?.label, 'Write report');
  assert.equal(list.builds, builds, 'not rebuilt');
  assert.deepEqual(list.rowEls, before, 'every row is the same element');
  assert.equal(input('h14'), i14, 'the edited row keeps its input');
  assert.equal(input('h14').value, 'Write report');
  console.log('ok - list: editing a row keeps every row');
}

// the row being typed in stays the same box, keeps its focus and its unsaved text, while other rows change
// marking another piece: the row being typed in lets go, so keys cannot land in an old row
{
  const { list } = setup();
  const typing = input('h13');
  typing.focus();
  assert.equal(doc.activeElement, typing);
  list.releaseTyping();
  assert.notEqual(doc.activeElement, typing, 'the typed row let go');
  list.releaseTyping(); // nothing focused: harmless
}

{
  const { host, list } = setup();
  const before = list.rowEls.slice();
  const typing = input('h13');
  typing.focus();
  typing.value = 'half typed';
  host.apply(setRange(host.day, 15, 16, 'work')); // something else changes (e.g. a colour stroke, undo, the minute tick)
  host.apply(setLabel(host.day, 17, 17, 'Gym'));
  assert.deepEqual(list.rowEls, before, 'no row replaced');
  assert.equal(input('h13'), typing, 'same input element');
  assert.equal(doc.activeElement, typing, 'still focused');
  assert.equal(typing.value, 'half typed', 'unsaved text untouched');
  assert.equal(input('h17').value, 'Gym', 'the other row shows its new text');
  assert.notEqual(fieldOf('h15').style.getPropertyValue('--pl-c'), fieldOf('h13').style.getPropertyValue('--pl-c'), 'painted row recoloured');
  assert.ok(!fieldOf('h15').hasClass('is-empty') && fieldOf('h13').hasClass('is-empty'));
  typing.blur();
  flushTimers(); // the catch-up render after leaving the row
  assert.deepEqual(list.rowEls, before, 'leaving the row does not rebuild either');
  console.log('ok - list: the row being typed in stays the same box');
}

// the done tick updates in place
{
  const { host, list } = setup();
  const before = list.rowEls.slice();
  const tick = fieldOf('h20').querySelector('input')!; // the text input comes first
  const cb = fieldOf('h20').querySelectorAll('input').find((x) => x.type === 'checkbox')!;
  assert.notEqual(tick, cb);
  cb.click();
  assert.equal(hourAt(host.day, 20)?.done, true);
  assert.ok(fieldOf('h20').hasClass('is-done'));
  assert.deepEqual(list.rowEls, before);
  console.log('ok - list: done tick updates in place');
}

// Quarters list: a deliverable edit updates in place; mixed hour colours show bands
{
  const { host, list } = setup();
  list.quarters = true;
  list.render();
  const before = list.rowEls.slice();
  assert.equal(before.length, 4, 'pm: four Quarter rows');
  host.apply(setCheckpoint(host.day, 15, { deliverable: 'Draft done', done: false }));
  assert.equal(checkpointAt(host.day, 15)?.deliverable, 'Draft done');
  assert.equal(input('q15').value, 'Draft done');
  host.apply(setRange(host.day, 15, 15, 'work')); // one of its three hours painted
  assert.match(String(fieldOf('q15').style.backgroundImage), /linear-gradient/, 'bands');
  assert.equal(fieldOf('q15').querySelectorAll('.pl-list-hole').length, 2, 'two empty hours outlined');
  host.apply(setRange(host.day, 15, 17, 'work')); // all three: one colour again
  assert.equal(fieldOf('q15').style.backgroundImage, '');
  assert.equal(fieldOf('q15').querySelectorAll('.pl-list-hole').length, 0);
  assert.deepEqual(list.rowEls, before);
  console.log('ok - list: Quarter rows update in place');
}

// switching layout or day rebuilds; the now line moves without a rebuild
{
  const { host, list } = setup();
  const first = list.rowEls.slice();
  list.quarters = true;
  list.render();
  assert.notDeepEqual(list.rowEls, first, 'hours → Quarters rebuilds');
  list.quarters = false;
  list.filter = 12;
  list.render();
  assert.equal(list.rowEls.length, 4, 'one Quarter: three hours + its deliverable');
  const narrowed = list.rowEls.slice();
  host.date = '2026-12-08';
  host.day = emptyDay('2026-12-08');
  list.render();
  assert.equal(list.filter, null, 'another day shows every row');
  assert.equal(list.rowEls.length, 16);
  assert.ok(!list.rowEls.some((r) => narrowed.includes(r)), 'another day rebuilds');
  const rows = list.rowEls.slice(), builds = list.builds;
  let hour = 13.5;
  host.today = () => ({ date: '2026-12-08', hour });
  list.render();
  assert.ok(rowOf('h13').hasClass('has-now'));
  hour = 16.25;
  list.render();
  assert.ok(!rowOf('h13').hasClass('has-now') && rowOf('h16').hasClass('has-now'), 'now line moved');
  assert.equal(box.querySelectorAll('.pl-list-now').length, 1);
  assert.equal(list.builds, builds);
  assert.deepEqual(list.rowEls, rows);
  console.log('ok - list: rebuilt only for another day or layout');
}

// a rebuild waits while a row is being typed in, then happens once it is left
{
  const { host, list } = setup();
  const first = list.rowEls.slice();
  const typing = input('h13');
  typing.focus();
  list.quarters = true;
  list.render();
  assert.deepEqual(list.rowEls, first, 'not rebuilt under the finger');
  assert.equal(input('h13'), typing);
  typing.blur();
  flushTimers();
  assert.equal(list.rowEls.length, 4, 'rebuilt once left');
  void host;
  console.log('ok - list: rebuild waits for typing to end');
}

const keyOfRow = (r: FakeEl) => (r.querySelector('input.pl-list-text') as FakeEl).getAttribute('data-key');

// hours view: each Quarter once, as a group of its three hours followed by its own row; no Q divider lines
for (const clock of ['pm', 'sun', '24h'] as ClockMode[]) {
  const { list } = setup('2026-12-07', clock);
  const keys = list.rowEls.map((r) => keyOfRow(r as unknown as FakeEl));
  const qs = keys.filter((k) => k!.startsWith('q'));
  assert.equal(qs.length, new Set(qs).size, `${clock}: no Quarter twice`);
  assert.equal(qs.length, keys.length / 4, `${clock}: one Quarter row per three hours`);
  for (let i = 0; i < keys.length; i += 4) {
    const s = Number(keys[i + 3]!.slice(1));
    assert.deepEqual(keys.slice(i, i + 4), [`h${s}`, `h${s + 1}`, `h${s + 2}`, `q${s}`], `${clock}: Quarter ${s} sits below its hours`);
  }
  assert.equal(box.querySelectorAll('.pl-list-qdiv').length, 0, 'no divider lines');
  assert.equal(box.querySelectorAll('.pl-list-group').length, qs.length, 'one group per Quarter');
  assert.equal(box.querySelectorAll('.pl-list-nest .pl-list-qrow').length, 0, 'the Quarter row is not indented with its hours');
}
{
  const { list } = setup();
  list.filter = 15;
  list.render();
  assert.deepEqual(list.rowEls.map((r) => keyOfRow(r as unknown as FakeEl)), ['h15', 'h16', 'h17', 'q15'], 'a Quarter dot: its hours, then its row, once');
  assert.equal(list.rowEls[3].querySelector('.pl-list-qlabel')!.textContent, '🔆 Q2:');
  console.log('ok - panel: each Quarter once, below its three hours');
}
assert.equal(quarterLabel('24h', 0), '🌙 Q1:');

// dragging an hour after a Quarter dot moves that hour (it used to move the one above it)
{
  const { host, list } = setup();
  host.apply(setLabel(host.day, 15, 15, 'A'));
  host.apply(setLabel(host.day, 16, 16, 'B'));
  host.apply(setLabel(host.day, 17, 17, 'C'));
  list.filter = 15;
  list.render();
  const rows = list.rowEls as unknown as FakeEl[];
  rows.forEach((r, i) => { (r as unknown as { getBoundingClientRect: () => object }).getBoundingClientRect = () => ({ top: 100 + i * 30, bottom: 130 + i * 30, height: 30, left: 0, right: 0, width: 0 }); });
  (box as unknown as { getBoundingClientRect: () => object }).getBoundingClientRect = () => ({ top: 0, bottom: 1000, height: 1000, left: 0, right: 0, width: 0 });
  const ev = (t: FakeEl, y: number) => ({ target: t, clientX: 10, clientY: y, button: 0, preventDefault() {} }) as unknown as PointerEvent;
  const h15 = rows[0].querySelector('.pl-list-time')!;
  list.down(ev(h15, 115));
  flushTimers(); // long press: lifted
  assert.ok(list.dragging);
  list.move(ev(h15, 180)); // below the middle of h17's row
  list.up(true);
  assert.deepEqual([15, 16, 17].map((h) => hourAt(host.day, h)?.label), ['B', 'C', 'A'], 'the pressed hour moved to the drop place');
  const q = rows[3];
  list.down(ev(q.querySelector('.pl-list-qlabel')!, 205));
  flushTimers();
  assert.ok(!list.dragging, 'a Quarter row under its hours does not lift');
  console.log('ok - panel: drag in a Quarter moves the right hour');
}

// Next Day: the last field of the panel writes tomorrow's Today field (saved to tomorrow's file), and tomorrow shows it as Today
{
  const { host } = setup('2026-12-07');
  const q = (sel: string) => box.querySelector(sel) as unknown as FakeEl;
  const els = box.querySelectorAll('input');
  const next = q('input.pl-list-nextnote');
  assert.equal(els[els.length - 1] as unknown as FakeEl, next, 'Next Day is the last field');
  assert.equal(next.placeholder, 'Next Day');
  next.focus();
  assert.equal(next.placeholder, 'Tomorrow I am committed to deliver…', 'hint while typing');
  next.value = '  Ship the report ';
  next.change();
  next.blur();
  assert.equal(next.placeholder, 'Next Day');
  assert.equal(host.day.nextNote, 'Ship the report');
  assert.equal(host.day.note, undefined, "today's own Today field is untouched");
  const [today, tomorrow] = splitDays(host.day, '2026-12-08');
  assert.equal(today.note, undefined);
  assert.equal(tomorrow.date, '2026-12-08');
  assert.equal(tomorrow.note, 'Ship the report', "saved as tomorrow's Today field");
  assert.ok(checkpointText(host.day, [], tomorrow.note).includes('Next day: Ship the report'), 'Copy still reads it');
  // tomorrow: its Today field shows it
  const t = setup('2026-12-08');
  t.host.day = joinDays(tomorrow, emptyDay('2026-12-09'));
  t.list.render();
  assert.equal(q('input.pl-list-note:not(.pl-list-nextnote)').value, 'Ship the report');
  assert.equal(q('input.pl-list-nextnote').value, '');
  console.log('ok - panel: Next Day writes and shows as tomorrow\'s Today');
}

// checkpoint rail: each Quarter group has a rail (its hours' line, in the Quarter's colour) and a stop on its row
{
  const { host, list } = setup();
  host.apply(setQuarter(host.day, 12, 'work'));
  const groups = box.querySelectorAll('.pl-list-group');
  assert.equal(groups.length, 4, 'pm: four Quarter groups');
  for (const g of groups) {
    const nests = g.querySelectorAll('.pl-list-nest');
    assert.equal(nests.length, 1, 'one rail per group');
    assert.equal(nests[0].querySelectorAll('.pl-list-row').length, 3, 'the rail runs beside three hours');
    const stops = g.querySelectorAll('.pl-list-stop');
    assert.equal(stops.length, 1, 'one stop per group');
    assert.ok(stops[0].parentElement!.hasClass('pl-list-qrow') && stops[0].parentElement!.children[0] === stops[0], 'the stop leads its Quarter row');
  }
  const g12 = rowOf('q12').parentElement!;
  assert.ok(g12.style.getPropertyValue('--pl-qc') !== '' && !g12.hasClass('is-empty'), 'painted Quarter: rail and stop take its colour');
  assert.ok(rowOf('q15').parentElement!.hasClass('is-empty'), 'empty Quarter: hollow rail and stop');
  list.quarters = true; list.render();
  assert.equal(box.querySelectorAll('.pl-list-stop').length, 0, 'Quarters-only list: no rail, no stops');
  console.log('ok - list: rail and stop per Quarter group');
}

// Time labels: off = rail with stops only; on = "12–13" on hours and "by 15:00" on Quarters, no rebuild
{
  const { host, list } = setup();
  const builds = list.builds;
  const end = rowOf('h12').querySelector('.pl-list-end')!;
  const due = rowOf('q12').querySelector('.pl-list-due')!;
  assert.equal(end.textContent, '–13');
  assert.equal(due.textContent, 'by 15:00');
  assert.equal(rowOf('q21').querySelector('.pl-list-due')!.textContent, 'by 00:00', 'past midnight wraps');
  assert.ok(!box.hasClass('has-times'), 'off by default');
  host.times = true; list.render();
  assert.ok(box.hasClass('has-times'), 'on: labels shown');
  host.times = false; list.render();
  assert.ok(!box.hasClass('has-times'), 'off again');
  assert.equal(list.builds, builds, 'switching labels does not rebuild the rows');
  console.log('ok - list: Time labels toggle');
}

// the deliverable hints carry the commitment phrase from Settings; the hour rows keep their own words
{
  const { host, list } = setup();
  const hint = (key: string) => { const i = input(key); i.focus(); const h = i.placeholder; i.blur(); flushTimers(); return h; };
  assert.equal(hint('today'), 'By the end of today I am committed to deliver…');
  assert.equal(hint('nextday'), 'Tomorrow I am committed to deliver…');
  assert.equal(hint('q12'), 'By 15:00 I am committed to deliver…');
  assert.equal(hint('h13'), 'In this time block I will…');
  host.words = '  I promise  ';
  list.render();
  assert.equal(hint('today'), 'By the end of today I promise…');
  assert.equal(hint('nextday'), 'Tomorrow I promise…');
  assert.equal(hint('q12'), 'By 15:00 I promise…');
  console.log('ok - list: the hints use the commitment phrase');
}
