// Draws the pictures in this folder: the real map (smoke/map.ts) with the planned names, windows and lists laid over it.
// node gen.mjs <obsidian-plugin, after npm ci> <folder with the Noto Sans SC .woff2 files (npm @fontsource/noto-sans-sc)> <out folder> <folder for the raw screens>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [,, SRC, FONTS, OUT, RAW] = process.argv;
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild'); const { chromium } = need('playwright');
const b = join(SRC, 'build', 'smoke'); for (const d of [b, OUT, RAW]) mkdirSync(d, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));

const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, notes: { plain: { content: r.join('\n') } } } }; };
const N = (id, title, kids = []) => ({ id, title, kids });
const tree = (x, y) => ({ id: 't', title: 'Japan trip', x, y, kids: [N('d1', 'Tokyo', [N('d11', 'Asakusa early'), N('d12', 'Ueno park')]), N('d2', 'Kyoto', [N('d21', 'Fushimi Inari, go early'), N('d22', 'Nishiki market')]), N('d3', 'Osaka', [N('d31', 'Street food evening')]), N('d4', 'Budget')] });
const scenes = {
  desktop: { w: 900, h: 600, items: [tree(30, 210), note('n1', 'To pack\n- rain jacket\n- power plug\n- coins for lockers', 40, 420), note('n2', 'Getting around\n- day pass for the metro\n- luggage goes ahead by post', 330, 440)] },
  phone: { mobile: true, items: [tree(10, 150), note('n1', 'To pack\n- rain jacket\n- power plug\n- coins for lockers', 95, 420)] },
};
const spots = {};
const browser = await chromium.launch();
await Promise.all(Object.entries(scenes).map(async ([name, s]) => {
  const p = await browser.newPage(s.mobile ? { viewport: { width: 390, height: 690 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await p.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await p.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await p.waitForFunction(() => 'map' in window); await p.evaluate(() => map.ready());
  await p.addStyleTag({ content: '*{font-family:Inter,sans-serif!important}' });
  await p.evaluate(() => map.theme(true));
  await p.evaluate((items) => map.putPage('Japan trip.forma', 'Japan trip', items), s.items);
  await p.evaluate(() => map.openPath('Japan trip.forma'));
  await p.waitForTimeout(700);
  await p.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.style.setProperty('visibility', 'hidden', 'important'); });
  spots[name] = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('g[data-id]')].map((g) => { const r = g.getBoundingClientRect(); return [g.dataset.id, [r.x, r.y, r.width, r.height].map(Math.round)]; })));
  await p.screenshot({ path: join(RAW, `${name}.png`) });
  await p.close();
}));

