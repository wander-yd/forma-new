// Sprint boxes in the Forma space (docs/design/sprint-module.md, M1), in the real view with real mouse input: New Sprint
// here, the cards and a drag between columns, the menus, moving and resizing the box, Delete and Show Sprint, and the
// view never moving by itself (1× and 1.5×). The map is Central with A (A1, A2), B and a floating note.
import { isWebkit } from './engine.mjs';

export async function sprintBoxChecks({ part, open, same, ok }) {
  const scenario = (name, run) => part('desktop sprint box ' + name, async () => {
    const ctx = await open(false);
    const { page, m } = ctx;
    page.setDefaultTimeout(2800);
    try {
      await m(() => map.setMaster(true));
      await run({
        ...ctx,
        box: () => page.locator('.fsb'),
        card: (id) => page.locator('.fsb [data-scard="' + id + '"]'),
        col: (s) => page.locator('.fsb [data-column="' + s + '"]'),
      });
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });
  const titles = (menu) => (menu ?? []).filter((i) => i !== '---').map((i) => (i.sub ? [i.title, titles(i.sub)] : i.title));
  const settle = (page) => page.waitForTimeout(450);
  // A row of the Display panel (Lanes, Lane style): the panel opens for a moment and closes again, so the cards stay where they were.
  const laneButton = (box, row, name) => box().locator('.fk-display .fk-choice').filter({ has: box().page().locator('.fk-choicename', { hasText: new RegExp('^' + row + '$') }) }).getByRole('button', { name, exact: true });
  const withPanel = async (page, box, run) => {
    const was = await box().locator('.fk-display').count();
    if (!was) { await box().locator('.fsb-display').click(); await settle(page); }
    const out = await run();
    if (!was) { await box().locator('.fsb-display').click(); await settle(page); }
    return out;
  };
  const laneOn = (page, box, row, name) => withPanel(page, box, async () => (await laneButton(box, row, name).count()) ? laneButton(box, row, name).getAttribute('aria-pressed') : 'none');
  const laneClick = (page, box, row, name) => withPanel(page, box, async () => { await laneButton(box, row, name).click(); await settle(page); });
  // Where things are on screen: the central Node, and the box's top-left corner.
  const spots = async (page, m, el = page.locator('.fsb')) => ({
    root: await m(() => map.rect('Central')),
    box: await el.boundingBox(),
    view: await m(() => map.viewport()),
  });
  const near = (a, b) => Math.abs(a - b) < 1;
  const still = (before, after, what) => {
    ok(near(before.root.left, after.root.left) && near(before.root.top, after.root.top), what + ': the map stays where it was');
    ok(near(before.box.x, after.box.x) && near(before.box.y, after.box.y), what + ': the box keeps its top-left corner');
    same(after.view, before.view, what + ': the view does not move');
  };
  // Like still, but for a box that opened to the left: only its right edge and top are kept.
  const still2 = (before, after, what) => {
    ok(near(before.root.left, after.root.left) && near(before.root.top, after.root.top), what + ': the map stays where it was');
    ok(near(before.box.x + before.box.width, after.box.x + after.box.width) && near(before.box.y, after.box.y), what + ': the box keeps its right edge and top');
    same(after.view, before.view, what + ': the view does not move');
  };
  // Pans the view so the element's top-left corner is at [at] on the page (the box starts right of the map, off a small page at zoom).
  const bring = async (page, m, el, at = { x: 30, y: 60 }) => {
    const b = await el.boundingBox();
    const v = await m(() => map.viewport());
    await m(([tx, ty, s]) => map.look(-tx / s, -ty / s, s), [v.tx + at.x - b.x, v.ty + at.y - b.y, v.scale]);
    await settle(page);
  };
  const rightClick = async (page, m, x, y) => {
    await page.mouse.move(x, y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([a, b]) => map.contextMenu(a, b), [x, y]);
    return m(() => map.menu());
  };

  await scenario('new here, cards, menus, move, resize, delete', async ({ page, m, box, card, col }) => {
    await m(() => map.look(-200, -150, 1));
    await settle(page);
    const before = await m(() => map.rect('Central'));
    // ---- New Sprint here: the box's top-left corner is where the right-click was
    const menu = await rightClick(page, m, 420, 430);
    same(titles(menu), ['New note', 'New Node', 'New flowchart', 'New Sprint here…', 'Daywheel here', 'Paste', 'Paste as separate notes', 'Add Markdown file…', 'Boundary here', 'Search', 'Fit whole map', 'Recentre', 'Turn into page', 'Pitch', 'Share…', 'All keys'], 'empty space of the master map: New Sprint here (no Sprint without a box yet)');
    await m(() => map.pick(['New Sprint here…']));
    same(await m(() => map.fillSprint({ Goal: 'Gym started' })), { open: false, message: '' }, 'the New Sprint window makes it');
    await settle(page);
    same(await box().count(), 1, 'the Sprint is a box on the map');
    const b0 = await box().boundingBox();
    ok(near(b0.x, 420) && near(b0.y, 430), `its top-left corner is where the right-click was (${b0.x}, ${b0.y})`);
    same(await box().locator('.fs-name').textContent(), 'Sprint 1', 'named');
    same(await box().locator('.fs-goal').textContent(), 'Goal: Gym started', 'with its goal');
    same(await box().locator('.fs-tally').textContent(), '0 of 0 done', 'no cards yet');
    const r0 = await m(() => map.rect('Central'));
    ok(near(r0.left, before.left) && near(r0.top, before.top), 'making it moves nothing else');
    const saved0 = JSON.parse(await m(() => map.saved()));
    const node = saved0[0].rootTopic.children.detached.find((t) => t.formaSprintBox);
    same([node.title, node.formaSprintBox.sprint === saved0[0].formaSprints[0].id], ['Sprint 1', true], 'the file has the box Node');
    // The box is no task: not a card to add, not in its own Sprint.
    await m(() => map.undo());
    same([await box().count(), await m(() => map.sprints())], [0, undefined], 'one undo takes back the Sprint and its box');
    await m(() => map.redo());
    await settle(page);

    // ---- cards: pinned Nodes, in their columns; a drag sets the status
    await m(() => { map.select(['A1', 'A2']); map.pinSelected(); map.select([]); });
    await settle(page);
    same(await col('backlog').locator('[data-scard]').count(), 2, 'pinned Nodes are cards in Backlog');
    const spot0 = await spots(page, m);
    const a = await card('a1').boundingBox(), w = await col('wip').boundingBox();
    await page.mouse.move(a.x + 16, a.y + 12);
    await page.mouse.down();
    await page.mouse.move(w.x + w.width / 2, w.y + 40, { steps: 12 });
    await page.mouse.up();
    await settle(page);
    same(await col('wip').locator('[data-scard]').count(), 1, 'a drag to WIP moves the card');
    const status = await m(async () => JSON.parse(await map.saved())[0].rootTopic.children.attached[0].children.attached[0].formaTask.status);
    same(status, 'wip', 'it is the Node status in the file');
    same(await m(() => map.badges()), { A: 'wip', A1: 'wip' }, 'and the map shows it');
    still(spot0, await spots(page, m), 'a drag between columns');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await col('wip').locator('[data-scard]').count(), 0, 'Ctrl+Z takes the drop back');
    still(spot0, await spots(page, m), 'undo');

    // ---- a click on a card selects its Node; the card menu
    await card('a2').click();
    await settle(page);
    same(await m(() => map.selected()), ['A2'], 'a click on a card selects its Node');
    same(await card('a2').getAttribute('aria-pressed'), 'true', 'the card shows it');
    const c = await card('a2').boundingBox();
    same(titles(await rightClick(page, m, c.x + 20, c.y + 10)).map((i) => (Array.isArray(i) ? i[0] : i)), ['Status', 'Priority', 'When', 'Tags…', 'Add subtask', 'Show as lane', 'Remove from Sprint', 'Open in map'], 'right-click a card');
    await m(() => map.pick(['Remove from Sprint']));
    await settle(page);
    same(await box().locator('[data-scard]').count(), 1, 'Remove from Sprint takes the card out');

    // Keep the box clear of the map's own controls in the page's corner: its title may wrap with a slower font, and the corner then sits lower.
    await bring(page, m, box(), { x: 200, y: 80 });
    // ---- the box's own menu
    const head = await box().locator('.fs-range').boundingBox();
    same(titles(await rightClick(page, m, head.x + 4, head.y + 6)), ['Pitch', 'End Sprint…', 'Delete', 'Connect to…', 'Boundary'], 'right-click the box: End Sprint and Delete');
    same(await m(() => map.selected()), ['Sprint 1'], 'right-click selects the box');
    await m(() => map.closeMenu());
    await settle(page);

    // ---- moving it by its head: only the box moves, and the file keeps its new corner
    const spot1 = await spots(page, m);
    await page.mouse.move(head.x + 4, head.y + 6);
    await page.mouse.down();
    await page.mouse.move(head.x - 56, head.y + 46, { steps: 8 });
    await page.mouse.move(head.x - 116, head.y + 86, { steps: 8 });
    await page.mouse.up();
    await settle(page);
    const moved = await spots(page, m);
    ok(near(moved.box.x, spot1.box.x - 120) && near(moved.box.y, spot1.box.y + 80), `the box moved with the mouse (${moved.box.x - spot1.box.x}, ${moved.box.y - spot1.box.y})`);
    ok(near(moved.root.left, spot1.root.left) && near(moved.root.top, spot1.root.top), 'the map did not');
    same(moved.view, spot1.view, 'nor the view');
    const tree = JSON.parse(await m(() => map.saved()))[0].rootTopic;
    same(tree.children.detached.filter((t) => t.formaSprintBox).length, 1, 'still one box, floating: it never goes into a branch');

    // ---- resizing by its corner, one undo step; a double click is the automatic size again
    const corner = await box().locator('.fsb-resize').boundingBox();
    await page.mouse.move(corner.x + 7, corner.y + 7);
    await page.mouse.down();
    await page.mouse.move(corner.x + 107, corner.y + 7, { steps: 8 });
    await page.mouse.up();
    await settle(page);
    const wide = await box().boundingBox();
    ok(near(wide.width, moved.box.width + 100), `the corner makes it wider (${wide.width})`);
    ok(near(wide.x, moved.box.x) && near(wide.y, moved.box.y), 'from its top-left corner');
    const field = JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox;
    same(field.width, Math.round(moved.box.width + 100), 'the width is in the file');
    await page.keyboard.press('Control+z');
    await settle(page);
    ok(near((await box().boundingBox()).width, moved.box.width), 'one undo');
    await page.keyboard.press('Control+y');
    await settle(page);
    const c2 = await box().locator('.fsb-resize').boundingBox();
    await page.mouse.dblclick(c2.x + 7, c2.y + 7);
    await settle(page);
    ok(near((await box().boundingBox()).width, moved.box.width), 'a double click on the corner: automatic size');

    // ---- the right and bottom edges resize one way; a double click on an edge is automatic width or height
    const edgeDrag = async (side, dx, dy) => {
      const r = await box().boundingBox();
      const at = side === 'right' ? { x: r.x + r.width - 3, y: r.y + r.height / 2 } : { x: r.x + r.width / 2, y: r.y + r.height - 3 };
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + dx, at.y + dy, { steps: 6 });
      await page.mouse.up();
      await settle(page);
      return at;
    };
    const auto = await box().boundingBox();
    await edgeDrag('right', 90, 40);
    const e1 = await box().boundingBox();
    ok(near(e1.width, auto.width + 90) && e1.height <= auto.height + 1, `the right edge makes it wider, and no taller (${e1.width} x ${e1.height}: the cards fit in less height when wider)`);
    same(JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox.height, undefined, 'only the width is in the file');
    await edgeDrag('bottom', 60, 80);
    const e2 = await box().boundingBox();
    ok(near(e2.height, e1.height + 80) && near(e2.width, e1.width), `the bottom edge makes it taller and no wider (${e2.width} x ${e2.height})`);
    const f2 = JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox;
    same([f2.width, f2.height], [Math.round(e2.width), Math.round(e2.height)], 'both are in the file');
    await page.keyboard.press('Control+z');
    await settle(page);
    const e3 = await box().boundingBox();
    ok(near(e3.height, e1.height) && near(e3.width, e1.width), 'one undo takes back the bottom edge only');
    const at = await edgeDrag('right', 0, 0);
    await page.mouse.dblclick(at.x, at.y);
    await settle(page);
    const e4 = await box().boundingBox();
    ok(near(e4.width, auto.width) && near(e4.height, auto.height), `a double click on the right edge: automatic width (${e4.width} x ${e4.height})`);

    // ---- Delete takes the box away and leaves the Sprint; Show Sprint puts it back
    const h2 = await box().locator('.fs-range').boundingBox();
    await rightClick(page, m, h2.x + 4, h2.y + 6);
    await m(() => map.pick(['Delete']));
    await settle(page);
    same(await box().count(), 0, 'Delete takes the box away');
    same((await m(() => map.sprints())).length, 1, 'the Sprint stays');
    same(await m(() => map.pins()), ['A1'], 'and so does its pin');
    same(titles(await rightClick(page, m, 300, 470)), ['New note', 'New Node', 'New flowchart', 'New Sprint here…', ['Show Sprint', ['Sprint 1']], 'Daywheel here', 'Paste', 'Paste as separate notes', 'Add Markdown file…', 'Boundary here', 'Search', 'Fit whole map', 'Recentre', 'Turn into page', 'Pitch', 'Share…', 'All keys'], 'Show Sprint lists the Sprint with no box');
    await m(() => map.pick(['Show Sprint', 'Sprint 1']));
    await settle(page);
    const back = await box().boundingBox();
    ok(near(back.x, 300) && near(back.y, 470), 'Show Sprint puts the box where the right-click was');
    same(await box().locator('[data-scard]').count(), 1, 'with its card');
  });

  await scenario('keeps still at 1.5x', async ({ page, m, box, card, col }) => {
    await m(() => { map.makeSprint(['A1', 'B']); map.look(-300, -250, 1.5); });
    await m(() => map.command('show-sprint'));
    await settle(page);
    same(await box().count(), 1, 'Show Sprint puts the box of the Sprint that runs beside the map');
    same(await m(() => map.selected()), ['Sprint 1'], 'selected');
    await m(() => map.select([]));
    await settle(page);
    const spot0 = await spots(page, m);
    const a = await card('b').boundingBox(), d = await col('done').boundingBox();
    await page.mouse.move(a.x + 16, a.y + 12);
    await page.mouse.down();
    await page.mouse.move(d.x + d.width / 2, d.y + 40, { steps: 12 });
    await page.mouse.up();
    await settle(page);
    same(await box().locator('.fs-tally').textContent(), '1 of 2 done', 'a drag to Done at 1.5×');
    still(spot0, await spots(page, m), '1.5×: a drag to Done');
    await page.keyboard.press('Control+z');
    await settle(page);
    still(spot0, await spots(page, m), '1.5×: undo');
    await page.keyboard.press('Control+y');
    await settle(page);
    still(spot0, await spots(page, m), '1.5×: redo');
    // Adding a card makes the box taller: it grows down, its corner stays.
    await m(() => { map.select(['A2']); map.pinSelected(); map.select([]); });
    await settle(page);
    still(spot0, await spots(page, m), '1.5×: a card added');
  });

  // Review of I2, finding 2: the Add cards list keeps where it was scrolled when the box is built again (here: selected),
  // not only when its group is kept.
  await scenario('Add cards: the list keeps its scroll when the box is built again', async ({ page, m, box }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(() => {
      const b = map.idOf('B');
      for (let i = 0; i < 40; i++) map.graft(b, { id: `many${i}`, title: `Many ${i}` });
      map.makeSprint([]); map.look(-300, -250, 1); map.command('show-sprint'); map.look(-300, -250, 1); map.select([]);
    });
    await settle(page);
    await bring(page, m, box(), { x: 700, y: 60 });
    await box().locator('.fsb-add').click();
    await settle(page);
    const list = box().locator('.fsb-list');
    await list.evaluate((el) => { el.scrollTop = 200; });
    await settle(page);
    const before = await list.evaluate((el) => el.scrollTop);
    ok(before > 100, `the list scrolls (${before} px)`);
    // Selecting the box draws it again in a new group: the same list is moved into it.
    await m(() => { map.selectIds([document.querySelector('.fsb').closest('g[data-id]').dataset.id]); });
    await settle(page);
    same(await box().locator('.fsb-list').evaluate((el) => el.scrollTop), before, 'the list is where it was scrolled after the box is built again');
  });

  for (const zoom of [1, 1.5]) await scenario(`Add cards in the box at ${zoom}x`, async ({ page, m, box, card, col }) => {
    const side = () => box().locator('.fsb-side');
    const count = () => side().locator('.fs-count').getAttribute('data-count');
    // The box opens to the left of where it was: a wide page keeps both the shut and the open box on screen.
    await page.setViewportSize({ width: 2000, height: 900 });
    {
      await m(([z]) => { map.makeSprint([]); map.setPriority(['A1'], 1); map.setPriority(['B'], 2); map.look(-300, -250, z); map.command('show-sprint'); map.look(-300, -250, z); map.select([]); }, [zoom]);
      await settle(page);
      await bring(page, m, box(), { x: 700, y: 60 });
      const shut = await spots(page, m);
      const toggle = box().locator('.fsb-add');
      same([await toggle.textContent(), await toggle.getAttribute('aria-pressed'), await side().count()], ['Add cards', 'false', 0], `${zoom}x: the candidate column is shut at first`);

      // ---- opens on the left of the box: the right edge stays, nothing else moves, nothing is written
      await toggle.click();
      await settle(page);
      const open = await spots(page, m);
      same(await side().count(), 1, 'Add cards opens the candidate column');
      ok(open.box.width > shut.box.width + 200, `the box is wider (${shut.box.width} -> ${open.box.width})`);
      ok(near(open.box.x + open.box.width, shut.box.x + shut.box.width) && near(open.box.y, shut.box.y), 'its right edge and top stay: it opens to the left');
      ok(near(open.root.left, shut.root.left) && near(open.root.top, shut.root.top), 'the map stays');
      same(open.view, shut.view, 'the view does not move');
      same(await toggle.getAttribute('aria-pressed'), 'true', 'the button shows it is open');
      if (process.env.SMOKE_BOX_SHOT && zoom === 1) await page.screenshot({ path: process.env.SMOKE_BOX_SHOT });
      same(await count(), '3', 'A1, A2 and B can be added; A (it has subtasks) and the note cannot');
      same(await m(() => map.canUndo()), true, 'opening is no undo step of its own (the Sprint is');
      same(JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox, { sprint: JSON.parse(await m(() => map.saved()))[0].formaSprints[0].id, style: 'top' }, 'the file does not remember it (a new box starts with the Top bar)');

      // ---- the filter
      await side().locator('[data-filter="p1"]').click();
      same([await count(), await side().locator('[data-cand] .fs-title').allTextContents()], ['1', ['A1']], 'P1 finds A1 only');
      await side().locator('[data-filter="p1"]').click();
      await side().locator('.fs-area').selectOption({ label: 'A' });
      same(await count(), '2', 'the area filter: A1 and A2');
      await side().locator('.fs-area').selectOption({ label: 'All areas' });
      same(await count(), '3', 'all areas again');
      await side().locator('[data-filter="p3"]').click();
      same(await count(), '0', 'P3 finds none');
      await side().locator('[data-filter="p3"]').click();
      await side().locator('[data-filter="notdone"]').click();
      same(await side().locator('[data-filter="notdone"]').getAttribute('aria-pressed'), 'false', 'Not done is a switch');
      await side().locator('[data-filter="notdone"]').click();
      still2(open, await spots(page, m), 'the filter');

      // ---- + adds one card, a group's Add the rest of its group; each is one undo step; the box keeps its right edge and top
      await side().getByRole('button', { name: 'Add A1' }).click();
      await settle(page);
      same(await col('backlog').locator('.fs-title').allTextContents(), ['A1'], 'the + puts the card in Backlog');
      same([await count(), await box().locator('.fs-tally').textContent()], ['2', '0 of 1 done'], 'it is not offered again, and the tally follows');
      const added = await spots(page, m);
      ok(near(added.box.x + added.box.width, open.box.x + open.box.width) && near(added.box.y, open.box.y), 'the box keeps its right edge and top');
      same(added.view, open.view, 'the view does not move');
      await side().getByRole('button', { name: 'Add 1 from Next Sprint' }).click();
      await settle(page);
      same([await box().locator('[data-scard]').count(), await count()], [2, '1'], "the P2 group's Add takes B only");
      await side().getByRole('button', { name: 'Add 1 from No priority' }).click();
      await settle(page);
      same([await box().locator('[data-scard]').count(), await count()], [3, '0'], "and the other group's Add takes A2");
      await page.keyboard.press('Control+z');
      await settle(page);
      await page.keyboard.press('Control+z');
      await settle(page);
      same([await box().locator('[data-scard]').count(), await count()], [1, '2'], 'each Add is one undo step');
      same(await side().count(), 1, 'the column stays open through undo');
      same((await spots(page, m)).view, shut.view, 'undo: the view does not move');

      // ---- the column is the box's own: a press in it neither selects nor moves the box
      const title = await side().locator('.fs-sidetitle').boundingBox();
      await page.mouse.move(title.x + 4, title.y + 6);
      await page.mouse.down();
      await page.mouse.move(title.x - 40, title.y + 36, { steps: 6 });
      await page.mouse.up();
      await settle(page);
      const still3 = await spots(page, m);
      ok(near(still3.box.x, added.box.x) && near(still3.box.y, added.box.y), 'a drag from the column does not move the box');
      same(await m(() => map.selected()), [], 'nor select it');

      // ---- a wheel over the column scrolls it, never the map
      await side().locator('.fs-list').evaluate((el) => { el.style.maxHeight = '50px'; });
      const list = await side().locator('.fs-list').boundingBox();
      await page.mouse.move(list.x + 20, list.y + 20);
      await page.mouse.wheel(0, 40);
      await settle(page);
      ok(await side().locator('.fs-list').evaluate((el) => el.scrollTop > 0), 'the wheel scrolls the list');
      same((await spots(page, m)).view, shut.view, 'and the map does not pan');

      // ---- an open box moves by its head like a shut one, and shut it has moved by the same
      const head = await box().locator('.fs-range').boundingBox();
      const before = await box().boundingBox();
      await page.mouse.move(head.x + 4, head.y + 6);
      await page.mouse.down();
      await page.mouse.move(head.x + 24, head.y + 36, { steps: 6 });
      await page.mouse.move(head.x + 64, head.y + 56, { steps: 6 });
      await page.mouse.up();
      await settle(page);
      const dragged = await box().boundingBox();
      ok(near(dragged.x, before.x + 60) && near(dragged.y, before.y + 50), `the open box moved with the mouse (${dragged.x - before.x}, ${dragged.y - before.y})`);
      shut.box = { ...shut.box, x: shut.box.x + 60, y: shut.box.y + 50 };

      // ---- kept through a redraw; shut again with the button, the box goes back where it was
      await m(() => map.render());
      await settle(page);
      same(await side().count(), 1, 'a redraw keeps it open');
      await toggle.click();
      await settle(page);
      same(await side().count(), 0, 'the button shuts it');
      still(shut, await spots(page, m), 'shut again');
    }
  });

  await scenario('P1 not in the Sprint: the line adds them', async ({ page, m, box, col }) => {
    await m(() => { map.makeSprint([]); map.setPriority(['A1', 'B'], 1); map.look(-300, -250, 1); map.command('show-sprint'); map.look(-300, -250, 1); map.select([]); });
    await settle(page);
    await bring(page, m, box(), { x: 300, y: 60 });
    const line = box().locator('.fsb-wait');
    same(await line.locator('.fsb-waittext').textContent(), '2 P1 not in this Sprint: A1, B', 'the line names them');
    await line.getByRole('button', { name: 'Add 2 P1 to this Sprint' }).click();
    await settle(page);
    same(await col('backlog').locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard)), ['a1', 'b'], 'they are cards in Backlog');
    same(await line.count(), 0, 'nothing waits: no line');
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await col('backlog').locator('[data-scard]').count(), await line.count()], [0, 1], 'one Ctrl+Z takes both back');
  });

  await scenario('Add cards: Someday is folded', async ({ page, m, box }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(() => { map.makeSprint([]); map.setPriority(['A1'], 3); map.setPriority(['B'], 1); map.look(-300, -250, 1); map.command('show-sprint'); map.look(-300, -250, 1); map.select([]); });
    await settle(page);
    await bring(page, m, box(), { x: 700, y: 60 });
    await box().locator('.fsb-add').click();
    await settle(page);
    const side = box().locator('.fsb-side'), group = side.locator('.fsb-group[data-group="3"]');
    const listed = () => side.locator('[data-cand] .fs-title').allTextContents();
    const title = group.locator('.fsb-grouptitle');
    same(await side.locator('.fsb-groupname').allTextContents(), ['Sprint 1', 'No priority', 'Someday'], 'the groups, this Sprint first');
    same([await listed(), await title.getAttribute('aria-expanded'), await group.locator('.fsb-groupadd').count()], [['B', 'A2'], 'false', 0], 'Someday is folded and offers no Add');
    same(await side.locator('.fs-count').getAttribute('data-count'), '3', 'its card is counted all the same');
    await title.click();
    await settle(page);
    same([await listed(), await title.getAttribute('aria-expanded'), await group.locator('.fsb-groupadd').textContent()], [['B', 'A2', 'A1'], 'true', 'Add 1'], 'opened: its card and its Add');
    await m(() => map.render());
    await settle(page);
    same((await listed()).length, 3, 'a redraw keeps it open');
    await title.click();
    await settle(page);
    same(await listed(), ['B', 'A2'], 'and it folds again');
    // Asked for by name: shown without a click.
    await side.locator('[data-filter="p3"]').click();
    await settle(page);
    same(await listed(), ['A1'], 'the P3 filter shows it');
    await side.locator('[data-filter="p3"]').click();
    await settle(page);
    same(await listed(), ['B', 'A2'], 'folded again without the filter');
    await side.locator('.fsb-findwords').click();
    await page.keyboard.type('A1');
    await settle(page);
    same(await listed(), ['A1'], 'typed words show it');
    await side.locator('[data-cand="a1"] .fs-plus').click();
    await settle(page);
    same(await box().locator('[data-scard="a1"]').count(), 1, 'a Someday card can still be added by its +');
    same(await page.evaluate(() => document.activeElement?.tagName), 'INPUT', 'and the words are still being typed: the + does not close Find a card');
  });

  await scenario('Add cards: the next Sprint and a resized box', async ({ page, m, box }) => {
    await m(() => { map.makeSprint([]); map.makeNextSprint(); map.look(-300, -250, 0.6); map.command('show-sprint'); map.command('show-sprint', map.sprintIds()[1]); map.look(-300, -250, 0.6); });
    await settle(page);
    await page.setViewportSize({ width: 2000, height: 900 });
    await bring(page, m, box().first(), { x: 400, y: 60 });
    same(await box().count(), 2, 'a box for the Sprint that runs and one for the next');
    const ids = await m(() => map.sprintIds());
    const next = page.locator(`.fsb[data-sprint="${ids[1]}"]`), now = page.locator(`.fsb[data-sprint="${ids[0]}"]`);
    await next.locator('.fsb-add').click();
    await settle(page);
    same([await now.locator('.fsb-side').count(), await next.locator('.fsb-side').count()], [0, 1], 'the column opens in the box whose button was pressed');
    await next.locator('.fsb-side').getByRole('button', { name: 'Add 3 from No priority' }).click();
    await settle(page);
    same([await now.locator('[data-scard]').count(), await next.locator('[data-scard]').count()], [0, 3], 'a group\'s Add pins to the box\'s own Sprint');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await next.locator('[data-scard]').count(), 0, 'one undo');
    // It opens over the box on its left (the right edge stays): shut it to reach that one.
    await next.locator('.fsb-add').click();
    await settle(page);
    // The width the corner sets is the main part's: the column comes on top of it.
    const field = async () => JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox?.sprint === ids[0]).formaSprintBox;
    const shut = await now.boundingBox();
    await now.locator('.fsb-add').click();
    await settle(page);
    const open = await now.boundingBox();
    const extra = open.width - shut.width;
    ok(near(extra, 274 * 0.6), `the column adds its width (${extra}px at 0.6x)`);
    const c2 = await now.locator('.fsb-resize').boundingBox();
    await page.mouse.move(c2.x + 7, c2.y + 7);
    await page.mouse.down();
    await page.mouse.move(c2.x + 107, c2.y + 7, { steps: 8 });
    await page.mouse.up();
    await settle(page);
    ok(near((await now.boundingBox()).width, open.width + 100), 'the corner widens the open box by what was dragged');
    ok(near((await field()).width, (shut.width + 100) / 0.6), 'the file keeps the width without the column');
    await now.locator('.fsb-add').click();
    await settle(page);
    ok(near((await now.boundingBox()).width, shut.width + 100), 'shut: the saved width');
    // The right edge with the column open: the same, the width saved without the column, no height set.
    const wide = (await field()).width;
    await now.locator('.fsb-add').click();
    await settle(page);
    const r = await now.boundingBox();
    await page.mouse.move(r.x + r.width - 3, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width - 3 + 60, r.y + r.height / 2 + 30, { steps: 6 });
    await page.mouse.up();
    await settle(page);
    ok(near((await now.boundingBox()).width, r.width + 60), 'the right edge widens the open box by what was dragged');
    ok(near((await field()).width, wide + 60 / 0.6), 'the file keeps the width without the column');
    same((await field()).height, undefined, 'and no height');
  });

  for (const zoom of [1, 1.5]) await scenario(`End Sprint from the box at ${zoom}x`, async ({ page, m, box }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(([z]) => { map.makeSprint(['A1', 'B']); map.setPriority(['A2'], 2); map.look(-200, -150, z); map.command('show-sprint'); map.look(-200, -150, z); }, [zoom]);
    await settle(page);
    const ids = await m(() => map.sprintIds());
    const old = page.locator(`.fsb[data-sprint="${ids[0]}"]`);
    const spot0 = await spots(page, m, old);
    const old0 = await old.boundingBox();
    await old.locator('.fs-end').click();
    const dialog = page.locator('.forma-endsprint');
    ok(await dialog.isVisible(), 'the box\'s End Sprint opens the End Sprint window');
    same(await dialog.locator('.fe-title').textContent(), 'End Sprint 1', 'for its Sprint');
    // The P2 Nodes under the cards, none ticked; they have nowhere to go without the new Sprint.
    same(await dialog.locator('.fe-p2 .fe-cardtitle').allTextContents(), ['A2'], 'the P2 Node not in the Sprint is offered');
    same(await dialog.locator('.fe-p2 input').isChecked(), false, 'not ticked');
    await dialog.locator('.fe-start input').click();
    same(await dialog.locator('.fe-p2').isVisible(), false, 'no new Sprint: no list');
    await dialog.locator('.fe-start input').click();
    await dialog.locator('.fe-p2row .fe-cardtitle').click();
    same(await dialog.locator('.fe-p2 input').isChecked(), true, 'a click on the row ticks it');
    await page.locator('.fe-end').click();
    await settle(page);
    same(await dialog.count(), 0, 'it ends');
    const idsAfter = await m(() => map.sprintIds());
    const fresh = page.locator(`.fsb[data-sprint="${idsAfter[1]}"]`);
    same(await box().count(), 2, 'the ended Sprint\'s box stays and the new Sprint has a box too');
    same([await fresh.locator('[data-scard="a2"]').count(), (await m(() => map.priorities())).A2], [1, '1'], 'the ticked P2 Node is a card of the new Sprint, and P1');
    // The ended Sprint's box is a record card now: folded, in the same place; the new box sits right of it, at its height.
    const folded = await old.boundingBox();
    ok(near(folded.x, old0.x) && near(folded.y, old0.y), 'the record card keeps the corner of the box it was');
    ok(near(folded.width, 380 * zoom), `and is a card, not a Sprint box (${folded.width})`);
    const fresh0 = await fresh.boundingBox();
    ok(near(fresh0.x, folded.x + (380 + 40) * zoom) && near(fresh0.y, folded.y), `the new Sprint's box is right of it, at its height (${fresh0.x - folded.x}, ${fresh0.y - folded.y})`);
    const spot1 = await spots(page, m, old);
    ok(near(spot1.root.left, spot0.root.left) && near(spot1.root.top, spot0.root.top), 'the map did not move');
    same(spot1.view, spot0.view, 'nor the view');
    same(await old.locator('.fs-late').textContent(), `Ended ${(await m(() => map.sprints()))[0].ended}.`, 'the card shows it ended');
    same(await old.locator('.fs-tally').textContent(), '0 of 2 done', 'and how many were done');
    same(await old.locator('.fsb-fold').getAttribute('aria-expanded'), 'false', 'folded');
    same(await old.locator('[data-rec]').count(), 0, 'what it held is not drawn');
    same([await old.locator('.fsb-resize').count(), await old.locator('[data-scard]').count(), await old.locator('.fsb-add').count()], [0, 0, 0], 'a card has no corner, cards or Add cards');
    // Copy works folded.
    await old.locator('.fs-copy').click();
    same((await m(() => map.clipboard())).split('\n').slice(0, 2), [`Sprint 1 · ${await old.locator('.fs-range').textContent()}`, 'Done 0 of 2'], 'Copy on the folded card');
    // Every Sprint has a box: Show Sprint has nothing to offer.
    same(titles(await rightClick(page, m, 1500, 700)), ['New note', 'New Node', 'New flowchart', 'New Sprint here…', 'Daywheel here', 'Paste', 'Paste as separate notes', 'Add Markdown file…', 'Boundary here', 'Search', 'Fit whole map', 'Recentre', 'Turn into page', 'Pitch', 'Share…', 'All keys'], 'both Sprints have a box: Show Sprint has nothing to put back');
    await m(() => map.closeMenu());
    // ▸ opens it: the record is drawn, the corner stays, one undo step
    await old.locator('.fsb-fold').click();
    await settle(page);
    same(await old.locator('.fsb-fold').getAttribute('aria-expanded'), 'true', 'opened');
    same(await old.locator('[data-rec=next] .fs-rec-item').allTextContents(), ['A1', 'B'], 'what went on');
    const open = await old.boundingBox();
    ok(near(open.x, old0.x) && near(open.y, old0.y) && near(open.width, 380 * zoom), `opened: the same corner and width, so it never covers the next box (${open.width})`);
    same(await m(() => map.selected()), [], 'folding and opening select nothing and move nothing');
    same(await old.locator('.fsb-resize').count(), 0, 'a record card has no corner, so a width the Sprint box had cannot make it cover the next box');
    same(await m(() => map.viewport()), spot0.view, 'opening does not move the view');
    const field = async () => JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox?.sprint === idsAfter[0]).formaSprintBox;
    same((await field()).open, true, 'the file keeps it open');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await old.locator('.fsb-fold').getAttribute('aria-expanded'), 'false', 'one undo folds it');
    same((await field()).open, undefined, 'folded is no field');
    // One more undo takes the whole ending back: the Sprint runs, its box is as wide as before, the new box is gone.
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await box().count(), 1, 'one undo of the ending: the new Sprint and its box are gone');
    same((await m(() => map.priorities())).A2, '2', 'and the ticked Node is P2 again');
    same(await box().locator('.fs-end').count(), 1, 'the Sprint runs again');
    const back = await box().boundingBox();
    ok(near(back.x, old0.x) && near(back.y, old0.y) && near(back.width, old0.width), 'its box is as it was');
    same(await m(() => map.viewport()), spot0.view, 'and the view did not move');
  });

  await scenario('End Sprint with a next Sprint, the record and Copy', async ({ page, m, box, card, col }) => {
    await m(() => { map.makeSprint(['A1', 'A2', 'B']); map.makeNextSprint(); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    const a = await card('a1').boundingBox(), b = await col('done').boundingBox();
    await page.mouse.move(a.x + 16, a.y + 12);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + 40, { steps: 12 });
    await page.mouse.up();
    await settle(page);
    const dialog = page.locator('.forma-endsprint');
    const pressed = (id) => dialog.locator(`.fe-row[data-card="${id}"] [aria-pressed=true]`).getAttribute('data-choice');
    await box().locator('.fs-end').click();
    same(await dialog.locator('.fe-row').count(), 2, 'a row for each card that is not done');
    same([await pressed('a2'), await pressed('b')], ['next', 'next'], 'the default is the next Sprint');
    await dialog.locator('.fe-row[data-card="a2"] [data-choice="backlog"]').click();
    await dialog.locator('.fe-note').fill('Slow week');
    await page.locator('.fe-end').click();
    await settle(page);
    const list = await m(() => map.sprints());
    const sprintIds = await m(() => map.sprintIds());
    const old = page.locator(`.fsb[data-sprint="${sprintIds[0]}"]`);
    await old.locator('.fsb-fold').click();
    await settle(page);
    same([list[0].note, list[0].moved], ['Slow week', [{ title: 'A2', to: 'backlog' }, { title: 'B', to: 'next' }]], 'the file keeps the note and what moved');
    same(await box().count(), 2, 'the Sprint made ahead had no box: it has one now, beside the record card');
    same(await old.locator('[data-rec=done] .fs-rec-item').allTextContents(), ['A1'], 'the record: what was done');
    same(await old.locator('[data-rec=next] .fs-rec-item').allTextContents(), ['B'], 'what went on');
    same(await old.locator('[data-rec=backlog] .fs-rec-item').allTextContents(), ['A2'], 'what went back');
    same(await old.locator('[data-rec=note] .fs-rec-note').textContent(), 'Slow week', 'and the note');
    await old.locator('.fs-copy').click();
    same((await m(() => map.clipboard())).split('\n').slice(0, 3), [(await old.locator('.fs-name').textContent()) + ' · ' + (await old.locator('.fs-range').textContent()), 'Done 1 of 3', '✓ A1'], 'Copy puts the record on the clipboard as text');
  });

  // Long days ("Mon 28 Dec 2026 – Sun 3 Jan 2027") pushed Copy out of the record card, under the next box (the smoke of every PR failed in that week).
  await scenario('the record of a Sprint across a year', async ({ page, m }) => {
    await m(() => { map.makeSprint(['A1'], { start: '2026-12-28', end: '2027-01-03' }); map.look(-200, -150, 1); map.command('show-sprint', map.sprintIds()[0]); map.look(-200, -150, 1); });
    await settle(page);
    const old = page.locator(`.fsb[data-sprint="${(await m(() => map.sprintIds()))[0]}"]`);
    await old.locator('.fs-end').click();
    await page.locator('.fe-end').click();
    await settle(page);
    await old.locator('.fsb-fold').click();
    await settle(page);
    const all = await old.boundingBox(), copy = await old.locator('.fs-copy').boundingBox();
    ok(copy.x + copy.width <= all.x + all.width, `Copy is in the card (it ends at ${copy.x + copy.width}, the card at ${all.x + all.width})`);
    same(await old.locator('.fs-range').textContent(), 'Mon 28 Dec 2026 – Sun 3 Jan 2027', 'its days');
  });

  await scenario('with Nodes selected too', async ({ page, m, box, card }) => {
    await m(() => { map.makeSprint(['A1']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    // A box and a Node selected together: a drag by the box moves the box only, the Node stays in its branch.
    await m(() => map.select(['B', 'Sprint 1']));
    await settle(page);
    const head = await box().locator('.fs-range').boundingBox();
    const b0 = await box().boundingBox();
    await page.mouse.move(head.x + 4, head.y + 6);
    await page.mouse.down();
    await page.mouse.move(head.x - 36, head.y + 26, { steps: 8 });
    await page.mouse.move(head.x - 76, head.y + 46, { steps: 8 });
    await page.mouse.up();
    await settle(page);
    const b1 = await box().boundingBox();
    ok(near(b1.x, b0.x - 80) && near(b1.y, b0.y + 40), `the box moved (${b1.x - b0.x}, ${b1.y - b0.y})`);
    const tree = JSON.parse(await m(() => map.saved()))[0].rootTopic;
    same(tree.children.attached.map((t) => t.title), ['A', 'B'], 'the selected Node stays in its branch');
    // Right-click on the box while Nodes are selected too: only the box, and its own menu.
    await m(() => map.select(['A', 'B', 'Sprint 1']));
    const h1 = await box().locator('.fs-range').boundingBox();
    same(titles(await rightClick(page, m, h1.x + 4, h1.y + 6)), ['End Sprint…', 'Delete', 'Boundary'], 'right-click the box in a selection: its own menu');
    same(await m(() => map.selected()), ['Sprint 1'], 'and only the box is selected');
    // Boundary there is round what was selected with it too: one frame on the space for the box (the Nodes of the tree have their own).
    await m(() => map.pick(['Boundary'])); await settle(page); await page.keyboard.press('Enter'); await settle(page);
    same([await m(() => map.freeFrames().map((f) => f.inside)), await m(() => map.boundaries().map((b) => b.nodes))], [[['Sprint 1']], [['A', 'B']]], 'a frame round the box, a boundary round the Nodes');
    // Its line right-clicked with the box selected too: Cut, Copy and Duplicate are for the frame, a Sprint box is never copied.
    const f = (await m(() => map.freeFrames()))[0];
    await m(() => map.select(['Sprint 1'])); await page.keyboard.down('Control'); await page.mouse.click(f.right - 12, f.top); await page.keyboard.up('Control'); await settle(page);
    same(await m(() => map.selected().length), 2, 'both selected');
    same([titles(await rightClick(page, m, f.right - 12, f.top)).filter((x) => x === 'Duplicate' || x === 'Boundary'), await m(() => map.selected().includes('Sprint 1'))], [['Duplicate', 'Boundary'], false], 'the box is left out');
    await m(() => map.closeMenu());
    await page.keyboard.press('Control+z'); await settle(page);
    same(await m(() => map.freeFrames().length + map.boundaries().length), 0, 'one undo step');
    await m(() => map.select(['A', 'B', 'Sprint 1'])); await rightClick(page, m, h1.x + 4, h1.y + 6);
    await m(() => map.closeMenu());
    // Ctrl+click on a card picks its Node, never the box.
    await m(() => map.select([]));
    await settle(page);
    await card('a1').click({ modifiers: ['Control'] });
    await settle(page);
    same(await m(() => map.selected()), ['A1'], 'Ctrl+click on a card selects its Node, not the box');
  });

  // ---- the tasks of a card: listed open under its title, a tick on the ones with no tasks of their own, the done ones in one line
  // Finding a card (docs/design/search.md, "Inside a Sprint box"): the words are typed in a real text box over the line the box draws.
  await scenario('find a card', async ({ page, m, box, card }) => {
    const ids = () => box().locator('.fsb-main [data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard).sort());
    const subs = () => box().locator('.fsb-main [data-sub]').evaluateAll((es) => es.map((e) => e.dataset.sub));
    const input = page.locator('.fsb-findinput input');
    const typedIn = () => input.evaluate((e) => [e === document.activeElement, e.value]);
    // The text box lies over the line that shows its words.
    const covers = async (line, what) => {
      const a = await line.boundingBox(), b = await input.boundingBox();
      ok(near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height), what + `: the text box lies over its line (${a.x},${a.y} ${b.x},${b.y})`);
    };
    await page.setViewportSize({ width: 1600, height: 900 });
    await m(() => { map.setStatus(['A2'], 'done'); map.makeSprint(['A', 'B']); map.look(-300, -200, 1.5); map.command('show-sprint'); map.look(-300, -200, 1.5); map.select([]); });
    await settle(page);
    await bring(page, m, box(), { x: 500, y: 60 });
    const file = await m(() => map.saved());
    same([await ids(), await subs()], [['a', 'b'], ['a1']], 'both cards; A lists its open task, A2 is done and folded');
    // Find a card is in the box's ⋯ (UI review 2, T2).
    const openFind = async () => { await box().locator('.fsb-more').click(); await m(() => map.pick(['Find a card'])); await settle(page); };
    same(await box().locator('.fsb-find').count(), 0, 'no magnifier in the head of a desktop box');
    await openFind();
    same(await typedIn(), [true, ''], 'Find a card opens a text box with the keys in it');
    await covers(box().locator('.fsb-findwords'), 'opened at 1.5x');
    await page.keyboard.type('a2');
    await settle(page);
    same([await ids(), await subs()], [['a'], ['a2']], 'only the card with a match, showing the task found although it is done');
    same(await typedIn(), [true, 'a2'], 'the keys stay in the text box while the box is drawn again');
    same(await box().locator('.fs-tally').textContent(), '0 of 2 done', 'the tally still counts the whole Sprint');
    await covers(box().locator('.fsb-findwords'), 'after typing');
    await page.keyboard.type('zz');
    await settle(page);
    same([await ids(), await box().locator('.fsb-none').textContent()], [[], 'No card matches.'], 'nothing matches: said in words');
    await page.keyboard.press('Escape');
    await settle(page);
    same([await ids(), await input.count(), await box().locator('.fsb-findline').count()], [['a', 'b'], 0, 0], 'Esc: every card is back, the line is gone');
    // Chinese: a word being composed is not cut by a redraw.
    await openFind();
    if (!isWebkit) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.imeSetComposition', { text: 'bi', selectionStart: 2, selectionEnd: 2 });
      await settle(page);
      same(await ids(), ['a', 'b'], 'letters still being composed filter nothing');
      await cdp.send('Input.insertText', { text: 'B' });
    } else await page.keyboard.type('B');
    await settle(page);
    same([await ids(), await typedIn()], [['b'], [true, 'B']], 'the composed word filters');
    // A press on a card: the words stay, the text box goes.
    await card('b').click();
    await settle(page);
    same([await ids(), await input.count(), await box().locator('.fsb-findwords').textContent()], [['b'], 0, 'B'], 'a click elsewhere keeps the search');
    same(await m(() => map.selected()), ['B'], 'and picks the card');
    await box().locator('.fsb-findx').click();
    await settle(page);
    same([await ids(), await box().locator('.fsb-findline').count()], [['a', 'b'], 0], '✕ ends the search');
    same(await m(() => map.saved()), file, 'searching wrote nothing');

    // ---- the Add cards column has its own line
    await m(() => map.select([]));
    await box().locator('.fsb-add').click();
    await settle(page);
    const side = box().locator('.fsb-side');
    same(await side.locator('.fs-count').getAttribute('data-count'), '0', 'every task is in the Sprint already');
    await box().locator('[data-scard="b"]').click({ button: 'left' });
    await m(() => { map.graft(map.idOf('Central'), { id: 'milk', title: 'Buy milk' }); map.graft(map.idOf('Central'), { id: 'call', title: '打电话' }); });
    await settle(page);
    await side.locator('.fsb-findwords').click();
    await covers(side.locator('.fsb-findwords'), 'Add cards');
    await page.keyboard.type('打');
    await settle(page);
    same(await side.locator('[data-cand]').evaluateAll((es) => es.map((e) => e.dataset.cand)), ['call'], 'the column lists what has the words');
    same([await side.locator('.fs-count').getAttribute('data-count'), await side.locator('.fsb-groupadd').textContent(), await ids()], ['1', 'Add 1', ['a', 'b']], 'the count and the group\'s Add follow; the Sprint\'s own cards all stay');
    await side.locator('.fsb-findx').click();
    await settle(page);
    same([await side.locator('[data-cand]').count(), await input.count()], [2, 0], '✕ lists them all again');
  });

  await scenario('subtasks on a card', async ({ page, m, box, card }) => {
    await m(() => { map.setStatus(['A2'], 'done'); map.makeSprint(['A']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    const sub = (id) => card('a').locator('[data-sub="' + id + '"]');
    const status = async (id) => (await m(async () => JSON.parse(await map.saved())[0].rootTopic))
      .children.attached.flatMap((t) => [t, ...(t.children?.attached ?? [])]).find((t) => t.id === id)?.formaTask?.status ?? 'backlog';
    same(await card('a').locator('[data-sub]').evaluateAll((es) => es.map((e) => e.dataset.sub)), ['a1'], 'the card lists its open tasks (A2 is done: folded)');
    same(await card('a').locator('.fs-subdone').textContent(), '▸ 1 done', 'and one line for the done ones');
    same(await sub('a1').locator('button.fs-subtick').count(), 1, 'a task with no tasks of its own has a tick');
    const before = await spots(page, m);
    const picked = await m(() => map.selected());
    await sub('a1').locator('button.fs-subtick').click();
    await settle(page);
    same(await status('a1'), 'done', 'a click on the tick sets Done');
    same(await m(() => map.selected()), picked, 'and the selection stays as it was');
    same(await card('a').locator('.fs-subdone').textContent(), '▸ 2 done', 'the task joins the done line');
    still(before, await spots(page, m), 'a tick');
    await m(() => map.undo());
    await settle(page);
    same(await status('a1'), 'backlog', 'one undo takes it back');
    await card('a').locator('.fs-subdone').click();
    await settle(page);
    same(await card('a').locator('[data-sub]').evaluateAll((es) => es.map((e) => e.dataset.sub)), ['a1', 'a2'], 'the done line opens');
    same(await sub('a2').getAttribute('data-status'), 'done', 'the done task is marked done');
    if (process.env.SMOKE_SUBS_SHOT) await box().screenshot({ path: process.env.SMOKE_SUBS_SHOT });
    // A click on a task selects that task (S-3), as on a board; its card stays unselected.
    await sub('a1').locator('.fs-subtitle').click();
    await settle(page);
    same(await m(() => map.selected()), ['A1'], 'a click on a task selects it');
    same([await sub('a1').getAttribute('data-selected'), await card('a').getAttribute('aria-pressed')], ['true', 'false'], 'marked as selected, not its card');
    // The fold at the card's top right: the whole list becomes one "N subtasks" line, kept in the file, and undone in one step.
    const field = async () => (await m(async () => JSON.parse(await map.saved())[0].rootTopic)).children.detached.find((t) => t.formaSprintBox)?.formaSprintBox.foldedCards;
    const fold = card('a').locator('.fs-cardfold');
    same([await fold.count(), await fold.getAttribute('aria-expanded')], [1, 'true'], 'a card with tasks has a fold at its top right, open');
    const fb = await fold.boundingBox(), cb = await card('a').boundingBox();
    ok(fb.x + fb.width > cb.x + cb.width - 20 && fb.y < cb.y + 24, 'it sits in the top right corner');
    const sel = await m(() => map.selected());
    await fold.click();
    await settle(page);
    same(await card('a').locator('[data-sub]').count(), 0, 'folded: no task rows');
    same(await card('a').locator('.fs-subfolded').textContent(), '▸ 2 subtasks', 'one line says how many');
    same(await field(), ['a'], 'the file keeps it');
    same(await m(() => map.selected()), sel, 'folding does not change the selection');
    await card('a').locator('.fs-subfolded').click();
    await settle(page);
    same([await card('a').locator('[data-sub]').count(), await field()], [2, undefined], 'the line opens the list again; the field is gone');
    await fold.click();
    await settle(page);
    await m(() => map.undo());
    await settle(page);
    same([await card('a').locator('[data-sub]').count(), await field()], [2, undefined], 'one undo shows the tasks again');
    // "Collapse all" in the box's ⋯: every card folds in one undo step; "Expand all" opens them.
    const offered = async () => { await box().locator('.fsb-more').click(); return (await m(() => map.menu())).filter((i) => i !== '---').map((i) => i.title); };
    const foldAll = async () => { const t = (await offered())[1]; await m((w) => map.pick([w]), t); };
    same([(await offered()).slice(0, 2), await box().locator('.fsb-foldall').count()], [['Find a card', 'Collapse all subtasks'], 0], 'the box offers it under ⋯, not in its head');
    const spot = await spots(page, m);
    await foldAll();
    await settle(page);
    same([await card('a').locator('[data-sub]').count(), await field(), (await offered())[1]], [0, ['a'], 'Expand all subtasks'], 'every card with tasks is folded, kept in the file');
    ok(await card('a').locator('.fs-foot').textContent().then((t) => /\d+\/\d+/.test(t)), 'a folded card shows its progress');
    still(spot, await spots(page, m), 'Collapse all');
    await foldAll();
    await settle(page);
    same([await card('a').locator('[data-sub]').count(), await field(), (await offered())[1]], [2, undefined, 'Collapse all subtasks'], 'Expand all opens them again');
    await foldAll();
    await settle(page);
    await card('a').locator('.fs-cardfold').click();
    await settle(page);
    same([await card('a').locator('[data-sub]').count(), (await offered())[1]], [2, 'Collapse all subtasks'], 'a card still opens by itself');
  });

  // NP1b (docs/design/note-preview.md): a Sprint card shows no note text, so a card whose Node has a note always wears the
  // page icon (its tasks too); the mouse on the icon opens the note window, on the card nothing does.
  await scenario('note icon on a card', async ({ page, m, box, card }) => {
    await m(() => { map.setNoteOf('A', 'Why **A** matters'); map.makeSprint(['A']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    const icon = (id) => page.locator('.fsb [data-note-icon="' + id + '"]');
    same(await icon('a').count(), 1, 'a card whose Node has a note wears the icon');
    same(await page.locator('.fsb [data-note-icon]').count(), 1, 'the others do not');
    const before = await spots(page, m);
    const c = await card('a').boundingBox();
    await page.mouse.move(c.x + 30, c.y + c.height - 4, { steps: 3 }); await page.waitForTimeout(900);
    same(await m(() => map.preview()), null, 'resting on the card opens no window');
    const ib = await icon('a').boundingBox();
    await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 3 }); await page.waitForTimeout(260);
    const w = await m(() => map.preview());
    ok(w !== null && w.id === 'a' && w.title === 'A' && w.text.includes('Why') && w.strong === 1, 'resting on the icon opens the Node\'s note, formatted');
    still(before, await spots(page, m), 'the window');
    await page.mouse.move(5, 5, { steps: 3 }); await page.waitForTimeout(500);
    same(await m(() => map.preview()), null, 'it closes when the mouse leaves');
    // A task with a note wears it on its row.
    await m(() => { map.setNoteOf('A1', 'task note'); });
    await settle(page);
    same(await page.locator('.fsb [data-sub="a1"] [data-note-icon="a1"]').count(), 1, 'a task with a note wears the icon on its row');
  });

  // ---- a card with many tasks stays short: its own tasks only, a task with tasks is closed, 5 lines and a "+N"
  await scenario('long task lists fold', async ({ page, m, card }) => {
    await m(() => {
      for (let i = 0; i < 14; i++) map.graft('a', { id: 'x' + i, title: 'X' + i });
      map.graft('x0', { id: 'deep0', title: 'Deep 0' });
      map.makeSprint(['A']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1);
    });
    await settle(page);
    const ids = () => card('a').locator('[data-sub]').evaluateAll((es) => es.map((e) => e.dataset.sub));
    const less = () => card('a').locator('.fs-submore');
    same((await ids()).length, 5, 'five lines of a list of 16');
    same(await less().textContent(), '+11', 'and one line for the eleven left out');
    same(await card('a').locator('[data-sub="deep0"]').count(), 0, 'a task with a task of its own is closed');
    same(await card('a').locator('[data-sub="x0"] .fs-subarrow').getAttribute('aria-expanded'), 'false', 'its arrow says so');
    await less().click();
    await settle(page);
    same([(await ids()).length, await less().textContent()], [16, 'Show less'], 'the +11 shows the rest');
    await less().click();
    await settle(page);
    same([(await ids()).length, await less().textContent()], [5, '+11'], '"Show less" cuts it again');
    await card('a').locator('[data-sub="x0"] .fs-subarrow').click();
    await settle(page);
    same(await card('a').locator('[data-sub="deep0"]').count(), 1, 'the arrow opens a task');
    same([(await ids()).length, await less().textContent()], [17, 'Show less'], 'and the card shows its whole list, so what was opened is in sight');
    // The done tasks at the end of a long list: opening their line shows them, it does not leave them behind the "+N".
    await less().click();
    await m(() => { for (const id of ['x11', 'x12', 'x13']) map.graft('a', { id: id + 'd', title: id + ' done', formaTask: { status: 'done' } }); map.look(-200, -150, 1); });
    await settle(page);
    await less().click();
    await settle(page);
    await card('a').locator('.fs-subdone').click();
    await settle(page);
    same(await card('a').locator('[data-sub="x13d"]').count(), 1, 'the done line opens in sight');
  });

  // ---- S-3: add subtasks (Tab, the menu) and drag them: out of the card into a column, or onto another card or subtask
  await scenario('add and drag subtasks', async ({ page, m, box, card, col }) => {
    await m(() => { map.makeSprint(['A', 'B']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    const sub = (id) => box().locator('[data-sub="' + id + '"]');
    const tree = async () => {
      const kids = (t) => (t.children?.attached ?? []).map((c) => [c.title, ...(c.children?.attached?.length ? [kids(c)] : [])]);
      return kids(JSON.parse(await m(() => map.saved()))[0].rootTopic);
    };
    const task = async (title) => {
      const find = (t) => t.title === title ? t : (t.children?.attached ?? []).map(find).find(Boolean);
      return find(JSON.parse(await m(() => map.saved()))[0].rootTopic)?.formaTask ?? {};
    };
    const start = await tree();
    same(start, [['A', [['A1'], ['A2']]], ['B']], 'Central with A (A1, A2) and B');
    // ---- Tab on B where it is drawn on the map stays the map's: B is a Sprint card too, but it was not picked in the box
    await card('b').locator('.fs-title').click();
    const pb = await m(() => map.point('B'));
    await page.mouse.click(pb.x, pb.y);
    await page.keyboard.press('Tab');
    await settle(page);
    same([await page.locator('.fk-editor').count(), (await tree())[1][1]?.length], [0, 1], 'Tab on the map adds a Node on the map, as before');
    await page.keyboard.press('Escape');
    while (JSON.stringify(await tree()) !== JSON.stringify(start)) { await m(() => map.undo()); await settle(page); }
    await bring(page, m, box());
    const before = await spots(page, m);
    // ---- Tab on a card: an empty editor over it; what is typed is its last subtask, in the list; one undo step
    await card('a').locator('.fs-title').click();
    await page.keyboard.press('Tab');
    ok(await m(() => map.noteEditorOpen()), 'Tab on a card opens a new subtask for typing');
    await page.keyboard.press('Escape');
    same(await tree(), start, 'nothing typed, nothing added');
    await page.keyboard.press('Tab');
    await page.keyboard.insertText('A3');
    await page.keyboard.press('Escape');
    await settle(page);
    same(await tree(), [['A', [['A1'], ['A2'], ['A3']]], ['B']], 'the subtask is the card\'s last child Node');
    same(await card('a').locator('[data-sub]').allTextContents(), ['A1', 'A2', 'A3'], 'listed on the card');
    await m(() => map.undo());
    await settle(page);
    same(await tree(), start, 'one undo takes it away');
    // ---- "#tag" and "!2" typed in the new subtask (docs/design/typing-tags-priority.md, I3): the words leave, the tag and priority stay
    await card('a').locator('.fs-title').click();
    await page.keyboard.press('Tab');
    await page.keyboard.type('A4 #Todo');
    same(await page.locator('.forma-inline-list .forma-inline-row').evaluateAll((r) => r.map((x) => x.dataset.row)), ['new:Todo'], 'typing #Todo in a new subtask lists the new tag');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' !2');
    await page.keyboard.press('Tab');
    same(await page.locator('.fk-editor .forma-picks .fm-tag').allTextContents(), ['Todo', 'P2'], 'the picks show as chips under the editor');
    await page.keyboard.press('Escape');
    await settle(page);
    same(await tree(), [['A', [['A1'], ['A2'], ['A4']]], ['B']], 'the subtask is added without the picked words');
    same(await m(() => [map.labels('A4'), map.priorities()['A4']]), [['Todo'], '2'], 'it has the tag and the priority');
    await m(() => map.undo());
    await settle(page);
    same(await tree(), start, 'one undo takes the subtask, tag and priority away');
    // ---- Tab on a subtask: a subtask of the subtask
    await sub('a1').locator('.fs-subtitle').click();
    await page.keyboard.press('Tab');
    await page.keyboard.insertText('Deep');
    await page.keyboard.press('Escape');
    await settle(page);
    same(await tree(), [['A', [['A1', [['Deep']]], ['A2']]], ['B']], 'Tab on a subtask adds under it');
    same(await sub('a1').locator('.fs-subarrow').count(), 1, 'it gets an arrow, open');
    await m(() => map.undo());
    await settle(page);
    // ---- the menus: Add subtask on a card and on a subtask; no Remove from Sprint on a subtask
    const top = (menu) => titles(menu).map((t) => (Array.isArray(t) ? t[0] : t));
    let r = await sub('a1').boundingBox();
    same(top(await rightClick(page, m, r.x + r.width - 12, r.y + r.height / 2)), ['Status', 'Priority', 'When', 'Tags…', 'Add subtask', 'Open in map'], 'a subtask\'s menu');
    same(await m(() => map.selected()), ['A1'], 'for the subtask alone');
    await m(() => map.pick(['Add subtask']));
    ok(await m(() => map.noteEditorOpen()), 'Add subtask in the menu opens the new subtask');
    await page.keyboard.insertText('From menu');
    await page.keyboard.press('Escape');
    await settle(page);
    same(await tree(), [['A', [['A1', [['From menu']]], ['A2']]], ['B']], 'the menu adds a subtask too');
    await m(() => map.undo());
    await settle(page);
    r = await card('b').boundingBox();
    same(top(await rightClick(page, m, r.x + r.width - 12, r.y + 12)), ['Status', 'Priority', 'When', 'Tags…', 'Add subtask', 'Show as lane', 'Remove from Sprint', 'Open in map'], 'a card\'s menu has Add subtask');
    await page.keyboard.press('Escape');
    // ---- drag a subtask out of its card into the Done column: beside its card, pinned, Done
    const press = async (el) => { const b = await el.boundingBox(); await page.mouse.move(b.x + 24, b.y + b.height / 2); await page.mouse.down(); };
    const over = async (el, dy = 0.5) => { const b = await el.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height * dy, { steps: 12 }); };
    const lit = (el) => el.evaluate((e) => [e.classList.contains('fs-onto'), e.dataset.nest ?? null]);
    await press(sub('a1').locator('.fs-subtitle'));
    await over(col('done').locator('.fs-label'));
    ok(await col('done').evaluate((e) => e.classList.contains('fs-target')), 'the Done column lights up');
    await page.mouse.up();
    await settle(page);
    same(await tree(), [['A', [['A2']]], ['A1'], ['B']], 'the subtask left its card for a place beside it (A is a main branch: A1 is one now)');
    same([(await task('A1')).sprint !== undefined, (await task('A1')).status], [true, 'done'], 'pinned to the Sprint, with the column\'s status');
    same(await col('done').locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard)), ['a1'], 'a card in Done');
    same(await m(() => map.selected()), ['A1'], 'and selected');
    await m(() => map.undo());
    await settle(page);
    same(await tree(), start, 'one undo puts it back in its card');
    // ---- a card resting on a subtask of another card: it lights up, let go it is that subtask's subtask
    let early = null, rested = null;
    await press(card('b').locator('.fs-title'));
    await over(sub('a1'));
    early = await lit(sub('a1'));
    await page.waitForTimeout(650);
    rested = await lit(sub('a1'));
    if (process.env.SMOKE_SUBDRAG_SHOT) await page.screenshot({ path: process.env.SMOKE_SUBDRAG_SHOT });
    await page.mouse.up();
    await settle(page);
    same(early, [false, null], 'passing over a subtask does not light it up');
    same(rested, [true, 'Make subtask of A1'], 'resting on it lights it up with what will happen');
    same(await tree(), [['A', [['A1', [['B']]], ['A2']]]], 'let go, the card B is a subtask of A1');
    same([(await task('B')).sprint, await card('b').count()], [undefined, 0], 'no pin of its own: no card of its own any more');
    same(await box().locator('.fs-onto, [data-nest]').count(), 0, 'no mark is left');
    await m(() => map.undo());
    await settle(page);
    same(await tree(), start, 'one undo');
    // ---- a subtask resting on another card: it moves to that card
    await press(sub('a1').locator('.fs-subtitle'));
    await over(card('b'), 0.3);
    await page.waitForTimeout(650);
    rested = await lit(card('b'));
    await page.mouse.up();
    await settle(page);
    same(rested, [true, 'Make subtask of B'], 'the other card lights up');
    same(await tree(), [['A', [['A2']]], ['B', [['A1']]]], 'the subtask moved to it');
    same(await card('b').locator('[data-sub]').allTextContents(), ['A1'], 'listed there');
    await m(() => map.undo());
    await settle(page);
    // ---- let go on its own card: nothing changes
    await press(sub('a1').locator('.fs-subtitle'));
    await over(card('a').locator('.fs-title'));
    await page.waitForTimeout(650);
    same(await lit(card('a')), [false, null], 'its own card does not light up: that is its place');
    await page.mouse.up();
    await settle(page);
    same(await tree(), start, 'nothing moved');
    still(before, await spots(page, m), 'adding and dragging subtasks');
  });

  // ---- tags on the tasks of a card (tags T2 follow-up): a line of chips under the task, two at most, then +N; Display ▸ Tags turns them off
  await scenario('tags on subtasks', async ({ page, m, box, card }) => {
    await m(() => { map.makeSprint(['A', 'B']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    const chips = (id) => box().locator('[data-sub="' + id + '"] .fm-tag').allTextContents();
    same(await chips('a1'), [], 'a task with no tag shows no chips');
    const before = await spots(page, m);
    await m(() => { map.tagNodes(['A1'], 'Waiting'); map.tagNodes(['A1'], 'urgent'); });
    await settle(page);
    same(await chips('a1'), ['Waiting', 'urgent'], 'a task shows its tags under its title');
    same(await chips('a2'), [], 'the other task shows none');
    const row = await box().locator('[data-sub="a1"]').boundingBox(), line = await box().locator('[data-sub="a1"] .fs-subtags').boundingBox();
    const title = await box().locator('[data-sub="a1"] .fs-subtitle').boundingBox();
    const chipLeft = await box().locator('[data-sub="a1"] .fs-subtags .fm-tag').first().evaluate((e) => e.getBoundingClientRect().left);
    ok(Math.abs(chipLeft - title.x) <= 3, `the chips start level with the title (${chipLeft}, ${title.x})`);
    ok(line.y >= title.y + title.height - 1 && line.y + line.height <= row.y + row.height + 0.5, 'the chips sit on their own line inside the row, under the title');
    await m(() => map.tagNodes(['A1'], 'later'));
    await settle(page);
    same(await chips('a1'), ['Waiting', 'urgent', '+1'], 'two chips, then +1');
    still(before, await spots(page, m), 'tags on a task');
    // The card's own chips are separate (three, then +N).
    await m(() => { for (const n of ['one', 'two', 'three', 'four']) map.tagNodes(['A'], n); });
    await settle(page);
    same(await card('a').locator(':scope > .fm-tags .fm-tag').allTextContents(), ['one', 'two', 'three', '+1'], 'a card shows three, then +1');
    // Display ▸ Tags off hides both.
    await box().locator('.fsb-display').click();
    await settle(page);
    await box().locator('.fk-choice', { hasText: 'On cards' }).locator('button', { hasText: 'Tags' }).click();
    await settle(page);
    same([await chips('a1'), await card('a').locator('.fm-tag').count()], [[], 0], 'Tags off: no chips on the card or its tasks');
  });

  // ---- Display: the board's choices for what a card shows, kept in the box, one undo step each
  await scenario('Display choices', async ({ page, m, box, card }) => {
    await m(() => { map.setStatus(['A2'], 'done'); map.setPriority(['A'], 1); map.makeSprint(['A']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    const saved = async () => JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox;
    same([await card('a').locator('.fb-priority').count(), await card('a').locator('[data-sub]').count(), await card('a').locator('.fs-subdone').count()], [1, 1, 1], 'a card shows its priority, its open task and the done line');
    same(await box().locator('.fk-display').count(), 0, 'the panel is closed at first');
    const before = await spots(page, m);
    await box().locator('.fsb-display').click();
    await settle(page);
    same(await box().locator('.fk-choicename').allTextContents(), ['Lanes', 'On cards', 'Cards', 'Done subtasks'], 'Lanes first (Lane style only while rows are drawn), then the board\'s choices a Sprint card has (no Inside/Cards for subtasks yet)');
    same(await box().locator('.fk-choice').nth(1).locator('button').allTextContents(), ['Subtasks', 'Priority', 'Progress', 'Tags', 'Time'], 'the fields of a card');
    same(await saved(), { sprint: await saved().then((v) => v.sprint), style: 'top' }, 'opening the panel writes nothing');
    if (process.env.SMOKE_DISPLAY_SHOT) await box().screenshot({ path: process.env.SMOKE_DISPLAY_SHOT });
    // Priority off: the badge goes, the choice is in the file.
    await box().locator('.fk-choice', { hasText: 'On cards' }).locator('button', { hasText: 'Priority' }).click();
    await settle(page);
    same(await card('a').locator('.fb-priority').count(), 0, 'Priority off: no badge');
    same((await saved()).hidden, ['priority'], 'kept in the box');
    await m(() => map.undo());
    await settle(page);
    same([await card('a').locator('.fb-priority').count(), (await saved()).hidden], [1, undefined], 'one undo');
    // Subtasks off, then Compact: no list; the title is one line.
    await box().locator('.fk-choice', { hasText: 'On cards' }).locator('button', { hasText: 'Subtasks' }).click();
    await settle(page);
    same(await card('a').locator('.fs-sublist').count(), 0, 'Subtasks off: no list');
    await box().locator('.fk-choice', { hasText: 'On cards' }).locator('button', { hasText: 'Subtasks' }).click();
    await box().locator('.fk-choice', { hasText: 'Cards' }).locator('button', { hasText: 'Compact' }).click();
    await settle(page);
    same([await card('a').locator('.fs-sublist').count(), await card('a').evaluate((e) => e.classList.contains('fs-compact'))], [0, true], 'Compact: no task list, a compact card');
    same((await saved()).compact, true, 'kept in the box');
    await box().locator('.fk-choice', { hasText: 'Cards' }).locator('button', { hasText: 'Normal' }).click();
    // Done subtasks: Show keeps them in the list; the done line's state is kept in the file too.
    await box().locator('.fk-choice', { hasText: 'Done subtasks' }).locator('button', { hasText: 'Show' }).click();
    await settle(page);
    same(await card('a').locator('[data-sub]').evaluateAll((es) => es.map((e) => e.dataset.sub)), ['a1', 'a2'], 'Show: the done task stays in the list');
    await box().locator('.fk-choice', { hasText: 'Done subtasks' }).locator('button', { hasText: 'Fold' }).click();
    await card('a').locator('.fs-subdone').click();
    await settle(page);
    same((await saved()).doneOpen, ['a'], 'opening the done line is kept in the file');
    still(before, await spots(page, m), 'Display choices');
    // The panel stays where it was after a redraw; a reload of the file keeps the choices (they are in the box).
    await box().locator('.fsb-display').click();
    await settle(page);
    same(await box().locator('.fk-display').count(), 0, 'the Display button closes the panel');
  });

  await scenario('header: End Sprint, Add cards, Display and More in one row', async ({ page, m, box }) => {
    await m(() => { map.makeSprint(['A1', 'B']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle(page);
    const names = ['.fs-name', '.fs-tally', '.fs-end', '.fsb-add', '.fsb-display', '.fsb-more'];
    const tops = [];
    for (const n of names) tops.push(Math.round((await box().locator(n).first().boundingBox()).y + (await box().locator(n).first().boundingBox()).height / 2));
    ok(Math.max(...tops) - Math.min(...tops) <= 12, 'one row: ' + tops.join(','));
    same(await box().locator('.fsb-rows, .fsb-style, .fsb-find, .fsb-foldall').count(), 0, 'no Rows by area, Top bar, magnifier or Collapse all button in the head');
    same(await box().locator('.fs-kind').count(), 0, '"Sprint 1" says what it is by its name');
    const looks = await box().locator('.fs-titleline > button').evaluateAll((es) => es.map((e) => { const s = getComputedStyle(e); return s.height + ' ' + s.borderTopLeftRadius + ' ' + e.classList.contains('forma-boxbtn'); }));
    same([...new Set(looks)], ['28px 6px true'], 'one look for every button in the head');
    await box().locator('.fsb-more').click();
    await settle(page);
    const menu = titles(await m(() => map.menu())).map((i) => (Array.isArray(i) ? i[0] : i));
    ok(menu.includes('Delete'), 'the box menu: ' + menu.join(', '));
    const bb = await box().boundingBox();
    for (const n of names) { const r = await box().locator(n).first().boundingBox(); ok(r.x >= bb.x && r.x + r.width <= bb.x + bb.width + 1, n + ' is inside the box'); }
  });

  await scenario('rows by area', async ({ page, m, box, card }) => {
    for (const zoom of [1, 1.5]) {
      await m(([z]) => { map.makeSprint(['A1', 'B']); map.look(-200, -150, z); map.command('show-sprint'); map.look(-200, -150, z); }, [zoom]);
      await settle(page);
      same(await box().locator('.fsb-row').count(), 0, 'rows are off at first: the three columns');
      const before = await spots(page, m);
      same(await laneOn(page, box, 'Lanes', 'By area'), 'false', 'the Lanes row says By area is off');
      await laneClick(page, box, 'Lanes', 'By area');
      await settle(page);
      same(await box().locator('.fsb-row').evaluateAll((r) => r.map((x) => x.dataset.area)), ['a', 'b'], `one row for each main branch with cards (${zoom}x)`);
      same(await box().locator('.fsb-lanename').allTextContents(), ['A', 'B'], 'named in a bar above each row (Top bar, the style of a new box)');
      same(await box().locator('.fsb-row[data-area=a] [data-column=backlog] [data-scard]').count(), 1, 'A1 is in its row');
      same(await box().locator('.fsb-row[data-area=b] [data-column=backlog] [data-scard]').count(), 1, 'B is in its row');
      still(before, await spots(page, m), 'switching rows on');
      same(JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox.lanes, true, 'saved in the box field');
      // A real drag of a card to Done within its row sets its status, and the row stays.
      const from = await card('a1').boundingBox();
      const to = await box().locator('.fsb-row[data-area=a] [data-column=done]').boundingBox();
      await page.mouse.move(from.x + 20, from.y + 10);
      await page.mouse.down();
      await page.mouse.move(from.x + 60, from.y + 14, { steps: 6 });
      await page.mouse.move(to.x + to.width / 2, to.y + 20, { steps: 10 });
      await page.mouse.up();
      await settle(page);
      same(await box().locator('.fsb-row[data-area=a] [data-column=done] [data-scard]').count(), 1, 'A1 is Done, in its row');
      still(before, await spots(page, m), 'a card dragged');
      // Dropped in another branch's row it does not count: the card stays where it was.
      const other = await box().locator('.fsb-row[data-area=b] [data-column=wip]').boundingBox();
      const doneCard = await card('a1').boundingBox();
      await page.mouse.move(doneCard.x + 20, doneCard.y + 10);
      await page.mouse.down();
      await page.mouse.move(doneCard.x + 60, doneCard.y + 30, { steps: 6 });
      await page.mouse.move(other.x + other.width / 2, other.y + 20, { steps: 10 });
      await page.mouse.up();
      await settle(page);
      same(await box().locator('.fsb-row[data-area=a] [data-column=done] [data-scard]').count(), 1, 'a drop in another branch\'s row changes nothing');
      await m(() => map.undo());
      await settle(page);
      await m(() => map.undo());
      await settle(page);
      same(await box().locator('.fsb-row').count(), 0, 'undo: rows off');
      still(before, await spots(page, m), 'undo');
      await m(() => map.undo());
      await m(() => map.undo());
      await settle(page);
    }
  });

  // ---- SL1: a card shown as a lane (docs/design/sprint-lanes.md): its tasks are the cards of a row, only the box changes
  for (const zoom of [1, 1.5]) await scenario(`lanes at ${zoom}x`, async ({ page, m, box, card }) => {
    const saved = async () => JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox;
    const attached = async () => JSON.stringify(JSON.parse(await m(() => map.saved()))[0].rootTopic.children.attached);
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(([z]) => { map.makeSprint(['A', 'B']); map.look(-200, -150, z); map.command('show-sprint'); map.look(-200, -150, z); map.select([]); }, [zoom]);
    await settle(page);
    same(await laneOn(page, box, 'Lane style', 'Top bar'), 'none', 'no rows drawn: no lane style to choose');
    same(await box().locator('.fs-tally').textContent(), '0 of 2 done', 'two cards');
    const before = await spots(page, m);
    const treeBefore = await attached();
    // ---- Show as lane: the card becomes a row, its tasks the cards of the row
    const c = await card('a').boundingBox();
    const menu = titles(await rightClick(page, m, c.x + 20, c.y + 10)).map((i) => (Array.isArray(i) ? i[0] : i));
    ok(menu.includes('Show as lane'), 'a card\'s menu has Show as lane');
    await m(() => map.pick(['Show as lane']));
    await settle(page);
    same(await box().locator('.fsb-row').evaluateAll((r) => r.map((x) => x.dataset.area)), ['~cards', 'lane:a'], 'the other cards stay in a row of cards, the lane is its own row');
    same(await box().locator('.fsb-row[data-area="lane:a"] .fsb-lanename').textContent(), 'A', 'named by its card');
    same(await box().locator('.fsb-row[data-area="lane:a"] [data-column=backlog] [data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard).length), 2, 'its two tasks are cards of the row');
    same(await box().locator('.fsb-row[data-area="~cards"] [data-scard]').count(), 1, 'B is the one plain card');
    same(await card('a').count(), 0, 'the lane is no card');
    same(await box().locator('.fs-tally').textContent(), '0 of 3 done', 'the lane counts its tasks, not itself');
    same(await box().locator('.fsb-top').count(), 1, 'a new box starts with the Top bar');
    same((await saved()).laneCards.length, 1, 'the box keeps the list');
    same(await attached(), treeBefore, 'the map did not change (the tasks and the pin stay)');
    still(before, await spots(page, m), 'showing a lane');
    // ---- a task of the lane is dragged to Done in its row: its own status; the lane follows
    const a1 = await card('a1').boundingBox();
    const done = await box().locator('.fsb-row[data-area="lane:a"] [data-column=done]').boundingBox();
    await page.mouse.move(a1.x + 20, a1.y + 10);
    await page.mouse.down();
    await page.mouse.move(a1.x + 60, a1.y + 14, { steps: 6 });
    await page.mouse.move(done.x + done.width / 2, done.y + 20, { steps: 10 });
    await page.mouse.up();
    await settle(page);
    same(await box().locator('.fsb-row[data-area="lane:a"] [data-column=done] [data-scard]').count(), 1, 'A1 is Done, in the lane\'s row');
    same(await box().locator('.fs-tally').textContent(), '1 of 3 done', 'one of three');
    same(await box().locator('.fsb-row[data-area="~cards"] [data-column=done] [data-scard]').count(), 0, 'the card of another row did not move');
    // A task right-clicked has its own menu: no Remove from Sprint, no Show as lane.
    const t2 = await card('a2').boundingBox();
    const taskMenu = titles(await rightClick(page, m, t2.x + 20, t2.y + 10)).map((i) => (Array.isArray(i) ? i[0] : i));
    ok(!taskMenu.includes('Remove from Sprint') && !taskMenu.includes('Show as lane'), 'a task of a lane: no pin of its own, and not a lane itself');
    await page.keyboard.press('Escape');
    // ---- Top bar and Left column: the style button, the fold
    same(await laneOn(page, box, 'Lane style', 'Top bar'), 'true', 'the Top bar button is on');
    await box().locator('.fsb-rowfold').first().click();
    await settle(page);
    same(await saved().then((v) => v.foldedRows), ['~cards'], 'a bar\'s arrow folds its row, kept in the box');
    same(await box().locator('.fsb-row[data-area="~cards"] [data-scard]').count(), 0, 'its cards are hidden');
    await box().locator('.fsb-rowfold').first().click();
    await settle(page);
    await laneClick(page, box, 'Lane style', 'Left column');
    same([await box().locator('.fsb-top').count(), await box().locator('.fsb-rowfold').count()], [0, 0], 'Left column: the names in a column, no arrows');
    same(await saved().then((v) => v.style), undefined, 'the file has no style then');
    const lane = box().locator('.fsb-lane[data-slane="' + (await saved()).laneCards[0] + '"]');
    same(await lane.count(), 1, 'the lane\'s name is its row\'s first cell');
    still(before, await spots(page, m), 'the lane style');
    // ---- Show as card: from the lane's name, one step
    const n = await lane.boundingBox();
    const back = titles(await rightClick(page, m, n.x + 20, n.y + 12)).map((i) => (Array.isArray(i) ? i[0] : i));
    ok(back.includes('Show as card') && !back.includes('Show as lane'), 'a lane\'s menu has Show as card');
    await m(() => map.pick(['Show as card']));
    await settle(page);
    same([await box().locator('.fsb-row').count(), await card('a').count()], [0, 1], 'a card again, the plain columns');
    same((await saved()).laneCards, undefined, 'no list left');
    // One undo each: back to a lane, then to a card.
    await m(() => map.undo());
    await settle(page);
    same(await box().locator('.fsb-row').count(), 2, 'undo: a lane again');
    await m(() => map.undo());
    await m(() => map.undo());
    await m(() => map.undo());
    await settle(page);
    same(await box().locator('.fsb-row').count(), 2, 'undo of the style and the fold');
  });

  // ---- SL2: dragging lanes (docs/design/sprint-lanes.md). A card let go in the lane column is a lane (only the box changes);
  // lanes change order; a card let go in a lane's cell is a task of it and a lane resting on a card is its subtask (the map
  // moves); a lane let go among the plain cards is a card again; a main branch lane is never nested. One undo each.
  for (const zoom of [1, 1.5]) await scenario(`drag lanes at ${zoom}x`, async ({ page, m, box, card }) => {
    const saved = async () => JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).formaSprintBox;
    const tree = async () => {
      const kids = (t) => (t.children?.attached ?? []).map((c) => [c.title, ...(c.children?.attached?.length ? [kids(c)] : [])]);
      return kids(JSON.parse(await m(() => map.saved()))[0].rootTopic);
    };
    const task = async (title) => {
      const find = (t) => t.title === title ? t : (t.children?.attached ?? []).map(find).find(Boolean);
      return find(JSON.parse(await m(() => map.saved()))[0].rootTopic)?.formaTask ?? {};
    };
    const rows = () => box().locator('.fsb-row').evaluateAll((r) => r.map((x) => x.dataset.area));
    const name = (id) => box().locator('.fsb-lane[data-slane="' + id + '"]');
    const lit = (el) => el.evaluate((e) => [e.classList.contains('fs-onto'), e.dataset.nest ?? null]);
    // Presses on [from], carries it to the point [to] gives (asked once the drag is on, so the New lane strip shows),
    // rests [rest] ms, runs [during], lets go.
    const carry = async (from, to, { rest = 0, during } = {}) => {
      const a = await from.boundingBox();
      await page.mouse.move(a.x + 14, a.y + Math.min(10, a.height / 2));
      await page.mouse.down();
      await page.mouse.move(a.x + 40, a.y + 20, { steps: 6 });
      const b = await to();
      await page.mouse.move(b.x, b.y, { steps: 12 });
      if (rest) await page.waitForTimeout(rest);
      const seen = during ? await during() : undefined;
      await page.mouse.up();
      await settle(page);
      return seen;
    };
    const at = (el, dy = 0.5) => async () => { const r = await el.boundingBox(); return { x: r.x + Math.min(30, r.width / 2), y: r.y + r.height * dy }; };
    await page.setViewportSize({ width: 2000, height: 900 });
    // C (with C1) under A: B is a main branch, A1 and C are cards under A.
    await m(() => map.graft('a', { id: 'c', title: 'C', children: { attached: [{ id: 'c1', title: 'C1' }] } }));
    await m(([z]) => { map.makeSprint(['B', 'C', 'A1']); map.look(-200, -150, z); map.command('show-sprint'); map.look(-200, -150, z); map.select([]); }, [zoom]);
    await settle(page);
    const start = await tree();
    same(start, [['A', [['A1'], ['A2'], ['C', [['C1']]]]], ['B']], 'Central with A (A1, A2, C with C1) and B');
    same(await rows(), [], 'three plain cards, no rows');
    const before = await spots(page, m);
    // ---- a card let go on the New lane strip: the box's first lane; the map stays
    let strip = null;
    await carry(card('c').locator('.fs-title'), async () => {
      const s = await box().locator('.fsb-newlane').boundingBox();
      strip = s;
      if (process.env.SMOKE_LANE_SHOT && zoom === 1) {
        await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2, { steps: 4 });
        await page.screenshot({ path: process.env.SMOKE_LANE_SHOT });
      }
      return { x: s.x + s.width / 2, y: s.y + s.height / 2 };
    });
    ok(strip !== null && strip.height > 10, 'carrying a card shows the New lane strip');
    same(await rows(), ['~cards', 'lane:c'], 'C is a lane, its task C1 a card of its row');
    same([(await saved()).laneCards, await tree()], [['c'], start], 'only the box changed');
    still(before, await spots(page, m), 'a card made a lane');
    await m(() => map.undo());
    await settle(page);
    same(await rows(), [], 'one undo: a card again');
    same(await box().locator('.fsb-newlane').evaluate((e) => getComputedStyle(e).display), 'none', 'the strip shows only during a drag');
    // Escape while carrying: nothing changes and the strip goes.
    await carry(card('a1').locator('.fs-title'), at(box().locator('.fsb-newlane')), { during: () => page.keyboard.press('Escape') });
    same([await rows(), await box().locator('.fsb-newlane').evaluate((e) => getComputedStyle(e).display)], [[], 'none'], 'Escape: no lane, no strip left');
    await m(() => map.redo());
    await settle(page);
    // ---- a card let go in the lane's Done cell: under C in the map, its pin gone, Done
    await carry(card('a1').locator('.fs-title'), at(box().locator('.fsb-row[data-area="lane:c"] [data-column=done]'), 0.3));
    same(await tree(), [['A', [['A2'], ['C', [['C1'], ['A1']]]]], ['B']], 'A1 is C\'s last task in the map');
    same([(await task('A1')).sprint, (await task('A1')).status], [undefined, 'done'], 'no pin of its own, the column\'s status');
    same(await box().locator('.fsb-row[data-area="lane:c"] [data-column=done] [data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard)), ['a1'], 'a card of the lane\'s row');
    await m(() => map.undo());
    await settle(page);
    same(await tree(), start, 'one undo');
    // ---- the main branch B let go on the Cards row's name (below its middle): a lane before C
    await carry(card('b').locator('.fs-title'), at(box().locator('.fsb-row[data-area="~cards"] .fsb-lane'), 0.8));
    same([(await saved()).laneCards, await rows()], [['b', 'c'], ['~cards', 'lane:b', 'lane:c']], 'B is a lane, right after the row of cards');
    same(await tree(), start, 'the map stays');
    // ---- a lane's name let go on the upper half of another lane's name: before it
    await carry(name('c').locator('.fsb-lanename'), at(name('b'), 0.25));
    same((await saved()).laneCards, ['c', 'b'], 'C before B');
    same(await tree(), start, 'only the box changed');
    // ---- a card resting on a lane's name is not put into the lane: the name is the lane column (a lane before it)
    const onName = await carry(card('a1').locator('.fs-title'), at(name('b').locator('.fsb-lanename'), 0.3), { rest: 650, during: () => lit(name('b')) });
    same(onName, [false, null], 'a lane\'s name does not light up');
    same([(await saved()).laneCards, await tree()], [['c', 'a1', 'b'], start], 'A1 is a lane before B; the map stays');
    await m(() => map.undo());
    await settle(page);
    // ---- a lane's name let go in a cell of the plain cards: a card again, with the column's status
    await carry(name('b').locator('.fsb-lanename'), at(box().locator('.fsb-row[data-area="~cards"] [data-column=wip]'), 0.5));
    same([(await saved()).laneCards, (await task('B')).status, await card('b').count()], [['c'], 'wip', 1], 'B is a WIP card again');
    same(await tree(), start, 'the map stays');
    await m(() => map.undo());
    await settle(page);
    same((await saved()).laneCards, ['c', 'b'], 'one undo: a lane again');
    // ---- a lane resting on a card: it lights up; let go, the lane is its subtask, in the map too
    const seen = await carry(name('c').locator('.fsb-lanename'), at(card('a1'), 0.4), { rest: 650, during: () => lit(card('a1')) });
    same(seen, [true, 'Make subtask of A1'], 'resting on A1 lights it up');
    same(await tree(), [['A', [['A1', [['C', [['C1']]]]], ['A2']]], ['B']], 'C (with C1) is under A1');
    same([(await task('C')).sprint, (await saved()).laneCards], [undefined, ['b']], 'its pin and its lane are gone');
    same(await box().locator('.fs-onto, [data-nest]').count(), 0, 'no mark is left');
    await m(() => map.undo());
    await settle(page);
    same([await tree(), (await saved()).laneCards], [start, ['c', 'b']], 'one undo puts the Node, its pin and its lane back');
    // ---- a main branch lane resting on a card does not light it: it would move a whole area
    const area = await carry(name('b').locator('.fsb-lanename'), at(card('a1'), 0.4), { rest: 650, during: async () => { const l = await lit(card('a1')); await page.keyboard.press('Escape'); return l; } });
    same(area, [false, null], 'a main branch lane does not light a card');
    same([await tree(), (await saved()).laneCards], [start, ['c', 'b']], 'nothing moved');
    // ---- Left column: the corner above the names is the lane column's top
    await laneClick(page, box, 'Lane style', 'Left column');
    await settle(page);
    await carry(name('b').locator('.fsb-lanename'), at(box().locator('.fsb-lane-corner'), 0.5));
    same([(await saved()).laneCards, await tree()], [['b', 'c'], start], 'B let go on the corner: the first lane');
    still(before, await spots(page, m), 'dragging lanes');
  });

  // ---- M4: dragging onto a box pins to its Sprint, with the column's status; nothing moves
  // Presses at [from] and lets go at [to] (page points), with [during] run before the button comes up.
  const dragTo = async (page, from, to, during = async () => {}) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await during();
    await page.mouse.up();
    await settle(page);
  };
  const middle = async (el) => { const b = await el.boundingBox(); return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 40) }; };
  const nodeAt = async (m, title) => { const r = await m((t) => map.rect(t), title); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
  const marked = (el) => el.evaluate((e) => e.classList.contains('fs-target'));
  const taskOf = async (m, id) => {
    const find = (t) => (t.id === id ? t : [...(t.children?.attached ?? []), ...(t.children?.detached ?? [])].map(find).find(Boolean));
    return find(JSON.parse(await m(() => map.saved()))[0].rootTopic)?.formaTask ?? {};
  };

  for (const zoom of [1, 1.5]) await scenario(`drag a Node onto the box at ${zoom}x`, async ({ page, m, box, card, col }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(([z]) => { map.makeSprint(['A1']); map.look(-200, -150, z); map.command('show-sprint'); map.look(-200, -150, z); map.select([]); }, [zoom]);
    await settle(page);
    await bring(page, m, box(), { x: 1000, y: 80 });
    const ids = await m(() => map.sprintIds());
    const shape = await m(() => map.tree());
    const spot0 = await spots(page, m);
    const b0 = await m(() => map.rect('B'));

    // Let go on the box's title: no column, nothing happens (the Node does not float off either).
    await dragTo(page, await nodeAt(m, 'A2'), await middle(box().locator('.fs-range')));
    same([await card('a2').count(), await m(() => map.tree())], [0, shape], 'a drop on the title pins nothing and moves nothing');
    still(spot0, await spots(page, m), 'a drop on the title');

    let lit = null, slot = null;
    await dragTo(page, await nodeAt(m, 'B'), await middle(col('wip')), async () => { lit = await marked(col('wip')); slot = await box().locator('.fs-before').count(); });
    same(lit, true, 'the column under the pointer lights up');
    same(slot, 0, 'with no line between cards: a box sorts its cards itself');
    same(await col('wip').locator('[data-scard="b"]').count(), 1, 'B is a card of the Sprint, in the column it was let go on');
    same([(await taskOf(m, 'b')).sprint, (await taskOf(m, 'b')).status], [ids[0], 'wip'], 'pinned, with the column\'s status');
    same(await m(() => map.tree()), shape, 'B stays where it is on the map');
    same(await m(() => map.pins()), ['A1', 'B'], 'and wears the pin');
    const b1 = await m(() => map.rect('B'));
    ok(near(b1.left, b0.left) && near(b1.top, b0.top), 'B does not move');
    same(await m(() => map.selected()), ['B'], 'the dropped Node stays selected');
    still(spot0, await spots(page, m), 'a Node dropped on the box');
    same(await box().locator('.fs-target').count(), 0, 'no mark left after the drop');
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await card('b').count(), (await taskOf(m, 'b')).sprint], [0, undefined], 'one undo takes it back');
    still(spot0, await spots(page, m), 'undo');

    // Again, on Done.
    const note0 = await m(() => map.tree());
    await dragTo(page, await nodeAt(m, 'B'), await middle(col('done')));
    same((await taskOf(m, 'b')).status, 'done', 'Done column: Done');
    same(await m(() => map.tree()), note0, 'nothing moved');

    // A column's title takes the drop too, with rows by area as without.
    await laneClick(page, box, 'Lanes', 'By area');
    const title = box().locator('.fsb-rowheads .fs-label[data-status="wip"]');
    let head = null;
    await dragTo(page, await nodeAt(m, 'A2'), await middle(title), async () => { head = await marked(title); });
    same([head, (await taskOf(m, 'a2')).sprint, (await taskOf(m, 'a2')).status], [true, ids[0], 'wip'], 'rows by area: the WIP title lights up and takes the drop');
  });

  // Map Nodes and Note Boxes let go on a card of the box after resting there (K2, the board's K1): about half a second
  // lights the card up "Make subtask of …", and let go the whole branch is its last subtask; a Note Box is read into the
  // one card its text makes. Without the rest the Node is pinned in the column as before. One undo; nothing else moves.
  for (const zoom of [1, 1.5]) await scenario(`drag a Node and a Note Box onto a card at ${zoom}x`, async ({ page, m, box, card }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(([z]) => { map.makeSprint(['A1']); map.look(-200, -150, z); map.command('show-sprint'); map.look(-200, -150, z); map.select([]); }, [zoom]);
    await settle(page);
    await bring(page, m, box(), { x: 1000, y: 80 });
    const shape = await m(() => map.tree());
    const spot0 = await spots(page, m);
    const lit = (el) => el.evaluate((e) => [e.classList.contains('fs-onto'), e.dataset.nest ?? null]);

    // Resting on the card lights it up; before that it does not.
    let early = null, rested = null, cols = null;
    await dragTo(page, await nodeAt(m, 'B'), await middle(card('a1')), async () => {
      early = await lit(card('a1'));
      await page.waitForTimeout(600);
      rested = await lit(card('a1'));
      cols = await box().locator('.fs-target').count();
    });
    same(early, [false, null], 'passing over a card does not light it up');
    same(rested, [true, 'Make subtask of A1'], 'resting on it lights it up with what will happen');
    same(cols, 0, 'and no column is marked then');
    same(await m(() => map.tree()), 'Central(A(A1(B),A2)) [note:Shopping/- eggs/- milk] [Sprint 1]', 'let go, B is a subtask of A1 on the map');
    same(await card('a1').locator('[data-sub="b"]').count(), 1, 'and the card lists it');
    same(await box().locator('[data-nest]').count(), 0, 'no mark is left');
    same(await m(() => map.selected()), ['B'], 'the dropped Node stays selected');
    still(spot0, await spots(page, m), 'a Node let go on a card');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await m(() => map.tree()), shape, 'one undo puts it back');
    still(spot0, await spots(page, m), 'undo');

    // No rest: pinned in the column, as before.
    await dragTo(page, await nodeAt(m, 'B'), await middle(card('a1')));
    same(await m(() => map.tree()), shape, 'no rest, nothing moves on the map');
    same(await m(() => map.pins()), ['A1', 'B'], 'B is pinned to the Sprint instead');
    await page.keyboard.press('Control+z');
    await settle(page);

    // A Note Box: read into one card, which is the card\'s subtask.
    let noteLit = null;
    const noteAt = await nodeAt(m, 'note:Shopping');
    await page.mouse.move(noteAt.x, noteAt.y);
    await dragTo(page, await m(() => map.point('note:Shopping', 'grip')), await middle(card('a1')), async () => {
      await page.waitForTimeout(600);
      noteLit = await lit(card('a1'));
    });
    same(noteLit, [true, 'Make subtask of A1'], 'a Note Box lights the card up too');
    same(await m(() => map.tree()), 'Central(A(A1(Shopping(eggs,milk)),A2),B) [Sprint 1]', 'it is one card with its lines as subtasks');
    await page.keyboard.press('Control+z');
    await settle(page);
    same(await m(() => map.tree()), shape, 'one undo gives the Note Box back');
    still(spot0, await spots(page, m), 'a Note Box let go on a card, then undo');
  });

  await scenario('drag a card to another box', async ({ page, m, box }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(() => { map.makeSprint(['A1', 'B']); map.makeNextSprint(); map.look(-300, -250, 1); map.command('show-sprint'); map.command('show-sprint', map.sprintIds()[1]); map.look(-300, -250, 1); map.select([]); });
    await settle(page);
    const ids = await m(() => map.sprintIds());
    const now = page.locator(`.fsb[data-sprint="${ids[0]}"]`), next = page.locator(`.fsb[data-sprint="${ids[1]}"]`);
    await bring(page, m, now, { x: 120, y: 80 });
    const spot0 = await spots(page, m, now), next0 = await next.boundingBox();
    const shape = await m(() => map.tree());
    let lit = null;
    const target = next.locator('[data-column="done"]');
    await dragTo(page, await middle(now.locator('[data-scard="a1"]')), await middle(target), async () => { lit = await marked(target); });
    same(lit, true, 'the other box\'s column lights up');
    same([await now.locator('[data-scard]').count(), await next.locator('[data-column="done"] [data-scard="a1"]').count()], [1, 1], 'the card moves to the other box, in the column it was let go on');
    same([(await taskOf(m, 'a1')).sprint, (await taskOf(m, 'a1')).status], [ids[1], 'done'], 'pinned to the other Sprint, with that status');
    same(await m(() => map.tree()), shape, 'the map does not change');
    still(spot0, await spots(page, m, now), 'a card to another box');
    const next1 = await next.boundingBox();
    ok(near(next1.x, next0.x) && near(next1.y, next0.y), 'the other box keeps its corner');
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await now.locator('[data-scard]').count(), (await taskOf(m, 'a1')).sprint], [2, ids[0]], 'one undo puts it back');
    // Both cards selected: both go.
    await now.locator('[data-scard="a1"]').click();
    await now.locator('[data-scard="b"]').click({ modifiers: ['Shift'] });
    await dragTo(page, await middle(now.locator('[data-scard="b"]')), await middle(next.locator('[data-column="backlog"]')));
    same([await now.locator('[data-scard]').count(), await next.locator('[data-scard]').count()], [0, 2], 'the selected cards go together');
  });

  await scenario('drag a board card onto the box', async ({ page, m, box, card, col, at }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(() => { map.makeSprint([]); map.look(-200, -150, 1); map.command('show-sprint'); map.select([]); });
    await settle(page);
    // A floating Node with one lane of two tasks below the box, made a board.
    const corner = JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached.find((t) => t.formaSprintBox).position;
    const plan = { id: 'plan', title: 'Plan', position: { x: corner.x + 60, y: corner.y + 380 }, children: { attached: [
      { id: 'lane', title: 'Lane', children: { attached: [{ id: 't1', title: 'T1' }, { id: 't2', title: 'T2' }] } },
    ] } };
    await m(([p]) => map.addFloating([p]), [plan]);
    await m(() => map.render());
    await bring(page, m, box(), { x: 300, y: 40 });
    const a = await at('Plan');
    await page.mouse.click(a.x, a.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Kanban']));
    await settle(page);
    const board = page.locator('[data-local-board="plan"]');
    same(await board.count(), 1, 'Plan is a board');
    await bring(page, m, box(), { x: 300, y: 40 });
    const board0 = await board.boundingBox(), spot0 = await spots(page, m);
    let lit = null, out = null;
    await dragTo(page, await middle(board.locator('[data-task="t2"]')), await middle(col('wip')), async () => {
      lit = await marked(col('wip'));
      out = await page.locator('.fk-ghost').evaluate((g) => g.classList.contains('fk-ghost-out'));
    });
    same([lit, out], [true, false], 'over the box: its column lights up, and the card is not shown leaving the board');
    same(await card('t2').count(), 1, 'the card is in the Sprint');
    same((await taskOf(m, 't2')).sprint, (await m(() => map.sprintIds()))[0], 'pinned');
    same((await taskOf(m, 't2')).status, 'wip', 'with the column\'s status');
    same(await board.locator('[data-task="t2"]').count(), 1, 'and it stays on its board');
    const board1 = await board.boundingBox();
    ok(near(board1.x, board0.x) && near(board1.y, board0.y), 'the board keeps its top-left corner');
    still(spot0, await spots(page, m), 'a board card dropped on the box');
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await card('t2').count(), (await taskOf(m, 't2')).sprint], [0, undefined], 'one undo takes it back');
  });

  await scenario('not off the master map', async ({ page, m, box }) => {
    await m(() => { map.makeSprint([]); map.command('show-sprint'); });
    await settle(page);
    same(await box().count(), 1, 'a box on the master map');
    await m(() => map.setMaster(false));
    await m(() => map.render());
    await settle(page);
    same(await box().count(), 0, 'another map draws no box');
    same(titles(await rightClick(page, m, 1100, 60)), ['New note', 'New Node', 'New flowchart', 'Paste', 'Paste as separate notes', 'Add Markdown file…', 'Boundary here', 'Search', 'Fit whole map', 'Recentre', 'Turn into page', 'Pitch', 'Share…', 'All keys'], 'and offers no Sprint items');
  });

  // ---- LV4b/LV4c: the box reads cards behind doors (docs/design/master-behind-doors.md) and writes a change to the file the card lives in
  const RA = 'Areas/RA.forma';
  const RA_ROOT = `root-${RA}`;
  await scenario('reads and changes a card behind a door', async ({ page, m, box, card, col }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(([p, r]) => {
      map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]);
      map.makeSprint(['A1']); map.makeDoor('b', p, r);
      map.look(-300, -250, 1); map.command('show-sprint'); map.look(-300, -250, 1); map.select([]);
      map.pinInFile(p, 'drj', 'wip');
    }, [RA, RA_ROOT]);
    await settle(page); await settle(page);
    same(await col('wip').locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard)), ['drj'], 'the card in the file behind the door is in WIP');
    same(await box().locator('.fs-tally').textContent(), '0 of 2 done', 'the tally counts it');
    ok((await card('drj').textContent()).includes('RA'), `with the path from this map (${await card('drj').textContent()})`);
    same(await box().locator('.fsb-notes').count(), 0, 'nothing is said about files that read');
    const text = await m(() => map.mapText());
    const undoable = await m(() => map.canUndo());
    const told = () => m(() => map.notices().join(' | '));
    // Dragged to Done: written to RA, this map not touched; the notice says where, with Undo.
    await dragTo(page, await middle(card('drj')), await middle(col('done')));
    await m(() => map.doorWritesIdle());
    await settle(page);
    same((await m(([p]) => map.taskInFile(p, 'drj'), [RA])).status, 'done', 'RA has Dr J Done');
    same(await m(() => map.mapText()), text, 'this map is the same');
    same(await col('done').locator('[data-scard="drj"]').count(), 1, 'the box shows it Done at once');
    ok((await told()).includes('"Dr J" → Done (in RA)'), await told());
    // Ctrl+Z here does not reach into RA: it shows the notice again, and only the next one is this map's own.
    const before = await m(() => map.notices().length);
    await m(() => map.focus());
    await page.keyboard.press('Control+z');
    await settle(page);
    same((await m(([p]) => map.taskInFile(p, 'drj'), [RA])).status, 'done', 'Ctrl+Z leaves RA alone');
    same(await m(() => map.mapText()), text, 'and this map too');
    ok((await m(() => map.notices())).slice(before).some((n) => n.includes('"Dr J" → Done (in RA)')), 'the notice again');
    same(await m(() => map.canUndo()), undoable, 'this map\'s own undo is as it was');
    // Undo on the notice takes it back in RA.
    ok(await m(() => map.noticeButton('Undo')), 'the notice has Undo');
    await m(() => map.doorWritesIdle());
    await settle(page);
    same((await m(([p]) => map.taskInFile(p, 'drj'), [RA])).status, 'wip', 'Undo: Dr J is WIP again in RA');
    same(await col('wip').locator('[data-scard="drj"]').count(), 1, 'and in the box');
    // Its menu acts in RA: Priority 1 there; no Show as lane (the box's lanes are this map's).
    const c = await card('drj').boundingBox();
    const menu = titles(await rightClick(page, m, c.x + 20, c.y + 14));
    ok(menu.some((i) => Array.isArray(i) && i[0] === 'Priority') && menu.includes('Remove from Sprint') && !menu.includes('Show as lane'), JSON.stringify(menu));
    await m(() => map.pick(['Priority', 'Priority 1']));
    await m(() => map.doorWritesIdle());
    same(await m(([p]) => map.markersInFile(p, 'drj'), [RA]), [{ markerId: 'priority-1' }], 'Priority 1 in RA');
    same(await m(() => map.mapText()), text, 'this map is the same');
    // A change in the file behind the door (another tab, another device) shows after the vault says so.
    await m(([p]) => map.editFile(p, 'drj', { title: 'Dr J, PhD' }), [RA]);
    await settle(page); await settle(page); await settle(page);
    same(await card('drj').locator('.fs-title').textContent(), 'Dr J, PhD', 'a change in the file behind the door shows');
    // Add cards lists what is behind the door and pins it there.
    await box().locator('.fsb-add').click();
    await settle(page);
    const side = box().locator('.fsb-side');
    ok((await side.locator('[data-cand] .fs-title').allTextContents()).includes('Dr Y'), 'Add cards lists a Node behind the door');
    await side.getByRole('button', { name: 'Add Dr Y' }).click();
    await m(() => map.doorWritesIdle());
    await settle(page);
    same((await m(([p]) => map.taskInFile(p, 'dry'), [RA])).sprint, (await m(() => map.sprintIds()))[0], 'Dr Y is pinned in RA');
    same(await col('backlog').locator('[data-scard="dry"]').count(), 1, 'and is a card of the box');
    same(await m(() => map.mapText()), text, 'this map is still the same');
    // Resting a card on a card, then letting go: a subtask, written where both live; never from one file into another.
    const restOn = async (from, to) => {
      const a = await middle(from), b = await middle(to);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 });
      await page.mouse.move(b.x, b.y, { steps: 6 });
      await page.waitForTimeout(650);
      await page.mouse.up();
      await m(() => map.doorWritesIdle());
      await settle(page);
    };
    const kidsBefore = await m(([p]) => map.kidsInFile(p, 'drj'), [RA]);
    await restOn(card('a1').locator('.fs-title'), card('drj'));
    same(await m(() => map.mapText()), text, 'A1 (this map) is not put into Dr J (RA)');
    same(await m(([p]) => map.kidsInFile(p, 'drj'), [RA]), kidsBefore, 'nor is RA changed');
    ok((await told()).includes('Move to its own file'), await told());
    await restOn(card('dry').locator('.fs-title'), card('drj'));
    same(await m(([p]) => map.kidsInFile(p, 'drj'), [RA]), ['dry'], 'Dr Y let go on Dr J: its subtask in RA');
    same(await m(() => map.mapText()), text, 'this map is the same');
    // A door whose file cannot be found is said, not silently left out.
    await m(() => map.makeDoor('a2', 'Gone.forma', 'root-Gone.forma'));
    await settle(page); await settle(page);
    same(await box().locator('.fsb-notes').allTextContents(), ['Gone cannot be read: the cards in it are not shown.'], 'a lost file is said');
  });

  // ---- EM7 (docs/design/embedded-markdown.md): the cards that live in an .md which the file behind the door shows
  const PLAN = '## Writing\n- [ ] Papers\n\t- [ ] Outline\n- [ ] Slides\n\n## Lab\n- [ ] Book\n';
  const putPlan = (m) => m(([p, r, text]) => {
    map.putForma(p, [{ id: 'plan', title: 'Plan' }]);
    map.editFile(p, 'plan', { formaKanban: { open: true }, formaDoc: { file: 'Areas/Plan.md', view: 'board' } });
    map.putText('Areas/Plan.md', text);
    map.makeSprint(['A1']); map.makeDoor('b', p, r);
    map.look(-300, -250, 1); map.command('show-sprint'); map.look(-300, -250, 1); map.select([]);
  }, [RA, RA_ROOT, PLAN]);
  const plan = (m) => m(() => map.textOf('Areas/Plan.md'));
  const written = async (page, m) => { await m(() => map.doorWritesIdle()); await settle(page); };
  await scenario('reads and changes the cards of an .md behind a door', async ({ page, m, box, col }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await putPlan(m);
    await settle(page); await settle(page);
    const text = await m(() => map.mapText());
    // Add cards lists them; one goes in: the .md has no word of it.
    await box().locator('.fsb-add').click();
    await settle(page);
    const side = box().locator('.fsb-side');
    const listed = await side.locator('[data-cand] .fs-title').allTextContents();
    ok(['Outline', 'Slides', 'Book'].every((t) => listed.includes(t)), `Add cards lists the cards of the .md (${listed})`);
    await side.getByRole('button', { name: 'Add Slides' }).click();
    await written(page, m);
    same(await plan(m), PLAN, 'pinned: the .md is as it was');
    const card = box().locator('[data-scard]', { hasText: 'Slides' });
    same(await col('backlog').locator('[data-scard]', { hasText: 'Slides' }).count(), 1, 'the card is in Backlog');
    ok((await card.textContent()).includes('RA › Plan › Writing'), `with its path (${await card.textContent()})`);
    // Carried to Done: the box in the .md is ticked; Undo on the notice takes it back, byte for byte.
    await dragTo(page, await middle(card), await middle(col('done')));
    await written(page, m);
    const done = PLAN.replace('- [ ] Slides', '- [x] Slides');
    same([await plan(m), await col('done').locator('[data-scard]', { hasText: 'Slides' }).count()], [done, 1], 'carried to Done: ticked in the .md');
    ok((await m(() => map.notices().join(' | '))).includes('"Slides" → Done (in RA)'), 'the notice says where');
    ok(await m(() => map.noticeButton('Undo')), 'with Undo');
    await written(page, m);
    same([await plan(m), await col('backlog').locator('[data-scard]', { hasText: 'Slides' }).count()], [PLAN, 1], 'Undo: the .md is as it was');
    same(await m(() => map.mapText()), text, 'this map is the same');
    // Reworded and started by another app: the same card, still in the Sprint. Then the file is not there: said.
    await m((t) => map.putText('Areas/Plan.md', t), PLAN.replace('- [ ] Slides', '- [/] Ten slides'));
    await settle(page); await settle(page); await settle(page);
    same(await col('wip').locator('[data-scard] .fs-title').allTextContents(), ['Ten slides'], 'what another app changed in the .md shows, in the same Sprint');
    await m(() => map.putText('Areas/Plan.md', null));
    await settle(page); await settle(page); await settle(page);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-gone.png` });
    same(await box().locator('.fsb-notes').allTextContents(), ['Plan.md cannot be read: the cards in it are not shown.'], 'an .md that is gone is said');
  });

  // ---- LV4d: End Sprint writes the cards behind doors too, and is no undo step then
  await scenario('End Sprint moves a card behind a door in its own file', async ({ page, m, box }) => {
    await page.setViewportSize({ width: 2000, height: 900 });
    await m(([p, r]) => {
      map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]);
      map.makeSprint(['A1']); map.makeNextSprint(); map.makeDoor('b', p, r);
      map.look(-300, -250, 1); map.command('show-sprint'); map.look(-300, -250, 1); map.select([]);
      map.pinInFile(p, 'drj', 'wip');
      map.pinInFile(p, 'dry', 'done');
    }, [RA, RA_ROOT]);
    await settle(page); await settle(page);
    const ids = await m(() => map.sprintIds());
    await box().first().locator('.fs-end').click();
    const dialog = page.locator('.forma-endsprint');
    same(await dialog.locator('.fe-row').evaluateAll((es) => es.map((e) => e.dataset.card).sort()), ['a1', 'drj'], 'the window asks about the cards behind the door too');
    await page.locator('.fe-end').click();
    await m(() => map.doorWritesIdle());
    await settle(page);
    same((await m(([p]) => map.taskInFile(p, 'drj'), [RA])).sprint, ids[1], 'Dr J is in the next Sprint, in RA');
    same((await m(([p]) => map.taskInFile(p, 'dry'), [RA])).sprint, ids[0], 'Dr Y, done, stays in the ended Sprint');
    same(await m(() => map.canUndo()), false, 'this map has no undo step for it');
    ok((await m(() => map.notices().join(' | '))).includes('Ctrl+Z cannot take this back'), 'the notice says so');
    same((await m(() => map.sprints()))[0].done, ['Dr Y'], 'the record has the done card behind the door');
  });

  // ---- LV4d: a file behind a door of the master map offers Add to Sprint (the master map's Sprints), the pin goes in its own file
  await scenario('a file behind a door offers Add to Sprint', async ({ page, m, at }) => {
    await m(([p, r]) => {
      map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]);
      map.makeSprint(['A1']); map.makeDoor('b', p, r);
      map.select(['B']);
    }, [RA, RA_ROOT]);
    await settle(page); await settle(page);
    const ids = await m(() => map.sprintIds());
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowDown'); await settle(page); await settle(page);
    same(await m(() => map.currentPath()), RA, 'RA is open in the tab');
    const dr = await at('Dr J');
    const menu = titles(await rightClick(page, m, dr.x, dr.y));
    ok(menu.includes('Add to Sprint'), 'the Node menu offers Add to Sprint: ' + JSON.stringify(menu));
    await m(() => map.pick(['Add to Sprint']));
    await settle(page);
    same((await m(([p]) => map.taskInFile(p, 'drj'), [RA])).sprint, ids[0], 'the pin is on Dr J in RA, with the master map\'s Sprint');
    await settle(page);
    const menu2 = titles(await rightClick(page, m, dr.x, dr.y));
    ok(menu2.includes('Remove from Sprint'), 'and the menu now offers Remove from Sprint');
  });

  await part('phone sprint box ticks a card behind a door', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2800);
    await page.context().newCDPSession(page); // real Chromium touch (a tap on WebKit gives no click here): WebKit skips this part
    const box = () => page.locator('.fsb');
    try {
      await m(() => map.setMaster(true));
      await m(([p, r]) => {
        map.putForma(p, [{ id: 'drj', title: 'Dr J' }]);
        map.makeSprint(['A1']); map.makeDoor('b', p, r);
        map.select([]); map.command('show-sprint'); map.pinInFile(p, 'drj', 'wip');
      }, [RA, RA_ROOT]);
      await settle(page); await settle(page);
      same(await box().locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard).sort()), ['a1', 'drj'], 'the list has the card behind the door');
      const text = await m(() => map.mapText());
      await page.touchscreen.tap(...(await (async () => { const b = await box().locator('[data-scard="drj"] .fsp-tick').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; })()));
      await m(() => map.doorWritesIdle());
      await settle(page);
      same((await m(([p]) => map.taskInFile(p, 'drj'), [RA])).status, 'done', 'a tick on it: Done in RA');
      same(await m(() => map.mapText()), text, 'this map is the same');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  await part('phone sprint box ticks a card of an .md behind a door', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2800);
    await page.context().newCDPSession(page); // real Chromium touch: WebKit skips this part
    try {
      await m(() => map.setMaster(true));
      await putPlan(m);
      await settle(page); await settle(page);
      // Its own tab pins it (a phone's box adds no cards).
      await m(async ([p]) => { await map.pinTitleInFile(p, 'Slides'); map.command('show-sprint'); }, [RA]);
      await settle(page); await settle(page); await settle(page);
      const card = page.locator('.fsb [data-scard]', { hasText: 'Slides' });
      same(await card.count(), 1, 'the list has the card of the .md');
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-phone.png` });
      const text = await m(() => map.mapText());
      const b = await card.locator('.fsp-tick').first().boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await written(page, m);
      same(await plan(m), PLAN.replace('- [ ] Slides', '- [x] Slides'), 'a tick on it: ticked in the .md');
      same(await m(() => map.mapText()), text, 'this map is the same');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  // ---- M5: on a phone the box is one list: the cards by status, a tick on each, no planning (real touch, 411 x 917)
  await part('phone sprint box', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2800);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const centre = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const swipe = async (a, b, n = 8) => {
      await touch('touchStart', a);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd');
      await settle(page);
    };
    const box = () => page.locator('.fsb');
    const status = async (id) => (await m(async () => JSON.parse(await map.saved())[0].rootTopic))
      .children.attached.flatMap((t) => [t, ...(t.children?.attached ?? [])]).find((t) => t.id === id)?.formaTask?.status ?? 'backlog';
    try {
      await m(() => map.setMaster(true));
      await m(() => { map.setStatus(['A2'], 'wip'); map.setStatus(['A1'], 'done'); map.makeSprint(['A1', 'A2', 'B', 'note:Shopping']); map.select([]); map.look(-300, -200, 1); });
      await settle(page);
      // Four Nodes were selected to pin: the multi-select bar is open until Done.
      await tap(await centre(page.locator('button', { hasText: /^Done$/ })));
      same(await box().count(), 0, 'a Sprint with no box draws nothing on a phone, as on a desktop');

      // ---- the empty-space menu offers Sprint; it takes the view to the box, as wide as the screen
      await tap({ x: 380, y: 800 });
      same((await m(() => map.pills())).blank, ['New note', 'New Node', 'New flowchart', 'Paste', 'Add Markdown file…', 'Add files…', 'Boundary here', 'Sprint', 'Share…', 'Pitch'], 'a tap on empty space: Paste, Add Markdown file… and Sprint');
      await tap(await centre(page.locator('button', { hasText: /^Sprint$/ })));
      same(await box().count(), 1, 'Sprint puts the box of the Sprint that runs on the map');
      ok(await box().evaluate((e) => e.classList.contains('fsb-phone')), 'drawn as the phone\'s list');
      const b0 = await box().boundingBox();
      ok(near(b0.width, 395) && near(b0.x, 8), `its width fills the screen (x ${b0.x}, width ${b0.width})`);
      same(await m(() => map.selected()), [], 'nothing is selected');
      same((await m(() => map.sprints())).length, 1, 'it made no other Sprint');
      same((await m(() => map.pills())).blank, null, 'the empty-space menu is gone');

      // ---- the list: WIP, Backlog, Done folded; no planning controls
      same(await box().locator('.fsp-group').allTextContents(), ['WIP · 1', 'Backlog · 2', 'Done · 1 ▸'], 'groups by status, WIP first, Done folded');
      same(await box().locator('.fs-tally').textContent(), '1 of 4 done', 'the tally');
      same(await box().locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard)), ['a2', 'b', 'note'], 'the cards of WIP and Backlog');
      same([await box().locator('.fs-end, .fsb-add, .fsb-display, .fsb-more, .fsb-resize, .fs-plus').count(), await box().locator('.fs-col').count()], [0, 0], 'no End Sprint, Add cards, rows, corner or columns');
      const rows = await box().locator('.fsp-card').evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height));
      ok(rows.every((h) => h >= 44), 'every card is at least 44 px high');
      const ticks = await box().locator('.fsp-tick').evaluateAll((es) => es.map((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]));
      ok(ticks.length === 2 && ticks.every(([w, h]) => w >= 44 && h >= 44), 'a tick is a 44 px touch area, on the Nodes that take a status');
      same(await box().locator('[data-scard="note"] .fsp-tick').count(), 0, 'a note box has no tick: it has no status');
      same(await box().locator('.fsp-tag').allTextContents(), ['A'], 'one tag: the branch a card lives in (B is a branch itself)');

      if (process.env.SMOKE_SPRINT_SHOT) await page.screenshot({ path: process.env.SMOKE_SPRINT_SHOT });
      // ---- a tick: one undo step, the card moves to the group of its status
      const view0 = await m(() => map.viewport());
      await tap(await centre(box().locator('.fsp-tick[data-tick="b"]')));
      same(await status('b'), 'done', 'a tick on a card sets Done');
      same(await box().locator('.fsp-group').allTextContents(), ['WIP · 1', 'Backlog · 1', 'Done · 2 ▸'], 'and it joins Done');
      same(await box().locator('.fs-tally').textContent(), '2 of 4 done', 'the tally follows');
      same(await m(() => map.viewport()), view0, 'the view does not move');
      await m(() => map.undo());
      await settle(page);
      same([await status('b'), await box().locator('.fsp-group').allTextContents()], ['backlog', ['WIP · 1', 'Backlog · 2', 'Done · 1 ▸']], 'one undo takes it back');

      // ---- Done opens with a tap; a tick on a done card goes back to Backlog
      await tap(await centre(box().locator('.fsp-done')));
      same(await box().locator('.fsp-group').last().textContent(), 'Done · 1 ▾', 'Done opens');
      same(await box().locator('[data-scard="a1"]').count(), 1, 'with its card');
      await tap(await centre(box().locator('.fsp-tick[data-tick="a1"]')));
      same(await status('a1'), 'backlog', 'a tick on a done card is Backlog again');
      await m(() => map.undo());
      await settle(page);
      same(await status('a1'), 'done', 'one undo');
      await tap(await centre(box().locator('.fsp-done')));
      same(await box().locator('[data-scard="a1"]').count(), 0, 'Done folds again');

      // ---- the text of a card: a Node is selected, a note opens as a page
      await tap(await centre(box().locator('[data-scard="a2"] .fsp-title')));
      same([await m(() => map.selected()), await status('a2')], [['A2'], 'wip'], 'a tap on a card selects its Node and changes nothing');
      same(await m(() => map.notePage()), null, 'no page for a Node with no note');
      same((await m(() => map.pills())).topic, null, 'the menu of a Node is not shown while its Node is off the screen');
      await tap(await centre(box().locator('[data-scard="note"] .fsp-title')));
      same((await m(() => map.notePage()))?.id, 'note', 'a tap on a note card opens its page');
      await m(() => map.clickButton('Close'));
      await settle(page);
      same(await m(() => map.viewport()), view0, 'closing the page brings the view back to the list');

      // ---- in the multi-select mode a tap on a card picks it, as on a Node
      await m(() => map.select(['B', 'A1']));
      await settle(page);
      ok(await m(() => map.multiMode()), 'two Nodes selected: the mode is on');
      await tap(await centre(box().locator('[data-scard="a2"] .fsp-title')));
      same((await m(() => map.selected())).sort(), ['A1', 'A2', 'B'], 'multi-select: a tap on a card adds its Node');
      await tap(await centre(box().locator('[data-scard="a2"] .fsp-title')));
      same((await m(() => map.selected())).sort(), ['A1', 'B'], 'a second tap on it takes it off again');
      ok(await m(() => map.multiMode()) && await m(() => map.notePage()) === null, 'and no page opened');
      await tap(await centre(page.locator('button', { hasText: /^Done$/ })));
      same(await m(() => map.multiMode()), false, 'Done leaves the mode');

      // ---- a finger that moves pans the map, from a card as anywhere; the box is no topic to add to
      await m(() => map.select([]));
      await tap({ x: 300, y: 800 });
      const before = await m(() => map.viewport());
      await swipe(await centre(box().locator('[data-scard="b"]')), { x: 200, y: 400 });
      const after = await m(() => map.viewport());
      ok(Math.hypot(after.tx - before.tx, after.ty - before.ty) > 50, `a swipe from a card pans the map (${before.tx},${before.ty} to ${after.tx},${after.ty})`);
      same(await status('b'), 'backlog', 'and ticks nothing');
      const head = await box().locator('.fs-name').boundingBox();
      await tap({ x: head.x + head.width + 4, y: head.y + head.height / 2 });
      same(await m(() => map.selected()), ['Sprint 1'], 'a tap on the title selects the box');
      same((await m(() => map.pills())).topic, null, 'the topic menu does not open on a box');
      ok(await m(() => { const shown = [...document.querySelectorAll('button[aria-label^="Add "]')].filter((b) => b.offsetParent !== null); return shown.length > 0 && shown.every((b) => b.disabled); }), 'and nothing is added to it (the add buttons are off)');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  // ---- the tasks of a card on a phone: rows under it with their own tick; a tap on one never opens the card
  await part('phone sprint box line of P1 not in it', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2800);
    const tap = async (loc) => { const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await settle(page); };
    const box = () => page.locator('.fsb');
    try {
      await m(() => map.setMaster(true));
      await m(() => { map.makeSprint(['B']); map.setPriority(['A1'], 1); map.select([]); map.command('show-sprint'); });
      await settle(page);
      const head = box().locator('.fsp-waithead');
      same(await head.locator('.fsp-waittext').textContent(), '1 P1 not in this Sprint', 'the line');
      ok((await head.boundingBox()).height >= 44, 'a 44 px touch area');
      same(await box().locator('.fsb-waitadd').count(), 0, 'no Add on a phone');
      // A row is hit where it is drawn (WebKit too: an iPhone).
      ok(await box().locator('.fsp-title').first().evaluate((el) => { const r = el.getBoundingClientRect(); return el.closest('.fsp-card').contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), 'a row is hit where it is drawn');
      await tap(head);
      const name = box().locator('.fsp-waitname');
      same(await name.locator('.fsp-waittitle').allTextContents(), ['A1'], 'a tap opens the names');
      ok((await name.boundingBox()).height >= 44, 'a name is a 44 px touch area');
      await tap(name);
      same(await m(() => map.selected()), ['A1'], 'a tap on a name goes to its Node');
      same((await m(() => map.sprints())).length, 1, 'and nothing else changed');
      same(await m(async () => JSON.parse(await map.saved())[0].rootTopic.children.attached[0].children.attached[0].formaTask?.sprint ?? null), null, 'it is not pinned');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  await part('phone sprint box find a card', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2800);
    await page.context().newCDPSession(page); // real Chromium touch, like the phone part above: WebKit skips this part
    const tap = async (loc) => { const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await settle(page); };
    const box = () => page.locator('.fsb');
    const ids = () => box().locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard));
    const input = page.locator('.fsb-findinput input');
    try {
      await m(() => map.setMaster(true));
      await m(() => { map.setStatus(['B'], 'done'); map.makeSprint(['A1', 'B']); map.select([]); map.command('show-sprint'); });
      await settle(page);
      // Pinning two Nodes left the multi-select bar open until Done.
      const done = page.locator('button', { hasText: /^Done$/ });
      if (await done.count()) await tap(done);
      same(await ids(), ['a1'], 'B is in the folded Done group');
      const find = box().locator('.fsb-find');
      const size = await find.boundingBox();
      ok(size.width >= 44 && size.height >= 44, `the magnifier is a 44 px touch area (${size.width} x ${size.height})`);
      await tap(find);
      same(await input.evaluate((e) => [e === document.activeElement, getComputedStyle(e).fontSize]), [true, '16px'], 'a tap gives the text box the keys, in letters a phone does not zoom to');
      await page.keyboard.type('b');
      await settle(page);
      same([await ids(), await box().locator('.fsp-group').allTextContents()], [['b'], ['Done · 1 ▾']], 'only what matches, in Done too');
      ok((await input.boundingBox()).width > 150, 'the text box is wide enough to read');
      const x = box().locator('.fsb-findx');
      const b = await x.boundingBox();
      ok(b.width >= 44 && b.height >= 44, 'its ✕ is a 44 px touch area');
      await tap(x);
      same([await ids(), await input.count()], [['a1'], 0], '✕ brings the list back');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  await part('phone sprint box subtasks', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2800);
    await page.context().newCDPSession(page); // real Chromium touch, like the phone part above: WebKit skips this part
    const tap = async (loc) => { const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await settle(page); };
    const box = () => page.locator('.fsb');
    const status = async (id) => (await m(async () => JSON.parse(await map.saved())[0].rootTopic))
      .children.attached.flatMap((t) => [t, ...(t.children?.attached ?? [])]).find((t) => t.id === id)?.formaTask?.status ?? 'backlog';
    try {
      await m(() => map.setMaster(true));
      await m(() => { map.setStatus(['A2'], 'done'); map.makeSprint(['A']); map.select([]); map.command('show-sprint'); });
      await settle(page);
      same(await box().locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard)), ['a'], 'one card: A, with its tasks under it');
      same(await box().locator('[data-sub]').evaluateAll((es) => es.map((e) => e.dataset.sub)), ['a1'], 'its open task is a row (A2 is done: folded)');
      const row = await box().locator('[data-sub="a1"]').boundingBox();
      ok(row.height >= 36, `a task row is tall enough to touch (${row.height})`);
      const tick = await box().locator('[data-sub="a1"] .fsp-tick').boundingBox();
      ok(tick.width >= 44 && tick.height >= 44, 'its tick is a 44 px touch area');
      // Tags on a task (tags T2 follow-up): a line of chips under the title, two at most then +N; the row stays a touch row.
      const view = await m(() => map.viewport());
      await m(() => { for (const n of ['Waiting', 'urgent', 'later']) map.tagNodes(['A1'], n); });
      await settle(page);
      same(await box().locator('[data-sub="a1"] .fm-tag').allTextContents(), ['Waiting', 'urgent', '+1'], 'phone: a task shows two tags, then +1');
      const taggedRow = await box().locator('[data-sub="a1"]').boundingBox();
      const lefts = await box().locator('[data-sub="a1"]').evaluate((r) => [r.querySelector('.fsp-title').getBoundingClientRect().left, r.querySelector('.fm-tag').getBoundingClientRect().left]);
      ok(Math.abs(lefts[0] - lefts[1]) <= 3, `phone: the chips start level with the title (${lefts})`);
      ok(taggedRow.height >= 36, `phone: the tagged task row is still touchable (${taggedRow.height})`);
      same(await m(() => map.viewport()), view, 'phone: the view does not move when a task gets tags');
      await tap(box().locator('[data-sub="a1"] .fsp-tick'));
      same(await status('a1'), 'done', 'phone: the tick still works on a tagged row');
      await m(() => map.undo());
      await settle(page);
      same(await box().locator('.fsp-subdone').textContent(), '▸ 1 done', 'one line for the done ones');
      await tap(box().locator('[data-sub="a1"] .fsp-tick'));
      same(await status('a1'), 'done', 'a tap on the tick sets Done');
      same(await m(() => map.notePage()), null, 'and opens nothing');
      await m(() => map.undo());
      await settle(page);
      same(await status('a1'), 'backlog', 'one undo');
      await tap(box().locator('.fsp-subdone'));
      same(await box().locator('[data-sub]').evaluateAll((es) => es.map((e) => e.dataset.sub)), ['a1', 'a2'], 'the done line opens');
      // The fold at the row's right end: a 44 px touch area that folds the card's tasks into one line, and opens them again.
      const fold = box().locator('[data-scard="a"] .fsp-fold');
      const fb = await fold.boundingBox();
      ok(fb.width >= 44 && fb.height >= 44, `the fold is a 44 px touch area (${fb.width} x ${fb.height})`);
      await tap(fold);
      same(await box().locator('[data-sub]').count(), 0, 'folded: no task rows');
      same(await box().locator('.fsp-subfolded').textContent(), '▸ 2 subtasks', 'one line says how many');
      same(await m(() => map.notePage()), null, 'and opens nothing');
      await tap(box().locator('.fsp-subfolded'));
      same(await box().locator('[data-sub]').count(), 2, 'the line opens them again');
      // "Collapse all" at the top right of the list: a 44 px button that folds every card, and opens them all again.
      const all = box().locator('.fsb-foldall');
      ok((await all.boundingBox()).height >= 44, 'Collapse all is a 44 px touch area');
      await tap(all);
      same([await box().locator('[data-sub]').count(), await all.textContent()], [0, 'Expand all'], 'every card folds');
      await tap(all);
      same(await box().locator('[data-sub]').count(), 2, 'Expand all opens them');
      // SL1: a card shown as a lane (set on a desktop): the phone has no row for it; its tasks are cards by status, each with the lane's name under it.
      await m(() => map.sprintLanes(['A']));
      await settle(page);
      same(await box().locator('[data-scard]').evaluateAll((es) => es.map((e) => e.dataset.scard).sort()), ['a1'], 'the lane is no card: its tasks are (A2 is Done: folded)');
      same(await box().locator('.fsp-lane').allTextContents(), ['A'], 'each says which lane it is in');
      same(await box().locator('.fs-tally').textContent(), '1 of 2 done', 'the box counts the tasks');
      if (process.env.SMOKE_SUBS_PHONE_SHOT) await page.screenshot({ path: process.env.SMOKE_SUBS_PHONE_SHOT });
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  // A card in the folded Done group is not drawn: opening another card must not forget that it is folded.
  await part('phone sprint box Collapse all keeps the hidden cards folded', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2800);
    await page.context().newCDPSession(page);
    const box = () => page.locator('.fsb');
    const tap = async (loc) => { const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await settle(page); };
    try {
      await m(() => map.setMaster(true));
      await m(() => {
        map.addFloating([{ id: 'old', title: 'Old', position: { x: 600, y: 300 }, children: { attached: [{ id: 'old1', title: 'Old1', formaTask: { status: 'done' } }] } }]);
        map.makeSprint(['A', 'Old']); map.select([]); map.command('show-sprint');
      });
      await settle(page);
      await tap(box().locator('.fsb-foldall'));
      await tap(box().locator('.fsp-subfolded'));
      const field = (await m(async () => JSON.parse(await map.saved())[0].rootTopic)).children.detached.find((t) => t.formaSprintBox).formaSprintBox.foldedCards;
      same(field, ['old'], 'the card in the folded Done group stays folded');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });
}
