// Links to one line of a note, [[#^k3x9ab|text]] with " ^k3x9ab" at the end of the line (design 2026-12-15,
// docs/design/internal-links.md, "Second step", L1), in the real view with a real mouse and touch: Copy link to line in the
// right-click menu (on the map and in the editor) and a held finger (phone), the line gets an id nobody sees, a click
// brings the line to the middle of the view and flashes it, and a line that was deleted leaves a message.
export async function lineLinkChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const close = (a, b, tol = 4) => Math.abs(a - b) <= tol;
  const LINES = Array.from({ length: 30 }, (_, i) => `line ${i + 1} of the plan`).join('\n');
  const LINK = /^\[\[[^#\]|]+\.forma#\^([a-z0-9]{6})\|(.+)\]\]$/;

  await part('links to a line (desktop)', async () => {
    const { page, m } = await open(false);
    const [tid] = await m(([t]) => map.addNotes([{ text: `Plan\n${t}`, x: 2000, y: 1200, width: 260 }]), [LINES]);
    await m(() => map.look(1900, 1100, 1));
    await settle(page);

    // Right-click on a line: the menu has Copy link to line, and the link is to that line.
    const rightClick = async (p) => {
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await settle(page);
    };
    const l20 = await m(([i]) => map.lineRect(i, 20), [tid]);
    await rightClick(l20);
    ok((await m(() => map.menu())).some((i) => i.title === 'Copy link to line'), 'a right-click on a line: the menu has Copy link to line');
    await m(() => map.pick(['Copy link to line'])); await settle(page);
    const copied = await m(() => map.clipboard());
    const got = LINK.exec(copied);
    ok(got && got[2] === 'line 20 of the plan', `Copy link to line puts a link to the line on the clipboard (${copied})`);
    const id = got?.[1] ?? 'xxxxxx';
    ok((await m(([i]) => map.noteTextOf(i), [tid])).split('\n')[20] === `line 20 of the plan ^${id}`, 'the line has its id at the end of its text');
    ok(!(await m(([i]) => document.querySelector(`g[data-id="${i}"] .fn-note`).textContent.includes('^'), [tid])), 'nobody sees the id on the map');
    // One undo takes the id off again, and a second Copy link to line makes the same link (the line has its id).
    await m(() => map.undo()); await settle(page);
    ok(!(await m(([i]) => map.noteTextOf(i), [tid])).includes('^'), 'undo: the line has no id again');
    await rightClick(await m(([i]) => map.lineRect(i, 20), [tid]));
    await m(() => map.pick(['Copy link to line'])); await settle(page);
    const again = LINK.exec(await m(() => map.clipboard()));
    ok(again && again[2] === 'line 20 of the plan', 'after the undo, the line is linked again');
    const lid = again[1];
    // A line of a note that is not a line (a blank line) has no such item.
    await m(() => map.saveNow());

    // A link to the line, in another note, zoomed out: a click brings the LINE to the middle, at 100%, with a flash.
    const [sid] = await m(([l]) => map.addNotes([{ text: `Go to [[#^${l}|that line]] now`, x: 100, y: 300 }]), [lid]);
    await m(() => map.look(0, 100, 0.5));
    await m(() => map.focus());
    await settle(page);
    same(await m(([i]) => map.linkClasses(i, 'that line'), [sid]), 'fn-a fn-wiki', 'a link to a line that is there is a plain link');
    const before = await m(() => map.viewport());
    const lp = await m(([i]) => map.linkPoint(i, 'that line'), [sid]);
    await page.mouse.click(lp.x, lp.y); await page.waitForTimeout(120);
    ok(await m(() => map.flashShown()), 'the line flashes');
    const fr = await m(() => map.flashRect());
    ok(fr && fr.h < 60, `the flash is around the line, not the whole note (${JSON.stringify(fr)})`);
    await settle(page);
    const view = (await m(() => map.centreOf('note:Plan'))).view;
    const line = await m(([i]) => map.lineRect(i, 20), [tid]);
    ok(close(line.x, view.x, 6) && close(line.y, view.y, 6), `the line is in the middle of the view (${JSON.stringify({ line, view })})`);
    same((await m(() => map.viewport())).scale, 1, 'zoomed out: it goes to 100%');
    same(await m(() => map.selectedIds()), [tid], 'the note is selected');
    await page.waitForFunction(() => !map.flashShown(), null, { timeout: 4000 });
    const back = await m(() => map.backButton());
    ok(back, 'a ← button shows');
    await page.mouse.click(back.x, back.y); await settle(page);
    same(await m(() => map.viewport()), before, '← goes back to where the map was');

    // In the editor: right-click on a line has Copy link to line, Cut, Copy and Paste; the id is put on the line being edited.
    await m(() => map.look(1900, 1100, 1)); await settle(page);
    const l5 = await m(([i]) => map.lineRect(i, 5), [tid]);
    await page.mouse.click(l5.x, l5.y); await settle(page);
    ok(!!(await m(() => map.editing())), 'the note is open for typing');
    const e8 = await m(([i]) => map.lineRect(i, 8), [tid]);
    await rightClick(e8);
    same((await m(() => map.menu())).map((i) => i.title).filter((t) => t), ['Copy link to line', 'Cut', 'Copy', 'Paste'], 'the editor: its right-click menu');
    await m(() => map.pick(['Copy link to line'])); await settle(page);
    const second = LINK.exec(await m(() => map.clipboard()));
    ok(second && second[2] === 'line 8 of the plan' && second[1] !== lid, 'in the editor too: a link to that line, with an id of its own');
    ok(!!(await m(() => map.editing())), '…and the editor stays open');
    // Enter in the middle of the line with the id: the id stays on the first half.
    const e20 = await m(([i]) => map.lineRect(i, 20), [tid]);
    await page.mouse.click(e20.x - e20.w / 2 + 40, e20.y); await settle(page);
    await page.keyboard.press('Enter'); await settle(page);
    await page.keyboard.press('Escape'); await settle(page);
    const text = (await m(([i]) => map.noteTextOf(i), [tid])).split('\n');
    const at = text.findIndex((l) => l.endsWith(` ^${lid}`));
    ok(at === 20 && text[21] !== undefined && !text[21].includes('^') && text.length === 32, `Enter in the middle of a line: the id stays with the first half (${text.slice(19, 23).join(' | ')})`);
    ok(text[8].endsWith(` ^${second[1]}`), 'the editor\'s link to line 8 is saved with its id');

    // The line deleted: the link is struck through, a click says so and moves nothing.
    await m(() => map.look(1900, 1100, 1)); await settle(page);
    const l20b = await m(([i]) => map.lineRect(i, 20), [tid]);
    await page.mouse.click(l20b.x, l20b.y); await settle(page);
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Delete');
    await settle(page);
    await page.keyboard.press('Escape'); await settle(page);
    ok(!(await m(([i]) => map.noteTextOf(i), [tid])).includes(`^${lid}`), 'the line is gone');
    await m(() => map.look(0, 100, 0.5)); await settle(page);
    same(await m(([i]) => map.linkClasses(i, 'that line'), [sid]), 'fn-a fn-wiki fn-broken', 'a link to a line that was deleted is struck through');
    const view2 = await m(() => map.viewport());
    const lp2 = await m(([i]) => map.linkPoint(i, 'that line'), [sid]);
    await page.mouse.click(lp2.x, lp2.y); await settle(page);
    same(await m(() => map.viewport()), view2, 'a click on it moves nothing');
    ok((await m(() => map.notices())).some((t) => t.includes('that line was deleted')), 'a message says the line was deleted');

    // A copy of the whole note has no ids; the original keeps its own.
    await m(() => map.select(['note:Plan']));
    await m(() => map.focus());
    ok(await m(() => map.key('Mod', 'C')), 'copy the note'); await settle(page);
    await m(() => map.select([])); // nothing selected: the paste makes a new note (on a selected note it goes into it)
    await m(() => map.focus());
    ok(await m(() => map.key('Mod', 'V')), 'paste it'); await settle(page);
    const [copy] = await m(() => map.selectedIds());
    ok(copy !== tid && !(await m(([i]) => map.noteTextOf(i), [copy])).includes('^'), 'a copy of a note has no line ids');
    ok((await m(([i]) => map.noteTextOf(i), [tid])).includes(`^${second[1]}`), '…and the original keeps them');
    await page.close();
  });

  await part('links to a line (phone)', async () => {
    const { page, m, at } = await open(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const pg = () => m(() => map.notePage());
    const [tid] = await m(([t]) => map.addNotes([{ text: `Plan\n${t}`, x: 0, y: 1000, width: 300 }]), [LINES]);
    await m(() => map.look(-10, 850, 0.7));
    await settle(page);

    // Open the page (two taps), hold a finger on a line: the menu has Copy link to line; nothing is typed.
    const N = 'note:Plan';
    await tap(await at(N));
    await tap(await at(N));
    ok(await pg() !== null && (await pg()).id === tid, 'phone: the note\'s page is open');
    const target = await m(() => { const l = [...document.querySelectorAll('[data-note-page] .fn-note > .fn-p')][12].getBoundingClientRect(); return { x: l.left + 30, y: l.top + l.height / 2 }; });
    await touch('touchStart', target);
    await page.waitForTimeout(450);
    await touch('touchEnd'); await settle(page);
    const menu = await m(() => map.menu());
    ok(menu && menu.some((i) => i.title === 'Copy link to line'), `phone: a held finger on a line opens its menu (${JSON.stringify(menu)})`);
    same(await m(() => map.editing()), null, 'phone: nothing is being typed');
    ok(!(await m(() => document.querySelector('[data-note-page]').classList.contains('fn-typing'))), 'phone: the page is still reading');
    await m(() => map.pick(['Copy link to line'])); await settle(page);
    const got = LINK.exec(await m(() => map.clipboard()));
    ok(got && got[2] === 'line 12 of the plan', `phone: the link is to that line (${await m(() => map.clipboard())})`);
    ok((await m(([i]) => map.noteTextOf(i), [tid])).includes(`line 12 of the plan ^${got?.[1]}`), 'phone: the line has its id');
    ok(!(await m(() => document.querySelector('[data-note-page] .fn-note').textContent.includes('^'))), 'phone: the id is not shown');
    await m(() => map.closeMenu());
    // The page closes; a link to the line in another note opens the page on that line, with a flash.
    await m(() => document.querySelector('[data-note-page] .fn-page-back, [data-note-page] .fn-page-x').click()); await settle(page);
    const [sid] = await m(([l]) => map.addNotes([{ text: `Go to [[#^${l}|that line]] now`, x: 0, y: 700, width: 300 }]), [got?.[1]]);
    await m(() => map.look(-10, 560, 0.7));
    await settle(page);
    const lp = await m(([i]) => map.linkPoint(i, 'that line'), [sid]);
    const v0 = await m(() => map.viewport());
    await tap(lp);
    const p = await pg();
    ok(p !== null && p.id === tid, 'phone: a tap on the link opens the page of the note');
    const shown = await m(() => {
      const body = document.querySelector('[data-note-page] .fn-page-body').getBoundingClientRect();
      const l = [...document.querySelectorAll('[data-note-page] .fn-note > .fn-p')][12].getBoundingClientRect();
      return { inside: l.top >= body.top && l.bottom <= body.bottom, flash: !!document.querySelector('[data-note-page] .fn-lineflash') };
    });
    ok(shown.inside, 'phone: the page is scrolled to the line');
    ok(shown.flash, 'phone: the line flashes');
    await page.close();
  });
}
