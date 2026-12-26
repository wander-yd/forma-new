// This device's highlights on their way to its file (books/ownmarks.ts, obsidian/books.ts, obsidian/booktab.ts;
// docs/design/read-highlights.md §4): that none is lost, when they are written, where, and that nothing else is touched.
// Made-up folders only. Run with `npm test`.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ownMarksFile } from '../obsidian/books';
import { type BookSetup, type OwnBookProgress, bookReadings, ownBookProgress } from '../obsidian/booktab';
import { makeBook, page } from './book.samples';
import { openBook } from './epub';
import { MarkFinder } from './markplace';
import { type Mark, newMark, ownMarksName, parseMarks, withMarks } from './marks';
import { BookMarks, Moved, OwnMarks, type OwnMarksHost } from './ownmarks';
import { Away, type OwnFile, ownFileName } from './ownprogress';
import type { Progress } from './progressfile';

const A = 'a'.repeat(32), NOW = Date.parse('2026-12-26T12:00:00Z'), ID = 'my-own-id';
const book = { md5: A, title: 'T', author: 'X' };
const tick = (): Promise<void> => new Promise((r) => { setTimeout(r, 0); });
const mark = (n: number, words = `words ${n}`, at = NOW): Mark => newMark(`mark-number-${n}`, { href: 'c1', spine: 1, progression: 0, text: words, before: '', after: '' }, { colour: 'yellow', note: '', chapter: null }, at, [], { file: ownMarksName(ID), device: 'PC' });
const idsIn = (text: string | null): string[] => (text === null ? [] : parseMarks(text, 'f', A)!.map((m) => m.id.slice(12)));

/** A host without a disk: [state] is what its one file has, and how it fares. */
function bench(kept = new Map<string, string>()): { host: OwnMarksHost; state: { text: string | null; broken: number; writes: number; aside: number; away: boolean; full: boolean; gone: string }; told: string[]; pass(ms: number): Promise<void>; kept: Map<string, string>; waits: number[] } {
  const state = { text: null as string | null, broken: 0, writes: 0, aside: 0, away: false, full: false, gone: '' }, told: string[] = [], waits: number[] = [];
  const timers = new Set<{ run: () => void; at: number }>();
  let clock = 0;
  const file: OwnFile = {
    path: 'own',
    read: async () => { await tick(); return state.text; },
    write: async (t) => { await tick(); if (state.broken > 0) { state.broken--; throw new Error('in use'); } state.writes++; state.text = t; },
    putAside: async () => { state.aside++; state.text = null; },
  };
  return {
    state, told, kept, waits,
    async pass(ms) {
      clock += ms;
      for (const t of [...timers]) if (t.at <= clock) { timers.delete(t); t.run(); }
      for (let i = 0; i < 10; i++) await tick();
    },
    host: {
      kept: { get: (k) => kept.get(k) ?? null, set: (k, v) => { if (state.full) throw new Error('full'); kept.set(k, v); } },
      id: () => ID, device: 'PC', now: () => NOW,
      read: async () => { const all = state.text === null ? [] : parseMarks(state.text, ownMarksName(ID), A); return { marks: all ?? [], own: all, file: 'own' }; },
      gone: async (path) => state.gone === path,
      file: async (path) => { if (state.gone === path) throw new Moved(); if (state.away) throw new Away(); if (path === 'locked') throw new Error('read only'); return file; },
      later: (run, ms) => { const t = { run, at: clock + ms }; waits.push(ms); timers.add(t); return () => { timers.delete(t); }; },
      failed: (why, safe) => { told.push(`${why} ${safe}`); }, damaged: () => { told.push('damaged'); },
    },
  };
}

