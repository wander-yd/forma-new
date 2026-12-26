// Sharing from the plugin's side, against the share server's own code in memory: what is asked and when, the link, an
// update, a stop, two devices, and that nothing goes out unless it was asked for. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeServer } from '../../share-server/fakestate';
import { readShared } from '../share/receive';
import { ownerMark, ownerToken, readLink } from '../share/seal';
import { ShareError, type Wire } from '../share/wire';
import type { RawSheet, RawTopic, XmindDoc } from '../xmind';
import { COUNT_AFTER, ShareDesk } from './desk';
import { CopyMaker, choose } from './make';
import { readSetupCode } from './setup';

const ADDRESS = 'https://forma-share.test.workers.dev', JAPAN = 'Trips/Japan.forma';
const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 100, 0, 0, 0, 50, 0]);

/** Files of one vault: maps as documents, others as bytes. */
class Vault {
  docs = new Map<string, XmindDoc>();
  files = new Map<string, Uint8Array>();
  held = 0;
  found = (_link: string, _from: string): string | null => null;
  async fileOf(file: string, id: string): Promise<string | null> {
    if (this.docs.get(file)?.sheets[0].rootTopic.id === id) return file;
    return [...this.docs].find(([, d]) => d.sheets[0].rootTopic.id === id)?.[0] ?? null;
  }
  map(path: string, root: RawTopic): void { this.docs.set(path, { sheets: [{ id: 's', title: '', rootTopic: root } as RawSheet], entries: {} } as XmindDoc); }
  move(from: string, to: string): void { this.docs.set(to, this.docs.get(from)!); this.docs.delete(from); }
  exists = (p: string): boolean => this.docs.has(p) || this.files.has(p);
}
const trip = (): RawTopic => ({ id: 'r', title: 'Japan trip', children: { attached: [{ id: 'a', title: 'Tokyo' }, { id: 'p', title: '![[temple.png]]' }] } });

/** One device: its own storage, the vault and the server (null: there is none to be asked). */
function device(vault: Vault, server: FakeServer | null, o: { version?: string; line?: { cut: boolean } } = {}) {
  const kept = new Map<string, string>(), waits: { ms: number; go(): void }[] = [], asked: string[] = [], tokens: (string | undefined)[] = [];
  const wire = (address: string): Wire => async (method, path, body, token) => {
    asked.push(`${method} ${path}`);
    tokens.push(token);
    assert.equal(address, ADDRESS);
    if (!server || o.line?.cut) throw new Error('no network');
    return server.ask(method, path, body, token);
  };
  const desk = new ShareDesk({
    kept: { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } },
    maker: new CopyMaker({
      stores: { openWhole: async (p) => { const doc = vault.docs.get(p); if (!doc) throw new Error(`${p} is not there`); vault.held++; return { doc }; }, release: () => { vault.held--; } },
      files: { readBytes: async (p) => { const b = vault.files.get(p); if (!b) throw new Error('gone'); return b; } },
      vault: { get: (p) => { const b = vault.files.get(p); return b || vault.docs.has(p) ? { path: p, name: p, basename: p, extension: p.split('.').pop()!, mtime: b?.length ?? 0, size: b?.length ?? 0 } : null; } },
      links: { resolve: (link, from) => vault.found(link, from) },
      index: { fileOf: (file, id) => vault.fileOf(file, id) },
    }),
    readBytes: async (p) => { const b = vault.files.get(p); if (!b) throw new Error('gone'); return b; },
    picture: async (from, bytes) => (from.path.startsWith('odd') ? null : bytes),
    exists: vault.exists,
    wire,
    version: o.version ?? '1.0.0',
    wait: (ms) => (ms === COUNT_AFTER ? new Promise((go) => { waits.push({ ms, go: () => go() }); }) : Promise.resolve()),
  });
  return { desk, kept, asked, tokens, count: async () => { for (const w of waits.splice(0)) w.go(); await settle(); } };
}
const NOT_SHARED = { share: null, changes: null, from: null, lacks: false };
const settle = async (): Promise<void> => { for (let i = 0; i < 60; i++) await new Promise((done) => { setImmediate(done); }); };