const img = (n) => `data:image/png;base64,${readFileSync(join(RAW, `${n}.png`)).toString('base64')}`;
const face = (w) => `@font-face{font-family:SC;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(FONTS, `noto-sans-sc-chinese-simplified-${w}-normal.woff2`)).toString('base64')})}`;
const css = `${face(400)}${face(600)}*{box-sizing:border-box}body{margin:0}
.f{display:inline-block;padding:20px;background:#f1f1ee;font:14px/1.5 Inter,SC,sans-serif;color:#222}h3{margin:0 0 8px 2px;font-size:15px;font-weight:600}
.p{position:relative;background:#fff;border:1px solid #d8d8d8;border-radius:12px;overflow:hidden}.r{display:flex;gap:22px;align-items:flex-start}
.win{width:410px;background:#fff;border:1px solid #d5d5da;border-radius:12px;box-shadow:0 10px 34px rgba(0,0,0,.12);padding:18px 20px}.win h4{margin:0 0 2px;font-size:17px;font-weight:600}
.sub{color:#666;margin:0 0 12px}.lab{font-weight:600;margin:12px 0 4px}.li{display:flex;align-items:center;gap:10px;padding:6px 0}.li .g{flex:1;min-width:0}.li small{display:block;color:#666;font-size:12.5px;line-height:1.35}
.b{border:1px solid #cfcfd6;border-radius:7px;padding:5px 12px;background:#fff;white-space:nowrap}.b.red{color:#b3261e}.btns{display:flex;justify-content:space-between;margin-top:14px}
.d{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;color:#fff;font-weight:600;font-size:13px;flex:none}.d.off{background:#a9a9b0!important}
.dots{position:absolute;display:flex;gap:6px;align-items:center}.box{position:absolute;border:2px solid;border-radius:7px}.tag{position:absolute;color:#fff;font-size:12px;line-height:18px;padding:1px 8px;border-radius:6px;white-space:nowrap}
.ph{width:390px;height:760px;border-radius:30px;border:1px solid #c8c8cf;background:#fff;overflow:hidden;position:relative}.top{height:54px;border-bottom:1px solid #e4e4e8;display:flex;align-items:center;padding:0 16px;gap:6px}.top b{font-weight:600;font-size:16px;flex:1}
.pill{position:absolute;left:50%;transform:translateX(-50%);bottom:28px;display:flex;background:#fff;border:1px solid #dcdce2;border-radius:26px;box-shadow:0 4px 16px rgba(0,0,0,.14)}.pill span{white-space:nowrap;height:48px;padding:0 20px;display:flex;align-items:center;font-size:15px}.pill span+span{border-left:1px solid #e6e6ea}
.bar{position:absolute;left:16px;right:16px;bottom:92px;border-radius:12px;background:#202124;color:#fff;padding:12px 16px}.ch{padding:4px 16px}.ch .li{border-bottom:1px solid #ededf0;min-height:62px}.ch .b{padding:10px 14px}`;
const MEI = '#8a4bd0', JUN = '#0b7f79', YOU = '#1677c8';
const dot = (c, l, off = '') => `<span class="d ${off}" style="background:${c}">${l}</span>`;
const cursor = (x, y, c, n) => `<svg style="position:absolute;left:${x}px;top:${y}px" width="18" height="20"><path d="M1 1L15 12L8 13L4.5 19z" fill="${c}" stroke="#fff"/></svg><span class="tag" style="left:${x + 14}px;top:${y + 17}px;background:${c}">${n}</span>`;
const around = (scene, id, c, words, dy = 0) => { const [x, y, w, h] = spots[scene][id]; return `<div class="box" style="left:${x - 5}px;top:${y - 4 + dy}px;width:${w + 12}px;height:${h + 9}px;border-color:${c}"></div><span class="tag" style="left:${x - 5}px;top:${y + h + 9 + dy}px;background:${c}">${words}</span>`; };
const person = (c, l, name, when, off) => `<div class="li">${dot(c, l, off)}<div class="g">${name}<small>${when}</small></div><span class="b">Copy link</span><span class="b red">Remove</span></div>`;
const change = (c, l, what, when) => `<div class="li">${dot(c, l)}<div class="g">${what}<small>${when}</small></div><span class="b">Put back</span></div>`;
const list = change(MEI, 'M', 'Mei changed <b>To pack</b>', '21:42 · 1 line new') + change(MEI, 'M', 'Mei added <b>Nishiki market</b>', '21:40 · under Kyoto') + change(JUN, 'J', 'Jun deleted <b>Nara day trip</b>', '20:15 · with 2 Nodes under it') + change(JUN, 'J', 'Jun moved <b>Budget</b>', '20:11');
const docs = {
  desktop: `<div class="r"><div><h3>你的 Obsidian：Mei 正在写一个 note box，Jun 的鼠标在另一边</h3><div class="p" style="width:900px;height:600px"><img src="${img('desktop')}" style="width:900px;display:block"><div class="dots" style="right:24px;top:14px">${dot(YOU, 'Y')}${dot(MEI, 'M')}${dot(JUN, 'J')}</div>${around('desktop', 'n1', MEI, 'Mei is writing')}${cursor(470, 300, JUN, 'Jun')}</div></div>
<div><h3>Edit together 窗口</h3><div class="win"><h4>Edit Japan trip together</h4><p class="sub">People below can change this space in a browser. What they change comes into your file.</p><div class="lab">People</div>${person(MEI, 'M', 'Mei', 'Here now')}${person(JUN, 'J', 'Jun', 'Here now')}${person('#c2571a', 'K', 'Kai', 'Has not opened it yet', 'off')}<div style="margin-top:8px"><span class="b">Add a person</span></div><div class="lab">Stays with you</div><div class="li"><div class="g">Doors, .md files, Daywheel and Sprint boxes<small>Friends see at most their names or words, and cannot change them.</small></div></div><div class="btns"><span class="b red">Stop editing together</span><span class="b">Changes</span></div></div></div></div>`,
  phone: `<div class="r"><div><h3>Mei 的手机：浏览器打开自己的链接</h3><div class="ph"><div class="top"><b>Japan trip</b>${dot(YOU, 'A')}${dot(JUN, 'J')}</div><img src="${img('phone')}" style="width:390px;display:block">${around('phone', 'd31', YOU, 'Andrew is writing', 54)}<div class="pill"><span>+ Node</span><span>+ Note</span><span>Undo</span></div></div></div>
<div><h3>没有网络的时候照样能写</h3><div class="ph"><div class="top"><b>Japan trip</b><span style="color:#666">Offline</span></div><img src="${img('phone')}" style="width:390px;display:block"><div class="bar">3 changes wait on this phone. They are sent when you are back online.</div><div class="pill"><span>+ Node</span><span>+ Note</span><span>Undo</span></div></div></div>
<div><h3>你的手机：Changes 清单</h3><div class="ph"><div class="top"><b>Changes</b><span class="b">Done</span></div><div class="ch">${list}</div></div></div></div>`,
};
for (const [n, h] of Object.entries(docs)) {
  const p = await browser.newPage({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 1.5 });
  await p.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`); await p.evaluate(() => document.fonts.ready);
  await p.locator('.f').screenshot({ path: join(OUT, `${n}.png`) }); await p.close();
}
await browser.close();
