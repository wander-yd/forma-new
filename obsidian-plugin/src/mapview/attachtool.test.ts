// Files pasted with something selected: each line is written for the file it goes into (EM4). Run with `npm test`.
import assert from 'node:assert/strict';
import { type RawTopic, type XmindDoc, detachedOf, findTopic } from '../xmind';
import { noteText } from '../note/model';
import type { LinkRules } from '../note/movelinks';
import { showDoc } from '../store/mapdocs';
import { layoutTree } from '../layout';
import { ViewHost } from '../viewhost';
import { AttachTool } from './attachtool';
import type { MapHost } from './host';

const OWN = 'Plans/Life.forma';
/** A link to a file is another text in each file it is in: here it starts with that file's name. */
const linkIn = (file: string, name: string): string => `${file.replace(/\W/g, '_')} ${name}`;
const rules: LinkRules = { resolve: (link, from) => { const name = link.slice(link.indexOf(' ') + 1); return link === linkIn(from, name) ? `Pics/${name}` : null; }, textFor: (path, from) => linkIn(from, path.slice(5)), exists: () => true };

async function paste(id: string, name: string, meanwhile?: (doc: XmindDoc) => void): Promise<{ root: RawTopic; from: string[] }> {
  const detached = [
    { id: 'tree', title: 'Trip', position: { x: 300, y: 0 } }, { id: 'box', title: 'Box', formaNote: true, position: { x: 600, y: 0 } },
  ] as RawTopic[];
  const doc = { entries: {}, sheets: [{ id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }], detached } } }] } as unknown as XmindDoc;
  const [s] = doc.sheets, root = s.rootTopic;
  showDoc(s, findTopic(root, 'tree')!, 'Notes/Trip.md', 'branch', '- in\n');
  showDoc(s, findTopic(root, 'box')!, 'Boxes/Box.md', 'note', 'Box\n');
  const inside = findTopic(root, 'tree')!.children!.attached![0] as RawTopic;
  const plain = (text: string): { w: number; h: number; lines: string[] } => ({ w: 20 + text.length, h: 20, lines: text.split('\n') });
  const layout = () => layoutTree(root, () => ({ w: 60, h: 20, lines: ['x'] }), plain);
  const view = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {}, linkRules: rules });
  view.open(doc);
  Object.defineProperty(view, 'ownPath', { get: () => OWN });
  view.selectedIds = [id === 'in' ? inside.id : id];
  view.selected = view.selectedIds[0];
  const host = {
    contentEl: { addEventListener: () => {} }, view, get boxes() { return layout(); }, layout, scale: 1, tx: 0, ty: 0,
    svg: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) }, viewSize: () => ({ w: 800, h: 600 }), platform: { notice: () => {} },
  } as unknown as MapHost;
  const from: string[] = [];
  const tool = new AttachTool(host, { state: () => 'ok', askLarge: async () => true, save: async (n, _b, f) => { from.push(f); meanwhile?.(view.doc!); return { path: `Pics/${n}`, line: `![[${linkIn(f, n)}]]`, embed: { target: linkIn(f, n) } }; } });
  await tool.addPasted([new File([new Uint8Array([1, 2, 3])], name)]);
  return { root: view.doc!.sheets[0].rootTopic, from };
}
const kids = (root: RawTopic, id: string): string[] => (findTopic(root, id)?.children?.attached ?? []).map((t) => t.title ?? '');
const free = (root: RawTopic): string[] => detachedOf(root).slice(2).map((t) => noteText(t));

void (async () => {
  // A picture with a Node selected is its child: in the file that the Node shows, or is in, or in the map.
  const tree = await paste('tree', 'cat.png');
  assert.deepEqual([tree.from, kids(tree.root, 'tree')], [['Notes/Trip.md'], ['in', '![[Notes_Trip_md cat.png]]']]);
  const inside = (await paste('in', 'cat.png')).root;
  assert.deepEqual(kids(inside, findTopic(inside, 'tree')!.children!.attached![0].id), ['![[Notes_Trip_md cat.png]]']);
  assert.deepEqual(kids((await paste('a', 'cat.png')).root, 'a'), ['![[Plans_Life_forma cat.png]]']);
  // Another file is a card beside it, in the map.
  const card = (await paste('tree', 'plan.pdf')).root;
  assert.deepEqual([kids(card, 'tree'), free(card)], [['in'], ['![[Plans_Life_forma plan.pdf]]']]);
  // Anything goes into a note box, so into its file.
  assert.equal(noteText(findTopic((await paste('box', 'plan.pdf')).root, 'box')!), 'Box\n![[Boxes_Box_md plan.pdf]]');
  // The file was let go of while the picture was saved, by an undo (another tree in the same map): it is written for the map.
  const undone = (await paste('tree', 'cat.png', (d) => { const s = JSON.parse(JSON.stringify(d.sheets)) as typeof d.sheets; const t = findTopic(s[0].rootTopic, 'tree')!; delete t.formaDoc; delete t.formaDocOpen; d.sheets = s; })).root;
  assert.deepEqual(kids(undone, 'tree'), ['in', '![[Plans_Life_forma cat.png]]']);
  console.log('attachtool.test.ts: ok');
})().catch((e) => { console.error(e); process.exit(1); });
