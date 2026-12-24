// Summaries on the map (docs/design/boundary-summary.md, B3): made and typed, its bracket pulled, Nodes and the summary
// dragged; then with a finger on a phone. Real mouse, keys and touch in the real view.
export async function summaryChecks({ part, open, ok, same }) {
  const setup = async (mobile) => {
    const o = await open(mobile);
    const { page, m } = o;
    const settle = () => page.waitForTimeout(350);
    await m(() => { for (const t of ['A3', 'A4']) map.addLeaf(map.idOf('A'), t); map.select([]); }); await settle();
    const sums = () => m(() => map.summaries());
    const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
    const drag = async (from, to) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 });
      await page.mouse.up(); await settle();
    };
    return { ...o, settle, sums, shot, drag };
  };

  await part('summary: made, typed, a child, keys, its bracket pulled (desktop)', async () => {
    const { page, m, at, settle, sums, shot, drag } = await setup(false);
    const tree = await m(() => map.tree());
    await m(() => map.select(['A1', 'A2']));
    const a2 = await at('A2');
    await page.mouse.click(a2.x, a2.y, { button: 'right' }); await settle();
    await m(() => map.pick(['Summary'])); await settle();
    await page.keyboard.press('Control+a'); await page.keyboard.type('In short'); await page.keyboard.press('Enter'); await settle();
    same([await sums(), await m(() => map.tree()), await m(() => map.selected())], [[{ words: 'In short', nodes: ['A1', 'A2'] }], tree, ['In short']], 'typed at once, about the two');
    await shot('sum-desktop');
    let [b] = await m(() => map.brackets());
    const r = async (t) => m((x) => map.rect(x), t);
    const box = await r('In short'), a1 = await r('A1'), two = await r('A2');
    ok(b.left > Math.max(a1.right, two.right) && Math.abs(b.right - box.left) < 4 && b.top <= a1.top + 3 && b.bottom >= two.bottom - 3, `the bracket is between them and its Node: ${JSON.stringify([b, box, a1, two])}`);
    same(b.handles.length, 2, 'its Node is selected: its ends can be pulled');
    // Its child, and back by the arrow keys: in to what it is about, out again.
    await page.keyboard.press('Tab'); await settle(); await page.keyboard.press('Control+a'); await page.keyboard.type('why'); await page.keyboard.press('Enter'); await settle();
    ok((await r('why')).left > (await r('In short')).right, 'Tab: a Node under it');
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await settle();
    same(await m(() => map.selected()), ['A1'], 'left twice: the first Node it is about');
    await page.keyboard.press('ArrowRight'); await settle();
    same(await m(() => map.selected()), ['In short'], 'and right: the summary');
    // The lower end down over A3; Escape while pulling changes nothing.
    [b] = await m(() => map.brackets());
    const h = b.handles.find((x) => x.end === 'to');
    await drag(h, { x: h.x, y: (await r('A3')).bottom });
    same((await sums())[0].nodes, ['A1', 'A2', 'A3'], 'pulled down: about A3 too');
    ok((await m(() => map.brackets()))[0].handles.length === 2, 'and still the selected one');
    // A click on the bracket selects its Node; its menu is that Node's.
    await m(() => map.select([])); await settle();
    [b] = await m(() => map.brackets());
    const on = { x: (b.left + b.right) / 2 - 2, y: b.top + 14 };
    await page.mouse.click(on.x, on.y); await settle();
    same(await m(() => map.selected()), ['In short'], 'a click on the bracket');
    await page.mouse.click(on.x, on.y, { button: 'right' }); await settle();
    const menu = (await m(() => map.menu())).map((i) => i.title);
    ok(menu.includes('Add link…') && !menu.includes('Remove boundary'), `right-click on it: ${menu}`);
    await page.keyboard.press('Escape'); await settle();
    await page.close();
  });

  await part('summary: Nodes and the summary dragged, what is left (desktop)', async () => {
    const { page, m, at, settle, sums, drag, shot } = await setup(false);
    await m(() => { map.select(['A2', 'A3']); map.command('summary'); }); await settle();
    await page.keyboard.press('Enter'); await settle();
    const r = async (t) => m((x) => map.rect(x), t);
    // B let go on the summary's Node is under it; undone, let go between A2 and A3 it is one of what it is about.
    const node = await r('Summary');
    await drag(await at('B'), { x: node.left + 30, y: (node.top + node.bottom) / 2 });
    same([await sums(), (await r('B')).left > (await r('Summary')).right], [[{ words: 'Summary', nodes: ['A2', 'A3'] }], true], 'let go on it: under it');
    await shot('sum-child');
    await page.keyboard.press('Control+z'); await settle();
    const a2 = await r('A2'), a3 = await r('A3');
    await drag(await at('B'), { x: a2.left + 20, y: (a2.bottom + a3.top) / 2 });
    same((await sums())[0].nodes, ['A2', 'B', 'A3'], 'let go between them');
    // A search for its words goes to it; Delete of all it is about leaves its words.
    await page.keyboard.press('Control+f'); await settle(); await page.keyboard.type('Summary'); await settle(); await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.selected()), ['Summary'], 'found by its words');
    // The branch as a board does not draw it; a search closes the board for now and goes there.
    const a = await at('A');
    await page.mouse.click(a.x, a.y, { button: 'right' }); await settle();
    await m((p) => map.pick(p), ['Turn into', 'Turn into Kanban']); await settle();
    ok(await page.locator('[data-local-board]').count() === 1, 'a board');
    same((await m(() => map.brackets())).length, 0, 'not drawn in a board');
    await page.keyboard.press('Control+f'); await settle(); await page.keyboard.type('Summary'); await settle(); await page.keyboard.press('Enter'); await settle();
    same([await m(() => map.selected()), (await m(() => map.brackets())).length], [['Summary'], 1], 'found with the branch as a board');
    await m(() => map.undo()); await settle();
    await m(() => map.select(['A2', 'B', 'A3'])); await settle();
    await page.keyboard.press('Delete'); await settle();
    same([await sums(), await m(() => map.brackets()), (await m(() => map.tree())).includes('A(A1,Summary,A4)')], [[], [], true], 'all of them gone: its words stay as a Node');
    await page.keyboard.press('Control+z'); await settle();
    // Dragged away it is a plain Node, and the bracket is gone.
    const s = await r('Summary');
    await drag({ x: (s.left + s.right) / 2, y: (s.top + s.bottom) / 2 }, { x: s.left + 60, y: s.bottom + 260 });
    same([await sums(), (await m(() => map.tree())).endsWith('[Summary]')], [[], true], 'dragged to blank');
    await page.close();
  });

  await part('summary: made from the menu, pulled with a finger (phone)', async () => {
    const { page, m, at, settle, sums, shot } = await setup(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    await m(() => map.lookAt('A2', 1)); await settle();
    const a2 = await at('A2'); await page.touchscreen.tap(a2.x, a2.y); await settle();
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Summary'])); await settle();
    await page.keyboard.press('Control+a'); await page.keyboard.type('Short'); await page.keyboard.press('Enter'); await settle();
    same(await sums(), [{ words: 'Short', nodes: ['A2'] }], 'typed at once');
    await shot('sum-phone');
    const s = await at('Short'); await page.touchscreen.tap(s.x, s.y); await settle();
    const [b] = await m(() => map.brackets()), h = b.handles.find((x) => x.end === 'to'), a3 = await m(() => map.rect('A3'));
    // 12 px beside the drawn handle is still on it.
    const from = { x: h.x - 8, y: h.y + 12 }, to = { x: from.x, y: a3.bottom + 14 };
    await touch('touchStart', from);
    for (let i = 1; i <= 6; i++) await touch('touchMove', { x: from.x, y: from.y + ((to.y - from.y) * i) / 6 });
    await touch('touchEnd'); await settle();
    same((await sums())[0].nodes, ['A2', 'A3'], 'pulled with a finger');
    await shot('sum-phone2');
    await page.close();
  });
}
