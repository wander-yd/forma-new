// Sending, reading and stopping a share (src/share/send.ts, receive.ts) against the share server's own code (server.ts)
// with SQLite in memory. First what each does, then two devices at once on a network that loses questions and answers.
// Run with `npm test`; the same server in the program that really runs Workers: test.mjs.

import assert from 'node:assert/strict';
import type { CleanCopy } from '../src/share/copy';
import { lookAgain, readShared } from '../src/share/receive';
import { fileId, linkKey, newMainKey, newShareId, ownerKeys, ownerMark, ownerToken } from '../src/share/seal';
import { type Outgoing, Sharing, isOlder } from '../src/share/send';
import { type Answer, type Held, LIST, PIECE, SEAL, ShareError, type Wire, headPath, heldPath, jsonBytes, jsonOf, piecePath, placeOf } from '../src/share/wire';
import { FakeServer } from './fakestate';

const fails = (work: Promise<unknown>, why: string, say: string): Promise<void> => assert.rejects(work, (e) => { if (!(e instanceof ShareError) || e.why !== why) console.error(say, e); return e instanceof ShareError && e.why === why; }, say);
const copyOf = (word: string): CleanCopy => ({ rules: 1, title: `SECRET ${word}`, sheet: { id: 's', title: '', rootTopic: { id: 'r', title: `SECRET ${word}` } }, files: [] });
const picture = (seed: number, size = 50): Uint8Array => { const b = new Uint8Array(size).map((_, i) => (i * 7 + seed * 31) & 255); b.set(new TextEncoder().encode('SECRET')); return b; };
const out = (word: string, files: Record<string, Uint8Array | null> = {}): Outgoing => ({ copy: copyOf(word), files: Object.entries(files).map(([name, b]) => ({ name, read: async () => b })) });
const ABOUT = { file: 'SECRET/Trip.forma', space: 'root-id', title: 'SECRET trip' };

const main = newMainKey();
const server = async (): Promise<FakeServer> => new FakeServer(await ownerMark(await ownerToken(main)));
const wireTo = (s: FakeServer): Wire => (method, path, body, token) => s.ask(method, path, body, token);
const device = (wire: Wire, key = main, version = '1.0.0'): Sharing => new Sharing({ wire, main: key, version, wait: async () => {} });
const friend = async (s: FakeServer, id: string): Promise<Awaited<ReturnType<typeof readShared>>> => readShared(wireTo(s), id, await linkKey(main, id));
const heldBy = async (s: FakeServer, id: string): Promise<Held> => jsonOf((await s.ask('GET', heldPath(id), undefined, await ownerToken(main))).bytes) as Held;

async function basics(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), phone = device(wireTo(s));
  const a = picture(1), b = picture(2), big = picture(3, PIECE * 2 + 5);
  const steps: number[][] = [];
  const first = await pc.send(null, ABOUT, out('one', { '1.png': a, '2.png': b, 'clip.mp4': big, 'bad.png': null }), (done, of) => steps.push([done, of]));
  const { id } = first.share;
  assert.deepEqual(first.left, ['bad.png'], 'a picture that may not go is told');
  assert.ok(steps.every(([done, of], i) => done <= of && (i === 0 || done >= steps[i - 1][0])) && steps[steps.length - 1][0] === steps[steps.length - 1][1], 'the progress goes up to all of it');

  // A friend sees all of it.
  const seen = await friend(s, id);
  assert.deepEqual([seen.version, seen.copy, seen.sent], [1, copyOf('one'), first.share.sent]);
  for (const [name, bytes] of [['1.png', a], ['2.png', b], ['clip.mp4', big]] as const) assert.deepEqual(await seen.file(name), bytes, name);
  assert.deepEqual([await seen.file('bad.png'), await seen.file('constructor')], [null, null], 'a file that did not go is none');
  assert.equal(await lookAgain(wireTo(s), id, 1), 'same');

  // The other device knows of it, and makes the same link.
  assert.deepEqual(await phone.list(), [first.share]);
  assert.equal(first.share.print, await phone.printOf(id, copyOf('one')), 'the same copy is known to be the same');
  assert.notEqual(first.share.print, await phone.printOf(id, copyOf('two')));

  // Sent again from there: only what changed goes up, and what is no longer in it is gone.
  s.seen.length = 0;
  const second = await phone.send(id, { ...ABOUT, file: 'SECRET/Moved.forma' }, out('two', { '1.png': a, 'clip.mp4': big }));
  assert.equal(s.seen.filter((r) => r.method === 'PUT' && r.url.includes('/f/')).length, 1, 'the words only: the pictures are there');
  assert.equal(await lookAgain(wireTo(s), id, 1), 'newer');
  const now = await friend(s, id);
  assert.deepEqual([now.version, now.copy.title, await now.file('1.png'), await now.file('2.png')], [2, 'SECRET two', a, null]);
  await fails(seen.file('2.png'), 'newer', 'who still looks at the first version is told that there is a newer one');
  assert.deepEqual((await pc.list()).map((x) => [x.file, x.version]), [['SECRET/Moved.forma', 2]]);
  assert.equal(second.share.size, s.rows(id, 'pieces').reduce((n, r) => n + (r.sealed as Uint8Array).length, 0), 'the size is what is there');
  assert.equal(s.at(id).alarm, null, 'nothing is left over to tidy up');

  // A new version comes between two questions of a friend's page: it reads that one, whole.
  let once = true;
  const slow: Wire = async (m, p) => { if (once && p.includes('/f/')) { once = false; await pc.send(id, { ...ABOUT, file: 'SECRET/Moved.forma' }, out('two again', { '1.png': a })); } return s.ask(m, p); };
  const between = await readShared(slow, id, await linkKey(main, id));
  assert.deepEqual([once, between.version, between.copy.title], [false, 3, 'SECRET two again']);

  // Two spaces do not mix; the same picture is another file in each.
  const other = (await pc.send(null, { ...ABOUT, space: 'other' }, out('other', { '1.png': a }))).share;
  assert.equal((await friend(s, id)).copy.title, 'SECRET two again');
  assert.ok(!s.rows(other.id, 'files').some((f) => s.rows(id, 'files').some((g) => g.id === f.id)));

  // Stopped: nothing is left of it, nobody can open it, and it does not come back.
  await pc.stop(id);
  await fails(friend(s, id), 'gone', 'the link is dead');
  await fails(now.file('1.png'), 'gone', 'also for a page that is still open');
  assert.equal(await lookAgain(wireTo(s), id, 3), 'gone');
  assert.deepEqual([s.rows(id, 'pieces'), s.rows(id, 'files'), s.rows(id, 'head')], [[], [], []]);
  assert.deepEqual((await phone.list()).map((x) => x.id), [other.id]);
  await fails(phone.send(id, ABOUT, out('three')), 'gone', 'a stopped share is not sent again');
  await pc.stop(id);
  await s.at(id).space.alarm();
  assert.deepEqual([s.at(id).alarm, s.at(id).db.prepare('SELECT name FROM sqlite_master').all().map((r) => r.name)], [null, ['stopped']], 'all that stays is that it was stopped');
  assert.equal((await friend(s, other.id)).copy.title, 'SECRET other', 'the other one is as it was');
}

