// The Tasks tab (docs/design/todoist-style.md §4, TD4), with a real mouse and real touch: Today over several Forma files, a
// tick, the menu, Move to today with one Undo, a file changed meanwhile, and the same on a phone in portrait.
export async function tasksTabChecks({ part, open, same, ok }) {
  const LIFE = 'Life.forma', THESIS = 'Areas/Thesis.forma';
  const TAB = '.smoke-tasks-tab';

  /** Thursday 24 December 2026 (week 21 – 27), two files, and an hour of the day with a task. */
  const plan = async (page, m) => {
    await page.clock.setSystemTime(new Date(2026, 11, 24, 10, 0));
    await m(([life, thesis]) => {
      const one = (day) => ({ formaDate: { start: day } });
      map.putForma(life, [{ id: 'home', title: 'Home' }, { id: 'health', title: 'Health' }]);
      map.editFile(life, 'home', { children: { attached: [
        { id: 'pass', title: 'Renew passport', ...one('2026-12-22'), markers: [{ markerId: 'priority-1' }] },
        { id: 'tax', title: 'Tax form', formaDate: { in: '2026-W51' }, formaTask: { status: 'wip' } },
        { id: 'milk', title: 'Buy **milk**', ...one('2026-12-24'), labels: ['errand'] },
        { id: 'far', title: 'Next year', formaDate: { in: '2027' } },
      ] } });
      map.editFile(life, 'health', { children: { attached: [
        { id: 'dentist', title: 'Call the dentist', ...one('2026-12-24') },
        { id: 'gym', title: 'Gym', formaDate: { in: '2026-W52' } },
        { id: 'trip', title: 'Ski trip', formaDate: { start: '2026-12-18', end: '2026-12-20' } },
      ] } });
      map.putForma(thesis, [{ id: 'methods', title: 'Methods' }]);
      map.editFile(thesis, 'methods', { children: { attached: [
        { id: 'report', title: '交报告', ...one('2026-12-24'), markers: [{ markerId: 'priority-1' }], labels: ['工作'] },
        { id: 'draft', title: 'Draft', ...one('2026-12-23'), children: { attached: [{ id: 'd1', title: 'Part 1' }, { id: 'd2', title: 'Part 2', formaTask: { status: 'done' } }] } },
      ] } });
      map.putDay('2026-12-24', [{ hour: 15, category: null, label: '交报告', node: { file: thesis, id: 'report' } }]);
    }, [LIFE, THESIS]);
  };
  /** Each section: "Overdue 3", then its rows, "title | where | side" (✓: done). */
  const list = (page) => page.locator(`${TAB} .ftd-section`).evaluateAll((all) => all.map((s) => [
    `${s.querySelector('.ftd-secname').textContent} ${s.querySelector('.ftd-count').textContent}`,
    ...[...s.querySelectorAll('.ftd-row')].map((r) => `${r.dataset.status === 'done' ? '✓ ' : ''}${r.querySelector('.ftd-title').textContent} | ${r.querySelector('.ftd-where').textContent} | ${[...r.querySelectorAll('.ftd-side > *')].map((x) => x.textContent).join(' ')}`),
  ]));
  const row = (page, id) => page.locator(`${TAB} .ftd-row[data-row$="\\a ${id}"]`);
  /** A point of a row right of its words. */
  const rightEnd = async (page, id) => { const b = await row(page, id).boundingBox(); return { x: b.width - 12, y: b.height / 2 }; };
  const settle = async (page, m) => { await m(() => map.tasksIdle()); await page.waitForTimeout(500); await m(() => map.tasksIdle()); };
  const status = (m, file, id) => m(([f, i]) => map.taskInFile(f, i).status, [file, id]);
  const dates = (m, file, ids) => m(([f, list]) => list.map((i) => map.whenInFile(f, i)), [file, ids]);

  const START = [
    ['Overdue 4', 'Tax form | Life › Home | Dec W3', 'Ski trip | Life › Health | 18 – 20 Dec', 'Renew passport | Life › Home | P1 Tue 22 Dec', 'Draft | Thesis › Methods | Wed 23 Dec'],
    ['Today 3', '交报告 | Thesis › Methods | P1 15 – 16', 'Buy milk | Life › Home | ', 'Call the dentist | Life › Health | '],
    ['Any day this week 1', 'Gym | Life › Health | Dec W4'],
  ];

  // ------------------------------------------------------------ Upcoming (TD5)

  /** More to come: a hard day, days that go on, a week and a month. */
  const later = async (page, m) => {
    await plan(page, m);
    await m(([life]) => {
      map.editFile(life, 'health', { children: { attached: [
        { id: 'dentist', title: 'Call the dentist', formaDate: { start: '2026-12-24' } },
        { id: 'gym', title: 'Gym', formaDate: { in: '2026-W52' } },
        { id: 'trip', title: 'Ski trip', formaDate: { start: '2026-12-18', end: '2026-12-20' } },
        { id: 'pack', title: 'Pack', formaDate: { start: '2026-12-25' } },
        { id: 'camp', title: 'Camp', formaDate: { start: '2026-12-29', end: '2026-12-30' } },
        { id: 'ethics', title: 'Send the ethics form', formaDate: { in: '2026-W53' } },
        { id: 'feb', title: 'Renew lease', formaDate: { in: '2027-02' } },
      ] } });
      map.putDay('2026-12-25', [{ hour: 10, category: null, label: 'Pack', node: { file: life, id: 'pack' } }]);
    }, [LIFE]);
  };
  /** Upcoming's sections that have rows: "key: name sub", then its rows "title | side". */
  const coming = (page) => page.locator(`${TAB} .ftd-section`).evaluateAll((all) => all.filter((s) => s.querySelector('.ftd-row')).map((s) => [
    `${s.dataset.period}: ${[...s.querySelectorAll('.ftd-secname, .ftd-secsub')].map((x) => x.textContent).join(' · ')}`,
    ...[...s.querySelectorAll('.ftd-row')].map((r) => `${r.querySelector('.ftd-title').textContent} | ${[...r.querySelectorAll('.ftd-side > *')].map((x) => x.textContent).join(' ')}`),
  ]));
  const COMING = [
    ['2026-W52: Any day in Dec W4 · 21 – 27 Dec', 'Gym | '],
    ['2026-12-24: Thu 24 · Today', '交报告 | P1 15 – 16', 'Buy milk | ', 'Call the dentist | '],
    ['2026-12-25: Fri 25 · Tomorrow', 'Pack | 10 – 11'],
    ['2026-W53: Any day in Dec W5 · 28 Dec – 3 Jan', 'Send the ethics form | '],
    ['2026-12-29: Tue 29', 'Camp | to 30 Dec'],
    ['2027: Any time in 2027', 'Next year | '],
    ['2027-02: Any time in February 2027', 'Renew lease | '],
  ];
  const section = (page, key) => page.locator(`${TAB} .ftd-section[data-period="${key}"]`);
  const wday = (page, i) => page.locator(`${TAB} .ftd-wday`).nth(i);
  /** How far under the strip section [key] begins (px). */
  const under = async (page, key) => Math.round((await section(page, key).boundingBox()).y - await page.locator(`${TAB} .ftd-top`).evaluate((el) => el.getBoundingClientRect().bottom));
  const week = (page) => page.locator(`${TAB} .ftd-wnum`).allTextContents();
  const centre = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const drag = async (page, from, to, lift = true) => {
    await from.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const a = await centre(from), b = await centre(to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 12, a.y + 12);
    await page.mouse.move(b.x, b.y, { steps: 4 });
    if (lift) await page.mouse.up();
  };

  await part('tasks tab: Upcoming on a desktop', async () => {
    const { page, m } = await open(false);
    await later(page, m);
    await m(() => map.openTasksTab(false));
    await settle(page, m);
    await page.locator(`${TAB} .ftd-page[data-page=upcoming]`).click();
    await settle(page, m);
    same(await coming(page), COMING, 'every task from today on, under its day or its period; nothing late');
    same([await page.locator(`${TAB} .ftd-name`).textContent(), await page.locator(`${TAB} .ftd-month`).textContent(), await week(page), await page.locator(`${TAB} .ftd-wday:disabled`).count(), await page.locator(`${TAB} .ftd-page[data-on]`).textContent()],
      ['Upcoming', 'December', ['21', '22', '23', '24', '25', '26', '27'], 3, 'Upcoming'], 'the strip of this week; the days gone by are grey');
    same([await section(page, '2026-12-26').locator('.ftd-add').count(), await section(page, '2027-01-06').count(), await section(page, '2027-01-07').count()], [1, 1, 0], 'two weeks of days are drawn, empty or not');
    await page.screenshot({ path: '/tmp/upcoming-desktop.png' });

    // The strip goes to a day, and a week on and back.
    await wday(page, 6).click();
    await settle(page, m);
    same(await under(page, '2026-12-27'), 0, 'a day of the strip stands under it');
    await page.locator(`${TAB} [aria-label="Next week"]`).click();
    await settle(page, m);
    same([await under(page, '2026-12-28'), await week(page)], [0, ['28', '29', '30', '31', '1', '2', '3']], 'a week on');
    await page.locator(`${TAB} .ftd-now`).click();
    await settle(page, m);
    same([await page.locator(`${TAB} .ftd-body`).evaluate((el) => el.scrollTop), (await week(page))[0]], [0, '21'], 'Today: back to the top');
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(300);
    ok((await week(page))[0] !== '21', `the strip follows the list as it scrolls (${await week(page)})`);
    await page.locator(`${TAB} .ftd-now`).click();
    await settle(page, m);

    // Add task on a day, and on any day of a week.
    const asked = () => m(() => map.levelsTabAsked().at(-1));
    await section(page, '2026-12-26').locator('.ftd-add').click();
    same(await asked(), 'capture 2026-12-26', 'Add task on Saturday fills Saturday in');
    await section(page, '2026-W53').locator('.ftd-secadd').click();
    same(await asked(), 'capture 2026-W53', 'and + on a week fills the week in');
    // The keyboard stays on its button when the list is drawn anew.
    await section(page, '2026-12-27').locator('.ftd-add').focus();
    await m(([f]) => map.editFile(f, 'ethics', { title: 'Send the form', formaDate: { in: '2026-W53' } }), [LIFE]);
    await page.waitForTimeout(500);
    await settle(page, m);
    same(await page.evaluate(() => [document.activeElement.closest('[data-period]')?.dataset.period, document.activeElement.textContent]), ['2026-12-27', 'Add task'], 'the same Add task has the keyboard');
    await m(([f]) => map.editFile(f, 'ethics', { title: 'Send the ethics form', formaDate: { in: '2026-W53' } }), [LIFE]);
    await page.waitForTimeout(500);
    await settle(page, m);

    // A row dragged to another day: written in its file, one Undo.
    await drag(page, row(page, 'milk').locator('.ftd-title'), section(page, '2026-12-26').locator('.ftd-add'), false);
    same([await section(page, '2026-12-26').getAttribute('class'), await row(page, 'milk').evaluate((el) => el.classList.contains('is-dragged'))], ['ftd-section is-day is-target', true], 'the day under the mouse is marked');
    await page.screenshot({ path: '/tmp/upcoming-drag.png' });
    await page.mouse.up();
    await settle(page, m);
    same([await dates(m, LIFE, ['milk']), (await coming(page)).find((s) => s[0].startsWith('2026-12-26'))?.[1], (await m(() => map.notices())).at(-1), (await m(() => map.levelsTabAsked())).length],
      [[{ start: '2026-12-26' }], 'Buy milk | ', 'Forma: "Buy milk" → Sat 26 Dec (in Life)', 2], 'dropped: the new day, told, and the title under the mouse opens nothing');
    await m(() => map.levelsTabUndo());
    await settle(page, m);
    same(await coming(page), COMING, 'Undo takes it back');
    // Onto a day of the strip: days that go on keep their length.
    await drag(page, row(page, 'camp'), wday(page, 6));
    await settle(page, m);
    same(await dates(m, LIFE, ['camp']), [{ start: '2026-12-27', end: '2026-12-28' }], 'let go on a day of the strip');
    // Onto "any day" of a week: a day becomes the week; days with an end are not taken.
    await drag(page, row(page, 'pack'), section(page, '2026-W53'));
    await settle(page, m);
    same(await dates(m, LIFE, ['pack']), [{ in: '2026-W53' }], 'any day of a week');
    await drag(page, row(page, 'camp'), section(page, '2026-W53'), false);
    same(await page.locator(`${TAB} .is-target`).count(), 0, 'days with an end would lose it there: no place to drop');
    await page.mouse.up();
    // Escape takes the drag back.
    await drag(page, row(page, 'dentist'), section(page, '2026-12-26'), false);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await settle(page, m);
    same([await dates(m, LIFE, ['camp', 'dentist']), await page.locator(`${TAB} .is-target, ${TAB} .is-dragged`).count()], [[{ start: '2026-12-27', end: '2026-12-28' }, { start: '2026-12-24' }], 0], 'nothing moved, no mark left');
    // A tick, and the page is remembered.
    await row(page, 'dentist').locator('.ftd-tick').click();
    await settle(page, m);
    same([await status(m, LIFE, 'dentist'), await row(page, 'dentist').getAttribute('data-status')], ['done', 'done'], 'ticked here too');
    await m(() => map.openTasksTab(false));
    await settle(page, m);
    same(await page.locator(`${TAB} .ftd-name`).textContent(), 'Upcoming', 'the tab opens on the page last looked at');
    await page.locator(`${TAB} .ftd-page[data-page=today]`).click();
    same([await page.locator(`${TAB} .ftd-name`).textContent(), await page.locator(`${TAB} .ftd-page[data-page=today] .ftd-count`).textContent()], ['Today', '6'], 'and back to Today, which says how much there is');
  });

  await part('tasks tab: Upcoming on a phone', async () => {
    const { page, m } = await open(true);
    await later(page, m);
    await m(() => map.openTasksTab(true));
    await settle(page, m);
    await page.locator(`${TAB} .ftd-page[data-page=upcoming]`).tap();
    await settle(page, m);
    same(await coming(page), COMING, 'the same list');
    const sizes = await page.locator(`${TAB} :is(.ftd-page, .ftd-wday:enabled, .ftd-weeknav button:enabled, .ftd-secadd, .ftd-add, .ftd-tick, .ftd-plus)`).evaluateAll((all) => all.slice(0, 40).map((el) => { const b = el.getBoundingClientRect(); return [el.className, Math.round(b.width), Math.round(b.height)]; }));
    ok(sizes.every(([, w, h]) => w >= 44 && h >= 44), `a finger can hit every button (${JSON.stringify(sizes.filter(([, w, h]) => w < 44 || h < 44))})`);
    same(await page.locator(`${TAB} .ftd-body`).evaluate((el) => el.scrollWidth - el.clientWidth), 0, 'nothing sticks out at the side');
    await page.screenshot({ path: '/tmp/upcoming-phone.png' });
    await wday(page, 6).tap();
    await settle(page, m);
    same(await under(page, '2026-12-27'), 0, 'a tap on a day of the strip goes there');
    await section(page, '2026-12-27').locator('.ftd-add').tap();
    await page.locator(`${TAB} .ftd-plus`).tap();
    same(await m(() => map.levelsTabAsked()), ['capture 2026-12-27', 'capture'], 'Add task has the day; + on Upcoming has none');
    // A finger that drags scrolls; nothing is moved.
    await page.locator(`${TAB} .ftd-now`).tap();
    await settle(page, m);
    const cdp = await page.context().newCDPSession(page);
    const b = await row(page, 'dentist').boundingBox();
    const at = { x: b.x + 100, y: b.y + 10, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...at, y: at.y - 25 * i }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    same([await page.locator(`${TAB} .ftd-body`).evaluate((el) => el.scrollTop > 0), await page.locator(`${TAB} .is-dragged`).count(), await dates(m, LIFE, ['dentist'])], [true, 0, [{ start: '2026-12-24' }]], 'a finger scrolls');
  });

  await part('quick capture with a day filled in', async () => {
    const { page, m } = await open(false);
    const panel = () => m(() => map.capturePanel());
    const fill = async () => { await m(() => map.openCapture([], false, '', '2026-12-26')); await page.waitForTimeout(150); };
    const save = async () => { await page.keyboard.press('Control+Enter'); await page.waitForTimeout(200); };
    const date = (title) => m((t) => map.whenOfTitle(t), title);
    await fill();
    same((await panel()).when, 'Sat 26 Dec ×', 'the day is a chip from the start');
    await page.keyboard.type('Buy bread');
    await save();
    same(await date('Buy bread'), { start: '2026-12-26' }, 'saved with it');
    await fill();
    await page.keyboard.type('Call Ann tomorrow');
    same((await panel()).when, 'Fri 25 Dec ×', 'a day typed goes before it');
    await save();
    same(await date('Call Ann'), { start: '2026-12-25' }, 'and is what is saved');
    await fill();
    await page.keyboard.type('Run 3pm');
    same((await panel()).when, 'Sat 26 Dec, 15:00 ×', 'an hour alone is on the day filled in');
    await m(() => map.closeCapture());
    await m(() => map.openCapture());
    await page.waitForTimeout(150);
    same((await panel()).when, 'Thu 24 Dec, 15:00 ×', 'the draft opened elsewhere has no day filled in');
    await m(() => map.closeCapture());
    await fill();
    await page.locator('.forma-capture-when').click();
    same((await panel()).when, 'Sat 26 Dec ×', 'the words typed are words again; the day filled in is left');
    await page.locator('.forma-capture-when').click();
    same((await panel()).when, '', 'a second press takes the day off');
    await save();
    same(await date('Run 3pm'), null, 'saved with no time');
    // A week filled in has no day for an hour: the week stays, and the words too.
    await m(() => map.openCapture([], false, '', '2026-W53'));
    await page.waitForTimeout(150);
    await page.keyboard.type('Swim 3pm');
    same((await panel()).when, 'Dec W5 ×', 'an hour alone leaves the week filled in');
    await save();
    same(await date('Swim 3pm'), { in: '2026-W53' }, 'and stays words');
  });

  // ------------------------------------------------------------ No time and saved filters (TD6)

  /** The list of pages: "name count". */
  const pages = (page) => page.locator(`${TAB} .ftd-page`).evaluateAll((all) => all.map((b) => [...b.children].map((x) => x.textContent).join(' ').trim()));
  const pageNamed = (page, name) => page.locator(`${TAB} .ftd-page`, { hasText: name });
  /** More with no time: what No time lists and what it does not. */
  const undated = async (page, m) => {
    await plan(page, m);
    await m(([life]) => {
      map.editFile(life, 'home', { children: { attached: [
        { id: 'refund', title: 'Refund for the shoes', labels: ['waiting'] },
        { id: 'quote', title: 'Quote for the desk', labels: ['waiting'], markers: [{ markerId: 'priority-2' }] },
        { id: 'thesis', title: 'Write', formaTask: { status: 'wip' } },
        { id: 'sent', title: 'Sent the form', labels: ['waiting'], formaTask: { status: 'done' } },
        { id: 'lamp', title: 'Landlord about the lamp', labels: ['waiting'], formaDate: { in: '2026-W52' } },
        { id: 'plain', title: 'Just a Node' },
      ] } });
    }, [LIFE]);
  };
  const filterRows = async (page) => (await list(page)).map(([head, ...rows]) => [head, ...rows.map((r) => r.split(' | ')[0])]);
  const chips = (page) => page.locator(`${TAB} .ftd-chip`).allTextContents();
  const boxButton = (page, words) => page.locator('.forma-filterbox button', { hasText: words });

  await part('tasks tab: No time and saved filters (desktop)', async () => {
    const { page, m } = await open(false);
    await undated(page, m);
    await m(() => map.openTasksTab(false));
    await settle(page, m);
    same(await pages(page), ['Today 4', 'Upcoming', 'No time 2', 'P1 not done 1'], 'the pages, and the filter a new list starts with');
    await pageNamed(page, 'No time').click();
    same(await page.locator(`${TAB} .ftd-title`).allTextContents(), ['Quote for the desk', 'Write'], 'no time: only what has a priority or is WIP');

    // + makes a filter: a tag and "not Done", its name typed.
    await page.locator(`${TAB} .ftd-newfilter`).click();
    ok(await page.evaluate(() => document.activeElement.classList.contains('forma-filterbox-name')), 'the name has the keyboard');
    ok(await boxButton(page, 'Save').isDisabled(), 'no chip yet: nothing to save');
    await page.keyboard.type('等回复');
    await boxButton(page, 'Tag').click();
    await page.locator('.forma-filterbox-values [data-chip="tag:waiting"]').click();
    await boxButton(page, 'Save').click();
    await settle(page, m);
    same((await m(() => map.filtersFile())).map((f) => f.name), ['P1 not done', '等回复'], 'written beside the days');
    same([await page.locator(`${TAB} .ftd-name`).textContent(), await chips(page)], ['等回复', ['#waiting']], 'and shown');
    same(await filterRows(page), [['This week 1', 'Landlord about the lamp'], ['No time 2', 'Quote for the desk', 'Refund for the shoes'], ['Done 0', '✓ Sent the form']], 'every task with the tag, by time');

    // A chip on the page opens the window again: Done is left out.
    await page.locator(`${TAB} .ftd-chip`).click();
    await boxButton(page, 'Not').click();
    await boxButton(page, 'Status').click();
    await page.locator('.forma-filterbox-values [data-chip="status:done"]').click();
    await boxButton(page, 'Save').click();
    await settle(page, m);
    same([await chips(page), (await filterRows(page)).map((s) => s[0]), (await pages(page)).at(-1)], [['#waiting', '-Done'], ['This week 1', 'No time 2'], '等回复 3'], 'the edited filter');
    await page.screenshot({ path: '/tmp/filter-desktop.png' });
    // A tick stays on the page until it is left.
    await row(page, 'refund').locator('.ftd-tick').click();
    await settle(page, m);
    same([await status(m, LIFE, 'refund'), await row(page, 'refund').getAttribute('data-status'), (await pages(page)).at(-1)], ['done', 'done', '等回复 2'], 'ticked, struck through where it was');

    // The menu of a filter: move, delete and Undo. The tasks stay.
    const menu = async (name) => { await pageNamed(page, name).click({ button: 'right' }); return (await m(() => map.menu())).filter((i) => i !== '---').map((i) => i.title); };
    same(await menu('等回复'), ['Edit…', 'Move up', 'Delete filter'], 'right-click on a filter');
    await m(() => map.pick(['Move up']));
    await settle(page, m);
    same((await pages(page)).slice(3), ['等回复 2', 'P1 not done 1'], 'moved up');
    await menu('等回复');
    await m(() => map.pick(['Delete filter']));
    await settle(page, m);
    same([(await pages(page)).slice(3), await page.locator(`${TAB} .ftd-name`).textContent()], [['P1 not done 1'], 'Today'], 'deleted: its page goes to Today');
    await m(() => map.levelsTabUndo());
    await settle(page, m);
    same([(await pages(page)).slice(3), (await list(page)).length > 0, await status(m, LIFE, 'refund')], [['等回复 2', 'P1 not done 1'], true, 'done'], 'Undo brings the filter back to its place');
  });

  await part('tasks tab: saved filters on a phone', async () => {
    const { page, m } = await open(true);
    await undated(page, m);
    await m(() => map.openTasksTab(true));
    await settle(page, m);
    const nav = await page.locator(`${TAB} .ftd-pages > *`).evaluateAll((all) => all.map((el) => [el.textContent, el.getBoundingClientRect().x]).sort((a, b) => a[1] - b[1]).map((x) => x[0].replace(/\d+$/, '')));
    same(nav, ['Today', 'Upcoming', 'No time', 'P1 not done', 'Filters+'], 'one row, the + after the last filter');
    await page.locator(`${TAB} .ftd-newfilter`).tap();
    await boxButton(page, 'Time').tap();
    await page.locator('.forma-filterbox-values [data-chip="time:week"]').tap();
    const sizes = await page.locator('.forma-filterbox :is(input, button), .ftd-newfilter, .ftd-page').evaluateAll((all) => all.map((el) => { const b = el.getBoundingClientRect(); return [el.textContent, Math.round(b.width), Math.round(b.height)]; }));
    ok(sizes.every(([, w, h]) => w >= 44 && h >= 44), `a finger can hit every button (${JSON.stringify(sizes.filter(([, w, h]) => w < 44 || h < 44))})`);
    await page.screenshot({ path: '/tmp/filter-window-phone.png' });
    await boxButton(page, 'Save').tap();
    await settle(page, m);
    same([await page.locator(`${TAB} .ftd-name`).textContent(), await chips(page), await page.locator(`${TAB} .ftd-body`).evaluate((el) => el.scrollWidth - el.clientWidth)], ['This week', ['This week'], 0], 'named by its chip when no name is typed');
    const chipSizes = await page.locator(`${TAB} :is(.ftd-chip, .ftd-more)`).evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().height)));
    ok(chipSizes.every((h) => h >= 44), `the chips and ⋯ too (${chipSizes})`);
    await page.screenshot({ path: '/tmp/filter-phone.png' });
    // A finger held on a filter opens its menu, and does not open the page.
    await pageNamed(page, 'P1 not done').evaluate((el) => el.scrollIntoView({ inline: 'nearest' }));
    const cdp = await page.context().newCDPSession(page);
    const b = await pageNamed(page, 'P1 not done').boundingBox();
    const at = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await page.waitForTimeout(450);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    same([(await m(() => map.menu()))?.filter((i) => i !== '---').map((i) => i.title), await page.locator(`${TAB} .ftd-name`).textContent()], [['Edit…', 'Move down', 'Delete filter'], 'This week'], 'held: the menu');
  });

  await part('search: Save as filter', async () => {
    const { page, m } = await open(false);
    await page.clock.setSystemTime(new Date(2026, 11, 24, 10, 0));
    await m(() => map.graft('root', { id: 'late', title: 'Late one', formaDate: { start: '2026-12-22' } }));
    await m(() => map.focus());
    await page.keyboard.press('Control+f');
    const save = page.locator('.forma-search-save');
    same(await save.count(), 0, 'no chip: no button');
    await page.locator('.forma-search-filters button[data-field="time"]').click();
    await page.locator('.forma-picker-row[data-chip="time:overdue"]').click();
    same(await page.locator('.forma-picker-row[data-id]').evaluateAll((all) => all.map((r) => r.dataset.id)), ['late'], 'the Time filter in search');
    await page.screenshot({ path: '/tmp/search-save.png' });
    await save.click();
    await page.keyboard.type('Late');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    same([(await m(() => map.filtersFile())).at(-1), await page.locator('.forma-filterbox').count(), await page.locator('.forma-picker-input').count()],
      [{ id: (await m(() => map.filtersFile())).at(-1).id, name: 'Late', chips: [{ kind: 'time', value: 'overdue', not: false }] }, 0, 1], 'saved; the search box stays');
    ok((await m(() => map.notices())).at(-1) === 'Forma: "Late" is in Tasks, under Filters.', 'and said where it is');
  });

  await part('tasks tab: Today on a desktop', async () => {
    const { page, m } = await open(false);
    await plan(page, m);
    await m(() => map.openTasksTab(false));
    await settle(page, m);
    same(await list(page), START, 'what is late, today (hours first) and any day of this week, from every file');
    same([await page.locator(`${TAB} .ftd-head`).innerText(), await row(page, 'draft').locator('.ftd-progress').textContent(), await row(page, 'draft').locator('.ftd-tick').count()], ['Today\nThu 24 Dec', '1/2', 0], 'the day; a Node with tasks has a count and no tick');
    same(await row(page, 'milk').locator('strong').textContent(), 'milk', 'a title keeps its bold words');

    await page.screenshot({ path: '/tmp/tasks-desktop.png' });
    // A tick is written in the file of the Node, and nowhere else; the row stays, struck through. Undo takes it back.
    const files = () => m(([a, b]) => [map.sheetText(a), map.sheetText(b)], [LIFE, THESIS]);
    const before = await files();
    await row(page, 'report').locator('.ftd-tick').click();
    await settle(page, m);
    same([await status(m, THESIS, 'report'), (await list(page))[1]], ['done', ['Today 2', '✓ 交报告 | Thesis › Methods | P1 15 – 16', ...START[1].slice(2)]], 'ticked: Done in its file, and the row stays where it was');
    same((await files())[0], before[0], 'the other file is as it was');
    ok((await m(() => map.notices())).includes('Forma: "交报告" → Done (in Thesis)'), `the notice says where (${(await m(() => map.notices())).at(-1)})`);
    await m(() => map.levelsTabUndo());
    await settle(page, m);
    same([await list(page), await files()], [START, before], 'Undo on the notice takes it back');
    // One that was WIP is WIP again when its tick is taken off.
    await row(page, 'tax').locator('.ftd-tick').click();
    await settle(page, m);
    await row(page, 'tax').locator('.ftd-tick').click();
    await settle(page, m);
    same(await status(m, LIFE, 'tax'), 'wip', 'a tick taken off gives back the status it had');
    // Out of sight and back: what is done has gone.
    await row(page, 'milk').locator('.ftd-tick').click();
    await settle(page, m);
    await m(() => map.tasksLeft());
    same((await list(page))[1], ['Today 2', START[1][1], START[1][3]], 'what was ticked is gone once the page was left');

    // A door goes by the tasks in its file, until it is given a status by hand; Backlog gives it back to them.
    await m(([f, to]) => map.editFile(f, 'gym', { formaDoor: { file: to, id: `root-${to}` } }), [LIFE, THESIS]);
    await page.waitForTimeout(500);
    await settle(page, m);
    const door = async () => { const r = row(page, 'gym'); return [await r.getAttribute('data-status'), await r.locator('.ftd-progress').textContent(), await r.locator('.ftd-tick').count(), (await m(([f]) => map.taskInFile(f, 'gym'), [LIFE])).manual ?? null]; };
    const pick = async (words) => { await row(page, 'gym').locator('.ftd-title').click({ button: 'right' }); await m((w) => map.pick(['Status', w]), words); await settle(page, m); };
    same(await door(), ['wip', '0/1', 0, null], 'a door: the status and the count of its file');
    await pick('Done');
    same(await door(), ['done', '0/1', 0, 'done'], 'Done by hand');
    await pick('Backlog');
    same(await door(), ['wip', '0/1', 0, null], 'Backlog: by its file again');
    const told = (await m(() => map.notices())).length;
    await pick('Backlog');
    same((await m(() => map.notices())).slice(told), ['Forma: "Gym" goes by the tasks in its file.'], 'and once more says why it stays');

    // A click on the title goes to the Node; beside it, nothing happens.
    const asked = () => m(() => map.levelsTabAsked().slice());
    await row(page, 'dentist').locator('.ftd-title').click();
    await row(page, 'dentist').click({ position: await rightEnd(page, 'dentist') });
    same(await asked(), [`open ${LIFE} dentist`], 'the title goes to the Node in its map');
    await page.locator(`${TAB} .ftd-add`).click();
    same((await asked()).at(-1), 'capture 2026-12-24', 'Add task opens quick capture with today filled in');
  });

  await part('tasks tab: the menu, Move to today, a file changed (desktop)', async () => {
    const { page, m } = await open(false);
    await plan(page, m);
    await m(() => map.openTasksTab(false));
    await settle(page, m);
    const menu = async (id) => {
      await row(page, id).locator('.ftd-title').click({ button: 'right' });
      return ((await m(() => map.menu())) ?? []).filter((i) => i !== '---').map((i) => i.title);
    };
    same(await menu('milk'), ['When…', 'Priority', 'Status', 'Tags…', 'Open in map'], 'a right-click on a row');
    await m(() => map.pick(['Priority', 'Priority 2']));
    await settle(page, m);
    same((await list(page))[1][2], 'Buy milk | Life › Home | P2', 'a priority');
    await menu('milk');
    await m(() => map.pick(['When…']));
    await page.locator('.fn-when-choice[data-when=tomorrow]').click();
    await settle(page, m);
    same([await dates(m, LIFE, ['milk']), (await list(page))[1].length], [[{ start: '2026-12-25' }], 3], 'tomorrow: written, and off the page');
    await menu('gym');
    await m(() => map.pick(['Tags…']));
    await page.locator('.forma-tagbox input').fill('sport');
    await page.locator('.forma-tag-row[data-tag=sport]').click();
    await settle(page, m);
    same([await row(page, 'gym').locator('.fm-tag').allTextContents(), await page.locator('.forma-tag-row[data-tag=sport]').getAttribute('data-have')], [['sport'], 'all'], 'a tag, and the box ticks it');
    await page.keyboard.press('Escape');

    // Move to today: two files, one notice, one Undo. Days with an end stay as long.
    const ids = ['pass', 'tax', 'trip'];
    const was = [await dates(m, LIFE, ids), await dates(m, THESIS, ['draft'])];
    const told = (await m(() => map.notices())).length;
    await page.locator(`${TAB} .ftd-move`).click();
    await settle(page, m);
    same([await dates(m, LIFE, ids), await dates(m, THESIS, ['draft'])], [[{ start: '2026-12-24' }, { start: '2026-12-24' }, { start: '2026-12-24', end: '2026-12-26' }], [{ start: '2026-12-24' }]], 'all that was late is for today');
    same((await list(page)).map((s) => s[0]), ['Today 6', 'Any day this week 1'], 'nothing is late any more');
    same((await m(() => map.notices())).slice(told), ['Forma: 4 Nodes → Thu 24 Dec (in Life, Thesis)'], 'one notice for both files');
    await m(() => map.levelsTabUndo());
    await settle(page, m);
    same([await dates(m, LIFE, ids), await dates(m, THESIS, ['draft'])], was, 'one Undo for both files');

    // Changed elsewhere (another tab, another device): the list follows.
    await m(([f]) => map.editFile(f, 'dentist', { title: 'Call Dr Y', formaDate: { in: '2026-W52' } }), [LIFE]);
    await page.waitForTimeout(500);
    await settle(page, m);
    same((await list(page)).at(-1), ['Any day this week 2', 'Call Dr Y | Life › Health | Dec W4', 'Gym | Life › Health | Dec W4'], 'a file changed elsewhere is read again');
    // A file that changes while the mouse is down on a box: the click still counts.
    const box = await row(page, 'gym').locator('.ftd-tick').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await m(([f]) => map.editFile(f, 'pass', { title: 'Passport' }), [LIFE]);
    await m(() => map.tasksIdle());
    await page.mouse.up();
    await settle(page, m);
    same([await status(m, LIFE, 'gym'), await row(page, 'pass').locator('.ftd-title').textContent()], ['done', 'Passport'], 'a click is not lost when the list changes under it');
    // The next day: what was for today is late.
    await page.clock.setSystemTime(new Date(2026, 11, 25, 0, 1));
    await m(() => map.tasksLook());
    await settle(page, m);
    same([(await list(page)).map((s) => s[0]), await page.locator(`${TAB} .ftd-day`).textContent()], [['Overdue 5', 'Today 1', 'Any day this week 1'], 'Fri 25 Dec'], 'after midnight it is the next day');

    // A file that cannot be read for a moment keeps its rows, and is read again by itself.
    await m(([f]) => { map.holdFile(f); map.editFile(f, 'pass', { title: 'Visa' }); }, [LIFE]);
    await page.waitForTimeout(500);
    const pass = row(page, 'pass').locator('.ftd-title');
    same([await pass.textContent(), await page.locator(`${TAB} .ftd-note`).count()], ['Passport', 0], 'a file held by another program: its rows stay');
    await m(([f]) => map.holdFile(f, false), [LIFE]);
    await page.waitForTimeout(1100);
    await m(() => map.tasksIdle());
    same(await pass.textContent(), 'Visa', 'and are read once it is let go');
    // Whether a door is done is not known while its file is not read: Move to today leaves it, and says so.
    await m(([f]) => { map.holdFile('Bad.forma'); map.putForma('Bad.forma', []); map.editFile(f, 'pass', { formaDoor: { file: 'Bad.forma', id: 'root-Bad.forma' } }); }, [LIFE]);
    await page.waitForTimeout(500);
    await settle(page, m);
    await page.locator(`${TAB} .ftd-move`).click();
    await settle(page, m);
    same([await dates(m, LIFE, ['pass', 'tax']), (await m(() => map.notices())).filter((n) => n.includes('not every file'))], [[{ start: '2026-12-22' }, { start: '2026-12-25' }], ['Forma: not every file is read, so what stands for another file was not moved: "Visa".']], 'a door to a file that is not read is not moved');
  });

  await part('tasks tab on a phone', async () => {
    const { page, m } = await open(true);
    await plan(page, m);
    await m(() => map.openTasksTab(true));
    await settle(page, m);
    same(await list(page), START, 'the same list');
    const size = async (loc) => { const b = await loc.boundingBox(); return [Math.round(b.width), Math.round(b.height)]; };
    const rows = await page.locator(`${TAB} .ftd-row`).evaluateAll((all) => all.map((r) => r.getBoundingClientRect().height));
    ok(rows.every((h) => h >= 52), `each row is 52 px high or more (${rows})`);
    const tick = await size(row(page, 'milk').locator('.ftd-tick')), plus = await size(page.locator(`${TAB} .ftd-plus`)), move = await size(page.locator(`${TAB} .ftd-move`));
    ok([...tick, ...plus, move[1]].every((n) => n >= 44), `a finger can hit the tick, the + and Move to today (${tick} ${plus} ${move})`);
    const wide = await page.locator(`${TAB} .ftd-body`).evaluate((el) => el.scrollWidth - el.clientWidth);
    same(wide, 0, 'nothing sticks out at the side');

    await page.screenshot({ path: '/tmp/tasks-phone.png' });
    await row(page, 'milk').locator('.ftd-tick').tap();
    await settle(page, m);
    same([await status(m, LIFE, 'milk'), await row(page, 'milk').getAttribute('data-status')], ['done', 'done'], 'a tap on the box ticks it');
    await row(page, 'dentist').tap({ position: await rightEnd(page, 'dentist') });
    await page.locator(`${TAB} .ftd-plus`).tap();
    same(await m(() => map.levelsTabAsked()), [`open ${LIFE} dentist`, 'capture 2026-12-24'], 'a tap anywhere else on a row goes to the Node; + is quick capture, for today');

    // A finger held on a row: its menu, and the lift opens nothing. A finger that moves scrolls.
    const cdp = await page.context().newCDPSession(page);
    const b = await row(page, 'gym').locator('.ftd-title').boundingBox();
    const at = { x: b.x + 10, y: b.y + b.height / 2, id: 1 };
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    const menus = () => m(() => map.menu()?.length ?? 0);
    await touch('touchStart', [at]);
    await touch('touchMove', [{ ...at, y: at.y - 20 }]);
    await page.waitForTimeout(450);
    await touch('touchEnd', []);
    same(await menus(), 0, 'a finger that moves opens no menu');
    await touch('touchStart', [at]);
    await page.waitForTimeout(450);
    await touch('touchEnd', []);
    await page.waitForTimeout(50);
    ok(await menus() > 0, 'a finger held on a row opens its menu');
    same((await m(() => map.levelsTabAsked())).length, 2, 'and the lift opens nothing');
    await m(() => map.pick(['When…']));
    same(await page.locator('.fn-whensheet .fn-pshead').textContent(), 'When · Gym', 'When… is a sheet');
    await page.locator('.fn-whensheet [data-when=today]').tap();
    await settle(page, m);
    same([await dates(m, LIFE, ['gym']), (await list(page)).map((s) => s[0])], [[{ start: '2026-12-24' }], ['Overdue 4', 'Today 3']], 'picked there: written, and the row moves');
  });
}
