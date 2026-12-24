// Draws the pictures in this folder: the real map (smoke/map.ts), moved, zoomed and hidden as a step of a Pitch would be, with the planned bar laid over it.
// node gen.mjs <obsidian-plugin, after npm ci> <folder with the Noto Sans SC .woff2 files (npm @fontsource/noto-sans-sc)> <out folder>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [,, SRC, FONTS, OUT] = process.argv;
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild'); const { chromium } = need('playwright');
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(join(OUT, 'raw'), { recursive: true });
// The page of the smoke test, with its map screen in reach of this script (window.sc).
const open = { name: 'open', setup(x) { x.onLoad({ filter: /smoke[\\/]map\.ts$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8') + '\n;(window as any).sc = sc;', loader: 'ts' })); } };
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, plugins: [open], logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});

// Two made-up spaces: a mind map, and a page with one of each thing.
const putMap = () => {
  let n = 0; const N = (title, ...kids) => ({ id: title.replace(/\W+/g, '-').toLowerCase() + '~' + n++, title, kids });
  map.putTree('Talk.forma', [
    N('Before you go', N('Papers', N('Passport'), N('Insurance'), N('Train pass')), N('Money', N('Cash for small shops'), N('One card without fees')), N('Packing', N('Rain jacket'), N('Power plug'), N('Good shoes'))),
    N('Tokyo', N('Old town', N('Asakusa early'), N('Boat to Odaiba')), N('Museums', N('Ueno park'), N('Book teamLab ahead')), N('Food', N('Ramen in Shinjuku'), N('Fish market breakfast'))),
    N('Kyoto', N('Temples', N('Fushimi Inari at 7:00'), N('Kinkaku-ji'), N('Ryoan-ji garden')), N('Walks', N('Philosopher\'s Path'), N('Arashiyama bamboo'), N('Gion at night')), N('Food', N('Nishiki market'), N('Tofu lunch')), N('Day trip to Nara', N('Deer park'), N('Todai-ji'))),
    N('Osaka', N('Dotonbori', N('Street food evening')), N('Castle'), N('Day trip to Kobe')),
    N('What I would do again', N('Fewer cities, more days'), N('Send luggage ahead'), N('Start early, rest at noon')),
  ]);
};
const putPage = () => {
  const c = document.createElement('canvas'); c.width = 960; c.height = 640; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 640); sky.addColorStop(0, '#ffd9b0'); sky.addColorStop(1, '#f7a48b'); g.fillStyle = sky; g.fillRect(0, 0, 960, 640);
  g.fillStyle = '#fff3d6'; g.beginPath(); g.arc(690, 190, 62, 0, 7); g.fill();
  for (const [y, col, k] of [[430, '#a86a72', 90], [500, '#7a4a60', 60], [570, '#45304a', 40]]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, 640); for (let x = 0; x <= 960; x += 8) g.lineTo(x, y + Math.sin(x / 130 + y) * k * 0.6 - Math.max(0, k * 1.6 - Math.abs(x - 380 - y / 3) * 0.45)); g.lineTo(960, 640); g.fill(); }
  map.vaultPut('evening.png', Array.from(atob(c.toDataURL('image/png').split(',')[1]), (x) => x.charCodeAt(0)));
  const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, notes: { plain: { content: r.join('\n') } } } }; };
  const T = (title, status) => ({ id: title, title, extra: { formaTask: { status } } });
  map.putPage('Japan.forma', 'Japan, what we learned', [
    note('n1', 'What we wanted\n- see fewer places, longer\n- eat where people who live there eat\n- walk every day', 160, 190),
    { id: 'fr', title: 'Getting around', x: 30, y: 370, extra: { formaFrame: { width: 560, height: 230 } } },
    { id: 'rail', title: 'Train pass', x: 60, y: 460, kids: [{ id: 'r1', title: 'Pays off after two long rides' }, { id: 'r2', title: 'Seats are free to book' }] },
    note('n2', 'Luggage\nSend it ahead by post, it arrives the next morning.', 380, 545),
    { id: 'pic', title: '![[evening.png|360x240]]', x: 640, y: 190, extra: { formaFile: {} } },
    { id: 'bd', title: 'Next time', x: 1400, y: 260, extra: { formaKanban: { open: true, grouping: 'none' } }, kids: [T('Hokkaido in winter', 'backlog'), T('Learn 50 words', 'wip'), T('Ask Yuki about ryokan', 'wip'), T('Renew passport', 'done')] },
  ]);
};

