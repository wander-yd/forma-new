// Lines between two things (docs/design/connectors.md, C2; src/space/connectorlayer.ts): drawn from what is in the file, dashed to the
// Node in sight when an end is folded away, gone with what is hidden, following what is dragged, never in the way of a Node or a
// finger; and by hand (C3; src/space/connectors.ts): pulled from the dot or made from a menu, worded, an end put elsewhere, taken away;
// arrows, colour and bend, and its words found by the search (C4); kept when its things are cut, put in a note box or moved out (C5).
// Real mouse, keys and touch in the real view. How a line runs and what it ends at are unit tests.
export async function connectorChecks({ part, open, ok, same }) {
  const by = (list, key) => list.find((l) => l.key === key);
  /** Is point [p] at the edge of rectangle [r] (a little off it)? */
  const near = (p, r, by = 12) => p.x > r.left - by && p.x < r.right + by && p.y > r.top - by && p.y < r.bottom + by;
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

  await part('connectors: follow a drag, and are picked by a click (desktop)', async () => {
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
    // A click on a line selects it and no Node; the elements themselves take no pointer.
    await m(() => map.select(['A'])); await settle();
    const p = before[0].mid;
    same(await m(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-connector]'), [p.x, p.y]), false, 'a line takes no pointer');
    await page.mouse.click(p.x, p.y); await settle();
    same([await m(() => map.selected()), (await lines()).map((l) => l.selected)], [[], [true, false]], 'the line is selected');
    await page.mouse.click(p.x, p.y + 60); await settle();
    same((await lines()).filter((l) => l.selected).length, 0, 'a click on blank: none is');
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

  const pull = async (page, from, to, up = true) => {
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 3 });
    if (up) await page.mouse.up();
  };

  await part('connectors: pulled from the dot to a thing or to a new note (desktop)', async () => {
    const { page, m, settle, lines, rect, at } = await setup(false);
    const tools = () => m(() => map.connectTools()), joined = () => m(() => map.joined());
    await m(() => map.centreAt(200, 80, 1)); await settle();
    const a1 = await at('A1'), note = await at('note:Shopping');
    await page.mouse.click(a1.x, a1.y); await settle();
    const { dot } = await tools(), r = await rect('A1');
    ok(dot && Math.abs(dot.x - (r.left + r.right) / 2) < 1 && dot.y > r.bottom && dot.y < r.bottom + 12, `a dot under it: ${JSON.stringify([dot, r])}`);
    await pull(page, dot, note, false); await settle();
    let t = await tools();
    ok(t.hand && t.target && Math.abs(t.target.left - (await rect('note:Shopping')).left) < 6, 'a line follows the hand, what it would go to lights up');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pull.png` });
    await page.mouse.up(); await settle();
    same([await joined(), await m(() => map.selected())], [['A1 > note:Shopping'], []], 'connected');
    let [l] = await lines(); t = await tools();
    ok(l.selected && t.ends.length === 2 && !t.dot && !t.hand, `the line is selected, its ends can be pulled: ${JSON.stringify(t)}`);
    await page.keyboard.press('Control+z'); await settle();
    same([(await joined()).length, (await tools()).ends.length], [0, 0], 'one undo');
    // Pulled again to the same thing, the other way: the line there is selected, there is no second.
    await page.keyboard.press('Control+y'); await settle();
    await page.mouse.click(note.x, note.y); await settle(); // (into its words: the dot is there too)
    await pull(page, (await tools()).dot, a1); await settle();
    [l] = await lines();
    same([await joined(), l.selected], [['A1 > note:Shopping'], true], 'one line between two things');
    // Escape on the way: nothing. Let go on empty space: a note there, typed in at once, one step with its line.
    const b = await at('B'), blank = { x: b.x + 20, y: b.y + 170 };
    await page.mouse.click(b.x, b.y); await settle();
    await pull(page, (await tools()).dot, a1, false); await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
    same([(await joined()).length, (await tools()).hand], [1, false], 'Escape puts it back');
    await page.mouse.click(b.x, b.y); await settle();
    await pull(page, (await tools()).dot, blank); await settle();
    await page.keyboard.type('Ask Ben'); await page.mouse.click(blank.x + 250, blank.y + 60); await settle();
    same(await joined(), ['A1 > note:Shopping', 'B > note:Ask Ben'], 'a note with a line from B');
    await page.keyboard.press('Control+z'); await settle();
    same([await joined(), await m(() => map.tree().includes('Ask Ben'))], [['A1 > note:Shopping'], false], 'one undo takes both');
    // Nothing typed: no note and no line.
    await page.mouse.click(b.x, b.y); await settle();
    await pull(page, (await tools()).dot, blank); await settle();
    await page.mouse.click(blank.x + 250, blank.y + 60); await settle();
    same(await joined(), ['A1 > note:Shopping'], 'left empty: no trace');
    await page.close();
  });

  await part('connectors: text, an end put elsewhere, removed, from the menu (desktop)', async () => {
    const { page, m, settle, lines, rect, at } = await setup(false);
    const tools = () => m(() => map.connectTools()), joined = () => m(() => map.joined());
    await m(() => map.centreAt(200, 80, 1)); await settle();
    const [a1, b, note] = [await at('A1'), await at('B'), await at('note:Shopping')];
    // Connect to… waits for a click; Escape ends it, a click on the thing itself or on blank does not.
    await page.mouse.click(a1.x, a1.y, { button: 'right' }); await settle();
    await m(() => map.pick(['Connect to…'])); await settle();
    ok(/Click what to connect to/.test((await tools()).strip), 'it says so');
    await page.keyboard.press('Escape'); await settle();
    same((await tools()).strip, null, 'Escape');
    await m(() => { map.select(['A1']); map.command('connect-to'); });
    await page.mouse.click(a1.x, a1.y); await settle();
    ok((await tools()).strip, 'not to itself: it still waits');
    await page.mouse.move(note.x, note.y); await settle();
    ok((await tools()).target, 'what is under the mouse lights up');
    await page.mouse.click(note.x, note.y); await settle();
    same([await joined(), (await tools()).strip], [['A1 > note:Shopping'], null]);
    // Its words, by F2 and by a double-click.
    await page.keyboard.press('F2'); await page.keyboard.type('buy first'); await settle();
    same((await tools()).box, 'buy first');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/words.png` });
    await page.keyboard.press('Enter'); await settle();
    let [l] = await lines();
    same([l.words, l.selected, await joined()], ['buy first', true, ['A1 > note:Shopping: buy first']]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/selected.png` });
    await page.mouse.dblclick(l.mid.x, l.mid.y); await settle();
    same((await tools()).box, 'buy first', 'a double-click types them');
    await page.keyboard.press('Escape'); await settle();
    // An end pulled to B: the same line, elsewhere. On blank it goes back.
    const end = async (to) => { const e = (await tools()).ends; await pull(page, e[1], to); await settle(); };
    await end(b);
    same(await joined(), ['A1 > B: buy first'], 'to B now');
    await end({ x: b.x + 30, y: b.y + 170 });
    same(await joined(), ['A1 > B: buy first'], 'let go on blank: back');
    ok(near((await lines())[0].to, await rect('B')), 'drawn to B');
    await page.keyboard.press('Control+z'); await settle();
    same(await joined(), ['A1 > note:Shopping: buy first'], 'one undo');
    // The menu of a line, and Go to other end.
    [l] = await lines();
    await page.mouse.click(l.mid.x, l.mid.y, { button: 'right' }); await settle();
    same((await m(() => map.menu())).filter((e) => e.title).map((e) => e.title), ['Text', 'Arrow', 'Colour', 'Go to other end', 'Remove connector']);
    await m(() => map.pick(['Go to other end'])); await settle();
    same((await m(() => map.selected())).length, 1, 'one of its ends is selected');
    [l] = await lines();
    await page.mouse.click(l.mid.x, l.mid.y); await settle();
    await page.keyboard.press('Delete'); await settle();
    same([await joined(), await m(() => ['A1', 'note:Shopping'].every((t) => map.tree().includes(t.replace('note:', ''))))], [[], true], 'the line goes, the things stay');
    // Two selected: Connect.
    await m(() => { map.select(['A1', 'B']); map.command('connect'); }); await settle();
    same(await joined(), ['A1 > B']);
    await page.close();
  });

  await part('connectors: a Boundary, and an end that is folded away (desktop)', async () => {
    const { page, m, settle, lines, at } = await setup(false);
    const tools = () => m(() => map.connectTools()), joined = () => m(() => map.joined());
    await m(() => { map.select(['A1', 'A2']); map.command('boundary'); }); await settle();
    await page.keyboard.type('Steps'); await page.keyboard.press('Enter'); await settle();
    await m(() => map.centreAt(200, 80, 1)); await settle();
    // The dot of the selected Boundary; then one pulled to it: anywhere in it that is no Node.
    const b = await at('B');
    await pull(page, (await tools()).dot, b); await settle();
    const [first] = await joined();
    ok(first.endsWith(' > B') && (await lines())[0].selected, `from the Boundary: ${first}`);
    await page.keyboard.press('Delete'); await settle();
    const [f] = await m(() => map.drawnBoundaries()), edge = { x: f.pieces[0].right - 3, y: (f.pieces[0].top + f.pieces[0].bottom) / 2 };
    await page.mouse.click(b.x, b.y); await settle();
    await pull(page, (await tools()).dot, edge); await settle();
    same([(await joined()).length, (await joined())[0].startsWith('B > ')], [1, true], 'to the Boundary');
    // Two lines that end in a folded branch are one there: it goes to its other end, but is not worded or removed as one.
    await m(() => { map.connect([{ from: 'A1', to: 'note:Shopping' }, { from: 'A2', to: 'note:Shopping' }]); map.select(['A']); map.focus(); }); await settle();
    await page.keyboard.press('/'); await settle();
    const l = (await lines()).find((x) => x.words === '2');
    await page.mouse.click(l.mid.x, l.mid.y); await settle();
    await page.keyboard.press('Delete'); await settle();
    same([(await joined()).length, (await tools()).ends.length], [3, 0], 'both stay, no ends to pull');
    await page.mouse.click(l.mid.x, l.mid.y, { button: 'right' }); await settle();
    same((await m(() => map.menu())).map((e) => e.title), ['Go to other end'], 'its menu');
    // The one from B to the Boundary, dashed to A: its end at B is not to be put on A, where it would have no length. Hidden, it is let go of.
    await m(() => map.closeMenu());
    const had = await joined(), own = (await lines()).find((x) => x.dashed && x.words === '');
    await page.mouse.click(own.mid.x, own.mid.y); await settle();
    const { ends } = await tools(), a = await at('A');
    await pull(page, ends[0], a, false); await settle();
    same((await tools()).target, null, 'A does not light up');
    await page.mouse.up(); await settle();
    same([await joined(), (await lines()).filter((x) => x.selected).length], [had, 1], 'the end goes back');
    await m(() => { map.setStatus(['B'], 'done'); map.command('toggle-hide-done'); }); await settle();
    await m(() => map.command('toggle-hide-done')); await settle();
    same((await lines()).filter((x) => x.selected).length, 0, 'hidden and shown again: not selected');
    await page.mouse.click(l.mid.x, l.mid.y, { button: 'right' }); await settle();
    await m(() => map.pick(['Go to other end'])); await settle();
    const [to] = await m(() => map.selected());
    ok(['A1', 'A2', 'note:Shopping'].includes(to), `gone to ${to}`);
    await page.close();
  });

  await part('connectors: a press on a card is a press on its board (desktop)', async () => {
    const { page, m, settle, at } = await setup(false);
    await m(() => map.addLeaf(map.idOf('A1'), 'Card')); await settle();
    const a = await at('A'), joined = () => m(() => map.joined());
    await page.mouse.click(a.x, a.y, { button: 'right' }); await m(() => map.pick(['Turn into', 'Turn into Kanban'])); await settle();
    await m(() => { map.centreAt(300, 120, 1); map.select(['B']); map.command('connect-to'); }); await settle();
    const card = await page.locator('[data-local-board] [data-task]').first().boundingBox(), tree = await m(() => map.tree());
    await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2); await settle();
    same([await joined(), await m(() => map.tree())], [['B > A'], tree], 'to the board; the card is not opened or changed');
    await m(() => { map.select(['note:Shopping']); map.command('connect-to'); }); await settle();
    await page.mouse.click(card.x + 10, card.y + 10, { button: 'right' }); await settle();
    same([(await m(() => map.connectTools())).strip, await m(() => map.menu()), (await joined()).length], [null, null, 1], 'a right-click ends it');
    await page.close();
  });

  await part('connectors: made, worded, moved and removed with a finger (phone)', async () => {
    const { page, m, settle, lines, rect, at } = await setup(true);
    const tools = () => m(() => map.connectTools()), joined = () => m(() => map.joined()), tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    await m(() => map.centreAt(120, 90, 0.75)); await settle();
    await tap(await at('A'));
    same((await tools()).dot, null, 'no dot on a phone');
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Connect to…'])); await settle();
    ok(/^Tap what to connect to/.test((await tools()).strip), 'it says so');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-strip.png` });
    await tap(await at('note:Shopping'));
    same([await joined(), (await tools()).strip], [['A > note:Shopping'], null]);
    await tap({ x: 190, y: 560 });
    ok(!(await lines())[0].selected, 'a tap on blank: not selected');
    // A tap beside it takes it: Text and Remove are there.
    const [l] = await lines(); await tap({ x: l.mid.x + 8, y: l.mid.y });
    ok((await lines())[0].selected, 'selected');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone.png` });
    await m(() => map.clickButton('Text')); await settle(); await page.keyboard.type('needs'); await page.keyboard.press('Enter'); await settle();
    same(await joined(), ['A > note:Shopping: needs']);
    const e = (await tools()).ends[1], b = await at('B');
    await touch('touchStart', e); for (let i = 1; i <= 6; i++) await touch('touchMove', { x: e.x + ((b.x - e.x) * i) / 6, y: e.y + ((b.y - e.y) * i) / 6 });
    ok((await tools()).target, 'what it would go to lights up');
    await touch('touchEnd'); await settle();
    same(await joined(), ['A > B: needs'], 'its end pulled to B');
    ok(near((await lines())[0].to, await rect('B')), 'drawn there');
    await m(() => map.clickButton('Remove')); await settle();
    same(await joined(), []);
    await page.close();
  });

  /** How a line looks on the page, and what the file says about it. */
  const looks = (m) => m(() => [...document.querySelectorAll('svg g[data-connector]')].map((g) => {
    const [line, heads] = g.querySelectorAll('path:not([stroke-opacity])');
    return { colour: line.getAttribute('stroke'), arrows: (heads?.getAttribute('d').match(/M/g) ?? []).length };
  }));

  await part('connectors: arrows, colour, bend, and found by search (desktop)', async () => {
    const { page, m, settle, lines, rect } = await setup(false);
    const tools = () => m(() => map.connectTools());
    await m(() => { map.connect([{ from: 'A1', to: 'note:Shopping', words: 'buy first' }]); map.centreAt(200, 80, 1); map.select([]); }); await settle();
    const menu = async (path) => {
      const [l] = await lines();
      await page.mouse.click(l.mid.x, l.mid.y, { button: 'right' }); await settle();
      await m((p) => map.pick(p), path); await settle();
    };
    await menu(['Arrow', 'Both ends']);
    same((await looks(m))[0].arrows, 2);
    await menu(['Arrow', 'None']);
    same((await looks(m))[0].arrows, 0);
    await menu(['Colour', 'Red']);
    same((await looks(m))[0].colour, '#e05a47');
    await page.keyboard.press('Control+z'); await settle();
    same((await looks(m))[0], { colour: 'var(--forma-text-muted, #6b7280)', arrows: 0 }, 'one undo takes the colour back');
    // Bent by its middle: the middle goes as far as the mouse, the file keeps it, and the words are typed by a double-click all the same.
    let [l] = await lines();
    await page.mouse.click(l.mid.x, l.mid.y); await settle();
    const was = l.mid, to = { x: was.x, y: was.y - 120 }; // (up: by the bottom edge the map would run under it)
    await pull(page, was, to, false); await settle();
    ok((await tools()).hand, 'it follows the mouse');
    await page.mouse.up(); await settle();
    [l] = await lines();
    const through = await m(([x, y]) => map.farFrom(x, y), [to.x, to.y]);
    ok(through < 3 && l.selected, `it goes through where it was pulled to: ${through}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/bent.png` });
    await page.mouse.dblclick(l.mid.x, l.mid.y); await settle();
    same((await tools()).box, 'buy first', 'a double-click still types the words');
    await page.keyboard.press('Escape'); await settle();
    // It keeps its shape when a thing moves.
    const off = async () => {
      const [x] = await lines(), a = await rect('A1'), b = await rect('note:Shopping');
      return { x: x.mid.x - (a.left + a.right + b.left + b.right) / 4, y: x.mid.y - (a.top + a.bottom + b.top + b.bottom) / 4 };
    };
    const before = await off();
    await m(() => map.addLeaf(map.idOf('A'), 'More')); await settle();
    const after = await off();
    ok(Math.abs(after.x - before.x) < 15 && Math.abs(after.y - before.y) < 15, `the same bow: ${JSON.stringify([before, after])}`);
    [l] = await lines();
    await page.mouse.click(l.mid.x, l.mid.y, { button: 'right' }); await settle();
    same((await m(() => map.menu())).filter((e) => e.title).map((e) => e.title), ['Text', 'Arrow', 'Colour', 'Reset shape', 'Go to other end', 'Remove connector']);
    await m(() => map.pick(['Reset shape'])); await settle();
    const straight = await off();
    ok(Math.abs(straight.y) < 60, `its own way again: ${JSON.stringify(straight)}`);
    // Search: its words find it, also with an end folded away; it is opened, in the middle and selected.
    await m(() => { map.select(['A']); map.focus(); }); await page.keyboard.press('/'); await settle();
    same((await lines())[0].dashed, true, 'folded away');
    await m(() => map.centreAt(2000, 2000, 1)); await settle();
    await page.keyboard.press('Control+f'); await page.keyboard.type('buy'); await settle();
    const row = page.locator('.forma-search-row').first();
    same(await row.locator('.forma-search-title').textContent(), 'buy first');
    same(await row.locator('.forma-search-trail').textContent(), 'Connector: A1 → Shopping');
    await page.keyboard.press('Enter'); await settle(); await page.waitForTimeout(100);
    [l] = await lines();
    const size = page.viewportSize();
    same([l.dashed, l.selected, await m(() => map.selected())], [false, true, []], 'opened and selected');
    ok(Math.abs(l.mid.x - size.width / 2) < 80 && Math.abs(l.mid.y - size.height / 2) < 80, `in the middle: ${JSON.stringify([l.mid, size])}`);
    await page.close();
  });

  await part('connectors: arrows, colour and search with a finger (phone)', async () => {
    const { page, m, settle, lines } = await setup(true);
    const tools = () => m(() => map.connectTools()), tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    await m(() => { map.connect([{ from: 'A', to: 'note:Shopping', words: 'needs' }]); map.centreAt(120, 90, 0.75); }); await settle();
    await tap((await lines())[0].mid);
    await m(() => map.clickButton('Arrow')); await settle(); await m(() => map.pick(['Both ends'])); await settle();
    await m(() => map.clickButton('Colour')); await settle(); await m(() => map.pick(['Blue'])); await settle();
    same((await looks(m))[0], { colour: '#3d7fd6', arrows: 2 });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-look.png` });
    // A finger on the selected line moves the map: it bends on a desktop only.
    const [was] = await lines(), from = { x: was.mid.x, y: was.mid.y };
    await touch('touchStart', from); for (let i = 1; i <= 6; i++) await touch('touchMove', { x: from.x, y: from.y + 15 * i }); await touch('touchEnd'); await settle();
    const [now] = await lines();
    ok(Math.abs(now.mid.y - was.mid.y - 90) < 30, `the map moved: ${JSON.stringify([was.mid, now.mid])}`);
    same(await m(() => map.lineLooks()), [{ arrow: 'both', color: 3 }]);
    // Search from its button.
    await tap({ x: 190, y: 560 });
    await tap(await m(() => map.searchButton())); await page.keyboard.type('need'); await settle();
    const found = await page.locator('.forma-search-row').first().boundingBox();
    ok(found.height >= 44, `a row a finger tall: ${found.height}`);
    await tap({ x: found.x + found.width / 2, y: found.y + found.height / 2 });
    ok((await lines())[0].selected, 'found and selected');
    await page.close();
  });

  /** Each line's name, words and dashes, and what it is drawn between: the first of [things] at its start and at its end. */
  const between = async (m, lines, things) => {
    const rects = [];
    for (const t of things) { const r = await m((x) => map.rect(x), t).catch(() => null); if (r) rects.push([t, r]); }
    const at = (p) => rects.find(([, r]) => near(p, r, 14))?.[0] ?? `nothing at ${JSON.stringify(p)}`;
    return (await lines()).map((l) => `${l.key} ${at(l.from)} > ${at(l.to)}${l.dashed ? ' dashed' : ''}${l.words ? `: ${l.words}` : ''}`).sort();
  };

  await part('connectors: kept by cut and paste, a note box and a file of its own (desktop)', async () => {
    const { page, m, lines, at } = await setup(false);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(150); };
    const drawn = (...things) => between(m, lines, things);
    await m(() => { map.connect([{ from: 'A1', to: 'note:Shopping', words: 'buy first' }, { from: 'B', to: 'A2' }]); map.centreAt(200, 80, 1); }); await settle();
    const was = ['line0 A1 > note:Shopping: buy first', 'line1 B > A2'], all = ['A1', 'A2', 'B', 'note:Shopping'];
    same(await drawn(...all), was);
    // Cut and pasted under B: the line comes along.
    await m(() => map.select(['A1'])); await m(() => map.focus());
    await m(() => map.key('Mod', 'X')); await settle();
    same(await drawn(...all), ['line1 B > A2'], 'cut: its line goes with it');
    await m(() => map.select(['B'])); await m(() => map.focus());
    await m(() => map.key('Mod', 'V')); await settle();
    same([await drawn(...all), await m(() => map.joined())], [was, ['B > A2', 'A1 > note:Shopping: buy first']], 'pasted: it is back');
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await settle();
    same(await drawn(...all), was, 'two undos');
    const menu = async (...path) => {
      const a = await at('A');
      await page.mouse.click(a.x, a.y, { button: 'right' }); await settle();
      await m((p) => map.pick(p), path); await settle();
    };
    // A becomes a note box: both lines are drawn to it; a mind map again, to the Nodes.
    const away = ['line0 A > note:Shopping: buy first', 'line1 B > A'];
    await menu('Turn into', 'Back to note');
    same(await drawn('A', 'B', 'note:Shopping'), away, 'to the note');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/note.png` });
    await menu('Turn into', 'Turn each paragraph into a node');
    same(await drawn(...all), was, 'to the Nodes');
    // Moved to its own file: to the door; brought back, to the Nodes.
    await menu('More', 'Move to its own file');
    same(await drawn('A', 'B', 'note:Shopping'), away, 'to the door');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/door.png` });
    await menu('More', 'Bring back into this map');
    same(await drawn(...all), was, 'to the Nodes again');
    await page.close();
  });

  await part('connectors: kept by a file of its own, cut and paste (phone)', async () => {
    const { page, m, lines, at } = await setup(true);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(450); };
    const tap = async (t) => { const p = await at(t); await page.touchscreen.tap(p.x, p.y); await settle(); };
    const more = async (...path) => { await m(() => map.clickButton('⋮')); await m((p) => map.pick(p), path); await settle(); };
    await m(() => { map.connect([{ from: 'A1', to: 'B', words: 'needs' }]); map.centreAt(120, 90, 0.75); map.select([]); }); await settle();
    const was = ['line0 A1 > B: needs'], away = ['line0 A > B: needs'];
    same(await between(m, lines, ['A1', 'B']), was);
    await tap('A'); await more('Move to its own file');
    same(await between(m, lines, ['A', 'B']), away, 'to the door');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-door.png` });
    await more('More', 'Bring back into this map'); // (A is still selected)
    same(await between(m, lines, ['A1', 'B']), was, 'brought back');
    await tap('A1'); await m(() => map.clickButton('Cut')); await settle();
    same(await lines(), [], 'cut');
    await tap('B'); await m(() => map.clickButton('Paste')); await settle();
    same(await between(m, lines, ['A1', 'B']), was, 'pasted under B');
    await page.close();
  });
}
