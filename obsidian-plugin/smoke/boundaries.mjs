// Boundaries round Nodes on the map (docs/design/boundary-summary.md, B2; src/space/boundaries.ts): made, named, pulled,
// Nodes dragged in and out, removed; then with a finger on a phone. Real mouse, keys and touch in the real view.
const mid = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
export async function boundaryChecks({ part, open, ok, same }) {
  const setup = async (mobile) => {
    const o = await open(mobile);
    const { page, m } = o;
    const settle = () => page.waitForTimeout(400);
    await m(() => { for (const t of ['A3', 'A4']) map.addLeaf(map.idOf('A'), t); map.select([]); }); await settle();
    const round = async () => (await m(() => map.boundaries()));
    const drag = async (from, to) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 });
      await page.mouse.up(); await settle();
    };
    return { ...o, settle, round, drag };
  };

  await part('boundary: made, named, renamed, removed (desktop)', async () => {
    const { page, m, at, settle, round } = await setup(false);
    const a1 = await at('A1');
    await page.mouse.click(a1.x, a1.y);
    const a2 = await at('A2');
    await page.keyboard.down('Control'); await page.mouse.click(a2.x, a2.y); await page.keyboard.up('Control'); await settle();
    same(await m(() => map.selected()), ['A1', 'A2']);
    const tree = await m(() => map.tree());
    await page.mouse.click(a2.x, a2.y, { button: 'right' }); await settle();
    await m(() => map.pick(['Boundary'])); await settle();
    same(await round(), [{ name: '', nodes: ['A1', 'A2'] }], 'made round the two');
    ok(await m(() => map.boundaryInput()), 'its name is typed at once');
    const before = await m(() => map.rect('A1'));
    await page.keyboard.type('First step'); await settle();
    const input = await m(() => map.boundaryInput()), typed = (await m(() => map.drawnBoundaries()))[0].pieces[0];
    ok(input.left > typed.left && input.top >= typed.top - 2 && input.bottom <= before.top, `the text box is over the name, above the first Node: ${JSON.stringify([input, typed, before])}`);
    await page.keyboard.press('Enter'); await settle();
    same(await round(), [{ name: 'First step', nodes: ['A1', 'A2'] }]);
    same(await m(() => map.tree()), tree, 'no Node changed');
    let [f] = await m(() => map.drawnBoundaries());
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/desktop.png` });
    same([f.name, f.selected, f.handles.length], ['First step', true, 2], 'drawn with its name, selected');
    for (const t of ['A1', 'A2']) {
      const r = await m((x) => map.rect(x), t), p = f.pieces[0];
      ok(r.left > p.left && r.right < p.right && r.top > p.top && r.bottom < p.bottom, `${t} is inside it`);
    }
    ok((await m(() => map.rect('A3'))).top > f.pieces[0].bottom, 'A3 is below it');
    // Making and naming are two undo steps.
    await page.keyboard.press('Control+z'); await settle();
    same(await round(), [{ name: '', nodes: ['A1', 'A2'] }], 'undo: the name');
    await page.keyboard.press('Control+y'); await settle();
    same((await round())[0].name, 'First step', 'redo');
    // A click inside, on no Node, is no click on it: Nodes stay as easy to work with as before. Its name and edge are.
    const b = await m(() => map.point('Central')); await page.mouse.click(b.x, b.y); await settle();
    [f] = await m(() => map.drawnBoundaries());
    ok(!f.selected && f.handles.length === 0, 'a Node selected: the boundary is not');
    const p = f.pieces[0];
    await page.mouse.click(p.right - 4, (p.top + p.bottom) / 2); await settle();
    ok((await m(() => map.drawnBoundaries()))[0].selected && (await m(() => map.selected())).length === 0, 'a click on its edge selects it');
    await page.keyboard.press('Escape'); await settle();
    ok(!(await m(() => map.drawnBoundaries()))[0].selected, 'Escape');
    // A double-click on the name types it; Escape there keeps the old one.
    const name = { x: p.left + 24, y: p.top + 12 };
    await page.mouse.dblclick(name.x, name.y); await settle();
    same((await m(() => map.boundaryInput()))?.value, 'First step', 'a double-click on the name types it');
    await page.keyboard.type('Other'); await page.keyboard.press('Escape'); await settle();
    same((await round())[0].name, 'First step', 'Escape: the name stays');
    // A name of two lines (XMind can write one) is one line in the box, and only looking at it changes nothing.
    await m(() => map.boundaryTitle('First\nstep')); await settle();
    await page.mouse.dblclick(name.x, name.y); await settle();
    same((await m(() => map.boundaryInput()))?.value, 'First step', 'one line');
    await page.keyboard.press('Enter'); await settle();
    same((await round())[0].name, 'First\nstep', 'nothing typed: nothing changed');
    // Delete takes the boundary only.
    await page.keyboard.press('Delete'); await settle();
    same([await round(), await m(() => map.tree())], [[], tree], 'Delete: the Nodes stay');
    await page.keyboard.press('Control+z'); await settle();
    // Its right-click menu.
    await page.mouse.click(name.x, name.y, { button: 'right' }); await settle();
    same((await m(() => map.menu())).map((i) => i.title), ['Rename', 'Pitch', 'Remove boundary', undefined, 'Connect to…'], 'right-click on it');
    await m(() => map.pick(['Remove boundary'])); await settle();
    same([await round(), await m(() => map.tree())], [[], tree], 'removed');
    await page.close();
  });

  await part('boundary: ends pulled, Nodes dragged in and out, carried whole (desktop)', async () => {
    const { page, m, at, settle, round, drag } = await setup(false);
    const nodes = async () => (await round()).map((b) => b.nodes);
    await m(() => { map.select(['A2', 'A3']); map.command('boundary'); }); await settle();
    await page.keyboard.type('Mid'); await page.keyboard.press('Enter'); await settle();
    const frame = async () => (await m(() => map.drawnBoundaries()))[0];
    const handle = async (end) => (await frame()).handles.find((h) => h.end === end);
    // The lower end down over A4, and up again past A3: never past the other end.
    await drag(await handle('to'), { x: (await handle('to')).x, y: (await m(() => map.rect('A4'))).bottom });
    same(await nodes(), [['A2', 'A3', 'A4']], 'pulled down: A4 is in it');
    await drag(await handle('from'), { x: (await handle('from')).x, y: (await m(() => map.rect('A2'))).bottom + 2 });
    same(await nodes(), [['A3', 'A4']], 'the upper end down: A2 is out of it');
    // Escape while pulling: as it was.
    const h = await handle('from');
    await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x, h.y - 80, { steps: 4 });
    ok(await m(() => !!document.querySelector('.forma-boundary-pull')), 'the outline shows where it would be');
    await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
    same(await nodes(), [['A3', 'A4']], 'Escape: not changed');
    // B dragged over: into the boundary, let go inside it; then out again, let go above it.
    let p = (await frame()).pieces[0];
    const a3 = await m(() => map.rect('A3'));
    await drag(await at('B'), { x: a3.left + 20, y: p.top + 14 });
    same([await nodes(), await m(() => map.tree())].flat(2).join(' '), 'B A3 A4 Central(A(A1,A2,B,A3,A4)) [note:Shopping/- eggs/- milk]', 'let go inside at the top: B is the first in it');
    const a2 = await m(() => map.rect('A2'));
    p = (await frame()).pieces[0];
    await drag(await at('B'), { x: a2.left + 20, y: (a2.bottom + p.top) / 2 });
    same([await nodes(), await m(() => map.tree())].flat(2).join(' '), 'A3 A4 Central(A(A1,A2,B,A3,A4)) [note:Shopping/- eggs/- milk]', 'let go above it: the same order, and out of it');
    // Carried by its name: both Nodes, to a place above A1; the boundary goes with them.
    p = (await frame()).pieces[0];
    const a1 = await m(() => map.rect('A1'));
    await drag({ x: p.left + 24, y: p.top + 12 }, { x: a1.left + 20, y: a1.top - 3 });
    same([await nodes(), await m(() => map.tree())].flat(2).join(' '), 'A3 A4 Central(A(A3,A4,A1,A2,B)) [note:Shopping/- eggs/- milk]', 'carried by its name');
    ok((await frame()).selected, 'and is still the selected one');
    // Folded away and back; a copy of the branch has its own.
    const c = await at('A'); await page.mouse.click(c.x, c.y); await page.keyboard.press('/'); await settle();
    same((await m(() => map.drawnBoundaries())).length, 0, 'folded: not drawn');
    await page.keyboard.press('/'); await settle();
    same((await m(() => map.drawnBoundaries())).length, 1, 'unfolded');
    await page.close();
  });

  await part('boundary: long press, menu, name, pull and pan with a finger (phone)', async () => {
    const { page, m, at, settle, round } = await setup(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const slide = async (from, to) => {
      await touch('touchStart', from);
      for (let i = 1; i <= 6; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
      await touch('touchEnd'); await settle();
    };
    await m(() => map.lookAt('A2', 1)); await settle();
    const a2 = await at('A2'); await page.touchscreen.tap(a2.x, a2.y); await settle();
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Boundary'])); await settle();
    ok(await m(() => map.boundaryInput()), 'its name is typed at once');
    await page.keyboard.type('Phone'); await page.keyboard.press('Enter'); await settle();
    same(await round(), [{ name: 'Phone', nodes: ['A2'] }]);
    same(await m(() => map.boundaryMenu()), ['Rename', 'Remove boundary', '⋮'], 'the menu over it');
    // A finger near the lower handle pulls it over A3.
    let [f] = await m(() => map.drawnBoundaries());
    const h = f.handles.find((x) => x.end === 'to'), a3 = await m(() => map.rect('A3'));
    await slide({ x: h.x + 12, y: h.y + 6 }, { x: h.x + 12, y: a3.bottom + 6 });
    same((await round())[0].nodes, ['A2', 'A3'], 'pulled with a finger');
    // A tap on blank: none is selected. A finger that slides from its edge moves the map, nothing else.
    const blank = { x: 200, y: 640 };
    await page.touchscreen.tap(blank.x, blank.y); await settle();
    [f] = await m(() => map.drawnBoundaries());
    ok(!f.selected && (await m(() => map.boundaryMenu())) === null, 'a tap on blank');
    const p = f.pieces[0], was = await m(() => map.tree());
    await slide({ x: p.left + 20, y: p.top + 12 }, { x: p.left + 20, y: p.top + 92 });
    const [g] = await m(() => map.drawnBoundaries());
    ok(Math.abs(g.pieces[0].top - p.top - 80) < 12 && !g.selected, `the map moved with the finger: ${g.pieces[0].top - p.top}`);
    same(await m(() => map.tree()), was);
    // Carried by the name of the selected one: no multi-select after it.
    await page.touchscreen.tap(g.pieces[0].left + 24, g.pieces[0].top + 12); await settle();
    const from = (await m(() => map.drawnBoundaries()))[0].pieces[0], a1 = await m(() => map.rect('A1'));
    await slide({ x: from.left + 24, y: from.top + 12 }, { x: a1.left + 14, y: a1.top - 3 });
    same([await m(() => map.tree()), await m(() => map.multiMode()), await m(() => map.boundaryMenu())],
      [was.replace('A1,A2,A3', 'A2,A3,A1'), false, ['Rename', 'Remove boundary', '⋮']], 'carried by its name: selected again, its menu is there');
    await m(() => map.undo()); await settle();
    await page.touchscreen.tap(blank.x, blank.y); await settle();
    // A tap on its name selects it; Rename and Remove from the menu.
    await page.touchscreen.tap(g.pieces[0].left + 24, g.pieces[0].top + 12); await settle();
    ok((await m(() => map.drawnBoundaries()))[0].selected, 'a tap on its name');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone.png` });
    await m(() => map.clickButton('Rename')); await settle();
    same((await m(() => map.boundaryInput()))?.value, 'Phone');
    await page.keyboard.press('Escape'); await settle();
    await m(() => map.clickButton('Remove boundary')); await settle();
    same([await round(), await m(() => map.tree())], [[], was], 'removed; the Nodes stay');
    await page.close();
  });
}
