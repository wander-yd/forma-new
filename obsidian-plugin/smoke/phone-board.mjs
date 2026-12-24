// An in-place Kanban board on a phone is one list (Kanban on a phone, P6, docs/design/phone-notes.md section 7): the cards by
// status, WIP first, Done folded, a 44 px tick on each, lanes that fold; a tap on a card's text opens its menu; the ⋮ menu of a
// note box turns it into a board and back. Real touch input (CDP), 411 x 917.
export async function phoneBoardChecks({ part, open, same, ok, makePng }) {
  const settle = (page) => page.waitForTimeout(450);
  const near = (a, b) => Math.abs(a - b) < 1;
  const titles = (menu) => (menu ?? []).filter((i) => i !== '---').map((i) => (i.sub ? [i.title, titles(i.sub)] : i.title));
  const session = async () => {
    const { page, m, at } = await open(true);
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
    // Pans the view so the element's top-left corner is at [to] on the page.
    const bring = async (el, to = { x: 8, y: 60 }) => {
      const b = await el.boundingBox();
      const v = await m(() => map.viewport());
      await m(([tx, ty, s]) => map.look(-tx / s, -ty / s, s), [v.tx + to.x - b.x, v.ty + to.y - b.y, v.scale]);
      await settle(page);
    };
    const saved = async () => JSON.parse(await m(() => map.saved()))[0].rootTopic;
    const find = (t, id) => (t.id === id ? t : [...(t.children?.attached ?? []), ...(t.children?.detached ?? [])].map((c) => find(c, id)).find(Boolean));
    const status = async (id) => find(await saved(), id)?.formaTask?.status ?? 'backlog';
    return { page, m, at, tap, centre, swipe, bring, status, saved, find };
  };
  const plan = {
    id: 'plan', title: 'Forma board', position: { x: 1500, y: 900 }, formaKanban: { open: true },
    children: { attached: [
      { id: 'notes', title: 'Notes', children: { attached: [
        { id: 'n1', title: 'Paste HTML' },
        { id: 'n2', title: 'Cell colour', formaTask: { status: 'done' } },
        { id: 'n3', title: 'Links', formaTask: { status: 'wip' }, markers: [{ markerId: 'priority-1' }] },
        { id: 'n4', title: 'Pictures that are resized and moved around inside a note with a very long name', children: { attached: [
          { id: 'n4a', title: 'resize', formaTask: { status: 'done' } }, { id: 'n4b', title: 'move' },
        ] } },
      ] } },
      { id: 'kanban', title: 'Kanban', children: { attached: [{ id: 'k1', title: 'Card UI' }] } },
      { id: 'loose', title: 'Loose card' },
    ] },
  };

  await part('phone board list', async () => {
    const { page, m, tap, centre, swipe, bring, status } = await session();
    try {
      await m((p) => { map.addFloating([p]); map.select([]); map.look(1500, 900, 1); }, plan);
      await settle(page);
      const board = page.locator('[data-local-board="plan"]');
      same([await board.count(), await page.locator('.fk-board').count()], [1, 0], 'a board on a phone is drawn, as a list, not as columns');
      await bring(board);
      const b0 = await board.boundingBox();
      ok(near(b0.width, 360) && near(b0.x, 8), `one phone wide (x ${b0.x}, width ${b0.width})`);

      // ---- the list: lanes as sections, WIP / Backlog / Done folded in each; no board controls
      same(await board.locator('.fk-name').textContent(), 'Forma board', 'the board\'s name');
      same(await board.locator('.fk-ptally').textContent(), '1 of 6 done', 'how many cards are done (a card with tasks counts once)');
      same(await board.locator('.fkp-lane').allTextContents(), ['▾Notes1 / 4', '▾Kanban0 / 1', '▾Direct tasks0 / 1'], 'a section per lane, then Direct tasks, each with its count');
      same(await board.locator('.fk-pgroup').allTextContents(), ['WIP · 2', 'Backlog · 1', 'Done · 1 ▸', 'Backlog · 1', 'Backlog · 1'], 'groups by status, WIP first, Done folded');
      same(await board.locator('[data-task]').evaluateAll((es) => es.map((e) => e.dataset.task)), ['n3', 'n4', 'n1', 'k1', 'loose'], 'the cards of WIP and Backlog, lane by lane');
      same(await board.locator('.fk-resize, .fk-add, .fk-modes, .fk-displaybutton, .fk-morebutton').count(), 0, 'no corner, +, swimlane or display buttons: a phone views and ticks');
      const rows = await board.locator('.fsp-card').evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height));
      ok(rows.length === 5 && rows.every((h) => h >= 44), 'every card is at least 44 px high');
      const ticks = await board.locator('.fsp-tick').evaluateAll((es) => es.map((e) => [e.dataset.tick, e.getBoundingClientRect().width, e.getBoundingClientRect().height]));
      same(ticks.map((t) => t[0]), ['n3', 'n1', 'k1', 'loose'], 'a tick on every card that takes a status itself (not on a card that has tasks of its own)');
      ok(ticks.every(([, w, h]) => w >= 44 && h >= 44), 'a tick is a 44 px touch area');
      same(await board.locator('.fsp-tag').allTextContents(), ['P1', '1/2'], 'one tag: priority, else how many of its tasks are done');
      ok((await board.locator('[data-task="n4"] .fsp-title').evaluate((e) => e.getBoundingClientRect().height)) < 60, 'a long title is two lines at most');
      if (process.env.SMOKE_PHONE_BOARD_SHOT) await page.screenshot({ path: process.env.SMOKE_PHONE_BOARD_SHOT });

      // ---- a tick: Done, one undo step; the card moves to its group; the view stays
      const view0 = await m(() => map.viewport());
      await tap(await centre(board.locator('.fsp-tick[data-tick="n1"]')));
      same(await status('n1'), 'done', 'a tick sets Done');
      same(await board.locator('.fk-pgroup').allTextContents(), ['WIP · 2', 'Done · 2 ▸', 'Backlog · 1', 'Backlog · 1'], 'and the card joins Done');
      same(await board.locator('.fk-ptally').textContent(), '2 of 6 done', 'the tally follows');
      same(await m(() => map.viewport()), view0, 'the view does not move');
      same(await m(() => map.selected()), [], 'a tick selects nothing');
      await m(() => map.undo());
      await settle(page);
      same([await status('n1'), await board.locator('.fk-ptally').textContent()], ['backlog', '1 of 6 done'], 'one undo takes it back');

      // ---- Done opens with a tap, in its lane only; a tick on a done card goes back to Backlog
      await tap(await centre(board.locator('.fkp-done[data-section="notes"]')));
      same(await board.locator('.fk-pgroup').nth(2).textContent(), 'Done · 1 ▾', 'Done opens');
      same(await board.locator('[data-task="n2"]').count(), 1, 'with its card');
      await tap(await centre(board.locator('.fsp-tick[data-tick="n2"]')));
      same(await status('n2'), 'backlog', 'a tick on a done card is Backlog again');
      await m(() => map.undo());
      await settle(page);
      same(await status('n2'), 'done', 'one undo');
      await tap(await centre(board.locator('.fkp-done[data-section="notes"]')));
      same(await board.locator('[data-task="n2"]').count(), 0, 'Done folds again');

      // ---- a lane folds: its cards are gone, its count stays
      await tap(await centre(board.locator('.fkp-lane[data-section="notes"]')));
      same([await board.locator('[data-task]').evaluateAll((es) => es.map((e) => e.dataset.task)), await board.locator('.fkp-lane').first().textContent()], [['k1', 'loose'], '▸Notes1 / 4'], 'a folded lane draws no card and keeps its count');
      await tap(await centre(board.locator('.fkp-lane[data-section="notes"]')));
      same(await board.locator('[data-task]').count(), 5, 'it opens again');

      // ---- the text of a card: it is selected and its menu opens; nothing is edited or planned
      await tap(await centre(board.locator('[data-task="n1"] .fsp-title')));
      same(await m(() => map.selected()), ['Paste HTML'], 'a tap on a card selects it');
      same(await status('n1'), 'backlog', 'and changes nothing');
      const menu = titles(await m(() => map.menu()));
      ok(menu.length > 0 && !menu.includes('Edit') && menu.some((t) => Array.isArray(t) && t[0] === 'Status') && menu.includes('Move to…'), `its menu: Status, Move to…, no Edit (${JSON.stringify(menu)})`);
      ok(!menu.some((t) => String(t).includes('Sprint')), 'and no Sprint planning');
      ok((await board.locator('[data-task="n1"]').getAttribute('data-selected')) === 'true', 'the card shows it is selected');
      await m(() => map.pick(['Status', 'WIP']));
      await settle(page);
      same(await status('n1'), 'wip', 'Status in the menu sets it');
      await m(() => map.undo());
      await settle(page);

      // ---- in the multi-select mode a tap picks the card, as on a Node, and no menu opens
      await m(() => { map.select([]); map.setMulti(true); });
      await tap(await centre(board.locator('[data-task="k1"] .fsp-title')));
      await tap(await centre(board.locator('[data-task="loose"] .fsp-title')));
      same([await m(() => map.selected()), await m(() => map.menu())], [['Card UI', 'Loose card'], null], 'multi-select: a tap on a card adds it, and opens no menu');
      await m(() => { map.setMulti(false); map.select([]); });
      await settle(page);

      // ---- a finger that moves pans the map, from a card as anywhere, and ticks nothing
      await m(() => map.select([]));
      await tap({ x: 395, y: 880 });
      const before = await m(() => map.viewport());
      await swipe(await centre(board.locator('[data-task="k1"]')), { x: 200, y: 300 });
      const after = await m(() => map.viewport());
      ok(Math.hypot(after.tx - before.tx, after.ty - before.ty) > 50, `a swipe from a card pans the map (${before.tx},${before.ty} to ${after.tx},${after.ty})`);
      same([await status('k1'), await m(() => map.selected())], ['backlog', []], 'and ticks and selects nothing');
    } finally {
      await page.close();
    }
  });

  await part('phone board from a note box', async () => {
    const { page, m, tap, centre, bring } = await session();
    try {
      await m(() => map.select([]));
      const tapPill = async (label) => { await m((l) => map.clickButton(l), label); await page.waitForTimeout(50); await settle(page); };
      const pick = async (...path) => { await m((p) => map.pick(p), path); await settle(page); };
      await tap(await m(() => map.point('note:Shopping')));
      same(await m(() => map.selected()), ['note:Shopping'], 'a tap selects the note box');
      await tapPill('⋮');
      same(titles(await m(() => map.menu())).slice(0, 7), ['Duplicate', 'Move to…', 'Boundary', 'Tags…', 'Show this only', 'Multi-select', 'Turn into Kanban'], '⋮ on a note box offers Turn into Kanban');
      await pick('Turn into Kanban');
      const board = page.locator('[data-local-board]');
      same(await board.count(), 1, 'the note is a board now');
      ok(await board.evaluate((e) => e.classList.contains('fkp-board')), 'drawn as the phone\'s list');
      same(await board.locator('.fsp-card .fsp-title').allTextContents(), ['eggs', 'milk'], 'its lines are the cards');
      same(await board.locator('.fk-name').textContent(), 'Shopping', 'named after the note');
      await bring(board);
      await tap(await centre(board.locator('.fsp-tick').first()));
      same(await board.locator('.fk-ptally').textContent(), '1 of 2 done', 'a tick works on it');
      // ⋮ on the board: back to branches
      await tap(await centre(board.locator('.fk-name')));
      await tapPill('⋮');
      const entries = titles(await m(() => map.menu()));
      ok(entries.includes('Turn into Mind Map') && entries.includes('Back to note') && !entries.includes('Fold'), `⋮ on a board offers Turn into Mind Map and Back to note (${JSON.stringify(entries)})`);
      await pick('Back to note');
      same(await page.locator('[data-local-board]').count(), 0, 'Back to note folds the board into the note again');
      ok((await m(() => map.tree())).includes('[note:Shopping'), 'the note is back');
    } finally {
      await page.close();
    }
  });

  // F3b: a Node that is only a picture is a row with a small picture and the file's name, no tick; a tap on the small picture
  // opens it full screen, a tap on the rest of the row is the card's menu.
  await part('phone board picture cards', async () => {
    const { page, m, tap, centre, bring } = await session();
    try {
      await m((png) => map.vaultPut('Attachments/shot.png', png), [...makePng(120, 60, [70, 120, 200])]);
      await m((p) => { map.addFloating([p]); map.select([]); map.look(1500, 900, 1); }, {
        id: 'plan', title: 'Shots', position: { x: 1500, y: 900 }, formaKanban: { open: true, grouping: 'none' },
        children: { attached: [{ id: 'c1', title: 'Take photos' }, { id: 'pc', title: '![[shot.png|120x60]]', formaFile: {} }] },
      });
      await settle(page);
      const board = page.locator('[data-local-board="plan"]');
      await bring(board);
      same(await board.locator('[data-task]').evaluateAll((es) => es.map((e) => e.dataset.task)), ['c1', 'pc'], 'the picture Node is a card of the list');
      const row = board.locator('[data-task="pc"]');
      same(await row.locator('.fsp-title').textContent(), 'shot.png', 'it is named after its file');
      same(await row.locator('.fsp-tick').count(), 0, 'a picture has no tick');
      const thumb = row.locator('img.fsp-thumb');
      ok(await thumb.evaluate((e) => e.complete && e.naturalWidth > 0), 'its small picture is loaded');
      ok((await row.boundingBox()).height >= 44, 'the row is at least 44 px high');
      same(await board.locator('.fk-ptally').textContent(), '0 of 2 done', 'it is counted as a card of the board');
      await tap(await centre(thumb));
      same(await m(() => map.pictureView()), 'shot.png', 'a tap on the small picture opens it full screen');
    } finally {
      await page.close();
    }
  });
}
