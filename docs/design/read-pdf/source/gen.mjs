// Draws the pictures in this folder: the real map (smoke/map.ts) with a page of a PDF as a free picture, and the new buttons laid over it.
// node gen.mjs <obsidian-plugin, after npm ci> <folder with p1.png, p2.png, p3.png (pages of a PDF, 1200 px wide)> <out folder>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [,, SRC, PAGES, OUT] = process.argv;
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild'); const { chromium } = need('playwright');
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(OUT, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const png = (n) => [...readFileSync(join(PAGES, `p${n}.png`))], data = (n) => `data:image/png;base64,${Buffer.from(png(n)).toString('base64')}`;
const N = (id, title, kids = [], extra = {}) => ({ id, title, kids, extra });
const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, ...(r.length ? { notes: { plain: { content: r.join('\n') } } } : {}) } }; };
const page = (id, n, x, y, w) => ({ id, title: `![[page${n}.png|${w}x${Math.round(w * 1.4142)}]]`, x, y, extra: { formaFile: {} } });
const card = (id, name, x, y) => ({ id, title: `![[${name}]]`, x, y, extra: { formaFile: {} } });
const tree = (x, y) => ({ ...N('t', 'What I take from it', [N('t1', 'Habit matters more than age'), N('t2', '40 minutes is enough'), N('t3', 'Ask: did teachers know?')]), x, y });
const scenes = {
  desktop: { w: 1180, h: 740, items: [page('pdf', 3, 60, 100, 360), tree(570, 180), note('n', 'For my own study\n- same story, two visits\n- score details, not words', 690, 420)], sel: 'pdf', bar: '3 / 12' },
  page: { w: 640, h: 640, items: [page('pdf', 1, 40, 100, 300), note('n', 'Naps paper\n- read section 3', 480, 200)], label: '1 / 12' },
  card: { w: 640, h: 640, items: [card('pdf', 'Naps and memory.pdf', 40, 100), note('n', 'Naps paper\n- read section 3', 480, 125)] },
  phone: { mobile: true, items: [page('pdf', 3, 20, 100, 320), note('n', 'Naps paper\n- 40 minutes is enough', 130, 680)], sel: 'pdf', bar: '3 / 12' },
};
const browser = await chromium.launch();
for (const [name, s] of Object.entries(scenes)) {
  const p = await browser.newPage(s.mobile ? { viewport: { width: 411, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await p.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await p.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await p.waitForFunction(() => 'map' in window); await p.evaluate(() => map.ready());
  await p.addStyleTag({ content: '.nochrome{visibility:hidden!important} *{font-family:Inter,"Noto Sans CJK SC",sans-serif!important}' });
  await p.evaluate(() => map.theme(true));
  for (const n of [1, 3]) await p.evaluate(([k, d]) => map.vaultPut(`page${k}.png`, d), [n, png(n)]);
  await p.evaluate(() => map.vaultPut('Naps and memory.pdf', new Array(1240000).fill(1)));
  await p.evaluate((items) => map.putPage('Sleep study.forma', 'Sleep study', items), s.items);
  await p.evaluate(() => map.openPath('Sleep study.forma'));
  await p.waitForTimeout(700);
  await p.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  // The new parts: a thin edge round the page, the frame and corners of a selected one, the bar, the label at rest.
  await p.evaluate(({ sel, bar, label, mobile }) => {
    const g = document.querySelector('g[data-id="pdf"]'), r = (g.querySelector('[data-forma="file-face"]') ?? g).getBoundingClientRect();
    const add = (css, html = '') => { const e = document.createElement('div'); e.style.cssText = 'position:fixed;box-sizing:border-box;z-index:99;' + css; e.innerHTML = html; document.body.append(e); return e; };
    if (sel || label) add(`left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border:${sel ? '2px solid #2ebdff' : '1px solid #d0d0d0'}`);
    if (sel) for (const [x, y] of mobile ? [[r.right, r.top + r.height / 2]] : [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]]) { const d = mobile ? 22 : 10; add(`left:${x - d / 2}px;top:${y - d / 2}px;width:${d}px;height:${d}px;border-radius:50%;background:#fff;border:2px solid #2ebdff`); }
    const h = mobile ? 44 : 34, ic = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const cell = (x, w = h) => `<span style="display:flex;align-items:center;justify-content:center;width:${w}px;height:${h}px">${x}</span>`;
    if (bar) { const e = add(`left:${r.left + r.width / 2}px;top:${r.bottom + 10}px;transform:translateX(-50%);height:${h}px;border-radius:${h / 2}px;background:rgba(32,33,36,.88);color:#fff;display:flex;align-items:center;font-size:${mobile ? 16 : 14}px;padding:0 4px`, cell(ic('<path d="m15 18-6-6 6-6"/>')) + cell(bar, mobile ? 70 : 62) + cell(ic('<path d="m9 18 6-6-6-6"/>')) + '<span style="width:1px;height:18px;background:#777"></span>' + cell(ic('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'))); void e; }
    if (label) add(`left:${r.right - 62}px;top:${r.bottom - 28}px;width:54px;height:20px;border-radius:10px;background:rgba(32,33,36,.7);color:#fff;font-size:11.5px;line-height:20px;text-align:center`, label);
  }, s);
  await p.screenshot({ path: join(OUT, `raw-${name}.png`) });
  await p.close();
}
const shot = (n, w) => `<img src="data:image/png;base64,${readFileSync(join(OUT, `raw-${n}.png`)).toString('base64')}" style="width:${w}px;display:block">`;
const css = `*{box-sizing:border-box}body{margin:0}.f{display:inline-block;padding:18px;background:#f1f1ee;font:14px/1.55 Inter,"Noto Sans CJK SC",sans-serif;color:#222}.p{background:#fff;border:1px solid #d8d8d8;border-radius:12px;overflow:hidden}.r{display:flex;gap:18px;align-items:flex-start}h3{margin:0 0 8px 2px;font-size:15px}
.ph{width:380px;height:740px;border-radius:30px;border:1px solid #c8c8cf;background:#fff;overflow:hidden;position:relative}
.rd{background:#2b2c2f;color:#fff;position:relative;overflow:hidden}.rd .top,.rd .bot{position:absolute;left:0;right:0;display:flex;align-items:center;padding:0 14px;background:#1d1e20}.rd .top{top:0}.rd .bot{bottom:0;justify-content:center;gap:26px}.rd img{position:absolute;box-shadow:0 2px 14px rgba(0,0,0,.45)}`;
const I = (d, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const L = I('<path d="m15 18-6-6 6-6"/>'), R = I('<path d="m9 18 6-6-6-6"/>'), X = I('<path d="M18 6 6 18M6 6l12 12"/>'), O = I('<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', 20);
const reader = (w, h, bar, img) => `<div class="rd" style="width:${w}px;height:${h}px">${img}<div class="top" style="height:${bar}px"><span style="flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Naps and memory.pdf</span><span style="margin:0 20px;line-height:0">${O}</span><span style="line-height:0">${X}</span></div><div class="bot" style="height:${bar + 6}px"><span style="line-height:0">${L}</span><span style="border:1px solid #666;border-radius:7px;padding:3px 12px">3 / 12</span><span style="line-height:0">${R}</span></div></div>`;
const docs = {
  desktop: `<div class="p">${shot('desktop', 1180)}</div>`,
  phone: `<div class="r"><div><h3>在 space 里</h3><div class="ph">${shot('phone', 380)}</div></div><div><h3>再点一下：全屏</h3><div class="ph">${reader(380, 740, 48, `<img src="${data(3)}" style="left:6px;top:95px;width:368px">`)}</div></div></div>`,
  'choice-look': `<div class="r"><div><h3>A 直接看到那一页</h3><div class="p">${shot('page', 560)}</div></div><div><h3>B 先是一张小卡片</h3><div class="p">${shot('card', 560)}</div></div></div>`,
  'desktop-full': `<div class="p">${reader(1100, 700, 42, `<img src="${data(3)}" style="left:210px;top:56px;width:680px">`)}</div>`,
};
for (const [n, h] of Object.entries(docs)) {
  const p = await browser.newPage({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 1.5 });
  await p.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`);
  await p.locator('.f').screenshot({ path: join(OUT, `${n}.png`) }); await p.close();
}
await browser.close();