async function space({ phone, page }) {
  const p = await browser.newPage(phone ? { viewport: { width: 390, height: 750 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('page error', String(e)));
  await p.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await p.goto(pathToFileURL(join(b, 'map.html')).href + (phone ? '?mobile' : ''));
  await p.waitForFunction(() => 'map' in window); await p.evaluate(() => map.ready());
  await p.addStyleTag({ content: '.nochrome{visibility:hidden!important} *{font-family:Inter,SC,sans-serif!important}' });
  await p.evaluate(() => map.theme(true));
  await p.evaluate(page ? putPage : putMap); await p.evaluate((x) => map.openPath(x), page ? 'Japan.forma' : 'Talk.forma');
  await p.waitForTimeout(700);
  await p.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  return p;
}
// One step on the mind map. top: the Node of the step (its id starts so); level: folded below this level; fold: folded besides;
// hide: titles right under it that are not shown yet; right: every branch on the right.
const branch = (p, o) => p.evaluate(async ({ top, level, fold = [], hide = [], right, pad, max = 3 }) => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), kids = (t) => t.children?.attached ?? [];
  const root = sc.host.doc.sheets[0].rootTopic; root.title = 'Two weeks in Japan'; if (right) root.structureClass = 'org.xmind.ui.logic.right';
  const at = (s, t = root) => t.id.startsWith(s) ? t : kids(t).map((c) => at(s, c)).find(Boolean);
  const t = top ? at(top) : root;
  const under = (x, d = 0) => kids(x).forEach((c) => { if (level !== undefined && d + 1 >= level && kids(c).length) c.branch = 'folded'; under(c, d + 1); });
  under(t); fold.forEach((f) => { at(f).branch = 'folded'; });
  sc.render(); await wait(200); if (top) sc.where.go(t.id);
  sc.host.selectedIds = []; sc.render(); await wait(400);
  const all = new Set(), shown = new Set();
  const add = (x, gone, d) => { all.add(x.id); if (!gone) shown.add(x.id); kids(x).forEach((c) => add(c, gone || (d === 0 && hide.includes(c.title)), d + 1)); }; add(t, false, 0);
  const set = sc.boxes.filter((q) => all.has(q.id));
  const x0 = Math.min(...set.map((q) => q.x)), x1 = Math.max(...set.map((q) => q.x + q.w + (at(q.id).branch === 'folded' && q.side > 0 ? 28 : 0))), y0 = Math.min(...set.map((q) => q.y)), y1 = Math.max(...set.map((q) => q.y + q.h));
  const s = Math.min(max, (innerWidth - 2 * pad[0]) / (x1 - x0), (innerHeight - 2 * pad[1]) / (y1 - y0));
  sc.viewport.jumpTo({ scale: s, tx: innerWidth / 2 - (x0 + x1) / 2 * s, ty: innerHeight / 2 - (y0 + y1) / 2 * s }); sc.render(); await wait(300);
  document.querySelectorAll('g[data-id], path[data-id]').forEach((g) => { if (!shown.has(g.dataset.id) || (g.tagName === 'path' && g.dataset.id === t.id)) g.style.opacity = 0; });
  return Math.round(13 * s);
}, o);
// One step on the page: these things, and nothing that changes them.
const things = (p, o) => p.evaluate(async ({ ids, pad, max = 3 }) => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const kids = sc.host.doc.sheets[0].rootTopic.children; if (!ids.includes('fr')) kids.detached = kids.detached.filter((t) => t.id !== 'fr');
  sc.host.selectedIds = []; sc.render(); await wait(400);
  const set = sc.boxes.filter((q) => ids.includes(q.id)), more = ids.includes('fr') ? 16 : 0;
  const x0 = Math.min(...set.map((q) => q.x)) - more, x1 = Math.max(...set.map((q) => q.x + q.w)) + more, y0 = Math.min(...set.map((q) => q.y)) - more * 3, y1 = Math.max(...set.map((q) => q.y + q.h)) + more;
  const s = Math.min(max, (innerWidth - 2 * pad[0]) / (x1 - x0), (innerHeight - 2 * pad[1]) / (y1 - y0));
  sc.viewport.jumpTo({ scale: s, tx: innerWidth / 2 - (x0 + x1) / 2 * s, ty: innerHeight / 2 - (y0 + y1) / 2 * s }); sc.render(); await wait(700);
  document.querySelectorAll('g[data-id], path[data-id]').forEach((g) => { if (!ids.includes(g.dataset.id) && !g.parentElement.closest('g[data-id]')) g.style.opacity = 0; });
  for (const e of document.querySelectorAll('g[data-id="bd"] *')) if (!e.children.length && ['+', '⋯', '…', '···'].includes(e.textContent.trim())) e.style.visibility = 'hidden'; else if (/^Display/.test(e.textContent.trim()) && e.textContent.trim().length < 12) e.style.visibility = 'hidden';
  return Math.round(13 * s);
}, o);
// The planned bar: the path, the count, one by one, close.
const bar = (p, { path, at, of, one, phone }) => p.evaluate(({ path, at, of, one, phone }) => {
  const k = phone ? 44 : 34, d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:14px Inter,SC,sans-serif;color:#555;z-index:99';
  const key = (x, w = k + 4, on = false) => `<span style="width:${w}px;height:${k}px;display:flex;align-items:center;justify-content:center;font-size:18px;${on ? 'color:#1677c8;background:#e8f2fb;border-radius:22px' : ''}">${x}</span>`;
  const list = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 4H16M6.5 9H16"/><path d="M6.5 14H16" stroke-dasharray="1.5 3"/><path d="M2 4h.6M2 9h.6M2 14h.6"/></svg>';
  d.innerHTML = `<div style="position:absolute;left:${phone ? 16 : 24}px;top:${phone ? 16 : 20}px;line-height:${k - 8}px">${path.map((x, i) => (i === path.length - 1 ? `<b style="color:#222;font-weight:600">${x}</b>` : x)).join(' › ')}</div>
  <div style="position:absolute;right:${phone ? 8 : 20}px;top:${phone ? 10 : 16}px">${key('✕', k)}</div>
  <div style="position:absolute;left:50%;bottom:${phone ? 18 : 20}px;transform:translateX(-50%);display:flex;align-items:center;background:#fff;border:1px solid #ddd;border-radius:24px;padding:0 4px;box-shadow:0 2px 10px rgba(0,0,0,.1)">${key('‹')}<span style="min-width:64px;text-align:center">${at} / ${of}</span>${key('›')}<span style="width:1px;height:20px;background:#ddd;margin:0 4px"></span>${key(list, k + 4, one)}</div>`;
  document.body.appendChild(d);
}, { path, at, of, one, phone });

