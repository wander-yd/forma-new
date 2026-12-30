// Web version smoke test (docs/design/web-shell.md, W1): the real web app (web/shell.ts) in Chromium, over the browser's own private
// folder (OPFS: the same handle API as a folder the person picks; Playwright cannot use the system's folder picker). Real mouse and
// touch input. It checks: open a folder, open a space, edit it and have it saved, reload and be back where it was, the right-click
// menu, a Syncthing conflict copy merged and removed, a half-written file refused with the last good version offered, a link into a
// folder not looked at yet, an unedited space saved with the same content, and a phone-sized page with touch.
// Run with `node smoke/web.mjs` (npm run smoke runs it). PLAYWRIGHT_CHROMIUM=<path> uses a Chromium already on the machine.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { launch, phoneOptions } from './engine.mjs';
import { copyPdfJs } from '../web/pdf-files.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'build', 'smoke-web');
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'web.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(out, 'web.js'), logLevel: 'warning' });
copyFileSync(join(here, 'web.html'), join(out, 'index.html'));
copyFileSync(join(here, '..', 'web', 'web.css'), join(out, 'web.css'));
copyFileSync(join(here, '..', 'styles.css'), join(out, 'styles.css'));
copyFileSync(join(here, '..', 'node_modules', 'pele', 'dist', 'pele.global.js'), join(out, 'diagrams.js'));
copyPdfJs(out);
// OPFS needs a secure context: http://localhost is one, file:// is not.
const server = createServer((req, res) => {
  const name = (req.url ?? '/').split('?')[0];
  const file = name === '/' ? 'index.html' : name.slice(1);
  try {
    const body = readFileSync(join(out, file));
    res.writeHead(200, { 'content-type': /\.m?js$/.test(file) ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://localhost:${server.address().port}/`;

const browser = await launch();
const fails = [];
let checks = 0;
const same = (got, want, what) => { checks++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fails.push(`${what}\n    got:  ${g}\n    want: ${w}`); };
const ok = (cond, what) => { checks++; if (!cond) fails.push(what); };
// Playwright's headless Chromium in CI ends its process when a page reads a stored folder handle back (see smoke/web.ts): there the shell's
// memory is a stand-in. Everywhere else it is the real IndexedDB.
const standIn = !!process.env.CI;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Waits until [f] (run in the page) is truthy; the test fails (not hangs) after [ms]. [f] may be async. It is polled from here and
 * its result awaited (page.evaluate): Playwright's waitForFunction does not wait for a Promise, so an async [f] ended the wait after
 * one read and the test looked at a file that was still being written.
 */
const until = async (page, f, arg, what, ms = 8000) => {
  const end = Date.now() + ms;
  let last = '';
  for (;;) {
    // Each read is raced against the time left, so a check that never settles fails here instead of hanging the run.
    try { if (await Promise.race([page.evaluate(f, arg), wait(Math.max(1, end - Date.now())).then(() => false)])) return true; } catch (e) { last = String(e.message ?? e).split('\n')[0]; /* a reload in between is normal: ask again */ }
    if (Date.now() >= end) break;
    await wait(50);
  }
  fails.push(`${what} (waited ${ms} ms${last ? `; last error: ${last}` : ''})`); checks++; return false;
};
// SMOKE_SLOW_WRITE=<ms> makes every file write in the page take that long to finish, so a test that reads the file too early fails here
// as it did (rarely) on a slow CI machine. Unset: writes are as fast as the browser makes them.
const slowWrite = Number(process.env.SMOKE_SLOW_WRITE) || 0;

async function open(mobile, slow = slowWrite) {
  const page = await browser.newPage(mobile ? phoneOptions() : { viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => fails.push(`${mobile ? 'phone' : 'desktop'} page error: ${e}`));
  page.on('crash', () => fails.push(`${mobile ? 'phone' : 'desktop'} page crashed`));
  if (slow) await page.addInitScript((ms) => { if (typeof FileSystemWritableFileStream === 'undefined') return; const close = FileSystemWritableFileStream.prototype.close; FileSystemWritableFileStream.prototype.close = async function (...a) { await new Promise((r) => setTimeout(r, ms)); return close.apply(this, a); }; }, slow);
  await page.goto(url);
  await page.waitForFunction(() => 'web' in window);
  await page.evaluate(() => web.clear());
  return page;
}
/** Waits until a title is being typed (a text box or editor with the focus inside the map), so typing is not lost to a slow machine. */
const editorOpen = async (page) => { await until(page, () => { const a = document.activeElement; return !!a && !!a.closest('.fw-screen') && /^(INPUT|TEXTAREA)$/.test(a.tagName) || a?.isContentEditable; }, null, 'a title is being typed'); await wait(100); };
const treeOf = (page, path) => page.evaluate(async (p) => { const b = await web.get(p); return b ? web.tree(b) : null; }, path);
let stepNo = 0;
/** Prints where the run is (so a crash in CI shows after which step). */
const step = (what) => console.log(`  step ${++stepNo}: ${what}`);
const part = async (name, run) => {
  if (process.env.PART && !name.toLowerCase().includes(process.env.PART.toLowerCase())) return;
  const t0 = Date.now();
  try { await run(); } catch (e) { fails.push(`${name} stopped: ${e.message.split('\n')[0]}`); }
  console.log(`  part ${name}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
};

// ================================================================ desktop
await part('web desktop', async () => {
  const page = await open(false);
  await page.evaluate(() => web.put('Home.forma', web.sample(['A', 'B'])).then(() => web.put('notes/Trip.forma', web.sample(['T1']))));
  await page.evaluate((s) => web.start(false, s), standIn);
  ok(await page.locator('.fw-empty').isVisible(), 'desktop: no folder yet, the page says to open one');
  ok(/Trial/.test(await page.locator('.fw-version').textContent()), 'desktop: the page says it is a trial, with the version');
  await page.click('.fw-open-btn'); // (the picker is the browser's private folder here)
  await until(page, () => document.querySelectorAll('.fw-row').length >= 3, null, 'desktop: the list shows the folder');
  same(await page.locator('.fw-row-text').allTextContents(), ['New Forma space', 'New mind map', 'notes', 'Home.forma'], 'desktop: the list: new space, new mind map, folders, then files');
  await page.click('.fw-row.fw-file');
  await until(page, () => web.drawn().includes('A') && web.drawn().includes('B'), null, 'desktop: the space is drawn');
  same(await page.evaluate(() => web.drawn().sort()), ['A', 'B', 'Central'], 'desktop: the space shows its Nodes');
  ok(await page.evaluate(() => !document.querySelector('.fw-app').classList.contains('fw-list-open')), 'desktop: the list gives way... (stays visible on a wide page)', true);

  // ---- type a new Node with the real keyboard: it is saved to the file ----
  let p = await page.evaluate(() => web.point('A'));
  await page.mouse.click(p.x, p.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('Child');
  await page.keyboard.press('Enter');
  await until(page, async () => { const b = await web.get('Home.forma'); return b && web.tree(b).includes('(Child)'); }, null, 'desktop: a Node typed on the map reaches the file'); // not the new Node's first title (Child Node), saved before it is typed
  same(await treeOf(page, 'Home.forma'), 'Central(A(Child),B)', 'desktop: the saved file has the new Node under A');

  // ---- the right-click menu (our own) ----
  p = await page.evaluate(() => web.point('B'));
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await until(page, () => document.querySelector('.fw-menu'), null, 'desktop: right-click opens the menu');
  const titles = await page.locator('.fw-menu .fw-menu-title').allTextContents();
  ok(titles.includes('Copy link') && titles.includes('More'), `desktop: the menu offers Copy link and More (${titles.join(', ')})`);
  ok(await page.locator('.fw-menu .fw-menu-icon svg').count() > 3, 'desktop: the menu lines have icons');
  const withSub = page.locator('.fw-menu-item', { has: page.locator('.fw-menu-more') }).first();
  await withSub.hover();
  await until(page, () => document.querySelectorAll('.fw-menu').length === 2, null, 'desktop: resting on a line with a sub menu opens it');
  await page.keyboard.press('Escape');
  await until(page, () => !document.querySelector('.fw-menu'), null, 'desktop: Esc closes the menu and its sub menus');

  // ---- a reload: the folder and the file are remembered ----
  step('reload');
  await page.reload();
  await page.waitForFunction(() => 'web' in window);
  step('start after reload');
  await page.evaluate((s) => web.start(false, s), standIn);
  step('started');
  await until(page, () => web.drawn().includes('Child'), null, 'desktop: after a reload the same space is open again, with the edit');

  // ---- Syncthing's conflict copy of the open file: merged, and removed ----
  await page.evaluate(async () => { const b = await web.get('Home.forma'); await web.put('Home.sync-conflict-20261216-101010-ABCDEFG.forma', web.withChild(b, 'FromPhone')); });
  await page.evaluate(() => web.poll());
  await until(page, () => web.drawn().includes('FromPhone'), null, 'desktop: a conflict copy next to the open file is merged into the map');
  await until(page, async () => !(await web.exists('Home.sync-conflict-20261216-101010-ABCDEFG.forma')), null, 'desktop: the merged copy is removed from the folder');

  // ---- a change made elsewhere to the file itself ----
  await page.evaluate(async () => { const b = await web.get('Home.forma'); await web.put('Home.forma', web.withChild(b, 'Elsewhere')); });
  await page.evaluate(() => web.poll());
  await until(page, () => web.drawn().includes('Elsewhere'), null, 'desktop: a file changed elsewhere is read in');

  // ---- a half-written file is not opened, and the last good version comes back ----
  await page.evaluate(async () => { const b = await web.get('Home.forma'); await web.put('Home.forma', b.slice(0, 40)); });
  await page.evaluate(() => web.open('notes/Trip.forma'));
  await until(page, () => web.drawn().includes('T1'), null, 'desktop: another space opens');
  await page.evaluate(() => web.open('Home.forma'));
  await until(page, () => document.querySelector('.fw-damaged'), null, 'desktop: a file that does not read is not opened');
  ok(/cannot be read/.test(await page.locator('.fw-damaged').textContent()), 'desktop: the page says it cannot be read');
  await until(page, () => document.querySelector('.fw-restore-btn'), null, 'desktop: the last version this device kept is offered');
  await page.click('.fw-restore-btn');
  await until(page, () => web.drawn().includes('Child'), null, 'desktop: restoring brings the space back');
  ok((await page.evaluate(() => web.names())).some((n) => n.startsWith('Home.forma.damaged-')), 'desktop: the damaged file was kept beside it');

  // ---- words still being typed in a note box are saved when the page goes to the background (a phone switching apps) ----
  await page.mouse.dblclick(800, 650); // a new note box on blank space (not under the page list, which stands at the right edge)
  await editorOpen(page);
  await page.keyboard.type('Unsent words');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await until(page, async () => { const b = await web.get('Home.forma'); return b && web.notes(b).some((n) => n.includes('Unsent words')); }, null, 'desktop: words being typed in a note box reach the file when the page is hidden');
  await page.keyboard.press('Escape');

  // ---- two spaces asked for at once: the last one asked is the one shown ----
  await page.evaluate(() => { void web.open('Home.forma'); return web.open('notes/Trip.forma'); });
  await until(page, () => web.drawn().includes('T1'), null, 'desktop: the later of two quick opens is shown');
  await wait(300);
  ok(await page.evaluate(() => !web.drawn().includes('Child') && document.querySelector('.fw-title').textContent.includes('notes/Trip.forma')), 'desktop: and the earlier one does not take the screen back');

  // ---- a link to a file in a folder that was never listed ----
  await page.evaluate(() => web.put('deep/er/Target.forma', web.sample(['Goal'])).then(() => web.put('Links.forma', web.sampleWithNote('Go to [[Target]] now'))));
  await page.evaluate(() => web.open('Links.forma'));
  await until(page, () => document.querySelector('a.fn-a'), null, 'desktop: a note with a link is drawn');
  await page.locator('a.fn-a').first().click();
  await until(page, () => web.drawn().includes('Goal'), null, 'desktop: a link to a file in a folder never listed opens that space');

  // ---- an unedited space is saved with the same content (the sizes are measured here, not saved) ----
  await page.evaluate(() => web.put('Plugin.forma', web.sample(['One', 'Two'])));
  const before = await page.evaluate(async () => web.sheets(await web.get('Plugin.forma')));
  await page.evaluate(() => web.open('Plugin.forma'));
  await until(page, () => web.drawn().includes('Two'), null, 'desktop: the sample opens');
  p = await page.evaluate(() => web.point('One'));
  await page.mouse.click(p.x, p.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('x');
  await page.keyboard.press('Enter');
  await wait(450);
  const chain = await page.evaluate(async () => web.saves(await web.get('Plugin.forma')));
  await page.keyboard.press('Control+z'); // the typed title, then the new Node
  await wait(450);
  await page.keyboard.press('Control+z');
  await until(page, async () => { const b = await web.get('Plugin.forma'); return b && web.tree(b) === 'Central(One,Two)'; }, null, `desktop: an edit and its undo are both saved (the file has ${await treeOf(page, 'Plugin.forma')}, the page shows ${(await page.evaluate(() => web.drawn())).join(',')})`);
  ok(await page.evaluate(async (n) => web.saves(await web.get('Plugin.forma')) > n, chain), 'desktop: the file was written again (so the next check means something)');
  same(await page.evaluate(async () => web.sheets(await web.get('Plugin.forma'))), before, 'desktop: after an edit and its undo the saved content is what it was');

  // ---- a folder of many pictures: opening a space beside them does not look at each one (blind spot 5) ----
  await page.evaluate(async () => {
    const png = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < 150; i++) await web.put(`Many/pic${i}.png`, png);
    await web.put('Many/Many.forma', web.sample(['Beside']));
    web.countLooks();
  });
  await page.evaluate(() => web.open('Many/Many.forma'));
  await until(page, () => web.drawn().includes('Beside'), null, 'desktop: a space in a folder of many pictures opens');
  await wait(300);
  const looks = await page.evaluate(() => web.looks());
  ok(looks < 40, `desktop: opening it looked at ${looks} files, not one for each of its 150 pictures`);

  // ---- the timing panel (the numbers of the trial, as text to copy) ----
  await page.click('.fw-timing-btn');
  await until(page, () => document.querySelector('.fw-timing pre'), null, 'desktop: the Timing button opens the panel');
  const text = await page.locator('.fw-timing pre').textContent();
  ok(/^Forma web /.test(text), `desktop: the panel starts with the version (${text.split('\n')[0]})`);
  ok(/\nopen \d+(, \d+)* ms, median \d+(\.5)? ms/.test(text), `desktop: opening a space was timed (${text})`);
  ok(/\nload \d+/.test(text), `desktop: the start of the page to the first space was timed (${text})`);
  ok(/\nfolder \d+/.test(text), `desktop: the folder being listed was timed (${text})`);
  await page.click('.fw-timing .fw-btn:has-text("Clear")');
  ok(/open: none yet/.test(await page.locator('.fw-timing pre').textContent()), 'desktop: Clear empties the numbers');
  await page.click('.fw-timing .fw-btn:has-text("Close")');
  ok(await page.locator('.fw-timing').count() === 0, 'desktop: Close closes the panel');
  await page.close();
});

// ================================================================ on a computer, right after a space is opened (found by using Forma's own app)
await part('web on a computer: keys, search, menu, PDF', async () => {
  const page = await open(false);
  await page.evaluate(([b]) => web.put('Home.forma', web.sample(['A', 'B'])).then(() => web.put('text.pdf', b)).then(() => web.put('Read.forma', web.sampleWithFile('![[text.pdf]]'))).then(() => web.put('Words.forma', web.sampleWithNote('Read this\n![[text.pdf]]'))), [[...readFileSync(join(here, 'pdf', 'text.pdf'))]]);
  await page.evaluate((s) => web.start(false, s), standIn);
  await page.click('.fw-open-btn');

  // ---- the keys are the map's as soon as a space is there, with no press on the map first ----
  const searchOpens = async (what) => {
    await page.keyboard.press('Control+f');
    await until(page, () => document.activeElement?.closest('.forma-search'), null, `desktop: Ctrl+F opens the search ${what}`, 2000);
  };
  await page.click('.fw-row.fw-file:has-text("Home.forma")');
  await until(page, () => web.drawn().includes('A'), null, 'desktop: a space picked in the list opens');
  await searchOpens('right after a space was picked in the list');
  const wide = await page.evaluate(() => { const m = document.querySelector('.forma-dialog .modal'); return m && [m.scrollWidth, m.clientWidth]; });
  ok(wide && wide[0] <= wide[1], `desktop: the search box does not scroll sideways (${wide})`);
  await page.keyboard.press('Escape');
  await until(page, () => !document.querySelector('.forma-search'), null, 'desktop: Esc closes the search');
  await page.click('.fw-new-map');
  await until(page, () => web.drawn().includes('Central Node'), null, 'desktop: New mind map opens a new one');
  await searchOpens('right after New mind map');
  await page.keyboard.press('Escape');
  await page.evaluate(() => web.open('Home.forma'));
  await until(page, () => web.drawn().includes('A'), null, 'desktop: the first space is back');

  // ---- every line of the menu of the space that has a picture in Obsidian has one here ----
  await page.mouse.click(700, 650, { button: 'right' });
  await until(page, () => document.querySelector('.fw-menu'), null, 'desktop: right-click on the space opens its menu');
  ok(await page.locator('.fw-menu-item', { hasText: 'New flowchart' }).locator('.fw-menu-icon svg').count() === 1, 'desktop: New flowchart has its icon');
  await page.keyboard.press('Escape');

  // ---- a space opens where it was looked at last ----
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 90);
  await wait(900);
  const was = await page.evaluate(() => web.point('A'));
  await page.reload();
  await page.waitForFunction(() => 'web' in window);
  await page.evaluate((s) => web.start(false, s), standIn);
  await until(page, () => web.drawn().includes('A'), null, 'desktop: the space is open again after a reload');
  await until(page, (p) => { const q = web.point('A'); return q && Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2; }, was, `desktop: it is where it was looked at last (${JSON.stringify(was)})`, 2000);

  // ---- nothing else here reads a PDF: a double click on its card opens it full screen ----
  await page.click('.fw-row.fw-file:has-text("Read.forma")');
  const card = page.locator('.fw-screen g[data-id="file1"]');
  await card.waitFor();
  await wait(300);
  const box = await card.boundingBox();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await until(page, () => document.querySelector('[data-pdf-read] .fn-reader-area > img')?.dataset.page === '1', null, "desktop: a double click on a PDF's card reads it full screen", 20000);
  await page.locator('[data-pdf-read] [data-read="close"]').click();
  await until(page, () => !document.querySelector('[data-pdf-read]'), null, 'desktop: ✕ closes it');
  await page.click('.fw-row.fw-file:has-text("Words.forma")');
  await page.locator('.fw-screen .fn-card').first().click();
  await until(page, () => document.querySelector('[data-pdf-read] .fn-reader-area > img')?.dataset.page === '1', null, "desktop: a PDF's card in a note is read full screen too", 20000);
  await page.close();
});

// ================================================================ the page goes while a file write is running
// The window of Forma's own app (web/desk/, docs/design/standalone-app.md A2): the file list, tabs, Quick switch, the commands.
// Files renamed and moved in the window's list (docs/design/standalone-app.md §13 and §16, A3b), with the real mouse and keys.
await part('web app window: files moved', async () => {
  const page = await open(false);
  await page.evaluate(async () => {
    await web.put('Home.forma', web.sampleWithNote('See [[notes/Trip.forma#^x|the trip]] and [[Diary]]'));
    await web.put('notes/Trip.forma', web.sample(['T1']));
    await web.put('notes/List.md', 'To [[notes/Trip.forma]].');
    await web.put('Diary.md', 'dear');
    await web.put('Plans/.keep', '');
  });
  await page.evaluate((s) => web.startDesk(s, true), standIn);
  await page.click('.fw-open-btn');
  const row = (name) => page.locator('.fw-list .fw-row', { hasText: name }).first();
  const text = (path) => page.evaluate(async (p) => { const b = await web.get(p); return b && new TextDecoder().decode(new Uint8Array(b)); }, path);
  const toast = (words) => until(page, (w) => { const t = document.querySelector('.fw-toast.is-shown'); return t && t.textContent.includes(w); }, words, `app: it says "${words}"`);
  await until(page, () => document.querySelectorAll('.fw-row').length >= 4, null, 'app: the list is there');
  await row('notes').click();
  await row('Trip').click();
  await until(page, () => web.drawn().includes('T1'), null, 'app: a space is open');

  // Dragged to a folder while a title is being typed: that is saved, the tab goes on, and nothing is written at the old place.
  const p = await page.evaluate(() => web.point('T1'));
  await page.mouse.click(p.x, p.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('Typed');
  const from = await row('Trip').boundingBox(), to = await row('Plans').boundingBox();
  await page.mouse.move(from.x + 60, from.y + 14);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 12, { steps: 5 });
  ok(await page.locator('.fw-row.is-drop', { hasText: 'Plans' }).count() === 1 && await page.locator('.fw-drag').count() === 1, 'app: a dragged line shows where it would go');
  await page.mouse.up();
  await toast('Moved Trip.forma to Plans');
  ok(await page.evaluate(async () => (await web.exists('Plans/Trip.forma')) && !(await web.exists('notes/Trip.forma'))), 'app: the file is in the other folder');
  await until(page, async () => { const b = await web.get('Plans/Trip.forma'); return b && web.tree(b).includes('Typed'); }, null, 'app: with what was being typed');
  await until(page, async () => (await web.app.settled(), web.notes(await web.get('Home.forma'))[0].includes('[[Trip.forma#^x|the trip]] and [[Diary]]')), null, 'app: the link in another space leads to it');
  same(await text('notes/List.md'), 'To [[Trip.forma]].', 'app: and the one in a note');
  ok((await page.locator('.fw-tab.is-front').textContent()).includes('Trip') && await page.evaluate(() => web.drawn().includes('Typed')), 'app: its tab stays open');

  // Taken back from the list, after more was typed in the note.
  await page.evaluate(() => web.put('notes/List.md', 'More. To [[Trip.forma]].'));
  await page.locator('.fw-toast button').click();
  await toast('is back');
  same(await text('notes/List.md'), 'More. To [[notes/Trip.forma]].', 'app: Undo takes back the links only');
  ok(await page.evaluate(async () => (await web.exists('notes/Trip.forma')) && !(await web.exists('Plans/Trip.forma'))), 'app: and the file is where it was');

  // F2: the name in its line.
  await until(page, () => [...document.querySelectorAll('.fw-row.fw-file')].some((r) => r.dataset.path === 'notes/Trip.forma'), null, 'app: the list shows it there');
  await row('Trip').click();
  await page.keyboard.press('Escape');
  await row('Trip').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Rename")');
  await until(page, () => document.activeElement?.classList.contains('fw-name'), null, 'app: Rename types in the line');
  same(await page.inputValue('.fw-name'), 'Trip', 'app: the name without its extension');
  await page.keyboard.type('a:b');
  await page.keyboard.press('Enter');
  await toast('A name cannot have : in it');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Journey');
  await page.keyboard.press('Enter');
  await toast('Renamed to Journey.forma');
  await until(page, () => document.querySelector('.fw-tab.is-front').textContent.includes('Journey'), null, 'app: the tab has the new name');
  same(await text('notes/List.md'), 'More. To [[Journey.forma]].', 'app: the link too');

  // Two at once with the keys, then Ctrl+Z with the list in front.
  await row('List').click({ modifiers: ['Control'] });
  await row('Journey').click({ modifiers: ['Control'] });
  if (await page.locator('.fw-row.is-picked').count() !== 2) { await row('Journey').click({ modifiers: ['Control'] }); }
  same(await page.locator('.fw-row.is-picked').count(), 2, 'app: two are selected');
  await page.keyboard.press('Control+x');
  ok(await page.locator('.fw-row.is-cut').count() === 2, 'app: Ctrl+X marks them');
  await row('Plans').click();
  await page.keyboard.press('Control+v');
  await toast('Moved 2 files to Plans');
  same((await page.evaluate(() => web.names('Plans'))).filter((n) => !n.startsWith('.')), ['Journey.forma', 'List.md'], 'app: Ctrl+V moves them');
  await page.keyboard.press('Control+z');
  await toast('2 files are back');
  same(await page.evaluate(() => web.names('notes')), ['Journey.forma', 'List.md'], 'app: Ctrl+Z in the list takes it back');

  // Obsidian's bookmarks name files by where they are: said first.
  await page.evaluate(() => web.put('.obsidian/bookmarks.json', '{"items":[{"path":"Diary.md"}]}'));
  await row('Diary').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Move to")');
  await page.keyboard.type('Plans');
  await page.keyboard.press('Enter');
  await until(page, () => /bookmarks/.test(document.querySelector('.fw-ask')?.textContent), null, 'app: what will not follow is said before the move');
  await page.click('.fw-ask button:has-text("Cancel")');
  await wait(100);
  ok(await page.evaluate(() => web.exists('Diary.md')), 'app: Cancel moves nothing');

  // A page's file is called as its title says, and its tab goes along.
  await page.keyboard.press('Control+n');
  await until(page, () => document.querySelector('.fw-tab.is-front').title === 'notes/Untitled.forma', null, 'app: a new page');
  await page.mouse.dblclick(420, 165);
  await editorOpen(page);
  await page.keyboard.type('Holiday');
  await page.keyboard.press('Enter');
  await until(page, () => document.querySelector('.fw-tab.is-front').title === 'notes/Holiday.forma', null, 'app: the file follows the title');
  await page.close();
});

await part('web app window: small slips while moving files', async () => {
  const page = await open(false);
  await page.evaluate(async () => { await web.put('Home.forma', web.sample(['H1'])); await web.put('Other.md', 'x'); await web.put('Plans/a.png', [1]); });
  await page.evaluate((s) => web.startDesk(s, true), standIn);
  await page.click('.fw-open-btn');
  const row = (name) => page.locator('.fw-list .fw-row', { hasText: name }).first();
  const drag = async (from, to) => {
    const a = await from.boundingBox(), b = await to.boundingBox();
    await page.mouse.move(a.x + 60, a.y + 12);
    await page.mouse.down();
    await page.mouse.move(b.x + 72, b.y + 14, { steps: 4 });
    await page.mouse.up();
  };
  await until(page, () => document.querySelectorAll('.fw-row').length >= 3, null, 'app: the list is there');

  // A click whose hand slipped is no move into itself.
  await drag(row('Plans'), row('Plans'));
  await wait(150);
  same(await page.locator('.fw-ask').count(), 0, 'app: a folder let go over itself is not moved');

  // F2, nothing typed: the next click counts.
  await row('Other').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Rename")');
  await until(page, () => document.activeElement?.classList.contains('fw-name'), null, 'app: the name is typed');
  await row('Home').click();
  await until(page, () => web.drawn().includes('H1') && !document.querySelector('.fw-name'), null, 'app: the click that leaves the name opens the file');

  // The line that says what is hidden belongs to its folder.
  await page.click('.fw-display-btn');
  await page.locator('.fw-display label', { hasText: /picture/i }).click();
  await page.keyboard.press('Escape');
  if (await page.locator('.fw-hidden').count() === 0) await row('Plans').click();
  await page.locator('.fw-hidden').waitFor();
  await drag(row('Other'), page.locator('.fw-hidden'));
  await until(page, () => web.exists('Plans/Other.md'), null, 'app: let go over it, the file is in that folder');

  // A title still being typed: the file moves under the name it gives.
  await row('Home').click();
  await page.keyboard.press('Control+n');
  await until(page, () => document.querySelector('.fw-tab.is-front').title === 'Untitled.forma' && [...document.querySelectorAll('.fw-row')].some((r) => r.dataset.path === 'Untitled.forma'), null, 'app: a new page');
  await page.mouse.dblclick(420, 165);
  await editorOpen(page);
  await page.keyboard.type('Holiday');
  await drag(row('Untitled'), row('Plans'));
  await until(page, () => document.querySelector('.fw-tab.is-front').title === 'Plans/Holiday.forma', null, 'app: a page whose title is being typed goes with that name');
  same([await page.locator('.fw-ask').count(), await page.evaluate(() => web.exists('Holiday.forma'))], [0, false], 'app: without a word, and once');

  // A line picked while a title is being typed: the keys are the list's then, or Ctrl+X would cut a Node.
  await row('Home').click();
  await until(page, () => web.drawn().includes('H1'), null, 'app: the other space');
  const h = await page.evaluate(() => web.point('H1'));
  await page.mouse.click(h.x, h.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('Kept');
  await page.locator('.fw-row', { hasText: 'Holiday' }).first().click({ modifiers: ['Control'] });
  await page.keyboard.press('Control+x');
  ok(await page.locator('.fw-row.is-cut').count() > 0 && await page.evaluate(() => web.drawn().includes('Kept')), 'app: Ctrl+X after a Ctrl+click is for the files');
  await page.close();
});

// Files deleted, taken back and copied in the window's list (A3c).
await part('web app window: files deleted and copied', async () => {
  const page = await open(false);
  await page.evaluate(async () => {
    await web.put('Home.forma', web.sample(['H1']));
    await web.put('a/One.forma', web.sample(['O1']));
    await web.put('a/Two.md', 'To [[One.forma]] ![](./pic.png)');
    await web.put('a/pic.png', [1]);
    await web.put('b/.keep', '');
    await web.put('.obsidian/app.json', '{"trashOption":"local"}');
  });
  await page.evaluate((s) => web.startDesk(s, true), standIn);
  await page.click('.fw-open-btn');
  const row = (name) => page.locator('.fw-list .fw-row', { hasText: name }).first();
  const there = (path) => page.evaluate((p) => web.exists(p), path);
  const toast = (words) => until(page, (w) => { const t = document.querySelector('.fw-toast.is-shown'); return t && t.textContent.includes(w); }, words, `app: it says "${words}"`);
  const asked = async () => { await page.locator('.fw-ask').waitFor({ timeout: 4000 }).catch(async (e) => { await page.screenshot({ path: '/tmp/d.png' }); throw e; }); return page.locator('.fw-ask').textContent(); };
  await until(page, () => document.querySelectorAll('.fw-row').length >= 3, null, 'app: the list is there');
  await row('a').click();
  await row('One').click();
  await until(page, () => web.drawn().includes('O1'), null, 'app: a space is open');

  // The open file, while a title is being typed, and a note: Delete, asked once; Cancel leaves all.
  const p = await page.evaluate(() => web.point('O1'));
  await page.mouse.click(p.x, p.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('Typed');
  await row('Two').click({ modifiers: ['Control'] });
  await page.keyboard.press('Delete');
  ok(/Delete 2 files\?.*\.trash.*Undo brings them back/.test(await asked()), 'app: it asks, with how many and where they go');
  await page.click('.fw-ask button:has-text("Cancel")');
  await wait(100);
  ok(await there('a/One.forma') && await there('a/Two.md'), 'app: Cancel deletes nothing');
  await page.keyboard.press('Delete');
  await asked();
  await page.click('.fw-ask button:has-text("Delete")');
  await toast('Deleted 2 files');
  same([await there('a/One.forma'), await there('a/Two.md'), (await page.evaluate(() => web.names('.trash')))], [false, false, ['One.forma', 'Two.md']], 'app: they are in .trash');
  await until(page, () => ![...document.querySelectorAll('.fw-tab')].some((t) => t.title.includes('One')) && ![...document.querySelectorAll('.fw-row')].some((r) => /One|Two/.test(r.textContent)), null, 'app: its tab is closed and the list has them no more');
  await wait(1200);
  same(await there('a/One.forma'), false, 'app: a late save does not make it again');
  await page.locator('.fw-toast button').click();
  await toast('2 files are back');
  same(await page.evaluate(async () => web.tree(await web.get('a/One.forma'))), 'Central(O1(Typed))', 'app: Undo brings it back with what was being typed');
  await until(page, () => [...document.querySelectorAll('.fw-row')].some((r) => /One/.test(r.textContent)), null, 'app: the list has it again');
  await row('One').click();
  await until(page, () => web.drawn().includes('Typed'), null, 'app: and it opens');

  // To a folder: the copies lead to each other, the copied space has ids of its own; Undo takes the copies only.
  await row('Two').click({ modifiers: ['Control'] });
  await row('Two').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Copy to")');
  await page.keyboard.type('b');
  await page.keyboard.press('Enter');
  await toast('Copied to b: 2 files');
  same(await page.evaluate(async () => [web.tree(await web.get('b/One.forma')), new TextDecoder().decode(new Uint8Array(await web.get('b/Two.md')))]), ['Central(O1(Typed))', 'To [[One.forma]] ![](../a/pic.png)'], 'app: the copies, with links that lead');
  ok(await page.evaluate(async () => { const id = (b) => web.sheets(b).match(/"rootTopic":\{"id":"([^"]+)"/)?.[1]; const [x, y] = [id(await web.get('a/One.forma')), id(await web.get('b/One.forma'))]; return x && y && x !== y; }), 'app: a copied space has an id of its own');
  await page.locator('.fw-toast button').click();
  await toast('The copies are in .trash');
  same([await there('b/One.forma'), await there('b/Two.md'), await there('a/One.forma')], [false, false, true], 'app: Undo takes the copies away only');

  // Into a folder made for it, and a title is being typed in the copy, which gives it another name: Undo finds it, and takes the folder away.
  await row('Home').click();
  await until(page, () => web.drawn().includes('H1'), null, 'app: beside the open space');
  await page.keyboard.press('Control+n');
  await until(page, () => document.querySelector('.fw-tab.is-front').title === 'Untitled.forma' && [...document.querySelectorAll('.fw-row')].some((r) => r.dataset.path === 'Untitled.forma'), null, 'app: a new page to copy');
  const line = (path) => page.locator(`.fw-row[data-path="${path}"]`);
  await line('Untitled.forma').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Copy to")');
  await page.keyboard.type('c/d');
  await page.keyboard.press('Enter');
  await toast('Copied to d: Untitled.forma');
  await page.keyboard.press('Control+z');
  await toast('The copy is in .trash');
  await until(page, async () => !(await web.names()).includes('c'), null, 'app: Ctrl+Z takes a copy back, and the folder made for it');
  await line('Untitled.forma').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Copy to")');
  await page.keyboard.type('c/d');
  await page.keyboard.press('Enter');
  await toast('Copied to d: Untitled.forma');
  for (const p of ['c', 'c/d', 'c/d/Untitled.forma']) await line(p).click();
  await until(page, () => web.app.pane.shown?.path === 'c/d/Untitled.forma', null, 'app: the copy is open');
  await wait(300);
  await page.mouse.dblclick(360, 126);
  await editorOpen(page);
  await page.keyboard.type('Won');
  await page.locator('.fw-toast button').click();
  await toast('The copy is in .trash');
  await until(page, async () => !(await web.names()).includes('c') && (await web.names('.trash')).includes('Won.forma'), null, 'app: Undo of a copy whose title is being typed');

  // A folder, and back.
  await row('a').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Delete")');
  await asked();
  await page.click('.fw-ask button:has-text("Delete")');
  await toast('Deleted a');
  await page.locator('.fw-toast button').click();
  await toast('a is back');
  same(await page.evaluate(() => web.names('a')), ['One.forma', 'Two.md', 'pic.png'], 'app: a folder is back with everything in it');
  await until(page, () => [...document.querySelectorAll('.fw-row')].some((r) => r.dataset.path === 'a'), null, 'app: and in the list');

  // The computer's bin: a folder with everything in it; one that takes none from here.
  await page.evaluate(() => { web.bin(true); return web.put('.obsidian/app.json', '{"promptDelete":false}'); });
  await page.keyboard.press('Escape');
  await row('a').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Delete")');
  ok(/Delete the folder a\?With 3 files in the folder\..*recycle bin of this computer/.test(await asked()), 'app: a folder is always asked about, with what is in it');
  await page.click('.fw-ask button:has-text("Delete")');
  await toast('Deleted a');
  same([await page.evaluate(() => web.bin()), await page.locator('.fw-toast button:visible').count()], [['a'], 0], 'app: to the recycle bin, which the app cannot take it back from');
  await page.evaluate(() => web.bin(false));
  await row('Home').click();
  await until(page, () => web.drawn().includes('H1'), null, 'app: another space');
  await row('Home').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Delete")');
  await toast('Deleted Home.forma · in .trash');
  same(await there('Home.forma'), false, 'app: one file is not asked about when Obsidian is set so');
  await page.close();
});

await part('web app window: files from outside', async () => {
  // Real files, dragged over the page as another program does it (the browser's own drag, not an event made in the page).
  const outside = await fs.mkdtemp(join(tmpdir(), 'forma-drop-'));
  await fs.mkdir(join(outside, 'Photos/2026'), { recursive: true });
  await fs.writeFile(join(outside, 'Photos/a.jpg'), 'a');
  await fs.writeFile(join(outside, 'Photos/2026/b.jpg'), 'b');
  await fs.writeFile(join(outside, 'Photos/.hidden'), 'x');
  await fs.writeFile(join(outside, 'Two.md'), 'from outside');
  const page = await open(false);
  const home = await page.evaluate(async () => {
    const home = web.sample(['H1']);
    await web.put('Home.forma', home);
    await web.put('a/Two.md', 'mine');
    await web.put('a/deep/x.txt', 'x');
    await web.put('Pictures.forma', web.sampleWithNote('![[pic.png]]'));
    await web.put('pic.png', [...atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')].map((c) => c.charCodeAt(0)));
    await web.put('.obsidian/app.json', '{"trashOption":"local","attachmentFolderPath":"files"}');
    return home;
  });
  await fs.writeFile(join(outside, 'Home.forma'), new Uint8Array(home));
  await page.evaluate((s) => web.startDesk(s, true), standIn);
  await page.click('.fw-open-btn');
  const line = (path) => page.locator(`.fw-row[data-path="${path}"]`);
  const toast = (words) => until(page, (w) => { const t = document.querySelector('.fw-toast.is-shown'); return t && t.textContent.includes(w); }, words, `app: it says "${words}"`);
  await line('a').waitFor();
  const cdp = await page.context().newCDPSession(page);
  const drag = (type, at, names) => cdp.send('Input.dispatchDragEvent', { type, x: at.x, y: at.y, data: { items: [], files: names.map((n) => join(outside, n)), dragOperationsMask: 1 } });
  const middle = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const drop = async (at, names) => { for (const type of ['dragEnter', 'dragOver', 'drop']) await drag(type, at, names); };

  // Over a folder: it is marked, and opens when the mouse rests on it. Away again: no mark.
  const a = await middle(line('a'));
  await drag('dragEnter', a, ['Two.md']);
  await drag('dragOver', a, ['Two.md']);
  ok(await line('a').evaluate((e) => e.classList.contains('is-drop')), 'app: the folder under the mouse is marked');
  await until(page, () => !!document.querySelector('.fw-row[data-path="a/deep"]'), null, 'app: a closed folder opens');
  await drag('dragOver', { x: 700, y: 400 }, ['Two.md']);
  await until(page, () => !document.querySelector('.is-drop'), null, 'app: no mark when the mouse left the list');

  await drop(await middle(line('a')), ['Two.md', 'Photos']);
  await toast('Copied 1 file and 1 folder to a');
  same(await page.evaluate(async () => [await web.names('a'), await web.names('a/Photos'), String.fromCharCode(...await web.get('a/Two.md')), String.fromCharCode(...await web.get('a/Two 1.md'))]), [['Photos', 'Two 1.md', 'Two.md', 'deep'], ['2026', 'a.jpg'], 'mine', 'from outside'], 'app: the files are there, over none that was');
  await until(page, () => !!document.querySelector('.fw-row[data-path="a/Photos"]'), null, 'app: and in the list');
  await page.keyboard.press('Control+z');
  await toast('The copies are in .trash');
  same(await page.evaluate(() => web.names('a')), ['Two.md', 'deep'], 'app: Ctrl+Z takes them away again');

  // A space that is here already, on the empty part of the list: an id of its own.
  const box = await page.locator('.fw-list').boundingBox();
  await drop({ x: box.x + 60, y: box.y + box.height - 10 }, ['Home.forma']);
  await toast('Copied Home 1.forma to the top folder');
  ok(await page.evaluate(async () => { const id = (b) => web.sheets(b).match(/"rootTopic":\{"id":"([^"]+)"/)?.[1]; const [x, y] = [id(await web.get('Home.forma')), id(await web.get('Home 1.forma'))]; return x && y && x !== y; }), 'app: the same space again has an id of its own');

  // Let go where nothing takes it: the page is still the app.
  await drop({ x: 700, y: 14 }, ['Two.md']);
  await wait(200);
  ok(await page.evaluate(() => 'web' in window && !!document.querySelector('.fw-list .fw-row')), 'app: a file let go on the bar is not opened over the app');

  // Copy file, one and several.
  await line('pic.png').click({ button: 'right' });
  await page.locator('.fw-menu-item', { hasText: /^Copy file$/ }).click();
  await toast('Copied pic.png.');
  same(await page.evaluate(() => web.clip()), ['pic.png'], 'app: a file is on the clipboard');

  // A pasted address takes its page's title.
  await line('Home.forma').click();
  await until(page, () => web.drawn().includes('H1'), null, 'app: a space is open');
  const p = await page.evaluate(() => web.point('H1'));
  await page.mouse.click(p.x, p.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('see ');
  await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'https://example.org/trip'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
  await until(page, () => document.activeElement.textContent.includes('Trip to Rome') || document.activeElement.value?.includes('Trip to Rome'), null, 'app: the address shows its title');
  await page.keyboard.press('Enter');
  await until(page, async () => web.tree(await web.get('Home.forma')).includes('[Trip to Rome](https://example.org/trip)'), null, 'app: and is saved with it');

  // A picture that a space shows and that another program deleted into .trash: offered when the space is opened, and back.
  await page.evaluate(async () => { await web.put('.trash/pic.png', await web.get('pic.png')); await web.remove('pic.png'); window.dispatchEvent(new Event('focus')); });
  await until(page, () => !document.querySelector('.fw-row[data-path="pic.png"]'), null, 'app: the picture is gone');
  await line('Pictures.forma').click();
  await toast('pic.png, shown in Pictures, is in the trash.');
  await page.locator('.fw-toast button', { hasText: 'Put back' }).click();
  await toast('put back pic.png.');
  await until(page, () => !!document.querySelector('.fw-row[data-path="files"]') && [...document.querySelectorAll('.fw-screen:not([hidden]) img')].some((i) => i.src.startsWith('blob:')), null, 'app: the space shows it again, from the folder for attachments');
  ok(await page.evaluate(() => web.exists('files/pic.png')), 'app: it went where Obsidian keeps attachments');
  // Deleted while the space is open (the page may hear of it from the map's own look at the folder first).
  await page.evaluate(async () => { await web.remove('files/pic.png'); await web.app.poll(['files/pic.png']); });
  await toast('deleted, but Pictures still shows'); // (with the first one, when that was less than two seconds ago)
  await page.close();
  await fs.rm(outside, { recursive: true });
});

await part('web app window: a moved space comes back', async () => {
  // The other device had not heard of the move: Syncthing brings the space back to its old place, with what was changed there.
  const page = await open(false);
  await page.clock.install(); // (the app waits two minutes for Syncthing to finish)
  await page.reload();
  await page.waitForFunction(() => 'web' in window);
  const week = await page.evaluate(async () => {
    const week = web.withChild(web.sample(['W1']), 'W2');
    await web.put('Plans/Week.forma', week);
    await web.put('Plans/note.md', 'one');
    await web.put('Done/x.md', 'x');
    return week;
  });
  await page.evaluate((s) => web.startDesk(s, true), standIn);
  await page.click('.fw-open-btn');
  const line = (path) => page.locator(`.fw-row[data-path="${path}"]`);
  await line('Plans').click();
  await line('Plans/Week.forma').click();
  await until(page, () => web.drawn().includes('W2'), null, 'app: the space is open');
  await line('Plans/note.md').click({ modifiers: ['Control'] });
  await page.keyboard.press('Control+x');
  await line('Done').click();
  await page.keyboard.press('Control+v');
  await until(page, async () => (await web.names('Done')).join() === 'Week.forma,note.md,x.md', null, 'app: two files moved');
  await page.evaluate(async (week) => {
    await web.put('Plans/Week.forma', web.withChild(week, 'from the phone'));
    await web.put('Plans/note.md', 'one');
    window.dispatchEvent(new Event('focus'));
  }, week);
  await until(page, () => !!document.querySelector('.fw-row[data-path="Plans/Week.forma"]'), null, 'app: it is there again');
  await page.clock.fastForward(60_000);
  await wait(300);
  ok(await page.evaluate(() => web.exists('Plans/Week.forma')), 'app: not looked at before Syncthing had time');
  for (let i = 0; i < 4; i++) { await page.clock.fastForward(40_000); await wait(150); }
  await until(page, () => web.drawn().includes('from the phone') && web.drawn().includes('W2'), null, 'app: the open tab shows what came');
  await until(page, async () => (await web.names('Plans')).join() === 'note.md' && web.tree(await web.get('Done/Week.forma')).includes('from the phone'), null, 'app: one space is left, at the new place');
  ok(await page.evaluate(async () => (await web.names('.trash')).includes('Week.forma')), 'app: the old one is in the trash');
  await until(page, () => !document.querySelector('.fw-row[data-path="Plans/Week.forma"]'), null, 'app: and out of the list');
  await until(page, () => /note\.md is in "Plans" again.*The two are the same/.test(document.querySelector('.fw-toast')?.textContent ?? ''), null, 'app: a note that is at both places stays there, and that is said');
  await page.close();
});

await part('web app window: folders, and a move cut off', async () => {
  const page = await open(false);
  await page.evaluate(async () => {
    await web.put('a/One.forma', web.sample(['O1']));
    await web.put('a/Two.md', 'x');
    await web.put('Note.md', '[[a/One.forma]] [[a/Two]]');
    await web.put('.obsidian/app.json', '{"newLinkFormat":"absolute","alwaysUpdateLinks":true}');
  });
  await page.evaluate((s) => web.startDesk(s, true), standIn);
  await page.click('.fw-open-btn');
  const row = (name) => page.locator('.fw-list .fw-row', { hasText: name }).first();
  const text = (path) => page.evaluate(async (p) => { const b = await web.get(p); return b && new TextDecoder().decode(new Uint8Array(b)); }, path);
  await until(page, () => document.querySelectorAll('.fw-row').length >= 2, null, 'app: the list is there');
  await page.click('.fw-new');
  await page.click('.fw-menu-item:has-text("New folder")');
  await until(page, () => document.activeElement?.classList.contains('fw-name'), null, 'app: a new folder asks for its name');
  await page.keyboard.type('b');
  await page.keyboard.press('Enter');
  await until(page, async () => (await web.names()).includes('b'), null, 'app: and has it');
  await row('a').click();
  await row('One').click();
  await until(page, () => web.drawn().includes('O1'), null, 'app: the space is open');
  // To a folder that is made on the way.
  await row('Two').click({ button: 'right' });
  await page.click('.fw-menu-item:has-text("Move to")');
  await page.keyboard.type('b/new');
  await page.keyboard.press('Enter');
  await until(page, () => web.exists('b/new/Two.md'), null, 'app: Move to… makes the folder');
  await until(page, async () => new TextDecoder().decode(new Uint8Array(await web.get('Note.md'))).includes('[[b/new/Two]]'), null, 'app: the link follows');
  await page.locator('.fw-toast button').click();
  await until(page, async () => (await web.exists('a/Two.md')) && !(await web.names('b')).includes('new'), null, 'app: Undo takes the folder away again');

  // The app is ended in the middle: the next start does the rest, and the tab is on the file's new place.
  await row('One').click({ modifiers: ['Control'] });
  await row('Two').click({ modifiers: ['Shift'] });
  await page.evaluate(() => web.cutMoves(1));
  await page.keyboard.press('Control+x');
  await page.locator('.fw-list .fw-row.fw-folder', { hasText: /^b$/ }).click();
  await page.keyboard.press('Control+v');
  await until(page, async () => (await web.exists('b/One.forma')) !== (await web.exists('a/One.forma')) && (await web.names('b')).length > 0, null, 'app: one file of two has moved');
  await wait(200);
  await page.reload();
  await page.waitForFunction(() => 'web' in window);
  await page.evaluate((s) => web.startDesk(s, true), standIn);
  await until(page, async () => (await web.names('b')).join() === 'One.forma,Two.md', null, 'app: started again, it moves the other one');
  await until(page, async () => new TextDecoder().decode(new Uint8Array(await web.get('Note.md'))) === '[[b/One.forma]] [[b/Two]]', null, 'app: and changes the links');
  await until(page, () => web.drawn().includes('O1') && document.querySelector('.fw-tab.is-front').title === 'b/One.forma', null, 'app: the tab is open at the new place');

  // Another program moves the file: the tab goes on there, and what is typed is saved there only.
  await page.evaluate(async () => { const b = await web.get('b/One.forma'); await web.remove('b/One.forma'); await web.put('Moved.forma', b); window.dispatchEvent(new Event("focus")); });
  await until(page, () => document.querySelector('.fw-tab.is-front').title === 'Moved.forma' && web.drawn().includes('O1'), null, 'app: a file moved by another program is followed');
  same(await text('b/One.forma'), null, 'app: nothing is written where it was');

  // It deletes the file to .trash, with the list showing system files: that is no move.
  await page.click('.fw-display-btn');
  await page.locator('.fw-display label', { hasText: /system/i }).click();
  await page.keyboard.press('Escape');
  await until(page, () => [...document.querySelectorAll('.fw-row')].some((r) => r.dataset.path === '.obsidian'), null, 'app: system files are listed');
  await page.evaluate(async () => { const b = await web.get('Moved.forma'); await web.remove('Moved.forma'); await web.put('.trash/Moved.forma', b); window.dispatchEvent(new Event('focus')); });
  await until(page, () => [...document.querySelectorAll('.fw-screen:not([hidden])')].some((e) => /no longer in the folder/.test(e.textContent)), null, 'app: a file deleted to .trash is gone, not moved');
  same(await page.evaluate(() => document.querySelector('.fw-tab.is-front').title), 'Moved.forma', 'app: its tab does not follow it there');
  await page.close();
});

await part('web app window: list and tabs', async () => {
  const page = await open(false);
  await page.evaluate(async () => { await web.put('Home.forma', web.sample(['A', 'B'])); await web.put('notes/Trip.forma', web.sample(['T1'])); await web.put('photo.png', [1]); await web.put('.obsidian/app.json', '{}'); });
  await page.evaluate((s) => web.startDesk(s), standIn);
  await page.click('.fw-open-btn');
  const lines = () => page.locator('.fw-list > :is(.fw-row, .fw-hidden)').allTextContents();
  const tabs = () => page.evaluate(() => [...document.querySelectorAll('.fw-tab')].map((t) => `${t.classList.contains('is-front') ? '*' : ''}${t.querySelector('.fw-row-text').textContent.split(' · ')[0]}`)); // (the branch in view follows the name)
  await until(page, () => document.querySelectorAll('.fw-row').length >= 3, null, 'app: the list shows the folder');
  same(await lines(), ['notes', 'Home', 'photopng'], 'app: every file, folders first, hidden folders left out');
  await page.click('.fw-row.fw-file:has-text("Home")');
  await until(page, () => web.drawn().includes('A'), null, 'app: a click opens the space');
  await page.click('.fw-row.fw-folder:has-text("notes")');
  await page.click('.fw-row.fw-file:has-text("Trip")', { button: 'middle' });
  await until(page, () => web.drawn().includes('T1'), null, 'app: a middle click opens a new tab');
  same(await tabs(), ['Home', '*Trip'], 'app: two tabs');
  await page.keyboard.press('Control+Tab');
  await until(page, () => web.drawn().includes('A') && !web.drawn().includes('T1'), null, 'app: Ctrl+Tab shows the other tab only');

  // A title being typed when the tab is closed is saved.
  const p = await page.evaluate(() => web.point('A'));
  await page.mouse.click(p.x, p.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('Kept');
  await page.keyboard.press('Control+w');
  await until(page, async () => { const b = await web.get('Home.forma'); return b && web.tree(b).includes('(Kept)'); }, null, 'app: closing a tab saves what was being typed in it');
  same(await tabs(), ['*Trip'], 'app: Ctrl+W closes the tab in front');

  await page.keyboard.press('Control+o');
  await until(page, () => document.querySelector('.forma-quick input'), null, 'app: Ctrl+O opens Quick switch');
  await page.keyboard.type('Kept');
  await until(page, () => document.querySelector('.forma-quick .forma-search-row[data-path="Home.forma"][data-id]'), null, 'app: Quick switch finds a Node of another file');
  await page.keyboard.press('Enter');
  await until(page, () => web.drawn().includes('Kept'), null, 'app: and goes there');

  await page.keyboard.press('Control+p');
  await page.keyboard.type('outline');
  await page.keyboard.press('Enter');
  await until(page, () => [...document.querySelectorAll('.fw-outline .fn-orow')].some((r) => r.textContent.includes('Kept')), null, 'app: the outline command shows the outline of the space');

  await page.click('.fw-display-btn');
  await page.click('.fw-check:has-text("Pictures") input');
  same((await lines()).at(-1), '1 picture hidden · Show', 'app: a hidden kind is said');
  await page.click('.fw-hidden button');
  ok((await lines()).includes('photopng'), 'app: Show lists them');

  await page.click('.fw-row.fw-file:has-text("Home")', { modifiers: ['Control'] });
  await page.click('.fw-row.fw-file:has-text("photo")', { modifiers: ['Shift'] });
  ok(await page.locator('.fw-row.is-picked').count() >= 2, 'app: Ctrl and Shift select several');

  // A file asked for and given up at once: the tab shows what it says.
  await page.evaluate(() => { void web.open('notes/Trip.forma'); void web.open('Home.forma'); });
  await wait(300);
  ok(await page.evaluate(() => web.drawn().includes('Kept') && !web.drawn().includes('T1')), 'app: the tab shows the file it is named after');
  // Ctrl+1 in a note is the note's own key.
  await page.mouse.dblclick(380, 700); // (a new note box on blank space, beside the list and the minimap)
  await editorOpen(page);
  await page.keyboard.type('milk');
  await page.keyboard.press('Control+1');
  await until(page, async () => { await web.app.settled(); return web.notes(await web.get('Home.forma')).some((n) => n.startsWith('- [ ] milk')); }, null, 'app: Ctrl+1 in a note makes a to-do line');
  await page.keyboard.press('Escape');

  await page.click('.fw-row.fw-file:has-text("Trip")', { button: 'middle' });
  await until(page, () => web.drawn().includes('T1'), null, 'app: a second tab');
  await page.click('.fw-tab:has-text("Home")');

  await page.reload();
  await page.waitForFunction(() => 'web' in window);
  await page.evaluate((s) => web.startDesk(s), standIn);
  await until(page, () => web.drawn().includes('Kept'), null, 'app: started again, the tabs are back');
  same(await tabs(), ['*Home', 'Trip'], 'app: with the same tabs');
  await page.click('.fw-tab:has-text("Trip")', { button: 'right' });
  await page.click('.fw-menu-item:has-text("Name this tab")');
  await until(page, () => document.querySelector('.forma-dialog input'), null, 'app: a tab not shown yet can be named', 3000);
  await page.keyboard.press('Escape');
  await page.click('.fw-tab:has-text("Home")');
  ok(await page.locator('.fw-outline .fn-orow').count() > 0, 'app: and the outline');

  // A file that goes is not written back.
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('Home.forma'); window.dispatchEvent(new Event('focus')); });
  await until(page, () => /no longer in the folder/.test(document.querySelector('.fw-screen:not([hidden])').textContent), null, 'app: a file that went is told of');
  await page.close();
});

await part('web reload during a write', async () => {
  // Every write takes 400 ms to finish here; the page is reloaded right after the edit, so the write is still running when it goes.
  // The edit must not be lost: it is kept on the device and is in the space (and the file) when the page is back.
  const page = await open(false, 400);
  await page.evaluate(() => web.put('Home.forma', web.sample(['A', 'B'])));
  await page.evaluate((s) => web.start(false, s), standIn);
  await page.click('.fw-open-btn');
  await until(page, () => document.querySelectorAll('.fw-row').length >= 1, null, 'reload during a write: the list shows the folder');
  await page.click('.fw-row.fw-file');
  await until(page, () => web.drawn().includes('A') && web.drawn().includes('B'), null, 'reload during a write: the space is drawn');
  const p = await page.evaluate(() => web.point('A'));
  await page.mouse.click(p.x, p.y);
  await wait(450);
  await page.keyboard.press('Tab');
  await editorOpen(page);
  await page.keyboard.type('Child');
  await page.keyboard.press('Enter');
  await page.reload(); // at once: the write of this edit is still running
  await page.waitForFunction(() => 'web' in window);
  ok(!(await page.evaluate(async () => { const b = await web.get('Home.forma'); return !!b && web.tree(b).includes('(Child)'); })), 'reload during a write: the file did not get the edit before the reload (so this test means something)');
  await page.evaluate((s) => web.start(false, s), standIn);
  await until(page, () => web.drawn().includes('Child'), null, 'reload during a write: the last edit is in the space after the reload', 15000);
  await until(page, async () => { const b = await web.get('Home.forma'); return b && web.tree(b).includes('(Child)'); }, null, 'reload during a write: and in the file', 15000);
  await page.close();
});

// ================================================================ phone (portrait, touch)
await part('web phone', async () => {
  const page = await open(true);
  await page.evaluate(() => web.put('Home.forma', web.sample(['A', 'B'])).then(() => web.put('notes/Trip.forma', web.sample(['T1']))));
  await page.evaluate((s) => web.start(true, s), standIn);
  await page.tap('.fw-open-btn');
  await until(page, () => document.querySelectorAll('.fw-row').length >= 3, null, 'phone: the list shows the folder');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.fw-aside')).display !== 'none' && document.querySelector('.fw-aside').getBoundingClientRect().width >= window.innerWidth - 2), 'phone: the list covers the page');
  ok(await page.evaluate(() => [...document.querySelectorAll('.fw-row, .fw-bar .fw-btn')].every((b) => b.getBoundingClientRect().height >= 43.5)), 'phone: every row and button is at least 44 px high');
  await page.tap('.fw-row.fw-file');
  await until(page, () => web.drawn().includes('A'), null, 'phone: a tap on a space opens it');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.fw-aside')).display === 'none'), 'phone: the list gives way to the map');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone: the page does not scroll sideways');
  await page.tap('.fw-files-btn');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.fw-aside')).display !== 'none'), 'phone: the Files button brings the list back');
  await page.tap('.fw-file');
  const p = await page.evaluate(() => web.point('A'));
  await page.touchscreen.tap(p.x, p.y);
  await wait(450);
  await page.getByText('⋮').first().tap();
  await until(page, () => document.querySelector('.fw-menu'), null, 'phone: the ⋮ button opens the menu');
  ok(await page.evaluate(() => [...document.querySelectorAll('.fw-menu .fw-menu-item')].length > 3 && [...document.querySelectorAll('.fw-menu .fw-menu-item')].every((r) => r.getBoundingClientRect().height >= 43.5)), 'phone: every menu line is at least 44 px high');
  await page.touchscreen.tap(30, 200); // a tap outside
  await until(page, () => !document.querySelector('.fw-menu'), null, 'phone: a tap outside closes the menu');

  // ---- the Back gesture closes what is open on top of the map before it leaves the page (blind spot 9) ----
  const here = page.url();
  await page.tap('.fw-files-btn');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.fw-aside')).display !== 'none'), 'phone: the list is open over the map');
  await page.goBack();
  await until(page, () => getComputedStyle(document.querySelector('.fw-aside')).display === 'none', null, 'phone: Back closes the list');
  ok(page.url() === here && await page.evaluate(() => web.drawn().includes('A')), 'phone: …and the page and the map are still there');
  await page.tap('.fw-files-btn');
  await page.tap('.fw-file'); // choosing a space closes the list itself: its history step is given back
  await until(page, () => getComputedStyle(document.querySelector('.fw-aside')).display === 'none', null, 'phone: choosing a space closes the list');
  await wait(100);
  ok(await page.evaluate(() => history.length) >= 1, 'phone: (history is sane)');
  await page.evaluate(() => web.put('Note.forma', web.sampleWithNote('A note for the phone')));
  await page.evaluate(() => web.open('Note.forma'));
  await until(page, () => document.querySelector('.fw-screen .fn-note, .fw-screen [data-note]') || document.body.textContent.includes('A note for the phone'), null, 'phone: a space with a note box opens');
  await page.evaluate(() => web.openPage('note1'));
  await until(page, () => web.pageOpen(), null, 'phone: the note opens as a page');
  await page.goBack();
  await until(page, () => !web.pageOpen(), null, 'phone: Back closes the note page');
  ok(page.url() === here && await page.evaluate(() => !!document.querySelector('.fw-app') && !!web.drawn().length), 'phone: …and the map is still there');
  await page.evaluate(() => web.openPage('note1'));
  await until(page, () => web.pageOpen(), null, 'phone: the note page opens again');
  await page.locator('.fn-page-x').tap(); // the page's own close button gives its history step back
  await until(page, () => !web.pageOpen(), null, 'phone: the page\'s own close button closes it');
  await wait(150);

  // ---- a flowchart is drawn (the drawer is fetched then), and Back closes its full screen before the note page ----
  await page.evaluate(() => web.put('Chart.forma', web.sampleWithNote('```mermaid\nflowchart LR\n  A[Start] --> B[Finish]\n```')));
  await page.evaluate(() => web.open('Chart.forma'));
  await until(page, () => document.querySelector('.fw-screen .fn-diagram > svg'), null, 'phone: a flowchart is drawn on the map');
  await page.evaluate(() => web.openPage('note1'));
  await page.locator('[data-note-page] .fn-diagram > svg').tap();
  await until(page, () => document.querySelector('.fn-flows'), null, 'phone: a tap on the flowchart opens it full screen');
  await wait(150);
  await page.goBack();
  await until(page, () => !document.querySelector('.fn-flows'), null, 'phone: Back closes the flowchart');
  ok(await page.evaluate(() => web.pageOpen()), 'phone: …and leaves the note page');
  await page.goBack();
  await until(page, () => !web.pageOpen(), null, 'phone: the next Back closes the note page');
  ok(page.url() === here, 'phone: …and the page is still there');

  if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT });
  await page.close();
});

// ================================================================ PDF pages: PDF.js is beside the page, fetched when used
const pdfBytes = [...readFileSync(join(here, 'pdf', 'text.pdf'))];
for (const phone of [false, true]) {
  const name = phone ? 'phone' : 'desktop';
  await part(`web PDF pages (${name})`, async () => {
    const page = await open(phone);
    const asked = [], failed = [];
    page.on('request', (r) => { if (r.url().includes('/pdfjs/')) asked.push(r.url().split('/pdfjs/')[1]); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(r.url()); });
    await page.evaluate(([b]) => web.put('text.pdf', b).then(() => web.put('Read.forma', web.sampleWithFile('![[text.pdf]]'))), [pdfBytes]);
    await page.evaluate((s) => web.start(s.phone, s.memory), { phone, memory: standIn });
    const press = (target) => (phone ? target.tap() : target.click());
    await press(page.locator('.fw-open-btn'));
    await press(page.locator('.fw-row.fw-file'));
    const card = page.locator('.fw-screen g[data-id="file1"]');
    await card.waitFor();
    await wait(600);
    same(asked, [], `${name}: a PDF's card alone fetches no PDF.js`);
    const box = await card.boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (phone) { await page.touchscreen.tap(at.x, at.y); await wait(450); await page.getByText('⋮').first().tap(); } else await page.mouse.click(at.x, at.y, { button: 'right' });
    await press(page.locator('.fw-menu-item', { hasText: 'Show pages' }));
    const drawn = (n) => until(page, (p) => {
      const face = document.querySelector('.fw-screen g[data-id="file1"] [data-pdf]');
      return !!face?.querySelector('image')?.getAttribute('href') && face.textContent.includes(`${p} / 12`);
    }, n, `${name}: page ${n} is drawn`, 20000);
    await drawn(1);
    ok(asked.includes('pdf.min.mjs') && asked.includes('pdf.worker.min.mjs'), `${name}: PDF.js is fetched then (${asked})`);
    // The bar under the selected page turns it.
    const bar = page.locator('.fn-page-bar[role="toolbar"]');
    if (!(await bar.isVisible())) { const b = await card.boundingBox(); if (phone) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
    await press(bar.locator('[data-page="on"]'));
    await drawn(2);
    await press(bar.locator('[data-page="full"]'));
    await until(page, () => document.querySelector('[data-pdf-read] .fn-reader-area > img')?.dataset.page === '2', null, `${name}: full screen shows the page`, 20000);
    if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT.replace(/(\.\w+)$/, `-pdf-full-${name}$1`) });
    await press(page.locator('[data-pdf-read] [data-read="close"]'));
    await until(page, () => !document.querySelector('[data-pdf-read]'), null, `${name}: ✕ closes the full screen`);
    if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT.replace(/(\.\w+)$/, `-pdf-${name}$1`) });
    await until(page, async () => { const b = await web.get('Read.forma'); return b && web.sheets(b).includes('![[text.pdf|300x'); }, null, `${name}: Show pages is saved in the file`);
    same(failed, [], `${name}: nothing PDF.js asks for is missing`);
    await page.close();
  });
}

// A Chinese PDF without its own font needs a table from beside the page: one the lost signal kept away is asked for again.
await part('web PDF pages: a lost table', async () => {
  const page = await open(false);
  let tables = 0;
  await page.route('**/pdfjs/cmaps/**', (route) => (++tables <= 1 ? route.abort() : route.continue()));
  await page.evaluate(([b]) => web.put('chinese.pdf', b).then(() => web.put('Zh.forma', web.sampleWithFile('![[chinese.pdf|300x424]]'))), [[...readFileSync(join(here, 'pdf', 'chinese.pdf'))]]);
  await page.evaluate((s) => web.start(false, s), standIn);
  await page.click('.fw-open-btn');
  await page.click('.fw-row.fw-file');
  await until(page, () => !!document.querySelector('.fw-screen g[data-id="file1"] [data-pdf] image')?.getAttribute('href'), null, 'lost table: the page is drawn', 20000);
  ok(tables >= 2, `lost table: it is asked for again (${tables})`);
  await page.close();
});

console.log(`Web smoke: ${checks} checks`);
await browser.close();
server.close();
if (fails.length) { console.error(`\nFAILED (${fails.length}):\n${fails.map((f) => `  - ${f}`).join('\n')}`); process.exit(1); }
console.log('web smoke ok');
