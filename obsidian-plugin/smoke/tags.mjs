// Tags on Nodes (design 2026-12-15, docs/design/tags.md, T2): Tags… in the right-click menu and the phone's ⋮ menu opens the
// tag box; a click ticks a tag on the picked Nodes and note boxes; the chips show on the map (the Node grows, the view does
// not move) and on board cards. Real mouse, keyboard and touch in the real view.
export async function tagChecks({ part, open, ok, same }) {
  const titles = (items) => items.filter((i) => i !== '---').map((i) => i.title);
  const boxRows = (m) => m(() => [...document.querySelectorAll('.forma-tagbox .forma-tag-row')].map((r) => ({ tag: r.dataset.tag, have: r.dataset.have, isNew: !!r.querySelector('.forma-tag-new'), h: Math.round(r.getBoundingClientRect().height) })));
  const boxOpen = (m) => m(() => !!document.querySelector('.forma-tagbox'));
  const still = (a, b) => ['tx', 'ty', 'scale'].every((k) => Math.abs(a[k] - b[k]) < 0.01);

  await part('tags (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const rightClick = async (p) => {
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
    };
    const menuOn = async (title) => { await rightClick(await at(title)); return m(() => map.menu()); };
    const size = (title) => m((t) => { const r = map.rect(t); return { w: r.right - r.left, h: r.bottom - r.top, left: r.left, top: r.top }; }, title);

    // The menu offers Tags… on a Node, the central Node and a note box.
    ok(titles(await menuOn('A1')).includes('Tags…'), 'right-click a Node: Tags…');
    const icons = (await m(() => map.menu())).filter((i) => i !== '---' && i.title === 'Tags…').map((i) => i.icon);
    same(icons, ['tag'], 'Tags… has the tag icon');
    await m(() => map.closeMenu()); await settle();
    ok(titles(await menuOn('Central')).includes('Tags…'), 'right-click the central Node: Tags…');
    await m(() => map.closeMenu()); await settle();

    // A tag typed in the box goes on the Node; the box stays open; the Node grows by the chip row and the view stays.
    const view0 = await m(() => map.viewport());
    const before = await size('A1');
    await menuOn('A1');
    await m(() => map.pick(['Tags…'])); await settle();
    ok(await boxOpen(m), 'Tags… opens the tag box');
    ok(await m(() => document.activeElement?.classList.contains('forma-picker-input')), 'the cursor is in the box');
    await page.keyboard.type('Waiting'); await settle();
    same((await boxRows(m)).map((r) => [r.tag, r.have, r.isNew]), [['Waiting', 'none', true]], 'a word that is no tag yet is offered as a new tag');
    await page.keyboard.press('Enter'); await settle();
    ok(await boxOpen(m), 'the box stays open after a pick');
    same(await m(() => map.labels('A1')), ['Waiting'], 'the Node has the tag (XMind labels)');
    same((await boxRows(m)).map((r) => [r.tag, r.have]), [['Waiting', 'all']], 'and the box ticks it');
    await page.keyboard.type('urgent'); await settle();
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.labels('A1')), ['Waiting', 'urgent'], 'a second tag is added after the first');
    await page.keyboard.press('Escape'); await settle();
    ok(!(await boxOpen(m)), 'Escape closes the box');
    const chips = await m(() => map.tagChips('A1'));
    same(chips.map((c) => [c.name, c.text, c.inside]), [['Waiting', 'Waiting', true], ['urgent', 'urgent', true]], 'the chips are drawn on the Node, inside its outline');
    ok(chips.every((c) => c.fill.startsWith('rgba(')), 'each chip is tinted by its name');
    const after = await size('A1');
    ok(after.h > before.h, `the Node is taller by the chip row (${before.h} → ${after.h})`);
    same(await m(() => map.overlaps()), [], 'nothing overlaps after the Node grew');
    ok(still(view0, await m(() => map.viewport())), 'the view did not move');

    // One undo takes a tag away (one step per tick); the chips follow.
    await m(() => map.undo()); await settle();
    same(await m(() => map.labels('A1')), ['Waiting'], 'one undo takes the last tag back');
    same((await m(() => map.tagChips('A1'))).map((c) => c.name), ['Waiting'], '…and its chip');
    await m(() => map.redo()); await settle();

    // Several Nodes: a tag they all have is ticked, one only some have is half ticked; a click gives it to all.
    await m(() => map.select(['A1', 'A2']));
    await menuOn('A1');
    await m(() => map.pick(['Tags…'])); await settle();
    same((await boxRows(m)).map((r) => [r.tag, r.have]), [['Waiting', 'some'], ['urgent', 'some']], 'a tag only some of the picked Nodes have is half ticked');
    await page.click('.forma-tagbox .forma-tag-row[data-tag="Waiting"]'); await settle();
    same([await m(() => map.labels('A1')), await m(() => map.labels('A2'))], [['Waiting', 'urgent'], ['Waiting']], 'a click gives it to the ones that lack it');
    await page.click('.forma-tagbox .forma-tag-row[data-tag="Waiting"]'); await settle();
    same([await m(() => map.labels('A1')), await m(() => map.labels('A2'))], [['urgent'], []], 'a click on a ticked tag takes it from all of them');
    await page.keyboard.press('Escape'); await settle();
    // (the box lists the other tags too, so a tag can be reused with a click)

    // Typing the title of a tagged Node: the editor stays above the chips and does not cover them.
    await m(() => map.select(['A1'])); await m(() => map.focus());
    await page.keyboard.press('F2'); await settle();
    const covered = await m(() => {
      const ed = document.querySelector('textarea, input.forma-title-input, [data-forma="title-input"]');
      const chip = document.querySelector('g[data-id] rect[data-forma="tag"]');
      if (!ed || !chip) return null;
      return ed.getBoundingClientRect().bottom - chip.getBoundingClientRect().top;
    });
    ok(covered !== null && covered <= 0.5, `the title editor stops above the chips (${covered})`);
    await page.keyboard.press('Escape'); await settle();

    // A note box: the chips sit at its foot; its top-left corner stays where it was.
    const noteBefore = await size('note:Shopping');
    const grip = await at('note:Shopping', 'grip');
    await page.mouse.move(grip.x, grip.y + 20, { steps: 2 });
    await rightClick(await at('note:Shopping', 'grip'));
    ok(titles(await m(() => map.menu())).includes('Tags…'), 'right-click a note box: Tags…');
    await m(() => map.pick(['Tags…'])); await settle();
    await page.keyboard.type('later'); await page.keyboard.press('Enter'); await settle();
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.labels('note:Shopping')), ['later'], 'the note box has the tag');
    const noteAfter = await size('note:Shopping');
    same([noteAfter.left, noteAfter.top], [noteBefore.left, noteBefore.top], 'the note box keeps its top-left corner');
    ok(noteAfter.h > noteBefore.h, `the note box is taller by the chip row (${noteBefore.h} → ${noteAfter.h})`);
    same((await m(() => map.tagChips('note:Shopping'))).map((c) => [c.name, c.inside]), [['later', true]], 'its chip is inside the box');
    ok(still(view0, await m(() => map.viewport())), 'the view still did not move');
    await page.close();
  });

  await part('tags on cards', async () => {
    const { page, m, at } = await open(false);
    await m(() => map.addFloating([{
      id: 'project', title: 'Research Project', position: { x: 1800, y: 1000 },
      children: { attached: [
        { id: 'review', title: 'Literature Review', children: { attached: [
          { id: 'read', title: 'Read papers', labels: ['Waiting', 'urgent', 'later', 'extra'] },
          { id: 'plain', title: 'Plain card' },
        ] } },
      ] },
    }]));
    await m(() => map.look(1500, 800, 0.7));
    await page.waitForTimeout(450);
    const p = await at('Research Project');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(() => map.pick(['Turn into Kanban']));
    await page.waitForTimeout(450);
    const chips = (id) => page.locator(`[data-task="${id}"] .fm-tag`).evaluateAll((els) => els.map((e) => e.textContent));
    same(await chips('read'), ['Waiting', 'urgent', 'later', '+1'], 'a card shows its first three tags, then +N');
    same(await chips('plain'), [], 'a card with no tag shows no chips');
    same(await page.locator('[data-task="read"] .fm-tag[data-fill]').count(), 3, 'each tag chip has its colour');
    same(await page.locator('[data-task="read"] .fm-tags').getAttribute('title'), 'Waiting, urgent, later, extra', 'the hover has them all');
    // Display ▸ On cards ▸ Tags (on by default): off hides the chips and is the only thing saved; compact cards keep them.
    const board = page.locator('[data-local-board="project"]');
    await board.getByRole('button', { name: 'Display', exact: true }).click();
    const tagsButton = board.locator('.fk-display').getByRole('button', { name: 'Tags', exact: true });
    same(await tagsButton.getAttribute('aria-pressed'), 'true', 'the Tags choice is on');
    await board.locator('.fk-display').getByRole('button', { name: 'Compact', exact: true }).click();
    same(await chips('read'), ['Waiting', 'urgent', 'later', '+1'], 'compact cards keep the tags');
    await board.locator('.fk-display').getByRole('button', { name: 'Normal', exact: true }).click();
    await tagsButton.click();
    same(await chips('read'), [], 'Tags off hides the chips');
    same(JSON.parse(await m(() => map.current()))[0].rootTopic.children.detached.find((t) => t.id === 'project').formaKanban.hidden, ['tags'], 'only what is off is saved');
    await tagsButton.click();
    same(await chips('read'), ['Waiting', 'urgent', 'later', '+1'], 'Tags on again shows them');
    await page.close();
  });

  await part('tags (phone)', async () => {
    const { page, m, at } = await open(true);
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const tapPill = async (label) => { await m((l) => map.clickButton(l), label); await page.waitForTimeout(50); await settle(); };
    await tap(await at('A1'));
    await tapPill('⋮');
    ok(titles(await m(() => map.menu())).includes('Tags…'), 'phone: ⋮ offers Tags…');
    const view0 = await m(() => map.viewport());
    await m(() => map.pick(['Tags…'])); await settle();
    ok(await boxOpen(m), 'phone: Tags… opens the tag box');
    await page.keyboard.type('Waiting'); await page.keyboard.press('Enter'); await settle();
    await page.keyboard.type('urgent'); await page.keyboard.press('Enter'); await settle();
    const rows = await boxRows(m);
    ok(rows.length === 2 && rows.every((r) => r.h >= 44), `phone: rows are at least 44 px tall (${rows.map((r) => r.h)})`);
    // A tap on a row ticks it: take Waiting off again.
    await tap(await m(() => { const r = document.querySelector('.forma-tagbox .forma-tag-row[data-tag="Waiting"]').getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; }));
    same(await m(() => map.labels('A1')), ['urgent'], 'phone: a tap on a ticked row takes the tag off');
    await page.keyboard.press('Escape'); await settle();
    ok(!(await boxOpen(m)), 'phone: Escape closes the box');
    same((await m(() => map.tagChips('A1'))).map((c) => [c.name, c.inside]), [['urgent', true]], 'phone: the chip is drawn on the Node');
    ok(still(view0, await m(() => map.viewport())), 'phone: the map did not jump');
    await page.close();
  });
  // "@word" and "!1" typed in a Node's title (docs/design/typing-tags-priority.md, I2), with the real keyboard in the real view.
  const listRows = (m) => m(() => [...document.querySelectorAll('.forma-inline-list .forma-inline-row')].map((r) => ({ row: r.dataset.row, h: Math.round(r.getBoundingClientRect().height) })));
  const box = (m) => m(() => { const t = document.querySelector('textarea').getBoundingClientRect(), l = document.querySelector('.forma-inline-list')?.getBoundingClientRect(); return { t: { top: t.top, bottom: t.bottom, left: t.left }, l: l ? { top: l.top, bottom: l.bottom, left: l.left, right: l.right } : null, vw: innerWidth, vh: innerHeight }; });

  await part('typed tags and priority (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const a = await at('A1');
    const view0 = await m(() => map.viewport());
    await page.mouse.dblclick(a.x, a.y); await settle();
    await page.keyboard.type('Plan trip @Wait');
    same((await listRows(m)).map((r) => r.row), ['new:Wait'], 'typing @Wait lists the new tag');
    const b = await box(m);
    ok(b.l && b.l.top >= b.t.bottom - 2 && b.l.right <= b.vw && b.l.bottom <= b.vh, `the list hangs under the text box, on screen (${JSON.stringify(b)})`);
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => document.querySelector('textarea').value), 'Plan trip', 'Enter picks: the word leaves the title');
    ok((await m(() => map.editing())) !== null, 'the title is still open');
    same((await m(() => map.tagChips('A1'))).map((c) => c.name), ['Wait'], 'the chip shows at once, before the title closes');
    await page.keyboard.type(' !2');
    same((await listRows(m)).map((r) => r.row), ['p2'], 'typing !2 offers Priority 2');
    await page.keyboard.press('Tab'); await settle();
    same(await m(() => document.querySelector('textarea').value), 'Plan trip', 'Tab picks it');
    same(await m(() => map.priorities()), { A1: '2' }, 'its mark shows at once');
    await page.keyboard.press('Enter'); await settle();
    ok(!(await m(() => map.editing())), 'Enter with no list closes the title');
    same(await m(() => map.labels('Plan trip')), ['Wait'], 'the tag is on the Node');
    same(await m(() => map.priorities()), { 'Plan trip': '2' }, 'and the priority');
    await m(() => map.undo()); await settle();
    same(await m(() => [map.labels('A1'), map.priorities()]), [[], {}], 'one undo takes the words, tag and priority back');
    ok(Math.abs(view0.tx - (await m(() => map.viewport())).tx) < 0.01, 'the view did not move');

    // A space keeps the word as text; Esc closes the list first, then drops the edit.
    const a1 = await at('A1');
    await page.mouse.dblclick(a1.x, a1.y); await settle();
    await page.keyboard.type('me@mail.com @x ');
    same(await listRows(m), [], 'an address and a word ended by a space open no list');
    await page.keyboard.type('@y'); await page.keyboard.press('Escape');
    same(await listRows(m), [], 'Esc closes the list');
    ok((await m(() => map.editing())) !== null, '…and keeps the title open');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.labels('A1')), [], 'the second Esc drops everything');

    // Backspace right after a pick brings the word back.
    await page.mouse.dblclick(a1.x, a1.y); await settle();
    await page.keyboard.type('Buy @Milk'); await page.keyboard.press('Enter');
    await page.keyboard.press('Backspace'); await settle();
    same(await m(() => document.querySelector('textarea').value), 'Buy @Milk', 'Backspace right after a pick restores the typed word');
    same(await m(() => map.tagChips('A1')), [], '…and the chip is gone');
    await page.keyboard.press('Escape'); await settle();
    await page.close();
  });

  await part('typed tags and priority (phone)', async () => {
    const { page, m, at } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await page.touchscreen.tap((await at('A1')).x, (await at('A1')).y); await settle();
    await m((l) => map.clickButton(l), 'Edit'); await page.waitForTimeout(50); await settle();
    ok((await m(() => map.editing())) !== null, 'phone: Edit opens the title');
    await page.keyboard.type('Call mum @Fam'); await settle();
    const rows = await listRows(m);
    same(rows.map((r) => r.row), ['new:Fam'], 'phone: @Fam lists the new tag');
    ok(rows.every((r) => r.h >= 44), `phone: rows are at least 44 px tall (${rows.map((r) => r.h)})`);
    const b = await box(m);
    ok(b.l && b.l.bottom <= b.t.top + 4 && b.l.top >= 0 && b.l.left >= 0 && b.l.right <= b.vw, `phone: the list hangs above the text, on screen (${JSON.stringify(b)})`);
    const r = await m(() => { const x = document.querySelector('.forma-inline-row').getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
    await page.touchscreen.tap(r.x, r.y); await settle();
    same(await m(() => document.querySelector('textarea').value), 'Call mum', 'phone: a tap picks and the word leaves the title');
    ok((await m(() => map.editing())) !== null, 'phone: the title stays open (a tap on the list is no blur)');
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.labels('Call mum')), ['Fam'], 'phone: the tag is on the Node');
    await page.close();
  });
}
