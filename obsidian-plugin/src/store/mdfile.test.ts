// Reading and writing the .md files a map shows (EM2): nothing is written over that was not read, a write is read back,
// and a file changed elsewhere is merged by line. Run with `npm test`.
import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { MdFile, MdFiles, type MdUser, RETRY } from './mdfile';

class Texts implements Files {
  data = new Map<string, string>();
  times = new Map<string, number>();
  at = 100;
  writes: string[] = [];
  /** How many of the next writes do not land (nothing is said, as Obsidian does just after typing in a tab). */
  drop = 0;
  /** Runs once, just before the next write lands: another app writes the file. */
  under: (() => void) | null = null;
  constructor(files: Record<string, string>) { for (const [p, t] of Object.entries(files)) this.put(p, t); }
  put(p: string, t: string): void { this.data.set(p, t); this.times.set(p, this.at); }
  async exists(p: string) { return this.data.has(p); }
  async read(p: string) { const t = this.data.get(p); if (t === undefined) throw new Error('not found'); return t; }
  async write(p: string, t: string) { this.writes.push(p); this.put(p, t); }
  async mkdir() {}
  async readBytes(p: string) { return new TextEncoder().encode(await this.read(p)); }
  async writeBytes(p: string, b: Uint8Array) { this.put(p, new TextDecoder().decode(b)); }
  async modified(p: string) { return this.times.get(p) ?? null; }
  async process(p: string, change: (now: string) => string) {
    this.under?.();
    this.under = null;
    const now = await this.read(p), next = change(now);
    if (next === now) return;
    if (this.drop > 0) { this.drop--; return; }
    this.writes.push(p);
    this.put(p, next);
  }
}
const user = (): MdUser & { heard: (string | null | undefined)[]; moved: string[] } => {
  const heard: (string | null | undefined)[] = [], moved: string[] = [];
  return { heard, moved, mdChanged: (m) => heard.push(m.text), mdMoved: (from, to, old) => moved.push(`${old} > ${to.path}${from === to ? '' : ' (another)'}`) };
};
const when = new Date(2026, 11, 23, 21, 5);
const COPY = 'N (conflict 2026-12-23 2105).md';

