// The share server in workerd, the program that runs Cloudflare Workers, on this machine only: nothing leaves it. The rules are
// tested in share.test.ts; this is what only the real thing can show: its SQLite, its disk, its headers, large files, a restart.
// Run from obsidian-plugin/: `npm run test:share-server` (it builds the server and gets workerd first).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const version = JSON.parse(readFileSync('manifest.json', 'utf8')).version;
const wrangler = readFileSync('share-server/wrangler.jsonc', 'utf8'), date = /"compatibility_date": "([\d-]+)"/.exec(wrangler)[1];
const dir = mkdtempSync(join(tmpdir(), 'share-server-')), disk = join(dir, 'disk');
mkdirSync(disk);
cpSync('build/share-server/worker.js', join(dir, 'worker.js'));
// The devices' side, as the plugin has it.
await esbuild.build({ stdin: { contents: "export * from './send'; export * from './receive'; export * from './seal'; export * from './wire';", resolveDir: 'src/share', loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: join(dir, 'client.mjs') });
const { Sharing, readShared, lookAgain, linkKey, newMainKey, ownerMark, ownerToken, newShareId, headPath, heldPath, piecePath, PIECE } = await import(pathToFileURL(join(dir, 'client.mjs')).href);

const main = newMainKey(), port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
writeFileSync(join(dir, 'config.capnp'), `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "main", worker = (
      modules = [(name = "worker.js", esModule = embed "worker.js")],
      compatibilityDate = "${date}",
      bindings = [(name = "SPACES", durableObjectNamespace = "SharedSpace"), (name = "OWNER", text = "${await ownerMark(await ownerToken(main))}"), (name = "LOCATION", text = "apac-se")],
      durableObjectNamespaces = [(className = "SharedSpace", uniqueKey = "spaces", enableSql = true)],
      durableObjectStorage = (localDisk = "disk"),
      globalOutbound = "nowhere")),
    (name = "disk", disk = (path = "${disk}", writable = true)),
    (name = "nowhere", network = (allow = []))
  ],
  sockets = [(name = "http", address = "127.0.0.1:${port}", http = (), service = "main")]
);`);

let child;
const address = `http://127.0.0.1:${port}/`;
async function start() {
  child = spawn('share-server/node_modules/workerd/bin/workerd', ['serve', join(dir, 'config.capnp')], { stdio: ['ignore', 'inherit', 'inherit'] });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${address}api/about`); return; } catch { await new Promise((done) => { setTimeout(done, 100); }); }
  }
  throw new Error('workerd did not start');
}
const stop = () => new Promise((done) => { child.once('exit', done); child.kill(); });
const wire = async (method, path, body, token) => {
  const r = await fetch(address + path, { method, body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()), headers: r.headers };
};
const used = () => readdirSync(join(disk, 'spaces')).reduce((n, f) => n + statSync(join(disk, 'spaces', f)).size, 0);
const noise = (n) => { const b = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65536))); return b; };
const timed = async (what, work) => { const t = performance.now(), out = await work(); console.log(`  ${what}: ${Math.round(performance.now() - t)} ms`); return out; };
/** How long the program has worked in all (ms). Linux only. */
const cpu = () => { try { const f = readFileSync(`/proc/${child.pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) * 10; } catch { return NaN; } };

try {
  await start();
  const pc = new Sharing({ wire, main, version, wait: (ms) => new Promise((done) => { setTimeout(done, ms); }) });
  const copy = (title) => ({ rules: 1, title, sheet: { id: 's', title: '', rootTopic: { id: 'r', title } }, files: [] });
  const out = (title, files) => ({ copy: copy(title), files: Object.entries(files).map(([name, b]) => ({ name, read: async () => b })) });
  const about = { file: 'Trip.forma', space: 'r', title: 'Trip' };
  const video = noise(40e6), photos = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`${i}.jpg`, noise(300_000)]));

  assert.deepEqual(await pc.list(), []);
  const { share } = await timed('sending 40 MB and 30 pictures', () => pc.send(null, about, out('one', { 'clip.mp4': video, ...photos })));
  const key = await linkKey(main, share.id), seen = await readShared(wire, share.id, key);
  assert.equal(seen.copy.title, 'one');
  assert.ok(Buffer.from(await timed('reading the 40 MB', () => seen.file('clip.mp4'))).equals(Buffer.from(video)));
  assert.ok(Buffer.from(await seen.file('7.jpg')).equals(Buffer.from(photos['7.jpg'])));
  const large = used();
  assert.ok(large > 49e6, `it is on the disk (${large})`);

  // The free plan gives the Worker 10 ms of work for each question. Here is all the work of the program for one: Worker, space and SQLite.
  const pieces = (await wire('GET', heldPath(share.id), undefined, await ownerToken(main))).bytes, file = Object.entries(JSON.parse(new TextDecoder().decode(pieces)).pieces).find(([, n]) => n.length > 5)[0];
  for (const [what, path] of [['the head', headPath(share.id)], ['a 4 MB piece', piecePath(share.id, file, 0)]]) {
    const before = cpu();
    for (let i = 0; i < 100; i++) assert.equal((await wire('GET', path)).status, 200);
    console.log(`  work for ${what}: ${(cpu() - before) / 100} ms (Worker, space and SQLite together)`);
  }

  await timed('sending again with one picture less', () => { const { '3.jpg': _gone, ...rest } = photos; return pc.send(share.id, about, out('two', { 'clip.mp4': video, ...rest })); });
  await assert.rejects(seen.file('3.jpg'), /newer/);

  // Killed and started again: all is there.
  await stop();
  await start();
  const again = await readShared(wire, share.id, key);
  assert.deepEqual([again.version, again.copy.title, (await again.file('7.jpg')).length], [2, 'two', 300_000]);
  assert.deepEqual((await pc.list()).map((s) => [s.id, s.version, s.title]), [[share.id, 2, 'Trip']]);

  // Who may what, and what the answers say.
  assert.equal((await wire('PUT', piecePath(share.id, newShareId(), 0), noise(100), await ownerToken(newMainKey()))).status, 401);
  assert.equal((await wire('DELETE', `api/s/${share.id}`)).status, 401);
  assert.equal((await wire('PUT', piecePath(share.id, newShareId(), 0), noise(PIECE + 29), await ownerToken(main))).status, 413);
  const head = await wire('GET', headPath(share.id));
  assert.deepEqual([head.headers.get('cache-control'), head.headers.get('x-robots-tag'), head.headers.get('access-control-allow-origin')], ['no-store', 'noindex, nofollow', null]);
  assert.equal((await wire('GET', headPath(newShareId()))).status, 404);
  assert.equal((await wire('GET', `${headPath(share.id)}?not=2`)).status, 204);

  // Stopped: gone from the answers and from the disk.
  await pc.stop(share.id);
  assert.equal(await lookAgain(wire, share.id, 2), 'gone');
  await stop();
  assert.ok(used() < 500_000, `nothing of it is left on the disk (${used()})`);
  await start();
  assert.equal((await wire('GET', headPath(share.id))).status, 410, 'also after a restart it knows that this one was stopped');
  await assert.rejects(readShared(wire, share.id, key), /gone/);
  await assert.rejects(pc.send(share.id, about, out('three', {})), /gone/);
  console.log('share server in workerd ok');
} finally {
  if (child && child.exitCode === null) await stop();
  rmSync(dir, { recursive: true, force: true });
}
