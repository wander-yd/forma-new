// Forma's own app on a real Windows (docs/design/standalone-app.md, A1): the installed program with its real window (WebView2),
// a folder on the real disk, a real keyboard and mouse, and beside it another program that saves the same file as the Obsidian
// plugin does (smoke/winapp-other.ts). Run by .github/workflows/app.yml: node smoke/winapp.mjs <forma-app.exe> [folder for pictures]
// It uses this computer's own folder of locks and what the app remembers: not for a computer where the app is in use.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { chromium } from 'playwright';

if (process.platform !== 'win32') throw new Error('this test is for Windows');
const [exe, shots] = process.argv.slice(2);
await build({ entryPoints: ['smoke/winapp-other.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'build/app-other.mjs', logLevel: 'warning' });
const { Other, sample, titles } = await import(pathToFileURL(path.resolve('build/app-other.mjs')).href);

const run = promisify(execFile);
const fails = [];
let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails.push(what); console.log(`  FAILED: ${what}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (f, what, ms = 10_000) => {
  let last = '';
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) try { if (await f()) { checks++; return true; } } catch (e) { last = `; ${String(e.message ?? e).split('\n')[0]}`; }
  ok(false, `${what} (waited ${ms} ms${last})`);
  return false;
};

const top = await fs.mkdtemp(path.join(os.tmpdir(), 'forma-app-'));
const folder = path.join(top, 'Notes 笔记'), at = (n) => path.join(folder, n);
const locks = path.join(process.env.LOCALAPPDATA, 'Forma', 'locks');
const remembered = path.join(process.env.APPDATA, 'forma.trial', 'folder.json');
await fs.mkdir(at('旅行'), { recursive: true });
await fs.writeFile(at('Home.forma'), sample(['A', 'B']));
await fs.writeFile(at('bad.exe'), 'not a program');
await fs.writeFile(at('旅行/Trip.forma'), sample(['T1']));
await fs.copyFile('smoke/pdf/text.pdf', at('text.pdf'));
await fs.writeFile(at('Chart.forma'), sample(['C'], ['```mermaid\nflowchart LR\n  A[Start] --> B[Finish]\n```', '![[text.pdf]]']));
await fs.mkdir(path.dirname(remembered), { recursive: true });
await fs.writeFile(remembered, JSON.stringify(folder));
const file = async (n) => new Uint8Array(await fs.readFile(at(n)));

const PORT = 9333;
let child, page, browser, blocked = [];
/** The WebView2 programs that run, and how they were started: what to look at when the window cannot be reached. */
const webviews = () => execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe' or Name='forma-app.exe'\" | ForEach-Object { $_.CommandLine }"], { encoding: 'utf8' });
async function start() {
  child = spawn(exe, [], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: 'ignore' });
  let code;
  child.gone = new Promise((r) => { child.once('exit', (c) => { code = c ?? -1; r(); }); });
  const end = Date.now() + 40_000;
  for (;;) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 5000 }); page = browser.contexts()[0]?.pages()[0]; if (page) break; } catch (e) { if (Date.now() > end) throw new Error(`${e.message}\n${webviews()}`); }
    if (code !== undefined) throw new Error(`the program ended by itself (${code})`);
    if (Date.now() > end) throw new Error('the window did not come');
    await wait(200);
  }
  page.on('pageerror', (e) => ok(false, `page error: ${e}`));
  await page.waitForFunction(() => location.host === 'tauri.localhost' && document.getElementById('app')?.childElementCount > 0);
  await page.exposeFunction('__told', (t) => { ok(false, `the app says: ${t}`); });
  await page.evaluate(() => { new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (/^Forma: save failed/.test(n.textContent)) window.__told(n.textContent); }).observe(document.body, { childList: true, subtree: true }); });
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()); });
}
/**
 * Closes the window as its X does (a word to that window), or [end]s the program, which tells every window of it, those that
 * nobody sees too, so that it can be gone before the page has saved. How long it took (ms) from when the window was
 * asked; -1 when it did not end by itself.
 */
async function close(end = false, ms = 9000) {
  let from = Date.now();
  if (end) await run('taskkill', ['/PID', String(child.pid)]);
  else {
    // (It says when it asks: PowerShell itself has taken from 1 to 8 seconds to start on GitHub's computers.)
    const { stdout } = await run('powershell', ['-NoProfile', '-Command', `$p = Get-Process -Id ${child.pid}; [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); if (-not $p.CloseMainWindow()) { exit 1 }`]);
    const asked = Number(stdout.trim());
    if (!(asked >= from)) throw new Error(`when the window was asked to close: ${stdout}`);
    console.log(`  PowerShell took ${asked - from} ms to start`);
    from = asked;
  }
  const ended = await Promise.race([child.gone.then(() => true), wait(ms).then(() => false)]), gone = Date.now();
  await browser.close().catch(() => {});
  return ended ? gone - from : -1;
}
const drawn = () => page.evaluate(() => [...document.querySelectorAll('.fw-screen:not([hidden]) g[data-id]')].map((g) => g.textContent ?? ''));
const click = async (title) => {
  const p = await page.evaluate((t) => { const r = [...document.querySelectorAll('.fw-screen:not([hidden]) g[data-id]')].find((e) => e.textContent === t)?.querySelector('rect')?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, title);
  if (!p) throw new Error(`no Node ${title} on the screen`);
  await page.mouse.click(p.x, p.y);
};
const typing = () => page.evaluate(() => { const a = document.activeElement; return !!a?.closest('.fw-screen') && (/^(INPUT|TEXTAREA)$/.test(a.tagName) || a.isContentEditable); });
/** A new Node under [parent], its title still being typed. */
const child_ = async (parent, words) => { await click(parent); await wait(450); await page.keyboard.press('Tab'); await until(typing, `a title under ${parent} is being typed`); await wait(100); await page.keyboard.type(words, { delay: 15 }); };
/** The line of the file list for a file (the list says names without their extension). */
const line = (name) => page.locator('.fw-row.fw-file', { hasText: name }).first();
const tabs = () => page.evaluate(() => [...document.querySelectorAll('.fw-tab .fw-row-text')].map((t) => t.textContent.split(' · ')[0]));
const picture = async (n) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${n}.png`) }); } };
const part = async (name, run) => { const t = Date.now(); console.log(name); try { await run(); } catch (e) { ok(false, `${name} stopped: ${e.stack ?? e}`); } console.log(`  ${((Date.now() - t) / 1000).toFixed(1)} s`); };

