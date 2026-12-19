// A mind-map centre on a page (src/mapcentre.ts, docs/design/page-space.md §5b, PG4a): which Nodes are centres, and the
// branches the tabs and the Sprint areas read while a page has one. Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from './xmind';
import { textToNote } from './note';
import { centresOf, isCentreOn, isHub, soleCentre } from './mapcentre';
import { areasOf, tabAreas } from './areas';
import { barShown, focusBar } from './space/focus';

const T = (id: string, kids: RawTopic[] = [], extra: Partial<RawTopic> = {}): RawTopic =>
  ({ id, title: id.toUpperCase(), ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });

// The Life map as "Turn into page" leaves it: its central Node is a Node on the page with the mark, its floating Nodes stay.
const page = (more: RawTopic[] = []): RawTopic => ({
  id: 'page', title: 'Life', formaPage: { created: '' },
  children: { detached: [
    T('life', [T('health', [T('gym')]), T('work'), T('home', [T('rent')])], { formaCentre: 1, position: { x: 400, y: 300 } }),
    T('trip', [T('days')], { position: { x: 0, y: 1200 } }),
    { ...textToNote('Shopping\n- eggs'), id: 'memo', position: { x: 900, y: 50 } },
    ...more,
  ] },
});

{
  const p = page();
  assert.deepEqual(centresOf(p).map((t) => t.id), ['life']);
  assert.equal(soleCentre(p)?.id, 'life');
  assert.equal(isCentreOn(p, 'life'), true);
  assert.equal(isCentreOn(p, 'trip'), false);
  assert.equal(isHub(p, 'life'), true, 'a centre is the hub of its map');
  assert.equal(isHub(p, 'page'), false, 'a page\'s title is no hub');
  const m: RawTopic = { id: 'm', title: 'M', children: { detached: [T('x', [], { formaCentre: 1 })] } };
  assert.deepEqual(centresOf(m), [], 'on a mind map the mark is not read');
  assert.equal(isHub(m, 'm'), true, 'a mind map\'s central Node is the hub');
  const nested = page();
  (nested.children!.detached as RawTopic[])[1] = T('trip', [T('inner', [], { formaCentre: 1 })], { position: { x: 0, y: 1200 } });
  assert.deepEqual(centresOf(nested).map((t) => t.id), ['life'], 'a mark on a Node under another Node is not read');
  console.log('ok - which Nodes are mind-map centres');
}

// One centre: its main branches are the page's branches (as on the mind map it came from), the other Nodes on the page are not.
{
  const p = page();
  assert.deepEqual(areasOf(p).map((t) => t.id), ['health', 'work', 'home'], 'the areas: the centre\'s branches, in order');
  assert.deepEqual(tabAreas(p).map((t) => t.id), ['health', 'work', 'home'], 'the tabs: every main branch, as on a mind map');
  const lab = (s: string): string => s;
  assert.deepEqual(focusBar(p, null, lab).tabs.map((x) => [x.id, x.active]), [[null, true], ['health', false], ['work', false], ['home', false]], 'All, then the main branches; no Floating tab on a page');
  assert.deepEqual(focusBar(p, 'gym', lab).tabs.map((x) => x.active), [false, true, false, false], 'inside a main branch: its tab is on');
  assert.deepEqual(focusBar(p, 'days', lab).tabs.map((x) => x.active), [true, false, false, false].map(() => false), 'inside another Node of the page: no tab is on');
  assert.equal(barShown(p, null), true);
  // Two centres: each is a Node on the page again (the design: the page's own Nodes, as with none).
  const two = page([T('second', [T('s1')], { formaCentre: 1, position: { x: 0, y: 2000 } })]);
  assert.equal(soleCentre(two), null);
  assert.deepEqual(areasOf(two).map((t) => t.id), ['life', 'trip', 'second'], 'two centres: the Nodes standing on the page');
  // None: as before PG4a.
  const none = page();
  delete (none.children!.detached as RawTopic[])[0].formaCentre;
  assert.deepEqual(areasOf(none).map((t) => t.id), ['life', 'trip']);
  console.log('ok - one mind-map centre gives the page its branches');
}