async function nothingLeaks(): Promise<void> {
  const s = await server(), pc = device(wireTo(s));
  const { share } = await pc.send(null, ABOUT, out('one', { 'SECRET.png': picture(1), 'SECRET.mp4': picture(2, PIECE + 1) }));
  await pc.send(share.id, ABOUT, out('two', { 'SECRET.png': picture(1) }));
  const key = await linkKey(main, share.id), token = await ownerToken(main);
  const forbidden = ['SECRET', 'root-id', 'Trip.forma', Buffer.from(main).toString('base64url'), Buffer.from(key).toString('base64url')].flatMap((w) => [w, Buffer.from(w).toString('base64url').slice(0, -2)]);
  assert.ok(forbidden.every((w) => w.length >= 6), 'short words turn up in 4 MB of sealed bytes by chance');
  const check = (bytes: Uint8Array, where: string): void => { const text = Buffer.from(bytes).toString('latin1'); for (const w of forbidden) assert.ok(!text.includes(w), `${where} holds ${w}`); };
  for (const r of s.seen) { check(r.body, `${r.method} ${r.url}`); check(new TextEncoder().encode(r.url), 'an address'); }
  for (const id of s.spaces.keys()) for (const table of ['head', 'files', 'pieces']) for (const row of s.rows(id, table)) for (const v of Object.values(row)) check(v instanceof Uint8Array ? v : new TextEncoder().encode(String(v)), table);
  assert.ok(![...key].every((b, i) => main[i] === b));
  assert.ok(s.seen.filter((r) => r.url === 'api/about').every((r) => r.token === null), 'the token only goes to what is a share server');
  // (The server is told the mark of the token, never the token as something it keeps.)
  assert.ok(s.env.OWNER !== token);
}

