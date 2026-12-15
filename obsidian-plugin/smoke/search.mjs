// Search (docs/design/search.md): Ctrl+F opens a box, typing lists the notes and Nodes that have the words, Enter goes there
// like a link (centre, select, flash, Alt+← back). Real keyboard in the real view.
export async function searchChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const close = (a, b, tol = 3) => Math.abs(a - b) <= tol;
  const rows = (m) => m(() => [...document.querySelectorAll('.forma-picker-row')].map((r) => ({ id: r.dataset.id, text: r.textContent, marks: [...r.querySelectorAll('mark')].map((x) => x.textContent) })));

  await part('search (desktop)', async () => {
    const { page, m } = await open(false);
    const [tid] = await m(() => map.addNotes([{ text: 'Packing list\nbring the rental voucher\n- socks', x: 2000, y: 1200 }]));
    await m(() => map.look(0, 100, 0.5));
    await m(() => map.focus());
    await settle(page);
    ok(!(await m(() => !!document.querySelector('.forma-picker-input'))), 'no search box before Ctrl+F');
    const before = await m(() => map.viewport());

    // Ctrl+F opens the box with the keyboard in it; words that are in a note's text find it, with the line and the marks.
    await page.keyboard.press('Control+f'); await settle(page);
    ok(await m(() => document.activeElement?.classList.contains('forma-picker-input')), 'Ctrl+F opens the search box with the cursor in it');
    same(await rows(m), [], 'nothing typed: no rows');
    await page.keyboard.type('VOUCHER'); await settle(page);
    const found = await rows(m);
    same(found.map((r) => r.id), [tid], 'a word of the note text finds the note box (any case)');
    ok(found[0].text.includes('Packing list') && found[0].text.includes('bring the rental voucher'), `the row shows the title and the line that matched (${found[0].text})`);
    same(found[0].marks, ['voucher'], 'the matching letters are marked');
    await page.keyboard.press('Control+a'); await page.keyboard.type('zzzz'); await settle(page);
    ok((await m(() => document.querySelector('.forma-picker-empty')?.textContent)) === 'Nothing found', 'no match says so');
    await page.keyboard.press('Control+a'); await page.keyboard.type('voucher'); await settle(page);

    // Enter goes there: the box closes, the note is selected, in the middle, with one flash; Alt+← comes back.
    await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    ok(!(await m(() => !!document.querySelector('.forma-picker-input'))), 'Enter closes the box');
    ok(await m(() => map.flashShown()), 'the note flashes');
    await settle(page);
    const c = await m(() => map.centreOf('note:Packing list'));
    ok(close(c.box.x, c.view.x) && close(c.box.y, c.view.y), `the note is in the middle (${JSON.stringify(c)})`);
    same((await m(() => map.viewport())).scale, 1, 'zoomed out: it goes to 100%');
    same(await m(() => map.selected()), ['note:Packing list'], 'the note is selected');
    await page.keyboard.press('Alt+ArrowLeft'); await settle(page);
    same(await m(() => map.viewport()), before, 'Alt+← goes back to where the map was');

    // Escape closes without going anywhere.
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('socks'); await settle(page);
    await page.keyboard.press('Escape'); await settle(page);
    ok(!(await m(() => !!document.querySelector('.forma-picker-input'))), 'Escape closes the box');
    same(await m(() => map.viewport()), before, '…and the map stays where it was');

    // A Node under a folded branch: the branch opens; a title is found before a text.
    await m(() => map.select(['A']));
    await m(() => map.focus());
    await page.keyboard.press('Control+/'); await settle(page);
    ok(!(await m(() => !!document.querySelector('g[data-id="a2"]'))), 'A is folded');
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('a2'); await settle(page);
    same((await rows(m)).map((r) => r.id), ['a2'], 'a Node under a folded branch is found');
    await page.keyboard.press('Enter'); await settle(page);
    ok(await m(() => !!document.querySelector('g[data-id="a2"]')), 'going there opens the folded branch');
    same(await m(() => map.selected()), ['A2'], 'the Node is selected');

    // Ctrl+F while a title is being typed ends the edit and opens the box.
    await m(() => map.select(['B']));
    await m(() => map.focus());
    await page.keyboard.press('F2'); await settle(page);
    ok(!!(await m(() => map.editing())), 'B is being typed');
    await page.keyboard.press('Control+f'); await settle(page);
    ok(await m(() => !!document.querySelector('.forma-picker-input')), 'Ctrl+F opens the box while typing a title');
    same(await m(() => map.editing()), null, '…and the typing has ended');
    await page.keyboard.press('Escape');
    await page.close();
  });

  await part('search (phone)', async () => {
    const { page, m } = await open(true);
    await m(() => map.addNotes([{ text: 'Packing list\nbring the rental voucher', x: 2000, y: 1200 }, { text: 'Hotel\nrental car pickup at the desk', x: 2000, y: 1500 }]));
    await m(() => map.look(0, 100, 0.5));
    await settle(page);

    // A search button is always there, a finger tall and wide; a tap opens the box.
    const btn = await m(() => map.searchButton());
    ok(btn && btn.w >= 44 && btn.h >= 44, `the search button is 44 px or more (${JSON.stringify(btn)})`);
    const before = await m(() => map.viewport());
    await page.touchscreen.tap(btn.x, btn.y); await settle(page);
    ok(await m(() => document.activeElement?.classList.contains('forma-picker-input')), 'a tap on the button opens the search box with the cursor in it');
    await page.keyboard.type('rental'); await settle(page);
    const list = await m(() => [...document.querySelectorAll('.forma-picker-row')].map((r) => { const b = r.getBoundingClientRect(); return { id: r.dataset.id, h: b.height, w: b.width }; }));
    same(list.length, 2, 'two notes have the word');
    ok(list.every((r) => r.h >= 44), `every row is 44 px tall or more (${JSON.stringify(list)})`);
    const wide = await m(() => ({ box: document.querySelector('.forma-picker').getBoundingClientRect().right, win: window.innerWidth }));
    ok(wide.box <= wide.win && list.every((r) => r.w <= wide.win), `the box and its rows fit the phone width (${JSON.stringify(wide)})`);

    // A tap on a row goes there.
    const row = await m(() => { const r = document.querySelector(`.forma-picker-row[data-id="${document.querySelectorAll('.forma-picker-row')[0].dataset.id}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(row.x, row.y); await page.waitForTimeout(120);
    ok(!(await m(() => !!document.querySelector('.forma-picker-input'))), 'a tap on a row closes the box');
    ok(await m(() => map.flashShown()), 'the note flashes');
    await settle(page);
    same((await m(() => map.selected())).length, 1, 'one note is selected');
    ok((await m(() => map.viewport())).scale === 1, 'the map is at 100%');
    const back = await m(() => map.backButton());
    ok(back && back.h >= 44, 'the ← button shows to come back');
    // (the ← tap itself is checked in links.mjs; WebKit sends no click for it, so the key does the going back here)
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowLeft'); await settle(page);
    same(await m(() => map.viewport()), before, 'going back returns to where the map was');
    await page.close();
  });

  await part('search all Forma files (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => {
      map.putForma('Trips/Japan.forma', [{ id: 'jp1', title: 'Hotels' }, { id: 'jp2', text: 'Tokyo plan\nbook the ryokan in Kyoto' }]);
      map.putForma('Archive/Spain.forma', [{ id: 'sp1', text: 'Madrid trip\nbody' }]);
    });
    await m(() => map.addNotes([{ text: 'Kyoto ideas\nlater', x: 2000, y: 1200 }]));
    await m(() => map.look(0, 100, 0.5));
    await m(() => map.focus());
    await settle(page);

    // The box starts on this space: a word only another file has finds nothing.
    await page.keyboard.press('Control+f'); await settle(page);
    const scope = () => m(() => [...document.querySelectorAll('.forma-search-scope button')].map((b) => ({ text: b.textContent, on: b.classList.contains('is-on'), h: b.getBoundingClientRect().height })));
    same((await scope()).map((b) => [b.text, b.on]), [['This space', true], ['All Forma files', false]], 'the box starts with This space');
    ok((await scope()).every((b) => b.h >= 44), 'the switch is 44 px tall');
    await page.keyboard.type('ryokan'); await settle(page);
    ok((await m(() => document.querySelector('.forma-picker-empty')?.textContent)) === 'Nothing found', 'a word of another file is not found in this space');

    // All Forma files: this file's hits first, then the other files', each showing its file; the typing stays in the box.
    const btn = await m(() => { const b = document.querySelectorAll('.forma-search-scope button')[1].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await page.mouse.click(btn.x, btn.y); await settle(page);
    ok(await m(() => document.activeElement?.classList.contains('forma-picker-input')), 'the switch leaves the cursor in the search box');
    const rows = () => m(() => [...document.querySelectorAll('.forma-picker-row')].map((r) => ({ id: r.dataset.id, text: r.textContent })));
    let found = await rows();
    same(found.map((r) => r.id), ['jp2'], 'the other file\'s note is found');
    ok(found[0].text.includes('Japan.forma') && found[0].text.includes('book the ryokan in Kyoto'), `the row names the file and shows the line (${found[0].text})`);
    await page.keyboard.press('Control+a'); await page.keyboard.type('kyoto'); await settle(page);
    found = await rows();
    ok(found.length === 2 && found[0].text.includes('Kyoto ideas') && !found[0].text.includes('.forma'), `this file's hit comes first, with no file name (${JSON.stringify(found)})`);
    ok(found[1].id === 'jp2' && found[1].text.includes('Japan.forma'), 'then the other file\'s');

    // Enter on the other file's hit opens that file at the note, as a link would.
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await settle(page);
    same((await m(() => map.openedFiles())).at(-1), { path: 'Trips/Japan.forma', sub: '#^jp2', newTab: false }, 'the other file opens at the note');
    same(await m(() => map.currentPath()), 'Trips/Japan.forma', 'the view shows the other file');
    same(await m(() => map.selectedIds()), ['jp2'], 'the note is selected');
    await page.close();
  });
}
