// Files and folders copied (moves/copier.ts, planCopy), over the real page copies: the links of a copy, ids of its own,
// pages with their subpages, and nothing ever written over. Run with `npm test`.
import assert from 'node:assert/strict';
import { readMap, writeMap } from '../forma';
import { type PageFile, pageFileOf, pageInfoOf } from '../pagetree';
import { MapStores } from '../store/registry';
import { PageMarks } from '../store/pagemarks';
import { copyFiles } from './copier';
import { Disk, filesOf, map, node, nodes } from './disk.samples';
import { planCopy } from './plan';

async function copy(d: Disk, picked: string[], into: string): Promise<{ made: string[]; left: string[] }> {
  const files = filesOf(d), stores = new MapStores(files, () => {}), items = d.items();
  const pages = items.filter((i) => i.path.endsWith('.forma')).flatMap((i): PageFile[] => {
    try { return [pageFileOf(i.path, pageInfoOf(readMap(d.map.get(i.path)!.bytes).sheets[0].rootTopic))]; } catch { return []; }
  });
  const plan = planCopy(picked, into, items, pages), said: string[] = [];
  const marks = new PageMarks({
    stores, notice: (m) => said.push(m),
    made: { create: async (p, b) => { if (await files.exists(p)) throw new Error('there'); await files.writeBytes(p, b); }, discard: async (p) => { d.map.delete(p); } },
  });
  const done = await copyFiles(plan.groups, items, pages, 'shortest', {
    read: files.read,
    make: async (p, t) => { assert.ok(!d.map.has(p)); await files.write(p, t); },
    copy: async (from, to) => { assert.ok(!d.map.has(to)); if (d.stuck.has(from)) throw new Error('another program has it'); d.put(to, d.map.get(from)!.bytes); },
    mkdir: files.mkdir,
    pages: async (list, fresh, relink) => ((await marks.copy({ files: [...list], top: null, others: [], fresh }, relink)) ? null : said.splice(0).join()),
  });
  return { made: done.made.map((m) => m.path), left: [...plan.refused, ...done.left].map((l) => l.path) };
}
const idOf = (d: Disk, path: string): string => readMap(d.map.get(path)!.bytes).sheets[0].rootTopic.id;

