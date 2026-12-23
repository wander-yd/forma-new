// The tab's name (src/space/tabname.ts, src/view.ts): "file · the main branch in view" once the view has stopped
// moving, and a name given by hand that stays with the tab. The page is driven through the fake Obsidian of smoke/map.ts.
export async function tabNameChecks({ part, open, ok, same }) {
  await part('tab name: file and branch in view, named by hand, two tabs of one file (desktop)', async () => {
    const { page, m } = await open(false);
    const names = ['N1', 'N2', 'N3', 'N4', 'N5', 'N6'];
    await m((ids) => map.putForma('Tabs.forma', ids.map((id) => ({ id }))), names);
    await m(() => map.openPath('Tabs.forma'));
    const title = (tab = 1) => m((t) => map.tabTitle(t), tab);
    const state = (tab = 1) => m((t) => map.tabState(t), tab);

    // On open: the file and a branch of it.
    ok(/^Tabs · N\d$/.test(await title()), `file · branch on open: ${await title()}`);

    // The view moves: the title waits until it stops (no jumping while dragging).
    const updates = await m(() => map.headerUpdates());
    await m(() => map.centreOn('N6', 3));
    await page.waitForTimeout(100);
    ok(!(await title()).endsWith('N6'), 'not yet: the view has only just moved');
    await m(() => map.centreOn('N5', 3));
    await page.waitForTimeout(100);
    await m(() => map.centreOn('N6', 3));
    await page.waitForTimeout(450);
    same(await title(), 'Tabs · N6', 'after it stopped: the branch in view');
    ok((await m(() => map.headerUpdates())) > updates, 'the tab header was asked to read the name again');
    await m(() => map.centreOn('N2', 3));
    await page.waitForTimeout(450);
    same(await title(), 'Tabs · N2', 'it follows the view to another branch');
    same(Object.keys(await state()).sort(), ['file', 'formaView'], 'an automatic name is not kept anywhere');

    // Named by hand: the command opens a window; Save keeps the name in the tab's own state.
    const saves = await m(() => map.layoutSaves());
    await m(() => map.nameTabCommand(1));
    same(await m(() => map.nameTabWindowText()), '', 'the window starts empty while the name is automatic');
    same(await m(() => map.nameTabWindow('  Weekly   plan ', 'save')), false, 'Save closes the window');
    same(await title(), 'Weekly plan', 'the name given by hand');
    same((await state()).formaTabName, 'Weekly plan', 'kept in the tab state');
    ok((await m(() => map.layoutSaves())) > saves, 'the layout is asked to save it');
    await m(() => map.centreOn('N6', 3));
    await page.waitForTimeout(450);
    same(await title(), 'Weekly plan', 'moving the view does not change it');

    // The tab's own menu offers it too; Automatic clears it.
    ok((await m(() => map.paneMenu(1))).includes('Name this tab…'), 'the tab menu has Name this tab…');
    await m(() => map.clickPaneItem(1, 'Name this tab…'));
    same(await m(() => map.nameTabWindowText()), 'Weekly plan', 'the window shows the name now');
    await m(() => map.nameTabWindow('', 'automatic'));
    same(await title(), 'Tabs · N6', 'Automatic: back to the file and the branch in view');
    same(Object.keys(await state()).sort(), ['file', 'formaView'], 'and nothing is kept');

    // A restart gives the saved state back.
    await m(() => map.restoreTab(1, { file: 'Tabs.forma', formaTabName: 'Back again' }));
    same(await title(), 'Back again', 'a restored tab has its name');
    await m(() => map.restoreTab(1, { file: 'Tabs.forma' }));
    same(await title(), 'Back again', 'a state without a name (going back, a link to the same file) keeps the name of this tab');
    await m(() => map.restoreTab(1, { file: 'Other.forma' }));
    ok((await title()).startsWith('Other') || (await title()).startsWith('Tabs'), 'another file starts automatic');
    ok(!(await title()).includes('Back again'), 'the name does not follow to another file');
    await m(() => map.restoreTab(1, { file: 'Tabs.forma' }));

    // The same file in two tabs: each has its own name, and the file is not touched.
    await m(() => map.nameTabCommand(1));
    await m(() => map.nameTabWindow('Left', 'save'));
    await m(() => map.openSecondTab('Tabs.forma'));
    ok((await title(2)).startsWith('Tabs · '), `the second tab starts automatic: ${await title(2)}`);
    await m(() => map.nameTabCommand(2));
    await m(() => map.nameTabWindow('Right', 'save'));
    same([await title(1), await title(2)], ['Left', 'Right'], 'the same file, two names');
    same((await state(2)).formaTabName, 'Right');
    same((await state(1)).formaTabName, 'Left');
    await m(() => map.closeSecondTab());
    ok(!JSON.stringify(await m(() => map.saved())).includes('Right'), 'the name is not in the file');
    await page.close();
  });
}
