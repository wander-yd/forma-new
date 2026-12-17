// Who links to a note box or Node (design 2026-12-15, docs/design/internal-links.md, "Second step", L3), in the real view
// with a real mouse and touch: the small count 🔗N, the list beside it on a desktop, the right-click item "Linked from…",
// and on a phone the folded "Linked from (N)" at the bottom of the note page and a sheet from the menu.
export async function backlinkChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const close = (a, b, tol = 6) => Math.abs(a - b) <= tol;

  await part('who links here (desktop)', async () => {
    const { page, m } = await open(false);
    const [tid] = await m(() => map.addNotes([{ text: 'Plan\nBook the flight ^k3x9ab\nPack the bag', x: 500, y: 150, width: 260 }]));
    await m(([t]) => map.addNotes([
      { text: `Read [[#^${t}|the plan]] first`, x: 40, y: 60 },
      { text: 'Also see [[#^k3x9ab|the flight]] and more', x: 40, y: 220 },
      { text: 'Nothing here', x: 40, y: 380 },
    ]), [tid]);
    await m(() => map.look(0, 0, 1)); await m(() => map.focus()); await settle(page);
    const badge = await m(([i]) => map.backlinkBadge(i), [tid]);
    ok(badge && badge.text.startsWith('🔗2'), `the note linked from two notes shows a 🔗2 (${JSON.stringify(badge)})`);
    ok(!(await m(() => map.backlinkBadge('nobody'))), 'a box nobody links to has no count');

    // A click on the count opens the list beside it: both notes, the line one says which line.
    await page.mouse.click(badge.x, badge.y); await settle(page);
    const list = await m(() => map.backlinkList());
    ok(list && !list.sheet && list.rows.length === 2, `a click on the count opens a list of two (${JSON.stringify(list)})`);
    ok(list?.rows.some((r) => r.text.includes('Read the plan first') || r.text.includes('Read')), 'the list names the note that links');
    ok(list?.rows.some((r) => r.text.includes('Book the flight')), 'a link to a line names the line');
    same(await m(() => map.selectedIds()).then((s) => s.includes(tid)), false, 'the click on the count did not select the note');
    // A pick goes to that note and closes the list.
    const row = list.rows.find((r) => r.text.includes('Also see'));
    await page.mouse.click(row.x, row.y); await settle(page);
    ok(!(await m(() => map.backlinkList())), 'a pick closes the list');
    same((await m(() => map.selectedIds())).length, 1, 'a pick selects the note that has the link');

    // Right-click on the note: the menu has Linked from…, and it opens the same list.
    const grip = await m(() => map.point('note:Plan', 'grip'));
    await page.mouse.move(grip.x, grip.y + 20, { steps: 2 });
    const g2 = await m(() => map.point('note:Plan', 'grip'));
    await m(([x, y]) => map.contextMenu(x, y), [g2.x, g2.y]); await settle(page);
    ok((await m(() => map.menu())).flatMap((i) => i === '---' ? [] : [i.title, ...(i.sub ?? []).map((s) => s.title)]).includes('Linked from…'), 'the right-click menu has Linked from…');
    await m(() => map.pick(['More', 'Linked from…'])); await settle(page);
    ok((await m(() => map.backlinkList()))?.rows.length === 2, 'Linked from… opens the list');
    await page.keyboard.press('Escape'); await page.mouse.click(5, 5); await settle(page);
    ok(!(await m(() => map.backlinkList())), 'a click elsewhere closes the list');

    // A note that nobody links to has no such menu item.
    const g3 = await m(() => map.point('note:Nothing here', 'grip'));
    await m(([x, y]) => map.contextMenu(x, y), [g3.x, g3.y]); await settle(page);
    ok(!(await m(() => map.menu())).some((i) => i.title === 'Linked from…'), 'a note nobody links to: no Linked from…');
    await m(() => map.closeMenu());
    await page.close();
  });

  await part('who links here (phone)', async () => {
    const { page, m, at } = await open(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const [tid] = await m(() => map.addNotes([{ text: 'Plan\nBook the flight ^k3x9ab', x: 0, y: 1000, width: 300 }]));
    await m(([t]) => map.addNotes([{ text: `Read [[#^${t}|the plan]] first`, x: 0, y: 700, width: 300 }]), [tid]);
    await m(() => map.look(-10, 850, 0.7)); await settle(page);
    const badge = await m(([i]) => map.backlinkBadge(i), [tid]);
    ok(badge && badge.text.startsWith('🔗1'), `phone: the count shows (${JSON.stringify(badge)})`);
    // The note page has the folded list at the bottom.
    await tap(await at('note:Plan'));
    await tap(await at('note:Plan'));
    ok((await m(() => map.notePage()))?.id === tid, 'phone: the note\'s page is open');
    const sum = await m(() => { const s = document.querySelector('[data-note-page] .fn-page-linked summary'); return s ? s.textContent : null; });
    same(sum, 'Linked from (1)', 'phone: the page has "Linked from (1)" at the bottom');
    ok(!(await m(() => document.querySelector('[data-note-page] .fn-page-linked').open)), 'phone: it is folded');
    ok((await m(() => map.notePage())).font > 0 && !(await m(() => document.querySelector('[data-note-page]').classList.contains('fn-typing'))), 'phone: the tap on it does not start typing');
    await m(() => document.querySelector('[data-note-page] .fn-page-linked summary').scrollIntoView());
    const s = await m(() => { const r = document.querySelector('[data-note-page] .fn-page-linked summary').getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; });
    await tap(s);
    ok(await m(() => document.querySelector('[data-note-page] .fn-page-linked').open), 'phone: a tap unfolds it');
    ok(!(await m(() => document.querySelector('[data-note-page]').classList.contains('fn-typing'))), 'phone: still reading');
    const item = await m(() => { const r = document.querySelector('[data-note-page] .fn-page-linked .fn-bl-item').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await tap(item);
    const pg = await m(() => map.notePage());
    ok(pg && pg.id !== tid && pg.text.includes('Read'), `phone: a tap on the entry opens the note that links (${pg?.text})`);
    // The menu has Linked from… and it opens a sheet; a tap on its entry goes to the note.
    await m(() => document.querySelector('[data-note-page] .fn-page-back, [data-note-page] .fn-page-x').click()); await settle(page);
    await m(() => map.look(-10, 850, 0.7)); await settle(page);
    await tap(await at('note:Plan'));
    await m(() => map.clickButton('⋮')); await settle(page);
    ok((await m(() => map.menu()))?.some((i) => i.title === 'Linked from…'), 'phone: the menu has Linked from…');
    await m(() => map.pick(['Linked from…'])); await settle(page);
    const sheet = await m(() => map.backlinkList());
    ok(sheet && sheet.sheet && sheet.rows.length === 1, `phone: Linked from… opens a sheet (${JSON.stringify(sheet)})`);
    await page.close();
  });
}
