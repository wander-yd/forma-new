// Boards and Sprint boxes zoomed far out (G3 of docs/design/grey-boards.md, owner choice A; src/space/ghost.ts, ghostread.ts,
// far.ts, farcanvas.ts): when their cards' words cannot be read they are painted on the canvas of the far look as a grey
// outline (frame, cells, each card in place, the coloured dots, the words as grey bars) and not built. A click or tap
// selects one (it is then built and drawn as itself), nothing dropped on one lands in it, zooming in builds it, a light or
// dark theme is followed, and opening again far out builds none of them (the outlines are kept on the device with the
// sizes). Real mouse and CDP touch in the real view. GREY_SHOTS=<folder> saves pictures of the look.
export async function greyBoardChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const shot = async (page, name) => { if (process.env.GREY_SHOTS) await page.screenshot({ path: `${process.env.GREY_SHOTS}/${name}.png` }); };
  /** [a] and [b] (r, g, b) differ clearly. */
  const differ = (a, b) => a.length >= 3 && b.length >= 3 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 30;
  const rgbOf = (css) => (/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(css) ?? []).slice(1).map(Number);
  const near = (a, b) => a.length >= 3 && b.length >= 3 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 40;
  /** The map at [scale] with board [id]'s top-left corner a little inside the view. */
  const lookAtBoard = async (m, id, scale, inset = 30) => {
    const b = await m(([i]) => JSON.parse(map.layoutKey()).find((x) => x[0] === i), [id]);
    await m(([x, y, k]) => map.look(x, y, k), [b[1] - inset / scale, b[2] - inset / scale, scale]);
    await m(() => map.frames());
  };

  for (const mobile of [false, true]) await part(`grey boards: boards and Sprint boxes zoomed far out are grey outlines (${mobile ? 'phone' : 'desktop'})`, async () => {
    const who = mobile ? 'phone' : 'desktop';
    const { page, m } = await open(mobile);
    const nb = mobile ? 6 : 13;
    await m(() => map.seedMixed());
    await m(([k]) => map.seedBoards(k), [nb]);
    const sprints = mobile ? [] : await m(() => { const [first] = map.seedSprints(20); map.pinTo(['b19s9l0', 'b19s9l1', 'b19s9l2'], first); return map.sprintBoxIds(); });
    const openMs = await m(() => map.timeOpen()); // a first open: fitted whole, far out
    if (mobile) await m(() => map.fitAll()); // (a phone's first open shows the middle, smoke/viewport.mjs)
    await settle(page);
    const st = await m(() => map.panelStats());
    console.log(`grey boards, ${who}: first open ${openMs.toFixed(0)} ms, reading ${st.boards.measured} board and ${st.sprints.measured} Sprint box outlines took ${(st.boards.outlineMs + st.sprints.outlineMs).toFixed(1)} ms`);
    const fit = await m(() => map.viewport());
    ok(fit.scale < 0.3, `${who}: a first open fits the whole map (${fit.scale.toFixed(3)})`);
    const boards = Array.from({ length: nb }, (_, i) => `board${i}`);
    const grey = await m(([ids]) => ids.map((id) => map.grey(id)), [boards]);
    ok(grey.every((g) => g.painted && !g.built), `${who}: every board is painted grey and none is built (${grey.filter((g) => g.painted).length} of ${nb} painted)`);
    ok(grey.every((g) => g.ghost && g.ghost.cards >= (mobile ? 0 : 90) && g.ghost.bars >= (mobile ? 5 : 90)), `${who}: each outline has its cards and their words (${JSON.stringify(grey[0].ghost)})`);
    if (!mobile) ok(grey.every((g) => g.ghost.dots === 3 && g.ghost.fills >= 12 && g.ghost.edges > 50), `${who}: the column dots, the cells and the lines (${JSON.stringify(grey[1].ghost)})`);
    same(await page.locator('[data-local-board]').count(), 0, `${who}: no board element is on the page`);
    if (!mobile) {
      const s = await m(([ids]) => ids.map((id) => map.grey(id)), [sprints]);
      ok(s.length === 2 && s.every((g) => g.painted && !g.built && g.ghost.cards >= 3 && g.ghost.dots === 3), `${who}: the Sprint boxes too, with their cards and column dots (${JSON.stringify(s.map((g) => g.ghost))})`);
      same(await page.locator('.fsb').count(), 0, `${who}: no Sprint box element is on the page`);
    }
    same((await m(() => map.blank())).slice(0, 5), [], `${who}: everything on screen is drawn (as an element or on the canvas)`);
    await shot(page, `${who}-fitted-dark`);
    const layout = await m(() => map.layoutKey());

    // At 30 % (cards 3.9 px): the colours on the canvas. The page is dark: the board's page colour is dark, its words a lighter grey.
    await lookAtBoard(m, 'board0', 0.3);
    const dark = await m(() => map.grey('board0'));
    ok(dark.painted && dark.paper.length === 4 && dark.paper[3] > 200 && dark.paper[0] < 80, `${who}: at 30 % the board is grey on the dark page colour (${dark.paper})`);
    ok(differ(dark.bar, dark.paper), `${who}: its words are bars that show (${dark.bar} on ${dark.paper})`);
    if (!mobile) ok(near(dark.dot, rgbOf(dark.dotColour ?? '')), `${who}: a column dot keeps its colour (${dark.dot} for ${dark.dotColour})`);
    await shot(page, `${who}-30-dark`);
    await m(() => map.theme(true));
    await m(() => map.frames());
    const light = await m(() => map.grey('board0'));
    ok(light.painted && light.paper[0] > 200 && differ(light.bar, light.paper), `${who}: in a light theme the page colour is light and the words still show (${light.paper}, ${light.bar})`);
    await shot(page, `${who}-30-light`);
    await m(() => map.theme(false));
    await m(() => map.frames());

    // Forma's own colour names (--forma-*) not there yet (a plugin just updated, its styles still coming): the board must not
    // stay painted in the text colour (a board that turned white on a dark page); when they come it is the page colour.
    // A theme styling canvases' outlines changes nothing either.
    await m(() => { document.head.insertAdjacentHTML('beforeend', '<style id="smoke-theme-outline">canvas { outline-color: currentcolor !important; }</style>'); for (const k of ['--forma-text-normal', '--forma-background-primary']) document.body.style.setProperty(k, 'initial'); map.cssChange(); });
    await m(() => map.frames());
    await m(() => { for (const k of ['--forma-text-normal', '--forma-background-primary']) document.body.style.removeProperty(k); });
    await settle(page);
    const late = await m(() => map.grey('board0'));
    ok(late.painted && late.paper.length === 4 && late.paper[0] < 80 && differ(late.bar, late.paper), `${who}: colours that came late are read again, the board is the page colour (${late.paper}, bars ${late.bar})`);
    await m(() => document.getElementById('smoke-theme-outline')?.remove());

    // A click (desktop) or a tap (phone) selects the board: it is built and drawn as itself; the others stay grey.
    const r = await m(() => map.laidOut('Board 0'));
    const p = { x: r.left + (r.right - r.left) * 0.5, y: r.top + 12 };
    if (mobile) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await settle(page);
    same(await m(() => map.selected()), ['Board 0'], `${who}: a ${mobile ? 'tap' : 'click'} on a grey board selects it`);
    const chosen = await m(() => map.grey('board0'));
    ok(chosen.built && !chosen.painted, `${who}: the selected board is built and drawn as itself`);
    ok((await m(() => map.grey('board1'))).painted, `${who}: the others stay grey`);
    // A card selected (a link, the arrow keys) makes its board real too.
    await m(() => map.selectIds(['board1l0c0']));
    await m(() => map.frames());
    ok((await m(() => map.grey('board1'))).built && !(await m(() => map.grey('board1'))).painted, `${who}: a board holding the selected card is built`);
    await m(() => map.select([]));
    await m(() => map.frames());
    ok((await m(() => map.grey('board0'))).painted && (await m(() => map.grey('board1'))).painted, `${who}: unselected, both are grey again`);

    if (!mobile) {
      // A Node dragged onto a grey board is not put into it (it has no cells to see), nor among its neighbours.
      await m(() => { const b = JSON.parse(map.layoutKey()).find((x) => x[0] === 'board0'); map.addFloating([{ id: 'loose', title: 'Loose', position: { x: b[1] - 200, y: b[2] + 60 } }]); });
      await lookAtBoard(m, 'board0', 0.3);
      await m(([x]) => map.look(x.x, x.y, 0.3), [await m(() => { const b = JSON.parse(map.layoutKey()).find((x) => x[0] === 'board0'); return { x: b[1] - 400, y: b[2] - 100 }; })]);
      await m(() => map.frames());
      const before = await m(() => JSON.stringify(JSON.parse(map.current())[0].rootTopic.children.detached.find((t) => t.id === 'board0')));
      const from = await m(() => map.point('Loose'));
      const box = await m(() => map.laidOut('Board 0'));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 20, from.y + 10, { steps: 4 });
      await page.mouse.move(box.left + (box.right - box.left) * 0.4, box.top + (box.bottom - box.top) * 0.4, { steps: 8 });
      await page.mouse.up();
      await settle(page);
      same(await m(() => JSON.stringify(JSON.parse(map.current())[0].rootTopic.children.detached.find((t) => t.id === 'board0'))), before, `${who}: a Node let go on a grey board does not go into it`);
      ok(await m(() => JSON.parse(map.current())[0].rootTopic.children.detached.some((t) => t.id === 'loose')), `${who}: it stays a floating Node`);
      // A box from empty space over a grey board selects it.
      await page.keyboard.press('Escape'); await settle(page);
      await lookAtBoard(m, 'board2', 0.2, 120);
      const b3 = await m(() => map.laidOut('Board 2'));
      await page.mouse.move(b3.left - 15, b3.top - 15);
      await page.mouse.down();
      await page.mouse.move(b3.right + 15, b3.top + 120, { steps: 6 });
      await page.mouse.up();
      await settle(page);
      ok((await m(() => map.selected())).includes('Board 2'), `${who}: a box drawn over a grey board selects it (${JSON.stringify(await m(() => map.selected()))})`);
      ok((await m(() => map.grey('board2'))).built, `${who}: and it is built`);
      await page.keyboard.press('Escape'); await settle(page);
    }

    // Zoomed in past the edge (cards 5.5 px and more): the board is built and drawn, not painted; the layout never moved.
    await lookAtBoard(m, 'board0', 0.6);
    await settle(page);
    const close = await m(() => map.grey('board0'));
    ok(close.built && !close.painted, `${who}: zoomed in, the board is itself again`);
    const sameBoxes = (a, b) => { const at = new Map(JSON.parse(b).map((x) => [x[0], JSON.stringify(x)])); return JSON.parse(a).filter((x) => x[0].startsWith('board') && !x[0].includes('l') && at.get(x[0]) !== JSON.stringify(x)).map((x) => x[0]); };
    same(sameBoxes(await m(() => map.layoutKey()), layout), [], `${who}: grey or not, every board keeps its place and size`);

    // Opened again far out (the sizes and outlines are kept on the device once the page is idle): no board is built at all.
    await m(([x]) => map.look(-x.tx / x.scale, -x.ty / x.scale, x.scale), [fit]);
    await page.waitForTimeout(2300);
    await m(() => map.reopenHere());
    await settle(page);
    const again = await m(([ids]) => ids.map((id) => map.grey(id)), [boards]);
    const stats = await m(() => map.panelStats());
    ok(again.every((g) => g.painted && !g.built && g.ghost), `${who}: opened again far out, every board is grey from the device's outline (${again.filter((g) => g.painted).length} of ${nb})`);
    same(stats.onPage, 0, `${who}: and none is built (${JSON.stringify(stats.boards)})`);
    if (!mobile) same(stats.sprintsOnPage, 0, `${who}: nor a Sprint box`);
    same((await m(() => map.blank())).slice(0, 5), [], `${who}: everything on screen is drawn after opening again`);
    await page.close();
  });
}
