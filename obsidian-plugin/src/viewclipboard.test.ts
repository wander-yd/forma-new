// Copy and cut of a picture whose file is gone: the words are still copied, and no error is left unhandled (one
// would stop this run). Run with `npm test`.
import assert from 'node:assert/strict';
import { Bus } from './core/bus';
import { clipToText } from './paste';
import { ViewClipboard } from './viewclipboard';
import { ViewHost } from './viewhost';
import type { RawTopic } from './xmind';
import { noteOf } from './note/model';

const LINE = '![[gone.png]]';

/** Runs [command] on a map whose selected Node is only a picture the vault does not have; returns the text copied. */
async function run(command: 'copy' | 'cut' | 'copy-picture', rich: boolean): Promise<{ text: string; said: string[] }> {
  let text = '';
  const said: string[] = [];
  const clipboard = {
    // A browser that refuses the write before it has looked at the picture (no permission, page not focused).
    ...(rich ? { write: () => Promise.reject(new Error('NotAllowedError')) } : {}),
    writeText: (t: string) => { text = t; return Promise.resolve(); },
  };
  const g = globalThis as unknown as Record<string, unknown>;
  const before = ['navigator', 'ClipboardItem'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const);
  Object.defineProperty(g, 'navigator', { value: { clipboard }, configurable: true });
  Object.defineProperty(g, 'ClipboardItem', { value: rich ? class { constructor(readonly parts: unknown) {} } : undefined, configurable: true });

  const bus = new Bus();
  const sheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: LINE }] } } };
  const host = { bus, doc: { sheets: [sheet], entries: {} }, selected: 'a', selectedIds: ['a'], withContents: (ids: string[]) => ids, drawnPlaces: () => () => null, cutOut: () => {}, change: (edit: () => unknown) => { edit(); } };
  new ViewClipboard(host as unknown as ViewHost, (m) => said.push(m));
  (bus as unknown as Bus<{ command: [unknown] }>).emit('command', command === 'copy-picture' ? { do: command, target: 'gone.png' } : { do: command });

  await new Promise((done) => setTimeout(done, 20));
  for (const [k, d] of before) { if (d) Object.defineProperty(g, k, d); else delete g[k]; }
  return { text, said };
}

