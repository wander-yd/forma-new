// .forma format: new maps, opening .xmind, saving, and Convert to .forma. Run with `npm test`.

import assert from 'node:assert/strict';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { Files } from './core/files';
import { FORMA_VERSION, MAP_EXTENSIONS, convertToForma, formaInfo, formaPathFor, newForma, readMap, writeMap, xmindToForma } from './forma';
import { type RawTopic, XmindError, findTopic, newXmind, readXmind } from './xmind';
import { sampleXmind } from './xmind.sample';

/** Files kept in memory. */
class MemFiles implements Files {
  data = new Map<string, Uint8Array>();
  async exists(p: string) { return this.data.has(p); }
  async read(p: string) { return strFromU8(this.data.get(p)!); }
  async write(p: string, d: string) { this.data.set(p, strToU8(d)); }
  async mkdir() {}
  async readBytes(p: string) { if (!this.data.has(p)) throw new Error(`${p} not found`); return this.data.get(p)!; }
  async writeBytes(p: string, d: Uint8Array) { this.data.set(p, d); }
}

(async () => {
  assert.deepEqual(MAP_EXTENSIONS, ['forma', 'xmind']);

  // a new .forma map: the xmind layout plus forma.json with the format version
  const fresh = unzipSync(newForma());
  assert.deepEqual(Object.keys(fresh).sort(), ['content.json', 'forma.json', 'manifest.json', 'metadata.json']);
  assert.deepEqual(JSON.parse(strFromU8(fresh['forma.json'])), { format: 'forma', version: FORMA_VERSION });
  assert.equal(readMap(newForma()).sheets[0].rootTopic.title, 'Central Node');
  assert.equal(formaInfo(readMap(newForma()))?.version, FORMA_VERSION);

  // a plain .xmind opens as before and has no forma.json
  assert.equal(formaInfo(readMap(newXmind())), null);
  assert.equal(readMap(sampleXmind()).sheets.length, readXmind(sampleXmind()).sheets.length);

  // saving keeps forma.json; a .forma saved without one gets it; an .xmind never gets one
  const doc = readMap(newForma());
  doc.sheets[0].rootTopic.title = 'Plan';
  const saved = readMap(writeMap(doc, 'forma'));
  assert.equal(saved.sheets[0].rootTopic.title, 'Plan');
  assert.equal(formaInfo(saved)?.version, FORMA_VERSION);
  const bare = readMap(newXmind());
  assert.ok(formaInfo(readMap(writeMap(bare, 'forma'))));
  assert.equal(formaInfo(readMap(writeMap(readMap(newXmind()), 'xmind'))), null);

  // files from a newer Forma, or with a damaged forma.json, are refused with a message
  const withInfo = (info: string) => zipSync({ ...unzipSync(newForma()), 'forma.json': strToU8(info) });
  assert.throws(() => readMap(withInfo(JSON.stringify({ format: 'forma', version: FORMA_VERSION + 1 }))), /newer Forma/);
  assert.throws(() => readMap(withInfo('{oops')), XmindError);
  assert.throws(() => readMap(withInfo('{}')), /no version/);

  // convert: every entry kept, forma.json added with convertedFrom, sheets identical
  const original = sampleXmind();
  const converted = xmindToForma(original);
  const a = unzipSync(original), b = unzipSync(converted);
  for (const k of Object.keys(a)) assert.equal(strFromU8(b[k], true), strFromU8(a[k], true), `${k} unchanged`);
  assert.deepEqual(Object.keys(b).sort(), [...Object.keys(a), 'forma.json'].sort());
  assert.deepEqual(JSON.parse(strFromU8(b['forma.json'])), { format: 'forma', version: FORMA_VERSION, convertedFrom: 'xmind' });
  assert.deepEqual(readMap(converted).sheets, readXmind(original).sheets);
  assert.throws(() => xmindToForma(converted), /already/);
  assert.throws(() => xmindToForma(new Uint8Array([1, 2, 3])), XmindError);

  // convert a file: the .xmind stays byte for byte, the copy sits beside it, names never collide
  const files = new MemFiles();
  await files.writeBytes('Maps/Plan.xmind', original);
  const p1 = await convertToForma(files, 'Maps/Plan.xmind');
  assert.equal(p1, 'Maps/Plan.forma');
  assert.deepEqual(await files.readBytes('Maps/Plan.xmind'), original);
  assert.deepEqual(readMap(await files.readBytes(p1)).sheets, readXmind(original).sheets);
  assert.equal(await convertToForma(files, 'Maps/Plan.xmind'), 'Maps/Plan 1.forma');
  assert.equal(await formaPathFor(files, 'Maps/Plan.xmind'), 'Maps/Plan 2.forma');
  assert.equal(await convertToForma(files, 'Maps/Plan.xmind'), 'Maps/Plan 2.forma');
  await assert.rejects(convertToForma(files, 'Maps/Plan.forma'), /only .xmind/);
  await assert.rejects(convertToForma(files, 'Maps/Missing.xmind'), /not found/);
  assert.equal(await files.exists('Maps/Missing.forma'), false, 'a failed convert writes nothing');

  // a converted map can be edited and saved as .forma, and the .xmind copy is still the old map
  const edit = readMap(await files.readBytes(p1));
  edit.sheets[0].rootTopic.title = 'Edited';
  await files.writeBytes(p1, writeMap(edit, 'forma'));
  assert.equal(readMap(await files.readBytes(p1)).sheets[0].rootTopic.title, 'Edited');
  assert.equal(formaInfo(readMap(await files.readBytes(p1)))?.convertedFrom, 'xmind');
  assert.equal(readMap(await files.readBytes('Maps/Plan.xmind')).sheets[0].rootTopic.title, readXmind(original).sheets[0].rootTopic.title);

  // A free frame that an older Forma let into a tree is a plain Node there; one on the space stays, also beside it.
  const framed = readMap(newForma()), frame = (id: string): RawTopic => ({ id, title: id, formaFrame: { width: 200, height: 90 } });
  framed.sheets[0].rootTopic.children = { attached: [{ ...frame('in'), children: { attached: [frame('deep')] } }], detached: [frame('free'), { id: 't', title: 't', children: { attached: [frame('under')] } }, { ...frame('over'), children: { attached: [{ id: 'kid', title: 'kid' }] } }] };
  const again = readMap(writeMap(framed, 'forma')).sheets[0].rootTopic;
  assert.deepEqual(['in', 'deep', 'free', 'under', 'over'].map((id) => [findTopic(again, id)!.title, 'formaFrame' in findTopic(again, id)!]), [['in', false], ['deep', false], ['free', true], ['under', false], ['over', false]]);

  // Such a field in an .xmind file does not stop its conversion.
  const old = readXmind(original);
  (old.sheets[0].rootTopic.children!.attached as RawTopic[]).push(frame('in'));
  assert.ok(findTopic(readMap(xmindToForma(writeMap(old, 'xmind'))).sheets[0].rootTopic, 'in'));

  console.log('forma format ok');
})().catch((e) => { console.error(e); process.exit(1); });
