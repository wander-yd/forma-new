// Links to a note or node, [[#^id|text]] (design 2026-12-14, docs/design/internal-links.md), in the real view with a real
// mouse and touch: a click goes to the target (centred, zoomed to 100% only when smaller), the ← button and Alt+←
// come back, Copy link and paste make a link, and a link to something gone shows struck through.
export async function linkChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const close = (a, b, tol = 3) => Math.abs(a - b) <= tol;

  await part('links to notes (desktop)', async () => {
    const { page, m } = await open(false);
    const [tid] = await m(() => map.addNotes([{ text: 'Target note\nbody line', x: 2000, y: 1200 }]));
    const [sid] = await m(([t]) => map.addNotes([{ text: `Go to [[#^${t}|the target]] now and [[#^a1|branch A1]] and [[#^gone|old note]]`, x: 200, y: 300 }]), [tid]);
    await m(() => map.look(0, 100, 0.5));
    await m(() => map.focus());
    await settle(page);

    // The link is a link of its own kind, and the one to something that is not there shows struck through.
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki', 'a link to a note has its own look');
    same(await m(([i]) => map.linkClasses(i, 'old note'), [sid]), 'fn-a fn-wiki fn-broken', 'a link to a note that is not there is struck through');
    ok(!(await m(() => map.backButton())), 'no ← button before a link is followed');

    // A click: the map goes to the target, centred, and 100% since it was zoomed out; the note is not edited.
    const before = await m(() => map.viewport());
    const lp = await m(([i]) => map.linkPoint(i, 'the target'), [sid]);
    await page.mouse.click(lp.x, lp.y); await page.waitForTimeout(120);
    ok(await m(() => map.flashShown()), 'the target flashes');
    await settle(page);
    const c = await m(() => map.centreOf('note:Target note'));
    ok(close(c.box.x, c.view.x) && close(c.box.y, c.view.y), `the target is in the middle (${JSON.stringify(c)})`);
    same((await m(() => map.viewport())).scale, 1, 'zoomed out: it goes to 100%');
    same(await m(() => map.selected()), ['note:Target note'], 'the target is selected');
    same(await m(() => map.editing()), null, 'the note with the link is not edited');
    await page.waitForFunction(() => !map.flashShown(), null, { timeout: 4000 });

    // ← comes back to where it was, with what was selected.
    const back = await m(() => map.backButton());
    ok(back && back.h >= 44, `a ← button shows, 44 px high (${JSON.stringify(back)})`);
    await page.mouse.click(back.x, back.y); await settle(page);
    same(await m(() => map.viewport()), before, '← goes back to the place and zoom from before');
    ok(!(await m(() => map.backButton())), 'the ← button goes when there is nothing to go back to');

    // Alt+← does the same; zoomed in already, the zoom stays.
    await m(() => map.look(0, 100, 2));
    const before2 = await m(() => map.viewport());
    const lp2 = await m(([i]) => map.linkPoint(i, 'the target'), [sid]);
    await page.mouse.click(lp2.x, lp2.y); await settle(page);
    same((await m(() => map.viewport())).scale, 2, 'zoomed in: the zoom stays');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowLeft'); await settle(page);
    same(await m(() => map.viewport()), before2, 'Alt+← goes back');

    // Ctrl+click on a link while the note is being edited follows it too (the editor closes, nothing breaks).
    await m(() => map.look(0, 100, 0.5));
    const edit = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: g.left + 12, y: g.top + 8 }; }, [sid]);
    await page.mouse.click(edit.x, edit.y); await settle(page);
    ok(!!(await m(() => map.editing())), 'the note with links is open for typing');
    const inEditor = await m(() => { const r = document.querySelector('.fn-editor a.fn-wiki').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.keyboard.down('Control');
    await page.mouse.click(inEditor.x, inEditor.y);
    await page.keyboard.up('Control'); await settle(page);
    same(await m(() => map.selected()), ['note:Target note'], 'Ctrl+click on a link in the editor goes to the note');
    same(await m(() => map.editing()), null, '…and the editor is closed');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowLeft'); await settle(page);

    // A link to a node under a folded branch opens the branch.
    await m(() => map.select(['A']));
    await m(() => map.focus());
    await page.keyboard.press('Control+/'); await settle(page);
    ok(!(await m(() => !!document.querySelector('g[data-id="a1"]'))), 'A is folded');
    await m(() => map.look(0, 100, 1));
    const lp3 = await m(([i]) => map.linkPoint(i, 'branch A1'), [sid]);
    await page.mouse.click(lp3.x, lp3.y); await settle(page);
    same(await m(() => map.selected()), ['A1'], 'a link to a node under a folded branch selects it');
    ok(await m(() => !!document.querySelector('g[data-id="a1"]')), '…and opens the branch');

    // A link to something that is gone goes nowhere and leaves no way back.
    await m(() => map.look(0, 100, 1));
    const view1 = await m(() => map.viewport());
    const lp4 = await m(([i]) => map.linkPoint(i, 'old note'), [sid]);
    await page.mouse.click(lp4.x, lp4.y); await settle(page);
    same(await m(() => map.viewport()), view1, 'a link to a note that is gone does not move the map');

    // Deleting the target strikes the link through; undo takes it off again.
    await m(() => map.select(['note:Target note']));
    await m(() => map.focus());
    await page.keyboard.press('Delete'); await settle(page);
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki fn-broken', 'deleting the target strikes the link through');
    await page.keyboard.press('Control+z'); await settle(page);
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki', 'undo brings the link back');

    // Copy link in the right-click menu: a link to the note, with the file's name.
    await m(() => map.look(1800, 1100, 1));
    await settle(page);
    let p = await m(() => map.point('note:Target note'));
    await page.mouse.move(p.x, p.y, { steps: 2 });
    p = await m(() => map.point('note:Target note', 'grip'));
    await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await settle(page);
    ok((await m(() => map.menu())).some((i) => i.title === 'More' && i.sub.some((s) => s.title === 'Copy link')), 'the note\'s menu has Copy link');
    await m(() => map.pick(['More', 'Copy link'])); await settle(page);
    const copied = await m(() => map.clipboard());
    ok(new RegExp(`^\\[\\[[^#\\]|]+\\.forma#\\^${tid}\\|Target note\\]\\]$`).test(copied), `Copy link puts the link on the clipboard (${copied})`);

    // Pasted into a note being edited, it is a link, and the file's own name is not in it.
    await m(() => map.look(0, 100, 1));
    const plain = (await m(() => map.addNotes([{ text: 'Another note', x: 200, y: 520 }])))[0];
    const r = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: g.left + 20, y: g.top + 8 }; }, [plain]);
    await page.mouse.click(r.x, r.y); await settle(page);
    ok(!!(await m(() => map.editing())), 'the note is open for typing');
    await page.keyboard.press('Control+End'); await settle(page); // the caret is at the end before the paste (without the wait the paste could win the race and land after the first letter)
    await m(([t]) => map.pasteText(t), [copied]); await settle(page);
    await page.keyboard.press('Escape'); await settle(page);
    ok((await m(([i]) => map.noteTextOf(i), [plain])).includes(`[[#^${tid}|Target note]]`), `pasted into the same file, the link has no file name (${await m(([i]) => map.noteTextOf(i), [plain])})`);

    // Cut and paste keep the note's id: its links still find it.
    await m(() => map.look(0, 100, 1));
    await m(() => map.select(['note:Target note']));
    await m(() => map.focus());
    ok(await m(() => map.key('Mod', 'X')), 'cut');
    await settle(page);
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki fn-broken', 'cut: the link is struck through while the note is away');
    await m(() => map.focus());
    ok(await m(() => map.key('Mod', 'V')), 'paste'); await settle(page);
    same(await m(([i]) => map.linkClasses(i, 'the target'), [sid]), 'fn-a fn-wiki', 'pasted: the link finds the note again');
    const lp5 = await m(([i]) => map.linkPoint(i, 'the target'), [sid]);
    await page.mouse.click(lp5.x, lp5.y); await settle(page);
    same(await m(() => map.selectedIds()), [tid], 'the pasted note has the id it had');

    await page.close();
  });

  await part('links to notes (phone)', async () => {
    const { page, m } = await open(true);
    const [tid] = await m(() => map.addNotes([{ text: 'Target note\nbody line', x: 1500, y: 900 }]));
    const [sid] = await m(([t]) => map.addNotes([{ text: `Go to [[#^${t}|the target]] now`, x: 100, y: 200 }]), [tid]);
    await m(() => map.look(0, 100, 0.6));
    await settle(page);
    const before = await m(() => map.viewport());
    const lp = await m(([i]) => map.linkPoint(i, 'the target'), [sid]);
    await page.touchscreen.tap(lp.x, lp.y); await settle(page);
    same(await m(() => map.selectedIds()), [tid], 'phone: a tap on the link goes to the note');
    same((await m(() => map.viewport())).scale, 1, 'phone: zoomed out, it goes to 100%');
    const back = await m(() => map.backButton());
    ok(back && back.w >= 44 && back.h >= 44, `phone: a ← button of 44 px (${JSON.stringify(back)})`);
    await page.touchscreen.tap(back.x, back.y); await settle(page);
    same(await m(() => map.viewport()), before, 'phone: ← goes back');
    await page.close();
  });

  await part('links to other files (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => {
      map.putForma('Trips/Japan.forma', [{ id: 'jp1', title: 'Hotels' }, { id: 'jp2', text: 'Tokyo plan\nbody line' }]);
      map.putForma('Archive/Spain.forma', [{ id: 'sp1', text: 'Madrid trip\nbody' }]);
    });
    const [sid] = await m(() => map.addNotes([{
      text: 'Tokyo [[Trips/Japan.forma#^jp2|tokyo link]], hotels [[Japan.forma#^jp1|hotel link]], moved [[Old/Spain.forma#^sp1|spain link]], copied [[#^sp1|copied link]], gone [[Trips/Japan.forma#^nnnnnnnnnnnnnnnnnnnnnnnnnn|gone link]]',
      x: 100, y: 300, width: 900,
    }]));
    await m(() => map.look(0, 100, 1));
    await m(() => map.saveNow());
    await settle(page);

    // A link to a note of another file opens that file and shows the note: centred and selected, with no ← button.
    let lp = await m(([i]) => map.linkPoint(i, 'tokyo link'), [sid]);
    await page.mouse.click(lp.x, lp.y); await settle(page);
    same(await m(() => map.openedFiles()), [{ path: 'Trips/Japan.forma', sub: '#^jp2', newTab: false }], 'the link opens its file, at the note');
    same(await m(() => map.currentPath()), 'Trips/Japan.forma', 'the view shows the other file');
    same(await m(() => map.selectedIds()), ['jp2'], 'the note is selected');
    let c = await m(() => map.centreOf('note:Tokyo plan'));
    ok(close(c.box.x, c.view.x, 4) && close(c.box.y, c.view.y, 4), `…and in the middle (${JSON.stringify(c)})`);
    ok(!(await m(() => map.backButton())), 'no ← button in the new file (Obsidian\'s back goes there)');

    // A name with no folder finds the file as Obsidian does; Ctrl+click opens a new tab.
    await m(() => map.openPath('Map.forma')); await settle(page);
    await m(() => map.look(0, 100, 1)); await settle(page);
    lp = await m(([i]) => map.linkPoint(i, 'hotel link'), [sid]);
    await page.keyboard.down('Control');
    await page.mouse.click(lp.x, lp.y);
    await page.keyboard.up('Control'); await settle(page);
    same((await m(() => map.openedFiles())).at(-1), { path: 'Trips/Japan.forma', sub: '#^jp1', newTab: true }, 'Ctrl+click opens the file in a new tab, at the node');
    same(await m(() => map.selectedIds()), ['jp1'], 'the node is selected');

    // Hover: the title the link leads to now, for this file and for another file (read when the mouse gets there).
    await m(() => map.openPath('Map.forma')); await settle(page);
    await m(() => map.look(0, 100, 1)); await settle(page);
    lp = await m(([i]) => map.linkPoint(i, 'tokyo link'), [sid]);
    await page.mouse.move(lp.x - 5, lp.y); await page.mouse.move(lp.x, lp.y); await settle(page);
    same(await m(([i]) => map.linkTitle(i, 'tokyo link'), [sid]), 'Tokyo plan (Japan.forma)', 'hover: the title in the other file');
    same(await m(([i]) => map.linkTitle(i, 'gone link'), [sid]), '', 'a link to a note nobody has: nothing yet');
    lp = await m(([i]) => map.linkPoint(i, 'gone link'), [sid]);
    await page.mouse.move(lp.x - 3, lp.y); await page.mouse.move(lp.x, lp.y); await settle(page);
    same(await m(([i]) => map.linkTitle(i, 'gone link'), [sid]), 'Cannot find that note', 'hover: a note that is not there');
    // Renaming the file the link names changes nothing in the link's words.
    same(await m(([i]) => map.linkWords(i), [sid]).then((w) => w.slice(0, 2)), ['tokyo link', 'hotel link'], 'the words of a link stay');

    // A link to a file that was moved: found by the note's id in all Forma files, the link is mended, the file opens.
    await m(() => map.saveNow());
    lp = await m(([i]) => map.linkPoint(i, 'spain link'), [sid]);
    await page.mouse.click(lp.x, lp.y); await settle(page);
    same((await m(() => map.openedFiles())).at(-1), { path: 'Archive/Spain.forma', sub: '#^sp1', newTab: false }, 'a moved file: found by the id');
    await m(() => map.openPath('Map.forma')); await settle(page);
    ok((await m(([i]) => map.noteTextOf(i), [sid])).includes('[[Archive/Spain.forma#^sp1|spain link]]'), `the link names the file now (${await m(([i]) => map.noteTextOf(i), [sid])})`);

    // A link copied from another file (it names no file here): found in the file that has it, and mended with its name.
    await m(() => map.look(0, 100, 1)); await settle(page);
    lp = await m(([i]) => map.linkPoint(i, 'copied link'), [sid]);
    await page.mouse.click(lp.x, lp.y); await settle(page);
    same((await m(() => map.openedFiles())).at(-1), { path: 'Archive/Spain.forma', sub: '#^sp1', newTab: false }, 'a link with no file name and no such note here: found in another file');
    await m(() => map.openPath('Map.forma')); await settle(page);
    ok((await m(([i]) => map.noteTextOf(i), [sid])).includes('[[Archive/Spain.forma#^sp1|copied link]]'), 'and mended');

    // A note no file has: a message, nothing moves.
    await m(() => map.look(0, 100, 1)); await settle(page);
    const opened = (await m(() => map.openedFiles())).length;
    lp = await m(([i]) => map.linkPoint(i, 'gone link'), [sid]);
    await page.mouse.click(lp.x, lp.y); await settle(page);
    same((await m(() => map.openedFiles())).length, opened, 'a note that no file has: nothing opens');
    ok((await m(() => map.notices())).some((t) => t.includes('cannot find that note')), 'a message says so');

    // Coming in from an Obsidian note: [[Japan.forma#^jp1]] opens the file and Obsidian passes #^jp1 on.
    await m(() => map.openPath('Trips/Japan.forma')); await settle(page);
    await m(() => map.setSubpath('#^jp2')); await settle(page);
    same(await m(() => map.selectedIds()), ['jp2'], 'a #^id from outside shows that note');
    await page.close();
  });

  await part('link box (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.putForma('Trips/Japan.forma', [{ id: 'jp1', title: 'Hotels' }, { id: 'jp2', text: 'Tokyo plan\nbody line' }]));
    await m(() => map.vaultPut('Daily/Journal.md', [35, 32, 106]));
    const [tid] = await m(() => map.addNotes([{ text: 'Target note\nbody', x: 900, y: 600 }]));
    const [sid] = await m(() => map.addNotes([{ text: 'Link the word here', x: 100, y: 300 }]));
    await m(() => map.look(0, 100, 1)); await settle(page);
    const open1 = async () => {
      const r = await m(([i]) => { const g = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: g.left + 20, y: g.top + 8 }; }, [sid]);
      await page.mouse.click(r.x, r.y); await settle(page);
    };
    await open1();
    // Select "word" and press Ctrl+K: the box has the words, the address and a search.
    await page.keyboard.press('Control+Home');
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+Control+ArrowRight');
    await page.keyboard.press('Control+k'); await settle(page);
    same(await m(() => document.querySelector('.fn-lb-text').value), 'word', 'the selected words are the text to display');
    same(await m(() => document.activeElement?.className), 'fn-lb-addr', 'the address has the focus');
    ok((await m(() => document.querySelectorAll('.fn-lb-hit').length)) > 0, 'the list shows places of this file at once');

    // Search: places of this file first, then other Forma files, then Obsidian notes.
    await page.keyboard.press('Tab');
    await page.keyboard.type('o'); await settle(page);
    const rows = await m(() => [...document.querySelectorAll('.fn-lb-hit')].map((r) => [r.dataset.kind, r.querySelector('.fn-lb-label').textContent, r.querySelector('.fn-lb-detail').textContent]));
    ok(rows.some((r) => r[0] === 'forma' && r[1] === 'Tokyo plan' && r[2] === 'Japan · Japan.forma'), `another file's note is listed with its file (${JSON.stringify(rows)})`);
    ok(rows.findIndex((r) => r[0] === 'forma') > rows.findIndex((r) => r[0] === 'here'), 'this file is listed first');
    await page.keyboard.type('kyo'); await settle(page);
    same(await m(() => [...document.querySelectorAll('.fn-lb-hit .fn-lb-label')].map((r) => r.textContent)), ['Tokyo plan'], 'typing narrows the list');
    await page.keyboard.press('Enter'); await settle(page);
    same(await m(() => document.querySelector('.fn-lb-addr').value), 'Japan.forma › Tokyo plan', 'the picked place shows by name, never by id');
    same(await m(() => document.querySelector('.fn-lb-text').value), 'word', 'the words stay');
    await page.keyboard.press('Enter'); await settle(page);
    ok(!(await m(() => !!document.querySelector('.fn-linkbox'))), 'the box closes');
    await page.keyboard.press('Escape'); await settle(page);
    ok((await m(([i]) => map.noteTextOf(i), [sid])).includes('[[Trips/Japan.forma#^jp2|word]]'), `the words became a link to that place (${await m(([i]) => map.noteTextOf(i), [sid])})`);

    // A place in this file, chosen with the arrow keys, with other words typed: no file name in the link.
    await open1();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Control+k'); await settle(page);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.type('shown words');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    await page.keyboard.type('target'); await settle(page);
    await page.keyboard.press('Enter'); await settle(page);
    await page.keyboard.press('Enter'); await settle(page);
    await page.keyboard.press('Escape'); await settle(page);
    const text = await m(([i]) => map.noteTextOf(i), [sid]);
    ok(text.includes(`[[#^${tid}|shown words]]`), `a place of this file: no file name, the typed words show (${text})`);
    await page.keyboard.press('Escape'); await settle(page);

    // Ctrl+K on that link shows the place by its name; Cancel changes nothing; an empty address takes the link off.
    await open1();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Control+k'); await settle(page);
    same(await m(() => document.querySelector('.fn-lb-addr').value), 'Target note', 'an existing link shows its place by name');
    await page.keyboard.press('Escape'); await settle(page);
    ok(!(await m(() => !!document.querySelector('.fn-linkbox'))), 'Escape closes the box');
    ok(!!(await m(() => map.editing())), 'the note is still open for typing');
    await page.keyboard.press('Escape'); await settle(page);
    same(await m(([i]) => map.noteTextOf(i), [sid]), text, 'Escape changes nothing');
    await open1();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Control+k'); await settle(page);
    await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
    await page.keyboard.press('Enter'); await settle(page);
    await page.keyboard.press('Escape'); await settle(page);
    ok(!(await m(([i]) => map.noteTextOf(i), [sid])).includes(`#^${tid}`), 'an empty address takes the link off');
    await open1();

    // An Obsidian note is listed too, as its link name.
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Control+k'); await settle(page);
    await page.keyboard.press('Tab');
    await page.keyboard.type('journal'); await settle(page);
    same(await m(() => [...document.querySelectorAll('.fn-lb-hit')].map((r) => [r.dataset.kind, r.querySelector('.fn-lb-label').textContent])), [['note', 'Journal']], 'an Obsidian note is listed');
    // Nothing found and Enter: nothing happens. A press on the box's empty space keeps it open. Tab to Cancel and Enter cancels.
    await page.keyboard.type('zzzzz'); await settle(page);
    await page.keyboard.press('Enter'); await settle(page);
    ok(await m(() => !!document.querySelector('.fn-linkbox')), 'Enter with nothing found leaves the box open');
    const gap = await m(() => { const r = document.querySelector('.fn-linkbox').getBoundingClientRect(); return { x: r.left + 3, y: r.top + 3 }; });
    await page.mouse.click(gap.x, gap.y); await settle(page);
    ok(await m(() => !!document.querySelector('.fn-linkbox')), 'a click on the box\'s empty space keeps it open');
    await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.type('https://example.com/x');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    same(await m(() => document.activeElement?.className), 'fn-lb-cancel', 'Tab reaches Cancel');
    await page.keyboard.press('Enter'); await settle(page);
    ok(!(await m(() => !!document.querySelector('.fn-linkbox'))), 'Enter on Cancel closes the box');
    await page.keyboard.press('Escape'); await settle(page);
    ok(!(await m(([i]) => map.noteTextOf(i), [sid])).includes('example.com/x'), 'Enter on Cancel does not make the link');
    await page.close();
  });

  await part('links to other files (phone)', async () => {
    const { page, m } = await open(true);
    await m(() => map.putForma('Trips/Japan.forma', [{ id: 'jp2', text: 'Tokyo plan\nbody line' }]));
    const [sid] = await m(() => map.addNotes([{ text: 'Go [[Trips/Japan.forma#^jp2|to Tokyo]] now', x: 100, y: 200 }]));
    await m(() => map.look(0, 100, 0.8));
    await settle(page);
    const lp = await m(([i]) => map.linkPoint(i, 'to Tokyo'), [sid]);
    await page.touchscreen.tap(lp.x, lp.y); await settle(page);
    same(await m(() => map.openedFiles()), [{ path: 'Trips/Japan.forma', sub: '#^jp2', newTab: false }], 'phone: a tap on a link to another file opens it at the note');
    same(await m(() => map.selectedIds()), ['jp2'], 'phone: the note is selected');
    await page.close();
  });
}
