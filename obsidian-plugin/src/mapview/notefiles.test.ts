// Turn into Markdown file and Bring back into this map (mapview/notefiles.ts, EM3) on real stores and a disk in memory:
// the words are never in no file, the file goes to the trash only when nothing else needs it, a missing file, one that
// moved, another one chosen, and Syncthing's conflict copies. Run with `npm test`.
import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import type { BranchItem } from '../branchpick';
import { docOf, openOf, setDoc } from '../dockey';
import { newForma, readMap, writeMap } from '../forma';
import { layoutTree, type MeasureNote } from '../layout';
import { KEEP_KEY } from '../note/keep';
import { noteText, setNoteText } from '../note/model';
import type { LinkRules } from '../note/movelinks';
import type { MapStore } from '../store/mapstore';
import { NoteFiles } from '../store/notefile';
import { MapStores } from '../store/registry';
import { ViewHost } from '../viewhost';
import { type RawTopic, detachedOf, findTopic } from '../xmind';
import type { PropsSource } from '../ui/propsdialog';
import { type KeepQuestion, NoteFilesFlow } from './notefiles';

const enc = new TextEncoder(), dec = new TextDecoder();
class Disk implements Files {
  data = new Map<string, Uint8Array>();
  trashed: string[] = [];
  writes: string[] = [];
  fail = '';
  text(p: string): string { return dec.decode(this.data.get(p)!); }
  put(p: string, t: string): void { this.data.set(p, enc.encode(t)); }
  async exists(p: string) { return this.data.has(p); }
  async read(p: string) { if (!this.data.has(p)) throw new Error('not found'); return this.text(p); }
  async write(p: string, t: string) { this.put(p, t); }
  async mkdir() {}
  async readBytes(p: string) { const b = this.data.get(p); if (!b) throw new Error('not found'); return b; }
  async writeBytes(p: string, b: Uint8Array) { if (p === this.fail) throw new Error('disk full'); this.writes.push(p); this.data.set(p, b); }
  async trash(p: string) { this.data.delete(p); this.trashed.push(p); }
}
const plain: MeasureNote = (text, width) => ({ w: width ?? 100, h: text.split('\n').length * 20, lines: text.split('\n') });
const MAP = 'Plans/Life.forma';
const TEXT = 'Trip to Japan\n- [ ] Book the flight\nsee [[#^01HAAAAAAAAAAAAAAAAAAAAAAA|A]]';

interface World { disk: Disk; store: MapStore; stores: MapStores; host: ViewHost; flow: NoteFilesFlow; notices: string[]; asked: KeepQuestion[]; answer: 'keep' | 'trash' | null; links: string[]; naming: { here: boolean; spaces: string[] }; spaces: string[]; pickIt: string | null; picks: BranchItem[]; t(id?: string): RawTopic; saved(): RawTopic; opened: string[]; showed: string[]; bottom: number | undefined; props: PropsSource | null; followed: [string, string][] }
async function world(edit?: (root: RawTopic) => void, disk = new Disk()): Promise<World> {
  if (!disk.data.has(MAP)) {
    const doc = readMap(newForma());
    const note: RawTopic = { id: 'n', title: '', formaNote: true, position: { x: 100, y: 100 } };
    setNoteText(note, TEXT);
    doc.sheets[0].rootTopic = { id: 'root', title: 'Life', children: { attached: [{ id: '01HAAAAAAAAAAAAAAAAAAAAAAA', title: 'A' }], detached: [note] } };
    edit?.(doc.sheets[0].rootTopic);
    disk.data.set(MAP, writeMap(doc, 'forma'));
  }
  const notices: string[] = [];
  const stores = new MapStores(disk, (_p, m) => notices.push(m));
  const store = await stores.open(MAP);
  await stores.settled();
  const w = { disk, store, stores, notices, asked: [] as KeepQuestion[], answer: null, links: [] as string[], naming: { here: false, spaces: [] }, spaces: [] as string[], pickIt: null, picks: [] as BranchItem[], opened: [] as string[], showed: [] as string[], props: null, followed: [] as [string, string][] } as unknown as World;
  const linkRules: LinkRules = { resolve: (n) => [...disk.data.keys()].find((p) => p === n || p.endsWith(`/${n}`) || p === `${n}.md` || p.endsWith(`/${n}.md`)) ?? null, textFor: (p) => p, exists: (p) => disk.data.has(p) };
  const host = new ViewHost({ linkRules, render() {}, cancelReveal() {}, edit() {}, insertInEditor: () => false, plainNote: plain, notice: (m) => notices.push(m), filePath: () => MAP, docsLeft: (f) => w.flow.left(f), deleting: (ids) => w.flow.going(ids) });
  host.attach(store);
  w.host = host;
  w.t = (id = 'n') => findTopic(store.doc.sheets[0].rootTopic, id)!;
  w.saved = () => findTopic(readMap(disk.data.get(MAP)!).sheets[0].rootTopic, 'n')!;
  const mds = (): string[] => [...disk.data.keys()].filter((p) => p.endsWith('.md'));
  w.flow = new NoteFilesFlow({
    doc: () => store.doc, path: () => MAP,
    change: (e, select) => host.change(e, false, !select),
    derive: (e) => host.change(e, false, true, true, true),
    saves: () => ({ get failures() { return store.saver.failures; }, readOnly: store.readOnly, idle: () => stores.settled(), asFile: (s) => s }),
    restartUndo: () => store.restartUndo(),
    files: new NoteFiles({ files: disk, notes: () => mds().map((path) => ({ path, size: disk.data.get(path)!.length })) }),
    links: linkRules,
    notes: mds,
    linkedFrom: () => w.links,
    naming: async () => w.naming,
    showing: async () => w.spaces,
    gone: (t) => !!store.saver.docGone?.(t),
    lost: () => store.saver.docsLost?.() ?? [],
    foundMoved: (a, b) => stores.foundMoved(a, b),
    check: () => store.check(),
    forget: (id) => store.saver.forgetDoc?.(id),
    openNote: (p) => w.opened.push(p),
    showProperties: (source) => { w.props = source; },
    follow: (target, from) => { w.followed.push([target, from]); },
    ask: async (q) => { w.asked.push(q); return w.answer; },
    pick: (items, onPick) => { w.picks = items; const i = items.find((x) => x.id === w.pickIt); if (i) onPick(i); },
    notice: (m) => notices.push(m),
    layout: () => layoutTree(store.doc.sheets[0].rootTopic, (t) => ({ w: 100, h: 30, lines: [t] }), plain),
    viewBottom: () => w.bottom,
    show: (id) => { w.showed.push(id); },
    spot: () => ({ x: 0, y: 900 }),
  });
  return w;
}
const MD = 'Plans/Trip to Japan.md';

