// Draws the pictures in this folder: the real map and Sprint box (smoke/map.ts), with what this design adds laid into the
// page. Nothing of this is in the app. node gen.mjs <obsidian-plugin> [names]
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
const [,, SRC0, only] = process.argv;
const SRC = resolve(SRC0);
const DOC = join(dirname(fileURLToPath(import.meta.url)), '..');
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild');
let chromium; try { ({ chromium } = createRequire('/')('playwright')); } catch { ({ chromium } = need('playwright')); }
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true });
// The smoke page, and one more thing it can do: put a whole map with Sprints and their boxes.
const extra = `
(window as any).map.setTree = (kids: any[], sprints: any[], boxes: any[]) => {
  const doc = readMap(newForma()), sheet = doc.sheets[0], r = sheet.rootTopic as any;
  r.id = 'root'; r.title = 'Life'; r.children = { attached: kids, detached: boxes };
  (sheet as any).formaSprints = sprints;
  vault.files.set('Life.forma', writeMap(doc, 'forma'));
};`;
await build({ stdin: { contents: readFileSync(join(SRC, 'smoke/map.ts'), 'utf8') + extra, resolveDir: join(SRC, 'smoke'), sourcefile: 'map.ts', loader: 'ts' }, bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch();

const N = (id, title, p, task, kids = []) => ({ id, title, ...(p ? { markers: [{ markerId: 'priority-' + p }] } : {}), ...(task ? { formaTask: { status: task } } : {}), ...(kids.length ? { children: { attached: kids } } : {}) });
const tree = () => [
  N('th', 'Thesis', 0, '', [N('ethics', 'Ethics form', 1), N('ch2', 'Chapter 2 draft', 2, 'wip'), N('lit', 'Read 5 papers', 2), N('conf', 'Conference talk', 3)]),
  N('he', 'Health', 0, '', [N('dent', 'Call the dentist', 1), N('gym', 'Gym plan', 2), N('swim', 'Learn to swim', 3)]),
  N('ho', 'Home', 0, '', [N('pass', 'Renew passport', 1), N('lamp', 'Fix the lamp', 0), N('shelf', 'New bookshelf', 0), N('piano', 'Piano lessons', 3)]),
];
const SPRINTS = [{ id: 'sprint3', name: 'Sprint 3', start: '2026-12-21', end: '2026-12-27', goal: 'Send the ethics form' }, { id: 'sprint4', name: 'Sprint 4', start: '2026-12-28', end: '2027-01-03' }];

const css = `
*{font-family:Inter,"Noto Sans CJK SC",sans-serif!important}
.pt-line{display:flex;align-items:center;gap:8px;margin:0 0 10px;padding:7px 12px;border-radius:9px;background:#fdf1ef;color:#a33a2c;font-size:13px}
.pt-line u{margin-left:auto;text-decoration:none;font-weight:600;color:#7a56d8}
.pt-group{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;margin:10px 0 5px}
.pt-group:first-child{margin-top:0}
.pt-group small{font-weight:400;color:#8a8f99;font-size:12px}
.pt-group u{margin-left:auto;text-decoration:none;font-weight:600;font-size:12px;color:#7a56d8}
.pt-p{font-size:11px;font-weight:700;border-radius:4px;padding:1px 5px;color:#fff}
.pt-1{background:#d9534f}.pt-2{background:#e8913a}.pt-3{background:#5b8fd6}
.pt-note{position:absolute;z-index:99;background:#24262d;color:#fff;border-radius:8px;padding:9px 14px;font-size:13.5px;box-shadow:0 6px 22px rgba(0,0,0,.25);white-space:nowrap}
.pt-note b{color:#b9a4ff;margin-left:12px}
.pt-new{outline:2px solid #7a56d8;outline-offset:1px}

.forma-endsprint{padding:20px 22px!important;background:#fff}
.pt-tick{align-items:center;gap:8px;justify-content:flex-start!important}
.pt-asked{margin-top:14px}
.pt-line.pt-phone{min-height:44px;margin:4px 0 0;box-sizing:border-box;border-radius:9px 9px 0 0;font-size:14px}
.pt-names{background:#fdf1ef;border-radius:0 0 9px 9px;margin-bottom:8px;padding:0 12px 6px;font-size:15px}
.pt-names div{min-height:44px;display:flex;align-items:center;gap:9px}
`;
const group = (p, name, n, extra = '') => `<div class="pt-group">${p ? p.map((x) => `<span class="pt-p pt-${x}">P${x}</span>`).join('') : ''}<span>${name}</span><small>${n}</small>${extra}</div>`;

/** Lays the groups into the Add cards list of the first box. [spec]: [head html, ids or null when folded]. */
const groups = (page, spec) => page.evaluate((spec) => {
  const list = document.querySelector('.fsb-side .fs-list');
  const cards = new Map([...list.querySelectorAll('[data-cand]')].map((e) => [e.dataset.cand, e]));
  document.querySelector('.fsb-side .fs-all').remove(); // each group has its own Add
  list.textContent = '';
  list.style.maxHeight = 'none';
  for (const [head, ids] of spec) {
    list.insertAdjacentHTML('beforeend', head);
    for (const id of ids ?? []) if (cards.has(id)) list.appendChild(cards.get(id));
  }
}, spec);
const line = (page, html, n = 0, tall = 46) => page.evaluate(([html, n, tall]) => {
  const box = document.querySelectorAll('.fsb')[n];
  const at = box.querySelector('.fsb-cols, .fs-cols, .fsp-list, .fsp-group');
  at.insertAdjacentHTML('beforebegin', html);
const fo = box.closest('foreignObject'); // the box's own frame is a rect of the map: as much taller as the line
  for (const e of [fo, ...fo.parentElement.querySelectorAll(':scope > rect')]) e.setAttribute('height', +e.getAttribute('height') + tall);
  box.style.height = 'auto';
}, [html, n, tall]);


// The moment the three choices are told apart by: Renew passport is given P1.
const small = (p) => () => [
  N('th', 'Thesis', 0, '', [N('ethics', 'Ethics form', 1), N('ch2', 'Chapter 2 draft', 2, 'wip')]),
  N('ho', 'Home', 0, '', [N('dent', 'Call the dentist', 1), N('pass', 'Renew passport', p)]),
];
const CHOICE = { w: 1300, h: 760, at: [[400, -230, 790], [400, 135, 790]], look: [-70, -290, 1], clip: { x: 10, y: 45, width: 1275, height: 585 } };
const say = (page, sel, html, dx = 0, dy = 34) => page.evaluate(([sel, html, dx, dy]) => {
  const r = document.querySelector(sel).getBoundingClientRect();
  document.body.insertAdjacentHTML('beforeend', `<div class="pt-note" style="left:${r.left + dx}px;top:${r.top + dy}px">${html}</div>`);
}, [sel, html, dx, dy]);
const mark = (page, sel) => page.evaluate((sel) => document.querySelector(sel).classList.add('pt-new'), sel);
const KEY = 'You press 1 → P1';

const scenes = {
  // What Add cards is today, untouched.
  now: { w: 1500, h: 900, pins: { sprint3: ['ch2', 'dent'] }, add: true, box: 0 },
  'add-cards': { w: 1500, h: 1100, pins: { sprint3: ['ch2', 'dent'] }, add: true, box: 0, after: async (page) => {
    await line(page, '<div class="pt-line">2 P1 not in this Sprint: Ethics form, Renew passport <u>Add 2</u></div>');
    await groups(page, [[group([1], 'Sprint 3', 2, '<u>Add 2</u>'), ['ethics', 'pass']], [group([2], 'Sprint 4', 2), ['lit', 'gym']], [group(null, 'No priority', 2), ['lamp', 'shelf']], [group([3], 'Someday', '3 ▸'), null]]);
  } },
  'choice-a': { ...CHOICE, tree: small(1), pins: { sprint3: ['ethics', 'ch2', 'dent'] }, after: async (page) => {
    await line(page, '<div class="pt-line pt-new">1 P1 not in this Sprint: Renew passport <u>Add</u></div>');
    await say(page, 'g[data-id="pass"]', KEY);
  } },
  'choice-b': { ...CHOICE, tree: small(1), pins: { sprint3: ['ethics', 'ch2', 'dent', 'pass'] }, after: async (page) => {
    await mark(page, '[data-scard="pass"]');
    await say(page, 'g[data-id="pass"]', KEY);
    await say(page, '.fsb', 'Renew passport added to Sprint 3 <b>Undo</b>', 330, 215);
  } },
  'choice-c': { ...CHOICE, tree: small(1), pins: { sprint3: ['ethics', 'dent', 'pass'], sprint4: ['ch2'] }, after: async (page) => {
    await mark(page, '[data-scard="pass"]'); await mark(page, '[data-scard="ch2"]');
    await say(page, 'g[data-id="pass"]', KEY);
    await say(page, '[data-scard="ch2"]', 'P2, so it cannot stay in Sprint 3', -20, 66);
  } },
  // The End Sprint window, with the P2 Nodes under it.
  'end-sprint': { w: 1300, h: 900, pins: { sprint3: ['ch2', 'dent', 'ethics', 'pass'] }, sprints: [SPRINTS[0]], done: ['dent', 'ethics'], shot: '.forma-endsprint', after: async (page) => {
    await page.locator('.fsb').first().getByRole('button', { name: 'End Sprint' }).click();
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const el = document.querySelector('.forma-endsprint'), list = el.querySelector('.fe-list');
      const row = (t, where) => `<label class="fe-row pt-tick"><input type="checkbox" checked><span class="fe-cardtitle">${t}</span><span class="fe-meta">${where}</span><span style="margin-left:auto"><span class="pt-p pt-2">P2</span> → <span class="pt-p pt-1">P1</span></span></label>`;
      list.insertAdjacentHTML('afterend', `<div class="fe-ask pt-asked">P2, planned for the next Sprint: 2. Bring into Sprint 4?</div><div class="fe-list">${row('Read 5 papers', 'Thesis')}${row('Gym plan', 'Health')}</div>`);
    });
  } },
  // The window as it is today.
  'end-now': { w: 1300, h: 900, pins: { sprint3: ['ch2', 'dent', 'ethics', 'pass'] }, sprints: [SPRINTS[0]], done: ['dent', 'ethics'], shot: '.forma-endsprint', after: async (page) => {
    await page.locator('.fsb').first().getByRole('button', { name: 'End Sprint' }).click();
    await page.waitForTimeout(400);
  } },
  // A phone: the same line over the list, to look at.
  phone: { mobile: true, pins: { sprint3: ['ch2', 'dent'] }, go: async (page) => { await page.evaluate(() => map.command('show-sprint')); await page.waitForTimeout(500); }, clip: { x: 0, y: 0, width: 411, height: 620 }, after: async (page) => {
    await line(page, '<div class="pt-line pt-phone"><span>2 P1 not in this Sprint</span><u>▾</u></div><div class="pt-names"><div><span class="pt-p pt-1">P1</span> Ethics form</div><div><span class="pt-p pt-1">P1</span> Renew passport</div></div>', 0, 152);
    await page.evaluate(() => { for (const e of document.querySelectorAll('button')) if (!e.closest('.fsb') && e.getBoundingClientRect().top < 60) e.style.visibility = 'hidden'; });
  } },
};

