// Draws the pictures in this folder on the real map (smoke/map.ts) with real diagrams (npm `pele`), and the buttons laid
// over them. Nothing of this is in the app.
// node gen.mjs <obsidian-plugin> <folder with node_modules/pele> <out folder for the raw shots>
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
const [,, SRC, PELE, OUT] = process.argv;
const DOC = join(dirname(fileURLToPath(import.meta.url)), '..');
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild');
let chromium; try { ({ chromium } = need('playwright')); } catch { ({ chromium } = createRequire('/')('playwright')); }
const { render } = await import(pathToFileURL(join(PELE, 'node_modules/pele/dist/pele.js')).href);
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true }); mkdirSync(OUT, { recursive: true });
await build({ entryPoints: [join(SRC, 'smoke/map.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});

const FLOW = `flowchart TD
  sa1["Draft questions"] --> sb2{"Ethics approved?"}
  sb2 -->|"Yes"| sc3["Interview 12 people"]
  sb2 -->|"No"| sd4["Fix the form"]
  sd4 --> sb2
  sc3 --> se5(["Write up"])`;
const MORE = FLOW.replace('sc3 --> se5(["Write up"])', 'sc3 --> sf6["New step"]\n  sf6 --> se5(["Write up"])');
const K = 0.86; // the size of the diagram in the note
const VARS = { '--pele-surface': '#eef4fb', '--pele-border': '#7ba3cf', '--pele-line': '#5b6472', '--pele-fg': '#222', '--pele-bg': '#fff' };
const picture = async (text) => {
  const r = render(text, { fontFamily: 'Inter, sans-serif', padding: 6 });
  const page = await browser.newPage({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 3 });
  await page.setContent(`<style>body{margin:0;background:transparent}svg{display:block;${Object.entries(VARS).map(([k, v]) => `${k}:${v}`).join(';')};--pele-font:Inter,sans-serif}</style><div id=d style="width:${r.width}px">${r.svg}</div>`);
  const png = await page.locator('#d').screenshot({ omitBackground: true });
  const nodes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.pele-node')].map((g) => { const s = g.querySelector('rect,polygon').getBoundingClientRect(); return [g.dataset.id, { x: s.left, y: s.top, w: s.width, h: s.height }]; })));
  await page.close(); return { png: [...png], w: Math.round(r.width * K), h: Math.round(r.height * K), nodes };
};
const flow = await picture(FLOW), more = await picture(MORE);

const N = (id, title, kids = [], extra = {}) => ({ id, title, kids, extra });
const note = (id, text, x, y) => { const [t, ...r] = text.split('\n'); return { id, title: t, x, y, extra: { formaNote: true, ...(r.length ? { notes: { plain: { content: r.join('\n') } } } : {}) } }; };
const thesis = { ...N('th', 'Thesis', [N('c1', 'Chapter 1'), N('c2', 'Chapter 2', [N('c2a', 'Interviews'), N('c2b', 'Survey')]), N('c3', 'Chapter 3')]), x: 60, y: 270 };
const code = 'How I do the interviews\n```mermaid\n' + FLOW + '\n```\nAsk Mr Lee about the form';
const pic = (p, w, words = ['How I do the interviews', 'Ask Mr Lee about the form']) => `${words[0]}\n![[${p}.png|${w}]]${words[1] ? '\n' + words[1] : ''}`;
const loose = (id, title, x, y) => ({ id, title, x, y });
const scenes = {
  today: { w: 860, h: 560, items: [thesis, note('n', code, 420, 130)] },
  shown: { w: 860, h: 560, items: [thesis, note('n', pic('flow', flow.w), 470, 60)] },
  edit: { w: 860, h: 670, items: [thesis, note('n', pic('more', more.w), 470, 110)], flow: more, pick: 'sf6', bar: ['Text', '+ Next step', 'Shape ▾', 'Connect', '⋯'] },
  nodes: { w: 860, h: 560, items: [thesis, loose('a', 'Draft questions', 560, 70), loose('q', 'Ethics approved?', 545, 190), loose('i', 'Interview 12 people', 455, 340), loose('f', 'Fix the form', 690, 330), loose('w', 'Write up', 480, 450)],
    lines: [['a', 'q'], ['q', 'i', 'Yes'], ['q', 'f', 'No'], ['f', 'q'], ['i', 'w']], diamond: 'q', pill: 'w' },
  phone: { mobile: true, items: [note('n', pic('flow', flow.w), 86, 110)] },
};

for (const [name, s] of Object.entries(scenes)) {
  const page = await browser.newPage(s.mobile ? { viewport: { width: 411, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w, height: s.h + 110 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await page.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await page.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await page.waitForFunction(() => 'map' in window); await page.evaluate(() => map.ready());
  await page.addStyleTag({ content: '.nochrome{visibility:hidden!important} *{font-family:Inter,"Noto Sans CJK SC",sans-serif!important}' });
  await page.evaluate(() => map.theme(true));
  await page.evaluate(([f, m]) => { map.vaultPut('flow.png', f); map.vaultPut('more.png', m); }, [flow.png, more.png]);
  await page.evaluate((l) => map.putPage('Thesis plan.forma', 'Thesis plan', l), s.items);
  await page.evaluate(() => map.openPath('Thesis plan.forma'));
  await page.waitForTimeout(900);
  if (s.lines) { await page.evaluate((l) => map.connect(l.map(([from, to, words]) => ({ from, to, words }))), s.lines.map(([a, z, t]) => { const n = (id) => s.items.find((i) => i.id === id).title; return [n(a), n(z), t]; })); await page.waitForTimeout(400); }
  await page.evaluate(() => { const svg = document.querySelector('g[data-id]').ownerSVGElement; for (const e of svg.parentElement.children) if (e !== svg && !e.querySelector('g[data-id]') && e.tagName !== 'STYLE') e.classList.add('nochrome'); });
  await page.evaluate(({ s, K }) => {
    const NS = 'http://www.w3.org/2000/svg';
    const div = (css, html) => { const e = document.createElement('div'); e.style.cssText = `position:fixed;z-index:9999;font:14px Inter;color:#222;${css}`; e.innerHTML = html; document.body.append(e); return e; };
    if (s.flow) {
      const img = [...document.querySelectorAll('img')].map((i) => i.getBoundingClientRect()).find((r) => r.width > 100);
      const n = s.flow.nodes[s.pick], x = img.left + n.x * K, y = img.top + n.y * K, w = n.w * K, h = n.h * K;
      div(`left:${x - 3}px;top:${y - 3}px;width:${w + 6}px;height:${h + 6}px;border:2.5px solid #2ebdff;border-radius:7px`, '');
      div(`left:${x + w / 2 - 6}px;top:${y + h + 5}px;width:12px;height:12px;border-radius:50%;background:#2ebdff;border:1.5px solid #fff`, '');
      div(`left:${img.left + img.width / 2}px;transform:translateX(-50%);top:${img.top - 78}px;background:#fff;border:1px solid #d8d8dc;border-radius:9px;box-shadow:0 4px 16px rgba(0,0,0,.16);padding:9px 6px;font-size:13.5px;white-space:nowrap`, s.bar.map((t) => `<span style="padding:0 10px">${t}</span>`).join(''));
      div(`left:${x + w + 22}px;top:${y + 3}px;font-size:13px;color:#1583b8;white-space:nowrap`, '<b>Tab</b> = next step');
    }
    if (s.diamond) {
      const g = document.querySelector(`g[data-id="${s.diamond}"]`), r = g.querySelector('rect'), box = r.getBBox(), P = 20;
      const p = document.createElementNS(NS, 'polygon'), cx = box.x + box.width / 2, cy = box.y + box.height / 2, W = box.width / 2 + 34, H = box.height / 2 + P;
      p.setAttribute('points', `${cx},${cy - H} ${cx + W},${cy} ${cx},${cy + H} ${cx - W},${cy}`); p.setAttribute('fill', '#fff'); p.setAttribute('stroke', '#5b6472'); p.setAttribute('stroke-width', '1.6');
      r.after(p); for (const e of g.querySelectorAll('rect')) e.setAttribute('visibility', 'hidden');
    }
  }, { s, K });
  const vp = page.viewportSize();
  await page.screenshot({ path: join(OUT, name + '.png'), clip: { x: 0, y: s.mobile ? 0 : 70, width: vp.width, height: s.mobile ? vp.height : s.h } });
  await page.close();
}

const uri = (bytes) => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
const shot = (n, w, crop = '', left = 400) => `<div style="width:${w}px;overflow:hidden;${crop}"><img src="${uri(readFileSync(join(OUT, n + '.png')))}" style="display:block;width:${scenes[n].mobile ? 411 : 860}px;margin-left:${crop ? -left : 0}px"></div>`;
const css = '*{box-sizing:border-box}body{margin:0;font:15px/1.55 Inter,"Noto Sans CJK SC",sans-serif;color:#222}.f{display:inline-block;padding:18px;background:#f4f4f2}.p{background:#fff;border:1px solid #dcdcdc;border-radius:12px;overflow:hidden}.r{display:flex;gap:18px;align-items:flex-start}h3{margin:0 0 8px 4px;font-size:16px}.ph{border-radius:28px;border:1px solid #cfcfd6;overflow:hidden;background:#fff;width:411px;height:800px;position:relative}.bt{flex:1;text-align:center;font-size:12.5px;line-height:1.3;padding:9px 0}.bt b{display:block;font-size:20px;font-weight:500;height:27px}';
const codeBox = `<pre style="margin:0;padding:14px 16px;background:#f3f3f3;border-radius:6px;font:12.5px/1.7 'DejaVu Sans Mono',monospace">${FLOW.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
const k = 0.93, st = more.nodes.sf6, W = more.w / K * k, H = more.h / K * k;
const phoneEdit = `<div class="ph"><div style="height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;border-bottom:1px solid #eee;font-size:16px"><span>✕</span><b>Flowchart</b><span>↶　⋮</span></div>
<div style="position:absolute;left:${(411 - W) / 2}px;top:84px"><img src="${uri(more.png)}" style="width:${W}px;height:${H}px;display:block"><div style="position:absolute;left:${st.x * k - 4}px;top:${st.y * k - 4}px;width:${st.w * k + 8}px;height:${st.h * k + 8}px;border:2.5px solid #2ebdff;border-radius:8px"></div></div>
<div style="position:absolute;left:10px;right:10px;bottom:22px;background:#222;color:#fff;border-radius:20px;display:flex;padding:4px 6px">${[['T', 'Text'], ['+', 'Next step'], ['◇', 'Shape'], ['⤳', 'Connect'], ['⌫', 'Delete']].map(([i, t]) => `<div class="bt"><b>${i}</b>${t}</div>`).join('')}</div></div>`;
const docs = {
  desktop: `<div class="r"><div><h3>今天：只看到代码</h3><div class="p">${shot('today', 460, 'height:520px', 290)}</div></div><div><h3>以后：看到图</h3><div class="p">${shot('shown', 460, 'height:520px')}</div></div></div>`,
  edit: `<div class="p">${shot('edit', 860)}</div>`,
  phone: `<div class="r"><div><h3>1　在 space 上直接看到图</h3><div class="ph">${shot('phone', 411)}</div></div><div><h3>2　点图：全屏，点一步就能改</h3>${phoneEdit}</div></div>`,
  'choice-code': `<div class="r" style="align-items:center"><div>${codeBox}</div><div style="font-size:26px;color:#888">→</div><div class="p">${shot('shown', 460, 'height:520px')}</div></div>`,
  'choice-click': `<div class="p">${shot('edit', 460, 'height:620px')}</div>`,
  'choice-nodes': `<div class="p">${shot('nodes', 460, 'height:520px')}</div>`,
};
await Promise.all(Object.entries(docs).map(async ([n, h]) => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1.5 });
  await page.setContent(`<meta charset=utf8><style>${css}</style><div class="f">${h}</div>`);
  await page.locator('.f').screenshot({ path: join(DOC, n + '.png') }); await page.close();
}));
await browser.close();
