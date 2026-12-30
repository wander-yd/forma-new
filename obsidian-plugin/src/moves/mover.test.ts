// Files moved, with what leads to them (moves/mover.ts), over the real stores and a disk in memory: the links in notes, in
// open and closed spaces, taking a go back, a go cut off at every single step, and a note that Obsidian writes at the
// same time. Run with `npm test`.
import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newFormaPage, readMap, writeMap } from '../forma';
import { MapStores } from '../store/registry';
import { rootTitle } from '../store/rootname';
import { noteText } from '../note/model';
import { type RawTopic, detachedOf } from '../xmind';
import { type Ask, type FoundFile, type Links, MANY, Mover, type MoverHost } from './mover';
import { type Move, planMove, planRename } from './plan';

const utf = new TextEncoder();
const text = (b: Uint8Array): string => new TextDecoder().decode(b);
class Cut extends Error {}

/** The disk: what is on it outlives the app. After [left] more changes the power is cut: every later one fails. */
class Disk {
  readonly map = new Map<string, { bytes: Uint8Array; at: number }>();
  readonly folders = new Set<string>();
  kept: string | null = null;
  clock = 1000;
  left = Infinity;
  /** Renames that fail, by their file. */
  readonly stuck = new Set<string>();
  change(): void { if (this.left <= 0) throw new Cut('no power'); this.left--; this.clock += 10; }
  put(path: string, data: string | Uint8Array): void { this.map.set(path, { bytes: typeof data === 'string' ? utf.encode(data) : data, at: ++this.clock }); }
  say(path: string): string { const f = this.map.get(path); if (!f) throw new Error(`no ${path}`); return text(f.bytes); }
  items(): FoundFile[] {
    const dirs = new Set(this.folders);
    for (const p of this.map.keys()) for (let d = p; d.includes('/');) { d = d.slice(0, d.lastIndexOf('/')); dirs.add(d); }
    return [...[...dirs].map((path) => ({ path, dir: true, mtime: 0, size: 0 })), ...[...this.map].map(([path, f]) => ({ path, dir: false, mtime: f.at, size: f.bytes.length }))];
  }
  rename(from: string, to: string): void {
    if (this.stuck.has(from)) throw new Error(`${from}: another program has it`);
    const items = this.items();
    if (!items.some((i) => i.path === from)) throw new Error(`${from}: not there`);
    if (items.some((i) => i.path === to)) throw new Error(`There is already something at ${to}`);
    this.change();
    for (const [p, f] of [...this.map]) if (p === from || p.startsWith(`${from}/`)) { this.map.delete(p); this.map.set(to + p.slice(from.length), f); }
    for (const d of [...this.folders]) if (d === from || d.startsWith(`${from}/`)) { this.folders.delete(d); this.folders.add(to + d.slice(from.length)); }
  }
}

