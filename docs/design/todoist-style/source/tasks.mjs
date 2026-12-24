// Draws the pictures of the Tasks tab in this folder's parent (nothing of it is in the app). node tasks.mjs [names]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
const HERE = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire('/')('playwright');
const css = readFileSync(join(HERE, 'tasks.css'), 'utf8');
const ring = readFileSync(join(HERE, '../../planner-levels/source/rings/day.svg'), 'utf8');
const C = { Thesis: '#7a56d8', Health: '#3aa675', Home: '#e8913a', Shopping: '#4a90d9' };
const row = (t, where, o = {}) => `<div class="row"><span class="tick"></span><div class="x">${t}<div class="f"><span><span class="dot" style="--c:${C[where.split(' ')[0]] ?? '#888'}"></span>${where}</span>${(o.tags ?? []).map((x) => `<span class="tag">${x}</span>`).join('')}</div></div>${o.p ? `<span class="p p${o.p}">P${o.p}</span>` : ''}${o.w ? `<span class="w ${o.late ? 'late' : ''}">${o.w}</span>` : ''}</div>`;
const sec = (name, sub = '', act = '', cls = '') => `<div class="sec ${cls}">${name}<small>${sub}</small>${act ? `<u>${act}</u>` : ''}</div>`;
const side = (on) => `<div class="side">${[['☀', 'Today', 4], ['▦', 'Upcoming', ''], ['∅', 'No time', 23]].map(([i, n, c]) => `<div class="${n === on ? 'on' : ''}"><span class="ic">${i}</span>${n}<b>${c}</b></div>`).join('')}
<div class="h">Filters<b>+</b></div>${[['P1 not done', 3], ['等回复', 5], ['Quick ones', 8]].map(([n, c]) => `<div class="${n === on ? 'on' : ''}"><span class="ic">▽</span>${n}<b>${c}</b></div>`).join('')}</div>`;
const late = sec('Overdue', '1', 'Move to today', 'late') + row('Renew passport', 'Home', { p: 1, w: 'Tue 22 Dec', late: true });
const todayRows = row('交报告', 'Thesis › Methods', { p: 1, w: '15 – 16', tags: ['工作'] }) + row('Call the dentist', 'Health', { w: '17 – 18' }) + row('买牛奶', 'Shopping list', { tags: ['errand'] });
const today = `<h1>Today <small>Thu 24 Dec</small></h1>${late}${sec('Today', '3')}${todayRows}${sec('Any day this week', '2')}${row('Read 2 papers', 'Thesis › Reading', { p: 2, w: 'Dec W4' })}${row('Gym', 'Health', { w: 'Dec W4' })}`;
const strip = `<div class="strip">${[['Mon', 21], ['Tue', 22], ['Wed', 23], ['Thu', 24], ['Fri', 25], ['Sat', 26], ['Sun', 27]].map(([d, n]) => `<span class="${n === 24 ? 'on' : ''}">${d}<b>${n}</b></span>`).join('')}</div>`;
const upcoming = `<h1>Upcoming <small>December</small><u>‹ &nbsp;Today&nbsp; ›</u></h1>${strip}${sec('Thu 24', 'Today')}${row('交报告', 'Thesis › Methods', { p: 1, w: '15 – 16', tags: ['工作'] })}${row('买牛奶', 'Shopping list')}${sec('Fri 25', 'Tomorrow')}${row('Pack for the trip', 'Home', { w: '10 – 11' })}${sec('Sat 26', '')}<div class="add"><i>+</i>Add task</div>${sec('Sun 27', '')}<div class="add"><i>+</i>Add task</div>${sec('Any day in Dec W5', '28 Dec – 3 Jan')}${row('Send the ethics form', 'Thesis', { p: 1 })}`;
const filter = `<h1>等回复 <u>⋯</u></h1><div class="chips"><span>#waiting</span><span>-Done</span></div>${sec('This week', '2')}${row('Ethics form from Dr J', 'Thesis › RA', { w: 'Fri 25 Dec', tags: ['waiting'] })}${row('Landlord about the lamp', 'Home', { w: 'Dec W4', tags: ['waiting'] })}${sec('No time', '3')}${row('Refund for the shoes', 'Shopping list', { tags: ['waiting'] })}${row('Dr J 看完第二章', 'Thesis › Methods', { tags: ['waiting'] })}${row('Quote for the desk', 'Home', { tags: ['waiting'] })}`;
const win = (tab, main, w = 860) => `<div class="win" style="width:${w}px"><div class="tabs">${['Life.forma', 'Daywheel', 'Tasks'].filter((t) => t !== 'Tasks' || tab === 'Tasks').map((t) => `<span class="${t === tab ? 'on' : ''}">${t}</span>`).join('')}</div>${main}</div>`;
const add = '<div class="add"><i>+</i>Add task</div>';
const phone = (on, body) => `<div class="phone"><div class="pick">${['Today', 'Upcoming', 'P1 not done', '等回复'].map((t) => `<span class="${t === on ? 'on' : ''}">${t}</span>`).join('')}</div><div class="body">${body}</div><div class="fab">+</div></div>`;
const scenes = {
  'tasks-tab': win('Tasks', `<div class="main">${side('Today')}<div class="body">${today}${add}</div></div>`),
  'upcoming': win('Tasks', `<div class="main">${side('Upcoming')}<div class="body">${upcoming}</div></div>`),
  'filter': win('Tasks', `<div class="main">${side('等回复')}<div class="body">${filter}</div></div>`),
  'in-daywheel': win('Daywheel', `<div class="dw">${ring}<div style="flex:1"><div class="seg"><span class="on">Today</span><span>Upcoming</span><span>Hours</span></div>${late}${sec('Today', '3')}${todayRows}</div></div>`, 960),
  'phone': phone('Today', today) + phone('Upcoming', upcoming.replace('<small>December</small>', '<small>Dec</small>')),
};
const hour = (h, t = '') => `<div class="hr"><b>${h}</b><span class="${t ? 'full' : ''}">${t}</span></div>`;
const typed = '<div class="typed"><mark>明天下午 3 点</mark> 交报告</div><div class="arrow">↓</div>';
const small = (node, hours) => `<div class="win half">${typed}<div class="node">交报告 <span class="w">${node}</span></div><div class="cap">Daywheel, Fri 25 Dec</div>${hours}</div>`;
Object.assign(scenes, {
  'hour-in-daywheel': small('Fri 25 Dec', hour('14:00') + hour('15:00', '交报告 ↗') + hour('16:00')),
  'hour-on-node': small('Fri 25 Dec 15:00', hour('14:00') + hour('15:00') + hour('16:00')),
  'node-title': `<div class="win half" style="padding:26px 24px 20px"><div class="node edit">Renew passport fri<i></i></div><div class="list"><div class="on">Fri 25 Dec <small>Tab</small></div></div><div class="cap">Tab: the word goes, the time label stays</div><div class="node">Renew passport <span class="w">Fri 25 Dec</span></div></div>`,
});
const only = process.argv[2]?.split(',');
const browser = await chromium.launch();
for (const [name, html] of Object.entries(scenes)) {
  if (only && !only.includes(name)) continue;
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
  await page.setContent(`<style>${css}</style><div class="frame">${html}</div>`);
  await page.locator('.frame').screenshot({ path: join(HERE, '..', `${name}.png`) });
  await page.close();
}
await browser.close();
