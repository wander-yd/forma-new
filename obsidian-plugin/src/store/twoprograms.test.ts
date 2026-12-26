// Two programs have the same file open and save it about the same time (Obsidian with the plugin and Forma's own app,
// docs/design/standalone-app.md §5; docs/design/file-sync.md §12): no change may go away without a word. Every change is
// a word that is nowhere else, and is looked for in the file and in the copies beside it when all is quiet. The time is
// made up, so a round is the same each time. Run with `npm test`; N=<rounds> for more.
import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newForma, readMap, writeMap } from '../forma';
import { DOC_KEY } from '../dockey';
import { setTask } from '../planner/model';
import { PlannerStore } from '../planner/store';
import { FilterStore } from '../tasks/filters';
import { ViewHost, type ViewEffects } from '../viewhost';
import { type RawTopic, attached } from '../xmind';
import type { MapStore } from './mapstore';
import { MapStores } from './registry';
import { MemoryVersions } from './saves';

/** Made-up time: what is to happen, in order. */
class Time {
  now = 0;
  private readonly todo: { at: number; n: number; run: () => void }[] = [];
  private n = 0;
  at(ms: number, run: () => void): void { this.todo.push({ at: this.now + ms, n: this.n++, run }); }
  wait(ms: number): Promise<void> { return new Promise((done) => { this.at(ms, done); }); }
  /** Lets everything happen that is to come. */
  async quiet(): Promise<void> {
    for (;;) {
      await new Promise((done) => { setImmediate(done); });
      if (this.todo.length === 0) return;
      this.todo.sort((a, b) => a.at - b.at || a.n - b.n);
      const next = this.todo.shift()!;
      this.now = next.at;
      next.run();
    }
  }
}

/** How two programs come to the one disk. */
interface Ways {
  /** How long after a write the other program hears of it (ms). */
  notice: number;
  /** Do they take turns at a file (Files.exclusive)? */
  turns: boolean;
}

class Disk {
  readonly data = new Map<string, { bytes: Uint8Array; at: number }>();
  readonly programs: { heard(path: string): void }[] = [];
  private readonly held = new Map<string, Promise<void>>();
  private seed: number;
  constructor(readonly time: Time, readonly ways: Ways, seed: number) { this.seed = seed + 1; }

  below(n: number): number { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return (this.seed >> 8) % n; }
  text(path: string): string { return new TextDecoder().decode(this.data.get(path)!.bytes); }
  put(path: string, bytes: Uint8Array): void { this.data.set(path, { bytes, at: this.time.now }); }

  /** The files as program [me] sees them: every step takes a moment, and what it does is done at the end of it. */
  files(me: () => { heard(path: string): void } | null): Files {
    const { data, time } = this;
    const step = (): Promise<void> => time.wait(1 + this.below(this.below(5) ? 4 : 120)); // (now and then the disk is slow)
    const get = (p: string): Uint8Array => { const f = data.get(p); if (!f) throw new Error(`${p} not found`); return f.bytes; };
    const write = (p: string, bytes: Uint8Array): void => {
      this.put(p, bytes);
      for (const x of this.programs) if (x !== me()) time.at(this.ways.notice, () => x.heard(p));
    };
    const files: Files = {
      exists: async (p) => { await step(); return data.has(p); },
      read: async (p) => { await step(); return new TextDecoder().decode(get(p)); },
      write: async (p, text) => { await step(); write(p, new TextEncoder().encode(text)); },
      mkdir: async () => {},
      readBytes: async (p) => { await step(); return get(p); },
      writeBytes: async (p, b) => { await step(); write(p, b); },
      modified: async (p) => data.get(p)?.at ?? null,
      list: async () => [...data.keys()],
      trash: async (p) => { await step(); data.delete(p); },
    };
    if (!this.ways.turns) return files;
    files.exclusive = async (path, work) => {
      const before = this.held.get(path) ?? Promise.resolve();
      let done = (): void => {};
      this.held.set(path, new Promise((r) => { done = r; }));
      await before;
      try { return await work(); } finally { done(); }
    };
    return files;
  }
}

const effects: ViewEffects = {
  cancelReveal: () => {}, render: () => {}, edit: () => {}, insertInEditor: () => false,
  plainNote: (text) => ({ w: 40, h: 20, lines: [text] }), notice: () => {},
};

