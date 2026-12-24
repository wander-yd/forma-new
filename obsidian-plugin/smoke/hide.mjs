// Hide Done (docs/design/top-bar-display.md, HD1; src/space/hide.ts, src/space/display.ts): Done Nodes leave the layout and
// the rest closes up, a Done parent with work under it stays greyed, a jump shows a hidden Node, and the tab keeps it (never
// the file); the Display panel, its number, the "✓ N" mark and the corner hint (HD2). Real mouse and touch in the real view.
export async function hideChecks({ part, open, ok, same }) {
  await part('Hide Done: Done Nodes hide and close up, the file and other tabs untouched (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(250);
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    await m(() => { map.setStatus(['A1', 'B'], 'done'); map.setStatus(['A'], 'done'); }); await settle();
    const tree = await m(() => map.tree());
    const yA2 = (await m(() => map.rect('A2'))).top;
    await m(() => map.command('toggle-hide-done')); await settle();
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'A1 and B (Done) are hidden; A (Done by hand, A2 still open) stays');
    same(await m(() => map.dimOf('A')), '0.5', 'A is greyed');
    same(await m(() => map.dimOf('A2')), null, 'A2 is drawn as usual');
    same(await m(() => map.hiddenCount()), 2, '2 hidden');
    ok((await m(() => map.rect('A2'))).top !== yA2, 'A2 moved: the space closed up where A1 was');
    same(await m(() => map.tree()), tree, 'the file is not changed');
    same((await m(() => map.tabState(1))).formaDisplay, { hideDone: true, filter: {} }, 'the tab keeps it in its own state');
    // The arrow keys skip what is hidden: Right from A goes to A2 (A1 is hidden), and nothing comes back.
    await m(() => map.select(['A'])); await m(() => map.focus());
    await page.keyboard.press('ArrowRight'); await settle();
    same(await m(() => map.selected()), ['A2'], 'Right from A: A2, not the hidden A1');
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'A1 stays hidden');
    // A real click on a shown Node draws the same, and a jump to a hidden one shows it.
    const a2 = await at('A2'); await page.mouse.click(a2.x, a2.y); await settle();
    same(await m(() => map.selected()), ['A2'], 'a click selects A2');
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'still hidden after a click');
    ok(await m(() => map.showTopic('B')), 'a jump to B'); await settle();
    ok((await drawn()).includes('B'), 'B shows');
    // Off: everything again, nothing kept.
    await m(() => map.command('toggle-hide-done')); await settle();
    same(await drawn(), ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'], 'off: all again');
    same(await m(() => map.dimOf('A')), null);
    ok(!('formaDisplay' in (await m(() => map.tabState(1)))), 'nothing kept for the tab');
    // A saved tab hides again; another file in the tab starts with nothing hidden.
    await m(() => map.restoreTab(1, { file: 'Map.forma', formaDisplay: { hideDone: true } })); await settle();
    same(await drawn(), ['A', 'A2', 'B', 'Central', 'note:Shopping'], 'a saved tab hides again (B is still selected: it stays until the selection moves)');
    const c = await at('Central'); await page.mouse.click(c.x, c.y); await settle();
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'a click elsewhere: B hides');
    await m(() => map.putForma('Other.forma', [{ id: 'x', title: 'X' }]));
    await m(() => map.openPath('Other.forma')); await settle();
    ok(!('formaDisplay' in (await m(() => map.tabState(1)))), 'another file: nothing hidden');
    await page.close();
  });

  await part('Display options are remembered per file on this device, and follow a rename (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(300);
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    const ALL = ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'];
    const HIDDEN = ['A', 'A2', 'B', 'Central', 'note:Shopping'];
    await m(() => map.putForma('Other.forma', [{ id: 'x', title: 'X' }]));
    await m(() => map.setStatus(['A1'], 'done')); await settle();
    const tree = await m(() => map.tree());
    await m(() => map.command('toggle-hide-done')); await settle();
    same(await drawn(), HIDDEN, 'A1 is hidden');
    await m(() => map.openPath('Other.forma')); await settle();
    same(await m(() => map.hiddenCount()), 0, 'another file starts with its own options: none');
    ok(!('formaDisplay' in (await m(() => map.tabState(1)))), 'and the tab keeps none for it');
    await m(() => map.openPath('Map.forma')); await settle();
    same(await drawn(), HIDDEN, 'back in the file: still hidden');
    same((await m(() => map.displayUi())).hint?.text, '1 Done hidden · Show', 'the corner hint says so');
    same((await m(() => map.tabState(1))).formaDisplay, { hideDone: true, filter: {} }, 'the tab has them again');
    same(await m(() => map.tree()), tree, 'the file is not changed');
    // A second tab of the file (and so a tab opened anew, after a restart) starts with them.
    await m(() => map.openSecondTab()); await settle();
    same((await m(() => map.tabState(2))).formaDisplay, { hideDone: true, filter: {} }, 'a new tab has them');
    await m(() => map.closeSecondTab()); await settle();
    // Two tabs, one with everything shown: after a reload (restart, plugin update) each still looks as it did.
    await m(() => map.command('toggle-hide-done')); await settle();
    await m(() => map.openSecondTab()); await settle();
    await m(() => map.command('toggle-hide-done')); await settle();
    ok((await m(() => map.drawnTitles(2))).includes('A1'), 'the second tab, opened with nothing kept, shows A1');
    await m(() => map.reloadTabs()); await settle();
    ok((await m(() => map.drawnTitles(2))).includes('A1'), 'after a reload the second tab still shows A1');
    ok(!(await m(() => map.drawnTitles(1))).includes('A1'), 'and the first still hides it');
    await m(() => map.closeSecondTab()); await settle();
    // Renamed: they go with the file.
    await m(() => map.openPath('Other.forma')); await settle();
    await m(() => map.renameFileTo('Map.forma', 'Plans.forma')); await settle();
    await m(() => map.openPath('Plans.forma')); await settle();
    same(await drawn(), HIDDEN, 'the renamed file keeps them');
    // Off is remembered too.
    await m(() => map.command('toggle-hide-done')); await settle();
    await m(() => map.openPath('Other.forma')); await settle();
    await m(() => map.openPath('Plans.forma')); await settle();
    same(await drawn(), ALL, 'turned off: everything shows again');
    await page.close();
  });

  const ON = () => { try { localStorage.setItem('forma-branch-tabs', 'on'); } catch { /* none */ } };

  await part('Display panel: Hide Done switch, number on the button, "✓ N" mark, corner hint (desktop)', async () => {
    const { page, m, at } = await open(false, ON);
    const settle = () => page.waitForTimeout(300);
    const ui = () => m(() => map.displayUi());
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    await m(() => { map.setStatus(['A1', 'B'], 'done'); map.setStatus(['A'], 'done'); }); await settle();
    let u = await ui();
    ok(u.button && u.button.text === 'Display' && u.button.on === '0', `a Display button with no number (${JSON.stringify(u.button)})`);
    same([u.panel, u.hint, u.marks], [null, null, []], 'no panel, no hint, no mark');
    // Open the panel with a real click: Hide Done is the first row, off.
    await click(u.button);
    u = await ui();
    ok(u.panel && !u.panel.sheet, 'a popover opens under the button');
    same(u.panel.scope, 'this device only', 'it says it is for this device only');
    same(u.panel.rows.map((r) => [r.option, r.checked]), [['hide-done', false], ['times', true]], 'Hide Done is the first item, off; Time labels are on');
    same(u.panel.reset.off, true, 'Reset all is off while nothing is on');
    ok(u.button.expanded, 'the button says the panel is open');
    // The switch: A1 and B hide, the rest closes up, the button says 1.
    await click(u.panel.rows[0]);
    u = await ui();
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'A1 and B (Done) are hidden');
    same(u.panel.rows[0].checked, true, 'the switch is on');
    same(u.panel.rows[0].detail, '2 hidden', 'and says how many it hid');
    same([u.button.text, u.button.on], ['Display1', '1'], 'the button shows how many options are on');
    same(u.hint.text, '2 Done hidden · Show', 'the corner hint says how many');
    ok(!(await m(() => map.branchBar())).levels.includes('B'), 'B (hidden) is not a button of the level row');
    ok(u.hint.x < 200 && u.hint.y > 500, `at the bottom left (${Math.round(u.hint.x)}, ${Math.round(u.hint.y)})`);
    same(u.marks.map((x) => [x.title, x.text]).sort(), [['A', '✓ 1'], ['Central', '✓ 1']], 'A (A1 under it) and the central Node (B) carry a mark');
    same((await m(() => map.tabState(1))).formaDisplay, { hideDone: true, filter: {} }, 'the tab keeps it');
    // Esc closes the panel, nothing else changes.
    await page.keyboard.press('Escape'); await settle();
    u = await ui();
    same(u.panel, null, 'Esc closes the panel');
    same(u.button.expanded, false);
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'still hidden');
    // A click on a mark shows what is hidden under that Node only.
    const mark = u.marks.find((x) => x.title === 'A');
    await click(mark);
    u = await ui();
    same(await drawn(), ['A', 'A1', 'A2', 'Central', 'note:Shopping'], 'the click on A\'s mark shows A1 (B stays hidden)');
    same(u.hint.text, '1 Done hidden · Show', 'the hint counts one less');
    same(u.marks.map((x) => x.title), ['Central'], 'A has no mark now');
    same(await m(() => map.dimOf('A1')), '0.5', 'A1 is shown greyed, as the file has it (docs section 5)');
    // The panel again; a press outside closes it; Reset all turns everything off.
    await click(u.button);
    await page.mouse.click(600, 600); await settle();
    same((await ui()).panel, null, 'a press outside closes the panel');
    await click(u.button);
    u = await ui();
    same(u.panel.reset.off, false, 'Reset all works while an option is on');
    await click(u.panel.reset);
    u = await ui();
    same(await drawn(), ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'], 'Reset all: everything is back');
    ok((await m(() => map.branchBar())).levels.includes('B'), 'and B is a button again');
    same([u.button.text, u.hint, u.marks], ['Display', null, []], 'no number, no hint, no mark');
    ok(!('formaDisplay' in (await m(() => map.tabState(1)))), 'nothing kept for the tab');
    await page.keyboard.press('Escape'); await settle();
    // The corner hint: a click shows everything again.
    await m(() => map.command('toggle-hide-done')); await settle();
    u = await ui();
    same(u.hint.text, '2 Done hidden · Show', 'the command turns it on too, and the hint comes');
    await click(u.hint);
    u = await ui();
    same(await drawn(), ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'], 'a click on the hint shows them all');
    same(u.hint, null, 'and it goes');
    await page.close();
  });

  await part('Display panel: an option that is on keeps the top bar in sight (desktop)', async () => {
    const { page, m } = await open(false); // the smoke pages start with the bar off, as a user may leave it
    const settle = () => page.waitForTimeout(300);
    await m(() => map.setStatus(['B'], 'done')); await settle();
    same(await m(() => map.branchBar()), null, 'the bar is off');
    await m(() => map.command('toggle-hide-done')); await settle();
    const on = await m(() => map.branchBar());
    ok(on && on.display?.text === 'Display1', `Hide Done on: the bar shows, with its Display button saying 1 (${JSON.stringify(on?.display)})`);
    // Reset all in the panel turns the last option off: the bar (which the user had turned off) goes, and the panel with it.
    const btn = await m(() => map.displayUi().button);
    await page.mouse.click(btn.x, btn.y); await settle();
    const rst = (await m(() => map.displayUi())).panel.reset;
    await page.mouse.click(rst.x, rst.y); await settle();
    same([await m(() => map.branchBar()), (await m(() => map.displayUi())).panel], [null, null], 'Reset all: the bar goes, and no panel is left floating');
    await m(() => map.command('toggle-hide-done')); await settle();
    await m(() => map.command('toggle-hide-done')); await settle();
    same(await m(() => map.branchBar()), null, 'off again: the bar is off again');
    await page.close();
  });

  await part('Display panel: a sheet, a corner hint and a mark a finger can hit (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(300);
    const ui = () => m(() => map.displayUi());
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    await m(() => { map.setStatus(['A1', 'B'], 'done'); map.setStatus(['A'], 'done'); }); await settle();
    let u = await ui();
    ok(u.button && u.button.text === '☰' && u.button.w >= 44 && u.button.h >= 44, `a ☰ Display button, 44 px (${JSON.stringify(u.button)})`);
    await tap(u.button);
    u = await ui();
    ok(u.panel && u.panel.sheet, 'a sheet from the bottom');
    ok(u.panel.rows.every((r) => r.h >= 48), `its rows are 48 px (${u.panel.rows.map((r) => r.h)})`);
    await tap(u.panel.rows[0]);
    u = await ui();
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'a tap on Hide Done hides the Done Nodes');
    same(u.button.on, '1', 'the button carries a dot');
    await tap({ x: 20, y: 100 }); // the dark part above the sheet
    u = await ui();
    same(u.panel, null, 'a tap on the dark part closes the sheet');
    ok(u.hint && u.hint.h >= 44, `the hint is a 44 px target (${JSON.stringify(u.hint)})`);
    same(u.hint.text, '2 Done hidden · Show');
    // A finger on the mark of A shows A1.
    await tap(u.marks.find((x) => x.title === 'A'));
    same(await drawn(), ['A', 'A1', 'A2', 'Central', 'note:Shopping'], 'a tap on A\'s mark shows A1');
    await tap((await ui()).hint);
    same(await drawn(), ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'], 'a tap on the hint shows all');
    await page.close();
  });

  // The filters of the panel (HD3): Status, Priority and Tag, ticked in the panel; what does not fit hides and closes up.
  const SEED = () => { map.setPriority(['A1'], 1); map.setStatus(['A2'], 'wip'); map.tagNodes(['B'], 'home'); };

  await part('Display filters: status, priority and tag hide what does not fit, Reset all (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(300);
    const ui = () => m(() => map.displayUi());
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    const section = async (kind) => (await ui()).panel.sections.find((x) => x.option === kind);
    const choice = async (id) => (await ui()).panel.choices.find((x) => x.option === id);
    await m(SEED); await settle();
    let u = await ui();
    await click(u.button);
    u = await ui();
    same(u.panel.sections.map((x) => [x.option, x.said, x.open]), [['status', 'All', false], ['priority', 'All', false], ['tag', 'All', false]], 'three filters, none chosen, none open');
    same(u.panel.choices, [], 'no choices listed until a filter is opened');
    // Priority !1: A1 fits; A is kept greyed for the way to it; A2 and B hide and the rest closes up.
    await click(await section('priority'));
    u = await ui();
    same(u.panel.choices.map((x) => x.label), ['!1', '!2', '!3', 'None'], 'the priorities: !1 to !3 and none');
    await click(await choice('priority:1'));
    same(await drawn(), ['A', 'A1', 'Central', 'note:Shopping'], 'only !1 and the way to it');
    same(await m(() => map.dimOf('A')), '0.5', 'the way to it is greyed');
    same(await m(() => map.dimOf('A1')), null, 'what fits is drawn as usual');
    u = await ui();
    same([u.button.text, u.button.on], ['Display1', '1'], 'the button says 1');
    same(u.hint.text, '2 hidden · Show', 'the corner hint says how many, no "Done"');
    same((await section('priority')).said, '!1', 'the row says what is chosen');
    same((await choice('priority:1')).checked, true, 'and the choice is ticked');
    same((await m(() => map.tabState(1))).formaDisplay, { hideDone: false, filter: { priorities: [1] } }, 'the tab keeps it, the file does not');
    // Another filter: one list is open at a time; status WIP as well: a Node needs both, so nothing fits.
    await click(await section('status'));
    u = await ui();
    same(u.panel.sections.map((x) => x.open), [true, false, false], 'opening Status closes Priority\'s list');
    same(u.panel.choices.map((x) => x.label), ['Backlog', 'WIP', 'Done']);
    await click(await choice('status:wip'));
    same(await drawn(), ['Central', 'note:Shopping'], '!1 and WIP: nothing fits both');
    same((await ui()).button.on, '2', 'the button says 2');
    // Untick !1 (open it again): WIP alone shows A2.
    await click(await section('priority'));
    await click(await choice('priority:1'));
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'WIP alone: A2 and the way to it');
    // Tags come from the file, with how many Nodes have them.
    await click(await section('tag'));
    u = await ui();
    same(u.panel.choices.map((x) => x.label), ['#home'], 'the file\'s tags are listed');
    // A tag with Hide Done: both count.
    await click(await choice('tag:home'));
    same(await drawn(), ['Central', 'note:Shopping'], 'WIP and #home: nothing fits both');
    await click(await section('status')); await click(await choice('status:wip'));
    same(await drawn(), ['B', 'Central', 'note:Shopping'], '#home alone: B');
    // Esc closes the panel; the options stay; opening it again shows the lists shut and the words on the rows.
    await page.keyboard.press('Escape'); await settle();
    same(await drawn(), ['B', 'Central', 'note:Shopping'], 'still filtered');
    await click((await ui()).button);
    u = await ui();
    same(u.panel.sections.map((x) => [x.option, x.said, x.open]), [['status', 'All', false], ['priority', 'All', false], ['tag', '#home', false]], 'lists are shut, the Tag row says #home');
    // Reset all turns every filter off.
    await click(u.panel.reset);
    same(await drawn(), ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'], 'Reset all: everything is back');
    ok(!('formaDisplay' in (await m(() => map.tabState(1)))), 'nothing kept for the tab');
    // The corner hint turns a filter off too.
    await page.keyboard.press('Escape'); await settle();
    await m(() => map.command('toggle-hide-done')); await settle();
    await click((await ui()).button);
    await click(await section('status')); await click(await choice('status:done'));
    u = await ui();
    same(u.hint.text, '4 hidden · Show', 'Hide Done and Done only: everything that is not Done hides, so "hidden", not "Done hidden"');
    await click(u.hint);
    same(await drawn(), ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'], 'a click on the hint shows them all');
    await page.close();
  });

  await part('Display filters: rows of 48 px, ticks a finger can hit (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(300);
    const ui = () => m(() => map.displayUi());
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    await m(SEED); await settle();
    await tap((await ui()).button);
    let u = await ui();
    ok(u.panel.sections.length === 3 && u.panel.sections.every((r) => r.h >= 48), `the filter rows are 48 px (${u.panel.sections.map((r) => r.h)})`);
    await tap(u.panel.sections.find((x) => x.option === 'status'));
    u = await ui();
    ok(u.panel.choices.length === 3 && u.panel.choices.every((r) => r.h >= 48), `the choices are 48 px (${u.panel.choices.map((r) => r.h)})`);
    await tap(u.panel.choices.find((x) => x.option === 'status:wip'));
    same(await drawn(), ['A', 'A2', 'Central', 'note:Shopping'], 'a tap on WIP hides what is not WIP');
    u = await ui();
    ok(u.panel && u.panel.choices.find((x) => x.option === 'status:wip').checked, 'the sheet stays open with WIP ticked');
    await tap(u.panel.reset);
    same(await drawn(), ['A', 'A1', 'A2', 'B', 'Central', 'note:Shopping'], 'Reset all');
    await page.close();
  });
}
