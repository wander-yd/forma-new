import { hoverTiming } from './hover-timing.mjs';

// The board's Lanes, Lane style and Reference switches are in its Display panel: open it first (it stays as it is).
const shut = async (b) => { const d = b.getByRole('button', { name: 'Display', exact: true }); if ((await d.getAttribute('aria-expanded')) === 'true') await d.click(); };
const disp = async (b) => { const d = b.getByRole('button', { name: 'Display', exact: true }); if ((await d.getAttribute('aria-expanded')) !== 'true') await d.click(); };

// Editing inside an in-place Kanban: true mouse and keyboard input on the desktop map.
export async function localCardChecks({ part, open, same, ok, makePng }) {
  const project = {
    id: 'project', title: 'Research Project', position: { x: 1800, y: 1000 },
    children: { attached: [
      { id: 'review', title: 'Literature Review', children: { attached: [
        { id: 'search', title: 'Search papers', children: { attached: [
          { id: 'scopus', title: 'Scopus', formaTask: { status: 'done' } }, { id: 'psyc', title: 'PsycINFO' },
        ] } },
        { id: 'read', title: 'Read papers' },
        { id: 'criteria', title: 'Define criteria', formaTask: { status: 'done' } },
      ] } },
      { id: 'write', title: 'Writing', children: { attached: [{ id: 'draft', title: 'Draft' }] } },
      { id: 'contact', title: 'Contact Dr J' },
    ] },
  };
  const pin = { id: 'pin', title: 'Pin', position: { x: 1800, y: 1560 } };
  const find = (t, id) => {
    if (t.id === id) return t;
    for (const child of [...(t.children?.attached ?? []), ...(t.children?.detached ?? [])]) {
      const hit = find(child, id);
      if (hit) return hit;
    }
    return null;
  };
  const scenario = (label, run) => part('desktop in-place Kanban cards ' + label, async () => {
    const ctx = await open(false);
    const { page, m, at } = ctx;
    page.setDefaultTimeout(2500);
    const board = id => page.locator('[data-local-board="' + id + '"]');
    const card = id => page.locator('[data-task="' + id + '"]');
    const cell = (scope, row, status) => board(scope).locator('[data-row="' + row + '"] [data-column="' + status + '"]');
    const cards = (scope, row, status) => cell(scope, row, status).locator('[data-task]')
      .evaluateAll(els => els.map(el => el.dataset.task));
    const convert = async (title, command = 'Turn into Kanban') => {
      const p = await at(title);
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await m(c => map.pick(['Turn into', c]), command);
    };
    const topic = async id => find(JSON.parse(await m(() => map.current()))[0].rootTopic, id);
    const saved = async id => find(JSON.parse(await m(() => map.saved()))[0].rootTopic, id);
    const children = async id => ((await topic(id)).children?.attached ?? []).map(t => t.title);
    const middle = async target => {
      if (typeof target.x === 'number') return target;
      const b = await target.boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const top = async target => {
      const b = await target.boundingBox();
      return { x: b.x + b.width / 2, y: b.y + 3 };
    };
    const drag = async (from, to, finish = () => page.mouse.up()) => {
      const a = await middle(from), b = await middle(to);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
      await page.mouse.move(b.x, b.y, { steps: 5 });
      await finish();
    };
    // (Where Pin is by the layout: at 1.5 it is just off screen, so it has no element.)
    const view = () => m(() => [map.viewport(), map.laidOut('Pin')]);
    // The viewport and an independent object must not move, now or after any delayed reveal.
    const stable = async (before, name) => {
      for (const delay of [0, 450]) {
        if (delay) await page.waitForTimeout(delay);
        const [viewport, rect] = await view();
        same(viewport, before[0], name + ': viewport at ' + delay);
        ok(Math.hypot(rect.left - before[1].left, rect.top - before[1].top) < 1, name + ': pin at ' + delay);
      }
    };
    try {
      await run({ ...ctx, board, card, cell, cards, convert, topic, saved, children, drag, top, view, stable });
    } catch (error) {
      throw new Error(error.message.split('\n').slice(0, 10).join(' '));
    } finally { await page.close(); }
  });
  const seed = (m, look = [1200, 600, 1], tree = project) => m(([items, [x, y, z]]) => {
    map.addFloating(items);
    map.look(x, y, z);
  }, [[tree, pin], look]);

  await scenario('select, edit, add and delete', async ({ m, page, board, card, cell, cards, convert, topic, saved, children, drag }) => {
    await seed(m);
    await convert('Research Project');
    await card('read').click();
    same(await m(() => map.selected()), ['Read papers'], 'a click selects the card');
    same(await card('read').getAttribute('data-selected'), 'true', 'the selected card is marked');
    // Selected elsewhere on the map (as a click on a Node does): the card loses its mark, though the map is not laid out again (I4).
    const laidOut = await m(() => map.layouts());
    await m(() => map.selectIds([map.rootId()]));
    same([await card('read').getAttribute('data-selected'), await m(() => map.layouts()) - laidOut], ['false', 0], 'a click elsewhere unmarks the card without a layout');
    await m(() => map.selectIds(['read']));
    same(await card('read').getAttribute('data-selected'), 'true', 'and a click on the card (as the map selects it) marks it again');
    same(await board('project').count(), 1, 'the board stays open');
    await card('contact').click({ modifiers: ['Shift'] });
    same(await m(() => map.selected()), ['Read papers', 'Contact Dr J'], 'Shift adds a card');
    await board('project').locator('.fk-name').click();
    same(await m(() => map.selected()), ['Research Project'], 'the board itself is still selectable');

    // A board keeps its top-left corner when an edit or a new card makes it taller (no jump, now or a moment later).
    const corner = async () => { const r = await board('project').boundingBox(); return [r.x, r.y]; };
    const home = await corner();
    const still = async name => {
      for (const delay of [0, 450]) {
        if (delay) await page.waitForTimeout(delay);
        const now = await corner();
        ok(Math.hypot(now[0] - home[0], now[1] - home[1]) < 1, name + ': board corner at ' + delay + ' (' + home + ' to ' + now + ')');
      }
    };
    await card('read').dblclick();
    ok(await m(() => map.noteEditorOpen()), 'a double click opens the note editor');
    same(await m(() => map.editing()), 'Read papers', 'the editor holds the card text');
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('Read ten papers');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('Start with reviews');
    await page.keyboard.press('Escape');
    ok(!await m(() => map.noteEditorOpen()), 'Escape closes the editor');
    same(await card('read').locator('.fk-text').first().innerText(), 'Read ten papers', 'the card shows the new title');
    await still('edit that makes a card taller');
    ok((await card('read').innerText()).includes('Start with reviews'), 'the card shows the text under the title');
    const edited = await saved('read');
    same([edited.title, edited.notes.plain.content], ['Read ten papers', 'Start with reviews'], 'the edit is saved to the file');
    same(await m(() => map.selected()), ['Read ten papers'], 'the edited card stays selected');
    await page.keyboard.press('Control+z');
    same((await topic('read')).title, 'Read papers', 'one undo restores the text');
    same(await board('project').count(), 1, 'undo keeps the board');
    await page.keyboard.press('Control+y');
    same((await topic('read')).title, 'Read ten papers', 'redo applies it again');

    await page.keyboard.press('Enter');
    ok(await m(() => map.noteEditorOpen()), 'Enter edits the selected card');
    await page.keyboard.press('Escape');
    same(await m(() => map.canUndo()), true, 'history is unchanged by an edit without changes');
    const untouched = await m(() => map.current());
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('ArrowDown');
    same(await m(() => map.current()), untouched, 'map structure keys do nothing on a card');
    same(await m(() => map.selected()), ['Read ten papers'], 'arrows do not leave the card');

    await cell('project', 'review', 'wip').getByRole('button', { name: /Add card/ }).click();
    ok(await m(() => map.noteEditorOpen()), 'Add card opens an empty editor');
    await page.keyboard.insertText('Screen abstracts');
    await page.keyboard.press('Escape');
    same(await children('review'), ['Search papers', 'Read ten papers', 'Define criteria', 'Screen abstracts'], 'the new card is a child of its lane');
    await still('a new card');
    const added = (await topic('review')).children.attached[3];
    same(await cards('project', 'review', 'wip'), ['search', added.id], 'the new card is last in its column');
    same(added.formaTask.status, 'wip', 'the new card takes the column status');
    same((await saved(added.id)).title, 'Screen abstracts', 'the new card is saved');
    same(await m(() => map.selected()), ['Screen abstracts'], 'the new card is selected');
    await page.keyboard.press('Control+z');
    same(await children('review'), ['Search papers', 'Read ten papers', 'Define criteria'], 'one undo removes the new card');
    await page.keyboard.press('Control+y');

    await cell('project', 'direct', 'done').getByRole('button', { name: /Add card/ }).click();
    await page.keyboard.insertText('Book a room');
    await cell('project', 'write', 'backlog').getByRole('button', { name: /Add card/ }).click();
    same((await children('project')).slice(-1), ['Book a room'], 'starting another card keeps the first as a direct task');
    await page.keyboard.press('Escape');
    same(await children('write'), ['Draft'], 'an empty new card is dropped');
    same(await page.locator('.fk-editor').count(), 0, 'no editor is left behind');

    await card('contact').click();
    await page.keyboard.press('Delete');
    same(await card('contact').count(), 0, 'Delete removes the selected card');
    await page.keyboard.press('Control+z');
    same(await card('contact').count(), 1, 'undo brings the card back');

    await card('contact').click({ button: 'right' });
    same(await m(() => map.selected()), ['Contact Dr J'], 'a right click selects the card');
    const titles = (await m(() => map.menu())).map(i => i === '---' ? i : i.title);
    same(titles, ['Copy link', 'Add note', 'Move to…', '---', 'When', 'Reference', 'Make lane', '---', 'More'], 'the card menu uses the shared items, what has a key under More');
    await m(() => map.pick(['Status', 'Done']));
    same(await cards('project', 'direct', 'done'), ['contact', (await topic('project')).children.attached[3].id], 'the menu changes the column, in map order');
    await card('contact').click({ button: 'right' });
    await m(() => map.pick(['Edit']));
    ok(await m(() => map.noteEditorOpen()), 'the menu opens the editor');
    await page.keyboard.press('Escape');

    // The shared clipboard keys act on the selected card.
    await card('contact').click();
    await m(() => map.scopeKey(['Mod'], 'D'));
    same((await children('project')).filter(t => t === 'Contact Dr J').length, 2, 'Duplicate copies the selected card');
    await m(() => map.scopeKey(['Mod'], 'X'));
    same((await children('project')).filter(t => t === 'Contact Dr J').length, 1, 'Cut removes the selected card');
    same(await board('project').count(), 1, 'the board stays open through clipboard edits');

    // A subtask is selected and edited where it is. A drag that Escape ends leaves it in its card.
    const sub = page.locator('[data-sub="psyc"]');
    const settled = await m(() => map.current());
    await drag(sub, cell('project', 'review', 'done'), () => page.keyboard.press('Escape'));
    await page.mouse.up();
    same(await m(() => map.current()), settled, 'Escape leaves a dragged subtask in its card');
    same(await m(() => map.selected()), ['PsycINFO'], 'the pressed subtask stays selected');
    await sub.dblclick();
    same(await m(() => map.editing()), 'PsycINFO', 'a double click edits a subtask');
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('PsycINFO and ERIC');
    await page.keyboard.press('Escape');
    same((await topic('psyc')).title, 'PsycINFO and ERIC', 'the subtask text is saved');
    same(await children('search'), ['Scopus', 'PsycINFO and ERIC'], 'the subtask stays under its card');

    // A press that changes only the selection still redraws the map around the board.
    await m(() => map.select(['Pin']));
    const stroke = () => page.locator('g[data-id="pin"] rect').first().getAttribute('stroke');
    const marked = await stroke();
    await drag(card('draft'), { x: 30, y: 30 });
    same(await m(() => map.selected()), ['Draft'], 'a drag that drops nowhere keeps the pressed card selected');
    ok(await stroke() !== marked, 'the Node selected before no longer looks selected');

    const before = await m(() => map.saved());
    await m(() => map.timeOpen());
    same(await page.locator('[data-local-board]').count(), 1, 'a reopened file is still a board');
    same(await m(() => map.current()), before, 'the reopened file holds every edit');

    // Text still being typed is kept when the tab moves to another file. The reopened file is still a board.
    await cell('project', 'write', 'wip').getByRole('button', { name: /Add card/ }).click();
    await page.keyboard.insertText('Typed just before leaving');
    await m(() => map.unload());
    ok((await m(() => map.saved())).includes('Typed just before leaving'), 'closing the file saves the open card');
    same(await page.locator('.fk-editor').count(), 0, 'closing the file closes the editor');
  });

  await scenario('drag between columns and lanes', async ({ m, page, board, card, cell, cards, convert, topic, saved, children, drag, top }) => {
    await seed(m);
    await convert('Research Project');
    const order = await children('review');
    await drag(card('read'), cell('project', 'review', 'done').getByRole('button', { name: /Add card/ }));
    same(await cards('project', 'review', 'done'), ['criteria', 'read'], 'a drop on another column sets the status');
    same((await saved('read')).formaTask.status, 'done', 'the status is saved');
    same(await children('review'), order, 'a status change keeps the map order');
    same(await m(() => map.selected()), ['Read papers'], 'the dropped card is selected');
    same(await page.locator('.fk-ghost').count(), 0, 'the drag preview is removed');
    await page.keyboard.press('Control+z');
    same(await cards('project', 'review', 'backlog'), ['read'], 'undo returns the card to its column');
    same((await topic('read')).formaTask, undefined, 'undo restores the stored status');
    await page.keyboard.press('Control+y');
    await drag(card('read'), await top(card('criteria')));
    same(await cards('project', 'review', 'done'), ['read', 'criteria'], 'a drop above a card places it before that card');
    same(await children('review'), order, 'reordering keeps the map order');

    await drag(card('read'), cell('project', 'write', 'wip'));
    same(await children('write'), ['Draft', 'Read papers'], 'a drop on another lane moves the Node on the map');
    same(await children('review'), ['Search papers', 'Define criteria'], 'the Node left its old parent');
    same(await cards('project', 'write', 'wip'), ['read'], 'the card takes the column it was dropped on');
    same((await saved('write')).children.attached.map(t => t.id), ['draft', 'read'], 'the move is saved');
    await page.keyboard.press('Control+z');
    same([await children('review'), await children('write')], [order, ['Draft']], 'one undo moves the Node back');
    same(await cards('project', 'review', 'done'), ['read', 'criteria'], 'undo restores the column and order');
    await page.keyboard.press('Control+y');
    await drag(card('read'), cell('project', 'direct', 'backlog'));
    same((await children('project')).slice(-1), ['Read papers'], 'a drop on Direct tasks moves it under the board Node');
    same(await cards('project', 'direct', 'backlog'), ['contact', 'read'], 'direct tasks show the moved card');

    const settled = await m(() => map.current());
    const parent = card('search').locator('.fk-text').first();
    await drag(parent, cell('project', 'review', 'done'));
    same((await topic('search')).formaTask.manual, 'done', 'a parent card dropped in another column sets its manual status (Kanban PR 4)');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), settled, 'one undo restores the map');
    await drag(parent, cell('project', 'direct', 'backlog'));
    same(await m(() => map.current()), settled, 'a parent card does not become a lane by a drop on Direct tasks');
    await drag(parent, cell('project', 'write', 'done'));
    same(await cards('project', 'write', 'done'), ['search'], 'a parent card can change lanes and takes the column it is dropped in');
    same(await children('search'), ['Scopus', 'PsycINFO'], 'its tasks move with it');
    await page.keyboard.press('Control+z');

    const start = await m(() => map.current());
    await drag(card('contact'), cell('project', 'direct', 'done'), () => page.keyboard.press('Escape'));
    await page.mouse.up();
    same(await m(() => map.current()), start, 'Escape cancels a drag');
    same(await page.locator('.fk-ghost').count(), 0, 'a cancelled drag leaves no preview');
    await drag(card('contact'), { x: 30, y: 30 });
    same(await m(() => map.current()), start, 'a drop outside the board changes nothing');
    await card('contact').click();
    same(await m(() => map.current()), start, 'a click is not a drag');

    await m(() => map.look(-420, -420, 0.8));
    await m(() => map.legacyBoard('a'));
    await convert('A');
    await page.setViewportSize({ width: 1500, height: 900 });
    await m(() => map.look(900, 300, 0.6));
    const both = await m(() => map.current());
    await drag(card('contact'), board('a').locator('[data-column="done"]'));
    same(await m(() => map.current()), both, 'a card cannot be dropped on another board');
  });

  await scenario('reference, manual status and progress', async ({ m, page, board, card, cell, cards, convert, topic, drag, view, stable }) => {
    await seed(m);
    await convert('Research Project');
    const row = page.locator('[data-local-board="project"] [data-row="review"]');
    same(await row.locator('.fk-lane .fk-progress').innerText(), '1/3', 'Literature Review shows Progress: one of its three tasks is done');
    same(await card('search').locator('.fk-progress').innerText(), '1/2', 'a parent card shows its own Progress');

    const before = await view();
    await card('read').click({ button: 'right' });
    await m(c => map.pick([c]), 'Reference');
    same(await card('read').count(), 0, 'a Reference Node is not a card');
    same(await row.locator('.fk-lane .fk-progress').innerText(), '1/2', 'and it is left out of Progress');
    const toggle = row.locator('.fk-reftoggle');
    same(await toggle.innerText(), '▸ Reference (1)', 'the Reference line is folded under the lane title');
    await stable(before, 'reference');
    await toggle.click();
    same(await row.locator('.fk-refitem').innerText(), 'Read papers', 'unfolded, the line lists the Reference Node');
    await toggle.click();
    await page.keyboard.press('Control+z');
    same(await card('read').count(), 1, 'undo brings the card back');
    same(await row.locator('.fk-reftoggle').count(), 0, 'and the Reference line goes');
    await stable(before, 'reference undo');
    await page.keyboard.press('Control+y');
    same(await card('read').count(), 0, 'redo makes it Reference again');

    const beforeManual = await view();
    await drag(card('search').locator('.fk-text').first(), cell('project', 'review', 'done'));
    same((await topic('search')).formaTask.manual, 'done', 'a parent card dropped in Done sets its manual status');
    same(await card('search').locator('.fk-manual').count(), 1, 'and shows the Manual mark');
    await stable(beforeManual, 'manual');
    await card('search').locator('.fk-manual').click();
    same((await topic('search')).formaTask?.manual, undefined, 'Back to Auto removes the manual status');
    same(await cards('project', 'review', 'wip'), ['search'], 'and the card is back in WIP, from its tasks');
    await page.keyboard.press('Control+z');
    same((await topic('search')).formaTask.manual, 'done', 'one undo puts the manual status back');
    await stable(beforeManual, 'manual back-to-auto undo');
  });

  await scenario('a card that loses its tasks keeps its column', async ({ m, page, card, cell, cards, convert, topic, drag, view, stable }) => {
    await seed(m);
    await convert('Research Project');
    // Done subtasks fold by default; these checks work on the subtasks themselves, so they stay listed.
    const listDone = async () => {
      await page.locator('[data-local-board="project"]').getByRole('button', { name: 'Display', exact: true }).click();
      await page.locator('[data-local-board="project"] .fk-display').getByRole('button', { name: 'Show', exact: true }).click();
    };
    await listDone();
    await drag(card('search').locator('.fk-text').first(), cell('project', 'review', 'done'));
    same((await topic('search')).formaTask.manual, 'done', 'the parent card is Done by hand');
    const before = await view();
    for (const id of ['scopus', 'psyc']) {
      await page.locator('[data-sub="' + id + '"]').click();
      await page.keyboard.press('Delete');
    }
    same(((await topic('search')).children?.attached ?? []).length, 0, 'both of its tasks are deleted');
    same((await cards('project', 'review', 'done')).sort(), ['criteria', 'search'], 'the card stays in Done');
    const task = (await topic('search')).formaTask;
    same([task.status, task.manual], ['done', undefined], 'Done is its own status now, with no manual status left');
    same(await card('search').locator('.fk-manual').count(), 0, 'and the Manual mark is gone');
    await stable(before, 'tasks deleted');
    await page.keyboard.press('Control+z');
    same((await topic('search')).formaTask.manual, 'done', 'one undo brings back the task and the manual status');
    same(((await topic('search')).children?.attached ?? []).map(t => t.id), ['psyc'], 'together');
    await stable(before, 'tasks deleted undo');
  });

  await scenario('subtask tick and Manual mark', async ({ m, page, card, cell, cards, convert, topic, drag, view, stable }) => {
    await seed(m);
    await convert('Research Project');
    // Done subtasks fold by default; these checks work on the subtasks themselves, so they stay listed.
    const listDone = async () => {
      await page.locator('[data-local-board="project"]').getByRole('button', { name: 'Display', exact: true }).click();
      await page.locator('[data-local-board="project"] .fk-display').getByRole('button', { name: 'Show', exact: true }).click();
    };
    await listDone();
    const sub = id => page.locator('[data-sub="' + id + '"]');
    const tick = id => sub(id).locator('.fk-tick');
    const before = await view();
    await tick('psyc').click();
    same((await topic('psyc')).formaTask.status, 'done', 'a click on the dot marks the subtask Done');
    same(await tick('psyc').getAttribute('aria-checked'), 'true', 'the dot shows it as ticked');
    same(await sub('psyc').getAttribute('data-done'), 'true', 'and the subtask is faded');
    same(await sub('psyc').getAttribute('data-selected'), 'false', 'the dot does not select the subtask');
    same((await cards('project', 'review', 'done')).sort(), ['criteria', 'search'], 'with every task Done, the parent card is Done on Auto');
    same(await card('search').locator('.fk-progress').first().innerText(), '2/2', 'and its Progress counts it');
    await stable(before, 'tick');
    await tick('psyc').click();
    same((await topic('psyc')).formaTask?.status, undefined, 'a second click puts it back to Backlog');
    same(await cards('project', 'review', 'wip'), ['search'], 'and the parent is WIP again');
    await stable(before, 'untick');
    await page.keyboard.press('Control+z');
    same((await topic('psyc')).formaTask.status, 'done', 'one undo undoes one click');
    await page.keyboard.press('Control+z');
    same((await topic('psyc')).formaTask?.status, undefined, 'and one more undoes the first');
    await stable(before, 'tick undo');
    same(await tick('search').count(), 0, 'a subtask with tasks of its own has no dot to click (its status comes from them)');
    await sub('psyc').locator('.fk-text').click();
    same(await sub('psyc').getAttribute('data-selected'), 'true', 'a click on the text still selects the subtask');

    // The Manual mark sits beside Progress, not over it.
    await drag(card('search').locator('.fk-text').first(), cell('project', 'review', 'done'));
    const progress = await card('search').locator('.fk-line .fk-progress').first().boundingBox();
    const manual = card('search').locator('.fk-manual');
    const box = await manual.boundingBox();
    // They may share a line or sit on two (a narrow card wraps), but never on top of each other.
    ok(progress.x + progress.width <= box.x + 0.5 || box.x + box.width <= progress.x + 0.5
      || progress.y + progress.height <= box.y + 0.5 || box.y + box.height <= progress.y + 0.5,
      'the Manual mark does not overlap Progress');
    ok(await manual.evaluate(el => el.scrollWidth <= el.clientWidth), 'the Manual mark is wide enough for its text');
  });

  await scenario('subtask dot stays on the text line', async ({ m, page, convert }) => {
    const long = 'from which account to which account should the automatic payment go every month';
    await m(([items, [x, y, z]]) => { map.addFloating(items); map.look(x, y, z); }, [[{
      id: 'p2', title: 'Money', position: { x: 1800, y: 1000 },
      children: { attached: [{ id: 'lane', title: 'Accounts', children: { attached: [{ id: 'c1', title: 'Uses of each account', children: { attached: [
        { id: 's1', title: long },
        { id: 's2', title: 'what auto payment can I make, and should I keep track of the expense', children: { attached: [
          { id: 's3', title: long }, { id: 's4', title: 'when do they need to stop' },
        ] } },
      ] } }] } }] },
    }], [1200, 600, 1]]);
    await convert('Money');
    await page.locator('[data-sub="s2"] > .fk-line button[aria-expanded]').click();
    for (const id of ['s1', 's2', 's3', 's4']) {
      const line = page.locator('[data-sub="' + id + '"] > .fk-line');
      const text = await line.locator('.fk-text').boundingBox();
      const dot = await line.locator('.fk-dot, .fk-toggle').first().boundingBox();
      ok(text.y < dot.y + dot.height, 'the text of ' + id + ' starts on the dot line (text top ' + text.y + ', dot bottom ' + (dot.y + dot.height) + ')');
      ok(text.x >= dot.x, 'and beside the dot, not below it');
    }
  });

  await scenario('card menu: Priority shows on the card, Reference leaves the board', async ({ m, page, board, card, convert, topic }) => {
    await seed(m);
    await convert('Research Project');
    await card('read').click({ button: 'right' });
    await m(() => map.pick(['Priority', 'Priority 2']));
    ok((await card('read').innerText()).includes('P2'), 'the priority shows on the card');
    await card('read').click({ button: 'right' });
    await m(() => map.pick(['Reference']));
    same(await card('read').count(), 0, 'a card marked Reference leaves the board');
    await page.keyboard.press('Control+z');
    same(await card('read').count(), 1, 'undo brings it back');
    same((await topic('read')).formaTask?.kind, undefined, 'and it is no Reference Node');
  });

  await scenario('lane title status, Manual mark and menu', async ({ m, page, board, convert, topic, view, stable }) => {
    await seed(m);
    await convert('Research Project');
    const lane = id => board('project').locator('[data-lane-title="' + id + '"]');
    const state = id => lane(id).locator('.fk-dot').first().getAttribute('data-state');
    same(await state('review'), 'wip', 'a lane with some tasks done shows WIP');
    same(await state('write'), 'backlog', 'a lane with nothing started shows Backlog');
    same(await lane('review').locator('.fk-manual').count(), 0, 'no Manual mark while the status is Auto');
    const before = await view();
    await lane('review').click({ button: 'right' });
    const titles = (await m(() => map.menu())).map(i => i === '---' ? i : i.title);
    ok(titles.includes('Status') && titles.includes('Reference'), 'a right-click on a lane title offers Status and Reference: ' + titles);
    const status = (await m(() => map.menuItem('Status'))).sub.map(i => i === '---' ? i : i.title);
    ok(status.includes('Auto'), 'and Status offers Auto: ' + status);
    await m(p => map.pick(p), ['Status', 'Done']);
    same((await topic('review')).formaTask.manual, 'done', 'Status Done sets the lane\'s manual status');
    same(await state('review'), 'done', 'the lane shows it');
    same(await lane('review').locator('.fk-manual').count(), 1, 'with a Manual mark');
    same(await board('project').count(), 1, 'the board stays open');
    await stable(before, 'lane status');
    await lane('review').locator('.fk-manual').click();
    same((await topic('review')).formaTask?.manual, undefined, 'the Manual mark goes back to Auto');
    same(await state('review'), 'wip', 'and the lane shows what its tasks say');
    await stable(before, 'lane back to Auto');
    await page.keyboard.press('Control+z');
    same((await topic('review')).formaTask.manual, 'done', 'one undo puts the manual status back');
    await stable(before, 'lane back to Auto undo');
  });

  await scenario('a Reference Node is not offered as a board', async ({ m, page, board, at, topic }) => {
    await seed(m);
    const offered = async title => {
      const p = await at(title);
      await page.mouse.click(p.x, p.y, { button: 'right' });
      const titles = (await m(() => map.menu())).flatMap(i => i === '---' ? [] : [i.title, ...(i.sub ?? []).map(s => s.title)]);
      return titles.includes('Turn into Kanban');
    };
    ok(await offered('Literature Review'), 'an ordinary Node offers Turn into Kanban');
    await m(p => map.pick(p), ['Reference']);
    ok(!await offered('Literature Review'), 'a Reference Node does not');
    await m(() => map.closeMenu());
    ok(!await offered('Search papers'), 'nor a Node under it');
    await m(() => map.closeMenu());
    ok(await offered('Contact Dr J'), 'a Node beside it still does');
    await m(() => map.closeMenu());
    await m(() => map.undo());
    ok(await offered('Literature Review'), 'undo makes it a task again, and it offers it again');
    await m(() => map.closeMenu());
  });

  await scenario('deleting a board Node and undoing brings the board back', async ({ m, page, board, convert, topic, view, stable }) => {
    await seed(m);
    await convert('Research Project');
    const before = await view();
    same(await board('project').count(), 1, 'the board is open');
    await page.keyboard.press('Delete');
    same(await board('project').count(), 0, 'deleting its Node removes the board');
    await page.keyboard.press('Control+z');
    same((await topic('project'))?.title, 'Research Project', 'undo brings the Node back');
    same(await board('project').count(), 1, 'and its board, as it was');
    await stable(before, 'delete and undo');
  });

  await scenario('marking a board Node Reference closes its board', async ({ m, page, board, convert, at, topic }) => {
    await seed(m);
    await convert('Literature Review');
    await convert('Research Project');
    same(await page.locator('[data-local-board]').count(), 1, 'the outer board hides the board inside it');
    await board('project').locator('.fk-name').click({ button: 'right' });
    await m(p => map.pick(p), ['Reference']);
    same((await topic('project')).formaTask.kind, 'reference', 'the board Node is Reference');
    same(await page.locator('[data-local-board]').count(), 0, 'its board closed, and the one inside it did not come back');
    const p = await at('Research Project');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    const titles = (await m(() => map.menu())).flatMap(i => i === '---' ? [] : [i.title, ...(i.sub ?? []).map(s => s.title)]);
    ok(!titles.includes('Turn into Kanban'), 'and it does not offer to open one again');
    await m(() => map.closeMenu());
  });

  await scenario('lane style: top bar, fold, thin empty cells, compact cards', async ({ m, page, board, card, cell, cards, convert, topic, drag, view, stable }) => {
    const exp = { id: 'exp', title: 'Experience Reward', formaTask: { manual: 'wip' }, children: { attached: [
      { id: 'e1', title: 'Survey' }, { id: 'e2', title: 'Pilot', formaTask: { status: 'done' } }] } };
    await seed(m);
    await m(t => { map.graft('review', t); }, exp);
    await convert('Research Project');
    const b = board('project');
    const style = name => b.getByRole('button', { name, exact: true });
    const lane = id => b.locator('[data-lane-title="' + id + '"]');
    const history = () => m(() => map.canUndo());
    const before = await view();
    const wasHistory = await history();

    // The left column is the default and looks as it did.
    same(await b.evaluate(el => el.classList.contains('fk-top')), false, 'the board starts with the left column');
    await disp(b);
    same(await style('Left column').getAttribute('aria-pressed'), 'true', 'and says so');
    const left = await lane('review').boundingBox(), backlog = await cell('project', 'review', 'backlog').boundingBox();
    ok(left.x + left.width <= backlog.x + 1, 'the lane title is left of the first column');
    const emptyLeft = await cell('project', 'write', 'wip').boundingBox();
    ok(emptyLeft.height < 40, 'an empty cell is one thin row, also in the left column: ' + emptyLeft.height);
    ok(await cell('project', 'write', 'wip').locator('.fk-add').isVisible(), 'with its + still there');
    const wrapLeft = await card('exp').locator('.fk-text').first().boundingBox();
    ok(wrapLeft.height < 24, 'a long title with Progress and Manual stays on one line: ' + wrapLeft.height);

    // Each lane has its own colour, shared by its row's lane, cells and cards; Direct tasks are grey.
    const colourOf = (id) => b.evaluate((el, id) => getComputedStyle(el.querySelector(`[data-row="${id}"]`)).getPropertyValue('--fk-c').trim(), id);
    const reviewColour = await colourOf('review'), writeColour = await colourOf('write');
    ok(reviewColour && writeColour && reviewColour !== writeColour, 'two lanes have two colours: ' + reviewColour + ' ' + writeColour);
    same(await b.evaluate(el => getComputedStyle(el.querySelector('.fk-task')).borderLeftWidth), '4px', 'a card has a coloured left edge');
    same(await b.evaluate(el => getComputedStyle(el.querySelector('.fk-lane')).borderLeftWidth), '5px', 'a lane has a coloured left edge');
    same(await colourOf('direct'), '#8a8f98', 'Direct tasks are grey');

    // The top bar.
    await disp(b);
    await style('Top bar').click();
    same(await b.evaluate(el => el.classList.contains('fk-top')), true, 'Top bar is on');
    same(await colourOf('review'), reviewColour, 'a lane keeps its colour in the top bar');
    same(await style('Top bar').getAttribute('aria-pressed'), 'true', 'and says so');
    const bar = await lane('review').boundingBox(), first = await cell('project', 'review', 'backlog').boundingBox();
    ok(bar.y + bar.height <= first.y + 1, 'the lane title is a bar above its row');
    ok(bar.width > first.width * 2.5, 'and spans the three columns: ' + bar.width + ' vs ' + first.width);
    ok(first.width > backlog.width, 'the columns take the room the left column had: ' + first.width + ' vs ' + backlog.width);
    same(await cards('project', 'review', 'wip'), ['search', 'exp'], 'the same cards are in the same columns');
    ok((await card('exp').locator('.fk-text').first().boundingBox()).height < 24, 'the title stays on one line in the top bar too');
    ok(await lane('review').locator('.fk-progress').isVisible(), 'the bar shows Progress');
    await stable(before, 'lane style');
    same(await history(), true, 'a lane style is an undo step (it is kept in the file)');

    // Fold: the row goes, the tree stays.
    const size = ((await topic('review')).children?.attached ?? []).length;
    // The board itself stays where it is: its top left corner does not move when its height changes.
    const corner = async () => { const r = await b.boundingBox(); return [r.x, r.y]; };
    const still = async (was, name) => {
      for (const delay of [0, 450]) {
        if (delay) await page.waitForTimeout(delay);
        const now = await corner();
        ok(Math.hypot(now[0] - was[0], now[1] - was[1]) < 1, name + ': board corner at ' + delay + ' (' + was + ' to ' + now + ')');
      }
    };
    const home = await corner();
    await b.getByRole('button', { name: 'Fold Literature Review' }).click();
    await still(home, 'fold');
    same(await b.locator('[data-row="review"] [data-column]').count(), 0, 'a folded lane shows no cells');
    same(await b.locator('[data-row="review"] .fk-lane').count(), 1, 'but keeps its bar');
    same(((await topic('review')).children?.attached ?? []).length, size, 'the tree is unchanged');
    same(await history(), true, 'folding is an undo step too');
    await stable(before, 'fold');
    await b.getByRole('button', { name: 'Unfold Literature Review' }).click();
    await still(home, 'unfold');
    await b.getByRole('button', { name: 'Collapse Search papers' }).click();
    await still(home, 'collapse a card');
    await b.getByRole('button', { name: 'Expand Search papers' }).click();
    await still(home, 'expand a card');
    same(await cards('project', 'review', 'wip'), ['search', 'exp'], 'unfolding brings the cards back');

    await shut(b);
    // An empty cell opens to a full drop target under a card being carried.
    const thin = await cell('project', 'write', 'wip').boundingBox();
    ok(thin.height < 40, 'an empty cell is thin: ' + thin.height);
    let open = 0;
    const homeDrag = await corner();
    let midDrag = homeDrag;
    await drag(card('draft').locator('.fk-text').first(), cell('project', 'write', 'wip'), async () => {
      open = (await cell('project', 'write', 'wip').boundingBox()).height;
      midDrag = await corner();
      await page.mouse.up();
    });
    ok(open >= 50, 'it opens while a card is over it: ' + open);
    ok(Math.hypot(midDrag[0] - homeDrag[0], midDrag[1] - homeDrag[1]) < 1, 'the board corner stays while a cell opens under a card (' + homeDrag + ' to ' + midDrag + ')');
    same(await cards('project', 'write', 'wip'), ['draft'], 'and the drop lands in it');
    await still(homeDrag, 'drop into a thin cell');
    await stable(before, 'drop into a thin cell');

    // Back to the left column keeps everything.
    await disp(b);
    await style('Left column').click();
    await shut(b);
    same(await b.evaluate(el => el.classList.contains('fk-top')), false, 'Left column is back');
    same(await cards('project', 'review', 'wip'), ['search', 'exp'], 'with the same cards');
  });

  await scenario('back to note keeps statuses, and restores cards', async ({ m, page, board, card, cards, convert, topic, view, stable }) => {
    await seed(m);
    await convert('Research Project', 'Back to note');
    const folded = await topic('project');
    same(folded.children?.attached, undefined, 'Back to note folds the branch into a note');
    ok(Array.isArray(folded.formaKeep?.lines), 'the note keeps what its lines had');
    same(await topic('scopus'), null, 'its Nodes are gone from the map');
    await convert('Research Project', 'Turn into mind map');
    same((await topic('scopus'))?.formaTask, { status: 'done' }, 'opened again, Scopus is Done under its own id');
    same((await topic('criteria'))?.formaTask, { status: 'done' }, 'and so is Define criteria');
    same(await m(() => map.canUndo()), true, 'each step is undoable');

    // A note that kept a status whose line was edited away offers to bring it back as a card.
    const plan = {
      id: 'plan', title: 'Plan', formaNote: true, position: { x: 1800, y: 1900 },
      notes: { plain: { content: '- one\n- two' } },
      formaKeep: { v: 1, orphans: [{ n: -1, h: 'x', id: 'gone', title: 'Call Dr J', task: { status: 'wip' } }] },
    };
    await m(([items]) => { map.addFloating(items); map.look(1300, 1500, 1); }, [[plan]]);
    await convert('Plan', 'Turn into mind map');
    await convert('Plan');
    const restore = board('plan').locator('.fk-restore');
    same(await restore.innerText(), 'Restore 1 card', 'the board says one status is waiting');
    const before = await view();
    await restore.click();
    same(await cards('plan', 'direct', 'wip'), ['gone'], 'it comes back as a WIP card, with its old id');
    same(await card('gone').locator('.fk-text').first().innerText(), 'Call Dr J', 'and its title');
    same(await restore.count(), 0, 'nothing is waiting any more');
    same((await topic('plan')).formaKeep, undefined, 'the note keeps nothing now');
    await stable(before, 'restore');
    await page.keyboard.press('Control+z');
    same(await topic('gone'), null, 'one undo takes the card away again');
    same(await board('plan').locator('.fk-restore').count(), 1, 'and it waits again');
  });

  // Kanban 6b: a Note Box becomes one board in place and folds back, statuses kept, its corner where it was.
  for (const zoom of [1, 1.5]) await scenario('a Note Box turns into Kanban and back at ' + zoom, async ({ m, page, board, card, cell, cards, convert, topic, drag, view, stable }) => {
    const text = 'Trip\n- Book flight\n- Pack\n- Visa';
    // A note's first line is its title; the rest is its plain note.
    const trip = { id: 'trip', title: 'Trip', formaNote: true, position: { x: 1800, y: 1000 }, notes: { plain: { content: text.slice(5) } } };
    await m(([items, z]) => { map.addFloating(items); map.look(1800 - 300 / z, 1000 - 250 / z, z); }, [[trip, pin], zoom]);
    const corner = () => m(() => { const r = document.querySelector('g[data-id="trip"] > rect').getBoundingClientRect(); return { x: r.left, y: r.top }; });
    const near = (a, b, name) => ok(Math.hypot(a.x - b.x, a.y - b.y) < 1.5, name + ': top-left corner kept (' + JSON.stringify([a, b]) + ')');
    const mark = page.locator('g[data-id="trip"] [data-forma="note-progress"] text');
    const at0 = await corner();
    let before = await view();
    await convert('note:Trip');
    same(await board('trip').count(), 1, 'the Note Box is a board');
    const ids = ((await topic('trip')).children?.attached ?? []).map(t => t.id);
    same(ids.length, 3, 'one card per list item');
    same(await cards('trip', 'direct', 'backlog'), ids, 'all in Backlog, in the order of the note');
    same((await topic('trip')).formaNote, undefined, 'it is no note any more');
    near(await corner(), at0, 'turn into Kanban');
    await stable(before, 'turn into Kanban');

    before = await view();
    await page.keyboard.press('Control+z');
    same(await board('trip').count(), 0, 'one undo gives the note back');
    same((await topic('trip')).children?.attached, undefined, 'with no Nodes under it');
    near(await corner(), at0, 'undo');
    await page.keyboard.press('Control+y');
    same(await board('trip').count(), 1, 'redo shows the board again');
    near(await corner(), at0, 'redo');
    await stable(before, 'undo and redo');

    await drag(card(ids[0]), cell('trip', 'direct', 'done'));
    same((await topic(ids[0])).formaTask?.status, 'done', 'a card dragged to Done');
    // A card move can change the board's height; the board keeps its top-left corner, now and a moment later.
    for (const delay of [0, 450]) {
      if (delay) await page.waitForTimeout(delay);
      near(await corner(), at0, 'a card dragged to Done, after ' + delay);
    }
    const at1 = await corner();
    before = await view();
    await board('trip').locator('.fk-morebutton').click(); await m(() => map.pick(['Turn into', 'Back to note']));
    same(await board('trip').count(), 0, 'Back to note on the board');
    const note = await topic('trip');
    same(note.children?.attached, undefined, 'the cards fold into the note');
    same(note.formaKeep?.progress, { done: 1, total: 3 }, 'which keeps the Progress it had');
    same(await mark.textContent(), '▦ 1/3', 'and shows it by its corner');
    near(await corner(), at1, 'back to note');
    await stable(before, 'back to note');

    await convert('note:Trip');
    same(await cards('trip', 'direct', 'done'), [ids[0]], 'the same card is Done again, under its own id');
    same(await cards('trip', 'direct', 'backlog'), ids.slice(1), 'the others in Backlog');
    same(await mark.count(), 0, 'a board shows no kept Progress');
    same(await m(() => map.tree()).then(t => t.includes('note:Trip')), false, 'and no note is left beside it');
    near(await corner(), at1, 'turn into Kanban again');
    await page.keyboard.press('Control+z');
    same(await mark.textContent(), '▦ 1/3', 'undo: the note with its mark');
  });

  // Kanban 6c: Split by line in the board's right-click menu, and a status mark by each card line of the note.
  for (const zoom of [1, 1.5]) await scenario('Split by line and the marks of a note at ' + zoom, async ({ m, page, board, card, cell, convert, topic, drag, view, stable, at }) => {
    const text = 'Trip\n- [x] Book flight\n  - Pack bag\n- Visa\nplain line';
    const trip = { id: 'trip', title: 'Trip', formaNote: true, position: { x: 1800, y: 1000 }, notes: { plain: { content: text.slice(5) } } };
    await m(([items, z]) => { map.addFloating(items); map.look(1800 - 300 / z, 1000 - 250 / z, z); }, [[trip, pin], zoom]);
    const corner = () => m(() => { const r = document.querySelector('g[data-id="trip"] > rect').getBoundingClientRect(); return { x: r.left, y: r.top }; });
    const near = (a, b, name) => ok(Math.hypot(a.x - b.x, a.y - b.y) < 1.5, name + ': top-left corner kept (' + JSON.stringify([a, b]) + ')');
    const titles = async () => ((await topic('trip')).children?.attached ?? []).map(t => t.title);
    const menu = async () => {
      const p = await at('Trip');
      await page.mouse.click(p.x, p.y, { button: 'right' });
      return m(() => map.menu());
    };
    const at0 = await corner();
    await convert('note:Trip');
    same(await titles(), ['Book flight', 'Visa'], 'the indent nests');
    // The board's own menu offers Split by line (unticked); a plain board does not.
    ok((await menu()).some(i => i.title === 'Turn into' && i.sub.some(s => s.title === 'Split by line')), 'the board offers Split by line');
    await page.keyboard.press('Escape');
    let before = await view();
    const at1 = await corner();
    await page.mouse.click((await at('Trip')).x, (await at('Trip')).y, { button: 'right' });
    await m(c => map.pick(['Turn into', c]), 'Split by line');
    same(await titles(), ['Book flight', 'Pack bag', 'Visa', 'plain line'], 'every line is a card');
    same((await topic('trip')).children.attached[0].formaTask?.status, 'done', 'Book flight is a card of its own now: its box is Done (split)');
    same(await board('trip').count(), 1, 'it is still one board');
    same((await topic('trip')).formaKanban?.split, true, 'the choice is in the file');
    near(await corner(), at1, 'split');
    await stable(before, 'split');
    await page.keyboard.press('Control+z');
    same(await titles(), ['Book flight', 'Visa'], 'one undo reads it as before');
    await page.keyboard.press('Control+y');
    same(await titles(), ['Book flight', 'Pack bag', 'Visa', 'plain line'], 'redo');
    same((await topic('trip')).children.attached[0].formaTask?.status, 'done', 'redo keeps Done');
    // Back to note: the text is the same, and a mark stands by each card line.
    await board('trip').locator('.fk-morebutton').click(); await m(() => map.pick(['Turn into', 'Back to note']));
    same(await board('trip').count(), 0, 'Back to note');
    const note = await topic('trip');
    same([note.title, note.notes.plain.content].join('\n'), text, 'the text is as it was');
    const marks = page.locator('g[data-id="trip"] [data-forma="line-mark"]');
    await page.waitForTimeout(100);
    same(await marks.evaluateAll(els => els.map(el => el.dataset.status)), ['done', 'backlog', 'backlog', 'backlog'], 'a mark by each card line, with its status');
    const rect = await page.locator('g[data-id="trip"] > rect').first().boundingBox();
    const spots = await marks.evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
    ok(spots.every(p => p.x > rect.x && p.x < rect.x + 8 * zoom + 1), 'the marks sit in the left margin of the note: ' + JSON.stringify([rect, spots]));
    ok(spots.every((p, i) => p.y > rect.y && p.y < rect.y + rect.height && (i === 0 || p.y > spots[i - 1].y + 5)), 'one under the other, inside the note');
    // Turning the board on again reads the note by line (the choice belongs to the note).
    await convert('note:Trip');
    same(await titles(), ['Book flight', 'Pack bag', 'Visa', 'plain line'], 'Turn into Kanban again is split too');
    same((await topic('trip')).children.attached[0].formaTask?.status, 'done', 'and Book flight is Done');
  });

  for (const zoom of [1, 1.5]) for (const far of [false, true]) {
    await scenario('viewport ' + zoom + (far ? ' far' : ' near'), async ctx => {
      const { m, page, card, cell, convert, topic, drag, view, stable } = ctx;
      // Near: a branch of the central map on screen. Far: a floating map with the central Node off screen.
      await m(([p, ref, z, far]) => {
        if (!far) ref.position = { x: -70, y: 330 };
        map.addFloating([p, ref]);
        map.look(far ? 1800 - 560 / z : -150, far ? 1000 - 330 / z : -200, z);
      }, [project, pin, zoom, far]);
      const scope = far ? 'project' : 'a';
      const row = far ? 'review' : 'direct';
      const first = far ? 'read' : 'a1';
      if (!far) await m(() => map.legacyBoard('a'));
      await convert(far ? 'Research Project' : 'A');
      const step = async (name, act, changed) => {
        const before = await view();
        await act();
        ok(await changed(), name + ': the change happened');
        await stable(before, name);
        const done = await view();
        await page.keyboard.press('Control+z');
        ok(!await changed(), name + ': undone');
        await stable(done, name + ' undo');
        await page.keyboard.press('Control+y');
        ok(await changed(), name + ': redone');
        await stable(done, name + ' redo');
      };
      const count = async () => ((await topic(far ? 'review' : 'a')).children?.attached ?? []).length;
      const size = await count();
      await step('add', async () => {
        await cell(scope, row, 'wip').getByRole('button', { name: /Add card/ }).click();
        await page.keyboard.insertText('Added\nwith a second line');
        await page.keyboard.press('Escape');
      }, async () => await count() === size + 1);
      await step('edit', async () => {
        await card(first).dblclick();
        await page.keyboard.press('Control+End');
        await page.keyboard.insertText(' and a much longer title that wraps onto more lines of the card');
        await page.keyboard.press('Escape');
      }, async () => (await topic(first)).title.includes('much longer'));
      await step('status', () => drag(card(first), cell(scope, row, 'done')),
        async () => (await topic(first)).formaTask?.status === 'done');
      // A floating board keeps its top-left corner when a card drag changes its height (it did not once).
      if (far) await step('lane', async () => {
        const corner = async () => { const r = await page.locator('[data-local-board="project"]').boundingBox(); return [r.x, r.y]; };
        const home = await corner();
        await drag(card(first), cell(scope, 'write', 'backlog'));
        for (const delay of [0, 450]) {
          if (delay) await page.waitForTimeout(delay);
          const now = await corner();
          ok(Math.hypot(now[0] - home[0], now[1] - home[1]) < 1, 'the board corner stays after a card drag at ' + delay + ' (' + home + ' to ' + now + ')');
        }
      }, async () => (await topic('write')).children.attached.some(t => t.id === first));
      await step('delete', async () => {
        await card(first).click();
        await page.keyboard.press('Delete');
      }, async () => await topic(first) === null);
    });
  }
  await scenario('display choices are kept in the file and each is one undo step', async ({ m, page, board, cell, cards, convert, topic, view, stable }) => {
    await seed(m);
    await m(t => { map.graft('project', t); }, { id: 'lit', title: 'Papers', formaTask: { kind: 'reference' } });
    await convert('Research Project');
    const b = board('project');
    const button = name => b.getByRole('button', { name, exact: true });
    const before = await view();
    same((await topic('project')).formaKanban, { open: true }, 'a board writes only that it is open');
    await disp(b);
    await button('Top bar').click();
    await button('None').click();
    await button('Hide').click();
    same((await topic('project')).formaKanban, { open: true, grouping: 'none', style: 'top', hideReference: true }, 'every choice is in the file');
    await stable(before, 'display choices');
    await m(() => map.undo());
    same((await topic('project')).formaKanban.hideReference, undefined, 'one undo takes one choice back');
    same((await topic('project')).formaKanban.grouping, 'none', 'and no more');
    await m(() => map.undo());
    await m(() => map.undo());
    same((await topic('project')).formaKanban, { open: true }, 'three undos are back to the defaults');
    await m(() => map.undo());
    same(await page.locator('[data-local-board]').count(), 0, 'undoing the open step closes the board');
    await m(() => map.redo());
    same(await page.locator('[data-local-board]').count(), 1, 'redo opens it again');
    await disp(b);
    await button('Top bar').click();
    await b.getByRole('button', { name: 'Fold Literature Review' }).click();
    same((await topic('project')).formaKanban.folded, ['review'], 'a folded lane is in the file');
    await m(() => map.timeOpen());
    same(await board('project').locator('[data-row="review"] [data-column]').count(), 0, 'and stays folded after a reopen');
    await disp(b);
    same(await button('None').getAttribute('aria-pressed'), 'false', 'with Lanes Auto, as it was left');
  });

  await scenario('lane titles drag to a new order', async ({ m, page, board, convert, topic, children, drag }) => {
    await seed(m);
    await convert('Research Project');
    same(await children('project'), ['Literature Review', 'Writing', 'Contact Dr J'], 'the map order to begin with');
    const lane = id => board('project').locator('[data-lane-title="' + id + '"]');
    const box = await lane('review').boundingBox();
    const to = await lane('write').boundingBox();
    // Drop on the lower half of Writing: Literature Review goes after it.
    await page.mouse.move(box.x + 8, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(to.x + 8, to.y + to.height - 4, { steps: 12 });
    same(await page.locator('.fk-lane-target').count(), 1, 'the row it would go next to is marked');
    await page.mouse.up();
    same(await children('project'), ['Writing', 'Literature Review', 'Contact Dr J'], 'the map order follows');
    same(await page.locator('[data-local-board] [data-row]').evaluateAll(rows => rows.map(r => r.dataset.row)), ['write', 'review', 'direct'], 'and so do the rows');
    await m(() => map.undo());
    same(await children('project'), ['Literature Review', 'Writing', 'Contact Dr J'], 'one undo puts it back');
    await page.mouse.move(box.x + 8, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(to.x + 8, to.y + to.height - 4, { steps: 12 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    same(await children('project'), ['Literature Review', 'Writing', 'Contact Dr J'], 'Escape drops nothing');
  });

  await scenario('Make lane and Show as card change only the display', async ({ m, page, board, card, cards, convert, topic, children }) => {
    await seed(m);
    await convert('Research Project');
    const tree = async () => JSON.stringify((await topic('project')).children);
    const names = ['Literature Review', 'Writing', 'Contact Dr J'];
    const menuTitles = async () => (await m(() => map.menu())).filter(i => i !== '---').map(i => i.title);
    // A card with no subtasks becomes a lane.
    await card('contact').click({ button: 'right' });
    ok((await menuTitles()).includes('Make lane'), 'a card offers Make lane');
    await m(() => map.pick(['Make lane']));
    same(await board('project').locator('[data-lane-title="contact"]').count(), 1, 'it is a lane now');
    same(await children('project'), names, 'the map is not touched');
    same((await topic('contact')).formaTask, { lane: true }, 'the choice is in the file');
    // A lane shows as a card, with its subtasks inside.
    await board('project').locator('[data-lane-title="write"]').click({ button: 'right' });
    ok((await menuTitles()).includes('Show as card'), 'a lane offers Show as card');
    await m(() => map.pick(['Show as card']));
    same(await board('project').locator('[data-lane-title="write"]').count(), 0, 'it is no lane now');
    same(await card('write').count(), 1, 'but a card in Direct tasks');
    same((await topic('write')).formaTask, { lane: false }, 'and the file says so');
    same(await children('project'), names, 'the map is still the same');
    await m(() => map.timeOpen());
    same(await board('project').locator('[data-lane-title="contact"]').count(), 1, 'a reopened file keeps both choices');
    same(await card('write').count(), 1, 'also the card');
    await board('project').locator('.fk-name').click({ button: 'right' }).catch(() => {});
    await m(() => map.closeMenu());
    await card('write').click({ button: 'right' });
    await m(() => map.pick(['Make lane']));
    same(await card('write').count(), 0, 'Make lane puts Writing back as a lane');
    same((await topic('write')).formaTask, undefined, 'and leaves no field behind, since that is the rule');
  });

  await scenario('card display: fields, compact, folded done subtasks, two-line titles, + always there', async ({ m, page, board, card, cell, cards, convert, topic, view, stable }) => {
    await seed(m);
    const long = 'A very long card title that keeps going and going so that it needs far more than two lines in a narrow column of the board';
    await m(t => { map.graft('project', t); }, { id: 'long', title: long, notes: { plain: { content: 'Some words under the title' } } });
    await convert('Research Project');
    const sub = id => page.locator('[data-sub="' + id + '"]');
    const panel = board('project').locator('.fk-display');
    const pick = name => panel.getByRole('button', { name, exact: true });
    const before = await view();

    // Done subtasks fold into one line under their parent. The line is in the file per parent.
    same(await sub('scopus').count(), 0, 'a done subtask is folded by default');
    same(await sub('psyc').count(), 1, 'an open subtask stays listed');
    const fold = card('search').locator('.fk-donefold');
    same((await fold.innerText()).trim().replace(/^[▸▾]\s*/, ''), '1 done', 'the folded line says how many are done');
    same(await fold.getAttribute('aria-expanded'), 'false', 'and it is closed');
    await fold.click();
    same(await sub('scopus').count(), 1, 'a click on the line lists the done subtasks');
    same((await topic('project')).formaKanban.doneOpen, ['search'], 'the open line is saved in the file, per parent');
    await stable(before, 'unfold done');
    await m(() => map.timeOpen());
    same(await sub('scopus').count(), 1, 'it stays open after the file is reopened');
    before.splice(0, before.length, ...await view());
    await card('search').locator('.fk-donefold').click();
    same(await sub('scopus').count(), 0, 'a second click folds it again');
    same((await topic('project')).formaKanban.doneOpen, undefined, 'and the file is back to the default');
    const corner = async () => { const r = await board('project').boundingBox(); return [r.x, r.y]; };
    const home = await corner();
    await sub('psyc').locator('.fk-tick').click();
    same(await sub('psyc').count(), 0, 'a subtask just ticked moves into the done line');
    for (const delay of [0, 450]) {
      if (delay) await page.waitForTimeout(delay);
      const now = await corner();
      ok(Math.hypot(now[0] - home[0], now[1] - home[1]) < 1, 'a tick that shortens the board keeps its corner at ' + delay + ' (' + home + ' to ' + now + ')');
    }
    same((await card('search').locator('.fk-donefold').innerText()).trim().replace(/^[▸▾]\s*/, ''), '2 done', 'which counts it');
    await page.keyboard.press('Control+z');
    same(await sub('psyc').count(), 1, 'undo brings it back');

    // A title is at most two lines; the whole text is in the hover.
    const text = card('long').locator('.fk-text').first();
    const rows = el => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
    const lines = await text.evaluate(rows);
    same(lines, 2, 'a long title takes two lines');
    same(await text.getAttribute('title'), long, 'the hover shows the whole title');
    same(await board('project').locator('.fk-preview').count() > 0, true, 'the note preview shows by default');

    // The + is on every cell at all times, not only on hover.
    const adds = await board('project').locator('.fk-add').evaluateAll(els => els.map(el => {
      const c = getComputedStyle(el);
      return el.offsetWidth > 20 && el.offsetHeight > 12 && c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) >= 0.4;
    }));
    same(adds, adds.map(() => true), 'every cell shows its +');
    ok(adds.length >= 9, 'there is a + in every cell');

    // Display: which fields a card shows, and compact cards. Each choice is one undo step and is saved.
    same(await panel.count(), 0, 'the panel is closed until asked for');
    await board('project').getByRole('button', { name: 'Display', exact: true }).click();
    same(await panel.count(), 1, 'Display opens the choices');
    await pick('Note').click();
    same(await board('project').locator('.fk-preview').count(), 0, 'Note off hides the note preview');
    same((await topic('project')).formaKanban.hidden, ['note'], 'only what is off is saved');
    await pick('Progress').click();
    same(await board('project').locator('.fk-task .fk-progress').count(), 0, 'Progress off hides the 1/2 counts on cards');
    await pick('Progress').click();
    await pick('Note').click();
    same((await topic('project')).formaKanban.hidden, undefined, 'the defaults leave nothing in the file');
    if (process.env.SMOKE_DISPLAY_SHOT) await page.screenshot({ path: process.env.SMOKE_DISPLAY_SHOT });
    await pick('Compact').click();
    if (process.env.SMOKE_DISPLAY_SHOT) await page.screenshot({ path: process.env.SMOKE_DISPLAY_SHOT.replace('.png', '-compact.png') });
    same((await topic('project')).formaKanban.compact, true, 'Compact is saved');
    same(await board('project').locator('[data-sub]').count(), 0, 'compact cards have no subtask list');
    same(await board('project').locator('.fk-preview').count(), 0, 'and no note preview');
    ok((await board('project').locator('.fk-task .fk-progress').count()) > 0, 'but keep the Progress');
    const one = await text.evaluate(rows);
    same(one, 1, 'a compact title takes one line');
    same(await text.getAttribute('title'), long, 'with the whole title in the hover');
    await pick('Normal').click();
    await pick('Show').click();
    same((await topic('project')).formaKanban.showDone, true, 'Show done subtasks is saved');
    same(await sub('scopus').count(), 1, 'done subtasks are listed again, in place');
    same(await card('search').locator('.fk-donefold').count(), 0, 'with no done line');
    await stable(before, 'display choices');
  });

  await scenario('arrows and dots sit top left, level with the first line of the text', async ({ m, page, board, convert }) => {
    await seed(m);
    const words = 'what are the expenses and incomes that I can make payment for each month';
    await m(t => { map.graft('project', t); }, { id: 'lanewide', title: 'A lane with a long name that has to wrap over several lines', children: { attached: [
      { id: 'wide', title: words, children: { attached: [
        { id: 'wide1', title: words, children: { attached: [{ id: 'wide11', title: 'x' }] } }, { id: 'wide2', title: 'y' },
      ] } },
      { id: 'lw1', title: 'z' },
    ] } });
    await convert('Research Project');
    // First line of an element's text, in screen px, and the middle of a control.
    const probe = (scope, sel, textSel) => page.locator(scope).evaluate((root, [sel, textSel]) => {
      const control = root.querySelector(sel), text = root.querySelector(textSel);
      const range = document.createRange();
      range.selectNodeContents(text);
      const first = range.getClientRects()[0], c = control.getBoundingClientRect(), t = text.getBoundingClientRect();
      return { middle: (c.top + c.bottom) / 2, top: first.top, bottom: first.bottom, controlRight: c.right, textLeft: t.left };
    }, [sel, textSel]);
    const level = (p, label) => {
      ok(p.middle >= p.top - 1 && p.middle <= p.bottom + 1, label + ': level with the first line (' + JSON.stringify(p) + ')');
      ok(p.controlRight <= p.textLeft + 1, label + ': before the text, not above it');
    };
    level(await probe('[data-task="wide"] > .fk-line', 'button', '.fk-text'), 'card arrow');
    level(await probe('[data-sub="wide1"] > .fk-line', 'button', '.fk-text'), 'subtask arrow');
    level(await probe('[data-sub="wide1"] > .fk-line', '.fk-dot', '.fk-text'), 'subtask dot');
    level(await probe('[data-row="lanewide"] .fk-lane', '.fk-dot', '.fk-lanename'), 'lane dot');
    const b = board('project');
    if (process.env.SMOKE_ALIGN_SHOT) await page.screenshot({ path: process.env.SMOKE_ALIGN_SHOT });
    await disp(b);
    await b.getByRole('button', { name: 'Top bar', exact: true }).click();
    level(await probe('[data-row="lanewide"] .fk-lane', '.fk-fold', '.fk-lanename'), 'lane fold arrow, top bar');
    level(await probe('[data-row="lanewide"] .fk-lane', '.fk-dot', '.fk-lanename'), 'lane dot, top bar');
    const align = await page.locator('[data-task="wide"] .fk-text').first().evaluate(el => getComputedStyle(el).textAlign);
    ok(align === 'left' || align === 'start', 'text is left aligned, not justified (' + align + ')');
  });

  await scenario('drag the corner to resize the whole board', async ({ m, page, board, card, convert, topic, view, stable }) => {
    await seed(m);
    await convert('Research Project');
    const b = board('project');
    const size = () => b.evaluate(el => [el.offsetWidth, el.offsetHeight, parseFloat(getComputedStyle(el.querySelector('.fk-grid')).gridTemplateColumns.split(' ')[0])]);
    const [w0, h0, lane0] = await size();
    const before = await view();
    same(await b.locator('.fk-resize').count(), 1, 'the board has a handle in its corner');
    const handle = async () => { await b.hover(); const r = await b.locator('.fk-resize').boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const zoom = (await b.evaluate(el => el.getBoundingClientRect().width / el.offsetWidth));
    let h = await handle();
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x + 90 * zoom, h.y + 70 * zoom, { steps: 6 });
    await page.mouse.up();
    let [w1, h1, lane1] = await size();
    ok(Math.abs(w1 - (w0 + 90)) <= 2, 'the board is wider by what the mouse moved (' + w0 + ' -> ' + w1 + ')');
    ok(Math.abs(h1 - (h0 + 70)) <= 2, 'and taller by it (' + h0 + ' -> ' + h1 + ')');
    ok(lane1 > lane0 + 5 && Math.abs(lane1 / lane0 - w1 / w0) < 0.03, 'the lane column grows in proportion (' + lane0 + ' -> ' + lane1 + ')');
    same([(await topic('project')).formaKanban.width, (await topic('project')).formaKanban.height], [w1, h1], 'the size is saved in the file');
    await stable(before, 'board resize');
    // The click after a drag is an ordinary click, not swallowed by the drag.
    await card('read').click();
    same(await m(() => map.selected()), ['Read papers'], 'the first click after a resize selects the card');
    await m(() => map.undo());
    same((await size()).slice(0, 2), [w0, h0], 'one undo is back to the automatic size');
    await m(() => map.redo());
    same((await size()).slice(0, 2), [w1, h1], 'and redo brings the size back');
    await m(() => map.timeOpen());
    same((await size()).slice(0, 2), [w1, h1], 'it stays that size after a reopen');
    // Smaller than the cards need: width stops at the minimum, height at what the content needs.
    h = await handle();
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x - 1500 * zoom, h.y - 1500 * zoom, { steps: 6 });
    await page.mouse.up();
    [w1, h1] = await size();
    ok(w1 >= 420 && w1 <= 424, 'the board stops at its least width (' + w1 + ')');
    same((await topic('project')).formaKanban.height, undefined, 'dragged up to its content, the height is automatic again');
    // Escape puts it back.
    h = await handle();
    const keep = await size();
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x + 100 * zoom, h.y + 100 * zoom, { steps: 4 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    same(await size(), keep, 'Escape during the drag leaves the size as it was');
    // A double click on the handle is automatic size.
    h = await handle();
    await page.mouse.dblclick(h.x, h.y);
    same((await topic('project')).formaKanban, { open: true }, 'a double click on the handle is automatic size');
    same((await size()).slice(0, 2), [w0, h0], 'and the board is as it was at first');
  });

  for (const zoom of [1, 1.5]) await scenario('drag an edge to resize the board at ' + zoom, async ({ m, page, board, card, convert, topic, view, stable }) => {
    await seed(m, [1800 - 450 / zoom, 1000 - 330 / zoom, zoom]);
    await convert('Research Project');
    const b = board('project');
    const size = () => b.evaluate(el => [el.offsetWidth, el.offsetHeight]);
    const scale = (await b.evaluate(el => el.getBoundingClientRect().width / el.offsetWidth));
    const [w0, h0] = await size();
    const before = await view();
    const box = async () => { await b.hover(); return b.boundingBox(); };
    // A grab 3 screen px inside the edge, in the middle of the other side: where an edge is.
    const grab = async (side, dx, dy) => {
      const r = await box();
      const at = side === 'right' ? { x: r.x + r.width - 3, y: r.y + r.height / 2 } : { x: r.x + r.width / 2, y: r.y + r.height - 3 };
      const cursor = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [at.x, at.y]);
      same(cursor, side === 'right' ? 'ew-resize' : 'ns-resize', 'the ' + side + ' edge shows its cursor');
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + dx * scale, at.y + dy * scale, { steps: 6 });
      await page.mouse.up();
    };
    await grab('right', 60, 40);
    let [w1, h1] = await size();
    ok(Math.abs(w1 - (w0 + 60)) <= 2, 'the right edge makes the board wider by what the mouse moved (' + w0 + ' -> ' + w1 + ')');
    same(h1, h0, 'and not taller, whatever the mouse did sideways');
    same([(await topic('project')).formaKanban.width, (await topic('project')).formaKanban.height], [w1, undefined], 'only the width is saved');
    await grab('bottom', 60, 50);
    const [w2, h2] = await size();
    ok(Math.abs(h2 - (h1 + 50)) <= 2, 'the bottom edge makes it taller by what the mouse moved (' + h1 + ' -> ' + h2 + ')');
    same(w2, w1, 'and not wider');
    same([(await topic('project')).formaKanban.width, (await topic('project')).formaKanban.height], [w2, h2], 'both are saved');
    await stable(before, 'board edge resize');
    await m(() => map.undo());
    same(await size(), [w1, h1], 'one undo takes back the last edge drag');
    await m(() => map.undo());
    same(await size(), [w0, h0], 'and one more the first');
    // A card near the right edge is still a card: the edge is a thin strip.
    await card('contact').click();
    same(await m(() => map.selected()), ['Contact Dr J'], 'a card is still selected by a click');
  });

  for (const zoom of [1, 1.5]) await scenario('drag the title bar to move the board at ' + zoom, async ({ m, page, board, convert, topic, view, stable }) => {
    await seed(m, [1800 - 620 / zoom, 1000 - 380 / zoom, zoom]);
    await convert('Research Project');
    const b = board('project');
    const scale = (await b.evaluate(el => el.getBoundingClientRect().width / el.offsetWidth));
    const corner = async () => { const r = await b.boundingBox(); return [r.x, r.y, r.width, r.height]; };
    const home = await corner();
    const at0 = (await topic('project')).position;
    const bar = await b.locator('.fk-name').boundingBox();
    const from = { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 120, from.y + 80, { steps: 8 });
    await page.mouse.up();
    const now = await corner();
    ok(Math.hypot(now[0] - home[0] - 120, now[1] - home[1] - 80) <= 2, 'the board is where the mouse put it (' + home + ' to ' + now + ')');
    same(now.slice(2), home.slice(2), 'and is the same size');
    const at1 = (await topic('project')).position;
    ok(Math.abs(at1.x - at0.x - 120 / scale) <= 2 && Math.abs(at1.y - at0.y - 80 / scale) <= 2, 'the new position is saved (' + JSON.stringify(at0) + ' to ' + JSON.stringify(at1) + ')');
    same(await m(() => map.selected()), ['Research Project'], 'the board is selected');
    same((await topic('project')).formaKanban.open, true, 'and still a board');
    await m(() => map.undo());
    same(await corner(), home, 'one undo puts it back');
    await m(() => map.redo());
    ok(Math.abs((await corner())[0] - home[0] - 120) <= 2, 'and redo moves it again');
    // A press on a button is still the button's, and a click on the bar is no move.
    const mid = (await topic('project')).position;
    await b.getByRole('button', { name: 'Display', exact: true }).click();
    same((await topic('project')).position, mid, 'a button does not move the board');
    await b.locator('.fk-name').click();
    same((await topic('project')).position, mid, 'a click on the bar does not move it');
  });

  await scenario('the title bar of the central Node\'s board moves nothing, and a board in a branch moves like a Node', async ({ m, page, board, convert, topic }) => {
    const bar = async scope => {
      const r = await board(scope).locator('.fk-name').boundingBox();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    const tree = async () => JSON.parse(await m(() => map.current()))[0].rootTopic;
    const slide = async (from, dx, dy) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
      await page.mouse.up();
    };
    // A board in a branch: let go on empty space and it floats there, as any Node does.
    await convert('A');
    // The view is put 80 px lower first: a board at the very top of a fitted map is under the format bar at the top of the space.
    await m(() => { const v = map.viewport(); map.look(-v.tx / v.scale, -(v.ty + 80) / v.scale, v.scale); });
    const a0 = await board('a').boundingBox();
    await slide(await bar('a'), 40, 300);
    const root = await tree();
    same((root.children.attached ?? []).map(t => t.id), ['b'], 'a board in a branch lifted by its title bar leaves the branch like any Node');
    same((root.children.detached ?? []).some(t => t.id === 'a' && t.position), true, 'and floats where it was let go');
    same((await topic('a')).formaKanban.open, true, 'still a board');
    await m(() => map.undo());
    same((await tree()).children.attached.map(t => t.id), ['a', 'b'], 'one undo puts it back in its branch');
    // The central Node's board stays where it is: nothing lifts it.
    await convert('Central');
    const before = JSON.stringify(await tree());
    await slide(await bar('root'), 120, 80);
    same(JSON.stringify(await tree()), before, 'the central Node stays put');
    same((await topic('root')).formaKanban.open, true, 'and stays a board');
    same(await m(() => map.selected()), ['Central'], 'and selected');
  });

  await scenario('board header: name, Display and More; Lanes and Lane style are named rows in Display', async ({ m, board, convert }) => {
    await seed(m);
    await convert('Research Project');
    const b = board('project');
    same(await b.locator('.fk-bar button').evaluateAll(es => es.map(e => e.getAttribute('aria-label'))), ['Display', 'More'], 'the header has the name, Display and More: no unnamed switches');
    same(await b.locator('.fk-bar .fk-modes').count(), 0, 'and no groups of switches');
    same(await b.locator('.fk-choicename').count(), 0, 'the rows are not drawn until Display opens');
    await disp(b);
    const names = await b.locator('.fk-choicename').allTextContents();
    same(names.slice(0, 2), ['Lanes', 'Lane style'], 'Display starts with Lanes and Lane style, each with its name');
    same(await b.locator('.fk-display [aria-label="Lanes"] button').allTextContents(), ['Auto', 'All', 'None'], 'Lanes: Auto, All, None');
    same(await b.locator('.fk-display [aria-label="Lane style"] button').allTextContents(), ['Left column', 'Top bar'], 'Lane style: Left column, Top bar');
    await b.locator('.fk-morebutton').click();
    same((await m(() => map.menu())).some(i => i.title === 'Turn into' && i.sub.some(x => x.title === 'Turn into Mind Map')), true, 'More opens the board\'s menu: Turn into Mind Map is in it');
    await m(() => map.closeMenu());
  });

  await scenario('Lanes All: a new board has a lane for every Node under it', async ({ m, page, board, card, cards, convert, topic, children, view, stable }) => {
    await seed(m, [1200, 600, 1], { ...project, formaKanban: null });
    const before = await view();
    await convert('Research Project');
    same((await topic('project')).formaKanban, { open: true, grouping: 'all', style: 'top' }, 'a new board is saved with Lanes All');
    const lanes = () => board('project').locator('[data-row]').evaluateAll(els => els.map(el => el.dataset.row));
    same(await lanes(), ['review', 'write', 'contact'], 'every Node under the board is a lane, in map order, with no Direct tasks row');
    same(await board('project').locator('[data-row="contact"] [data-task]').count(), 0, 'a Node with no tasks is an empty lane');
    same(await board('project').locator('[data-row="contact"] .fk-lanename').innerText(), 'Contact Dr J', 'with its name');
    same(await cards('project', 'review', 'backlog'), ['read'], 'the cards of a lane are its own tasks');
    await stable(before, 'lanes all');
    const b = board('project');
    const mode = name => b.getByRole('button', { name, exact: true });
    await disp(b);
    same(await mode('All').getAttribute('aria-pressed'), 'true', 'All is the chosen Lanes');
    await mode('Auto').click();
    same(await lanes(), ['review', 'write', 'direct'], 'Auto: only a Node with tasks is a lane; the others are cards in Direct tasks');
    same((await topic('project')).formaKanban, { open: true, style: 'top' }, 'Auto is the unwritten default');
    // A board that is closed and opened again keeps its Lanes: Auto stays Auto, it does not become a new board.
    await b.locator('.fk-morebutton').click(); await m(() => map.pick(['Turn into', 'Turn into Mind Map']));
    same(await page.locator('[data-local-board]').count(), 0, 'Mind Map closes the board');
    await convert('Research Project');
    same(await lanes(), ['review', 'write', 'direct'], 'opened again it is still Auto');
    await m(() => map.undo());
    await m(() => map.undo());
    await m(() => map.undo());
    same(await lanes(), ['review', 'write', 'contact'], 'undo steps are back to All');
    await b.locator('[data-row="contact"] .fk-lane').click({ button: 'right' });
    await m(() => map.pick(['Show as card']));
    same(await lanes(), ['review', 'write', 'direct'], 'Show as card still works under All');
    same((await topic('contact')).formaTask, { lane: false }, 'and is the one case that writes the flag');
  });

  // Drag a card out of the board and let go on the map: a plain floating Node there (owner's answer 2026-12-14).
  for (const zoom of [1, 1.5]) await scenario('drag a card out to the map at ' + zoom, async ({ m, page, board, card, cell, cards, convert, topic, drag, view, stable }) => {
    await seed(m, [1800 - 450 / zoom, 1000 - 330 / zoom, zoom]);
    await convert('Research Project');
    const box = async () => { const b = await board('project').boundingBox(); return { x: b.x, y: b.y }; };
    const near = (a, b, name, d = 1.5) => ok(Math.hypot(a.x - b.x, a.y - b.y) < d, name + ' (' + JSON.stringify([a, b]) + ')');
    const floating = async () => (JSON.parse(await m(() => map.current()))[0].rootTopic.children?.detached ?? []).map(t => t.id);
    const b0 = await board('project').boundingBox();
    // Below the board, on the empty map.
    const spot = { x: Math.max(b0.x, 0) + 80, y: b0.y + b0.height + 70 };
    const corner = await box();

    // Let go inside the board but on no cell (its title bar): nothing changes.
    const header = await board('project').locator('.fk-name').boundingBox();
    await drag(card('criteria'), { x: header.x + 20, y: header.y + header.height / 2 });
    same(await cards('project', 'review', 'done'), ['criteria'], 'a drop on the title bar changes nothing');

    let before = await view();
    let outside = null;
    await drag(card('criteria'), spot, async () => {
      outside = await page.locator('.fk-ghost.fk-ghost-out').count();
      await page.mouse.up();
    });
    same(outside, 1, 'over the map the carried card shows it will become a Node');
    same(await card('criteria').count(), 0, 'the card leaves the board');
    ok((await floating()).includes('criteria'), 'it is a floating Node of the map');
    same((await topic('criteria')).formaTask?.status, 'done', 'with its status');
    same((await topic('criteria')).title, 'Define criteria', 'and its title');
    const r = await m(() => map.rect('Define criteria'));
    near({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }, spot, 'centred where it was let go', 2);
    same(await m(() => map.selected()), ['Define criteria'], 'and selected');
    near(await box(), corner, 'the board keeps its top-left corner');
    await stable(before, 'drag out');

    before = await view();
    await page.keyboard.press('Control+z');
    same(await cards('project', 'review', 'done'), ['criteria'], 'one undo puts the card back');
    ok(!(await floating()).includes('criteria'), 'and no Node is left on the map');
    await page.keyboard.press('Control+y');
    same(await card('criteria').count(), 0, 'redo takes it out again');
    ok((await floating()).includes('criteria'));
    await stable(before, 'undo and redo');

    // Let go over an icon that is not the map's own picture (a toolbar button): the card stays.
    const icon = await m(() => {
      const b = [...document.querySelectorAll('button[data-icon]')].find(x => x.getBoundingClientRect().width > 0);
      if (!b) return null;
      b.insertAdjacentHTML('beforeend', '<svg width="16" height="16" class="smoke-icon"><rect width="16" height="16"/></svg>');
      const r = b.querySelector('.smoke-icon').getBoundingClientRect();
      return { x: r.left + 8, y: r.top + 8 };
    });
    ok(icon !== null, 'a toolbar button to drop on');
    if (icon) {
      const was = await cards('project', 'review', 'backlog');
      ok(was.includes('read'), 'Read papers is a card in Backlog');
      await drag(card('read'), icon);
      same(await cards('project', 'review', 'backlog'), was, 'a drop on a toolbar icon leaves the card on the board');
    }

    // Let go on a Node of the map: the card becomes its last child, like a map drag.
    // Define criteria is a Node on the map now, where it was let go.
    await drag(card('read'), spot);
    same(await card('read').count(), 0, 'dropped on a Node it leaves the board');
    same(((await topic('criteria')).children?.attached ?? []).map(t => t.id), ['read'], 'and is that Node\'s last child');
    same((await topic('read')).position, undefined, 'with no place of its own');
  });

  // Drag a lane out of its board and let go on the map: a board of its own (owner's answer 2026-12-15).
  for (const zoom of [1, 1.5]) await scenario('drag a lane out to the map at ' + zoom, async ({ m, page, board, card, cards, convert, topic, drag, view, stable }) => {
    await seed(m, [1800 - 620 / zoom, 1000 - 330 / zoom, zoom]);
    await convert('Research Project');
    const box = async () => { const b = await board('project').boundingBox(); return { x: b.x, y: b.y }; };
    const near = (a, b, name, d = 2) => ok(Math.hypot(a.x - b.x, a.y - b.y) < d, name + ' (' + JSON.stringify([a, b]) + ')');
    const floating = async () => (JSON.parse(await m(() => map.current()))[0].rootTopic.children?.detached ?? []).map(t => t.id);
    const lane = id => board('project').locator('[data-lane-title="' + id + '"]');
    const b0 = await board('project').boundingBox();
    const spot = { x: Math.max(b0.x, 0) + 80, y: Math.min(b0.y + b0.height + 90, 760) };
    const corner = await box();

    // Let go inside the board but on the title bar: nothing changes.
    const header = await board('project').locator('.fk-name').boundingBox();
    await drag(lane('review'), { x: header.x + 20, y: header.y + header.height / 2 });
    same(await lane('review').count(), 1, 'a drop on the title bar changes nothing');

    const before = await view();
    let outside = null;
    await drag(lane('review'), spot, async () => {
      outside = await page.locator('.fk-ghost.fk-ghost-out').count();
      await page.mouse.up();
    });
    same(outside, 1, 'over the map the carried lane shows it will become a Node');
    same(await lane('review').count(), 0, 'the lane leaves the board');
    ok((await floating()).includes('review'), 'it is a floating Node of the map');
    same((await topic('review')).formaKanban?.open, true, 'shown as a board');
    same((await topic('review')).formaKanban?.grouping, 'none', 'with no lanes: its cards stay cards');
    same(await page.locator('[data-local-board="review"]').count(), 1, 'the board is on the map');
    same(await page.locator('[data-local-board="review"] [data-task="search"]').count(), 1, 'with its cards');
    near(await box(), corner, 'the board it left keeps its top-left corner');
    await stable(before, 'lane out');

    await page.keyboard.press('Control+z');
    same(await lane('review').count(), 1, 'one undo puts the lane back');
    same(await page.locator('[data-local-board="review"]').count(), 0, 'and no board is left on the map');
    ok(!(await floating()).includes('review'));
    await page.keyboard.press('Control+y');
    same(await lane('review').count(), 0, 'redo takes it out again');
    ok((await floating()).includes('review'));
  });

  // Drag a board back into a board (owner's answers 2026-12-15): on the lane column it is a new lane, in a cell one card.
  // (At 1.5 the board made from the lane lands below the screen: 0.8 checks the scale instead.)
  for (const zoom of [1, 0.8]) await scenario('drag a board back in at ' + zoom, async ({ m, page, board, card, cell, cards, convert, topic, drag, view, stable }) => {
    await seed(m, [1800 - 620 / zoom, 1000 - 330 / zoom, zoom]);
    await convert('Research Project');
    const box = async () => { const b = await board('project').boundingBox(); return { x: b.x, y: b.y }; };
    const near = (a, b, name, d = 2) => ok(Math.hypot(a.x - b.x, a.y - b.y) < d, name + ' (' + JSON.stringify([a, b]) + ')');
    const lane = id => board('project').locator('[data-lane-title="' + id + '"]');
    const lanes = () => board('project').locator('[data-lane-title]').evaluateAll(els => els.map(el => el.dataset.laneTitle));
    // A board is carried by its title bar, as a Node is.
    const nodeAt = async () => { const r = await page.locator('[data-local-board="review"] .fk-name').boundingBox(); return { x: Math.max(r.x + r.width / 2, 80), y: r.y + r.height / 2 }; };
    const b0 = await board('project').boundingBox();
    await drag(lane('review'), { x: Math.max(b0.x, 0) + 80, y: Math.min(b0.y + b0.height + 90, 760) });
    same(await lanes(), ['write'], 'Literature Review is a board of its own');
    same(await page.locator('[data-local-board="review"]').count(), 1);
    const corner = await box();

    // Its Node carried over the upper half of Writing's lane title: it goes back as a lane above Writing.
    const w = await lane('write').boundingBox();
    let before = await view();
    let marked = null;
    await drag(await nodeAt(), { x: w.x + w.width / 2, y: w.y + Math.min(8, w.height / 4) }, async () => {
      marked = await board('project').locator('.fk-lane-target').count();
      await page.mouse.up();
    });
    same(marked, 1, 'the lane column shows where the new lane goes');
    same(await lanes(), ['review', 'write'], 'it is a lane again, above Writing');
    same(await page.locator('[data-local-board="review"]').count(), 0, 'and a board no more');
    same((await topic('review')).formaKanban, undefined, 'its own display choices are gone');
    same(await cards('project', 'review', 'wip'), ['search'], 'with its cards');
    near(await box(), corner, 'the board keeps its top-left corner');
    await stable(before, 'board back as a lane');
    await page.keyboard.press('Control+z');
    same(await lanes(), ['write'], 'one undo makes it a board of its own again');
    same(await page.locator('[data-local-board="review"]').count(), 1);
    // (Undo lays the map out as the file says: the shift that held the corner after the lane left is gone.)
    const corner2 = await box();

    // Let go in a cell of Writing (one with a card: an empty cell opens under the pointer and the board grows): one card
    // there, its cards are its subtasks, its status follows the column.
    const done = await cell('project', 'write', 'backlog').boundingBox();
    before = await view();
    await drag(await nodeAt(), { x: done.x + done.width / 2, y: done.y + done.height - 12 });
    same(await cards('project', 'write', 'backlog'), ['draft', 'review'], 'it is one card in Backlog, after Draft');
    same(await page.locator('[data-local-board="review"]').count(), 0, 'a board no more');
    same(await card('review').locator('[data-sub]').count() > 0, true, 'its cards are its subtasks');
    same((await topic('review')).formaTask?.manual, 'backlog', 'it takes the column by hand');
    near(await box(), corner2, 'the board keeps its top-left corner');
    await stable(before, 'board back as a card');
  });

  // Drag a Node from the map back into a board: it goes where it is let go, its status follows the column.
  for (const zoom of [1, 1.5]) await scenario('drag a Node into a board at ' + zoom, async ({ m, page, board, card, cell, cards, convert, topic, drag, top, view, stable }) => {
    // The whole board on screen, its corner near the top left.
    await seed(m, [1373, 735, zoom]);
    await convert('Research Project');
    const box = async () => { const b = await board('project').boundingBox(); return { x: b.x, y: b.y }; };
    const near = (a, b, name) => ok(Math.hypot(a.x - b.x, a.y - b.y) < 1.5, name + ' (' + JSON.stringify([a, b]) + ')');
    const floating = async () => (JSON.parse(await m(() => map.current()))[0].rootTopic.children?.detached ?? []).map(t => t.id);
    const nodeAt = async title => { const r = await m(t => map.rect(t), title); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
    const b0 = await board('project').boundingBox();
    const spot = { x: b0.x + 80, y: b0.y + b0.height + 40 };
    // A card taken out to the map first (drag-out), so it is a plain Node there.
    await drag(card('criteria'), spot);
    ok((await floating()).includes('criteria'), 'Define criteria is a Node on the map');
    const corner = await box();

    // Let go on the board's title bar: no cell, nothing changes.
    const header = await board('project').locator('.fk-name').boundingBox();
    await drag(await nodeAt('Define criteria'), { x: header.x + 20, y: header.y + header.height / 2 });
    ok((await floating()).includes('criteria'), 'a drop on the title bar leaves the Node on the map');

    const before = await view();
    let marked = null;
    await drag(await nodeAt('Define criteria'), await top(cell('project', 'review', 'wip')), async () => {
      marked = await cell('project', 'review', 'wip').evaluate(el => el.classList.contains('fk-target'));
      await page.mouse.up();
    });
    same(marked, true, 'the cell under the pointer lights up');
    ok(!(await floating()).includes('criteria'), 'it leaves the map');
    same((await cards('project', 'review', 'wip'))[0], 'criteria', 'it is the first card of the cell it was let go on');
    same((await topic('criteria')).formaTask?.status, 'wip', 'its status is the column\'s');
    same((await topic('criteria')).position, undefined, 'it has no place of its own');
    near(await box(), corner, 'the board keeps its top-left corner');
    await stable(before, 'drag in');
    await page.keyboard.press('Control+z');
    ok((await floating()).includes('criteria'), 'one undo puts it back on the map');
    same(await card('criteria').count(), 0);
    await page.keyboard.press('Control+y');
    same((await cards('project', 'review', 'wip'))[0], 'criteria', 'redo puts it in the board again');

  });

  // Drag a map Node with its branch onto a card (K1, owner's answers 2026-12-15): resting about half a second lights the
  // card up, and let go the whole branch is its last subtask; a Node marked Reference stays Reference on the card.
  // Without the rest it lands in the cell, as before. One undo step; the board keeps its corner.
  for (const zoom of [1, 1.5]) await scenario('drag a Node branch onto a card at ' + zoom, async ({ m, page, board, card, cell, cards, convert, topic, children, drag, view, stable }) => {
    await seed(m, [1373, 735, zoom]);
    await convert('Research Project');
    const b0 = await board('project').boundingBox();
    const world = async (x, y) => m(([x, y]) => {
      const r = document.querySelector('svg').getBoundingClientRect(), v = map.viewport();
      return { x: (x - r.left - v.tx) / v.scale, y: (y - r.top - v.ty) / v.scale };
    }, [x, y]);
    await m(([a, b]) => map.addFloating([
      { id: 'ideas', title: 'Ideas', position: a, children: { attached: [
        { id: 'i1', title: 'Idea one', formaTask: { status: 'done' } },
        { id: 'i2', title: 'Idea two', children: { attached: [{ id: 'i21', title: 'Deep idea' }] } },
      ] } },
      { id: 'paper', title: 'Paper', formaTask: { kind: 'reference' }, position: b },
    ]), [await world(b0.x + 80, b0.y + b0.height + 40), await world(b0.x + 260, b0.y + b0.height + 40)]);
    const floating = async () => (JSON.parse(await m(() => map.current()))[0].rootTopic.children?.detached ?? []).map(t => t.id);
    const nodeAt = async title => { const r = await m(t => map.rect(t), title); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
    const box = async () => { const b = await board('project').boundingBox(); return { x: b.x, y: b.y }; };
    const near = (a, b, name) => ok(Math.hypot(a.x - b.x, a.y - b.y) < 1.5, name + ' (' + JSON.stringify([a, b]) + ')');
    const lit = target => target.evaluate(el => [el.classList.contains('fk-onto'), el.dataset.nest ?? null]);
    const sub = id => page.locator('[data-sub="' + id + '"]');
    const start = await m(() => map.current());
    const corner = await box();
    const before = await view();

    // Rest on the middle of Read papers, then let go.
    let early = null, rested = null, cells = null;
    await drag(await nodeAt('Ideas'), card('read'), async () => {
      early = await lit(card('read'));
      await page.waitForTimeout(600);
      rested = await lit(card('read'));
      cells = await board('project').locator('.fk-target').count();
      await page.mouse.up();
    });
    same(early, [false, null], 'passing over a card does not light it up');
    same(rested, [true, 'Make subtask of Read papers'], 'resting on it lights it up with what will happen');
    same(cells, 0, 'and no cell is marked then');
    same(await children('read'), ['Ideas'], 'let go, the Node is the card\'s subtask');
    ok(!(await floating()).includes('ideas'), 'it leaves the map');
    same((await topic('ideas')).position, undefined, 'it has no place of its own');
    same(await children('ideas'), ['Idea one', 'Idea two'], 'with its whole branch');
    same(await children('i2'), ['Deep idea'], 'every level of it');
    same((await topic('i1')).formaTask?.status, 'done', 'each Node keeps its status');
    same(await sub('ideas').count(), 1, 'drawn inside the card');
    same(await board('project').locator('[data-nest]').count(), 0, 'no mark is left');
    near(await box(), corner, 'the board keeps its top-left corner');
    await stable(before, 'branch onto a card');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo puts it back on the map');
    await page.keyboard.press('Control+y');
    same(await children('read'), ['Ideas'], 'redo puts it on the card again');
    await page.keyboard.press('Control+z');

    // No rest: it lands in the cell as a card, as before.
    await drag(await nodeAt('Ideas'), card('read'));
    same(await children('read'), [], 'no rest, no subtask');
    ok((await children('review')).includes('Ideas'), 'it is a card of the row');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'undo');

    // A Reference Node goes onto a card and stays Reference: the card's Reference line, the card keeps its column.
    let ref = null;
    await drag(await nodeAt('Paper'), card('criteria'), async () => {
      await page.waitForTimeout(600);
      ref = await lit(card('criteria'));
      await page.mouse.up();
    });
    same(ref, [true, 'Make subtask of Define criteria'], 'a Reference Node lights the card up too');
    same(await children('criteria'), ['Paper'], 'it is under the card');
    same((await topic('paper')).formaTask?.kind, 'reference', 'still Reference');
    ok((await card('criteria').textContent()).includes('Reference (1)'), 'shown on the card\'s Reference line');
    ok((await cards('project', 'review', 'done')).includes('criteria'), 'the card keeps its column');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');
  });

  // A Note Box let go on a card (K2), after the same rest as a Node: its text is read as one tree and that card is the
  // card's last subtask. One undo gives the Note Box back; the board keeps its corner.
  for (const zoom of [1, 1.5]) await scenario('drop a Note Box onto a card at ' + zoom, async ({ m, page, board, card, convert, topic, children, drag, top, view, stable }) => {
    await seed(m, [1373, 735, zoom]);
    await convert('Research Project');
    const b0 = await board('project').boundingBox();
    const spot = { x: b0.x + 120, y: b0.y + b0.height + 50 };
    const world = await m(([x, y]) => {
      const r = document.querySelector('svg').getBoundingClientRect(), v = map.viewport();
      return { x: (x - r.left - v.tx) / v.scale, y: (y - r.top - v.ty) / v.scale };
    }, [spot.x, spot.y]);
    await m(([p]) => map.addFloating([{ id: 'memo', title: 'Trip', formaNote: true, position: p, notes: { plain: { content: '- Book flight\n- Pack' } } }]), [world]);
    const start = await m(() => map.current());
    const corner = await board('project').boundingBox();
    const before = await view();
    let rested = null;
    await page.mouse.move(spot.x, spot.y);
    const grip = await m(() => map.point('note:Trip', 'grip'));
    await drag(grip, card('read'), async () => {
      await page.waitForTimeout(600);
      rested = await card('read').evaluate(el => [el.classList.contains('fk-onto'), el.dataset.nest ?? null]);
      await page.mouse.up();
    });
    same(rested, [true, 'Make subtask of Read papers'], 'a Note Box lights the card up after a rest');
    same(await children('read'), ['Trip'], 'let go, it is the card\'s subtask');
    same(await children('memo'), ['Book flight', 'Pack'], 'with the lines under it as its subtasks');
    same((await topic('memo')).formaNote, undefined, 'no note box any more');
    same((await topic('memo')).position, undefined, 'no place of its own');
    const after = await board('project').boundingBox();
    ok(Math.hypot(after.x - corner.x, after.y - corner.y) < 1.5, 'the board keeps its top-left corner');
    await stable(before, 'note box onto a card');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo gives the note box back');
  });

  // Drop a Note Box into a board cell: its text is read as a tree into one card (owner's answer 2026-12-14).
  for (const zoom of [1, 1.5]) await scenario('drop a Note Box into a board at ' + zoom, async ({ m, page, board, card, cell, cards, convert, topic, drag, top, view, stable }) => {
    await seed(m, [1373, 735, zoom]);
    await convert('Research Project');
    const b0 = await board('project').boundingBox();
    const spot = { x: b0.x + 120, y: b0.y + b0.height + 50 };
    const world = await m(([x, y]) => {
      const r = document.querySelector('svg').getBoundingClientRect(), v = map.viewport();
      return { x: (x - r.left - v.tx) / v.scale, y: (y - r.top - v.ty) / v.scale };
    }, [spot.x, spot.y]);
    await m(([p]) => map.addFloating([{ id: 'memo', title: 'Trip', formaNote: true, position: p, notes: { plain: { content: '- Book flight\n- Pack' } } }]), [world]);
    same(await m(() => map.tree()).then(t => t.includes('note:Trip/- Book flight/- Pack')), true, 'a note box on the map');
    const corner = await board('project').boundingBox();
    const before = await view();
    let marked = null;
    await page.mouse.move(spot.x, spot.y);
    const grip = await m(() => map.point('note:Trip', 'grip'));
    await drag(grip, await top(cell('project', 'review', 'wip')), async () => {
      marked = await cell('project', 'review', 'wip').evaluate(el => el.classList.contains('fk-target'));
      await page.mouse.up();
    });
    same(marked, true, 'the cell lights up for a note box too');
    same((await cards('project', 'review', 'wip'))[0], 'memo', 'it is one card where it was let go');
    const t = await topic('memo');
    same(t.title, 'Trip', 'titled by its first line');
    same((t.children?.attached ?? []).map(c => c.title), ['Book flight', 'Pack'], 'with the lines under it as subtasks');
    same(t.formaNote, undefined, 'no note box any more');
    const after = await board('project').boundingBox();
    ok(Math.hypot(after.x - corner.x, after.y - corner.y) < 1.5, 'the board keeps its top-left corner');
    await stable(before, 'note box in');
    await page.keyboard.press('Control+z');
    same(await m(() => map.tree()).then(t => t.includes('note:Trip/- Book flight/- Pack')), true, 'one undo gives the note box back');
    same(await card('memo').count(), 0);
    await page.keyboard.press('Control+y');
    same((await cards('project', 'review', 'wip'))[0], 'memo', 'redo makes it the card again');
  });

  // Drag a subtask out of its card (Subtasks Inside, B1): let go in a cell it is a card there, under that row's Node,
  // with the column's status. One undo step; the board keeps its corner.
  await scenario('drag a subtask out of its card', async ({ m, page, board, card, cell, cards, convert, topic, saved, children, drag, top, view, stable }) => {
    const tree = JSON.parse(JSON.stringify(project));
    find(tree, 'read').children = { attached: [{ id: 'skim', title: 'Skim abstracts', formaTask: { status: 'wip' } }] };
    await seed(m, [1200, 600, 1], tree);
    const before = await view();
    await convert('Research Project');
    const sub = id => page.locator('[data-sub="' + id + '"]');
    const corner = async () => { const r = await board('project').boundingBox(); return { x: r.x, y: r.y }; };
    const home = await corner();
    const start = await m(() => map.current());
    same(await sub('psyc').count(), 1, 'PsycINFO is a subtask inside Search papers');
    let dragging = null;
    await drag(sub('psyc'), cell('project', 'write', 'wip'), async () => {
      dragging = [await page.locator('.fk-ghost').innerText(), await cell('project', 'write', 'wip').evaluate(el => el.classList.contains('fk-target'))];
      await page.mouse.up();
    });
    same(dragging, ['PsycINFO', true], 'the carried subtask shows its name and the cell lights up');
    same(await children('write'), ['Draft', 'PsycINFO'], 'it goes under the row Node');
    same(await children('search'), ['Scopus'], 'and leaves its card');
    same(await cards('project', 'write', 'wip'), ['psyc'], 'it is a card in the column it was let go on');
    same((await topic('psyc')).formaTask?.status, 'wip', 'with that status');
    same(await sub('psyc').count(), 0, 'no longer a subtask');
    same((await saved('write')).children.attached.map(t => t.id), ['draft', 'psyc'], 'the move is saved');
    same(await m(() => map.selected()), ['PsycINFO'], 'the new card is selected');
    const now = await corner();
    ok(Math.hypot(now.x - home.x, now.y - home.y) < 1.5, 'the board keeps its top-left corner');
    await stable(before, 'subtask out');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo puts it back in its card');
    same(await sub('psyc').count(), 1);
    await page.keyboard.press('Control+y');
    same(await cards('project', 'write', 'wip'), ['psyc'], 'redo takes it out again');
    await page.keyboard.press('Control+z');

    // A small slip over its own card changes nothing; a card that loses its only subtask keeps its column.
    await drag(sub('psyc'), await top(card('search')));
    same(await m(() => map.current()), start, 'let go on its own card, a subtask stays in it');
    same(await cards('project', 'review', 'wip'), ['search', 'read'], 'Read papers is in WIP from its one subtask');
    await drag(sub('skim'), cell('project', 'write', 'backlog'));
    same(await children('read'), [], 'its only subtask left');
    same(await cards('project', 'review', 'wip'), ['search', 'read'], 'the card it left stays in its column');
    same(await cards('project', 'write', 'backlog'), ['draft', 'skim'], 'and the subtask is a Backlog card');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');

    // In its own row, in the slot it is let go on.
    await drag(sub('psyc'), await top(card('criteria')));
    same(await children('review'), ['Search papers', 'Read papers', 'Define criteria', 'PsycINFO'], 'its own row: under the row Node');
    same(await cards('project', 'review', 'done'), ['search', 'psyc', 'criteria'], 'before the card it was let go on (its old card is all Done now)');
    same(await children('search'), ['Scopus'], 'its card keeps the rest');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');

    // Let go on the map, a subtask leaves the board as a card does (drag-out).
    const b0 = await board('project').boundingBox();
    const spot = { x: Math.max(b0.x, 0) + 80, y: b0.y + b0.height + 70 };
    await drag(sub('psyc'), spot);
    const floating = (JSON.parse(await m(() => map.current()))[0].rootTopic.children?.detached ?? []).map(t => t.id);
    ok(floating.includes('psyc'), 'on the map a subtask becomes a floating Node');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');
    await stable(before, 'after the drags');

    // A finger lifts a subtask only after a 300 ms hold: a quick swipe over it changes nothing.
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const finger = async (from, to, holdMs) => {
      await touch('touchStart', from);
      if (holdMs) await page.waitForTimeout(holdMs);
      for (let i = 1; i <= 6; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 }); await page.waitForTimeout(16); }
      await touch('touchEnd');
      await page.waitForTimeout(50);
    };
    const s0 = await sub('psyc').boundingBox(), w0 = await cell('project', 'write', 'wip').boundingBox();
    const from = { x: s0.x + s0.width / 2, y: s0.y + s0.height / 2 }, to = { x: w0.x + w0.width / 2, y: w0.y + w0.height / 2 };
    await finger(from, to, 0);
    same(await m(() => map.current()), start, 'a swipe over a subtask does not lift it');
    await finger(from, to, 350);
    same(await children('write'), ['Draft', 'PsycINFO'], 'a held finger carries it to the cell');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');
  });

  // Drag a card or a subtask onto another card (B2): only after resting about half a second on the card's middle does it
  // light up with "Make subtask of …" (owner's choice); let go then, it is that card's last subtask. One undo step.
  await scenario('drag a card onto another card to make it a subtask', async ({ m, page, board, card, cell, cards, convert, topic, saved, children, drag, view, stable }) => {
    await seed(m);
    const before = await view();
    await convert('Research Project');
    const sub = id => page.locator('[data-sub="' + id + '"]');
    const start = await m(() => map.current());
    const lit = target => target.evaluate(el => [el.classList.contains('fk-onto'), el.dataset.nest ?? null]);
    // Rest on the middle of Define criteria, then let go.
    let rested = null, early = null;
    await drag(card('read'), card('criteria'), async () => {
      early = await lit(card('criteria'));
      await page.waitForTimeout(600);
      rested = await lit(card('criteria'));
      await page.mouse.up();
    });
    same(early, [false, null], 'passing over a card does not light it up');
    same(rested, [true, 'Make subtask of Define criteria'], 'resting on it lights it up with what will happen');
    same(await children('criteria'), ['Read papers'], 'let go, the card is its subtask');
    same(await children('review'), ['Search papers', 'Define criteria'], 'and left its row');
    same((await saved('criteria')).children.attached.map(t => t.id), ['read'], 'saved');
    same(await sub('read').count(), 1, 'drawn inside that card');
    same(await m(() => map.selected()), ['Read papers'], 'and selected');
    same(await board('project').locator('.fk-onto').count(), 0, 'no mark is left');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');

    // Once lit, a small shake on the card keeps the light; moving off it before letting go drops in the cell instead.
    const cr = await card('criteria').boundingBox();
    let shaken = null;
    await drag(card('read'), card('criteria'), async () => {
      await page.waitForTimeout(600);
      await page.mouse.move(cr.x + cr.width / 2 + 3, cr.y + cr.height / 2 + 2);
      await page.mouse.move(cr.x + cr.width / 2 - 2, cr.y + cr.height / 2 + 4);
      shaken = await lit(card('criteria'));
      await page.mouse.up();
    });
    same(shaken, [true, 'Make subtask of Define criteria'], 'a small shake keeps the light');
    same(await children('criteria'), ['Read papers'], 'and the drop nests');
    await page.keyboard.press('Control+z');

    // Lit on a card, then rested on a subtask inside it: the subtask takes over the light and the drop.
    const sr = await card('search').boundingBox();
    let outer = null, handover = null, inner = null;
    await drag(card('read'), { x: sr.x + sr.width / 2, y: sr.y + 18 }, async () => {
      await page.waitForTimeout(600);
      outer = await lit(card('search'));
      const pr = await sub('psyc').boundingBox();
      await page.mouse.move(pr.x + pr.width / 2, pr.y + pr.height / 2, { steps: 3 });
      handover = (await lit(card('search')))[0];
      await page.waitForTimeout(600);
      inner = [await lit(card('search')), await lit(sub('psyc'))];
      await page.mouse.up();
    });
    same(outer, [true, 'Make subtask of Search papers'], 'the card lights up first');
    same(handover, true, 'and stays lit until the subtask has rested');
    same(inner, [[false, null], [true, 'Make subtask of PsycINFO']], 'then the subtask inside it');
    same(await children('psyc'), ['Read papers'], 'and takes the drop');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');

    // A subtask resting on its own card (its own place) lights nothing.
    const sr2 = await card('search').boundingBox();
    let home = null;
    await drag(sub('psyc'), { x: sr2.x + sr2.width / 2, y: sr2.y + 18 }, async () => {
      await page.waitForTimeout(600);
      home = await board('project').locator('[data-nest]').count();
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });
    same(home, 0, 'resting on its own card lights nothing');
    same(await m(() => map.current()), start, 'nothing changed');

    // Let go without resting: a normal move in the cell, no subtask.
    await drag(card('read'), card('criteria'));
    same(await children('criteria'), [], 'no rest, no subtask');
    same(await cards('project', 'review', 'done'), ['criteria', 'read'], 'it is put in the cell as before');
    await page.keyboard.press('Control+z');
    // Rest, then move on to a cell: the card goes dark again and the drop is a normal one.
    const w = await cell('project', 'write', 'wip').boundingBox();
    let after = null;
    await drag(card('read'), card('criteria'), async () => {
      await page.waitForTimeout(600);
      await page.mouse.move(w.x + w.width / 2, w.y + w.height / 2, { steps: 4 });
      after = await lit(card('criteria'));
      await page.mouse.up();
    });
    same(after, [false, null], 'moving off the card takes the light away');
    same(await children('write'), ['Draft', 'Read papers'], 'and it lands in the cell');
    same(await children('criteria'), []);
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');

    // A subtask onto a card of another row.
    await drag(sub('psyc'), card('draft'), async () => { await page.waitForTimeout(600); await page.mouse.up(); });
    same(await children('draft'), ['PsycINFO'], 'a subtask rested on a card goes into it');
    same(await children('search'), ['Scopus']);
    await page.keyboard.press('Control+z');
    // Never onto a card under it or the card it is already in.
    let own = null;
    await drag(card('search'), sub('psyc'), async () => { await page.waitForTimeout(600); own = await lit(sub('psyc')); await page.keyboard.press('Escape'); await page.mouse.up(); });
    same(own, [false, null], 'a card never lights up a subtask of its own');
    same(await m(() => map.current()), start, 'nothing changed');

    // A slow pass across a card (about 50 px a second), never resting, does not light it up.
    const c = await card('criteria').boundingBox();
    let slow = null;
    await drag(card('read'), { x: c.x + 8, y: c.y + c.height / 2 }, async () => {
      for (let x = c.x + 8; x < c.x + c.width - 8; x += 6) { await page.mouse.move(x, c.y + c.height / 2); await page.waitForTimeout(60); }
      slow = await lit(card('criteria'));
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });
    same(slow, [false, null], 'a slow pass is no rest');
    // Onto a subtask: it goes in, and the subtask opens to show it.
    await drag(card('contact'), sub('psyc'), async () => { await page.waitForTimeout(600); await page.mouse.up(); });
    same(await children('psyc'), ['Contact Dr J'], 'a card rested on a subtask goes into it');
    same(await sub('contact').isVisible(), true, 'and is shown inside it');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo');
    await stable(before, 'after the drags');
  });

  await scenario('Collapse all and Expand all', async ({ m, page, board, card, convert, saved }) => {
    await seed(m);
    await convert('Research Project');
    const b = board('project');
    // Collapse all is in the board's ⋯ (UI review 2, T2).
    const titles = async () => { await b.locator('.fk-morebutton').click(); return (await m(() => map.menu())).filter((i) => i !== '---').map((i) => i.title); };
    const fold = async () => { const [first] = await titles(); await m((t) => map.pick([t]), first); };
    const subs = () => b.locator('.fk-sub').count();
    same([(await titles())[0], await b.locator('.fk-foldall').count(), await b.locator('.fk-viewkind').textContent()], ['Collapse all subtasks', 0, 'Kanban'], 'the board offers it under ⋯, not in its head, which says Kanban');
    const open = await subs();
    ok(open > 0, 'cards list their subtasks');
    const file = JSON.stringify((await saved('project')).formaKanban);
    await fold();
    await page.waitForTimeout(450);
    same([await subs(), (await titles())[0]], [0, 'Expand all subtasks'], 'no card lists subtasks');
    ok(await card('search').locator('.fk-progress').count() === 1, 'a folded card shows its progress');
    await card('search').getByRole('button', { name: /^Expand / }).click();
    await page.waitForTimeout(450);
    ok(await subs() > 0, 'a card still opens by itself');
    same((await titles())[0], 'Collapse all subtasks', 'then the entry collapses again');
    await fold();
    await page.waitForTimeout(450);
    await fold();
    await page.waitForTimeout(450);
    same(await subs(), open, 'Expand all opens every card');
    same(JSON.stringify((await saved('project')).formaKanban), file, 'nothing is written in the file');
  });

  await scenario('subtasks as cards: Display, column, order and row', async ({ m, page, board, card, cell, cards, convert, topic, saved, children, drag, top, view, stable }) => {
    await seed(m, [1200, 600, 1], { ...project, formaKanban: null });
    const before = await view();
    await convert('Research Project');
    const b = board('project');
    await b.getByRole('button', { name: 'Display', exact: true }).click();
    await b.locator('.fk-display').getByRole('button', { name: 'Cards', exact: true }).click();
    same((await topic('project')).formaKanban, { open: true, grouping: 'all', style: 'top', subtasks: 'cards' }, 'Cards is saved in the file');
    same(await cards('project', 'review', 'backlog'), ['psyc', 'read'], 'a subtask is a card of its own, after its parent in tree order');
    same(await cards('project', 'review', 'wip'), ['search'], 'the parent card stays, with its rolled status');
    same(await cards('project', 'review', 'done'), ['scopus', 'criteria'], 'a Done subtask is in Done');
    same(await b.locator('.fk-heads .fk-count').allInnerTexts(), ['3', '1', '2'], 'the column numbers count the cards drawn');
    same(await card('psyc').locator('.fk-path').innerText(), '↳ Search papers', 'a subtask card says what it belongs to');
    same(await card('psyc').locator('.fk-path').getAttribute('title'), 'Search papers', 'with the whole path on hover');
    same(await card('search').locator('.fk-sub').count(), 0, 'the parent card no longer lists its subtasks');
    same(await b.locator('.fk-display').getByRole('button', { name: 'Subtasks', exact: true }).count(), 0, 'no On cards Subtasks switch while they are cards');
    await stable(before, 'subtasks as cards');

    const order = await children('search');
    await drag(card('psyc'), cell('project', 'review', 'done').getByRole('button', { name: /Add card/ }));
    same((await topic('psyc')).formaTask.status, 'done', 'a drop on another column sets the subtask status');
    same((await cards('project', 'review', 'done')).sort(), ['criteria', 'psyc', 'scopus', 'search'], 'the parent is Done too, all its tasks are');
    same(await children('search'), order, 'the tree order is untouched');
    same(await m(() => map.selected()), ['PsycINFO'], 'the dropped card is selected');
    await drag(card('psyc'), await top(card('scopus')));
    const done = await cards('project', 'review', 'done');
    ok(done.indexOf('psyc') < done.indexOf('scopus'), 'a drop above a card places it before that card');
    same(await children('search'), order, 'reordering changes no Node position');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    same((await topic('psyc')).formaTask, undefined, 'two undos bring the subtask back to Backlog');
    same(await cards('project', 'review', 'wip'), ['search'], 'and its parent to WIP');

    const start = await m(() => map.current());
    await drag(card('psyc'), cell('project', 'write', 'wip'));
    same(await children('write'), ['Draft', 'PsycINFO'], 'a subtask card dropped on another row moves under that row Node');
    same(await children('search'), ['Scopus'], 'and leaves its parent');
    same(await cards('project', 'write', 'wip'), ['psyc'], 'it takes the column it was dropped on');
    same((await saved('write')).children.attached.map(t => t.id), ['draft', 'psyc'], 'the move is saved');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'one undo moves it back');
    await page.keyboard.press('Control+y');
    await drag(card('scopus'), cell('project', 'write', 'done'));
    same(await children('search'), [], 'a parent that lost its last task has none left');
    same((await cards('project', 'review', 'done')).includes('search'), true, 'and stays in the column it showed');
    same((await topic('search')).formaTask?.status, 'done', 'with that status as its own');
    same(await cards('project', 'write', 'done'), ['scopus'], 'the second subtask lands in its column');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), start, 'two undos bring everything back');
    await disp(b);
    await b.getByRole('button', { name: 'Auto', exact: true }).click();
    const auto = await m(() => map.current());
    await drag(card('psyc'), cell('project', 'direct', 'backlog'));
    same(await children('project'), ['Literature Review', 'Writing', 'Contact Dr J', 'PsycINFO'], 'a subtask card can go to Direct tasks');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), auto, 'one undo');
    await disp(b);
    await b.getByRole('button', { name: 'All', exact: true }).click();
    same((await topic('project')).formaKanban, { open: true, grouping: 'all', style: 'top', subtasks: 'cards' }, 'Lanes All again');
    await drag(card('psyc'), cell('project', 'write', 'done'), () => page.keyboard.press('Escape'));
    await page.mouse.up();
    same(await m(() => map.current()), start, 'Escape cancels a drag');
    await stable(before, 'after the drags');

    await m(() => map.timeOpen());
    same(await cards('project', 'review', 'backlog'), ['psyc', 'read'], 'Cards stay after the file is opened again');
    await b.getByRole('button', { name: 'Display', exact: true }).click();
    await b.getByRole('button', { name: 'Inside', exact: true }).click();
    same((await topic('project')).formaKanban, { open: true, grouping: 'all', style: 'top' }, 'Inside is the unwritten default');
    same(await card('psyc').count(), 0, 'Inside: a subtask is no card');
    same(await card('search').locator('.fk-sub').count() > 0, true, 'Inside: it is listed in its card');
  });

  await scenario('Add subtask: Tab and the card menu, Inside and Cards', async ({ m, page, board, card, convert, topic, children, view, stable }) => {
    await seed(m);
    const before = await view();
    await convert('Research Project');
    // Inside: Tab on a selected card adds a child and opens it for typing.
    await card('read').click();
    await page.keyboard.press('Tab');
    ok(await m(() => map.noteEditorOpen()), 'Tab on a card opens the new subtask for typing');
    same(await m(() => map.editing()), '', 'the editor is empty');
    await page.keyboard.press('Escape');
    same(await children('read'), [], 'nothing typed, nothing added');
    await page.keyboard.press('Tab');
    await page.keyboard.insertText('Skim abstracts');
    await page.keyboard.press('Escape');
    same(await children('read'), ['Skim abstracts'], 'the subtask is a child Node of the card');
    same(await page.locator('[data-local-board="project"] [data-sub]').filter({ hasText: 'Skim abstracts' }).count(), 1, 'Inside: it is listed in its card');
    await page.keyboard.press('Control+z');
    same(await children('read'), [], 'one undo takes it away');
    await page.keyboard.press('Control+y');
    // The card menu does the same.
    await card('criteria').click({ button: 'right' });
    await m(() => map.pick(['Add subtask']));
    ok(await m(() => map.noteEditorOpen()), 'Add subtask in the menu opens the new subtask');
    await page.keyboard.insertText('Write rules');
    await page.keyboard.press('Escape');
    same(await children('criteria'), ['Write rules'], 'the menu adds a subtask too');
    // Cards: the subtask is a card of its own, and Tab works on it.
    const b = board('project');
    await b.getByRole('button', { name: 'Display', exact: true }).click();
    await b.locator('.fk-display').getByRole('button', { name: 'Cards', exact: true }).click();
    await card('read').click();
    await page.keyboard.press('Tab');
    await page.keyboard.insertText('Second pass');
    await page.keyboard.press('Escape');
    same(await children('read'), ['Skim abstracts', 'Second pass'], 'Cards: Tab adds a subtask after the others');
    same(await page.locator('[data-local-board="project"] [data-task]').filter({ hasText: 'Second pass' }).count(), 1, 'Cards: it is a card of its own');
    await stable(before, 'add subtask');
  });

  await part('phone draws a saved board as a list', async () => {
    const ctx = await open(true);
    const { page, m } = ctx;
    page.setDefaultTimeout(2500);
    await m(t => { map.addFloating([t]); map.look(1200, 600, 1); }, { ...project, formaKanban: { open: true, style: 'top' } });
    same([await page.locator('[data-local-board]').count(), await page.locator('.fk-board').count(), await page.locator('.fkp-board').count()], [1, 0, 1], 'a phone draws a saved board as its list, not as columns');
    same(await page.locator('g[data-id="review"]').count(), 0, 'in place of the branches');
    const kept = JSON.parse(await m(() => map.current()))[0].rootTopic.children.detached.find(t => t.id === 'project');
    same(kept.formaKanban, { open: true, style: 'top' }, 'and the board settings stay in the file');
  });

  // NP1b (docs/design/note-preview.md): a card whose note text is not on it wears the page icon; resting the mouse on the
  // icon (only there) opens the note window; the window is the same one a Node has.
  await scenario('note icon on a card, and the window from it', async ({ m, page, board, card, convert, topic, view, stable }) => {
    await seed(m);
    await m(t => { map.graft('project', t); }, { id: 'noted', title: 'Has a note', notes: { plain: { content: 'The **whole** note\n\n- [ ] first\n- second' } } });
    await m(t => { map.graft('read', t); }, { id: 'subnoted', title: 'Subtask note', notes: { plain: { content: 'Under a subtask' } } });
    await convert('Research Project');
    const icon = id => page.locator('[data-note-icon="' + id + '"]');
    const preview = () => m(() => map.preview());
    const wait = ms => page.waitForTimeout(ms);
    ok(await icon('noted').count() === 0, 'the note text is on the card: no icon');
    ok(await board('project').locator('.fk-preview').count() > 0, '…as its first lines');
    same(await page.locator('[data-sub="subnoted"] [data-note-icon="subnoted"]').count(), 1, 'a subtask never shows its note text: it wears the icon');
    // Compact hides the note text (and the subtasks): the icon takes its place, on a card with a note only.
    const panel = board('project').locator('.fk-display');
    await board('project').getByRole('button', { name: 'Display', exact: true }).click();
    await panel.getByRole('button', { name: 'Compact', exact: true }).click();
    same(await icon('noted').count(), 1, 'compact cards show the icon');
    same(await page.locator('[data-note-icon]').count(), 1, 'only the card with a note has one');
    const before = await view();
    // The mouse on the card does nothing; on the icon it opens the window after 0.2 s, beside the card.
    const body = await card('noted').boundingBox();
    await page.mouse.move(body.x + 40, body.y + body.height - 3, { steps: 3 }); await wait(900);
    ok((await preview()) === null, 'resting on the card (not the icon) opens no window');
    const ib = await icon('noted').boundingBox();
    const iconOpened = await hoverTiming(page, wait, '.fn-preview').opens(() => page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 3 }));
    ok(iconOpened !== null && iconOpened >= 200, `the icon: not before 0.2 s (it opened after ${iconOpened} ms)`);
    const w = await preview();
    ok(w !== null && w.id === 'noted' && w.title === 'Has a note', 'resting on the icon opens the window with the card\'s title');
    ok(w.text.includes('whole') && w.text.includes('second') && w.strong === 1 && w.boxes === 1, 'the whole note is there, formatted');
    ok(w.x >= body.x + body.width - 1 || w.x + w.w <= body.x + 1, 'it sits beside the card, not over it');
    await stable(before, 'the window');
    // It stays while the mouse crosses to it, closes after leaving, and changes nothing.
    await page.mouse.move(w.x + 20, w.y + 20, { steps: 4 }); await wait(500);
    ok((await preview()) !== null, 'the window stays while the mouse is in it');
    await page.mouse.move(5, 700, { steps: 4 }); await wait(500);
    ok((await preview()) === null, 'it closes when the mouse has left both');
    same((await topic('noted')).notes.plain.content, 'The **whole** note\n\n- [ ] first\n- second', 'nothing was changed');
    // Normal again: the note text is on the card, no icon. Note off: its text is hidden, the icon is back.
    await panel.getByRole('button', { name: 'Normal', exact: true }).click();
    same(await icon('noted').count(), 0, 'normal cards: the note text is on the card again, the icon goes');
    await panel.getByRole('button', { name: 'Note', exact: true }).click();
    same(await icon('noted').count(), 1, 'Note off: the icon is back');
  });

  await part('phone: the icon of a card is a mark', async () => {
    const ctx = await open(true);
    const { page, m } = ctx;
    page.setDefaultTimeout(2500);
    await m(t => { map.addFloating([t]); map.look(1200, 600, 1); }, { ...project, formaKanban: { open: true, style: 'top' },
      children: { attached: [{ id: 'noted', title: 'Has a note', notes: { plain: { content: 'Read me on the page' } } }, { id: 'plain', title: 'No note' }] } });
    same(await page.locator('[data-note-icon]').count(), 1, 'a card with a note wears the mark in the phone\'s list');
    same(await page.locator('[data-task="plain"] [data-note-icon]').count(), 0, 'a card with none does not');
  });

  await part('phone card menu: Show note', async () => {
    const ctx = await open(true);
    const { page, m } = ctx;
    page.setDefaultTimeout(2500);
    await m(t => { map.addFloating([t]); map.look(1200, 600, 1); }, { ...project, formaKanban: { open: true, style: 'top' },
      children: { attached: [{ id: 'noted', title: 'Has a note', notes: { plain: { content: 'Read me on the page' } } }, { id: 'plain', title: 'No note' }] } });
    // A tap on the card's text opens its menu, which starts with Show note; it opens the note page (title, then the note).
    const row = page.locator('[data-task="noted"] .fsp-title');
    // Pans the view so the list's top-left corner is at (8, 60): a tap needs the row on screen.
    const corner = await page.locator('[data-local-board]').boundingBox();
    const v = await m(() => map.viewport());
    await m(([tx, ty, k]) => map.look(-tx / k, -ty / k, k), [v.tx + 8 - corner.x, v.ty + 60 - corner.y, v.scale]);
    await page.waitForTimeout(450);
    const b = await row.boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(450);
    const items = (await m(() => map.menu()) ?? []).map(i => i.title);
    ok(items[0] === 'Show note', 'the card menu starts with Show note (' + items.slice(0, 3) + ')');
    await m(() => map.pick(['Show note'])); await page.waitForTimeout(450);
    const pg = await m(() => map.notePage());
    ok(pg !== null && pg.text.startsWith('Has a note') && pg.text.includes('Read me on the page'), 'Show note opens the note page with the title and the note');
    await m(() => document.querySelector('[data-note-page] .fn-page-x').click()); await page.waitForTimeout(450);
    const r = await page.locator('[data-task="plain"] .fsp-title').boundingBox();
    await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await page.waitForTimeout(450);
    ok(!((await m(() => map.menu())) ?? []).some(i => i.title === 'Show note'), 'a card with no note has no Show note');
  });
  // ---- LV4e part 2 (docs/design/master-behind-doors.md §4.4): a door on a board lists the tasks of the file behind it;
  // a change to one is written to that file, and a move from one file to another is refused.
  const RA = 'Areas/RA.forma', RB = 'Areas/RB.forma';
  const doorBoard = {
    id: 'plan', title: 'Plan', position: { x: 1500, y: 900 }, formaKanban: { open: true, grouping: 'all' }, children: { attached: [
      { id: 'here', title: 'Here', children: { attached: [{ id: 'h1', title: 'Mine' }] } },
      { id: 'door', title: 'RA', formaDoor: { file: RA, id: 'root-' + RA } },
    ] },
  };
  const doorFiles = (m) => m(([ra, rb]) => {
    map.putForma(ra, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]);
    map.editFile(ra, 'drj', { formaTask: { status: 'done', done: '2026-12-01' } });
    map.putForma(rb, [{ id: 'rb1', title: 'RB task' }]);
    map.editFile(rb, 'rb1', { formaTask: { status: 'wip' } });
  }, [RA, RB]);

  await scenario('a door on a board lists its file\'s tasks', async ({ m, page, at, board, card, cell, cards, drag }) => {
    await doorFiles(m);
    await m(([b, rb]) => {
      map.addFloating([b, { id: 'rbdoor', title: 'RB', position: { x: 1500, y: 600 }, formaDoor: { file: rb, id: 'root-' + rb } }]);
      map.look(1300, 500, 1); map.select([]);
    }, [doorBoard, RB]);
    await page.waitForTimeout(450); await page.waitForTimeout(450);
    same([await cards('plan', 'door', 'backlog'), await cards('plan', 'door', 'done')], [['dry'], ['drj']], 'the door\'s lane holds the tasks of RA by status');
    same(await cards('plan', 'here', 'backlog'), ['h1'], 'the board\'s own lane as before');
    same((await m(() => map.badges())).RB, 'wip', 'a door on the map shows the status of its file\'s tasks');
    // Status ▸ Done on that door: its mark shows Done (a status by hand on the door, here), not nothing.
    const rb = await at('RB');
    await page.mouse.click(rb.x, rb.y, { button: 'right' });
    await m(() => map.pick(['Status', 'Done']));
    await page.waitForTimeout(450);
    same((await m(() => map.badges())).RB, 'done', 'Done given on the map shows on the door');
    const text = await m(() => map.mapText());
    const told = () => m(() => map.notices().join(' | '));
    // Dragged to WIP in its lane: written to RA; this map is not touched.
    await drag(card('dry'), cell('plan', 'door', 'wip'));
    await m(() => map.doorWritesIdle());
    await page.waitForTimeout(450);
    same((await m(([p]) => map.taskInFile(p, 'dry'), [RA])).status, 'wip', 'RA has Dr Y in WIP');
    same(await m(() => map.mapText()), text, 'this map is the same');
    same(await cards('plan', 'door', 'wip'), ['dry'], 'the board shows it there');
    ok((await told()).includes('"Dr Y" moved (in RA)'), await told());
    // To a lane of this map: a move between files, refused.
    await drag(card('dry'), cell('plan', 'here', 'backlog'));
    await m(() => map.doorWritesIdle());
    await page.waitForTimeout(450);
    same(await m(([p]) => map.kidsInFile(p, 'root-' + p), [RA]), ['drj', 'dry'], 'Dr Y stays in RA');
    same(await m(() => map.mapText()), text, 'and this map is the same');
    ok((await told()).includes('Move to its own file'), await told());
    // A card of this map into the door's lane: it would sit under the door here, among RA's tasks; refused.
    await drag(card('h1'), cell('plan', 'door', 'backlog'));
    await page.waitForTimeout(450);
    same(await m(() => map.mapText()), text, 'a card of this map is not put under the door');
    ok((await told()).includes('"RA" is a door'), await told());
    // A status key with the mouse on a card behind the door: the keys stay with this map's Nodes, so nothing changes.
    const dj = await card('drj').boundingBox();
    await page.mouse.move(dj.x + dj.width / 2, dj.y + dj.height / 2, { steps: 2 });
    await m(() => map.focus()); await page.keyboard.press('w');
    await m(() => map.doorWritesIdle());
    await page.waitForTimeout(450);
    same((await m(([p]) => map.taskInFile(p, 'drj'), [RA])).status, 'done', 'W on Dr J: RA unchanged');
    same(await m(() => map.mapText()), text, 'this map is the same');
    // Its menu opens it in its own file.
    await card('drj').click({ button: 'right' });
    same((await m(() => map.menu())).map((i) => i.title), ['Open in RA'], 'a card behind a door has its file\'s place in its menu');
  });

  await scenario('a picture card behind a door shows its own file\'s picture', async ({ m, page, card }) => {
    // Two pictures of one name: beside this map and beside RA. The card of RA shows RA's, the card of this map this one's.
    const [mine, theirs] = [[...makePng(200, 100, [200, 70, 70])], [...makePng(80, 120, [70, 120, 200])]];
    await m(([ra, a, b]) => {
      map.vaultPut('shot.png', a); map.vaultPut('Areas/shot.png', b);
      map.putForma(ra, [{ id: 'rap', title: '![[shot.png|80x120]]' }]);
      map.editFile(ra, 'rap', { formaFile: {} });
    }, [RA, mine, theirs]);
    await m((b) => { map.addFloating([b]); map.look(1300, 500, 1); map.select([]); }, { ...doorBoard, children: { attached: [
      { id: 'here', title: 'Here', children: { attached: [{ id: 'hp', title: '![[shot.png|200x100]]', formaFile: {} }] } }, doorBoard.children.attached[1],
    ] } });
    await page.waitForTimeout(450); await page.waitForTimeout(450);
    const size = (id) => card(id).locator('img').evaluate(async (img) => { await img.decode(); return [img.naturalWidth, img.naturalHeight]; });
    same(await size('hp'), [200, 100], 'the card of this map: the picture beside it');
    same(await size('rap'), [80, 120], 'the card of RA: the picture beside RA');
  });

  await scenario('a door\'s own cards, its lane and its status by hand', async ({ m, page, board, card, cell, cards, drag, topic }) => {
    await doorFiles(m);
    // Plan: the door's lane holds a card of this map (Mine 2) and RA's tasks. Plan 2 (no lanes): a door card to RB, Done by hand.
    const own = { ...doorBoard, children: { attached: [doorBoard.children.attached[0], { ...doorBoard.children.attached[1], children: { attached: [{ id: 'mine2', title: 'Mine 2' }] } }] } };
    const plan2 = { id: 'plan2', title: 'Plan 2', position: { x: 1500, y: 1500 }, formaKanban: { open: true, grouping: 'none' }, children: { attached: [
      { id: 'door2', title: 'RB', formaDoor: { file: RB, id: 'root-' + RB }, formaTask: { status: 'done', done: '2026-12-01', manual: 'done' } },
    ] } };
    await m(([b, b2]) => { map.addFloating([b, b2]); map.look(1300, 500, 1); map.select([]); }, [own, plan2]);
    await page.waitForTimeout(450); await page.waitForTimeout(450);
    same(await cards('plan', 'door', 'backlog'), ['mine2', 'dry'], 'the door\'s own card and its file\'s tasks');
    // The door's own card changes column in its lane, here.
    await drag(card('mine2'), cell('plan', 'door', 'wip'));
    await page.waitForTimeout(450);
    same((await topic('mine2')).formaTask?.status, 'wip', 'Mine 2 is WIP in this map');
    // The door's lane dragged out to the map: its tasks would leave RA; refused.
    const text = await m(() => map.mapText());
    // The board's top-left corner brought on screen.
    const bb = await board('plan').boundingBox(), v = await m(() => map.viewport());
    await m(([tx, ty, sc]) => map.look(-tx / sc, -ty / sc, sc), [v.tx + 40 - bb.x, v.ty + 60 - bb.y, v.scale]);
    await page.waitForTimeout(450);
    const b0 = await board('plan').boundingBox();
    await drag(board('plan').locator('[data-lane-title="door"]'), { x: Math.max(b0.x, 0) + 60, y: Math.min(b0.y + b0.height + 60, 760) });
    await page.waitForTimeout(450);
    same(await m(() => map.mapText()), text, 'the door\'s lane stays on its board');
    ok((await m(() => map.notices().join(' | '))).includes('"RA" is a door'), 'and says so');
    // Back to Auto on the door card's Manual mark: its own status goes, it follows RB's task (WIP) again.
    await m(() => map.look(1300, 1300, 1));
    await page.waitForTimeout(450);
    const mark = card('door2').locator('.fk-manual');
    same(await mark.count(), 1, 'the door\'s own Done shows as its status by hand');
    await mark.click();
    await page.waitForTimeout(450);
    same((await topic('door2')).formaTask?.manual, undefined, 'Back to Auto takes the door\'s status by hand off');
    same(await card('door2').locator('xpath=ancestor::*[@data-column][1]').getAttribute('data-column'), 'wip', 'it follows its file\'s task');
    // Two more files: RC behind a door that is a board itself; RD behind a door card that has a card of its own here.
    await m(([rc, rd]) => {
      map.putForma(rc, [{ id: 'rc1', title: 'RC task' }]);
      map.putForma(rd, [{ id: 'rd1', title: 'RD one' }, { id: 'rd2', title: 'RD two' }]);
      map.editFile(rd, 'rd1', { formaTask: { status: 'done', done: '2026-12-01' } });
      map.editFile(rd, 'rd2', { formaTask: { status: 'done', done: '2026-12-01' } });
      map.addFloating([
        { id: 'rcdoor', title: 'RC', position: { x: 1500, y: 2100 }, formaDoor: { file: rc, id: 'root-' + rc }, formaKanban: { open: true, grouping: 'none' } },
        { id: 'plan3', title: 'Plan 3', position: { x: 1500, y: 2700 }, formaKanban: { open: true, grouping: 'none' }, children: { attached: [
          { id: 'door3', title: 'RD', formaDoor: { file: rd, id: 'root-' + rd }, children: { attached: [{ id: 'c3', title: 'Mine 3' }] } },
        ] } },
      ]);
    }, ['Areas/RC.forma', 'Areas/RD.forma']);
    const onScreen = async (id) => {
      await m(([x, y]) => map.look(x, y, 1), [1500, id === 'rcdoor' ? 2100 : 2700]);
      await page.waitForTimeout(450); await page.waitForTimeout(450);
      const bb = await board(id).boundingBox(), v = await m(() => map.viewport());
      await m(([tx, ty, sc]) => map.look(-tx / sc, -ty / sc, sc), [v.tx + 40 - bb.x, v.ty + 60 - bb.y, v.scale]);
      await page.waitForTimeout(450);
    };
    // + on a board that is itself a door: the new card would sit under the door here, among RC's tasks; refused.
    await onScreen('rcdoor');
    same(await card('rc1').count(), 1, 'a door that is a board lists its file\'s tasks');
    const before3 = await m(() => map.mapText());
    await board('rcdoor').locator('[data-column="backlog"] .fk-add').first().click();
    await page.waitForTimeout(450);
    same(await m(() => map.mapText()), before3, 'no card is added under the door here');
    ok((await m(() => map.notices().join(' | '))).includes('"RC" is a door'), 'and it says so');
    await page.keyboard.press('Escape');
    // The door card RD (Mine 3 Backlog here, RD's two tasks Done: WIP) dragged to Backlog: Backlog by hand, as shown.
    await onScreen('plan3');
    same(await card('door3').locator('xpath=ancestor::*[@data-column][1]').getAttribute('data-column'), 'wip', 'the door card shows its tasks and its own card');
    await drag(card('door3').locator('.fk-text').first(), cell('plan3', 'direct', 'backlog'));
    await m(() => map.doorWritesIdle());
    await page.waitForTimeout(450);
    same((await topic('door3')).formaTask?.manual, 'backlog', 'Backlog by hand on the door, here');
    same(await card('door3').locator('xpath=ancestor::*[@data-column][1]').getAttribute('data-column'), 'backlog', 'and the card stays there');
  });

  await scenario('a door\'s own subtask shown as a card changes column in its lane', async ({ m, page, board, card, cell, cards, drag, topic }) => {
    await doorFiles(m);
    const plan = { ...doorBoard, formaKanban: { open: true, grouping: 'all', subtasks: 'cards' }, children: { attached: [doorBoard.children.attached[0], { ...doorBoard.children.attached[1], children: { attached: [
      { id: 'mine4', title: 'Mine 4', children: { attached: [{ id: 'mine4s', title: 'Mine 4 step' }] } },
    ] } }] } };
    await m((b) => { map.addFloating([b]); map.look(1300, 500, 1); map.select([]); }, plan);
    await page.waitForTimeout(450); await page.waitForTimeout(450);
    const bb = await board('plan').boundingBox(), v = await m(() => map.viewport());
    await m(([tx, ty, sc]) => map.look(-tx / sc, -ty / sc, sc), [v.tx + 40 - bb.x, v.ty + 60 - bb.y, v.scale]);
    await page.waitForTimeout(450);
    ok((await cards('plan', 'door', 'backlog')).includes('mine4s'), 'the step of Mine 4 is a card in the door\'s lane');
    await drag(card('mine4s').locator('.fk-text').first(), cell('plan', 'door', 'wip'));
    await page.waitForTimeout(450);
    same((await topic('mine4s')).formaTask?.status, 'wip', 'it changed column, here');
    ok(!(await m(() => map.notices().join(' | '))).includes('is a door'), 'with no notice');
  });

  // What a board shows and where it is drawn are two things (docs/design/add-view.md): the branch stays on the map as
  // Nodes and a box beside it draws the same tasks as a board.
  const viewOf = (of, display = { grouping: 'all' }) => ({ id: 'boxv', title: 'Research Project · Kanban view', position: { x: 2200, y: 780 }, formaView: { of, as: 'kanban', display } });
  await scenario('one branch on the map and in a board beside it', async ({ m, page, card, board, cell, cards, topic, saved, at, drag }) => {
    await m(([items]) => { map.addFloating(items); map.look(1560, 640, 0.8); map.select([]); }, [[project, viewOf('project')]]);
    const inBox = id => board('boxv').locator('[data-task="' + id + '"]');
    const click = async (p, count = 1) => page.mouse.click(p.x, p.y, { clickCount: count });
    // Brings a board's top-left corner on screen.
    const show = async id => {
      const b = await board(id).boundingBox(), v = await m(() => map.viewport());
      await m(([tx, ty, sc]) => map.look(-tx / sc, -ty / sc, sc), [v.tx + 120 - b.x, v.ty + 60 - b.y, v.scale]);
    };
    same([await board('boxv').count(), await board('project').count()], [1, 0], 'the box is the board; the branch has none');
    same(await board('boxv').locator('.fk-name').innerText(), 'Research Project', 'it is named after the branch it shows');
    same(await cards('boxv', 'review', 'backlog'), ['read'], 'with the branch\'s tasks');
    ok(await m(() => map.rect('Read papers').left > 0), 'and the branch is still drawn as Nodes');

    // A Node pressed on the map is typed in on the map; its card, pressed in the box, in the box. The other one follows.
    await click(await at('Read papers'));
    await page.keyboard.press('F2');
    same([await m(() => map.editing()), await page.locator('.fk-editor').count()], ['Read papers', 0], 'F2 on the Node opens the map\'s own title box');
    await page.keyboard.press('Escape');
    await inBox('read').locator('.fk-text').first().click();
    same(await m(() => map.selected()), ['Read papers'], 'a click on its card selects the same Node');
    await page.keyboard.press('F2');
    const editor = await page.locator('.fk-editor').boundingBox(), there = await inBox('read').boundingBox();
    ok(Math.abs(editor.x - there.x) < 12 && Math.abs(editor.y - there.y) < 12, 'F2 now opens the card editor, over the card');
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('Read five papers');
    await page.keyboard.press('Escape');
    same(await inBox('read').locator('.fk-text').first().innerText(), 'Read five papers', 'the card has the new title');
    ok(await m(() => map.rect('Read five papers').left > 0), 'and so has the Node');

    // A drag in the box changes the Node; a drag out of it does nothing.
    const kids = async id => ((await topic(id)).children?.attached ?? []).map(t => t.id);
    await drag(inBox('read').locator('.fk-text').first(), cell('boxv', 'review', 'done'));
    same((await saved('read')).formaTask.status, 'done', 'a card dropped in Done makes the Node Done');
    await page.keyboard.press('Control+z');
    same((await topic('read')).formaTask, undefined, 'undo takes it back');
    const text = await m(() => map.mapText());
    const edge = await board('boxv').boundingBox();
    await drag(inBox('read').locator('.fk-text').first(), { x: edge.x + 60, y: edge.y + edge.height + 60 });
    same(await m(() => map.mapText()), text, 'a card let go beside the box stays where it is');

    // + makes a Node of the branch, in the row of its lane or right under the branch.
    await cell('boxv', 'write', 'wip').locator('.fk-add').click();
    await page.keyboard.insertText('Methods');
    await page.keyboard.press('Escape');
    const made = (await topic('write')).children.attached.at(-1);
    same([made.title, made.formaTask.status], ['Methods', 'wip'], 'a new card is a Node of the branch');
    ok(await m(() => map.rect('Methods').left > 0), 'drawn on the map');

    // The branch as a board in place too: each has its own Display, and a card is typed in where it was pressed.
    await m(() => { map.select(['Research Project']); map.send({ do: 'toggle-kanban', id: 'project' }); });
    same([await board('boxv').count(), await board('project').count()], [1, 1], 'in place and beside at once');
    await show('boxv');
    await disp(board('boxv'));
    await board('boxv').getByRole('button', { name: 'None', exact: true }).first().click();
    same([await board('boxv').locator('[data-lane-title]').count(), await board('project').locator('[data-lane-title]').count() > 0], [0, true], 'lanes off in the box only');
    same([(await topic('boxv')).formaView.display.grouping, (await topic('project')).formaKanban.grouping ?? 'auto'], ['none', 'auto'], 'kept on the box');
    await shut(board('boxv'));
    for (const where of ['boxv', 'project']) {
      await show(where);
      const c = board(where).locator('[data-task="contact"]');
      await c.locator('.fk-text').first().dblclick();
      const e = await page.locator('.fk-editor').boundingBox(), r = await c.boundingBox();
      ok(Math.abs(e.x - r.x) < 12 && Math.abs(e.y - r.y) < 12, 'a double click types over the card of ' + where);
      await page.keyboard.press('Escape');
    }
    same(await kids('project'), ['review', 'write', 'contact'], 'the branch is as it was');

    // Folded on the map: the box still shows its tasks.
    await m(() => { map.select(['Research Project']); map.send({ do: 'toggle-kanban', id: 'project' }); map.send({ do: 'fold' }); });
    same([await m(() => { try { map.laidOut('Methods'); return true; } catch { return false; } }), await inBox('contact').count()], [false, 1], 'a folded branch stays in its box');
    same(await m(() => map.drawProblems()), [], 'the drawing is what a full draw would show');
  });

  await scenario('Add view: a Kanban beside a branch from the right-click menu', async ({ m, page, board, topic, saved, at }) => {
    await m(([items]) => { map.addFloating(items); map.look(1560, 640, 0.8); map.select([]); }, [[project, { id: 'near', title: 'In the way', position: { x: 2420, y: 1000 } }]]);
    const p = await at('Research Project');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    const before = await m(() => map.mapText());
    await m(() => map.pick(['Add view', 'Kanban']));
    await page.waitForTimeout(500);
    const root = JSON.parse(await m(() => map.current()))[0].rootTopic;
    const box = root.children.detached.find(t => t.formaView);
    same(box.formaView, { of: 'project', as: 'kanban', display: { grouping: 'all', style: 'top' } }, 'one field on a floating Node: which branch, and how');
    same((await saved(box.id)).title, 'Research Project · Kanban view', 'saved, with a name for a Forma that does not know it');
    same(await m(() => map.selected()), ['Research Project · Kanban view'], 'the new box is selected');
    const seen = await board(box.id).boundingBox(), branch = await m(() => ['Research Project', 'Scopus', 'In the way'].map(t => map.laidOut(t)));
    ok(branch.every(r => r.right < seen.x || r.bottom < seen.y || r.top > seen.y + seen.height), 'beside the branch, over nothing');
    const view = page.viewportSize();
    ok(seen.x >= 0 && seen.y >= 0 && seen.x < view.width - 200 && seen.y < view.height - 100, 'and on screen');

    // Its head: the branch's name goes to the branch; Display and ⋯ are the box's own.
    same([await board(box.id).locator('.fk-home').innerText(), await board(box.id).locator('.fk-viewkind').innerText()], ['Research Project', '· Kanban view'], 'named after the branch, then what it is');
    await board(box.id).locator('.fk-morebutton').click();
    same((await m(() => map.menu())).map(i => i.title ?? i), ['Collapse all subtasks', '---', 'Open in map', '---', 'Remove view'], 'the box has a menu of its own, under Collapse all');
    await m(() => map.send({ do: 'undo' }));
    same(await m(() => map.mapText()), before, 'Add view is one undo step');
    await m(() => map.send({ do: 'redo' }));
    await board(box.id).locator('.fk-home').click();
    await page.waitForTimeout(500);
    same(await m(() => map.selectedIds()), ['project'], 'the name goes to the branch on the map');

    // Its corner stays when it gets another size, and with nothing under it is still a box.
    const corner = (await topic(box.id)).position;
    await m(([x, y]) => map.look(x - 60, y - 80, 0.8), [corner.x, corner.y]);
    const at0 = await board(box.id).boundingBox(), handle = { x: at0.x + at0.width - 2, y: at0.y + at0.height / 2 };
    await page.mouse.move(handle.x, handle.y); await page.mouse.down(); await page.mouse.move(handle.x + 60, handle.y, { steps: 4 }); await page.mouse.up();
    const at1 = await board(box.id).boundingBox();
    ok(Math.abs(at1.x - at0.x) < 1 && Math.abs(at1.y - at0.y) < 1 && at1.width > at0.width + 40, 'the right edge makes it wider; its corner stays');
    same([(await topic(box.id)).position, typeof (await topic(box.id)).formaView.width], [corner, 'number'], 'the place in the file is its corner; the width is the box\'s own');
    same(await m(() => map.drawProblems()), [], 'the drawing is what a full draw would show');
  });

  await scenario('a card in a box beside its branch: edges, delete, and Nodes dragged in', async ({ m, page, board, cell, cards, topic, at, drag }) => {
    await m(([items]) => { map.addFloating(items); map.look(1560, 640, 0.8); map.select([]); }, [[project, viewOf('project')]]);
    const inBox = id => board('boxv').locator('[data-task="' + id + '"]');
    const edge = id => inBox(id).getAttribute('data-selected');
    const mapEdge = title => m(t => map.edge(t), title);
    await inBox('read').locator('.fk-text').first().click();
    same([await edge('read'), await mapEdge('Read papers')], ['true', 'pale'], 'picked in the box: the card has the edge, the Node a pale one');
    const p = await at('Read papers');
    await page.mouse.click(p.x, p.y);
    same([await edge('read'), await mapEdge('Read papers')], ['other', 'full'], 'picked on the map: the other way round');

    // A map Node of the branch, let go in the box, moves there; one from elsewhere joins the branch.
    await drag(await at('Contact Dr J'), cell('boxv', 'write', 'wip'));
    same([(await topic('write')).children.attached.map(t => t.id), (await topic('contact')).formaTask.status], [['draft', 'contact'], 'wip'], 'its own Node: into the row and column it was let go in');
    same(await cards('boxv', 'write', 'wip'), ['contact'], 'once in the box');
    await page.keyboard.press('Control+z');

    // Delete on a card deletes the Node; one undo brings both back.
    const text = await m(() => map.mapText());
    await inBox('read').click({ button: 'right' });
    ok((await m(() => map.menu())).some(i => i.title === 'Open in map'), 'a card offers Open in map');
    await inBox('read').locator('.fk-text').first().click();
    await page.keyboard.press('Delete');
    same([await topic('read'), await inBox('read').count()], [null, 0], 'gone from the map and from the box');
    await page.keyboard.press('Control+z');
    same([await m(() => map.mapText()), await inBox('read').count()], [text, 1], 'one undo brings both back');

    // The branch deleted: the box says so; undone, the board is back. Remove view takes the box only.
    await m(() => { map.select(['Research Project']); map.send({ do: 'delete' }); });
    const lost = page.locator('[data-lost-view="boxv"]');
    same([await lost.locator('.fk-losttext').innerText(), await board('boxv').count()], ['Research Project was deleted', 0], 'the box stays and says what happened');
    await page.keyboard.press('Control+z');
    same([await lost.count(), await board('boxv').count()], [0, 1], 'undo: the board is back');
    await m(() => { map.select(['Research Project']); map.send({ do: 'delete' }); });
    await lost.getByRole('button', { name: 'Remove view' }).click();
    same([await topic('boxv'), await lost.count()], [null, 0], 'Remove view');
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');

    // The box deleted: its Nodes stay. It is not copied either.
    await board('boxv').click({ button: 'right', position: { x: 8, y: 8 } });
    same((await m(() => map.menu())).map(i => i.title ?? i), ['Pitch', '---', 'Open in map', '---', 'Remove view', '---', 'Connect to…', 'Boundary'], 'a right-click beside the cards: the box');
    await m(() => map.pick(['Remove view']));
    same([await topic('boxv'), (await topic('project')).children.attached.length], [null, 3], 'the box is gone, the branch is as it was');
    same(await m(() => map.drawProblems()), [], 'the drawing is what a full draw would show');
  });

  await scenario('a card in a box beside a branch that is a Gantt: typing goes where it was pressed', async ({ m, page, board, topic }) => {
    await m(([items]) => { map.addFloating(items); map.look(1560, 640, 0.8); map.select([]); }, [[project, viewOf('project')]]);
    await m(() => map.send({ do: 'toggle-gantt', id: 'project' }));
    await page.waitForTimeout(100);
    const card = board('boxv').locator('[data-task="read"] .fk-text').first(), row = page.locator('[data-local-gantt="project"] [data-gantt-row="read"]');
    same([await card.count(), await row.count()], [1, 1], 'the Node is a card and a row');
    const typing = () => m(() => map.noteEditorOpen());
    await card.click();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    await page.keyboard.press('End');
    await page.keyboard.type(' now');
    await page.keyboard.press('Escape');
    same((await topic('read')).title, 'Read papers now', 'pressed in the box: Enter types in the card');
    await m(() => map.look(1400, 700, 0.6)); await page.waitForTimeout(100);
    const b = await row.boundingBox();
    await page.mouse.click(b.x + 40, b.y + b.height / 2);
    same(await m(() => map.selectedIds()), ['read'], 'the row picked');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    same(await typing(), false, 'pressed in the Gantt: Enter opens nothing, in the box neither');
  });

  await part('phone: Add view shows the branch\'s list, and a tick there is on the map', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2500);
    await page.context().newCDPSession(page); // real Chromium touch, as below
    try {
      const tap = async target => { const b = await target.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(350); };
      const tapNode = async () => { const p = await m(() => map.point('Research Project')); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(350); };
      await m(([items]) => { map.addFloating(items); map.look(1700, 800, 1); map.select([]); }, [[project]]);
      await tapNode();
      await m(() => map.clickButton('⋮'));
      await page.waitForTimeout(100);
      ok((await m(() => map.menu())).some(i => i.title === 'Add view'), '⋮ on a branch offers Add view');
      await m(() => map.pick(['Add view', 'Kanban']));
      await page.waitForTimeout(450);
      const root = JSON.parse(await m(() => map.current()))[0].rootTopic, id = root.children.detached.find(t => t.formaView).id;
      const list = page.locator('[data-local-board="' + id + '"]'), r = await list.boundingBox(), width = page.viewportSize().width;
      ok(Math.abs(r.x - 8) < 2 && Math.abs(r.width - (width - 16)) < 3 && r.y >= 0 && r.y < 120, 'the view goes to the list, as wide as the screen');
      await tap(list.locator('.fsp-tick[data-tick="draft"]'));
      const find2 = async x => find(JSON.parse(await m(() => map.current()))[0].rootTopic, x);
      same((await find2('draft')).formaTask.status, 'done', 'a tick in the list is the Node\'s status');
      await tap(list.locator('[data-task="read"] .fsp-title'));
      ok((await m(() => map.menu())).some(i => i.title === 'Open in map'), 'a tapped card offers Open in map');
      const home = await list.locator('.fk-home').boundingBox();
      ok(home.height >= 43, 'the branch\'s name is a 44 px touch area');
      await tap(list.locator('.fk-home'));
      same(await m(() => map.selectedIds()), ['project'], 'and goes to the branch');
      await m(([box]) => { map.send({ do: 'multi-select' }); map.selectIds(['project', box]); map.clickButton('⋮'); }, [id]);
      await page.waitForTimeout(100);
      same((await m(() => map.menu())).map(i => i.title ?? i), ['Done selecting', '---', 'Connect', 'Boundary'], 'several picked, the box last: ⋮ has no Remove view, which would delete them all');
      await m(() => { map.pick(['Done selecting']); map.selectIds(['project']); });
      await m(([x, y]) => { map.send({ do: 'delete' }); map.look(x - 20, y - 80, 1); }, await find2(id).then(t => [t.position.x, t.position.y]));
      await page.waitForTimeout(100);
      const lost = page.locator('[data-lost-view]');
      ok((await lost.innerText()).startsWith('Research Project was deleted') && (await lost.locator('button').boundingBox()).height >= 43, 'the branch deleted: the box says so, with a button for a finger');
    } finally { await page.close(); }
  });

  await part('phone: a door on a board lists its file\'s tasks, and a tick is written there', async () => {
    const { page, m } = await open(true);
    page.setDefaultTimeout(2500);
    await page.context().newCDPSession(page); // real Chromium touch (a tap on WebKit gives no click here): WebKit skips this part
    try {
      await doorFiles(m);
      await m((b) => { map.addFloating([b]); map.look(1500, 900, 1); map.select([]); }, doorBoard);
      await page.waitForTimeout(450); await page.waitForTimeout(450);
      const tick = page.locator('[data-local-board="plan"] .fsp-tick[data-tick="dry"]');
      same(await tick.count(), 1, 'the task behind the door is in the list, with its tick');
      const text = await m(() => map.mapText());
      // The board's top-left corner brought on screen.
      const b = await page.locator('[data-local-board="plan"]').boundingBox(), v = await m(() => map.viewport());
      await m(([tx, ty, sc]) => map.look(-tx / sc, -ty / sc, sc), [v.tx + 8 - b.x, v.ty + 60 - b.y, v.scale]);
      await page.waitForTimeout(450);
      const r = await tick.boundingBox();
      await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
      await m(() => map.doorWritesIdle());
      await page.waitForTimeout(450);
      same((await m(([p]) => map.taskInFile(p, 'dry'), [RA])).status, 'done', 'the tick is written to RA');
      same(await m(() => map.mapText()), text, 'this map is the same');
    } finally { await page.close(); }
  });
}