async function onlyTheOwner(): Promise<void> {
  const s = await server(), { share } = await device(wireTo(s)).send(null, ABOUT, out('one', { '1.png': picture(1) }));
  const file = (await fileId(await ownerKeys(main, share.id), picture(1))), stranger = await ownerToken(newMainKey()), token = await ownerToken(main);
  const before = s.rows(share.id, 'pieces').length;
  for (const t of [undefined, stranger, '', `${token}x`, token.slice(1)]) {
    for (const [method, path] of [['PUT', headPath(share.id)], ['PUT', piecePath(share.id, file, 0)], ['DELETE', placeOf(share.id)], ['GET', heldPath(share.id)], ['GET', headPath(LIST)], ['PUT', headPath(LIST)], ['POST', headPath(share.id)]]) {
      assert.equal((await s.ask(method, path, method === 'GET' || method === 'DELETE' ? undefined : new Uint8Array(40), t)).status, 401, `${method} ${path}`);
    }
  }
  assert.equal(s.rows(share.id, 'pieces').length, before);
  s.seen.length = 0;
  for (const work of [(d: Sharing): Promise<unknown> => d.list(), (d: Sharing): Promise<unknown> => d.stop(share.id), (d: Sharing): Promise<unknown> => d.send(null, ABOUT, out('x'))]) await fails(work(device(wireTo(s), newMainKey())), 'denied', 'somebody else\'s server');
  assert.ok(s.seen.every((r) => r.token === null), 'which never gets the token: it could use it at the real one');
  await fails(readShared(wireTo(s), share.id, await linkKey(newMainKey(), share.id)), 'broken', 'the id without its key');

  // A server that was not told whose it is takes nothing from anyone.
  const fresh = new FakeServer(undefined);
  await fails(device(wireTo(fresh)).send(null, ABOUT, out('one')), 'not-set-up', 'no owner yet');
  assert.equal(fresh.spaces.size, 0);

  // What cannot be a share is turned away before a database is asked, and asking for one that is not there makes none.
  const quiet = await server(), t = await ownerToken(main);
  for (const path of ['', 'api', 'api/s', 'api/s/short/head', `api/s/${newShareId()}x/head`, 'api/list', 'api/list/held', `api/s/${newShareId()}/x`, `api/s/${newShareId()}/f/a/b`, `api/s/${newShareId()}/head/..`]) assert.equal((await quiet.ask('GET', path, undefined, t)).status, 404, path);
  assert.equal((await quiet.ask('DELETE', placeOf(LIST), undefined, t)).status, 404, 'the list is not deleted by mistake');
  assert.equal(quiet.spaces.size, 0);
  const none = newShareId();
  for (const path of [headPath(none), piecePath(none, file, 0)]) assert.equal((await quiet.ask('GET', path)).status, 404);
  assert.deepEqual(jsonOf((await quiet.ask('GET', heldPath(none), undefined, t)).bytes), { version: 0, pieces: {}, bytes: 0 });
  assert.equal((await quiet.ask('PUT', headPath(none), jsonBytes({ base: 0, head: 'A'.repeat(80), files: { [file]: 1 } }), t)).status, 409);
  assert.deepEqual(quiet.at(none).db.prepare('SELECT * FROM sqlite_master').all(), [], 'and no question made a database');
  for (const bad of [{}, null, { base: 0, head: 'A'.repeat(80) }, { base: -1, head: 'A'.repeat(80), files: {} }, { base: 0, head: '', files: {} }, { base: 0, head: 'A'.repeat(80), files: { x: 1 } }, { base: 0, head: 'A'.repeat(80), files: { [file]: 0 } }]) assert.equal((await quiet.ask('PUT', headPath(none), jsonBytes(bad), t)).status, 400, JSON.stringify(bad));
  assert.equal((await quiet.ask('PUT', piecePath(none, file, 0), new Uint8Array(PIECE + SEAL + 1), t)).status, 413);

  // No answer may stay in a cache, be found by a search engine or be read by another site.
  for (const path of [headPath(share.id), piecePath(share.id, file, 0), headPath(none), 'api/about']) {
    const { headers } = await s.ask('GET', path);
    assert.deepEqual([headers.get('cache-control'), headers.get('x-robots-tag'), headers.get('access-control-allow-origin')], ['no-store', 'noindex, nofollow', null], path);
  }
}

/** A server that gives other bytes than it was given is found out. */
async function badServer(): Promise<void> {
  const s = await server(), { share } = await device(wireTo(s)).send(null, ABOUT, out('one', { 'a.png': picture(1), 'b.png': picture(2), 'c.mp4': picture(3, PIECE + 9) }));
  const keys = await ownerKeys(main, share.id), id = async (n: number, size?: number): Promise<string> => fileId(keys, picture(n, size));
  const [a, b, c] = [await id(1), await id(2), await id(3, PIECE + 9)];
  const lying = async (from: string, to: string, name: string): Promise<void> => {
    const seen = await readShared((m, path) => s.ask(m, path === from ? to : path), share.id, await linkKey(main, share.id));
    await fails(seen.file(name), 'broken', `${from} answered with ${to}`);
  };
  await lying(piecePath(share.id, a, 0), piecePath(share.id, b, 0), 'a.png');
  await lying(piecePath(share.id, c, 1), piecePath(share.id, c, 0), 'c.mp4');
}

async function limitsAndTrouble(): Promise<void> {
  const s = await server(), pc = device(wireTo(s));
  const { share } = await pc.send(null, ABOUT, out('one', { '1.png': picture(1) }));
  // Too large: said before it goes, and friends still see what they saw.
  const huge = new Uint8Array(100e6 + 1);
  s.seen.length = 0;
  await fails(pc.send(share.id, ABOUT, out('two', { 'huge.mp4': huge })), 'too-big', 'a file over the limit');
  assert.ok(s.seen.every((r) => r.body.length < 1e6));
  assert.equal((await friend(s, share.id)).copy.title, 'SECRET one');
  const full: Wire = async (m, p, body, t): Promise<Answer> => (m === 'PUT' && p.includes('/f/') ? { status: 507, bytes: new Uint8Array(0) } : s.ask(m, p, body, t));
  await fails(device(full).send(share.id, ABOUT, out('three')), 'full', 'no room on the server');
  await fails(device(async (m, p, b, t) => (m === 'PUT' && p.includes('/f/') ? { status: 429, bytes: new Uint8Array(0) } : s.ask(m, p, b, t))).send(share.id, ABOUT, out('three')), 'quota', 'the requests of today are used up');
  await fails(device(async () => ({ status: 429, bytes: new TextEncoder().encode('<html>1027') })).send(share.id, ABOUT, out('three')), 'quota', 'used up before the first question');
  for (const work of [(d: Sharing): Promise<unknown> => d.list(), (d: Sharing): Promise<unknown> => d.stop(share.id)]) {
    const tokens: (string | undefined)[] = [];
    await fails(work(device(async (_m, _p, _b, t) => { tokens.push(t); return { status: 200, bytes: new TextEncoder().encode('<html>') }; })), 'not-set-up', 'a wrong address');
    assert.ok(tokens.length > 0 && tokens.every((t) => t === undefined), 'and it never got the token');
  }
  await fails(device(async () => { throw new Error('no network'); }).send(share.id, ABOUT, out('three')), 'offline', 'no network');
  await fails(device(async () => ({ status: 200, bytes: new TextEncoder().encode('<html>') })).send(null, ABOUT, out('x')), 'not-set-up', 'another web site');
  assert.equal((await friend(s, share.id)).copy.title, 'SECRET one');
  // The database's own errors, as the server says them.
  const boom = (words: string): FakeServer => { const f = new FakeServer(s.env.OWNER); f.env.SPACES = { idFromName: (n) => n, get: () => ({ fetch: async () => { throw new Error(words); } }) }; return f; };
  for (const [words, status] of [['database or disk is full: SQLITE_FULL', 507], ['Exceeded allowed rows written in Durable Objects free tier.', 429], ['anything else', 500]] as const) assert.equal((await boom(words).ask('GET', headPath(share.id))).status, status, words);

  // Versions: a page older than this Forma would draw the copy wrong.
  assert.deepEqual([isOlder('0.5.9', '0.5.10'), isOlder('0.5.10', '0.5.9'), isOlder('1.0', '1.0.0'), isOlder('0.9.9', '1.0.0')], [true, false, false, true]);
  await fails(device(wireTo(s), main, '1.0.1').send(share.id, ABOUT, out('new')), 'old-page', 'the page has to be updated first');
  await device(wireTo(s), main, '0.9.0').send(share.id, ABOUT, out('from an older Forma'));
  assert.equal((await friend(s, share.id)).copy.title, 'SECRET from an older Forma');
}

