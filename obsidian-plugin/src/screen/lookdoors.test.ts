// A look-only screen's doors (src/screen/lookdoors.ts): a Pitch goes through those whose files were sent along, on a copy
// that nothing is written from, and no other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeMap } from '../forma';
import { looksOnly, NOT_SHARED } from '../viewonly';
import type { RawSheet, RawTopic, XmindDoc } from '../xmind';
import { lookOnlyDoors, lookThrough } from './lookdoors';

const docOf = (rootTopic: RawTopic): XmindDoc => ({ sheets: [{ id: 's', title: '', rootTopic } as RawSheet], entries: {} });
const door = (id: string, file: string): RawTopic => ({ id, title: id, formaDoor: { file, id: 'x' } });

void test('through a door whose file was sent, and no other', async () => {
  const bytes = writeMap(docOf({ id: 'm', title: 'Money', children: { attached: [door('back', 'Trip.forma'), door('secret', 'Not shared')] } }), 'forma');
  const sent = {
    files: { readBytes: async (path: string) => { if (path !== 'Money.forma') throw new Error(`${path} was read`); return bytes; } },
    vault: { get: (path: string) => (path === 'Money.forma' || path === 'Trip.forma' ? { path, name: path, basename: path, extension: 'forma', mtime: 0, size: 1 } : null) },
    kept: { get: () => null, set: () => {} },
    tabDoors: { doors: { get: () => undefined }, sprintDoors: { get: () => undefined } } as unknown as Parameters<typeof lookThrough>[0]['tabDoors'],
  };
  assert.equal(await lookThrough(sent, { file: 'Not shared', id: 'x' }), null);
  assert.equal(await lookThrough(sent, { file: 'Trip.forma', id: 'x' }), null, 'a file that cannot be read is no error');
  const behind = (await lookThrough(sent, { file: 'Money.forma', id: 'x' }))!;
  assert.deepEqual([behind.file.path, behind.file.extension, behind.tab.doc().sheets[0].rootTopic.title], ['Money.forma', 'forma', 'Money']);
  behind.tab.doc().sheets[0].rootTopic.title = 'Changed';
  assert.equal(behind.tab.doc().sheets[0].rootTopic.title, 'Money', 'each time a copy of its own');
  const looks = behind.tab.doorLooks();
  assert.deepEqual([looks.get('back')?.tip === NOT_SHARED, looks.get('secret')?.tip], [false, NOT_SHARED]);
  assert.deepEqual(looks, lookOnlyDoors(behind.tab.doc(), (p) => p === 'Money.forma' || p === 'Trip.forma'));
});

void test('a look-only space may be pitched', () => {
  assert.ok(looksOnly({ do: 'pitch' }) && looksOnly({ do: 'pitch', id: 'a' }));
});