/** The app: open maps, and the mover. Another one on the same disk is the app started again. */
class App {
  readonly stores: MapStores;
  readonly mover: Mover;
  readonly asked: Ask[] = [];
  answer: 'links' | 'files' | null = 'links';
  updates: boolean | null = null;
  readonly told: string[] = [];
  readonly heard: Move[] = [];
  readonly behind: Links[] = [];
  readonly trouble: string[] = [];
  /** Done before the folder is read. */
  reading: () => void = () => {};
  /** What happens elsewhere while the app waits to look again. */
  meanwhile: (ms: number) => void = () => {};
  constructor(readonly disk: Disk, names = false) {
    const turns = new Map<string, Promise<unknown>>();
    const files: Files = {
      exists: async (p) => disk.items().some((i) => i.path === p),
      read: async (p) => disk.say(p),
      write: async (p, d) => { disk.change(); disk.put(p, d); },
      mkdir: async (p) => { disk.folders.add(p); },
      readBytes: async (p) => { const f = disk.map.get(p); if (!f) throw new Error(`no ${p}`); return f.bytes; },
      writeBytes: async (p, b) => { await null; disk.change(); disk.put(p, b); },
      modified: async (p) => disk.map.get(p)?.at ?? null,
      list: async (d) => [...disk.map.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === d),
      exclusive: async (p, work) => {
        const run = (turns.get(p) ?? Promise.resolve()).then(work);
        turns.set(p, run.catch(() => {}));
        return run;
      },
      ...(names ? { rename: (a: string, b: string) => this.mover.renamed(a, b) } : {}),
    };
    this.stores = new MapStores(files, (_p, m) => this.told.push(m), { rootTitle, now: () => new Date(disk.clock) });
    const host: MoverHost = {
      all: async () => { this.reading(); return { items: disk.items(), more: false }; },
      read: files.read, readBytes: files.readBytes, exists: files.exists,
      rename: async (a, b) => { await null; disk.rename(a, b); },
      hold: files.exclusive!,
      openAt: (p) => this.stores.openAt(p),
      settled: () => this.stores.settled(),
      moved: (m) => { this.heard.push(m); this.stores.rename(m.from, m.to); },
      undoable: () => this.stores.undoable(),
      followSteps: (path, change) => this.stores.followSteps(path, change),
      followMap: (p, m, c) => this.stores.follow(p, m, c),
      followNote: (p, c) => this.stores.followNote(p, c),
      rules: async () => ({ format: 'shortest', updates: this.updates }),
      ask: async (q) => { this.asked.push(q); return this.answer; },
      journal: { get: () => disk.kept, set: (t) => { disk.change(); disk.kept = t; } },
      wait: async (ms) => { this.meanwhile(ms); },
      followed: (l) => { this.behind.push(l); },
      waits: (why) => { this.trouble.push(why); },
    };
    this.mover = new Mover(host);
  }
  move(picked: string[], into: string) {
    const now = this.mover.follower();
    return this.mover.move((items) => planMove(picked.map(now), now(into), items, []).groups);
  }
  rename(path: string, name: string) {
    return this.mover.move((items) => {
      const g = planRename(path, name, items);
      if (typeof g === 'string') throw new Error(g);
      return [g];
    });
  }
}

const node = (id: string, title: string, more: Partial<RawTopic> = {}): RawTopic => ({ id, title, position: { x: 0, y: 0 }, ...more }) as RawTopic;
const map = (id: string, nodes: RawTopic[]): Uint8Array => {
  const doc = readMap(newFormaPage(new Date('2026-12-27T10:00:00Z')));
  const root = doc.sheets[0].rootTopic;
  root.id = id;
  root.children = { detached: nodes };
  return writeMap(doc, 'forma');
};
const nodes = (disk: Disk, path: string): RawTopic[] => detachedOf(readMap(disk.map.get(path)!.bytes).sheets[0].rootTopic);

const vault = (): Disk => {
  const d = new Disk();
  d.put('Home.md', '[[Plans/Trip]] and [r](Plans/Trip.md#Day) and [[Rome]]\n');
  d.put('Plans/Trip.md', '# Trip\n![](./rome.png) [[Side]]\n');
  d.put('Plans/Side.md', 'to [[Plans/Trip|the trip]]\n');
  d.put('Plans/rome.png', 'png');
  d.put('Plans/Rome.forma', map('rome', [node('a', '[[Plans/Trip]]'), node('b', 'Trip', { formaDoc: { file: 'Plans/Trip.md', view: 'note' } })]));
  d.put('Other.forma', map('other', [node('c', 'go [[Plans/Rome.forma#^a|there]]'), node('d', 'none')]));
  d.folders.add('Done');
  return d;
};
const MOVED = ['Done/Rome.forma', 'Done/Trip.md', 'Home.md', 'Other.forma', 'Plans/Side.md', 'Plans/rome.png'];
const right = (d: Disk, why = ''): void => {
  assert.deepEqual([...d.map.keys()].sort(), MOVED, why);
  assert.equal(d.say('Home.md'), '[[Trip]] and [r](Trip.md#Day) and [[Rome]]\n', why);
  assert.equal(d.say('Done/Trip.md'), '# Trip\n![](../Plans/rome.png) [[Side]]\n', why);
  assert.equal(d.say('Plans/Side.md'), 'to [[Trip|the trip]]\n', why);
  const [a, b] = nodes(d, 'Done/Rome.forma');
  assert.deepEqual([a.title, (b.formaDoc as { file: string }).file], ['[[Trip]]', 'Done/Trip.md'], why);
  assert.equal(nodes(d, 'Other.forma')[0].title, 'go [[Rome.forma#^a|there]]', why);
};

