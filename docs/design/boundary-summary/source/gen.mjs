// Draws the pictures in this folder on the real map (smoke/map.ts), with the frames and brackets laid over it.
// node gen.mjs <a copy of obsidian-plugin with room.patch applied> <out folder> [names]. The room between Nodes comes from two throw-away fields (protoB, protoA) in layout.ts (room.patch).
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
const [,, SRC, OUT, only] = process.argv;
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild'); const { chromium } = need('playwright');
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch();
const N = (id, title, kids = [], extra = {}) => ({ id, title, kids, extra });
const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, ...(r.length ? { notes: { plain: { content: r.join('\n') } } } : {}) } }; };

const scenes = {};
const PURPLE = '#7b6cd9';
const thesis = (opt = {}) => N('th', 'Thesis', [
  N('c1', 'Chapter 1', [], { protoB: 26 }), N('c2', 'Chapter 2', [N('c2a', 'Interviews'), N('c2b', 'Survey')], { protoA: 12 }),
  N('c3', 'Chapter 3', [], {}), N('c4', 'Chapter 4', []), N('c5', 'Chapter 5', []),
], opt);
const pageItems = (dx = 0) => [
  { ...thesis(), x: 70, y: 250 },
  note('n1', 'Smith 2024\n- sample too small\n- good questions', 640 + dx, 180), note('n2', 'Lee 2025\n- same method as mine', 880 + dx, 172),
  { ...N('q', 'Questions', [N('q1', 'Why these 12 people?'), N('q2', 'What if nobody answers?')]), x: 610 + dx, y: 330 },
  note('n3', 'Loose note', 640 + dx, 520),
];
scenes.desktop = { w: 1180, h: 640, items: pageItems(), draw: [
  { box: ['c1', 'c2', 'c2a', 'c2b'], name: 'This month', c: '#e05a47' },
  { sum: ['c3', 'c4', 'c5'], id: 'S', title: 'Writing: after June', kids: ['2 weeks each'], c: '#8a5cd0' },
  { frame: ['n1', 'n2', 'q', 'q1', 'q2'], name: 'Reading', c: '#6b7280', handles: true, pad: 22, more: [0, 0, 30, 16] },
  { num: 1, at: 'c1', dx: -34, dy: -30 }, { num: 2, at: 'c4', dx: 150, dy: -34 }, { num: 3, at: 'n1', dx: -58, dy: -60 },
] };
scenes.own = { w: 1200, h: 560, off: 560, clipY: 150, items: pageItems(), draw: [{ frame: ['n1', 'n2', 'q', 'q1', 'q2'], name: 'Reading', c: '#6b7280', handles: true, pad: 22, more: [0, 0, 60, 70] }, { text: 'empty space stays: room for more', at: 'q2', dx: 40, dy: 66 }] };
scenes.hug = { w: 1200, h: 560, off: 560, clipY: 150, items: pageItems(), draw: [{ box: ['n1', 'n2', 'q', 'q1', 'q2'], name: 'Reading', c: '#6b7280', dash: true }] };
scenes.dragin = { w: 1180, h: 640, items: pageItems(), draw: [
  { box: ['c1', 'c2', 'c2a', 'c2b'], name: 'This month', c: '#e05a47' },
  { frame: ['n1', 'n2', 'q', 'q1', 'q2'], name: 'Reading', c: PURPLE, handles: false, pad: 22, more: [0, 0, 30, 16], lit: true },
  { ghost: 'n3', dx: 300, dy: -190, mark: 1 }, { ghost: 'c1', dx: 225, dy: 20, mark: 2 },
] };
scenes.folded = { w: 1000, h: 480, clipY: 150, items: [{ ...thesis({}), x: 70, y: 250 }, note('n3', 'Loose note', 640, 300)], draw: [
  { box: ['c1', 'c2', 'c2a', 'c2b'], name: 'This month', c: '#e05a47' }, { bar: 'Reading', n: 3, x: 560, y: 125, c: '#6b7280' },
] };
scenes.phone = { mobile: true, items: [
  { ...N('th', 'Thesis', [N('c1', 'Chapter 1', [], { protoB: 26 }), N('c2', 'Chapter 2', [], { protoA: 14 }), N('c3', 'Chapter 3'), N('c4', 'Chapter 4')]), x: 60, y: 200 },
  note('n1', 'Smith 2024\n- sample too small', 110, 400), note('n2', 'Lee 2025\n- same method', 105, 490)], draw: [
  { box: ['c1', 'c2'], name: 'This month', c: '#e05a47', round: true }, { sum: ['c3', 'c4'], title: 'After June', c: '#8a5cd0' },
  { frame: ['n1', 'n2'], name: 'Reading', c: '#6b7280', pad: 20, more: [0, 0, 90, 10] },
] };
const cards = (open) => ({ ...N('th', 'Thesis', [
  N('c1', 'Interviews', [], { protoB: 26, formaTask: { status: 'wip' } }), N('c2', 'Survey', [], { protoA: 12, formaTask: { status: 'backlog' } }), N('c3', 'Chapter 3', [], { formaTask: { status: 'backlog' } }), N('c4', 'Abstract', [], { formaTask: { status: 'done' } }),
], open ? { formaKanban: { open: true } } : {}), x: open ? 330 : 60, y: 250 });
scenes.phonepick = { mobile: true, items: scenes.phone.items, draw: [], pick: ['c1', 'c2'] };
scenes.boardmap = { w: 420, h: 440, clipY: 150, items: [cards(false)], draw: [{ box: ['c1', 'c2'], name: 'This month', c: '#e05a47' }, { sum: ['c3', 'c4'], title: 'Writing', c: '#8a5cd0' }] };
scenes.board = { w: 760, h: 480, clipY: 195, items: [cards(true)], draw: [] };
scenes.boardlabel = { w: 760, h: 480, clipY: 195, items: [cards(true)], draw: [{ label: ['Interviews', 'Survey'], name: 'This month', c: '#e05a47' }] };