for (const [name, s] of Object.entries(scenes)) {
  if (only && !only.split(',').includes(name)) continue;
  const page = await browser.newPage(s.mobile ? { viewport: { width: 411, height: 860 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w ?? 1700, height: s.h ?? 1000 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await page.clock.setFixedTime(new Date('2026-12-24T10:00:00'));
  await page.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await page.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await page.waitForFunction(() => 'map' in window); await page.evaluate(() => map.ready());
  await page.addStyleTag({ content: css });
  await page.evaluate(() => { map.theme(true); map.setMaster(true, 'Life.forma'); });
  await page.evaluate(([t, sprints, pins, at, done]) => {
    const pinned = new Map(Object.entries(pins).flatMap(([id, l]) => l.map((x) => [x, id])));
    const walk = (n) => { if (done.includes(n.id)) n.formaTask = { status: 'done' }; if (pinned.has(n.id)) n.formaTask = { ...n.formaTask, sprint: pinned.get(n.id) }; for (const c of n.children?.attached ?? []) walk(c); };
    t.forEach(walk);
    map.setTree(t, sprints, sprints.map((x, i) => ({ id: 'box' + x.id, title: x.name, position: { x: at[i][0], y: at[i][1] }, formaSprintBox: { sprint: x.id, style: 'top', width: at[i][2] } })));
  }, [s.tree ? s.tree() : tree(), s.sprints ?? SPRINTS, s.pins, s.at ?? [[620, -330, 760], [1440, -330, 760]], s.done ?? []]);
  await page.evaluate(() => map.openPath('Life.forma'));
  await page.waitForTimeout(600);
  await page.evaluate(([x, y, z]) => map.look(x, y, z), s.look ?? [240, -380, 1]);
  await s.go?.(page);
  await page.waitForTimeout(500);
  if (s.add) { await page.locator('.fsb').first().locator('.fsb-add').click(); await page.waitForTimeout(500); }
  await s.after?.(page);
  await page.waitForTimeout(200);
  const out = join(DOC, name + '.png');
  if (s.box !== undefined) await page.locator('.fsb').nth(s.box).screenshot({ path: out });
  else if (s.shot) await page.locator(s.shot).screenshot({ path: out });
  else await page.screenshot({ path: out, clip: s.clip });
  console.log(out);
  await page.close();
}
await browser.close();
