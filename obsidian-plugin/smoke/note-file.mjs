// A note box whose words are in an .md of the vault (docs/design/embedded-markdown.md, EM3; src/mapview/notefiles.ts): made
// from the menu, typed in where it stands, opened from its page mark, folded away when it is long, grey while the file is
// not there, and brought back; then the same for Nodes and boards (EM4). Real mouse, keys and touch in the real view; the
// files are the stand-in's.
export async function noteFileChecks({ part, open, ok, same }) {
  /** [text]: a note box with it, somewhere free. Returns its id. */
  const box = (m, text, more = {}) => m(([t, o]) => map.addNotes([{ text: t, x: 260, y: 300, ...o }])[0], [text, more]);
  const file = (m, id) => m((i) => map.noteFile(i), id);
  const settle = async (page, m) => { await page.waitForTimeout(450); await m(() => map.noteFilesIdle()); await page.waitForTimeout(100); };
  const rect = (m, id) => m((i) => map.noteBox(i), id);
  const same2 = (a, b) => Math.abs(a - b) < 1.5;

  await part('note file: turn a note box into an .md, type in it, bring it back (desktop)', async () => {
    const { page, m } = await open(false);
    const id = await box(m, 'Trip plan\n- [ ] book the hotel\nbring a map');
    await settle(page, m);
    const was = await rect(m, id);
    const menu = async (path) => { const r = await rect(m, id); await m(([x, y]) => map.contextMenu(x, y), [r.left + 30, r.top + 12]); await m((p) => map.pick(p), path); await settle(page, m); };
    await menu(['Turn into', 'Turn into Markdown file']);
    const md = 'Trip plan.md';
    same(await m((p) => map.textOf(p), md), 'Trip plan\n- [ ] book the hotel\nbring a map\n', 'the words are in a file named after the first line, beside the map');
    let f = await file(m, id);
    same([f.file, f.state, f.text], [md, 'open', 'Trip plan\n- [ ] book the hotel\nbring a map'], 'the box shows them');
    same(f.saved, { title: 'Trip plan', doc: md }, 'the map has the name only');
    const now = await rect(m, id);
    ok(same2(now.left, was.left) && same2(now.top, was.top) && same2(now.right, was.right) && same2(now.bottom, was.bottom), `it stays where and as big as it was (${JSON.stringify([was, now])})`);
    ok((await m(() => map.notices())).at(-1).includes(md), 'a notice names the file');
    // Ctrl+Z does not bring the words into the map again: the undo starts at the file.
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle(page, m);
    same((await file(m, id)).file, md, 'no undo step');

    // Its page mark opens the file in a new tab.
    const mark = await m((i) => map.noteFilePoint(i, 'open'), id);
    await page.mouse.click(mark.x, mark.y); await settle(page, m);
    same((await m(() => map.openedFiles())).at(-1), { path: md, sub: null, newTab: true }, 'a click on the page mark opens the file in a new tab');

    // Typed in where it stands; the file gets it, and Ctrl+Z reaches the file.
    await page.mouse.dblclick(now.left + 40, now.bottom - 14); await page.waitForTimeout(450);
    await page.keyboard.press('End'); await page.keyboard.type(' and water');
    await page.keyboard.press('Escape'); await settle(page, m);
    same(await m((p) => map.textOf(p), md), 'Trip plan\n- [ ] book the hotel\nbring a map and water\n', 'what is typed in the box is in the file');
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle(page, m);
    same(await m((p) => map.textOf(p), md), 'Trip plan\n- [ ] book the hotel\nbring a map\n', 'Ctrl+Z takes it back there too');
    // Changed in Obsidian: the box shows it.
    await m((p) => map.putText(p, 'Trip plan\n- [x] book the hotel\nbring a map\n'), md); await settle(page, m);
    same((await file(m, id)).text, 'Trip plan\n- [x] book the hotel\nbring a map', 'a change from outside shows');
    // Changed on two devices: what Syncthing left beside the file is merged into it, and goes to the trash (file-sync.md §7).
    const beside = 'Trip plan.sync-conflict-20261225-131300-ABCDEFG.md';
    await m(([p, q]) => { map.putText(q, 'Trip plan\n- [ ] book the hotel\n- [ ] ask Ann\nbring a map\n'); map.putText(p, 'Trip plan\n- [x] book the hotel\nbring a map\npassport\n'); }, [md, beside]); await settle(page, m);
    same((await file(m, id)).text, 'Trip plan\n- [x] book the hotel\n- [ ] ask Ann\nbring a map\npassport', 'the box shows what both devices wrote');
    same(await m((p) => map.hasFile(p), beside), false, 'the conflict copy is in the trash');
    ok((await m(() => map.notices())).some((n) => n.includes(beside) && /merged in and moved to the trash/.test(n)), 'and a notice says so');
    await m((p) => map.putText(p, 'Trip plan\n- [x] book the hotel\nbring a map\n'), md); await settle(page, m);
    // Tab and Enter make no Node of it.
    await m((i) => map.selectIds([i]), id); await m(() => map.focus());
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await settle(page, m);
    same((await file(m, id))?.file, md, 'Tab and Enter leave it alone');
    await page.keyboard.press('Escape');

    await menu(['Bring back into this map']);
    f = await file(m, id);
    same([f.file, f.text, f.saved.doc], [null, 'Trip plan\n- [x] book the hotel\nbring a map', null], 'the words are in the map again');
    same(await m((p) => map.hasFile(p), md), false, 'nothing else needs the file: it is in the trash');
    const back = await rect(m, id);
    ok(same2(back.left, was.left) && same2(back.top, was.top), `and it did not move (${JSON.stringify([was, back])})`);
    await page.close();
  });

  await part('note file: a long one is folded away, a missing one is grey (desktop)', async () => {
    const { page, m } = await open(false);
    const md = 'Long.md', long = `Long\n${Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n')}`;
    const id = await box(m, long);
    await m((i) => map.send({ do: 'doc', act: 'make', id: i }), id); await settle(page, m);
    let f = await file(m, id);
    same([f.file, f.row, f.h], [md, 'more', 600], 'a long text is 600 high, with Show all under it');
    await m((i) => { const r = map.noteFile(i); map.look(200, 280 + r.h - 300, 1); }, id); await page.waitForTimeout(200);
    const more = await m((i) => map.noteFilePoint(i, 'more'), id);
    await page.mouse.click(more.x, more.y); await settle(page, m);
    f = await file(m, id);
    ok(f.row === 'less' && f.h > 900, `Show all shows all of it (${f.h})`);
    await m((i) => map.send({ do: 'select', ids: [i] }), id);
    await m((i) => { const r = map.noteFile(i); map.look(200, 280 + r.h - 300, 1); }, id); await page.waitForTimeout(200);
    const less = await m((i) => map.noteFilePoint(i, 'less'), id);
    await page.mouse.click(less.x, less.y); await settle(page, m);
    same((await file(m, id)).h, 600, 'Show less folds it away');
    const r = await rect(m, id);
    ok(r.bottom > 0 && r.top < 800, 'and the box is in view');

    // The file is gone (synced away, moved by hand): a grey box, nothing written; it comes back by itself.
    const saved = await m(() => map.textOf('Long.md'));
    await m(() => map.putText('Long.md', null)); await settle(page, m);
    f = await file(m, id);
    same([f.state, f.row, f.saved.doc], ['gone', 'choose', md], 'grey, with Choose file…');
    await m(() => map.look(200, 280, 1)); await page.waitForTimeout(200);
    const g = await rect(m, id);
    await page.mouse.dblclick(g.left + 40, g.top + 14); await settle(page, m);
    same([await m(() => map.editing()), await m(() => map.hasFile('Long.md'))], [null, false], 'nothing to type in, and no file is made');
    await m((t) => map.putText('Long.md', t), saved); await settle(page, m);
    same((await file(m, id)).state, 'open', 'it is back when the file is');
    // Moved while nobody looked: found by what it held, when it is the only one.
    await m(() => map.putText('Long.md', null)); await settle(page, m);
    await m((t) => map.putText('Notes/Renamed.md', t), saved); await settle(page, m); await settle(page, m);
    f = await file(m, id);
    same([f.file, f.state, f.saved.doc], ['Notes/Renamed.md', 'open', 'Notes/Renamed.md'], 'a moved file is found again');
    // Another one chosen by hand.
    await m(() => { map.putText('Notes/Renamed.md', null); map.putText('Other.md', 'Quite another note\n'); }); await settle(page, m);
    const choose = await m((i) => map.noteFilePoint(i, 'choose'), id);
    await page.mouse.click(choose.x, choose.y); await settle(page, m);
    await page.keyboard.type('Other'); await page.keyboard.press('Enter'); await settle(page, m);
    f = await file(m, id);
    same([f.file, f.state, f.text], ['Other.md', 'open', 'Quite another note'], 'Choose file… shows the one picked');
    // Deleting the box leaves the file.
    await m((i) => map.selectIds([i]), id); await m(() => map.focus()); await page.keyboard.press('Delete'); await settle(page, m);
    same(await m(() => map.textOf('Other.md')), 'Quite another note\n', 'a deleted box leaves its file');
    ok((await m(() => map.notices())).at(-1).includes('Other.md'), 'and a notice says so');
    await page.close();
  });

  await part('note file: a file something else needs is asked about (desktop)', async () => {
    const { page, m } = await open(false);
    const id = await box(m, 'Shared words');
    await m((i) => map.send({ do: 'doc', act: 'make', id: i }), id); await settle(page, m);
    await m(() => { map.putText('Shared words.md', '---\nstatus: draft\n---\nShared words\n'); map.putText('Diary.md', 'see [[Shared words]]\n'); }); await settle(page, m);
    same((await file(m, id)).text, 'Shared words', 'the properties are not shown in the box');
    await m((i) => map.send({ do: 'doc', act: 'back', id: i }), id); await page.waitForTimeout(450);
    const d = (await m(() => map.dialogs())).at(-1);
    ok(d && d.text.includes('properties') && d.text.includes('Diary.md'), `the window says why (${JSON.stringify(d)})`);
    await page.keyboard.press('Enter'); await settle(page, m);
    const f = await file(m, id);
    same([f.file, f.text, await m(() => map.textOf('Shared words.md'))], [null, 'Shared words', '---\nstatus: draft\n---\nShared words\n'], 'Enter keeps the file, and the words are in the map');
    await page.close();
  });

  await part('note file: make, read, type and bring back with a finger (phone)', async () => {
    const { page, m } = await open(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page, m); };
    const id = await box(m, 'Buy\n- eggs', { x: 0, y: 1000, width: 180 });
    await m(() => map.look(-60, 900, 1)); await settle(page, m);
    const mid = async () => { const r = await rect(m, id); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
    await tap(await mid());
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Turn into Markdown file'])); await settle(page, m);
    same(await m(() => map.textOf('Buy.md')), 'Buy\n- eggs\n', 'the ⋮ menu makes the file');
    // The page mark of the selected note takes a finger, and opens the file.
    const mark = await m((i) => map.noteFilePoint(i, 'open'), id);
    ok(mark.w >= 43 && mark.h >= 43, `44 px for a finger (${mark.w} x ${mark.h})`);
    await tap(mark);
    same((await m(() => map.openedFiles())).at(-1), { path: 'Buy.md', sub: null, newTab: true }, 'a tap on the page mark opens the file');
    // The note page: named after the file; a tick and typing go into the file.
    await tap(await mid());
    if (!(await m(() => map.notePage()))) await tap(await mid());
    const p = await m(() => map.notePage());
    same([p?.id, p?.label], [id, 'Buy'], 'the note page names the file');
    await tap(await m(() => map.pagePoint('.fn-li', 0)));
    await page.keyboard.press('End'); await page.keyboard.type(' and milk');
    await m(() => document.querySelector('[data-note-page] .fn-page-back').click()); await settle(page, m);
    same(await m(() => map.textOf('Buy.md')), 'Buy\n- eggs and milk\n', 'what is typed in the page is in the file');
    // Gone: no page opens, Choose file… is there.
    await m(() => map.putText('Buy.md', null)); await settle(page, m);
    await tap(await mid()); await tap(await mid());
    same([(await file(m, id)).state, await m(() => map.notePage())], ['gone', null], 'a missing file has no page to read');
    await m(() => map.putText('Buy.md', 'Buy\n- eggs and milk\n')); await settle(page, m);
    await m((i) => map.selectIds([i]), id); await settle(page, m);
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Bring back into this map'])); await settle(page, m);
    const f = await file(m, id);
    same([f.file, f.text, await m(() => map.hasFile('Buy.md'))], [null, 'Buy\n- eggs and milk', false], 'the ⋮ menu brings it back');
    await page.close();
  });

  /** Picks [path] in the right-click menu of the Node [title] (or, for a board, of its name). */
  const nodeMenu = async (page, m, p, path) => { await page.mouse.click(p.x, p.y, { button: 'right' }); await m((x) => map.pick(x), path); await settle(page, m); };
  const mid = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  const mid2 = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const last = async (m) => (await m(() => map.notices())).at(-1) ?? '';

  await part('note file: a Node and what is under it as an .md, and back (desktop)', async () => {
    const { page, m, at } = await open(false);
    await m(() => { map.selectIds(['a1']); map.send({ do: 'status', status: 'done' }); }); await settle(page, m);
    await nodeMenu(page, m, await at('A'), ['Turn into', 'Turn into Markdown file']);
    const md = 'A.md', text = () => m((p) => map.textOf(p), md);
    same(await text(), '- [x] A1\n- [ ] A2\n', 'the file is named after the Node and holds what is under it');
    ok((await last(m)).includes(md), 'a notice names the file');
    same((await file(m, 'a')).saved, { title: 'A', doc: md }, 'the map has the name only');
    same(await m(() => map.kidsOf('a').length), 2, 'and still shows the Nodes');
    // The md mark opens it.
    const mark = await m(() => map.noteFilePoint('a', 'open'));
    ok(mark, 'the Node wears a mark');
    await page.mouse.click(mark.x, mark.y); await settle(page, m);
    same((await m(() => map.openedFiles())).at(-1), { path: md, sub: null, newTab: true }, 'a click on it opens the file in a new tab');
    // Typed on the map, undone, and typed in Obsidian.
    await page.mouse.dblclick(...Object.values(await at('A2'))); await page.waitForTimeout(300);
    await page.keyboard.press('End'); await page.keyboard.type(' now'); await page.keyboard.press('Enter'); await settle(page, m);
    same(await text(), '- [x] A1\n- [ ] A2 now\n', 'a title typed on the map is in the file');
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle(page, m);
    same(await text(), '- [x] A1\n- [ ] A2\n', 'Ctrl+Z takes it back there too');
    await m((p) => map.putText(p, '- [x] A1\n- [ ] A2\n\t- deep\n'), md); await settle(page, m);
    ok((await at('deep')).x > (await at('A2')).x, 'a line added in Obsidian is a Node');
    // Gone: the Nodes are not here, the mark asks for a file, and nothing is written; then it is back.
    const saved = await text();
    await m((p) => map.putText(p, null), md); await settle(page, m);
    const choose = await m(() => map.noteFilePoint('a', 'choose'));
    same([!!choose, await m(() => map.kidsOf('a').length), await m((p) => map.hasFile(p), md)], [true, 0, false], 'a missing file: md? on the Node, no Nodes under it, no file made');
    await m(([p, t]) => map.putText(p, t), [md, saved]); await settle(page, m);
    same(await m(() => map.kidsOf('a').length), 2, 'they are back when the file is');
    await nodeMenu(page, m, await at('A'), ['Bring back into this map']);
    same([await m(() => map.noteFilePoint('a', 'open')), await m(() => map.kidsOf('a').length), await m((p) => map.hasFile(p), md)], [null, 2, false], 'brought back: no mark, the Nodes are the map\'s, the file is in the trash');
    await page.close();
  });

  await part('note file: a board as an .md, shown another way, and back (desktop)', async () => {
    const { page, m, at } = await open(false);
    await m(() => {
      map.addFloating([{ id: 'plan', title: 'Plan', position: { x: 600, y: 300 }, children: { attached: [
        { id: 'l1', title: 'Write', children: { attached: [{ id: 'c1', title: 'Draft', children: { attached: [{ id: 's1', title: 'Outline', formaTask: { status: 'wip' } }] } }, { id: 'c2', title: 'Check' }] } },
        { id: 'l2', title: 'Print', children: { attached: [{ id: 'c3', title: 'Copy', formaTask: { status: 'done' } }] } },
      ] } }]);
      map.lookAt('Plan');
    }); await settle(page, m);
    await nodeMenu(page, m, await at('Plan'), ['Turn into', 'Turn into Kanban']);
    const board = page.locator('[data-local-board="plan"]'), name = async () => mid2(await board.locator('.fk-name').boundingBox());
    await nodeMenu(page, m, await name(), ['Turn into', 'Turn into Markdown file']);
    const md = 'Plan.md', text = () => m((p) => map.textOf(p), md), words = '## Write\n- [/] Draft\n\t- [/] Outline\n- [ ] Check\n## Print\n- [x] Copy\n';
    same((await text()).replace(/\n\n+/g, '\n'), words, 'lanes are headings, cards are tasks');
    ok(await m(() => map.noteFilePoint('plan', 'open')), 'the board wears the md mark');
    // A card dragged to another column on the map; one ticked in Obsidian.
    const from = mid2(await board.locator('[data-task="c2"]').boundingBox()), to = mid2(await board.locator('[data-task="c3"]').boundingBox());
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 12 }); await page.mouse.up(); await settle(page, m);
    ok(/## Print[^#]*- \[x\] Check/.test(await text()), `a card dragged onto one in Done is ticked and under that heading in the file (${await text()})`);
    await m(([p, t]) => map.putText(p, t), [md, (await text()).replace('- [x] Copy', '- [ ] Copy\n- [/] Bind')]); await settle(page, m);
    same(await board.getByText('Bind').count(), 1, 'a line added in Obsidian is a card');
    // Shown as Nodes: the same file.
    await nodeMenu(page, m, await name(), ['Turn into', 'Turn into Mind Map']);
    same([await board.count(), (await file(m, 'plan')).file, (await text()).includes('- [/] Bind')], [0, md, true], 'as Nodes it is the same file');
    ok(await m(() => map.noteFilePoint('plan', 'open')), 'with the mark on the Node');
    await m(() => map.send({ do: 'doc', act: 'back', id: 'plan' })); await settle(page, m);
    same([(await file(m, 'plan')).file, await m((p) => map.hasFile(p), md)], [null, false], 'and back into the map');
    await page.close();
  });

  await part('note file: a branch that holds an .md goes to its own Forma file and comes back (desktop)', async () => {
    const { page, m, at } = await open(false);
    const doors = async () => { await settle(page, m); await m(() => map.doorsIdle()); await settle(page, m); };
    await m(() => { map.addLeaf('a1', 'Deep'); map.lookAt('A'); }); await settle(page, m);
    await nodeMenu(page, m, await at('A1'), ['Turn into', 'Turn into Markdown file']);
    same(await m(() => map.textOf('A1.md')), '- Deep\n', 'the file of the Node inside');
    await nodeMenu(page, m, await at('A'), ['Move to its own file']); await doors();
    const files = Object.keys(await m(() => map.vaultFiles())).filter((f) => f.endsWith('.forma'));
    ok((await m(() => map.doorOf('a')))?.file === 'A.forma' && files.includes('A.forma'), `the branch is a file of its own (${JSON.stringify([files, await last(m)])})`);
    same([await m(() => map.textOf('A1.md')), await m(() => map.kidsInFile('A.forma', 'a1'))], ['- Deep\n', []], 'the words are still in the .md, not in the new Forma file');
    await nodeMenu(page, m, await at('A'), ['Bring back into this map']); await doors();
    const f = await file(m, 'a1');
    same([f?.file, await m(() => map.kidsOf('a1').length), await m(() => map.textOf('A1.md'))], ['A1.md', 1, '- Deep\n'], 'back, it shows the same file');
    await page.close();
  });

  await part('note file: a Node as an .md with a finger (phone)', async () => {
    const { page, m, at } = await open(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page, m); };
    await m(() => map.lookAt('A')); await settle(page, m);
    await tap(await at('A'));
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Turn into Markdown file'])); await settle(page, m);
    same(await m(() => map.textOf('A.md')), '- A1\n- A2\n', 'the ⋮ menu makes the file');
    const mark = await m(() => map.noteFilePoint('a', 'open'));
    ok(mark && mark.w >= 43 && mark.h >= 43, `44 px for a finger (${JSON.stringify(mark)})`);
    const box = await m(() => map.rect('A'));
    ok(mark.x > mid(box).x, 'and the Node itself can still be tapped');
    await tap(mark);
    same((await m(() => map.openedFiles())).at(-1), { path: 'A.md', sub: null, newTab: true }, 'a tap on it opens the file');
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Bring back into this map'])); await settle(page, m);
    same([await m(() => map.noteFilePoint('a', 'open')), await m(() => map.kidsOf('a').length), await m(() => map.hasFile('A.md'))], [null, 2, false], 'the ⋮ menu brings it back');
    await page.close();
  });

  await part('note file: a note from the vault is dragged in from the file list, or picked with Add Markdown file… (desktop)', async () => {
    const { page, m } = await open(false);
    // Written as another app may: Windows line ends, properties, a task, no newline at the end.
    const text = '---\r\nstatus: draft\r\n---\r\nMy old note\r\n\r\n- [ ] not done\r\nlast line';
    await m((t) => { map.putText('Notes/Old.md', t); map.putText('Second.md', 'Second note\n'); }, text);
    const boxes = () => m(() => map.mapText().match(/"formaDoc"/g)?.length ?? 0);
    const from = await m(() => map.listFile('Notes/Old.md'));
    const to = { x: 340, y: 560 };
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up(); await settle(page, m);
    const id = await m(() => map.selectedIds()[0]);
    let f = await file(m, id);
    same([f?.file, f?.state, f?.saved.title], ['Notes/Old.md', 'open', 'Old'], 'a box that shows the dropped file');
    ok(f.text.startsWith('My old note') && !f.text.includes('status:'), `with its words, not its properties (${JSON.stringify(f.text)})`);
    const r = await rect(m, id);
    ok(Math.abs(r.left - to.x) < 3 && Math.abs(r.top - to.y) < 3, `where it was let go (${JSON.stringify([to, r])})`);
    same(await m(() => map.textOf('Notes/Old.md')), text, 'the file is as it was, byte for byte');
    same((await m(() => map.openedFiles())).length, 0, 'and it was not opened instead');
    // Again: not twice.
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    await page.mouse.move(to.x + 60, to.y - 200, { steps: 8 }); await page.mouse.up(); await settle(page, m);
    same(await boxes(), 1, 'one box for one file');
    ok((await last(m)).includes('already'), 'and it says so');
    // One undo step, which leaves the file.
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle(page, m);
    same([await boxes(), await m(() => map.textOf('Notes/Old.md'))], [0, text], 'Ctrl+Z takes the box away and leaves the file');
    // Add Markdown file… on the empty space (far from the map, so that nothing is in the way).
    await m(() => map.look(-60, 900, 1)); await settle(page, m);
    await page.mouse.click(to.x, to.y, { button: 'right' }); await m(() => map.pick(['Add Markdown file…'])); await settle(page, m);
    await page.keyboard.type('Second'); await page.keyboard.press('Enter'); await settle(page, m);
    const second = await m(() => map.selectedIds()[0]);
    f = await file(m, second);
    same([f?.file, f?.text], ['Second.md', 'Second note'], 'Add Markdown file… shows the one picked');
    const s = await rect(m, second);
    ok(Math.abs(s.left - to.x) < 3 && Math.abs(s.top - to.y) < 3, `where the menu was opened (${JSON.stringify([to, s])})`);
    // It was in the vault before: bringing it back asks before the file could go.
    await m((i) => map.send({ do: 'doc', act: 'back', id: i }), second); await page.waitForTimeout(450);
    const d = (await m(() => map.dialogs())).at(-1);
    ok(d && d.text.includes('before you put it into a space'), `asked first (${JSON.stringify(d)})`);
    await page.keyboard.press('Enter'); await settle(page, m);
    same(await m(() => map.textOf('Second.md')), 'Second note\n', 'and Enter keeps the file');
    await page.close();
  });

  await part('note file: Add Markdown file… with a finger (phone)', async () => {
    const { page, m } = await open(true);
    await m(() => map.putText('From vault.md', 'From the vault\nsecond line\n'));
    await m(() => map.look(-60, 900, 1)); await settle(page, m);
    await page.touchscreen.tap(200, 500); await settle(page, m);
    const button = page.locator('button:visible', { hasText: 'Add Markdown file…' });
    const b = await button.boundingBox();
    ok(b && b.height >= 43 && b.width >= 43, `a tap on the empty space offers Add Markdown file…, big enough for a finger (${JSON.stringify(b)})`);
    const off = await page.locator('button:visible').evaluateAll((all) => all.filter((e) => ['New note', 'New Node', 'New flowchart', 'Paste', 'Add Markdown file…', 'Add files…', 'Boundary here', 'Sprint', 'Share…'].includes(e.textContent)).map((e) => e.getBoundingClientRect()).filter((r) => r.left < 0 || r.right > window.innerWidth).length);
    same(off, 0, 'the whole menu is on the screen');
    await button.tap(); await settle(page, m);
    const line = await page.getByText('From vault', { exact: false }).last().boundingBox();
    await page.touchscreen.tap(line.x + line.width / 2, line.y + line.height / 2); await settle(page, m);
    const id = await m(() => map.selectedIds()[0]);
    const f = await file(m, id);
    same([f?.file, f?.state], ['From vault.md', 'open'], 'the picked note is in the space');
    const r = await rect(m, id);
    ok(r.left >= 0 && r.left < 390 && r.top >= 0 && r.top < 800, `and on the screen (${JSON.stringify(r)})`);
    same(await m(() => map.textOf('From vault.md')), 'From the vault\nsecond line\n', 'the file is as it was');
    await page.close();
  });

  const PROPS = '---\n# mine\ntopic: "[[Sleep]]"   # main\nrelated_to:\n  - "[[Memory]]"\ndone: false\n---\n';

  await part('note file: properties shown and changed where the box is (desktop)', async () => {
    const { page, m, at } = await open(false);
    const id = await box(m, 'Study\nnotes', { x: 320, y: 320 });
    await m((i) => map.send({ do: 'doc', act: 'make', id: i }), id); await settle(page, m);
    await m(([p, t]) => { map.putText('Dreams.md', 'x\n'); map.putText(p, t); }, ['Study.md', `${PROPS}Study\nnotes\n`]); await settle(page, m);
    const row = await m((i) => map.noteFilePoint(i, 'props'), id);
    ok(row, 'a box whose file has properties has a row for them');
    same(await page.locator('[data-forma="note-doc"][data-act="props"]').textContent().then((t) => t.includes('Properties (3)')), true, 'it says how many');
    await page.mouse.click(row.x, row.y); await page.waitForTimeout(300);
    const win = page.locator('.fn-props'), field = (k) => win.locator(`[data-prop="${k}"]`);
    same(await field('topic').locator('input').inputValue(), '[[Sleep]]', 'the window shows the values');
    // A link picked from the list typed for.
    const topic = field('topic').locator('input');
    await topic.click(); await topic.press('Control+a'); await page.keyboard.type('[[Dre'); await page.waitForTimeout(100);
    same(await win.locator('.forma-inline-row').first().getAttribute('data-row'), 'Dreams', '[[ offers the notes');
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await settle(page, m);
    const text = () => m(() => map.textOf('Study.md'));
    const want = (p) => `${p}Study\nnotes\n`;
    same(await text(), want(PROPS.replace('[[Sleep]]', '[[Dreams]]')), 'only that line of the file changes');
    await field('done').locator('input').click(); await settle(page, m);
    await field('related_to').locator('.fn-propadd').fill('[[Naps]]'); await page.keyboard.press('Enter'); await settle(page, m);
    await win.getByPlaceholder('New property').fill('rating'); await win.getByPlaceholder('Value').fill('5'); await page.keyboard.press('Enter'); await settle(page, m);
    const after = PROPS.replace('[[Sleep]]', '[[Dreams]]').replace('"[[Memory]]"\n', '"[[Memory]]"\n  - "[[Naps]]"\n').replace('done: false\n', 'done: true\nrating: 5\n');
    same(await text(), want(after), 'a tick, a link added to a list and a new property');
    // A link opens what it names.
    await field('related_to').getByRole('button', { name: 'Open Memory' }).click(); await settle(page, m);
    same([await win.count(), (await m(() => map.vaultLinks())).at(-1)], [0, 'Memory'], 'a click on a link closes the window and opens the note');
    // Words still in a field are written when the window closes.
    await page.mouse.click(...Object.values(await m((i) => map.noteFilePoint(i, 'props'), id)).slice(0, 2)); await page.waitForTimeout(300);
    await field('done').locator('.fn-propremove').click(); await settle(page, m);
    await field('rating').locator('input').fill('4');
    await page.keyboard.press('Escape'); await settle(page, m);
    same(await win.count(), 0, 'Escape closes the window');
    same(await text(), want(after.replace('done: true\n', '').replace('rating: 5', 'rating: 4')), 'a changed field and a removed property');
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle(page, m);
    same(await text(), want(after.replace('done: true\n', '')), 'Ctrl+Z takes back the last change only');
    // Escape puts the list of notes away and not the window; a date being retyped is not lost; the × of a list takes a
    // click while words wait in its field.
    await m((p) => map.putText(p, '---\ndue: 2026-12-24\ntags:\n  - study\n---\nStudy\nnotes\n'), 'Study.md'); await settle(page, m);
    const again = await m((i) => map.noteFilePoint(i, 'props'), id);
    await page.mouse.click(again.x, again.y); await page.waitForTimeout(300);
    const tags = field('tags').locator('.fn-propadd'), due = field('due').locator('input');
    await tags.click(); await page.keyboard.type('[[Dre'); await page.waitForTimeout(100);
    await page.keyboard.press('Escape'); await settle(page, m);
    same([await win.count(), await win.locator('.forma-inline-row').first().isVisible().catch(() => false)], [1, false], 'Escape closes the list only');
    await tags.fill(''); await due.focus(); await page.keyboard.press('Backspace'); await settle(page, m);
    same([await due.getAttribute('type'), (await text()).includes('due: 2026-12-24')], ['date', true], 'a date half typed is not written');
    await tags.click(); await page.keyboard.type('x');
    await field('tags').getByRole('button', { name: 'Take out study' }).click(); await settle(page, m);
    ok(!(await text()).includes('study'), `the × takes its item out (${await text()})`);
    await page.keyboard.press('Escape'); await settle(page, m);
    same(await text(), '---\ndue: 2026-12-24\ntags:\n  - x\n---\nStudy\nnotes\n', 'and the words that waited are added');

    // A Node that shows a file has the row too, and the board keeps its place above it.
    await nodeMenu(page, m, await at('A'), ['Turn into', 'Turn into Markdown file']);
    await m(([p, t]) => map.putText(p, t), ['A.md', `${PROPS}- [x] A1\n- [ ] A2\n`]); await settle(page, m);
    const node = await m(() => map.noteFilePoint('a', 'props'));
    ok(node, 'the Node has the row');
    await page.mouse.click(node.x, node.y); await page.waitForTimeout(300);
    same(await win.locator('.fn-proprow').count(), 3, 'and it opens the window');
    await page.close();
  });

  await part('note file: properties with a finger (phone)', async () => {
    const { page, m } = await open(true);
    const id = await box(m, 'Buy', { x: 0, y: 1000, width: 180 });
    await m(() => map.look(-60, 900, 1)); await settle(page, m);
    await m((i) => map.send({ do: 'doc', act: 'make', id: i }), id); await settle(page, m);
    await m(([p, t]) => map.putText(p, t), ['Buy.md', `${PROPS}Buy\n`]); await settle(page, m);
    // As the file's mark: a finger selects the box, and then its row takes a finger's 44 px.
    const words = await rect(m, id);
    await page.touchscreen.tap((words.left + words.right) / 2, words.top + 12); await settle(page, m);
    const row = await m((i) => map.noteFilePoint(i, 'props'), id);
    ok(row && row.h >= 43, `the row of the selected box takes a finger (${row?.h})`);
    await page.touchscreen.tap(row.x, row.y); await page.waitForTimeout(300);
    const done = page.locator('.fn-props [data-prop="done"] input');
    same(await done.count(), 1, 'a tap on the row opens the window');
    await done.tap(); await settle(page, m);
    same(await m(() => map.textOf('Buy.md')), `${PROPS.replace('done: false', 'done: true')}Buy\n`, 'and a tap ticks it in the file');
    const small = await page.locator('.fn-props button, .fn-props input[type=text]').evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height < 43).length);
    same(small, 0, 'every button and field takes a finger');
    const tick = await page.locator('.fn-props .fn-propcheck').boundingBox();
    ok(tick && tick.width >= 43 && tick.height >= 43, `so does a tick box (${tick?.width} x ${tick?.height})`);
    await page.close();
  });
}
