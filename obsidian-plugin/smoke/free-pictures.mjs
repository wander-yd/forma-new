// Free pictures (docs/design/free-attachments.md, F1): a picture put straight on the Forma space, with no note box.
// Real mouse and keyboard on a desktop, real touch (CDP) on a phone at 411 x 917.
export async function freePictureChecks({ part, open, ok, same, makePng }) {
  /** A map with two free pictures (their files are in the vault), looked at 1:1 from the map origin. */
  const begin = async (mobile) => {
    const ctx = await open(mobile);
    const { page, m } = ctx;
    await m((png) => { map.vaultPut('Attachments/pic.png', png); map.vaultPut('Attachments/pic2.png', png); }, [...makePng(200, 100, [200, 70, 70])]);
    const [one, two] = await m(() => map.addPictures([
      { file: 'pic.png', w: 200, h: 100, x: 300, y: 80 },
      { file: 'pic2.png', w: 120, h: 60, x: 300, y: 330 },
    ]));
    // (a phone is 411 wide: look from further right, so both pictures are in view)
    await m(([x, y]) => map.look(x, y, 1), mobile ? [250, -100] : [-100, -200]);
    await page.waitForTimeout(450);
    const rect = async (id) => (await m(() => map.freePictures())).find((f) => f.id === id).rect;
    const mid = async (id) => { const r = await rect(id); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
    return { ...ctx, one, two, rect, mid, settle: () => page.waitForTimeout(450) };
  };
  const near = (ok, a, b, what, tol = 2) => ok(Math.abs(a - b) <= tol, `${what} (got ${Math.round(a * 10) / 10}, want ${Math.round(b * 10) / 10})`);

  await part('free pictures desktop', async () => {
    const c = await begin(false);
    const { page, m, one, two, rect, mid, settle } = c;
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const drag = async (from, to, steps = 8) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps });
      await page.mouse.up();
      await settle();
    };

    // Drawn: at their stored sizes, loaded, clear of the map; the files are not asked for twice.
    const r1 = await rect(one);
    near(ok, r1.w, 200, 'drawn at its stored width'); near(ok, r1.h, 100, '…and height');
    ok((await m(() => map.freePictures())).every((f) => f.image), 'both pictures are drawn');
    same(await m(() => map.selected()), [], 'nothing is selected at first');

    // A click selects it, with four corner handles and no round one; the map keeps its place.
    const v0 = await m(() => map.viewport());
    const p1 = await mid(one);
    await page.mouse.click(p1.x, p1.y); await settle();
    same(await m(() => map.selectedIds()), [one], 'a click selects the picture');
    for (const g of ['nw', 'ne', 'sw', 'se']) ok(await m(([i, k]) => map.handleOf(i, k), [one, g]) !== null, `the ${g} corner handle shows`);
    same(await m(([i]) => map.handleOf(i, 'e'), [one]), null, 'no round handle with a mouse');
    same(await m(() => map.viewport()), v0, 'selecting does not move the map');
    ok((await m(() => map.pills())).topic === null, 'no phone menu with a mouse');
    same(await m(() => map.viewerOpen?.() ?? null), null, 'a single click does not open it');

    // Pressing and dragging anywhere on it moves it, one undo step; the line is not changed.
    const start = await pic(one);
    await drag(p1, { x: p1.x + 90, y: p1.y + 60 });
    const moved = await pic(one);
    near(ok, moved.position.x - start.position.x, 90, 'dragged right by the pointer'); near(ok, moved.position.y - start.position.y, 60, '…and down');
    same(moved.title, start.title, 'the line (its size) is the same');
    ok((await m(() => map.freePictures())).some((f) => f.id === one), 'it is a floating Node (in the space\'s detached list)');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'one undo puts it back');
    same(await m(() => map.selectedIds()), [one], 'the picture stays selected');

    // The corner handle resizes it: shape kept, the opposite corner fixed, one undo step; a tap does nothing.
    const se = await m(([i]) => map.handleOf(i, 'se'), [one]);
    const before = await rect(one);
    await drag(se, { x: se.x + 100, y: se.y }, 6);
    same((await pic(one)).title, '![[pic.png|300x150]]', 'dragging the bottom-right corner 100 wider makes it 300 x 150');
    same((await pic(one)).position, start.position, '…its top-left corner stays');
    const after = await rect(one);
    near(ok, after.x, before.x, 'drawn: left edge stays'); near(ok, after.w, 300, 'drawn: 300 wide');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'one undo takes the size back');
    const nw = await m(([i]) => map.handleOf(i, 'nw'), [one]);
    await drag(nw, { x: nw.x - 50, y: nw.y }, 6);
    const grown = await pic(one);
    same(grown.title, '![[pic.png|250x125]]', 'dragging the top-left corner 50 outwards makes it 250 x 125');
    near(ok, grown.position.x + 250, start.position.x + 200, 'the bottom-right corner stays (x)', 0.5);
    near(ok, grown.position.y + 125, start.position.y + 100, '…and (y)', 0.5);
    await m(() => map.undo()); await settle();
    // Escape in the middle of a drag puts it back and writes nothing.
    const se2 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await page.mouse.move(se2.x, se2.y); await page.mouse.down();
    await page.mouse.move(se2.x + 80, se2.y + 10, { steps: 4 });
    ok((await rect(one)).w > 250, 'the picture follows the pointer while dragging');
    await page.keyboard.press('Escape');
    await page.mouse.up(); await settle();
    same(await pic(one), start, 'Escape puts it back and writes nothing');
    near(ok, (await rect(one)).w, 200, '…and it is drawn at its size again');
    // A press on the handle is not a press on the map: the picture is still selected and the map did not pan.
    const se3 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await page.mouse.click(se3.x, se3.y); await settle();
    same(await pic(one), start, 'a click on a handle changes nothing');
    same(await m(() => map.selectedIds()), [one], '…and keeps it selected');
    // The width never goes under the least.
    await drag(se3, { x: se3.x - 400, y: se3.y }, 6);
    same((await pic(one)).title, '![[pic.png|24x12]]', 'dragged far smaller it stops at 24 wide');
    await m(() => map.undo()); await settle();
    // Two quick presses on a handle give the default size back (the file's own shape, at most 300 wide).
    const se4 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await drag(se4, { x: se4.x + 100, y: se4.y }, 4);
    const se5 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await page.mouse.click(se5.x, se5.y); await page.waitForTimeout(100); await page.mouse.click(se5.x, se5.y); await settle();
    same((await pic(one)).title, '![[pic.png|200x100]]', 'a double press on a handle is the default size again');
    await m(() => map.undo()); await m(() => map.undo()); await settle();

    // A double click opens it full screen; Escape closes it; the map under it did not change.
    const p2 = await mid(one);
    await page.mouse.dblclick(p2.x, p2.y); await settle();
    same(await m(() => map.pictureView()), 'pic.png', 'a double click opens the picture full screen');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.pictureView()), null, 'Escape closes it');
    same(await pic(one), start, 'nothing was changed');

    // Selected with a note and a Node: dragged together they all move; the Node lands by the map's rules (into B), the picture only moves.
    const [note] = await m(() => map.addNotes([{ text: 'Hello\nthere', x: 700, y: 80 }]));
    await m(([a, n]) => map.selectIds([a, n]), [one, note]); await settle();
    const q0 = await pic(one);
    const noteBox = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, [note]);
    const g1 = await mid(one);
    await drag(g1, { x: g1.x + 30, y: g1.y + 400 }, 8);
    const q1 = await pic(one);
    near(ok, q1.position.x - q0.position.x, 30, 'a picture dragged with a note moves with it (x)'); near(ok, q1.position.y - q0.position.y, 400, '…and (y)');
    const noteBox2 = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left, y: r.top }; }, [note]);
    near(ok, noteBox2.x - noteBox.x, 30, 'the note moved with it'); 
    await m(() => map.undo()); await settle();
    // With the Node A2 and let go just right of B: A2 is B's child, the picture is still a free picture that only moved.
    await m(([a]) => map.selectIds([a, 'a2']), [one]);
    const bRect = await m(() => map.rect('B'));
    const g2 = await mid(one);
    await drag(g2, { x: bRect.right + 30, y: (bRect.top + bRect.bottom) / 2 }, 10);
    same(await m(() => map.tree().split(' [')[0]), 'Central(A(A1),B(A2))', 'the Node went into B by the map\'s rules');
    ok(await pic(one) !== null && (await m(() => map.freePictures())).some((f) => f.id === one), 'the picture is still a free picture');
    ok(!(await m(() => map.tree())).split(' [')[0].includes('![['), 'and not a child of anything');
    await m(() => map.undo()); await settle();
    same(await m(() => map.tree().split(' [')[0]), 'Central(A(A1,A2),B)', 'one undo puts both back');
    same(await pic(one), start, '…the picture too');
    // Nothing is dropped into a picture: a Node let go on it just floats where it is let go.
    const pt2 = await mid(two);
    const a1 = await c.at('A1');
    await drag(a1, pt2, 8);
    same((await m(() => map.tree())).split(' [')[0].includes('![['), false, 'a Node dragged onto a picture does not go into it');
    await m(() => map.undo()); await settle();

    // A box selection takes a picture; Delete removes it, one undo brings it back.
    await m(() => map.select([])); await settle();
    const rr = await rect(one);
    await page.mouse.move(rr.x - 20, rr.y - 20); await page.mouse.down();
    await page.mouse.move(rr.x + 60, rr.y + 60, { steps: 6 }); await page.mouse.up(); await settle();
    ok((await m(() => map.selectedIds())).includes(one), 'a box over a picture selects it');
    await m(([a]) => map.selectIds([a]), [one]);
    await page.keyboard.press('Delete'); await settle();
    ok(!(await m(() => map.freePictures())).some((f) => f.id === one), 'Delete removes it');
    ok('Attachments/pic.png' in (await m(() => map.vaultFiles())), '…but not its file');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'one undo brings it back');

    // Copy and paste: a second picture of the same line, with its own id; cut and paste moves it.
    await m(([a]) => map.selectIds([a]), [one]);
    await m(() => map.focus());
    await m(() => map.key('Mod', 'C')); await page.waitForTimeout(200);
    await page.mouse.click(1100, 60); await settle();
    await m(() => map.key('Mod', 'V')); await page.waitForTimeout(300); await settle();
    const all = await m(() => map.freePictures());
    same(all.length, 3, 'copy and paste makes a third picture');
    same(all.filter((f) => f.title === '![[pic.png|200x100]]').length, 2, '…of the same line');
    same(new Set(all.map((f) => f.id)).size, 3, '…with its own id');
    await m(() => map.undo()); await settle();

    // Its right-click menu: no Status, Priority, Sprint, Kanban or Move to.
    const menuOn = async (id) => {
      const pm = await mid(id);
      await page.mouse.move(pm.x, pm.y, { steps: 2 });
      await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [pm.x, pm.y]);
      return m(() => map.menu());
    };
    const titles = (items) => items.map((i) => (i === '---' ? i : i.title));
    same(titles(await menuOn(one)), ['Cut', 'Copy', 'Duplicate', '---', 'Delete', '---', 'Open in Obsidian', 'Reset size', 'Put into note box'], 'the picture\'s own menu');
    same(await m(() => map.selectedIds()), [one], 'a right-click selects it');
    // Reset size from the menu
    await m(() => map.pick(['Reset size'])); await settle();
    same(await pic(one), start, '…Reset size on a picture at its default changes nothing');
    const se6 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await drag(se6, { x: se6.x + 120, y: se6.y }, 4);
    same((await pic(one)).title, '![[pic.png|320x160]]', 'resized to 320 wide');
    await menuOn(one);
    await m(() => map.pick(['Reset size'])); await settle();
    same((await pic(one)).title, '![[pic.png|200x100]]', 'Reset size gives the picture\'s own size back');
    await m(() => map.undo()); await m(() => map.undo()); await settle();

    // Text pasted with a picture selected goes where it goes on empty space: a note, not a child of the picture.
    await m(([a]) => map.selectIds([a]), [one]);
    await m(() => map.setClipboard('some words')); await m(() => map.focus());
    const notesWas = (await m(() => map.noteIds())).length;
    await m(() => map.key('Mod', 'V')); await page.waitForTimeout(300); await settle();
    same((await m(() => map.noteIds())).length, notesWas + 1, 'text pasted with a picture selected makes a note');
    same((await m(() => map.tree())).includes('![[pic.png|200x100]](') , false, '…and no child of the picture');
    await m(() => map.undo()); await settle();

    // Keys that edit a Node do nothing: Tab and Enter add nothing; the picture has no children.
    await m(([a]) => map.selectIds([a]), [one]);
    await m(() => map.focus());
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.keyboard.press('F2'); await settle();
    same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [![[pic.png|200x100]]] [![[pic2.png|120x60]]] [note:Hello/there]', 'Tab, Enter and F2 add nothing');
    same(await m(() => map.editing()), null, '…and open no editor');

    // A file the vault lacks: a gray card at the stored size.
    const [gone] = await m(() => map.addPictures([{ file: 'nope.png', w: 120, h: 80, x: 600, y: 330 }]));
    await settle();
    const card = (await m(() => map.freePictures())).find((f) => f.id === gone);
    same(card.missing, 'Missing: nope.png', 'a picture that is not in the vault shows a gray "Missing" card');
    near(ok, card.rect.w, 120, '…of the stored width'); near(ok, card.rect.h, 80, '…and height');
    await page.close();
  });

  await part('free pictures phone', async () => {
    const c = await begin(true);
    const { page, m, one, two, rect, mid, settle } = c;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const finger = async (from, holdMs, to, n = 6) => {
      await touch('touchStart', from);
      await page.waitForTimeout(holdMs);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd'); await settle();
    };
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const start = await pic(one);

    // Tap selects (and shows the dark menu); the round handle shows at the middle of the right edge, 44 px to touch.
    await tap(await mid(one));
    same(await m(() => map.selectedIds()), [one], 'phone: a tap selects the picture');
    same(await m(() => map.pictureView()), null, 'phone: …and does not open it');
    ok((await m(() => map.pills())).topic !== null, 'phone: …and shows the dark menu');
    const h = await m(([i]) => map.handleOf(i, 'e'), [one]);
    ok(h !== null && h.w >= 43, `phone: a round handle with a 44 px touch area (${h?.w})`);
    const r = await rect(one);
    near(ok, h.x, r.x + r.w, 'phone: the handle is on the right edge', 3); near(ok, h.y, r.y + r.h / 2, 'phone: …in the middle', 3);
    same(await m(([i]) => map.handleOf(i, 'se'), [one]), null, 'phone: no corner handles');

    // Dragging the handle resizes it (the top-left corner stays, the map does not pan); one undo.
    const v0 = await m(() => map.viewport());
    await finger(h, 0, { x: h.x + 60, y: h.y });
    same((await pic(one)).title, '![[pic.png|260x130]]', 'phone: the round handle made it 260 x 130');
    same((await pic(one)).position, start.position, 'phone: …its top-left corner stays');
    same(await m(() => map.viewport()), v0, 'phone: …and the map did not pan');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'phone: one undo takes it back');

    // A hold lifts it and it follows the finger; a quick drag pans the map instead.
    const p = await mid(one);
    await finger(p, 400, { x: p.x + 40, y: p.y + 70 });
    const moved = await pic(one);
    near(ok, moved.position.x - start.position.x, 40, 'phone: a held drag moves it right', 3); near(ok, moved.position.y - start.position.y, 70, 'phone: …and down', 3);
    same(await m(() => map.viewport()), v0, 'phone: a held drag does not pan the map');
    await m(() => map.undo()); await settle();
    const pq = await mid(two);
    await finger(pq, 0, { x: pq.x + 30, y: pq.y });
    const panned = (await m(() => map.viewport())).tx - v0.tx;
    ok(panned > 15 && panned <= 30, `phone: a quick drag pans the map (${panned})`);
    same(await pic(two) !== null, true, 'phone: …and the picture stays');

    // The second tap on the selected picture opens it full screen; its ✕ closes it.
    await tap({ x: 380, y: 880 });
    await tap(await mid(one));
    same(await m(() => map.pictureView()), null, 'phone: the first tap only selects');
    await tap(await mid(one));
    same(await m(() => map.pictureView()), 'pic.png', 'phone: a second tap opens it full screen');
    const x = await m(() => { const r = document.querySelector('.fn-pview-x').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await tap(x);
    same(await m(() => map.pictureView()), null, 'phone: ✕ closes it');
    await page.close();
  });

  // F2: a free picture let go on a note box goes into its text between two lines; a picture of the open note let go on
  // empty space comes out as a free picture; and the two right-click items that do the same for a lone picture.
  await part('free pictures into notes (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, two, rect, mid, settle } = c;
    const TEXT = 'Hello\nthere\nfriend';
    const [note] = await m(([t]) => map.addNotes([{ text: t, x: 640, y: 100, width: 260 }]), [TEXT]);
    await settle();
    const box = () => m(([i]) => map.noteBox(i), [note]);
    const drag = async (from, to, { up = true, steps = 10 } = {}) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps });
      if (up) { await page.mouse.up(); await settle(); }
    };
    const mark = () => m(() => { const l = document.querySelector('line[stroke="#2ebdff"]'); if (!l) return null; const r = l.getBoundingClientRect(); return { y: r.top, left: r.left, right: r.right }; });
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const src = () => m(([i]) => map.noteSource(i), [note]);
    const start = await pic(one);

    // While it is carried over the note, a line shows between the two lines nearest the pointer.
    const b = await box();
    const line = 6 + 13 * 1.4; // padding, then one line
    await drag(await mid(one), { x: b.left + 100, y: b.top + line + 3 }, { up: false });
    const m1 = await mark();
    ok(m1 !== null, 'a line shows over the note while the picture is carried');
    near(ok, m1.y, b.top + line, 'the line is between the first and second line', 3);
    near(ok, m1.left, b.left, 'it spans the note: left edge', 2); near(ok, m1.right, b.right, '…and right edge', 2);
    // Escape: nothing is written and the line goes.
    await page.keyboard.press('Escape');
    await page.mouse.up(); await settle();
    same(await mark(), null, 'Escape takes the line away');
    same(await src(), TEXT, 'Escape writes nothing to the note');
    same(await pic(one), start, 'and the picture is where it was');

    // Let go: the picture is a line of the note at its size, the Node is gone, the note is selected; one undo.
    await drag(await mid(one), { x: b.left + 100, y: b.top + line + 3 });
    same(await src(), 'Hello\n![[pic.png|200x100]]\nthere\nfriend', 'the picture became a line between the first and second line');
    same(await pic(one), null, 'the free picture is gone');
    same(await mark(), null, 'the line is gone');
    same(await m(() => map.selectedIds()), [note], 'the note is selected');
    await page.waitForTimeout(300);
    same(await m(([i]) => map.pictures(i).length, [note]), 1, 'the note shows the picture');
    const grown = await box();
    ok(grown.bottom - grown.top > b.bottom - b.top + 90, 'the note grew by about the picture');
    near(ok, grown.top, b.top, 'its top-left corner stayed (y)', 0.5); near(ok, grown.left, b.left, '…and (x)', 0.5);
    await m(() => map.undo()); await settle();
    same(await src(), TEXT, 'one undo takes the line out of the note');
    same(await pic(one), start, '…and the free picture is back where it was');

    // Below the text it goes to the end; on the very top, to the start.
    await drag(await mid(one), { x: b.left + 100, y: (await box()).bottom - 2 });
    same(await src(), TEXT + '\n![[pic.png|200x100]]', 'let go at the bottom of the note: the last line');
    await m(() => map.undo()); await settle();
    await drag(await mid(one), { x: b.left + 100, y: b.top + 7 });
    same(await src(), '![[pic.png|200x100]]\n' + TEXT, 'let go at the top of the note: the first line');
    await m(() => map.undo()); await settle();

    // Two pictures carried together go in as two lines, in order.
    await m(([a, z]) => map.selectIds([a, z]), [one, two]); await settle();
    await drag(await mid(one), { x: b.left + 100, y: b.top + line + 3 });
    same(await src(), 'Hello\n![[pic.png|200x100]]\n![[pic2.png|120x60]]\nthere\nfriend', 'two pictures: two lines');
    same((await m(() => map.freePictures())).length, 0, 'both free pictures are gone');
    await m(() => map.undo()); await settle();
    same((await m(() => map.freePictures())).length, 2, 'one undo brings both back');

    // Let go on empty space they only move; a Node dragged with a picture is not what goes into the note.
    await m(([a]) => map.selectIds([a]), [one]);
    await drag(await mid(one), { x: 300, y: 560 });
    same(await src(), TEXT, 'a picture let go on empty space is not in the note');
    ok(await pic(one) !== null, 'it is still a free picture');
    await m(() => map.undo()); await settle();
    await page.close();
  });

  await part('free pictures take out and put into note box (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, mid, settle } = c;
    const [note] = await m(() => map.addNotes([{ text: '![[pic.png|200x100]]', x: 640, y: 120 }]));
    const [words] = await m(() => map.addNotes([{ text: 'Hi\n![[pic.png|200x100]]', x: 640, y: 400 }]));
    await settle();
    const imgRect = (id) => m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] img`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, [id]);
    const menu = async (id) => {
      const p = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [id]);
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await settle();
      return (await m(() => map.menu())).map((e) => e.title ?? e);
    };
    const boxBefore = await m(([i]) => map.noteBox(i), [note]);
    const drawn = await imgRect(note);
    ok((await menu(note)).includes('Take out of note box'), 'a note that is only a picture offers Take out of note box');
    await m(() => map.pick(['Take out of note box'])); await settle();
    const free = (await m(() => map.freePictures())).find((f) => f.id === note);
    ok(!!free && free.image, 'it is a free picture now, drawn');
    near(ok, free.rect.x, drawn.x, 'the picture did not move (x)', 1); near(ok, free.rect.y, drawn.y, '…(y)', 1);
    near(ok, free.rect.w, 200, '…and kept its size', 0.5);
    same(await m(() => map.selectedIds()), [note], 'it stays selected');
    // And the way back.
    await page.mouse.move(free.rect.x + 50, free.rect.y + 50, { steps: 2 });
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [free.rect.x + 50, free.rect.y + 50]); await settle();
    ok((await m(() => map.menu())).map((e) => e.title ?? e).includes('Put into note box'), 'a free picture offers Put into note box');
    await m(() => map.pick(['Put into note box'])); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), '![[pic.png|200x100]]', 'it is a note that holds only the picture');
    const boxAfter = await m(([i]) => map.noteBox(i), [note]);
    near(ok, boxAfter.left, boxBefore.left, 'the note box is where it was (x)', 0.5); near(ok, boxAfter.top, boxBefore.top, '…(y)', 0.5);
    const back = await imgRect(note);
    near(ok, back.x, drawn.x, 'and the picture is where it was drawn (x)', 1); near(ok, back.y, drawn.y, '…(y)', 1);
    await m(() => map.undo()); await m(() => map.undo()); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), '![[pic.png|200x100]]', 'two undos: the note as it was');
    same((await m(() => map.freePictures())).length, 2, '…and no extra free picture');
    // A note with words is not offered it.
    ok(!(await menu(words)).includes('Take out of note box'), 'a note with other text is not offered Take out of note box');
    await m(() => map.closeMenu());
    await page.close();
  });

  await part('free pictures drag out of a note being typed in (desktop)', async () => {
    const c = await begin(false);
    const { page, m, settle } = c;
    const [note] = await m(() => map.addNotes([{ text: 'Trip\n![[pic.png|200x100]]\nend', x: 640, y: 120, width: 300 }]));
    await settle();
    // Open the note for typing, then pick the picture up with the mouse and let go on empty space.
    const before = (await m(() => map.freePictures())).map((f) => f.id);
    const first = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; }, [note]);
    await page.mouse.click(first.x, first.y); await settle();
    const pic = await m(() => { const r = document.querySelector('.fn-editor img').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.click(pic.x, pic.y); await settle();
    same(await m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), true, 'the picture is selected in the open note');
    // Pressed 30 px from where it was clicked: a press at the same spot soon after the click is a double click to the
    // browser, which then picks up no picture (the clock of this page is not the real one).
    const grab = { x: pic.x + 30, y: pic.y + 10 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x - 8, grab.y + 4, { steps: 2 });
    await page.mouse.move(pic.x - 300, pic.y + 200, { steps: 12 });
    await page.mouse.up(); await settle();
    const frees = await m(() => map.freePictures());
    same(frees.length, 3, 'a free picture was made (the two there were, and this one)');
    const made = frees.find((f) => !before.includes(f.id));
    same(made.title, '![[pic.png|200x100]]', 'with the same line and size');
    near(ok, made.rect.x, pic.x - 300, 'its top-left corner is where it was let go (x)', 4); near(ok, made.rect.y, pic.y + 200, '…(y)', 4);
    same(await m(([i]) => map.noteSource(i), [note]), 'Trip\nend', 'the note is the text without the picture');
    same(await m(() => map.noteEditor()), null, 'the note is closed');
    same(await m(() => map.selectedIds()), [made.id], 'the picture is selected');
    await m(() => map.undo()); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), 'Trip\n![[pic.png|200x100]]\nend', 'one undo puts the picture back in the note');
    same((await m(() => map.freePictures())).length, 2, '…and the free picture is gone');
    await page.close();
  });

  // F2 on a phone: a held free picture dragged onto a note box goes into its text, like with a mouse.
  await part('free pictures into notes (phone)', async () => {
    const c = await begin(true);
    const { page, m, one, mid, settle } = c;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const [note] = await m(() => map.addNotes([{ text: 'Hello\nthere\nfriend', x: 250, y: 330, width: 200 }]));
    await settle();
    const b = await m(([i]) => map.noteBox(i), [note]);
    const from = await mid(one);
    const to = { x: b.left + 60, y: b.top + 6 + 13 * 1.4 + 3 };
    await touch('touchStart', from);
    await page.waitForTimeout(400);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }); await page.waitForTimeout(16); }
    ok(await m(() => document.querySelector('line[stroke="#2ebdff"]') !== null), 'phone: a line shows over the note while the picture is held');
    await touch('touchEnd'); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), 'Hello\n![[pic.png|200x100]]\nthere\nfriend', 'phone: the picture went into the note between the first and second line');
    same(await m(([i]) => map.pictureOf(i), [one]), null, 'phone: the free picture is gone');
    await m(() => map.undo()); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), 'Hello\nthere\nfriend', 'phone: one undo takes it out again');
    await page.close();
  });
}