void (async () => {
  // ---- two files in one go: every link, also in a space nobody has open; and back again
  {
    const d = vault(), before = new Map([...d.map].map(([p, f]) => [p, text(f.bytes)])), app = new App(d);
    const done = await app.move(['Plans/Trip.md', 'Plans/Rome.forma'], 'Done');
    right(d);
    assert.deepEqual([done!.moved.length, done!.links, done!.failed, done!.left, d.kept, app.asked.length], [2, 5, [], [], null, 0]);
    d.put('Home.md', d.say('Home.md') + 'typed since [[Trip]]\n');
    const back = await app.mover.undo();
    assert.deepEqual(back!.left, []);
    assert.deepEqual([...d.map.keys()].sort(), [...before.keys()].sort());
    assert.equal(d.say('Home.md'), '[[Plans/Trip]] and [r](Plans/Trip.md#Day) and [[Rome]]\ntyped since [[Plans/Trip]]\n');
    for (const p of ['Plans/Trip.md', 'Plans/Side.md']) assert.equal(d.say(p), before.get(p));
    const [a, b] = nodes(d, 'Plans/Rome.forma');
    assert.deepEqual([a.title, (b.formaDoc as { file: string }).file], ['[[Plans/Trip]]', 'Plans/Trip.md']);
    assert.equal(await app.mover.undo(), null, 'once');
  }

  // ---- an open space goes on where it is now, with the note it shows; its own undo keeps the links right
  {
    const d = vault(), app = new App(d);
    const rome = await app.stores.openWhole('Plans/Rome.forma'), other = await app.stores.open('Other.forma');
    rome.edit((doc) => { detachedOf(doc.sheets[0].rootTopic)[0].title += ' first'; return true; });
    other.edit((doc) => { detachedOf(doc.sheets[0].rootTopic)[1].title = 'typed'; return true; });
    await app.move(['Plans/Trip.md', 'Plans/Rome.forma'], 'Done');
    await app.stores.settled();
    const [a, b] = detachedOf(rome.doc.sheets[0].rootTopic);
    assert.equal(a.title, '[[Trip]] first');
    assert.match(noteText(b), /^# Trip\n!\[\]\(\.\.\/Plans\/rome\.png\)/, 'the note it shows has the new words');
    other.step(false, null);
    assert.deepEqual(detachedOf(other.doc.sheets[0].rootTopic).map((t) => t.title), ['go [[Rome.forma#^a|there]]', 'none'], 'taken back: what was typed, not the link');
    other.step(true, null);
    assert.deepEqual(detachedOf(other.doc.sheets[0].rootTopic).map((t) => t.title), ['go [[Rome.forma#^a|there]]', 'typed']);
    rome.edit((doc) => { detachedOf(doc.sheets[0].rootTopic)[0].title = 'last'; return true; });
    await app.stores.settled();
    assert.equal(nodes(d, 'Done/Rome.forma')[0].title, 'last');
    assert.deepEqual([...d.map.keys()].sort(), MOVED, 'and nothing came back at the old places');
  }

  // ---- an edit made while the files are on their way is saved where they are now
  {
    const d = vault(), app = new App(d);
    const rome = await app.stores.open('Plans/Rome.forma');
    const going = app.move(['Plans/Rome.forma'], 'Done');
    for (let i = 0; i < 200; i++) { await null; if (i % 7 === 0) rome.edit((doc) => { detachedOf(doc.sheets[0].rootTopic)[0].title = `at ${i}`; return true; }); }
    await going;
    await app.stores.settled();
    assert.equal(nodes(d, 'Done/Rome.forma')[0].title, 'at 196');
    assert.ok(!d.map.has('Plans/Rome.forma'));
  }

  // ---- the power is cut after every single change to the disk: the next start ends it the same way
  {
    let cuts = 0;
    for (let n = 0; ; n++) {
      const d = vault(), app = new App(d);
      d.left = n;
      const whole = await app.move(['Plans/Trip.md', 'Plans/Rome.forma'], 'Done').then(() => d.left > 0, () => false);
      await app.stores.settled();
      await app.mover.idle();
      const cut = d.left <= 0;
      d.left = Infinity;
      if (d.kept === null && d.map.has('Plans/Trip.md')) { assert.equal(d.say('Home.md').startsWith('[[Plans/'), true, 'not written down: nothing was done'); cuts++; continue; }
      const next = new App(d);
      await next.mover.resume();
      await next.stores.settled();
      right(d, `cut after ${n}`);
      assert.equal(d.kept, null);
      if (whole && !cut) break;
      cuts++;
    }
    assert.ok(cuts >= 8, `cut ${cuts} times`);
  }

  // ---- a folder, with a space of it open
  {
    const d = vault(), app = new App(d);
    const rome = await app.stores.openWhole('Plans/Rome.forma');
    await app.move(['Plans'], 'Done');
    assert.equal(d.say('Home.md'), '[[Plans/Trip]] and [r](Plans/Trip.md#Day) and [[Rome]]\n', 'the end of the path still finds it');
    assert.equal((nodes(d, 'Done/Plans/Rome.forma')[1].formaDoc as { file: string }).file, 'Done/Plans/Trip.md');
    rome.edit((doc) => { detachedOf(doc.sheets[0].rootTopic)[0].title = 'on'; return true; });
    await app.stores.settled();
    assert.equal(nodes(d, 'Done/Plans/Rome.forma')[0].title, 'on');
    assert.ok(![...d.map.keys()].some((p) => p.startsWith('Plans/')));
  }

  // ---- one of a group cannot go: the group stays, the others go, and it is said
  {
    const d = vault(), app = new App(d);
    d.stuck.add('Plans/rome.png');
    const m = (f: string): Move => ({ from: `Plans/${f}`, to: `Done/${f}`, dir: false });
    const done = await app.mover.move(() => [[m('Side.md'), m('rome.png')], [m('Trip.md')]]);
    assert.deepEqual([done!.moved.map((x) => x.to), done!.left], [['Done/Trip.md'], [{ path: 'Plans/rome.png', why: 'Plans/rome.png: another program has it' }]]);
    assert.ok(d.map.has('Plans/Side.md') && !d.map.has('Done/Side.md'));
    assert.equal(d.say('Home.md'), '[[Trip]] and [r](Trip.md#Day) and [[Rome]]\n');
  }

  // ---- taking back leaves alone what was moved again, or whose place is taken
  {
    const d = vault(), app = new App(d);
    await app.move(['Plans/Trip.md', 'Plans/Side.md', 'Plans/rome.png'], 'Done');
    d.rename('Done/Trip.md', 'Trip.md');
    d.put('Plans/Side.md', 'another');
    const back = await app.mover.undo();
    assert.deepEqual(back!.left.map((x) => x.path).sort(), ['Done/Side.md', 'Done/Trip.md']);
    assert.deepEqual([...d.map.keys()].sort(), ['Done/Side.md', 'Home.md', 'Other.forma', 'Plans/Rome.forma', 'Plans/Side.md', 'Plans/rome.png', 'Trip.md']);
    assert.equal(d.say('Plans/Side.md'), 'another');
  }

  // ---- Obsidian has the note open, and writes what was typed there over the new links just after
  {
    const d = vault(), app = new App(d), old = d.say('Home.md');
    let times = 0;
    app.meanwhile = () => { if (times++ === 0) d.put('Home.md', `${old}typed in Obsidian\n`); };
    await app.move(['Plans/Trip.md'], 'Done');
    for (let i = 0; i < 200; i++) await null;
    assert.equal(d.say('Home.md'), '[[Trip]] and [r](Trip.md#Day) and [[Rome]]\ntyped in Obsidian\n');
    // A new go does not wait for that second look: it is done first.
    const e = vault(), two = new App(e);
    let on = (): void => {};
    (two as { meanwhile: unknown }).meanwhile = () => {};
    const host = (two.mover as unknown as { host: MoverHost }).host;
    host.wait = () => new Promise((r) => { on = r; });
    await two.move(['Plans/Trip.md'], 'Done');
    e.put('Home.md', `${old}typed\n`);
    await two.mover.undo();
    assert.equal(e.say('Home.md'), `${old}typed\n`);
    on();
    for (let i = 0; i < 200; i++) await null;
    assert.equal(e.say('Home.md'), `${old}typed\n`, 'and the look that was waited for does nothing any more');
  }

  // ---- what is asked: Obsidian's setting is off, many files, names nobody changes
  {
    const d = vault(), app = new App(d);
    app.updates = false;
    app.answer = null;
    assert.equal(await app.move(['Plans/Trip.md'], 'Done'), null);
    assert.deepEqual([app.asked, d.map.has('Plans/Trip.md'), d.kept], [[{ links: 4, others: [], off: true }], true, null]);
    app.answer = 'files';
    await app.move(['Plans/Trip.md'], 'Done');
    assert.match(d.say('Home.md'), /^\[\[Plans\/Trip\]\]/);
    const [a, b] = nodes(d, 'Plans/Rome.forma');
    assert.deepEqual([a.title, (b.formaDoc as { file: string }).file], ['[[Plans/Trip]]', 'Done/Trip.md'], 'the note a space shows is no link: it is shown still');
    const many = vault(), wide = new App(many);
    for (let i = 0; i <= MANY; i++) many.put(`n${i}.md`, '[[Plans/Trip]]');
    many.put('Board.canvas', '{"nodes":[{"file":"Plans/Trip.md"}]}');
    many.put('.obsidian/bookmarks.json', '{"items":[{"path":"Plans/Trip.md"}]}');
    await wide.move(['Plans/Trip.md'], 'Done');
    assert.deepEqual(wide.asked, [{ links: MANY + 5, others: ['.obsidian/bookmarks.json', 'Board.canvas'], off: false }]);
  }

  // ---- a page whose title is changed: its file gets the name, and the links follow that
  {
    const d = vault(), app = new App(d, true);
    const rome = await app.stores.open('Plans/Rome.forma');
    for (const title of ['Roma', 'Roma 2027']) rome.edit((doc) => { doc.sheets[0].rootTopic.title = title; return true; });
    await app.stores.settled();
    await app.mover.idle();
    assert.ok(d.map.has('Plans/Roma 2027.forma'), [...d.map.keys()].join());
    assert.equal(nodes(d, 'Other.forma')[0].title, 'go [[Roma 2027.forma#^a|there]]');
    assert.equal(d.say('Home.md'), '[[Plans/Trip]] and [r](Plans/Trip.md#Day) and [[Roma 2027.forma]]\n');
    // By hand in the list: the page's title follows.
    await app.rename('Plans/Roma 2027.forma', 'Italy');
    await app.stores.settled();
    assert.equal(rome.doc.sheets[0].rootTopic.title, 'Italy');
    assert.equal(nodes(d, 'Other.forma')[0].title, 'go [[Italy.forma#^a|there]]');
  }

  const title = (store: { edit(f: (doc: ReturnType<typeof readMap>) => boolean): unknown }, words: string): void => { store.edit((doc) => { doc.sheets[0].rootTopic.title = words; return true; }); };
  const there = 'go [[Roma.forma#^a|there]]';

  // ---- a title is typed and the file is moved at once: it moves under its new name
  {
    const d = vault(), app = new App(d, true), rome = await app.stores.open('Plans/Rome.forma');
    const going = app.move(['Plans/Rome.forma'], 'Done');
    title(rome, 'Roma');
    assert.deepEqual((await going)!.moved.map((m) => m.to), ['Done/Roma.forma']);
    await app.mover.idle();
    assert.equal(nodes(d, 'Other.forma')[0].title, there);
  }

  // ---- a page gets another name while its folder waits for the answer, or just after it moved: the links know the end of it
  for (const when of ['asked', 'moved']) {
    const d = vault(), app = new App(d, true), rome = await app.stores.open('Plans/Rome.forma');
    app.updates = false; // (so that it is asked)
    const host = (app.mover as unknown as { host: MoverHost }).host, { ask, moved } = host;
    if (when === 'asked') host.ask = async (q) => { title(rome, 'Roma'); await app.stores.settled(); return ask(q); };
    else host.moved = (m) => { moved(m); if (m.dir) { title(rome, 'Roma'); app.stores.flush(); } };
    host.all = async () => { await app.stores.settled(); return { items: d.items(), more: false }; };
    d.put('Other.forma', map('other', [node('c', 'go [[Plans/Rome.forma#^a|there]] and [r](Plans/Rome.forma)')]));
    await app.move(when === 'asked' ? ['Plans/Rome.forma', 'Plans/Trip.md'] : ['Plans'], 'Done');
    await app.mover.idle();
    await app.stores.settled();
    assert.ok(d.map.has(when === 'asked' ? 'Done/Roma.forma' : 'Done/Plans/Roma.forma'), `${when}: ${[...d.map.keys()].join()}`);
    const links = nodes(d, 'Other.forma')[0].title;
    if (when === 'moved') assert.equal(links, 'go [[Roma.forma#^a|there]] and [r](Roma.forma)', when);
    else assert.match(links!, /Rome/, 'the setting is off, so the title moved no links');
    assert.equal(d.kept, null);
  }

  // ---- the power is cut while the links follow a new title: the next start does the rest
  {
    let cuts = 0;
    for (let n = 0; ; n++) {
      const d = vault(), app = new App(d, true), rome = await app.stores.open('Plans/Rome.forma');
      d.left = n;
      title(rome, 'Roma');
      await app.stores.settled();
      await app.mover.idle();
      const cut = d.left <= 0;
      d.left = Infinity;
      if (d.map.has('Plans/Roma.forma')) {
        const next = new App(d, true);
        await next.mover.resume();
        await next.stores.settled();
        assert.equal(nodes(d, 'Other.forma')[0].title, there, `cut after ${n}`);
        assert.match(d.say('Home.md'), /\[\[Roma/);
        cuts++;
      } else {
        await new App(d, true).mover.resume();
        assert.match(nodes(d, 'Other.forma')[0].title!, /Rome/, 'it did not get the name, so no link has it');
      }
      assert.equal(d.kept, null);
      if (!cut) break;
    }
    assert.ok(cuts >= 4, `cut ${cuts} times`);
  }

  // ---- a note is locked for a moment, and a space for good: looked at again, then named; once
  {
    const d = vault(), app = new App(d), host = (app.mover as unknown as { host: MoverHost }).host, { read, readBytes } = host;
    let first = true;
    host.read = async (p) => { if (p === 'Home.md' && first) { first = false; throw new Error('locked'); } return read(p); };
    host.readBytes = async (p) => { if (p === 'Other.forma') throw new Error('locked'); return readBytes(p); };
    const { answer } = app;
    const done = await app.move(['Plans/Trip.md', 'Plans/Rome.forma'], 'Done');
    assert.equal(answer, 'links');
    assert.deepEqual(done!.failed, ['Other.forma']);
    assert.match(d.say('Home.md'), /^\[\[Trip\]\]/);
    assert.deepEqual((await app.move(['Done/Trip.md'], ''))!.failed, ['Other.forma'], 'locked still');
    host.readBytes = readBytes;
    d.put('Bad.forma', 'no map');
    assert.deepEqual([(await app.move(['Trip.md'], 'Done'))!.failed, (await app.move(['Done/Trip.md'], ''))!.failed], [['Bad.forma'], []], 'broken: said once');
  }

  // ---- the folder cannot be read just after the files moved: that is said, and the links follow before the next go
  {
    const d = vault(), app = new App(d);
    let n = 0;
    app.reading = () => { if (++n === 2) throw new Error('the drive is away'); };
    const done = await app.move(['Plans/Trip.md', 'Plans/Rome.forma'], 'Done');
    assert.deepEqual([done!.later, done!.moved.length, app.mover.canUndo], ['the drive is away', 2, true]);
    assert.match(d.say('Home.md'), /^\[\[Plans/);
    assert.notEqual(d.kept, null);
    await app.move(['Plans/Side.md'], '');
    assert.match(d.say('Home.md'), /^\[\[Trip\]\] and \[r\]\(Trip\.md/);
    assert.deepEqual([app.behind.length, d.kept], [1, null]);
    // One that stayed is not moved at the next start because of that.
    const e = vault(), two = new App(e);
    n = 0;
    two.reading = () => { if (++n === 2) throw new Error('the drive is away'); };
    e.stuck.add('Plans/Side.md');
    assert.deepEqual((await two.move(['Plans/Trip.md', 'Plans/Side.md'], 'Done'))!.left.map((x) => x.path), ['Plans/Side.md']);
    e.stuck.clear();
    await new App(e).mover.resume();
    assert.ok(e.map.has('Plans/Side.md') && e.map.has('Done/Trip.md') && e.kept === null);
    assert.match(e.say('Home.md'), /^\[\[Trip\]\]/);
    // Taken back at once: the look at the notes that was begun for the links just before does not put them there again.
    const f = vault(), three = new App(f), looks: (() => void)[] = [];
    n = 0;
    three.reading = () => { if (++n === 2) throw new Error('the drive is away'); };
    (three.mover as unknown as { host: MoverHost }).host.wait = () => new Promise((go) => { looks.push(go); });
    const old = f.say('Home.md');
    await three.move(['Plans/Trip.md'], 'Done');
    await three.mover.undo();
    assert.equal(f.say('Home.md'), old);
    for (let i = 0; i < 6; i++) { for (const go of looks.splice(0)) go(); for (let k = 0; k < 200; k++) await null; }
    assert.equal(f.say('Home.md'), old);
  }

  // ---- renamed in the list, and by its title back again before the links followed; and links left by choice, but not a title's
  for (const links of ['links', 'files'] as const) {
    const d = vault(), app = new App(d, true), rome = await app.stores.open('Plans/Rome.forma');
    const host = (app.mover as unknown as { host: MoverHost }).host, old = nodes(d, 'Other.forma')[0].title;
    for (let i = 0; i <= MANY; i++) d.put(`n${i}.md`, '[[Rome.forma]]'); // (so that it is asked)
    app.answer = links;
    let once = false;
    host.all = async () => {
      await app.stores.settled();
      if (!once && d.map.has('Plans/Roma.forma')) { once = true; title(rome, links === 'links' ? 'Rome' : 'Romulus'); await app.stores.settled(); }
      return { items: d.items(), more: false };
    };
    await app.rename('Plans/Rome.forma', 'Roma');
    await app.stores.settled();
    await app.mover.idle();
    if (links === 'links') assert.deepEqual([d.map.has('Plans/Rome.forma'), nodes(d, 'Other.forma')[0].title, d.say('n1.md')], [true, old, '[[Rome.forma]]']);
    else assert.deepEqual([d.map.has('Plans/Romulus.forma'), d.kept], [true, null]);
  }

  // ---- what Obsidian's own files say of a note without its ending, and links in a card
  {
    const d = vault(), app = new App(d);
    d.put('Card.canvas', JSON.stringify({ nodes: [{ text: 'See [[Plans/Trip]]' }] }));
    d.put('List.base', 'filters: file.hasLink("Plans/Trip")\n');
    d.put('In.base', "filters: 'file.inFolder(\"Plans\")'\n");
    d.put('Not.canvas', JSON.stringify({ nodes: [{ text: 'Plans/Trip was good. [[Rome]]', file: 'Plans/Trip.md.png' }] }));
    await app.move(['Plans/Trip.md'], 'Done');
    assert.deepEqual(app.asked[0].others, ['Card.canvas', 'List.base']);
    await app.move(['Plans'], 'Done');
    assert.deepEqual(app.asked[1].others, ['In.base', 'List.base', 'Not.canvas'], 'everything that starts with the folder');
  }

  // ---- a note with a conflict copy beside it: only the link is changed, the copy stays for the person
  {
    const d = vault(), app = new App(d), copy = 'Home.sync-conflict-20261201-101010-ABC1234.md';
    d.put(copy, 'other words\n');
    await app.move(['Plans/Trip.md'], 'Done');
    await app.stores.settled();
    assert.equal(d.say(copy), 'other words\n');
    assert.equal(d.say('Home.md'), '[[Trip]] and [r](Trip.md#Day) and [[Rome]]\n');
  }
  // ---- a new link whose words led to another file before: a second look, and the next start, leave it as it is
  for (const crash of [false, true]) {
    for (let n = 0; n < 40; n++) {
      const d = new Disk(), app = new App(d), typed = '[[a/X]] and [[b/X]] [[Other]]';
      for (const p of ['a/X.md', 'c/b/X.md', 'a/pic.png', 'a/b/pic.png', 'c/pic.png']) d.put(p, 'x');
      d.put('n.md', '[[a/X]] and [[b/X]]');
      d.put('a/b/p.md', '![](../pic.png) ![](./pic.png)');
      d.put('S.forma', map('s', [node('l', '[[a/X]] and [[b/X]]')]));
      d.folders.add('b');
      let times = 0;
      if (!crash) app.meanwhile = () => { if (times++ === 0 && n === 1) d.put('n.md', typed); };
      const go = (a: App): Promise<unknown> => a.mover.move((items) => [...planMove(['a/X.md'], 'b', items, []).groups, ...planMove(['a/b/p.md'], 'a', items, []).groups]);
      if (crash) d.left = n;
      await go(app).catch(() => {});
      for (let i = 0; i < 200; i++) await null;
      if (crash ? d.left > 0 : n === 1) n = 40;
      d.left = Infinity;
      if (crash && n % 2 === 1 && d.say('n.md') === '[[a/X]] and [[b/X]]') d.put('n.md', typed); // (typed in Obsidian before the app is started again)
      if (crash) { const next = new App(d); await next.mover.resume(); await next.stores.settled(); for (let i = 0; i < 200; i++) await null; }
      if (!d.map.has('b/X.md')) continue;
      assert.match(d.say('n.md'), /^\[\[\/?b\/X(\.md)?\]\] and \[\[c\/b\/X\]\]( \[\[Other\]\])?$/, `${crash} ${n}`);
      const r = nodes(d, 'S.forma')[0].title;
      assert.equal(r, d.say('n.md').replace(' [[Other]]', ''), `${crash} ${n}`);
      assert.equal(d.say('a/p.md'), '![](./pic.png) ![](b/pic.png)', `${crash} ${n}`);
      assert.equal(d.kept, null);
    }
  }

  // ---- a Node with the link, or that shows the note, was deleted: when Ctrl+Z brings it back it leads there still
  {
    const d = vault(), app = new App(d), rome = await app.stores.open('Plans/Rome.forma');
    rome.edit((doc) => { doc.sheets[0].rootTopic.children!.detached = []; return true; });
    await app.move(['Plans/Trip.md'], 'Done');
    let ended = 0;
    rome.attach({ typing: true, settle: () => { ended++; }, changed: () => {} } as unknown as Parameters<typeof rome.attach>[0]);
    await app.move(['Home.md'], 'Done');
    assert.equal(ended, 0, 'typing goes on in a map that has nothing to do with it');
    rome.step(false, null);
    const [a, b] = detachedOf(rome.doc.sheets[0].rootTopic);
    assert.deepEqual([a.title, (b.formaDoc as { file: string }).file], ['[[Trip]]', 'Done/Trip.md']);
  }
  // ---- a note that is no UTF-8 (an old one, written in GBK): it is not written, or its words were gone, and that is said
  {
    const d = vault(), app = new App(d), old = Uint8Array.from([0xc4, 0xe3, 0xba, 0xc3, ...utf.encode(' [[Plans/Trip]]')]);
    d.put('Old.md', old);
    const done = await app.move(['Plans/Trip.md'], 'Done');
    for (let i = 0; i < 200; i++) await null;
    assert.deepEqual(done!.failed, ['Old.md']);
    assert.deepEqual(d.map.get('Old.md')!.bytes, old);
  }
  console.log('moves/mover: ok');
})().catch((e) => { console.error(e); process.exit(1); });
