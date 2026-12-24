// Draws the pictures in this folder on the real map (smoke/map.ts), with the lines laid over it. Nothing of this is in the app.
// node gen.mjs <obsidian-plugin> <out folder for the raw shots> [names]; the pictures of the document go beside this folder.
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
const [,, SRC, OUT, only] = process.argv;
const DOC = join(dirname(fileURLToPath(import.meta.url)), '..');
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild');
let chromium; try { ({ chromium } = need('playwright')); } catch { ({ chromium } = createRequire('/')('playwright')); }
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(OUT, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch();

const N = (id, title, kids = [], extra = {}) => ({ id, title, kids, extra });
const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, ...(r.length ? { notes: { plain: { content: r.join('\n') } } } : {}) } }; };
const task = (s) => ({ formaTask: { status: s } });
const thesis = (extra = {}, c2 = {}) => ({ ...N('th', 'Thesis', [
  N('c1', 'Chapter 1'), N('c2', 'Chapter 2', [N('c2a', 'Interviews'), N('c2b', 'Survey')], c2), N('c3', 'Chapter 3'), N('c4', 'Chapter 4'),
], extra), x: 60, y: 260 });
const board = { ...N('bd', 'To do', [N('t1', 'Call Mr Lee', [], task('wip')), N('t2', 'Print forms', [], task('backlog')), N('t3', 'Book a room', [], task('done'))], { formaKanban: { open: true } }), x: 620, y: 640 };
const pic = { id: 'pic', title: '', x: 890, y: 300, pic: true };
const RED = '#e05a47', GREY = '#6b7280', BLUE = '#3b82c4', SEL = '#2ebdff';
const items = () => [thesis(), note('n1', 'Smith 2024\n- sample too small\n- good questions', 620, 130), note('n2', 'Lee 2025\n- same method as mine', 900, 150), pic, board];

const scenes = {
  desktop: { w: 1240, h: 850, items: items(), lines: [
    { a: 'c2a', b: 'n1', t: 'questions from here', c: GREY },
    { a: 'n1', b: 'n2', t: 'disagree', c: RED, both: true },
    { a: 'c2b', b: 'pic', c: GREY, sel: true, t: 'where we ask' },
    { a: 'pic', b: 'bd', c: BLUE, t: '' },
  ], nums: [[1, 'c2a', 'n1'], [2, 'n1', 'n2'], [3, 'c2b', 'pic'], [4, 'pic', 'bd']] },
  dot: { w: 860, h: 330, clipY: 70, items: [thesis(), note('n1', 'Smith 2024\n- sample too small\n- good questions', 620, 130), note('n2', 'Loose note', 640, 300)], pick: ['c2b'], lines: [{ a: 'c2b', b: 'n1', c: SEL, pull: true }], dot: 'c2b', lit: 'n1' },
  menu: { w: 860, h: 330, clipY: 70, items: [thesis(), note('n1', 'Smith 2024\n- sample too small\n- good questions', 620, 130), note('n2', 'Loose note', 640, 300)], pick: ['c2b'], lines: [], menu: 'c2b' },
  open: { w: 860, h: 330, clipY: 70, items: [thesis(), note('n1', 'Smith 2024\n- sample too small\n- good questions', 620, 130), note('n2', 'Lee 2025\n- same method', 640, 300)], lines: [{ a: 'c2a', b: 'n1', t: 'questions', c: GREY }, { a: 'c2b', b: 'n2', t: '', c: GREY }] },
  foldgone: { w: 860, h: 330, clipY: 70, items: [thesis({}, { branch: 'folded' }), note('n1', 'Smith 2024\n- sample too small\n- good questions', 620, 130), note('n2', 'Lee 2025\n- same method', 640, 300)], lines: [] },
  foldup: { w: 860, h: 330, clipY: 70, items: [thesis({}, { branch: 'folded' }), note('n1', 'Smith 2024\n- sample too small\n- good questions', 620, 130), note('n2', 'Lee 2025\n- same method', 640, 300)], lines: [{ a: 'c2', b: 'n1', c: GREY, t: 'questions', dash: true }, { a: 'c2', b: 'n2', c: GREY, t: '', dash: true }] },
  phonepick: { mobile: true, items: [{ ...N('th', 'Thesis', [N('c1', 'Chapter 1'), N('c2', 'Chapter 2'), N('c3', 'Chapter 3')]), x: 40, y: 200 }, note('n1', 'Smith 2024\n- sample too small', 215, 370), note('n2', 'Lee 2025\n- same method', 90, 560)], pick: ['c2'], lines: [], bar: true },
  phone: { mobile: true, items: [{ ...N('th', 'Thesis', [N('c1', 'Chapter 1'), N('c2', 'Chapter 2'), N('c3', 'Chapter 3')]), x: 40, y: 200 }, note('n1', 'Smith 2024\n- sample too small', 215, 370), note('n2', 'Lee 2025\n- same method', 90, 560)], lines: [{ a: 'c2', b: 'n1', c: GREY, t: 'questions', sel: true, pill: true }] },
};

