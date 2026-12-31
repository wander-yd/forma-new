// Map view smoke test: the real map view (src/view.ts) in Chromium, with a stand-in for Obsidian
// (smoke/fake-obsidian.ts), driven with real mouse and touch input. It pins down what the menus offer and
// what copy, cut and paste do, on desktop (right-click) and on a phone (the dark menu and ⋮), so splitting
// the view into modules cannot change them unnoticed. Run with `npm run smoke` (CI and the release run it; smoke/run-all.mjs runs it in two halves at once).
// PLAYWRIGHT_CHROMIUM=<path> uses a Chromium already on the machine.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { deflateSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { connectorChecks } from './connectors.mjs';
import { viewOnlyChecks } from './view-only.mjs';
import { pitchChecks } from './pitch.mjs';
import { tableChecks } from './tables.mjs';
import { localBoardChecks } from './local-board.mjs';
import { localCardChecks } from './local-cards.mjs';
import { sprintBoxChecks } from './sprint-box.mjs';
import { daywheelBoxChecks } from './daywheel-box.mjs';
import { tasksTabChecks } from './tasks-tab.mjs';
import { drawTryChecks } from './draw-try.mjs';
import { phoneBoardChecks } from './phone-board.mjs';
import { ganttChecks } from './gantt.mjs';
import { hostChecks } from './view-host.mjs';
import { viewportChecks } from './viewport.mjs';
import { tabNameChecks } from './tabname.mjs';
import { pageSpaceChecks } from './page-space.mjs';
import { pageListChecks } from './pagelist.mjs';
import { boundaryChecks } from './boundaries.mjs';
import { summaryChecks } from './summaries.mjs';
import { freeFrameChecks } from './free-frames.mjs';
import { focusChecks } from './focus.mjs';
import { hideChecks } from './hide.mjs';
import { doorChecks } from './doors.mjs';
import { noteFileChecks } from './note-file.mjs';
import { pathBarChecks } from './pathbar.mjs';
import { outlineChecks } from './outline.mjs';
import { minimapChecks } from './minimap.mjs';
import { linkChecks } from './links.mjs';
import { searchChecks } from './search.mjs';
import { tagChecks } from './tags.mjs';
import { hoverKeyChecks } from './hoverkeys.mjs';
import { lineLinkChecks } from './line-links.mjs';
import { backlinkChecks } from './backlinks.mjs';
import { pictureChecks } from './pictures.mjs';
import { pictureRowChecks } from './picture-row.mjs';
import { shareChecks } from './share.mjs';
import { friendChecks } from './friend.mjs';
import { sharingChecks } from './sharing.mjs';
import { calendarSettingChecks } from './calendar-settings.mjs';
import { bookChecks } from './books.mjs';
import { bookQuoteChecks } from './book-quotes.mjs';
import { wordChecks } from './word.mjs';
import { pdfPageChecks } from './pdf-pages.mjs';
import { pdfScreenChecks } from './pdf-screen.mjs';
import { sheetScreenChecks } from './sheet-screen.mjs';
import { freePictureChecks } from './free-pictures.mjs';
import { notePageChecks } from './note-page.mjs';
import { diagramChecks } from './diagrams.mjs';
import { flowchartChecks } from './flowchart.mjs';
import { touchSizeChecks } from './touch-size.mjs';
import { topBarChecks } from './top-bar.mjs';
import { notePreviewChecks } from './note-preview.mjs';
import { titleEditorChecks } from './title-editor.mjs';
import { titleLinkChecks } from './title-links.mjs';
import { titleFileChecks } from './title-files.mjs';
import { numberChecks } from './numbers.mjs';
import { linkTitleChecks } from './link-titles.mjs';
import { drawVisibleChecks } from './draw-visible.mjs';
import { farLookChecks } from './far-look.mjs';
import { cardTitleChecks } from './card-titles.mjs';
import { greyBoardChecks } from './grey-boards.mjs';
import { timeWordChecks } from './time-words.mjs';
import { NeedsChromium, WEBKIT_KNOWN, isWebkit, launch, limitPage, phoneOptions } from './engine.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// SHARD=<i>/<n> (i from 1): run every n-th part, starting with the i-th; npm run smoke runs all n at once (smoke/run-all.mjs).
const shard = process.env.SHARD ? process.env.SHARD.match(/^(\d+)\/(\d+)$/) : null;
if (process.env.SHARD && (!shard || +shard[1] < 1 || +shard[1] > +shard[2])) throw new Error(`SHARD must be <i>/<n> with 1 <= i <= n, got ${process.env.SHARD}`);
const out = join(here, '..', 'build', shard ? `smoke-${shard[1]}of${shard[2]}` : 'smoke'); // one folder per shard: they run side by side
// SMOKE_COUNT=1: only count the parts (no build, no browser) and print `SMOKE_COUNT total=<all parts> timed=<the timed ones> ran=<parts this run, with its SHARD and SMOKE_PERF, would run> work=<their seconds by smoke/part-times.json> unlisted=<parts not in that file>`;
// smoke/plan.mjs (the CI planning job) uses it to size the matrix of slices.
const countOnly = !!process.env.SMOKE_COUNT;
let timedSeen = 0;
if (!countOnly) {
  mkdirSync(out, { recursive: true });
  await build({
    entryPoints: [join(here, 'map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(out, 'map.js'),
    alias: { obsidian: join(here, 'fake-obsidian.ts') }, logLevel: 'warning',
  });
  copyFileSync(join(here, 'map.html'), join(out, 'map.html'));
}

const browser = countOnly ? { close: async () => {} } : await launch();
const fails = [];
let checks = 0;
const same = (got, want, what) => {
  checks++;
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) fails.push(`${what}\n    got:  ${g}\n    want: ${w}`);
};
const ok = (cond, what) => { checks++; if (!cond) fails.push(what); };

const openPages = []; // every page a part opened, so a part that skips itself can close them
/** The part running now (parts run one after the other): open() reads it. */
let partNow = { name: '', timed: false };
async function open(mobile, init, href) {
  const page = limitPage(await browser.newPage(mobile
    ? phoneOptions()
    : { viewport: { width: 1200, height: 800 } }));
  openPages.push(page);
  page.on('pageerror', (e) => fails.push(`${mobile ? 'phone' : 'desktop'} page error: ${e}`));
  // The timed parts (SMOKE_PERF=only) read the page's clock, so they sleep for real.
  if (!process.env.SMOKE_REAL_TIME && process.env.SMOKE_PERF !== 'only' && !isWebkit) { // (WebKit sleeps for real: its rendering does not keep step with a page clock that jumps)
    // The plugin's own waits (double-click time, menu tap guard, 200 ms reveal...) run on a page clock that a wait moves ahead
    // instead of sleeping through: every timer due in that time fires in order, so the same events happen in the same order, in a fraction of the time.
    // SMOKE_REAL_TIME=1 sleeps for real (to debug).
    await page.clock.install();
    // the real pause lets the browser deliver what the jump set off (resize and layout work); it is real time, so a slow machine needs more
    page.waitForTimeout = async (ms) => { await page.clock.runFor(ms); await new Promise((r) => setTimeout(r, 40)); };
  }
  // The branch tabs (O1) float over the top of the space: the parts that are not about them leave them off, as a user may (smoke/focus.mjs turns them on).
  await page.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); } catch { /* none */ } });
  // The minimap (O6) sits at the bottom right over the add buttons: the parts that are not about it leave it off, as a user may (smoke/minimap.mjs turns it on).
  await page.addInitScript(() => { try { localStorage.setItem('forma-minimap', 'off'); } catch { /* none */ } });
  // The page list (PT2) stands over the right of the space on a desktop: the parts that are not about it leave it closed, as a user may (smoke/pagelist.mjs opens it).
  await page.addInitScript(() => { try { localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); } catch { /* none */ } });
  // The draw check (I1, docs/design/incremental-redraw.md) compares the page with a full draw after each draw; it costs time, so the timed parts go without.
  if (partNow.timed) await page.addInitScript(() => { window.formaNoDrawCheck = true; });
  const where = `${partNow.name} (${mobile ? 'phone' : 'desktop'})`;
  /** What the check found on this page since the last look, as failures of the part. */
  page.drawCheck = async () => {
    const found = await page.evaluate(() => (typeof map === 'undefined' ? [] : map.drawProblems())).catch(() => []);
    for (const p of found) fails.push(`${where}: the page differs from a full draw: ${p}`);
    // The fuse of the map snapshots (src/store/livesnap.ts): a snapshot that was not what the map is.
    const trips = await page.evaluate(() => (typeof map === 'undefined' ? 0 : map.fuseTrips())).catch(() => 0);
    if (trips) fails.push(`${where}: a snapshot of the map differed from the map ${trips} time(s) (the fuse went)`);
  };
  const close = page.close.bind(page);
  page.close = async (...a) => { if (!page.isClosed()) await page.drawCheck(); return close(...a); };
  if (init) await page.addInitScript(init); // (runs before the plugin starts: for what the page has when Obsidian starts, like Electron's require)
  // ([href]: the same page served over http with "?pdf", for the parts that need a server: smoke/pdf-screen.mjs.)
  await page.goto((href ?? pathToFileURL(join(out, 'map.html')).href) + (mobile ? (href ? '&mobile' : '?mobile') : ''));
  await page.waitForFunction(() => 'map' in window);
  await page.evaluate(() => map.ready());
  const m = (f, arg) => page.evaluate(f, arg);
  const at = (title, where) => m(([t, w]) => map.point(t, w), [title, where]);
  return { page, m, at };
}


