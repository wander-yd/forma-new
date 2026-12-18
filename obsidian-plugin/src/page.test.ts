// A Forma space as a page (src/page.ts, docs/design/page-space.md PG1). Run with `npm test`.

import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { formaInfo, newForma, newFormaPage, readMap, writeMap } from './forma';
import { createdLabel, isPage, pageHint, pageOf } from './page';
import { type RawTopic, readXmind, writeXmind } from './xmind';
import { takesTags } from './viewmenu';
import { sampleXmind } from './xmind.sample';

// A new Forma space is a page: the root is the page, its title empty, made now.
{
  const now = new Date('2026-12-18T21:15:00Z');
  const doc = readMap(newFormaPage(now));
  const root = doc.sheets[0].rootTopic;
  assert.equal(isPage(root), true, 'a new space is a page');
  assert.deepEqual(pageOf(root), { created: '2026-12-18T21:15:00.000Z' }, 'with the time it was made');
  assert.equal(root.title, '', 'the title starts empty (the file name shows in grey)');
  assert.equal(formaInfo(doc)?.format, 'forma', 'still a .forma file');
  assert.ok(root.id.length > 0 && doc.sheets[0].id !== root.id, 'a root id, as XMind wants');
  console.log('ok - a new space is a page');
}

// "New mind map" and every old file: no page mark.
{
  assert.equal(isPage(readMap(newForma()).sheets[0].rootTopic), false, 'New mind map keeps the central Node');
  assert.equal(readMap(newForma()).sheets[0].rootTopic.title, 'Central Node');
  assert.equal(isPage(readXmind(sampleXmind()).sheets[0].rootTopic), false, 'an .xmind is a mind map');
  assert.equal(isPage({ id: 'r', formaPage: 'yes' }), false, 'a mark that is not an object is no page');
  assert.equal(isPage({ id: 'r', formaPage: [1] }), false);
  assert.deepEqual(pageOf({ id: 'r', formaPage: {} }), { created: '' }, 'a page whose time cannot be read is still a page');
  assert.equal(isPage(null), false);
  console.log('ok - mind maps are not pages');
}

// Old files open byte for byte: reading and saving again (what opening does, with no edit) writes the same content,
// and no page mark is added anywhere.
{
  const old = sampleXmind();
  const doc = readXmind(old);
  const again = unzipSync(writeXmind(doc));
  assert.equal(strFromU8(again['content.json']), strFromU8(unzipSync(old)['content.json']), 'an .xmind is saved back unchanged');
  const forma = writeMap(readMap(newForma()), 'forma');
  const back = writeMap(readMap(forma), 'forma');
  assert.equal(strFromU8(unzipSync(back)['content.json']), strFromU8(unzipSync(forma)['content.json']), 'an old .forma is saved back unchanged');
  assert.ok(!strFromU8(unzipSync(back)['content.json']).includes('formaPage'), 'no page mark is added to a mind map');
  // A page survives the same round trip with its mark.
  const page = writeMap(readMap(newFormaPage(new Date('2026-01-02T03:04:05Z'))), 'forma');
  assert.deepEqual(pageOf(readMap(page).sheets[0].rootTopic), { created: '2026-01-02T03:04:05.000Z' });
  console.log('ok - old files are saved back unchanged');
}

// The date under the title.
{
  const label = createdLabel('2026-12-18T21:15:00.000Z', 'en-GB', 'UTC');
  assert.ok(label.includes('18 December 2026'), label);
  assert.ok(label.includes('21:15'), label);
  assert.ok(label.startsWith('Friday'), label);
  assert.equal(createdLabel(''), '', 'no time: no line');
  assert.equal(createdLabel('not a time'), '');
  console.log('ok - the date under the title');
}

// The grey words in an empty title: the file name.
{
  assert.equal(pageHint('Plans/Untitled 3.forma'), 'Untitled 3');
  assert.equal(pageHint('Design 2.0.forma'), 'Design 2.0');
  assert.equal(pageHint(null), 'Untitled');
  console.log('ok - the hint is the file name');
}

// The page title takes no tags: they would have no place to be drawn (only Nodes on the page and a mind map's central Node take them).
{
  const page = readMap(newFormaPage()).sheets[0].rootTopic;
  assert.equal(takesTags(page, page), false, 'the page title takes no tags');
  const node: RawTopic = { id: 'n', title: 'N' };
  page.children = { detached: [node] };
  assert.equal(takesTags(page, node), true, 'a Node on the page does');
  const map = readMap(newForma()).sheets[0].rootTopic;
  assert.equal(takesTags(map, map), true, 'a mind map\'s central Node still does');
}
