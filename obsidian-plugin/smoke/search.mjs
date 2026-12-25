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

  // Q7: the box keeps the entries of the map until it changes, so a Node typed in (not yet finished) and an edit made between two openings must both be found.
  await part('search finds what was just typed (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => { map.select(['A1']); map.focus(); });
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('zebraword'); await settle(page);
    same((await rows(m)).length, 0, 'nothing has the word yet');
    await page.keyboard.press('Escape'); await settle(page);
    // The title is typed but not ended: opening the box settles it first.
    await m(() => { map.select(['A1']); map.focus(); });
    await page.keyboard.press('F2'); await settle(page);
    await page.keyboard.type('zebraword'); await settle(page);
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('zebraword'); await settle(page);
    ok((await rows(m)).some((r) => r.text.includes('zebraword')), 'a title still being typed is found');
    await page.keyboard.press('Escape'); await settle(page);
    // A change by undo, and one more edit, between openings.
    await m(() => map.focus());
    await page.keyboard.press('Control+z'); await settle(page);
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('zebraword'); await settle(page);
    ok(!(await rows(m)).some((r) => r.text.includes('zebraword')), 'after undo the word is no longer found');
    await page.keyboard.press('Escape'); await settle(page);
    await page.close();
  });

  await part('quick switch (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.putForma('Trips/Japan.forma', [{ id: 'jp1', title: 'Hotels' }, { id: 'jp2', text: 'Tokyo plan\nbook the ryokan' }]));
    await m(() => map.focus());
    await settle(page);
    const list = () => m(() => [...document.querySelectorAll('.forma-picker-row')].map((r) => ({ path: r.dataset.path, id: r.dataset.id, text: r.textContent })));
    const boxOpen = () => m(() => !!document.querySelector('.forma-quick'));

    // Nothing visited yet: no rows, and the box says what to do.
    await m(() => map.quickSwitch()); await settle(page);
    ok(await m(() => document.activeElement?.classList.contains('forma-picker-input')), 'the box opens with the cursor in it');
    same(await list(), [], 'nothing visited yet: no rows');
    await m(() => map.quickSwitch()); await settle(page);
    same(await m(() => document.querySelectorAll('.forma-quick').length), 1, 'asked again while open: still one box');
    ok((await m(() => document.querySelector('.forma-picker-empty')?.textContent)) === 'Type a name to go to a space or Node', 'the empty box says what to type');

    // A few letters of a Node in another file: Enter opens that file at the Node.
    await page.keyboard.type('hote'); await settle(page);
    same((await list()).map((r) => [r.path, r.id]), [['Trips/Japan.forma', 'jp1']], 'a Node of another file is found by its name');
    await page.keyboard.press('Enter'); await settle(page);
    ok(!(await boxOpen()), 'Enter closes the box');
    same(await m(() => map.openedFiles().map(({ path, sub }) => ({ path, sub }))), [{ path: 'Trips/Japan.forma', sub: '#^jp1' }], 'its file is opened at the Node');
    same(await m(() => map.selected()), ['Hotels'], 'the Node is selected there');

    // The place just gone to is where we are: it is not offered. A second Node of this space: a jump in place, and Alt+← back.
    await m(() => map.quickSwitch()); await settle(page);
    same(await list(), [], 'the place you are at is not listed');
    await page.keyboard.type('tokyo'); await settle(page);
    await page.keyboard.press('Enter'); await settle(page);
    same((await m(() => map.openedFiles())).length, 1, 'a place of the open space does not open a file');
    await m(() => map.quickSwitch()); await settle(page);
    same((await list()).map((r) => r.id), ['jp1'], 'nothing typed: the place visited before');
    await page.keyboard.press('Enter'); await settle(page);
    same(await m(() => map.selected()), ['Hotels'], 'Enter goes back to it');

    // Escape closes and goes nowhere.
    await m(() => map.quickSwitch()); await settle(page);
    await page.keyboard.type('centr'); await settle(page);
    ok((await list()).length > 0, 'the other space is found');
    await page.keyboard.press('Escape'); await settle(page);
    ok(!(await boxOpen()), 'Escape closes the box');
    same((await m(() => map.openedFiles())).length, 1, 'nothing was opened');
    await page.close();
  });

  // The "Keys" window (src/keysheet.ts): ? in the space or the menu of empty space; the user's own keys are in it.
  await part('all keys window (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.focus());
    await settle(page);
    const window_ = () => m(() => {
      const d = document.querySelector('.forma-keysheet');
      if (!d) return null;
      const r = d.closest('.modal').getBoundingClientRect();
      return { parts: [...d.querySelectorAll('h4')].map((h) => h.textContent), fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && d.closest('.modal').scrollWidth <= d.closest('.modal').clientWidth };
    });
    await page.keyboard.press('Shift+?'); await settle(page);
    const shown = await window_();
    same([shown?.parts[0], shown?.parts.includes('While typing in a note'), shown?.fits], ['Your keys', true, true], '? opens every key, their own first, inside the view');
    // Nothing behind the window takes a key: a key read in the list and tried must not change the map.
    await m(() => map.keymap());
    await m(() => map.select(['A']));
    const tree = await m(() => map.tree());
    for (const key of ['Control+d', 'Control+x', 'Delete']) {
      await page.keyboard.press(key); await settle(page);
      same(await m(() => map.tree()), tree, `${key} over the window changes nothing behind it`);
    }
    await page.keyboard.press('Escape'); await settle(page);
    same(await window_(), null, 'Esc closes it');
    await page.mouse.click(1100, 60, { button: 'right' }); await settle(page);
    same((await m(() => map.menu())).at(-1).title, 'All keys', 'the menu of empty space has it');
    await m(() => map.pick(['All keys'])); await settle(page);
    ok(!!(await window_()), 'and opens it');
  });

  await part('keys in Forma (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.keymap());
    await m(() => map.focus());
    await settle(page);
    const boxOpen = () => m(() => !!document.querySelector('.forma-quick'));
    const press = async (key) => { await page.keyboard.press(key); await settle(page); };

    // Ctrl+Q is Quick switch here, without a setting.
    await press('Control+q');
    ok(await boxOpen(), 'Ctrl+Q opens Quick switch');
    await press('Escape');

    // The settings: the set key and the warning show; a new key is recorded with a real press.
    const row = (id) => m((id) => { const r = document.querySelector(`.keys-page [data-command="${id}"]`); return r ? { key: r.querySelector('.forma-key-record').textContent, note: r.querySelector('.setting-item-description').textContent } : null; }, id);
    const click = async (selector) => { await page.click(selector); await settle(page); };
    await m(() => map.keySettings()); await settle(page);
    same(await row('quick-switch'), { key: 'Ctrl+Q', note: 'Obsidian uses it for "Quit": in a Forma space this runs instead.' }, 'the default key and what else has it');
    same(await row('tags'), null, 'rows without a key are folded away');
    await click('.keys-page button:has-text("Show all functions")');
    await click('[data-command="tags"] .forma-key-record');
    same((await row('tags')).key, 'Press a key…', 'waiting for the key');
    await press('j');
    same((await row('tags')).note, 'Hold Ctrl or Alt with it, or use an F key.', 'a letter alone is refused');
    await press('Escape');
    same([await m(() => map.keyOf('tags')), await m(() => map.pushedScopes())], [null, 0], 'Esc leaves it unset and stops listening');
    await click('[data-command="tags"] .forma-key-record');
    await press('Control+b');
    same([(await row('tags')).key, await m(() => map.pushedScopes())], ['Ctrl+B', 0], 'the pressed key is set');
    ok((await row('tags')).note.includes('"Bold"'), 'it says Forma uses it for Bold');
    // While a key is waited for, one click on another button does what that button says.
    await click('[data-command="tags"] .forma-key-record');
    await click('.keys-page button:has-text("Show only set keys")');
    same([await row('move-to'), await m(() => map.pushedScopes())], [null, 0], 'the list folds on the first click and nothing waits for a key');
    await m(() => map.keySettings()); await settle(page);

    // With a Node selected the new key runs its function; while a title is typed Ctrl+B stays Bold, Ctrl+Q still works.
    await m(() => map.select(['Central'])); await m(() => map.focus()); await settle(page);
    await press('Control+b');
    ok(await m(() => !!document.querySelector('.forma-tagbox')), 'Ctrl+B opens the tags box');
    await press('Escape');
    await m(() => map.focus()); await press('F2');
    await press('Control+a');
    await press('Control+b');
    ok(!(await m(() => !!document.querySelector('.forma-tagbox'))), 'while typing, Ctrl+B is not the tags box');
    ok(await m(() => !!document.querySelector('.fn-editor strong, .fn-editor b')), 'it makes the words bold');
    await press('Control+q');
    ok(await boxOpen(), 'Ctrl+Q works while a title is typed');
    await page.close();
  });

  await part('quick switch (phone)', async () => {
    const { page, m } = await open(true);
    await m(() => map.putForma('Trips/Japan.forma', [{ id: 'jp1', title: 'Hotels' }, { id: 'jp2', title: 'Hotel passes' }]));
    await settle(page);
    await m(() => map.quickSwitch()); await settle(page);
    await page.keyboard.type('hotel'); await settle(page);
    const rows = await m(() => [...document.querySelectorAll('.forma-picker-row')].map((r) => { const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height, right: b.right, win: window.innerWidth }; }));
    same(rows.length, 2, 'two Nodes have the word');
    ok(rows.every((r) => r.h >= 44 && r.right <= r.win), `rows are 44 px tall or more and fit the screen (${JSON.stringify(rows)})`);
    await page.touchscreen.tap(rows[1].x, rows[1].y); await settle(page);
    same(await m(() => map.openedFiles().map(({ path, sub }) => ({ path, sub }))), [{ path: 'Trips/Japan.forma', sub: '#^jp2' }], 'a tap goes to the Node');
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

  // Filters (docs/design/search-filters-research.md, option B): # picks a tag, ! a priority, a status word a status, - is not.
  const seed = () => ({
    graft: [
      { id: 't1', title: 'Pay rent', labels: ['Waiting'], markers: [{ markerId: 'priority-1' }], formaTask: { status: 'wip' } },
      { id: 't2', title: 'Call bank', labels: ['waiting', 'home'], formaTask: { status: 'done' } },
      { id: 't3', title: '', labels: ['later', 'home'] },
      { id: 't4', title: 'Buy milk', labels: ['home'], markers: [{ markerId: 'priority-2' }] },
      { id: 't5', title: 'Done list' },
    ],
  });
  const offers = (m) => m(() => [...document.querySelectorAll('.forma-picker-row[data-chip]')].map((r) => r.dataset.chip));
  const hits = (m) => m(() => [...document.querySelectorAll('.forma-picker-row[data-id]')].map((r) => r.dataset.id));
  const pills = (m) => m(() => [...document.querySelectorAll('.forma-search-chip')].map((b) => b.textContent));
  const typed = (m) => m(() => document.querySelector('.forma-picker-input').value);

  await part('search filters (desktop)', async () => {
    const { page, m } = await open(false);
    await m((items) => { for (const c of items) map.graft('root', c); }, seed().graft);
    await m(() => map.look(0, 100, 0.5));
    await m(() => map.focus());
    await settle(page);
    await page.keyboard.press('Control+f'); await settle(page);

    // # lists the tags that begin with what follows; Enter picks the first one: it becomes a chip, the box stays open and empty.
    await page.keyboard.type('#wa'); await settle(page);
    same(await offers(m), ['tag:waiting'], 'a tag the typed letters begin is offered (any case)');
    ok((await m(() => document.querySelector('.forma-picker-row[data-chip]').textContent)).includes('#Waiting'), 'it shows the tag as the first Node spelled it');
    await page.keyboard.press('Enter'); await settle(page);
    same(await pills(m), ['#Waiting'], 'the picked tag is a chip');
    same(await typed(m), '', 'the typed symbol left the box');
    ok(await m(() => !!document.querySelector('.forma-picker-input')), 'the box stays open');
    same(await hits(m), ['t1', 't2'], 'a chip alone lists every Node with the tag');

    // Priority: !1 offers the priority; a second field narrows (tag AND priority).
    await page.keyboard.type('!1'); await settle(page);
    same(await offers(m), ['priority:1'], '!1 offers priority 1');
    await page.keyboard.press('Enter'); await settle(page);
    same(await hits(m), ['t1'], 'tag and priority both fit');
    // Backspace in an empty box takes the last chip away.
    await page.keyboard.press('Backspace'); await settle(page);
    same(await pills(m), ['#Waiting'], 'Backspace in an empty box removes the last chip');
    same(await hits(m), ['t1', 't2'], '…and the list widens');

    // Status words: wip offers WIP, above the hits. Several values of one field mean any of them.
    await page.keyboard.press('Backspace'); await settle(page);
    same(await pills(m), [], 'no chip left');
    await page.keyboard.type('wip'); await settle(page);
    same(await offers(m), ['status:wip'], 'the word wip offers a status');
    await page.keyboard.press('Enter'); await settle(page);
    await page.keyboard.type('done'); await settle(page);
    await page.keyboard.press('Enter'); await settle(page);
    same(await pills(m), ['WIP', 'Done'], 'two statuses');
    same(await hits(m), ['t1', 't2'], 'WIP or Done');

    // - makes a not; a Node with a tag and no title is found by its tag names.
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await settle(page);
    await page.keyboard.type('-done'); await settle(page);
    same(await offers(m), ['status:done'], '-done offers Not Done');
    ok((await m(() => document.querySelector('.forma-picker-row[data-chip]').textContent)).includes('-Done'), 'the offer says -Done');
    await page.keyboard.press('Enter'); await settle(page);
    await page.keyboard.type('＃ho'); await settle(page);
    same(await offers(m), ['tag:home'], 'a full-width ＃ works like #');
    await page.keyboard.press('Enter'); await settle(page);
    same(await pills(m), ['-Done', '#home'], 'both chips');
    same(await hits(m), ['t3', 't4'], 'not Done and tagged home');
    const rows = await m(() => [...document.querySelectorAll('.forma-picker-row[data-id]')].map((r) => r.textContent));
    ok(rows[0].includes('#later #home'), `the Node with no title is named by its tags (${rows[0]})`);
    // "@" is plain text: "#" is the one sign for a tag.
    await page.keyboard.type('@wa'); await settle(page);
    same(await offers(m), [], '@ offers no tags');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('#wa'); await settle(page);
    same(await offers(m), ['tag:waiting'], '# offers the tags that begin with the letters');
    await page.keyboard.press('Enter'); await settle(page);
    same(await pills(m), ['-Done', '#home', '#Waiting'], 'Enter makes the # word a tag chip');
    await page.keyboard.press('Backspace'); await settle(page);

    // Enter goes there like any hit: the Node with no title is selected and flashes.
    await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    ok(!(await m(() => !!document.querySelector('.forma-picker-input'))), 'Enter closes the box');
    ok(await m(() => map.flashShown()), 'the tagged Node flashes');
    same(await m(() => map.selectedIds()), ['t3'], 'and is selected');

    // A status word that also finds a Node: the hit stays first (Enter goes there), the offer is one arrow down.
    await settle(page);
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('done'); await settle(page);
    same(await m(() => [...document.querySelectorAll('.forma-picker-row')].map((r) => r.dataset.id ?? r.dataset.chip)), ['t5', 'status:done'], 'the word done finds the Node first, then offers the status');
    await page.keyboard.press('Escape'); await settle(page);

    // A symbol that is not picked stays words: no chip is made, and a title with it can still be found.
    await settle(page);
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('#zzz'); await settle(page);
    same(await offers(m), [], 'no tag begins with zzz');
    same(await pills(m), [], 'and nothing became a chip');
    ok((await m(() => document.querySelector('.forma-picker-empty')?.textContent)) === 'Nothing found', 'the words #zzz are searched as words');
    await page.keyboard.press('Escape');
    await page.close();
  });

  await part('search filters (phone)', async () => {
    const { page, m } = await open(true);
    await m((items) => { for (const c of items) map.graft('root', c); }, seed().graft);
    await m(() => map.look(0, 100, 0.5));
    await settle(page);
    const tap = async (sel, text) => {
      const r = await m(([s, t]) => {
        const el = [...document.querySelectorAll(s)].find((x) => t === undefined || x.textContent.includes(t));
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height };
      }, [sel, text]);
      ok(r !== null, `${sel} ${text ?? ''} is there`);
      await page.touchscreen.tap(r.x, r.y); await settle(page);
      return r;
    };
    const btn = await m(() => map.searchButton());
    await page.touchscreen.tap(btn.x, btn.y); await settle(page);

    // Tag / Priority / Status / Time / Not buttons are fingers tall; no symbol is typed.
    const heights = await m(() => [...document.querySelectorAll('.forma-search-filters button')].map((b) => [b.textContent, b.getBoundingClientRect().height]));
    same(heights.map((h) => h[0]), ['Tag', 'Priority', 'Status', 'Time', 'Not'], 'the filter buttons');
    ok(heights.every((h) => h[1] >= 44), `each is 44 px or more (${JSON.stringify(heights)})`);

    // Tag lists every tag; a tap on one makes the chip.
    await tap('.forma-search-filters button', 'Tag');
    same(await offers(m), ['tag:waiting', 'tag:home', 'tag:later'], 'the Tag button lists the tags of the space');
    const row = await tap('.forma-picker-row[data-chip="tag:home"]');
    ok(row.h >= 44, 'a tag row is 44 px or more');
    same(await pills(m), ['#home'], 'a tap on a tag row makes a chip');
    same(await hits(m), ['t2', 't3', 't4'], 'its Nodes are listed');
    ok(await m(() => !!document.querySelector('.forma-picker-input')), 'the box stays open');

    // Not, then Status, then Done: the Nodes that are not Done.
    await tap('.forma-search-filters button', 'Not');
    await tap('.forma-search-filters button', 'Status');
    same(await offers(m), ['status:backlog', 'status:wip', 'status:done'], 'the Status button lists the statuses');
    ok((await m(() => document.querySelector('.forma-picker-row[data-chip]').textContent)).includes('-Backlog'), 'after Not they are nots');
    await tap('.forma-picker-row[data-chip="status:done"]');
    same(await pills(m), ['#home', '-Done'], 'a not chip');
    same(await hits(m), ['t3', 't4'], 'home, not Done');
    ok(!(await m(() => document.querySelector('.forma-search-filters button[data-field="not"]').classList.contains('is-on'))), 'Not is off again');

    // A tap on a chip takes it away.
    await tap('.forma-search-chip', '-Done');
    same(await pills(m), ['#home'], 'a tap on a chip removes it');
    same(await hits(m), ['t2', 't3', 't4'], '…and the list widens');

    // Priority list; a tap on the Node row goes there.
    await tap('.forma-search-filters button', 'Priority');
    same(await offers(m), ['priority:1', 'priority:2', 'priority:3', 'priority:0'], 'the Priority button lists 1, 2, 3 and none');
    await tap('.forma-picker-row[data-chip="priority:2"]');
    same(await hits(m), ['t4'], 'tag and priority 2');
    await tap('.forma-picker-row[data-id="t4"]');
    await page.waitForTimeout(120);
    ok(!(await m(() => !!document.querySelector('.forma-picker-input'))), 'a tap on a row closes the box');
    ok(await m(() => map.flashShown()), 'the Node flashes');
    await page.close();
  });
}