// A real PNG of one colour, [w] x [h] (so Chromium can draw it and Forma can read its size).
function makePng(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Menus as the test reads them: titles only, '---' for a separator, a submenu as [title, [items]].
const titles = (items) => items && items.map((i) => (i === '---' ? i : i.sub ? [i.title, titles(i.sub)] : i.title));
const SELECT_ALL = ['---', 'Select All'];

// Each part runs to the end or reports where it stopped; the other part still runs.
// PART=<words>: run only the parts whose name has them (while fixing one).
// SHARD=<i>/<n>: run only the parts whose place in the list is i, i+n, i+2n... (every shard counts all the parts, so each part runs in exactly one).
const partsTook = []; // [name, seconds] of the parts this run ran
let seen = 0, phoneSeen = 0, ran = 0, work = 0, unlisted = 0, skipped = 0, knownFailed = 0;
const partTimes = JSON.parse(readFileSync(join(here, 'part-times.json'), 'utf8')); // seconds per part (smoke/weigh.mjs writes it from CI logs)
const typical = Object.values(partTimes).sort((a, b) => a - b)[Math.floor(Object.keys(partTimes).length / 2)] ?? 1; // a part not listed (a new one) counts as the median
const sliceLoad = shard ? Array(+shard[2]).fill(0) : [];
/** The slice (0-based) with the least work so far gets this part; the first one when equal. */
const lightestSlice = (name) => {
  let best = 0;
  for (let i = 1; i < sliceLoad.length; i++) if (sliceLoad[i] < sliceLoad[best]) best = i;
  sliceLoad[best] += partTimes[name] ?? typical;
  return best;
};
const part = async (name, run) => {
  const place = seen++;
  if (countOnly && !isWebkit && !(name in partTimes)) unlisted++;
  // Parts that time the page ("speed", "performance") must not share the machine with the other slices, so they have their own run:
  // SMOKE_PERF=skip leaves them out (the slices), SMOKE_PERF=only runs just them (run-all.mjs does that once the slices are done).
  const timed = /speed|performance/.test(name);
  if (countOnly && timed) timedSeen++;
  if (isWebkit && !/phone|\(P\d\)/i.test(name)) return; // WebKit runs the phone parts only (SMOKE_BROWSER=webkit, see engine.mjs)
  // the slices of a WebKit run are cut among the phone parts only (so they hold equal numbers of them); the others' by place in the whole list
  const slot = isWebkit ? phoneSeen++ : place;
  // Chromium's slices are cut by how long each part takes (smoke/part-times.json): a part goes to the slice with the least work so far, so the slices
  // end together (cut by place they differed by 40 s). Every slice makes the same choices, so each part still runs in exactly one. The timed parts are
  // cut by place: they are not in the slices in CI.
  const slice = shard && !isWebkit && !timed ? lightestSlice(name) : shard ? slot % +shard[2] : 0;
  if (process.env.SMOKE_PERF === 'skip' && timed) return;
  if (process.env.SMOKE_PERF === 'only' ? !timed : shard && slice !== +shard[1] - 1) return;
  if (process.env.PART && !name.includes(process.env.PART)) return;
  if (countOnly) { ran++; work += partTimes[name] ?? typical; return; } // (only counting: this is a part this run would run)
  ran++;
  const t0 = Date.now();
  const known = isWebkit ? WEBKIT_KNOWN[name] : undefined, failsBefore = fails.length, pagesBefore = openPages.length;
  partNow = { name, timed };
  try { await run(); } catch (e) {
    if (e instanceof NeedsChromium) { // not run on this browser: nothing it did counts, and its pages go
      for (const p of openPages.splice(pagesBefore)) await p.close().catch(() => {});
      fails.splice(failsBefore); // (after the close: closing reads the draw check)
      skipped++; console.log(`  part ${name}: skipped, ${e.message}`); return;
    }
    fails.push(`${name} stopped: ${(process.env.SMOKE_FULL_ERRORS ? e.message : e.message.split('\n')[0])}`);
  }
  for (const p of openPages.slice(pagesBefore)) if (!p.isClosed()) await p.drawCheck(); // (a page the part left open)
  const took = (Date.now() - t0) / 1000;
  partsTook.push([name, took]); // (a part that failed or is a known WebKit failure took its time too)
  if (known) { // a part that is known to fail on WebKit: its failures are printed, not counted; passing is news
    const got = fails.splice(failsBefore);
    if (got.length) { knownFailed++; console.log(`  part ${name}: known WebKit failure (${got.length} checks), ${known}`); return; }
    fails.push(`${name}: now passes on WebKit, take it off WEBKIT_KNOWN in smoke/engine.mjs`);
  }
  console.log(`  part ${name}: ${took.toFixed(1)} s`); // so the slow parts show in CI logs
};

// ================================================================ desktop
await part('desktop', async () => {
  const { page, m, at } = await open(false);
  const settle = () => page.waitForTimeout(450); // past the double-click time and the menu's tap guard
  /** Right-click, in the order Windows fires it (button up, then the context menu). */
  const rightClick = async (p) => {
    await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
  };
  const menuOn = async (title) => {
    let p = await at(title);
    if (title.startsWith('note:')) {
      // A note's middle edits its text; its grip (shown on hover) selects it.
      await page.mouse.move(p.x, p.y, { steps: 2 });
      p = await at(title, 'grip');
    }
    await rightClick(p);
    return m(() => map.menu());
  };
  const pick = async (...path) => { await m((p) => map.pick(p), path); await page.waitForTimeout(50); await settle(); };
  const click = async (title) => { const p = await at(title); await page.mouse.click(p.x, p.y); await settle(); };
  const blank = { x: 1100, y: 60 };

  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'desktop: the map loads');

  // ---- what the right-click menu offers, by kind of topic ----
  // The owner's order (2026-12-23): links; move or change form; marks; then Select (or Branch) and More, which holds
  // what has a key.
  const LEVELS = ['Fold to level', ['Level 1', 'Level 2', 'Level 3']];
  const PRIORITY = ['Priority', ['Priority 1', 'Priority 2', 'Priority 3', 'No priority']];
  const WHEN = ['When', ['Today', 'Tomorrow', 'This week', 'Next week', 'This month', 'This quarter', '---', 'Pick…', 'No time']];
  const STATUS = ['Status', ['Backlog', 'WIP', 'Done']];
  const KEYS = ['Edit', 'Add child', 'Add sibling', '---', 'Cut', 'Copy', 'Paste', 'Duplicate', 'Delete', '---'];
  same(titles(await menuOn('Central')), ['Add link…', 'Copy link', 'Connect to…', 'Add note', '---', 'Copy as outline', ['Turn into', ['Turn into Kanban', 'Turn into Gantt']], ['Add view', ['Kanban', 'Gantt', 'Daywheel']], '---',
    'Pitch', ['Branch', [LEVELS, 'Unfold all', '---', ['Select', ['All Descendants', ...SELECT_ALL]]]],
    ['More', ['Edit', 'Add child', 'Add sibling', '---', 'Copy', 'Paste', '---', 'Tags…']]],
    'right-click the central topic: no Cut, Duplicate or Delete');
  same(await m(() => map.selected()), ['Central'], 'right-click selects the topic');
  await m(() => map.closeMenu()); await settle();
  same(titles(await menuOn('A')), ['Add link…', 'Copy link', 'Connect to…', 'Add note', '---', 'Copy as outline', 'Move to…', ['Turn into', ['Turn into Kanban', 'Turn into Gantt', 'Back to note', 'Turn into Markdown file']], ['Add view', ['Kanban', 'Gantt', 'Daywheel']], 'Boundary', 'Summary', '---', WHEN, 'Reference', '---',
    'Pitch', ['Branch', ['Fold', 'Show this branch only', LEVELS, 'Unfold all', '---',
      ['Select', ['All Descendants', 'All Siblings', 'All Same Level Nodes', ...SELECT_ALL]]]],
    ['More', [...KEYS, ['Status', ['Backlog', 'WIP', 'Done', '---', 'Auto']], PRIORITY, 'Tags…', '---', 'Move to its own file', 'Make it a door to a file…']]],
  'right-click a main topic with subtopics');
  const rows = (items) => items.filter((i) => i !== '---').flatMap((i) => [i, ...(i.sub ? rows(i.sub) : [])]);
  const icons = (await m(() => map.menu())).filter((i) => i !== '---').map((i) => i.icon);
  same(icons, ['link', 'link', 'spline', 'file-text', 'list-ordered', 'folder-input', 'refresh-cw', 'panel-right-open', 'frame', 'braces', 'calendar', 'bookmark', 'presentation', 'list-tree', 'more-horizontal'], 'right-click menu icons');
  // The keys that do the same are written at the right of the rows (Ctrl here; Cmd on a Mac). (When's rows say their days there instead.)
  same(Object.fromEntries(rows((await m(() => map.menu())).filter((i) => i.title !== 'When')).filter((i) => i.key).map((i) => [i.title, i.key])),
    { 'Add note': 'F4', Fold: '/', Edit: 'Space', 'Add child': 'Tab', 'Add sibling': 'Enter', Cut: 'Ctrl+X', Copy: 'Ctrl+C', Paste: 'Ctrl+V', Duplicate: 'Ctrl+D', Delete: 'Del' }, 'right-click menu key hints');
  await m(() => map.closeMenu()); await settle();
  same(titles(await menuOn('A1')), ['Add link…', 'Copy link', 'Connect to…', 'Add note', '---', 'Copy as outline', 'Move to…', ['Turn into', ['Turn into Kanban', 'Turn into Markdown file']], ['Add view', ['Kanban', 'Daywheel']], 'Boundary', 'Summary', '---', WHEN, 'Reference', '---',
    ['Select', ['All Siblings', 'All Same Level Nodes', ...SELECT_ALL]],
    ['More', [...KEYS, STATUS, PRIORITY, 'Tags…', '---', 'Move to its own file', 'Make it a door to a file…']]], 'right-click a subtopic');
  await m(() => map.closeMenu()); await settle();
  same(titles(await menuOn('note:Shopping')), ['Copy link', 'Connect to…', '---', 'Copy as outline', 'Move to…',
    ['Turn into', ['Turn into Kanban', 'Split into Nodes', 'Turn into mind map', 'Turn each paragraph into a node', 'Turn into one node', 'Turn into Markdown file']], 'Boundary', '---',
    ['Branch', ['Show this only', '---', ['Select', ['All Floating Nodes', ...SELECT_ALL]]]],
    ['More', ['Edit', '---', 'Cut', 'Copy', 'Paste', 'Duplicate', 'Delete', '---', 'Tags…']]], 'right-click a note (by its grip)');
  same(await m(() => map.selected()), ['note:Shopping'], 'right-click on a note\'s grip selects the note');
  await m(() => map.closeMenu()); await settle();
  // Mac: Ctrl+click opens the menu on the press (Ctrl held, left button); the button-up is not a click.
  {
    const a = await at('A1');
    await page.mouse.move(a.x, a.y, { steps: 2 });
    await page.keyboard.down('Control');
    await page.mouse.down();
    await m(([x, y]) => map.contextMenu(x, y, { ctrl: true, button: 0 }), [a.x, a.y]);
    await page.mouse.up();
    await page.keyboard.up('Control');
    ok((await m(() => map.menu())) !== null, 'Mac: Ctrl+click opens the right-click menu');
    same(await m(() => map.selected()), ['A1'], 'Mac: Ctrl+click selects just that topic (no Ctrl-toggle)');
    await m(() => map.closeMenu()); await settle();
    await click('A2'); // the button-up was swallowed once; the next plain click works normally
    same(await m(() => map.selected()), ['A2'], 'Mac: a plain click after a Ctrl+click selects normally');
  }
  await rightClick(blank);
  same(titles(await m(() => map.menu())), ['New note', 'New Node', 'New flowchart', '---', 'Paste', 'Paste as separate notes', 'Add Markdown file…', 'Boundary here', '---', 'Search', 'Fit whole map', 'Recentre', 'Turn into page', '---', 'Pitch', 'Share…', 'All keys'], 'right-click empty space');
  same(await m(() => map.selected()), [], 'right-click on empty space clears the selection');
  await m(() => map.closeMenu()); await settle();

  // ---- menu items do what they say ----
  await menuOn('A');
  await pick('Branch', 'Select', 'All Siblings');
  same((await m(() => map.selected())).sort(), ['A', 'B'], 'Select ▸ All Siblings');
  await menuOn('A');
  await pick('Fold');
  same(await m(() => map.tree()), 'Central(A+(A1,A2),B) [note:Shopping/- eggs/- milk]', 'Fold folds both selected main topics that have subtopics');
  await menuOn('A');
  same((await m(() => map.menuItem('Unfold'))) !== null, true, 'a folded topic offers Unfold');
  await pick('Unfold');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'Unfold');
  await menuOn('A');
  await pick('Copy as outline');
  same(await m(() => map.clipboard()), '1. A\n\ta. A1\n\tb. A2', 'Copy as outline puts the branch on the clipboard');

  // ---- status: Status ▸ sets it, the badge shows it, a parent rolls up, undo and the saved file agree ----
  const task = async (title) => {
    const found = JSON.parse(await m(() => map.saved())).flatMap(function walk(x) {
      return [x, ...(x.rootTopic ? walk(x.rootTopic) : []), ...(x.children?.attached ?? []).flatMap(walk)];
    }).find((x) => x.title === title);
    return found?.formaTask;
  };
  same(await m(() => map.badges()), {}, 'status: a map nobody tagged has no badges');
  await menuOn('A1');
  await pick('Status', 'WIP');
  same(await m(() => map.badges()), { A: 'wip', A1: 'wip' }, 'Status ▸ WIP: a hollow-dot badge on the topic, and its parent rolls up to WIP');
  same(await task('A1'), { status: 'wip' }, 'WIP is saved in the file as formaTask');
  same(await m(() => map.selected()), ['A1'], 'setting a status keeps the selection');
  await menuOn('A1');
  same((await m(() => map.menuItem('Status'))).sub.map((i) => !!i.checked), [false, true, false], 'the menu ticks the current status');
  await pick('Status', 'Done');
  same(await m(() => map.badges()), { A: 'wip', A1: 'done' }, 'Done: a tick; A still has a topic not started, so it is under way');
  await menuOn('A2');
  await pick('Status', 'Done');
  same(await m(() => map.badges()), { A: 'done', A1: 'done', A2: 'done' }, 'every topic under A done: A shows done');
  const doneTask = await task('A2');
  ok(doneTask?.status === 'done' && /^\d{4}-\d\d-\d\d$/.test(doneTask.done), 'Done also writes the day it was finished');
  await m(() => map.undo());
  same(await m(() => map.badges()), { A: 'wip', A1: 'done' }, 'undo takes the status back');
  await menuOn('A1');
  await pick('Status', 'Backlog');
  same(await m(() => map.badges()), {}, 'Backlog: no badge');
  same(await task('A1'), undefined, 'Backlog leaves no field in the file');
  await menuOn('A');
  same((await m(() => map.menuItem('Status'))) !== null, true, 'a topic with children takes a status by hand (Kanban PR 4)');
  await m(() => map.closeMenu()); await settle();
  // Several selected: one pick sets them all.
  await menuOn('A');
  await pick('Branch', 'Select', 'All Descendants');
  await menuOn('A1');
  await pick('Status', 'WIP');
  same(await m(() => map.badges()), { A: 'wip', A1: 'wip', A2: 'wip' }, 'Status ▸ applies to every selected topic');
  await m(() => map.undo());
  same(await m(() => map.badges()), {}, 'one undo step for the lot');

  // ---- priority: Priority ▸ sets XMind's marker, the map shows it, any topic (parents too), undo and the file agree ----
  const markers = async (title) => JSON.parse(await m(() => map.saved())).flatMap(function walk(x) {
    return [x, ...(x.rootTopic ? walk(x.rootTopic) : []), ...(x.children?.attached ?? []).flatMap(walk)];
  }).find((x) => x.title === title)?.markers;
  same(await m(() => map.priorities()), {}, 'priority: a map nobody tagged has none');
  await menuOn('A1');
  await pick('Priority', 'Priority 2');
  same(await m(() => map.priorities()), { A1: '2' }, 'Priority ▸ 2: a numbered marker on the topic');
  same(await markers('A1'), [{ markerId: 'priority-2' }], 'saved as XMind\'s own priority marker');
  same(await m(() => map.selected()), ['A1'], 'setting a priority keeps the selection');
  await menuOn('A');
  await pick('Priority', 'Priority 1');
  same(await m(() => map.priorities()), { A: '1', A1: '2' }, 'a topic with children takes a priority too');
  await m(() => map.undo());
  same(await m(() => map.priorities()), { A1: '2' }, 'undo takes it back');
  await menuOn('A1');
  await pick('Priority', 'No priority');
  same(await m(() => map.priorities()), {}, 'No priority: no marker');
  same(await markers('A1'), undefined, 'and no markers field left in the file');

  // ---- copy, cut, paste topics (keys and menu) ----
  await click('B');
  ok(await m(() => map.key('Mod', 'C')), 'Ctrl+C is taken by the map');
  await page.waitForTimeout(50);
  same(await m(() => map.clipboard()), 'B', 'Ctrl+C puts the topic\'s text on the clipboard');
  same((await m(() => map.notices())).at(-1), 'Copied', 'Ctrl+C says Copied');
  await click('A1');
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1(B),A2),B) [note:Shopping/- eggs/- milk]', 'Ctrl+V pastes copied topics under the selected topic');
  same(await m(() => map.selected()), ['B'], 'the pasted topic is selected');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'Ctrl+Z undoes the paste');
  same((await m(() => map.undoButtons()))[1], true, 'after an undo, redo is on');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1(B),A2),B) [note:Shopping/- eggs/- milk]', 'Ctrl+Y redoes it');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  await menuOn('B');
  await pick('Cut');
  same(await m(() => map.tree()), 'Central(A(A1,A2)) [note:Shopping/- eggs/- milk]', 'Cut removes the topic');
  same(await m(() => map.clipboard()), 'B', 'Cut puts its text on the clipboard');
  same(await m(() => map.selected()), ['A'], 'after Cut the selection moves to a neighbour');
  await menuOn('Central');
  await pick('Paste');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'Paste from the menu puts the cut topic back');
  await menuOn('A2');
  await pick('Duplicate');
  same(await m(() => map.tree()), 'Central(A(A1,A2,A2),B) [note:Shopping/- eggs/- milk]', 'Duplicate');
  await m(() => map.key('Mod', 'D'));
  same(await m(() => map.tree()), 'Central(A(A1,A2,A2,A2),B) [note:Shopping/- eggs/- milk]', 'Ctrl+D duplicates');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  await menuOn('A1');
  await pick('Delete');
  same(await m(() => map.tree()), 'Central(A(A2),B) [note:Shopping/- eggs/- milk]', 'Delete');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'back to the start');

  // ---- text from another app, pasted on empty space: a note, and the paste options chip ----
  const before = await m(() => map.current());
  await m(() => map.setClipboard('Plan\n- one\n- two'));
  const spot = { x: 1000, y: 650 };
  await rightClick(spot);
  await pick('Paste');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [note:Plan/- one/- two]', 'Paste on empty space: one note (the default)');
  const box = await at('note:Plan');
  ok(Math.abs(box.x - spot.x) < 4 && Math.abs(box.y - spot.y) < 4, `the note is centred where empty space was right-clicked (${JSON.stringify(box)} vs ${JSON.stringify(spot)})`);
  same(await m(() => map.selected()), ['note:Plan'], 'the pasted note is selected');
  let chip = await m(() => map.chip());
  ok(chip !== null, 'the paste options chip shows after a paste from another app');
  same(await m(() => map.chipText()), '(Ctrl)', 'the chip reads (Ctrl) with a drop-down arrow, like OneNote');
  same(await m(() => map.pasteRow()), null, 'the options are closed until the chip is used');
  const rowModes = (r) => r.modes.map((x) => x.mode);
  const pickOption = async (mode) => {
    const r = await m(() => map.pasteRow());
    const b = r.modes.find((x) => x.mode === mode);
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(50); await settle();
  };
  await page.mouse.click(chip.x, chip.y);
  let row = await m(() => map.pasteRow());
  same(row.label, 'Paste Options:', 'the chip opens a "Paste Options:" row');
  same(rowModes(row), ['note', 'separate', 'map', 'plain'], 'the row has an icon for each way to paste');
  same(row.modes.map((x) => x.icon), ['sticky-note', 'clipboard-list', 'network', 'type'], 'with their icons');
  same(row.modes.filter((x) => x.selected).map((x) => x.mode), ['note'], 'the way it was pasted is selected');
  same(row.modes.filter((x) => x.isDefault).map((x) => x.mode), ['note'], 'the default paste is marked');
  same(row.setDefault.text, 'Set as Default Paste', 'and "Set as Default Paste" is below the icons');
  // One tooltip each: Obsidian shows the aria-label as its own label, so a native title would show a second one on hover.
  same(row.modes.map((x) => x.nativeTitle), [null, null, null, null], 'the icons have no native title (it would be a second tooltip)');
  ok(row.modes.every((x) => x.title.length > 0), 'each icon has one tooltip: its aria-label');
  same((await m(() => map.chipTooltip())).nativeTitle, null, 'the chip has no native title either');
  await page.mouse.click(chip.x, chip.y);
  same(await m(() => map.pasteRow()), null, 'the chip toggles the row closed');
  await page.mouse.click(chip.x, chip.y);
  await pickOption('map');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [Plan(one,two)]', 'an icon re-pastes the same text as a mind map');
  ok(Math.abs((await at('Plan')).y - spot.y) < 40, 're-pasted in the same place');
  same(await m(() => map.pasteRow()), null, 'the row closes after a pick');
  chip = await m(() => map.chip());
  ok(chip !== null, 'the chip stays after a re-paste');
  // Keyboard: Ctrl pressed and released alone opens the row, a letter picks.
  await m(() => map.focus());
  await page.keyboard.press('Control');
  row = await m(() => map.pasteRow());
  ok(row !== null, 'Ctrl alone opens the row');
  same(row.modes.filter((x) => x.selected).map((x) => x.mode), ['map'], 'the row shows the way it is pasted now');
  await page.keyboard.press('Escape');
  same(await m(() => map.pasteRow()), null, 'Escape closes the row');
  ok((await m(() => map.chip())) !== null, 'but keeps the chip');
  same(await m(() => map.selected()), ['Plan'], 'and does not deselect the paste');
  // A real Ctrl+V in this page would also paste (the browser's own paste event; the fake Obsidian has no keymap in front of it): stopped here.
  await m(() => { (window).__noV = (e) => { if (e.key === 'v') e.preventDefault(); }; window.addEventListener('keydown', (window).__noV, true); });
  await page.keyboard.down('Control'); await page.keyboard.press('v'); await page.keyboard.up('Control');
  await m(() => window.removeEventListener('keydown', (window).__noV, true));
  same(await m(() => map.pasteRow()), null, 'Ctrl+V (Ctrl with another key) does not open the row');
  await page.keyboard.down('Control'); await page.mouse.wheel(0, -100); await page.keyboard.up('Control');
  same(await m(() => map.pasteRow()), null, 'Ctrl held to zoom with the wheel does not open the row');
  await page.keyboard.press('Control');
  await page.keyboard.press('x');
  ok((await m(() => map.pasteRow())) !== null, 'a key the row does not use leaves it open');
  await page.keyboard.press('s');
  await page.waitForTimeout(50); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [note:Plan/- one/- two]', 'a letter picks a way: S = separate notes (one block, so one note)');
  same(await m(() => map.pasteRow()), null, 'and closes the row');
  await m(() => map.focus()); // the chip went with the re-paste, and took the keyboard focus with it
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  same(await m(() => map.current()), before, 'one Ctrl+Z takes the paste away, however many times it was re-pasted');
  same(await m(() => map.chip()), null, 'undo hides the chip');

  // Packed view: a second paste beside the first, near the bottom, has no clear place in view, so it stays on the
  // paste spot and overlaps the first, instead of being pushed below the view.
  await m(() => map.setClipboard('Packed one\n- a\n- b\n- c\n- d\n- e\n- f\n- g'));
  await rightClick({ x: 500, y: 700 });
  await pick('Paste');
  const q1 = await at('note:Packed one');
  const low = { x: q1.x + 120, y: 700 };
  await m(() => map.setClipboard('Packed two\n- a\n- b\n- c\n- d'));
  await rightClick(low);
  await pick('Paste');
  const q2 = await at('note:Packed two');
  ok(Math.abs(q2.x - low.x) < 4 && Math.abs(q2.y - low.y) < 4, `a paste with no room in view stays on the paste spot (${JSON.stringify(q2)} vs ${JSON.stringify(low)})`);
  await m(() => map.focus());
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  same(await m(() => map.current()), before, 'two Ctrl+Z take both pastes away');

  await m(() => map.setClipboard('First\n\n\nSecond line'));
  await rightClick(spot);
  await pick('Paste as separate notes');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [note:First] [note:Second line]', 'Paste as separate notes: one note per block');
  const [p1, p2] = [await at('note:First'), await at('note:Second')];
  ok(p2.y > p1.y && Math.abs(p2.x - p1.x) < 60, 'separate notes are stacked one under the other');
  chip = await m(() => map.chip());
  await page.mouse.click(chip.x, chip.y);
  same((await m(() => map.pasteRow())).modes.filter((x) => x.selected).map((x) => x.mode), ['separate'], 'the row remembers separate notes');
  const dflt = (await m(() => map.pasteRow())).setDefault;
  await page.mouse.click(dflt.x, dflt.y);
  same(await m(() => map.defaultPaste()), 'separate', 'Set as Default Paste is remembered');
  same((await m(() => map.notices())).at(-1), 'Default paste set', 'and says so');
  same(await m(() => map.pasteRow()), null, 'and closes the row');
  chip = await m(() => map.chip());
  ok(chip !== null, 'the chip stays');
  await page.mouse.click(chip.x, chip.y);
  same((await m(() => map.pasteRow())).modes.filter((x) => x.isDefault).map((x) => x.mode), ['separate'], 'the row marks the new default');
  await m(() => map.clearDefault());
  await page.keyboard.press('d');
  same(await m(() => map.defaultPaste()), 'separate', 'D sets the default from the keyboard too');
  await m(() => map.focus());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  await m(() => map.setClipboard('One\n\n\nTwo'));
  await rightClick(spot);
  await pick('Paste');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [note:One] [note:Two]', 'Paste follows the default paste');
  await page.mouse.click(blank.x, blank.y); await settle();
  same(await m(() => map.chip()), null, 'pressing the map hides the chip');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  await m(() => map.clearDefault());

  // ---- OneNote with several note containers selected: a plain Ctrl+V makes a note of each (owner, 12-23) ----
  const container = (left, words) => `<div style="direction:ltr;margin-top:0in;margin-left:${left}in;width:2in"><p style="margin:0in">${words}</p></div>`;
  const oneNote = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator content="Microsoft OneNote 15"></head><body><div style="direction:ltr;border-width:100%">${container(0, 'Left box')}${container(3, 'Right box')}</div></body></html>`;
  await m(([h, t]) => map.setClipboardHtml(h, t), [oneNote, 'Left box\r\n\r\nRight box\r\n']);
  await page.mouse.click(blank.x, blank.y); await settle();
  await m(() => map.focus());
  await m(() => map.key('Mod', 'V'));
  await page.waitForFunction(() => map.tree().includes('note:Left box'), null, { timeout: 5000 }).catch(() => {});
  const apart = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [note:Left box] [note:Right box]';
  same(await m(() => map.tree()), apart, 'OneNote containers paste as separate notes');
  chip = await m(() => map.chip());
  await page.mouse.click(chip.x, chip.y);
  same((await m(() => map.pasteRow())).modes.filter((x) => x.selected).map((x) => x.mode), ['separate'], 'and the chip says separate notes');
  await pickOption('note');
  same((await m(() => map.tree())).split('[note:').length, 3, 'One note puts the containers back in one');
  await m(() => map.focus());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'one Ctrl+Z takes it away');

  // ---- a copy made inside Forma, pasted on empty space: the chip offers "Keep as copied" first ----
  await menuOn('note:Shopping'); await m(() => map.closeMenu()); await settle();
  await m(() => map.key('Mod', 'C'));
  await page.waitForFunction(() => map.clipboardHtml().startsWith('<div data-forma="1" '), null, { timeout: 5000 }).catch(() => {});
  await page.mouse.click(blank.x, blank.y); await settle();
  await rightClick(spot);
  await pick('Paste');
  const twin = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [note:Shopping/- eggs/- milk]';
  // The clipboard is read as text and HTML, which can take longer than a fixed wait on a busy machine.
  await page.waitForFunction((t) => map.tree() === t, twin, { timeout: 5000 }).catch(() => {});
  same(await m(() => map.tree()), twin, 'a Forma copy pastes as a second note');
  chip = await m(() => map.chip());
  ok(chip !== null, 'the chip shows after pasting a copy made in Forma too');
  await page.mouse.click(chip.x, chip.y);
  row = await m(() => map.pasteRow());
  same(row.modes.map((x) => x.mode), ['copy', 'note', 'separate', 'map', 'plain'], 'a Forma copy has Keep as copied first');
  same(row.modes.filter((x) => x.selected).map((x) => x.mode), ['copy'], 'and it is the one pasted');
  same(row.modes.filter((x) => x.isDefault).map((x) => x.mode), ['note'], 'the default paste is still marked among the others');
  same(row.setDefault, null, 'Keep as copied has no Set as Default Paste');
  await pickOption('map');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [Shopping(eggs,milk)]', 'the same copy as a mind map');
  await m(() => map.focus());
  await page.keyboard.press('Control');
  await page.keyboard.press('k');
  await page.waitForTimeout(50); await settle();
  same(await m(() => map.tree()), twin, 'K goes back to the copy as it was');
  await m(() => map.focus());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'one Ctrl+Z takes the paste away');

  // ---- a selected note takes pasted text into itself ----
  await menuOn('note:Shopping'); await m(() => map.closeMenu()); await settle();
  same(await m(() => map.selected()), ['note:Shopping'], 'the note is selected');
  await m(() => map.setClipboard('- bread'));
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk/- bread]', 'Ctrl+V on a selected note adds the text to the note');
  same(await m(() => map.chip()), null, 'no chip for a paste into a note');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  await m(() => map.setClipboard('Loose'));
  await click('B');
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(50);
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Loose)) [note:Shopping/- eggs/- milk]', 'text from another app on a selected topic: child topics');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);

  // ---- note actions from the menu, and back ----
  await menuOn('note:Shopping');
  await pick('Turn into', 'Turn into mind map');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [Shopping(eggs,milk)]', 'Turn into mind map');
  same(JSON.stringify(titles(await menuOn('Shopping'))).includes('Back to note'), true, 'a map made from a note offers Back to note');
  await pick('Turn into', 'Back to note');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'Back to note gives the same text');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(50);

  // ---- keys the map takes, and the bars ----
  // The round + and ↳ buttons at the bottom are for a finger: a desktop has the top bar, Tab, Enter and the right-click menu.
  same(await m(() => map.addBar()), null, 'desktop: no round add buttons with a selection');
  await page.keyboard.press('Escape');
  same(await m(() => map.addBar()), null, 'desktop: no round add buttons with nothing selected');
  same(await m(() => map.pills()), { topic: null, blank: null }, 'desktop has no dark selection menu');
  // The phone's round buttons (+ ↳ ✓) are not drawn while typing on a desktop: Enter, Tab and Esc do it (UI review, owner choice 2).
  await m(() => map.select(['A']));
  await page.keyboard.press('Space'); await page.waitForTimeout(150);
  same(await m(() => map.editing() !== null), true, 'desktop: Space opens the title');
  same(await m(() => map.typingRound()), false, 'desktop: no round + ↳ ✓ buttons while typing');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.keyboard.press('ArrowRight');
  same(await m(() => map.selected()), ['Central'], 'an arrow with nothing selected picks the central topic');
  ok(await m(() => map.key('Mod', 'A')), 'Ctrl+A is taken by the map');
  same((await m(() => map.selected())).length, 6, 'Ctrl+A selects every topic');
  same(await m(() => map.saved()), await m(() => map.current()), 'every change is saved to the file');
  await page.close();
});

// Closing a note's editor leaves a caret at the end of the space, where nothing may be drawn for it to stand in: Ctrl+V
// (the browser's own paste) must still reach the map.
await part('paste after a note was typed in (desktop)', async () => {
  const { page, m, at } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const p = await at('note:Shopping');
  await page.mouse.dblclick(p.x, p.y); await settle();
  await page.keyboard.press('Escape'); await settle();
  await m(() => { map.select(['A1']); map.focus(); map.setClipboard('bread'); });
  await page.keyboard.press('Control+v'); await settle();
  same(await m(() => map.tree()), 'Central(A(A1(bread),A2),B) [note:Shopping/- eggs/- milk]', 'the paste is a child of the selected Node');
  await page.close();
});

// A desktop whose main pointer is a finger (a 2-in-1, a touch laptop) keeps the round add buttons, as a phone does.
await part('add buttons on a touch desktop (desktop)', async () => {
  const { page, m } = await open(false, () => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => q === '(pointer: coarse)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : real(q);
  });
  same(await m(() => map.addBar()), [false, false], 'touch desktop: the add buttons show, grey with nothing selected');
  await m(() => map.select(['A']));
  same(await m(() => map.addBar()), [true, true], 'touch desktop: on with a selection');
  await page.close();
});

// ================================================================ phone
await part('phone', async () => {
  const { page, m, at } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
  const tapTopic = async (title) => tap(await at(title));
  const tapPill = async (label) => { await m((l) => map.clickButton(l), label); await page.waitForTimeout(50); await settle(); };
  const pick = async (...path) => { await m((p) => map.pick(p), path); await settle(); };
  const blank = { x: 380, y: 480 };
  // The dark menu sits just above the selected topic and takes taps there, as on a real phone, so some taps
  // below aim around it.

  same(await m(() => map.pills()), { topic: null, blank: null }, 'phone: no dark menu before a tap');
  same(await m(() => map.addBar()), [false, false], 'phone: add bar shows, grey with nothing selected');
  same(await m(() => map.undoButtons()), null, 'phone: no undo buttons before any change');
  await tapTopic('A');
  same((await m(() => map.pills())).topic, ['Edit', 'Cut', 'Copy', 'Paste', 'Delete', '⋮'], 'phone: tapping a topic shows the dark menu');
  same(await m(() => map.addBar()), [true, true], 'phone: add buttons on with a selection');
  await tapTopic('Central');
  same((await m(() => map.pills())).topic, ['Edit', 'Copy', 'Paste', '⋮'], 'phone: the central topic has no Cut or Delete');

  // ⋮ menus
  await tapTopic('A');
  await tapPill('⋮');
  same(titles(await m(() => map.menu())), ['Add note', '---', ['Status', ['Backlog', 'WIP', 'Done', '---', 'Auto']], ['Priority', ['Priority 1', 'Priority 2', 'Priority 3', 'No priority']], 'When…', 'Tags…', '---', 'Fold', 'Show this branch only', ['Fold to level', ['Level 1', 'Level 2', 'Level 3']], 'Unfold all', '---', 'Move to…', ['Turn into', ['Turn into Gantt', 'Back to note', 'Turn into Markdown file']], ['Add view', ['Kanban', 'Gantt', 'Daywheel']], '---', 'Pitch', 'Multi-select', ['More', ['Duplicate', '---', 'Boundary', 'Summary', '---', 'Reference', '---', 'Copy as outline', 'Add link…', 'Copy link', 'Connect to…', '---', 'Move to its own file', 'Make it a door to a file…']]], 'phone: ⋮ on a main topic');
  await pick('Multi-select');
  await tapTopic('B');
  same((await m(() => map.selected())).sort(), ['A', 'B'], 'phone: in multi-select a tap adds a topic');
  await tapPill('⋮');
  same(titles(await m(() => map.menu())).includes('Done selecting'), true, 'phone: ⋮ offers Done selecting');
  await pick('Done selecting');
  await tap(await at('Central', 'left'));
  same(await m(() => map.selected()), ['Central'], 'phone: after Done selecting a tap selects one topic');
  await tapPill('⋮');
  same(titles(await m(() => map.menu())), ['Add note', '---', 'Tags…', '---', 'Fold', ['Fold to level', ['Level 1', 'Level 2', 'Level 3']], 'Unfold all', '---', ['Turn into', ['Turn into Gantt']], ['Add view', ['Kanban', 'Gantt', 'Daywheel']], '---', 'Pitch', 'Multi-select', ['More', ['Copy as outline', 'Add link…', 'Copy link', 'Connect to…']]], 'phone: ⋮ on the central topic');
  await m(() => map.closeMenu()); await settle();
  await tap(await at('note:Shopping'));
  same(await m(() => map.selected()), ['note:Shopping'], 'phone: tapping a note selects it');
  same(await m(() => map.editing()), null, 'phone: …without editing it');
  await tapPill('⋮');
  same(titles(await m(() => map.menu())), ['Tags…', '---', 'Show this only', '---', 'Move to…', ['Turn into', ['Turn into Kanban', 'Split into Nodes', 'Turn into mind map', 'Turn each paragraph into a node', 'Turn into one node', 'Turn into Markdown file']], '---', 'Multi-select', ['More', ['Duplicate', '---', 'Boundary', '---', 'Copy as outline', 'Copy link', 'Connect to…']]], 'phone: ⋮ on a note');
  await m(() => map.closeMenu()); await settle();

  // dark menu actions, and undo / redo buttons
  await tapTopic('B');
  await tapPill('Delete');
  same(await m(() => map.tree()), 'Central(A(A1,A2)) [note:Shopping/- eggs/- milk]', 'phone: Delete');
  same(await m(() => map.undoButtons()), [true, false], 'phone: undo shows after a change');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'phone: the undo button');
  same(await m(() => map.undoButtons()), [false, true], 'phone: then only redo is on');
  await tapTopic('A1');
  await tapPill('Copy');
  same(await m(() => map.clipboard()), 'A1', 'phone: Copy');
  await tapTopic('B');
  await tapPill('Paste');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(A1)) [note:Shopping/- eggs/- milk]', 'phone: Paste under the selected topic');
  await tapTopic('A1');
  await tapTopic('A2');
  await tapPill('Cut');
  same(await m(() => map.tree()), 'Central(A(A1),B(A1)) [note:Shopping/- eggs/- milk]', 'phone: Cut');

  // empty space: first tap clears the selection, the next shows Paste
  await tap(blank);
  same(await m(() => map.pills()), { topic: null, blank: null }, 'phone: first tap on empty space only clears the selection');
  await tap(blank);
  same((await m(() => map.pills())).blank, ['New note', 'New Node', 'New flowchart', 'Paste', 'Add Markdown file…', 'Add files…', 'Boundary here', 'Share…', 'Pitch'], 'phone: a tap on empty space with nothing selected shows Paste');
  await m(() => map.setClipboard('Call Sam\n- flights\n- hotel'));
  await tapPill('Paste');
  same(await m(() => map.tree()), 'Central(A(A1),B(A1)) [note:Shopping/- eggs/- milk] [note:Call Sam/- flights/- hotel]', 'phone: Paste on empty space makes a note');
  const chip = await m(() => map.chip());
  ok(chip !== null, 'phone: the paste options chip shows');
  await tap(chip);
  const prow = await m(() => map.pasteRow());
  same(prow.modes.map((x) => x.mode), ['note', 'separate', 'map', 'plain'], 'phone: the chip opens the paste options row');
  ok(prow.modes.every((x) => x.h >= 36), 'phone: the icons are big enough to tap');
  await tap(prow.modes.find((x) => x.mode === 'map'));
  same(await m(() => map.tree()), 'Central(A(A1),B(A1)) [note:Shopping/- eggs/- milk] [Call Sam(flights,hotel)]', 'phone: re-paste as a mind map');
  await page.close();
});

// ================================================================ quick capture (phone)
// docs: the phone design doc (2026-12-10). Type; @ opens a list of branches with their path; the picked one
// becomes a chip; Save puts the text there as the branch's last child. No branch: Inbox. # tags what is captured.
await part('quick capture (phone)', async () => {
  const { page, m } = await open(true);
  const settle = () => page.waitForTimeout(300);
  const box = '.forma-capture-editor .fn-editor';
  const panel = () => m(() => map.capturePanel());
  const click = async (sel) => { const r = await page.locator(sel).first().boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await settle(); };

  await m(() => map.openCapture());
  await settle();
  same((await panel()).chip, 'Inbox', 'capture: it starts on Inbox');
  ok(await page.evaluate((s) => document.activeElement === document.querySelector(s), box), 'capture: the cursor is in the text box');
  await page.keyboard.type('Walk 10 min @b');
  same((await panel()).rows, ['BCentral › B'], 'capture: typing @b lists B with its path');
  await page.keyboard.type('x');
  same((await panel()).rows, [], 'capture: no branch matches @bx: no list');
  await page.keyboard.press('Backspace');
  await click('.forma-capture-row');
  same((await panel()).chip, 'Central › B', 'capture: the picked branch shows as the chip');
  same((await panel()).text, 'Walk 10 min', 'capture: the @word leaves the text');
  await page.keyboard.press('Enter');
  await page.keyboard.type('slowly');
  await click('.forma-capture-buttons button.mod-cta');
  same((await panel()).open, false, 'capture: Save closes the panel');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Walk 10 min)) [note:Shopping/- eggs/- milk]', 'capture: it is B\'s last child');
  ok((await m(() => map.notices())).includes('Added to Central › B'), 'capture: a notice says where it went');
  same(await m(() => map.topicNote('Walk 10 min')), 'slowly', 'capture: the first line is the title, the next line its note');

  // Save and next keeps the panel and the branch; no branch goes to Inbox, made the first time.
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Milk');
  await click('.forma-capture-buttons button:not(.mod-cta)');
  same((await panel()).open, true, 'capture: Save and next keeps the panel open');
  same((await panel()).text, '', 'capture: …with an empty box');
  await page.keyboard.type('Eggs');
  await page.keyboard.press('Control+Enter');
  same((await panel()).open, false, 'capture: Ctrl+Enter saves and closes');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Walk 10 min),Inbox(Milk,Eggs)) [note:Shopping/- eggs/- milk]', 'capture: no branch: Inbox, made once');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Walk 10 min),Inbox(Milk)) [note:Shopping/- eggs/- milk]', 'capture: one undo takes one capture back');

  // The capture notice's Undo takes out what was added, the Inbox it made too, and only while it is unchanged.
  await m(() => map.select(['A1']));
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Temp');
  await page.keyboard.press('Control+Enter');
  same(await m(() => map.selected()), ['A1'], 'capture: the selection stays where it was');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Walk 10 min)) [note:Shopping/- eggs/- milk]', 'capture: back to before Inbox');
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Fresh');
  await page.keyboard.press('Control+Enter');
  ok((await m(() => map.tree())).includes('Inbox(Fresh)'), 'capture: Fresh is in Inbox');
  ok(await m(() => map.undoCapture()), 'capture: the notice Undo works');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Walk 10 min)) [note:Shopping/- eggs/- milk]', 'capture: the Inbox it made is gone too');

  // # tags the capture: Enter picks, the word leaves the text, the tag shows as a chip and goes on the Node.
  const rowNames = () => page.locator('.forma-inline-list .forma-inline-row').evaluateAll((r) => r.map((x) => x.dataset.row));
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Call Ann #wai');
  same(await rowNames(), ['Waiting', 'new:wai'], 'capture: #wai lists the tags in use and the new word');
  await page.keyboard.press('Escape'); await settle();
  same([await rowNames(), (await panel()).open], [[], true], 'capture: Escape hides the tag list, not the panel');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('i');
  await page.keyboard.press('Enter');
  same([(await panel()).tags, (await panel()).text], [['Waiting'], 'Call Ann'], 'capture: Enter picks the tag, the word leaves the text');
  await page.keyboard.type(' #Extra');
  await click('.forma-inline-row');
  same((await panel()).tags, ['Waiting', 'Extra'], 'capture: a tap picks a second tag');
  await click('.forma-capture-tag[data-tag="Extra"]');
  same((await panel()).tags, ['Waiting'], 'capture: a tap on a tag chip takes it off');
  await click('.forma-capture-buttons button.mod-cta');
  same(await m(() => map.labels('Call Ann')), ['Waiting'], 'capture: the Node has the tag');

  // !1 to !3 set the priority: a tap picks on a phone, the word leaves the text, the chip can be tapped off.
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Pay rent !1');
  same(await rowNames(), ['p1'], 'capture: !1 offers Priority 1');
  await click('.forma-inline-row');
  same([(await panel()).priority, (await panel()).text], ['P1 ×', 'Pay rent'], 'capture: a tap picks the priority, the word leaves the text');
  await click('.forma-capture-priority');
  same((await panel()).priority, '', 'capture: a tap on the priority chip takes it off');
  await page.keyboard.type(' !2');
  await click('.forma-inline-row');
  // A draft keeps it: close and open again.
  await m(() => map.closeCapture());
  await m(() => map.openCapture());
  await settle();
  same((await panel()).priority, 'P2 ×', 'capture: the draft keeps the priority');
  await click('.forma-capture-buttons button.mod-cta');
  same(await m(() => map.priorities()), { 'Pay rent': '2' }, 'capture: the Node has the priority');

  // Desktop keys: Enter picks, Save and next starts the next one with none.
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Book flight ！３');
  await page.keyboard.press('Enter');
  same((await panel()).priority, 'P3 ×', 'capture: full-width !3 picked by Enter');
  await click('.forma-capture-buttons button:not(.mod-cta)');
  same((await panel()).priority, '', 'capture: the next capture starts with none');
  await page.keyboard.type('!1');
  await page.keyboard.press('Enter');
  await click('.forma-capture-buttons button.mod-cta');
  same((await m(() => map.tree())).includes('!1'), true, 'capture: a priority with no words is saved as the words');

  // An @ right after a line break (Shift+Enter) picks a branch too; a tag with only an empty to-do is still saved.
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Tea');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('@b');
  same((await panel()).rows[0], 'BCentral › B', 'capture: @ after Shift+Enter lists the branches');
  await m(() => map.closeCapture());
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace');
  await page.keyboard.type('[] #Home');
  await page.keyboard.press('Enter');
  same((await panel()).tags, ['Home'], 'capture: a tag picked in an empty to-do');
  await click('.forma-capture-buttons button.mod-cta');
  same([(await panel()).open, (await m(() => map.tree())).includes('#Home')], [false, true], 'capture: only tags and a bare mark: saved, the tag as words');

  // Enter on the @ list picks the first row; × on the chip goes back to Inbox.
  await m(() => map.openCapture(['a']));
  await settle();
  await page.keyboard.type('@');
  same((await panel()).rows[0], 'ACentral › A', 'capture: @ alone lists recent branches first');
  await page.keyboard.press('Enter');
  same((await panel()).chip, 'Central › A', 'capture: Enter picks the first row');
  await click('.forma-capture-chip button');
  same((await panel()).chip, 'Inbox', 'capture: × goes back to Inbox');
  await page.close();
});

// Under the tags of a "#word": a branch to put it under, and a Node that is there already, to open instead of typing it again.
// (Saved with Ctrl+Enter: a tap on the Save button gives no click on Playwright's WebKit, smoke/engine.mjs.)
for (const phone of [true, false]) await part(`quick capture finds (${phone ? 'phone' : 'desktop'})`, async () => {
  const { page, m } = await open(phone);
  const panel = () => m(() => map.capturePanel());
  const rows = () => page.locator('.forma-inline-list .forma-inline-row').evaluateAll((r) => r.map((x) => x.dataset.row.replace(/:(under|open):.*/, ':$1')));
  const type = async (text) => { await page.keyboard.type(text); await page.waitForSelector('.forma-inline-more'); };
  const capture = async () => { await m(() => map.openCapture()); await page.waitForTimeout(200); };
  const press = async (sel) => {
    const r = await page.locator(sel).first().boundingBox();
    if (phone) await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); else await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  };

  await capture();
  await type('Walk #b');
  same(await rows(), ['new:b', 'more:under'], 'finds: #b offers the new tag, then branch B to put it under');
  await press('.forma-inline-more');
  same([(await panel()).chip, (await panel()).text, (await panel()).tags, await rows()], ['Central › B', 'Walk', [], []], 'finds: a press picks the branch; the word leaves the text, no tag');
  await page.keyboard.press('Control+Enter');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Walk)) [note:Shopping/- eggs/- milk]', 'finds: saved under B');

  await capture();
  await type('Buy #eggs');
  same(await rows(), ['new:eggs', 'more:open'], 'finds: the words of a note box are found');
  const box = await page.locator('.forma-inline-more').boundingBox(), win = page.viewportSize();
  ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= win.width && box.y + box.height <= win.height, `finds: the row is on the screen (${JSON.stringify(box)})`);
  ok(!phone || box.height >= 44, `finds: a finger's row is 44 px (${box.height})`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/finds-${phone ? 'phone' : 'desktop'}.png` });
  await page.keyboard.press('Enter');
  same([(await panel()).tags, (await panel()).text], [['eggs'], 'Buy'], 'finds: Enter still takes the tag, not what is listed under it');
  await type(' #a1');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  same((await panel()).open, false, 'finds: the keys reach a row; opening closes the panel');
  ok((await m(() => map.notices())).includes('Open Map.forma A1'), 'finds: it goes to the Node');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Walk)) [note:Shopping/- eggs/- milk]', 'finds: nothing was added');
  await capture();
  same([(await panel()).text, (await panel()).tags], ['Buy', ['eggs']], 'finds: what was typed waits for next time, without the word that found');
  await m(() => map.closeCapture());
  await page.close();
});

// The same on a desktop: a real mouse picks the priority and saves.
await part('quick capture priority (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(300);
  const click = async (sel) => { await page.locator(sel).first().click(); await settle(); };
  await m(() => map.openCapture());
  await settle();
  await page.keyboard.type('Renew passport !1');
  await click('.forma-inline-row');
  same((await m(() => map.capturePanel())).priority, 'P1 ×', 'capture: a click picks the priority');
  await click('.forma-capture-buttons button.mod-cta');
  same(await m(() => map.priorities()), { 'Renew passport': '1' }, 'capture: the Node has the priority');
  await page.close();
});

