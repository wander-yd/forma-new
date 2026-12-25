// Syncthing's own conflict copy of an .md that a space shows (docs/design/file-sync.md §7, review 2026-12-24, finding 2):
// what both devices wrote is in the file, and words that are not are kept and said. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newForma, readMap, writeMap } from '../forma';
import { type SeenText, mergeCopy, startOf } from './mdcopy';
import { MdFiles } from './mdfile';
import { MapStores } from './registry';
import { MemoryVersions } from './saves';

const enc = new TextEncoder(), dec = new TextDecoder();
class Disk implements Files {
  data = new Map<string, Uint8Array>();
  times = new Map<string, number>();
  trashed: string[] = [];
  at = 1000;
  /** How many of the next writes of text do not land. */
  drop = 0;
  put(p: string, t: string | Uint8Array): void { this.data.set(p, typeof t === 'string' ? enc.encode(t) : t); this.times.set(p, this.at++); }
  text(p: string): string | undefined { const b = this.data.get(p); return b && dec.decode(b); }
  names(): string[] { return [...this.data.keys()].filter((p) => p !== 'Life.forma').sort(); }
  async exists(p: string) { return this.data.has(p); }
  async read(p: string) { const t = this.text(p); if (t === undefined) throw new Error('not found'); return t; }
  async write(p: string, t: string) { this.put(p, t); }
  async mkdir() {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error('not found'); return b; }
  async writeBytes(p: string, b: Uint8Array) { this.put(p, b); }
  async modified(p: string) { return this.times.get(p) ?? null; }
  async list(folder: string) { return [...this.data.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder); }
  async trash(p: string) { this.trashed.push(p); this.data.delete(p); }
  async process(p: string, change: (now: string) => string) {
    const now = await this.read(p), next = change(now);
    if (next === now) return;
    if (this.drop > 0) { this.drop--; return; }
    this.put(p, next);
  }
}

const COPY = 'Board.sync-conflict-20261225-131300-ABCDEFG.md';
const OURS = 'Board (conflict 2026-12-25 1312).md';
const START = '## Todo\n- [ ] Papers\n- [ ] Outline\n- [ ] Eggs\n\n## Lab\n- [ ] Book\n';
const map = (): Uint8Array => {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { detached: [{ id: 'board', title: 'Board', position: { x: 0, y: 300 }, formaKanban: { open: true }, formaDoc: { file: 'Board.md', view: 'board' } }] } };
  return writeMap(doc, 'forma');
};
/** What time it is. */
const clock = { now: new Date(2026, 11, 25, 13, 12) };
async function world(text = START): Promise<{ disk: Disk; told: string[]; open(): Promise<MapStores>; stores: MapStores }> {
  const disk = new Disk(), told: string[] = [], versions = new MemoryVersions(() => clock.now.getTime());
  disk.put('Life.forma', map());
  disk.put('Board.md', text);
  const open = async (): Promise<MapStores> => {
    const stores = new MapStores(disk, (_p, m) => told.push(m), { now: () => clock.now, versions });
    await stores.open('Life.forma');
    await stores.settled();
    return stores;
  };
  return { disk, told, open, stores: await open() };
}

