// The .md files a note box is turned into and back from (store/notefile.ts, EM3): their names, a new file that is
// written and read back and never over another, the trash only for what is just as the map has it, and finding a moved
// file again. Run with `npm test`.
import assert from 'node:assert/strict';
import { NoteFiles, type NoteFilesDeps } from './notefile';
import { newDocText, seenButFor, seenOf, splitDoc } from './fold';

function vault(files: Record<string, string> = {}, over: Partial<NoteFilesDeps['files']> = {}) {
  const map = new Map(Object.entries(files));
  const trashed: string[] = [];
  const f: NoteFilesDeps['files'] = {
    exists: async (p) => map.has(p),
    read: async (p) => { const t = map.get(p); if (t === undefined) throw new Error('not found'); return t; },
    writeBytes: async (p, b) => { map.set(p, new TextDecoder().decode(b)); },
    trash: async (p) => { map.delete(p); trashed.push(p); },
    ...over,
  };
  const notes = (): { path: string; size: number }[] => [...map].map(([path, t]) => ({ path, size: new TextEncoder().encode(t).length }));
  return { map, trashed, nf: new NoteFiles({ files: f, notes }) };
}

void (async () => {
  // The name: the first line that has words, without its marks and what a file name cannot take; beside the map.
  {
    const { nf } = vault({ 'Plans/Trip.md': 'x', 'Plans/untitled.md': '' });
    assert.equal(await nf.freePath('Plans/Life.forma', 'Trip\nmore'), 'Plans/Trip 1.md', 'a taken name gets a number');
    assert.equal(await nf.freePath('Life.forma', '[[trip]]\nmore'), 'trip 1.md', 'nor one a note in another folder has: links by that name lead there');
    assert.equal(await nf.freePath('Life.forma', '# What / **why**: now?\nmore'), 'What why now.md');
    assert.equal(await nf.freePath('Life.forma', '\n![[cat.png]]\n- [ ] Buy milk ^a1b2c3\n'), 'Buy milk.md');
    assert.equal(await nf.freePath('Plans/Life.forma', '![[cat.png]]'), 'Plans/Untitled 1.md', 'no words: Untitled, any case counts as taken');
    assert.equal(await nf.freePath('Life.forma', '读书 计划'), '读书 计划.md');
  }
  // One the vault does not list yet is seen on the disk.
  {
    const { map, nf } = vault();
    const hidden = new NoteFiles({ files: { exists: async (p) => map.has(p) || p === 'Trip.md', read: async () => '', writeBytes: async () => {} }, notes: () => [] });
    assert.equal(await hidden.freePath('Life.forma', 'Trip'), 'Trip 1.md');
    assert.ok(nf);
  }
  // Making the file.
  {
    const { map, nf } = vault({ 'There.md': 'mine' });
    await nf.create('New.md', 'a\nb\n');
    assert.equal(map.get('New.md'), 'a\nb\n');
    await assert.rejects(nf.create('There.md', 'x'), /there already/);
    assert.equal(map.get('There.md'), 'mine', 'never written over');
  }
  // A write that stops half way leaves nothing; a file that came from elsewhere meanwhile stays.
  {
    const half = vault({}, { writeBytes: async (p, b) => { half.map.set(p, new TextDecoder().decode(b).slice(0, 1)); } });
    await assert.rejects(half.nf.create('New.md', 'abc'), /could not write/);
    assert.ok(!half.map.has('New.md'), 'the half is gone');
    const other = vault({}, { writeBytes: async (p) => { other.map.set(p, 'from the phone'); throw new Error('exists'); } });
    await assert.rejects(other.nf.create('New.md', 'abc'), /could not write/);
    assert.equal(other.map.get('New.md'), 'from the phone');
  }
  // The trash: only what holds just this text.
  {
    const { map, trashed, nf } = vault({ 'A.md': 'a', 'B.md': 'b, changed' });
    assert.equal(await nf.discard('A.md', 'a'), 'gone');
    assert.equal(await nf.discard('B.md', 'b'), 'other');
    assert.equal(await nf.discard('C.md', 'c'), 'other', 'one that is not there');
    assert.deepEqual([trashed, map.get('B.md')], [['A.md'], 'b, changed']);
    assert.equal(await vault({ 'A.md': 'a' }, { trash: undefined }).nf.discard('A.md', 'a'), 'no trash');
  }
  // A file that was moved: the one with just that text.
  {
    const text = 'A plan for the summer in three parts.\n';
    const seen = seenOf(text);
    const none = new Set<string>();
    assert.equal(await vault({ 'Old/Plan.md': text, 'X.md': 'x' }).nf.moved('Plan.md', seen, none), 'Old/Plan.md');
    assert.equal(await vault({ 'Summer.md': text }).nf.moved('Plan.md', seen, none), 'Summer.md', 'renamed: known by its words');
    assert.equal(await vault({ 'Summer.md': text }).nf.moved('Plan.md', seenButFor(seenButFor(seen, 'x'), 'y'), none), 'Summer.md', 'also after two devices changed its cards');
    assert.equal(await vault({ 'A.md': text, 'B.md': text }).nf.moved('Plan.md', seen, none), null, 'two: neither');
    assert.equal(await vault({ 'A.md': text, 'Old/plan.md': text }).nf.moved('Plan.md', seen, none), 'Old/plan.md', 'the one of its name first');
    assert.equal(await vault({ 'A/Plan.md': text, 'B/Plan.md': text, 'C.md': text }).nf.moved('Plan.md', seen, none), null);
    assert.equal(await vault({ 'Old/Plan.md': `${text}more` }).nf.moved('Plan.md', seen, none), null, 'other words: another file');
    assert.equal(await vault({ 'Summer.md': text }).nf.moved('Plan.md', seen, new Set(['Summer.md'])), null, 'one the map shows already');
    assert.equal(await vault({ 'Other.md': 'ok\n' }).nf.moved('Plan.md', seenOf('ok\n'), none), null, 'too few letters to be sure');
    assert.equal(await vault({ 'Sub/Plan.md': '暑假的计划\n' }).nf.moved('Plan.md', seenOf('暑假的计划\n'), none), 'Sub/Plan.md');
  }
  // The text of a new file ends with one line break, and never starts as a properties block.
  assert.equal(newDocText('\n\nTrip\n\n'), 'Trip\n');
  assert.equal(newDocText(''), '');
  assert.equal(newDocText('  - in\n- out'), '  - in\n- out\n', 'how far the first line is in stays');
  assert.equal(splitDoc(newDocText('---\na: b\n---\nwords')).body, '---\na: b\n---\nwords');
  console.log('notefile.test.ts: ok');
})().catch((e) => { console.error(e); process.exit(1); });
