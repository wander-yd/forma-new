// Sealing (src/share/seal.ts): what is sealed opens only with its key, as what it is, unchanged; the same main key makes
// the same link on every device; a link that lost a part is seen as such. Run with `npm test`.

import assert from 'node:assert/strict';
import { createHash, hkdfSync, webcrypto } from 'node:crypto';
import { fileId, fromText, headName, keysOf, linkKey, linkOf, newMainKey, newShareId, ownerKeys, ownerMark, ownerToken, pieceAt, pieceName, piecesOf, readLink, seal, toText, unseal } from './seal';
import { ID, LIST, Lanes, PIECE, SEAL, ShareError } from './wire';

const fails = (work: Promise<unknown>, why: string, say: string): Promise<void> => assert.rejects(work, (e) => e instanceof ShareError && e.why === why, say);
const text = (b: Uint8Array): string => new TextDecoder().decode(b);

void (async () => {
  // Letters for bytes: the same as Node's, for every length, and only what it wrote itself is read.
  for (let n = 0; n < 70; n++) {
    const b = webcrypto.getRandomValues(new Uint8Array(n)), s = toText(b);
    assert.equal(s, Buffer.from(b).toString('base64url'));
    assert.deepEqual(fromText(s), b);
  }
  assert.equal(fromText('A'), null, 'a letter alone is no byte');
  assert.equal(fromText('AB'), null, 'bits that are left over are none of its texts');
  assert.equal(fromText('AA=='), null);
  assert.equal(fromText('A+/A'), null);

  const main = new Uint8Array(32).fill(7), id = 'AAAAAAAAAAAAAAAAAAAAAA', key = await linkKey(main, id), keys = await keysOf(id, key);

  // The keys: written down here once more with Node's own code, so that a change that would break every link sent before fails.
  assert.deepEqual(key, new Uint8Array(hkdfSync('sha256', main, '', `forma share 1/link/${id}`, 32)), 'the key in the link');
  assert.equal(await ownerToken(main), Buffer.from(hkdfSync('sha256', main, '', 'forma share 1/owner', 32)).toString('base64url'), 'the token');
  assert.equal(await ownerMark(await ownerToken(main)), createHash('sha256').update(await ownerToken(main)).digest('base64url'), 'what the server knows of it');
  assert.notDeepEqual(await linkKey(main, 'BAAAAAAAAAAAAAAAAAAAAA'), key, 'another share has another key');
  assert.notDeepEqual(await linkKey(newMainKey(), id), key, 'another owner has other keys');
  await fails(keysOf(id, new Uint8Array(16)), 'broken', 'half a key is none');

  // Opens again, on another device of the owner too; two times the same is sealed as different bytes.
  const words = new TextEncoder().encode('SECRET words'), one = await seal(keys, 'x', words), two = await seal(keys, 'x', words);
  assert.equal(text(await unseal(await ownerKeys(main, id), 'x', one)), 'SECRET words');
  assert.equal(one.length, words.length + SEAL);
  assert.notDeepEqual(one, two, 'random bytes each time');
  assert.notDeepEqual(one.subarray(0, 12), two.subarray(0, 12));
  assert.ok(!Buffer.from(one).includes('SECRET'));
  assert.equal((await unseal(keys, 'x', await seal(keys, 'x', new Uint8Array(0)))).length, 0, 'an empty file is one too');

  // Nothing else opens it: any bit changed, a piece cut short, another name, share or key.
  for (const at of [0, 11, 12, 20, one.length - 1]) { const bad = one.slice(); bad[at] ^= 1; await fails(unseal(keys, 'x', bad), 'broken', `byte ${at} changed`); }
  await fails(unseal(keys, 'x', one.subarray(0, one.length - 1)), 'broken', 'cut short');
  await fails(unseal(keys, 'x', new Uint8Array(5)), 'broken', 'too short to be anything');
  await fails(unseal(keys, 'y', one), 'broken', 'as something else');
  await fails(unseal(await keysOf('BAAAAAAAAAAAAAAAAAAAAA', key), 'x', one), 'broken', 'of another share');
  await fails(unseal(await keysOf(id, newMainKey()), 'x', one), 'broken', 'with another key');
  await fails(unseal(await ownerKeys(main, LIST), 'x', one), 'broken', 'with the key of the list');
  const piece = await seal(keys, pieceName('f', 0, 2), words);
  await fails(unseal(keys, pieceName('f', 1, 2), piece), 'broken', 'the first piece as the second');
  await fails(unseal(keys, pieceName('f', 0, 1), piece), 'broken', 'the first of two as the only one');
  await fails(unseal(keys, headName(3), await seal(keys, headName(2), words)), 'broken', 'an old head as the new one');

  // Files: the same bytes have the same id in one share, and another in the next.
  assert.equal(await fileId(keys, words), await fileId(keys, words.slice()));
  assert.match(await fileId(keys, words), ID);
  assert.notEqual(await fileId(keys, words), await fileId(await keysOf(id, newMainKey()), words), 'the server cannot tell that two shares have the same picture');
  assert.deepEqual([0, 1, PIECE, PIECE + 1, 3 * PIECE].map(piecesOf), [1, 1, 1, 2, 3]);
  const big = new Uint8Array(PIECE + 3).fill(1);
  assert.deepEqual([pieceAt(big, 0).length, pieceAt(big, 1).length], [PIECE, 3]);

  // Links.
  const link = linkOf('https://forma.example.workers.dev/', id, key);
  assert.equal(link, `https://forma.example.workers.dev/s/${id}#${toText(key)}`);
  assert.deepEqual(readLink(` ${link}\n`), { address: 'https://forma.example.workers.dev', id, key });
  assert.deepEqual(readLink(link.replace('#', '?fbclid=a/b#'))?.id, id, 'an app may add something of its own');
  for (const cut of [link.split('#')[0], link.slice(0, -1), link.slice(0, -10), `${link}x`, link.replace(id, 'short'), 'nonsense', '']) assert.equal(readLink(cut), null, `not whole: ${cut}`);
  // A link that opens as a Pitch: the same key, and the tick after #, where the server does not see it.
  const pitched = linkOf('https://forma.example.workers.dev', id, key, true);
  assert.equal(pitched, `${link}&pitch`);
  assert.deepEqual(readLink(pitched), { address: 'https://forma.example.workers.dev', id, key, pitch: true });
  assert.equal(new URL(pitched).hash, `#${toText(key)}&pitch`);
  for (const cut of [pitched.slice(0, -1), pitched.slice(0, -5), `${link}&other`, `${pitched}&pitch`, `${link.split('#')[0]}#&pitch`]) assert.equal(readLink(cut), null, `not whole: ${cut}`);
  for (let i = 0; i < 50; i++) assert.match(newShareId(), ID);

  // Lanes: never more than so many at once, all done at the end, and the first error comes out.
  let now = 0, most = 0, done = 0;
  const lanes = new Lanes(3);
  for (let i = 0; i < 20; i++) await lanes.run(async () => { most = Math.max(most, ++now); await new Promise((go) => { setTimeout(go, i % 4); }); now--; done++; });
  await lanes.done();
  assert.deepEqual([most, done, now], [3, 20, 0]);
  const bad = new Lanes(2);
  await bad.run(async () => { throw new Error('first'); });
  await assert.rejects(async () => { for (let i = 0; i < 5; i++) await bad.run(async () => {}); await bad.done(); }, /first/);

  console.log('share: sealing ok');
})().catch((e: unknown) => { console.error(e); process.exit(1); });