// A day typed in words (TD1, todoist-style.md): marked as it is typed, shown as a chip; a tap makes it words again. A
// Chinese input method, here CDP's, is left alone until its word is in.
await part('quick capture day words (phone)', async () => {
  const { page, m } = await open(true);
  const cdp = await page.context().newCDPSession(page);
  const settle = () => page.waitForTimeout(150);
  const panel = () => m(() => map.capturePanel());
  const openPanel = async (initial = '') => { await m((t) => map.openCapture([], false, t), initial); await settle(); };
  const save = async () => { await page.locator('.forma-capture-buttons button.mod-cta').tap(); await settle(); };
  const seen = async () => { const p = await panel(); return [p.marked, p.when, p.text]; };
  await openPanel();
  // Pinyin being composed, then the word: the text is what was chosen, once.
  for (const t of ['m', 'ming', 'mingtian']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
  await cdp.send('Input.insertText', { text: '明天' });
  await page.keyboard.type('开会');
  await settle();
  same(await seen(), ['明天', 'Fri 25 Dec ×', '明天开会'], 'day words: typed with an input method, marked, with a chip');
  await save();
  same(await m(() => [map.dated('开会'), map.tree().includes('Inbox(开会)')]), [{ start: '2026-12-25' }, true], 'day words: the Node has the day, the words left the title');
  // A tap on the marked word: plain words again, also after a close and a reopen (the draft).
  await openPanel();
  await page.keyboard.type('tomorrow never dies');
  await settle();
  await page.locator('.forma-when-word').tap();
  await settle();
  same(await seen(), ['', '', 'tomorrow never dies'], 'day words: a tap on the word makes it words again');
  await m(() => map.closeCapture());
  await openPanel();
  same((await panel()).when, '', 'day words: and it stays so in the draft');
  await save();
  same(await m(() => map.dated('tomorrow never dies')), null, 'day words: saved as words, no day');
  // The chip's × does the same; a repeat is only said.
  await openPanel();
  await page.keyboard.type('Water plants on Friday');
  await settle();
  same((await panel()).marked, 'on Friday', 'day words: "on" goes with the day');
  await page.locator('.forma-capture-when').tap();
  await settle();
  same([(await panel()).marked, (await panel()).when], ['', ''], 'day words: × on the chip too');
  await page.keyboard.type(' every Monday');
  await settle();
  same([(await panel()).repeat, (await panel()).when], [true, ''], 'day words: repeating is said, and no day is made of it');
  await save();
  // Text that came with the panel is not read; what is typed after it is.
  await openPanel('Report due tomorrow');
  same((await panel()).when, '', 'day words: a shared text is not read');
  await page.keyboard.type(' 周五');
  await settle();
  same((await panel()).marked, '周五', 'day words: what is typed after it is');
  await page.keyboard.press('Control+Enter');
  await settle();
  same(await m(() => map.dated('Report due tomorrow')), { start: '2026-12-25' }, 'day words: the typed day counts');
  // TD2: a typed hour goes into that hour of the Daywheel; the Node has the day. The notice's Undo takes both back.
  await openPanel();
  await page.keyboard.type('明天下午3点开会呀');
  await settle();
  same(await seen(), ['明天下午3点', 'Fri 25 Dec, 15:00 ×', '明天下午3点开会呀'], 'typed hour: day and hour marked in one, with a chip');
  await save();
  const hours = () => m(() => (map.dayFile('2026-12-25')?.hours ?? []).map((h) => [h.hour, h.label]));
  same([await m(() => map.dated('开会呀')), await hours()], [{ start: '2026-12-25' }, [[15, '开会呀']]], 'typed hour: the Node has the day, the Daywheel 15:00 has its name');
  ok((await m(() => map.notices())).some((n) => n.includes('Inbox, Fri 25 Dec, 15:00 – 16:00')), `typed hour: the notice says the hour (${await m(() => map.notices())})`);
  // The hour has words now: not written over, until Put here.
  await openPanel();
  await page.keyboard.type('call Ann tomorrow 3:30pm');
  await settle();
  same((await panel()).when, 'Fri 25 Dec, 15:30 ×', 'typed hour: the chip keeps the minutes');
  await save();
  same([await m(() => map.dated('call Ann')), await hours()], [{ start: '2026-12-25' }, [[15, '开会呀']]], 'typed hour: an hour with words is left as it is');
  ok(await m(() => map.noticeButton('Put here')), 'typed hour: …and Put here is offered');
  await settle();
  same(await hours(), [[15, 'call Ann']], 'typed hour: Put here puts it there');
  await m(() => map.noticeButton('Undo'));
  await settle();
  same([await hours(), await m(() => map.tree().includes('call Ann'))], [[[15, '开会呀']], false], 'typed hour: Undo takes the Node out and gives the hour its words back');
  // An hour alone: today, since 15:00 is still to come (it is 10:00 here).
  await openPanel();
  await page.keyboard.type('下午3点 喝茶');
  await settle();
  same((await panel()).when, 'Thu 24 Dec, 15:00 ×', 'typed hour: an hour alone is today');
  await save();
  same(await m(() => [map.dated('喝茶'), map.dayFile('2026-12-24').hours.map((h) => [h.hour, h.label])]), [{ start: '2026-12-24' }, [[15, '喝茶']]], 'typed hour: …and saved so');
  // A paste is not read, also after undo and redo. (A real paste event, with its clipboard data.)
  await openPanel();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'Ship it tomorrow');
    document.querySelector('.forma-capture-editor .fn-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await settle();
  same([(await panel()).text, (await panel()).when], ['Ship it tomorrow', ''], 'day words: a paste is not read');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+Shift+z');
  await settle();
  same([(await panel()).text, (await panel()).when], ['Ship it tomorrow', ''], 'day words: nor after undo and redo');
  // A shared text put after a draft is not read either, also when the draft's line is then deleted.
  await m(() => map.closeCapture());
  await openPanel('call tomorrow');
  await page.locator('.forma-capture-editor .fn-editor > *').first().click({ position: { x: 1, y: 5 } });
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Delete');
  await settle();
  same([(await panel()).text, (await panel()).when], ['call tomorrow', ''], 'day words: nor a text shared onto a draft');
  await page.close();
});

// ================================================================ quick capture with the formatted editor (phone)
// docs/design/phone-notes.md section 6 (P5): the capture text is the note editor with a short row of buttons: @, #, B, •, ☐,
// 📷 🖼 📎. Pictures and files go in at the caret, saved as attachments; the first line is the title.
await part('quick capture formatting and files (phone)', async () => {
  const { page, m } = await open(true);
  const settle = () => page.waitForTimeout(300);
  const panel = () => m(() => map.capturePanel());
  const barBtn = async (face) => {
    const r = await page.locator('.forma-capture-bar button', { hasText: face }).first().boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
  };
  const tapBar = async (face) => { const p = await barBtn(face); await page.touchscreen.tap(p.x, p.y); await settle(); };
  const png = Buffer.from(makePng(60, 40, [40, 160, 90]));
  const choose = async (face, files) => {
    const p = await barBtn(face);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.touchscreen.tap(p.x, p.y)]);
    await chooser.setFiles(files);
    await settle();
  };

  await m(() => map.openCapture([], true));
  await settle();
  same((await panel()).bar, ['@', '#', 'B', '•', '☐', '📷', '🖼', '📎'], 'capture editor: the short bar shows');
  const sizes = await Promise.all(['@', '#', 'B', '📷', '📎'].map(barBtn));
  ok(sizes.every((b) => b.w >= 44 && b.h >= 44), 'capture editor: every button is at least 44 px');

  // @ types an @ and the branch list opens; Escape hides the list but keeps the panel. # opens the tag list.
  await tapBar('@');
  ok((await panel()).text === '@' && (await panel()).rows.length > 0, 'capture editor: the @ button types @ and the list opens');
  await page.keyboard.press('Escape'); await settle();
  same((await panel()).rows, [], 'capture editor: Escape hides the @ list');
  same((await panel()).open, true, 'capture editor: …and the panel stays');
  await page.keyboard.press('Backspace');
  await tapBar('#');
  ok((await panel()).text === '#', 'capture editor: the # button types #');
  same(await page.locator('.forma-inline-list .forma-inline-row').evaluateAll((r) => r.map((x) => x.dataset.row)), ['Waiting', 'Home'], 'capture editor: …and the tag list opens');
  const list = await page.locator('.forma-inline-list').boundingBox();
  ok(list.x >= 0 && list.y >= 0 && list.x + list.width <= page.viewportSize().width && list.y + list.height <= page.viewportSize().height, `capture editor: the tag list is on screen (${JSON.stringify(list)})`);
  await page.keyboard.press('Escape'); await settle();
  await page.keyboard.press('Backspace');
  await page.keyboard.type('Buy');
  await tapBar('B');
  await page.keyboard.type(' milk');
  await tapBar('B');
  await page.keyboard.press('Enter');
  await tapBar('•');
  await page.keyboard.type('2 litres');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await tapBar('☐');
  await page.keyboard.type('pay');
  ok(/^Buy milk\W*2 litres\W*pay$/.test((await panel()).text), `capture editor: bold, a bullet and a to-do are typed (${JSON.stringify((await panel()).text)})`);

  // 📎: a PDF goes in at the caret as its own line; nothing chosen changes nothing.
  await choose('📎', [{ name: 'paper.pdf', mimeType: 'application/pdf', buffer: Buffer.from([37, 80, 68, 70]) }]);
  ok((await panel()).pictures === 1, 'capture editor: a chosen file shows in the text');
  await choose('📎', []);
  ok((await panel()).pictures === 1, 'capture editor: a picker closed with nothing changes nothing');
  await page.touchscreen.tap(...(await page.locator('.forma-capture-buttons button.mod-cta').first().boundingBox().then((r) => [r.x + r.width / 2, r.y + r.height / 2])));
  await settle();
  same((await panel()).open, false, 'capture editor: Save closes the panel');
  ok((await m(() => map.tree())).includes('Inbox(Buy milk)'), `capture editor: the title is plain words, no ** (${await m(() => map.tree())})`);
  const note = await m(() => map.topicNote('Buy milk'));
  ok(note.includes('- 2 litres') && note.includes('- [ ] pay') && note.includes('![[paper.pdf]]'), `capture editor: the rest is the note with its list, to-do and file (${JSON.stringify(note)})`);

  // A picture first: its name is the title, and the line stays in the note; the camera asks for one picture.
  await m(() => map.openCapture([], true));
  await settle();
  await choose('📷', [{ name: 'image.png', mimeType: 'image/png', buffer: png }]);
  ok((await panel()).pictures === 1, 'capture editor: 📷 puts the photo in');
  await page.keyboard.type('shelf');
  await page.keyboard.press('Control+Enter'); await settle();
  const titles = await m(() => map.tree());
  ok(/Inbox\(Buy milk,Pasted image \d+\)/.test(titles), `capture editor: a photo first: its name is the title (${titles})`);
  ok(/!\[\[Pasted image \d+\.png\|60x40\]\]/.test(await m(([t]) => map.topicNote(t), [titles.match(/Pasted image \d+/)[0]])), 'capture editor: …and the photo line is in its note, with its size');

  // 🖼: several pictures at once; Save and next keeps the panel with an empty editor.
  await m(() => map.openCapture([], true));
  await settle();
  await page.keyboard.type('Two');
  await choose('🖼', [{ name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }]);
  // Two files are read and saved one after the other: on a busy machine that can outlast settle(), so wait for both (up to 5 s).
  await page.waitForFunction(() => window.map.capturePanel().pictures >= 2, null, { timeout: 5000 }).catch(() => {});
  same((await panel()).pictures, 2, 'capture editor: 🖼 takes several pictures');
  await page.touchscreen.tap(...(await page.locator('.forma-capture-buttons button:not(.mod-cta)').first().boundingBox().then((r) => [r.x + r.width / 2, r.y + r.height / 2])));
  await settle();
  ok((await panel()).open && (await panel()).text === '' && (await panel()).pictures === 0, 'capture editor: Save and next leaves an empty editor');
  await page.keyboard.type('Next');
  same((await panel()).text, 'Next', 'capture editor: …that takes typing at once');
  // Escape closes with text typed: it is kept for the next time.
  await m(() => map.closeCapture()); await settle();
  same((await panel()).open, false, 'capture editor: closing the panel');
  await m(() => map.openCapture([], true));
  await settle();
  same((await panel()).text, 'Next', 'capture editor: unsaved text comes back');
  await page.close();
});

// ================================================================ Move to… (phone)
// docs: the phone design doc (2026-12-10). ⋮ › Move to… opens a search box of branches with their whole path;
// typing narrows it; the picked branch gets the topic as its last child, in one undo step.
await part('move to (phone)', async () => {
  const { page, m, at } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
  const tapPill = async (label) => { await m((l) => map.clickButton(l), label); await page.waitForTimeout(50); await settle(); };
  const pick = async (...path) => { await m((p) => map.pick(p), path); await settle(); };

  await tap(await at('A1'));
  await tapPill('⋮');
  await pick('Move to…');
  const box = await m(() => map.suggest(''));
  ok(box !== null, 'move to: ⋮ › Move to… opens a search box');
  same(box?.rows, ['CentralCentral', 'ACentral › A', 'A2Central › A › A2', 'BCentral › B'], 'move to: it lists every branch but A1 itself, title then path');
  same((await m(() => map.suggest('b')))?.rows, ['BCentral › B'], 'move to: typing narrows the list');
  ok(!(await m(() => map.tapBackdrop())) && !(await m(() => map.searchOpen())), 'move to: a tap outside closes the search box');
  await tapPill('⋮');
  await pick('Move to…');
  ok(await m(() => map.searchOpen()), 'move to: it opens again');
  await m(() => map.choose('b', 0)); await settle();
  same(await m(() => map.tree()), 'Central(A(A2),B(A1)) [note:Shopping/- eggs/- milk]', 'move to: A1 is now under B');
  same(await m(() => map.selected()), ['A1'], 'move to: it stays selected');
  ok((await m(() => map.notices())).includes('Moved to Central › B'), 'move to: a notice says where it went');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'move to: one undo puts it back');

  // The most recent branch comes first next time; a note can move too.
  await tap(await at('note:Shopping'));
  await tapPill('⋮');
  await pick('Move to…');
  same((await m(() => map.suggest('')))?.rows[0], 'BCentral › B', 'move to: the branch used last is listed first');
  await m(() => map.choose('', 0)); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B(Shopping))', 'move to: a floating note joins the branch');
  await page.close();
});

// ================================================================ when (planner A2)
// Right-click › When gives a Node a time, its label is drawn; Pick… opens a window whose buttons take a real click.
const timeOf = async (m, title) => {
  const all = JSON.parse(await m(() => map.saved())).flatMap(function walk(x) {
    return [x, ...[...(x.rootTopic ? [x.rootTopic] : []), ...(x.children?.attached ?? []), ...(x.children?.detached ?? [])].flatMap(walk)];
  });
  return all.find((x) => x.title === title)?.formaDate ?? null;
};
await part('when menu (desktop)', async () => {
  const { page, m, at } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const menuOn = async (title) => {
    const p = await at(title);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
  };
  await menuOn('A1');
  await m((p) => map.pick(p), ['When', 'This week']); await settle();
  ok(/^\d{4}-W\d\d$/.test((await timeOf(m, 'A1'))?.in ?? ''), 'when: This week is saved on the Node');
  ok((await page.locator('[data-forma="when"]').count()) === 1, 'when: the Node wears its time label');
  await menuOn('A1');
  await m((p) => map.pick(p), ['When', 'Pick…']); await settle();
  // Down from the month to its second week, then its first day.
  const press = async (selector) => { await page.locator(selector).first().click(); await settle(); };
  ok((await page.locator('.fn-when-pick').count()) === 1, 'when: Pick… opens the window');
  await press('.fn-when-pick .fn-when-cells .fn-when-cell');
  await press('.fn-when-pick .fn-when-cells .fn-when-cell');
  ok((await page.locator('.fn-when-pick').count()) === 0, 'when: a day closes the window');
  ok(/^\d{4}-\d\d-\d\d$/.test((await timeOf(m, 'A1'))?.start ?? ''), 'when: the day picked is saved');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  ok(!!(await timeOf(m, 'A1'))?.in, 'when: one undo brings the week back');
  await page.close();
});

await part('when sheet (phone)', async () => {
  const { page, m, at } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
  await tap(await at('A1'));
  await m((l) => map.clickButton(l), '⋮'); await settle();
  await m((p) => map.pick(p), ['When…']); await settle();
  const week = page.locator('.fn-whensheet [data-when="week"]');
  ok((await week.count()) === 1, 'when: ⋮ › When… opens the sheet');
  const b = await week.boundingBox();
  ok(b.height >= 44, 'when: a choice is at least 44 px high');
  await tap({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  ok(!!(await timeOf(m, 'A1'))?.in, 'when: a tap on This week saves it');
  ok((await page.locator('.fn-whensheet').count()) === 0, 'when: the sheet closes');
  await page.close();
});

// ================================================================ note gestures (phone)
// docs: the phone design doc (2026-12-10). A tap selects a note and a second tap edits it; a 300 ms hold anywhere on
// it lifts it, free in both directions; a drag without the hold pans; only the round handle changes its width.
await part('note gestures (phone)', async () => {
  const { page, m, at } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  const finger = async (from, holdMs, path) => {
    await touch('touchStart', from);
    await page.waitForTimeout(holdMs);
    for (const p of path) { await touch('touchMove', p); await page.waitForTimeout(16); }
    await touch('touchEnd'); await settle();
  };
  const lerp = (a, b, n = 6) => Array.from({ length: n }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n }));
  const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
  const rect = (t) => m((x) => map.rect(x), t);
  const N = 'note:Shopping';
  const near = (a, b, what) => ok(Math.abs(a - b) < 3, `${what} (got ${a.toFixed(1)}, want ${b.toFixed(1)})`);

  // Tap selects; a second tap opens the note page (smoke/note-page.mjs); a tap on its text types there (P2).
  const editFromPage = async () => { await tap(await m(() => map.pagePoint('.fn-page-body .fn-note'))); };
  await tap(await at(N));
  same(await m(() => map.selected()), [N], 'phone note: a tap on its text selects it');
  same(await m(() => map.editing()), null, 'phone note: …and does not open the editor');
  ok((await m(() => map.pills())).topic !== null, 'phone note: …and shows the dark menu');
  await tap(await at(N));
  ok((await m(() => map.notePage())) !== null, 'phone note: a second tap opens its page');
  same(await m(() => map.editing()), null, 'phone note: …and does not open the editor');
  await editFromPage();
  same(await m(() => map.editing()), 'Shopping\n- eggs\n- milk', 'phone note: a tap on the page\'s text types in the note');
  same(await m(() => document.querySelectorAll('textarea').length), 0, 'phone note: …in the note editor, not a text box');
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.editing()), null, 'phone note: Done closes the editor');
  await m(() => map.clickButton('Close')); await settle();

  // A hold anywhere on it lifts it, and it follows the finger diagonally.
  const r0 = await rect(N), v0 = await m(() => map.viewport());
  const from = await at(N);
  await finger(from, 400, lerp(from, { x: from.x + 60, y: from.y + 80 }));
  const r1 = await rect(N), v1 = await m(() => map.viewport());
  same(v1, v0, 'phone note: a held drag does not pan the map');
  near(r1.left - r0.left, 60, 'phone note: a held drag moves it right');
  near(r1.top - r0.top, 80, 'phone note: …and down at the same time');
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'phone note: it stays a floating note');

  // A drag without the hold pans the map.
  const p2 = await at(N);
  await finger(p2, 0, lerp(p2, { x: p2.x - 50, y: p2.y }));
  const v2 = await m(() => map.viewport());
  near(v2.tx - v1.tx, -50, 'phone note: a quick drag on it pans the map');

  // Its edge no longer changes the width; the round handle does. (Lifting it selected it: clear that first, or the
  // tap would edit it.)
  await tap({ x: 380, y: 120 }); // empty space (not near the search button at the top right: a finger there would press it)
  await tap(await at(N));
  same(await m(() => map.selected()), [N], 'phone note: selected again');
  same(await m(() => map.editing()), null, 'phone note: …not editing, so its edges are live');
  const r3 = await rect(N), v3 = await m(() => map.viewport());
  const edge = { x: r3.right - 3, y: r3.top + 4 }; // on the edge, clear of the handle in its middle
  await finger(edge, 0, lerp(edge, { x: edge.x + 60, y: edge.y }));
  const r4 = await rect(N);
  near(r4.right - r4.left, r3.right - r3.left, 'phone note: a drag from its right edge leaves its width alone');
  const v4 = await m(() => map.viewport());
  near(v4.tx - v3.tx, 60, 'phone note: …it pans the map instead');
  // A second tap just inside the right edge, near the handle, still edits (the handle reaches only 6 px in).
  const inside = { x: r4.right - 16, y: (r4.top + r4.bottom) / 2 };
  await tap(inside);
  ok((await m(() => map.notePage())) !== null, 'phone note: a tap just inside its right edge opens the page');
  await editFromPage();
  same(await m(() => map.editing()), 'Shopping\n- eggs\n- milk', 'phone note: …and a tap on its text types in it');
  ok(await m(() => map.handle()) === null, 'phone note: no handle while editing');
  await m(() => map.clickButton('Done')); await settle();
  await m(() => map.clickButton('Close')); await settle();
  const h = await m(() => map.handle());
  ok(h !== null, 'phone note: a selected note shows its round width handle');
  if (h) {
    // (The page moved the map to bring the note up: measure again from here.)
    const r4 = await rect(N), v4 = await m(() => map.viewport());
    ok(Math.abs(h.x - r4.right) < 3 && Math.abs(h.y - (r4.top + r4.bottom) / 2) < 3, 'phone note: the handle sits at the middle of its right edge');
    await finger(h, 0, lerp(h, { x: h.x + 60, y: h.y }));
    const r5 = await rect(N);
    same(await m(() => map.viewport()), v4, 'phone note: dragging the handle does not pan');
    near(r5.right - r5.left, r4.right - r4.left + 60, 'phone note: dragging the handle widens it');
    near(r5.left, r4.left, 'phone note: …its left edge stays');
    near(r5.top, r4.top, 'phone note: …and its top stays');
  }
  await tap({ x: 380, y: 120 }); // empty space (not near the search button at the top right: a finger there would press it)
  same(await m(() => map.handle()), null, 'phone note: no handle once it is not selected');

  // Held and dropped on a topic, it attaches there.
  const n = await at(N), b = await at('B');
  await finger(n, 400, lerp(n, b, 10));
  const t = await m(() => map.tree());
  ok(!t.includes('[note:') && t.includes('Shopping'), `phone note: held and dropped on a topic, it joins the map (${t})`);
  await page.close();
});

// ================================================================ double-click on empty space: a new note
// Xmind: double-click empty space makes a floating topic. Here it is a floating note with the caret in it
// (desktop and phone). Left empty it leaves nothing behind; typed in, Ctrl+Z takes it away in one step.
await part('new note by double-click (desktop)', async () => {
  const { page, m, at } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const TREE = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]';
  const blank = { x: 900, y: 600 };
  const dbl = async (p) => { await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(60); };
  const noteCount = async () => (await m(() => map.tree())).split('[note:').length - 1;

  same(await m(() => map.tree()), TREE, 'double-click: the map loads');
  await dbl(blank);
  same(await m(() => map.tree()), TREE + ' [note:]', 'double-click on empty space adds an empty floating note');
  same(await m(() => map.editing()), '', 'double-click: the caret is in it, ready to type');
  await page.keyboard.type('Call Sam');
  same(await m(() => map.editing()), 'Call Sam', 'double-click: typing goes into the new note');
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.tree()), TREE + ' [note:Call Sam]', 'double-click: Escape keeps what was typed');
  const r = await m((t) => map.rect(t), 'note:Call Sam');
  ok(r.left <= blank.x && blank.x <= r.right && r.top <= blank.y && blank.y <= r.bottom && blank.x - r.left < 20 && blank.y - r.top < 20,
    `double-click: the new note starts right where it was clicked (note ${r.left.toFixed(0)},${r.top.toFixed(0)} to ${r.right.toFixed(0)},${r.bottom.toFixed(0)}; click ${blank.x},${blank.y})`);
  same((await m(() => map.undoButtons()))?.[0], true, 'double-click: the new note can be undone');

  // Ctrl+Z takes the whole new note away in one step (not just its text), Ctrl+Y brings it back.
  await m(() => map.focus());
  await page.keyboard.press('Control+z'); await settle();
  same(await m(() => map.tree()), TREE, 'double-click: one Ctrl+Z removes the new note');
  await page.keyboard.press('Control+y'); await settle();
  same(await m(() => map.tree()), TREE + ' [note:Call Sam]', 'double-click: redo brings it back');

  // Nothing typed: the empty note goes away and leaves no undo step.
  await page.keyboard.press('Control+z'); await settle(); // back to TREE; the redo list now holds the note

  // New note in the right-click menu of empty space: the same note, where the menu was asked for.
  const spot = { x: 760, y: 610 };
  await page.mouse.click(spot.x, spot.y, { button: 'right' }); await m(() => map.pick(['New note'])); await settle();
  same(await m(() => map.editing()), '', 'New note: an empty note opens with the caret in it');
  await page.keyboard.type('From menu');
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.tree()), TREE + ' [note:From menu]', 'New note: what was typed is kept');
  const made = await m((t) => map.rect(t), 'note:From menu');
  ok(made.left <= spot.x && spot.x <= made.right && made.top <= spot.y && spot.y <= made.bottom, 'New note: the note is where the menu was asked for');
  await m(() => map.focus());
  await page.keyboard.press('Control+z'); await settle();
  same(await m(() => map.tree()), TREE, 'New note: one Ctrl+Z takes it away');
  const undoBefore = await m(() => map.undoButtons());
  await dbl({ x: 700, y: 650 });
  same(await m(() => map.editing()), '', 'double-click again: an empty note opens');
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.tree()), TREE, 'an empty new note is deleted when nothing was typed');
  same(await m(() => map.undoButtons()), undoBefore, 'an empty new note leaves no undo step (and keeps redo)');
  await dbl({ x: 700, y: 650 });
  await page.mouse.click(1100, 120); await settle(); // tap away
  same(await m(() => map.tree()), TREE, 'tapping away from an empty new note deletes it too');

  // Only real empty space counts.
  const a = await at('A');
  await page.mouse.dblclick(a.x, a.y); await page.waitForTimeout(60);
  same(await noteCount(), 1, 'double-click on a topic does not add a note');
  same(await m(() => map.editing()), 'A', 'double-click on a topic edits it, as before');
  await page.keyboard.press('Escape'); await settle();
  const n = await at('note:Shopping');
  await page.mouse.dblclick(n.x, n.y); await page.waitForTimeout(60);
  same(await noteCount(), 1, 'double-click on a note does not add another');
  same(await m(() => map.editing()), 'Shopping\n- eggs\n- milk', 'double-click on a note edits it');
  await page.keyboard.press('Escape'); await settle();

  // One click, or two slow ones, are not a double-click: the single click still clears the selection / shows Paste.
  await page.mouse.click(blank.x, blank.y); await settle();
  await page.mouse.click(blank.x, blank.y); await settle();
  same(await noteCount(), 1, 'two slow clicks on empty space add no note');
  await page.close();
});

// The words-only text of a copy with pictures goes on the clipboard, the text as written rides in its HTML
// (attach/richcopy.ts): a paste into a note or title being typed must read that, or the pictures are gone.
await part('cut with pictures, paste while typing (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const text = '![[p0.png|200x120]]\n\nwords\n\n1. one\n\t![[p1.png|200x60]]';
  await m((bytes) => { map.vaultPut('Attachments/p0.png', bytes); map.vaultPut('Attachments/p1.png', bytes); }, [...makePng(200, 120, [90, 90, 90])]);
  const [id] = await m((t) => map.addNotes([{ text: t, x: 250, y: -100 }]), text);
  await settle();
  const r = await m((i) => map.noteBox(i), id);
  await page.mouse.click((r.left + r.right) / 2, r.top + 3); await settle(); // (into the text)
  await page.keyboard.press('Escape'); await settle(); // the box stays selected
  await m(() => map.key('Mod', 'X')); await settle();
  await page.waitForFunction(() => map.clipboardHtml().includes('data-forma-text'), null, { timeout: 5000 }).catch(() => {});
  await page.mouse.dblclick(900, 600); await page.waitForTimeout(60); // a new note somewhere else
  await m(() => map.pasteHtml(map.clipboardHtml(), map.clipboard())); // what the browser's own paste hands the editor
  await page.keyboard.press('Escape'); await settle();
  const made = await m(() => map.noteIds().filter((i) => i !== 'note').map((i) => map.noteTextOf(i)));
  same(made, [text], 'the pasted note keeps the pictures of the cut one');
  // The editor's own right-click Paste reads the clipboard itself.
  await page.mouse.dblclick(250, 650); // another new note await page.waitForTimeout(60);
  const e = await m(() => map.noteEditor().rect);
  await m(([x, y]) => map.contextMenu(x, y), [e.x + 4, e.y + 4]);
  await m(() => map.pick(['Paste'])); await settle();
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.noteTextOf(map.noteIds().at(-1))), text, 'right-click Paste keeps them too');
  // In a code block the words go in as they are, so the picture lines must still be there.
  const [code] = await m(() => map.addNotes([{ text: '```\nx\n```', x: -200, y: 120 }]));
  await settle();
  const c = await m((k) => map.noteBox(k), code);
  await page.mouse.click((c.left + c.right) / 2, (c.top + c.bottom) / 2); await page.waitForTimeout(60);
  await m(() => map.pasteHtml(map.clipboardHtml(), map.clipboard()));
  await page.keyboard.press('Escape'); await settle();
  const inCode = await m((k) => map.noteTextOf(k), code);
  ok(inCode.startsWith('```') && inCode.includes('![[p0.png|200x120]]') && inCode.includes('![[p1.png|200x60]]'), `into a code block: the picture lines are there (${JSON.stringify(inCode)})`);
  await page.close();

  // The plain text box of a title (a phone's) reads the same HTML.
  const phone = await open(true);
  const a = await phone.at('A');
  await phone.page.touchscreen.tap(a.x, a.y); await phone.page.waitForTimeout(100);
  await phone.page.touchscreen.tap(a.x, a.y); await phone.page.waitForTimeout(100);
  await phone.m(() => map.pasteHtml('<div data-forma="1" data-forma-text="A ![[p0.png]]"><p>A</p></div>', 'A'));
  same(await phone.m(() => map.editing()), 'A ![[p0.png]]', 'phone title box: the picture is pasted with the words');
  await phone.page.close();
});