void (async () => {
  { // when they are written
    const b = bench(), own = new OwnMarks(b.host);
    own.save('b', book, [mark(1)]);
    own.save('b', book, [mark(2)]);
    assert.equal((JSON.parse(b.kept.get('forma-marks-waiting')!) as { marks: unknown[] }[])[0].marks.length, 2, 'kept on the device at once');
    assert.deepEqual((await own.read('b', book)).marks.map((m) => m.id.slice(12)), ['1', '2', '1', '2'], 'and known before they are in the file');
    await b.pass(1000);
    assert.deepEqual([b.state.writes, idsIn(b.state.text), b.kept.get('forma-marks-waiting')], [1, ['1', '2'], '[]'], 'one write, and then nothing waits');
    own.save('b', book, []);
    await b.pass(9e6);
    assert.equal(b.state.writes, 1);

    // one is made while another is written
    own.save('b', book, [mark(3)]);
    own.flush();
    await tick();
    own.save('b', book, [mark(4)]);
    own.flush();
    await b.pass(0);
    await b.pass(1000);
    assert.deepEqual(idsIn(b.state.text), ['1', '2', '3', '4']);

    // another program has the file open for long
    b.state.broken = 3;
    own.save('b', book, [mark(5)]);
    await b.pass(1000);
    own.flush();
    await b.pass(0);
    assert.equal(b.state.broken, 2, 'it is not tried at every turn');
    own.save('b', book, [mark(6)]);
    await b.pass(30_000);
    assert.deepEqual(b.told, []);
    await b.pass(60_000);
    assert.deepEqual(b.told, ['in use true'], 'told once, and that they are kept');
    await b.pass(120_000);
    assert.deepEqual([idsIn(b.state.text), b.told.length], [['1', '2', '3', '4', '5', '6'], 1]);

    // a book in a folder that is locked holds up no other
    own.save('locked', { ...book, md5: 'c'.repeat(32) }, [mark(1)]);
    await b.pass(1000);
    own.save('b', book, [mark(7)]);
    await b.pass(1000);
    assert.equal(idsIn(b.state.text).length, 7);
  }
  { // Forma closes before they are in the file: the next time they are written
    const kept = new Map<string, string>(), b = bench(kept);
    b.state.away = true;
    const own = new OwnMarks(b.host);
    own.save('b', book, [mark(1)]);
    await own.close();
    own.save('b', book, [mark(2)]);
    assert.deepEqual([b.told, b.state.writes], [[], 0]);
    const c = bench(kept), next = new OwnMarks(c.host);
    assert.deepEqual((await next.read('b', book)).marks.map((m) => m.id.slice(12)).slice(0, 2), ['1', '2'], 'known from the start');
    next.start();
    await c.pass(1000);
    assert.deepEqual(idsIn(c.state.text), ['1', '2']);
    for (const odd of ['', '{', '7', '[null]', '[{"path":1}]', '{"a":1}']) { kept.set('forma-marks-waiting', odd); new OwnMarks(c.host).start(); }
  }
  { // Forma is updated while a slow drive is written to: what the new one keeps stays
    const kept = new Map<string, string>(), b = bench(kept), old = new OwnMarks(b.host);
    let go = (): void => {};
    const gate = new Promise<void>((r) => { go = r; }), file = await b.host.file('b', A);
    b.host.file = async () => ({ ...file, write: async (t) => { await gate; await file.write(t); } });
    old.save('b', book, [mark(1)]);
    void old.close();
    await tick();
    const next = new OwnMarks(bench(kept).host);
    next.save('b', book, [mark(2)]);
    go();
    for (let i = 0; i < 10; i++) await tick();
    assert.deepEqual([idsIn(b.state.text), (await new OwnMarks(bench(kept).host).read('b', book)).marks.map((m) => m.id.slice(12))], [['1'], ['2', '2']]);
  }
  { // quitting waits for it, also for what failed a moment ago
    const b = bench(), own = new OwnMarks(b.host);
    b.state.broken = 1;
    own.save('b', book, [mark(1)]);
    own.flush();
    await own.settled();
    assert.deepEqual(idsIn(b.state.text), ['1']);
    const slow = new OwnMarks({ ...b.host, file: () => new Promise(() => {}), later: (run, ms) => { const t = setTimeout(run, ms / 100); return () => { clearTimeout(t); }; } });
    slow.save('b', book, [mark(2)]);
    await slow.settled(); // (a disk that never answers)
  }
  { // nothing can be kept on the device: said so, when the file cannot be written either
    const b = bench(), own = new OwnMarks(b.host);
    b.state.full = true;
    b.state.broken = 9;
    own.save('b', book, [mark(1)]);
    for (const ms of [1000, 30_000, 60_000]) await b.pass(ms);
    assert.deepEqual(b.told, ['in use false']);
    // also when it was told before that others were kept, and when the folder is only away
    const c = bench(), later = new OwnMarks(c.host);
    c.state.broken = 3;
    later.save('b', book, [mark(1)]);
    for (const ms of [1000, 30_000, 60_000, 120_000]) await c.pass(ms);
    assert.deepEqual(c.told, ['in use true']);
    c.state.away = c.state.full = true;
    later.save('b', book, [mark(2)]);
    await c.pass(1000);
    assert.deepEqual(c.told.slice(1), ['the Books folder is not there now, or is empty false'], 'at once');
    // kept at first, then the device is full: nobody waits for the next try to be told
    const d = bench(), third = new OwnMarks(d.host);
    d.state.away = true;
    third.save('b', book, [mark(1)]);
    await d.pass(1000);
    assert.deepEqual(d.told, []);
    d.state.full = true;
    third.save('b', book, [mark(2)]);
    third.save('b', book, [mark(3)]);
    assert.equal(d.told.length, 1);
  }
  { // the folder is away for long: nobody is troubled
    const b = bench(), own = new OwnMarks(b.host);
    b.state.away = true;
    own.save('b', book, [mark(1)]);
    for (let i = 0; i < 8; i++) await b.pass(300_000);
    b.state.away = false;
    await b.pass(300_000);
    assert.deepEqual([b.told, idsIn(b.state.text)], [[], ['1']]);
    // for very long (the setting may be wrong): told once
    b.state.away = true;
    own.save('b', book, [mark(2)]);
    for (let i = 0; i < 30; i++) await b.pass(300_000);
    assert.deepEqual(b.told, ['the Books folder is not there now, or is empty true']);
  }
  { // on a Mac one file can be written with other capitals: the two writes wait for each other
    const b = bench(), own = new OwnMarks(b.host), file = await b.host.file('b', A), host = b.host.file;
    b.host.file = async (path, md5) => (path === 'b' ? { ...file, path: '/Users/Ann/f' } : path === 'c' ? { ...file, path: '/users/ann/f' } : host(path, md5));
    own.save('b', book, [mark(1)]);
    own.save('c', { ...book, md5: 'c'.repeat(32) }, [mark(2)]);
    own.flush();
    await b.pass(0);
    await b.pass(0);
    assert.deepEqual([idsIn(b.state.text), parseMarks(b.state.text!, 'f', 'c'.repeat(32))!.length], [['1'], 1]);
  }
  { // an older copy of the file is put in its place: what was made since is put back
    const b = bench(), own = new OwnMarks(b.host);
    own.save('b', book, [mark(1)]);
    await b.pass(1000);
    const old = b.state.text;
    own.save('other', { ...book, md5: 'c'.repeat(32) }, [mark(2)]);
    await b.pass(1000);
    b.state.text = old;
    own.save('b', book, [mark(3)]);
    await b.pass(1000);
    assert.deepEqual([idsIn(b.state.text), parseMarks(b.state.text!, 'f', 'c'.repeat(32))!.length], [['1', '3'], 1]);
  }
  { // it is damaged before anything was written here, but was read: what showed is in the new one
    const b = bench(), first = new OwnMarks(b.host);
    first.save('b', book, [mark(1), mark(2)]);
    await b.pass(1000);
    const own = new OwnMarks(b.host);
    await own.read('b', book);
    b.state.text = '{"half';
    own.save('b', book, [mark(3)]);
    await b.pass(1000);
    assert.deepEqual([idsIn(b.state.text).sort(), b.told], [['1', '2', '3'], ['damaged']]);
  }
  { // the file is damaged, the new one cannot be written, and Forma closes: nothing is lost
    const kept = new Map<string, string>(), b = bench(kept), own = new OwnMarks(b.host);
    own.save('b', book, [mark(1)]);
    own.save('b', book, [mark(2)]);
    await b.pass(1000);
    b.state.text = '{"half';
    b.state.broken = 9;
    own.save('b', book, [mark(3)]);
    await own.close();
    assert.deepEqual([b.state.text, b.state.aside], [null, 1]);
    const c = bench(kept), next = new OwnMarks(c.host);
    next.start();
    await c.pass(1000);
    assert.deepEqual([idsIn(c.state.text), kept.get('forma-marks-rescue')], [['1', '2', '3'], '[]']);
    // an older file is put back before the next try: what was kept of the later one is put in it
    kept.set('forma-marks-rescue', JSON.stringify([['own', c.state.text]]));
    c.state.text = null;
    const e = bench(kept), third = new OwnMarks(e.host);
    third.save('b', book, [mark(9)]);
    e.state.text = withMarks(null, book, [mark(1)], 'PC')!.text;
    await e.pass(1000);
    assert.deepEqual([idsIn(e.state.text).sort(), kept.get('forma-marks-rescue')], [['1', '2', '3', '9'], '[]']);
    // two files at once: each keeps its own
    kept.set('forma-marks-rescue', JSON.stringify([['another', 'x']]));
    c.state.text = null;
    next.save('b', book, [mark(5)]);
    await c.pass(1000);
    assert.deepEqual([idsIn(c.state.text), kept.get('forma-marks-rescue')], [['1', '2', '3', '5'], '[["another","x"]]']);
    // nor can it be kept on the device: said so
    c.state.text = '{"half';
    c.state.broken = 9;
    c.state.full = true;
    next.save('b', book, [mark(4)]);
    for (const ms of [1000, 30_000]) await c.pass(ms);
    assert.deepEqual(c.told, ['damaged', 'in use false']);
  }
  { // the file is damaged, or gone: what was seen in it is not lost
    const b = bench(), own = new OwnMarks(b.host);
    own.save('b', book, [mark(1)]);
    await b.pass(1000);
    b.state.text = '{"half';
    own.save('b', book, [mark(2)]);
    await b.pass(1000);
    assert.deepEqual([idsIn(b.state.text), b.state.aside, b.told], [['1', '2'], 1, []]);
    b.state.text = null;
    own.save('b', book, [mark(3)]);
    await b.pass(1000);
    assert.deepEqual([idsIn(b.state.text), b.state.aside], [['1', '2', '3'], 1]);
    b.state.text = '';
    const next = new OwnMarks(b.host);
    next.save('b', book, [mark(4)]);
    await b.pass(1000);
    assert.deepEqual([idsIn(b.state.text), b.state.aside, b.told], [['4'], 2, ['damaged']], 'not known what was in it: put away, and told');
    b.state.text = JSON.stringify({ format: 'reading-app-marks', version: 2 });
    next.save('b', book, [mark(5)]);
    for (const ms of [1000, 30_000, 60_000]) await b.pass(ms);
    assert.deepEqual([b.state.text.includes('"version":2'), b.told.length], [true, 2], 'a later Forma wrote it: left as it is');
  }

  // ---------------------------------------------------------------- the highlights of an open book
  const epub = openBook(makeBook({ files: { 'c1.xhtml': page('<h1>One</h1><p>The keeper walked by the sea. The tide came in.</p>'), 'c2.xhtml': page('<p>The clocks stopped.</p>') } }), false);
  const finder = (): MarkFinder => new MarkFinder(epub.chapters, (i) => epub.chapter(i));
  const say = (m: BookMarks): string[] => m.list().map((s) => `${s.mark.text} ${s.colour}${s.note === '' ? '' : ` ${s.note}`}`);
  const place = (chapter: number, text: string): Parameters<BookMarks['add']>[0] => ({ href: `OPS/c${chapter}.xhtml`, spine: chapter, progression: 0, text, before: '', after: '' });
  let made = 0;
  const id = (): string => `made-here-${++made}`;
  const plain = { colour: 'yellow' as const, note: '', chapter: 'One' };
  {
    const b = bench(), own = new OwnMarks(b.host), open = new BookMarks(own, () => 'b', book, finder(), id), other = new BookMarks(own, () => 'b', book, finder(), id);
    open.add(place(2, 'clocks'), plain);
    open.add(place(1, 'tide'), plain);
    open.add(place(1, 'nowhere'), plain);
    open.add(place(1, 'keeper'), { ...plain, note: 'who?' });
    assert.deepEqual(say(open), ['keeper yellow who?', 'tide yellow', 'clocks yellow', 'nowhere yellow'], 'in the order of the book, what is not found last');
    open.add(place(1, 'kee per'), { ...plain, colour: 'green' });
    assert.deepEqual([say(open)[0], open.list().length], ['keeper green who?', 4], 'marked again: it changes');
    assert.equal(await other.refresh(), true);
    assert.deepEqual(say(other), say(open), 'another tab of the book knows it before it is written');
    const was = open.list()[0];
    open.change(was, { deleted: true });
    assert.equal(open.list().length, 3);
    open.putBack(was);
    assert.equal(say(open)[0], 'keeper green who?', 'put back');
    open.change(open.list()[0], { note: '' });
    await b.pass(1000);
    await other.refresh();
    assert.deepEqual(say(other), ['keeper green', 'tide yellow', 'clocks yellow', 'nowhere yellow']);
    assert.equal(await other.refresh(), false, 'nothing new');
    const writes = b.state.writes;
    await b.pass(1000);
    assert.equal(b.state.writes, writes, 'to look is not to write');
    b.state.text = null;
    await open.refresh();
    assert.equal(open.list().length, 4, 'the file is gone: what shows stays');
    b.host.read = async () => ({ marks: [], own: [], file: null });
    await open.refresh();
    await b.pass(1000);
    assert.equal(idsIn(b.state.text).length, 4, 'and is written again');
  }

  { // two copies of a book: what is made in one is not told to the other, waiting or not, unless the first is gone
    const b = bench(), own = new OwnMarks(b.host), at = (path: string): BookMarks => new BookMarks(own, () => path, book, finder(), id), one = at('Private/b'), two = at('Shared/b');
    b.host.read = async () => ({ marks: [], own: [], file: null });
    one.add(place(1, 'tide'), { ...plain, note: 'secret' });
    await two.refresh();
    two.add(place(1, 'keeper'), plain);
    assert.deepEqual([say(one), say(two)], [['tide yellow secret'], ['keeper yellow']]);
    b.state.broken = 1;
    own.flush();
    await b.pass(0);
    b.state.gone = 'Private/b';
    await b.pass(30_000);
    await two.refresh();
    assert.deepEqual(say(two), ['keeper yellow', 'tide yellow secret']);
    // it failed, was moved, and is back: written as soon as ever
    const c = bench(), back = new OwnMarks(c.host);
    c.state.broken = 1;
    back.save('b', book, [mark(1)]);
    await c.pass(1000);
    c.state.gone = 'b';
    await c.pass(30_000);
    c.state.gone = '';
    back.save('b', book, [mark(2)]);
    await c.pass(1000);
    assert.deepEqual(idsIn(c.state.text), ['1', '2']);
  }
  { // two tabs of a book, and a device whose clock is ahead
    const b = bench(), own = new OwnMarks(b.host), one = new BookMarks(own, () => 'b', book, finder(), id), two = new BookMarks(own, () => 'b', book, finder(), id);
    const phone = (at: number, more: object): Mark => parseMarks(JSON.stringify({ format: 'reading-app-marks', version: 1, device: 'Pixel', books: [{ md5: A, marks: [{ id: 'from-the-phone', text: 'tide', href: 'OPS/c1.xhtml', changed: new Date(at).toISOString(), ...more }] }] }), 'marks-phone.json', A)![0];
    let says = [phone(NOW + 300_000, {})];
    b.host.read = async () => ({ marks: says, own: [], file: null });
    await one.refresh();
    await two.refresh();
    const listed = one.list()[0], inTwo = two.list()[0];
    one.change(listed, { colour: 'green' });
    two.change(inTwo, { note: 'mine' });
    assert.deepEqual(say(two), ['tide green mine'], 'the second change is on top of the first');
    await b.pass(1000);
    assert.deepEqual(parseMarks(b.state.text!, 'f', A)!.map((m) => [m.colour, m.note]), [['green', 'mine']]);
    // the phone wrote since the list was made: a colour does not take its words away
    says = [phone(NOW + 400_000, { note: 'important' })];
    await one.refresh();
    one.change(listed, { colour: 'pink' });
    assert.deepEqual(say(one), ['tide pink important']);
    // the book is moved after the other tab changed it
    let where = 'b';
    const c = bench(), both = new OwnMarks(c.host), [left, right] = [1, 2].map(() => new BookMarks(both, () => where, book, finder(), id));
    left.add(place(1, 'tide'), plain);
    right.add(place(1, 'tide'), plain);
    left.change(left.list()[0], { note: 'just now' });
    where = 'moved';
    right.change(right.list()[0], { colour: 'pink' });
    assert.deepEqual(say(right), ['tide pink just now']);
    // it was deleted there since: what the person does here now counts
    says = [phone(NOW + 500_000, { deleted: true })];
    await one.refresh();
    assert.deepEqual(say(one), []);
    one.change(listed, { colour: 'blue' });
    assert.deepEqual(say(one), ['tide blue']);
  }

  // ---------------------------------------------------------------- on a real disk
  const top = fs.mkdtempSync(join(tmpdir(), 'forma-marks-'));
  try {
    const node = { req: (n: string): unknown => (n === 'fs' ? fs : n === 'os' ? { hostname: () => 'PC' } : null), os: 'linux' };
    const vaultAt = `${top}/Vault`, outside = `${top}/Phone books`;
    fs.mkdirSync(`${vaultAt}/Books/Novels`, { recursive: true });
    const adapter = {
      exists: async (p: string) => fs.existsSync(join(vaultAt, p)), list: async (p: string) => ({ files: fs.readdirSync(join(vaultAt, p)).map((n) => `${p}/${n}`), folders: [] }),
      stat: async (p: string) => fs.statSync(join(vaultAt, p)), read: async (p: string) => fs.readFileSync(join(vaultAt, p), 'utf8'), getFullPath: (p: string) => join(vaultAt, p),
    };
    const app = { vault: { adapter } } as unknown as Parameters<typeof ownBookProgress>[0], set = { folder: '' };
    (globalThis as { window?: unknown }).window ??= globalThis;
    let typing = false;
    const memoryOf = new Map<OwnBookProgress, Map<string, string>>();
    const computer = (on = node, memory = new Map<string, string>()): OwnBookProgress => {
      const setup: Pick<BookSetup, 'kept' | 'folder' | 'folderNew' | 'notice'> = { kept: { get: (k) => memory.get(k) ?? null, set: (k, v) => { memory.set(k, v); } }, folder: () => set.folder, folderNew: () => typing, notice: (m) => { assert.fail(m); } };
      const own = ownBookProgress(app, setup, on);
      memoryOf.set(own, memory);
      return own;
    };
    /** The book is at [path], where there is a folder for it. */
    const lay = (path: string): string => { if (fs.existsSync(dirname(join(vaultAt, path)))) fs.writeFileSync(join(vaultAt, path), ''); return path; };
    const tab = (own: OwnBookProgress, path = 'Books/Novels/a.epub'): BookMarks => new BookMarks(own.marks, () => lay(path), book, finder(), id);
    const pc = computer(), laptop = computer(), at = `${vaultAt}/.reading`, name = ownMarksName(pc.id()!);

    // No folder: to look makes none, a highlight makes one, at the top of the vault.
    const mine = tab(pc);
    await mine.refresh();
    await pc.marks.settled();
    assert.deepEqual(fs.readdirSync(vaultAt), ['Books']);
    mine.add(place(1, 'tide'), plain);
    await pc.marks.settled();
    assert.deepEqual([fs.readdirSync(at), fs.readdirSync(`${vaultAt}/Books`)], [[name], ['Novels']]);
    pc.progress.save('Books/Novels/a.epub', { md5: A, title: 'T', author: null, percent: 5, fraction: 0.05, at: NOW, finished: false, href: 'c1', spine: 1, progression: 0 });
    await pc.progress.settled();
    assert.deepEqual(fs.readdirSync(at).sort(), [name, ownFileName(pc.id()!)].sort(), 'the reading place goes there too now');

    // Two computers: each its own file, and both show the same.
    const theirs = tab(laptop);
    await theirs.refresh();
    assert.deepEqual([say(theirs), theirs.list()[0].device], [['tide yellow'], 'PC']);
    const before = fs.readFileSync(join(at, name), 'utf8');
    theirs.change(theirs.list()[0], { note: 'high' });
    theirs.add(place(2, 'clocks'), plain);
    await laptop.marks.settled();
    assert.equal(fs.readFileSync(join(at, name), 'utf8'), before, "another device's file is never written");
    await mine.refresh();
    assert.deepEqual(say(mine), ['tide yellow high', 'clocks yellow']);
    mine.change(mine.list()[0], { deleted: true });
    await pc.marks.settled();
    await theirs.refresh();
    assert.deepEqual(say(theirs), ['clocks yellow'], 'deleted on one, deleted on both');

    // The Books folder is set later, and the phone writes there: that one is written in from now on, and nothing is left behind.
    fs.mkdirSync(`${outside}/.reading`, { recursive: true });
    fs.writeFileSync(`${outside}/b.epub`, '');
    const phone = JSON.stringify({ format: 'reading-app-marks', version: 1, device: 'Pixel', books: [{ md5: A, marks: [{ id: 'from-the-phone', text: 'keeper', href: 'OPS/c1.xhtml', changed: '2026-12-25T10:00:00Z' }] }] });
    fs.writeFileSync(`${outside}/.reading/marks-phone.json`, phone);
    fs.writeFileSync(`${outside}/.reading/progress-phone.json`, JSON.stringify({ format: 'reading-app-progress', version: 1, books: [{ md5: A, percent: 45, lastRead: '2026-12-25T10:00:00Z' }] }));
    set.folder = outside;
    assert.deepEqual((await bookReadings(app, node, 'Books/Novels/a.epub', outside, A, Date.now(), pc.id())).map((p) => p.percent), [45], 'nor does its reading place hide behind the first folder');
    const later = tab(pc);
    await later.refresh();
    assert.deepEqual(say(later), ['keeper yellow', 'clocks yellow']);
    await pc.marks.settled();
    assert.deepEqual([fs.readdirSync(`${outside}/.reading`).sort(), fs.readFileSync(`${outside}/.reading/marks-phone.json`, 'utf8')], [[name, 'marks-phone.json', 'progress-phone.json'].sort(), phone]);
    assert.equal(parseMarks(fs.readFileSync(`${outside}/.reading/${name}`, 'utf8'), 'f', A)!.filter((m) => m.deleted).length, 1, 'also what was deleted');

    // The Books folder has no .reading yet: made in it. It is not there at all (a drive that is away): nothing is made, and it waits.
    fs.rmSync(`${outside}/.reading`, { recursive: true });
    fs.rmSync(at, { recursive: true });
    const fresh = computer();
    tab(fresh).add(place(1, 'sea'), plain);
    await fresh.marks.settled();
    assert.deepEqual([fs.readdirSync(`${outside}/.reading`), fs.existsSync(at)], [[ownMarksName(fresh.id()!)], false]);
    fs.renameSync(outside, `${outside} away`);
    const waits = computer();
    tab(waits).add(place(1, 'sea'), plain);
    await waits.marks.settled();
    tab(fresh).add(place(1, 'tide'), plain);
    await fresh.marks.settled();
    assert.deepEqual([fs.readdirSync(vaultAt), fs.readdirSync(top).sort()], [['Books'], ['Phone books away', 'Vault']]);
    fs.renameSync(`${outside} away`, outside);
    await waits.marks.settled();
    assert.deepEqual(fs.readdirSync(`${outside}/.reading`).length, 2);

    // The Books folder is away, and the vault has a .reading at its top: nothing is written there instead.
    fs.mkdirSync(at);
    fs.renameSync(outside, `${outside} away`);
    const patient = computer(), own = tab(patient);
    own.add(place(1, 'sea'), plain);
    patient.progress.save('Books/Novels/a.epub', { md5: A, title: 'T', author: null, percent: 5, fraction: 0.05, at: NOW, finished: false, href: 'c1', spine: 1, progression: 0 });
    await patient.marks.settled();
    await patient.progress.settled();
    assert.deepEqual(fs.readdirSync(at), []);
    fs.renameSync(`${outside} away`, outside);
    await patient.marks.settled();
    await patient.progress.settled();
    assert.deepEqual([fs.readdirSync(at), fs.existsSync(`${outside}/.reading/${ownMarksName(patient.id()!)}`), fs.existsSync(`${outside}/.reading/${ownFileName(patient.id()!)}`)], [[], true, true]);

    // Forma starts while the drive is away, and all there is is the empty folder it is shown in: that is not taken for it.
    const again = computer(node, memoryOf.get(patient));
    fs.renameSync(outside, `${outside} away`);
    fs.mkdirSync(outside);
    tab(again).add(place(2, 'clocks'), plain);
    again.progress.save('Books/Novels/a.epub', { md5: A, title: 'T', author: null, percent: 6, fraction: 0.06, at: NOW + 1, finished: false, href: 'c1', spine: 1, progression: 0 });
    await again.marks.settled();
    await again.progress.settled();
    assert.deepEqual([fs.readdirSync(outside), fs.readdirSync(at)], [[], []]);
    fs.rmdirSync(outside);
    fs.renameSync(`${outside} away`, outside);
    await again.marks.settled();
    await again.marks.close();
    await again.progress.close();
    assert.equal(parseMarks(fs.readFileSync(`${outside}/.reading/${ownMarksName(patient.id()!)}`, 'utf8'), 'f', A)!.length, 2);

    // Two books in two folders: nothing of the one gets into the file of the other, also when that has none yet or it is damaged.
    set.folder = '';
    const two = computer(), other = { ...book, md5: 'b'.repeat(32) };
    for (const f of ['Private', 'Shared']) fs.mkdirSync(`${vaultAt}/${f}/.reading`, { recursive: true });
    tab(two, 'Private/a.epub').add(place(1, 'sea'), { ...plain, note: 'secret' });
    await two.marks.settled();
    await tab(two, 'Private/a.epub').refresh();
    const shared = new BookMarks(two.marks, () => lay('Shared/b.epub'), other, finder(), id), sharedFile = `${vaultAt}/Shared/.reading/${ownMarksName(two.id()!)}`;
    shared.add(place(1, 'tide'), plain);
    await two.marks.settled();
    assert.ok(!fs.readFileSync(sharedFile, 'utf8').includes('secret'));
    // (Nor where their names differ only in a capital, on a computer that tells these apart.)
    fs.mkdirSync(`${vaultAt}/private/.reading`, { recursive: true });
    if (fs.readdirSync(vaultAt).includes('Private') && fs.readdirSync(`${vaultAt}/private/.reading`).length === 0) {
      new BookMarks(two.marks, () => lay('private/b.epub'), other, finder(), id).add(place(1, 'tide'), plain);
      await two.marks.settled();
      assert.ok(!fs.readFileSync(`${vaultAt}/private/.reading/${ownMarksName(two.id()!)}`, 'utf8').includes('secret'));
    }
    fs.rmSync(`${vaultAt}/private`, { recursive: true });
    await two.marks.close();
    for (const f of ['Private', 'Shared']) fs.rmSync(`${vaultAt}/${f}`, { recursive: true, force: true });

    // Another Books folder is set: what was made for the first is there still.
    for (const f of ['Old', 'New']) { fs.mkdirSync(`${top}/${f}`); fs.writeFileSync(`${top}/${f}/b.epub`, ''); }
    set.folder = `${top}/Old`;
    const mover = computer();
    tab(mover).add(place(1, 'sea'), plain);
    await mover.marks.settled();
    await mover.marks.close();
    set.folder = `${top}/New`;
    fs.mkdirSync(`${top}/New/.reading`);
    const after = computer(node, memoryOf.get(mover)), there = tab(after), shows: string[][] = [];
    await there.refresh(() => { shows.push(say(there)); });
    assert.deepEqual([say(there), shows], [['sea yellow'], []]);
    await after.marks.settled();
    { // a drive that does not answer is asked once, however often the book is looked at; and what answers is read once
      let asked = 0, wake2 = (): void => {};
      const asleep = new Promise<void>((done) => { wake2 = done; });
      const dead = { ...node, req: (n: string): unknown => (n === 'fs' ? { ...fs, promises: { ...fs.promises, access: async () => { asked++; await asleep; throw new Error('gone'); }, readdir: async () => { asked++; await asleep; throw new Error('gone'); } } } : node.req(n)) };
      const off = computer(dead, new Map(memoryOf.get(mover))), looks = Array.from({ length: 6 }, () => tab(off).refresh());
      await new Promise((r) => { setTimeout(r, 50); });
      assert.equal(asked, 1);
      wake2();
      await Promise.all(looks);
      await off.marks.close();
      const names: string[] = [], counts = { ...node, req: (n: string): unknown => (n === 'fs' ? { ...fs, promises: { ...fs.promises, readdir: async (p: string) => { names.push(p); return fs.promises.readdir(p); } } } : node.req(n)) };
      const fine = computer(counts, new Map(memoryOf.get(after)));
      await tab(fine).refresh();
      assert.equal(names.filter((n) => n.endsWith('New/.reading')).length, 1);
      await fine.marks.close();
    }
    assert.equal(parseMarks(fs.readFileSync(`${top}/New/.reading/${ownMarksName(after.id()!)}`, 'utf8'), 'f', A)!.length, 1);
    await after.marks.close();
    for (const f of ['Old', 'New']) fs.rmSync(`${top}/${f}`, { recursive: true });

    // The phone's .reading is above the Books folder, which is empty; and one that is away hides no other whose name begins alike.
    fs.mkdirSync(`${top}/sync/Books`, { recursive: true });
    fs.mkdirSync(`${top}/sync/.reading`);
    fs.writeFileSync(`${top}/sync/.reading/progress-phone.json`, JSON.stringify({ format: 'reading-app-progress', version: 1, books: [{ md5: A, percent: 45, lastRead: '2026-12-25T10:00:00Z' }] }));
    assert.deepEqual((await bookReadings(app, node, 'Books/Novels/a.epub', `${top}/sync/Books`, A, Date.now())).map((p) => p.percent), [45]);
    fs.mkdirSync(`${top}/sync/Books2`);
    fs.writeFileSync(`${top}/sync/Books2/b.epub`, '');
    fs.mkdirSync(`${top}/sync/Books2/.reading`);
    set.folder = `${top}/sync/Books2`;
    const alike = computer();
    tab(alike).add(place(1, 'sea'), plain);
    await alike.marks.settled();
    await alike.marks.close();
    fs.rmdirSync(`${top}/sync/Books`);
    set.folder = `${top}/sync/Books`;
    const next2 = tab(computer(node, memoryOf.get(alike)));
    await next2.refresh();
    assert.deepEqual(say(next2), ['sea yellow']);
    fs.rmSync(`${top}/sync`, { recursive: true });

    // An empty folder in the vault is no drive, by whatever path it is set.
    fs.mkdirSync(`${vaultAt}/Empty`);
    set.folder = `${vaultAt}/Empty`;
    const inside = computer();
    tab(inside).add(place(1, 'sea'), plain);
    await inside.marks.settled();
    await inside.marks.close();
    assert.deepEqual(fs.readdirSync(at), [ownMarksName(inside.id()!)]);
    fs.rmSync(`${vaultAt}/Empty`, { recursive: true });
    fs.rmSync(at, { recursive: true });
    fs.mkdirSync(at);
    set.folder = outside;

    // Syncthing put an older file in place of this computer's, and only its copy has a highlight: back into the file.
    const file1 = `${outside}/.reading/${ownMarksName(patient.id()!)}`, copy = file1.replace('.json', '.sync-conflict-20261226-120000-ABCDEFG.json');
    fs.renameSync(file1, copy);
    fs.writeFileSync(file1, JSON.stringify({ format: 'reading-app-marks', version: 1, books: [] }));
    await tab(patient).refresh();
    await patient.marks.settled();
    fs.rmSync(copy);
    assert.deepEqual(parseMarks(fs.readFileSync(file1, 'utf8'), 'f', A)!.map((m) => m.text).sort(), ['clocks', 'sea']);

    // The .reading folder there was deleted, and the books are there: made again, also by a Forma that knew it.
    fs.rmSync(`${outside}/.reading`, { recursive: true });
    tab(patient).add(place(1, 'tide'), plain);
    await patient.marks.settled();
    assert.deepEqual(fs.readdirSync(`${outside}/.reading`), [ownMarksName(patient.id()!)]);

    // The path is still being typed: no folder is made on the way there.
    fs.rmSync(`${outside}/.reading`, { recursive: true });
    typing = true;
    const typed = computer();
    tab(typed).add(place(1, 'sea'), plain);
    await typed.marks.settled();
    assert.deepEqual([fs.existsSync(`${outside}/.reading`), fs.readdirSync(at)], [false, []]);
    // (Cleared, to paste another: no folder at the top of the vault either.)
    fs.rmdirSync(at);
    set.folder = '';
    await typed.marks.settled();
    assert.equal(fs.existsSync(at), false);
    set.folder = outside;
    typing = false;
    await typed.marks.settled();
    assert.equal(fs.readdirSync(`${outside}/.reading`).length, 1);

    // A Books folder on a drive that never answers: a book with a folder of its own does not wait for it.
    fs.mkdirSync(`${vaultAt}/Books/.reading`);
    fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(`${at}/progress-phone.json`, JSON.stringify({ format: 'reading-app-progress', version: 1, books: [{ md5: A, percent: 45, lastRead: '2026-12-25T10:00:00Z' }] }));
    let wake = (): void => {};
    const sleep = new Promise<void>((done) => { wake = done; });
    const hangs = { ...node, req: (n: string): unknown => (n === 'fs' ? { ...fs, promises: { ...fs.promises, access: async () => { await sleep; throw new Error('gone'); } } } : node.req(n)) };
    assert.deepEqual(await new Promise((early) => { void bookReadings(app, hangs, 'a.epub', outside, A, Date.now(), null, (some) => { early(some.map((p) => p.percent)); }); }), [45]);
    // One that only takes long to wake: the rest is told before, and all when it comes.
    fs.writeFileSync(`${outside}/.reading/progress-phone.json`, JSON.stringify({ format: 'reading-app-progress', version: 1, books: [{ md5: A, percent: 60, lastRead: '2026-12-25T11:00:00Z' }] }));
    const slow = { ...node, req: (n: string): unknown => (n === 'fs' ? { ...fs, promises: { ...fs.promises, access: async (p: string) => { await new Promise((r) => { setTimeout(r, 100); }); await fs.promises.access(p); } } } : node.req(n)) };
    let some: Progress[] = [];
    const all = await bookReadings(app, slow, 'a.epub', outside, A, Date.now(), null, (s) => { some = s; });
    assert.deepEqual([some, all].map((l) => l.map((p) => p.percent)), [[45], [60, 45]]);
    const net = computer(hangs);
    tab(net).add(place(1, 'sea'), plain);
    await net.marks.settled();
    assert.deepEqual(fs.readdirSync(`${vaultAt}/Books/.reading`), [ownMarksName(net.id()!)]);
    assert.deepEqual(await bookReadings(app, hangs, 'Books/Novels/a.epub', outside, A, Date.now()), [], 'nor is that asked how far others read');
    wake();
    fs.rmSync(`${vaultAt}/Books/.reading`, { recursive: true });
    for (const c of [pc, laptop, fresh, waits, patient, typed, net]) await c.marks.close();

    // The folder in the vault was deleted while Forma runs: made again.
    set.folder = '';
    fs.rmSync(at, { recursive: true, force: true });
    const last = computer();
    for (const words of ['sea', 'tide']) {
      tab(last).add(place(1, words), plain);
      await last.marks.settled();
      tab(last).add(place(2, words === 'sea' ? 'clocks' : 'stopped'), plain);
      await last.marks.settled();
      assert.deepEqual(fs.readdirSync(at), [ownMarksName(last.id()!)]);
      fs.rmSync(at, { recursive: true });
    }
    // A nearer folder turned up: what is in those above it is read still.
    fs.mkdirSync(`${vaultAt}/Shelf/Sci/Old`, { recursive: true });
    fs.mkdirSync(`${vaultAt}/Shelf/.reading`);
    tab(last, 'Shelf/Sci/Old/c.epub').add(place(1, 'sea'), plain);
    await last.marks.settled();
    fs.mkdirSync(`${vaultAt}/Shelf/Sci/.reading`);
    const laptop2 = tab(computer(), 'Shelf/Sci/Old/c.epub');
    await laptop2.refresh();
    assert.deepEqual(say(laptop2), ['sea yellow']);
    fs.rmSync(`${vaultAt}/Shelf`, { recursive: true });

    // The folder of the book gets another name while its highlights wait: they go with it, and no folder turns up elsewhere.
    fs.rmSync(at, { recursive: true, force: true });
    fs.mkdirSync(`${vaultAt}/Novels/.reading`, { recursive: true });
    const mv = computer(), where = { path: 'Novels/b.epub' }, mine2 = new BookMarks(mv.marks, () => where.path, book, finder(), id);
    fs.writeFileSync(`${vaultAt}/Novels/b.epub`, '');
    mine2.add(place(1, 'sea'), plain);
    await mv.marks.settled();
    mine2.add(place(1, 'tide'), plain);
    fs.renameSync(`${vaultAt}/Novels`, `${vaultAt}/Library`);
    await mv.marks.settled();
    await mv.marks.close();
    assert.equal(fs.existsSync(at), false);
    const mv2 = computer(node, memoryOf.get(mv)), opened = new BookMarks(mv2.marks, () => 'Library/b.epub', book, finder(), id), inFile = (f: string): number => parseMarks(fs.readFileSync(`${vaultAt}/${f}/.reading/${ownMarksName(mv.id()!)}`, 'utf8'), 'f', A)!.length;
    mv2.marks.start();
    await mv2.marks.settled();
    await opened.refresh();
    assert.deepEqual(say(opened), ['sea yellow', 'tide yellow']);
    await mv2.marks.settled();
    assert.deepEqual([inFile('Library'), fs.existsSync(at), memoryOf.get(mv)!.get('forma-marks-waiting')], [2, false, '[]']);

    // The book alone is moved, to where another .reading is: what was made before is there too. A second copy of it elsewhere tells nothing.
    fs.mkdirSync(`${vaultAt}/Read/.reading`, { recursive: true });
    fs.copyFileSync(`${vaultAt}/Library/b.epub`, `${vaultAt}/Read/b.epub`);
    const second = new BookMarks(mv2.marks, () => 'Read/b.epub', book, finder(), id);
    assert.equal((await mv2.marks.read('Read/b.epub', book)).marks.length, 0);
    fs.rmSync(`${vaultAt}/Library/b.epub`);
    await second.refresh();
    await mv2.marks.settled();
    assert.deepEqual([say(second), inFile('Read')], [['sea yellow', 'tide yellow'], 2]);
    await mv2.marks.close();
    for (const f of ['Library', 'Read']) fs.rmSync(`${vaultAt}/${f}`, { recursive: true });

    // Highlights at the top of the vault, and then a Books folder is set that has no .reading yet: they are put there when the book is opened.
    fs.mkdirSync(`${top}/Phone`);
    fs.writeFileSync(`${top}/Phone/c.epub`, '');
    const pre = computer();
    tab(pre).add(place(1, 'sea'), plain);
    await pre.marks.settled();
    set.folder = `${top}/Phone`;
    await tab(computer()).refresh();
    assert.deepEqual(fs.readdirSync(`${top}/Phone`), ['c.epub'], 'to look makes none');
    await tab(pre).refresh();
    await pre.marks.settled();
    assert.deepEqual(fs.readdirSync(`${top}/Phone/.reading`), [ownMarksName(pre.id()!)]);
    await pre.marks.close();
    set.folder = '';
    fs.rmSync(`${top}/Phone`, { recursive: true });
    fs.rmSync(at, { recursive: true });
    fs.mkdirSync(at);
    await last.marks.close();

    // Damaged twice: both are kept.
    fs.rmSync(at, { recursive: true });
    fs.mkdirSync(at);
    const file = ownMarksFile(node, at, 'x-y-z', async () => {})!;
    await file.write('one');
    await file.putAside();
    await new Promise((r) => { setTimeout(r, 5); });
    await file.write('two');
    await file.putAside();
    assert.deepEqual(fs.readdirSync(at).map((n) => fs.readFileSync(join(at, n), 'utf8')).sort(), ['one', 'two']);
    assert.ok(fs.readdirSync(at).every((n) => !/^(?:marks|progress)-/.test(n)), 'under names nobody reads');
  } finally { fs.rmSync(top, { recursive: true }); }
  console.log('books: own marks file ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
