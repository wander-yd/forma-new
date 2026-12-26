// Draws the pictures of ../../read-books.md: the real map (smoke/map.ts), a made-up book in the trial reader, a made-up Word file in docx-preview.
// The tabs, bars and buttons are drawn. First: python3 make_epub.py, python3 make_docx.py, and trial.js (esbuild trial.mjs --bundle; needs fflate, docx-preview).
// node gen.mjs <obsidian-plugin, after npm ci> <folder with clock.epub, cover.png, plan.docx, trial.js> <out folder>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [,, SRC, IN, OUT] = process.argv;
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild'); const { chromium } = need('playwright');
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(OUT, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'error' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const file = (n) => readFileSync(join(IN, n)), b64 = (n) => file(n).toString('base64'), FONT = 'Inter,"WenQuanYi Zen Hei",sans-serif';
const N = (id, title, kids = []) => ({ id, title, kids, extra: {} });
const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, ...(r.length ? { notes: { plain: { content: r.join('\n') } } } : {}) } }; };
const free = (id, link, x, y) => ({ id, title: `![[${link}]]`, x, y, extra: { formaFile: {} } });
const scenes = {
  space: { w: 560, h: 690, items: [free('book', 'cover.png|150x215', 40, 90), { ...N('t', '人物', [N('t1', '鐘錶匠'), N('t2', '拿懷錶的女孩'), N('t3', '她從哪裡來？')]), x: 240, y: 170 }, note('n', '他把放大鏡推到額頭上，沒有馬上回答。\n[[海邊的鐘錶匠.epub|海邊的鐘錶匠，第三章]]', 190, 400), free('w', '午睡計劃.docx', 40, 520)] },
  phone: { mobile: true, items: [free('book', '海邊的鐘錶匠.epub', 24, 120), free('w', '午睡計劃.docx', 24, 220), note('n', '他把放大鏡推到額頭上，沒有馬上回答。', 170, 330)] },
};
const browser = await chromium.launch(), raw = {};
for (const [name, s] of Object.entries(scenes)) {
  const p = await browser.newPage(s.mobile ? { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await p.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await p.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await p.waitForFunction(() => 'map' in window); await p.evaluate(() => map.ready());
  await p.addStyleTag({ content: `.nochrome{visibility:hidden!important} *{font-family:${FONT}!important}` });
  await p.evaluate(() => map.theme(true));
  for (const [n, d] of [['cover.png', [...file('cover.png')]], ['海邊的鐘錶匠.epub', [...file('clock.epub')]], ['午睡計劃.docx', [...file('plan.docx')]]]) await p.evaluate(([k, d]) => map.vaultPut(k, d), [n, d]);
  await p.evaluate((items) => map.putPage('讀書.forma', '讀書', items), s.items);
  await p.evaluate(() => map.openPath('讀書.forma')); await p.waitForTimeout(700);
  await p.evaluate(({ mobile }) => {
    const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome');
    // New: how far the book is read, on its cover or in its card.
    const g = document.querySelector('g[data-id="book"]'), r = g.getBoundingClientRect();
    if (mobile) { for (const t of g.querySelectorAll('*')) if (!t.children.length && /\bKB|\bMB|bytes/.test(t.textContent)) t.textContent = '45% · 第四章 · 昨天'; }
    else { const e = document.createElement('div'); e.style.cssText = `position:fixed;left:${r.left + 10}px;top:${r.bottom - 34}px;width:${r.width - 20}px;height:24px;border-radius:12px;background:rgba(20,22,26,.78);color:#fff;font-size:12px;line-height:24px;text-align:center;z-index:9`; e.textContent = '45% · yesterday'; document.body.append(e); }
  }, s);
  raw[name] = (await p.screenshot()).toString('base64'); await p.close();
}
const css = `*{box-sizing:border-box}body{margin:0}.f{display:inline-block;padding:18px;background:#f1f1ee;font:14px/1.5 ${FONT};color:#222}.win{background:#fff;border:1px solid #d0d0d0;border-radius:12px;overflow:hidden}.r{display:flex}.gap{gap:20px}h3{margin:0 0 8px 2px;font-size:15px;font-weight:600}
.tabs{height:38px;background:#f3f3f3;border-bottom:1px solid #ddd;display:flex;align-items:flex-end;padding-left:10px}.tab{background:#fff;border:1px solid #ddd;border-bottom:0;border-radius:8px 8px 0 0;padding:6px 16px;font-size:13px}
.bar{height:42px;display:flex;align-items:center;gap:16px;padding:0 16px;border-bottom:1px solid #eee;font-size:13.5px;color:#444}.sp{flex:1}.go{margin:10px 18px 0;padding:8px 14px;background:#eaf4fb;border-radius:9px;display:flex;align-items:center;font-size:13.5px}.go b{font-weight:600;color:#17699b;margin-left:auto}
.foot{height:40px;display:flex;align-items:center;justify-content:center;gap:22px;color:#666;font-size:13px}.ph{width:380px;height:740px;border-radius:30px;border:1px solid #c8c8cf;background:#fff;overflow:hidden;position:relative}
.docx-wrapper{padding:0!important;background:#fff!important;display:block!important}section.docx{width:auto!important;min-height:0!important;padding:14px 18px!important;margin:0!important;box-shadow:none!important}section.docx img{max-width:100%!important;height:auto!important}section.docx div:has(>img){width:auto!important;height:auto!important;max-width:100%}.tw{overflow-x:auto}`;
const I = (d, s = 19) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const L = I('<path d="m15 18-6-6 6-6"/>'), Rt = I('<path d="m9 18 6-6-6-6"/>'), List = I('<path d="M4 6h16M4 12h16M4 18h10"/>'), X = I('<path d="M18 6 6 18M6 6l12 12"/>'), Find = I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>');
const img = (n, w) => `<img src="data:image/png;base64,${raw[n]}" style="width:${w}px;display:block">`;
const book = (w, h, id, bar = '') => `<div><div class="bar"${bar}>${List}<span>第三章　二十三個鐘</span><span class="sp"></span>${Find}<span style="font-size:16px">Aa</span></div><div class="go">On the phone: 45% · 第四章 · yesterday<b>Go there</b></div><div id="${id}" style="width:${w}px;height:${h}px;margin:20px auto 0"></div><div class="foot">${L}<span>36%</span>${Rt}</div></div>`;
const docs = {
  desktop: { html: `<div class="win r"><div style="width:560px;border-right:1px solid #ddd"><div class="tabs"><span class="tab">讀書</span></div>${img('space', 560)}</div><div style="width:620px"><div class="tabs"><span class="tab">海邊的鐘錶匠</span></div>${book(520, 530, 'bk')}</div></div>`, book: true },
  phone: { html: `<div class="r gap"><div><h3>在 space 裡</h3><div class="ph">${img('phone', 380)}</div></div><div><h3>點 Word：全屏看，字跟著螢幕寬</h3><div class="ph"><div class="bar" style="height:50px">${X}<span>午睡計劃.docx</span><span class="sp"></span>${Find}<span style="font-size:16px">Aa</span></div><div id="wd"></div></div></div></div>`, word: true },
};
for (const [n, d] of Object.entries(docs)) {
  const p = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 1.5 });
  p.on('pageerror', (e) => console.log(n, String(e)));
  await p.setContent(`<!doctype html><meta charset=utf8><style>${css}</style><div class="f">${d.html}</div>`); await p.addScriptTag({ content: file('trial.js').toString() });
  if (d.book) await p.evaluate(async (s) => { const k = R.open(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))), v = new R.Pages(document.getElementById('bk'), { cols: 1, size: 17 }); await v.show(k.chapter(2)); v.go(0); }, b64('clock.epub'));
  if (d.word) await p.evaluate(async (s) => { await D.renderAsync(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), document.getElementById('wd'), null, { ignoreWidth: true, ignoreHeight: true, breakPages: false, renderHeaders: false, renderFooters: false }); const box = document.getElementById('wd'); for (const t of box.querySelectorAll('table')) { const w = document.createElement('div'); w.className = 'tw'; t.before(w); w.append(t); t.style.minWidth = '520px'; } }, b64('plan.docx'));
  await p.locator('.f').screenshot({ path: join(OUT, `${n}.png`) }); await p.close();
}
await browser.close();
