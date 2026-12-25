// What the friend's page makes of a shared space (docs/design/share-link.md §9.4): the map as a file that the look-only
// screen reads, its pictures, and nothing that can be written.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMap } from '../../src/forma';
import type { CleanCopy } from '../../src/share/copy';
import type { SharedSpace } from '../../src/share/receive';
import { platformOf } from '../../src/share/shown';
import { openSpace } from './space';

const copy: CleanCopy = {
  rules: 1,
  title: 'Trip',
  sheet: { id: 's', title: '', rootTopic: { id: 'r', title: 'Trip', children: { attached: [{ id: 'a', title: '![[1.jpg|40x20]]' }] } } },
  files: [{ name: 'clip.mp4', size: 5000 }, { name: 'plan.pdf', size: 70 }],
};
const shared = (asked: string[]): SharedSpace => ({
  version: 3, sent: '2026-12-24T12:00:00.000Z', copy,
  names: ['1.jpg', '2.png', 'clip.mp4'], // (a video may be on the server: it is not fetched before S6)
  file: async (name) => { asked.push(name); return name === '2.png' ? null : new Uint8Array([name.length]); },
});

void test('the pictures are fetched, the other files are not', async () => {
  const asked: string[] = [], steps: string[] = [];
  const opened = await openSpace(shared(asked), (done, of) => steps.push(`${done}/${of}`));
  assert.deepEqual(asked.sort(), ['1.jpg', '2.png']);
  assert.deepEqual(steps, ['0/2', '1/2', '2/2']);
  assert.deepEqual([opened.path, opened.title, opened.version], ['Trip.forma', 'Trip', 3]);
});

void test('the screen reads the map and finds the pictures and the file cards; nothing is written', async () => {
  const opened = await openSpace(shared([]));
  const made: string[] = [], dropped: string[] = [];
  const p = platformOf(opened, (bytes, type) => { made.push(`${bytes[0]} ${type}`); return `blob:${made.length}`; }, (url) => dropped.push(url));

  const doc = readMap(await p.files.readBytes(opened.path));
  assert.equal(doc.sheets[0].rootTopic.children?.attached?.[0].title, '![[1.jpg|40x20]]');
  assert.deepEqual(made, []); // (an address is made when a picture is first drawn)
  assert.equal(p.links.resolve('1.jpg', opened.path), '1.jpg');
  assert.deepEqual([p.vault.url('1.jpg'), p.vault.url('1.jpg')], ['blob:1', 'blob:1']);
  assert.deepEqual(made, ['5 image/jpeg']);
  assert.deepEqual([p.vault.get('clip.mp4')?.size, p.vault.url('clip.mp4'), p.vault.get('plan.pdf')?.size], [5000, null, 70]);
  assert.equal(p.vault.get('2.png'), null); // (it was not sent)
  assert.equal(p.vault.get('__proto__'), null);
  await assert.rejects(p.files.readBytes('clip.mp4'));
  await assert.rejects(p.files.writeBytes(opened.path, new Uint8Array(1)));
  p.close();
  assert.deepEqual(dropped, ['blob:1']);
});
