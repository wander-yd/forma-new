// Files dropped on the list from elsewhere on the computer (moves/bringer.ts, planBring). Run with `npm test`.
import assert from 'node:assert/strict';
import { newFormaPage, readMap, writeMap } from '../forma';
import { bringFiles } from './bringer';
import { Disk, filesOf, map, node, text, utf } from './disk.samples';
import { type Found, planBring } from './plan';
import { broughtWords } from './words';

async function bring(d: Disk, from: Record<string, string | Uint8Array | null>, into: string, ids: string[] = [], names: Record<string, string> = {}): Promise<{ made: Found[]; left: Record<string, string> }> {
  const dropped = Object.entries(from).map(([path, data]) => ({ path, dir: data === null })), files = filesOf(d);
  const plan = planBring(dropped, into, d.items());
  const { made, left } = await bringFiles(plan.groups, ids, {
    read: async (p) => { const data = from[p]!; if (data === 'locked') throw new Error('another program has it'); return typeof data === 'string' ? utf.encode(data) : data; },
    called: (p) => names[p] ?? p.slice(p.lastIndexOf('/') + 1),
    make: async (p, b) => { assert.ok(!d.map.has(p), `nothing is written over ${p}`); d.put(p, b); },
    mkdir: files.mkdir,
  });
  return { made, left: Object.fromEntries([...plan.refused, ...left].map((l) => [l.path, l.why])) };
}
const root = (d: Disk, path: string) => readMap(d.map.get(path)!.bytes).sheets[0].rootTopic;

void (async () => {
  // ---- files, and a folder with what is in it; a name that is there gets a number, whatever its case
  {
    const d = new Disk();
    d.put('Trip/Rome.png', 'old');
    const { made, left } = await bring(d, { 'rome.png': 'new', 'Photos': null, 'Photos/a.jpg': 'a', 'Photos/2026': null, 'Photos/2026/b.jpg': 'b', 'Photos/.picasa.ini': 'x', 'Photos/.git': null, 'Photos/.git/HEAD': 'x', 'Photos/empty': null }, 'Trip');
    assert.deepEqual(made, [{ path: 'Trip/rome 1.png', dir: false }, { path: 'Trip/Photos', dir: true }]);
    assert.deepEqual(left, {});
    assert.equal(d.say('Trip/Rome.png'), 'old');
    assert.equal(d.say('Trip/rome 1.png'), 'new');
    assert.deepEqual(d.items().map((i) => i.path).filter((p) => p.startsWith('Trip/Photos/')).sort(), ['Trip/Photos/2026', 'Trip/Photos/2026/b.jpg', 'Trip/Photos/a.jpg', 'Trip/Photos/empty'], 'what other programs keep in it stays behind');
    assert.equal(broughtWords(made, 'Trip'), 'Copied 1 file and 1 folder to Trip');
    assert.deepEqual((await bring(d, { 'Photos': null, 'Photos/c.jpg': 'c' }, 'Trip')).made, [{ path: 'Trip/Photos 1', dir: true }], 'folders are not mixed');
  }

  // ---- what does not go in is said; one that cannot be read keeps back no other
  {
    const d = new Disk();
    const { made, left } = await bring(d, { '.obsidian': null, '.obsidian/app.json': '{}', '.env': 'x', '~syncthing~a.md.tmp': 'x', 'a.sync-conflict-20261201-101010-ABC1234.md': 'x', 'shut.docx': 'locked', 'ok.docx': 'w' }, '');
    assert.deepEqual(made, [{ path: 'ok.docx', dir: false }]);
    assert.deepEqual(Object.keys(left).sort(), ['.env', '.obsidian', 'a.sync-conflict-20261201-101010-ABC1234.md', 'shut.docx', '~syncthing~a.md.tmp'].sort());
    assert.equal(left['shut.docx'], 'another program has it');
    assert.deepEqual([...d.map.keys()], ['ok.docx']);
    assert.match((await bring(d, { 'a.md': 'x' }, 'planner')).left['a.md'], /for what Forma itself keeps/);
    // A folder that would be taken for Forma's own.
    assert.match((await bring(d, { 'Planner': null, 'Planner/a.md': 'x' }, '')).left['Planner'], /keeps its own files/);
    assert.deepEqual((await bring(d, { 'planner': null }, 'Work')).made, [{ path: 'Work/planner', dir: true }]);
  }

  // ---- a space that is here already gets an id of its own, and what in it named itself follows; another keeps every byte
  {
    const d = new Disk();
    const here = map('trip', [node('n', 'See [[#^trip|the top]]')]), other = map('other', []);
    const twice = map('new', []);
    await bring(d, { 'Trip.forma': here, 'Other.forma': other, 'New.forma': twice, 'New again.forma': twice, 'Bad.forma': 'not a map' }, '', ['trip', 'home']);
    assert.notEqual(root(d, 'Trip.forma').id, 'trip');
    assert.ok(JSON.stringify(root(d, 'Trip.forma')).includes(`[[#^${root(d, 'Trip.forma').id}|`));
    assert.deepEqual(d.map.get('Other.forma')!.bytes, other);
    assert.equal(root(d, 'New.forma').id, 'new');
    assert.notEqual(root(d, 'New again.forma').id, 'new', 'two of them, dropped together');
    assert.equal(text(d.map.get('Bad.forma')!.bytes), 'not a map');
  }

  // ---- a page that gets a number is called so, title and file
  {
    const d = new Disk(), doc = readMap(newFormaPage());
    doc.sheets[0].rootTopic.title = 'Trip';
    d.put('Trip.forma', 'x');
    const id = doc.sheets[0].rootTopic.id;
    await bring(d, { 'Trip.forma': writeMap(doc, 'forma') }, '');
    assert.equal(root(d, 'Trip 1.forma').title, 'Trip 1');
    assert.equal(root(d, 'Trip 1.forma').id, id);
    // (Two of one name, dropped together: the second has its number before it gets here.)
    const e = new Disk();
    await bring(e, { 'Trip 1.forma': writeMap(doc, 'forma') }, '', [], { 'Trip 1.forma': 'Trip.forma' });
    assert.equal(root(e, 'Trip 1.forma').title, 'Trip 1');
  }
  console.log('bringer: ok');
})().catch((e) => { console.error(e); process.exit(1); });