const T = 'Two weeks in Japan', J = 'Japan, what we learned', desk = [70, 72], hand = [16, 78];
const shots = {
  all: { o: { pad: desk, level: 1, max: 2.4 }, bar: { path: [T], at: 1, of: 6 } },
  kyoto: { o: { pad: desk, top: 'kyoto' }, bar: { path: [T, 'Kyoto'], at: 4, of: 6 } },
  one: { o: { pad: desk, top: 'kyoto', hide: ['Food', 'Day trip to Nara'] }, bar: { path: [T, 'Kyoto'], at: 4, of: 6, one: true } },
  fold: { o: { pad: desk, top: 'kyoto', fold: ['day-trip-to-nara'] }, bar: { path: [T, 'Kyoto'], at: 4, of: 6 } },
  osaka: { o: { pad: desk, top: 'osaka' }, bar: { path: [T, 'Osaka'], at: 5, of: 6 } },
  whole: { o: { pad: [40, 30] } },
  note: { page: true, o: { pad: desk, ids: ['n1'] }, bar: { path: [J], at: 2, of: 5 } },
  frame: { page: true, o: { pad: desk, ids: ['fr', 'rail', 'r1', 'r2', 'n2'] }, bar: { path: [J, 'Getting around'], at: 4, of: 5 } },
  pic: { page: true, o: { pad: desk, ids: ['pic'] }, bar: { path: [J], at: 3, of: 5 } },
  board: { page: true, o: { pad: desk, ids: ['bd'] }, bar: { path: [J, 'Next time'], at: 5, of: 5 } },
  p1: { phone: true, o: { pad: hand, level: 1, right: true }, bar: { path: [T], at: 1, of: 17 } },
  p2: { phone: true, o: { pad: hand, top: 'kyoto', level: 1 }, bar: { path: ['…', 'Kyoto'], at: 10, of: 17 } },
  p3: { phone: true, o: { pad: hand, top: 'temples' }, bar: { path: ['…', 'Kyoto', 'Temples'], at: 11, of: 17 } },
};
await Promise.all(Object.entries(shots).map(async ([k, s]) => {
  const p = await space(s); console.log(k, 'words', await (s.page ? things : branch)(p, s.o), 'px');
  if (s.bar) await bar(p, { ...s.bar, phone: s.phone });
  await p.screenshot({ path: join(OUT, 'raw', `${k}.png`) }); await p.close();
}));

