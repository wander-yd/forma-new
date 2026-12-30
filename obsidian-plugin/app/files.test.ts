// The files and the folder of Forma's own app, as its page asks for them (app/files.ts, app/places.ts), with a stand-in for
// the Rust side: that one is tested by itself (app/files/tests/) and with the page in the real window (smoke/winapp.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newForma, readMap } from '../src/forma';
import { OPEN_SCHEMES } from '../src/note/href';
import { MapStores } from '../src/store/registry';
import { MemoryVersions } from '../src/store/saves';
import { WebVault } from '../web/vault';
import { AppFiles, type Invoke, webPages } from './files';
import { titleOf } from '../src/linktitle';
import { AppPlaces } from './places';

const pause = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** The Rust side: the files of each folder in memory, one lock per file, and what was asked for. */
class Rust {
  readonly files = new Map<string, { bytes: Uint8Array; mtime: number }>();
  readonly locks = new Map<string, string>();
  readonly asked: string[] = [];
  noLocks = false;
  unplugged = false;
  time = 1000;
  empty = false;
  picked: { id: string; name: string } | null = null;

  readonly invoke: Invoke = async (command, args, options) => {
    await pause(1);
    if (command === 'folder_pick' || command === 'folder_saved') return this.picked;
    const raw = args instanceof Uint8Array;
    const a = (raw ? { folder: options!.headers.folder, path: decodeURIComponent(options!.headers.path) } : args) as { folder: string; path: string; token?: string };
    const at = `${a.folder}:${a.path}`, f = this.files.get(at);
    if (command !== 'stat') this.asked.push(`${command} ${at}`);
    switch (command) {
      case 'exists': return this.files.has(at);
      case 'stat': if (this.unplugged) throw `${a.path}: the drive is not there`; return f ? { mtime: f.mtime, size: f.bytes.length } : null;
      case 'read': if (!f) throw `${a.path}: not found`; return f.bytes.slice().buffer; // (a Rust error comes as text)
      case 'write': {
        assert.ok(raw && /^[\x20-\x7e]*$/.test(options!.headers.path), 'bytes as they are, and a header of plain letters');
        if (options!.headers.new === '1' && f) throw `There is already something at ${a.path}`;
        if (a.path === 'locked.md') throw 'locked.md: another program has it';
        this.files.set(at, { bytes: args.slice(), mtime: ++this.time });
        return { mtime: this.time, size: args.length };
      }
      case 'rename': {
        const { from, to } = a as unknown as { from: string; to: string };
        if (this.files.has(`${a.folder}:${to}`)) throw `There is already something at ${to}`;
        this.files.set(`${a.folder}:${to}`, this.files.get(`${a.folder}:${from}`)!);
        this.files.delete(`${a.folder}:${from}`);
        return null;
      }
      case 'rmdir': return a.path === 'empty';
      case 'trash': case 'recycle': {
        if (command === 'recycle' && a.path.endsWith('.md')) return false;
        const to = `.trash/${a.path.slice(a.path.lastIndexOf('/') + 1)}`;
        if (!f) return command === 'recycle';
        this.files.delete(at);
        if (command === 'recycle') return true;
        this.files.set(`${a.folder}:${to}`, f);
        return to;
      }
      case 'put_back': case 'copy': {
        const { kept, from, to } = a as unknown as { kept: string; from: string; to: string };
        if (this.files.has(`${a.folder}:${to}`)) throw `There is already something at ${to}`;
        const old = `${a.folder}:${command === 'copy' ? from : kept}`;
        this.files.set(`${a.folder}:${to}`, this.files.get(old)!);
        if (command === 'put_back') this.files.delete(old);
        return null;
      }
      case 'walk': this.asked.push(`hidden ${(a as unknown as { hidden: boolean }).hidden}`); return { items: [], more: false };
      case 'copy_files': this.asked.push(`copied ${(a as unknown as { paths: string[] }).paths.join(' ')}`); return null;
      case 'open_file': case 'show_file': return null;
      case 'lock_take': {
        if (this.noLocks) return null;
        assert.ok(!this.locks.has(at), 'the page waits for its own turns itself');
        this.locks.set(at, `t${++this.time}`);
        return this.locks.get(at);
      }
      case 'lock_leave': assert.equal(this.locks.get(at), a.token); this.locks.delete(at); return null;
      case 'entries': return this.empty ? [] : [{ name: 'b.md', dir: false, mtime: 5, size: 2 }, { name: '旅行', dir: true, mtime: 0, size: 0 }, { name: 'a.forma', dir: false, mtime: 6, size: 3 }];
      default: throw `no command ${command}`;
    }
  };
}

