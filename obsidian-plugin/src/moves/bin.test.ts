// Files deleted and taken back (moves/bin.ts): what goes and what does not, where to, and the pages that stay. `npm test`.
import assert from 'node:assert/strict';
import type { PageFile, TreeMark, TreeWrite } from '../pagetree';
import { type BinHost, deleteFiles, placesWithout, planDelete, takeBack } from './bin';
import { Disk } from './disk.samples';
import { askDelete, backWords, copiedWords, deletedWords } from './words';

const page = (path: string, id: string, tree: TreeMark | null): PageFile => ({ path, id, kind: 'page', created: '2026-12-27T10:00:00Z', tree });
const disk = (...paths: string[]): Disk => { const d = new Disk(); for (const p of paths) d.put(p, p); return d; };

function host(d: Disk, takes: (path: string) => boolean = () => false): BinHost & { heard: string[]; written: TreeWrite[][] } {
  const heard: string[] = [], written: TreeWrite[][] = [];
  return {
    heard, written,
    recycle: async (path) => { if (d.stuck.has(path)) throw new Error('another program has it'); if (takes(path)) d.rename(path, `bin of the computer ${heard.length}`); return takes(path); },
    toTrash: async (path) => { if (!d.items().some((i) => i.path === path)) return null; for (let n = 0; ; n++) { const to = `.trash/${path.slice(path.lastIndexOf('/') + 1)}${n || ''}`; if (!d.items().some((i) => i.path === to)) { d.rename(path, to); return to; } } },
    putBack: async (kept, path) => d.rename(kept, path),
    hold: async (_p, work) => work(),
    exists: async (path) => d.items().some((i) => i.path === path),
    gone: (g) => { heard.push(`-${g.path}`); },
    back: (g) => { heard.push(`+${g.path}`); },
    places: async (w) => { written.push(w); },
  };
}

void (async () => {
  // ---- what goes: a folder with what is in it once, nothing of Forma's own or of other programs
  {
    const d = disk('a/x.md', 'a/b/y.png', 'a/.keep', 'c.md', 'planner/2026.json', '.obsidian/app.json', 'v/.git/HEAD', 's/~syncthing~n.md.tmp', 's/n.md');
    const plan = planDelete(['a', 'a/x.md', 'c.md', 'planner', '.obsidian', 'v', 's/n.md', 'no.md'], d.items(), [], (p) => !p.endsWith('.png'));
    assert.deepEqual(plan.goes.map((g) => g.path), ['a', 'c.md']);
    assert.deepEqual([plan.inside, plan.hidden], [2, 1]);
    assert.deepEqual(plan.refused.map((r) => r.path), ['planner', '.obsidian', 'v', 's/n.md', 'no.md']);
    assert.deepEqual(askDelete(plan, 'trash'), { title: 'Delete 1 file and 1 folder?', lines: ['With 2 files in the folder, 1 of them hidden in this list.', 'They go to the folder .trash in this folder, and Undo brings them back.'] });
  }

  // ---- to .trash, and back; what another program has stays
  {
    const d = disk('a/x.md', 'b/x.md', 'a/y.md'), h = host(d);
    d.stuck.add('a/y.md');
    const done = await deleteFiles(planDelete(['a/x.md', 'b/x.md', 'a/y.md'], d.items(), []), false, h);
    assert.deepEqual([done.gone.map((g) => g.kept), done.left.map((l) => l.path), done.instead], [['.trash/x.md', '.trash/x.md1'], ['a/y.md'], false]);
    assert.equal(deletedWords(done), 'Deleted 2 files');
    d.put('a/x.md', 'another');
    const { back, left } = await takeBack(done, h);
    assert.deepEqual([back.map((b) => b.path), left.map((l) => l.path)], [['b/x.md'], ['a/x.md']]);
    assert.deepEqual([d.say('b/x.md'), d.say('a/x.md'), d.say('.trash/x.md')], ['b/x.md', 'another', 'a/x.md'], 'nothing is written over, nothing is lost');
    assert.deepEqual(h.heard, ['-a/x.md', '-b/x.md', '+b/x.md']);
    assert.equal(backWords(back), 'x.md is back');
  }

  // ---- to the computer's bin, or to .trash where that takes none
  {
    const d = disk('x.md', 'y.md'), h = host(d, (p) => p === 'x.md');
    const done = await deleteFiles(planDelete(['x.md', 'y.md'], d.items(), []), true, h);
    assert.deepEqual([done.gone.map((g) => g.kept), done.instead], [[null, '.trash/y.md'], true]);
    assert.match(deletedWords(done), /^Deleted 2 files · in \.trash, as/);
    const { back, left } = await takeBack(done, h);
    assert.deepEqual([back.map((b) => b.path), left.map((l) => l.path)], [['y.md'], ['x.md']]);
    assert.match(left[0].why, /recycle bin/);
  }

  // ---- subpages stay, one level up, and Undo puts them under their page again
  {
    const pages = [page('n/Up.forma', 'up', { rank: 'a' }), page('n/One.forma', 'one', { parent: 'up', rank: 'a' }), page('n/Two.forma', 'two', { parent: 'one', rank: 'a' }), page('n/Last.forma', 'last', { rank: 'b' })];
    const d = disk(...pages.map((p) => p.path)), h = host(d);
    const plan = planDelete(['n/Up.forma', 'n/One.forma'], d.items(), pages);
    assert.equal(plan.subpages, 1);
    assert.match(askDelete(plan, 'system').lines.join(' '), /^1 subpage stays, one level up\. They go to the recycle bin/);
    const done = await deleteFiles(plan, false, h);
    const [written] = h.written;
    assert.deepEqual(written.map((w) => w.path), ['n/Two.forma']);
    assert.equal(written[0].mark?.parent, undefined);
    assert.ok(written[0].mark!.rank < 'b', 'where its upper page was');
    await takeBack(done, h);
    assert.deepEqual(h.written[1], [{ path: 'n/Two.forma', mark: { parent: 'one', rank: 'a' } }]);
    // The upper page could not go: its subpage stays under it.
    const e = disk(...pages.map((p) => p.path)), k = host(e);
    e.stuck.add('n/Up.forma');
    await deleteFiles(planDelete(['n/Up.forma'], e.items(), pages), false, k);
    assert.deepEqual(k.written, []);
    assert.deepEqual(placesWithout(['n/Last.forma'], pages), { after: [], before: [] });
  }

  // ---- something else cannot come back: the page that does gets its subpages; what went meanwhile is no deleted file
  {
    const pages = [page('Up.forma', 'up', { rank: 'a' }), page('Sub.forma', 'sub', { parent: 'up', rank: 'a' })];
    const d = disk('Up.forma', 'Sub.forma', 'x.md', 'y.md'), h = host(d), plan = planDelete(['Up.forma', 'x.md', 'y.md'], d.items(), pages);
    d.map.delete('y.md');
    const done = await deleteFiles(plan, false, h);
    assert.deepEqual([done.gone.map((g) => g.path), done.left], [['Up.forma', 'x.md'], [{ path: 'y.md', why: 'it is not there any more' }]]);
    d.put('x.md', 'new');
    await takeBack(done, h);
    assert.deepEqual(h.written[1], [{ path: 'Sub.forma', mark: { parent: 'up', rank: 'a' } }]);
  }

  assert.equal(copiedWords([{ path: 'b/x.md', dir: false }], 'b'), 'Copied to b: x.md');
  console.log('moves/bin: ok');
})().catch((e) => { console.error(e); process.exit(1); });
