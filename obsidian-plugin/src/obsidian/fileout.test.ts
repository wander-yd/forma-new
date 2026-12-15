// Files out of Forma, Obsidian's side (src/obsidian/fileout.ts), with stand-ins for the app, Node and Electron. Run with `npm test`.

import assert from 'node:assert/strict';
import { obsidianFileOut, pageNodeSide } from './fileout';

const app = (full = true) => ({ vault: { adapter: full ? { getFullPath: (p: string) => `C:\\Vault\\${p}` } : {} } });
const files = (n = 3) => ({ readBytes: async () => new Uint8Array(n) }) as never;

(async () => {
  const ran: unknown[] = [];
  const shown: string[] = [];
  const opened: string[] = [];
  let execError: Error | null = null;
  const modules: Record<string, unknown> = {
    child_process: { execFile: (file: string, args: string[], opts: { env: Record<string, string> }, done: (e: Error | null) => void) => { ran.push([file, args.length, opts.env.FORMA_COPY_FILE]); done(execError); } },
    electron: { shell: { showItemInFolder: (p: string) => shown.push(p), openPath: async (p: string) => { opened.push(p); return ''; } } },
  };
  const node = { req: (n: string) => modules[n], os: 'win32' };

  // Windows desktop: Copy file runs PowerShell with the full path in the environment.
  const win = obsidianFileOut(app() as never, files(), false, node);
  assert.deepEqual(win.caps, { copy: true, reveal: true, open: true, share: false });
  assert.equal(await win.copyFile('Clips/a b.mp4'), true);
  assert.deepEqual(ran, [['powershell.exe', 5, 'C:\\Vault\\Clips\\a b.mp4']]);
  execError = new Error('exit 2');
  assert.equal(await win.copyFile('Clips/a.mp4'), false, 'PowerShell failed: not copied');
  execError = null;
  assert.equal(await win.reveal('Clips/a.mp4'), true);
  assert.deepEqual(shown, ['C:\\Vault\\Clips/a.mp4']);
  assert.equal(await win.openDefault('Clips/a.mp4'), true);
  assert.deepEqual(opened, ['C:\\Vault\\Clips/a.mp4']);
  modules.electron = { shell: { showItemInFolder: () => {}, openPath: async () => 'Failed to open' } };
  assert.equal(await win.openDefault('Clips/a.mp4'), false, 'openPath names what went wrong: not opened');

  // No full path (a vault that is not a folder): nothing runs.
  const noPath = obsidianFileOut(app(false) as never, files(), false, node);
  assert.equal(await noPath.copyFile('a.mp4'), false);
  assert.equal(await noPath.reveal('a.mp4'), false);

  // Mac: show and open, no copy. No Node at all (a phone's page): nothing but Share.
  const mac = obsidianFileOut(app() as never, files(), false, { req: node.req, os: 'darwin' });
  assert.equal(await mac.copyFile('a.mp4'), false);
  assert.equal(mac.caps.reveal, true);
  const phone = obsidianFileOut(app() as never, files(), true, { req: null, os: null }, () => ({ share: async () => {} }));
  assert.deepEqual(phone.caps, { copy: false, reveal: false, open: false, share: true });
  assert.equal(await phone.reveal('a.mp4'), false);

  // Share: the file's bytes go to the sheet; a big file or a page without share says so.
  let seen: { name: string; type: string; size: number } | null = null;
  const sharer = obsidianFileOut(app() as never, files(5), true, { req: null, os: null }, () => ({ share: async (d) => { const f = d.files[0]; seen = { name: f.name, type: f.type, size: f.size }; } }));
  assert.equal(await sharer.share('Clips/a.mp4'), 'shared');
  assert.deepEqual(seen, { name: 'a.mp4', type: 'video/mp4', size: 5 });
  const none = obsidianFileOut(app() as never, files(), true, { req: null, os: null }, () => ({}));
  assert.equal(await none.share('a.mp4'), 'unsupported');
  const big = obsidianFileOut(app() as never, { readBytes: async () => ({ byteLength: 1e12 }) } as never, true, { req: null, os: null }, () => ({ share: async () => {} }));
  assert.equal(await big.share('a.mp4'), 'toobig');
  const broken = obsidianFileOut(app() as never, { readBytes: async () => { throw new Error('gone'); } } as never, true, { req: null, os: null }, () => ({ share: async () => {} }));
  assert.equal(await broken.share('a.mp4'), 'failed');

  // A page with no require (a phone, a test page) has no Node side.
  assert.deepEqual(pageNodeSide({}), { req: null, os: null });
  assert.equal(pageNodeSide({ require: (n) => (n === 'os' ? { platform: () => 'win32' } : null) }).os, 'win32');
  console.log('obsidian file out ok');
})().catch((e) => { console.error(e); process.exit(1); });
