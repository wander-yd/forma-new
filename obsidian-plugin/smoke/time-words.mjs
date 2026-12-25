// A time typed in a Node's title or a card (todoist-style.md TD3): a row under the caret says it, Tab or a tap takes it,
// Enter leaves it as words. A typed hour goes into the Daywheel.
export async function timeWordChecks({ part, open, ok, same }) {
  const rows = (page) => page.locator('.forma-inline-list .forma-inline-row').evaluateAll((r) => r.map((x) => x.textContent));
  const hours = (m, day) => m((d) => (map.dayFile(d)?.hours ?? []).map((h) => [h.hour, h.label]), day);

  await part('time words in a Node title (desktop)', async () => {
    const { page, m, at } = await open(false);
    await page.clock.setSystemTime(new Date(2026, 11, 24, 10, 0)); // a Thursday
    const settle = () => page.waitForTimeout(150);
    const edit = async (title) => { await m((t) => { map.select([t]); map.focus(); }, title); await page.keyboard.press('F2'); await settle(); };

    // Enter does not take it.
    await edit('A1');
    await page.keyboard.type('Renew passport fri');
    await settle();
    same(await rows(page), ['Fri 25 DecTab'], 'a day just typed is offered');
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => [map.tree().includes('Renew passport fri'), map.dated('Renew passport fri')]), [true, null], 'Enter leaves it as words');

    // Tab takes it: the word goes, the label shows, one undo step.
    await edit('A2');
    await page.keyboard.type('Call Ann fri');
    await settle();
    await page.keyboard.press('Tab'); await settle();
    same(await rows(page), [], 'the list goes once taken');
    same(await m(() => document.querySelector('svg').textContent.includes('Fri 25 Dec')), true, 'the label shows while the title is open');
    // Backspace right after brings the word back.
    await page.keyboard.press('Backspace'); await settle();
    same(await m(() => document.querySelector('.fn-editor').textContent), 'Call Ann fri', 'Backspace brings the word back');
    await page.keyboard.type('d'); await page.keyboard.press('Backspace'); await settle();
    await page.keyboard.type('day'); await settle();
    await page.keyboard.press('Tab'); await settle();
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.dated('Call Ann')), { start: '2026-12-25' }, 'the Node has the day, the words left the title');
    await page.keyboard.press('Control+z'); await settle();
    same(await m(() => map.tree().includes('A2')), true, 'one undo step takes the title and the day back');

    // A note box has no time.
    const note = await at('note:Shopping');
    await page.mouse.dblclick(note.x, note.y); await settle();
    ok(await m(() => map.noteEditorOpen()), 'the note opens');
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' tomorrow'); await settle();
    same(await rows(page), [], 'nothing is offered in a note box');
    await page.keyboard.press('Escape'); await settle();

    // With an hour: into the Daywheel, and the notice's Undo takes both back.
    await edit('A2');
    await page.keyboard.type('开会明天下午3点');
    await settle();
    same(await rows(page), ['Fri 25 Dec, 15:00Tab'], 'day and hour offered in one');
    await page.keyboard.press('Tab'); await settle();
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    same([await m(() => map.dated('开会')), await hours(m, '2026-12-25')], [{ start: '2026-12-25' }, [[15, '开会']]], 'the hour is in the Daywheel');
    ok((await m(() => map.notices())).some((n) => n.includes('“开会”, Fri 25 Dec, 15:00 – 16:00')), `the notice says the hour (${await m(() => map.notices())})`);
    await m(() => map.noticeButton('Undo')); await page.waitForTimeout(400);
    same([await m(() => map.tree().includes('开会 明天下午3点')), await m(() => map.dated('开会 明天下午3点')), await hours(m, '2026-12-25')], [true, null, []], 'Undo takes the time and the hour back');

    // A board card: a new one takes a day too, shown as a chip while it is typed.
    const a = await at('A');
    await page.mouse.click(a.x, a.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Kanban']));
    await settle();
    await page.locator('[data-local-board] .fk-add').first().click(); await settle();
    await page.keyboard.type('Buy stamps tomorrow');
    await settle();
    same(await rows(page), ['Fri 25 DecTab'], 'offered in a new card');
    await page.keyboard.press('Tab'); await settle();
    same(await m(() => document.querySelector('.forma-picks [data-time]')?.textContent), 'Fri 25 Dec', 'a chip says the day');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.dated('Buy stamps')), { start: '2026-12-25' }, 'the new card has the day');
    await page.close();
  });

  await part('time words: a second one, and the caret moved (desktop)', async () => {
    const { page, m } = await open(false);
    await page.clock.setSystemTime(new Date(2026, 11, 24, 10, 0));
    const settle = () => page.waitForTimeout(120);
    const edit = async (title) => { await m((t) => { map.select([t]); map.focus(); }, title); await page.keyboard.press('F2'); await settle(); };
    const typed = () => m(() => document.querySelector('.fn-editor').textContent);

    // A second time adds to the first: its day stays, and no word typed is lost.
    await edit('A1');
    await page.keyboard.type('Submit fri'); await settle();
    await page.keyboard.press('Tab'); await settle();
    await page.keyboard.type(' 3pm'); await settle();
    same(await rows(page), ['Fri 25 Dec, 15:00Tab'], 'an hour after a day is on that day');
    await page.keyboard.press('Tab'); await settle();
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    same([await m(() => map.dated('Submit')), await hours(m, '2026-12-25')], [{ start: '2026-12-25' }, [[15, 'Submit']]], 'Friday, with the hour');
    await m(() => map.noticeButton('Undo')); await page.waitForTimeout(300);
    same(await m(() => map.tree().includes('Submit fri 3pm')), true, 'Undo gives both words back');

    // Words that stay (a deadline): once the caret has moved, Backspace deletes a letter as ever.
    await edit('A2');
    await page.keyboard.type('Report by Friday'); await settle();
    await page.keyboard.press('Tab'); await settle();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Backspace'); await settle();
    same(await typed(), 'Report by Frday', 'the letter is deleted');
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.dated('Report by Frday')), { start: '2026-12-25' }, 'and the day stays');

    // The row goes when the caret leaves the words.
    await edit('Report by Frday');
    await page.keyboard.type('Call Ann fri'); await settle();
    await page.keyboard.press('Home'); await settle();
    same(await rows(page), [], 'no row once the caret is elsewhere');
    await page.close();
  });

  await part('time words in a Node title (phone)', async () => {
    const { page, m, at } = await open(true);
    await page.clock.setSystemTime(new Date(2026, 11, 24, 10, 0));
    const settle = () => page.waitForTimeout(450);
    await m(() => map.lookAt('A1', 1)); await settle();
    const p = await at('A1');
    await page.touchscreen.tap(p.x, p.y); await settle();
    await m((l) => map.clickButton(l), 'Edit'); await settle();
    same(await m(() => map.editing()), 'A1', 'the title is open');
    await page.keyboard.type('Pay rent tomorrow');
    await settle();
    same(await rows(page), ['Fri 25 Dec'], 'offered on a phone, with no Tab hint');
    const box = await page.locator('.forma-inline-list .forma-inline-row').boundingBox();
    ok(box.height >= 44, `the row is a full touch area (${box.height})`);
    await page.locator('.forma-inline-list .forma-inline-row').tap(); await settle();
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.dated('Pay rent')), { start: '2026-12-25' }, 'a tap takes it');
    await m(() => { map.select(['Pay rent']); }); await settle();
    await m((l) => map.clickButton(l), 'Edit'); await settle();
    await page.keyboard.press('End');
    await page.keyboard.type(' by fri'); await settle();
    same((await rows(page)).length, 1, 'offered again');
    await page.keyboard.press('Home'); await settle();
    same(await rows(page), [], 'the row goes when the caret leaves the words');
    await page.close();
  });
}