async function run(): Promise<void> {
  // The map is open. Each device changed the file before they met: Syncthing has the other's text as the file and this one's beside it.
  for (const first of ['file', 'copy']) {
    const { disk, told, stores } = await world();
    const mine = START.replace('[ ] Papers', '[x] Papers').replace('- [ ] Book\n', '- [ ] Book\n- [ ] Mine\n');
    disk.put('Board.md', mine);
    stores.changedOutside('Board.md');
    await stores.settled();
    const come = { file: (): void => { disk.put('Board.md', START.replace('- [ ] Outline\n', '- [ ] Outline\n- [ ] Theirs\n')); stores.changedOutside('Board.md'); }, copy: (): void => { disk.put(COPY, mine); stores.changedOutside(COPY); } };
    // (Syncthing renames the file first, so for a moment there is none.)
    if (first === 'copy') { disk.data.delete('Board.md'); come.copy(); await stores.settled(); assert.deepEqual(disk.names(), [COPY], 'nothing is done while the file is not there'); come.file(); }
    else { come.file(); await stores.settled(); come.copy(); }
    await stores.settled();
    assert.equal(disk.text('Board.md'), '## Todo\n- [x] Papers\n- [ ] Outline\n- [ ] Theirs\n- [ ] Eggs\n\n## Lab\n- [ ] Book\n- [ ] Mine\n', `the ${first} first: what both wrote is in the file`);
    assert.deepEqual([disk.names(), disk.trashed], [['Board.md'], [COPY]], 'and the copy goes to the trash');
    assert.deepEqual(told.filter((m) => m.includes(COPY)), [`${COPY} (Syncthing's conflict copy of Board.md) is merged in and moved to the trash.`]);
    const shown = JSON.stringify((await stores.open('Life.forma')).doc.sheets);
    assert.ok(shown.includes('"Mine"') && shown.includes('"Theirs"'), 'the map shows both');
  }
  // Left while the map was closed: merged in when it is opened, from the text this device saw before.
  {
    const { disk, told, open } = await world();
    disk.put(COPY, START.replace('[ ] Papers', '[x] Papers'));
    disk.put('Board.md', `${START}- [ ] Theirs\n`);
    disk.put('Other.sync-conflict-20261225-131300-ABCDEFG.md', 'not of a file shown here\n');
    await open();
    assert.equal(disk.text('Board.md'), `${START.replace('[ ] Papers', '[x] Papers')}- [ ] Theirs\n`);
    assert.deepEqual(disk.names(), ['Board.md', 'Other.sync-conflict-20261225-131300-ABCDEFG.md']);
    assert.equal(told.length, 1);
    const writes = disk.at;
    await open();
    assert.deepEqual([told.length, disk.at], [1, writes], 'nothing more the next time');
  }
  // Both changed the same line: the later one is in the file; the other text is kept under Forma's own name, so it is merged by nobody again.
  {
    const { disk, told, stores, open } = await world();
    disk.put(COPY, START.replace('Outline', 'Outline for Ann'));
    disk.put('Board.md', START.replace('Outline', 'Outline for Bob'));
    stores.changedOutside(COPY);
    await stores.settled();
    assert.equal(disk.text('Board.md'), START.replace('Outline', 'Outline for Bob'));
    assert.deepEqual([disk.names(), disk.text(OURS)], [[OURS, 'Board.md'], START.replace('Outline', 'Outline for Ann')]);
    assert.match(told.join(), /Not in it, .*"Outline for Ann"\. The other text is kept in Board \(conflict 2026-12-25 1312\)\.md\./);
    disk.put('Board.md', START);
    await open();
    assert.equal(disk.text('Board.md'), START, 'a line taken out afterwards does not come back');
  }
  // A write that does not land: the copy stays, and it is merged in the next time something is done to the file.
  {
    const { disk, stores } = await world();
    disk.drop = 1;
    disk.put(COPY, `${START}- [ ] Mine\n`);
    stores.changedOutside(COPY);
    await stores.settled();
    assert.deepEqual([disk.names(), disk.text('Board.md')], [['Board.md', COPY], START]);
    stores.changedOutside('Board.md');
    await stores.settled();
    assert.deepEqual([disk.names(), disk.text('Board.md')], [['Board.md'], `${START}- [ ] Mine\n`]);
  }
  // Both devices find the copy at the same moment: they come to the same text.
  {
    const a = await world(), b = await world();
    for (const w of [a, b]) {
      w.disk.put(COPY, `${START}- [ ] One\n`);
      w.disk.put('Board.md', START.replace('- [ ] Eggs\n', '- [ ] Eggs\n- [ ] Two\n'));
      w.stores.changedOutside(COPY);
      await w.stores.settled();
    }
    assert.equal(a.disk.text('Board.md'), b.disk.text('Board.md'));
  }

  // Thirteen cards typed here one by one while the devices were apart: this device keeps too few texts to know where they started,
  // and none of the cards is taken for one the other deleted.
  {
    const { disk, stores } = await world();
    let mine = START;
    for (let i = 1; i <= 13; i++) { mine += `- [ ] Mine ${i}\n`; disk.put('Board.md', mine); stores.changedOutside('Board.md'); await stores.settled(); }
    disk.put('Board.md', `${START}- [ ] Theirs\n`);
    stores.changedOutside('Board.md');
    disk.put(COPY, mine);
    stores.changedOutside(COPY);
    await stores.settled();
    for (let i = 1; i <= 13; i++) assert.ok(disk.text('Board.md')!.includes(`Mine ${i}\n`), `Mine ${i}`);
    assert.deepEqual(disk.names(), ['Board.md']);
  }
  // The copy cannot be taken away: it is merged once, also after the map is opened again.
  {
    const { disk, told, stores, open } = await world();
    disk.trash = async () => {};
    disk.put(COPY, `${START}- [ ] Mine\n`);
    stores.changedOutside(COPY);
    await stores.settled();
    assert.deepEqual(told, [`${COPY} (Syncthing's conflict copy of Board.md) is merged in; it can be deleted.`]);
    disk.put('Board.md', START);
    clock.now = new Date(2027, 2, 1);
    disk.put('Board.md', `${START}- [ ] Later\n`);
    await open();
    disk.put('Board.md', START);
    await open();
    assert.deepEqual([disk.text('Board.md'), told.length], [START, 1], 'what was deleted since does not come back, months later either');
    clock.now = new Date(2026, 11, 25, 13, 12);
  }
  // The same after its folder got another name.
  {
    const versions = new MemoryVersions(), disk = new Disk(), files = new MdFiles(disk, { versions }), user = { mdChanged() {}, mdMoved() {} };
    disk.trash = async () => {};
    disk.put('Work/Board.md', START);
    disk.put(`Work/${COPY}`, `${START}- [ ] Mine\n`);
    await files.open('Work/Board.md', user).read();
    await files.idle();
    assert.equal(disk.text('Work/Board.md'), `${START}- [ ] Mine\n`);
    const next = new Disk(), again = new MdFiles(next, { versions });
    next.put('Job/Board.md', START);
    next.put(`Job/${COPY}`, `${START}- [ ] Mine\n`);
    await versions.move('Work', 'Job');
    await again.open('Job/Board.md', user).read();
    await again.idle();
    assert.equal(next.text('Job/Board.md'), START);
  }

  // Which text both started from: the newest that came to this device and whose new words both have.
  const seen = (...texts: string[]): SeenText[] => texts.map((text) => ({ text, outside: true }));
  {
    const [t0, t1, t2] = ['a\nb\n', 'a\nb\nnew card\n', 'a\nb\nnew card\nmine only\n'];
    assert.equal(startOf(seen(t0, t1, t2), 'a\nb\nnew card\nx\n', `${t2}y\n`), t1, 'a text only this device had is not one');
    assert.equal(startOf(seen(t0, t1), 'a\nx\n', 'b\ny\n'), null, 'nothing speaks for one');
    assert.equal(startOf(seen(t0, t1), t1, `${t1}x\n`), null, 'one of the two themselves is not');
    // (Typed here, and the same words there by chance: the other device never had the first of them.)
    const here = ['a\n', 'a\ncall the plumber\n', 'a\ncall the plumber\nmilk\n', 'a\ncall the plumber\nmilk\neggs\n'].map((text, i) => ({ text, outside: i === 0 }));
    assert.equal(mergeCopy(here, 'a\nmilk\n', here[3].text).text, 'a\ncall the plumber\nmilk\neggs\n');
    // (Ticked on one of them: it stays ticked.)
    assert.equal(mergeCopy(seen('- [ ] a\n- [ ] b\n', '- [x] a\n- [ ] b\n'), '- [ ] a\n- [ ] b\n- [ ] c\n', '- [x] a\n- [ ] b\n- [ ] d\n').text, '- [x] a\n- [ ] b\n- [ ] d\n- [ ] c\n');
  }
  // A text older than the one they started from: what came since is there once, and ticked where one of them ticked it.
  {
    const start = seen('- [ ] q\n', '- [ ] q\n- [ ] a\n');
    const r = mergeCopy(start, '- [ ] q\n- [ ] a\n- [ ] b\n- [ ] x\n', '- [ ] q\n- [ ] a\n- [x] b\n- [ ] y\n');
    assert.deepEqual([r.sure, r.text], [true, '- [ ] q\n- [ ] a\n- [x] b\n- [ ] y\n- [ ] x\n']);
  }
  // Deleted on one device: where it is sure that this one had seen the line it goes, and the text with it is kept; else it stays. Both are said.
  for (const sure of [true, false]) {
    const { disk, told, stores } = await world();
    const one = `${START}- [ ] Both know this\n`, both = `${one}- [ ] And this\n`;
    if (sure) for (const t of [one, both]) { disk.put('Board.md', t); stores.changedOutside('Board.md'); await stores.settled(); }
    const from = sure ? both : START;
    disk.put(COPY, from.replace('- [ ] Eggs\n', ''));
    disk.put('Board.md', `${from}- [ ] Last\n`);
    stores.changedOutside(COPY);
    await stores.settled();
    assert.equal(disk.text('Board.md'), `${sure ? from.replace('- [ ] Eggs\n', '') : from}- [ ] Last\n`);
    assert.deepEqual([disk.names(), disk.trashed], [sure ? [OURS, 'Board.md'] : ['Board.md'], [COPY]]);
    assert.ok(told.join().endsWith(sure ? 'Not in it, since the other device changed or deleted it: "Eggs". The other text is kept in Board (conflict 2026-12-25 1312).md.'
      : 'moved to the trash. Only one of the two still had "Eggs": that stays, so delete it again if it was deleted.'), told.join());
  }
  // No text from before is known: all that only one of them has stays, and of a line both have the file's version does.
  {
    const file = '---\nstate: b\n---\n# T\n- [ ] a\n- [ ] Call Bob now\n- [ ] c\n', copy = '---\nstate: a\n---\n# T\n- [x] a\n- [ ] Call Bob\n- [ ] d\n- [ ] c\n';
    const r = mergeCopy(seen(file.replace('b\n', 'c\n').replace('Bob now', 'Bob later')), file, copy);
    assert.equal(r.text, '---\nstate: b\n---\n# T\n- [x] a\n- [ ] Call Bob now\n- [ ] d\n- [ ] c\n');
    assert.deepEqual([r.sure, r.lost, r.stays], [false, { file: [], copy: ['state: a', '- [ ] Call Bob'] }, []], 'and what the copy had else is named');
    // (What this device saw last says which of the two was changed.)
    assert.match(mergeCopy(seen(file.replace('b\n', 'c\n')), file, copy).text, /Call Bob\n/);
  }
  // Added and written here, then deleted here: the other device still has it, so it is back, and that is said, also where the start is sure.
  {
    const O = `${START}- [ ] Both\n`, own = `${O}- [ ] X\n`, r = mergeCopy([...seen(START, O), { text: own, outside: false }, { text: O, outside: false }], `${own}- [ ] theirs\n`, `${O}- [ ] mine\n`);
    assert.deepEqual([r.sure, r.stays], [true, ['X']]);
  }
  // Two lines typed here one after another, in an Obsidian tab, and the other device happened to write one of them too: it never had the first.
  {
    const texts = seen('- x\n', '- x\n- call Bob\n', '- x\n- call Bob\n- milk\n');
    const r = mergeCopy(texts, '- x\n- call Bob\n- milk\n- bread\n', '- x\n- milk\n');
    assert.deepEqual([r.text, r.sure], ['- x\n- call Bob\n- milk\n- bread\n', false]);
    // (Two that both have say that it had the line, and took it out.)
    const more = [...texts, ...seen('- x\n- call Bob\n- milk\n- eggs\n')];
    assert.equal(mergeCopy(more, '- x\n- call Bob\n- milk\n- eggs\n- bread\n', '- x\n- milk\n- eggs\n').text, '- x\n- milk\n- eggs\n- bread\n');
  }
  // The same where the texts from before that are not kept any more: the oldest one kept has cards only this device ever had.
  {
    const { disk, stores } = await world('- [ ] Papers\n');
    let mine = '- [ ] Papers\n';
    for (let i = 1; i <= 13; i++) { mine += `- [ ] ${i === 6 ? 'milk' : `Mine ${i}`}\n`; disk.put('Board.md', mine); stores.changedOutside('Board.md'); await stores.settled(); }
    disk.put(COPY, mine);
    disk.put('Board.md', '- [ ] Papers\n- [ ] milk\n- [ ] Theirs\n');
    stores.changedOutside(COPY);
    await stores.settled();
    for (const l of [...mine.split('\n'), '- [ ] Theirs']) assert.ok(disk.text('Board.md')!.includes(l), l);
  }
  // A card that is newer than the start, WIP on one device and done on the other: the later one is there, and the other is kept.
  {
    const r = mergeCopy(seen('- q\n', '- q\n- a\n'), '- q\n- a\n- [/] b\n', '- q\n- a\n- [x] b\n');
    assert.deepEqual([r.sure, r.text, r.clash], [true, '- q\n- a\n- [/] b\n', true]);
  }
  // Two paragraphs, one from each device, stay two; the lines of a list stay together.
  {
    const start = 'T\n\nintro\n\n';
    assert.equal(mergeCopy([], `${start}mine here\n`, `${start}other stuff\n`).text, `${start}other stuff\n\nmine here\n`);
    assert.equal(mergeCopy([], `${start}- mine\n`, `${start}- other\n`).text, `${start}- other\n- mine\n`);
  }
  // Not sure where they started, but this device saw the file before: a card moved to another lane on one of the two is moved.
  {
    const S = '## Todo\n- [ ] Papers\n- [ ] Eggs\n\n## Done\n- [ ] Old\n', moved = '## Todo\n- [ ] Eggs\n\n## Done\n- [ ] Papers\n- [ ] Old\n', more = (t: string): string => t.replace('- [ ] Eggs\n', '- [ ] Eggs\n- [ ] New\n');
    for (const [file, copy] of [[more(S), moved], [moved, more(S)]]) {
      const r = mergeCopy(seen(S), file, copy);
      assert.deepEqual([r.text, r.clash, r.lost], [more(moved), false, { file: [], copy: [] }]);
    }
    const r = mergeCopy([], more(S), moved);
    assert.deepEqual([r.text, r.clash], [more(S), true], 'and where that is not known the file has its place, and the other text is kept');
    const sub = '- [ ] A\n  - [ ] sub\n- [ ] B\n';
    assert.equal(mergeCopy(seen(sub), `${sub}- [ ] C\n`, '- [ ] A\n- [ ] B\n  - [ ] sub\n').text, '- [ ] A\n- [ ] B\n  - [ ] sub\n- [ ] C\n');
  }
  // Two new cards that are alike are two cards; one card reworded on both is one.
  {
    const S = '## Todo\n- [ ] Papers\n';
    const r = mergeCopy(seen(S), `${S}- [ ] Email Bob tomorrow\n`, `${S}- [ ] Email\n`);
    assert.deepEqual([r.text, r.lost.copy], [`${S}- [ ] Email\n- [ ] Email Bob tomorrow\n`, []]);
    const both = mergeCopy(seen(S), S.replace('Papers', 'Papers for Bob'), S.replace('Papers', 'Papers for Ann'));
    assert.deepEqual([both.text, both.lost.copy], [S.replace('Papers', 'Papers for Bob'), ['- [ ] Papers for Ann']]);
  }
  // A third device gets the conflict copy before the file: it waits for that, and merges what is there if it does not come.
  for (const comes of [true, false]) {
    const disk = new Disk(), user = { mdChanged() {}, mdMoved() {} }, told: string[] = [];
    let at = 1_000_000, waits: (() => void)[] = [];
    const files = new MdFiles(disk, { versions: new MemoryVersions(), now: () => new Date(at), tell: (_p, m) => told.push(m), wait: () => new Promise((ok) => { waits.push(ok); }) });
    const ring = async (): Promise<void> => { const now = waits; waits = []; now.forEach((f) => f()); await new Promise((ok) => { setTimeout(ok, 0); }); await files.idle(); };
    disk.put('Board.md', START);
    await files.open('Board.md', user).read();
    disk.put(COPY, START.replace('Outline', 'Outline for Ann'));
    files.changed(COPY);
    await files.idle();
    await ring();
    assert.deepEqual([disk.names(), disk.text('Board.md'), told], [['Board.md', COPY], START, []]);
    if (comes) { disk.put('Board.md', `${START}- [ ] Mine\n`); files.changed('Board.md'); await files.idle(); await ring(); }
    else { at += 200_000; await ring(); }
    assert.ok(!disk.names().includes(COPY));
    if (comes) assert.equal(disk.text('Board.md'), `${START.replace('Outline', 'Outline for Ann')}- [ ] Mine\n`);
  }
  // One of two lines that say the same was deleted: it is back, and that is said.
  {
    const S = '# A\n- milk\n- p\n# B\n- milk\n', r = mergeCopy(seen(S), `${S.replace('- milk\n', '')}- new\n`, `${S}- q\n`);
    assert.deepEqual([r.text, r.stays], [`${S}- q\n- new\n`, ['milk']]);
  }
  // Two blocks of code, one from each device, stay two.
  {
    const code = (l: string): string => `\n\`\`\`js\n${l}\n\`\`\`\n`;
    for (const kept of [[], seen('s\n', 't\n')]) assert.equal(mergeCopy(kept, `t\n${code('A=1')}`, `t\n${code('B=2')}`).text.replace(/\n+/g, '\n'), 't\n```js\nB=2\n```\n```js\nA=1\n```\n');
    assert.equal(mergeCopy([], `t\n${code('A=1')}x\n`, `t\n${code('A=1')}`).text, `t\n${code('A=1')}x\n`);
  }
  // Renamed: its texts go with it, and a new file of the old name with the same text has its own.
  {
    const versions = new MemoryVersions(), disk = new Disk(), files = new MdFiles(disk, { versions }), user = { mdChanged() {}, mdMoved() {} };
    disk.put('A.md', START);
    await files.open('A.md', user).read();
    await files.idle();
    disk.put('B.md', START);
    disk.data.delete('A.md');
    files.renamed('A.md', 'B.md');
    await files.idle();
    disk.put('A.md', START);
    files.changed('A.md');
    await files.open('A.md', user).read();
    await files.idle();
    await new Promise((ok) => { setTimeout(ok, 0); });
    assert.deepEqual([(await versions.of('A.md')).length, (await versions.of('B.md')).length], [1, 1]);
  }
  // Renamed while a copy waits: it is still that file's.
  {
    const disk = new Disk(), user = { mdChanged() {}, mdMoved() {} }, told: string[] = [];
    let at = 1_000_000, waits: (() => void)[] = [];
    const files = new MdFiles(disk, { versions: new MemoryVersions(), now: () => new Date(at), tell: (_p, m) => told.push(m), wait: () => new Promise((ok) => { waits.push(ok); }) });
    disk.put('Board.md', START);
    await files.open('Board.md', user).read();
    disk.put(COPY, `${START}- [ ] Theirs\n`);
    files.changed(COPY);
    await files.idle();
    disk.data.set('Work/Plan.md', disk.data.get('Board.md')!);
    disk.times.set('Work/Plan.md', disk.times.get('Board.md')!);
    disk.data.delete('Board.md');
    files.renamed('Board.md', 'Work/Plan.md');
    at += 200_000;
    waits.forEach((f) => f());
    for (let k = 0; k < 3; k++) { await new Promise((ok) => { setTimeout(ok, 0); }); await files.idle(); }
    assert.deepEqual([disk.names(), disk.text('Work/Plan.md'), told.length], [['Work/Plan.md'], `${START}- [ ] Theirs\n`, 1]);
  }
  // Closed and opened again while a copy is merged in: it is merged once.
  {
    const disk = new Disk(), user = { mdChanged() {}, mdMoved() {} }, told: string[] = [], list = disk.list.bind(disk);
    const files = new MdFiles(disk, { versions: new MemoryVersions(), tell: (_p, m) => told.push(m) });
    let go = (): void => {};
    const process = disk.process.bind(disk), held = new Promise<void>((ok) => { go = ok; });
    disk.process = async (p, change) => { await held; return process(p, change); };
    disk.list = list;
    disk.put(COPY, `${START}- [ ] Theirs\n`);
    disk.put('Board.md', START);
    const md = files.open('Board.md', user);
    await md.read();
    await new Promise((ok) => { setTimeout(ok, 0); });
    files.close(md, user);
    const again = files.open('Board.md', user), done = again.read();
    go();
    await done;
    await files.idle();
    await new Promise((ok) => { setTimeout(ok, 0); });
    await files.idle();
    assert.deepEqual([again === md, told.length, disk.text('Board.md')], [true, 1, `${START}- [ ] Theirs\n`]);
    files.close(again, user);
    await new Promise((ok) => { setTimeout(ok, 0); });
    assert.equal(files.size, 0);
  }
  // Not sure where they started: a box is as the device left it that changed it, by what this one saw last.
  {
    const plain = mergeCopy([], '- [ ] Buy milk\n- x\n', '- Buy milk\n- x\n');
    assert.deepEqual([plain.text, plain.lost.copy], ['- [ ] Buy milk\n- x\n', ['- Buy milk']], 'a line made a task is one');
    const S = '- [x] a\n- [ ] b\n- z\n', open = S.replace('[x] a', '[ ] a'), more = `${S}- c\n`;
    for (const [file, copy] of [[open, more], [more, open]]) {
      const r = mergeCopy(seen(S), file, copy);
      assert.deepEqual([r.text, r.clash, r.lost], [`${open}- c\n`, false, { file: [], copy: [] }], 'opened again');
    }
    assert.equal(mergeCopy([], open, more).text, more, 'and ticked where that is not known');
  }
  // The file cannot be written: the texts of many copies are each kept once, however often it is tried.
  {
    const disk = new Disk(), user = { mdChanged() {}, mdMoved() {} }, files = new MdFiles(disk, { versions: new MemoryVersions() });
    disk.process = async () => { throw new Error('locked'); };
    for (let k = 0; k < 8; k++) disk.put(`Board.sync-conflict-20261225-13130${k}-ABCDEFG.md`, START.replace('Outline', `Outline for ${k}`).replace('Eggs\n', `Eggs\n- [ ] New ${k}\n`));
    disk.put('Board.md', START.replace('Outline', 'Outline for Bob'));
    const md = files.open('Board.md', user);
    for (let k = 0; k < 4; k++) { await md.read(true); await files.idle(); await new Promise((ok) => { setTimeout(ok, 0); }); await files.idle(); }
    const kept = disk.names().filter((p) => p.includes('(conflict')).length;
    assert.ok(kept <= 8, `${kept} copies`);
    assert.equal(disk.names().filter((p) => p.includes('sync-conflict')).length, 8);
  }
  // Nor again each time the space is opened; and that it does not work is said once.
  {
    const disk = new Disk(), user = { mdChanged() {}, mdMoved() {} }, versions = new MemoryVersions(), counted: number[] = [];
    disk.process = async () => { throw new Error('locked'); };
    disk.put(COPY, `${START.replace('Outline', 'Outline for Ann')}- [ ] Theirs\n`);
    disk.put('Board.md', START.replace('Outline', 'Outline for Bob'));
    for (let k = 0; k < 3; k++) {
      let waits: (() => void)[] = [];
      const told: string[] = [];
      const files = new MdFiles(disk, { versions, now: () => new Date(2026, 11, 25, 13, k), tell: (_p, m) => told.push(m), wait: () => new Promise((ok) => { waits.push(ok); }) });
      await files.open('Board.md', user).read();
      for (let n = 0; n < 8; n++) { await files.idle(); await new Promise((ok) => { setTimeout(ok, 0); }); const now = waits; waits = []; now.forEach((f) => f()); }
      counted.push(disk.names().filter((p) => p.includes('(conflict')).length);
      assert.deepEqual(told, [`${COPY} (Syncthing's conflict copy of Board.md) is not merged in yet, since Board.md could not be written. It is tried again.`]);
    }
    assert.ok(counted[0] === counted[2], `${counted} copies`);
  }
  // Copies that cannot be read are tried again now and then, one try at a time, whatever else is done to the file.
  {
    const disk = new Disk(), read = disk.read.bind(disk), user = { mdChanged() {}, mdMoved() {} };
    let waits: (() => void)[] = [], locked = true;
    const files = new MdFiles(disk, { versions: new MemoryVersions(), wait: () => new Promise((ok) => { waits.push(ok); }) });
    disk.read = async (p) => { if (locked && p.includes('sync-conflict')) throw new Error('locked'); return read(p); };
    for (const d of ['ABCDEFG', 'HIJKLMN']) disk.put(`Board.sync-conflict-20261225-131300-${d}.md`, `${START}- [ ] ${d}\n`);
    disk.put('Board.md', START);
    await files.open('Board.md', user).read();
    for (let k = 0; k < 10; k++) { files.changed('Board.md'); await files.idle(); assert.ok(waits.length <= 1, `${waits.length} wait`); }
    for (let k = 0; k < 6; k++) { const now = waits; waits = []; now.forEach((f) => f()); await new Promise((ok) => { setTimeout(ok, 0); }); await files.idle(); assert.equal(waits.length, 1); }
    locked = false;
    waits.forEach((f) => f());
    await new Promise((ok) => { setTimeout(ok, 0); });
    await files.idle();
    assert.deepEqual(disk.names(), ['Board.md']);
    assert.ok(disk.text('Board.md')!.includes('ABCDEFG') && disk.text('Board.md')!.includes('HIJKLMN'));
  }
  // Changed, and changed back, before the devices parted: what was seen last is the text that came back.
  {
    const a = '---\nstatus: a\n---\nWords\n', b = a.replace('status: a', 'status: b'), { disk, stores } = await world(a);
    for (const t of [b, a]) { disk.put('Board.md', t); stores.changedOutside('Board.md'); await stores.settled(); }
    disk.put(COPY, `${a}More\n`);
    disk.put('Board.md', b);
    stores.changedOutside(COPY);
    await stores.settled();
    assert.equal(disk.text('Board.md'), `${b}More\n`);
  }
  // A file that was saved with Windows line ends keeps them, and is merged as any other.
  {
    const base = 'a\nb\nc\nboth\n', dos = (t: string): string => t.replace(/\n/g, '\r\n');
    const r = mergeCopy(seen('a\nb\nc\n', base), dos(`${base}- pc card\n`), base.replace('b\n', 'b\n- phone card\n'));
    assert.deepEqual([r.text, r.clash, r.sure], [dos('a\nb\n- phone card\nc\nboth\n- pc card\n'), false, true]);
    assert.equal(mergeCopy([], base, dos(base)).text, base);
    assert.equal(mergeCopy([], 'a\r\nb\nc\r\n', 'a\nb\n').text, 'a\r\nb\nc\r\n', 'nothing new: the file as it is');
  }
  // A line that is part of another word is not in there.
  {
    const old = '- [ ] a\n- [ ] art\n', one = `${old}- [ ] one\n`, base = `${one}- [ ] both\n`, texts = seen(old, one, base);
    const r = mergeCopy(texts, base.replace('art', 'Start thesis'), `${base}- [ ] more\n`);
    assert.deepEqual([r.text, r.lost.copy], [`${base.replace('art', 'Start thesis')}- [ ] more\n`, ['- [ ] art']]);
    const more = mergeCopy(texts, base.replace('art', 'art show'), `${base}- [ ] more\n`);
    assert.deepEqual([more.sure, more.lost.copy], [true, []], 'one that says it and more is that line');
  }
  // The properties of a note stay one block at the very top, merged by their names.
  {
    const props = (...l: string[]): string => ['---', ...l, '---', ''].join('\n'), body = 'A\nB\n';
    assert.equal(mergeCopy(seen('A\n', body), `${props('tags: x')}${body}`, `new\n${body}`).text, `${props('tags: x')}new\n${body}`);
    assert.equal(mergeCopy(seen('A\n', body), `${props('b: 2')}${body}`, `${props('a: 1')}${body}`).text, `${props('b: 2', 'a: 1')}${body}`);
    const both = `${props('a: 1', 'tags:', '  - x', 'old: y')}${body}`, known = seen(both.replace(body, ''), both.replace('B\n', ''), both);
    const r = mergeCopy(known, both.replace('a: 1', 'a: 2'), both.replace('  - x', '  - x\n  - z').replace('old: y\n', ''));
    assert.deepEqual([r.text, r.clash], [`${props('a: 2', 'tags:', '  - x', '  - z')}${body}`, false]);
    const c = mergeCopy(known, both.replace('a: 1', 'a: 2'), both.replace('a: 1', 'a: 3'));
    assert.deepEqual([c.text, c.clash, c.lost.copy], [both.replace('a: 1', 'a: 2'), true, ['a: 3']]);
    assert.equal(mergeCopy([], `${props('a: 1')}${body}`, `${props('b: 2')}${body}`).text, `${props('a: 1', 'b: 2')}${body}`);
  }
  // Lines without a letter are lines too: a copy with only such ones is not an emptied one.
  {
    assert.equal(mergeCopy([], '- [ ] a\n', '- [ ] a\n- [ ] 🎉\n').text, '- [ ] a\n- [ ] 🎉\n');
    const r = mergeCopy([], '- [ ] a\n', '- [ ] 🎉\n???\n');
    assert.ok(r.text.includes('🎉') && r.text.includes('???') && r.text.includes('- [ ] a'), r.text);
    const old = '- [ ] 🎉\n- [ ] a\n', one = `${old}- [ ] one\n`, base = `${one}- [ ] both\n`;
    assert.deepEqual(mergeCopy(seen(old, one, base), base.replace('- [ ] 🎉\n', ''), `${base}- [ ] c\n`).lost.copy, ['- [ ] 🎉']);
    assert.equal(mergeCopy([], '- [ ] a\n', ' \n').text, '- [ ] a\n', 'an emptied one changes nothing');
  }
  // A long text that was written anew on one device takes no time.
  {
    const long = (who: string): string => Array.from({ length: 6000 }, (_, i) => `- [ ] ${who} card number ${i}${who}`).join('\n');
    const start = performance.now();
    mergeCopy([], long('x'), long('y'));
    assert.ok(performance.now() - start < 3000, `${performance.now() - start} ms`);
  }

  // At random: whatever is known, no line goes without being named, and with the text both started from known for sure, what
  // each device did to a line the other left alone is done.
  let sure = 0;
  for (let round = 1; round <= 6000; round++) {
    let seed = round * 104729;
    const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    let n = 0;
    const edit = (list: string[], who: string, only: (i: number) => boolean): string[] => list.flatMap((l, i) => {
      const what = rnd(8);
      if (!only(i) || what > 3) return [l];
      return what === 0 ? [] : what === 1 ? [l, `- [ ] ${who} added ${++n}`] : what === 2 ? [l.replace('[ ]', '[x]')] : [`- [ ] ${who} other ${++n}`];
    });
    const old = Array.from({ length: 3 + rnd(6) }, (_, i) => `- [ ] line${round}n${i}`), mid = [...old, `- [ ] both saw ${round}`], base = [...mid, `- [ ] and this ${round}`];
    const apart = rnd(2) === 0, x = edit(base, 'x', (i) => !apart || i % 3 === 0), y = edit(base, 'y', (i) => !apart || i % 3 === 1);
    const [A, M, B, O, X, Y] = [base, mid, base.slice(0, 1 + rnd(3)), old, x, y].map((l) => `${l.join('\n')}\n`);
    const kept = [[], [O, M, A], [A], [B, O, M, A, X], [Y], [O, Y], [X, Y]][rnd(7)];
    const r = mergeCopy(seen(...kept), X, Y), out = r.text.split('\n');
    const say = `round ${round}: ${JSON.stringify({ kept, X, Y, r }, null, 1)}`;
    const bare = (l: string): string => l.replace(/^- \[.\] /, '');
    for (const [side, lost] of [[x, r.lost.file], [y, r.lost.copy]] as const) for (const l of side) assert.ok(out.some((o) => bare(o) === bare(l)) || lost.includes(l), `${l} is gone without a word, ${say}`);
    // (With an older text to start from, a line that came since and that one of them took out is back.)
    if (!r.sure || !apart || r.clash || base.slice(-2).some((l) => !x.includes(l) || !y.includes(l))) continue;
    sure++;
    for (const [i, l] of base.entries()) {
      const by = i % 3 === 0 ? x : y;
      if (i % 3 === 2) assert.ok(out.includes(l), `${l} was left alone, ${say}`);
      else assert.equal(out.includes(l), by.includes(l), `${l}, ${say}`);
    }
    for (const l of [...x, ...y].filter((z) => /added|other/.test(z))) assert.ok(out.includes(l), `${l}, ${say}`);
  }
  assert.ok(sure > 400, `${sure} rounds with a sure start`);
  console.log('ok - conflict copies of an .md (file-sync.md §7)');
}

export const mdCopyDone = run();
mdCopyDone.catch((e) => { console.error(e); process.exit(1); });