/** A program with the map open. */
class Program {
  readonly stores: MapStores;
  store!: MapStore;
  readonly host = new ViewHost(effects);
  readonly told: string[] = [];
  constructor(readonly disk: Disk) {
    this.stores = new MapStores(disk.files(() => this), (_p, m) => this.told.push(m), {
      now: () => new Date(1_800_000_000_000 + disk.time.now), versions: new MemoryVersions(), wait: (ms) => disk.time.wait(ms),
    });
    disk.programs.push(this);
  }
  heard(path: string): void { this.stores.changedOutside(path); }
  async open(path: string): Promise<this> {
    void this.stores.open(path).then((s) => { this.store = s; this.host.attach(s); });
    await this.disk.time.quiet();
    return this;
  }
  /** A new Node with the word [w] under the Node called [under]. */
  add(under: string, w: string): void {
    const find = (t: RawTopic): RawTopic | undefined => (t.title === under ? t : attached(t).map(find).find((x) => x));
    this.host.change(() => { ((find(this.host.doc!.sheets[0].rootTopic)!.children ??= {}).attached ??= []).push({ id: `i${w}`, title: w }); return `i${w}`; });
  }
}

const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
function mapOf(root: RawTopic): Uint8Array {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = root;
  return writeMap(doc, 'forma');
}

/** Every word of [words] that is in no file on [disk]. */
function missing(disk: Disk, words: readonly string[]): string[] {
  const all = [...disk.data].map(([p, f]) => (p.endsWith('.forma') ? JSON.stringify(readMap(f.bytes).sheets) : disk.text(p))).join('\n');
  return words.filter((w) => !new RegExp(`\\b${w}\\b`).test(all));
}

interface Outcome { rounds: number; bad: number; words: number; lost: number; copies: number; /** How often a program said that it merged. */ merged: number; first?: string }
function count(out: Outcome, seed: number, words: string[], lost: string[], wrong = ''): void {
  out.rounds++;
  out.words += words.length;
  out.lost += lost.length;
  if (lost.length === 0 && !wrong) return;
  out.bad++;
  out.first ??= `round ${seed}: ${lost.join(', ') || wrong}`;
}
const none = (): Outcome => ({ rounds: 0, bad: 0, words: 0, lost: 0, copies: 0, merged: 0 });

/** Two programs, each putting new Nodes in its own branch, [apart] ms after each other. */
async function maps(rounds: number, ways: Ways, apart: number, root: () => RawTopic, more: (d: Disk) => void = () => {}): Promise<Outcome> {
  const out = none();
  for (let seed = 1; seed <= rounds; seed++) {
    const time = new Time(), disk = new Disk(time, ways, seed);
    disk.put('Life.forma', mapOf(root()));
    more(disk);
    const a = await new Program(disk).open('Life.forma'), b = await new Program(disk).open('Life.forma');
    const words: string[] = [];
    let t = 0;
    for (let i = 0; i < 2 + disk.below(3); i++) {
      t += apart * 2 + 400 + disk.below(500);
      const first = disk.below(2) ? a : b, second = first === a ? b : a;
      for (const [p, at] of [[first, t], [second, t + (apart ? apart - 30 + disk.below(60) : disk.below(3))]] as const) {
        const w = `w${seed}x${words.length}q`;
        words.push(w);
        time.at(at, () => p.add(p === a ? 'A' : 'B', w));
      }
    }
    await time.quiet();
    await Promise.all([a, b].flatMap((p) => [p.stores.settled()]).concat([time.quiet()]));
    const lost = missing(disk, words), copies = [...disk.data.keys()].filter((p) => p.includes('conflict')).length;
    // Both show what the file has.
    const shown = [a, b].map((p) => JSON.stringify(words.filter((w) => JSON.stringify(p.store.doc.sheets).includes(`"${w}"`))));
    out.copies += copies;
    out.merged += [...a.told, ...b.told].filter((m) => m.includes('also changed')).length;
    count(out, seed, words, lost, shown[0] === shown[1] ? '' : `they show ${shown.join(' and ')}`);
  }
  return out;
}

