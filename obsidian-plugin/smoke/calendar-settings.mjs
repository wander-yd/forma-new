// Settings ▸ Google Calendar (src/calendar/settings.ts, docs/design/google-calendar.md, C4) with a real mouse and a finger:
// an address pasted, read, turned off, taken to another device, removed; read when a Daywheel is opened; and the address is
// nowhere but in Obsidian's store of secrets. The web and that store are faked (smoke/map.ts, fake-obsidian.ts).
export async function calendarSettingChecks({ part, open, same, ok }) {
  const TOKEN = 'private-0123456789abcdef0123456789abcdef';
  const at = (who) => `https://calendar.google.com/calendar/ical/${who}%40example.com/${TOKEN}/basic.ics`;
  const ical = (name, ...titles) => ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`,
    ...titles.flatMap((t) => ['BEGIN:VEVENT', `UID:${t}@example.com`, `SUMMARY:${t}`, 'DTSTART:20270811T060000Z', 'DTEND:20270811T070000Z', 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');

  for (const phone of [false, true]) await part(`calendars in the settings (${phone ? 'phone' : 'desktop'})`, async () => {
    const { page, m } = await open(phone);
    page.setDefaultTimeout(5000);
    const box = page.locator('.calendar-page'), rows = box.locator('.forma-cal-rows .setting-item'), field = box.locator('input[type=text]'), said = box.locator('.forma-cal-said');
    const press = (name, where = box) => { const b = where.getByRole('button', { name, exact: true }).last(); return phone ? b.tap() : b.click(); };
    const answer = (name) => press(name, page.locator('.forma-dialog').last());
    const until = (text, where = said) => where.filter({ hasText: text }).first().waitFor();
    const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/calendar-${name}-${phone ? 'phone' : 'desktop'}.png` }) : null);
    await m(([a, b, x, y]) => { map.webText(a, x); map.webText(b, y); }, [at('work'), at('home'), ical('Work', 'Dr Tan', 'Lunch'), ical('Home', 'Swim')]);

    // Without a calendar: a Daywheel asks nobody.
    const asked = () => m(() => map.webAsked().length);
    await m(() => map.openDaywheelTab()); await page.waitForTimeout(1000);
    same(await asked(), 0, 'no calendar, nothing asked');

    const shutDaywheel = () => m(() => document.querySelector('.smoke-daywheel-tab').remove());
    await shutDaywheel();
    await m(() => map.calendarSettings());
    same([await rows.count(), await box.getByRole('button', { name: 'Read now' }).isVisible()], [0, false], 'nothing to read yet');
    await field.fill('https://example.com/a.ics'); await press('Add');
    await until('not the address of a Google calendar');
    same([await asked(), await field.inputValue()], [0, 'https://example.com/a.ics'], 'nobody is asked, and what was pasted can be put right');
    // (The page is drawn again while it is read, as another part of the settings makes it do.)
    await m(() => map.webHold());
    await field.fill(at('work')); await press('Add'); await until('Reading…');
    await m(() => map.calendarSettings(true, true, true));
    same([await field.inputValue(), await said.textContent(), await box.getByRole('button', { name: 'Add', exact: true }).isDisabled()], [at('work'), 'Reading…', true], 'what was pasted is still there');
    await m(() => map.webRelease()); await until('Added: Work');
    same(await field.inputValue(), '', 'the address is gone from the field');
    await field.fill(at('home')); await field.press('Enter'); await until('Added: Home');
    same(await rows.locator('.setting-item-description').allTextContents(), ['Read just now · 2 events', 'Read just now · 1 event'], 'each says how it is');
    same(await m(() => map.calendarEvents('2027-08-01', '2027-08-31')), ['Dr Tan', 'Lunch', 'Swim'], 'the events are there to be shown');
    same(await m((t) => map.whereIs(t), TOKEN), ['secrets'], 'the address is in the store of secrets only');
    same(await m(() => map.whereIs('Dr Tan')), ['events'], 'an event is on the device, not in the vault');
    await shot('two');
    const wide = await box.evaluate((el) => el.scrollWidth - el.clientWidth);
    same(wide, 0, 'nothing sticks out at the side');

    // Off, a restart, no network.
    const toggle = rows.first().getByRole('checkbox');
    await (phone ? toggle.tap() : toggle.click());
    await until('Off: not shown', rows.first());
    same(await m(() => map.calendarEvents('2027-08-01', '2027-08-31')), ['Swim'], 'off is not shown');
    await m((a) => { map.webText(a, '', 503); map.calendarsAgain(); map.calendarSettings(); }, at('home'));
    await rows.nth(1).waitFor();
    same([await toggle.isChecked(), await m(() => map.calendarEvents('2027-08-01', '2027-08-31'))], [false, ['Swim']], 'as it was left');
    await press('Read now'); await until('Not reached since', rows.nth(1));
    same(await m(() => map.calendarEvents('2027-08-01', '2027-08-31')), ['Swim'], 'what was read stays');
    await shot('offline');

    // To another device: asked first, then on the clipboard.
    await press('Copy for my other device'); await answer('Cancel');
    ok(!(await m(() => map.clipboard())).includes('forma-calendars-'), 'not copied when the question is answered with Cancel');
    await press('Copy for my other device'); await answer('Copy'); await until('Copied');
    const code = await m(() => map.clipboard());
    ok(code.startsWith('forma-calendars-') && !code.includes('private-'), 'one text for both');

    // Removed: nothing is left. Then both come back with the text.
    for (const name of ['Work', 'Home']) {
      const before = await rows.count();
      // (Also while Google does not answer.)
      if (name === 'Home') { await m(() => map.webHold()); await press('Read now'); }
      await press('Remove', rows.first()); await answer('Remove'); await until(`Removed: ${name}`);
      same(await rows.count(), before - 1, `${name} is gone`);
    }
    await m(() => map.webRelease()); await page.waitForTimeout(50);
    same([await m((t) => map.whereIs(t), TOKEN), await m(() => map.whereIs('Swim'))], [[], []], 'neither the address nor an event is left');
    await m(([a, x]) => map.webText(a, x), [at('home'), ical('Home', 'Swim', 'Run')]);
    await field.fill(code); await press('Add'); await until('Added: Work, Home');
    await until('2 events', rows.nth(1));
    same(await toggle.isChecked(), false, 'off goes along');

    // A Daywheel that is opened after 15 minutes reads it again; one that is not in sight does not.
    await m(() => map.calendarSettings(false));
    await m(() => map.calendarsLater(16 * 60_000));
    const before = await asked();
    await m(() => map.openDaywheelTab()); await page.waitForTimeout(1000);
    same(await asked(), before + 1, 'the one that is on is read');
    await shutDaywheel();

    // Drawn once more after the settings were closed (something else was still being saved): it does not go on asking.
    await m(() => { const { setInterval } = window; window.setInterval = (f, ms) => { if (ms === 30_000) window.tick = f; return setInterval(f, ms); }; });
    await m(() => map.calendarSettings());
    await page.waitForTimeout(100);
    await m(() => map.calendarsLater(16 * 60_000));
    const closed = await asked();
    await box.evaluate((el) => el.remove());
    await m(() => window.tick()); await page.waitForTimeout(100);
    same(await asked(), closed, 'closed, nobody is asked');

    // An Obsidian that cannot keep a secret.
    await m(() => map.calendarSettings(true, false));
    same([await box.getByText('Google Calendar needs Obsidian 1.11.4 or newer.').count(), await field.count()], [1, 0], 'one line only');
    await page.close();
  });
}
