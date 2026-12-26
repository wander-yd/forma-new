// Programs on one computer take turns at a file (src/obsidian/turns.ts), on a real disk: each FileTurns here is another
// program, since they know of each other only by the lock files. Run with `npm test`.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import timers from 'node:timers';
import { fileTurns, FileTurns, turnsFolder } from './turns';

const STALE = 1000;
const node = { fs, path, crypto, timers };
const pause = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

async function run(): Promise<void> {
  const top = await fs.mkdtemp(path.join(os.tmpdir(), 'forma-turns-'));
  const vault = path.join(top, 'Vault'), locks = path.join(top, 'locks');
  await fs.mkdir(vault);
  const program = (at = vault): FileTurns => new FileTurns(node, at, locks, STALE);
  const file = path.join(vault, 'n.txt');
  /** Reads a number and writes the next one, with a pause where the other could come in between. */
  const count = async (): Promise<void> => { const n = Number(await fs.readFile(file, 'utf8')); await pause(1); await fs.writeFile(file, String(n + 1)); };
  try {
    // Four programs, each many times (and more than one at once in each): every one counts. None of them is gone, so no lock
    // may be taken for one that was left: a busy disk (CI installs beside this) can hold up one write for more than STALE.
    await fs.writeFile(file, '0');
    await Promise.all([1, 2, 3, 4].flatMap(() => { const p = new FileTurns(node, vault, locks, 60_000, 60_000); return [1, 2, 3].map(async () => { for (let i = 0; i < 15; i++) await p.run('n.txt', count); }); }));
    assert.equal(await fs.readFile(file, 'utf8'), '180', 'nobody wrote over what another had just written');
    assert.deepEqual(await fs.readdir(locks), [], 'no lock is left');
    assert.deepEqual(await fs.readdir(vault), ['n.txt'], 'and nothing is ever put in the vault');

    // The same file by another name of the folder, or in other letters, is the same file; another file does not wait.
    const link = path.join(top, 'Link');
    const linked = await fs.symlink(vault, link, 'junction').then(() => true, () => false);
    const order: string[] = [];
    let go = (): void => {};
    const held = program().run('Sub/A.forma', () => new Promise<void>((r) => { go = r; }));
    while ((await fs.readdir(locks)).length === 0) await pause(1);
    const same = program(linked ? link : vault).run('sub/a.forma', async () => { order.push('same'); });
    await program().run('Sub/B.forma', async () => { order.push('other'); });
    go();
    await Promise.all([held, same]);
    assert.deepEqual(order, ['other', 'same']);

    // What the work gives or throws comes through, and the lock goes.
    assert.equal(await program().run('n.txt', async () => 7), 7);
    await assert.rejects(program().run('n.txt', async () => { throw new Error('full'); }), /full/);
    assert.deepEqual(await fs.readdir(locks), []);

    // A program that stopped while it had the lock: the others wait a moment, once, and still one after the other.
    const name = `${(await fs.realpath(vault)).replace(/\\/g, '/').normalize('NFC').toLowerCase()}/n.txt`;
    const left = path.join(locks, `${crypto.createHash('sha256').update(name).digest('hex').slice(0, 32)}.lock`); // (how it is called is what Forma's app must do too)
    await fs.writeFile(left, 'a program that is gone');
    await fs.writeFile(file, '0');
    const begun = performance.now();
    await Promise.all([1, 2, 3, 4, 5].map(async () => { const p = program(); for (let i = 0; i < 4; i++) await p.run('n.txt', count); }));
    const took = performance.now() - begun;
    assert.equal(await fs.readFile(file, 'utf8'), '20');
    assert.ok(took > STALE - 100 && took < STALE + 4000, `its lock goes after that time (${Math.round(took)} ms)`);
    assert.deepEqual(await fs.readdir(locks), []);

    // What was left long ago goes when Forma starts.
    await fs.writeFile(left, 'long ago');
    await fs.utimes(left, 1, 1);
    const soon = performance.now();
    await program().run('n.txt', count);
    assert.ok(performance.now() - soon < 1000);

    // The folder goes away while Forma runs: it is made again. Where it cannot be, nobody waits long, and not each time.
    const p = program();
    await p.run('n.txt', count);
    await fs.rm(locks, { recursive: true });
    const from = performance.now();
    await p.run('n.txt', async () => { assert.equal((await fs.readdir(locks)).length, 1); });
    await fs.rm(locks, { recursive: true });
    await fs.writeFile(locks, 'a file in its place');
    for (let i = 0; i < 5; i++) await p.run('n.txt', count);
    assert.ok(performance.now() - from < 2500, `${Math.round(performance.now() - from)} ms`);
    await fs.rm(locks);

    // A lock that cannot be read (a virus scanner has the file) is somebody's all the same: it is waited for.
    {
      await fs.mkdir(locks);
      await fs.writeFile(left, 'theirs');
      const shut = { ...fs, readFile: async (at: string, how: 'utf8') => { if (at === left && !free) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fs.readFile(at, how); } };
      let free = false;
      setTimeout(() => { free = true; void fs.unlink(left); }, 1500);
      await new FileTurns({ ...node, fs: shut as unknown as typeof fs }, vault, locks, 60_000).run('n.txt', async () => { assert.ok(free, 'the turn came after the other one was done'); });
    }
    // One that nobody can ever read is not waited for as long as a program may take.
    {
      await fs.writeFile(left, 'theirs');
      const shut = { ...fs, readFile: async (at: string, how: 'utf8') => { if (at === left) throw Object.assign(new Error('no'), { code: 'EACCES' }); return fs.readFile(at, how); } };
      const from = performance.now();
      await new FileTurns({ ...node, fs: shut as unknown as typeof fs }, vault, locks, 300).run('n.txt', count);
      assert.ok(performance.now() - from < 1500);
      await fs.unlink(left);
    }
    // One file whose lock is never given back: that file goes on without, the others still take turns.
    {
      await fs.writeFile(left, 'theirs');
      const p = new FileTurns(node, vault, locks, 60_000, 300);
      const from = performance.now();
      for (let i = 0; i < 4; i++) await p.run('n.txt', count);
      const waited = performance.now() - from;
      assert.ok(waited > 290 && waited < 900, `waited for once (${Math.round(waited)} ms)`);
      await p.run('m.txt', async () => { assert.equal((await fs.readdir(locks)).length, 2); });
      await fs.unlink(left);
    }
    // Where no lock can be had the work is done all the same.
    assert.equal(await new FileTurns(node, vault, path.join(file, 'no folder')).run('n.txt', async () => 'done'), 'done');
    assert.equal(fileTurns({ req: null, os: null }, vault), null, 'a phone has none');
    assert.equal(turnsFolder('C:\\Users\\A\\AppData\\Local', 'C:\\Users\\A', path.win32.join), 'C:\\Users\\A\\AppData\\Local\\Forma\\locks');
  } finally {
    await fs.rm(top, { recursive: true, force: true });
  }
  console.log('ok - programs take turns at a file');
}

export const turnsDone = run();
turnsDone.catch((e) => { console.error(e); process.exit(1); });
