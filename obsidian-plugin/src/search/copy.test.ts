// The search copy: what it writes and when (src/search/copy.ts, copies.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newForma, readMap, writeMap } from '../forma';
import { setSaves } from '../store/saves';
import { setTags } from '../tags';
import { NOTE_FLAG, setNote, setNoteText } from '../note/model';
import type { RawTopic } from '../xmind';
import { COPY_FOLDER, conflictOfCopy, copyMarkdown, copyPathOf, hasCopy, sourceOfCopy } from './copy';
import { COPY_DELAY, SearchCopies, type CopyHost } from './copies';

const note = (id: string, text: string): RawTopic => { const t: RawTopic = { id, title: '' }; setNoteText(t, text); t[NOTE_FLAG] = true; return t; };
const node = (id: string, title: string, body = '', kids: RawTopic[] = [], tags: string[] = []): RawTopic => {
  const t: RawTopic = { id, title, children: kids.length ? { attached: kids } : undefined };
  if (body) setNote(t, body);
  if (tags.length) setTags(t, tags);
  return t;
};
const tree = (): RawTopic => ({
  id: 'root', title: 'Trip',
  children: {
    attached: [
      node('a', 'Day 1', 'Pick up the **rental car**\n#gate 4 and [[x]]', [node('a1', 'Airport', '', [], ['travel', 'Plane'])]),
      node('b', '', '', [], ['only']),
      node('c', '预订酒店', '房间要靠近地铁站'),
    ],
    detached: [note('n1', '# Packing list\n- socks')],
  },
});

// Paths: one copy folder, the same path under it, and back.
{
  assert.equal(copyPathOf(COPY_FOLDER, 'Plans/Trip.forma'), 'Forma search copies/Plans/Trip.md');
  assert.equal(copyPathOf(COPY_FOLDER, 'Trip.forma'), 'Forma search copies/Trip.md');
  assert.equal(sourceOfCopy(COPY_FOLDER, 'Forma search copies/Plans/Trip.md'), 'Plans/Trip.forma');
  assert.equal(sourceOfCopy(COPY_FOLDER, 'Plans/Trip.md'), null);
  assert.equal(sourceOfCopy(COPY_FOLDER, 'Forma search copies/Plans/pic.png'), null);
  assert.ok(hasCopy(COPY_FOLDER, 'Trip.forma'));
  assert.ok(!hasCopy(COPY_FOLDER, 'Trip.xmind'));
  assert.ok(!hasCopy(COPY_FOLDER, 'Trip.sync-conflict-20261215-131200-ABC1234.forma'), 'a conflict copy of a map gets no copy');
  assert.ok(!hasCopy(COPY_FOLDER, 'Trip (conflict 2026-12-15 1312).forma'), "nor Forma's own");
  assert.ok(!hasCopy(COPY_FOLDER, 'Forma search copies/x.forma'), 'nor a file inside the copy folder');
  assert.equal(conflictOfCopy(COPY_FOLDER, 'Forma search copies/a/Trip.sync-conflict-20261215-131200-ABC1234.md'), 'Forma search copies/a/Trip.md');
  assert.equal(conflictOfCopy(COPY_FOLDER, 'Forma search copies/a/Trip.md'), null);
  assert.equal(conflictOfCopy(COPY_FOLDER, 'Other/Trip.sync-conflict-20261215-131200-ABC1234.md'), null, 'only in the copy folder');
}

