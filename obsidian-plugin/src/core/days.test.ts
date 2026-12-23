// Counting days (src/core/days.ts): text in, text out, whatever the time zone. Run with `npm test`.
import assert from 'node:assert/strict';
import { WEEKDAYS, addDays, dayOf, daysBetween, isDay, mondayOf, monthShort, weekday } from './days';

for (const ok of ['2027-08-09', '2024-02-29', '0100-01-01', '9999-12-31']) assert.ok(isDay(ok), ok);
for (const bad of ['2027-02-29', '2027-13-01', '2027-00-10', '2027-01-00', '2027-8-9', '2027-08-09T10:00', '0002-08-09', '2027', '', 'x', null, undefined, 20270809, {}]) assert.ok(!isDay(bad), String(bad));

assert.equal(addDays('2026-12-31', 1), '2027-01-01');
assert.equal(addDays('2026-03-01', -1), '2026-02-28');
assert.equal(addDays('2024-02-28', 1), '2024-02-29');
assert.equal(addDays('9999-12-31', 5), '9999-12-31', 'the last day that can be counted');
assert.throws(() => addDays('2026-02-30', 1), RangeError);
assert.throws(() => addDays('garbage', 1), RangeError);
assert.equal(daysBetween('2027-08-09', '2027-08-09'), 0);
assert.equal(daysBetween('2027-12-30', '2028-01-02'), 3);
assert.equal(daysBetween('2027-01-02', '2027-01-01'), -1);
assert.equal(WEEKDAYS[weekday('2027-08-09')], 'Mon');
assert.equal(WEEKDAYS[weekday('2027-08-15')], 'Sun');
assert.ok(Number.isNaN(weekday('garbage')));
assert.equal(mondayOf('2027-08-15'), '2027-08-09');
assert.equal(mondayOf('2027-08-09'), '2027-08-09');
assert.equal([1, 9, 12].map(monthShort).join(' '), 'Jan Sep Dec');

// The same in every time zone, on the days the clocks change and around midnight; only dayOf reads the clock.
{
  const zone = process.env.TZ;
  try {
    for (const tz of ['UTC', 'Asia/Kuala_Lumpur', 'America/New_York', 'Europe/London', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Sao_Paulo']) {
      process.env.TZ = tz;
      let day = '2026-01-01';
      for (let i = 0; i < 730; i++) {
        const next = addDays(day, 1);
        assert.ok(next > day && daysBetween(day, next) === 1 && addDays(next, -1) === day, `${tz} ${day}`);
        assert.equal(weekday(next), (weekday(day) + 1) % 7, `${tz} ${day}`);
        const [y, m, d] = day.split('-').map(Number);
        for (const [h, min] of [[0, 0], [2, 30], [23, 59]]) assert.equal(dayOf(new Date(y, m - 1, d, h, min)), day, `${tz} ${day} ${h}:${min}`);
        day = next;
      }
      assert.equal(day, '2028-01-01');
    }
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
}