/** A vault with a space, a server that knows its owner, and a device that is set up. */
async function start() {
  const vault = new Vault();
  vault.map(JAPAN, trip());
  vault.files.set('temple.png', PNG);
  const first = device(vault, null);
  first.desk.makeCode();
  const code = first.desk.code()!, server = new FakeServer(await ownerMark(await ownerToken(readSetupCode(code)!)));
  const line = { cut: false };
  const set = (v = vault, version?: string) => { const d = device(v, server, { version, line }); assert.ok(d.desk.takeCode(code) && d.desk.setAddress(ADDRESS)); return d; };
  return { vault, server, code, line, set, pc: set() };
}
const node = (v: Vault, path = JAPAN): RawTopic => v.docs.get(path)!.sheets[0].rootTopic;
const why = async (work: Promise<unknown>): Promise<string> => work.then(() => 'it worked', (e: unknown) => (e instanceof ShareError ? e.why : `other: ${String(e)}`));
/** The titles a friend with [link] reads. */
const friend = async (server: FakeServer, link: string): Promise<{ titles: string[]; pictures: number }> => {
  const l = readLink(link)!, s = await readShared((m, p) => server.ask(m, p), l.id, l.key), titles: string[] = [];
  const walk = (t: RawTopic): void => { titles.push(t.title ?? ''); for (const c of t.children?.attached ?? []) walk(c); };
  walk(s.copy.sheet.rootTopic);
  return { titles, pictures: (await Promise.all(s.names.map((n) => s.file(n)))).filter(Boolean).length };
};

void test('nobody is asked anything while sharing is not set up, or nothing was pressed', async () => {
  const { vault } = await start(), d = device(vault, null);
  d.desk.follow(JAPAN);
  await d.desk.make(JAPAN);
  assert.equal(await why(d.desk.look(await d.desk.make(JAPAN))), 'not-set-up');
  assert.equal(await why(d.desk.send(JAPAN)), 'not-set-up');
  d.desk.setAddress(ADDRESS);
  d.desk.changed(JAPAN);
  await d.count();
  d.desk.makeCode();
  d.desk.changed(JAPAN);
  await d.count();
  assert.deepEqual([d.asked, d.desk.shares, d.desk.markOf(JAPAN)], [[], [], null]);
});

void test('Create link, look, Update, Stop sharing', async () => {
  const { vault, server, pc } = await start(), { desk } = pc;
  assert.deepEqual(await desk.look(await desk.make(JAPAN)), NOT_SHARED);
  const { share, left } = await desk.send(JAPAN), link = await desk.linkOf(share);
  assert.deepEqual([share.version, share.file, share.space, share.title, left], [1, JAPAN, 'r', 'Japan trip', []]);
  assert.deepEqual(await friend(server, link), { titles: ['Japan trip', 'Tokyo', '![[1.png|100x50]]'], pictures: 1 });
  node(vault).children!.attached!.push({ id: 'k', title: 'Kyoto' });
  const now = await desk.look(await desk.make(JAPAN));
  assert.deepEqual([now.share?.id, now.changes], [share.id, { added: 1, changed: 0, removed: 0, other: false }]);
  assert.ok(!(await friend(server, link)).titles.includes('Kyoto'), 'friends see it only after Update');
  const again = await desk.send(JAPAN);
  assert.deepEqual([again.share.id, again.share.version, await desk.linkOf(again.share)], [share.id, 2, link], 'the same link');
  assert.ok((await friend(server, link)).titles.includes('Kyoto'));
  await desk.stop(share);
  assert.equal(await why(friend(server, link)), 'gone');
  assert.deepEqual([desk.shares, await desk.look(await desk.make(JAPAN))], [[], NOT_SHARED]);
  assert.equal(vault.held, 0, 'every document was given back');
});

void test('Open as Pitch: only the link changes, on this device, and nothing is asked', async () => {
  const { server, pc, set } = await start(), { desk } = pc;
  assert.equal(desk.asPitch('r'), false);
  const { share } = await desk.send(JAPAN), plain = await desk.linkOf(share), asked = pc.asked.length;
  desk.setAsPitch(share.space, true);
  desk.setAsPitch(share.space, true);
  assert.deepEqual([desk.asPitch('r'), await desk.linkOf(share), pc.asked.length], [true, `${plain}&pitch`, asked]);
  assert.deepEqual(await friend(server, await desk.linkOf(share)), await friend(server, plain), 'the same space');
  assert.equal(await set().desk.linkOf(share), plain, 'another device has not ticked it');
  desk.setAsPitch('r', false);
  assert.deepEqual([desk.asPitch('r'), await desk.linkOf(share)], [false, plain]);
});

