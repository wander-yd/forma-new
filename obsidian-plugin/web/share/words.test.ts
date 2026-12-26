// The friend's page (docs/design/share-link.md §9.4): what it says when a link does not show a space, and the date in its head.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkOf } from '../../src/share/seal';
import type { Why } from '../../src/share/wire';
import { mapName } from '../../src/share/shown';
import { dayOf, linkIn, messageOf } from './words';

const id = 'AAAAAAAAAAAAAAAAAAAAAA', key = new Uint8Array(32).fill(7), link = linkOf('https://forma.me.workers.dev', id, key);

void test('a whole link is read; one that lost a part says so', () => {
  assert.deepEqual(linkIn(link), { address: 'https://forma.me.workers.dev', id, key });
  assert.deepEqual(linkIn(`${link}&pitch`), { address: 'https://forma.me.workers.dev', id, key, pitch: true });
  assert.equal(linkIn(link.slice(0, link.indexOf('#'))), 'cut'); // (some apps drop what is after #)
  assert.equal(linkIn(link.slice(0, -3)), 'cut');
  assert.equal(linkIn(`${link})`), 'cut');
  assert.equal(linkIn('https://forma.me.workers.dev/'), 'nothing');
  assert.equal(linkIn('https://forma.me.workers.dev/s/'), 'nothing');
});

void test('every way it can fail has words of its own or the general ones', () => {
  const all: (Why | 'cut' | 'nothing')[] = ['offline', 'server', 'quota', 'full', 'too-big', 'denied', 'not-set-up', 'old-page', 'old-forma', 'changed', 'newer', 'gone', 'empty', 'broken', 'cut', 'nothing'];
  for (const why of all) { const m = messageOf(why); assert.ok(m.head !== '' && m.words !== '', why); }
  // (the owner's mockup, share-link/phone.png)
  assert.deepEqual(messageOf('gone'), { head: 'This link has stopped', words: 'Ask the person who sent it for a new one.', button: null });
  assert.deepEqual([messageOf('offline').button, messageOf('server').button, messageOf('old-forma').button], ['Try again', 'Try again', 'Reload']);
  assert.deepEqual([messageOf('broken').button, messageOf('cut').button, messageOf('nothing').button], [null, null, null]);
});

void test('the date a version was sent, as the head shows it', () => {
  assert.equal(dayOf('2026-12-24T12:00:00.000Z'), '24 Dec 2026');
  assert.equal(dayOf('not a date'), '');
});

void test('the name the map goes by on the page: the title, without what a path cannot hold', () => {
  assert.equal(mapName('Japan trip'), 'Japan trip.forma');
  assert.equal(mapName('a/b\\c:#^[d]|e'), 'a b c d e.forma');
  assert.equal(mapName('  '), 'Shared.forma');
  assert.equal(mapName('..'), 'Shared.forma');
});
