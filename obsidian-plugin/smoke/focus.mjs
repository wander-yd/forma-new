// Show one branch only (docs/design/outline-view.md, O1; src/space/focus.ts, src/mapview/branchtabs.ts): the top bar (⌂ › path
// and the level row, docs/design/top-bar-display.md TB1), "Show this branch only" and Ctrl+;, folding a branch to a level, and
// what is kept (the tab's own state, never the file). Real mouse, keys and touch in the real view.
export async function focusChecks({ part, open, ok, same }) {
  // (the other parts leave the bar off, see open() in map.mjs)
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
    const click = async (words, kind = 'level') => { const p = await m(([w, k]) => map.barPoint(w, k), [words, kind]); await page.mouse.click(p.x, p.y); await settle(); };
    const rightClick = async (p) => {
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
    };
    const menuOn = async (title) => { await rightClick(await at(title)); return titles(await m(() => map.menu())); };
    const state = () => m(() => map.tabState(1));
    const file = () => m(() => map.current());

    // The bar: ⌂ alone for the path, the level row (the main branches, then the floating note), Display. Full width.
    const b0 = await bar();
    same(b0.levels, ['A', 'B', 'Shopping'], 'level row: the main branches, then the floating note (no All, no Floating)');
    same(b0.path, ['⌂'], 'all shown: the path is ⌂ alone (no central Node step, no file above)');
    same(b0.display, { text: 'Display', off: false }, 'a Display button at the right (HD2 opens its panel)');
    ok(b0.box.width > 800, 'the bar runs across the space');
    ok((await drawn()).includes('B') && (await drawn()).includes('A1'), 'everything is drawn');
    const whole = await file();

    // A tab with a real click: that branch alone. The central Node and the branch stay; the other branch and the floating note go.
    await click('A');
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'tab A: the central Node and A with what is under it');
    const b1 = await bar();
    same([b1.path, b1.levels], [['⌂', 'A'], ['A1', 'A2']], 'the path is ⌂ › A and the level row lists what is inside A');
    same(await file(), whole, 'the file is not changed');
    same((await state()).formaFocus, 'a', 'the tab keeps it in its own state');
    same(await m(() => map.tabTitle(1)), 'Map · A', 'and the tab title says the branch');
    ok(await m(() => map.layoutSaves()) > 0, 'the layout is asked to save it');
    // The view went to what is shown: all of it is on screen.
    const rA1 = await m(() => map.rect('A2'));
    ok(rA1.left >= 0 && rA1.right <= 1200 && rA1.top >= 0 && rA1.bottom <= 800, 'the branch is in view');
    // The colour of a branch is the one it has among all: B is the second branch, A the first; here A shows alone.
    // The path: a step goes there, ⌂ back to all.
    await click('⌂', 'step');
    await click('B');
    same((await drawn()).sort(), ['B', 'Central'], 'tab B');
    same((await state()).formaFocus, 'b', 'the state follows');
    await click('⌂', 'step');
    same([(await bar()).path, (await drawn()).length], [['⌂'], 6], '⌂: all branches again (the floating note counts as one drawn Node)');
    ok(!('formaFocus' in (await state())), 'nothing is kept for all branches');
    // Back at all: where all was seen.
    // The menu: Show this branch only on a Node with children; the Node alone, and the same item goes back.
    const menuA = await menuOn('A');
    const has = (menu, t) => JSON.stringify(menu).includes(`"${t}"`);
    ok(has(menuA, 'Show this branch only') && has(menuA, 'Fold to level') && has(menuA, 'Unfold all'), `menu on A: ${JSON.stringify(menuA)}`);
    const icons = (await m(() => map.menuItem('Branch'))).sub.filter((i) => i !== '---' && !i.sub && /branch/.test(i.title)).map((i) => i.title);
    same(icons, ['Show this branch only']);
    await m(() => map.pick(['Branch', 'Show this branch only'])); await settle();
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'the menu shows A alone');
    same(await m(() => map.selected()), ['A'], 'and selects it');
    ok(JSON.stringify(await menuOn('A')).includes('"Show all branches"'), 'on that Node the menu goes back');
    await m(() => map.pick(['Branch', 'Show all branches'])); await settle();
    same((await drawn()).length, 6, 'all again');
    await menuOn('A2');
    same(await m(() => map.menuItem('Show this branch only')), null, 'a Node with no children has no such item');
    await m(() => map.closeMenu()); await settle();
    await menuOn('Central');
    same(await m(() => map.menuItem('Show this branch only')), null, 'nor the central Node while all is shown');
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
    await click('⌂', 'step');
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
    const click = async (words, kind = 'level') => { const p = await m(([w, k]) => map.barPoint(w, k), [words, kind]); await page.mouse.click(p.x, p.y); await settle(); };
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
    await click('⌂', 'step');
    same((await drawn()).length, 6, '⌂: everything again');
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
    await click('⌂', 'step');
    ok((await drawn()).includes('note:Shopping') && (await drawn()).includes('note:Call Sam'), '⌂ shows both notes');
    await page.close();
  });

  await part('a floating Node is a button of the level row, with no Floating step (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const drawn = () => m(() => map.drawnNames());
    const bar = () => m(() => map.branchBar());
    const click = async (words, kind = 'level') => { const p = await m(([w, k]) => map.barPoint(w, k), [words, kind]); await page.mouse.click(p.x, p.y); await settle(); };
    const state = () => m(() => map.tabState(1));
    const TREE = 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]';
    same((await bar()).levels, ['A', 'B', 'Shopping'], 'the floating note is the last button');
    await click('Shopping');
    same((await drawn()).sort(), ['Central', 'note:Shopping'], 'the floating note and the central Node, no branch');
    same((await bar()).path, ['⌂', 'Shopping'], 'the path is ⌂ › Shopping: no Floating step, it is at the level of the branches');
    ok(typeof (await state()).formaFocus === 'string', 'the tab keeps the look in its own state');
    same(await m(() => map.tree()), TREE, 'the file is not changed');
    const r = await m(() => map.rect('note:Shopping'));
    ok(r.left >= 0 && r.right <= 1200 && r.top >= 0 && r.bottom <= 800, 'the note is in view');
    // Its ▾ lists who else is at its level, itself marked; a choice goes there.
    const u = await m(() => map.pathUi());
    ok(u.steps[1].pull, 'the last step has a ▾');
    await page.mouse.click(u.steps[1].x, u.steps[1].y); await settle();
    const list = await m(() => map.pathMenu());
    same(list.items.map((i) => [i.label, i.current]), [['A', false], ['B', false], ['Shopping', true]], 'who else is at that level');
    await page.mouse.click(list.items[0].x, list.items[0].y); await settle();
    same((await drawn()).sort(), ['A', 'A1', 'A2', 'Central'], 'a choice shows that branch');
    await click('⌂', 'step');
    same((await drawn()).length, 6, '⌂: everything again');
    ok(!('formaFocus' in (await state())), 'nothing is kept for all');
    // A saved tab with the old look at all floating objects (a Floating tab of an older version) still opens.
    await m(() => map.restoreTab(1, { file: 'Map.forma', formaFocus: '/floating' }));
    same((await drawn()).sort(), ['Central', 'note:Shopping'], 'a saved Floating look shows the floating objects');
    same((await bar()).path, ['⌂', 'Floating'], 'with ⌂ › Floating for its path: a look that is on shows, and ⌂ goes back');
    await page.close();
  });

  await part('the bar with one branch and no floating object, then with a floating note (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    // One branch is something inside the file: the bar shows (⌂, the branch, Display).
    await m(() => map.putTree('One.forma', [{ id: 'o', title: 'O', kids: [{ id: 'o1', title: 'o1' }] }]));
    await m(() => map.openPath('One.forma')); await settle();
    same((await m(() => map.branchBar()))?.levels, ['O'], 'one branch: the bar shows with one button');
    // A floating note joins the level row.
    await page.mouse.dblclick(900, 600); await page.waitForTimeout(60);
    await page.keyboard.type('Call Sam');
    await page.keyboard.press('Escape'); await settle();
    same((await m(() => map.branchBar()))?.levels, ['O', 'Call Sam'], 'a floating note: its button after the branch');
    // An empty map has nothing inside: no bar.
    await m(() => map.putTree('Empty.forma', []));
    await m(() => map.openPath('Empty.forma')); await settle();
    same(await m(() => map.branchBar()), null, 'nothing inside: no bar');
    await page.close();
  });

  await part('the bar on a phone: ⌂, the path, ☰ in one 44 px row, no level row (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const b0 = await m(() => map.branchBar());
    same(b0?.path, ['⌂'], 'the phone path is ⌂ alone to start with');
    same(b0.display, { text: '☰', off: false }, 'a ☰ Display button at the right');
    same(b0.levels.length > 0 && b0.levelHeight, 0, 'the level row is not drawn on a phone (its last step opens the same list)');
    ok(b0.box.top >= 44 && b0.box.left + b0.box.width <= 1000, 'under the round buttons, not over them');
    ok(b0.box.height <= 56, `one row, no second row for the level row (${b0.box.height})`);
    // ⌂ alone is the way to its list on a phone: what is inside the file.
    let u = await m(() => map.pathUi());
    ok(u.steps[0].pull && u.steps[0].h >= 44, '⌂ opens the list and is 44 px high');
    await page.touchscreen.tap(u.steps[0].x, u.steps[0].y); await settle();
    const s = await m(() => map.pathSheet());
    same(s.items.map((i) => [i.head, i.label]), [['Inside', 'A'], ['Inside', 'B'], ['Inside', 'Shopping']], 'the sheet lists the level row');
    await page.touchscreen.tap(s.items[0].x, s.items[0].y); await settle();
    same((await m(() => map.drawnNames())).sort(), ['A', 'A1', 'A2', 'Central'], 'a tap on a line shows that branch');
    const b1 = await m(() => map.branchBar());
    same(b1.path, ['⌂', 'A'], 'the path is ⌂ › A');
    ok((await m(() => map.tabState(1))).formaFocus === 'a', 'kept in the tab state');
    u = await m(() => map.pathUi());
    await page.touchscreen.tap(u.steps[0].x, u.steps[0].y); await settle();
    same((await m(() => map.drawnNames())).length, 6, 'a tap on ⌂: all again');
    await page.close();
  });

  await part('many buttons: the level row folds the rest into "+N" (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const BRANCHES = ['Life', 'Work', 'Health', 'Money', 'Travel', 'Reading', 'Projects', 'Family'].map((t) => ({ id: t.toLowerCase(), title: t, kids: [{ id: t.toLowerCase() + '1', title: t + ' 1' }] }));
    await m((d) => map.putTree('Many.forma', d), BRANCHES);
    await m(() => map.openPath('Many.forma')); await settle();
    await page.setViewportSize({ width: 420, height: 800 }); await settle();
    const shown = () => m(() => [...document.querySelectorAll('.fn-flevels .fn-ftab')].map((b) => b.textContent));
    const row = await shown();
    const plus = row.find((x) => /^\+\d+$/.test(x));
    ok(plus, `a narrow bar ends the row with "+N" (${JSON.stringify(row)})`);
    const n = Number(plus.slice(1));
    same(row.length - 1 + n, 8, 'the buttons shown and the N that are folded make all eight');
    const lastShown = row[row.length - 2];
    const sp = await m(() => { const b = [...document.querySelectorAll('.fn-flevels .fn-fplus')][0].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await page.mouse.click(sp.x, sp.y); await settle();
    const list = await m(() => map.pathMenu());
    same(list.items.length, n, '"+N" lists the ones that did not fit');
    ok(!list.items.some((i) => i.label === lastShown), 'and none of those shown');
    await page.mouse.click(list.items[0].x, list.items[0].y); await settle();
    same((await m(() => map.branchBar())).path.length, 2, 'a choice goes in: ⌂ › that branch');
    await page.setViewportSize({ width: 1200, height: 800 }); await settle();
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
}
