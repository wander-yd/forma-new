// A Forma space as a page (docs/design/page-space.md, PG1), driven with the real mouse, keyboard and touch: the title
// at the top left with the file's name in grey and the date, the page opening there at 100%, typing the title, Tab and
// Enter on it adding nothing, its own small menu, Back to top, a Node dropped on the title floating; and an old map
// opening exactly as before (fitted, not written).
export async function pageSpaceChecks({ part, open, ok, same }) {
  const near = (a, b, d = 2) => Math.abs(a - b) <= d;

  await part('page: a new page opens at its title (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450); // past the double-click time and the menu's tap guard
    await m(() => map.putPage('Plans/Untitled 3.forma', '', [{ id: 'n1', title: 'N1', x: 120, y: 200 }, { id: 'n2', title: 'N2', x: -200, y: 420 }, { id: 'n3', title: 'N3', x: 2400, y: 2600 }]));
    await m(() => map.openPath('Plans/Untitled 3.forma'));
    await settle();
    // The format bar floats over the top of the space: the title is just below it.
    const bar = await m(() => document.querySelector('.fn-top').getBoundingClientRect().bottom);
    const vp = await m(() => map.viewport());
    same([vp.tx, vp.ty, vp.scale], [48, bar + 32, 1], 'it opens with the title at the top left, below the format bar, at 100%');
    let t = await m(() => map.pageTitle());
    ok(!!t, 'the title is drawn');
    same([t.words, t.grey], ['Untitled 3', true], 'an empty title shows the file name in grey');
    ok(t.date.includes('2026'), `the date it was made is under the line (${t.date})`);
    same(await m(() => map.recentreLabel()), 'Back to top', 'Recentre is Back to top on a page');
    same(await m(() => map.tabTitle(1)), 'Untitled 3', 'the tab is the file name only');
    const n1 = await m(() => map.laidOut('N1'));
    ok(near(n1.left + (n1.right - n1.left) / 2, 48 + 120) && near(n1.top + (n1.bottom - n1.top) / 2, bar + 32 + 200), `a Node sits at its place, measured from the title's top-left corner (${JSON.stringify(n1)})`);

    // Click the title and type: the text box over it, Enter ends it and saves the title.
    const title = { x: t.box.left + 30, y: (t.box.top + t.box.bottom) / 2 };
    await page.mouse.click(title.x, title.y);
    await settle();
    same(await m(() => map.selected()), [''], 'a click selects the title');
    const tree = await m(() => map.pageTree());
    await m(() => map.focus());
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await settle();
    same(await m(() => map.pageTree()), tree, 'Tab and Enter on the title add nothing');
    await page.keyboard.press('F2');
    await settle();
    same(await m(() => map.editing()), '', 'F2 opens the title in the text box (plain words)');
    ok(await m(() => map.noteEditorOpen()) === false, 'not the note editor');
    await page.keyboard.type('Design 2.0');
    await page.keyboard.press('Enter');
    await settle();
    same(await m(() => map.rootTitle()), 'Design 2.0', 'Enter saves the title');
    same(await m(() => map.editing()), null, 'and ends the typing');
    t = await m(() => map.pageTitle());
    same([t.words, t.grey], ['Design 2.0', false], 'the title is drawn in its words');
    same(await m(() => map.pageTree()), tree, 'typing the title made no Node');

    // Right-click on the title: Rename and Copy link only.
    await page.mouse.move(title.x, title.y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [title.x, title.y]);
    same((await m(() => map.menu())).map((i) => i.title), ['Rename', 'Copy link'], 'the title\'s menu');
    await m(() => map.closeMenu());

    // A Node dragged onto the title floats there (the title takes no child).
    const from = await m(() => map.point('N1'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y - 40, { steps: 4 });
    await page.mouse.move(title.x + 60, title.y, { steps: 8 });
    await page.mouse.up();
    await settle();
    const after = JSON.parse(await m(() => map.pageTree()));
    same(after.attached, [], 'the title has no child after the drop');
    ok(after.detached.some(([name]) => name === 'N1'), 'N1 still floats on the page');

    // Back to top, from far away.
    await m(() => map.centreAt(2000, 2000, 0.5));
    await m(() => map.clickButton('Back to top'));
    await settle();
    const back = await m(() => map.viewport());
    ok(near(back.scale, 1) && near(back.tx, 48) && near(back.ty, bar + 32), `Back to top: the title at the top left, 100% (${JSON.stringify(back)})`);

    // Show this only on a Node far down the page: the view goes to that Node, not back to the title.
    await m(() => map.select(['N3'])); await m(() => map.focus());
    await page.keyboard.press('Control+;'); await settle();
    same((await m(() => map.drawnNames())).sort(), ['Design 2.0', 'N3'], 'only the title and N3 are shown');
    const looked = await m(() => map.viewport());
    ok(looked.scale < 0.9, `what is shown is fitted, as on a mind map, not the title at 100% (${JSON.stringify(looked)})`);
    const n3 = await m(() => map.point('N3'));
    const size = await m(() => ({ w: innerWidth, h: innerHeight }));
    ok(n3.x > 0 && n3.x < size.w && n3.y > 0 && n3.y < size.h, `Show this only brings the far Node into view (${JSON.stringify(n3)})`);
    await page.keyboard.press('Control+;'); await settle();
    await page.close();
  });

  await part('page: a new page opens at its title (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Trip.forma', 'Trip', [{ id: 'n1', title: 'Pack', x: 100, y: 160 }]));
    await m(() => map.openPath('Trip.forma'));
    await settle();
    const vp = await m(() => map.viewport());
    same([vp.tx, vp.ty, vp.scale], [16, 16, 1], 'a phone opens a page at its top left, at 100%');
    const t = await m(() => map.pageTitle());
    same([t.words, t.grey], ['Trip', false], 'the title');
    ok(t.date.includes('2026'), 'with its date');
    // A tap on the title selects it; its dark menu offers Rename, not Cut or Delete.
    await page.touchscreen.tap(t.box.left + 20, (t.box.top + t.box.bottom) / 2);
    await settle();
    same(await m(() => map.selected()), ['Trip'], 'a tap selects the title');
    same(await m(() => map.addBar()), [false, false], 'the round + and child buttons are off on the title');
    await page.close();
  });

  // The page title and the file name are the same, both ways (PG2): typing the title renames the file (even one named by
  // hand), with the characters a file cannot take cleaned out of the name only; renaming the file in the file list
  // changes the title.
  await part('page: title and file name stay the same (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Mine.forma', 'Trip', [{ id: 'n1', title: 'Pack', x: 100, y: 160 }]));
    await m(() => map.openPath('Mine.forma'));
    await settle();
    const t = await m(() => map.pageTitle());
    await page.mouse.click(t.box.left + 20, (t.box.top + t.box.bottom) / 2);
    await settle();
    await m(() => map.focus());
    await page.keyboard.press('F2');
    await settle();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Rome/Plan');
    await page.keyboard.press('Enter');
    await settle();
    await m(() => map.settled());
    same([...await m(() => map.filesNamed('Rome')), ...await m(() => map.filesNamed('Mine'))], ['Rome Plan.forma'], 'the file takes the title, cleaned');
    same(await m(() => map.rootTitle()), 'Rome/Plan', 'the title keeps what was typed');
    await m(() => map.renameFileTo('Rome Plan.forma', 'Holiday.forma'));
    await m(() => map.settled());
    await settle();
    same(await m(() => map.rootTitle()), 'Holiday', 'renaming the file changes the title');
    same((await m(() => map.pageTitle())).words, 'Holiday', 'and it is drawn');
    same((await m(() => map.fileTitles('Holiday.forma')))[0], 'Holiday', 'and saved');
    same([...await m(() => map.filesNamed('Holiday')), ...await m(() => map.filesNamed('Rome'))], ['Holiday.forma'], 'no rename back');
    await page.close();
  });

  // PG3 (design section 3, rows 6, 11-13): the tabs, the path bar, the outline, the minimap and the tab's name know the page:
  // no central Node, no Floating tab, ⌂ is the first step and the page's title the first row.
  await part('page: tabs, path bar, outline and minimap know the page (desktop)', async () => {
    const ON = () => { try { localStorage.setItem('forma-branch-tabs', 'on'); localStorage.setItem('forma-minimap', 'on'); } catch { /* none */ } };
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    await m(() => map.putPage('Trip.forma', 'Trip', [
      { id: 'plan', title: 'plan', x: 100, y: 500, kids: [{ id: 'p1', title: 'p1' }] },
      { id: 'days', title: 'days', x: 100, y: 200, kids: [{ id: 'd1', title: 'd1', kids: [{ id: 'd1x', title: 'd1x' }] }, { id: 'd2', title: 'd2' }] },
      { id: 'memo', title: 'memo', x: 100, y: 800 },
      { id: 'far', title: 'far', x: 3000, y: 2600 },
    ]));
    await m(() => map.openPath('Trip.forma'));
    await settle();
    let bar = await m(() => map.branchBar());
    same(bar.levels, ['days', 'plan', 'memo', 'far'], 'the level row lists the Nodes on the page, top first: no Floating, no All');
    same(bar.path, ['⌂'], '⌂ is the page: the path starts there');
    same(await m(() => map.tabTitle(1)), 'Trip', 'the tab is the file name');

    // A tab shows that Node alone, and the path starts with the page.
    await click(await m(() => map.barPoint('plan', 'level')));
    same((await m(() => map.drawnNames())).sort(), ['Trip', 'p1', 'plan'], 'plan is shown alone, under the page title');
    let ui = await m(() => map.pathUi());
    same(ui.steps.map((s) => s.label), ['⌂', 'plan'], 'the path: ⌂, then plan (no Floating step)');
    same(await m(() => map.tabTitle(1)), 'Trip', 'the tab name takes no branch');
    // The › after the page lists what is on it, top first.
    await click(ui.steps[0].drop);
    const list = await m(() => map.pathMenu());
    same(list.items.map((i) => [i.label, i.detail, i.current]), [['days', '2', false], ['plan', '1', true], ['memo', '', false], ['far', '', false]], 'after the page: what is on it');
    await click(list.items[0]);
    same((await m(() => map.drawnNames())).sort(), ['Trip', 'd1', 'd1x', 'd2', 'days'].sort(), 'a choice shows that Node');
    // Up goes to all, not to a Floating look.
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    const all = await m(() => map.drawnNames());
    ok(all.includes('days') && all.includes('plan') && all.includes('memo'), 'up from a Node on the page shows the whole page');
    same((await m(() => map.branchBar())).path, ['⌂'], '⌂ alone again');

    // The outline: the title, then the things on the page, no Floating group.
    await m(() => map.outlineOpen()); await settle();
    const rows = await m(() => map.outlineRows());
    same(rows.map((r) => [r.text, r.level, r.kind]), [['Trip', 1, 'page'], ['days', 2, 'node'], ['d1', 3, 'node'], ['d2', 3, 'node'], ['plan', 2, 'node'], ['p1', 3, 'node'], ['memo', 2, 'node'], ['far', 2, 'node']], 'the outline starts with the page, what is on it follows, top to bottom');
    // A click on the title goes to the top of the page.
    await m(() => map.centreAt(2800, 2500, 0.6));
    await settle();
    // The minimap draws the page (its title is a line, the Nodes are boxes) while the view is away from most of it.
    const mini = await m(() => map.minimap());
    ok(mini && mini.shown && mini.inked, 'the minimap shows the page');
    await click(await m(() => map.outlinePoint('Trip')));
    const top = await m(() => map.viewport());
    ok(top.tx > 0 && top.ty > 0, `the title row goes to the title (${JSON.stringify(top)})`);
    await m(() => map.outlineClose());

    // Shift+1 shows the whole page, the title included.
    await m(() => map.focus());
    await page.keyboard.press('Shift+Digit1'); await settle();
    const fit = await m(() => map.viewport());
    ok(fit.scale < 1, `Shift+1 fits the whole page (${JSON.stringify(fit)})`);
    const t = await m(() => map.pageTitle());
    ok(t && t.box.left >= 0 && t.box.top >= 0, 'the title is in view');
    await page.close();
  });

  // PG3b (design section 3, rows 14, 18): quick capture and Move to… know the page: its title is no branch, and Inbox is a
  // Node standing on the page, under what is there.
  await part('page: quick capture and the branch list know the page (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(300);
    await m(() => map.putPage('Trip.forma', 'Trip', [
      { id: 'days', title: 'Days', x: 200, y: 200, kids: [{ id: 'd1', title: 'Airport' }, { id: 'd2', title: 'Hotel' }] },
      { id: 'memo', title: 'Memo', x: 600, y: 320 },
    ]));
    await m(() => map.openPath('Trip.forma'));
    await settle();
    const panel = () => m(() => map.capturePanel());
    await m(() => map.openCapture());
    await settle();
    same((await panel()).chip, 'Inbox', 'it starts on Inbox');
    await page.keyboard.type('Milk #tr');
    same((await panel()).rows, [], 'the page\'s title is no branch to pick');
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.type('ho');
    same((await panel()).rows, ['HotelDays › Hotel'], 'a branch\'s path has no title in front');
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    await page.keyboard.press('Control+Enter');
    await settle();
    same((await panel()).open, false, 'Save closes the panel');
    const tree = JSON.parse(await m(() => map.pageTree()));
    same(tree.attached, [], 'nothing hangs on the title');
    same(tree.detached.map(([name]) => name), ['Days', 'Memo', 'Inbox'], 'Inbox stands on the page');
    same(tree.detached[2][1], ['Milk'], 'with the capture in it');
    const inbox = await m(() => map.laidOut('Inbox'));
    const days = await m(() => map.laidOut('Days')), memo = await m(() => map.laidOut('Memo'));
    ok(inbox.top >= Math.max(days.bottom, memo.bottom) - 1, `Inbox is under what is there (${JSON.stringify({ inbox, days, memo })})`);
    ok(inbox.left <= Math.min(days.left, memo.left) + 60, 'at its left');
    // The notice's Undo takes the capture and the Inbox it made away.
    ok(await m(() => map.undoCapture()), 'Undo takes it out');
    same(JSON.parse(await m(() => map.pageTree())).detached.map(([name]) => name), ['Days', 'Memo'], 'and the Inbox with it');
    await page.close();
  });

  // PG3b (design section 3, row 15): a Sprint box's rows by area are the Nodes standing on a page, top first; a note box is Other.
  await part('page: a Sprint box has its rows by Node on the page (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Trip.forma', 'Trip', [
      { id: 'plan', title: 'Plan', x: 200, y: 500, kids: [{ id: 'p1', title: 'Book flights' }] },
      { id: 'days', title: 'Days', x: 200, y: 200, kids: [{ id: 'd1', title: 'Airport' }, { id: 'd2', title: 'Hotel' }] },
    ]));
    await m(() => map.openPath('Trip.forma'));
    await settle();
    await m(() => map.setMaster(true, 'Trip.forma'));
    try {
      await m(() => { map.makeSprint(['Airport', 'Book flights']); map.command('show-sprint'); });
      await settle();
      const box = page.locator('.fsb');
      same(await box.count(), 1, 'the Sprint is a box on the page');
      same(await box.locator('[data-scard]').count(), 2, 'with its two cards');
      await box.locator('.fsb-display').click(); await settle();
      await box.locator('.fk-display .fk-choice').filter({ has: page.locator('.fk-choicename', { hasText: /^Lanes$/ }) }).getByRole('button', { name: 'By area', exact: true }).click();
      await settle();
      same(await box.locator('.fsb-row').evaluateAll((r) => r.map((x) => x.dataset.area)), ['days', 'plan'], 'a row for each Node on the page that has cards, top first');
      same(await box.locator('.fsb-lanename').allTextContents(), ['Days', 'Plan'], 'named by them, not by a main branch');
      same(await box.locator('.fsb-row[data-area=days] [data-column=backlog] [data-scard]').count(), 1, 'the card is in its Node\'s row');
    } finally {
      await m(() => map.setMaster(false));
    }
    await page.close();
  });

  // A page stops at its top and left like OneNote's (the view cannot go further up or left than its top-left corner); right and
  // down are free, and a mind map is as free as before.
  await part('page: the view stops at the top and left edge (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Edge.forma', 'Edge', [{ id: 'n1', title: 'N1', x: 120, y: 200 }, { id: 'n3', title: 'N3', x: 2400, y: 2600 }]));
    await m(() => map.openPath('Edge.forma'));
    await settle();
    const top = await m(() => map.viewport());
    const size = await m(() => ({ w: innerWidth, h: innerHeight }));
    await page.mouse.move(size.w / 2, size.h / 2);
    await page.mouse.wheel(-4000, -4000); // the view goes up and left: the page would slide right and down
    await settle();
    same(await m(() => map.viewport()), top, 'a wheel up and left past the top left stays on the edge');
    await page.mouse.wheel(600, 500);
    await settle();
    let vp = await m(() => map.viewport());
    ok(vp.tx === top.tx - 600 && vp.ty === top.ty - 500, `right and down are free (${JSON.stringify(vp)})`);
    await page.mouse.wheel(-5000, -5000);
    await settle();
    same(await m(() => map.viewport()), top, 'and back up and left it stops at the edge again, no sticking');
    // The right and the bottom end past the last thing by the setting's extra space (Medium by default: a quarter of the view,
    // one Node width at least): the farthest Node stops that far in from the view's left and top edge.
    await page.mouse.wheel(30000, 30000);
    await settle();
    const n3 = await m(() => map.laidOut('N3'));
    const sz = await m(() => ({ w: document.querySelector('.fn-top').parentElement.clientWidth, h: document.querySelector('.fn-top').parentElement.clientHeight }));
    const keep = (len) => len - Math.min(len, Math.max(len / 4, 240));
    ok(near(n3.right, keep(sz.w), 8) && near(n3.bottom, keep(sz.h), 8), `the last Node goes in to a quarter of the view from the left and top, and no further (${JSON.stringify(n3)} of ${JSON.stringify(sz)})`);
    await page.mouse.wheel(-30000, -30000);
    await settle();
    // Zoomed out, the corner still stops at its margin.
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 600);
    await page.keyboard.up('Control');
    await settle();
    await page.mouse.wheel(-5000, -5000);
    await settle();
    vp = await m(() => map.viewport());
    ok(vp.scale < 1 && near(vp.tx, top.tx, 1) && near(vp.ty, top.ty, 1), `zoomed out, the page's corner is still at its margin (${JSON.stringify(vp)})`);
    await page.close();

    const mm = await open(false);
    await mm.m(() => map.putTree('Free.forma', [{ id: 'a', title: 'A', kids: [{ id: 'a1' }] }, { id: 'b', title: 'B' }]));
    await mm.m(() => map.openPath('Free.forma'));
    await mm.page.waitForTimeout(450);
    const before = await mm.m(() => map.viewport());
    await mm.page.mouse.move(size.w / 2, size.h / 2);
    await mm.page.mouse.wheel(-4000, -4000);
    await mm.page.waitForTimeout(450);
    const after = await mm.m(() => map.viewport());
    ok(after.tx > before.tx + 1000 && after.ty > before.ty + 1000, `a mind map still goes anywhere (${JSON.stringify(before)} -> ${JSON.stringify(after)})`);
    await mm.page.close();
  });

  // Thin scroll bars, right and bottom, show where the view is on a page: shown while it moves, faded when idle, the thumb
  // dragged with the mouse. A mind map has none; a phone's never take a touch.
  await part('page: scroll bars show where the view is (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Bars.forma', 'Bars', [{ id: 'n1', title: 'N1', x: 120, y: 200 }, { id: 'n3', title: 'N3', x: 2400, y: 2600 }]));
    await m(() => map.putTree('Plain.forma', [{ id: 'a', title: 'A', kids: [{ id: 'a1' }] }, { id: 'b', title: 'B' }]));
    await m(() => map.openPath('Bars.forma'));
    await settle();
    const bars = () => m(() => {
      const rect = (sel) => { const e = document.querySelector(sel); if (!e || getComputedStyle(e.parentElement).display === 'none') return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, on: e.parentElement.classList.contains('fn-scroll-on'), events: getComputedStyle(e).pointerEvents }; };
      return { h: rect('.fn-scroll-h .fn-scroll-thumb'), v: rect('.fn-scroll-v .fn-scroll-thumb') };
    });
    const size = await m(() => ({ w: innerWidth, h: innerHeight }));
    await page.mouse.move(size.w / 2, size.h / 2);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(100);
    let b = await bars();
    ok(b.v && b.v.on && b.h && b.h.on, `both bars show while the view moves (${JSON.stringify(b)})`);
    ok(b.v.h < size.h * 0.6 && b.v.events === 'auto', 'the thumb is a part of its track, and a mouse can take it');
    // Drag the thumb down with the real mouse: the page goes up by more (the page is longer than the track).
    const vp0 = await m(() => map.viewport());
    const grab = { x: b.v.x + b.v.w / 2, y: b.v.y + b.v.h / 2 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x, grab.y + 60, { steps: 6 });
    await page.mouse.up();
    const vp1 = await m(() => map.viewport());
    ok(vp1.ty < vp0.ty - 100, `dragging the thumb down 60 px moves the page up (${vp0.ty} -> ${vp1.ty})`);
    const after = await bars();
    ok(after.v.y > b.v.y + 40, 'and the thumb follows the pointer');
    // Idle: they fade; the mouse moving brings them back.
    ok((await bars()).v.on, 'a thumb under the mouse stays');
    await page.mouse.move(size.w / 2, size.h / 2, { steps: 3 });
    await page.waitForFunction(() => !document.querySelector('.fn-scroll-v').classList.contains('fn-scroll-on'), null, { timeout: 4000 });
    b = await bars();
    ok(!b.v.on && b.v.events === 'none', 'idle, the mouse off the thumb: the bars have faded and take no click');
    await page.mouse.move(size.w / 3, size.h / 3, { steps: 2 });
    ok((await bars()).v.on, 'a moving mouse shows the bars again');
    // A mind map has none.
    await m(() => map.openPath('Plain.forma'));
    await settle();
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(100);
    b = await bars();
    ok(!b.v && !b.h, `a mind map has no scroll bars (${JSON.stringify(b)})`);
    await page.close();
  });

  await part('page: scroll bars never take a touch (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Bars.forma', 'Bars', [{ id: 'n1', title: 'N1', x: 120, y: 200 }, { id: 'n3', title: 'N3', x: 1400, y: 2600 }]));
    await m(() => map.openPath('Bars.forma'));
    await settle();
    const size = await m(() => ({ w: innerWidth, h: innerHeight }));
    await page.mouse.move(size.w / 2, size.h / 2);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(100);
    const b = await m(() => {
      const e = document.querySelector('.fn-scroll-v .fn-scroll-thumb');
      return { on: e.parentElement.classList.contains('fn-scroll-on'), events: getComputedStyle(e).pointerEvents };
    });
    same(b, { on: true, events: 'none' }, 'the bar shows while the view moves, and a finger goes through it');
    await page.close();
  });

  await part('page: an old map opens as before (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putTree('Old.forma', [{ id: 'a', title: 'A', kids: [{ id: 'a1' }] }, { id: 'b', title: 'B' }]));
    const before = await m(() => map.fileText('Old.forma'));
    const writes = await m(() => map.writes());
    await m(() => map.openPath('Old.forma'));
    await settle();
    await m(() => map.settled());
    same(await m(() => map.pageTitle()), null, 'no page title on a mind map');
    same(await m(() => map.recentreLabel()), 'Recentre', 'Recentre stays');
    const vp = await m(() => map.viewport());
    ok(!(vp.tx === 48 && vp.ty === 32 && vp.scale === 1), 'it opens fitted, as before');
    same(await m(() => map.writes()), writes, 'opening wrote nothing');
    ok((await m(() => map.fileText('Old.forma'))) === before, 'the file is byte for byte the same');
    await page.close();
  });

  // Branches on both sides of a floating Node (PG4a): a child let go on the left of its Node stays there; Balance both
  // sides splits them by themselves, and turning it off puts each back where it was put.
  await part('page: a floating Node has branches on both sides (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Sides.forma', 'Sides', [
      { id: 'trip', title: 'Trip', x: 520, y: 260, kids: [{ id: 'k1', title: 'Pack' }, { id: 'k2', title: 'Book' }, { id: 'k3', title: 'Visa' }] },
      { id: 'free', title: 'Hotel', x: 120, y: 520 },
    ]));
    await m(() => map.openPath('Sides.forma'));
    await settle();
    let trip = await m(() => map.laidOut('Trip'));
    const from = await m(() => map.point('Hotel'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y - 30, { steps: 4 });
    await page.mouse.move(trip.left - 18, (trip.top + trip.bottom) / 2, { steps: 8 });
    await page.mouse.up();
    await settle();
    trip = await m(() => map.laidOut('Trip'));
    const hotel = await m(() => map.laidOut('Hotel'));
    ok(hotel.right <= trip.left, `let go left of Trip: Hotel hangs on its left (${JSON.stringify([hotel, trip])})`);
    same(await m(() => map.field('Hotel', 'formaAway')), 1, 'the file keeps that it is on the other side');
    ok((await m(() => map.laidOut('Pack'))).left >= trip.right, 'the others stay on the right');
    // Balance both sides from the menu: split by themselves (three on the right with one on the left is not balanced).
    await m(() => map.select(['Trip']));
    await m(([x, y]) => map.contextMenu(x, y), [trip.left + 10, trip.top + 5]);
    await m(() => map.pick(['Branch', 'Balance both sides']));
    await settle();
    same(await m(() => map.field('Trip', 'formaBalanced')), 1, 'the Node is balanced');
    const left = [];
    for (const t of ['Pack', 'Book', 'Visa', 'Hotel']) if ((await m((x) => map.laidOut(x), t)).right <= trip.left) left.push(t);
    same(left.length, 2, `two on each side (${left})`);
    // Off again: each back where it was put.
    await m(() => map.undo());
    await settle();
    same(await m(() => map.field('Trip', 'formaBalanced')), null, 'undo: not balanced');
    ok((await m(() => map.laidOut('Hotel'))).right <= trip.left && (await m(() => map.laidOut('Visa'))).left >= trip.right, 'Hotel back on the left, Visa on the right');
    await page.close();
  });

  await part('page: a floating Node has branches on both sides (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Sides.forma', 'Sides', [
      { id: 'trip', title: 'Trip', x: 200, y: 200, kids: [{ id: 'k1', title: 'Pack' }, { id: 'k2', title: 'Visa', extra: { formaAway: 1 } }] },
    ]));
    await m(() => map.openPath('Sides.forma'));
    await settle();
    const trip = await m(() => map.laidOut('Trip'));
    const visa = await m(() => map.laidOut('Visa'));
    ok(visa.right <= trip.left && (await m(() => map.laidOut('Pack'))).left >= trip.right, 'one on each side');
    await page.touchscreen.tap((visa.left + visa.right) / 2, (visa.top + visa.bottom) / 2);
    await settle();
    same(await m(() => map.selected()), ['Visa'], 'a tap on the one on the left selects it');
    await page.close();
  });

  // A mind map turned into a page and back (PG4b): the map stays as it looks, under the title; the right-click menu on
  // empty space and the command do it; one undo step each; nothing of the file's name changes.
  await part('page: turn a map into a page and back (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putTree('Life.forma', [{ id: 'a', title: 'Health', kids: [{ id: 'a1', title: 'Run' }] }, { id: 'b', title: 'Work' }, { id: 'c', title: 'Money' }, { id: 'd', title: 'Home' }]));
    await m(() => map.openPath('Life.forma'));
    await settle();
    await m(() => map.settled());
    const rootId = await m(() => map.rootId());
    const was = ['Top', 'Health', 'Work', 'Money', 'Home'];
    // Where each Node is in map units relative to the central Node: the view changes (fit, then 100%), so screen pixels are not compared.
    const gap = async () => {
      const vp = await m(() => map.viewport());
      const top = await m(() => map.laidOut('Top'));
      const r = {};
      for (const t of was) { const b = await m((x) => map.laidOut(x), t); r[t] = [(b.left - top.left) / vp.scale, (b.top - top.top) / vp.scale]; }
      return r;
    };
    const before = await gap();
    // right-click empty space: Turn into page
    const blank = { x: 1000, y: 300 };
    await m(([x, y]) => map.contextMenu(x, y), [blank.x, blank.y]);
    await settle();
    ok((await m(() => map.menu())).some((e) => e.title === 'Turn into page'), 'the menu on empty space offers Turn into page');
    await m(() => map.pick(['Turn into page']));
    await settle();
    await m(() => map.settled());
    const t = await m(() => map.pageTitle());
    ok(!!t, 'a page title is drawn');
    same(t.grey, true, 'the title is empty: the file name shows in grey (the file is not renamed)');
    same(await m(() => map.recentreLabel()), 'Back to top', 'it is a page: Recentre is Back to top');
    same(await m(() => map.rootId()), rootId, 'the page keeps the old root id');
    const after = await gap();
    // (The central Node is one level deeper on a page, so its words and the gaps are a little smaller: same sides, same order, not the same pixels.)
    const sameSides = (a, b) => was.slice(1).every((k) => Math.sign(a[k][0]) === Math.sign(b[k][0]) && Math.sign(a[k][1]) === Math.sign(b[k][1]));
    ok(sameSides(after, before), `every branch is on the side of the central Node it was on, in the same order (${JSON.stringify([before, after])})`);
    const top = await m(() => map.laidOut('Top'));
    const health = await m(() => map.laidOut('Health'));
    ok(Math.min(top.top, health.top) >= t.box.bottom - 1, 'the map is under the title, not on it');
    same(await m(() => map.field('Top', 'formaCentre')), 1, 'the central Node knows it was one');
    // Back to top still goes to the title; the menu offers the way back (and not Turn into page)
    await m(([x, y]) => map.contextMenu(x, y), [blank.x, blank.y]);
    await settle();
    const titles = (await m(() => map.menu())).map((e) => e.title);
    ok(titles.includes('Turn back into mind map') && !titles.includes('Turn into page'), `the menu offers the way back (${titles})`);
    await m(() => map.closeMenu());
    // one undo step: back to the mind map exactly
    await m(() => map.undo());
    await settle();
    same(await m(() => map.pageTitle()), null, 'undo: a mind map again');
    await m(() => map.redo());
    await settle();
    ok(!!(await m(() => map.pageTitle())), 'redo: a page again');
    // Turn back into mind map from the menu
    await m(([x, y]) => map.contextMenu(x, y), [blank.x, blank.y]);
    await settle();
    await m(() => map.pick(['Turn back into mind map']));
    await settle();
    await m(() => map.settled());
    same(await m(() => map.pageTitle()), null, 'a mind map again');
    same(await m(() => map.recentreLabel()), 'Recentre', 'Recentre is back');
    same(await m(() => map.rootId()), rootId);
    same(await m(() => map.field('Top', 'formaCentre')), null, 'the mark is gone');
    const back = await gap();
    for (const k of was) ok(near(back[k][0], before[k][0], 1.5) && near(back[k][1], before[k][1], 1.5), `${k} is where it was, relative to the central Node (${JSON.stringify([before[k], back[k]])})`);
    await page.close();
  });

  await part('page: turn a map into a page and back (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putTree('Life.forma', [{ id: 'a', title: 'Health' }, { id: 'b', title: 'Work' }]));
    await m(() => map.openPath('Life.forma'));
    await settle();
    await m(() => map.settled());
    await m(() => map.command('turn-into-page'));
    await settle();
    ok(!!(await m(() => map.pageTitle())), 'the command makes it a page');
    const work = await m(() => map.laidOut('Work'));
    await page.touchscreen.tap((work.left + work.right) / 2, (work.top + work.bottom) / 2);
    await settle();
    same(await m(() => map.selected()), ['Work'], 'a tap on a branch selects it');
    await m(() => map.command('turn-back-into-map'));
    await settle();
    same(await m(() => map.pageTitle()), null, 'the command turns it back');
    await page.close();
  });
}
