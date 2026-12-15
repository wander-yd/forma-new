// Phone keyboard smoke test for the Daywheel activity panel. Run with `npm run smoke` (before every release;
// the release workflow runs it too). For every text field in the panel (Today, each hour row, each Quarter row,
// Next Day) and for each way Obsidian may shrink its box around Capacitor's "keyboard did show", it opens the
// keyboard on that field and checks the field ends up fully visible above the keyboard. It also checks a
// second tap while the keyboard is up, and that Back lets the field go.
// Needs Playwright's Chromium. PLAYWRIGHT_CHROMIUM=<path> uses a Chromium already on the machine.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { isWebkit, launch } from './engine.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'build', 'smoke');
mkdirSync(out, { recursive: true });
for (const name of ['harness', 'app']) await build({ entryPoints: [join(here, `${name}.ts`)], bundle: true, format: 'iife', target: 'es2020', outfile: join(out, `${name}.js`), logLevel: 'warning' });
copyFileSync(join(here, 'page.html'), join(out, 'index.html'));
copyFileSync(join(here, 'app.html'), join(out, 'app.html'));

const browser = await launch();
// the phone in the bug report: 1080×2408 at 2.625 → 411×917 CSS px
const page = await browser.newPage({ viewport: { width: 411, height: 917 }, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
if (!process.env.SMOKE_REAL_TIME && !isWebkit) { // (WebKit sleeps for real: its rendering does not keep step with a page clock that jumps)
  // The page's own waits (the harness's keyboard timing, the panel's timers) run on a page clock that is pumped forward while a
  // call is pending (page.evaluate and page.waitForTimeout; other Playwright calls run in real time), instead of sleeping through them. SMOKE_REAL_TIME=1 sleeps for real (to debug).
  await page.clock.install();
  const evaluate = page.evaluate.bind(page);
  page.evaluate = async (fn, arg) => {
    let done = false;
    const result = evaluate(fn, arg).finally(() => { done = true; });
    result.catch(() => {});
    while (!done) { await page.clock.runFor(50).catch(() => {}); await new Promise((r) => setTimeout(r, 5)); }
    return result;
  };
  page.waitForTimeout = (ms) => page.clock.runFor(ms);
}
await page.goto(pathToFileURL(join(out, 'index.html')).href);
await page.waitForFunction(() => 'smoke' in window);

const fails = [];
let checks = 0;
const expect = (ok, what) => { checks++; if (!ok) fails.push(what); };

const fields = await page.evaluate(() => smoke.fields());
expect(!fields.includes('(no data-key)'), 'every panel text field has a data-key (made with ActivityPanel.textField)');
const kindOf = (f) => (/^[hq]\d+$/.test(f) ? f[0] : f); // h9 → hour row, q9 → Quarter row, else the field itself
for (const kind of ['today', 'h', 'q', 'nextday']) expect(fields.some((f) => kindOf(f) === kind), `the panel has a ${kind} field`);

// hour and Quarter rows: the first, a middle and the last one; every other field (Today, Next Day, any new one): itself
const spread = (a) => [...new Set([a[0], a[Math.floor(a.length / 2)], a[a.length - 1]])];
const targets = [...new Set(fields.flatMap((f) => (kindOf(f) === 'h' || kindOf(f) === 'q' ? spread(fields.filter((g) => kindOf(g) === kindOf(f))) : [f])))];

for (const order of ['before', 'after', 'steps']) {
  for (const key of targets) {
    await page.evaluate(() => smoke.reset());
    await page.evaluate((k) => smoke.tap(k), key);
    await page.evaluate((o) => smoke.open(o), order);
    const r = await page.evaluate(() => smoke.check());
    expect(r.ok, `first keyboard open on ${key} (box shrinks ${order} "did show"): ${r.why}`);
  }
}

// keyboard already up: tap another field (Next Day from an hour row, and back up to Today)
await page.evaluate(() => smoke.reset());
await page.evaluate(() => smoke.tap('h12'));
await page.evaluate(() => smoke.open('after'));
for (const key of ['nextday', 'today', 'q12']) {
  await page.evaluate((k) => smoke.tap(k), key);
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => smoke.check());
  expect(r.ok, `tap ${key} while the keyboard is up: ${r.why}`);
}

// Back: the keyboard goes, the field is let go, the typing layout ends
await page.evaluate(() => smoke.close());
const s = await page.evaluate(() => smoke.state());
expect(!s.up && !s.isKb && !s.focused, `Back lets the field go: ${JSON.stringify(s)}`);

if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT });

