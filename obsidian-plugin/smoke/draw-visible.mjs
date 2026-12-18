// Only the Nodes and lines near the screen are drawn (docs/design/draw-visible.md, V3b): on a map of 2,000 Nodes the
// page holds a few dozen groups, and whatever comes on screen (a pan, a zoom, a search jump, the edge of the view while a
// Node is dragged, a wider window) is drawn at once. The selection, the Nodes being dragged and notes with links stay right.
export async function drawVisibleChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  /** Opens a page with the map of 2,000 Nodes, the central Node in the middle of the view at 100 %. */
  const big = async (mobile) => {
    const o = await open(mobile);
    await o.m(() => map.seedBig('wide'));
    await o.m(() => map.lookAt('Central'));
    return o;
  };
  const noBlank = async (m, what) => { const b = await m(() => map.blank()); same(b.slice(0, 5), [], `${what}: everything on screen is drawn`); };

  for (const mobile of [false, true]) await part(`big map: only what is near the screen is drawn (${mobile ? 'phone' : 'desktop'})`, async () => {
    const { page, m } = await big(mobile);
    const who = mobile ? 'phone' : 'desktop';
    const c = await m(() => map.drawnCount());
    ok(c.boxes > 2000 && c.drawn < 300, `${who}: ${c.drawn} of ${c.boxes} boxes have an element (fewer than 300)`);
    await noBlank(m, `${who}, opened`);
    // A pan with a real pointer, a screen at a time: what comes on screen is drawn on the way, from the last layout.
    const v0 = await m(() => map.viewport());
    const from = mobile ? { x: 200, y: 700 } : { x: 600, y: 650 };
    if (mobile) {
      for (let k = 0; k < 3; k++) {
        const cdp = await page.context().newCDPSession(page);
        const pt = (y) => [{ x: from.x, y, id: 1 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.y) });
        for (let y = from.y; y >= from.y - 600; y -= 40) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y) });
        await noBlank(m, `${who}, panning, finger still down (${k + 1})`);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await settle(page);
        await noBlank(m, `${who}, panned ${k + 1} screens`);
      }
    } else {
      for (let k = 0; k < 3; k++) {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(from.x - 200, from.y - 550, { steps: 12 });
        await noBlank(m, `${who}, panning, button still down (${k + 1})`);
        await page.mouse.up({ button: 'right' });
        await page.keyboard.press('Escape'); // (a right-button drag that moved opens no menu; Escape is only in case)
        await settle(page);
        await noBlank(m, `${who}, panned ${k + 1} screens`);
      }
    }
    const v1 = await m(() => map.viewport());
    ok(Math.abs(v1.ty - v0.ty) > 1000, `${who}: the map moved (${v0.ty} to ${v1.ty})`);
    // Each pan was held down, so nothing went during it: letting go takes off what is now far away.
    const c1 = await m(() => map.drawnCount());
    ok(c1.drawn < 300, `${who}: after the pans, ${c1.drawn} boxes have an element (fewer than 300)`);
    // Zoomed out far, then in again.
    await m(() => { const v = map.viewport(); map.look(-v.tx / v.scale, -v.ty / v.scale, 0.25); });
    await noBlank(m, `${who}, zoomed out to 25 %`);
    await m(() => { const v = map.viewport(); map.look(-v.tx / v.scale + 3000, -v.ty / v.scale + 3000, 1); });
    await noBlank(m, `${who}, zoomed in elsewhere`);
    // A wider window shows what it brings into view.
    if (!mobile) {
      await page.setViewportSize({ width: 2400, height: 1400 });
      for (let i = 0; i < 40 && (await m(() => map.blank())).length; i++) await settle(page); // the resize reaches the view on a later frame
      await noBlank(m, `${who}, a wider window`);
    }
    await page.close();
  });

  await part('big map: box selection, then far away (desktop)', async () => {
    const { page, m } = await big(false);
    // From empty space above the central Node, a box over part of the branches to its right, held at the top edge so the map scrolls.
    const r = await m(() => map.laidOut('Central'));
    const start = { x: (r.left + r.right) / 2, y: r.top - 120 };
    same(await m(([x, y]) => document.elementFromPoint(x, y)?.closest('g[data-id]')?.getAttribute('data-id') ?? null, [start.x, start.y]), null, 'the box starts on empty space');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 500, 3, { steps: 6 });
    await page.waitForTimeout(300); // the map scrolls down under the box
    await noBlank(m, 'while the box is held at the edge');
    await page.mouse.up();
    const sel = await m(() => map.selected());
    ok(sel.length > 10, `the box selected many Nodes (${sel.length})`);
    // Far away, every selected Node still has its element (a drag copies them, the bars follow them).
    await m(() => { const v = map.viewport(); map.look(-v.tx / v.scale - 6000, -v.ty / v.scale + 8000, 1); });
    const missing = await m(([ids]) => ids.filter((id) => map.opacityOf(id).group === null), [sel]);
    same(missing, [], 'every selected Node is drawn wherever it is');
    await noBlank(m, 'far away');
    await page.close();
  });

  await part('big map: search jumps far (desktop)', async () => {
    const { page, m } = await big(false);
    await m(() => map.focus());
    const far = 'b19s9l8';
    same(await m(([t]) => map.opacityOf(t).group, [far]), null, 'the Node searched for is far away: no element yet');
    await page.keyboard.press('Control+f'); await settle(page);
    await page.keyboard.type(far); await settle(page);
    await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    ok(await m(() => map.flashShown()), 'it flashes where it is');
    await settle(page);
    same(await m(() => map.selected()), [far], 'it is selected');
    const c = await m(([t]) => map.centreOf(t), [far]);
    ok(Math.abs(c.box.x - c.view.x) <= 3 && Math.abs(c.box.y - c.view.y) <= 3, `it has its element, in the middle (${JSON.stringify(c)})`);
    await noBlank(m, 'after the jump');
    await page.close();
  });

  await part('big map: drag a branch to the edge (desktop)', async () => {
    const { page, m } = await big(false);
    // A sub-branch well inside the view, with its 9 Nodes.
    const id = await m(() => {
      const inside = (g) => { const r = g.getBoundingClientRect(); return r.left > 300 && r.right < innerWidth - 300 && r.top > 200 && r.bottom < innerHeight - 200; };
      return [...document.querySelectorAll('svg g[data-id]')].find((g) => /^b\d+s\d$/.test(g.dataset.id) && inside(g))?.dataset.id ?? null;
    });
    ok(id !== null, `a sub-branch to drag (${id})`);
    const branch = [id, ...Array.from({ length: 9 }, (_, l) => `${id}l${l}`)];
    const parentOf = () => m(([x]) => { const walk = (t, p) => t.id === x ? p : (t.children?.attached ?? []).reduce((f, k) => f ?? walk(k, t.id), null); const r = JSON.parse(map.current())[0].rootTopic; return walk(r, null) ?? ((r.children?.detached ?? []).some((t) => t.id === x) ? 'floating' : null); }, [id]);
    const parent0 = await parentOf();
    const p = await m(([t]) => map.point(t), [id]);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 30, p.y + 30, { steps: 4 });
    await page.mouse.move(p.x, (await m(() => innerHeight)) - 2, { steps: 8 });
    const v0 = await m(() => map.viewport());
    for (let i = 0; i < 20 && v0.ty - (await m(() => map.viewport())).ty < 1200; i++) await page.waitForTimeout(300); // the map scrolls up under the pointer
    const v1 = await m(() => map.viewport());
    ok(v0.ty - v1.ty >= 1200, `the map scrolls more than a screen at the edge while the branch is carried (${v0.ty} to ${v1.ty})`);
    await noBlank(m, 'while it scrolls');
    const looks = await m(([ids]) => ids.map((x) => map.opacityOf(x)), [branch]);
    ok(looks.every((o) => o.group === '0.3' && (o.line === null || o.line === '0.3')), `the carried branch is faded, all of it (${JSON.stringify(looks)})`);
    // Let go on empty space to the far left of everything: it floats there.
    await page.mouse.move(40, 300, { steps: 6 });
    await page.mouse.up();
    await settle(page);
    const parent1 = await parentOf();
    ok(parent1 !== parent0, `it was moved (${parent0} to ${parent1})`);
    const after = await m(([ids]) => ids.map((x) => map.opacityOf(x).group).filter((o) => o !== null && o !== ''), [branch]);
    same(after, [], 'nothing stays faded');
    await noBlank(m, 'after the drop');
    await page.close();
  });

  await part('links in a note off screen (desktop)', async () => {
    const { page, m } = await open(false);
    const settleP = () => settle(page);
    const [tid] = await m(() => map.addNotes([{ text: 'Target note\nbody', x: 200, y: 300 }]));
    const [sid] = await m(([t]) => map.addNotes([{ text: `See [[#^${t}|the target]] here`, x: 8000, y: 300 }]), [tid]);
    // Seen once (its text is built and kept), then left: off screen it has no element.
    await m(() => map.look(7800, 0, 1)); await settleP();
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki', 'the link shows as a link');
    await m(() => map.look(0, 0, 1)); await settleP();
    same(await m(([i]) => map.opacityOf(i).group, [sid]), null, 'far away the note has no element');
    // The target is deleted while the note is away: when it comes back, its link is struck through.
    await m(() => map.select(['note:Target note']));
    await m(() => map.focus());
    await page.keyboard.press('Delete'); await settleP();
    await m(() => map.look(7800, 0, 1)); await settleP();
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki fn-broken', 'back on screen, the link to the deleted note is struck through');
    // Undone while the note is away again: back on screen, the link is a link again.
    await m(() => map.look(0, 0, 1)); await settleP();
    await page.keyboard.press('Control+z'); await settleP();
    await m(() => map.look(7800, 0, 1)); await settleP();
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki', 'after undo it is a link again');
    await page.close();
  });
  for (const mobile of [false, true]) await part(`big map: zooming in takes off what is far away (${mobile ? 'phone' : 'desktop'})`, async () => {
    const { page, m } = await big(mobile);
    const who = mobile ? 'phone' : 'desktop';
    // Zoomed far out, everything is in range and gets an element.
    await m(() => map.lookAt('Central', 0.4)); await settle(page);
    const wide = await m(() => map.drawnCount());
    ok(wide.drawn > 60, `${who}: zoomed out ${wide.drawn} of ${wide.boxes} boxes have an element`);
    // In to 100 % with no finger down and no redraw: the screen is nowhere near an edge, the far elements still go.
    await m(() => map.lookAt('Central')); await settle(page);
    const c = await m(() => map.drawnCount());
    ok(c.drawn < wide.drawn * 0.6, `${who}: zoomed in, ${c.drawn} of ${c.boxes} boxes have an element (zoomed out ${wide.drawn})`);
    await noBlank(m, `${who}, zoomed in`);
    // The step in the speed report: timed as it is run, printed only.
    await m(() => map.lookAt('Central', 0.4)); await settle(page);
    const t = await m(() => map.zoomStepTimes(12, 1));
    console.log(`  ${who}: 12 wheel steps in from 40 %: median ${t.median.toFixed(1)} ms, worst ${t.worst.toFixed(1)} ms; ${(await m(() => map.drawnCount())).drawn} elements after`);
    await page.close();
  });
  // How many elements one change makes (docs/design/incremental-redraw.md, I1). Today every redraw builds again every element near the
  // screen; the incremental redraw (I2, I3) makes only those that changed, and these limits come down with it. Printed for the record.
  await part('big map: elements made by a click and a new Node (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.seedMixed());
    const made = async (what, f, arg) => { await m(() => map.countElements()); await m(f, arg); const n = await m(() => map.elementsCounted()); console.log(`  ${what}: ${n} elements`); return n; };
    await m(() => map.centreOn('b0s0', 1)); await settle(page);
    await m(() => map.selectIds(['b0s1'])); await settle(page);
    const click = await made('select a Node at 100 %', () => map.selectIds(['b0s0']));
    const add = await made('add a Node at 100 %', () => map.addLeaf('b0s0', 'new one'));
    await m(() => map.centreAt(6800, -200, 0.5)); await settle(page);
    const notes = await made('select a Node among note boxes at 50 %', () => map.selectIds(['b0']));
    // I2 (measured 9 / 191 / 9; before it 381 / 375 / 99). A new Node moves the ones under it, which are built again until I3 only moves them.
    ok(click > 0 && click <= 20, `select at 100 %: ${click} elements (at most 20)`);
    ok(add > 0 && add <= 30, `add a Node at 100 %: ${add} elements (at most 30)`);
    ok(notes > 0 && notes <= 20, `select among note boxes: ${notes} elements (at most 20)`);
    // The whole map as text (docs/design/undo-save-shared.md, I7b and I7c): before its frame an edit made the map into text four
    // times and read it back once (to tell whether it changed, for the undo step and for the save), an undo twice and once. Now
    // none does: what changed is told by snapshots that share what did not change, and the save is handed the snapshot and makes
    // its text after the frame, with the compressing.
    const edit = await m(() => map.bigJsonIn(() => map.addLeaf('b0s0', 'counted')));
    const nothing = await m(() => map.bigJsonIn(() => map.graft('no such Node', { id: 'x', title: 'x' })));
    const undo = await m(() => map.bigJsonIn(() => map.undo()));
    console.log(`  whole map as text before the frame: an edit ${edit.stringify} written, ${edit.parse} read; an edit that changes nothing ${nothing.stringify}, ${nothing.parse}; an undo ${undo.stringify}, ${undo.parse}`);
    ok(edit.stringify === 0 && edit.parse === 0, `an edit makes the whole map into text ${edit.stringify} time(s) and reads it back ${edit.parse} time(s) before its frame (0 and 0)`);
    ok(nothing.stringify === 0 && nothing.parse === 0, `an edit that changes nothing: ${nothing.stringify} and ${nothing.parse} (0 and 0)`);
    ok(undo.stringify === 0 && undo.parse === 0, `an undo: ${undo.stringify} and ${undo.parse} (0 and 0)`);
    // The saves are written all the same, each with the map of its own edit (the last one: the map after the undo).
    await m(() => map.settled());
    ok(!(await m(() => map.tree())).includes('counted'), 'the undo took the new Node away');
    await page.close();
  });
  // What did not change stays on the page (docs/design/incremental-redraw.md, I2): the very elements, not ones that look the same. A
  // note box, a Sprint box and the Nodes around them are marked, and after each change only what changed has lost its mark.
  await part('a redraw keeps the elements that did not change (desktop)', async () => {
    const { page, m, at } = await open(false);
    await m(() => { map.addLeaf(map.rootId(), 'One'); map.addLeaf(map.rootId(), 'Two'); map.addLeaf(map.rootId(), 'Three'); });
    await m(() => map.addNotes([{ text: 'Stay\nwhere you are', x: 420, y: -160 }, { text: 'Carry me', x: 420, y: 40 }]));
    await m(() => { map.setMaster(true); map.makeSprint(['Three']); map.look(-300, -250, 0.8); map.command('show-sprint'); map.look(-300, -250, 0.8); });
    await m(() => map.select([])); await settle(page);
    const sprint = `g ${await m(() => map.titleOfId(map.sprintBoxIds()[0]))}`;
    const all = await m(() => map.markDrawn());
    ok(all >= 8, `the map is drawn (${all} elements)`);
    // A click on a Node: its group is built again (the selection outline), everything else is the element it was.
    const one = await at('One');
    const laidOut = await m(() => map.layouts());
    await page.mouse.click(one.x, one.y); await settle(page);
    let marks = await m(() => map.keptMarks());
    same(marks.made, ['g One'], 'a click builds only the Node it selects');
    same(await m(() => map.layouts()) - laidOut, 0, 'a click lays nothing out (I4)');
    same(marks.kept.length, all - 1, 'every other element is the one it was');
    // Another Node: the two that changed.
    await m(() => map.markDrawn());
    const two = await at('Two');
    await page.mouse.click(two.x, two.y); await settle(page);
    marks = await m(() => map.keptMarks());
    same([...marks.made].sort(), ['g One', 'g Two'], 'the next click builds the Node that was selected and the one that is');
    ok(marks.kept.includes('g note:Stay') && marks.kept.includes(sprint), `the note box and the Sprint box are kept (${marks.kept.join(', ')})`);
    // A note box carried by its grip while the map is drawn again (as when a picture loads): what is on the page stays under
    // the held button, and the note lands where it is let go.
    const before = await m(() => map.noteBox(map.noteIdOf('note:Carry me')));
    await page.mouse.move(before.left + 20, before.top + 10);
    const grip = await at('note:Carry me', 'grip');
    await page.mouse.move(grip.x, grip.y, { steps: 2 });
    await page.mouse.down();
    await page.mouse.move(grip.x - 50, grip.y + 40, { steps: 4 });
    await m(() => map.markDrawn());
    await m(() => map.render());
    marks = await m(() => map.keptMarks());
    same(marks.made, [], 'a draw while the button is down builds nothing again');
    ok(marks.kept.includes('g note:Carry me'), 'the note being carried is the element that was pressed');
    await page.mouse.move(grip.x - 150, grip.y + 120, { steps: 4 });
    await page.mouse.up(); await settle(page);
    const after = await m(() => map.noteBox(map.noteIdOf('note:Carry me')));
    ok(Math.abs(after.left - before.left + 150) < 3 && Math.abs(after.top - before.top - 120) < 3, `the note landed where it was let go (${Math.round(after.left - before.left)}, ${Math.round(after.top - before.top)})`);
    // A change of theme: nothing is kept.
    await m(() => map.markDrawn());
    await m(() => map.cssChange()); await settle(page);
    marks = await m(() => map.keptMarks());
    same(marks.kept, [], 'after a theme change every element is built again');
    await page.close();
  });
}