void test('what goes over the wire has no word of the space, its file or the setup code', async () => {
  const { server, pc, code } = await start();
  await pc.desk.send(JAPAN);
  const all = server.seen.map((s) => `${s.url} ${Buffer.from(s.body).toString('latin1')} ${Buffer.from(s.body).toString('utf8')}`).join('\n');
  for (const word of ['Japan', 'Tokyo', 'Trips', 'temple', code.replace('forma-setup-', '')]) assert.ok(!all.includes(word), word);
  assert.ok(!JSON.stringify([...pc.kept].filter(([k]) => k !== 'forma-share-setup')).includes(code.replace('forma-setup-', '')));
});

void test('a mistyped address: another person’s server never gets the token', async () => {
  const { vault, code } = await start(), other = new FakeServer('someone else'), d = device(vault, other);
  d.desk.takeCode(code);
  d.desk.setAddress(ADDRESS);
  assert.equal(await why(d.desk.send(JAPAN)), 'denied');
  assert.ok(d.tokens.every((t) => t === undefined));
});

void test('a picture this device cannot read is said, the rest goes', async () => {
  const { vault, server, pc } = await start();
  vault.files.set('odd.png', utf8('no picture'));
  node(vault).children!.attached!.push({ id: 'o', title: '![[odd.png]]' });
  const { share, left } = await pc.desk.send(JAPAN);
  assert.deepEqual([left, (await friend(server, await pc.desk.linkOf(share))).pictures], [['odd.png'], 1]);
});

void test('the other device: the same link, what friends have not seen, and a stop here ends it there', async () => {
  const { vault, pc, set } = await start(), phone = set();
  const { share } = await pc.desk.send(JAPAN);
  node(vault).children!.attached![0].title = 'Tokyo first';
  const seen = await phone.desk.look(await phone.desk.make(JAPAN));
  assert.deepEqual([seen.share?.id, seen.changes?.changed, await phone.desk.linkOf(seen.share!)], [share.id, 1, await pc.desk.linkOf(share)]);
  await phone.desk.send(JAPAN);
  const back = await pc.desk.look(await pc.desk.make(JAPAN));
  assert.deepEqual([back.share?.version, back.changes], [2, { added: 0, changed: 0, removed: 0, other: false }]);
  await phone.desk.stop(share);
  assert.deepEqual([await pc.desk.look(await pc.desk.make(JAPAN)), pc.desk.shares], [NOT_SHARED, []]);
});

void test('Create link pressed while the other device has just shared it: one share, not two', async () => {
  const { pc, set } = await start(), phone = set();
  await pc.desk.look(await pc.desk.make(JAPAN));
  await phone.desk.send(JAPAN);
  await pc.desk.send(JAPAN);
  assert.deepEqual((await pc.desk.refresh()).map((s) => s.version), [2]);
});

void test('a copy of the file is not sent under the first one’s link, a renamed file is', async () => {
  const { vault, pc } = await start(), { desk } = pc, { share } = await desk.send(JAPAN);
  vault.map('Trips/Copy.forma', trip());
  assert.equal((await desk.look(await desk.make('Trips/Copy.forma'))).share, null);
  const other = await desk.send('Trips/Copy.forma');
  assert.notEqual(other.share.id, share.id);
  vault.move(JAPAN, 'Trips/Japan 2027.forma');
  desk.renamed(JAPAN, 'Trips/Japan 2027.forma');
  const moved = await desk.send('Trips/Japan 2027.forma');
  assert.deepEqual([moved.share.id, moved.share.file, desk.shares.length], [share.id, 'Trips/Japan 2027.forma', 2]);
});

void test('the first one is renamed, also with its folder: a copy never gets its link', async () => {
  const { server, vault, pc } = await start(), { desk } = pc, { share } = await desk.send(JAPAN), link = await desk.linkOf(share);
  vault.map('Trips/Copy.forma', { ...trip(), title: 'private' });
  vault.move(JAPAN, 'Trips/Japan 2027.forma');
  desk.renamed(JAPAN, 'Trips/Japan 2027.forma');
  vault.move('Trips/Japan 2027.forma', 'Old/Japan 2027.forma');
  vault.move('Trips/Copy.forma', 'Old/Copy.forma');
  desk.renamed('Trips', 'Old');
  assert.deepEqual(await desk.look(await desk.make('Old/Copy.forma')), NOT_SHARED);
  const mine = await desk.look(await desk.make('Old/Japan 2027.forma'));
  assert.deepEqual([mine.share?.id, mine.from], [share.id, null]);
  assert.notEqual((await desk.send('Old/Copy.forma')).share.id, share.id);
  assert.equal((await friend(server, link)).titles[0], 'Japan trip');
});

