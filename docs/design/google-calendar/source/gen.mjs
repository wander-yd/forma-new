// Draws the pictures in this folder: the real map, Daywheel box and Daywheel tab (smoke/map.ts), with what this design adds
// laid into the page. Nothing of this is in the app, and every event is made up. node gen.mjs <obsidian-plugin> [names]
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
const [,, SRC0, only] = process.argv;
const SRC = resolve(SRC0);
const DOC = join(dirname(fileURLToPath(import.meta.url)), '..');
const need = createRequire(join(SRC, 'package.json'));
const { build } = need('esbuild');
let chromium; try { ({ chromium } = createRequire('/')('playwright')); } catch { ({ chromium } = need('playwright')); }
const b = join(SRC, 'build', 'smoke'); mkdirSync(b, { recursive: true });
// The smoke page, and one more thing it can do: put a whole map in the Master map file.
const extra = `
(window as any).map.setTree = (kids: any[]) => {
  const doc = readMap(newForma()), r = doc.sheets[0].rootTopic as any;
  r.id = 'root'; r.title = 'Life'; r.children = { attached: kids };
  vault.files.set('Life.forma', writeMap(doc, 'forma'));
};`;
await build({ stdin: { contents: readFileSync(join(SRC, 'smoke/map.ts'), 'utf8') + extra, resolveDir: join(SRC, 'smoke'), sourcefile: 'map.ts', loader: 'ts' }, bundle: true, format: 'iife', target: 'es2020', outfile: join(b, 'map.js'), alias: { obsidian: join(SRC, 'smoke/fake-obsidian.ts') }, logLevel: 'warning' });
copyFileSync(join(SRC, 'smoke/map.html'), join(b, 'map.html'));
const browser = await chromium.launch();

const N = (id, title, when, status, kids = []) => ({ id, title, ...(when ? { formaDate: when } : {}), ...(status ? { formaTask: { status } } : {}), ...(kids.length ? { children: { attached: kids } } : {}) });
const on = (d, e) => ({ start: `2027-08-${d}`, ...(e ? { end: `2027-08-${e}` } : {}) });
const TREE = [
  N('th', 'Thesis', null, '', [N('lit', 'Literature review', { in: '2027-08' }), N('inter', 'Interviews', on('09', '13'), 'wip'), N('ethics', 'Ethics form', on('11')), N('ch2', 'Send chapter 2', on('20')), N('slides', 'Slides', on('25'))]),
  N('he', 'Health', null, '', [N('swim', 'Swim', on('07'), 'done'), N('gym', 'Gym plan', { in: '2027-W32' })]),
  N('ho', 'Home', null, '', [N('pass', 'Renew passport', { in: '2027-W32' }), N('lamp', 'Fix the lamp', on('14')), N('rent', 'Pay rent', on('31'))]),
];
// Made-up events: [day, end day, time, name, calendar].
const EV = [
  ['08-02', '', '10:00', 'Team meeting', 'w'], ['08-09', '', '10:00', 'Team meeting', 'w'], ['08-16', '', '10:00', 'Team meeting', 'w'], ['08-23', '', '10:00', 'Team meeting', 'w'], ['08-30', '', '10:00', 'Team meeting', 'w'],
  ['08-09', '', '', 'Public holiday', 'h'],
  ['08-11', '', '09:30', 'Dentist', 'p'], ['08-11', '', '14:00', 'Dr Tan', 'w'], ['08-11', '', '19:00', 'Dinner, Mei', 'p'],
  ['08-05', '', '16:00', 'Library talk', 'w'], ['08-13', '', '20:00', 'Film night', 'p'],
  ['08-19', '08-22', '', 'Beach trip', 'p'], ['08-26', '', '11:00', 'Lab visit', 'w'], ['08-28', '', '18:30', 'Mum’s birthday', 'p'],
];
const COL = { w: '#4a7fd6', p: '#33a27a', h: '#b0852f' };

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'calendar.css'), 'utf8');
const wait = (page, ms = 450) => page.waitForTimeout(ms);
const go = async (page, key, sel = '.fpl-step') => { await page.locator(`${sel}[data-go="${key}"]`).first().click(); await wait(page); };
const evLine = (e, cls = '') => `<div class="gc-ev ${cls}" style="--gc:${COL[e[4]]}">${e[2] ? `<b>${e[2]}</b> ` : ''}${e[3]}</div>`;

