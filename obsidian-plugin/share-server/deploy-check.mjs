// What share-server/deploy.mjs decides before and after Cloudflare is asked. Run by `npm run test:share-server`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SECRETS, advice, errorsIn, masked, missing, ownerOf } from './deploy.mjs';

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
  const refused = `✘ [ERROR] A request to the Cloudflare API (/accounts/***/workers/scripts/forma-share) failed.
  Authentication error [code: 10000]
ℹ️  You are logged in with an Account API Token, associated with the account "Some.One@mail.example's Account".
│ Account Name                  │ Account ID │
│ Some.One@mail.example's Account │ ***        │`;
  const said = errorsIn(refused);
  assert.ok(said.includes('[code: 10000]') && said.includes('failed'));
  assert.ok(!/Some|mail|Account Name/.test(said) && !/Some|mail\.example/.test(masked(refused)), said);
  for (const line of ["X [ERROR] More than one account available: `Jane Doe's Account`: `123`", "X [ERROR] No access to Jane Doe's Account", 'X [ERROR] Not allowed on account "Jane Doe".', "X [ERROR] Not allowed on account 'Jane Doe'"]) {
    assert.ok(!/Jane|Doe/.test(errorsIn(line)) && errorsIn(line).includes('ERROR'), errorsIn(line));
  }
  assert.equal(errorsIn('TypeError: fetch failed\n'), 'TypeError: fetch failed');
  assert.ok(errorsIn('X [ERROR] Processing wrangler.jsonc configuration:\n\n    - Expected "name" to be a string\n\nLogs were written').includes('Expected "name"'));
  assert.ok(!errorsIn('X [ERROR] a\nAccount: b').includes('b'));
});

test('the likely failures of a first try have an advice', () => {
  assert.match(advice('You need to register a workers.dev subdomain before publishing [code: 10063]'), /Open Workers & Pages/);
  assert.match(advice('Authentication error [code: 10000]'), /did not accept the key/);
  assert.equal(advice('something else'), '');
});
