// Quick keys on hover (design 2026-12-15, docs/design/typing-tags-priority.md, I1): with the mouse resting on a Node, a card
// or a note box, a plain key sets its priority (1 2 3, 0), status (B W D) or opens Tags… (T). Real mouse and real keys.
export async function hoverKeyChecks({ part, open, ok, same }) {
  const find = (t, id) => {
    if (t.id === id) return t;
    for (const c of [...(t.children?.attached ?? []), ...(t.children?.detached ?? [])]) { const h = find(c, id); if (h) return h; }
    return null;
  };

  await part('hover keys (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const over = async (title) => { const p = await at(title); await page.mouse.move(p.x, p.y, { steps: 2 }); };
    const press = async (k) => { await m(() => map.focus()); await page.keyboard.press(k); await settle(); };
    const badges = () => m(() => map.badges());
    const priorities = () => m(() => map.priorities());
    const boxOpen = () => m(() => !!document.querySelector('.forma-tagbox'));

    // Mouse on a Node that is not selected: the key acts on it alone, and the selection stays.
    await m(() => map.select(['B']));
    await over('A1');
    await press('2');
    same(await priorities(), { A1: '2' }, 'hover A1, key 2: priority 2 on A1 only');
    same(await m(() => map.selected()), ['B'], 'the selection did not change');
    await press('2');
    same(await priorities(), {}, 'the same key again takes it off');
    await press('Digit3');
    same(await priorities(), { A1: '3' }, 'key 3');
    await press('0');
    same(await priorities(), {}, '0 clears it');

    // One undo step per key.
    await press('1');
    await m(() => map.undo()); await settle();
    same(await priorities(), {}, 'one undo takes a priority key back');
    await m(() => map.redo()); await settle();
    same(await priorities(), { A1: '1' }, 'and redo puts it back');

    // Status keys.
    await press('w');
    same((await badges()).A1, 'wip', 'W: WIP');
    await press('d');
    same((await badges()).A1, 'done', 'D: Done');
    await press('d');
    ok((await badges()).A1 !== 'done', 'D on a Done Node: Backlog');
    await press('w'); await press('b');
    ok((await badges()).A1 !== 'wip', 'B: Backlog');

    // The mouse on a Node that is in the selection: all the selected get it.
    await m(() => map.select(['A1', 'A2']));
    await over('A2');
    await press('d');
    const done = await badges();
    same([done.A1, done.A2], ['done', 'done'], 'hover on one of two selected: both selected get Done');

    // Nothing under the mouse: the selection.
    await page.mouse.move(40, 760, { steps: 2 });
    await m(() => map.select(['B']));
    await press('w');
    same((await badges()).B, 'wip', 'the mouse on blank space: the selection takes the key');

    // What cannot take it does nothing: the central Node takes no priority or status, a note box takes only tags.
    await over('Central');
    await press('1'); await press('d');
    same(await priorities(), { A1: '1' }, 'the central Node takes no priority');
    ok((await badges()).Central === undefined, 'and no status');
    const note = await m(() => map.noteIds()[0]);
    await m((id) => { const r = document.querySelector(`g[data-id="${id}"]`).getBoundingClientRect(); window.__noteAt = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, note);
    const np = await m(() => window.__noteAt);
    await page.mouse.move(np.x, np.y, { steps: 2 });
    const before = await m(() => map.current());
    await press('1'); await press('d'); await press('w');
    same(await m(() => map.current()), before, 'a note box takes neither priority nor status');

    // T opens the tag box for what is under the mouse.
    await over('A2');
    await press('t');
    ok(await boxOpen(), 'T opens Tags…');
    await page.keyboard.type('Waiting'); await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.labels('A2')), ['Waiting'], 'the tag goes on the Node under the mouse');
    same(await m(() => map.labels('B')), [], 'not on the selection that was elsewhere');
    await page.keyboard.press('Escape'); await settle();
    await page.mouse.move(np.x, np.y, { steps: 2 });
    await press('t');
    ok(await boxOpen(), 'T on a note box opens Tags… too');
    await page.keyboard.press('Escape'); await settle();

    // Never with a modifier (Ctrl+1 is the to-do key in a note; Ctrl+D etc. are Obsidian's), never while a title is typed.
    await over('A1');
    await m(() => map.focus());
    await page.keyboard.press('Control+2'); await settle();
    same(await priorities(), { A1: '1' }, 'Ctrl+2 does nothing here');
    await m(() => map.select(['A1']));
    await page.keyboard.press('F2'); await settle();
    await page.keyboard.type('2dw1t'); await settle();
    ok(!(await boxOpen()), 'typing in a title opens no tag box');
    same(await priorities(), { A1: '1' }, 'and sets no priority');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk]', 'Escape threw the typed text away: the words are as they were');
    await page.close();
  });

  await part('hover keys on cards (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.addFloating([{ id: 'project', title: 'Research Project', position: { x: 1800, y: 1000 }, children: { attached: [
      { id: 'read', title: 'Read papers' }, { id: 'write', title: 'Write up' }, { id: 'done1', title: 'Collect data', formaTask: { status: 'done' } },
    ] } }]));
    await m(() => map.look(1200, 600, 1));
    const p = await at('Research Project');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Kanban']));
    await settle();
    const card = (id) => page.locator(`[data-task="${id}"]`);
    const hover = async (id) => { const b = await card(id).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 2 }); };
    const topic = async (id) => find(JSON.parse(await m(() => map.current()))[0].rootTopic, id);
    const press = async (k) => { await m(() => map.focus()); await page.keyboard.press(k); await settle(); };

    await hover('read');
    await press('w');
    same((await topic('read')).formaTask?.status, 'wip', 'hover a card, W: it is WIP (its board column follows)');
    ok(await page.locator('[data-column="wip"] [data-task="read"]').count() === 1, 'the card sits in the WIP column');
    await hover('read'); // the card moved to another column: the mouse follows it
    await press('d');
    same((await topic('read')).formaTask?.status, 'done', 'D: Done');
    await hover('read');
    await press('d');
    ok((await topic('read')).formaTask?.status !== 'done', 'D on a Done card: back to Backlog');
    await hover('write');
    await press('1');
    same((await topic('write')).markers?.map((x) => x.markerId), ['priority-1'], 'hover another card, 1: it gets priority 1');
    same((await topic('read')).markers, undefined, 'the first card is untouched');
    await m(() => map.undo()); await settle();
    same((await topic('write')).markers, undefined, 'one undo takes it back');
    await page.close();
  });

  await part('hover keys on Sprint cards (desktop)', async () => {
    const { page, m } = await open(false);
    page.setDefaultTimeout(2800);
    const settle = () => page.waitForTimeout(450);
    try {
      await m(() => map.setMaster(true));
      await m(() => map.look(-200, -150, 1));
      await settle();
      await page.mouse.move(420, 430, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(() => map.contextMenu(420, 430));
      await m(() => map.pick(['New Sprint here…']));
      await m(() => map.fillSprint({ Goal: 'Gym started' }));
      await settle();
      await m(() => { map.select(['A1', 'A2']); map.pinSelected(); map.select([]); });
      await settle();
      const card = (id) => page.locator(`.fsb [data-scard="${id}"]`);
      const hover = async (id) => { const b = await card(id).boundingBox(); await page.mouse.move(b.x + 16, b.y + 12, { steps: 2 }); };
      const press = async (k) => { await m(() => map.focus()); await page.keyboard.press(k); await settle(); };
      await hover('a1');
      await press('w');
      same(await page.locator('.fsb [data-column="wip"] [data-scard]').count(), 1, 'hover a Sprint card, W: it moves to the WIP column');
      same((await m(() => map.badges())).A1, 'wip', 'it is the Node status');
      await hover('a2');
      await press('3');
      same(await m(() => map.priorities()), { A2: '3' }, 'hover the other card, 3: priority 3 on it only');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });
}
