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
    same((await asked()).at(-1), 'capture', 'Add task opens quick capture');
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
    same(await m(() => map.levelsTabAsked()), [`open ${LIFE} dentist`, 'capture'], 'a tap anywhere else on a row goes to the Node; + is quick capture');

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
