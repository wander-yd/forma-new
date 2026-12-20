// The page list on the right of a space (docs/design/page-tree.md, PT2; src/mapview/pagelist.ts, src/pagelist.ts), driven with
// the real mouse and keys: this folder's pages with the subpages indented, the open page bold, a long name cut with "…", fold
// and unfold (kept on the device), a folder folded until opened, a click opening a page (Ctrl+click in a new tab), ↑ to the
// folder above, hide and show, the width dragged, the map shown in the rest of the space, and the map not hearing the list.
// A phone has the same list as a sheet from the right (PT6): the 📑 button, a tap, the ⋮ menu, a swipe, a held page lifted.
export async function pageListChecks({ part, open, ok, same }) {
  const OPEN = () => { try { localStorage.removeItem('forma-page-list'); } catch { /* none */ } };
  const LONG = 'A very long page name that goes on and on and on and on and on';
  const put = (m) => m(([long]) => {
    const page = (path, rank, parent) => { map.putPage(path, '', []); map.treeMark(path, parent ? { parent: `page-${parent}`, rank } : { rank }); };
    page('Plans/Trip.forma', 'a');
    page('Plans/Hotel.forma', 'a', 'Plans/Trip.forma');
    page('Plans/Flights.forma', 'b', 'Plans/Trip.forma');
    page('Plans/Todo.forma', 'b');
    page(`Plans/${long}.forma`, 'c');
    page('Plans/2026/Ideas.forma', 'a');
    page('Plans/Trip.sync-conflict-20261215-131200-ABC1234.forma', 'a'); // (a page of this folder that is never opened: opening one merges its copies)
    page('Notes/N.forma', 'a');
    map.putTree('Notes/Map.forma', [{ id: 'k1', title: 'Left branch', kids: [{ id: 'k1a', title: 'Far right child of the left branch' }] }, { id: 'k2', title: 'Right branch', kids: [{ id: 'k2a', title: 'Another far right child of the right branch' }] }]);
  }, [LONG]);
  // The list is the whole vault; most checks look at one folder of it (its lines, one level up), as the list used to show.
  const scoped = async (m, folder) => {
    await m(([F]) => {
      map.pageListRaw = map.pageListRaw || map.pageList;
      map.pageList = () => {
        const l = map.pageListRaw();
        if (!l) return l;
        const i = l.rows.findIndex((r) => r.name === F && r.level === 0);
        const rows = [];
        for (let k = i + 1; i >= 0 && k < l.rows.length && l.rows[k].level > 0; k++) rows.push({ ...l.rows[k], level: l.rows[k].level - 1 });
        return { ...l, head: F, up: null, rows };
      };
    }, [folder]);
  };
  const shape = (l) => l.rows.map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ');

  await part('page list: pages, subpages, folders, open and fold (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(450);
    await put(m);
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    let l = await m(() => map.pageList());
    ok(!!l, 'a space wide enough starts with the list open');
    same((await m(() => map.pageListRaw())).head, '', 'the head has no folder title, the list is the whole vault');
    same(shape(l), `Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`, 'the pages by hand order with the subpages under theirs, the folder after them, no conflict copy');
    same(l.rows.map((r) => r.cur), [false, false, false, true, false, false], 'the open page is marked');
    ok(l.rows[3].bold && !l.rows[0].bold, 'the open page is bold');
    same(l.rows.map((r) => r.open), [true, null, null, null, null, false], 'a page with subpages is unfolded, a folder starts folded');
    const long = l.rows[4];
    ok(long.ellipsed, 'a long name is cut');
    same(long.title, LONG, 'and its whole name is the hover text');
    ok(l.hide !== null, 'the way to hide it is there');
    ok(l.box.left + l.box.width <= 1200 && l.box.top >= 48, 'it stands at the right edge, under the bars');
    same(l.room, `${l.box.width}px`, 'the rest of the space is told its width');

    // Fold the page with subpages: its subpages go; the fold is kept on this device.
    await page.mouse.click(l.rows[0].arrow.x, l.rows[0].arrow.y); await settle();
    l = await m(() => map.pageList());
    same(shape(l), `Trip | Todo | ${LONG} | 2026`, 'a click on › folds the subpages away');
    ok(/p:page-Plans\/Trip\.forma/.test(await m(() => localStorage.getItem('forma-page-list'))), 'the fold is kept on the device');
    await page.mouse.click(l.rows[0].arrow.x, l.rows[0].arrow.y); await settle();
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`, 'and unfolds them');
    // The folder: a click opens it and shows its pages, nested, no folder opened anywhere else.
    l = await m(() => map.pageList());
    await page.mouse.click(l.rows[5].x, l.rows[5].y); await settle();
    l = await m(() => map.pageList());
    same(shape(l), `Trip | -Hotel | -Flights | Todo | ${LONG} | 2026 | -Ideas`, 'a click on a folder shows what is in it');
    await page.mouse.click(l.rows[5].x, l.rows[5].y); await settle();
    same((await m(() => map.pageList())).rows.length, 6, 'and folds it again');
    await page.close();
  });

  await part('page list: a click opens a page, the list follows (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(450);
    await put(m);
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    let l = await m(() => map.pageList());
    await page.mouse.click(l.rows[1].x, l.rows[1].y); await settle();
    same(await m(() => map.currentPath()), 'Plans/Hotel.forma', 'a click opens the page here');
    l = await m(() => map.pageList());
    same(l.rows.map((r) => r.cur), [false, true, false, false, false, false], 'the open page is the marked one now');
    same(l.head, 'Plans', 'the same folder');
    // Ctrl+click: another tab, the first stays.
    const before = (await m(() => map.openedFiles())).length;
    await page.keyboard.down('Control');
    await page.mouse.click(l.rows[2].x, l.rows[2].y);
    await page.keyboard.up('Control');
    await settle();
    const opened = await m(() => map.openedFiles());
    same(opened.slice(before).map((o) => [o.path, o.newTab]), [['Plans/Flights.forma', true]], 'Ctrl+click opens a new tab');
    // The open page is shown again: a click on it does nothing more.
    await m(() => map.openPath('Plans/Hotel.forma')); await settle();
    const n = (await m(() => map.openedFiles())).length;
    l = await m(() => map.pageList());
    await page.mouse.click(l.rows[1].x, l.rows[1].y); await settle();
    same((await m(() => map.openedFiles())).length, n, 'a click on the open page opens nothing');
    // Another folder: the list stays the whole vault; the page shown is bold and unfolded to, no way up.
    await m(() => map.openPath('Plans/2026/Ideas.forma')); await settle();
    l = await m(() => map.pageListRaw());
    same(l.head, '', 'opening a page in another folder keeps the whole vault as the list');
    same(l.up, null, 'there is no way up, and no folder title');
    same(l.rows.filter((r) => r.level === 0).map((r) => r.name), ['Map', 'Notes', 'Plans'], 'its own pages, then its folders by name');
    same(l.rows.filter((r) => r.cur).map((r) => r.name), ['Ideas'], 'the open page is marked');
    ok(l.rows.some((r) => r.name === 'Ideas'), 'and unfolded to');
    // A page named by hand, a file renamed: the list follows.
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    await m(() => { map.moveFile('Plans/Flights.forma', 'Plans/Flights home.forma'); map.vaultEmit('rename', 'Plans/Flights home.forma', 'Plans/Flights.forma'); });
    await settle();
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights home | Todo | ${LONG} | 2026 | -Ideas`, 'a file renamed in Obsidian is renamed in the list, its place kept');
    await m(() => { map.putPage('Plans/Fresh.forma', '', []); map.vaultEmit('create', 'Plans/Fresh.forma'); });
    await settle();
    ok(shape(await m(() => map.pageList())).includes('Fresh'), 'a file that comes is listed');
    await page.close();
  });

  await part('page list: hide, show, width, and the space around it (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Notes');
    const settle = () => page.waitForTimeout(450);
    await put(m);
    // A mind map fits into the rest of the space: nothing is under the list.
    await m(() => map.openPath('Notes/Map.forma')); await settle();
    let l = await m(() => map.pageList());
    same(shape(l), 'N | Map', 'the pages of this folder: the one placed by hand first, the other after');
    const far = await m(() => map.laidOut('Another far right child of the right branch'));
    ok(far.right <= l.box.left, `the map fits into what the list leaves (${far.right} against ${l.box.left})`);
    same(await m(() => map.mapWidth()), Math.round(1200 - l.box.width), 'the map is drawn beside the list');
    // Hide it with its button: the whole space again, a tab at the edge to bring it back; kept on the device.
    await page.mouse.click(l.hide.x, l.hide.y); await settle();
    same(await m(() => map.pageList()), null, 'the hide button closes it');
    const tab = await m(() => map.pageListTab());
    ok(!!tab, 'a tab at the right edge brings it back');
    same(await m(() => document.querySelector('.fn-pgl') && getComputedStyle(document.querySelector('.fn-pgl').parentElement).getPropertyValue('--fn-list-w')), '', 'nothing is reserved any more');
    same(JSON.parse(await m(() => localStorage.getItem('forma-page-list'))).open, false, 'closed is kept on the device');
    const drawn = () => m(() => map.mapWidth());
    same(await drawn(), 1200, 'the map has the whole space');
    await page.mouse.click(tab.x, tab.y); await settle();
    l = await m(() => map.pageList());
    ok(!!l, 'the tab brings it back');
    // Its width: drag the left edge.
    const w0 = l.box.width;
    await page.mouse.move(l.grip.x, l.grip.y);
    await page.mouse.down();
    await page.mouse.move(l.grip.x - 50, l.grip.y, { steps: 5 });
    await page.mouse.up();
    await settle();
    l = await m(() => map.pageList());
    ok(Math.abs(l.box.width - (w0 + 50)) <= 2, `dragging the edge widens it (${w0} to ${l.box.width})`);
    same(JSON.parse(await m(() => localStorage.getItem('forma-page-list'))).width, Math.round(l.box.width), 'the width is kept on the device');
    // The map does not hear the list: a double-click on the empty part makes no note; a wheel is no zoom; Delete deletes no Node.
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    const tree = await m(() => map.pageTree());
    l = await m(() => map.pageList());
    await page.mouse.dblclick(l.empty.x, l.empty.y); await settle();
    same(await m(() => map.pageTree()), tree, 'a double-click on the list makes no note');
    const vp = await m(() => map.viewport());
    await page.mouse.move(l.empty.x, l.empty.y);
    await page.mouse.wheel(0, -300); await settle();
    same((await m(() => map.viewport())).scale, vp.scale, 'the wheel over the list is no zoom of the map');
    await page.close();
  });

  await part('page list: keys and the map (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Notes');
    const settle = () => page.waitForTimeout(450);
    await put(m);
    await m(() => map.openPath('Notes/Map.forma')); await settle();
    // A Node is selected in the map; Delete in the list must not delete it.
    await m(() => map.select(['Left branch'])); await settle();
    let l = await m(() => map.pageList());
    await page.mouse.click(l.rows[1].x, l.rows[1].y); await settle(); // the open page: nothing opens, the line has the focus
    same((await m(() => map.pageList())).focus, l.rows[1].key, 'a click gives the line the focus');
    const kids = await m(() => map.pageTree());
    await m(() => map.answerDelete(false)); // (Delete in the list deletes the page, PT3: the question is answered no)
    await page.keyboard.press('Delete'); await settle();
    same(await m(() => map.pageTree()), kids, 'Delete in the list deletes nothing in the map');
    same(await m(() => map.deletePrompts()), ['Notes/Map.forma'], 'it asks to delete the page instead');
    ok(await m(() => map.hasFile('Notes/Map.forma')), 'and keeps it when the answer is no');
    await m(() => map.answerDelete(true));
    await page.keyboard.press('ArrowUp'); await settle();
    l = await m(() => map.pageList());
    same(l.focus, l.rows[0].key, 'the arrow keys go up and down the lines');
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.currentPath()), 'Notes/N.forma', 'Enter opens the page');
    await page.close();
  });

  await part('page list: the menu moves pages, written into them (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(150);
    const until = (want) => page.waitForFunction((w) => { const l = map.pageList(); return !!l && l.rows.map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ') === w; }, want, { timeout: 3000 }).catch(() => {});
    await put(m);
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    let l = await m(() => map.pageList());
    const row = (name) => l.rows.find((r) => r.name === name);
    // The menu of Todo: what can be done there, greyed where it cannot.
    await m(([x, y]) => map.contextMenu(x, y), [row('Todo').x, row('Todo').y]);
    const menu = await m(() => map.menu());
    same(menu.filter((i) => i !== '---').map((i) => `${i.title}${i.disabled ? ' (grey)' : ''}`),
      ['New Page', 'Make Subpage', 'Promote Subpage (grey)', 'Collapse Subpages (grey)', 'Collapse All Subpages', 'Move Up', 'Move Down', 'Cut', 'Copy', 'Paste (grey)', 'Move or Copy…', 'Rename', 'Copy Link to Page', 'Delete'],
      'the OneNote menu, a page at the top cannot be promoted, nothing to paste yet');
    // Make Subpage: Todo under Trip (the page above on its level), written into Todo only.
    const trip = await m(() => map.treeMarkIn('Plans/Trip.forma'));
    await m(() => map.pick(['Make Subpage']));
    await until(`Trip | -Hotel | -Flights | -Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights | -Todo | ${LONG} | 2026`, 'Make Subpage puts it last under the page above');
    await page.waitForFunction(() => map.treeMarkIn('Plans/Todo.forma')?.parent === 'page-Plans/Trip.forma', null, { timeout: 3000 }).catch(() => {});
    same((await m(() => map.treeMarkIn('Plans/Todo.forma'))).parent, 'page-Plans/Trip.forma', 'its upper page is written into the page itself');
    same(await m(() => map.treeMarkIn('Plans/Trip.forma')), trip, 'no other page is written');
    // The keys, on the focused line: Alt+Shift+← promotes, Alt+Shift+↑ moves up.
    l = await m(() => map.pageList());
    await page.mouse.click(row('Todo').x, row('Todo').y); // the open page: the line takes the focus
    await page.keyboard.press('Alt+Shift+ArrowLeft');
    await until(`Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`, 'Alt+Shift+← promotes it back');
    await page.keyboard.press('Alt+Shift+ArrowUp');
    await until(`Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`);
    l = await m(() => map.pageList());
    same(shape(l), `Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`, 'Alt+Shift+↑ moves it above Trip, Trip keeps its subpages');
    same(l.focus, row('Todo').key, 'the line keeps the focus');
    await page.keyboard.press('Alt+Shift+ArrowDown');
    await until(`Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`, 'Alt+Shift+↓ moves it back below');
    // Collapse Subpages from the menu: kept on the device, nothing written.
    l = await m(() => map.pageList());
    await m(([x, y]) => map.contextMenu(x, y), [row('Trip').x, row('Trip').y]);
    await m(() => map.pick(['Collapse Subpages'])); await settle();
    same(shape(await m(() => map.pageList())), `Trip | Todo | ${LONG} | 2026`, 'Collapse Subpages folds them');
    // Copy Link to Page: the link to the page itself.
    l = await m(() => map.pageList());
    await m(([x, y]) => map.contextMenu(x, y), [row('Trip').x, row('Trip').y]);
    await m(() => map.pick(['Expand Subpages'])); await settle();
    l = await m(() => map.pageList());
    await m(([x, y]) => map.contextMenu(x, y), [row('Trip').x, row('Trip').y]);
    await m(() => map.pick(['Copy Link to Page'])); await settle();
    same(await m(() => map.clipboard()), '[[Plans/Trip.forma#^page-Plans/Trip.forma|Trip]]', 'Copy Link to Page');
    await page.close();
  });

  await part('page list: a page is dragged to a place and a level, Esc cancels (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(150);
    const until = (want) => page.waitForFunction((w) => { const l = map.pageList(); return !!l && l.rows.map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ') === w; }, want, { timeout: 3000 }).catch(() => {});
    await put(m);
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    let l = await m(() => map.pageList());
    const row = (name) => l.rows.find((r) => r.name === name);
    const marks = () => m(() => ['Trip', 'Hotel', 'Flights', 'Todo'].map((n) => JSON.stringify(map.treeMarkIn(`Plans/${n}.forma`))).join(' '));
    // Begin a drag on [name]: the mouse goes down and a little way (a press that does not move is a click).
    const lift = async (name, dy) => {
      l = await m(() => map.pageList());
      await page.mouse.move(row(name).x, row(name).y);
      await page.mouse.down();
      await page.mouse.move(row(name).x, row(name).y + dy, { steps: 3 });
    };
    // 1. Todo (the open page) dragged above Trip: the bar shows above Trip at level 0; the drop writes Todo's place, no page opens.
    await lift('Todo', -10);
    await page.mouse.move(row('Trip').x, row('Trip').y - 8, { steps: 8 });
    l = await m(() => map.pageList());
    ok(!!l.bar, 'a bar shows where it lands');
    ok(Math.abs(l.bar.y - (row('Trip').y - 14)) <= 3, 'above Trip');
    ok(row('Todo').lifted, 'the dragged line is dimmed');
    await page.mouse.up();
    await until(`Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`);
    l = await m(() => map.pageList());
    same(shape(l), `Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`, 'dropped above Trip: first');
    same(await m(() => map.currentPath()), 'Plans/Todo.forma', 'the drop opened no page');
    same(l.bar, null, 'the bar is gone');
    await page.waitForFunction(() => { const t = map.treeMarkIn('Plans/Todo.forma'); return t && t.parent === undefined && map.treeMarkIn('Plans/Trip.forma'); }, null, { timeout: 3000 }).catch(() => {});
    // 2. The long page dragged up between Hotel and Flights: a page there is a subpage of Trip (the level fits what is around it).
    await lift('A very long page name that goes on and on and on and on and on', -10);
    await page.mouse.move(row('Flights').x, row('Flights').y - 8, { steps: 8 });
    await page.mouse.up();
    await until(`Todo | Trip | -Hotel | -${LONG} | -Flights | 2026`);
    same(shape(await m(() => map.pageList())), `Todo | Trip | -Hotel | -${LONG} | -Flights | 2026`, 'between two subpages: a subpage, before Flights');
    same((await m(([p]) => map.treeMarkIn(p), [`Plans/${LONG}.forma`])).parent, 'page-Plans/Trip.forma', 'its upper page is written into the page itself');
    // 3. A step to the left at the bottom promotes it: below Flights at level 0.
    l = await m(() => map.pageList());
    await page.mouse.move(row(LONG).x, row(LONG).y);
    await page.mouse.down();
    await page.mouse.move(row(LONG).x, row(LONG).y + 10, { steps: 3 });
    await page.mouse.move(row('2026').x - 30, row('2026').y - 8, { steps: 8 });
    l = await m(() => map.pageList());
    ok(l.bar && l.bar.x < row('Flights').x - 90 + 26 && l.bar.x > row('Flights').x - 90 + 14, 'the bar is drawn at the level it asks for (the pages of Plans are one level in)');
    await page.mouse.up();
    await until(`Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`, 'a step to the left: a page again, after the subpages');
    // 4. Esc cancels: nothing moves, nothing is written.
    const before = await marks();
    await lift('Todo', 10);
    await page.mouse.move(row('Flights').x, row('Flights').y + 8, { steps: 6 });
    ok(!!(await m(() => map.pageList())).bar, 'the bar shows');
    await page.keyboard.press('Escape');
    l = await m(() => map.pageList());
    same(l.bar, null, 'Esc takes the bar away');
    await page.mouse.up(); await settle();
    same(shape(await m(() => map.pageList())), `Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`, 'Esc: no change');
    same(await marks(), before, 'nothing written');
    // 5. Dropped outside the list (over the map): cancelled. Over its own subpage: stays as it is, never inside itself.
    await lift('Trip', 10);
    await page.mouse.move(300, 300, { steps: 8 });
    same((await m(() => map.pageList())).bar, null, 'outside the list there is no place');
    await page.mouse.up(); await settle();
    same(await marks(), before, 'a drop outside writes nothing');
    await lift('Trip', 10);
    await page.mouse.move(row('Hotel').x, row('Hotel').y, { steps: 6 });
    await page.mouse.up(); await settle();
    same(shape(await m(() => map.pageList())), `Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`, 'dropped on its own subpage: it stays');
    same(await marks(), before, 'nothing written');
    // 6. A click still opens a page (a press that does not move is no drag).
    await page.mouse.click(row(LONG).x, row(LONG).y);
    await page.waitForFunction((p) => map.currentPath() === p, `Plans/${LONG}.forma`, { timeout: 3000 }).catch(() => {});
    same(await m(() => map.currentPath()), `Plans/${LONG}.forma`, 'a click opens the page');
    await page.close();
  });

  await part('page list: new page, rename and delete from the list (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(150);
    const until = (want) => page.waitForFunction((w) => { const l = map.pageList(); return !!l && l.rows.map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ') === w; }, want, { timeout: 3000 }).catch(() => {});
    await put(m);
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    let l = await m(() => map.pageList());
    const row = (name) => l.rows.find((r) => r.name === name);
    // New Page from Hotel's menu: a page right after Hotel, under Trip, opened.
    await m(([x, y]) => map.contextMenu(x, y), [row('Hotel').x, row('Hotel').y]);
    await m(() => map.pick(['New Page']));
    await page.waitForFunction(() => map.currentPath() === 'Plans/Untitled.forma', null, { timeout: 3000 }).catch(() => {});
    same(await m(() => map.currentPath()), 'Plans/Untitled.forma', 'the new page is made and opened');
    await until(`Trip | -Hotel | -Untitled | -Flights | Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Untitled | -Flights | Todo | ${LONG} | 2026`, 'right after the page it was made from');
    same((await m(() => map.treeMarkIn('Plans/Untitled.forma'))).parent, 'page-Plans/Trip.forma', 'made with its place');
    // Ctrl+N on a focused line: another one after it.
    l = await m(() => map.pageList());
    await page.mouse.click(row('Untitled').x, row('Untitled').y);
    await page.keyboard.press('Control+N');
    await page.waitForFunction(() => map.currentPath() === 'Plans/Untitled 1.forma', null, { timeout: 3000 }).catch(() => {});
    await until(`Trip | -Hotel | -Untitled | -Untitled 1 | -Flights | Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Untitled | -Untitled 1 | -Flights | Todo | ${LONG} | 2026`, 'Ctrl+N in the list makes a page after the line');
    // Rename with F2: the name becomes a box; Enter renames the file (Obsidian's rename), the place kept.
    l = await m(() => map.pageList());
    await page.mouse.click(row('Flights').x, row('Flights').y); await settle(); // (opens Flights, the line keeps the focus)
    await page.keyboard.press('F2'); await settle();
    same(await m(() => map.pageListTyping()), 'Flights', 'F2: the name to type over');
    await page.keyboard.type('Flights home');
    await page.keyboard.press('Enter');
    await until(`Trip | -Hotel | -Untitled | -Untitled 1 | -Flights home | Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Untitled | -Untitled 1 | -Flights home | Todo | ${LONG} | 2026`, 'renamed in its place');
    ok(await m(() => map.hasFile('Plans/Flights home.forma')) && !(await m(() => map.hasFile('Plans/Flights.forma'))), 'the file is renamed');
    // Escape leaves the name as it was.
    l = await m(() => map.pageList());
    await m(([x, y]) => map.contextMenu(x, y), [row('Todo').x, row('Todo').y]);
    await m(() => map.pick(['Rename'])); await settle();
    await page.keyboard.type('Nope');
    await page.keyboard.press('Escape'); await settle();
    ok(await m(() => map.hasFile('Plans/Todo.forma')), 'Esc renames nothing');
    // Delete Trip: Obsidian asks; no keeps it; yes trashes it and its subpages take its place, one level up.
    l = await m(() => map.pageList());
    await m(() => map.answerDelete(false));
    await m(([x, y]) => map.contextMenu(x, y), [row('Trip').x, row('Trip').y]);
    await m(() => map.pick(['Delete'])); await settle();
    ok(await m(() => map.hasFile('Plans/Trip.forma')), 'no: the page stays');
    await m(() => map.answerDelete(true));
    l = await m(() => map.pageList());
    await m(([x, y]) => map.contextMenu(x, y), [row('Trip').x, row('Trip').y]);
    await m(() => map.pick(['Delete']));
    await until(`Hotel | Untitled | Untitled 1 | Flights home | Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Hotel | Untitled | Untitled 1 | Flights home | Todo | ${LONG} | 2026`, 'its subpages take its place');
    ok(!(await m(() => map.hasFile('Plans/Trip.forma'))), 'the page is gone');
    await page.waitForFunction(() => map.treeMarkIn('Plans/Hotel.forma')?.parent === undefined, null, { timeout: 3000 }).catch(() => {});
    same((await m(() => map.treeMarkIn('Plans/Hotel.forma'))).parent, undefined, 'they name no upper page now');
    // The head's New page button: last at the top.
    l = await m(() => map.pageList());
    const add = await m(() => { const b = document.querySelector('[data-fn-pgl="new"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await page.mouse.click(add.x, add.y);
    await page.waitForFunction(() => map.currentPath() === 'Plans/Untitled 2.forma', null, { timeout: 3000 }).catch(() => {});
    await until(`Hotel | Untitled | Untitled 1 | Flights home | Todo | ${LONG} | Untitled 2 | 2026`);
    same(shape(await m(() => map.pageList())), `Hotel | Untitled | Untitled 1 | Flights home | Todo | ${LONG} | Untitled 2 | 2026`, 'the head button makes a page last');
    await page.close();
  });

  // ---------------------------------------------------------------- cut, copy, paste, Move or Copy, a page dropped on a folder (PT5)

  await part('page list: cut, copy and paste pages, into another folder too (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(150);
    const until = (want) => page.waitForFunction((w) => { const l = map.pageList(); return !!l && l.rows.map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ') === w; }, want, { timeout: 4000 }).catch(() => {});
    const has = (path) => page.waitForFunction((p) => map.hasFile(p), path, { timeout: 4000 }).catch(() => {});
    await put(m);
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    let l = await m(() => map.pageList());
    const row = (name) => l.rows.find((r) => r.name === name);
    // Cut Trip (it has two subpages): drawn faded; Paste on the folder 2026: the three files move there, the page last.
    await m(([x, y]) => map.contextMenu(x, y), [row('Trip').x, row('Trip').y]);
    await m(() => map.pick(['Cut'])); await settle();
    l = await m(() => map.pageList());
    ok(row('Trip').cut && !row('Hotel').cut, 'the cut page is drawn faded');
    await m(([x, y]) => map.contextMenu(x, y), [row('2026').x, row('2026').y]);
    same((await m(() => map.menu())).map((i) => i.title), ['Paste'], 'a folder\'s menu: Paste only');
    await m(() => map.pick(['Paste']));
    await has('Plans/2026/Flights.forma');
    await until(`Todo | ${LONG} | 2026 | -Ideas | -Trip | --Hotel | --Flights`);
    same(shape(await m(() => map.pageList())), `Todo | ${LONG} | 2026 | -Ideas | -Trip | --Hotel | --Flights`, 'the page and its subpages are in 2026 now, the page last');
    same(await m(() => ['Plans/Trip.forma', 'Plans/Hotel.forma', 'Plans/2026/Trip.forma', 'Plans/2026/Hotel.forma'].map((p) => map.hasFile(p))), [false, false, true, true], 'the files moved');
    same(await m(() => map.rootIdIn('Plans/2026/Trip.forma')), 'page-Plans/Trip.forma', 'a moved page keeps its central Node');
    same((await m(() => map.treeMarkIn('Plans/2026/Hotel.forma'))).parent, 'page-Plans/Trip.forma', 'its subpage is still under it');
    await page.waitForFunction(() => { const t = map.treeMarkIn('Plans/2026/Trip.forma'); return t && t.rank > 'a'; }, null, { timeout: 3000 }).catch(() => {});
    ok((await m(() => map.treeMarkIn('Plans/2026/Trip.forma'))).rank > 'a', 'its place there: after Ideas');
    ok(!(await m(() => map.pageList())).rows.some((r) => r.cut), 'a cut page is pasted once');
    // Copy Todo with the keys (its line has the focus), Paste with Ctrl+V on its own line: "Todo 1" right after it, a new page.
    l = await m(() => map.pageList());
    await page.mouse.click(row('Todo').x, row('Todo').y); // the open page: the line takes the focus
    await page.keyboard.press('Control+C');
    await page.keyboard.press('Control+V');
    await has('Plans/Todo 1.forma');
    await until(`Todo | Todo 1 | ${LONG} | 2026 | -Ideas | -Trip | --Hotel | --Flights`);
    same(shape(await m(() => map.pageList())), `Todo | Todo 1 | ${LONG} | 2026 | -Ideas | -Trip | --Hotel | --Flights`, 'Ctrl+C, Ctrl+V: a copy right after it');
    const copyId = await m(() => map.rootIdIn('Plans/Todo 1.forma'));
    ok(copyId && copyId !== 'page-Plans/Todo.forma', 'the copy has a central Node of its own');
    ok(await m(() => map.hasFile('Plans/Todo.forma')), 'the page itself stays');
    // Copy the page with subpages into another folder's page: the copied subpages are under the copy.
    l = await m(() => map.pageList());
    await m(([x, y]) => map.contextMenu(x, y), [row('Trip').x, row('Trip').y]);
    await m(() => map.pick(['Copy'])); await settle();
    await m(([x, y]) => map.contextMenu(x, y), [row('Todo').x, row('Todo').y]);
    await m(() => map.pick(['Paste']));
    await has('Plans/Flights.forma');
    await until(`Todo | Trip | -Hotel | -Flights | Todo 1 | ${LONG} | 2026 | -Ideas | -Trip | --Hotel | --Flights`);
    same(shape(await m(() => map.pageList())), `Todo | Trip | -Hotel | -Flights | Todo 1 | ${LONG} | 2026 | -Ideas | -Trip | --Hotel | --Flights`, 'copied back to Plans with its subpages, after Todo');
    const tripCopy = await m(() => map.rootIdIn('Plans/Trip.forma'));
    ok(tripCopy !== 'page-Plans/Trip.forma', 'a new central Node');
    same((await m(() => map.treeMarkIn('Plans/Hotel.forma'))).parent, tripCopy, 'the copied subpage is under the copy, not under the page');
    // Obsidian offers Ctrl+X / C / V to the view's own keys first (the map's Cut, Copy, Paste of Nodes): with a line of the
    // list focused they are the list's.
    l = await m(() => map.pageList());
    await page.mouse.click(row('Todo').x, row('Todo').y);
    same(await m(() => map.scopeKey(['Mod'], 'X')), true, 'the view takes Ctrl+X');
    l = await m(() => map.pageList());
    ok(row('Todo').cut, 'and the list cuts the page of the focused line (not the map\'s Nodes)');
    await page.close();
  });

  await part('page list: Move or Copy… and a page dropped on a folder (desktop)', async () => {
    const { page, m } = await open(false, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(150);
    const until = (want) => page.waitForFunction((w) => { const l = map.pageList(); return !!l && l.rows.map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ') === w; }, want, { timeout: 4000 }).catch(() => {});
    const has = (path) => page.waitForFunction((p) => map.hasFile(p), path, { timeout: 4000 }).catch(() => {});
    await put(m);
    await m(() => map.emptyFolder('Archive'));
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    let l = await m(() => map.pageList());
    const row = (name) => l.rows.find((r) => r.name === name);
    // Ctrl+Alt+M on Todo: the box lists every folder (an empty one too), Move chosen; picking Archive moves the file there.
    await page.mouse.click(row('Todo').x, row('Todo').y);
    await page.keyboard.press('Control+Alt+KeyM'); await settle();
    let box = await m(() => map.moveBox());
    ok(!!box, 'Ctrl+Alt+M opens the Move or Copy box');
    same(box.rows, ['Vault (top)', 'Archive', 'Notes', 'Plans  (here)', 'Plans/2026'], 'every folder, the one it is in marked');
    same(box.mode, 'cut', 'Move is chosen');
    await page.keyboard.type('Arch');
    await page.keyboard.press('Enter');
    await has('Archive/Todo.forma');
    ok(await m(() => map.hasFile('Archive/Todo.forma')) && !(await m(() => map.hasFile('Plans/Todo.forma'))), 'moved to the folder picked');
    await until(`Trip | -Hotel | -Flights | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights | ${LONG} | 2026`, 'gone from this folder');
    // From the menu, Copy chosen in the box: Hotel copied to Notes; it stays a subpage of Trip here.
    l = await m(() => map.pageList());
    await m(([x, y]) => map.contextMenu(x, y), [row('Hotel').x, row('Hotel').y]);
    await m(() => map.pick(['Move or Copy…'])); await settle();
    box = await m(() => map.moveBox());
    await page.mouse.click(box.copy.x, box.copy.y);
    same((await m(() => map.moveBox())).mode, 'copy', 'the Copy button chooses Copy');
    await page.keyboard.type('Notes');
    await page.keyboard.press('Enter');
    await has('Notes/Hotel.forma');
    ok(await m(() => map.hasFile('Plans/Hotel.forma')), 'a copy leaves the page');
    same((await m(() => map.treeMarkIn('Notes/Hotel.forma'))).parent, undefined, 'the copy is at the top of its folder (its upper page is not there)');
    // Drag the long page onto the folder 2026: the folder's line lights up, no bar; dropped, the file moves into it.
    l = await m(() => map.pageList());
    await page.mouse.move(row(LONG).x, row(LONG).y);
    await page.mouse.down();
    await page.mouse.move(row(LONG).x, row(LONG).y + 10, { steps: 3 });
    await page.mouse.move(row('2026').x, row('2026').y, { steps: 8 });
    l = await m(() => map.pageList());
    ok(row('2026').target, 'the folder lights up');
    same(l.bar, null, 'no bar: it goes into the folder');
    await page.mouse.up();
    await has(`Plans/2026/${LONG}.forma`);
    ok(await m(([p]) => map.hasFile(p), [`Plans/2026/${LONG}.forma`]), 'dropped on a folder: the file moved there');
    await until(`Trip | -Hotel | -Flights | 2026 | -Ideas | -${LONG}`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights | 2026 | -Ideas | -${LONG}`, 'last in that folder, shown');
    await page.close();
  });

  // ---------------------------------------------------------------- the phone's sheet (PT6)

  await part('page list: a phone opens it from the 📑 button, a tap opens a page, the ⋮ menu moves pages (phone)', async () => {
    const { page, m } = await open(true, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const until = (want) => page.waitForFunction((w) => { const l = map.pageList(); return !!l && l.rows.map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ') === w; }, want, { timeout: 3000 }).catch(() => {});
    await put(m);
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    same(await m(() => map.pageList()), null, 'a phone starts with the list closed');
    same(await m(() => map.pageListTab()), null, 'and no tab at the edge');
    let s = await m(() => map.pageSheet());
    ok(!!s.button, 'the 📑 button is at the top right');
    const wide = await m(() => map.mapWidth());
    await tap(s.button);
    let l = await m(() => map.pageList());
    ok(!!l, 'a tap on 📑 opens the list');
    same((await m(() => map.pageListRaw())).head, '', 'the head has no folder title, the list is the whole vault');
    same(shape(l), `Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`, 'the pages of the folder, subpages under theirs, the folder after them');
    same(l.rows.map((r) => r.cur), [false, false, false, true, false, false], 'the open page is marked');
    ok(l.rows[3].bold && !l.rows[0].bold, 'and bold');
    ok(l.rows.every((r) => Math.round(r.h) === 48), 'a line is 48 px');
    ok(l.rows.every((r) => (r.kind === 'folder') === (r.more === null)), 'every page has a ⋮, a folder has none');
    s = await m(() => map.pageSheet());
    ok(s.width >= 280 && s.width <= 330, `the sheet is about 320 px wide (${s.width})`);
    ok(!!s.back, 'the map is dimmed beside it');
    same(await m(() => map.mapWidth()), wide, 'the sheet takes no room from the map');
    ok(l.rows[4].ellipsed, 'a long name is cut');

    // Closing: a tap on the dark part, the ✕, and the same again.
    await tap(s.back);
    same(await m(() => map.pageList()), null, 'a tap beside the sheet closes it');
    await tap((await m(() => map.pageSheet())).button);
    l = await m(() => map.pageList());
    await tap(l.hide);
    same(await m(() => map.pageList()), null, 'the ✕ closes it');

    // A tap on a page opens it and the sheet goes; opened again it shows the page now open.
    await tap((await m(() => map.pageSheet())).button);
    l = await m(() => map.pageList());
    await tap(l.rows[1]);
    same(await m(() => map.currentPath()), 'Plans/Hotel.forma', 'a tap on a page opens it');
    same(await m(() => map.pageList()), null, 'and the sheet goes');
    await tap((await m(() => map.pageSheet())).button);
    l = await m(() => map.pageList());
    same(l.rows.map((r) => r.cur), [false, true, false, false, false, false], 'opened again, the page now open is the marked one');
    // A tap on a folder unfolds it and keeps the sheet.
    await tap(l.rows[5]);
    l = await m(() => map.pageList());
    same(shape(l), `Trip | -Hotel | -Flights | Todo | ${LONG} | 2026 | -Ideas`, 'a tap on a folder shows what is in it');
    ok(!!(await m(() => map.pageSheet())).back, 'and the sheet stays');
    await tap(l.rows[5]);

    // The ⋮ of a page: its menu, with the whole name at the top.
    l = await m(() => map.pageList());
    const row = (name) => l.rows.find((r) => r.name === name);
    await tap(row('Todo').more);
    const menu = await m(() => map.menu());
    same(menu.filter((i) => i !== '---').map((i) => `${i.title}${i.disabled ? ' (grey)' : ''}`),
      ['Todo (grey)', 'New Page', 'Make Subpage', 'Promote Subpage (grey)', 'Collapse Subpages (grey)', 'Collapse All Subpages', 'Move Up', 'Move Down', 'Cut', 'Copy', 'Paste (grey)', 'Move or Copy…', 'Rename', 'Copy Link to Page', 'Delete'],
      'the menu of the page, its name on top');
    const trip = await m(() => map.treeMarkIn('Plans/Trip.forma'));
    await m(() => map.pick(['Make Subpage']));
    await until(`Trip | -Hotel | -Flights | -Todo | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Trip | -Hotel | -Flights | -Todo | ${LONG} | 2026`, 'Make Subpage puts it last under the page above');
    ok(!!(await m(() => map.pageSheet())).back, 'the sheet stays open for the next one');
    await page.waitForFunction(() => map.treeMarkIn('Plans/Todo.forma')?.parent === 'page-Plans/Trip.forma', null, { timeout: 3000 }).catch(() => {});
    same((await m(() => map.treeMarkIn('Plans/Todo.forma'))).parent, 'page-Plans/Trip.forma', 'its upper page is written into the page itself (the same write as the desktop menu)');
    same(await m(() => map.treeMarkIn('Plans/Trip.forma')), trip, 'no other page is written');
    // Promote it, then Move Up: the same writes from the same menu.
    l = await m(() => map.pageList());
    await tap(row('Todo').more);
    await m(() => map.pick(['Promote Subpage']));
    await until(`Trip | -Hotel | -Flights | Todo | ${LONG} | 2026`);
    l = await m(() => map.pageList());
    await tap(row('Todo').more);
    await m(() => map.pick(['Move Up']));
    await until(`Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`);
    same(shape(await m(() => map.pageList())), `Todo | Trip | -Hotel | -Flights | ${LONG} | 2026`, 'Promote keeps its place, Move Up swaps it with the page above');
    // New Page from the menu: a page after it, made and opened (the sheet goes with the page shown).
    l = await m(() => map.pageList());
    await tap(row('Todo').more);
    await m(() => map.pick(['New Page']));
    await page.waitForFunction(() => /Untitled/.test(map.currentPath() ?? ''), null, { timeout: 3000 }).catch(() => {});
    ok(/Plans\/Untitled/.test(await m(() => map.currentPath())), 'New Page makes a page in this folder and opens it');
    same(await m(() => map.pageList()), null, 'and the sheet goes');
    await page.close();
  });

  await part('page list: a finger scrolls the sheet, a swipe closes it, a held page is lifted and dropped (phone)', async () => {
    const { page, m } = await open(true, OPEN);
    await scoped(m, 'Plans');
    const settle = () => page.waitForTimeout(450);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const lerp = (a, b, n = 8) => Array.from({ length: n }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n }));
    const finger = async (from, holdMs, path) => {
      await touch('touchStart', from);
      await page.waitForTimeout(holdMs);
      for (const p of path) { await touch('touchMove', p); await page.waitForTimeout(16); }
      return () => touch('touchEnd').then(settle);
    };
    // The first lines of the list (the rest is the many pages below them).
    const top = (l, n = 5) => l.rows.slice(0, n).map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ');
    const until = (want) => page.waitForFunction(([w, n]) => { const l = map.pageList(); return !!l && l.rows.slice(0, n).map((r) => `${'-'.repeat(r.level)}${r.name}`).join(' | ') === w; }, [want, 5], { timeout: 3000 }).catch(() => {});
    await put(m);
    // Many pages, so the sheet has more than one screen.
    await m(() => { for (let i = 1; i <= 16; i++) { map.putPage(`Plans/Extra ${String(i).padStart(2, '0')}.forma`, '', []); map.treeMark(`Plans/Extra ${String(i).padStart(2, '0')}.forma`, { rank: `d${String(i).padStart(2, '0')}` }); } });
    await m(() => map.openPath('Plans/Todo.forma')); await settle();
    await page.touchscreen.tap(...(([p]) => [p.x, p.y])([(await m(() => map.pageSheet())).button])); await settle();
    let l = await m(() => map.pageList());
    ok((await m(() => map.pageSheet())).scrollable, 'the sheet is longer than the screen');
    const view0 = await m(() => map.viewport());

    // A finger sliding up the list scrolls the list, and the map under it does not move.
    const at = { x: l.box.left + 100, y: l.box.top + l.box.height - 80 };
    const end = await finger(at, 30, lerp(at, { x: at.x, y: at.y - 240 }));
    await end();
    const s1 = await m(() => map.pageSheet());
    ok(s1.scroll > 100, `a finger scrolls the list (${s1.scroll})`);
    same(await m(() => map.viewport()), view0, 'the map under it did not move');
    same(await m(() => map.currentPath()), 'Plans/Todo.forma', 'and no page was opened');
    ok(!!s1.back, 'nor did it close');

    // A swipe to the right closes the sheet.
    l = await m(() => map.pageList());
    const from = { x: l.box.left + 60, y: l.box.top + 200 };
    const swiped = await finger(from, 30, lerp(from, { x: from.x + 150, y: from.y + 10 }));
    await swiped();
    same(await m(() => map.pageList()), null, 'a swipe to the right closes it');

    // Held still for 300 ms, a page is lifted: it follows the finger, a bar shows where it lands, lifting the finger drops it.
    await page.touchscreen.tap(...(([p]) => [p.x, p.y])([(await m(() => map.pageSheet())).button])); await settle();
    await m(() => { const b = document.querySelector('.fn-pgl-body'); if (b) b.scrollTop = 0; });
    await settle();
    l = await m(() => map.pageList());
    let row = (name) => l.rows.find((r) => r.name === name);
    const todo = row('Todo'), trip = row('Trip');
    let up = await finger(todo, 400, lerp(todo, { x: todo.x, y: trip.y - 14 }));
    l = await m(() => map.pageList());
    ok(row('Todo').lifted, 'held, the page is lifted');
    ok(!!l.bar, 'a bar shows where it lands');
    same((await m(() => map.pageSheet())).scroll, 0, 'the list did not scroll under the held finger');
    await up();
    await until(`Todo | Trip | -Hotel | -Flights | ${LONG}`);
    l = await m(() => map.pageList());
    same(top(l), `Todo | Trip | -Hotel | -Flights | ${LONG}`, 'dropped above Trip: first');
    same(await m(() => map.currentPath()), 'Plans/Todo.forma', 'the drop opened no page');
    await page.waitForFunction(() => { const t = map.treeMarkIn('Plans/Todo.forma'), r = map.treeMarkIn('Plans/Trip.forma'); return t && r && t.rank < r.rank; }, null, { timeout: 3000 }).catch(() => {});
    const [tm, rm] = await m(() => [map.treeMarkIn('Plans/Todo.forma'), map.treeMarkIn('Plans/Trip.forma')]);
    ok(tm.rank < rm.rank && tm.parent === undefined, `its place is written into the page itself, before Trip's (${tm.rank} < ${rm.rank})`);
    ok(!!(await m(() => map.pageSheet())).back, 'the sheet stays open');

    // A step to the right (24 px) at the end of the subpages makes a subpage: Todo below Flights, one level in.
    l = await m(() => map.pageList());
    row = (name) => l.rows.find((r) => r.name === name);
    const fl = row('Flights'), td = row('Todo');
    up = await finger(td, 400, lerp(td, { x: td.x + 30, y: fl.y + 14 }, 10));
    ok(!!(await m(() => map.pageList())).bar, 'a bar shows at the level it asks for');
    await up();
    await until(`Trip | -Hotel | -Flights | -Todo | ${LONG}`);
    l = await m(() => map.pageList());
    same(top(l), `Trip | -Hotel | -Flights | -Todo | ${LONG}`, 'a step to the right: a subpage of Trip, after Flights');
    await page.waitForFunction(() => map.treeMarkIn('Plans/Todo.forma')?.parent === 'page-Plans/Trip.forma', null, { timeout: 3000 }).catch(() => {});
    same((await m(() => map.treeMarkIn('Plans/Todo.forma'))).parent, 'page-Plans/Trip.forma', 'its upper page is written into the page itself');
    same(await m(() => map.currentPath()), 'Plans/Todo.forma', 'no page was opened by the drop');

    // Held and dropped on a folder's line (PT5): the page moves into that folder.
    await m(() => { const b = document.querySelector('.fn-pgl-body'); if (b) b.scrollTop = b.scrollHeight; });
    await settle();
    l = await m(() => map.pageList());
    const ex = row('Extra 16'), dir = row('2026');
    up = await finger(ex, 400, lerp(ex, { x: dir.x, y: dir.y }, 10));
    ok(row('2026') && (await m(() => map.pageList())).rows.find((r) => r.name === '2026').target, 'over a folder, the folder lights up');
    await up();
    await page.waitForFunction(() => map.hasFile('Plans/2026/Extra 16.forma'), null, { timeout: 4000 }).catch(() => {});
    ok(await m(() => map.hasFile('Plans/2026/Extra 16.forma')) && !(await m(() => map.hasFile('Plans/Extra 16.forma'))), 'dropped there: the file moved into the folder');
    await page.close();
  });
}
