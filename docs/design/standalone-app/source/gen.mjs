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
.side small{margin-left:auto;color:#999;font-size:11.5px;font-weight:400}.doc{width:760px;height:560px;padding:26px 48px;overflow:hidden}.doc h1{font-size:28px;font-weight:600;margin:0 0 12px}.doc h2{font-size:19px;margin:16px 0 4px}.doc p{margin:4px 0}.doc a{color:#5b3fd0;text-decoration:underline}.pr{border:1px solid #e4e4e8;border-radius:8px;padding:6px 12px}.pr div{display:flex;align-items:center;min-height:30px}.pr b{width:110px;font-weight:400;color:#777}.chip{background:#eae6fa;color:#4a32b0;border-radius:12px;padding:1px 10px;margin-right:6px}
.tick{display:inline-block;width:14px;height:14px;border:1.5px solid #888;border-radius:3px;margin-right:9px;vertical-align:-2px}.call{border-left:4px solid #3b82d0;background:#eef5fc;border-radius:4px;padding:8px 14px;margin:12px 0}.back{margin-top:16px;border-top:1px solid #e4e4e8;padding-top:10px;color:#666}
.tb{display:flex;gap:8px;margin-bottom:12px}.tb span{border:1px solid #d6d6dc;border-radius:7px;padding:4px 12px}.tb .on{background:#eae6fa;border-color:#c8bdf2;color:#4a32b0}table{border-collapse:collapse;width:100%}td,th{border:1px solid #e2e2e6;height:36px;padding:0 10px;text-align:left}th{font-weight:400;color:#777;background:#fafafb}td.ed{outline:2px solid #5b3fd0;outline-offset:-2px}.sum{color:#777;margin-top:8px}
.ph .doc{width:100%;height:auto;padding:14px 18px}.mid{flex:1;display:flex;flex-direction:column;justify-content:center;padding:0 30px 90px}.mid h2{margin:0 0 10px;font-size:23px}.mid p{margin:0 0 20px;font-size:16px;color:#444}.bx{width:22px;height:22px;border:1.8px solid #a5a5ad;border-radius:6px;flex:none;display:grid;place-items:center}.bx.y{background:#5b3fd0;border-color:#5b3fd0}.li .bx svg{width:16px;height:16px;stroke:#fff;stroke-width:3}.li.pick{background:#f3f0fc}
.act{position:absolute;left:0;right:0;bottom:0;height:84px;padding-bottom:22px;border-top:1px solid #e6e6ea;background:#fff;display:flex}.act span{flex:1;display:grid;place-items:center;font-size:16px}.act .pri{color:#5b3fd0;font-weight:600}
.box{margin:10px 16px 4px;height:44px;border:1px solid #dcdce1;border-radius:10px;display:flex;align-items:center;padding:0 14px;color:#888;font-size:16px}.end{position:absolute;left:18px;right:18px;bottom:30px}.end p{margin:0 0 10px;color:#666;font-size:14px}.sw{width:44px;height:26px;border-radius:13px;background:#cfcfd6;position:relative;flex:none}.sw:after{content:'';position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff}.sub{color:#888;font-size:14px;padding:10px 18px}
.side .pk{background:#e3dcfa}.side .drop{outline:2px solid #5b3fd0;outline-offset:-2px;background:#f3f0fc;color:#222}.side .hid{color:#999;font-size:12.5px}.pop{position:absolute;background:#fff;border:1px solid #d6d6dc;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.16);padding:8px;font-size:14px;width:236px}.pop div{height:32px;display:flex;align-items:center;gap:10px;padding:0 10px;white-space:nowrap}.pop div small{margin-left:auto;color:#999}.pop hr{border:0;border-top:1px solid #ececf0;margin:6px 0}.pop .bx{width:17px;height:17px;border-radius:4px}.pop .bx svg{width:12px;height:12px;stroke:#fff;stroke-width:3;fill:none}
.ghost{position:absolute;background:#5b3fd0;color:#fff;border-radius:8px;padding:5px 12px;font-size:13.5px;box-shadow:0 4px 12px rgba(0,0,0,.25)}.toast{position:absolute;background:#2b2b31;color:#fff;border-radius:9px;padding:10px 16px;font-size:14px;display:flex;gap:18px}.toast b{color:#c9bbff}
.btn{height:50px;border-radius:12px;background:#5b3fd0;color:#fff;font-size:16px;font-weight:600;display:grid;place-items:center}`;
const svg = (d) => `<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = { back: svg('<path d="M15 5l-7 7 7 7"/>'), more: svg('<path d="M12 5v.01M12 12v.01M12 19v.01"/>'), find: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'), folder: svg('<path d="M3 6h6l2 2h10v11H3z"/>'), file: svg('<path d="M4 12h5M15 6h5M15 12h5M15 18h5M9 12c4 0 2-6 6-6M9 12h6M9 12c4 0 2 6 6 6"/>'), task: svg('<path d="M4 12l5 5L20 6"/>'), day: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'), add: svg('<path d="M12 5v14M5 12h14"/>') };
const ctl = '<span class="ctl"><svg viewBox="0 0 44 40"><path d="M17 20h10"/></svg><svg viewBox="0 0 44 40"><path d="M17.5 15.5h9v9h-9z"/></svg><svg viewBox="0 0 44 40"><path d="M17 15l10 10M27 15L17 25"/></svg></span>';
const side = (on) => `<div class="side"><div class="big">Quick switch</div>${['1 Todo', '+Master map', '2 Areas', '+Japan trip', '+Metro tips|md', '+Books|base', '+Garden', '▸3 Resources'].map((r) => { if (r[0] !== '+') return `<div class="fo">${r[0] === '▸' ? r.replace('▸', '▸ ') : `▾ ${r}`}</div>`; const [t, k] = r.slice(1).split('|'); return `<div class="in ${t === on ? 'on' : ''}">${t}${k ? `<small>${k}</small>` : ''}</div>`; }).join('')}<div class="foot">Tags</div><div class="fo">New…</div><div class="fo">Settings</div></div>`;
const shot = (n) => { const s = scenes[n]; return `<img src="${img(n)}" width="${s.w}" height="${s.h}" style="display:block">`; };
const win = (on, inside) => `<div class="win"><div class="bar">${['Japan trip', 'Metro tips', 'Books', 'Tasks'].map((t) => `<span class="t ${t === on ? 'on' : ''}">${t} <i>✕</i></span>`).join('')}<span class="t">+</span><span class="sp"></span>${ctl}</div><div class="body">${side(on)}${inside}</div></div>`;
const tabs = win('Japan trip', shot('desktop'));
const single = `<div class="win" style="width:762px"><div class="bar" style="padding-left:132px"><span class="name">Japan trip</span>${ctl}</div>${shot('desktop')}</div>`;
const st = '<div class="st"><b>9:41</b><span>87%</span></div>', home = '<div class="home"></div>';
const nav = (on) => `<div class="nav">${[['Files', I.folder], ['Tasks', I.task], ['Daywheel', I.day], ['Capture', I.add]].map(([t, i]) => `<span class="${t === on ? 'on' : ''}">${i}${t}</span>`).join('')}</div>`;
const li = (icon, t, s = '') => `<div class="li">${icon}<span>${t}</span><small>${s}</small></div>`;
const phone = (h, inner) => `<div><h3>${h}</h3><div class="ph">${st}${inner}${home}</div></div>`;
const phones = `<div class="r">${phone('第一次打开', '<div class="mid"><h2>Choose your vault folder</h2><p>Pick the same folder that Obsidian and Syncthing use. Android asks once for access to your files.</p><div class="btn">Choose folder</div></div>')}
${phone('文件列表', `<div class="top"><span style="flex:1;padding-left:12px">Files</span><u>${I.find}</u><u>${I.more}</u></div><div class="cap">Recent</div>${li(I.file, 'Japan trip', '2 Areas')}${li(I.file, 'Master map', '1 Todo')}<div class="cap">Folders</div>${li(I.folder, '1 Todo', '6')}${li(I.folder, '2 Areas', '14')}${li(I.folder, '3 Resources', '9')}${nav('Files')}`)}
${phone('打开一个 space', `<div class="top"><u>${I.back}</u><span style="flex:1">Japan trip</span><u>${I.more}</u></div>${shot('phone')}`)}</div>`;
const props = '<div class="pr"><div><b>tags</b><span class="chip">travel</span><span class="chip">japan</span><span style="color:#999">+</span></div><div><b>city</b>Tokyo</div><div><b>checked</b>2026-12-18</div></div>';
const words = '<div class="call"><b>Tip</b><br>Buy the day pass at the airport.</div><h2>Before the trip</h2><p><span class="tick"></span>Load the transit card</p><p><span class="tick"></span>Save the offline map</p><p>Part of <a>Japan trip</a>.</p>';
const mdPage = `<div class="doc"><h1>Metro tips</h1>${props}${words}<div class="back">Linked from: <a>Japan trip</a> · <a>Packing</a></div></div>`;
const row = (t, a, s, r, n, ed) => `<tr><td><a>${t}</a></td><td>${a}</td><td class="${ed ? 'ed' : ''}">${s}</td><td>${r}</td><td>${n}</td></tr>`;
const basePage = `<div class="doc"><h1>Books</h1><div class="tb"><span class="on">Table</span><span>Cards</span><span style="margin-left:auto">Filter</span><span>Sort</span><span>Columns</span><span>New</span></div><table><tr><th>Name</th><th>author</th><th>status</th><th>rating</th><th>pages</th></tr>${row('A Quiet Harbour', 'M. Lind', 'reading ▾', '', '312', true)}${row('Maps for Rain', 'T. Okafor', 'done', '4', '248')}${row('The Glass Orchard', 'R. Vale', 'done', '5', '401')}${row('Slow Trains', 'I. Marsh', 'to read', '', '190')}</table><div class="sum">4 notes · 1,151 pages</div></div>`;
const bx = (on) => `<span class="bx ${on ? 'y' : ''}" style="flex:none">${on ? I.task : ''}</span>`;
const pick = (on, t, s = '') => `<div class="li ${on ? 'pick' : ''}">${bx(on)}<span>${t}</span><small>${s}</small></div>`;
const types = [['Forma spaces', 41, 1], ['Notes', 312, 1], ['Bases', 4, 1], ['Pictures', 268, 0], ['PDF', 35, 1], ['docx', 12, 1], ['xlsx', 3, 1]];
const files = `<div class="r">${phone('1. 长按一行，开始选', `<div class="top"><u>${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</u><span style="flex:1">3 selected</span><span style="font-size:15px;color:#5b3fd0;padding:0 14px">Select all</span></div><div class="cap">2 Areas</div>${pick(false, 'Photos', 'folder')}${pick(true, 'Japan trip', 'forma')}${pick(true, 'Metro tips', 'md')}${pick(false, 'Books', 'base')}${pick(true, 'Flight tickets', 'docx')}${pick(false, 'Garden', 'forma')}${pick(false, 'Temple', 'jpg')}<div class="act"><span class="pri">Move</span><span>Delete</span><span>More</span></div>`)}
${phone('2. 按 Move，点一个文件夹', `<div class="top"><u>${I.back}</u><span style="flex:1">Move 3 files to</span></div><div class="box">Find a folder</div><div class="cap">Recent</div>${li(I.folder, 'Travel', '3 Resources').replace('class="li"', 'class="li pick"')}<div class="cap">Folders</div>${li(I.folder, '1 Todo')}${li(I.folder, '2 Areas', 'here now')}${li(I.folder, '3 Resources', '›')}${li(I.add, 'New folder')}<div class="end"><p>Links to these files keep working.</p><div class="btn">Move to Travel</div></div>`)}
${phone('Display：自己选显示什么', `<div class="top"><u>${I.back}</u><span style="flex:1">Show in the list</span></div><div class="sub">Everything is shown until you turn a type off.</div>${types.map(([t, n, on]) => pick(on, t, n).replace(' pick', '')).join('')}<div class="li"><span>System files<br><small>.obsidian, .trash, Syncthing</small></span><i class="sw"></i></div>`)}</div>`;
const line = (t, k, c = 'in') => `<div class="${c}">${t}${k ? `<small>${k}</small>` : ''}</div>`;
const col = (h, rows, over = '') => `<div><h3>${h}</h3><div class="win" style="position:relative;width:272px"><div class="side" style="width:270px;height:480px;border:0"><div class="big">Quick switch</div>${rows}<div class="foot">Tags</div><div class="fo">New…</div><div class="fo">Settings</div></div>${over}</div></div>`;
const top = `<div class="fo">▾ 1 Todo</div>${line('Master map', '')}<div class="fo">▾ 2 Areas</div>`;
const filesDesk = `<div class="r">${col('1. 选几个，拖到文件夹', `${top}${line('Japan trip', '', 'in pk')}${line('Metro tips', 'md', 'in pk')}${line('Books', 'base')}${line('Flight tickets', 'docx', 'in pk')}${line('Temple', 'jpg')}<div class="fo drop">▸ 3 Resources</div>`, '<span class="ghost" style="left:150px;top:326px">3 files</span>')}
${col('2. 搬好了，可以撤销', `${top}${line('Books', 'base')}${line('Temple', 'jpg')}<div class="fo">▾ 3 Resources</div>${line('Japan trip', '')}${line('Metro tips', 'md')}${line('Flight tickets', 'docx')}`, '<div class="toast" style="left:10px;right:10px;bottom:12px;justify-content:space-between"><span>Moved 3 files</span><b>Undo</b></div>')}
${col('3. Display：自己选显示什么', `${top}${line('Books', 'base')}<div class="fo">▸ 3 Resources</div><div class="hid">268 pictures hidden · Show</div>`, `<div class="pop" style="left:22px;top:46px">${types.map(([t, n, on]) => `<div>${bx(on)}${t}<small>${n}</small></div>`).join('')}<hr><div>${bx(0)}System files</div><hr><div style="color:#5b3fd0">Show all</div></div>`)}</div>`;
const figures = { 'files-phone': files, 'files-desktop': filesDesk, note: win('Metro tips', mdPage), base: win('Books', basePage), 'phone-note': `<div class="r">${phone('一篇 .md', `<div class="top"><u>${I.back}</u><span style="flex:1">Metro tips</span><u>${I.more}</u></div><div class="doc">${props}${words}</div>`)}${phone('一个 .base', `<div class="top"><u>${I.back}</u><span style="flex:1">Books</span><u>${I.find}</u><u>${I.more}</u></div>${li('', 'A Quiet Harbour', 'reading')}${li('', 'Maps for Rain', 'done · 4')}${li('', 'The Glass Orchard', 'done · 5')}${li('', 'Slow Trains', 'to read')}`)}</div>`, desktop: `<h3>Windows</h3>${tabs}`, 'choice-windows': single, phone: phones };
await Promise.all(Object.entries(figures).map(async ([name, html]) => {
  const p = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
  await p.setContent(`<style>${css}</style><div class="f">${html}</div>`); await p.evaluate(() => document.fonts.ready);
  await p.locator('.f').screenshot({ path: join(OUT, `${name}.png`) }); await p.close();
}));
await browser.close();
