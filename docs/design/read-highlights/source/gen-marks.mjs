// Draws the highlight pictures of ../../read-highlights.md: the real map (smoke/map.ts), a made-up book in the trial reader with real highlights
// (marks.mjs). The tab, bars, list and buttons are drawn. First: ../../read-books/source/make_epub.py, and trial-marks.js (esbuild trial-marks.mjs --bundle; needs fflate).
// node gen-marks.mjs <obsidian-plugin, after npm ci> <folder with clock.epub, cover.png, trial-marks.js> <out folder>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [,, SRC, IN, OUT] = process.argv;
const need = createRequire(join(SRC, 'package.json')); const { build } = need('esbuild'); const { chromium } = need('playwright');
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(OUT, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'error' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const file = (n) => readFileSync(join(IN, n)), FONT = 'Inter,"WenQuanYi Zen Hei",sans-serif';
const note = (id, text, x, y, w) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, ...(w ? { formaWidth: w } : {}), notes: { plain: { content: r.join('\n') } } } }; };
const free = (id, link, x, y) => ({ id, title: `![[${link}]]`, x, y, extra: { formaFile: {} } });
const at = (c) => `[[海邊的鐘錶匠.epub|${c}]]`;
const all = ['**海邊的鐘錶匠**', '', '#### 第二章　停住的懷錶', `==那年冬天，一個女孩拿著一只停住的懷錶走進來。== ${at('↗')}`, '她是誰？第五章有答案。', '', '#### 第三章　二十三個鐘', `<mark class="hl-green">修錶要先聽，再看，最後才動手。</mark> ${at('↗')}`, `<mark class="hl-pink">「我出生的那一天。」她說。</mark> ${at('↗')}`].join('\n');
const scenes = {
  space: { w: 640, h: 450, items: [free('book', 'cover.png|150x215', 30, 90), note('n', all, 430, 230)] },
  phone: { mobile: true, items: [note('n', all, 195, 260)] },
};
const browser = await chromium.launch(), raw = {};
for (const [name, s] of Object.entries(scenes)) {
  const p = await browser.newPage(s.mobile ? { viewport: { width: 390, height: 460 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await p.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await p.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : '')); await p.waitForFunction(() => 'map' in window); await p.evaluate(() => map.ready());
  await p.addStyleTag({ content: `.nochrome{visibility:hidden!important} *{font-family:${FONT}!important}` }); await p.evaluate(() => map.theme(true));
  for (const [n, d] of [['cover.png', [...file('cover.png')]], ['海邊的鐘錶匠.epub', [...file('clock.epub')]]]) await p.evaluate(([k, d]) => map.vaultPut(k, d), [n, d]);
  await p.evaluate((items) => map.putPage('讀書.forma', '讀書', items), s.items); await p.evaluate(() => map.openPath('讀書.forma')); await p.waitForTimeout(700);
  await p.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  raw[name] = (await p.screenshot()).toString('base64'); await p.close();
}
const C = { yellow: '255,200,0', green: '50,170,90', blue: '50,130,240', pink: '235,100,170', purple: '150,100,230', orange: '255,140,0' };
const css = `*{box-sizing:border-box}body{margin:0}.f{display:inline-block;padding:18px;background:#f1f1ee;font:14px/1.5 ${FONT};color:#222}.win{background:#fff;border:1px solid #d0d0d0;border-radius:12px;overflow:hidden;position:relative}.r{display:flex}.gap{gap:20px;align-items:flex-start}h3{margin:0 0 8px 2px;font-size:15px;font-weight:600}
.tabs{height:38px;background:#f3f3f3;border-bottom:1px solid #ddd;display:flex;align-items:flex-end;padding-left:10px}.tab{background:#fff;border:1px solid #ddd;border-bottom:0;border-radius:8px 8px 0 0;padding:6px 16px;font-size:13px}
.bar{height:42px;display:flex;align-items:center;gap:16px;padding:0 16px;border-bottom:1px solid #eee;font-size:13.5px;color:#444}.sp{flex:1}.foot{height:40px;display:flex;align-items:center;justify-content:center;gap:22px;color:#666;font-size:13px}
.pop{position:absolute;display:flex;align-items:center;gap:9px;background:#fff;border:1px solid #d4d4d4;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.16);padding:7px 11px;font-size:13px}.pop i{width:20px;height:20px;border-radius:50%;display:block}.pop i.on{box-shadow:0 0 0 2px #fff,0 0 0 4px #555}.pop s{width:1px;height:20px;background:#ddd}
.list{width:300px;border-right:1px solid #e3e3e3;background:#fafafa;font-size:13px}.seg{display:flex;gap:4px;padding:10px 12px}.seg span{padding:4px 12px;border-radius:7px;color:#666}.seg .on{background:#e6e6e6;color:#222;font-weight:600}.list h4{margin:10px 14px 4px;font-size:12px;color:#888;font-weight:500}.it{margin:0 10px 8px;padding:8px 10px;border-radius:8px;background:#fff;border:1px solid #e6e6e6;border-left:4px solid}.it small{color:#888;display:block;margin-top:3px}.it em{font-style:normal;display:block;margin-top:4px;color:#444}.put{margin:12px 10px;padding:8px;text-align:center;border:1px solid #d0d0d0;border-radius:8px;background:#fff}
.ph{width:380px;height:448px;border-radius:26px;border:1px solid #c8c8cf;background:#fff;overflow:hidden}`;
const I = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const L = I('<path d="m15 18-6-6 6-6"/>'), Rt = I('<path d="m9 18 6-6-6-6"/>'), List = I('<path d="M4 6h16M4 12h16M4 18h10"/>'), Find = I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'), Copy = I('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'), Note = I('<path d="M4 4h16v12H9l-5 4z"/>'), Bin = I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>');
const dots = (on) => Object.entries(C).map(([n, c]) => `<i class="${n === on ? 'on' : ''}" style="background:rgba(${c},.55)"></i>`).join('');
const it = (c, t, from, n = '') => `<div class="it" style="border-left-color:rgba(${C[c]},.7)">${t}${n ? `<em>${n}</em>` : ''}<small>${from}</small></div>`;
const head = (t) => `<div class="tabs"><span class="tab">海邊的鐘錶匠</span></div><div class="bar">${List}<span>${t}</span><span class="sp"></span>${Find}<span style="font-size:16px">Aa</span></div>`;
const docs = {
  highlights: `<div class="r gap"><div><h3>1　選一段字，按一個顏色</h3><div class="win" style="width:560px" id="w1">${head('第三章　二十三個鐘')}<div id="a" style="width:480px;height:450px;margin:20px auto 0"></div><div class="foot">${L}<span>36%</span>${Rt}</div></div></div>
   <div><h3>2　按 ☰，看這本書全部的重點</h3><div class="win" style="width:700px" id="w2">${head('第三章　二十三個鐘')}<div class="r"><div class="list"><div class="seg"><span>Contents</span><span class="on">Highlights</span></div><h4>第二章　停住的懷錶</h4>${it('yellow', '那年冬天，一個女孩拿著一只停住的懷錶走進來。', 'phone · yesterday', '她是誰？第五章有答案。')}<h4>第三章　二十三個鐘</h4>${it('green', '修錶要先聽，再看，最後才動手。', 'today')}${it('pink', '「我出生的那一天。」她說。', 'Kindle · Dec 24')}<div class="put">Put all on the space</div></div><div><div id="b" style="width:350px;height:450px;margin:20px 24px 0"></div><div class="foot">${L}<span>36%</span>${Rt}</div></div></div></div></div></div>`,
  'highlights-space': `<div class="r gap"><div><h3>按了 Put all on the space：電腦</h3><div class="win"><img src="data:image/png;base64,${raw.space}" style="width:640px;display:block"></div></div><div><h3>手機上也看得到</h3><div class="ph"><img src="data:image/png;base64,${raw.phone}" style="width:380px;display:block"></div></div></div>`,
};
for (const [n, html] of Object.entries(docs)) {
  const p = await browser.newPage({ viewport: { width: 1360, height: 800 }, deviceScaleFactor: 1.5 }); p.on('pageerror', (e) => console.log(n, String(e)));
  await p.setContent(`<!doctype html><meta charset=utf8><style>${css}</style><div class="f">${html}</div>`);
  if (n === 'highlights') { await p.addScriptTag({ content: file('trial-marks.js').toString() });
    await p.evaluate(async ({ s, C, sel, seld }) => {
      const k = R.open(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))), hl = {};
      for (const [id, win] of [['a', 'w1'], ['b', 'w2']]) {
        const v = new R.Pages(document.getElementById(id), { cols: 1, size: 17 }); await v.show(k.chapter(2)); v.go(0);
        const st = document.createElement('style'); st.textContent = Object.entries(C).map(([n, c]) => `::highlight(${n}){background:rgba(${c},.35)}`).join('') + '::highlight(sel){background:#b5d3f7}'; v.root.append(st);
        const L = M.letters(v.b), mark = (c, text, nth = 0) => { let i = -1; for (let j = 0; j <= nth; j++) i = L.s.indexOf(text, i + 1); const r = M.range(L, [i, i + text.length]); (hl[c] ??= []).push(r); return r; };
        mark('green', '修錶要先聽，再看，最後才動手。'); mark('pink', '「我出生的那一天。」她說。');
        if (id === 'a') { const r = mark('sel', '潮水的聲音比鐘聲慢半拍，他早就習慣了。', 1).getClientRects()[0], w = document.getElementById(win), o = w.getBoundingClientRect(), e = document.createElement('div'); e.className = 'pop'; e.innerHTML = sel; w.append(e); e.style.left = `${Math.min(r.left - o.left, 560 - e.offsetWidth - 14)}px`; e.style.top = `${r.top - o.top - e.offsetHeight - 6}px`; }
      }
      for (const [c, rs] of Object.entries(hl)) CSS.highlights.set(c, new Highlight(...rs));
    }, { s: file('clock.epub').toString('base64'), C, sel: `${dots('')}<s></s>${Note}${Copy}` }); await p.waitForTimeout(200); }
  await p.locator('.f').screenshot({ path: join(OUT, `${n}.png`) }); await p.close();
}
await browser.close();