void test('a file known only by its Nodes is not sent before the owner says that it is the same space', async () => {
  const { server, vault, pc } = await start(), { desk } = pc, { share } = await desk.send(JAPAN), link = await desk.linkOf(share);
  vault.move(JAPAN, 'Japan 2027.forma'); // (elsewhere: this device was not told)
  node(vault, 'Japan 2027.forma').title = 'Another';
  assert.equal((await desk.look(await desk.make('Japan 2027.forma'))).from, JAPAN);
  assert.equal(await why(desk.send('Japan 2027.forma')), 'changed');
  assert.equal((await friend(server, link)).titles[0], 'Japan trip', 'friends see what they saw');
  assert.deepEqual([(await desk.send('Japan 2027.forma', share.id)).share.id, (await friend(server, link)).titles[0]], [share.id, 'Another']);
  assert.equal((await desk.look(await desk.make('Japan 2027.forma'))).from, null);
});

void test('another space where the shared one was: the shared one is found all the same, and the other is not taken for it', async () => {
  const { vault, pc } = await start(), { desk } = pc, { share } = await desk.send(JAPAN);
  vault.move(JAPAN, 'Trip.forma'); // (on another device)
  vault.map(JAPAN, { id: 'n', title: 'Budget' });
  assert.equal((await desk.look(await desk.make('Trip.forma'))).share?.id, share.id);
  vault.move(JAPAN, 'Budget.forma');
  desk.renamed(JAPAN, 'Budget.forma');
  assert.deepEqual([(await desk.look(await desk.make('Trip.forma'))).share?.id, await desk.look(await desk.make('Budget.forma'))], [share.id, NOT_SHARED]);
});

void test('Update of a space that was stopped meanwhile does not make a new link', async () => {
  const { pc, set } = await start(), { share } = await pc.desk.send(JAPAN);
  await set().desk.stop(share);
  assert.equal(await why(pc.desk.send(JAPAN, share.id)), 'gone');
  assert.equal((await pc.desk.refresh()).length, 0);
});

void test('two notes that each show a picture of the same name: the second one missing is seen', async () => {
  const { vault, pc } = await start(), { desk } = pc, notes: RawTopic[] = ['a', 'b'].map((n) => ({ id: n, title: n, formaNote: true, notes: { plain: { content: `${n}\n![[./map.png]]` } }, formaDoc: { file: `${n}/note.md`, view: 'note' }, formaDocOpen: { rev: 1 } }));
  vault.map('Two.forma', { id: 'r2', title: 'Two', children: { attached: notes } });
  vault.found = (link, from) => (link === './map.png' ? `${from.slice(0, from.lastIndexOf('/'))}/map.png` : null);
  vault.files.set('b/map.png', PNG);
  await desk.send('Two.forma');
  assert.equal((await desk.look(await desk.make('Two.forma'))).lacks, false);
  vault.files.delete('b/map.png');
  assert.equal((await desk.look(await desk.make('Two.forma'))).lacks, true);
});

void test('renamed here and back on another device: it is itself, without a question', async () => {
  const { vault, pc } = await start(), { desk } = pc, { share } = await desk.send(JAPAN);
  vault.move(JAPAN, 'B.forma');
  desk.renamed(JAPAN, 'B.forma');
  vault.move('B.forma', JAPAN);
  const got = await desk.look(await desk.make(JAPAN));
  assert.deepEqual([got.share?.id, got.from], [share.id, null]);
});

void test('a picture that is renamed is counted', async () => {
  const { vault, pc } = await start(), { desk } = pc;
  await desk.send(JAPAN);
  desk.follow(JAPAN);
  await settle();
  vault.files.delete('temple.png');
  desk.renamed('temple.png', 'shrine.png');
  await pc.count();
  assert.deepEqual(desk.markOf(JAPAN), { changes: 1 });
});

void test('the same setup entered again while something is sent: what was sent is known', async () => {
  const { server, pc, code } = await start(), ask = server.ask.bind(server);
  let once = true;
  server.ask = async (...a) => { const r = await ask(...a); if (once && a[0] === 'PUT') { once = false; pc.desk.dropCode(); pc.desk.takeCode(code); } return r; };
  await pc.desk.send(JAPAN);
  assert.equal(pc.desk.shares.length, 1);
});

void test('a rename of something else says nothing', async () => {
  const { pc } = await start();
  await pc.desk.send(JAPAN);
  let told = 0;
  pc.desk.watch(() => { told++; });
  for (let i = 0; i < 50; i++) pc.desk.renamed(`Notes/${i}.md`, `Other/${i}.md`);
  pc.desk.renamed('Trip', 'Tour');
  assert.equal(told, 0);
});