/** Cut off in the middle: friends see the old one, the next try sends the rest only, and what nobody comes back for is tidied up. */
async function cutOff(): Promise<void> {
  const s = await server();
  let puts = 0, allowed = 2;
  const cut: Wire = async (m, p, body, t) => { if (m === 'PUT' && p.includes('/f/') && ++puts > allowed) throw new Error('cut'); return s.ask(m, p, body, t); };
  const files = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`${n}.png`, picture(n)]));
  await fails(device(cut).send(null, ABOUT, out('one', files)), 'offline', 'cut off');
  const [{ id, version }] = await device(wireTo(s)).list();
  assert.equal(version, 0, 'the list knows of it: nothing is on the server that no device can stop');
  await fails(friend(s, id), 'gone', 'half a space is not shown');
  const [some] = Object.keys((await heldBy(s, id)).pieces);
  assert.equal((await s.ask('GET', piecePath(id, some, 0))).status, 404, 'nor a file of it');
  allowed = Infinity; puts = 0;
  await device(cut).send(id, ABOUT, out('one', files));
  assert.equal(puts, 4, 'six in all, two were there');
  assert.equal((await friend(s, id)).version, 1);

  // Given up for good: the pieces go a day later, the version friends see stays.
  allowed = 2; puts = 0;
  await fails(device(cut).send(id, ABOUT, out('two', { '7.png': picture(7), '8.png': picture(8), '9.png': picture(9) })), 'offline', 'cut off again');
  const space = s.at(id), late = (): void => { space.db.exec('UPDATE files SET at = at - 86400001 WHERE used = 0'); };
  assert.equal(s.rows(id, 'files').length, 8);
  assert.ok(space.alarm! > Date.now() + 86e6 && space.alarm! < Date.now() + 87e6);
  await space.space.alarm();
  assert.equal(s.rows(id, 'files').length, 8, 'not before a day');
  late();
  await space.space.alarm();
  assert.equal(s.rows(id, 'files').length, 6);
  assert.deepEqual([(await friend(s, id)).copy.title, await (await friend(s, id)).file('3.png')], ['SECRET one', picture(3)]);

  // The server tidies up just while a sending counts on what was there: it is sent again.
  allowed = 3; puts = 0;
  await fails(device(cut).send(id, ABOUT, out('two', { '7.png': picture(7), '8.png': picture(8), '9.png': picture(9) })), 'offline', 'cut off a third time');
  let tidied = false;
  const tidy: Wire = async (m, p, body, t) => { if (m === 'PUT' && p === headPath(id) && !tidied) { tidied = true; late(); await space.space.alarm(); } return s.ask(m, p, body, t); };
  await device(tidy).send(id, ABOUT, out('two', { '7.png': picture(7), '8.png': picture(8), '9.png': picture(9) }));
  assert.ok(tidied);
  assert.deepEqual(await (await friend(s, id)).file('7.png'), picture(7));

  // A first sending given up: the whole database goes.
  const t = await server();
  puts = 0; allowed = 1;
  await fails(device(async (m, p, b, k) => { if (m === 'PUT' && p.includes('/f/') && ++puts > allowed) throw new Error('cut'); return t.ask(m, p, b, k); }).send(null, ABOUT, out('one', files)), 'offline', 'cut off');
  const [lost] = await device(wireTo(t)).list();
  t.at(lost.id).db.exec('UPDATE files SET at = at - 86400001');
  await t.at(lost.id).space.alarm();
  assert.deepEqual(t.at(lost.id).db.prepare('SELECT * FROM sqlite_master').all(), []);
  await fails(device(wireTo(t)).send(lost.id, ABOUT, out('later', files)), 'empty', 'nothing is there to go on with');
  await device(wireTo(t)).stop(lost.id);
  const later = (await device(wireTo(t)).send(null, ABOUT, out('later', files))).share;
  assert.deepEqual([(await friend(t, later.id)).copy.title, (await device(wireTo(t)).list()).length], ['SECRET later', 1], 'another day it is a new share');
}

