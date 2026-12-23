// The minimap (docs/design/outline-view.md, O6; src/space/minimap.ts, src/mapview/minimap.ts): a small picture of the whole
// map at the bottom right of the space, a box for what the screen shows; dragging the box or pressing in the picture moves
// the map. It reads the layout, so a map of 2,000 Nodes still draws only the Nodes near the screen. Real mouse in the real view.
export async function minimapChecks({ part, open, ok, same }) {
  // (the other parts leave it off, see open() in map.mjs)
  const ON = () => { try { localStorage.setItem('forma-minimap', 'on'); } catch { /* none */ } };
  const settle = (page) => page.waitForTimeout(450);
  const big = async (mobile = false) => {
    const o = await open(mobile, ON);
    await o.m(() => map.seedBig('wide'));
    await o.m(() => map.lookAt('Central'));
    await settle(o.page);
    return o;
  };
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

  await part('minimap: drag the box, press beside it, hide it; the map still draws only what is near (desktop)', async () => {
    const { page, m } = await big();
    const mm = () => m(() => map.minimap());
    const a = await mm();
    ok(a && a.shown, 'a big map has a minimap');
    ok(a.inked, 'and it is drawn (the boxes are on its canvas)');
    ok(a.picture.x + a.picture.w > 1100 && a.picture.y + a.picture.h > 770, `in the bottom right corner, no add buttons under it (${JSON.stringify(a.picture)})`);
    ok(a.box.x >= a.picture.x - 1 && a.box.y >= a.picture.y - 1 && a.box.x + a.box.w <= a.picture.x + a.picture.w + 1 && a.box.y + a.box.h <= a.picture.y + a.picture.h + 1, 'the box is inside the picture');
    const c0 = await m(() => map.drawnCount());
    ok(c0.boxes > 2000 && c0.drawn < 300, `${c0.drawn} of ${c0.boxes} boxes have an element: the minimap did not make the map draw them all`);
    const file = await m(() => map.current());

    // Drag the box 30 px to the right and 12 down: the box follows the pointer, the map moves the other way.
    const v0 = await m(() => map.viewport());
    const g = mid(a.box);
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await page.mouse.move(g.x + 15, g.y + 6, { steps: 3 });
    await page.mouse.move(g.x + 30, g.y + 12, { steps: 3 });
    await page.mouse.up();
    await settle(page);
    const b = await mm();
    ok(near(b.box.x - a.box.x, 30, 2) && near(b.box.y - a.box.y, 12, 2), `the box followed the pointer (${b.box.x - a.box.x}, ${b.box.y - a.box.y})`);
    const v1 = await m(() => map.viewport());
    ok(v1.tx < v0.tx && v1.ty < v0.ty && v1.scale === v0.scale, 'the map moved to show what is right and below, at the same zoom');
    same(await m(() => map.blank().slice(0, 5)), [], 'everything on screen is drawn after the move');
    const c1 = await m(() => map.drawnCount());
    ok(c1.drawn < 300, `still only what is near is drawn (${c1.drawn})`);

    // Press beside the box: its middle goes there.
    const target = { x: b.picture.x + 40, y: b.picture.y + 30 };
    await page.mouse.click(target.x, target.y);
    await settle(page);
    const c = await mm();
    const cm = mid(c.box);
    ok(near(cm.x, target.x, 3) && near(cm.y, target.y, 3), `the box's middle went to the press (${cm.x},${cm.y} for ${target.x},${target.y})`);
    same(await m(() => map.blank().slice(0, 5)), [], 'everything on screen is drawn after the jump');

    // A double click on the picture is not a double click on the map (no new note), and nothing touched the file.
    await page.mouse.dblclick(c.picture.x + 100, c.picture.y + 100);
    await settle(page);
    same(await m(() => map.current()), file, 'the file is not changed');

    // The view moves by pan (wheel/drag on the map): the box follows without the picture being made again.
    await m(() => map.lookAt('b3'));
    await settle(page);
    const d = await mm();
    ok(d.box.x !== c.box.x || d.box.y !== c.box.y, 'the box follows the view when the map is moved some other way');

    // Hide it with the command, bring it back.
    await m(() => map.toggleMinimap());
    ok(!(await mm()).shown, 'the command hides it');
    await m(() => map.toggleMinimap());
    ok((await mm()).shown, 'and shows it again');
    await page.close();
  });

  await part('minimap: not when everything is in view, not on a phone', async () => {
    const small = await open(false, ON);
    await settle(small.page);
    const s = await small.m(() => map.minimap());
    ok(!s || !s.shown, 'a small map that fits the screen has none');
    // Zoomed in so that part of it is off screen: now there is something to find.
    await small.m(() => map.look(0, 0, 3));
    await settle(small.page);
    const z = await small.m(() => map.minimap());
    ok(z && z.shown, 'zoomed in on a small map it shows');
    await small.page.close();

    const phone = await big(true);
    const p = await phone.m(() => map.minimap());
    ok(!p || !p.shown, 'a phone has none');
    await phone.page.close();
  });
}