for (const [name, s] of Object.entries(scenes)) {
  if (only && !only.split(',').includes(name)) continue;
  const page = await browser.newPage(s.mobile ? { viewport: { width: 411, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w + 0, height: s.h + 0 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await page.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await page.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await page.waitForFunction(() => 'map' in window); await page.evaluate(() => map.ready());
  await page.addStyleTag({ content: '.nochrome{visibility:hidden!important} *{font-family:Inter,"Noto Sans CJK SC",sans-serif!important}' });
  await page.evaluate(() => map.theme(true));
  await page.evaluate((items) => map.putPage('Thesis plan.forma', 'Thesis plan', items), s.items);
  await page.evaluate(() => map.openPath('Thesis plan.forma'));
  await page.waitForTimeout(500);
  await page.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  if (process.env.RAW) { await page.screenshot({ path: join(OUT, name + '-raw.png') }); }
  if (s.pick) await page.evaluate((ids) => { for (const id of ids) { const r = document.querySelector(`g[data-id="${id}"] rect`); r.setAttribute('stroke', '#2ebdff'); r.setAttribute('stroke-width', '2.5'); r.style.stroke = '#2ebdff'; } }, s.pick);
  await page.evaluate((draw) => {
    const NS = 'http://www.w3.org/2000/svg';
    const world = document.querySelector('g[data-id]').parentNode;
    const inv = world.getScreenCTM().inverse();
    const el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; return e; };
    const boxOf = (id) => { const g = document.querySelector(`g[data-id="${id}"]`); if (!g) throw new Error('no ' + id); const r = (g.querySelector('rect') ?? g).getBoundingClientRect(); const p = new DOMPoint(r.left, r.top).matrixTransform(inv), q = new DOMPoint(r.right, r.bottom).matrixTransform(inv); return { x: p.x, y: p.y, X: q.x, Y: q.y }; };
    const around = (ids) => ids.map(boxOf).reduce((a, c) => ({ x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), X: Math.max(a.X, c.X), Y: Math.max(a.Y, c.Y) }));
    const under = el('g', {}), over = el('g', {});
    world.prepend(under); world.append(over);
    const F = 'font-family="Inter"';
    const words = (g, x, y, t, o = {}) => g.append(el('text', { x, y, 'font-family': 'Inter, sans-serif', 'font-size': o.s ?? 12, 'font-weight': o.w ?? 600, fill: o.f ?? '#444', ...(o.a ? { 'text-anchor': o.a } : {}) }, t));
    const nameTag = (x, y, t, c) => { under.append(el('rect', { x, y, width: t.length * 6.9 + 14, height: 18, rx: 5, fill: c })); words(under, x + 7, y + 13, t, { f: '#fff', s: 11.5 }); };
    for (const d of draw) {
      if (d.box) { const r = around(d.box), p = 9; const y = r.y - p - 17;
        under.append(el('rect', { x: r.x - p, y, width: r.X - r.x + 2 * p, height: r.Y + p - y, rx: 10, fill: d.c, 'fill-opacity': 0.07, stroke: d.c, 'stroke-width': 1.5, ...(d.dash ? { 'stroke-dasharray': '6 4' } : {}) }));
        words(under, r.x - p + 9, y + 14, d.name, { f: d.c, s: 11.5 });
        if (d.round) for (const yy of [y, r.Y + p]) over.append(el('circle', { cx: r.X + p, cy: yy, r: 7, fill: '#fff', stroke: d.c, 'stroke-width': 2 }));
      }
      if (d.sum) { const r = around(d.sum); const x = r.X + 10, m = (r.y + r.Y) / 2;
        over.append(el('path', { d: `M${x} ${r.y} q8 0 8 8 V${m - 7} q0 7 8 7 q-8 0 -8 7 V${r.Y - 8} q0 8 -8 8`, fill: 'none', stroke: d.c, 'stroke-width': 1.8 }));
        const w = d.title.length * 6.6 + 24, bx = x + 22; over.append(el('path', { d: `M${x + 16} ${m} H${bx}`, stroke: d.c, 'stroke-width': 1.8 }));
        over.append(el('rect', { x: bx, y: m - 15, width: w, height: 30, rx: 7, fill: '#fff', stroke: d.c, 'stroke-width': 1.6 })); words(over, bx + 11, m + 4.5, d.title, { s: 13, f: '#222' });
        if (d.kids) { over.append(el('path', { d: `M${bx + w} ${m} H${bx + w + 30}`, stroke: d.c, 'stroke-width': 1.6 })); words(over, bx + w + 36, m + 4.5, d.kids[0], { s: 13, w: 400, f: '#222' }); }
      }
      if (d.frame) { const r = around(d.frame), p = d.pad, m = d.more ?? [0, 0, 0, 0]; const x = r.x - p, y = r.y - p - 14, w = r.X + p + m[2] - x, h = r.Y + p + m[3] - y;
        under.append(el('rect', { x, y, width: w, height: h, rx: 10, fill: d.c, 'fill-opacity': d.lit ? 0.13 : 0.06, stroke: d.c, 'stroke-width': d.lit ? 2.6 : 1.5 }));
        nameTag(x + 8, y - 9, d.name, d.c);
        if (d.handles) for (const [a, c] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) over.append(el('rect', { x: a - 4, y: c - 4, width: 8, height: 8, rx: 2, fill: '#fff', stroke: d.c, 'stroke-width': 1.6 }));
      }
      if (d.bar) { under.append(el('rect', { x: d.x, y: d.y, width: 168, height: 30, rx: 8, fill: d.c, 'fill-opacity': 0.1, stroke: d.c, 'stroke-width': 1.5 })); words(under, d.x + 12, d.y + 19.5, '▸ ' + d.bar, { f: d.c, s: 13 }); words(under, d.x + 156, d.y + 19.5, String(d.n), { f: d.c, s: 12, a: 'end', w: 500 }); }
      if (d.ghost) { const o = document.querySelector(`g[data-id="${d.ghost}"]`); const c = o.cloneNode(true); const w = el('g', { transform: `translate(${d.dx} ${d.dy})`, opacity: 0.8 }); w.append(c); over.append(w); o.setAttribute('opacity', 0.3);
        const r = boxOf(d.ghost); const px = r.X + d.dx - 6, py = r.Y + d.dy - 6; over.append(el('path', { d: `M${px} ${py} l0 17 l4.2 -4 l3 6.6 l2.8 -1.2 l-3 -6.5 l5.8 -0.2 z`, fill: '#111', stroke: '#fff', 'stroke-width': 1 }));
        if (d.mark) { const x = r.x + d.dx - 18, y = (r.y + r.Y) / 2 + d.dy; over.append(el('circle', { cx: x, cy: y, r: 11, fill: '#b0195c' })); words(over, x, y + 4.5, String(d.mark), { f: '#fff', a: 'middle', s: 13 }); } }
      if (d.num) { const r = boxOf(d.at); const x = r.x + d.dx, y = r.y + d.dy; over.append(el('circle', { cx: x, cy: y, r: 11, fill: '#b0195c' })); words(over, x, y + 4.5, String(d.num), { f: '#fff', a: 'middle', s: 13 }); }
      if (d.text) { const r = boxOf(d.at); words(over, r.x + d.dx, r.y + d.dy, d.text, { f: '#b0195c', s: 12 }); }
      if (d.label) for (const e of document.querySelectorAll('g[data-id="th"] foreignObject, g[data-id="th"] > rect')) e.setAttribute('height', Number(e.getAttribute('height')) + 22);
      if (d.label) for (const t of d.label) { const cards = [...document.querySelectorAll('[data-local-board] *')].filter((e) => e.children.length === 0 && e.textContent.trim() === t); const e = cards[0]; const s = document.createElement('div'); s.textContent = d.name; s.style.cssText = `display:table;margin-top:4px;font:600 10.5px/15px Inter;color:${d.c};border:1px solid ${d.c};border-radius:4px;padding:0 5px;background:#fff`; e.style.display = 'block'; e.append(s); }
    }
  }, s.draw);
  const vp = page.viewportSize(), cx = s.off ?? 0, cy = s.clipY ?? 0;
  await page.screenshot({ path: join(OUT, name + '.png'), clip: { x: cx, y: cy, width: vp.width - cx, height: vp.height - cy } });
  await page.close();
}

// The pictures of the document: the shots side by side with their captions.
const { readFileSync, existsSync } = await import('node:fs');
const shot = (n, w, x = '') => `<img src="data:image/png;base64,${readFileSync(join(OUT, n + '.png')).toString('base64')}" style="width:${w}px;display:block;${x}">`;
const css = `*{box-sizing:border-box}body{margin:0;background:#f4f4f2;font:14px/1.55 Inter,"Noto Sans CJK SC",sans-serif;color:#222}.f{display:inline-block;padding:18px;background:#f4f4f2}.p{background:#fff;border:1px solid #dcdcdc;border-radius:12px;overflow:hidden}.r{display:flex;gap:16px;align-items:flex-start}.c{margin:10px 4px 0;max-width:1180px}.c b{color:#b0195c}h3{margin:0 0 8px 4px;font-size:15px}
.phone{width:390px;height:680px;border-radius:30px;border:1px solid #cfcfd6;background:#fff;overflow:hidden;position:relative}.sheet{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:18px 18px 0 0;box-shadow:0 -6px 24px rgba(0,0,0,.18);padding:8px 0 14px}.sheet div{height:46px;display:flex;align-items:center;padding:0 20px;font-size:16px;border-bottom:1px solid #f0f0f0}.sheet .on{background:#ece9fb;font-weight:600}`;
const num = (n, t) => `<b>${n}</b> ${t}　`;
const docs = {
  desktop: `<div class="p">${shot('desktop', 1180)}</div><div class="c">${num('①', '框住同一个 Node 下面相邻的几个，跟着它们变大变小')}${num('②', '摘要：右边一个括号加一个 Node，可以打字，也可以再往下长')}${num('③', '框住 space 上自由放的东西：note box、图片、看板、整棵树')}</div>`,
  'choice-size': `<div class="r"><div><h3>A 框有自己的大小</h3><div class="p">${shot('own', 640)}</div></div><div><h3>B 框紧贴里面的东西</h3><div class="p">${shot('hug', 640)}</div></div></div>`,
  drag: `<div class="p">${shot('dragin', 1180)}</div><div class="c">${num('1', '拖进来：框变亮，放手就在里面')}${num('2', '拖出去：放手时在框外面，就离开这个框')}</div>`,
  folded: `<div class="p">${shot('folded', 1000)}</div>`,
  'choice-board': `<div class="r"><div><h3>导图</h3><div class="p">${shot('boardmap', 380)}</div></div><div><h3>A 看板里不显示</h3><div class="p">${shot('board', 520)}</div></div><div><h3>B 卡片上写框的名字</h3><div class="p">${shot('boardlabel', 520)}</div></div></div>`,
  phone: `<div class="r"><div class="phone">${shot('phone', 388)}</div><div class="phone">${shot('phonepick', 388)}<div class="sheet"><div>Duplicate</div><div>Move to…</div><div class="on">Boundary</div><div>Summary</div><div>Status</div></div></div></div>`,
};
for (const [n, h] of Object.entries(docs)) {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 1.5 });
  await page.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`);
  await page.locator('.f').screenshot({ path: join(OUT, 'doc-' + n + '.png') }); await page.close();
}
await browser.close();