void (async () => {
  for (const rich of [true, false]) {
    assert.deepEqual(await run('copy', rich), { text: LINE, said: ['Copied'] });
    assert.equal((await run('cut', rich)).text, LINE);
    assert.deepEqual(await run('copy-picture', rich), { text: '', said: ['Could not copy the picture'] });
  }

  // A copy made in Forma, pasted into a note box that shows an .md: its links as they are to be written there, and as
  // the map has them on the way out.
  const map = 'Plans/Life.forma', md = 'Notes/Trip.md', id = '01HAAAAAAAAAAAAAAAAAAAAAAA';
  const box: RawTopic = { id: 'n', title: `see [[${map}#^${id}|A]]`, formaNote: true, formaDoc: { file: md, view: 'note' }, formaDocOpen: { rev: 1 } };
  const own: RawTopic = { id: 'o', title: `to [[#^${id}|A]]`, formaNote: true };
  const sheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [], detached: [box, own] } } };
  const host = {
    bus: new Bus(), doc: { sheets: [sheet], entries: {} }, selected: '', selectedIds: [] as string[],
    ownPath: map, effects: { linkRules: { resolve: (name: string) => (name === map ? map : null), textFor: (path: string) => path } },
    movedText: ViewHost.prototype.movedText, withContents: (ids: string[]) => ids, drawnPlaces: () => () => null, cutOut: () => {},
  };
  let copiedIn = map;
  const view = new ViewClipboard(host as unknown as ViewHost, () => {}, () => copiedIn);
  const copied = (t: RawTopic): string => {
    host.selectedIds = [host.selected = t.id];
    (host.bus as unknown as Bus<{ command: [unknown] }>).emit('command', { do: 'copy' });
    return clipToText(view.decode(null, false, false, 'note').clip!);
  };
  assert.equal(view.forNote(copied(own), box), `to [[${map}#^${id}|A]]`);
  assert.equal(view.forNote(copied(box), own), `see [[#^${id}|A]]`);
  assert.equal(view.forNote(copied(own), own), own.title);
  // Several at once: written as one copy is (a line each), and a link to a line that comes along stays a link inside the text.
  const lid = 'k3x9ab';
  (sheet.rootTopic.children.attached as RawTopic[]).push({ id: 'a', title: 'A' }, { id: 'b', title: 'B' });
  (sheet.rootTopic.children.detached as RawTopic[]).push({ id: 'l1', title: `see [[#^${lid}|line]]`, formaNote: true }, { id: 'l2', title: `x ^${lid}`, formaNote: true });
  const both = (...ids: string[]): string => { host.selectedIds = ids; host.selected = ids[0]; (host.bus as unknown as Bus<{ command: [unknown] }>).emit('command', { do: 'copy' }); return clipToText(view.decode(null, false, false, 'note').clip!); };
  assert.equal(view.forNote(both('a', 'b'), box), 'A\nB');
  assert.equal(view.forNote(both('l1', 'l2'), box), `see [[#^${lid}|line]]\n\n\nx ^${lid}`);
  const other = { file: 'Other.md' }, shown = { ...box, formaDoc: { ...(box.formaDoc as object), ...other } };
  (sheet.rootTopic.children.detached as RawTopic[]).splice(3, 0, { ...shown, id: 'mid', title: 'M' });
  assert.equal(view.forNote(both('l1', 'mid', 'l2'), box), `see [[#^${lid}|line]]\n\n\nM\n\n\nx ^${lid}`, 'also with a box of another file between them');
  // Nodes into a branch that shows an .md in another folder, out of it, and to another map (EM4).
  {
    const link = `[x](./pic.png) [[#^${id}|A]]`, there = `[x](Plans/pic.png) [[${map}#^${id}|A]]`;
    const plan: RawTopic = { id: 'plan', title: 'Plan', formaDoc: { file: 'Other/Plan.md', view: 'branch' }, formaDocOpen: { rev: 1 }, children: { attached: [{ id: 'in', title: there, notes: { plain: { content: there } } }] } };
    const out: RawTopic = { id: 'out', title: link, children: { attached: [{ id: 'k', title: 'k', notes: { plain: { content: link } } }] } };
    (sheet.rootTopic.children.attached as RawTopic[]).push(plan, out);
    const paste = (t: string, into: string | null): RawTopic => { copied({ id: t, title: '' }); return view.forNodes(view.decode(null, false, false, 'note').clip!, into).topics[0]; };
    const inFile = paste('out', 'in');
    assert.deepEqual([inFile.title, noteOf((inFile.children!.attached as RawTopic[])[0])], [there, there]);
    assert.deepEqual([paste('out', null).title, paste('out', 'a').title], [link, link], 'on the map: as it is');
    const home = paste('in', null), home2 = paste('in', 'a');
    for (const t of [home, home2]) assert.deepEqual([t.title, noteOf(t)], [`[x](Plans/pic.png) [[#^${id}|A]]`, `[x](Plans/pic.png) [[#^${id}|A]]`]);
    assert.equal(paste('in', 'plan').title, there, 'in the same file: as it is');
    assert.equal(paste('plan', null).title, 'Plan');
    // Into a note box, as text: a Node's own title is the map's, what is under it is the file's, also further down.
    const rel = '[x](./pic.png)';
    const two: RawTopic = { id: 'two', title: rel, formaDoc: { file: 'Other/Two.md', view: 'branch' }, formaDocOpen: { rev: 1 }, children: { attached: [{ id: 'two1', title: rel }] } };
    (sheet.rootTopic.children.attached as RawTopic[]).push(two, { id: 'up', title: 'up', children: { attached: [{ ...two, id: 'three' }] } });
    const plain: RawTopic = { ...own, id: 'plain' };
    assert.equal(view.forNote(both('two'), plain), `${rel}\n\t[x](Other/pic.png)`);
    assert.equal(clipToText(view.asWords(view.decode(null, false, false, 'note').clip!, null)), `${rel}\n\t[x](Other/pic.png)`, 'redone as text');
    assert.equal(view.forNote(both('up'), plain), `up\n\t${rel}\n\t\t[x](Other/pic.png)`);
  }
  // Copied in another map: its links and pictures are that map's.
  copiedIn = 'Notes/A.forma';
  const pic: RawTopic = { id: 'p', title: `![](./pic.png) [[#^${id}|A]]`, formaNote: true };
  (sheet.rootTopic.children.detached as RawTopic[]).push(pic);
  assert.equal(view.forNote(copied(pic), { ...box, formaDoc: { file: 'Plans/Trip.md', view: 'note' } }), `![](Notes/pic.png) [[Notes/A.forma#^${id}|A]]`);
  assert.equal(view.forNote('from elsewhere [[#^x]]', box), 'from elsewhere [[#^x]]');
})();
