// Draws capture.png and capture-phone.png: the real quick capture panel (smoke/map.ts) with what this design adds laid
// over it (the marked words, the time chip). Nothing of this is in the app. node capture.mjs <obsidian-plugin>
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
const SRC = resolve(process.argv[2]), DOC = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(join(SRC, 'package.json'))('esbuild');
const { chromium } = createRequire('/')('playwright');
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch();
for (const phone of [false, true]) {
  const page = await browser.newPage(phone ? { viewport: { width: 390, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 760, height: 620 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('page error', String(e)));
  await page.clock.setFixedTime(new Date('2026-12-24T10:00:00'));
  await page.goto(pathToFileURL(join(b, 'map.html')).href + (phone ? '?mobile' : ''));
  await page.waitForFunction(() => 'map' in window); await page.evaluate(() => map.ready());
  await page.addStyleTag({ content: '*{font-family:Inter,"Noto Sans CJK SC",sans-serif!important}.td-mark{position:absolute;background:#d9d0fb;border-radius:4px;z-index:0;mix-blend-mode:multiply;pointer-events:none}.td-chip{background:#ece9fb!important;color:#4c3db0!important;border-radius:8px!important;border:0;box-shadow:none!important;font-size:13px;min-height:32px;padding:0 9px}' });
  await page.evaluate(() => map.theme(true)); await page.evaluate(() => map.openCapture()); await page.waitForTimeout(300);
  await page.keyboard.type('明天下午 3 点 交报告 #工作'); await page.waitForTimeout(200);
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  await page.evaluate(() => {
    const el = document.querySelector('.forma-capture'), ed = el.querySelector('.fn-editor');
    const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode()) && !t.data.includes('明天')); 
    const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, '明天下午 3 点'.length);
    const a = r.getBoundingClientRect(), o = el.getBoundingClientRect();
    el.insertAdjacentHTML('beforeend', `<div class="td-mark" style="left:${a.left - o.left - 3}px;top:${a.top - o.top - 1}px;width:${a.width + 6}px;height:${a.height + 2}px"></div>`);
    el.querySelector('.forma-capture-hint').textContent = 'Type a thought. @ picks a branch (none: Inbox), # adds a tag, a day like “Friday” sets the time.';
    el.querySelector('.forma-capture-chip-label').insertAdjacentHTML('afterend', '<button class="td-chip">Fri 25 Dec, 15:00 ×</button>');
  });
  const box = page.locator('.forma-capture');
  const r = await box.boundingBox(); const p = 14;
  await page.screenshot({ path: join(DOC, phone ? 'capture-phone.png' : 'capture.png'), clip: { x: Math.max(0, r.x - p), y: Math.max(0, r.y - p), width: r.width + 2 * p, height: r.height + 2 * p } });
  await page.close();
}
await browser.close();