for (const [name, s] of Object.entries(scenes)) {
  if (only && !only.split(',').includes(name)) continue;
  const page = await browser.newPage(s.mobile ? { viewport: { width: 411, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h + (s.clipY ?? 0) + 40 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await page.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await page.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await page.waitForFunction(() => 'map' in window); await page.evaluate(() => map.ready());
  await page.addStyleTag({ content: '.nochrome{visibility:hidden!important} *{font-family:Inter,"Noto Sans CJK SC",sans-serif!important}' });
  await page.evaluate(() => map.theme(true));
  // A small sketch of a street map, made here.
  const png = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#e9efe3'; g.fillRect(0, 0, 400, 240); g.strokeStyle = '#fff'; g.lineWidth = 18; for (const [x, y, X, Y] of [[0, 70, 400, 110], [0, 190, 400, 170], [110, 0, 90, 240], [280, 0, 310, 240]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); } g.fillStyle = '#b9d3a7'; g.fillRect(125, 120, 140, 45); g.fillStyle = '#d6503f'; for (const [x, y] of [[100, 85], [292, 100], [200, 182]]) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); } return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r))).arrayBuffer())]; });
  await page.evaluate((p) => map.vaultPut('Attachments/sites.png', p), png);
  const list = s.items.map((i) => (i.pic ? { id: i.id, title: '![[sites.png]]', x: i.x, y: i.y, extra: { formaFile: { width: 170, height: 102 } } } : i));
  await page.evaluate((l) => map.putPage('Thesis plan.forma', 'Thesis plan', l), list);
  await page.evaluate(() => map.openPath('Thesis plan.forma'));
  await page.waitForTimeout(700);
  await page.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  const missing = await page.evaluate((s) => {
    const NS = 'http://www.w3.org/2000/svg';
    const first = document.querySelector('g[data-id]'), world = first.parentNode, inv = world.getScreenCTM().inverse();
    const el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; return e; };
    const boxOf = (id) => { const g = document.querySelector(`g[data-id="${id}"]`); if (!g) throw new Error('no ' + id); const r = (g.querySelector('rect') ?? g).getBoundingClientRect(); const p = new DOMPoint(r.left, r.top).matrixTransform(inv), q = new DOMPoint(r.right, r.bottom).matrixTransform(inv); return { x: p.x, y: p.y, X: q.x, Y: q.y }; };
    const all = [...document.querySelectorAll('g[data-id]')].map((g) => ({ id: g.dataset.id, r: boxOf(g.dataset.id) }));
    const under = el('g', {}), over = el('g', {}); world.insertBefore(under, first); world.append(over);
    // The side of each end: the pair with the shortest curve that passes over the fewest things.
    const ends = [], G = 5, sides = (r) => [[r.X + G, (r.y + r.Y) / 2, 1, 0], [r.x - G, (r.y + r.Y) / 2, -1, 0], [(r.x + r.X) / 2, r.y - G, 0, -1], [(r.x + r.X) / 2, r.Y + G, 0, 1]];
    const at = (c, t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * c[0][i] + 3 * u * u * t * c[1][i] + 3 * u * t * t * c[2][i] + t * t * t * c[3][i]); };
    const curve = (a, b) => { let best = null; for (const p of sides(a.r)) for (const q of sides(b.r)) { const d = Math.max(24, Math.hypot(p[0] - q[0], p[1] - q[1]) * 0.4); const c = [[p[0], p[1]], [p[0] + p[2] * d, p[1] + p[3] * d], [q[0] + q[2] * d, q[1] + q[3] * d], [q[0], q[1]]]; let len = 0, hits = new Set(), o = c[0]; for (let i = 1; i <= 24; i++) { const n = at(c, i / 24); len += Math.hypot(n[0] - o[0], n[1] - o[1]); o = n; for (const k of all) if (n[0] > k.r.x && n[0] < k.r.X && n[1] > k.r.y && n[1] < k.r.Y) hits.add(k.id); } const used = (e) => ends.some((u) => Math.hypot(u[0] - e[0], u[1] - e[1]) < 12); const score = len + hits.size * 200 + (len - Math.hypot(p[0] - q[0], p[1] - q[1])) * 2 + (used(p) ? 120 : 0) + (used(q) ? 120 : 0); if (!best || score < best.score) best = { c, score }; } ends.push(best.c[0], best.c[3]); return best.c; };
    const head = (g, tip, from, c) => { const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]), L = 10; for (const s of [1, -1]) g.append(el('path', { d: `M${tip[0]} ${tip[1]} L${tip[0] - L * Math.cos(a + s * 0.45)} ${tip[1] - L * Math.sin(a + s * 0.45)}`, stroke: c, 'stroke-width': 2, 'stroke-linecap': 'round' })); };
    const words = (g, x, y, t, o = {}) => g.append(el('text', { x, y, 'font-family': 'Inter, sans-serif', 'font-size': o.s ?? 12, 'font-weight': o.w ?? 500, fill: o.f ?? '#444', 'text-anchor': o.a ?? 'middle' }, t));
    const mids = {};
    for (const l of s.lines) {
      const a = all.find((k) => k.id === l.a), z = all.find((k) => k.id === l.b), c = curve(a, z), m = at(c, 0.5); if (l.pull) { const x = (a.r.x + a.r.X) / 2, y = a.r.Y + 9; c[0] = [x, y]; c[1] = [x + 10, y + 70]; c[2] = [c[3][0] - 150, c[3][1]]; } mids[l.a + l.b] = at(c, 0.72);
      const d = `M${c[0]} C${c[1]} ${c[2]} ${c[3]}`;
      if (l.sel) under.append(el('path', { d, fill: 'none', stroke: '#2ebdff', 'stroke-width': 7, 'stroke-opacity': 0.3, 'stroke-linecap': 'round' }));
      under.append(el('path', { d, fill: 'none', stroke: l.c, 'stroke-width': 2, 'stroke-linecap': 'round', ...(l.dash ? { 'stroke-dasharray': '2 6' } : l.pull ? { 'stroke-dasharray': '7 5' } : {}) }));
      head(under, c[3], at(c, 0.93), l.c); if (l.both) head(under, c[0], at(c, 0.07), l.c);
      if (l.t) { const w = l.t.length * 6.3 + 14; under.append(el('rect', { x: m[0] - w / 2, y: m[1] - 10, width: w, height: 20, rx: 6, fill: '#fff' })); words(under, m[0], m[1] + 4, l.t, { f: l.c }); }
      if (l.sel) for (const p of [c[0], c[3]]) over.append(el('circle', { cx: p[0], cy: p[1], r: s.mobile ? 8 : 5, fill: '#fff', stroke: '#2ebdff', 'stroke-width': 2 }));
      if (l.pull) { const [x, y] = c[3]; over.append(el('path', { d: `M${x + 4} ${y + 2} l0 17 l4.2 -4 l3 6.6 l2.8 -1.2 l-3 -6.5 l5.8 -0.2 z`, fill: '#111', stroke: '#fff', 'stroke-width': 1 })); }
      if (l.pill) over.append(Object.assign(el('g', { id: 'pill-at', transform: `translate(${m[0]} ${m[1]})` })));
    }
    for (const id of s.pick ?? []) { const r = boxOf(id); over.append(el('rect', { x: r.x - 2, y: r.y - 2, width: r.X - r.x + 4, height: r.Y - r.y + 4, rx: 7, fill: 'none', stroke: '#2ebdff', 'stroke-width': 2.2 })); }
    if (s.lit) { const r = boxOf(s.lit); over.append(el('rect', { x: r.x - 4, y: r.y - 4, width: r.X - r.x + 8, height: r.Y - r.y + 8, rx: 9, fill: '#2ebdff', 'fill-opacity': 0.12, stroke: '#2ebdff', 'stroke-width': 2.4 })); }
    if (s.dot) { const r = boxOf(s.dot); over.append(el('circle', { cx: (r.x + r.X) / 2, cy: r.Y + 9, r: 5.5, fill: '#2ebdff', stroke: '#fff', 'stroke-width': 1.5 })); }
    for (const [n, a, z] of s.nums ?? []) { const [x, y] = mids[a + z]; over.append(el('circle', { cx: x, cy: y - 18, r: 11, fill: '#b0195c' })); words(over, x, y - 13.5, String(n), { f: '#fff', s: 13, w: 700 }); }
    const div = (css, html) => { const e = document.createElement('div'); e.style.cssText = `position:fixed;z-index:9999;font:14px Inter;color:#222;${css}`; e.innerHTML = html; document.body.append(e); return e; };
    if (s.menu) { const r = document.querySelector(`g[data-id="${s.menu}"] rect`).getBoundingClientRect(); div(`left:${r.right + 6}px;top:${r.top - 62}px;background:#fff;border:1px solid #d8d8dc;border-radius:9px;box-shadow:0 6px 22px rgba(0,0,0,.16);padding:5px;width:190px;font-size:13px`, ['Add link…', 'Copy link', '<b>Connect to…</b>', 'Copy as outline', 'Move to…'].map((t) => `<div style="padding:5px 12px;border-radius:5px;${t.includes('Connect') ? 'background:#e8f6fe' : ''}">${t}</div>`).join('')); }
    if (s.bar) div('left:12px;right:12px;top:70px;background:#222;color:#fff;border-radius:24px;height:48px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font-size:15px', '<span>Tap what to connect to</span><b>Cancel</b>');
    const at0 = document.getElementById('pill-at'); if (at0) { const m = at0.getScreenCTM(); div(`left:50%;transform:translateX(-50%);top:${m.f + 165}px;background:#222;color:#fff;border-radius:24px;height:48px;display:flex;gap:18px;align-items:center;padding:0 18px;font-size:15px;white-space:nowrap`, ['Text', 'Arrow', 'Colour', 'Remove', '⋮'].map((t) => `<span>${t}</span>`).join('')); }
    return null;
  }, s);
  if (missing) console.log(name, missing);
  const vp = page.viewportSize(), cy = s.clipY ?? 0;
  await page.screenshot({ path: join(OUT, name + '.png'), clip: { x: 0, y: cy, width: vp.width, height: s.mobile ? vp.height : s.h } });
  await page.close();
}