void test('a picture that is missing here: said before friends lose it, and not again after it was sent so', async () => {
  const { vault, pc, set } = await start(), { desk } = pc;
  await desk.send(JAPAN);
  vault.files.delete('temple.png');
  assert.equal((await desk.look(await desk.make(JAPAN))).lacks, true);
  assert.equal((await set().desk.look(await desk.make(JAPAN))).lacks, true, 'on a device that does not know what was sent');
  await desk.send(JAPAN);
  assert.equal((await desk.look(await desk.make(JAPAN))).lacks, false);
  node(vault).children!.attached![1].title = '![[other.png]]';
  assert.equal((await desk.look(await desk.make(JAPAN))).lacks, true, 'another one, though not more of them');
});

void test('changed while it was sent: the window can say so', async () => {
  const { server, vault, pc } = await start(), ask = server.ask.bind(server);
  server.ask = async (method, path, ...rest) => { if (method === 'PUT') node(vault).children!.attached![0].title = 'Tokyo first'; return ask(method, path, ...rest); };
  const { share } = await pc.desk.send(JAPAN);
  assert.equal((await pc.desk.compare(share, await pc.desk.make(JAPAN))).changes?.changed, 1);
});

void test('another setup while something is sent or asked: its list is not mixed with the old one', async () => {
  const { server, pc, code } = await start(), ask = server.ask.bind(server);
  let once = true;
  server.ask = async (...a) => { const r = await ask(...a); if (once && a[0] === 'PUT') { once = false; pc.desk.dropCode(); pc.desk.makeCode(); } return r; };
  await pc.desk.send(JAPAN).catch(() => {});
  assert.notEqual(pc.desk.code(), code);
  assert.deepEqual(pc.desk.shares, []);
});

void test('a list asked for before a stop does not bring the share back', async () => {
  const { server, pc } = await start(), { share } = await pc.desk.send(JAPAN), ask = server.ask.bind(server);
  let hold: Promise<void> | null = null, go = (): void => {};
  server.ask = async (method, path, ...rest) => { const r = await ask(method, path, ...rest); if (hold && method === 'GET') { const h = hold; hold = null; await h; } return r; };
  hold = new Promise((done) => { go = () => done(); });
  const list = pc.desk.refresh();
  await settle();
  await pc.desk.stop(share);
  go();
  assert.deepEqual([(await list).length, pc.desk.shares.length], [0, 0]);
});

void test('no network: an update leaves what friends see, a stop did not happen', async () => {
  const { server, pc, line } = await start(), { share } = await pc.desk.send(JAPAN), link = await pc.desk.linkOf(share);
  line.cut = true;
  assert.deepEqual([await why(pc.desk.send(JAPAN)), await why(pc.desk.stop(share)), pc.desk.jobOf(JAPAN)], ['offline', 'offline', null]);
  assert.deepEqual([pc.desk.shares.length, (await friend(server, link)).titles.length], [1, 3]);
});

