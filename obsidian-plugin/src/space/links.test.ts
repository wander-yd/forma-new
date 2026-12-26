// Following links (src/space/links.ts) with a stand-in for the view: where an address goes, the jump to a note of this
// file and the way back, the arrival from another file, a link that cannot be found. Run with `npm test`.

import assert from 'node:assert/strict';
import { wikiHref } from '../note/wikilink';
import type { Box } from '../layout';
import type { RawTopic } from '../xmind';
import { Links, LinksSurface, linkUnder, ownerUnder } from './links';
import type { Pan } from './viewport';

// The flash draws one SVG rect in the map's document: a stand-in that keeps what was set on it.
const flashes: Array<Record<string, string>> = [];
const page = {
  createElementNS: () => {
    const attrs: Record<string, string> = {};
    flashes.push(attrs);
    return { setAttribute: (k: string, v: string) => { attrs[k] = v; }, style: {}, remove: () => {} };
  },
};

const root: RawTopic = {
  id: 'root',
  children: {
    attached: [{ id: 'a', title: 'A' }, { id: 'card', title: 'Pack the bag', formaSrc: { n: 2, up: -1, k: 1, line: '2. Pack the bag ^pp22qq', title: 'Pack the bag', indent: '', head: '2. ', lid: 'pp22qq' } }, { id: 'f', title: 'F', branch: 'folded', children: { attached: [{ id: 'deep', title: 'Deep' }] } }],
    // A note box with a line that has an id (the third block).
    detached: [{ id: 'n1', title: 'Trip', formaNote: true, notes: { plain: { content: 'one\nBook the flight ^k3x9ab' } } }],
  },
};
const box = (id: string): Box => ({ id, x: 100, y: 50, w: 200, h: 100 } as unknown as Box);
/** A note's blocks are 20 px high from 30 px under the top. */
const lineAt = (_b: Box, index: number) => ({ x: 100, y: 50 + 30 + index * 20, w: 200, h: 20 });

function make(over: Partial<LinksSurface> = {}, opts: { fitted?: boolean; drawn?: string[] } = {}) {
  const log: string[] = [];
  let pan: Pan = { tx: 5, ty: 6, scale: 0.5 };
  let selected: string[] = ['a'];
  let drawn = opts.drawn ?? ['root', 'a', 'f', 'n1'];
  let time = 10_000;
  const surface: LinksSurface = {
    files: {
      resolve: () => null, named: () => null, isForma: () => true, has: async () => true, locate: async () => null, here: () => [], titleOf: async () => null,
    },
    filePath: () => 'Dir/Own.forma',
    root: () => root,
    boxes: () => drawn.map(box),
    world: () => ({ ownerDocument: page, appendChild: () => { log.push('world+'); } }) as never,
    viewSize: () => ({ w: 1000, h: 600 }),
    scale: () => pan.scale,
    pan: () => pan,
    jumpTo: (p) => { pan = p; log.push('jump'); },
    fitted: () => opts.fitted ?? true,
    render: () => { log.push('render'); },
    updateChrome: () => { log.push('chrome'); },
    revealSoon: () => { log.push('revealSoon'); },
    cancelReveal: () => { log.push('cancelReveal'); },
    finishEditing: () => { log.push('finish'); },
    selectedIds: () => selected,
    setSelectedIds: (ids) => { selected = ids; },
    select: (id) => { selected = [id]; log.push(`select ${id}`); },
    fold: (f) => { log.push(`change ${f()}`); drawn = [...drawn, 'deep']; },
    setNoteBody: () => {},
    lineRect: lineAt,
    showLine: (id, index) => { log.push(`showLine ${id} ${index}`); },
    revealLocal: () => false,
    openInVault: (l, t) => { log.push(`vault ${l} ${t}`); },
    openExternal: (h) => { log.push(`external ${h}`); },
    openFile: (p, id, t) => { log.push(`file ${p} ${id} ${t}`); return true; },
    notice: (m) => { log.push(`notice ${m}`); },
    now: () => time,
    ...over,
  };
  return { links: new Links(surface), log, pan: () => pan, selected: () => selected, tick: (ms: number) => { time += ms; } };
}

