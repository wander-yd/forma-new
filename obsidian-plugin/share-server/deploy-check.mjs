// What share-server/deploy.mjs decides before and after Cloudflare is asked. Run by `npm run test:share-server`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SECRETS, advice, masked, missing, ownerOf } from './deploy.mjs';

test('only a whole server lock is taken, and a setup code is refused with what to do', () => {
  const mark = 'a_-'.repeat(14) + 'Z';
  assert.equal(ownerOf(` forma-lock-${mark}\n`), mark);
  assert.throws(() => ownerOf(`forma-lock-${mark.slice(1)}`), /not a whole server lock/);
  assert.throws(() => ownerOf(mark), /not a whole server lock/);
  const code = `forma-setup-${mark}`;
  assert.throws(() => ownerOf(code), (e) => /only your own devices/.test(e.message) && !e.message.includes(mark));
});

test('nothing set up is fine, half of it is not', () => {
  assert.equal(missing({}), null);
  assert.equal(missing(Object.fromEntries(SECRETS.map((s) => [s, ' ']))), null);
  assert.deepEqual(missing({ SHARE_OWNER: 'x' }), ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']);
  assert.deepEqual(missing(Object.fromEntries(SECRETS.map((s) => [s, 'x']))), []);
});

test('the log does not say where the server is', () => {
  assert.equal(masked('Deployed\n  https://forma-share.some-name.workers.dev\n'), 'Deployed\n  https://***.workers.dev\n');
});

test('the likely failures of a first try have an advice', () => {
  assert.match(advice('You need to register a workers.dev subdomain before publishing [code: 10063]'), /Open Workers & Pages/);
  assert.match(advice('Authentication error [code: 10000]'), /did not accept the key/);
  assert.equal(advice('something else'), '');
});
