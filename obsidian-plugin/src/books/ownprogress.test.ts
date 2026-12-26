// The one file Forma writes beside the books (books/ownprogress.ts, obsidian/books.ts, obsidian/booktab.ts;
// docs/design/read-books.md §5 and §15): what is in it, when it is written, and that nothing else in the folder is touched.
// Made-up folders only. Run with `npm test`.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ownProgressFile } from '../obsidian/books';
import { type BookSetup, bookReadings, bookShelf, ownBookProgress } from '../obsidian/booktab';
import { makeBook, page } from './book.samples';
import { md5 } from './md5';
import { Away, type OwnFile, type OwnReading, OwnProgress, computerName, deviceId, isOwnFile, ownFileName, readingOf, withReading } from './ownprogress';
import { type Chapter, endsWith, lastChapter } from './percent';
import { parseProgress } from './progressfile';

const A = 'a'.repeat(32), B = 'b'.repeat(32), NOW = Date.parse('2026-12-26T12:00:00Z'), MIN = 60_000, DAY = 24 * 60 * MIN;
const tiny = makeBook({ files: { 'c1.xhtml': page(`<p>${'The keeper walked. '.repeat(50)}</p>`) } });
const reading = (more: Partial<OwnReading> = {}): OwnReading => ({ md5: A, title: '書', author: null, percent: 45, fraction: 0.4512, at: NOW - MIN, finished: false, href: 'OPS/c3.xhtml', spine: 3, progression: 0.42, ...more });
const written = (now: string | null, r: OwnReading, device: string | null = 'PC', clock = NOW): string => {
  const c = withReading(now, r, device, clock);
  assert.ok(c, 'something is written');
  return c.text;
};
type Json = Record<string, unknown> & { books: Record<string, unknown>[] };
const json = (text: string): Json => JSON.parse(text) as Json;
const tick = (): Promise<void> => new Promise((r) => { setTimeout(r, 0); });