/** Found by the review: what the list says stays true when a sending is cut off or overtaken at its very end. */
async function theListStaysTrue(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), shown = async (): Promise<unknown[]> => (await pc.list()).map((x) => [x.version, x.title, x.size, x.print]);
  const real = (id: string): number => s.rows(id, 'pieces').reduce((n, r) => n + (r.sealed as Uint8Array).length, 0);
  // Friends see it already, but the network went before the list was told.
  let live = false;
  const dies: Wire = async (m, p, body, t) => { if (live) throw new Error('cut'); const a = await s.ask(m, p, body, t); if (m === 'PUT' && /^api\/s\/.*\/head$/.test(p)) live = true; return a; };
  await fails(device(dies).send(null, ABOUT, out('one', { '1.png': picture(1), 'same.png': picture(1) })), 'offline', 'cut off after the last step');
  const [{ id }] = await pc.list();
  assert.equal((await friend(s, id)).version, 1);
  assert.deepEqual(await shown(), [[1, ABOUT.title, real(id), await pc.printOf(id, copyOf('one'))]], 'the list says that friends see it');
  live = false;
  await fails(device(dies).send(id, { ...ABOUT, title: 'SECRET new title' }, out('two')), 'offline', 'the same for an update');
  assert.deepEqual(await shown(), [[2, 'SECRET new title', real(id), await pc.printOf(id, copyOf('two'))]]);

  // One device is slow to tell the list; another one has sent a newer version meanwhile.
  let overtaken = false;
  const slow: Wire = async (m, p, body, t) => {
    const a = await s.ask(m, p, body, t);
    if (m === 'PUT' && p === headPath(id) && !overtaken) { overtaken = true; await pc.send(id, ABOUT, out('four')); }
    return a;
  };
  await device(slow).send(id, { ...ABOUT, title: 'SECRET three' }, out('three'));
  assert.deepEqual(await shown(), [[4, ABOUT.title, real(id), await pc.printOf(id, copyOf('four'))]], 'the newer one stays in the list');
}

/** Found by the review: a commit that is asked twice leaves the tidying up of another device's pieces alone. */
async function tidyingStaysSet(): Promise<void> {
  const s = await server(), t = await ownerToken(main);
  let id = '';
  const again: Wire = async (m, p, body, k) => {
    const a = await s.ask(m, p, body, k);
    if (m !== 'PUT' || !p.startsWith('api/s/') || !p.endsWith('/head') || id !== '') return a;
    id = p.split('/')[2];
    await s.ask('PUT', piecePath(id, newShareId(), 0), new Uint8Array(100), t); // the other device begins; this one's answer is lost
    throw new Error('lost');
  };
  await device(again).send(null, ABOUT, out('one'));
  assert.equal(s.rows(id, 'files').length, 2);
  assert.notEqual(s.at(id).alarm, null, 'the piece that nobody comes back for will go');
}

/** Found by the review: one share that this Forma cannot read does not stop the others. */
async function oneIsUnreadable(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), a = (await pc.send(null, ABOUT, out('one'))).share, b = (await pc.send(null, { ...ABOUT, title: 'b' }, out('b'))).share;
  const odd: Wire = async (m, p, body, t) => (p.startsWith(placeOf(a.id)) && m === 'GET' ? { status: 200, bytes: new Uint8Array(60) } : s.ask(m, p, body, t));
  assert.deepEqual(await device(odd).list(), [a, b], 'it is still listed, so it can be stopped');
  await device(odd).send(b.id, ABOUT, out('b again'));
  assert.equal((await friend(s, b.id)).copy.title, 'SECRET b again');
  await fails(device(async (m, p, body, t) => { if (p.startsWith(placeOf(a.id))) throw new Error('cut'); return s.ask(m, p, body, t); }).list(), 'offline', 'no network is said, not hidden');
}

/** Found by the review: sending again after a 'missing' does not go over what another device sent meanwhile. */
async function missingThenOvertaken(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), { share } = await pc.send(null, ABOUT, out('one'));
  let once = true;
  const wire: Wire = async (m, p, body, t) => {
    if (m === 'PUT' && p === headPath(share.id) && once) {
      once = false;
      s.at(share.id).db.exec('DELETE FROM pieces WHERE file IN (SELECT id FROM files WHERE used = 0)');
      const a = await s.ask(m, p, body, t);
      assert.equal(a.status, 409);
      await pc.send(share.id, ABOUT, out('phone'));
      return a;
    }
    return s.ask(m, p, body, t);
  };
  await fails(device(wire).send(share.id, ABOUT, out('late')), 'changed', 'the later device is told');
  assert.equal((await friend(s, share.id)).copy.title, 'SECRET phone');
}

/** Found by the review: however a stop is cut off, the link never works again once the server has heard of it. */
async function halfAStop(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), noList: Wire = async (m, p, body, k) => (m === 'PUT' && p.startsWith('api/list') ? { status: 507, bytes: new Uint8Array(0) } : s.ask(m, p, body, k));
  for (const how of ['cut', 'full'] as const) {
    // Its first sending was cut off at the very end: the list says version 0, and friends see it.
    let live = false;
    await fails(device(async (m, p, body, k) => { if (live) throw new Error('cut'); const a = await s.ask(m, p, body, k); if (m === 'PUT' && /^api\/s\/.*\/head$/.test(p)) live = true; return a; }).send(null, ABOUT, out('one')), 'offline', 'cut off');
    const [{ id }] = await pc.list();
    let gone = false;
    const cut: Wire = async (m, p, body, k) => { if (gone) throw new Error('cut'); if (m === 'DELETE') gone = true; return s.ask(m, p, body, k); };
    await fails(device(how === 'cut' ? cut : noList).stop(id), how === 'cut' ? 'offline' : 'full', 'the server heard of it, the list did not');
    assert.deepEqual([s.rows(id, 'head'), s.rows(id, 'pieces')], [[], []]);
    assert.deepEqual(await pc.list(), [], 'it does not look like a sending to go on with');
    await s.at(id).space.alarm();
    await fails(pc.send(id, ABOUT, out('back')), 'gone', 'also on a later day');
    await fails(friend(s, id), 'gone', 'the link is dead');
  }
  // The list cannot be read: what can be stopped is stopped.
  const last = (await pc.send(null, ABOUT, out('one'))).share;
  await assert.rejects(device(async (m, p, body, k) => (p.startsWith('api/list') ? { status: 200, bytes: new Uint8Array(60) } : s.ask(m, p, body, k))).stop(last.id));
  await fails(friend(s, last.id), 'gone', 'stopped all the same');
}

