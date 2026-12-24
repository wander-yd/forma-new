// Draws the pictures in this folder on the real map (smoke/map.ts), with the ink and its bar laid over it. Nothing of this is in the app.
// node gen.mjs <obsidian-plugin> <out folder for the raw shots>; the pictures of the document go beside this folder.
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
const [,, SRC, OUT] = process.argv;
const DOC = join(dirname(fileURLToPath(import.meta.url)), '..');
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild');
let chromium; try { ({ chromium } = need('playwright')); } catch { ({ chromium } = createRequire('/')('playwright')); }
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(OUT, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch();

const N = (id, title, kids = []) => ({ id, title, kids });
const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, ...(r.length ? { notes: { plain: { content: r.join('\n') } } } : {}) } }; };
const c1 = (more) => N('c1', 'Chapter 1', more ? [N('m1', 'Background'), N('m2', 'Old studies'), N('m3', 'Gap')] : []);
const thesis = (more = false, x = 60, y = 260) => ({ ...N('th', 'Thesis', [c1(more), N('c2', 'Chapter 2', [N('c2a', 'Interviews'), N('c2b', 'Survey')]), N('c3', 'Chapter 3')]), x, y });
const pic = (x, y) => ({ id: 'pic', title: '', x, y, pic: true });
const RED = '#d6402f', BLUE = '#2f74c0', YEL = '#ffd84d';
// Ink: [kind, thing it is measured from, from its middle x, y, size..., colour, width, highlighter]
const round = (on, c = RED, ex = {}) => ({ k: 'round', on, c, w: 3, ...ex });
const scenes = {
  desktop: { w: 1240, h: 640, items: [thesis(false, 60, 250), note('n1', 'Smith 2024\n- sample too small\n- good questions\n- ask Mei for the data', 640, 130), pic(640, 360)],
    ink: [round('c2b'), { k: 'arrow', on: 'c2b', to: 'pic', c: RED, w: 3 }, { k: 'mark', on: 'n1', c: YEL, w: 17, hl: true, dy: -9 }, { k: 'spot', on: 'pic', c: BLUE, w: 3, dx: -88, dy: -22 }, { k: 'spot', on: 'pic', c: BLUE, w: 3, dx: 64, dy: -12 }, { k: 'tick', on: 'n1', c: BLUE, w: 3, dx: 150, dy: -34 }, { k: 'star', on: 'c3', c: BLUE, w: 3, dx: 0, dy: 34 }], bar: 'desktop' },
  before: { w: 620, h: 370, items: [thesis(false, 40, 170)], ink: [round('c2b'), { k: 'star', on: 'c3', c: BLUE, w: 3, dx: 0, dy: 34 }] },
  follow: { w: 620, h: 370, items: [thesis(true, 40, 170)], ink: [round('c2b'), { k: 'star', on: 'c3', c: BLUE, w: 3, dx: 0, dy: 34 }] },
  stay: { w: 620, h: 370, items: [thesis(true, 40, 170)], inkFrom: 'before' },
  phone: { mobile: true, items: [{ ...N('th', 'Thesis', [N('c1', 'Chapter 1'), N('c2', 'Chapter 2'), N('c3', 'Chapter 3')]), x: 40, y: 200 }, note('n1', 'Smith 2024\n- sample too small', 60, 380), pic(180, 500)], ink: [round('c2'), { k: 'mark', on: 'n1', c: YEL, w: 17, hl: true, dy: 9 }, { k: 'spot', on: 'pic', c: BLUE, w: 3, dx: 45, dy: -9 }], bar: 'phone' },
};
const kept = {};
for (const [name, s] of Object.entries(scenes)) {
  const page = await browser.newPage(s.mobile ? { viewport: { width: 411, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await page.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await page.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await page.waitForFunction(() => 'map' in window); await page.evaluate(() => map.ready());
  await page.addStyleTag({ content: '.nochrome{visibility:hidden!important} *{font-family:Inter,"Noto Sans CJK SC",sans-serif!important}' });
  await page.evaluate(() => map.theme(true));
  // A small sketch of a street map, made here.
  const png = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 520; c.height = 300; const g = c.getContext('2d'); g.scale(1.3, 1.25); g.fillStyle = '#e9efe3'; g.fillRect(0, 0, 400, 240); g.strokeStyle = '#fff'; g.lineWidth = 18; for (const [x, y, X, Y] of [[0, 70, 400, 110], [0, 190, 400, 170], [110, 0, 90, 240], [280, 0, 310, 240]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); } g.fillStyle = '#b9d3a7'; g.fillRect(125, 120, 140, 45); g.fillStyle = '#d6503f'; for (const [x, y] of [[100, 85], [292, 100], [200, 182]]) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); } return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer())]; });
  await page.evaluate((p) => map.vaultPut('Attachments/sites.png', p), png);
  const size = s.mobile ? { width: 190, height: 110 } : { width: 320, height: 185 };
  const list = s.items.map((i) => (i.pic ? { id: i.id, title: `![[sites.png|${size.width}x${size.height}]]`, x: i.x, y: i.y, extra: { formaFile: size } } : i));
  await page.evaluate((l) => map.putPage('Thesis plan.forma', 'Thesis plan', l), list);
  await page.evaluate(() => map.openPath('Thesis plan.forma'));
  await page.waitForTimeout(700);
  await page.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  kept[name] = await page.evaluate(({ s, old }) => {
    const NS = 'http://www.w3.org/2000/svg';
    const first = document.querySelector('g[data-id]'), world = first.parentNode, inv = world.getScreenCTM().inverse();
    const boxOf = (id) => { const g = document.querySelector(`g[data-id="${id}"]`); if (!g) throw new Error('no ' + id); const r = (g.querySelector('rect') ?? g).getBoundingClientRect(); const p = new DOMPoint(r.left, r.top).matrixTransform(inv), q = new DOMPoint(r.right, r.bottom).matrixTransform(inv); return { x: p.x, y: p.y, X: q.x, Y: q.y, cx: (p.x + q.x) / 2, cy: (p.y + q.y) / 2, w: q.x - p.x, h: q.y - p.y }; };
    const wob = (i, a = 1.3) => Math.sin(i * 0.9) * a + Math.sin(i * 2.3 + 1) * a * 0.4;
    const smooth = (p) => { let d = `M${p[0][0]} ${p[0][1]}`; for (let i = 1; i < p.length - 1; i++) d += ` Q${p[i][0]} ${p[i][1]} ${(p[i][0] + p[i + 1][0]) / 2} ${(p[i][1] + p[i + 1][1]) / 2}`; const e = p[p.length - 1]; return `${d} L${e[0]} ${e[1]}`; };
    const ellipse = (cx, cy, rx, ry) => { const p = []; for (let i = 0; i <= 30; i++) { const a = -2.2 + (i / 30) * 6.75, g = 1 + i * 0.004; p.push([cx + Math.cos(a) * rx * g + wob(i), cy + Math.sin(a) * ry * g + wob(i + 5)]); } return smooth(p); };
    const line = (x, y, X, Y, a = 1.3, bow = 0) => { const p = [], n = 14, L = Math.hypot(X - x, Y - y); for (let i = 0; i <= n; i++) { const t = i / n, o = Math.sin(t * Math.PI) * bow + (i && i < n ? wob(i, a) : 0); p.push([x + (X - x) * t - ((Y - y) / L) * o, y + (Y - y) * t + ((X - x) / L) * o]); } return smooth(p); };
    const draw = (i) => {
      const r = boxOf(i.on), x = r.cx + (i.dx ?? 0), y = r.cy + (i.dy ?? 0);
      if (i.k === 'round') return [ellipse(x, y, r.w / 2 + 14, r.h / 2 + 11)];
      if (i.k === 'spot') return [ellipse(x, y, 21, 19)];
      if (i.k === 'mark') return [line(r.x + 14, y, r.X - 30, y + 1, 0.6)];
      if (i.k === 'tick') return [line(x - 9, y, x - 2, y + 9, 0.4), line(x - 2, y + 9, x + 15, y - 14, 0.5)];
      if (i.k === 'star') { const p = []; for (let k = 0; k <= 5; k++) { const a = -Math.PI / 2 + k * ((4 * Math.PI) / 5); p.push([x + Math.cos(a) * 14 + wob(k, 0.8), y + Math.sin(a) * 14]); } return [`M${p.map((q) => q.join(' ')).join(' L')}`]; }
      if (i.k === 'arrow') { const z = boxOf(i.to), X = z.x - 10, Y = z.cy, sx = r.X + 24, sy = r.cy + 6; return [line(sx, sy, X, Y, 1.4, 26), line(X - 17, Y - 9, X, Y, 0.3), line(X - 13, Y + 14, X, Y, 0.3)]; }
      return [];
    };
    const ink = old ?? s.ink.map((i) => ({ d: draw(i), c: i.c, w: i.w, hl: i.hl }));
    for (const i of ink) for (const d of i.d) { const e = document.createElementNS(NS, 'path'); for (const [k, v] of Object.entries({ d, fill: 'none', stroke: i.c, 'stroke-width': i.w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': i.hl ? 0.45 : 1 })) e.setAttribute(k, v); world.append(e); }
    const I = (p, on, col) => `<span style="width:${s.mobile ? 44 : 34}px;height:${s.mobile ? 44 : 34}px;border-radius:9px;display:grid;place-items:center;${on ? 'background:#dcefff' : ''}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${col ?? '#333'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg></span>`;
    const pen = '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z"/>', hl = '<path d="M9 15l-3 3v2h5l1-2M9 15l3 3 8-8-4-5z"/>', er = '<path d="M7 20h13M5 14l8-9 7 6-8 9H8z"/>', un = '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>';
    const dot = (c, on, r = 16) => `<span style="width:${s.mobile ? 34 : 28}px;display:grid;place-items:center"><span style="width:${r}px;height:${r}px;border-radius:50%;background:${c};${on ? 'outline:2px solid #2ebdff;outline-offset:2px' : ''}"></span></span>`;
    const sep = '<span style="width:1px;height:22px;background:#ddd;margin:0 6px"></span>';
    if (s.bar) {
      const e = document.createElement('div');
      e.style.cssText = `position:fixed;z-index:9999;left:50%;transform:translateX(-50%);${s.mobile ? 'bottom:28px' : 'top:14px'};background:#fff;border:1px solid #ddd;border-radius:14px;box-shadow:0 4px 18px rgba(0,0,0,.18);padding:5px 8px;display:flex;align-items:center;font:14px Inter;color:#222;white-space:nowrap`;
      const done = '<b style="padding:0 10px;color:#1a7fc4">Done</b>';
      e.innerHTML = s.mobile ? I(pen, true) + I(hl) + I(er) + sep + dot('#d6402f', true, 20) + sep + I(un) + sep + done
        : I(pen, true) + I(hl) + I(er) + sep + dot('#222') + dot('#d6402f', true) + dot('#2f74c0') + dot('#3a9a5b') + dot('#e08a1e') + dot('#8a56c2') + sep + dot('#555', false, 5) + dot('#555', true, 9) + dot('#555', false, 14) + sep + done;
      document.body.append(e);
    }
    return ink;
  }, { s, old: s.inkFrom ? kept[s.inkFrom] : null });
  await page.screenshot({ path: join(OUT, name + '.png') });
  await page.close();
}
const shot = (n, w) => `<img src="data:image/png;base64,${readFileSync(join(OUT, n + '.png')).toString('base64')}" style="width:${w}px;display:block">`;
const css = '*{box-sizing:border-box}body{margin:0;background:#f4f4f2;font:15px/1.55 Inter,"Noto Sans CJK SC",sans-serif;color:#222}.f{display:inline-block;padding:18px;background:#f4f4f2}.p{background:#fff;border:1px solid #dcdcdc;border-radius:12px;overflow:hidden}.r{display:flex;gap:18px;align-items:flex-start}h3{margin:0 0 8px 4px;font-size:16px}.ph{border-radius:28px;border:1px solid #cfcfd6;overflow:hidden;background:#fff;display:inline-block}';
const docs = {
  desktop: `<div class="p">${shot('desktop', 1240)}</div>`,
  'choice-follow': `<div class="r"><div><h3>画的时候</h3><div class="p">${shot('before', 600)}</div></div><div><h3>A　Chapter 1 多了三个 Node：画的跟着走</h3><div class="p">${shot('follow', 600)}</div></div><div><h3>B　同样情况：画的留在原地</h3><div class="p">${shot('stay', 600)}</div></div></div>`,
  phone: `<div class="ph">${shot('phone', 390)}</div>`,
  'follow-a': `<div class="p">${shot('follow', 600)}</div>`, 'follow-b': `<div class="p">${shot('stay', 600)}</div>`,
};
for (const [n, h] of Object.entries(docs)) {
  const page = await browser.newPage({ viewport: { width: 1960, height: 1200 }, deviceScaleFactor: 1.5 });
  await page.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`);
  await page.locator('.f').screenshot({ path: join(n.startsWith('follow') ? OUT : DOC, n + (n.startsWith('follow') ? '-card' : '') + '.png') }); await page.close();
}
await browser.close();
