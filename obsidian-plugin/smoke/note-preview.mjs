// The page icon after the title of a Node that has a note, and the window that shows the note when the mouse rests on
// the Node (design docs/design/note-preview.md, PR NP1 + NP2). Real mouse and touch in the real view.
import { hoverTiming } from './hover-timing.mjs';

const NOTE = 'First **bold** words\n\n| col | other |\n|---|---|\n| 1 | 2 |\n\n- [ ] a to-do\n- item two';

export async function notePreviewChecks({ part, open, ok, same }) {
  const still = (a, b) => ['tx', 'ty', 'scale'].every((k) => Math.abs(a[k] - b[k]) < 0.01);

  await part('note icon and window (desktop)', async () => {
    const { page, m, at } = await open(false);
    const wait = (ms) => page.waitForTimeout(ms);
    // (map units: the screen size over the zoom, which the test changes)
    const size = (title) => m((t) => { const r = map.rect(t), k = map.viewport().scale; return { w: (r.right - r.left) / k, h: (r.bottom - r.top) / k }; }, title);
    const moveTo = async (p) => { await page.mouse.move(p.x, p.y, { steps: 3 }); };
    const preview = () => m(() => map.preview());

    // A Node with no note has no icon; giving it a note adds the icon inside the Node, makes it wider, and the view stays.
    ok((await m(() => map.noteMark('A1'))) === null, 'no note, no icon');
    const view0 = await m(() => map.viewport());
    const width0 = (await size('A1')).w;
    await m((t) => map.setNoteOf('A1', t), NOTE); await wait(450);
    const mark = await m(() => map.noteMark('A1'));
    ok(mark !== null && mark.inside, 'a Node with a note shows the icon inside its outline');
    ok(mark.w > 8 && mark.w < 20, `the icon is about 14 px (${mark.w})`);
    const width1 = (await size('A1')).w;
    ok(Math.abs(width1 - width0 - 20) < 1, `the Node is 20 px wider (${width0} → ${width1})`);
    ok(still(view0, await m(() => map.viewport())), 'the view did not move');
    same(await m(() => map.overlaps()), [], 'nothing overlaps after the Node widened');
    ok((await m(() => map.noteMark('A2'))) === null && (await m(() => map.noteMark('Central'))) === null, 'only the Node with a note has an icon');
    ok((await m(() => map.noteMark('note:Shopping'))) === null, 'a note box has no icon (its text is in view)');

    // Resting on the Node for half a second opens the window; before that nothing shows.
    const a1 = await at('A1', 'left');
    // (the delays are read from the page's clock: a slow machine cannot run past a fixed wait; see hover-timing.mjs)
    const timing = hoverTiming(page, wait, '.fn-preview');
    const opened = await timing.opens(() => moveTo(a1));
    ok(opened !== null && opened >= 500, `no window before the mouse has rested 0.5 s (it opened after ${opened} ms)`);
    const w1 = await preview();
    ok(w1 !== null && w1.id !== '', 'resting on the Node opens the window');
    same([w1.title, w1.tables, w1.strong, w1.boxes], ['A1', 1, 1, 1], 'it shows the title, the formatted text, the table and the to-do box');
    ok(w1.text.includes('a to-do') && w1.text.includes('item two'), 'the whole note is there');
    ok(w1.w >= 240 && w1.w <= 421 && w1.h <= 361, `its size is within the limits (${w1.w} x ${w1.h})`);
    const rectA1 = await m(() => map.rect('A1'));
    ok(w1.x >= rectA1.right || w1.x + w1.w <= rectA1.left, 'it sits beside the Node, not over it');
    ok(Math.abs(w1.y - rectA1.top) < 2 || w1.y > 4, 'its top is level with the Node (or kept inside the view)');
    ok(still(view0, await m(() => map.viewport())), 'opening the window did not move the map');

    // The mouse can cross to the window and stay; leaving both closes it after 0.3 s.
    await moveTo({ x: w1.x + 20, y: w1.y + 20 }); await wait(600);
    ok((await preview()) !== null, 'the window stays while the mouse is in it');
    const closed = await timing.closes(() => moveTo({ x: 5, y: 700 }));
    ok(closed !== null && closed >= 300, `it closes only after 0.3 s away (${closed} ms)`);
    ok((await preview()) === null, 'it closes when the mouse has left the Node and the window');

    // On the icon it opens after 0.2 s.
    const icon = await m(() => map.noteMark('A1'));
    const iconOpened = await timing.opens(() => moveTo({ x: icon.x + icon.w / 2, y: icon.y + icon.h / 2 }));
    ok(iconOpened !== null && iconOpened >= 200, `icon: not before 0.2 s (it opened after ${iconOpened} ms)`);
    ok((await preview()) !== null, 'resting on the icon opens it after 0.2 s');

    // The window is the same size at any zoom (screen pixels); the map zooming closes it.
    const sizeBefore = await preview();
    await m(() => map.key('Mod', '=')); await wait(450);
    ok((await preview()) === null, 'a zoom closes the window');
    const a1z = await at('A1', 'left');
    await moveTo({ x: a1z.x + 3, y: a1z.y + 2 }); await moveTo(a1z); await wait(700);
    const zoomed = await preview();
    ok(zoomed !== null, 'it opens again at the new zoom');
    same([Math.round(zoomed.w), Math.round(zoomed.h)], [Math.round(sizeBefore.w), Math.round(sizeBefore.h)], 'and is the same size at any zoom');
    await m(() => map.key('Mod', '0')); await wait(450);

    // Esc closes it, and it does not come back while the mouse stays on that Node.
    const a1b = await at('A1', 'left');
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a1b); await wait(700);
    ok((await preview()) !== null, 'open again');
    await m(() => map.focus());
    await page.keyboard.press('Escape'); await wait(50);
    ok((await preview()) === null, 'Esc closes the window');
    await page.mouse.move(a1b.x + 2, a1b.y + 1); await wait(900);
    ok((await preview()) === null, 'it stays closed while the mouse stays on that Node');
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a1b); await wait(700);
    ok((await preview()) !== null, 'it opens again after the mouse went elsewhere');

    // A press on the map closes it; the wheel (a pan) closes it.
    await page.mouse.down(); await page.mouse.up(); await wait(50);
    ok((await preview()) === null, 'a click closes the window');
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a1b); await wait(700);
    ok((await preview()) !== null, 'open for the wheel');
    await page.mouse.wheel(0, 60); await wait(100);
    ok((await preview()) === null, 'a pan closes the window');

    // A change to the Node's note (an undo, another tab) while the window is open closes it: it never shows an old note.
    const a1d = await at('A1', 'left');
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a1d); await wait(700);
    ok((await preview()) !== null, 'open before the note changes');
    await m((t) => map.setNoteOf('A1', t), 'A different note now'); await wait(100);
    ok((await preview()) === null, 'a change to the note closes the window');
    await m(() => map.undo()); await wait(450);

    // Another Node with a note: the window switches at once. A Node with none closes it.
    await m((t) => map.setNoteOf('A2', t), 'A short note'); await wait(450);
    const a1c = await at('A1', 'left');
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a1c); await wait(700);
    const first = await preview();
    const a2 = await at('A2', 'left');
    await moveTo(a2); await wait(60);
    const second = await preview();
    ok(second !== null && second.id !== first.id && second.title === 'A2', 'moving to another Node with a note switches at once');
    await moveTo(await at('B', 'left')); await wait(450);
    ok((await preview()) === null, 'a Node with no note closes it');

    // Not while a Node is being dragged, a title is typed, or a button is down.
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await m(() => map.select(['A1'])); await m(() => map.focus());
    const typedFrom = (await size('A1')).w;
    await page.keyboard.press('F2'); await wait(450);
    ok(Math.abs((await size('A1')).w - typedFrom) < 1, 'the Node keeps its width (icon room too) while its title is typed');
    await moveTo(a2); await wait(900);
    ok((await preview()) === null, 'no window while a title is being typed');
    await page.keyboard.press('Escape'); await wait(450);
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await page.mouse.move(a2.x, a2.y); await page.mouse.down(); await wait(900);
    ok((await preview()) === null, 'no window while a button is down');
    await page.mouse.up(); await wait(450);

    // A long note scrolls inside the window and the wheel over it scrolls the window, not the map.
    await m((t) => map.setNoteOf('A2', t), Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n')); await wait(450);
    const a2b = await at('A2', 'left');
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a2b); await wait(700);
    const long = await preview();
    ok(long !== null && long.h <= 361 && long.scrolls, `a long note is cut at 360 px and scrolls (${long?.h})`);
    const vp = await m(() => map.viewport());
    await moveTo({ x: long.x + 30, y: long.y + 40 });
    await page.mouse.wheel(0, 80); await wait(100);
    ok(still(vp, await m(() => map.viewport())), 'the wheel over the window does not pan the map');
    ok((await preview()) !== null, '… and does not close it');

    // Words selected in the window (dragged over) are copied as words: Ctrl+C is left to the browser, the window stays,
    // and selecting does not start typing.
    await moveTo(a1c); await wait(700);
    const sel = await preview();
    const line = await m(() => { const r = document.querySelector('.fn-preview .fn-note')?.getBoundingClientRect(); return r ? { x: r.left, y: r.top + 8 } : null; });
    await page.mouse.move(line.x + 5, line.y); await page.mouse.down(); await page.mouse.move(line.x + 60, line.y, { steps: 4 }); await page.mouse.up(); await wait(50);
    ok(await m(() => (window.getSelection()?.toString() ?? '').length > 0), 'dragging over words in the window selects them');
    ok(!(await m(() => map.scopeKey(['Mod'], 'C'))), 'Ctrl+C with words selected in the window is left to the browser');
    ok((await preview()) !== null && (await m(() => map.editing())) === null, 'the window stays open, read only, for it');
    await m(() => window.getSelection()?.removeAllRanges());
    await page.mouse.dblclick(line.x + 8, line.y); await wait(500);
    ok(await m(() => (window.getSelection()?.toString() ?? '').length > 0) && (await m(() => map.editing())) === null, 'a double-click selects a word and does not type');
    await m(() => window.getSelection()?.removeAllRanges());
    ok(await m(() => map.scopeKey(['Mod'], 'C')), 'Ctrl+C with nothing selected in the window copies the Node as before');

    // NP4: a click on the text types there. The window stays (the mouse may leave), nothing is written until it ends, and
    // closing writes the note as one undo step, with the title and the Node as they were.
    const before = await m(() => map.topicNote('A1'));
    const vpTyping = await m(() => map.viewport());
    await moveTo(a1c); await wait(700);
    await page.mouse.click(line.x + 3, line.y); await wait(400);
    ok((await m(() => map.editing())) !== null && (await m(() => map.editing())).startsWith('First'), 'a click on the text opens the editor in the window, with the note (no title)');
    await page.keyboard.type('NEW '); await wait(50);
    ok((await m(() => map.editing())).includes('NEW '), 'typing goes into the note');
    same(await m(() => map.topicNote('A1')), before, 'nothing is written while it is typed');
    await moveTo({ x: 600, y: 650 }); await wait(900);
    ok((await preview()) !== null && (await m(() => map.editing())) !== null, 'the window stays while the mouse is elsewhere');
    ok(still(vpTyping, await m(() => map.viewport())), 'typing did not move the map');
    await page.keyboard.press('Escape'); await wait(450);
    ok((await preview()) === null, 'Esc closes the window');
    ok((await m(() => map.topicNote('A1'))).includes('NEW '), 'and keeps what was typed');
    ok(await m(() => map.rect('A1')) !== null, 'the Node is still there, with its title');
    await m(() => map.undo()); await wait(450);
    same(await m(() => map.topicNote('A1')), before, 'one undo brings the note back');

    // A click outside saves too; the icon of the Node types at the end of the note.
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a1c); await wait(700);
    const line2 = await m(() => { const r = document.querySelector('.fn-preview .fn-note')?.getBoundingClientRect(); return { x: r.left, y: r.top + 8 }; });
    await page.mouse.click(line2.x + 3, line2.y); await wait(400);
    await page.keyboard.type('X'); await wait(50);
    await page.mouse.click(600, 650); await wait(450);
    ok((await preview()) === null && (await m(() => map.topicNote('A1'))).includes('X'), 'a click on the map saves and closes');
    await m(() => map.undo()); await wait(450);
    await moveTo({ x: 600, y: 650 }); await wait(450);
    const ic = await m(() => map.noteMark('A1'));
    await page.mouse.click(ic.x + ic.w / 2, ic.y + ic.h / 2); await wait(150);
    ok((await preview()) !== null && (await m(() => map.editing())) !== null, 'a click on the icon types in the window');
    await page.keyboard.type('END'); await wait(50);
    await page.keyboard.press('Escape'); await wait(450);
    ok((await m(() => map.topicNote('A1'))).endsWith('END'), 'the icon puts the caret at the end of the note');
    await m(() => map.undo()); await wait(450);

    // A note typed empty takes the note away, never the Node.
    await moveTo({ x: 600, y: 650 }); await wait(450);
    await moveTo(a1c); await wait(700);
    const line3 = await m(() => { const r = document.querySelector('.fn-preview .fn-note')?.getBoundingClientRect(); return { x: r.left, y: r.top + 8 }; });
    await page.mouse.click(line3.x + 3, line3.y); await wait(400);
    await page.keyboard.press('Control+A'); await page.keyboard.press('Delete'); await wait(50);
    await page.keyboard.press('Escape'); await wait(450);
    ok((await m(() => map.topicNote('A1'))) === '' && (await m(() => map.rect('A1'))) !== null, 'emptied: the note is gone, the Node stays');
    ok((await m(() => map.noteMark('A1'))) === null, '…and so is its icon');
    await m(() => map.undo()); await wait(450);
    same(await m(() => map.topicNote('A1')), before, 'one undo brings it all back');

    // Taking the note away takes the icon away; the Node is narrow again.
    await m(() => map.setNoteOf('A1', '')); await wait(450);
    ok((await m(() => map.noteMark('A1'))) === null, 'no note, no icon again');
    ok(Math.abs((await size('A1')).w - width0) < 1, `and the Node is its old width (${width0} → ${(await size('A1')).w})`);
    await page.close();
  });

  await part('note icon and window (phone)', async () => {
    const { page, m, at } = await open(true);
    const wait = (ms) => page.waitForTimeout(ms);
    await m((t) => map.setNoteOf('A1', t), NOTE); await wait(450);
    const mark = await m(() => map.noteMark('A1'));
    ok(mark !== null && mark.inside, 'the icon shows on a phone too');
    const p = await at('A1', 'left');
    await page.touchscreen.tap(p.x, p.y); await wait(1000);
    ok((await m(() => map.preview())) === null, 'a finger opens no hover window');

    // NP3: the first tap on the icon only selects the Node; a tap on the icon of the selected Node opens the note page.
    const tapAt = async (p) => { await page.touchscreen.tap(p.x, p.y); await wait(450); };
    const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    await m(() => map.select([])); await wait(450);
    const onIcon = centre(await m(() => map.noteMark('A1')));
    await tapAt(onIcon);
    ok((await m(() => map.notePage())) === null, 'a first tap on the icon only selects the Node');
    same(await m(() => map.selected()), ['A1'], '…it is selected now');
    // A finger a little beside the 14 px icon still counts (a 44 px high touch area): the page shows the title, then the whole note.
    await tapAt({ x: onIcon.x - 5, y: onIcon.y + 12 });
    const pg = await m(() => map.notePage());
    ok(pg !== null, 'a tap on the icon of the selected Node opens the note page');
    ok(pg.text.startsWith('A1') && pg.text.includes('First') && pg.text.includes('item two'), `the page shows the title and the whole note (${pg?.text.slice(0, 40)})`);
    same(pg.size, 'half', 'as a half sheet');
    same([pg.prev.off, pg.next.off], [true, true], 'there is no previous or next note for a Node');
    // A to-do in the page does not tick (a Node's note); a tap on the text types there (NP4), as in a note box's page.
    const before = await m(() => map.topicNote('A1'));
    await tapAt(await m(() => map.pagePoint('.fn-box')));
    same(await m(() => map.topicNote('A1')), before, 'a to-do in the page does not tick');
    await tapAt(await m(() => map.pagePoint('.fn-li .fn-c', 1)));
    const typing = await m(() => map.editing());
    ok(typing !== null && typing.includes('item two') && !typing.startsWith('A1'), 'a tap on its text types in the page, with the note only (no title)');
    same(await m(() => document.querySelectorAll('[data-note-page] .ProseMirror').length), 1, 'the editor is in the page');
    ok((await m(() => document.querySelector('[data-note-page] .fn-page-heading')?.textContent)) === 'A1', 'the title stays above it');
    await page.keyboard.type('Z'); await wait(50);
    same(await m(() => map.topicNote('A1')), before, 'nothing is written while typing');
    await tapAt(await m(() => map.pagePoint('.fn-page-done', 0)));
    ok((await m(() => map.topicNote('A1'))).includes('Z'), '✓ writes it into the Node\'s note');
    ok((await m(() => map.rect('A1'))) !== null, 'the Node keeps its title');
    await m(() => map.undo()); await wait(450);
    same(await m(() => map.topicNote('A1')), before, 'one undo brings the note back');
    await m(() => document.querySelector('[data-note-page] .fn-page-x').click()); await wait(450);
    ok((await m(() => map.notePage())) === null, 'the page closes');
    // The menu of the selected Node (the ⋮ button) starts with Show note, and it opens the same page.
    await m((l) => map.clickButton(l), '⋮'); await wait(150);
    const items = (await m(() => map.menu())).map((i) => i.title);
    ok(items[0] === 'Show note', `the ⋮ menu starts with Show note (${items.slice(0, 3)})`);
    await m(() => map.pick(['Show note'])); await wait(450);
    ok((await m(() => map.notePage()))?.text.includes('First'), 'Show note opens the page');
    await m(() => map.select(['A2'])); await wait(450);
    await m((l) => map.clickButton(l), '⋮'); await wait(150);
    ok(!(await m(() => map.menu())).some((i) => i.title === 'Show note'), 'a Node with no note has no Show note');
    await m(() => map.closeMenu());
    await page.close();
  });

  await part('add a note (desktop): F4 and the menu', async () => {
    const { page, m, at } = await open(false);
    const wait = (ms) => page.waitForTimeout(ms);
    await m(() => map.select(['A1'])); await m(() => map.focus());
    const view0 = await m(() => map.viewport());
    await page.keyboard.press('F4'); await wait(100);
    ok((await m(() => map.editing())) === '' && (await m(() => map.preview()))?.title === 'A1', 'F4 on a Node with no note opens its window, empty, ready to type');
    await page.keyboard.type('my comment'); await page.keyboard.press('Escape'); await wait(450);
    same([await m(() => map.topicNote('A1')), await m(() => map.preview())], ['my comment', null], 'Esc writes the note and closes');
    ok((await m(() => map.noteMark('A1')))?.inside, 'the Node has the note icon now');
    const view1 = await m(() => map.viewport());
    ok(still(view0, view1), 'the view did not move');
    await m(() => map.undo()); await wait(450);
    same(await m(() => map.topicNote('A1')), '', 'one undo takes it away again');
    // The right-click menu says Add note; nothing typed leaves nothing behind.
    const a1 = await at('A1', 'left');
    await page.mouse.click(a1.x, a1.y, { button: 'right' }); await wait(150);
    ok((await m(() => map.menu())).some((i) => i.title === 'Add note'), 'the menu has Add note');
    await m(() => map.pick(['Add note'])); await wait(100);
    ok((await m(() => map.editing())) === '', 'Add note opens the window to type in');
    await page.keyboard.press('Escape'); await wait(450);
    ok((await m(() => map.noteMark('A1'))) === null, 'left empty, there is no note');
    // With a note: Edit note, and the caret is at its end.
    await m(() => map.setNoteOf('A1', 'first')); await wait(450);
    await m(() => map.select(['A1'])); await m(() => map.focus());
    await page.keyboard.press('F4'); await wait(100);
    await page.keyboard.type(' more'); await page.keyboard.press('Escape'); await wait(450);
    same(await m(() => map.topicNote('A1')), 'first more', 'F4 on a Node with a note adds to its end');
    // A card of a board takes F4 too: the window stands by the card, though the Node is not drawn on the map.
    const a = await at('A', 'left');
    await page.mouse.click(a.x, a.y, { button: 'right' }); await wait(150);
    await m(() => map.pick(['Turn into', 'Turn into Kanban'])); await wait(450);
    await page.locator('[data-local-board] [data-row] [data-column="backlog"] .fk-add').first().click(); await wait(100);
    await page.keyboard.type('Card'); await page.keyboard.press('Escape'); await wait(450);
    await page.locator('[data-local-board] [data-task]').first().click(); await wait(100);
    await page.keyboard.press('F4'); await wait(100);
    ok((await m(() => map.preview()))?.title === 'Card' && (await m(() => map.editing())) === '', 'F4 on a card opens its note window');
    await page.keyboard.type('on a card'); await page.keyboard.press('Escape'); await wait(450);
    same(await m(() => map.topicNote('Card')), 'on a card', 'and writes the card\'s note');
    await page.close();
  });

  await part('add a note (phone): the menu', async () => {
    const { page, m, at } = await open(true);
    const wait = (ms) => page.waitForTimeout(ms);
    const p = await at('A1', 'left');
    await page.touchscreen.tap(p.x, p.y); await wait(450);
    await m((l) => map.clickButton(l), '⋮'); await wait(150);
    ok((await m(() => map.menu()))[0]?.title === 'Add note', 'the ⋮ menu starts with Add note');
    await m(() => map.pick(['Add note'])); await wait(450);
    ok((await m(() => map.editing())) === '' && (await m(() => map.notePage())) !== null, 'the note page opens, ready to type');
    await page.keyboard.type('from the phone'); await wait(50);
    const done = await m(() => map.pagePoint('.fn-page-done', 0));
    await page.touchscreen.tap(done.x, done.y); await wait(450);
    same(await m(() => map.topicNote('A1')), 'from the phone', '✓ writes it into the Node');
    await m(() => document.querySelector('[data-note-page] .fn-page-x').click()); await wait(450);
    ok((await m(() => map.notePage())) === null && (await m(() => map.noteMark('A1'))) !== null, 'the page closes, the Node has its icon');
    // F4 (a keyboard) on another Node while the page of an empty Add note is still open: that Node's page replaces it.
    for (const title of ['A2', 'B']) {
      await m((t) => { map.select([t]); map.focus(); }, title); await wait(150);
      await page.keyboard.press('F4'); await wait(450);
      ok((await m(() => map.notePage()))?.text.startsWith(title) && (await m(() => map.editing())) === '', `F4 opens the page of ${title}`);
      await m(() => document.querySelector('[data-note-page] .fn-page-done').click()); await wait(150);
    }
    await page.close();
  });
}