/** Found by the review: an update has to fit beside the version that friends still see. */
async function roomForTwo(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), { share } = await pc.send(null, ABOUT, out('one', { 'a.png': picture(1) }));
  const holding = (bytes: number): Wire => async (m, p, body, t) => {
    const a = await s.ask(m, p, body, t);
    return p === heldPath(share.id) || p.endsWith('/left') ? { ...a, bytes: jsonBytes({ ...jsonOf(a.bytes) as Held, bytes }) } : a;
  };
  assert.equal((await heldBy(s, share.id)).bytes, share.size);
  await fails(device(holding(950e6)).send(share.id, ABOUT, out('two', { 'b.png': picture(2) })), 'full', 'no room for a second version');
  assert.equal((await friend(s, share.id)).version, 1);
  await device(holding(949e6)).send(share.id, ABOUT, out('two', { 'a.png': picture(1), 'b.png': picture(2) }));
}

/** Found by the review: a stop is marked and done in one step, so trouble in the middle leaves either all of it or a dead link. */
async function stopIsOneStep(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), { share } = await pc.send(null, ABOUT, out('one')), one = s.at(share.id);
  const real = one.db.prepare.bind(one.db);
  one.db.prepare = ((q: string) => { if (/stopped/.test(q) && /CREATE/.test(q)) throw new Error('Exceeded allowed rows written in Durable Objects free tier.'); return real(q); }) as typeof one.db.prepare;
  await fails(pc.stop(share.id), 'quota', 'the day\'s rows are used up');
  one.db.prepare = real;
  assert.deepEqual((await pc.list()).map((x) => x.id), [share.id], 'not stopped, and it does not look so');
  await pc.stop(share.id);
  await fails(friend(s, share.id), 'gone', 'now it is');
}

/** Found by the review: what one share or device is doing does not end another one's sending. */
async function eachForItself(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), phone = device(wireTo(s));
  // The phone goes on with a share that the computer has only just begun: the computer's sending is not lost.
  let begun = false;
  const slow: Wire = async (m, p, body, t) => {
    if (m === 'PUT' && p.includes('/f/') && !begun) { begun = true; const [{ id }] = await phone.list(); await fails(phone.send(id, ABOUT, out('phone')), 'empty', 'nothing to go on with yet'); }
    return s.ask(m, p, body, t);
  };
  const { share } = await device(slow).send(null, ABOUT, out('one'));
  assert.deepEqual([(await friend(s, share.id)).copy.title, (await pc.list()).map((x) => x.id)], ['SECRET one', [share.id]]);

  // One share is stopped just while the list is looked at: the others are listed and sent.
  const other = (await pc.send(null, ABOUT, out('b'))).share;
  await fails(device(async (m, p, body, t) => { if (m === 'PUT' && p.startsWith('api/list') && s.rows(share.id, 'head')[0]?.version === 2) throw new Error('cut'); return s.ask(m, p, body, t); }).send(share.id, ABOUT, out('two')), 'offline', 'the list is behind');
  let stopped = false;
  const between = device(async (m, p, body, t) => { if (m === 'GET' && p === headPath(share.id) && !stopped) { stopped = true; await phone.stop(share.id); } return s.ask(m, p, body, t); });
  assert.equal((await between.send(other.id, ABOUT, out('b again'))).share.version, 2);
  assert.ok(stopped);
}

/** Found by the review: with no room left at all a share can still be stopped, which makes room. */
async function stopWhenFull(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), { share } = await pc.send(null, ABOUT, out('one', { 'a.png': picture(1, 50_000) })), { db } = s.at(share.id);
  db.exec(`PRAGMA max_page_count = ${(db.prepare('PRAGMA page_count').get() as { page_count: number }).page_count}`);
  assert.throws(() => db.exec('CREATE TABLE more (x)'), /full/);
  await pc.stop(share.id);
  await fails(friend(s, share.id), 'gone', 'stopped');
}

