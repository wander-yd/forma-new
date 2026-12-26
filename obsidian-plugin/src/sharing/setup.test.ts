// The setup of sharing on a device: the code, the lock, the address. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkOf, newMainKey, ownerMark, ownerToken } from '../share/seal';
import { SetupStore, readAddress, readSetupCode, serverLock, setupCode } from './setup';

const memory = () => { const m = new Map<string, string>(); return { m, get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => { m.set(k, v); } }; };

void test('a setup code is read back, whatever white space a paste brings', () => {
  const main = newMainKey(), code = setupCode(main);
  assert.deepEqual(readSetupCode(code), main);
  assert.deepEqual(readSetupCode(` ${code.slice(0, 20)}\n${code.slice(20)} `), main);
});

void test('what is no setup code is not taken for one', async () => {
  const main = newMainKey(), code = setupCode(main), mark = await ownerMark(await ownerToken(main));
  for (const no of ['', code.slice(0, -1), `${code}A`, mark, serverLock(mark), linkOf('https://a.b.workers.dev', 'AAAAAAAAAAAAAAAAAAAAAA', main), code.replace('forma-setup-', '')]) assert.equal(readSetupCode(no), null, no);
});

void test('the address is the server alone, and https', () => {
  assert.equal(readAddress(' https://forma-share.andrew.workers.dev/ '), 'https://forma-share.andrew.workers.dev');
  assert.equal(readAddress('forma-share.andrew.workers.dev'), 'https://forma-share.andrew.workers.dev');
  assert.equal(readAddress('https://forma-share.andrew.workers.dev/s/AAAA#key'), 'https://forma-share.andrew.workers.dev');
  assert.equal(readAddress('http://localhost:8787'), 'http://localhost:8787');
  for (const no of ['', 'http://forma-share.andrew.workers.dev', 'forma share', 'forma-share', 'ftp://a.b', 'https://me:pw@a.b.dev', 'javascript://a.b', setupCode(newMainKey())]) assert.equal(readAddress(no), null, no);
});

void test('the device keeps both, and is ready only with both', () => {
  const kept = memory(), s = new SetupStore(kept), main = newMainKey();
  assert.equal(s.ready, null);
  s.setMain(main);
  assert.equal(s.ready, null);
  s.setAddress('https://a.b.dev');
  assert.deepEqual(new SetupStore(kept).ready, { address: 'https://a.b.dev', main });
  s.setMain(null);
  assert.deepEqual([s.ready, s.address], [null, 'https://a.b.dev']);
  kept.set('forma-share-setup', '{"main":"short","address":5}');
  assert.deepEqual([s.main, s.address, s.ready], [null, '', null], 'what is damaged is not there');
});