async function run(): Promise<void> {
  // Read and written: only over what is there; the same text is not written; whoever wrote is not told, the others are.
  {
    const files = new Texts({ 'N.md': 'a\nb\n' });
    const mds = new MdFiles(files), A = user(), B = user();
    const md = mds.open('N.md', A);
    assert.equal(mds.open('N.md', B), md, 'one for the whole plugin');
    assert.equal(md.text, undefined);
    await md.read();
    assert.equal(md.text, 'a\nb\n');
    assert.deepEqual([A.heard, B.heard], [['a\nb\n'], ['a\nb\n']]);
    assert.deepEqual(await md.write({ text: 'a\nb\n', base: 'a\nb\n', at: 200 }, A), { ok: true, copies: [] });
    assert.deepEqual(files.writes, []);
    assert.deepEqual(await md.write({ text: 'a\nB\n', base: 'a\nb\n', at: 200 }, A), { ok: true, copies: [] });
    assert.equal(files.data.get('N.md'), 'a\nB\n');
    assert.deepEqual([A.heard.length, B.heard], [1, ['a\nb\n', 'a\nB\n']]);
    assert.equal(mds.changed('N.md'), true);
    await mds.idle();
    assert.equal(A.heard.length, 1, 'our own write, told by the vault, is no news');
    assert.equal(mds.changed('Other.md'), false);
    mds.close(md, A);
    mds.close(md, B);
    assert.equal(mds.size, 0);
  }
  // A write that does not land and says nothing: seen by reading back, and the maps are told to try again after a wait.
  {
    const files = new Texts({ 'N.md': 'a\n' });
    const waits: number[] = [];
    let go = (): void => {}, now = 0;
    const md = new MdFile(files, 'N.md', { now: () => new Date(now), wait: (ms) => { waits.push(ms); now += ms; return new Promise((ok) => { go = ok; }); } });
    await md.read();
    let told = 0;
    md.users.add({ mdChanged() { told++; }, mdMoved() {} });
    const again = async (): Promise<void> => { go(); await new Promise((ok) => setTimeout(ok)); await md.idle(); };
    files.drop = 1;
    assert.deepEqual(await md.write({ text: 'A\n', base: 'a\n', at: 200 }), { ok: false, why: 'failed', copies: [], soon: true });
    assert.deepEqual([waits, told, md.text], [RETRY.slice(0, 1), 0, 'a\n']);
    await again();
    assert.equal(told, 1);
    assert.deepEqual(await md.write({ text: 'A\n', base: 'a\n', at: 200 }), { ok: true, copies: [] });
    await again(); // (nothing waits any more)
    assert.deepEqual([files.data.get('N.md'), waits.length, told], ['A\n', 1, 2]); // (told of the new text)
    // It never lands: said after the last try, then tried once a minute, and what is known of the file is what is there.
    files.drop = 99;
    waits.length = 0;
    const soon: unknown[] = [];
    for (let i = 0; i < 5; i++) { const r = await md.write({ text: 'X\n', base: 'A\n', at: 200 }); soon.push(r.ok || r.soon); await again(); }
    assert.deepEqual(soon, [true, true, true, false, false]);
    assert.deepEqual([waits, told], [[...RETRY, 60_000, 60_000], 7]);
    assert.equal(md.text, 'A\n');
    // The next write still works.
    files.drop = 0;
    assert.equal((await md.write({ text: 'X\n', base: 'A\n', at: 200 })).ok, true);
    assert.equal(files.data.get('N.md'), 'X\n');
  }
  // There, and another program has it for a moment: read as soon as it can be, and the maps are told.
  {
    const files = new Texts({ 'N.md': 'a' });
    const read = files.read.bind(files);
    let go = (): void => {}, told = 0;
    const waits: number[] = [];
    files.read = async () => { throw new Error('EBUSY'); };
    const md = new MdFile(files, 'N.md', { wait: (ms) => { waits.push(ms); return new Promise((ok) => { go = ok; }); } });
    md.users.add({ mdChanged() { told++; }, mdMoved() {} });
    for (let i = 0; i < 5; i++) await md.read();
    assert.deepEqual(waits, RETRY.slice(0, 1));
    assert.deepEqual([md.text, told], [undefined, 0]);
    files.read = read;
    go();
    await new Promise((ok) => setTimeout(ok));
    await md.idle();
    assert.deepEqual([md.text, told], ['a', 1]);
  }
  // Changed elsewhere before the write, and once more under it: both sides' lines are there.
  {
    const files = new Texts({ 'N.md': 'a\nb\nc\nd' });
    const md = new MdFile(files, 'N.md', {});
    await md.read();
    files.put('N.md', 'a\nb\nC\nd');
    files.under = () => files.put('N.md', 'a\nb\nC\nD');
    assert.deepEqual(await md.write({ text: 'A\nb\nc\nd', base: 'a\nb\nc\nd', at: 200 }), { ok: true, copies: [] });
    assert.equal(files.data.get('N.md'), 'A\nb\nC\nD');
    assert.equal(md.text, 'A\nb\nC\nD');
  }
  // The same line on both sides: the later one stays, the other whole text is in a conflict copy, made before the write.
  for (const [at, kept, copied] of [[200, 'mine', 'theirs'], [50, 'theirs', 'mine']] as const) {
    const files = new Texts({ 'N.md': 'theirs\nb', [COPY]: 'an older copy' });
    const md = new MdFile(files, 'N.md', { now: () => when });
    const r = await md.write({ text: 'mine\nb', base: 'a\nb', at });
    const second = COPY.replace(').md', ') 2.md');
    assert.deepEqual(r, { ok: true, copies: [second] });
    assert.equal(files.data.get('N.md'), `${kept}\nb`);
    assert.equal(files.data.get(second), `${copied}\nb`);
    assert.equal(files.data.get(COPY), 'an older copy', 'a copy is never written over');
  }
  // Nothing changed here: a newer file stays as it is.
  {
    const files = new Texts({ 'N.md': 'new' });
    const md = new MdFile(files, 'N.md');
    assert.equal((await md.write({ text: 'old', base: 'old', at: 999 })).ok, true);
    assert.deepEqual([files.data.get('N.md'), files.writes, md.text], ['new', [], 'new']);
  }
  // Gone: it is never made again.
  {
    const files = new Texts({});
    const mds = new MdFiles(files), A = user();
    const md = mds.open('N.md', A);
    assert.deepEqual(await md.write({ text: 'x', base: null, at: 1 }, A), { ok: false, why: 'missing', copies: [] });
    assert.equal(files.data.size, 0);
    files.put('N.md', 'back');
    mds.changed('N.md');
    await mds.idle();
    assert.equal(md.text, 'back');
    files.data.delete('N.md');
    mds.deleted('N.md');
    await mds.idle();
    assert.deepEqual(A.heard, ['back', null]);
  }
  // No process() (the web version): read, compared and written.
  {
    const files = new Texts({ 'N.md': 'a\nb' });
    (files as Files).process = undefined;
    const md = new MdFile(files, 'N.md');
    files.put('N.md', 'a\nB');
    assert.equal((await md.write({ text: 'A\nb', base: 'a\nb', at: 200 })).ok, true);
    assert.equal(files.data.get('N.md'), 'A\nB');
  }
  // The mark at the start of a file that one way of reading gives and another does not is no change, and stays.
  {
    const files = new Texts({ 'N.md': '\uFEFFa\nb' });
    const read = files.read.bind(files);
    const md = new MdFile({ ...files, exists: files.exists.bind(files), write: files.write.bind(files), mkdir: files.mkdir, readBytes: files.readBytes.bind(files), writeBytes: files.writeBytes.bind(files), process: files.process.bind(files), read: async (p) => (await read(p)).replace('\uFEFF', '') }, 'N.md');
    assert.equal((await md.write({ text: 'a\nB', base: 'a\nb', at: 200 })).ok, true);
    assert.equal(files.data.get('N.md'), '\uFEFFa\nB');
  }
  // Renamed, by itself and with its folder; an old name still leads to it; onto a name a map already waits for.
  {
    const files = new Texts({ 'x/N.md': 'n' });
    const mds = new MdFiles(files), A = user(), B = user();
    const md = mds.open('x/N.md', A);
    mds.renamed('x', 'y');
    mds.renamed('y/N.md', 'y/M.md');
    assert.deepEqual([md.path, A.moved], ['y/M.md', ['x/N.md > y/N.md', 'y/N.md > y/M.md']]);
    assert.equal(mds.now('x/N.md'), 'y/M.md');
    assert.equal(mds.now('other.md'), 'other.md');
    const wanted = mds.open('W.md', B);
    mds.renamed('y/M.md', 'W.md');
    assert.deepEqual(A.moved.slice(2), ['y/M.md > W.md (another)']);
    assert.equal(mds.open('W.md', A), wanted);
    mds.renamed('W.md', 'x/N.md'); // back to a name it had: no circle
    assert.equal(mds.now('y/M.md'), 'x/N.md');
    assert.equal(mds.now('x/N.md'), 'x/N.md');
  }
}
void run().then(() => console.log('md files ok'), (e) => { console.error(e); process.exit(1); });