await part('new note by double-tap (phone)', async () => {
  const { page, m } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const TREE = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]';
  const blank = { x: 300, y: 560 };
  const dtap = async (p) => { await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(80); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(80); };

  const v0 = await m(() => map.viewport());
  await dtap(blank);
  same(await m(() => map.tree()), TREE + ' [note:]', 'phone: a double tap on empty space adds an empty note');
  await settle();
  same(await m(() => map.viewport()), v0, 'phone: the map under the page does not move while the new note is typed');
  same(await m(() => map.editing()), '', 'phone: the caret is in it');
  await page.keyboard.type('Buy milk');
  same(await m(() => map.editing()), 'Buy milk', 'phone: typing goes into the new note');
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.tree()), TREE + ' [note:Buy milk]', 'phone: Done keeps it');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), TREE, 'phone: the undo button removes the new note in one step');

  await dtap({ x: 380, y: 700 });
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.tree()), TREE, 'phone: an empty new note is deleted by Done');
  same(await m(() => map.pills()), { topic: null, blank: null }, 'phone: …and no dark menu is left for it');

  // Undo reached some other way while the new note is still open: what was typed is kept first, then undone as one step.
  await dtap({ x: 380, y: 700 });
  await page.keyboard.type('x');
  await m(() => map.undo()); await settle();
  same(await m(() => map.tree()), TREE, 'phone: Undo while a new note is open keeps nothing half-made');

  // New note on the bar of empty space: the same note as a double tap, typed in its page.
  await page.touchscreen.tap(blank.x, blank.y); await settle();
  await m(() => map.clickButton('New note')); await settle();
  same(await m(() => map.editing()), '', 'phone: New note opens with the caret in it');
  await page.keyboard.type('From bar');
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.tree()), TREE + ' [note:From bar]', 'phone: New note keeps what was typed');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), TREE, 'phone: …and undo takes it away in one step');

  // A single tap, or a slow second tap, is not a double tap: with nothing selected a tap shows Paste, the next hides it.
  await page.touchscreen.tap(blank.x, blank.y); await settle();
  same((await m(() => map.pills())).blank, ['New note', 'New Node', 'New flowchart', 'Paste', 'Add Markdown file…', 'Add files…', 'Boundary here', 'Share…', 'Pitch'], 'phone: a single tap on empty space still shows Paste');
  await page.touchscreen.tap(blank.x, blank.y); await settle();
  same(await m(() => map.tree()), TREE, 'phone: two slow taps add no note');
  same((await m(() => map.pills())).blank, null, 'phone: …the second one hides Paste, as before');
  await page.close();
});

// "New Node" on empty space (phone todo: "tap cant choose to create node"): a floating Node, typed in at once, as a note is.
await part('new Node from empty space (phone)', async () => {
  const { page, m } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const TREE = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]';
  const blank = { x: 300, y: 560 };
  const newNode = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); await m(() => map.clickButton('New Node')); await settle(); };

  await newNode(blank);
  same(await m(() => map.editing()), '', 'phone: New Node opens with the caret in it');
  await page.keyboard.type('Idea');
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.tree()), TREE + ' [Idea]', 'phone: New Node makes a floating Node, not a note');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), TREE, 'phone: …and one undo takes it away');

  await newNode(blank);
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.tree()), TREE, 'phone: an empty new Node is taken away again');

  // The typing bar's Add child keeps the new Node and goes on under it.
  await newNode(blank);
  await page.keyboard.type('Top');
  await m(() => map.clickButton('Add child (Tab)')); await settle();
  await page.keyboard.type('Under');
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.tree()), TREE + ' [Top(Under)]', 'phone: a child of the new Node is added from the typing bar');

  // Only a tag typed and picked: the words stay as typed, not a blank Node.
  await newNode({ x: 300, y: 700 });
  await page.keyboard.type('#idea');
  await page.keyboard.press('Tab'); await settle();
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.tree()), TREE + ' [Top(Under)] [#idea]', 'phone: a tag alone is kept as the words of the Node');
  await page.close();
});

await part('new Node from empty space (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const TREE = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]';
  const spot = { x: 760, y: 610 };
  await page.mouse.click(spot.x, spot.y, { button: 'right' }); await m(() => map.pick(['New Node'])); await settle();
  same(await m(() => map.editing()), '', 'New Node: opens with the caret in it');
  await page.keyboard.type('From menu');
  await page.keyboard.press('Enter'); await settle();
  same(await m(() => map.tree()), TREE + ' [From menu]', 'New Node: a floating Node with the words');
  const r = await m(() => map.rect('From menu'));
  ok(r.left <= spot.x && spot.x <= r.right && r.top <= spot.y && spot.y <= r.bottom, 'New Node: it is where the menu was asked for');
  await m(() => map.focus());
  await page.keyboard.press('Control+z'); await settle();
  same(await m(() => map.tree()), TREE, 'New Node: one Ctrl+Z takes it away');
  await page.mouse.click(spot.x, spot.y, { button: 'right' }); await m(() => map.pick(['New Node'])); await settle();
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.tree()), TREE, 'New Node: Escape with nothing typed leaves nothing');
  await page.close();
});

// ================================================================ box selection (desktop)
// Docs: the XMind research notes (not published), "Box (marquee) selection". A left-drag on empty space draws a box; touching
// a topic is enough; the selection follows the box live; Ctrl / Shift adds; a right-drag pans.
await part('box select (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const rect = (t) => m((x) => map.rect(x), t);
  const sel = async () => (await m(() => map.selected())).sort();
  const [rb, ra, rc] = [await rect('B'), await rect('A'), await rect('Central')];
  const mid = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  // Empty spot below B, over A's and B's left edge: a box from here up to A touches A and B only (A1 and A2
  // are further right).
  const col = Math.min(ra.left, rb.left) + 4;
  const start = { x: col, y: Math.max(ra.bottom, rb.bottom) + 160 };
  const toB = { x: col + 12, y: rb.bottom - 4 }, toA = { x: col + 12, y: ra.top + 4 };
  ok(await m(([x, y]) => document.elementFromPoint(x, y)?.closest('g[data-id]') === null, [start.x, start.y]), 'the start spot is empty space');

  // The box grows with the mouse; B is touched by its edge only.
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 30, start.y - 60, { steps: 4 });
  same(await sel(), [], 'a box over empty space selects nothing');
  const o = await m(() => map.boxOverlay());
  ok(o && Math.abs(o.width - 30) < 2 && Math.abs(o.height - 60) < 2, `the box is drawn under the mouse (${JSON.stringify(o)})`);
  await page.mouse.move(toB.x, toB.y, { steps: 6 });
  same(await sel(), ['B'], 'a box touching the corner of B selects it');
  await page.mouse.move(toA.x, toA.y, { steps: 6 });
  same(await sel(), ['A', 'B'], 'growing the box selects A as well');
  await page.mouse.move(toB.x, toB.y, { steps: 6 });
  same(await sel(), ['B'], 'shrinking the box away from A gives it up again (live)');
  await page.mouse.move(toA.x, toA.y, { steps: 6 });
  await page.mouse.up();
  same(await m(() => map.boxOverlay()), null, 'the box disappears when the mouse is let go');
  same(await sel(), ['A', 'B'], '…and the selection stays');
  same(await m(() => map.multiMode()), false, 'desktop has no multi-select mode or bar');
  same(await m(() => map.selectBar()), null, 'desktop: no multi-select bar');

  // A plain box replaces the selection; with Ctrl it adds; edge-touching only does not hit.
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(toB.x, toB.y, { steps: 5 });
  await page.mouse.up();
  same(await sel(), ['B'], 'a new box replaces the selection');
  await page.keyboard.down('Control');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(toA.x, ra.bottom - 4, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  same(await sel(), ['A', 'B'], 'Ctrl + box adds to the selection');
  // Dragging back up-left works too (any direction).
  await page.mouse.move(mid(rc).x + 200, mid(rc).y - 150);
  await page.mouse.down();
  await page.mouse.move(mid(rc).x, mid(rc).y, { steps: 5 });
  await page.mouse.up();
  ok((await sel()).includes('Central'), 'the central topic is hit like any other');

  // Near the edge of the view the map scrolls, and the box keeps growing with it.
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const e0 = await m(() => map.viewport());
  await page.mouse.move(2, start.y - 20, { steps: 4 });
  await page.waitForTimeout(300);
  const e1 = await m(() => map.viewport());
  ok(e1.tx - e0.tx > 10, `the map scrolls while the box is held at the edge (${e0.tx} to ${e1.tx})`);
  const eo = await m(() => map.boxOverlay());
  ok(eo && eo.width > 100, 'the box is still drawn, and wider than the mouse moved');
  await page.mouse.move(start.x, start.y, { steps: 4 });
  await page.mouse.up();

  // A click on empty space still clears the selection; no box is left behind.
  await page.mouse.click(start.x, start.y); await settle();
  same(await sel(), [], 'a click on empty space deselects');
  same(await m(() => map.boxOverlay()), null, 'a click draws no box');

  // Dragging a topic still moves it (it is not a box), and the right button pans instead of boxing.
  const before = await m(() => map.viewport());
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(start.x - 80, start.y - 50, { steps: 5 });
  same(await m(() => map.boxOverlay()), null, 'a right-drag draws no box');
  await page.mouse.up({ button: 'right' });
  const after = await m(() => map.viewport());
  ok(Math.abs(after.tx - before.tx + 80) < 2 && Math.abs(after.ty - before.ty + 50) < 2, `a right-drag pans the map (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
  same(await sel(), [], 'a right-drag selects nothing');
  same(await m(() => map.menuCount()), 0, 'a right-drag opens no menu');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 60, start.y - 40, { steps: 5 });
  await page.mouse.up();
  same(await m(() => map.viewport()), after, 'a left-drag on empty space does not pan any more');

  // The right button never resizes: dragging from a selected topic's border pans.
  await page.mouse.click(...(({ x, y }) => [x, y])(mid(await rect('A')))); await settle();
  const ar = await rect('A');
  const vr0 = await m(() => map.viewport());
  const treeBefore = await m(() => map.tree());
  await page.mouse.move(ar.right + 3, (ar.top + ar.bottom) / 2);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(ar.right + 43, (ar.top + ar.bottom) / 2, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  same(await m(() => map.tree()), treeBefore, 'a right-drag from a border changes nothing in the map');
  ok(Math.abs((await m(() => map.viewport())).tx - vr0.tx - 40) < 2, 'a right-drag from a border pans');
  same(await m(() => map.menuCount()), 0, 'and opens no menu');

  // A right-click without moving still opens the menu, with either order of events (Windows: after the
  // button is up; Linux and Mac: on the press).
  const spot = mid(await rect('A1'));
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down({ button: 'right' });
  await m(([x, y]) => map.contextMenu(x, y), [spot.x, spot.y]);
  await page.mouse.up({ button: 'right' });
  same(await m(() => map.menuCount()), 1, 'right-click, menu event on the press (Linux / Mac): the menu opens once, after the button is up');
  same(await sel(), ['A1'], '…for the topic under the mouse');
  await m(() => map.closeMenu()); await settle();

  // Touching topics, then the menu works on every selected one (the map moved with the right-drag: aim again).
  const [qa, qb] = [await rect('A'), await rect('B')];
  const col2 = Math.min(qa.left, qb.left) + 4;
  await page.mouse.move(col2, Math.max(qa.bottom, qb.bottom) + 160);
  await page.mouse.down();
  await page.mouse.move(col2 + 12, qb.bottom - 4, { steps: 5 });
  await page.mouse.move(col2 + 12, qa.top + 4, { steps: 5 });
  await page.mouse.up();
  same(await sel(), ['A', 'B'], 'boxed A and B again');
  const bp = mid(await rect('B'));
  await page.mouse.move(bp.x, bp.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await m(([x, y]) => map.contextMenu(x, y), [bp.x, bp.y]);
  same(await sel(), ['A', 'B'], 'right-click on a boxed topic keeps the whole selection');
  await m(() => map.pick(['Delete'])); await settle();
  same(await m(() => map.tree()), 'Central [note:Shopping/- eggs/- milk]', 'the menu\'s Delete removes every boxed topic');
  await page.close();
});

// ================================================================ Escape ends a drag (desktop)
// Escape while a Node is lifted, or a box is drawn, ends it: letting go afterwards drops and selects nothing new.
await part('Escape ends a drag (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const rect = (t) => m((x) => map.rect(x), t);
  const sel = async () => (await m(() => map.selected())).sort();
  const treeBefore = await m(() => map.tree());
  const ra = await rect('A');
  const a = { x: (ra.left + ra.right) / 2, y: (ra.top + ra.bottom) / 2 };
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 150, a.y + 220, { steps: 8 });
  await page.keyboard.press('Escape');
  await page.mouse.move(a.x + 160, a.y + 230, { steps: 3 });
  await page.mouse.up(); await settle();
  same(await m(() => map.tree()), treeBefore, 'Escape while carrying a Node: letting go moves nothing');

  // A box: Escape clears it and the selection it began with returns; moving on does not select again.
  await page.mouse.click(a.x, a.y); await settle();
  same(await sel(), ['A'], 'A is selected');
  const start = { x: ra.left + 4, y: ra.bottom + 160 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, ra.top + 4, { steps: 8 });
  ok((await sel()).length > 1 || (await sel())[0] !== 'A', 'the box selected something else');
  await page.keyboard.press('Escape');
  same(await m(() => map.boxOverlay()), null, 'Escape takes the box away');
  same(await sel(), ['A'], 'and gives the selection back');
  await page.mouse.move(start.x + 20, ra.top + 8, { steps: 3 });
  await page.mouse.up();
  same(await sel(), ['A'], 'moving on and letting go selects nothing new');
  await page.close();
});

// ================================================================ box selection (phone)
// A finger that stays put for 300 ms on empty space starts a box; moving before that pans.
await part('box select (phone)', async () => {
  const { page, m } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  /** One finger: down at [from], wait [holdMs], move along [path], then up (or stay down with [keepDown]). */
  const finger = async (from, holdMs, path, keepDown = false) => {
    await touch('touchStart', from);
    await page.waitForTimeout(holdMs);
    for (const p of path) { await touch('touchMove', p); await page.waitForTimeout(16); }
    if (!keepDown) { await touch('touchEnd'); await settle(); }
  };
  const lerp = (a, b, n = 6) => Array.from({ length: n }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n }));
  const rect = (t) => m((x) => map.rect(x), t);
  const sel = async () => (await m(() => map.selected())).sort();
  const [ra, rb] = [await rect('A'), await rect('B')];
  const aim = (a, b) => { const col = Math.min(a.left, b.left) + 4; return { s: { x: col, y: Math.max(a.bottom, b.bottom) + 120 }, toB: { x: col + 12, y: b.bottom - 4 }, toA: { x: col + 12, y: a.top + 4 } }; };
  const start = aim(ra, rb).s;
  const blankSpot = { x: 380, y: 480 };
  const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
  ok(await m(([x, y]) => document.elementFromPoint(x, y)?.closest('g[data-id]') === null, [start.x, start.y]), 'phone: the start spot is empty space');

  // Moving at once pans.
  const v0 = await m(() => map.viewport());
  await finger(start, 0, lerp(start, { x: start.x - 40, y: start.y - 40 }));
  const v1 = await m(() => map.viewport());
  ok(Math.abs(v1.tx - v0.tx) > 20 && Math.abs(v1.ty - v0.ty) > 20, `phone: a finger that moves at once pans the map (${JSON.stringify(v0)} to ${JSON.stringify(v1)})`);
  same(await m(() => map.boxOverlay()), null, 'phone: a pan draws no box');
  same(await sel(), [], 'phone: a pan selects nothing');
  // The map moved by the pan: aim again.
  const [pa, pb] = [await rect('A'), await rect('B')];
  const { s: s2, toA: a2, toB: b2 } = aim(pa, pb);

  // Holding 300 ms, then dragging, draws the box; the bar opens when a second topic is touched.
  await finger(s2, 400, lerp(s2, b2), true);
  same(await sel(), ['B'], 'phone: long-press on empty space, then drag: the box selects B');
  ok((await m(() => map.boxOverlay())) !== null, 'phone: the box is drawn while the finger is down');
  same(await m(() => map.selectBar()), null, 'phone: one topic does not open the multi-select bar');
  for (const p of lerp(b2, a2)) { await touch('touchMove', p); await page.waitForTimeout(16); }
  same(await sel(), ['A', 'B'], 'phone: dragging on selects A too');
  same(await m(() => map.selectBar()), ['Cut', 'Copy', 'Paste', 'Delete', '\u22ee', 'Done'], 'phone: the bar opens as soon as two topics are selected');
  for (const p of lerp(a2, b2)) { await touch('touchMove', p); await page.waitForTimeout(16); }
  same(await sel(), ['B'], 'phone: the box shrinks live');
  same((await m(() => map.selectBar())) !== null, true, 'phone: the bar stays when the count drops back to one');
  for (const p of lerp(b2, a2)) { await touch('touchMove', p); await page.waitForTimeout(16); }
  await touch('touchEnd'); await settle();
  same(await m(() => map.boxOverlay()), null, 'phone: the box goes when the finger lifts');
  same(await sel(), ['A', 'B'], 'phone: the selection stays');
  same(await m(() => map.multiMode()), true, 'phone: the bar means multi-select mode');
  same((await m(() => map.pills())).topic, null, 'phone: the dark topic menu gives way to the bar');
  same(await m(() => map.addBar()), null, 'phone: so does the add bar');

  // The bar acts on every selected topic.
  await m(() => map.clickButton('Copy')); await page.waitForTimeout(50);
  same(await m(() => map.clipboard()), 'A\n\tA1\n\tA2\nB', 'phone: bar Copy copies every selected topic (A with its subtopics, and B)');
  await m(() => map.clickButton('Delete')); await settle();
  same(await m(() => map.tree()), 'Central [note:Shopping/- eggs/- milk]', 'phone: bar Delete deletes every selected topic');
  await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'phone: undo brings them back');

  // A tap in the mode toggles one topic; Done closes the bar and clears the selection.
  await m(() => map.select(['A', 'B']));
  const bp = await rect('B');
  await page.touchscreen.tap((bp.left + bp.right) / 2, (bp.top + bp.bottom) / 2); await settle();
  same(await sel(), ['A'], 'phone: in the mode a tap removes a topic');
  same((await m(() => map.selectBar())) !== null, true, 'phone: the bar stays at one topic');
  // Xmind: only Done closes the bar. A tap on empty space does nothing; a tap on the last selected topic
  // unselects it, and the bar stays.
  await tap(blankSpot);
  same(await sel(), ['A'], 'phone: a tap on empty space in the mode keeps the selection');
  same((await m(() => map.selectBar())) !== null, true, 'phone: …and the bar');
  same(await m(() => map.multiMode()), true, 'phone: …and the mode');
  const ap = await rect('A');
  await page.touchscreen.tap((ap.left + ap.right) / 2, (ap.top + ap.bottom) / 2); await settle();
  same(await sel(), [], 'phone: a tap on the last selected topic unselects it');
  same((await m(() => map.selectBar())) !== null, true, 'phone: …the bar stays');
  same((await m(() => map.pills())).blank, null, 'phone: no Paste menu on empty space in the mode');
  await tap(blankSpot);
  same((await m(() => map.selectBar())) !== null, true, 'phone: and still stays after a tap on empty space with nothing selected');
  await m(() => map.clickButton('Done')); await settle();
  same(await m(() => map.selectBar()), null, 'phone: Done closes the bar');
  same(await sel(), [], 'phone: Done clears the selection');
  same(await m(() => map.multiMode()), false, 'phone: Done leaves multi-select mode');
  same((await m(() => map.addBar())) !== null, true, 'phone: the add bar is back');

  // A box over a note picks the note.
  const rn = await rect('note:Shopping');
  const s3 = { x: rn.right + 60, y: rn.bottom + 60 }; // away from the edges, where the map would scroll
  await finger(s3, 400, lerp(s3, { x: rn.right - 10, y: rn.bottom - 10 }), false);
  same(await sel(), ['note:Shopping'], 'phone: a box picks a note');
  same(await m(() => map.selectBar()), null, 'phone: one note selected by a box does not open the bar');
  await page.close();
});

// Tab in a note box indents (it used to leave the box: in Obsidian another plugin's hotkey took the key).
await part('note box: Tab indents', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const focused = () => m(() => document.activeElement?.classList.contains('fn-editor') ?? false);
  await page.mouse.dblclick(900, 600); await page.waitForTimeout(60);
  // The note editor: "- " starts a list, Enter makes the next item.
  await page.keyboard.type('- one\ntwo');
  await page.keyboard.press('Tab');
  same(await focused(), true, 'Tab: the caret stays in the note');
  same(await m(() => map.editing()), '- one\n\t- two', 'Tab indents the line the caret is in');
  await page.keyboard.type('!');
  same(await m(() => map.editing()), '- one\n\t- two!', 'Tab: typing goes on where it was');
  await page.keyboard.press('Shift+Tab');
  same(await focused(), true, 'Shift+Tab: the caret stays in the note');
  same(await m(() => map.editing()), '- one\n- two!', 'Shift+Tab takes the indent back');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Control+z');
  same(await m(() => map.editing()), '- one\n- two!', 'Ctrl+Z in the note undoes an indent (one step)');
  // Obsidian's own keymap offers keys to the view's scope first; that is where other plugins' Tab hotkeys are beaten.
  same(await m(() => map.scopeKey([], 'Tab')), true, 'the view scope takes Tab while a note is open');
  same(await m(() => map.scopeKey(['Shift'], 'Tab')), true, 'the view scope takes Shift+Tab while a note is open');
  same(await m(() => map.editing()), '- one\n- two!', 'indent then outdent through the scope leaves the text as it was');
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.scopeKey([], 'Tab')), false, 'not typing: the scope leaves Tab alone');
  // A topic title: Tab does not leave its box either (a title is one line, so it does not indent).
  const a = await m(() => map.point('A'));
  await page.mouse.dblclick(a.x, a.y); await page.waitForTimeout(60);
  await page.keyboard.press('Tab');
  same(await m(() => !!document.activeElement?.closest('.fn-title-editor')), true, 'a topic title keeps the caret on Tab');
  same(await m(() => map.editing()), 'A', '…and Tab does not change it');
  await page.keyboard.press('Escape'); await settle();
  await page.close();
});

// A space typed at the end of the first of two lines in a Node title widens the Node, like one at the very end.
await part('Node title: a space in the first of two lines widens it', async () => {
  const { page, m } = await open(false);
  const a = await m(() => map.point('A'));
  await page.mouse.dblclick(a.x, a.y); await page.waitForTimeout(60);
  await page.keyboard.type('A longer first line');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('short');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  const width = () => m(() => document.querySelector('.fn-title-editor').getBoundingClientRect().width);
  const before = await width();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Space');
  await page.waitForTimeout(60);
  const after = await width();
  ok(after > before, `spaces at the end of the first line widen the Node (${before} -> ${after})`);
  await page.keyboard.press('Escape');
  await page.close();
});

// ================================================================ placement
// New notes and maps keep clear of what is already on the canvas.
await part('placement', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  same(await m(() => map.overlaps()), [], 'placement: the start map has no overlaps');

  // Paste with nothing selected and no spot tapped yet: not on top of the note that is already there.
  await m(() => map.setClipboard('Plan\n- one\n- two'));
  await m(() => map.focus());
  await m(() => map.key('Mod', 'V')); await settle();
  same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [note:Plan/- one/- two]', 'placement: pasted a note');
  same(await m(() => map.overlaps()), [], 'a note pasted with no spot tapped keeps clear of the notes already there');

  // A note with several top-level parts turned into a map: the parts do not lie on each other.
  await m(() => map.setClipboard('Alpha\n- a1\n- a2\n- a3\n- a4\n- a5\n- a6\n- a7\n- a8\nBeta\n- b1\n- b2\nGamma\n- c1'));
  await page.keyboard.press('Escape'); // the pasted note is selected; paste again on empty space
  await m(() => map.look(-400, -300, 0.5)); await settle(); // zoomed out: there is room in view to keep clear (without room it overlaps, see 'desktop')
  await m(() => map.key('Mod', 'V')); await settle();
  same(await m(() => map.overlaps()), [], 'a second note pasted the same way also keeps clear');
  const note = await m(() => map.point('note:Alpha', 'grip'));
  await page.mouse.move(note.x, note.y + 20, { steps: 2 });
  const grip = await m(() => map.point('note:Alpha', 'grip'));
  await page.mouse.click(grip.x, grip.y); await settle();
  await m(([x, y]) => map.contextMenu(x, y), [grip.x, grip.y]); await settle();
  await m(() => map.pick(['Turn into', 'Turn into mind map'])); await settle();
  same(await m(() => map.tree()).then((t) => t.includes('Alpha(a1') && t.includes('Beta(b1') && t.includes('Gamma(c1')), true, 'placement: the note became three maps');
  same(await m(() => map.overlaps()), [], 'a note turned into several maps: the maps keep clear of each other and of the notes');

  // Back to note on one of those maps folds back only that one; the others stay maps.
  const rc = async (title) => { const p = await m(([t]) => map.point(t), [title]); await page.mouse.move(p.x, p.y, { steps: 2 }); await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await settle(); };
  await rc('Beta');
  await m(() => map.pick(['Turn into', 'Back to note'])); await settle();
  const after = await m(() => map.tree());
  ok(after.includes('Alpha(a1') && after.includes('Gamma(c1'), 'Back to note on one map leaves the other maps alone');
  ok(after.includes('note:Beta'), 'and the selected one is a note again');
  ok(!after.includes('Beta(b1'), 'the selected map folded back');

  // With several maps selected (a box, Ctrl+click or Select all do it), Back to note folds every one of them back.
  await m(() => map.select(['Alpha', 'Gamma']));
  await rc('Alpha');
  same((await m(() => map.selected())).sort(), ['Alpha', 'Gamma'], 'right-click on a selected map keeps the other selected map');
  await m(() => map.pick(['Turn into', 'Back to note'])); await settle();
  const both = await m(() => map.tree());
  ok(!both.includes('Alpha(a1') && !both.includes('Gamma(c1') && /note:[^\]]*Alpha[^\]]*/.test(both) && /note:Gamma|- c1/.test(both) && both.includes('note:Beta'),
    `Back to note takes every selected map into one note (${both})`);
  await page.close();
});

// ================================================================ a note turned into a map keeps its formatting
// Note editor PR 6: the Nodes show bold, italic, highlight, links and the to-do's box without their symbols, and
// Back to note gives the text back as it was.
await part('note to map: formatting (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const TEXT = '# Plan\n- [x] **Buy** milk\n- *later* ==eggs== [site](https://example.com)\n- [ ] plain\n- no marks';
  await m(([t]) => map.addNotes([{ text: t, x: 600, y: -200 }]), [TEXT]);
  await m(() => map.look(400, -300, 1));
  const note = await m(() => map.point('note:# Plan', 'grip'));
  await page.mouse.move(note.x, note.y + 20, { steps: 2 });
  const grip = await m(() => map.point('note:# Plan', 'grip'));
  await page.mouse.click(grip.x, grip.y); await settle();
  await m(([x, y]) => map.contextMenu(x, y), [grip.x, grip.y]); await settle();
  await m(() => map.pick(['Turn into', 'Turn into mind map'])); await settle();

  const buy = await m(() => map.drawn('**Buy** milk'));
  same(buy.pieces.map((p) => p.text), ['☑', 'Buy', 'milk'], 'the done item shows its ticked box and its words, no symbols');
  same(buy.pieces.map((p) => p.weight), ['400', '700', '400'], 'and Buy is bold');
  ok(buy.inside, 'the box is as wide as the text it shows');
  const later = await m(() => map.drawn('*later* ==eggs== [site](https://example.com)'));
  same(later.pieces.map((p) => p.text), ['later', 'eggs', 'site'], 'italic, highlighted and linked words show without symbols');
  same(later.pieces.map((p) => p.style), ['italic', '', ''], 'later is slanted');
  same(later.pieces[2].decoration, 'underline', 'a link is underlined');
  same(later.bars, 1, 'the highlight has a bar behind it');
  ok(later.inside, 'the box holds it');
  same((await m(() => map.drawn('plain'))).pieces.map((p) => p.text), ['☐ plain'], 'an open to-do shows an empty box');
  same((await m(() => map.drawn('no marks'))).pieces.map((p) => p.text), ['no marks'], 'a title with no formatting is one piece of text, as before');
  // Back to note: the text is as it was.
  await m(() => map.select(['Plan']));
  const root = await m(() => map.point('Plan'));
  await page.mouse.move(root.x, root.y, { steps: 2 }); await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
  await m(([x, y]) => map.contextMenu(x, y), [root.x, root.y]); await settle();
  await m(() => map.pick(['Turn into', 'Back to note'])); await settle();
  same(await m(() => map.tree()).then((t) => t.includes(`note:${TEXT.replace(/\n/g, '/')}`)), true, 'Back to note gives the text back as it was');
  await page.close();
});

// ================================================================ notes drawn with their formatting
// Design 2026-12-11, step 2: a note shows its Markdown as formatting (headings, bold, highlight, lists, tables,
// links), measured as drawn; it keeps its top-left corner. Step 3: on desktop it is edited formatted too.
const RICH = '# Trip plan\n**Fares** and ==cheap== ~~old~~ <u>u</u>\n1. book\n2. pack\n\ta. shoes\n- [x] visa\n'
  + '| Dates | Nights |\n|---|---:|\n| 1 Feb | 3 |\nSee [site](https://example.com/a)';
await part('notes: formatting (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const [id, plainId] = await m(([t]) => map.addNotes([{ text: t, x: 600, y: -200 }, { text: 'Plain note\nline two', x: 600, y: 100 }]), [RICH]);
  await m(() => map.look(400, -300, 1));
  const n = await m(([i]) => map.note(i), [id]);
  same(n.tags, ['a', 'div', 'h1', 'mark', 'p', 's', 'span', 'strong', 'table', 'td', 'th', 'tr', 'u'], 'a note shows headings, bold, highlight, strike, underline, lists, a table and a link');
  ok(!/\*\*|==|~~|\||# |\[site\]/.test(n.text), `no Markdown symbols show (${n.text})`);
  same(n.svgText, 0, 'the note is drawn as HTML, not SVG text lines');
  ok(n.fits && n.scrollFits, 'the note box fits its formatted text (measured as drawn)');
  ok(Math.abs(n.box.x - 600) < 0.6 && Math.abs(n.box.y + 200) < 0.6, `a note saved before keeps its top-left corner (${JSON.stringify(n.box)})`);
  const p = await m(([i]) => map.note(i), [plainId]);
  const plainSize = await m(() => map.plainSize('Plain note\nline two'));
  ok(Math.abs(p.box.h - plainSize.h) <= 1, `a plain note is as tall as before (${p.box.h} vs ${plainSize.h})`);
  ok(Math.abs(p.box.x - 600) < 0.6 && Math.abs(p.box.y - 100) < 0.6, 'a plain note stays where it was');

  // A link opens; the note is not edited.
  const lp = await m(([i]) => map.linkPoint(i, 'site'), [id]);
  await page.mouse.click(lp.x, lp.y); await settle();
  same(await m(() => map.opened()), ['https://example.com/a'], 'a click on a link opens it');
  same(await m(() => map.editing()), null, '…and does not edit the note');

  // A click elsewhere in the note edits it, in the note editor, at the same top-left corner.
  const r = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: g.left + 30, y: g.top + 8 }; }, [id]);
  await page.mouse.click(r.x, r.y); await settle();
  same(await m(() => map.editing()), RICH, 'the note editor holds the note as it is saved');
  const during = await m(([i]) => map.note(i), [id]);
  ok(Math.abs(during.box.x - 600) < 0.6 && Math.abs(during.box.y + 200) < 0.6, 'the corner stays put while editing');
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n**new**');
  await page.keyboard.press('Escape'); await settle();
  const after = await m(([i]) => map.note(i), [id]);
  ok(after.html.includes('<strong>new</strong>'), 'what was typed shows formatted');
  ok(Math.abs(after.box.x - 600) < 0.6 && Math.abs(after.box.y + 200) < 0.6, `the corner stays put after editing (${JSON.stringify(after.box)})`);
  ok(after.fits && after.box.h > n.box.h, 'the box grew to fit the new line');
  m(() => map.undo()); await settle();
  const undone = await m(([i]) => map.note(i), [id]);
  same([undone.box.x, undone.box.y, undone.box.h], [n.box.x, n.box.y, n.box.h], 'undo puts the note back as it was');

  // Dragged by its grip, a formatted note lands where its preview was (its corner moves by the drag).
  const before0 = await m(([i]) => map.note(i), [id]);
  const top = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: g.left + g.width / 2, y: g.top + 4 }; }, [id]);
  await page.mouse.move(top.x, top.y, { steps: 2 });
  const grip = { x: top.x, y: top.y - 10 };
  await page.mouse.move(grip.x, grip.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(grip.x + 40, grip.y + 30, { steps: 6 });
  await page.mouse.up(); await settle();
  const moved = await m(([i]) => map.note(i), [id]);
  ok(Math.abs(moved.box.x - (before0.box.x + 40)) < 0.6 && Math.abs(moved.box.y - (before0.box.y + 30)) < 0.6,
    `a dragged note lands where it was dropped (${JSON.stringify(before0.box)} -> ${JSON.stringify(moved.box)})`);
  m(() => map.undo()); await settle();

  // A link whose target has a stray % still opens (as a vault link), with no error.
  const [pct] = await m(() => map.addNotes([{ text: 'Odd [deal](50%off)', x: 600, y: 300 }]));
  const pp = await m(([i]) => map.linkPoint(i, 'deal'), [pct]);
  await page.mouse.click(pp.x, pp.y); await settle();
  same(await m(() => map.vaultLinks()), ['50%off'], 'a vault link with a stray % opens');

  // A note with its own width that is only a table fits its box (the table's margins are counted).
  const [tw] = await m(() => map.addNotes([{ text: '| a | b |\n|---|---|\n| 1 | 2 |', x: 600, y: 400, width: 200 }]));
  const twn = await m(([i]) => map.note(i), [tw]);
  ok(twn.fits && twn.scrollFits, `a fixed-width note with only a table fits its box (${JSON.stringify(twn.box)})`);

  // Measuring never depends on the stylesheet being loaded: if styles.css is reloaded (a theme or snippet change) while
  // notes are measured, a note keeps its size (it once came out about 1200 px wide).
  const wBefore = (await m(([i]) => map.note(i), [id])).box.w;
  await m(() => { const l = document.querySelector('link[rel=stylesheet]'); if (!l) throw new Error('no stylesheet link'); l.disabled = true; map.cssChange(); });
  await settle();
  await m(() => { document.querySelector('link[rel=stylesheet]').disabled = false; });
  same((await m(([i]) => map.note(i), [id])).box.w, wBefore, 'a note keeps its width when the page is measured without styles.css');

  // The same for its height: a note with blank lines is as tall without styles.css as with it (without it, a <p>
  // gets the browser's margins, and the box came out taller than its text).
  const [bl] = await m(() => map.addNotes([{ text: 'First para\n\n\nSecond para that goes on\n\nThird', x: 600, y: 500 }]));
  const hWith = (await m(([i]) => map.note(i), [bl])).box.h;
  await m(() => { document.querySelector('link[rel=stylesheet]').disabled = true; map.cssChange(); });
  await settle();
  const hWithout = (await m(([i]) => map.note(i), [bl])).box.h;
  await m(() => { document.querySelector('link[rel=stylesheet]').disabled = false; });
  same(hWithout, hWith, 'a note is as tall when measured without styles.css');

  // The debug report lists every note, kept size against a fresh one and the drawn one, and why each was measured.
  const report = await m(() => map.noteReport());
  ok(/\d+ notes, 0 off/.test(report), `debug report: no note is off (${report.split('\n')[0]})`);
  ok(/\| css-change \| First para \| \d+x\d+$/m.test(report), 'debug report: says a note was measured again after a style change');
  ok(report.includes('# Trip plan'), 'debug report: names the notes');

  // Off screen notes are hidden (or not drawn at all, docs/design/draw-visible.md), and come back when scrolled to.
  await m(() => map.look(5000, 5000, 1));
  same((await m(([i]) => map.note(i), [id])).shown, false, 'a note far off screen is hidden (selected, so drawn but not shown)');
  await m(() => map.look(400, -300, 1));
  same((await m(([i]) => map.note(i), [id])).shown, true, 'it shows again when scrolled to');
  // A note added off screen is not built until it is seen.
  const before = await m(() => map.noteCounts());
  const [farId] = await m(() => map.addNotes([{ text: '**far**', x: 9000, y: 9000 }]));
  const later = await m(() => map.noteCounts());
  const far = await m(([i]) => map.note(i), [farId]);
  same([far.box.w > 0, far.drawn, later.built - before.built], [true, false, 0], 'a note off screen is measured (laid out) but not drawn, and its HTML is not built');
  // After a pan, a wider window shows the notes it brings into view.
  const [wide] = await m(() => map.addNotes([{ text: 'Wide **one**', x: 2400, y: -300 }]));
  await m(() => map.look(400, -300, 1));
  same((await m(([i]) => map.note(i), [wide])).shown, false, 'a note well right of the window is hidden');
  await page.setViewportSize({ width: 2600, height: 800 });
  for (let i = 0; i < 40 && !(await m(([id2]) => map.note(id2), [wide])).shown; i++) await settle(); // the resize reaches the view on a later frame
  same((await m(([i]) => map.note(i), [wide])).shown, true, 'it shows once the window is wide enough to reach it');
  await page.close();
});

await part('notes: formatting (phone)', async () => {
  const { page, m } = await open(true);
  const settle = () => page.waitForTimeout(450);
  const [id] = await m(([t]) => map.addNotes([{ text: t, x: 0, y: 500 }]), [RICH]);
  await m(() => map.look(-20, 450, 1));
  const n = await m(([i]) => map.note(i), [id]);
  ok(n.fits && n.scrollFits && n.svgText === 0 && n.tags.includes('table'), 'phone: the note shows formatted and fits its box');
  const r = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: g.left + 30, y: g.top + 8 }; }, [id]);
  await page.touchscreen.tap(r.x, r.y); await settle();
  same(await m(() => map.selected()), ['note:# Trip plan'], 'phone: a tap selects the note');
  same(await m(() => map.editing()), null, '…without editing it');
  await page.touchscreen.tap(r.x, r.y); await settle();
  ok((await m(() => map.notePage())) !== null, 'phone: a second tap opens the note page');
  await page.touchscreen.tap(...Object.values(await m(() => map.pagePoint('.fn-page-body .fn-note'))).slice(0, 2)); await settle();
  same(await m(() => map.editing()), RICH, 'phone: a tap on its text types in it, the whole note');
  // The note editor shows it formatted: no Markdown symbol, no hidden marker (the plain text box showed them all).
  const shown = await m(() => document.querySelector('[data-note-page] .fn-editor').textContent);
  ok(!/[*#|]|<!--|\[\[/.test(shown), `phone: typing shows no symbols (${JSON.stringify(shown.slice(0, 60))})`);
  ok(await m(() => document.querySelector('[data-note-page] .fn-editor table') !== null), 'phone: …and a table is a table');
  await page.close();
});

// ================================================================ paste from other apps, copy out (desktop)
await part('paste from other apps (desktop)', async () => {
  const { page, m, at } = await open(false);
  const notesNow = () => m(() => map.noteIds());
  // Word's table (its plain text has the cells flattened by tabs) pasted with Ctrl+V on the map: one note, a real table.
  const before = await notesNow();
  await m(() => map.focus());
  await m(() => map.setClipboardHtml(
    '<p class=MsoNormal><b><span style="mso-fareast-language:JA">Table 1<o:p></o:p></span></b></p><table class=MsoNormalTable border=1><tr><td><p class=MsoNormal align=center style="text-align:center">Variable<o:p></o:p></p></td><td><p class=MsoNormal>Definition<o:p></o:p></p></td></tr><tr><td><p class=MsoNormal>A</p></td><td style="background:yellow;mso-shading:white"><p class=MsoNormal>B</p></td></tr></table>',
    'Table 1\nVariable\tDefinition\nA\tB'));
  ok(await m(() => map.scopeKey(['Mod'], 'V')) !== undefined, 'Ctrl+V');
  let id = null;
  for (let i = 0; i < 40 && !id; i++) { await page.waitForTimeout(50); id = (await notesNow()).find((x) => !before.includes(x)); }
  ok(id, 'Ctrl+V on the map made a note');
  same(await m(([i]) => map.noteTextOf(i), [id]), '**Table 1**\n| Variable | Definition |\n| --- | --- |\n| A | <!--bg:yellow-->B |',
    'a Word table pastes as a table with its cell colour, no Word styles');
  ok(await m(() => map.chip()) !== null, 'the paste options chip shows');
  // Copy the note: other apps get it formatted (HTML) and as words to share; Forma keeps its whole Markdown text.
  await page.mouse.click(200, 700); await page.waitForTimeout(450);
  const grip = await at('note:**Table 1**', 'grip');
  await page.mouse.move(grip.x, grip.y + 10, { steps: 2 }); await page.mouse.move(grip.x, grip.y, { steps: 2 });
  await page.mouse.click(grip.x, grip.y); await page.waitForTimeout(450);
  same(await m(() => map.selected()), ['note:**Table 1**'], 'the note is selected');
  await m(() => map.scopeKey(['Mod'], 'C'));
  // Word's HTML from the paste above is still on the clipboard: wait for the note's own copy.
  await page.waitForFunction(() => map.clipboardHtml().startsWith('<div data-forma="1" '), null, { timeout: 5000 }).catch(() => {});
  same(await m(() => map.clipboard()), 'Table 1\nVariable\tDefinition\nA\tB', 'the copy\'s text is the words, no Markdown symbols');
  const html = await m(() => map.clipboardHtml());
  ok(/^<div data-forma="1" data-forma-text="[^"]*"><p><strong>Table 1<\/strong><\/p><table/.test(html) && /<td style="[^"]*background-color:#/.test(html), `the copy's HTML is the formatted note (${html.slice(0, 120)})`);
  // Pasted back in Forma: the same note, from its exact text (not from the HTML).
  await page.mouse.click(200, 700); await page.waitForTimeout(450);
  const mid = await notesNow();
  await m(() => map.scopeKey(['Mod'], 'V'));
  let again = null;
  for (let i = 0; i < 40 && !again; i++) { await page.waitForTimeout(50); again = (await notesNow()).find((x) => !mid.includes(x)); }
  same(again && await m(([i]) => map.noteTextOf(i), [again]), '**Table 1**\n| Variable | Definition |\n| --- | --- |\n| A | <!--bg:yellow-->B |', 'pasting it back gives the same note');
  // Under a selected Node the same Word copy pastes as Nodes from its plain text: no Markdown symbols in their titles.
  await m(() => map.setClipboardHtml('<p class=MsoNormal><b>Table 1</b></p><table><tr><td>Variable</td><td>Definition</td></tr><tr><td>A</td><td>B</td></tr></table>', 'Table 1\nVariable\tDefinition'));
  const b = await at('B');
  await page.mouse.click(b.x, b.y); await page.waitForTimeout(450);
  same(await m(() => map.selected()), ['B'], 'B is selected');
  await m(() => map.scopeKey(['Mod'], 'V'));
  await page.waitForFunction(() => /B\(Table 1/.test(map.tree()), null, { timeout: 5000 }).catch(() => {});
  const tree = await m(() => map.tree());
  ok(/B\(Table 1/.test(tree) && !/\*\*|\||<!--/.test(tree.split(' [')[0]), `Nodes pasted under B have plain titles (${tree})`);
});

await part('paste keeps highlight colours (desktop)', async () => {
  const { page, m } = await open(false);
  const notesNow = () => m(() => map.noteIds());
  // OneNote's copy with a white and an aqua highlight (design highlight-colours.md: a highlight keeps its own colour).
  const before = await notesNow();
  await m(() => map.focus());
  await m(() => map.setClipboardHtml(
    '<html><head><meta name=ProgId content=OneNote.File><meta name=Generator content="Microsoft OneNote 15"></head><body><ol><li><span style="background:white;mso-highlight:white">Scope</span> first</li><li><span style="background:aqua;mso-highlight:aqua">Budget</span> next</li></ol></body></html>',
    'Scope first\nBudget next'));
  await m(() => map.scopeKey(['Mod'], 'V'));
  let id = null;
  for (let i = 0; i < 40 && !id; i++) { await page.waitForTimeout(50); id = (await notesNow()).find((x) => !before.includes(x)); }
  ok(id, 'Ctrl+V on the map made a note');
  same(await m(([i]) => map.noteTextOf(i), [id]),
    '1. <mark style="background: #ffffff">Scope</mark> first\n2. <mark style="background: #00ffff">Budget</mark> next',
    'the white and the aqua highlight keep their colours (not yellow)');
  // Drawn on the Forma space with those colours, see-through.
  const drawn = await page.evaluate(() => [...document.querySelectorAll('mark[data-hl]')].map((e) => [e.textContent, getComputedStyle(e).backgroundColor]));
  same(drawn, [['Scope', 'rgba(255, 255, 255, 0.35)'], ['Budget', 'rgba(0, 255, 255, 0.35)']], 'the note box draws each highlight in its colour');
  await page.close();
});

// ================================================================ the note editor (desktop)
await part('deleting a note away from the root (desktop)', async () => {
  const { page, m } = await open(false);
  for (const empty of [false, true]) {
    const [id] = await m(() => map.addNotes([{ text: 'Remove me', x: 2600, y: 1200 }]));
    await m(() => map.look(2400, 1100, 1.5));
    const before = await m(() => map.viewport());
    if (empty) {
      const p = await m(() => map.point('note:Remove me'));
      await page.mouse.click(p.x, p.y);
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Escape');
    } else {
      await m(() => { map.select(['note:Remove me']); map.focus(); });
      await page.keyboard.press('Delete');
    }
    await page.waitForTimeout(450);
    ok(!(await m(() => map.noteIds())).includes(id), 'the note was removed');
    same(await m(() => map.viewport()), before, `deleting a note keeps the view in place (empty=${empty})`);
  }
  await page.close();
});

await part('note editor keeps the first line in place', async () => {
  const { page, m } = await open(false);
  const [id] = await m(() => map.addNotes([{ text: 'First line' + '\n\nMore text'.repeat(80), x: 600, y: -200 }]));
  for (const zoom of [1, 1.5]) {
    await m(([z]) => map.look(400, -300, z), [zoom]);
    const at = await m(([i]) => {
      const r = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect();
      return { x: r.left + 4, y: r.top + r.height / 2 };
    }, [id]);
    await page.mouse.click(at.x, at.y);
    await page.keyboard.press('Home');
    await page.keyboard.type('A');
    await page.waitForTimeout(450); // let the delayed reveal run
    const line = await page.locator('.fn-editor p').first().boundingBox();
    ok(line && Math.abs(line.y + line.height / 2 - at.y) < 2 && Math.abs(line.x + 4 - at.x) < 2,
      `editing a tall note should keep its first line still at ${zoom}x: ${JSON.stringify({ at, line })}`);
    const beforeClose = await m(() => map.viewport());
    await page.keyboard.press('Escape');
    await page.waitForTimeout(450);
    same(await m(() => map.viewport()), beforeClose, 'closing a tall note keeps the view in place');
  }
  await page.close();
});

// Lines made with Shift+Enter are one block with soft breaks: Ctrl+. and Ctrl+/ go on every line of a selection.
await part('note list keys on soft lines (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const typedText = async () => (await m(() => map.editing())) ?? '(no editor)';
  const [id] = await m(() => map.addNotes([{ text: 'Ask:', x: 600, y: -200 }]));
  await m(() => map.look(400, -300, 1.5));
  const at = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: g.left + 3, y: g.top + g.height / 2 }; }, [id]);
  await page.mouse.click(at.x, at.y); await settle();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('milk');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('eggs');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('bread');
  // The three lines selected with the keyboard.
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('Control+.');
  same(await typedText(), 'Ask:\n- milk\n- eggs\n- bread', 'Ctrl+. puts a bullet on every selected line');
  await page.keyboard.press('Control+.');
  same(await typedText(), 'Ask:\nmilk\neggs\nbread', 'Ctrl+. again takes them off');
  await page.keyboard.press('Control+/');
  same(await typedText(), 'Ask:\n1. milk\n2. eggs\n3. bread', 'Ctrl+/ numbers every selected line');
  await page.keyboard.press('Escape'); await settle();
  await page.close();
});

