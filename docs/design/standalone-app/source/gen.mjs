// Draws the pictures in the folder above: the real web version (web/shell.ts) shows the space, the app's window, list and tabs are drawn around it.
// node gen.mjs <obsidian-plugin, after npm ci> <folder with the Noto Sans SC .woff2 files (npm @fontsource/noto-sans-sc)> <out folder> <folder for the raw screens>
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const [SRC, FONTS, OUT, RAW] = process.argv.slice(2).map((p) => resolve(p));
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild'); const { chromium } = need('playwright');
const site = join(RAW, 'site'); for (const d of [site, OUT]) mkdirSync(d, { recursive: true });
await Promise.all([
  build({ entryPoints: [join(SRC, 'smoke/web.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(site, 'web.js'), logLevel: 'warning' }),
  build({ entryPoints: [join(SRC, 'src/forma.ts')], bundle: true, format: 'esm', platform: 'node', outfile: join(RAW, 'forma.mjs'), logLevel: 'warning' }),
]);
copyFileSync(join(SRC, 'smoke/web.html'), join(site, 'index.html')); copyFileSync(join(SRC, 'web/web.css'), join(site, 'web.css')); copyFileSync(join(SRC, 'styles.css'), join(site, 'styles.css'));
const { newFormaPage, readMap, writeMap } = await import(pathToFileURL(join(RAW, 'forma.mjs')).href);

const N = (id, title, kids = []) => ({ id, title, ...(kids.length ? { children: { attached: kids } } : {}) });
const note = (id, text, x, y) => { const [title, ...r] = text.split('\n'); return { id, title, position: { x, y }, formaNote: true, notes: { plain: { content: r.join('\n') } } }; };
const page = (title, items) => { const d = readMap(newFormaPage(new Date('2026-12-18T13:15:00Z'))); const r = d.sheets[0].rootTopic; r.title = title; r.children = { detached: items }; return [...writeMap(d, 'forma')]; };
const trip = (x, y) => ({ ...N('t', 'Japan trip', [N('d1', 'Tokyo', [N('d11', 'Asakusa early'), N('d12', 'Ueno park')]), N('d2', 'Kyoto', [N('d21', 'Fushimi Inari, go early'), N('d22', 'Nishiki market')]), N('d3', 'Osaka', [N('d31', 'Street food evening')]), N('d4', 'Budget')]), position: { x, y } });
const pack = 'To pack\n- rain jacket\n- power plug\n- coins for lockers';
const scenes = {
  desktop: { w: 760, h: 560, items: [trip(20, 120), note('n1', pack, 40, 370), note('n2', 'Getting around\n- day pass for the metro\n- luggage goes ahead by post\n- see [[Metro tips]]', 330, 370)] },
  phone: { w: 390, h: 640, phone: true, items: [trip(8, 110), note('n1', pack, 60, 370)] },
};
const server = createServer((q, r) => { const f = q.url === '/' ? 'index.html' : q.url.slice(1); try { const body = readFileSync(join(site, f)); r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(body); } catch { r.writeHead(404); r.end(); } });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch();
await Promise.all(Object.entries(scenes).map(async ([name, s]) => {
  const c = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2, ...(s.phone ? { hasTouch: true, isMobile: true } : {}) });
  const p = await c.newPage(); p.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await p.addInitScript(() => { try { localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); } catch { /* none */ } });
  await p.goto(`http://localhost:${server.address().port}/`); await p.waitForFunction(() => 'web' in window);
  await p.addStyleTag({ content: '.fw-bar,.fw-aside{display:none!important}*{font-family:Inter,sans-serif!important}' });
  await p.evaluate(async ([bytes, phone]) => { await web.put('Japan trip.forma', bytes); await web.start(phone, true); }, [page('Japan trip', s.items), !!s.phone]);
  await p.evaluate(() => document.querySelector('.fw-open-btn').click()); await p.waitForSelector('.fw-row.fw-file', { state: 'attached' }); await p.evaluate(() => web.open('Japan trip.forma')); await p.waitForFunction(() => web.drawn().length > 3);
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('[aria-label="Hide pages"]')?.click()); await p.waitForTimeout(300);
  await p.evaluate(() => [...document.querySelectorAll('[aria-label="Back to top"],[title="Back to top"]')].find((e) => e.offsetParent)?.click()); await p.waitForTimeout(700);
  await p.screenshot({ path: join(RAW, `${name}.png`) });
  await c.close();
}));
server.close();