/** Found by the review: should the server lose even the mark of a stop, an old link still does not come back; and a failed tidying up is tried again. */
async function markLost(): Promise<void> {
  const s = await server(), pc = device(wireTo(s));
  let live = false;
  await fails(device(async (m, p, body, k) => { if (live) throw new Error('cut'); const a = await s.ask(m, p, body, k); if (m === 'PUT' && /^api\/s\/.*\/head$/.test(p)) live = true; return a; }).send(null, ABOUT, out('one')), 'offline', 'the list says version 0');
  const [{ id }] = await pc.list(), space = s.at(id);
  await fails(device(async (m, p, body, k) => { if (m === 'PUT') throw new Error('cut'); return s.ask(m, p, body, k); }).stop(id), 'offline', 'the server heard of it, the list did not');
  space.db.exec('DROP TABLE stopped');
  await fails(pc.send(id, ABOUT, out('back')), 'empty', 'nothing is there to go on with: a new share gets a new link');
  await fails(friend(s, id), 'gone', 'the link is dead');

  const t = await server(), left = (await device(wireTo(t)).send(null, ABOUT, out('one'))).share.id, token = await ownerToken(main), one = t.at(left);
  await t.ask('PUT', piecePath(left, newShareId(), 0), new Uint8Array(9000), token);
  assert.equal((await device(wireTo(t)).list())[0].size, t.rows(left, 'pieces').reduce((n, r) => n + (r.sealed as Uint8Array).length, 0), 'the size is what is there, left-overs too');
  one.db.exec('UPDATE files SET at = at - 86400001 WHERE used = 0');
  const real = one.db.prepare.bind(one.db);
  one.db.prepare = ((q: string) => { if (q.startsWith('DELETE')) throw new Error('Exceeded allowed rows written in Durable Objects free tier.'); return real(q); }) as typeof one.db.prepare;
  one.alarm = null; // (as Cloudflare has it while an alarm runs)
  await one.space.alarm();
  one.db.prepare = real;
  assert.ok(one.alarm! > Date.now(), 'later again');
  await one.space.alarm();
  assert.equal(t.rows(left, 'files').length, 1);

  // Not even a new alarm could be set (that is a row too): who next looks at the list tidies up.
  await t.ask('PUT', piecePath(left, newShareId(), 0), new Uint8Array(9000), token);
  one.alarm = null;
  await device(wireTo(t)).list();
  assert.equal(t.rows(left, 'files').length, 2, 'not before a day');
  assert.ok(one.alarm! > Date.now(), 'and the alarm is set again');
  one.alarm = null;
  one.db.exec('UPDATE files SET at = at - 86400001 WHERE used = 0');
  await device(wireTo(t)).list();
  assert.equal(t.rows(left, 'files').length, 1);
}

/** Found by the review: what an update that was cut off left there does not keep the next one out. */
async function leftOversMakeRoom(): Promise<void> {
  const s = await server(), pc = device(wireTo(s)), { share } = await pc.send(null, ABOUT, out('one', { 'a.png': picture(1) })), id = share.id;
  await fails(device(async (m, p, body, t) => { if (m === 'PUT' && p === headPath(id)) throw new Error('cut'); return s.ask(m, p, body, t); }).send(id, ABOUT, out('two', { 'b.png': picture(2), 'c.png': picture(3) })), 'offline', 'cut off before the last step');
  // As if the pieces of that were very large: 940 MB there, and only the version friends see is not left over.
  const large: Wire = async (m, p, body, t) => {
    const a = await s.ask(m, p, body, t);
    if (p !== heldPath(id)) return a;
    const held = jsonOf(a.bytes) as Held;
    return { ...a, bytes: jsonBytes({ ...held, bytes: Object.keys(held.pieces).length > 3 ? 950e6 : 480e6 }) };
  };
  const files = { 'a.png': picture(1), 'd.png': picture(4), 'c.png': picture(3), 'e.png': picture(5) };
  await device(large).send(id, ABOUT, out('three', files));
  const seen = await friend(s, id);
  for (const [name, bytes] of Object.entries(files)) assert.deepEqual(await seen.file(name), bytes, name);
  assert.equal(s.rows(id, 'files').length, 5);
}

/** Found by the review: what is too large is said before anything is read, sent or listed. */
async function tooLargeAtOnce(): Promise<void> {
  const s = await server(), pc = device(wireTo(s));
  const files = (...sizes: number[]): Outgoing => ({ copy: copyOf('x'), files: sizes.map((size, i) => ({ name: `${i}.mp4`, size, read: () => { throw new Error('was read'); } })) });
  await fails(pc.send(null, ABOUT, files(5, 100e6 + 1)), 'too-big', 'a file');
  await fails(pc.send(null, ABOUT, files(...Array.from({ length: 6 }, () => 90e6))), 'too-big', 'the space');
  assert.deepEqual(await pc.list(), []);
}

/** Found by the review: a piece whose bytes are still arriving when the share is stopped is not kept. */
async function stoppedWhileArriving(): Promise<void> {
  const s = await server(), { share } = await device(wireTo(s)).send(null, ABOUT, out('one')), t = await ownerToken(main);
  for (const [path, body] of [[piecePath(share.id, newShareId(), 0), new Uint8Array(100)], [headPath(share.id), jsonBytes({ base: 0, head: 'A'.repeat(80), files: {} })]] as const) {
    let arrive = (): void => {};
    const slow = new ReadableStream<Uint8Array>({ start(c) { arrive = () => { c.enqueue(body); c.close(); }; } });
    const answer = s.at(share.id).space.fetch(new Request(`https://space/${path.split(`${share.id}/`)[1]}`, { method: 'PUT', body: slow, duplex: 'half' } as RequestInit));
    await s.ask('DELETE', placeOf(share.id), undefined, t);
    arrive();
    assert.equal((await answer).status, 410);
    assert.deepEqual([s.rows(share.id, 'pieces'), s.rows(share.id, 'head')], [[], []]);
  }
}