// Design 2026-12-11, step 3: a note is edited formatted (ProseMirror), over the note, looking just like it.
await part('note editor (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  // The editor's text; a lost focus fails the check that reads it, saying where the focus went.
  const typedText = async () => (await m(() => map.editing())) ?? `(no editor has the focus: ${await m(() => document.activeElement?.className)})`;
  const [id] = await m(([t]) => map.addNotes([{ text: t, x: 600, y: -200 }]), [RICH]);
  await m(() => map.look(400, -300, 1.5));
  const drawn = await m(([i]) => map.drawnRect(i), [id]);
  const n0 = await m(([i]) => map.note(i), [id]);
  const at = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: g.left + 3, y: g.top + g.height / 2 }; }, [id]);
  await page.mouse.click(at.x, at.y); await settle();

  // It opens formatted, exactly over the note, and the note does not change size.
  const e = await m(() => map.noteEditor());
  ok(e !== null && e.focused, 'a click on a note opens the note editor, with the caret in it');
  ok(['h1', 'strong', 'mark', 's', 'u', 'table', 'th', 'td', 'a'].every((t) => e.tags.includes(t)), `the editor shows the formatting (${e.tags})`);
  ok(!/\*\*|==|~~|\||# |\[site\]/.test(e.text), `no Markdown symbols show in the editor (${e.text})`);
  ok(Math.abs(e.rect.x - drawn.x) < 1 && Math.abs(e.rect.y - drawn.y) < 1 && Math.abs(e.rect.w - drawn.w) < 1.5 && Math.abs(e.rect.h - drawn.h) < 1.5,
    `the editor sits exactly over the note (${JSON.stringify(e.rect)} vs ${JSON.stringify(drawn)})`);
  const n1 = await m(([i]) => map.note(i), [id]);
  same([n1.box.x, n1.box.y, n1.box.w, n1.box.h], [n0.box.x, n0.box.y, n0.box.w, n0.box.h], 'opening the editor does not move or resize the note');
  const caret = await m(() => { const s = getSelection(); return s.anchorNode?.textContent ?? ''; });
  ok(caret.includes('Fares') || caret.includes('cheap') || caret.includes('and'), `the caret is where the note was clicked (${caret})`);

  // Escape with nothing typed: the text is left byte for byte, and there is nothing to undo.
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.noteEditor()), null, 'Escape closes the editor');
  same(await m(([i]) => map.noteSource(i), [id]), RICH, 'nothing typed: the note is left exactly as it was');
  same(await m(() => map.canUndo()), false, '…and no undo step is made');

  // Typing at the end: Enter goes on with the list kind of the line; "1. " starts a numbered list.
  await page.mouse.click(at.x, at.y); await settle();
  same((await m(() => map.noteEditor()))?.focused, true, 'a click opens it again');
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('1. milk');
  await page.keyboard.press('Enter');
  await page.keyboard.type('eggs');
  ok((await typedText()).endsWith('\n1. milk\n2. eggs'), 'typing "1. " starts a list and Enter numbers on');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('a **big** day');
  ok((await typedText()).endsWith('\n2. eggs\na **big** day'), 'Enter on an empty item ends the list; **x** turns bold');
  // Ctrl+B on a selected word.
  await page.keyboard.press('Shift+Control+ArrowLeft');
  await page.keyboard.press('Control+b');
  ok((await typedText()).endsWith('\na **big** **day**'), 'Ctrl+B makes the selected word bold');
  await page.keyboard.press('Control+z');
  ok((await typedText()).endsWith('\na **big** day'), 'Ctrl+Z in the editor undoes its last step');
  // Ctrl+K: a box asks for the address; Enter makes the selection a link.
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Control+ArrowLeft');
  await page.keyboard.press('Control+k');
  same((await m(() => map.noteEditor())).linkBox, true, 'Ctrl+K opens the link box');
  await page.keyboard.type('https://example.com/day');
  await page.keyboard.press('Enter');
  const linked = await m(() => map.noteEditor());
  ok((await typedText()).endsWith('\na **big** [day](https://example.com/day)'), 'the address becomes the link');
  ok(linked.focused && !linked.linkBox, 'the link box closes and the editor keeps the caret');
  // A pasted address becomes a link; pasted Markdown keeps its formatting.
  await page.keyboard.press('End');
  await page.keyboard.type(' ');
  await m(() => map.pasteText('https://a.example/x'));
  ok((await typedText()).endsWith('[day](https://example.com/day) [https://a.example/x](https://a.example/x)'), 'a pasted address becomes a link');
  await page.keyboard.press('Enter');
  await m(() => map.pasteText('- one\n- **two**'));
  ok((await typedText()).endsWith('\n- one\n- **two**'), 'pasted Markdown keeps its lines and formatting');
  // OneNote's copy: the HTML has the list levels and the bold, the plain text only tabs. Its font and colour stay behind.
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); // out of the list
  await m(() => map.pasteHtml('<p style="font-family:Aptos;font-size:11pt"><span style="color:#1E4E79">Plan</span> <b>now</b></p><ol type="1"><li><span style="font-family:Aptos">one</span></li><ol type="a"><li>sub</li></ol></ol>',
    'Plan now\n\t1. one\n\t\ta. sub'));
  ok((await typedText()).endsWith('\nPlan **now**\n1. one\n\ta. sub'), `pasted OneNote HTML keeps bold and list levels, not the font (${await typedText()})`);
  // Tab in the table goes from cell to cell; past the last one it adds a row.
  const cell = await m(() => { const td = [...document.querySelectorAll('.fn-editor td')].pop().getBoundingClientRect(); return { x: td.left + td.width / 2, y: td.top + td.height / 2 }; });
  await page.mouse.click(cell.x, cell.y); await page.waitForTimeout(60);
  await page.keyboard.press('Tab');
  await page.keyboard.type('2 Feb');
  ok((await typedText()).includes('| 1 Feb | 3 |\n| 2 Feb |  |'), 'Tab past the last cell adds a row');
  same((await m(() => map.noteEditor())).focused, true, 'Tab keeps the caret in the editor');
  // Ctrl+click on a link opens it; the editor stays open.
  const site = await m(() => { const a = [...document.querySelectorAll('.fn-editor a.fn-a')].find((x) => x.textContent === 'site').getBoundingClientRect(); return { x: a.left + a.width / 2, y: a.top + a.height / 2 }; });
  await page.keyboard.down('Control'); await page.mouse.click(site.x, site.y); await page.keyboard.up('Control');
  same((await m(() => map.opened())).at(-1), 'https://example.com/a', 'Ctrl+click on a link in the editor opens it');

  // A click on the map closes the editor and saves; the whole edit is one undo step.
  const typed = await m(() => map.editing());
  await page.mouse.click(200, 700); await settle();
  same(await m(() => map.noteEditor()), null, 'a click on the map closes the editor');
  same(await m(([i]) => map.noteSource(i), [id]), typed, 'what was typed is saved');
  const after = await m(([i]) => map.note(i), [id]);
  ok(after.fits && after.html.includes('<a class="fn-a" data-href="https://example.com/day">day</a>') && Math.abs(after.box.x - 600) < 0.6 && Math.abs(after.box.y + 200) < 0.6,
    'the note shows what was typed, formatted, with its corner where it was');
  m(() => map.undo()); await settle();
  same(await m(([i]) => map.noteSource(i), [id]), RICH, 'one undo takes the whole edit back');

  // A note that ends with a table: the caret can go below it (ArrowDown), to type a new line there.
  const [tb] = await m(() => map.addNotes([{ text: 'Rates\n| a | b |\n|---|---|\n| 1 | 2 |', x: 600, y: 500 }]));
  await m(() => map.look(400, 300, 1.5));
  const last = await m(([i]) => { const td = [...document.querySelectorAll(`g[data-id="${i}"] td`)].pop().getBoundingClientRect(); return { x: td.left + td.width / 2, y: td.top + td.height / 2 }; }, [tb]);
  await page.mouse.click(last.x, last.y); await settle();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('below');
  same(await typedText(), 'Rates\n| a | b |\n|---|---|\n| 1 | 2 |\nbelow', 'ArrowDown past a table at the end makes a line below it');
  // Delete at the end of an item joins the next one, as ProseMirror does it (not the browser).
  await page.keyboard.press('Enter');
  await page.keyboard.type('- one');
  await page.keyboard.press('Enter');
  await page.keyboard.type('two');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await page.keyboard.press('Delete');
  ok((await typedText()).endsWith('\nbelow\n- onetwo'), 'Delete at the end of an item joins the next item');
  same(await m(() => document.querySelectorAll('.fn-editor .fn-li').length), 1, '…and the list shows one item');
  await page.keyboard.press('Escape'); await settle();

  // A new note by double-click opens in the editor; typing a heading shows it formatted.
  await m(() => map.look(400, -300, 1.5));
  await page.mouse.dblclick(300, 650); await page.waitForTimeout(60);
  same((await m(() => map.noteEditor()))?.focused, true, 'a double-click opens a new note in the editor');
  await page.keyboard.type('## Call Sam');
  same((await m(() => map.noteEditor())).tags.includes('h2'), true, 'typing "## " makes a heading as it is typed');
  await page.keyboard.press('Escape'); await settle();
  ok((await m(() => map.tree())).includes('[note:## Call Sam]'), 'the new note is saved as Markdown');
  await page.close();
});

// The small bar beside selected words (design highlight-colours.md, H2): real mouse and keys.
await part('note editor: bar beside selected words (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const typedText = async () => (await m(() => map.editing())) ?? '(no editor)';
  const bar = () => page.evaluate(() => {
    const b = document.querySelector('.fn-sel-bar');
    if (!b || b.hidden) return null;
    const r = b.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });
  const word = (w) => page.evaluate((w) => {
    const walker = document.createTreeWalker(document.querySelector('.fn-editor'), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent.indexOf(w);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + w.length);
      const b = r.getBoundingClientRect();
      return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    }
    return null;
  }, w);
  const press = (sel) => page.click(`.fn-sel-bar ${sel}`);
  const [id] = await m(() => map.addNotes([{ text: 'alpha beta gamma\n\n\n\n\nsecond line here', x: 600, y: -200 }]));
  await m(() => map.look(400, -300, 1.5));
  const at = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: g.left + 3, y: g.top + g.height / 2 }; }, [id]);
  await page.mouse.click(at.x, at.y); await settle();
  same(await bar(), null, 'no bar while only the caret is in the note');

  // A double-click on a word selects it: the bar shows over it (under it when the Table button is in the way, on the first line).
  let w = await word('beta');
  await page.mouse.dblclick(w.x, w.y); await settle();
  let b = await bar();
  ok(b !== null && (b.bottom <= w.top || b.top >= w.bottom), `selecting a word shows the bar, clear of the word (${JSON.stringify(b)} vs ${JSON.stringify(w)})`);
  w = await word('line');
  await page.mouse.dblclick(w.x, w.y); await settle();
  b = await bar();
  ok(b !== null && b.bottom <= w.top, `the bar is over the word (${JSON.stringify(b)} vs ${JSON.stringify(w)})`);
  ok(w.x >= b.left && w.x <= b.right, 'and over the middle of it');
  w = await word('beta');
  await page.mouse.dblclick(w.x, w.y); await settle();

  // The colours: ▾ opens the eight and No colour; blue is written by its name, the bar stays, the choice is remembered.
  await press('[data-sel="colours"]');
  same(await page.evaluate(() => document.querySelectorAll('.fn-sel-palette:not([hidden]) button.fn-sw').length), 8, 'the arrow opens the eight colours');
  await press('.fn-sel-palette [data-fill="blue"]');
  ok((await typedText()).includes('alpha <mark class="hl-blue">beta</mark> gamma'), `blue is applied to the word (${await typedText()})`);
  ok((await bar()) !== null, 'the bar stays for more changes');
  same(await page.evaluate(() => document.querySelector('.fn-sel-palette').hidden), true, 'the colours close after a pick');
  same(await page.evaluate(() => document.activeElement?.closest?.('.fn-editor') !== null), true, 'the note keeps the focus');
  // 🖍 on highlighted words takes the highlight off; again, the last colour is back.
  await press('[data-sel="highlight"]');
  ok((await typedText()).includes('alpha beta gamma'), 'the highlight button takes the colour off');
  await press('[data-sel="highlight"]');
  ok((await typedText()).includes('<mark class="hl-blue">beta</mark>'), 'and puts the last colour (blue) back');
  await press('[data-sel="colours"]');
  await press('.fn-sel-palette .fn-none');
  ok((await typedText()).includes('alpha beta gamma'), 'No colour takes it off');

  // B, I, U and S (the same four as the top bar); the buttons light for the words; clear formatting takes them all off.
  same(await page.evaluate(() => [...document.querySelectorAll('.fn-sel-bar > button')].map((x) => x.dataset.sel).slice(0, 4)), ['bold', 'italic', 'underline', 'strike'], 'the bar starts with B I U S');
  // One source of truth: every button of this bar draws the same icon as the top bar's button with the same id.
  same(await page.evaluate(() => [...document.querySelectorAll('.fn-sel-bar > button[data-sel]')].filter((b) => b.dataset.sel !== 'colours')
    .map((b) => [b.dataset.sel, b.dataset.icon, document.querySelector(`.fn-top [data-top="${b.dataset.sel}"]`)?.dataset.icon])
    .filter(([, mine, top]) => !mine || mine !== top)), [], 'the bar draws the top bar\'s icons');
  await press('[data-sel="bold"]');
  await press('[data-sel="italic"]');
  await press('[data-sel="underline"]');
  await press('[data-sel="strike"]');
  ok((await typedText()).includes('~~') && /<u>.*beta.*<\/u>/.test(await typedText()), `bold, italic, underline and strikethrough on the word (${await typedText()})`);
  same(await page.evaluate(() => [...document.querySelectorAll('.fn-sel-bar > button.fn-on')].map((x) => x.dataset.sel)), ['bold', 'italic', 'underline', 'strike'], 'those four light up');
  await press('[data-sel="clear"]');
  ok((await typedText()).includes('alpha beta gamma'), 'clear formatting takes them all off');

  // Dragging with the mouse: no bar until the button is let go; a click elsewhere takes it away.
  const a = await word('alpha'), g = await word('gamma');
  await page.mouse.move(a.left + 1, a.y); await page.mouse.down(); await page.mouse.move(g.right - 1, g.y, { steps: 6 });
  same(await bar(), null, 'no bar while the mouse button is still down');
  await page.mouse.up(); await settle();
  b = await bar();
  ok(b !== null, 'the bar shows when the button is let go');
  await page.mouse.click(g.left + 2, g.y); await settle();
  same(await bar(), null, 'a click on the text takes the bar away');

  // The keyboard: Shift+arrows show it at once; Ctrl+Alt+H uses the colour used last (blue), and again takes it off.
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+Control+ArrowRight'); await settle();
  ok((await bar()) !== null, 'Shift+Ctrl+Right selects a word and shows the bar');
  await page.keyboard.press('Control+Alt+h');
  ok((await typedText()).startsWith('<mark class="hl-blue">alpha</mark> beta'), `Ctrl+Alt+H uses the colour used last (${await typedText()})`);
  await page.keyboard.press('Control+Alt+h');
  ok((await typedText()).startsWith('alpha beta'), 'again: off');
  // Typing over the selection closes the bar; so does Escape (the note closes).
  await page.keyboard.type('x'); await settle();
  same(await bar(), null, 'typing replaces the words and the bar goes');
  await page.keyboard.press('Escape'); await settle();
  same(await page.evaluate(() => document.querySelector('.fn-sel-bar')), null, 'closing the note removes the bar');
  await page.close();
});