/** The month as a calendar, in the place of its columns. */
const DAYS = (() => { const out = []; for (let d = new Date(Date.UTC(2027, 6, 26)); out.length < 42; d = new Date(+d + 864e5)) out.push(d.toISOString().slice(0, 10)); return out; })();
const WEEK = ['W4', 'W1', 'W2', 'W3', 'W4', 'W1'];
const BR = { Swim: '#f0a030', 'Fix the lamp': '#3fa35f', 'Pay rent': '#3fa35f' };
const TASKS = { '2027-08-07': [['Swim', 1]], '2027-08-11': [['Ethics form']], '2027-08-14': [['Fix the lamp']], '2027-08-20': [['Send chapter 2']], '2027-08-25': [['Slides']], '2027-08-31': [['Pay rent']] };
const monthHtml = (phone, picked = '2027-08-11') => {
  let h = `<div class="gc-month${phone ? ' gc-phone' : ''}"><div class="gc-row gc-names"><span></span>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span>${phone ? d[0] : d}</span>`).join('')}</div>`;
  for (let w = 0; w < 6; w++) {
    const days = DAYS.slice(w * 7, w * 7 + 7);
    const out = w === 0 || w === 5;
    h += `<div class="gc-row gc-week"><span class="gc-w${out ? ' is-out' : ''}">${w === 0 ? 'Jul W5' : w === 5 ? 'Sep W1' : WEEK[w]}</span>`;
    const bars = [];
    const evs = EV.filter((e) => e[1] && !(`2027-${e[1]}` < days[0] || `2027-${e[0]}` > days[6]));
    for (const e of evs) bars.push([Math.max(0, days.indexOf(`2027-${e[0]}`)), days.indexOf(`2027-${e[1]}`) < 0 ? 6 : days.indexOf(`2027-${e[1]}`), `<div class="gc-bar" style="--gc:${COL[e[4]]};GRID">${e[3]}</div>`]);
    if (days.includes('2027-08-09')) bars.push([0, 4, '<div class="gc-bar gc-task" style="GRID"><i></i>Interviews</div>']);
    days.forEach((d, i) => {
      const n = +d.slice(8), month = d.slice(5, 7) === '08';
      const has = bars.some(([a, z]) => i >= a && i <= z);
      const timed = EV.filter((e) => !e[1] && `2027-${e[0]}` === d).sort((x, y) => (x[2] < y[2] ? -1 : 1));
      const tasks = TASKS[d] ?? [];
      let inner;
      if (phone) inner = `<div class="gc-dots">${timed.map((e) => `<i style="background:${COL[e[4]]}"></i>`).join('')}${tasks.map(() => '<i class="gc-sq"></i>').join('')}</div>`;
      else {
        const all = [...timed.map((e) => evLine(e)), ...tasks.map(([t, done]) => `<div class="gc-card${done ? ' is-done' : ''}" style="--br:${BR[t] ?? '#e05a47'}"><i></i>${t}</div>`)];
        const cap = has ? 2 : 3;
        inner = `${has ? '<div class="gc-gap"></div>' : ''}${all.slice(0, all.length > cap ? cap - 1 : cap).join('')}${all.length > cap ? `<div class="gc-more">+ ${all.length - cap + 1} more</div>` : ''}`;
      }
      h += `<div class="gc-day${month ? '' : ' is-out'}${d === '2027-08-11' ? ' is-today' : ''}${phone && d === picked ? ' is-picked' : ''}" style="grid-column:${i + 2}"><span class="gc-n">${n === 1 && !phone ? `1 ${d.slice(5, 7) === '08' ? 'Aug' : 'Sep'}` : n}</span>${inner}</div>`;
    });
    h += bars.map(([a, z, x]) => x.replace('GRID', `grid-column:${a + 2} / ${z + 3}`)).join('') + '</div>';
  }
  return h + '</div>';
};
const looks = (page) => page.evaluate(() => {
  const l = document.querySelector('.fpl-looks'); const last = l.lastElementChild;
  const c = last.cloneNode(true); c.textContent = 'Calendar'; for (const x of l.children) x.setAttribute('aria-pressed', 'false'); c.setAttribute('aria-pressed', 'true'); l.append(c);
});

/** The hours he filled himself, as today. */
const write = async (page) => {
  for (const [h, t] of [['h8', 'Gym'], ['h10', 'Chapter 2'], ['h11', 'Chapter 2']]) { const i = page.locator(`input[data-key="${h}"]`).first(); await i.evaluate((e) => e.scrollIntoView({ block: 'center' })); await i.click(); await page.keyboard.type(t); await page.keyboard.press('Enter'); }
  await page.evaluate(() => document.activeElement?.blur());
  await wait(page);
};
/** The events of the day: a line on the wheel, a name in the hour it starts, and over the tasks. */
const DAY = [[9.5, 10.5, 'Dentist', 'p', '09:30 – 10:30'], [14, 15.5, 'Dr Tan', 'w', '14:00 – 15:30'], [19, 21, 'Dinner, Mei', 'p', '19:00 – 21:00']];
const dayEvents = (page) => page.evaluate(([day, col]) => {
  const root = document.querySelector('.smoke-levels-tab') ?? document.querySelector('.fdw');
  const svg = root.querySelector('.pl-holder svg');
  const at = (h, r) => { const a = (h % 12) / 12 * 2 * Math.PI; return `${270 + Math.sin(a) * r} ${270 - Math.cos(a) * r}`; };
  for (const [from, to, name, c, when] of day) {
    const r = from < 12 ? 62 : 156;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', `M${at(from + .06, r)}A${r} ${r} 0 0 1 ${at(to - .06, r)}`); p.setAttribute('fill', 'none'); p.setAttribute('stroke', col[c]); p.setAttribute('stroke-width', '7'); p.setAttribute('stroke-linecap', 'round');
    svg.append(p);
    root.querySelector(`input[data-key="h${Math.floor(from)}"]`).insertAdjacentHTML('afterend', `<span class="gc-chip" style="--gc:${col[c]}"><b>${when}</b> ${name}</span>`);
  }
  const lines = day.map(([, , name, c, when]) => `<div class="gc-ev gc-wide gc-dayline" style="--gc:${col[c]}"><b>${when}</b> ${name}</div>`).join('');
  const phone = root.classList.contains('pl-phone'); // (little room there: one row, opened by a tap)
  root.querySelector('.fpl-tasks').insertAdjacentHTML('afterbegin', `<div class="gc-list gc-daylist">${phone ? `<div class="gc-ev gc-wide gc-dayline" style="--gc:${col.w}"><b>3 events</b> next 14:00 Dr Tan<em>▾</em></div>` : lines}</div>`);
  root.querySelector('.fpl-tasks').scrollTop = 0;
  root.querySelector('input[data-key="h11"]').scrollIntoView({ block: 'center' });
}, [DAY, COL]);

const wide = { w: 1180, h: 760, box: [1100, 690] };
const scenes = {
  // The month today, untouched.
  now: { ...wide, go: async (page) => go(page, '2027-08') },
  month: { ...wide, go: async (page) => go(page, '2027-08'), after: async (page) => {
    await looks(page);
    await page.evaluate((h) => { document.querySelector('.fpl-body').innerHTML = h; document.querySelector('.fpl-range').textContent = ''; }, monthHtml(false));
    await page.evaluate(() => document.querySelector('.fpl-body').insertAdjacentHTML('beforebegin', '<div class="gc-any"><span>Any time in August</span><div class="gc-card"><i></i>Literature review</div><span class="gc-any2">Any day in W2</span><div class="gc-card" style="--br:#f0a030"><i></i>Gym plan</div><div class="gc-card" style="--br:#3fa35f"><i></i>Renew passport</div></div>'));
  } },
  week: { ...wide, box: [1100, 470], go: async (page) => go(page, '2027-W32'), after: async (page) => {
    for (const col of await page.locator('.fpl-col[data-col^="2027-08-"]').all()) {
      const day = (await col.getAttribute('data-col')).slice(5);
      const lines = EV.filter((e) => e[0] === day).sort((x, y) => (x[2] < y[2] ? -1 : 1)).map((e) => evLine(e, 'gc-wide')).join('');
      if (lines) await col.locator('.fpl-colhead').evaluate((h, x) => h.insertAdjacentHTML('afterend', `<div class="gc-list">${x}</div>`), lines);
    }
  } },
  day: { ...wide, go: write, after: dayEvents },
  // The window a click on an event opens, and the settings.
  windows: { html: () => `<div class="gc-two"><div class="gc-win"><h3><i style="background:${COL.w}"></i>Dr Tan</h3><p>Wed 11 Aug 2027, 14:00 – 15:30</p><p>Room 4.12</p><p class="gc-dim">Bring the ethics form.</p><p class="gc-dim">Calendar: Work · read 5 minutes ago</p><div class="gc-btns"><button>Open Google Calendar</button></div></div>
    <div class="gc-win gc-set"><h3>Google Calendar</h3><p class="gc-dim">Events are shown in the Daywheel, to look at only. The addresses and the events stay on this device: not in your vault, not in a .forma file.</p>
    ${[['w', 'Work', 'Read 5 minutes ago · 214 events'], ['p', 'Personal', 'Read 5 minutes ago · 96 events'], ['h', 'Holidays', 'Not reached since yesterday 18:20. Showing what was read then.']].map(([c, n, t]) => `<div class="gc-cal"><i style="background:${COL[c]}"></i><div><b>${n}</b><small>${t}</small></div><span class="gc-tog"></span><u>Remove</u></div>`).join('')}
    <div class="gc-add"><span>Paste the secret address of a calendar</span><button>Add</button></div><p class="gc-dim">Google Calendar on a computer → Settings → the calendar → Integrate calendar → Secret address in iCal format.</p><div class="gc-btns"><button>Read now</button><button>Copy for my other device</button></div></div></div>` },
  'phone-month': { mobile: true, go: async (page) => go(page, '2027-08', '.smoke-levels-tab .fpl-step'), after: async (page) => {
    await looks(page);
    const row = (e) => `<div class="gc-prow" style="--gc:${COL[e[4]]}"><b>${e[2] || 'All day'}</b><span>${e[3]}</span></div>`;
    const day = EV.filter((e) => e[0] === '08-11').map(row).join('');
    const task = (t, wip) => `<div class="gc-prow gc-ptask"><i class="${wip ? 'is-wip' : ''}"></i><span>${t}</span></div>`;
    await page.evaluate((h) => { document.querySelector('.smoke-levels-tab .fpl-body').innerHTML = h; }, `<div class="gc-pwrap">${monthHtml(true)}<div class="gc-phead">Wed 11 <em>›</em></div>${day}${task('Interviews', 1)}${task('Ethics form')}</div>`);
  } },
  'phone-day': { mobile: true, go: write, after: dayEvents },
};

for (const [name, s] of Object.entries(scenes)) {
  if (only && !only.split(',').includes(name)) continue;
  const page = await browser.newPage(s.mobile ? { viewport: { width: 411, height: 860 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: s.w ?? 1180, height: s.h ?? 760 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log(name, 'page error', String(e)));
  await page.clock.setFixedTime(new Date('2027-08-11T11:20:00'));
  await page.addInitScript(() => { try { localStorage.setItem('forma-branch-tabs', 'off'); localStorage.setItem('forma-minimap', 'off'); localStorage.setItem('forma-page-list', JSON.stringify({ open: false, fold: { closed: [], open: [] } })); window.formaNoDrawCheck = true; } catch { /* none */ } });
  await page.goto(pathToFileURL(join(b, 'map.html')).href + (s.mobile ? '?mobile' : ''));
  await page.waitForFunction(() => 'map' in window); await page.evaluate(() => map.ready());
  await page.addStyleTag({ content: css });
  if (s.html) { await page.evaluate((h) => { document.body.innerHTML = h; }, s.html()); await page.locator('.gc-two').screenshot({ path: join(DOC, name + '.png') }); await page.close(); continue; }
  await page.evaluate((t) => { map.theme(true); map.setMaster(true, 'Life.forma'); map.setTree(t); }, TREE);
  await page.evaluate(() => map.openPath('Life.forma'));
  await wait(page, 600);
  if (s.mobile) await page.evaluate(() => map.openLevelsTab(true));
  else await page.evaluate(([w, h]) => { const id = map.addDaywheel(0, 1000); map.resizeDaywheel(id, w, h); map.look(-40, 1000 - 60, 1); }, s.box);
  await wait(page, 600);
  await s.go?.(page);
  await s.after?.(page);
  await wait(page, 200);
  const out = join(DOC, name + '.png');
  if (s.mobile) await page.screenshot({ path: out, clip: s.clip });
  else await page.locator('.fdw').screenshot({ path: out });
  console.log(out);
  await page.close();
}
// The two phone pictures side by side.
if (!only || only.includes('phone')) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  const img = (n) => `<img style="width:411px;border:1px solid #cfd2d8;border-radius:22px" src="data:image/png;base64,${readFileSync(join(DOC, n + '.png')).toString('base64')}">`;
  await page.setContent(`<body style="margin:0"><div id="a" style="display:inline-flex;gap:28px;padding:10px;background:#fff">${img('phone-month')}${img('phone-day')}</div>`);
  await page.locator('#a').screenshot({ path: join(DOC, 'phone.png') });
  for (const n of ['phone-month', 'phone-day']) rmSync(join(DOC, n + '.png'));
}
await browser.close();
