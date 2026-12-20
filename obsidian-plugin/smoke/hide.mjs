// Hide Done (docs/design/top-bar-display.md, HD1; src/space/hide.ts, src/space/display.ts): Done Nodes leave the layout and
// the rest closes up, a Done parent with work under it stays greyed, a jump shows a hidden Node, and the tab keeps it (never
// the file). The Display panel is HD2: this drives the command. Real mouse in the real view (desktop).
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
    await m(() => map.restoreTab(1, { file: 'Other.forma' }));
    ok(!('formaDisplay' in (await m(() => map.tabState(1)))), 'another file: nothing hidden');
    await page.close();
  });
}
