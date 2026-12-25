// A look-only space (sharing, S2; docs/design/share-link.md §9.2): real mouse, keys and touch try to change it, and the
// files and the map stay as they were; folding, opening and searching still work. The map is built by an ordinary screen,
// which is then swapped for a look-only one over the same files (map.lookOnly).
export async function viewOnlyChecks({ part, open, same, ok, makePng }) {
  /** Central (A (A1, A2) in a boundary, B with a priority and in a Sprint), a floating board, a note box, a picture, a line, a Gantt and a Daywheel box. */
  const build = async (m, picture) => {
    await m(() => map.setMaster(true));
    await m((bytes) => {
      map.vaultPut('pic.png', bytes);
      map.addFloating([{ id: 'f', title: 'Plan', formaKanban: null, position: { x: -520, y: -20 }, children: { attached: [{ id: 'f1', title: 'Lane', children: { attached: [{ id: 't1', title: 'Todo one', children: { attached: [{ id: 's1', title: 'Sub' }] } }, { id: 't2', title: 'Todo two' }] } }] } }]);
      map.addNotes([{ text: 'List\n- [ ] milk\nplain words here\nplain words here\nplain words here\n[site](https://example.com)', x: -60, y: 300 }]);
      map.addPictures([{ file: 'pic.png', w: 160, h: 100, x: 320, y: 240 }]);
      const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
      map.addFloating([{ id: 'g', title: 'Roadmap', formaKanban: null, position: { x: -100, y: 760 }, children: { attached: [{ id: 'g1', title: 'Talks', formaDate: { start: day(1), end: day(12) } }, { id: 'g2', title: 'Writing', formaDate: { start: day(14), end: day(30) } }] } }]);
      map.connect([{ from: 'A1', to: 'B', words: 'then' }]);
      map.select(['A1', 'A2']); map.send({ do: 'boundary', act: 'make' });
      map.select(['B']); map.send({ do: 'priority', priority: 1 });
      map.send({ do: 'toggle-kanban', id: 'f' });
      map.send({ do: 'toggle-gantt', id: 'g' });
      map.addDaywheel(-950, 760);
      map.makeSprint(['B']);
      map.look(-500, 420, 1);
      map.command('show-sprint');
      map.select([]);
    }, picture);
  };
  /** The screen under test and what must not change on it. */
  const look = async (page, m, view) => {
    await m(() => map.lookOnly());
    await m(([x, y, z]) => map.look(x, y, z), view);
    await page.waitForTimeout(450);
    const before = await m(() => ({ files: map.everyFile(), doc: map.unfoldedText(), writes: map.writes() }));
    return async (what) => {
      await page.waitForTimeout(450);
      const now = await m(() => ({ files: map.everyFile(), doc: map.unfoldedText(), writes: map.writes() }));
      same([now.files === before.files, now.writes - before.writes], [true, 0], `${what}: nothing is written`);
      same(now.doc, before.doc, `${what}: the map is as it was`);
      same(await page.locator('textarea, input[type="text"]:visible, .ProseMirror[contenteditable="true"]').count(), 0, `${what}: nothing is being typed`);
    };
  };
  const centre = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const drag = async (page, from, dx, dy) => {
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 3 }); await page.mouse.move(from.x + dx, from.y + dy, { steps: 3 });
    await page.mouse.up();
  };
  /** The words of the buttons to be seen on the space. */
  const buttons = (m) => m(() => [...new Set([...document.querySelectorAll('.forma-view-only button')].filter((b) => b.checkVisibility() && !b.dataset.shows && b.dataset.shows !== '').map((b) => b.getAttribute('aria-label') || b.textContent))].sort());
  const flat = (items) => (items ?? []).filter((i) => i !== '---').flatMap((i) => (i.sub ? flat(i.sub) : [i.title]));
  const CHANGING = /^(Cut|Paste|Delete|Edit|Rename|Duplicate|Undo|Redo|Move|Status|Priority|Tags|When|Add|New|Turn|Remove|Sprint|Boundary$|Summary|Connect|Reset|Crop)/;

  await part('desktop look only: no mouse or key changes the space', async () => {
    const { page, m, at } = await open(false);
    await build(m, [...makePng(160, 100, [200, 30, 30])]);
    const unchanged = await look(page, m, [-950, -150, 0.5]);

    // Keys on a Node, a note box and the picture.
    for (const title of ['A1', 'note:List']) {
      const p = await at(title);
      await page.mouse.click(p.x, p.y);
      await page.mouse.dblclick(p.x, p.y);
      await page.keyboard.type('zz 1');
      for (const key of ['Delete', 'Backspace', 'Tab', 'Enter', 'Shift+Enter', 'F2', 'Control+Enter', 'Control+x', 'Control+v', 'Control+d', 'Control+z', 'Control+y']) await page.keyboard.press(key);
    }
    await unchanged('keys');
    // Dragging: a Node onto another, a note box, the picture, the floating board's name.
    await drag(page, await at('A1'), 0, 160);
    await drag(page, await at('note:List'), 120, 40);
    await drag(page, await at('note:List', 'grip'), 90, -30);
    await drag(page, await centre(page.locator('[data-local-board] .fk-bar').first()), 60, 60);
    await m(() => map.look(-950, -150, 0.5));
    await unchanged('drags');
    // The board and the Sprint box: tick, carry, double-click.
    const card = page.locator('[data-local-board] [data-task="t2"]');
    await drag(page, await centre(card), 260, 0);
    await card.dblclick();
    await page.locator('[data-local-board] .fk-tick').first().click({ force: true });
    const scard = page.locator('.fsb [data-scard="b"]');
    await drag(page, await centre(scard), 260, 0);
    await scard.dblclick();
    await unchanged('cards');
    // Empty space.
    await page.mouse.dblclick(1150, 760);
    await page.keyboard.type('new words');
    // Something pasted and a file dropped, as the browser hands them over.
    await m(() => {
      const to = document.querySelector('.forma-view-only svg');
      const data = new DataTransfer();
      data.setData('text/plain', 'pasted words');
      data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'drop.png', { type: 'image/png' }));
      for (const target of [to, document.body]) target.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
      for (const type of ['dragenter', 'dragover', 'drop']) to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 400, dataTransfer: data }));
    });
    await unchanged('new note, paste and drop');
    // The Gantt (a bar carried) and the Daywheel box (not shared: days are not in the file).
    ok(await page.locator('.forma-not-shared').count() === 1 && await page.locator('.fdw').count() === 0, 'the Daywheel box is drawn as not shared');
    const bar = page.locator('[data-local-gantt="g"] [data-bar="g1"] .fg-tint');
    ok(await bar.isVisible(), 'the Gantt has a bar to take');
    await drag(page, await centre(bar), 90, 0);
    await unchanged('a Gantt bar carried');

    // The menus offer only what looks.
    const offered = [];
    for (const p of [await at('A1'), await at('note:List'), await centre(card), await centre(scard), { x: 1150, y: 760 }]) {
      await page.mouse.click(p.x, p.y, { button: 'right' });
      offered.push(...flat(await m(() => map.menu())));
      await page.keyboard.press('Escape');
    }
    ok(offered.length > 0 && offered.includes('Copy'), `menus still copy: ${JSON.stringify(offered)}`);
    same([...new Set(offered.filter((t) => CHANGING.test(t)))], [], 'no menu offers a change');
    same((await buttons(m)).filter((t) => CHANGING.test(t) || t === '⋯' || t === 'Display' || t === 'Pages' || t === '+'), [], 'no button offers a change');
    same(await page.locator('[data-forma$="handle"]:visible, .fk-resize:visible, .fsb-resize:visible').count(), 0, 'no handle is there to pull');
    await unchanged('menus');

    // What only looks still works: every card folded and found from a box's ⋯, a branch folded and opened, search.
    const pick = async (more, title) => { await more.click(); await m((t) => map.pick([t]), title); await page.waitForTimeout(450); };
    same(await page.locator('[data-local-board] [data-sub="s1"]:visible').count(), 1, 'a subtask is shown');
    await pick(page.locator('[data-local-board] [aria-label="More"]').first(), 'Collapse all subtasks');
    same(await page.locator('[data-local-board] [data-sub="s1"]:visible').count(), 0, 'the board folds every card');
    await unchanged('the board folded');
    await pick(page.locator('.fsb-more').first(), 'Find a card');
    ok(await page.locator('input[type="text"]:visible').count() > 0, 'a card is looked for in the Sprint box');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+ArrowUp'); // (no other file is read for the way up)
    ok((await m(() => map.notices())).some((n) => String(n).includes('Not shared')), 'the way up is not shared');
    await unchanged('the boxes\' own menus');
    const a = await at('A');
    await page.mouse.click(a.x, a.y);
    await page.keyboard.press('Control+/');
    await page.waitForTimeout(450);
    ok((await m(() => map.tree())).includes('A+'), 'a branch folds');
    await unchanged('folding');
    await page.keyboard.press('Control+/');
    await page.waitForTimeout(450);
    ok((await m(() => map.tree())).includes('A(A1,A2)'), 'and opens');
    await page.keyboard.press('Control+f');
    ok(await page.locator('.forma-dialog input').isVisible(), 'Ctrl+F searches');
    same(await page.locator('.forma-search-scope').count(), 0, 'this space only: no other files are offered');
    await page.close();
  });

  await part('look only: no touch changes the space (phone)', async () => {
    const { page, m, at } = await open(true);
    await build(m, [...makePng(160, 100, [30, 30, 200])]);
    const unchanged = await look(page, m, [-720, -200, 0.35]);
    const cdp = await page.context().newCDPSession(page).catch(() => null);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    /** A finger held on [p], then carried (Chromium only: WebKit has no way to hold a finger). */
    const holdAndCarry = async (p) => {
      if (!cdp) return;
      await touch('touchStart', p); await page.waitForTimeout(450);
      for (let i = 1; i <= 5; i++) await touch('touchMove', { x: p.x + 14 * i, y: p.y + 12 * i });
      await touch('touchEnd');
      await m(() => map.look(-720, -200, 0.35));
      await page.waitForTimeout(450);
    };
    /** Node [title] in the middle of the screen, large enough to press. */
    const near = async (title) => { await m((t) => map.lookAt(t, 1), title); await page.waitForTimeout(450); return at(title); };
    const tap = async (title) => { const p = await at(title); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(450); };
    await near('A1');

    await tap('A1'); await tap('A1');
    await unchanged('a Node tapped twice');
    same(await m(() => map.pills()), { topic: ['Copy', '⋮'], blank: null }, 'the menu of a Node copies and no more');
    await m(() => map.clickButton('⋮'));
    same([...new Set(flat(await m(() => map.menu())).filter((t) => CHANGING.test(t)))], [], '⋮ offers no change');
    const shut = async () => { await m(() => map.closeMenu()); await page.waitForTimeout(450); }; // (a menu just closed still takes taps)
    await shut();
    await holdAndCarry(await near('A1'));
    await shut();
    await holdAndCarry(await near('note:List'));
    await shut();
    await unchanged('held and carried');
    // A note: its page opens to be read; a tap on its text types nothing, its tick box does not turn.
    await near('note:List');
    await tap('note:List');
    await tap('note:List');
    ok(await page.locator('.fn-page').isVisible(), 'the note opens as a page');
    await page.locator('.fn-page .fn-box').first().tap();
    await page.locator('.fn-page .fn-note').first().tap();
    await unchanged('the note page');
    await page.locator('.fn-page [aria-label="Close"]:visible').first().tap();
    // Empty space twice: no menu to add something, no new note.
    await page.touchscreen.tap(200, 640); await page.waitForTimeout(80); await page.touchscreen.tap(200, 640);
    await unchanged('empty space tapped');
    // Cards: a tick, the text of a card (its menu).
    await near('Sprint 1');
    const tick = page.locator('.fsp-tick:visible').first();
    ok(await tick.count() === 1, 'the Sprint box has a card with a tick');
    await tick.tap({ force: true });
    await unchanged('a tick box');
    same((await buttons(m)).filter((t) => CHANGING.test(t) || t === '⋯' || t === 'Display' || t === 'Pages' || t === '+'), [], 'no button offers a change');
    await page.close();
  });
}
