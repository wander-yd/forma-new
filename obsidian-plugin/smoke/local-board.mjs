// The board's Lanes, Lane style and Reference switches are in its Display panel: open it first (it stays as it is).
const disp = async (b) => { const d = b.getByRole('button', { name: 'Display', exact: true }); if ((await d.getAttribute('aria-expanded')) !== 'true') await d.click(); };

// Desktop map, true pointer events, with the same menu stand-in as the main map smoke.
export async function localBoardChecks({ part, open, same, ok }) {
  const scenario = (label, run) => part('desktop in-place Kanban ' + label, async () => {
    const ctx = await open(false);
    const { page, m, at } = ctx;
    page.setDefaultTimeout(2500);
    const board = id => page.locator('[data-local-board="' + id + '"]');
    const convert = async (title, command = 'Turn into Kanban') => {
      // Cards have their own menu: a board's menu opens from any other point of it.
      const p = await page.evaluate(title => {
        const board = [...document.querySelectorAll('[data-local-board]')]
          .find(el => el.querySelector('.fk-name').textContent === title);
        if (!board) return null;
        const r = board.getBoundingClientRect();
        for (let y = Math.max(r.top, 0) + 6; y < Math.min(r.bottom, innerHeight); y += 12) {
          for (let x = Math.max(r.left, 0) + 6; x < Math.min(r.right, innerWidth); x += 12) {
            const hit = document.elementFromPoint(x, y);
            if (hit && board.contains(hit) && !hit.closest('[data-task],button')) return { x, y };
          }
        }
        return null;
      }, title) ?? await at(title);
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await m(c => map.pick(['Turn into', c]), command);
    };
    try { await run({ ...ctx, board, convert }); } catch (error) {
      throw new Error(error.message.split('\n').slice(0, 10).join(' '));
    } finally { await page.close(); }
  });
  const project = {
    id: 'project', title: 'Research Project', position: { x: 1800, y: 1000 },
    children: { attached: [
      { id: 'review', title: 'Literature Review', branch: 'folded', children: { attached: [
        { id: 'search', title: 'Search papers', children: { attached: [
          { id: 'scopus', title: 'Scopus', formaTask: { status: 'done' } },
          { id: 'psyc', title: 'PsycINFO', children: { attached: [
            { id: 'filter', title: 'Apply filters', children: { attached: [{ id: 'year', title: 'Publication year' }] } },
          ] } },
        ] } },
        { id: 'read', title: 'Read papers' },
        { id: 'criteria', title: 'Define criteria', formaTask: { status: 'done' } },
      ] } },
      { id: 'contact', title: 'Contact Dr J' },
    ] },
  };
  await scenario('mixed and flat boards stay independent', async ({ m, page, convert, board }) => {
    await m(p => {
      map.addFloating([p, { id: 'plan', title: 'Fieldwork', position: {x: 2570, y: 1000}, children: { attached: [
        { id: 'consent', title: 'Prepare consent forms' }, { id: 'recruit', title: 'Recruit participants', formaTask: { status: 'wip' } },
        { id: 'site', title: 'Confirm venue', formaTask: { status: 'done' } },
      ] } }]);
      map.look(1200, 600, 1);
    }, project);
    await convert('Research Project');
    await board('project').getByRole('button', { name: 'Expand PsycINFO' }).click();

    await page.setViewportSize({ width: 1530, height: 760 });
    await m(() => map.look(1370, 620, 1));
    await convert('Fieldwork');
    same(await board('project').locator('[data-sub="filter"]').count(), 1, 'other board keeps its expanded tasks');
    same(await board('plan').locator('.fk-lane').count(), 0, 'flat board has no header column');
    const left = await board('project').boundingBox(), right = await board('plan').boundingBox();
    ok(left.x + left.width <= right.x, 'adjacent boards are clear of each other');
  });
  await scenario('sprint pin on a card', async ({ m, page, convert, board }) => {
    await m(() => { map.setMaster(true); map.makeSprint(['A1']); map.legacyBoard('a'); });
    await convert('A');
    same(await board('a').locator('[data-task="a1"] .fb-pin').count(), 1, 'a pinned Node wears a pin on its card');
    same(await board('a').locator('[data-task="a2"] .fb-pin').count(), 0, 'another card has none');
    await board('a').locator('[data-task="a2"] .fk-line').click({ button: 'right' });
    const items = (await m(() => map.menu())).map(i => i.title);
    ok(items.includes('Add to Sprint'), 'the card menu offers Add to Sprint');
    await m(() => map.pick(['Add to Sprint']));
    same(await board('a').locator('.fb-pin').count(), 2, 'Add to Sprint pins the card');
  });
  const pin = { id: 'pin', title: 'Pin', position: { x: 1800, y: 1260 } };
  const plain = v => String(v).replace(/,\\?"formaKanban\\?":\{[^}]*\}/g, '');
  const snap = m => m(() => [map.viewport(), map.rect('Pin'), map.current(), map.canUndo()]);
  const stable = async (ctx, before, name) => {
    for (const delay of [0, 450]) {
      if (delay) await ctx.page.waitForTimeout(delay);
      const [view, rect, saved, history] = await snap(ctx.m);
      same(view, before[0], name + ' viewport at ' + delay);
      ok(Math.hypot(rect.left - before[1].left, rect.top - before[1].top) < 1, name + ' pin at ' + delay);
      // Opening a board is one undo step and writes formaKanban on its Node. Nothing else in the tree changes.
      same(plain(saved), plain(before[2]), name + ' tree at ' + delay);
    }
  };
  for (const zoom of [1, 1.5]) for (const far of [false, true]) {
    await scenario('viewport ' + zoom + (far ? ' far' : ' near'), async ctx => {
      const { m, page, board, convert } = ctx;
      await m(([p, ref, z, far]) => {
        if (!far) ref.position = { x: -70, y: 170 };
        map.addFloating([p, ref]);
        map.look(far ? 1800 - 600 / z : -120, far ? 1000 - 380 / z : -260, z);
      }, [project, pin, zoom, far]);
      const before = await snap(m);
      const target = far ? 'Research Project' : 'A';
      const id = far ? 'project' : 'a';
      const original = await m(t => map.rect(t), target);
      await convert(target);
      same(await board(id).count(), 1, 'board appears');
      if (!far) {
        same(await page.locator('path[data-id="a"]').count(), 1, 'parent connector stays');
        same(await page.locator('g[data-id="a1"]').count(), 0, 'children only inside board');
        const [a, b] = await m(() => [map.rect('A'), map.rect('B')]);
        ok(a.bottom <= b.top || b.bottom <= a.top, 'sibling stays clear');
      }
      await stable(ctx, before, 'open');
      await convert(target, 'Turn into Mind Map');
      same(await board(id).count(), 0, 'map returns');
      same(await m(t => map.rect(t), target), original, 'size and position restored');
      await stable(ctx, before, 'return');
    });
  }

  await scenario('lane headings align with status cells', async ({ m, board, convert }) => {
    await m(p => { map.addFloating([p]); map.look(1200, 600, 1); }, project);
    await convert('Research Project');
    const b = board('project');
    const checkRows = async () => {
      const rows = await b.locator('[data-row]').evaluateAll(rows => rows.map(row => {
        const rect = selector => row.querySelector(selector).getBoundingClientRect();
        const label = rect('.fk-lane'), first = rect('[data-column="backlog"]');
        const heads = row.parentElement.querySelectorAll('.fk-label');
        // Cells hug their cards (an empty one is a thin row), so the header spans the row: down to its tallest cell.
        const bottom = Math.max(...[...row.querySelectorAll('[data-column]')].map(c => c.getBoundingClientRect().bottom));
        return label.right <= first.left && Math.abs(label.top - first.top) < 1 &&
          Math.abs(label.bottom - bottom) < 1 &&
          [...row.querySelectorAll('[data-column]')].every((cell, i) =>
            Math.abs(cell.getBoundingClientRect().left - heads[i].getBoundingClientRect().left) < 1);
      }));
      same(rows, [true, true], 'each lane header fills the cell left of Backlog');
    };
    await checkRows();
    await b.getByRole('button', { name: 'Expand PsycINFO' }).click();
    await checkRows();
    await disp(b);
    await b.getByRole('button', { name: 'None', exact: true }).click();
    same(await b.locator('.fk-lane').count(), 0, 'no reserved lane header in flat mode');
    const first = await b.locator('[data-column="backlog"]').boundingBox();
    ok(first.x - (await b.boundingBox()).x < 25, 'flat mode reclaims the left column');
  });

  await scenario('grouping and nested modes', async ctx => {
    const { m, page, board, convert } = ctx;
    await m(items => { map.addFloating(items); map.look(1350, 550, 0.8); }, [project, pin]);
    const before = await snap(m);
    const b = board('project');
    const button = (name) => b.getByRole('button', { name, exact: true });
    const sub = id => b.locator('[data-sub="' + id + '"]');
    await convert('Literature Review');
    await disp(board('review'));
    await board('review').getByRole('button', { name: 'None', exact: true }).click();
    await convert('Research Project');
    same(await board('review').count(), 0, 'parent masks nested board');
    same(await b.locator('[data-row="review"] [data-column="wip"] [data-task="search"]').count(), 1, 'rolled parent inside lane');
    same(await b.locator('[data-row="direct"] [data-task="contact"]').count(), 1, 'direct task');
    same(await sub('psyc').count(), 1, 'next level visible by default');
    same(await sub('filter').count(), 0, 'grandchildren folded');
    await button('Expand PsycINFO').click();
    same(await sub('filter').count(), 1, 'one level at a time');
    same(await sub('year').count(), 0, 'third level remains folded');
    await button('Expand Apply filters').click();
    same(await sub('year').count(), 1, 'third level expanded');
    await button('Collapse PsycINFO').click();
    same(await sub('filter').count(), 0, 'collapse a subtree');
    await button('Collapse Search papers').click();
    await disp(b);
    await button('None').click();
    same(await sub('psyc').count(), 0, 'explicit collapse survives a change in depth');
    same(await b.locator('[data-row="review"]').count(), 0, 'no lanes');
    same(await b.locator('[data-task="review"]').count(), 1, 'branch becomes a card');
    same(await button('Next Level').count(), 0, 'there is no Next Level: it did what Auto does');
    await disp(b);
    await button('Auto').click();
    same(await b.locator('[data-row="review"]').count(), 1, 'Auto brings the lane back');
    await stable(ctx, before, 'group and expand');
    await b.locator('.fk-morebutton').click(); await m(() => map.pick(['Turn into', 'Turn into Mind Map']));
    await disp(board('review'));
    same(await board('review').getByRole('button', { name: 'None', exact: true }).getAttribute('aria-pressed'), 'true', 'nested preference survives');
    await board('review').locator('.fk-morebutton').click(); await m(() => map.pick(['Turn into', 'Turn into Mind Map']));
    same(await page.locator('g[data-id="search"]').count(), 0, 'original branch still folded');
    await stable(ctx, before, 'restore nested');
  });

  await scenario('selection and keyboard stay on visible nodes', async ({ m, page, board, convert }) => {
    await m(() => map.look(-200, -360, 1));
    await m(() => map.legacyBoard('a'));
    await convert('A');
    await page.keyboard.press('ArrowRight');
    same(await m(() => map.selected()), ['A'], 'arrow cannot enter a hidden child');
    await page.keyboard.press('Shift+ArrowRight');
    same(await m(() => map.selected()), ['A'], 'range cannot include a hidden child');
    same(await m(() => map.canUndo()), true, 'turning a Node into a board is an undo step');
    await m(() => map.timeOpen());
    same(await board('a').count(), 1, 'reopening the file keeps the board');
  });

  await scenario('converted note regains edit keys', async ({ page, m, convert }) => {
    await m(p => { map.addFloating([p]); map.look(1200, 600, 1); }, project);
    await convert('Research Project');
    await convert('Research Project', 'Back to note');
    await m(() => { map.select(['note:Research Project']); map.focus(); });
    await page.keyboard.press('F2');
    ok(await m(() => map.noteEditorOpen()), 'note no longer intercepts F2 as a board');
  });

  await scenario('shifted root keeps sheet coordinates', async ({ page, m, at, convert }) => {
    await m(() => {
      map.addFloating([{ id: 'obstacle', title: 'Obstacle', position: { x: 200, y: 0 } },
        { id: 'move', title: 'Move me', position: { x: -440, y: 100 } }]);
      map.look(-600, -400, 1);
    });
    await convert('Central');
    const start = await at('Move me');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 80, start.y + 90, { steps: 10 });
    await page.mouse.up();
    const end = await at('Move me');
    ok(Math.hypot(end.x - start.x - 80, end.y - start.y - 90) < 1, 'floating drop matches preview');
  });

  await scenario('two boards and root', async ({ page, m, at, convert, board }) => {
    await m(() => map.look(-160, -480, 0.85));
    const original = await m(() => map.current());
    await convert('A');
    await convert('B');
    same(await page.locator('[data-local-board]').count(), 2, 'two independent scopes');
    same(await board('b').locator('[data-task]').count(), 0, 'leaf board');
    const p = await at('Central');
    await page.mouse.click(p.x, p.y);
    same(await m(() => map.selected()), ['Central'], 'surrounding map still interactive');
    await convert('Central');
    same(await page.locator('[data-local-board]').count(), 1, 'root masks both children');
    await convert('Central', 'Turn into Mind Map');
    same(await page.locator('[data-local-board]').count(), 2, 'both children restored');
    same(plain(await m(() => map.current())), plain(original), 'nothing but the boards is serialized');
  });
}
