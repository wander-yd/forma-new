// Show one branch only (docs/design/outline-view.md, O1; src/space/focus.ts, src/mapview/branchtabs.ts): the main-branch tabs
// and the path bar at the top of the space, "Show this branch only" and Ctrl+;, folding a branch to a level, and what is kept
// (the tab's own state, never the file). Real mouse, keys and touch in the real view.
export async function focusChecks({ part, open, ok, same }) {
  // (the other parts leave the tabs off, see open() in map.mjs)
  const ON = () => { try { localStorage.setItem('forma-branch-tabs', 'on'); } catch { /* none */ } };
  const titles = (items) => items.filter((i) => i !== '---').map((i) => (i.sub ? [i.title, titles(i.sub)] : i.title));
  const DEEP = [
    { id: 'w', title: 'W', kids: [{ id: 'wa', title: 'a', kids: [{ id: 'wa1', title: 'a1', kids: [{ id: 'wa1x', title: 'a1x' }] }, { id: 'wa2', title: 'a2' }] }, { id: 'wb', title: 'b' }, { id: 'wc', title: 'c', kids: [{ id: 'wc1', title: 'c1' }] }] },
    { id: 'h', title: 'H', kids: [{ id: 'h1', title: 'h1' }] },
  ];

  await part('show one branch only: tabs, path, menu, Ctrl+; (desktop)', async () => {
    const { page, m, at } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const drawn = () => m(() => map.drawnNames());
    const bar = () => m(() => map.branchBar());
    const click = async (words, kind = 'tab') => { const p = await m(([w, k]) => map.barPoint(w, k), [words, kind]); await page.mouse.click(p.x, p.y); await settle(); };
    const rightClick = async (p) => {
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
    };
    const menuOn = async (title) => { await rightClick(await at(title)); return titles(await m(() => map.menu())); };
    const state = () => m(() => map.tabState(1));
    const file = () => m(() => map.current());

    // The bar: All and each main branch; All is chosen; no path yet. It sits at the top, under nothing, full width.
    const b0 = await bar();
    same(b0.tabs, ['All', 'A', 'B', 'Floating'], 'tabs: All, then the main branches, then Floating (the space has a floating note)');
    same([b0.on, b0.path], ['All', []], 'all branches shown: All is chosen, no path');
    ok(b0.box.width > 800, 'the bar runs across the space');
    ok((await drawn()).includes('B') && (await drawn()).includes('A1'), 'everything is drawn');
    const whole = await file();

    // A tab with a real click: that branch alone. The central Node and the branch stay; the other branch and the floating note go.
    await click('A');
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'tab A: the central Node and A with what is under it');
    const b1 = await bar();
    same([b1.on, b1.path], ['A', ['Central', 'A']], 'A is chosen; the path is Central › A');
    same(await file(), whole, 'the file is not changed');
    same((await state()).formaFocus, 'a', 'the tab keeps it in its own state');
    same(await m(() => map.tabTitle(1)), 'Map · A', 'and the tab title says the branch');
    ok(await m(() => map.layoutSaves()) > 0, 'the layout is asked to save it');
    // The view went to what is shown: all of it is on screen.
    const rA1 = await m(() => map.rect('A2'));
    ok(rA1.left >= 0 && rA1.right <= 1200 && rA1.top >= 0 && rA1.bottom <= 800, 'the branch is in view');
    // The colour of a branch is the one it has among all: B is the second branch, A the first; here A shows alone.
    // The path: a step goes there, the first back to all.
    await click('B');
    same((await drawn()).sort(), ['B', 'Central'], 'tab B');
    same((await state()).formaFocus, 'b', 'the state follows');
    await click('Central', 'step');
    same([(await bar()).on, (await drawn()).length], ['All', 6], 'the first step of the path: all branches again (the floating note counts as one drawn Node)');
    ok(!('formaFocus' in (await state())), 'nothing is kept for all branches');
    // Back at all: where all was seen.
    // The menu: Show this branch only on a Node with children; the Node alone, and the same item goes back.
    const menuA = await menuOn('A');
    const has = (menu, t) => JSON.stringify(menu).includes(`"${t}"`);
    ok(has(menuA, 'Show this branch only') && has(menuA, 'Fold to level') && has(menuA, 'Unfold all'), `menu on A: ${JSON.stringify(menuA)}`);
    const icons = (await m(() => map.menu())).find((i) => i.title === 'Branch').sub.filter((i) => i !== '---' && !i.sub && /branch/.test(i.title)).map((i) => i.title);
    same(icons, ['Show this branch only']);
    await m(() => map.pick(['Branch', 'Show this branch only'])); await settle();
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'the menu shows A alone');
    same(await m(() => map.selected()), ['A'], 'and selects it');
    ok(JSON.stringify(await menuOn('A')).includes('"Show all branches"'), 'on that Node the menu goes back');
    await m(() => map.pick(['Branch', 'Show all branches'])); await settle();
    same((await drawn()).length, 6, 'all again');
    ok(!(await menuOn('A2')).includes('Show this branch only'), 'a Node with no children has no such item');
    await m(() => map.closeMenu()); await settle();
    ok(!(await menuOn('Central')).includes('Show this branch only'), 'nor the central Node while all is shown');
    await m(() => map.closeMenu()); await settle();

    // Ctrl+; as in XMind.
    await m(() => map.select(['A'])); await m(() => map.focus());
    await page.keyboard.press('Control+;'); await settle();
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'Ctrl+; shows the selected branch alone');
    await page.keyboard.press('Control+;'); await settle();
    same((await drawn()).length, 6, 'and again, all');

    // A branch folded in the file is shown open when it is chosen (the file keeps its fold).
    await m(() => map.select(['A'])); await m(() => map.focus());
    await page.keyboard.press('/'); await settle();
    same(await m(() => map.tree()), 'Central(A+(A1,A2),B) [note:Shopping/- eggs/- milk]', 'A is folded in the file');
    await click('A');
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'tab A on a folded branch: its Nodes show');
    same(await m(() => map.tree()), 'Central(A+(A1,A2),B) [note:Shopping/- eggs/- milk]', 'and the fold in the file is as it was');
    await click('All');
    await m(() => map.select(['A'])); await m(() => map.focus());
    await page.keyboard.press('/'); await settle();
    same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'A is open again');

    // A jump to a Node the look hides ends the look (it cannot be shown otherwise).
    await click('A');
    ok(await m(() => map.showTopic('B')), 'a jump to B');
    await settle();
    ok((await drawn()).includes('B'), 'B is drawn: the look ended');
    ok(!('formaFocus' in (await state())), 'and the tab no longer keeps it');
    // Arrow keys do not land on a Node out of sight.
    await click('A');
    await m(() => map.select(['A'])); await m(() => map.focus());
    await page.keyboard.press('ArrowDown'); await settle();
    same(await m(() => map.selected()), ['A'], 'Down from A: B is hidden, the selection stays');
    // A restored tab shows what it was saved with; a file the Node is not in shows all.
    await m(() => map.restoreTab(1, { file: 'Map.forma', formaFocus: 'a' }));
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'a saved tab shows its branch again');
    await m(() => map.restoreTab(1, { file: 'Map.forma', formaFocus: 'gone' }));
    same((await drawn()).length, 6, 'a Node the file no longer has: all branches');
    ok(!('formaFocus' in (await state())), 'and it is dropped from the state');
    await m(() => map.restoreTab(1, { file: 'Map.forma', formaFocus: 'a' }));
    await m(() => map.restoreTab(1, { file: 'Other.forma' }));
    ok(!('formaFocus' in (await state())), 'another file in the tab starts with all branches');
    await page.close();
  });

  await part('show one floating Node only, and a new note while looking at a branch (desktop)', async () => {
    const { page, m, at } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const drawn = () => m(() => map.drawnNames());
    const click = async (words) => { const p = await m(([w]) => map.barPoint(w, 'tab'), [words]); await page.mouse.click(p.x, p.y); await settle(); };
    const rightClick = async (p) => {
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
    };
    const state = () => m(() => map.tabState(1));
    const TREE = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]';

    // Right-click on the floating note: it can be looked at alone (floating Nodes are the normal case, not an extra).
    await rightClick(await at('note:Shopping'));
    ok(JSON.stringify(await m(() => map.menu())).includes('"Show this only"'), 'the menu on a floating note offers to show it alone');
    await m(() => map.pick(['Branch', 'Show this only'])); await settle();
    same((await drawn()).sort(), ['Central', 'note:Shopping'], 'the central Node and the note, no branch');
    ok(typeof (await state()).formaFocus === 'string', 'the tab keeps the look');
    same(await m(() => map.tree()), TREE, 'the file is not changed');
    await click('All');
    same((await drawn()).length, 6, 'All: everything again');
    // Ctrl+; on the selected note, and again to go back.
    await m(() => map.select(['note:Shopping'])); await m(() => map.focus());
    await page.keyboard.press('Control+;'); await settle();
    same((await drawn()).sort(), ['Central', 'note:Shopping'], 'Ctrl+; shows the selected floating note alone');
    await page.keyboard.press('Control+;'); await settle();
    same((await drawn()).length, 6, 'and again, all');

    // Looking at a branch, a double click on blank space makes a note: it is drawn, and the look stays (it used to be kicked back to All).
    await click('A');
    const focusA = (await state()).formaFocus;
    await page.mouse.dblclick(900, 600); await page.waitForTimeout(60);
    await page.keyboard.type('Call Sam');
    await page.keyboard.press('Escape'); await settle();
    same((await state()).formaFocus, focusA, 'the look at A stays');
    ok((await drawn()).includes('note:Call Sam'), 'the new note is drawn');
    ok(!(await drawn()).includes('B'), 'the other branch is still hidden');
    await click('All');
    ok((await drawn()).includes('note:Shopping') && (await drawn()).includes('note:Call Sam'), 'All shows both notes');
    await page.close();
  });

  await part('Floating tab: all floating objects, no branch (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const drawn = () => m(() => map.drawnNames());
    const bar = () => m(() => map.branchBar());
    const click = async (words) => { const p = await m(([w]) => map.barPoint(w, 'tab'), [words]); await page.mouse.click(p.x, p.y); await settle(); };
    const state = () => m(() => map.tabState(1));
    const TREE = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]';
    same((await bar()).tabs, ['All', 'A', 'B', 'Floating'], 'Floating is the last tab');
    await click('Floating');
    same((await drawn()).sort(), ['Central', 'note:Shopping'], 'the floating note and the central Node, no branch');
    const b = await bar();
    same([b.on, b.path], ['Floating', ['Central', 'Floating']], 'Floating is the chosen tab; the path is Central › Floating');
    same((await state()).formaFocus, '/floating', 'the tab keeps it in its own state');
    same(await m(() => map.tabTitle(1)), 'Map · Floating', 'the tab title says Floating');
    same(await m(() => map.tree()), TREE, 'the file is not changed');
    const r = await m(() => map.rect('note:Shopping'));
    ok(r.left >= 0 && r.right <= 1200 && r.top >= 0 && r.bottom <= 800, 'the note is in view');
    await click('A');
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'a branch tab leaves the Floating look');
    same(await m(() => map.tabTitle(1)), 'Map · A', 'and the title follows');
    await click('Floating');
    await click('All');
    same((await drawn()).length, 6, 'All: everything again');
    ok(!('formaFocus' in (await state())), 'nothing is kept for all');
    // A saved tab shows it again; the title with it.
    await m(() => map.restoreTab(1, { file: 'Map.forma', formaFocus: '/floating' }));
    same((await drawn()).sort(), ['Central', 'note:Shopping'], 'a saved tab shows the floating objects again');
    await page.close();
  });

  await part('Floating tab: a space with one branch, and with no floating object (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    // One branch and no floating object: nothing to choose, no bar (as before).
    await m(() => map.putTree('One.forma', [{ id: 'o', title: 'O', kids: [{ id: 'o1', title: 'o1' }] }]));
    await m(() => map.openPath('One.forma')); await settle();
    same(await m(() => map.branchBar()), null, 'one branch, nothing floating: no bar');
    // A floating note makes the bar show, with All and Floating.
    await page.mouse.dblclick(900, 600); await page.waitForTimeout(60);
    await page.keyboard.type('Call Sam');
    await page.keyboard.press('Escape'); await settle();
    const b = await m(() => map.branchBar());
    same(b?.tabs, ['All', 'O', 'Floating'], 'a floating note: the bar shows with Floating');
    await page.close();
  });

  await part('Floating tab (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const b0 = await m(() => map.branchBar());
    ok(b0.tabs.includes('Floating') && b0.tabHeight >= 44, `a 44 px Floating tab: ${JSON.stringify(b0.tabs)} ${b0.tabHeight}`);
    const p = await m(() => map.barPoint('Floating', 'tab'));
    ok(p.x > 0 && p.x < 1000, `the tab is on screen: ${p.x}`);
    await page.touchscreen.tap(p.x, p.y); await settle();
    same((await m(() => map.drawnNames())).sort(), ['Central', 'note:Shopping'], 'a tap on Floating shows the floating objects');
    same((await m(() => map.branchBar())).on, 'Floating');
    await page.close();
  });

  await part('many branches on a phone: the tab row scrolls and the chosen tab is always in sight', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const BRANCHES = ['Life', 'Work', 'Health', 'Money', 'Travel', 'Reading', 'Projects', 'Family'].map((t) => ({ id: t.toLowerCase(), title: t, kids: [{ id: t.toLowerCase() + '1', title: t + ' 1' }] }));
    await m((d) => map.putTree('Many.forma', d), BRANCHES);
    await m(() => map.openPath('Many.forma')); await settle();
    await m(() => map.addFloating([{ id: 'fl', title: 'Float', position: { x: 900, y: 900 } }]));
    await settle();
    const tap = async (words) => { await m((w) => { const b = [...document.querySelectorAll('.fn-ftab')].find((x) => x.textContent === w); const row = b.parentElement, r = b.getBoundingClientRect(), q = row.getBoundingClientRect(); if (r.left < q.left || r.right > q.right) row.scrollLeft += r.left < q.left ? r.left - q.left : r.right - q.right; }, words); const p = await m((w) => map.barPoint(w, 'tab'), words); await page.touchscreen.tap(p.x, p.y); await settle(); };
    const inSight = (s) => !!s.on && s.on.left >= 0 && s.on.right <= s.width;
    const s0 = await m(() => map.barScroll());
    ok(s0.overflow, `the tabs do not fit: the row scrolls (${JSON.stringify(s0)})`);
    const row = await m(() => { const r = document.querySelector('.fn-ftabs-row').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const cdp = await page.context().newCDPSession(page);
    const pt = (x) => [{ x, y: row.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(row.x + 150) });
    for (let x = row.x + 150; x >= row.x - 150; x -= 30) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle();
    ok((await m(() => map.barScroll())).scroll > 0, 'a swipe along the row scrolls it');
    await tap('Floating');
    ok(inSight(await m(() => map.barScroll())), `Floating is in sight after a tap: ${JSON.stringify(await m(() => map.barScroll()))}`);
    await tap('All');
    ok(inSight(await m(() => map.barScroll())), `All is in sight after a tap: ${JSON.stringify(await m(() => map.barScroll()))}`);
    await page.close();
  });

  await part('fold a branch to a level and unfold all (desktop)', async () => {
    const { page, m, at } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    await m((d) => map.putTree('Deep.forma', d), DEEP);
    await m(() => map.openPath('Deep.forma'));
    await settle();
    const rightClick = async (p) => {
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
    };
    const run = async (title, path) => { await rightClick(await at(title)); await m((p) => map.pick(p), path); await settle(); };
    const tree = () => m(() => map.tree());
    same(await tree(), 'Top(W(a(a1(a1x),a2),b,c(c1)),H(h1))', 'the start');
    const items = titles(await (async () => { await rightClick(await at('W')); return m(() => map.menu()); })());
    ok(JSON.stringify(items).includes('["Fold to level",["Level 1","Level 2","Level 3"]]') && JSON.stringify(items).includes('"Unfold all"'), `menu: ${JSON.stringify(items)}`);
    await m(() => map.closeMenu()); await settle();
    await run('W', ['Branch', 'Fold to level', 'Level 1']);
    same(await tree(), 'Top(W(a+(a1(a1x),a2),b,c+(c1)),H(h1))', 'Level 1: the children of W show, the ones with children fold');
    await run('W', ['Branch', 'Fold to level', 'Level 2']);
    same(await tree(), 'Top(W(a(a1+(a1x),a2),b,c(c1)),H(h1))', 'Level 2: a and c open, a1 folds');
    await m(() => map.undo());
    same(await tree(), 'Top(W(a+(a1(a1x),a2),b,c+(c1)),H(h1))', 'one undo step goes back to Level 1');
    await run('W', ['Branch', 'Unfold all']);
    same(await tree(), 'Top(W(a(a1(a1x),a2),b,c(c1)),H(h1))', 'Unfold all');
    // From the central Node: every branch to level 1.
    await run('Top', ['Branch', 'Fold to level', 'Level 1']);
    same(await tree(), 'Top(W+(a(a1(a1x),a2),b,c(c1)),H+(h1))', 'from the central Node, Level 1 folds the main branches');
    await page.close();
  });

  await part('show one branch only: tabs and path (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const tap = async (words, kind = 'tab') => { const p = await m(([w, k]) => map.barPoint(w, k), [words, kind]); await page.touchscreen.tap(p.x, p.y); await settle(); };
    const drawn = () => m(() => map.drawnNames());
    const b0 = await m(() => map.branchBar());
    same(b0?.tabs, ['All', 'A', 'B', 'Floating'], 'the phone has the tabs too');
    ok(b0.tabHeight >= 44, `a tab is 44 px high: ${b0.tabHeight}`);
    ok(b0.box.top >= 44 && b0.box.left + b0.box.width <= 1000, 'under the round buttons, not over them');
    await tap('A');
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'a tap on a tab shows that branch');
    const b1 = await m(() => map.branchBar());
    same(b1.path, ['Central', 'A']);
    ok(b1.box.height > b0.box.height, 'the path is a second row under the tabs');
    ok((await m(() => map.tabState(1))).formaFocus === 'a', 'kept in the tab state');
    await tap('Central', 'step');
    same((await drawn()).length, 6, 'the first step of the path: all again');
    await page.close();
  });
}