const shot = (n, w) => `<img src="data:image/png;base64,${readFileSync(join(OUT, n + '.png')).toString('base64')}" style="width:${w}px;display:block">`;
const css = '*{box-sizing:border-box}body{margin:0;background:#f4f4f2;font:15px/1.55 Inter,"Noto Sans CJK SC",sans-serif;color:#222}.f{display:inline-block;padding:18px;background:#f4f4f2}.p{background:#fff;border:1px solid #dcdcdc;border-radius:12px;overflow:hidden}.r{display:flex;gap:18px;align-items:flex-start}.c{margin:10px 4px 0;max-width:1240px}.c b{color:#b0195c}h3{margin:0 0 8px 4px;font-size:16px}.ph{border-radius:28px;border:1px solid #cfcfd6;overflow:hidden;background:#fff}';
const num = (n, t) => `<b>${n}</b> ${t}　`;
const docs = {
  desktop: `<div class="p">${shot('desktop', 1240)}</div><div class="c">${num(1, 'Node 连到 note box，线上写字')}${num(2, '两头都有箭头，换了颜色')}${num(3, '选中的线：两头的圆点可以拖去接别的东西')}${num(4, '图片连到看板')}</div>`,
  'choice-start': `<div class="r"><div><h3>A　选中后下面有一个小圆点，按住它拖过去（右键也可以）</h3><div class="p">${shot('dot', 780)}</div></div><div><h3>B　没有圆点：右键 → Connect to…，再点对方</h3><div class="p">${shot('menu', 780)}</div></div></div>`,
  'choice-fold': `<div class="r"><div><h3>折起之前</h3><div class="p">${shot('open', 600)}</div></div><div><h3>A　线接到折起的 Chapter 2，变虚线</h3><div class="p">${shot('foldup', 600)}</div></div><div><h3>B　线一起藏起</h3><div class="p">${shot('foldgone', 600)}</div></div></div>`,
  phone: `<div class="r"><div><h3>1　⋮ → Connect to…，再点对方</h3><div class="ph">${shot('phonepick', 390)}</div></div><div><h3>2　点一下线，出来它的菜单</h3><div class="ph">${shot('phone', 390)}</div></div></div>`,
};
for (const [n, h] of Object.entries(docs)) {
  const page = await browser.newPage({ viewport: { width: 1960, height: 1200 }, deviceScaleFactor: 1.5 });
  await page.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`);
  await page.locator('.f').screenshot({ path: join(DOC, n + '.png') }); await page.close();
}
await browser.close();
