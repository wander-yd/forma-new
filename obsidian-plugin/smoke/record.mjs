// A recorder for refactors that move view code and promise no change (not part of `npm run smoke`, not run in CI).
// It replays one fixed set of real mouse actions on the map page and writes down, after every step: where the map is,
// what is selected, the tree, and a hash of the drawing. Run it on `main` and on your branch, then diff the two files:
//
//   git checkout main   && RECORD_OUT=/tmp/main.json   node smoke/record.mjs
//   git checkout branch && RECORD_OUT=/tmp/branch.json node smoke/record.mjs
//   diff /tmp/main.json /tmp/branch.json    (no output: the same behaviour, step by step)
//
// Add steps to STEPS for the area you are moving. PLAYWRIGHT_CHROMIUM=<path> uses a Chromium already on the machine.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'build', 'record');
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(out, 'map.js'), alias: { obsidian: join(here, 'fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(here, 'map.html'), join(out, 'map.html'));

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.clock.install(); // the page's timers run by hand, so two runs see the same moments
const wait = async (ms) => { await page.clock.runFor(ms); await new Promise((r) => setTimeout(r, 40)); };
await page.goto(pathToFileURL(join(out, 'map.html')).href);
await page.waitForFunction(() => 'map' in window);
await page.evaluate(() => map.ready());

const rect = (t) => page.evaluate((x) => map.rect(x), t);
const mid = async (t) => { const r = await rect(t); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
const log = [];
const snap = async (step) => {
  const s = await page.evaluate(() => ({
    viewport: map.viewport(), selected: [...map.selected()], tree: map.tree(),
    drawing: document.querySelector('svg')?.outerHTML.replace(/data-id="[^"]{12,}"/g, 'data-id="new"').replace(/(?:id|clip-path|fill|stroke)="url\(#[^"]*\)"/g, '') ?? '',
  }));
  log.push({ step, viewport: s.viewport, selected: s.selected, tree: s.tree, drawing: createHash('sha1').update(s.drawing).digest('hex').slice(0, 12) });
};

const a = await mid('A'), b = await mid('B');
const blank = { x: 1000, y: 700 };
const STEPS = [
  ['tap A', async () => { await page.mouse.click(a.x, a.y); }],
  ['tap blank', async () => { await page.mouse.click(blank.x, blank.y); }],
  ['drag A out and drop', async () => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 200, a.y + 200, { steps: 6 }); await snap('  carrying A'); await page.mouse.up(); }],
  ['undo', async () => { await page.evaluate(() => map.undo()); }],
  ['drag A, Escape, release', async () => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 150, a.y + 150, { steps: 5 }); await page.keyboard.press('Escape'); await page.mouse.move(a.x + 160, a.y + 160, { steps: 2 }); await page.mouse.up(); }],
  ['box select', async () => { await page.mouse.move(blank.x, blank.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await snap('  box open'); await page.mouse.up(); }],
  ['pan with right button', async () => { await page.mouse.move(blank.x, blank.y); await page.mouse.down({ button: 'right' }); await page.mouse.move(blank.x - 60, blank.y - 40, { steps: 4 }); await page.mouse.up({ button: 'right' }); }],
  ['wheel zoom', async () => { await page.keyboard.down('Control'); await page.mouse.wheel(0, -200); await page.keyboard.up('Control'); }],
  ['double click edits', async () => { const b2 = await mid('B'); await page.mouse.dblclick(b2.x, b2.y); await page.keyboard.type('x'); await page.keyboard.press('Enter'); }],
];
await snap('open');
for (const [name, run] of STEPS) { await run(); await wait(450); await snap(name); }
await browser.close();
const json = JSON.stringify({ errors, log }, null, 1);
if (process.env.RECORD_OUT) writeFileSync(process.env.RECORD_OUT, json); else console.log(json);
console.log(`recorded ${log.length} states, ${errors.length} page errors`);
if (errors.length) { console.log(errors.join('\n')); process.exitCode = 1; }