try {
  await start();
  await part('open and edit', async () => {
    await until(() => page.evaluate(() => document.querySelectorAll('.fw-row').length >= 5), 'the list shows every file of the folder of last time');
    // (28: the lowest title bar there is.)
    const [w, h, sw, sh] = await page.evaluate(() => [innerWidth, innerHeight, screen.availWidth, screen.availHeight]);
    console.log(`  the page is ${w} x ${h}, the screen without the taskbar ${sw} x ${sh}`);
    ok(w <= sw && h + 28 <= sh, `the window fits on the screen beside the taskbar (${w} x ${h} on ${sw} x ${sh})`);
    // The browser's own menu has Refresh in it, which would load the page anew in the middle of a word.
    await page.evaluate(() => { window.menus = []; window.addEventListener('contextmenu', (e) => queueMicrotask(() => window.menus.push(e.defaultPrevented)), true); });
    await page.locator('.fw-aside').click({ button: 'right', position: { x: 60, y: 300 } });
    await page.locator('.fw-row.fw-file').first().click({ button: 'right' });
    ok(await page.evaluate(() => window.menus.length === 2 && window.menus.every(Boolean)), 'a right-click outside the map does not open the menu of the browser');
    await page.keyboard.press('Escape');
    await line('Home').click();
    await until(async () => (await drawn()).includes('A'), 'a space opens');
    // (The map's bar keeps every press to itself.)
    await page.locator('.fw-screen:not([hidden])').getByText('New note').first().click({ button: 'right' });
    ok(await page.evaluate(() => window.menus.length === 3 && window.menus.every(Boolean)), 'nor does one on the bar of the map');
    await page.keyboard.press('Escape');
    await child_('A', 'Child');
    const box = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
    ok(box.h < 60, `the title being typed is on one line (${box.w} x ${box.h})`);
    await picture('typing');
    await page.keyboard.press('Enter');
    await until(async () => titles(await file('Home.forma')).includes('Child'), 'a Node typed in the window is in the file');
    // Chinese through an input method: letters first, then the words chosen.
    await child_('B', '');
    const cdp = await page.context().newCDPSession(page);
    for (const t of ['l', 'lv', 'lv xing']) { await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await wait(60); }
    await cdp.send('Input.insertText', { text: '旅行计划' });
    await page.keyboard.press('Enter');
    await until(async () => titles(await file('Home.forma')).includes('旅行计划'), 'Chinese typed with an input method is in the file, without its letters');
    await picture('edit');
    ok((await fs.readdir(folder)).every((n) => !n.startsWith('.')), 'no unfinished write is left in the folder');
    await until(async () => (await fs.readdir(locks)).length === 0, 'no lock is left');
  });

  await part('a change made elsewhere', async () => {
    const other = new Other(folder, locks);
    const from = Date.now();
    await other.add('Home.forma', 'Elsewhere');
    await other.settled();
    await until(async () => (await drawn()).includes('Elsewhere'), 'it shows in the window');
    console.log(`  after ${Date.now() - from} ms`);
    other.close();
  });

  await part('two programs save the same file at once', async () => {
    const other = new Other(folder, locks), theirs = [], mine = [];
    let on = true;
    const busy = (async () => { for (let i = 0; on && i < 200; i++) { theirs.push(`Other${i}`); await other.add('Home.forma', `Other${i}`); await wait(120 + (i * 37) % 160); } })();
    // One after the other with the keyboard only: the map grows all the time, so a Node may be under a bar when it is clicked.
    for (let i = 0; i < 12; i++) {
      mine.push(`Mine${i}`);
      if (i === 0) await child_('A', 'Mine0');
      else { await page.keyboard.press('Enter'); await until(typing, `the title of Mine${i} is being typed`); await wait(100); await page.keyboard.type(`Mine${i}`, { delay: 15 }); }
      await page.keyboard.press('Enter');
      await wait(150);
    }
    on = false;
    await busy;
    await other.settled();
    const all = [...theirs, ...mine, 'Child', '旅行计划', 'Elsewhere'];
    const missing = async (have) => { const h = new Set(await have()); return all.filter((w) => !h.has(w)); };
    await until(async () => (await missing(async () => titles(await file('Home.forma')))).length === 0, 'every change of both is in the file', 20_000);
    await wait(1500); // (and it stays so)
    ok((await missing(async () => titles(await file('Home.forma')))).length === 0, `still in the file: missing ${await missing(async () => titles(await file('Home.forma')))}`);
    // (Only what is near the screen is drawn: further away, all of it is.)
    await page.mouse.move(640, 420);
    await page.keyboard.down('Control');
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 120); await wait(60); }
    await page.keyboard.up('Control');
    await until(async () => (await missing(drawn)).length === 0, 'all of them are in the window').then(async (y) => y || console.log(`  missing ${await missing(drawn)}`));
    ok((await missing(() => other.titles('Home.forma'))).length === 0, `all in the other program: missing ${await missing(() => other.titles('Home.forma'))}`);
    const copies = (await fs.readdir(folder)).filter((n) => n.includes('conflict'));
    console.log(`  ${theirs.length} changes there, ${mine.length} here; copies beside the file: ${copies.length}; it said: ${other.told.length}`);
    ok(copies.length === 0, `no copies: ${copies}`);
    await until(async () => (await fs.readdir(locks)).length === 0, 'no lock is left');
    other.close();
    await picture('two-programs');
  });

  await part('diagrams and PDFs', async () => {
    await line('Chart').click();
    await until(() => page.evaluate(() => !!document.querySelector('.fw-screen .fn-diagram > svg')), 'a flowchart is drawn');
    await until(() => page.evaluate(() => [...document.querySelectorAll('.fw-screen img, .fw-screen image, .fw-screen canvas')].length > 0), 'a page of a PDF is drawn', 20_000);
    await picture('chart-pdf');
  });

  // The window's own keys reach the page in a real window (A2): none of them is taken by the browser inside.
  await part('tabs and keys', async () => {
    await line('Home').click({ button: 'middle' });
    await until(async () => (await tabs()).join() === 'Chart,Home', 'a middle click opens a second tab');
    await page.keyboard.press('Control+w');
    await until(async () => (await tabs()).join() === 'Chart', 'Ctrl+W closes the tab, not the window');
    await page.keyboard.press('Control+t');
    await until(async () => (await tabs()).length === 2, 'Ctrl+T opens a tab');
    await page.keyboard.press('Control+w');
    await page.keyboard.press('Control+o');
    await until(() => page.evaluate(() => !!document.querySelector('.forma-quick input')), 'Ctrl+O opens Quick switch');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+p');
    await until(() => page.evaluate(() => !!document.querySelector('.fw-palette input')), 'Ctrl+P opens the commands, not a print window');
    await page.keyboard.press('Escape');
    await picture('list-and-tabs');
  });

  // Files renamed and moved on the real disk (A3b), while the other program writes a note that links to them.
  await part('files renamed and moved', async () => {
    const says = (n) => fs.readFile(at(n), 'utf8').catch(() => ''), there = (n) => existsSync(at(n));
    const folderLine = (name) => page.locator('.fw-row.fw-folder', { hasText: name }).first();
    await fs.writeFile(at('Links.md'), 'To [[./旅行/Trip.forma]].');
    await until(() => line('Links').count(), 'the new note is in the list');
    await line('Chart').click();
    await page.keyboard.press('Escape');
    await line('Chart').click({ button: 'right' });
    await page.click('.fw-menu-item:has-text("Rename")');
    await until(() => page.evaluate(() => document.activeElement?.classList.contains('fw-name')), 'the name is typed in its line');
    await page.keyboard.type('圖 Chart');
    await page.keyboard.press('Enter');
    await until(() => there('圖 Chart.forma') && !there('Chart.forma'), 'the open file has its new name on the disk');
    await until(async () => (await tabs()).some((t) => t.startsWith('圖 Chart')), 'its tab too');
    await child_('C', 'After');
    await page.keyboard.press('Enter');
    await until(async () => titles(await file('圖 Chart.forma')).includes('After'), 'what is typed then is in the file under its new name');
    ok(!there('Chart.forma'), 'and the old one is not made again');
    // A folder with a file in it, into another folder; then back.
    await fs.mkdir(at('Archive'));
    await until(() => folderLine('Archive').count(), 'the new folder is in the list');
    await folderLine('旅行').click();
    await page.keyboard.press('Control+x');
    await folderLine('Archive').click();
    await page.keyboard.press('Control+v');
    await until(() => there('Archive/旅行/Trip.forma') && !there('旅行'), 'a folder is moved with what is in it');
    await until(async () => (await says('Links.md')) === 'To [[Archive/旅行/Trip.forma]].', 'the link in a note follows');
    await picture('moved');
    await page.locator('.fw-toast button').click();
    await until(() => there('旅行/Trip.forma') && !there('Archive/旅行'), 'Undo puts it back');
    await until(async () => (await says('Links.md')) === 'To [[./旅行/Trip.forma]].', 'and the link');
    // A file that another program holds open stays, and that is said.
    const held = spawn('powershell', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${at('text.pdf')}', 'Open', 'Read', 'None'); 'held'; Start-Sleep 60`]);
    await new Promise((r) => { held.stdout.once('data', r); });
    await line('text').click({ button: 'right' }); // (it is not one of those selected: the menu is for it alone)
    await page.locator('.fw-menu-item', { hasText: 'Rename' }).click();
    await until(() => page.evaluate(() => document.activeElement?.classList.contains('fw-name')), 'the name of the PDF is typed');
    await page.keyboard.type('other');
    await page.keyboard.press('Enter');
    await until(() => page.evaluate(() => /text\.pdf stayed where it was/.test(document.querySelector('.fw-ask')?.textContent ?? '')), 'a file that is held open stays, and that is said');
    await page.keyboard.press('Escape');
    held.kill();
    ok(there('text.pdf') && !there('other.pdf'), 'it is where it was');
    ok((await fs.readdir(folder)).every((n) => !n.startsWith('.')), 'nothing unfinished is left in the folder');
    await until(async () => (await fs.readdir(locks)).length === 0, 'no lock is left');
    await fs.rmdir(at('Archive')); // (the folder as the next parts look for it: the only one, closed)
    await until(async () => (await folderLine('Archive').count()) === 0, 'the list lets go of a folder that went');
    await folderLine('旅行').click();
  });

  // Files copied, deleted and taken back on the real disk (A3c), and the computer's own recycle bin.
  await part('files copied and deleted', async () => {
    const says = (n) => fs.readFile(at(n), 'utf8').catch(() => ''), there = (n) => existsSync(at(n));
    const menu = async (name, item) => { await line(name).click({ button: 'right' }); await page.locator('.fw-menu-item', { hasText: item }).click(); };
    const said = (words) => until(() => page.evaluate((w) => [...document.querySelectorAll('.fw-toast.is-shown')].some((t) => t.textContent.includes(w)), words), `it says "${words}"`);
    const binned = () => run('powershell', ['-NoProfile', '-Command', "[Console]::OutputEncoding = [Text.Encoding]::UTF8; (New-Object -ComObject Shell.Application).Namespace(10).Items() | ForEach-Object { $_.Name }"], { encoding: 'utf8' }).then((r) => r.stdout);
    await fs.writeFile(at('回收 me.md'), 'bin');
    await until(() => line('回收 me').count(), 'the note is in the list');
    await menu('回收 me', 'Copy to');
    await page.keyboard.type('旅行');
    await page.keyboard.press('Enter');
    await until(async () => (await says('旅行/回收 me.md')) === 'bin' && there('回收 me.md'), 'a copy is in the other folder');
    await page.locator('.fw-toast button').click();
    await until(() => !there('旅行/回收 me.md') && there('回收 me.md') && there('.trash/回收 me.md'), 'Undo puts the copy in .trash');
    // As Obsidian has it from the start: the computer's recycle bin, asked first.
    await menu('回收 me', 'Delete');
    await until(() => page.evaluate(() => /recycle bin of this computer/.test(document.querySelector('.fw-ask')?.textContent ?? '')), 'it asks, and says where it goes');
    await page.locator('.fw-ask button', { hasText: 'Delete' }).click();
    await until(() => !there('回收 me.md'), 'the file went');
    await said('Deleted 回收 me.md');
    const bin = await binned();
    ok(/回收 me/.test(bin), `it is in the computer's recycle bin: ${bin.split(/\r?\n/).filter(Boolean).slice(0, 8).join(', ')}`);
    // To .trash: an open space with what was just typed, and back.
    await fs.mkdir(at('.obsidian'));
    await fs.writeFile(at('.obsidian/app.json'), '{"trashOption":"local","promptDelete":false}');
    await line('Home').click();
    await until(async () => (await drawn()).includes('A'), 'a space is open');
    await child_('A', 'Before it went');
    await line('Home').click({ button: 'right' });
    await page.locator('.fw-menu-item', { hasText: 'Delete' }).click();
    await until(() => !there('Home.forma') && there('.trash/Home.forma'), 'an open space goes to .trash');
    await until(async () => !(await tabs()).some((t) => t.startsWith('Home')), 'its tab is closed');
    await picture('deleted');
    await wait(1500);
    ok(!there('Home.forma'), 'a late save does not make it again');
    await page.locator('.fw-toast button').click();
    await until(async () => titles(await file('Home.forma')).includes('Before it went'), 'Undo brings it back, with what was being typed');
    // A folder that another program has a file of open: nothing of it goes.
    const held = spawn('powershell', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${at('旅行/Trip.forma')}', 'Open', 'Read', 'None'); 'held'; Start-Sleep 60`]);
    await new Promise((r) => { held.stdout.once('data', r); });
    await page.locator('.fw-row.fw-folder', { hasText: '旅行' }).first().click({ button: 'right' });
    await page.locator('.fw-menu-item', { hasText: 'Delete' }).click();
    await page.locator('.fw-ask button', { hasText: 'Delete' }).click();
    await until(() => page.evaluate(() => /旅行 was not deleted/.test(document.querySelector('.fw-ask')?.textContent ?? '')), 'a folder with a file held open stays, and that is said');
    await page.keyboard.press('Escape');
    held.kill();
    ok(there('旅行/Trip.forma'), 'with everything in it');
    await until(async () => (await fs.readdir(locks)).length === 0, 'no lock is left');
    await fs.rm(at('.obsidian'), { recursive: true });
    await fs.rm(at('.trash'), { recursive: true });
  });

  // Files dropped from elsewhere on the disk, the computer's own clipboard, a web page's title, a picture back from .trash (A3d).
  await part('files from outside', async () => {
    const says = (n) => fs.readFile(at(n), 'utf8').catch(() => ''), there = (n) => existsSync(at(n));
    const said = (words) => until(() => page.evaluate((w) => [...document.querySelectorAll('.fw-toast.is-shown')].some((t) => t.textContent.includes(w)), words), `it says "${words}"`);
    const powershell = (c) => run('powershell', ['-NoProfile', '-STA', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${c}`], { encoding: 'utf8' }).then((r) => r.stdout.trim());
    const out = path.join(top, 'Elsewhere');
    await fs.mkdir(path.join(out, 'Photos 相片'), { recursive: true });
    await fs.writeFile(path.join(out, 'Photos 相片/a.txt'), 'a');
    await fs.writeFile(path.join(out, 'Trip.forma'), await fs.readFile(at('旅行/Trip.forma')));
    const b = await page.locator('.fw-row.fw-folder', { hasText: '旅行' }).first().boundingBox();
    const cdp = await page.context().newCDPSession(page);
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: b.x + b.width / 2, y: b.y + b.height / 2, data: { items: [], files: ['Photos 相片', 'Trip.forma'].map((n) => path.join(out, n)), dragOperationsMask: 1 } });
    await until(async () => (await says('旅行/Photos 相片/a.txt')) === 'a' && there('旅行/Trip 1.forma'), 'what was dropped is on the disk, over nothing');
    await said('to 旅行');
    ok(titles(await file('旅行/Trip 1.forma')).includes('T1'), 'the space that was dropped reads');
    await page.locator('.fw-toast button').click();
    await until(() => !there('旅行/Photos 相片') && !there('旅行/Trip 1.forma') && there('旅行/Trip.forma'), 'Undo takes only the copies away');

    // Copy file: another program can paste it.
    await line('text').click({ button: 'right' });
    await page.locator('.fw-menu-item', { hasText: /^Copy file$/ }).click();
    await said('Copied text.pdf');
    const clip = await powershell('(Get-Clipboard -Format FileDropList).FullName');
    // (The clipboard has the whole path; the one of the test's folder can be short, with ~1 in it.)
    ok(clip !== '' && (await fs.realpath(clip)) === (await fs.realpath(at('text.pdf'))), `the file is on the computer's clipboard: ${clip}`);

    // A web address, pasted: its page is asked for its title (over the computer's own certificates).
    await line('Home').click();
    await until(async () => (await drawn()).includes('A'), 'a space is open');
    await powershell("Set-Clipboard 'https://example.com'");
    await child_('A', 'see ');
    await page.keyboard.press('Control+v');
    await until(() => page.evaluate(() => document.activeElement?.textContent.includes('Example Domain')), 'a pasted address shows its title', 20_000);
    await page.keyboard.press('Enter');
    await until(async () => titles(await file('Home.forma')).some((t) => t.includes('[Example Domain](https://example.com)')), 'and is saved so');

    // A picture that a space shows, put in .trash by another program: said, and back.
    await fs.mkdir(at('.trash'), { recursive: true });
    await fs.rename(at('text.pdf'), at('.trash/text.pdf'));
    await said('text.pdf was deleted, but');
    await page.locator('.fw-toast button', { hasText: 'Put back' }).click();
    await until(() => there('text.pdf'), 'what another program deleted is back');
    await picture('from-outside');
    await until(async () => (await fs.readdir(locks)).length === 0, 'no lock is left');
    await fs.rm(at('.trash'), { recursive: true });
  });

  await part('what the page cannot do', async () => {
    const said = await page.evaluate(async () => {
      const t = window.__TAURI__.core, out = {};
      const id = Object.keys(localStorage).map((k) => /^forma-web:([0-9a-f]{12}):/.exec(k)?.[1]).find(Boolean);
      const ask = async (name, f) => { out[name] = await f().then(() => 'done', (e) => `no: ${e}`); };
      const write = (path) => t.invoke('write', new Uint8Array([1]), { headers: { folder: id, path: encodeURIComponent(path) } });
      out.id = id ?? `none in ${Object.keys(localStorage)}`;
      await ask('a file it may write', () => write('page.txt'));
      await ask('opening a program', () => t.invoke('open_file', { folder: id, path: 'bad.exe' }));
      await ask('a web page on this computer', () => t.invoke('web_page', { url: 'http://127.0.0.1:9333/json', head: false }));
      await ask('showing a file above', () => t.invoke('show_file', { folder: id, path: '../secret.txt' }));
      await ask('a file above', () => t.invoke('read', { folder: id, path: '../secret.txt' }));
      await ask('a file by its drive', () => t.invoke('read', { folder: id, path: 'C:/Windows/win.ini' }));
      await ask('a plugin of Obsidian', () => write('.obsidian/plugins/x/main.js'));
      await ask('another folder', () => t.invoke('read', { folder: 'c:/windows', path: 'win.ini' }));
      await ask('the web', () => fetch('https://example.com/'));
      await ask('a window of its own', async () => { if (!window.open('about:blank')) throw new Error('none'); });
      await ask('closing without a press', async () => { await t.invoke('plugin:window|destroy', { label: 'main' }); });
      return out;
    });
    console.log(`  ${JSON.stringify(said)}`);
    for (const [k, v] of Object.entries(said)) if (k !== 'id') ok(k === 'a file it may write' ? v === 'done' : v.startsWith('no'), `${k}: ${v}`);
    ok(!existsSync(at('.obsidian')), 'nothing was made for Obsidian');
    blocked = blocked.filter((b) => !b.includes('example.com'));
    ok(blocked.length === 0, `the page's own rules stopped something it needs: ${blocked[0]}`);
  });

  await part('closing in the middle of a word', async () => {
    await page.locator('.fw-folder').click();
    await line('Trip').click();
    await until(async () => (await drawn()).includes('T1'), 'a space in a folder');
    // The quick way from the page to the program is shut: Tauri goes on by its slower one, and everything is saved all the same.
    await page.evaluate(() => { window.fetch = () => Promise.reject(new Error('shut')); });
    await child_('T1', 'Last words');
    const ms = await close();
    console.log(`  after ${ms} ms`);
    ok(ms >= 0 && ms < 5000, `the window closes by itself, soon (${ms} ms)`);
    const kept = titles(await file('旅行/Trip.forma'));
    ok(kept.includes('Last words'), `the words being typed are in the file: ${kept}`);
    ok((await fs.readdir(locks)).length === 0, 'no lock is left');
  });

  await part('started again', async () => {
    await start();
    await until(async () => (await drawn()).includes('Last words'), 'the same space is open again', 20_000);
    const second = spawn(exe, [], { stdio: 'ignore' });
    ok(await Promise.race([new Promise((r) => { second.once('exit', () => r(true)); }), wait(8000).then(() => false)]), 'a second start ends at once: there is one window');
    await page.locator('.fw-timing-btn').click();
    const text = await page.locator('.fw-timing pre').textContent();
    console.log(text.split('\n').map((l) => `  ${l}`).join('\n'));
    ok(/^load \d+/m.test(text), 'how long the start took is told');
    await picture('started-again');
    await child_('T1', 'Ended words');
    ok((await close(true)) >= 0, 'it ends when it is told to');
  });

  await part('after an end that did not wait', async () => {
    await start();
    await until(async () => (await drawn()).includes('Ended words'), 'the words typed then are there again', 20_000);
    await until(async () => titles(await file('旅行/Trip.forma')).includes('Ended words'), 'and in the file');
    await child_('T1', 'Good night');
    ok((await close()) >= 0, 'and it closes');
    ok(titles(await file('旅行/Trip.forma')).includes('Good night'), 'with the words being typed in the file');
  });
} catch (e) {
  ok(false, `stopped: ${e.stack ?? e}`);
} finally {
  if (child && child.exitCode === null) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch { /* it is gone */ } }
}
await wait(500);
await fs.rm(top, { recursive: true, force: true }).catch(() => {});
await fs.rm(remembered, { force: true });
if (fails.length) { console.log(`\n${fails.length} of ${checks} checks failed:\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`\nok - Forma's own app on Windows: ${checks} checks`);
process.exit(0);