// The box of a note being typed in is as tall as the editor really is, even when the editor lays its text out a little
// differently from the drawn note (a theme's rules for lists, a font that loaded later): the last lines must not fall
// outside the grey box (reported 2026-12-14, not seen with the stock styles).
await part('note editor: the box fits what is typed (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const LIST = 'Unsure\n1. list work like if double space work as tab indent too?? so i can make sub-level list in table by double tab? or else how do I make sublevel listwads';
  const [id] = await m(([t]) => map.addNotes([{ text: t, x: 100, y: 0 }]), [LIST]);
  await m(() => map.look(0, -100, 1.103));
  // Something that makes the editor's list items wider than the drawn ones (what a theme may do): the editor wraps one more line.
  await page.addStyleTag({ content: '.fn-editor .fn-li .fn-c { padding-right: 70px; }' });
  const at = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: g.left + 3, y: g.top + g.height / 2 }; }, [id]);
  await page.mouse.click(at.x, at.y); await settle();
  // How far the editor's bottom is below the grey box's bottom (screen px); > 0 means text outside the box.
  const below = () => m(([i]) => {
    const e = document.querySelector('.fn-editor').getBoundingClientRect();
    const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect();
    return e.bottom - r.bottom;
  }, [id]);
  for (const typed of [' and more', ' words to wrap', '\n2. second item that is long enough to wrap around once or twice more']) {
    await page.keyboard.press('Control+End');
    await page.keyboard.type(typed, { delay: 5 }); await settle();
    const d = await below();
    ok(d <= 1.5, `typing ${JSON.stringify(typed.slice(0, 12))}: the text stays inside the box (${d.toFixed(1)} px below its bottom)`);
  }
  // The debug report says the editor is open, that it fits, and that the editor's size differed from the drawn note's.
  const report = await m(() => map.noteReport());
  ok(/editor open: shows \d+x\d+, its box holds \d+x\d+\n/.test(report) && !report.includes('TEXT OUTSIDE THE BOX'), `the report shows the open editor fitting its box (${report.split('\n').find((l) => l.startsWith('editor open'))})`);
  ok(/typed: editor differs from drawn \|[^\n]*\(drawn \d+x\d+\)/.test(report), 'the report logs when the editor measured differently from the drawn note');
  await page.close();
});

// A letter typed in a note box that leaves the box its size moves nothing on the map: the map is not laid out and drawn again
// (on a big map with note boxes and Sprint boxes around, that redraw made each key 30-90 ms). A letter that does grow it still does.
await part('note editor: a letter that keeps the box size does not redraw the map (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const [id] = await m(() => map.addNotes([{ text: 'Plan\nshort line\nsecond line', x: 100, y: 0 }]));
  await m(() => map.look(0, -100, 1));
  const at = await m(([i]) => { const g = document.querySelectorAll(`g[data-id="${i}"] .fn-note p`)[0].getBoundingClientRect(); return { x: g.left + 3, y: g.top + g.height / 2 }; }, [id]);
  await page.mouse.click(at.x, at.y); await settle();
  if (!(await m(() => map.noteEditorOpen()))) { await page.mouse.click(at.x, at.y); await settle(); } // the first click may only select the note
  same((await m(() => map.noteEditor()))?.focused, true, 'a click on the note opens it for typing');
  await page.keyboard.press('End');
  const boxRect = () => m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }, [id]);
  const below = () => m(([i]) => document.querySelector('.fn-editor').getBoundingClientRect().bottom - document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect().bottom, [id]);
  const before = await boxRect();
  await m(() => map.startTiming());
  await page.keyboard.type(' ab', { delay: 20 });
  await page.waitForTimeout(60);
  const quiet = (await m(() => map.stopTiming())).render.length;
  same(quiet, 0, 'three letters that leave the box its size draw the map no more');
  same(await boxRect(), before, '…and the box keeps its size');
  // Words enough for a line more: the box grows, the map is drawn again, and the text stays inside.
  await m(() => map.startTiming());
  await page.keyboard.type(' and enough words here to wrap onto one more line of the note', { delay: 5 });
  await settle();
  const grew = (await m(() => map.stopTiming())).render.length;
  const after = await boxRect();
  ok(grew > 0 && after.h > before.h, `a line more draws the map again and the box grows (${grew} draws, ${before.h} -> ${after.h} px)`);
  ok((await below()) <= 1.5, 'the text stays inside the box');
  // The letters typed while the map was not drawn are all saved when the note closes.
  await page.keyboard.press('Escape'); await settle();
  const tree = await m(() => map.tree());
  ok(tree.includes('Plan ab and enough words here to wrap onto one more line of the note'), `every letter is saved when the note closes (${tree})`);
  // A note box that is a card of an open Sprint box: its card's title (the note's first line) follows every letter, as before.
  const [task] = await m(() => map.addNotes([{ text: 'Task\nsome longer second line', x: 100, y: 200, width: 360 }]));
  await m(([i]) => { map.setMaster(true); map.makeSprint([]); map.pinTo([i], map.sprintIds()[0]); map.command('show-sprint'); }, [task]);
  await settle();
  const cardText = () => m(([i]) => document.querySelector(`.fsb [data-scard="${i}"]`)?.textContent ?? null, [task]);
  // Where the Sprint box is (selected, so it is drawn wherever it is): the view takes in it and the note.
  const sb = await m(() => { const b = map.sprintBoxIds()[0]; map.selectIds([b]); const r = document.querySelector(`g[data-id="${b}"]`).getBBox(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  const left = Math.min(100, sb.x) - 40, top = Math.min(200, sb.y) - 60;
  const zoom = Math.min(1, 1100 / (Math.max(460, sb.x + sb.width) - left), 700 / (Math.max(320, sb.y + sb.height) - top));
  await m(([x, y, z]) => { map.select([]); map.look(x, y, z); }, [left, top, zoom]); await settle();
  if (process.env.DBG) console.log('card', JSON.stringify(sb), zoom, await cardText());
  // (F2 on the selected note opens it for typing, as a click on its words does)
  await m(([i]) => map.selectIds([i]), [task]); await page.keyboard.press('F2'); await settle();
  same(await m(() => map.noteEditorOpen()), true, 'the note opens again for typing');
  await page.keyboard.press('Control+Home'); await page.keyboard.press('End');
  await m(() => map.startTiming());
  await page.keyboard.type('Q', { delay: 20 });
  await page.waitForTimeout(60);
  const sprintDraws = (await m(() => map.stopTiming())).render.length;
  ok(sprintDraws > 0, `a letter in a note box that is a Sprint card still draws the map (${sprintDraws})`);
  const card = await cardText();
  ok(card?.includes('TaskQ'), `its Sprint card shows the letter at once (${card})`);
  await page.keyboard.press('Escape'); await settle();
  await page.close();
});

// ================================================================ notes: speed
// 200 different notes (each measured, none cached by sharing text): opening, moving the map and redrawing stay fast.
// The limits are a few times what a laptop takes, so a slow CI machine passes and a real slowdown does not.
const LIMITS = { open: 1000, move: 4, render: 60 };
// ================================================================ attachments
await part('attachments (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const dir = mkdtempSync(join(tmpdir(), 'forma-attach-'));
  const file = (name, bytes) => { const p = join(dir, name); writeFileSync(p, bytes); return p; };
  const cdp = await page.context().newCDPSession(page);
  // A real drag of files from the desktop into the page (CDP's own drag, the one DevTools uses). Files are read and
  // saved in the background: wait until the drop shows (the map, the note being typed, a question or a notice
  // changes), not a fixed time, which a busy release machine once overran.
  const seen = () => m(() => JSON.stringify([map.tree(), map.editing(), map.dialogs().length, map.notices().length]));
  const drop = async (paths, x, y) => {
    const before = await seen();
    const data = { items: [], files: paths, dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x, y, data });
    let i = 0;
    while (i++ < 200 && (await seen()) === before) await page.waitForTimeout(50);
    if ((await seen()) === before) throw new Error(`drop at ${x},${y}: nothing changed after 10 s`);
    await page.waitForTimeout(400); // then as long as the old fixed wait, so placement and drawing are done too
  };
  const blank = { x: 1000, y: 120 };
  const notesNow = () => m(() => map.noteIds());

  // ---- a picture dropped on empty space: a free picture (no note box), its top-left corner at the drop, at its stored size ----
  const frees = () => m(() => map.freePictures());
  const cat = file('cat.png', makePng(600, 400, [200, 70, 70]));
  const before = await notesNow();
  const freeBefore = await frees();
  await drop([cat], blank.x, blank.y);
  same(await notesNow(), before, 'a dropped picture makes no note');
  const freeAfter = await frees();
  same(freeAfter.length, freeBefore.length + 1, 'a dropped picture makes one free picture');
  const free1 = freeAfter.find((f) => !freeBefore.some((o) => o.id === f.id));
  same(free1.title, '![[cat.png|300x200]]', 'it holds one line, with the picture stored at 300 wide');
  const files = await m(() => map.vaultFiles());
  ok(files['Attachments/cat.png'] > 0, `the file was saved in the attachment folder (${JSON.stringify(Object.keys(files))})`);
  same(await m(() => map.vaultBytes('Attachments/cat.png')), [...makePng(600, 400, [200, 70, 70]).subarray(0, 16)], 'the saved file is the dropped one, byte for byte');
  await settle();
  const scale = await m(() => map.scale());
  const drawn = (await frees()).find((f) => f.id === free1.id);
  ok(drawn.image, 'the picture is drawn');
  ok(Math.abs(drawn.rect.w / scale - 300) < 1.5 && Math.abs(drawn.rect.h / scale - 200) < 1.5, `the picture is drawn 300 x 200 (${drawn.rect.w / scale} x ${drawn.rect.h / scale})`);
  ok(Math.abs(drawn.rect.x - blank.x) < 2 && drawn.rect.y >= blank.y - 2, `its top-left corner is at the drop (${drawn.rect.x},${drawn.rect.y})`);
  same(await m(() => map.overlaps()), [], 'the new picture is clear of the others');

  // ---- one undo takes the picture away; the file stays (like Obsidian) ----
  await m(() => map.undo()); await settle();
  same((await frees()).length, freeBefore.length, 'one undo removes the picture');
  ok('Attachments/cat.png' in (await m(() => map.vaultFiles())), 'the file stays in the vault');

  // ---- two files dropped together: one free picture each, in a row from the drop ----
  const dog = file('dog.png', makePng(120, 80, [60, 90, 200]));
  const bird = file('bird.png', makePng(1200, 300, [60, 200, 90]));
  await drop([dog, bird], blank.x, blank.y);
  const two = (await frees()).filter((f) => !freeBefore.some((o) => o.id === f.id));
  same(two.map((f) => f.title), ['![[dog.png|120x80]]', '![[bird.png|300x75]]'], 'several files: one picture each, in order');
  await settle();
  const row = (await frees()).filter((f) => two.some((t) => t.id === f.id));
  same(row.map((f) => [Math.round(f.rect.w / scale), Math.round(f.rect.h / scale), f.image]), [[120, 80, true], [300, 75, true]], 'both pictures are drawn at their stored sizes');
  ok(Math.abs((row[1].rect.x - row[0].rect.x) / scale - (120 + 16)) < 1.5 && Math.abs(row[1].rect.y - row[0].rect.y) < 1.5, 'the second is 16 to the right of the first, level with it');
  await m(() => map.undo()); await settle();
  same((await frees()).length, freeBefore.length, 'one undo takes the whole row away');

  // ---- dropped on a note: added at its end ----
  const noteP = await m(() => map.point('note:Shopping', 'middle'));
  const eggs = file('eggs.png', makePng(50, 50, [250, 200, 0]));
  await drop([eggs], noteP.x, noteP.y);
  same(await m(() => map.noteTextOf('note')), 'Shopping\n- eggs\n- milk\n![[eggs.png|50x50]]', 'dropped on a note, the picture goes at its end');
  await m(() => map.undo()); await settle();

  // ---- dropped on a node of the map: a free picture beside it (a picture on the node itself comes later, F3) ----
  const aP = await m(() => map.point('A'));
  const notesBeforeA = (await notesNow()).length, freesBeforeA = (await frees()).length;
  await drop([eggs], aP.x, aP.y);
  same((await notesNow()).length, notesBeforeA, 'dropped on a node: no note');
  same((await frees()).length, freesBeforeA + 1, '…a free picture');
  same(await m(() => map.tree().split(' [')[0]), 'Central(A(A1,A2),B)', 'the map itself is not changed');
  same(await m(() => map.overlaps()), [], '…and it is clear of the others');
  await m(() => map.undo()); await settle();

  // ---- a screenshot on the clipboard: Ctrl+V on a selected note adds it; on empty space it makes a note ----
  const shot = makePng(800, 450, [90, 90, 90]);
  await m(([b]) => map.setClipboardImage('image/png', b), [shot.toString('base64')]);
  await m(() => map.select(['note:Shopping']));
  await m(() => map.focus());
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(400); await settle();
  const shopping = await m(() => map.noteTextOf('note'));
  ok(/^Shopping\n- eggs\n- milk\n!\[\[Pasted image \d{14}\.png\|300x169\]\]$/.test(shopping), `Ctrl+V with a screenshot adds it to the selected note (${JSON.stringify(shopping)})`);
  await m(() => map.undo()); await settle();
  // on empty space a screenshot makes a free picture
  await m(() => map.select([])); await m(() => map.focus());
  const freesShot = (await frees()).length;
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(400); await settle();
  same((await frees()).length, freesShot + 1, 'Ctrl+V with a screenshot on empty space makes a free picture');
  ok(/^!\[\[Pasted image \d{14}\.png\|300x169\]\]$/.test((await frees()).at(-1).title), 'it is stored at 300 wide');
  await m(() => map.undo()); await settle();
  // with a Node selected a screenshot becomes its picture child (like a free picture dragged onto it); no note, no free picture
  const childrenBefore = (await m(() => map.childPictures())).length, freesNode = (await frees()).length, notesNode = (await notesNow()).length;
  await m(() => map.select(['A'])); await m(() => map.focus());
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(400); await settle();
  const kids = await m(() => map.childPictures());
  same(kids.length, childrenBefore + 1, 'Ctrl+V with a screenshot and a Node selected makes a picture child');
  same(kids.at(-1)?.parent, 'a', '…of that Node');
  ok(/^!\[\[Pasted image \d{14}\.png\|300x169\]\]$/.test(kids.at(-1)?.title ?? ''), '…stored at 300 wide');
  same(kids.at(-1)?.hasPosition, false, '…placed by the tree');
  same([(await frees()).length, (await notesNow()).length], [freesNode, notesNode], '…no free picture and no note');
  same(await m(() => map.selected()), [kids.at(-1)?.title], '…and it is selected');
  await m(() => map.undo()); await settle();
  same((await m(() => map.childPictures())).length, childrenBefore, 'one undo takes it away');
  // while the Node's title is typed in: the picture's line goes into the title in place of the selected words
  await m(() => map.select(['A'])); await m(() => map.focus());
  await page.keyboard.press('F2'); await settle();
  same(await m(() => map.editing()), 'A', 'the title is open for typing');
  await m(([b]) => map.pastePicture(b), [[...makePng(30, 20, [9, 9, 9])]]);
  for (let i = 0; i < 20 && !/Pasted image/.test(await m(() => map.editing()) ?? ''); i++) await page.waitForTimeout(100);
  ok(/^!\[\[Pasted image [^\]]+\.png\|30x20\]\]$/.test(await m(() => map.editing()) ?? ''), `a pasted screenshot goes into the title (${await m(() => map.editing())})`);
  await page.keyboard.press('Enter'); await settle();
  ok((await m(() => map.tree())).includes('Pasted image'), 'the title keeps it');
  await m(() => map.undo()); await settle();
  // no room below the spot: the picture stays where it was pasted, not pushed out of view (owner's OneNote picture, 12-23)
  const low = { x: 700, y: 640 };
  await page.mouse.click(low.x, low.y); await settle(); await m(() => map.focus());
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(400); await settle();
  await page.mouse.click(low.x, low.y - 90); await settle(); await m(() => map.focus()); // blank, just above that picture
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(400); await settle();
  const second = (await frees()).at(-1);
  same((await frees()).length, freesShot + 2, 'two screenshots, two free pictures');
  ok(second.rect !== null && Math.abs(second.rect.y - (low.y - 90)) < 6, `a picture with no room below stays where it was pasted (${JSON.stringify(second.rect)})`);
  await m(() => map.undo()); await m(() => map.undo()); await settle();
  // OneNote with several pictures selected: the HTML holds each (megabytes of it), beside one bitmap of the lot (owner, 12-23)
  const shape = (w, h, c) => makePng(w, h, c).toString('base64');
  const inNote = (b64, w, h) => `<p style="margin:0in"><img src="data:image/png;base64,${b64}" width="${w}" height="${h}" alt="a &gt; b"></p>`;
  const oneNoteHtml = (body) => `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator content="Microsoft OneNote 15"></head><body><div style="direction:ltr;border-width:100%"><div style="direction:ltr;margin-top:0in;margin-left:0in;width:8in">${body}</div></div></body></html>`;
  const filler = `<!--${'x'.repeat(2_100_000)}-->`; // longer than the HTML of a whole page, as real pictures make it
  const three = [[40, 30], [50, 20], [20, 60]].map(([w, h], i) => inNote(shape(w, h, [60 * i, 90, 120]), w, h)).join('');
  await m(([h, b]) => map.setClipboardPictures(h, b), [oneNoteHtml(three + filler), shape(110, 60, [1, 2, 3])]);
  const freesPics = (await frees()).length, notesPics = (await notesNow()).length;
  await m(() => map.select([])); await m(() => map.focus());
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(600); await settle();
  same((await frees()).slice(freesPics).map((f) => f.title.replace(/Pasted image [^|]+/, 'p')), ['![[p|40x30]]', '![[p|50x20]]', '![[p|20x60]]'], 'OneNote pictures paste as one free picture each, in order');
  same((await notesNow()).length, notesPics, '…and no note');
  await m(() => map.undo()); await settle();
  same((await frees()).length, freesPics, 'one Ctrl+Z takes them all away');
  // words with a picture among them: one note, the picture where it stood; the little To Do box is no picture but a task
  const todo = `<p style="margin:0in"><img src="data:image/png;base64,${shape(16, 16, [0, 0, 0])}" width="16" height="16" alt="To Do">Before</p>`;
  const mixed = `${todo}${inNote(shape(40, 30, [9, 90, 9]), 40, 30)}<p style="margin:0in">After</p>`;
  await m(([h, t]) => map.setClipboardHtml(h, t), [oneNoteHtml(mixed + filler), 'Before\r\n\r\nAfter\r\n']);
  await m(() => map.select([])); await m(() => map.focus());
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(600); await settle();
  same((await notesNow()).length, notesPics + 1, 'words and a picture paste as one note');
  const wordsNote = (await m(() => map.tree())).split('[note:').at(-1);
  ok(/^- \[ \] Before\/\/?!\[\[Pasted image [^\]]+\|40x30\]\]\/\/?After\]/.test(wordsNote), `the picture stands between the words, the To Do line a task (${wordsNote})`);
  await m(() => map.undo()); await settle();
  // text on the clipboard still pastes as text
  await m(() => map.setClipboard('plain words'));
  const countBefore = (await notesNow()).length;
  await m(() => map.select([])); await m(() => map.focus());
  await m(() => map.key('Mod', 'V')); await page.waitForTimeout(300); await settle();
  same((await notesNow()).length, countBefore + 1, 'text on the clipboard still pastes as a note');

  // ---- while a note is open for typing: a picture dropped on it or pasted goes in at the caret, and it stays open ----
  const [typing] = await m(() => map.addNotes([{ text: 'Trip\nday one', x: 600, y: 300 }]));
  await m(() => map.look(400, 200, 1)); await settle();
  const tp = await m(([i]) => { const p = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: p.right - 2, y: p.top + p.height / 2 }; }, [typing]);
  await page.mouse.click(tp.x, tp.y); await settle();
  await page.keyboard.press('End');
  await page.keyboard.type(' (new)');
  const fish = file('fish.png', makePng(80, 40, [20, 120, 200]));
  const onNote = await m(([i]) => { const r = document.querySelector('.fn-editor').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 4 }; }, [typing]);
  await drop([fish], onNote.x, onNote.y); await settle();
  same(await m(() => map.editing()), 'Trip (new)\n![[fish.png|80x40]]\nday one', 'a file dropped on the note being typed in goes in at the caret, with what was typed');
  same((await m(() => map.noteEditor()))?.tags.includes('img'), true, '…shows as a picture in the editor, which stays open');
  await m(([b]) => map.pastePicture(b), [[...makePng(30, 20, [9, 9, 9])]]);
  for (let i = 0; i < 20 && !/Pasted image/.test(await m(() => map.editing()) ?? ''); i++) await page.waitForTimeout(100);
  ok(/^Trip \(new\)\n!\[\[fish\.png\|80x40\]\]\n!\[\[Pasted image [^\]]+\.png\|30x20\]\]\nday one$/.test(await m(() => map.editing()) ?? ''), `a pasted screenshot goes in at the caret (${await m(() => map.editing())})`);
  // OneNote's copy with a picture among the words, pasted while typing: both go in, the picture where it stood
  const pic = makePng(40, 30, [9, 90, 9]).toString('base64');
  const copied = `<html><head><meta name=Generator content="Microsoft OneNote 15"></head><body><div style="direction:ltr;border-width:100%"><p style="margin:0in">Alpha</p><p style="margin:0in"><img src="data:image/png;base64,${pic}" width="40" height="30"></p><p style="margin:0in">Omega</p></div></body></html>`;
  await m(([h]) => map.pasteHtml(h, 'Alpha\r\nOmega\r\n'), [copied]);
  for (let i = 0; i < 20 && !/Omega/.test(await m(() => map.editing()) ?? ''); i++) await page.waitForTimeout(100);
  ok(/Alpha\n!\[\[Pasted image [^\]]+\|40x30\]\]\nOmega/.test(await m(() => map.editing()) ?? ''), `OneNote words and picture paste into the note being typed (${await m(() => map.editing())})`);
  await page.keyboard.press('Control+z'); await settle();
  // A file dropped elsewhere while typing: what was typed is saved first, and the file gets its own note.
  const countT = (await frees()).length;
  await drop([fish], 1000, 650); await settle();
  same(await m(() => map.noteEditor()), null, 'a file dropped elsewhere closes the editor');
  ok(/^Trip \(new\)\n!\[\[fish\.png/.test(await m(([i]) => map.noteTextOf(i), [typing])), 'what was typed is saved');
  same((await frees()).length, countT + 1, '…and the picture is a free picture of its own');

  // ---- a file the vault does not have: a gray card at its stored size ----
  const [gone] = await m(() => map.addNotes([{ text: 'Lost\n![[nope.png|120x80]]', x: 600, y: 500 }]));
  await m(() => map.look(400, 300, 1)); await settle();
  const card = (await m(([i]) => map.missing(i), [gone]))[0];
  same(card?.text, 'Missing: nope.png', 'a picture that is not in the vault shows a gray "Missing" card');
  const sc2 = await m(() => map.scale());
  ok(card && Math.abs(card.w / sc2 - 120) < 1.5 && Math.abs(card.h / sc2 - 80) < 1.5, `…of the stored size (${card?.w / sc2} x ${card?.h / sc2})`);

  if (process.env.SMOKE_ATTACH_SHOT) { await m(() => map.look(-300, -150, 1)); await settle(); await page.screenshot({ path: process.env.SMOKE_ATTACH_SHOT }); }

  // ---- a big file asks first: Leave out drops it, Copy into vault saves it ----
  const big = join(dir, 'big.bin'); writeFileSync(big, ''); truncateSync(big, 51 * 1024 * 1024);
  const countAsk = (await frees()).length;
  await drop([big], blank.x, blank.y);
  const ask = await m(() => map.dialogs());
  ok(ask.length === 1 && /big.bin \(51 MB\)/.test(ask[0].text) && ask[0].actions.includes('copy') && ask[0].actions.includes('skip'), `a file over 50 MB asks first (${JSON.stringify(ask)})`);
  await m(() => map.pressDialog('skip')); await page.waitForTimeout(300);
  same((await frees()).length, countAsk, 'Leave out: nothing is added');
  ok(!('Attachments/big.bin' in (await m(() => map.vaultFiles()))), '…and nothing is copied');
  await drop([big], blank.x, blank.y);
  ok((await m(() => map.dialogs())).length === 1, 'the big-file question opens again…');
  await page.keyboard.press('Escape');
  ok((await m(() => map.dialogs())).length === 0, '…and a real Escape key press closes it');
  await page.waitForTimeout(300);
  same((await frees()).length, countAsk, '…as Leave out: nothing is added');
  await drop([big], blank.x, blank.y);
  await m(() => map.pressDialog('copy'));
  for (let i = 0; i < 50 && (await frees()).length === countAsk; i++) await page.waitForTimeout(100); // 51 MB takes a moment to read
  await settle();
  ok('Attachments/big.bin' in (await m(() => map.vaultFiles())), 'Copy into vault: the file is saved');
  same((await frees()).length, countAsk + 1, '…and it becomes a free file card');

  // ---- a picture dropped on a Node whose title is being typed (desktop: the note editor, A2): not into the title ----
  await m(() => { map.select(['A1']); map.focus(); });
  await page.keyboard.press('F2'); await settle();
  ok(await m(() => map.noteEditorOpen()), 'the title of A1 is being typed');
  const a1 = await m(() => map.point('A1'));
  const freesTyping = (await frees()).length;
  await drop([cat], a1.x, a1.y);
  const typedNow = await m(() => map.editing());
  ok(typedNow === null || typedNow === 'A1', `the dropped picture did not go into the title (${JSON.stringify(typedNow)})`);
  await page.keyboard.press('Escape'); await settle();
  ok((await m(() => map.tree())).includes('A(A1,A2)'), `…and the title is as it was (${await m(() => map.tree())})`);
  same((await frees()).length, freesTyping + 1, '…it is placed as a drop on a Node always is (a free picture)');
  // A screenshot pasted into a title being typed goes in, as it did in the text box.
  await m(() => { map.select(['A2']); map.focus(); });
  await page.keyboard.press('F2'); await settle();
  await page.keyboard.press('End');
  await m(([b]) => map.pastePicture(b), [[...makePng(30, 20, [9, 9, 9])]]);
  for (let i = 0; i < 20 && !/Pasted image/.test(await m(() => map.editing()) ?? ''); i++) await page.waitForTimeout(100);
  ok(/^A2\n!\[\[Pasted image [^\]]+\.png\|30x20\]\]$/.test(await m(() => map.editing()) ?? ''), `a screenshot pasted into a title goes in (${JSON.stringify(await m(() => map.editing()))})`);
  await page.keyboard.press('Escape'); await settle();

  // ---- an .xmind map takes no attachments yet (it asks to be converted first) ----
  await m(() => map.setExtension('xmind'));
  const noticesBefore = (await m(() => map.notices())).length;
  const countX = (await notesNow()).length, freesX = (await frees()).length;
  await drop([cat], blank.x, blank.y);
  same([(await notesNow()).length, (await frees()).length], [countX, freesX], 'an .xmind map takes nothing');
  ok((await m(() => map.notices())).slice(noticesBefore).some((t) => /Convert to \.forma/.test(t)), '…and says to convert it first');
  await m(() => map.setExtension('forma'));
  await page.close();
  rmSync(dir, { recursive: true, force: true });
});

