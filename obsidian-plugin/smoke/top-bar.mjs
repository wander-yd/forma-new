// The format bar fixed at the top of the space (design top-toolbar.md, T1): real mouse and keys on the desktop map. It
// floats over the top of the space (nothing moves when it shows, folds or narrows), its buttons act on the note being
// typed in without taking the focus from it, and they are grey when no note is typed in.
export async function topBarChecks({ part, open, ok, same }) {
  const bar = (page) => page.locator('.fn-top');
  const btn = (page, id) => page.locator(`.fn-top [data-top="${id}"]`);
  const box = (page, id) => btn(page, id).boundingBox();
  const isOff = async (page, id) => (await btn(page, id).getAttribute('aria-disabled')) === 'true';
  const click = async (page, id) => { const b = await box(page, id); if (!b) throw new Error(`no visible button ${id}`); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
  const lit = (page) => page.evaluate(() => [...document.querySelectorAll('.fn-top .fn-top-btn.fn-on')].map((b) => b.dataset.top));
  const focused = (page) => page.evaluate(() => document.activeElement?.classList.contains('fn-editor') ?? false);
  const selected = (page) => page.evaluate(() => String(getSelection()));
  const word = (page, w) => page.evaluate((w) => {
    const walker = document.createTreeWalker(document.querySelector('.fn-editor'), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent.indexOf(w);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + w.length);
      const b = r.getBoundingClientRect();
      return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
    }
    return null;
  }, w);

  await part('format bar at the top of the space (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const typed = async () => (await m(() => map.editing())) ?? '(no editor)';
    const [id] = await m(() => map.addNotes([{ text: 'alpha beta gamma\n\nsecond line here', x: 600, y: -200 }]));
    await m(() => map.look(400, -300, 1.5));
    await settle();

    // Always there, over the top of the space, full width; the round undo and search buttons step aside for its own.
    const b = await bar(page).boundingBox();
    ok(b && b.y === 0 && b.height >= 40 && b.width >= 1000, `the bar is at the top, full width (${JSON.stringify(b)})`);
    same(await page.evaluate(() => [...document.querySelectorAll('button')].filter((x) => x.getAttribute('aria-label') === 'Search' && x.offsetParent !== null).length), 1, 'one search button on screen, in the bar');
    same(await page.evaluate(() => !!document.querySelector('.fn-top [data-fn-search]')), true, 'and it is the bar\'s');
    // Grey while nothing is typed in.
    same(await isOff(page, 'bold'), true, 'bold is grey when no note is typed in');
    same(await isOff(page, 'style'), true, 'so is the Style box');
    same(await isOff(page, 'fold'), false, 'the fold is not');
    const before = await m(() => map.viewport());

    // Click into the note: the buttons wake up, nothing moves.
    const at = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: g.left + 3, y: g.top + g.height / 2 }; }, [id]);
    await page.mouse.click(at.x, at.y); await settle();
    same(await isOff(page, 'bold'), false, 'bold works while a note is typed in');
    const typing = await m(() => map.viewport());

    // B on selected words: the words are bold, the caret and the selection stay, the note keeps the focus.
    let w = await word(page, 'beta');
    if (!w) throw new Error('no word beta');
    await page.mouse.dblclick(w.x, w.y); await settle();
    same(await selected(page), 'beta', 'a double-click selects the word');
    await click(page, 'bold'); await settle();
    ok((await typed()).includes('alpha **beta** gamma'), `B makes the words bold (${await typed()})`);
    same(await selected(page), 'beta', 'the words are still selected');
    same(await focused(page), true, 'the note still has the focus');
    ok((await lit(page)).includes('bold'), 'B is lit for bold words');
    await click(page, 'bold'); await settle();
    ok((await typed()).includes('alpha beta gamma'), 'B again takes it off');
    ok(!(await lit(page)).includes('bold'), 'and B goes out');

    // Underline and strikethrough.
    await click(page, 'underline'); await settle();
    ok((await typed()).includes('<u>beta</u>'), `U underlines (${await typed()})`);
    await click(page, 'underline'); await settle();
    await click(page, 'strike'); await settle();
    ok((await typed()).includes('~~beta~~'), `S strikes through (${await typed()})`);
    await click(page, 'strike'); await settle();

    // The colours: the arrow opens the palette, a swatch colours the words; 🖍 then takes it off again.
    await click(page, 'colours'); await settle();
    same(await page.locator('.fn-top-menu:visible .fn-sw').count(), 8, 'the palette has the eight colours');
    await page.locator('.fn-top-menu .fn-sw[data-fill="red"]').click(); await settle();
    ok((await typed()).includes('<mark class="hl-red">beta</mark>'), `a colour is picked (${await typed()})`);
    same(await page.locator('.fn-top-menu:visible').count(), 0, 'the palette closes');
    same(await focused(page), true, 'the note keeps the focus after the palette');
    await click(page, 'highlight'); await settle();
    ok(!(await typed()).includes('<mark'), 'the highlight button takes the colour off the highlighted words');
    await click(page, 'highlight'); await settle();
    ok((await typed()).includes('<mark class="hl-red">beta</mark>'), 'and puts the last colour (red) back');
    await click(page, 'clear'); await settle();
    ok(!(await typed()).includes('<mark'), 'A✕ clears the formatting');

    // The Style box: sets the line's style (it does not toggle), shows it, and the line keeps its words.
    await click(page, 'style'); await settle();
    same(await page.locator('.fn-top-item').allTextContents(), ['Normal', 'Heading 1', 'Heading 2', 'Heading 3'], 'the Style box lists the styles');
    await page.locator('.fn-top-item[data-level="2"]').click(); await settle();
    ok((await typed()).startsWith('## alpha'), `Heading 2 (${await typed()})`);
    same((await btn(page, 'style').textContent()).trim(), 'Heading 2▾', 'the box shows Heading 2');
    await click(page, 'style'); await page.locator('.fn-top-item[data-level="2"]').click(); await settle();
    ok((await typed()).startsWith('## alpha'), 'Heading 2 picked twice stays Heading 2');
    await click(page, 'style'); await page.locator('.fn-top-item[data-level="0"]').click(); await settle();
    ok((await typed()).startsWith('alpha'), 'Normal takes the heading off');

    // Lists, then one undo takes back only the list (a button is one step).
    await click(page, 'bullet'); await settle();
    ok((await typed()).startsWith('- alpha'), `bullets (${await typed()})`);
    ok((await lit(page)).includes('bullet'), 'the bullets button is lit on a bullet line');
    await page.locator('.fn-top').getByRole('button', { name: 'Undo (Ctrl+Z)' }).click(); await settle();
    ok(!(await typed()).startsWith('- alpha'), `undo takes the list back (${await typed()})`);
    same(await focused(page), true, 'undo keeps the focus in the note');
    await page.locator('.fn-top').getByRole('button', { name: 'Redo (Ctrl+Shift+Z)' }).click(); await settle();
    ok((await typed()).startsWith('- alpha'), 'redo brings it back');

    // Nothing moved the space.
    same(await m(() => map.viewport()), typing, 'the buttons did not move the space');

    // Fold: the bar goes, a small button shows it again, nothing moves; the note is still typed in.
    await click(page, 'fold'); await settle();
    same(await bar(page).isVisible(), false, 'the fold hides the bar');
    same(await page.locator('[data-top="unfold"]').isVisible(), true, 'and a button to show it is at the top right');
    same(await m(() => map.viewport()), typing, 'folding moves nothing');
    same(await focused(page), true, 'the note keeps the focus when the bar folds');
    const unfold = await page.locator('[data-top="unfold"]').boundingBox();
    await page.mouse.click(unfold.x + unfold.width / 2, unfold.y + unfold.height / 2); await settle();
    same(await bar(page).isVisible(), true, 'it shows again');
    same(await focused(page), true, 'and the note is still typed in');
    same(await m(() => map.viewport()), typing, 'showing moves nothing');

    // A narrow window: the buttons that do not fit go behind ⋯, the bar stays one row, nothing moves.
    const h = (await bar(page).boundingBox()).height;
    await page.setViewportSize({ width: 560, height: 800 }); await settle();
    const narrow = await page.evaluate(() => {
      const t = document.querySelector('.fn-top'), mid = document.querySelector('.fn-top-mid');
      const vis = (id) => { const e = document.querySelector(`.fn-top [data-top="${id}"]`); return !!e && e.offsetParent !== null; };
      return { h: t.getBoundingClientRect().height, fits: mid.scrollWidth <= mid.clientWidth + 1, more: vis('more'), file: vis('file'), bold: vis('bold'), search: !!document.querySelector('.fn-top [data-fn-search]') };
    });
    same(narrow.h, h, 'the bar is the same height when narrow (one row)');
    same(narrow.fits, true, 'what stays fits');
    same([narrow.more, narrow.file, narrow.bold, narrow.search], [true, false, true, true], 'the file button is behind ⋯, B stays');
    same(await focused(page), true, 'narrow: the note keeps the focus');
    await click(page, 'more'); await settle();
    same(await focused(page), true, 'the ⋯ menu opens without taking the focus');
    ok((await page.locator('.fn-top-item').allTextContents()).includes('File'), 'the ⋯ menu lists the hidden File button');
    // Escape closes the menu and nothing else: the note is still typed in.
    await page.keyboard.press('Escape'); await settle();
    same(await page.locator('.fn-top-menu:visible').count(), 0, 'Escape closes the ⋯ menu');
    same(await focused(page), true, '…and the note stays open');
    await page.setViewportSize({ width: 1200, height: 800 }); await settle();
    same(await page.evaluate(() => { const e = document.querySelector('.fn-top [data-top="file"]'); return !!e && e.offsetParent !== null; }), true, 'wide again: the file button is back');
    await page.close();
  });

  // The table tools (design table-tools.md, T2): a group of buttons that shows while the caret is in a table.
  await part('table tools in the top bar (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const typed = async () => (await m(() => map.editing())) ?? '(no editor)';
    const [id] = await m(() => map.addNotes([{ text: 'intro line\n\n| A | B |\n| --- | --- |\n| C | D |', x: 600, y: -200 }]));
    await m(() => map.look(400, -300, 1.5));
    await settle();
    const group = page.locator('.fn-top [data-group="table"]');
    const rows = () => page.locator('.fn-editor tr').count();
    ok(!(await group.isVisible()), 'no table tools while no note is typed in');
    const intro = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: g.left + 3, y: g.top + g.height / 2 }; }, [id]);
    await page.mouse.click(intro.x, intro.y); await settle();
    ok(!(await group.isVisible()), 'none while the caret is in a line of words');
    // A very narrow bar with no table under the caret has no Table entry behind "⋯" (that button only shows in a table).
    await page.setViewportSize({ width: 420, height: 700 }); await settle();
    await click(page, 'more'); await settle();
    // (The insert-table button is called Table too: it may be there once, the table tools' own button must not be.)
    ok((await page.locator('.fn-top-menu:visible .fn-top-item').allTextContents()).filter((t) => t === 'Table').length <= 1, 'no second Table entry behind ⋯ outside a table');
    await page.keyboard.press('Escape'); await settle();
    await page.setViewportSize({ width: 1280, height: 720 }); await settle();
    const height = (await bar(page).boundingBox()).height;

    // The caret in a cell: the group shows, the bar keeps its height, nothing on the space moves.
    const d = await page.locator('.fn-editor td').last().boundingBox();
    await page.mouse.click(d.x + 6, d.y + d.height / 2); await settle();
    ok(await group.isVisible(), 'the table tools show with the caret in a cell');
    same((await bar(page).boundingBox()).height, height, 'the bar keeps its height');
    const vp = await m(() => map.viewport());
    same(await isOff(page, 'tbl-row-below'), false, 'Insert row below is on');

    // A real press on Insert row below: a row, the note keeps the focus and the caret, the space stays.
    await click(page, 'tbl-row-below'); await settle();
    same(await rows(), 3, 'Insert row below adds a row');
    same(await focused(page), true, 'the note still has the focus');
    await page.keyboard.type('z'); await settle();
    ok((await typed()).includes('| C | zD |'), `typing goes on in the note (${await typed()})`);
    same(await m(() => map.viewport()), vp, 'the space did not move');

    // Shading: the arrow opens the eight colours, a pick colours the cell and is what the main button gives next.
    await click(page, 'tbl-shade-more'); await settle();
    same(await page.locator('.fn-top-menu:visible .fn-palette button.fn-sw').count(), 8, 'the arrow opens the eight colours');
    await page.locator('.fn-top-menu .fn-sw[data-fill="green"]').click(); await settle();
    ok((await typed()).includes('<!--bg:green-->'), `the cell is green (${await typed()})`);
    same(await focused(page), true, 'the note keeps the focus after a colour');

    // Delete is a menu: Delete row takes the caret's row away.
    await click(page, 'tbl-delete'); await settle();
    same(await page.locator('.fn-top-menu:visible .fn-act').allTextContents(), ['Delete row', 'Delete column', 'Delete table'], 'Delete lists the three');
    await page.locator('.fn-top-menu').getByRole('button', { name: 'Delete row', exact: true }).click(); await settle();
    same(await rows(), 2, 'Delete row takes a row away');

    // Sort is a menu: with two filled rows, A→Z by the caret's column moves the rows and keeps the header.
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    await page.keyboard.type('aa'); await settle();
    const first = () => page.locator('.fn-editor tr').evaluateAll((t) => t.map((r) => r.cells[0].textContent));
    const unsorted = await first();
    await click(page, 'tbl-sort'); await settle();
    same(await page.locator('.fn-top-menu:visible .fn-act').allTextContents(), ['Sort A→Z', 'Sort Z→A'], 'Sort lists both ways');
    await page.locator('.fn-top-menu').getByRole('button', { name: 'Sort A→Z', exact: true }).click(); await settle();
    same(await first(), [unsorted[0], 'aa', unsorted[1]], `A→Z sorts the rows under the header (${unsorted})`);
    same(await focused(page), true, 'the note keeps the focus after a sort');
    await page.keyboard.press('Control+z'); await settle();
    same(await first(), unsorted, 'one undo puts the order back');

    // Too narrow for the buttons one by one: one Table button holds the whole list.
    await page.setViewportSize({ width: 560, height: 700 }); await settle();
    ok(await btn(page, 'tbl-menu').isVisible() && !(await btn(page, 'tbl-row-below').isVisible()), 'a narrow bar has one Table button instead');
    await click(page, 'tbl-menu'); await settle();
    ok((await page.locator('.fn-top-menu:visible .fn-act').count()) >= 13, 'its menu has every tool');
    await page.keyboard.press('Escape'); await settle();
    await page.setViewportSize({ width: 1280, height: 720 }); await settle();
    ok(await btn(page, 'tbl-row-below').isVisible(), 'wide again: the buttons one by one');

    // The caret leaves the table: the group goes.
    const again = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] .fn-note p`)?.getBoundingClientRect(); return g ? { x: g.left + 3, y: g.top + g.height / 2 } : null; }, [id]);
    if (again) await page.mouse.click(again.x, again.y); else { await page.keyboard.press('Control+Home'); }
    await settle();
    ok(!(await group.isVisible()), 'the group goes when the caret leaves the table');
    await page.close();
  });

  await part('format bar at the top: a Node title and Escape (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => { map.addFloating([{ id: 'pin', title: 'Pin', position: { x: 300, y: 200 } }]); });
    await settle();
    const p = await m(() => map.point('Pin'));
    await page.mouse.dblclick(p.x, p.y); await settle();
    const inTitle = () => page.evaluate(() => !!document.activeElement?.closest('.fn-title-editor'));
    same(await inTitle(), true, 'a Node title is typed in the note editor (A2)');
    same(await isOff(page, 'bold'), false, 'bold works while a title is typed');
    same(await isOff(page, 'bullet'), true, 'bullets are grey while a title is typed (a title has no lists)');
    // A press on a grey button does not take the focus from the title, and changes nothing.
    const b = await box(page, 'bullet');
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await settle();
    same(await inTitle(), true, 'a press on a grey button keeps the title being typed');
    same(await m(() => map.editing()), 'Pin', '…and does not change it');
    // Bold from the bar: the words picked in the title become bold.
    await click(page, 'bold'); await settle();
    same(await m(() => map.editing()), '**Pin**', 'bold from the bar makes the title bold');
    same(await inTitle(), true, '…and the title stays open');
    await page.keyboard.press('Escape'); await settle();
    await page.close();
  });

  await part('format bar at the top: a card of a board (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => {
      map.addFloating([{ id: 'project', title: 'Research Project', position: { x: 1800, y: 1000 }, children: { attached: [
        { id: 'read', title: 'Read papers' }, { id: 'write', title: 'Writing' },
      ] } }]);
      map.look(1200, 600, 1);
    });
    const p = await at('Research Project');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Kanban']));
    await settle();
    await page.locator('[data-task="read"]').dblclick(); await settle();
    same(await page.locator('.fk-editor').count(), 1, 'a double-click opens the card editor');
    same(await isOff(page, 'bold'), false, 'the bar works on a card too');
    await page.keyboard.press('Control+a');
    await click(page, 'bold'); await settle();
    same(await page.locator('.fk-editor strong').allTextContents(), ['Read papers'], 'B makes the card\'s words bold');
    same(await page.locator('.fk-editor').count(), 1, 'the card editor is still open');
    await page.keyboard.press('Escape'); await settle();
    same(await isOff(page, 'bold'), true, 'the buttons go grey when the card closes');
    await page.close();
  });

  await part('format bar at the top: the caret is not left under it (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const [id] = await m(() => map.addNotes([{ text: 'first\nsecond\nthird\nfourth\nfifth', x: 600, y: 0 }]));
    // The note's top is just under the top of the view: its first line is under the bar.
    await m(() => map.look(580, -12, 1));
    await settle();
    const line = (n) => page.evaluate(([i, k]) => { const p = document.querySelectorAll(`g[data-id="${i}"] .fn-note p`)[k]; const r = p.getBoundingClientRect(); return { x: r.left + 3, y: r.top + r.height / 2 }; }, [id, n]);
    const l4 = await line(3);
    await page.mouse.click(l4.x, l4.y); await settle();
    same(await page.locator('.fn-editor').count(), 1, 'the note is open');
    const bottom = (await bar(page).boundingBox()).height;
    const top = () => page.evaluate(() => document.querySelector('.fn-editor p').getBoundingClientRect().top);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    await page.keyboard.type('x'); await settle();
    ok((await top()) >= bottom - 1, `the caret's line is brought out from under the bar (top ${await top()}, bar ${bottom})`);
    // The small bar beside selected words keeps below it too, wherever the words are.
    const w = await word(page, 'second');
    await page.mouse.dblclick(w.x, w.y); await settle();
    const small = await page.evaluate(() => { const s = document.querySelector('.fn-sel-bar'); if (!s || s.hidden) return null; return s.getBoundingClientRect().top; });
    ok(small !== null && small >= bottom - 1, `the small bar is not under the top bar (top ${small}, bar ${bottom})`);
    await page.close();
  });

  // The buttons change with the selection (owner choice 5, 2026-12-16, docs/design/ui-ux-review.md): nothing selected: New note
  // and Paste; a Node: add, Status, Priority, Tags, Branch, More; typing: the format buttons again. The bar keeps its height.
  await part('top bar follows the selection (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(350);
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.fn-top .fn-top-ctx [data-top]')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.top.slice(4)));
    const press = async (id) => { const b = await page.locator(`.fn-top [data-top="ctx-${id}"]`).boundingBox(); if (!b) throw new Error(`no button ${id}`); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await settle(); };
    const items = () => page.locator('.fn-top-menu:visible .fn-top-item').allTextContents();
    await m(() => map.select([])); await settle();
    same(JSON.stringify(await shown()), JSON.stringify(['new-note', 'new-node', 'paste']), 'nothing selected: New note, New Node and Paste');
    same(await page.locator('.fn-top [data-top="bold"]').isVisible(), false, 'the format buttons are not shown then');
    const height = (await bar(page).boundingBox()).height;

    await m(() => map.select(['A1'])); await settle();
    same(JSON.stringify(await shown()), JSON.stringify(['sibling', 'child', 'edit', 'status', 'priority', 'tags', 'more']), 'a leaf Node: add, mark, More');
    same((await bar(page).boundingBox()).height, height, 'the bar keeps its height');
    await m(() => map.select(['A'])); await settle();
    ok((await shown()).includes('branch'), 'a Node with children also has Branch');

    // Status: the bar's own list, the same entries as the right-click menu; a pick sets it and the bar stays.
    await m(() => map.select(['A1'])); await settle();
    await press('status');
    same(JSON.stringify(await items()), JSON.stringify(['Backlog', 'WIP', 'Done']), 'Status opens its list under the button');
    await page.locator('.fn-top-menu:visible .fn-top-item', { hasText: 'WIP' }).click(); await settle();
    same(await m(() => map.statusOf('A1')), 'wip', 'a pick sets the status');
    same(await page.locator('.fn-top-menu:visible').count(), 0, 'and the list closes');

    // More: what of the right-click menu the bar has no button for, one level.
    await press('more');
    const menu = JSON.stringify(await m(() => map.menu()));
    ok(menu.includes('"Copy"') && !menu.includes('"Status"') && !menu.includes('"More"'), `More has only what the bar does not (${menu.slice(0, 120)})`);
    await m(() => map.pick(['Copy']));

    // Edit: the Node is typed in, and the bar turns back into the format bar; leaving it brings the Node buttons back.
    await press('edit');
    ok((await m(() => map.editing())) !== null, 'Edit starts typing in the Node');
    same((await shown()).length, 0, 'while typing the Node buttons are gone');
    same(await page.locator('.fn-top [data-top="bold"]').isVisible(), true, 'and the format buttons are back');
    await page.keyboard.press('Enter'); await settle();
    ok((await shown()).length > 0, 'after typing the buttons of the selection are back');
    same((await bar(page).boundingBox()).height, height, 'the bar still has its height');

    // New note: an empty note box in the middle of the view, typed in at once.
    await m(() => map.select([])); await settle();
    await press('new-note');
    ok((await m(() => map.editing())) !== null, 'New note opens an empty note to type in');
    await page.close();
  });

  // A selected box has its own buttons (docs/design/ui-ux-review-2.md, items 1 and 2): its switches, Fit, taking the box away
  // (never the Nodes in it), and More with only what the bar does not have.
  await part('top bar for a selected box: view boxes, a Gantt, a Daywheel, a boundary (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.fn-top .fn-top-ctx [data-top]')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.top.slice(4)));
    const button = (id) => page.locator(`.fn-top [data-top="ctx-${id}"]`);
    const press = async (id) => { const b = await button(id).boundingBox(); if (!b) throw new Error(`no button ${id}`); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await settle(); };
    const pressed = (id) => button(id).getAttribute('aria-pressed');
    const menu = async () => ((await m(() => map.menu())) ?? []).filter((i) => i !== '---').map((i) => i.title);
    const boxes = async () => JSON.parse(await m(() => map.current()))[0].rootTopic.children.detached ?? [];
    const idOf = async (title) => { await m((t) => map.select([t]), title); return (await m(() => map.selectedIds()))[0]; };
    const pick = async (id) => { await m((i) => map.selectIds([i]), id); await settle(); };
    const nodes = async () => JSON.stringify(JSON.parse(await m(() => map.current()))[0].rootTopic.children.attached);
    await m(() => map.setMaster(true));
    try {
      const a = await idOf('A'), before = await nodes();

      // A board beside a branch: Display opens its choices; Remove view takes the box only.
      await m((id) => map.send({ do: 'add-view', id, as: 'kanban' }), a); await settle();
      let view = (await boxes()).find((t) => t.formaView);
      await pick(view.id);
      same(await shown(), ['sw-display', 'fit', 'remove', 'more'], 'a board beside a branch');
      await press('sw-display');
      same([await page.locator('.fk-display').count(), await pressed('sw-display')], [1, 'true'], 'Display opens the choices');
      await press('sw-display');
      same([await page.locator('.fk-display').count(), await pressed('sw-display')], [0, 'false'], 'and closes them');
      await m(() => map.look(9000, 9000, 1)); await settle();
      await press('fit');
      const at = await page.locator(`[data-local-board="${view.id}"]`).boundingBox();
      ok(at && at.x >= 0 && at.y >= 0 && at.x + at.width <= 1200 && at.y + at.height <= 800, `Fit brings the whole box into view (${JSON.stringify(at)})`);
      await press('more');
      same((await menu()).filter((t) => t === 'Remove view' || t === 'More'), [], 'More does not repeat Remove view, and holds no More');
      ok((await menu()).includes('Open in map'), 'it has the rest of the box\'s menu');
      await m(() => map.pick(['Open in map'])); await settle();
      await pick(view.id);
      await press('remove');
      same([(await boxes()).some((t) => t.formaView), await nodes() === before], [false, true], 'Remove view takes the box, never its Nodes');

      // A Gantt beside a branch: its scale.
      await m((id) => map.send({ do: 'add-view', id, as: 'gantt' }), a); await settle();
      view = (await boxes()).find((t) => t.formaView);
      await pick(view.id);
      same(await shown(), ['sw-scale:weeks', 'sw-scale:months', 'sw-scale:quarters', 'fit', 'remove', 'more'], 'a Gantt beside a branch');
      await press('sw-scale:quarters');
      same([await pressed('sw-scale:quarters'), await pressed('sw-scale:weeks')], ['true', 'false'], 'Quarters is pressed');
      same(await page.locator(`[data-local-gantt="${view.id}"] [data-act="quarters"]`).getAttribute('aria-pressed'), 'true', 'and the box shows quarters');
      await press('remove');

      // A Node turned into a Gantt keeps its own buttons, and has the scale and Fit; no button deletes it.
      await m((id) => map.send({ do: 'toggle-gantt', id }), a); await settle();
      await pick(a);
      const own = await shown();
      same([own.includes('sw-scale:months'), own.includes('fit'), own.includes('remove'), own.includes('status')], [true, true, false, true], `a Gantt in place (${own})`);
      await m((id) => map.send({ do: 'toggle-gantt', id }), a); await settle();

      // A Daywheel box: a day has no switches; a week has Columns / Wheel and Add cards.
      await m(() => map.addDaywheel(900, 500)); await settle();
      const wheel = (await boxes()).find((t) => t.formaDaywheel);
      await pick(wheel.id);
      await press('fit');
      same(await shown(), ['fit', 'remove', 'more'], 'a Daywheel box on a day');
      await page.locator('.fdw .fpl-path [data-go*="W"]').click(); await settle();
      await pick(wheel.id);
      same(await shown(), ['sw-look:columns', 'sw-look:wheel', 'sw-add-cards', 'fit', 'remove', 'more'], 'on a week');
      await press('sw-add-cards');
      same([await pressed('sw-add-cards'), await page.locator('.fdw .fpl-add').getAttribute('aria-pressed')], ['true', 'true'], 'Add cards opens in the box');
      await press('sw-look:wheel');
      same([await pressed('sw-look:wheel'), (await boxes()).find((t) => t.formaDaywheel).formaDaywheel.look], ['true', 'wheel'], 'the Wheel');
      await page.locator('.fdw .fpl-path .fpl-step').nth(2).click(); await settle(); // (the month)
      await pick(wheel.id);
      await press('sw-look:calendar');
      same([await pressed('sw-look:calendar'), (await boxes()).find((t) => t.formaDaywheel).formaDaywheel.look], ['true', 'calendar'], 'a month has a Calendar too');
      await press('remove');
      same((await boxes()).some((t) => t.formaDaywheel), false, 'Delete takes the Daywheel box');

      // A Sprint box: Add cards and Display; End Sprint stays under More.
      await m(() => map.select([])); await settle();
      await page.mouse.click(300, 600, { button: 'right' });
      await m(() => map.contextMenu(300, 600));
      await m(() => map.pick(['New Sprint here…']));
      await m(() => map.fillSprint({ Goal: 'x' })); await settle();
      const sprint = (await boxes()).find((t) => t.formaSprintBox);
      await pick(sprint.id);
      await press('fit');
      same(await shown(), ['sw-add-cards', 'sw-display', 'fit', 'remove', 'more'], 'a Sprint box');
      await press('sw-display');
      same([await page.locator('.fsb .fk-display').count(), await pressed('sw-display')], [1, 'true'], 'Display opens in the box');
      await press('sw-display');
      await press('sw-add-cards');
      same([await page.locator('.fsb .fsb-add').getAttribute('aria-pressed'), await pressed('sw-add-cards')], ['true', 'true'], 'Add cards opens its column');
      await press('sw-add-cards');
      await press('more');
      same(await menu(), ['Pitch', 'End Sprint…', 'Connect to…', 'Boundary'], 'More: what the bar has no button for');
      await m(() => map.pick(['Boundary'])); await settle();
      await m(() => map.send({ do: 'undo' })); await settle();
      await pick(sprint.id);
      await press('remove');
      same((await boxes()).some((t) => t.formaSprintBox), false, 'Delete takes the box; the Sprint stays');
      same((await m(() => map.sprints())).length, 1);

      // A free boundary: Rename, Fold, Colour; Remove boundary.
      await m(() => map.select([])); await settle();
      await m(() => { map.addNotes([{ text: 'Hotel', x: 900, y: 600, width: 140 }]); map.select(['note:Hotel']); map.command('boundary'); }); await settle();
      await page.keyboard.type('Trip'); await page.keyboard.press('Enter'); await settle();
      const frame = (await boxes()).find((t) => t.formaFrame);
      await pick(frame.id);
      same(await shown(), ['sw-rename', 'sw-fold', 'sw-colour', 'fit', 'remove', 'more'], 'a free boundary');
      await press('sw-colour');
      await page.locator('.fn-top-menu:visible .fn-top-item', { hasText: 'Blue' }).click(); await settle();
      same((await boxes()).find((t) => t.formaFrame).formaFrame.color !== undefined, true, 'a colour is picked');
      await press('sw-fold');
      same(await button('sw-fold').getAttribute('aria-label'), 'Unfold', 'folded, the button unfolds');
      await press('sw-fold');
      await press('sw-rename');
      same(await page.locator('.forma-boundary-name').count(), 1, 'Rename types the name');
      await page.keyboard.press('Escape'); await settle();
      await pick(frame.id);
      await press('remove');
      same((await boxes()).some((t) => t.formaFrame), false, 'Remove boundary takes it away');
      same(await nodes(), before, 'none of it touched the Nodes');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  await part('format bar at the top (phone)', async () => {
    const { page } = await open(true);
    await page.waitForTimeout(100);
    same(await page.locator('.fn-top:visible').count(), 0, 'a phone has no bar at the top (its keyboard has one)');
    await page.close();
  });
}