const img = (n) => `data:image/png;base64,${readFileSync(join(RAW, `${n}.png`)).toString('base64')}`;
const face = (w) => `@font-face{font-family:SC;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(FONTS, `noto-sans-sc-chinese-simplified-${w}-normal.woff2`)).toString('base64')})}`;
const css = `${face(400)}${face(600)}*{box-sizing:border-box}body{margin:0}
.f{display:inline-block;padding:20px;background:#f1f1ee;font:14px/1.5 Inter,SC,sans-serif;color:#222}h3{margin:0 0 8px 2px;font-size:15px;font-weight:600}.r{display:flex;gap:22px;align-items:flex-start}
.win{background:#fff;border:1px solid #cfcfd4;border-radius:10px;overflow:hidden;box-shadow:0 8px 26px rgba(0,0,0,.12)}
.bar{height:40px;background:#ececef;display:flex;align-items:flex-end;padding-left:8px}.bar .t{height:32px;padding:0 12px;display:flex;align-items:center;gap:10px;border-radius:8px 8px 0 0;color:#555;white-space:nowrap}.bar .t.on{background:#fff;color:#111}.bar .t i{font-style:normal;color:#888;font-size:12px}
.bar .name{flex:1;height:40px;display:flex;align-items:center;justify-content:center;gap:6px}.sp{flex:1}.ctl{display:flex;height:40px}.ctl svg{width:44px;height:40px;stroke:#333;fill:none}
.body{display:flex}.side{width:210px;background:#f7f7f8;border-right:1px solid #e2e2e6;padding:8px 6px;display:flex;flex-direction:column;font-size:13.5px}.side div{height:30px;display:flex;align-items:center;gap:8px;padding:0 10px;border-radius:6px;white-space:nowrap}
.side .on{background:#e4e4ea;font-weight:600}.side .in{padding-left:26px}.side .fo{color:#555}.side .big{border:1px solid #dcdce1;background:#fff;color:#777;margin-bottom:8px}.side .foot{margin-top:auto;color:#555}
.ph{width:390px;height:800px;border-radius:34px;border:1px solid #c4c4cb;background:#fff;overflow:hidden;position:relative;display:flex;flex-direction:column}.st{height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 24px;font-size:13px;flex:none}
.top{height:52px;border-bottom:1px solid #e4e4e8;display:flex;align-items:center;padding:0 6px;flex:none;font-size:17px;font-weight:600}.top u{width:44px;height:44px;display:grid;place-items:center;text-decoration:none}.top svg,.li svg{width:22px;height:22px;stroke:#444;fill:none;stroke-width:1.8}
.li{display:flex;align-items:center;gap:14px;min-height:52px;padding:0 18px;border-bottom:1px solid #f0f0f2;font-size:16px}.li span{flex:1}.li small{color:#888}.cap{padding:14px 18px 4px;color:#777;font-size:13px;font-weight:600}.home{height:5px;width:130px;border-radius:3px;background:#222;position:absolute;bottom:9px;left:130px}
.nav{position:absolute;left:0;right:0;bottom:0;height:78px;padding-bottom:20px;border-top:1px solid #e6e6ea;background:#fff;display:flex}.nav span{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:12px;color:#666;gap:2px}.nav .on{color:#5b3fd0;font-weight:600}.nav svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8}
.mid{flex:1;display:flex;flex-direction:column;justify-content:center;padding:0 30px 90px}.mid h2{margin:0 0 10px;font-size:23px}.mid p{margin:0 0 20px;font-size:16px;color:#444}.btn{height:50px;border-radius:12px;background:#5b3fd0;color:#fff;font-size:16px;font-weight:600;display:grid;place-items:center}`;
const svg = (d) => `<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = { back: svg('<path d="M15 5l-7 7 7 7"/>'), more: svg('<path d="M12 5v.01M12 12v.01M12 19v.01"/>'), find: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'), folder: svg('<path d="M3 6h6l2 2h10v11H3z"/>'), file: svg('<path d="M4 12h5M15 6h5M15 12h5M15 18h5M9 12c4 0 2-6 6-6M9 12h6M9 12c4 0 2 6 6 6"/>'), task: svg('<path d="M4 12l5 5L20 6"/>'), day: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'), add: svg('<path d="M12 5v14M5 12h14"/>') };
const ctl = '<span class="ctl"><svg viewBox="0 0 44 40"><path d="M17 20h10"/></svg><svg viewBox="0 0 44 40"><path d="M17.5 15.5h9v9h-9z"/></svg><svg viewBox="0 0 44 40"><path d="M17 15l10 10M27 15L17 25"/></svg></span>';
const side = '<div class="side"><div class="big">Quick switch</div><div class="fo">▾ 1 Todo</div><div class="in">Master map</div><div class="in">Sprint</div><div class="fo">▾ 2 Areas</div><div class="in on">Japan trip</div><div class="in">Reading list</div><div class="in">Garden</div><div class="fo">▸ 3 Resources</div><div class="foot">New Forma space</div><div class="fo">Settings</div></div>';
const shot = (n) => { const s = scenes[n]; return `<img src="${img(n)}" width="${s.w}" height="${s.h}" style="display:block">`; };
const tabs = `<div class="win"><div class="bar"><span class="t on">Japan trip <i>✕</i></span><span class="t">Master map <i>✕</i></span><span class="t">Tasks <i>✕</i></span><span class="t">+</span><span class="sp"></span>${ctl}</div><div class="body">${side}${shot('desktop')}</div></div>`;
const single = `<div class="win" style="width:762px"><div class="bar" style="padding-left:132px"><span class="name">Japan trip</span>${ctl}</div>${shot('desktop')}</div>`;
const st = '<div class="st"><b>9:41</b><span>87%</span></div>', home = '<div class="home"></div>';
const nav = (on) => `<div class="nav">${[['Spaces', I.file], ['Tasks', I.task], ['Daywheel', I.day], ['Capture', I.add]].map(([t, i]) => `<span class="${t === on ? 'on' : ''}">${i}${t}</span>`).join('')}</div>`;
const li = (icon, t, s = '') => `<div class="li">${icon}<span>${t}</span><small>${s}</small></div>`;
const phone = (h, inner) => `<div><h3>${h}</h3><div class="ph">${st}${inner}${home}</div></div>`;
const phones = `<div class="r">${phone('第一次打开', '<div class="mid"><h2>Choose your vault folder</h2><p>Pick the same folder that Obsidian and Syncthing use. Android asks once for access to your files.</p><div class="btn">Choose folder</div></div>')}
${phone('Forma space 列表', `<div class="top"><span style="flex:1;padding-left:12px">Spaces</span><u>${I.find}</u><u>${I.more}</u></div><div class="cap">Recent</div>${li(I.file, 'Japan trip', '2 Areas')}${li(I.file, 'Master map', '1 Todo')}<div class="cap">Folders</div>${li(I.folder, '1 Todo', '6')}${li(I.folder, '2 Areas', '14')}${li(I.folder, '3 Resources', '9')}${nav('Spaces')}`)}
${phone('打开一个 space', `<div class="top"><u>${I.back}</u><span style="flex:1">Japan trip</span><u>${I.more}</u></div>${shot('phone')}`)}</div>`;
const figures = { desktop: `<h3>Windows</h3>${tabs}`, 'choice-tabs': tabs, 'choice-windows': single, phone: phones };
await Promise.all(Object.entries(figures).map(async ([name, html]) => {
  const p = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
  await p.setContent(`<style>${css}</style><div class="f">${html}</div>`); await p.evaluate(() => document.fonts.ready);
  await p.locator('.f').screenshot({ path: join(OUT, `${name}.png`) }); await p.close();
}));
await browser.close();