void (async () => {
  // ---- notes: a copy leads where the original leads, or to the copy of that
  {
    const d = new Disk();
    d.put('Plans/Trip.md', '![](./rome.png) [[Side]] [s](./Side.md) [[Home]] ![](../top.png)');
    for (const p of ['Plans/rome.png', 'Plans/Side.md', 'Home.md', 'top.png']) d.put(p, 'x');
    d.folders.add('Done');
    const before = new Map(d.map);
    assert.deepEqual(await copy(d, ['Plans/Trip.md', 'Plans/Side.md'], 'Done'), { made: ['Done/Trip.md', 'Done/Side.md'], left: [] });
    assert.equal(d.say('Done/Trip.md'), '![](../Plans/rome.png) [[Side]] [s](./Side.md) [[Home]] ![](../top.png)');
    for (const [p, f] of before) assert.equal(d.map.get(p), f, 'the originals are as they were');
    // In the same folder: another name.
    assert.deepEqual((await copy(d, ['Plans/Trip.md'], 'Plans')).made, ['Plans/Trip 1.md']);
    assert.equal(d.say('Plans/Trip 1.md'), d.say('Plans/Trip.md'));
  }

  // ---- a space gets an id of its own, and the note it shows is the copy when that goes along
  {
    const d = new Disk();
    d.put('a/Trip.md', '# Trip');
    d.put('a/Rome.forma', map('rome', [node('n', 'Trip', { formaDoc: { file: 'a/Trip.md', view: 'note' } }), node('m', '![](./pic.png)')]));
    d.put('a/pic.png', 'p');
    d.put('a/.hidden', 'h');
    d.put('a/deep/er/x.txt', 'x');
    d.put('a/Rome.sync-conflict-20261201-101010-ABC1234.forma', map('rome', []));
    d.folders.add('a/empty'); d.folders.add('b');
    assert.deepEqual(await copy(d, ['a'], 'b'), { made: ['b/a'], left: [] });
    assert.deepEqual(d.items().map((i) => i.path).filter((p) => p.startsWith('b/a')).sort(), ['b/a', 'b/a/Rome.forma', 'b/a/Trip.md', 'b/a/deep', 'b/a/deep/er', 'b/a/deep/er/x.txt', 'b/a/empty', 'b/a/pic.png']);
    const [n, m] = nodes(d, 'b/a/Rome.forma');
    assert.deepEqual([(n.formaDoc as { file: string }).file, m.title], ['b/a/Trip.md', '![](./pic.png)']);
    assert.notEqual(idOf(d, 'b/a/Rome.forma'), 'rome');
    assert.equal(idOf(d, 'a/Rome.forma'), 'rome');
    await copy(d, ['a/Rome.forma'], 'b');
    assert.equal((nodes(d, 'b/Rome.forma')[0].formaDoc as { file: string }).file, 'a/Trip.md', 'alone: the same note');
  }

  // ---- a page goes with its subpages, and the copies know each other
  {
    const d = new Disk();
    d.put('Up.forma', map('up', []));
    const sub = readMap(map('sub', []));
    sub.sheets[0].rootTopic.formaTree = { parent: 'up', rank: 'a' };
    d.put('Sub.forma', writeMap(sub, 'forma'));
    assert.deepEqual(await copy(d, ['Sub.forma', 'Up.forma'], 'c'), { made: ['c/Up.forma', 'c/Sub.forma'], left: [] }, 'whichever was picked first');
    assert.equal((readMap(d.map.get('c/Sub.forma')!.bytes).sheets[0].rootTopic.formaTree as { parent: string }).parent, idOf(d, 'c/Up.forma'));
  }

  // ---- spaces that lead to each other by their ids: the copies do, and a note with such a link; one that cannot be read keeps back no other
  {
    const d = new Disk();
    d.put('t/Master.forma', map('master', [node('n', 'Rome', { formaDoor: { file: 't/Rome.forma', id: 'rome-1' } }), node('o', 'Out', { formaDoor: { file: 'Out.forma', id: 'out' } }), node('l', '[[Rome#^rome-1|x]] [[Rome.forma#^n]] [[Out#^out]]')]));
    d.put('t/Rome.forma', map('rome-1', []));
    d.put('t/Broken.forma', 'no');
    d.put('t/Note.md', '[[Rome.forma#^rome-1]]');
    d.put('Out.forma', map('out', []));
    d.put('Forma search copies/t/Rome.md', 'copy');
    assert.deepEqual(await copy(d, ['t'], ''), { made: ['t 1'], left: ['t/Broken.forma'] });
    const rome = idOf(d, 't 1/Rome.forma'), [n, o, l] = nodes(d, 't 1/Master.forma');
    assert.notEqual(rome, 'rome-1');
    assert.deepEqual([n.formaDoor, o.formaDoor], [{ file: 't 1/Rome.forma', id: rome }, { file: 'Out.forma', id: 'out' }]);
    assert.equal(l.title, `[[Rome#^${rome}|x]] [[Rome.forma#^n]] [[Out#^out]]`);
    assert.equal(d.say('t 1/Note.md'), `[[Rome.forma#^${rome}]]`);
    // Under another name: found by the name of the space, not by that of its search copy.
    d.put('b/Rome.forma', map('b', []));
    d.put('t/To.md', '[[Rome]]');
    await copy(d, ['t/To.md', 't/Rome.forma'], 'b');
    assert.match(d.say('b/To.md'), /Rome 1/);
  }

  // ---- a space that cannot be read gets no copy: the door goes on leading to it
  {
    const d = new Disk();
    d.put('t/Master.forma', map('master', [node('n', 'x', { formaDoor: { file: 't/Broken.forma', id: 'broken' } }), node('m', '[[Broken]] [[Shut]]')]));
    d.put('t/Broken.forma', 'no');
    d.put('t/Shut.md', 'x'); d.shut.add('t/Shut.md');
    assert.deepEqual(await copy(d, ['t'], ''), { made: ['t 1'], left: ['t/Broken.forma', 't/Shut.md'] });
    assert.deepEqual(nodes(d, 't 1/Master.forma')[0].formaDoor, { file: 't/Broken.forma', id: 'broken' });
  }

  // ---- two spaces with one id (a copy made in Explorer): what names the other one goes on leading there
  {
    const d = new Disk();
    const under = (id: string): Uint8Array => { const doc = readMap(map(id, [])); doc.sheets[0].rootTopic.formaTree = { parent: 'up', rank: 'a' }; return writeMap(doc, 'forma'); };
    d.put('t/Rome.forma', map('rome-1', []));
    d.put('Out/Rome.forma', map('rome-1', []));
    d.put('t/Master.forma', map('master', [node('n', '[[Out/Rome#^rome-1]] [r](../Out/Rome.forma#^rome-1) [[Rome#^rome-1]] [s](./Rome.forma#^rome-1)', { formaDoor: { file: 'Out/Rome.forma', id: 'rome-1' } }), node('g', 'x', { formaDoor: { file: 'Gone.forma', id: 'rome-1' } })]));
    for (const dir of ['t/a', 't/b']) { d.put(`${dir}/Up.forma`, map('up', [])); d.put(`${dir}/Sub.forma`, under('sub')); }
    await copy(d, ['t'], '');
    const [n, g] = nodes(d, 't 1/Master.forma'), rome = idOf(d, 't 1/Rome.forma');
    assert.deepEqual(n.formaDoor, { file: 'Out/Rome.forma', id: 'rome-1' });
    assert.deepEqual(g.formaDoor, { file: 't 1/Rome.forma', id: rome }, 'a door whose file has another name now: by its id');
    assert.equal(n.title, `[[Out/Rome#^rome-1]] [r](../Out/Rome.forma#^rome-1) [[Rome#^${rome}]] [s](./Rome.forma#^${rome})`);
    for (const dir of ['t 1/a', 't 1/b']) assert.equal((readMap(d.map.get(`${dir}/Sub.forma`)!.bytes).sheets[0].rootTopic.formaTree as { parent: string }).parent, idOf(d, `${dir}/Up.forma`), dir);
    assert.notEqual(idOf(d, 't 1/a/Up.forma'), idOf(d, 't 1/b/Up.forma'));
  }

  // ---- a note that is no UTF-8 is copied byte by byte, also when a link in it would change
  {
    const d = new Disk(), old = Uint8Array.from([0xc4, 0xe3, ...new TextEncoder().encode(' [x](./y.md)')]);
    d.put('a/Old.md', old);
    d.put('a/y.md', 'y');
    await copy(d, ['a/Old.md'], '');
    assert.deepEqual(d.map.get('Old.md')!.bytes, old);
  }

  // ---- what is not copied is said
  {
    const d = new Disk();
    for (const p of ['a/x.png', 'a/y.png', 'planner/d.json', 'N.sync-conflict-20261201-101010-ABC1234.md']) d.put(p, 'x');
    d.stuck.add('a/x.png');
    assert.deepEqual(await copy(d, ['a', 'planner', 'N.sync-conflict-20261201-101010-ABC1234.md'], 'b'), { made: ['b/a'], left: ['planner', 'N.sync-conflict-20261201-101010-ABC1234.md', 'a/x.png'] });
    assert.deepEqual((await copy(d, ['a'], 'a')).left, ['a']);
    assert.deepEqual((await copy(d, ['a/y.png'], 'planner')).left, ['a/y.png']);
  }
  console.log('moves/copier: ok');
})().catch((e) => { console.error(e); process.exit(1); });
