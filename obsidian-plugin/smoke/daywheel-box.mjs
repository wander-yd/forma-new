// Daywheel boxes in the Forma space (docs/design/planner-levels.md, B1), in the real view with real mouse and touch input:
// Daywheel here, the day shared with the Daywheel tab, the wheel at 50, 100 and 150 %, whose keys are whose, moving,
// resizing and deleting the box, the minute that passes, and the phone (pan, tap, scroll, type). And the time levels around
// it (B2, desktop): from the year to the day and back, their cards, the Sprint of the week, and that no file changes; and
// planning in them (B3): cards dragged to another time, Nodes carried in, Add cards, and what was not done in time. And
// the wheel, their second look (B3w). And a phone (B4): the levels as one list, in a box and on the Daywheel tab, and
// the tab on a desktop.
import { isWebkit } from './engine.mjs';

export async function daywheelBoxChecks({ part, open, same, ok }) {
  const near = (a, b, by = 1.5) => Math.abs(a - b) < by;
  const settle = (page) => page.waitForTimeout(450);
  const scenario = (name, run, mobile = false) => part(`${mobile ? 'phone' : 'desktop'} daywheel box ${name}`, async () => {
    const ctx = await open(mobile);
    const { page, m } = ctx;
    page.setDefaultTimeout(2800);
    try {
      await m(() => map.setMaster(true));
      await run({
        ...ctx,
        box: () => page.locator('.fdw'),
        row: (key, where = '.fdw') => page.locator(`${where} input[data-key="${key}"]`),
        days: async () => Object.values(await m(() => map.dayFiles())).join('\n'),
        file: async () => (JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached ?? []).find((t) => t.formaDaywheel),
        // The middle of an hour of the inner ring (0-11, the 24-hour face with AM inside), on the page.
        hour: (h, ring = 0.345) => page.locator('.fdw .pl-holder svg').first().evaluate((svg, [hh, rr]) => {
          const r = svg.getBoundingClientRect(), a = ((hh + 0.5) / 12) * 2 * Math.PI;
          const R = (Math.min(r.width, r.height) / 2) * rr * 1.2;
          return { x: r.left + r.width / 2 + Math.sin(a) * R, y: r.top + r.height / 2 - Math.cos(a) * R };
        }, [h, ring]),
      });
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });
  const rightClick = async (page, m, x, y) => {
    await page.mouse.move(x, y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([a, b]) => map.contextMenu(a, b), [x, y]);
    return ((await m(() => map.menu())) ?? []).filter((i) => i !== '---').map((i) => i.title);
  };
  const mouseDrag = async (page, from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
    await settle(page);
  };

  await scenario('here, the day shared with the tab, undo', async ({ page, m, box, row, days, file }) => {
    await m(() => map.look(-200, -150, 1));
    await settle(page);
    const before = await m(() => [map.rect('Central'), map.viewport()]);
    const menu = await rightClick(page, m, 330, 300);
    ok(menu.includes('Daywheel here'), 'blank space of the master map offers a Daywheel');
    await m(() => map.pick(['Daywheel here']));
    await settle(page);
    const b = await box().boundingBox();
    ok(near(b.x, 330) && near(b.y, 300) && near(b.width, 720) && near(b.height, 440), `it stands where the right-click was (${JSON.stringify(b)})`);
    same(await m(() => [map.rect('Central'), map.viewport()]), before, 'the map and the view stay');
    same((await file()).formaDaywheel, {}, 'the file says only that it is a Daywheel');
    same(await m(() => map.selected()), ['Daywheel'], 'it is selected');

    // Typed in the box: in the day file, and in the tab at once. And the other way.
    await m(() => map.openDaywheelTab());
    const tab = '.smoke-daywheel-tab';
    const saves = await m(() => map.writes());
    await row('h2').click();
    await page.keyboard.type('Read a book');
    await page.keyboard.press('Enter');
    await settle(page);
    ok((await days()).includes('Read a book'), 'typed in the box, saved in the day file');
    same(await row('h2', tab).inputValue(), 'Read a book', 'the tab shows it');
    await row('h1', tab).evaluate((i) => i.scrollIntoView({ block: 'center' }));
    await row('h1', tab).click();
    await page.keyboard.type('Sleep');
    await page.keyboard.press('Enter');
    await settle(page);
    same([await row('h1').inputValue(), await row('h2').inputValue()], ['Sleep', 'Read a book'], 'typed in the tab, the box shows it, and nothing is written over');
    same(await m(() => map.writes()), saves, 'an edit of the day writes no map file');

    const tree = await m(() => map.tree());
    // Ctrl+Z: the last press was in the box, so it is the day's; after a press on the map it is the map's.
    await box().locator('.pl-holder').click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await row('h1').inputValue(), await row('h2').inputValue(), await box().count()], ['', 'Read a book', 1], 'Ctrl+Z in the box takes back the last change of the day, wherever it was made');
    await page.keyboard.press('Control+y');
    await settle(page);
    same(await row('h1', tab).inputValue(), 'Sleep', 'Ctrl+Y brings it back, in the tab too');
    await m(() => navigator.clipboard.writeText('From elsewhere'));
    await page.keyboard.press('Control+v');
    await settle(page);
    same(await m(() => map.tree()), tree, 'a paste in the box puts nothing on the map');
    await page.keyboard.press('Delete');
    await settle(page);
    same(await box().count(), 1, 'Delete in the box does not delete the box');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await box().count(), (await days()).includes('Sleep')], [0, true], 'after Escape the keys are the map\'s: Ctrl+Z takes back the box, the day stays');
    await page.keyboard.press('Control+y');
    await settle(page);
    same([await box().count(), await row('h1').inputValue()], [1, 'Sleep'], 'and Ctrl+Y brings the box back with its day');
  });

  await scenario('at 50, 100 and 150 %', async ({ page, m, box, days, hour }) => {
    await m(() => map.addDaywheel(0, 200));
    for (const [at, from, to] of [[0.5, 2, 3], [1, 5, 6], [1.5, 8, 9]]) {
      await m((s) => map.look(-60 / s, 200 - 70 / s, s), at);
      await settle(page);
      // No tool: a click picks the hour in the list, scrolled to it.
      const p = await hour(from);
      await page.mouse.click(p.x, p.y);
      await settle(page);
      same(await box().locator('.pl-list .is-sel').evaluateAll((r) => r.map((x) => x.dataset.slot)), [String(from)], `${at}: a click on hour ${from} picks it`);
      ok(await box().evaluate((el) => { const l = el.querySelector('.pl-list').getBoundingClientRect(), r = el.querySelector('.pl-list .is-sel').getBoundingClientRect(); return r.top > l.top - 1 && r.bottom < l.bottom + 1; }), `${at}: and the list shows it`);
      // The colour tool: a drag paints the hours under the mouse, and only those.
      await box().locator('.pl-tool-colour').click();
      const painted = async () => JSON.parse((await days()) || '{"hours":[]}').hours.map((h) => h.hour);
      const was = await painted();
      await mouseDrag(page, await hour(from), await hour(to));
      same(await painted(), [...was, from, to], `${at}: a drag with the colour tool paints the hours under the mouse, no others`);
      await box().locator('.pl-tool-colour').click(); // (its palette)
      await box().locator('.pl-tool-colour').click(); // (off)
    }
  });

  await scenario('moved, resized, deleted, dropped on', async ({ page, m, box, file, at }) => {
    await m(() => { map.addDaywheel(0, 200); map.look(-160, 130, 1); });
    await settle(page);
    // By its bar.
    const b0 = await box().boundingBox();
    const bar = await box().locator('.fpl-sep').first().boundingBox();
    const grip = { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 };
    await mouseDrag(page, grip, { x: grip.x + 60, y: grip.y + 40 });
    const b1 = await box().boundingBox();
    ok(near(b1.x, b0.x + 60) && near(b1.y, b0.y + 40), 'dragged by its bar, the box moves');
    // By its corner: one step of the map; the list goes under the wheel when the box is narrow.
    await mouseDrag(page, { x: b1.x + b1.width - 6, y: b1.y + b1.height - 6 }, { x: b1.x + 360, y: b1.y + 480 });
    const b2 = await box().boundingBox();
    ok(near(b2.x, b1.x) && near(b2.y, b1.y) && near(b2.width, 366, 3) && near(b2.height, 486, 3), `its corner resizes it (${JSON.stringify(b2)})`);
    same((await file()).formaDaywheel, { width: Math.round(b2.width), height: Math.round(b2.height) }, 'and the file keeps the size');
    const parts = await box().evaluate((el) => ['.pl-holder', '.pl-list'].map((s) => { const r = el.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
    ok(parts[1][0] >= parts[0][1] - 1, `narrow: the list is under the wheel (${JSON.stringify(parts)})`);
    await page.keyboard.press('Control+z');
    await settle(page);
    ok(near((await box().boundingBox()).width, 720), 'one undo: the size it had (Ctrl+Z after a handle is the map\'s)');
    // A low box: its ⋯ panel is longer than the box, and the wheel of the mouse over it scrolls the panel, not the map.
    const id = (await m(() => map.daywheelBoxIds()))[0];
    await m((i) => { map.resizeDaywheel(i, 720, 320); map.look(-160, 130, 1); }, id);
    await settle(page);
    await box().locator('.pl-view-btn').click();
    const panel = box().locator('.pl-viewpanel'), pb = await panel.boundingBox(), v = await m(() => map.viewport());
    ok(await panel.evaluate((p) => p.scrollHeight > p.clientHeight), 'the panel is longer than a low box');
    await page.mouse.move(pb.x + 40, pb.y + 60);
    await page.mouse.wheel(0, 80);
    await settle(page);
    same([await panel.evaluate((p) => p.scrollTop > 0), await m(() => map.viewport())], [true, v], 'the mouse wheel scrolls it, and the map stays');
    await box().locator('.pl-view-btn').click();
    await m(() => map.undo());
    await settle(page);
    // A Node let go on its bar: no place there takes it, so nothing happens (on a column or a day it gets that time: "levels: carried").
    const tree = await m(() => map.tree());
    await m(() => map.look(-160, -60, 1));
    await settle(page);
    const a2 = await at('B'), on = await box().locator('.pl-bar').boundingBox();
    await mouseDrag(page, a2, { x: on.x + 200, y: on.y + 14 });
    same(await m(() => map.tree()), tree, 'a Node let go on its bar stays where it was');
    // Its menu.
    const d = await box().locator('.fpl-sep').first().boundingBox();
    same(await rightClick(page, m, d.x + 4, d.y + 6), ['Pitch', 'Delete', 'Connect to…', 'Boundary'], 'its menu');
    await m(() => map.pick(['Delete']));
    await settle(page);
    same(await box().count(), 0, 'Delete takes it away');
  });

  await scenario('a minute passes, other files', async ({ page, m, box, row, days }) => {
    await m(() => { map.addDaywheel(0, 200); map.look(-160, 130, 1); });
    await settle(page);
    await row('h3').click();
    await page.keyboard.type('Half a sen');
    const list = box().locator('.pl-list');
    const scrolled = await list.evaluate((l) => l.scrollTop);
    await m(() => { document.querySelector('.fdw').closest('g').dataset.seen = 'yes'; });
    await page.waitForTimeout(61_000);
    same(await m(() => document.querySelector('.fdw').closest('g').dataset.seen), 'yes', 'the minute draws no map');
    await page.keyboard.type('tence');
    same(await row('h3').inputValue(), 'Half a sentence', 'nor does it take the caret out of the text');
    // The map drawn again under it (its selection changes): the list stays where it was scrolled, the text stays open.
    await list.evaluate((l) => { l.scrollTop += 200; });
    await m(() => map.selectIds(['b']));
    await settle(page);
    ok(near(await list.evaluate((l) => l.scrollTop), scrolled + 200, 3), 'the list stays scrolled when the map is drawn');
    // Out of sight and back: the box is taken off the page meanwhile.
    await m(() => map.look(-160, 130, 1));
    await page.keyboard.press('Enter');
    await m(() => { document.activeElement.blur(); map.selectIds(['a']); map.look(9000, 9000, 1); });
    await settle(page);
    same(await box().count(), 0, 'far from the box, it is off the page');
    await m(() => map.look(-160, 130, 1));
    await settle(page);
    ok(near(await list.evaluate((l) => l.scrollTop), scrolled + 200, 3), 'back at it, the list is where it was scrolled');
    await row('h3').focus();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    same(await row('h3').inputValue(), 'Half a sentence!', 'and typing goes on');
    // Not the master map any more: the box closes, and what was typed is kept.
    await m(() => { map.setMaster(false); map.render(); });
    await settle(page);
    same(await box().count(), 0, 'a Forma space that is not the master map shows no Daywheel');
    ok((await days()).includes('Half a sentence!'), 'what was being typed is saved');
    ok(!(await rightClick(page, m, 900, 600)).includes('Daywheel here'), 'and offers none');
  });

  // Monday 9 August 2027, and the tasks of the design's pictures (docs/design/planner-levels.md).
  const plan = async (page, m) => {
    await page.clock.setSystemTime(new Date(2027, 7, 9, 10, 0));
    await m(() => {
      const kid = (id, title, formaDate, more = {}) => ({ id, title, ...(formaDate ? { formaDate } : {}), ...more });
      map.graft('b', { id: 'thesis', title: 'Thesis', children: { attached: [
        kid('ch2', 'Thesis chapter 2', { in: '2027-Q3' }, { children: { attached: [{ id: 'c21', title: 'Read' }, { id: 'c22', title: 'Write', formaTask: { status: 'done' } }] } }),
        kid('talk', 'Interviews', { start: '2027-08-09', end: '2027-08-20' }),
        kid('ethics', 'Ethics form', { start: '2027-08-09' }),
        kid('lit', 'Literature review', { in: '2027-08' }),
      ] } });
      map.graft('a', kid('swim', 'Learn to swim', { in: '2027' }));
      map.graft('a', kid('pass', 'Renew passport', { in: '2027-W32' }));
      map.graft('a', { id: 'email', title: 'Answer emails' });
    });
  };
  /** The page as text: each column that has cards, with them ("~" a shadow, "✓" done, "pin"), "*" on the column of today. */
  const columns = (page) => page.locator('.fpl-col').evaluateAll((cols) => Object.fromEntries(cols.filter((c) => c.querySelector('.ft-card')).map((c) => [
    (c.querySelector('.fpl-colname').textContent) + ('current' in c.dataset ? '*' : ''),
    [...c.querySelectorAll('.ft-card')].map((k) => k.querySelector('.fs-title').textContent + ('shadow' in k.dataset ? ' ~' : '') + (k.dataset.status === 'done' ? ' ✓' : '') + (k.querySelector('.fb-pin') ? ' pin' : '')),
  ])));
  const path = (page) => page.locator('.fpl-step').evaluateAll((b) => b.map((x) => x.textContent).join(' › '));

  await scenario('levels: from the year to the day', async ({ page, m, box }) => {
    await plan(page, m);
    const id = await m(() => { const i = map.addDaywheel(0, 200); map.look(-160, 130, 1); return i; });
    await settle(page);
    const saves = await m(() => map.writes()), tree = await m(() => map.mapText());
    const step = (name) => page.locator('.fpl-step', { hasText: name });
    same([await path(page), await box().locator('.pl-holder').isVisible()], ['2027 › Q3 Jul – Sep › August › W2 › Mon 9', true], 'it opens on today, with the wheel');
    same(await box().locator('.fpl-tasks .fs-title').allTextContents(), ['Interviews', 'Ethics form', 'Renew passport'], 'the day has its tasks beside the hours, then those for any day of the week');
    // Up by the path.
    await step('2027').click();
    await settle(page);
    same([await path(page), await page.locator('.fpl-range').textContent(), await box().locator('.pl-holder').isVisible()], ['2027', '4 Jan 2027 – 2 Jan 2028', false], 'a click on the year shows the year');
    same(await columns(page), { 'Any time in 2027': ['Learn to swim'], 'Q3Jul – Sep*': ['Thesis chapter 2', 'Literature review', 'Interviews', 'Renew passport', 'Ethics form'] }, 'the year: every task once');
    // Down by the names of the columns.
    await page.locator('.fpl-colname[data-go="2027-Q3"]').click();
    await settle(page);
    same(await columns(page), { 'Any time in Q3': ['Thesis chapter 2'], 'August4 weeks*': ['Literature review', 'Interviews', 'Renew passport', 'Ethics form'] }, 'its third quarter');
    same(await page.locator('[data-tcard=talk] .ft-when').textContent(), '9 – 20 Aug', 'a card says its time');
    same(await page.locator('[data-tcard=ch2] .fs-path').textContent(), '1/2 · Thesis', 'its progress and the Node above');
    await page.locator('.fpl-colname[data-go="2027-08"]').click();
    await settle(page);
    same(await columns(page), { 'Any time in August': ['Literature review'], 'W29 – 15*': ['Interviews', 'Renew passport', 'Ethics form'], 'W316 – 22': ['Interviews ~'] }, 'August: days over two weeks leave a shadow in the second');
    await page.locator('.fpl-colname[data-go="2027-W32"]').click();
    await settle(page);
    same(await columns(page), { 'Any day in W2': ['Renew passport'], 'Mon9*': ['Interviews', 'Ethics form'], ...Object.fromEntries(['Tue10', 'Wed11', 'Thu12', 'Fri13', 'Sat14', 'Sun15'].map((d) => [d, ['Interviews ~']])) }, 'its second week');
    // Arrows, Today, the list under the last step.
    await page.getByLabel('Next week').click();
    await page.getByLabel('Next week').click();
    same(await path(page), '2027 › Q3 Jul – Sep › August › W4', 'two weeks on');
    await page.locator('.fpl-today').click();
    same(await path(page), '2027 › Q3 Jul – Sep › August › W2', 'Today: this week, the level stays');
    await step('W2').click();
    same((await m(() => map.menu())).map((i) => i.title), ['W1  2 – 8 Aug', 'W2  9 – 15 Aug', 'W3  16 – 22 Aug', 'W4  23 – 29 Aug'], 'a click on the last step lists the weeks beside it');
    await m(() => map.pick(['W3  16 – 22 Aug']));
    same(await path(page), '2027 › Q3 Jul – Sep › August › W3', 'and goes there');
    // A day of it: the Daywheel of that day.
    await page.locator('.fpl-colname[data-go="2027-08-18"]').click();
    await settle(page);
    same([await path(page), await box().locator('.pl-holder').isVisible(), await box().locator('.fpl-tasks .fs-title').allTextContents()], ['2027 › Q3 Jul – Sep › August › W3 › Wed 18', true, ['Interviews']], 'a click on a day opens its Daywheel');
    await box().locator('input[data-key="h9"]').click();
    await page.keyboard.type('Supervisor');
    await step('August').click(); // (typed, and away without Enter)
    await settle(page);
    ok((await m(() => map.dayFiles()))['planner/2027-08-18.json']?.includes('Supervisor'), 'what was typed in an hour is saved in that day');
    same([await m(() => map.writes()), await m(() => map.mapText())], [saves, tree], 'going about changes no map file');
    // Closed and opened again: the level is kept on this device, the period is today's.
    await page.getByLabel('Next month').click();
    await m(() => { map.setMaster(false); map.render(); });
    await settle(page);
    await m(() => { map.setMaster(true); map.render(); });
    await settle(page);
    same([await path(page), await m(() => map.daywheelBoxIds())], ['2027 › Q3 Jul – Sep › August', [id]], 'opened again: a month still, the one of today');
    // Midnight: the month that shows today goes on with it.
    await page.clock.setSystemTime(new Date(2027, 7, 30, 10, 0));
    await page.waitForTimeout(61_000);
    same(await path(page), '2027 › Q3 Jul – Sep › September', 'and it goes on to the next by itself');
  });

  await scenario('levels: the cards are Nodes', async ({ page, m, box }) => {
    await plan(page, m);
    await m(() => { map.makeSprint(['Answer emails']); map.addDaywheel(0, 200); map.look(-160, 130, 1); });
    await settle(page);
    const card = (id) => page.locator(`.fdw .ft-card[data-tcard=${id}]:not([data-shadow])`);
    await page.locator('.fpl-step', { hasText: 'W2' }).click();
    await settle(page);
    same((await columns(page))['Any day in W2'], ['Renew passport', 'Answer emails pin'], 'the Sprint of this week shows its card by itself, with a pin');
    // A press selects the Node; Ctrl adds; the keys are the map's.
    await card('ethics').click();
    same([await m(() => map.selected()), await card('ethics').getAttribute('aria-pressed')], [['Ethics form'], 'true'], 'a click selects the Node');
    await page.keyboard.down('Control');
    await card('pass').click();
    await page.keyboard.up('Control');
    same((await m(() => map.selected())).sort(), ['Ethics form', 'Renew passport'], 'Ctrl adds one');
    const tree = await m(() => map.tree());
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    same(await m(() => map.tree()), tree, 'Enter and Tab make no Node out of sight');
    // The menu, on the selected ones; undo is the map's.
    const p = await card('pass').boundingBox();
    const menu = await rightClick(page, m, p.x + 40, p.y + 12);
    ok(['Status', 'Priority', 'When', 'Add to Sprint'].every((t) => menu.includes(t)), `its menu is the Node's (${menu})`);
    await m(() => map.pick(['When', 'Tomorrow']));
    await settle(page);
    same((await columns(page))['Tue10'], ['Interviews ~', 'Renew passport', 'Ethics form'], 'When: they move to the day given');
    await page.keyboard.press('Control+z');
    await settle(page);
    same((await columns(page))['Mon9*'], ['Interviews', 'Ethics form'], 'one undo, and the box follows');
    // The tick.
    await card('ethics').locator('.fs-subtick').click();
    await settle(page);
    same((await columns(page))['Mon9*'], ['Interviews', 'Ethics form ✓'], 'its tick: Done');
    same(await m(() => JSON.parse(map.mapText())[0].rootTopic.children.attached.find((t) => t.id === 'b').children.attached.find((t) => t.id === 'thesis').children.attached.find((t) => t.id === 'ethics').formaTask.status), 'done', 'on the Node itself');
    await card('ethics').locator('.fs-subtick').click();
    // A Node given a time on the map comes in; the box under the mouse keeps its page.
    await m(() => { map.select(['Read']); map.send({ do: 'when', when: { start: '2027-08-11', end: '2027-08-11' } }); });
    await settle(page);
    same((await columns(page))['Wed11'], ['Interviews ~', 'Read'], 'a time given on the map shows here');
    // A blank part of a column is the box: it selects it, its menu is the box's.
    const blank = await page.locator('.fpl-col').nth(3).boundingBox();
    const at = { x: blank.x + blank.width / 2, y: blank.y + blank.height - 30 };
    await page.mouse.click(at.x, at.y);
    same([await m(() => map.selected()), await rightClick(page, m, at.x, at.y)], [['Daywheel'], ['Pitch', 'Delete', 'Connect to…', 'Boundary']], 'elsewhere on the page it is the box');
    await m(() => map.closeMenu());
    // Double click: to the Node on the map.
    await card('ethics').dblclick();
    await settle(page);
    const n = await m(() => map.rect('Ethics form'));
    ok((await m(() => map.selected()))[0] === 'Ethics form' && n.left >= 0 && n.right <= 1200 && n.top >= 0 && n.bottom <= 800, `a double click goes to the Node (${JSON.stringify(n)})`);
    // From there it is the map's: Tab makes a child again.
    const before = (await m(() => map.tree())).length;
    await page.keyboard.press('Tab');
    await settle(page);
    ok((await m(() => map.tree())).length > before, 'and there Tab adds a child');
  });

  /** The time the Nodes [ids] have in the file. */
  const times = (m, ids) => m((list) => {
    const out = {};
    const walk = (t) => { if (list.includes(t.id)) out[t.id] = t.formaDate ? t.formaDate.in ?? [t.formaDate.start, t.formaDate.end].filter(Boolean).join('/') : null; for (const k of ['attached', 'detached']) t.children?.[k]?.forEach(walk); };
    walk(JSON.parse(map.mapText())[0].rootTopic);
    return out;
  }, ids);
  const middle = async (l) => { const r = await l.boundingBox(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 60) }; };

  await scenario('levels: a card dragged to another time', async ({ page, m }) => {
    await plan(page, m);
    await m(() => { map.addDaywheel(0, 200); map.look(-160, 130, 1); });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await settle(page);
    const card = (id) => page.locator(`.fdw .ft-card[data-tcard=${id}]:not([data-shadow])`);
    const col = (key) => page.locator(`.fpl-col[data-col="${key}"]`);
    const over = () => page.locator('.fpl-over').evaluateAll((l) => l.map((x) => x.dataset.col));
    // Days with an end go as a whole; the column lights up under the mouse.
    const from = await middle(card('talk')), w4 = await middle(col('2027-W34'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(w4.x, w4.y, { steps: 6 });
    same([await over(), await page.locator('.fs-ghost').textContent()], [['2027-W34'], 'Interviews'], 'carried over a column, it lights up');
    const any = await middle(col('2027-08'));
    await page.mouse.move(any.x, any.y, { steps: 6 });
    same(await over(), [], 'not "Any time in", which would lose the deadline');
    await page.mouse.move(w4.x, w4.y, { steps: 3 });
    await page.mouse.up();
    await settle(page);
    same([await times(m, ['talk']), await over(), await page.locator('.fs-ghost').count()], [{ talk: '2027-08-23/2027-09-03' }, [], 0], 'let go: two weeks later, as long as it was');
    same(await m(() => map.selected()), ['Interviews'], 'it stays selected');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await times(m, ['talk']), { talk: '2027-08-09/2027-08-20' }, 'one Ctrl+Z, the map\'s');
    // Let go in its own column, or with Escape: nothing.
    await mouseDrag(page, await middle(card('ethics')), await middle(col('2027-W32')));
    same(await times(m, ['ethics']), { ethics: '2027-08-09' }, 'in its own column: its day stays');
    const e = await middle(card('ethics'));
    await page.mouse.move(e.x, e.y);
    await page.mouse.down();
    await page.mouse.move(w4.x, w4.y, { steps: 6 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await settle(page);
    same([await times(m, ['ethics']), await over()], [{ ethics: '2027-08-09' }, []], 'Escape: nothing');
    // Two at once, one undo step.
    await card('ethics').click();
    await page.keyboard.down('Control');
    await card('pass').click();
    await page.keyboard.up('Control');
    await mouseDrag(page, await middle(card('pass')), w4);
    same(await times(m, ['ethics', 'pass']), { pass: '2027-W34', ethics: '2027-W34' }, 'both selected cards go');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await times(m, ['ethics', 'pass']), { pass: '2027-W32', ethics: '2027-08-09' }, 'and come back together');
    await card('pass').click();
    same(await m(() => map.selected()), ['Renew passport'], 'a click on one of them picks that one');
    // A week wider than the box: held at its edge, the page goes on under the card.
    await page.locator('.fpl-colname[data-go="2027-W32"]').click();
    await settle(page);
    const c = await middle(card('ethics')), box = await page.locator('.fpl-scroll').boundingBox();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 12, c.y, { steps: 8 });
    await page.waitForTimeout(1500);
    same(await over(), ['2027-08-15'], 'held at the edge, the week scrolls to its Sunday');
    await page.mouse.up();
    await settle(page);
    same(await times(m, ['ethics']), { ethics: '2027-08-15' }, 'and it goes there');
    // On a day: from "any day in W2" onto the day.
    await page.locator('.fpl-colname[data-go="2027-08-10"]').click();
    await settle(page);
    await mouseDrag(page, await middle(card('pass')), await middle(page.locator('.fdw .pl-holder')));
    same(await times(m, ['pass']), { pass: '2027-08-10' }, 'a card for any day of the week let go on the day is for that day');
  });

  await scenario('levels: Nodes carried in, Add cards', async ({ page, m, at }) => {
    await plan(page, m);
    await m(() => { map.addDaywheel(0, 260); map.look(-160, -90, 1); });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await settle(page);
    const col = (key) => page.locator(`.fpl-col[data-col="${key}"]`);
    const tree = await m(() => map.tree());
    // A Node of the map, let go on a week.
    await mouseDrag(page, await at('Answer emails'), await middle(col('2027-W33')));
    same([await times(m, ['email']), await m(() => map.tree()) === tree], [{ email: '2027-W33' }, true], 'a Node let go on a column gets its time, and stays in the map');
    ok((await columns(page))['W316 – 22'].includes('Answer emails'), 'and is a card there');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await times(m, ['email']), { email: null }, 'one undo');
    // Add cards: what has no time.
    await page.locator('.fpl-add').click();
    await settle(page);
    const side = page.locator('.fpl-page .fsb-side'), listed = () => side.locator('.fs-title').allTextContents();
    const names = await listed();
    ok(names.includes('Answer emails') && !names.includes('Ethics form') && !names.includes('Read'), `it lists the Nodes with no time, not those under one that has (${names})`);
    const plus = side.locator('[data-tcard=email] .fs-plus');
    await plus.click();
    await settle(page);
    same([await times(m, ['email']), (await listed()).includes('Answer emails'), (await columns(page))['Any time in August']], [{ email: '2027-08' }, false, ['Answer emails', 'Literature review']], 'its + : any time in August');
    await page.keyboard.press('Control+z');
    await settle(page);
    await mouseDrag(page, await middle(side.locator('[data-tcard=email]')), await middle(col('2027-W32')));
    same(await times(m, ['email']), { email: '2027-W32' }, 'or dragged into a week');
    await page.keyboard.press('Control+z');
    await settle(page);
    // Over the list the weeks stay where they were scrolled to.
    const left = () => page.locator('.fpl-scroll').evaluate((p) => p.scrollLeft);
    await page.locator('.fpl-scroll').evaluate((p) => { p.scrollLeft = 60; });
    // A week that is out of sight behind the list: held at the edge, the weeks scroll by.
    const from = await middle(side.locator('[data-tcard=email]')), pane = await page.locator('.fpl-scroll').boundingBox();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y - 10, { steps: 3 });
    await page.waitForTimeout(200);
    same([await page.locator('.fs-ghost').count(), await left()], [1, 60], 'a card carried over the list does not scroll the weeks');
    await page.mouse.move(pane.x + pane.width - 8, from.y, { steps: 6 });
    await page.waitForFunction(() => { const p = document.querySelector('.fpl-scroll'); return p.scrollLeft >= p.scrollWidth - p.clientWidth - 1; });
    await page.mouse.up();
    await settle(page);
    same(await times(m, ['email']), { email: '2027-W34' }, 'or, held at the edge, into one that was out of sight');
    await page.keyboard.press('Control+z');
    await settle(page);
    // The filters: by priority, by branch.
    await m(() => { map.select(['Answer emails']); map.send({ do: 'priority', priority: 1 }); });
    await side.locator('[data-filter=p1]').click();
    await settle(page);
    same(await listed(), ['Answer emails'], 'P1 only');
    await side.locator('[data-filter=p1]').click();
    await side.locator('select').selectOption('b');
    await settle(page);
    same((await listed()).includes('Answer emails'), false, 'one branch only');
    await page.keyboard.press('Control+z');
    await settle(page);
    ok(!(await m(() => map.mapText())).includes('priority-1'), 'after the list of branches the keys are the map\'s');
  });

  /** The middle of the slice (or quarter, or middle) of the wheel that stands for a period, on the page. */
  const spotOn = (page) => (key) => page.locator(`.fpw [data-col="${key}"] .fpw-hit`).evaluate((h) => {
    const b = h.getBBox(), c = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(h.getScreenCTM());
    return { x: c.x, y: c.y };
  });

  // The Calendar look of a month (docs/design/google-calendar.md, C1). Today is Monday 9 August 2027.
  await scenario('levels: the calendar', async ({ page, m, box, file, at }) => {
    await plan(page, m);
    await m(() => { map.addDaywheel(0, 200); map.resizeDaywheel(map.daywheelBoxIds()[0], 900, 560); map.look(-60, 140, 1); });
    await settle(page);
    const look = (name) => page.locator('.fpl-looks button', { hasText: name });
    const step = (name) => page.locator('.fpl-step', { hasText: name });
    await step('2027').click();
    await settle(page);
    same(await look('Calendar').count(), 0, 'a year has no calendar');
    await step('2027').click(); // (its list; a month is reached by the column below)
    await page.keyboard.press('Escape');
    await page.locator('.fpl-colname[data-go="2027-Q3"]').click();
    await page.locator('.fpl-colname[data-go="2027-08"]').click();
    await settle(page);
    await look('Calendar').click();
    await settle(page);
    same([(await file()).formaDaywheel.look, await look('Calendar').getAttribute('aria-pressed')], ['calendar', 'true'], 'the box keeps the choice in the file');
    /** What each day, group or week label holds, by its data-col; bars by the days they lie over. */
    const cells = () => page.locator('.fpl-calday, .fpl-calgroup').evaluateAll((list) => Object.fromEntries(list.filter((c) => c.querySelector('.ft-card'))
      .map((c) => [c.dataset.col, [...c.querySelectorAll('.ft-card')].map((k) => k.dataset.tcard)])));
    const bars = () => page.locator('.fpl-calbar').evaluateAll((list) => list.map((b) => {
      const r = b.getBoundingClientRect(), days = [...b.parentElement.querySelectorAll('.fpl-calday')].filter((d) => { const x = d.getBoundingClientRect(); return x.left + x.width / 2 > r.left && x.left + x.width / 2 < r.right; });
      return `${b.querySelector('.ft-card').dataset.tcard} ${days[0].dataset.col.slice(5)} ${days[days.length - 1].dataset.col.slice(5)}`;
    }));
    same(await page.locator('.fpl-calwk').allTextContents(), ['Jul W5', 'W1', 'W2', 'W3', 'W4', 'Sep W1'], 'every week with a day of August');
    same(await cells(), { '2027-08': ['lit'], '2027-W32': ['pass'], '2027-08-09': ['ethics'] }, 'each task in its day; what has no day, above');
    same(await bars(), ['talk 08-09 08-15', 'talk 08-16 08-20'], 'days that go on are a bar, on each of its weeks, over those days');
    const day = (d) => page.locator(`.fpl-calday[data-col="${d}"]`);
    const spot = async (d) => { const r = await day(d).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height - 6 }; };
    const card = (id) => page.locator(`.fdw .ft-card[data-tcard=${id}]`).first();
    const over = () => page.locator('.fpl-over').evaluateAll((l) => l.map((x) => x.dataset.col));
    // To a day of a week that is September's (the thing to try first): the list scrolls to it if it has to.
    await day('2027-08-30').scrollIntoViewIfNeeded();
    const from = await middle(card('ethics')), to = await spot('2027-08-30');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    same(await over(), ['2027-08-30'], 'carried over 30 August, that day lights up');
    await page.mouse.up();
    await settle(page);
    same([await times(m, ['ethics']), (await cells())['2027-08-30']], [{ ethics: '2027-08-30' }, ['ethics']], 'and gets that day');
    await page.keyboard.press('Control+z');
    await settle(page);
    // A bar taken hold of on Wednesday and let go on Thursday: a day later, as long as it was.
    await day('2027-08-09').scrollIntoViewIfNeeded();
    const bar = await page.locator('.fpl-calbar .ft-card').first().boundingBox(), wed = await spot('2027-08-11'), thu = await spot('2027-08-12');
    await mouseDrag(page, { x: wed.x, y: bar.y + bar.height / 2 }, { x: thu.x, y: bar.y + bar.height / 2 });
    same(await times(m, ['talk']), { talk: '2027-08-10/2027-08-21' }, 'let go on the bar\'s own line, a day further');
    await page.keyboard.press('Control+z');
    await settle(page);
    // The same from one box's calendar into another's: it still moves by as far as it was carried.
    const second = await m(() => { const i = map.addDaywheel(940, 200); map.resizeDaywheel(i, 900, 560); map.setDaywheelLook(i, 'calendar'); map.look(-20, 140, 0.6); return i; });
    await settle(page);
    const other = page.locator(`.fdw[data-daywheel-box="${second}"]`), first = page.locator('.fdw').first();
    await other.locator('.fpl-step', { hasText: 'Q3' }).click();
    await other.locator('.fpl-colname[data-go="2027-08"]').click();
    await settle(page);
    const held = await first.locator('.fpl-calday[data-col="2027-08-11"]').boundingBox();
    const row = await first.locator('.fpl-calbar .ft-card').first().boundingBox();
    const there = await other.locator('.fpl-calday[data-col="2027-08-12"]').boundingBox();
    await mouseDrag(page, { x: held.x + held.width / 2, y: row.y + row.height / 2 }, { x: there.x + there.width / 2, y: there.y + there.height - 6 });
    same(await times(m, ['talk']), { talk: '2027-08-10/2027-08-21' }, 'a bar let go in another box moves a day, not to that day');
    await page.keyboard.press('Control+z');
    await settle(page);
    await m(() => { map.undo(); map.undo(); map.undo(); map.look(-60, 140, 1); }); // (the second box: added, sized, its look)
    await settle(page);
    // A Node of the map: onto a day, and after the drag of a bar it starts where it is let go.
    await day('2027-08-12').scrollIntoViewIfNeeded();
    await m(() => map.look(-300, -90, 0.7)); // (the Node and the box both in sight)
    await settle(page);
    await day('2027-08-12').scrollIntoViewIfNeeded();
    await mouseDrag(page, await at('Answer emails'), await spot('2027-08-12'));
    same(await times(m, ['email']), { email: '2027-08-12' }, 'a Node of the map let go on a day');
    await page.keyboard.press('Control+z');
    await settle(page);
    await m(() => map.look(-60, 140, 1));
    await settle(page);
    // The number of a week takes some time in it.
    await mouseDrag(page, await middle(card('ethics')), await middle(page.locator('.fpl-calwk[data-col="2027-W33"]')));
    same(await times(m, ['ethics']), { ethics: '2027-W33' }, 'let go on W3: some time in it');
    same((await cells())['2027-W33'], ['ethics'], 'it stands above, under that week');
    await page.keyboard.press('Control+z');
    await settle(page);
    // A tick, and a press selects the Node.
    await card('ethics').locator('.fs-subtick').click();
    await settle(page);
    same(await card('ethics').getAttribute('data-status'), 'done', 'ticked');
    await page.keyboard.press('Control+z');
    await settle(page);
    await card('ethics').locator('.fs-title').click();
    await settle(page);
    same(await m(() => map.selected()), ['Ethics form'], 'a click selects its Node');
    // In by a date and by a week's number; other levels show columns and leave the choice.
    await day('2027-08-10').locator('.fpl-calnum').click();
    await settle(page);
    same(await path(page), '2027 › Q3 Jul – Sep › August › W2 › Tue 10', 'a date opens its day');
    await step('August').click();
    await settle(page);
    await page.locator('.fpl-calwk[data-col="2027-W32"]').click();
    await settle(page);
    same([await path(page), await look('Calendar').count(), await look('Columns').getAttribute('aria-pressed'), await page.locator('.fpl-col').count()],
      ['2027 › Q3 Jul – Sep › August › W2', 0, 'true', 8], 'a week: columns');
    await look('Columns').click();
    await settle(page);
    same((await file()).formaDaywheel.look, 'calendar', 'pressing the look shown loses nothing');
    await step('August').click();
    await settle(page);
    same(await page.locator('.fpl-calweek').count(), 6, 'back on the month: the calendar');
    // A full day says how many more, and goes in.
    await m(() => ['m1', 'm2', 'm3', 'm4', 'm5'].forEach((id) => map.graft('a', { id, title: id, formaDate: { start: '2027-08-04' } })));
    await settle(page);
    same(await day('2027-08-04').locator('.fpl-calmore').textContent(), '+ 3 more', 'three lines a day');
    await day('2027-08-04').locator('.fpl-calmore').click();
    await settle(page);
    same(await path(page), '2027 › Q3 Jul – Sep › August › W1 › Wed 4', 'more opens the day');
  });

  await scenario('levels: the wheel', async ({ page, m, box, file, at }) => {
    await plan(page, m);
    await m(() => { map.addDaywheel(0, 260); map.look(-160, -60, 1); });
    await settle(page);
    const look = (name) => page.locator('.fpl-looks button', { hasText: name });
    same(await look('Wheel').count(), 0, 'a day is the Daywheel: no switch');
    await page.locator('.fpl-step', { hasText: '2027' }).click();
    await settle(page);
    const asColumns = await columns(page), selected = await m(() => map.selected());
    await look('Wheel').click();
    await settle(page);
    const spot = spotOn(page);
    const over = () => page.locator('.fpl-over').evaluateAll((l) => l.map((x) => x.dataset.col));
    same([(await file()).formaDaywheel, await m(() => map.selected())], [{ look: 'wheel' }, selected], 'the box keeps its look in the file; what was selected stays');
    same([await page.locator('.fpw-cell').count(), await columns(page)], [16, asColumns], 'a year: 12 months and 4 quarters, and beside them the same cards as the columns');
    const w = await page.locator('.fpw').boundingBox(), l = await page.locator('.fpl-scroll').boundingBox();
    ok(w.width > 200 && w.height > 200 && l.x >= w.x + w.width, `the wheel is left of the list (${JSON.stringify([w, l])})`);
    // A card of the list let go on a month; on a month it is in already its day stays; on the middle, some time in the year.
    const card = (id) => page.locator(`.fdw .ft-card[data-tcard=${id}]:not([data-shadow])`);
    const from = await middle(card('ch2')), oct = await spot('2027-10');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(oct.x, oct.y, { steps: 6 });
    same(await over(), ['2027-10'], 'carried over October, it lights up');
    await page.mouse.up();
    await settle(page);
    same([await times(m, ['ch2']), await over(), await path(page)], [{ ch2: '2027-10' }, [], '2027'], 'let go there: some time in October, and the page stays');
    await page.keyboard.press('Control+z');
    await settle(page);
    await card('ethics').scrollIntoViewIfNeeded();
    await mouseDrag(page, await middle(card('ethics')), await spot('2027-08'));
    same(await times(m, ['ethics']), { ethics: '2027-08-09' }, 'its own month: its day stays');
    await mouseDrag(page, await middle(card('ethics')), await spot('2027-Q4'));
    same(await times(m, ['ethics']), { ethics: '2027-Q4' }, 'a quarter at the end of its line');
    await page.keyboard.press('Control+z');
    await settle(page);
    // A Node of the map; one undo each.
    await mouseDrag(page, await at('Answer emails'), await spot('2027'));
    same(await times(m, ['email']), { email: '2027' }, 'a Node of the map let go on the middle: some time in the year');
    await page.keyboard.press('Control+z');
    await settle(page);
  });

  await scenario('levels: the wheel, going in', async ({ page, m, box, file }) => {
    await plan(page, m);
    await m(() => { map.addDaywheel(0, 260); map.look(-160, -60, 1); });
    await settle(page);
    const look = (name) => page.locator('.fpl-looks button', { hasText: name });
    await page.locator('.fpl-step', { hasText: '2027' }).click();
    await look('Wheel').click();
    await settle(page);
    const spot = spotOn(page);
    // By the pieces: a quarter, a month, a week, a day.
    const go = async (key) => { const p = await spot(key); await page.mouse.click(p.x, p.y); await settle(page); return [await path(page), await page.locator('.fpw-cell').count()]; };
    same(await go('2027-Q3'), ['2027 › Q3 Jul – Sep', 3], 'a click on Q3: its 3 months');
    same(await go('2027-08'), ['2027 › Q3 Jul – Sep › August', 4], 'August: its 4 weeks');
    const b0 = await box().boundingBox();
    const w3 = await spot('2027-W33');
    await mouseDrag(page, w3, { x: w3.x + 60, y: w3.y + 30 });
    same([await box().boundingBox(), await path(page)], [b0, '2027 › Q3 Jul – Sep › August'], 'a drag from a piece moves nothing');
    same(await go('2027-W32'), ['2027 › Q3 Jul – Sep › August › W2', 7], 'a week: its 7 days');
    same(await go('2027-08-10'), ['2027 › Q3 Jul – Sep › August › W2 › Tue 10', 0], 'a day: the Daywheel');
    ok(await box().locator('.pl-holder').isVisible(), 'which shows');
    // A double click on a day, with the colour tool on: the second press is not one on the hours that came under it.
    await box().locator('.pl-tool-colour').click();
    await page.locator('.fpl-step', { hasText: 'W2' }).click();
    await settle(page);
    const wed = await spot('2027-08-11');
    await page.mouse.dblclick(wed.x, wed.y);
    await settle(page);
    same([await path(page), await m(() => Object.keys(map.dayFiles()))], ['2027 › Q3 Jul – Sep › August › W2 › Wed 11', []], 'a double click on a day opens it, and paints nothing');
    await page.mouse.click(wed.x, wed.y);
    await settle(page);
    same(await m(() => Object.keys(map.dayFiles())), ['planner/2027-08-11.json'], 'the next press does');
    // Undo of the switch, from the page: columns again, and the head says so.
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await page.keyboard.press('Control+z');
    await settle(page);
    same([(await file()).formaDaywheel, await page.locator('.fpw').count(), await look('Columns').getAttribute('aria-pressed')], [{}, 0, 'true'], 'one Ctrl+Z: columns');
  });

  await scenario('levels: the wheel at 50 and 150 %, narrow, empty', async ({ page, m, box }) => {
    await plan(page, m);
    const id = await m(() => { const i = map.addDaywheel(0, 200); map.look(-160, 130, 1); return i; });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await page.locator('.fpl-looks button', { hasText: 'Wheel' }).click();
    for (const [s, key] of [[0.5, '2027-W33'], [1.5, '2027-W31']]) {
      await m((z) => map.look(-60 / z, 200 - 70 / z, z), s);
      await settle(page);
      const r = await page.locator(`.fpw [data-col="${key}"] .fpw-name`).boundingBox();
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
      await settle(page);
      same(await path(page), `2027 › Q3 Jul – Sep › August › ${key === '2027-W33' ? 'W3' : 'W1'}`, `${s}: a click goes into the week under the mouse`);
      await page.locator('.fpl-step', { hasText: 'August' }).click();
    }
    await m((i) => { map.resizeDaywheel(i, 380, 560); map.look(-160, 130, 1); }, id);
    await settle(page);
    const w = await page.locator('.fpw').boundingBox(), l = await page.locator('.fpl-scroll').boundingBox(), b = await box().boundingBox();
    ok(l.y >= w.y + w.height && w.height > 180 && l.height > 120 && l.y + l.height <= b.y + b.height, `a narrow box: the wheel is over the list (${JSON.stringify([w, l])})`);
    await m((i) => map.resizeDaywheel(i, 300, 560), id);
    await settle(page);
    const edge = await box().boundingBox();
    ok(await page.locator('.fpl-nav button').evaluateAll((all, right) => all.every((x) => x.getBoundingClientRect().right <= right), edge.x + edge.width), 'in the narrowest box every button of its head is inside it');
    await page.locator('.fpl-more-box').click();
    same(((await m(() => map.menu())) ?? []).map((i) => i.title), ['Delete'], 'the ⋯ of its head has the box\'s menu');
    await page.getByLabel('Next month').click();
    await page.getByLabel('Next month').click();
    await settle(page);
    same([await page.locator('.fpw-cell').count(), await page.locator('.fpl-empty').textContent()], [4, 'Nothing here yet. Drag a Node onto the wheel, or press + Add cards.'], 'a month with nothing says how to fill it');
  });

  await scenario('levels: a card carried by a finger', async ({ page, m }) => {
    // (A laptop with a touch screen. WebKit has no way to send touch from here.)
    if (isWebkit) return;
    await plan(page, m);
    await m(() => { map.addDaywheel(0, 200); map.look(-160, 130, 1); });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await settle(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const carry = async (hold) => {
      const from = await middle(page.locator('[data-tcard=ethics] .fs-title')), to = await middle(page.locator('.fpl-col[data-col="2027-W34"]'));
      const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1 }] : [] });
      await send('touchStart', from);
      if (hold) await page.waitForTimeout(350);
      for (let i = 1; i <= 8; i++) await send('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
      await send('touchEnd', null);
      await settle(page);
      return times(m, ['ethics']);
    };
    same(await carry(false), { ethics: '2027-08-09' }, 'a finger that slides at once lifts nothing');
    same(await carry(true), { ethics: '2027-W34' }, 'after a hold it carries the card to another week');
  });

  await scenario('levels: a board\'s card carried in', async ({ page, m }) => {
    await plan(page, m);
    await m(() => { map.graft('email', { id: 'reply', title: 'Reply to the bank' }); map.send({ do: 'toggle-kanban', id: 'a' }); map.addDaywheel(0, 300); map.look(-160, 0, 1); });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await settle(page);
    const tree = await m(() => map.tree());
    await mouseDrag(page, await middle(page.locator('[data-task=reply]')), await middle(page.locator('.fpl-col[data-col="2027-W33"]')));
    same([await times(m, ['reply']), await m(() => map.tree()) === tree, await page.locator('.fpl-over').count()], [{ reply: '2027-W33' }, true, 0], 'it gets the time and stays on its board');
  });

  await scenario('levels: not done in time', async ({ page, m, box }) => {
    await plan(page, m);
    await m(() => {
      const kid = (id, title, formaDate, more = {}) => map.graft('b', { id, title, formaDate, ...more });
      kid('tax', 'Tax form', { in: '2027-07' });
      kid('trip', 'Book the trip', { start: '2027-07-05', end: '2027-07-09' });
      kid('gone', 'Done in July', { in: '2027-07' }, { formaTask: { status: 'done' } });
      map.addDaywheel(0, 200);
      map.look(-160, 130, 1);
    });
    await settle(page);
    const left = page.locator('.fpl-left');
    const line = () => left.locator('.fpl-lefttext').textContent();
    same(await line(), '2 not done from before today', 'the day says what was not done before it');
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await settle(page);
    same([await line(), await left.locator('.ft-card').count()], ['2 not done from July', 0], 'and so does the month, closed');
    await page.getByLabel('Next month').click();
    same(await left.count(), 0, 'another month does not');
    await page.getByLabel('Previous month').click();
    await left.getByText('Show').click();
    await settle(page);
    same(await left.locator('.fs-title').allTextContents(), ['Tax form', 'Book the trip'], 'Show lists them');
    await left.locator('.fpl-row', { hasText: 'Tax form' }).getByText('→ August').click();
    await settle(page);
    same([await times(m, ['tax', 'trip']), await line()], [{ tax: '2027-08', trip: '2027-07-05/2027-07-09' }, '1 not done from July'], 'one brought to August');
    await page.keyboard.press('Control+z');
    await settle(page);
    // Dragged out of the list into a week.
    await mouseDrag(page, await middle(left.locator('[data-tcard=trip]')), await middle(page.locator('.fpl-col[data-col="2027-W33"]')));
    same(await times(m, ['trip']), { trip: '2027-08-16/2027-08-20' }, 'or dragged into a week, as long as it was');
    await page.keyboard.press('Control+z');
    await settle(page);
    await left.locator('.fpl-row', { hasText: 'Tax form' }).getByText('Pick…').click();
    await settle(page);
    ok(await page.locator('.modal, .fn-when, [role=dialog]').first().isVisible(), 'Pick… opens the window that picks a time');
    await page.keyboard.press('Escape');
    await settle(page);
    await left.getByText('Move all to August').click();
    await settle(page);
    same([await times(m, ['tax', 'trip', 'gone']), await left.count()], [{ tax: '2027-08', trip: '2027-08-09/2027-08-13', gone: '2027-07' }, 0], 'Move all: what has days starts today, as long as it was');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await times(m, ['tax', 'trip']), { tax: '2027-07', trip: '2027-07-05/2027-07-09' }, 'one undo for all');
  });

  await scenario('levels: a card that a board has too', async ({ page, m }) => {
    await plan(page, m);
    await m(() => {
      map.select(['Write']);
      map.send({ do: 'when', when: { start: '2027-08-09', end: '2027-08-09' } });
      map.send({ do: 'toggle-kanban', id: 'b' });
      map.addDaywheel(0, 420);
      map.look(-160, 0, 1);
    });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'W2' }).click();
    await settle(page);
    const card = (id) => page.locator(`.fdw .ft-card[data-tcard=${id}]:not([data-shadow])`);
    // "Write" is done: the board has it in its folded "1 done" and does not draw it.
    await card('c22').click();
    same([await m(() => map.selected()), await page.locator('.fb-board [data-id=c22]').count()], [['Write'], 0], 'a card the board does not show is selected itself, not the board');
    const p = await card('c22').boundingBox();
    await rightClick(page, m, p.x + 40, p.y + 12);
    await m(() => map.pick(['When', 'Tomorrow']));
    await settle(page);
    same([(await columns(page))['Mon9*'], (await columns(page))['Tue10']], [['Interviews', 'Ethics form'], ['Interviews ~', 'Write ✓']], 'its menu is its own');
    // "Ethics form" is a card of the board: Enter and Tab here do not open the board's editor.
    await card('ethics').click();
    const tree = await m(() => map.tree());
    for (const key of ['Enter', 'Tab']) await page.keyboard.press(key);
    await settle(page);
    same([await m(() => ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) || document.activeElement.isContentEditable), await m(() => map.tree())], [false, tree], 'Enter and Tab open nothing on the board');
  });

  // (With no Sprint box in the map, the Daywheel box is the only one to read the files behind doors.)
  await scenario('levels: a change behind a door shows, with no Sprint box', async ({ page, m, box }) => {
    const RA = 'Areas/RA.forma';
    await page.clock.setSystemTime(new Date(2027, 7, 9, 10, 0));
    await m(([p]) => {
      map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'plan', title: 'Plan' }]);
      map.editFile(p, 'drj', { formaDate: { start: '2027-08-09' } });
      map.editFile(p, 'plan', { formaKanban: { open: true }, formaDoc: { file: 'Areas/Plan.md', view: 'board' } });
      map.putText('Areas/Plan.md', '## Writing\n- [ ] Slides\n');
      map.makeDoor('b', p, `root-${p}`);
      map.addDaywheel(0, 200);
      map.look(-160, 130, 1);
    }, [RA]);
    await settle(page); await settle(page);
    const title = page.locator('.fdw .ft-card[data-tcard=drj] .fs-title');
    same(await title.textContent(), 'Dr J', 'the task in the file behind the door is there');
    // Another tab or device changes that file, and the vault says so (the others are read again a moment later).
    await m(([p]) => map.editFile(p, 'drj', { title: 'Dr J, PhD' }), [RA]);
    await settle(page); await settle(page); await settle(page);
    same(await title.textContent(), 'Dr J, PhD', 'a change in the file behind the door shows');
    // And the .md whose cards that file shows (EM7).
    await page.locator('.fpl-step', { hasText: 'W2' }).click();
    await settle(page);
    await page.locator('.fpl-add').click();
    await settle(page);
    const offered = () => box().locator('.fsb-add .fs-title, [data-list=add] .fs-title').allTextContents();
    ok((await offered()).includes('Slides'), `Add cards offers the card of the .md (${await offered()})`);
    await m(() => map.putText('Areas/Plan.md', '## Writing\n- [ ] Ten slides\n'));
    await settle(page); await settle(page); await settle(page);
    ok((await offered()).includes('Ten slides'), `a change in the .md behind the door shows (${await offered()})`);
  });

  await scenario('levels: a door whose file cannot be read is said, with no Sprint box', async ({ page, m }) => {
    await page.clock.setSystemTime(new Date(2027, 7, 9, 10, 0));
    await m(() => {
      map.makeDoor('b', 'Areas/Gone.forma', 'gone');
      map.addDaywheel(0, 200);
      map.look(-160, 130, 1);
    });
    await settle(page); await settle(page); await settle(page);
    same(await page.locator('.fdw .fpl-note').allTextContents(), ['Gone cannot be read: the cards in it are not shown.'], 'not left at Reading…');
  });

  await scenario('levels: a file behind a door', async ({ page, m }) => {
    const RA = 'Areas/RA.forma';
    await page.clock.setSystemTime(new Date(2027, 7, 9, 10, 0));
    await m(([p]) => {
      map.putForma(p, [{ id: 'drj', title: 'Dr J' }]);
      map.editFile(p, 'drj', { formaDate: { start: '2027-08-09' } });
      map.makeDoor('b', p, `root-${p}`);
      map.addDaywheel(0, 200);
      map.look(-160, 130, 1);
    }, [RA]);
    await settle(page); await settle(page);
    const card = page.locator('.fdw .ft-card[data-tcard=drj]');
    same([await card.locator('.fs-title').textContent(), await card.locator('.fs-path').textContent()], ['Dr J', 'RA'], 'a task in the file behind the door is there, with no Sprint box in the map');
    const text = await m(() => map.mapText());
    await card.locator('.fs-subtick').click();
    await m(() => map.doorWritesIdle());
    await settle(page);
    same([(await m(([p]) => map.taskInFile(p, 'drj'), [RA])).status, await card.getAttribute('data-status'), await m(() => map.mapText()) === text], ['done', 'done', true], 'its tick is written in that file, not in this one');
    const at = await card.boundingBox();
    await rightClick(page, m, at.x + 60, at.y + 10);
    await m(() => map.pick(['When', 'Tomorrow']));
    await m(() => map.doorWritesIdle());
    await settle(page);
    same(await card.count(), 0, 'and so is When: it is not of this day any more');
    await page.locator('.fpl-step', { hasText: 'W2' }).click();
    await settle(page);
    same((await columns(page))['Tue10'], ['Dr J ✓'], 'but of the next');
    await card.dblclick();
    await settle(page);
    same((await m(() => map.openedFiles())).at(-1).sub, '#^drj', 'a double click opens its file at it');
  });

  await scenario('beside a branch (Add view): only its Nodes', async ({ page, m, box, at }) => {
    await plan(page, m);
    await m(() => { map.graft('thesis', { id: 'exam', title: 'Find examiner' }); map.look(0, 0, 1); });
    await settle(page);
    const branch = await at('Thesis');
    await page.mouse.click(branch.x, branch.y, { button: 'right' });
    await m(([a, b]) => map.contextMenu(a, b), [branch.x, branch.y]);
    const before = await m(() => map.mapText());
    await m(() => map.pick(['Add view', 'Daywheel']));
    await settle(page);
    const view = async () => JSON.parse(await m(() => map.current()))[0].rootTopic.children.detached?.find((t) => t.formaView);
    same((await view()).formaView, { of: 'thesis', as: 'daywheel' }, 'one field on a floating Node');
    const name = () => box().locator('.fdw-name').textContent();
    same([await name(), await path(page)], ['Thesis· Daywheel view⋯', '2027 › Q3 Jul – Sep › August'], 'named after the branch, on the month');
    same(await columns(page), { 'Any time in August': ['Literature review'], 'W29 – 15*': ['Interviews', 'Ethics form'], 'W316 – 22': ['Interviews ~'] }, 'only the Nodes of the branch');
    await m(() => map.undo());
    same(await m(() => map.mapText()), before, 'Add view is one undo step');
    await m(() => map.send({ do: 'redo' }));
    await settle(page);

    await page.locator('.fpl-step', { hasText: '2027' }).click();
    await settle(page);
    same(await columns(page), { 'Q3Jul – Sep*': ['Thesis chapter 2', 'Literature review', 'Interviews', 'Ethics form'] }, 'the year of the branch: no Learn to swim');
    await page.locator('.fpl-add').click();
    await settle(page);
    same(await box().locator('.fsb-add .fs-title, [data-list=add] .fs-title').allTextContents(), ['Find examiner'], 'Add cards offers the branch\'s Nodes with no time, no other');
    await page.locator('.fpl-add').click();

    // A Node of another branch cannot be let go in it; one of its own cards is dragged as in any Daywheel box.
    const tree = await m(() => map.tree());
    const other = await at('Answer emails'), q4 = await box().locator('.fpl-col[data-col="2027-Q4"]').boundingBox();
    await mouseDrag(page, other, { x: q4.x + q4.width / 2, y: q4.y + 80 });
    same(await m(() => map.tree()), tree, 'a Node of another branch stays where it was, with no time');
    const card = await box().locator('[data-tcard=ethics]').boundingBox();
    await mouseDrag(page, { x: card.x + 40, y: card.y + 10 }, { x: q4.x + q4.width / 2, y: q4.y + 80 });
    same((await columns(page))['Q4Oct – Dec'], ['Ethics form'], 'a card of the branch gets the time of the column');

    await page.locator('.fpl-looks button', { hasText: 'Wheel' }).click();
    await settle(page);
    same([(await view()).formaView.display, await box().locator('.fpw svg').count()], [{ look: 'wheel' }, 1], 'its look is the box\'s own');
    await page.locator('.fpl-looks button', { hasText: 'Columns' }).click();
    await settle(page);

    // The day: the hours are the day's, the tasks beside them the branch's.
    await page.locator('.fpl-colname[data-go="2027-Q3"]').click();
    await page.locator('.fpl-colname[data-go="2027-08"]').click();
    await page.locator('.fpl-colname[data-go="2027-W32"]').click();
    await page.locator('.fpl-colname[data-go="2027-08-09"]').click();
    await settle(page);
    same([await box().locator('.pl-holder').isVisible(), await box().locator('.fpl-tasks .fs-title').allTextContents()], [true, ['Interviews']], 'no Renew passport: it is of another branch');
    // The row with the branch's name is no place of the day: a Node let go there keeps its time.
    const nameAt = await box().locator('.fdw-viewkind').boundingBox(), timed = await m(() => map.mapText());
    await mouseDrag(page, await at('Literature review'), { x: nameAt.x + 40, y: nameAt.y + 8 });
    same(await m(() => map.mapText()), timed, 'a Node let go on the name keeps its time');
    const fits = await box().evaluate((el) => { const a = el.getBoundingClientRect(); return [...el.querySelectorAll('.fdw-name, .fdw-view')].map((p) => { const b = p.getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1; }); });
    same(fits, [true, true], 'the name and the Daywheel fit in the box');

    // Its corner sizes it, in its own field.
    const b = await box().boundingBox();
    await mouseDrag(page, { x: b.x + b.width - 6, y: b.y + b.height - 6 }, { x: b.x + b.width - 106, y: b.y + b.height + 34 });
    const sized = (await view()).formaView;
    ok(near(sized.width, 620, 3) && near(sized.height, 480, 3), `resized (${JSON.stringify(sized)})`);

    // The name goes to the branch, and follows its name.
    await box().locator('.fdw-home').click();
    await settle(page);
    same(await m(() => map.selected()), ['Thesis'], 'its name goes to the branch');
    await page.keyboard.press('F2');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('PhD');
    await page.keyboard.press('Enter');
    await settle(page);
    ok((await name()).startsWith('PhD'), 'the box follows the name of the branch');

    // Its menu; Remove view leaves the branch.
    const row = await box().locator('.fdw-viewkind').boundingBox();
    same(await rightClick(page, m, row.x + 4, row.y + 6), ['Pitch', 'Open in map', 'Remove view', 'Connect to…', 'Boundary'], 'its menu');
    await m(() => map.pick(['Remove view']));
    await settle(page);
    same([await box().count(), await view() ?? null, (await m(() => map.tree())).includes('Interviews')], [0, null, true], 'Remove view takes the box only');
  });

  await scenario('levels: long lists, a small box', async ({ page, m, box }) => {
    await page.clock.setSystemTime(new Date(2027, 7, 14, 10, 0)); // (Saturday: its column is far to the right)
    const id = await m(() => {
      map.graft('b', { id: 'many', title: 'Many', children: { attached: [
        ...Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, title: `Task ${i}`, formaDate: { in: '2027-W32' } })),
        ...Array.from({ length: 24 }, (_, i) => ({ id: `d${i}`, title: `Today ${i}`, formaDate: { start: '2027-08-14' } })),
      ] } });
      const i = map.addDaywheel(0, 200);
      map.resizeDaywheel(i, 460, 380);
      map.look(-160, 130, 1);
      return i;
    });
    await settle(page);
    const week = box().locator('.fpl-anyday');
    same([await week.locator('.ft-card').count(), await week.locator('.fpl-more').textContent()], [5, '+ 25 more'], 'beside a day, a few of the week');
    ok(await box().locator('.pl-list').evaluate((l) => l.clientHeight > 90), 'the hours keep their room');
    await page.locator('.fpl-step', { hasText: 'W2' }).click();
    await settle(page);
    const any = page.locator('.fpl-col[data-any]'), sat = page.locator('.fpl-col[data-current]');
    same([await any.locator('.ft-card').count(), await any.locator('.fpl-count').textContent()], [20, '30'], 'a column draws twenty, and counts all');
    const inView = (el) => el.evaluate((c) => { const a = c.getBoundingClientRect(), b = c.closest('.fpl-page').getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; });
    same([await inView(sat), await inView(any)], [true, false], 'wider than the box, the page shows today\'s column');
    // The mouse wheel: a list scrolls, the map stays.
    const v = await m(() => map.viewport()), r = await sat.boundingBox();
    await page.mouse.move(r.x + 40, r.y + 120);
    await page.mouse.wheel(0, 150);
    await settle(page);
    const top = () => sat.locator('.fpl-cards').evaluate((l) => l.scrollTop);
    same([await top() > 100, await m(() => map.viewport())], [true, v], 'the mouse wheel scrolls the column, not the map');
    // A change on the map: the cards are made again, and stay where they were scrolled. Drawn again in a new size too.
    const was = await top();
    await m(() => { map.select(['Today 9']); map.send({ do: 'priority', priority: 1 }); });
    await settle(page);
    same([await top(), await inView(sat)], [was, true], 'an edit leaves it where it was scrolled');
    await m((i) => map.resizeDaywheel(i, 480, 380), id);
    await settle(page);
    same([await top(), await inView(sat)], [was, true], 'and so does the box drawn again');
    await page.mouse.move(r.x + 40, r.y + 120);
    await page.mouse.wheel(-900, 0);
    await settle(page);
    same(await inView(any), true, 'sideways, it scrolls the page');
    await any.locator('.fpl-more').click();
    await settle(page);
    same(await any.locator('.ft-card').count(), 30, '"+ 10 more" shows the rest');
  });

  /** A finger held on the middle of [at] long enough to lift. */
  const holdOn = async (page, at) => {
    const cdp = await page.context().newCDPSession(page);
    const point = { x: at.x + at.width / 2, y: at.y + at.height / 2, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(450);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page);
  };
  const big = async (loc, what) => {
    const r = await loc.boundingBox();
    ok(r.width >= 43.5 && r.height >= 43.5, `${what} is big enough for a finger (${r.width} x ${r.height})`);
  };
  /** The parts of a phone's list: each name with its cards, or "-" when it is folded. */
  const listed = (page, where) => page.locator(`${where} .fpl-col`).evaluateAll((cols) => cols.map((c) => `${c.querySelector('.fpl-colname').textContent}: ${c.querySelector('.fpl-cards') ? [...c.querySelectorAll('.fs-title')].map((t) => t.textContent).join(', ') : c.querySelector('.fpl-fold') ? '- ' + c.querySelector('.fpl-fold').textContent : ''}`));

  await scenario('tab levels: a phone\'s list', async ({ page, m }) => {
    await plan(page, m);
    await m(() => map.openLevelsTab(true));
    await settle(page);
    const tab = '.smoke-levels-tab', card = (id) => page.locator(`${tab} .ft-card[data-tcard=${id}]`);
    same([await path(page), await page.locator(`${tab} .fpl-tasks .fs-title`).allTextContents()], ['2027 › Q3 Jul – Sep › August › W2 › Mon 9', ['Interviews', 'Ethics form', 'Renew passport']], 'the tab opens on today, its tasks over the hours');
    // (A longer wait for this one: WebKit's first tap on this page took 2.9 s on a busy CI machine; the step was there and still.)
    await page.locator(`${tab} .fpl-step`, { hasText: 'Q3' }).tap({ timeout: 10000 });
    await settle(page);
    same(await listed(page, tab), ['Any time in Q3: Thesis chapter 2', 'July5 weeks: ', 'August4 weeks: Literature review, Interviews, Renew passport, Ethics form', 'September5 weeks: '], 'a quarter is one list, the month of today open');
    same([await page.locator(`${tab} .fpl-looks button`).allTextContents(), await page.locator(`${tab} .fpl-add`).count()], [['List', 'Wheel'], 0], 'a list or a wheel; nothing is added by carrying');
    await big(card('lit').locator('.fs-subtick'), 'a tick');
    await big(page.locator(`${tab} .fpl-step`).first(), 'a step of the path');
    await big(page.locator(`${tab} .fpl-fold`).first(), 'the count that folds');
    // Folded and opened.
    await page.locator(`${tab} .fpl-col[data-col="2027-08"] .fpl-fold`).tap();
    await settle(page);
    same((await listed(page, tab))[2], 'August4 weeks: - 4', 'the count folds its part');
    await page.locator(`${tab} .fpl-col[data-col="2027-08"] .fpl-fold`).tap();
    await settle(page);
    // A tick: written in the Master map, which the map shows too; Undo on the notice takes it back.
    const text = await m(() => map.mapText());
    await card('lit').locator('.fs-subtick').tap();
    await m(() => map.levelsTabIdle());
    await settle(page);
    same([await card('lit').getAttribute('data-status'), (await m(() => map.taskInFile('Map.forma', 'lit'))).status], ['done', 'done'], 'a tick is written in the Master map');
    await m(() => map.levelsTabUndo());
    await settle(page);
    same([await card('lit').getAttribute('data-status'), await m(() => map.mapText()) === text], ['backlog', true], 'Undo on the notice takes it back');
    // A finger held on a card: When, in a sheet.
    await holdOn(page, await card('lit').locator('.fs-title').boundingBox());
    same(await page.locator('.fn-whensheet .fn-pshead').textContent(), 'When · Literature review', 'a finger held on a card opens its time');
    await page.locator('.fn-whensheet [data-when=today]').tap();
    await m(() => map.levelsTabIdle());
    await settle(page);
    same([(await m(() => map.taskInFile('Map.forma', 'lit'))) !== null, await card('lit').locator('.ft-when').textContent(), await page.locator('.fn-whensheet').count()], [true, 'Mon 9', 0], 'the time picked there is written, and the sheet goes');
    // The wheel, kept on this device.
    await page.locator(`${tab} .fpl-looks button`, { hasText: 'Wheel' }).tap();
    await settle(page);
    same([await page.locator(`${tab} .fpw`).isVisible(), await page.locator(`${tab} .fpl-fold`).count()], [true, 0], 'the wheel, with its whole list under it');
    await page.locator(`${tab} .fpl-looks button`, { hasText: 'List' }).tap();
    // Back to the day by the list's own names.
    await page.locator(`${tab} .fpl-today`).tap();
    await settle(page);
    same(await path(page), '2027 › Q3 Jul – Sep', 'Today stays on the level');
  }, true);

  await scenario('tab levels: a desktop, a file behind a door', async ({ page, m }) => {
    const RA = 'Areas/RA.forma';
    await plan(page, m);
    await m(([p]) => {
      map.putForma(p, [{ id: 'drj', title: 'Dr J' }]);
      map.editFile(p, 'drj', { formaDate: { start: '2027-08-09' } });
      map.makeDoor('b', p, `root-${p}`);
    }, [RA]);
    await settle(page);
    await m(() => map.openLevelsTab(false));
    await settle(page); await settle(page);
    const tab = '.smoke-levels-tab', card = page.locator(`${tab} .ft-card[data-tcard=drj]`);
    same(await card.locator('.fs-path').textContent(), 'RA', 'a task in the file behind a door is on the tab');
    const text = await m(() => map.mapText());
    await card.locator('.fs-subtick').click();
    await m(() => map.levelsTabIdle());
    await settle(page);
    same([(await m(([p]) => map.taskInFile(p, 'drj'), [RA])).status, await card.getAttribute('data-status'), await m(() => map.mapText()) === text], ['done', 'done', true], 'its tick is written in that file, not in the Master map');
    const at = await card.locator('.fs-title').boundingBox();
    await page.mouse.click(at.x + 10, at.y + 6, { button: 'right' });
    await settle(page);
    same((await m(() => map.menu())).filter((i) => i !== '---').map((i) => i.title), ['Backlog', 'WIP', 'Done', 'When…', 'Open in map'], 'its menu');
    await m(() => map.pick(['Open in map']));
    same(await m(() => map.levelsTabAsked()), [`open ${RA} drj`], 'Open in map goes to its own file');
    // Up to the week: columns, no carrying.
    await page.locator(`${tab} .fpl-step`, { hasText: 'W2' }).click();
    await settle(page);
    same([await page.locator(`${tab} .fpl-looks button`).allTextContents(), await page.locator(`${tab} .fpl-add`).count(), (await columns(page))['Mon9*']], [['Columns', 'Wheel'], 1, ['Interviews', 'Ethics form', 'Dr J ✓']], 'a desktop has the columns');
  });

  /** The small calendar in [where]: the day picked, the titles listed under it, and what each day with something shows. */
  const small = (page, where) => page.locator(`${where} .fpl-dots`).evaluate((root) => ({
    picked: root.querySelector('.fpl-dotday[aria-pressed=true]').dataset.col,
    head: root.querySelector('.fpl-dayhead').textContent,
    listed: [...root.querySelectorAll('.fpl-daylist .fs-title')].map((t) => t.textContent),
    dots: Object.fromEntries([...root.querySelectorAll('.fpl-dotday')].filter((d) => d.querySelector('.fpl-dot')).map((d) => [d.dataset.col.slice(5), d.querySelectorAll('.fpl-dot').length])),
  }));

  await scenario('tab levels: a phone\'s calendar', async ({ page, m }) => {
    await plan(page, m);
    await m(() => map.openLevelsTab(true));
    await settle(page);
    const tab = '.smoke-levels-tab', day = (d) => page.locator(`${tab} .fpl-dotday[data-col="${d}"]`);
    await page.locator(`${tab} .fpl-step`, { hasText: 'August' }).tap({ timeout: 10000 });
    await settle(page);
    await page.locator(`${tab} .fpl-looks button`, { hasText: 'Calendar' }).tap();
    await settle(page);
    same(await small(page, tab), { picked: '2027-08-09', head: 'Mon 9 ›', listed: ['Interviews', 'Ethics form'], dots: { '08-09': 1 } }, 'today is listed: its task and the days going over it');
    same([await page.locator(`${tab} .fpl-dotbar`).count(), await page.locator(`${tab} .fpl-daygroup .fs-title`).allTextContents()], [2, ['Literature review', 'Renew passport']], 'days that go on are a line; what has no day, under the list');
    await big(day('2027-08-11'), 'a day of the calendar');
    await big(page.locator(`${tab} .fpl-dayhead`), 'the way into the day');
    await big(page.locator(`${tab} .fpl-daylist .ft-card`).first(), 'a task listed');
    await day('2027-08-11').tap();
    await settle(page);
    same([(await small(page, tab)).picked, (await small(page, tab)).listed, await path(page)], ['2027-08-11', ['Interviews'], '2027 › Q3 Jul – Sep › August'], 'a tap lists that day, and stays on the month');
    await day('2027-08-12').tap();
    await settle(page);
    await day('2027-07-27').tap();
    await settle(page);
    same([(await small(page, tab)).listed, await page.locator(`${tab} .fpl-daynone`).textContent()], [[], 'Nothing on this day.'], 'a day of July shown in August, with nothing');
    await day('2027-08-09').tap();
    await settle(page);
    // A finger held on a task: When, as in the list.
    await holdOn(page, await page.locator(`${tab} .fpl-daylist .ft-card[data-tcard=ethics] .fs-title`).boundingBox());
    same(await page.locator('.fn-whensheet .fn-pshead').textContent(), 'When · Ethics form', 'a finger held on a task opens its time');
    await page.locator('.fn-whensheet [data-when=tomorrow]').tap();
    await m(() => map.levelsTabIdle());
    await settle(page);
    same([(await small(page, tab)).listed, (await small(page, tab)).dots], [['Interviews'], { '08-10': 1 }], 'its dot goes to the day picked there');
    // Into the day and back: the same day is listed.
    await day('2027-08-10').tap();
    await settle(page);
    await page.locator(`${tab} .fpl-dayhead`).tap();
    await settle(page);
    same(await path(page), '2027 › Q3 Jul – Sep › August › W2 › Tue 10', 'the name over the list goes into the day');
    await page.locator(`${tab} .fpl-step`, { hasText: 'August' }).tap();
    await settle(page);
    same([(await small(page, tab)).picked, await page.locator(`${tab} .fpl-looks button[aria-pressed=true]`).textContent()], ['2027-08-10', 'Calendar'], 'back: the calendar, on that day');
    await page.screenshot({ path: '/tmp/calendar-phone-tab.png' });
  }, true);

  await scenario('levels: a phone\'s calendar in the box', async ({ page, m, box, file }) => {
    await plan(page, m);
    if (isWebkit) return; // (no box there)
    await m(() => { const i = map.addDaywheel(0, 200); map.resizeDaywheel(i, 380, 640); map.setDaywheelLook(i, 'calendar'); map.look(-15, 100, 1); });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'August' }).tap();
    await settle(page);
    same([(await small(page, '.fdw')).picked, (await file()).formaDaywheel.look], ['2027-08-09', 'calendar'], 'the box\'s calendar has dots');
    await box().locator('.fpl-dotday[data-col="2027-08-11"]').tap();
    await settle(page);
    same((await small(page, '.fdw')).listed, ['Interviews'], 'a tap lists that day');
    await page.screenshot({ path: '/tmp/calendar-phone-box.png' });
  }, true);

  await scenario('levels: the calendar of a narrow box', async ({ page, m, box }) => {
    await plan(page, m);
    const id = await m(() => { const i = map.addDaywheel(0, 200); map.resizeDaywheel(i, 440, 640); map.setDaywheelLook(i, 'calendar'); map.look(-60, 140, 1); return i; });
    await settle(page);
    await page.locator('.fpl-step', { hasText: 'August' }).click();
    await settle(page);
    same([await page.locator('.fpl-dots').count(), await page.locator('.fpl-cal').count()], [1, 0], 'too narrow for names: dots');
    // Days that go on, taken from the list of one of them: they move by as far as they are carried, not to start there.
    await box().locator('.fpl-dotday[data-col="2027-08-11"]').click();
    await settle(page);
    const held = async () => middle(box().locator('.fpl-daylist .ft-card[data-tcard=talk]'));
    await mouseDrag(page, await held(), await middle(box().locator('.fpl-dotday[data-col="2027-08-11"]')));
    same(await times(m, ['talk']), { talk: '2027-08-09/2027-08-20' }, 'let go on the day listed: nothing changes');
    await mouseDrag(page, await held(), await middle(box().locator('.fpl-dotday[data-col="2027-08-12"]')));
    same(await times(m, ['talk']), { talk: '2027-08-10/2027-08-21' }, 'a day further, as long as before');
    await page.keyboard.press('Control+z');
    await settle(page);
    // The month itself is a place to let a task go, also while it has none.
    await m(() => map.graft('a', { id: 'solo', title: 'Solo', formaDate: { start: '2027-08-11' } }));
    await settle(page);
    await mouseDrag(page, await middle(box().locator('.fpl-daylist .ft-card[data-tcard=lit]').or(box().locator('.fpl-daygroup .ft-card[data-tcard=lit]')).first()), await middle(box().locator('.fpl-dotday[data-col="2027-08-13"]')));
    same([await times(m, ['lit']), await box().locator('.fpl-daygroup[data-col="2027-08"]').count()], [{ lit: '2027-08-13' }, 1], 'the last task of the month goes to a day: the month stays as a place');
    await box().locator('.fpl-dotday[data-col="2027-08-11"]').click();
    await settle(page);
    await mouseDrag(page, await middle(box().locator('.fpl-daylist .ft-card[data-tcard=solo]')), await middle(box().locator('.fpl-daygroup[data-col="2027-08"]')));
    same(await times(m, ['solo']), { solo: '2027-08' }, 'let go there: some time in August');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await settle(page);
    // A task of the list carried to another day.
    await box().locator('.fpl-dotday[data-col="2027-08-09"]').click();
    await settle(page);
    const from = await middle(box().locator('.fpl-daylist .ft-card[data-tcard=ethics]'));
    await mouseDrag(page, from, await middle(box().locator('.fpl-dotday[data-col="2027-08-05"]')));
    same([await times(m, ['ethics']), (await small(page, '.fdw')).dots], [{ ethics: '2027-08-05' }, { '08-05': 1 }], 'and gets that day');
    await m((i) => map.resizeDaywheel(i, 900, 560), id);
    await settle(page);
    same([await page.locator('.fpl-dots').count(), await page.locator('.fpl-cal').count()], [0, 1], 'made wider: names again');
  });

  await scenario('beside a branch on a phone: a list', async ({ page, m, box, at }) => {
    await plan(page, m);
    if (isWebkit) return; // (no box there)
    await m(() => { map.look(0, 0, 1); });
    await settle(page);
    await m(() => { map.selectIds(['thesis']); map.clickButton('⋮'); });
    await m(() => map.pick(['Add view', 'Daywheel']));
    await settle(page);
    const view = () => m(() => JSON.parse(map.current())[0].rootTopic.children.detached?.find((t) => t.formaView) ?? null);
    same((await view()).formaView, { of: 'thesis', as: 'daywheel' }, 'a phone puts one too');
    same([await box().locator('.fdw-name').textContent(), await box().locator('.fdw-dots').count()], ['Thesis· Daywheel view', 0], 'named after the branch; no ⋯ (the box has ⋮)');
    await page.screenshot({ path: '/tmp/view-phone-added.png' });
    await m(() => map.look(-15, 130, 1));
    await settle(page);
    await big(box().locator('.fdw-home'), 'the branch\'s name');
    same(await listed(page, '.fdw'), ['Any time in August: Literature review', 'W12 – 8: ', 'W29 – 15: Interviews, Ethics form', 'W316 – 22: - 1', 'W423 – 29: '], 'the month of the branch as one list');
    const id = (await view()).id;
    await m(([i]) => { map.selectIds([i]); map.clickButton('⋮'); }, [id]);
    same((await m(() => map.menu())).map((i) => i.title ?? i), ['Pitch', '---', 'Open in map', '---', 'Remove view', '---', 'Connect to…', 'Boundary'], '⋮ on the box');
    await m(() => map.pick(['Remove view']));
    await settle(page);
    same([await box().count(), await view(), (await m(() => map.tree())).includes('Interviews')], [0, null, true], 'Remove view takes the box only');
  }, true);

  await scenario('pan, tap, scroll and type', async ({ page, m, box, row, days, hour, file }) => {
    // Obsidian's keyboard events, as on a real phone (Capacitor), fired by hand.
    await m(() => {
      const heard = {};
      window.Capacitor = { Plugins: { Keyboard: { addListener: (e, f) => { (heard[e] ??= []).push(f); return { remove() {} }; } } } };
      window.keyboard = (e) => (heard[e] ?? []).forEach((f) => f());
    });
    await m(() => { const id = map.addDaywheel(0, 200); map.resizeDaywheel(id, 360, 640); map.look(-15, 130, 1); });
    await settle(page);
    if (isWebkit) { // an iPhone: WebKit would draw the inside of the box in the wrong place, so there is no box (view.ts)
      same([await box().count(), await m(() => map.rect('Daywheel').right > map.rect('Daywheel').left)], [0, true], 'on an iPhone the box is a plain Node');
      same((await file()).formaDaywheel, { width: 360, height: 640 }, 'and keeps what the file says of it');
      return;
    }
    const view = () => m(() => map.viewport());
    // A tap on the wheel picks the hour in the list; no tool, no text box.
    const five = await hour(5);
    await page.touchscreen.tap(five.x, five.y);
    await settle(page);
    same(await box().locator('.pl-list .is-sel').evaluateAll((r) => r.map((x) => x.dataset.slot)), ['5'], 'a tap on an hour of the wheel shows it in the list');
    // Typing in the list.
    await row('h5').scrollIntoViewIfNeeded();
    await row('h5').tap();
    await page.keyboard.type('Walk');
    await page.keyboard.press('Enter');
    await settle(page);
    ok((await days()).includes('Walk'), 'typed on the phone, saved');
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (from, dy) => {
      const send = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === null ? [] : [{ x: from.x, y, id: 1 }] });
      await send('touchStart', from.y);
      for (let i = 1; i <= 8; i++) await send('touchMove', from.y + (dy * i) / 8);
      await send('touchEnd', null);
      await settle(page);
    };
    // A finger on the wheel moves the map; on the list it scrolls the list.
    const v0 = await view();
    await swipe(five, -60);
    const v1 = await view();
    ok(near(v1.ty, v0.ty - 60, 12) && near(v1.scale, v0.scale, 0.001), `a finger on the wheel moves the map (${v0.ty} to ${v1.ty})`);
    const l = await box().locator('.pl-list').boundingBox();
    const top = () => box().locator('.pl-list').evaluate((x) => x.scrollTop);
    const s0 = await top();
    await swipe({ x: l.x + 30, y: l.y + l.height - 30 }, -120);
    ok(await top() > s0 + 40, `a finger on the list scrolls it (${s0} to ${await top()})`);
    same(await view(), v1, 'and leaves the map where it is');
    // The keyboard comes up over the lower half: the row being typed in is brought above it.
    const low = await box().locator('.pl-list .pl-list-text').evaluateAll((all) => { const l = all[0].closest('.pl-list').getBoundingClientRect(); return all.filter((i) => i.getBoundingClientRect().bottom < l.bottom - 4 && i.getBoundingClientRect().top > l.top).pop().dataset.key; });
    await row(low).tap();
    const listAt = await top();
    await page.setViewportSize({ width: 411, height: 520 });
    await m(() => { keyboard('keyboardWillShow'); keyboard('keyboardDidShow'); });
    await settle(page);
    const typed = await row(low).boundingBox();
    ok(typed.y > 0 && typed.y + typed.height < 520, `the row typed in stays above the keyboard (${typed.y})`);
    same(await row(low).evaluate((i) => i === document.activeElement), true, 'and keeps the caret');
    same([await box().locator('.is-kb').count(), await top()], [0, listAt], 'the map moves for it, not the list as well');
    await page.keyboard.type('Late');
    await m(() => keyboard('keyboardWillHide'));
    await settle(page);
    ok((await days()).includes('Late'), 'the keyboard closed (Back): what was typed is saved');
    await page.setViewportSize({ width: 411, height: 917 });
    await settle(page);
    for (const [name, sel] of [['a tool', '.pl-tool-colour'], ['the next day', '.fpl-arrow >> nth=-1'], ['a step of the path', '.fpl-step >> nth=-1'], ['⋯', '.pl-view-btn']]) {
      await big(box().locator(sel), name);
    }
  }, true);

  await scenario('levels: a phone\'s list in the box', async ({ page, m, box }) => {
    const RA = 'Areas/RA.forma';
    await plan(page, m);
    await m(([p]) => {
      map.putForma(p, [{ id: 'drj', title: 'Dr J' }]);
      map.editFile(p, 'drj', { formaDate: { start: '2027-08-09' } });
      map.makeDoor('b', p, `root-${p}`);
    }, [RA]);
    await m(() => { const id = map.addDaywheel(0, 200); map.resizeDaywheel(id, 380, 640); map.look(-15, 130, 1); });
    await settle(page);
    if (isWebkit) return; // (no box there)
    await page.locator('.fpl-step', { hasText: 'W2' }).tap();
    await settle(page);
    same((await listed(page, '.fdw')).slice(0, 3), ['Any day in W2: Renew passport', 'Mon9: Interviews, Ethics form, Dr J', 'Tue10: - 1'], 'a week is one list, today open');
    const card = box().locator('.ft-card[data-tcard=ethics]');
    await card.locator('.fs-subtick').tap();
    await settle(page);
    same(await card.getAttribute('data-status'), 'done', 'its tick');
    const view = await m(() => map.viewport()), file = await m(() => map.mapText());
    await holdOn(page, await card.locator('.fs-title').boundingBox());
    same(await page.locator('.fn-whensheet .fn-pshead').textContent(), 'When · Ethics form', 'a finger held on a card opens its time, and carries nothing');
    same([await m(() => map.viewport()), await m(() => map.mapText())], [view, file], 'the map and the file as before');
    // A card of a file behind a door opens its time too, and it is written there.
    await page.keyboard.press('Escape');
    await holdOn(page, await box().locator('.ft-card[data-tcard=drj] .fs-title').boundingBox());
    same(await page.locator('.fn-whensheet .fn-pshead').textContent(), 'When · Dr J', 'also for a card behind a door');
    await page.locator('.fn-whensheet [data-when=tomorrow]').tap();
    await m(() => map.doorWritesIdle());
    await settle(page);
    same([(await m(() => map.taskInFile('Areas/RA.forma', 'drj'))) !== null, (await listed(page, '.fdw'))[2], await m(() => map.mapText()) === file], [true, 'Tue10: - 2', true], 'its time is written in that file, not in the Master map');
  }, true);

  // A task in an hour (B5).
  /** The task [id] as the day files have it: the hours it was given. */
  const hoursOf = (m, id) => m((task) => Object.values(map.dayFiles()).flatMap((text) => JSON.parse(text).hours ?? []).filter((h) => h.node?.id === task).map((h) => `${h.hour} ${h.label}`), id);
  const slot = async (page, where, hour) => {
    const row = page.locator(`${where} .pl-list-row[data-slot="${hour}"]:not(.pl-list-qrow)`);
    await row.evaluate((r) => r.scrollIntoView({ block: 'center' }));
    const r = await row.boundingBox();
    return { x: r.x + 14, y: r.y + r.height / 2 };
  };

  await scenario('hours: a task goes in, is ticked, is gone to', async ({ page, m, box, hour, at }) => {
    await plan(page, m);
    await m(() => { map.addDaywheel(0, 260); map.look(-160, -90, 1); });
    await settle(page);
    const card = (id) => box().locator(`.fpl-tasks .ft-card[data-tcard=${id}]`), over = () => box().locator('.pl-list-row.is-over').evaluateAll((l) => l.map((x) => x.dataset.slot));
    // A card of the day's list, let go on an hour of the list.
    await card('pass').scrollIntoViewIfNeeded();
    const nine = await slot(page, '.fdw', 9), from = await middle(card('pass'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // The way in from the cards above crosses the list's top edge: a moment there scrolls nothing.
    const list = box().locator('.pl-list'), scrolled = () => list.evaluate((l) => Math.round(l.scrollTop));
    const edges = await list.boundingBox(), before = await scrolled();
    await page.mouse.move(nine.x, edges.y + 8, { steps: 4 });
    await page.waitForTimeout(100);
    same(await scrolled(), before, 'passing the edge of the hour list does not move it');
    await page.mouse.move(nine.x, nine.y, { steps: 4 });
    same(await over(), ['9'], 'carried over an hour, its row lights up');
    await page.mouse.up();
    await settle(page);
    same([await hoursOf(m, 'pass'), await times(m, ['pass']), await card('pass').locator('.ft-when').textContent(), await over()], [['9 Renew passport'], { pass: '2027-08-09' }, '09 – 10', []], 'the hour has its name and its place, the card says the hour, and the task is for this day');
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await hoursOf(m, 'pass'), await times(m, ['pass'])], [[], { pass: '2027-W32' }], 'one Ctrl+Z takes both back');
    await page.keyboard.press('Control+y');
    await settle(page);
    same([await hoursOf(m, 'pass'), await times(m, ['pass'])], [['9 Renew passport'], { pass: '2027-08-09' }], 'and Ctrl+Y brings both');
    // Held at the list's bottom edge, the hours go by under the card.
    const low = await middle(card('ethics')), now = await scrolled();
    await page.mouse.move(low.x, low.y);
    await page.mouse.down();
    await page.mouse.move(nine.x, edges.y + edges.height - 8, { steps: 6 });
    await page.waitForTimeout(600);
    ok(await scrolled() > now + 20, 'held at the edge, the hour list scrolls');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await list.locator('.pl-list-row[data-slot="9"]:not(.pl-list-qrow)').evaluate((r) => r.scrollIntoView({ block: 'center' }));
    // A Node of the map, let go on an hour of the wheel.
    await mouseDrag(page, await at('Answer emails'), await hour(10));
    same([await hoursOf(m, 'email'), await times(m, ['email'])], [['10 Answer emails'], { email: '2027-08-09' }], 'a Node let go on a piece of the wheel goes into that hour');
    // Ticked: asked once, and nothing changes by itself.
    const tick = page.locator('.fdw .pl-list-row[data-slot="9"]:not(.pl-list-qrow) input[type=checkbox]');
    await tick.scrollIntoViewIfNeeded();
    await tick.click();
    await settle(page);
    const status = () => m(() => JSON.parse(map.mapText())[0].rootTopic.children.attached.find((t) => t.id === 'a').children.attached.find((t) => t.id === 'pass').formaTask?.status ?? 'backlog');
    same([await box().locator('.pl-ask-words').textContent(), await status()], ['Mark “Renew passport” Done too?', 'backlog'], 'a ticked hour asks about its task');
    await box().locator('.pl-ask-yes').click();
    await settle(page);
    same([await status(), await box().locator('.pl-ask').isVisible()], ['done', false], 'Mark Done writes it on the Node');
    // The arrow of the hour goes to the task.
    await m(() => map.select([]));
    await page.locator('.fdw .pl-list-row[data-slot="9"] .pl-list-go').click();
    await settle(page);
    same(await m(() => map.selected()), ['Renew passport'], '↗ goes to the Node');
  });

  await scenario('hours: carried on the tab', async ({ page, m }) => {
    await plan(page, m);
    await m(() => map.openLevelsTab(false));
    await settle(page);
    const tab = '.smoke-levels-tab';
    await mouseDrag(page, await middle(page.locator(`${tab} .fpl-tasks .ft-card[data-tcard=ethics]`)), await slot(page, tab, 9));
    await m(() => map.levelsTabIdle());
    await settle(page);
    same([await hoursOf(m, 'ethics'), await page.locator(`${tab} .ft-card[data-tcard=ethics] .ft-when`).textContent()], [['9 Ethics form'], '09 – 10'], 'a card let go on an hour of the tab');
    if (isWebkit) return; // (the finger below is sent over CDP)
    // A finger on a computer's touch screen: held, the card is carried, and the list of tasks does not scroll with it.
    const cdp = await page.context().newCDPSession(page);
    const talk = await middle(page.locator(`${tab} .fpl-tasks .ft-card[data-tcard=talk]`)), ten = await slot(page, tab, 10);
    const finger = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    await finger('touchStart', talk);
    await page.waitForTimeout(450);
    for (let i = 1; i <= 8; i++) await finger('touchMove', { x: talk.x + ((ten.x - talk.x) * i) / 8, y: talk.y + ((ten.y - talk.y) * i) / 8 });
    await finger('touchEnd');
    await m(() => map.levelsTabIdle());
    await settle(page);
    same(await hoursOf(m, 'talk'), ['10 Interviews'], 'held and carried by a finger, it goes into the hour');
  });

  await scenario('hours: a phone picks one in the sheet', async ({ page, m }) => {
    await plan(page, m);
    await m(() => map.openLevelsTab(true));
    await settle(page);
    const tab = '.smoke-levels-tab', card = page.locator(`${tab} .fpl-tasks .ft-card[data-tcard=ethics]`);
    await holdOn(page, await card.locator('.fs-title').boundingBox());
    const nine = page.locator('.fn-whensheet .fn-hours-hour[data-hour="9"]');
    await big(nine, 'an hour in the sheet');
    await nine.tap();
    await m(() => map.levelsTabIdle());
    await settle(page);
    same([await hoursOf(m, 'ethics'), await card.locator('.ft-when').textContent(), await page.locator('.fn-whensheet').count()], [['9 Ethics form'], '09 – 10', 0], 'the hour tapped takes the task, and the sheet goes');
    await page.locator(`${tab} .pl-list-row[data-slot="9"]:not(.pl-list-qrow) input[type=checkbox]`).tap();
    await settle(page);
    await big(page.locator(`${tab} .pl-ask-yes`), 'Mark Done');
    await big(page.locator(`${tab} .pl-list-row[data-slot="9"] .pl-list-go`), 'the arrow of the hour');
    await page.locator(`${tab} .pl-ask-no`).tap();
    same([await page.locator(`${tab} .pl-ask`).isVisible(), (await m(() => map.taskInFile('Map.forma', 'ethics'))).status ?? 'backlog'], [false, 'backlog'], 'Not now changes nothing');
  }, true);
}