const img = (n) => `data:image/png;base64,${readFileSync(join(OUT, 'raw', `${n}.png`)).toString('base64')}`;
const face = (w) => `@font-face{font-family:SC;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(FONTS, `noto-sans-sc-chinese-simplified-${w}-normal.woff2`)).toString('base64')})}`;
const css = `${face(400)}${face(600)}*{box-sizing:border-box}body{margin:0}.f{display:inline-block;padding:22px;background:#ececea;font:15px/1.5 Inter,SC,sans-serif;color:#222}
.g{display:grid;grid-template-columns:auto auto;gap:22px}.r{display:flex;gap:22px}h3{margin:0 0 8px 2px;font-size:16px;font-weight:600}.d{position:relative;width:760px;height:428px;border-radius:10px;overflow:hidden;background:#fff}.d>img{width:760px;display:block}.ph{width:330px;border-radius:24px;display:block}
.menu{position:absolute;left:470px;top:240px;width:170px;background:#fff;border:1px solid #d5d5da;border-radius:9px;box-shadow:0 8px 26px rgba(0,0,0,.18);padding:6px}.menu div{padding:5px 12px;border-radius:5px}.menu .on{background:#1677c8;color:#fff}`;
const d = (h, n, extra = '') => `<div><h3>${h}</h3><div class="d"><img src="${img(n)}">${extra}</div></div>`, ph = (h, n) => `<div><h3>${h}</h3><img class="ph" src="${img(n)}"></div>`;
const menu = '<div class="menu"><div>Paste</div><div>Add note…</div><div>Boundary here</div><div>Recentre</div><div class="on">Pitch</div></div>';
const docs = {
  desktop: `<div class="g">${d('1. 右键空白处 → Pitch', 'whole', menu)}${d('2. 先看有哪几个主分支', 'all')}${d('3. 然后一段一段放大', 'kyoto')}${d('4. 按了 › 右边的按钮：一项一项出来', 'one')}</div>`,
  fold: `<div class="r">${d('Day trip to Nara 收了起来，写着里面有 2 项', 'fold')}${d('下一步直接到 Osaka', 'osaka')}</div>`,
  things: `<div class="g">${d('笔记框', 'note')}${d('图片', 'pic')}${d('Boundary：整个一起出来，摆法不变', 'frame')}${d('Kanban：整块一步，加和改的按钮都不见了', 'board')}</div>`,
  phone: `<div class="r">${ph('主分支全部排在右边', 'p1')}${ph('字会太小，就先出下一层', 'p2')}${ph('再一项一项走进去', 'p3')}</div>`,
};
for (const [n, h] of Object.entries(docs)) {
  const p = await browser.newPage({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 1.3 });
  await p.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`); await p.evaluate(() => document.fonts.ready);
  await p.locator('.f').screenshot({ path: join(OUT, `${n}.png`) }); await p.close();
}
await browser.close();