/** Two programs, each with an hour of the same day, [apart] ms after each other. One that is told the day changed reads it and does it again. */
async function days(rounds: number, ways: Ways, apart: number): Promise<Outcome> {
  const out = none();
  for (let seed = 1; seed <= rounds; seed++) {
    const time = new Time(), disk = new Disk(time, ways, seed), date = '2026-12-26', words: string[] = [];
    const edit = async (hour: number, at: number): Promise<void> => {
      const store = new PlannerStore(disk.files(() => null)), w = `w${seed}x${hour}q`;
      words.push(w);
      const read = await store.load(date);
      store.remember(date, read.text);
      await time.wait(at);
      if ((await store.save(setTask(read.day, hour, { file: 'Life.forma', id: w }, w))) !== 'changed') return;
      const again = await store.load(date);
      store.remember(date, again.text);
      await store.save(setTask(again.day, hour, { file: 'Life.forma', id: w }, w));
    };
    void edit(9, 200 + disk.below(4));
    void edit(14, 200 + (apart ? apart - 30 + disk.below(60) : disk.below(4)));
    await time.quiet();
    count(out, seed, words, missing(disk, words));
  }
  return out;
}

/** The same for the list of saved filters, which is read, changed and written in one go. */
async function filters(rounds: number, ways: Ways, apart: number): Promise<Outcome> {
  const out = none();
  for (let seed = 1; seed <= rounds; seed++) {
    const time = new Time(), disk = new Disk(time, ways, seed), words = [`w${seed}x1q`, `w${seed}x2q`];
    words.forEach((w, i) => time.at(i * apart + disk.below(4), () => { void new FilterStore(disk.files(() => null)).change({ do: 'put', id: w, name: w, chips: [] }); }));
    await time.quiet();
    count(out, seed, words, missing(disk, words));
  }
  return out;
}

const N = Number(process.env.N ?? 12);
/** ONLY=<words>: just those (with N). */
const wanted = (what: string): boolean => what.includes(process.env.ONLY ?? '');
const plain = (): RawTopic => node('root', node('A'), node('B'));
const say = (what: string, o: Outcome): void => { if (process.env.N) console.log(`  ${what}: ${o.bad} of ${o.rounds} rounds bad, ${o.lost} of ${o.words} lost, ${o.copies} copies, ${o.merged} merged${o.first ? ` (${o.first})` : ''}`); };
const failed: string[] = [];
const ok = (what: string, o: Outcome): void => { say(what, o); if (o.bad > 0) failed.push(`${what}: ${o.bad} of ${o.rounds} rounds, ${o.lost} of ${o.words} words lost, ${o.copies} copies; ${o.first ?? ''}`); };

async function run(): Promise<void> {
  // An .md has no save ids, so there only turns help. (Both adding lines to one .md in the same moment can leave a copy
  // of the map beside it: nothing is lost, and nobody types in two programs at once.)
  const doc = (): RawTopic => node('root', { id: 'doc', title: 'Tasks', [DOC_KEY]: { file: 'Tasks.md', view: 'branch' } } as RawTopic);
  const md = (d: Disk): void => d.put('Tasks.md', new TextEncoder().encode('- A\n- B\n'));
  for (const [apart, when] of [[0, 'at once'], [100, '0.1 s apart']] as const) for (const turns of [true, false]) for (const notice of [20, 300]) {
    const about = `${when}${notice > 100 ? ', heard late' : ''}${turns ? '' : ', no turns'}`;
    // The save ids alone are enough for a map (on a phone the programs cannot take turns).
    if (wanted(`a map ${about}`)) ok(`a map ${about}`, await maps(N, { notice, turns }, apart, plain));
    if (!turns && !process.env.N) continue; // (what is lost without turns is only counted when asked)
    const note = turns ? ok : say;
    if (wanted(`an .md ${about}`)) note(`an .md ${about}`, await maps(N, { notice, turns }, apart, doc, md));
    // Whoever was told 'saved' has it in the file.
    if (wanted(`a day ${about}`)) note(`a day ${about}`, await days(N * 5, { notice, turns }, apart));
    if (wanted(`filters ${about}`)) note(`filters ${about}`, await filters(N * 5, { notice, turns }, apart));
  }
  // One after the other, as a person does: each program just shows what the other saved. Nothing is merged, no copy is made.
  if (wanted('one after the other')) for (const o of [await maps(N, { notice: 300, turns: true }, 1500, plain), await maps(N, { notice: 300, turns: true }, 1500, doc, md)]) {
    ok('one after the other', o);
    assert.deepEqual([o.merged, o.copies], [0, 0], 'a file that goes on from the last save here is only read in');
  }

  assert.deepEqual(failed, [], failed.join('\n'));
  console.log('ok - two programs save one file');
}

export const twoProgramsDone = run();
twoProgramsDone.catch((e) => { console.error(e); process.exit(1); });
