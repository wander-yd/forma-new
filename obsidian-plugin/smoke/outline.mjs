// The Forma outline side panel (docs/design/outline-view.md, O2; src/outline/): the Nodes as a list that follows the open
// space, a click goes there on the map (Alt+← comes back), a filter, folds of its own, only the rows in sight drawn.
// Real mouse and keys in the real view; the panel stands at the right edge of the page in place of Obsidian's sidebar.
export async function outlineChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const rows = (m) => m(() => map.outlineRows());
  const texts = async (m) => (await rows(m)).map((r) => r.text);
  const tapRow = async (page, m, text, part = 'row') => { const p = await m(([t, k]) => map.outlinePoint(t, k), [text, part]); await page.mouse.click(p.x, p.y); await settle(page); };

  await part('outline panel: rows, click goes there and Alt+← back, follows the selection (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.outlineOpen());
    await settle(page);
    same(await texts(m), ['Central', 'A', 'A1', 'A2', 'B', 'Floating', 'Shopping'], 'the central Node, the main branches open to level 2, the floating note last');
    const first = await rows(m);
    same(first.map((r) => r.level), [1, 2, 3, 3, 2, 1, 2], 'indented by level');
    same([first[1].dot, first[4].dot].map((x) => x !== ''), [true, true], 'a branch has its colour dot');
    ok(first[1].dot !== first[4].dot, 'the two branches have different colours');
    const file = await m(() => map.current());

    // A click on a row: the Node is selected and in the middle of the map; the file is untouched.
    await m(() => map.look(0, 0, 0.5));
    const away = await m(() => map.viewport());
    await tapRow(page, m, 'A2');
    same(await m(() => map.selected()), ['A2'], 'the Node is selected on the map');
    const c = await m(() => map.centreOf('A2'));
    ok(Math.abs(c.box.x - c.view.x) <= 3 && Math.abs(c.box.y - c.view.y) <= 3, `and in the middle (${JSON.stringify(c)})`);
    same(await m(() => map.current()), file, 'the file is not changed');
    ok((await rows(m)).find((r) => r.text === 'A2').selected, 'its row is the lit one');
    await page.keyboard.press('Alt+ArrowLeft'); await settle(page);
    same(await m(() => map.viewport()), away, 'Alt+← goes back to where the map was');

    // A Node chosen on the map is lit in the outline.
    await m(() => map.select(['B'])); await settle(page);
    same((await rows(m)).filter((r) => r.selected).map((r) => r.text), ['B'], 'selecting on the map lights the row');
    // A new Node shows up (the list follows the document).
    await m(() => map.addLeaf('b', 'Fresh')); await settle(page);
    same(await texts(m), ['Central', 'A', 'A1', 'A2', 'B', 'Fresh', 'Floating', 'Shopping'], 'a Node added to the map is in the list');
    await page.close();
  });

  await part('outline panel: its own folds, kept on this device; the map is not folded (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.graft('a2', { id: 'x', title: 'X', children: { attached: [{ id: 'y', title: 'Y' }] } }));
    await m(() => map.select([]));
    await m(() => map.outlineOpen());
    await settle(page);
    same(await texts(m), ['Central', 'A', 'A1', 'A2', 'B', 'Floating', 'Shopping'], 'level 3 is folded to start with');
    const file = await m(() => map.current());
    // The twisty of A2 opens it in the outline only.
    await tapRow(page, m, 'A2', 'twisty');
    same(await texts(m), ['Central', 'A', 'A1', 'A2', 'X', 'B', 'Floating', 'Shopping'], 'the twisty opens a Node');
    same(await m(() => map.current()), file, 'the file is not changed (no fold written)');
    same(await m(() => map.selected()), [], 'a twisty does not select or go anywhere');
    // The map's own fold does not touch the outline either: fold A on the map (Ctrl+/).
    await m(() => map.select(['A'])); await m(() => map.focus());
    await page.keyboard.press('Control+/'); await settle(page);
    ok(!(await m(() => !!document.querySelector('g[data-id="a2"]'))), 'A is folded on the map');
    same((await texts(m)).slice(0, 5), ['Central', 'A', 'A1', 'A2', 'X'], 'the outline still lists what is under A');
    // Closing A in the outline hides its rows there.
    await tapRow(page, m, 'A', 'twisty');
    same(await texts(m), ['Central', 'A', 'B', 'Floating', 'Shopping'], 'closing a Node hides its rows');
    // Reopened on this device: the folds are as they were left.
    await m(() => map.outlineOpen()); await settle(page);
    same(await texts(m), ['Central', 'A', 'B', 'Floating', 'Shopping'], 'the outline remembers its folds');
    await page.close();
  });

  await part('outline panel: a Node under folded rows is shown when the map selects it; filter; Enter goes there (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.graft('a2', { id: 'x', title: 'X', children: { attached: [{ id: 'y', title: 'Y' }] } }));
    await m(() => map.outlineOpen());
    await settle(page);
    await m(() => map.select(['Y'])); await settle(page);
    same(await texts(m), ['Central', 'A', 'A1', 'A2', 'X', 'Y', 'B', 'Floating', 'Shopping'], 'the row of a Node chosen on the map is there: what is above it opened');
    same((await rows(m)).filter((r) => r.selected).map((r) => r.text), ['Y']);

    // The filter: typing keeps the matches and what is above them, marks the letters; folds do not matter.
    const f = await m(() => map.outlinePoint('', 'filter'));
    await page.mouse.click(f.x, f.y);
    await page.keyboard.type('a1'); await settle(page);
    same(await texts(m), ['Central', 'A', 'A1'], 'the Nodes with the words and the Nodes above them');
    same((await rows(m)).find((r) => r.text === 'A1').marks, ['A1'], 'the match is marked');
    same((await rows(m)).map((r) => r.twisty), ['', '', ''], 'no twisties while filtering');
    await page.keyboard.press('Control+a'); await page.keyboard.type('zzzz'); await settle(page);
    same([await m(() => map.outlineNotice()), (await rows(m)).length], ['Nothing found', 0], 'no match says so');
    await page.keyboard.press('Control+a'); await page.keyboard.type('Y'); await settle(page);
    same(await texts(m), ['Central', 'A', 'A2', 'X', 'Y'], 'a deep match shows the way to it');
    // Enter goes to the first match.
    await page.keyboard.press('Enter'); await settle(page);
    same(await m(() => map.selected()), ['Y'], 'Enter goes to the first match');
    // Escape empties the filter.
    await page.mouse.click(f.x, f.y);
    await page.keyboard.press('Escape'); await settle(page);
    same(await m(() => document.querySelector('#smoke-outline .fn-outline-filter').value), '', 'Escape clears the filter');
    ok((await texts(m)).includes('B'), 'and the whole list is back');
    // A Node chosen on the map while a filter is on is not lost: when the filter ends its row is there and lit.
    await tapRow(page, m, 'A2', 'twisty');
    ok(!(await texts(m)).includes('Y'), 'A2 closed: Y has no row');
    await page.mouse.click(f.x, f.y);
    await page.keyboard.type('B'); await settle(page);
    await m(() => map.select(['A1'])); await m(() => map.select(['Y'])); await settle(page);
    await page.keyboard.press('Escape'); await settle(page);
    same((await rows(m)).filter((r) => r.selected).map((r) => r.text), ['Y'], 'the filter ended: the Node chosen meanwhile has its row, lit');
    // The list's own keys leave Alt+← alone (Obsidian's way back).
    await m(() => map.outlineFocusList());
    await page.keyboard.press('Alt+ArrowLeft'); await settle(page);
    same((await texts(m)).includes('Y'), true, 'Alt+← in the list does not fold or move');
    await page.close();
  });

  await part('outline panel: only the rows in sight are drawn (1,000 rows)', async () => {
    const { page, m } = await open(false);
    await m(() => map.seedBig('tall'));
    await m(() => map.outlineOpen());
    await settle(page);
    const a = await m(() => map.outlineDrawn());
    ok(a.height >= 1000 * 26, `the list is as tall as all its rows (${a.height})`);
    ok(a.rows > 0 && a.rows < 80, `but only the rows in sight are drawn (${a.rows})`);
    await m(() => map.outlineScroll(20000)); await settle(page);
    const rs = await texts(m);
    ok(rs.includes('row770') || rs.some((x) => /^row7[0-9][0-9]$/.test(x)), `scrolled down: rows from the middle (${rs[0]} ...)`);
    ok((await m(() => map.outlineDrawn())).rows < 80, 'still few rows drawn');
    // A click on a far row goes there.
    const last = rs[Math.floor(rs.length / 2)];
    await tapRow(page, m, last);
    same(await m(() => map.selected()), [last], 'a row far down goes to its Node');
    // A Node chosen on the map far from what the list shows: the list scrolls to its row.
    await m(() => map.outlineScroll(0)); await settle(page);
    await m(() => map.select(['row900'])); await settle(page);
    ok((await rows(m)).some((r) => r.text === 'row900' && r.selected), 'the list scrolls to the row of a Node chosen on the map');
    // The keyboard: the filter hands over to the list with Down; Down, Down, Enter goes to the second row.
    await m(() => map.outlineScroll(0)); await settle(page);
    const f = await m(() => map.outlinePoint('', 'filter'));
    await page.mouse.click(f.x, f.y);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await settle(page);
    same(await m(() => map.selected()), ['A'], 'Down, Down, Enter: the second row (Down in the filter is the first row, the central Node)');
    await page.close();
  });

  await part('outline panel: with no space to follow it says so (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.outlineOpen());
    await settle(page);
    ok((await rows(m)).length > 0, 'rows with a space open');
    await m(() => map.outlineDetach());
    await settle(page);
    same([(await rows(m)).length, await m(() => map.outlineNotice())], [0, 'Open a Forma space to see its outline.'], 'no space: a hint, no rows');
    await page.close();
  });
}
