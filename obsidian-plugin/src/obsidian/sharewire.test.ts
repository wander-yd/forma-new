import test from 'node:test';
import assert from 'node:assert/strict';
import { type Request, shareWire } from './sharewire';

void test('the wire asks one address, shows the token in the head and sends only its own bytes', async () => {
  const asked: Parameters<Request>[0][] = [];
  const wire = shareWire('https://share.example', async (p) => { asked.push(p); return { status: 404, arrayBuffer: new Uint8Array([7]).buffer }; }, () => new Promise(() => {}));
  const whole = new Uint8Array([1, 2, 3, 4]);
  assert.deepEqual(await wire('PUT', 'api/list/head', whole.subarray(1, 3), 'tok'), { status: 404, bytes: new Uint8Array([7]) });
  assert.equal(asked[0].url, 'https://share.example/api/list/head');
  assert.deepEqual(new Uint8Array(asked[0].body!), new Uint8Array([2, 3]));
  assert.deepEqual(asked[0].headers, { Authorization: 'Bearer tok' });
  assert.equal(asked[0].throw, false);
  await wire('GET', 'api/about');
  assert.ok(!('headers' in asked[1]) && !('body' in asked[1]));
});

void test('a server that never answers is no answer', async () => {
  await assert.rejects(shareWire('https://share.example', () => new Promise(() => {}), async () => {})('GET', 'api/about'), /no answer/);
});
