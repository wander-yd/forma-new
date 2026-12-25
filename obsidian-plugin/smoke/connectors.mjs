// Lines between two things (docs/design/connectors.md, C2; src/space/connectorlayer.ts): drawn from what is in the file, dashed to the
// Node in sight when an end is folded away, gone with what is hidden, following what is dragged, never in the way of a click or a
// finger. Real mouse, keys and touch in the real view. How a line runs and what it ends at are unit tests.
export async function connectorChecks({ part, open, ok, same }) {
  const by = (list, key) => list.find((l) => l.key === key);
  /** Is point [p] at the edge of rectangle [r] (a little off it)? */
  const near = (p, r, by = 12) => p.x > r.left - by && p.x < r.right + by && p.y > r.top - by && p.y < r.bottom + by;
  const middle = (l) => ({ x: (l.from.x + l.to.x) / 2, y: (l.from.y + l.to.y) / 2 });
  const setup = async (mobile) => {
    const o = await open(mobile);
    const settle = () => o.page.waitForTimeout(mobile ? 450 : 250);
    const lines = () => o.m(() => map.connectors());
    return { ...o, settle, lines, rect: (t) => o.m((x) => map.rect(x), t) };
  };

  await part('connectors: drawn, dashed to a folded Node, gone with what is hidden, undone (desktop)', async () => {
    const { page, m, settle, lines, rect } = await setup(false);
    await m(() => {
      map.addNotes([{ text: 'Budget', x: 380, y: -120, width: 120 }]);
      map.connect([{ from: 'A1', to: 'note:Shopping', words: 'buy first' }, { from: 'B', to: 'note:Budget', style: { 'line-color': '#E32C2D' } }, { from: 'A2', to: 'note:Shopping' }]);
      map.centreAt(200, 80, 1);
    }); await settle();
    const all = await lines();
    same(all.map((l) => [l.key, l.dashed, l.words, l.arrows, l.pale]), [['line0', false, 'buy first', 1, false], ['line1', false, '', 1, false], ['line2', false, '', 1, false]], 'three lines, an arrow at the end of each');
    ok(near(all[0].from, await rect('A1')) && near(all[0].to, await rect('note:Shopping')), `from A1 to the note: ${JSON.stringify(all[0])}`);
    same(await m(() => document.querySelector('g[data-connector="line1"] path').getAttribute('stroke')), '#E32C2D', 'in the colour XMind gave it');
    // Folded: the two that ended in the branch are one dashed line from A, with how many they are; open again, as before.
    await m(() => map.select(['A'])); await m(() => map.focus());
    await page.keyboard.press('/'); await settle();
    let now = await lines();
    same(now.map((l) => [l.dashed, l.words]).sort(), [[false, ''], [true, '2']], 'folded: one dashed line for the two');
    const dashed = now.find((l) => l.dashed), a = await rect('A');
    ok(near(dashed.from, { ...a, right: a.right + 30 }), `it comes from A: ${JSON.stringify([dashed, a])}`);
    await page.keyboard.press('/'); await settle();
    same(await lines(), all, 'open again: as they were');
    // Hide Done and one branch alone: a line with an end out of sight is not drawn.
    await m(() => map.setStatus(['A1'], 'done')); await m(() => map.command('toggle-hide-done')); await settle();
    same((await lines()).map((l) => l.key), ['line1', 'line2'], 'its line goes with the hidden A1');
    await m(() => map.command('toggle-hide-done')); await settle();
    same((await lines()).length, 3);
    await m(() => map.select(['A'])); await m(() => map.focus()); await page.keyboard.press('Control+;'); await settle();
    same((await lines()).length, 0, 'A alone: what the lines go to is not there');
    await page.keyboard.press('Control+;'); await settle();
    same((await lines()).length, 3, 'the whole map again');
    // A deleted Node takes its line along (C1); undo brings both back.
    await m(() => map.select(['B'])); await m(() => map.focus()); await page.keyboard.press('Delete'); await settle();
    same((await lines()).map((l) => l.key), ['line0', 'line2'], 'deleted with B');
    await page.keyboard.press('Control+z'); await settle();
    now = await lines();
    ok(by(now, 'line1') && near(by(now, 'line1').from, await rect('B')), 'undo: the line is back at B');
    await page.close();
  });

  await part('connectors: follow a drag, and take no click (desktop)', async () => {
    const { page, m, settle, lines, rect, at } = await setup(false);
    await m(() => {
      map.addFloating([{ id: 'tr', title: 'Trip', position: { x: 520, y: -60 }, children: { attached: [{ id: 'k1', title: 'Hotel' }] } }]);
      map.connect([{ from: 'Trip', to: 'note:Shopping' }, { from: 'Hotel', to: 'B' }]);
      map.centreAt(250, 80, 1); map.select([]);
    }); await settle();
    const before = await lines(), trip = await at('Trip'), box = await rect('Trip');
    // Half way: the lines go to the hand (from what is under it, dashed to it), the ones where it was are pale.
    await page.mouse.move(trip.x, trip.y); await page.mouse.down();
    await page.mouse.move(trip.x + 60, trip.y + 80, { steps: 5 }); await page.mouse.move(trip.x + 120, trip.y + 160, { steps: 5 });
    const moved = { left: box.left + 120, right: box.right + 120, top: box.top + 160, bottom: box.bottom + 160 };
    const carried = await m(() => map.connectors('.forma-connectors-carried'));
    same(carried.map((l) => [l.key, l.dashed, l.pale]), [['line0', false, false], ['line1', true, false]], 'both follow');
    ok(carried.every((l) => near(l.from, moved, 40)), `to the hand: ${JSON.stringify([carried, moved])}`);
    same((await lines()).filter((l) => l.pale).map((l) => l.key), ['line0', 'line1'], 'where they were: pale');
    await page.mouse.up(); await settle();
    const after = await lines();
    same(after.map((l) => [l.key, l.dashed, l.pale]), [['line0', false, false], ['line1', false, false]], 'let go: drawn as before');
    ok(near(after[0].from, await rect('Trip')) && near(after[0].to, await rect('note:Shopping')), 'from where it is now');
    await page.keyboard.press('Control+z'); await settle();
    same(await lines(), before, 'one undo: where they were');
    // A click on a line is a click on what is under it: here blank space, so nothing is selected.
    await m(() => map.select(['A'])); await settle();
    const p = middle(before[0]);
    same(await m(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-connector]'), [p.x, p.y]), false, 'a line takes no pointer');
    await page.mouse.click(p.x, p.y); await settle();
    same(await m(() => map.selected()), [], 'a click there is a click on blank');
    // Far out the words go, the line stays.
    await m(() => { map.connect([{ from: 'A', to: 'note:Shopping', words: 'later' }]); map.centreAt(250, 80, 1); }); await settle();
    same(by(await lines(), 'line2').words, 'later');
    await m(() => map.centreAt(250, 80, 0.2)); await settle();
    same([(await lines()).length, by(await lines(), 'line2').words], [3, ''], 'zoomed far out');
    await page.close();
  });

  await part('connectors: drawn, dashed, following a finger (phone)', async () => {
    const { page, m, at, settle, lines, rect } = await setup(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    await m(() => {
      map.addFloating([{ id: 'tr', title: 'Trip', position: { x: 60, y: 160 }, children: { attached: [{ id: 'k1', title: 'Hotel' }] } }]);
      map.connect([{ from: 'Trip', to: 'note:Shopping', words: 'needs' }, { from: 'Hotel', to: 'B' }]);
      map.centreAt(80, 120, 0.9); map.select([]);
    }); await settle();
    const before = await lines();
    same(before.map((l) => [l.dashed, l.words]), [[false, 'needs'], [false, '']]);
    // Folded from the menu, open again with a tap on its count.
    let box = await rect('Trip');
    await page.touchscreen.tap((box.left + box.right) / 2, (box.top + box.bottom) / 2); await settle();
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Fold'])); await settle();
    same((await lines()).map((l) => [l.key === 'line0', l.dashed]), [[true, false], [false, true]], 'folded: the line of Hotel is dashed');
    box = await rect('Trip');
    await page.touchscreen.tap(box.right + 11, (box.top + box.bottom) / 2); await settle();
    same((await lines()).map((l) => l.dashed), [false, false], 'open again');
    // Held, then dragged with a finger: the lines follow it.
    const p = await at('Trip');
    box = await rect('Trip');
    await touch('touchStart', p); await page.waitForTimeout(450);
    for (let i = 1; i <= 6; i++) await touch('touchMove', { x: p.x + 5 * i, y: p.y - 15 * i });
    const carried = await m(() => map.connectors('.forma-connectors-carried'));
    ok(carried.length === 2 && carried.every((l) => near(l.from, { left: box.left + 30, right: box.right + 30, top: box.top - 90, bottom: box.bottom - 90 }, 40)), `they follow the finger: ${JSON.stringify([carried, box])}`);
    await touch('touchEnd'); await settle();
    const after = await lines();
    ok(near(after[0].from, await rect('Trip')) && after[0].from.y < before[0].from.y - 60, `drawn where it is now: ${JSON.stringify([before[0], after[0]])}`);
    await page.close();
  });
}
