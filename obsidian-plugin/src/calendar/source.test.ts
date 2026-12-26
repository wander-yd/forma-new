// The calendars of a device (docs/design/google-calendar.md, C4): adding, reading, turning off, removing, another device, no
// network, a store that refuses; and that the secret address is nowhere but in the store. All of it made up. `npm test`.
import assert from 'node:assert/strict';
import { calendarAsk, calendarSecrets } from '../obsidian/calendar';
import { isCode, nextColour, readAddress, readCode, writeCode } from './address';
import { AGAIN, CalendarError, CalendarSource, type Card, EVERY, type Refused, type Secrets, type Shelf } from './source';
import { agoWords, atWords, refusedWords, stateWords } from './words';

const SECRET = 'private-0123456789abcdef0123456789abcdef';
const at = (who: string, token = SECRET): string => `https://calendar.google.com/calendar/ical/${who}%40example.com/${token}/basic.ics`;
const WORK = at('work'), HOME = at('home');

// ---------------------------------------------------------------- the address

assert.equal(readAddress(` ${WORK}\n`), WORK);
assert.equal(readAddress(WORK.replace('/private-', '/\nprivate-')), WORK, 'broken over two lines');
assert.equal(readAddress(WORK.replace('%40', '@')), WORK, 'one spelling');
assert.equal(readAddress(WORK.replace('%40', '%zz')), null);
assert.equal(readAddress(`${WORK}?x=1#y`), WORK, 'nothing behind it');
for (const no of ['', 'work', 'http://calendar.google.com/calendar/ical/a/b/basic.ics', 'https://calendar.google.com/calendar/u/0/r', 'https://calendar.google.com/calendar/embed?src=a',
  'https://calendar.google.com.example.com/calendar/ical/a/b/basic.ics', 'https://example.com/calendar/ical/a/b/basic.ics', 'https://me:pw@calendar.google.com/calendar/ical/a/b/basic.ics',
  'https://calendar.google.com/calendar/ical/../../other/basic.ics', 'https://calendar.google.com/calendar/ical/%2e%2e/%2e%2e/other/basic.ics', 'https://calendar.google.com:444/calendar/ical/a/b/basic.ics']) assert.equal(readAddress(no), null, no);

const two = [{ address: WORK, name: '工作 & more', colour: '#4a80d9', on: true }, { address: HOME, name: '', colour: '#2f9e77', on: false }];
const code = writeCode(two);
assert.match(code, /^forma-calendars-[\w-]+$/, 'one word');
assert.deepEqual(readCode(` ${code.slice(0, 40)}\n${code.slice(40)} `), two);
assert.ok(isCode(`\n${code}`) && !isCode(WORK));
for (let n = 16; n < code.length; n += 7) assert.equal(readCode(code.slice(0, n)), null, `cut after ${n}`);
assert.equal(readCode(writeCode([{ ...two[0], address: 'https://example.com/basic.ics' }])), null, 'only Google is asked, whoever made the text');
assert.equal(readCode(writeCode([{ ...two[0], colour: 'red;background:url(x)' }]))![0].colour, '', 'a colour is a colour');
assert.notEqual(nextColour(['#4a80d9']), '#4a80d9');

// ---------------------------------------------------------------- a device and Google

