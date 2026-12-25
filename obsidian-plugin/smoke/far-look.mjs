// The far look (speed plan V4c, docs/design/big-map-open.md section 6, owner choice A; src/space/far.ts, farcanvas.ts):
// zoomed far out, the words of the Nodes that cannot be read are grey bars, painted with their lines on one canvas under
// the SVG; nothing changes at a readable zoom. A tap, the note window, a drag, a box selection, the arrow keys, search and
// the minimap read the layout, so they work on the Nodes painted there. Real mouse and CDP touch in the real view.
export async function farLookChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const noBlank = async (m, what) => { const b = await m(() => map.blank()); same(b.slice(0, 5), [], `${what}: everything on screen is drawn (as an element or on the canvas)`); };
  /** A page with the map of 2,000 Nodes (titles are their ids), opened the first time: fitted whole. */
  const big = async (mobile, init) => {
    const o = await open(mobile, init);
    await o.m(() => map.seedBig('wide'));
    await o.m(() => map.timeOpen());
    if (mobile) await o.m(() => map.fitAll()); // (a phone's first open shows the middle, smoke/viewport.mjs)
    await settle(o.page);
    return o;
  };
  /** The view at [scale] with [title] in the middle, then a frame (the canvas paints before the next frame). */
  const look = async (m, title, scale) => { await m(([t, k]) => map.lookAt(t, k), [title, scale]); await m(() => map.frames()); };

  for (const mobile of [false, true]) await part(`far look: words too small to read are bars on one canvas (${mobile ? 'phone' : 'desktop'})`, async () => {
    const { m } = await big(mobile);
    const who = mobile ? 'phone' : 'desktop';
    const v0 = await m(() => map.viewport());
    ok(v0.scale < 0.1, `${who}: a first open fits the whole map (${v0.scale.toFixed(3)})`);
    const f0 = await m(() => map.far('b3s4l5'));
    ok(f0.shown && f0.painted > 1900, `${who}: the canvas shows and paints ${f0.painted} boxes`);
    ok(f0.mine && f0.ink, `${who}: a Node far below a main branch is painted (bar or line where its words are)`);
    const c0 = await m(() => map.drawnCount());
    ok(c0.boxes > 2000 && c0.drawn < 300, `${who}: fitted whole, ${c0.drawn} of ${c0.boxes} boxes have an element (fewer than 300, V4c)`);
    await noBlank(m, `${who}, fitted`);

    // 30 %: an ordinary Node's words are 3.9 px (bars). A main branch's would be 4.8 px: coming from far out they stay
    // bars (words come back above 5.5 px), coming from nearer they stay words (bars only below 4.5 px).
    await look(m, 'b0s0', 0.3);
    const leaf = await m(() => map.far('b0s0l0'));
    ok(leaf.shown && leaf.mine && leaf.ink, `${who}: at 30 % an ordinary Node is a bar (${JSON.stringify(leaf)})`);
    same((await m(() => map.far('b0'))).mine, true, `${who}: at 30 %, coming from far out, a main branch is still a bar`);
    await noBlank(m, `${who}, 30 %`);

    // 100 %: the words are back, nothing is painted.
    await look(m, 'b0s0', 1);
    const near = await m(() => map.far());
    same([near.shown, near.painted], [false, 0], `${who}: at 100 % the canvas is empty and hidden`);
    ok((await m(() => map.opacityOf('b0s0l0').group)) !== null, `${who}: at 100 % the Node is an element again`);
    await noBlank(m, `${who}, 100 %`);
    await look(m, 'b0s0', 0.3);
    same([(await m(() => map.far('b0'))).mine, (await m(() => map.far('b0s0l0'))).mine], [false, true], `${who}: at 30 %, coming from 100 %, a main branch keeps its words, an ordinary Node is a bar`);
    ok((await m(() => map.opacityOf('b0').group)) !== null, `${who}: …the main branch as an element`);
    await look(m, 'b0s0', 1);

    // Near the edge the look does not flip: 36 % (4.7 px) keeps words coming from 100 %, keeps bars coming from 30 %.
    await look(m, 'b0s0', 0.36);
    same((await m(() => map.far('b0s0l0'))).mine, false, `${who}: zooming out to 36 %, words stay (bars only below 4.5 px)`);
    await look(m, 'b0s0', 0.3);
    await look(m, 'b0s0', 0.36);
    same((await m(() => map.far('b0s0l0'))).mine, true, `${who}: zooming in to 36 %, bars stay (words only above 5.5 px)`);
    await noBlank(m, `${who}, 36 %`);
  });

  await part('far look: click, note window, drag, box selection and arrow keys on bars (desktop)', async () => {
    const { page, m } = await big(false);
    await m(() => map.setNoteOf('b0s1l3', 'A note on a Node seen from far'));
    await look(m, 'b0s1', 0.3);
    await settle(page);
    ok((await m(() => map.far('b0s1l2'))).mine, 'the Node to click is painted on the canvas');
    // A click selects the Node under the pointer (the canvas takes no pointer: the map finds the Node in the layout).
    const p = await m(() => map.point('b0s1l2'));
    await page.mouse.click(p.x, p.y);
    await settle(page);
    same(await m(() => map.selected()), ['b0s1l2'], 'a click on a bar selects its Node');
    const sel = await m(() => map.far('b0s1l2'));
    ok(!sel.mine && (await m(() => map.opacityOf('b0s1l2').group)) !== null, 'the selected Node is drawn in full, as an element');
    // The arrow keys walk the layout.
    await page.keyboard.press('ArrowDown'); await settle(page);
    same(await m(() => map.selected()), ['b0s1l3'], 'ArrowDown goes to the next Node');
    await page.keyboard.press('Escape'); await settle(page);

    // Resting the mouse on a Node with a note opens its window.
    await page.mouse.click(5, 400); await settle(page); // (nothing selected)
    const q = await m(() => map.point('b0s1l3', 'left'));
    await page.mouse.move(q.x, q.y, { steps: 3 });
    await page.waitForTimeout(900);
    const w = await m(() => map.preview());
    ok(w !== null && w.title === 'b0s1l3', `the note window opens on a painted Node (${JSON.stringify(w && w.title)})`);
    await page.mouse.move(5, 400); await settle(page);

    // A painted Node can be dragged (the drop follows the layout, as at any zoom).
    const from = await m(() => map.point('b0s1l5')), to = await m(() => map.point('b0s2'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 20, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    await settle(page);
    const parent = await m(() => { const walk = (t, p) => t.id === 'b0s1l5' ? p : (t.children?.attached ?? []).reduce((f, k) => f ?? walk(k, t.id), null); return walk(JSON.parse(map.current())[0].rootTopic, null); });
    ok(parent !== null && parent !== 'b0s1', `a painted Node can be dragged to another place (now under ${parent})`);
    await noBlank(m, 'after the drag');

    // A box from empty space over Nodes painted on the canvas selects them; each is then drawn as an element.
    await page.keyboard.press('Escape'); await settle(page);
    const a = await m(() => map.laidOut('b0s3l0')), b = await m(() => map.laidOut('b0s3l4'));
    const start = { x: Math.min(a.left, b.left) - 4, y: a.top - 2 };
    same(await m(([x, y]) => document.elementFromPoint(x, y)?.closest('g[data-id]')?.getAttribute('data-id') ?? null, [start.x, start.y]), null, 'the box starts on empty space');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(Math.max(a.right, b.right) + 4, b.bottom + 2, { steps: 6 });
    await page.mouse.up();
    await settle(page);
    const boxed = await m(() => map.selected());
    ok(['b0s3l0', 'b0s3l2', 'b0s3l4'].every((x) => boxed.includes(x)), `the box selects the painted Nodes it covers (${boxed.join(', ')})`);
    const missing = await m(([ids]) => ids.filter((id) => map.opacityOf(id).group === null || map.far(id).mine), [boxed]);
    same(missing, [], 'every selected Node is an element, not painted');
    await noBlank(m, 'after the box selection');
    await page.close();
  });

  await part('far look: zoom in with the wheel, search jump, minimap (desktop)', async () => {
    const { page, m } = await big(false, () => { try { localStorage.setItem('forma-minimap', 'on'); } catch { /* none */ } });
    await look(m, 'b5s5', 0.3);
    await settle(page);
    const mm = await m(() => map.minimap());
    ok(mm && mm.shown && mm.inked, 'the minimap shows and is drawn while the map is painted on the canvas');
    // Ctrl+wheel in, over the edge: the words come back at once (no finger or button is down).
    const c = await m(() => map.point('b5s5'));
    await page.mouse.move(c.x, c.y);
    await page.keyboard.down('Control');
    for (let i = 0; i < 12 && (await m(() => map.viewport())).scale < 0.6; i++) { await page.mouse.wheel(0, -100); await m(() => map.frames()); }
    await page.keyboard.up('Control');
    await settle(page);
    const s1 = (await m(() => map.viewport())).scale;
    ok(s1 > 0.45, `Ctrl+wheel zoomed in (${s1.toFixed(2)})`);
    same((await m(() => map.far())).painted, 0, 'past the edge every Node is words again');
    await noBlank(m, 'zoomed in with the wheel');
    // Back out, then search: the jump goes to 100 % with a flash, the Node selected.
    await look(m, 'Central', 0.05);
    await m(() => map.focus());
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type('b19s9l8'); await settle(page);
    await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    ok(await m(() => map.flashShown()), 'the Node searched for flashes');
    await settle(page);
    same(await m(() => map.selected()), ['b19s9l8'], 'and is selected');
    same(await m(() => map.far('b19s9l8')).then((f) => [f.mine, f.shown]), [false, false], 'at 100 % nothing is painted');
    await noBlank(m, 'after the jump');
    await page.close();
  });

  await part('far look: tap a bar, pinch in over the edge (phone)', async () => {
    const { page, m } = await big(true);
    await look(m, 'b0s1', 0.3);
    await settle(page);
    const p = await m(() => map.point('b0s1l2'));
    await page.touchscreen.tap(p.x, p.y);
    await settle(page);
    same(await m(() => map.selected()), ['b0s1l2'], 'phone: a tap on a bar selects its Node');
    ok(!(await m(() => map.far('b0s1l2'))).mine, 'phone: the selected Node is drawn in full');
    await page.touchscreen.tap(205, 120); await settle(page); // (empty space at the top: nothing selected)
    // Two fingers spread: while they are down the look stays; on letting go the words come back.
    const cdp = await page.context().newCDPSession(page);
    const pinch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d ? [{ id: 1, x: 205 - d, y: 450 }, { id: 2, x: 205 + d, y: 450 }] : [] });
    await pinch('touchStart', 30);
    for (const d of [45, 60, 75, 90, 105, 120]) { await pinch('touchMove', d); await page.waitForTimeout(32); }
    const held = await m(() => map.far());
    const s1 = (await m(() => map.viewport())).scale;
    ok(s1 > 0.45, `phone: the pinch zoomed in past the edge (${s1.toFixed(2)})`);
    ok(held.painted > 0, 'phone: while the fingers are down the look does not change under them');
    await noBlank(m, 'phone, pinching');
    await pinch('touchEnd', 0);
    await settle(page);
    same((await m(() => map.far())).painted, 0, 'phone: let go, the words are back');
    await noBlank(m, 'phone, after the pinch');
    await page.close();
  });
}