async function run(): Promise<void> {
  {
    const rust = new Rust(), told: string[] = [];
    const files = new AppFiles(rust.invoke, 'one', (p, b, m) => told.push(`${p} ${b.length} ${m}`));
    await files.write('旅行/计划 %.md', 'é');
    assert.equal(await files.read('旅行/计划 %.md'), 'é');
    assert.deepEqual(told, ['旅行/计划 %.md 2 1001'], 'the vault hears of the write, with the time the file then has');
    assert.equal(await files.modified('旅行/计划 %.md'), 1001);
    assert.equal(await files.modified('no.md'), null);
    await assert.rejects(files.readBytes('no.md'), (e) => e instanceof Error && /not found/.test(e.message));
    await assert.rejects(files.write('locked.md', 'x'), (e) => e instanceof Error && /another program/.test(e.message));
    assert.equal(told.length, 1, 'a write that failed is not told');
    assert.deepEqual((await files.names('x')).map((e) => `${e.kind} ${e.path}`), ['directory x/旅行', 'file x/a.forma', 'file x/b.md']);
    assert.deepEqual(await files.list(''), ['a.forma', 'b.md']);

    // Another place, never over what is there; the links are the window's business (Files.rename is not given here).
    await files.write('here.md', 'h');
    await files.move('here.md', '旅行/here.md');
    assert.equal(await files.read('旅行/here.md'), 'h');
    await assert.rejects(files.move('旅行/here.md', '旅行/计划 %.md'), (e) => e instanceof Error && /already/.test(e.message));
    assert.equal(files.rename, undefined);
    assert.deepEqual([await files.removeEmpty('empty'), await files.removeEmpty('旅行')], [true, false]);

    // Deleted, and back; a copy; never over what is there.
    await files.copy('旅行/here.md', 'copy.md');
    assert.equal(await files.recycle('旅行/here.md'), false, 'the bin takes none from here');
    assert.equal(await files.toTrash('旅行/here.md'), '.trash/here.md');
    assert.equal(await files.exists('旅行/here.md'), false);
    await assert.rejects(files.putBack('.trash/here.md', 'copy.md'), /already/);
    await files.putBack('.trash/here.md', '旅行/here.md');
    assert.deepEqual([await files.read('旅行/here.md'), await files.read('copy.md')], ['h', 'h']);
    await assert.rejects(files.copy('copy.md', '旅行/here.md'), /already/);

    // From outside: never over what is there, and the vault is not told (it may be one of thousands). To the clipboard.
    await files.writeNew('旅行/new.png', new Uint8Array([1]));
    await assert.rejects(files.writeNew('旅行/here.md', new Uint8Array([1])), /already/);
    assert.equal(await files.read('旅行/here.md'), 'h');
    assert.ok(!told.some((t) => t.includes('new.png')));
    await files.toClipboard(['a/b.pdf', '旅行']);
    assert.equal(rust.asked[rust.asked.length - 1], 'copied a/b.pdf 旅行');

    // A picture beside the map is not read until it is asked for; the folder's list is not a look at any file.
    assert.deepEqual((await files.entries('x', (n) => n.endsWith('.md'))).map((e) => e.looked), [true, false, true]);
    assert.deepEqual((await files.names('x')).map((e) => e.looked), [true, false, false]);

    // A drive that went for a moment: no file is told as deleted.
    rust.files.set('one:x/b.md', { bytes: new Uint8Array(2), mtime: 5 });
    const vault = new WebVault(files), told2: string[] = [];
    await vault.refresh('x');
    assert.deepEqual(vault.list().map((f) => f.path), ['x/a.forma', 'x/b.md']);
    vault.onChange((e, p) => told2.push(`${e} ${p}`));
    rust.unplugged = true;
    await assert.rejects(files.stat('x/b.md'), /not there/);
    rust.empty = true;
    await assert.rejects(vault.refresh('x'));
    assert.deepEqual(told2, []);
    rust.unplugged = rust.empty = false;

    // The window's file list, and a file handed to the computer's own program.
    rust.asked.length = 0;
    assert.deepEqual(await files.walk(true), { items: [], more: false });
    await files.openOutside('a/b.pdf');
    await files.showInFolder('a/b.pdf');
    assert.deepEqual(rust.asked, ['walk one:undefined', 'hidden true', 'open_file one:a/b.pdf', 'show_file one:a/b.pdf']);

    // Turns: one after the other for one file, whatever the work does; the lock goes back; without a lock the work is done too.
    const order: string[] = [];
    const work = (n: string) => async (): Promise<void> => { order.push(`${n} in`); await pause(5); order.push(`${n} out`); if (n === 'b') throw new Error('full'); };
    const all = await Promise.allSettled([files.exclusive('p', work('a')), files.exclusive('p', work('b')), files.exclusive('p', work('c'))]);
    assert.deepEqual(all.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled']);
    assert.deepEqual(order, ['a in', 'a out', 'b in', 'b out', 'c in', 'c out']);
    assert.equal(rust.locks.size, 0);
    rust.noLocks = true;
    assert.equal(await files.exclusive('p', async () => 7), 7);
  }

  // A map is saved in one turn: looked at, then written, with the lock held.
  {
    const rust = new Rust(), files = new AppFiles(rust.invoke, 'one');
    await files.writeBytes('Plan.forma', newForma());
    const stores = new MapStores(files, () => {}, { versions: new MemoryVersions() });
    const store = await stores.open('Plan.forma');
    rust.asked.length = 0;
    store.edit((doc) => { doc.sheets[0].rootTopic.title = 'Changed'; return true; });
    await stores.settled();
    const at = (c: string): number => rust.asked.indexOf(`${c} one:Plan.forma`);
    assert.ok(at('lock_take') >= 0 && at('lock_take') < at('read') && at('read') < at('write') && at('write') < at('lock_leave'), rust.asked.join(', '));
    assert.equal(readMap(rust.files.get('one:Plan.forma')!.bytes).sheets[0].rootTopic.title, 'Changed');
  }

  // Another folder is picked while a save of the first is on its way: it goes to the first.
  {
    const rust = new Rust(), hear = new Set<(e: { payload: unknown }) => void>();
    const places = new AppPlaces(rust.invoke, async (_event, on) => { hear.add(on as (e: { payload: unknown }) => void); return () => { hear.delete(on as (e: { payload: unknown }) => void); }; });
    assert.equal(await places.saved(), null);
    assert.equal(await places.pick(), null, 'none was picked');
    rust.picked = { id: 'one', name: 'Notes' };
    const one = (await places.pick())!;
    const late = one.files(() => {}).write('Plan.md', 'first');
    rust.picked = { id: 'two', name: 'Other' };
    const two = (await places.pick())!;
    await Promise.all([late, two.files(() => {}).write('Plan.md', 'second')]);
    assert.deepEqual([...rust.files].map(([p, f]) => `${p} ${new TextDecoder().decode(f.bytes)}`), ['one:Plan.md first', 'two:Plan.md second']);

    // What changed is told by its path; of the other place nothing; too much to name is "all".
    const heard: (string[] | 'all' | undefined)[] = [];
    const stop = await two.watch('a', (f) => heard.push(f));
    const say = (payload: unknown): void => { for (const h of hear) h({ payload }); };
    say({ folder: 'two', paths: ['a/x.md', 'a/y.md', 'z.png'] });
    say({ folder: 'one', paths: ['a/x.md'] });
    say({ folder: 'two', paths: [] });
    assert.deepEqual(heard, [['a/x.md', 'a/y.md', 'z.png'], 'all']);
    stop!();
    assert.equal(hear.size, 0);
  }
  // A web page's title, asked of the Rust side: how it answered on the first line, then the page, as bytes or as a list.
  {
    const page = '<title>Trip\nto 罗马</title>', asked: unknown[] = [];
    for (const list of [false, true]) {
      const fetch = webPages(async (command, args) => {
        asked.push([command, args]);
        const all = new TextEncoder().encode(`[200,"text/html; charset=utf-8",42]\n${(args as { head: boolean }).head ? '' : page}`);
        return list ? [...all] : all.buffer;
      });
      assert.deepEqual(await fetch('https://a.example/x', 'HEAD'), { status: 200, type: 'text/html; charset=utf-8', length: 42, bytes: new Uint8Array() });
      assert.equal(await titleOf(fetch, 'https://a.example/x'), 'Trip to 罗马');
    }
    assert.deepEqual(asked[0], ['web_page', { url: 'https://a.example/x', head: true }]);
  }
  // The Rust side passes on the links that the page opens outside, and no others.
  const passed = /matches!\(url\.scheme\(\), ([^)]*)\)/.exec(readFileSync('app/shell/src/main.rs', 'utf8'))![1];
  assert.deepEqual(passed.split('|').map((x) => x.trim().replace(/"/g, '')).sort(), [...OPEN_SCHEMES].sort());
  console.log('ok - the app\u2019s files, as its page asks for them');
}

export const appFilesDone = run();
appFilesDone.catch((e) => { console.error(e); process.exit(1); });