// ================================================================ attachments: cards for video, audio, PDF and files (A2)
await part('attachments cards (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const dir = mkdtempSync(join(tmpdir(), 'forma-cards-'));
  const file = (name, bytes) => { const p = join(dir, name); writeFileSync(p, bytes); return p; };
  const cdp = await page.context().newCDPSession(page);
  const seen = () => m(() => JSON.stringify([map.tree(), map.editing(), map.dialogs().length, map.notices().length]));
  const drop = async (paths, x, y) => {
    const before = await seen();
    const data = { items: [], files: paths, dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x, y, data });
    let i = 0;
    while (i++ < 200 && (await seen()) === before) await page.waitForTimeout(50);
    if ((await seen()) === before) throw new Error(`drop at ${x},${y}: nothing changed after 10 s`);
    await page.waitForTimeout(400);
  };
  // A second of silence as a real WAV, so Chromium can play it; the video and PDF are not real files (nothing reads them).
  const wav = (() => {
    const n = 8000, b = Buffer.alloc(44 + n, 128);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
    return b;
  })();
  const clip = file('clip.mp4', Buffer.alloc(2 * 1024 * 1024, 7));
  const song = file('song.wav', wav);
  const report = file('Report.pdf', Buffer.alloc(1.5 * 1024 * 1024, 1));
  const sheet = file('budget.xlsx', Buffer.alloc(900, 2));
  // A note to drop on: files dropped on empty space become free file cards (F4, smoke/free-pictures.mjs), not a note.
  const blank = { x: 1000, y: 120 };
  const [id] = await m(() => map.addNotes([{ text: 'Files', x: 700, y: 60, width: 300 }]));
  await m(() => map.look(500, 0, 1)); await settle();
  const before = await m(() => map.noteIds());
  const view0 = await m(() => map.viewport());

  // ---- four files dropped together on a note: the video as its frame, a card for each other, with icon, name, type and size ----
  const onFiles = await m(() => map.point('note:Files'));
  await drop([clip, song, report, sheet], onFiles.x, onFiles.y);
  same(await m(([i]) => map.noteTextOf(i), [id]), 'Files\n![[clip.mp4]]\n![[song.wav]]\n![[Report.pdf]]\n![[budget.xlsx]]', 'the note holds one plain line per file');
  const saved = await m(() => map.vaultFiles());
  ok(['Attachments/clip.mp4', 'Attachments/song.wav', 'Attachments/Report.pdf', 'Attachments/budget.xlsx'].every((p) => p in saved), 'the files are in the attachment folder');
  await settle();
  const cards = await m(([i]) => map.cards(i), [id]);
  same(cards.map((c) => [c.icon, c.name, c.detail]), [['🎵', 'song.wav', 'WAV · 7.9 KB'], ['📄', 'Report.pdf', 'PDF · 1.5 MB'], ['📎', 'budget.xlsx', 'XLSX · 900 B']], 'each other file is a card with its icon, name, type and size');
  const film = () => m(([i]) => map.shownVideo(i), [id]);
  ok((await film())?.play, 'the video is drawn as a frame (dark, with its name, when none can be read) with a ▶');
  same(cards.map((c) => [c.href, c.play]), [[null, 'song.wav'], ['Report.pdf', null], ['budget.xlsx', null]], 'audio plays, PDF and other files open');
  ok(cards.every((c) => c.h >= 30 && c.h <= 80 && c.w >= 170), `the cards are card-sized (${JSON.stringify(cards.map((c) => [Math.round(c.w), Math.round(c.h)]))})`);
  ok(!/!\[\[/.test((await m(([i]) => map.note(i), [id])).text ?? ''), 'no ![[ ]] shows');
  ok((await m(([i]) => map.note(i), [id])).fits, 'the note box fits its cards');
  same(await m(() => map.overlaps()), [], 'the new note is clear of the others');
  same(await m(() => map.viewport()), view0, 'adding files does not move the view');

  // A PDF dropped on empty space is a free file card, not a note; one undo takes it away and the file stays in the vault (like Obsidian).
  const freeBefore = (await m(() => map.freePictures())).length;
  await drop([report], 1000, 740);
  same((await m(() => map.noteIds())).length, before.length, 'a PDF dropped on empty space makes no note');
  same((await m(() => map.freePictures())).length, freeBefore + 1, '…a free file card');
  await settle();
  const dropped = (await m(() => map.freePictures())).find((f) => f.card);
  same([dropped?.card?.icon, dropped?.card?.name, dropped?.card?.detail, dropped?.title], ['📄', 'Report 1.pdf', 'PDF · 1.5 MB', '![[Report 1.pdf]]'], '…drawn as the card of a note, its line without a size');
  await m(() => map.undo()); await settle();
  same((await m(() => map.freePictures())).length, freeBefore, 'one undo removes that card');
  ok('Attachments/Report 1.pdf' in (await m(() => map.vaultFiles())), '…and the file stays in the vault');

  // ---- a PDF card opens the file in Obsidian; the note is not edited and nothing moves ----
  const pdf = cards[1];
  await page.mouse.click(pdf.x, pdf.y); await settle();
  same(await m(() => map.vaultLinks()), ['Report.pdf'], 'a click on the PDF card opens the file');
  same(await m(() => map.noteEditor()), null, '…and the note is not opened for typing');
  await page.mouse.click(cards[2].x, cards[2].y); await settle();
  same((await m(() => map.vaultLinks())).at(-1), 'budget.xlsx', 'a click on another file card opens it too');
  same(await m(() => map.viewport()), view0, 'opening files does not move the view');

  // ---- an audio card plays in a player over the map, on top of the card ----
  const song0 = cards[0];
  await page.mouse.click(song0.x, song0.y); await settle();
  let pl = await m(() => map.player());
  ok(pl && pl.tag === 'audio' && pl.src.startsWith('blob:'), `a click on the audio card opens an audio player (${JSON.stringify(pl)})`);
  ok(pl && Math.abs(pl.x - (song0.x - song0.w / 2)) < 3 && Math.abs(pl.y + pl.h / 2 - song0.y) < 3, 'the player sits on the card');
  ok(pl && pl.h <= 45 && Math.abs(pl.w - song0.w) < 3, `…an audio bar as wide as the card (${pl?.w} x ${pl?.h})`);
  if (process.env.SMOKE_CARDS_SHOT) await page.screenshot({ path: process.env.SMOKE_CARDS_SHOT });
  same(await m(() => map.noteEditor()), null, 'playing does not edit the note');
  same(await m(() => map.viewport()), view0, 'playing does not move the view');
  // The map moves: the player follows its card.
  await m(() => map.look(-250, -80, 1)); await settle();
  const movedCard = (await m(([i]) => map.cards(i), [id]))[0];
  pl = await m(() => map.player());
  ok(pl && Math.abs(pl.x - (movedCard.x - movedCard.w / 2)) < 3 && Math.abs(pl.y + pl.h / 2 - movedCard.y) < 3, 'the map moved and the player stayed on its card');
  // Escape closes it, and nothing keeps playing.
  await m(() => map.select(['Central'])); // (a click on a card selects nothing; the selection is the map's)
  await page.mouse.click(movedCard.x, movedCard.y); await settle();
  const selBefore = await m(() => map.selected());
  await m(() => map.focus()); // (the click may have landed on the player's own controls, which keep the key to themselves in this headless browser)
  await page.keyboard.press('Escape'); await settle();
  same(await m(() => map.player()), null, 'Escape closes the player');
  same(await m(() => map.selected()), selBefore, '…and that Escape does nothing else: the selection stays');
  same(await m(() => map.mediaElements()), 0, '…and no media element is left');

  // ---- a video: its ▶ plays it where it is; a file that cannot be played says so ----
  const vid = await film();
  await page.mouse.click(vid.play.x, vid.play.y); await settle();
  pl = await m(() => map.player());
  ok(pl && pl.kind === 'video', 'a click on the video\'s ▶ opens a player');
  ok(pl && Math.abs(pl.w - vid.w) < 2 && Math.abs(pl.h - vid.h) < 2 && Math.abs(pl.x - vid.x) < 2, `…in place (${pl?.w} x ${pl?.h})`);
  for (let i = 0; i < 30 && !/Cannot play/.test((await m(() => map.player()))?.text ?? ''); i++) await page.waitForTimeout(100);
  ok(/Cannot play clip\.mp4/.test((await m(() => map.player()))?.text ?? ''), 'a video that cannot be played says so');
  // A press anywhere else closes it; the press does its own work.
  await page.mouse.click(blank.x, blank.y + 300); await settle();
  same(await m(() => map.player()), null, 'a press elsewhere closes the player');
  // One player at a time: opening the audio one closes the video one.
  await page.mouse.click(vid.play.x, vid.play.y); await settle();
  await m(() => map.player());
  // Far away from the card: the player goes with it.
  await m(() => map.look(2500, 2500, 1)); await settle();
  same(await m(() => map.player()), null, 'the card is off screen: the player is gone');
  await m(() => map.look(-250, -80, 1)); await settle();

  // ---- save and reopen keeps the cards ----
  await m(() => map.timeOpen()); await settle();
  same((await m(([i]) => map.cards(i), [id])).map((c) => c.name), ['song.wav', 'Report.pdf', 'budget.xlsx'], 'reopened, the cards are there');
  ok((await film())?.play, '…and the video');
  // ---- a file the vault does not have: the gray card, nothing to open or play ----
  const [gone] = await m(() => map.addNotes([{ text: 'Lost\n![[nope.pdf]]\n![[nope.mp4]]', x: 600, y: 500 }]));
  await m(() => map.look(400, 300, 1)); await settle();
  same((await m(([i]) => map.missing(i), [gone])).map((c) => c.text), ['Missing: nope.pdf', 'Missing: nope.mp4'], 'files the vault does not have are gray "Missing" cards');
  same(await m(([i]) => map.cards(i), [gone]), [], '…not cards');

  // ---- pasted into the note being typed in: the file keeps its name and goes in at the caret ----
  const [typing] = await m(() => map.addNotes([{ text: 'Trip\nday one', x: 600, y: 300 }]));
  await m(() => map.look(400, 200, 1)); await settle();
  const tp = await m(([i]) => { const p = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: p.right - 2, y: p.top + p.height / 2 }; }, [typing]);
  await page.mouse.click(tp.x, tp.y); await settle();
  await page.keyboard.press('End');
  await m(() => map.pasteFile('paper.pdf', 'application/pdf', [37, 80, 68, 70]));
  for (let i = 0; i < 30 && !/paper\.pdf/.test(await m(() => map.editing()) ?? ''); i++) await page.waitForTimeout(100);
  same(await m(() => map.editing()), 'Trip\n![[paper.pdf]]\nday one', 'a pasted PDF goes in at the caret under its own name');
  same(await m(() => document.querySelectorAll('.fn-editor .fn-card').length), 1, '…and shows as a card in the editor');
  await page.keyboard.press('Escape'); await settle();
  await page.close();

  // ---- on a phone the cards show, and a tap opens the file ----
  const ph = await open(true);
  await ph.m(() => map.vaultPut('Attachments/Report.pdf', [37, 80, 68, 70]));
  const [pn] = await ph.m(() => map.addNotes([{ text: 'Docs\n![[Report.pdf]]', x: 0, y: 200 }]));
  await ph.m(() => map.look(-100, 100, 1)); await ph.page.waitForTimeout(450);
  const pcard = (await ph.m(([i]) => map.cards(i), [pn]))[0];
  same([pcard?.name, pcard?.detail], ['Report.pdf', 'PDF · 4 B'], 'the phone shows the card');
  ok(pcard && pcard.h >= 44, `the card is a touch target, 44 px or more (${pcard?.h})`);
  await ph.page.touchscreen.tap(pcard.x, pcard.y); await ph.page.waitForTimeout(450);
  same(await ph.m(() => map.vaultLinks()), ['Report.pdf'], 'a tap on the card opens the file');
  await ph.page.close();
  rmSync(dir, { recursive: true, force: true });
});

await part('notes: speed', async () => {
  const { page, m } = await open(false);
  const notes = Array.from({ length: 200 }, (_, i) => ({
    x: (i % 20) * 420, y: 600 + Math.floor(i / 20) * 320,
    text: i % 4 === 0 ? `# Note ${i}\n**bold ${i}** and ==mark ${i}==\n1. one ${i}\n2. two ${i}`
      : i % 4 === 1 ? `Table ${i}\n| a${i} | b${i} |\n|---|---|\n| ${i} | ${i * 2} |`
      : i % 4 === 2 ? `Plain note ${i}\n- item ${i}\n- item ${i + 1}\n\t- deeper ${i}`
      : `Long note ${i} ${'word '.repeat(40 + (i % 9))}`,
  }));
  await m(([ns]) => map.addNotes(ns), [notes]);
  const openMs = await m(() => map.timeOpen());
  ok(openMs < LIMITS.open, `opening a map with 200 notes takes ${Math.round(openMs)} ms (limit ${LIMITS.open})`);
  await m(() => map.look(0, 600, 1));
  const c = await m(() => map.noteCounts());
  ok(c.hidden > 150, `zoomed in, notes off screen are hidden (${c.hidden} of ${c.drawn})`);
  await m(() => map.startTiming());
  await page.mouse.move(600, 400);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(i < 20 ? 60 : -60, 40);
  for (let i = 0; i < 20; i++) await page.mouse.move(100 + i * 50, 300 + (i % 5) * 60); // hover redraws notes
  const t = await m(() => map.stopTiming());
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const maxR = Math.max(0, ...t.render);
  console.log(`notes speed: open ${Math.round(openMs)} ms, move avg ${avg(t.move).toFixed(2)} ms over ${t.move.length}, redraw avg ${avg(t.render).toFixed(1)} ms / max ${maxR.toFixed(1)} ms over ${t.render.length}`);
  ok(avg(t.move) < LIMITS.move, `moving the map takes ${avg(t.move).toFixed(2)} ms a step (limit ${LIMITS.move})`);
  ok(t.render.length > 0 && maxR < LIMITS.render, `a redraw with 200 notes takes at most ${maxR.toFixed(1)} ms (limit ${LIMITS.render})`);
  await page.close();
});

// G1: note sizes kept on this device. Opening the same map again uses them (no measuring, same layout, no extra redraw);
// a kept size that is wrong is replaced by the measured one and the map laid out again.
await part('notes: sizes kept on the device', async () => {
  const { page, m } = await open(false);
  const notes = Array.from({ length: 30 }, (_, i) => ({
    x: (i % 6) * 420, y: 600 + Math.floor(i / 6) * 320,
    text: i % 3 === 0 ? `# Note ${i}\n**bold ${i}** and ==mark ${i}==\n1. one ${i}\n2. two ${i}`
      : i % 3 === 1 ? `Table ${i}\n| a${i} | b${i} |\n|---|---|\n| ${i} | ${i * 2} |` : `Long note ${i} ${'word '.repeat(30 + (i % 9))}`,
  }));
  await m(([ns]) => map.addNotes(ns), [notes]);
  await m(() => map.timeOpen()); // a first open: measured, and kept
  const first = await m(() => map.keptStats());
  ok(first.measured >= 30, `a first open measures the notes and keeps their sizes (${JSON.stringify(first)})`);
  const layout1 = await m(() => map.layoutKey());
  await m(() => map.timeOpen());
  await page.waitForTimeout(300);
  const second = await m(() => map.keptStats());
  same(second.measured, first.measured, `opening the map again measures no note (${JSON.stringify(first)} then ${JSON.stringify(second)})`);
  ok(second.used >= 30, `the second open used the kept sizes (${second.used})`);
  ok(second.verified >= 1 && second.wrong === 0, `the notes drawn were compared with them and none was wrong (${JSON.stringify(second)})`);
  same(await m(() => map.layoutKey()), layout1, 'the layout is the same as the first open, box for box');
  console.log(`kept sizes: the device look took ${second.fingerprintMs.toFixed(1)} ms to measure`);
  const c = await m(() => map.noteCounts());
  ok(c.built >= 1, `the notes in view are drawn (${c.built} built)`);
  // The device's storage has the sizes about 2 s after the page is idle.
  await page.waitForTimeout(2300);
  ok((await m(() => map.keptRecord())) !== null, 'the sizes were written to the device after the page was idle');
  // A stale record: every kept size is 40 px too wide. Opening finds it, uses the measured sizes and lays the map out again.
  await m(() => map.keptLie(40));
  await m(() => map.timeOpen());
  await page.waitForTimeout(700);
  same(await m(() => map.layoutKey()), layout1, 'a stale kept size is replaced: the layout is the right one again');
  const lied = await m(() => map.keptStats());
  ok(lied.wrong >= 1, `the wrong sizes were noticed (${JSON.stringify(lied)})`);
  await page.close();
});

// G2: board and Sprint box sizes kept on this device. Opening the same map again at 100 % lays every board out with its kept size
// and builds only the boards drawn (near the screen); the layout is the same, box for box, as one where every board was built.
// A card selected in a board that is not built (a search jump) builds that board; a board that comes into view is built then;
// a kept size that is wrong is replaced and the map laid out again.
// The boxes whose place or size differ between two layouts (layoutKey), the first few: [] when they are the same.
const layoutDiff = (a, b) => {
  const at = new Map(JSON.parse(b).map((x) => [x[0], JSON.stringify(x)]));
  const out = JSON.parse(a).filter((x) => at.get(x[0]) !== JSON.stringify(x)).map((x) => `${JSON.stringify(x)} was ${at.get(x[0])}`);
  return out.length > 3 ? [...out.slice(0, 3), `and ${out.length - 3} more`] : out;
};
const keptBoards = async (mobile) => {
  const { page, m } = await open(mobile);
  const who = mobile ? 'phone' : 'desktop';
  const nb = mobile ? 6 : 13;
  await m(() => map.seedMixed());
  await m(([k]) => map.seedBoards(k), [nb]);
  if (!mobile) {
    const [first] = await m(() => map.seedSprints(20));
    await m(([id]) => map.pinTo(['b19s9l0', 'b19s9l1', 'b19s9l2', 'b19s9l3', 'b19s9l4', 'b19s9l5'], id), [first]); // so the two boxes differ in size
  }
  await m(() => map.timeOpen()); // a first open: all built and measured, and kept
  if (mobile) await m(() => map.fitAll()); // (fitted, all on screen)
  const first = await m(() => map.panelStats());
  ok(first.boards.measured >= nb, `${who}: the boards were measured (${JSON.stringify(first.boards)})`);
  const layout1 = await m(() => map.layoutKey());
  const boxes = new Map(JSON.parse(layout1).map(([id, x, y, w, h]) => [id, { x, y, w, h }]));
  const b0 = boxes.get('board0');
  // At 100 % on the first board: the others are well off screen.
  await m(([x, y]) => map.look(x, y, 1), [b0.x - 40, b0.y - 40]);
  await page.waitForTimeout(2300); // the sizes are written to the device once the page is idle
  const ms = await m(() => map.reopenHere());
  const second = await m(() => map.panelStats());
  console.log(`kept boards, ${who}: open again at 100 % took ${ms.toFixed(0)} ms; ${JSON.stringify(second)}`);
  same(second.boards.measured, first.boards.measured, `${who}: opening again measures no board for the layout (${JSON.stringify(first.boards)} then ${JSON.stringify(second.boards)})`);
  ok(second.boards.kept >= nb - 1, `${who}: the boards are laid out with their kept sizes (${second.boards.kept})`);
  ok(second.onPage >= 1 && second.onPage < nb / 2, `${who}: only the boards near the screen are built (${second.onPage} of ${nb})`);
  ok(second.boards.compared >= 1 && second.boards.wrong === 0, `${who}: the boards drawn were compared with their kept sizes and none was wrong (${JSON.stringify(second.boards)})`);
  same(layoutDiff(await m(() => map.layoutKey()), layout1), [], `${who}: the layout is the same as with every board built, box for box`);
  if (!mobile) {
    ok(second.sprints.kept >= 2 && second.sprintsOnPage === 0, `${who}: the Sprint boxes, off screen, are laid out with kept sizes and not built (${JSON.stringify(second.sprints)}, ${second.sprintsOnPage} on the page)`);
    same(second.sprints.measured, first.sprints.measured, `${who}: no Sprint box measured for the layout`);
    // The two Sprint boxes are drawn from the same file and the same choices, and differ in size: each keeps its own.
    const [s0, s1] = (await m(() => map.sprintBoxIds())).map((id) => boxes.get(id));
    ok(s0.h !== s1.h, `${who}: the two Sprint boxes differ in size (${s0.h}, ${s1.h})`);
    await m(([x, y]) => map.look(x, y, 1), [s0.x - 40, s0.y - 40]);
    await m(() => map.frames());
    const shown = await m(() => map.panelStats());
    ok(shown.sprintsOnPage === 2 && shown.sprints.compared >= 2 && shown.sprints.wrong === 0, `${who}: both Sprint boxes, drawn, have their own kept size (${JSON.stringify(shown.sprints)})`);
    same(layoutDiff(await m(() => map.layoutKey()), layout1), [], `${who}: and the layout did not move`);
    await m(([x, y]) => map.look(x, y, 1), [b0.x - 40, b0.y - 40]);
    // With one branch shown the Sprint boxes are not laid out: a Node pinned to a Sprint is a Node there, not a card of a box.
    await m(() => map.showBranch('b0'));
    await m(() => map.selectIds(['b0s0l0']));
    ok(!(await m(() => map.sprintShows('b0s0l0'))), `${who}: one branch shown, a pinned Node is no card of a Sprint box`);
    same((await m(() => map.panelStats())).sprintsOnPage, 0, `${who}: and no Sprint box is drawn`);
    await m(() => map.showBranch(null));
    ok(await m(() => map.sprintShows('b0s0l0')), `${who}: all branches shown again, the selected Node is a card of its Sprint box again (the box is built)`);
    await m(() => map.select([]));
  }
  // A card selected in a board that is not built (undo, a link, arrow keys select it without opening it as a map branch): the
  // board is built (what it draws must be known) and drawn wherever it is, with the card selected.
  const far = `board${nb - 1}`;
  ok(!(await page.locator(`[data-local-board="${far}"]`).count()), `${who}: the last board is not built yet`);
  await m(([id]) => map.selectIds([id]), [`${far}l1c3`]);
  await m(() => map.frames());
  same(await page.locator(`[data-local-board="${far}"]`).count(), 1, `${who}: selecting the card builds the board that holds it`);
  same((await m(() => map.panelStats())).selectedCards, [`${far}l1c3`], `${who}: the card is shown selected`);
  same(layoutDiff(await m(() => map.layoutKey()), layout1), [], `${who}: and the layout did not move`);
  // A board that comes into view is built then, and checked.
  await m(() => map.select([]));
  const mid = boxes.get(`board${Math.floor(nb / 2)}`);
  await m(([x, y]) => map.look(x, y, 1), [mid.x - 40, mid.y - 40]);
  await m(() => map.frames());
  same(await page.locator(`[data-local-board="board${Math.floor(nb / 2)}"]`).count(), 1, `${who}: a board scrolled into view is built`);
  const third = await m(() => map.panelStats());
  ok(third.boards.wrong === 0 && third.boards.compared > second.boards.compared, `${who}: and compared (${JSON.stringify(third.boards)})`);
  // A stale record: every kept size is 40 px too wide. The boards drawn find it, and the map is laid out with the measured sizes.
  await m(() => map.keptLie(40));
  await m(() => map.reopenHere());
  await page.waitForTimeout(700);
  const lied = await m(() => map.panelStats());
  ok(lied.boards.wrong >= 1, `${who}: the wrong board sizes were noticed (${JSON.stringify(lied.boards)})`);
  const now = new Map(JSON.parse(await m(() => map.layoutKey())).map(([id, x, y, w, h]) => [id, { x, y, w, h }]));
  const built = await page.evaluate(() => [...document.querySelectorAll('[data-local-board]')].map((el) => el.dataset.localBoard));
  for (const id of built) same(now.get(id)?.w, boxes.get(id)?.w, `${who}: board ${id}, drawn, has its measured width again`);
  await page.close();
};
await part('boards: sizes kept on the device (desktop)', () => keptBoards(false));
await part('boards: sizes kept on the device (phone)', () => keptBoards(true));

// V4b: the map breaks a title into lines by adding up the widths of its words; the lines must be the ones the exact way (the line
// so far measured at every word) gives, on the page's real fonts. Not timed. `drift` is how far the words' widths added up are from
// the line measured whole, the most seen (src/wrap.ts counts a line close to the edge as unknown and measures it whole).
await part('wrap: each word measured once breaks like measuring the line', async () => {
  const { page, m } = await open(false);
  const r = await m(() => map.wrapCompare());
  console.log(`wrap compare: ${r.checked} wraps, ${r.differing} differ, words added up differ from the line by at most ${r.drift.toFixed(2)} px`);
  ok(r.checked > 10000, `${r.checked} wraps compared`);
  same([r.differing, r.examples], [0, []], 'every wrap breaks where the exact way breaks it');
  ok(r.drift < 2, `the words added up are within ${r.drift.toFixed(2)} px of the line measured whole (src/wrap.ts takes 2 px and 2 % as close to the edge)`);
  await page.close();
});