void (async () => {
// Where an address goes: the browser, Obsidian, or the vault.
{
  const t = make();
  t.links.open('https://example.com');
  t.links.open('mailto:a@b.c');
  t.links.open('Some%20Note.md', true);
  t.links.open('50%off');
  assert.deepEqual(t.log, ['external https://example.com', 'external mailto:a@b.c', 'vault Some Note.md true', 'vault 50%off false']);
}

// A link to a note of this file: the note is selected and centred, zoomed to 100%, with one flash; the way back returns.
{
  const t = make();
  assert.equal(t.links.canGoBack, false);
  assert.equal(t.links.goTo('a'), true);
  assert.deepEqual(t.pan(), { tx: 500 - 200, ty: 300 - 100, scale: 1 });
  assert.deepEqual(t.selected(), ['a']);
  assert.equal(flashes.length, 1, 'one flash');
  assert.equal(flashes[0].width, `${200 + 8}`);
  assert.equal(t.links.canGoBack, true);
  t.links.goBack();
  assert.deepEqual(t.pan(), { tx: 5, ty: 6, scale: 0.5 });
  assert.equal(t.links.canGoBack, false);
  assert.equal(t.links.goTo('nope'), false, 'no such note');
  assert.equal(t.links.canGoBack, false);
}

// A link to a line of a note: the note's box, the line in the middle of the view, the line flashes, the page shows it.
{
  const t = make();
  flashes.length = 0;
  assert.equal(t.links.goTo('k3x9ab'), true);
  assert.deepEqual(t.selected(), ['n1'], 'the note is selected');
  // The line (block 2: the title, 'one', then it) is at y 50+30+40 = 120, 20 high: its middle (130) is the middle of the view (300), at 100%.
  assert.deepEqual(t.pan(), { tx: 500 - 200, ty: 300 - 130, scale: 1 });
  assert.equal(flashes.length, 1);
  assert.equal(flashes[0].y, `${120 - 4}`, 'the flash is around the line, not the note');
  assert.equal(flashes[0].height, `${20 + 8}`);
  assert.ok(t.log.includes('showLine n1 2'));
  assert.equal(t.links.canGoBack, true);
  // A line that is not there (deleted).
  assert.equal(t.links.goTo('zzzzzz'), false);
}

// A link to a line that is a node now (its note was turned into a map): the node, as for a link to the node.
{
  const t = make({}, { drawn: ['root', 'a', 'card', 'f', 'n1'] });
  assert.equal(t.links.goTo('pp22qq'), true);
  assert.deepEqual(t.selected(), ['card']);
  assert.ok(!t.log.some((l) => l.startsWith('showLine')), 'no line to show in a note');
}

// A note under a folded branch: the branch opens first; one that is not drawn even then only asks the map to move.
{
  const t = make();
  assert.equal(t.links.goTo('deep'), true);
  assert.ok(t.log.includes('change deep'), 'the folded branch opens');
  const u = make({}, { drawn: ['root'] });
  assert.equal(u.links.goTo('a'), true);
  assert.ok(u.log.includes('revealSoon'));
  assert.equal(u.links.canGoBack, false, 'nothing to go back to when the map did not move');
}

// A wiki link: this file (by no name, or its path), another Forma file, and one that cannot be found.
{
  const t = make();
  t.links.open(wikiHref('#^a'));
  await Promise.resolve();
  assert.ok(t.log.includes('select a'));
  const u = make({ files: { resolve: () => ({ path: 'Other.forma' } as never), named: () => null, isForma: () => true, has: async () => true, locate: async () => null, here: () => [], titleOf: async () => null } });
  u.links.open(wikiHref('Other.forma#^zz'), true);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(u.log.includes('file Other.forma zz true'), u.log.join('|'));
  const v = make({ files: { resolve: () => null, named: () => null, isForma: () => true, has: async () => true, locate: async () => null, here: () => [], titleOf: async () => null } });
  v.links.open(wikiHref('Gone.forma#^zz'));
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(v.log.includes('notice Forma: cannot find that note'), v.log.join('|'));
  const w = make();
  w.links.open(wikiHref('Plain note'));
  await Promise.resolve();
  assert.ok(w.log.includes('vault Plain note false'), 'a link without an id is a note of the vault');
  const x = make({ files: { resolve: () => null, named: (n) => (n === 'RA' ? 'Areas/RA.forma' : null), isForma: () => true, has: async () => true, locate: async () => null, here: () => [], titleOf: async () => null } });
  x.links.open(wikiHref('RA'));
  x.links.open(wikiHref('RA#Plan'));
  x.links.open(wikiHref('New note'));
  assert.deepEqual(x.log.filter((l) => l.startsWith('vault')), ['vault Areas/RA.forma false', 'vault RA#Plan false', 'vault New note false'], 'a name with no note is the Forma file of that name');
}

// Arrival from another file: the note is shown when the file has a size; the way back is Obsidian's then.
{
  const t = make({}, { fitted: false });
  t.links.opened();
  t.links.askFor('#^a');
  assert.ok(!t.log.includes('select a'), 'not before the map has a size');
  const later = make({}, { fitted: true });
  later.links.opened();
  later.links.askFor('#^a');
  assert.ok(later.log.includes('select a'));
  assert.equal(later.links.canGoBack, false, 'the arrival keeps no way back inside the file');
  later.links.askFor('#ignored');
  later.links.askFor(undefined);
  const late = make({}, { fitted: true });
  late.links.opened();
  late.tick(5000);
  late.links.askFor('#^a');
  assert.equal(late.links.canGoBack, true, 'a link followed in a file that was open already keeps the way back');
  const bad = make({}, { fitted: true });
  bad.links.askFor(`#^${'m'.repeat(26)}`);
  assert.ok(bad.log.includes('notice Forma: cannot find that note'));
  // It may be a line of an .md that is still being read: looked for again when the map is drawn, and only then said to be lost.
  let coming = true;
  const reading = make({ wordsComing: () => coming });
  reading.links.askFor('#^line22');
  reading.links.drawn();
  assert.ok(!reading.log.some((l) => l.startsWith('notice')));
  coming = false;
  reading.links.drawn();
  assert.equal(reading.log.filter((l) => l.startsWith('notice')).length, 1);
  const lost = make({}, { fitted: true });
  lost.links.askFor('#^lost11');
  assert.ok(lost.log.includes('notice Forma: that line was deleted'), 'a line id nothing has: the line was deleted');
  // A Node that shows an .md: its title is in the map, its note in the file; a link is opened as seen from where it is.
  const from: unknown[] = [];
  const both = make({ textFile: (_id, note) => (note ? 'Notes/Plan.md' : null), openInVault: (l, _t, f) => { from.push([l, f]); } });
  both.links.open('spec.pdf', false, 'a');
  both.links.open('spec.pdf', false, 'a', true);
  assert.deepEqual(from, [['spec.pdf', null], ['spec.pdf', 'Notes/Plan.md']]);
  const gone = make({}, { fitted: false });
  gone.links.askFor('#^a');
  gone.links.closed();
  assert.ok(!gone.log.some((l) => l.startsWith('select')), 'a note asked for is not shown in the next file');
}
{
  // Where a link leads, for a Pitch, which opens nothing by itself.
  const { links, log } = make();
  assert.deepEqual(links.aim('https://example.com/x'), { web: 'https://example.com/x' });
  assert.equal(links.aim('obsidian://open?file=x'), null, 'another note is not opened');
  assert.equal(links.aim('javascript:alert(1)'), null);
  assert.equal(links.aim('spec.pdf'), null);
  assert.equal(links.aim(wikiHref('Other')), null);
  assert.deepEqual(links.aim(wikiHref('#^deep')), { here: 'deep' }, 'also one that is folded away');
  assert.deepEqual(links.aim(wikiHref('Own#^a')), { here: 'a' });
  assert.deepEqual(links.aim(wikiHref('#^k3x9ab')), { here: 'n1' }, 'a line: the note box it is in');
  assert.deepEqual(links.aim(wikiHref('#^pp22qq')), { here: 'card' }, 'a line that became a Node');
  assert.deepEqual(links.aim(wikiHref('#^nowhere')), { here: null }, 'gone');
  assert.equal(links.aim(wikiHref('Else#^nowhere')), null, 'in another file');
  assert.deepEqual(log, [], 'and nothing happened');
  // A copy of this file has the same ids: a link that names it is for it.
  const files = { ...make().links['view'].files, resolve: ({ file }: { file: string }) => (file === 'Own 2' ? { path: 'Dir/Own 2.forma' } : null) } as LinksSurface['files'];
  const twin = make({ files }).links;
  assert.deepEqual([twin.aim(wikiHref('Own 2#^a')), twin.aim(wikiHref('Own#^a')), twin.aim(wikiHref('Gone#^a'))], [null, { here: 'a' }, { here: 'a' }]);
}
{
  // An element of a pop-out window is no Element of this one (here there is none at all): its link and its Node are found.
  const el = { closest: (what: string) => ({ getAttribute: () => what }) } as unknown as EventTarget;
  assert.deepEqual([linkUnder(el), ownerUnder(el), linkUnder(null), ownerUnder({} as EventTarget)], ['a.fn-a', 'g[data-id]', null, null]);
}
})();
