// Draws the pictures in this folder: the real map (smoke/map.ts) with the planned Share window, and the friend's page, laid over it.
// node gen.mjs <obsidian-plugin, after npm ci> <folder with the Noto Sans SC .woff2 files (npm @fontsource/noto-sans-sc)> <out folder>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [,, SRC, FONTS, OUT] = process.argv;
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild'); const { chromium } = need('playwright');
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(OUT, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));

const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, notes: { plain: { content: r.join('\n') } } } }; };
const N = (id, title, kids = []) => ({ id, title, kids });
const tree = (x, y) => ({ id: 't', title: 'Japan trip', x, y, kids: [N('d1', 'Tokyo', [N('d11', 'Asakusa early'), N('d12', 'Ueno park')]), N('d2', 'Kyoto', [N('d21', 'Fushimi Inari, go early'), N('d22', 'Nishiki market')]), N('d3', 'Osaka', [N('d31', 'Street food evening')]), N('d4', 'Budget')] });
const scenes = {
  desktop: { w: 1240, h: 720, items: [tree(30, 210), note('n1', 'To pack\n- rain jacket\n- power plug\n- coins for lockers', 40, 420), note('n2', 'Getting around\n- day pass for the metro\n- luggage goes ahead by post', 330, 440)] },
  phone: { mobile: true, items: [tree(10, 150), note('n1', 'To pack\n- rain jacket\n- power plug\n- coins for lockers', 95, 420)] },
};
const browser = await chromium.launch();
for (const [name, s] of Object.entries(scenes)) {
  const p = await browser.newPage(s.mobile ? { viewport: { width: 390, height: 690 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await p.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await p.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await p.waitForFunction(() => 'map' in window); await p.evaluate(() => map.ready());
  await p.addStyleTag({ content: '.nochrome{visibility:hidden!important} *{font-family:Inter,sans-serif!important}' });
  await p.evaluate(() => map.theme(true));
  await p.evaluate((items) => map.putPage('Japan trip.forma', 'Japan trip', items), s.items);
  await p.evaluate(() => map.openPath('Japan trip.forma'));
  await p.waitForTimeout(700);
  await p.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  await p.screenshot({ path: join(OUT, `raw-${name}.png`) });
  await p.close();
}
const img = (n) => `data:image/png;base64,${readFileSync(join(OUT, `raw-${n}.png`)).toString('base64')}`;
const face = (w, sub) => `@font-face{font-family:SC;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(FONTS, `noto-sans-sc-${sub}-${w}-normal.woff2`)).toString('base64')})}`;
const css = `${face(400, 'chinese-simplified')}${face(600, 'chinese-simplified')}*{box-sizing:border-box}body{margin:0}
.f{display:inline-block;padding:20px;background:#f1f1ee;font:14px/1.5 Inter,SC,sans-serif;color:#222}h3{margin:0 0 8px 2px;font-size:15px;font-weight:600}
.p{position:relative;background:#fff;border:1px solid #d8d8d8;border-radius:12px;overflow:hidden}.r{display:flex;gap:22px;align-items:flex-start}
.win{width:400px;background:#fff;border:1px solid #d5d5da;border-radius:12px;box-shadow:0 10px 34px rgba(0,0,0,.16);padding:18px 20px}.win h4{margin:0 0 2px;font-size:17px;font-weight:600}
.sub{color:#666;margin:0 0 14px}.lab{font-weight:600;margin:12px 0 4px}.li{display:flex;justify-content:space-between;gap:12px;padding:3px 0}.li span:last-child{color:#666;text-align:right}
.warn{background:#fff5e0;border-radius:8px;padding:8px 10px;margin:10px 0 0}.btns{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.b{border:1px solid #cfcfd6;border-radius:7px;padding:6px 14px;background:#fff}.b.m{background:#1677c8;border-color:#1677c8;color:#fff}.b.red{color:#b3261e;margin-right:auto}
.link{display:flex;gap:8px;margin:4px 0}.link div{flex:1;border:1px solid #cfcfd6;border-radius:7px;padding:6px 10px;color:#444;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph{width:390px;height:760px;border-radius:30px;border:1px solid #c8c8cf;background:#fff;overflow:hidden;position:relative}.top{height:54px;border-bottom:1px solid #e4e4e8;display:flex;align-items:center;padding:0 16px;gap:10px}.top b{font-weight:600;font-size:16px;flex:1}.top small{color:#666;font-size:13px}
.new{position:absolute;left:16px;right:16px;bottom:18px;height:48px;border-radius:12px;background:#202124;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 16px}.new b{color:#8ecbff;font-weight:600}
.gone{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:40px}.gone b{font-size:18px;font-weight:600;margin-bottom:6px}.gone span{color:#666}`;
const first = `<div class="win"><h4>Share Japan trip</h4><p class="sub">Anyone with the link can look. Nobody can change it.</p>
<div class="lab">Goes along</div><div class="li"><span>Nodes and notes</span><span>15</span></div><div class="li"><span>Pictures</span><span>2, without the place they were taken</span></div>
<div class="lab">Stays with you</div><div class="li"><span>Budget</span><span>another Forma file</span></div>
<div class="warn">Friends will also see 3 Nodes that you have folded or hidden.</div>
<div class="btns"><span class="b">Preview</span><span class="b m">Create link</span></div></div>`;
const later = `<div class="win"><h4>Share Japan trip</h4><p class="sub">Anyone with the link can look. Nobody can change it.</p>
<div class="lab">Link</div><div class="link"><div>https://forma-share.example/s/7Kq2…#k=Xw9…</div><span class="b">Copy</span></div>
<div class="li"><span>Friends see</span><span>today, 21:40</span></div><div class="li"><span>Changed since then</span><span>1 new Node, 2 changed</span></div>
<div class="btns"><span class="b red">Stop sharing</span><span class="b">Preview</span><span class="b m">Update</span></div></div>`;
const docs = {
  desktop: `<div class="r"><div><h3>第一次：先看清楚什么会出去</h3><div class="p" style="width:900px;height:560px"><img src="${img('desktop')}" style="width:1240px;position:absolute;left:0;top:0"><div style="position:absolute;right:26px;top:50px">${first}</div></div></div><div><h3>以后再打开同一个窗口</h3>${later}</div></div>`,
  phone: `<div class="r"><div><h3>朋友打开链接</h3><div class="ph"><div class="top"><b>Japan trip</b><small>24 Dec 2026</small></div><img src="${img('phone')}" style="width:390px;display:block"></div></div><div><h3>开着的时候你更新了</h3><div class="ph"><div class="top"><b>Japan trip</b><small>24 Dec 2026</small></div><img src="${img('phone')}" style="width:390px;display:block"><div class="new"><span>There is a newer version</span><b>Show</b></div></div></div><div><h3>你停止分享以后</h3><div class="ph"><div class="gone"><b>This link has stopped</b><span>Ask the person who sent it for a new one.</span></div></div></div></div>`,
};
for (const [n, h] of Object.entries(docs)) {
  const p = await browser.newPage({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 1.5 });
  await p.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`); await p.evaluate(() => document.fonts.ready);
  await p.locator('.f').screenshot({ path: join(OUT, `${n}.png`) }); await p.close();
}
await browser.close();
