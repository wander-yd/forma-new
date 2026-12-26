// The Obsidian plugin's turns (src/obsidian/turns.ts) and the app's (app/files/src/turns.rs) against each other on a real
// disk: they must call the lock of a file by the same name and keep to the same rules (docs/design/file-sync.md section 12).
// Run from obsidian-plugin/, after `cargo build --example count` in app/: node smoke/winapp-turns.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import timers from 'node:timers';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

await build({ entryPoints: ['src/obsidian/turns.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'build/turns.mjs', logLevel: 'warning' });
const { FileTurns } = await import(pathToFileURL(path.resolve('build/turns.mjs')).href);

const exe = path.resolve('build/app-rust/debug/examples', process.platform === 'win32' ? 'count.exe' : 'count');
const top = await fs.mkdtemp(path.join(os.tmpdir(), 'forma-cross-'));
// A name with letters that have another form in lower case or in Unicode's composed form.
const vault = path.join(top, 'Notes É 旅行'), locks = path.join(top, 'locks'), name = 'Sub Ö/Cafe\u0301 计划.TXT', file = path.join(vault, name);
await fs.mkdir(path.dirname(file), { recursive: true });
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const app = (times, hold) => spawn(exe, [vault, locks, name, String(times), ...(hold ? ['hold'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
const ended = async (p) => { const [code] = await once(p, 'exit'); assert.equal(code, 0, 'the app\u2019s side ended well'); };
const plugin = async (times) => {
  const turns = new FileTurns({ fs, path, crypto, timers }, vault, locks, 1000);
  for (let i = 0; i < times; i++) await turns.run(name, async () => { const n = Number(await fs.readFile(file, 'utf8')); await pause(1); await fs.writeFile(file, String(n + 1)); });
};
try {
  await fs.writeFile(file, '0');
  await Promise.all([ended(app(100)), ended(app(100)), plugin(100), plugin(100)]);
  assert.equal(await fs.readFile(file, 'utf8'), '400', 'every one of both sides counted');
  assert.deepEqual(await fs.readdir(locks), [], 'no lock is left');

  // The app is ended by force while it has the turn: the others go on after a moment, both kinds.
  await fs.writeFile(file, '0');
  const held = app(0, true);
  await once(held.stdout, 'data');
  assert.equal((await fs.readdir(locks)).length, 1);
  const begun = performance.now();
  held.kill('SIGKILL');
  await Promise.all([ended(app(50)), plugin(50), plugin(50)]);
  const took = performance.now() - begun;
  assert.equal(await fs.readFile(file, 'utf8'), '150');
  assert.ok(took > 900, `the lock of the one that is gone was waited for (${Math.round(took)} ms)`);
  assert.deepEqual(await fs.readdir(locks), []);
  console.log('ok - the plugin and the app take turns at a file');
} finally {
  await fs.rm(top, { recursive: true, force: true });
}