void test('a first sending that was cut off goes on with a link that works', async () => {
  const { server, pc } = await start(), ask = server.ask.bind(server);
  server.ask = async (method, path, ...rest) => { if (/^api\/s\//.test(path) && method === 'PUT') throw new Error('cut'); return ask(method, path, ...rest); };
  assert.equal(await why(pc.desk.send(JAPAN)), 'offline');
  server.ask = ask;
  const cut = await pc.desk.look(await pc.desk.make(JAPAN));
  assert.deepEqual([cut.share?.version, cut.changes], [0, null], 'the window can say that it did not end');
  const { share } = await pc.desk.send(JAPAN);
  assert.deepEqual([share.version, (await pc.desk.refresh()).length, (await friend(server, await pc.desk.linkOf(share))).titles.length], [1, 1, 3]);
});

void test('this file twice at once is refused, and the first goes on', async () => {
  const { pc } = await start(), jobs: number[] = [];
  pc.desk.watch(() => { const j = pc.desk.jobOf(JAPAN); if (j) jobs.push(j.done); });
  const one = pc.desk.send(JAPAN);
  assert.equal(await why(pc.desk.send(JAPAN)), 'changed');
  assert.equal((await one).share.version, 1);
  assert.ok(jobs.some((n) => n > 0), 'it says how far it is');
});

void test('the mark: only of a shared space, counted from what is on this device', async () => {
  const { vault, pc } = await start(), { desk } = pc;
  const off = desk.follow(JAPAN);
  await settle();
  assert.equal(desk.markOf(JAPAN), null);
  await desk.send(JAPAN);
  await settle();
  assert.deepEqual(desk.markOf(JAPAN), { changes: 0 });
  const asked = pc.asked.length;
  node(vault).children!.attached![0].title = 'Tokyo first';
  desk.changed(JAPAN);
  desk.changed('Notes/diary.md');
  await pc.count();
  assert.deepEqual([desk.markOf(JAPAN), pc.asked.length], [{ changes: 1 }, asked], 'and nobody was asked');
  await desk.send(JAPAN);
  await settle();
  assert.deepEqual(desk.markOf(JAPAN), { changes: 0 });
  await desk.stop(desk.shares[0]);
  await settle();
  assert.equal(desk.markOf(JAPAN), null);
  off();
  assert.equal(desk.markOf(JAPAN), null);
});

void test('the mark after a restart, and when another device sent the last version', async () => {
  const { vault, pc, set, code } = await start();
  await pc.desk.send(JAPAN);
  const again = device(vault, null);
  for (const [k, v] of pc.kept) again.kept.set(k, v);
  again.desk.follow(JAPAN);
  await settle();
  assert.deepEqual(again.desk.markOf(JAPAN), { changes: 0 });
  await set().desk.send(JAPAN);
  await pc.desk.refresh();
  pc.desk.follow(JAPAN);
  await settle();
  assert.deepEqual(pc.desk.markOf(JAPAN), { changes: null }, 'shared, but how much is not known');
  // Another setup: what was kept is not taken for it.
  again.desk.dropCode();
  assert.deepEqual([again.desk.shares, again.desk.hasCode, again.desk.takeCode('forma-lock-x'), again.desk.takeCode(code), again.desk.shares.length], [[], false, false, true, 1]);
});

void test('a setup code that is there is not replaced by a new one or another', async () => {
  const { pc, code } = await start(), other = device(new Vault(), null);
  other.desk.makeCode();
  pc.desk.makeCode();
  assert.deepEqual([pc.desk.takeCode(other.desk.code()!), pc.desk.code()], [false, code]);
  assert.match((await pc.desk.lock())!, /^forma-lock-[A-Za-z0-9_-]{43}$/);
});

void test('an older page at the server: nothing is sent', async () => {
  const { set } = await start(), d = set(undefined, '1.0.1');
  assert.equal(await why(d.desk.send(JAPAN)), 'old-page');
  assert.ok(!d.asked.some((a) => a.startsWith('PUT')));
});

// ---------------------------------------------------------------- S6: files and the files behind doors

const MONEY = 'Private/Money.forma';
const TICK = { money: { id: 'money', file: MONEY }, bank: { id: 'bank', file: 'Private/Bank.forma' } };
/** A space with a video, a PDF, and a door to a file that has a picture and a door of its own. */
async function withDoors() {
  const all = await start(), { vault } = all;
  vault.files.set('talk.mp4', utf8('the whole talk'));
  vault.files.set('plan.pdf', utf8('%PDF the plan'));
  node(vault).children!.attached!.push({ id: 'v', title: '![[talk.mp4]]' }, { id: 'f', title: '![[plan.pdf]]' }, { id: 'd', title: 'Money', formaDoor: { file: MONEY, id: 'money' } });
  vault.map(MONEY, { id: 'money', title: 'Money', children: { attached: [{ id: 'm1', title: 'yen ![[temple.png]]' }, { id: 'd2', title: 'Bank', formaDoor: { file: 'Private/Bank.forma', id: 'bank' } }] } });
  vault.map('Private/Bank.forma', { id: 'bank', title: 'Bank', children: { attached: [{ id: 'b1', title: 'account' }] } });
  return all;
}
/** What a friend with [link] can have: the maps by name, and the bytes of each file card. */
const all6 = async (server: FakeServer, link: string): Promise<{ maps: string[]; files: Record<string, string | null> }> => {
  const l = readLink(link)!, s = await readShared((m, p) => server.ask(m, p), l.id, l.key), files: Record<string, string | null> = {};
  for (const f of s.copy.files) { const b = await s.file(f.name); files[f.name] = b && new TextDecoder().decode(b); }
  return { maps: (s.copy.behind ?? []).map((b) => b.name), files };
};
const WHOLE = { 'talk.mp4': 'the whole talk', 'plan.pdf': '%PDF the plan' };

void test('videos and files go along; a file behind a door only when it is ticked', async () => {
  const { server, pc, vault } = await withDoors(), { desk } = pc;
  const made = await desk.make(JAPAN);
  assert.deepEqual(made.picks, [{ id: 'money', file: MONEY, title: 'Money', found: true, on: false, gone: [] }]);
  const { share, left } = await desk.send(JAPAN), link = await desk.linkOf(share);
  assert.deepEqual(left, []);
  assert.deepEqual(await all6(server, link), { maps: [], files: WHOLE });
  assert.equal(vault.held, 0, 'every document was given back');
});

void test('what was ticked is sent again by every device, and a change behind the door is counted', async () => {
  const { server, pc, vault, set } = await withDoors(), { desk } = pc;
  const choices = { with: [TICK.money], without: [{ path: 'talk.mp4', size: utf8('the whole talk').length }] };
  const made = await desk.make(JAPAN, choices);
  assert.deepEqual(made.picks, [{ id: 'money', file: MONEY, title: 'Money', found: true, on: true, gone: [] }, { id: 'bank', file: TICK.bank.file, title: 'Bank', found: true, on: false, gone: [] }]);
  assert.deepEqual(made.behind, [MONEY]);
  const { share } = await desk.send(JAPAN, undefined, choices), link = await desk.linkOf(share);
  assert.deepEqual(await all6(server, link), { maps: ['Money.forma'], files: { 'talk.mp4': null, 'plan.pdf': '%PDF the plan' } });

  const phone = set(), seen = await phone.desk.look(await phone.desk.make(JAPAN));
  assert.deepEqual([seen.changes, seen.made?.behind], [{ added: 0, changed: 0, removed: 0, other: false }, [MONEY]]);
  node(vault, MONEY).children!.attached![0].title = 'euro';
  assert.deepEqual((await desk.look(await desk.make(JAPAN))).changes, { added: 0, changed: 1, removed: 0, other: false });
  await phone.desk.send(JAPAN);
  assert.deepEqual(await all6(server, link), { maps: ['Money.forma'], files: { 'talk.mp4': null, 'plan.pdf': '%PDF the plan' } });

  // Renamed: it is still the file that stays here.
  vault.files.set('talk 2.mp4', vault.files.get('talk.mp4')!);
  vault.files.delete('talk.mp4');
  node(vault).children!.attached!.find((t) => t.id === 'v')!.title = '![[talk 2.mp4]]';
  await desk.send(JAPAN);
  assert.equal((await all6(server, link)).files['talk 2.mp4'], null);

  // Unticked: it goes no more.
  await desk.send(JAPAN, undefined, { with: [], without: [] });
  assert.deepEqual(await all6(server, link), { maps: [], files: { 'talk 2.mp4': 'the whole talk', 'plan.pdf': '%PDF the plan' } });
  assert.equal(vault.held, 0);
});

void test('a door in a file behind a door is ticked by itself', async () => {
  const { server, pc } = await withDoors();
  const { share } = await pc.desk.send(JAPAN, undefined, { with: [TICK.money, TICK.bank], without: [] });
  assert.deepEqual((await all6(server, await pc.desk.linkOf(share))).maps, ['Money.forma', 'Bank.forma']);
  // (The one it hangs behind no longer going, it does not go either.)
  await pc.desk.send(JAPAN, undefined, { with: [TICK.bank], without: [] });
  assert.deepEqual((await all6(server, await pc.desk.linkOf(share))).maps, []);
});

void test('a ticked file behind a door that is not on this device is asked about before friends lose it', async () => {
  const { pc, vault, set } = await withDoors();
  await pc.desk.send(JAPAN, undefined, { with: [TICK.money], without: [] });
  vault.docs.delete(MONEY);
  const got = await set().desk.look(await pc.desk.make(JAPAN));
  assert.equal(got.lacks, true);
  assert.deepEqual((got.made ?? (await pc.desk.make(JAPAN))).picks.map((p) => [p.found, p.on]), [[false, false]]);
});

void test('a file over the limit is never read or sent', async () => {
  const { server, pc, vault } = await withDoors();
  const big = new Uint8Array(100e6 + 1);
  vault.files.set('talk.mp4', big);
  const made = await pc.desk.make(JAPAN);
  assert.deepEqual(made.copy.files.map((f) => [f.name, f.off ?? false]), [['talk.mp4', true], ['plan.pdf', false]]);
  const { share } = await pc.desk.send(JAPAN);
  assert.deepEqual((await all6(server, await pc.desk.linkOf(share))).files, { 'talk.mp4': null, 'plan.pdf': '%PDF the plan' });
});

void test('a copy of a ticked file is not sent with it, though it has the same central Node', async () => {
  const { server, pc, vault } = await withDoors(), copy = 'Private/Money mine.forma';
  vault.map(copy, { id: 'money', title: 'Money', children: { attached: [{ id: 'm1', title: 'only mine' }] } });
  node(vault).children!.attached!.push({ id: 'd3', title: 'Money', formaDoor: { file: copy, id: 'money' } });
  const made = await pc.desk.make(JAPAN, { with: [TICK.money], without: [] });
  assert.deepEqual(made.picks.map((p) => [p.file, p.on]), [[MONEY, true], [copy, false], [TICK.bank.file, false]]);
  const { share } = await pc.desk.send(JAPAN, undefined, made.choices);
  assert.deepEqual((await all6(server, await pc.desk.linkOf(share))).maps, ['Money.forma']);
  assert.ok(!JSON.stringify(made.copy).includes('only mine'));
});

void test('a ticked file that is not there under its path is asked about, and no other goes for it', async () => {
  const { server, pc, vault } = await withDoors(), to = 'Private/Money 2027.forma';
  await pc.desk.send(JAPAN, undefined, { with: [TICK.money], without: [] });
  vault.docs.set(to, vault.docs.get(MONEY)!);
  vault.docs.delete(MONEY);
  // (A copy, or the same file renamed: it cannot be told, so it is not sent.)
  const seen = await pc.desk.look(await pc.desk.make(JAPAN));
  assert.equal(seen.lacks, true);
  assert.deepEqual(seen.made!.picks.map((p) => [p.file, p.on]), [[to, false]]);
  assert.ok(!JSON.stringify(seen.made!.copy).includes('euro') && seen.made!.behind.length === 0);
  // Ticked under its new path it goes, and the old tick is given up: unticked again, nothing is left to ask about.
  const row = { kind: 'door' as const, key: 'money', file: to, gone: seen.made!.picks[0].gone };
  const ticked = choose(seen.made!.choices, row, true);
  assert.deepEqual(ticked.with, [{ id: 'money', file: to }]);
  assert.deepEqual((await pc.desk.make(JAPAN, choose(ticked, row, false))).absent, []);
  const again = await pc.desk.make(JAPAN, ticked);
  assert.deepEqual(again.absent, []);
  const { share } = await pc.desk.send(JAPAN, undefined, again.choices);
  assert.deepEqual((await all6(server, await pc.desk.linkOf(share))).maps, ['Money.forma']); // (named by its title in the copy)
});

void test('a space shared by a Forma from before S6: its files stay until ticked', async () => {
  const { pc } = await withDoors();
  const { share } = await pc.desk.send(JAPAN, undefined, { with: [], without: [] });
  const old = { ...share };
  delete old.picked;
  const phone = await pc.desk.asSent({ ...old, id: 'another-device-never-saw' }, await pc.desk.make(JAPAN));
  assert.deepEqual(phone.copy.files.map((f) => [f.name, f.off ?? false]), [['talk.mp4', true], ['plan.pdf', true]]);
});

void test('what was chosen is remembered here too: a Forma from before S6 drops it from the list', async () => {
  const { pc } = await withDoors();
  const choices = { with: [TICK.money], without: [{ path: 'talk.mp4', size: utf8('the whole talk').length }] };
  const { share } = await pc.desk.send(JAPAN, undefined, choices), without = { ...share };
  delete without.picked; // (as such a Forma writes the line of the list anew)
  assert.deepEqual(pc.desk.picked(without), choices);
});

void test('the central Node of a file behind a door named anew adds and removes nothing', async () => {
  const { pc, vault } = await withDoors();
  await pc.desk.send(JAPAN, undefined, { with: [TICK.money], without: [] });
  node(vault, MONEY).title = 'Budget';
  // (The central Node, and the door that leads to it by the new name. Nothing is counted as new or gone.)
  assert.deepEqual((await pc.desk.look(await pc.desk.make(JAPAN))).changes, { added: 0, changed: 2, removed: 0, other: false });
});

void test('a ticked file that is gone is asked about also while a copy of it goes', async () => {
  const { pc, vault } = await withDoors(), copy = 'Private/Money mine.forma';
  vault.map(copy, { id: 'money', title: 'Money', children: { attached: [] } });
  node(vault).children!.attached!.push({ id: 'd3', title: 'Money', formaDoor: { file: copy, id: 'money' } });
  await pc.desk.send(JAPAN, undefined, { with: [TICK.money, { id: 'money', file: copy }], without: [] });
  vault.docs.delete(MONEY);
  assert.equal((await pc.desk.look(await pc.desk.make(JAPAN))).lacks, true);
});