// ---- the whole Daywheel screen without Obsidian (smoke/app.ts): draws, saves, navigates, re-reads, closes ----
await page.goto(pathToFileURL(join(out, 'app.html')).href);
await page.waitForFunction(() => 'daywheel' in window);
await page.evaluate(() => daywheel.ready());
let a = await page.evaluate(() => daywheel.state());
expect(a.clock && a.today, `no Obsidian: the clock and the Today field are drawn (${JSON.stringify({ clock: a.clock, today: a.today })})`);
expect(['chevron-left', 'chevron-right', 'undo-2'].every((i) => a.icons.includes(i)), `no Obsidian: icons come from the platform (${a.icons.join(' ')})`);
await page.evaluate(() => daywheel.typeToday('Ship 0.3.4'));
a = await page.evaluate(() => daywheel.state());
const saved = Object.entries(a.files).find(([p]) => /^planner\/\d{4}-\d{2}-\d{2}\.json$/.test(p));
expect(!!saved && JSON.parse(saved[1]).note === 'Ship 0.3.4', `no Obsidian: typing in Today saves the day file (${JSON.stringify(a.files)})`);
const day0 = a.date;
await page.evaluate(() => daywheel.press('Next day'));
a = await page.evaluate(() => daywheel.state());
expect(a.date !== day0, `no Obsidian: Next day changes the date (${day0} → ${a.date})`);
await page.evaluate(() => daywheel.press('Previous day'));
if (saved) {
  await page.evaluate(([p, d]) => daywheel.write(p, d), [saved[0], saved[1].replace('Ship 0.3.4', 'Synced in')]);
  await page.evaluate(() => daywheel.show());
  const v = await page.evaluate(() => document.querySelector('input[data-key="today"]').value);
  expect(v === 'Synced in', `no Obsidian: coming back on screen re-reads the day file (Today shows "${v}")`);

  // changed on another device while on screen: typing does not overwrite it, the new version is shown, a message says so
  const todayField = () => page.evaluate(() => document.querySelector('input[data-key="today"]').value);
  const theirs = saved[1].replace('Ship 0.3.4', 'From laptop');
  await page.evaluate(([p, d]) => daywheel.write(p, d), [saved[0], theirs]);
  await page.evaluate(() => daywheel.typeToday('Typed on phone'));
  await page.waitForTimeout(100);
  a = await page.evaluate(() => daywheel.state());
  expect(a.files[saved[0]] === theirs, `no Obsidian: a day changed elsewhere is not overwritten (${a.files[saved[0]]})`);
  expect(a.notices.some((n) => n.includes('changed on another device')), `no Obsidian: a clash shows a message (${a.notices.join(' | ')})`);
  expect((await todayField()) === 'From laptop', `no Obsidian: after a clash the other device's version is shown (Today "${await todayField()}")`);
  await page.evaluate(() => daywheel.typeToday('Typed again'));
  a = await page.evaluate(() => daywheel.state());
  expect(JSON.parse(a.files[saved[0]]).note === 'Typed again', 'no Obsidian: after the reload, typing saves again');

  // yesterday's file (browsed to with ‹): saved there, and not overwritten when it changed elsewhere
  const [y, m, d] = saved[0].match(/(\d{4})-(\d{2})-(\d{2})/).slice(1).map(Number);
  const yd = new Date(y, m - 1, d - 1, 12), pad = (n) => String(n).padStart(2, '0');
  const yPath = `planner/${yd.getFullYear()}-${pad(yd.getMonth() + 1)}-${pad(yd.getDate())}.json`;
  await page.evaluate(() => daywheel.press('Previous day'));
  await page.evaluate(() => daywheel.typeToday('Yesterday plan'));
  a = await page.evaluate(() => daywheel.state());
  expect(!!a.files[yPath] && JSON.parse(a.files[yPath]).note === 'Yesterday plan', `no Obsidian: typing on yesterday saves ${yPath}`);
  if (a.files[yPath]) {
    const yTheirs = a.files[yPath].replace('Yesterday plan', 'Yesterday from tablet');
    await page.evaluate(([p, d]) => daywheel.write(p, d), [yPath, yTheirs]);
    await page.evaluate(() => daywheel.typeToday('Yesterday overwrite?'));
    await page.waitForTimeout(100);
    a = await page.evaluate(() => daywheel.state());
    expect(a.files[yPath] === yTheirs, `no Obsidian: yesterday's file changed elsewhere is not overwritten (${a.files[yPath]})`);
  }
}
await page.evaluate(() => daywheel.close());
a = await page.evaluate(() => daywheel.state());
expect(a.listeners === 0, `no Obsidian: close() stops listening for "back on screen" (${a.listeners} left)`);
if (process.env.SMOKE_APP_SHOT) { await page.evaluate(() => location.reload()); await page.waitForFunction(() => 'daywheel' in window); await page.evaluate(() => daywheel.ready()); await page.screenshot({ path: process.env.SMOKE_APP_SHOT }); }
await browser.close();
for (const e of errors) fails.push(`page error: ${e}`);
if (fails.length) { console.error(`Smoke test: ${fails.length} of ${checks} checks failed\n  - ${fails.join('\n  - ')}`); process.exit(1); }
console.log(`Smoke test: all ${checks} checks passed`);