/** The answer to the last request got lost: it was done once, and is not done twice. */
async function lostAnswer(): Promise<void> {
  const s = await server();
  let lose = true;
  const wire: Wire = async (m, p, body, t) => { const a = await s.ask(m, p, body, t); if (m === 'PUT' && p.startsWith('api/s/') && p.endsWith('/head') && lose) { lose = false; throw new Error('lost'); } return a; };
  const { share } = await device(wire).send(null, ABOUT, out('one'));
  assert.deepEqual([share.version, (await friend(s, share.id)).version], [1, 1]);
}

/** Two devices send, send again and stop what they please, on a bad network, while a friend looks. */
async function random(seed: number): Promise<void> {
  let x = seed * 2654435761 % 4294967296;
  const rnd = (): number => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (n: number): number => Math.floor(rnd() * n), s = await server(), trouble = rnd() * 0.25;
  const pause = async (): Promise<void> => { for (let i = pick(6); i > 0; i--) await new Promise((done) => { setImmediate(done); }); };
  const wire: Wire = async (m, p, body, t) => {
    await pause();
    const r = rnd();
    if (r < trouble) throw new Error('never arrived');
    if (r < trouble * 1.2) return { status: 503, bytes: new Uint8Array(0) };
    const a = await s.ask(m, p, body, t);
    await pause();
    if (r < trouble * 2) throw new Error('answer lost');
    return a;
  };
  // What each sending would show: its files follow from its number.
  const filesOf = (n: number): Record<string, Uint8Array> => Object.fromEntries([1, 2, 3, 4].filter((k) => (n * k) % 3 !== 0).map((k) => [`${k}.png`, picture(k * 10 + (n * k) % 4)]));
  let sends = 0;
  const ids = new Set<string>(), stopped = new Set<string>(), sure = new Map<string, number>();
  const whole = async (id: string): Promise<number | null> => {
    try {
      const seen = await friend(s, id), n = Number(seen.copy.title.split(' ')[1]);
      const want = filesOf(n);
      for (const k of [1, 2, 3, 4]) assert.deepEqual(await seen.file(`${k}.png`), want[`${k}.png`] ?? null, `seed ${seed}: version ${seen.version} of ${id} is whole`);
      return seen.version;
    } catch (e) { if (e instanceof ShareError && (e.why === 'gone' || e.why === 'newer')) return null; throw e; }
  };
  const busy = async (d: Sharing): Promise<void> => {
    for (let i = 0; i < 4; i++) {
      await pause();
      const known = [...ids], id = known.length > 0 && rnd() < 0.75 ? known[pick(known.length)] : null;
      try {
        if (id !== null && rnd() < 0.2) { await d.stop(id); stopped.add(id); continue; }
        const n = ++sends, { share } = await d.send(id, ABOUT, out(String(n), filesOf(n)));
        ids.add(share.id);
        sure.set(share.id, Math.max(sure.get(share.id) ?? 0, share.version));
      } catch (e) {
        if (!(e instanceof ShareError) || !['offline', 'server', 'gone', 'empty', 'changed'].includes(e.why)) throw e;
        try { for (const x of await d.list()) ids.add(x.id); } catch { /* the network */ }
      }
    }
  };
  let working = true;
  const looks = (async () => {
    const last = new Map<string, number>();
    while (working) {
      for (const id of [...ids]) {
        const dead = stopped.has(id), v = await whole(id);
        if (v === null) continue;
        assert.ok(!dead, `seed ${seed}: ${id} was stopped and is seen`);
        assert.ok(v >= (last.get(id) ?? 0), `seed ${seed}: versions only go up`);
        last.set(id, v);
      }
      await pause();
      await new Promise((done) => { setImmediate(done); });
    }
  })();
  await Promise.all([busy(device(wire)), busy(device(wire))]).finally(() => { working = false; });
  await looks;
  // Now that it is quiet: what is on the server is what the list says, and nothing else.
  const calm = device(wireTo(s)), listed = await calm.list();
  for (const [id, one] of s.spaces) {
    if (id === LIST) continue;
    const live = one.db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'files'").all().length > 0;
    if (live) assert.ok(listed.some((l) => l.id === id), `seed ${seed}: ${id} is on the server and no device knows`);
    if (live && await whole(id) !== null) {
      assert.ok((await friend(s, id)).version >= (sure.get(id) ?? 0), `seed ${seed}: what was sent is there`);
      await calm.send(id, ABOUT, out('99', filesOf(99)));
      assert.equal(s.rows(id, 'files').length, Object.keys(filesOf(99)).length + 1, `seed ${seed}: nothing is left over`);
    }
  }
  for (const id of stopped) { assert.equal(await whole(id), null); assert.deepEqual(s.rows(id, 'pieces'), []); }
  for (const l of listed) { await calm.stop(l.id); assert.equal(await whole(l.id), null); }
  assert.deepEqual(await calm.list(), []);
}

void (async () => {
  await basics();
  await nothingLeaks();
  await onlyTheOwner();
  await badServer();
  await limitsAndTrouble();
  await cutOff();
  await lostAnswer();
  await theListStaysTrue();
  await stoppedWhileArriving();
  await tidyingStaysSet();
  await oneIsUnreadable();
  await missingThenOvertaken();
  await halfAStop();
  await tooLargeAtOnce();
  await roomForTwo();
  await stopIsOneStep();
  await eachForItself();
  await stopWhenFull();
  await markLost();
  await leftOversMakeRoom();
  const runs = Number(process.env.N ?? 25);
  for (let seed = 1 + Number(process.env.FROM ?? 0), end = seed + runs; seed < end; seed++) await random(seed);
  console.log(`share: sending ok (${runs} random runs)`);
})().catch((e: unknown) => { console.error(e); process.exit(1); });