void (async () => {
  // ---------------------------------------------------------------- what is in the file
  const first = written(null, reading());
  assert.deepEqual(json(first), {
    format: 'reading-app-progress', version: 1, device: 'PC',
    books: [{ md5: A, title: '書', author: null, percent: 45, fraction: 0.4512, lastRead: '2026-12-26T11:59:00.000Z', finished: false, href: 'OPS/c3.xhtml', spine: 3, progression: 0.42 }],
  });
  assert.deepEqual(parseProgress(first, 'f', NOW)?.[0], { ...reading(), file: 'f', device: 'PC' }, 'read back, it says the same to the millisecond');
  assert.equal('device' in json(written(null, reading(), null)), false);
  assert.equal(withReading(first, reading(), 'PC', NOW), null, 'nothing new: nothing is written');

  const both = written(first, reading({ md5: B, title: 'Other' }));
  assert.deepEqual(json(both).books.map((b) => b.md5), [B, A], 'the other book stays');
  assert.equal(withReading(both, reading(), 'PC', NOW), null);
  assert.equal(json(written(both, reading({ at: NOW, percent: 20 }))).books.find((b) => b.md5 === A)?.percent, 20, 'the last reading, not the furthest');
  assert.equal(withReading(both, reading({ at: NOW - DAY }), 'PC', NOW), null, 'what is there is later');
  { // what a later Forma may add stays; a later format is not touched
    const more = JSON.stringify({ ...json(both), extra: 1, books: json(both).books.map((b) => ({ ...b, colour: 'red' })) });
    const got = json(written(more, reading({ at: NOW })));
    assert.deepEqual([got.extra, got.books.map((b) => b.colour)], [1, ['red', 'red']]);
    assert.equal(withReading(JSON.stringify({ ...json(both), version: 2 }), reading({ at: NOW }), 'PC', NOW), null);
  }
  for (const bad of ['', '{"format":"reading-app-pro', '\0\0\0\0', 'null', '[]', '{"format":"other","version":1,"books":[]}']) {
    assert.deepEqual(withReading(bad, reading(), 'PC', NOW), { text: first, aside: true }, `not one of ours: ${JSON.stringify(bad)}`);
  }
  { // written while the clock was years ahead: the next reading counts; the other book's time is left as it is (it may be the clock of now that is wrong)
    const ahead = written(written(null, reading({ at: NOW + 900 * DAY }), 'PC', NOW + 900 * DAY), reading({ md5: B, at: NOW + 900 * DAY }), 'PC', NOW + 900 * DAY);
    assert.deepEqual(json(written(ahead, reading({ at: NOW }))).books.map((b) => [b.md5, b.lastRead]), [[A, '2026-12-26T12:00:00.000Z'], [B, new Date(NOW + 900 * DAY).toISOString()]]);
  }

  // …and one that was a few minutes ahead
  assert.equal(json(written(written(null, reading({ at: NOW + 4 * MIN })), reading({ at: NOW - 1, percent: 50 }))).books[0].percent, 50, 'a page turned after the clock was set right counts');
  assert.equal(withReading(null, reading({ at: NOW + DAY }), 'PC', NOW), null, 'no time to come is written');

  // ---------------------------------------------------------------- how far a book is read
  const chapter = (path: string, chars: number, heading = '', linear = true): Chapter => ({ path, spine: Number(/\d+/.exec(path)?.[0] ?? 1), linear, chars, heading });
  const chapters = [chapter('c1', 100), chapter('c2', 100), chapter('c3', 0), chapter('c4', 50, 'References')];
  const book = { title: 'T', author: 'X、Y', chapters };
  assert.deepEqual(readingOf(book, A, { href: 'c2', spine: 2, progression: 0.5, at: 7, finished: true }, 'file'), { md5: A, title: 'T', author: 'X、Y', percent: 75, fraction: 0.75, at: 7, finished: true, href: 'c2', spine: 2, progression: 0.5 });
  const nameless = readingOf({ title: '', author: '', chapters: [chapter('p1', 0), chapter('p2', 0)] }, A, { href: 'p2', spine: 2, progression: 0, at: 7 }, `${'x'.repeat(299)}😀`);
  assert.deepEqual([nameless.title, nameless.author, nameless.percent, nameless.finished], [`${'x'.repeat(299)}\ufffd`, null, 50, false], 'only pictures and no title; no half a character');
  assert.deepEqual([0, 1, 2, 3].map((i) => endsWith(chapters, i)), [false, true, true, false], 'after it only an empty page and the sources; where those are looked at from tells whether they are an end');
  assert.deepEqual([0, 1].map((i) => endsWith([chapter('p1', 0), chapter('p2', 0)], i)), [false, true], 'a book of pictures');
  assert.equal(endsWith([chapter('c1', 9), chapter('n2', 9, '', false)], 1), false, 'a note that pops up is not the end');
  const comic = [chapter('p1', 0), chapter('p2', 40), ...Array.from({ length: 200 }, (_, i) => chapter(`p${i + 3}`, 0))];
  assert.deepEqual([lastChapter(comic), endsWith(comic, 1), endsWith(comic, 100), endsWith(comic, 201)], [201, false, false, true], 'a comic with a page of words in front ends with its last picture');
  const credits = [chapter('p1', 0), chapter('p2', 60), chapter('p3', 50, 'Copyright'), ...Array.from({ length: 200 }, (_, i) => chapter(`p${i + 4}`, 0))];
  assert.deepEqual([lastChapter(credits), endsWith(credits, 1), endsWith(credits, 2), endsWith(credits, 202)], [202, false, false, true], 'also with its copyright page there');
  const plates = [chapter('p0', 0), ...Array.from({ length: 10 }, (_, i) => [chapter(`p${2 * i + 1}`, 0), chapter(`c${2 * i + 2}`, 9000)]).flat(), chapter('c21', 900, 'References'), chapter('p22', 0)];
  assert.deepEqual([lastChapter(plates), endsWith(plates, 19), endsWith(plates, 20)], [20, false, true], 'a novel with a picture before each chapter, and one after its sources');
  assert.equal(lastChapter([...chapters, chapter('c5', 0), chapter('c6', 0)]), 1, 'pictures after the sources of a book of words');
  assert.deepEqual([lastChapter([chapter('n1', 9, '', false)]), lastChapter([])], [-1, -1]);

  // ---------------------------------------------------------------- the id
  const kept = new Map<string, string>(), store = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => { kept.set(k, v); } };
  let made = 0;
  const make = (): string => `id-number-${++made}`;
  assert.deepEqual([deviceId(store, 'PC', make), deviceId(store, 'PC', make)], ['id-number-1', 'id-number-1'], 'made once');
  assert.deepEqual([deviceId(store, 'LAPTOP', make), deviceId(store, 'PC', make)], ['id-number-2', 'id-number-1'], 'all of Obsidian copied to another computer: it takes an id of its own');
  assert.equal(deviceId(store, 'constructor', make), 'id-number-3');
  assert.deepEqual(['MacBook.local', 'macbook.lan', 'DESKTOP-1', ''].map(computerName), ['MacBook', 'macbook', 'DESKTOP-1', ''], 'the network is no part of its name');
  assert.equal(deviceId(store, 'pc', make), 'id-number-1');
  kept.set('forma-reading-id', '{"PC":"../../x"}');
  assert.equal(deviceId(store, 'PC', make), 'id-number-4', 'nothing that is no id gets into a path');
  assert.deepEqual([deviceId({ get: () => null, set: () => {} }, 'PC', make), deviceId({ get: () => null, set: () => { throw new Error('full'); } }, 'PC', make)], [null, null], 'it cannot be kept: no file, rather than a new one each time');
  assert.deepEqual([isOwnFile(ownFileName('abc'), 'abc'), isOwnFile('progress-forma-abc.sync-conflict-1.json', 'abc'), isOwnFile('progress-forma-abd.json', 'abc'), isOwnFile('progress-phone.json', 'abc')], [true, true, false, false]);

  // ---------------------------------------------------------------- when it is written
  {
    let text: string | null = null, broken = 0, writes = 0, clock = 0, aside = 0;
    const timers = new Set<{ run: () => void; at: number }>(), told: string[] = [];
    const file: OwnFile = {
      path: 'own',
      read: async () => { await tick(); return text; },
      write: async (t) => { await tick(); if (broken > 0) { broken--; throw new Error('in use'); } writes++; text = t; },
      putAside: async () => { aside++; text = null; },
    };
    const own = new OwnProgress({
      file: async (path) => { if (path === 'locked') throw new Error('read only'); return path === 'nowhere' ? null : file; }, device: 'PC', now: () => NOW, failed: (why) => { told.push(why); },
      later: (run, ms) => { const t = { run, at: clock + ms }; timers.add(t); return () => { timers.delete(t); }; },
    });
    const pass = async (ms: number): Promise<void> => {
      clock += ms;
      for (const t of [...timers]) if (t.at <= clock) { timers.delete(t); t.run(); }
      await Promise.all((own as unknown as { books: Map<string, Promise<void>> }).books.values());
    };
    for (let i = 0; i < 10; i++) { own.save('b', reading({ at: NOW - 100 + i, percent: i })); await pass(1000); }
    assert.equal(writes, 0, 'not while pages are turned');
    await pass(5000);
    assert.deepEqual([writes, json(text!).books[0].percent], [1, 9], 'once, after five quiet seconds');
    own.save('b', reading({ at: NOW - 200, percent: 1 }));
    await pass(5000);
    assert.equal(writes, 1);

    // two books in one moment, and the tab closes: one after the other, neither is lost
    own.save('b', reading({ at: NOW, percent: 50 }));
    own.save('b', reading({ md5: B, at: NOW, percent: 60 }));
    own.flush();
    own.save('b', reading({ at: NOW, percent: 51 }));
    await own.settled();
    assert.deepEqual([writes, Object.fromEntries(json(text!).books.map((b) => [b.md5, b.percent]))], [3, { [A]: 51, [B]: 60 }], 'a place that is passed before its turn is not written');

    // the file is held by another program for a long time
    broken = 3;
    own.save('b', reading({ at: NOW, percent: 52 }));
    await pass(5000);
    for (let i = 0; i < 5; i++) { own.flush(); await pass(1000); } // (going from window to window)
    assert.equal(broken, 2, 'it is not tried at every turn');
    assert.equal(json(text!).books.find((b) => b.md5 === A)?.percent, 51);
    await pass(25_000);
    assert.deepEqual(told, [], 'tried again, and nobody is troubled');
    await pass(60_000);
    assert.deepEqual(told, ['in use'], 'then told, once');
    await pass(120_000);
    assert.deepEqual([json(text!).books[0].percent, told.length], [52, 1], 'and written as soon as it can be');

    broken = 1;
    own.save('b', reading({ at: NOW, percent: 56 }));
    await pass(5000);
    clock += 30_000;
    for (const t of [...timers]) if (t.at <= clock) { timers.delete(t); t.run(); }
    own.save('b', reading({ at: NOW, percent: 57 })); // (a page turned while it is written at last)
    await Promise.all((own as unknown as { books: Map<string, Promise<void>> }).books.values());
    await pass(5000);
    assert.equal(json(text!).books[0].percent, 57);

    broken = 3;
    for (const md5 of [A, B, 'c'.repeat(32)]) own.save('b', reading({ md5, at: NOW, percent: 58 }));
    await pass(5000);
    await pass(30_000);
    assert.deepEqual([json(text!).books.map((b) => b.percent), told.length], [[58, 58, 58], 1], 'three books wait, and none is lost');

    broken = 1;
    own.save('b', reading({ at: NOW, percent: 53 }));
    await pass(5000);
    await own.settled();
    assert.equal(json(text!).books.find((b) => b.md5 === A)?.percent, 53, 'Forma closes: tried once more at once');
    own.save('b', reading({ at: NOW + DAY, percent: 54 }));
    own.save('b', reading({ at: NOW, percent: 55 }));
    await own.settled();
    assert.equal(json(text!).books[0].percent, 55, 'the clock is set right while something waits');

    broken = 1;
    own.save('b', reading({ at: NOW, percent: 59 }));
    own.flush();
    await own.settled();
    assert.equal(json(text!).books.find((b) => b.md5 === A)?.percent, 59, 'it was being written as Forma closed, and failed: once more');

    // one book's folder is locked: the others are written as ever
    own.save('locked', reading({ md5: 'd'.repeat(32), at: NOW }));
    await pass(5000);
    own.save('b', reading({ at: NOW, percent: 61 }));
    own.flush();
    await Promise.all((own as unknown as { books: Map<string, Promise<void>> }).books.values());
    assert.equal(json(text!).books.find((b) => b.md5 === A)?.percent, 61);
    own.save('b', reading({ at: NOW, percent: 62 }));
    await pass(5000);
    assert.equal(json(text!).books.find((b) => b.md5 === A)?.percent, 62);

    writes = 5;
    own.save('nowhere', reading({ at: NOW }));
    await own.settled();
    assert.deepEqual([writes, aside], [5, 0], 'no folder: only this device keeps it');
    text = '{"half';
    own.save('b', reading({ at: NOW }));
    await own.settled();
    assert.deepEqual([aside, json(text).books.length], [1, 1], 'a damaged file is put away, not written over');
  }
  { // the plugin is turned off (an update): what waits is tried, and then nothing more, as the next one writes the same file
    let tries = 0;
    const timers = new Set<number>(), own = new OwnProgress({ file: async () => { tries++; throw new Error('in use'); }, device: null, now: () => NOW, failed: () => { assert.fail('told'); }, later: (_run, ms) => { timers.add(ms); return () => { timers.delete(ms); }; } });
    own.save('b', reading());
    await own.close();
    const left = [...timers].filter((ms) => ms !== 3000);
    own.save('b', reading());
    assert.deepEqual([tries, left, [...timers].filter((ms) => ms !== 3000)], [2, [], []]);
  }
  { // read on while a write that fails is going on, and the tab is left: the later page is the one that is tried again
    let broken = 2, text: string | null = null;
    const file: OwnFile = { path: 'own', read: async () => text, write: async (t) => { await tick(); if (broken > 0) { broken--; throw new Error('in use'); } text = t; }, putAside: async () => {} };
    const own = new OwnProgress({ file: async () => file, device: null, now: () => NOW, failed: () => {}, later: () => () => {} });
    own.save('b', reading({ at: NOW - 9, percent: 10 }));
    own.flush();
    await tick();
    own.save('b', reading({ at: NOW - 5, percent: 20 }));
    own.flush();
    await Promise.all((own as unknown as { books: Map<string, Promise<void>> }).books.values());
    await own.settled();
    assert.equal(json(text!).books[0].percent, 20);
  }
  { // the folder is away for a while: tried again each time, and nobody is troubled
    let away = 5, text: string | null = null;
    const waits: number[] = [], runs: (() => void)[] = [];
    const file: OwnFile = { path: 'own', read: async () => text, write: async (t) => { text = t; }, putAside: async () => {} };
    const own = new OwnProgress({ file: async () => { if (away-- > 0) throw new Away(); return file; }, device: null, now: () => NOW, failed: () => { assert.fail('told'); }, later: (run, ms) => { waits.push(ms); runs.push(run); return () => {}; } });
    own.save('b', reading({ percent: 20 }));
    while (runs.length > 0) { runs.shift()!(); await tick(); }
    assert.deepEqual([json(text!).books[0].percent, waits], [20, [5000, 30_000, 60_000, 120_000, 240_000, 300_000]]);
    // for very long (the setting may be wrong): told once
    const told: string[] = [], never = new OwnProgress({ file: async () => { throw new Away(); }, device: null, now: () => NOW, failed: (why) => { told.push(why); }, later: (run) => { runs.push(run); return () => {}; } });
    never.save('b', reading({ percent: 20 }));
    for (let i = 0; i < 30; i++) { runs.shift()!(); await tick(); if (i === 9) assert.deepEqual(told, []); }
    assert.equal(told.length, 1);
    // a folder that has no .reading yet is no fault
    const yet = new OwnProgress({ file: async () => { throw new Away(false); }, device: null, now: () => NOW, failed: () => { assert.fail('told'); }, later: (run) => { runs.push(run); return () => {}; } });
    runs.length = 0;
    yet.save('b', reading({ percent: 20 }));
    for (let i = 0; i < 30; i++) { runs.shift()!(); await tick(); }
  }
  { // Forma closes while a drive does not answer: what failed on another one is tried once more all the same
    let tries = 0, end = (): void => {};
    const own = new OwnProgress({ file: (path) => (path === 'far' ? new Promise(() => {}) : tick().then(() => { tries++; throw new Error('in use'); })), device: null, now: () => NOW, failed: () => {}, later: (run, ms) => { if (ms === 3000) end = run; return () => {}; } });
    own.save('far', reading({ md5: B }));
    own.save('near', reading());
    own.flush();
    const closed = own.close();
    for (let i = 0; i < 5; i++) await tick();
    assert.equal(tries, 2);
    end();
    await closed;
  }
  { // the clock was four minutes ahead and is set right; the write after that waits until the wrong time has passed
    let text: string | null = written(null, reading({ at: NOW + 4 * MIN, percent: 50 })), now = NOW + MIN, busy = true;
    const file: OwnFile = { path: 'own', read: async () => text, write: async (t) => { if (busy) throw new Error('in use'); text = t; }, putAside: async () => {} };
    const own = new OwnProgress({ file: async () => file, device: 'PC', now: () => now, failed: () => {}, later: () => () => {} });
    own.save('b', reading({ at: now, percent: 60 }));
    own.flush();
    await tick();
    busy = false;
    now = NOW + 6 * MIN;
    void own.settled();
    await tick();
    assert.equal(json(text!).books[0].percent, 60);
    // …but a copy of the book that was read on in between, and written, is later
    busy = true;
    own.save('b', reading({ at: now, percent: 70 }));
    own.flush();
    await tick();
    busy = false;
    now += MIN;
    own.save('copy', reading({ at: now, percent: 80 }));
    own.flush();
    await tick();
    void own.settled();
    await tick();
    assert.equal(json(text!).books[0].percent, 80);
  }
  { // the same book also lies outside the folder that is kept in step, and is opened there
    let text: string | null = null, away = true;
    const file: OwnFile = { path: 'own', read: async () => text, write: async (t) => { if (away) throw new Error('in use'); text = t; }, putAside: async () => {} };
    const own = new OwnProgress({ file: async (path) => (path === 'copy' ? null : file), device: null, now: () => NOW, failed: () => {}, later: () => () => {} });
    own.save('b', reading({ percent: 20 }));
    own.flush();
    await tick();
    own.save('copy', reading({ percent: 20 }));
    own.flush();
    await tick();
    away = false;
    void own.settled();
    await tick();
    assert.equal(json(text!).books[0].percent, 20);
  }
  { // the tab is closed while the first write is still kept waiting: that is one failure, not three
    const waits: number[] = [];
    const own = new OwnProgress({ file: async () => { await tick(); throw new Error('in use'); }, device: null, now: () => NOW, failed: () => { assert.fail('told'); }, later: (_run, ms) => { waits.push(ms); return () => {}; } });
    own.save('b', reading());
    own.flush();
    own.flush();
    await new Promise<void>((r) => { setImmediate(r); });
    own.flush();
    await Promise.all((own as unknown as { books: Map<string, Promise<void>> }).books.values());
    assert.deepEqual(waits, [5000, 30_000]);
  }
  { // a drive that never answers holds up only the books on it
    let text: string | null = null;
    const near: OwnFile = { path: 'near', read: async () => text, write: async (t) => { text = t; }, putAside: async () => {} };
    const far: OwnFile = { ...near, path: 'far', read: () => new Promise(() => {}) };
    const own = new OwnProgress({ file: async (path) => (path === 'far' ? far : near), device: null, now: () => NOW, failed: () => {}, later: () => () => {} });
    own.save('far', reading({ md5: B }));
    own.flush();
    await tick();
    own.save('near', reading({ percent: 20 }));
    own.flush();
    await tick();
    assert.deepEqual(json(text!).books.map((b) => b.percent), [20]);
  }
  { // a disk that never answers does not keep Forma from closing
    const own = new OwnProgress({ file: () => new Promise(() => {}), device: null, now: () => NOW, failed: () => {}, later: (run, ms) => { const t = setTimeout(run, ms / 100); return () => { clearTimeout(t); }; } });
    own.save('b', reading());
    await own.settled();
  }

  // ---------------------------------------------------------------- on a real disk
  const top = fs.mkdtempSync(join(tmpdir(), 'forma-own-'));
  try {
    const folder = `${top}/Books/.reading`, node = { req: (n: string): unknown => (n === 'fs' ? fs : n === 'os' ? { hostname: () => 'PC' } : null), os: 'linux' };
    fs.mkdirSync(folder, { recursive: true });
    const phone = JSON.stringify({ format: 'reading-app-progress', version: 1, device: 'Pixel', books: [{ md5: A, title: '書', percent: 45, lastRead: '2026-12-25T10:00:00Z', href: 'c1', progression: 0.1 }] });
    const others = { 'progress-phone.json': phone, 'progress-kindle.json': '{"half', 'marks-x.json': '{}', '.syncthing.progress-phone.json.tmp': 'x' };
    for (const [n, t] of Object.entries(others)) fs.writeFileSync(join(folder, n), t);
    fs.writeFileSync(`${top}/Books/a.epub`, 'the book');
    fs.mkdirSync(`${top}/Books/a.sdr`);
    const untouched = (): void => {
      for (const [n, t] of Object.entries(others)) assert.equal(fs.readFileSync(join(folder, n), 'utf8'), t, `${n} is as it was`);
      assert.deepEqual([fs.readFileSync(`${top}/Books/a.epub`, 'utf8'), fs.readdirSync(`${top}/Books/a.sdr`)], ['the book', []]);
    };

    const waits: number[] = [], wait = async (ms: number): Promise<void> => { waits.push(ms); };
    const file = ownProgressFile(node, folder, 'some-id-1', wait)!;
    assert.equal(await file.read(), null);
    await file.write('one');
    await file.write('two');
    assert.equal(await file.read(), 'two', 'over what was there');
    await file.putAside();
    assert.deepEqual(fs.readdirSync(folder).sort(), [...Object.keys(others), 'forma-some-id-1-damaged.txt'].sort(), 'and no half file is left');
    untouched();
    fs.unlinkSync(`${folder}/forma-some-id-1-damaged.txt`);

    // Another program is in the way for a moment, or for good.
    const held = (times: number, code: string): unknown => ({ promises: { ...fs.promises, open: fs.promises.open, rename: async (a: string, b: string) => { if (times-- > 0) throw Object.assign(new Error(code), { code }); await fs.promises.rename(a, b); } } });
    await ownProgressFile({ req: () => held(2, 'EPERM'), os: 'win32' }, folder, 'some-id-1', wait)!.write('three');
    assert.deepEqual([await file.read(), waits.length], ['three', 2]);
    await assert.rejects(ownProgressFile({ req: () => held(99, 'EBUSY'), os: 'win32' }, folder, 'some-id-1', wait)!.write('four'), /EBUSY/);
    await assert.rejects(ownProgressFile({ req: () => held(99, 'ENOSPC'), os: 'win32' }, folder, 'some-id-1', wait)!.write('four'), /ENOSPC/);
    assert.deepEqual([await file.read(), fs.existsSync(`${folder}/forma-some-id-1.tmp`)], ['three', false], 'the old one is whole');
    let busy = 1;
    const slow = { promises: { ...fs.promises, readFile: async (p: string, as: 'utf8') => { if (busy-- > 0) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return fs.promises.readFile(p, as); },
      open: async (p: string, how: string) => { const f = await fs.promises.open(p, how); f.sync = async () => { throw new Error('EINVAL'); }; return f; } } };
    const share = ownProgressFile({ req: () => slow, os: 'win32' }, folder, 'some-id-1', wait)!;
    assert.equal(await share.read(), 'three', 'held for a moment while it is read');
    await share.write('five');
    assert.equal(await share.read(), 'five', 'a drive that cannot say when it is written');

    // Forma was updated while the one before still writes: its half file is left alone. One left by a crash is not in the way.
    const half = `${folder}/forma-some-id-1.tmp`;
    fs.writeFileSync(half, 'ha');
    await assert.rejects(share.write('six'), /EEXIST/);
    assert.deepEqual([fs.readFileSync(half, 'utf8'), await share.read()], ['ha', 'five']);
    const old = new Date(Date.now() - 2 * MIN);
    fs.utimesSync(half, old, old);
    await share.write('six');
    assert.deepEqual([fs.existsSync(half), await share.read()], [false, 'six']);
    fs.unlinkSync(`${folder}/${ownFileName('some-id-1')}`);
    assert.equal(ownProgressFile({ req: null, os: null }, folder, 'x', wait), null, 'a phone writes none');

    // As the tab does it: a book in the vault, whose top is [top].
    const memory = new Map<string, string>();
    const adapter = {
      exists: async (p: string) => fs.existsSync(join(top, p)), list: async (p: string) => ({ files: fs.readdirSync(join(top, p)).map((n) => `${p}/${n}`), folders: [] }),
      stat: async (p: string) => fs.statSync(join(top, p)), read: async (p: string) => fs.readFileSync(join(top, p), 'utf8'), getFullPath: (p: string) => join(top, p),
    };
    const app = { vault: { adapter } } as unknown as Parameters<typeof bookReadings>[0];
    let books = '';
    const setup: Pick<BookSetup, 'kept' | 'folder' | 'notice'> = { kept: { get: (k) => memory.get(k) ?? null, set: (k, v) => { memory.set(k, v); } }, folder: () => books, notice: (m) => { assert.fail(m); } };
    (globalThis as { window?: unknown }).window ??= globalThis;
    const own = ownBookProgress(app, setup, node);
    own.progress.save('Books/Novels/a.epub', reading());
    await own.progress.settled();
    const name = ownFileName(own.id()!);
    assert.deepEqual(fs.readdirSync(folder).sort(), [...Object.keys(others), name].sort());
    untouched();
    const said = async (id: string | null): Promise<string[]> => (await bookReadings(app, node, 'Books/a.epub', '', A, NOW, id)).map((p) => `${p.device} ${p.percent}`);
    assert.deepEqual([await said(own.id()), await said('another-id')], [['Pixel 45'], ['PC 45', 'Pixel 45']], 'this computer passes over its own file, another one reads it');

    // Nor does the card of the book on the space take its own file for another device (books/shelf.ts).
    const seen: string[][] = [], shelf = bookShelf({ vault: { adapter, getAbstractFileByPath: () => ({ stat: { mtime: 1, size: tiny.length } }) } } as unknown as Parameters<typeof bookShelf>[0], { readBytes: async () => tiny }, { ...setup, own }, false, node);
    own.progress.save('Books/tiny.epub', reading({ md5: md5(tiny), percent: 70, href: 'OPS/c1.xhtml', spine: 1, progression: 0.7 }));
    await own.progress.settled();
    // (The cover does not wait for the progress files.)
    await shelf.cover('Books/tiny.epub');
    await new Promise((r) => { setTimeout(r, 100); });
    seen.push([shelf.look('Books/tiny.epub')!.badge]);
    memory.clear(); // (now it is another device's)
    shelf.refresh();
    for (let i = 0; i < 40 && shelf.look('Books/tiny.epub')!.badge === ''; i++) await new Promise((r) => { setTimeout(r, 50); });
    seen.push([shelf.look('Books/tiny.epub')!.badge.split(' ')[0]]);
    assert.deepEqual(seen, [[''], ['70%']]);
    memory.set('forma-reading-id', JSON.stringify({ pc: name.slice('progress-forma-'.length, -'.json'.length) }));
    assert.equal(ownFileName(own.id()!), name);

    // A second computer (what it keeps is its own) writes another file.
    const second = ownBookProgress(app, { ...setup, kept: { get: () => memory.get('2') ?? null, set: (_k, v) => { memory.set('2', v); } } }, node);
    second.progress.save('Books/a.epub', reading({ at: NOW, percent: 70 }));
    await second.progress.settled();
    assert.deepEqual(await said(own.id()), ['PC 70', 'Pixel 45']);

    // The Books folder, a whole path; and no folder at all: none is made.
    books = `${top}/Books`;
    own.progress.save('Elsewhere/a.epub', reading({ md5: B }));
    await own.progress.settled();
    assert.equal(json(fs.readFileSync(join(folder, name), 'utf8')).books.length, 3);
    books = '';
    own.progress.save('Nowhere/a.epub', reading({ md5: 'c'.repeat(32) }));
    await own.progress.settled();
    assert.deepEqual([fs.readdirSync(top), json(fs.readFileSync(join(folder, name), 'utf8')).books.length], [['Books'], 3]);
    untouched();
  } finally { fs.rmSync(top, { recursive: true }); }
  console.log('books: own progress file ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