// Big maps: how fast one with 2,000 Nodes and one with a 1,000-row branch open, redraw after one edit and pan (research: docs/research/language-and-gpui.md on main).
// Red lines are about 4-5x the numbers on a CI core (desktop; the phone runs the same page with the CPU 4x slower), so only a real slowdown trips them.
// Opened, a big map fits the view (a phone is fitted by hand, after its first open is timed): it is all on screen, so all of it is drawn (`redraw`, as before V3b). At 100 % only what is near the screen
// is drawn (docs/design/draw-visible.md): `near` is that redraw (V3b: desktop about 20 ms, phone about 70 for 2,000 Nodes; the target was
// faster than a 500-Node map before, 36 / 131 ms), and fewer than 300 groups are on the page whatever the size of the map.
const BIG = {
  desktop: { open: 700, redraw: 700, near: 100, move: 8, reads: 12000, farFrame: 100 },
  phone: { open: 3000, redraw: 3000, near: 400, move: 40, reads: 12000, farFrame: 250 },
};
// The mixed map (docs/design/speed-review.md, Q0) is like a real one: Chinese and English titles, a note on every tenth Node, 50 note boxes. `edit` is one whole change,
// as a person makes it (redraw and the compression of the save included), not only the redraw. The red lines are about 5x what a core here measured (desktop open 330, redraw 216, near 41, edit 53 ms; phone 1,600 / 1,040 / 200 / 245).
const MIXED = {
  desktop: { open: 1600, redraw: 1100, near: 250, edit: 300, move: 8, reads: 6000, farFrame: 100 },
  phone: { open: 8000, redraw: 5000, near: 1000, edit: 1200, move: 40, reads: 6000, farFrame: 250 },
};
const bigChecks = async (mobile, shape, what, titles = 'short') => {
  const { page, m } = await open(mobile);
  const cdp = await page.context().newCDPSession(page);
  const n = shape === 'mixed' ? await m(() => map.seedMixed()) : await m(([s, t]) => map.seedBig(s, t), [shape, titles]);
  const lim = (shape === 'mixed' ? MIXED : BIG)[mobile ? 'phone' : 'desktop'];
  const who = `${mobile ? 'phone (CPU 4x slower)' : 'desktop'}, ${what} (${n} Nodes)`;
  if (mobile) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await m(() => map.startCounting());
  let openMs;
  let openReads;
  try { openMs = await m(() => map.timeOpen()); } finally { openReads = await m(() => map.stopCounting()); }
  // A phone's first open shows the map's middle (timed above); the far numbers below are of the whole map.
  if (mobile) await m(() => map.fitAll());
  // Opened, the map is fitted whole and too small to read: its plain Nodes are painted on one canvas (V4c), not one element each.
  const opened = await m(() => map.drawnCount());
  // A held pan of the whole map: the usual (middle) frame, from one to the next, the browser's drawing included.
  const farFrames = (await m(() => map.panFrames(21))).sort((a, b) => a - b);
  const farFrame = farFrames[Math.floor(farFrames.length / 2)];
  // One edit, its redraws timed (the longest).
  const edit = async (k) => {
    await m(() => map.startTiming());
    await m(() => map.startCounting());
    try {
      await m(([x]) => map.addLeaf('root', `edited${x}`), [k]);
      await m(() => map.frames());
    } finally { reads = await m(() => map.stopCounting()); }
    return Math.max(0, ...(await m(() => map.stopTiming())).render);
  };
  let reads = 0; // the text widths the page read for the last edit's redraws
  const redraw = await edit(0);
  // At 100 % around the central Node: the middle of three edits.
  await m(() => map.lookAt('Central', 1));
  const nears = [await edit(1), await edit(2), await edit(3)].sort((a, b) => a - b);
  const near = nears[1];
  const widthReads = reads;
  const count = await m(() => map.drawnCount());
  // One whole change at 100 %: the middle of three (mixed map only; the others time the redraw).
  let editMs = 0;
  if (shape === 'mixed') {
    const edits = [];
    for (const k of [4, 5, 6]) { edits.push(await m(([x]) => map.timeEdit('root', `whole${x}`), [k])); await m(() => map.frames()); }
    editMs = edits.sort((a, b) => a - b)[1];
  }
  await m(() => map.startTiming());
  await m(() => map.look(0, 0, 1));
  for (let i = 0; i < 20; i++) await m(([k]) => map.look(k * 30, k * 20, 1), [i]);
  const pan = await m(() => map.stopTiming());
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const move = avg(pan.move);
  console.log(`big map speed, ${who}: open ${Math.round(openMs)} ms (${opened.drawn} of ${opened.boxes} boxes have an element), ${openReads} text widths read to open, pan frame zoomed out ${farFrame.toFixed(1)} ms, redraw after one edit ${redraw.toFixed(0)} ms (whole map on screen), ${near.toFixed(0)} ms at 100 % (${count.drawn} of ${count.boxes} drawn, ${widthReads} text widths read), pan step ${move.toFixed(2)} ms`);
  ok(openMs < lim.open, `${who}: opening takes ${Math.round(openMs)} ms (limit ${lim.open})`);
  // Not timed (V4c): fitted whole, the Nodes too small to read have no element (before, every one of them had a group).
  ok(opened.drawn < 300, `${who}: opened and fitted whole, ${opened.drawn} of ${opened.boxes} boxes have an element (fewer than 300: the rest are painted, V4c)`);
  ok(farFrame < lim.farFrame, `${who}: a frame of a pan of the whole map takes ${farFrame.toFixed(1)} ms (limit ${lim.farFrame})`);
  // Not timed (V4b): opening measures each word once; before, the 2,000 Chinese titles read 58,606 widths and the mixed map 21,719.
  ok(openReads < lim.reads, `${who}: opening reads ${openReads} text widths (limit ${lim.reads}: each word of a title or note is measured once, V4b)`);
  ok(redraw > 0 && redraw < lim.redraw, `${who}: a redraw after one edit, the whole map on screen, takes ${redraw.toFixed(0)} ms (limit ${lim.redraw})`);
  ok(near > 0 && near < lim.near, `${who}: a redraw after one edit at 100 % takes ${near.toFixed(0)} ms (limit ${lim.near})`);
  // Not timed, so no machine is too slow for it: only what is near the screen has an element.
  ok(count.drawn < 300, `${who}: at 100 % ${count.drawn} of ${count.boxes} boxes have an element (fewer than 300)`);
  ok(widthReads < 20, `${who}: a redraw after one edit reads ${widthReads} text widths (limit 20: only the Node that changed is measured again, V4a)`);
  ok(pan.move.length > 0 && move < lim.move, `${who}: a pan step takes ${move.toFixed(2)} ms (limit ${lim.move})`);
  if (shape === 'mixed') {
    console.log(`  whole change at 100 %: ${editMs.toFixed(0)} ms`);
    ok(editMs > 0 && editMs < lim.edit, `${who}: one whole change takes ${editMs.toFixed(0)} ms (limit ${lim.edit})`);
    // The speed report command: sizes, and the steps just timed (docs/design/speed-review.md, Q0).
    await m(() => map.saveNow()); // the save of the last change has run (and been timed)
    const report = await m(() => map.speedReport());
    const [, nodes, boxes] = (report.match(/^(\d+) Nodes, (\d+) note boxes/m) ?? []).map(Number);
    ok(nodes >= n && nodes <= n + 20, `${who}: the speed report counts ${nodes} Nodes (the map had ${n}, a few leaves were added since)`);
    ok(boxes >= 50, `${who}: the speed report counts ${boxes} note boxes (at least the 50 seeded)`);
    ok(/undo \d+ steps \(about \d+ KB\)/.test(report), `${who}: the speed report says how many undo steps there are and about how much room they take (${(report.match(/undo [^\n]*/) ?? ['?'])[0]})`);
    for (const kind of ['open read', 'open parse', 'open total', 'draw', 'edit', 'snapshot', 'save text', 'compress', 'write']) ok(new RegExp(`^${kind} \\| \\d+ \\|`, 'm').test(report), `${who}: the speed report has timings for "${kind}"`);
    console.log(report.split('\n').slice(0, 20).join('\n'));
  }
  await page.close();
};
await part('big map: speed (2,000 Nodes, desktop)', () => bigChecks(false, 'wide', '2,000 Nodes'));
await part('big map: speed (2,000 Nodes, phone)', () => bigChecks(true, 'wide', '2,000 Nodes'));
await part('big map: speed (mixed map, desktop)', () => bigChecks(false, 'mixed', 'mixed map'));
await part('big map: speed (mixed map, phone)', () => bigChecks(true, 'mixed', 'mixed map'));
// The search box on the mixed map (docs/design/speed-review.md, Q7): opening it (first, and again with the map unchanged), then each letter of a word typed.
// The second opening reuses what the first made; an edit in between makes it again (src/search/cache.test.ts checks that). The times are only printed.
const searchSpeed = async (mobile) => {
  const { page, m } = await open(mobile);
  const cdp = await page.context().newCDPSession(page);
  const n = await m(() => map.seedMixed());
  const who = `${mobile ? 'phone (CPU 4x slower)' : 'desktop'}, mixed map (${n} Nodes)`;
  await m(() => map.lookAt('Central', 1));
  await m(() => map.focus());
  if (mobile) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await m(() => { window.__q7 = { t0: 0, t1: 0 }; document.addEventListener('keydown', () => { window.__q7.t0 = performance.now(); }, true); });
  const open1 = async () => {
    await m(() => { document.querySelector('.forma-picker-input')?.remove(); window.__q7.t1 = 0; });
    await page.keyboard.press('Control+f');
    await page.waitForSelector('.forma-picker-input');
    return m(() => window.__q7.t1 - window.__q7.t0);
  };
  // The box has focus at the end of opening: that is when the time is taken.
  await m(() => { document.addEventListener('focusin', (e) => { if (e.target.classList?.contains('forma-picker-input')) window.__q7.t1 = performance.now(); }, true); });
  const first = await open1();
  const typing = async () => m(() => {
    const input = document.querySelector('.forma-picker-input');
    const list = document.querySelector('.forma-picker-list');
    const times = [];
    for (const word of ['plan review', '计划会议']) {
      for (let i = 1; i <= word.length; i++) {
        const s = performance.now();
        input.value = word.slice(0, i);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        void list.offsetHeight; // what the next frame would lay out
        times.push(performance.now() - s);
      }
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return times;
  });
  const keys = await typing();
  await page.keyboard.press('Escape');
  const again = await open1();
  const keys2 = await typing();
  await page.keyboard.press('Escape');
  await m(() => map.addLeaf('root', 'edited'));
  const afterEdit = await open1();
  await page.keyboard.press('Escape');
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  console.log(`search box speed, ${who}: first open ${first.toFixed(0)} ms, open again ${again.toFixed(0)} ms, open after an edit ${afterEdit.toFixed(0)} ms, a letter typed avg ${avg(keys).toFixed(1)} ms / max ${Math.max(...keys).toFixed(1)} ms (${keys.length} letters), second round avg ${avg(keys2).toFixed(1)} ms`);
  ok(first > 0 && again >= 0, `${who}: the box opened and focused (${first.toFixed(1)} ms)`); // times are printed, not judged: reuse is checked by cache.test.ts
};
await part('big map: speed (search box, desktop)', () => searchSpeed(false));
await part('big map: speed (search box, phone)', () => searchSpeed(true));
// Open boards and Sprint boxes (docs/design/speed-review.md, Q4): 5 boards of a hundred cards and the 2 Sprint boxes on the mixed map. A redraw that changes
// nothing inside them (an edit elsewhere, a click on a Node outside them) used to build and measure them all again.
const BOARDS = {
  desktop: { redraw: 150, pick: 120 },
  phone: { redraw: 600, pick: 450 },
};
const boardsChecks = async (mobile) => {
  const { page, m } = await open(mobile);
  const cdp = await page.context().newCDPSession(page);
  const n = await m(() => map.seedMixed());
  const nb = +(process.env.NB ?? 5), withSprints = !mobile && !process.env.NOSPRINT;
  const cards = await m(([k]) => map.seedBoards(k), [nb]);
  if (withSprints) await m(() => map.seedSprints(60));
  const who = `${mobile ? 'phone (CPU 4x slower)' : 'desktop'}, mixed map with 5 boards (${cards} cards)${mobile ? '' : ' and 2 Sprint boxes'}`;
  if (mobile) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await m(() => map.timeOpen());
  await m(() => map.lookAt('Central', 1));
  if (process.env.DBG) console.log(await page.evaluate(() => `boards ${document.querySelectorAll('[data-local-board]').length}, sprint boxes ${document.querySelectorAll('.fsb').length}, fsb cards ${document.querySelectorAll('.fsb [data-scard]').length}`));
  const times = [];
  for (let i = 0; i < 6; i++) {
    await m(() => map.startTiming());
    await m(([x]) => map.addLeaf('root', `edited${x}`), [i]);
    await m(() => map.frames());
    times.push(Math.max(0, ...(await m(() => map.stopTiming())).render));
  }
  const redraw = times.slice(1).sort((a, b) => a - b)[2];
  // A click on a Node outside the boards: nothing in them changes.
  const picks = [];
  for (let i = 0; i < 6; i++) {
    await m(() => map.startTiming());
    await m(([x]) => map.selectIds([x]), [`b${i}s0l0`]);
    picks.push(Math.max(0, ...(await m(() => map.stopTiming())).render));
  }
  const pick = picks.slice(1).sort((a, b) => a - b)[2];
  const lim = BOARDS[mobile ? 'phone' : 'desktop'];
  console.log(`boards speed, ${who} (${n} Nodes): redraw after one edit ${redraw.toFixed(0)} ms (${times.map((t) => t.toFixed(0)).join(', ')}), after a click on a Node ${pick.toFixed(0)} ms (${picks.map((t) => t.toFixed(0)).join(', ')})`);
  ok(redraw > 0 && redraw < lim.redraw, `${who}: a redraw after one edit takes ${redraw.toFixed(0)} ms (limit ${lim.redraw})`);
  ok(pick > 0 && pick < lim.pick, `${who}: a redraw after a click on a Node takes ${pick.toFixed(0)} ms (limit ${lim.pick})`);
  await page.close();
};
// What a layout builds for a board or a Sprint box is used again while nothing it is drawn from has changed (Q4): the same page element
// stays through a redraw that does not touch it, and is built again (not reused) the moment its cards, its Display choices or the file change.
const reuseChecks = async (mobile) => {
  const { page, m } = await open(mobile);
  const who = mobile ? 'phone' : 'desktop';
  await m(() => map.seedMixed());
  await m(() => map.seedBoards(2));
  if (!mobile) await m(() => map.seedSprints(20, -1100));
  await m(() => map.timeOpen());
  // Zoomed in so far that the cards can be read (the whole map fitted is far out, where boards are grey outlines, G3), with
  // the boards (and on desktop the Sprint boxes, placed beside them) on screen or near it.
  await m(([x]) => map.centreAt(x, -1800, 0.5), [mobile ? -2150 : -1100]);
  await m(() => map.frames());
  const grey = await m(([ids]) => ids.map((id) => map.grey(id).painted), [['board0', 'board1']]);
  same(grey, [false, false], `${who}: zoomed in, the boards are not grey`);
  // Marks the elements as drawn now; a mark that is still there after a redraw says the element was used again.
  const mark = () => page.evaluate(() => document.querySelectorAll('[data-local-board], .fsb').forEach((el) => { el.__kept = true; }));
  const kept = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-local-board], .fsb')].map((el) => [el.dataset.localBoard ?? 'sprint' + el.dataset.sprint, !!el.__kept])));
  const sprints = mobile ? [] : await m(() => map.sprintIds());
  const sprintKey = (i) => 'sprint' + sprints[i];
  await mark();
  const before = await kept();
  ok(Object.keys(before).length === (mobile ? 2 : 4), `${who}: the boards${mobile ? '' : ' and the two Sprint boxes'} are on the page (${Object.keys(before).length})`);
  // A click on a Node outside them redraws: nothing inside the boards or the Sprint boxes changed, so all are used again.
  await m(() => map.selectIds(['b0s0l0']));
  let now = await kept();
  ok(Object.values(now).every(Boolean), `${who}: a click on a Node outside them draws the boards${mobile ? '' : ' and Sprint boxes'} again from what they had (${JSON.stringify(now)})`);
  // A card selected inside a board shows it, and only that card; an unselect shows that too.
  await m(() => map.selectIds(['board0l0c1']));
  now = await kept();
  ok(Object.values(now).every(Boolean), `${who}: selecting a card inside a board reuses the boards`);
  const selected = () => page.evaluate(() => [...document.querySelectorAll('[data-local-board] [data-selected="true"]')].map((el) => el.dataset.task ?? el.dataset.sub));
  same(await selected(), ['board0l0c1'], `${who}: the card that is selected shows it`);
  await m(() => map.selectIds(['board1l1c2']));
  same(await selected(), ['board1l1c2'], `${who}: another card takes the selection`);
  await m(() => map.select([]));
  same(await selected(), [], `${who}: nothing is selected any more`);
  // A card added to board 0: that board is built again, and the other is not. (A Sprint box is drawn from the whole file, so it is built again too.)
  await m(() => map.graft('board0lane0', { id: 'fresh', title: 'Fresh card' }));
  now = await kept();
  ok(now.board0 === false && now.board1 === true, `${who}: a card added to board 0 builds it again and leaves board 1 (${JSON.stringify({ board0: now.board0, board1: now.board1 })})`);
  same(await page.locator('[data-local-board="board0"] [data-task="fresh"]').count(), 1, `${who}: the new card is in board 0`);
  same(await page.locator('[data-local-board="board1"] [data-task="fresh"]').count(), 0, `${who}: and not in board 1`);
  if (!mobile) {
    // Marks again: a change to a Node on the map that no card is made from leaves the boards and the Sprint boxes (a box is built again
    // only when what it reads changes, I5); a task added under a card of one Sprint builds that box only.
    await mark();
    await m(() => map.addLeaf('root', 'elsewhere'));
    now = await kept();
    ok(now.board0 && now.board1, `${who}: an edit elsewhere on the map leaves both boards`);
    ok(sprints.every((_, i) => now[sprintKey(i)] === true), `${who}: and leaves the Sprint boxes, which read only their own cards (${JSON.stringify(now)})`);
    await mark();
    await m(() => map.graft('b0s0l0', { id: 'subtask-new', title: 'A new task' }));
    now = await kept();
    ok(now[sprintKey(0)] === false && now[sprintKey(1)] === true, `${who}: a task added under a card builds the box of its Sprint and not the other (${JSON.stringify(now)})`);
    ok((await page.locator(`.fsb[data-sprint="${sprints[0]}"] [data-sub="subtask-new"]`).count()) === 1, `${who}: the new task is in the box that was built again`);
    await mark();
    await m(() => map.selectIds(['b0s0l1']));
    now = await kept();
    ok(Object.values(now).every(Boolean), `${who}: a click on a Node reuses the Sprint boxes again`);
  }
  await page.close();
};
// Typing in a Node title or a note box puts the typed text in the file for the layout only. A Sprint box that does not show that Node
// (not a card, nor under one, nor the branch of one) is not built again at each letter (N2, docs/design/speed-review.md section 11);
// one that does show it follows the letters.
await part('Sprint boxes are not built again while a Node or note is typed in (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  await m(() => { map.setMaster(true); map.makeSprint(['A1']); map.command('show-sprint'); });
  await settle();
  const box = await m(() => map.sprintBoxIds()[0]);
  const mark = () => m(([b]) => { document.querySelector(`g[data-id="${b}"] .fsb`).__kept = true; }, [box]);
  const kept = () => m(([b]) => !!document.querySelector(`g[data-id="${b}"] .fsb`)?.__kept, [box]);
  const card = () => m(() => document.querySelector('.fsb [data-scard]')?.textContent ?? null);
  // The Sprint box stays drawn wherever it is while it is selected; the map is laid out at every letter typed in a Node title.
  const typeIn = async (title, text) => {
    await m(([t]) => { map.select([t]); map.focus(); }, [title]); await settle();
    await mark(); // before the typing starts: starting it does not build the box again either
    await page.keyboard.press('F2'); await settle();
    await page.keyboard.press('End');
    await page.keyboard.type(text, { delay: 20 }); await page.waitForTimeout(60);
    const k = await kept();
    await page.keyboard.press('Enter'); await settle();
    return k;
  };
  await m(([b]) => map.selectIds([b]), [box]); await settle(); // built once
  ok(await m(([b]) => !!document.querySelector(`g[data-id="${b}"] .fsb`), [box]), 'the Sprint box is drawn');
  // B is not in the Sprint: the box is used again through every letter.
  ok(await typeIn('B', 'xy'), 'letters typed in a Node the Sprint box does not show leave the box as it was built');
  same((await m(() => map.tree())).includes('Bxy'), true, 'the title is saved');
  // A new line in a note box grows it (the map is laid out again): the Sprint box is used again too.
  const [note] = await m(() => map.addNotes([{ text: 'Plan\nsecond line', x: 100, y: 300, width: 360 }]));
  await m(([i]) => { map.selectIds([i]); map.focus(); }, [note]); await page.keyboard.press('F2'); await settle();
  await page.keyboard.press('Control+End');
  await m(([b]) => map.selectIds([b]), [box]).catch(() => {}); // (no: the note's editor holds the selection; the box is drawn while near)
  await mark();
  await page.keyboard.press('Enter'); await page.keyboard.type('third', { delay: 20 }); await page.waitForTimeout(60);
  const keptNote = await kept();
  await page.keyboard.press('Escape'); await settle();
  ok(keptNote, 'a new line typed in a note box leaves the Sprint box as it was built');
  ok((await m(() => map.tree())).includes('second line/third'), 'the note is saved');
  // A1 is a card: the box is built again and shows the letters, also when the file was opened with the box's size kept on
  // the device (laid out with that size, not built yet).
  await m(() => map.reopenHere()); await settle();
  await m(() => { map.select(['A1']); map.focus(); }); await page.keyboard.press('F2'); await settle();
  await page.keyboard.press('End');
  await page.keyboard.type('q', { delay: 20 }); await page.waitForTimeout(60);
  const shown = await card();
  ok(shown?.includes('A1q'), `a card's title typed in shows in the Sprint box at once (${shown})`);
  await page.keyboard.press('Enter'); await settle();
  // With its Add cards column open the box lists Nodes that are not cards yet (B): their titles follow the letters too.
  const sb = await m(([b]) => { map.selectIds([b]); const r = document.querySelector(`g[data-id="${b}"]`).getBBox(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, [box]);
  const left = Math.min(-300, sb.x) - 20, zoom = Math.min(1, 1150 / (Math.max(sb.x + sb.w, 300) + 600 - left));
  await m(([x, z]) => { map.look(x, -400, z); }, [left, zoom]); await settle();
  await page.locator(`g[data-id="${box}"] .fsb-add`).click(); await settle();
  const listed = () => m(([b]) => document.querySelector(`g[data-id="${b}"] .fsb`)?.textContent ?? '', [box]);
  ok((await listed()).includes('Bxy'), 'the Add cards column lists B');
  await m(() => { map.select(['Bxy']); map.focus(); }); await page.keyboard.press('F2'); await settle();
  await page.keyboard.press('End');
  await page.keyboard.type('k', { delay: 20 }); await page.waitForTimeout(60);
  const list = await listed();
  ok(list.includes('Bxyk'), `with Add cards open, a Node typed in shows its letters there at once (${list.slice(0, 80)})`);
  await page.keyboard.press('Enter'); await settle();
  await page.close();
});
await part('boards and Sprint boxes are used again (desktop)', () => reuseChecks(false));
await part('boards and Sprint boxes are used again (phone)', () => reuseChecks(true));
await part('big map: speed (mixed map with boards, desktop)', () => boardsChecks(false));
await part('big map: speed (mixed map with boards, phone)', () => boardsChecks(true));
await part('big map: speed (2,000 Chinese titles, desktop)', () => bigChecks(false, 'wide', '2,000 Nodes with Chinese titles', 'chinese'));
await part('big map: speed (2,000 Chinese titles, phone)', () => bigChecks(true, 'wide', '2,000 Nodes with Chinese titles', 'chinese'));
// Every title has formatting (a bold word, a highlight, a link), and in the second map a video or PDF in every tenth Node too: the worst case for refactor step 4.
await part('big map: speed (2,000 formatted titles, desktop)', () => bigChecks(false, 'wide', '2,000 Nodes with formatted titles', 'rich'));
await part('big map: speed (2,000 formatted titles, phone)', () => bigChecks(true, 'wide', '2,000 Nodes with formatted titles', 'rich'));
await part('big map: speed (200 videos and PDFs, desktop)', () => bigChecks(false, 'wide', '2,000 formatted titles, 200 with a video or PDF', 'media'));
await part('big map: speed (200 videos and PDFs, phone)', () => bigChecks(true, 'wide', '2,000 formatted titles, 200 with a video or PDF', 'media'));
await part('big map: speed (1,000-row branch, desktop)', () => bigChecks(false, 'tall', '1,000-row branch'));
await part('big map: speed (1,000-row branch, phone)', () => bigChecks(true, 'tall', '1,000-row branch'));

// ================================================================ Sprint pin (S1)
await part('sprint pin (desktop)', async () => {
  const { page, m, at } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const rightClick = async (p) => {
    await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
  };
  const menuOn = async (title) => { await rightClick(await at(title)); return m(() => map.menu()); };
  const sprintItems = (menu) => titles(menu).filter((t) => typeof t === 'string' && /Sprint/.test(t));
  // Not the master map: no Sprint entries, no pins.
  same(sprintItems(await menuOn('A1')), [], 'sprint: not the master map, the menu has no Sprint entries');
  await m(() => map.closeMenu()); await settle();
  await m(() => map.setMaster(true));
  same(sprintItems(await menuOn('A1')), ['New Sprint…'], 'sprint: on the master map with no Sprint yet, New Sprint…');
  same(sprintItems(await menuOn('Central')), [], 'sprint: not for the central Node');
  await m(() => map.closeMenu()); await settle();
  await menuOn('A1');
  await m(() => map.pick(['New Sprint…'])); await settle();
  ok(await m(() => map.sprintDialogOpen()), 'sprint: the New Sprint window opens');
  const d = await m(() => map.sprintDefaults());
  ok(/^\d{4}-\d{2}-\d{2}$/.test(d.Start) && /^\d{4}-\d{2}-\d{2}$/.test(d.End) && d.Start < d.End, `sprint: it starts with a week (${d.Start} to ${d.End})`);
  const bad = await m(([a, b]) => map.fillSprint({ Start: a, End: b }), [d.End, d.Start]);
  ok(bad.open && bad.message !== '', 'sprint: an end before the start is explained and the window stays');
  same(await m(() => map.sprints() ?? null), null, 'sprint: nothing was made');
  const good = await m(([a, b]) => map.fillSprint({ Name: 'First', Goal: 'Ship it', Start: a, End: b }), [d.Start, d.End]);
  ok(!good.open, 'sprint: Create closes the window');
  const made = await m(() => map.sprints());
  same(made.length === 1 && [made[0].name, made[0].goal], ['First', 'Ship it'], 'sprint: the Sprint is in the file');
  same(await m(() => map.pins()), ['A1'], 'sprint: the Node that was right-clicked wears a pin');
  // Menu now: Remove from Sprint; add another Node with Add to Sprint.
  same(sprintItems(await menuOn('A1')), ['Remove from Sprint'], 'sprint: a pinned Node offers Remove from Sprint');
  await m(() => map.closeMenu()); await settle();
  same(sprintItems(await menuOn('A2')), ['Add to Sprint'], 'sprint: another Node offers Add to Sprint');
  await m(() => map.pick(['Add to Sprint'])); await settle();
  same(await m(() => map.pins()), ['A1', 'A2'], 'sprint: Add to Sprint pins it');
  await menuOn('A1');
  await m(() => map.pick(['Remove from Sprint'])); await settle();
  same(await m(() => map.pins()), ['A2'], 'sprint: Remove from Sprint takes the pin off');
  await m(() => map.undo());
  same(await m(() => map.pins()), ['A1', 'A2'], 'sprint: one undo puts it back');
  // The saved file has the Sprint and both pins.
  const saved = JSON.parse(await m(() => map.saved()))[0];
  const topics = (t) => [t, ...(t.children?.attached ?? []).flatMap(topics), ...(t.children?.detached ?? []).flatMap(topics)];
  const all = topics(saved.rootTopic);
  same([saved.formaSprints.length, all.filter((t) => t.formaTask?.sprint).length, all.filter((t) => t.formaSprintBox).length], [1, 2, 1],
    'sprint: the saved file has the Sprint, the pins and the Sprint\'s box');
  await page.close();
});

// ================================================================ a note with two headings becomes two maps
await part('note to map: two headings (desktop)', async () => {
  const { page, m } = await open(false);
  const settle = () => page.waitForTimeout(450);
  const TEXT = '# Final Deliverable\n1. Toolkit Prototype\n2. Module Draft\n3. Manual\n4. Documented shared decision log\n\n# Milestones\n1. an initial prototype\n   a. Mood board\n   b. Material board\n2. a revised working prototype\n   a. Revised working prototype\n   b. Module draft\n3. a final handover\n   a. Toolkit Prototype';
  await m(([t]) => map.addNotes([{ text: t, x: 600, y: -200 }]), [TEXT]);
  await m(() => map.look(400, -300, 1));
  const note = await m(() => map.point('note:# Final Deliverable', 'grip'));
  await page.mouse.move(note.x, note.y + 20, { steps: 2 });
  const grip = await m(() => map.point('note:# Final Deliverable', 'grip'));
  await page.mouse.click(grip.x, grip.y); await settle();
  await m(([x, y]) => map.contextMenu(x, y), [grip.x, grip.y]); await settle();
  await m(() => map.pick(['Turn into', 'Turn into mind map'])); await settle();
  same(await m(() => map.tree()).then((t) => t.includes('[Final Deliverable(Toolkit Prototype') && t.includes('[Milestones(an initial prototype')), true, 'two headings: the note became two maps, each with its branches');
  const top = await m(() => map.point('Final Deliverable')), low = await m(() => map.point('Milestones'));
  ok(top.y < low.y, `two headings: the first heading's map stays above the second's, as in the note (${top.y} / ${low.y})`);
  same(await m(() => map.overlaps()), [], 'two headings: the two maps keep clear of each other and of the notes');
  await page.close();
});

await localBoardChecks({ part, open, same, ok });
await localCardChecks({ part, open, same, ok, makePng });
await sprintBoxChecks({ part, open, same, ok });
await daywheelBoxChecks({ part, open, same, ok });
await tasksTabChecks({ part, open, same, ok });
await drawTryChecks({ part, open, same, ok });
await phoneBoardChecks({ part, open, same, ok, makePng });
await ganttChecks({ part, open, same, ok });
await hostChecks({ part, open, same, ok });
await tableChecks({ part, open, ok, same });
await viewportChecks({ part, open, ok, same, makePng });
await tabNameChecks({ part, open, ok, same });
await pageSpaceChecks({ part, open, ok, same });
await pageListChecks({ part, open, ok, same });
await focusChecks({ part, open, ok, same });
await boundaryChecks({ part, open, ok, same });
await summaryChecks({ part, open, ok, same });
await freeFrameChecks({ part, open, ok, same });
await connectorChecks({ part, open, ok, same });
await hideChecks({ part, open, ok, same });
await doorChecks({ part, open, ok, same });
await noteFileChecks({ part, open, ok, same });
await pathBarChecks({ part, open, ok, same });
await outlineChecks({ part, open, ok, same });
await minimapChecks({ part, open, ok, same });
await linkChecks({ part, open, ok, same });
await searchChecks({ part, open, ok, same });
await tagChecks({ part, open, ok, same });
await hoverKeyChecks({ part, open, ok, same });
await lineLinkChecks({ part, open, ok, same });
await backlinkChecks({ part, open, ok, same });
await pictureChecks({ part, open, ok, same, makePng });
await pictureRowChecks({ part, open, ok, same, makePng });
await viewOnlyChecks({ part, open, same, ok, makePng });
await pitchChecks({ part, open, ok, same });
await shareChecks({ part, open, same });
await sharingChecks({ part, open, same, ok, makePng, out });
await calendarSettingChecks({ part, open, same, ok });
await friendChecks({ part, browser, same, ok, makePng, phoneOptions, limitPage, out });
await bookChecks({ part, browser, same, ok, phoneOptions, out });
await bookQuoteChecks({ part, open, same, ok });
await wordChecks({ part, open, browser, same, ok, phoneOptions, out });
await pdfPageChecks({ part, browser, same, ok, phoneOptions, out });
await pdfScreenChecks({ part, open, same, ok, out });
await sheetScreenChecks({ part, open, same, ok });
await freePictureChecks({ part, open, ok, same, makePng });
await notePageChecks({ part, open, ok, same, makePng });
await diagramChecks({ part, open, ok, same });
await flowchartChecks({ part, open, ok, same });
await touchSizeChecks({ part, open, ok, same });
await topBarChecks({ part, open, ok, same });
await notePreviewChecks({ part, open, ok, same });
await titleEditorChecks({ part, open, ok, same });
await timeWordChecks({ part, open, ok, same });
await titleLinkChecks({ part, open, ok, same });
await cardTitleChecks({ part, open, ok, same });
await titleFileChecks({ part, open, ok, same, makePng });
await numberChecks({ part, open, ok, same });
await linkTitleChecks({ part, open, ok, same });
await drawVisibleChecks({ part, open, ok, same });
await farLookChecks({ part, open, ok, same });
await greyBoardChecks({ part, open, ok, same });
await browser.close();
// SMOKE_EXPECT_TOTAL: the part count the planning job saw; a different count here means the planned slices and this run disagree (a part added or removed between them)
if (process.env.SMOKE_EXPECT_TOTAL && +process.env.SMOKE_EXPECT_TOTAL !== seen) fails.push(`this run counted ${seen} parts, the plan counted ${process.env.SMOKE_EXPECT_TOTAL}: the slices would not cover every part`);
if (countOnly) { console.log(`SMOKE_COUNT total=${seen} timed=${timedSeen} ran=${ran} work=${work.toFixed(1)} unlisted=${unlisted}`); if (fails.length) console.error(fails.join('\n')); process.exit(fails.length ? 1 : 0); }
if (process.env.SMOKE_RAN_FILE) mkdirSync(dirname(process.env.SMOKE_RAN_FILE), { recursive: true }), writeFileSync(process.env.SMOKE_RAN_FILE, JSON.stringify({ ran, total: seen })); // CI: the gate adds the slices up (a part no slice ran fails it)
// CI budget (maintenance/budgets.json ci.smoke.partSecondsMax): a part that takes more than twice the limit is named in the log and in the job summary, a warning
// for now (nothing fails); `partSecondsMax` is what a new part should stay under (ci-speed-2.md D1, and the rule in CLAUDE.md on where a check goes).
if (partsTook.length && !countOnly) {
  const limit = JSON.parse(readFileSync(join(here, '..', '..', 'maintenance', 'budgets.json'), 'utf8')).ci?.smoke?.partSecondsMax;
  const slow = limit ? partsTook.filter(([, t]) => t > 2 * limit).sort((a, b) => b[1] - a[1]) : [];
  for (const [name, t] of slow) console.log(`::warning title=Slow smoke part::${name} took ${t.toFixed(1)} s (limit ${limit} s, warned over ${2 * limit} s)`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const top = [...partsTook].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const total = partsTook.reduce((n, [, t]) => n + t, 0);
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### Smoke slice ${shard ? `${shard[1]}/${shard[2]}` : 'all'}: ${partsTook.length} parts, ${total.toFixed(0)} s\n\n| slowest parts | s |\n|---|---|\n${top.map(([n, t]) => `| ${n.replace(/\|/g, '/')} | ${t.toFixed(1)} |`).join('\n')}\n${slow.length ? `\n${slow.length} part(s) over ${2 * limit} s (limit ${limit} s).\n` : ''}`, { flag: 'a' });
  }
}
console.log(`SMOKE_PARTS ran=${ran} total=${seen}`); // run-all.mjs adds the shards up, so a part that no shard ran is noticed
if (isWebkit) {
  // WebKit: the parts that need Chrome's touch events skip themselves, so make sure enough of the phone parts really ran
  const passed = ran - skipped - knownFailed;
  console.log(`WebKit: ${passed} phone parts passed, ${knownFailed} fail as known (WEBKIT_KNOWN), ${skipped} skipped (they need Chromium's touch events)`);
  const need = Math.ceil(6 / (shard ? +shard[2] : 1)); // (6 phone parts over all the slices)
  if (!process.env.PART && passed < need) fails.push(`WebKit passed only ${passed} phone parts: too few to mean anything`);
}
if (fails.length) {
  console.error(`Map smoke test: ${fails.length} of ${checks} checks failed:\n- ${fails.join('\n- ')}`);
  process.exit(1);
}
console.log(`Map smoke test: all ${checks} checks passed`);
