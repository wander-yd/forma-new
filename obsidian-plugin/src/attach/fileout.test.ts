// Getting a file out of Forma (attach/fileout.ts): which items a file card's menu gets, the PowerShell call that puts a real
// file on the Windows clipboard, and the phone's share. Run with `npm test`.

import assert from 'node:assert/strict';
import { MAX_SHARE_BYTES, copyFileCommand, fileOutCaps, fileOutMenu, mimeOf, shareFile } from './fileout';
import { pictureMenu, pictureMoreMenu } from '../space/objects/filemenu';

// What each kind of device can do.
assert.deepEqual(fileOutCaps({ phone: false, os: 'win32' }), { copy: true, reveal: true, open: true, share: false }, 'Windows desktop');
assert.deepEqual(fileOutCaps({ phone: false, os: 'darwin' }), { copy: false, reveal: true, open: true, share: false }, 'Mac: copy comes later');
assert.deepEqual(fileOutCaps({ phone: false, os: 'linux' }), { copy: false, reveal: true, open: true, share: false });
assert.deepEqual(fileOutCaps({ phone: true, os: null }), { copy: false, reveal: false, open: false, share: true }, 'a phone has no Node: only Share');
assert.deepEqual(fileOutCaps({ phone: false, os: null }), { copy: false, reveal: false, open: false, share: false }, 'no Node and no phone: nothing');

// Only a file card gets the items (a picture copies as a picture already; a missing capability hides its item).
const desktop = fileOutCaps({ phone: false, os: 'win32' });
assert.deepEqual(fileOutMenu(desktop, 'clip.mp4'), { copy: true, reveal: true, open: true, share: false });
assert.deepEqual(fileOutMenu(desktop, 'Report.pdf'), { copy: true, reveal: true, open: true, share: false });
assert.deepEqual(fileOutMenu(desktop, 'a.png'), { copy: false, reveal: false, open: false, share: false }, 'a picture is no card');
assert.deepEqual(fileOutMenu(fileOutCaps({ phone: true, os: null }), 'song.mp3'), { copy: false, reveal: false, open: false, share: true });

// The menus: the three items come after Open in Obsidian on a desktop, Share on a phone; none with several selected.
const titles = (m: ReturnType<typeof pictureMenu>): string[] => m.map((e) => (e === '-' ? '-' : e.title));
const all = fileOutMenu(desktop, 'a.mp4');
assert.deepEqual(titles(pictureMenu(['v'], 'v', false, true, all)), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary', '-', 'Open in Obsidian', 'Copy file', 'Show in folder', 'Open in default app', 'Put into note box']);
assert.deepEqual(titles(pictureMenu(['v'], 'v', false, true)), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary', '-', 'Open in Obsidian', 'Put into note box'], 'no items asked: the menu as before');
assert.deepEqual(titles(pictureMenu(['v', 'w'], 'v', false, true, all)), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary'], 'several selected: none');
const copyItem = pictureMenu(['v'], 'v', false, false, all).find((e) => e !== '-' && e.title === 'Copy file') as { cmd?: unknown };
assert.deepEqual(copyItem.cmd, { do: 'file', key: 'copy-file', id: 'v' });
const phone = fileOutMenu(fileOutCaps({ phone: true, os: null }), 'a.mp4');
const more = pictureMoreMenu(false, 'v', { crop: false, resizable: false, intoNote: false }, phone).map((e) => (e === '-' ? '-' : e.title));
assert.deepEqual(more, ['Duplicate', 'Open in Obsidian', 'Share', 'Boundary', 'Multi-select']);
const share = pictureMoreMenu(false, 'v', { crop: false, resizable: false, intoNote: false }, phone).find((e) => e !== '-' && e.title === 'Share') as { cmd?: unknown };
assert.deepEqual(share.cmd, { do: 'file', key: 'share', id: 'v' });

// The PowerShell call: only on Windows; the path goes in the environment, never into the script text, so that a quote,
// a dollar sign, a backtick or a space in a file name cannot change what runs.
assert.equal(copyFileCommand('C:\\Vault\\a.mp4', 'darwin'), null);
assert.equal(copyFileCommand('/home/a.mp4', 'linux'), null);
for (const path of ['C:\\Vault\\a.mp4', 'C:\\My Vault\\it\'s "mine" $(calc) `x`;&.mp4', 'D:\\视频\\录屏 1.mp4']) {
  const cmd = copyFileCommand(path, 'win32')!;
  assert.equal(cmd.file, 'powershell.exe');
  assert.ok(cmd.args.includes('-STA'), 'the clipboard needs a single-threaded apartment');
  assert.ok(cmd.args.includes('-NoProfile') && cmd.args.includes('-NonInteractive'));
  assert.ok(!cmd.args.some((a) => a.includes(path)), 'the path is not in the arguments');
  assert.equal(cmd.env.FORMA_COPY_FILE, path, 'the path travels whole in the environment');
  const script = cmd.args[cmd.args.length - 1];
  assert.equal(cmd.args[cmd.args.length - 2], '-Command');
  assert.ok(script.includes('SetFileDropList') && script.includes('$env:FORMA_COPY_FILE'));
  assert.ok(!script.includes('"'), 'no double quote in the script: Node quotes the argument for Windows');
}

// The clipboard keeps the path as written: Windows' own slashes.
assert.equal(copyFileCommand('C:\\Vault\\Clips/a b.mp4', 'win32')!.env.FORMA_COPY_FILE, 'C:\\Vault\\Clips\\a b.mp4');

// Types by extension, any case; a file nobody knows is a plain stream.
assert.equal(mimeOf('Clip.MP4'), 'video/mp4');
assert.equal(mimeOf('folder/song.m4a'), 'audio/mp4');
assert.equal(mimeOf('r.pdf'), 'application/pdf');
assert.equal(mimeOf('x.unknownext'), 'application/octet-stream');
assert.equal(mimeOf('noext'), 'application/octet-stream');

// Share: asks the page's share sheet for one file and says how it went.
(async () => {
  const file = { name: 'a.mp4' } as File;
  const seen: unknown[] = [];
  assert.equal(await shareFile({ share: async (d) => { seen.push(d); } }, file), 'shared');
  assert.deepEqual(seen, [{ files: [file], title: 'a.mp4' }]);
  assert.equal(await shareFile({}, file), 'unsupported', 'no share at all');
  assert.equal(await shareFile({ share: async () => {}, canShare: () => false }, file), 'unsupported', 'the page cannot share this file');
  assert.equal(await shareFile({ share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } }, file), 'cancelled', 'the person closed the sheet');
  assert.equal(await shareFile({ share: async () => { throw new TypeError('files'); } }, file), 'unsupported');
  assert.equal(await shareFile({ share: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } }, file), 'failed');
  assert.ok(MAX_SHARE_BYTES > 0 && MAX_SHARE_BYTES <= 200 * 1024 * 1024, 'a phone cannot hold an hour of video in memory');
  console.log('file out ok');
})().catch((e) => { console.error(e); process.exit(1); });
