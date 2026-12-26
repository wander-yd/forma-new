// Events out of a calendar's iCal text (docs/design/google-calendar.md, C3): repeats, exceptions, time zones, whole-day
// events, and files that are broken or made to do harm. All calendars here are made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { type CalendarData, readCalendar, readInPieces } from './ical';
import { type CalendarEvent, eventsOn } from './events';

/** In milliseconds. All of it takes a fraction of this; what the limits keep out would take minutes or never end. */
const SLOW = 8_000;
const SG = 'Asia/Singapore', CHICAGO = 'America/Chicago', LONDON = 'Europe/London', NY = 'America/New_York';

/** A calendar file as Google writes one. */
const file = (...parts: string[]): string =>
  ['BEGIN:VCALENDAR', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', 'VERSION:2.0', 'X-WR-CALNAME:Made up', ...parts, 'END:VCALENDAR', ''].join('\r\n');
const event = (...lines: string[]): string => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
let made = 0;
/** One event with a uid of its own. */
const one = (...lines: string[]): string => event(`UID:made-${++made}@example.com`, 'SUMMARY:Event', ...lines);
const read = (...parts: string[]): CalendarData => {
  const data = readCalendar(file(...parts));
  assert.ok(data, 'a calendar was read');
  return data;
};
const hm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** "03-01 09:00-10:00 Title", "03-01..03-03 Title": an event as it is seen. */
const said = (e: CalendarEvent): string => {
  const day = (d: string): string => d.slice(5);
  const name = e.title === 'Event' || !e.title ? '' : ` ${e.title}`;
  if (!e.time) return `${day(e.first)}${e.last === e.first ? '' : `..${day(e.last)}`}${name}`;
  return `${day(e.first)} ${hm(e.time.from)}-${e.last === e.first ? '' : `${day(e.last)} `}${hm(e.time.to)}${name}`;
};
const seen = (data: CalendarData, from: string, to: string, zone = SG): string[] => eventsOn(data, from, to, zone).map(said);
const same = (data: CalendarData, from: string, to: string, want: string[], why: string, zone = SG): void => assert.deepEqual(seen(data, from, to, zone), want, why);

// ---------------------------------------------------------------- what is read

{
  const data = read(event(
    'UID:abc@google.com', 'DTSTAMP:20270101T000000Z', 'DTSTART:20270811T060000Z', 'DTEND:20270811T070000Z',
    'ORGANIZER;CN=Mei Made Up:mailto:mei@example.com', 'ATTENDEE;PARTSTAT=ACCEPTED;CN=Ben Made Up;X-NUM-GUESTS=0:mailto:ben@example.com',
    'SUMMARY:Dr Tan\\, check-up', 'LOCATION:12 Made Up Road\\; level 3', 'DESCRIPTION:Bring the letter.\\nCome early and wait at the coun', ' ter.', 'STATUS:CONFIRMED',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:This is an event reminder', 'TRIGGER:-P0DT0H30M0S', 'END:VALARM',
  ));
  assert.equal(data.name, 'Made up');
  assert.equal(data.unread, 0);
  const [e] = eventsOn(data, '2027-08-11', '2027-08-11', SG);
  assert.deepEqual([e.uid, e.title, e.place, e.notes], ['abc@google.com', 'Dr Tan, check-up', '12 Made Up Road; level 3', 'Bring the letter.\nCome early and wait at the counter.'], 'words, unfolded; not the words of its reminder');
  assert.deepEqual([e.first, e.last, e.time], ['2027-08-11', '2027-08-11', { from: 14 * 60, to: 15 * 60, start: Date.parse('2027-08-11T06:00:00Z'), end: Date.parse('2027-08-11T07:00:00Z') }]);
  assert.ok(!/mei|ben|example\.com/i.test(JSON.stringify(data)), 'the people are not kept (design section 5)');
  assert.deepEqual(JSON.parse(JSON.stringify(data)), data, 'plain data: it can be kept on the device as it is');
}
{
  const bare = read(event('UID:x', 'DTSTART:20270811T060000Z'), event('DTSTART;VALUE=DATE:20270811'), event('DTSTART;VALUE=DATE:20270811'));
  assert.deepEqual(eventsOn(bare, '2027-08-11', '2027-08-11', SG).map((e) => [e.title, e.place, e.notes, said(e)]), [['', '', '', '08-11'], ['', '', '', '08-11 14:00-14:00']], 'no name, no end, no uid: still there; two that say the same are one');
  const [a, b] = ['Dentist', 'Call'].map((name) => eventsOn(read(event(`SUMMARY:${name}`, 'DTSTART:20270811T060000Z')), '2027-08-11', '2027-08-11', SG)[0].key);
  assert.notEqual(a, b, 'two events without a uid, in two calendars, are not the same one');
  assert.equal(readCalendar(file().replace('Made up', 'Family\\, home'))?.name, 'Family, home');
}

// ---------------------------------------------------------------- what is no calendar

assert.equal(readCalendar('<!DOCTYPE html><html><body>Sign in</body></html>'), null, 'a sign-in page is no calendar');
assert.equal(readCalendar(''), null);
assert.equal(readCalendar(file(one('DTSTART:20270811T060000Z')).slice(0, -30)), null, 'half a file is no calendar: it would hide the other half');
assert.deepEqual(readCalendar(file()), { name: 'Made up', entries: [], zones: {}, unread: 0 }, 'an empty calendar is one');
assert.equal(readCalendar(`\uFEFF${file(one('DTSTART:20270811T060000Z')).replace(/\r\n/g, '\n')}`)?.entries.length, 1, 'a mark at the start and plain line ends');
{
  const data = read(
    one('DTSTART:notadate'), one('LOCATION:No start'), one('DTSTART:20270230T090000Z'), one('DTSTART:20270811T010000Z', 'RRULE:FREQ=SOMETIMES'),
    one('DTSTART:20270811T020000Z', 'a line that is nothing'), one('DTSTART:20270811T030000Z'),
  );
  same(data, '2027-08-11', '2027-08-11', ['08-11 10:00-10:00', '08-11 11:00-11:00'], 'one bad event does not take the others with it');
  assert.equal(data.unread, 4, 'and how many could not be read is said');
  const open = read('BEGIN:VEVENT\r\nUID:open\r\nDTSTART:20270811T010000Z\r\nBEGIN:VALARM', one('DTSTART:20270811T020000Z', 'BEGIN:VALARM'), 'END:VTODO', one('DTSTART:20270811T030000Z'));
  same(open, '2027-08-11', '2027-08-11', ['08-11 10:00-10:00', '08-11 11:00-11:00'], 'nor one that has no end');
  assert.equal(open.unread, 1);
}

// ---------------------------------------------------------------- whole days

{
  const data = read(
    one('DTSTART;VALUE=DATE:20270811', 'DTEND;VALUE=DATE:20270812'),
    one('DTSTART;VALUE=DATE:20270819', 'DTEND;VALUE=DATE:20270822'),
    one('DTSTART;VALUE=DATE:20270825'), one('DTSTART;VALUE=DATE:20270826', 'DTEND;VALUE=DATE:20270826'), one('DTSTART;VALUE=DATE:20270827', 'DURATION:P2D'),
  );
  for (const zone of [SG, CHICAGO, 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) same(data, '2027-08-01', '2027-08-31', ['08-11', '08-19..08-21', '08-25', '08-26', '08-27..08-28'], `whole days are the same days in ${zone}`, zone);
  same(read(one('DTSTART:20270811', 'DTEND:20270813'), one('DTSTART;VALUE=DATE:20270815', 'DTEND:20270817')), '2027-08-01', '2027-08-31', ['08-11..08-12', '08-15..08-16'], 'days that do not say that they are days');
  same(data, '2027-08-20', '2027-08-20', ['08-19..08-21'], 'a day in the middle');
  same(data, '2027-08-22', '2027-08-24', [], 'its end is the day after it, not one of its days');
  // Whole days that repeat, with one taken out and one moved.
  const trash = read(
    event('UID:bins', 'SUMMARY:Bins', 'DTSTART;VALUE=DATE:20270302', 'DTEND;VALUE=DATE:20270303', 'RRULE:FREQ=WEEKLY;UNTIL=20270330', 'EXDATE;VALUE=DATE:20270309'),
    event('UID:bins', 'SUMMARY:Bins late', 'RECURRENCE-ID;VALUE=DATE:20270316', 'DTSTART;VALUE=DATE:20270317', 'DTEND;VALUE=DATE:20270318'),
  );
  for (const zone of [SG, CHICAGO]) same(trash, '2027-02-01', '2027-04-30', ['03-02 Bins', '03-17 Bins late', '03-23 Bins', '03-30 Bins'], `the last day of UNTIL counts, in ${zone}`, zone);
  same(read(one('DTSTART;VALUE=DATE:20240229', 'RRULE:FREQ=YEARLY')), '2024-01-01', '2032-12-31', ['02-29', '02-29', '02-29'], 'a birthday on 29 February');
}

// ---------------------------------------------------------------- time zones and summer time

{
  // New York, Mondays 09:00. Summer time starts there on 14 March 2027.
  const data = read(one(`DTSTART;TZID=${NY}:20270301T090000`, `DTEND;TZID=${NY}:20270301T100000`, 'RRULE:FREQ=WEEKLY;BYDAY=MO'));
  same(data, '2027-03-01', '2027-03-23', ['03-01 22:00-23:00', '03-08 22:00-23:00', '03-15 21:00-22:00', '03-22 21:00-22:00'], 'an hour earlier in Singapore after New York changes');
  same(data, '2027-03-01', '2027-03-23', ['03-01 08:00-09:00', '03-08 08:00-09:00', '03-15 08:00-09:00', '03-22 08:00-09:00'], 'no change in Chicago, which changes on the same day', CHICAGO);
  same(data, '2027-03-08', '2027-03-23', ['03-08 14:00-15:00', '03-15 13:00-14:00', '03-22 13:00-14:00'], 'London changes two weeks later', LONDON);
  same(data, '2027-10-25', '2027-11-09', ['10-25 21:00-22:00', '11-01 21:00-22:00', '11-08 22:00-23:00'], 'and back in November');
}
// The zone is named and its rules are not in the file (ical.js alone says 09:00 in Singapore).
same(read(one(`DTSTART;TZID=${LONDON}:20270701T090000`, `DTEND;TZID=${LONDON}:20270701T100000`)), '2027-07-01', '2027-07-01', ['07-01 16:00-17:00'], 'London 09:00 in summer');
same(read(one(`DTSTART;TZID=${LONDON}:20270101T090000`, `DTEND;TZID=${LONDON}:20270101T100000`)), '2027-01-01', '2027-01-01', ['01-01 17:00-18:00'], 'London 09:00 in winter');
same(read(one('DTSTART;TZID=Asia/Kolkata:20270701T090000', 'DTEND;TZID=Asia/Kolkata:20270701T093000')), '2027-07-01', '2027-07-01', ['07-01 11:30-12:00'], 'a zone of a half hour');
same(read(one('DTSTART;TZID=Asia/Tokyo:20270701T093000', `DTEND;TZID=${SG}:20270701T160000`)), '2027-07-01', '2027-07-01', ['07-01 08:30-16:00'], 'a flight: it ends in another zone');
same(read(one('DTSTART:20270701T090000', 'DTEND:20270701T100000')), '2027-07-01', '2027-07-01', ['07-01 09:00-10:00'], 'no zone at all: nine o\u2019clock wherever you are', CHICAGO);
same(read(one(`DTSTART;TZID=${NY}:20270701T200000`)), '2027-07-01', '2027-07-02', ['07-02 08:00-08:00'], 'the evening there is the next day here');
same(read(one(`DTSTART;TZID=${NY}:20270701T200000`)), '2027-07-01', '2027-07-01', [], 'and is not on the day before');
{
  // 02:30 does not exist on 14 March 2027 in New York (it is 03:30), and 01:30 comes twice on 7 November (the first is meant).
  const data = read(one(`DTSTART;TZID=${NY}:20270313T023000`, 'RRULE:FREQ=DAILY;COUNT=3'), one(`DTSTART;TZID=${NY}:20271106T013000`, 'RRULE:FREQ=DAILY;COUNT=3'));
  same(data, '2027-03-01', '2027-03-31', ['03-13 02:30-02:30', '03-14 03:30-03:30', '03-15 02:30-02:30'], 'the hour that is not there', NY);
  same(data, '2027-11-06', '2027-11-08', ['11-06 13:30-13:30', '11-07 13:30-13:30', '11-08 14:30-14:30'], 'the hour that comes twice');
  // An hour long stays an hour long.
  same(read(one(`DTSTART;TZID=${NY}:20270313T013000`, `DTEND;TZID=${NY}:20270313T023000`, 'RRULE:FREQ=DAILY;COUNT=2')), '2027-03-13', '2027-03-14', ['03-13 01:30-02:30', '03-14 01:30-03:30'], 'an hour over the change', NY);
  // From 01:45 to 01:15 the second time: half an hour, and the end is not before the start.
  same(read(one('DTSTART:20271107T054500Z', 'DTEND:20271107T061500Z')), '2027-11-07', '2027-11-07', ['11-07 01:45-02:15'], 'while the clocks go back', NY);
  // A day long is a day on the wall; a day's worth of hours is not.
  same(read(one(`DTSTART;TZID=${NY}:20270313T120000`, 'DURATION:P1D'), one(`DTSTART;TZID=${NY}:20270313T130000`, 'DURATION:PT24H')), '2027-03-13', '2027-03-13', ['03-13 12:00-03-14 12:00', '03-13 13:00-03-14 14:00'], 'P1D and PT24H over the change', NY);
  same(read(one(`DTSTART;TZID=${NY}:20270313T120000`, 'DURATION:P1D', 'RRULE:FREQ=WEEKLY;COUNT=2')), '2027-03-13', '2027-03-21', ['03-13 12:00-03-14 12:00', '03-20 12:00-03-21 12:00'], 'and P1D again in a week without one', NY);
  same(read(one(`DTSTART;TZID=${NY}:20270301T230000`, `RDATE;TZID=${NY};VALUE=PERIOD:20270313T230000/20270314T040000`)), '2027-03-13', '2027-03-14', ['03-13 23:00-03-14 04:00'], 'a period over the change', NY);
}
{
  // A zone the device does not know, with its rules in the file (Outlook writes such names).
  const zone = (name: string): string => ['BEGIN:VTIMEZONE', `TZID:${name}`,
    'BEGIN:STANDARD', 'DTSTART:16010101T020000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=11', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'RRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3', 'END:DAYLIGHT', 'END:VTIMEZONE'].join('\r\n');
  const weekly = (name: string): string => one(`DTSTART;TZID=${name}:20270308T090000`, `DTEND;TZID=${name}:20270308T100000`, 'RRULE:FREQ=WEEKLY');
  const data = read(weekly('Eastern Standard Time'), zone('Eastern Standard Time'));
  same(data, '2027-03-08', '2027-03-16', ['03-08 22:00-23:00', '03-15 21:00-22:00'], 'the rules in the file are used, wherever they stand in it');
  assert.equal(eventsOn(data, '2027-03-08', '2027-03-08', SG)[0].unknownZone, undefined);
  // Rules that ended: with COUNT as with UNTIL.
  for (const end of ['COUNT=1', 'UNTIL=20010311T070000Z']) {
    const data = read(zone('Old').replace(/1601(?=0101T020000)/g, '2001').replace('RRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3', `RRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3;${end}`).replace('DTSTART:20010101T020000\r\nTZOFFSETFROM:-0500', 'DTSTART:20010311T020000\r\nTZOFFSETFROM:-0500'), one('DTSTART;TZID=Old:20270701T090000'));
    same(data, '2027-07-01', '2027-07-01', ['07-01 14:00-14:00'], `summer time stopped by ${end}`, 'UTC');
  }
  // The year 1 (.NET writes it), and the parts of a rule in another order.
  for (const other of [zone('Net').replace(/1601/g, '0001'), zone('Net').replace(/FREQ=YEARLY;(.*)/g, '$1;FREQ=YEARLY')]) same(read(other, weekly('Net')), '2027-03-15', '2027-03-15', ['03-15 21:00-22:00'], 'the same zone');
  // The hour that is not there, and the one that comes twice, are read as in a zone the device knows.
  for (const at of ['20270314T023000', '20270314T033000', '20271107T003000', '20271107T013000', '20271107T023000', '19980701T090000', '20600701T090000']) {
    const day = `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6, 8)}`;
    if (at > '2007') assert.deepEqual(seen(read(zone('Mine'), one(`DTSTART;TZID=Mine:${at}`)), day, day), seen(read(one(`DTSTART;TZID=${NY}:${at}`)), day, day), at);
  }
  // A comma in a name is written with a mark before it in one place and in quotes in the other.
  same(read(zone('(UTC-05:00) Eastern\\, US'), one('DTSTART;TZID="(UTC-05:00) Eastern, US":20270308T090000')), '2027-03-08', '2027-03-08', ['03-08 14:00-14:00'], 'a name with a comma', 'UTC');
  // Only the end is somewhere unknown: said too.
  assert.equal(eventsOn(read(one('DTSTART;TZID=Asia/Tokyo:20270701T093000', 'DTEND;TZID=Middle Earth:20270701T160000')), '2027-07-01', '2027-07-01', SG)[0].unknownZone, 'Middle Earth');
  // "CST" is China to one writer and Chicago to another: only the file can say.
  same(read(zone('CST'), weekly('CST')), '2027-03-08', '2027-03-08', ['03-08 22:00-23:00'], 'a short name means what the file says');
  // No rules anywhere: shown at the time that is written, and said.
  const lost = eventsOn(read(weekly('Middle Earth')), '2027-03-08', '2027-03-08', SG);
  assert.deepEqual(lost.map((e) => [said(e), e.unknownZone]), [['03-08 09:00-10:00', 'Middle Earth']]);
  assert.equal(eventsOn(read(weekly('CST')), '2027-03-08', '2027-03-08', SG)[0].unknownZone, 'CST', 'and a short name is not guessed');
  // The rules of a zone the device knows are not taken from the file: Google's have only those of today.
  assert.deepEqual(read(zone(NY), weekly(NY)).zones, {});
  // Rules that would never end, or are broken: as if they were not there.
  // Far too much of one: not read, and quickly.
  for (const huge of [`RDATE:${Array.from({ length: 200_000 }, () => '20270101T000000').join()}`, 'BEGIN:STANDARD\r\n'.repeat(100_000)]) {
    const t = Date.now(), data = read(zone('Odd').replace('END:STANDARD', `${huge}\r\nEND:STANDARD`), weekly('Odd'), one('DTSTART:20270308T010000Z'));
    assert.equal(eventsOn(data, '2027-03-08', '2027-03-08', SG).length, 2);
    assert.ok(Date.now() - t < SLOW, `a huge zone took ${Date.now() - t} ms`);
  }
  for (const bad of ['RRULE:FREQ=NEVER', 'RRULE:FREQ=SECONDLY', 'TZOFFSETTO:5']) {
    const data = read(zone('Odd').replace(bad.startsWith('RRULE') ? /RRULE:.*/ : /TZOFFSETTO:.*/, bad), weekly('Odd'));
    assert.equal(eventsOn(data, '2027-03-08', '2027-03-08', SG)[0].unknownZone, 'Odd', bad);
  }
  for (const odd of ['RRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30', 'RRULE:FREQ=YEARLY;FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30']) {
    const t = Date.now();
    const parts = zone('Odd').replace(/RRULE:.*/, odd).replace(/BEGIN:STANDARD[^]*?END:STANDARD\r\n/, (part) => part.repeat(400));
    assert.equal(eventsOn(read(parts, one('DTSTART;TZID=Odd:20270301T090000', 'RRULE:FREQ=DAILY')), '2027-03-01', '2027-03-31', SG).length, 31, odd);
    assert.ok(Date.now() - t < SLOW, `${odd} took ${Date.now() - t} ms`);
  }
}

// ---------------------------------------------------------------- repeats

const days = (rule: string, from: string, to: string, start = '20270105T090000Z'): string =>
  seen(read(one(`DTSTART:${start}`, `RRULE:${rule}`)), from, to, 'UTC').map((s) => s.slice(0, 5)).join(' ');
assert.equal(days('FREQ=DAILY;INTERVAL=3', '2027-01-01', '2027-01-15'), '01-05 01-08 01-11 01-14');
assert.equal(days('FREQ=WEEKLY;BYDAY=TU,TH;COUNT=5', '2027-01-01', '2027-03-01'), '01-05 01-07 01-12 01-14 01-19', 'COUNT');
assert.equal(days('FREQ=WEEKLY;BYDAY=TU,TH;COUNT=5', '2027-01-14', '2027-03-01'), '01-14 01-19', 'COUNT is counted from the first, not from the days asked for');
assert.equal(days('FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=TU,SU', '2027-01-01', '2027-02-05'), '01-05 01-17 01-19 01-31 02-02', 'every other week, weeks from Sunday');
assert.equal(days('FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=TU,SU', '2027-01-01', '2027-02-05'), '01-05 01-10 01-19 01-24 02-02', 'every other week, weeks from Monday');
assert.equal(days('FREQ=MONTHLY', '2027-01-01', '2027-08-31', '20270131T090000Z'), '01-31 03-31 05-31 07-31 08-31', 'the 31st: short months have none');
assert.equal(days('FREQ=MONTHLY;BYDAY=2TU', '2027-01-01', '2027-04-30', '20270112T090000Z'), '01-12 02-09 03-09 04-13', 'the second Tuesday');
assert.equal(days('FREQ=MONTHLY;BYDAY=-1FR', '2027-01-01', '2027-04-30', '20270129T090000Z'), '01-29 02-26 03-26 04-30', 'the last Friday');
assert.equal(days('FREQ=MONTHLY;BYMONTHDAY=-1', '2027-01-01', '2027-04-30', '20270131T090000Z'), '01-31 02-28 03-31 04-30', 'the last day');
assert.equal(days('FREQ=YEARLY;BYMONTH=11;BYDAY=4TH', '2027-01-01', '2029-12-31', '20271125T090000Z'), '11-25 11-23 11-22', 'the fourth Thursday of November');
assert.equal(days('FREQ=WEEKLY;BYDAY=MO', '2027-01-01', '2027-01-20'), '01-05 01-11 01-18', 'the first one counts also when the rule does not name its day (RFC 5545)');
assert.equal(days('FREQ=WEEKLY;UNTIL=20270119T090000Z', '2027-01-01', '2027-03-01'), '01-05 01-12 01-19', 'UNTIL is its last moment');
assert.equal(days('FREQ=WEEKLY;UNTIL=20270119T085959Z', '2027-01-01', '2027-03-01'), '01-05 01-12');
assert.equal(days('FREQ=WEEKLY;UNTIL=20270119', '2027-01-01', '2027-03-01'), '01-05 01-12 01-19', 'UNTIL as a day has that day');
// Where ical.js by itself is wrong (repeat.ts); what is wanted is what python-dateutil says.
assert.equal(days('FREQ=YEARLY;BYMONTH=4;BYMONTHDAY=31', '2027-01-01', '2030-12-31'), '01-05', '31 April is not 1 May');
assert.equal(days('FREQ=YEARLY;INTERVAL=2;BYMONTH=1;BYMONTHDAY=31', '2025-01-01', '2029-12-31', '20250519T090000Z'), '05-19 01-31 01-31', 'every other year from 2025: 2027 and 2029');
assert.equal(seen(read(one('DTSTART:20250519T090000Z', 'RRULE:FREQ=YEARLY;INTERVAL=2;BYMONTH=1;BYMONTHDAY=31')), '2026-01-01', '2026-12-31', 'UTC').length, 0, 'and not 2026');
assert.equal(days('FREQ=WEEKLY;INTERVAL=4;BYDAY=SU;BYMONTH=12', '2024-08-01', '2024-12-31', '20240804T090000Z'), '08-04 12-22', 'only in December, also the first ones');
assert.equal(days('FREQ=DAILY;BYDAY=SA', '2027-03-01', '2027-03-14', '20270106T090000Z'), '03-06 03-13', 'nor the day it starts looking from');
assert.equal(days('FREQ=YEARLY;BYMONTHDAY=1', '2027-01-01', '2027-04-30', '20270101T090000Z'), '01-01 02-01 03-01 04-01', 'the 1st of every month');
assert.equal(days('FREQ=YEARLY;BYWEEKNO=11', '2027-01-01', '2028-12-31', '20270315T090000Z'), '03-15 03-13', 'the Monday of week 11');
assert.equal(days('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', '2027-01-01', '2027-04-30', '20270129T090000Z'), '01-29 02-26 03-31 04-30', 'the last working day');
assert.equal(days('FREQ=WEEKLY;BYDAY=MO,WE;BYSETPOS=1', '2027-01-01', '2027-01-31', '20270104T090000Z'), '01-04 01-11 01-18 01-25', 'the first of each week');
assert.equal(days('FREQ=YEARLY;BYDAY=20MO', '2027-01-01', '2030-12-31', '20270517T090000Z'), '05-17 05-15 05-14 05-20', 'the 20th Monday of the year');
assert.equal(days('FREQ=YEARLY;BYYEARDAY=5,40;BYMONTH=1,2', '2027-01-01', '2028-12-31'), '01-05 02-09 01-05 02-09');
assert.equal(days('FREQ=DAILY;BYMONTHDAY=-1', '2027-01-01', '2027-04-30'), '01-05 01-31 02-28 03-31 04-30', 'every day that is the last of its month');
assert.equal(days('FREQ=YEARLY;BYWEEKNO=-1', '2027-01-01', '2030-12-31', '20271228T090000Z'), '12-28 12-26 12-25 12-24', 'the Tuesday of the last week');
assert.deepEqual(seen(read(one('DTSTART:20270105T090000Z', 'RRULE:FREQ=YEARLY;BYHOUR=9,17')), '2027-01-01', '2028-03-31', 'UTC'), ['01-05 09:00-09:00', '01-05 17:00-17:00', '01-05 09:00-09:00', '01-05 17:00-17:00'], 'twice a day, once a year');
// A window far from the first one, with steps that must not slip.
assert.equal(days('FREQ=DAILY;INTERVAL=3', '2047-01-01', '2047-01-08', '20000101T090000Z'), '01-03 01-06');
assert.equal(days('FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=TU,SU', '2037-01-01', '2037-01-31'), seen(read(one('DTSTART:20270105T090000Z', 'RRULE:FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=TU,SU;COUNT=2000')), '2037-01-01', '2037-01-31', 'UTC').map((s) => s.slice(0, 5)).join(' '), 'counted from the first and jumped to: the same');
{
  // UNTIL is said in UTC and the days are New York's: 03:59 UTC on 18 March is still the 17th there.
  const data = read(one(`DTSTART;TZID=${NY}:20270315T230000`, 'RRULE:FREQ=DAILY;UNTIL=20270318T035959Z'));
  same(data, '2027-03-01', '2027-03-31', ['03-15 23:00-23:00', '03-16 23:00-23:00', '03-17 23:00-23:00'], 'the last evening is there', NY);
}
// The end of the rule and what is taken out, with no zone said: New York's, not the device's.
same(read(one(`DTSTART;TZID=${NY}:20270315T230000`, 'RRULE:FREQ=DAILY;UNTIL=20270317T230000')), '2027-03-01', '2027-03-31', ['03-16 11:00-11:00', '03-17 11:00-11:00', '03-18 11:00-11:00'], 'UNTIL without a zone');
same(read(one(`DTSTART;TZID=${NY}:20270315T230000`, 'RRULE:FREQ=DAILY;COUNT=3', 'EXDATE:20270316T230000')), '2027-03-01', '2027-03-31', ['03-16 11:00-11:00', '03-18 11:00-11:00'], 'EXDATE without a zone');
// Extra days (RDATE), also one the rule has too.
same(read(one('DTSTART:20270105T090000Z', 'RRULE:FREQ=WEEKLY;COUNT=2', 'RDATE:20270112T090000Z,20270114T100000Z')), '2027-01-01', '2027-02-01', ['01-05 09:00-09:00', '01-12 09:00-09:00', '01-14 10:00-10:00'], 'RDATE', 'UTC');
same(read(one('DTSTART:20270105T090000Z', 'DTEND:20270105T100000Z', 'RDATE;VALUE=PERIOD:20270107T090000Z/PT1H')), '2027-01-01', '2027-02-01', ['01-05 09:00-10:00', '01-07 09:00-10:00'], 'RDATE as a period', 'UTC');
same(read(one('DTSTART:20270105T090000Z', 'DTEND:20270105T100000Z', 'RDATE;VALUE=PERIOD:20270107T090000Z/PT3H,20270108T230000Z/20270109T010000Z')), '2027-01-07', '2027-01-09', ['01-07 09:00-12:00', '01-08 23:00-01-09 01:00'], 'a period says how long it is', 'UTC');
same(read(one(`DTSTART;TZID=${NY}:20270701T090000`, `DTEND;TZID=${NY}:20270701T100000`, 'RDATE;VALUE=DATE:20270703')), '2027-07-03', '2027-07-03', ['07-03 21:00-22:00'], 'an extra day of an event with a time');
same(read(one(`DTSTART;TZID=${NY}:20270701T090000`, 'DTEND:20270701T100000')), '2027-07-01', '2027-07-01', ['07-01 21:00-22:00'], 'an end without a zone is in that of the start');

// ---------------------------------------------------------------- one of them is changed or taken out

{
  const master = (...more: string[]): string => event('UID:standup', 'SUMMARY:Stand-up', `DTSTART;TZID=${NY}:20270301T090000`, `DTEND;TZID=${NY}:20270301T091500`, 'RRULE:FREQ=WEEKLY;BYDAY=MO', ...more);
  const moved = event('UID:standup', 'SUMMARY:Stand-up (Tuesday)', `RECURRENCE-ID;TZID=${NY}:20270315T090000`, `DTSTART;TZID=${NY}:20270316T110000`, `DTEND;TZID=${NY}:20270316T120000`);
  const want = ['03-01 09:00-09:15 Stand-up', '03-16 11:00-12:00 Stand-up (Tuesday)', '03-22 09:00-09:15 Stand-up'];
  for (const [how, line] of [['in its zone', `EXDATE;TZID=${NY}:20270308T090000`], ['in UTC', 'EXDATE:20270308T140000Z'], ['as a day', 'EXDATE;VALUE=DATE:20270308'], ['two in one line', `EXDATE;TZID=${NY}:20270308T090000,20270405T090000`]]) {
    same(read(master(line), moved), '2027-03-01', '2027-03-28', want, `one taken out ${how}, one moved`, NY);
  }
  same(read(moved, master('EXDATE:20270308T140000Z')), '2027-03-01', '2027-03-28', want, 'the change may stand before what it changes', NY);
  same(read(master('EXDATE:20270308T140000Z'), moved.replace(`RECURRENCE-ID;TZID=${NY}:20270315T090000`, 'RECURRENCE-ID:20270315T130000Z')), '2027-03-01', '2027-03-28', want, 'the changed one named in UTC', NY);
  same(read(master(), event('UID:standup', 'STATUS:CANCELLED', `RECURRENCE-ID;TZID=${NY}:20270308T090000`, `DTSTART;TZID=${NY}:20270308T090000`)), '2027-03-01', '2027-03-15', ['03-01 09:00-09:15 Stand-up', '03-15 09:00-09:15 Stand-up'], 'one cancelled', NY);
  // Moved far away: seen where it went, not where it was, whichever of the two is asked for.
  const far = event('UID:standup', 'SUMMARY:Far', `RECURRENCE-ID;TZID=${NY}:20270315T090000`, `DTSTART;TZID=${NY}:20270610T110000`);
  same(read(master(), far), '2027-06-09', '2027-06-13', ['06-10 11:00-11:00 Far'], 'moved to another month', NY);
  same(read(master(), far), '2027-03-15', '2027-03-15', [], 'and gone from its own day', NY);
  // The changed one named without a zone: in that of the series, not of its own new time.
  same(read(master(), event('UID:standup', 'SUMMARY:Moved', 'RECURRENCE-ID:20270308T090000', 'DTSTART:20270308T200000Z')), '2027-03-08', '2027-03-08', ['03-08 15:00-15:00 Moved'], 'not twice', NY);
  // A change that cannot be read: the old time is wrong all the same.
  const broken = read(master(), event('UID:standup', `RECURRENCE-ID;TZID=${NY}:20270308T090000`, `DTSTART;TZID=${NY}:20270308T100000`, 'DTEND:soon'));
  same(broken, '2027-03-08', '2027-03-08', [], 'a change that cannot be read', NY);
  assert.equal(broken.unread, 1);
  // Moved to the very time of another one: there are two.
  same(read(master(), event('UID:standup', 'SUMMARY:Extra', `RECURRENCE-ID;TZID=${NY}:20270308T090000`, `DTSTART;TZID=${NY}:20270315T090000`, `DTEND;TZID=${NY}:20270315T091500`)), '2027-03-08', '2027-03-15', ['03-15 09:00-09:15 Extra', '03-15 09:00-09:15 Stand-up'], 'two at one time', NY);
  // Invited to only one of them: the rest is not in the file.
  same(read(moved), '2027-03-01', '2027-03-28', ['03-16 11:00-12:00 Stand-up (Tuesday)'], 'a change with nothing to change', NY);
}
same(read(one('DTSTART:20270811T060000Z', 'STATUS:CANCELLED'), one('DTSTART:20270811T070000Z', 'STATUS:TENTATIVE')), '2027-08-11', '2027-08-11', ['08-11 15:00-15:00'], 'a cancelled event is gone, one that may be is there');
same(read(event('UID:twice', 'DTSTART:20270811T060000Z'), event('UID:twice', 'DTSTART:20270811T060000Z')), '2027-08-11', '2027-08-11', ['08-11 14:00-14:00'], 'the same event at the same time is drawn once');

{
  same(read(event('SUMMARY:Lunch', 'SEQUENCE:0', 'DTSTART:20270809T040000Z'), event('SUMMARY:Lunch', 'SEQUENCE:1', 'DTSTART:20270813T040000Z'), one('SEQUENCE:-1', 'DTSTART:20270814T040000Z')), '2027-08-09', '2027-08-14', ['08-09 12:00-12:00 Lunch', '08-13 12:00-12:00 Lunch', '08-14 12:00-12:00'], 'two without a uid are not versions of one; nor is a number below 0 none');
  // More than one version of an event: the newest, wherever it stands.
  const v = (nr: number, at: string, ...more: string[]): string => event('UID:v', `SUMMARY:v${nr}`, `SEQUENCE:${nr}`, `DTSTART:20270811T${at}0000Z`, ...more);
  for (const of of [[], ['RECURRENCE-ID:20270811T060000Z']]) {
    same(read(v(1, '06', ...of), v(2, '07', ...of)), '2027-08-11', '2027-08-11', ['08-11 15:00-15:00 v2'], 'the newest last');
    same(read(v(2, '07', ...of), v(1, '06', ...of)), '2027-08-11', '2027-08-11', ['08-11 15:00-15:00 v2'], 'the newest first');
    same(read(v(1, '06', ...of), v(2, '07', 'STATUS:CANCELLED', ...of)), '2027-08-11', '2027-08-11', [], 'the newest is cancelled');
  }
}

// ---------------------------------------------------------------- over midnight, and the order

{
  const named = (title: string, ...lines: string[]): string => event(`UID:${title}`, `SUMMARY:${title}`, ...lines);
  const data = read(
    named('Party', 'DTSTART:20270811T140000Z', 'DTEND:20270811T170000Z'), named('Till midnight', 'DTSTART:20270811T130000Z', 'DTEND:20270811T160000Z'),
    named('Lunch', 'DTSTART:20270811T040000Z', 'DTEND:20270811T050000Z'), named('Holiday', 'DTSTART;VALUE=DATE:20270811'), named('At midnight', 'DTSTART:20270811T160000Z'),
  );
  same(data, '2027-08-11', '2027-08-12', ['08-11 Holiday', '08-11 12:00-13:00 Lunch', '08-11 21:00-24:00 Till midnight', '08-11 22:00-08-12 01:00 Party', '08-12 00:00-00:00 At midnight'], 'whole days first, then by the clock; an end at midnight is the end of that day');
  same(data, '2027-08-12', '2027-08-12', ['08-11 22:00-08-12 01:00 Party', '08-12 00:00-00:00 At midnight'], 'a party that began the day before; not what ended at midnight');
}

// ---------------------------------------------------------------- the device's own zone, and reading piece by piece

{
  const text = file(...Array.from({ length: 450 }, (_, i) => event(`UID:e${i}`, `SUMMARY:e${i}`, 'DTSTART:20270811T060000Z', 'RRULE:FREQ=WEEKLY')));
  const steps = readInPieces(text);
  let pieces = 0, got: CalendarData | null = null;
  for (;;) { const s = steps.next(); if (s.done) { got = s.value; break; } pieces++; }
  assert.ok(pieces >= 18, 'a big calendar gives the screen a turn in between');
  assert.deepEqual(got, readCalendar(text));
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.deepEqual(eventsOn(got as CalendarData, '2027-08-09', '2027-08-13'), eventsOn(got as CalendarData, '2027-08-09', '2027-08-13', here), 'no zone given: this device\u2019s');
}

// ---------------------------------------------------------------- made to do harm

// Anyone can send an invitation. A rule with no day in it, or with millions, thirty of them, or a length of a million
// years, may not hold up the app or take the other events with it.
for (const rule of ['FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30;COUNT=2', 'FREQ=WEEKLY;BYMONTH=2;BYDAY=MO;INTERVAL=5200', 'FREQ=MONTHLY;BYMONTH=2;BYMONTHDAY=31', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30;COUNT=5', 'FREQ=MONTHLY;INTERVAL=336;BYDAY=5MO', 'FREQ=DAILY;COUNT=999999999', `FREQ=DAILY;BYHOUR=${Array.from({ length: 24 }, (_, i) => i).join()};COUNT=36000`, 'FREQ=DAILY;INTERVAL=999999999;COUNT=5', 'FREQ=YEARLY;INTERVAL=99999',
  `FREQ=DAILY;BYHOUR=${Array.from({ length: 24 }, (_, i) => i).join()};BYMINUTE=${Array.from({ length: 60 }, (_, i) => i).join()}`, 'FREQ=SECONDLY', 'FREQ=HOURLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=MONTHLY;BYDAY=0MO', 'FREQ=DAILY;COUNT=0', 'FREQ=DAILY;COUNT=x', 'UNTIL=20280101']) {
  const t = Date.now();
  const data = read(...Array.from({ length: 30 }, () => one('DTSTART:20000205T090000Z', 'DTEND:20001205T090000Z', `RRULE:${rule}`)), one('SUMMARY:Mine', 'DTSTART:20270811T060000Z').replace('SUMMARY:Event\r\n', ''));
  assert.ok(eventsOn(data, '2027-08-01', '2027-08-31', SG).some((e) => e.title === 'Mine'), `${rule}: the other event is there`);
  assert.ok(Date.now() - t < SLOW, `thirty of ${rule} took ${Date.now() - t} ms`);
}
{
  // By the hour or shorter is no calendar's rule: counted as not read, not shown once as if that were all.
  assert.equal(read(one('DTSTART:20270811T060000Z', 'RRULE:FREQ=HOURLY')).unread, 1);
  // Two rules, or one that takes days out (an old form): not half of it.
  assert.equal(read(one('DTSTART:20270811T060000Z', 'RRULE:FREQ=DAILY;COUNT=3', 'EXRULE:FREQ=WEEKLY'), one('DTSTART:20270811T060000Z', 'RRULE:FREQ=DAILY;COUNT=3', 'RRULE:FREQ=WEEKLY')).unread, 2);
  const t = Date.now(), many = read(one('DTSTART:20270811T060000Z', 'RRULE:FREQ=DAILY', ...Array.from({ length: 10_000 }, () => 'EXDATE:20270812T060000Z')));
  same(many, '2027-08-11', '2027-08-13', ['08-11 14:00-14:00', '08-13 14:00-14:00'], 'ten thousand taken out');
  assert.ok(Date.now() - t < SLOW, `ten thousand lines took ${Date.now() - t} ms`);
  assert.equal(read(one('DTSTART:20270811T060000Z', 'RRULE:FREQ=DAILY', `EXDATE:${Array.from({ length: 200_000 }, () => '20270812T060000Z').join()}`)).unread, 1, 'far too many');
  // The most there can be in a day, for a whole month.
  assert.equal(eventsOn(read(one('DTSTART:20270801T000000Z', `RRULE:FREQ=DAILY;BYHOUR=${Array.from({ length: 24 }, (_, i) => i).join()}`)), '2027-08-01', '2027-08-31', 'UTC').length, 31 * 24);
  const odd = read(one('DTSTART:20270811T060000Z', 'DURATION:P99999999W'), one('DTSTART:20270811T060000Z', 'DTEND:99991231T000000Z'), one('DTSTART:00010101T000000Z'), one('DTSTART;VALUE=DATE:99991231'),
    one('DTSTART:20270811T060000Z', 'DTEND:20300811T060000Z', 'RRULE:FREQ=DAILY'), one('DTSTART:20270811T010000Z', 'RRULE:FREQ=DAILY;UNTIL=99991231T235959Z', 'EXDATE:99991231T235959Z'));
  assert.equal(odd.unread, 5);
  for (const zone of [SG, CHICAGO]) assert.equal(eventsOn(odd, '2027-08-20', '2027-08-20', zone).length, 1, 'an end in the year 9999 is an end');
}

console.log('calendar (iCal) ok');