// The outline: a link back on every line, tags as #tags, words below, nothing Obsidian could take for a tag or link.
{
  const md = copyMarkdown('Plans/Trip.forma', tree());
  const lines = md.split('\n');
  assert.equal(lines[0], '# Trip');
  assert.ok(lines[1].startsWith('> Search copy of [[Plans/Trip.forma]]'));
  assert.ok(md.includes('\n- [[Plans/Trip.forma#^root|Trip]]\n'), 'the central Node');
  assert.ok(md.includes('\n  - [[Plans/Trip.forma#^a|Day 1]]\n'), 'a child is one step in');
  assert.ok(md.includes('\n    Pick up the rental car\n'), 'its words: plain');
  assert.ok(md.includes('\n    \\#gate 4 and x\n'), 'a #word in words is written so Obsidian does not read it as a tag');
  assert.ok(copyMarkdown('a.forma', node('r', 'R', 'see [x]')).includes('see \\[x]'), 'a bracket in words is written so Obsidian does not read it as a link');
  assert.ok(md.includes('\n    - [[Plans/Trip.forma#^a1|Airport]] #travel #Plane\n'), 'Forma tags are #tags');
  assert.ok(md.includes('\n  - [[Plans/Trip.forma#^b|·]] #only\n'), 'a Node with only tags still has a line');
  assert.ok(md.includes('\n  - [[Plans/Trip.forma#^c|预订酒店]]\n    房间要靠近地铁站\n'), 'Chinese stays as it is');
  assert.ok(md.includes('\n  - [[Plans/Trip.forma#^n1|Packing list]]\n'), 'a note box is a line too');
  assert.ok(!/^\s*#\w/m.test(md.split('\n').slice(2).join('\n')), 'no line starts a tag or a heading by accident');
  assert.equal(copyMarkdown('Plans/Trip.forma', tree()), md, 'the same space always gives the same text');
}

// One odd line cannot change how the lines below it are read: tags after a mark, code fences, comments, formulas.
{
  const md = copyMarkdown('a.forma', node('r', 'R', 'run ``` js\n\n(#todo) and #x\n\n%% hidden %%\n\n$$ x $$\n\nplain', [node('k', 'Next')]));
  assert.ok(md.includes('run \\`\\`\\` js'), 'backticks are written with backslashes');
  assert.ok(md.includes('(\\#todo) and \\#x'), 'a tag after a bracket is not a tag');
  assert.ok(md.includes('\\%%') && md.includes('\\$$'));
  assert.ok(copyMarkdown('a.forma', node('r', 'R', 'Plan\n---\nok')).includes('\\---'), 'a line of dashes would make the words above it a heading');
  assert.ok(!/(^|\n)\s*(```|~~~|%%|\$\$)/.test(md), 'no line starts a block that would swallow the lines below');
  assert.ok(md.includes('[[a.forma#^k|Next]]'), 'the Node after the odd words is still a line of its own');
  assert.ok(copyMarkdown('a.forma', node('r', 'R', 'issue#12 and C#')).includes('issue#12 and C#'), 'a # inside a word is left as it is');
}

// A tag is not written twice and a long title is whole (it is what a search looks for).
{
  const long = 'x'.repeat(100);
  const md = copyMarkdown('a.forma', node('r', 'Root', '', [node('k', long)]));
  assert.ok(md.includes(`|${long}]]`));
}

// ---- keeping the copies up to date

class Mem implements Files {
  data = new Map<string, Uint8Array | string>();
  time = new Map<string, number>();
  clock = 100;
  writes: string[] = [];
  trashed: string[] = [];
  async exists(p: string) { return this.data.has(p) || [...this.data.keys()].some((k) => k.startsWith(`${p}/`)); }
  async read(p: string): Promise<string> { const d = this.data.get(p); if (typeof d !== 'string') throw new Error('no text'); return d; }
  async write(p: string, d: string) { this.writes.push(p); this.put(p, d); }
  async mkdir() {}
  async readBytes(p: string) { const d = this.data.get(p); if (!(d instanceof Uint8Array)) throw new Error(`${p} not found`); return d; }
  async writeBytes(p: string, d: Uint8Array) { this.put(p, d); }
  async modified(p: string) { return this.time.get(p) ?? null; }
  async trash(p: string) { this.trashed.push(p); this.data.delete(p); }
  put(p: string, d: Uint8Array | string) { this.data.set(p, d); this.time.set(p, ++this.clock); }
}
const space = (root: RawTopic): Uint8Array => {
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic = root;
  setSaves(doc, ['v0']);
  return writeMap(doc, 'forma');
};
function setup(on = true) {
  const files = new Mem();
  const state = { on, jobs: [] as Array<() => void>, told: [] as string[] };
  const host: CopyHost = {
    files: files as Mem & Required<Pick<Files, 'trash' | 'modified'>>,
    enabled: () => state.on,
    sources: () => [...files.data.keys()].filter((p) => p.endsWith('.forma')),
    inCopyFolder: () => [...files.data.keys()].filter((p) => p.startsWith(`${COPY_FOLDER}/`)),
    later: (job, ms) => { assert.equal(ms, COPY_DELAY); state.jobs.push(job); },
    tell: (m) => state.told.push(m),
  };
  const copies = new SearchCopies(host);
  copies.start();
  const flush = async (): Promise<void> => { while (state.jobs.length) state.jobs.shift()!(); await copies.idle(); };
  return { files, state, copies, flush };
}
const COPY = 'Forma search copies/Trip.md';

async function run(): Promise<void> {

  // A save writes the copy, a second save of the same words writes nothing, a change writes again.
  {
    const { files, copies, flush } = setup();
    files.put('Trip.forma', space(tree()));
    copies.changed('Trip.forma');
    copies.changed('Trip.forma');
    await flush();
    assert.deepEqual(files.writes, [COPY], 'one write for two saves close together');
    assert.equal(files.data.get(COPY), copyMarkdown('Trip.forma', tree()));
    files.put('Trip.forma', space(tree())); // saved again, same words (a node moved, say)
    copies.changed('Trip.forma');
    await flush();
    assert.deepEqual(files.writes, [COPY], 'same words: not written again');
    const next = tree();
    next.title = 'Holiday';
    files.put('Trip.forma', space(next));
    copies.changed('Trip.forma');
    await flush();
    assert.equal(files.writes.length, 2);
    assert.ok((files.data.get(COPY) as string).includes('[[Trip.forma#^root|Holiday]]'));
    assert.equal(files.trashed.length, 0);
  }

  // Off: nothing is written. Before the vault is known (Obsidian making every file known): nothing either.
  {
    const off = setup(false);
    off.files.put('Trip.forma', space(tree()));
    off.copies.changed('Trip.forma');
    await off.flush();
    assert.equal(off.files.writes.length, 0);
    const files = new Mem();
    const early = new SearchCopies({ files: files as never, enabled: () => true, sources: () => [], inCopyFolder: () => [], later: () => assert.fail('not due'), tell: () => {} });
    early.changed('Trip.forma');
  }

  // The copy's own writes, other files and conflict copies of a map are no reason to write.
  {
    const { files, copies, flush, state } = setup();
    files.put('Trip.forma', space(tree()));
    for (const p of [COPY, 'Note.md', 'Trip.xmind', 'Trip.sync-conflict-20261215-131200-ABC1234.forma']) copies.changed(p);
    assert.equal(state.jobs.length, 0);
    await flush();
    assert.equal(files.writes.length, 0);
  }

  // Turned off after a save but before the copy is due: nothing is written.
  {
    const { files, copies, flush, state } = setup();
    files.put('Trip.forma', space(tree()));
    copies.changed('Trip.forma');
    state.on = false;
    await flush();
    assert.equal(files.writes.length, 0);
  }

  // A file that cannot be read leaves its copy as it was.
  {
    const { files, copies, flush, state } = setup();
    files.put('Trip.forma', space(tree()));
    copies.changed('Trip.forma');
    await flush();
    const before = files.data.get(COPY);
    files.put('Trip.forma', new Uint8Array([1, 2, 3]));
    copies.changed('Trip.forma');
    await flush();
    assert.equal(files.data.get(COPY), before);
    assert.deepEqual(state.told, []);
  }

  // A rename moves the copy at once (old one trashed, new one written); a delete removes it.
  {
    const { files, copies, flush } = setup();
    files.put('Trip.forma', space(tree()));
    copies.changed('Trip.forma');
    await flush();
    files.put('Holiday.forma', files.data.get('Trip.forma')!);
    files.data.delete('Trip.forma');
    copies.renamed('Trip.forma', 'Holiday.forma');
    await copies.idle(); // no timer needed
    assert.deepEqual(files.trashed, [COPY]);
    assert.ok(files.data.has('Forma search copies/Holiday.md'));
    files.data.delete('Holiday.forma');
    copies.deleted('Holiday.forma');
    await flush();
    assert.ok(!files.data.has('Forma search copies/Holiday.md'));
    copies.deleted('Holiday.forma'); // told twice: nothing breaks
    await flush();
  }

  // A folder renamed or deleted: its files may not be told on their own, so a sweep a few seconds later clears and makes what is left.
  {
    const { files, copies, flush } = setup();
    files.put('Plans/Trip.forma', space(tree()));
    await copies.rebuild(true);
    assert.ok(files.data.has('Forma search copies/Plans/Trip.md'));
    files.put('Work/Trip.forma', files.data.get('Plans/Trip.forma')!);
    files.data.delete('Plans/Trip.forma');
    copies.renamed('Plans', 'Work', true);
    await flush();
    assert.ok(files.data.has('Forma search copies/Work/Trip.md'));
    assert.ok(!files.data.has('Forma search copies/Plans/Trip.md'));
    files.data.delete('Work/Trip.forma');
    copies.deleted('Work', true);
    await flush();
    assert.ok(!files.data.has('Forma search copies/Work/Trip.md'));
    const writes = files.writes.length;
    copies.renamed('a.md', 'b.md'); // a note renamed is nothing to do
    await flush();
    assert.equal(files.writes.length, writes);
  }

  // A Syncthing conflict copy of a copy: the copy is made again from the file and the conflict copy is removed.
  {
    const { files, copies, flush } = setup();
    files.put('Trip.forma', space(tree()));
    copies.changed('Trip.forma');
    await flush();
    const conflict = 'Forma search copies/Trip.sync-conflict-20261215-131200-ABC1234.md';
    files.put(conflict, '> Search copy of [[Trip.forma]] an older version');
    files.put(COPY, '> Search copy of [[Trip.forma]] from the other device');
    copies.changed(conflict);
    await flush();
    assert.ok(files.trashed.includes(conflict));
    assert.equal(files.data.get(COPY), copyMarkdown('Trip.forma', tree()), 'the copy is what the file says');
  }

  // A conflict copy is not trashed while no copy of the space exists (the file cannot be read now): it may be the only text left.
  {
    const { files, copies, flush } = setup();
    files.put('Trip.forma', new Uint8Array([1, 2, 3]));
    const conflict = 'Forma search copies/Trip.sync-conflict-20261215-131200-ABC1234.md';
    files.put(conflict, '> Search copy of [[Trip.forma]] the only version');
    copies.changed(conflict);
    await flush();
    assert.deepEqual(files.trashed, []);
    assert.ok(files.data.has(conflict));
  }

  // Rebuild all: writes every copy, removes copies of files that are gone (and their conflict copies), leaves other files alone.
  {
    const { files, copies } = setup();
    files.put('Trip.forma', space(tree()));
    files.put('Plans/Life.forma', space(node('r', 'Life')));
    files.put('Trip.sync-conflict-20261215-131200-ABC1234.forma', space(node('r', 'Old')));
    const mine = '# Gone\n> Search copy of [[Gone.forma]]. Read only\n';
    files.put('Forma search copies/Gone.md', mine);
    files.put('Forma search copies/Gone.sync-conflict-20261215-131200-ABC1234.md', mine);
    files.put('Forma search copies/Trip.sync-conflict-20261215-131200-ABC1234.md', mine);
    files.put('Forma search copies/readme.txt', 'x');
    files.put('Forma search copies/Ideas.md', 'my own note, not a copy');
    assert.deepEqual(await copies.rebuild(true), { written: 2, removed: 3 });
    assert.deepEqual(files.trashed.sort(), ['Forma search copies/Gone.md', 'Forma search copies/Gone.sync-conflict-20261215-131200-ABC1234.md', 'Forma search copies/Trip.sync-conflict-20261215-131200-ABC1234.md']);
    assert.ok(files.data.has('Forma search copies/Plans/Life.md'));
    assert.ok(files.data.has('Forma search copies/readme.txt'));
    assert.ok(files.data.has('Forma search copies/Ideas.md'), 'a note someone put in the folder stays');
    assert.deepEqual(await copies.rebuild(true), { written: 0, removed: 0 }, 'nothing changed: nothing written');
    files.put('Ideas.forma', space(node('r', 'Ideas')));
    assert.deepEqual(await copies.rebuild(true), { written: 0, removed: 0 });
    assert.equal(files.data.get('Forma search copies/Ideas.md'), 'my own note, not a copy', 'a note of someone else is not overwritten by a copy');
  }

  // Catch up (not all): only copies older than their file are made again (a file synced while Obsidian was closed).
  {
    const { files, copies } = setup();
    files.put('Trip.forma', space(tree()));
    files.put('Life.forma', space(node('r', 'Life')));
    await copies.rebuild(true);
    files.writes.length = 0;
    files.put('Life.forma', space(node('r', 'Life 2')));
    assert.deepEqual(await copies.rebuild(false), { written: 1, removed: 0 });
    assert.deepEqual(files.writes, ['Forma search copies/Life.md']);
    // A save that changed no words (a Node moved) leaves its copy older than the file: the catch-up touches it once, not at every start.
    files.writes.length = 0;
    files.put('Trip.forma', space(tree()));
    assert.deepEqual(await copies.rebuild(false), { written: 0, removed: 0 });
    assert.deepEqual(files.writes, ['Forma search copies/Trip.md'], 'touched');
    files.writes.length = 0;
    assert.deepEqual(await copies.rebuild(false), { written: 0, removed: 0 });
    assert.deepEqual(files.writes, [], 'trusted from then on');
  }

  // The start-up check waits a few seconds and does nothing when the setting is off.
  {
    const { files, copies, flush, state } = setup();
    files.put('Trip.forma', space(tree()));
    copies.catchUp();
    assert.equal(files.writes.length, 0, 'not at once');
    await flush();
    assert.deepEqual(files.writes, [COPY]);
    state.on = false;
    files.put('Life.forma', space(node('r', 'Life')));
    copies.catchUp();
    await flush();
    assert.equal(files.writes.length, 1);
  }

  console.log('ok - search copies');
}

export const copyDone = run();
copyDone.catch((e) => { console.error(e); process.exit(1); });