const ical = (name: string, ...titles: string[]): string => ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`,
  ...titles.flatMap((t, i) => ['BEGIN:VEVENT', `DTSTAMP:20270801T0000${10 + stamp % 50}Z`, `UID:${t}@example.com`, `SUMMARY:${t}`, `DTSTART;VALUE=DATE:2027081${i}`, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
let stamp = 0;

/** What stays when Forma is closed. */
class Disk {
  secret: string | null = null;
  refuses = false;
  broken = false;
  readonly cards = new Map<string, string>();
  readonly data = new Map<string, string>();
  writes = 0;
  readonly secrets: Secrets = {
    get: () => { if (this.refuses) throw new Error(`locked ${this.secret}`); return this.secret; },
    set: (t) => { if (this.refuses) throw new Error(`locked ${t}`); this.secret = t; },
  };
  readonly shelf: Shelf = {
    all: async () => { if (this.broken) throw new Error('InvalidStateError'); return [...this.cards].map(([id, c]) => ({ card: JSON.parse(c) as unknown, data: JSON.parse(this.data.get(id) ?? 'null') as unknown })); },
    put: async (card: Card, data) => { if (this.broken) throw new Error('QuotaExceededError'); this.cards.set(card.id, JSON.stringify(card)); if (data) { this.data.set(card.id, JSON.stringify(data)); this.writes++; } },
    drop: async (id) => { if (this.broken) throw new Error('InvalidStateError'); this.cards.delete(id); this.data.delete(id); },
  };
}
class Google {
  readonly has = new Map<string, { status: number; text: string }>();
  readonly asked: string[] = [];
  on = true;
  hold: Promise<void> | null = null;
  readonly ask = async (address: string): Promise<{ status: number; text: string }> => {
    this.asked.push(address);
    const answer = this.has.get(address) ?? { status: 404, text: '<html>Not found' };
    if (this.hold) await this.hold;
    if (!this.on) throw new Error(`net::ERR_INTERNET_DISCONNECTED ${address}`);
    return answer;
  };
  set(address: string, text: string, status = 200): void { stamp++; this.has.set(address, { status, text }); }
}
const time = { now: new Date(2027, 7, 10, 12, 0).getTime() };
let ids = 0;
const device = (disk: Disk, google: Google, able = true): CalendarSource =>
  new CalendarSource({ secrets: able ? disk.secrets : null, shelf: disk.shelf, ask: google.ask, now: () => time.now, rest: async () => {}, newId: () => `id${++ids}` });
const settled = (): Promise<void> => new Promise((ok) => { setTimeout(ok, 0); });
const refused = async (work: Promise<unknown>, why: Refused): Promise<void> => {
  const e: unknown = await work.then(() => null, (x: unknown) => x);
  assert.ok(e instanceof CalendarError, `refused: ${why}`);
  assert.equal(e.why, why);
  assert.ok(!`${e.message} ${e.stack} ${refusedWords(e.why)}`.includes('private-0'), 'the address is not said');
};
const names = (s: CalendarSource, from = '2027-08-01', to = '2027-08-31'): string[] => s.on(from, to).map((e) => `${e.title} (${e.calendar.name})`);

async function run(): Promise<void> {
  const disk = new Disk(), google = new Google(), source = device(disk, google);
  const heard: boolean[] = [];
  source.watch((events) => heard.push(events));

  // Without a calendar nobody is asked.
  await source.refresh(true);
  assert.deepEqual([google.asked, heard, disk.secret, source.list], [[], [], null, []]);

  // What cannot be read is not kept.
  await refused(source.add('https://calendar.google.com/calendar/u/0/r'), 'no-address');
  assert.deepEqual(google.asked, [], 'nobody else is asked');
  await refused(source.add(WORK), 'address');
  google.set(WORK, '<html>Sign in</html>'); await refused(source.add(WORK), 'no-calendar');
  google.set(WORK, ical('Work', 'Dr Tan').slice(0, -20)); await refused(source.add(WORK), 'no-calendar');
  for (const status of [503, 429, 403, 407]) { google.set(WORK, '', status); await refused(source.add(WORK), 'unreached'); } // (nobody is told to give up a good address)
  google.on = false; await refused(source.add(WORK), 'unreached'); google.on = true;
  assert.deepEqual([source.list.length, disk.secret, disk.cards.size], [0, null, 0]);

  // Added: read, named by Google, shown.
  google.set(WORK, ical('Work', 'Dr Tan', 'Lunch'));
  google.set(HOME, ical('Home', 'Lunch', 'Swim'));
  assert.deepEqual((await source.add(WORK)).added, ['Work']);
  await refused(source.add(WORK), 'already');
  assert.deepEqual((await source.add(HOME)).added, ['Home']);
  assert.deepEqual(source.list.map((c) => [c.name, c.events, c.on, c.trouble]), [['Work', 2, true, null], ['Home', 2, true, null]]);
  assert.notEqual(source.list[0].colour, source.list[1].colour);
  // (Lunch is on the 11th in one and on the 10th in the other: two events.)
  assert.deepEqual(names(source), ['Dr Tan (Work)', 'Lunch (Home)', 'Lunch (Work)', 'Swim (Home)']);
  assert.equal(source.on('2027-08-01', '2027-08-31'), source.on('2027-08-01', '2027-08-31'), 'worked out once');

  // The same press twice adds one.
  const both = device(new Disk(), google);
  assert.deepEqual((await Promise.allSettled([both.add(WORK), both.add(WORK)])).map((r) => r.status), ['fulfilled', 'rejected']);
  assert.equal(both.list.length, 1);

  // The same event in two calendars comes once.
  google.set(HOME, ical('Home', 'Dr Tan'));
  await source.refresh(true);
  assert.deepEqual(names(source), ['Dr Tan (Work)', 'Lunch (Work)']);
  assert.equal(source.list[1].changedAt, time.now, 'something was different');

  // When it is read: every 15 minutes, not before; the same again is no news and is not written again.
  google.asked.length = 0; heard.length = 0;
  const written = disk.writes;
  time.now += EVERY - 1; await source.refresh();
  assert.equal(google.asked.length, 0);
  google.set(WORK, ical('Work', 'Dr Tan', 'Lunch')); // (made anew: another DTSTAMP)
  time.now += 1; await source.refresh();
  assert.deepEqual([google.asked.length, heard.includes(true), disk.writes - written], [2, false, 0], 'read, and no news');
  assert.equal(source.list[0].changedAt, undefined);
  await Promise.all([source.refresh(true), source.refresh(true)]);
  assert.equal(google.asked.length, 4, 'one asking at a time');

  // No network, then a reset address, then a sign-in page: what was read stays, also after a restart.
  google.on = false; time.now += EVERY;
  await source.refresh();
  assert.deepEqual([source.list[0].trouble, names(source).length], ['unreached', 2]);
  assert.equal(stateWords(source.list[0], new Date(time.now)), 'Not reached since 12:15. Showing what was read then.');
  google.asked.length = 0; time.now += AGAIN; google.on = true;
  await source.refresh();
  assert.deepEqual([google.asked.length, source.list[0].trouble], [2, null], 'asked again sooner');
  google.has.delete(WORK); time.now += EVERY; await source.refresh();
  assert.deepEqual([source.list[0].trouble, names(source).length], ['address', 2]);
  google.set(WORK, '<html>'); time.now += EVERY; await source.refresh();
  assert.equal(source.list[0].trouble, 'no-calendar');
  google.on = false;
  const again = device(disk, google);
  await again.start();
  assert.deepEqual(names(again), ['Dr Tan (Work)', 'Lunch (Work)'], 'there before anybody is asked');
  google.on = true; google.set(WORK, ical('Work', 'Dr Tan', 'Lunch', 'New'));
  await again.refresh();
  assert.deepEqual([again.list[0].events, again.list[0].changedAt], [3, time.now]);

  // Off: not shown, not read, also after a restart; on: read when it is time.
  const [work, home] = again.list.map((c) => c.id);
  await again.setOn(work, false);
  assert.deepEqual(names(again), ['Dr Tan (Home)']);
  google.asked.length = 0; await again.refresh(true);
  assert.deepEqual(google.asked, [HOME]);
  const third = device(disk, google);
  await third.start();
  assert.deepEqual(third.list.map((c) => c.on), [false, true]);
  time.now += EVERY; google.asked.length = 0; await third.setOn(work, true);
  assert.ok(google.asked.join(' ').includes(WORK));

  // To another device: names, colours and off go along; what is there already is passed over.
  await third.setOn(home, false);
  const phoneDisk = new Disk(), phone = device(phoneDisk, google);
  google.on = false;
  assert.deepEqual((await phone.add(third.code().text)).added, ['Work', 'Home'], 'also without a network');
  await settled();
  assert.deepEqual(phone.list.map((c) => [c.name, c.colour, c.on]), third.list.map((c) => [c.name, c.colour, c.on]));
  google.on = true; await phone.refresh(true);
  assert.equal(phone.list[0].events, 3);
  await refused(phone.add(third.code().text), 'already');
  await refused(phone.add(third.code().text.slice(0, -9)), 'code');

  // Removed: the address and the events go, also when it is being read at that moment.
  let let_go = (): void => {};
  google.hold = new Promise((ok) => { let_go = ok; });
  time.now += EVERY; const reading = third.refresh(true);
  await settled();
  await third.remove(work);
  let_go(); google.hold = null; await reading; await settled();
  assert.deepEqual([third.list.map((c) => c.name), disk.cards.has(work), disk.data.has(work), disk.secret!.includes('work')], [['Home'], false, false, false]);
  assert.deepEqual(names(third), []);

  // The store refuses: nothing is added or removed, and nothing kept is thrown away.
  disk.refuses = true;
  await refused(third.add(WORK), 'store');
  await refused(third.remove(home), 'store');
  assert.equal(third.list.length, 1);
  const locked = device(disk, google);
  await locked.refresh();
  assert.deepEqual([locked.list[0].lost, disk.cards.size], [true, 1]);
  disk.refuses = false; await locked.refresh();
  assert.equal(locked.list[0].lost, false, 'open again');
  const silent = new Disk();
  silent.secrets.set = () => {};
  await refused(device(silent, google).add(WORK), 'store');

  // The address is gone (deleted in Obsidian's settings): said, still shown, and pasted again it is the same calendar.
  disk.secret = null;
  const lost = device(disk, google);
  await lost.refresh();
  assert.match(stateWords(lost.list[0], new Date(time.now)), /Paste it again/);
  const was = lost.list[0];
  assert.deepEqual((await lost.add(HOME)).added, ['Home']);
  assert.deepEqual([lost.list.length, lost.list[0].id, lost.list[0].colour, lost.list[0].lost], [1, was.id, was.colour, false]);
  // The shelf is gone and the address is not: read anew, also when Obsidian gives the address only later.
  disk.cards.clear(); disk.data.clear();
  const later = device(disk, google);
  disk.refuses = true; await later.refresh();
  assert.equal(later.list.length, 0);
  disk.refuses = false; await later.refresh();
  assert.deepEqual([later.list.map((c) => c.name), names(later).length > 0], [['Home'], true]);
  await refused(later.add(HOME), 'already');
  await settled(); disk.cards.clear(); disk.data.clear();
  const bare = device(disk, google);
  await bare.refresh();
  assert.deepEqual(bare.list.map((c) => [c.name, c.events]), [['Home', 1]]);
  for (const junk of ['{', '5', '[1,[2],["a","https://example.com/x.ics"]]']) { const d = new Disk(); d.secret = junk; const s = device(d, google); await s.refresh(); assert.deepEqual(s.list, [], junk); }

  // What is kept cannot be opened for a moment: nothing is guessed and written over it.
  await bare.setOn(bare.list[0].id, false);
  const cards = JSON.stringify([...disk.cards]);
  disk.broken = true;
  const shut = device(disk, google);
  await refused(shut.refresh(), 'shelf');
  await refused(shut.add(WORK), 'shelf');
  assert.deepEqual([shut.list, JSON.stringify([...disk.cards])], [[], cards]);
  disk.broken = false; await shut.refresh();
  assert.deepEqual(shut.list.map((c) => [c.name, c.on]), [['Home', false]], 'as it was left');
  disk.broken = true; await refused(shut.remove(shut.list[0].id), 'shelf'); disk.broken = false;
  assert.equal(disk.secret, '[]', 'the address is gone all the same');
  assert.deepEqual([shut.list.length, names(shut)], [1, []], 'it is there to be removed once more, and shows nothing');
  await refused((async () => shut.code())(), 'lost');
  await shut.remove(shut.list[0].id);
  assert.deepEqual([shut.list, disk.cards.size, disk.data.size], [[], 0, 0]);

  // A new secret for the same calendar: it stays what it was. Another calendar of the same name is another one.
  const d = new Disk(), s = device(d, google), NEW = at('work', 'private-0fedcba9876543210fedcba987654321'), OTHER = at('someone');
  google.set(WORK, ical('Work', 'A')); google.set(OTHER, ical('Work', 'B'));
  await s.add(WORK);
  const { id, colour } = s.list[0];
  google.has.delete(WORK); await s.refresh(true);
  await s.add(OTHER);
  assert.deepEqual([s.list.length, names(s)], [2, ['A (Work)', 'B (Work)']]);
  google.set(NEW, ical('Work', 'A', 'C'));
  assert.deepEqual((await s.add(NEW)).added, ['Work']);
  assert.deepEqual([s.list.length, s.list[0].id, s.list[0].colour, s.list[0].trouble, s.list[0].events, d.secret!.includes(SECRET)], [2, id, colour, null, 2, true]);
  assert.ok(!d.secret!.includes(`work%40example.com/${SECRET}`), 'the old address is not kept');
  // An old text of another device does not take a good address away.
  await refused(s.add(writeCode([{ address: WORK, name: 'Work', colour: '', on: true }])), 'already');

  // A new address from another device is taken where the old one is dead, also when nobody has looked yet or it is off.
  const phone2 = device(new Disk(), google);
  google.set(WORK, ical('Work', 'A'));
  await phone2.add(WORK); await phone2.setOn(phone2.list[0].id, false);
  google.has.delete(WORK);
  google.on = false; await refused(phone2.add(writeCode([{ address: NEW, name: 'Work', colour: '', on: true }])), 'unreached'); google.on = true; // (nobody can say which is good)
  assert.equal(phone2.list.length, 1);
  assert.deepEqual((await phone2.add(s.code().text)).added, ['Work', 'Work']);
  await phone2.setOn(phone2.list[0].id, true);
  assert.deepEqual([phone2.list.length, phone2.list[0].events, phone2.list[0].trouble], [2, 2, null]);

  // What could not be written is written with the next one, never old events with a new time.
  const full = new Disk(), f = device(full, google);
  await f.add(NEW); await settled();
  google.set(NEW, ical('Work', 'A', 'C', 'Fresh'));
  full.broken = true; await f.refresh(true); await settled();
  await refused(f.setOn(f.list[0].id, false), 'shelf');
  full.broken = false; await f.refresh(); await settled();
  const after = device(full, google); await after.start();
  assert.deepEqual([after.list[0].events, after.list[0].on], [3, false]);
  google.set(NEW, ical('Work', 'A', 'C'));

  // An odd answer (a sign-in page) is no reason to let an old address take the place of a good one.
  const good = new Disk(), g = device(good, google);
  await g.add(NEW); google.set(NEW, '<html>Sign in');
  await refused(g.add(writeCode([{ address: WORK, name: 'Work', colour: '', on: true }])), 'no-calendar');
  assert.ok(good.secret!.includes('private-0fed'));

  // Deleted in Obsidian's settings while Forma runs: it is not asked for any more, and not copied.
  good.secret = '[]'; google.asked.length = 0;
  await g.refresh(true);
  assert.deepEqual([google.asked.length, g.list[0].lost, g.list[0].events], [0, true, 2], 'what was read stays');
  await refused((async () => g.code())(), 'lost');
  google.set(NEW, ical('Work', 'A', 'C'));

  // The new address comes while the old one is still being asked for: the old answer changes nothing.
  let answer = (): void => {};
  google.hold = new Promise((ok) => { answer = ok; });
  const slow = s.refresh(true); await settled(); google.hold = null;
  google.has.delete(NEW); google.set(WORK, ical('Work', 'A', 'C', 'D'));
  await s.add(WORK); answer(); await slow;
  assert.deepEqual([s.list[0].events, s.list[0].trouble], [3, null]);

  // The other device's new address is read at once, also while the old one is still being asked for.
  const t = device(new Disk(), google);
  await t.add(WORK);
  google.set(NEW, ical('Work', 'A', 'New one'));
  let late = (): void => {};
  google.hold = new Promise((ok) => { late = ok; });
  const before = t.refresh(true); await settled(); google.hold = null; google.has.delete(WORK);
  await t.add(writeCode([{ address: NEW, name: 'Work', colour: '', on: true }])); await settled();
  assert.deepEqual([t.list[0].events, t.list[0].reading], [2, false]);
  late(); await before;
  assert.deepEqual([t.list[0].events, t.list[0].trouble], [2, null]);

  // A public address does not take the place of a secret one that works; of a dead one it does.
  const PUBLIC = 'https://calendar.google.com/calendar/ical/work%40example.com/public/basic.ics';
  google.set(PUBLIC, ical('Work', 'busy'));
  await refused(t.add(PUBLIC), 'already');
  assert.equal(t.list[0].events, 2);
  google.has.delete(NEW); await t.add(PUBLIC);
  assert.equal(t.list[0].events, 1);
  // A dead secret one of an old text does not take the place of a public one that works. One that works does.
  await refused(t.add(writeCode([{ address: NEW, name: 'Work', colour: '', on: true }])), 'already');
  assert.deepEqual([t.list[0].events, t.list[0].trouble], [1, null]);
  google.set(NEW, ical('Work', 'A', 'C'));
  await t.add(writeCode([{ address: NEW, name: 'Work', colour: '', on: true }])); await settled();
  assert.deepEqual([t.list.length, t.list[0].events], [1, 2]);

  // Added again while its events are still being taken off the device: it stays.
  const q = new Disk(), r = device(q, google);
  await r.add(PUBLIC); await settled();
  let gone = (): void => {};
  const { drop } = q.shelf;
  q.shelf.drop = async (id) => { await drop(id); await new Promise<void>((ok) => { gone = ok; }); };
  const removing = r.remove(r.list[0].id); await settled();
  const back = r.add(NEW); await settled(); gone();
  await Promise.all([removing, back]); await settled();
  assert.deepEqual([r.list.map((c) => [c.lost, c.events]), q.secret!.includes('private-0fed')], [[[false, 2]], true]);

  // Without a network a calendar that is new here is added, whatever can be said of the others.
  const theirs = writeCode([{ address: WORK, name: 'Work', colour: '', on: true }, { address: OTHER, name: 'Home', colour: '', on: true }]);
  google.on = false;
  assert.deepEqual(await r.add(theirs), { added: ['Home'], unsure: ['Work'] }); await settled();
  await refused(r.add(theirs), 'unreached');
  assert.deepEqual([r.list.map((c) => c.name), q.secret!.includes('private-0fed')], [['Work', 'Home'], true]);
  google.on = true;

  // The same events in another order, with the same days taken out in another order, are no change.
  const weekly = (...out: string[]): string => ical('Weekly', 'Class').replace('END:VEVENT', ['RRULE:FREQ=DAILY;COUNT=9', ...out.map((d) => `EXDATE;VALUE=DATE:${d}`), 'END:VEVENT'].join('\r\n'));
  const w = device(new Disk(), google);
  google.set(WORK, weekly('20270812', '20270813')); await w.add(WORK);
  google.set(WORK, weekly('20270813', '20270812')); await w.refresh(true);
  assert.deepEqual([w.list[0].changedAt, names(w).length], [undefined, 7]);
  google.set(WORK, weekly('20270813')); await w.refresh(true);
  assert.deepEqual([w.list[0].changedAt, names(w).length], [time.now, 8]);

  // The clock was a day ahead and is put right: no network is no reason to ask all the time.
  time.now += 24 * 60 * 60_000; await t.refresh(); time.now -= 24 * 60 * 60_000;
  google.on = false; google.asked.length = 0;
  await t.refresh(); await t.refresh(); await t.refresh();
  assert.equal(google.asked.length, 1);
  google.on = true;

  // The text of another device is taken as a whole or not at all.
  const half = new Disk(), h = device(half, google);
  let times = 0;
  const { set } = half.secrets;
  half.secrets.set = (t) => { if (++times > 1) throw new Error('full'); set(t); };
  await h.add(s.code().text);
  assert.deepEqual([h.list.length, times], [2, 1], 'one writing for all');

  // The secret is in the store alone.
  for (const d of [disk, phoneDisk]) assert.ok(![...d.cards.values(), ...d.data.values()].join().includes('private-0'), 'not with the events');
  assert.ok(phoneDisk.secret!.includes(SECRET));
  assert.ok(!JSON.stringify([phone.list, phone.on('2027-08-01', '2027-08-31')]).includes('private-0'), 'nor in what is shown');

  // An older Obsidian.
  const old = device(new Disk(), google, false);
  await old.refresh(true);
  assert.equal(old.able, false);
  await refused(old.add(WORK), 'store');
}

// ---------------------------------------------------------------- Obsidian's side

async function obsidian(): Promise<void> {
  const kept = new Map<string, string>(), secrets = new Map<string, string>();
  let locked = false;
  const secretStorage = { listSecrets: () => [...secrets.keys()], getSecret: (id: string) => (locked ? null : secrets.get(id) ?? null), setSecret: (id: string, t: string) => { if (!/^[a-z0-9-]+$/.test(id)) throw new Error('id'); secrets.set(id, t); } };
  const store = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => { kept.set(k, v); } };
  assert.equal(calendarSecrets({} as never, store), null, 'before 1.11.4');
  const mine = calendarSecrets({ secretStorage } as never, store)!;
  assert.deepEqual([mine.get(), kept.size], [null, 0], 'looking makes nothing');
  mine.set('x');
  assert.deepEqual([mine.get(), calendarSecrets({ secretStorage } as never, store)!.get()], ['x', 'x']);
  const other = new Map<string, string>(), next = calendarSecrets({ secretStorage } as never, { get: (k: string) => other.get(k) ?? null, set: (k: string, v: string) => { other.set(k, v); } })!;
  next.set('y');
  assert.equal(mine.get(), 'x', 'two vaults that share one store do not meet');
  locked = true;
  assert.throws(() => mine.get(), /not given/, 'there but not given is not deleted');
  locked = false; secrets.clear();
  assert.equal(mine.get(), null, 'deleted in the settings');

  const ask = calendarAsk(async (p) => ({ status: 200, arrayBuffer: new TextEncoder().encode(`${p.method} ${p.throw} 日`).buffer as ArrayBuffer }), () => new Promise(() => {}));
  assert.deepEqual(await ask(WORK), { status: 200, text: 'GET false 日' });
  await assert.rejects(calendarAsk(() => new Promise(() => {}), async () => {})(WORK), /no answer/, 'it does not wait for ever');
}

// ---------------------------------------------------------------- the words

const now = new Date(2027, 7, 10, 12, 0), ago = (min: number): number => now.getTime() - min * 60_000;
assert.deepEqual([0, 1, 5, 59, 61, 60 * 20, 60 * 24 * 40, 60 * 24 * 400, -5].map((m) => agoWords(ago(m), now)),
  ['just now', '1 minute ago', '5 minutes ago', '59 minutes ago', 'at 10:59', 'at yesterday 16:00', 'at 1 Jul 12:00', 'at 6 Jul 2026 12:00', 'at 12:05']);
assert.equal(atWords(ago(60 * 18), now), 'yesterday 18:00');
const state = { id: 'a', name: 'Work', colour: '#4a80d9', on: true, of: 'work%40example.com', readAt: ago(5), events: 214, unread: 0, trouble: null, reading: false, lost: false };
assert.equal(stateWords(state, now), 'Read 5 minutes ago · 214 events');
assert.equal(stateWords({ ...state, events: 1, unread: 2, changedAt: ago(5) }, now), 'Read 5 minutes ago · 1 event · 2 could not be read · last change seen 11:55');
assert.equal(stateWords({ ...state, readAt: 0, trouble: 'unreached' }, now), 'Not reached.');

void run().then(obsidian).then(() => console.log('calendar source: ok'), (e: unknown) => { console.error(e); process.exit(1); });