void (async () => {
  // Into a file: the words are in it, the map has its name and place, and a link to a place of the map names the map.
  const w = await world();
  await w.flow.toFile('n');
  await w.stores.settled();
  const inFile = `${TEXT.replace('[[#^', `[[${MAP}#^`)}\n`;
  assert.equal(w.disk.text(MD), inFile);
  assert.equal(noteText(w.t()), inFile.trimEnd());
  assert.deepEqual([w.saved().title, w.saved().notes, docOf(w.saved())?.file], ['Trip to Japan', undefined, MD]);
  assert.ok(w.disk.writes.indexOf(MD) < w.disk.writes.indexOf(MAP), 'the file is there before the words leave the map');
  assert.deepEqual([w.host.canUndo, w.disk.writes.filter((p) => p === MD).length], [false, 1], 'no undo step, and the file is written once');
  assert.match(w.notices.join('\n'), /Trip to Japan\.md now\. Undo starts again here; Bring back/);

  // Typing in it goes to the file; undo takes it back there.
  w.host.setNoteBody('n', noteText(w.t()).replace('flight', 'train'));
  await w.stores.settled();
  assert.match(w.disk.text(MD), /Book the train/);
  w.host.undo();
  await w.stores.settled();
  assert.equal(w.disk.text(MD), inFile);
  assert.deepEqual(w.notices.length, 1);

  // Back: the map has the words on disk, then the file goes to the trash; the link is the map's own again.
  await w.flow.bringBack('n');
  await w.stores.settled();
  assert.deepEqual([noteText(w.t()), docOf(w.t()), openOf(w.t())], [TEXT, null, null]);
  assert.equal(noteText(w.saved()), TEXT);
  assert.deepEqual([w.disk.trashed, w.asked, w.host.canUndo], [[MD], [], false]);
  assert.match(w.notices[1], /in the trash/);
  // And into a file of the same name again.
  await w.flow.toFile('n');
  await w.stores.settled();
  assert.equal(w.disk.text(MD), inFile);
  assert.equal(noteText(w.t()), inFile.trimEnd());
  assert.ok(openOf(w.t()), 'its text is shown');

  // Something needs the file: asked, and nothing is done until there is an answer.
  w.links = ['Day.md'];
  w.spaces = ['Work.forma'];
  w.disk.put(MD, `---\ntags: [x]\n---\n${inFile}`);
  w.stores.changedOutside(MD);
  await w.stores.settled();
  await w.flow.bringBack('n');
  assert.deepEqual(w.asked.map((q) => [q.file, q.why.length]), [[MD, 3]]);
  assert.match(w.asked[0].why.join(' '), /properties.*Day\.md.*Work\.forma/);
  assert.ok(docOf(w.t()), 'closed without an answer: still the file');
  // Nodes and note boxes that link to it, here and in other Forma files, are asked about too.
  w.naming = { here: true, spaces: ['Trips.forma'] };
  await w.flow.bringBack('n');
  assert.match(w.asked[1].why.join(' '), /in this map links to it.*Trips\.forma/);
  w.answer = 'keep';
  await w.flow.bringBack('n');
  await w.stores.settled();
  assert.equal(noteText(w.t()), TEXT);
  assert.ok(w.disk.data.has(MD));
  assert.match(w.notices[w.notices.length - 1], /still in the vault/);
  // The kept file is not written over by the next one.
  await w.flow.toFile('n');
  await w.stores.settled();
  assert.equal(docOf(w.t())?.file, 'Plans/Trip to Japan 1.md');

  // A file with attachments never goes by itself, and nothing is asked.
  {
    const p = await world((r) => setNoteText((r.children!.detached as RawTopic[])[0], 'Cat\n![[cat.png]]'));
    p.links = ['Day.md'];
    await p.flow.toFile('n');
    await p.flow.bringBack('n');
    await p.stores.settled();
    assert.equal(noteText(p.t()), 'Cat\n![[cat.png]]');
    assert.deepEqual([p.disk.trashed, p.asked, p.disk.data.has('Plans/Cat.md')], [[], [], true]);
    assert.match(p.notices[1], /attachments/);
  }

  // The file cannot be written: nothing changes. The map cannot be saved: the words are in the file.
  {
    const p = await world();
    p.disk.fail = MD;
    await p.flow.toFile('n');
    assert.deepEqual([noteText(p.t()), docOf(p.t()), p.host.canUndo], [TEXT, null, false]);
    assert.match(p.notices[0], /could not write.*nothing was changed/);
    p.disk.fail = MAP;
    await p.flow.toFile('n');
    assert.ok(p.disk.data.has(MD));
    assert.equal(noteText(p.saved()), TEXT, 'and the map on disk still has them too');
    assert.match(p.notices[p.notices.length - 1], /could not be saved yet/);
    // Bringing back while the map cannot be saved keeps the file.
    await p.flow.bringBack('n');
    assert.deepEqual(p.disk.trashed, []);
    assert.match(p.notices[p.notices.length - 1], /is kept/);
  }

  // A file of any kind in the words: the .md is not taken to the trash, not when it comes back and not when it was made for nothing.
  {
    const p = await world((root) => setNoteText(detachedOf(root)[0], 'Poster\n![[design.psd]]'));
    p.disk.put('design.psd', 'x');
    const write = p.disk.writeBytes.bind(p.disk);
    p.disk.writeBytes = async (path, b) => { await write(path, b); if (path.endsWith('.md')) { p.disk.writeBytes = write; p.host.setNoteBody('n', 'Poster\n![[design.psd]]\nmore'); } };
    await p.flow.toFile('n');
    assert.equal(docOf(p.t()), null);
    assert.deepEqual([p.disk.trashed, p.disk.data.has('Plans/Poster.md')], [[], true]);
    assert.match(p.notices[p.notices.length - 1], /changed meanwhile.*Poster\.md was made/);
    await p.flow.toFile('n');
    await p.stores.settled();
    assert.ok(docOf(p.t()));
    await p.flow.bringBack('n');
    assert.equal(docOf(p.t()), null);
    assert.deepEqual(p.disk.trashed, []);
  }

  // Changed on the disk a moment before: not brought back over it.
  {
    const p = await world();
    await p.flow.toFile('n');
    await p.stores.settled();
    p.disk.put(MD, 'other words\n');
    await p.flow.bringBack('n');
    assert.ok(docOf(p.t()));
    assert.match(p.notices[p.notices.length - 1], /not saved yet/);
    await p.stores.settled();
    assert.equal(noteText(p.t()), 'other words');
    // There, but it cannot be read just now: that is not "gone", so nothing is done either.
    const read = p.disk.read;
    p.disk.read = async () => { throw new Error('busy'); };
    await p.flow.bringBack('n');
    assert.ok(docOf(p.t()) && p.disk.data.has(MD));
    assert.match(p.notices[p.notices.length - 1], /cannot be read now/);
    p.disk.read = read;
  }

  // Not there: the name only, known as gone, nothing written; back when it is back.
  {
    const p = await world();
    await p.flow.toFile('n');
    await p.stores.settled();
    const text = p.disk.text(MD);
    p.disk.data.delete(MD);
    p.stores.deleted(MD);
    await p.stores.settled();
    const gone = (): boolean => p.store.saver.docGone!(p.t());
    assert.deepEqual([openOf(p.t()), noteText(p.t()), gone()], [null, 'Trip to Japan', true]);
    p.disk.writes.length = 0;
    p.flow.missing();
    await p.flow.idle();
    await p.flow.bringBack('n');
    assert.match(p.notices[p.notices.length - 1], /cannot find/);
    p.host.change(() => { p.t('01HAAAAAAAAAAAAAAAAAAAAAAA').title = 'B'; return 'n'; });
    await p.stores.settled();
    assert.deepEqual(p.disk.writes, [MAP], 'the missing file is not made again');
    p.disk.put(MD, text);
    p.stores.changedOutside(MD);
    await p.stores.settled();
    assert.deepEqual([noteText(p.t()), gone()], [text.trimEnd(), false]);

    // Moved while the map was closed: found by its words, and the map says so on disk; an undo step from before follows.
    p.host.change(() => { p.t('01HAAAAAAAAAAAAAAAAAAAAAAA').title = 'C'; return 'n'; });
    await p.stores.settled();
    p.disk.data.delete(MD);
    p.disk.put('Old/Japan.md', text);
    const q = await world(undefined, p.disk);
    assert.ok(q.store.saver.docGone!(q.t()));
    q.flow.missing();
    await q.flow.idle();
    await q.stores.settled();
    assert.deepEqual([docOf(q.t())?.file, noteText(q.t()), docOf(q.saved())?.file], ['Old/Japan.md', text.trimEnd(), 'Old/Japan.md']);
    assert.match(q.notices[0], /was moved: it is Old\/Japan\.md/);

    // Another one chosen by hand.
    q.disk.data.delete('Old/Japan.md');
    q.stores.deleted('Old/Japan.md');
    q.disk.put('Diary.md', 'dear diary\n');
    q.disk.put('Diary.sync-conflict-20261223-101010-ABC1234.md', 'x\n');
    await q.stores.settled();
    q.pickIt = 'Diary.md';
    q.flow.choose('n');
    await q.stores.settled();
    assert.deepEqual(q.picks.map((x) => x.id), ['Diary.md'], 'no conflict copies to pick');
    assert.deepEqual([docOf(q.t())?.file, noteText(q.t()), docOf(q.saved())?.file], ['Diary.md', 'dear diary', 'Diary.md']);

    // A conflict copy of it is said, once (review 2026-12-23, finding 1).
    const before = q.notices.length;
    q.flow.noteCame('Diary.sync-conflict-20261223-101010-ABC1234.md');
    q.flow.loaded();
    q.flow.noteCame('Diary (conflict 2026-12-23 1312).md'); // Forma's own: said when it was made
    q.flow.noteCame('Other.sync-conflict-20261223-101010-ABC1234.md');
    assert.deepEqual(q.notices.slice(before), ['Forma: Diary.md was changed on two devices; the other version is in Diary.sync-conflict-20261223-101010-ABC1234.md']);
  }

  // Deleted while its file is not there: nothing says that it is still in the vault.
  {
    const p = await world();
    await p.flow.toFile('n');
    await p.stores.settled();
    p.disk.data.delete(MD);
    const said = p.notices.length;
    assert.equal(p.flow.going(['n']), null);
    p.flow.left([MD]);
    assert.equal(p.notices.length, said);
  }

  // The box is deleted, or becomes a Node: the file stays, and that is said.
  {
    const p = await world();
    await p.flow.toFile('n');
    p.host.selected = 'n';
    p.host.deleteSelected();
    await p.stores.settled();
    assert.ok(p.disk.data.has(MD) && !p.t());
    assert.match(p.notices[p.notices.length - 1], /still in the vault; only what showed it is gone/);
    p.host.undo();
    await p.stores.settled();
    assert.ok(openOf(p.t()), 'an undo shows it again');
    p.host.change(() => { const r = p.store.doc.sheets[0].rootTopic, t = p.t(); r.children!.detached = []; r.children!.attached!.push(t); return 'n'; });
    await p.stores.settled();
    assert.equal(docOf(p.t()), null);
    assert.match(p.notices[p.notices.length - 1], /not shown here any more/);
    assert.match(p.disk.text(MD), /Japan/);
    p.host.undo();
    await p.stores.settled();
    assert.ok(openOf(p.t()) && p.disk.text(MD).includes('flight'));
  }
  // ------------------------------------------------------------------ Nodes and boards (EM4)
  const A = '01HAAAAAAAAAAAAAAAAAAAAAAA', PLAN = 'Plans/Plan.md';
  /** Node p: "Plan", with a note, a task that has a time and subtasks, and a link to a place of the map. */
  const plan = (more: Partial<RawTopic> = {}) => (r: RawTopic): void => {
    r.children!.attached!.push({
      id: 'p', title: 'Plan', notes: { plain: { content: 'why we do it' } }, ...more,
      children: { attached: [
        { id: 'x', title: 'Do', formaTask: { status: 'wip' }, formaDate: { level: 'week', at: '2026-12-21' }, children: { attached: [{ id: 'x1', title: 'One', formaTask: { status: 'done', done: '2026-12-20' } }, { id: 'x2', title: 'Two', notes: { plain: { content: 'more' } } }] } },
        { id: 'y', title: `See [[#^${A}|A]]` },
      ] },
    } as unknown as RawTopic);
  };
  const last = (w: World): string => w.notices[w.notices.length - 1] ?? '';
  const shape = (t: RawTopic): unknown => { const { formaSrc: _s, formaKanban: _k, ...rest } = JSON.parse(JSON.stringify(t)) as RawTopic; const kids = (rest.children?.attached ?? []) as RawTopic[]; delete rest.children; return [rest, kids.map(shape)]; };

  // A Node becomes a file, is worked on there, and comes back with all it had.
  {
    const p = await world(plan());
    const before = shape(p.t('p'));
    await p.flow.toFile('p');
    await p.stores.settled();
    const text = `why we do it\n\n- Do\n\t- [x] One\n\t- [ ] Two\n\t\tmore\n- See [[${MAP}#^${A}|A]]\n`;
    assert.equal(p.disk.text(PLAN), text);
    const saved = findTopic(readMap(p.disk.data.get(MAP)!).sheets[0].rootTopic, 'p')!;
    assert.deepEqual([saved.title, saved.notes, saved.children, docOf(saved)?.file, docOf(saved)?.view], ['Plan', undefined, undefined, PLAN, 'branch']);
    assert.deepEqual([p.host.canUndo, p.notices.length], [false, 1]);
    assert.match(last(p), /Plan\.md now\. Undo starts again here; Bring back/);
    assert.deepEqual([p.flow.fileOf('x1'), p.flow.fileOf('p'), p.flow.fileOf(A), p.flow.takesNodes('p'), p.flow.takesSibling('p')], [PLAN, PLAN, null, true, true]);
    // Typed on the map, and undone.
    p.host.change(() => { p.t('x2').title = 'Two and a half'; return 'x2'; });
    await p.stores.settled();
    assert.match(p.disk.text(PLAN), /- \[ \] Two and a half\n/);
    p.host.undo();
    await p.stores.settled();
    assert.equal(p.disk.text(PLAN), text);
    // Typed in the file, elsewhere: the Node keeps its id, status and time.
    p.disk.put(PLAN, text.replace('- Do\n', '- Do\n\t- [ ] New\n'));
    p.store.check();
    await p.stores.settled();
    assert.deepEqual((p.t('x').children!.attached as RawTopic[]).map((t) => t.title), ['New', 'One', 'Two']);
    p.disk.put(PLAN, text);
    p.store.check();
    await p.stores.settled();
    await p.flow.bringBack('p');
    await p.stores.settled();
    assert.deepEqual(shape(p.t('p')), before);
    assert.deepEqual([p.disk.trashed, docOf(p.t('p')), p.asked.length], [[PLAN], null, 0]);
    assert.match(last(p), /brought back; Plan\.md is in the trash/);
  }

  // A board: its lanes are headings. A note Markdown has no place for is said at once, stays in the map, and is not said again.
  {
    const p = await world(plan({ formaKanban: { open: true, grouping: 'all' }, notes: undefined }));
    p.host.change(() => { p.t('y').notes = { plain: { content: 'about the lane' } }; return 'y'; });
    const before = shape(p.t('p'));
    await p.flow.toFile('p');
    await p.stores.settled();
    assert.match(p.disk.text(PLAN), /^## Do\n- \[x\] One\n- \[ \] Two\n[\s\S]*\n\n## See/);
    assert.ok(!p.disk.text(PLAN).includes('about the lane'));
    const said = (w: World): string[] => w.notices.filter((n) => n.includes('Markdown has no place'));
    assert.deepEqual(said(p).length, 1);
    assert.match(said(p)[0], /the note of "See .*" in Plan\.md, so it stays in Life\.forma/);
    p.host.change(() => { p.t('x1').title = 'One more'; return 'x1'; });
    await p.stores.settled();
    const q = await world(undefined, p.disk);
    assert.equal(noteText(q.t('y')).split('\n')[1], 'about the lane');
    q.host.change(() => { q.t('x1').title = 'One'; return 'x1'; });
    await q.stores.settled();
    assert.deepEqual([said(p).length, said(q).length], [1, 0]);
    // The next one is: typed when the board is a file already.
    q.host.change(() => { q.t('x').notes = { plain: { content: 'mine' } }; return 'x'; });
    await q.stores.settled();
    assert.match(said(q)[0], /the note of "Do" in Plan\.md/);
    q.host.change(() => { delete q.t('x').notes; return 'x'; });
    await q.flow.bringBack('p');
    await q.stores.settled();
    assert.deepEqual(shape(q.t('p')), before);
  }

  // A Node inside a file gets a file of its own, and comes back into the file it was in.
  {
    const p = await world(plan());
    await p.flow.toFile('p');
    await p.stores.settled();
    const text = p.disk.text(PLAN);
    await p.flow.toFile('x');
    await p.stores.settled();
    assert.equal(p.disk.text('Plans/Do.md'), '- [x] One\n- [ ] Two\n\tmore\n');
    assert.ok(!p.disk.text(PLAN).includes('One') && p.disk.text(PLAN).includes('Do'));
    const q = await world(undefined, p.disk);
    assert.deepEqual([q.flow.fileOf('x1'), q.flow.fileOf('y')], ['Plans/Do.md', PLAN]);
    // The outer one comes back first: the inner one stays a file.
    const r = await world(undefined, Object.assign(new Disk(), { data: new Map(p.disk.data) }));
    await r.flow.bringBack('p');
    await r.stores.settled();
    assert.match(last(r), /brought back; Plan\.md is in the trash/);
    assert.deepEqual([docOf(r.t('p')), docOf(r.t('x'))?.file, r.t('y').title, r.disk.trashed, r.disk.text('Plans/Do.md')], [null, 'Plans/Do.md', `See [[#^${A}|A]]`, [PLAN], p.disk.text('Plans/Do.md')]);
    await q.flow.bringBack('x');
    await q.stores.settled();
    assert.equal(q.disk.text(PLAN), text.replace('- Do', '- [/] Do'));
    assert.deepEqual(q.disk.trashed, ['Plans/Do.md']);
  }

  // Its file is missing: nothing is put under it, also not by Enter on a floating one; a card's moved file is found.
  {
    const p = await world((r) => { plan({ formaKanban: { open: true, grouping: 'all' } })(r); (r.children!.detached as RawTopic[]).push({ id: 'f', title: 'Loose', position: { x: 1, y: 1 }, children: { attached: [{ id: 'f1', title: 'One' }] } }); });
    await p.flow.toFile('f');
    await p.flow.toFile('x1');
    await p.flow.toFile('x2');
    await p.stores.settled();
    const two = p.disk.text('Plans/Two.md');
    p.disk.data.delete('Plans/Loose.md');
    p.disk.data.delete('Plans/Two.md');
    p.disk.put('Old/Two.md', two);
    const q = await world(undefined, p.disk);
    assert.deepEqual([q.flow.takesNodes('f'), q.flow.takesSibling('f'), q.flow.takesSibling('x1')], [false, false, true]);
    q.flow.missing();
    await q.flow.idle();
    await q.stores.settled();
    assert.equal(docOf(q.t('x2'))?.file, 'Old/Two.md');
    assert.ok(openOf(q.t('x2')));
  }

  // Changed while the file was being made: nothing of the map goes, and the file is taken away again.
  {
    const p = await world(plan());
    const write = p.disk.writeBytes.bind(p.disk);
    p.disk.writeBytes = async (path, b) => { await write(path, b); if (path === PLAN) p.host.change(() => { p.t('y').title = 'typed'; return 'y'; }); };
    await p.flow.toFile('p');
    await p.stores.settled();
    assert.equal(docOf(p.t('p')), null);
    assert.ok(!p.disk.data.has(PLAN));
    assert.match(last(p), /changed meanwhile/);
  }

  // Not for the central Node, a door, or a Node that shows a file already.
  {
    const p = await world(plan({ formaDoor: { file: 'Plans/Other.forma', id: 'o', seen: 'Plan' } }));
    await p.flow.toFile('p');
    await p.flow.toFile('root');
    assert.deepEqual([p.disk.writes, p.notices], [[], []]);
  }

  // The file is not there: the Node shows its name and takes no Nodes; another file chosen, it goes on with that one. A
  // name of its own stays, the file's name follows.
  for (const own of [false, true]) {
    const p = await world(plan());
    await p.flow.toFile('p');
    if (own) p.host.change(() => { p.t('p').title = 'My plan'; return 'p'; });
    await p.stores.settled();
    p.disk.data.delete(PLAN);
    const q = await world(undefined, p.disk);
    assert.deepEqual([q.t('p').title, q.t('p').children, q.flow.takesNodes('p'), q.flow.takesSibling('p'), q.flow.box('p').gone], [own ? 'My plan' : 'Plan', undefined, false, true, true]);
    q.disk.put('Notes/Other.md', '- z\n');
    q.pickIt = 'Notes/Other.md';
    q.flow.choose('p');
    await q.stores.settled();
    assert.deepEqual([q.t('p').title, (q.t('p').children!.attached as RawTopic[]).map((t) => t.title), docOf(q.t('p'))?.view], [own ? 'My plan' : 'Other', ['z'], 'branch']);
  }
  // ------------------------------------------------------------------ an .md that is there already (EM5)

  // The owner's own notes: putting one into a space, taking it out, undo, redo and opening the space again write no byte
  // of it, whatever it holds.
  {
    const MINE = 'Notes/Mine.md';
    const notes = [
      'plain words', '# Title\n\nSome words.\n\n- one\n- two\n', 'ends with blanks\n\n\n', '\n\nstarts with blank lines\n',
      'windows\r\nlines\r\n\r\n', 'mixed\r\nends\nhere\r\n', '\uFEFFwith a mark in front\n', '---\ntags: [a]\naliases: x\n---\n\nbody\n',
      '---\nonly: properties\n---\n', '', '\n\n', '   \n', '\t- indented first\n\t\t- deeper\n',
      '> [!note] Callout\n> body\n\n$$\nx^2\n$$\n\n```js\nconst a = 1;\n```\n', '* star\n+ plus\n1) one\n_italic_ and __bold__\n',
      'two spaces  \nbreak\n\n\n\nmany blank lines\n', '| a | b |\n|:--|--:|\n| 1 | 2 |\n', 'Setext\n===\n\n<!-- a comment -->\n%% kanban:settings\n```\n{}\n```\n%%\n',
      '![[pic.png]] and ![alt](../x.png) [[Link#^abc|x]] ^blockid\n', '中文笔记\n- [ ] 任务\n- [/] 进行中\n- [x] 完成\n', '```\nunclosed fence\n', 'trailing spaces   \n   \n',
    ];
    for (const text of notes) {
      const label = JSON.stringify(text);
      const q = await world();
      q.disk.put(MINE, text);
      const bytes = q.disk.data.get(MINE)!;
      const untouched = (when: string): void => {
        assert.ok(q.disk.data.get(MINE) === bytes, `${label}: not written ${when}`);
        assert.deepEqual([q.disk.trashed, q.disk.writes.filter((f) => f.endsWith('.md'))], [[], []], `${label}: ${when}`);
      };
      const root = (): RawTopic => q.store.doc.sheets[0].rootTopic;
      const boxOf = (): RawTopic | undefined => detachedOf(root()).find((t) => docOf(t)?.file === MINE);
      await q.flow.add([MINE], { x: 500, y: 300 });
      await q.stores.settled();
      untouched('put into the space');
      const box = boxOf()!;
      assert.ok(openOf(box), `${label}: its words are shown`);
      assert.deepEqual([docOf(box)!.view, docOf(box)!.added], ['note', true], label);
      const saved = findTopic(readMap(q.disk.data.get(MAP)!).sheets[0].rootTopic, box.id)!;
      assert.deepEqual([saved.title, saved.notes, docOf(saved)!.file, docOf(saved)!.draft], ['Mine', undefined, MINE, undefined], `${label}: the map has the name only`);
      // Something else of the map is changed, then everything is taken back and done again.
      q.host.change(() => { findTopic(root(), '01HAAAAAAAAAAAAAAAAAAAAAAA')!.title = 'B'; return 'root'; });
      await q.stores.settled();
      untouched('when the map is saved again');
      q.host.undo(); q.host.undo();
      await q.stores.settled();
      assert.equal(boxOf(), undefined, `${label}: one undo step takes the box away`);
      untouched('by undo');
      q.host.redo();
      await q.stores.settled();
      assert.ok(openOf(boxOf()), `${label}: redo`);
      untouched('by redo');
      q.host.selected = boxOf()!.id;
      q.host.deleteSelected();
      await q.stores.settled();
      assert.equal(boxOf(), undefined);
      assert.match(q.notices[q.notices.length - 1], /Mine\.md is still in the vault/, label);
      untouched('when the box is deleted');
      q.host.undo();
      await q.stores.settled();
      assert.ok(openOf(boxOf()), `${label}: undo of delete`);
      untouched('by undo of delete');
      // The space opened again.
      const again = await world(undefined, q.disk);
      assert.ok(openOf(detachedOf(again.store.doc.sheets[0].rootTopic).find((t) => docOf(t)?.file === MINE)), `${label}: opened again`);
      untouched('when the space is opened again');
      // Bring back into this map: the file was the owner's before, so it is asked first; closed and Keep leave it.
      const id = detachedOf(again.store.doc.sheets[0].rootTopic).find((t) => docOf(t)?.file === MINE)!.id;
      for (const answer of text.includes('![') ? ['keep' as const] : [null, 'keep' as const]) {
        again.answer = answer;
        await again.flow.bringBack(id);
        await again.stores.settled();
        untouched(`by Bring back (${answer})`);
      }
      // (A file with attachments is never taken to the trash, so there is nothing to ask.)
      const asks = !text.includes('![');
      assert.equal(again.asked.length, asks ? 2 : 0, `${label}: asked before the file could go`);
      if (asks) assert.match(again.asked[0].why.join(' '), /in your vault before/);
      assert.equal(docOf(again.t(id)), null, `${label}: kept, the map has its own words`);
    }
  }

  // Typed in: only what was typed changes.
  {
    const q = await world();
    q.disk.put('Notes/Mine.md', '---\nk: v\n---\n\n* one\n* _two_\n\n\n');
    await q.flow.add(['Notes/Mine.md'], { x: 500, y: 300 });
    await q.stores.settled();
    const id = detachedOf(q.store.doc.sheets[0].rootTopic).find((t) => docOf(t)?.file === 'Notes/Mine.md')!.id;
    q.host.setNoteBody(id, noteText(q.t(id)).replace('one', 'won'));
    await q.stores.settled();
    assert.equal(q.disk.text('Notes/Mine.md'), '---\nk: v\n---\n\n* won\n* _two_\n\n\n');
  }

  // The same file once in a space; several at once; what cannot be added.
  {
    const q = await world();
    q.disk.put('Notes/One.md', 'one\n');
    q.disk.put('Notes/Two.md', 'two\nlines\n');
    q.disk.put('Forma search copies/Life.md', 'copy\n');
    const boxes = (): RawTopic[] => detachedOf(q.store.doc.sheets[0].rootTopic).filter((t) => docOf(t));
    await q.flow.add(['Notes/One.md', 'Notes/Two.md', 'Notes/One.md'], { x: 500, y: 300 });
    await q.stores.settled();
    assert.deepEqual(boxes().map((t) => docOf(t)!.file), ['Notes/One.md', 'Notes/Two.md']);
    const laid = layoutTree(q.store.doc.sheets[0].rootTopic, (t) => ({ w: 100, h: 30, lines: [t] }), plain);
    const [a, b] = boxes().map((t) => laid.find((x) => x.id === t.id)!);
    const centre = { x: laid[0].x + laid[0].w / 2, y: laid[0].y + laid[0].h / 2 };
    assert.deepEqual([Math.round(a.x - centre.x), Math.round(a.y - centre.y)], [500, 300], 'the first one starts where it was put');
    assert.ok(b.y >= a.y + a.h, 'the next is clear of it');
    // Again, also by two asks at once: it goes to the box that is there.
    await Promise.all([q.flow.add(['Notes/One.md'], { x: 0, y: 900 }), q.flow.add(['Notes/One.md'], { x: 0, y: 900 })]);
    assert.equal(boxes().length, 2);
    assert.deepEqual(q.showed, [boxes()[0].id, boxes()[0].id]);
    assert.match(q.notices[q.notices.length - 1], /One\.md is in this space already/);
    // A search copy is Forma's own writing; a file that is not there.
    await q.flow.add(['Forma search copies/Life.md', 'Notes/None.md'], { x: 0, y: 900 });
    assert.equal(boxes().length, 2);
    assert.match(q.notices.slice(-2).join('\n'), /search copy[\s\S]*cannot read None\.md/);
    q.host.undo();
    assert.equal(boxes().length, 0, 'the files of one add are one undo step');
  }

  // Several let go low in the view, where there is no room below: still not on top of one another.
  {
    const q = await world();
    for (const f of ['A', 'B', 'C']) q.disk.put(`${f}.md`, `${f}\none\ntwo\n`);
    q.bottom = 910;
    await q.flow.add(['A.md', 'B.md', 'C.md'], { x: 0, y: 900 });
    await q.stores.settled();
    const laid = layoutTree(q.store.doc.sheets[0].rootTopic, (t) => ({ w: 100, h: 30, lines: [t] }), plain);
    const boxes = detachedOf(q.store.doc.sheets[0].rootTopic).filter((t) => docOf(t)).map((t) => laid.find((x) => x.id === t.id)!);
    assert.ok(boxes[1].y >= boxes[0].y + boxes[0].h && boxes[2].y >= boxes[1].y + boxes[1].h, `one below the other (${boxes.map((b) => b.y)})`);
    // One that is here already, with a new one: the new one is added, and the other is said.
    q.disk.put('D.md', 'D\n');
    await q.flow.add(['A.md', 'D.md'], { x: 500, y: 900 });
    await q.stores.settled();
    assert.equal(detachedOf(q.store.doc.sheets[0].rootTopic).filter((t) => docOf(t)).length, 4);
    assert.match(q.notices[q.notices.length - 1], /A\.md is in this space already/);
  }

  // A file that is shown inside an .md that is not here now is in the space too.
  {
    const q = await world();
    q.disk.put('Inner.md', 'inner\n');
    q.disk.put('Outer.md', 'outer\n');
    await q.flow.add(['Outer.md'], { x: 0, y: 900 });
    await q.stores.settled();
    const outer = detachedOf(q.store.doc.sheets[0].rootTopic).find((t) => docOf(t))!;
    q.host.change(() => { outer[KEEP_KEY] = { orphans: [{ id: 'x1', h: 'h', more: { formaDoc: { file: 'Inner.md', view: 'note' } } }] }; return outer.id; });
    delete outer['formaDocOpen']; // as it is while Outer.md is away
    q.showed.length = 0;
    await q.flow.add(['Inner.md'], { x: 0, y: 1900 });
    assert.equal(detachedOf(q.store.doc.sheets[0].rootTopic).filter((t) => docOf(t)).length, 1);
    assert.deepEqual(q.showed, [outer.id]);
  }

  // Two asked at once before either is in the map: one box.
  {
    const q = await world();
    q.disk.put('Notes/One.md', 'one\n');
    await Promise.all([q.flow.add(['Notes/One.md'], { x: 0, y: 900 }), q.flow.add(['Notes/One.md'], { x: 0, y: 900 })]);
    assert.equal(detachedOf(q.store.doc.sheets[0].rootTopic).filter((t) => docOf(t)).length, 1);
  }

  // Add Markdown file…: every note of the vault but search copies and conflict copies, by name.
  {
    const q = await world();
    for (const f of ['b/Zed.md', 'a/Alpha.md', 'a/Alpha.sync-conflict-20261224-101010-ABC.md', 'Forma search copies/Life.md']) q.disk.put(f, 'x\n');
    q.pickIt = 'b/Zed.md';
    q.flow.pickAdd();
    await q.flow.idle();
    assert.deepEqual(q.picks.map((i) => [i.title, i.path]), [['Alpha', 'a/Alpha.md'], ['Zed', 'b/Zed.md']]);
    assert.deepEqual(detachedOf(q.store.doc.sheets[0].rootTopic).map((t) => docOf(t)?.file).filter(Boolean), ['b/Zed.md']);
  }
  // Properties (EM6): a change writes only its property's line, is one undo step, and works on the file as it is now.
  for (const view of ['note', 'branch'] as const) {
    const p = await world();
    await p.flow.toFile('n');
    await p.stores.settled();
    if (view === 'branch') {
      p.host.change(() => { setDoc(p.t(), { view: 'branch' }); return 'n'; });
      await p.stores.settled();
      p.store.restartUndo();
    }
    const head = '---\n# mine\ntopic: "[[Sleep]]"\nrelated_to:\n  - "[[A]]"   # first\ndone: false\n---\n\n';
    const words = p.disk.text(MD);
    p.disk.put(MD, head + words);
    p.stores.changedOutside(MD);
    await p.stores.settled();
    const map = p.disk.data.get(MAP);
    p.flow.properties('n');
    const src = p.props!;
    assert.deepEqual([src.read()!.file, src.read()!.canChange, src.read()!.props.map((x) => x.key)], [MD, true, ['topic', 'related_to', 'done']], view);
    src.change({ key: 'done', set: 'true' });
    await p.stores.settled();
    assert.equal(p.disk.text(MD), head.replace('done: false', 'done: true') + words, view);
    assert.equal(p.host.canUndo, true);
    if (view === 'note') assert.equal(docOf(findTopic(readMap(p.disk.data.get(MAP)!).sheets[0].rootTopic, 'n')!)?.file, docOf(findTopic(readMap(map!).sheets[0].rootTopic, 'n')!)?.file);
    p.host.undo();
    await p.stores.settled();
    assert.equal(p.disk.text(MD), head + words, `${view}: Ctrl+Z takes it back in the file`);
    // Changed in Obsidian with the window open: the change goes onto what the file has now.
    const theirs = (head + words).replace('topic: "[[Sleep]]"', 'topic: "[[Dreams]]"').replace('done: false', 'done: false\nrating: 5');
    p.disk.put(MD, theirs);
    p.stores.changedOutside(MD);
    await p.stores.settled();
    src.change({ key: 'related_to', addItem: '[[B]]' });
    await p.stores.settled();
    assert.equal(p.disk.text(MD), theirs.replace('# first\n', '# first\n  - "[[B]]"\n'), view);
    // Nothing to change: no undo step.
    p.store.restartUndo();
    src.change({ key: 'done', set: 'false' });
    assert.equal(p.host.canUndo, false);
    src.follow('Sleep');
    assert.deepEqual(p.followed, [['Sleep', MD]]);
    src.openFile();
    assert.deepEqual(p.opened, [MD]);
    // Another map's window, or the file let go: nothing is written.
    await p.flow.bringBack('n');
    p.answer = 'keep';
    await p.flow.bringBack('n');
    await p.stores.settled();
    const after = p.disk.text(MD);
    assert.equal(src.read(), null);
    src.change({ key: 'done', set: 'true' });
    await p.stores.settled();
    assert.equal(p.disk.text(MD), after, view);
  }

  // A file without properties gets a block; its words stay.
  {
    const p = await world();
    await p.flow.toFile('n');
    const words = p.disk.text(MD);
    p.flow.properties('n');
    assert.deepEqual(p.props!.read()!.props, []);
    p.props!.change({ key: 'topic', add: '[[Sleep]]' });
    await p.stores.settled();
    assert.equal(p.disk.text(MD), `---\ntopic: "[[Sleep]]"\n---\n${words}`);
  }
  console.log('notefiles.test.ts: ok');
})().catch((e) => { console.error(e); process.exit(1); });
